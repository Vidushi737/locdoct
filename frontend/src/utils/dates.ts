/**
 * Format a date as `YYYY-MM-DD` using the user's local calendar.
 *
 * `toISOString()` is UTC-based and returns the previous day between midnight
 * and the UTC offset (for example 00:00-05:30 IST), which makes schedule and
 * appointment defaults point at the wrong date.
 */
export function localIsoDate(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
