"use client";
import { usePathname } from "next/navigation";
import SiteFooter from "./site-footer";
export default function ConditionalFooter(){const path=usePathname();const hide=path.startsWith("/order-rss")||path.startsWith("/member")||path.startsWith("/track")||path.startsWith("/qolbiajra")||path.startsWith("/auth")||path.startsWith("/reset-password")||path.startsWith("/calonpengusahasuksessebelum20tahun");return hide?null:<SiteFooter/>}
