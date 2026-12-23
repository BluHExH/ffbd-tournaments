"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Loader2 } from "lucide-react";
import type { TournamentMode, TournamentStatus, MapName, TournamentCategory } from "@/types/tournament";

export type TournamentFormData = {
  id?: string;
  uid: string;
  slug: string;
  title: string;
  titleBn: string;
  mode: TournamentMode;
  category: TournamentCategory;
  entryFee: number;
  prizePool: number;
  perKillReward: number;
  slots: number;
  status: TournamentStatus;
  startAt: string;
  cover: string;
  region: string;
  map: MapName;
  description: string;
  descriptionBn: string;
  roomId: string;
  roomPassword: string;
  roomVisible: boolean;
  isHidden: boolean;
  prizes?: { place: string; amount: number }[];
  rulesBn: string;
  rulesEn: string;
  bannedItems: string;
  bannedItemsBn: string;
  penaltiesJson: string;
  placementPointsJson: string;
  scheduleJson: string;
  organizerNote: string;
  organizerNoteBn: string;
};

const MODES: TournamentMode[] = ["Solo", "Duo", "Squad"];
const CATEGORIES: { value: TournamentCategory; label: string }[] = [
  { value: "br_match", label: "BR MATCH" },
  { value: "clash_squad", label: "CLASH SQUAD" },
  { value: "lone_wolf", label: "LONE WOLF" },
  { value: "cs_1v1_2v2", label: "CS 1V1 / 2V2" },
  { value: "lw_headshot", label: "LW HEADSHOT" },
  { value: "cs_headshot", label: "CS HEADSHOT" },
];
const STATUSES: TournamentStatus[] = ["upcoming", "live", "ended"];
const MAPS: MapName[] = ["Bermuda", "Purgatory", "Kalahari", "Alpine"];

function slugify(text: string) {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .trim();
}

