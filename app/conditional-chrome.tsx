"use client";
import { usePathname } from "next/navigation";
import SiteHeader from "./site-header";
import SiteFooter from "./site-footer";
import Snowfall from "./snowfall";
export default function ConditionalChrome(){const path=usePathname();const hide=path.startsWith("/order-rss")||path.startsWith("/member")||path.startsWith("/track")||path.startsWith("/qolbiajra")||path.startsWith("/auth")||path.startsWith("/reset-password")||path.startsWith("/calonpengusahasuksessebelum20tahun");if(hide)return null;return <><Snowfall/><SiteHeader/></>}
