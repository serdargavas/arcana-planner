const formatters = new Map();
const nf = digits => {
  if (!formatters.has(digits)) formatters.set(digits, new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }));
  return formatters.get(digits);
};

export function fmtNum(n, digits = 0) {
  if (n == null || Number.isNaN(n)) return '—';
  if (!Number.isFinite(n)) return '∞';
  return nf(digits).format(n);
}

export function fmtKinah(n) {
  if (!Number.isFinite(n)) return '∞';
  if (Math.abs(n) >= 1e6) return `${fmtNum(n / 1e6, 1)}M`;
  if (Math.abs(n) >= 1e3) return `${fmtNum(n / 1e3, 0)}K`;
  return fmtNum(n, 0);
}

export function fmtPct(p, digits = 1) {
  return p == null ? '—' : `${fmtNum(p * 100, digits)}%`;
}

export function fmtCost(c) {
  if (!c) return '—';
  if (![c.crystal, c.kinah, c.energy].every(Number.isFinite)) return '∞';
  const parts = [];
  if (c.crystal) parts.push(`${fmtNum(c.crystal, 1)} crystals`);
  if (c.kinah) parts.push(`${fmtKinah(c.kinah)} kinah`);
  if (c.energy) parts.push(`${fmtNum(c.energy, 0)} energy`);
  return parts.length ? parts.join(' + ') : '0';
}
