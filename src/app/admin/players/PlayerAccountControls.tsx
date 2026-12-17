"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Ban, CheckCircle2, Loader2, RefreshCw, Search, ShieldCheck, Trash2, UserRound, Wallet } from "lucide-react";

type Player = {
  user_id: string;
  public_player_id: number;
  username: string;
  game_uid: string | null;
  account_status: "active" | "banned";
  ban_reason: string | null;
  ban_until: string | null;
};
type Audit = {
  id: string;
  admin_user_id: string;
  action_type: string;
  amount_paisa: number | null;
  previous_referral_balance_paisa: number | null;
  new_referral_balance_paisa: number | null;
  reason: string;
  created_at: string;
  metadata: Record<string, unknown>;
};
const money = (paisa: number) => "৳" + (Number(paisa || 0) / 100).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });


export function PlayerAccountControls({ mode }: { mode: "referral" | "ban" }) {
  const [db] = useState(() => createClient());
  const [search, setSearch] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);
  const [selected, setSelected] = useState<Player | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [referralBalance, setReferralBalance] = useState(0);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [amount, setAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [banReason, setBanReason] = useState("");
  const [duration, setDuration] = useState("24h");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void db.auth.getUser().then(({ data }) => {
      if (active) setCurrentUserId(data.user?.id ?? null);
    });
    return () => { active = false; };
  }, [db]);

  const loadSelected = useCallback(async (player: Player) => {
    setSelected(player);
    setError("");
    const [wallet, history] = await Promise.all([
      mode === "referral" ? db.from("wallet_accounts").select("referral_balance_paisa").eq("user_id", player.user_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
      db.from("player_account_audit").select("*").eq("player_user_id", player.user_id) .in("action_type", mode === "referral" ? ["referral_credit", "referral_debit", "audit_history_cleared"] : ["ban", "unban", "audit_history_cleared"]).order("created_at", { ascending: false }).limit(20),
    ]);
    if (wallet.error || history.error) {
      setError(wallet.error?.message || history.error?.message || "Unable to load player controls.");
      return;
    }
    setReferralBalance(Number(wallet.data?.referral_balance_paisa ?? 0));
    setAudit((history.data ?? []) as Audit[]);
  }, [db, mode]);

  const searchPlayers = useCallback(async () => {
    const query = search.trim();
    if (query.length < 2) {
      setError("Enter at least 2 characters to search.");
      return;
    }
    setLoading(true); setError(""); setNotice("");
    const pattern = "%" + query.replace(/[,%()]/g, "") + "%";
    const selectFields = "user_id,public_player_id,username,game_uid,account_status,ban_reason,ban_until";
    const requests = [
      db.from("player_profiles").select(selectFields).ilike("username", pattern).limit(20),
      db.from("player_profiles").select(selectFields).ilike("game_uid", pattern).limit(20),
    ];
    if (/^\d{8}$/.test(query)) {
      requests.push(db.from("player_profiles").select(selectFields).eq("public_player_id", Number(query)).limit(1));
    }
    if (/^[0-9a-f-]{36}$/i.test(query)) {
      requests.push(db.from("player_profiles").select(selectFields).eq("user_id", query).limit(1));
    }
    const results = await Promise.all(requests);
    const failed = results.find((result) => result.error);
    if (failed?.error) {
      setError(failed.error.message);
      setPlayers([]);
      setLoading(false);
      return;
    }
    const unique = new Map<string, Player>();
    for (const result of results) for (const row of result.data ?? []) unique.set(row.user_id, row as Player);
    const found = [...unique.values()];
    setPlayers(found);
    if (found.length === 1) await loadSelected(found[0]);
    else if (!found.length) setNotice("No player account matched this search.");
    setLoading(false);
  }, [db, loadSelected, search]);

  const selectedUserId = selected?.user_id;
  useEffect(() => {
    if (!selectedUserId) return;
    const current = players.find((player) => player.user_id === selectedUserId);
    if (current) setSelected(current);
  }, [players, selectedUserId]);

  async function adjustReferral() {
    if (!selected) return;
    const value = Number(amount);
    const paisa = Math.round(value * 100);
    if (!Number.isFinite(value) || !Number.isSafeInteger(paisa) || paisa === 0 || Math.abs(paisa) > 10000000) {
      setError("Enter a non-zero amount between -৳100,000 and ৳100,000.");
      return;
    }
    if (adjustReason.trim().length < 5) {
      setError("Write a reason of at least 5 characters.");
      return;
    }
    const action = paisa > 0 ? "add to" : "deduct from";
    if (!window.confirm(`Are you sure you want to ${action} this player's referral balance by ${money(Math.abs(paisa))}?`)) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: rpcError } = await db.rpc("admin_adjust_player_referral_balance", {
      p_user_id: selected.user_id,
      p_amount_paisa: paisa,
      p_reason: adjustReason.trim(),
      p_idempotency_key: "admin-referral-adjust:" + crypto.randomUUID(),
    });
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setNotice(data?.status === "already_applied" ? "This adjustment was already applied; no duplicate credit was made." : "Referral balance adjustment saved successfully.");
    setAmount(""); setAdjustReason("");
    await loadSelected(selected);
  }

  async function changeBan(banned: boolean) {
    if (!selected) return;
    if (selected.user_id === currentUserId) {
      setError("You cannot ban or unban your own administrator account. Search for another player&apos;s ID.");
      return;
    }
    if (banned && banReason.trim().length < 5) {
      setError("Write a ban reason of at least 5 characters.");
      return;
    }
    const prompt = banned
      ? `Ban ${selected.username}? The player will be blocked from signing in and using account features.`
      : `Unban ${selected.username} and restore account access?`;
    if (!window.confirm(prompt)) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: invokeError } = await db.functions.invoke("admin-manage-player-account", {
      body: {
        action: banned ? "ban" : "unban",
        userId: selected.user_id,
        reason: banned ? banReason.trim() : "Admin restored account access",
        duration: banned ? duration : undefined,
      },
    });
    setBusy(false);
    if (invokeError) {
      let message = data?.error || invokeError.message || "Unable to update player account status.";
      const context = (invokeError as { context?: unknown }).context;
      if (context instanceof Response) {
        try {
          const payload = await context.clone().json() as { error?: string; message?: string };
          message = payload.error || payload.message || message;
        } catch { /* Keep the SDK error when the response has no JSON body. */ }
      }
      setError(message);
      return;
    }
    setNotice(banned ? "Player account banned. Sign-in and player actions are blocked." : "Player account unbanned.");
    setBanReason("");
    await searchPlayers();
  }

  async function clearAuditHistory() {
    if (!selected) return;
    const scopeLabel = mode === "ban" ? "ban / unban" : "referral adjustment";
    if (!window.confirm(`Clear this player's ${scopeLabel} audit history from this view? A permanent admin audit record of the clear action will be retained.`)) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: clearError } = await db.rpc("admin_clear_player_account_audit", {
      p_user_id: selected.user_id,
      p_scope: mode,
    });
    setBusy(false);
    if (clearError) { setError(clearError.message); return; }
    setNotice(`Cleared ${Number(data?.deleted_count ?? 0)} history record(s). The clear action itself remains audited.`);
    await loadSelected(selected);
  }

  const isCurrentlyBanned = selected?.account_status === "banned" &&
    (!selected.ban_until || new Date(selected.ban_until).getTime() > Date.now());
  const banExpiry = useMemo(() => selected?.ban_until ? new Date(selected.ban_until).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" }) : "Permanent", [selected?.ban_until]);
  const selfTarget = mode === "ban" && selected?.user_id === currentUserId;

  return (
    <section className="space-y-5 rounded-2xl border border-[#FF7130]/20 bg-[#121C2E] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#FF7130]">{mode === "referral" ? "Referral management" : "Player security"}</p>
          <h2 className="font-heading text-xl font-bold text-white">{mode === "referral" ? "Player Referral Balance" : "Player Ban / Unban"}</h2>
          <p className="mt-1 text-sm text-white/45">{mode === "referral" ? "Search a player to review and adjust non-withdrawable referral funds." : "Search a player to temporarily or permanently suspend or restore account access."}</p>
        </div>
        <ShieldCheck className="h-6 w-6 text-[#FF7130]" />
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void searchPlayers(); }} placeholder="Search 8-digit Player ID, username, Free Fire UID or account UUID" className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0B1221] px-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#FF7130]/50" />
        <button onClick={() => void searchPlayers()} disabled={loading || busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#FF5C00] px-4 text-sm font-bold text-white disabled:opacity-50"><Search className="h-4 w-4" />Search</button>
      </div>
      {players.length > 1 && <div className="max-h-52 overflow-y-auto rounded-xl border border-white/10">
        {players.map((player) => <button key={player.user_id} onClick={() => void loadSelected(player)} disabled={mode === "ban" && player.user_id === currentUserId} className={`flex w-full items-center justify-between gap-3 border-b border-white/[0.06] px-3 py-3 text-left last:border-0 hover:bg-white/[0.04] disabled:cursor-not-allowed disabled:opacity-50 ${selected?.user_id === player.user_id ? "bg-[#FF5C00]/10" : ""}`}>
          <span className="min-w-0"><span className="block truncate text-sm font-semibold text-white">{player.username}</span><span className="block truncate text-[10px] text-white/35">Player ID: {String(player.public_player_id).padStart(8, "0")} · {player.game_uid || "No game UID"}</span></span>
          <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${mode === "ban" && player.user_id === currentUserId ? "bg-amber-400/10 text-amber-200" : player.account_status === "banned" ? "bg-red-400/10 text-red-300" : "bg-emerald-400/10 text-emerald-300"}`}>{mode === "ban" && player.user_id === currentUserId ? "YOUR ADMIN ACCOUNT" : player.account_status}</span>
        </button>)}
      </div>}
      {error && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{notice}</p>}
      {selected && <div className="space-y-5 border-t border-white/[0.08] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.05]"><UserRound className="h-5 w-5 text-white/60" /></div><div className="min-w-0"><h3 className="truncate text-base font-bold text-white">{selected.username}</h3><p className="text-[10px] text-[#FF9A66]">Player ID: {String(selected.public_player_id).padStart(8, "0")}</p></div></div>
          <button onClick={() => void loadSelected(selected)} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-white/60"><RefreshCw className="h-3.5 w-3.5" />Refresh</button>
        </div>
        <div className="grid gap-4">
          {mode === "referral" && <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B1221]/70 p-4">
            <div className="flex items-center gap-2"><Wallet className="h-4 w-4 text-[#FF9A66]" /><h3 className="text-sm font-bold text-white">Referral Balance Control</h3></div>
            <p className="text-2xl font-black text-white">{money(referralBalance)}</p>
            <p className="text-xs text-white/40">This balance can be used for tournament entry only. It is not withdrawable.</p>
            <input value={amount} onChange={(event) => setAmount(event.target.value)} type="number" step="0.01" placeholder="Adjustment amount (e.g. 10 or -5)" className="h-10 w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 text-sm text-white outline-none placeholder:text-white/25" />
            <textarea value={adjustReason} onChange={(event) => setAdjustReason(event.target.value)} rows={2} placeholder="Reason for adding or deducting referral balance" className="w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 py-2 text-sm text-white outline-none placeholder:text-white/25" />
            <button onClick={() => void adjustReferral()} disabled={busy} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#FF5C00] px-3 text-sm font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}Apply Referral Adjustment</button>
          </div>}
          {mode === "ban" && <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B1221]/70 p-4">
            <div className="flex items-center gap-2"><Ban className="h-4 w-4 text-red-300" /><h3 className="text-sm font-bold text-white">Ban / Unban Player</h3></div>
            {selfTarget && <p className="rounded-lg border border-amber-300/20 bg-amber-300/10 p-3 text-xs text-amber-100">This is your administrator account. You cannot ban or unban your own account. Search for a different Player ID.</p>}
            <div className="flex items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${isCurrentlyBanned ? "bg-red-400/10 text-red-300" : "bg-emerald-400/10 text-emerald-300"}`}>{isCurrentlyBanned ? "BANNED" : selected.account_status === "banned" ? "BAN EXPIRED" : "ACTIVE"}</span>{selected.account_status === "banned" && <span className="text-[10px] text-white/35">{banExpiry}</span>}</div>
            {isCurrentlyBanned ? <>
              <p className="text-xs text-white/45">Reason: {selected.ban_reason || "—"}</p>
              <button onClick={() => void changeBan(false)} disabled={busy || selfTarget} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-emerald-400/20 bg-emerald-400/10 px-3 text-sm font-bold text-emerald-300 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}Unban Player</button>
            </> : <>
              <select value={duration} onChange={(event) => setDuration(event.target.value)} className="h-10 w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 text-sm text-white"><option value="1h">1 hour</option><option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option><option value="permanent">Permanent</option></select>
              <textarea value={banReason} onChange={(event) => setBanReason(event.target.value)} rows={2} placeholder="Ban reason / cheating evidence summary (required)" className="w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 py-2 text-sm text-white outline-none placeholder:text-white/25" />
              <button onClick={() => void changeBan(true)} disabled={busy || selfTarget} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-red-500/15 px-3 text-sm font-bold text-red-300 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}Ban Player</button>
            </>}
            <p className="text-[10px] leading-relaxed text-white/35">Ban blocks new sign-ins and player actions. Existing access tokens may remain valid until expiry, but protected database actions are denied immediately.</p>
          </div>}
        </div>
        <div className="overflow-hidden rounded-xl border border-white/[0.08]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3"><div><h3 className="text-sm font-bold text-white">Player Account Audit History</h3><span className="text-[10px] text-white/35">{audit.length} records</span></div><button type="button" onClick={() => void clearAuditHistory()} disabled={busy || !audit.some((entry) => entry.action_type !== "audit_history_cleared")} className="inline-flex h-8 items-center gap-2 rounded-lg border border-red-400/20 px-3 text-xs font-semibold text-red-300 hover:bg-red-400/10 disabled:cursor-not-allowed disabled:opacity-40"><Trash2 className="h-3.5 w-3.5"/>Clear history</button></div>
          {!audit.length ? <p className="p-5 text-center text-xs text-white/35">No account adjustments or ban history yet.</p> : <div className="divide-y divide-white/[0.06]">{audit.map((entry) => <div key={entry.id} className="flex flex-wrap items-start justify-between gap-3 p-3"><div className="min-w-0"><p className="text-xs font-bold text-white">{entry.action_type === "audit_history_cleared" ? "Audit history cleared" : entry.action_type.replaceAll("_", " ")}</p><p className="mt-1 text-xs text-white/45">{entry.reason}</p>{entry.action_type === "audit_history_cleared" && <p className="mt-1 text-[10px] text-amber-300/70">Removed {String(entry.metadata?.deleted_count ?? 0)} record(s) · {String(entry.metadata?.scope ?? "history")}</p>}<p className="mt-1 text-[10px] text-white/30">{new Date(entry.created_at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })} · Admin {entry.admin_user_id.slice(0, 8)}</p></div><div className="text-right text-xs text-white/55">{entry.amount_paisa ? <><p className={entry.amount_paisa > 0 ? "text-emerald-300" : "text-red-300"}>{entry.amount_paisa > 0 ? "+" : ""}{money(entry.amount_paisa)}</p><p className="mt-1 text-[10px] text-white/30">{money(Number(entry.previous_referral_balance_paisa || 0))} → {money(Number(entry.new_referral_balance_paisa || 0))}</p></> : entry.metadata?.ban_until ? <p>Until {new Date(String(entry.metadata.ban_until)).toLocaleString("en-GB", { timeZone: "Asia/Dhaka" })}</p> : null}</div></div>)}</div>}
        </div>
      </div>}
      {busy && <p className="flex items-center gap-2 text-xs text-white/40"><Loader2 className="h-3.5 w-3.5 animate-spin" />Saving secure account changes…</p>}
    </section>
  );
}
