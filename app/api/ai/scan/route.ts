import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_FILE_SIZE = 8 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_KINGDOM = 2011;

type ScanResult = {
  isGameLocation: boolean;
  player: string | null;
  guild: string | null;
  kingdom: number | null;
  x: number | null;
  y: number | null;
  confidence: number;
  message: string;
};

function parseJson(text: string): ScanResult {
  const cleaned = text.replace(/```(?:json)?/gi, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start < 0 || end <= start) {
    throw new Error("AI response is not valid JSON");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.OPENAI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { success: false, message: "OpenAI API belum dikonfigurasi." },
        { status: 503 },
      );
    }

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, message: "Screenshot belum diunggah." },
        { status: 400 },
      );
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { success: false, message: "Format harus JPG, PNG, atau WEBP." },
        { status: 400 },
      );
    }

    if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { success: false, message: "Ukuran gambar maksimal 8 MB." },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const base64 = bytes.toString("base64");

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-6-luna",
        reasoning_effort: "low",
        max_completion_tokens: 1200,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `
Baca screenshot Lords Mobile ini.

Pastikan screenshot merupakan Game Location / Castle Location.

Ekstrak:
- Player name tanpa tag guild.
- Guild tag tanpa kurung siku.
- Kingdom.
- X coordinate.
- Y coordinate.

Jangan menebak atau mengarang angka.

Balas JSON dengan format:
{
  "isGameLocation": true,
  "player": "PlayerName",
  "guild": "GUILD",
  "kingdom": 123,
  "x": 250,
  "y": 512,
  "confidence": 0.95,
  "message": "Screenshot berhasil dibaca."
}

Ketentuan:
- Jika bukan screenshot Game Location, isGameLocation false.
- Jika informasi tidak terbaca, gunakan null.
- Confidence antara 0 dan 1.
- Jangan mengarang informasi.
                  `,
              },
              {
                type: "image_url",
                image_url: {
                  url: `data:${file.type};base64,${base64}`,
                  detail: "high",
                },
              },
            ],
          },
        ],
      }),
      cache: "no-store",
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("OpenAI OCR error:", response.status, detail);

      return NextResponse.json(
        { success: false, message: "GPT-6 Luna gagal membaca gambar." },
        { status: 502 },
      );
    }

    const payload = await response.json();
    const text = payload.choices?.[0]?.message?.content;

    if (typeof text !== "string" || !text) {
      throw new Error("Empty OpenAI response");
    }

    const result = parseJson(text);

    if (result.isGameLocation !== true) {
      return NextResponse.json({
        success: false,
        valid: false,
        message: "Silakan unggah screenshot Game Location Lords Mobile.",
      });
    }

    const player =
      typeof result.player === "string"
        ? result.player
            .trim()
            .replace(
              /^\s*$begin:math:display$\[\^$end:math:display$]+\]\s*/,
              "",
            )
        : "";

    const guild =
      typeof result.guild === "string"
        ? result.guild
            .trim()
            .replace(/^$begin:math:display$\|$end:math:display$$/g, "")
        : "";

    const numericFieldsPresent =
      result.kingdom != null && result.x != null && result.y != null;

    const kingdom = Number(result.kingdom);
    const x = Number(result.x);
    const y = Number(result.y);

    const complete =
      numericFieldsPresent &&
      Boolean(player) &&
      Boolean(guild) &&
      Number.isInteger(kingdom) &&
      Number.isInteger(x) &&
      Number.isInteger(y);

    if (!complete) {
      return NextResponse.json({
        success: false,
        valid: false,
        message:
          "Data belum terbaca lengkap. Unggah screenshot yang lebih jelas.",
      });
    }

    if (kingdom < 1 || kingdom > MAX_KINGDOM || kingdom === 2000) {
      return NextResponse.json({
        success: false,
        valid: false,
        unsupportedKingdom: true,
        message: `KD ${kingdom} tidak tersedia. AJRAGAMING melayani KD 1–1959, 1960–1999, dan 2001–2011.`,
      });
    }

    if (x < 0 || x > 999 || y < 0 || y > 999) {
      return NextResponse.json({
        success: false,
        valid: false,
        message: "Koordinat tidak valid. Periksa screenshot.",
      });
    }

    return NextResponse.json({
      success: true,
      valid: true,
      player,
      guild,
      kingdom,
      x,
      y,
      confidence: Math.max(0, Math.min(1, Number(result.confidence) || 0)),
      message:
        result.message || "Screenshot berhasil dibaca. Periksa kembali data.",
    });
  } catch (error) {
    console.error("AI scan error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Gagal membaca screenshot. Silakan coba lagi.",
      },
      { status: 500 },
    );
  }
}
