/**
 * 花費同比分析（Year-over-Year）計算工具。
 *
 * 計算原則：
 *  1. 嚴格排除轉帳（type === 'transfer'）與投資（'投資' 或 '投資 > ...' 分類），不混入同比收支與分類比較。
 *  2. 同期間比較：若選取的月份尚未結束（例如當月截至今天 27 日），去年同期僅統計 1 日～27 日（閏年 2/29 對應 2/28）；
 *     已結束的月份則比整月。
 *  3. 父分類彙總：所有子分類（例如「生活 > 生活用品」）一律併回父分類計算，並保留子分類明細供展開檢視；
 *     所有父分類增減金額加總完全等於同比支出增減總額。
 *  4. 資料完整度：回傳兩期有效紀錄筆數，若去年同期無資料標記 hasPrevData = false；
 *     若兩期皆有資料但較少一邊不到另一邊的一半，標記 isCountGapLarge = true。
 */

import { round2, getLocalDateString } from './formatters.js';
import { parseCategoryPath } from './categories.js';
import { isInvestmentCategory } from './monthlyReport.js';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getDaysInMonth(year, month1Based) {
  return new Date(year, month1Based, 0).getDate();
}

function parseDateParts(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
  };
}

function calcPercentChange(diff, baseValue, useAbsBase = false) {
  const denom = useAbsBase ? Math.abs(baseValue) : baseValue;
  if (!denom || denom === 0) return null;
  return Math.round((diff / denom) * 1000) / 10;
}

/**
 * 計算目標月份（year, monthIndex 0~11）與去年同月的同比分析報表。
 * @param {object} params
 * @param {number} params.year - 西元年（例如 2026）
 * @param {number} params.monthIndex - 0-indexed 月份（0=1月, 11=12月）
 * @param {Array} params.transactions - 全部記帳紀錄
 * @param {string} [params.todayStr] - YYYY-MM-DD 本地今日日期（預設使用裝置本地日期）
 */
