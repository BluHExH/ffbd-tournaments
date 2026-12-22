"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import TournamentCard from "@/components/TournamentCard";
import SectionHeading from "@/components/SectionHeading";
import { useLanguage } from "@/context/LanguageContext";
import { createClient } from "@/lib/supabase/client";
import { mapRowToTournament, type TournamentRow } from "@/types/tournament";
import type { Tournament } from "@/types/tournament";
import { BRAND } from "@/lib/brand";


export default function TournamentsPage() {
  const { t } = useLanguage();
  const [search, setSearch] = useState("");
  const [visible, setVisible] = useState(6);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [loadError, setLoadError] = useState(false);\n  const [selectedCategory, setSelectedCategory] = useState<string>("all");\n  const [categoryImages, setCategoryImages] = useState<Record<string,string>>({});\n  const categories = [{id:"br_match",label:"BR MATCH"},{id:"clash_squad",label:"CLASH SQUAD"},{id:"lone_wolf",label:"LONE WOLF"},{id:"cs_1v1_2v2",label:"CS 1V1 / 2V2"},{id:"lw_headshot",label:"LW HEADSHOT"},{id:"cs_headshot",label:"CS HEADSHOT"}];

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    supabase.from("tournaments").select("*").eq("is_hidden", false).is("deleted_at", null).order("start_at", { ascending: true }).then(({ data, error }) => {
      if (!active) return;
      if (error) setLoadError(true);
      else setTournaments((data ?? []).map((row) => mapRowToTournament(row as TournamentRow)));
    });
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => {
    let list = [...tournaments];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (x) =>
          x.title.toLowerCase().includes(q) ||
          x.titleBn.includes(q) ||
          x.mode.toLowerCase().includes(q) ||
          x.map.toLowerCase().includes(q)
      );
    }
    return list;
  }, [tournaments, search, selectedCategory]);

  const shown = filtered.slice(0, visible);

  const reset = () => {
    setSearch("");
    setVisible(6);
  };

  return (
    <>
      <Navbar />
      <main>
        <section className="relative pt-24 pb-12 overflow-hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={BRAND.cover} alt="" className="absolute inset-0 w-full h-full object-cover" aria-hidden />
          <div className="absolute inset-0 bg-[#0B1221]/80" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B1221]/40 to-[#0B1221]" />
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6">
            <SectionHeading
              title={t("tournaments.title")}
              subtitle={t("tournaments.subtitle")}
              light
              align="left"
              className="mb-0"
            />
          </div>
        </section>

        <section className="section-dark py-8 md:py-12 min-h-[50vh]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="mb-6">
              <input type="search" value={search} onChange={(e) => { setSearch(e.target.value); setVisible(6); }} placeholder={t("tournaments.search")} className="w-full rounded-xl bg-white/5 border border-white/10 px-4 py-2.5 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-[#FF5C00]/50" />
            </div>

            <p className="text-white/50 text-sm mb-5">
              <span className="text-white font-semibold">{filtered.length}</span> tournaments <button type="button" onClick={() => setSelectedCategory("all")} className="ml-2 text-xs font-bold text-[#FF8A50]">SHOW ALL</button>
            </p>

            {loadError ? (
              <div className="py-16 text-center text-sm text-red-300">Unable to load tournaments. Please refresh the page.</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-16">
                <p className="text-white/60 mb-4">{t("tournaments.empty")}</p>
                <button type="button" onClick={reset} className="btn btn-primary">
                  {t("tournaments.reset")}
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {shown.map((tour) => (
                    <TournamentCard key={tour.id} tournament={tour} fluid />
                  ))}
                </div>
                {visible < filtered.length && (
                  <div className="mt-10 text-center">
                    <button
                      type="button"
                      onClick={() => setVisible((v) => v + 6)}
                      className="btn btn-secondary"
                    >
                      {t("tournaments.loadMore")}
                    </button>
                  </div>
                )}
              </>
            )}

            <div className="mt-12 text-center">
              <Link href="/" className="text-sm font-semibold text-[#FF5C00] hover:text-[#FF7A33]">
                ← Home
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
