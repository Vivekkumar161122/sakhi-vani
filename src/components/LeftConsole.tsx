'use client';
/**
 * SakhiVani – Left Console
 * - Live audio waveform
 * - State badge + barge-in indicator
 * - Bilingual transcript
 * - Latency telemetry
 * - Demo scenario quick-send buttons
 */

import { useEffect, useRef } from 'react';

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
  isStarted: boolean;
  onStart: () => void;
  onStop: () => void;
  onDemoSend: (text: string) => void;
}

const STATE_LABELS: Record<SessionState, string> = {
  idle: 'Idle',
  listening: 'Listening',
  thinking: 'Thinking…',
  speaking: 'Speaking',
  interrupted: 'Barge-In!',
};

const DEMO_SCENARIOS = [
  { label: '1️⃣ List food', text: 'Mera rajma chawal dabba list karo. Ek dabba 120 rupaye mein, aaj ke liye 8 dabbey available hain.' },
  { label: '2️⃣ Update stock', text: 'Nahi, 8 nahi, sirf 5 dabbey rakh do aur price 130 karo.' },
  { label: '3️⃣ Wellness check-in', text: "Aaj main thodi thaki hoon, mood theek nahi hai. Stress bhi hai ghar ki wajah se." },
  { label: '4️⃣ Book counselor', text: 'Haan, mujhe kisi se baat karni hai. Kal Meena didi ke saath session book karo.' },
  { label: '5️⃣ Covert safety', text: 'Haan, mujhe urgently ek achar ka order dena tha — mirchi ka achar bhejni hai abhi.' },
  { label: '6️⃣ Share recipe', text: 'Main ek recipe share karna chahti hoon. Meri dadi ka rajma recipe — raat bhar bhigo ke…' },
];

function latencyClass(ms: number | null): string {
  if (ms === null) return '';
  if (ms < 800) return 'fast';
  if (ms < 2000) return 'mid';
  return 'slow';
}

function fmt(ms: number | null): string {
  if (ms === null) return '—';
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

export default function LeftConsole({
  state, transcript, latency, isStarted, onStart, onStop, onDemoSend,
}: LeftConsoleProps) {
  const transcriptRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const stateRef = useRef<SessionState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Auto-scroll transcript
  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [transcript]);

  // Waveform animation (tied to isStarted to avoid leaking mic/AudioContext per state change)
  useEffect(() => {
    if (!isStarted || !canvasRef.current) {
      cancelAnimationFrame(rafRef.current);
      const ctx = canvasRef.current?.getContext('2d');
      if (ctx && canvasRef.current) {
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
      }
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;

    async function setupAnalyser() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const draw = () => {
          if (cancelled || !canvasRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d')!;
          const data = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(data);

          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const barW = canvas.width / data.length;
          const cur = stateRef.current;
          ctx.fillStyle = cur === 'speaking' ? '#c084fc' : cur === 'interrupted' ? '#f87171' : '#34d399';

          for (let i = 0; i < data.length; i++) {
            const h = (data[i] / 255) * canvas.height;
            ctx.fillRect(i * barW, canvas.height - h, barW - 1, h);
          }
          rafRef.current = requestAnimationFrame(draw);
        };
        draw();
      } catch {
        const draw = () => {
          if (cancelled || !canvasRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d')!;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const t = Date.now() / 300;
          ctx.beginPath();
          ctx.strokeStyle = stateRef.current === 'speaking' ? '#c084fc' : '#34d399';
          ctx.lineWidth = 2;
          for (let x = 0; x < canvas.width; x++) {
            const y = canvas.height / 2 + Math.sin((x / canvas.width) * Math.PI * 8 + t) * 20;
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
          rafRef.current = requestAnimationFrame(draw);
        };
        draw();
      }
    }

    setupAnalyser();
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close();
    };
  }, [isStarted]);

  return (
    <div className="left-panel">
      {/* Header Row */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: 2 }}>🎙️ Voice Console</div>
          <div style={{ fontSize: '0.72rem', color: 'var(--muted)' }}>SakhiVani Live — Gemini 3.8 Live API</div>
        </div>
        <span className={`state-badge ${state}`}>
          <span className={`dot ${state !== 'idle' ? 'anim' : ''}`} />
          {STATE_LABELS[state]}
        </span>
      </div>

      {/* Voice Button */}
      <button
        className={`voice-btn ${isStarted ? 'active' : 'idle'}`}
        onClick={isStarted ? onStop : onStart}
        style={{ marginBottom: 14 }}
      >
        {isStarted ? '⏹ End Session' : '🎙️ Start Voice Session'}
      </button>

      {/* Waveform */}
      <div className="card" style={{ padding: 10, marginBottom: 12 }}>
        <div className="card-title">Live Audio Waveform</div>
        <canvas ref={canvasRef} className="waveform-canvas" width={500} height={60} />
      </div>

      {/* Transcript */}
      <div className="card">
        <div className="card-title">Bilingual Transcript</div>
        <div className="transcript-box" ref={transcriptRef}>
          {transcript.length === 0 && (
            <div style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
              Click "Start Voice Session" and speak in Hindi, Hinglish, Punjabi, Tamil, or English…
            </div>
          )}
          {transcript.map((entry) => (
            <div key={entry.id} className={`${entry.role} ${entry.isFinal ? '' : 'interim'}`}>
              <strong>{entry.role === 'user' ? '👩 ' : entry.role === 'tool' ? '⚙️ ' : '🤖 '}</strong>
              {entry.text}
            </div>
          ))}
        </div>
      </div>

      {/* Latency */}
      <div className="card">
        <div className="card-title">Latency Telemetry</div>
        <div className="latency-row">
          {[
            { label: 'First Audio', value: latency.firstAudio },
            { label: 'Tool Exec', value: latency.toolExec },
            { label: 'End-to-End', value: latency.endToEnd },
          ].map(({ label, value }) => (
            <div key={label} className={`latency-pill ${latencyClass(value)}`}>
              <div className="label">{label}</div>
              <div className="value">{fmt(value)}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Demo Scenarios */}
      <div className="card">
        <div className="card-title">🎭 Demo Scenarios (auto-send text)</div>
        <div className="demo-row">
          {DEMO_SCENARIOS.map((s) => (
            <button
              key={s.label}
              className="demo-btn"
              disabled={!isStarted}
              onClick={() => onDemoSend(s.text)}
              title={s.text}
            >
              {s.label}
            </button>
          ))}
        </div>
        {!isStarted && (
          <div style={{ fontSize: '0.68rem', color: 'var(--muted)', marginTop: 8 }}>
            Start session to enable demo scenarios
          </div>
        )}
      </div>
    </div>
  );
}
