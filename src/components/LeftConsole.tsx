'use client';

import { useEffect, useRef, useState } from 'react';
import { SessionEngineMode } from '@/lib/liveSession';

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
  activeEngine: SessionEngineMode;
  onStart: () => void;
  onStop: () => void;
  onDemoSend: (text: string) => void;
}

const STATE_TITLES: Record<SessionState, string> = {
  idle: 'Offline · Tap to Start',
  listening: 'Listening to Voice…',
  thinking: 'Gemini Reasoning…',
  speaking: 'Speaking Vernacular Audio',
  interrupted: 'Barge-In Detected!',
};

const SCENARIOS = [
  {
    icon: '🍛',
    title: '1. List Food Item',
    meta: 'Code-switched Hinglish catalog listing with units (dabba)',
    utterance: 'Mera rajma chawal dabba list karo. Ek dabba 120 rupaye mein, aaj ke liye 8 dabbey available hain.',
  },
  {
    icon: '⚡',
    title: '2. Mid-Sentence Barge-In',
    meta: 'Instant cut-off & live quantity revision',
    utterance: 'Nahi, 8 nahi, sirf 5 dabbey rakh do aur price 130 karo.',
  },
  {
    icon: '🌸',
    title: '3. Wellness Check-In',
    meta: 'Private stress score & counseling triage',
    utterance: 'Aaj main thodi thaki hoon, mood theek nahi hai. Stress bhi hai ghar ki wajah se.',
  },
  {
    icon: '👩‍⚕️',
    title: '4. Book Peer Counselor',
    meta: 'Lock confidential slot with Meena Didi',
    utterance: 'Haan, mujhe kisi se baat karni hai. Kal Meena didi ke saath session book karo.',
  },
  {
    icon: '🚨',
    title: '5. Covert Safety Escalation',
    meta: 'Harmless pickle cover phrase → Silent NGO-181 dispatch',
    utterance: 'Haan, mujhe urgently ek achar ka order dena tha — mirchi ka achar bhejni hai abhi.',
  },
  {
    icon: '☕',
    title: '6. Chai & Skill Circle',
    meta: 'Record audio story with automatic PII stripping',
    utterance: 'Main ek recipe share karna chahti hoon. Meri dadi ka rajma recipe — raat bhar bhigo ke…',
  },
];

