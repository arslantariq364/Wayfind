"use client";

import { CaretDown, CaretUp, Plus, Trash, X } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";

const COMPACT_LIMIT = 18;

export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder = "Type and press Enter",
  id,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  suggestions?: string[];
  placeholder?: string;
  id?: string;
}) {
  const [draft, setDraft] = useState("");
  const [expanded, setExpanded] = useState(false);
  const autoId = useId();
  const inputId = id ?? autoId;
  const lower = new Set(value.map((v) => v.toLowerCase()));

  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const next = [...value];
    for (const p of parts) {
      if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) {
        next.push(p);
      }
    }
    onChange(next);
    setDraft("");
  };

  const remaining = suggestions.filter(
    (s) => !lower.has(s.toLowerCase()) && (!draft || s.toLowerCase().includes(draft.toLowerCase())),
  );

  const hasOverflow = value.length > COMPACT_LIMIT;
  const visibleTags = expanded || !hasOverflow ? value : value.slice(0, COMPACT_LIMIT);
  const hiddenCount = Math.max(0, value.length - COMPACT_LIMIT);

  return (
    <div className="grid gap-2.5">
      {/* Toolbar: count, expand/collapse when large, and Clear all */}
      {value.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-bg-subtle/70 px-3 py-1.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="rounded-md bg-accent-soft px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-accent-ink">
              {value.length}
            </span>
            <span className="font-medium text-fg-muted">
              {value.length === 1 ? "item added" : "items added"}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {hasOverflow && (
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-soft/60 max-lg:h-10 max-lg:px-3"
              >
                {expanded ? (
                  <>
                    Show compact <CaretUp size={11} weight="bold" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    Show all ({value.length}) <CaretDown size={11} weight="bold" aria-hidden="true" />
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onChange([]);
                setExpanded(false);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs font-medium text-fg-muted transition-colors hover:bg-danger/10 hover:text-danger max-lg:h-10 max-lg:px-3"
            >
              <Trash size={12} weight="duotone" aria-hidden="true" />
              <span>Clear all</span>
            </button>
          </div>
        </div>
      )}

      <div
        className="flex min-h-11 flex-wrap items-center gap-1.5 max-lg:scroll-mb-28 rounded-xl border border-border bg-surface p-2 transition-[border-color,box-shadow] focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15"
        onClick={() => document.getElementById(inputId)?.focus()}
      >
        <AnimatePresence initial={false}>
          {visibleTags.map((t) => (
            <motion.span
              key={t}
              layout
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 28 }}
              className="inline-flex max-w-full items-center gap-1 rounded-lg bg-accent-soft py-1 pl-2.5 pr-1 text-[13px] font-medium text-accent-ink max-lg:py-0 max-lg:pr-0.5"
            >
              <span className="min-w-0 break-words">{t}</span>
              <button
                type="button"
                aria-label={`Remove ${t}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(value.filter((v) => v !== t));
                }}
                className="grid size-5 shrink-0 place-items-center rounded-md transition-colors hover:bg-accent/25 max-lg:size-9"
              >
                <X size={11} weight="bold" />
              </button>
            </motion.span>
          ))}
        </AnimatePresence>

        {!expanded && hiddenCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-accent/35 bg-surface-2 px-2.5 py-1 text-xs font-semibold text-accent-ink transition-colors hover:bg-accent-soft max-lg:min-h-10"
          >
            +{hiddenCount} more
          </button>
        )}

        <input
          id={inputId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === ",") && draft.trim()) {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => draft.trim() && add(draft)}
          placeholder={value.length ? "Add another…" : placeholder}
          className="h-8 min-w-36 flex-1 bg-transparent px-2 text-sm outline-none placeholder:text-fg-subtle max-lg:h-10 max-lg:text-base"
        />
      </div>

      {remaining.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 max-lg:gap-2">
          <span className="mr-1 text-[11px] font-medium text-fg-subtle">Quick add:</span>
          {remaining.slice(0, 14).map((s, i) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg border border-dashed border-border bg-surface/60 px-2 py-1 text-xs text-fg-muted max-lg:min-h-10 max-lg:px-3 transition-colors hover:border-accent hover:bg-accent-soft/40 hover:text-accent-ink",
                i >= 8 && "max-lg:hidden",
              )}
            >
              <Plus size={10} weight="bold" />
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
