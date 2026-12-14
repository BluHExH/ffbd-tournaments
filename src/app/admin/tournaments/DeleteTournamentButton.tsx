"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Trash2, Loader2 } from "lucide-react";

export function DeleteTournamentButton({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleDelete() {
    if (!confirm(
      `Archive "${title}"? It will disappear from public listings. Published results will remain visible for at least 24 hours, and player match records will be preserved.`
    )) return;

    setLoading(true);
    const supabase = createClient();
    const deletedAt = new Date();
    const visibleUntil = new Date(deletedAt.getTime() + 24 * 60 * 60 * 1000);

    // Never hard-delete a tournament: dependent registrations, results,
    // room credentials and purchased-match history must remain intact.
    const { data, error } = await supabase
      .from("tournaments")
      .update({
        deleted_at: deletedAt.toISOString(),
        results_visible_until: visibleUntil.toISOString(),
      })
      .eq("id", id)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      alert(error ? "Failed to archive tournament: " + error.message : "Tournament was already archived or could not be found.");
      setLoading(false);
      return;
    }

    router.refresh();
  }

  return (
    <button
      onClick={handleDelete}
      disabled={loading}
      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg text-xs text-red-400/70 hover:text-red-400 hover:bg-red-500/10 border border-transparent hover:border-red-500/20 transition disabled:opacity-50"
      title="Archive tournament"
      aria-label={`Archive ${title}`}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Trash2 className="w-3.5 h-3.5" />
      )}
    </button>
  );
}
