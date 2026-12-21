import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic='force-dynamic';
export async function GET(){try{const db=getSupabaseAdmin();const [banners,promotions,products,settings]=await Promise.all([
 db.from('site_banners').select('id,title,image_url,target_url').eq('is_active',true).order('sort_order').limit(6),
 db.from('site_promotions').select('title,image_url,target_url').eq('is_active',true).eq('show_on_first_visit',true).limit(1).maybeSingle(),
 db.from('product_catalog').select('slug,name,category,description,image_url,price_label,is_active,is_coming_soon,sort_order,checkout_type,is_popular,target_url').eq('is_active',true).order('sort_order').limit(40),
 db.schema('rss').from('site_settings').select('setting_key,setting_value').in('setting_key',['site_hero_title','site_hero_subtitle','site_owner_image_url','site_cs_image_url','site_description','support_whatsapp']),
]);
 const errors=[banners.error,promotions.error,products.error,settings.error].filter(Boolean);if(errors.length)throw errors[0];const values=Object.fromEntries((settings.data||[]).map(x=>[x.setting_key,x.setting_value]));if(values.site_owner_image_url==='/owner-ajra.jpg')values.site_owner_image_url='/optimized/owner-ajra.webp';return NextResponse.json({banners:banners.data||[],promotion:promotions.data||null,products:products.data||[],settings:values},{headers:{'Cache-Control':'public, s-maxage=60, stale-while-revalidate=300'}});
}catch(error){console.error('Homepage data error',error);return NextResponse.json({banners:[],promotion:null,products:[],settings:{}},{headers:{'Cache-Control':'no-store'}})}}
