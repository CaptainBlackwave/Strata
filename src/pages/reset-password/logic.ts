/** Rules for the /reset-password page (ADR-0002 §3), opened from Pulse's password reset email. Pure. */

/** Longest token accepted from the link (Pulse's are 64 characters). */
const TOKEN_MAX = 256;

/** The token and email from Pulse's link (`/reset-password?token=…&email=…`), or null if either is missing. */
export function resetParams(search: string): { token: string; email: string } | null {
  const q = new URLSearchParams(search);
  const token = q.get('token') ?? '';
  const email = q.get('email') ?? '';
  if (!token || !email || token.length > TOKEN_MAX) return null;
  return { token, email };
}
