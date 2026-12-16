import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "AJRAGAMING",
    integrations: {
      supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      kipay: Boolean(process.env.KIPAY_API_KEY && process.env.KIPAY_WEBHOOK_SECRET),
      supplier: Boolean(process.env.SUPPLIER_API_KEY),
      whatsapp: Boolean(process.env.WHATSAPP_API_TOKEN),
    },
  });
}
