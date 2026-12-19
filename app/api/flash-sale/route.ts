import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic='force-dynamic';
export async function GET(){
  try {
    const db=getSupabaseAdmin();
    const [{data:settings,error:settingsError},{data:slides,error:slidesError}]=await Promise.all([
      db.from('site_flash_sale_settings').select('is_active,starts_at,ends_at').eq('id',1).maybeSingle(),
      db.from('site_flash_sale_slides').select('id,image_url,target_url,sort_order').eq('is_active',true).order('sort_order').order('created_at',{ascending:false}),
    ]);
    if(settingsError)throw settingsError;if(slidesError)throw slidesError;
    const now=Date.now(),ends=settings?.ends_at?Date.parse(settings.ends_at):null;
    const active=Boolean(settings?.is_active&&ends&&ends>now);
    return NextResponse.json({active,startsAt:settings?.starts_at||null,endsAt:settings?.ends_at||null,serverNow:new Date(now).toISOString(),slides:active?slides||[]:[]},{headers:{'Cache-Control':'public, s-maxage=30, stale-while-revalidate=60'}});
  }catch(error){return NextResponse.json({active:false,slides:[],error:error instanceof Error?error.message:'Flash Sale belum tersedia.'},{status:200,headers:{'Cache-Control':'no-store'}})}
}
