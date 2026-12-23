"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  BellRing,
  Check,
  Download,
  ExternalLink,
  Loader2,
  Share,
  Smartphone,
  X,
} from "lucide-react";

export interface UrgentAlertItem {
  id: string;
  carNickname: string;
  title: string;
  days: number;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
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

export function useBrowserNotifications(
  memberId: number,
  urgentAlerts: UrgentAlertItem[]
) {
  const [pushSupported, setPushSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribedForMember, setSubscribedForMember] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isInAppWebView, setIsInAppWebView] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const dismissStorageKey = `miracol_prompt_dismissed_m_${memberId}`;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const ua = window.navigator.userAgent || "";
    const iosDevice =
      /iPad|iPhone|iPod/.test(ua) ||
      (window.navigator.platform === "MacIntel" &&
        window.navigator.maxTouchPoints > 1);
    setIsIos(iosDevice);

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((window.navigator as unknown as { standalone?: boolean }).standalone);
    setIsStandalone(standalone);

    // Detect Yahoo Mail, Gmail iOS, Facebook/Instagram/WhatsApp embedded webviews
    const inApp =
      /YahooMail|YMApp|FBAN|FBAV|Instagram|Line\/|GSA\/|wv\)/i.test(ua);
    setIsInAppWebView(inApp);

    if (sessionStorage.getItem(dismissStorageKey) === "1") {
      setDismissed(true);
    } else {
      setDismissed(false);
    }

    const win = window as unknown as {
      __miracolInstallPrompt?: BeforeInstallPromptEvent | null;
    };
    if (win.__miracolInstallPrompt) {
      setInstallPromptEvent(win.__miracolInstallPrompt);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      win.__miracolInstallPrompt = e as BeforeInstallPromptEvent;
      setInstallPromptEvent(e as BeforeInstallPromptEvent);
    };
    const onPreCapturedReady = () => {
      if (win.__miracolInstallPrompt) {
        setInstallPromptEvent(win.__miracolInstallPrompt);
      }
    };
    const onAppInstalled = () => {
      win.__miracolInstallPrompt = null;
      setInstallPromptEvent(null);
      setIsStandalone(true);
      setFeedback("Miracol AutoLog AI installed on your device!");
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("miracol-install-ready", onPreCapturedReady);
    window.addEventListener("appinstalled", onAppInstalled);

    const canNotify =
      "Notification" in window && "serviceWorker" in navigator;
    setPushSupported(canNotify);

    if (canNotify) {
      setPermission(Notification.permission);
      navigator.serviceWorker
        .register("/sw.js")
        .then(async (reg) => {
          if ("pushManager" in reg) {
            const existing = await reg.pushManager.getSubscription();
            if (existing) {
              // Verify whether THIS specific logged-in user account owns this device subscription
              const checkRes = await fetch(
                `/api/push/subscribe?endpoint=${encodeURIComponent(
                  existing.endpoint
                )}`
              ).catch(() => null);
              if (checkRes && checkRes.ok) {
                const checkData = (await checkRes.json()) as {
                  subscribed?: boolean;
                };
                setSubscribedForMember(Boolean(checkData.subscribed));
              } else {
                setSubscribedForMember(false);
              }
            } else {
              setSubscribedForMember(false);
            }
          }

          if (Notification.permission === "granted" && urgentAlerts.length > 0) {
            const critical = urgentAlerts.filter((a) => a.days <= 14);
            const todayKey = `miracol_local_notified_${memberId}_${new Date()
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
                icon: "/icon-192.png",
                badge: "/icon-192.png",
                tag: "miracol-daily-local",
              });
            }
          }
        })
        .catch(() => {});
    } else if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("miracol-install-ready", onPreCapturedReady);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [memberId, dismissStorageKey, urgentAlerts]);

  const installApp = useCallback(async () => {
    if (installPromptEvent) {
      await installPromptEvent.prompt();
      const choice = await installPromptEvent.userChoice;
      (
        window as unknown as {
          __miracolInstallPrompt?: BeforeInstallPromptEvent | null;
        }
      ).__miracolInstallPrompt = null;
      setInstallPromptEvent(null);
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
      }
      return;
    }
    if (isIos && !isStandalone) {
      setShowIosGuide((v) => !v);
    }
  }, [installPromptEvent, isIos, isStandalone]);

  const enableNotifications = useCallback(async () => {
    if (!pushSupported) {
      if (isIos && !isStandalone) {
        setShowIosGuide(true);
      }
      return;
    }
    setBusy(true);
    setFeedback(null);

    try {
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        setFeedback(
          "Browser notifications are blocked in this browser. Enable notifications in the address bar icon to receive expiration alerts."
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
        setSubscribedForMember(true);
        setFeedback("Browser expiration notifications enabled for your account!");
      } else {
        await reg.showNotification("Miracol AutoLog AI · Alerts Enabled", {
          body: "You will receive browser alerts here when an ITP, RCA, Rovinietă, or service deadline approaches.",
          icon: "/icon-192.png",
          tag: "miracol-local-welcome",
        });
        setSubscribedForMember(true);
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
  }, [pushSupported, isIos, isStandalone]);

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
    sessionStorage.setItem(dismissStorageKey, "1");
    setDismissed(true);
    setShowIosGuide(false);
  }, [dismissStorageKey]);

  return {
    pushSupported,
    permission,
    subscribed: subscribedForMember,
    isStandalone,
    isIos,
    isInAppWebView,
    canInstallNative: Boolean(installPromptEvent),
    showIosGuide,
    busy,
    dismissed,
    feedback,
    installApp,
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
    pushSupported,
    permission,
    subscribed,
    isStandalone,
    isIos,
    isInAppWebView,
    canInstallNative,
    showIosGuide,
    busy,
    dismissed,
    feedback,
    installApp,
    enableNotifications,
    dismissPrompt,
  } = state;

  const needsIosInstall = isIos && !isStandalone;
  const needsPushConsent =
    pushSupported && permission !== "denied" && !subscribed;
  const showBanner =
    (!dismissed &&
      (isInAppWebView ||
        canInstallNative ||
        needsIosInstall ||
        needsPushConsent)) ||
    Boolean(feedback) ||
    showIosGuide;

  if (!showBanner) return null;

  return (
    <div className="rounded-2xl bg-sky-500/10 border border-sky-500/30 p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
            {isInAppWebView ? (
              <ExternalLink className="h-4 w-4 text-amber-300" />
            ) : canInstallNative || needsIosInstall ? (
              <Smartphone className="h-4 w-4 text-sky-400" />
            ) : (
              <BellRing className="h-4 w-4 text-sky-400" />
            )}
          </div>
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-zinc-100">
              {isInAppWebView
                ? "Open in Safari or Chrome to Install App & Enable Notifications"
                : needsIosInstall
                ? "Install Miracol AutoLog AI on iPhone / iPad + Enable Alerts"
                : canInstallNative && !subscribed
                ? "Install Miracol AutoLog AI App & Enable Expiration Alerts"
                : canInstallNative
                ? "Install Miracol AutoLog AI App on This Device"
                : subscribed
                ? "Browser Expiration Alerts Active"
                : "Enable Browser Notifications for Expiring ITP, RCA & Service?"}
            </p>
            <p className="text-xs text-zinc-300 leading-relaxed">
              {feedback
                ? feedback
                : isInAppWebView
                ? "You opened this link inside an email app browser (which blocks app installs and push notifications). Tap your screen's browser menu (⋯ or compass icon) and choose 'Open in Safari / Chrome'."
                : needsIosInstall
                ? "On iPhone/iPad, Apple requires adding the app to your Home Screen before browser push notifications work. Tap 'How to Install' below."
                : "Install the app to your device or allow browser push popups 30, 14, 7, and 1 day before any car document or revision expires."}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center">
          {canInstallNative && (
            <button
              type="button"
              onClick={installApp}
              className="h-8 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          )}

          {needsIosInstall && !isInAppWebView && (
            <button
              type="button"
              onClick={installApp}
              className="h-8 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share className="h-3.5 w-3.5" />
              <span>{showIosGuide ? "Hide Steps" : "Install on iPhone"}</span>
            </button>
          )}

          {needsPushConsent && !isInAppWebView && (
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
            <span>{subscribed && !canInstallNative ? "Hide" : "Later"}</span>
          </button>
        </div>
      </div>

      {showIosGuide && (
        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-3 text-xs text-zinc-200 space-y-1">
          <p className="font-semibold text-sky-300">
            3 Quick Taps on iPhone / iPad Safari:
          </p>
          <p>
            1. Tap the <strong>Share</strong> button (square with upward arrow)
            in Safari&apos;s bar.
          </p>
          <p>
            2. Scroll down and tap <strong>Add to Home Screen</strong> &rarr;{" "}
            <strong>Add</strong>.
          </p>
          <p>
            3. Open <strong>Miracol AutoLog</strong> from your Home Screen and
            tap <strong>Allow Notifications</strong>.
          </p>
        </div>
      )}
    </div>
  );
}

export function BrowserPushHeaderButton({
  state,
}: {
  state: ReturnType<typeof useBrowserNotifications>;
}) {
  const {
    pushSupported,
    permission,
    subscribed,
    isIos,
    isStandalone,
    canInstallNative,
    busy,
    installApp,
    enableNotifications,
    sendTestPush,
  } = state;

  const isActive = pushSupported && permission === "granted" && subscribed;

  return (
    <div className="inline-flex items-center gap-1.5">
      {(canInstallNative || (isIos && !isStandalone)) && (
        <button
          type="button"
          onClick={installApp}
          title="Install Miracol AutoLog AI to Home Screen / Desktop"
          className="h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-sky-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Install App</span>
        </button>
      )}

      {pushSupported && (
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
      )}
    </div>
  );
}
