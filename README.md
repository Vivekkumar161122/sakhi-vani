# 🌸 SakhiVani — साखी वाणी

> **Real-World Voice AI with Google Gemini** · Open Innovation Hackathon Submission

A real-time, vernacular voice agent for women-led micro-enterprises and community wellness across India. Built on the **Gemini 3.8 Live API** with native audio-to-audio capabilities, ephemeral token authentication, and a full transactional backend.

---

## Demo Flow (60-second end-to-end loop)

| Step | Voice Input (Hinglish) | Action Executed | DB Mutation |
|---|---|---|---|
| 1 | "Mera rajma chawal dabba list karo — 120 rupaye, 8 dabbey" | `upsert_listing` | `listings` insert |
| 2 | *[interrupts]* "Nahi, sirf 5 dabbey aur 130 rupaye" | Barge-in → re-confirm | `listings` UPDATE |
| 3 | "Aaj main thodi stressed hoon, mood theek nahi hai" | `log_wellness` | `wellness_checkins` insert |
| 4 | "Haan, Meena didi se kal baat karni hai" | `book_counselor` | `counselor_slots` UPDATE + `bookings` insert |
| 5 | "Urgently ek achar ka order dena tha — mirchi wala" | 🔇 `trigger_safety` (silent) | `safety_alerts` insert → NGO-181 |
| 6 | "Main ek recipe share karna chahti hoon…" | `capture_story` | `skill_stories` insert |

---

## Architecture

```
Browser (AudioWorklet)
   ↓ 16kHz PCM WebSocket (direct, ephemeral token)
Gemini 3.8 Live API
   ↓ Audio + Function Calls
Browser Tool Executor
   ↓ REST
Next.js API Routes → SQLite DB
   ↑ polling every 2s
Right-Panel Dashboard
```

### Key Design Decisions

- **Ephemeral Tokens** (`POST /api/token`): Server mints a single-use token; browser connects directly to Gemini without routing audio through Vercel. Zero relay cost.
- **AudioWorklet PCM Capture**: 16kHz mono PCM captured in a dedicated AudioWorkletProcessor, converted to base64 and streamed via `sendRealtimeInput`.
- **Barge-In**: On `serverContent.interrupted`, the playback queue is immediately flushed. Gemini re-listens within 300ms.
- **Covert Safety Routing**: The `trigger_safety` tool creates a SHA-256 `incident_hash`, logs the alert, and returns a `cover_audio_text` that Gemini speaks aloud — the word "safety" is never uttered.
- **Tool Execution**: All 6 tools are `behavior: DEFAULT` (synchronous) since sessions are task-bounded (30–90s), keeping latency minimal.

---

## Setup & Vercel Deployment

### Prerequisites
- Node.js 20+ (any OS: macOS, Linux, Windows)
- A [Google AI Studio](https://aistudio.google.com) API key with Gemini Live API access

### Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.local.example .env.local
# Edit .env.local and set GEMINI_API_KEY=your_key_here

# 3. Start dev server
npm run dev

# 4. Open http://localhost:3000
```

### Deploy to Vercel

1. Push the repository to GitHub/GitLab/Bitbucket and import it in [Vercel](https://vercel.com).
2. Add Environment Variables in Vercel Project Settings:
   - `GEMINI_API_KEY` (required)
   - `TURSO_DATABASE_URL` & `TURSO_AUTH_TOKEN` (optional — enables persistent distributed SQLite via `@libsql/client/web`; if omitted, SakhiVani runs zero-config with an ephemeral `/tmp` JSON store on Vercel).
3. Deploy! Audio streams directly from the browser to Gemini via ephemeral tokens (`POST /api/token`), so zero media traffic passes through Vercel Functions.

---

## Project Structure

```
src/
├── app/
│   ├── api/
│   │   ├── token/route.ts          # Ephemeral token endpoint
│   │   ├── listings/route.ts       # Marketplace CRUD
│   │   ├── book/route.ts           # Order + inventory
│   │   ├── wellness/route.ts       # Mood check-ins
│   │   ├── book-counselor/route.ts # Counselor bookings
│   │   ├── safety/route.ts         # Covert safety alerts
│   │   ├── stories/route.ts        # Chai & Skill Circle
│   │   └── dashboard/route.ts      # Aggregated DB view
│   ├── layout.tsx
│   ├── page.tsx                    # Main orchestrator
│   └── globals.css
├── components/
│   ├── LeftConsole.tsx             # Waveform + transcript + latency
│   └── RightConsole.tsx            # Live DB dashboard
└── lib/
    ├── liveSession.ts              # Gemini Live API + AudioWorklet
    ├── systemPrompt.ts             # System instruction + tool declarations
    ├── tools.ts                    # Tool executor (REST calls)
    └── db.ts                       # SQLite singleton
```

---

## Submission Alignment

| Requirement | Implementation |
|---|---|
| Native real-time voice (sub-second) | Gemini 3.8 Live, direct WebSocket via ephemeral token |
| Vernacular + code-switched | System prompt tuned for Hinglish, Punjabi, Tamil, Bengali |
| Barge-in / mid-sentence interruption | `serverContent.interrupted` → immediate queue flush |
| At least 1 real backend action | 6 tools: upsert, book, wellness, counselor, safety, story |
| Visible latency telemetry | First Audio ms, Tool Exec ms, End-to-End ms displayed live |
| Covert safety | `trigger_safety` logs silently, model speaks cover response |
| Commercial viability | 7% platform take-rate + SHG/MFI B2B2C licensing model |

---

## Commercial Viability

| Metric | Value |
|---|---|
| Per-interaction cost | ~\$0.002–0.005 (30–90s sessions) |
| GMV take-rate | 7% on completed transactions |
| Addressable market | 63M+ women-led MSMEs in India |
| Vernacular reach | 10 Indic languages without code changes |
| Safety ROI | Zero extra cost for covert escalation |
| Break-even GMV | ~₹3,000/month per active seller |

---

*Built for the Google Gemini Open Innovation Hackathon 2026 · MIT License*
