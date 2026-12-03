const SITE_CLASS_COLORS = {
  diamond: { bg: 'rgba(96, 165, 250, 0.15)', text: '#60A5FA' },
  platinum: { bg: 'rgba(168, 162, 158, 0.15)', text: '#A8A29E' },
  gold: { bg: 'rgba(251, 191, 36, 0.15)', text: '#FBBF24' },
  silver: { bg: 'rgba(148, 163, 184, 0.15)', text: '#94A3B8' },
  bronze: { bg: 'rgba(217, 119, 6, 0.15)', text: '#D97706' },
};

export function getSiteClassColors(value) {
  const key = String(value ?? '').trim().toLowerCase();
  return Object.hasOwn(SITE_CLASS_COLORS, key) ? SITE_CLASS_COLORS[key] : undefined;
}
