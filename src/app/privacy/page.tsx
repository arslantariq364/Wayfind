import { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck, Lock, Robot, EyeSlash, Trash } from "@phosphor-icons/react/dist/ssr";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: `Privacy Policy | ${SITE.name}`,
  description: "Learn how Wayfind handles your profile data, resume parsing, Gemini AI processing, storage security, and data deletion rights.",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-dvh bg-bg text-fg">
      {/* Header */}
      <header className="border-b border-border bg-surface/80 backdrop-blur sticky top-0 z-30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="inline-flex items-center gap-2 text-sm font-medium text-fg-muted hover:text-fg max-lg:-my-3 max-lg:py-3">
            <ArrowLeft size={16} /> Back to Wayfind
          </Link>
          <span className="text-xs font-mono text-fg-subtle">Effective Date: November 2026</span>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:py-16">
        <div className="border-b border-border pb-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            <ShieldCheck size={14} weight="fill" /> Your Data &amp; Privacy
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight sm:text-4xl text-fg">Wayfind Privacy Policy</h1>
          <p className="mt-3 text-base text-fg-muted leading-relaxed">
            At Wayfind, we believe job and internship discovery should respect applicant privacy. We are committed to
            transparent data processing, strict access control, and zero exploitation of your personal resume documents.
          </p>
        </div>

        <div className="mt-10 space-y-10 text-sm leading-relaxed text-fg-muted">
          {/* Section 1 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-surface-raised font-mono text-xs">1</span>
              <h2>Information We Collect</h2>
            </div>
            <p>We collect only the minimum information necessary to match you with relevant tech and engineering opportunities:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong className="text-fg">Account Information:</strong> Your email address and authenticated user ID via Supabase Auth (or third-party OAuth providers such as Google or GitHub).</li>
              <li><strong className="text-fg">Profile Attributes:</strong> Full name, student or professional seniority tier, education background, city and country of residence, career goals, technical skills, and preferred opportunity categories.</li>
              <li><strong className="text-fg">Resume &amp; CV Content:</strong> Text extracted strictly in volatile server memory from uploaded PDF, DOC, DOCX, or plain text documents to identify technical proficiencies, education credentials, and experience history. Uploaded resume files analyzed directly are processed in volatile memory; when stored in private user storage buckets, documents are accessible exclusively to the authenticated user and deleted permanently upon user request or account deletion.</li>
              <li><strong className="text-fg">Platform Interactions:</strong> Saved listings, applied records, search preferences, and generated AI match fit analyses.</li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <Lock size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>Storage &amp; Data Security Architecture</h2>
            </div>
            <p>
              Your personal profile data is securely stored in Supabase Postgres protected by PostgreSQL Row-Level Security (RLS) policies:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong className="text-fg">Strict Isolation:</strong> You can only read and update your own profile records, saved opportunities, match scores, and notifications. Other users cannot inspect your data.</li>
              <li><strong className="text-fg">Volatile In-Memory Resume Processing:</strong> Uploaded resume documents processed via direct file extraction are parsed purely in temporary memory during text extraction and are discarded immediately afterward.</li>
              <li><strong className="text-fg">Private File Storage:</strong> Any private user assets (such as profile avatar images and user-uploaded resume documents) are stored in non-public Supabase storage buckets restricted by PostgreSQL Row-Level Security (RLS) policies to authenticated owner access. Public URLs are never provisioned.</li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <Robot size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>Google Gemini AI &amp; Third-Party Processing</h2>
            </div>
            <p>
              We integrate Google Gemini (via Google AI Studio / Vertex AI) to provide intelligent resume structuring and
              evidence-based opportunity fit assessments:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong className="text-fg">Structured Plain-Text Only:</strong> Gemini analyzes extracted plain text to detect skills, tools, and seniority levels. We do not transmit binary PDF or raw document files to external LLM providers.</li>
              <li><strong className="text-fg">Personal Fit Insights:</strong> When requested, Gemini evaluates opportunity descriptions against your structured profile to highlight strengths and requirements. A deterministic rule-based fallback algorithm is used when API quotas or connectivity interruptions occur.</li>
              <li><strong className="text-fg">No Foundation Model Training:</strong> Under commercial enterprise API terms for Google Gemini Developer API and Vertex AI, customer prompts, resume snippets, and inference inputs are not utilized to train or fine-tune Google foundation models.</li>
              <li><strong className="text-fg">Ephemeral AI Inference:</strong> Data transmitted to Google Gemini is evaluated in real time during the request lifecycle. No personal candidate profiles or resume contents are retained on external AI servers.</li>
            </ul>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <EyeSlash size={18} className="text-emerald-600 dark:text-emerald-400" />
              <h2>Data Retention &amp; Sharing</h2>
            </div>
            <p>
              Wayfind never sells, rents, or monetizes personal student or jobseeker data. We do not provide user rosters or
              resume archives to recruiters or third-party advertising networks.
            </p>
            <p>
              Your data is retained only for the duration of your active account lifecycle. If you remain inactive or choose to
              leave the platform, your records remain private until deletion.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <div className="flex items-center gap-2 text-base font-bold text-fg">
              <Trash size={18} className="text-danger" />
              <h2>User Rights &amp; Permanent Account Deletion</h2>
            </div>
            <p>You maintain complete sovereignty over your information:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li><strong className="text-fg">Access &amp; Export:</strong> View your profile data, saved items, and match ratings at any time directly through your dashboard.</li>
              <li><strong className="text-fg">Immediate Correction:</strong> Update or overwrite skills, location, resume summary, and category preferences whenever your credentials evolve.</li>
              <li><strong className="text-fg">Verified Permanent Deletion:</strong> You can permanently delete your entire account and all associated personal data via your Profile Settings. Account deletion verifies the removal of your profile, all database records, storage bucket assets, saved opportunities, match evaluations, AI insights, and Supabase authentication credentials. Deletion operations are confirmed across all storage buckets, database tables, and Auth before reporting completion.</li>
            </ul>
          </section>

          {/* Contact */}
          <section className="rounded-2xl border border-border bg-surface p-6">
            <h3 className="text-base font-bold text-fg">Questions or Privacy Inquiries?</h3>
            <p className="mt-1 text-sm text-fg-muted">
              If you have any questions regarding this Privacy Policy or wish to request additional data assistance, please reach out to our team at{" "}
              <a
                href={`mailto:${SITE.email}`}
                className="font-medium text-emerald-600 hover:underline dark:text-emerald-400"
              >
                {SITE.email}
              </a>.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
