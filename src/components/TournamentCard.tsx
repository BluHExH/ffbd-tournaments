"use client";

import Link from "next/link";
import { CalendarDays, Clock3, KeyRound, Trophy, Users } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { formatBDT, cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import LiveBadge from "./LiveBadge";
import CountdownTimer from "./CountdownTimer";

type TournamentCardData = {
  id: string;
  uid?: string;
  slug: string;
  title: string;
  titleBn?: string;
  mode: string;
  entryFee: number;
  prizePool: number;
  slots: number;
  slotsFilled: number;
  status: string;
  startAt: string;
  cover?: string;
  map?: string;
};

interface Props {
  tournament: TournamentCardData;
  className?: string;
  fluid?: boolean;
}

export default function TournamentCard({
  tournament: t,
  className,
  fluid = false,
}: Props) {
  const { lang, t: tr } = useLanguage();
  const title = lang === "bn" ? t.titleBn || t.title : t.title;
  const slotsLeft = Math.max(0, t.slots - t.slotsFilled);
  const isFree = t.entryFee === 0;
  const isFull = t.slotsFilled >= t.slots;
  const coverSrc = t.cover || BRAND.cover;
  const href = `/tournaments/${t.slug}`;
  const date = new Date(t.startAt).toLocaleString(
    lang === "bn" ? "bn-BD" : "en-GB",
    { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" }
  );

  return (
    <Link
      href={href}
      className={cn(
        "group block overflow-hidden rounded-2xl border border-white/10 bg-[#101B2D] shadow-[0_12px_32px_rgba(0,0,0,.20)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[#FF5C00]/50 hover:shadow-[0_18px_38px_rgba(0,0,0,.28)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF5C00]",
        fluid
          ? "w-full"
          : "min-w-[280px] w-[280px] sm:min-w-[320px] sm:w-[320px] shrink-0",
        className
      )}
      aria-label={`${title}, ${t.mode}, ${date}`}
    >
      <div className="flex gap-3 border-b border-white/10 p-3 sm:p-4">
        <div className="relative h-[104px] w-[104px] shrink-0 overflow-hidden rounded-xl bg-[#0B1221] sm:h-[116px] sm:w-[116px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverSrc}
            alt={title}
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/65 to-transparent" />
          {t.status === "live" && <div className="absolute bottom-2 left-2"><LiveBadge /></div>}
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
          <div className="flex items-start justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#FF9A66]">Room Name</span>
            {t.status === "live" && <span className="rounded-md bg-red-500/15 px-2 py-1 text-[9px] font-extrabold text-red-300">● LIVE ON YOUTUBE</span> }
            {t.status === "ended" ? (
              <span className="rounded-full bg-slate-500/20 px-2 py-1 text-[9px] font-bold uppercase text-slate-300">Ended</span>
            ) : t.status === "upcoming" ? (
              <span className="rounded-full bg-sky-500/15 px-2 py-1 text-[9px] font-bold uppercase text-sky-300">Upcoming</span>
            ) : null}
          </div>
          <h3 className="line-clamp-2 font-heading text-lg font-extrabold leading-tight text-white sm:text-xl">{t.mode}</h3>
          <div className="flex flex-col gap-1 text-xs text-white/65"><span className="text-[9px] font-bold uppercase tracking-[.14em] text-white/40">Room Date</span><div className="flex items-start gap-1.5">
            <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#FF8A50]" />
            <span className="min-w-0">{date}</span>
            </div>
          </div>
          <p className="truncate text-[10px] text-white/35">{title}</p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 p-3 sm:p-4">
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center">
          <p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Total Price</p>
          <p className="mt-1 truncate text-sm font-extrabold text-white">{isFree ? "৳0" : formatBDT(t.entryFee)}</p>
        </div>
        <div className="min-w-0 rounded-xl border border-emerald-400/20 bg-emerald-400/[.06] px-2 py-3 text-center">
          <p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Entry Free</p>
          <p className="mt-1 truncate text-sm font-extrabold text-emerald-300">{isFree ? "FREE" : "PAID"}</p>
        </div>
        <div className="min-w-0 rounded-xl border border-white/10 bg-white/[.035] px-2 py-3 text-center">
          <p className="text-[9px] font-bold uppercase tracking-wide text-white/45">Per Kill</p>
          <p className="mt-1 truncate text-sm font-extrabold text-white">+1 Point</p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 px-3 sm:px-4">
        <div className="rounded-xl border border-amber-400/20 bg-amber-400/[.06] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-amber-200/75">
            <Trophy className="h-3.5 w-3.5" /> Prize Pool
          </div>
          <p className="text-lg font-extrabold text-amber-300">{formatBDT(t.prizePool)}</p>
          <p className="mt-0.5 text-[9px] text-white/40">Tap to view prize distribution</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[.035] p-3">
          <div className="mb-1 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-white/65">
            <KeyRound className="h-3.5 w-3.5" /> Room ID &amp; Password
          </div>
          <p className="text-sm font-bold text-white">View Room Details</p>
          <p className="mt-1 text-[9px] text-white/40">Available according to room access</p>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1.15fr_auto] items-center gap-2 p-3 sm:p-4">
        <div className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45">
            <Users className="h-3 w-3" /> Booked Slots
          </div>
          <p className="mt-1 text-sm font-extrabold text-white">{t.slotsFilled}/{t.slots}</p>
          <p className="truncate text-[9px] text-white/40">{isFull ? "Tournament Full" : `${slotsLeft} slots left`}</p>
        </div>
        <div className="min-w-0 rounded-xl bg-white/[.045] px-2.5 py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wide text-white/45">
            <Clock3 className="h-3 w-3" /> Starts In
          </div>
          {t.status === "ended" ? (
            <p className="mt-1 text-xs font-bold text-white/65">Tournament Ended</p>
          ) : (
            <CountdownTimer target={t.startAt} className="mt-1 block text-sm font-extrabold tabular-nums text-[#FF9A66]" />
          )}
        </div>
        <span className="rounded-xl bg-[#FF5C00] px-3 py-3 text-xs font-extrabold text-white shadow-lg shadow-orange-950/30 transition-colors group-hover:bg-[#FF7833]">
          {isFull || t.status === "ended" ? "View" : tr("common.register")}
        </span>
      </div>
    </Link>
  );
}
