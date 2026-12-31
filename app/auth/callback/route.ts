import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const rawType = searchParams.get("type");
  const next = searchParams.get("next") ?? "/";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/";

  const supabase = await createClient();
  let error: { message: string } | null = null;

  // Supabase may return a PKCE code or a token_hash, depending on the
  // confirmation-email template. Support both so either email format works.
  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);
    error = result.error;
  } else if (tokenHash && (rawType === "signup" || rawType === "email")) {
    const result = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType
    });
    error = result.error;
  } else {
    error = { message: "The confirmation link is incomplete or expired." };
  }

  if (!error) {
    return NextResponse.redirect(new URL(safeNext, request.url));
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("error", "confirmation");
  return NextResponse.redirect(loginUrl);
}
