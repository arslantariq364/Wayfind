import { NextResponse, type NextRequest } from "next/server";
import { geocodeVenue } from "@/lib/geocode";
import { createClient } from "@/lib/supabase/server";

/**
 * Turns an event's location into coordinates at venue level where possible
 * (see src/lib/geocode.ts). `hint` carries the event title and organiser, which
 * often name the venue when the location is just "Lahore, Pakistan".
 * Signed-in users only; answers are cached in memory and by the browser.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const q = (request.nextUrl.searchParams.get("q") ?? "").trim();
  const hint = (request.nextUrl.searchParams.get("hint") ?? "").trim().slice(0, 300);
  if (q.length < 2 || q.length > 200 || /^(online|remote|virtual|worldwide|anywhere)$/i.test(q)) {
    return NextResponse.json({ error: "Not a physical location" }, { status: 400 });
  }

  const hit = await geocodeVenue(q, hint);
  if (!hit) {
    return NextResponse.json({ error: "Location not found" }, { status: 404, headers: { "Cache-Control": "private, max-age=3600" } });
  }
  return NextResponse.json(hit, { headers: { "Cache-Control": "private, max-age=604800" } });
}
