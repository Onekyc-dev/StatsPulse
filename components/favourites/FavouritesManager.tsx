"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, LoaderCircle, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type League = { id: number; name: string; country: string; tier: number; color: string };

export function FavouritesManager() {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createClient();
        const [{ data: { user } }, leagueResponse] = await Promise.all([
          supabase.auth.getUser(),
          fetch("/api/leagues", { cache: "no-store" })
        ]);
        if (!active) return;
        setSignedIn(!!user);
        setUserId(user?.id ?? null);
        const leagueData = await leagueResponse.json() as { leagues?: League[] };
        setLeagues(leagueData.leagues ?? []);
        if (user) {
          const { data, error } = await supabase.from("league_favourites").select("league_id");
          if (error) throw error;
          if (active) setSelected((data ?? []).map((row) => row.league_id as number));
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load favourites.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  const filtered = useMemo(() => leagues.filter((league) => `${league.name} ${league.country}`.toLowerCase().includes(query.toLowerCase())), [leagues, query]);
  const groups = useMemo(() => {
    const map = new Map<string, League[]>();
    for (const league of filtered) map.set(league.country, [...(map.get(league.country) ?? []), league]);
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filtered]);

  async function toggle(leagueId: number) {
    setBusyId(leagueId);
    setMessage("");
    try {
      const supabase = createClient();
      const exists = selected.includes(leagueId);
      if (exists) {
        const { error } = await supabase.from("league_favourites").delete().eq("league_id", leagueId);
        if (error) throw error;
        setSelected((current) => current.filter((id) => id !== leagueId));
      } else {
        const { error } = await supabase.from("league_favourites").insert({ user_id: userId, league_id: leagueId });
        if (error) throw error;
        setSelected((current) => [...current, leagueId]);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update that favourite.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <div className="flex items-center gap-2 rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500"><LoaderCircle className="animate-spin" size={17} /> Loading your competitions…</div>;
  if (!signedIn) return <section className="rounded-2xl border border-gray-200 bg-white p-6"><h2 className="font-semibold text-gray-900">Sign in to save your favourites</h2><p className="mt-2 text-sm leading-6 text-gray-600">Your selected leagues will be stored securely in your StatsPulse account and follow you across devices.</p><Link href="/login" className="mt-4 inline-flex rounded-xl bg-[#E53935] px-4 py-2.5 text-sm font-bold text-white">Sign in or create account</Link></section>;

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-gray-200 bg-white p-4">
        <div className="flex items-center justify-between gap-3"><div><h2 className="font-semibold text-gray-900">Your favourite competitions</h2><p className="mt-1 text-xs text-gray-500">{selected.length} saved · Synced to your account</p></div><Star className="text-[#E53935]" size={21} /></div>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search leagues or countries" className="mt-4 w-full rounded-xl border border-gray-300 px-3 py-3 text-sm outline-none focus:border-[#E53935]" />
      </div>
      {message && <p role="status" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{message}</p>}
      {groups.map(([country, entries]) => (
        <div key={country} className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
          <h3 className="border-b border-gray-100 px-4 py-3 text-sm font-bold text-gray-800">{country}</h3>
          {entries.map((league) => {
            const active = selected.includes(league.id);
            return <button key={league.id} type="button" disabled={busyId === league.id} onClick={() => void toggle(league.id)} aria-pressed={active} className="flex w-full items-center gap-3 border-b border-gray-100 px-4 py-3 text-left last:border-0 hover:bg-gray-50 disabled:opacity-60">
              <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active ? "bg-red-50 text-[#E53935]" : "bg-gray-100 text-gray-400"}`}>{busyId === league.id ? <LoaderCircle size={17} className="animate-spin" /> : active ? <Check size={18} /> : <Star size={17} />}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-gray-900">{league.name}</span><span className="text-xs text-gray-500">Competition</span></span>
              <span className={`text-xs font-semibold ${active ? "text-[#E53935]" : "text-gray-400"}`}>{active ? "Following" : "Follow"}</span>
            </button>;
          })}
        </div>
      ))}
      {filtered.length === 0 && <p className="rounded-xl border border-gray-200 bg-white p-5 text-sm text-gray-500">No matching competitions found.</p>}
    </section>
  );
}
