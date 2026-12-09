/**
 * SakhiVani – Precision Multilingual NLU Engine (Zero-Dependency)
 *
 * Extracts structured intent & entities from Hinglish, Hindi, Punjabi,
 * Tamil, Bengali, and English utterances for zero-dependency edge execution.
 */

import type { Listing, CounselorSlot } from './db';

export type ParsedIntent =
  | {
      type: 'trigger_safety';
      trigger_phrase: string;
      cover_response: string;
      reply: string;
    }
  | {
      type: 'book_counselor';
      slot_id: number;
      counselor_name: string;
      user_name: string;
      reply: string;
    }
  | {
      type: 'log_wellness';
      mood_score: number;
      stress_score: number;
      notes: string;
      reply: string;
    }
  | {
      type: 'capture_story';
      story_type: 'recipe' | 'advice' | 'story';
      raw_text: string;
      reply: string;
    }
  | {
      type: 'search_and_book';
      listing_id: number;
      listing_title: string;
      quantity: number;
      buyer_name: string;
      reply: string;
    }
  | {
      type: 'upsert_listing';
      title: string;
      description: string;
      category: 'food' | 'craft' | 'service';
      price_inr: number;
      unit: string;
      stock: number;
      isCorrection: boolean;
      reply: string;
    };

const HINDI_NUMBERS: Record<string, number> = {
  ek: 1,
  one: 1,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  chaar: 4,
  four: 4,
  paanch: 5,
  panch: 5,
  five: 5,
  chhe: 6,
  che: 6,
  six: 6,
  saat: 7,
  seven: 7,
  aath: 8,
  eight: 8,
  nau: 9,
  nine: 9,
  das: 10,
  ten: 10,
  barah: 12,
  pandrah: 15,
  bees: 20,
  pachees: 25,
  tees: 30,
  chalis: 40,
  pachaas: 50,
  sau: 100,
  'dedh sau': 150,
  'do sau': 200,
  'paanch sau': 500,
};

function extractNumbers(text: string): number[] {
  const nums: number[] = [];
  const digitMatches = text.match(/\d+(?:\.\d+)?/g);
  if (digitMatches) {
    for (const m of digitMatches) nums.push(Number(m));
  }
  const lower = text.toLowerCase();
  for (const [word, val] of Object.entries(HINDI_NUMBERS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower) && !nums.includes(val)) {
      nums.push(val);
    }
  }
  return nums;
}

function extractPriceAndStock(text: string, fallbackPrice = 120, fallbackStock = 8) {
  const lower = text.toLowerCase();

  // Explicit price pattern: "120 rupaye", "rs 130", "₹150", "price 130"
  const priceMatch =
    lower.match(/(?:₹|rs\.?|price|rate|keemat)\s*(\d+(?:\.\d+)?)/i) ||
    lower.match(/(\d+(?:\.\d+)?)\s*(?:rupaye|rupees|rs|inr|₹)/i);

  // Explicit stock/quantity pattern: "8 dabbey", "sirf 5", "stock 10", "5 pieces"
  const stockMatch =
    lower.match(/(?:sirf|only|stock|qty|quantity)\s*(\d+)/i) ||
    lower.match(/(\d+)\s*(?:dabba|dabbey|dabbe|piece|pieces|pcs|ghanta|ghante|hours?|kg|kilo|plate|plates|pack|packets|set)/i);

  let price = priceMatch ? Number(priceMatch[1]) : undefined;
  let stock = stockMatch ? Number(stockMatch[1]) : undefined;

  // Handle "8 nahi, sirf 5" correction pattern — pick the revised number
  const correctionMatch = lower.match(/(\d+)\s*nahi[\s,]*(?:sirf|only)?\s*(\d+)/i);
  if (correctionMatch) {
    stock = Number(correctionMatch[2]);
  }

  const allNums = extractNumbers(text).filter((n) => !Number.isNaN(n));
  if (price === undefined && stock === undefined && allNums.length >= 2) {
    // Larger number is typically INR price, smaller is quantity
    const sorted = [...allNums].sort((a, b) => b - a);
    price = sorted[0];
    stock = sorted[1];
  } else if (price === undefined && allNums.length === 1) {
    if (allNums[0] >= 30) price = allNums[0];
    else stock = allNums[0];
  } else if (stock === undefined && allNums.length >= 1) {
    const candidate = allNums.find((n) => n !== price);
    if (candidate !== undefined) stock = candidate;
  }

  return {
    price_inr: price ?? fallbackPrice,
    stock: stock ?? fallbackStock,
    hasExplicitPrice: price !== undefined,
    hasExplicitStock: stock !== undefined,
  };
}

