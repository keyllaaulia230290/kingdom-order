"use client";
import { usePathname } from "next/navigation";
import SiteHeader from "./site-header";
import Snowfall from "./snowfall";
export default function ConditionalChrome(){const path=usePathname();const admin=path.startsWith("/qolbiajra")||path.startsWith("/calonpengusahasuksessebelum20tahun");const hide=path.startsWith("/order-rss")||path.startsWith("/member")||path.startsWith("/track")||admin||path.startsWith("/auth")||path.startsWith("/reset-password");return <>{!admin&&<Snowfall/>}{!hide&&<SiteHeader/>}</>}
