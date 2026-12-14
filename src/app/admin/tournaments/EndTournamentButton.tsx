"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { CheckCircle2, Loader2 } from "lucide-react";

export function EndTournamentButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleEnd() {
    if (!confirm(`Mark "${title}" as ended? This closes registration and keeps match records and results.`)) return;
    setLoading(true);
    const supabase = createClient();
    const { error } = await supabase
      .from("tournaments")
      .update({ status: "ended" })
      .eq("id", id)
      .neq("status", "ended");

    if (error) {
      alert("Failed to end tournament: " + error.message);
      setLoading(false);
      return;
    }
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={handleEnd}
      disabled={loading}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-400/20 px-2.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-400/10 disabled:opacity-50"
      title="End tournament"
    >
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
      End
    </button>
  );
}
