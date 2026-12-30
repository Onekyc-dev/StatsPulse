import type { MatchStatus } from "./types";

const TZ = "Europe/London";
const dateFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" });
const timeFmt = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

export function formatKickoff(iso: string) {
  const d = new Date(iso);
  return { dateLabel: dateFmt.format(d), time: timeFmt.format(d) };
}

export function deriveStatus(providerStatus: string, kickoffIso: string, now: Date): MatchStatus {
  const s = providerStatus.toLowerCase().replace(/[ _-]/g, "");
  if (["finished", "fulltime", "ft", "ended"].includes(s)) return "FT";
  if (["cancelled", "canceled", "postponed", "abandoned", "suspended", "unresolved"].includes(s)) return "OFF";
  if (["notstarted", "scheduled", "upcoming", "tobestarted"].includes(s)) {
    return dayKey(new Date(kickoffIso)) === dayKey(now) ? "TODAY" : "UPCOMING";
  }
  // Never override an explicit provider in-play status because a match has run long.
  // The provider's final status is authoritative; the elapsed-time fallback is only
  // for records with no status at all.
  if (s) return "LIVE";
  if (now.getTime() - new Date(kickoffIso).getTime() > 3.5 * 3600000) return "FT";
  return dayKey(new Date(kickoffIso)) === dayKey(now) ? "TODAY" : "UPCOMING";
}

export function niceTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${dateFmt.format(d)}, ${timeFmt.format(d)} UK time`;
}
