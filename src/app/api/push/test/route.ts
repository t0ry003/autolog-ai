import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { COMPLIANCE_META, daysUntil } from "@/lib/format";
import {
  requireAuthorizedMember,
  sanitizeErrorMessage,
  verifySameOrigin,
} from "@/lib/security";
import { sendPushToSubscriptions } from "@/lib/webpush";
import type { ComplianceType } from "@/types/database";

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

    const [
      { data: subs },
      { data: cars },
      { data: compliance },
      { data: services },
    ] = await Promise.all([
      supabase
        .from("push_subscriptions")
        .select("*")
        .eq("user_id", auth.userId),
      supabase.from("cars").select("*"),
      supabase.from("compliance_items").select("*").eq("is_active", true),
      supabase
        .from("service_records")
        .select("*")
        .not("next_due_date", "is", null),
    ]);

    if (!subs || subs.length === 0) {
      return NextResponse.json(
        {
          error:
            "No active browser subscription found on this device. Click 'Allow Browser Notifications' first.",
        },
        { status: 400 }
      );
    }

    const carMap = new Map((cars ?? []).map((c) => [c.id, c]));
    const upcoming: string[] = [];

    for (const item of compliance ?? []) {
      const d = daysUntil(item.expires_at);
      if (d !== null && d <= 30) {
        const car = carMap.get(item.car_id);
        const meta =
          COMPLIANCE_META[item.item_type as ComplianceType] ??
          COMPLIANCE_META.other;
        upcoming.push(
          `${car?.nickname || "Car"} ${meta.shortLabel} (${
            d < 0 ? `expired ${Math.abs(d)}d ago` : d === 0 ? "today" : `${d}d`
          })`
        );
      }
    }

    // Only alert on the MOST RECENT scheduled service per car
    const latestServiceByCar = new Map<number, NonNullable<typeof services>[number]>();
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
      if (d !== null && d <= 30) {
        const car = carMap.get(srv.car_id);
        upcoming.push(
          `${car?.nickname || "Car"} Service (${
            d < 0 ? `overdue ${Math.abs(d)}d` : d === 0 ? "today" : `${d}d`
          })`
        );
      }
    }

    const bodyText =
      upcoming.length > 0
        ? `Expiring within 30d: ${upcoming.slice(0, 4).join(" · ")}`
        : "All 3 cars (i30, i40, Ioniq) are green — no expirations within 30 days!";

    const result = await sendPushToSubscriptions(supabase, subs, {
      title: `Miracol AutoLog AI · Garage Check`,
      body: bodyText,
      tag: "miracol-autolog-test",
      url: "/",
    });

    return NextResponse.json({ ok: true, sent: result.sent });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Failed to send browser alert") },
      { status: 500 }
    );
  }
}
