"use client";

import Link from "next/link";
import { Users, Swords, MapPin } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { formatBDT, cn } from "@/lib/utils";
import { BRAND } from "@/lib/brand";
import LiveBadge from "./LiveBadge";
import PrizeBadge from "./PrizeBadge";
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
  const title = lang === "bn" ? t.titleBn : t.title;
  const slotsLeft = Math.max(0, t.slots - t.slotsFilled);
  const isFree = t.entryFee === 0;
  const isFull = t.slotsFilled >= t.slots;
  const coverSrc = t.cover || BRAND.cover;
  const uid =
    t.uid ||
    `#FF${String(t.id.replace(/\D/g, "") || "0").padStart(3, "0")}`;

  return (
    <article
      className={cn(
        "card-dark flex flex-col overflow-hidden group hover:border-[#FF5C00]/40 transition-all duration-300",
        fluid
          ? "w-full"
          : "min-w-[260px] w-[260px] sm:min-w-[280px] sm:w-[300px] shrink-0",
        className
      )}
    >
      <Link
        href={`/tournaments/${t.slug}`}
        className="block relative h-36 sm:h-40 overflow-hidden bg-[#0B1221]"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={coverSrc}
          alt={title}
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1221]/95 via-[#0B1221]/40 to-transparent" />

        <div className="absolute top-2.5 right-2.5 z-10">
          <span className="px-2 py-0.5 rounded-md text-[10px] sm:text-[11px] font-mono font-bold tracking-wide bg-black/55 text-[#FF5C00] border border-[#FF5C00]/40 backdrop-blur-sm">
            {uid}
          </span>
        </div>

        <div className="absolute top-2.5 left-2.5 flex gap-1.5 flex-wrap max-w-[68%]">
          {t.status === "live" && <LiveBadge />}
          {t.status === "ended" && (
            <span className="px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wide bg-slate-500/30 text-slate-300 border border-slate-500/40">
              {tr("common.ended")}
            </span>
          )}
          <span
            className={cn(
              "px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wide",
              isFree
                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                : "bg-amber-500/20 text-amber-400 border border-amber-500/30"
            )}
          >
            {isFree ? tr("common.free") : tr("common.paid")}
          </span>
        </div>

        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex justify-between items-end gap-2">
          <div className="flex gap-1 flex-wrap min-w-0">
            <span className="text-[10px] sm:text-xs font-semibold text-white/90 bg-black/40 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md backdrop-blur-sm">
              {t.mode}
            </span>
            {t.map && (
              <span className="text-[10px] sm:text-xs font-semibold text-white/80 bg-black/40 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md backdrop-blur-sm flex items-center gap-1">
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate max-w-[4.5rem] sm:max-w-none">{t.map}</span>
              </span>
            )}
          </div>
          {t.status !== "ended" && (
            <CountdownTimer
              target={t.startAt}
              compact
              className="text-white bg-black/50 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-md backdrop-blur-sm text-[10px] sm:text-xs shrink-0"
            />
          )}
        </div>
      </Link>

      <div className="p-3 sm:p-4 flex flex-col flex-1 gap-2.5 sm:gap-3 min-w-0">
        <Link href={`/tournaments/${t.slug}`} className="min-w-0">
          <h3 className="font-heading text-base sm:text-lg font-bold text-white leading-tight line-clamp-2 group-hover:text-[#FF5C00] transition-colors">
            {title}
          </h3>
        </Link>
        <p className="text-[10px] sm:text-[11px] font-mono text-white/40 -mt-1">{uid}</p>

        <div className="flex items-center justify-between text-xs sm:text-sm gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-white/60 min-w-0">
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{formatBDT(t.prizePool)}</span>
          </div>
          <div className="flex items-center gap-1.5 text-white/60 shrink-0">
            <Users className="w-3.5 h-3.5" />
            <span>
              {isFull ? "Full" : `${slotsLeft} ${tr("common.slots")}`}
            </span>
          </div>
        </div>

        <div className="mt-auto pt-1.5 sm:pt-2 flex flex-wrap items-center justify-between gap-2 min-w-0">
          <PrizeBadge amount={t.prizePool} />
          <Link
            href={`/tournaments/${t.slug}`}
            className="btn btn-primary text-xs sm:text-sm h-9 sm:h-10 px-3 sm:px-4 min-w-0 flex-1"
          >
            {t.status === "ended" ? "View" : tr("common.register")}
          </Link>
        </div>
      </div>
    </article>
  );
}
