/**
 * A second punch this soon after the last one is almost always a mistake, or a sign that an
 * earlier punch was forgotten. Real breaks in the stores last 10 minutes or more.
 */
export const REPEATED_PUNCH_WINDOW_MINUTES = 5;

const MINUTE = 60_000;

/** First whole minute in which the next punch is accepted without a time adjustment request. */
export function nextPunchAllowedAt(lastPunchAt: Date): Date {
  const allowedAt = lastPunchAt.getTime() + REPEATED_PUNCH_WINDOW_MINUTES * MINUTE;
  return new Date(Math.ceil(allowedAt / MINUTE) * MINUTE);
}
