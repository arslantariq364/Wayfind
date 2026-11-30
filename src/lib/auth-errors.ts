type AuthContext = "login" | "signup" | "reset" | "oauth";

/**
 * Translates Supabase and network errors into clear, human-friendly messages
 * without leaking raw technical stack traces or internal codes.
 */
export function friendlyAuthError(err: unknown, context: AuthContext): string {
  const raw =
    typeof err === "string"
      ? err
      : err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string"
        ? (err as { message: string }).message
        : "";
  const msg = raw.toLowerCase();

  if (!msg) {
    if (context === "login") return "Could not log you in right now. Please try again.";
    if (context === "signup") return "Could not create your account right now. Please try again.";
    if (context === "reset") return "Could not send a password reset email right now. Please try again.";
    return "Could not start sign-in. Please try again.";
  }

  if (msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("network") || msg.includes("load failed") || msg.includes("timeout")) {
    return "Could not reach the server. Check your internet connection and try again.";
  }

  if (msg.includes("invalid login credentials") || msg.includes("invalid_credentials")) {
    return "Email or password is incorrect. Check both fields and try again.";
  }

  if (msg.includes("email not confirmed")) {
    return "Please confirm your email address first using the link we sent to your inbox.";
  }

  if (msg.includes("user already registered") || msg.includes("already been registered") || msg.includes("already exists")) {
    return "An account with this email already exists. Try logging in instead.";
  }

  if (msg.includes("rate limit") || msg.includes("too many requests") || msg.includes("over_email_send_rate_limit")) {
    return "Too many attempts. Please wait a minute and try again.";
  }

  if (msg.includes("password") && (msg.includes("short") || msg.includes("weak") || msg.includes("at least"))) {
    return "Please choose a stronger password with at least 8 characters.";
  }

  if (msg.includes("invalid email") || msg.includes("unable to validate email")) {
    return "Please enter a valid email address.";
  }

  if (msg.includes("provider is not enabled") || msg.includes("unsupported provider")) {
    return "That sign-in provider isn't enabled on this deployment. Try signing in with email instead.";
  }

  if (msg.includes("oauth") || msg.includes("callback")) {
    return "Social sign-in could not be completed. Please try again or use email.";
  }

  if (context === "login") return "Could not log in with those details. Please check your email and password and try again.";
  if (context === "signup") return "Could not create your account. Please verify your details and try again.";
  if (context === "reset") return "Could not send the reset link right now. Please double-check your email and try again.";
  return "Could not complete sign-in. Please try again.";
}
