import { getDbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const repo = getDbRepo();
  const body = await req.json();
  const { listing_id, quantity = 1, buyer_name = 'Guest' } = body;

  if (!listing_id) {
    return NextResponse.json({ error: 'listing_id required' }, { status: 400 });
  }

  const result = await repo.bookOrder({
    listing_id: Number(listing_id),
    quantity: Number(quantity),
    buyer_name,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json(
    { order: result.order, listing: result.listing, earnings_total: result.earnings_total },
    { status: 201 }
  );
}
