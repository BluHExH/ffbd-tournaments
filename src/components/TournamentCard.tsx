"use client";

import { useState } from "react";
import Link from "next/link";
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
type Participant = { id?: string; display_name?: string; team_name?: string | null; slot_number?: number | null; status?: string };
type Prize = { place: string; amount: number };
type Penalty = { offense?: { en?: string; bn?: string }; action?: { en?: string; bn?: string } };
type PlacementPoint = { place: number; points: number };

export default function TournamentCard({ tournament: t, className, fluid = false }: Props) {
  const { lang, t: tr } = useLanguage();
  const [panel, setPanel] = useState<"rules" | "prizes" | "players" | "room" | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState<string[]>([]);
  const [rules, setRules] = useState<string[]>([]);
  const [bannedItems, setBannedItems] = useState<string[]>([]);
  const [penalties, setPenalties] = useState<Penalty[]>([]);
  const [placementPoints, setPlacementPoints] = useState<PlacementPoint[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [room, setRoom] = useState<{ room_id: string | null; room_password: string | null } | null>(null);
  const title = lang === "bn" ? t.titleBn || t.title : t.title;
  const slotsLeft = Math.max(0, t.slots - t.slotsFilled);
  const isFull = t.slotsFilled >= t.slots;
  const date = new Date(t.startAt).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" });

  async function togglePanel(next: "rules" | "prizes" | "players" | "room") {
    if (panel === next) { setPanel(null); return; }
    setPanel(next);
    if (loaded.includes(next)) return;
    setLoading(true);
    try {
      const db = createClient();
      if (next === "rules" || next === "prizes") {
        const { data, error } = await db.from("tournament_content").select("rules,rules_bn,banned_items,banned_items_bn,penalties,placement_points,prizes").eq("tournament_id", t.id).maybeSingle();
        if (error) throw error;
        if (next === "rules") {
          const raw = lang === "bn" ? data?.rules_bn : data?.rules;
          setRules(Array.isArray(raw) ? raw.map(String) : []);
          const banned = lang === "bn" ? data?.banned_items_bn : data?.banned_items;
          setBannedItems(Array.isArray(banned) ? banned.map(String) : []);
          setPenalties(Array.isArray(data?.penalties) ? data.penalties as Penalty[] : []);
          setPlacementPoints(Array.isArray(data?.placement_points) ? data.placement_points as PlacementPoint[] : []);
        } else {
          const raw = data?.prizes;
          setPrizes(Array.isArray(raw) ? raw as Prize[] : []);
        }
      } else if (next === "players") {
        const { data, error } = await db.rpc("get_public_tournament_roster", { p_tournament_id: t.id });
        if (error) throw error;
        setParticipants((data || []) as Participant[]);
      } else {
        const { data, error } = await db.rpc("get_my_tournament_room_credentials", { p_tournament_id: t.id });
        if (error) throw error;
        setRoom((data?.[0] || null) as { room_id: string | null; room_password: string | null } | null);
      }
      setLoaded((old) => [...old, next]);
    } catch {
      setLoaded((old) => old.filter((item) => item !== next));
    } finally {
      setLoading(false);
    }
  }

  return (
    <article className={cn("group overflow-hidden rounded-2xl border border-white/10 bg-[#101B2D] shadow-[0_12px_32px_rgba(0,0,0,.20)] transition-all duration-300 hover:border-[#FF5C00]/50", fluid ? "w-full" : "min-w-[280px] w-[280px] sm:min-w-[320px] sm:w-[320px] shrink-0", className)}>
      <button type="button" onClick={() => void togglePanel("rules")} aria-label={"Show rules for " + title} className="block w-full text-left">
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
      </button>

      <div className="grid grid-cols-3 gap-2 p-3 sm:p-4">
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Total Prize</p><p className="mt-1 truncate text-sm font-extrabold text-white">{formatBDT(t.prizePool)}</p></div>
        <div className="min-w-0 rounded-xl border border-emerald-400/20 bg-emerald-400/[.06] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Entry Fee</p><p className="mt-1 truncate text-sm font-extrabold text-emerald-300">{formatBDT(t.entryFee)}</p></div>
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center"><p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Per Kill</p><p className="mt-1 truncate text-sm font-extrabold text-white">{formatBDT(t.perKillReward ?? 0)}</p></div>
      </div>

      <div className="grid grid-cols-2 gap-2 px-3 sm:px-4">
        <button type="button" onClick={() => void togglePanel("prizes")} className="rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3 text-left">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-200/75"><Trophy className="h-3.5 w-3.5" /> Prize Pool</div>
          <p className="text-lg font-extrabold text-amber-300">{formatBDT(t.prizePool)}</p><p className="mt-0.5 text-[9px] text-white/40">Prize distribution</p>
        </button>
        <button type="button" onClick={() => void togglePanel("room")} className="rounded-xl border border-white/10 bg-white/[.035] p-3 text-left">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-white/65"><KeyRound className="h-3.5 w-3.5" /> Room ID &amp; Password</div>
          <p className="text-sm font-bold text-white">View Room Details</p><p className="mt-1 text-[9px] text-white/40">Eligible players only</p>
        </button>
      </div>

      <div className="grid grid-cols-[1fr_1.15fr_auto] items-center gap-2 p-3 sm:p-4">
        <button type="button" onClick={() => void togglePanel("players")} className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2 text-left">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45"><Users className="h-3 w-3" /> Booked Slots</div>
          <p className="mt-1 text-sm font-extrabold text-white">{t.slotsFilled}/{t.slots}</p><p className="truncate text-[9px] text-white/40">{isFull ? "Tournament Full" : slotsLeft + " slots left"}</p>
        </button>
        <div className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45"><Clock3 className="h-3 w-3" /> Live Countdown</div>
          <CountdownTimer target={t.startAt} className="mt-1 block text-sm font-extrabold tabular-nums text-[#FF9A66]" />
        </div>
        <Link href={"/tournaments/" + t.slug} className="rounded-xl bg-[#FF5C00] px-3 py-3 text-xs font-extrabold text-white">{isFull || t.status === "ended" ? "View" : tr("common.register")}</Link>
      </div>

      {panel && <section className="border-t border-white/10 bg-black/20 p-4">
        <div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-extrabold text-white">{panel === "rules" ? "Tournament Rules" : panel === "prizes" ? "Prize Distribution" : panel === "players" ? "Booked Players" : "Room Credentials"}</h4><button type="button" onClick={() => setPanel(null)} className="text-xs text-white/50">Close</button></div>
        {loading ? <p className="text-xs text-white/50">Loading...</p> : panel === "rules" ? (<div>{rules.length ? <ol className="list-decimal space-y-2 pl-5 text-xs text-white/75">{rules.map((rule, index) => <li key={index}>{rule}</li>)}</ol> : <p className="text-xs text-white/45">Rules have not been added yet.</p>}{bannedItems.length > 0 && <div className="mt-4"><h5 className="mb-2 text-xs font-bold text-red-300">Banned Items</h5><ul className="list-disc space-y-1 pl-5 text-xs text-white/70">{bannedItems.map((item,index)=><li key={index}>{item}</li>)}</ul></div>}{penalties.length > 0 && <div className="mt-4"><h5 className="mb-2 text-xs font-bold text-white">Penalties</h5><div className="space-y-1">{penalties.map((row,index)=><div key={index} className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-xs"><span className="text-white/75">{row.offense?.[lang] || row.offense?.en || "—"}</span><b className="text-[#FF9A66]">{row.action?.[lang] || row.action?.en || "—"}</b></div>)}</div></div>}{placementPoints.length > 0 && <div className="mt-4"><h5 className="mb-2 text-xs font-bold text-white">Placement Points</h5><div className="grid grid-cols-3 gap-2">{placementPoints.map((row,index)=><div key={index} className="rounded-lg bg-white/5 p-2 text-center text-xs"><span className="text-white/45">#{row.place}</span><b className="block text-white">{row.points} pts</b></div>)}</div></div>}</div>) : panel === "prizes" ? (prizes.length ? <div className="space-y-2">{prizes.map((prize, index) => <div key={index} className="flex justify-between rounded-lg bg-white/5 px-3 py-2 text-xs text-white"><span>{prize.place}</span><b>{formatBDT(Number(prize.amount) || 0)}</b></div>)}</div> : <p className="text-xs text-white/45">Prize distribution has not been added yet.</p>) : panel === "players" ? (participants.length ? <div className="space-y-2">{participants.map((player, index) => <div key={player.id || index} className="flex justify-between gap-3 rounded-lg bg-white/5 px-3 py-2 text-xs text-white"><span>{player.slot_number ? "Slot " + player.slot_number + " · " : ""}{player.display_name || player.team_name || "Player"}</span><span className="text-white/45">{player.status || "Booked"}</span></div>)}</div> : <p className="text-xs text-white/45">No booked players are available to display.</p>) : <div className="grid grid-cols-2 gap-2 text-xs"><div className="rounded-lg bg-white/5 p-3"><p className="text-white/40">Room ID</p><b className="break-all text-white">{room?.room_id || "Locked"}</b></div><div className="rounded-lg bg-white/5 p-3"><p className="text-white/40">Password</p><b className="break-all text-white">{room?.room_password || "Locked"}</b></div></div>}
      </section>}
    </article>
  );
}
