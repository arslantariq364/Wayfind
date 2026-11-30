import type { Metadata } from "next";
import { AuthShell } from "@/components/auth/auth-shell";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata: Metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <AuthShell
      mode="signup"
      eyebrow="Free for students"
      title="Create your account"
      subtitle="Free. Your resume comes next, about three minutes in all."
    >
      <SignupForm />
    </AuthShell>
  );
}
