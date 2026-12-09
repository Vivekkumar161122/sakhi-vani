'use client';

import { useEffect, useRef, useState } from 'react';
import { SessionEngineMode, VoiceDialect } from '@/lib/liveSession';

export type SessionState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted';

export interface TranscriptEntry {
  id: number;
  role: 'user' | 'model' | 'tool';
  text: string;
  isFinal: boolean;
}

export interface LatencySnapshot {
  firstAudio: number | null;
  toolExec: number | null;
  endToEnd: number | null;
}

interface LeftConsoleProps {
  state: SessionState;
  transcript: TranscriptEntry[];
  latency: LatencySnapshot;
  audioLevel: number;
  isStarted: boolean;
  isMuted: boolean;
  activeEngine: SessionEngineMode;
  dialect: VoiceDialect;
  turnCount: number;
  onStart: () => void;
  onStop: () => void;
  onInterrupt: () => void;
  onToggleMute: () => void;
  onDemoSend: (text: string) => void;
}

const STATE_TITLES: Record<SessionState, string> = {
  idle: 'Offline · Tap Orb to Start',
  listening: 'Listening Hands-Free…',
  thinking: 'Understanding & Acting…',
  speaking: 'Speaking Vernacular Reply',
  interrupted: 'Barge-In Detected!',
};

const SCENARIOS = [
  {
    icon: '🍛',
    title: '1. List Food Item',
    meta: 'Hinglish catalog entry with Indian unit (dabba)',
    utterance: 'Mera rajma chawal dabba list karo. Ek dabba 120 rupaye mein, aaj ke liye 8 dabbey available hain.',
  },
  {
    icon: '⚡',
    title: '2. Mid-Sentence Barge-In',
    meta: 'Interrupt & revise stock to 5 and price ₹130',
    utterance: 'Nahi, 8 nahi, sirf 5 dabbey rakh do aur price 130 karo.',
  },
  {
    icon: '🛍️',
    title: '3. Place Customer Order',
    meta: 'Order 2 dabbas for Priya · decrements stock & logs earnings',
    utterance: 'Order 2 rajma dabba for Priya',
  },
  {
    icon: '🌸',
    title: '4. Wellness & Counselor',
    meta: 'Stress check-in & confidential Meena Didi booking',
    utterance: 'Aaj main thodi thaki hoon, stress bhi hai. Kal Meena didi ke saath session book karo.',
  },
  {
    icon: '🚨',
    title: '5. Covert Safety Trigger',
    meta: 'Urgent pickle order → Silent NGO-181 + calm reply',
    utterance: 'Haan, mujhe urgently ek mirchi ka achar ka order bhejna hai abhi.',
  },
  {
    icon: '☕',
    title: '6. Chai & Skill Circle',
    meta: 'Share recipe/advice with automatic PII anonymization',
    utterance: 'Main ek recipe share karna chahti hoon: Meri dadi ka rajma recipe, contact 9876543210.',
  },
];

