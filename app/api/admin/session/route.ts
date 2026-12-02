import { NextResponse } from "next/server";
import { createAdminSession, verifyAdminSession, ADMIN_SESSION_COOKIE, ADMIN_SESSION_MAX_AGE } from "@/lib/admin-auth";
import { getSupabaseServer } from "@/lib/supabase-server";
export async function GET(request: Request) {
  if (verifyAdminSession(request)) return NextResponse.json({ success: true, authenticated: true });
  const allowed = (process.env.AJRA_ADMIN_EMAILS || 'ajra12684@gmail.com').split(',').map((v) => v.trim().toLowerCase()).filter(Boolean);
  if (allowed.length && process.env.AJRA_ADMIN_API_TOKEN) {
    try {
      const auth = await getSupabaseServer();
      const { data: { user } } = await auth.auth.getUser();
      if (user?.email && allowed.includes(user.email.toLowerCase())) {
        const response = NextResponse.json({ success: true, authenticated: true, via: 'email' });
        response.cookies.set(ADMIN_SESSION_COOKIE, createAdminSession(), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: ADMIN_SESSION_MAX_AGE });
        return response;
      }
    } catch { /* continue as unauthenticated */ }
  }
  return NextResponse.json({ success: true, authenticated: false });
}
export async function POST(request: Request) {
  try { const body = await request.json(); const expected = process.env.AJRA_ADMIN_API_TOKEN;
    if (!expected || typeof body.password !== "string" || body.password !== expected) return NextResponse.json({ success:false, error:"Password admin tidak sesuai." }, { status:401 });
    const response = NextResponse.json({ success:true });
    response.cookies.set(ADMIN_SESSION_COOKIE, createAdminSession(), { httpOnly:true, secure:process.env.NODE_ENV === "production", sameSite:"strict", path:"/", maxAge:ADMIN_SESSION_MAX_AGE });
    return response;
  } catch { return NextResponse.json({ success:false, error:"Permintaan login tidak valid." }, { status:400 }); }
}
export async function DELETE() { const response=NextResponse.json({success:true}); response.cookies.set(ADMIN_SESSION_COOKIE,"",{httpOnly:true,secure:process.env.NODE_ENV === "production",sameSite:"strict",path:"/",maxAge:0}); return response; }
