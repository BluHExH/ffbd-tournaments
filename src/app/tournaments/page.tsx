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
  const [loadError, setLoadError] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [categoryImages, setCategoryImages] = useState<Record<string,string>>({});
  const categories = [{id:"br_match",label:"BR MATCH"},{id:"clash_squad",label:"CLASH SQUAD"},{id:"lone_wolf",label:"LONE WOLF"},{id:"cs_1v1_2v2",label:"CS 1V1 / 2V2"},{id:"lw_headshot",label:"LW HEADSHOT"},{id:"cs_headshot",label:"CS HEADSHOT"}];

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const refreshCategoryImages = async () => {
      const { data, error } = await supabase.from("website_settings").select("key,value").in("key", ["category_image_br_match","category_image_clash_squad","category_image_lone_wolf","category_image_cs_1v1_2v2","category_image_lw_headshot","category_image_cs_headshot"]);
      if (active && !error) setCategoryImages(Object.fromEntries((data ?? []).map((row) => [row.key.replace("category_image_", ""), row.value])));
    };
    void refreshCategoryImages();
    window.addEventListener("focus", refreshCategoryImages);
    supabase.from("tournaments").select("*").eq("is_hidden", false).is("deleted_at", null).order("start_at", { ascending: true }).then(({ data, error }) => {
      if (!active) return;
      if (error) setLoadError(true);
      else setTournaments((data ?? []).map((row) => mapRowToTournament(row as TournamentRow)));
    });
    return () => { active = false; window.removeEventListener("focus", refreshCategoryImages); };
  }, []);

  const filtered = useMemo(() => {
    let list = [...tournaments];
    if (selectedCategory !== "all") list = list.filter((x) => x.category === selectedCategory);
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
    setSelectedCategory("all");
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
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {categories.map((category) => (
                <button key={category.id} type="button" onClick={() => { setSelectedCategory(selectedCategory === category.id ? "all" : category.id); setVisible(6); }} className={`group relative h-28 overflow-hidden rounded-xl border text-left transition ${selectedCategory === category.id ? "border-[#FF7130] ring-2 ring-[#FF7130]/30" : "border-white/10 hover:border-[#FF7130]/60"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={categoryImages[category.id] || BRAND.cover} alt={category.label} className="absolute inset-0 h-full w-full object-cover transition group-hover:scale-105" />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-black/10" />
                  <span className="absolute bottom-3 left-3 right-2 text-xs font-extrabold tracking-wide text-white">{category.label}</span>
                </button>
              ))}
            </div>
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
