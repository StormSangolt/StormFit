/** Text helpers for the calendar: short durations and month names. */
import type { TFunction } from 'i18next';

export function formatCompactDuration(totalSeconds: number, t: TFunction<'profile'>): string {
  const totalMinutes = Math.round(totalSeconds / 60);
  if (totalMinutes < 60) return t('calendar.minutes', { count: totalMinutes });
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? t('calendar.hoursMinutes', { hours, minutes }) : t('calendar.hours', { count: hours });
}

/** «Jan», «Feb», … in the app's language. */
export function shortMonthNames(language: string): string[] {
  const fmt = new Intl.DateTimeFormat(language, { month: 'short' });
  return Array.from({ length: 12 }, (_, m) => {
    const s = fmt.format(new Date(2026, m, 1)).replace(/\.$/, '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  });
}
