"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { X, Sparkles } from "lucide-react";
export default function MemberPromoPopup(){
 const path=usePathname(); const [open,setOpen]=useState(false); const [settings,setSettings]=useState<Record<string, string | number | boolean | null> | null>(null);
 useEffect(()=>{ if(path.startsWith('/qolbiajra')||path.startsWith('/member')) return; let seen=false; try{seen=localStorage.getItem('ajra-member-popup-seen-v1')==='1'}catch{}; if(seen)return;
 fetch('/api/public-settings').then(r=>r.json()).then((s: Record<string, string | number | boolean | null>)=>{setSettings(s); if(s.member_enabled!==false&&s.member_popup_enabled!==false)setOpen(true)}).catch(()=>{});
 },[path]);
 function close(){setOpen(false);try{localStorage.setItem('ajra-member-popup-seen-v1','1')}catch{}}
 if(!open)return null;
 return <div className="member-promo-overlay" role="dialog" aria-modal="true" aria-label="Promo member AJRAGAMING"><div className="member-promo-card"><div className="member-promo-art"><Image src="/images/member-welcome-poster.png" alt="Ilustrasi promo member AJRAGAMING" fill priority sizes="(max-width:700px) 100vw, 520px"/><div className="member-promo-copy"><span className="member-promo-kicker"><Sparkles size={14}/> AJRAGAMING MEMBER CLUB</span><h2>{settings?.member_popup_title||'Gabung Member AJRAGAMING'}</h2><p>{settings?.member_popup_message||'Nikmati diskon RSS member dan cashback deposit JraPay.'}</p><div className="member-promo-perks"><b>Diskon RSS Member</b><strong>{settings?.member_discount_percent??10}%</strong><b>Cashback Deposit</b><strong>{settings?.deposit_cashback_percent??10}%</strong></div></div></div><button className="member-promo-close" onClick={close} aria-label="Tutup"><X size={20}/></button><div className="member-promo-actions"><span>Benefit khusus akun member AJRAGAMING</span><Link href="/member/register" onClick={close}>Gabung sekarang <span>→</span></Link><button onClick={close}>Nanti saja</button></div></div></div>
}
