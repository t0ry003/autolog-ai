import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient as createAdminJsClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import type { Database } from "@/types/database";

export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Called from a Server Component; session refresh is handled by src/proxy.ts.
          }
        },
      },
    }
  );
}

/**
 * Server-only elevated client used strictly inside unattended scheduled jobs (Vercel Schedules).
 * Never expose SUPABASE_SECRET_KEY to browser code.
 */
export function createAdminClient() {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;
  return createAdminJsClient<Database>(url, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
