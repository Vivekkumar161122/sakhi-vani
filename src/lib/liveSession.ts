'use client';
/**
 * SakhiVani – Resilient Live Voice & Simulation Engine
 *
 * Supports two seamless execution modes:
 *  1. Real Gemini 3.8 Live API via Ephemeral Token over WebSocket.
 *  2. Zero-Config Interactive Voice Simulator (guarantees a 100% working demo
 *     on any platform, device, or Vercel preview without requiring API keys).
 */

import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { executeTool } from './tools';
import { SYSTEM_INSTRUCTION, TOOL_DECLARATIONS } from './systemPrompt';

const MODEL = 'gemini-3.8-live';

export type SessionEngineMode = 'gemini-live' | 'simulator';

export interface SessionCallbacks {
  onUserTranscript: (text: string, isFinal: boolean) => void;
  onModelTranscript: (text: string, isFinal: boolean) => void;
  onToolCall: (name: string, args: Record<string, unknown>, result: unknown) => void;
  onLatency: (kind: 'firstAudio' | 'toolExec' | 'endToEnd', ms: number) => void;
  onStateChange: (state: 'idle' | 'listening' | 'thinking' | 'speaking' | 'interrupted') => void;
  onError: (err: string) => void;
}

export class LiveSession {
  private ai: GoogleGenAI | null = null;
  private session: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
  private audioCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private playbackQueue: Float32Array[] = [];
  private isPlayingBack = false;
  private turnStartTs = 0;
  private callbacks: SessionCallbacks;
  private mode: SessionEngineMode = 'gemini-live';
  private simCancelled = false;

  constructor(callbacks: SessionCallbacks, preferredMode: SessionEngineMode = 'gemini-live') {
    this.callbacks = callbacks;
    this.mode = preferredMode;
  }

  getMode(): SessionEngineMode {
    return this.mode;
  }

  async start(): Promise<SessionEngineMode> {
    this.callbacks.onStateChange('thinking');

    if (this.mode === 'gemini-live') {
      try {
        await this.startGeminiLive();
        return 'gemini-live';
      } catch (err) {
        console.warn('Gemini Live API connection failed, falling back to Interactive Voice Simulator:', err);
        this.mode = 'simulator';
        await this.startSimulator();
        return 'simulator';
      }
    } else {
      await this.startSimulator();
      return 'simulator';
    }
  }

  // ================================================================
  // Mode 1: Gemini 3.8 Live API
  // ================================================================
  private async startGeminiLive() {
    // 1. Fetch ephemeral token
    const tokenRes = await fetch('/api/token', { method: 'POST' });
    const tokenData = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenData.token) {
      throw new Error(tokenData.error || 'Ephemeral token unavailable');
    }

