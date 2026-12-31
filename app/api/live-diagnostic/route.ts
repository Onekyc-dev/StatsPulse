import { bsd } from "@/lib/bsd";

export const dynamic = "force-dynamic";

function summary(value: unknown): Record<string, unknown> {
  if (Array.isArray(value)) {
    const first = value[0];
    return {
      kind: "array",
      count: value.length,
      firstKeys: first && typeof first === "object" && !Array.isArray(first) ? Object.keys(first as Record<string, unknown>) : [],
      firstSample: first && typeof first === "object" && !Array.isArray(first)
        ? Object.fromEntries(Object.entries(first as Record<string, unknown>).filter(([key]) =>
            ["id", "event_id", "status", "league_id", "home_team", "away_team", "home_score", "away_score", "current_minute", "minute"].includes(key)
          ))
        : first ?? null
    };
  }
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const children = Object.fromEntries(Object.entries(obj).map(([key, child]) => [
      key,
      Array.isArray(child) ? summary(child) :
      child && typeof child === "object" ? { kind: "object", keys: Object.keys(child as Record<string, unknown>) } :
      typeof child
    ]));
    return { kind: "object", keys: Object.keys(obj), children };
  }
  return { kind: typeof value, value };
}

export async function GET() {
  try {
    const raw = await bsd<unknown>("/events/live/");
    return Response.json({ ok: true, response: summary(raw) }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return Response.json({
      ok: false,
      error: error instanceof Error ? error.message : String(error)
    }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
