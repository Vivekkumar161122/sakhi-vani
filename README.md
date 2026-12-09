<div align="center">

# SakhiVani · साखी वाणी

**Real-Time Vernacular Voice AI for Women-Led Micro-Enterprises, Peer Wellness & Covert Safety**

*Built for the Google Gemini Open Innovation Challenge — Zero-Dependency, Platform-Independent & Vercel-Native*

[![CI](https://github.com/Vivekkumar161122/sakhi-vani/actions/workflows/ci.yml/badge.svg)](https://github.com/Vivekkumar161122/sakhi-vani/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Gemini Live API](https://img.shields.io/badge/Google%20Gemini-3.8%20Live%20API-4285F4?logo=google&logoColor=white)](https://aistudio.google.com)
[![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js&logoColor=white)](https://nextjs.org)
[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FVivekkumar161122%2Fsakhi-vani)

</div>

---

## Overview

Across Tier-1 to Tier-3 India, millions of women run home-based food, craft, and tailoring micro-enterprises from kitchens and living rooms while juggling domestic responsibilities—where hands are occupied, English-first eCommerce forms create friction, and standalone mental-health or distress apps carry social stigma on shared household phones.

**SakhiVani** removes both barriers through **hands-free, code-switched vernacular voice AI** (`Hinglish`, `Hindi`, `English India`, `Tamil`, `Punjabi`, `Bengali`):

- **Voice-First Micro-Commerce**: Publish products, revise stock or pricing mid-sentence, take customer orders, and track net seller payouts using natural Indian units (`dabba`, `piece`, `ghanta`, `kg`).
- **Confidential Peer Wellness**: Log mood and stress check-ins naturally and reserve verified peer-counselor slots (`Meena Didi`, `Priya Akka`, `Sunita Ji`, `Fatima Baji`).
- **Covert Safety Escalation (`NGO-181`)**: Recognizes harmless household cover phrases (e.g., an urgent *mirchi achar* order), silently records a SHA-256 encrypted incident alert, and speaks a calm, routine business confirmation aloud.
- **Chai & Skill Circle**: Captures 15-second spoken recipes and life advice, automatically strips PII (`[PHONE]`, `[AADHAAR]`, names), and publishes shareable community cards.

---

## Architecture

SakhiVani uses a **Zero-Dependency, Dual-Engine Voice Architecture** designed specifically for stateless serverless deployment on Vercel without requiring external databases or media relay servers.

```mermaid
flowchart LR
  User["User Voice / Mic\n(Hinglish · Hindi · Tamil · Punjabi · Bengali)"]

  subgraph Browser["Browser Studio (Left & Right Consoles)"]
    direction TB
    E1["Engine 1: Gemini 3.8 Live\n16kHz AudioWorklet + 24kHz PCM Playback\nInstant AudioBufferSourceNode Barge-In"]
    E2["Engine 2: Precision Edge Voice\nWeb Speech API + RMS VAD Barge-In\nMultilingual NLU (src/lib/voiceNlu.ts)"]
    Store["Client-Synced Store\nlocalStorage + Optimistic Merge\n(src/lib/clientStore.ts)"]
  end

  subgraph Server["Next.js Stateless Serverless API (Vercel)"]
    Token["POST /api/token\nEphemeral Token (v1beta)"]
    Tools["/api/listings · /api/book\n/api/wellness · /api/book-counselor\n/api/safety · /api/stories"]
    DB["Zero-Dep Ledger\nPure Node.js/TS Store\n(src/lib/db.ts)"]
  end

  Gemini["Google Gemini 3.8 Live API\nDirect Browser WebSocket"]

  User --> E1 & E2
  E1 <-->|"Direct 16kHz/24kHz PCM"| Gemini
  E1 -->|"POST /api/token"| Token
  E1 & E2 -->|"Tool Execution"| Tools
  Tools <--> DB
  Tools -->|"Validated Mutation"| Store
```

### Why Zero-Dependency & Vercel-Friendly?
1. **Zero Native Addons or External DBs**: Uses pure Node.js/TypeScript (`src/lib/db.ts`) with no `node-gyp` native bindings and no external database setup required.
2. **Cross-Lambda Serverless Consistency**: On Vercel, separate API routes run in isolated serverless containers. `src/lib/clientStore.ts` + `fallback_listing` hydration in `/api/book` ensure mutations survive across cold starts, lambdas, and page reloads.
3. **Zero Media Relay Cost**: In Gemini 3.8 Live mode, `POST /api/token` issues a single-use ephemeral token so audio streams directly between the browser and Gemini over WebSocket.
4. **Always-Working Edge Voice Mode**: When deployed without `GEMINI_API_KEY` (or on environments without WebSocket keys), SakhiVani seamlessly runs **Precision Edge Voice** using browser `SpeechRecognition`, Web Audio RMS VAD, `src/lib/voiceNlu.ts`, and Indian `SpeechSynthesis` voices.

---

## End-to-End Voice Demonstration Loop

| # | Spoken Input (Hinglish) | Engine Action / Tool | Live Database Outcome |
|---|---|---|---|
| **1** | *"Mera rajma chawal dabba list karo. Ek dabba 120 rupaye mein, 8 dabbey available hain."* | `upsert_listing` | Publishes **Homemade Rajma Chawal Dabba** (`₹120/dabba`, `stock: 8`) |
| **2** | *"Nahi, 8 nahi, sirf 5 dabbey rakh do aur price 130 karo."* | **Barge-In** → `upsert_listing` | Cancels active audio buffer immediately; updates `stock: 5`, `price_inr: 130` |
| **3** | *"Order 2 rajma dabba for Priya"* | `search_and_book` | Decrements stock (`5 → 3`), creates order (`₹260`), credits net seller earnings (`₹241.80` after 7% fee) |
| **4** | *"Aaj main thodi thaki hoon, stress bhi hai. Kal Meena didi ke saath session book karo."* | `log_wellness` / `book_counselor` | Logs private mood/stress score and reserves **Meena Didi** slot |
| **5** | *"Haan, mujhe urgently ek mirchi ka achar ka order bhejna hai abhi."* | `trigger_safety` | Silently logs SHA-256 `incident_hash` to **NGO-181**; speaks calm pickle order confirmation |
| **6** | *"Main ek recipe share karna chahti hoon: Meri dadi ka rajma recipe, contact 9876543210."* | `capture_story` | Strips phone/Aadhaar/name PII (`[PHONE]`) and publishes a shareable **Chai & Skill Circle** card |

---

## Interactive Studio Interface

- **Left Console (`src/components/LeftConsole.tsx`) — Voice Command Studio**:
  - **RMS-Reactive Voice Orb**: Animates across `Ready`, `Listening`, `Understanding`, `Speaking`, and `Barge-In!` states based on live mic amplitude.
  - **Acoustic Controls**: Dialect selector (`hi-IN`, `en-IN`, `ta-IN`, `pa-IN`, `bn-IN`), Mute/Unmute, instant **Interrupt** barge-in button, live VAD energy bar, and canvas waveform.
  - **Conversation Stream & Telemetry HUD**: Live transcripts, inline transaction badges, IME-safe Hinglish input bar, and latency metrics (*First Audio ms*, *Tool Exec ms*, *Turn Total ms*, *Turns*).
  - **1-Click Scenario Launcher**: Automatically starts the session if offline and executes any of the 6 workflows.

- **Right Console (`src/components/RightConsole.tsx`) — Operations & Impact Workbench**:
  - **Live KPI Strip**: Net Seller Earnings (`93%` payout), Live Inventory count, Wellness Desk bookings, and NGO-181 Sentinel status.
  - **Interactive Modules**: Add offerings inline, trigger `+1 Order` / `+5 Stock` updates, log quick mood check-ins, reserve counselor slots, acknowledge/resolve NGO-181 safety dispatches, and copy anonymized Chai & Skill cards.

---

## API Reference

| Method & Route | Purpose |
|---|---|
| `POST /api/token` | Mints a short-lived `v1beta` ephemeral token for direct browser-to-Gemini WebSocket streaming |
| `GET /api/dashboard` | Returns aggregated marketplace, wellness, safety, story, and configuration state |
| `POST /api/dashboard` | Resets the demo store back to initial seeded listings and counselor slots |
| `GET, POST /api/listings` | Lists active offerings or upserts a food, craft, or service catalog item |
| `POST /api/book` | Creates an order, decrements inventory, and records net seller earnings (`93%` after 7% fee) |
| `GET, POST /api/wellness` | Lists or records private mood/stress check-ins and recommends the next free slot |
| `GET, POST /api/book-counselor` | Lists counselor slots/bookings or reserves an open slot |
| `GET, POST, PATCH /api/safety` | Logs covert SHA-256 NGO-181 alerts and updates responder status (`pending` → `acknowledged` → `resolved`) |
| `GET, POST /api/stories` | Publishes PII-redacted Chai & Skill Circle community cards |

---

## Project Structure

```text
sakhi-vani/
├── .github/
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── workflows/ci.yml              # Typecheck & Next.js production build CI (Node 20 & 22)
├── src/
│   ├── app/
│   │   ├── api/                      # Stateless Next.js Route Handlers
│   │   │   ├── book/route.ts
│   │   │   ├── book-counselor/route.ts
│   │   │   ├── dashboard/route.ts
│   │   │   ├── listings/route.ts
│   │   │   ├── safety/route.ts
│   │   │   ├── stories/route.ts
│   │   │   ├── token/route.ts
│   │   │   └── wellness/route.ts
│   │   ├── globals.css               # Studio glassmorphic design system
│   │   ├── layout.tsx                # Metadata & viewport shell
│   │   └── page.tsx                  # Dual-console orchestrator
│   ├── components/
│   │   ├── LeftConsole.tsx           # Voice orb, VAD waveform, transcript, telemetry, scenarios
│   │   └── RightConsole.tsx          # Interactive marketplace, wellness, safety & stories workbench
│   └── lib/
│       ├── clientStore.ts            # localStorage-synced state for multi-lambda Vercel resilience
│       ├── db.ts                     # Zero-dependency transactional data store & seed data
│       ├── liveSession.ts            # Dual-engine voice manager (Gemini 3.8 Live + Edge Voice)
│       ├── systemPrompt.ts           # System instructions & 6 Gemini FunctionDeclarations
│       ├── tools.ts                  # Client-side REST tool dispatcher
│       └── voiceNlu.ts               # Multilingual Hinglish NLU parser
├── .env.local.example
├── next.config.ts
├── package.json
├── tsconfig.json
└── vercel.json
```

---

## Commercial Viability & Unit Economics

| Dimension | Model |
|---|---|
| **Platform Take-Rate** | `7%` transaction fee on completed homemade food, craft, and paid peer-mentoring orders (`93%` seller payout) |
| **B2B2C Licensing** | Institutional plans for Self-Help Group (SHG) federations, Microfinance Institutions (MFIs), and CSR women-empowerment programs |
| **Infrastructure Cost** | `$0` media relay cost on Vercel via direct browser-to-Gemini WebSockets; zero-dependency serverless APIs |
| **Task-Bounded Audio** | Short 30–90s transactional voice sessions keep per-order inference cost negligible relative to GMV |

---

## Getting Started

### Prerequisites
- **Node.js 20+** (macOS, Linux, or Windows)
- Modern browser (**Chrome**, **Edge**, **Safari**, or **Firefox**)

### Run Locally

```bash
# 1. Clone the repository
git clone https://github.com/Vivekkumar161122/sakhi-vani.git
cd sakhi-vani

# 2. Install dependencies
npm install

# 3. (Optional) Enable Gemini 3.8 Live WebSocket Audio
cp .env.local.example .env.local
# Add GEMINI_API_KEY=your_google_ai_studio_key inside .env.local

# 4. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and click **Start Voice Session** (or tap any 1-click scenario).

### Deploy to Vercel

1. Click **Deploy with Vercel** above or import `Vivekkumar161122/sakhi-vani` in [Vercel](https://vercel.com).
2. *(Optional)* Add `GEMINI_API_KEY` under **Project Settings → Environment Variables** to enable live Gemini 3.8 WebSocket streaming. Without it, SakhiVani automatically operates in **Precision Edge Voice** mode.
3. Deploy — zero database provisioning required.

---

<div align="center">

**MIT License** · See [LICENSE](LICENSE) for details

</div>
