import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runExpirationNotifications } from "@/lib/notifications";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (!claimsData?.claims) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const appOrigin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      (request.nextUrl.origin.includes("localhost")
        ? request.nextUrl.origin
        : "https://autolog-ai.vercel.app");

    const result = await runExpirationNotifications({
      supabase,
      executionId: `manual-${Date.now()}`,
      forceTestDigest: true,
      appOrigin,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run expiration digest";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
