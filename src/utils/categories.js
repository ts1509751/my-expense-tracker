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

