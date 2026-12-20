"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Loader2, RefreshCw, Search } from "lucide-react";

type Contact = {
  public_player_id: number;
  username: string | null;
  phone_number: string | null;
  email: string | null;
  game_uid: string | null;
};

export function PrivatePlayerContactClient() {
  const [db] = useState(() => createClient());
  const [rows, setRows] = useState<Contact[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data: assurance, error: assuranceError } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
    if (assuranceError || assurance?.currentLevel !== "aal2") {
      setError("MFA verification required (AAL2). Sign in again and complete the authenticator code.");
      setRows([]);
      setLoading(false);
      return;
    }
    const { data, error: queryError } = await db.rpc("admin_list_private_player_contacts");
    if (queryError) {
      setError(queryError.message || "Unable to load private player contacts.");
      setRows([]);
    } else {
      setRows((data ?? []) as Contact[]);
    }
    setLoading(false);
  }, [db]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return rows;
    return rows.filter((row) => [
      String(row.public_player_id).padStart(8, "0"),
      row.username ?? "",
      row.phone_number ?? "",
      row.email ?? "",
      row.game_uid ?? "",
    ].some((value) => value.toLowerCase().includes(query)));
  }, [rows, search]);

  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#121C2E] shadow-[0_12px_36px_rgba(0,0,0,0.16)]">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] bg-white/[0.015] p-5 sm:p-6">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#FF7130]">Restricted access</p>
          <h2 className="font-heading text-xl font-bold text-white">Private Player Contact</h2>
          <p className="mt-1 text-sm text-white/45">Player phone, email and Free Fire UID. Visible only to admins with verified MFA.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm text-white/65 disabled:opacity-50">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/>Refresh
        </button>
      </div>
      <div className="space-y-4 p-4 sm:p-6">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30"/>
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Player ID, username, phone, email or Free Fire UID" className="h-11 w-full rounded-xl border border-white/10 bg-[#0B1221] pl-10 pr-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#FF7130]"/>
        </div>
        {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
        {loading ? <div className="flex items-center justify-center gap-2 p-10 text-sm text-white/45"><Loader2 className="h-4 w-4 animate-spin"/>Loading private contacts…</div>
          : filtered.length === 0 ? <p className="p-8 text-center text-sm text-white/40">No matching player contacts.</p>
          : <div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm">
            <thead className="bg-white/[0.03] text-[10px] uppercase tracking-wider text-white/40"><tr>
              <th className="px-3 py-3">Player ID</th><th className="px-3 py-3">Username</th><th className="px-3 py-3">Phone</th><th className="px-3 py-3">Email</th><th className="px-3 py-3">Free Fire UID</th>
            </tr></thead>
            <tbody className="divide-y divide-white/[0.06]">{filtered.map((row) => <tr key={row.public_player_id} className="hover:bg-white/[0.02]">
              <td className="whitespace-nowrap px-3 py-3 font-bold text-[#FF9A66]">{String(row.public_player_id).padStart(8, "0")}</td>
              <td className="px-3 py-3 text-white/80">{row.username || "—"}</td>
              <td className="px-3 py-3 text-white/70">{row.phone_number || "—"}</td>
              <td className="px-3 py-3 text-white/70">{row.email || "—"}</td>
              <td className="px-3 py-3 text-white/70">{row.game_uid || "—"}</td>
            </tr>)}</tbody>
          </table></div>}
        <p className="mt-3 text-[11px] text-white/30">Showing {filtered.length} of {rows.length} player accounts.</p>
      </div>
    </section>
  );
}
