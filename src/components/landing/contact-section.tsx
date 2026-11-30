"use client";

// FAQs and Contact as two equal panels side by side, each with its own heading: the questions on the
// left, a short contact form on the right. Same size, same padding, same height. Stacks on small screens;
// #faq and #contact both resolve.

import { ArrowRight, Check, CheckCircle, Copy, EnvelopeSimple } from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { FaqList } from "@/components/landing/faq";
import { CONTAINER } from "@/components/landing/section-heading";
import { useReducedMotionSafe } from "@/lib/use-reduced-motion-safe";

const ACCESS_KEY = (process.env.NEXT_PUBLIC_WEB3FORMS_ACCESS_KEY ?? "").trim();
const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "").trim();

type State = "idle" | "sending" | "sent" | "draft" | "error";

type PreparedMessage = {
  subject: string;
  body: string;
  mailtoHref: string;
};

function SimpleContactForm() {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const [prepared, setPrepared] = useState<PreparedMessage | null>(null);
  const [copied, setCopied] = useState(false);
  const reduced = useReducedMotionSafe();

  async function copyPrepared() {
    if (!prepared) return;
    try {
      await navigator.clipboard.writeText(`Subject: ${prepared.subject}\n\n${prepared.body}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (data.get("botcheck")) return; // honeypot filled: silently ignore
    const name = String(data.get("name") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    const problem = !name || !email
      ? "Please fill in your name and email."
      : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
        ? "That email doesn't look right."
        : message.length < 10
          ? "Please write a little more so we can help."
          : null;
    if (problem) {
      setError(problem);
      setState("error");
      return;
    }

    const subject = `Wayfind · Message from ${name}`;

    if (!ACCESS_KEY) {
      const formattedBody = [`From: ${name} <${email}>`, "", message].join("\n");
      const mailtoHref = `mailto:${encodeURIComponent(CONTACT_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(formattedBody)}`;
      setPrepared({ subject, body: formattedBody, mailtoHref });
      setCopied(false);
      setError(null);
      setState("draft");
      form.reset();
      return;
    }

    setState("sending");
    setError(null);
    try {
      const body = new FormData();
      body.append("access_key", ACCESS_KEY);
      body.append("subject", subject);
      body.append("from_name", "Wayfind website");
      body.append("replyto", email);
      body.append("name", name);
      body.append("email", email);
      body.append("message", message);
      body.append("page", window.location.href);
      const res = await fetch("https://api.web3forms.com/submit", { method: "POST", body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || "Could not send your message.");
      setState("sent");
      form.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send your message.");
      setState("error");
    }
  }

  return (
    <motion.div
      initial={reduced ? false : { opacity: 0, y: 14 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-8% 0px" }}
      transition={{ type: "spring", stiffness: 110, damping: 22 }}
      className="relative flex flex-1 flex-col"
    >
      <AnimatePresence mode="wait" initial={false}>
        {state === "sent" ? (
          <motion.div
            key="sent"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 22 }}
            className="flex min-h-[300px] flex-col items-center justify-center text-center"
          >
            <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <CheckCircle size={30} weight="fill" />
            </span>
            <h3 className="mt-4 text-xl font-semibold tracking-tight">Message sent</h3>
            <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-fg-muted">
              Thanks for reaching out. We’ll reply to the email you gave us.
            </p>
            <button
              type="button"
              onClick={() => setState("idle")}
              className="mt-5 inline-flex h-10 max-lg:h-11 items-center rounded-xl border border-border px-4 text-sm font-medium transition-colors hover:bg-surface-2"
            >
              Send another message
            </button>
          </motion.div>
        ) : state === "draft" && prepared ? (
          <motion.div
            key="draft"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: "spring", stiffness: 200, damping: 22 }}
            className="flex min-h-[300px] flex-col items-center justify-center text-center"
          >
            <span className="grid size-13 place-items-center rounded-full bg-accent-soft text-accent-ink">
              <EnvelopeSimple size={26} weight="duotone" />
            </span>
            <h3 className="mt-3.5 text-xl font-semibold tracking-tight">Message ready to send</h3>
            <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-fg-muted">
              Open it in your email app or copy the message below.
            </p>
            <div className="mt-3.5 w-full rounded-xl border border-border bg-bg p-3 text-left">
              <p className="truncate text-xs font-semibold text-fg">{prepared.subject}</p>
              <pre className="mt-1.5 max-h-28 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-fg-muted">
                {prepared.body}
              </pre>
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <a
                href={prepared.mailtoHref}
                className="inline-flex h-10 max-lg:h-11 items-center gap-2 rounded-xl bg-fg px-4 text-xs font-semibold text-bg transition-transform active:scale-[0.98]"
              >
                <EnvelopeSimple size={15} weight="bold" />
                Open email app
              </a>
              <button
                type="button"
                onClick={copyPrepared}
                className="inline-flex h-10 max-lg:h-11 items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 text-xs font-medium text-fg transition-colors hover:bg-surface-2"
              >
                {copied ? <Check size={14} weight="bold" className="text-accent-ink" /> : <Copy size={14} />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                setPrepared(null);
                setCopied(false);
                setState("idle");
              }}
              className="mt-3 text-xs font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline"
            >
              Send another message
            </button>
          </motion.div>
        ) : (
          <motion.form
            key="form"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onSubmit={onSubmit}
            onChange={() => {
              if (state === "error") {
                setError(null);
                setState("idle");
              }
            }}
            noValidate
            className="flex flex-1 flex-col gap-4"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name" name="name" placeholder="Ayesha Khan" autoComplete="name" required />
              <Field label="Email" name="email" type="email" placeholder="you@university.edu" autoComplete="email" required />
            </div>

            <label className="flex flex-1 flex-col gap-1.5">
              <span className="text-[13.5px] font-medium">Message</span>
              <textarea
                name="message"
                required
                rows={4}
                maxLength={3000}
                placeholder="Tell us what you have in mind…"
                className="min-h-[96px] w-full flex-1 resize-none rounded-xl border border-border bg-surface px-3.5 py-3 text-sm max-lg:text-base leading-relaxed outline-none transition-[border-color,box-shadow] placeholder:text-fg-subtle focus:border-accent focus:ring-4 focus:ring-accent/15"
              />
            </label>

            {/* Honeypot */}
            <input type="checkbox" name="botcheck" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />

            <AnimatePresence>
              {state === "error" && error && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  role="alert"
                  className="rounded-xl bg-danger/10 px-3 py-2 text-xs text-danger"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={state === "sending"}
              className="group inline-flex h-11 items-center justify-center gap-2 rounded-full bg-fg text-[14px] font-semibold text-bg transition-[transform,opacity] hover:opacity-90 active:scale-[0.98] disabled:opacity-70"
            >
              {state === "sending" ? (
                <>
                  <span className="size-4 animate-spin rounded-full border-2 border-bg border-r-transparent" /> Sending…
                </>
              ) : (
                <>
                  Send message <ArrowRight size={15} weight="bold" className="transition-transform group-hover:translate-x-0.5" />
                </>
              )}
            </button>
            <p className="text-center text-xs text-fg-subtle">We only use your email to reply to you.</p>
          </motion.form>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function PanelHead({ id, title, accent, sub }: { id?: string; title: string; accent: string; sub: string }) {
  return (
    <div className="mb-5 lg:mb-6">
      <h2 id={id} className="text-balance text-[1.55rem] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[2.1rem]">
        {title}{" "}
        <em className="font-serif text-[1.1em] font-normal italic leading-none tracking-[-0.02em] text-brand">{accent}</em>
      </h2>
      <p className="mt-2 max-w-md text-pretty text-[15px] leading-relaxed text-fg-muted">{sub}</p>
    </div>
  );
}

const PANEL = "flex flex-col rounded-[28px] border border-border bg-bg-subtle p-6 sm:p-8 lg:min-h-[560px] lg:p-9";

export function ContactSection() {
  return (
    <section className="relative isolate scroll-mt-16 overflow-hidden border-t border-border py-16 lg:py-20">
      <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-1/3 -z-10 size-[420px] rounded-full bg-accent-soft/70 blur-3xl" />
      <div className={CONTAINER}>
        <div className="grid items-stretch gap-6 lg:grid-cols-2 lg:gap-8">
          {/* FAQs */}
          <div id="faq" aria-labelledby="faq-title" role="region" className={`${PANEL} scroll-mt-20`}>
            <PanelHead id="faq-title" title="Frequently asked" accent="questions." sub="The short version of how Wayfind works, in five answers." />
            <FaqList />
          </div>

          {/* Contact */}
          <div id="contact" aria-labelledby="contact-title" role="region" className={`${PANEL} scroll-mt-20`}>
            <PanelHead id="contact-title" title="Get in" accent="touch." sub="Anything the answers don’t cover? Write to us and we’ll reply by email." />
            <SimpleContactForm />
          </div>
        </div>
      </div>
    </section>
  );
}

function Field({
  label,
  name,
  type = "text",
  placeholder,
  autoComplete,
  required,
}: {
  label: string;
  name: string;
  type?: string;
  placeholder?: string;
  autoComplete?: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-1.5">
      <span className="text-[13.5px] font-medium">{label}</span>
      <input
        name={name}
        type={type}
        required={required}
        placeholder={placeholder}
        autoComplete={autoComplete}
        maxLength={200}
        className="h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm max-lg:text-base outline-none transition-[border-color,box-shadow] placeholder:text-fg-subtle focus:border-accent focus:ring-4 focus:ring-accent/15"
      />
    </label>
  );
}