function toLocalDatetimeValue(iso: string) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const offset = d.getTimezoneOffset();
  const local = new Date(d.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

export function TournamentForm({
  initial,
  mode,
}: {
  initial?: Partial<TournamentFormData>;
  mode: "create" | "edit";
}) {
  const router = useRouter();
  const supabase = createClient();

  const [form, setForm] = useState<TournamentFormData>({
    uid: initial?.uid || "",
    slug: initial?.slug || "",
    title: initial?.title || "",
    titleBn: initial?.titleBn || "",
    mode: initial?.mode || "Squad",
    category: initial?.category || "br_match",
    entryFee: initial?.entryFee ?? 0,
    prizePool: initial?.prizePool ?? 0,
    perKillReward: initial?.perKillReward ?? 0,
    slots: initial?.slots ?? 48,
    status: initial?.status || "upcoming",
    startAt: initial?.startAt || new Date(Date.now() + 86400000).toISOString(),
    cover: initial?.cover || "",
    region: initial?.region || "BD",
    map: initial?.map || "Bermuda",
    description: initial?.description || "",
    descriptionBn: initial?.descriptionBn || "",
    roomId: initial?.roomId || "",
    roomPassword: initial?.roomPassword || "",
    roomVisible: initial?.roomVisible ?? false,
    isHidden: initial?.isHidden ?? false,
    rulesBn: initial?.rulesBn || "",
    rulesEn: initial?.rulesEn || "",
    bannedItems: initial?.bannedItems || "",
    bannedItemsBn: initial?.bannedItemsBn || "",
    penaltiesJson: initial?.penaltiesJson || "[]",
    placementPointsJson: initial?.placementPointsJson || "[]",
    scheduleJson: initial?.scheduleJson || "[]",
    organizerNote: initial?.organizerNote || "",
    organizerNoteBn: initial?.organizerNoteBn || "",
  });

  const [prizeRows,setPrizeRows]=useState<{place:string;amount:number}[]>(initial?.prizes ?? [{place:"1st Place",amount:0}]);
  const [penaltyRows,setPenaltyRows]=useState<{offense:{en:string;bn:string};action:{en:string;bn:string}}[]>(()=>{
    try { const parsed=JSON.parse(initial?.penaltiesJson||"[]"); return Array.isArray(parsed)?parsed:[]; } catch { return []; }
  });
  const [placementRows,setPlacementRows]=useState<{place:number;points:number}[]>(()=>{
    try { const parsed=JSON.parse(initial?.placementPointsJson||"[]"); return Array.isArray(parsed)?parsed:[]; } catch { return []; }
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function update<K extends keyof TournamentFormData>(
    key: K,
    value: TournamentFormData[K]
  ) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "title" && mode === "create") {
        next.slug = slugify(String(value));
      }
      // Reopening an ended tournament by moving its start time into the
      // future should also restore Upcoming status, otherwise every client
      // correctly keeps registration closed for an "ended" tournament.
      if (
        key === "startAt" &&
        mode === "edit" &&
        initial?.status === "ended" &&
        prev.status === "ended" &&
        new Date(String(value)).getTime() > Date.now()
      ) {
        next.status = "upcoming";
      }
      return next;
    });
  }


  function updatePenalty(index:number, section:"offense"|"action", language:"en"|"bn", value:string) {
    const next=penaltyRows.map((row,i)=>i===index?{...row,[section]:{...row[section],[language]:value}}:row);
    setPenaltyRows(next);
    update("penaltiesJson",JSON.stringify(next));
  }
  function addPenalty() {
    const next=[...penaltyRows,{offense:{en:"",bn:""},action:{en:"",bn:""}}];
    setPenaltyRows(next);
    update("penaltiesJson",JSON.stringify(next));
  }
  function removePenalty(index:number) {
    const next=penaltyRows.filter((_,i)=>i!==index);
    setPenaltyRows(next);
    update("penaltiesJson",JSON.stringify(next));
  }

  function updatePlacement(index:number,key:"place"|"points",value:number) { const next=placementRows.map((row,i)=>i===index?{...row,[key]:value}:row); setPlacementRows(next); update("placementPointsJson",JSON.stringify(next)); }
  function addPlacement() { const next=[...placementRows,{place:placementRows.length+1,points:0}]; setPlacementRows(next); update("placementPointsJson",JSON.stringify(next)); }
  function removePlacement(index:number) { const next=placementRows.filter((_,i)=>i!==index); setPlacementRows(next); update("placementPointsJson",JSON.stringify(next)); }
  function validate(): string | null {
    if (!form.uid.trim() || !form.slug.trim() || !form.title.trim() || !form.titleBn.trim()) {
      return "UID, slug, and titles are required.";
    }
    if (
      !Number.isInteger(form.entryFee) ||
      !Number.isInteger(form.prizePool) ||
      !Number.isInteger(form.perKillReward) ||
      form.perKillReward < 0 ||
      form.entryFee < 0 ||
      form.prizePool < 0
    ) {
      return "Entry fee, prize pool and per-kill reward must be whole, non-negative BDT amounts.";
    }
    if (!Number.isInteger(form.slots) || form.slots < 1) {
      return "Slots must be at least 1.";
    }

    if (!form.startAt || Number.isNaN(new Date(form.startAt).getTime())) {
      return "Invalid start date/time.";
    }
    try {
      for (const [label, value] of [["Penalties", form.penaltiesJson], ["Placement points", form.placementPointsJson], ["Match schedule", form.scheduleJson]] as const) {
        const parsed = JSON.parse(value || "[]");
        if (!Array.isArray(parsed)) return label + " must be a JSON array.";
      }
    } catch {
      return "Penalties, placement points and match schedule must contain valid JSON arrays.";
    }
    if (prizeRows.some(row=>!row.place.trim()||!Number.isInteger(row.amount)||row.amount<0)) return "Every prize position needs a label and a whole non-negative amount.";
    if (penaltyRows.some(row=>(!row.offense.en.trim()&&!row.offense.bn.trim())||(!row.action.en.trim()&&!row.action.bn.trim()))) return "Every penalty needs a violation and a penalty description in English or Bangla.";
    if (placementRows.some(row=>!Number.isInteger(row.place)||row.place<1||!Number.isInteger(row.points)||row.points<0)) return "Placement positions must be positive whole numbers and points must be non-negative whole numbers.";
    return null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const validationError = validate();
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }

    const payload = {
      uid: form.uid.trim(),
      slug: form.slug.trim(),
      title: form.title.trim(),
      title_bn: form.titleBn.trim(),
      mode: form.mode,
      category: form.category,
      entry_fee: Number(form.entryFee) || 0,
      prize_pool: Number(form.prizePool) || 0,
      per_kill_reward: Number(form.perKillReward) || 0,
      slots: Number(form.slots) || 0,
      status: form.status,
      start_at: new Date(form.startAt).toISOString(),
      cover: form.cover.trim() || null,
      region: form.region.trim() || "BD",
      map: form.map,
      description: form.description.trim() || null,
      description_bn: form.descriptionBn.trim() || null,
      is_hidden: form.isHidden,
    };

    try {
      let tournamentId = initial?.id;

      if (mode === "create") {
        const { data: created, error: insertError } = await supabase
          .from("tournaments")
          .insert({ ...payload, slots_filled: 0 })
          .select("id")
          .single();

        if (insertError || !created) {
          setError(insertError?.message || "Failed to create tournament.");
          setLoading(false);
          return;
        }
        tournamentId = created.id;
      } else {
        const { error: updateError } = await supabase
          .from("tournaments")
          .update(payload)
          .eq("id", initial?.id);

        if (updateError) {
          setError(updateError.message);
          setLoading(false);
          return;
        }
      }

      if (tournamentId) {
        const { error: credError } = await supabase
          .from("tournament_room_credentials")
          .upsert(
            {
              tournament_id: tournamentId,
              room_id: form.roomId.trim() || null,
              room_password: form.roomPassword.trim() || null,
              is_visible: form.roomVisible,
            },
            { onConflict: "tournament_id" }
          );

        if (credError) {
          setError("Tournament saved, but room credentials failed: " + credError.message);
          setLoading(false);
          return;
        }
      }

      if(tournamentId){
        const contentPayload={
          tournament_id:tournamentId,
          prizes:prizeRows,
          rules:form.rulesEn.split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean),
          rules_bn:form.rulesBn.split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean),
          banned_items:form.bannedItems.split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean),
          banned_items_bn:form.bannedItemsBn.split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean),
          penalties:JSON.parse(form.penaltiesJson||"[]"),
          placement_points:JSON.parse(form.placementPointsJson||"[]"),
          schedule:JSON.parse(form.scheduleJson||"[]"),
          organizer_note:form.organizerNote.trim()||null,
          organizer_note_bn:form.organizerNoteBn.trim()||null,
        };
        const contentSave=await supabase.from("tournament_content").upsert(contentPayload,{onConflict:"tournament_id"});
        if(contentSave.error){setError("Tournament saved, but tournament content failed: "+contentSave.error.message);setLoading(false);return;}
      }

      router.push("/admin/tournaments");
      router.refresh();
    } catch {
      setError("Something went wrong. Try again.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
      <Section title="Basic Info">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="UID" required hint="e.g. #FF001">
            <input required value={form.uid} onChange={(e) => update("uid", e.target.value)} className={inputCls} placeholder="#FF001" />
          </Field>
          <Field label="Slug" required hint="URL path">
            <input required value={form.slug} onChange={(e) => update("slug", e.target.value)} className={inputCls} placeholder="night-squad-championship" />
          </Field>
        </div>
        <Field label="Title (English)" required>
          <input required value={form.title} onChange={(e) => update("title", e.target.value)} className={inputCls} placeholder="Night Squad Championship" />
        </Field>
        <Field label="Title (Bangla)" required>
          <input required value={form.titleBn} onChange={(e) => update("titleBn", e.target.value)} className={inputCls} placeholder="নাইট স্কোয়াড চ্যাম্পিয়নশিপ" />
        </Field>
      </Section>

      <Section title="Tournament Settings">
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Field label="Tournament Category">
            <select value={form.category} onChange={(e) => update("category", e.target.value as TournamentCategory)} className={inputCls}>
              {CATEGORIES.map((category) => (<option key={category.value} value={category.value}>{category.label}</option>))}
            </select>
          </Field>
          <Field label="Mode">
            <select value={form.mode} onChange={(e) => update("mode", e.target.value as TournamentMode)} className={inputCls}>
              {MODES.map((m) => (<option key={m} value={m}>{m}</option>))}
            </select>
          </Field>
          <Field label="Map">
            <select value={form.map} onChange={(e) => update("map", e.target.value as MapName)} className={inputCls}>
              {MAPS.map((m) => (<option key={m} value={m}>{m}</option>))}
            </select>
          </Field>
          <Field label="Status">
            <select value={form.status} onChange={(e) => update("status", e.target.value as TournamentStatus)} className={inputCls}>
              {STATUSES.map((s) => (<option key={s} value={s}>{s}</option>))}
            </select>
            {initial?.status === "ended" ? (
              <p className="mt-1 text-xs text-amber-300">
                Moving the start time to a future date automatically reopens this tournament as Upcoming.
              </p>
            ) : null}
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Entry Fee — Per Player (BDT)" hint="Set the fee for one player. Team total is calculated automatically by selected player count.">
            <input type="text" inputMode="numeric" pattern="[0-9]*" min={0} step={1} value={Number.isNaN(form.entryFee) ? "" : form.entryFee} onChange={(e) => update("entryFee", e.target.value === "" ? Number.NaN : Number(e.target.value))} className={inputCls} />
          </Field>
          <Field label="Total Prize / Prize Pool (BDT)" hint="Same amount shown on tournament card">
            <input type="text" inputMode="numeric" pattern="[0-9]*" min={0} step={1} value={Number.isNaN(form.prizePool) ? "" : form.prizePool} onChange={(e) => update("prizePool", e.target.value === "" ? Number.NaN : Number(e.target.value))} className={inputCls} />
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Per Kill Reward (BDT)">
            <input type="text" inputMode="numeric" pattern="[0-9]*" min={0} step={1} value={Number.isNaN(form.perKillReward) ? "" : form.perKillReward} onChange={(e) => update("perKillReward", e.target.value === "" ? Number.NaN : Number(e.target.value))} className={inputCls} />
          </Field>
          <Field label="Total Slots">
            <input type="text" inputMode="numeric" pattern="[0-9]*" min={1} value={Number.isNaN(form.slots) ? "" : form.slots} onChange={(e) => update("slots", e.target.value === "" ? Number.NaN : Number(e.target.value))} className={inputCls} />
          </Field>

        </div>
        <Field label="Start Date and Time" required>
          <input type="datetime-local" required value={toLocalDatetimeValue(form.startAt)} onChange={(e) => {
              const value = e.target.value;
              update(
                "startAt",
                value && !Number.isNaN(new Date(value).getTime())
                  ? new Date(value).toISOString()
                  : ""
              );
            }} className={inputCls} />
        </Field>
      </Section>

      <Section title="Prize Distribution — Position Based">
        <p className="text-xs leading-5 text-white/45">Add prize positions and amounts. These rows appear in the Prize Pool popup; no individual winner assignment is required. The distribution can be higher or lower than the total prize pool.</p>
        <div className="space-y-3">
          {prizeRows.map((row,index)=><div key={index} className="grid grid-cols-[1fr_120px_auto] items-end gap-2">
            <Field label={index===0?"Position label":`Position ${index+1}`}>
              <input value={row.place} onChange={e=>setPrizeRows(rows=>rows.map((item,i)=>i===index?{...item,place:e.target.value}:item))} className={inputCls} placeholder="1st Place"/>
            </Field>
            <Field label="Amount (BDT)">
              <input type="text" inputMode="numeric" pattern="[0-9]*" min={0} step={1} value={Number.isNaN(row.amount) ? "" : row.amount} onChange={e=>setPrizeRows(rows=>rows.map((item,i)=>i===index?{...item,amount:e.target.value===""?Number.NaN:Number(e.target.value)}:item))} className={inputCls}/>
            </Field>
            <button type="button" disabled={prizeRows.length===1} onClick={()=>setPrizeRows(rows=>rows.filter((_,i)=>i!==index))} className="h-10 rounded-lg border border-red-400/20 px-3 text-xs font-bold text-red-300 disabled:opacity-30">Remove</button>
          </div>)}
        </div>
        <button type="button" onClick={()=>setPrizeRows(rows=>[...rows,{place:`Position ${rows.length+1}`,amount:0}])} className="h-10 rounded-lg border border-[#FF5C00]/30 bg-[#FF5C00]/10 px-4 text-xs font-bold text-[#FF9A66]">+ Add Prize Position</button>
        <p className="text-xs text-white/55">Distributed: ৳{prizeRows.reduce((sum,row)=>sum+(Number(row.amount)||0),0).toLocaleString("en-BD")} / ৳{form.prizePool.toLocaleString("en-BD")}</p>
      </Section>

      

      <Section title="Tournament Rules, Banned Items & Penalties">
        <Field label="Rules — English (one per line)"><textarea value={form.rulesEn} onChange={e=>update("rulesEn",e.target.value)} className={inputCls+" min-h-[110px] resize-y"} rows={5}/></Field>
        <Field label="Rules — Bangla (one per line)"><textarea value={form.rulesBn} onChange={e=>update("rulesBn",e.target.value)} className={inputCls+" min-h-[110px] resize-y"} rows={5}/></Field>
        <Field label="Banned Items — English (one per line)"><textarea value={form.bannedItems} onChange={e=>update("bannedItems",e.target.value)} className={inputCls+" min-h-[90px] resize-y"} rows={4}/></Field>
        <Field label="Banned Items — Bangla (one per line)"><textarea value={form.bannedItemsBn} onChange={e=>update("bannedItemsBn",e.target.value)} className={inputCls+" min-h-[90px] resize-y"} rows={4}/></Field>
        
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-medium text-white/50">Penalty rules</span>
            <button type="button" onClick={addPenalty} className="h-9 rounded-lg border border-[#FF5C00]/30 bg-[#FF5C00]/10 px-3 text-xs font-bold text-[#FF9A66]">+ Add Penalty</button>
          </div>
          {penaltyRows.map((row,index)=><div key={index} className="rounded-xl border border-white/10 bg-white/[0.025] p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white/65">Penalty {index+1}</span>
              <button type="button" onClick={()=>removePenalty(index)} className="rounded-lg border border-red-400/20 px-3 py-1.5 text-xs text-red-300">Remove</button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Violation — English"><input value={row.offense.en||""} onChange={e=>updatePenalty(index,"offense","en",e.target.value)} className={inputCls} placeholder="Cheating / Hack use"/></Field>
              <Field label="Violation — Bangla"><input value={row.offense.bn||""} onChange={e=>updatePenalty(index,"offense","bn",e.target.value)} className={inputCls} placeholder="চিট / হ্যাক ব্যবহার"/></Field>
              <Field label="Penalty — English"><input value={row.action.en||""} onChange={e=>updatePenalty(index,"action","en",e.target.value)} className={inputCls} placeholder="Disqualification"/></Field>
              <Field label="Penalty — Bangla"><input value={row.action.bn||""} onChange={e=>updatePenalty(index,"action","bn",e.target.value)} className={inputCls} placeholder="অযোগ্য ঘোষণা"/></Field>
            </div>
          </div>)}
          {penaltyRows.length===0?<p className="rounded-lg border border-dashed border-white/10 p-4 text-center text-xs text-white/35">No penalties added yet.</p>:null}
        </div>
        <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium text-white/50">Placement points</span><button type="button" onClick={addPlacement} className="h-9 rounded-lg border border-[#FF5C00]/30 bg-[#FF5C00]/10 px-3 text-xs font-bold text-[#FF9A66]">+ Add Position</button></div>{placementRows.map((row,index)=><div key={index} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-3"><Field label="Position"><input type="text" inputMode="numeric" pattern="[0-9]*" min={1} step={1} value={Number.isNaN(row.place) ? "" : row.place} onChange={e=>updatePlacement(index,"place",e.target.value===""?Number.NaN:Number(e.target.value))} className={inputCls}/></Field><Field label="Points"><input type="text" inputMode="numeric" pattern="[0-9]*" min={0} step={1} value={Number.isNaN(row.points) ? "" : row.points} onChange={e=>updatePlacement(index,"points",e.target.value===""?Number.NaN:Number(e.target.value))} className={inputCls}/></Field><button type="button" onClick={()=>removePlacement(index)} className="h-10 rounded-lg border border-red-400/20 px-3 text-xs text-red-300">Remove</button></div>)}{placementRows.length===0?<p className="rounded-lg border border-dashed border-white/10 p-4 text-center text-xs text-white/35">No placement points added yet.</p>:null}</div>
        <Field label="Match Schedule (JSON array)"><textarea value={form.scheduleJson} onChange={e=>update("scheduleJson",e.target.value)} className={inputCls+" min-h-[100px] resize-y font-mono"} rows={4} placeholder='[{"match":1,"map":"Bermuda","time":"2026-12-21T15:00:00+06:00","status":"scheduled"}]'/></Field>
        <Field label="Organizer Note — English"><textarea value={form.organizerNote} onChange={e=>update("organizerNote",e.target.value)} className={inputCls+" min-h-[70px] resize-y"} rows={3}/></Field>
        <Field label="Organizer Note — Bangla"><textarea value={form.organizerNoteBn} onChange={e=>update("organizerNoteBn",e.target.value)} className={inputCls+" min-h-[70px] resize-y"} rows={3}/></Field>
      </Section>

      <Section title="Room Details (admin only)">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Room ID">
            <input value={form.roomId} onChange={(e) => update("roomId", e.target.value)} className={inputCls} placeholder="18695130" autoComplete="off" />
          </Field>
          <Field label="Room Password">
            <input value={form.roomPassword} onChange={(e) => update("roomPassword", e.target.value)} className={inputCls} placeholder="2569" autoComplete="off" />
          </Field>
        </div>
        <label className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-3 text-sm text-white/75">
          <input type="checkbox" checked={form.roomVisible} onChange={(e) => update("roomVisible", e.target.checked)} className="h-4 w-4 accent-[#FF5C00]" />
          <span><span className="block font-semibold text-white">Show Room ID & Password to confirmed players</span><span className="mt-0.5 block text-xs text-white/40">Off থাকলে কোনো player credentials দেখতে পাবে না। On করলে শুধু এই tournament-এর confirmed player দেখতে পারবে।</span></span>
        </label>
      </Section>

      <Section title="Extra">
        <label className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-3 text-sm text-white/75">
          <input type="checkbox" checked={form.isHidden} onChange={(e) => update("isHidden", e.target.checked)} className="h-4 w-4 accent-[#FF5C00]" />
          <span><span className="block font-semibold text-white">Hide tournament from players</span><span className="mt-0.5 block text-xs text-white/40">Hidden tournaments remain in Admin Panel and existing player match history.</span></span>
        </label>
        <Field label="Cover Image URL">
          <input value={form.cover} onChange={(e) => update("cover", e.target.value)} className={inputCls} placeholder="https://..." />
        </Field>
        <Field label="Description (English)">
          <textarea value={form.description} onChange={(e) => update("description", e.target.value)} className={inputCls + " min-h-[80px] resize-y"} rows={3} />
        </Field>
        <Field label="Description (Bangla)">
          <textarea value={form.descriptionBn} onChange={(e) => update("descriptionBn", e.target.value)} className={inputCls + " min-h-[80px] resize-y"} rows={3} />
        </Field>
      </Section>

      {error && (
        <p className="text-sm text-red-400 bg-red-400/10 border border-red-400/20 rounded-lg px-3 py-2">{error}</p>
      )}

      <div className="flex items-center gap-3 pt-2">
        <button type="submit" disabled={loading} className="h-11 px-6 rounded-xl bg-gradient-to-r from-[#FF5C00] to-[#FF8A00] text-white font-heading font-semibold text-sm hover:opacity-95 active:scale-[0.98] transition disabled:opacity-60 flex items-center gap-2">
          {loading ? (<><Loader2 className="w-4 h-4 animate-spin" />Saving...</>) : mode === "create" ? "Create Tournament" : "Save Changes"}
        </button>
        <button type="button" onClick={() => router.back()} className="h-11 px-4 rounded-xl text-sm text-white/50 hover:text-white hover:bg-white/5 transition">Cancel</button>
      </div>
    </form>
  );
}

const inputCls =
  "w-full h-10 px-3 rounded-lg bg-white/5 border border-white/10 text-white text-sm placeholder:text-white/25 focus:outline-none focus:border-[#FF5C00]/50 focus:ring-1 focus:ring-[#FF5C00]/30 transition";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4 sm:p-5 space-y-4">
      <h3 className="font-heading font-semibold text-sm text-white/80">{title}</h3>
      {children}
    </div>
  );
}

function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-xs font-medium text-white/50 mb-1.5">
        {label}
        {required && <span className="text-[#FF5C00]">*</span>}
        {hint && <span className="text-white/25 font-normal normal-case">({hint})</span>}
      </label>
      {children}
    </div>
  );
}
