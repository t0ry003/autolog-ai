import { NextResponse } from "next/server";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { metric } from "@vercel/functions";
import { createClient } from "@/lib/supabase/server";
import { normalizePlate, normalizeVin } from "@/lib/format";
import type { CarRow, ExtractedDocumentDraft } from "@/types/database";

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
        "ID of the matching car from the family garage list based on VIN, license plate, or make/model, or null if uncertain.",
    },
    match_reason: {
      type: Type.STRING,
      description: "Short explanation of how the car was matched (e.g., 'Matched VIN ...' or 'Matched plate AG-01-RCO').",
    },
    detected_vin: {
      type: Type.STRING,
      description: "17-character vehicle identification number (Serie sasiu / VIN) if visible, else empty string.",
    },
    detected_plate: {
      type: Type.STRING,
      description: "Romanian or EU registration plate (Nr. inmatriculare, e.g. AG-28-ABC) if visible, else empty string.",
    },
    detected_make_model: {
      type: Type.STRING,
      description: "Detected vehicle brand & model if visible (e.g. 'Volkswagen Golf 7'), else empty string.",
    },
    odometer_km: {
      type: Type.INTEGER,
      nullable: true,
      description: "Vehicle mileage in kilometers (Rulaj / Km bord) if present, else null.",
    },
    cost_amount: {
      type: Type.NUMBER,
      description: "Total amount paid (with VAT / cu TVA, or insurance premium). 0 if not visible.",
    },
    currency: {
      type: Type.STRING,
      enum: ["RON", "EUR", "USD"],
      description: "Currency of cost_amount (Romanian 'lei' or 'RON' -> 'RON').",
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
        "Concise human-readable title in Romanian or English, e.g. 'Poliță RCA Groupama', 'Certificat ITP Stație RAR', 'Revizie Ulei + Filtre'.",
    },
    provider: {
      type: Type.STRING,
      description: "Insurer name (Groupama, Allianz-Tiriac, Omniasig, Grawe, etc.), CNAIR, or ITP station name.",
    },
    policy_or_series: {
      type: Type.STRING,
      description: "Insurance policy series/number, Rovinieta series, or ITP report number.",
    },
    valid_from: {
      type: Type.STRING,
      nullable: true,
      description: "Start validity date in YYYY-MM-DD format if visible, else null.",
    },
    expires_at: {
      type: Type.STRING,
      nullable: true,
      description: "Expiration / next inspection due date in YYYY-MM-DD format if visible, else null.",
    },
    service_date: {
      type: Type.STRING,
      nullable: true,
      description: "Invoice or service execution date in YYYY-MM-DD format if visible, else null.",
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
      description: "Next recommended service mileage in km if written on invoice/sticker, else null.",
    },
    next_due_date: {
      type: Type.STRING,
      nullable: true,
      description: "Next recommended service date in YYYY-MM-DD if written on invoice/sticker, else null.",
    },
    notes: {
      type: Type.STRING,
      description: "Important extracted remarks, oil viscosity, tire dimensions, warnings, or technician notes.",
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
    "confidence",
  ],
};

