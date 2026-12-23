import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runExpirationNotifications } from "@/lib/notifications";

export async function POST() {
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (!claimsData?.claims) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const result = await runExpirationNotifications({
      supabase,
      executionId: `manual-${Date.now()}`,
      forceTestDigest: true,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to run expiration digest";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
