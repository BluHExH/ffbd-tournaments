"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Loader2, Megaphone, Save } from "lucide-react";

const DEFAULT_TITLE = "WELCOME TO BANGLAR TOURNAMENTS";
const DEFAULT_BODY = "ফ্রি-ফায়ার আইডির নাম গেম থেকে কপি করে দিন।\nক্লাসিক ম্যাচে গাড়ি চালানো যাবে না।\nম্যাচের সময় দেখে জয়েন করবেন। নির্ধারিত সময়ে উপস্থিত না হলে টাকা রিফান্ড দেওয়া হবে না।\nনিয়ম দেখে ম্যাচে জয়েন করবেন।\nউইথড্র প্রতিদিন রাতে দেওয়া হয়।\nদিনে সর্বনিম্ন ৳৫০ এবং সর্বোচ্চ ৳২০০ টাকা উইথড্র করতে পারবেন।\nদিনে ১ বারের বেশি উইথড্র করা যাবে না।";

export function HomeNoticeSettings() {
  const [db] = useState(() => createClient());
  const [title, setTitle] = useState(DEFAULT_TITLE);
  const [body, setBody] = useState(DEFAULT_BODY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error: loadError } = await db.from("website_settings")
        .select("key,value")
        .in("key", ["home_notice_title", "home_notice_body"]);
      if (!active) return;
      if (loadError) setError(loadError.message);
      else {
        const values = Object.fromEntries((data ?? []).map((row) => [row.key, row.value]));
        setTitle(String(values.home_notice_title ?? DEFAULT_TITLE));
        setBody(String(values.home_notice_body ?? DEFAULT_BODY));
      }
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, [db]);

  async function save() {
    if (!title.trim() || !body.trim()) {
      setError("Notice title and notice text are required.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    const { error: saveError } = await db.from("website_settings").upsert([
      { key: "home_notice_title", value: title.trim(), description: "Title shown in the Android app home notice popup." },
      { key: "home_notice_body", value: body.trim(), description: "Multiline rules shown in the Android app home notice popup. One notice item per line." },
    ], { onConflict: "key" });
    setSaving(false);
    if (saveError) setError(saveError.message);
    else setMessage("Home notice updated. The new title and text will appear in the app.");
  }

  const inputClass = "mt-2 w-full rounded-xl border border-white/10 bg-[#0B1221] px-4 py-3 text-sm text-white outline-none focus:border-[#FF7130]";

  return <section className="mx-auto mt-8 w-full max-w-[1440px] px-4 sm:px-6 xl:px-9">
    <div className="rounded-2xl border border-[#FF7130]/20 bg-[#121C2E] p-5 sm:p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF7130]"><Megaphone className="h-5 w-5"/></div>
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Android app</p><h2 className="mt-1 font-heading text-xl font-bold text-white">Home Notice Popup</h2><p className="mt-1 text-xs text-white/45">This notice appears when players open the app home screen.</p></div>
      </div>
      {error && <p role="alert" className="mb-4 rounded-lg border border-red-400/20 bg-red-400/10 p-3 text-sm text-red-300">{error}</p>}
      {message && <p role="status" className="mb-4 rounded-lg border border-emerald-400/20 bg-emerald-400/10 p-3 text-sm text-emerald-300">{message}</p>}
      <label className="block text-sm font-semibold text-white/80">Notice title
        <input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} disabled={loading || saving} maxLength={100}/>
      </label>
      <label className="mt-4 block text-sm font-semibold text-white/80">Notice text
        <textarea className={inputClass + " min-h-[190px] resize-y leading-6"} rows={8} value={body} onChange={(event) => setBody(event.target.value)} disabled={loading || saving} placeholder="Write one notice item per line."/>
        <span className="mt-2 block text-xs font-normal text-white/40">Write one rule or notice per line. A notice icon will be displayed before the title in the app.</span>
      </label>
      <div className="mt-5 flex justify-end">
        <button type="button" onClick={() => void save()} disabled={loading || saving} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#FF5C00] px-5 text-sm font-bold text-white disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin"/> : <Save className="h-4 w-4"/>}Save Home Notice</button>
      </div>
    </div>
  </section>;
}
