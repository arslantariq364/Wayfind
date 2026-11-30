import { MagnifyingGlass } from "@phosphor-icons/react/dist/ssr";

export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="relative flex flex-col items-center overflow-hidden rounded-[2rem] border border-border/80 bg-surface/70 px-6 py-16 text-center shadow-2xs backdrop-blur-md">
      <span className="grid size-14 place-items-center rounded-2xl bg-accent-soft text-accent-ink ring-1 ring-accent/25 shadow-2xs">
        <MagnifyingGlass size={24} weight="duotone" />
      </span>
      <h3 className="mt-4 text-base font-bold tracking-tight text-fg">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-fg-muted">{body}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
