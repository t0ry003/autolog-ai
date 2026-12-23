import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  if (!claimsData?.claims) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { storagePath } = (await request.json()) as { storagePath?: string };
  if (!storagePath) {
    return NextResponse.json({ error: "Missing storagePath" }, { status: 400 });
  }

  const { data, error } = await supabase.storage
    .from("car-vault")
    .createSignedUrl(storagePath, 3600);

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      { error: error?.message || "Could not create signed URL" },
      { status: 400 }
    );
  }

  return NextResponse.json({ signedUrl: data.signedUrl });
}
