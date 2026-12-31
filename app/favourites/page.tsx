import type { Metadata } from "next";
import { Star } from "lucide-react";

export const metadata: Metadata = { title: "Favourites" };

export default function FavouritesPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-[#E53935]"><Star size={22} /></span>
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight">Favourites</h1>
          <p className="mt-0.5 text-sm text-gray-500">Your teams and competitions, all in one place.</p>
        </div>
      </div>
      <section className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
        <h2 className="font-semibold text-gray-900">Your favourites will appear here</h2>
        <p className="mt-2 max-w-xl text-sm leading-6 text-gray-600">
          The account-based favourites feature is being connected. Once it is ready, you will be able to save teams and leagues and see their matches here.
        </p>
      </section>
    </main>
  );
}
