import { sha256Hex, ApiError } from './auth.js';
import {
  DEFAULT_CATEGORIES,
  SUBCATEGORY_SEPARATOR,
  formatSubCategoryKey,
  parseCategoryPath,
  getCategoryIcon,
  getCategoryType,
} from '../src/utils/categories.js';
import {
  round2,
  roundShares,
  roundPrice,
} from '../src/utils/formatters.js';
import {
  findPotentialDuplicate,
  areNotesSimilar,
  getTransactionAccountLabel,
} from '../src/utils/duplicateCheck.js';

export {
  DEFAULT_CATEGORIES,
  SUBCATEGORY_SEPARATOR,
  formatSubCategoryKey,
  parseCategoryPath,
  getCategoryIcon,
  getCategoryType,
  round2,
  roundShares,
  roundPrice,
  findPotentialDuplicate,
  areNotesSimilar,
  getTransactionAccountLabel,
};

export const TIMEZONE = 'Asia/Taipei';

export function getTaipeiDateString(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);

  const y = parts.find(p => p.type === 'year')?.value;
  const m = parts.find(p => p.type === 'month')?.value;
  const d = parts.find(p => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

export function getTaipeiMonthString(now = new Date()) {
  return getTaipeiDateString(now).slice(0, 7);
}

export function validateDateString(dateStr, fieldName = 'date') {
  if (!dateStr || typeof dateStr !== 'string') {
    return getTaipeiDateString();
  }
  const trimmed = dateStr.trim();
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    throw new ApiError(400, 'INVALID_DATE', `${fieldName} 格式須為 YYYY-MM-DD（Asia/Taipei）`);
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    throw new ApiError(400, 'INVALID_DATE', `${fieldName} 不是有效的日曆日期：${trimmed}`);
  }
  return trimmed;
}

export function validateMonthString(monthStr) {
  if (!monthStr || typeof monthStr !== 'string') {
    return getTaipeiMonthString();
  }
  const trimmed = monthStr.trim();
  const match = trimmed.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!match) {
    throw new ApiError(400, 'INVALID_MONTH', 'month 格式須為 YYYY-MM（例如 2026-12）');
  }
  return trimmed;
}

export function parseJsonBody(req) {
  if (req.body === undefined || req.body === null) return {};
  if (typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    if (!trimmed) return {};
    try {
      return JSON.parse(trimmed);
    } catch {
      throw new ApiError(400, 'INVALID_JSON', 'Request body 不是有效的 JSON');
    }
  }
  throw new ApiError(400, 'INVALID_BODY', '無法解析請求內容');
}

export function extractIdempotencyKey(req, body = {}) {
  const headerKey = req.headers?.['idempotency-key'] || req.headers?.['Idempotency-Key'];
  const raw = (typeof headerKey === 'string' && headerKey.trim())
    ? headerKey.trim()
    : (typeof body?.client_request_id === 'string' && body.client_request_id.trim())
    ? body.client_request_id.trim()
    : (typeof body?.idempotencyKey === 'string' && body.idempotencyKey.trim())
    ? body.idempotencyKey.trim()
    : '';

  if (!raw) return null;
  if (raw.length > 200) {
    throw new ApiError(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key 長度不可超過 200 字元');
  }
  return raw;
}

export function buildIdempotencyDocId(uid, scope, key) {
  return `${uid}_${sha256Hex(`${scope}:${key}`)}`;
}

export function normalizeTransactionType(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'expense' || val === '支出') return 'expense';
  if (val === 'income' || val === '收入') return 'income';
  if (val === 'transfer' || val === '轉帳') return 'transfer';
  throw new ApiError(400, 'INVALID_TYPE', 'type 必須為 expense（支出）、income（收入）或 transfer（轉帳）');
}

export function normalizeInvestmentAction(raw) {
  if (raw === undefined || raw === null || raw === '') return 'buy';
  const val = String(raw).trim().toLowerCase();
  if (val === 'buy' || val === '買進' || val === '買入') return 'buy';
  if (val === 'sell' || val === '賣出' || val === '賣') return 'sell';
  throw new ApiError(400, 'INVALID_ACTION', 'action 必須為 buy（買進）或 sell（賣出）');
}

