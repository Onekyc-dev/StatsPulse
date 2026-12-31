"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { LogOut, Save, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function ProfileManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { data: { user }, error } = await createClient().auth.getUser();
        if (error) throw error;
        if (!active) return;
        if (user) {
          setSignedIn(true);
          setEmail(user.email ?? "");
          setName(typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "");
        }
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Could not load account.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, []);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const { error } = await createClient().auth.updateUser({ data: { full_name: name.trim() } });
      if (error) throw error;
      setMessage("Profile updated.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not save profile.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    const { error } = await createClient().auth.signOut();
    if (error) setMessage(error.message);
    else { router.replace("/"); router.refresh(); }
    setBusy(false);
  }

  if (loading) return <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-500">Loading account…</div>;
  if (!signedIn) return <section className="rounded-2xl border border-gray-200 bg-white p-5"><div className="flex items-center gap-3"><UserRound className="text-[#E53935]" size={25} /><div><h2 className="font-semibold text-gray-900">Your StatsPulse account</h2><p className="text-sm text-gray-500">Sign in to manage your profile and saved preferences.</p></div></div><Link href="/login" className="mt-4 inline-flex rounded-xl bg-[#E53935] px-4 py-2.5 text-sm font-bold text-white">Sign in or create account</Link>{message && <p className="mt-3 text-sm text-red-600">{message}</p>}</section>;

  return <section className="rounded-2xl border border-gray-200 bg-white p-5">
    <div className="mb-5 flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-[#E53935]"><UserRound size={22} /></span><div><h2 className="font-semibold text-gray-900">Account details</h2><p className="text-xs text-gray-500">Your details are linked to your secure sign-in.</p></div></div>
    <form onSubmit={save} className="space-y-4">
      <label className="block text-sm font-medium text-gray-700">Display name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} className="mt-1.5 w-full rounded-xl border border-gray-300 px-3 py-3 outline-none focus:border-[#E53935]" /></label>
      <label className="block text-sm font-medium text-gray-700">Email address<input value={email} readOnly className="mt-1.5 w-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-3 text-gray-500" /></label>
      <button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-[#E53935] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-60"><Save size={16} /> Save profile</button>
    </form>
    {message && <p role="status" className="mt-3 text-sm text-gray-600">{message}</p>}
    <button type="button" onClick={() => void signOut()} disabled={busy} className="mt-5 inline-flex items-center gap-2 border-t border-gray-100 pt-4 text-sm font-semibold text-gray-600 hover:text-[#E53935]"><LogOut size={16} /> Sign out</button>
  </section>;
}
