// Category definitions with icons and emoji
export const CATEGORY_ICONS = {
  '餐飲': '🍜',
  '交通': '🚗',
  '娛樂': '🎮',
  '購物': '🛍️',
  '薪水': '💰',
  '生活': '🏠',
  '投資': '📈',
  '醫療': '💊',
  '旅遊': '✈️',
  '教育': '📚',
  '運動': '🏋️',
  '水電': '💡',
};

// Popular emoji icons for custom category creation
export const POPULAR_ICONS = [
  '🍜', '🍲', '☕', '🧋', '🍕', '🍔', '🍰', '🍱', '🥩', '🍎', '🍻', '🍞',
  '🚗', '🛵', '🚌', '🚇', '🚄', '✈️', '⛽', '🚲', '🚖', '🎫', '🚢',
  '🏠', '💡', '🛒', '🛍️', '📦', '🛋️', '📱', '💻', '📶', '🔑', '🚰', '🧼',
  '🎮', '🎬', '🎤', '🎧', '📚', '🎨', '⚽', '🏋️', '🏊', '🏕️', '🎟️', '🎯',
  '💊', '🏥', '🩺', '🩹', '🦷', '💇', '🧴', '💆',
  '🐱', '🐶', '🐾', '🪴', '👶', '🎁', '💐', '💍',
  '💰', '💳', '💵', '🪙', '📈', '💼', '🧾', '🧧', '🏷️', '📌'
];

export const SUBCATEGORY_SEPARATOR = ' > ';

export const formatSubCategoryKey = (parent, sub) => {
  const p = (parent || '').trim();
  const s = (sub || '').trim();
  if (!p) return s;
  if (!s) return p;
  return `${p}${SUBCATEGORY_SEPARATOR}${s}`;
};

export const parseCategoryPath = (categoryStr) => {
  if (!categoryStr || typeof categoryStr !== 'string') {
    return { parent: '', sub: null, full: '' };
  }
  const idx = categoryStr.indexOf(SUBCATEGORY_SEPARATOR);
  if (idx === -1) {
    return { parent: categoryStr.trim(), sub: null, full: categoryStr.trim() };
  }
  const parent = categoryStr.slice(0, idx).trim();
  const sub = categoryStr.slice(idx + SUBCATEGORY_SEPARATOR.length).trim();
  return { parent, sub: sub || null, full: categoryStr.trim() };
};

export const getCategoryIcon = (category, customIcons = {}) => {
  if (!category) return '📌';
  if (customIcons && customIcons[category]) {
    return customIcons[category];
  }
  if (CATEGORY_ICONS[category]) {
    return CATEGORY_ICONS[category];
  }
  const { parent } = parseCategoryPath(category);
  if (parent && parent !== category) {
    if (customIcons && customIcons[parent]) return customIcons[parent];
    if (CATEGORY_ICONS[parent]) return CATEGORY_ICONS[parent];
  }
  return '📌';
};

export const DEFAULT_CATEGORIES = Object.keys(CATEGORY_ICONS);

// Keywords used to auto-classify existing categories as 'income' when categoryTypes has no explicit override
const DEFAULT_INCOME_CATEGORY_PATTERN = /^(薪水|薪資|月薪|本薪|利息|股息|配息|獎金|年終|分紅|回饋|現金回饋|退稅|補助|津貼|兼職|工讀|副業|收入|進帳|中獎|紅包|其他收入)$/;

export const DEFAULT_INCOME_CATEGORIES = ['薪水', '利息', '獎金'];

/**
 * Determines whether a category belongs to 'income' or 'expense'.
 * Checks explicit user-configured categoryTypes first, then falls back to pattern matching.
 */
export const getCategoryType = (categoryName, categoryTypes = {}) => {
  if (!categoryName) return 'expense';
  const { parent } = parseCategoryPath(categoryName);
  const key = parent || categoryName.trim();
  if (categoryTypes && (categoryTypes[key] === 'income' || categoryTypes[key] === 'expense')) {
    return categoryTypes[key];
  }
  if (DEFAULT_INCOME_CATEGORY_PATTERN.test(key)) {
    return 'income';
  }
  return 'expense';
};

