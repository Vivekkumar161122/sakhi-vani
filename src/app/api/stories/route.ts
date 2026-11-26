import { getDbRepo } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

function stripPII(text: string): string {
  return text
    .replace(/\b\d{10}\b/g, '[PHONE]')
    .replace(/\b\d{12}\b/g, '[AADHAAR]')
    .replace(/मेरा नाम \S+ है/gi, 'ek mahila ka naam hai')
    .replace(/my name is \w+/gi, "a woman's name");
}

export async function GET() {
  const repo = getDbRepo();
  const stories = await repo.getPublishedStories();
  return NextResponse.json(stories);
}

export async function POST(req: NextRequest) {
  const repo = getDbRepo();
  const body = await req.json();
  const { story_type = 'recipe', raw_text, language = 'hi' } = body;

  if (!raw_text) {
    return NextResponse.json({ error: 'raw_text required' }, { status: 400 });
  }

  const story = await repo.createStory({
    story_type,
    raw_text,
    curated_text: stripPII(raw_text),
    language,
  });

  return NextResponse.json({ story }, { status: 201 });
}
