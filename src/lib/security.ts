import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, FamilyMemberRow } from "@/types/database";

/**
 * Blocks cross-site CSRF requests on state-changing API endpoints.
 */
export function verifySameOrigin(request: Request): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (
    secFetchSite &&
    secFetchSite !== "same-origin" &&
    secFetchSite !== "none"
  ) {
    return false;
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    // Same-origin fetch without Origin header (only allowed when sec-fetch-site wasn't cross-site)
    return true;
  }

  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return false;

  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

/**
 * Verifies BOTH a valid Supabase JWT AND an active linked account among the
 * 3 allowlisted users (Rareș, Claudiu, Mirela) before permitting any API key usage.
 */
export async function requireAuthorizedMember(
  supabase: SupabaseClient<Database>
): Promise<{ userId: string; email: string; member: FamilyMemberRow } | null> {
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;
  if (!claims || !claims.sub) return null;

  const userId = String(claims.sub);
  const email = String(claims.email ?? "").toLowerCase();

  const { data: member } = await supabase
    .from("family_members")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();

  if (!member) return null;

  return { userId, email, member };
}

/**
 * Strips any potential API keys, bearer tokens, or query credentials from
 * upstream SDK exceptions so error responses never leak sensitive fragments.
 */
export function sanitizeErrorMessage(
  err: unknown,
  fallback = "Request failed"
): string {
  const raw = err instanceof Error ? err.message : fallback;
  if (!raw) return fallback;

  return raw
    .replace(/AQ\.[A-Za-z0-9._-]+/g, "[REDACTED_KEY]")
    .replace(/AIza[A-Za-z0-9._-]+/g, "[REDACTED_KEY]")
    .replace(/sb_secret_[A-Za-z0-9._-]+/g, "[REDACTED_KEY]")
    .replace(/re_[A-Za-z0-9._-]+/g, "[REDACTED_KEY]")
    .replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]")
    .replace(/key=[^&\s]+/gi, "key=[REDACTED]")
    .slice(0, 280);
}
