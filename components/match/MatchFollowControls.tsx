"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing, Star } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  fixtureId: number;
  home: { id: number; name: string };
  away: { id: number; name: string };
};

type GuestReminder = { fixtureId: number; minutesBefore: number };

function readArray<T>(key: string): T[] {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value as T[] : [];
  } catch { return []; }
}

export function MatchFollowControls({ fixtureId, home, away }: Props) {
  const [signedIn, setSignedIn] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [teams, setTeams] = useState<number[]>([]);
  const [minutes, setMinutes] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createClient();
        const { data: { user } } = await supabase.auth.getUser();
        if (!active) return;
        setSignedIn(!!user);
        setUserId(user?.id ?? null);
        const guestTeams = readArray<number>("statspulse-favourite-team-ids");
        const guestReminders = readArray<GuestReminder>("statspulse-match-reminders");
        if (user) {
          const [teamRows, reminderRows] = await Promise.all([
            supabase.from("team_favourites").select("team_id"),
            supabase.from("match_reminders").select("minutes_before").eq("fixture_id", fixtureId).eq("enabled", true)
          ]);
          if (teamRows.error) throw teamRows.error;
          if (reminderRows.error) throw reminderRows.error;
          const teamIds = (teamRows.data ?? []).map((r) => r.team_id as number);
          const reminderMinutes = (reminderRows.data ?? []).map((r) => r.minutes_before as number);
          if (guestTeams.length) {
            const { error } = await supabase.from("team_favourites").upsert(guestTeams.map((team_id) => ({ user_id: user.id, team_id })), { onConflict: "user_id,team_id", ignoreDuplicates: true });
            if (error) throw error;
            localStorage.removeItem("statspulse-favourite-team-ids");
          }
          const guestForMatch = guestReminders.filter((r) => r.fixtureId === fixtureId);
          if (guestForMatch.length) {
            const { error } = await supabase.from("match_reminders").upsert(guestForMatch.map((r) => ({ user_id: user.id, fixture_id: fixtureId, minutes_before: r.minutesBefore, enabled: true })), { onConflict: "user_id,fixture_id,minutes_before" });
            if (error) throw error;
            localStorage.setItem("statspulse-match-reminders", JSON.stringify(guestReminders.filter((r) => r.fixtureId !== fixtureId)));
          }
          if (active) {
            setTeams(Array.from(new Set([...teamIds, ...guestTeams])));
            setMinutes(Array.from(new Set([...reminderMinutes, ...guestForMatch.map((r) => r.minutesBefore)])));
          }
        } else if (active) {
          setTeams(guestTeams);
          setMinutes(guestReminders.filter((r) => r.fixtureId === fixtureId).map((r) => r.minutesBefore));
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load match preferences.");
      }
    }
    void load();
    return () => { active = false; };
  }, [fixtureId]);

  async function toggleTeam(teamId: number) {
    setBusy(true); setMessage("");
    const exists = teams.includes(teamId);
    try {
      if (signedIn) {
        const supabase = createClient();
        const result = exists
          ? await supabase.from("team_favourites").delete().eq("team_id", teamId)
          : await supabase.from("team_favourites").insert({ user_id: userId, team_id: teamId });
        if (result.error) throw result.error;
      } else {
        const next = exists ? teams.filter((id) => id !== teamId) : [...teams, teamId];
        localStorage.setItem("statspulse-favourite-team-ids", JSON.stringify(next));
      }
      setTeams((current) => exists ? current.filter((id) => id !== teamId) : [...current, teamId]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update favourite team."); }
    finally { setBusy(false); }
  }

  async function toggleReminder(value: number) {
    setBusy(true); setMessage("");
    const exists = minutes.includes(value);
    try {
      if (signedIn) {
        const supabase = createClient();
        const result = exists
          ? await supabase.from("match_reminders").delete().eq("fixture_id", fixtureId).eq("minutes_before", value)
          : await supabase.from("match_reminders").upsert({ user_id: userId, fixture_id: fixtureId, minutes_before: value, enabled: true }, { onConflict: "user_id,fixture_id,minutes_before" });
        if (result.error) throw result.error;
      } else {
        const all = readArray<GuestReminder>("statspulse-match-reminders").filter((r) => !(r.fixtureId === fixtureId && r.minutesBefore === value));
        if (!exists) all.push({ fixtureId, minutesBefore: value });
        localStorage.setItem("statspulse-match-reminders", JSON.stringify(all));
      }
      setMinutes((current) => exists ? current.filter((n) => n !== value) : [...current, value]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not update match reminder."); }
    finally { setBusy(false); }
  }

  return (
    <section className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.04] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white">Follow this match</h2>
          <p className="mt-0.5 text-xs text-white/50">{signedIn ? "Preferences sync with your account" : "Saved on this device until you sign in"}</p>
        </div>
        <Bell size={18} className="text-pulse-400" />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {[home, away].map((team) => {
          const active = teams.includes(team.id);
          return <button key={team.id} type="button" disabled={busy} onClick={() => void toggleTeam(team.id)} aria-pressed={active} className={`flex items-center justify-between rounded-xl border px-3 py-2.5 text-left text-sm transition ${active ? "border-pulse-500/50 bg-pulse-500/10 text-pulse-300" : "border-white/10 bg-black/10 text-white/75"}`}>
            <span className="flex min-w-0 items-center gap-2"><Star size={15} /><span className="truncate">Follow {team.name}</span></span>
            <span className="text-xs font-semibold">{active ? "Following" : "Follow"}</span>
          </button>;
        })}
      </div>
      <div className="mt-4">
        <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-white"><BellRing size={15} /> Match reminders</div>
        <div className="flex flex-wrap gap-2">
          {[5, 10, 15, 30].map((value) => {
            const active = minutes.includes(value);
            return <button key={value} type="button" disabled={busy} onClick={() => void toggleReminder(value)} aria-pressed={active} className={`rounded-full border px-3 py-2 text-xs font-bold transition ${active ? "border-pulse-500 bg-pulse-500 text-white" : "border-white/10 text-white/65 hover:border-pulse-500/50"}`}>{value} min {active ? "✓" : "+"}</button>;
          })}
        </div>
      </div>
      {message && <p role="status" className="mt-3 text-xs text-rose-300">{message}</p>}
    </section>
  );
}
