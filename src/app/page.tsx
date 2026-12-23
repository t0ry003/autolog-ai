import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  GarageDashboard,
  UnauthorizedHouseholdScreen,
} from "@/components/GarageDashboard";

async function GarageContent() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const claims = claimsData?.claims;

  if (!claims || !claims.sub) {
    redirect("/login");
  }

  const userId = String(claims.sub);
  const userEmail = String(claims.email ?? "");

  await supabase.rpc("claim_my_family_slot");

  const [
    { data: familyMembers },
    { data: cars },
    { data: complianceItems },
    { data: serviceRecords },
  ] = await Promise.all([
    supabase
      .from("family_members")
      .select("*")
      .order("id", { ascending: true }),
    supabase.from("cars").select("*").order("id", { ascending: true }),
    supabase
      .from("compliance_items")
      .select("*")
      .order("expires_at", { ascending: true }),
    supabase
      .from("service_records")
      .select("*")
      .order("service_date", { ascending: false }),
  ]);

  const members = familyMembers ?? [];
  if (members.length === 0 || !cars || cars.length === 0) {
    return <UnauthorizedHouseholdScreen email={userEmail} />;
  }

  // Batch-generate signed URLs strictly for compressed Car Avatars (zero document binaries!)
  const carAvatarUrls: Record<number, string> = {};
  const carsWithAvatars = cars.filter((c) => c.avatar_path && c.avatar_path.trim() !== "");
  if (carsWithAvatars.length > 0) {
    const { data: signedList } = await supabase.storage
      .from("car-avatars")
      .createSignedUrls(
        carsWithAvatars.map((c) => c.avatar_path),
        86400
      );
    if (signedList) {
      carsWithAvatars.forEach((car, idx) => {
        const url = signedList[idx]?.signedUrl;
        if (url) carAvatarUrls[car.id] = url;
      });
    }
  }

  const currentMember =
    members.find((m) => m.user_id === userId) ??
    members.find(
      (m) =>
        m.invited_email &&
        m.invited_email.toLowerCase() === userEmail.toLowerCase()
    ) ??
    members[0];

  return (
    <GarageDashboard
      userEmail={userEmail}
      currentMember={currentMember}
      familyMembers={members}
      cars={cars}
      carAvatarUrls={carAvatarUrls}
      complianceItems={complianceItems ?? []}
      serviceRecords={serviceRecords ?? []}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center text-xs font-mono">
          Loading Miracol AutoLog AI…
        </div>
      }
    >
      <GarageContent />
    </Suspense>
  );
}
