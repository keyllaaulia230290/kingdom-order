import { verifyAdminSession } from "@/lib/admin-auth";
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { queueWhatsAppNotification } from "@/lib/whatsapp";
function adminDb() { const url=process.env.NEXT_PUBLIC_SUPABASE_URL; const key=process.env.SUPABASE_SERVICE_ROLE_KEY; if(!url||!key) throw new Error("Konfigurasi Supabase server belum lengkap."); return createClient(url,key,{auth:{persistSession:false}}); }
function authorized(request: Request) { return verifyAdminSession(request); }
export async function GET(request: Request) {
  if(!authorized(request)) return NextResponse.json({success:false,error:"Akses admin ditolak."},{status:401});
  try { const db=adminDb(); const {data,error}=await db.from("manual_orders").select("*,manual_order_status_history(*)").order("created_at",{ascending:false}).limit(500); if(error) throw error; const rows=await Promise.all((data||[]).map(async (row)=>{const path=row.details?.screenshotPath;if(!path)return row;const {data:signed}=await db.storage.from("manual-order-uploads").createSignedUrl(path,3600);return {...row,details:{...row.details,screenshotUrl:signed?.signedUrl||null}};})); return NextResponse.json({success:true,data:rows}); }
  catch(e){return NextResponse.json({success:false,error:e instanceof Error?e.message:"Gagal mengambil pesanan."},{status:500});}
}
export async function PATCH(request: Request) {
  if(!authorized(request)) return NextResponse.json({success:false,error:"Akses admin ditolak."},{status:401});
  try { const body=await request.json(); const id=String(body.id||""); const status=String(body.workStatus||""); const allowed=["PENDING","PREPARE","PROCESSING","COMPLETED"]; if(!id||!allowed.includes(status)) return NextResponse.json({success:false,error:"Data status tidak valid."},{status:400}); const db=adminDb(); const {data:current,error:readError}=await db.from("manual_orders").select("id,payment_status,work_status,customer_name,whatsapp,product_name").eq("id",id).single(); if(readError) throw readError; if(current.payment_status!=="paid") throw new Error("Status pengerjaan hanya dapat diubah setelah pembayaran terverifikasi."); const sequence=["PENDING","PREPARE","PROCESSING","COMPLETED"]; const oldIndex=sequence.indexOf(current.work_status); const nextIndex=sequence.indexOf(status); if(nextIndex!==oldIndex+1 && nextIndex!==oldIndex) throw new Error("Status harus mengikuti alur PENDING → PREPARE → PROCESSING → COMPLETED."); const {data,error}=await db.from("manual_orders").update({work_status:status}).eq("id",id).select("id,work_status").single(); if(error) throw error;
  if (status !== current.work_status) {
    const messages: Record<string,string> = {
      PREPARE: `Pesanan ${current.product_name} sedang disiapkan oleh AJRAGAMING.`,
      PROCESSING: `Pesanan ${current.product_name} sedang diproses. Terima kasih telah menunggu.`,
      COMPLETED: `Pesanan ${current.product_name} telah selesai. Terima kasih telah menggunakan AJRAGAMING.`,
    };
    if (messages[status]) await queueWhatsAppNotification({orderId:id,eventKey:`work-status-${status.toLowerCase()}`,recipient:current.whatsapp,message:`Halo ${current.customer_name}, ${messages[status]}`});
  }
  return NextResponse.json({success:true,data}); }
  catch(e){return NextResponse.json({success:false,error:e instanceof Error?e.message:"Gagal memperbarui status."},{status:500});}
}
