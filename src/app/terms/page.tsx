import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText, CheckCircle, Warning, Scales, ShieldCheck } from "@phosphor-icons/react/dist/ssr";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Terms of Service | ${SITE.name}`,
  description: "Terms and conditions governing your use of the Wayfind Opportunity Hub platform, aggregated listings, and matching tools.",
};

export default function TermsPage() {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      {/* Header */}
      <header className="border-b border-border bg-surface/80 backdrop-blur sticky top-0 z-30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg max-lg:-my-3 max-lg:py-3">
            <ArrowLeft size={16} /> Back to Wayfind
          </Link>
          <span className="text-xs font-mono text-fg-subtle">Last Updated: November 2026</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="border-b border-border pb-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <Scales size={14} weight="fill" /> Platform Agreement
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl text-fg">Wayfind Terms of Service</h1>
          <p className="mt-3 text-base text-fg-muted leading-relaxed">
            Please review these Terms of Service before using Wayfind Opportunity Hub. By creating an account or accessing
            our services, you agree to comply with and be bound by these terms.
          </p>
        </div>

        <div className="mt-10 space-y-10 text-sm leading-relaxed text-fg-muted">
          {/* Section 1 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-raised font-mono text-xs">1</span>
              <h2>Purpose &amp; Permitted Use</h2>
            </div>
            <p>
              Wayfind provides an intelligent aggregation and discovery hub for technical internships, software jobs,
              hackathons, academic research fellowships, competitive programming contests, courses, and scholarships.
            </p>
            <p>
              Users are granted a non-exclusive, revocable license to access the platform for individual, non-commercial
              educational and career advancement purposes. Scraping or bulk extraction of platform data without express
              authorization is strictly prohibited.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <FileText size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>Opportunity Listings &amp; Employer Disclaimers</h2>
            </div>
            <p>
              Wayfind aggregates listings from verified public APIs, developer feeds, and partner institutions:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong className="text-fg">Third-Party Opportunities:</strong> Wayfind is not an employer, scholarship sponsor, or event host. All applications, interviews, hiring decisions, and awards are administered exclusively by the respective third-party organizations.</li>
              <li><strong className="text-fg">Official Verification:</strong> While we employ conservative freshness and eligibility validation algorithms, application deadlines, compensation figures, and regional eligibility criteria are subject to change by employers without notice. Users are required to inspect the official host webpage prior to submitting applications.</li>
              <li><strong className="text-fg">External Links:</strong> Application links direct users to third-party employer sites (e.g., Greenhouse, Lever, Ashby, Devpost, Kaggle). Wayfind is not responsible for the content, privacy practices, or availability of external hosts.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <CheckCircle size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>User Conduct &amp; Account Integrity</h2>
            </div>
            <p>As a registered user, you agree to:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>Provide accurate credentials, education levels, and resume details.</li>
              <li>Maintain the security of your authentication sessions and credentials.</li>
              <li>Refrain from attempting to bypass platform access controls, rate limits, or user isolation boundaries.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <Warning size={18} className="text-warn" />
              <h2>Limitation of Liability</h2>
            </div>
            <p>
              The Wayfind platform and match insights are provided &quot;as is&quot; without warranties of any kind, either express
              or implied. Under no circumstances shall Wayfind or its maintainers be liable for any indirect, incidental, or
              consequential damages arising from missed deadlines, application rejections, or temporary service interruptions.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <ShieldCheck size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>Termination &amp; Account Closure</h2>
            </div>
            <p>
              You may terminate your account at any time using the account deletion feature in your profile settings. Upon
              termination, your personal profile, uploaded resume summaries, and saved opportunities will be permanently
              erased from our database.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
