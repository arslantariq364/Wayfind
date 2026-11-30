"use client";

import { Camera, Check, Trash } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AvatarArt } from "@/components/avatar-art";
import { Button } from "@/components/ui/button";
import { AVATAR_PRESETS, resolvePreset, type AvatarPresetId } from "@/lib/avatars";
import { cn } from "@/lib/utils";

const OUTPUT_PX = 512;
const MAX_INPUT_BYTES = 15 * 1024 * 1024;

/** Centre-crop to a square and downscale in the browser, so uploads are small and EXIF-free. */
async function toSquareImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => {
    throw new Error("We couldn't read that image. Try a JPG, PNG or WebP.");
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const out = Math.min(OUTPUT_PX, side);
  const canvas = document.createElement("canvas");
  canvas.width = out;
  canvas.height = out;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser couldn't process that image.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, out, out);
  bitmap.close();

  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));
  // Browsers that can't encode WebP silently return PNG; JPEG keeps those small.
  const webp = await encode("image/webp");
  const blob = webp?.type === "image/webp" ? webp : await encode("image/jpeg");
  if (!blob) throw new Error("Your browser couldn't process that image.");
  return blob;
}

type Busy = "upload" | "remove" | AvatarPresetId | null;

export function AvatarPicker({
  userId,
  avatarUrl: initialUrl,
  preset: initialPreset,
  compact = false,
  dense = false,
  onChange,
}: {
  userId: string;
  avatarUrl: string | null;
  preset: string | null;
  compact?: boolean;
  /** Smallest layout: 5 across, no name labels, and the upload button row is dropped (the Upload tile does that job). */
  dense?: boolean;
  onChange?: (next: { avatarUrl: string | null; preset: string | null }) => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [prevInitial, setPrevInitial] = useState({ url: initialUrl, preset: initialPreset });
  const [avatarUrl, setAvatarUrl] = useState(initialUrl);
  const [preset, setPreset] = useState(initialPreset);
  const [busy, setBusy] = useState<Busy>(null);
  const [drag, setDrag] = useState(false);

  if (prevInitial.url !== initialUrl || prevInitial.preset !== initialPreset) {
    setPrevInitial({ url: initialUrl, preset: initialPreset });
    setAvatarUrl(initialUrl);
    setPreset(initialPreset);
  }

  const active = resolvePreset(preset, userId);
  const hasPhoto = Boolean(avatarUrl);

  const choosePreset = async (id: AvatarPresetId) => {
    if (busy || (!hasPhoto && active === id)) return;
    const prev = { avatarUrl, preset };
    setPreset(id);
    setAvatarUrl(null);
    onChange?.({ avatarUrl: null, preset: id });
    setBusy(id);
    try {
      const res = await fetch("/api/profile/avatar", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ preset: id }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't save your avatar");
      router.refresh();
    } catch (e) {
      setAvatarUrl(prev.avatarUrl);
      setPreset(prev.preset);
      onChange?.(prev);
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const upload = async (file: File) => {
    if (busy) return;
    if (!file.type.startsWith("image/")) return toast.error("That file isn't an image.");
    if (file.size > MAX_INPUT_BYTES) return toast.error("That image is over 15 MB.");
    setBusy("upload");
    try {
      const blob = await toSquareImage(file);
      const body = new FormData();
      body.append("file", blob, blob.type === "image/webp" ? "avatar.webp" : "avatar.jpg");
      const res = await fetch("/api/profile/avatar", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      const nextUrl = json.avatarUrl as string;
      setAvatarUrl(nextUrl);
      onChange?.({ avatarUrl: nextUrl, preset });
      toast.success("Profile photo updated");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const removePhoto = async () => {
    if (busy) return;
    setBusy("remove");
    try {
      const res = await fetch("/api/profile/avatar", { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Couldn't remove your photo");
      setAvatarUrl(null);
      onChange?.({ avatarUrl: null, preset });
      toast.success("Photo removed. Showing your avatar instead.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const tile =
    "relative block aspect-square w-full rounded-full outline-offset-[3px] outline-accent transition-transform duration-200 ease-out-expo motion-safe:hover:scale-[1.04] motion-safe:active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-fg/50 disabled:cursor-wait";
  const selectedRing = "outline-2";

  return (
    <div className={cn("grid", dense ? "gap-3" : "gap-5")}>
      <div
        role="radiogroup"
        aria-label="Avatar"
        className={cn(
          dense
            ? "grid max-w-[26rem] grid-cols-5 gap-x-3 gap-y-3"
            : cn("grid gap-x-3 gap-y-4", compact ? "grid-cols-3 sm:grid-cols-5" : "grid-cols-5 sm:grid-cols-9"),
        )}
      >
        {/* Photo / upload */}
        <div className="grid justify-items-center gap-1.5">
          <button
            type="button"
            role="radio"
            aria-checked={hasPhoto}
            aria-label={hasPhoto ? "Your photo (click to replace)" : "Upload a photo"}
            title={hasPhoto ? "Replace photo" : "Upload a photo"}
            disabled={busy !== null}
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              const f = e.dataTransfer.files[0];
              if (f) upload(f);
            }}
            className={cn(
              tile,
              "group overflow-hidden",
              hasPhoto
                ? selectedRing
                : "grid place-items-center border-[1.5px] border-dashed border-border-strong bg-surface-2 text-fg-muted hover:border-accent hover:text-accent-ink",
              drag && "border-accent bg-accent-soft text-accent-ink",
            )}
          >
            {hasPhoto && avatarUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatarUrl} alt="" className="size-full rounded-full object-cover" referrerPolicy="no-referrer" />
                <span className="absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  <Camera size={18} weight="bold" />
                </span>
              </>
            ) : (
              <Camera size={20} />
            )}
            {busy === "upload" && (
              <span className="absolute inset-0 grid place-items-center rounded-full bg-surface/70">
                <span className="size-4 animate-spin rounded-full border-2 border-accent border-r-transparent" />
              </span>
            )}
          </button>
          <span className={cn("text-[11px] text-fg-muted", dense && "sr-only")}>{hasPhoto ? "Photo" : "Upload"}</span>
        </div>

        {AVATAR_PRESETS.map((p) => {
          const selected = !hasPhoto && active === p.id;
          return (
            <div key={p.id} className="grid justify-items-center gap-1.5">
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={p.label}
                title={p.label}
                disabled={busy !== null && busy !== p.id}
                onClick={() => choosePreset(p.id)}
                className={cn(tile, selected && selectedRing, busy !== null && !selected && "opacity-60")}
              >
                <AvatarArt preset={p.id} className="size-full rounded-full" />
                {selected && (
                  <span className="absolute -bottom-0.5 -right-0.5 grid size-[18px] place-items-center rounded-full bg-accent text-accent-fg ring-2 ring-surface">
                    <Check size={10} weight="bold" />
                  </span>
                )}
              </button>
              <span className={cn("truncate text-[11px]", selected ? "font-medium text-fg" : "text-fg-muted", dense && "sr-only")}>
                {p.label}
              </span>
            </div>
          );
        })}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload(f);
        }}
      />

      <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-2", dense && !hasPhoto && "hidden")}>
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={busy === "upload"}
          disabled={busy !== null}
          onClick={() => inputRef.current?.click()}
        >
          {busy !== "upload" && <Camera size={14} />}
          {hasPhoto ? "Replace photo" : "Upload photo"}
        </Button>
        {hasPhoto && (
          <Button type="button" variant="ghost" size="sm" loading={busy === "remove"} disabled={busy !== null} onClick={removePhoto}>
            {busy !== "remove" && <Trash size={14} />}
            Remove photo
          </Button>
        )}
        <p className={cn("text-xs text-fg-subtle", dense && "hidden")}>
          {hasPhoto
            ? "Pick an avatar any time to switch back."
            : "JPG, PNG or WebP, cropped to a square. You can change it any time."}
        </p>
      </div>
    </div>
  );
}
