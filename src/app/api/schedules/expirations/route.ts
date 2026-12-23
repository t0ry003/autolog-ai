import { handleSchedule } from "@vercel/schedules";
import { metric } from "@vercel/functions";
import { createAdminClient } from "@/lib/supabase/server";
import { runExpirationNotifications } from "@/lib/notifications";

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  try {
    const supabase = createAdminClient();
    if (!supabase) {
      console.warn(
        "[daily-expiration-alerts] SUPABASE_SECRET_KEY not configured yet; skipping scheduled check."
      );
      metric("schedules.expiration_check", 1, { outcome: "missing_secret_key" });
      return;
    }

    const result = await runExpirationNotifications({
      supabase,
      executionId: metadata.executionId,
      forceTestDigest: false,
    });

    console.log(
      `[daily-expiration-alerts] execution=${metadata.executionId} candidates=${result.candidatesCount} sent=${result.sentCount}`
    );
    metric("schedules.expiration_check", 1, { outcome: "success" });
  } catch (err) {
    metric("schedules.expiration_check", 1, { outcome: "error" });
    throw err;
  } finally {
    metric("schedules.expiration_check.duration_ms", performance.now() - startedAt);
  }
});
