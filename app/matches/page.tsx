import { redirect } from "next/navigation";

// The legacy Matches browser is intentionally retired. It was not part of
// the primary navigation and could reappear from old browser history.
export default function MatchesPage() {
  redirect("/");
}