export function normalizeAssetType(raw) {
  if (!raw) return 'stock';
  const val = String(raw).trim().toLowerCase();
  if (val === 'stock' || val === '股票') return 'stock';
  if (val === 'etf') return 'etf';
  if (val === 'fund' || val === '基金') return 'fund';
  throw new ApiError(400, 'INVALID_ASSET_TYPE', 'assetType 必須為 stock、etf 或 fund');
}

export function normalizeCurrency(raw) {
  if (!raw) return 'TWD';
  const val = String(raw).trim().toUpperCase();
  if (val === 'TWD' || val === 'NTD' || val === '台幣' || val === '新台幣') return 'TWD';
  if (val === 'USD' || val === '美金' || val === '美元') return 'USD';
  throw new ApiError(400, 'INVALID_CURRENCY', 'currency 目前僅支援 TWD 或 USD');
}

const DEFAULT_INV_ACCOUNTS = [
  { id: 'default', name: '預設主帳戶', broker: '證券戶', color: '#2563eb', isDefault: true },
];

export async function loadUserSettings(db, uid) {
  const snap = await db.collection('user_budgets').doc(uid).get();
  const data = snap.exists ? (snap.data() || {}) : {};
  const categories = Array.isArray(data.categories) && data.categories.length > 0
    ? data.categories
    : DEFAULT_CATEGORIES;
  const subCategories = (data.subCategories && typeof data.subCategories === 'object') ? data.subCategories : {};
  const disabledCategories = Array.isArray(data.disabledCategories) ? data.disabledCategories : [];
  const categoryTypes = (data.categoryTypes && typeof data.categoryTypes === 'object') ? data.categoryTypes : {};
  const categoryIcons = (data.categoryIcons && typeof data.categoryIcons === 'object') ? data.categoryIcons : {};
  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  const creditCards = Array.isArray(data.creditCards) ? data.creditCards : [];
  const investmentAccounts = Array.isArray(data.investmentAccounts) && data.investmentAccounts.length > 0
    ? data.investmentAccounts
    : DEFAULT_INV_ACCOUNTS;

  return {
    categories,
    subCategories,
    disabledCategories,
    categoryTypes,
    categoryIcons,
    accounts,
    creditCards,
    investmentAccounts,
  };
}

function normName(str) {
  return String(str || '').trim().toLowerCase();
}

/**
 * Resolves a ledger account from user-friendly name/id/type to exact web-compatible fields.
 * Supports: '現金', 'cash', custom bank account name/id, custom e-wallet name/id, credit card name/id.
 */
