import { dbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { listing_id, quantity = 1, buyer_name = 'Guest', fallback_listing } = body;

  if (!listing_id) {
    return NextResponse.json({ error: 'listing_id required' }, { status: 400 });
  }

  const result = dbRepo.bookOrder({
    listing_id: Number(listing_id),
    quantity: Number(quantity),
    buyer_name,
    fallback_listing,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    {
      order: result.order,
      listing: result.listing,
      earnings_total: result.earnings_total,
      net_earned: result.net_earned,
    },
    { status: 201 }
  );
}
