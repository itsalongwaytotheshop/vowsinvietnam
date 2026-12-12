export const RATE_LIMIT_MESSAGE =
  'Too many attempts. Please wait a few minutes and try again.';

type AuthErrorLike = {
  status?: number;
  code?: string;
  message?: string;
};

export function isRateLimitError(error: AuthErrorLike): boolean {
  const code = (error.code ?? '').toLowerCase();
  const message = (error.message ?? '').toLowerCase();
  return (
    error.status === 429 ||
    code.includes('rate') ||
    code.includes('over_request') ||
    code.includes('over_email') ||
    message.includes('rate limit') ||
    message.includes('too many') ||
    message.includes('only request this after') ||
    message.includes('for security purposes')
  );
}

export function friendlyAuthError(error: AuthErrorLike, kind: 'signin' | 'reset' | 'password'): string {
  if (isRateLimitError(error)) return RATE_LIMIT_MESSAGE;

  const message = (error.message ?? '').toLowerCase();
  if (message.includes('fetch') || message.includes('network') || error.status === 0) {
    return 'We could not reach the sign-in service. Please try again shortly.';
  }

  if (kind === 'signin') {
    if (message.includes('not confirmed') || error.code === 'email_not_confirmed') {
      return 'This account is not ready to sign in yet. Contact us via the enquiry page.';
    }
    return 'That email or password is not right.';
  }

  if (kind === 'password') {
    if (message.includes('at least') || message.includes('weak') || message.includes('short')) {
      return 'Choose a longer password. Use at least 8 characters.';
    }
    if (message.includes('same password') || error.code === 'same_password') {
      return 'Choose a password you have not used here before.';
    }
    return 'We could not update the password. Request a new reset link and try again.';
  }

  return 'We could not send a reset email. Please try again shortly.';
}

export function isPlausibleEmail(value: string): boolean {
  return value.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
