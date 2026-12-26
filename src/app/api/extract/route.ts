import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { normalizePlate, normalizeVin } from "@/lib/format";
import {
  requireAuthorizedMember,
  sanitizeErrorMessage,
  verifySameOrigin,
} from "@/lib/security";
import type { CarRow, ExtractedDocumentDraft } from "@/types/database";

/**
 * Hard $0 Free-Tier Guardrails:
 * 1. Strictly allow only free-tier-eligible models matching Google AI Studio's Free Tier:
 *    - gemini-3.5-flash-lite (primary: 500 RPD / 15 RPM / 250K TPM free)
 *    - gemini-3.6-flash & gemini-3.8-flash (fallback: 20 RPD / 5 RPM / 250K TPM free)
 * 2. Hard daily (15/day) and monthly (150/month) circuit-breaker caps stored in Postgres,
 *    staying far inside Google AI Studio's Free Tier allowance and preventing any accidental spend.
 * 3. Zero thinking budget (thinkingBudget: 0) + capped output tokens (1536) + max image payload check.
 */
const ALLOWED_FREE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
] as const;
const FREE_DAILY_SCAN_LIMIT = 15;
const FREE_MONTHLY_SCAN_LIMIT = 150;
const MAX_BASE64_LENGTH = 7_000_000; // ~5 MB single-file cap
const MAX_TOTAL_BASE64_LENGTH = 10_500_000; // ~7.8 MB combined cap across up to 5 pages
const MAX_SCAN_PAGES = 5;

function startOfUtcDayIso(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  ).toISOString();
}

function startOfUtcMonthIso(): string {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)
  ).toISOString();
}

async function getUsageCounts(
  supabase: Awaited<ReturnType<typeof createClient>>
) {
  const dayStart = startOfUtcDayIso();
  const monthStart = startOfUtcMonthIso();

  const [{ count: dailyCount }, { count: monthlyCount }] = await Promise.all([
    supabase
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", dayStart),
    supabase
      .from("ai_usage_logs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", monthStart),
  ]);

  return {
    dailyUsed: dailyCount ?? 0,
    dailyLimit: FREE_DAILY_SCAN_LIMIT,
    monthlyUsed: monthlyCount ?? 0,
    monthlyLimit: FREE_MONTHLY_SCAN_LIMIT,
  };
}

