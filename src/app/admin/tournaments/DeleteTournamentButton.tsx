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
    if (!confirm(`Delete "${title}"?\nPlayer match records will be kept. Results remain visible for at least 24 hours.`)) return;

    setLoading(true);
    const supabase = createClient();
    const deletedAt = new Date();
    const { error } = await supabase
      .from("tournaments")
      .update({
        deleted_at: deletedAt.toISOString(),
        results_visible_until: new Date(
          deletedAt.getTime() + 24 * 60 * 60 * 1000
        ).toISOString(),
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) {
      alert("Failed to delete: " + error.message);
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
      title="Delete"
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
      ) : (
        <Trash2 className="w-3.5 h-3.5" />
      )}
    </button>
  );
}
