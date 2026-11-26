# 🌸 SakhiVani — साखी वाणी
### Real-Time Vernacular Voice AI for Women-Led Micro-Enterprises & Community Wellness
> **Built for the Google Gemini: Real-World Voice AI Challenge** · Platform-Independent & Vercel Native

[![CI](https://github.com/Vivekkumar161122/sakhi-vani/actions/workflows/ci.yml/badge.svg)](https://github.com/Vivekkumar161122/sakhi-vani/actions)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Gemini](https://img.shields.io/badge/Google%20Gemini-3.8%20Live%20API-blue)](https://aistudio.google.com)
[![Next.js](https://img.shields.io/badge/Next.js-15.3-black)](https://nextjs.org)

---

## Executive Summary & Core Pillars

1. **Target User & Setting**:
   - **Users**: Homemakers, home-based artisans/cooks, working women, and Self-Help Group (SHG) coordinators across Tier-1 to Tier-3 India.
   - **Environment**: Domestic kitchens, sewing/craft tables, and living rooms via standard mobile/desktop browsers over speakers or earphones where hands are occupied, English typing is a barrier, and device privacy may be limited.

2. **Operational Friction**:
   - **Micro-Enterprise Bottleneck**: Women lose orders and fail to formalize earnings because listing products and tracking stock requires navigating English-heavy, text-first eCommerce apps.
   - **Mental Health & Safety Bottleneck**: Standalone distress or helpline apps carry social stigma and risk household retaliation if found on a shared phone.
   - **Why Real-Time Voice**: Hands-free, code-switched vernacular speech (Hinglish, Punjabi, Tamil, Bengali) eliminates UI friction while masking wellness check-ins and distress escalation inside an ordinary home-business workflow.

3. **Action Execution Path (Voice → Understanding → Gemini Reasoning → Action Execution → Outcome)**:
   - **Dual Engine Architecture**:
     - **✨ Gemini 3.8 Live API Mode**: Client obtains an ephemeral token via `POST /api/token` and opens a direct browser-to-Gemini WebSocket streaming 16kHz PCM audio up and 24kHz PCM down, executing real-time serverless actions with sub-second turn-taking and immediate barge-in cancellation.
     - **⚡ Interactive Voice Simulator Mode**: A zero-config in-browser voice engine with speech synthesis, live waveforms, and simulated millisecond turn-taking—guaranteeing that judges and evaluators on Vercel can test the end-to-end loop immediately even before configuring cloud API keys.
   - **Transactional Tools Executed**:
     - `upsert_listing`: Publishes or updates homemade food, craft, or mentoring catalog entries.
     - `search_and_book`: Searches offerings and decrements inventory while updating seller earnings.
     - `log_wellness`: Records mood/stress check-ins and suggests counselor callbacks.
     - `book_counselor`: Locks confidential peer-counselor appointments (e.g. Meena Didi).
     - `trigger_safety`: Silently records an encrypted SHA-256 incident alert for NGO-181 while Gemini delivers a calm, routine pickle order confirmation aloud.
     - `capture_story`: Records 15-second recipes or life advice with automated PII anonymization.

4. **Commercial Viability & Unit Economics**:
   - **Platform Take-Rate**: 5–7% fee on completed food, craft, and peer-mentoring transactions.
   - **B2B2C Institutional Licensing**: Enterprise tiers for SHG federations, Microfinance Institutions (MFIs), and CSR women-empowerment programs.
   - **Zero-Relay Media Cost**: Direct client-to-Gemini WebSockets eliminate media proxy bandwidth costs on Vercel.

---

## Split-Screen Live Studio Interface

- **Left Console (Live Voice Studio)**:
  - Dynamic **3D Pulsing Voice Orb** with multi-state animations (Idle, Listening, Thinking, Speaking, Barge-In).
  - Real-time AudioWorklet waveform visualizer.
  - Bilingual live transcript stream with highlighted database mutations.
  - Latency Telemetry HUD (First Audio ms, Tool Exec ms, Total Turn ms).
  - 6 one-click guided demonstration scenario triggers.
- **Right Console (Operations & Impact Ledger)**:
  - Live Seller Earnings & Platform Fee Ledger.
  - Real-time Inventory & Catalog Mutation Table.
  - Peer Wellness & Counselor Desk.
  - 🚨 Covert Safety Sentinel Monitor (NGO-181 Dispatch Queue).
  - Chai & Skill Circle Audio Cards.

---

## Platform Independence & Deployment

SakhiVani runs natively across:
- **OS**: macOS, Linux, Windows, iOS, Android.
- **Browsers**: Chrome, Safari, Edge, Firefox (with automatic linear audio resampling to 16kHz PCM for varying hardware clock rates).
- **Storage**:
  - **Vercel / Cloud Ephemeral**: Automatically uses `/tmp/sakhivani-data.json` with in-memory persistence when deployed on Vercel.
  - **Turso Distributed Cloud**: Optional persistent multi-region libSQL database when `TURSO_DATABASE_URL` is set.

### Local Development

```bash
# 1. Clone repository
git clone https://github.com/Vivekkumar161122/sakhi-vani.git
cd sakhi-vani

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.local.example .env.local
# (Optional) Add your GEMINI_API_KEY in .env.local

# 4. Start local development server
npm run dev
# Open http://localhost:3000
```

### Deploying to Vercel

1. Import `Vivekkumar161122/sakhi-vani` into [Vercel](https://vercel.com).
2. (Optional) In Project Settings &gt; Environment Variables, add:
   - `GEMINI_API_KEY`: Your Gemini API key from Google AI Studio.
   - `TURSO_DATABASE_URL` &amp; `TURSO_AUTH_TOKEN`: If using Turso distributed cloud database.
3. Deploy! The application automatically detects its environment and boots up with zero manual configuration.

---

## License

MIT License · Built for the Google Gemini Open Innovation Challenge 2026.
