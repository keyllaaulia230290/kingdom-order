import { redirect } from "next/navigation";
import QolbiAjraDashboard from "../dashboard";
import { isQolbiAjraAuthorized } from "@/lib/qolbiajra-auth";

export const dynamic = "force-dynamic";

export default async function SupplierKeysPage() {
  if (!(await isQolbiAjraAuthorized())) {
    redirect("/qolbiajra/login");
  }

  return <QolbiAjraDashboard section="supplier-keys" />;
}
