"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw, Save } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const DEFAULTS = { referral_inviter_reward_bdt: "10", referral_referred_reward_bdt: "5" };

export function ReferralRewardSettings() {
  const [db] = useState(() => createClient());
  const [inviter, setInviter] = useState(DEFAULTS.referral_inviter_reward_bdt);
  const [referred, setReferred] = useState(DEFAULTS.referral_referred_reward_bdt);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: loadError } = await db.from("website_settings")
      .select("key,value")
      .in("key", ["referral_inviter_reward_bdt", "referral_referred_reward_bdt"]);
    if (loadError) setError(loadError.message);
    else {
      const values = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
      setInviter(String(values.referral_inviter_reward_bdt ?? DEFAULTS.referral_inviter_reward_bdt));
      setReferred(String(values.referral_referred_reward_bdt ?? DEFAULTS.referral_referred_reward_bdt));
    }
    setLoading(false);
  }, [db]);

  useEffect(() => { void load(); }, [load]);

  async function save() {
    const inviterAmount = Number(inviter);
    const referredAmount = Number(referred);
    if (!Number.isFinite(inviterAmount) || !Number.isFinite(referredAmount) ||
        inviterAmount < 0 || referredAmount < 0 || inviterAmount > 100000 || referredAmount > 100000) {
      setError("Enter valid reward amounts between ৳0 and ৳100,000.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    const { error: saveError } = await db.from("website_settings").upsert([
      { key: "referral_inviter_reward_bdt", value: String(inviterAmount), description: "Non-withdrawable BDT reward credited to the inviter after the referred player completes their first approved wallet deposit." },
      { key: "referral_referred_reward_bdt", value: String(referredAmount), description: "Non-withdrawable BDT welcome reward credited to the referred player after successful signup." },
    ], { onConflict: "key" });
    setSaving(false);
    if (saveError) setError(saveError.message);
    else setNotice("Referral rewards updated. New referred players receive their reward at signup; inviters receive theirs after the first approved deposit.");
  }

  const input = "mt-2 w-full rounded-xl border border-white/10 bg-[#0B1221] px-4 py-3 text-lg font-bold text-white outline-none focus:border-[#FF7130]";

  return <section className="mx-auto mt-8 w-full max-w-[1440px] px-4 sm:px-6 xl:px-9">
    <div className="rounded-2xl border border-[#FF7130]/20 bg-[#121C2E] p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Referral program</p>
          <h2 className="mt-2 font-heading text-2xl font-bold text-white">Referral Reward Settings</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/45">Set separate rewards for the person who invites a friend and the new player who signs up with the referral code.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading || saving} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm text-white/70 disabled:opacity-50"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}/> Refresh</button>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{notice}</p>}
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="block rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <span className="text-sm font-semibold text-white">Inviter reward</span>
          <span className="mt-1 block text-xs text-white/40">Paid once only, after the referred player completes their first approved wallet deposit. Pending or rejected deposits do not qualify.</span>
          <input className={input} type="number" min="0" max="100000" step="0.01" value={inviter} onChange={(e) => setInviter(e.target.value)} disabled={loading || saving}/>
        </label>
        <label className="block rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
          <span className="text-sm font-semibold text-white">New referred player reward</span>
          <span className="mt-1 block text-xs text-white/40">Welcome reward paid immediately to the new account after using a valid referral code at signup.</span>
          <input className={input} type="number" min="0" max="100000" step="0.01" value={referred} onChange={(e) => setReferred(e.target.value)} disabled={loading || saving}/>
        </label>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-white/40">Both rewards are non-withdrawable. Changes apply to new referred signups only; existing referral rewards are not recalculated.</p>
        <button type="button" onClick={() => void save()} disabled={loading || saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF5C00] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>} Save Referral Rewards</button>
      </div>
    </div>
  </section>;
}
