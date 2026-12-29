"use client";

import { useState } from "react";
import {
  Bell,
  Camera,
  Car,
  Loader2,
  Mail,
  Send,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AnimatedSheet } from "@/components/AnimatedSheet";
import type { CarRow, FamilyMemberRow } from "@/types/database";

interface CarSettingsModalProps {
  initialTab: "car" | "family";
  car: CarRow;
  carAvatarUrl?: string | null;
  cars: CarRow[];
  familyMembers: FamilyMemberRow[];
  onClose: () => void;
  onSaved: () => void;
}

/**
 * Center-crop & compress any selected car photo to a crisp 720x480 WebP (~45 KB)
 * so all 3 car avatars combined use < 0.2 MB of cloud storage!
 */
async function compressCarAvatarToWebp(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = url;
    });

    const targetW = 720;
    const targetH = 480;
    const targetRatio = targetW / targetH;
    const srcRatio = img.width / img.height;

    let sx = 0,
      sy = 0,
      sw = img.width,
      sh = img.height;
    if (srcRatio > targetRatio) {
      sw = img.height * targetRatio;
      sx = (img.width - sw) * 0.5;
    } else {
      sh = img.width / targetRatio;
      sy = (img.height - sh) * 0.5;
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas context unavailable");
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.82)
    );
    if (!blob) throw new Error("Could not encode WebP avatar");
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function CarSettingsModal({
  initialTab,
  car,
  carAvatarUrl,
  cars,
  familyMembers,
  onClose,
  onSaved,
}: CarSettingsModalProps) {
  const [tab, setTab] = useState<"car" | "family">(initialTab);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    carAvatarUrl ?? null
  );
  const [avatarUploading, setAvatarUploading] = useState(false);

  const [carForm, setCarForm] = useState({
    nickname: car.nickname,
    make: car.make === "Configure Make" ? "" : car.make,
    model: car.model === "Model" ? "" : car.model,
    year: car.year ?? 2021,
    license_plate: car.license_plate,
    vin: car.vin,
    current_km: car.current_km,
    fuel_type: car.fuel_type,
    engine_spec: car.engine_spec,
    power_hp: car.power_hp ?? "",
    oil_spec: car.oil_spec,
    tire_size: car.tire_size,
    service_interval_km: car.service_interval_km,
    service_interval_months: car.service_interval_months,
    accent_color: car.accent_color,
    notes: car.notes,
  });

  const [membersForm, setMembersForm] = useState(() =>
    familyMembers.map((m) => ({
      id: m.id,
      slot_key: m.slot_key,
      role_label: m.role_label,
      display_name: m.display_name,
      invited_email: m.invited_email ?? "",
      default_car_id: m.default_car_id ?? cars[0]?.id ?? null,
      notify_email: m.notify_email,
      isClaimed: Boolean(m.user_id),
    }))
  );

  const [saving, setSaving] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleAvatarUpload(file: File) {
    setAvatarUploading(true);
    setStatusMsg(null);
    try {
      const webpBlob = await compressCarAvatarToWebp(file);
      const supabase = createClient();
      const avatarPath = `car-${car.id}.webp`;

      const { error: upErr } = await supabase.storage
        .from("car-avatars")
        .upload(avatarPath, webpBlob, {
          contentType: "image/webp",
          upsert: true,
        });
      if (upErr) throw upErr;

      const { error: dbErr } = await supabase
        .from("cars")
        .update({ avatar_path: avatarPath })
        .eq("id", car.id);
      if (dbErr) throw dbErr;

      setAvatarPreview(URL.createObjectURL(webpBlob));
      setStatusMsg(
        `Updated ${car.nickname} photo (${Math.round(webpBlob.size / 1024)} KB compressed WebP).`
      );
      onSaved();
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : "Failed to upload car avatar"
      );
    } finally {
      setAvatarUploading(false);
    }
  }

  async function handleRemoveAvatar() {
    setAvatarUploading(true);
    setStatusMsg(null);
    try {
      const supabase = createClient();
      if (car.avatar_path) {
        await supabase.storage.from("car-avatars").remove([car.avatar_path]);
      }
      await supabase
        .from("cars")
        .update({ avatar_path: "" })
        .eq("id", car.id);
      setAvatarPreview(null);
      onSaved();
    } finally {
      setAvatarUploading(false);
    }
  }

  async function saveCar(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    const supabase = createClient();

    const { error } = await supabase
      .from("cars")
      .update({
        nickname: carForm.nickname.trim() || car.nickname,
        make: carForm.make.trim(),
        model: carForm.model.trim(),
        year: carForm.year ? Number(carForm.year) : null,
        license_plate: carForm.license_plate.trim().toUpperCase(),
        vin: carForm.vin.trim().toUpperCase(),
        current_km: Number(carForm.current_km || 0),
        fuel_type: carForm.fuel_type,
        engine_spec: carForm.engine_spec.trim(),
        power_hp: carForm.power_hp ? Number(carForm.power_hp) : null,
        oil_spec: carForm.oil_spec.trim(),
        tire_size: carForm.tire_size.trim(),
        service_interval_km: Number(carForm.service_interval_km || 10000),
        service_interval_months: Number(carForm.service_interval_months || 12),
        accent_color: carForm.accent_color,
        notes: carForm.notes.trim(),
      })
      .eq("id", car.id);

    setSaving(false);
    if (error) {
      setStatusMsg(`Error: ${error.message}`);
      return;
    }
    onSaved();
    onClose();
  }

  async function saveFamily(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    const supabase = createClient();

    for (const m of membersForm) {
      const cleanEmail = m.invited_email.trim().toLowerCase();
      const { error } = await supabase
        .from("family_members")
        .update({
          display_name: m.display_name.trim() || "User",
          ...(m.isClaimed ? {} : { invited_email: cleanEmail || null }),
          default_car_id: m.default_car_id,
          notify_email: m.notify_email,
        })
        .eq("id", m.id);
      if (error) {
        setSaving(false);
        setStatusMsg(`Error saving ${m.display_name}: ${error.message}`);
        return;
      }
    }

    setSaving(false);
    setStatusMsg("Saved user accounts & default car assignments.");
    onSaved();
  }

  async function triggerTestDigest() {
    setSendingDigest(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/notifications/run", { method: "POST" });
      const data = (await res.json()) as {
        sentCount?: number;
        deliveredRecipients?: string[];
        inviteLinksSentTo?: string[];
        sandboxSkippedRecipients?: string[];
        warningMessage?: string;
        skippedReason?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Digest failed");
      if (data.skippedReason) {
        setStatusMsg(data.skippedReason);
      } else if (data.warningMessage) {
        setStatusMsg(data.warningMessage);
      } else {
        const list =
          data.deliveredRecipients && data.deliveredRecipients.length > 0
            ? ` (${data.deliveredRecipients.join(", ")})`
            : "";
        const invites =
          data.inviteLinksSentTo && data.inviteLinksSentTo.length > 0
            ? ` — included personal registration links for ${data.inviteLinksSentTo.join(
                " & "
              )}`
            : "";
        setStatusMsg(
          `Sent digest to ${data.sentCount ?? 0} inbox(es)${list}${invites}!`
        );
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to send digest");
    } finally {
      setSendingDigest(false);
    }
  }

  return (
    <AnimatedSheet open onClose={onClose} maxWidthClass="max-w-2xl">
      {(closeWithAnim) => (
        <>
        <div className="flex justify-center pt-2.5 sm:hidden shrink-0">
          <div className="h-1 w-10 rounded-full bg-zinc-700" />
        </div>
        <div className="flex items-center justify-between px-5 py-3.5 sm:py-4 border-b border-[var(--separator)] shrink-0">
          <div className="flex gap-1 p-1 rounded-full bg-[var(--surface-2)] ring-1 ring-[var(--separator)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setTab("car")}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === "car" ? "bg-[var(--surface)] text-[var(--label)] shadow-sm" : "text-[var(--label-2)] hover:text-[var(--label)]"
              }`}
            >
              <Car className="h-3.5 w-3.5" />
              Edit {car.nickname}
            </button>
            <button
              type="button"
              onClick={() => setTab("family")}
              className={`px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 cursor-pointer transition ${
                tab === "family" ? "bg-[var(--surface)] text-[var(--label)] shadow-sm" : "text-[var(--label-2)] hover:text-[var(--label)]"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Users (3)
            </button>
          </div>

          <button
            type="button"
            onClick={closeWithAnim}
            aria-label="Close"
            className="h-8 w-8 rounded-lg hover:bg-[var(--surface-3)] flex items-center justify-center text-[var(--label-2)] hover:text-[var(--label)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {statusMsg && (
            <div className="rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/30 px-3.5 py-2.5 text-xs text-sky-200">
              {statusMsg}
            </div>
          )}

          {tab === "car" ? (
            <form onSubmit={saveCar} className="space-y-3.5">
              {/* Car Avatar Photo Uploader */}
              <div className="flex items-center gap-4 p-4 rounded-2xl bg-[var(--surface-2)] ring-1 ring-[var(--separator)]">
                <div className="h-20 w-28 rounded-xl bg-[var(--surface)] border border-[var(--separator)] overflow-hidden flex items-center justify-center shrink-0 relative">
                  {avatarPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarPreview}
                      alt={car.nickname}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Car
                      className="h-7 w-7"
                      style={{ color: carForm.accent_color || "#38bdf8" }}
                    />
                  )}
                </div>
                <div className="space-y-1.5 flex-1 min-w-0">
                  <p className="text-xs font-medium text-[var(--label)]">
                    Car Photo / Avatar
                  </p>
                  <p className="text-[11px] text-[var(--label-2)]">
                    Auto-compressed to ~45 KB WebP so all 3 car photos fit in
                    a fraction of a megabyte.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <label className="px-3 py-1.5 rounded-lg apple-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      {avatarUploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Camera className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {avatarPreview ? "Change Photo" : "Upload Car Photo"}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        disabled={avatarUploading}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleAvatarUpload(f);
                        }}
                      />
                    </label>
                    {avatarPreview && (
                      <button
                        type="button"
                        disabled={avatarUploading}
                        onClick={handleRemoveAvatar}
                        className="px-2.5 py-1.5 rounded-lg bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-xs text-[var(--label-2)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5 text-red-400" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Nickname
                  </label>
                  <input
                    type="text"
                    required
                    value={carForm.nickname}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, nickname: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Make (Brand)
                  </label>
                  <input
                    type="text"
                    placeholder="Volkswagen / BMW / Dacia"
                    value={carForm.make}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, make: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Model
                  </label>
                  <input
                    type="text"
                    placeholder="Golf / Seria 3 / Duster"
                    value={carForm.model}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, model: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    License Plate
                  </label>
                  <input
                    type="text"
                    placeholder="AG-28-RCO"
                    value={carForm.license_plate}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        license_plate: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    VIN (Serie Șasiu — for AI Auto-Match)
                  </label>
                  <input
                    type="text"
                    maxLength={17}
                    placeholder="WVWZZZ..."
                    value={carForm.vin}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        vin: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Year
                  </label>
                  <input
                    type="number"
                    value={carForm.year}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        year: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Current Odometer (km)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={carForm.current_km}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        current_km: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Fuel
                  </label>
                  <select
                    value={carForm.fuel_type}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, fuel_type: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm"
                  >
                    <option value="petrol">Petrol (Benzină)</option>
                    <option value="diesel">Diesel (Motorină)</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="phev">Plug-in Hybrid</option>
                    <option value="ev">Electric</option>
                    <option value="lpg">GPL</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Oil Spec
                  </label>
                  <input
                    type="text"
                    placeholder="5W-30"
                    value={carForm.oil_spec}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, oil_spec: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Tire Size
                  </label>
                  <input
                    type="text"
                    placeholder="225/45 R17"
                    value={carForm.tire_size}
                    onChange={(e) =>
                      setCarForm((f) => ({ ...f, tire_size: e.target.value }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Service Interval (km)
                  </label>
                  <input
                    type="number"
                    step="500"
                    value={carForm.service_interval_km}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        service_interval_km: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Interval (Months)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="36"
                    value={carForm.service_interval_months}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        service_interval_months: Number(e.target.value),
                      }))
                    }
                    className="w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--label-2)] mb-1">
                    Accent Color
                  </label>
                  <input
                    type="color"
                    value={carForm.accent_color}
                    onChange={(e) =>
                      setCarForm((f) => ({
                        ...f,
                        accent_color: e.target.value,
                      }))
                    }
                    className="h-9 w-full rounded-xl bg-[var(--surface-2)] border border-[var(--separator)] p-1 cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--separator)]">
                <button
                  type="button"
                  onClick={closeWithAnim}
                  className="px-4 py-2 rounded-xl bg-[var(--surface-3)] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl apple-btn-primary text-xs font-semibold cursor-pointer"
                >
                  {saving ? "Saving…" : "Save Car Details"}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={saveFamily} className="space-y-4">
              <p className="text-xs text-[var(--label-2)]">
                Strictly 3 separate accounts:{" "}
                <strong className="text-[var(--label)]">
                  Rareș, Claudiu, and Mirela
                </strong>
                . Public registration is disabled — clicking{" "}
                <strong className="text-[var(--label)]">
                  Send Digest &amp; Register Links
                </strong>{" "}
                emails the garage status digest plus a private 7-day
                password-setup link to any account not yet activated.
              </p>

              <div className="space-y-3">
                {membersForm.map((m, idx) => (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-[var(--surface-2)] ring-1 ring-[var(--separator)] p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold tracking-wide text-[var(--accent)]">
                        {m.display_name || `User ${idx + 1}`}
                      </span>
                      <span
                        className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                          m.isClaimed
                            ? "bg-[var(--green-soft)] text-[var(--green)] border-[var(--green-border)]"
                            : "bg-[var(--orange-soft)] text-[var(--orange)] border-[var(--orange-border)]"
                        }`}
                      >
                        {m.isClaimed
                          ? "Password Active"
                          : "Pending Register Link"}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="text"
                        value={m.display_name}
                        onChange={(e) =>
                          setMembersForm((list) =>
                            list.map((item, i) =>
                              i === idx
                                ? { ...item, display_name: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="User Name"
                        className="rounded-lg bg-[var(--surface)] border border-[var(--separator)] px-3 py-1.5 text-xs"
                      />
                      <div className="relative">
                        <Mail className="h-3.5 w-3.5 text-[var(--label-3)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          readOnly={m.isClaimed}
                          title={
                            m.isClaimed
                              ? "Active login email (password already created)"
                              : "Invitation email for personal registration link"
                          }
                          value={m.invited_email}
                          onChange={(e) =>
                            setMembersForm((list) =>
                              list.map((item, i) =>
                                i === idx
                                  ? { ...item, invited_email: e.target.value }
                                  : item
                              )
                            )
                          }
                          placeholder="user@email.com"
                          className={`w-full rounded-lg bg-[var(--surface)] border border-[var(--separator)] pl-8 pr-2.5 py-1.5 text-xs ${
                            m.isClaimed
                              ? "text-[var(--label-2)] cursor-not-allowed"
                              : ""
                          }`}
                        />
                      </div>
                      <select
                        value={m.default_car_id ?? ""}
                        onChange={(e) =>
                          setMembersForm((list) =>
                            list.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    default_car_id: Number(e.target.value),
                                  }
                                : item
                            )
                          )
                        }
                        className="rounded-lg bg-[var(--surface)] border border-[var(--separator)] px-2.5 py-1.5 text-xs"
                      >
                        {cars.map((c) => (
                          <option key={c.id} value={c.id}>
                            Default: {c.nickname}
                          </option>
                        ))}
                      </select>
                    </div>

                    <label className="inline-flex items-center gap-2 text-xs text-[var(--label-2)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={m.notify_email}
                        onChange={(e) =>
                          setMembersForm((list) =>
                            list.map((item, i) =>
                              i === idx
                                ? { ...item, notify_email: e.target.checked }
                                : item
                            )
                          )
                        }
                        className="accent-sky-400"
                      />
                      <Bell className="h-3.5 w-3.5 text-[var(--label-2)]" />
                      <span>
                        Send 30 / 14 / 7 / 1-day expiration emails (ITP, RCA,
                        Rovinietă &amp; Service)
                      </span>
                    </label>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--separator)]">
                <button
                  type="button"
                  disabled={sendingDigest}
                  onClick={triggerTestDigest}
                  className="px-3.5 py-2 rounded-xl bg-[var(--surface-3)] hover:bg-[var(--separator-strong)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {sendingDigest
                    ? "Sending…"
                    : membersForm.some((m) => !m.isClaimed)
                    ? "Send Digest & Register Links"
                    : "Send Email Digest"}
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl apple-btn-primary text-xs font-semibold cursor-pointer"
                >
                  {saving ? "Saving…" : "Save Users & Defaults"}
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
