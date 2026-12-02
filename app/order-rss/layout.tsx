import "./order-rss.css";
import MemberPromoPopup from "./member-promo-popup";

export default function OrderRssLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<MemberPromoPopup /></>;
}
