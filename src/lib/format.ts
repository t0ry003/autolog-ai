import type { ComplianceType, ServiceCategory } from "@/types/database";

export const COMPLIANCE_META: Record<
  ComplianceType,
  { label: string; shortLabel: string; description: string; defaultMonths: number }
> = {
  itp: {
    label: "ITP (Inspecția Tehnică Periodică)",
    shortLabel: "ITP",
    description: "RAR / Stație ITP periodic technical inspection",
    defaultMonths: 12,
  },
  rca: {
    label: "Asigurare RCA",
    shortLabel: "RCA",
    description: "Mandatory civil liability motor insurance",
    defaultMonths: 12,
  },
  rovinieta: {
    label: "Rovinietă CNAIR",
    shortLabel: "Rovinietă",
    description: "Romanian national road vignette",
    defaultMonths: 12,
  },
  casco: {
    label: "Asigurare CASCO",
    shortLabel: "CASCO",
    description: "Comprehensive hull & damage policy",
    defaultMonths: 12,
  },
  extinguisher: {
    label: "Stingător Auto",
    shortLabel: "Stingător",
    description: "In-car fire extinguisher expiry",
    defaultMonths: 24,
  },
  medical_kit: {
    label: "Trusă Medicală",
    shortLabel: "Trusă Medicală",
    description: "DIN 13164 homologated first-aid kit",
    defaultMonths: 48,
  },
  tax: {
    label: "Impozit Auto",
    shortLabel: "Impozit",
    description: "Annual local vehicle tax",
    defaultMonths: 12,
  },
  other: {
    label: "Alt Document",
    shortLabel: "Document",
    description: "Parking permit, assistance, or custom permit",
    defaultMonths: 12,
  },
};

export const CORE_COMPLIANCE_TYPES: ComplianceType[] = [
  "itp",
  "rca",
  "rovinieta",
  "casco",
];

export const SERVICE_CATEGORY_META: Record<
  ServiceCategory,
  { label: string; badgeClass: string }
> = {
  scheduled: {
    label: "Revizie (Ulei & Filtre)",
    badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  },
  brakes: {
    label: "Frâne (Plăcuțe / Discuri)",
    badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  },
  tires: {
    label: "Anvelope / Geometrie",
    badgeClass: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  },
  suspension: {
    label: "Suspensie / Direcție",
    badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  },
  timing: {
    label: "Distribuție / Transmisie",
    badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  },
  battery_electrical: {
    label: "Baterie / Electrică",
    badgeClass: "bg-yellow-500/15 text-yellow-300 border-yellow-500/30",
  },
  body_paint: {
    label: "Tinichigerie / Vopsitorie",
    badgeClass: "bg-pink-500/15 text-pink-300 border-pink-500/30",
  },
  repair: {
    label: "Reparație Mecanică",
    badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  },
  other: {
    label: "Alte Lucrări",
    badgeClass: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  },
};

export function normalizePlate(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function normalizeVin(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.replace(/[^A-Za-z0-9]/g, "").toUpperCase();
}

export function daysUntil(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

export function expiryTone(days: number | null): {
  status: "missing" | "expired" | "urgent" | "soon" | "valid";
  label: string;
  pillClass: string;
  cardBorderClass: string;
} {
  if (days === null) {
    return {
      status: "missing",
      label: "Not set",
      pillClass: "bg-zinc-800 text-zinc-400 border-zinc-700",
      cardBorderClass: "border-zinc-800/90",
    };
  }
  if (days < 0) {
    return {
      status: "expired",
      label: `Expired ${Math.abs(days)}d ago`,
      pillClass: "bg-red-500/15 text-red-300 border-red-500/40",
      cardBorderClass: "border-red-500/45",
    };
  }
  if (days === 0) {
    return {
      status: "expired",
      label: "Expires today!",
      pillClass: "bg-red-500/20 text-red-200 border-red-500/50",
      cardBorderClass: "border-red-500/50",
    };
  }
  if (days <= 14) {
    return {
      status: "urgent",
      label: `${days}d left`,
      pillClass: "bg-amber-500/20 text-amber-200 border-amber-500/45",
      cardBorderClass: "border-amber-500/40",
    };
  }
  if (days <= 30) {
    return {
      status: "soon",
      label: `${days}d left`,
      pillClass: "bg-yellow-500/15 text-yellow-200 border-yellow-500/35",
      cardBorderClass: "border-yellow-500/30",
    };
  }
  return {
    status: "valid",
    label: `${days}d left`,
    pillClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    cardBorderClass: "border-zinc-800/90",
  };
}

export function formatMoney(amount: number | null | undefined, currency = "RON"): string {
  const val = Number(amount || 0);
  return new Intl.NumberFormat("ro-RO", {
    style: "currency",
    currency: currency === "EUR" || currency === "USD" ? currency : "RON",
    maximumFractionDigits: 2,
  }).format(val);
}

export function formatKm(km: number | null | undefined): string {
  if (km === null || km === undefined) return "—";
  return `${new Intl.NumberFormat("ro-RO").format(km)} km`;
}

export function formatDateRo(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("ro-RO", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/** Shorten verbose Romanian legal insurer strings for clean, un-truncated UI display */
export function formatProviderShort(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/\b(S\.?C\.?|S\.?R\.?L\.?|S\.?A\.?)\b/gi, "")
    .replace(/\bASIGURARE\s*[-–]?\s*REASIGURARE\b/gi, "")
    .replace(/\bREASIGURARE\b/gi, "")
    .replace(/^[.\s,-]+|[.\s,-]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
