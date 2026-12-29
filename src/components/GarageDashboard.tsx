"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  FileCheck2,
  FileText,
  Fuel,
  Gauge,
  LayoutGrid,
  LogOut,
  MoreHorizontal,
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

type ActiveTab = "garage" | "history" | "fleet";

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

  const initialDefaultCarId =
    currentMember.default_car_id &&
    cars.some((c) => c.id === currentMember.default_car_id)
      ? currentMember.default_car_id
      : cars[0]?.id ?? 0;

  const [activeTab, setActiveTab] = useState<ActiveTab>("garage");
  const [selectedCarId, setSelectedCarId] = useState<number>(initialDefaultCarId);
  const [historyScope, setHistoryScope] = useState<"car" | "fleet">("car");
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "service" | "compliance"
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedKeys, setExpandedKeys] = useState<string[]>([]);
  const [copiedVin, setCopiedVin] = useState(false);
  const [editingKm, setEditingKm] = useState(false);
  const [kmInput, setKmInput] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [scannerState, setScannerState] = useState<{
    open: boolean;
    mode: "scan" | "manual_compliance" | "manual_service";
    presetCompliance?: ComplianceType;
  }>({ open: false, mode: "scan" });

  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    tab: "car" | "family";
  }>({ open: false, tab: "car" });

  const activeCar = useMemo(
    () => cars.find((c) => c.id === selectedCarId) ?? cars[0],
    [cars, selectedCarId]
  );

  function openCar(carId: number) {
    setSelectedCarId(carId);
    setActiveTab("garage");
    setEditingKm(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function switchTab(tab: ActiveTab) {
    setActiveTab(tab);
    setEditingKm(false);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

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

  const activeComplianceByCar = useMemo(() => {
    const map = new Map<string, ComplianceItemRow>();
    for (const item of complianceItems) {
      if (!item.is_active) continue;
      if (activeCar && item.car_id === activeCar.id && !map.has(item.item_type)) {
        map.set(item.item_type, item);
      }
    }
    return map;
  }, [complianceItems, activeCar]);

  const extraComplianceItems = useMemo(
    () =>
      Array.from(activeComplianceByCar.values()).filter(
        (i) => !CORE_COMPLIANCE_TYPES.includes(i.item_type as ComplianceType)
      ),
    [activeComplianceByCar]
  );

  function computeStats(scope: "car" | "fleet") {
    const scopedIds =
      scope === "fleet"
        ? new Set(cars.map((c) => c.id))
        : new Set([activeCar?.id]);

    let serviceRon = 0;
    let complianceRon = 0;
    let complianceEur = 0;
    let extraEur = 0;
    let serviceCount = 0;
    let complianceCount = 0;

    for (const s of serviceRecords) {
      if (!scopedIds.has(s.car_id)) continue;
      serviceCount++;
      if (s.currency === "EUR") extraEur += Number(s.total_cost || 0);
      else serviceRon += Number(s.total_cost || 0);
    }

    for (const c of complianceItems) {
      if (!scopedIds.has(c.car_id)) continue;
      if (c.is_active) complianceCount++;
      if (c.currency === "EUR") {
        extraEur += Number(c.cost_amount || 0);
        complianceEur += Number(c.cost_amount || 0);
      } else {
        complianceRon += Number(c.cost_amount || 0);
      }
    }

    let nextDueKm: number | null = null;
    let nextDueDate: string | null = null;
    let nextDueCarNickname: string | null = null;

    if (scope === "fleet") {
      const perCarLatest: ServiceRecordRow[] = [];
      for (const car of cars) {
        const latest = serviceRecords
          .filter(
            (s) => s.car_id === car.id && (s.next_due_km || s.next_due_date)
          )
          .sort((a, b) => {
            const dCmp = (b.service_date || "").localeCompare(
              a.service_date || ""
            );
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
      const latest = serviceRecords
        .filter(
          (s) =>
            s.car_id === activeCar.id && (s.next_due_km || s.next_due_date)
        )
        .sort((a, b) => {
          const dCmp = (b.service_date || "").localeCompare(
            a.service_date || ""
          );
          if (dCmp !== 0) return dCmp;
          if ((b.odometer_km || 0) !== (a.odometer_km || 0)) {
            return (b.odometer_km || 0) - (a.odometer_km || 0);
          }
          return b.id - a.id;
        })[0];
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
  }

  const carStats = useMemo(
    () => computeStats("car"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serviceRecords, complianceItems, activeCar, cars]
  );

  const fleetStats = useMemo(
    () => computeStats("fleet"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [serviceRecords, complianceItems, activeCar, cars]
  );

  const fleetSummary = useMemo(() => {
    const perCar = cars.map((car) => {
      const carComps = complianceItems.filter(
        (i) => i.car_id === car.id && i.is_active
      );
      const carServices = serviceRecords.filter((s) => s.car_id === car.id);

      let spentRon = 0;
      let spentEur = 0;
      for (const s of carServices) {
        if (s.currency === "EUR") spentEur += Number(s.total_cost || 0);
        else spentRon += Number(s.total_cost || 0);
      }
      for (const c of complianceItems) {
        if (c.car_id !== car.id) continue;
        if (c.currency === "EUR") spentEur += Number(c.cost_amount || 0);
        else spentRon += Number(c.cost_amount || 0);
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
        spentEur,
        docs,
        trackedCount: docs.filter((d) => d.item !== null).length,
        health,
      };
    });

    const totalSpentRon = perCar.reduce((sum, p) => sum + p.spentRon, 0);
    const trackedDocsCount = perCar.reduce((sum, p) => sum + p.trackedCount, 0);
    const totalPossibleDocs = cars.length * CORE_COMPLIANCE_TYPES.length;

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
      totalPossibleDocs,
      upcomingDocs,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cars, complianceItems, serviceRecords, familyMembers, carAvatarUrls]);

  const urgentFleetAlerts = useMemo(() => {
    const carMap = new Map(cars.map((c) => [c.id, c]));
    const alerts: {
      id: string;
      car: CarRow;
      title: string;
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
        title: meta.shortLabel,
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

  const buildTimeline = (scope: "car" | "fleet", filter: "all" | "service" | "compliance", query: string) => {
    const carMap = new Map(cars.map((c) => [c.id, c]));
    const scopedIds =
      scope === "fleet"
        ? new Set(cars.map((c) => c.id))
        : new Set([activeCar?.id]);
    const q = query.trim().toLowerCase();

    type Entry =
      | { kind: "service"; sortDate: string; car: CarRow; record: ServiceRecordRow }
      | { kind: "compliance"; sortDate: string; car: CarRow; record: ComplianceItemRow };

    const list: Entry[] = [];

    if (filter !== "compliance") {
      for (const s of serviceRecords) {
        if (!scopedIds.has(s.car_id)) continue;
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

    if (filter !== "service") {
      for (const c of complianceItems) {
        if (!scopedIds.has(c.car_id)) continue;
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
  };

  const recentCarEntries = useMemo(
    () => buildTimeline("car", "all", "").slice(0, 3),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cars, serviceRecords, complianceItems, activeCar]
  );

  const historyTimeline = useMemo(
    () => buildTimeline(historyScope, historyFilter, searchQuery),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cars, serviceRecords, complianceItems, activeCar, historyScope, historyFilter, searchQuery]
  );

  const memberInitial = (currentMember.display_name || "U")
    .trim()
    .charAt(0)
    .toUpperCase();

  function renderTimelineRow(
    entry: ReturnType<typeof buildTimeline>[number],
    showCarTag: boolean
  ) {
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
      const hasDetails = items.length > 0 || Boolean(s.extracted_text);

      return (
        <div
          key={entryKey}
          className="px-4 sm:px-5 py-3.5 space-y-2.5 transition hover:bg-white/[0.02]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="h-9 w-9 rounded-2xl bg-sky-500/12 ring-1 ring-sky-400/20 flex items-center justify-center shrink-0 mt-0.5">
                <Wrench className="h-4 w-4 text-sky-400" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {showCarTag && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-white/[0.06] text-zinc-200">
                      {entry.car.nickname}
                    </span>
                  )}
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${cat.badgeClass}`}
                  >
                    {cat.label}
                  </span>
                </div>
                <p className="text-[13.5px] font-semibold text-white leading-snug">
                  {s.title}
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-zinc-400 tabular-nums">
                  <span>{formatDateRo(s.service_date)}</span>
                  {s.odometer_km > 0 && (
                    <span className="text-zinc-300">
                      {formatKm(s.odometer_km)}
                    </span>
                  )}
                  {s.workshop_name && (
                    <span className="truncate">{s.workshop_name}</span>
                  )}
                </div>
              </div>
            </div>

            <div className="text-right shrink-0 space-y-1.5">
              <p className="text-[13.5px] font-semibold tabular-nums text-white whitespace-nowrap">
                {formatMoney(s.total_cost, s.currency)}
              </p>
              <div className="flex items-center justify-end gap-1">
                {hasDetails && (
                  <button
                    type="button"
                    onClick={() => toggleExpanded(entryKey)}
                    aria-expanded={expanded}
                    className="h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-zinc-300 inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <FileText className="h-3 w-3 text-sky-400" />
                    <span className="tabular-nums">{items.length || "Text"}</span>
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
                  aria-label="Delete service record"
                  className="h-7 w-7 rounded-full hover:bg-red-500/15 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {s.notes && (
            <p className="text-xs text-zinc-400 leading-relaxed pl-12">
              {s.notes}
            </p>
          )}

          {expanded && (
            <div className="pl-0 sm:pl-12 space-y-2.5">
              {items.length > 0 && (
                <div className="rounded-2xl bg-[#171a21] ring-1 ring-white/[0.06] divide-y divide-white/[0.05] overflow-hidden">
                  {items.map((it, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="text-zinc-100 truncate">{it.name}</p>
                        <p className="text-[10.5px] text-zinc-500 capitalize font-mono">
                          {it.category || "part"}
                          {it.part_code ? ` · ${it.part_code}` : ""}
                        </p>
                      </div>
                      <span className="tabular-nums text-zinc-200 shrink-0 font-medium">
                        {formatMoney(it.total ?? 0, s.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {s.extracted_text && (
                <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-[#171a21] ring-1 ring-white/[0.06] rounded-2xl p-3.5 overflow-x-auto leading-relaxed">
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
      COMPLIANCE_META[c.item_type as ComplianceType] ?? COMPLIANCE_META.other;
    const d = daysUntil(c.expires_at);
    const tone = expiryTone(d);
    const entryKey = `comp-${c.id}`;
    const expanded = expandedKeys.includes(entryKey);

    return (
      <div
        key={entryKey}
        className="px-4 sm:px-5 py-3.5 space-y-2.5 transition hover:bg-white/[0.02]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="h-9 w-9 rounded-2xl bg-emerald-500/12 ring-1 ring-emerald-400/20 flex items-center justify-center shrink-0 mt-0.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {showCarTag && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-white/[0.06] text-zinc-200">
                    {entry.car.nickname}
                  </span>
                )}
                <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full bg-white/[0.06] text-zinc-200">
                  {meta.shortLabel}
                </span>
                {c.is_active ? (
                  <span
                    className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${tone.pillClass}`}
                  >
                    {tone.label}
                  </span>
                ) : (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-500 ring-1 ring-white/[0.06]">
                    Archived
                  </span>
                )}
              </div>
              <p className="text-[13.5px] font-semibold text-white leading-snug">
                {c.title}
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11.5px] text-zinc-400 tabular-nums">
                <span>Exp {formatDateRo(c.expires_at)}</span>
                {c.provider && (
                  <span className="truncate">
                    {formatProviderShort(c.provider)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="text-right shrink-0 space-y-1.5">
            {c.cost_amount > 0 && (
              <p className="text-[13.5px] font-semibold tabular-nums text-white whitespace-nowrap">
                {formatMoney(c.cost_amount, c.currency)}
              </p>
            )}
            <div className="flex items-center justify-end gap-1">
              {c.extracted_text && (
                <button
                  type="button"
                  onClick={() => toggleExpanded(entryKey)}
                  aria-expanded={expanded}
                  className="h-7 px-2 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-[11px] text-sky-300 inline-flex items-center gap-1 cursor-pointer transition"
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
                aria-label="Delete compliance record"
                className="h-7 w-7 rounded-full hover:bg-red-500/15 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {expanded && c.extracted_text && (
          <div className="pl-0 sm:pl-12">
            <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-[#171a21] ring-1 ring-white/[0.06] rounded-2xl p-3.5 overflow-x-auto leading-relaxed">
              {c.extracted_text}
            </pre>
          </div>
        )}
      </div>
    );
  }

  function renderKpiStrip(st: ReturnType<typeof computeStats>, isFleet: boolean) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="app-surface rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-zinc-400">
            <span>Total Spend</span>
            <Wallet className="h-4 w-4 text-sky-400" />
          </div>
          <p className="text-[19px] font-bold tracking-tight tabular-nums text-white leading-none pt-0.5">
            {formatMoney(st.totalRon, "RON")}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {st.extraEur > 0
              ? `+ ${formatMoney(st.extraEur, "EUR")}`
              : `${st.serviceCount + st.complianceCount} items`}
          </p>
        </div>

        <div className="app-surface rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-zinc-400">
            <span>Service</span>
            <Wrench className="h-4 w-4 text-emerald-400" />
          </div>
          <p className="text-[19px] font-bold tracking-tight tabular-nums text-white leading-none pt-0.5">
            {formatMoney(st.serviceRon, "RON")}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {st.serviceCount} {st.serviceCount === 1 ? "visit" : "visits"}
          </p>
        </div>

        <div className="app-surface rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-zinc-400">
            <span>Legal &amp; Tax</span>
            <ShieldCheck className="h-4 w-4 text-amber-400" />
          </div>
          <p className="text-[19px] font-bold tracking-tight tabular-nums text-white leading-none pt-0.5">
            {st.complianceRon > 0
              ? formatMoney(st.complianceRon, "RON")
              : st.complianceEur > 0
              ? formatMoney(st.complianceEur, "EUR")
              : formatMoney(0, "RON")}
          </p>
          <p className="text-[11px] text-zinc-500 tabular-nums">
            {st.complianceRon > 0 && st.complianceEur > 0
              ? `+ ${formatMoney(st.complianceEur, "EUR")}`
              : `${st.complianceCount} active ${
                  st.complianceCount === 1 ? "doc" : "docs"
                }`}
          </p>
        </div>

        <div className="app-surface rounded-2xl p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[11.5px] font-medium text-zinc-400">
            <span>Next Revision</span>
            <Calendar className="h-4 w-4 text-violet-400" />
          </div>
          {st.nextDueKm || st.nextDueDate ? (
            <>
              <p className="text-[19px] font-bold tracking-tight tabular-nums text-white leading-none pt-0.5">
                {st.nextDueKm ? formatKm(st.nextDueKm) : formatDateRo(st.nextDueDate)}
              </p>
              <p className="text-[11px] text-zinc-500 tabular-nums truncate">
                {isFleet && st.nextDueCarNickname
                  ? `${st.nextDueCarNickname} · ${formatDateRo(st.nextDueDate)}`
                  : st.nextDueKm && activeCar?.current_km
                  ? `${new Intl.NumberFormat("ro-RO").format(
                      st.nextDueKm - activeCar.current_km
                    )} km left`
                  : formatDateRo(st.nextDueDate)}
              </p>
            </>
          ) : (
            <>
              <p className="text-[15px] font-semibold text-zinc-400 leading-none pt-1">
                Not set
              </p>
              <p className="text-[11px] text-zinc-500">Scan invoice to track</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const pageTitle =
    activeTab === "garage"
      ? activeCar?.nickname || "Garage"
      : activeTab === "history"
      ? "History"
      : "Fleet";

  return (
    <div className="min-h-screen bg-[#060709] text-zinc-100 flex">
      {/* Subtle Ambient Cockpit Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(640px 300px at 20% -8%, rgba(56,189,248,0.08), transparent 70%), radial-gradient(520px 260px at 90% 5%, rgba(52,211,153,0.045), transparent 70%)",
        }}
      />

      {/* ─── DESKTOP & TABLET PINNED LEFT SIDEBAR ─── */}
      <aside className="hidden md:flex md:flex-col w-[248px] shrink-0 sticky top-0 h-screen border-r border-white/[0.06] bg-[#090a0d] p-4 gap-5">
        {/* Brand */}
        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <BrandLogo className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <p className="text-[14px] font-semibold tracking-tight text-white truncate">
              Miracol AutoLog
            </p>
            <p className="text-[11px] text-zinc-500 truncate">
              3-Car AI Vault
            </p>
          </div>
        </div>

        {/* Primary Action CTA */}
        <button
          type="button"
          onClick={() => setScannerState({ open: true, mode: "scan" })}
          className="h-10 w-full rounded-full bg-sky-400 hover:bg-sky-300 active:scale-[0.98] text-[#060709] text-[13px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_6px_20px_rgba(56,189,248,0.22)] cursor-pointer transition"
        >
          <Sparkles className="h-4 w-4" />
          <span>Scan Document</span>
        </button>

        {/* Primary Navigation */}
        <nav aria-label="Sidebar navigation" className="space-y-1">
          {(
            [
              ["garage", "Garage", Car],
              ["history", "History", Clock],
              ["fleet", "Fleet Overview", LayoutGrid],
            ] as const
          ).map(([tabKey, label, Icon]) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => switchTab(tabKey)}
                className={`w-full h-9 px-3 rounded-xl text-[13px] font-medium flex items-center gap-2.5 cursor-pointer transition ${
                  active
                    ? "bg-white/[0.09] text-white"
                    : "text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]"
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${active ? "text-sky-400" : "text-zinc-500"}`}
                />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Quick-Jump Vehicles List */}
        <div className="space-y-1.5 pt-2 border-t border-white/[0.06] flex-1 overflow-y-auto no-scrollbar">
          <p className="px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-zinc-500">
            Vehicles
          </p>
          {cars.map((car) => {
            const isSelected = activeTab === "garage" && selectedCarId === car.id;
            const health = carHealthBadge(car.id);
            const avatarUrl = carAvatarUrls[car.id];
            return (
              <button
                key={car.id}
                type="button"
                onClick={() => openCar(car.id)}
                className={`w-full p-2 rounded-2xl flex items-center gap-2.5 cursor-pointer transition ${
                  isSelected
                    ? "bg-white/[0.09] ring-1 ring-white/[0.08]"
                    : "hover:bg-white/[0.04]"
                }`}
              >
                <div className="h-9 w-12 rounded-lg bg-[#171a21] overflow-hidden flex items-center justify-center shrink-0">
                  {avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarUrl}
                      alt={car.nickname}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Car
                      className="h-4 w-4"
                      style={{ color: car.accent_color || "#38bdf8" }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[12.5px] font-semibold text-zinc-100 truncate">
                      {car.nickname}
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        health === "expired"
                          ? "bg-red-400"
                          : health === "soon"
                          ? "bg-amber-400"
                          : "bg-emerald-400"
                      }`}
                    />
                  </div>
                  <p className="text-[10.5px] font-mono text-zinc-500 truncate">
                    {car.license_plate || "NO PLATE"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Utility & Account */}
        <div className="space-y-1.5 pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              pushState.clearFeedback();
              pushState.setSheetOpen(true);
            }}
            className="w-full h-9 px-3 rounded-xl text-[12.5px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] flex items-center justify-between cursor-pointer transition"
          >
            <span className="inline-flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-zinc-500" />
              <span>Alerts &amp; App</span>
            </span>
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                pushState.isActive
                  ? "bg-emerald-400"
                  : pushState.permission === "denied"
                  ? "bg-amber-400"
                  : "bg-sky-400"
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => setSettingsModal({ open: true, tab: "family" })}
            className="w-full h-9 px-3 rounded-xl text-[12.5px] font-medium text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04] flex items-center gap-2.5 cursor-pointer transition"
          >
            <Users className="h-4 w-4 text-zinc-500" />
            <span>Users &amp; Digests</span>
          </button>

          <div className="mt-2 p-2 rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.05] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-full bg-sky-500/18 ring-1 ring-sky-400/30 text-sky-300 text-xs font-bold flex items-center justify-center shrink-0">
                {memberInitial}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {currentMember.display_name}
                </p>
                <p className="text-[10px] text-zinc-500 truncate">{userEmail}</p>
              </div>
            </div>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="h-8 w-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-500 hover:text-red-300 cursor-pointer transition"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* ─── MAIN CONTENT AREA ─── */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean iOS Mobile Top Header */}
        <header className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3 border-b border-white/[0.06] app-glass safe-pt">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo className="h-8 w-8 shrink-0" />
            <span className="text-[17px] font-bold tracking-tight text-white truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <BrowserPushHeaderButton state={pushState} />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Account and settings menu"
              className="h-9 w-9 rounded-full bg-sky-500/18 ring-1 ring-sky-400/30 text-sky-300 text-xs font-bold flex items-center justify-center cursor-pointer active:scale-95 transition"
            >
              {memberInitial}
            </button>
          </div>
        </header>

        <main className="w-full max-w-5xl mx-auto px-4 md:px-8 pt-4 md:pt-7 pb-32 md:pb-12 space-y-5 md:space-y-6">
          {/* Dismissible Notification / Install Pill Banner */}
          <div className="anim-enter" style={{ animationDelay: "15ms" }}>
            <BrowserNotificationPopup state={pushState} />
          </div>

          {/* Calm Expiring-Soon Strip */}
          {urgentFleetAlerts.length > 0 && (
            <div
              className="anim-enter rounded-2xl bg-[#14120e] ring-1 ring-amber-400/20 border-l-2 border-l-amber-400 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              style={{ animationDelay: "30ms" }}
            >
              <div className="flex items-center gap-2 shrink-0">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="text-xs font-semibold text-amber-200">
                  {urgentFleetAlerts.length}{" "}
                  {urgentFleetAlerts.length === 1 ? "renewal" : "renewals"} soon
                </span>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar sm:flex-wrap sm:justify-end">
                {urgentFleetAlerts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => openCar(a.car.id)}
                    className="shrink-0 text-[11.5px] px-3 py-1 rounded-full bg-white/[0.05] hover:bg-white/[0.1] text-zinc-200 cursor-pointer transition tabular-nums"
                  >
                    <strong>{a.car.nickname}</strong> · {a.title}{" "}
                    <span className="text-amber-300 font-semibold ml-1">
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

          {/* ═══ TAB 1: GARAGE (Active Vehicle Focus) ═══ */}
          {activeTab === "garage" && activeCar && (
            <div key={`garage-${activeCar.id}`} className="space-y-5 md:space-y-6">
              {/* Mobile Pill Car Switcher (Desktop uses Left Sidebar) */}
              <div className="md:hidden -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
                {cars.map((car) => {
                  const selected = car.id === activeCar.id;
                  const health = carHealthBadge(car.id);
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => openCar(car.id)}
                      className={`shrink-0 h-10 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition active:scale-[0.97] ${
                        selected
                          ? "bg-white text-[#060709] shadow-sm"
                          : "bg-[#101216] text-zinc-300 ring-1 ring-white/[0.08]"
                      }`}
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          health === "expired"
                            ? "bg-red-400"
                            : health === "soon"
                            ? "bg-amber-400"
                            : "bg-emerald-400"
                        }`}
                      />
                      <span>{car.nickname}</span>
                    </button>
                  );
                })}
              </div>

              {/* Full-Bleed Cinematic Vehicle Hero */}
              <section className="anim-car-swap app-surface-elevated rounded-3xl overflow-hidden">
                <div
                  className="relative h-44 sm:h-52 w-full overflow-hidden flex items-center justify-center"
                  style={
                    carAvatarUrls[activeCar.id]
                      ? undefined
                      : {
                          background: `radial-gradient(380px 180px at 50% 42%, ${
                            activeCar.accent_color || "#38bdf8"
                          }2c, #0a0b0e 78%)`,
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
                      className="h-16 w-16 opacity-80 -mt-5"
                      style={{ color: activeCar.accent_color || "#38bdf8" }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#101216] via-[#101216]/30 to-black/15" />

                  <button
                    type="button"
                    onClick={() => setSettingsModal({ open: true, tab: "car" })}
                    className="absolute top-3.5 right-3.5 h-8 px-3 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md ring-1 ring-white/15 text-[11.5px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.97]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Edit Car</span>
                  </button>

                  <div className="absolute bottom-3.5 left-4 right-4 sm:left-5 sm:right-5 flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h1 className="text-[26px] sm:text-3xl font-bold tracking-tight text-white leading-none">
                          {activeCar.nickname}
                        </h1>
                        <span className="inline-flex items-center rounded-md overflow-hidden ring-1 ring-white/20 font-mono text-[10px] font-bold">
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

                    {editingKm ? (
                      <div className="inline-flex items-center gap-1 bg-zinc-950/95 ring-1 ring-white/20 rounded-full px-2 py-1">
                        <input
                          type="number"
                          inputMode="numeric"
                          value={kmInput}
                          onChange={(e) => setKmInput(e.target.value)}
                          className="w-24 bg-transparent px-2 text-base sm:text-xs tabular-nums focus:outline-none text-white"
                          placeholder="km"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={saveQuickKm}
                          className="px-2.5 py-0.5 rounded-full bg-sky-400 text-[#060709] text-[11px] font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKm(false)}
                          aria-label="Cancel odometer edit"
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

                {/* Spec Strip */}
                <div className="px-4 py-3 sm:px-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-zinc-400 border-t border-white/[0.05]">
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

              {/* Legal Documents Grid */}
              <section
                className="anim-car-swap space-y-3"
                style={{ animationDelay: "45ms" }}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zinc-400">
                    Legal Documents
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setScannerState({ open: true, mode: "manual_compliance" })
                    }
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Add Other</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {CORE_COMPLIANCE_TYPES.map((typeKey) => {
                    const meta = COMPLIANCE_META[typeKey];
                    const activeItem = activeComplianceByCar.get(typeKey) ?? null;
                    const days = activeItem
                      ? daysUntil(activeItem.expires_at)
                      : null;
                    const tone = expiryTone(days);

                    return (
                      <button
                        key={typeKey}
                        type="button"
                        onClick={() =>
                          setScannerState({
                            open: true,
                            mode: "scan",
                            presetCompliance: typeKey,
                          })
                        }
                        className={`text-left app-surface rounded-2xl p-4 flex flex-col justify-between gap-3 cursor-pointer transition hover:bg-[#161920] active:scale-[0.98] ${
                          days !== null && days <= 0
                            ? "ring-1 ring-red-400/35"
                            : days !== null && days <= 30
                            ? "ring-1 ring-amber-400/30"
                            : ""
                        }`}
                      >
                        <div className="space-y-2 w-full">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[14px] font-semibold text-white">
                              {meta.shortLabel}
                            </span>
                            <span
                              className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap tabular-nums ${tone.pillClass}`}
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
                            <div className="space-y-0.5 text-[12px]">
                              <p className="text-zinc-200 font-medium truncate">
                                {formatProviderShort(activeItem.provider) ||
                                  activeItem.title}
                              </p>
                              <p className="text-zinc-400 tabular-nums">
                                {formatDateRo(activeItem.expires_at)}
                              </p>
                            </div>
                          ) : (
                            <p className="text-[12px] text-zinc-500">
                              Tap to scan
                            </p>
                          )}
                        </div>

                        <div className="flex items-center justify-between w-full pt-2 border-t border-white/[0.05] text-[11.5px]">
                          <span className="text-zinc-400 tabular-nums truncate">
                            {activeItem && activeItem.cost_amount > 0
                              ? formatMoney(
                                  activeItem.cost_amount,
                                  activeItem.currency
                                )
                              : ""}
                          </span>
                          <span className="text-sky-400 font-medium inline-flex items-center gap-0.5 shrink-0">
                            <span>{activeItem ? "Renew" : "Scan"}</span>
                            <ChevronRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </button>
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
                          className="app-surface inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs"
                        >
                          <span className="font-medium text-white">
                            {m.shortLabel}
                          </span>
                          <span className="text-zinc-400 tabular-nums">
                            {formatDateRo(extra.expires_at)}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${t.pillClass}`}
                          >
                            {t.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* 4 Balanced KPIs */}
              <section
                className="anim-car-swap"
                style={{ animationDelay: "90ms" }}
              >
                {renderKpiStrip(carStats, false)}
              </section>

              {/* Recent Activity Preview */}
              <section
                className="anim-car-swap space-y-3"
                style={{ animationDelay: "130ms" }}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zinc-400">
                    Recent Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryScope("car");
                      switchTab("history");
                    }}
                    className="text-xs font-medium text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer transition"
                  >
                    <span>See all</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="app-surface rounded-3xl overflow-hidden divide-y divide-white/[0.06]">
                  {recentCarEntries.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2">
                      <FileCheck2 className="h-7 w-7 text-zinc-600 mx-auto" />
                      <p className="text-sm font-medium text-zinc-300">
                        No entries for {activeCar.nickname} yet
                      </p>
                      <p className="text-xs text-zinc-500">
                        Tap <strong>Scan</strong> to extract your first receipt,
                        RCA, or ITP.
                      </p>
                    </div>
                  ) : (
                    recentCarEntries.map((entry) =>
                      renderTimelineRow(entry, false)
                    )
                  )}
                </div>
              </section>
            </div>
          )}

          {/* ═══ TAB 2: DEDICATED HISTORY ═══ */}
          {activeTab === "history" && (
            <div key="history-view" className="anim-car-swap space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-white">
                    {historyScope === "fleet"
                      ? "All 3 Cars History"
                      : `${activeCar?.nickname || "Car"} History`}
                  </h1>
                  <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                    {historyTimeline.length}{" "}
                    {historyTimeline.length === 1 ? "entry" : "entries"} sorted
                    by real document date
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setScannerState({ open: true, mode: "manual_service" })
                    }
                    className="h-9 px-3.5 rounded-full bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium text-zinc-100 inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Log</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerState({ open: true, mode: "scan" })}
                    className="h-9 px-3.5 rounded-full bg-sky-400 hover:bg-sky-300 text-[#060709] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Scan</span>
                  </button>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  {/* Scope toggle */}
                  <div className="inline-flex p-1 rounded-full bg-[#101216] ring-1 ring-white/[0.06] text-xs">
                    <button
                      type="button"
                      onClick={() => setHistoryScope("car")}
                      className={`px-3 py-1 rounded-full font-medium cursor-pointer transition ${
                        historyScope === "car"
                          ? "bg-white/[0.12] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {activeCar?.nickname || "Car"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryScope("fleet")}
                      className={`px-3 py-1 rounded-full font-medium cursor-pointer transition ${
                        historyScope === "fleet"
                          ? "bg-white/[0.12] text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      All 3 Cars
                    </button>
                  </div>

                  {/* Type filter */}
                  <div className="inline-flex p-1 rounded-full bg-[#101216] ring-1 ring-white/[0.06] text-xs">
                    {(
                      [
                        ["all", "All"],
                        ["service", "Service"],
                        ["compliance", "Docs"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setHistoryFilter(key)}
                        className={`px-3 py-1 rounded-full font-medium cursor-pointer transition ${
                          historyFilter === key
                            ? "bg-sky-400 text-[#060709]"
                            : "text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative sm:w-64">
                  <Search className="h-3.5 w-3.5 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search oil, brakes, insurer…"
                    aria-label="Search history"
                    className="w-full h-9 rounded-full bg-[#101216] ring-1 ring-white/[0.07] pl-9 pr-3.5 text-base sm:text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-sky-400/60"
                  />
                </div>
              </div>

              {/* Timeline List */}
              <div className="app-surface rounded-3xl overflow-hidden divide-y divide-white/[0.06]">
                {historyTimeline.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <FileCheck2 className="h-8 w-8 text-zinc-600 mx-auto" />
                    <p className="text-sm font-medium text-zinc-300">
                      No matching entries
                    </p>
                    <p className="text-xs text-zinc-500">
                      Try clearing filters or tap <strong>Scan</strong> to add a
                      document.
                    </p>
                  </div>
                ) : (
                  historyTimeline.map((entry) =>
                    renderTimelineRow(entry, historyScope === "fleet")
                  )
                )}
              </div>
            </div>
          )}

          {/* ═══ TAB 3: FLEET COMMAND CENTER ═══ */}
          {activeTab === "fleet" && (
            <div key="fleet-view" className="space-y-5 md:space-y-6">
              {/* Header + Spend Share */}
              <section className="anim-car-swap app-surface-elevated rounded-3xl p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-sky-400">
                      Household Fleet
                    </p>
                    <h1 className="text-2xl font-bold tracking-tight text-white">
                      All {cars.length} Vehicles
                    </h1>
                    <p className="text-xs text-zinc-400 tabular-nums">
                      {fleetSummary.trackedDocsCount}/
                      {fleetSummary.totalPossibleDocs} core legal documents
                      tracked
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab("garage")}
                    className="self-start sm:self-auto h-9 px-3.5 rounded-full bg-white/[0.06] hover:bg-white/[0.11] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition"
                  >
                    <Car className="h-3.5 w-3.5 text-sky-400" />
                    <span>Back to Garage</span>
                  </button>
                </div>

                {fleetSummary.totalSpentRon > 0 && (
                  <div className="space-y-2 pt-3 border-t border-white/[0.06]">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>Spend distribution</span>
                      <span className="font-semibold text-zinc-100 tabular-nums">
                        {formatMoney(fleetSummary.totalSpentRon, "RON")}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-white/[0.06] overflow-hidden flex">
                      {fleetSummary.perCar.map((entry) => {
                        const pct =
                          (entry.spentRon / fleetSummary.totalSpentRon) * 100;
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

              {/* 3-Car Side-by-Side Comparison Grid (spacious on tablet, 3-col on desktop) */}
              <section className="anim-car-swap grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4" style={{ animationDelay: "45ms" }}>
                {fleetSummary.perCar.map((entry) => {
                  const {
                    car,
                    ownerName,
                    avatarUrl,
                    spentRon,
                    docs,
                    trackedCount,
                    health,
                  } = entry;
                  return (
                    <div
                      key={car.id}
                      className="app-surface rounded-3xl overflow-hidden flex flex-col hover:ring-white/[0.12] transition"
                    >
                      <button
                        type="button"
                        onClick={() => openCar(car.id)}
                        className="relative h-36 w-full overflow-hidden flex items-center justify-center cursor-pointer group"
                        style={
                          avatarUrl
                            ? undefined
                            : {
                                background: `radial-gradient(240px 120px at 50% 42%, ${
                                  car.accent_color || "#38bdf8"
                                }28, #0b0c10 78%)`,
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
                        <div className="absolute inset-0 bg-gradient-to-t from-[#101216] via-[#101216]/25 to-transparent" />
                        <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur ring-1 ring-white/15 text-[10.5px] font-medium text-zinc-100 tabular-nums">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              health === "expired"
                                ? "bg-red-400"
                                : trackedCount === docs.length
                                ? health === "soon"
                                  ? "bg-amber-400"
                                  : "bg-emerald-400"
                                : trackedCount > 0
                                ? "bg-sky-400"
                                : "bg-zinc-500"
                            }`}
                          />
                          <span>
                            {health === "expired"
                              ? "Action Needed"
                              : `${trackedCount}/${docs.length} Docs`}
                          </span>
                        </div>
                        <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-2 text-left">
                          <div className="min-w-0">
                            <p className="text-base font-bold text-white leading-tight truncate">
                              {car.nickname}
                            </p>
                            <p className="text-[11px] text-zinc-300 truncate">
                              {car.make !== "Configure Make"
                                ? `${car.make} ${car.model}`
                                : "Tap to configure"}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/90 ring-1 ring-white/15 text-zinc-100">
                            {car.license_plate || "NO PLATE"}
                          </span>
                        </div>
                      </button>

                      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                        <div className="grid grid-cols-2 gap-2">
                          {docs.map((doc) => (
                            <div
                              key={doc.typeKey}
                              className="rounded-xl bg-[#171a21] px-2.5 py-2 flex items-center justify-between gap-1"
                            >
                              <span className="text-[11px] font-medium text-zinc-300 truncate">
                                {doc.shortLabel}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full border whitespace-nowrap tabular-nums ${doc.tone.pillClass}`}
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

                        <div className="flex items-center justify-between pt-3 border-t border-white/[0.06]">
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-zinc-100 tabular-nums">
                              {formatKm(car.current_km)}
                            </p>
                            <p className="text-[11px] text-zinc-500 tabular-nums">
                              {ownerName ? `${ownerName} · ` : ""}
                              {formatMoney(spentRon, "RON")}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openCar(car.id)}
                            className="h-8 px-3.5 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer transition active:scale-[0.97]"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </section>

              {/* Fleet KPIs */}
              <section className="anim-car-swap" style={{ animationDelay: "85ms" }}>
                {renderKpiStrip(fleetStats, true)}
              </section>

              {/* Renewal Radar */}
              {fleetSummary.upcomingDocs.length > 0 && (
                <section
                  className="anim-car-swap space-y-3"
                  style={{ animationDelay: "120ms" }}
                >
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-zinc-400 px-1">
                    Renewal Radar
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {fleetSummary.upcomingDocs.map((row) => (
                      <button
                        key={row.item.id}
                        type="button"
                        onClick={() => row.car && openCar(row.car.id)}
                        className="text-left app-surface rounded-2xl p-3.5 flex items-center justify-between gap-2.5 hover:bg-[#161920] cursor-pointer transition"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-white truncate">
                            {row.car?.nickname} · {row.meta.shortLabel}
                          </p>
                          <p className="text-[11.5px] text-zinc-400 tabular-nums">
                            {formatDateRo(row.item.expires_at)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full border tabular-nums ${row.tone.pillClass}`}
                        >
                          {row.tone.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </main>
      </div>

      {/* ─── MOBILE DETACHED FLOATING FROSTED GLASS TAB BAR ─── */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-3 inset-x-0 z-40 px-4 pointer-events-none safe-pb"
      >
        <div className="pointer-events-auto mx-auto max-w-[390px] rounded-full app-glass ring-1 ring-white/[0.12] shadow-[0_14px_40px_rgba(0,0,0,0.7)] grid grid-cols-5 items-center h-[60px] px-1.5">
          <button
            type="button"
            onClick={() => switchTab("garage")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-medium cursor-pointer transition active:scale-95 ${
              activeTab === "garage"
                ? "text-sky-400 bg-white/[0.08]"
                : "text-zinc-400"
            }`}
          >
            <Car className="h-[19px] w-[19px]" />
            <span>Garage</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("history")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-medium cursor-pointer transition active:scale-95 ${
              activeTab === "history"
                ? "text-sky-400 bg-white/[0.08]"
                : "text-zinc-400"
            }`}
          >
            <Clock className="h-[19px] w-[19px]" />
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={() => setScannerState({ open: true, mode: "scan" })}
            aria-label="Scan Receipt or Document"
            className="flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold text-sky-300 cursor-pointer transition active:scale-95"
          >
            <span className="h-7 w-7 rounded-full bg-sky-400 text-[#060709] flex items-center justify-center shadow-[0_4px_12px_rgba(56,189,248,0.35)]">
              <Camera className="h-4 w-4" />
            </span>
            <span>Scan</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("fleet")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-medium cursor-pointer transition active:scale-95 ${
              activeTab === "fleet"
                ? "text-sky-400 bg-white/[0.08]"
                : "text-zinc-400"
            }`}
          >
            <LayoutGrid className="h-[19px] w-[19px]" />
            <span>Fleet</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-medium text-zinc-400 cursor-pointer transition active:scale-95"
          >
            <MoreHorizontal className="h-[19px] w-[19px]" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* ─── MOBILE ACCOUNT & MORE SHEET ─── */}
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
                <div className="h-11 w-11 rounded-full bg-sky-500/18 ring-1 ring-sky-400/30 text-sky-300 text-sm font-bold flex items-center justify-center shrink-0">
                  {memberInitial}
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-white truncate">
                    {currentMember.display_name}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">{userEmail}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close"
                className="h-8 w-8 rounded-full hover:bg-white/[0.08] flex items-center justify-center text-zinc-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-3xl bg-[#171a21] ring-1 ring-white/[0.06] overflow-hidden divide-y divide-white/[0.06]">
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  setSettingsModal({ open: true, tab: "car" });
                }}
                className="w-full h-12 px-4 text-sm font-medium text-zinc-100 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition"
              >
                <span className="inline-flex items-center gap-3">
                  <Settings className="h-4 w-4 text-sky-400" />
                  <span>Edit {activeCar?.nickname || "Car"} &amp; Photo</span>
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-600" />
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  pushState.clearFeedback();
                  pushState.setSheetOpen(true);
                }}
                className="w-full h-12 px-4 text-sm font-medium text-zinc-100 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition"
              >
                <span className="inline-flex items-center gap-3">
                  <Bell className="h-4 w-4 text-emerald-400" />
                  <span>Alerts &amp; App Install</span>
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-600" />
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  setSettingsModal({ open: true, tab: "family" });
                }}
                className="w-full h-12 px-4 text-sm font-medium text-zinc-100 flex items-center justify-between hover:bg-white/[0.04] cursor-pointer transition"
              >
                <span className="inline-flex items-center gap-3">
                  <Users className="h-4 w-4 text-violet-400" />
                  <span>Users &amp; Email Digests</span>
                </span>
                <ChevronRight className="h-4 w-4 text-zinc-600" />
              </button>
            </div>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="w-full h-12 rounded-2xl bg-red-500/12 hover:bg-red-500/20 ring-1 ring-red-400/25 text-sm font-semibold text-red-300 flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </form>
          </div>
        )}
      </AnimatedSheet>

      {/* Modals & Sheets */}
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
    <div className="min-h-screen bg-[#060709] text-zinc-100 flex items-center justify-center p-5">
      <div className="max-w-sm w-full app-surface rounded-3xl p-6 space-y-4 text-center">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-amber-500/12 ring-1 ring-amber-400/25 flex items-center justify-center">
          <ShieldAlert className="h-6 w-6 text-amber-400" />
        </div>
        <h1 className="text-base font-semibold text-white">
          Email Not Authorized
        </h1>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Signed in as <strong className="text-zinc-200">{email}</strong>, which
          isn&apos;t linked to the 3 private accounts (Rareș, Claudiu, Mirela).
        </p>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="w-full h-11 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer transition"
          >
            Sign Out
          </button>
        </form>
      </div>
    </div>
  );
}
