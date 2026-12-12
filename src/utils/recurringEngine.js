/**
 * Recurring / Fixed Expense Scheduling & Deduplication Engine.
 * Supports:
 *  - Monthly (every month on dayOfMonth)
 *  - Bimonthly (every 2 months starting from startMonth on dayOfMonth)
 *  - Yearly (every year on monthOfYear / dayOfMonth)
 *  - Optional startDate & endDate boundaries
 *  - Pause / resume (active === false skips generation)
 *  - Per-item deduplication by recurringId + period (allows multiple same-name items like 2x World Gym)
 */

const pad2 = (n) => String(n).padStart(2, '0');

export function getDaysInMonth(year, month1Based) {
  return new Date(year, month1Based, 0).getDate();
}

export function formatYMD(year, month1Based, day) {
  return `${year}-${pad2(month1Based)}-${pad2(day)}`;
}

/**
 * Resolves the normalized frequency: 'monthly' | 'bimonthly' | 'yearly'
 */
export function normalizeFrequency(freq) {
  if (freq === 'yearly') return 'yearly';
  if (freq === 'bimonthly') return 'bimonthly';
  return 'monthly';
}

/**
 * Evaluates whether a recurring item has a scheduled occurrence due on or before referenceDate
 * within the current period (current month for monthly/bimonthly, current year for yearly).
 */
export function getScheduledOccurrence(rec, referenceDate = new Date()) {
  if (!rec || rec.active === false) {
    return { due: false };
  }

  const ref = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const curYear = ref.getFullYear();
  const curMonth = ref.getMonth() + 1;
  const curDay = ref.getDate();
  const todayStr = formatYMD(curYear, curMonth, curDay);

  const frequency = normalizeFrequency(rec.frequency);
  let scheduledDate;
  let periodKey;
  const yearStr = String(curYear);

  if (frequency === 'yearly') {
    const targetMonth = Math.max(1, Math.min(12, Number(rec.monthOfYear) || 1));
    const maxDay = getDaysInMonth(curYear, targetMonth);
    const targetDay = Math.max(1, Math.min(Number(rec.dayOfMonth) || 1, maxDay));
    scheduledDate = formatYMD(curYear, targetMonth, targetDay);
    periodKey = `${curYear}-${pad2(targetMonth)}`;
  } else if (frequency === 'bimonthly') {
    // Determine starting month (1..12): explicit startMonth -> month from startDate -> monthOfYear -> 1
    let baseMonth = Number(rec.startMonth);
    if (!baseMonth && rec.startDate && rec.startDate.length >= 7) {
      baseMonth = Number(rec.startDate.slice(5, 7));
    }
    if (!baseMonth) {
      baseMonth = Number(rec.monthOfYear) || 1;
    }
    const normalizedBase = Math.max(1, Math.min(12, baseMonth));

    // Check if curMonth is an active billing month (every 2 months from normalizedBase)
    const monthParityDiff = (((curMonth - normalizedBase) % 2) + 2) % 2;
    if (monthParityDiff !== 0) {
      return { due: false, frequency, yearStr };
    }

    const maxDay = getDaysInMonth(curYear, curMonth);
    const targetDay = Math.max(1, Math.min(Number(rec.dayOfMonth) || 1, maxDay));
    scheduledDate = formatYMD(curYear, curMonth, targetDay);
    periodKey = `${curYear}-${pad2(curMonth)}`;
  } else {
    const maxDay = getDaysInMonth(curYear, curMonth);
    const targetDay = Math.max(1, Math.min(Number(rec.dayOfMonth) || 1, maxDay));
    scheduledDate = formatYMD(curYear, curMonth, targetDay);
    periodKey = `${curYear}-${pad2(curMonth)}`;
  }

  // Must be on or after the scheduled date
  if (todayStr < scheduledDate) {
    return { due: false, scheduledDate, periodKey, yearStr, frequency };
  }

  // Respect optional startDate and endDate
  if (rec.startDate && scheduledDate < rec.startDate) {
    return { due: false, scheduledDate, periodKey, yearStr, frequency };
  }
  if (rec.endDate && scheduledDate > rec.endDate) {
    return { due: false, scheduledDate, periodKey, yearStr, frequency };
  }

  return {
    due: true,
    scheduledDate,
    periodKey,
    yearStr,
    frequency,
  };
}

/**
 * Checks if a recurring item has already been recorded for the given occurrence.
 * Uses rec.id (NOT name) when recurringId exists so two same-name items (e.g. 2x World Gym)
 * do NOT block each other.
 */
export function isRecurringAlreadyRecorded(rec, occurrence, existingTransactions = []) {
  if (!rec || !occurrence || !occurrence.due) return false;

  if (occurrence.frequency === 'yearly') {
    if (rec.lastRecordedPeriod === occurrence.yearStr || rec.lastRecordedMonth === occurrence.periodKey) {
      return true;
    }
    const matchedById = existingTransactions.some(
      t => t.recurringId === rec.id && (t.date || '').startsWith(occurrence.yearStr)
    );
    if (matchedById) return true;
  } else {
    if (rec.lastRecordedPeriod === occurrence.periodKey || rec.lastRecordedMonth === occurrence.periodKey) {
      return true;
    }
    const matchedById = existingTransactions.some(
      t => t.recurringId === rec.id && (t.date || '').startsWith(occurrence.periodKey)
    );
    if (matchedById) return true;
  }

  // Legacy fallback ONLY for old records created without a recurringId field
  const legacyMatch = existingTransactions.some(
    t => !t.recurringId &&
         t.description === `[固定支出] ${rec.name}` &&
         (t.date || '').startsWith(occurrence.periodKey)
  );
  return legacyMatch;
}

/**
 * Returns the list of recurring items that are due and not yet recorded for referenceDate.
 */
export function evaluateDueRecurringItems(recurringExpenses = [], existingTransactions = [], referenceDate = new Date()) {
  const dueItems = [];
  for (const rec of recurringExpenses) {
    const occurrence = getScheduledOccurrence(rec, referenceDate);
    if (!occurrence.due) continue;
    if (isRecurringAlreadyRecorded(rec, occurrence, existingTransactions)) continue;
    dueItems.push({ rec, occurrence });
  }
  return dueItems;
}

/**
 * Builds the Firestore transaction payload for an auto-generated or triggered recurring entry.
 */
export function buildRecurringTransactionPayload(rec, txDate, uid) {
  return {
    type: rec.type || 'expense',
    amount: Number(rec.amount) || 0,
    category: rec.category || '生活',
    description: `[定期支出] ${rec.name}`,
    date: txDate,
    paymentMethod: rec.paymentMethod || 'cash',
    cardId: rec.paymentMethod === 'credit' ? (rec.cardId || null) : null,
    cardName: rec.paymentMethod === 'credit' ? (rec.cardName || null) : null,
    accountId: (rec.paymentMethod === 'bank' || rec.paymentMethod === 'ewallet') ? (rec.accountId || null) : null,
    accountName: (rec.paymentMethod === 'bank' || rec.paymentMethod === 'ewallet') ? (rec.accountName || null) : null,
    isRecurring: true,
    recurringId: rec.id,
    recurringName: rec.name,
    recurringFrequency: normalizeFrequency(rec.frequency),
    uid,
    createdAt: Date.now(),
  };
}
