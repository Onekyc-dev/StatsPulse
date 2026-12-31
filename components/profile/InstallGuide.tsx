"use client";

import { useEffect, useState } from "react";
import { Download, Share, Smartphone } from "lucide-react";

export function InstallGuide(){
 const [ios,setIos]=useState(false);const [standalone,setStandalone]=useState(false);
 useEffect(()=>{const ua=navigator.userAgent;setIos(/iPhone|iPad|iPod/.test(ua));setStandalone(window.matchMedia("(display-mode: standalone)").matches||(navigator as Navigator&{standalone?:boolean}).standalone===true);},[]);
 if(standalone)return <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-emerald-800"><Smartphone size={18}/> StatsPulse is installed</div><p className="mt-1 text-xs text-emerald-700">You are using the installed app experience.</p></section>;
 return <section className="rounded-2xl border border-gray-200 bg-white p-4"><div className="flex items-center gap-2"><Download size={19} className="text-[#E53935]"/><h2 className="font-semibold text-gray-900">Install StatsPulse on your phone</h2></div><p className="mt-1 text-xs text-gray-500">Add StatsPulse to your Home Screen for quick, app-like access.</p>{ios?<ol className="mt-3 space-y-2 text-sm text-gray-700"><li className="flex gap-2"><Share size={16} className="mt-0.5 shrink-0 text-[#E53935]"/>1. In Safari, tap the Share button.</li><li>2. Choose “Add to Home Screen”.</li><li>3. Tap “Add” to finish installation.</li></ol>:<ol className="mt-3 space-y-2 text-sm text-gray-700"><li>1. Open StatsPulse in Chrome.</li><li>2. Tap the browser menu and choose “Install app” or “Add to Home screen”.</li><li>3. Confirm installation.</li></ol>}<p className="mt-3 text-[11px] leading-5 text-gray-400">For iPhone push notifications, open the installed Home Screen app and allow notifications when prompted. Availability depends on iOS version and permission settings.</p></section>;
}
