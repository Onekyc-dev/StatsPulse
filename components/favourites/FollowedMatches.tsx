"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, LoaderCircle, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Row = { id:number; kickoff:string; status:string; home_score:number|null; away_score:number|null; home_team_id:number; away_team_id:number; league_id:number };
type Team = {id:number;name:string};
type League = {id:number;name:string};
type Reminder = {fixture_id:number;minutes_before:number};

export function FollowedMatches() {
 const [rows,setRows]=useState<Array<{f:Row;home:string;away:string;league:string;reason:string;reminders:number[]}>>([]);
 const [loading,setLoading]=useState(true); const [error,setError]=useState("");
 useEffect(()=>{let alive=true; async function run(){
  try {
   const db=createClient(); const {data:{user}}=await db.auth.getUser();
   let teamIds:number[]=[]; let reminders:Reminder[]=[];
   try{teamIds=JSON.parse(localStorage.getItem("statspulse-favourite-team-ids")||"[]");}catch{}
   try{reminders=JSON.parse(localStorage.getItem("statspulse-match-reminders")||"[]");}catch{}
   if(user){
    const [a,b]=await Promise.all([db.from("team_favourites").select("team_id"),db.from("match_reminders").select("fixture_id,minutes_before").eq("enabled",true)]);
    if(a.error)throw a.error;if(b.error)throw b.error;
    teamIds=Array.from(new Set([...teamIds,...(a.data||[]).map(x=>x.team_id)]));
    reminders=[...reminders,...(b.data||[])];
   }
   const [t,l]=await Promise.all([db.from("teams").select("id,name"),db.from("leagues").select("id,name")]);
   if(t.error)throw t.error;if(l.error)throw l.error;
   const teams=new Map((t.data as Team[]).map(x=>[x.id,x.name]));const leagues=new Map((l.data as League[]).map(x=>[x.id,x.name]));
   let matches:Row[]=[];
   if(teamIds.length){const {data,error}=await db.from("fixtures").select("id,kickoff,status,home_score,away_score,home_team_id,away_team_id,league_id").or("home_team_id.in.("+teamIds.join(",")+"),away_team_id.in.("+teamIds.join(",")+")").order("kickoff",{ascending:true}).limit(300);if(error)throw error;matches=(data||[]) as Row[];}
   const ids=Array.from(new Set(reminders.map(x=>x.fixture_id)));
   if(ids.length){const {data,error}=await db.from("fixtures").select("id,kickoff,status,home_score,away_score,home_team_id,away_team_id,league_id").in("id",ids);if(error)throw error;for(const f of (data||[]) as Row[])if(!matches.some(x=>x.id===f.id))matches.push(f);}
   const result=matches.map(f=>{const alarm=reminders.filter(r=>r.fixture_id===f.id).map(r=>r.minutes_before);const followed=teamIds.includes(f.home_team_id)||teamIds.includes(f.away_team_id);return {f,home:teams.get(f.home_team_id)||"Home",away:teams.get(f.away_team_id)||"Away",league:leagues.get(f.league_id)||"Football",reason:followed&&alarm.length?"Favourite team · Alarm set":followed?"Favourite team":"Alarm set",reminders:alarm};}).sort((a,b)=>a.f.kickoff.localeCompare(b.f.kickoff));
   if(alive)setRows(result);
  }catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load your matches.");}
  finally{if(alive)setLoading(false);}
 } void run();return()=>{alive=false};},[]);
 if(loading)return <div className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-500"><LoaderCircle size={16} className="animate-spin"/> Loading your matches…</div>;
 if(error)return <p role="status" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>;
 if(!rows.length)return <div className="rounded-2xl border border-gray-200 bg-white p-6 text-center"><Star className="mx-auto text-[#E53935]" size={25}/><h2 className="mt-3 font-semibold">Your match list is empty</h2><p className="mt-1 text-sm text-gray-500">Follow a team or set an alarm on a match to see it here.</p><Link href="/matches" className="mt-4 inline-flex rounded-xl bg-[#E53935] px-4 py-2 text-sm font-bold text-white">Explore matches</Link></div>;
 return <section className="space-y-3">{rows.map(({f,home,away,league,reason,reminders})=><Link key={f.id} href={"/match/"+f.id} className="block rounded-2xl border border-gray-200 bg-white p-4 hover:border-[#E53935]/40"><div className="flex justify-between gap-2 text-xs text-gray-500"><span>{league}</span><span>{new Date(f.kickoff).toLocaleString()}</span></div><div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm font-bold"><span>{home}</span><span>{f.home_score??"—"} : {f.away_score??"—"}</span><span className="text-right">{away}</span></div><div className="mt-3 flex flex-wrap gap-2"><span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-[#E53935]">{reason}</span>{reminders.map(n=><span key={n} className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-1 text-[11px] text-gray-600"><CalendarClock size={12}/>{n} min</span>)}</div></Link>)}</section>;
}