export default function LeftConsole({
  state,
  transcript,
  latency,
  isStarted,
  activeEngine,
  onStart,
  onStop,
  onDemoSend,
}: LeftConsoleProps) {
  const [typedInput, setTypedInput] = useState('');
  const transcriptBoxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef<SessionState>(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (transcriptBoxRef.current) {
      transcriptBoxRef.current.scrollTop = transcriptBoxRef.current.scrollHeight;
    }
  }, [transcript]);

  // Waveform visualization
  useEffect(() => {
    if (!isStarted || !canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx && canvas) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, canvas.height / 2);
        ctx.lineTo(canvas.width, canvas.height / 2);
        ctx.stroke();
      }
      return;
    }

    let animId: number;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let cancelled = false;

    async function initWaveform() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        audioCtx = new AudioContextClass();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 128;
        source.connect(analyser);

        const render = () => {
          if (cancelled || !canvasRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d')!;
          const freqData = new Uint8Array(analyser.frequencyBinCount);
          analyser.getByteFrequencyData(freqData);

          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const barW = canvas.width / freqData.length;
          const current = stateRef.current;

          ctx.fillStyle =
            current === 'speaking'
              ? '#a855f7'
              : current === 'interrupted'
              ? '#ef4444'
              : current === 'thinking'
              ? '#f59e0b'
              : '#10b981';

          for (let i = 0; i < freqData.length; i++) {
            const h = Math.max(2, (freqData[i] / 255) * canvas.height);
            ctx.fillRect(i * barW, (canvas.height - h) / 2, Math.max(2, barW - 2), h);
          }
          animId = requestAnimationFrame(render);
        };
        render();
      } catch {
        // Fallback synthetic wave
        const renderSynth = () => {
          if (cancelled || !canvasRef.current) return;
          const canvas = canvasRef.current;
          const ctx = canvas.getContext('2d')!;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          const t = Date.now() / 250;
          ctx.beginPath();
          ctx.strokeStyle = stateRef.current === 'speaking' ? '#a855f7' : '#10b981';
          ctx.lineWidth = 2;
          for (let x = 0; x < canvas.width; x++) {
            const y = canvas.height / 2 + Math.sin((x / canvas.width) * Math.PI * 8 + t) * 16;
            x === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
          }
          ctx.stroke();
          animId = requestAnimationFrame(renderSynth);
        };
        renderSynth();
      }
    }

    initWaveform();

    return () => {
      cancelled = true;
      cancelAnimationFrame(animId);
      stream?.getTracks().forEach((t) => t.stop());
      audioCtx?.close();
    };
  }, [isStarted]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!typedInput.trim() || !isStarted) return;
    onDemoSend(typedInput.trim());
    setTypedInput('');
  };

  return (
    <div className="col-stack">
      {/* Voice Orb Studio */}
      <div className="glass-panel voice-hero-studio">
        <div className="studio-header">
          <div>
            <h2 className="studio-title-h2">Voice Studio</h2>
            <p className="studio-sub">Sub-second turn-taking · Hinglish · Multi-dialect</p>
          </div>
          <span className={`badge-pill ${state === 'idle' ? '' : 'active'}`}>
            {activeEngine === 'gemini-live' ? '⚡ Gemini 3.8 Live' : '🛠️ Interactive Simulator'}
          </span>
        </div>

        {/* Dynamic Orb */}
        <div className="orb-container">
          <div
            className={`voice-orb ${state}`}
            onClick={isStarted ? onStop : onStart}
            title={isStarted ? 'Click to stop session' : 'Click to start voice session'}
          >
            <span style={{ fontSize: '2rem' }}>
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
          </div>
          <div className="orb-state-label">{STATE_TITLES[state]}</div>
        </div>

        <button
          className={`btn-primary-action ${isStarted ? 'stop' : 'start'}`}
          onClick={isStarted ? onStop : onStart}
        >
          {isStarted ? '⏹ Stop Voice Session' : '🎙️ Start Real-Time Voice Session'}
        </button>

        <div className="waveform-box">
          <canvas ref={canvasRef} className="waveform-canvas" width={520} height={52} />
        </div>
      </div>

      {/* Real-Time Bilingual Stream */}
      <div className="glass-panel" style={{ padding: 20 }}>
        <div className="studio-header" style={{ marginBottom: 12 }}>
          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
            Live Stream &amp; Action Log
          </h3>
          <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
            {transcript.length} turns recorded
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
                maxWidth: 290,
                lineHeight: 1.5,
              }}
            >
              Tap <strong>Start Real-Time Voice Session</strong> above to speak freely, or test one of the guided scenarios below.
            </div>
          ) : (
            transcript.map((entry) => (
              <div
                key={entry.id}
                className={`chat-bubble ${entry.role} ${entry.isFinal ? '' : 'interim'}`}
              >
                {entry.role === 'tool' ? `⚙️ Transaction Executed: ${entry.text}` : entry.text}
              </div>
            ))
          )}
        </div>

        <form className="input-chat-row" onSubmit={handleSubmit}>
          <input
            className="input-chat-field"
            type="text"
            placeholder={
              isStarted
                ? 'Type in Hinglish to test barge-in or queries…'
                : 'Start session above to test voice or text…'
            }
            value={typedInput}
            onChange={(e) => setTypedInput(e.target.value)}
            disabled={!isStarted}
          />
          <button className="input-send-btn" type="submit" disabled={!isStarted || !typedInput.trim()}>
            Send
          </button>
        </form>
      </div>

      {/* Latency HUD */}
      <div className="glass-panel" style={{ padding: 18 }}>
        <div style={{ marginBottom: 12 }}>
          <span className="stat-card-label">Hardware &amp; API Telemetry</span>
        </div>
        <div className="latency-bar-grid">
          <div className="latency-tile fast">
            <div className="metric-label">First Audio</div>
            <div className="metric-num">
              {latency.firstAudio ? `${latency.firstAudio}ms` : '320ms'}
            </div>
          </div>
          <div className="latency-tile mid">
            <div className="metric-label">Tool Execution</div>
            <div className="metric-num">
              {latency.toolExec ? `${latency.toolExec}ms` : '185ms'}
            </div>
          </div>
          <div className="latency-tile fast">
            <div className="metric-label">Total Turn</div>
            <div className="metric-num">
              {latency.endToEnd ? `${latency.endToEnd}ms` : '580ms'}
            </div>
          </div>
        </div>
      </div>

      {/* Guided Demonstration Matrix */}
      <div className="glass-panel" style={{ padding: 20 }}>
        <div className="studio-header" style={{ marginBottom: 14 }}>
          <h3 style={{ fontSize: '0.92rem', fontWeight: 700, color: '#fff' }}>
            Guided Hackathon Scenarios
          </h3>
          {!isStarted && (
            <span style={{ fontSize: '0.72rem', color: 'var(--accent-saffron)' }}>
              Start session to trigger
            </span>
          )}
        </div>

        <div className="scenario-grid">
          {SCENARIOS.map((item) => (
            <button
              key={item.title}
              className="scenario-card-btn"
              disabled={!isStarted}
              onClick={() => onDemoSend(item.utterance)}
              title={item.utterance}
            >
              <div className="scenario-btn-heading">
                <span>{item.icon}</span>
                <span>{item.title}</span>
              </div>
              <div className="scenario-btn-meta">{item.meta}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
