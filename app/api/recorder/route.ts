import { NextResponse } from "next/server";
import { daySummary, utcDay } from "@/lib/recorder/record";

export const dynamic = "force-dynamic";

/** GET /api/recorder — how many games were recorded today and yesterday, to check the daily job runs. */
export async function GET() {
  const today = utcDay(new Date());
  const yesterday = new Date(today.getTime() - 86_400_000);
  return NextResponse.json({ today: await daySummary(today), yesterday: await daySummary(yesterday) });
}
