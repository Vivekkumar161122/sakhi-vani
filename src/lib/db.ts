/**
 * SakhiVani – Zero-Dependency, Vercel-Friendly Data Layer
 *
 * Uses pure Node.js + TypeScript with zero third-party database clients.
 * - Locally: persists to `./data/sakhivani-data.json`
 * - On Vercel (`VERCEL=1`): persists in-memory + `os.tmpdir()/sakhivani-data.json`,
 *   paired with client-side snapshot synchronization so cross-lambda calls
 *   on Vercel never lose state.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface Listing {
  id: number;
  seller_id: string;
  title: string;
  description: string;
  category: 'food' | 'craft' | 'service' | string;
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
  status: 'pending' | 'acknowledged' | 'resolved' | string;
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

export interface StoreData {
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

function futureIso(daysOffset: number, hour: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

function nowIso(): string {
  return new Date().toISOString();
}

function getStoreFilePath(): string {
  if (process.env.LOCAL_DATA_PATH) return process.env.LOCAL_DATA_PATH;
  if (process.env.VERCEL === '1' || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join(os.tmpdir(), 'sakhivani-data.json');
  }
  return path.join(process.cwd(), 'data', 'sakhivani-data.json');
}

export function createSeedStore(): StoreData {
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
        title: 'Tailoring & Blouse Stitching',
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

let _memStore: StoreData | null = null;

function loadStore(): StoreData {
  if (_memStore) return _memStore;
  const filePath = getStoreFilePath();
  try {
    if (fs.existsSync(filePath)) {
      _memStore = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as StoreData;
      return _memStore;
    }
  } catch {
    // Fall back cleanly to fresh seed
  }
  _memStore = createSeedStore();
  saveStore(_memStore);
  return _memStore;
}

function saveStore(store: StoreData): void {
  _memStore = store;
  const filePath = getStoreFilePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf-8');
  } catch {
    // Graceful in-memory fallback on read-only filesystems
  }
}

function nextSeq(store: StoreData, table: string): number {
  store.seq[table] = (store.seq[table] ?? 0) + 1;
  return store.seq[table];
}

export const dbRepo = {
  getListings(): Listing[] {
    const store = loadStore();
    return store.listings
      .filter((l) => l.is_active === 1)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  },

  getListingById(id: number): Listing | null {
    const store = loadStore();
    return store.listings.find((l) => l.id === id) ?? null;
  },

  upsertListing(input: {
    id?: number;
    title: string;
    description?: string;
    category?: string;
    price_inr: number;
    unit?: string;
    stock: number;
    language?: string;
    seller_id?: string;
  }): { action: 'created' | 'updated'; listing: Listing } {
    const store = loadStore();
    const sellerId = input.seller_id ?? 'demo-seller';
    const normalizedTitle = input.title.trim().toLowerCase();
    const existing = store.listings.find(
      (l) =>
        (input.id && l.id === input.id) ||
        (l.seller_id === sellerId && l.title.trim().toLowerCase() === normalizedTitle)
    );
    const ts = nowIso();

    if (existing) {
      existing.title = input.title.trim();
      existing.description = input.description ?? existing.description;
      existing.category = input.category ?? existing.category;
      existing.price_inr = input.price_inr;
      existing.unit = input.unit ?? existing.unit;
      existing.stock = input.stock;
      existing.language = input.language ?? existing.language;
      existing.is_active = 1;
      existing.updated_at = ts;
      saveStore(store);
      return { action: 'updated', listing: existing };
    }

    const created: Listing = {
      id: nextSeq(store, 'listings'),
      seller_id: sellerId,
      title: input.title.trim(),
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
    saveStore(store);
    return { action: 'created', listing: created };
  },

  bookOrder(input: {
    listing_id: number;
    quantity?: number;
    buyer_name?: string;
    fallback_listing?: Partial<Listing>;
  }):
    | { ok: true; order: Order; listing: Listing; earnings_total: number; net_earned: number }
    | { ok: false; status: number; error: string } {
    const store = loadStore();
    const quantity = Math.max(1, input.quantity ?? 1);
    const buyer_name = input.buyer_name?.trim() || 'Guest';

    let listing = store.listings.find((l) => l.id === input.listing_id && l.is_active === 1);

    // Serverless cross-lambda resilience: hydrate from client listing snapshot if cold lambda missed it
    if (!listing && input.fallback_listing?.title && input.fallback_listing.price_inr != null) {
      const ts = nowIso();
      listing = {
        id: input.listing_id,
        seller_id: input.fallback_listing.seller_id ?? 'demo-seller',
        title: input.fallback_listing.title,
        description: input.fallback_listing.description ?? '',
        category: input.fallback_listing.category ?? 'food',
        price_inr: Number(input.fallback_listing.price_inr),
        unit: input.fallback_listing.unit ?? 'piece',
        stock: Number(input.fallback_listing.stock ?? quantity),
        language: input.fallback_listing.language ?? 'hi',
        is_active: 1,
        created_at: ts,
        updated_at: ts,
      };
      store.listings.push(listing);
      store.seq.listings = Math.max(store.seq.listings ?? 0, listing.id);
    }

    if (!listing) return { ok: false, status: 404, error: 'Listing not found or inactive' };
    if (listing.stock < quantity) {
      return { ok: false, status: 409, error: `Only ${listing.stock} ${listing.unit}(s) available for "${listing.title}"` };
    }

    const total = Number((listing.price_inr * quantity).toFixed(2));
    const netEarned = Number((total * 0.93).toFixed(2));
    const ts = nowIso();
    const order: Order = {
      id: nextSeq(store, 'orders'),
      listing_id: listing.id,
      listing_title: listing.title,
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
      amount_inr: netEarned,
      created_at: ts,
    });
    saveStore(store);

    const earnings_total = Number(
      store.earnings
        .filter((e) => e.seller_id === listing.seller_id)
        .reduce((sum, e) => sum + e.amount_inr, 0)
        .toFixed(2)
    );

    return { ok: true, order, listing, earnings_total, net_earned: netEarned };
  },

  getWellnessCheckins(): WellnessCheckin[] {
    const store = loadStore();
    return [...store.wellness_checkins].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20);
  },

  logWellness(input: {
    mood_score: number;
    stress_score: number;
    notes?: string;
    language?: string;
    user_id?: string;
  }): { checkin: WellnessCheckin; next_slot: CounselorSlot | null } {
    const store = loadStore();
    const checkin: WellnessCheckin = {
      id: nextSeq(store, 'wellness_checkins'),
      user_id: input.user_id ?? 'demo-user',
      mood_score: Math.min(5, Math.max(1, Math.round(input.mood_score))),
      stress_score: Math.min(5, Math.max(1, Math.round(input.stress_score))),
      notes: input.notes ?? '',
      language: input.language ?? 'hi',
      created_at: nowIso(),
    };
    store.wellness_checkins.push(checkin);
    saveStore(store);

    const now = nowIso();
    const next_slot =
      store.counselor_slots
        .filter((s) => s.is_booked === 0 && s.available_at > now)
        .sort((a, b) => a.available_at.localeCompare(b.available_at))[0] ?? null;

    return { checkin, next_slot };
  },

  getCounselorData(): { slots: CounselorSlot[]; bookings: CounselorBooking[] } {
    const store = loadStore();
    return {
      slots: [...store.counselor_slots].sort((a, b) => a.available_at.localeCompare(b.available_at)),
      bookings: [...store.counselor_bookings]
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 20),
    };
  },

  bookCounselor(input: {
    slot_id: number;
    user_name?: string;
    callback_ph?: string;
    notes?: string;
    user_id?: string;
  }): { ok: true; booking: CounselorBooking; slot: CounselorSlot } | { ok: false; status: number; error: string } {
    const store = loadStore();
    const slot = store.counselor_slots.find((s) => s.id === input.slot_id && s.is_booked === 0);
    if (!slot) return { ok: false, status: 404, error: 'Slot not found or already booked' };

    const booking: CounselorBooking = {
      id: nextSeq(store, 'counselor_bookings'),
      slot_id: input.slot_id,
      user_id: input.user_id ?? 'demo-user',
      user_name: input.user_name ?? 'Sakhi Member',
      callback_ph: input.callback_ph ?? '',
      notes: input.notes ?? '',
      created_at: nowIso(),
    };
    store.counselor_bookings.push(booking);
    slot.is_booked = 1;
    saveStore(store);

    return { ok: true, booking, slot };
  },

  getSafetyAlerts(): SafetyAlert[] {
    const store = loadStore();
    return [...store.safety_alerts].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 20);
  },

  createSafetyAlert(input: {
    trigger_phrase: string;
    cover_response: string;
    location_hint?: string;
    incident_hash: string;
    user_id?: string;
  }): SafetyAlert {
    const store = loadStore();
    const alert: SafetyAlert = {
      id: nextSeq(store, 'safety_alerts'),
      user_id: input.user_id ?? 'demo-user',
      trigger_phrase: input.trigger_phrase,
      cover_response: input.cover_response,
      location_hint: input.location_hint ?? '',
      incident_hash: input.incident_hash,
      dispatched_to: 'NGO-181',
      status: 'pending',
      created_at: nowIso(),
    };
    store.safety_alerts.push(alert);
    saveStore(store);
    return alert;
  },

  updateSafetyStatus(id: number, status: 'pending' | 'acknowledged' | 'resolved'): SafetyAlert | null {
    const store = loadStore();
    const alert = store.safety_alerts.find((a) => a.id === id);
    if (!alert) return null;
    alert.status = status;
    saveStore(store);
    return alert;
  },

  getPublishedStories(): SkillStory[] {
    const store = loadStore();
    return store.skill_stories
      .filter((s) => s.is_published === 1)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20);
  },

  createStory(input: {
    story_type?: string;
    raw_text: string;
    curated_text: string;
    language?: string;
  }): SkillStory {
    const store = loadStore();
    const story: SkillStory = {
      id: nextSeq(store, 'skill_stories'),
      story_type: input.story_type ?? 'recipe',
      raw_text: input.raw_text,
      curated_text: input.curated_text,
      language: input.language ?? 'hi',
      is_published: 1,
      created_at: nowIso(),
    };
    store.skill_stories.push(story);
    saveStore(store);
    return story;
  },

  resetDemo(): void {
    const fresh = createSeedStore();
    saveStore(fresh);
  },

  getDashboard() {
    const store = loadStore();
    const listingMap = new Map(store.listings.map((l) => [l.id, l.title]));

    return {
      marketplace: {
        listings: store.listings
          .filter((l) => l.is_active === 1)
          .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
          .slice(0, 20),
        orders: [...store.orders]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 20)
          .map((o) => ({ ...o, listing_title: o.listing_title ?? listingMap.get(o.listing_id) ?? 'Item' })),
        earnings_total: Number(
          store.earnings
            .filter((e) => e.seller_id === 'demo-seller')
            .reduce((sum, e) => sum + e.amount_inr, 0)
            .toFixed(2)
        ),
      },
      wellness: {
        checkins: [...store.wellness_checkins]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 10),
        slots: [...store.counselor_slots].sort((a, b) => a.available_at.localeCompare(b.available_at)),
        bookings: [...store.counselor_bookings]
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 10),
      },
      safety: {
        alerts: [...store.safety_alerts].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10),
      },
      stories: [...store.skill_stories].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10),
      ts: nowIso(),
      storage_mode: 'zero-dep-store' as const,
      gemini_configured: Boolean(process.env.GEMINI_API_KEY),
    };
  },
};
