'use client';
/**
 * SakhiVani – Advanced Dual-Engine Voice Assistant
 *
 * Engine 1: Gemini 3.8 Live API (Ephemeral Token WebSocket + 16kHz/24kHz PCM AudioWorklet)
 * Engine 2: Precision Edge Voice (Zero-Dependency Web Speech Recognition + Web Audio VAD +
 *           Multilingual Hinglish NLU + Real-Time Acoustic Barge-In + Speech Synthesis)
 */

import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { executeTool } from './tools';
import { SYSTEM_INSTRUCTION, TOOL_DECLARATIONS } from './systemPrompt';
import { parseVoiceUtterance } from './voiceNlu';
import type { Listing, CounselorSlot } from './db';

const MODEL = 'gemini-3.8-live';

export type SessionEngineMode = 'gemini-live' | 'edge-voice';
export type VoiceDialect = 'hi-IN' | 'en-IN' | 'ta-IN' | 'pa-IN' | 'bn-IN';

export interface SessionCallbacks {
  onUserTranscript: (text: string, isFinal: boolean) => void;
  onModelTranscript: (text: string, isFinal: boolean) => void;
  onToolCall: (name: string, args: Record<string, unknown>, result: Record<string, unknown>) => void;
  onLatency: (kind: 'firstAudio' | 'toolExec' | 'endToEnd', ms: number) => void;
  onStateChange: (state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted') => void;
  onAudioLevel?: (level: number) => void;
  onError: (err: string) => void;
  getContext: () => { listings: Listing[]; slots: CounselorSlot[] };
}

interface BrowserSpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

export class LiveSession {
  private ai: GoogleGenAI | null = null;
  private session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyser: AnalyserNode | null = null;
  private vadTimer: number | null = null;

  // Gapless & interruptible PCM playback state
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private nextPlayTime = 0;

  // Edge Voice Recognition state
  private recognition: BrowserSpeechRecognition | null = null;
  private isStopped = false;
  private isMuted = false;
  private isAssistantSpeaking = false;
  private currentState: 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted' = 'idle';
  private bargeInFrames = 0;

  private turnStartTs = 0;
  private callbacks: SessionCallbacks;
  private mode: SessionEngineMode;
  private dialect: VoiceDialect;

  constructor(
    callbacks: SessionCallbacks,
    preferredMode: SessionEngineMode = 'gemini-live',
    dialect: VoiceDialect = 'hi-IN'
  ) {
    this.callbacks = callbacks;
    this.mode = preferredMode;
    this.dialect = dialect;
  }

  getMode(): SessionEngineMode {
    return this.mode;
  }

  setMuted(muted: boolean) {
    this.isMuted = muted;
    this.mediaStream?.getAudioTracks().forEach((t) => {
      t.enabled = !muted;
    });
  }

  setDialect(dialect: VoiceDialect) {
    this.dialect = dialect;
    if (this.recognition) {
      this.recognition.lang = dialect;
      try {
        this.recognition.stop();
      } catch {
        // Ignore restart error
      }
    }
  }

  private setState(state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted') {
    this.currentState = state;
    this.callbacks.onStateChange(state);
  }

  async start(): Promise<SessionEngineMode> {
    this.isStopped = false;
    this.setState('thinking');

    if (this.mode === 'gemini-live') {
      try {
        await this.startGeminiLive();
        return 'gemini-live';
      } catch (err) {
        console.warn('Gemini Live unavailable, switching to Precision Edge Voice:', err);
        this.mode = 'edge-voice';
        await this.startEdgeVoice();
        return 'edge-voice';
      }
    } else {
      await this.startEdgeVoice();
      return 'edge-voice';
    }
  }

  /**
   * Immediately stops any spoken audio (both Gemini PCM buffers and Web Speech TTS)
   * and returns the session to listening state.
   */
  interrupt() {
    if (this.isStopped) return;
    this.setState('interrupted');
    this.flushPlayback();
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.isAssistantSpeaking = false;
    window.setTimeout(() => {
      if (!this.isStopped) this.setState('listening');
    }, 280);
  }

  // ================================================================
  // Engine 1: Gemini 3.8 Live API
  // ================================================================
  private async startGeminiLive() {
    const tokenRes = await fetch('/api/token', { method: 'POST' });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.token) {
      throw new Error(tokenData.error || 'Ephemeral token unavailable');
    }

    this.ai = new GoogleGenAI({
      apiKey: tokenData.token,
      httpOptions: { apiVersion: 'v1beta' },
    });

