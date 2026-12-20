import { requireAdmin } from "@/lib/admin/auth";
import { AppUpdateSettings } from "./AppUpdateSettings";
export default async function AppUpdatePage() {
  await requireAdmin();
  return <AppUpdateSettings />;
}
