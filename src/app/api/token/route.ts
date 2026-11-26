import { GoogleGenAI, Modality } from '@google/genai';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MODEL = 'gemini-3.8-live';

export async function POST() {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: 'GEMINI_API_KEY not configured' }, { status: 500 });
    }

    const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1alpha' });

    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        liveConnectConstraints: {
          model: MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
          },
        },
      },
    });

    return NextResponse.json({ token: authToken.name });
  } catch (err) {
    console.error('[/api/token]', err);
    return NextResponse.json({ error: 'Failed to create ephemeral token' }, { status: 500 });
  }
}
