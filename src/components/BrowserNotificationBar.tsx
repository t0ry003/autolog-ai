"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Send,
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

const DISMISS_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function isDismissedLocally(key: string): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return raw === "1";
    return Date.now() - ts < DISMISS_COOLDOWN_MS;
  } catch {
    return false;
  }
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
  // Wait until async subscription + storage checks finish so the banner never flashes & vanishes in 1ms
  const [ready, setReady] = useState(false);
  const [pushSupported, setPushSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [subscribedForMember, setSubscribedForMember] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isInAppWebView, setIsInAppWebView] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(true);
  const [feedback, setFeedback] = useState<{
    tone: "ok" | "warn" | "error";
    text: string;
  } | null>(null);

  const dismissStorageKey = `miracol_prompt_dismissed_v2_m_${memberId}`;
  const swRegRef = useRef<ServiceWorkerRegistration | null>(null);

  // Effect 1: Device capability detection, install prompt capture, and per-account subscription check
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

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

    const inApp =
      /YahooMail|YMApp|FBAN|FBAV|Instagram|Line\/|GSA\/|wv\)/i.test(ua);
    setIsInAppWebView(inApp);

    const alreadyDismissed = isDismissedLocally(dismissStorageKey);
    setDismissed(alreadyDismissed);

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
      setFeedback({
        tone: "ok",
        text: "Miracol AutoLog AI installed on your device!",
      });
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("miracol-install-ready", onPreCapturedReady);
    window.addEventListener("appinstalled", onAppInstalled);

    const canNotify =
      "Notification" in window && "serviceWorker" in navigator;
    setPushSupported(canNotify);

    async function init() {
      try {
        if (canNotify) {
          if (!cancelled) setPermission(Notification.permission);
          const reg = await navigator.serviceWorker.register("/sw.js");
          swRegRef.current = reg;

          if ("pushManager" in reg) {
            const existing = await reg.pushManager.getSubscription();
            if (existing) {
              const checkRes = await fetch(
                `/api/push/subscribe?endpoint=${encodeURIComponent(
                  existing.endpoint
                )}`
              ).catch(() => null);
              if (checkRes && checkRes.ok) {
                const checkData = (await checkRes.json()) as {
                  subscribed?: boolean;
                };
                if (!cancelled) {
                  setSubscribedForMember(Boolean(checkData.subscribed));
                }
              } else if (!cancelled) {
                setSubscribedForMember(false);
              }
            } else if (!cancelled) {
              setSubscribedForMember(false);
            }
          }
        } else if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.register("/sw.js");
          swRegRef.current = reg;
        }
      } catch {
        // Ignore SW errors in restricted browsers / WebViews
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("miracol-install-ready", onPreCapturedReady);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [memberId, dismissStorageKey]);

  // Effect 2: Once-per-day local notification summary for critical expirations (<= 14 days)
  useEffect(() => {
    if (!ready || !pushSupported || permission !== "granted") return;
    if (urgentAlerts.length === 0) return;

    const critical = urgentAlerts.filter((a) => a.days <= 14);
    if (critical.length === 0) return;

    const todayKey = `miracol_local_notified_${memberId}_${new Date()
      .toISOString()
      .slice(0, 10)}`;
    try {
      if (localStorage.getItem(todayKey)) return;
      localStorage.setItem(todayKey, "1");
    } catch {
      return;
    }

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

    const reg = swRegRef.current;
    if (reg) {
      reg
        .showNotification("Miracol AutoLog AI · Expiring Soon", {
          body: summary,
          icon: "/icon-192.png",
          badge: "/icon-192.png",
          tag: "miracol-daily-local",
        })
        .catch(() => {});
    }
  }, [ready, pushSupported, permission, memberId, urgentAlerts]);

  const clearFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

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
        setFeedback({
          tone: "ok",
          text: "App added to your device home screen!",
        });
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
      } else {
        setFeedback({
          tone: "warn",
          text: "This browser doesn't support web push notifications.",
        });
      }
      return;
    }

    setBusy(true);
    setFeedback(null);

    try {
      const result = await Notification.requestPermission();
      setPermission(result);

      if (result !== "granted") {
        setFeedback({
          tone: "warn",
          text: "Notifications are blocked. Open your browser site settings to allow notifications for this site.",
        });
        return;
      }

      const reg = await navigator.serviceWorker.register("/sw.js");
      swRegRef.current = reg;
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
        setFeedback({
          tone: "ok",
          text: "Expiration alerts enabled for your account!",
        });
      } else {
        await reg.showNotification("Miracol AutoLog AI · Alerts Enabled", {
          body: "You will receive browser alerts here when an ITP, RCA, Rovinietă, or service deadline approaches.",
          icon: "/icon-192.png",
          tag: "miracol-local-welcome",
        });
        setSubscribedForMember(true);
        setFeedback({
          tone: "ok",
          text: "Browser notifications enabled!",
        });
      }
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not enable browser notifications",
      });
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
      setFeedback({
        tone: "ok",
        text: "Test notification sent! Check your device alerts.",
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text:
          err instanceof Error ? err.message : "Failed to send test alert",
      });
    } finally {
      setBusy(false);
    }
  }, []);

  const dismissPrompt = useCallback(() => {
    try {
      localStorage.setItem(dismissStorageKey, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
    setDismissed(true);
    setShowIosGuide(false);
    setFeedback(null); // Critical: clear feedback so Hide ALWAYS closes the banner immediately
  }, [dismissStorageKey]);

  const isActive = pushSupported && permission === "granted" && subscribedForMember;

  return {
    ready,
    pushSupported,
    permission,
    subscribed: subscribedForMember,
    isActive,
    isStandalone,
    isIos,
    isInAppWebView,
    canInstallNative: Boolean(installPromptEvent),
    showIosGuide,
    setShowIosGuide,
    sheetOpen,
    setSheetOpen,
    busy,
    dismissed,
    feedback,
    clearFeedback,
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
    ready,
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

  // Never flash before async checks complete
  if (!ready) return null;

  const needsIosInstall = isIos && !isStandalone && !isInAppWebView;
  const needsPushConsent =
    pushSupported && permission !== "denied" && !subscribed && !isInAppWebView;
  const hasAction =
    isInAppWebView || canInstallNative || needsIosInstall || needsPushConsent;

  // Strictly respect dismissal — Hide/Later ALWAYS closes the banner
  if (dismissed || (!hasAction && !feedback && !showIosGuide)) {
    return null;
  }

  return (
    <div className="rounded-2xl bg-zinc-900/90 border border-sky-500/25 p-3.5 sm:p-4 space-y-3 shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center shrink-0 mt-0.5">
            {isInAppWebView ? (
              <ExternalLink className="h-4 w-4 text-amber-300" />
            ) : canInstallNative || needsIosInstall ? (
              <Smartphone className="h-4 w-4 text-sky-400" />
            ) : (
              <BellRing className="h-4 w-4 text-sky-400" />
            )}
          </div>
          <div className="space-y-0.5 min-w-0">
            <p className="text-[13px] font-semibold text-zinc-100 leading-snug">
              {isInAppWebView
                ? "Open in Safari or Chrome"
                : needsIosInstall
                ? "Install on iPhone & Enable Alerts"
                : canInstallNative && !subscribed
                ? "Install App & Enable Alerts"
                : canInstallNative
                ? "Install Miracol AutoLog App"
                : subscribed
                ? "Alerts Enabled"
                : "Enable Expiration Alerts"}
            </p>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {feedback
                ? feedback.text
                : isInAppWebView
                ? "Email app browsers block installs & push notifications. Tap ⋯ and choose 'Open in Safari / Chrome'."
                : needsIosInstall
                ? "Add this app to your Home Screen first so iOS allows push reminders."
                : "Get notified 30, 14, 7, and 1 day before any ITP, RCA, Rovinietă, or service expires."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={dismissPrompt}
          aria-label="Hide notification prompt"
          title="Hide"
          className="h-8 w-8 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 flex items-center justify-center shrink-0 cursor-pointer transition"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {(canInstallNative || needsIosInstall || needsPushConsent) && (
        <div className="flex flex-wrap items-center gap-2 pl-12">
          {canInstallNative && (
            <button
              type="button"
              onClick={installApp}
              className="h-8 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install App</span>
            </button>
          )}

          {needsIosInstall && (
            <button
              type="button"
              onClick={installApp}
              className="h-8 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
            >
              <Share className="h-3.5 w-3.5" />
              <span>{showIosGuide ? "Hide Steps" : "How to Install"}</span>
            </button>
          )}

          {needsPushConsent && (
            <button
              type="button"
              disabled={busy}
              onClick={enableNotifications}
              className="h-8 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Bell className="h-3.5 w-3.5" />
              )}
              <span>Allow Alerts</span>
            </button>
          )}

          <button
            type="button"
            onClick={dismissPrompt}
            className="h-8 px-3 rounded-xl text-xs font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/80 cursor-pointer transition"
          >
            Hide
          </button>
        </div>
      )}

      {showIosGuide && (
        <div className="rounded-xl bg-zinc-950/90 border border-zinc-800 p-3 text-xs text-zinc-300 space-y-1.5">
          <p className="font-semibold text-sky-300">
            iPhone / iPad Safari (3 steps):
          </p>
          <p>
            1. Tap the <strong>Share</strong> icon in Safari&apos;s bottom bar.
          </p>
          <p>
            2. Choose <strong>Add to Home Screen</strong> &rarr;{" "}
            <strong>Add</strong>.
          </p>
          <p>
            3. Open <strong>Miracol AutoLog</strong> from your Home Screen and
            allow notifications.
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
  const { isActive, permission, setSheetOpen, clearFeedback } = state;

  return (
    <button
      type="button"
      onClick={() => {
        clearFeedback();
        setSheetOpen(true);
      }}
      aria-label="Notifications & App Install"
      title={
        isActive
          ? "Browser alerts active — tap to manage or test"
          : permission === "denied"
          ? "Notifications blocked — tap for help"
          : "Notifications & App Install"
      }
      className="relative h-9 w-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer transition shrink-0"
    >
      {isActive ? (
        <BellRing className="h-4 w-4 text-emerald-400" />
      ) : permission === "denied" ? (
        <BellOff className="h-4 w-4 text-amber-400" />
      ) : (
        <Bell className="h-4 w-4 text-zinc-300" />
      )}
      <span
        className={`absolute top-2 right-2 h-1.5 w-1.5 rounded-full ${
          isActive
            ? "bg-emerald-400"
            : permission === "denied"
            ? "bg-amber-400"
            : "bg-sky-400"
        }`}
      />
    </button>
  );
}

export function AlertsCenterModal({
  state,
}: {
  state: ReturnType<typeof useBrowserNotifications>;
}) {
  const {
    sheetOpen,
    setSheetOpen,
    pushSupported,
    permission,
    isActive,
    isStandalone,
    isIos,
    isInAppWebView,
    canInstallNative,
    busy,
    feedback,
    installApp,
    enableNotifications,
    sendTestPush,
  } = state;

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sheetOpen, setSheetOpen]);

  if (!sheetOpen) return null;

  return (
    <div
      className="anim-backdrop fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) setSheetOpen(false);
      }}
    >
      <div className="anim-sheet w-full max-w-md bg-zinc-900 border border-zinc-800 rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden safe-pb">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-sky-500/12 border border-sky-500/25 flex items-center justify-center">
              <BellRing className="h-4 w-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Alerts &amp; Device App
              </h2>
              <p className="text-[11px] text-zinc-400">
                Push reminders &amp; Home Screen install
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSheetOpen(false)}
            aria-label="Close"
            className="h-8 w-8 rounded-lg hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Notification status card */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-100">
                Browser Notifications
              </span>
              <span
                className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                  isActive
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : permission === "denied"
                    ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                    : "bg-zinc-800 text-zinc-300 border-zinc-700"
                }`}
              >
                {isActive
                  ? "Active"
                  : permission === "denied"
                  ? "Blocked"
                  : "Not enabled"}
              </span>
            </div>

            <p className="text-xs text-zinc-400 leading-relaxed">
              {isInAppWebView
                ? "You are inside an email app browser which blocks push notifications. Open this link in Safari or Chrome."
                : permission === "denied"
                ? "Notifications were blocked in browser settings. Tap the lock/settings icon in your address bar to allow them."
                : !pushSupported && isIos && !isStandalone
                ? "On iPhone/iPad, install Miracol AutoLog to your Home Screen below to unlock push alerts."
                : "Receive instant alerts 30, 14, 7, and 1 day before ITP, RCA, Rovinietă, or scheduled service expires."}
            </p>

            {pushSupported && permission !== "denied" && (
              <div className="flex flex-wrap gap-2">
                {isActive ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={sendTestPush}
                    className="h-9 px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Send Test Notification</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={enableNotifications}
                    className="h-9 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Bell className="h-3.5 w-3.5" />
                    )}
                    <span>Enable Notifications</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Install App card */}
          <div className="rounded-2xl bg-zinc-950/90 border border-zinc-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-100">
                App Installation
              </span>
              <span
                className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
                  isStandalone
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-zinc-800 text-zinc-300 border-zinc-700"
                }`}
              >
                {isStandalone ? "Installed" : "Browser"}
              </span>
            </div>

            {isStandalone ? (
              <div className="flex items-center gap-2 text-xs text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Running as an installed app on this device.</span>
              </div>
            ) : isIos ? (
              <div className="space-y-1.5 text-xs text-zinc-400">
                <p>
                  1. Tap <strong className="text-zinc-200">Share</strong> in
                  Safari.
                </p>
                <p>
                  2. Tap{" "}
                  <strong className="text-zinc-200">Add to Home Screen</strong>{" "}
                  &rarr; <strong className="text-zinc-200">Add</strong>.
                </p>
                <p>
                  3. Open{" "}
                  <strong className="text-zinc-200">Miracol AutoLog</strong>{" "}
                  from your Home Screen.
                </p>
              </div>
            ) : canInstallNative ? (
              <button
                type="button"
                onClick={installApp}
                className="h-9 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Install to Device</span>
              </button>
            ) : (
              <p className="text-xs text-zinc-400">
                Open your browser menu (⋮) and select{" "}
                <strong className="text-zinc-200">Install app</strong> or{" "}
                <strong className="text-zinc-200">Add to Home screen</strong>.
              </p>
            )}
          </div>

          {feedback && (
            <div
              className={`rounded-xl px-3.5 py-2.5 text-xs border flex items-center gap-2 ${
                feedback.tone === "ok"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-200"
                  : feedback.tone === "warn"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-200"
                  : "bg-red-500/10 border-red-500/30 text-red-200"
              }`}
            >
              {feedback.tone === "ok" && (
                <Check className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
