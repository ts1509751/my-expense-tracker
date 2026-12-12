// Shared deterministic category color palette used by ChartPage, AnalysisPage progress bars, and Top-3 widget
export const CATEGORY_COLOR_PALETTE = [
  '#4a9eff', // Blue
  '#f87171', // Red
  '#34d399', // Emerald
  '#fbbf24', // Amber
  '#a78bfa', // Violet
  '#ec4899', // Pink
  '#06b6d4', // Cyan
  '#f97316', // Orange
  '#84cc16', // Lime
  '#14b8a6', // Teal
  '#e879f9', // Fuchsia
  '#fb7185', // Rose
];

export function getCategoryColor(categoryName, fallbackIndex = 0) {
  if (!categoryName) {
    return CATEGORY_COLOR_PALETTE[fallbackIndex % CATEGORY_COLOR_PALETTE.length];
  }
  const baseName = String(categoryName).split(' > ')[0].trim();
  let hash = 0;
  for (let i = 0; i < baseName.length; i++) {
    hash = ((hash << 5) - hash) + baseName.charCodeAt(i);
    hash |= 0;
  }
  return CATEGORY_COLOR_PALETTE[Math.abs(hash) % CATEGORY_COLOR_PALETTE.length];
}
