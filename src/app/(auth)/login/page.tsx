import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <AuthShell
      mode="login"
      eyebrow="Your ranked feed"
      title="Welcome back"
      subtitle="Log in to see what matched since your last visit."
    >
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
