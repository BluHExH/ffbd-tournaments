"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Squad = { slot:number; teamName:string; iglName:string; player2:string; player3:string; player4:string };
type Settings = { title:string; title_bn:string; tag:string; status:string; start_at:string; prize_pool:number; mode:string; map:string; cover:string|null; squads:Squad[] };
const emptySquads = ():Squad[] => Array.from({length:12},(_,i)=>({slot:i+1,teamName:"",iglName:"",player2:"",player3:"",player4:""}));
const input = "w-full rounded-xl border border-white/10 bg-[#0B1221] px-3 py-2.5 text-sm text-white outline-none focus:border-[#FF7130]";

export default function FeaturedTournamentAdmin() {
  const [db]=useState(()=>createClient());
  const [data,setData]=useState<Settings>({title:"Weekend Grand Squad",title_bn:"Weekend Grand Squad",tag:"SPECIAL",status:"SPECIAL",start_at:new Date().toISOString(),prize_pool:0,mode:"Squad",map:"Bermuda",cover:null,squads:emptySquads()});
  const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[message,setMessage]=useState("");
  useEffect(()=>{let active=true;void db.from("featured_tournament_settings").select("*").eq("id",true).maybeSingle().then(({data:row,error})=>{if(!active)return;if(error)setMessage(error.message);else if(row)setData({...row,squads:Array.isArray(row.squads)?row.squads:emptySquads()});setLoading(false);});return()=>{active=false;};},[db]);
  function patch<K extends keyof Settings>(key:K,value:Settings[K]){setData(old=>({...old,[key]:value}));}
  function patchSquad(index:number,key:keyof Squad,value:string){setData(old=>({...old,squads:old.squads.map((s,i)=>i===index?{...s,[key]:value}:s)}));}
  async function save(){setSaving(true);setMessage("");const {error}=await db.from("featured_tournament_settings").upsert({...data,id:true,tag:"SPECIAL",status:"SPECIAL",updated_at:new Date().toISOString()},{onConflict:"id"});setSaving(false);setMessage(error?"Save failed: "+error.message:"Featured tournament settings saved.");}
  if(loading)return <main className="p-8 text-white/60">Loading featured tournament…</main>;
  return <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
    <p className="text-xs font-bold uppercase tracking-[.2em] text-[#FF7130]">Dedicated management</p>
    <h1 className="mt-2 font-heading text-3xl font-bold text-white">Featured Tournament — Invite Only</h1>
    <p className="mt-2 text-sm text-white/50">Only invited squads entered here will be shown. This tournament is not open for player registration.</p>
    <section className="mt-7 grid gap-4 rounded-2xl border border-white/10 bg-[#121C2E] p-5 sm:grid-cols-2">
      <Field label="Tournament name"><input className={input} value={data.title} onChange={e=>patch("title",e.target.value)}/></Field>
      <Field label="Bangla name"><input className={input} value={data.title_bn} onChange={e=>patch("title_bn",e.target.value)}/></Field>
      <Field label="Start date & time"><input type="datetime-local" className={input} value={data.start_at?new Date(new Date(data.start_at).getTime()-new Date(data.start_at).getTimezoneOffset()*60000).toISOString().slice(0,16):""} onChange={e=>patch("start_at",new Date(e.target.value).toISOString())}/></Field>
      <Field label="Prize pool (BDT)"><input type="number" min="0" className={input} value={data.prize_pool} onChange={e=>patch("prize_pool",Number(e.target.value))}/></Field>
      <Field label="Mode"><input className={input} value={data.mode} onChange={e=>patch("mode",e.target.value)}/></Field>
      <Field label="Map"><input className={input} value={data.map} onChange={e=>patch("map",e.target.value)}/></Field>
      <Field label="Cover image URL"><input className={input} value={data.cover||""} onChange={e=>patch("cover",e.target.value||null)}/></Field>
      <Field label="Special tag"><input className={input} value="SPECIAL" disabled/></Field>
    </section>
    <h2 className="mt-9 text-xl font-bold text-white">12 invited squad slots</h2>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">{data.squads.map((s,i)=><section key={s.slot} className="rounded-2xl border border-white/10 bg-[#121C2E] p-4">
      <h3 className="mb-3 text-sm font-extrabold text-[#FF9A66]">INVITED SQUAD #{s.slot}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Team name"><input className={input} value={s.teamName} onChange={e=>patchSquad(i,"teamName",e.target.value)}/></Field>
        <Field label="IGL name"><input className={input} value={s.iglName} onChange={e=>patchSquad(i,"iglName",e.target.value)}/></Field>
        <Field label="Player 2"><input className={input} value={s.player2} onChange={e=>patchSquad(i,"player2",e.target.value)}/></Field>
        <Field label="Player 3"><input className={input} value={s.player3} onChange={e=>patchSquad(i,"player3",e.target.value)}/></Field>
        <Field label="Player 4"><input className={input} value={s.player4} onChange={e=>patchSquad(i,"player4",e.target.value)}/></Field>
      </div>
    </section>)}</div>
    <div className="sticky bottom-0 mt-6 flex flex-wrap items-center gap-4 border-t border-white/10 bg-[#0B1221]/95 py-4 backdrop-blur"><button disabled={saving} onClick={()=>void save()} className="rounded-xl bg-[#FF5C00] px-6 py-3 text-sm font-bold text-white disabled:opacity-50">{saving?"Saving…":"Save Featured Tournament"}</button>{message&&<p className="text-sm text-white/70">{message}</p>}</div>
  </main>;
}
function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="block text-xs font-semibold text-white/55">{label}<div className="mt-1.5">{children}</div></label>}
