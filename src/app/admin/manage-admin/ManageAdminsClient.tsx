"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Crown, Loader2, MailPlus, RefreshCw, ShieldCheck, UserMinus, Users } from "lucide-react";

type AdminRow = { id: string; email: string; name: string | null; created_at: string };
type ResponseData = { admins?: AdminRow[]; maxAdmins?: number; isOwner?: boolean; ownerId?: string; success?: boolean; invited?: boolean; message?: string; error?: string };

export function ManageAdminsClient() {
  const [client] = useState(() => createClient());
  const [admins, setAdmins] = useState<AdminRow[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [ownerId, setOwnerId] = useState("");
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    const { data, error: invokeError } = await client.functions.invoke<ResponseData>("admin-manage-admins", { body: { action: "list" } });
    if (invokeError || data?.error) setError(data?.error ?? invokeError?.message ?? "Unable to load admins.");
    else { setAdmins(data?.admins ?? []); setIsOwner(data?.isOwner === true); setOwnerId(data?.ownerId ?? ""); }
    setLoading(false);
  }, [client]);

  useEffect(() => { void load(); }, [load]);

  async function add(event: FormEvent) {
    event.preventDefault();
    setSaving(true); setError(""); setNotice("");
    const { data, error: invokeError } = await client.functions.invoke<ResponseData>("admin-manage-admins", { body: { action: "add", email } });
    if (invokeError || data?.error) setError(data?.error ?? invokeError?.message ?? "Unable to add admin.");
    else { setNotice(data?.message ?? "Admin added."); setEmail(""); await load(); }
    setSaving(false);
  }

  async function remove(admin: AdminRow) {
    if (admin.id === ownerId) return;
    if (!confirm(`Remove administrator access for ${admin.email}? Their player/Auth account will remain intact.`)) return;
    setBusyId(admin.id); setError(""); setNotice("");
    const { data, error: invokeError } = await client.functions.invoke<ResponseData>("admin-manage-admins", { body: { action: "remove", userId: admin.id } });
    if (invokeError || data?.error) setError(data?.error ?? invokeError?.message ?? "Unable to remove admin.");
    else { setNotice(data?.message ?? "Admin removed."); await load(); }
    setBusyId(""); 
  }

  return <main className="mx-auto w-full max-w-[1100px] px-4 py-7 sm:px-6 sm:py-9">
    <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div><p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#FF7130]">Management / Security</p><h1 className="font-heading text-3xl font-bold text-white">Manage Admin</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-white/45">The Main Owner has exclusive control over administrator access. Other admins cannot change or revoke the Owner account.</p></div>
      <button onClick={()=>void load()} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 px-3 text-xs font-semibold text-white/70 hover:bg-white/5"><RefreshCw className="h-4 w-4"/>Refresh</button>
    </div>
    {isOwner ? <section className="mb-5 rounded-2xl border border-white/[0.08] bg-[#121C2E] p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3"><div className="flex items-center gap-3"><div className="rounded-xl border border-[#FF5C00]/20 bg-[#FF5C00]/10 p-2.5 text-[#FF7130]"><MailPlus className="h-5 w-5"/></div><div><h2 className="font-semibold text-white">Add Admin</h2><p className="text-xs text-white/40">An invitation email is sent if the account does not exist.</p></div></div><span className="rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/70">{admins.length}/3 admins</span></div>
      <form onSubmit={add} className="flex flex-col gap-3 sm:flex-row"><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="admin@example.com" className="h-11 min-w-0 flex-1 rounded-xl border border-white/10 bg-white/5 px-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[#FF5C00]/60"/><button disabled={saving||admins.length>=3} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#FF5C00] to-[#FF8A00] px-5 text-sm font-semibold text-white disabled:opacity-50">{saving?<Loader2 className="h-4 w-4 animate-spin"/>:<MailPlus className="h-4 w-4"/>}Add Admin</button></form>
    </section> : <section className="mb-5 rounded-2xl border border-emerald-400/20 bg-emerald-400/5 p-4 text-sm text-emerald-200">Read-only view: only the Main Owner can add or remove administrators.</section>}
    {notice?<p className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-300">{notice}</p>:null}
    {error?<p className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</p>:null}
    <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#121C2E]">
      <div className="flex items-center gap-3 border-b border-white/[0.07] px-5 py-4"><Users className="h-5 w-5 text-[#FF7130]"/><div><h2 className="font-semibold text-white">Administrator Accounts</h2><p className="text-xs text-white/40">Maximum three active administrators</p></div></div>
      {loading?<div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-[#FF7130]"/></div>:admins.length===0?<p className="px-5 py-10 text-center text-sm text-white/45">No administrator accounts found.</p>:<div className="divide-y divide-white/[0.06]">{admins.map(admin=><div key={admin.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex min-w-0 items-center gap-3"><div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FF5C00]/10 text-[#FF7130]">{admin.id===ownerId?<Crown className="h-5 w-5"/>:<ShieldCheck className="h-5 w-5"/>}</div><div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{admin.name||"Admin"} {admin.id===ownerId?<span className="ml-2 inline-flex rounded-md border border-amber-300/20 bg-amber-300/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-200">Main Owner</span>:null}</p><p className="truncate text-xs text-white/45">{admin.email}</p><p className="mt-1 text-[10px] text-white/25">Added {new Date(admin.created_at).toLocaleDateString()}</p></div></div>{isOwner&&admin.id!==ownerId?<button onClick={()=>void remove(admin)} disabled={busyId===admin.id||admins.length<=1} className="inline-flex h-9 items-center justify-center gap-2 self-start rounded-lg border border-red-400/20 px-3 text-xs font-semibold text-red-300 hover:bg-red-400/10 disabled:cursor-not-allowed disabled:opacity-30 sm:self-auto">{busyId===admin.id?<Loader2 className="h-4 w-4 animate-spin"/>:<UserMinus className="h-4 w-4"/>}Remove Admin</button>:admin.id===ownerId?<span className="inline-flex h-9 items-center gap-2 self-start rounded-lg border border-amber-300/20 px-3 text-xs font-semibold text-amber-200 sm:self-auto"><Crown className="h-4 w-4"/>Protected Owner</span>:null}</div>)}</div>}
    </section>
  </main>;
}
