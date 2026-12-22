import { requireAdmin } from "@/lib/admin/auth";
import FeaturedTournamentAdmin from "./FeaturedTournamentAdmin";
export default async function FeaturedTournamentPage(){await requireAdmin();return <FeaturedTournamentAdmin/>;}
