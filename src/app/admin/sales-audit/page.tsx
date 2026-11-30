import { requireSuperAdmin } from "@/lib/auth-utils";
import SalesAuditClient from "./SalesAuditClient";

export const dynamic = "force-dynamic";

export default async function SalesAuditPage() {
  await requireSuperAdmin();
  return <SalesAuditClient />;
}
