'use client';
/**
 * SakhiVani – Main Page
 * Orchestrates the LiveSession and both console panels.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import LeftConsole, { SessionState, TranscriptEntry, LatencySnapshot } from '@/components/LeftConsole';
import RightConsole, { DashboardData } from '@/components/RightConsole';
import { LiveSession } from '@/lib/liveSession';

let _entryId = 0;
const nextId = () => ++_entryId;

export default function HomePage() {
  const [state, setState] = useState<SessionState>('idle');
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [latency, setLatency] = useState<LatencySnapshot>({ firstAudio: null, toolExec: null, endToEnd: null });
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [isStarted, setIsStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef<LiveSession | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Dashboard polling
  const startPolling = useCallback(() => {
    const fetchDash = async () => {
      try {
        const res = await fetch('/api/dashboard');
        if (res.ok) setDashboard(await res.json());
      } catch { /* silent */ }
    };
    fetchDash();
    pollRef.current = setInterval(fetchDash, 2000);
  }, []);

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const appendTranscript = useCallback((entry: TranscriptEntry) => {
    setTranscript((prev) => {
      // If this is a non-final update for the same role, replace the last one
      if (!entry.isFinal && prev.length > 0) {
        const last = prev[prev.length - 1];
        if (last.role === entry.role && !last.isFinal) {
          return [...prev.slice(0, -1), entry];
        }
      }
      return [...prev, entry];
    });
  }, []);

  const handleStart = useCallback(async () => {
    setError(null);
    setTranscript([]);
    setLatency({ firstAudio: null, toolExec: null, endToEnd: null });

    const session = new LiveSession({
      onUserTranscript: (text, isFinal) =>
        appendTranscript({ id: nextId(), role: 'user', text, isFinal }),
      onModelTranscript: (text, isFinal) =>
        appendTranscript({ id: nextId(), role: 'model', text, isFinal }),
      onToolCall: (name, args, result) => {
        const preview = JSON.stringify(result).slice(0, 120);
        appendTranscript({
          id: nextId(),
          role: 'tool',
          text: `${name}(${JSON.stringify(args).slice(0, 60)}) → ${preview}`,
          isFinal: true,
        });
      },
      onLatency: (kind, ms) => setLatency((prev) => ({ ...prev, [kind]: ms })),
      onStateChange: (s) => setState(s as SessionState),
      onError: (err) => setError(err),
    });

    try {
      await session.start();
      sessionRef.current = session;
      setIsStarted(true);
      startPolling();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [appendTranscript, startPolling]);

  const handleStop = useCallback(() => {
    sessionRef.current?.stop();
    sessionRef.current = null;
    setIsStarted(false);
    stopPolling();
    setState('idle');
  }, [stopPolling]);

  const handleDemoSend = useCallback((text: string) => {
    if (!sessionRef.current) return;
    sessionRef.current.sendText(text);
    appendTranscript({ id: nextId(), role: 'user', text: `[DEMO] ${text}`, isFinal: true });
  }, [appendTranscript]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      sessionRef.current?.stop();
      stopPolling();
    };
  }, [stopPolling]);

  return (
    <div className="app-shell">
      {/* Header */}
      <header className="header">
        <div>
          <div className="header-logo">🌸 SakhiVani</div>
        </div>
        <div className="header-sub">साखी वाणी — Vernacular Voice AI for Women-led Micro-Enterprises</div>
        <span className="header-badge">Gemini 3.8 Live · Hinglish · Multi-lingual</span>
      </header>

      {/* Error Banner */}
      {error && (
        <div
          style={{
            gridColumn: '1/-1',
            background: 'rgba(248,113,113,0.1)',
            border: '1px solid var(--red)',
            padding: '8px 20px',
            fontSize: '0.8rem',
            color: 'var(--red)',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          ⚠️ {error}
          <button
            onClick={() => setError(null)}
            style={{ marginLeft: 'auto', background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: '1rem' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Left Console */}
      <LeftConsole
        state={state}
        transcript={transcript}
        latency={latency}
        isStarted={isStarted}
        onStart={handleStart}
        onStop={handleStop}
        onDemoSend={handleDemoSend}
      />

      {/* Right Console */}
      <RightConsole data={dashboard} />
    </div>
  );
}