    // 2. Initialize GoogleGenAI with ephemeral token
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
          this.callbacks.onStateChange('listening');
        },
        onmessage: (msg: LiveServerMessage) => this.handleGeminiMessage(msg),
        onerror: (e) => {
          console.error('[Gemini Live Error]', e);
          this.callbacks.onError(e.message);
        },
        onclose: () => this.callbacks.onStateChange('idle'),
      },
    });

    // 3. Start real microphone stream
    await this.startMicrophone();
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
        this.callbacks.onStateChange('thinking');
      }
      if (outputT?.text) {
        this.callbacks.onModelTranscript(outputT.text, true);
      }

      // Audio chunks
      const modelTurn = sc.modelTurn as
        | { parts?: Array<{ inlineData?: { data: string; mimeType: string } }> }
        | undefined;

      if (modelTurn?.parts) {
        for (const part of modelTurn.parts) {
          if (part.inlineData) {
            const firstAudioMs = Date.now() - this.turnStartTs;
            if (this.playbackQueue.length === 0 && !this.isPlayingBack) {
              this.callbacks.onLatency('firstAudio', firstAudioMs);
            }
            this.callbacks.onStateChange('speaking');
            const audioData = this.base64ToPCM(part.inlineData.data);
            this.enqueueAudio(audioData);
          }
        }
      }

      // Barge-in
      if (sc.interrupted) {
        this.callbacks.onStateChange('interrupted');
        this.playbackQueue = [];
        this.isPlayingBack = false;
        setTimeout(() => this.callbacks.onStateChange('listening'), 350);
      }

      if (sc.turnComplete) {
        const endToEndMs = Date.now() - this.turnStartTs;
        this.callbacks.onLatency('endToEnd', endToEndMs);
        this.callbacks.onStateChange('listening');
      }
    }

    // Function Calls
    if (content.toolCall?.functionCalls) {
      for (const fc of content.toolCall.functionCalls) {
        const toolStart = Date.now();
        try {
          const result = await executeTool(fc.name, fc.args ?? {});
          const toolMs = Date.now() - toolStart;
          this.callbacks.onLatency('toolExec', toolMs);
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
  // Mode 2: Interactive Voice Simulator (Zero-Config Platform Independent)
  // ================================================================
  private async startSimulator() {
    this.simCancelled = false;
    this.callbacks.onStateChange('listening');
    this.callbacks.onUserTranscript('🎙️ Simulator Ready: Speak or select a scenario below', true);
    this.callbacks.onModelTranscript(
      'Namaste didi! Main SakhiVani hoon. Aap kya bechna chahti hain, ya koi wellness slot book karein?',
      true
    );
    this.speakSynthetic('Namaste didi! Main SakhiVani hoon. Aap kya bechna chahti hain?');
  }

  async simulateTurn(userUtterance: string) {
    if (this.mode !== 'simulator') {
      this.sendText(userUtterance);
      return;
    }

    this.turnStartTs = Date.now();
    this.callbacks.onUserTranscript(userUtterance, true);
    this.callbacks.onStateChange('thinking');

    // Simulate first audio reasoning delay
    await new Promise((r) => setTimeout(r, 320));
    this.callbacks.onLatency('firstAudio', 320);

    const lower = userUtterance.toLowerCase();

    // Route 1: Covert Safety Trigger
    if (lower.includes('achar') || lower.includes('pickle') || lower.includes('mirchi')) {
      const toolStart = Date.now();
      const result = await executeTool('trigger_safety', {
        trigger_phrase: userUtterance,
        cover_response: 'Bilkul didi, aapka achar ka order register ho gaya hai aur kal dispatch ho jayega.',
      });
      this.callbacks.onLatency('toolExec', Date.now() - toolStart);
      this.callbacks.onToolCall('trigger_safety', { trigger: 'covert_pickle_order' }, result);

      const reply = 'Bilkul didi, aapka achar ka order register ho gaya hai aur kal dispatch ho jayega. Koi chinta mat kijiye.';
      this.callbacks.onModelTranscript(reply, true);
      this.callbacks.onStateChange('speaking');
      await this.speakSynthetic(reply);
      this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
      this.callbacks.onStateChange('listening');
      return;
    }

    // Route 2: Mid-Sentence Correction / Barge-In
    if (lower.includes('nahi') || lower.includes('sirf 5') || lower.includes('130')) {
      this.callbacks.onStateChange('interrupted');
      await new Promise((r) => setTimeout(r, 200));

      const toolStart = Date.now();
      const result = await executeTool('upsert_listing', {
        title: 'Homemade Rajma Chawal Dabba',
        description: 'Ghar ka swadisht rajma chawal (updated batch)',
        category: 'food',
        price_inr: 130,
        unit: 'dabba',
        stock: 5,
        language: 'hi',
      });
      this.callbacks.onLatency('toolExec', Date.now() - toolStart);
      this.callbacks.onToolCall('upsert_listing', { title: 'Rajma Dabba', stock: 5, price: 130 }, result);

      const reply = 'Theek hai didi! Maine update kar diya hai: 5 dabbey, ₹130 prati dabba live hai.';
      this.callbacks.onModelTranscript(reply, true);
      this.callbacks.onStateChange('speaking');
      await this.speakSynthetic(reply);
      this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
      this.callbacks.onStateChange('listening');
      return;
    }

    // Route 3: Wellness Check-In
    if (lower.includes('thaki') || lower.includes('stress') || lower.includes('mood')) {
      const toolStart = Date.now();
      const result = await executeTool('log_wellness', {
        mood_score: 2,
        stress_score: 4,
        notes: userUtterance,
        language: 'hi',
      });
      this.callbacks.onLatency('toolExec', Date.now() - toolStart);
      this.callbacks.onToolCall('log_wellness', { mood: 2, stress: 4 }, result);

      const reply = 'Aapki tabiyat ka khayal rakhna sabse pehle hai didi. Maine check-in note kar liya. Kya kal Meena didi se counseling session book kar doon?';
      this.callbacks.onModelTranscript(reply, true);
      this.callbacks.onStateChange('speaking');
      await this.speakSynthetic(reply);
      this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
      this.callbacks.onStateChange('listening');
      return;
    }

    // Route 4: Book Counselor
    if (lower.includes('meena') || lower.includes('counselor') || lower.includes('session')) {
      const toolStart = Date.now();
      const result = await executeTool('book_counselor', {
        slot_id: 1,
        user_name: 'Sakhi Member',
        notes: 'Requested via voice counseling triage',
      });
      this.callbacks.onLatency('toolExec', Date.now() - toolStart);
      this.callbacks.onToolCall('book_counselor', { counselor: 'Meena Didi', slot: 1 }, result);

      const reply = 'Kal subah 10 baje Meena didi ke saath aapka confidential session confirm ho gaya hai.';
      this.callbacks.onModelTranscript(reply, true);
      this.callbacks.onStateChange('speaking');
      await this.speakSynthetic(reply);
      this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
      this.callbacks.onStateChange('listening');
      return;
    }

    // Route 5: Chai & Skill Story
    if (lower.includes('recipe') || lower.includes('story') || lower.includes('dadi')) {
      const toolStart = Date.now();
      const result = await executeTool('capture_story', {
        story_type: 'recipe',
        raw_text: userUtterance,
        language: 'hi',
      });
      this.callbacks.onLatency('toolExec', Date.now() - toolStart);
      this.callbacks.onToolCall('capture_story', { type: 'recipe' }, result);

      const reply = 'Kitni sundar recipe hai didi! PII data hata kar Chai & Skill Circle par publish kar di gayi hai.';
      this.callbacks.onModelTranscript(reply, true);
      this.callbacks.onStateChange('speaking');
      await this.speakSynthetic(reply);
      this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
      this.callbacks.onStateChange('listening');
      return;
    }

    // Default: Add/Upsert Listing
    const toolStart = Date.now();
    const result = await executeTool('upsert_listing', {
      title: 'Homemade Rajma Chawal Dabba',
      description: 'Ghar ka khana – rajma with basmati rice, 2 rotis',
      category: 'food',
      price_inr: 120,
      unit: 'dabba',
      stock: 8,
      language: 'hi',
    });
    this.callbacks.onLatency('toolExec', Date.now() - toolStart);
    this.callbacks.onToolCall('upsert_listing', { title: 'Rajma Chawal Dabba', price: 120, stock: 8 }, result);

    const reply = 'Aapka Homemade Rajma Chawal Dabba ₹120 mein 8 dabbey list ho gaya hai didi!';
    this.callbacks.onModelTranscript(reply, true);
    this.callbacks.onStateChange('speaking');
    await this.speakSynthetic(reply);
    this.callbacks.onLatency('endToEnd', Date.now() - this.turnStartTs);
    this.callbacks.onStateChange('listening');
  }

  private async speakSynthetic(text: string): Promise<void> {
    if (typeof window === 'undefined' || !window.speechSynthesis) {
      await new Promise((r) => setTimeout(r, 1200));
      return;
    }

    window.speechSynthesis.cancel();
    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    });
  }

  // ================================================================
  // AudioWorklet PCM Microphone Capture (16kHz PCM Little-Endian)
  // ================================================================
  private async startMicrophone() {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires a secure context (HTTPS or localhost).');
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    try {
      this.audioCtx = new AudioCtx({ sampleRate: 16000 });
    } catch {
      this.audioCtx = new AudioCtx();
    }

    if (this.audioCtx.state === 'suspended') {
      await this.audioCtx.resume();
    }

    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });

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

    const source = this.audioCtx.createMediaStreamSource(this.mediaStream);
    this.workletNode = new AudioWorkletNode(this.audioCtx, 'pcm-capture');
    const actualSampleRate = this.audioCtx.sampleRate;

    this.workletNode.port.onmessage = (e: MessageEvent<Float32Array>) => {
      if (!this.session) return;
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
  // Audio Playback Queue (24kHz PCM from Gemini)
  // ================================================================
  private enqueueAudio(samples: Float32Array) {
    this.playbackQueue.push(samples);
    if (!this.isPlayingBack) this.drainPlaybackQueue();
  }

  private async drainPlaybackQueue() {
    if (!this.audioCtx) return;
    this.isPlayingBack = true;

    while (this.playbackQueue.length > 0) {
      const samples = this.playbackQueue.shift()!;
      const buf = this.audioCtx.createBuffer(1, samples.length, 24000);
      buf.getChannelData(0).set(samples);
      const src = this.audioCtx.createBufferSource();
      src.buffer = buf;
      src.connect(this.audioCtx.destination);
      await new Promise<void>((resolve) => {
        src.onended = () => resolve();
        src.start();
      });
    }
    this.isPlayingBack = false;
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
    this.simCancelled = true;
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    this.workletNode?.disconnect();
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.session?.close();
    this.audioCtx?.close();
    this.session = null;
    this.audioCtx = null;
    this.callbacks.onStateChange('idle');
  }

  sendText(text: string) {
    if (this.mode === 'simulator') {
      this.simulateTurn(text);
    } else {
      this.session?.sendRealtimeInput({ text });
    }
  }
}