export function resolveLedgerAccount({ account, paymentMethod, accountId, accountName, cardId, cardName }, settings) {
  const banks = settings.accounts.filter(a => a.type === 'bank');
  const ewallets = settings.accounts.filter(a => a.type === 'ewallet');
  const cards = settings.creditCards;

  const queryText = String(account || cardName || accountName || '').trim();
  const queryId = String(cardId || accountId || '').trim();
  const pmHint = String(paymentMethod || '').trim().toLowerCase();

  // 1. Exact ID match
  if (queryId) {
    if (queryId === 'cash') {
      return { paymentMethod: 'cash', cardId: null, cardName: null, accountId: null, accountName: null, displayName: '現金' };
    }
    const cardById = cards.find(c => c.id === queryId);
    if (cardById) {
      return { paymentMethod: 'credit', cardId: cardById.id, cardName: cardById.name, accountId: null, accountName: null, displayName: cardById.name };
    }
    const bankById = banks.find(b => b.id === queryId);
    if (bankById) {
      return { paymentMethod: 'bank', cardId: null, cardName: null, accountId: bankById.id, accountName: bankById.name, displayName: bankById.name };
    }
    const ewById = ewallets.find(e => e.id === queryId);
    if (ewById) {
      return { paymentMethod: 'ewallet', cardId: null, cardName: null, accountId: ewById.id, accountName: ewById.name, displayName: ewById.name };
    }
  }

  // 2. Name match across credit cards, bank accounts, e-wallets
  if (queryText) {
    const q = normName(queryText);
    if (q === 'cash' || q === '現金') {
      return { paymentMethod: 'cash', cardId: null, cardName: null, accountId: null, accountName: null, displayName: '現金' };
    }

    const cardByName = cards.find(c => normName(c.name) === q) || cards.find(c => normName(c.id) === q);
    if (cardByName) {
      return { paymentMethod: 'credit', cardId: cardByName.id, cardName: cardByName.name, accountId: null, accountName: null, displayName: cardByName.name };
    }

    const bankByName = banks.find(b => normName(b.name) === q) || banks.find(b => normName(b.id) === q);
    if (bankByName) {
      return { paymentMethod: 'bank', cardId: null, cardName: null, accountId: bankByName.id, accountName: bankByName.name, displayName: bankByName.name };
    }

    const ewByName = ewallets.find(e => normName(e.name) === q) || ewallets.find(e => normName(e.id) === q);
    if (ewByName) {
      return { paymentMethod: 'ewallet', cardId: null, cardName: null, accountId: ewByName.id, accountName: ewByName.name, displayName: ewByName.name };
    }

    // Generic type names
    if (q === 'credit' || q === '信用卡') {
      const firstCard = cards[0] || null;
      return {
        paymentMethod: 'credit',
        cardId: firstCard ? firstCard.id : null,
        cardName: firstCard ? firstCard.name : null,
        accountId: null,
        accountName: null,
        displayName: firstCard ? firstCard.name : '信用卡',
      };
    }
    if (q === 'bank' || q === '銀行' || q === '銀行帳戶') {
      const firstBank = banks[0] || null;
      return {
        paymentMethod: 'bank',
        cardId: null,
        cardName: null,
        accountId: firstBank ? firstBank.id : 'default_bank',
        accountName: firstBank ? firstBank.name : '銀行帳戶',
        displayName: firstBank ? firstBank.name : '銀行帳戶',
      };
    }
    if (q === 'ewallet' || q === '電子支付' || q === '電支') {
      const firstEw = ewallets[0] || null;
      return {
        paymentMethod: 'ewallet',
        cardId: null,
        cardName: null,
        accountId: firstEw ? firstEw.id : 'default_ewallet',
        accountName: firstEw ? firstEw.name : '電子支付',
        displayName: firstEw ? firstEw.name : '電子支付',
      };
    }

    // Fallback when paymentMethod hint was explicitly given with a custom name
    if (pmHint === 'bank') {
      return { paymentMethod: 'bank', cardId: null, cardName: null, accountId: queryId || 'default_bank', accountName: queryText, displayName: queryText };
    }
    if (pmHint === 'ewallet') {
      return { paymentMethod: 'ewallet', cardId: null, cardName: null, accountId: queryId || 'default_ewallet', accountName: queryText, displayName: queryText };
    }
    if (pmHint === 'credit') {
      return { paymentMethod: 'credit', cardId: queryId || null, cardName: queryText, accountId: null, accountName: null, displayName: queryText };
    }

    throw new ApiError(
      400,
      'UNKNOWN_ACCOUNT',
      `找不到名為「${queryText}」的帳戶，請先呼叫 GET /api/v1/meta 查看可用帳戶名稱。`
    );
  }

  // 3. Payment method hint only
  if (pmHint === 'credit') {
    const firstCard = cards[0] || null;
    return { paymentMethod: 'credit', cardId: firstCard?.id || null, cardName: firstCard?.name || null, accountId: null, accountName: null, displayName: firstCard?.name || '信用卡' };
  }
  if (pmHint === 'bank') {
    const firstBank = banks[0] || null;
    return { paymentMethod: 'bank', cardId: null, cardName: null, accountId: firstBank?.id || 'default_bank', accountName: firstBank?.name || '銀行帳戶', displayName: firstBank?.name || '銀行帳戶' };
  }
  if (pmHint === 'ewallet') {
    const firstEw = ewallets[0] || null;
    return { paymentMethod: 'ewallet', cardId: null, cardName: null, accountId: firstEw?.id || 'default_ewallet', accountName: firstEw?.name || '電子支付', displayName: firstEw?.name || '電子支付' };
  }

  // Default: cash
  return { paymentMethod: 'cash', cardId: null, cardName: null, accountId: null, accountName: null, displayName: '現金' };
}

