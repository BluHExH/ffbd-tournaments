"use client";

import { useCallback, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrowDownCircle, ArrowUpCircle, Loader2, RefreshCw, Search, UserRound, Wallet } from "lucide-react";

type Player = { user_id: string; public_player_id: number; username: string; game_uid: string | null };
type Wallet = { balance_paisa: number; deposit_balance_paisa: number; winning_balance_paisa: number; referral_balance_paisa: number };
type Audit = { id: string; action_type: string; amount_paisa: number | null; balance_bucket: string | null; previous_balance_paisa: number | null; new_balance_paisa: number | null; reason: string; created_at: string; admin_user_id: string };

const money = (paisa: number) => "৳" + (Number(paisa || 0) / 100).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const buckets = [
  { value: "deposit", label: "Deposit Balance", note: "Non-withdrawable" },
  { value: "winning", label: "Winnings Balance", note: "Withdrawable under existing rules" },
  { value: "referral", label: "Referral Balance", note: "Non-withdrawable; usable for tournament entry" },
] as const;

export function WalletControlClient() {
  const [db] = useState(() => createClient());
  const [query, setQuery] = useState("");
  const [players, setPlayers] = useState<Player[]>([]);
  const [selected, setSelected] = useState<Player | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [history, setHistory] = useState<Audit[]>([]);
  const [bucket, setBucket] = useState<(typeof buckets)[number]["value"]>("deposit");
  const [direction, setDirection] = useState<"add" | "deduct">("add");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadPlayer = useCallback(async (player: Player) => {
    setSelected(player); setError(""); setNotice("");
    const [w, a] = await Promise.all([
      db.from("wallet_accounts").select("balance_paisa,deposit_balance_paisa,winning_balance_paisa,referral_balance_paisa").eq("user_id", player.user_id).maybeSingle(),
      db.from("player_account_audit").select("id,action_type,amount_paisa,balance_bucket,previous_balance_paisa,new_balance_paisa,reason,created_at,admin_user_id").eq("player_user_id", player.user_id).in("action_type", ["wallet_credit","wallet_debit"]).order("created_at", { ascending: false }).limit(30),
    ]);
    if (w.error || a.error) { setError(w.error?.message || a.error?.message || "Unable to load wallet."); return; }
    setWallet((w.data ?? { balance_paisa: 0, deposit_balance_paisa: 0, winning_balance_paisa: 0, referral_balance_paisa: 0 }) as Wallet);
    setHistory((a.data ?? []) as Audit[]);
  }, [db]);

  async function searchPlayers() {
    const value = query.trim();
    if (value.length < 2) { setError("Enter at least 2 characters or an 8-digit Player ID."); return; }
    setLoading(true); setError(""); setNotice("");
    const pattern = "%" + value.replace(/[,%()]/g, "") + "%";
    const requests = [
      db.from("player_profiles").select("user_id,public_player_id,username,game_uid").ilike("username", pattern).limit(20),
      db.from("player_profiles").select("user_id,public_player_id,username,game_uid").ilike("game_uid", pattern).limit(20),
    ];
    if (/^\d{8}$/.test(value)) requests.push(db.from("player_profiles").select("user_id,public_player_id,username,game_uid").eq("public_player_id", Number(value)).limit(1));
    if (/^[0-9a-f-]{36}$/i.test(value)) requests.push(db.from("player_profiles").select("user_id,public_player_id,username,game_uid").eq("user_id", value).limit(1));
    const results = await Promise.all(requests);
    const failed = results.find(r => r.error);
    if (failed?.error) { setError(failed.error.message); setPlayers([]); setLoading(false); return; }
    const unique = new Map<string, Player>();
    for (const result of results) for (const row of result.data ?? []) unique.set(row.user_id, row as Player);
    const found = [...unique.values()];
    setPlayers(found);
    if (found.length === 1) await loadPlayer(found[0]);
    else if (!found.length) setNotice("No player account matched this search.");
    setLoading(false);
  }

  async function applyAdjustment() {
    if (!selected) return;
    const numeric = Number(amount);
    const paisa = Math.round(numeric * 100) * (direction === "add" ? 1 : -1);
    if (!Number.isFinite(numeric) || !Number.isSafeInteger(Math.round(numeric * 100)) || paisa === 0 || Math.abs(paisa) > 100000000) {
      setError("Enter a valid amount between ৳0.01 and ৳1,000,000."); return;
    }
    if (reason.trim().length < 5) { setError("A reason of at least 5 characters is required."); return; }
    const label = buckets.find(x => x.value === bucket)?.label ?? bucket;
    if (!window.confirm(`${direction === "add" ? "Add" : "Deduct"} ${money(Math.abs(paisa))} ${direction === "add" ? "to" : "from"} ${selected.username}'s ${label}?`)) return;
    setBusy(true); setError(""); setNotice("");
    const { data, error: rpcError } = await db.rpc("admin_adjust_player_wallet", {
      p_user_id: selected.user_id, p_bucket: bucket, p_amount_paisa: paisa,
      p_reason: reason.trim(), p_idempotency_key: "admin-wallet-adjust:" + crypto.randomUUID(),
    });
    setBusy(false);
    if (rpcError) { setError(rpcError.message); return; }
    setNotice(data?.status === "already_applied" ? "This adjustment was already applied; no duplicate change was made." : "Wallet adjustment completed and recorded.");
    setAmount(""); setReason("");
    await loadPlayer(selected);
  }

  const cards = wallet ? [
    { label: "Total Balance", value: wallet.balance_paisa },
    { label: "Deposit", value: wallet.deposit_balance_paisa },
    { label: "Winnings", value: wallet.winning_balance_paisa },
    { label: "Referral", value: wallet.referral_balance_paisa },
  ] : [];

  return <main className="mx-auto w-full max-w-[1440px] space-y-6 px-4 py-7 sm:px-6 sm:py-9 xl:px-9">
    <header><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Control center / Finance</p><h1 className="font-heading text-3xl font-bold text-white">Wallet Control</h1><p className="mt-2 text-sm text-white/45">Manually add or deduct funds from a player&apos;s selected wallet bucket. Every adjustment is recorded in the transaction ledger and admin audit history.</p></header>
    <section className="rounded-2xl border border-white/[0.08] bg-[#121C2E] p-4 sm:p-6">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void searchPlayers(); }} placeholder="Search 8-digit Player ID, username, Free Fire UID or UUID" className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0B1221] px-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#FF7130]/50"/>
        <button onClick={() => void searchPlayers()} disabled={loading || busy} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#FF5C00] px-4 text-sm font-bold text-white disabled:opacity-50"><Search className="h-4 w-4"/>Search</button>
      </div>
      {players.length > 1 && <div className="mt-3 max-h-64 overflow-y-auto rounded-xl border border-white/10">{players.map(p => <button key={p.user_id} onClick={() => void loadPlayer(p)} className={`flex w-full items-center justify-between gap-3 border-b border-white/[0.06] px-3 py-3 text-left last:border-0 hover:bg-white/[0.04] ${selected?.user_id === p.user_id ? "bg-[#FF5C00]/10" : ""}`}><span className="min-w-0"><span className="block text-sm font-bold text-white">#{String(p.public_player_id).padStart(8,"0")} · {p.username}</span><span className="block text-xs text-white/40">{p.game_uid || "No game UID"}</span></span><span className="text-xs text-[#FF9A66]">Select</span></button>)}</div>}
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{notice}</p>}
    </section>
    {selected && <section className="space-y-5 rounded-2xl border border-[#FF7130]/20 bg-[#121C2E] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/[0.05]"><UserRound className="h-5 w-5 text-white/60"/></span><div><p className="text-xs text-white/40">Selected Player</p><h2 className="text-lg font-bold text-white">{selected.username}</h2><p className="text-xs text-[#FF9A66]">Player ID: {String(selected.public_player_id).padStart(8,"0")}</p></div></div><button onClick={() => void loadPlayer(selected)} disabled={busy} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs text-white/60"><RefreshCw className="h-3.5 w-3.5"/>Refresh</button></div>
      {wallet && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{cards.map(c => <div key={c.label} className="rounded-xl border border-white/[0.07] bg-[#0B1221]/70 p-4"><p className="text-xs text-white/40">{c.label}</p><p className="mt-2 text-xl font-black text-white">{money(c.value)}</p></div>)}</div>}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-3 rounded-xl border border-white/[0.08] bg-[#0B1221]/70 p-4">
          <div className="flex items-center gap-2"><Wallet className="h-4 w-4 text-[#FF9A66]"/><h3 className="text-sm font-bold text-white">Adjust Wallet Balance</h3></div>
          <label className="block text-xs text-white/55">Wallet Bucket<select value={bucket} onChange={e => setBucket(e.target.value as typeof bucket)} className="mt-1 h-10 w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 text-sm text-white">{buckets.map(b => <option key={b.value} value={b.value}>{b.label} — {b.note}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2"><button onClick={() => setDirection("add")} className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-bold ${direction === "add" ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : "border-white/10 text-white/50"}`}><ArrowUpCircle className="h-4 w-4"/>Add Money</button><button onClick={() => setDirection("deduct")} className={`inline-flex h-10 items-center justify-center gap-2 rounded-lg border text-sm font-bold ${direction === "deduct" ? "border-red-400/30 bg-red-400/10 text-red-300" : "border-white/10 text-white/50"}`}><ArrowDownCircle className="h-4 w-4"/>Deduct Money</button></div>
          <label className="block text-xs text-white/55">Amount (BDT)<input type="number" min="0.01" step="0.01" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter amount" className="mt-1 h-10 w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 text-sm text-white outline-none"/></label>
          <label className="block text-xs text-white/55">Required reason<textarea value={reason} onChange={e => setReason(e.target.value)} rows={3} placeholder="Why is this balance being adjusted?" className="mt-1 w-full rounded-lg border border-white/10 bg-[#121C2E] px-3 py-2 text-sm text-white outline-none"/></label>
          <button onClick={() => void applyAdjustment()} disabled={busy} className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FF5C00] px-3 text-sm font-bold text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin"/> : direction === "add" ? <ArrowUpCircle className="h-4 w-4"/> : <ArrowDownCircle className="h-4 w-4"/>}{busy ? "Saving…" : direction === "add" ? "Confirm Add" : "Confirm Deduction"}</button>
        </div>
        <div className="overflow-hidden rounded-xl border border-white/[0.08]"><div className="border-b border-white/[0.08] px-4 py-3"><h3 className="text-sm font-bold text-white">Wallet Adjustment History</h3><p className="mt-1 text-[10px] text-white/35">Latest 30 manual wallet adjustments</p></div>{history.length === 0 ? <p className="p-6 text-center text-xs text-white/35">No manual adjustments yet.</p> : <div className="max-h-[480px] divide-y divide-white/[0.06] overflow-y-auto">{history.map(h => <article key={h.id} className="p-3"><div className="flex items-start justify-between gap-2"><div><p className="text-xs font-bold text-white">{h.action_type.replaceAll("_"," ")} · {h.balance_bucket || "wallet"}</p><p className="mt-1 text-xs text-white/50">{h.reason}</p></div><p className={`text-xs font-bold ${Number(h.amount_paisa) > 0 ? "text-emerald-300" : "text-red-300"}`}>{money(Math.abs(Number(h.amount_paisa || 0)))}</p></div><p className="mt-2 text-[10px] text-white/30">{new Date(h.created_at).toLocaleString("en-GB",{timeZone:"Asia/Dhaka"})} · Admin {h.admin_user_id.slice(0,8)}</p>{h.previous_balance_paisa !== null && <p className="mt-1 text-[10px] text-white/40">{money(Number(h.previous_balance_paisa))} → {money(Number(h.new_balance_paisa || 0))}</p>}</article>)}</div>}</div>
      </div>
    </section>}
  </main>;
}
