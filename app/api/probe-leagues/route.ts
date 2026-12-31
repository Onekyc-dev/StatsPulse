import { bsdList, type BsdEvent } from "@/lib/bsd";

export const dynamic = "force-dynamic";

type ProviderLeague = { id: number; name: string; country?: string };

export async function GET() {
  try {
    const leagues = await bsdList<ProviderLeague>("/leagues/", 500);
    const lines = [
      `Provider reports ${leagues.length} leagues.`,
      "",
      ...leagues.map((league) =>
        `id=${league.id} | ${league.name} | ${league.country ?? "Unknown"}`
      ),
      "",
      "UPCOMING/RECENT FIXTURE AVAILABILITY",
      "===================================="
    ];
    const from = new Date(Date.now() - 3 * 86400000).toISOString().slice(0, 10);
    const to = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    for (const leagueId of [104, 70]) {
      const events = await bsdList<BsdEvent>(
        `/events/?league_id=${leagueId}&date_from=${from}&date_to=${to}`,
        400
      );
      lines.push(
        "",
        `league_id=${leagueId}: ${events.length} events from ${from} to ${to}`,
        ...events.slice(0, 12).map((event) =>
          `${event.event_date} | ${event.home_team} v ${event.away_team} | ${event.status} | ${event.home_score ?? "-"}-${event.away_score ?? "-"}`
        )
      );
    }
    return new Response(lines.join("\n"), {
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  } catch (error) {
    return new Response(
      error instanceof Error ? error.message : String(error),
      { status: 502, headers: { "content-type": "text/plain; charset=utf-8" } }
    );
  }
}
