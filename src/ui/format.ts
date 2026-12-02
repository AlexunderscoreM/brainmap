export function timeAgo(iso: string): string {
  const t = Date.parse(iso);
  if (!t) return 'unknown';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  const units: [number, string][] = [[60, 'minute'], [3600, 'hour'], [86400, 'day'], [86400 * 30, 'month'], [86400 * 365, 'year']];
  let i = units.length - 1;
  while (i > 0 && s < units[i][0]) i--;
  const n = Math.floor(s / units[i][0]);
  return `${n} ${units[i][1]}${n === 1 ? '' : 's'} ago`;
}
