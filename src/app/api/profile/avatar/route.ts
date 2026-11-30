import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { AVATAR_BUCKET, AVATAR_MAX_BYTES, AVATAR_PRESET_IDS } from "@/lib/avatars";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/*
 * Avatar endpoints. All writes go through the user's own Supabase session, so
 * RLS on profiles + the owner-only storage policies (migration 0003) apply.
 *
 *   PUT    { preset }        pick a preset illustration (replaces any photo)
 *   POST   multipart "file"  upload a photo (webp/png/jpeg, ≤ 2 MB)
 *   DELETE                   remove the photo, falling back to the preset
 */

async function getUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Delete every stored photo for this user except `keep`. Best effort. */
async function cleanupPhotos(supabase: Supabase, userId: string, keep?: string) {
  const { data, error } = await supabase.storage.from(AVATAR_BUCKET).list(userId, { limit: 100 });
  if (error || !data?.length) return;
  const stale = data.map((f) => `${userId}/${f.name}`).filter((p) => p !== keep);
  if (stale.length) await supabase.storage.from(AVATAR_BUCKET).remove(stale);
}

function sniffImage(bytes: Uint8Array): { type: string; ext: string } | null {
  const at = (i: number) => bytes[i];
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (at(0) === 0x89 && at(1) === 0x50 && at(2) === 0x4e && at(3) === 0x47) return { type: "image/png", ext: "png" };
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

const PresetBody = z.object({ preset: z.enum(AVATAR_PRESET_IDS) });

export async function PUT(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const parsed = PresetBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Unknown avatar" }, { status: 400 });

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
  const { error } = await admin
    .from("profiles")
    .upsert(
      { id: user.id, email: user.email ?? null, avatar_preset: parsed.data.preset, avatar_url: null },
      { onConflict: "id" },
    );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await cleanupPhotos(supabase, user.id);
  return NextResponse.json({ ok: true, preset: parsed.data.preset, avatarUrl: null });
}

export async function POST(request: NextRequest) {
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "No image received" }, { status: 400 });
  if (file.size === 0) return NextResponse.json({ error: "That image is empty" }, { status: 400 });
  if (file.size > AVATAR_MAX_BYTES) return NextResponse.json({ error: "Image must be under 2 MB" }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffImage(bytes);
  if (!kind) return NextResponse.json({ error: "Use a JPG, PNG or WebP image" }, { status: 415 });

  // A fresh name per upload busts browser/CDN caches without query-string tricks.
  const path = `${user.id}/${Date.now()}.${kind.ext}`;
  const bucket = supabase.storage.from(AVATAR_BUCKET);
  const { error: uploadError } = await bucket.upload(path, bytes, {
    contentType: kind.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (uploadError) return NextResponse.json({ error: uploadError.message }, { status: 500 });

  const avatarUrl = bucket.getPublicUrl(path).data.publicUrl;
  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
  const { error } = await admin
    .from("profiles")
    .upsert({ id: user.id, email: user.email ?? null, avatar_url: avatarUrl }, { onConflict: "id" });
  if (error) {
    await bucket.remove([path]);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  await cleanupPhotos(supabase, user.id, path);
  return NextResponse.json({ ok: true, avatarUrl });
}

export async function DELETE() {
  const { supabase, user } = await getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const admin = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabase;
  const { error } = await admin
    .from("profiles")
    .upsert({ id: user.id, email: user.email ?? null, avatar_url: null }, { onConflict: "id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await cleanupPhotos(supabase, user.id);
  return NextResponse.json({ ok: true, avatarUrl: null });
}
