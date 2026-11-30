"use client";

import { Camera, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AvatarPicker } from "@/components/avatar-picker";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { useDialog } from "@/lib/use-dialog";

const noopSubscribe = () => () => {};

/**
 * Interactive profile banner avatar with an always-visible camera edit button.
 * Opens an accessible dialog to upload a custom photo or pick one of the preset avatars.
 */
export function ProfileAvatarButton({
  userId,
  name,
  avatarUrl: initialUrl,
  preset: initialPreset,
}: {
  userId: string;
  name?: string | null;
  avatarUrl: string | null;
  preset: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [prevInitial, setPrevInitial] = useState({ url: initialUrl, preset: initialPreset });
  const [avatarUrl, setAvatarUrl] = useState(initialUrl);
  const [preset, setPreset] = useState(initialPreset);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  if (prevInitial.url !== initialUrl || prevInitial.preset !== initialPreset) {
    setPrevInitial({ url: initialUrl, preset: initialPreset });
    setAvatarUrl(initialUrl);
    setPreset(initialPreset);
  }

  const close = useCallback(() => setOpen(false), []);

  useDialog({
    open,
    onClose: close,
    containerRef: dialogRef,
    initialFocusRef: closeBtnRef,
    returnFocusRef: triggerRef,
    lockScroll: true,
    trapFocus: true,
    restoreFocus: true,
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Change profile picture or avatar"
        title="Change photo or avatar"
        className="group relative inline-flex rounded-[1.6rem] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
      >
        <UserAvatar
          seed={userId}
          name={name}
          avatarUrl={avatarUrl}
          preset={preset}
          size={104}
          className="rounded-[1.6rem] ring-4 ring-surface"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid place-items-center rounded-[1.6rem] bg-black/40 text-xs font-medium text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100"
        >
          Change
        </span>
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 -right-1.5 grid size-9 place-items-center rounded-full bg-fg text-bg shadow-md ring-[3px] ring-surface transition-transform duration-200 group-hover:scale-105 group-active:scale-95"
        >
          <Camera size={16} weight="bold" />
        </span>
      </button>

      {mounted &&
        createPortal(
          <AnimatePresence>
            {open && (
              <div
                className="fixed inset-0 z-50 grid place-items-center p-4"
                role="dialog"
                aria-modal="true"
                aria-labelledby="avatar-dialog-title"
              >
                <motion.div
                  className="fixed inset-0 bg-black/45 backdrop-blur-[2px]"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={close}
                />
                <motion.div
                  ref={dialogRef}
                  tabIndex={-1}
                  initial={{ opacity: 0, scale: 0.96, y: 10 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 10 }}
                  transition={{ type: "spring", stiffness: 360, damping: 30 }}
                  className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-[24px] bg-surface p-5 text-fg shadow-[0_28px_70px_-20px_oklch(0.15_0.02_260/0.45)] ring-1 ring-border outline-none sm:p-6"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar
                        seed={userId}
                        name={name}
                        avatarUrl={avatarUrl}
                        preset={preset}
                        size={44}
                        className="rounded-2xl ring-1 ring-border"
                      />
                      <div className="min-w-0">
                        <h2 id="avatar-dialog-title" className="text-base font-semibold tracking-tight">
                          Profile picture
                        </h2>
                        <p className="mt-0.5 text-xs text-fg-muted">
                          Choose an avatar or upload your own photo. Changes save instantly.
                        </p>
                      </div>
                    </div>
                    <button
                      ref={closeBtnRef}
                      type="button"
                      onClick={close}
                      aria-label="Close profile picture picker"
                      className="grid size-9 shrink-0 place-items-center rounded-xl text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="mt-5">
                    <AvatarPicker
                      userId={userId}
                      avatarUrl={avatarUrl}
                      preset={preset}
                      compact
                      onChange={(next) => {
                        setAvatarUrl(next.avatarUrl);
                        setPreset(next.preset);
                      }}
                    />
                  </div>

                  <div className="mt-6 flex justify-end border-t border-border pt-4">
                    <Button type="button" size="sm" onClick={close}>
                      Done
                    </Button>
                  </div>
                </motion.div>
              </div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