function addMonthsIso(dateStr: string, months: number): string | null {
  const d = new Date(`${dateStr.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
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

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const supabase = await createClient();
    const { data: claimsData } = await supabase.auth.getClaims();
    if (!claimsData?.claims) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as {
      storagePath?: string;
      mimeType?: string;
      selectedCarId?: number | null;
    };

    if (!body.storagePath || !body.mimeType) {
      return NextResponse.json(
        { error: "Missing storagePath or mimeType" },
        { status: 400 }
      );
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      metric("ai.document_extract", 1, { outcome: "missing_api_key" });
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is not configured yet. Add your free Google AI Studio key in .env.local / Vercel Environment Variables, or fill the fields manually below.",
          code: "MISSING_GEMINI_KEY",
        },
        { status: 503 }
      );
    }

    const [{ data: cars, error: carsError }, { data: blob, error: dlError }] =
      await Promise.all([
        supabase.from("cars").select("*").order("id", { ascending: true }),
        supabase.storage.from("car-vault").download(body.storagePath),
      ]);

    if (carsError) throw carsError;
    if (dlError || !blob) {
      throw new Error(dlError?.message || "Failed to read uploaded file from storage");
    }

    const arrayBuffer = await blob.arrayBuffer();
    const base64Data = Buffer.from(arrayBuffer).toString("base64");
    const garageSummary = (cars ?? []).map((c) => ({
      id: c.id,
      nickname: c.nickname,
      owner_slot: c.owner_slot,
      make: c.make,
      model: c.model,
      year: c.year,
      license_plate: c.license_plate,
      vin: c.vin,
      current_km: c.current_km,
    }));

    const ai = new GoogleGenAI({ apiKey });
    const modelName = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";

    const systemInstruction = `You are an expert Romanian & European automotive document extractor for a 3-car family garage.
Analyze the uploaded photo or PDF (Romanian factura/deviz service auto, bon fiscal, polita asigurare RCA, CASCO, certificat ITP / anexa RAR, Rovinieta CNAIR, talon / certificat de inmatriculare).
Rules:
1. Extract dates strictly as YYYY-MM-DD (note: Romanian documents write dates as DD.MM.YYYY or DD/MM/YYYY — convert 28.12.2026 to 2026-12-28!).
2. Convert Romanian currency labels ('lei', 'LEI', 'RON') to 'RON'. Use the total WITH VAT ('Total de plata cu TVA' / 'Prima totala').
3. Extract exact 17-char VIN ('Serie sasiu' / 'Nr. identificare') and Romanian license plate ('Nr. inmatriculare', e.g. 'AG 12 ABC' -> 'AG-12-ABC').
4. Match against this family garage list if VIN, license plate, or make/model corresponds:
${JSON.stringify(garageSummary, null, 2)}
5. For service invoices, extract all meaningful parts, fluids (engine oil, brake fluid, coolant, filters), and labor lines into line_items.`;

    const response = await ai.models.generateContent({
      model: modelName,
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: body.mimeType,
                data: base64Data,
              },
            },
            {
              text: "Extract all structured vehicle, compliance expiration, and service invoice fields from this document.",
            },
          ],
        },
      ],
      config: {
        systemInstruction,
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: EXTRACTION_SCHEMA,
      },
    });

    const rawText = response.text;
    if (!rawText) {
      throw new Error("Gemini returned an empty response");
    }

    const parsed = JSON.parse(rawText) as ExtractedDocumentDraft;
    const match = deterministicMatchCar(
      cars ?? [],
      parsed.detected_vin,
      parsed.detected_plate,
      parsed.matched_car_id,
      body.selectedCarId ?? null
    );

    parsed.matched_car_id = match.carId;
    parsed.match_reason = match.reason;

    // Auto-calculate next scheduled revision due km/date if missing on a scheduled service invoice
    if (parsed.record_kind === "service" && parsed.service_type === "scheduled") {
      const targetCar = (cars ?? []).find((c) => c.id === parsed.matched_car_id);
      if (targetCar) {
        if (!parsed.next_due_km && parsed.odometer_km && parsed.odometer_km > 0) {
          parsed.next_due_km = parsed.odometer_km + targetCar.service_interval_km;
        }
        const baseDate =
          parsed.service_date || new Date().toISOString().slice(0, 10);
        if (!parsed.next_due_date) {
          parsed.next_due_date = addMonthsIso(
            baseDate,
            targetCar.service_interval_months
          );
        }
      }
    }

    metric("ai.document_extract", 1, {
      outcome: "success",
      doc_category: parsed.doc_category || "other",
    });

    return NextResponse.json({ draft: parsed });
  } catch (err) {
    metric("ai.document_extract", 1, { outcome: "error" });
    const message =
      err instanceof Error ? err.message : "Failed to extract document with Gemini";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    metric("ai.document_extract.duration_ms", performance.now() - startedAt);
  }
}
