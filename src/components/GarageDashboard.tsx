"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileCheck2,
  FileText,
  Fuel,
  Gauge,
  LogOut,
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
} from "@/lib/format";
import { ScannerModal } from "@/components/ScannerModal";
import { CarSettingsModal } from "@/components/CarSettingsModal";
import {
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
    let extraEur = 0;

    for (const s of serviceRecords) {
      if (!scopedCarIds.has(s.car_id)) continue;
      if (s.currency === "EUR") extraEur += Number(s.total_cost || 0);
      else serviceRon += Number(s.total_cost || 0);
    }

    for (const c of complianceItems) {
      if (!scopedCarIds.has(c.car_id)) continue;
      if (c.currency === "EUR") extraEur += Number(c.cost_amount || 0);
      else complianceRon += Number(c.cost_amount || 0);
    }

    let nextDueKm: number | null = null;
    let nextDueDate: string | null = null;
    if (activeCar) {
      const carServices = serviceRecords.filter((s) => s.car_id === activeCar.id);
      for (const s of carServices) {
        if (s.next_due_km && (!nextDueKm || s.next_due_km > nextDueKm)) {
          nextDueKm = s.next_due_km;
        }
        if (s.next_due_date && (!nextDueDate || s.next_due_date > nextDueDate)) {
          nextDueDate = s.next_due_date;
        }
      }
    }

    return {
      totalRon: serviceRon + complianceRon,
      serviceRon,
      complianceRon,
      extraEur,
      nextDueKm,
      nextDueDate,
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

  const pushState = useBrowserNotifications(
    currentMember.id,
    useMemo(
      () =>
        urgentFleetAlerts.map((a) => ({
          id: a.id,
          carNickname: a.car.nickname,
          title: a.title,
          days: a.days,
        })),
      [urgentFleetAlerts]
    )
  );

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-24">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            "radial-gradient(720px 340px at 15% -5%, rgba(56,189,248,0.09), transparent 70%), radial-gradient(620px 320px at 88% 4%, rgba(52,211,153,0.07), transparent 70%)",
        }}
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              <Car className="h-4 w-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm tracking-tight">
                  Miracol AutoLog AI
                </span>
                <span className="hidden sm:inline-flex text-[11px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300">
                  {currentMember.display_name}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">{userEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setScannerState({ open: true, mode: "scan" })}
              className="h-9 px-3.5 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 shadow cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-600" />
              <span>Scan Receipt / RCA / ITP</span>
            </button>

            <BrowserPushHeaderButton state={pushState} />

            <button
              type="button"
              onClick={() => setSettingsModal({ open: true, tab: "family" })}
              title="Users & Email Alerts (Rareș · Claudiu · Mirela)"
              className="h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-sky-400" />
              <span className="hidden md:inline">Users &amp; Alerts</span>
            </button>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                title="Sign out"
                className="h-9 w-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6 pt-6 space-y-6">
        <BrowserNotificationPopup state={pushState} />

        {urgentFleetAlerts.length > 0 && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-amber-200 uppercase tracking-wider">
                  Upcoming Garage Expirations ({urgentFleetAlerts.length})
                </p>
                <div className="flex flex-wrap gap-2">
                  {urgentFleetAlerts.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setSelectedView(a.car.id)}
                      className="text-xs px-2.5 py-1 rounded-lg bg-zinc-950/80 border border-amber-500/30 text-zinc-200 hover:border-amber-400 cursor-pointer"
                    >
                      <strong>{a.car.nickname}:</strong> {a.title} ·{" "}
                      <span className="text-amber-300 font-mono">
                        {a.days < 0
                          ? `Expired ${Math.abs(a.days)}d ago`
                          : a.days === 0
                          ? "Today!"
                          : `${a.days}d left`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3-Car Switcher with Car Avatars + All-Fleet Tab */}
        <section aria-label="Family cars switcher">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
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
                  className={`text-left rounded-2xl p-3 border transition cursor-pointer ${
                    isSelected
                      ? "bg-zinc-900 border-sky-400/70 shadow-lg"
                      : "bg-zinc-900/50 border-zinc-800/90 hover:bg-zinc-900 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center gap-2.5 mb-2">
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
                        <span className="font-semibold text-sm truncate">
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

                  <div className="flex items-center justify-between text-[11px] text-zinc-500">
                    <span className="font-mono text-zinc-300">
                      {formatKm(c.current_km)}
                    </span>
                    {isMyDefault ? (
                      <span className="text-[10px] font-mono text-sky-400 shrink-0">
                        {currentMember.display_name} · Default
                      </span>
                    ) : ownerMember ? (
                      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                        {ownerMember.display_name}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setSelectedView("fleet")}
              className={`text-left rounded-2xl p-3.5 border transition cursor-pointer flex flex-col justify-between ${
                selectedView === "fleet"
                  ? "bg-zinc-900 border-sky-400/70 shadow-lg"
                  : "bg-zinc-900/40 border-zinc-800/90 hover:bg-zinc-900 hover:border-zinc-700"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">All 3 Cars</span>
                <Users className="h-4 w-4 text-sky-400" />
              </div>
              <p className="text-xs text-zinc-400 my-1">
                Combined 3-car history &amp; total costs
              </p>
              <span className="text-[11px] font-mono text-zinc-500">
                {serviceRecords.length + complianceItems.length} total records
              </span>
            </button>
          </div>
        </section>

        {/* Active Car Hero with Avatar Photo & Compliance Cards */}
        {selectedView !== "fleet" && activeCar && (
          <>
            <section className="rounded-2xl bg-zinc-900/80 border border-zinc-800/90 p-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <button
                    type="button"
                    onClick={() =>
                      setSettingsModal({ open: true, tab: "car" })
                    }
                    title="Upload or change car photo"
                    className="group relative h-20 w-28 sm:h-22 sm:w-32 rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    {carAvatarUrls[activeCar.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={carAvatarUrls[activeCar.id]}
                        alt={activeCar.nickname}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-1 text-zinc-500">
                        <Car
                          className="h-6 w-6"
                          style={{ color: activeCar.accent_color || "#38bdf8" }}
                        />
                        <span className="text-[10px] font-mono">+ Photo</span>
                      </div>
                    )}
                    <span className="absolute inset-0 bg-black/55 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-[11px] font-medium text-white gap-1">
                      <Camera className="h-3.5 w-3.5" /> Photo
                    </span>
                  </button>

                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="inline-flex items-center rounded-lg overflow-hidden border border-zinc-700 font-mono text-xs font-bold">
                        <span className="bg-blue-700 text-white px-1.5 py-1 text-[10px]">
                          RO
                        </span>
                        <span className="bg-zinc-950 text-zinc-100 px-2.5 py-1 tracking-wider">
                          {activeCar.license_plate || "SET-PLATE"}
                        </span>
                      </span>
                      <h1 className="text-xl font-bold tracking-tight truncate">
                        {activeCar.nickname}
                        {activeCar.make &&
                          activeCar.make !== "Configure Make" && (
                            <span className="text-zinc-400 font-normal">
                              {" "}
                              · {activeCar.make} {activeCar.model}{" "}
                              {activeCar.year ?? ""}
                            </span>
                          )}
                      </h1>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                      {activeCar.vin ? (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(activeCar.vin);
                            setCopiedVin(true);
                            setTimeout(() => setCopiedVin(false), 1800);
                          }}
                          className="inline-flex items-center gap-1.5 font-mono text-zinc-300 hover:text-sky-300 cursor-pointer"
                          title="Copy VIN"
                        >
                          <span>VIN: {activeCar.vin}</span>
                          {copiedVin ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5 text-zinc-500" />
                          )}
                        </button>
                      ) : (
                        <span className="text-amber-300/90">
                          VIN not set yet (scan RCA/ITP or click Edit Car)
                        </span>
                      )}

                      <span>·</span>
                      <span className="capitalize inline-flex items-center gap-1">
                        <Fuel className="h-3.5 w-3.5 text-zinc-500" />
                        {activeCar.fuel_type}
                      </span>
                      {activeCar.oil_spec && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            Oil: {activeCar.oil_spec}
                          </span>
                        </>
                      )}
                      {activeCar.tire_size && (
                        <>
                          <span>·</span>
                          <span className="font-mono">
                            Tires: {activeCar.tire_size}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {editingKm ? (
                    <div className="inline-flex items-center gap-1.5 bg-zinc-950 border border-zinc-700 rounded-xl p-1">
                      <input
                        type="number"
                        value={kmInput}
                        onChange={(e) => setKmInput(e.target.value)}
                        className="w-28 bg-transparent px-2.5 py-1 text-xs font-mono focus:outline-none"
                        placeholder="km"
                      />
                      <button
                        type="button"
                        onClick={saveQuickKm}
                        className="px-2.5 py-1 rounded-lg bg-sky-500 text-zinc-950 text-xs font-semibold cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setKmInput(String(activeCar.current_km || 0));
                        setEditingKm(true);
                      }}
                      className="h-9 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-mono inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Gauge className="h-3.5 w-3.5 text-sky-400" />
                      <span>{formatKm(activeCar.current_km)}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setSettingsModal({ open: true, tab: "car" })
                    }
                    className="h-9 px-3 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="h-3.5 w-3.5 text-zinc-400" />
                    <span>Edit Car &amp; Photo</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 4 Core Compliance Cards: ITP, RCA, Rovinieta, CASCO */}
            <section aria-label="Compliance & Expirations" className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-mono uppercase tracking-wider text-zinc-400">
                  Active Legal Documents &amp; Expirations (Romania)
                </h2>
                <button
                  type="button"
                  onClick={() =>
                    setScannerState({
                      open: true,
                      mode: "manual_compliance",
                    })
                  }
                  className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Extinguisher / Kit / Tax
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                      className={`rounded-2xl bg-zinc-900/80 border ${tone.cardBorderClass} p-4 flex flex-col justify-between gap-3`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <span className="text-sm font-semibold">
                            {meta.shortLabel}
                          </span>
                          <span
                            className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${tone.pillClass}`}
                          >
                            {tone.label}
                          </span>
                        </div>

                        {activeItem ? (
                          <div className="space-y-1 text-xs">
                            <p className="text-zinc-200 font-medium truncate">
                              {activeItem.provider || activeItem.title}
                            </p>
                            <p className="text-zinc-400">
                              Expires:{" "}
                              <strong className="text-zinc-200 font-mono">
                                {formatDateRo(activeItem.expires_at)}
                              </strong>
                            </p>
                            {activeItem.policy_or_series && (
                              <p className="text-[11px] font-mono text-zinc-500 truncate">
                                #{activeItem.policy_or_series}
                              </p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs text-zinc-500">
                            {meta.description}. Scan photo/PDF to extract &amp;
                            track expiry.
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-800/80 text-xs">
                        <span className="text-[11px] font-mono text-zinc-400">
                          {activeItem && activeItem.cost_amount > 0
                            ? formatMoney(
                                activeItem.cost_amount,
                                activeItem.currency
                              )
                            : "Text-only"}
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
                          className="text-sky-400 hover:text-sky-300 font-medium cursor-pointer"
                        >
                          {activeItem ? "Renew →" : "+ Scan"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {Array.from(activeComplianceByCar.values()).filter(
                (i) =>
                  !CORE_COMPLIANCE_TYPES.includes(i.item_type as ComplianceType)
              ).length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {Array.from(activeComplianceByCar.values())
                    .filter(
                      (i) =>
                        !CORE_COMPLIANCE_TYPES.includes(
                          i.item_type as ComplianceType
                        )
                    )
                    .map((extra) => {
                      const d = daysUntil(extra.expires_at);
                      const t = expiryTone(d);
                      const m =
                        COMPLIANCE_META[extra.item_type as ComplianceType] ??
                        COMPLIANCE_META.other;
                      return (
                        <div
                          key={extra.id}
                          className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 border border-zinc-800 px-3 py-1.5 text-xs"
                        >
                          <span className="font-medium">{m.shortLabel}:</span>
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

        {/* Cost & Maintenance Analytics Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
              <span>Total Tracked Spend</span>
              <Wallet className="h-4 w-4 text-sky-400" />
            </div>
            <p className="text-lg font-bold font-mono">
              {formatMoney(stats.totalRon, "RON")}
            </p>
            {stats.extraEur > 0 && (
              <p className="text-[11px] font-mono text-zinc-400">
                + {formatMoney(stats.extraEur, "EUR")}
              </p>
            )}
          </div>

          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
              <span>Service &amp; Repairs</span>
              <Wrench className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="text-lg font-bold font-mono">
              {formatMoney(stats.serviceRon, "RON")}
            </p>
            <p className="text-[11px] text-zinc-500">
              Parts, oil, filters &amp; workshop labor
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
              <span>RCA, ITP &amp; Taxes</span>
              <ShieldCheck className="h-4 w-4 text-amber-400" />
            </div>
            <p className="text-lg font-bold font-mono">
              {formatMoney(stats.complianceRon, "RON")}
            </p>
            <p className="text-[11px] text-zinc-500">
              Insurance policies, RAR &amp; Rovinietă
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400 mb-1">
              <span>Next Scheduled Revision</span>
              <Calendar className="h-4 w-4 text-violet-400" />
            </div>
            {selectedView !== "fleet" &&
            activeCar &&
            (stats.nextDueKm || stats.nextDueDate) ? (
              <div>
                <p className="text-sm font-bold font-mono text-zinc-100">
                  {stats.nextDueKm ? formatKm(stats.nextDueKm) : "—"}
                </p>
                <p className="text-[11px] text-zinc-400">
                  {stats.nextDueKm && activeCar.current_km
                    ? `${new Intl.NumberFormat("ro-RO").format(
                        stats.nextDueKm - activeCar.current_km
                      )} km left`
                    : ""}{" "}
                  {stats.nextDueDate
                    ? `· ${formatDateRo(stats.nextDueDate)}`
                    : ""}
                </p>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 mt-1">
                Scan a scheduled oil/filter invoice to auto-calculate next due
                km &amp; date.
              </p>
            )}
          </div>
        </section>

        {/* Full Chronological Service & Compliance History */}
        <section className="rounded-2xl bg-zinc-900/75 border border-zinc-800/90 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">
                {selectedView === "fleet"
                  ? "Complete 3-Car History"
                  : `${activeCar?.nickname} — Service & Document History`}
              </h2>
              <p className="text-xs text-zinc-400">
                Full chronological text log of invoices, replaced parts, mileage
                &amp; renewed policies
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setScannerState({ open: true, mode: "manual_service" })
                }
                className="h-8 px-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Log Service</span>
              </button>
              <button
                type="button"
                onClick={() => setScannerState({ open: true, mode: "scan" })}
                className="h-8 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Scan Receipt</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5 justify-between">
            <div className="inline-flex p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs self-start">
              {(
                [
                  ["all", "All Entries"],
                  ["service", "Service & Parts"],
                  ["compliance", "ITP / RCA / Docs"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setHistoryFilter(key)}
                  className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                    historyFilter === key
                      ? "bg-zinc-800 text-white"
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
                placeholder="Search oil, brakes, part, insurer…"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {timeline.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 py-12 px-4 text-center space-y-2">
              <FileCheck2 className="h-8 w-8 text-zinc-600 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">
                No history entries match yet
              </p>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Click &ldquo;Scan Receipt / RCA / ITP&rdquo; at the top to snap
                a service invoice photo or insurance PDF — Gemini extracts all
                text &amp; dates straight into your car&apos;s timeline.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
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
                      className="rounded-xl bg-zinc-950/90 border border-zinc-800/90 p-4 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {selectedView === "fleet" && (
                              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200">
                                {entry.car.nickname}
                              </span>
                            )}
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${cat.badgeClass}`}
                            >
                              {cat.label}
                            </span>
                            <span className="text-sm font-semibold text-zinc-100">
                              {s.title}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2.5 text-xs text-zinc-400">
                            <span className="font-mono">
                              {formatDateRo(s.service_date)}
                            </span>
                            {s.odometer_km > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-mono text-zinc-300">
                                  {formatKm(s.odometer_km)}
                                </span>
                              </>
                            )}
                            {s.workshop_name && (
                              <>
                                <span>·</span>
                                <span>{s.workshop_name}</span>
                              </>
                            )}
                            {s.invoice_number && (
                              <>
                                <span>·</span>
                                <span className="font-mono text-[11px]">
                                  #{s.invoice_number}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <span className="text-sm font-bold font-mono text-zinc-100">
                            {formatMoney(s.total_cost, s.currency)}
                          </span>

                          {hasDetails && (
                            <button
                              type="button"
                              onClick={() => toggleExpanded(entryKey)}
                              className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-zinc-300 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="h-3.5 w-3.5 text-sky-400" />
                              <span>
                                {items.length > 0
                                  ? `${items.length} items`
                                  : "Text"}
                              </span>
                              {expanded ? (
                                <ChevronUp className="h-3.5 w-3.5" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" />
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => deleteRecord("service", s.id)}
                            className="h-8 w-8 rounded-lg hover:bg-zinc-900 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer"
                            title="Delete record"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      {s.notes && (
                        <p className="text-xs text-zinc-400 bg-zinc-900/70 rounded-lg px-3 py-2 border border-zinc-800/70">
                          {s.notes}
                        </p>
                      )}

                      {expanded && (
                        <div className="space-y-2.5">
                          {items.length > 0 && (
                            <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 overflow-hidden">
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="border-b border-zinc-800 text-zinc-400 text-left">
                                    <th className="py-2 px-3">
                                      Part / Operation
                                    </th>
                                    <th className="py-2 px-3">Category</th>
                                    <th className="py-2 px-3 text-right">
                                      Amount
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {items.map((it, idx) => (
                                    <tr
                                      key={idx}
                                      className="border-b border-zinc-800/60 last:border-none"
                                    >
                                      <td className="py-2 px-3 text-zinc-200">
                                        {it.name}
                                        {it.part_code ? (
                                          <span className="ml-2 font-mono text-[11px] text-zinc-500">
                                            [{it.part_code}]
                                          </span>
                                        ) : null}
                                      </td>
                                      <td className="py-2 px-3 capitalize text-zinc-400">
                                        {it.category || "part"}
                                      </td>
                                      <td className="py-2 px-3 text-right font-mono text-zinc-200">
                                        {formatMoney(it.total ?? 0, s.currency)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {s.extracted_text && (
                            <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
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
                    className="rounded-xl bg-zinc-950/90 border border-zinc-800/90 p-4 space-y-2.5"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {selectedView === "fleet" && (
                            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200">
                              {entry.car.nickname}
                            </span>
                          )}
                          <span className="text-[11px] font-mono uppercase px-2 py-0.5 rounded-full bg-zinc-900 border border-zinc-700 text-zinc-200">
                            {meta.shortLabel}
                          </span>
                          <span className="text-sm font-semibold text-zinc-100">
                            {c.title}
                          </span>
                          {c.is_active ? (
                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${tone.pillClass}`}
                            >
                              Active · {tone.label}
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-900 text-zinc-500 border border-zinc-800">
                              Archived
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                          <span>
                            Expires:{" "}
                            <strong className="font-mono text-zinc-300">
                              {formatDateRo(c.expires_at)}
                            </strong>
                          </span>
                          {c.provider && (
                            <>
                              <span>·</span>
                              <span>{c.provider}</span>
                            </>
                          )}
                          {c.policy_or_series && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-[11px]">
                                #{c.policy_or_series}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center">
                        {c.cost_amount > 0 && (
                          <span className="text-sm font-bold font-mono text-zinc-100">
                            {formatMoney(c.cost_amount, c.currency)}
                          </span>
                        )}
                        {c.extracted_text && (
                          <button
                            type="button"
                            onClick={() => toggleExpanded(entryKey)}
                            className="h-8 px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs text-sky-400 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="h-3.5 w-3.5" />
                            <span>Extracted Text</span>
                            {expanded ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteRecord("compliance", c.id)}
                          className="h-8 w-8 rounded-lg hover:bg-zinc-900 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer"
                          title="Delete record"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {expanded && c.extracted_text && (
                      <pre className="whitespace-pre-wrap text-[11px] font-mono text-zinc-300 bg-zinc-900/80 border border-zinc-800 rounded-xl p-3">
                        {c.extracted_text}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <button
        type="button"
        onClick={() => setScannerState({ open: true, mode: "scan" })}
        className="sm:hidden fixed bottom-5 right-5 z-40 h-13 px-4 rounded-2xl bg-sky-400 text-zinc-950 font-semibold text-xs shadow-2xl inline-flex items-center gap-2 cursor-pointer"
      >
        <Camera className="h-4 w-4" />
        <span>Scan Receipt / RCA</span>
      </button>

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
