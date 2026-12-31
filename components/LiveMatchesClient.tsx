"use client";

import { useEffect, useState } from "react";
import { FixtureCard } from "@/components/FixtureCard";
import type { Match } from "@/lib/types";

type Snap = { id: number; status: "LIVE" | "FT" | "UPCOMING" | "OFF"; home: number | null; away: number | null };

export function LiveMatchesClient({ matches }: { matches: Match[] }) {
  const [live, setLive] = useState<Snap[]>([]);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        // Discover the provider's complete live list on every poll. Do not limit
        // discovery to fixtures that the database has already labelled LIVE:
        // a delayed fixture sync must not hide an otherwise live match.
        const ids = matches.map((match) => match.id).slice(0, 50);
        const response = await fetch(`/api/live?ids=${ids.join(",")}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Live feed unavailable");
        const data = await response.json() as { matches?: Snap[] };
        if (active) setLive((data.matches ?? []).filter((item) => item.status === "LIVE"));
      } catch {
        // Keep the last successful live snapshot on transient network errors.
      } finally {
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

  const byId = new Map(live.map((item) => [item.id, item]));
  const visible = matches.flatMap((match) => {
    const snap = byId.get(match.id);
    if (!snap) return [];
    return [{
      ...match,
      status: "LIVE" as const,
      score: snap.home !== null && snap.away !== null
        ? { home: snap.home, away: snap.away }
        : match.score
    }];
  });

  if (!checked) return <div className="card mt-6 px-6 py-10 text-center text-sm text-white/55">Checking live scores…</div>;
  if (visible.length === 0) {
    return (
      <div className="card mt-6 px-6 py-10 text-center">
        <p className="font-semibold text-white">No matches are live right now.</p>
        <p className="mt-1 text-sm text-white/50">This page checks the provider's complete live feed automatically every 10 seconds.</p>
      </div>
    );
  }
  return <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visible.map((match) => <FixtureCard key={match.id} match={match} />)}</div>;
}
