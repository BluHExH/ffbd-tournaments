import { requireAdmin } from "@/lib/admin/auth";
import { PlayerAccountControls } from "../players/PlayerAccountControls";

export default async function PlayerBansPage() {
  await requireAdmin();
  return <div className="px-4 py-6 sm:px-6 xl:px-9"><PlayerAccountControls mode="ban" /></div>;
}
