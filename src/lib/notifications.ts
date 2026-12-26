import "server-only";
import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { metric } from "@vercel/functions";
import nodemailer from "nodemailer";
import { COMPLIANCE_META, daysUntil, formatDateRo } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/server";
import { sendPushToSubscriptions } from "@/lib/webpush";
import type { ComplianceType, Database } from "@/types/database";

const MILESTONES = [30, 14, 7, 1, 0] as const;
const DEFAULT_APP_ORIGIN =
  process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";

export interface AlertCandidate {
  targetKind: "compliance" | "service";
  targetId: number;
  carNickname: string;
  licensePlate: string;
  label: string;
  dueDate: string;
  daysLeft: number;
  milestone: number;
}

function matchMilestone(daysLeft: number): number | null {
  if (daysLeft <= 0) return 0;
  for (const m of MILESTONES) {
    if (daysLeft === m) return m;
  }
  return null;
}

export async function runExpirationNotifications(opts: {
  supabase: SupabaseClient<Database>;
  executionId?: string;
  forceTestDigest?: boolean;
  appOrigin?: string;
}) {
  const {
    supabase,
    executionId = "manual",
    forceTestDigest = false,
    appOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim() || DEFAULT_APP_ORIGIN,
  } = opts;

  const cleanOrigin = appOrigin.replace(/\/+$/, "");
  const adminSupabase = createAdminClient();

  const [
    { data: cars, error: carsErr },
    { data: members, error: memErr },
    { data: compliance, error: compErr },
    { data: services, error: srvErr },
    { data: sentLogs },
  ] = await Promise.all([
    supabase.from("cars").select("*"),
    supabase
      .from("family_members")
      .select("*")
      .eq("notify_email", true)
      .order("id", { ascending: true }),
    supabase.from("compliance_items").select("*").eq("is_active", true),
    supabase
      .from("service_records")
      .select("*")
      .not("next_due_date", "is", null),
    supabase.from("notification_logs").select("*"),
  ]);

  if (carsErr) throw carsErr;
  if (memErr) throw memErr;
  if (compErr) throw compErr;
  if (srvErr) throw srvErr;

  const carMap = new Map((cars ?? []).map((c) => [c.id, c]));
  const recipients = (members ?? [])
    .map((m) => ({
      memberId: m.id,
      name: m.display_name,
      email: (m.invited_email || "").trim().toLowerCase(),
      isRegistered: Boolean(m.user_id),
      defaultCarName:
        (m.default_car_id ? carMap.get(m.default_car_id)?.nickname : null) ||
        "your assigned car",
    }))
    .filter((r) => r.email.includes("@"));

  const sentSet = new Set(
    (sentLogs ?? []).map(
      (l) =>
        `${l.target_kind}:${l.target_id}:${l.milestone_days}:${l.recipient_email.toLowerCase()}`
    )
  );

  const candidates: AlertCandidate[] = [];

  for (const item of compliance ?? []) {
    const d = daysUntil(item.expires_at);
    if (d === null) continue;
    const milestone = forceTestDigest
      ? d <= 30
        ? Math.max(0, d)
        : null
      : matchMilestone(d);
    if (milestone === null) continue;
    const car = carMap.get(item.car_id);
    if (!car) continue;
    const meta =
      COMPLIANCE_META[item.item_type as ComplianceType] ?? COMPLIANCE_META.other;
    candidates.push({
      targetKind: "compliance",
      targetId: item.id,
      carNickname: car.nickname,
      licensePlate: car.license_plate || "No plate",
      label: `${meta.shortLabel} — ${item.title}`,
      dueDate: item.expires_at,
      daysLeft: d,
      milestone,
    });
  }

  // Only alert on the MOST RECENT scheduled service per car (old completed services must never alarm overdue)
  type ServiceRow = Database["public"]["Tables"]["service_records"]["Row"];
  const latestServiceByCar = new Map<number, ServiceRow>();
  for (const srv of services ?? []) {
    if (!srv.next_due_date) continue;
    const prev = latestServiceByCar.get(srv.car_id);
    if (!prev) {
      latestServiceByCar.set(srv.car_id, srv);
      continue;
    }
    const srvDate = srv.service_date || "";
    const prevDate = prev.service_date || "";
    if (
      srvDate > prevDate ||
      (srvDate === prevDate && (srv.odometer_km || 0) > (prev.odometer_km || 0)) ||
      (srvDate === prevDate &&
        (srv.odometer_km || 0) === (prev.odometer_km || 0) &&
        srv.id > prev.id)
    ) {
      latestServiceByCar.set(srv.car_id, srv);
    }
  }

  for (const srv of latestServiceByCar.values()) {
    if (!srv.next_due_date) continue;
    const d = daysUntil(srv.next_due_date);
    if (d === null) continue;
    const milestone = forceTestDigest
      ? d <= 30
        ? Math.max(0, d)
        : null
      : matchMilestone(d);
    if (milestone === null) continue;
    const car = carMap.get(srv.car_id);
    if (!car) continue;
    candidates.push({
      targetKind: "service",
      targetId: srv.id,
      carNickname: car.nickname,
      licensePlate: car.license_plate || "No plate",
      label: `Scheduled Service — ${srv.title}`,
      dueDate: srv.next_due_date,
      daysLeft: d,
      milestone,
    });
  }

  candidates.sort((a, b) => a.daysLeft - b.daysLeft);

  const rawGmailPass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  const gmailUser =
    process.env.GMAIL_USER?.trim() || "";
  const useGmailSmtp = Boolean(rawGmailPass);

  const resendKey = process.env.RESEND_API_KEY?.trim();
  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Miracol AutoLog AI <onboarding@resend.dev>";

  if (!useGmailSmtp && !resendKey) {
    return {
      sentCount: 0,
      provider: "none" as const,
      deliveredRecipients: [] as string[],
      inviteLinksSentTo: [] as string[],
      sandboxSkippedRecipients: [] as string[],
      failedRecipients: [] as string[],
      recipients: recipients.map((r) => r.email),
      candidatesCount: candidates.length,
      skippedReason:
        "Neither GMAIL_APP_PASSWORD nor RESEND_API_KEY is configured yet.",
    };
  }

  const smtpTransporter = useGmailSmtp
    ? nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: {
          user: gmailUser,
          pass: rawGmailPass,
        },
      })
    : null;

  let sentCount = 0;
  const deliveredRecipients: string[] = [];
  const inviteLinksSentTo: string[] = [];
  const sandboxSkippedRecipients: string[] = [];
  const failedRecipients: string[] = [];
  let lastFatalError: string | null = null;

  for (const recipient of recipients) {
    const unsent = forceTestDigest
      ? candidates
      : candidates.filter(
          (c) =>
            !sentSet.has(
              `${c.targetKind}:${c.targetId}:${c.milestone}:${recipient.email}`
            )
        );

    if (unsent.length === 0 && !forceTestDigest) continue;

    // Mint a fresh 7-day personal registration link if this user hasn't set up their account yet
    let registerLink: string | null = null;
    if (!recipient.isRegistered && adminSupabase) {
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto
        .createHash("sha256")
        .update(rawToken)
        .digest("hex");
      const expiresAt = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString();

      const { error: invErr } = await adminSupabase
        .from("account_invites")
        .upsert(
          {
            member_id: recipient.memberId,
            invited_email: recipient.email,
            token_hash: tokenHash,
            expires_at: expiresAt,
          },
          { onConflict: "member_id" }
        );

      if (!invErr) {
        registerLink = `${cleanOrigin}/register?token=${rawToken}`;
      }
    }

    const rowsHtml =
      unsent.length > 0
        ? unsent
            .map((c) => {
              const badge =
                c.daysLeft < 0
                  ? `EXPIRED (${Math.abs(c.daysLeft)}d ago)`
                  : c.daysLeft === 0
                  ? "EXPIRES TODAY"
                  : `${c.daysLeft} days left`;
              return `<tr>
                <td style="padding:10px 12px;border-bottom:1px solid #27272a;"><strong>${c.carNickname}</strong> <span style="color:#a1a1aa;">(${c.licensePlate})</span></td>
                <td style="padding:10px 12px;border-bottom:1px solid #27272a;">${c.label}</td>
                <td style="padding:10px 12px;border-bottom:1px solid #27272a;">${formatDateRo(c.dueDate)}</td>
                <td style="padding:10px 12px;border-bottom:1px solid #27272a;font-weight:600;color:${
                  c.daysLeft <= 7 ? "#f87171" : "#fbbf24"
                };">${badge}</td>
              </tr>`;
            })
            .join("")
        : `<tr><td colspan="4" style="padding:14px;color:#a1a1aa;">All 3 cars are completely up-to-date — no expirations within the next 30 days!</td></tr>`;

    const inviteBannerHtml = registerLink
      ? `
        <div style="margin:0 0 22px;padding:18px;border-radius:12px;background:#0c1929;border:1px solid #0284c7;">
          <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#e0f2fe;">
            Activate Your Personal Account, ${recipient.name}
          </p>
          <p style="margin:0 0 14px;font-size:13px;color:#bae6fd;line-height:1.5;">
            Your email (<strong>${recipient.email}</strong>) is one of the 3 authorized accounts on <strong>Miracol AutoLog AI</strong> (Rareș · Claudiu · Mirela). Click below to choose your password — your dashboard opens directly to <strong>${recipient.defaultCarName}</strong> while letting you inspect all 3 cars:
          </p>
          <a href="${registerLink}" style="display:inline-block;padding:10px 18px;border-radius:10px;background:#38bdf8;color:#09090b;font-weight:700;font-size:13px;text-decoration:none;">
            Create Password &amp; Sign In &rarr;
          </a>
          <p style="margin:10px 0 0;font-size:11px;color:#7dd3fc;">
            Private 7-day registration link (public registration is disabled).
          </p>
        </div>
      `
      : `
        <div style="margin:18px 0 0;text-align:right;">
          <a href="${cleanOrigin}/login" style="display:inline-block;padding:9px 16px;border-radius:10px;background:#27272a;color:#fafafa;font-weight:600;font-size:12px;text-decoration:none;border:1px solid #3f3f46;">
            Open Miracol AutoLog AI &rarr;
          </a>
        </div>
      `;

    const subject = registerLink
      ? `[Miracol AutoLog AI] Garage Digest + Activate Your Account (${recipient.name})`
      : forceTestDigest
      ? `[Miracol AutoLog AI] Garage Status Digest (${unsent.length} upcoming within 30d)`
      : `[Miracol AutoLog AI] ${unsent.length} Car Expiration Reminder${
          unsent.length > 1 ? "s" : ""
        } (${unsent[0].carNickname})`;

    const html = `
      <div style="font-family:Inter,-apple-system,sans-serif;background:#09090b;color:#fafafa;padding:28px;border-radius:16px;max-width:640px;margin:0 auto;">
        <h2 style="margin:0 0 6px;font-size:20px;">Miracol AutoLog AI</h2>
        <p style="margin:0 0 20px;color:#a1a1aa;font-size:14px;">Hi ${recipient.name}, here are the upcoming ITP, RCA, Rovinietă &amp; scheduled service deadlines across our 3 cars:</p>
        ${registerLink ? inviteBannerHtml : ""}
        <table style="width:100%;border-collapse:collapse;font-size:13px;background:#111114;border:1px solid #27272a;border-radius:10px;overflow:hidden;">
          <thead>
            <tr style="background:#18181b;color:#a1a1aa;text-align:left;">
              <th style="padding:9px 12px;">Car</th>
              <th style="padding:9px 12px;">Document / Service</th>
              <th style="padding:9px 12px;">Expires</th>
              <th style="padding:9px 12px;">Status</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        ${!registerLink ? inviteBannerHtml : ""}
      </div>
    `;

    try {
      if (smtpTransporter) {
        await smtpTransporter.sendMail({
          from: `"Miracol AutoLog AI" <${gmailUser}>`,
          to: recipient.email,
          subject,
          html,
        });
      } else {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [recipient.email],
            subject,
            html,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          if (
            res.status === 403 &&
            errText.toLowerCase().includes("only send testing emails")
          ) {
            sandboxSkippedRecipients.push(recipient.email);
            metric("notifications.email_sent", 1, {
              outcome: "sandbox_skipped",
            });
            continue;
          }
          failedRecipients.push(recipient.email);
          lastFatalError = `Resend API error (${res.status}) for ${recipient.email}: ${errText}`;
          metric("notifications.email_sent", 1, { outcome: "error" });
          continue;
        }
      }

      sentCount++;
      deliveredRecipients.push(recipient.email);
      if (registerLink) {
        inviteLinksSentTo.push(recipient.name);
      }
      metric("notifications.email_sent", 1, { outcome: "success" });

      if (!forceTestDigest && unsent.length > 0) {
        await supabase.from("notification_logs").upsert(
          unsent.map((c) => ({
            execution_id: executionId,
            target_kind: c.targetKind,
            target_id: c.targetId,
            milestone_days: c.milestone,
            recipient_email: recipient.email,
          })),
          {
            onConflict: "target_kind,target_id,milestone_days,recipient_email",
            ignoreDuplicates: true,
          }
        );
      }
    } catch (sendErr) {
      failedRecipients.push(recipient.email);
      lastFatalError =
        sendErr instanceof Error ? sendErr.message : String(sendErr);
      metric("notifications.email_sent", 1, { outcome: "error" });
    }
  }

  if (sentCount === 0 && failedRecipients.length > 0 && lastFatalError) {
    throw new Error(lastFatalError);
  }

  const warningMessage =
    sandboxSkippedRecipients.length > 0
      ? `Resend sandbox delivered to ${
          deliveredRecipients.join(", ") || "owner inbox"
        }, and skipped ${sandboxSkippedRecipients.join(", ")}.`
      : undefined;

  return {
    sentCount,
    pushSentCount: await (async () => {
      if (!adminSupabase || (candidates.length === 0 && !forceTestDigest)) {
        return 0;
      }
      const { data: pushSubs } = await adminSupabase
        .from("push_subscriptions")
        .select("*");
      if (!pushSubs || pushSubs.length === 0) return 0;

      const summaryBody =
        candidates.length > 0
          ? candidates
              .slice(0, 3)
              .map(
                (c) =>
                  `${c.carNickname}: ${c.label} (${
                    c.daysLeft < 0
                      ? `expired ${Math.abs(c.daysLeft)}d ago`
                      : c.daysLeft === 0
                      ? "today!"
                      : `${c.daysLeft}d left`
                  })`
              )
              .join(" · ")
          : "All 3 cars (i30, i40, Ioniq) are up-to-date — 0 expirations within 30 days!";

      const pushRes = await sendPushToSubscriptions(adminSupabase, pushSubs, {
        title:
          candidates.length > 0
            ? `Miracol AutoLog AI · ${candidates.length} Upcoming Expiration${
                candidates.length > 1 ? "s" : ""
              }`
            : "Miracol AutoLog AI · Garage Digest",
        body: summaryBody,
        tag: "miracol-autolog-digest",
        url: "/",
      });
      return pushRes.sent;
    })(),
    provider: useGmailSmtp ? ("gmail_smtp" as const) : ("resend" as const),
    deliveredRecipients,
    inviteLinksSentTo,
    sandboxSkippedRecipients,
    failedRecipients,
    recipients: recipients.map((r) => r.email),
    candidatesCount: candidates.length,
    warningMessage,
  };
}
