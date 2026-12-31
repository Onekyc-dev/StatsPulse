import { bsdList, type BsdEvent } from "@/lib/bsd";

export const dynamic = "force-dynamic";

/** Temporary read-only catalogue diagnostic: list every competition available from BSD. */
type ProviderLeague = { id: number; name: string; country?: string };

export async function GET() {
  try {
    const leagues = await bsdList<ProviderLeague>("/leagues/", 500);
    const lines = [
      `Provider reports ${leagues.length} leagues.`,
      "",
      ...leagues.map((league) =>
        `id=${league.id} | ${league.name} | ${league.country ?? "Unknown"}`
      )
    ];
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
