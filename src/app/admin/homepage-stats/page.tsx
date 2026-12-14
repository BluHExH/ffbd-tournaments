import { requireAdmin } from "@/lib/admin/auth";
import { AdminDataManager } from "../AdminDataManager";

export default async function HomepageStatsPage() {
  await requireAdmin();
  return <AdminDataManager
    title="Homepage Prize Pool & Stats"
    description="Edit public homepage statistics, labels and section headings in English and Bengali. Changes are reflected in the app and website."
    table="homepage_stats"
    primaryKey="key"
    orderBy="key"
    allowCreate={false}
    allowDelete={false}
    fields={[
      { key: "key", label: "Record Key (keep main)", required: true },
      { key: "prize_pool_paid", label: "Prize Pool Paid (BDT)", type: "number", required: true },
      { key: "teams_registered", label: "Teams Registered", type: "number", required: true },
      { key: "tournaments_held", label: "Tournaments Held", type: "number", required: true },
      { key: "prize_pool_label", label: "Prize Pool Label (English)", required: true },
      { key: "prize_pool_label_bn", label: "Prize Pool Label (Bengali)" },
      { key: "teams_registered_label", label: "Teams Label (English)", required: true },
      { key: "teams_registered_label_bn", label: "Teams Label (Bengali)" },
      { key: "tournaments_held_label", label: "Tournaments Label (English)", required: true },
      { key: "tournaments_held_label_bn", label: "Tournaments Label (Bengali)" },
      { key: "stats_section_title", label: "Stats Section Heading (English)", required: true },
      { key: "stats_section_title_bn", label: "Stats Section Heading (Bengali)" },
      { key: "teams_section_title", label: "Teams Section Heading (English)", required: true },
      { key: "teams_section_title_bn", label: "Teams Section Heading (Bengali)" },
      { key: "payouts_section_title", label: "Payouts Section Heading (English)", required: true },
      { key: "payouts_section_title_bn", label: "Payouts Section Heading (Bengali)" },
    ]}
  />;
}
