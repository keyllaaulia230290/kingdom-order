import { NextResponse } from "next/server";
import { getBuatQrisConfig } from "@/lib/buatqris-config";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const amount = Number(body.amount);

    if (!amount || amount <= 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Amount tidak valid",
        },
        { status: 400 },
      );
    }

    const { accountId, secretToken, baseUrl } = getBuatQrisConfig();

    if (!accountId || !secretToken) {
      return NextResponse.json(
        {
          success: false,
          error: "Konfigurasi payment gateway belum lengkap",
        },
        { status: 500 },
      );
    }

    const response = await fetch(
      baseUrl,
      {
        method: "POST",
        headers: {
          "Content-Type":
            "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          action: "api_create_qris",
          account_id: accountId,
          secret_token: secretToken,
          amount: String(amount),
          description:
            body.description || "AJRASTORE Bot Service",
          qris_method: "qris_two",
        }),
      },
    );

    const result = await response.json();

    console.log("BuatQris create:", result);

    if (!response.ok || !result.success) {
      return NextResponse.json(
        {
          success: false,
          error:
            result.message ||
            result.error ||
            "Gagal membuat QRIS",
        },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      data: result.data,
    });
  } catch (error) {
    console.error("CREATE QRIS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Terjadi kesalahan server",
      },
      { status: 500 },
    );
  }
}
