import "server-only";

export type AdminUser = {
  id: string;
  email?: string | null;
};

/**
 * Validates whether the user has administrator privileges.
 * Respects configured ADMIN_EMAIL, ADMIN_USER_IDS, or development environment.
 */
export function isAdminUser(user: AdminUser | null | undefined): boolean {
  if (!user) return false;

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminEmails = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const adminIds = (process.env.ADMIN_USER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  const userEmail = user.email?.trim().toLowerCase() ?? "";

  if (adminEmail && userEmail === adminEmail) return true;
  if (adminEmails.includes(userEmail)) return true;
  if (adminIds.includes(user.id)) return true;

  // Development convenience fallback: allow admin if in non-production and no specific admin configured
  if (process.env.NODE_ENV !== "production" && !adminEmail && adminEmails.length === 0 && adminIds.length === 0) {
    return true;
  }

  return false;
}
