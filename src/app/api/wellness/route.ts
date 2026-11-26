import { getDbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const repo = getDbRepo();
  const checkins = await repo.getWellnessCheckins();
  return NextResponse.json(checkins);
}

export async function POST(req: NextRequest) {
  const repo = getDbRepo();
  const body = await req.json();
  const { mood_score, stress_score, notes, language, user_id } = body;

  if (mood_score == null || stress_score == null) {
    return NextResponse.json({ error: 'mood_score and stress_score are required (1-5)' }, { status: 400 });
  }

  const result = await repo.logWellness({
    mood_score: Number(mood_score),
    stress_score: Number(stress_score),
    notes,
    language,
    user_id,
  });

  return NextResponse.json(result, { status: 201 });
}
