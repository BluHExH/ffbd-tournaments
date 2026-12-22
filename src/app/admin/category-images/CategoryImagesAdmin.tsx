"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Image, Loader2, Save, RefreshCw } from "lucide-react";

const categories = [
  { key: "br_match", label: "BR Match" },
  { key: "clash_squad", label: "Clash Squad" },
  { key: "lone_wolf", label: "Lone Wolf" },
  { key: "cs_1v1_2v2", label: "CS 1V1 / 2V2" },
  { key: "lw_headshot", label: "LW Headshot" },
  { key: "cs_headshot", label: "CS Headshot" },
] as const;

export default function CategoryImagesPage() {
  const [db] = useState(() => createClient());
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError(""); setNotice("");
    const { data, error } = await db.from("website_settings").select("key,value").in("key", categories.map(c => "category_image_" + c.key));
    if (error) setError(error.message);
    else setUrls(Object.fromEntries((data ?? []).map(row => [row.key.replace("category_image_", ""), row.value])));
    setLoading(false);
  }, [db]);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    const now = new Date().toISOString();
    const rows = categories.map(c => ({
      key: "category_image_" + c.key,
      value: (urls[c.key] ?? "").trim(),
      description: "Tournament category image URL: " + c.label,
      updated_at: now,
    }));
    const { error } = await db.from("website_settings").upsert(rows, { onConflict: "key" });
    if (error) setError(error.message);
    else { setNotice("All six category image URLs have been saved."); await load(); }
    setSaving(false);
  }

  const input = "w-full rounded-xl border border-white/10 bg-[#0B1221] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF7130]";
  return <main className="mx-auto w-full max-w-[1200px] px-4 py-7 sm:px-6 sm:py-9">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-[#FF7130]">App & Website / Visuals</p><h1 className="font-heading text-3xl font-bold text-white sm:text-4xl">Category Images</h1><p className="mt-2 text-sm text-white/45">Set a separate image URL for each tournament category. Changes appear in the mobile app and website.</p></div>
      <button type="button" onClick={() => void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-sm text-white/65"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    {error && <p role="alert" className="mb-5 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
    {notice && <p role="status" className="mb-5 rounded-xl border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{notice}</p>}
    {loading ? <div className="flex min-h-48 items-center justify-center gap-2 text-sm text-white/50"><Loader2 className="h-5 w-5 animate-spin"/>Loading category images…</div> : <div className="grid gap-4 md:grid-cols-2">
      {categories.map(c => <section key={c.key} className="rounded-2xl border border-white/10 bg-[#121C2E] p-5">
        <div className="mb-4 flex items-center gap-2 text-white"><Image className="h-4 w-4 text-[#FF8A50]"/><h2 className="font-heading text-lg font-bold">{c.label}</h2></div>
        <label className="mb-1.5 block text-xs font-semibold text-white/55">Image URL</label>
        <input className={input} type="url" placeholder="https://example.com/category-image.jpg" value={urls[c.key] ?? ""} onChange={e => setUrls(current => ({ ...current, [c.key]: e.target.value }))}/>
        {urls[c.key]?.trim() && <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black/20"><img src={urls[c.key]} alt={c.label + " preview"} className="h-36 w-full object-cover" onError={e => { e.currentTarget.style.display = "none"; }}/></div>}
      </section>)}
    </div>}
    <div className="sticky bottom-3 mt-6 flex justify-end"><button type="button" disabled={saving || loading} onClick={() => void save()} className="inline-flex h-12 items-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5C00] to-[#FF8A00] px-6 text-sm font-bold text-white shadow-xl disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>}Save Category Images</button></div>
  </main>;
}
