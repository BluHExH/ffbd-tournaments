import { requireAdmin } from "@/lib/admin/auth";
import FeaturedTournamentManager from "./FeaturedTournamentManager";

export default async function FeaturedTournamentPage() {
  await requireAdmin();
  return <FeaturedTournamentManager />;
}