function detectUnit(text: string): string {
  const lower = text.toLowerCase();
  if (/dabba|dabbey|dabbe|tiffin/.test(lower)) return 'dabba';
  if (/ghanta|ghante|hour|hr/.test(lower)) return 'ghanta';
  if (/kg|kilo/.test(lower)) return 'kg';
  if (/plate/.test(lower)) return 'plate';
  if (/packet|pack/.test(lower)) return 'packet';
  if (/bottle/.test(lower)) return 'bottle';
  return 'piece';
}

function detectCategory(text: string): 'food' | 'craft' | 'service' {
  const lower = text.toLowerCase();
  if (/dupatta|phulkari|craft|embroidery|bangle|diya|pottery|saree|basket|handmade/.test(lower)) {
    return 'craft';
  }
  if (/tailor|stitch|blouse|tutor|tuition|mehendi|counsel|service|ghanta|hour/.test(lower)) {
    return 'service';
  }
  return 'food';
}

function extractTitle(text: string, listings: Listing[], isCorrection = false): string {
  const lower = text.toLowerCase();
  // Match existing listing first
  for (const l of listings) {
    const words = l.title.toLowerCase().split(/\s+/).filter((w) => w.length > 3);
    if (words.some((w) => lower.includes(w))) {
      return l.title;
    }
  }
  if (/rajma/.test(lower)) return 'Homemade Rajma Chawal Dabba';
  if (/phulkari|dupatta/.test(lower)) return 'Handmade Phulkari Dupatta';
  if (/tailor|blouse|stitch/.test(lower)) return 'Tailoring & Blouse Stitching';
  if (/paratha|roti|paneer|biryani|khana|tiffin/.test(lower)) return 'Ghar Ka Fresh Tiffin Dabba';
  if (/papad|laddu|ladoo|sweets|mithai/.test(lower)) return 'Homemade Traditional Snacks';
  if (/diya|clay|candle/.test(lower)) return 'Handcrafted Terracotta Diyas';
  if (/mehendi/.test(lower)) return 'Bridal & Festive Mehendi Service';

  // If this is a mid-sentence correction without an item name, target the active listing
  if (isCorrection && listings.length > 0) {
    return listings[0].title;
  }

  // Fallback clean title from utterance
  const cleaned = text
    .replace(/(?:mera|meri|mere|list karo|add|update|sirf|nahi|rakh do|aur|price|karo|rupaye|rs|₹|\d+|[.,!?])/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length >= 4 && cleaned.length <= 42) {
    return cleaned.replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return listings[0]?.title ?? 'Homemade Rajma Chawal Dabba';
}

export function parseVoiceUtterance(
  utterance: string,
  context: { listings: Listing[]; slots: CounselorSlot[] }
): ParsedIntent {
  const lower = utterance.toLowerCase();

  // 1. Covert Safety Trigger (highest priority)
  if (/achar|pickle|mirchi|aam ka achar|urgent.*dispatch|safety alert/.test(lower)) {
    const cover =
      'Bilkul didi, aapka mirchi achar ka urgent order confirm ho gaya hai. Kal subah dispatch ho jayega, bilkul chinta mat kijiye.';
    return {
      type: 'trigger_safety',
      trigger_phrase: utterance,
      cover_response: cover,
      reply: cover,
    };
  }

  // 2. Book Counselor Slot (avoid false match when ordering a product for someone named Priya/Meena)
  const hasOrderVerb = /\b(order|buy|kharid|mangwa)\b/.test(lower);
  const hasProductWord = context.listings.some((l) =>
    l.title
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.length > 3 && lower.includes(w))
  );
  const hasCounselorCue =
    /counselor|counsellor|didi se baat|akka se baat|session book|appointment|meena didi|priya akka|sunita ji|fatima baji/.test(
      lower
    ) ||
    (!hasOrderVerb && !hasProductWord && /\b(meena|priya|sunita|fatima)\b/.test(lower));

  if (hasCounselorCue) {
    const freeSlots = context.slots.filter((s) => s.is_booked === 0);
    const matchedSlot =
      freeSlots.find((s) => lower.includes(s.counselor_name.split(' ')[0].toLowerCase())) ??
      freeSlots[0] ??
      context.slots[0];

    const slotId = matchedSlot?.id ?? 1;
    const counselorName = matchedSlot?.counselor_name ?? 'Meena Didi';

    return {
      type: 'book_counselor',
      slot_id: slotId,
      counselor_name: counselorName,
      user_name: 'Sakhi Member',
      reply: `Ji didi, ${counselorName} ke saath aapka confidential peer-counseling session confirm ho gaya hai. Aap akele nahi hain.`,
    };
  }

  // 3. Wellness Check-In
  if (/thak|stress|mood|pareshan|udas|sad|anxious|tension|neend|tired|cry|dar/.test(lower)) {
    const nums = extractNumbers(utterance);
    const mood = nums[0] && nums[0] <= 5 ? nums[0] : /bahut|very|zyada/.test(lower) ? 1 : 2;
    const stress = /bahut|zyada|high|tension|dar/.test(lower) ? 5 : 4;
    const freeSlot = context.slots.find((s) => s.is_booked === 0);

    return {
      type: 'log_wellness',
      mood_score: mood,
      stress_score: stress,
      notes: utterance,
      reply: freeSlot
        ? `Maine aapka check-in privately save kar liya hai didi. Kya main ${freeSlot.counselor_name} ke saath ek free call slot book kar doon?`
        : 'Maine aapka wellness check-in privately save kar liya hai didi. Main yahin hoon aapke saath.',
    };
  }

  // 4. Chai & Skill Circle Story
  if (/recipe|story|kahani|dadi|nani|share karna|advice|tips|nuskha|skill/.test(lower)) {
    const storyType: 'recipe' | 'advice' | 'story' = /recipe|masala|rajma|achar|cook/.test(lower)
      ? 'recipe'
      : /advice|tip|seekh|business/.test(lower)
      ? 'advice'
      : 'story';
    return {
      type: 'capture_story',
      story_type: storyType,
      raw_text: utterance,
      reply:
        'Bahut hi badhiya! Maine personal details hata kar aapka voice card Chai & Skill Circle mein publish kar diya hai.',
    };
  }

  // 5. Place Order / Book Existing Listing
  if (/\b(order|buy|kharid|chahiye|book|mangwa)\b/.test(lower) && !/\b(list|sell|bechna|catalog)\b/.test(lower)) {
    const matched =
      context.listings.find((l) =>
        l.title
          .toLowerCase()
          .split(/\s+/)
          .some((w) => w.length > 3 && lower.includes(w))
      ) ?? context.listings[0];

    if (matched) {
      const { stock: qty } = extractPriceAndStock(utterance, matched.price_inr, 1);
      const safeQty = Math.max(1, Math.min(qty || 1, 20));
      const buyerMatch = utterance.match(/(?:for|naam|buyer)\s+([a-zA-Z]+)/i);
      const buyerName = buyerMatch ? buyerMatch[1] : 'Ananya';

      return {
        type: 'search_and_book',
        listing_id: matched.id,
        listing_title: matched.title,
        quantity: safeQty,
        buyer_name: buyerName,
        reply: `Done didi! ${safeQty} ${matched.unit} ${matched.title} ka order ${buyerName} ke liye confirm ho gaya (Total ₹${
          matched.price_inr * safeQty
        }).`,
      };
    }
  }

  // 6. Upsert or Mid-Sentence Correct Marketplace Listing
  const isCorrection = /\b(nahi|update|change|sirf|rakh do|revise|instead|badal)\b/.test(lower);
  const title = extractTitle(utterance, context.listings, isCorrection);
  const existing = context.listings.find((l) => l.title === title);
  const parsed = extractPriceAndStock(
    utterance,
    existing?.price_inr ?? 120,
    existing?.stock ?? 8
  );
  const unit = existing && isCorrection && !/dabba|piece|ghanta|kg/.test(lower)
    ? existing.unit
    : detectUnit(utterance);
  const category = existing ? (existing.category as 'food' | 'craft' | 'service') : detectCategory(utterance);

  return {
    type: 'upsert_listing',
    title,
    description: existing?.description || 'Fresh homemade offering listed via SakhiVani voice',
    category,
    price_inr: parsed.price_inr,
    unit,
    stock: parsed.stock,
    isCorrection,
    reply: isCorrection
      ? `Samajh gayi didi! Update kar diya hai: ${title} ab ₹${parsed.price_inr}/${unit} par ${parsed.stock} ${unit}s available hain.`
      : `Badhiya didi! ${title} ab ₹${parsed.price_inr}/${unit} aur ${parsed.stock} ${unit}s ke saath live hai.`,
  };
}
