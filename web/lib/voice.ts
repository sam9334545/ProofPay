import { parseLocal, type Interpretation } from "@/lib/voice-parse";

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

export function stopSpeaking() {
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

/** Speaks with OpenAI's voice when available, otherwise the browser's own voice. Never throws. */
export async function say(text: string): Promise<void> {
  stopSpeaking();
  if (cloudVoice) {
    try {
      const r = await fetch("/api/voice/speak", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (r.ok) {
        const url = URL.createObjectURL(await r.blob());
        const audio = new Audio(url);
        current = audio;
        await new Promise<void>((resolve) => {
          audio.onended = () => resolve();
          audio.onerror = () => resolve();
          audio.play().catch(() => resolve());
        });
        URL.revokeObjectURL(url);
        return;
      }
      if (r.status === 503 || r.status === 401) cloudVoice = false;
    } catch {
      /* fall through to the browser voice */
    }
  }
  await browserSpeak(text);
}
