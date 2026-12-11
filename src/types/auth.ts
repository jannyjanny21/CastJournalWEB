export interface AuthResponse {
  token: string;
  userId: string;
  email: string;
  fullName: string | null;
  expiration: string;
}

export interface DecodedToken {
  sub: string;
  email: string;
  name: string;
  exp: number;
  // ASP.NET Identity writes role claims using the long ClaimTypes.Role URI,
  // not a short "role" key — we check both when reading it back.
  'http://schemas.microsoft.com/ws/2008/06/identity/claims/role'?: string | string[];
  role?: string | string[];
}

export interface CurrentUser {
  id: string;
  email: string;
  fullName: string | null;
  roles: string[];
}

export interface AuthResponse {
  token: string;
  refreshToken: string;
  userId: string;
  email: string;
  fullName: string | null;
  expiration: string;
}

/** Registering with an email and password: no session yet, the angler confirms their email first. */
export interface RegisterResult {
  message: string;
  email: string;
  requiresEmailVerification: boolean;
  verificationEmailSent: boolean;
}

/** Opening the confirmation link. The first time, `session` signs the angler in. */
export interface VerifyEmailResult {
  message: string;
  alreadyVerified: boolean;
  session: AuthResponse | null;
}

/** The body of the 403 the API sends when the password is right but the email isn't confirmed yet. */
export function isEmailNotVerified(err: unknown): err is { status: 403; message: string; details: { code: string; email: string } } {
  if (!err || typeof err !== 'object' || !('status' in err) || (err as { status: unknown }).status !== 403) return false;
  const details = (err as { details?: unknown }).details;
  return !!details && typeof details === 'object' && (details as { code?: unknown }).code === 'email_not_verified';
}
