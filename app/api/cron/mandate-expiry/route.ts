import { NextRequest, NextResponse } from "next/server";
import { sendMandateExpiryAlerts } from "@/lib/mandate-expiry";

// Every morning: mandates entering their last 7 days, or on their last day, are notified in the app
// to the agent who generated them and to the managers (lib/mandate-expiry.ts).
export async function GET(request: NextRequest) {
  if (request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, ...await sendMandateExpiryAlerts() });
  } catch (error) {
    console.error("[cron/mandate-expiry]", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
