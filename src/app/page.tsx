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
    { data: documents },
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
    supabase
      .from("documents")
      .select("*")
      .order("created_at", { ascending: false }),
  ]);

  const members = familyMembers ?? [];
  if (members.length === 0 || !cars || cars.length === 0) {
    return <UnauthorizedHouseholdScreen email={userEmail} />;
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
      userId={userId}
      userEmail={userEmail}
      currentMember={currentMember}
      familyMembers={members}
      cars={cars}
      complianceItems={complianceItems ?? []}
      serviceRecords={serviceRecords ?? []}
      documents={documents ?? []}
    />
  );
}

export default function HomePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center text-xs font-mono">
          Loading Family Garage…
        </div>
      }
    >
      <GarageContent />
    </Suspense>
  );
}
