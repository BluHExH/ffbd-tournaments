"use client";

import { requireAdmin } from "@/lib/admin/auth";
import { AdminDataManager } from "../AdminDataManager";
import { ReferralRewardSettings } from "./ReferralRewardSettings";

export default async function WebsiteSettingsPage() {
  await requireAdmin();
  return <>
    <ReferralRewardSettings />
    <AdminDataManager title="Website Settings" description="Manage public website configuration and payment receiving numbers. Referral rewards are managed above in the dedicated controls." table="website_settings" primaryKey="key" orderBy="key" fields={[
      {key:"key",label:"Setting Key",required:true},{key:"value",label:"Value",type:"textarea",required:true},{key:"description",label:"Description",type:"textarea"}
    ]}/>
  </>;
}