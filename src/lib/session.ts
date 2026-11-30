import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";
import { isProfileOnboarded, type Profile } from "./types";

export const getSession = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
  return { supabase, user, profile: profile as Profile | null };
});

/** For pages that require a signed-in, onboarded user. */
export async function requireProfile() {
  const s = await getSession();
  if (!s.user) redirect("/login");
  if (!isProfileOnboarded(s.profile)) redirect("/onboarding");

  // Auto-heal onboarded flag in DB if user is already onboarded by their profile data
  if (s.profile && !s.profile.onboarded) {
    s.profile.onboarded = true;
    s.supabase.from("profiles").update({ onboarded: true }).eq("id", s.user.id).then(() => {});
  }

  return { ...s, user: s.user, profile: s.profile as Profile };
}
