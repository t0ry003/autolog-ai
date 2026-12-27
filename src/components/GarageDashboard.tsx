"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  FileCheck2,
  FileText,
  Fuel,
  Gauge,
  LayoutGrid,
  LogOut,
  Menu,
  Plus,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  COMPLIANCE_META,
  CORE_COMPLIANCE_TYPES,
  SERVICE_CATEGORY_META,
  daysUntil,
  expiryTone,
  formatDateRo,
  formatKm,
  formatMoney,
  formatProviderShort,
} from "@/lib/format";
import { BrandLogo } from "@/components/BrandLogo";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import { ScannerModal } from "@/components/ScannerModal";
import { CarSettingsModal } from "@/components/CarSettingsModal";
import {
  AlertsCenterModal,
  BrowserNotificationPopup,
  BrowserPushHeaderButton,
  useBrowserNotifications,
} from "@/components/BrowserNotificationBar";
import type {
  CarRow,
  ComplianceItemRow,
  ComplianceType,
  FamilyMemberRow,
  ServiceCategory,
  ServiceLineItem,
  ServiceRecordRow,
} from "@/types/database";

interface GarageDashboardProps {
  userEmail: string;
  currentMember: FamilyMemberRow;
  familyMembers: FamilyMemberRow[];
  cars: CarRow[];
  carAvatarUrls: Record<number, string>;
  complianceItems: ComplianceItemRow[];
  serviceRecords: ServiceRecordRow[];
}

