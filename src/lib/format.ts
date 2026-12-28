export function formatArrivalClock(minutesFromNow: number): string {
  const dt = new Date(Date.now() + Math.max(1, minutesFromNow) * 60_000);
  return dt.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function friendlyStatusLabel(tier: 'ON TIME' | 'WATCH' | 'DELAY RISK'): string {
  if (tier === 'DELAY RISK') return 'Late Risk';
  if (tier === 'WATCH') return 'Watch';
  return 'On Time';
}

export function plainHeadline(prob: number): string {
  const pct = Math.round(prob * 100);
  if (pct >= 65) return 'Likely to arrive late — act now';
  if (pct >= 42) return 'Borderline timing — keep an eye on it';
  if (pct >= 22) return 'Probably on time with minor delays';
  return 'Smooth trip — expected right on time';
}

export function formatINR(amount: number): string {
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toLocaleString('en-IN');
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}
