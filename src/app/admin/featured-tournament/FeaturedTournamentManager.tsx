"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Loader2, RefreshCw, Save, Users } from "lucide-react";

type Squad = { slot: number; teamName: string; iglName: string; player2: string; player3: string; player4: string };
type Settings = { title: string; title_bn: string; tag: string; status: string; start_at: string; prize_pool: number; mode: string; map: string; cover: string | null; squads: Squad[] };
const emptySquads = (): Squad[] => Array.from({ length: 12 }, (_, i) => ({ slot: i + 1, teamName: "", iglName: "", player2: "", player3: "", player4: "" }));
const defaults = (): Settings => ({ title: "Weekend Grand Squad", title_bn: "Weekend Grand Squad", tag: "SPECIAL", status: "SPECIAL", start_at: new Date(Date.now() + 86400000).toISOString(), prize_pool: 0, mode: "Squad", map: "Bermuda", cover: "", squads: emptySquads() });
const toLocal = (value: string) => { const date = new Date(value); if (Number.isNaN(date.getTime())) return ""; const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 16); };

export default function FeaturedTournamentManager() {
  const [db] = useState(() => createClient());
  const [settings, setSettings] = useState<Settings>(defaults);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(""); setNotice("");
    const { data, error: loadError } = await db.from("featured_tournament_settings").select("title,title_bn,tag,status,start_at,prize_pool,mode,map,cover,squads").eq("id", true).maybeSingle();
    if (loadError) setError(loadError.message);
    else if (data) {
      const squads = Array.isArray(data.squads) ? data.squads as Squad[] : [];
      const normalized = emptySquads().map((slot) => ({ ...slot, ...(squads.find((item) => Number(item.slot) === slot.slot) ?? {}) }));
      setSettings({ ...defaults(), ...data, cover: data.cover ?? "", squads: normalized } as Settings);
    }
    setLoading(false);
  }, [db]);

  useEffect(() => { void load(); }, [load]);

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    setSettings((current) => ({ ...current, [key]: value }));
  }
  function updateSquad(slot: number, key: keyof Omit<Squad, "slot">, value: string) {
    setSettings((current) => ({ ...current, squads: current.squads.map((squad) => squad.slot === slot ? { ...squad, [key]: value } : squad) }));
  }

  async function save() {
    setSaving(true); setError(""); setNotice("");
    const payload = {
      id: true,
      title: settings.title.trim(),
      title_bn: settings.title_bn.trim(),
      tag: settings.tag.trim() || "SPECIAL",
      status: settings.status.trim() || "SPECIAL",
      start_at: new Date(settings.start_at).toISOString(),
      prize_pool: Math.max(0, Math.trunc(Number(settings.prize_pool) || 0)),
      mode: settings.mode.trim() || "Squad",
      map: settings.map.trim() || "Bermuda",
      cover: settings.cover?.trim() || null,
      squads: settings.squads.map((squad) => ({ ...squad, teamName: squad.teamName.trim(), iglName: squad.iglName.trim(), player2: squad.player2.trim(), player3: squad.player3.trim(), player4: squad.player4.trim() })),
      updated_at: new Date().toISOString(),
    };
    if (!payload.title || !payload.title_bn || Number.isNaN(new Date(settings.start_at).getTime())) {
      setError("Tournament name and a valid date/time are required."); setSaving(false); return;
    }
    const { error: saveError } = await db.from("featured_tournament_settings").upsert(payload, { onConflict: "id" });
    if (saveError) setError(saveError.message); else { setNotice("Featured tournament and all 12 invited squad slots saved."); await load(); }
    setSaving(false);
  }

  const input = "w-full rounded-xl border border-white/10 bg-[#0B1221] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF7130]";
  const label = "mb-1.5 block text-xs font-semibold text-white/55";
  if (loading) return <div className="flex min-h-64 items-center justify-center gap-2 text-sm text-white/50"><Loader2 className="h-5 w-5 animate-spin"/>Loading featured tournament…</div>;

  return <main className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 sm:py-9 xl:px-9">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF7130]">Control center / Special event</p><h1 className="font-heading text-3xl font-bold text-white sm:text-4xl">Featured Tournament</h1><p className="mt-2 text-sm text-white/45">Manage this invite-only tournament separately from all public tournament categories.</p></div>
      <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm text-white/65"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    {error && <p role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
    {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{notice}</p>}
    <section className="mb-7 rounded-2xl border border-white/10 bg-[#121C2E] p-5 sm:p-6">
      <h2 className="mb-5 font-heading text-xl font-bold text-white">Tournament Details</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className={label}>Tournament Name</span><input className={input} value={settings.title} onChange={e=>update("title",e.target.value)}/></label>
        <label><span className={label}>Tournament Name (Bangla)</span><input className={input} value={settings.title_bn} onChange={e=>update("title_bn",e.target.value)}/></label>
        <label><span className={label}>Team / Featured Team Name</span><input className={input} value={settings.squads[0]?.teamName ?? ""} onChange={e=>updateSquad(1,"teamName",e.target.value)} placeholder="Optional — use invited squad slots below"/></label>
        <label><span className={label}>Date & Time (Bangladesh)</span><input type="datetime-local" className={input} value={toLocal(settings.start_at)} onChange={e=>update("start_at",new Date(e.target.value).toISOString())}/></label>
        <label><span className={label}>Tag</span><input className={input} value={settings.tag} onChange={e=>update("tag",e.target.value)}/></label>
        <label><span className={label}>Status Label</span><input className={input} value={settings.status} onChange={e=>update("status",e.target.value)}/></label>
        <label><span className={label}>Mode</span><input className={input} value={settings.mode} onChange={e=>update("mode",e.target.value)}/></label>
        <label><span className={label}>Map</span><input className={input} value={settings.map} onChange={e=>update("map",e.target.value)}/></label>
        <label><span className={label}>Prize Pool (BDT)</span><input type="number" min="0" className={input} value={settings.prize_pool} onChange={e=>update("prize_pool",Number(e.target.value))}/></label>
        <label className="sm:col-span-2 lg:col-span-3"><span className={label}>Cover Image URL</span><input className={input} value={settings.cover ?? ""} onChange={e=>update("cover",e.target.value)}/></label>
      </div>
    </section>
    <section className="rounded-2xl border border-white/10 bg-[#121C2E] p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3"><div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF8A50]"><Users className="h-5 w-5"/></div><div><h2 className="font-heading text-xl font-bold text-white">12 Invited Squad Slots</h2><p className="mt-1 text-xs text-white/45">Each invited team has one IGL and three other players. No public registration.</p></div></div>
      <div className="grid gap-4 lg:grid-cols-2">
        {settings.squads.map((squad) => <div key={squad.slot} className="rounded-xl border border-white/10 bg-[#0B1221]/70 p-4">
          <p className="mb-3 text-xs font-extrabold tracking-widest text-[#FF9A66]">SLOT {squad.slot}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="sm:col-span-2"><span className={label}>Team Name</span><input className={input} value={squad.teamName} onChange={e=>updateSquad(squad.slot,"teamName",e.target.value)}/></label>
            <label><span className={label}>IGL Name</span><input className={input} value={squad.iglName} onChange={e=>updateSquad(squad.slot,"iglName",e.target.value)}/></label>
            <label><span className={label}>Player 2</span><input className={input} value={squad.player2} onChange={e=>updateSquad(squad.slot,"player2",e.target.value)}/></label>
            <label><span className={label}>Player 3</span><input className={input} value={squad.player3} onChange={e=>updateSquad(squad.slot,"player3",e.target.value)}/></label>
            <label><span className={label}>Player 4</span><input className={input} value={squad.player4} onChange={e=>updateSquad(squad.slot,"player4",e.target.value)}/></label>
          </div>
        </div>)}
      </div>
    </section>
    <div className="sticky bottom-3 mt-6 flex justify-end"><button type="button" disabled={saving} onClick={() => void save()} className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5C00] to-[#FF8A00] px-6 text-sm font-bold text-white shadow-xl disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>}Save Featured Tournament</button></div>
  </main>;
}
