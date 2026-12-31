import type { Metadata } from "next";
import { Star } from "lucide-react";
import { FollowedMatches } from "@/components/favourites/FollowedMatches";

export const metadata: Metadata = { title: "Favourites" };

export default function FavouritesPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-red-50 text-[#E53935]"><Star size={22} /></span>
        <div><h1 className="font-display text-2xl font-extrabold tracking-tight">Favourites</h1><p className="mt-0.5 text-sm text-gray-500">Matches involving your favourite teams or matches you have set an alarm for.</p></div>
      </div>
      <div className="mt-6"><FollowedMatches /></div>
    </main>
  );
}
