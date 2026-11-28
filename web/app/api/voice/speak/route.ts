import { NextResponse, type NextRequest } from "next/server";
import { gnani, gnaniCall, guard, models, openaiHeaders, upstreamError } from "@/lib/voice-server";

const audioResponse = (body: BodyInit) =>
  new NextResponse(body, { headers: { "content-type": "audio/mpeg", "cache-control": "no-store" } });

async function viaGnani(text: string): Promise<ArrayBuffer | null> {
  try {
    const res = await gnaniCall(() =>
      fetch(gnani.tts, {
        method: "POST",
        headers: { ...gnani.headers(), "content-type": "application/json" },
        body: JSON.stringify({
          text,
          voice: gnani.ttsVoice,
          model: gnani.ttsModel,
          language: "en-IN",
          audio_config: { sample_rate: 24000, num_channels: 1, sample_width: 2, encoding: "linear_pcm", container: "mp3" },
        }),
      })
    );
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

async function viaOpenAI(text: string): Promise<ArrayBuffer | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  try {
    const r = await fetch("https://api.openai.com/v1/audio/speech", {
      method: "POST",
      headers: { ...openaiHeaders(), "content-type": "application/json" },
      body: JSON.stringify({
        model: models.tts,
        voice: "coral",
        input: text,
        instructions: "Warm, calm and brief, like a helpful assistant.",
        response_format: "mp3",
      }),
    });
    return r.ok ? await r.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const g = await guard(req);
  if (g instanceof NextResponse) return g;
  try {
    const { text } = (await req.json()) as { text?: string };
    const clean = (text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
    if (!clean) return NextResponse.json({ error: "Nothing to say." }, { status: 400 });
    const audio = (gnani.has() ? await viaGnani(clean) : null) ?? (await viaOpenAI(clean));
    return audio ? audioResponse(audio) : upstreamError();
  } catch {
    return upstreamError();
  }
}
