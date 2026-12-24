import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { runExpirationNotifications } from "@/lib/notifications";
import {
  requireAuthorizedMember,
  sanitizeErrorMessage,
  verifySameOrigin,
} from "@/lib/security";

let lastManualDigestAt = 0;

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const auth = await requireAuthorizedMember(supabase);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const now = Date.now();
    if (now - lastManualDigestAt < 15_000) {
      return NextResponse.json(
        {
          error:
            "Please wait 15 seconds before sending another manual digest.",
        },
        { status: 429 }
      );
    }
    lastManualDigestAt = now;

    const appOrigin =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      (request.nextUrl.origin.includes("localhost")
        ? request.nextUrl.origin
        : process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000");

    const result = await runExpirationNotifications({
      supabase,
      executionId: `manual-${now}`,
      forceTestDigest: true,
      appOrigin,
    });

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(err, "Failed to run expiration digest"),
      },
      { status: 500 }
    );
  }
}
