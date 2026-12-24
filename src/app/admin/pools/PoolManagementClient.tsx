"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { BarChart3, CheckCircle2, Clock3, Loader2, Plus, RefreshCw, Send, XCircle } from "lucide-react";

type Pool = { id: string; title: string; question: string; status: "draft" | "published" | "closed"; expires_at: string | null; results_published_at: string | null; created_at: string };
type Option = { id: string; pool_id: string; label: string; sort_order: number };
type Vote = { id: string; pool_id: string; option_id: string; user_id: string };

export function PoolManagementClient() {
  const [db] = useState(() => createClient());
  const [pools, setPools] = useState<Pool[]>([]);
  const [options, setOptions] = useState<Option[]>([]);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [title, setTitle] = useState("");
  const [question, setQuestion] = useState("");
  const [optionText, setOptionText] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const [p, o, v] = await Promise.all([
      db.from("player_pools").select("*").order("created_at", { ascending: false }).limit(100),
      db.from("player_pool_options").select("*").order("sort_order"),
      db.from("player_pool_votes").select("id,pool_id,option_id,user_id").limit(10000),
    ]);
    const failure = p.error || o.error || v.error;
    if (failure) setError(failure.message);
    if (!p.error) setPools((p.data ?? []) as Pool[]);
    if (!o.error) setOptions((o.data ?? []) as Option[]);
    if (!v.error) setVotes((v.data ?? []) as Vote[]);
    setLoading(false);
  }, [db]);

  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => {
    const result: Record<string, number> = {};
    for (const vote of votes) result[vote.pool_id] = (result[vote.pool_id] ?? 0) + 1;
    return result;
  }, [votes]);

  async function createPool(event: React.FormEvent) {
    event.preventDefault(); setError(""); setMessage("");
    const choices = optionText.split("\n").map(value => value.trim()).filter(Boolean);
    if (title.trim().length < 3 || question.trim().length < 3) { setError("Enter a title and question."); return; }
    if (choices.length < 2 || choices.length > 10) { setError("Add between 2 and 10 options, one per line."); return; }
    setSaving(true);
    const { data: { user }, error: userError } = await db.auth.getUser();
    if (userError || !user) { setError("Admin session expired. Sign in again."); setSaving(false); return; }
    const { data: pool, error: poolError } = await db.from("player_pools").insert({
      title: title.trim(), question: question.trim(), created_by: user.id,
      expires_at: expiresAt ? new Date(expiresAt).toISOString() : null,
      status: "draft",
    }).select("id").single();
    if (poolError || !pool) { setError(poolError?.message || "Could not create poll."); setSaving(false); return; }
    const { error: optionError } = await db.from("player_pool_options").insert(
      choices.map((label, sort_order) => ({ pool_id: pool.id, label, sort_order }))
    );
    if (optionError) {
      await db.from("player_pools").delete().eq("id", pool.id);
      setError(optionError.message); setSaving(false); return;
    }
    setTitle(""); setQuestion(""); setOptionText(""); setExpiresAt("");
    setMessage("Poll saved as draft. Publish it when you are ready.");
    setSaving(false); await load();
  }

  async function changeStatus(pool: Pool, status: Pool["status"]) {
    setError(""); setMessage("");
    const { error } = await db.from("player_pools").update({
      status,
      ...(status === "closed" ? { results_published_at: pool.results_published_at ?? new Date().toISOString() } : {}),
    }).eq("id", pool.id);
    if (error) setError(error.message);
    else { setMessage(status === "published" ? "Poll is now live in the app." : status === "closed" ? "Poll closed. Vote history is retained." : "Poll saved as draft."); await load(); }
  }

  const input = "mt-2 w-full rounded-xl border border-white/10 bg-[#0B1221] px-3 py-3 text-sm text-white outline-none focus:border-[#FF7130]";
  return <main className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Community / Feedback</p><h1 className="font-heading text-3xl font-bold text-white">Pool Management</h1><p className="mt-2 text-sm text-white/45">Create polls for app players, publish voting, and review live results.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm text-white/70"><RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"}/>Refresh</button>
    </div>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
    {message && <p role="status" className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{message}</p>}
    <form onSubmit={createPool} className="mb-8 grid gap-4 rounded-2xl border border-white/10 bg-[#121C2E] p-5 sm:p-7">
      <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF7130]"><Plus className="h-5 w-5"/></span><div><h2 className="font-heading text-xl font-bold text-white">Create a new pool</h2><p className="text-xs text-white/40">New pools are saved as drafts and are not shown to players until published.</p></div></div>
      <label className="text-sm font-semibold text-white/75">Pool title<input className={input} value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Choose the next tournament category"/></label>
      <label className="text-sm font-semibold text-white/75">Question<textarea className={input} rows={3} value={question} onChange={e => setQuestion(e.target.value)} maxLength={500} placeholder="What would you like to ask players?"/></label>
      <label className="text-sm font-semibold text-white/75">Options <textarea className={input} rows={5} value={optionText} onChange={e => setOptionText(e.target.value)} placeholder={"BR Match\nClash Squad\nLone Wolf"}/><span className="mt-1 block text-xs font-normal text-white/40">One option per line · 2–10 options.</span></label>
      <label className="text-sm font-semibold text-white/75">Optional expiry date<input className={input} type="datetime-local" value={expiresAt} onChange={e => setExpiresAt(e.target.value)}/></label>
      <div className="flex justify-end"><button disabled={saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF5C00] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Plus className="h-4 w-4"/>}Save Draft</button></div>
    </form>
    <div className="mb-4 flex items-center justify-between"><h2 className="font-heading text-xl font-bold text-white">All pools</h2><span className="text-xs text-white/40">{pools.length} pools</span></div>
    {loading ? <div className="flex min-h-32 items-center justify-center gap-2 text-sm text-white/50"><Loader2 className="h-5 w-5 animate-spin"/>Loading pools…</div> : pools.length === 0 ? <div className="rounded-2xl border border-white/10 bg-[#121C2E] p-8 text-center text-sm text-white/45">No pools created yet.</div> : <div className="space-y-4">
      {pools.map(pool => {
        const choices = options.filter(option => option.pool_id === pool.id);
        const total = totals[pool.id] ?? 0;
        return <section key={pool.id} className="rounded-2xl border border-white/10 bg-[#121C2E] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="mb-2 flex flex-wrap items-center gap-2"><span className={"rounded-full px-2.5 py-1 text-[10px] font-bold uppercase " + (pool.status === "published" ? "bg-emerald-400/10 text-emerald-300" : pool.status === "closed" ? "bg-white/10 text-white/50" : "bg-amber-400/10 text-amber-300")}>{pool.status}</span><span className="text-xs text-white/40">{total} votes</span></div><h3 className="font-heading text-lg font-bold text-white">{pool.title}</h3><p className="mt-1 text-sm text-white/60">{pool.question}</p></div><div className="flex flex-wrap gap-2">
            {pool.status !== "published" && <button type="button" onClick={() => void changeStatus(pool,"published")} className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#FF5C00] px-3 text-xs font-bold text-white"><Send className="h-3.5 w-3.5"/>Publish</button>}
            {pool.status === "published" && <button type="button" onClick={() => void changeStatus(pool,"closed")} className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-xs font-bold text-white/70"><XCircle className="h-3.5 w-3.5"/>Close</button>}
            {pool.status === "closed" && <button type="button" onClick={() => void changeStatus(pool,"published")} className="inline-flex h-9 items-center gap-2 rounded-lg border border-emerald-400/20 px-3 text-xs font-bold text-emerald-300"><CheckCircle2 className="h-3.5 w-3.5"/>Reopen</button>}
          </div></div>
          {pool.expires_at && <p className="mt-3 flex items-center gap-2 text-xs text-white/40"><Clock3 className="h-3.5 w-3.5"/>Expires {new Date(pool.expires_at).toLocaleString()}</p>}
          <div className="mt-5 space-y-3">{choices.map(option => {
            const count = votes.filter(vote => vote.pool_id === pool.id && vote.option_id === option.id).length;
            const percent = total ? Math.round(count * 100 / total) : 0;
            return <div key={option.id}><div className="mb-1.5 flex justify-between gap-3 text-sm"><span className="text-white/80">{option.label}</span><span className="shrink-0 text-white/50">{count} · {percent}%</span></div><div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-[#FF7130]" style={{width: percent + "%"}}/></div></div>;
          })}</div>
          {pool.results_published_at && <p className="mt-3 flex items-center gap-2 text-xs text-emerald-300/70"><BarChart3 className="h-3.5 w-3.5"/>Results published</p>}
        </section>;
      })}
    </div>}
  </main>;
}
