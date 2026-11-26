'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import LeftConsole, {
  SessionState,
  TranscriptEntry,
  LatencySnapshot,
} from '@/components/LeftConsole';
import RightConsole, { DashboardData } from '@/components/RightConsole';
import { LiveSession, SessionEngineMode } from '@/lib/liveSession';

let _idCounter = 0;
const genId = () => ++_idCounter;

export default function HomePage() {
  const [sessionState, setSessionState] = useState<SessionState>('idle');
  const [engineMode, setEngineMode] = useState<SessionEngineMode>('gemini-live');
  const [activeEngine, setActiveEngine] = useState<SessionEngineMode>('gemini-live');
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);
  const [latencyHUD, setLatencyHUD] = useState<LatencySnapshot>({
    firstAudio: null,
    toolExec: null,
    endToEnd: null,
  });
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [systemAlert, setSystemAlert] = useState<string | null>(null);

  const sessionInstanceRef = useRef<LiveSession | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const fetchOperationalDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard', { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setDashboardData(json);
      }
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    fetchOperationalDashboard();
  }, [fetchOperationalDashboard]);

  const startPolling = useCallback(() => {
    fetchOperationalDashboard();
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    pollTimerRef.current = setInterval(fetchOperationalDashboard, 2000);
  }, [fetchOperationalDashboard]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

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

  const handleStartSession = useCallback(async () => {
    setSystemAlert(null);
    setTranscripts([]);
    setLatencyHUD({ firstAudio: null, toolExec: null, endToEnd: null });

    const session = new LiveSession(
      {
        onUserTranscript: (text, isFinal) =>
          pushTranscript({ id: genId(), role: 'user', text, isFinal }),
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
          fetchOperationalDashboard();
        },
        onLatency: (kind, ms) => setLatencyHUD((prev) => ({ ...prev, [kind]: ms })),
        onStateChange: (s) => setSessionState(s as SessionState),
        onError: (err) => setSystemAlert(err),
      },
      engineMode
    );

    try {
      const resolvedMode = await session.start();
      setActiveEngine(resolvedMode);
      sessionInstanceRef.current = session;
      setIsSessionActive(true);
      startPolling();

      if (resolvedMode === 'simulator' && engineMode === 'gemini-live') {
        setSystemAlert(
          'Notice: Running in Interactive Voice Simulator mode. (To use raw Gemini Live WebSockets, ensure GEMINI_API_KEY is configured).'
        );
      }
    } catch (err) {
      setSessionState('idle');
      setSystemAlert(err instanceof Error ? err.message : String(err));
    }
  }, [engineMode, fetchOperationalDashboard, pushTranscript, startPolling]);

  const handleStopSession = useCallback(() => {
    sessionInstanceRef.current?.stop();
    sessionInstanceRef.current = null;
    setIsSessionActive(false);
    stopPolling();
    setSessionState('idle');
  }, [stopPolling]);

  const handleTriggerUtterance = useCallback(
    (text: string) => {
      if (!sessionInstanceRef.current) return;
      sessionInstanceRef.current.sendText(text);
      pushTranscript({ id: genId(), role: 'user', text, isFinal: true });
    },
    [pushTranscript]
  );

  useEffect(() => {
    return () => {
      sessionInstanceRef.current?.stop();
      stopPolling();
    };
  }, [stopPolling]);

  const hasApiKey = dashboardData?.gemini_configured ?? true;

  return (
    <div className="app-shell">
      {/* Header Bar */}
      <header className="header-nav">
        <div className="brand-wrapper">
          <div className="brand-icon">🌸</div>
          <div className="brand-text">
            <h1>
              SakhiVani <span className="hindi-badge">साखी वाणी</span>
            </h1>
            <p>Vernacular Voice AI for Women Micro-Enterprises &amp; Community Wellness</p>
          </div>
        </div>

        <div className="status-cluster">
          {/* Mode Switcher */}
          <div className="mode-toggle-group">
            <button
              className={`mode-toggle-btn ${engineMode === 'gemini-live' ? 'selected' : ''}`}
              onClick={() => {
                if (!isSessionActive) setEngineMode('gemini-live');
              }}
              title="Connects directly to Google Gemini 3.8 Live API via WebSocket"
            >
              ✨ Gemini 3.8 Live
            </button>
            <button
              className={`mode-toggle-btn ${engineMode === 'simulator' ? 'selected' : ''}`}
              onClick={() => {
                if (!isSessionActive) setEngineMode('simulator');
              }}
              title="Zero-config working interactive prototype simulator"
            >
              ⚡ Interactive Simulator
            </button>
          </div>

          <span className="badge-pill accent">
            {dashboardData?.storage_mode === 'turso' ? 'Turso Cloud' : 'Vercel /tmp Store'}
          </span>

          <span className={`badge-pill ${hasApiKey ? 'active' : 'warning'}`}>
            {hasApiKey ? '● API Key Ready' : '○ Missing Key (Use Simulator)'}
          </span>
        </div>
      </header>

      {/* Optional Dismissible Alert */}
      {systemAlert && (
        <div
          style={{
            margin: '14px 28px 0',
            padding: '12px 18px',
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
          <span>ℹ️ {systemAlert}</span>
          <button
            onClick={() => setSystemAlert(null)}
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

      {/* Main Dual-Column Workspace */}
      <main className="main-grid">
        <LeftConsole
          state={sessionState}
          transcript={transcripts}
          latency={latencyHUD}
          isStarted={isSessionActive}
          activeEngine={activeEngine}
          onStart={handleStartSession}
          onStop={handleStopSession}
          onDemoSend={handleTriggerUtterance}
        />
        <RightConsole data={dashboardData} />
      </main>
    </div>
  );
}
