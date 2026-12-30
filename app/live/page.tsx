import type { Metadata } from "next";
import { Radio } from "lucide-react";
import { DataNotice } from "@/components/DataNotice";
import { FixtureCard } from "@/components/FixtureCard";
import { loadMatches } from "@/lib/db";

export const metadata: Metadata = { title: "Live matches" };
export const dynamic = "force-dynamic";

export default async function LivePage() {
  // Load the current match window, then show only fixtures whose provider status
  // currently resolves to LIVE. The shared score poller updates their cards.
  const { matches, error } = await loadMatches(1, 1, undefined, undefined, { lightweight: true });
  const live = matches.filter((match) => match.status === "LIVE");

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight">
        <Radio size={29} className="text-loss" />
        Live matches
      </h1>
      <p className="mb-6 mt-1 text-sm text-white/55">Live scores and match updates across the Premier League.</p>
      {error ? (
        <DataNotice error={error} />
      ) : live.length ? (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {live.map((match) => <FixtureCard key={match.id} match={match} />)}
        </div>
      ) : (
        <div className="card mt-6 px-6 py-10 text-center">
          <p className="font-semibold text-white">No matches are live right now.</p>
          <p className="mt-1 text-sm text-white/50">Upcoming fixtures and completed results are available on the Matches page.</p>
        </div>
      )}
    </main>
  );
}
