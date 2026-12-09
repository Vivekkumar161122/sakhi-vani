import { dbRepo } from '@/lib/db';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(dbRepo.getDashboard());
}

export async function POST() {
  dbRepo.resetDemo();
  return NextResponse.json(dbRepo.getDashboard());
}
