import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await getAuthContext();
  if (!auth) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      profile: null,
    });
  }
  return NextResponse.json({
    authenticated: true,
    user: auth.user,
    profile: auth.profile,
  });
}
