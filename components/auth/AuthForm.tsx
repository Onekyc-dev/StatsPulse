"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function AuthForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [step, setStep] = useState<"details" | "verify" | "success">("details");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function goToApp() {
    setStep("success");
    router.replace("/");
    router.refresh();
  }

  async function signInWithGoogle() {
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: "https://statspulse-one-kyc.vercel.app/auth/callback?next=/" }
      });
      if (authError) throw authError;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google sign-in is not available yet.");
      setBusy(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      if (mode === "signin") {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        goToApp();
      } else {
        const { error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: name.trim() },
            emailRedirectTo: "https://statspulse-one-kyc.vercel.app/auth/callback?next=/"
          }
        });
        if (authError) throw authError;
        setStep("verify");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.verifyOtp({
        email: email.trim(),
        token: code.trim(),
        type: "signup"
      });
      if (authError) throw authError;
      goToApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That code could not be verified. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-gray-200 bg-white shadow-[0_18px_55px_rgba(17,24,39,0.08)]">
      <div className="bg-[#171717] px-6 pb-7 pt-8 text-white sm:px-8">
        <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E53935] text-xl font-black">S</div>
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/55">STATSPULSE ACCOUNT</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">{step === "verify" ? "Verify your email" : step === "success" ? "You're all set" : mode === "signin" ? "Welcome back" : "Join StatsPulse"}</h1>
        <p className="mt-2 max-w-sm text-sm leading-6 text-white/65">{step === "verify" ? "Open the confirmation email and tap its verification link. If your email contains a six-digit code instead, enter it below." : step === "success" ? "Your account is ready." : "Sign in to keep your favourites and preferences with you."}</p>
      </div>

      <div className="p-5 sm:p-8">
        {step === "success" ? (
          <div className="flex flex-col items-center py-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-green-700"><svg viewBox="0 0 24 24" className="h-8 w-8" fill="none" stroke="currentColor" strokeWidth="2.8"><path d="m5 12 4 4L19 6" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
            <p className="mt-3 font-semibold text-gray-900">Success</p>
          </div>
        ) : step === "verify" ? (
          <form onSubmit={verifyCode} className="space-y-5">
            <div className="rounded-2xl bg-gray-50 p-4 text-sm text-gray-600">We sent a confirmation email to <strong className="text-gray-900">{email}</strong>. Tap its verification link to finish. If the email shows a six-digit code instead, enter that code below.</div>
            <label className="block text-sm font-semibold text-gray-700">6-digit verification code
              <input value={code} onChange={(e) => setCode(e.target.value.replace(/\\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required placeholder="000000" className="mt-2 w-full rounded-2xl border border-gray-300 px-4 py-4 text-center text-2xl font-bold tracking-[0.5em] outline-none focus:border-[#E53935] focus:ring-4 focus:ring-red-50" />
            </label>
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            <button disabled={busy || code.length !== 6} className="w-full rounded-2xl bg-[#E53935] px-4 py-4 font-bold text-white disabled:opacity-60">{busy ? "Verifying…" : "Verify email"}</button>
            <button type="button" onClick={() => { setStep("details"); setCode(""); setError(""); }} className="w-full py-2 text-sm font-semibold text-gray-500">Back to sign up</button>
          </form>
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 rounded-2xl bg-gray-100 p-1">
              <button type="button" onClick={() => { setMode("signin"); setError(""); }} className={`rounded-xl px-3 py-3 text-sm font-bold transition ${mode === "signin" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>Sign in</button>
              <button type="button" onClick={() => { setMode("signup"); setError(""); }} className={`rounded-xl px-3 py-3 text-sm font-bold transition ${mode === "signup" ? "bg-white text-gray-900 shadow-sm" : "text-gray-500"}`}>Create account</button>
            </div>
            <button type="button" disabled={busy} onClick={signInWithGoogle} className="flex w-full items-center justify-center gap-3 rounded-2xl border border-gray-300 bg-white px-4 py-3.5 text-sm font-bold text-gray-800 transition hover:bg-gray-50 disabled:opacity-60">
              <svg viewBox="0 0 48 48" className="h-5 w-5"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.73 7.18l7.62 5.9c4.45-4.1 7.15-10.14 7.15-17.55Z"/><path fill="#FBBC05" d="M10.53 28.59A14.4 14.4 0 0 1 9.75 24c0-1.59.27-3.13.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.86.92 7.5 2.56 10.78l7.97-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.9l-7.62-5.9c-2.12 1.43-4.83 2.28-8.28 2.28-6.26 0-11.57-4.22-13.47-9.91l-7.97 6.19C6.51 42.62 14.62 48 24 48Z"/></svg>
              Continue with Google
            </button>
            <div className="my-6 flex items-center gap-3"><div className="h-px flex-1 bg-gray-200"/><span className="text-xs font-semibold uppercase tracking-wider text-gray-400">or use email</span><div className="h-px flex-1 bg-gray-200"/></div>
            <form onSubmit={submit} className="space-y-4">
              {mode === "signup" && <label className="block text-sm font-semibold text-gray-700">Display name<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} required className="mt-2 w-full rounded-2xl border border-gray-300 px-4 py-3.5 outline-none focus:border-[#E53935] focus:ring-4 focus:ring-red-50"/></label>}
              <label className="block text-sm font-semibold text-gray-700">Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required className="mt-2 w-full rounded-2xl border border-gray-300 px-4 py-3.5 outline-none focus:border-[#E53935] focus:ring-4 focus:ring-red-50"/></label>
              <label className="block text-sm font-semibold text-gray-700">Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} required className="mt-2 w-full rounded-2xl border border-gray-300 px-4 py-3.5 outline-none focus:border-[#E53935] focus:ring-4 focus:ring-red-50"/>{mode === "signup" && <span className="mt-1.5 block text-xs text-gray-500">At least 8 characters.</span>}</label>
              {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
              <button disabled={busy} className="w-full rounded-2xl bg-[#E53935] px-4 py-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#d8322e] disabled:opacity-60">{busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}</button>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
