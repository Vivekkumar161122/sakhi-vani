import { getDbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const repo = getDbRepo();
  const data = await repo.getCounselorData();
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const repo = getDbRepo();
  const body = await req.json();
  const { slot_id, user_name, callback_ph, notes, user_id } = body;

  if (!slot_id) {
    return NextResponse.json({ error: 'slot_id required' }, { status: 400 });
  }

  const result = await repo.bookCounselor({
    slot_id: Number(slot_id),
    user_name,
    callback_ph,
    notes,
    user_id,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ booking: result.booking, slot: result.slot }, { status: 201 });
}
