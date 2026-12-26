import { redirect } from "next/navigation";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";
import RssSuppliersPanel from "./rss-suppliers-panel";

export const dynamic = "force-dynamic";

export default async function RssSuppliersPage() {
  if (!(await isQolbiAjraAuthorized())) redirect("/qolbiajra/login");
  return <RssSuppliersPanel />;
}