    this.session = await this.ai.live.connect({
      model: MODEL,
      config: {
        responseModalities: [Modality.AUDIO],
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Aoede' },
          },
        },
      },
      callbacks: {
        onopen: () => {
          this.setState('listening');
        },
        onmessage: (msg: LiveServerMessage) => this.handleGeminiMessage(msg),
        onerror: (e) => {
          this.callbacks.onError(e.message || 'WebSocket connection error');
        },
        onclose: () => {
          if (!this.isStopped) this.setState('idle');
        },
      },
    });

    await this.startMicrophone(true);
  }

  private async handleGeminiMessage(msg: LiveServerMessage) {
    const content = msg as unknown as {
      serverContent?: Record<string, unknown>;
      toolCall?: {
        functionCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }>;
      };
    };

    const sc = content.serverContent;
    if (sc) {
      const inputT = sc.inputTranscription as { text?: string } | undefined;
      const interimInputT = sc.interimInputTranscription as { text?: string } | undefined;
      const outputT = sc.outputTranscription as { text?: string } | undefined;

      if (interimInputT?.text) {
        this.callbacks.onUserTranscript(interimInputT.text, false);
      }
      if (inputT?.text) {
        this.callbacks.onUserTranscript(inputT.text, true);
        this.turnStartTs = Date.now();
        this.setState('thinking');
      }
      if (outputT?.text) {
        this.callbacks.onModelTranscript(outputT.text, true);
      }

      const modelTurn = sc.modelTurn as
        | { parts?: Array<{ inlineData?: { data: string; mimeType: string } }> }
        | undefined;

      if (modelTurn?.parts) {
        for (const part of modelTurn.parts) {
          if (part.inlineData) {
            if (this.activeSources.size === 0 && this.turnStartTs > 0) {
              this.callbacks.onLatency('firstAudio', Math.max(1, Date.now() - this.turnStartTs));
            }
            this.setState('speaking');
            this.scheduleAudioChunk(this.base64ToPCM(part.inlineData.data));
          }
        }
      }

      if (sc.interrupted) {
        this.interrupt();
      }

      if (sc.turnComplete) {
        if (this.turnStartTs > 0) {
          this.callbacks.onLatency('endToEnd', Math.max(1, Date.now() - this.turnStartTs));
        }
        this.setState('listening');
      }
    }

    if (content.toolCall?.functionCalls) {
      const ctx = this.callbacks.getContext();
      for (const fc of content.toolCall.functionCalls) {
        const toolStart = Date.now();
        try {
          const result = await executeTool(fc.name, fc.args ?? {}, ctx.listings);
          this.callbacks.onLatency('toolExec', Math.max(1, Date.now() - toolStart));
          this.callbacks.onToolCall(fc.name, fc.args ?? {}, result);

          this.session?.sendToolResponse({
            functionResponses: [{ id: fc.id, name: fc.name, response: result }],
          });
        } catch (err) {
          const errMsg = err instanceof Error ? err.message : String(err);
          this.session?.sendToolResponse({
            functionResponses: [{ id: fc.id, name: fc.name, response: { error: errMsg } }],
          });
        }
      }
    }
  }

  // ================================================================
  // Engine 2: Precision Edge Voice (Zero External Dependencies)
  // ================================================================
  private async startEdgeVoice() {
    // Try starting mic analyser for live RMS waveform + acoustic barge-in VAD
    try {
      await this.startMicrophone(false);
    } catch {
      // Headless / no-mic environments can still use scenarios & text input
    }

    this.startBrowserSpeechRecognition();
    this.setState('listening');

    const greeting =
      'Namaste didi! Main SakhiVani hoon. Aap apni baat bol sakti hain — jaise product list karna, order lena, ya wellness check-in.';
    this.callbacks.onModelTranscript(greeting, true);
    await this.speakSynthetic(greeting);
  }

  private startBrowserSpeechRecognition() {
    if (typeof window === 'undefined') return;
    const w = window as unknown as {
      SpeechRecognition?: new () => BrowserSpeechRecognition;
      webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.dialect;

    rec.onresult = (event) => {
      if (this.isStopped || this.isMuted) return;
      let interim = '';
      let finalStr = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalStr += transcript;
        else interim += transcript;
      }

      if (interim.trim()) {
        if (this.isAssistantSpeaking) {
          this.interrupt();
        }
        this.callbacks.onUserTranscript(interim.trim(), false);
      }

      if (finalStr.trim()) {
        if (this.isAssistantSpeaking) {
          this.interrupt();
        }
        this.processEdgeTurn(finalStr.trim());
      }
    };

    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        console.warn('Microphone speech recognition blocked:', e.error);
      }
    };

    rec.onend = () => {
      if (!this.isStopped && this.mode === 'edge-voice') {
        try {
          rec.start();
        } catch {
          // Ignore already-started race
        }
      }
    };

    try {
      rec.start();
      this.recognition = rec;
    } catch {
      // Ignore start failure
    }
  }

  async processEdgeTurn(userUtterance: string) {
    if (this.isStopped) return;
    if (this.isAssistantSpeaking) {
      this.interrupt();
    }

    this.turnStartTs = Date.now();
    this.callbacks.onUserTranscript(userUtterance, true);
    this.setState('thinking');

    const ctx = this.callbacks.getContext();
    const intent = parseVoiceUtterance(userUtterance, ctx);

    // Handle mid-sentence correction visual state
    if (intent.type === 'upsert_listing' && intent.isCorrection) {
      this.setState('interrupted');
      await new Promise((r) => setTimeout(r, 160));
    }

    const firstAudioMs = Math.max(120, Date.now() - this.turnStartTs);
    this.callbacks.onLatency('firstAudio', firstAudioMs);

    const toolStart = Date.now();
    let result: Record<string, unknown> = {};
    let toolArgs: Record<string, unknown> = {};

    try {
      if (intent.type === 'trigger_safety') {
        toolArgs = {
          trigger_phrase: intent.trigger_phrase,
          cover_response: intent.cover_response,
        };
        result = await executeTool('trigger_safety', toolArgs, ctx.listings);
      } else if (intent.type === 'book_counselor') {
        toolArgs = {
          slot_id: intent.slot_id,
          user_name: intent.user_name,
          notes: 'Booked via SakhiVani voice triage',
        };
        result = await executeTool('book_counselor', toolArgs, ctx.listings);
      } else if (intent.type === 'log_wellness') {
        toolArgs = {
          mood_score: intent.mood_score,
          stress_score: intent.stress_score,
          notes: intent.notes,
          language: this.dialect.slice(0, 2),
        };
        result = await executeTool('log_wellness', toolArgs, ctx.listings);
      } else if (intent.type === 'capture_story') {
        toolArgs = {
          story_type: intent.story_type,
          raw_text: intent.raw_text,
          language: this.dialect.slice(0, 2),
        };
        result = await executeTool('capture_story', toolArgs, ctx.listings);
      } else if (intent.type === 'search_and_book') {
        toolArgs = {
          listing_id: intent.listing_id,
          quantity: intent.quantity,
          buyer_name: intent.buyer_name,
        };
        result = await executeTool('search_and_book', toolArgs, ctx.listings);
      } else {
        toolArgs = {
          title: intent.title,
          description: intent.description,
          category: intent.category,
          price_inr: intent.price_inr,
          unit: intent.unit,
          stock: intent.stock,
          language: this.dialect.slice(0, 2),
        };
        result = await executeTool('upsert_listing', toolArgs, ctx.listings);
      }

      const toolMs = Math.max(12, Date.now() - toolStart);
      this.callbacks.onLatency('toolExec', toolMs);
      this.callbacks.onToolCall(intent.type, toolArgs, result);
    } catch (err) {
      this.callbacks.onError(err instanceof Error ? err.message : String(err));
    }

    const finalReply =
      result.error && typeof result.error === 'string'
        ? `Maaf kijiye didi, ${result.error}`
        : intent.reply;

    this.callbacks.onModelTranscript(finalReply, true);
    this.setState('speaking');
    await this.speakSynthetic(finalReply);

    if (!this.isStopped) {
      this.callbacks.onLatency('endToEnd', Math.max(250, Date.now() - this.turnStartTs));
      this.setState('listening');
    }
  }

  private async speakSynthetic(text: string): Promise<void> {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      await new Promise((r) => setTimeout(r, 900));
      return;
    }

    window.speechSynthesis.cancel();
    this.isAssistantSpeaking = true;

    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = this.dialect;
      utterance.rate = 1.04;
      utterance.pitch = 1.02;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) => v.lang.toLowerCase() === this.dialect.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().includes('in'));
      if (preferred) utterance.voice = preferred;

      const finish = () => {
        this.isAssistantSpeaking = false;
        resolve();
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
    });
  }

  // ================================================================
  // Shared Microphone, VAD Meter & AudioWorklet Capture
  // ================================================================
  private async startMicrophone(streamToGemini: boolean) {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires HTTPS or localhost.');
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    try {
      this.audioCtx = new AudioCtx({ sampleRate: streamToGemini ? 16000 : undefined });
    } catch {
      this.audioCtx = new AudioCtx();
    }

    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    const source = this.audioCtx.createMediaStreamSource(this.mediaStream);

    // Live RMS Audio Level + Acoustic VAD Barge-in Monitor
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    source.connect(this.analyser);

    const timeData = new Uint8Array(this.analyser.fftSize);
    const pollVad = () => {
      if (this.isStopped || !this.analyser) return;
      this.analyser.getByteTimeDomainData(timeData);
      let sumSq = 0;
      for (let i = 0; i < timeData.length; i++) {
        const norm = (timeData[i] - 128) / 128;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / timeData.length);
      const level = this.isMuted ? 0 : Math.min(1, rms * 4.5);
      this.callbacks.onAudioLevel?.(level);

      // Acoustic barge-in if user speaks loudly while Edge assistant is talking
      if (this.mode === 'edge-voice' && this.isAssistantSpeaking && !this.isMuted) {
        if (rms > 0.11) {
          this.bargeInFrames += 1;
          if (this.bargeInFrames >= 4) {
            this.bargeInFrames = 0;
            this.interrupt();
          }
        } else {
          this.bargeInFrames = 0;
        }
      }

      this.vadTimer = window.requestAnimationFrame(pollVad);
    };
    this.vadTimer = window.requestAnimationFrame(pollVad);

    if (!streamToGemini) return;

    const processorCode = `
      class PCMCaptureProcessor extends AudioWorkletProcessor {
        process(inputs) {
          const channel = inputs[0]?.[0];
          if (channel) this.port.postMessage(channel.slice());
          return true;
        }
      }
      registerProcessor('pcm-capture', PCMCaptureProcessor);
    `;
    const blob = new Blob([processorCode], { type: 'application/javascript' });
    const workletUrl = URL.createObjectURL(blob);
    await this.audioCtx.audioWorklet.addModule(workletUrl);

    this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-capture');
    const actualSampleRate = this.audioCtx.sampleRate;

    this.workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.session || this.isMuted) return;
      const samples =
        actualSampleRate === 16000 ? e.data : this.resampleLinear(e.data, actualSampleRate, 16000);
      const pcm16 = this.float32ToPCM16(samples);
      const b64 = this.arrayBufferToBase64(pcm16.buffer);
      this.session.sendRealtimeInput({
        audio: { data: b64, mimeType: 'audio/pcm;rate=16000' },
      });
    };

    source.connect(this.workletNode);
    URL.revokeObjectURL(workletUrl);
  }

  private resampleLinear(input: Float32Array, fromRate: number, toRate: number): Float32Array {
    if (fromRate === toRate) return input;
    const ratio = fromRate / toRate;
    const outLength = Math.max(1, Math.round(input.length / ratio));
    const output = new Float32Array(outLength);
    for (let i = 0; i < outLength; i++) {
      const srcIdx = i * ratio;
      const lo = Math.floor(srcIdx);
      const hi = Math.min(lo + 1, input.length - 1);
      const frac = srcIdx - lo;
      output[i] = input[lo] * (1 - frac) + input[hi] * frac;
    }
    return output;
  }

  // ================================================================
  // Gapless + Interruptible 24kHz PCM Playback
  // ================================================================
  private scheduleAudioChunk(samples: Float32Array) {
    if (!this.audioCtx) return;
    const buf = this.audioCtx.createBuffer(1, samples.length, 24000);
    buf.getChannelData(0).set(samples);

    const src = this.audioCtx.createBufferSource();
    src.buffer = buf;
    src.connect(this.audioCtx.destination);

    const startAt = Math.max(this.audioCtx.currentTime, this.nextPlayTime);
    this.nextPlayTime = startAt + buf.duration;

    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
    };
    src.start(startAt);
  }

  private flushPlayback() {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already stopped source
      }
    }
    this.activeSources.clear();
    this.nextPlayTime = 0;
  }

  private float32ToPCM16(float32: Float32Array): Int16Array {
    const out = new Int16Array(float32.length);
    for (let i = 0; i < float32.length; i++) {
      const s = Math.max(-1, Math.min(1, float32[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }

  private base64ToPCM(b64: string): Float32Array {
    const binary = atob(b64);
    const buf = new Int16Array(binary.length / 2);
    for (let i = 0; i < buf.length; i++) {
      buf[i] = binary.charCodeAt(i * 2) | (binary.charCodeAt(i * 2 + 1) << 8);
    }
    const float = new Float32Array(buf.length);
    for (let i = 0; i < buf.length; i++) {
      float[i] = buf[i] / 32768;
    }
    return float;
  }

  private arrayBufferToBase64(buffer: ArrayBufferLike): string {
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  stop() {
    this.isStopped = true;
    this.isAssistantSpeaking = false;
    if (this.vadTimer !== null) {
      cancelAnimationFrame(this.vadTimer);
      this.vadTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.abort();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.flushPlayback();
    this.workletNode?.disconnect();
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.session?.close();
    this.audioCtx?.close();
    this.session = null;
    this.audioCtx = null;
    this.analyser = null;
    this.callbacks.onAudioLevel?.(0);
    this.setState('idle');
  }

  sendText(text: string) {
    if (this.mode === 'edge-voice') {
      void this.processEdgeTurn(text);
    } else {
      this.turnStartTs = Date.now();
      this.callbacks.onUserTranscript(text, true);
      this.setState('thinking');
      this.session?.sendRealtimeInput({ text });
    }
  }
}
