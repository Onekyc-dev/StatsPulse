"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function AuthForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(params.get("error") === "confirmation" ? "The confirmation link could not be verified. Please try signing in or request a new link." : "");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      const supabase = createClient();
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace("/profile");
        router.refresh();
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: `${window.location.origin}/auth/callback`
          }
        });
        if (error) throw error;
        if (data.session) {
          router.replace("/profile");
          router.refresh();
        } else {
          setMessage("Account created. Check your email for the confirmation link, then sign in.");
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="mb-5 grid grid-cols-2 rounded-xl bg-gray-100 p-1">
        <button type="button" onClick={() => { setMode("signin"); setMessage(""); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === "signin" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>Sign in</button>
        <button type="button" onClick={() => { setMode("signup"); setMessage(""); }} className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === "signup" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>Create account</button>
      </div>
      <form onSubmit={submit} className="space-y-4">
        {mode === "signup" && <label className="block text-sm font-medium text-gray-700">Display name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} required className="mt-1.5 w-full rounded-xl border border-gray-300 px-3 py-3 outline-none focus:border-[#E53935]" /></label>}
        <label className="block text-sm font-medium text-gray-700">Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="mt-1.5 w-full rounded-xl border border-gray-300 px-3 py-3 outline-none focus:border-[#E53935]" /></label>
        <label className="block text-sm font-medium text-gray-700">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required className="mt-1.5 w-full rounded-xl border border-gray-300 px-3 py-3 outline-none focus:border-[#E53935]" /><span className="mt-1 block text-xs text-gray-500">Use at least 8 characters.</span></label>
        {message && <p role="status" className="rounded-xl bg-gray-50 p-3 text-sm leading-5 text-gray-700">{message}</p>}
        <button disabled={busy} className="w-full rounded-xl bg-[#E53935] px-4 py-3 text-sm font-bold text-white disabled:opacity-60">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
      </form>
    </section>
  );
}
