"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Play, Volume2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

const events = [
 {key:"goal",label:"Goal",tone:"stadium-pulse"},
 {key:"match_start",label:"Match start",tone:"kickoff"},
 {key:"penalty",label:"Penalty",tone:"quick-alert"},
 {key:"lineup",label:"Confirmed lineup",tone:"gentle"},
 {key:"red_card",label:"Red card",tone:"quick-alert"},
 {key:"half_time",label:"Half-time",tone:"gentle"},
 {key:"full_time",label:"Full-time",tone:"stadium-pulse"},
 {key:"reminder",label:"Match reminder",tone:"kickoff"}
] as const;
const choices=[{id:"stadium-pulse",name:"Stadium Pulse"},{id:"kickoff",name:"Kickoff"},{id:"quick-alert",name:"Quick Alert"},{id:"gentle",name:"Gentle"},{id:"silent",name:"Silent"}];

function preview(tone:string){
 if(tone==="silent"||typeof window==="undefined")return;
 const Ctx=window.AudioContext||(window as unknown as {webkitAudioContext:new()=>AudioContext}).webkitAudioContext;
 const ctx=new Ctx(); const notes=tone==="stadium-pulse"?[520,740,980]:tone==="kickoff"?[440,660]:tone==="quick-alert"?[880,660,880]:[440];
 notes.forEach((hz,i)=>{const osc=ctx.createOscillator();const gain=ctx.createGain();osc.type=tone==="gentle"?"sine":"triangle";osc.frequency.value=hz;gain.gain.setValueAtTime(0.0001,ctx.currentTime+i*.16);gain.gain.exponentialRampToValueAtTime(.12,ctx.currentTime+i*.16+.025);gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+i*.16+.14);osc.connect(gain);gain.connect(ctx.destination);osc.start(ctx.currentTime+i*.16);osc.stop(ctx.currentTime+i*.16+.16);});
 window.setTimeout(()=>void ctx.close(),1000);
}

export function NotificationSoundStudio(){
 const [sounds,setSounds]=useState<Record<string,string>>({});
 const [enabled,setEnabled]=useState<Record<string,boolean>>({});
 const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");
 useEffect(()=>{let active=true;async function load(){try{const db=createClient();const {data:{user}}=await db.auth.getUser();if(!user){if(active)setMessage("Sign in to sync notification preferences across devices.");return;}const {data,error}=await db.from("notification_preferences").select("*").eq("user_id",user.id).maybeSingle();if(error)throw error;if(active){setSounds(data?.sounds||{});setEnabled({goal:data?.goals_enabled??true,match_start:data?.match_start_enabled??true,penalty:data?.penalty_enabled??true,lineup:data?.lineup_enabled??true,red_card:data?.red_card_enabled??true,half_time:data?.half_time_enabled??true,full_time:data?.full_time_enabled??true});}}catch(e){if(active)setMessage(e instanceof Error?e.message:"Could not load sound preferences.");}}void load();return()=>{active=false}},[]);
 async function save(nextSounds=sounds,nextEnabled=enabled){setBusy(true);setMessage("");try{const db=createClient();const {data:{user}}=await db.auth.getUser();if(!user)throw new Error("Sign in to save these preferences.");const payload={user_id:user.id,sounds:nextSounds,goals_enabled:nextEnabled.goal??true,match_start_enabled:nextEnabled.match_start??true,penalty_enabled:nextEnabled.penalty??true,lineup_enabled:nextEnabled.lineup??true,red_card_enabled:nextEnabled.red_card??true,half_time_enabled:nextEnabled.half_time??true,full_time_enabled:nextEnabled.full_time??true,updated_at:new Date().toISOString()};const {error}=await db.from("notification_preferences").upsert(payload,{onConflict:"user_id"});if(error)throw error;setMessage("Notification preferences saved.");}catch(e){setMessage(e instanceof Error?e.message:"Could not save preferences.");}finally{setBusy(false);}}
 return <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5"><div className="flex items-center gap-2"><Volume2 className="text-[#E53935]" size={20}/><div><h2 className="font-semibold text-gray-900">Notification Sound Studio</h2><p className="text-xs text-gray-500">Choose a different sound for each match event.</p></div></div><div className="mt-4 space-y-3">{events.map(item=><div key={item.key} className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-gray-100 pb-3 last:border-0"><div><div className="text-sm font-semibold text-gray-800">{item.label}</div><label className="mt-1 flex items-center gap-2 text-xs text-gray-500"><input type="checkbox" checked={enabled[item.key]??true} onChange={e=>{const next={...enabled,[item.key]:e.target.checked};setEnabled(next);void save(sounds,next);}}/> Enable alert</label></div><div className="flex items-center gap-2"><select aria-label={item.label+" sound"} value={sounds[item.key]||item.tone} onChange={e=>{const next={...sounds,[item.key]:e.target.value};setSounds(next);void save(next);}} className="max-w-[145px] rounded-lg border border-gray-200 bg-white px-2 py-2 text-xs text-gray-700">{choices.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><button type="button" aria-label={"Preview "+item.label+" sound"} onClick={()=>preview(sounds[item.key]||item.tone)} className="rounded-lg border border-gray-200 p-2 text-gray-600"><Play size={15}/></button></div></div>)}</div><p role="status" className="mt-3 text-xs text-gray-500">{busy?"Saving…":message}</p><p className="mt-2 text-[11px] leading-5 text-gray-400">Previews use original generated tones. Actual push delivery and background sound depend on browser and device support.</p></section>;
}
