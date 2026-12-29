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

const MAX_SCAN_PAGES = 5;

interface ScannedPageItem {
  id: string;
  fileName: string;
  base64Data: string;
  mimeType: string;
  previewUrl: string | null;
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
  const [queuedPages, setQueuedPages] = useState<ScannedPageItem[]>([]);
  const [preparingPages, setPreparingPages] = useState(false);
  const [syncCarIdentity, setSyncCarIdentity] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const lastPagesRef = useRef<ScannedPageItem[]>([]);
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

  async function runExtraction(pagesToScan: ScannedPageItem[]) {
    if (pagesToScan.length === 0) return;
    setErrorMsg(null);
    setCanRetry(false);
    setStep("extracting");
    lastPagesRef.current = pagesToScan;

    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pages: pagesToScan.map((p) => ({
            base64Data: p.base64Data,
            mimeType: p.mimeType,
          })),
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

  async function handleFilesAdded(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setErrorMsg(null);
    setCanRetry(false);

    const remainingSlots = MAX_SCAN_PAGES - queuedPages.length;
    if (remainingSlots <= 0) {
      setErrorMsg(`You can attach up to ${MAX_SCAN_PAGES} pages per document scan.`);
      return;
    }

    setPreparingPages(true);
    try {
      const incoming = Array.from(fileList).slice(0, remainingSlots);
      const added: ScannedPageItem[] = [];
      for (const file of incoming) {
        const { base64Data, mimeType, previewUrl } =
          await fileToNormalizedPayload(file);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          fileName: file.name,
          base64Data,
          mimeType,
          previewUrl,
        });
      }
      setQueuedPages((prev) => {
        const next = [...prev, ...added].slice(0, MAX_SCAN_PAGES);
        lastPagesRef.current = next;
        return next;
      });
    } catch {
      setErrorMsg(
        "We couldn't open one of the selected files. Choose clear JPG/PNG photos or PDFs under 4 MB."
      );
    } finally {
      setPreparingPages(false);
    }
  }

  function removeQueuedPage(id: string) {
    setQueuedPages((prev) => {
      const target = prev.find((p) => p.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      const next = prev.filter((p) => p.id !== id);
      lastPagesRef.current = next;
      return next;
    });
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

      for (const page of queuedPages) {
        if (page.previewUrl) URL.revokeObjectURL(page.previewUrl);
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
        <div className="flex items-center justify-between px-5 py-3.5 sm:py-4 border-b border-[var(--separator)] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-[var(--accent)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--label)]">
                {step === "upload"
                  ? "AI Receipt & Document Scanner (Text-Only Vault)"
                  : step === "extracting"
                  ? "Extracting Text & Fields with Gemini…"
                  : "Review Extracted Data & Save Text"}
              </h2>
              <p className="text-[11px] text-[var(--label-2)]">
                Extracts all text, dates, VIN &amp; costs — discards heavy file
                after scan
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {quota && (
              <span
                title={`Hard $0 Free-Tier Shield: ${quota.dailyUsed}/${quota.dailyLimit} daily scans, ${quota.monthlyUsed}/${quota.monthlyLimit} monthly scans`}
                className="hidden sm:inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--green-soft)] border border-[var(--green-border)] text-[var(--green)]"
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
              className="h-8 w-8 rounded-lg hover:bg-[var(--surface-3)] flex items-center justify-center text-[var(--label-2)] hover:text-[var(--label)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {errorMsg && (
            <div className="rounded-2xl bg-[var(--orange-soft)] border border-[var(--orange-border)] p-4 text-xs text-[var(--label)] space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-4 w-4 text-[var(--orange)] shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[var(--orange)]">
                    Couldn&apos;t finish scanning this document
                  </p>
                  <p className="text-[var(--label-2)] leading-relaxed">{errorMsg}</p>
                </div>
              </div>
              {step === "upload" && (canRetry || lastPagesRef.current.length > 0) && (
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {lastPagesRef.current.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (lastPagesRef.current.length > 0) {
                          runExtraction(lastPagesRef.current);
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
                    className="h-8 px-3 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-3)] border border-[var(--separator-strong)] text-[var(--label)] font-medium cursor-pointer transition"
                  >
                    Enter Manually
                  </button>
                </div>
              )}
            </div>
          )}

          {step === "upload" && (
            <div className="space-y-4">
              {queuedPages.length === 0 ? (
                <label className="block border border-dashed border-[var(--separator-strong)] hover:border-sky-400/70 rounded-3xl p-8 text-center cursor-pointer bg-[var(--surface-2)] transition">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleFilesAdded(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <div className="mx-auto h-12 w-12 rounded-2xl bg-[var(--accent-soft)] border border-sky-500/25 flex items-center justify-center mb-3">
                    {preparingPages ? (
                      <Loader2 className="h-6 w-6 text-[var(--accent)] animate-spin" />
                    ) : (
                      <Camera className="h-6 w-6 text-[var(--accent)]" />
                    )}
                  </div>
                  <p className="text-sm font-medium text-[var(--label)]">
                    Snap photos or choose PDF pages (up to {MAX_SCAN_PAGES})
                  </p>
                  <p className="text-xs text-[var(--label-2)] mt-1 max-w-md mx-auto">
                    Attach 1–{MAX_SCAN_PAGES} pages of the <strong>same</strong>{" "}
                    service invoice, RCA, CASCO, or ITP — Gemini reads them all
                    together as <strong>1 single document</strong>.
                  </p>
                  <span className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-xl apple-btn-primary text-xs font-semibold">
                    <Upload className="h-3.5 w-3.5" />
                    Select / Snap Page(s)
                  </span>
                </label>
              ) : (
                <div className="rounded-3xl bg-[var(--surface-2)] ring-1 ring-[var(--separator)] p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[var(--label)]">
                        {queuedPages.length} / {MAX_SCAN_PAGES} pages ready (1
                        document)
                      </p>
                      <p className="text-[11px] text-[var(--label-2)]">
                        Add every page of this service, RCA, CASCO, or ITP
                        before scanning.
                      </p>
                    </div>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[var(--green-soft)] border border-[var(--green-border)] text-[var(--green)] shrink-0">
                      1 AI scan
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                    {queuedPages.map((page, idx) => (
                      <div
                        key={page.id}
                        className="relative rounded-xl bg-[var(--surface)] border border-[var(--separator)] overflow-hidden aspect-[3/4] flex items-center justify-center group"
                      >
                        {page.previewUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={page.previewUrl}
                            alt={`Page ${idx + 1}`}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex flex-col items-center gap-1 text-[var(--accent)] px-2 text-center">
                            <FileText className="h-6 w-6" />
                            <span className="text-[10px] text-[var(--label-2)] truncate max-w-full">
                              PDF
                            </span>
                          </div>
                        )}
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-[var(--label)]">
                          P{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeQueuedPage(page.id)}
                          aria-label={`Remove page ${idx + 1}`}
                          className="absolute top-1 right-1 h-6 w-6 rounded-full bg-black/80 hover:bg-red-500 text-white flex items-center justify-center cursor-pointer transition"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}

                    {queuedPages.length < MAX_SCAN_PAGES && (
                      <label className="rounded-xl border-2 border-dashed border-[var(--separator-strong)] hover:border-sky-400/70 bg-[var(--surface)] aspect-[3/4] flex flex-col items-center justify-center gap-1 text-[var(--label-2)] hover:text-[var(--accent)] cursor-pointer transition">
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleFilesAdded(e.target.files);
                            e.target.value = "";
                          }}
                        />
                        {preparingPages ? (
                          <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
                        ) : (
                          <Plus className="h-5 w-5" />
                        )}
                        <span className="text-[10px] font-medium">
                          Add Page
                        </span>
                      </label>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--separator)]">
                    <label className="h-9 px-3 rounded-xl bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-[var(--label)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition">
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        multiple
                        className="hidden"
                        disabled={queuedPages.length >= MAX_SCAN_PAGES}
                        onChange={(e) => {
                          handleFilesAdded(e.target.files);
                          e.target.value = "";
                        }}
                      />
                      <Camera className="h-3.5 w-3.5" />
                      <span>
                        {queuedPages.length < MAX_SCAN_PAGES
                          ? "Add Another Page"
                          : `Max ${MAX_SCAN_PAGES} Pages`}
                      </span>
                    </label>

                    <button
                      type="button"
                      onClick={() => runExtraction(queuedPages)}
                      disabled={preparingPages}
                      className="h-9 px-4 rounded-xl apple-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {queuedPages.length === 1
                          ? "Scan Document"
                          : `Scan ${queuedPages.length} Pages as 1`}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--separator)] text-xs text-[var(--label-2)]">
                <span>No receipt photo handy?</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(emptyDraft(initialCarId, "compliance"));
                      setStep("review");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-[var(--label)] cursor-pointer"
                  >
                    + Manual ITP / RCA / Expiry
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraft(emptyDraft(initialCarId, "service"));
                      setStep("review");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-[var(--label)] cursor-pointer"
                  >
                    + Manual Service Log
                  </button>
                </div>
              </div>
            </div>
          )}

          {step === "extracting" && (
            <div className="py-14 text-center space-y-3">
              <Loader2 className="h-8 w-8 text-[var(--accent)] animate-spin mx-auto" />
              <p className="text-sm font-medium text-[var(--label)]">
                Reading{" "}
                {queuedPages.length > 1
                  ? `${queuedPages.length} pages together as 1 document`
                  : "VIN, license plate, dates, costs & text"}{" "}
                with Gemini…
              </p>
              <p className="text-xs text-[var(--label-2)]">
                Processed in memory — zero file storage consumed
              </p>
            </div>
          )}

          {step === "review" && (
            <form onSubmit={handleSave} className="space-y-4">
              {queuedPages.length > 0 && draft.confidence < 0.65 && (
                <div className="rounded-xl bg-[var(--orange-soft)] border border-[var(--orange-border)] px-3.5 py-2.5 text-xs text-[var(--orange)] flex items-center gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 text-[var(--orange)] shrink-0" />
                  <span>
                    One or more pages were a little hard to read — please
                    double-check the dates and total before saving.
                  </span>
                </div>
              )}
              {queuedPages.length > 0 && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-[var(--surface-2)] border border-[var(--separator)]">
                  <div className="flex items-center gap-1.5 shrink-0">
                    {queuedPages.slice(0, 3).map((page, idx) =>
                      page.previewUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={page.id}
                          src={page.previewUrl}
                          alt={`Page ${idx + 1}`}
                          className="h-14 w-11 rounded-lg object-cover border border-[var(--separator)]"
                        />
                      ) : (
                        <div
                          key={page.id}
                          className="h-14 w-11 rounded-lg bg-[var(--surface)] border border-[var(--separator)] flex items-center justify-center"
                        >
                          <FileText className="h-5 w-5 text-[var(--accent)]" />
                        </div>
                      )
                    )}
                    {queuedPages.length > 3 && (
                      <span className="h-14 px-2 rounded-lg bg-[var(--surface)] border border-[var(--separator)] flex items-center justify-center text-[11px] font-mono text-[var(--label-2)]">
                        +{queuedPages.length - 3}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--green)]">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">
                        {queuedPages.length === 1
                          ? `Extracted from ${queuedPages[0].fileName}`
                          : `Combined ${queuedPages.length} pages into 1 record`}{" "}
                        (not stored)
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--label-2)] mt-0.5">
                      {draft.match_reason}
                    </p>
                    {(draft.detected_vin || draft.detected_plate) && (
                      <p className="text-[11px] font-mono text-[var(--accent)] mt-0.5">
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
                  <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
                    Record Type
                  </label>
                  <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((d) => ({ ...d, record_kind: "compliance" }))
                      }
                      className={`py-1.5 rounded-lg font-medium cursor-pointer ${
                        draft.record_kind === "compliance"
                          ? "bg-[var(--surface-3)] text-white"
                          : "text-[var(--label-2)]"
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
                          ? "bg-[var(--surface-3)] text-white"
                          : "text-[var(--label-2)]"
                      }`}
                    >
                      Service / Maintenance
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm text-[var(--label)]"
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
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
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
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
                        Title
                      </label>
                      <input
                        type="text"
                        required
                        value={draft.title}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, title: e.target.value }))
                        }
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--accent)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--accent)]/40 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
                        Insurer / ITP Station
                      </label>
                      <input
                        type="text"
                        value={draft.provider}
                        onChange={(e) =>
                          setDraft((d) => ({ ...d, provider: e.target.value }))
                        }
                        placeholder="Groupama / RAR"
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                          className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                        />
                        <select
                          value={draft.currency}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              currency: e.target.value as "RON" | "EUR" | "USD",
                            }))
                          }
                          className="rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-2 text-xs font-mono"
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
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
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
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-2.5 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-2.5 py-2 text-sm font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                          className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                        />
                        <select
                          value={draft.currency}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              currency: e.target.value as "RON" | "EUR" | "USD",
                            }))
                          }
                          className="rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-2.5 text-xs font-mono"
                        >
                          <option value="RON">RON</option>
                          <option value="EUR">EUR</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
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
                        className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                      />
                    </div>
                  </div>

                  <div className="rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-[var(--label-2)]">
                        Extracted Parts &amp; Labor ({draft.line_items.length})
                      </span>
                      <button
                        type="button"
                        onClick={addLineItem}
                        className="text-xs text-[var(--accent)] hover:text-[var(--accent)] inline-flex items-center gap-1 cursor-pointer"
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
                          className="col-span-7 rounded-lg bg-[var(--surface)] border border-[var(--separator)] px-2.5 py-1.5 text-xs"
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
                          className="col-span-4 rounded-lg bg-[var(--surface)] border border-[var(--separator)] px-2.5 py-1.5 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => removeLineItem(idx)}
                          className="col-span-1 h-7 w-7 rounded-lg hover:bg-[var(--surface-3)] flex items-center justify-center text-[var(--label-3)] hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
                  Extracted Document Text (Stored as Text — Zero File Storage)
                </label>
                <textarea
                  rows={3}
                  value={draft.extracted_text}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, extracted_text: e.target.value }))
                  }
                  placeholder="Full OCR text summary from the policy, receipt, or ITP certificate…"
                  className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-xs font-mono text-[var(--label-2)]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--label-2)] mb-1">
                  Personal Notes
                </label>
                <textarea
                  rows={2}
                  value={draft.notes}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, notes: e.target.value }))
                  }
                  placeholder="Optional remarks, oil viscosity, tire wear…"
                  className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-xs"
                />
              </div>

              {(draft.detected_vin || draft.detected_plate) && (
                <label className="flex items-center gap-2 text-xs text-[var(--label-2)] cursor-pointer">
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

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--separator)]">
                <button
                  type="button"
                  onClick={closeWithAnim}
                  className="px-4 py-2 rounded-xl bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl apple-btn-primary text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
