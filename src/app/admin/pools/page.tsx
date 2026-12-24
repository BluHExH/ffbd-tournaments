import { requireAdmin } from "@/lib/admin/auth";
import { PoolManagementClient } from "./PoolManagementClient";

export default async function PoolManagementPage() {
  await requireAdmin();
  return <PoolManagementClient />;
}
