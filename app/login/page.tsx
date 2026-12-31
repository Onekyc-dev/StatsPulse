import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/AuthForm";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:px-6">
      <div className="mb-6">
        <p className="eyebrow">Your StatsPulse account</p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-gray-900">Welcome to StatsPulse</h1>
        <p className="mt-2 text-sm leading-6 text-gray-600">Sign in or create an account to sync your favourite competitions and preferences across devices.</p>
      </div>
      <AuthForm />
    </main>
  );
}
