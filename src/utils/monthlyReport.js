/**
 * Monthly Report Drill-Down Calculation Utilities.
 *
 * Rules:
 *  - Transfers (type === 'transfer') are NEVER counted as income, expense, or category share.
 *  - Investments (from investments collection AND any ledger tx under '投資' category) are NEVER
 *    mixed into consumption category shares; they are separated into their own section.
 *  - Subcategories (e.g. '生活 > 生活用品') appear directly in category breakdown & MoM comparison.
 */

import { round2, resolveInvestmentAmounts } from './formatters.js';

export function getPreviousMonthStr(monthStr) {
  if (!monthStr || monthStr.length < 7) return '';
  const [yStr, mStr] = monthStr.split('-');
  let y = Number(yStr);
  let m = Number(mStr);
  if (isNaN(y) || isNaN(m)) return '';
  if (m === 1) {
    y -= 1;
    m = 12;
  } else {
    m -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function isInvestmentCategory(category) {
  if (!category || typeof category !== 'string') return false;
  const trimmed = category.trim();
  return trimmed === '投資' || trimmed.startsWith('投資 > ');
}

export function resolveAccountSummaryInfo(tx, { accounts = [], creditCards = [] } = {}) {
  const pm = tx.paymentMethod || 'cash';
  if (pm === 'credit') {
    const card = creditCards.find(c => c.id === tx.cardId);
    const name = card?.name || tx.cardName || '信用卡';
    return { key: `credit:${tx.cardId || name}`, label: name, icon: '💳', type: 'credit' };
  }
  if (pm === 'bank') {
    const acc = accounts.find(a => a.id === tx.accountId);
    const name = acc?.name || tx.accountName || '銀行帳戶';
    return { key: `bank:${tx.accountId || name}`, label: name, icon: '🏦', type: 'bank' };
  }
  if (pm === 'ewallet') {
    const acc = accounts.find(a => a.id === tx.accountId);
    const name = acc?.name || tx.accountName || '電子支付';
    return { key: `ewallet:${tx.accountId || name}`, label: name, icon: '📱', type: 'ewallet' };
  }
  return { key: 'cash', label: '現金', icon: '💵', type: 'cash' };
}

/**
 * Computes full monthly drill-down analytics for a target monthStr ('YYYY-MM').
 */
export function buildMonthlyDrilldown({
  monthStr,
  transactions = [],
  investments = [],
  accounts = [],
  creditCards = [],
}) {
  const prevMonthStr = getPreviousMonthStr(monthStr);

  const monthTxs = transactions.filter(t => (t.date || '').startsWith(monthStr));
  const prevMonthTxs = prevMonthStr
    ? transactions.filter(t => (t.date || '').startsWith(prevMonthStr))
    : [];

  // Separate transfers, ledger investment-category expenses, and actual consumption expenses
  const transferTxs = monthTxs.filter(t => t.type === 'transfer');
  const ledgerInvestTxs = monthTxs.filter(t => t.type === 'expense' && isInvestmentCategory(t.category));
  const consumptionTxs = monthTxs.filter(t => t.type === 'expense' && !isInvestmentCategory(t.category));
  const prevConsumptionTxs = prevMonthTxs.filter(t => t.type === 'expense' && !isInvestmentCategory(t.category));

  const consumptionTotal = round2(consumptionTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const prevConsumptionTotal = round2(prevConsumptionTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0));
  const consumptionDiff = round2(consumptionTotal - prevConsumptionTotal);
  const consumptionDiffPercent = prevConsumptionTotal > 0
    ? Math.round((consumptionDiff / prevConsumptionTotal) * 100)
    : null;

  // Previous month category map
  const prevCatMap = {};
  prevConsumptionTxs.forEach(t => {
    const cat = t.category || '未分類';
    prevCatMap[cat] = round2((prevCatMap[cat] || 0) + (Number(t.amount) || 0));
  });

  // Current month category map
  const curCatMap = {};
  consumptionTxs.forEach(t => {
    const cat = t.category || '未分類';
    if (!curCatMap[cat]) {
      curCatMap[cat] = { category: cat, amount: 0, count: 0 };
    }
    curCatMap[cat].amount = round2(curCatMap[cat].amount + (Number(t.amount) || 0));
    curCatMap[cat].count += 1;
  });

  // Category breakdown sorted descending by amount
  const categoryBreakdown = Object.values(curCatMap)
    .map(item => {
      const prevAmount = prevCatMap[item.category] || 0;
      const diff = round2(item.amount - prevAmount);
      const percent = consumptionTotal > 0
        ? Math.round((item.amount / consumptionTotal) * 1000) / 10
        : 0;
      const diffPercent = prevAmount > 0
        ? Math.round((diff / prevAmount) * 100)
        : null;
      return {
        ...item,
        prevAmount,
        diff,
        percent,
        diffPercent,
      };
    })
    .sort((a, b) => b.amount - a.amount);

  // Top 3 category changes vs previous month (by absolute diff)
  const allCatKeys = new Set([...Object.keys(curCatMap), ...Object.keys(prevCatMap)]);
  const topCategoryChanges = Array.from(allCatKeys)
    .map(cat => {
      const currentAmount = curCatMap[cat]?.amount || 0;
      const prevAmount = prevCatMap[cat] || 0;
      const diff = round2(currentAmount - prevAmount);
      const diffPercent = prevAmount > 0 ? Math.round((diff / prevAmount) * 100) : null;
      return {
        category: cat,
        currentAmount,
        prevAmount,
        diff,
        absDiff: Math.abs(diff),
        direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
        diffPercent,
      };
    })
    .filter(item => item.absDiff > 0)
    .sort((a, b) => b.absDiff - a.absDiff)
    .slice(0, 3);

  // Account breakdown (consumption expenses only, excluding transfers & investments)
  const accMap = {};
  consumptionTxs.forEach(t => {
    const info = resolveAccountSummaryInfo(t, { accounts, creditCards });
    if (!accMap[info.key]) {
      accMap[info.key] = { ...info, amount: 0, count: 0 };
    }
    accMap[info.key].amount = round2(accMap[info.key].amount + (Number(t.amount) || 0));
    accMap[info.key].count += 1;
  });

  const accountBreakdown = Object.values(accMap)
    .map(item => ({
      ...item,
      percent: consumptionTotal > 0
        ? Math.round((item.amount / consumptionTotal) * 1000) / 10
        : 0,
    }))
    .sort((a, b) => b.amount - a.amount);

  // Separated Transfers summary
  let transferTotal = 0;
  let cardBillTotal = 0;
  let cardBillCount = 0;
  let normalTransferTotal = 0;
  let normalTransferCount = 0;

  transferTxs.forEach(t => {
    const amt = Number(t.amount) || 0;
    transferTotal = round2(transferTotal + amt);
    if (t.toAccountType === 'credit') {
      cardBillTotal = round2(cardBillTotal + amt);
      cardBillCount += 1;
    } else {
      normalTransferTotal = round2(normalTransferTotal + amt);
      normalTransferCount += 1;
    }
  });

  // Separated Investments summary (from investment page + any ledger '投資' category tx)
  const monthInvestments = investments.filter(inv => (inv.date || '').startsWith(monthStr));
  let invBuyTwd = 0;
  let invBuyUsdUnconverted = 0;
  let invBuyCount = 0;
  let invSellTwd = 0;
  let invSellUsdUnconverted = 0;
  let invSellCount = 0;

  monthInvestments.forEach(inv => {
    const cur = inv.currency || 'TWD';
    const { totalAmount: rawTotal } = resolveInvestmentAmounts(inv);
    const rate = Number(inv.exchangeRate) || 0;
    const hasTwd = cur === 'TWD' || (inv.twdTotalAmount !== undefined && inv.twdTotalAmount !== null) || rate > 0;
    const twdAmt = cur === 'TWD'
      ? rawTotal
      : (inv.twdTotalAmount !== undefined && inv.twdTotalAmount !== null
        ? round2(inv.twdTotalAmount)
        : round2(rawTotal * rate));

    if (inv.action === 'buy') {
      invBuyCount += 1;
      if (hasTwd) invBuyTwd = round2(invBuyTwd + twdAmt);
      else invBuyUsdUnconverted = round2(invBuyUsdUnconverted + rawTotal);
    } else if (inv.action === 'sell') {
      invSellCount += 1;
      if (hasTwd) invSellTwd = round2(invSellTwd + twdAmt);
      else invSellUsdUnconverted = round2(invSellUsdUnconverted + rawTotal);
    }
  });

  const ledgerInvestTotal = round2(ledgerInvestTxs.reduce((s, t) => s + (Number(t.amount) || 0), 0));

  return {
    monthStr,
    prevMonthStr,
    consumptionTotal,
    consumptionCount: consumptionTxs.length,
    prevConsumptionTotal,
    consumptionDiff,
    consumptionDiffPercent,
    categoryBreakdown,
    topCategoryChanges,
    accountBreakdown,
    transfers: {
      count: transferTxs.length,
      total: transferTotal,
      cardBillCount,
      cardBillTotal,
      normalTransferCount,
      normalTransferTotal,
    },
    investments: {
      invBuyCount,
      invBuyTwd,
      invBuyUsdUnconverted,
      invSellCount,
      invSellTwd,
      invSellUsdUnconverted,
      ledgerInvestCount: ledgerInvestTxs.length,
      ledgerInvestTotal,
      hasAny: monthInvestments.length > 0 || ledgerInvestTxs.length > 0,
    },
  };
}