const EXTRACTION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    record_kind: {
      type: Type.STRING,
      enum: ["compliance", "service"],
      description:
        "Use 'compliance' for ITP, RCA, CASCO, Rovinieta, fire extinguisher, medical kit, or tax documents. Use 'service' for auto service invoices, repair bills, parts receipts, oil change stickers, or deviz service.",
    },
    doc_category: {
      type: Type.STRING,
      enum: [
        "itp",
        "rca",
        "casco",
        "rovinieta",
        "road_kit",
        "service_invoice",
        "registration",
        "other",
      ],
    },
    matched_car_id: {
      type: Type.INTEGER,
      nullable: true,
      description:
        "ID of the matching car from the 3-car garage list based on VIN, license plate, or make/model, or null if uncertain.",
    },
    match_reason: {
      type: Type.STRING,
      description:
        "Short explanation of how the car was matched (e.g., 'Matched VIN ...' or 'Matched plate B-123-ABC').",
    },
    detected_vin: {
      type: Type.STRING,
      description:
        "17-character vehicle identification number (Serie sasiu / VIN) if visible, else empty string.",
    },
    detected_plate: {
      type: Type.STRING,
      description:
        "Romanian or EU registration plate (Nr. inmatriculare, e.g. B-123-ABC) if visible, else empty string.",
    },
    detected_make_model: {
      type: Type.STRING,
      description:
        "Detected vehicle brand & model if visible (e.g. 'Hyundai i30'), else empty string.",
    },
    odometer_km: {
      type: Type.INTEGER,
      nullable: true,
      description:
        "Vehicle mileage in kilometers (Rulaj / Km bord) if present, else null.",
    },
    cost_amount: {
      type: Type.NUMBER,
      description:
        "Total amount paid (with VAT / cu TVA, or insurance premium). 0 if not visible.",
    },
    currency: {
      type: Type.STRING,
      enum: ["RON", "EUR", "USD"],
      description:
        "Currency of cost_amount (Romanian 'lei' or 'RON' -> 'RON').",
    },
    compliance_type: {
      type: Type.STRING,
      enum: [
        "itp",
        "rca",
        "casco",
        "rovinieta",
        "extinguisher",
        "medical_kit",
        "tax",
        "other",
      ],
    },
    title: {
      type: Type.STRING,
      description:
        "SHORT standardized title (2-5 words MAX, NO 'Factură', 'Deviz', 'Evidență', 'Poliță de asigurare', workshop names, or km numbers!). Examples: 'Revizie Ulei & Filtre', 'Revizie & Plăcuțe Frână Față', 'Revizie & Lichid Frână', 'Schimb Anvelope', 'RCA Generali', 'CASCO Generali', 'Certificat ITP', 'Rovinietă CNAIR'.",
    },
    provider: {
      type: Type.STRING,
      description:
        "Insurer name (Groupama, Allianz-Tiriac, Omniasig, Grawe, etc.), CNAIR, or ITP station name.",
    },
    policy_or_series: {
      type: Type.STRING,
      description:
        "Insurance policy series/number, Rovinieta series, or ITP report number.",
    },
    valid_from: {
      type: Type.STRING,
      nullable: true,
      description:
        "Start validity date in YYYY-MM-DD format if visible, else null.",
    },
    expires_at: {
      type: Type.STRING,
      nullable: true,
      description:
        "Expiration / next inspection due date in YYYY-MM-DD format if visible, else null.",
    },
    service_date: {
      type: Type.STRING,
      nullable: true,
      description:
        "Invoice or service execution date in YYYY-MM-DD format if visible, else null.",
    },
    service_type: {
      type: Type.STRING,
      enum: [
        "scheduled",
        "brakes",
        "tires",
        "suspension",
        "timing",
        "battery_electrical",
        "body_paint",
        "repair",
        "other",
      ],
    },
    workshop_name: {
      type: Type.STRING,
      description: "Auto service shop or parts vendor name.",
    },
    invoice_number: {
      type: Type.STRING,
      description: "Invoice / fiscal receipt number.",
    },
    line_items: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          part_code: { type: Type.STRING },
          qty: { type: Type.NUMBER },
          unit_price: { type: Type.NUMBER },
          total: { type: Type.NUMBER },
          category: {
            type: Type.STRING,
            enum: ["part", "fluid", "labor", "other"],
          },
        },
        required: ["name", "total", "category"],
      },
    },
    next_due_km: {
      type: Type.INTEGER,
      nullable: true,
      description:
        "Next recommended service mileage in km if written on invoice/sticker, else null.",
    },
    next_due_date: {
      type: Type.STRING,
      nullable: true,
      description:
        "Next recommended service date in YYYY-MM-DD if written on invoice/sticker, else null.",
    },
    notes: {
      type: Type.STRING,
      description:
        "Important extracted remarks, oil viscosity, tire dimensions, warnings, or technician notes.",
    },
    extracted_text: {
      type: Type.STRING,
      description:
        "Clean, well-formatted plain-text transcript/digest of all important information on the document (issuer, holder, VIN, plate, policy numbers, validity dates, coverages/limits, itemized parts/labor, and totals) since the raw image/PDF is discarded after extraction.",
    },
    confidence: {
      type: Type.NUMBER,
      description: "Extraction confidence from 0.0 to 1.0.",
    },
  },
  required: [
    "record_kind",
    "doc_category",
    "match_reason",
    "detected_vin",
    "detected_plate",
    "detected_make_model",
    "cost_amount",
    "currency",
    "compliance_type",
    "title",
    "provider",
    "policy_or_series",
    "service_type",
    "workshop_name",
    "invoice_number",
    "line_items",
    "notes",
    "extracted_text",
    "confidence",
  ],
};

