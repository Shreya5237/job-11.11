import { DEFAULT_TIMEZONE } from '@jobs1111/shared-types';

/**
 * Validates an IANA timezone string and falls back to Asia/Kolkata if invalid.
 */
export function resolveTimezone(timezone?: string | null): string {
  const candidate = timezone?.trim() || DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat('en-CA', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Returns the local calendar date string (YYYY-MM-DD) for a given instant and IANA timezone.
 * Used for midnight-to-midnight daily application limit buckets (not rolling 24h windows).
 */
export function getLocalCalendarDate(date: Date = new Date(), timezone?: string | null): string {
  const tz = resolveTimezone(timezone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  const day = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${year}-${month}-${day}`;
}

/**
 * Computes the exact UTC ISO timestamp of the next local midnight (00:00:00)
 * in the user's timezone after `date`.
 */
export function getNextMidnightReset(date: Date = new Date(), timezone?: string | null): string {
  const tz = resolveTimezone(timezone);
  const currentLocalDate = getLocalCalendarDate(date, tz);

  // Step forward in minute-level precision via binary search over the next 26 hours
  // to handle DST transitions cleanly without external date libraries.
  const startMs = date.getTime();
  let low = 1;
  let high = 26 * 60; // minutes

  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    const probe = new Date(startMs + mid * 60_000);
    if (getLocalCalendarDate(probe, tz) !== currentLocalDate) {
      high = mid;
    } else {
      low = mid + 1;
    }
  }

  // Refine to the exact second boundary
  const approxMidnightMs = startMs + low * 60_000;
  let secLow = approxMidnightMs - 60_000;
  let secHigh = approxMidnightMs;
  while (secLow < secHigh) {
    const mid = Math.floor((secLow + secHigh) / 2);
    if (getLocalCalendarDate(new Date(mid), tz) !== currentLocalDate) {
      secHigh = mid;
    } else {
      secLow = mid + 1;
    }
  }

  return new Date(secHigh).toISOString();
}

export function isSameLocalCalendarDay(a: Date, b: Date, timezone?: string | null): boolean {
  return getLocalCalendarDate(a, timezone) === getLocalCalendarDate(b, timezone);
}
