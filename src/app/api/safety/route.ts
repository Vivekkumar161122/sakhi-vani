import { getDbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';

export const dynamic = 'force-dynamic';

export async function GET() {
  const repo = getDbRepo();
  const alerts = await repo.getSafetyAlerts();
  return NextResponse.json(alerts);
}

export async function POST(req: NextRequest) {
  const repo = getDbRepo();
  const body = await req.json();
  const {
    trigger_phrase = 'urgent pickle dispatch',
    cover_response = 'Bilkul, aapka dabba kal subah tak pahunch jayega.',
    location_hint = '',
    user_id = 'demo-user',
  } = body;

  const incident_hash = createHash('sha256')
    .update(`${user_id}:${trigger_phrase}:${Date.now()}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();

  const alert = await repo.createSafetyAlert({
    trigger_phrase,
    cover_response,
    location_hint,
    incident_hash,
    user_id,
  });

  return NextResponse.json(
    {
      alert,
      message: 'Alert silently dispatched. Speaking cover response.',
      cover_audio_text: cover_response,
    },
    { status: 201 }
  );
}
