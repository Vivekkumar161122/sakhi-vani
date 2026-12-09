/**
 * SakhiVani – Client-Synced Zero-Dependency Store
 *
 * Keeps the interactive dashboard 100% consistent across Vercel multi-lambda
 * serverless invocations and page reloads using localStorage + server-returned
 * mutation payloads.
 */

import type {
  Listing,
  Order,
  WellnessCheckin,
  CounselorSlot,
  CounselorBooking,
  SafetyAlert,
  SkillStory,
} from './db';

export interface DashboardData {
  marketplace: {
    listings: Listing[];
    orders: Order[];
    earnings_total: number;
  };
  wellness: {
    checkins: WellnessCheckin[];
    slots: CounselorSlot[];
    bookings: CounselorBooking[];
  };
  safety: {
    alerts: SafetyAlert[];
  };
  stories: SkillStory[];
  ts: string;
  storage_mode?: string;
  gemini_configured?: boolean;
}

const STORAGE_KEY = 'sakhivani_dashboard_v1';

export function loadCachedDashboard(): DashboardData | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as DashboardData) : null;
  } catch {
    return null;
  }
}

export function saveCachedDashboard(data: DashboardData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearCachedDashboard(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Merges server seed/dashboard data with any locally persisted mutations so
 * Vercel cold starts never wipe out in-progress demo state.
 */
export function mergeServerWithCache(serverData: DashboardData): DashboardData {
  const cached = loadCachedDashboard();
  if (!cached) {
    saveCachedDashboard(serverData);
    return serverData;
  }

  // Merge listings by id/title keeping latest updated_at
  const listingMap = new Map<number, Listing>();
  for (const l of serverData.marketplace.listings) listingMap.set(l.id, l);
  for (const l of cached.marketplace.listings) {
    const existing = listingMap.get(l.id);
    if (!existing || l.updated_at > existing.updated_at) {
      listingMap.set(l.id, l);
    }
  }

  const mergeById = <T extends { id: number }>(a: T[], b: T[]): T[] => {
    const map = new Map<number, T>();
    for (const item of a) map.set(item.id, item);
    for (const item of b) map.set(item.id, item);
    return Array.from(map.values());
  };

  // Slots: preserve booked state from either server or cache
  const slotMap = new Map<number, CounselorSlot>();
  for (const s of serverData.wellness.slots) slotMap.set(s.id, { ...s });
  for (const s of cached.wellness.slots) {
    const cur = slotMap.get(s.id);
    if (cur && s.is_booked === 1) cur.is_booked = 1;
    else if (!cur) slotMap.set(s.id, s);
  }

  const mergedOrders = mergeById(serverData.marketplace.orders, cached.marketplace.orders).sort(
    (a, b) => b.created_at.localeCompare(a.created_at)
  );

  const earningsTotal = Math.max(
    serverData.marketplace.earnings_total,
    cached.marketplace.earnings_total
  );

  const merged: DashboardData = {
    marketplace: {
      listings: Array.from(listingMap.values()).sort((a, b) =>
        b.updated_at.localeCompare(a.updated_at)
      ),
      orders: mergedOrders,
      earnings_total: earningsTotal,
    },
    wellness: {
      checkins: mergeById(serverData.wellness.checkins, cached.wellness.checkins).sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
      slots: Array.from(slotMap.values()).sort((a, b) =>
        a.available_at.localeCompare(b.available_at)
      ),
      bookings: mergeById(serverData.wellness.bookings, cached.wellness.bookings).sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
    },
    safety: {
      alerts: mergeById(serverData.safety.alerts, cached.safety.alerts).sort((a, b) =>
        b.created_at.localeCompare(a.created_at)
      ),
    },
    stories: mergeById(serverData.stories, cached.stories).sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    ),
    ts: new Date().toISOString(),
    storage_mode: serverData.storage_mode,
    gemini_configured: serverData.gemini_configured,
  };

  saveCachedDashboard(merged);
  return merged;
}

/**
 * Applies a single API tool mutation result directly into DashboardData.
 */
export function applyToolResultToDashboard(
  current: DashboardData | null,
  toolName: string,
  result: Record<string, unknown>
): DashboardData | null {
  if (!current || result.error) return current;

  const next: DashboardData = {
    ...current,
    marketplace: {
      listings: [...current.marketplace.listings],
      orders: [...current.marketplace.orders],
      earnings_total: current.marketplace.earnings_total,
    },
    wellness: {
      checkins: [...current.wellness.checkins],
      slots: current.wellness.slots.map((s) => ({ ...s })),
      bookings: [...current.wellness.bookings],
    },
    safety: {
      alerts: [...current.safety.alerts],
    },
    stories: [...current.stories],
    ts: new Date().toISOString(),
  };

  if (toolName === 'upsert_listing' && result.listing) {
    const l = result.listing as Listing;
    const idx = next.marketplace.listings.findIndex(
      (item) => item.id === l.id || item.title.toLowerCase() === l.title.toLowerCase()
    );
    if (idx >= 0) next.marketplace.listings[idx] = l;
    else next.marketplace.listings.unshift(l);
  } else if (toolName === 'search_and_book' && result.order && result.listing) {
    const ord = result.order as Order;
    const l = result.listing as Listing;
    const idx = next.marketplace.listings.findIndex((item) => item.id === l.id);
    if (idx >= 0) next.marketplace.listings[idx] = l;
    next.marketplace.orders.unshift({ ...ord, listing_title: ord.listing_title ?? l.title });
    const earned = Number((ord.total_inr * 0.93).toFixed(2));
    next.marketplace.earnings_total = Number(
      Math.max(Number(result.earnings_total ?? 0), next.marketplace.earnings_total + earned).toFixed(2)
    );
  } else if (toolName === 'log_wellness' && result.checkin) {
    next.wellness.checkins.unshift(result.checkin as WellnessCheckin);
  } else if (toolName === 'book_counselor' && result.booking && result.slot) {
    const bookedSlot = result.slot as CounselorSlot;
    const slotIdx = next.wellness.slots.findIndex((s) => s.id === bookedSlot.id);
    if (slotIdx >= 0) next.wellness.slots[slotIdx] = bookedSlot;
    next.wellness.bookings.unshift(result.booking as CounselorBooking);
  } else if (toolName === 'trigger_safety' && result.alert) {
    next.safety.alerts.unshift(result.alert as SafetyAlert);
  } else if (toolName === 'capture_story' && result.story) {
    next.stories.unshift(result.story as SkillStory);
  }

  saveCachedDashboard(next);
  return next;
}
