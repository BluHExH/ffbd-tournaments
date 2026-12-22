import { requireAdmin } from "@/lib/admin/auth";
import { AdminDataManager } from "../AdminDataManager";

export default async function FeaturedTournamentAdminPage() {
  await requireAdmin();
  return (
    <div className="space-y-2">
      <AdminDataManager
        title="Featured Tournament"
        description="Manage the special homepage tournament independently. This event is invite-only and never uses public registration."
        table="featured_tournament_settings"
        primaryKey="id"
        allowCreate={false}
        allowDelete={false}
        orderBy="id"
        orderAscending
        fields={[
          { key: "id", label: "Singleton", readOnly: true },
          { key: "title", label: "Tournament Name", required: true },
          { key: "title_bn", label: "Tournament Name (Bangla)", required: true },
          { key: "start_at", label: "Date & Time", type: "date", required: true },
          { key: "tag", label: "Tag" },
          { key: "status", label: "Status" },
          { key: "mode", label: "Mode" },
          { key: "map", label: "Map" },
          { key: "prize_pool", label: "Prize Pool (BDT)", type: "number" },
          { key: "cover", label: "Cover Image URL" },
        ]}
      />
      <AdminDataManager
        title="Invited Squad Slots (12)"
        description="Enter the 12 invited teams only. Each squad has an IGL and three additional player names. These slots are not public registrations."
        table="featured_tournament_teams"
        orderBy="slot_number"
        orderAscending
        fields={[
          { key: "slot_number", label: "Slot", type: "number", required: true },
          { key: "team_name", label: "Team Name", required: true },
          { key: "igl_name", label: "IGL Name", required: true },
          { key: "player_2", label: "Player 2", required: true },
          { key: "player_3", label: "Player 3", required: true },
          { key: "player_4", label: "Player 4", required: true },
        ]}
      />
    </div>
  );
}
