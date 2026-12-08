import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supabase = () => getSupabaseAdmin();

const schema = z.object({
  code: z
    .string()
    .trim()
    .min(2, "Kode promo minimal 2 karakter.")
    .max(40)
    .transform((value) => value.toUpperCase()),

  discount_type: z.enum(["percent", "fixed"]),

  discount_value: z.coerce.number().int().min(1),

  min_purchase: z.coerce.number().int().min(0).default(0),

  max_discount: z.coerce.number().int().positive().nullable().optional(),

  usage_limit: z.coerce.number().int().positive().nullable().optional(),

  starts_at: z.string().nullable().optional(),

  ends_at: z.string().nullable().optional(),

  is_active: z.boolean().default(true),
  product_slugs: z.array(z.string().trim().min(1).max(80)).default([]),
});

function errorResponse(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

// GET: Mengambil semua kode promo
export async function GET() {
  try {
    if (!(await isQolbiAjraAuthorized())) {
      return errorResponse("Tidak memiliki akses.", 403);
    }

    const { data, error } = await supabase()
      .schema("rss").from("promo_codes")
      .select("*")
      .order("code", { ascending: true });

    if (error) {
      console.error("PROMO GET ERROR:", error);
      return errorResponse(error.message, 500);
    }

    return NextResponse.json(
      { data: data || [] },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("PROMO GET ERROR:", error);
    return errorResponse("Gagal mengambil data promo.", 500);
  }
}

// POST: Membuat kode promo
export async function POST(request: NextRequest) {
  try {
    if (!(await isQolbiAjraAuthorized())) {
      return errorResponse("Tidak memiliki akses.", 403);
    }

    const body = await request.json();
    const parsed = schema.safeParse(body);

    if (!parsed.success) {
      return errorResponse(
        parsed.error.issues[0]?.message || "Data promo tidak valid.",
      );
    }

    const promo = parsed.data;

    if (promo.discount_type === "percent" && promo.discount_value > 100) {
      return errorResponse("Diskon persentase maksimal 100%.");
    }

    if (
      promo.starts_at &&
      promo.ends_at &&
      new Date(promo.ends_at) <= new Date(promo.starts_at)
    ) {
      return errorResponse("Tanggal berakhir harus setelah tanggal mulai.");
    }

    const { data, error } = await supabase()
      .schema("rss").from("promo_codes")
      .insert({
        ...promo,
        usage_count: 0,
      })
      .select("*")
      .single();

    if (error) {
      console.error("PROMO INSERT ERROR:", error);

      if (error.code === "23505") {
        return errorResponse("Kode promo sudah digunakan.", 409);
      }

      return errorResponse(error.message, 400);
    }

    return NextResponse.json({
      success: true,
      message: "Kode promo berhasil dibuat.",
      data,
    });
  } catch (error) {
    console.error("PROMO POST ERROR:", error);
    return errorResponse("Gagal membuat kode promo.", 500);
  }
}

// PATCH: Edit promo atau aktif/nonaktifkan
export async function PATCH(request: NextRequest) {
  try {
    if (!(await isQolbiAjraAuthorized())) {
      return errorResponse("Tidak memiliki akses.", 403);
    }

    const body = await request.json();

    const id = z.string().uuid().safeParse(body.id);

    if (!id.success) {
      return errorResponse("ID promo tidak valid.");
    }

    const { id: ignoredId, ...payload } = body;

    // Validasi perubahan status saja
    if (
      Object.keys(payload).length === 1 &&
      typeof payload.is_active === "boolean"
    ) {
      const { data, error } = await supabase()
        .schema("rss").from("promo_codes")
        .update({
          is_active: payload.is_active,
        })
        .eq("id", id.data)
        .select("*")
        .single();

      if (error) {
        console.error("PROMO STATUS ERROR:", error);
        return errorResponse(error.message, 400);
      }

      return NextResponse.json({
        success: true,
        data,
      });
    }

    // Validasi perubahan seluruh data promo
    const parsed = schema.partial().safeParse(payload);

    if (!parsed.success || !Object.keys(parsed.data || {}).length) {
      return errorResponse(
        parsed.success
          ? "Tidak ada data yang diubah."
          : parsed.error.issues[0]?.message || "Data promo tidak valid.",
      );
    }

    if (
      parsed.data.discount_type === "percent" &&
      parsed.data.discount_value !== undefined &&
      parsed.data.discount_value > 100
    ) {
      return errorResponse("Diskon persentase maksimal 100%.");
    }

    const { data, error } = await supabase()
      .schema("rss").from("promo_codes")
      .update(parsed.data)
      .eq("id", id.data)
      .select("*")
      .single();

    if (error) {
      console.error("PROMO UPDATE ERROR:", error);

      if (error.code === "23505") {
        return errorResponse("Kode promo sudah digunakan.", 409);
      }

      return errorResponse(error.message, 400);
    }

    return NextResponse.json({
      success: true,
      message: "Kode promo berhasil diperbarui.",
      data,
    });
  } catch (error) {
    console.error("PROMO PATCH ERROR:", error);
    return errorResponse("Gagal memperbarui promo.", 500);
  }
}

// DELETE: Menghapus kode promo
export async function DELETE(request: NextRequest) {
  try {
    if (!(await isQolbiAjraAuthorized())) {
      return errorResponse("Tidak memiliki akses.", 403);
    }

    const id = z
      .string()
      .uuid()
      .safeParse(request.nextUrl.searchParams.get("id"));

    if (!id.success) {
      return errorResponse("ID promo tidak valid.");
    }

    const { error } = await supabase()
      .schema("rss").from("promo_codes")
      .delete()
      .eq("id", id.data);

    if (error) {
      console.error("PROMO DELETE ERROR:", error);
      return errorResponse(error.message, 400);
    }

    return NextResponse.json({
      success: true,
      message: "Kode promo berhasil dihapus.",
    });
  } catch (error) {
    console.error("PROMO DELETE ERROR:", error);
    return errorResponse("Gagal menghapus kode promo.", 500);
  }
}
