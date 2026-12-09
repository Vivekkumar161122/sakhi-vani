import { dbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(dbRepo.getSafetyAlerts());
}

export async function POST(req: NextRequest) {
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

  const alert = dbRepo.createSafetyAlert({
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

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const { id, status } = body;
  if (!id || !['pending', 'acknowledged', 'resolved'].includes(status)) {
    return NextResponse.json({ error: 'Valid id and status required' }, { status: 400 });
  }
  const updated = dbRepo.updateSafetyStatus(Number(id), status);
  if (!updated) {
    return NextResponse.json({ error: 'Alert not found' }, { status: 404 });
  }
  return NextResponse.json({ alert: updated });
}
