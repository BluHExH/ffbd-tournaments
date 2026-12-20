"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Download, Loader2, ShieldAlert, XCircle } from "lucide-react";

const KEYS = ["force_update_enabled", "force_update_url", "force_update_version"] as const;
function detectVersion(url: string) {
  const match = url.match(new RegExp("android-gradle-apk-([0-9]+)", "i")) || url.match(new RegExp("APK-([0-9]+).apk", "i"));
  return match ? "1.0." + Number(match[1]) : "";
}
export function AppUpdateSettings() {
  const [db] = useState(() => createClient());
  const [url, setUrl] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [savedVersion, setSavedVersion] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const detectedVersion = useMemo(() => detectVersion(url.trim()), [url]);
  useEffect(() => {
    let active = true;
    void db.from("website_settings").select("key,value").in("key", [...KEYS]).then(({ data, error: loadError }) => {
      if (!active) return;
      if (loadError) setError(loadError.message);
      else {
        const values = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
        setEnabled(String(values.force_update_enabled ?? "false") === "true");
        setUrl(String(values.force_update_url ?? ""));
        setSavedVersion(String(values.force_update_version ?? ""));
      }
      setLoading(false);
    });
    return () => { active = false; };
  }, [db]);
  async function save() {
    if (!url.trim().toLowerCase().startsWith("https://")) { setError("Enter a valid HTTPS APK download or GitHub Release URL."); return; }
    if (!detectedVersion) { setError("Version could not be detected. Use a GitHub APK Release URL containing android-gradle-apk-N or APK-N.apk."); return; }
    setSaving(true); setError(""); setMessage("");
    const { error: saveError } = await db.from("website_settings").upsert([
      { key: "force_update_enabled", value: "true", description: "Whether the Android app must be updated before use." },
      { key: "force_update_url", value: url.trim(), description: "Admin-published Android APK download URL for force update." },
      { key: "force_update_version", value: detectedVersion, description: "Minimum Android app version required by the force update gate." },
    ], { onConflict: "key" });
    setSaving(false);
    if (saveError) setError(saveError.message);
    else { setEnabled(true); setSavedVersion(detectedVersion); setMessage("Force Update is now active for versions older than " + detectedVersion + "."); }
  }
  async function disable() {
    if (!window.confirm("Disable Force Update for all players?")) return;
    setSaving(true); setError(""); setMessage("");
    const { error: saveError } = await db.from("website_settings").upsert([
      { key: "force_update_enabled", value: "false", description: "Whether the Android app must be updated before use." },
    ], { onConflict: "key" });
    setSaving(false);
    if (saveError) setError(saveError.message);
    else { setEnabled(false); setMessage("Force Update has been disabled."); }
  }
  const inputClass = "mt-2 w-full rounded-xl border border-white/10 bg-[#0B1221] px-4 py-3 text-sm text-white outline-none focus:border-[#FF7130] disabled:opacity-50";
  return <section className="mx-auto mt-8 w-full max-w-[1440px] px-4 sm:px-6 xl:px-9">
    <div className="rounded-2xl border border-[#FF7130]/20 bg-[#121C2E] p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF7130]"><Download className="h-5 w-5"/></div><div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Android app</p><h2 className="mt-1 font-heading text-xl font-bold text-white">Force App Update</h2><p className="mt-1 text-xs text-white/45">Publish a tested APK to require every older app version to update.</p></div></div>
      <div className={"mb-5 rounded-xl border p-4 " + (enabled ? "border-amber-400/25 bg-amber-400/5" : "border-white/10 bg-white/[0.03]")}><p className="text-sm font-bold text-white">{enabled ? "Force Update is ACTIVE" : "Force Update is OFF"}</p><p className="mt-1 text-xs text-white/55">{enabled ? "Players below version " + (savedVersion || "the published version") + " are blocked until they update." : "Players can continue using their installed app version."}</p></div>
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{message}</p>}
      <label className="block text-sm font-semibold text-white/80">Tested APK / GitHub Release URL<input className={inputClass} value={url} onChange={(event) => setUrl(event.target.value)} disabled={loading || saving} placeholder="https://github.com/.../releases/tag/android-gradle-apk-71" inputMode="url" autoCapitalize="none"/></label>
      <p className="mt-2 text-xs text-white/45">Version is detected automatically from the APK release URL. Build URLs generated by this project use 1.0.N based on the APK release number.</p>
      {detectedVersion && <p className="mt-3 text-sm font-semibold text-[#FFB080]">Detected update version: {detectedVersion}</p>}
      <div className="mt-5 flex flex-wrap justify-end gap-2">{enabled && <button type="button" onClick={() => void disable()} disabled={loading || saving} className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/10 px-4 text-sm font-bold text-white/70 disabled:opacity-50"><XCircle className="h-4 w-4"/>Disable Force Update</button>}<button type="button" onClick={() => void save()} disabled={loading || saving || !detectedVersion} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF5C00] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <ShieldAlert className="h-4 w-4"/>}Save & Force Update All Users</button></div>
    </div>
  </section>;
}
