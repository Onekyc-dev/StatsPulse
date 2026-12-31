"use client";

import { useEffect, useState } from "react";
import { Bell, CheckCheck, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Notice={id:number;event_type:string;title:string;body:string;created_at:string;read_at:string|null};
export function NotificationInbox(){
 const [rows,setRows]=useState<Notice[]>([]);const [loading,setLoading]=useState(true);const [message,setMessage]=useState("");
 useEffect(()=>{let active=true;async function load(){try{const db=createClient();const {data:{user}}=await db.auth.getUser();if(!user){if(active)setMessage("Sign in to see notifications synced across your devices.");return;}const {data,error}=await db.from("user_notifications").select("id,event_type,title,body,created_at,read_at").order("created_at",{ascending:false}).limit(100);if(error)throw error;if(active)setRows((data||[]) as Notice[]);}catch(e){if(active)setMessage(e instanceof Error?e.message:"Could not load notifications.");}finally{if(active)setLoading(false);}}void load();return()=>{active=false}},[]);
 async function markAll(){const db=createClient();const now=new Date().toISOString();const {error}=await db.from("user_notifications").update({read_at:now}).is("read_at",null);if(error){setMessage(error.message);return;}setRows(old=>old.map(x=>({...x,read_at:x.read_at||now})));setMessage("All notifications marked as read.");}
 if(loading)return <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-500"><LoaderCircle size={16} className="animate-spin"/> Loading notifications…</div>;
 return <section className="space-y-3">{rows.length>0&&<div className="flex justify-end"><button onClick={()=>void markAll()} className="inline-flex items-center gap-2 text-xs font-semibold text-[#E53935]"><CheckCheck size={15}/> Mark all as read</button></div>}{message&&<p role="status" className="text-xs text-gray-500">{message}</p>}{rows.length===0?<div className="rounded-2xl border border-gray-200 bg-white p-6 text-center"><Bell className="mx-auto text-gray-300" size={25}/><h2 className="mt-3 text-sm font-semibold text-gray-800">Nothing to report yet</h2><p className="mt-1 text-xs text-gray-500">Your match alerts will appear here.</p></div>:rows.map(n=><article key={n.id} className={"rounded-xl border p-4 "+(n.read_at?"border-gray-200 bg-white":"border-red-200 bg-red-50/50")}><div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-semibold text-gray-900">{n.title}</h3><p className="mt-1 text-sm text-gray-600">{n.body}</p></div>{!n.read_at&&<span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#E53935]"/>}</div><p className="mt-2 text-[11px] text-gray-400">{new Date(n.created_at).toLocaleString()}</p></article>)}</section>;
}