export function GarageDashboard({
  userEmail,
  currentMember,
  familyMembers,
  cars,
  carAvatarUrls,
  complianceItems,
  serviceRecords,
}: GarageDashboardProps) {
  const router = useRouter();
  const historyRef = useRef<HTMLElement | null>(null);

  const initialDefaultCarId =
    currentMember.default_car_id &&
    cars.some((c) => c.id === currentMember.default_car_id)
      ? currentMember.default_car_id
      : cars[0]?.id ?? 0;

  const [selectedView, setSelectedView] = useState<number | "fleet">(
    initialDefaultCarId
  );
  const [scannerState, setScannerState] = useState<{
    open: boolean;
    mode: "scan" | "manual_compliance" | "manual_service";
    presetCompliance?: ComplianceType;
  }>({ open: false, mode: "scan" });
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: "car" | "family";
  }>({ open: false, tab: "car" });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "service" | "compliance"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [copiedVin, setCopiedVin] = useState(false);
  const [editingKm, setEditingKm] = useState(false);
  const [kmInput, setKmInput] = useState("");

  const activeCar = useMemo(() => {
    if (selectedView === "fleet") return cars[0];
    return cars.find((c) => c.id === selectedView) ?? cars[0];
  }, [cars, selectedView]);

  function toggleExpanded(key: string) {
    setExpandedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function carHealthBadge(carId: number): "expired" | "soon" | "ok" {
    const active = complianceItems.filter(
      (i) => i.car_id === carId && i.is_active
    );
    const hasItp = active.some((i) => i.item_type === "itp");
    const hasRca = active.some((i) => i.item_type === "rca");
    let worst: "expired" | "soon" | "ok" = !hasItp || !hasRca ? "soon" : "ok";
    for (const item of active) {
      const d = daysUntil(item.expires_at);
      if (d !== null && d <= 0) return "expired";
      if (d !== null && d <= 30) worst = "soon";
    }
    return worst;
  }

  async function saveQuickKm() {
    if (!activeCar) return;
    const nextKm = Number(kmInput);
    if (!Number.isFinite(nextKm) || nextKm < 0) return;
    const supabase = createClient();
    await supabase
      .from("cars")
      .update({ current_km: Math.round(nextKm) })
      .eq("id", activeCar.id);
    setEditingKm(false);
    router.refresh();
  }

  async function deleteRecord(kind: "service" | "compliance", id: number) {
    if (!confirm("Delete this record from car history?")) return;
    const supabase = createClient();
    if (kind === "service") {
      await supabase.from("service_records").delete().eq("id", id);
    } else {
      await supabase.from("compliance_items").delete().eq("id", id);
    }
    router.refresh();
  }

  const scopedCarIds = useMemo(
    () =>
      selectedView === "fleet"
        ? new Set(cars.map((c) => c.id))
        : new Set([activeCar?.id]),
    [selectedView, cars, activeCar]
  );

  const activeComplianceByCar = useMemo(() => {
    const map = new Map<string, ComplianceItemRow>();
    for (const item of complianceItems) {
      if (!item.is_active) continue;
      if (activeCar && item.car_id === activeCar.id) {
        if (!map.has(item.item_type)) {
          map.set(item.item_type, item);
        }
      }
    }
    return map;
  }, [complianceItems, activeCar]);

  const stats = useMemo(() => {
    let serviceRon = 0;
    let complianceRon = 0;
    let complianceEur = 0;
    let extraEur = 0;

    let serviceCount = 0;
    let complianceCount = 0;

    for (const s of serviceRecords) {
      if (!scopedCarIds.has(s.car_id)) continue;
      serviceCount++;
      if (s.currency === "EUR") extraEur += Number(s.total_cost || 0);
      else serviceRon += Number(s.total_cost || 0);
    }

    for (const c of complianceItems) {
      if (!scopedCarIds.has(c.car_id)) continue;
      if (c.is_active) complianceCount++;
      if (c.currency === "EUR") {
        extraEur += Number(c.cost_amount || 0);
        complianceEur += Number(c.cost_amount || 0);
      } else complianceRon += Number(c.cost_amount || 0);
    }

    let nextDueKm: number | null = null;
    let nextDueDate: string | null = null;
    let nextDueCarNickname: string | null = null;
    if (selectedView === "fleet") {
      // Pick soonest upcoming revision across all 3 cars
      const perCarLatest: ServiceRecordRow[] = [];
      for (const car of cars) {
        const latest = serviceRecords
          .filter((s) => s.car_id === car.id && (s.next_due_km || s.next_due_date))
          .sort((a, b) => {
            const dCmp = (b.service_date || "").localeCompare(a.service_date || "");
            if (dCmp !== 0) return dCmp;
            if ((b.odometer_km || 0) !== (a.odometer_km || 0)) {
              return (b.odometer_km || 0) - (a.odometer_km || 0);
            }
            return b.id - a.id;
          })[0];
        if (latest) perCarLatest.push(latest);
      }
      perCarLatest.sort((a, b) =>
        (a.next_due_date || "9999").localeCompare(b.next_due_date || "9999")
      );
      const soonest = perCarLatest[0];
      if (soonest) {
        nextDueKm = soonest.next_due_km ?? null;
        nextDueDate = soonest.next_due_date ?? null;
        nextDueCarNickname =
          cars.find((c) => c.id === soonest.car_id)?.nickname ?? null;
      }
    } else if (activeCar) {
      const carServices = serviceRecords
        .filter((s) => s.car_id === activeCar.id && (s.next_due_km || s.next_due_date))
        .sort((a, b) => {
          const dCmp = (b.service_date || "").localeCompare(a.service_date || "");
          if (dCmp !== 0) return dCmp;
          if ((b.odometer_km || 0) !== (a.odometer_km || 0)) {
            return (b.odometer_km || 0) - (a.odometer_km || 0);
          }
          return b.id - a.id;
        });
      const latest = carServices[0];
      if (latest) {
        nextDueKm = latest.next_due_km ?? null;
        nextDueDate = latest.next_due_date ?? null;
      }
    }

    return {
      totalRon: serviceRon + complianceRon,
      serviceRon,
      complianceRon,
      complianceEur,
      serviceCount,
      complianceCount,
      extraEur,
      nextDueKm,
      nextDueDate,
      nextDueCarNickname,
    };
  }, [serviceRecords, complianceItems, scopedCarIds, activeCar]);

  const timeline = useMemo(() => {
    const carMap = new Map(cars.map((c) => [c.id, c]));
    const q = searchQuery.trim().toLowerCase();

    type TimelineEntry =
      | {
          kind: "service";
          sortDate: string;
          car: CarRow;
          record: ServiceRecordRow;
        }
      | {
          kind: "compliance";
          sortDate: string;
          car: CarRow;
          record: ComplianceItemRow;
        };

    const list: TimelineEntry[] = [];

    if (historyFilter !== "compliance") {
      for (const s of serviceRecords) {
        if (!scopedCarIds.has(s.car_id)) continue;
        const car = carMap.get(s.car_id);
        if (!car) continue;
        if (q) {
          const hay = `${s.title} ${s.workshop_name} ${s.invoice_number} ${s.notes} ${s.extracted_text} ${JSON.stringify(
            s.line_items
          )}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({
          kind: "service",
          sortDate: s.service_date || s.created_at.slice(0, 10),
          car,
          record: s,
        });
      }
    }

    if (historyFilter !== "service") {
      for (const c of complianceItems) {
        if (!scopedCarIds.has(c.car_id)) continue;
        const car = carMap.get(c.car_id);
        if (!car) continue;
        if (q) {
          const hay = `${c.title} ${c.provider} ${c.policy_or_series} ${c.item_type} ${c.notes} ${c.extracted_text}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({
          kind: "compliance",
          sortDate: c.valid_from || c.created_at.slice(0, 10),
          car,
          record: c,
        });
      }
    }

    list.sort((a, b) => b.sortDate.localeCompare(a.sortDate));
    return list;
  }, [
    cars,
    serviceRecords,
    complianceItems,
    scopedCarIds,
    historyFilter,
    searchQuery,
  ]);

  const urgentFleetAlerts = useMemo(() => {
    const carMap = new Map(cars.map((c) => [c.id, c]));
    const alerts: {
      id: string;
      car: CarRow;
      title: string;
      expiresAt: string;
      days: number;
    }[] = [];

    for (const c of complianceItems) {
      if (!c.is_active) continue;
      const d = daysUntil(c.expires_at);
      if (d === null || d > 30) continue;
      const car = carMap.get(c.car_id);
      if (!car) continue;
      const meta =
        COMPLIANCE_META[c.item_type as ComplianceType] ?? COMPLIANCE_META.other;
      alerts.push({
        id: `comp-${c.id}`,
        car,
        title: `${meta.shortLabel} (${c.provider || c.title})`,
        expiresAt: c.expires_at,
        days: d,
      });
    }

    alerts.sort((a, b) => a.days - b.days);
    return alerts;
  }, [cars, complianceItems]);

  const urgentAlertItems = useMemo(
    () =>
      urgentFleetAlerts.map((a) => ({
        id: a.id,
        carNickname: a.car.nickname,
        title: a.title,
        days: a.days,
      })),
    [urgentFleetAlerts]
  );

  const pushState = useBrowserNotifications(currentMember.id, urgentAlertItems);

  const extraComplianceItems = useMemo(
    () =>
      Array.from(activeComplianceByCar.values()).filter(
        (i) => !CORE_COMPLIANCE_TYPES.includes(i.item_type as ComplianceType)
      ),
    [activeComplianceByCar]
  );

  const fleetSummary = useMemo(() => {
    const perCar = cars.map((car) => {
      const carComps = complianceItems.filter(
        (i) => i.car_id === car.id && i.is_active
      );
      const carServices = serviceRecords.filter((s) => s.car_id === car.id);

      let spentRon = 0;
      for (const s of carServices) {
        if (s.currency !== "EUR") spentRon += Number(s.total_cost || 0);
      }
      for (const c of complianceItems) {
        if (c.car_id === car.id && c.currency !== "EUR") {
          spentRon += Number(c.cost_amount || 0);
        }
      }

      const docs = CORE_COMPLIANCE_TYPES.map((typeKey) => {
        const item = carComps.find((c) => c.item_type === typeKey) ?? null;
        const days = item ? daysUntil(item.expires_at) : null;
        return {
          typeKey,
          shortLabel: COMPLIANCE_META[typeKey].shortLabel,
          item,
          days,
          tone: expiryTone(days),
        };
      });

      const owner = familyMembers.find((m) => m.default_car_id === car.id);
      const health = carHealthBadge(car.id);

      return {
        car,
        ownerName: owner?.display_name ?? null,
        avatarUrl: carAvatarUrls[car.id] ?? null,
        spentRon,
        recordCount: carServices.length + carComps.length,
        docs,
        health,
      };
    });

    const totalSpentRon = perCar.reduce((sum, p) => sum + p.spentRon, 0);
    const trackedDocsCount = perCar.reduce(
      (sum, p) => sum + p.docs.filter((d) => d.item !== null).length,
      0
    );
    const missingDocsCount = cars.length * CORE_COMPLIANCE_TYPES.length - trackedDocsCount;
    const validCarsCount = perCar.filter((p) => p.health === "ok").length;

    const upcomingDocs = complianceItems
      .filter((c) => c.is_active && c.expires_at)
      .map((c) => {
        const car = cars.find((x) => x.id === c.car_id);
        const days = daysUntil(c.expires_at);
        const meta =
          COMPLIANCE_META[c.item_type as ComplianceType] ??
          COMPLIANCE_META.other;
        return { item: c, car, days, meta, tone: expiryTone(days) };
      })
      .filter((x) => x.car && x.days !== null)
      .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999))
      .slice(0, 6);

    return {
      perCar,
      totalSpentRon,
      trackedDocsCount,
      missingDocsCount,
      validCarsCount,
      upcomingDocs,
    };
  }, [cars, complianceItems, serviceRecords, familyMembers, carAvatarUrls]);

  function scrollToHistory() {
    historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-28 md:pb-16">
      {/* Subtle Ambient Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(680px 300px at 15% -6%, rgba(56,189,248,0.08), transparent 70%), radial-gradient(560px 280px at 90% 2%, rgba(52,211,153,0.06), transparent 70%)",
        }}
      />

      {/* Minimal, Zero-Overlap Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-xl safe-pt">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-3">
          {/* Left: Brand */}
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo className="h-8 w-8 sm:h-9 sm:w-9 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[15px] sm:text-sm tracking-tight text-zinc-100 truncate">
                  Miracol AutoLog
                </span>
                <span className="hidden sm:inline-flex text-[11px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300">
                  {currentMember.display_name}
                </span>
              </div>
              <p className="hidden sm:block text-[11px] text-zinc-400 truncate">
                {userEmail}
              </p>
            </div>
          </div>

          {/* Right: Clean Actions (Mobile shows ONLY Bell + Menu, zero crowding!) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setScannerState({ open: true, mode: "scan" })}
              className="hidden sm:inline-flex h-9 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold items-center gap-1.5 shadow-sm cursor-pointer transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-600" />
              <span>Scan Document</span>
            </button>

            <BrowserPushHeaderButton state={pushState} />

            <button
              type="button"
              onClick={() => setSettingsModal({ open: true, tab: "family" })}
              title="Users & Alerts"
              className="hidden sm:inline-flex h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-white items-center gap-1.5 cursor-pointer transition"
            >
              <Users className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden md:inline">Users</span>
            </button>

            <form action="/auth/signout" method="post" className="hidden sm:block">
              <button
                type="submit"
                title="Sign out"
                aria-label="Sign out"
                className="h-9 w-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer transition"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>

            {/* Mobile account menu trigger */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Account menu"
              className="sm:hidden h-9 w-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-300 cursor-pointer transition"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-4 sm:pt-6 space-y-5 sm:space-y-6">
        {/* Stable, Always-Dismissible Notification / Install Banner */}
        <div className="anim-enter" style={{ animationDelay: "20ms" }}>
          <BrowserNotificationPopup state={pushState} />
        </div>

        {/* Upcoming Expirations Alert Strip — refined, calm left-accent bar */}
        {urgentFleetAlerts.length > 0 && (
          <div
            className="anim-enter rounded-2xl bg-[#14120e] ring-1 ring-amber-400/20 border-l-2 border-l-amber-400 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            style={{ animationDelay: "40ms" }}
          >
            <div className="flex items-center gap-2 shrink-0">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="text-xs font-semibold text-amber-200">
                {urgentFleetAlerts.length}{" "}
                {urgentFleetAlerts.length === 1 ? "renewal" : "renewals"} soon
              </span>
            </div>
            <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:flex-wrap sm:justify-end">
              {urgentFleetAlerts.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedView(a.car.id)}
                  className="shrink-0 text-xs px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.09] ring-1 ring-amber-400/20 text-zinc-200 cursor-pointer transition"
                >
                  <span className="font-semibold">{a.car.nickname}</span>
                  <span className="text-zinc-500 mx-1">·</span>
                  <span>{a.title}</span>
                  <span className="text-amber-300 font-mono ml-1.5 tabular-nums">
                    {a.days < 0
                      ? `${Math.abs(a.days)}d late`
                      : a.days === 0
                      ? "Today"
                      : `${a.days}d`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 3-Car Switcher: Shown on individual Garage view only (Fleet has its own comparison grid) */}
        {selectedView !== "fleet" && (
        <section
          aria-label="Garage vehicles"
          className="anim-enter -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ animationDelay: "70ms" }}
        >
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:overflow-visible pb-1">
            {cars.map((c) => {
              const isSelected = selectedView === c.id;
              const isMyDefault = currentMember.default_car_id === c.id;
              const health = carHealthBadge(c.id);
              const ownerMember = familyMembers.find(
                (m) => m.default_car_id === c.id
              );
              const avatarUrl = carAvatarUrls[c.id];

              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelectedView(c.id)}
                  className={`snap-start shrink-0 w-[235px] sm:w-auto text-left rounded-2xl p-3 border transition-all duration-200 active:scale-[0.98] cursor-pointer ${
                    isSelected
                      ? "bg-zinc-900 border-sky-400/60 shadow-[0_0_0_1px_rgba(56,189,248,0.18)]"
                      : "bg-zinc-900/50 border-zinc-800/80 hover:bg-zinc-900 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-2.5">
                    <div className="h-10 w-14 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                      {avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={avatarUrl}
                          alt={c.nickname}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Car
                          className="h-4 w-4"
                          style={{ color: c.accent_color || "#38bdf8" }}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-semibold text-[13px] text-zinc-100 truncate">
                          {c.nickname}
                        </span>
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            health === "expired"
                              ? "bg-red-400"
                              : health === "soon"
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                          }`}
                        />
                      </div>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {c.license_plate || "NO PLATE"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono text-zinc-300 tabular-nums">
                      {formatKm(c.current_km)}
                    </span>
                    <span
                      className={`text-[10px] font-mono ${
                        isMyDefault ? "text-sky-400" : "text-zinc-500"
                      }`}
                    >
                      {isMyDefault
                        ? "Default"
                        : ownerMember?.display_name ?? ""}
                    </span>
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setSelectedView("fleet")}
              className="snap-start shrink-0 w-[190px] sm:w-auto text-left rounded-2xl p-3 border transition-all duration-200 active:scale-[0.98] cursor-pointer flex flex-col justify-between bg-zinc-900/40 border-zinc-800/80 hover:bg-zinc-900 hover:border-zinc-700"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[13px] text-zinc-100">
                  All 3 Cars
                </span>
                <LayoutGrid className="h-4 w-4 text-sky-400" />
              </div>
              <p className="text-[11px] text-zinc-400 my-1.5 leading-snug">
                Combined history &amp; spend
              </p>
              <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                {serviceRecords.length + complianceItems.length}{" "}
                {serviceRecords.length + complianceItems.length === 1
                  ? "entry"
                  : "entries"}
              </span>
            </button>
          </div>
        </section>
        )}

        {/* Active Car Hero, Legal Docs, KPIs & History — smoothly animates on every car switch */}
        <div key={String(selectedView)} className="space-y-5 sm:space-y-6">
        {selectedView === "fleet" && (
          <>
            {/* Fleet Command Header + Proportional Spend Bar */}
            <section
              className="anim-car-swap rounded-3xl bg-[#111114] ring-1 ring-white/[0.06] p-4 sm:p-6 space-y-4 shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
              style={{ animationDelay: "0ms" }}
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-2 text-[11px] font-mono uppercase tracking-wider text-sky-400">
                    <LayoutGrid className="h-3.5 w-3.5" />
                    <span>Household Fleet Overview</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-zinc-100">
                    All {cars.length} Vehicles at a Glance
                  </h1>
                  <p className="text-xs text-zinc-400">
                    {fleetSummary.validCarsCount}/{cars.length} fully compliant ·{" "}
                    {fleetSummary.trackedDocsCount} tracked legal docs
                    {fleetSummary.missingDocsCount > 0
                      ? ` · ${fleetSummary.missingDocsCount} missing`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedView(initialDefaultCarId)}
                  className="self-start sm:self-auto h-9 px-3.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.98]"
                >
                  <Car className="h-3.5 w-3.5 text-sky-400" />
                  <span>&larr; Back to Garage</span>
                </button>
              </div>

              {fleetSummary.totalSpentRon > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-zinc-800/80">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400">
                    <span>Spend share across vehicles</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {formatMoney(fleetSummary.totalSpentRon, "RON")}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-zinc-950 border border-zinc-800/80 overflow-hidden flex">
                    {fleetSummary.perCar.map((entry) => {
                      const pct =
                        fleetSummary.totalSpentRon > 0
                          ? (entry.spentRon / fleetSummary.totalSpentRon) * 100
                          : 0;
                      if (pct <= 0) return null;
                      return (
                        <div
                          key={entry.car.id}
                          style={{
                            width: `${Math.max(pct, 4)}%`,
                            backgroundColor:
                              entry.car.accent_color || "#38bdf8",
                          }}
                          title={`${entry.car.nickname}: ${formatMoney(
                            entry.spentRon,
                            "RON"
                          )}`}
                          className="h-full transition-all duration-500"
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </section>

            {/* 3-Car Side-by-Side Comparison Cards */}
            <section
              aria-label="Fleet vehicle comparison"
              className="anim-car-swap grid grid-cols-1 md:grid-cols-3 gap-3.5"
              style={{ animationDelay: "55ms" }}
            >
              {fleetSummary.perCar.map((entry) => {
                const { car, ownerName, avatarUrl, spentRon, docs, health } =
                  entry;
                return (
                  <div
                    key={car.id}
                    className="rounded-3xl bg-[#111114] ring-1 ring-white/[0.06] overflow-hidden flex flex-col hover:ring-white/[0.14] transition"
                  >
                    <div
                      className="h-1 w-full"
                      style={{
                        background: `linear-gradient(90deg, ${
                          car.accent_color || "#38bdf8"
                        }, transparent 80%)`,
                      }}
                    />

                    {/* Photo Banner — tinted ambient backdrop when no photo uploaded */}
                    <button
                      type="button"
                      onClick={() => setSelectedView(car.id)}
                      className="relative h-36 w-full overflow-hidden flex items-center justify-center cursor-pointer group"
                      style={
                        avatarUrl
                          ? undefined
                          : {
                              background: `radial-gradient(240px 120px at 50% 42%, ${
                                car.accent_color || "#38bdf8"
                              }26, #0b0b0e 78%)`,
                            }
                      }
                    >
                      {avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={avatarUrl}
                          alt={car.nickname}
                          className="h-full w-full object-cover group-hover:scale-105 transition duration-500"
                        />
                      ) : (
                        <Car
                          className="h-11 w-11 opacity-85 -mt-4"
                          style={{ color: car.accent_color || "#38bdf8" }}
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/20 to-transparent" />
                      <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-zinc-950/75 backdrop-blur ring-1 ring-white/10 text-[10px] font-medium">
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            health === "expired"
                              ? "bg-red-400"
                              : docs.every((d) => d.item !== null)
                              ? health === "soon"
                                ? "bg-amber-400"
                                : "bg-emerald-400"
                              : docs.some((d) => d.item !== null)
                              ? "bg-sky-400"
                              : "bg-zinc-500"
                          }`}
                        />
                        <span className="text-zinc-200 tabular-nums">
                          {health === "expired"
                            ? "Action Needed"
                            : `${docs.filter((d) => d.item !== null).length}/${docs.length} Docs`}
                        </span>
                      </div>
                      <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2 text-left">
                        <div className="min-w-0">
                          <p className="text-base font-bold text-white leading-tight truncate">
                            {car.nickname}
                          </p>
                          <p className="text-[11px] text-zinc-300 truncate">
                            {car.make !== "Configure Make"
                              ? `${car.make} ${car.model}${
                                  car.year ? ` · ${car.year}` : ""
                                }`
                              : "Tap to configure"}
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/90 border border-zinc-700 text-zinc-100">
                          {car.license_plate || "NO PLATE"}
                        </span>
                      </div>
                    </button>

                    {/* 4-Doc Status Matrix */}
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="grid grid-cols-2 gap-2">
                        {docs.map((doc) => (
                          <div
                            key={doc.typeKey}
                            className="rounded-xl bg-zinc-950/90 border border-zinc-800/80 px-2.5 py-2 flex items-center justify-between gap-1.5"
                          >
                            <span className="text-[11px] font-medium text-zinc-300 truncate">
                              {doc.shortLabel}
                            </span>
                            <span
                              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full border whitespace-nowrap ${doc.tone.pillClass}`}
                            >
                              {doc.days === null
                                ? "—"
                                : doc.days < 0
                                ? `${Math.abs(doc.days)}d!`
                                : doc.days === 0
                                ? "Today"
                                : `${doc.days}d`}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80 text-xs">
                        <div className="space-y-0.5">
                          <p className="font-mono text-zinc-200 tabular-nums">
                            {formatKm(car.current_km)}
                          </p>
                          <p className="text-[10px] font-mono text-zinc-500">
                            {ownerName ? `${ownerName} · ` : ""}
                            {formatMoney(spentRon, "RON")}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedView(car.id)}
                          className="h-8 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-semibold cursor-pointer transition active:scale-[0.97]"
                        >
                          Open &rarr;
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* Renewal Radar across all 3 cars */}
            {fleetSummary.upcomingDocs.length > 0 && (
              <section
                aria-label="Renewal radar"
                className="anim-car-swap rounded-3xl bg-[#111114] ring-1 ring-white/[0.06] p-4 sm:p-6 space-y-3"
                style={{ animationDelay: "90ms" }}
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Renewal Radar (Chronological)
                  </h2>
                  <span className="text-[11px] font-mono text-zinc-500">
                    Next {fleetSummary.upcomingDocs.length}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {fleetSummary.upcomingDocs.map((row) => (
                    <button
                      key={row.item.id}
                      type="button"
                      onClick={() => row.car && setSelectedView(row.car.id)}
                      className="text-left rounded-2xl bg-zinc-950/90 border border-zinc-800/85 hover:border-zinc-700 p-3 flex items-center justify-between gap-2.5 cursor-pointer transition"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-zinc-100 truncate">
                          {row.car?.nickname} · {row.meta.shortLabel}
                        </p>
                        <p className="text-[11px] font-mono text-zinc-400">
                          {formatDateRo(row.item.expires_at)}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 text-[10px] font-mono px-2 py-0.5 rounded-full border ${row.tone.pillClass}`}
                      >
                        {row.tone.label}
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </>
        )}

        {selectedView !== "fleet" && activeCar && (
          <>
            {/* Full-Bleed iOS-Style Car Hero Card (compact & balanced on mobile + desktop) */}
            <section
              className="anim-car-swap rounded-3xl bg-[#111114] ring-1 ring-white/[0.06] overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.35)]"
              style={{ animationDelay: "0ms" }}
            >
              {/* Full-bleed Photo Banner */}
              <div
                className="relative h-40 sm:h-48 w-full overflow-hidden flex items-center justify-center"
                style={
                  carAvatarUrls[activeCar.id]
                    ? undefined
                    : {
                        background: `radial-gradient(360px 160px at 50% 42%, ${
                          activeCar.accent_color || "#38bdf8"
                        }2b, #0c0c0f 78%)`,
                      }
                }
              >
                {carAvatarUrls[activeCar.id] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={carAvatarUrls[activeCar.id]}
                    alt={activeCar.nickname}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Car
                    className="h-14 w-14 opacity-80 -mt-5"
                    style={{ color: activeCar.accent_color || "#38bdf8" }}
                  />
                )}

                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/35 to-black/15" />

                {/* Floating Photo / Edit Car button in top-right */}
                <button
                  type="button"
                  onClick={() => setSettingsModal({ open: true, tab: "car" })}
                  className="absolute top-3 right-3 h-8 px-3 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md ring-1 ring-white/15 text-[11px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.97]"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </button>

                {/* Overlaid Identity */}
                <div className="absolute bottom-3 left-4 right-4 sm:left-5 sm:right-5 flex items-end justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white drop-shadow-sm">
                        {activeCar.nickname}
                      </h1>
                      <span className="inline-flex items-center rounded-md overflow-hidden ring-1 ring-white/20 font-mono text-[10px] font-bold shadow-sm">
                        <span className="bg-blue-700 text-white px-1.5 py-0.5 text-[9px]">
                          RO
                        </span>
                        <span className="bg-zinc-950/90 text-zinc-100 px-2 py-0.5 tracking-wider">
                          {activeCar.license_plate || "SET-PLATE"}
                        </span>
                      </span>
                    </div>
                    {activeCar.make && activeCar.make !== "Configure Make" && (
                      <p className="text-xs text-zinc-300/90">
                        {activeCar.make} {activeCar.model}
                        {activeCar.year ? ` · ${activeCar.year}` : ""}
                      </p>
                    )}
                  </div>

                  {/* Quick Odometer Pill right on desktop hero / bottom row on mobile */}
                  {editingKm ? (
                    <div className="inline-flex items-center gap-1 bg-zinc-950/95 ring-1 ring-white/20 rounded-full px-2 py-1">
                      <input
                        type="number"
                        value={kmInput}
                        onChange={(e) => setKmInput(e.target.value)}
                        className="w-24 bg-transparent px-2 text-base sm:text-xs tabular-nums focus:outline-none text-white"
                        placeholder="km"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={saveQuickKm}
                        className="px-2.5 py-0.5 rounded-full bg-sky-400 text-zinc-950 text-[11px] font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingKm(false)}
                        className="p-0.5 text-zinc-400 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setKmInput(String(activeCar.current_km || 0));
                        setEditingKm(true);
                      }}
                      className="shrink-0 h-8 px-3 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md ring-1 ring-white/15 text-xs font-semibold tabular-nums text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.97]"
                    >
                      <Gauge className="h-3.5 w-3.5 text-sky-400" />
                      <span>{formatKm(activeCar.current_km)}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Compact Spec Strip */}
              <div className="px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-zinc-400 border-t border-white/[0.05]">
                {activeCar.vin ? (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(activeCar.vin);
                      setCopiedVin(true);
                      setTimeout(() => setCopiedVin(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-300 hover:text-sky-300 cursor-pointer transition"
                    title="Copy VIN"
                  >
                    <span>{activeCar.vin}</span>
                    {copiedVin ? (
                      <Check className="h-3 w-3 text-emerald-400 shrink-0" />
                    ) : (
                      <Copy className="h-3 w-3 text-zinc-500 shrink-0" />
                    )}
                  </button>
                ) : (
                  <span className="text-amber-300/90">VIN not set</span>
                )}
                <span className="capitalize inline-flex items-center gap-1">
                  <Fuel className="h-3 w-3 text-zinc-500" />
                  {activeCar.fuel_type}
                </span>
                {activeCar.oil_spec && (
                  <span className="tabular-nums">Oil {activeCar.oil_spec}</span>
                )}
                {activeCar.tire_size && (
                  <span className="tabular-nums">{activeCar.tire_size}</span>
                )}
              </div>
            </section>

            {/* Legal Documents: Crisp 2x2 grid on phone, 4-col on desktop */}
            <section
              aria-label="Legal Documents & Expirations"
              className="anim-car-swap space-y-3"
              style={{ animationDelay: "55ms" }}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                  Legal Documents
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setScannerState({
                      open: true,
                      mode: "manual_compliance",
                    })
                  }
                  className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Kit / Tax</span>
                </button>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {CORE_COMPLIANCE_TYPES.map((typeKey) => {
                  const meta = COMPLIANCE_META[typeKey];
                  const activeItem = activeComplianceByCar.get(typeKey) ?? null;
                  const days = activeItem
                    ? daysUntil(activeItem.expires_at)
                    : null;
                  const tone = expiryTone(days);

                  return (
                    <div
                      key={typeKey}
                      className={`rounded-2xl bg-[#111114] ring-1 ${
                        days !== null && days <= 0
                          ? "ring-red-400/35"
                          : days !== null && days <= 30
                          ? "ring-amber-400/30"
                          : "ring-white/[0.06]"
                      } p-4 flex flex-col justify-between gap-3 transition hover:bg-[#16161b]`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-sm font-semibold text-zinc-100">
                            {meta.shortLabel}
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 sm:px-2 py-0.5 rounded-full border whitespace-nowrap ${tone.pillClass}`}
                          >
                            {days === null
                              ? "Missing"
                              : days < 0
                              ? `${Math.abs(days)}d late`
                              : days === 0
                              ? "Today"
                              : `${days}d`}
                          </span>
                        </div>

                        {activeItem ? (
                          <div className="space-y-0.5 text-[11px] sm:text-xs">
                            <p className="text-zinc-200 font-medium truncate">
                              {formatProviderShort(activeItem.provider) || activeItem.title}
                            </p>
                            <p className="text-zinc-400 tabular-nums">
                              {formatDateRo(activeItem.expires_at)}
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-zinc-500 leading-snug">
                            Scan to track expiry
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.06] text-[11px]">
                        <span className="text-zinc-400 tabular-nums truncate">
                          {activeItem && activeItem.cost_amount > 0
                            ? formatMoney(
                                activeItem.cost_amount,
                                activeItem.currency
                              )
                            : ""}
                        </span>

                        <button
                          type="button"
                          onClick={() =>
                            setScannerState({
                              open: true,
                              mode: "scan",
                              presetCompliance: typeKey,
                            })
                          }
                          className="text-sky-400 hover:text-sky-300 font-medium shrink-0 cursor-pointer"
                        >
                          {activeItem ? "Renew" : "+ Scan"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {extraComplianceItems.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {extraComplianceItems.map((extra) => {
                    const d = daysUntil(extra.expires_at);
                    const t = expiryTone(d);
                    const m =
                      COMPLIANCE_META[extra.item_type as ComplianceType] ??
                      COMPLIANCE_META.other;
                    return (
                      <div
                        key={extra.id}
                        className="inline-flex items-center gap-2 rounded-xl bg-zinc-900/90 border border-zinc-800 px-3 py-1.5 text-xs"
                      >
                        <span className="font-medium">{m.shortLabel}</span>
                        <span className="font-mono text-zinc-400">
                          {formatDateRo(extra.expires_at)}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${t.pillClass}`}
                        >
                          {t.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}

        {/* Compact 2x2 / 4-col Spend & Maintenance KPI Strip */}
        <section
          className="anim-car-swap grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
          style={{ animationDelay: "105ms" }}
        >
          <div className="rounded-2xl bg-[#111114] ring-1 ring-white/[0.06] p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
              <span>Total Spend</span>
              <Wallet className="h-3.5 w-3.5 text-sky-400" />
            </div>
            <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-zinc-100">
              {formatMoney(stats.totalRon, "RON")}
            </p>
            {stats.extraEur > 0 && (
              <p className="text-[11px] font-mono text-zinc-400 mt-0.5">
                + {formatMoney(stats.extraEur, "EUR")}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-[#111114] ring-1 ring-white/[0.06] p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
              <span>Service &amp; Parts</span>
              <Wrench className="h-3.5 w-3.5 text-emerald-400" />
            </div>
            <p className="text-base sm:text-lg font-bold tabular-nums tracking-tight text-zinc-100">
              {formatMoney(stats.serviceRon, "RON")}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
              {stats.serviceCount} {stats.serviceCount === 1 ? "entry" : "entries"}
            </p>
          </div>

          <div className="rounded-2xl bg-[#111114] ring-1 ring-white/[0.06] p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
              <span>RCA, ITP &amp; Tax</span>
              <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
            </div>
            <p className="text-base sm:text-lg font-bold tabular-nums tracking-tight text-zinc-100">
              {stats.complianceRon > 0
                ? formatMoney(stats.complianceRon, "RON")
                : stats.complianceEur > 0
                ? formatMoney(stats.complianceEur, "EUR")
                : formatMoney(0, "RON")}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5 tabular-nums">
              {stats.complianceRon > 0 && stats.complianceEur > 0
                ? `+ ${formatMoney(stats.complianceEur, "EUR")}`
                : `${stats.complianceCount} active ${
                    stats.complianceCount === 1 ? "doc" : "docs"
                  }`}
            </p>
          </div>

          <div className="rounded-2xl bg-[#111114] ring-1 ring-white/[0.06] p-4">
            <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1.5">
              <span>Next Revision</span>
              <Calendar className="h-3.5 w-3.5 text-violet-400" />
            </div>
            {stats.nextDueKm || stats.nextDueDate ? (
              <div>
                <p className="text-sm sm:text-base font-bold tabular-nums tracking-tight text-zinc-100">
                  {stats.nextDueKm ? formatKm(stats.nextDueKm) : "—"}
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5 truncate tabular-nums">
                  {selectedView === "fleet" && stats.nextDueCarNickname
                    ? `${stats.nextDueCarNickname}${
                        stats.nextDueDate ? ` · ${formatDateRo(stats.nextDueDate)}` : ""
                      }`
                    : stats.nextDueKm && activeCar?.current_km
                    ? `${new Intl.NumberFormat("ro-RO").format(
                        stats.nextDueKm - activeCar.current_km
                      )} km left`
                    : stats.nextDueDate
                    ? formatDateRo(stats.nextDueDate)
                    : ""}
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500 leading-snug">
                Scan invoice to track
              </p>
            )}
          </div>
        </section>

        {/* Chronological Service & Document History — calm editorial divided list */}
        <section
          ref={historyRef}
          className="anim-car-swap rounded-3xl bg-[#111114] ring-1 ring-white/[0.06] p-4 sm:p-6 space-y-4 scroll-mt-20"
          style={{ animationDelay: "150ms" }}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-zinc-100 truncate">
                {selectedView === "fleet"
                  ? "All 3 Cars History"
                  : `${activeCar?.nickname} History`}
              </h2>
              <p className="hidden sm:block text-xs text-zinc-400">
                Invoices, parts, mileage &amp; renewed documents
              </p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  setScannerState({ open: true, mode: "manual_service" })
                }
                className="h-8 px-2.5 sm:px-3 rounded-full bg-zinc-800 hover:bg-zinc-700 text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log</span>
              </button>
              <button
                type="button"
                onClick={() => setScannerState({ open: true, mode: "scan" })}
                className="h-8 px-2.5 sm:px-3 rounded-full bg-sky-500/15 hover:bg-sky-500/25 ring-1 ring-sky-400/30 text-sky-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Scan</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
            <div className="inline-flex p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs overflow-x-auto no-scrollbar">
              {(
                [
                  ["all", "All"],
                  ["service", "Service"],
                  ["compliance", "ITP / RCA"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHistoryFilter(key)}
                  className={`px-3.5 py-1.5 rounded-lg font-medium whitespace-nowrap cursor-pointer transition flex-1 sm:flex-initial ${
                    historyFilter === key
                      ? "bg-zinc-800 text-white shadow-sm"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative sm:w-72">
              <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search oil, brakes, insurer…"
                className="w-full h-9 rounded-xl bg-zinc-950 border border-zinc-800 pl-8 pr-3 text-base sm:text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {timeline.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 py-10 px-4 text-center space-y-2">
              <FileCheck2 className="h-7 w-7 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">
                No entries yet
              </p>
              <p className="text-xs text-zinc-500 max-w-sm mx-auto">
                Tap <strong>Scan</strong> to upload a receipt, ITP certificate,
                or RCA policy — Gemini extracts all fields into your timeline.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06] -mx-4 sm:-mx-6">
              {timeline.map((entry) => {
                if (entry.kind === "service") {
                  const s = entry.record;
                  const cat =
                    SERVICE_CATEGORY_META[s.service_type as ServiceCategory] ??
                    SERVICE_CATEGORY_META.other;
                  const items = Array.isArray(s.line_items)
                    ? (s.line_items as unknown as ServiceLineItem[])
                    : [];
                  const entryKey = `srv-${s.id}`;
                  const expanded = expandedKeys.includes(entryKey);
                  const hasDetails =
                    items.length > 0 || Boolean(s.extracted_text);

                  return (
                    <div
                      key={entryKey}
                      className="px-4 sm:px-6 py-4 space-y-2.5 transition hover:bg-white/[0.02]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {selectedView === "fleet" && (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200">
                                {entry.car.nickname}
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${cat.badgeClass}`}
                            >
                              {cat.label}
                            </span>
                          </div>
                          <p className="text-sm font-semibold text-zinc-100 leading-snug">
                            {s.title}
                          </p>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-zinc-400">
                            <span className="tabular-nums">
                              {formatDateRo(s.service_date)}
                            </span>
                            {s.odometer_km > 0 && (
                              <span className="tabular-nums text-zinc-300">
                                {formatKm(s.odometer_km)}
                              </span>
                            )}
                            {s.workshop_name && (
                              <span className="truncate">{s.workshop_name}</span>
                            )}
                          </div>
                        </div>

                        <div className="text-right shrink-0 space-y-1.5">
                          <p className="text-sm font-bold font-mono tabular-nums text-zinc-100">
                            {formatMoney(s.total_cost, s.currency)}
                          </p>
                          <div className="flex items-center justify-end gap-1">
                            {hasDetails && (
                              <button
                                type="button"
                                onClick={() => toggleExpanded(entryKey)}
                                className="h-7 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileText className="h-3 w-3 text-sky-400" />
                                <span>{items.length || "Text"}</span>
                                {expanded ? (
                                  <ChevronUp className="h-3 w-3" />
                                ) : (
                                  <ChevronDown className="h-3 w-3" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteRecord("service", s.id)}
                              className="h-7 w-7 rounded-lg hover:bg-zinc-900 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer"
                              title="Delete record"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>

                      {s.notes && (
                        <p className="text-xs text-zinc-400 leading-relaxed pl-3 border-l-2 border-zinc-800">
                          {s.notes}
                        </p>
                      )}

                      {expanded && (
                        <div className="space-y-2.5">
                          {items.length > 0 && (
                            <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 divide-y divide-zinc-800/60">
                              {items.map((it, idx) => (
                                <div
                                  key={idx}
                                  className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                                >
                                  <div className="min-w-0">
                                    <p className="text-zinc-200 truncate">
                                      {it.name}
                                    </p>
                                    <p className="text-[10px] text-zinc-500 capitalize font-mono">
                                      {it.category || "part"}
                                      {it.part_code ? ` · ${it.part_code}` : ""}
                                    </p>
                                  </div>
                                  <span className="font-mono text-zinc-200 tabular-nums shrink-0">
                                    {formatMoney(it.total ?? 0, s.currency)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}

                          {s.extracted_text && (
                            <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 overflow-x-auto">
                              {s.extracted_text}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }

                const c = entry.record;
                const meta =
                  COMPLIANCE_META[c.item_type as ComplianceType] ??
                  COMPLIANCE_META.other;
                const d = daysUntil(c.expires_at);
                const tone = expiryTone(d);
                const entryKey = `comp-${c.id}`;
                const expanded = expandedKeys.includes(entryKey);

                return (
                  <div
                    key={entryKey}
                    className="px-4 sm:px-6 py-4 space-y-2.5 transition hover:bg-white/[0.02]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectedView === "fleet" && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200">
                              {entry.car.nickname}
                            </span>
                          )}
                          <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200">
                            {meta.shortLabel}
                          </span>
                          {c.is_active ? (
                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${tone.pillClass}`}
                            >
                              {tone.label}
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-500 border border-zinc-800">
                              Archived
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-zinc-100 leading-snug">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Exp:{" "}
                          <strong className="font-mono text-zinc-300">
                            {formatDateRo(c.expires_at)}
                          </strong>
                          {c.provider ? ` · ${c.provider}` : ""}
                        </p>
                      </div>

                      <div className="text-right shrink-0 space-y-1.5">
                        {c.cost_amount > 0 && (
                          <p className="text-sm font-bold font-mono tabular-nums text-zinc-100">
                            {formatMoney(c.cost_amount, c.currency)}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-1">
                          {c.extracted_text && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(entryKey)}
                              className="h-7 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[11px] text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="h-3 w-3" />
                              <span>Text</span>
                              {expanded ? (
                                <ChevronUp className="h-3 w-3" />
                              ) : (
                                <ChevronDown className="h-3 w-3" />
                              )}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => deleteRecord("compliance", c.id)}
                            className="h-7 w-7 rounded-lg hover:bg-zinc-900 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer"
                            title="Delete record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {expanded && c.extracted_text && (
                      <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3 overflow-x-auto">
                        {c.extracted_text}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
        </div>
      </main>

      {/* Authentic iOS 18 Floating Frosted-Glass Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-2 inset-x-0 z-40 px-3 safe-pb pointer-events-none"
      >
        <div className="pointer-events-auto mx-auto max-w-md rounded-full bg-zinc-900/75 backdrop-blur-2xl ring-1 ring-white/[0.12] shadow-[0_12px_40px_rgba(0,0,0,0.65)] grid grid-cols-5 items-center h-15 px-1.5">
          <button
            type="button"
            onClick={() => {
              setSelectedView(initialDefaultCarId);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-[10px] font-medium cursor-pointer transition active:scale-95 ${
              selectedView !== "fleet"
                ? "text-sky-400 bg-white/[0.06]"
                : "text-zinc-400"
            }`}
          >
            <Car className="h-5 w-5" />
            <span>Garage</span>
          </button>

          <button
            type="button"
            onClick={scrollToHistory}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-[10px] font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer transition active:scale-95"
          >
            <Clock className="h-5 w-5" />
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={() => setScannerState({ open: true, mode: "scan" })}
            aria-label="Scan Receipt or Document"
            className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-full text-[10px] font-semibold text-sky-300 cursor-pointer transition active:scale-95"
          >
            <span className="h-7 w-7 rounded-full bg-sky-400 text-zinc-950 flex items-center justify-center shadow-sm">
              <Camera className="h-4 w-4" />
            </span>
            <span>Scan</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedView("fleet");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-[10px] font-medium cursor-pointer transition active:scale-95 ${
              selectedView === "fleet"
                ? "text-sky-400 bg-white/[0.06]"
                : "text-zinc-400"
            }`}
          >
            <LayoutGrid className="h-5 w-5" />
            <span>Fleet</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsModal({ open: true, tab: "car" })}
            className="flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-full text-[10px] font-medium text-zinc-400 hover:text-zinc-200 cursor-pointer transition active:scale-95"
          >
            <Settings className="h-5 w-5" />
            <span>Settings</span>
          </button>
        </div>
      </nav>

      {/* Mobile Account Drawer */}
      <AnimatedSheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        mobileOnly
      >
        {(closeMenu) => (
          <div className="p-5 space-y-4">
            <div className="flex justify-center -mt-2 mb-1">
              <div className="h-1 w-10 rounded-full bg-zinc-700" />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo className="h-10 w-10 shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-zinc-100 truncate">
                    {currentMember.display_name}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">{userEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close"
                className="h-8 w-8 rounded-lg hover:bg-zinc-800 flex items-center justify-center text-zinc-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  pushState.clearFeedback();
                  pushState.setSheetOpen(true);
                }}
                className="w-full h-11 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium text-zinc-200 flex items-center gap-3 cursor-pointer transition"
              >
                <Sparkles className="h-4 w-4 text-sky-400" />
                <span>Alerts &amp; App Install</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  setSettingsModal({ open: true, tab: "family" });
                }}
                className="w-full h-11 px-4 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-sm font-medium text-zinc-200 flex items-center gap-3 cursor-pointer transition"
              >
                <Users className="h-4 w-4 text-sky-400" />
                <span>Users &amp; Email Digests</span>
              </button>

              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  className="w-full h-11 px-4 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-sm font-medium text-red-300 flex items-center gap-3 cursor-pointer transition"
                >
                  <LogOut className="h-4 w-4" />
                  <span>Sign Out</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </AnimatedSheet>

      {/* Alerts & App Install Sheet */}
      <AlertsCenterModal state={pushState} />

      {scannerState.open && activeCar && (
        <ScannerModal
          cars={cars}
          initialCarId={activeCar.id}
          initialMode={scannerState.mode}
          presetComplianceType={scannerState.presetCompliance}
          onClose={() => setScannerState({ open: false, mode: "scan" })}
          onSaved={() => router.refresh()}
        />
      )}

      {settingsModal.open && activeCar && (
        <CarSettingsModal
          initialTab={settingsModal.tab}
          car={activeCar}
          carAvatarUrl={carAvatarUrls[activeCar.id] ?? null}
          cars={cars}
          familyMembers={familyMembers}
          onClose={() => setSettingsModal({ open: false, tab: "car" })}
          onSaved={() => router.refresh()}
        />
      )}
    </div>
  );
}

export function UnauthorizedHouseholdScreen({ email }: { email: string }) {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-2xl bg-zinc-900 border border-zinc-800 p-6 space-y-4 text-center">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
          <ShieldAlert className="h-6 w-6 text-amber-400" />
        </div>
        <h1 className="text-base font-semibold">
          Email Not Linked to Miracol AutoLog AI Yet
        </h1>
        <p className="text-xs text-zinc-400 leading-relaxed">
          You signed in as <strong className="text-zinc-200">{email}</strong>,
          which isn&apos;t one of the 3 authorized accounts (Rareș, Claudiu,
          Mirela). Ask Rareș to check{" "}
          <strong className="text-zinc-200">Users &amp; Alerts</strong>.
        </p>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
          >
            Sign Out
          </button>
        </form>
      </div>
    </div>
  );
}
