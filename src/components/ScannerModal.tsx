"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import { COMPLIANCE_META, SERVICE_CATEGORY_META } from "@/lib/format";
import type {
  CarRow,
  ComplianceType,
  Database,
  ExtractedDocumentDraft,
  ServiceCategory,
  ServiceLineItem,
} from "@/types/database";

interface ScannerModalProps {
  cars: CarRow[];
  initialCarId: number;
  initialMode?: "scan" | "manual_compliance" | "manual_service";
  presetComplianceType?: ComplianceType;
  onClose: () => void;
  onSaved: () => void;
}

function emptyDraft(
  carId: number,
  kind: "compliance" | "service",
  presetCompliance?: ComplianceType
): ExtractedDocumentDraft {
  const today = new Date().toISOString().slice(0, 10);
  const compType = presetCompliance ?? "rca";
  return {
    record_kind: kind,
    doc_category:
      kind === "service"
        ? "service_invoice"
        : compType === "extinguisher" || compType === "medical_kit"
        ? "road_kit"
        : compType === "tax"
        ? "other"
        : compType,
    matched_car_id: carId,
    match_reason: "Manual entry",
    detected_vin: "",
    detected_plate: "",
    detected_make_model: "",
    odometer_km: null,
    cost_amount: 0,
    currency: "RON",
    compliance_type: compType,
    title:
      kind === "compliance"
        ? COMPLIANCE_META[compType].label
        : "Revizie Ulei + Filtre",
    provider: "",
    policy_or_series: "",
    valid_from: today,
    expires_at: "",
    service_date: today,
    service_type: "scheduled",
    workshop_name: "",
    invoice_number: "",
    line_items: [],
    next_due_km: null,
    next_due_date: null,
    notes: "",
    extracted_text: "",
    confidence: 1,
  };
}

/**
 * Downscale large camera photos in memory to <= 1600px JPEG (~250-450 KB)
 * so Gemini scans fast and zero raw document files ever need to be stored.
 */
async function fileToNormalizedPayload(
  file: File
): Promise<{ base64Data: string; mimeType: string; previewUrl: string | null }> {
  if (file.type === "application/pdf") {
    if (file.size > 4 * 1024 * 1024) {
      throw new Error(
        "PDF exceeds 4 MB. Take a screenshot/photo of the page or upload a smaller PDF."
      );
    }
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let binary = "";
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return {
      base64Data: btoa(binary),
      mimeType: "application/pdf",
      previewUrl: null,
    };
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Could not decode selected image"));
    el.src = objectUrl;
  });

  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.drawImage(img, 0, 0, w, h);

  const dataUrl = canvas.toDataURL("image/jpeg", 0.84);
  return {
    base64Data: dataUrl.split(",")[1],
    mimeType: "image/jpeg",
    previewUrl: objectUrl,
  };
}

