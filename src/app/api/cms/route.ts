import { NextResponse } from "next/server";
import { getSiteCms } from "@/lib/cms";

export const dynamic = "force-dynamic";

export async function GET() {
  const cms = await getSiteCms();
  return NextResponse.json({
    success: true,
    cms,
  });
}
