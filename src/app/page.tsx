'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import LeftConsole, {
  SessionState,
  TranscriptEntry,
  LatencySnapshot,
} from '@/components/LeftConsole';
import RightConsole from '@/components/RightConsole';
import { LiveSession, SessionEngineMode, VoiceDialect } from '@/lib/liveSession';
import {
  DashboardData,
  mergeServerWithCache,
  applyToolResultToDashboard,
  clearCachedDashboard,
  saveCachedDashboard,
} from '@/lib/clientStore';
import { executeTool } from '@/lib/tools';

let _idCounter = 0;
const genId = () => ++_idCounter;

export default function HomePage() {
  const [sessionState, setSessionState] = useState<SessionState>('idle');
  const [engineMode, setEngineMode] = useState<SessionEngineMode>('gemini-live');
  const [activeEngine, setActiveEngine] = useState<SessionEngineMode>('edge-voice');
  const [dialect, setDialect] = useState<VoiceDialect>('hi-IN');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [latencyHUD, setLatencyHUD] = useState<LatencySnapshot>({
    firstAudio: null,
    toolExec: null,
    endToEnd: null,
  });
  const [audioLevel, setAudioLevel] = useState(0);
  const [turnCount, setTurnCount] = useState(0);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [systemNotice, setSystemNotice] = useState<string | null>(null);

  const sessionRef = useRef<LiveSession | null>(null);
  const dashboardRef = useRef<DashboardData | null>(null);

  useEffect(() => {
    dashboardRef.current = dashboardData;
  }, [dashboardData]);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      if (res.ok) {
        const serverData = (await res.json()) as DashboardData;
        const merged = mergeServerWithCache(serverData);
        setDashboardData(merged);
        if (!serverData.gemini_configured) {
          setEngineMode((prev) => (prev === 'gemini-live' ? 'edge-voice' : prev));
        }
      }
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const pushTranscript = useCallback((entry: TranscriptEntry) => {
    setTranscripts((prev) => {
      if (!entry.isFinal && prev.length > 0) {
        const last = prev[prev.length - 1];
        if (last.role === entry.role && !last.isFinal) {
          return [...prev.slice(0, -1), entry];
        }
      }
      return [...prev, entry];
    });
  }, []);

  const handleStartSession = useCallback(
    async (overrideMode?: SessionEngineMode): Promise<LiveSession | null> => {
      setSystemNotice(null);
      setIsMuted(false);

      const chosenMode = overrideMode ?? engineMode;
      const session = new LiveSession(
        {
          onUserTranscript: (text, isFinal) => {
            pushTranscript({ id: genId(), role: 'user', text, isFinal });
            if (isFinal) setTurnCount((c) => c + 1);
          },
          onModelTranscript: (text, isFinal) =>
            pushTranscript({ id: genId(), role: 'model', text, isFinal }),
          onToolCall: (name, args, result) => {
            const preview = JSON.stringify(result).slice(0, 110);
            pushTranscript({
              id: genId(),
              role: 'tool',
              text: `${name}(${JSON.stringify(args).slice(0, 50)}) → ${preview}`,
              isFinal: true,
            });
            setDashboardData((prev) => applyToolResultToDashboard(prev, name, result));
          },
          onLatency: (kind, ms) => setLatencyHUD((prev) => ({ ...prev, [kind]: ms })),
          onStateChange: (s) => setSessionState(s as SessionState),
          onAudioLevel: (lvl) => setAudioLevel(lvl),
          onError: (err) => setSystemNotice(err),
          getContext: () => ({
            listings: dashboardRef.current?.marketplace.listings ?? [],
            slots: dashboardRef.current?.wellness.slots ?? [],
          }),
        },
        chosenMode,
        dialect
      );

      try {
        const resolved = await session.start();
        setActiveEngine(resolved);
        sessionRef.current = session;
        setIsSessionActive(true);
        if (resolved === 'edge-voice' && chosenMode === 'gemini-live') {
          setSystemNotice(
            'Gemini Live API key not configured on server — seamlessly running Precision Edge Voice (zero-dependency mode).'
          );
        }
        return session;
      } catch (err) {
        setSessionState('idle');
        setSystemNotice(err instanceof Error ? err.message : String(err));
        return null;
      }
    },
    [dialect, engineMode, pushTranscript]
  );

  const handleStopSession = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setIsSessionActive(false);
    setIsMuted(false);
    setAudioLevel(0);
    setSessionState('idle');
  }, []);

  const handleTriggerUtterance = useCallback(
    async (text: string) => {
      let active = sessionRef.current;
      if (!active) {
        active = await handleStartSession();
      }
      if (active) {
        active.sendText(text);
      }
    },
    [handleStartSession]
  );

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      sessionRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleDialectChange = useCallback((nextDialect: VoiceDialect) => {
    setDialect(nextDialect);
    sessionRef.current?.setDialect(nextDialect);
  }, []);

  const handleResetDemo = useCallback(async () => {
    handleStopSession();
    clearCachedDashboard();
    setTranscripts([]);
    setTurnCount(0);
    setLatencyHUD({ firstAudio: null, toolExec: null, endToEnd: null });
    const res = await fetch('/api/dashboard', { method: 'POST' });
    if (res.ok) {
      const fresh = (await res.json()) as DashboardData;
      saveCachedDashboard(fresh);
      setDashboardData(fresh);
    }
  }, [handleStopSession]);

  // Direct Interactive Workbench Handlers
  const handleQuickListing = useCallback(
    async (input: {
      title: string;
      category: 'food' | 'craft' | 'service';
      price_inr: number;
      unit: string;
      stock: number;
    }) => {
      const result = await executeTool(
        'upsert_listing',
        { ...input, language: dialect.slice(0, 2) },
        dashboardRef.current?.marketplace.listings ?? []
      );
      setDashboardData((prev) => applyToolResultToDashboard(prev, 'upsert_listing', result));
    },
    [dialect]
  );

  const handleQuickOrder = useCallback(async (listingId: number) => {
    const result = await executeTool(
      'search_and_book',
      { listing_id: listingId, quantity: 1, buyer_name: 'Walk-in Buyer' },
      dashboardRef.current?.marketplace.listings ?? []
    );
    if (result.error) {
      setSystemNotice(String(result.error));
      return;
    }
    setDashboardData((prev) => applyToolResultToDashboard(prev, 'search_and_book', result));
  }, []);

  const handleQuickRestock = useCallback(async (listingId: number, delta: number) => {
    const target = dashboardRef.current?.marketplace.listings.find((l) => l.id === listingId);
    if (!target) return;
    const result = await executeTool(
      'upsert_listing',
      {
        id: target.id,
        title: target.title,
        description: target.description,
        category: target.category,
        price_inr: target.price_inr,
        unit: target.unit,
        stock: target.stock + delta,
        language: target.language,
      },
      dashboardRef.current?.marketplace.listings ?? []
    );
    setDashboardData((prev) => applyToolResultToDashboard(prev, 'upsert_listing', result));
  }, []);

  const handleQuickWellness = useCallback(
    async (mood: number, stress: number) => {
      const result = await executeTool(
        'log_wellness',
        {
          mood_score: mood,
          stress_score: stress,
          notes: 'Logged via Wellness Desk quick check-in',
          language: dialect.slice(0, 2),
        },
        dashboardRef.current?.marketplace.listings ?? []
      );
      setDashboardData((prev) => applyToolResultToDashboard(prev, 'log_wellness', result));
    },
    [dialect]
  );

  const handleBookSlot = useCallback(async (slotId: number) => {
    const result = await executeTool(
      'book_counselor',
      { slot_id: slotId, user_name: 'Sakhi Member', notes: 'Booked via Wellness Desk' },
      dashboardRef.current?.marketplace.listings ?? []
    );
    setDashboardData((prev) => applyToolResultToDashboard(prev, 'book_counselor', result));
  }, []);

  const handleUpdateSafetyStatus = useCallback(
    async (id: number, status: 'acknowledged' | 'resolved') => {
      const res = await fetch('/api/safety', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        setDashboardData((prev) => {
          if (!prev) return prev;
          const next: DashboardData = {
            ...prev,
            safety: {
              alerts: prev.safety.alerts.map((a) => (a.id === id ? { ...a, status } : a)),
            },
          };
          saveCachedDashboard(next);
          return next;
        });
      }
    },
    []
  );

  useEffect(() => {
    return () => {
      sessionRef.current?.stop();
    };
  }, []);

  const hasApiKey = dashboardData?.gemini_configured ?? false;

  return (
    <div className="app-shell">
      <header className="header-nav">
        <div className="brand-wrapper">
          <div className="brand-icon" aria-hidden="true">
            🌸
          </div>
          <div className="brand-text">
            <h1>
              SakhiVani <span className="hindi-badge">साखी वाणी</span>
            </h1>
            <p>Zero-Dependency Vernacular Voice AI · Commerce, Wellness &amp; Covert Safety</p>
          </div>
        </div>

        <div className="status-cluster">
          <div className="mode-toggle-group" role="group" aria-label="Voice Engine Mode">
            <button
              type="button"
              className={`mode-toggle-btn ${engineMode === 'gemini-live' ? 'selected' : ''}`}
              disabled={isSessionActive}
              onClick={() => setEngineMode('gemini-live')}
              title="Direct browser WebSocket to Gemini 3.8 Live API"
            >
              ✨ Gemini 3.8 Live
            </button>
            <button
              type="button"
              className={`mode-toggle-btn ${engineMode === 'edge-voice' ? 'selected' : ''}`}
              disabled={isSessionActive}
              onClick={() => setEngineMode('edge-voice')}
              title="Zero-dependency Web Speech + VAD + Precision Hinglish NLU"
            >
              ⚡ Precision Edge Voice
            </button>
          </div>

          <label htmlFor="dialect-select" className="visually-hidden">
            Voice Language Dialect
          </label>
          <select
            id="dialect-select"
            className="select-compact"
            value={dialect}
            onChange={(e) => handleDialectChange(e.target.value as VoiceDialect)}
          >
            <option value="hi-IN">🇮🇳 Hinglish / Hindi</option>
            <option value="en-IN">🇮🇳 English (India)</option>
            <option value="ta-IN">🇮🇳 Tamil (தமிழ்)</option>
            <option value="pa-IN">🇮🇳 Punjabi (ਪੰਜਾਬੀ)</option>
            <option value="bn-IN">🇮🇳 Bengali (বাংলা)</option>
          </select>

          <span className="badge-pill accent">Zero-Dep Vercel Store</span>

          <span className={`badge-pill ${hasApiKey ? 'active' : 'warning'}`}>
            {hasApiKey ? '● Gemini Key Ready' : '● Edge Voice Ready'}
          </span>

          <button type="button" className="btn-ghost-sm" onClick={handleResetDemo}>
            ↺ Reset Demo
          </button>
        </div>
      </header>

      {systemNotice && (
        <div
          role="status"
          aria-live="polite"
          style={{
            margin: '12px 24px 0',
            padding: '10px 16px',
            borderRadius: 12,
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            color: '#fbbf24',
            fontSize: '0.82rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <span>ℹ️ {systemNotice}</span>
          <button
            type="button"
            onClick={() => setSystemNotice(null)}
            aria-label="Dismiss notice"
            style={{
              background: 'none',
              border: 'none',
              color: '#fbbf24',
              cursor: 'pointer',
              fontSize: '1rem',
              padding: '0 6px',
            }}
          >
            ✕
          </button>
        </div>
      )}

      <main className="main-grid">
        <LeftConsole
          state={sessionState}
          transcript={transcripts}
          latency={latencyHUD}
          audioLevel={audioLevel}
          isStarted={isSessionActive}
          isMuted={isMuted}
          activeEngine={activeEngine}
          dialect={dialect}
          turnCount={turnCount}
          onStart={() => void handleStartSession()}
          onStop={handleStopSession}
          onInterrupt={() => sessionRef.current?.interrupt()}
          onToggleMute={handleToggleMute}
          onDemoSend={(t) => void handleTriggerUtterance(t)}
        />
        <RightConsole
          data={dashboardData}
          onQuickListing={handleQuickListing}
          onQuickOrder={handleQuickOrder}
          onQuickRestock={handleQuickRestock}
          onQuickWellness={handleQuickWellness}
          onBookSlot={handleBookSlot}
          onUpdateSafetyStatus={handleUpdateSafetyStatus}
        />
      </main>
    </div>
  );
}