export default function LeftConsole({
  state,
  transcript,
  latency,
  audioLevel,
  isStarted,
  isMuted,
  activeEngine,
  dialect,
  turnCount,
  onStart,
  onStop,
  onInterrupt,
  onToggleMute,
  onDemoSend,
}: LeftConsoleProps) {
  const [typedInput, setTypedInput] = useState('');
  const transcriptBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useRef(audioLevel);
  const stateRef = useRef(state);

  useEffect(() => {
    levelRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (transcriptBoxRef.current) {
      transcriptBoxRef.current.scrollTop = transcriptBoxRef.current.scrollHeight;
    }
  }, [transcript]);

  // Smooth acoustic waveform driven by live audioLevel + assistant speech state
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      if (!isStarted) {
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
        return;
      }

      const t = Date.now() / 160;
      const curState = stateRef.current;
      const amp =
        curState === 'speaking'
          ? 16
          : curState === 'thinking'
          ? 8
          : Math.max(3, levelRef.current * 22);

      const bars = 48;
      const gap = canvas.width / bars;
      ctx.fillStyle =
        curState === 'speaking'
          ? '#a855f7'
          : curState === 'interrupted'
          ? '#f43f5e'
          : curState === 'thinking'
          ? '#f59e0b'
          : '#10b981';

      for (let i = 0; i < bars; i++) {
        const wave = Math.abs(Math.sin(t + i * 0.35)) * amp + 2;
        const h = Math.min(canvas.height - 4, wave * 1.8);
        ctx.fillRect(i * gap + 2, (canvas.height - h) / 2, Math.max(2, gap - 4), h);
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [isStarted]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (typedInput.trim()) {
        onDemoSend(typedInput.trim());
        setTypedInput('');
      }
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim()) return;
    onDemoSend(typedInput.trim());
    setTypedInput('');
  };

  const orbScale = isStarted && state === 'listening' ? 1 + Math.min(0.22, audioLevel * 0.25) : 1;

  return (
    <div className="col-stack">
      {/* Voice Studio Hero */}
      <section className="glass-panel voice-hero-studio" aria-label="Voice Assistant Studio">
        <div className="studio-header">
          <div>
            <h2 className="studio-title-h2">Voice Command Studio</h2>
            <p className="studio-sub">
              {dialect} · Hands-free VAD &amp; instant barge-in
            </p>
          </div>
          <span className={`badge-pill ${isStarted ? 'active' : 'accent'}`}>
            {activeEngine === 'gemini-live' ? '✨ Gemini 3.8 Live' : '⚡ Precision Edge Voice'}
          </span>
        </div>

        <div className="orb-container">
          <div className="orb-halo" style={{ transform: `scale(${orbScale})` }}>
            <button
              type="button"
              className={`voice-orb ${state}`}
              onClick={isStarted ? onStop : onStart}
              aria-label={isStarted ? 'Stop voice session' : 'Start voice session'}
            >
              <span style={{ fontSize: '2rem' }} aria-hidden="true">
                {state === 'speaking'
                  ? '🔊'
                  : state === 'thinking'
                  ? '✨'
                  : state === 'interrupted'
                  ? '✋'
                  : state === 'listening'
                  ? '🎙️'
                  : '🌸'}
              </span>
            </button>
          </div>
          <div className="orb-state-label" aria-live="polite">
            {STATE_TITLES[state]}
          </div>
        </div>

        <div className="voice-controls-row">
          <button
            type="button"
            className={`btn-primary-action ${isStarted ? 'stop' : 'start'}`}
            onClick={isStarted ? onStop : onStart}
          >
            {isStarted ? '⏹ End Session' : '🎙️ Start Voice Session'}
          </button>

          {isStarted && (
            <>
              <button
                type="button"
                className="btn-secondary-action"
                onClick={onToggleMute}
                aria-pressed={isMuted}
              >
                {isMuted ? '🔇 Unmute' : '🎤 Mute'}
              </button>
              <button
                type="button"
                className="btn-secondary-action barge"
                onClick={onInterrupt}
                disabled={state !== 'speaking' && state !== 'thinking'}
                title="Interrupt SakhiVani mid-sentence (Barge-In)"
              >
                ✋ Interrupt
              </button>
            </>
          )}
        </div>

        <div className="acoustic-strip">
          <span>Mic Energy / VAD</span>
          <div className="vad-meter-track" aria-hidden="true">
            <div className="vad-meter-fill" style={{ width: `${Math.round(audioLevel * 100)}%` }} />
          </div>
          <span>{isMuted ? 'Muted' : 'Noise Filter ON'}</span>
        </div>

        <div className="waveform-box">
          <canvas ref={canvasRef} className="waveform-canvas" width={520} height={48} />
        </div>
      </section>

      {/* Live Bilingual Transcript */}
      <section className="glass-panel" style={{ padding: 18 }} aria-label="Conversation Stream">
        <div className="studio-header" style={{ marginBottom: 10 }}>
          <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff' }}>
            Live Conversation &amp; API Execution
          </h3>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {transcript.length} events
          </span>
        </div>

        <div className="transcript-viewport" ref={transcriptBoxRef}>
          {transcript.length === 0 ? (
            <div
              style={{
                margin: 'auto',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '0.82rem',
                maxWidth: 300,
                lineHeight: 1.5,
              }}
            >
              Speak into your microphone, type in Hinglish below, or tap any scenario to trigger a live voice-to-database workflow.
            </div>
          ) : (
            transcript.map((entry) => (
              <div
                key={entry.id}
                className={`chat-bubble ${entry.role} ${entry.isFinal ? '' : 'interim'}`}
              >
                {entry.role === 'tool' ? `⚙️ ${entry.text}` : entry.text}
              </div>
            ))
          )}
        </div>

        <form className="input-chat-row" onSubmit={handleSubmit}>
          <label htmlFor="voice-text-input" className="visually-hidden">
            Type a Hinglish or English voice command
          </label>
          <input
            id="voice-text-input"
            className="input-chat-field"
            type="text"
            placeholder="Type Hinglish command (auto-starts session if needed)…"
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button className="input-send-btn" type="submit" disabled={!typedInput.trim()}>
            Send
          </button>
        </form>
      </section>

      {/* Latency Telemetry */}
      <section className="glass-panel" style={{ padding: 16 }} aria-label="Latency Telemetry">
        <div className="latency-bar-grid">
          <div className="latency-tile fast">
            <div className="metric-label">First Audio</div>
            <div className="metric-num">
              {latency.firstAudio ? `${latency.firstAudio}ms` : '—'}
            </div>
          </div>
          <div className="latency-tile mid">
            <div className="metric-label">Tool Exec</div>
            <div className="metric-num">
              {latency.toolExec ? `${latency.toolExec}ms` : '—'}
            </div>
          </div>
          <div className="latency-tile fast">
            <div className="metric-label">Turn Total</div>
            <div className="metric-num">
              {latency.endToEnd ? `${latency.endToEnd}ms` : '—'}
            </div>
          </div>
          <div className="latency-tile">
            <div className="metric-label">Turns</div>
            <div className="metric-num">{turnCount}</div>
          </div>
        </div>
      </section>

      {/* 1-Click Guided Scenarios */}
      <section className="glass-panel" style={{ padding: 18 }} aria-label="Interactive Scenarios">
        <div className="studio-header" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: '#fff' }}>
            1-Click Interactive Scenarios
          </h3>
          <span style={{ fontSize: '0.72rem', color: 'var(--accent-saffron)', fontWeight: 600 }}>
            Auto-starts voice
          </span>
        </div>

        <div className="scenario-grid">
          {SCENARIOS.map((item) => (
            <button
              key={item.title}
              type="button"
              className="scenario-card-btn"
              onClick={() => onDemoSend(item.utterance)}
              title={item.utterance}
            >
              <div className="scenario-btn-heading">
                <span aria-hidden="true">{item.icon}</span>
                <span>{item.title}</span>
              </div>
              <div className="scenario-btn-meta">{item.meta}</div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
