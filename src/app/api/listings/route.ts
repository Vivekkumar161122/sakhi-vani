import { dbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id');
  if (id) {
    const row = dbRepo.getListingById(Number(id));
    return NextResponse.json(row ?? { error: 'not found' }, { status: row ? 200 : 404 });
  }
  return NextResponse.json(dbRepo.getListings());
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { id, title, description, category, price_inr, unit, stock, language, seller_id } = body;

  if (!title || price_inr == null || stock == null) {
    return NextResponse.json({ error: 'title, price_inr, stock are required' }, { status: 400 });
  }

  const result = dbRepo.upsertListing({
    id: id != null ? Number(id) : undefined,
    title,
    description,
    category,
    price_inr: Number(price_inr),
    unit,
    stock: Number(stock),
    language,
    seller_id,
  });

  return NextResponse.json(result, { status: result.action === 'created' ? 201 : 200 });
}
