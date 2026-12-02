import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "AJRASTORE",
    integrations: {
      supabase: Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL),
      buatqris: Boolean(
        process.env.BUATQRIS_ACCOUNT_ID &&
        process.env.BUATQRIS_SECRET_TOKEN &&
        process.env.BUATQRIS_SIGNING_SECRET,
      ),
      supplier: Boolean(process.env.SUPPLIER_API_KEY),
      whatsapp: Boolean(process.env.WHATSAPP_API_TOKEN),
    },
  });
}
