"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellRing, Check, Loader2, X } from "lucide-react";

export interface UrgentAlertItem {
  id: string;
  carNickname: string;
  title: string;
  days: number;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function useBrowserNotifications(urgentAlerts: UrgentAlertItem[]) {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator)
    ) {
      return;
    }

    setSupported(true);
    setPermission(Notification.permission);
    if (sessionStorage.getItem("miracol_push_prompt_dismissed") === "1") {
      setDismissed(true);
    }

    navigator.serviceWorker
      .register("/sw.js")
      .then(async (reg) => {
        if ("pushManager" in reg) {
          const existing = await reg.pushManager.getSubscription();
          setSubscribed(Boolean(existing));
        }

        // Daily local safety-net notification for <=14d expirations when permission is already granted
        if (Notification.permission === "granted" && urgentAlerts.length > 0) {
          const critical = urgentAlerts.filter((a) => a.days <= 14);
          const todayKey = `miracol_local_notified_${new Date()
            .toISOString()
            .slice(0, 10)}`;
          if (critical.length > 0 && !localStorage.getItem(todayKey)) {
            localStorage.setItem(todayKey, "1");
            const summary = critical
              .slice(0, 3)
              .map(
                (a) =>
                  `${a.carNickname}: ${a.title} (${
                    a.days < 0
                      ? `expired ${Math.abs(a.days)}d ago`
                      : a.days === 0
                      ? "today!"
                      : `${a.days}d left`
                  })`
              )
              .join(" · ");
            reg.showNotification("Miracol AutoLog AI · Expiring Soon", {
              body: summary,
              icon: "/icon.svg",
              badge: "/icon.svg",
              tag: "miracol-daily-local",
            });
          }
        }
      })
      .catch(() => {});
  }, [urgentAlerts]);

  const enableNotifications = useCallback(async () => {
    if (!supported) return;
    setBusy(true);
    setFeedback(null);

    try {
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        setFeedback(
          "Browser notifications were blocked. Allow notifications in your browser address bar settings to receive expiration alerts."
        );
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const vapidPublicKey =
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";

      if ("pushManager" in reg && vapidPublicKey) {
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
          });
        }

        const subJson = sub.toJSON();
        const res = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: sub.endpoint,
            keys: subJson.keys,
            sendWelcome: true,
          }),
        });

        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(data.error || "Could not save browser subscription");
        }
        setSubscribed(true);
        setFeedback("Browser expiration notifications enabled on this device!");
      } else {
        await reg.showNotification("Miracol AutoLog AI · Alerts Enabled", {
          body: "You will receive browser alerts here when an ITP, RCA, Rovinietă, or service deadline approaches.",
          icon: "/icon.svg",
          tag: "miracol-local-welcome",
        });
        setSubscribed(true);
        setFeedback("Browser notifications enabled!");
      }
    } catch (err) {
      setFeedback(
        err instanceof Error
          ? err.message
          : "Could not enable browser notifications"
      );
    } finally {
      setBusy(false);
    }
  }, [supported]);

  const sendTestPush = useCallback(async () => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error || "Test push failed");
      setFeedback("Sent test browser notification!");
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Failed to send test alert"
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const dismissPrompt = useCallback(() => {
    sessionStorage.setItem("miracol_push_prompt_dismissed", "1");
    setDismissed(true);
  }, []);

  return {
    supported,
    permission,
    subscribed,
    busy,
    dismissed,
    feedback,
    enableNotifications,
    sendTestPush,
    dismissPrompt,
  };
}

export function BrowserNotificationPopup({
  state,
}: {
  state: ReturnType<typeof useBrowserNotifications>;
}) {
  const {
    supported,
    permission,
    subscribed,
    busy,
    dismissed,
    feedback,
    enableNotifications,
    dismissPrompt,
  } = state;

  if (!supported) return null;

  const needsConsent =
    !dismissed &&
    permission !== "denied" &&
    (permission === "default" || !subscribed);

  if (!needsConsent && !feedback) return null;

  return (
    <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="h-9 w-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
          <BellRing className="h-4 w-4 text-sky-400" />
        </div>
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-zinc-100">
            {subscribed
              ? "Browser Expiration Alerts Active"
              : "Enable Browser Notifications for Expiring ITP, RCA & Service?"}
          </p>
          <p className="text-xs text-zinc-300">
            {feedback ||
              "Agree once to receive browser push popups on this device 30, 14, 7, and 1 day before any car document or revision expires."}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        {!subscribed && permission !== "denied" && (
          <button
            type="button"
            disabled={busy}
            onClick={enableNotifications}
            className="h-8 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Bell className="h-3.5 w-3.5" />
            )}
            <span>Allow Notifications</span>
          </button>
        )}
        <button
          type="button"
          onClick={dismissPrompt}
          title="Dismiss"
          className="h-8 px-2.5 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-400 hover:text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
          <span>{subscribed ? "Hide" : "Later"}</span>
        </button>
      </div>
    </div>
  );
}

export function BrowserPushHeaderButton({
  state,
}: {
  state: ReturnType<typeof useBrowserNotifications>;
}) {
  const {
    supported,
    permission,
    subscribed,
    busy,
    enableNotifications,
    sendTestPush,
  } = state;

  if (!supported) return null;

  const isActive = permission === "granted" && subscribed;

  return (
    <button
      type="button"
      disabled={busy}
      onClick={isActive ? sendTestPush : enableNotifications}
      title={
        isActive
          ? "Browser notifications active — click to send a test browser popup"
          : permission === "denied"
          ? "Notifications blocked in browser settings"
          : "Enable browser notifications for expiring documents"
      }
      className={`h-9 px-3 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition ${
        isActive
          ? "bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-500/30 text-emerald-300"
          : "bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300"
      }`}
    >
      {busy ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : isActive ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" />
      ) : (
        <Bell className="h-3.5 w-3.5 text-sky-400" />
      )}
      <span className="hidden lg:inline">
        {isActive ? "Alerts On" : "Browser Alerts"}
      </span>
    </button>
  );
}
