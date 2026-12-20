/** Elapsed time as m:ss under an hour, h:mm:ss from an hour. Negative spans count as 0. */
export function formatElapsed(from: Date, to: Date): string {
  const total = Math.max(0, Math.floor((to.getTime() - from.getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
