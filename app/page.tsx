
import { Shield, ShieldAlert, Sparkles } from "lucide-react";
import { DataNotice } from "@/components/DataNotice";
import { HomeContent } from "@/components/HomeContent";
import { loadHomeMatches } from "@/lib/db";
import { loadEnabledLeagues } from "@/lib/leagues";

export const revalidate = 15;

const pillars = [
  {
    icon: ShieldAlert,
    title: "Squad and absences",
    text: "Who is unavailable, straight from the data, for every match.",
  },
  {
    icon: Shield,
    title: "Team stability",
    text: "A transparent score for how settled each side is, coming as lineup history builds.",
  },
  {
    icon: Sparkles,
    title: "Match outlook",
    text: "Probabilities from our own model, stored and locked at kickoff.",
  },
];

export default async function HomePage() {
  const leagues = await loadEnabledLeagues();

  // Shared fixture/team queries keep homepage database round-trips constant as leagues grow.
  const { matches, error } = await loadHomeMatches(3, 10, leagues);

  return (
    <div className="mx-auto max-w-6xl space-y-9 px-4 py-6 sm:px-6 lg:px-8">
      <HomeContent
  matches={matches}
  leagues={leagues}
/>

{matches.length === 0 && <DataNotice error={error} />}

      <section>
        <h2 className="section-title mb-3">
          What sits under every match
        </h2>

        <div className="grid gap-3 md:grid-cols-3">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;

            return (
              <div key={pillar.title} className="panel p-4">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-pulse-500/10 text-pulse-500">
                  <Icon size={18} />
                </span>

                <div className="mt-3 font-display text-[15px] font-bold">
                  {pillar.title}
                </div>

                <p className="mt-1 text-[13px] leading-relaxed text-white/55">
                  {pillar.text}
                </p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
