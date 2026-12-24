import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { metric } from "@vercel/functions";
import { sendNotification, setVapidDetails } from "web-push";
import type { Database } from "@/types/database";

export interface PushAlertPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}

type PushSubRow = Database["public"]["Tables"]["push_subscriptions"]["Row"];

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (vapidConfigured) return true;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return false;

  const contactEmail =
    process.env.VAPID_CONTACT_EMAIL?.trim() ||
    process.env.GMAIL_USER?.trim() ||
    "admin@example.com";
  setVapidDetails(`mailto:${contactEmail}`, publicKey, privateKey);
  vapidConfigured = true;
  return true;
}

export async function sendPushToSubscriptions(
  supabase: SupabaseClient<Database>,
  subscriptions: PushSubRow[],
  payload: PushAlertPayload
): Promise<{ sent: number; cleanedUp: number }> {
  if (!ensureVapidConfigured() || subscriptions.length === 0) {
    return { sent: 0, cleanedUp: 0 };
  }

  let sent = 0;
  let cleanedUp = 0;
  const staleIds: number[] = [];
  const bodyJson = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.tag || "miracol-autolog-expiry",
    url: payload.url || "/",
  });

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          bodyJson,
          { TTL: 86400 }
        );
        sent++;
        metric("notifications.push_sent", 1, { outcome: "success" });
      } catch (err) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id);
          cleanedUp++;
          metric("notifications.push_sent", 1, { outcome: "expired" });
        } else {
          metric("notifications.push_sent", 1, { outcome: "error" });
        }
      }
    })
  );

  if (staleIds.length > 0) {
    await supabase.from("push_subscriptions").delete().in("id", staleIds);
  }

  return { sent, cleanedUp };
}
