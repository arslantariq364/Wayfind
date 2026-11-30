import { NextResponse, type NextRequest } from "next/server";
import { resolveOfficialLogo } from "@/lib/logo-resolver";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const url = searchParams.get("url");
  const org = searchParams.get("org");
  const source = searchParams.get("source");

  const resolved = await resolveOfficialLogo({ url, org, source });
  if (!resolved) {
    return new NextResponse(null, {
      status: 404,
      headers: { "Cache-Control": "public, max-age=3600" },
    });
  }

  const headers: Record<string, string> = {
    "Content-Type": resolved.contentType,
    "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
    "X-Content-Type-Options": "nosniff",
  };
  if (resolved.contentType === "image/svg+xml") {
    headers["Content-Security-Policy"] = "sandbox";
  }

  return new NextResponse(Buffer.from(resolved.bytes), { status: 200, headers });
}
