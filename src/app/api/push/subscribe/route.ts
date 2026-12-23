import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  requireAuthorizedMember,
  sanitizeErrorMessage,
  verifySameOrigin,
} from "@/lib/security";
import { sendPushToSubscriptions } from "@/lib/webpush";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const auth = await requireAuthorizedMember(supabase);
  if (!auth) {
    return NextResponse.json({ subscribed: false }, { status: 401 });
  }

  const endpoint = request.nextUrl.searchParams.get("endpoint")?.trim() || "";
  if (!endpoint) {
    const { count } = await supabase
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", auth.userId);
    return NextResponse.json({ subscribed: (count ?? 0) > 0 });
  }

  const { data } = await supabase
    .from("push_subscriptions")
    .select("id")
    .eq("user_id", auth.userId)
    .eq("endpoint", endpoint)
    .maybeSingle();

  return NextResponse.json({ subscribed: Boolean(data) });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const auth = await requireAuthorizedMember(supabase);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      sendWelcome?: boolean;
    };

    const endpoint = (body.endpoint || "").trim();
    const p256dh = (body.keys?.p256dh || "").trim();
    const authKey = (body.keys?.auth || "").trim();

    if (!endpoint.startsWith("https://") || !p256dh || !authKey) {
      return NextResponse.json(
        { error: "Invalid push subscription payload" },
        { status: 400 }
      );
    }

    const userAgent = (request.headers.get("user-agent") || "").slice(0, 250);

    const { data: saved, error: dbErr } = await supabase
      .from("push_subscriptions")
      .upsert(
        {
          user_id: auth.userId,
          member_id: auth.member.id,
          endpoint,
          p256dh,
          auth: authKey,
          user_agent: userAgent,
        },
        { onConflict: "endpoint" }
      )
      .select("*")
      .single();

    if (dbErr) throw dbErr;

    if (body.sendWelcome && saved) {
      await sendPushToSubscriptions(supabase, [saved], {
        title: `Miracol AutoLog AI · Alerts Active (${auth.member.display_name})`,
        body: "Browser notifications are enabled! You'll get reminders before ITP, RCA, Rovinietă, or scheduled service expires.",
        tag: "miracol-autolog-welcome",
        url: "/",
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Failed to save push subscription") },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const supabase = await createClient();
    const auth = await requireAuthorizedMember(supabase);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as { endpoint?: string };
    const endpoint = (body.endpoint || "").trim();
    if (!endpoint) {
      return NextResponse.json({ error: "Missing endpoint" }, { status: 400 });
    }

    await supabase
      .from("push_subscriptions")
      .delete()
      .eq("user_id", auth.userId)
      .eq("endpoint", endpoint);

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(err, "Failed to remove push subscription"),
      },
      { status: 500 }
    );
  }
}
