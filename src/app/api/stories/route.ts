import { dbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function stripPII(text: string): string {
  return text
    .replace(/\b\d{10}\b/g, '[PHONE]')
    .replace(/\b\d{12}\b/g, '[AADHAAR]')
    .replace(/मेरा नाम \S+ है/gi, 'ek sakhi ka naam')
    .replace(/my name is \w+/gi, 'a community member');
}

export async function GET() {
  return NextResponse.json(dbRepo.getPublishedStories());
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const { story_type = 'recipe', raw_text, language = 'hi' } = body;

  if (!raw_text) {
    return NextResponse.json({ error: 'raw_text required' }, { status: 400 });
  }

  const story = dbRepo.createStory({
    story_type,
    raw_text,
    curated_text: stripPII(raw_text),
    language,
  });

  return NextResponse.json({ story }, { status: 201 });
}
