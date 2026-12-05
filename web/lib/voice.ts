import { parseLocal, type Interpretation } from "@/lib/voice-parse";
import { SpeechChunker } from "@/lib/voice-stream";

type Context = { agents: { name: string; left: number; category: string }[]; pending: unknown };

/** Ask the server (OpenAI) what was meant; fall back to the built-in reader if it is unavailable. */
export async function interpret(text: string, context: Context): Promise<Interpretation> {
  try {
    const r = await fetch("/api/voice/interpret", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, context }),
    });
    if (r.ok) return (await r.json()) as Interpretation;
  } catch {
    /* offline or blocked: use the local reader below */
  }
  return parseLocal(text);
}

export const micSupported = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== "undefined";

const TARGET_RATE = 16_000;
const MAX_SECONDS = 25;

/** Shrinks audio to 16 kHz by averaging, which is plenty for speech. */
function downsample(input: Float32Array, from: number): Float32Array {
  if (from <= TARGET_RATE) return input;
  const ratio = from / TARGET_RATE;
  const out = new Float32Array(Math.floor(input.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

function encodeWav(samples: Float32Array): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const text = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + samples.length * 2, true);
  text(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, TARGET_RATE, true);
  v.setUint32(28, TARGET_RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((x, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x)) * 0x7fff, true));
  return new Blob([buf], { type: "audio/wav" });
}

/** Records the microphone as 16 kHz mono WAV (the format every speech service accepts). Stops itself after 25 seconds. */
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const chunks: Float32Array[] = [];
  node.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
  const mute = ctx.createGain();
  mute.gain.value = 0; // keep the graph running without playing the mic back
  source.connect(node);
  node.connect(mute);
  mute.connect(ctx.destination);

  let finished: Promise<Blob> | null = null;
  const finish = () => {
    finished ??= (async () => {
      window.clearTimeout(timer);
      node.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
      const rate = ctx.sampleRate;
      await ctx.close().catch(() => {});
      const length = chunks.reduce((n, c) => n + c.length, 0);
      const all = new Float32Array(length);
      let at = 0;
      for (const c of chunks) {
        all.set(c, at);
        at += c.length;
      }
      return encodeWav(downsample(all, rate));
    })();
    return finished;
  };
  const timer = window.setTimeout(() => void finish(), MAX_SECONDS * 1000);
  return { stop: finish };
}

export async function transcribe(audio: Blob): Promise<string> {
  const form = new FormData();
  form.append("audio", audio, "speech.wav");
  const r = await fetch("/api/voice/transcribe", { method: "POST", body: form });
  if (r.status === 503) throw new Error("Voice needs the OpenAI key. You can type instead.");
  if (!r.ok) throw new Error("I could not hear that. Try again, or type it.");
  const { text } = (await r.json()) as { text: string };
  return text.trim();
}

let current: HTMLAudioElement | null = null;
let cloudVoice = true;
/** Bumped on every stop so audio that is still being fetched never plays after the user skipped it. */
let epoch = 0;

export function stopSpeaking() {
  epoch++;
  current?.pause();
  current = null;
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
}

function browserSpeak(text: string) {
  return new Promise<void>((resolve) => {
    if (typeof speechSynthesis === "undefined") return resolve();
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.02;
    // Some browsers never report the end of speech, so never wait longer than the sentence should take.
    const cap = window.setTimeout(resolve, Math.min(15_000, 1500 + text.length * 80));
    const finish = () => {
      window.clearTimeout(cap);
      resolve();
    };
    u.onend = finish;
    u.onerror = finish;
    speechSynthesis.speak(u);
  });
}

// Short phrases the Guardian says again and again are kept, so they play with no wait the second time.
const phraseCache = new Map<string, string>();

/** Fetches the audio for one phrase. null means "use the browser voice instead". */
async function fetchAudio(text: string): Promise<string | null> {
  if (!cloudVoice) return null;
  const hit = phraseCache.get(text);
  if (hit) return hit;
  try {
    const r = await fetch("/api/voice/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) });
    if (r.ok) {
      const url = URL.createObjectURL(await r.blob());
      if (text.length <= 60 && phraseCache.size < 30) phraseCache.set(text, url);
      return url;
    }
    if (r.status === 503 || r.status === 401) cloudVoice = false;
  } catch {
    /* fall back to the browser voice */
  }
  return null;
}

function playUrl(url: string, mine: number): Promise<void> {
  return new Promise<void>((resolve) => {
    if (mine !== epoch) return resolve();
    const audio = new Audio(url);
    current = audio;
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    audio.play().catch(() => resolve());
  });
}

export type Speaker = { push: (text: string) => void; finish: () => Promise<void>; started: () => boolean };

/**
 * Speaks text that is still arriving. Each phrase is turned into audio the moment it is complete, all in parallel,
 * and played in order, so the first words start while the rest is still being written and recorded.
 */
export function createSpeaker(): Speaker {
  stopSpeaking();
  const mine = epoch;
  const chunker = new SpeechChunker();
  const queue: Promise<{ text: string; url: string | null }>[] = [];
  let draining: Promise<void> | null = null;
  let begun = false;

  const enqueue = (phrases: string[]) => {
    for (const text of phrases) queue.push(fetchAudio(text).then((url) => ({ text, url })));
    if (!draining && queue.length) draining = drain();
  };
  const drain = async () => {
    while (queue.length && mine === epoch) {
      const item = await queue.shift()!;
      if (mine !== epoch) break;
      begun = true;
      if (item.url) await playUrl(item.url, mine);
      else await browserSpeak(item.text);
    }
    draining = null;
    // Anything queued while the last phrase was playing still gets its turn.
    if (queue.length && mine === epoch) draining = drain();
  };

  return {
    push: (text) => enqueue(chunker.push(text)),
    finish: async () => {
      enqueue(chunker.flush());
      while (draining) await draining;
    },
    started: () => begun,
  };
}

/** Speaks a finished sentence. The first phrase starts as soon as it is ready; the rest follow without gaps. Never throws. */
export async function say(text: string): Promise<void> {
  const sp = createSpeaker();
  sp.push(text + " ");
  await sp.finish();
}

type Handlers = { onIntent?: (intent: string) => void; onReply?: (delta: string) => void };

/**
 * Like interpret(), but the reply is handed over word by word as it is written, so it can be spoken at once.
 * Falls back to the normal request (no live words) if streaming is unavailable.
 */
export async function interpretStream(text: string, context: Context, h: Handlers): Promise<Interpretation> {
  try {
    const r = await fetch("/api/voice/stream", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, context }) });
    if (r.ok && r.body) {
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let result: Interpretation | null = null;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i: number;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const line = buf.slice(0, i).trim();
          buf = buf.slice(i + 2);
          if (!line.startsWith("data:")) continue;
          try {
            const ev = JSON.parse(line.slice(5)) as { t: string; v?: unknown };
            if (ev.t === "intent") h.onIntent?.(String(ev.v));
            else if (ev.t === "reply") h.onReply?.(String(ev.v));
            else if (ev.t === "done") result = ev.v as Interpretation;
          } catch {
            /* ignore a damaged line */
          }
        }
      }
      if (result) return result;
    }
  } catch {
    /* fall through to the plain request */
  }
  return interpret(text, context);
}
