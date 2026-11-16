/** Turns database/API errors into messages safe to show to ordinary users (no internals, no stack traces). */
export function friendlyError(err: unknown): string {
  const e = err as { message?: string; code?: string } | null;
  const msg = e?.message ?? '';
  if (e?.code === '42501' || /permission denied|row-level security|not authorized|only administrators|cannot (change|resolve)/i.test(msg)) {
    return msg && !/row-level security|permission denied/i.test(msg) ? msg : 'You do not have permission to do that.';
  }
  if (e?.code === '23505') return 'That value already exists.';
  if (e?.code === '23503') return 'This record is referenced by other data and cannot be changed this way.';
  if (e?.code === '23514') return 'The values you entered break a business rule. Please check them and try again.';
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return 'Network problem. Check your connection and try again.';
  if (e?.code === 'P0001' && msg) return msg; // raise exception from our own RPCs carries a user-facing message
  return 'Something went wrong. Please try again.';
}