export function resolveTransferSide(input, settings, label = '帳戶') {
  if (!input) {
    throw new ApiError(400, 'MISSING_TRANSFER_ACCOUNT', `轉帳必須提供 ${label}`);
  }
  const resolved = resolveLedgerAccount(
    typeof input === 'string' ? { account: input } : input,
    settings
  );
  if (resolved.paymentMethod === 'cash') {
    return { type: 'cash', id: 'cash', name: '現金', key: 'cash:cash' };
  }
  if (resolved.paymentMethod === 'credit') {
    const id = resolved.cardId || 'default_credit';
    const name = resolved.cardName || '信用卡';
    return { type: 'credit', id, name, key: `credit:${id}` };
  }
  if (resolved.paymentMethod === 'bank') {
    const id = resolved.accountId || 'default_bank';
    const name = resolved.accountName || '銀行帳戶';
    return { type: 'bank', id, name, key: `bank:${id}` };
  }
  const id = resolved.accountId || 'default_ewallet';
  const name = resolved.accountName || '電子支付';
  return { type: 'ewallet', id, name, key: `ewallet:${id}` };
}

export function resolveInvestmentAccount({ account, accountId, accountName }, settings) {
  const list = settings.investmentAccounts;
  const qId = String(accountId || '').trim();
  const qName = String(account || accountName || '').trim();

  if (qId) {
    const matched = list.find(a => a.id === qId);
    if (matched) return { accountId: matched.id, accountName: matched.name };
  }
  if (qName) {
    const q = normName(qName);
    const matched = list.find(a => normName(a.name) === q) || list.find(a => normName(a.id) === q);
    if (matched) return { accountId: matched.id, accountName: matched.name };
    throw new ApiError(
      400,
      'UNKNOWN_INVESTMENT_ACCOUNT',
      `找不到名為「${qName}」的投資帳戶，請先呼叫 GET /api/v1/meta 查看可用投資帳戶。`
    );
  }
  const fallback = list[0] || DEFAULT_INV_ACCOUNTS[0];
  return { accountId: fallback.id, accountName: fallback.name };
}

export function findDuplicateInvestment(candidate, existingInvestments = []) {
  const candDate = candidate.date || '';
  const candAction = candidate.action || 'buy';
  const candSymbol = normName(candidate.symbol);
  const candTotal = round2(candidate.totalAmount);
  const candCur = candidate.currency || 'TWD';
  const candNote = String(candidate.notes || '').trim();

  for (const inv of existingInvestments) {
    if (!inv) continue;
    if ((inv.date || '') !== candDate) continue;
    if ((inv.action || 'buy') !== candAction) continue;
    if (normName(inv.symbol) !== candSymbol) continue;
    if ((inv.currency || 'TWD') !== candCur) continue;
    if (Math.abs(round2(inv.totalAmount) - candTotal) >= 0.005) continue;

    const existingNote = String(inv.notes || '').trim();
    const sameAccount = (inv.accountId || 'default') === (candidate.accountId || 'default');
    const bothEmptyNote = !candNote && !existingNote;
    const similarNote = areNotesSimilar(existingNote, candNote);

    if (similarNote || (bothEmptyNote && sameAccount) || sameAccount) {
      return {
        duplicate: inv,
        reason: similarNote
          ? '同日期、同標的、同金額且備註相似'
          : '同日期、同標的、同金額且同帳戶',
      };
    }
  }
  return null;
}
