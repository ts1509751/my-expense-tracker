/**
 * Shared formatting, local date, and investment amount resolution utilities.
 * Ensures consistent 2-decimal precision across all lists, cards, and reports
 * without truncating or rounding fractional amounts to integers.
 */

export const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
export const roundShares = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 1000000) / 1000000;
export const roundPrice = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 10000) / 10000;

/**
 * Formats a number preserving up to 2 decimal places:
 *  - Whole numbers render cleanly as integers (e.g. 4,954)
 *  - Fractional numbers ALWAYS display 2 decimal places (e.g. 4,912.51, 100.50)
 */
export function formatAmount(n) {
  const val = round2(n);
  const isInt = Math.abs(val - Math.round(val)) < 1e-9;
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: isInt ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(val);
}

/**
 * Formats a number always showing 2 decimal places (e.g. 87.50, 92.69) for average cost display.
 */
export function formatFixed2(n) {
  const val = round2(n);
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(val);
}

/**
 * Formats currency with NT$ or US$ prefix preserving 2 decimal places when fractional.
 */
export function formatCurrency(n, currency = 'TWD') {
  const val = round2(n);
  const absFormatted = formatAmount(Math.abs(val));
  const prefix = currency === 'USD' ? 'US$' : 'NT$';
  return val < 0 ? `-${prefix}${absFormatted}` : `${prefix}${absFormatted}`;
}

/**
 * Display-only currency formatter rounded to the nearest integer (e.g. 1,480,056.18 -> NT$1,480,056).
 * Does NOT alter underlying stored or computed numbers.
 */
export function formatCurrencyRounded(n, currency = 'TWD') {
  const rounded = Math.round(Number(n) || 0) || 0;
  const absFormatted = new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.abs(rounded));
  const prefix = currency === 'USD' ? 'US$' : 'NT$';
  return rounded < 0 ? `-${prefix}${absFormatted}` : `${prefix}${absFormatted}`;
}

/**
 * Formats TWD money with $ prefix (matching existing ledger display style while keeping 2 decimals).
 */
export function formatTwdDollar(n) {
  const val = round2(n);
  const absFormatted = formatAmount(Math.abs(val));
  return val < 0 ? `-$${absFormatted}` : `$${absFormatted}`;
}

/**
 * Formats stock shares allowing up to 6 decimal places.
 */
export function formatShares(n) {
  const val = roundShares(n);
  return new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 6,
  }).format(val);
}

/**
 * Returns local calendar date in YYYY-MM-DD using the user's device local timezone
 * (avoids UTC date lag during early morning hours in Asia/Taipei).
 */
export function getLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Resolves accurate 2-decimal turnover and totalAmount for an investment record.
 * - For amount-mode records: uses stored turnover & totalAmount directly.
 * - For shares-mode records: if stored totalAmount/turnover was truncated by legacy Math.floor
 *   (e.g. 53 * 92.67 + 1 = 4912.51 stored as 4912), recovers the exact 2-decimal value so
 *   transaction lists, holding cards, and monthly reports match the edit form.
 */
export function resolveInvestmentAmounts(tx) {
  const shares = roundShares(tx?.shares);
  const price = Number(tx?.price) || 0;
  const fee = round2(tx?.fee);
  const tax = round2(tx?.tax);
  const action = tx?.action || 'buy';
  const isAmountMode = tx?.inputMode === 'amount';

  const hasStoredTurnover = tx?.turnover !== undefined && tx?.turnover !== null && tx?.turnover !== '';
  const hasStoredTotal = tx?.totalAmount !== undefined && tx?.totalAmount !== null && tx?.totalAmount !== '';

  if (isAmountMode) {
    const turnover = hasStoredTurnover ? round2(tx.turnover) : round2(tx?.investedAmount ?? tx?.totalAmount ?? 0);
    const totalAmount = hasStoredTotal
      ? round2(tx.totalAmount)
      : (action === 'buy' ? round2(turnover + fee) : Math.max(0, round2(turnover - fee - tax)));
    return { turnover, totalAmount, fee, tax, price, shares };
  }

  const hasPriceAndShares = price > 0 && shares > 0;
  const exactTurnover = hasPriceAndShares ? round2(price * shares) : (hasStoredTurnover ? round2(tx.turnover) : 0);
  const exactTotal = action === 'buy'
    ? round2(exactTurnover + fee)
    : Math.max(0, round2(exactTurnover - fee - tax));

  let turnover = exactTurnover;
  let totalAmount = exactTotal;

  if (hasStoredTurnover && hasPriceAndShares) {
    const storedTo = round2(tx.turnover);
    const wasLegacyFloored = Math.floor(exactTurnover) === storedTo && Math.abs(exactTurnover - storedTo) > 1e-9;
    turnover = wasLegacyFloored ? exactTurnover : storedTo;
  } else if (hasStoredTurnover) {
    turnover = round2(tx.turnover);
  }

  if (hasStoredTotal && hasPriceAndShares) {
    const storedTot = round2(tx.totalAmount);
    const wasLegacyFloored = Math.floor(exactTotal) === storedTot && Math.abs(exactTotal - storedTot) > 1e-9;
    totalAmount = wasLegacyFloored ? exactTotal : storedTot;
  } else if (hasStoredTotal) {
    totalAmount = round2(tx.totalAmount);
  }

  return { turnover, totalAmount, fee, tax, price, shares };
}