function addMonthsIso(dateStr: string, months: number): string | null {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split("-").map(Number);
  if (y < 1995 || y > 2050 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

function cleanJsonText(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

function standardizeTitle(draft: ExtractedDocumentDraft): string {
  const raw = (draft.title || "").trim();
  if (draft.record_kind === "compliance") {
    const provider = (draft.provider || "")
      .replace(/\b(S\.?C\.?|S\.?R\.?L\.?|S\.?A\.?|ASIGURARE|REASIGURARE|ROMANIA|ROMÂNIA)\b/gi, "")
      .replace(/\s+/g, " ")
      .trim()
      .split(" ")[0];
    if (draft.compliance_type === "itp") return "Certificat ITP";
    if (draft.compliance_type === "rca") return provider ? `RCA ${provider}` : "Asigurare RCA";
    if (draft.compliance_type === "casco") return provider ? `CASCO ${provider}` : "Asigurare CASCO";
    if (draft.compliance_type === "rovinieta") return "Rovinietă CNAIR";
    if (draft.compliance_type === "extinguisher") return "Stingător Auto";
    if (draft.compliance_type === "medical_kit") return "Trusă Medicală";
    if (draft.compliance_type === "tax") return "Impozit Auto";
  }

  // Strip noisy document prefixes, workshop names, and raw km clutter from service titles
  const cleaned = raw
    .replace(/\b(factură|factura|și|si|deviz|evidență|evidenta|servicii|întreținere|intretinere|comandă|comanda|bon fiscal|obligatorie|hyundai|i30|i40|ioniq)\b/gi, " ")
    .replace(/\b\d{1,3}(?:[.\s]?\d{3})?\s*km\b/gi, " ")
    .replace(/\s*[-–·/]+\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (draft.record_kind === "service") {
    if (!cleaned || cleaned.length < 4 || cleaned.length > 48) {
      const hay = `${raw} ${draft.notes} ${draft.extracted_text}`.toLowerCase();
      const extras: string[] = [];
      if (/pl[ăa]cu[țt]e.*fr[âa]n[ăa]/i.test(hay)) {
        extras.push(/fa[țt][ăa]/i.test(hay) ? "Plăcuțe Frână Față" : "Plăcuțe Frână");
      } else if (/discuri.*fr[âa]n[ăa]/i.test(hay)) {
        extras.push("Discuri Frână");
      }
      if (/lichid.*fr[âa]n[ăa]/i.test(hay)) extras.push("Lichid Frână");
      if (/distribu[țt]ie/i.test(hay)) extras.push("Distribuție");
      if (/baterie|acumulator/i.test(hay)) extras.push("Baterie");
      if (/anvelope/i.test(hay)) extras.push("Anvelope");

      if (draft.service_type === "scheduled") {
        return extras.length > 0
          ? `Revizie & ${extras[0]}`
          : "Revizie Ulei & Filtre";
      }
      if (extras.length > 0) return extras.join(" & ");
      return cleaned.slice(0, 44) || "Lucrare Service";
    }
    return cleaned.slice(0, 48);
  }

  return raw.slice(0, 48) || "Document Auto";
}

function normalizeDraft(draft: ExtractedDocumentDraft): ExtractedDocumentDraft {
  const validFrom = isValidIsoDate(draft.valid_from)
    ? draft.valid_from.slice(0, 10)
    : null;
  let expiresAt = isValidIsoDate(draft.expires_at)
    ? draft.expires_at.slice(0, 10)
    : null;
  const serviceDate = isValidIsoDate(draft.service_date)
    ? draft.service_date.slice(0, 10)
    : null;
  const nextDueDate = isValidIsoDate(draft.next_due_date)
    ? draft.next_due_date.slice(0, 10)
    : null;

  // Swap inverted compliance dates (e.g. if AI flipped start/end)
  let finalValidFrom = validFrom;
  if (finalValidFrom && expiresAt && expiresAt < finalValidFrom) {
    const tmp = finalValidFrom;
    finalValidFrom = expiresAt;
    expiresAt = tmp;
  }

  const odometerKm =
    typeof draft.odometer_km === "number" &&
    Number.isFinite(draft.odometer_km) &&
    draft.odometer_km >= 0 &&
    draft.odometer_km <= 1_500_000
      ? Math.round(draft.odometer_km)
      : null;

  const costAmount =
    typeof draft.cost_amount === "number" &&
    Number.isFinite(draft.cost_amount) &&
    draft.cost_amount >= 0
      ? Math.round(draft.cost_amount * 100) / 100
      : 0;

  const confidence =
    typeof draft.confidence === "number" && Number.isFinite(draft.confidence)
      ? Math.max(0, Math.min(1, draft.confidence))
      : 0.7;

  return {
    ...draft,
    title: standardizeTitle(draft),
    detected_vin: normalizeVin(draft.detected_vin || ""),
    detected_plate: (draft.detected_plate || "").trim().toUpperCase(),
    odometer_km: odometerKm,
    cost_amount: costAmount,
    valid_from: finalValidFrom,
    expires_at: expiresAt,
    service_date: serviceDate,
    next_due_date: nextDueDate,
    line_items: Array.isArray(draft.line_items) ? draft.line_items : [],
    confidence,
  };
}

function classifyGeminiError(err: unknown): {
  status: number;
  code: string;
  message: string;
  retryable: boolean;
} {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === "string"
      ? err
      : String(err ?? "");
  const lower = raw.toLowerCase();

  if (
    lower.includes("503") ||
    lower.includes("unavailable") ||
    lower.includes("high demand") ||
    lower.includes("overloaded") ||
    lower.includes("try again later")
  ) {
    return {
      status: 503,
      code: "AI_BUSY",
      message:
        "The AI scanner is busy right now. Wait a few seconds and tap Try Again — or enter the details manually.",
      retryable: true,
    };
  }

  if (
    lower.includes("429") ||
    lower.includes("resource_exhausted") ||
    lower.includes("rate limit") ||
    lower.includes("quota")
  ) {
    return {
      status: 429,
      code: "AI_RATE_LIMIT",
      message:
        "The free AI scanner hit its temporary limit. Please wait about a minute and tap Try Again, or enter the details manually.",
      retryable: true,
    };
  }

  if (
    lower.includes("timeout") ||
    lower.includes("aborted") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed") ||
    lower.includes("network")
  ) {
    return {
      status: 504,
      code: "AI_TIMEOUT",
      message:
        "The scan took too long because of a slow connection. Please tap Try Again.",
      retryable: true,
    };
  }

  if (
    lower.includes("invalid_argument") ||
    lower.includes("unable to process") ||
    lower.includes("empty response") ||
    lower.includes("json")
  ) {
    return {
      status: 422,
      code: "UNREADABLE_DOC",
      message:
        "We couldn't read this photo clearly. Try a brighter, flat photo without glare — or enter the details manually.",
      retryable: false,
    };
  }

  return {
    status: 500,
    code: "EXTRACT_FAILED",
    message:
      "Something went wrong while reading this document. Please tap Try Again or fill in the details manually.",
    retryable: true,
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("AI request timeout")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function deterministicMatchCar(
  cars: CarRow[],
  detectedVin: string,
  detectedPlate: string,
  aiCarId: number | null,
  fallbackCarId: number | null
): { carId: number | null; reason: string } {
  const cleanVin = normalizeVin(detectedVin);
  if (cleanVin.length >= 11) {
    const byVin = cars.find(
      (c) => normalizeVin(c.vin) !== "" && normalizeVin(c.vin) === cleanVin
    );
    if (byVin) {
      return {
        carId: byVin.id,
        reason: `Matched exact VIN (${cleanVin}) → ${byVin.nickname}`,
      };
    }
  }

  const cleanPlate = normalizePlate(detectedPlate);
  if (cleanPlate.length >= 5) {
    const byPlate = cars.find(
      (c) =>
        normalizePlate(c.license_plate) !== "" &&
        normalizePlate(c.license_plate) === cleanPlate
    );
    if (byPlate) {
      return {
        carId: byPlate.id,
        reason: `Matched license plate (${detectedPlate.toUpperCase()}) → ${byPlate.nickname}`,
      };
    }
  }

  if (aiCarId && cars.some((c) => c.id === aiCarId)) {
    const found = cars.find((c) => c.id === aiCarId)!;
    return {
      carId: found.id,
      reason: `AI matched vehicle details → ${found.nickname}`,
    };
  }

  return {
    carId: fallbackCarId ?? cars[0]?.id ?? null,
    reason:
      cleanVin || cleanPlate
        ? `Detected ${[cleanPlate, cleanVin].filter(Boolean).join(" / ")} — select target car to save & link VIN/plate`
        : "No VIN/plate found on document — defaulted to currently selected car",
  };
}

export async function GET() {
  const supabase = await createClient();
  const auth = await requireAuthorizedMember(supabase);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const quota = await getUsageCounts(supabase);
  return NextResponse.json({
    ...quota,
    model: ALLOWED_FREE_MODELS[0],
  });
}

export async function POST(request: Request) {
  if (!verifySameOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  const startedAt = performance.now();
  try {
    const supabase = await createClient();
    const auth = await requireAuthorizedMember(supabase);
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      base64Data?: string;
      mimeType?: string;
      pages?: Array<{ base64Data?: string; mimeType?: string }>;
      selectedCarId?: number | null;
    };

    const incomingPages = Array.isArray(body.pages) && body.pages.length > 0
      ? body.pages
          .filter((p) => p?.base64Data && p?.mimeType)
          .slice(0, MAX_SCAN_PAGES)
          .map((p) => ({
            base64Data: String(p.base64Data),
            mimeType: String(p.mimeType),
          }))
      : body.base64Data && body.mimeType
      ? [{ base64Data: body.base64Data, mimeType: body.mimeType }]
      : [];

    if (incomingPages.length === 0) {
      return NextResponse.json(
        { error: "Please attach at least one photo or PDF page to scan." },
        { status: 400 }
      );
    }

    const totalBase64Length = incomingPages.reduce(
      (sum, p) => sum + p.base64Data.length,
      0
    );
    if (
      incomingPages.some((p) => p.base64Data.length > MAX_BASE64_LENGTH) ||
      totalBase64Length > MAX_TOTAL_BASE64_LENGTH
    ) {
      return NextResponse.json(
        {
          error:
            "Attached pages exceed the free-tier size limit. Try fewer pages or clearer phone photos instead of huge PDFs.",
        },
        { status: 413 }
      );
    }

    // Check database-enforced $0 Free-Tier Quota Shield BEFORE calling Gemini
    const quota = await getUsageCounts(supabase);
    if (
      quota.dailyUsed >= quota.dailyLimit ||
      quota.monthlyUsed >= quota.monthlyLimit
    ) {
      metric("ai.document_extract", 1, { outcome: "quota_shield_blocked" });
      return NextResponse.json(
        {
          error: `Free-Tier Quota Shield reached (${quota.dailyUsed}/${quota.dailyLimit} today, ${quota.monthlyUsed}/${quota.monthlyLimit} this month) to guarantee $0 API spend. You can enter the fields manually below or scan tomorrow.`,
          code: "FREE_QUOTA_SHIELD",
          quota,
        },
        { status: 429 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      metric("ai.document_extract", 1, { outcome: "missing_api_key" });
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured yet. Add your free Google AI Studio key, or fill the fields manually below.",
          code: "MISSING_GEMINI_KEY",
        },
        { status: 503 }
      );
    }

    const { data: cars, error: carsError } = await supabase
      .from("cars")
      .select("*")
      .order("id", { ascending: true });

    if (carsError) throw carsError;

    const garageSummary = (cars ?? []).map((c) => ({
      id: c.id,
      nickname: c.nickname,
      make: c.make,
      model: c.model,
      year: c.year,
      license_plate: c.license_plate,
      vin: c.vin,
      current_km: c.current_km,
    }));

    // Strict allowlist: never permit Pro or paid-only models even if GEMINI_MODEL is misconfigured
    const envModel = process.env.GEMINI_MODEL?.trim();
    const candidateModels = Array.from(
      new Set([
        ...(envModel &&
        (ALLOWED_FREE_MODELS as readonly string[]).includes(envModel)
          ? [envModel]
          : []),
        ...ALLOWED_FREE_MODELS,
      ])
    );

    const ai = new GoogleGenAI({ apiKey });

    const isMultiPage = incomingPages.length > 1;
    const systemInstruction = `You are an expert Romanian & European automotive document extractor for Miracol AutoLog AI (3 cars managed by Rareș, Claudiu, and Mirela).
Analyze the uploaded ${
      isMultiPage
        ? `${incomingPages.length} consecutive pages of ONE single document`
        : "photo or PDF"
    } (Romanian factura/deviz service auto, bon fiscal, polita asigurare RCA, CASCO, certificat ITP / anexa RAR, Rovinieta CNAIR, talon / certificat de inmatriculare).
Rules:
1. Extract dates strictly as YYYY-MM-DD (Romanian documents use DD.MM.YYYY or DD/MM/YYYY — convert 28.12.2026 to 2026-12-28!).
2. Convert Romanian currency labels ('lei', 'LEI', 'RON') to 'RON'. Use the final grand total WITH VAT ('Total de plata cu TVA' / 'Prima totala') across all pages — do NOT double-count subtotals carried across page breaks.
3. Extract exact 17-char VIN ('Serie sasiu' / 'Nr. identificare') and Romanian license plate ('Nr. inmatriculare', e.g. 'B 123 ABC' -> 'B-123-ABC').
4. Combine ALL line items (parts, fluids, labor) from every page into one unified line_items array without duplicating repeated page headers.
5. Match against this 3-car garage list if VIN, license plate, or make/model corresponds:
${JSON.stringify(garageSummary, null, 2)}
6. Because we do NOT store the raw image/PDF files, populate extracted_text with a comprehensive, clean text transcript combining all key details from every page (issuer, policy/invoice numbers, dates, coverages, inspector station, parts/codes, labor, and grand total).`;

    let rawText: string | undefined;
    let usedModel: string = ALLOWED_FREE_MODELS[0];
    let promptTokens = 0;
    let outputTokens = 0;
    let lastError: unknown;

    const pageParts = incomingPages.map((page) => ({
      inlineData: {
        mimeType: page.mimeType,
        data: page.base64Data,
      },
    }));

    for (const modelName of candidateModels) {
      // Retry each free model once on transient 503/429/timeout spikes before falling back
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await withTimeout(
            ai.models.generateContent({
              model: modelName,
              contents: [
                {
                  role: "user",
                  parts: [
                    ...pageParts,
                    {
                      text: isMultiPage
                        ? `These ${incomingPages.length} attachments are pages of ONE single automotive document. Combine all information, line items, dates, and final total into one single structured JSON object.`
                        : "Extract all structured vehicle, compliance expiration, service invoice fields, and a full text summary from this document.",
                    },
                  ],
                },
              ],
              config: {
                systemInstruction,
                temperature: 0.1,
                maxOutputTokens: isMultiPage ? 2560 : 1536,
                thinkingConfig: { thinkingBudget: 0 },
                responseMimeType: "application/json",
                responseSchema: EXTRACTION_SCHEMA,
              },
            }),
            isMultiPage ? 30_000 : 22_000
          );
          if (response.text) {
            rawText = response.text;
            usedModel = modelName;
            promptTokens = response.usageMetadata?.promptTokenCount ?? 0;
            outputTokens = response.usageMetadata?.candidatesTokenCount ?? 0;
            break;
          }
          lastError = new Error("Gemini returned an empty response");
        } catch (err) {
          lastError = err;
          const info = classifyGeminiError(err);
          if (!info.retryable || attempt === 1) {
            break;
          }
          await sleep(650 + Math.floor(Math.random() * 550));
        }
      }
      if (rawText) break;
    }

    if (!rawText) {
      const friendly = classifyGeminiError(lastError);
      metric("ai.document_extract", 1, { outcome: friendly.code.toLowerCase() });
      return NextResponse.json(
        {
          error: friendly.message,
          code: friendly.code,
          retryable: friendly.retryable,
        },
        { status: friendly.status }
      );
    }

    await supabase.from("ai_usage_logs").insert({
      user_id: auth.userId,
      model: usedModel,
      prompt_tokens: promptTokens,
      output_tokens: outputTokens,
    });

    const parsed = normalizeDraft(
      JSON.parse(cleanJsonText(rawText)) as ExtractedDocumentDraft
    );
    const match = deterministicMatchCar(
      cars ?? [],
      parsed.detected_vin,
      parsed.detected_plate,
      parsed.matched_car_id,
      body.selectedCarId ?? null
    );

    parsed.matched_car_id = match.carId;
    parsed.match_reason = match.reason;

    if (parsed.record_kind === "service" && parsed.service_type === "scheduled") {
      const targetCar = (cars ?? []).find((c) => c.id === parsed.matched_car_id);
      if (targetCar) {
        // Always respect the user's configured car service interval (e.g. 10,000 km instead of a generic 15,000 km sticker)
        if (parsed.odometer_km && parsed.odometer_km > 0) {
          parsed.next_due_km = parsed.odometer_km + targetCar.service_interval_km;
        }
        const baseDate =
          parsed.service_date || new Date().toISOString().slice(0, 10);
        parsed.next_due_date = addMonthsIso(
          baseDate,
          targetCar.service_interval_months
        );
      }
    }

    metric("ai.document_extract", 1, {
      outcome: "success",
      doc_category: parsed.doc_category || "other",
    });

    return NextResponse.json({
      draft: parsed,
      quota: {
        dailyUsed: quota.dailyUsed + 1,
        dailyLimit: quota.dailyLimit,
        monthlyUsed: quota.monthlyUsed + 1,
        monthlyLimit: quota.monthlyLimit,
      },
    });
  } catch (err) {
    const friendly = classifyGeminiError(err);
    metric("ai.document_extract", 1, { outcome: friendly.code.toLowerCase() });
    return NextResponse.json(
      {
        error: sanitizeErrorMessage(new Error(friendly.message), friendly.message),
        code: friendly.code,
        retryable: friendly.retryable,
      },
      { status: friendly.status }
    );
  } finally {
    metric("ai.document_extract.duration_ms", performance.now() - startedAt);
  }
}
