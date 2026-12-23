import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/server";
import { sanitizeErrorMessage, verifySameOrigin } from "@/lib/security";

const TOKEN_HEX_RE = /^[a-f0-9]{64}$/i;

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Read-only validation of a personal digest registration token.
 * Does NOT consume the token on GET so Yahoo/Gmail link scanners cannot invalidate it.
 */
export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token")?.trim() || "";
  if (!TOKEN_HEX_RE.test(token)) {
    return NextResponse.json(
      { valid: false, reason: "invalid_token" },
      { status: 400 }
    );
  }

  const admin = createAdminClient();
  if (!admin) {
    return NextResponse.json(
      { valid: false, reason: "server_misconfigured" },
      { status: 500 }
    );
  }

  const tokenHash = hashToken(token);
  const { data: invite } = await admin
    .from("account_invites")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (!invite) {
    return NextResponse.json(
      { valid: false, reason: "not_found" },
      { status: 404 }
    );
  }

  if (new Date(invite.expires_at).getTime() <= Date.now()) {
    return NextResponse.json(
      { valid: false, reason: "expired" },
      { status: 410 }
    );
  }

  const { data: member } = await admin
    .from("family_members")
    .select("*")
    .eq("id", invite.member_id)
    .maybeSingle();

  if (!member) {
    return NextResponse.json(
      { valid: false, reason: "not_found" },
      { status: 404 }
    );
  }

  if (member.user_id) {
    return NextResponse.json({
      valid: false,
      reason: "already_registered",
      displayName: member.display_name,
      email: invite.invited_email,
    });
  }

  let defaultCarNickname: string | null = null;
  if (member.default_car_id) {
    const { data: car } = await admin
      .from("cars")
      .select("nickname")
      .eq("id", member.default_car_id)
      .maybeSingle();
    defaultCarNickname = car?.nickname ?? null;
  }

  return NextResponse.json({
    valid: true,
    displayName: member.display_name,
    email: invite.invited_email,
    defaultCarNickname,
    expiresAt: invite.expires_at,
  });
}

/**
 * Consumes a personal registration token and creates one of the max-3 accounts
 * (Rareș, Claudiu, Mirela) with email + password confirmed immediately.
 */
export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      token?: string;
      password?: string;
    };

    const token = (body.token || "").trim();
    const password = body.password || "";

    if (!TOKEN_HEX_RE.test(token)) {
      return NextResponse.json(
        { error: "Invalid or expired registration link." },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    if (!admin) {
      return NextResponse.json(
        { error: "Server configuration missing." },
        { status: 500 }
      );
    }

    const tokenHash = hashToken(token);
    const { data: invite } = await admin
      .from("account_invites")
      .select("*")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (!invite || new Date(invite.expires_at).getTime() <= Date.now()) {
      metric("auth.account_registered", 1, { outcome: "invalid_or_expired" });
      return NextResponse.json(
        {
          error:
            "This registration link has expired or was already used. Ask Rareș to send a fresh digest email.",
        },
        { status: 410 }
      );
    }

    const { data: member } = await admin
      .from("family_members")
      .select("*")
      .eq("id", invite.member_id)
      .maybeSingle();

    if (!member) {
      return NextResponse.json(
        { error: "Authorized user slot not found." },
        { status: 404 }
      );
    }

    if (member.user_id) {
      return NextResponse.json(
        {
          error:
            "Your account is already activated! Please sign in with your email and password.",
        },
        { status: 409 }
      );
    }

    const { data: usersList, error: listErr } =
      await admin.auth.admin.listUsers({ page: 1, perPage: 10 });
    if (listErr) throw listErr;

    if ((usersList?.users?.length ?? 0) >= 3) {
      metric("auth.account_registered", 1, { outcome: "max_three_reached" });
      return NextResponse.json(
        {
          error:
            "Maximum 3 accounts (Rareș, Claudiu, Mirela) already exist — registration is closed.",
        },
        { status: 403 }
      );
    }

    const cleanEmail = invite.invited_email.trim().toLowerCase();
    const { data: created, error: createErr } =
      await admin.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: {
          display_name: member.display_name,
        },
      });

    if (createErr || !created.user) {
      metric("auth.account_registered", 1, { outcome: "error" });
      return NextResponse.json(
        { error: createErr?.message || "Could not create user account." },
        { status: 400 }
      );
    }

    await admin
      .from("family_members")
      .update({
        user_id: created.user.id,
        invited_email: cleanEmail,
      })
      .eq("id", member.id);

    await admin
      .from("account_invites")
      .delete()
      .eq("member_id", member.id);

    metric("auth.account_registered", 1, { outcome: "success" });

    return NextResponse.json({
      ok: true,
      email: cleanEmail,
      displayName: member.display_name,
    });
  } catch (err) {
    metric("auth.account_registered", 1, { outcome: "error" });
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(err, "Failed to complete registration"),
      },
      { status: 500 }
    );
  }
}
