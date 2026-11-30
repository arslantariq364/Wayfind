import { BookmarkSimple, Compass, FileText, MapPin, Tag } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import { ProfileAvatarButton } from "@/components/dashboard/profile-avatar-button";
import { ProfileEditor } from "@/components/dashboard/profile-editor";
import { getAllowedCategories } from "@/lib/categories";
import { requireProfile } from "@/lib/session";
import { CATEGORIES } from "@/lib/types";

export const metadata: Metadata = { title: "Profile" };

export default async function ProfilePage() {
  const { profile } = await requireProfile();
  const allowedCategories = getAllowedCategories(profile.preferred_categories);
  const name = profile.full_name || "Your profile";
  const loc = profile.location?.trim() || "";
  const country = profile.country?.trim() || "";
  const place =
    loc && country && !loc.toLowerCase().includes(country.toLowerCase())
      ? `${loc}, ${country}`
      : loc || country;
  const facts = [
    { icon: <Tag size={14} />, label: `${profile.skills?.length ?? 0} skills` },
    {
      icon: <BookmarkSimple size={14} />,
      label:
        allowedCategories.length === CATEGORIES.length
          ? `All ${CATEGORIES.length} categories enabled`
          : `${allowedCategories.length} of ${CATEGORIES.length} categories enabled`,
    },
    { icon: <FileText size={14} />, label: profile.resume_path || profile.ai_profile ? "Resume analyzed" : "No resume yet" },
    ...(place ? [{ icon: <MapPin size={14} />, label: place }] : []),
  ];

  return (
    <div className="grid gap-5">
      {/* Profile banner */}
      <header className="relative overflow-hidden rounded-[26px] bg-surface shadow-[var(--shadow)] ring-1 ring-border">
        <div
          aria-hidden="true"
          className="h-28 md:h-32"
          style={{
            background:
              "radial-gradient(120% 140% at 15% 0%, color-mix(in oklab, var(--accent) 38%, transparent), transparent 60%), radial-gradient(90% 120% at 85% 10%, color-mix(in oklab, var(--accent) 22%, transparent), transparent 65%), var(--accent-soft)",
          }}
        />
        <div className="flex flex-col gap-5 px-5 pb-6 md:flex-row md:items-end md:gap-6 md:px-8">
          <div className="-mt-12 shrink-0 self-start md:-mt-14">
            <ProfileAvatarButton
              userId={profile.id}
              name={profile.full_name ?? profile.email}
              avatarUrl={profile.avatar_url}
              preset={profile.avatar_preset}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-2xl font-semibold tracking-tight md:text-3xl">{name}</h1>
              <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] max-lg:text-xs font-medium capitalize text-fg-muted ring-1 ring-border">
                {profile.user_type}
              </span>
            </div>
            <p className="mt-1 truncate text-sm text-fg-muted">{profile.email}</p>
            {(profile.goals || profile.education) && (
              <p className="mt-3 flex max-w-3xl items-start gap-1.5 text-[15px] leading-relaxed">
                <Compass size={16} weight="duotone" className="mt-1 shrink-0 text-accent" aria-hidden="true" />
                <span className="min-w-0 break-words">{profile.goals || profile.education}</span>
              </p>
            )}
          </div>
          <ul className="flex flex-wrap gap-2 md:max-w-[46%] md:justify-end">
            {facts.map((f) => (
              <li key={f.label} className="inline-flex max-w-full items-center gap-1.5 rounded-xl bg-bg-subtle px-3 py-1.5 text-xs font-medium text-fg-muted ring-1 ring-border">
                <span className="shrink-0 text-accent-ink" aria-hidden="true">{f.icon}</span>
                <span className="truncate">{f.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </header>

      <ProfileEditor profile={profile} />
    </div>
  );
}
