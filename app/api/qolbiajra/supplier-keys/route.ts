import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";
import {
  encryptSupplierKey,
  decryptSupplierKey,
} from "@/lib/supplier-key-crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRODUCTS = ["44444", "44442", "44440", "22222"];

export async function GET() {
  if (!(await isQolbiAjraAuthorized())) {
    return NextResponse.json(
      { error: "Tidak memiliki akses." },
      { status: 403 },
    );
  }

  try {
    const db = getSupabaseAdmin();

    const { data, error } = await db.schema("rss")
      .from("supplier_keys")
      .select(
        "id,product_code,max_uses,used_uses,is_active,created_at,updated_at",
      )
      .order("created_at", { ascending: false });

    if (error) throw error;

    const result = PRODUCTS.map((code) => {
      const key = data?.find((item) => item.product_code === code);
      const exhausted = Boolean(key && key.used_uses >= key.max_uses);

      return {
        product_code: code,
        max_uses: key?.max_uses ?? 20,
        used_uses: key?.used_uses ?? 0,
        is_active: key?.is_active ?? false,
        status: !key
          ? "BELUM ADA KEY"
          : exhausted
            ? "HABIS"
            : key.is_active
              ? "SIAP"
              : "NONAKTIF",
      };
    });

    return NextResponse.json(
      { data: result },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Supplier keys GET error:", error);

    return NextResponse.json(
      { error: "Gagal mengambil data supplier key." },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!(await isQolbiAjraAuthorized())) {
    return NextResponse.json(
      { error: "Tidak memiliki akses." },
      { status: 403 },
    );
  }

  try {
    const body = await request.json();

    const productCode = String(body.product_code || "");
    const plainKey = String(body.key || "").trim();

    if (!PRODUCTS.includes(productCode)) {
      return NextResponse.json(
        { error: "Kode produk tidak valid." },
        { status: 400 },
      );
    }

    if (!plainKey || plainKey.length > 500) {
      return NextResponse.json(
        { error: "Supplier key tidak valid." },
        { status: 400 },
      );
    }

    const db = getSupabaseAdmin();

    const { data: oldKey, error: readError } = await db.schema("rss")
      .from("supplier_keys")
      .select("id,key_ciphertext,max_uses,used_uses")
      .eq("product_code", productCode)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (readError) throw readError;

    const fingerprint = createHash("sha256").update(plainKey).digest("hex");

    let oldFingerprint: string | null = null;

    if (oldKey?.key_ciphertext) {
      try {
        const oldPlainKey = decryptSupplierKey(oldKey.key_ciphertext);

        const previousFingerprint = createHash("sha256")
          .update(oldPlainKey)
          .digest("hex");

        if (previousFingerprint === fingerprint) {
          return NextResponse.json(
            { error: "Key baru sama dengan key sebelumnya." },
            { status: 400 },
          );
        }

        oldFingerprint = previousFingerprint;
      } catch {
        console.warn(
          `Supplier key lama produk ${productCode} tidak dapat didekripsi. Melanjutkan rotasi dengan fingerprint UNAVAILABLE.`,
        );

        oldFingerprint = null;
      }
    }

    const ciphertext = encryptSupplierKey(plainKey);

    const { data: result, error: rotateError } = await db.schema("rss").rpc(
      "rotate_supplier_key",
      {
        p_product_code: productCode,
        p_key_ciphertext: ciphertext,
        p_old_fingerprint: oldFingerprint,
        p_expected_old_key_id: oldKey?.id ?? null,
      },
    );

    if (rotateError) throw rotateError;

    if (!result?.success) {
      throw new Error(
        `Rotasi supplier key gagal: ${result?.reason || "UNKNOWN"}`,
      );
    }

    return NextResponse.json({
      success: true,
      message: "Supplier key berhasil disimpan.",
      product_code: productCode,
      max_uses: 20,
    });
  } catch (error) {
    console.error("Supplier keys POST error:", error);

    return NextResponse.json(
      { error: "Gagal menyimpan supplier key." },
      { status: 500 },
    );
  }
}
