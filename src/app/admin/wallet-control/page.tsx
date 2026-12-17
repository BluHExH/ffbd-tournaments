import { requireAdmin } from "@/lib/admin/auth";
import { WalletControlClient } from "./WalletControlClient";

export default async function WalletControlPage() {
  await requireAdmin();
  return <WalletControlClient />;
}
