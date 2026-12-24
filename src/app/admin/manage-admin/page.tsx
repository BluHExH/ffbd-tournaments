import { requireAdmin } from "@/lib/admin/auth";
import { ManageAdminsClient } from "./ManageAdminsClient";

export default async function ManageAdminsPage() {
  await requireAdmin();
  return <ManageAdminsClient />;
}
