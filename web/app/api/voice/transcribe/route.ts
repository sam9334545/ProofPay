import { NextResponse, type NextRequest } from "next/server";
import { gnani, gnaniCall, guard, models, openaiHeaders, upstreamError } from "@/lib/voice-server";

const MAX_BYTES = 1_500_000; // roughly 40 seconds of 16 kHz speech

async function viaGnani(audio: Blob): Promise<string | null> {
  try {
    const res = await gnaniCall(() => {
      const form = new FormData();
      form.append("audio_file", audio, "speech.wav");
      form.append("model", gnani.sttModel);
      form.append("language_code", gnani.sttLanguages);
      form.append("format", "transcribe"); // spoken numbers become digits: "five thousand" -> 5,000
      return fetch(gnani.stt, { method: "POST", headers: gnani.headers(), body: form });
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { success?: boolean; transcript?: string };
    return data.success === false ? null : (data.transcript ?? "");
  } catch {
    return null;
  }
}

async function viaOpenAI(audio: Blob): Promise<string | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const form = new FormData();
    form.append("file", audio, "speech.wav");
    form.append("model", models.stt);
    form.append("language", "en");
    form.append("prompt", "Short commands about creating agents, budgets in rupees (DemoINR), helper agents, categories like data processing.");
    const r = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: openaiHeaders(), body: form });
    if (!r.ok) return null;
    return ((await r.json()) as { text?: string }).text ?? "";
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const g = await guard(req);
  if (g instanceof NextResponse) return g;
  try {
    const audio = (await req.formData()).get("audio");
    if (!(audio instanceof Blob) || audio.size < 400 || audio.size > MAX_BYTES) {
      return NextResponse.json({ error: "Audio missing or too long." }, { status: 400 });
    }
    const text = (gnani.has() ? await viaGnani(audio) : null) ?? (await viaOpenAI(audio));
    if (text === null) return upstreamError();
    return NextResponse.json({ text: text.slice(0, 500) });
  } catch {
    return upstreamError();
  }
}
