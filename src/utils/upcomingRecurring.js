/**
 * 未來 30 天定期支出即將扣款計算工具（純讀取，不更動定期支出自動產生邏輯）。
 *
 * 規則：
 *  - 僅統計啟用中（active !== false）且為支出型（type !== 'income'）之定期項目。
 *  - 支援每月（monthly）、每兩個月（bimonthly，依其起始月份算雙月週期）、每年（yearly）。
 *  - 嚴格遵守 startDate / endDate 有效區間，並正確處理跨年（如 12 月跨至隔年 1 月）與大小月（如 31 號於 2 月對應 28/29 號）。
 *  - 扣款日為今天（daysUntil === 0）標記為 isToday = true（「今日扣款」），即使今天已自動入帳仍顯示。
 *  - 結果依扣款日期升冪排序，並計算 30 天內合計金額。
 */

import { round2, getLocalDateString } from './formatters.js';
import { getDaysInMonth, formatYMD, normalizeFrequency } from './recurringEngine.js';

function parseYMD(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return {
    year: Number(m[1]),
    month: Number(m[2]), // 1..12
    day: Number(m[3]),
  };
}

function diffDaysYMD(startStr, endStr) {
  const a = parseYMD(startStr);
  const b = parseYMD(endStr);
  if (!a || !b) return 0;
  const utcA = Date.UTC(a.year, a.month - 1, a.day);
  const utcB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((utcB - utcA) / 86400000);
}

function addDaysYMD(dateStr, days) {
  const p = parseYMD(dateStr);
  if (!p) return dateStr;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return formatYMD(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/**
 * 解析定期項目的扣款帳戶顯示名稱（與現有帳戶／信用卡設定對應）。
 */
export function resolveRecurringAccountName(rec, { accounts = [], creditCards = [] } = {}) {
  const pm = rec?.paymentMethod || 'cash';
  if (pm === 'credit') {
    const card = creditCards.find((c) => c.id === rec.cardId);
    return card?.name || rec.cardName || '信用卡';
  }
  if (pm === 'bank') {
    const acc = accounts.find((a) => a.id === rec.accountId);
    return acc?.name || rec.accountName || '銀行帳戶';
  }
  if (pm === 'ewallet') {
    const acc = accounts.find((a) => a.id === rec.accountId);
    return acc?.name || rec.accountName || '電子支付';
  }
  return '現金';
}

/**
 * 列出由 startStr 到 endStr（皆含端點）所涵蓋的所有 (year, month1Based) 組合。
 */
function getCoveredMonths(startStr, endStr) {
  const s = parseYMD(startStr);
  const e = parseYMD(endStr);
  if (!s || !e) return [];

  const months = [];
  let y = s.year;
  let m = s.month;
  while (y < e.year || (y === e.year && m <= e.month)) {
    months.push({ year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return months;
}

/**
 * 檢查某筆定期項目是否在今日已產生對應紀錄（僅作顯示輔助，不會把今日扣款藏掉）。
 */
function checkRecordedForDate(rec, dueDate, frequency, existingTransactions = []) {
  const periodKey = dueDate.slice(0, 7);
  const yearStr = dueDate.slice(0, 4);

  if (frequency === 'yearly') {
    if (rec.lastRecordedPeriod === yearStr || rec.lastRecordedMonth === periodKey) return true;
    return existingTransactions.some(
      (t) => t.recurringId === rec.id && (t.date || '').startsWith(yearStr)
    );
  }
  if (rec.lastRecordedPeriod === periodKey || rec.lastRecordedMonth === periodKey) return true;
  return existingTransactions.some(
    (t) => t.recurringId === rec.id && (t.date || '').startsWith(periodKey)
  );
}

/**
 * 計算從 todayStr（預設本地今日）起算未來 windowDays 天內（預設 30 天）即將扣款的定期支出。
 */
export function buildUpcomingRecurringList({
  recurringExpenses = [],
  transactions = [],
  accounts = [],
  creditCards = [],
  todayStr = getLocalDateString(),
  windowDays = 30,
}) {
  const endDateStr = addDaysYMD(todayStr, windowDays);
  const coveredMonths = getCoveredMonths(todayStr, endDateStr);

  const activeExpenses = (recurringExpenses || []).filter(
    (r) => r && r.active !== false && r.type !== 'income'
  );

  const items = [];

  for (const rec of activeExpenses) {
    const frequency = normalizeFrequency(rec.frequency);
    const amount = round2(Number(rec.amount) || 0);
    if (amount <= 0) continue;

    // 計算每兩個月的基準起始月（與 recurringEngine.js 邏輯一致）
    let bimonthlyBase = Number(rec.startMonth);
    if (!bimonthlyBase && rec.startDate && rec.startDate.length >= 7) {
      bimonthlyBase = Number(rec.startDate.slice(5, 7));
    }
    if (!bimonthlyBase) {
      bimonthlyBase = Number(rec.monthOfYear) || 1;
    }
    bimonthlyBase = Math.max(1, Math.min(12, bimonthlyBase));

    const yearlyMonth = Math.max(1, Math.min(12, Number(rec.monthOfYear) || 1));
    const accountName = resolveRecurringAccountName(rec, { accounts, creditCards });

    for (const { year, month } of coveredMonths) {
      // 週期過濾：每兩個月只在對的奇偶月出現；每年只在指定月份出現
      if (frequency === 'bimonthly') {
        const parity = (((month - bimonthlyBase) % 2) + 2) % 2;
        if (parity !== 0) continue;
      } else if (frequency === 'yearly') {
        if (month !== yearlyMonth) continue;
      }

      const maxDay = getDaysInMonth(year, month);
      const day = Math.max(1, Math.min(Number(rec.dayOfMonth) || 1, maxDay));
      const dueDate = formatYMD(year, month, day);

      // 必須落在 [todayStr, endDateStr] 區間內
      if (dueDate < todayStr || dueDate > endDateStr) continue;

      // 遵守可選的 startDate 與 endDate
      if (rec.startDate && dueDate < rec.startDate) continue;
      if (rec.endDate && dueDate > rec.endDate) continue;

      const daysUntil = diffDaysYMD(todayStr, dueDate);
      const isToday = daysUntil === 0;
      const isRecordedToday = isToday
        ? checkRecordedForDate(rec, dueDate, frequency, transactions)
        : false;

      items.push({
        key: `${rec.id}_${dueDate}`,
        recurringId: rec.id,
        name: rec.name,
        amount,
        dueDate,
        shortDate: `${month}/${day}`,
        daysUntil,
        isToday,
        isRecordedToday,
        frequency,
        category: rec.category || '生活',
        accountName,
      });
    }
  }

  // 依扣款日期升冪排序；同日依金額降冪、再依名稱排序
  items.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate < b.dueDate ? -1 : 1;
    if (b.amount !== a.amount) return b.amount - a.amount;
    return String(a.name || '').localeCompare(String(b.name || ''), 'zh-TW');
  });

  const totalAmount = round2(items.reduce((sum, item) => sum + item.amount, 0));

  return {
    todayStr,
    endDateStr,
    windowDays,
    activeRecurringCount: activeExpenses.length,
    count: items.length,
    totalAmount,
    items,
  };
}
