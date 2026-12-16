import { NextResponse } from "next/server";
import { getKipayTransaction, isKipayTransactionId, mapKipayStatus } from "@/lib/kipay";
import { getBuatQrisConfig } from "@/lib/buatqris-config";

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const transactionId = String(
      body.transactionId ?? "",
    ).trim();

    if (!transactionId) {
      return NextResponse.json(
        {
          success: false,
          error: "Transaction ID wajib diisi",
        },
        { status: 400 },
      );
    }

    if (isKipayTransactionId(transactionId)) {
      try {
        const transaction = await getKipayTransaction(transactionId);
        const status = mapKipayStatus(transaction.status);
        return NextResponse.json({ success: true, data: { ...transaction, status: status === "paid" ? "success" : status } });
      } catch {
        // An older BuatQRIS invoice may use a similar-looking reference format.
      }
    }

    // Transitional fallback: allow QRIS invoices issued by BuatQRIS before migration to finish.
    const { accountId, secretToken, baseUrl } = getBuatQrisConfig();
    const response = await fetch(baseUrl, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ action: "api_check_status", account_id: accountId, secret_token: secretToken, transaction_id: transactionId }), cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok || !result.success) return NextResponse.json({ success: false, error: result.message || result.error || "Gagal mengecek pembayaran" }, { status: 502 });
    return NextResponse.json({ success: true, data: result.data });
  } catch (error) {
    console.error("CHECK QRIS ERROR:", error);

    return NextResponse.json(
      {
        success: false,
        error: "Terjadi kesalahan server",
      },
      { status: 500 },
    );
  }
}
