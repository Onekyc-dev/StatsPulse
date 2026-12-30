import type { Metadata } from "next";
import { Radio } from "lucide-react";
import { DataNotice } from "@/components/DataNotice";
import { LiveMatchesClient } from "@/components/LiveMatchesClient";
import { loadMatches } from "@/lib/db";

export const metadata: Metadata = { title: "Live matches" };
export const dynamic = "force-dynamic";

export default async function LivePage() {
  const { matches, error } = await loadMatches(1, 1, undefined, undefined, { lightweight: true });
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
      <h1 className="flex items-center gap-3 font-display text-3xl font-extrabold tracking-tight">
        <Radio size={29} className="text-loss" />
        Live matches
      </h1>
      <p className="mb-6 mt-1 text-sm text-white/55">Live scores and match updates across the Premier League.</p>
      {error ? <DataNotice error={error} /> : <LiveMatchesClient matches={matches} />}
    </main>
  );
}
