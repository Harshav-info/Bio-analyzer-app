import type { AuthError } from '@supabase/supabase-js';

export type FriendlyAuthError = {
  message: string;
  /** True when the user should be offered "resend confirmation email". */
  needsConfirmation?: boolean;
  /** True when the user should switch to the login form. */
  suggestLogin?: boolean;
};

/** Maps Supabase Auth errors to clear, user-facing messages. */
export function toFriendlyAuthError(error: AuthError | Error | unknown): FriendlyAuthError {
  const err = error as Partial<AuthError> & { reasons?: string[]; name?: string; message?: string };
  const code = err?.code ?? '';
  const status = err?.status;
  const raw = (err?.message ?? '').toLowerCase();

  if (code === 'invalid_credentials' || raw.includes('invalid login credentials')) {
    return { message: 'Incorrect email or password.' };
  }
  if (code === 'email_not_confirmed' || raw.includes('email not confirmed')) {
    return {
      message: 'Your email address has not been confirmed yet. Check your inbox for the confirmation link.',
      needsConfirmation: true,
    };
  }
  if (code === 'user_already_exists' || code === 'email_exists' || raw.includes('already registered')) {
    return { message: 'An account with this email already exists. Please log in instead.', suggestLogin: true };
  }
  if (code === 'weak_password' || err?.name === 'AuthWeakPasswordError') {
    const reasons = err?.reasons ?? [];
    const details: string[] = [];
    if (reasons.includes('length')) details.push('make it longer');
    if (reasons.includes('characters')) details.push('use a mix of letters, numbers and symbols');
    if (reasons.includes('pwned')) details.push('choose a password that has not appeared in a data breach');
    return {
      message: `Password is too weak${details.length ? ` — ${details.join(', ')}` : ''}.`,
    };
  }
  if (code === 'email_address_invalid' || code === 'validation_failed') {
    return { message: 'Please enter a valid email address.' };
  }
  if (code === 'signup_disabled') {
    return { message: 'New sign-ups are currently disabled for BioAnalyzer.' };
  }
  if (code === 'over_email_send_rate_limit') {
    return { message: 'Too many emails sent. Please wait a few minutes and try again.' };
  }
  if (code === 'over_request_rate_limit' || status === 429) {
    return { message: 'Too many attempts. Please wait a moment and try again.' };
  }
  if (err?.name === 'AuthRetryableFetchError' || raw.includes('network') || raw.includes('failed to fetch')) {
    return { message: 'Network error. Check your internet connection and try again.' };
  }
  return { message: err?.message || 'Something went wrong. Please try again.' };
}
