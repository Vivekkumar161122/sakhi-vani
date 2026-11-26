'use client';
/**
 * SakhiVani – Gemini Live API Session Manager
 *
 * Handles:
 *  - Ephemeral token fetch
 *  - WebSocket connection via @google/genai
 *  - AudioWorklet capture (16kHz PCM) + playback (24kHz PCM)
 *  - Barge-in: immediate buffer flush on interrupted signal
 *  - Async function call dispatch to tool executor
 *  - Transcript and latency telemetry callbacks
 */

import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { executeTool } from './tools';
import { SYSTEM_INSTRUCTION, TOOL_DECLARATIONS } from './systemPrompt';

const MODEL = 'gemini-3.8-live';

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
  private sessionStartTs = 0;
  private turnStartTs = 0;
  private callbacks: SessionCallbacks;

  constructor(callbacks: SessionCallbacks) {
    this.callbacks = callbacks;
  }

  async start() {
    this.callbacks.onStateChange('thinking');

    // 1. Fetch ephemeral token from our server
    const tokenRes = await fetch('/api/token', { method: 'POST' });
    if (!tokenRes.ok) throw new Error('Failed to get ephemeral token');
    const { token } = await tokenRes.json();

    // 2. Connect using ephemeral token (browser-direct, no audio proxy needed)
    this.ai = new GoogleGenAI({ apiKey: token, apiVersion: 'v1alpha' });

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
          this.sessionStartTs = Date.now();
        },
        onmessage: (msg) => this.handleMessage(msg),
        onerror: (e) => this.callbacks.onError(e.message),
        onclose: () => this.callbacks.onStateChange('idle'),
      },
    });

    // 3. Start microphone capture
    await this.startMicrophone();
  }

  // ----------------------------------------------------------------
  // Message handler
  // ----------------------------------------------------------------
  private async handleMessage(msg: LiveServerMessage) {
    const content = msg as unknown as { serverContent?: Record<string, unknown>; toolCall?: Record<string, unknown> };

    // Transcription
    const sc = content.serverContent as Record<string, unknown> | undefined;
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
      const modelTurn = sc.modelTurn as { parts?: Array<{ inlineData?: { data: string; mimeType: string } }> } | undefined;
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

      // Interruption — flush queue
      if (sc.interrupted) {
        this.callbacks.onStateChange('interrupted');
        this.playbackQueue = [];
        this.isPlayingBack = false;
        setTimeout(() => this.callbacks.onStateChange('listening'), 300);
      }

      if (sc.turnComplete) {
        const endToEndMs = Date.now() - this.turnStartTs;
        this.callbacks.onLatency('endToEnd', endToEndMs);
        this.callbacks.onStateChange('listening');
      }
    }

    // Function / tool calls
    const toolCall = content.toolCall as {
      functionCalls?: Array<{ id: string; name: string; args: Record<string, unknown> }>;
    } | undefined;

    if (toolCall?.functionCalls) {
      for (const fc of toolCall.functionCalls) {
        const toolStart = Date.now();
        try {
          const result = await executeTool(fc.name, fc.args ?? {});
          const toolMs = Date.now() - toolStart;
          this.callbacks.onLatency('toolExec', toolMs);
          this.callbacks.onToolCall(fc.name, fc.args ?? {}, result);

          // Send tool response back to Gemini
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

  // ----------------------------------------------------------------
  // Microphone capture → 16kHz PCM → Gemini
  // ----------------------------------------------------------------
  private async startMicrophone() {
    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access requires a modern browser over HTTPS or localhost.');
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

    // Inline AudioWorklet processor as a Blob URL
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
        actualSampleRate === 16000
          ? e.data
          : this.resampleLinear(e.data, actualSampleRate, 16000);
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

  // ----------------------------------------------------------------
  // Playback queue (24kHz PCM from Gemini)
  // ----------------------------------------------------------------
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

  // ----------------------------------------------------------------
  // Helpers
  // ----------------------------------------------------------------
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

  // ----------------------------------------------------------------
  // Public controls
  // ----------------------------------------------------------------
  stop() {
    this.workletNode?.disconnect();
    this.mediaStream?.getTracks().forEach((t) => t.stop());
    this.session?.close();
    this.audioCtx?.close();
    this.session = null;
    this.audioCtx = null;
    this.callbacks.onStateChange('idle');
  }

  sendText(text: string) {
    this.session?.sendRealtimeInput({ text });
  }
}
