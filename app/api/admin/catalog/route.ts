import { verifyAdminSession } from "@/lib/admin-auth";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";
import { catalogProducts } from "@/lib/catalog";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Konfigurasi Supabase server belum lengkap.");
  return createClient(url, key, { auth: { persistSession: false } });
}

async function auth(request: Request) {
  return verifyAdminSession(request) || await isQolbiAjraAuthorized();
}

// Jika katalog Supabase masih kosong, masukkan produk bawaan yang selama ini
// ditampilkan dari lib/catalog.ts. Produk yang sudah ada tidak akan ditimpa.
async function ensureDefaultCatalog(client: ReturnType<typeof db>) {
  const { data: existing, error: readError } = await client
    .from("product_catalog")
    .select("id")
    .limit(1);
  if (readError) throw readError;
  if (existing?.length) return;

  const defaults = catalogProducts.map((product, index) => ({
    slug: product.slug,
    name: product.name,
    category: product.category,
    description: product.description,
    image_url: product.image,
    price_label: product.priceLabel,
    is_active: true,
    is_coming_soon: Boolean(product.comingSoon),
    sort_order: index + 1,
      checkout_type: product.checkoutType || null,
    is_popular: ["rss-otomatis-24-jam", "bot-bank-farm"].includes(product.slug),
  }));

  const { error } = await client.from("product_catalog").insert(defaults);
  if (error) throw error;
}

export async function GET(request: Request) {
  if (!await auth(request)) {
    return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
  }
  try {
    const client = db();
    await ensureDefaultCatalog(client);
    const { data, error } = await client
      .from("product_catalog")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (error) {
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : "Gagal memuat produk.",
    }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!await auth(request)) return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
  try {
    const body = await request.json();
    const payload = {
      slug: String(body.slug || "").trim(),
      name: String(body.name || "").trim(),
      category: String(body.category || "").trim(),
      description: String(body.description || ""),
      image_url: String(body.image_url || ""),
      price_label: String(body.price_label || ""),
      is_active: Boolean(body.is_active),
      is_coming_soon: Boolean(body.is_coming_soon),
      sort_order: Number(body.sort_order || 0),
      checkout_type: body.checkout_type || null,
      is_popular: Boolean(body.is_popular),
      target_url: body.target_url ? String(body.target_url) : null,
    };
    if (!payload.slug || !payload.name || !payload.category) throw new Error("Slug, nama, dan kategori wajib diisi.");
    const { data, error } = await db().from("product_catalog").insert(payload).select().single();
    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal menyimpan produk." }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  if (!await auth(request)) return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
  try {
    const body = await request.json();
    const id = String(body.id || "");
    const fields = ["slug", "name", "category", "description", "image_url", "price_label", "is_active", "is_coming_soon", "sort_order", "checkout_type", "is_popular", "target_url"];
    const patch: Record<string, unknown> = {};
    for (const field of fields) if (field in body) patch[field] = body[field];
    if (!id) throw new Error("ID produk tidak ditemukan.");
    const { data, error } = await db().from("product_catalog").update(patch).eq("id", id).select().single();
    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal memperbarui produk." }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  if (!await auth(request)) return NextResponse.json({ success: false, error: "Akses admin ditolak." }, { status: 401 });
  try {
    const body = await request.json();
    const id = String(body.id || "");
    if (!id) throw new Error("ID produk wajib diisi.");
    const { error } = await db().from("product_catalog").delete().eq("id", id);
    if (error) throw error;
    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : "Gagal menghapus produk." }, { status: 400 });
  }
}
