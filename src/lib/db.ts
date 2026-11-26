/**
 * SakhiVani – Platform-Independent, Vercel-Friendly Data Layer
 *
 * Mode 1 (Production / Vercel Persistent):
 *   Uses `@libsql/client/web` (pure HTTP/fetch, zero native binaries) when
 *   `TURSO_DATABASE_URL` is configured.
 *
 * Mode 2 (Zero-Config Local / Ephemeral Demo):
 *   Uses a pure-JS relational store persisted to JSON:
 *     - On Vercel (`VERCEL=1`): writes to `os.tmpdir()/sakhivani-data.json`
 *     - Locally: writes to `LOCAL_DATA_PATH` or `./data/sakhivani-data.json`
 *   Falls back gracefully to in-memory if disk writes are unavailable.
 */

import { createClient, type Client } from '@libsql/client/web';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Listing {
  id: number;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  price_inr: number;
  unit: string;
  stock: number;
  language: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface Order {
  id: number;
  listing_id: number;
  listing_title?: string;
  buyer_name: string;
  quantity: number;
  total_inr: number;
  status: string;
  created_at: string;
}

export interface Earning {
  id: number;
  seller_id: string;
  order_id: number;
  amount_inr: number;
  created_at: string;
}

export interface WellnessCheckin {
  id: number;
  user_id: string;
  mood_score: number;
  stress_score: number;
  notes: string;
  language: string;
  created_at: string;
}

export interface CounselorSlot {
  id: number;
  counselor_name: string;
  available_at: string;
  is_booked: number;
}

export interface CounselorBooking {
  id: number;
  slot_id: number;
  user_id: string;
  user_name: string;
  callback_ph: string;
  notes: string;
  created_at: string;
}

export interface SafetyAlert {
  id: number;
  user_id: string;
  trigger_phrase: string;
  cover_response: string;
  location_hint: string;
  incident_hash: string;
  dispatched_to: string;
  status: string;
  created_at: string;
}

export interface SkillStory {
  id: number;
  story_type: string;
  raw_text: string;
  curated_text: string;
  language: string;
  is_published: number;
  created_at: string;
}

export interface DbRepo {
  getListings(): Promise<Listing[]>;
  getListingById(id: number): Promise<Listing | null>;
  upsertListing(input: {
    title: string;
    description?: string;
    category?: string;
    price_inr: number;
    unit?: string;
    stock: number;
    language?: string;
    seller_id?: string;
  }): Promise<{ action: 'created' | 'updated'; listing: Listing }>;
  bookOrder(input: {
    listing_id: number;
    quantity?: number;
    buyer_name?: string;
  }): Promise<
    | { ok: true; order: Order; listing: Listing; earnings_total: number }
    | { ok: false; status: number; error: string }
  >;
  getWellnessCheckins(): Promise<WellnessCheckin[]>;
  logWellness(input: {
    mood_score: number;
    stress_score: number;
    notes?: string;
    language?: string;
    user_id?: string;
  }): Promise<{ checkin: WellnessCheckin; next_slot: CounselorSlot | null }>;
  getCounselorData(): Promise<{ slots: CounselorSlot[]; bookings: CounselorBooking[] }>;
  bookCounselor(input: {
    slot_id: number;
    user_name?: string;
    callback_ph?: string;
    notes?: string;
    user_id?: string;
  }): Promise<
    | { ok: true; booking: CounselorBooking; slot: CounselorSlot }
    | { ok: false; status: number; error: string }
  >;
  getSafetyAlerts(): Promise<SafetyAlert[]>;
  createSafetyAlert(input: {
    trigger_phrase: string;
    cover_response: string;
    location_hint?: string;
    incident_hash: string;
    user_id?: string;
  }): Promise<SafetyAlert>;
  getPublishedStories(): Promise<SkillStory[]>;
  createStory(input: {
    story_type?: string;
    raw_text: string;
    curated_text: string;
    language?: string;
  }): Promise<SkillStory>;
  getDashboard(): Promise<{
    marketplace: { listings: Listing[]; orders: Order[]; earnings_total: number };
    wellness: { checkins: WellnessCheckin[]; slots: CounselorSlot[]; bookings: CounselorBooking[] };
    safety: { alerts: SafetyAlert[] };
    stories: SkillStory[];
    ts: string;
    storage_mode: 'turso' | 'local-json';
  }>;
}

// ================================================================
// Seed helpers
// ================================================================

function futureIso(daysOffset: number, hour: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

function nowIso(): string {
  return new Date().toISOString();
}

// ================================================================
// Adapter 1: Turso / libSQL (Web/HTTP client, Vercel-native)
// ================================================================

let _tursoClient: Client | null = null;
let _tursoBootstrapped = false;

function getTursoClient(): Client {
  if (!_tursoClient) {
    _tursoClient = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  return _tursoClient;
}

async function ensureTursoSchema(client: Client) {
  if (_tursoBootstrapped) return;
  await client.batch(
    [
      `CREATE TABLE IF NOT EXISTS listings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seller_id TEXT NOT NULL DEFAULT 'demo-seller',
        title TEXT NOT NULL,
        description TEXT DEFAULT '',
        category TEXT NOT NULL DEFAULT 'food',
        price_inr REAL NOT NULL,
        unit TEXT NOT NULL DEFAULT 'piece',
        stock INTEGER NOT NULL DEFAULT 0,
        language TEXT NOT NULL DEFAULT 'hi',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        listing_id INTEGER NOT NULL REFERENCES listings(id),
        buyer_name TEXT NOT NULL DEFAULT 'Guest',
        quantity INTEGER NOT NULL DEFAULT 1,
        total_inr REAL NOT NULL,
        status TEXT NOT NULL DEFAULT 'confirmed',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS earnings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        seller_id TEXT NOT NULL DEFAULT 'demo-seller',
        order_id INTEGER NOT NULL REFERENCES orders(id),
        amount_inr REAL NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS wellness_checkins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL DEFAULT 'demo-user',
        mood_score INTEGER NOT NULL,
        stress_score INTEGER NOT NULL,
        notes TEXT DEFAULT '',
        language TEXT NOT NULL DEFAULT 'hi',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS counselor_slots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        counselor_name TEXT NOT NULL DEFAULT 'Meena Didi',
        available_at TEXT NOT NULL,
        is_booked INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS counselor_bookings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        slot_id INTEGER NOT NULL REFERENCES counselor_slots(id),
        user_id TEXT NOT NULL DEFAULT 'demo-user',
        user_name TEXT NOT NULL DEFAULT 'Guest',
        callback_ph TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS safety_alerts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL DEFAULT 'demo-user',
        trigger_phrase TEXT NOT NULL,
        cover_response TEXT NOT NULL,
        location_hint TEXT DEFAULT '',
        incident_hash TEXT NOT NULL,
        dispatched_to TEXT NOT NULL DEFAULT 'NGO-181',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `CREATE TABLE IF NOT EXISTS skill_stories (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        story_type TEXT NOT NULL DEFAULT 'recipe',
        raw_text TEXT NOT NULL,
        curated_text TEXT DEFAULT '',
        language TEXT NOT NULL DEFAULT 'hi',
        is_published INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
      `INSERT OR IGNORE INTO counselor_slots (id, counselor_name, available_at) VALUES
        (1, 'Meena Didi',  datetime('now', '+1 day', 'start of day', '+10 hours')),
        (2, 'Priya Akka',  datetime('now', '+1 day', 'start of day', '+14 hours')),
        (3, 'Sunita Ji',   datetime('now', '+2 days', 'start of day', '+11 hours')),
        (4, 'Fatima Baji', datetime('now', '+2 days', 'start of day', '+16 hours')),
        (5, 'Meena Didi',  datetime('now', '+3 days', 'start of day', '+10 hours'))`,
      `INSERT OR IGNORE INTO listings (id, seller_id, title, description, category, price_inr, unit, stock, language) VALUES
        (1, 'demo-seller', 'Homemade Rajma Chawal Dabba', 'Ghar ka khana – rajma with basmati rice, 2 rotis', 'food', 120, 'dabba', 10, 'hi'),
        (2, 'demo-seller', 'Handmade Phulkari Dupatta',   'Punjabi phulkari embroidery on cotton fabric',       'craft', 850, 'piece', 3,  'pa'),
        (3, 'demo-seller', 'Tailoring Help (1 hour)',     'Blouse stitching, alterations, petticoat work',     'service', 200, 'ghanta', 5, 'hi')`,
    ],
    'write'
  );
  _tursoBootstrapped = true;
}

const tursoRepo: DbRepo = {
  async getListings() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute('SELECT * FROM listings WHERE is_active = 1 ORDER BY updated_at DESC');
    return res.rows as unknown as Listing[];
  },

  async getListingById(id) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute({ sql: 'SELECT * FROM listings WHERE id = ?', args: [id] });
    return (res.rows[0] as unknown as Listing) ?? null;
  },

  async upsertListing(input) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const sellerId = input.seller_id ?? 'demo-seller';
    const existing = await client.execute({
      sql: 'SELECT id FROM listings WHERE seller_id = ? AND title = ? LIMIT 1',
      args: [sellerId, input.title],
    });

    if (existing.rows.length > 0) {
      const id = Number(existing.rows[0].id);
      await client.execute({
        sql: `UPDATE listings
              SET description=?, category=?, price_inr=?, unit=?, stock=?, language=?,
                  is_active=1, updated_at=datetime('now')
              WHERE id=?`,
        args: [
          input.description ?? '',
          input.category ?? 'food',
          input.price_inr,
          input.unit ?? 'piece',
          input.stock,
          input.language ?? 'hi',
          id,
        ],
      });
      const updated = await client.execute({ sql: 'SELECT * FROM listings WHERE id=?', args: [id] });
      return { action: 'updated', listing: updated.rows[0] as unknown as Listing };
    }

    const inserted = await client.execute({
      sql: `INSERT INTO listings (seller_id, title, description, category, price_inr, unit, stock, language)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        sellerId,
        input.title,
        input.description ?? '',
        input.category ?? 'food',
        input.price_inr,
        input.unit ?? 'piece',
        input.stock,
        input.language ?? 'hi',
      ],
    });
    const created = await client.execute({
      sql: 'SELECT * FROM listings WHERE id=?',
      args: [Number(inserted.lastInsertRowid)],
    });
    return { action: 'created', listing: created.rows[0] as unknown as Listing };
  },

  async bookOrder({ listing_id, quantity = 1, buyer_name = 'Guest' }) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const listingRes = await client.execute({
      sql: 'SELECT * FROM listings WHERE id=? AND is_active=1',
      args: [listing_id],
    });
    const listing = listingRes.rows[0] as unknown as Listing | undefined;
    if (!listing) return { ok: false, status: 404, error: 'Listing not found or inactive' };
    if (listing.stock < quantity) {
      return { ok: false, status: 409, error: `Only ${listing.stock} units available for "${listing.title}"` };
    }

    const total = listing.price_inr * quantity;
    const orderInsert = await client.execute({
      sql: 'INSERT INTO orders (listing_id, buyer_name, quantity, total_inr) VALUES (?, ?, ?, ?)',
      args: [listing_id, buyer_name, quantity, total],
    });
    const orderId = Number(orderInsert.lastInsertRowid);

    await client.batch(
      [
        { sql: 'UPDATE listings SET stock = stock - ? WHERE id = ?', args: [quantity, listing_id] },
        {
          sql: 'INSERT INTO earnings (seller_id, order_id, amount_inr) VALUES (?, ?, ?)',
          args: [listing.seller_id, orderId, total * 0.93],
        },
      ],
      'write'
    );

    const [earningsRes, orderRes, updatedListingRes] = await Promise.all([
      client.execute({
        sql: 'SELECT COALESCE(SUM(amount_inr), 0) AS total FROM earnings WHERE seller_id=?',
        args: [listing.seller_id],
      }),
      client.execute({ sql: 'SELECT * FROM orders WHERE id=?', args: [orderId] }),
      client.execute({ sql: 'SELECT * FROM listings WHERE id=?', args: [listing_id] }),
    ]);

    return {
      ok: true,
      order: orderRes.rows[0] as unknown as Order,
      listing: updatedListingRes.rows[0] as unknown as Listing,
      earnings_total: Number(earningsRes.rows[0]?.total ?? 0),
    };
  },

  async getWellnessCheckins() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute('SELECT * FROM wellness_checkins ORDER BY created_at DESC LIMIT 20');
    return res.rows as unknown as WellnessCheckin[];
  },

  async logWellness({ mood_score, stress_score, notes = '', language = 'hi', user_id = 'demo-user' }) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const inserted = await client.execute({
      sql: 'INSERT INTO wellness_checkins (user_id, mood_score, stress_score, notes, language) VALUES (?, ?, ?, ?, ?)',
      args: [user_id, mood_score, stress_score, notes, language],
    });
    const [checkinRes, slotRes] = await Promise.all([
      client.execute({ sql: 'SELECT * FROM wellness_checkins WHERE id=?', args: [Number(inserted.lastInsertRowid)] }),
      client.execute("SELECT * FROM counselor_slots WHERE is_booked=0 AND available_at > datetime('now') ORDER BY available_at LIMIT 1"),
    ]);
    return {
      checkin: checkinRes.rows[0] as unknown as WellnessCheckin,
      next_slot: (slotRes.rows[0] as unknown as CounselorSlot) ?? null,
    };
  },

  async getCounselorData() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const [slots, bookings] = await Promise.all([
      client.execute('SELECT * FROM counselor_slots ORDER BY available_at'),
      client.execute('SELECT * FROM counselor_bookings ORDER BY created_at DESC LIMIT 20'),
    ]);
    return {
      slots: slots.rows as unknown as CounselorSlot[],
      bookings: bookings.rows as unknown as CounselorBooking[],
    };
  },

  async bookCounselor({ slot_id, user_name = 'Guest', callback_ph = '', notes = '', user_id = 'demo-user' }) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const slotRes = await client.execute({
      sql: 'SELECT * FROM counselor_slots WHERE id=? AND is_booked=0',
      args: [slot_id],
    });
    if (slotRes.rows.length === 0) {
      return { ok: false, status: 404, error: 'Slot not found or already booked' };
    }

    const bookingRes = await client.execute({
      sql: 'INSERT INTO counselor_bookings (slot_id, user_id, user_name, callback_ph, notes) VALUES (?, ?, ?, ?, ?)',
      args: [slot_id, user_id, user_name, callback_ph, notes],
    });
    await client.execute({ sql: 'UPDATE counselor_slots SET is_booked=1 WHERE id=?', args: [slot_id] });

    const [bookingRow, updatedSlotRow] = await Promise.all([
      client.execute({ sql: 'SELECT * FROM counselor_bookings WHERE id=?', args: [Number(bookingRes.lastInsertRowid)] }),
      client.execute({ sql: 'SELECT * FROM counselor_slots WHERE id=?', args: [slot_id] }),
    ]);

    return {
      ok: true,
      booking: bookingRow.rows[0] as unknown as CounselorBooking,
      slot: updatedSlotRow.rows[0] as unknown as CounselorSlot,
    };
  },

  async getSafetyAlerts() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute('SELECT * FROM safety_alerts ORDER BY created_at DESC LIMIT 20');
    return res.rows as unknown as SafetyAlert[];
  },

  async createSafetyAlert({ trigger_phrase, cover_response, location_hint = '', incident_hash, user_id = 'demo-user' }) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute({
      sql: `INSERT INTO safety_alerts
              (user_id, trigger_phrase, cover_response, location_hint, incident_hash, dispatched_to, status)
            VALUES (?, ?, ?, ?, ?, 'NGO-181', 'pending')`,
      args: [user_id, trigger_phrase, cover_response, location_hint, incident_hash],
    });
    const row = await client.execute({
      sql: 'SELECT * FROM safety_alerts WHERE id=?',
      args: [Number(res.lastInsertRowid)],
    });
    return row.rows[0] as unknown as SafetyAlert;
  },

  async getPublishedStories() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute('SELECT * FROM skill_stories WHERE is_published=1 ORDER BY created_at DESC LIMIT 20');
    return res.rows as unknown as SkillStory[];
  },

  async createStory({ story_type = 'recipe', raw_text, curated_text, language = 'hi' }) {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const res = await client.execute({
      sql: `INSERT INTO skill_stories (story_type, raw_text, curated_text, language, is_published)
            VALUES (?, ?, ?, ?, 1)`,
      args: [story_type, raw_text, curated_text, language],
    });
    const row = await client.execute({
      sql: 'SELECT * FROM skill_stories WHERE id=?',
      args: [Number(res.lastInsertRowid)],
    });
    return row.rows[0] as unknown as SkillStory;
  },

  async getDashboard() {
    const client = getTursoClient();
    await ensureTursoSchema(client);
    const [listings, orders, earnings, checkins, slots, bookings, alerts, stories] = await Promise.all([
      client.execute('SELECT * FROM listings WHERE is_active=1 ORDER BY updated_at DESC LIMIT 10'),
      client.execute('SELECT o.*, l.title as listing_title FROM orders o JOIN listings l ON l.id=o.listing_id ORDER BY o.created_at DESC LIMIT 10'),
      client.execute("SELECT COALESCE(SUM(amount_inr),0) as total FROM earnings WHERE seller_id='demo-seller'"),
      client.execute('SELECT * FROM wellness_checkins ORDER BY created_at DESC LIMIT 5'),
      client.execute('SELECT * FROM counselor_slots ORDER BY available_at LIMIT 5'),
      client.execute('SELECT * FROM counselor_bookings ORDER BY created_at DESC LIMIT 5'),
      client.execute('SELECT * FROM safety_alerts ORDER BY created_at DESC LIMIT 5'),
      client.execute('SELECT * FROM skill_stories ORDER BY created_at DESC LIMIT 5'),
    ]);

    return {
      marketplace: {
        listings: listings.rows as unknown as Listing[],
        orders: orders.rows as unknown as Order[],
        earnings_total: Number(earnings.rows[0]?.total ?? 0),
      },
      wellness: {
        checkins: checkins.rows as unknown as WellnessCheckin[],
        slots: slots.rows as unknown as CounselorSlot[],
        bookings: bookings.rows as unknown as CounselorBooking[],
      },
      safety: {
        alerts: alerts.rows as unknown as SafetyAlert[],
      },
      stories: stories.rows as unknown as SkillStory[],
      ts: nowIso(),
      storage_mode: 'turso',
    };
  },
};

// ================================================================
// Adapter 2: Zero-Config Pure-JS JSON Store (Cross-platform + Vercel /tmp)
// ================================================================

interface LocalStoreData {
  listings: Listing[];
  orders: Order[];
  earnings: Earning[];
  wellness_checkins: WellnessCheckin[];
  counselor_slots: CounselorSlot[];
  counselor_bookings: CounselorBooking[];
  safety_alerts: SafetyAlert[];
  skill_stories: SkillStory[];
  seq: Record<string, number>;
}

function getLocalStorePath(): string {
  if (process.env.LOCAL_DATA_PATH) return process.env.LOCAL_DATA_PATH;
  if (process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'sakhivani-data.json');
  }
  return path.join(process.cwd(), 'data', 'sakhivani-data.json');
}

function createSeedStore(): LocalStoreData {
  const ts = nowIso();
  return {
    listings: [
      {
        id: 1,
        seller_id: 'demo-seller',
        title: 'Homemade Rajma Chawal Dabba',
        description: 'Ghar ka khana – rajma with basmati rice, 2 rotis',
        category: 'food',
        price_inr: 120,
        unit: 'dabba',
        stock: 10,
        language: 'hi',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 2,
        seller_id: 'demo-seller',
        title: 'Handmade Phulkari Dupatta',
        description: 'Punjabi phulkari embroidery on cotton fabric',
        category: 'craft',
        price_inr: 850,
        unit: 'piece',
        stock: 3,
        language: 'pa',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
      {
        id: 3,
        seller_id: 'demo-seller',
        title: 'Tailoring Help (1 hour)',
        description: 'Blouse stitching, alterations, petticoat work',
        category: 'service',
        price_inr: 200,
        unit: 'ghanta',
        stock: 5,
        language: 'hi',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      },
    ],
    orders: [],
    earnings: [],
    wellness_checkins: [],
    counselor_slots: [
      { id: 1, counselor_name: 'Meena Didi', available_at: futureIso(1, 10), is_booked: 0 },
      { id: 2, counselor_name: 'Priya Akka', available_at: futureIso(1, 14), is_booked: 0 },
      { id: 3, counselor_name: 'Sunita Ji', available_at: futureIso(2, 11), is_booked: 0 },
      { id: 4, counselor_name: 'Fatima Baji', available_at: futureIso(2, 16), is_booked: 0 },
      { id: 5, counselor_name: 'Meena Didi', available_at: futureIso(3, 10), is_booked: 0 },
    ],
    counselor_bookings: [],
    safety_alerts: [],
    skill_stories: [],
    seq: {
      listings: 3,
      orders: 0,
      earnings: 0,
      wellness_checkins: 0,
      counselor_slots: 5,
      counselor_bookings: 0,
      safety_alerts: 0,
      skill_stories: 0,
    },
  };
}

let _memStore: LocalStoreData | null = null;

function loadLocalStore(): LocalStoreData {
  if (_memStore) return _memStore;
  const filePath = getLocalStorePath();
  try {
    if (fs.existsSync(filePath)) {
      _memStore = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as LocalStoreData;
      return _memStore;
    }
  } catch {
    // Ignore read errors, fall back to seed
  }
  _memStore = createSeedStore();
  saveLocalStore(_memStore);
  return _memStore;
}

function saveLocalStore(store: LocalStoreData) {
  _memStore = store;
  const filePath = getLocalStorePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Graceful in-memory fallback if filesystem is read-only
  }
}

function nextSeq(store: LocalStoreData, table: string): number {
  store.seq[table] = (store.seq[table] ?? 0) + 1;
  return store.seq[table];
}

const localRepo: DbRepo = {
  async getListings() {
    const store = loadLocalStore();
    return store.listings
      .filter((l) => l.is_active === 1)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  async getListingById(id) {
    const store = loadLocalStore();
    return store.listings.find((l) => l.id === id) ?? null;
  },

  async upsertListing(input) {
    const store = loadLocalStore();
    const sellerId = input.seller_id ?? 'demo-seller';
    const existing = store.listings.find((l) => l.seller_id === sellerId && l.title === input.title);
    const ts = nowIso();

    if (existing) {
      existing.description = input.description ?? '';
      existing.category = input.category ?? 'food';
      existing.price_inr = input.price_inr;
      existing.unit = input.unit ?? 'piece';
      existing.stock = input.stock;
      existing.language = input.language ?? 'hi';
      existing.is_active = 1;
      existing.updated_at = ts;
      saveLocalStore(store);
      return { action: 'updated', listing: existing };
    }

    const created: Listing = {
      id: nextSeq(store, 'listings'),
      seller_id: sellerId,
      title: input.title,
      description: input.description ?? '',
      category: input.category ?? 'food',
      price_inr: input.price_inr,
      unit: input.unit ?? 'piece',
      stock: input.stock,
      language: input.language ?? 'hi',
      is_active: 1,
      created_at: ts,
      updated_at: ts,
    };
    store.listings.push(created);
    saveLocalStore(store);
    return { action: 'created', listing: created };
  },

  async bookOrder({ listing_id, quantity = 1, buyer_name = 'Guest' }) {
    const store = loadLocalStore();
    const listing = store.listings.find((l) => l.id === listing_id && l.is_active === 1);
    if (!listing) return { ok: false, status: 404, error: 'Listing not found or inactive' };
    if (listing.stock < quantity) {
      return { ok: false, status: 409, error: `Only ${listing.stock} units available for "${listing.title}"` };
    }

    const total = listing.price_inr * quantity;
    const ts = nowIso();
    const order: Order = {
      id: nextSeq(store, 'orders'),
      listing_id,
      buyer_name,
      quantity,
      total_inr: total,
      status: 'confirmed',
      created_at: ts,
    };
    store.orders.push(order);
    listing.stock -= quantity;
    listing.updated_at = ts;

    store.earnings.push({
      id: nextSeq(store, 'earnings'),
      seller_id: listing.seller_id,
      order_id: order.id,
      amount_inr: total * 0.93,
      created_at: ts,
    });
    saveLocalStore(store);

    const earnings_total = store.earnings
      .filter((e) => e.seller_id === listing.seller_id)
      .reduce((sum, e) => sum + e.amount_inr, 0);

    return { ok: true, order, listing, earnings_total };
  },

  async getWellnessCheckins() {
    const store = loadLocalStore();
    return [...store.wellness_checkins]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20);
  },

  async logWellness({ mood_score, stress_score, notes = '', language = 'hi', user_id = 'demo-user' }) {
    const store = loadLocalStore();
    const checkin: WellnessCheckin = {
      id: nextSeq(store, 'wellness_checkins'),
      user_id,
      mood_score,
      stress_score,
      notes,
      language,
      created_at: nowIso(),
    };
    store.wellness_checkins.push(checkin);
    saveLocalStore(store);

    const now = nowIso();
    const next_slot =
      store.counselor_slots
        .filter((s) => s.is_booked === 0 && s.available_at > now)
        .sort((a, b) => a.available_at.localeCompare(b.available_at))[0] ?? null;

    return { checkin, next_slot };
  },

  async getCounselorData() {
    const store = loadLocalStore();
    return {
      slots: [...store.counselor_slots].sort((a, b) => a.available_at.localeCompare(b.available_at)),
      bookings: [...store.counselor_bookings]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 20),
    };
  },

  async bookCounselor({ slot_id, user_name = 'Guest', callback_ph = '', notes = '', user_id = 'demo-user' }) {
    const store = loadLocalStore();
    const slot = store.counselor_slots.find((s) => s.id === slot_id && s.is_booked === 0);
    if (!slot) return { ok: false, status: 404, error: 'Slot not found or already booked' };

    const booking: CounselorBooking = {
      id: nextSeq(store, 'counselor_bookings'),
      slot_id,
      user_id,
      user_name,
      callback_ph,
      notes,
      created_at: nowIso(),
    };
    store.counselor_bookings.push(booking);
    slot.is_booked = 1;
    saveLocalStore(store);

    return { ok: true, booking, slot };
  },

  async getSafetyAlerts() {
    const store = loadLocalStore();
    return [...store.safety_alerts]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20);
  },

  async createSafetyAlert({ trigger_phrase, cover_response, location_hint = '', incident_hash, user_id = 'demo-user' }) {
    const store = loadLocalStore();
    const alert: SafetyAlert = {
      id: nextSeq(store, 'safety_alerts'),
      user_id,
      trigger_phrase,
      cover_response,
      location_hint,
      incident_hash,
      dispatched_to: 'NGO-181',
      status: 'pending',
      created_at: nowIso(),
    };
    store.safety_alerts.push(alert);
    saveLocalStore(store);
    return alert;
  },

  async getPublishedStories() {
    const store = loadLocalStore();
    return store.skill_stories
      .filter((s) => s.is_published === 1)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20);
  },

  async createStory({ story_type = 'recipe', raw_text, curated_text, language = 'hi' }) {
    const store = loadLocalStore();
    const story: SkillStory = {
      id: nextSeq(store, 'skill_stories'),
      story_type,
      raw_text,
      curated_text,
      language,
      is_published: 1,
      created_at: nowIso(),
    };
    store.skill_stories.push(story);
    saveLocalStore(store);
    return story;
  },

  async getDashboard() {
    const store = loadLocalStore();
    const listingMap = new Map(store.listings.map((l) => [l.id, l.title]));

    return {
      marketplace: {
        listings: store.listings
          .filter((l) => l.is_active === 1)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .slice(0, 10),
        orders: [...store.orders]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 10)
          .map((o) => ({ ...o, listing_title: listingMap.get(o.listing_id) ?? 'Item' })),
        earnings_total: store.earnings
          .filter((e) => e.seller_id === 'demo-seller')
          .reduce((sum, e) => sum + e.amount_inr, 0),
      },
      wellness: {
        checkins: [...store.wellness_checkins]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5),
        slots: [...store.counselor_slots]
          .sort((a, b) => a.available_at.localeCompare(b.available_at))
          .slice(0, 5),
        bookings: [...store.counselor_bookings]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5),
      },
      safety: {
        alerts: [...store.safety_alerts]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 5),
      },
      stories: [...store.skill_stories]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 5),
      ts: nowIso(),
      storage_mode: 'local-json',
    };
  },
};

export function getDbRepo(): DbRepo {
  return process.env.TURSO_DATABASE_URL ? tursoRepo : localRepo;
}
