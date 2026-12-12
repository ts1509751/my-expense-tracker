/**
 * Duplicate transaction detection utilities.
 * Detects potential duplicate entries before saving:
 *  - Same type + same date + same amount + same account
 *  - OR same type + same date + same amount + similar description/note
 */

function normalizeText(str) {
  if (!str) return '';
  return String(str)
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF21-\uFF3A]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF41-\uFF5A]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .toLowerCase()
    .replace(/[\s,，.。、!！?？\-_/()（）[\]【】]/g, '')
    .trim();
}

function getBigrams(str) {
  const bigrams = new Map();
  for (let i = 0; i < str.length - 1; i++) {
    const bg = str.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) || 0) + 1);
  }
  return bigrams;
}

export function areNotesSimilar(noteA, noteB) {
  const a = normalizeText(noteA);
  const b = normalizeText(noteB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 2 && b.length >= 2 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  if (a.length < 2 || b.length < 2) return false;

  const bgA = getBigrams(a);
  const bgB = getBigrams(b);
  let intersection = 0;
  for (const [bg, countA] of bgA.entries()) {
    const countB = bgB.get(bg) || 0;
    intersection += Math.min(countA, countB);
  }
  const dice = (2 * intersection) / ((a.length - 1) + (b.length - 1));
  return dice >= 0.55;
}

export function getTransactionAccountKey(tx) {
  if (!tx) return 'cash';
  if (tx.type === 'transfer') {
    const fromKey = `${tx.fromAccountType || 'cash'}:${tx.fromAccountId || tx.fromAccountName || ''}`;
    const toKey = `${tx.toAccountType || 'cash'}:${tx.toAccountId || tx.toAccountName || ''}`;
    return `transfer:${fromKey}->${toKey}`;
  }
  const pm = tx.paymentMethod || 'cash';
  if (pm === 'credit') {
    return `credit:${tx.cardId || tx.cardName || 'default_credit'}`;
  }
  if (pm === 'bank') {
    return `bank:${tx.accountId || tx.accountName || 'default_bank'}`;
  }
  if (pm === 'ewallet') {
    return `ewallet:${tx.accountId || tx.accountName || 'default_ewallet'}`;
  }
  return 'cash';
}

export function getTransactionAccountLabel(tx, { accounts = [], creditCards = [] } = {}) {
  if (!tx) return '現金';
  if (tx.type === 'transfer') {
    return `${tx.fromAccountName || '帳戶'} → ${tx.toAccountName || '帳戶'}`;
  }
  const pm = tx.paymentMethod || 'cash';
  if (pm === 'credit') {
    const card = creditCards.find(c => c.id === tx.cardId);
    return card?.name || tx.cardName || '信用卡';
  }
  if (pm === 'bank') {
    const acc = accounts.find(a => a.id === tx.accountId);
    return acc?.name || tx.accountName || '銀行帳戶';
  }
  if (pm === 'ewallet') {
    const acc = accounts.find(a => a.id === tx.accountId);
    return acc?.name || tx.accountName || '電子支付';
  }
  return '現金';
}

/**
 * Finds an existing transaction that appears to duplicate the candidate.
 * Returns { duplicate, reason, sameAccount, similarNote } or null.
 */
export function findPotentialDuplicate(candidate, existingTransactions = [], recentLocalTx = null) {
  if (!candidate) return null;

  const candAmount = Number(candidate.amount);
  const candDate = candidate.date || '';
  const candType = candidate.type || 'expense';
  const candAccountKey = getTransactionAccountKey(candidate);

  const checkOne = (tx) => {
    if (!tx) return null;
    if ((tx.type || 'expense') !== candType) return null;
    if ((tx.date || '') !== candDate) return null;
    if (Math.abs(Number(tx.amount) - candAmount) >= 0.005) return null;

    const sameAccount = getTransactionAccountKey(tx) === candAccountKey;
    const similarNote = areNotesSimilar(tx.description, candidate.description);

    if (sameAccount && similarNote) {
      return { duplicate: tx, reason: '同日期、同金額、同帳戶且備註相似', sameAccount: true, similarNote: true };
    }
    if (sameAccount) {
      return { duplicate: tx, reason: '同日期、同金額、同帳戶', sameAccount: true, similarNote: false };
    }
    if (similarNote) {
      return { duplicate: tx, reason: '同日期、同金額且備註相似', sameAccount: false, similarNote: true };
    }
    return null;
  };

  if (recentLocalTx) {
    const localHit = checkOne(recentLocalTx);
    if (localHit) return localHit;
  }

  for (const tx of existingTransactions) {
    const hit = checkOne(tx);
    if (hit) return hit;
  }

  return null;
}