export function buildYoYReport({
  year,
  monthIndex,
  transactions = [],
  todayStr = getLocalDateString(),
}) {
  const targetMonth = monthIndex + 1; // 1..12
  const prevYear = year - 1;

  const curDaysInMonth = getDaysInMonth(year, targetMonth);
  const prevDaysInMonth = getDaysInMonth(prevYear, targetMonth);

  const today = parseDateParts(todayStr) || parseDateParts(getLocalDateString());
  const isCurrentMonthOngoing =
    Boolean(today) &&
    year === today.year &&
    targetMonth === today.month &&
    today.day < curDaysInMonth;

  const isFutureMonth =
    Boolean(today) &&
    (year > today.year || (year === today.year && targetMonth > today.month));

  const curEndDay = isCurrentMonthOngoing ? today.day : curDaysInMonth;
  const prevEndDay = isCurrentMonthOngoing
    ? Math.min(today.day, prevDaysInMonth)
    : prevDaysInMonth;

  const curMonthPrefix = `${year}-${pad2(targetMonth)}`;
  const prevMonthPrefix = `${prevYear}-${pad2(targetMonth)}`;

  const currentRange = {
    start: `${curMonthPrefix}-01`,
    end: `${curMonthPrefix}-${pad2(curEndDay)}`,
    year,
    month: targetMonth,
    endDay: curEndDay,
    daysInMonth: curDaysInMonth,
  };

  const prevRange = {
    start: `${prevMonthPrefix}-01`,
    end: `${prevMonthPrefix}-${pad2(prevEndDay)}`,
    year: prevYear,
    month: targetMonth,
    endDay: prevEndDay,
    daysInMonth: prevDaysInMonth,
  };

  const inRange = (d, range) =>
    typeof d === 'string' && d >= range.start && d <= range.end;

  // 篩出範圍內非轉帳、非投資之有效收支紀錄
  const currentIncomeTxs = [];
  const currentExpenseTxs = [];
  const prevIncomeTxs = [];
  const prevExpenseTxs = [];

  let excludedCurrentTransfers = 0;
  let excludedCurrentInvestments = 0;
  let excludedPrevTransfers = 0;
  let excludedPrevInvestments = 0;

  for (const tx of transactions || []) {
    if (!tx || !tx.date) continue;

    const inCur = inRange(tx.date, currentRange);
    const inPrev = !inCur && inRange(tx.date, prevRange);
    if (!inCur && !inPrev) continue;

    if (tx.type === 'transfer') {
      if (inCur) excludedCurrentTransfers += 1;
      else excludedPrevTransfers += 1;
      continue;
    }

    if (tx.type === 'expense' && isInvestmentCategory(tx.category)) {
      if (inCur) excludedCurrentInvestments += 1;
      else excludedPrevInvestments += 1;
      continue;
    }

    if (tx.type === 'income') {
      if (inCur) currentIncomeTxs.push(tx);
      else prevIncomeTxs.push(tx);
    } else if (tx.type === 'expense') {
      if (inCur) currentExpenseTxs.push(tx);
      else prevExpenseTxs.push(tx);
    }
  }

  const sumAmt = (list) =>
    round2(list.reduce((sum, t) => sum + (Number(t.amount) || 0), 0));

  const currentIncome = sumAmt(currentIncomeTxs);
  const currentExpense = sumAmt(currentExpenseTxs);
  const currentBalance = round2(currentIncome - currentExpense);
  const currentCount = currentIncomeTxs.length + currentExpenseTxs.length;

  const prevIncome = sumAmt(prevIncomeTxs);
  const prevExpense = sumAmt(prevExpenseTxs);
  const prevBalance = round2(prevIncome - prevExpense);
  const prevCount = prevIncomeTxs.length + prevExpenseTxs.length;

  const hasCurrentData = currentCount > 0;
  const hasPrevData = prevCount > 0;

  const incomeDiff = round2(currentIncome - prevIncome);
  const expenseDiff = round2(currentExpense - prevExpense);
  const balanceDiff = round2(currentBalance - prevBalance);

  const summary = {
    income: {
      current: currentIncome,
      prev: prevIncome,
      diff: incomeDiff,
      percent: hasPrevData ? calcPercentChange(incomeDiff, prevIncome, false) : null,
    },
    expense: {
      current: currentExpense,
      prev: prevExpense,
      diff: expenseDiff,
      percent: hasPrevData ? calcPercentChange(expenseDiff, prevExpense, false) : null,
    },
    balance: {
      current: currentBalance,
      prev: prevBalance,
      diff: balanceDiff,
      percent: hasPrevData ? calcPercentChange(balanceDiff, prevBalance, true) : null,
    },
  };

  // 資料完整度檢查：兩期皆有紀錄時，任一邊筆數不到另一邊的一半
  const minCount = Math.min(currentCount, prevCount);
  const maxCount = Math.max(currentCount, prevCount);
  const isCountGapLarge = hasCurrentData && hasPrevData && minCount < maxCount * 0.5;

  // 消費支出父分類彙總（子分類併回父分類，同時保留子分類明細供展開）
  const DIRECT_KEY = '__DIRECT__';
  const parentMap = {};

  const addExpenseToParentMap = (tx, bucket) => {
    const parsed = parseCategoryPath(tx.category || '');
    const parent = parsed.parent || (tx.parentCategory || '').trim() || '未分類';
    const sub = parsed.sub || (tx.subCategory || '').trim() || null;
    const amt = Number(tx.amount) || 0;

    if (!parentMap[parent]) {
      parentMap[parent] = {
        category: parent,
        currentAmount: 0,
        prevAmount: 0,
        currentCount: 0,
        prevCount: 0,
        subMap: {},
      };
    }

    const entry = parentMap[parent];
    if (bucket === 'current') {
      entry.currentAmount = round2(entry.currentAmount + amt);
      entry.currentCount += 1;
    } else {
      entry.prevAmount = round2(entry.prevAmount + amt);
      entry.prevCount += 1;
    }

    const subKey = sub || DIRECT_KEY;
    if (!entry.subMap[subKey]) {
      entry.subMap[subKey] = {
        key: subKey,
        name: sub ? sub : `${parent}（未細分）`,
        isDirect: !sub,
        currentAmount: 0,
        prevAmount: 0,
        currentCount: 0,
        prevCount: 0,
      };
    }

    const subEntry = entry.subMap[subKey];
    if (bucket === 'current') {
      subEntry.currentAmount = round2(subEntry.currentAmount + amt);
      subEntry.currentCount += 1;
    } else {
      subEntry.prevAmount = round2(subEntry.prevAmount + amt);
      subEntry.prevCount += 1;
    }
  };

  currentExpenseTxs.forEach((tx) => addExpenseToParentMap(tx, 'current'));
  prevExpenseTxs.forEach((tx) => addExpenseToParentMap(tx, 'prev'));

  const allCategories = Object.values(parentMap)
    .map((entry) => {
      const diff = round2(entry.currentAmount - entry.prevAmount);
      const absDiff = Math.abs(diff);
      const percent = entry.prevAmount > 0 ? calcPercentChange(diff, entry.prevAmount, false) : null;

      const rawSubs = Object.values(entry.subMap);
      const hasNamedSub = rawSubs.some((s) => !s.isDirect);
      const subCategories = hasNamedSub
        ? rawSubs
            .map((s) => {
              const sDiff = round2(s.currentAmount - s.prevAmount);
              return {
                key: s.key,
                name: s.name,
                isDirect: s.isDirect,
                currentAmount: s.currentAmount,
                prevAmount: s.prevAmount,
                currentCount: s.currentCount,
                prevCount: s.prevCount,
                diff: sDiff,
                absDiff: Math.abs(sDiff),
                percent: s.prevAmount > 0 ? calcPercentChange(sDiff, s.prevAmount, false) : null,
              };
            })
            .sort((a, b) => b.absDiff - a.absDiff || b.currentAmount - a.currentAmount)
        : [];

      return {
        category: entry.category,
        currentAmount: entry.currentAmount,
        prevAmount: entry.prevAmount,
        currentCount: entry.currentCount,
        prevCount: entry.prevCount,
        diff,
        absDiff,
        percent,
        hasSubCategories: subCategories.length > 0,
        subCategories,
      };
    })
    .sort((a, b) => b.absDiff - a.absDiff || b.currentAmount - a.currentAmount);

  const topCategories = allCategories.slice(0, 5);
  const categoryDiffSum = round2(allCategories.reduce((sum, c) => sum + c.diff, 0));

  return {
    currentRange,
    prevRange,
    isPartialMonth: isCurrentMonthOngoing,
    isFutureMonth,
    currentCount,
    prevCount,
    currentExpenseCount: currentExpenseTxs.length,
    prevExpenseCount: prevExpenseTxs.length,
    hasCurrentData,
    hasPrevData,
    isCountGapLarge,
    summary,
    topCategories,
    allCategories,
    categoryDiffSum,
    excluded: {
      currentTransfers: excludedCurrentTransfers,
      currentInvestments: excludedCurrentInvestments,
      prevTransfers: excludedPrevTransfers,
      prevInvestments: excludedPrevInvestments,
    },
  };
}
