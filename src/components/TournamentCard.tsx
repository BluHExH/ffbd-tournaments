"use client";

import Link from "next/link";
import { useState } from "react";
import { CalendarDays, Clock3, KeyRound, Trophy, Users } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { formatBDT, cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import CountdownTimer from "./CountdownTimer";
import { createClient } from "@/lib/supabase/client";

type TournamentCardData = {
  id: string; uid?: string; slug: string; title: string; titleBn?: string;
  mode: string; entryFee: number; prizePool: number; perKillReward?: number;
  slots: number; slotsFilled: number; status: string; startAt: string;
  cover?: string; map?: string;
};
type Props = { tournament: TournamentCardData; className?: string; fluid?: boolean };

export default function TournamentCard({ tournament: t, className, fluid = false }: Props) {
  const { lang, t: tr } = useLanguage();
  const title = lang === "bn" ? t.titleBn || t.title : t.title;
  const [modal,setModal]=useState<"prizes"|"room"|"teams"|null>(null);
  const [loading,setLoading]=useState(false),[modalError,setModalError]=useState("");
  const [prizes,setPrizes]=useState<{place:string;amount:number}[]>([]);
  const [room,setRoom]=useState<{room_id:string|null;room_password:string|null}|null>(null);
  const [teams,setTeams]=useState<{id:string;display_name:string;team_name?:string|null;game_uid?:string|null;slot_number?:number|null;status:string}[]>([]);
  const [copied,setCopied]=useState<string|null>(null);
  const openModal=async(kind:"prizes"|"room"|"teams")=>{
    setModal(kind);setLoading(true);setModalError("");
    const db=createClient();
    if(kind==="prizes"){
      const {data,error}=await db.from("tournament_content").select("prizes").eq("tournament_id",t.id).maybeSingle();
      if(error)setModalError(error.message);else setPrizes(Array.isArray(data?.prizes)?data.prizes as {place:string;amount:number}[]:[]);
    }else if(kind==="room"){
      const {data,error}=await db.rpc("get_my_tournament_room_credentials",{p_tournament_id:t.id});
      if(error)setModalError("Room details are available only to eligible confirmed players.");
      else setRoom((data?.[0] as {room_id:string|null;room_password:string|null}|undefined)??null);
    }else{
      const {data,error}=await db.rpc("get_public_tournament_roster",{p_tournament_id:t.id});
      if(error)setModalError(error.message);else setTeams((data??[]) as typeof teams);
    }
    setLoading(false);
  };
  const slotsLeft = Math.max(0, t.slots - t.slotsFilled);
  const isFull = t.slotsFilled >= t.slots;
  const date = new Date(t.startAt).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });

  return (
    <article className={cn("group overflow-hidden rounded-2xl border border-white/10 bg-[#101B2D] shadow-[0_12px_32px_rgba(0,0,0,.20)] transition-all duration-300 hover:border-[#FF5C00]/50", fluid ? "w-full" : "min-w-[280px] w-[280px] sm:min-w-[320px] sm:w-[320px] shrink-0", className)}>
      <div className="block w-full text-left">
        <div className="flex gap-3 border-b border-white/10 p-3 sm:p-4">
          <div className="relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-xl bg-[#0B1221] sm:h-[116px] sm:w-[116px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={t.cover || BRAND.cover} alt={title} className="h-full w-full object-cover" loading="lazy" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/65 to-transparent" />
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 font-heading text-lg font-extrabold leading-tight text-white sm:text-xl">{title}</h3>
              {t.status === "live" && <span className="shrink-0 rounded-md bg-red-500/15 px-2 py-1 text-[9px] font-extrabold text-red-300">● LIVE ON YOUTUBE</span>}
            </div>
            <p className="text-xs text-white/55">{t.mode}{t.map ? " · " + t.map : ""}</p>
            <div className="flex items-start gap-1.5 text-xs text-white/65"><CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF8A50]" /><span>{date}</span></div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 p-3 sm:p-4">
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Total Prize</p><p className="mt-1 truncate text-sm font-extrabold text-white">{formatBDT(t.prizePool)}</p></div>
        <div className="min-w-0 rounded-xl border border-emerald-400/20 bg-emerald-400/[.06] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Entry Fee</p><p className="mt-1 truncate text-sm font-extrabold text-emerald-300">{formatBDT(t.entryFee)}</p></div>
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Per Kill</p><p className="mt-1 truncate text-sm font-extrabold text-white">{formatBDT(t.perKillReward ?? 0)}</p></div>
      </div>
      <div className="grid grid-cols-2 gap-2 px-3 sm:px-4">
        <button type="button" onClick={() => void openModal("prizes")} className="rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3 text-left">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-200/75"><Trophy className="h-3.5 w-3.5" /> Prize Pool</div>
          <p className="text-lg font-extrabold text-amber-300">{formatBDT(t.prizePool)}</p><p className="mt-0.5 text-[9px] text-white/40">Prize distribution</p>
        </button>
        <button type="button" onClick={() => void openModal("room")} className="rounded-xl border-2 border-[#FF7130]/70 bg-[#FF5C00]/15 p-3 text-left shadow-[0_0_18px_rgba(255,92,0,.12)] transition hover:bg-[#FF5C00]/25">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#FFD0B5]"><KeyRound className="h-4 w-4" /> Room ID &amp; Password</div>
          <p className="text-sm font-extrabold text-white">VIEW ROOM DETAILS</p><p className="mt-1 text-[9px] font-semibold text-[#FFD0B5]/80">Tap to view your room credentials</p>
        </button>
      </div>
      <div className="grid grid-cols-[1fr_1.15fr_auto] items-center gap-2 p-3 sm:p-4">
        <button type="button" onClick={() => void openModal("teams")} className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2 text-left">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45"><Users className="h-3 w-3" /> Booked Slots</div>
          <p className="mt-1 text-sm font-extrabold text-white">{t.slotsFilled}/{t.slots}</p><p className="truncate text-[9px] text-white/40">{isFull ? "Tournament Full" : slotsLeft + " slots left"}</p>
        </button>
        <div className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45"><Clock3 className="h-3 w-3" /> Live Countdown</div>
          <CountdownTimer target={t.startAt} className="mt-1 block text-sm font-extrabold tabular-nums text-[#FF9A66]" />
        </div>
        <Link href="/download" aria-disabled={isFull || t.status === "ended"} className={cn("rounded-xl px-3 py-3 text-xs font-extrabold text-white",isFull || t.status === "ended" ? "bg-white/10 text-white/50 pointer-events-none" : "bg-[#FF5C00]")}>{isFull || t.status === "ended" ? "Closed" : tr("common.register")}</Link>
      </div>
      {modal && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-4" role="dialog" aria-modal="true" onClick={() => setModal(null)}>
        <div className="max-h-[82vh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#101B2D] p-5 shadow-2xl" onClick={e => e.stopPropagation()}>
          <div className="mb-4 flex items-center justify-between"><h3 className="text-sm font-extrabold uppercase tracking-wider text-white">{modal === "prizes" ? "Prize Distribution" : modal === "room" ? "Room ID & Password" : "Booked Slots"}</h3><button type="button" onClick={() => setModal(null)} className="rounded-lg px-2 py-1 text-white/60 hover:bg-white/10">✕</button></div>
          {loading ? <p className="py-6 text-center text-sm text-white/60">Loading…</p> : modalError ? <p className="rounded-lg bg-red-400/10 p-3 text-sm text-red-300">{modalError}</p> : modal === "prizes" ? prizes.length ? <div className="space-y-2">{prizes.map((p,i)=><div key={i} className="flex items-center justify-between rounded-xl bg-white/[.05] p-3"><span className="font-semibold text-white">{p.place}</span><span className="font-extrabold text-amber-300">{formatBDT(p.amount)}</span></div>)}</div> : <p className="text-sm text-white/60">Prize distribution has not been published yet.</p> : modal === "room" ? room ? <div className="space-y-4">{(["room_id","room_password"] as const).map(key=><div key={key} className="flex items-center justify-between gap-3 rounded-xl bg-white/[.05] p-3"><div className="min-w-0 flex-1"><p className="text-xs font-bold text-white/45">{key === "room_id" ? "ROOM ID" : "PASSWORD"}</p><p className="mt-1 break-all font-mono text-lg font-bold text-white">{room[key] || "Not published"}</p></div>{room[key] && <button type="button" onClick={() => { void navigator.clipboard.writeText(room[key] as string).then(() => {setCopied(key);window.setTimeout(()=>setCopied(null),1800)}); }} className="shrink-0 rounded-lg border border-white/10 bg-white/10 px-3 py-2 text-xs font-bold text-white">{copied===key ? "Copied!" : "Copy"}</button>}</div>)}</div> : <p className="text-sm text-white/60">Room credentials are not available yet.</p> : teams.length ? <div className="space-y-2">{teams.map((p,i)=><div key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/[.05] p-3"><div className="min-w-0"><p className="truncate text-sm font-bold text-white">{p.slot_number || i+1}. {p.team_name || p.display_name}</p><p className="truncate text-xs text-white/50">{p.display_name}{p.game_uid ? " · UID "+p.game_uid : ""}</p></div><span className="text-[10px] font-bold text-emerald-300">{p.status}</span></div>)}</div> : <p className="text-sm text-white/60">No players have booked slots yet.</p>}
        </div>
      </div>}
    </article>
  );
}
