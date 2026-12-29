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
import { ThemeSegmentedToggle } from "@/components/ThemeProvider";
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
    const alerts: { id: string; car: CarRow; title: string; days: number }[] = [];

    for (const c of complianceItems) {
      if (!c.is_active) continue;
      const d = daysUntil(c.expires_at);
      if (d === null || d > 30) continue;
      const car = carMap.get(c.car_id);
      if (!car) continue;
      const meta =
        COMPLIANCE_META[c.item_type as ComplianceType] ?? COMPLIANCE_META.other;
      alerts.push({ id: `comp-${c.id}`, car, title: meta.shortLabel, days: d });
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

  const buildTimeline = (
    scope: "car" | "fleet",
    filter: "all" | "service" | "compliance",
    query: string
  ) => {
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
          className="px-4 sm:px-5 py-3.5 space-y-2.5 transition hover:bg-[var(--surface-hover)]"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div
                className="h-9 w-9 rounded-[12px] flex items-center justify-center shrink-0 mt-0.5"
                style={{ backgroundColor: "var(--accent-soft)" }}
              >
                <Wrench className="h-4 w-4 text-[var(--accent)]" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {showCarTag && (
                    <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-[var(--surface-2)] text-[var(--label)]">
                      {entry.car.nickname}
                    </span>
                  )}
                  <span
                    className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full ${cat.badgeClass}`}
                  >
                    {cat.label}
                  </span>
                </div>
                <p className="text-[14px] font-semibold text-[var(--label)] leading-snug">
                  {s.title}
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[var(--label-2)] tabular-nums">
                  <span>{formatDateRo(s.service_date)}</span>
                  {s.odometer_km > 0 && (
                    <span className="font-medium text-[var(--label)]">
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
              <p className="text-[14px] font-semibold tabular-nums text-[var(--label)] whitespace-nowrap">
                {formatMoney(s.total_cost, s.currency)}
              </p>
              <div className="flex items-center justify-end gap-1">
                {hasDetails && (
                  <button
                    type="button"
                    onClick={() => toggleExpanded(entryKey)}
                    aria-expanded={expanded}
                    className="apple-btn-secondary h-7 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <FileText className="h-3 w-3 text-[var(--accent)]" />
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
                  className="h-7 w-7 rounded-full hover:bg-[var(--red-soft)] flex items-center justify-center text-[var(--label-3)] hover:text-[var(--red)] cursor-pointer transition"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {s.notes && (
            <p className="text-[12px] text-[var(--label-2)] leading-relaxed pl-12">
              {s.notes}
            </p>
          )}

          {expanded && (
            <div className="pl-0 sm:pl-12 space-y-2.5">
              {items.length > 0 && (
                <div className="apple-inset overflow-hidden divide-y" style={{ borderColor: "var(--separator)" }}>
                  {items.map((it, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      style={{ borderColor: "var(--separator)" }}
                    >
                      <div className="min-w-0">
                        <p className="text-[var(--label)] font-medium truncate">
                          {it.name}
                        </p>
                        <p className="text-[10.5px] text-[var(--label-3)] capitalize font-mono">
                          {it.category || "part"}
                          {it.part_code ? ` · ${it.part_code}` : ""}
                        </p>
                      </div>
                      <span className="tabular-nums text-[var(--label)] shrink-0 font-semibold">
                        {formatMoney(it.total ?? 0, s.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {s.extracted_text && (
                <pre className="whitespace-pre-wrap text-[11px] font-mono text-[var(--label-2)] apple-inset p-3.5 overflow-x-auto leading-relaxed">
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
        className="px-4 sm:px-5 py-3.5 space-y-2.5 transition hover:bg-[var(--surface-hover)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className="h-9 w-9 rounded-[12px] flex items-center justify-center shrink-0 mt-0.5"
              style={{ backgroundColor: "var(--green-soft)" }}
            >
              <ShieldCheck className="h-4 w-4 text-[var(--green)]" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {showCarTag && (
                  <span className="text-[10.5px] font-semibold px-1.5 py-0.5 rounded-md bg-[var(--surface-2)] text-[var(--label)]">
                    {entry.car.nickname}
                  </span>
                )}
                <span className="text-[10.5px] font-semibold uppercase px-2 py-0.5 rounded-full bg-[var(--surface-2)] text-[var(--label)]">
                  {meta.shortLabel}
                </span>
                {c.is_active ? (
                  <span
                    className={`text-[10.5px] font-medium px-2 py-0.5 rounded-full ${tone.pillClass}`}
                  >
                    {tone.label}
                  </span>
                ) : (
                  <span className="apple-status-muted text-[10.5px] font-medium px-2 py-0.5 rounded-full">
                    Archived
                  </span>
                )}
              </div>
              <p className="text-[14px] font-semibold text-[var(--label)] leading-snug">
                {c.title}
              </p>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-[var(--label-2)] tabular-nums">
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
              <p className="text-[14px] font-semibold tabular-nums text-[var(--label)] whitespace-nowrap">
                {formatMoney(c.cost_amount, c.currency)}
              </p>
            )}
            <div className="flex items-center justify-end gap-1">
              {c.extracted_text && (
                <button
                  type="button"
                  onClick={() => toggleExpanded(entryKey)}
                  aria-expanded={expanded}
                  className="apple-btn-secondary h-7 px-2.5 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="h-3 w-3 text-[var(--accent)]" />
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
                className="h-7 w-7 rounded-full hover:bg-[var(--red-soft)] flex items-center justify-center text-[var(--label-3)] hover:text-[var(--red)] cursor-pointer transition"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        {expanded && c.extracted_text && (
          <div className="pl-0 sm:pl-12">
            <pre className="whitespace-pre-wrap text-[11px] font-mono text-[var(--label-2)] apple-inset p-3.5 overflow-x-auto leading-relaxed">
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
        <div className="apple-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--label-2)]">
            <span>Total Spend</span>
            <Wallet className="h-4 w-4 text-[var(--accent)]" />
          </div>
          <p className="text-[20px] font-bold tracking-tight tabular-nums text-[var(--label)] leading-none pt-0.5">
            {formatMoney(st.totalRon, "RON")}
          </p>
          <p className="text-[11.5px] text-[var(--label-3)] tabular-nums">
            {st.extraEur > 0
              ? `+ ${formatMoney(st.extraEur, "EUR")}`
              : `${st.serviceCount + st.complianceCount} items`}
          </p>
        </div>

        <div className="apple-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--label-2)]">
            <span>Service</span>
            <Wrench className="h-4 w-4 text-[var(--green)]" />
          </div>
          <p className="text-[20px] font-bold tracking-tight tabular-nums text-[var(--label)] leading-none pt-0.5">
            {formatMoney(st.serviceRon, "RON")}
          </p>
          <p className="text-[11.5px] text-[var(--label-3)] tabular-nums">
            {st.serviceCount} {st.serviceCount === 1 ? "visit" : "visits"}
          </p>
        </div>

        <div className="apple-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--label-2)]">
            <span>Legal &amp; Tax</span>
            <ShieldCheck className="h-4 w-4 text-[var(--orange)]" />
          </div>
          <p className="text-[20px] font-bold tracking-tight tabular-nums text-[var(--label)] leading-none pt-0.5">
            {st.complianceRon > 0
              ? formatMoney(st.complianceRon, "RON")
              : st.complianceEur > 0
              ? formatMoney(st.complianceEur, "EUR")
              : formatMoney(0, "RON")}
          </p>
          <p className="text-[11.5px] text-[var(--label-3)] tabular-nums">
            {st.complianceRon > 0 && st.complianceEur > 0
              ? `+ ${formatMoney(st.complianceEur, "EUR")}`
              : `${st.complianceCount} active ${
                  st.complianceCount === 1 ? "doc" : "docs"
                }`}
          </p>
        </div>

        <div className="apple-card p-4 space-y-1.5">
          <div className="flex items-center justify-between text-[12px] font-medium text-[var(--label-2)]">
            <span>Next Revision</span>
            <Calendar className="h-4 w-4 text-[var(--accent)]" />
          </div>
          {st.nextDueKm || st.nextDueDate ? (
            <>
              <p className="text-[20px] font-bold tracking-tight tabular-nums text-[var(--label)] leading-none pt-0.5">
                {st.nextDueKm ? formatKm(st.nextDueKm) : formatDateRo(st.nextDueDate)}
              </p>
              <p className="text-[11.5px] text-[var(--label-3)] tabular-nums truncate">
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
              <p className="text-[15px] font-semibold text-[var(--label-2)] leading-none pt-1">
                Not set
              </p>
              <p className="text-[11.5px] text-[var(--label-3)]">
                Scan invoice to track
              </p>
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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--label)] flex transition-colors duration-200">
      {/* ─── APPLE macOS / iPadOS STYLE LEFT SIDEBAR ─── */}
      <aside
        className="hidden md:flex md:flex-col w-[252px] shrink-0 sticky top-0 h-screen border-r p-4 gap-5"
        style={{
          backgroundColor: "var(--sidebar-bg)",
          borderColor: "var(--separator)",
        }}
      >
        <div className="flex items-center gap-2.5 px-1.5 pt-1">
          <BrandLogo className="h-9 w-9 shrink-0" />
          <div className="min-w-0">
            <p className="text-[14px] font-bold tracking-tight text-[var(--label)] truncate">
              Miracol AutoLog
            </p>
            <p className="text-[11px] text-[var(--label-3)] truncate">
              3-Car AI Vault
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setScannerState({ open: true, mode: "scan" })}
          className="apple-btn-primary h-10 w-full text-[13px] inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
        >
          <Sparkles className="h-4 w-4" />
          <span>Scan Document</span>
        </button>

        <nav aria-label="Sidebar navigation" className="space-y-0.5">
          {(
            [
              ["garage", "Garage", Car],
              ["history", "History", Clock],
              ["fleet", "Fleet", LayoutGrid],
            ] as const
          ).map(([tabKey, label, Icon]) => {
            const active = activeTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => switchTab(tabKey)}
                className={`w-full h-9 px-3 rounded-xl text-[13.5px] font-medium flex items-center gap-2.5 cursor-pointer transition ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
                    : "text-[var(--label-2)] hover:text-[var(--label)] hover:bg-[var(--surface-2)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Vehicles Quick Jump */}
        <div
          className="space-y-1.5 pt-3 border-t flex-1 overflow-y-auto no-scrollbar"
          style={{ borderColor: "var(--separator)" }}
        >
          <p className="px-2.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--label-3)]">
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
                    ? "bg-[var(--surface)]"
                    : "hover:bg-[var(--surface-2)]"
                }`}
                style={isSelected ? { boxShadow: "var(--shadow-card)" } : undefined}
              >
                <div className="h-9 w-12 rounded-lg bg-[var(--surface-2)] overflow-hidden flex items-center justify-center shrink-0">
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
                      style={{ color: car.accent_color || "var(--accent)" }}
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 text-left">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[13px] font-semibold text-[var(--label)] truncate">
                      {car.nickname}
                    </span>
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{
                        backgroundColor:
                          health === "expired"
                            ? "var(--red)"
                            : health === "soon"
                            ? "var(--orange)"
                            : "var(--green)",
                      }}
                    />
                  </div>
                  <p className="text-[10.5px] font-mono text-[var(--label-3)] truncate">
                    {car.license_plate || "NO PLATE"}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Bottom Appearance + Account */}
        <div
          className="space-y-2.5 pt-3 border-t"
          style={{ borderColor: "var(--separator)" }}
        >
          <ThemeSegmentedToggle />

          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => {
                pushState.clearFeedback();
                pushState.setSheetOpen(true);
              }}
              className="w-full h-9 px-3 rounded-xl text-[13px] font-medium text-[var(--label-2)] hover:text-[var(--label)] hover:bg-[var(--surface-2)] flex items-center justify-between cursor-pointer transition"
            >
              <span className="inline-flex items-center gap-2.5">
                <Bell className="h-4 w-4" />
                <span>Alerts &amp; App</span>
              </span>
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: pushState.isActive
                    ? "var(--green)"
                    : pushState.permission === "denied"
                    ? "var(--orange)"
                    : "var(--accent)",
                }}
              />
            </button>

            <button
              type="button"
              onClick={() => setSettingsModal({ open: true, tab: "family" })}
              className="w-full h-9 px-3 rounded-xl text-[13px] font-medium text-[var(--label-2)] hover:text-[var(--label)] hover:bg-[var(--surface-2)] flex items-center gap-2.5 cursor-pointer transition"
            >
              <Users className="h-4 w-4" />
              <span>Users &amp; Digests</span>
            </button>
          </div>

          <div
            className="p-2 rounded-2xl bg-[var(--surface)] flex items-center justify-between gap-2"
            style={{ boxShadow: "var(--shadow-card)" }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className="h-8 w-8 rounded-full text-xs font-bold flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: "var(--accent-soft)",
                  color: "var(--accent)",
                }}
              >
                {memberInitial}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--label)] truncate">
                  {currentMember.display_name}
                </p>
                <p className="text-[10.5px] text-[var(--label-3)] truncate">
                  {userEmail}
                </p>
              </div>
            </div>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="h-8 w-8 rounded-full hover:bg-[var(--red-soft)] flex items-center justify-center text-[var(--label-3)] hover:text-[var(--red)] cursor-pointer transition"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </aside>

      {/* ─── MAIN CONTENT AREA ─── */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Apple Navigation Bar */}
        <header
          className="md:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between gap-3 border-b apple-glass safe-pt"
          style={{ borderColor: "var(--separator)" }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo className="h-8 w-8 shrink-0" />
            <span className="text-[18px] font-bold tracking-tight text-[var(--label)] truncate">
              {pageTitle}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <BrowserPushHeaderButton state={pushState} />
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Account and appearance menu"
              className="h-9 w-9 rounded-full text-xs font-bold flex items-center justify-center cursor-pointer active:scale-95 transition"
              style={{
                backgroundColor: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              {memberInitial}
            </button>
          </div>
        </header>

        <main className="w-full max-w-5xl mx-auto px-4 md:px-8 pt-4 md:pt-7 pb-32 md:pb-12 space-y-5 md:space-y-6">
          {/* Dismissible Notification / Install Banner */}
          <div className="anim-enter" style={{ animationDelay: "15ms" }}>
            <BrowserNotificationPopup state={pushState} />
          </div>

          {/* Upcoming Renewals Strip */}
          {urgentFleetAlerts.length > 0 && (
            <div
              className="anim-enter apple-status-warn rounded-2xl px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              style={{ animationDelay: "30ms" }}
            >
              <div className="flex items-center gap-2 shrink-0">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold">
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
                    className="shrink-0 text-[11.5px] font-medium px-3 py-1 rounded-full bg-[var(--surface)] text-[var(--label)] cursor-pointer transition tabular-nums"
                  >
                    <strong>{a.car.nickname}</strong> · {a.title}{" "}
                    <span className="font-semibold ml-1 text-[var(--orange)]">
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

          {/* ═══ TAB 1: GARAGE ═══ */}
          {activeTab === "garage" && activeCar && (
            <div key={`garage-${activeCar.id}`} className="space-y-5 md:space-y-6">
              {/* Mobile Segmented Car Pills */}
              <div className="md:hidden -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
                {cars.map((car) => {
                  const selected = car.id === activeCar.id;
                  const health = carHealthBadge(car.id);
                  return (
                    <button
                      key={car.id}
                      type="button"
                      onClick={() => openCar(car.id)}
                      className={`shrink-0 h-9 px-4 rounded-full text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer transition active:scale-[0.97] ${
                        selected
                          ? "bg-[var(--accent)] text-white shadow-sm"
                          : "bg-[var(--surface)] text-[var(--label-2)]"
                      }`}
                      style={selected ? undefined : { boxShadow: "var(--shadow-card)" }}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{
                          backgroundColor: selected
                            ? "#ffffff"
                            : health === "expired"
                            ? "var(--red)"
                            : health === "soon"
                            ? "var(--orange)"
                            : "var(--green)",
                        }}
                      />
                      <span>{car.nickname}</span>
                    </button>
                  );
                })}
              </div>

              {/* Apple-Style Hero Card */}
              <section className="anim-car-swap apple-card-elevated overflow-hidden">
                <div
                  className="relative h-44 sm:h-56 w-full overflow-hidden flex items-center justify-center"
                  style={
                    carAvatarUrls[activeCar.id]
                      ? undefined
                      : {
                          background: `linear-gradient(135deg, ${
                            activeCar.accent_color || "#007aff"
                          }22, var(--surface-2) 65%)`,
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
                      className="h-16 w-16 opacity-75 -mt-4"
                      style={{ color: activeCar.accent_color || "var(--accent)" }}
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />

                  <button
                    type="button"
                    onClick={() => setSettingsModal({ open: true, tab: "car" })}
                    className="absolute top-3.5 right-3.5 h-8 px-3 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-[12px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.97]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Edit</span>
                  </button>

                  <div className="absolute bottom-4 left-4 right-4 sm:left-6 sm:right-6 flex items-end justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <h1 className="text-[28px] sm:text-[32px] font-bold tracking-tight text-white leading-none drop-shadow-sm">
                          {activeCar.nickname}
                        </h1>
                        <span className="inline-flex items-center rounded-md overflow-hidden font-mono text-[10.5px] font-bold shadow-sm">
                          <span className="bg-blue-700 text-white px-1.5 py-0.5 text-[9px]">
                            RO
                          </span>
                          <span className="bg-zinc-950/90 text-white px-2 py-0.5 tracking-wider">
                            {activeCar.license_plate || "SET-PLATE"}
                          </span>
                        </span>
                      </div>
                      {activeCar.make && activeCar.make !== "Configure Make" && (
                        <p className="text-[13px] text-white/85">
                          {activeCar.make} {activeCar.model}
                          {activeCar.year ? ` · ${activeCar.year}` : ""}
                        </p>
                      )}
                    </div>

                    {editingKm ? (
                      <div className="inline-flex items-center gap-1 bg-black/80 backdrop-blur-md rounded-full px-2 py-1 ring-1 ring-white/25">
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
                          className="px-2.5 py-0.5 rounded-full bg-[#0a84ff] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKm(false)}
                          aria-label="Cancel odometer edit"
                          className="p-0.5 text-white/70 hover:text-white cursor-pointer"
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
                        className="shrink-0 h-8 px-3 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md text-xs font-semibold tabular-nums text-white inline-flex items-center gap-1.5 cursor-pointer transition active:scale-[0.97]"
                      >
                        <Gauge className="h-3.5 w-3.5 text-[#38bdf8]" />
                        <span>{formatKm(activeCar.current_km)}</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Crisp Spec Strip */}
                <div className="px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-[var(--label-2)]">
                  {activeCar.vin ? (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(activeCar.vin);
                        setCopiedVin(true);
                        setTimeout(() => setCopiedVin(false), 1800);
                      }}
                      className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-[var(--label)] hover:text-[var(--accent)] cursor-pointer transition"
                      title="Copy VIN"
                    >
                      <span>{activeCar.vin}</span>
                      {copiedVin ? (
                        <Check className="h-3.5 w-3.5 text-[var(--green)] shrink-0" />
                      ) : (
                        <Copy className="h-3 w-3 text-[var(--label-3)] shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-[var(--orange)] font-medium">
                      VIN not set
                    </span>
                  )}
                  <span className="capitalize inline-flex items-center gap-1">
                    <Fuel className="h-3.5 w-3.5 text-[var(--label-3)]" />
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
                className="anim-car-swap space-y-2.5"
                style={{ animationDelay: "45ms" }}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--label-2)]">
                    Legal Documents
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setScannerState({ open: true, mode: "manual_compliance" })
                    }
                    className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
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
                        className="text-left apple-card p-4 flex flex-col justify-between gap-3 cursor-pointer transition hover:bg-[var(--surface-hover)] active:scale-[0.98]"
                      >
                        <div className="space-y-2 w-full">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[15px] font-semibold text-[var(--label)]">
                              {meta.shortLabel}
                            </span>
                            <span
                              className={`text-[10.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums ${tone.pillClass}`}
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
                              <p className="text-[var(--label)] font-medium truncate">
                                {formatProviderShort(activeItem.provider) ||
                                  activeItem.title}
                              </p>
                              <p className="text-[var(--label-2)] tabular-nums">
                                {formatDateRo(activeItem.expires_at)}
                              </p>
                            </div>
                          ) : (
                            <p className="text-[12px] text-[var(--label-3)]">
                              Tap to scan
                            </p>
                          )}
                        </div>

                        <div
                          className="flex items-center justify-between w-full pt-2.5 border-t text-[12px]"
                          style={{ borderColor: "var(--separator)" }}
                        >
                          <span className="text-[var(--label-2)] tabular-nums truncate">
                            {activeItem && activeItem.cost_amount > 0
                              ? formatMoney(
                                  activeItem.cost_amount,
                                  activeItem.currency
                                )
                              : ""}
                          </span>
                          <span className="text-[var(--accent)] font-semibold inline-flex items-center gap-0.5 shrink-0">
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
                          className="apple-card inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-[var(--label)]">
                            {m.shortLabel}
                          </span>
                          <span className="text-[var(--label-2)] tabular-nums">
                            {formatDateRo(extra.expires_at)}
                          </span>
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${t.pillClass}`}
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

              {/* Recent Activity Inset Grouped Card */}
              <section
                className="anim-car-swap space-y-2.5"
                style={{ animationDelay: "130ms" }}
              >
                <div className="flex items-center justify-between px-1">
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--label-2)]">
                    Recent Activity
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setHistoryScope("car");
                      switchTab("history");
                    }}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>See all</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="apple-card overflow-hidden">
                  {recentCarEntries.length === 0 ? (
                    <div className="py-10 px-4 text-center space-y-2">
                      <FileCheck2 className="h-7 w-7 text-[var(--label-3)] mx-auto" />
                      <p className="text-sm font-semibold text-[var(--label)]">
                        No entries for {activeCar.nickname} yet
                      </p>
                      <p className="text-xs text-[var(--label-2)]">
                        Tap <strong>Scan</strong> to add your first receipt, RCA,
                        or ITP.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y" style={{ borderColor: "var(--separator)" }}>
                      {recentCarEntries.map((entry) => (
                        <div
                          key={`${entry.kind}-${entry.record.id}`}
                          style={{ borderColor: "var(--separator)" }}
                        >
                          {renderTimelineRow(entry, false)}
                        </div>
                      ))}
                    </div>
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
                  <h1 className="text-[28px] font-bold tracking-tight text-[var(--label)] leading-tight">
                    {historyScope === "fleet"
                      ? "All 3 Cars History"
                      : `${activeCar?.nickname || "Car"} History`}
                  </h1>
                  <p className="text-xs text-[var(--label-2)] mt-0.5 tabular-nums">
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
                    className="apple-btn-secondary h-9 px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Log</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerState({ open: true, mode: "scan" })}
                    className="apple-btn-primary h-9 px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>Scan</span>
                  </button>
                </div>
              </div>

              {/* Filter Toolbar */}
              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex p-0.5 rounded-full bg-[var(--surface-2)] text-xs">
                    <button
                      type="button"
                      onClick={() => setHistoryScope("car")}
                      className={`px-3.5 py-1.5 rounded-full font-medium cursor-pointer transition ${
                        historyScope === "car"
                          ? "bg-[var(--surface)] text-[var(--label)] shadow-sm"
                          : "text-[var(--label-2)] hover:text-[var(--label)]"
                      }`}
                    >
                      {activeCar?.nickname || "Car"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setHistoryScope("fleet")}
                      className={`px-3.5 py-1.5 rounded-full font-medium cursor-pointer transition ${
                        historyScope === "fleet"
                          ? "bg-[var(--surface)] text-[var(--label)] shadow-sm"
                          : "text-[var(--label-2)] hover:text-[var(--label)]"
                      }`}
                    >
                      All 3 Cars
                    </button>
                  </div>

                  <div className="inline-flex p-0.5 rounded-full bg-[var(--surface-2)] text-xs">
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
                        className={`px-3 py-1.5 rounded-full font-medium cursor-pointer transition ${
                          historyFilter === key
                            ? "bg-[var(--accent)] text-white shadow-sm"
                            : "text-[var(--label-2)] hover:text-[var(--label)]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="relative sm:w-64">
                  <Search className="h-3.5 w-3.5 text-[var(--label-3)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search oil, brakes, insurer…"
                    aria-label="Search history"
                    className="w-full h-9 rounded-full bg-[var(--surface)] pl-9 pr-3.5 text-base sm:text-xs text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    style={{ boxShadow: "var(--shadow-card)" }}
                  />
                </div>
              </div>

              <div className="apple-card overflow-hidden">
                {historyTimeline.length === 0 ? (
                  <div className="py-12 px-4 text-center space-y-2">
                    <FileCheck2 className="h-8 w-8 text-[var(--label-3)] mx-auto" />
                    <p className="text-sm font-semibold text-[var(--label)]">
                      No matching entries
                    </p>
                    <p className="text-xs text-[var(--label-2)]">
                      Clear filters or tap <strong>Scan</strong> to add a
                      document.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y" style={{ borderColor: "var(--separator)" }}>
                    {historyTimeline.map((entry) => (
                      <div
                        key={`${entry.kind}-${entry.record.id}`}
                        style={{ borderColor: "var(--separator)" }}
                      >
                        {renderTimelineRow(entry, historyScope === "fleet")}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ═══ TAB 3: FLEET ═══ */}
          {activeTab === "fleet" && (
            <div key="fleet-view" className="space-y-5 md:space-y-6">
              <section className="anim-car-swap apple-card-elevated p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11.5px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                      Household Fleet
                    </p>
                    <h1 className="text-[28px] font-bold tracking-tight text-[var(--label)] leading-tight">
                      All {cars.length} Vehicles
                    </h1>
                    <p className="text-xs text-[var(--label-2)] tabular-nums">
                      {fleetSummary.trackedDocsCount}/
                      {fleetSummary.totalPossibleDocs} core legal documents
                      tracked
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchTab("garage")}
                    className="apple-btn-secondary self-start sm:self-auto h-9 px-3.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Car className="h-3.5 w-3.5 text-[var(--accent)]" />
                    <span>Back to Garage</span>
                  </button>
                </div>

                {fleetSummary.totalSpentRon > 0 && (
                  <div
                    className="space-y-2 pt-3 border-t"
                    style={{ borderColor: "var(--separator)" }}
                  >
                    <div className="flex items-center justify-between text-xs text-[var(--label-2)]">
                      <span>Spend distribution</span>
                      <span className="font-semibold text-[var(--label)] tabular-nums">
                        {formatMoney(fleetSummary.totalSpentRon, "RON")}
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden flex">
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
                                entry.car.accent_color || "var(--accent)",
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

              <section
                className="anim-car-swap grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4"
                style={{ animationDelay: "45ms" }}
              >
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
                      className="apple-card overflow-hidden flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => openCar(car.id)}
                        className="relative h-36 w-full overflow-hidden flex items-center justify-center cursor-pointer group"
                        style={
                          avatarUrl
                            ? undefined
                            : {
                                background: `linear-gradient(135deg, ${
                                  car.accent_color || "#007aff"
                                }28, var(--surface-2) 70%)`,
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
                            className="h-11 w-11 opacity-80 -mt-4"
                            style={{ color: car.accent_color || "var(--accent)" }}
                          />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                        <div className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur text-[10.5px] font-medium text-white tabular-nums">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                health === "expired"
                                  ? "#ff453a"
                                  : trackedCount === docs.length
                                  ? health === "soon"
                                    ? "#ff9f0a"
                                    : "#30d158"
                                  : trackedCount > 0
                                  ? "#0a84ff"
                                  : "#8e8e93",
                            }}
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
                            <p className="text-[11px] text-white/80 truncate">
                              {car.make !== "Configure Make"
                                ? `${car.make} ${car.model}`
                                : "Tap to configure"}
                            </p>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-zinc-950/90 text-white">
                            {car.license_plate || "NO PLATE"}
                          </span>
                        </div>
                      </button>

                      <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                        <div className="grid grid-cols-2 gap-2">
                          {docs.map((doc) => (
                            <div
                              key={doc.typeKey}
                              className="apple-inset px-2.5 py-2 flex items-center justify-between gap-1"
                            >
                              <span className="text-[11px] font-medium text-[var(--label)] truncate">
                                {doc.shortLabel}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap tabular-nums ${doc.tone.pillClass}`}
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

                        <div
                          className="flex items-center justify-between pt-3 border-t"
                          style={{ borderColor: "var(--separator)" }}
                        >
                          <div className="space-y-0.5">
                            <p className="text-xs font-semibold text-[var(--label)] tabular-nums">
                              {formatKm(car.current_km)}
                            </p>
                            <p className="text-[11px] text-[var(--label-3)] tabular-nums">
                              {ownerName ? `${ownerName} · ` : ""}
                              {formatMoney(spentRon, "RON")}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => openCar(car.id)}
                            className="apple-btn-secondary h-8 px-3.5 text-xs cursor-pointer"
                          >
                            Open
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </section>

              <section className="anim-car-swap" style={{ animationDelay: "85ms" }}>
                {renderKpiStrip(fleetStats, true)}
              </section>

              {fleetSummary.upcomingDocs.length > 0 && (
                <section
                  className="anim-car-swap space-y-2.5"
                  style={{ animationDelay: "120ms" }}
                >
                  <h2 className="text-[12px] font-semibold uppercase tracking-wider text-[var(--label-2)] px-1">
                    Renewal Radar
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {fleetSummary.upcomingDocs.map((row) => (
                      <button
                        key={row.item.id}
                        type="button"
                        onClick={() => row.car && openCar(row.car.id)}
                        className="text-left apple-card p-3.5 flex items-center justify-between gap-2.5 hover:bg-[var(--surface-hover)] cursor-pointer transition"
                      >
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold text-[var(--label)] truncate">
                            {row.car?.nickname} · {row.meta.shortLabel}
                          </p>
                          <p className="text-[11.5px] text-[var(--label-2)] tabular-nums">
                            {formatDateRo(row.item.expires_at)}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 text-[10.5px] font-semibold px-2.5 py-0.5 rounded-full tabular-nums ${row.tone.pillClass}`}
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

      {/* ─── MOBILE APPLE FLOATING GLASS TAB BAR ─── */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-3 inset-x-0 z-30 px-4 pointer-events-none safe-pb"
      >
        <div className="pointer-events-auto mx-auto max-w-[390px] rounded-full apple-dock grid grid-cols-5 items-center h-[60px] px-1.5">
          <button
            type="button"
            onClick={() => switchTab("garage")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold cursor-pointer transition active:scale-95 ${
              activeTab === "garage"
                ? "text-[var(--accent)] bg-[var(--accent-soft)]"
                : "text-[var(--label-2)]"
            }`}
          >
            <Car className="h-[19px] w-[19px]" />
            <span>Garage</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("history")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold cursor-pointer transition active:scale-95 ${
              activeTab === "history"
                ? "text-[var(--accent)] bg-[var(--accent-soft)]"
                : "text-[var(--label-2)]"
            }`}
          >
            <Clock className="h-[19px] w-[19px]" />
            <span>History</span>
          </button>

          <button
            type="button"
            onClick={() => setScannerState({ open: true, mode: "scan" })}
            aria-label="Scan Receipt or Document"
            className="flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold text-[var(--accent)] cursor-pointer transition active:scale-95"
          >
            <span className="h-7 w-7 rounded-full bg-[var(--accent)] text-white flex items-center justify-center shadow-sm">
              <Camera className="h-4 w-4" />
            </span>
            <span>Scan</span>
          </button>

          <button
            type="button"
            onClick={() => switchTab("fleet")}
            className={`flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold cursor-pointer transition active:scale-95 ${
              activeTab === "fleet"
                ? "text-[var(--accent)] bg-[var(--accent-soft)]"
                : "text-[var(--label-2)]"
            }`}
          >
            <LayoutGrid className="h-[19px] w-[19px]" />
            <span>Fleet</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 h-11 rounded-full text-[10px] font-semibold text-[var(--label-2)] cursor-pointer transition active:scale-95"
          >
            <MoreHorizontal className="h-[19px] w-[19px]" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* ─── MOBILE MORE & APPEARANCE SHEET ─── */}
      <AnimatedSheet
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        mobileOnly
      >
        {(closeMenu) => (
          <div className="p-5 space-y-4">
            <div className="flex justify-center -mt-2 mb-1">
              <div className="h-1 w-10 rounded-full bg-[var(--separator-strong)]" />
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="h-11 w-11 rounded-full text-sm font-bold flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  {memberInitial}
                </div>
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-[var(--label)] truncate">
                    {currentMember.display_name}
                  </p>
                  <p className="text-xs text-[var(--label-2)] truncate">
                    {userEmail}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMenu}
                aria-label="Close"
                className="h-8 w-8 rounded-full hover:bg-[var(--surface-2)] flex items-center justify-center text-[var(--label-2)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Theme Switcher */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--label-3)] px-1">
                Appearance
              </p>
              <ThemeSegmentedToggle />
            </div>

            <div className="apple-inset overflow-hidden divide-y" style={{ borderColor: "var(--separator)" }}>
              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  setSettingsModal({ open: true, tab: "car" });
                }}
                className="w-full h-12 px-4 text-sm font-medium text-[var(--label)] flex items-center justify-between hover:bg-[var(--surface-3)] cursor-pointer transition"
                style={{ borderColor: "var(--separator)" }}
              >
                <span className="inline-flex items-center gap-3">
                  <Settings className="h-4 w-4 text-[var(--accent)]" />
                  <span>Edit {activeCar?.nickname || "Car"} &amp; Photo</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--label-3)]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  pushState.clearFeedback();
                  pushState.setSheetOpen(true);
                }}
                className="w-full h-12 px-4 text-sm font-medium text-[var(--label)] flex items-center justify-between hover:bg-[var(--surface-3)] cursor-pointer transition"
                style={{ borderColor: "var(--separator)" }}
              >
                <span className="inline-flex items-center gap-3">
                  <Bell className="h-4 w-4 text-[var(--green)]" />
                  <span>Alerts &amp; App Install</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--label-3)]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  closeMenu();
                  setSettingsModal({ open: true, tab: "family" });
                }}
                className="w-full h-12 px-4 text-sm font-medium text-[var(--label)] flex items-center justify-between hover:bg-[var(--surface-3)] cursor-pointer transition"
                style={{ borderColor: "var(--separator)" }}
              >
                <span className="inline-flex items-center gap-3">
                  <Users className="h-4 w-4 text-[var(--orange)]" />
                  <span>Users &amp; Email Digests</span>
                </span>
                <ChevronRight className="h-4 w-4 text-[var(--label-3)]" />
              </button>
            </div>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="apple-status-bad w-full h-12 rounded-2xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </form>
          </div>
        )}
      </AnimatedSheet>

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
    <div className="min-h-screen bg-[var(--bg)] text-[var(--label)] flex items-center justify-center p-5">
      <div className="max-w-sm w-full apple-card p-6 space-y-4 text-center">
        <div className="apple-status-warn mx-auto h-12 w-12 rounded-2xl flex items-center justify-center">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="text-base font-semibold text-[var(--label)]">
          Email Not Authorized
        </h1>
        <p className="text-xs text-[var(--label-2)] leading-relaxed">
          Signed in as <strong className="text-[var(--label)]">{email}</strong>,
          which isn&apos;t linked to the 3 private accounts (Rareș, Claudiu,
          Mirela).
        </p>
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="apple-btn-secondary w-full h-11 text-xs font-semibold cursor-pointer"
          >
            Sign Out
          </button>
        </form>
      </div>
    </div>
  );
}
