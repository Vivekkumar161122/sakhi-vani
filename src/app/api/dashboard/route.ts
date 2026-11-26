import { getDbRepo } from '@/lib/db';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const repo = getDbRepo();
  const data = await repo.getDashboard();
  return NextResponse.json(data);
}