export function ScannerModal({
  cars,
  initialCarId,
  initialMode = "scan",
  presetComplianceType,
  onClose,
  onSaved,
}: ScannerModalProps) {
  const [step, setStep] = useState<"upload" | "extracting" | "review">(
    initialMode === "scan" ? "upload" : "review"
  );
  const [draft, setDraft] = useState<ExtractedDocumentDraft>(() =>
    emptyDraft(
      initialCarId,
      initialMode === "manual_service" ? "service" : "compliance",
      presetComplianceType
    )
  );
  const [localPreview, setLocalPreview] = useState<{
    fileName: string;
    previewUrl: string | null;
  } | null>(null);
  const [syncCarIdentity, setSyncCarIdentity] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const lastPayloadRef = useRef<{
    base64Data: string;
    mimeType: string;
    fileName: string;
    previewUrl: string | null;
  } | null>(null);
  const [quota, setQuota] = useState<{
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/extract")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.dailyUsed === "number") {
          setQuota({
            dailyUsed: data.dailyUsed,
            dailyLimit: data.dailyLimit,
            monthlyUsed: data.monthlyUsed,
            monthlyLimit: data.monthlyLimit,
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  async function runExtraction(payloadData: {
    base64Data: string;
    mimeType: string;
    fileName: string;
    previewUrl: string | null;
  }) {
    setErrorMsg(null);
    setCanRetry(false);
    setStep("extracting");
    lastPayloadRef.current = payloadData;
    setLocalPreview({
      fileName: payloadData.fileName,
      previewUrl: payloadData.previewUrl,
    });

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          base64Data: payloadData.base64Data,
          mimeType: payloadData.mimeType,
          selectedCarId: initialCarId,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        draft?: ExtractedDocumentDraft;
        quota?: {
          dailyUsed: number;
          dailyLimit: number;
          monthlyUsed: number;
          monthlyLimit: number;
        };
        error?: string;
        retryable?: boolean;
      };

      if (payload.quota) {
        setQuota(payload.quota);
      }

      if (!res.ok || !payload.draft) {
        setErrorMsg(
          payload.error ||
            "Something went wrong while reading this document. Please tap Try Again or fill in the details manually."
        );
        setCanRetry(payload.retryable !== false);
        setStep("upload");
        return;
      }

      setDraft({
        ...payload.draft,
        matched_car_id: payload.draft.matched_car_id ?? initialCarId,
      });
      setStep("review");
    } catch {
      setErrorMsg(
        "Could not reach the scanner right now. Check your connection and tap Try Again."
      );
      setCanRetry(true);
      setStep("upload");
    }
  }

  async function handleFileSelected(file: File) {
    setErrorMsg(null);
    setCanRetry(false);
    setStep("extracting");

    try {
      const { base64Data, mimeType, previewUrl } =
        await fileToNormalizedPayload(file);
      await runExtraction({
        base64Data,
        mimeType,
        fileName: file.name,
        previewUrl,
      });
    } catch {
      setErrorMsg(
        "We couldn't open this file. Please choose a clear photo (JPG/PNG) or a PDF under 4 MB."
      );
      setCanRetry(false);
      setStep("upload");
    }
  }

  function updateLineItem(idx: number, patch: Partial<ServiceLineItem>) {
    setDraft((prev) => ({
      ...prev,
      line_items: prev.line_items.map((item, i) =>
        i === idx ? { ...item, ...patch } : item
      ),
    }));
  }

  function addLineItem() {
    setDraft((prev) => ({
      ...prev,
      line_items: [
        ...prev.line_items,
        {
          name: "",
          part_code: "",
          qty: 1,
          unit_price: 0,
          total: 0,
          category: "part",
        },
      ],
    }));
  }

  function removeLineItem(idx: number) {
    setDraft((prev) => ({
      ...prev,
      line_items: prev.line_items.filter((_, i) => i !== idx),
    }));
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.matched_car_id) {
      setErrorMsg("Please select which car this belongs to.");
      return;
    }

    if (draft.record_kind === "compliance" && !draft.expires_at) {
      setErrorMsg("Expiration date is required for compliance documents.");
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    const supabase = createClient();

    try {
      // Zero binary document storage: save only structured fields + extracted_text!
      if (draft.record_kind === "compliance") {
        await supabase
          .from("compliance_items")
          .update({ is_active: false })
          .eq("car_id", draft.matched_car_id)
          .eq("item_type", draft.compliance_type)
          .eq("is_active", true);

        const { error: compErr } = await supabase.from("compliance_items").insert({
          car_id: draft.matched_car_id,
          document_id: null,
          item_type: draft.compliance_type,
          title:
            draft.title.trim() ||
            COMPLIANCE_META[draft.compliance_type].label,
          provider: draft.provider.trim(),
          policy_or_series: draft.policy_or_series.trim(),
          valid_from: draft.valid_from || null,
          expires_at: draft.expires_at!,
          cost_amount: Number(draft.cost_amount || 0),
          currency: draft.currency,
          odometer_km: draft.odometer_km || null,
          is_active: true,
          notes: draft.notes.trim(),
          extracted_text: draft.extracted_text.trim(),
        });
        if (compErr) throw compErr;
      } else {
        const { error: srvErr } = await supabase.from("service_records").insert({
          car_id: draft.matched_car_id,
          document_id: null,
          service_date:
            draft.service_date || new Date().toISOString().slice(0, 10),
          service_type: draft.service_type,
          title: draft.title.trim() || "Lucrare Service",
          workshop_name: draft.workshop_name.trim(),
          invoice_number: draft.invoice_number.trim(),
          odometer_km: Number(draft.odometer_km || 0),
          total_cost: Number(draft.cost_amount || 0),
          currency: draft.currency,
          line_items: JSON.parse(JSON.stringify(draft.line_items)),
          next_due_km: draft.next_due_km || null,
          next_due_date: draft.next_due_date || null,
          notes: draft.notes.trim(),
          extracted_text: draft.extracted_text.trim(),
        });
        if (srvErr) throw srvErr;
      }

      const targetCar = cars.find((c) => c.id === draft.matched_car_id);
      if (targetCar) {
        const carPatch: Database["public"]["Tables"]["cars"]["Update"] = {};
        if (
          draft.odometer_km &&
          draft.odometer_km > (targetCar.current_km || 0)
        ) {
          carPatch.current_km = draft.odometer_km;
        }
        if (syncCarIdentity) {
          if (draft.detected_vin && !targetCar.vin) {
            carPatch.vin = draft.detected_vin.trim().toUpperCase();
          }
          if (
            draft.detected_plate &&
            (!targetCar.license_plate ||
              targetCar.license_plate.startsWith("AG-0"))
          ) {
            carPatch.license_plate = draft.detected_plate.trim().toUpperCase();
          }
          if (
            draft.detected_make_model &&
            targetCar.make === "Configure Make"
          ) {
            const parts = draft.detected_make_model.trim().split(/\s+/);
            carPatch.make = parts[0] || targetCar.make;
            carPatch.model = parts.slice(1).join(" ") || targetCar.model;
          }
        }
        if (Object.keys(carPatch).length > 0) {
          await supabase.from("cars").update(carPatch).eq("id", targetCar.id);
        }
      }

      if (localPreview?.previewUrl) {
        URL.revokeObjectURL(localPreview.previewUrl);
      }

      onSaved();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to save record"
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AnimatedSheet open onClose={onClose} maxWidthClass="max-w-3xl">
      {(closeWithAnim) => (
        <>
        <div className="flex justify-center pt-2.5 sm:hidden shrink-0">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center justify-between px-5 py-3.5 sm:py-4 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                {step === "upload"
                  ? "AI Receipt & Document Scanner (Text-Only Vault)"
                  : step === "extracting"
                  ? "Extracting Text & Fields with Gemini…"
                  : "Review Extracted Data & Save Text"}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Extracts all text, dates, VIN &amp; costs — discards heavy file
                after scan
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {quota && (
              <span
                title={`Hard $0 Free-Tier Shield: ${quota.dailyUsed}/${quota.dailyLimit} daily scans, ${quota.monthlyUsed}/${quota.monthlyLimit} monthly scans`}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>
                  $0 Free Shield · {quota.dailyUsed}/{quota.dailyLimit} today
                </span>
              </span>
            )}
            <button
              type="button"
              onClick={closeWithAnim}
              aria-label="Close"
              className="h-8 w-8 rounded-lg hover:bg-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {errorMsg && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/35 p-4 text-xs text-amber-100 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-amber-200">
                    Couldn&apos;t finish scanning this document
                  </p>
                  <p className="text-amber-100/85 leading-relaxed">{errorMsg}</p>
                </div>
              </div>
              {step === "upload" && (canRetry || lastPayloadRef.current) && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {lastPayloadRef.current && (
                    <button
                      type="button"
                      onClick={() => {
                        if (lastPayloadRef.current) {
                          runExtraction(lastPayloadRef.current);
                        }
                      }}
                      className="h-8 px-3.5 rounded-xl bg-amber-300 hover:bg-amber-200 text-zinc-950 font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Try Again</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg(null);
                      setDraft(emptyDraft(initialCarId, presetComplianceType ? "compliance" : "service", presetComplianceType));
                      setStep("review");
                    }}
                    className="h-8 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-medium cursor-pointer transition"
                  >
                    Enter Manually
                  </button>
                </div>
              )}
            </div>
          )}

          {step === "upload" && (
            <div className="space-y-4">
              <label className="block border-2 border-dashed border-zinc-700 hover:border-sky-400/70 rounded-2xl p-8 text-center cursor-pointer bg-zinc-950/60 transition">
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileSelected(f);
                  }}
                />
                <div className="mx-auto h-12 w-12 rounded-2xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center mb-3">
                  <Camera className="h-6 w-6 text-sky-400" />
                </div>
                <p className="text-sm font-medium text-zinc-100">
                  Snap photo or choose PDF / receipt image
                </p>
                <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">
                  Drop a service invoice (factură/deviz), RCA policy, ITP
                  certificate, or Rovinietă. Gemini extracts all fields &amp;
                  text in memory without eating cloud storage.
                </p>
                <span className="inline-flex items-center gap-1.5 mt-4 px-3.5 py-1.5 rounded-xl bg-zinc-100 text-zinc-950 text-xs font-medium">
                  <Upload className="h-3.5 w-3.5" />
                  Scan Photo or PDF
                </span>
              </label>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-800/80 text-xs text-zinc-400">
                <span>No receipt photo handy?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(emptyDraft(initialCarId, "compliance"));
                      setStep("review");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                  >
                    + Manual ITP / RCA / Expiry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(emptyDraft(initialCarId, "service"));
                      setStep("review");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
                  >
                    + Manual Service Log
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === "extracting" && (
            <div className="py-14 text-center space-y-3">
              <Loader2 className="h-8 w-8 text-sky-400 animate-spin mx-auto" />
              <p className="text-sm font-medium text-zinc-100">
                Reading VIN, license plate, dates, costs &amp; full text with
                Gemini…
              </p>
              <p className="text-xs text-zinc-400">
                Processed in memory — zero file storage consumed
              </p>
            </div>
          )}

          {step === "review" && (
            <form onSubmit={handleSave} className="space-y-4">
              {localPreview && draft.confidence < 0.65 && (
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                  <span>
                    This photo was a little hard to read — please double-check
                    the dates and amount before saving.
                  </span>
                </div>
              )}
              {localPreview && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800">
                  {localPreview.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={localPreview.previewUrl}
                      alt="Temporary scan preview"
                      className="h-16 w-16 rounded-lg object-cover border border-zinc-800 shrink-0"
                    />
                  ) : (
                    <div className="h-14 w-14 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
                      <FileText className="h-6 w-6 text-sky-400" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        Extracted from {localPreview.fileName} (image won&apos;t
                        be stored)
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {draft.match_reason}
                    </p>
                    {(draft.detected_vin || draft.detected_plate) && (
                      <p className="text-[11px] font-mono text-sky-300 mt-0.5">
                        {[
                          draft.detected_plate &&
                            `Plate: ${draft.detected_plate}`,
                          draft.detected_vin && `VIN: ${draft.detected_vin}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Record Type
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({ ...d, record_kind: "compliance" }))
                      }
                      className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                        draft.record_kind === "compliance"
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400"
                      }`}
                    >
                      ITP / RCA / Expiry
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({
                          ...d,
                          record_kind: "service",
                          doc_category: "service_invoice",
                        }))
                      }
                      className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                        draft.record_kind === "service"
                          ? "bg-zinc-800 text-white"
                          : "text-zinc-400"
                      }`}
                    >
                      Service / Maintenance
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Assigned Car
                  </label>
                  <select
                    value={draft.matched_car_id ?? ""}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        matched_car_id: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-zinc-100"
                  >
                    {cars.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nickname} ({c.license_plate || "No plate"})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {draft.record_kind === "compliance" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Document Category
                      </label>
                      <select
                        value={draft.compliance_type}
                        onChange={(e) => {
                          const nextType = e.target.value as ComplianceType;
                          setDraft((d) => ({
                            ...d,
                            compliance_type: nextType,
                            title: COMPLIANCE_META[nextType].label,
                          }));
                        }}
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      >
                        {(Object.keys(COMPLIANCE_META) as ComplianceType[]).map(
                          (k) => (
                            <option key={k} value={k}>
                              {COMPLIANCE_META[k].label}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        value={draft.title}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, title: e.target.value }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Valid From
                      </label>
                      <input
                        type="date"
                        value={draft.valid_from ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            valid_from: e.target.value || null,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-sky-300 mb-1">
                        Expires At (Auto-Alerts) *
                      </label>
                      <input
                        type="date"
                        required
                        value={draft.expires_at ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            expires_at: e.target.value || null,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-sky-500/40 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Insurer / ITP Station
                      </label>
                      <input
                        type="text"
                        value={draft.provider}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, provider: e.target.value }))
                        }
                        placeholder="Groupama / RAR"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Policy / Series #
                      </label>
                      <input
                        type="text"
                        value={draft.policy_or_series}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            policy_or_series: e.target.value,
                          }))
                        }
                        placeholder="RO/25/..."
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Cost
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft.cost_amount}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              cost_amount: Number(e.target.value),
                            }))
                          }
                          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-mono"
                        />
                        <select
                          value={draft.currency}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              currency: e.target.value as "RON" | "EUR" | "USD",
                            }))
                          }
                          className="rounded-xl bg-zinc-950 border border-zinc-800 px-2 text-xs font-mono"
                        >
                          <option value="RON">RON</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Service Category
                      </label>
                      <select
                        value={draft.service_type}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            service_type: e.target.value as ServiceCategory,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      >
                        {(
                          Object.keys(SERVICE_CATEGORY_META) as ServiceCategory[]
                        ).map((k) => (
                          <option key={k} value={k}>
                            {SERVICE_CATEGORY_META[k].label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Work Summary Title *
                      </label>
                      <input
                        type="text"
                        required
                        value={draft.title}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, title: e.target.value }))
                        }
                        placeholder="Revizie ulei + filtre"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Service Date
                      </label>
                      <input
                        type="date"
                        required
                        value={draft.service_date ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            service_date: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Odometer (km)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={draft.odometer_km ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            odometer_km: e.target.value
                              ? Number(e.target.value)
                              : null,
                          }))
                        }
                        placeholder="124500"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 py-2 text-sm font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Total Invoice Cost
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={draft.cost_amount}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              cost_amount: Number(e.target.value),
                            }))
                          }
                          className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-mono"
                        />
                        <select
                          value={draft.currency}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              currency: e.target.value as "RON" | "EUR" | "USD",
                            }))
                          }
                          className="rounded-xl bg-zinc-950 border border-zinc-800 px-2.5 text-xs font-mono"
                        >
                          <option value="RON">RON</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Workshop / Service Shop
                      </label>
                      <input
                        type="text"
                        value={draft.workshop_name}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            workshop_name: e.target.value,
                          }))
                        }
                        placeholder="Auto Service..."
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Invoice / Receipt #
                      </label>
                      <input
                        type="text"
                        value={draft.invoice_number}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            invoice_number: e.target.value,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Next Due Odometer (km)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={draft.next_due_km ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            next_due_km: e.target.value
                              ? Number(e.target.value)
                              : null,
                          }))
                        }
                        placeholder="Optional (e.g. 135000)"
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-zinc-300 mb-1">
                        Next Due Date (Email Reminder)
                      </label>
                      <input
                        type="date"
                        value={draft.next_due_date ?? ""}
                        onChange={(e) =>
                          setDraft((d) => ({
                            ...d,
                            next_due_date: e.target.value || null,
                          }))
                        }
                        className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-zinc-950 border border-zinc-800 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-zinc-300">
                        Extracted Parts &amp; Labor ({draft.line_items.length})
                      </span>
                      <button
                        type="button"
                        onClick={addLineItem}
                        className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add item
                      </button>
                    </div>
                    {draft.line_items.map((item, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-1.5 items-center"
                      >
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) =>
                            updateLineItem(idx, { name: e.target.value })
                          }
                          placeholder="Oil filter / 5W-30 / Labor"
                          className="col-span-7 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          step="0.01"
                          value={item.total ?? 0}
                          onChange={(e) =>
                            updateLineItem(idx, {
                              total: Number(e.target.value),
                            })
                          }
                          placeholder="Total"
                          className="col-span-4 rounded-lg bg-zinc-900 border border-zinc-800 px-2.5 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => removeLineItem(idx)}
                          className="col-span-1 h-7 w-7 rounded-lg hover:bg-zinc-800 flex items-center justify-center text-zinc-500 hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Extracted Document Text (Stored as Text — Zero File Storage)
                </label>
                <textarea
                  rows={3}
                  value={draft.extracted_text}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, extracted_text: e.target.value }))
                  }
                  placeholder="Full OCR text summary from the policy, receipt, or ITP certificate…"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs font-mono text-zinc-300"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Personal Notes
                </label>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, notes: e.target.value }))
                  }
                  placeholder="Optional remarks, oil viscosity, tire wear…"
                  className="w-full rounded-xl bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs"
                />
              </div>

              {(draft.detected_vin || draft.detected_plate) && (
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncCarIdentity}
                    onChange={(e) => setSyncCarIdentity(e.target.checked)}
                    className="accent-sky-400"
                  />
                  <span>
                    Save detected VIN / plate to this car if not configured yet
                  </span>
                </label>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={closeWithAnim}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-zinc-100 hover:bg-white text-zinc-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving…" : "Confirm & Save Text Record"}
                </button>
              </div>
            </form>
          )}
        </div>
        </>
      )}
    </AnimatedSheet>
  );
}
