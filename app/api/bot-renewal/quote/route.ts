import { NextResponse } from "next/server";
import { z } from "zod";
import { quoteBotRenewal } from "@/lib/bot-renewal";

export const dynamic = "force-dynamic";

const inputSchema = z.object({
  packageId: z.string().uuid(),
  botIds: z.array(z.string().uuid()).min(1).max(20),
  promoCode: z.string().trim().max(40).optional().default(""),
});

export async function POST(request: Request) {
  try {
    const parsed = inputSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: "Pilihan bot atau paket tidak valid." }, { status: 400 });
    const quote = await quoteBotRenewal(parsed.data.packageId, parsed.data.botIds, parsed.data.promoCode);
    return NextResponse.json(quote, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Gagal menghitung total perpanjangan." }, { status: 400 });
  }
}
