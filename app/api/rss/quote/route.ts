import { NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { getMemberContext, parseGameTarget, publicRssError, quoteRssOrder } from "@/lib/rss-ordering";

export const dynamic = "force-dynamic";
const schema = z.object({ serviceCode: z.enum(["fast", "slow"]), productCode: z.string().trim().min(1).max(80), target: z.string().trim().min(12).max(240), promo: z.string().trim().max(40).optional().default("") });

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Data pesanan belum lengkap." }, { status: 400 });
    const target = parseGameTarget(parsed.data.target);
    if (!target) return NextResponse.json({ error: "Format Game Information tidak valid. Periksa Castle, Kingdom 1–1900, X, dan Y." }, { status: 400 });
    if (parsed.data.serviceCode === "fast" && target.player.length > 12) return NextResponse.json({ error: "Nama castle RSS FAST maksimal 12 karakter sesuai format game." }, { status: 400 });
    const { memberId, balance } = await getMemberContext();
    const quote = await quoteRssOrder(getSupabaseAdmin(), { serviceCode: parsed.data.serviceCode, productCode: parsed.data.productCode,
      kingdom: target.kingdom, promo: parsed.data.promo, memberId, memberBalance: balance });
    return NextResponse.json({ ...quote, target: { kingdom: target.kingdom }, isMember: Boolean(memberId) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("RSS quote error", error);
    return NextResponse.json({ error: publicRssError(error) }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
