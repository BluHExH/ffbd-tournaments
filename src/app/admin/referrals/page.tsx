import { requireAdmin } from "@/lib/admin/auth";
import { ReferralRewardSettings } from "../settings/ReferralRewardSettings";
import { PlayerAccountControls } from "../players/PlayerAccountControls";

export default async function ReferralControlPage() {
  await requireAdmin();
  return <div className="space-y-6 py-2">
    <ReferralRewardSettings />
    <div className="px-4 sm:px-6 xl:px-9"><PlayerAccountControls mode="referral" /></div>
  </div>;
}
