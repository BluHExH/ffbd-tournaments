"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2, ShieldCheck } from "lucide-react";

export default function AcceptAdminInvitePage() {
  const router = useRouter();
  const [client] = useState(() => createClient());
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const { data: { user }, error: userError } = await client.auth.getUser();
      if (!active) return;
      if (userError || !user) {
        router.replace("/admin/login?invite=expired");
        return;
      }
      const { data: admin } = await client.from("admins").select("id,email").eq("id", user.id).maybeSingle();
      if (!admin) {
        await client.auth.signOut();
        router.replace("/admin/login");
        return;
      }
      setEmail(admin.email ?? user.email ?? "");
      setLoading(false);
    })();
    return () => { active = false; };
  }, [client, router]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (password.length < 10) { setError("Use a password with at least 10 characters."); return; }
    if (password !== confirm) { setError("Passwords do not match."); return; }
    setSaving(true); setError("");
    const { error: updateError } = await client.auth.updateUser({ password });
    if (updateError) { setError(updateError.message); setSaving(false); return; }
    router.replace("/admin/mfa");
    router.refresh();
  }

  if (loading) return <div className="min-h-screen bg-[#0B1221] flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-[#FF5C00]" /></div>;

  return <main className="min-h-screen bg-[#0B1221] flex items-center justify-center px-4 py-10">
    <section className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1A2332] p-6 sm:p-8">
      <div className="mb-6 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-[#FF7130]" />
        <h1 className="text-xl font-bold text-white">Complete Admin Setup</h1>
        <p className="mt-2 text-sm text-white/50">{email}</p>
      </div>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-xs text-white/60">New password
          <input type="password" autoComplete="new-password" required minLength={10} value={password} onChange={e=>setPassword(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-white outline-none focus:border-[#FF5C00]" />
        </label>
        <label className="block text-xs text-white/60">Confirm password
          <input type="password" autoComplete="new-password" required minLength={10} value={confirm} onChange={e=>setConfirm(e.target.value)} className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-white/5 px-3 text-white outline-none focus:border-[#FF5C00]" />
        </label>
        {error ? <p className="rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-300">{error}</p> : null}
        <button disabled={saving} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5C00] to-[#FF8A00] text-sm font-semibold text-white disabled:opacity-60">
          {saving ? <><Loader2 className="h-4 w-4 animate-spin"/>Saving...</> : "Set Password & Continue"}
        </button>
      </form>
    </section>
  </main>;
}
