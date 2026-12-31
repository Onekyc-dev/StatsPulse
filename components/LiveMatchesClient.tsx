"use client";

import { useEffect, useState } from "react";
import { Crest } from "@/components/Crest";

type LiveItem = {
  id: number;
  home_team: string;
  away_team: string;
  home_team_id: number | null;
  away_team_id: number | null;
  competition: string;
  event_date: string | null;
  round_number: number | null;
  snap: {
    status: "LIVE" | "FT" | "UPCOMING" | "OFF";
    minute: number | null;
    label: string;
    home: number | null;
    away: number | null;
  };
};

export function LiveMatchesClient() {
  const [live, setLive] = useState<LiveItem[]>([]);
  const [checked, setChecked] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let busy = false;
    const refresh = async () => {
      if (busy) return;
      busy = true;
      try {
        // No database fixture IDs are supplied: the provider's global live
        // feed independently discovers every live event across competitions.
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) throw new Error("Live feed unavailable");
        const data = await response.json() as { liveMatches?: LiveItem[] };
        if (active) {
          setLive((data.liveMatches ?? []).filter((item) => item.snap.status === "LIVE"));
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        busy = false;
        if (active) setChecked(true);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  if (!checked) {
    return <div className="card mt-6 px-6 py-10 text-center text-sm text-white/55">Checking live scores…</div>;
  }

  if (live.length === 0) {
    return (
      <div className="card mt-6 px-6 py-10 text-center">
        <p className="font-semibold text-white">{failed ? "Live scores are temporarily unavailable." : "No matches are live right now."}</p>
        <p className="mt-1 text-sm text-white/50">
          {failed ? "StatsPulse will retry automatically." : "The provider's live feed is checked automatically every 10 seconds."}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {live.map((match) => (
        <article key={match.id} className="card overflow-hidden p-4">
          <div className="flex items-center justify-between gap-3 text-[11px] text-white/50">
            <span className="truncate">{match.competition}</span>
            <span className="inline-flex shrink-0 items-center gap-1.5 font-bold text-win">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-win" />
              {match.snap.label || "LIVE"}
            </span>
          </div>
          <div className="mt-5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
            <div className="flex min-w-0 flex-col items-center gap-2 text-center">
              <Crest short={match.home_team.slice(0, 3).toUpperCase()} color="#5b6b73" size={34} teamId={match.home_team_id ?? undefined} name={match.home_team} />
              <span className="w-full truncate text-xs font-semibold sm:text-sm">{match.home_team}</span>
            </div>
            <div className="px-1 font-display text-2xl font-extrabold leading-none tabular-nums sm:text-3xl">
              {match.snap.home ?? "–"}–{match.snap.away ?? "–"}
            </div>
            <div className="flex min-w-0 flex-col items-center gap-2 text-center">
              <Crest short={match.away_team.slice(0, 3).toUpperCase()} color="#5b6b73" size={34} teamId={match.away_team_id ?? undefined} name={match.away_team} />
              <span className="w-full truncate text-xs font-semibold sm:text-sm">{match.away_team}</span>
            </div>
          </div>
          {match.round_number ? <p className="mt-4 text-center text-[11px] text-white/40">Matchday {match.round_number}</p> : null}
        </article>
      ))}
    </div>
  );
}
