// The assistant only shows relances (follow-ups) from the last 3 months.
export const FOLLOW_UP_WINDOW_MONTHS = 3;

export function followUpWindowStart(now = new Date()) {
  const start = new Date(now);
  start.setMonth(start.getMonth() - FOLLOW_UP_WINDOW_MONTHS);
  return start;
}
