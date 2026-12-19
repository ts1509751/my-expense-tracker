import {
  ApiError,
  generatePersonalToken,
  handlePreflight,
  verifyPersonalToken,
  verifyFirebaseUser,
  sendJson,
  sendError,
} from './auth.js';
import {
  TIMEZONE,
  getTaipeiDateString,
  validateDateString,
  validateMonthString,
  parseJsonBody,
  extractIdempotencyKey,
  buildIdempotencyDocId,
  normalizeTransactionType,
  normalizeInvestmentAction,
  normalizeAssetType,
  normalizeCurrency,
  loadUserSettings,
  resolveLedgerAccount,
  resolveTransferSide,
  resolveInvestmentAccount,
  formatSubCategoryKey,
  parseCategoryPath,
  getCategoryIcon,
  getCategoryType,
  round2,
  roundShares,
  roundPrice,
  findPotentialDuplicate,
  findDuplicateInvestment,
  getTransactionAccountLabel,
} from './helpers.js';

/**
 * GET / POST / DELETE /api/v1/token
 * Authenticated with Firebase Auth ID Token (from logged-in web Settings page).
 * Manages the user's Personal API Token (stored ONLY as SHA-256 hash in api_tokens/{tokenHash}).
 */
export async function handleToken(req, res, { db, auth }) {
  if (handlePreflight(req, res)) return;

  try {
    const user = await verifyFirebaseUser(req, auth);

    if (req.method === 'GET') {
      const snap = await db.collection('api_tokens').where('uid', '==', user.uid).get();
      const activeDocs = snap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(d => d.revoked !== true)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

      if (activeDocs.length === 0) {
        return sendJson(res, 200, {
          ok: true,
          hasToken: false,
          tokenPrefix: null,
          createdAt: null,
          lastUsedAt: null,
        });
      }

      const current = activeDocs[0];
      return sendJson(res, 200, {
        ok: true,
        hasToken: true,
        tokenPrefix: current.tokenPrefix || null,
        createdAt: current.createdAt || null,
        lastUsedAt: current.lastUsedAt || null,
      });
    }

    if (req.method === 'POST') {
      const { token, tokenHash, tokenPrefix } = generatePersonalToken();
      const now = Date.now();

      // Revoke / remove any existing tokens for this user so only one active personal token exists
      const existingSnap = await db.collection('api_tokens').where('uid', '==', user.uid).get();
      const batch = db.batch();
      existingSnap.docs.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      const newTokenRef = db.collection('api_tokens').doc(tokenHash);
      batch.set(newTokenRef, {
        uid: user.uid,
        tokenPrefix,
        createdAt: now,
        lastUsedAt: null,
        revoked: false,
      });
      await batch.commit();

      return sendJson(res, 201, {
        ok: true,
        token, // Plaintext shown ONCE at creation time; database only stores SHA-256 hash
        tokenPrefix,
        createdAt: now,
        warning: '此個人 Token 僅顯示這一次，關閉後無法再查看明文；請立即複製並妥善保存。',
      });
    }

    if (req.method === 'DELETE') {
      const existingSnap = await db.collection('api_tokens').where('uid', '==', user.uid).get();
      if (existingSnap.empty) {
        return sendJson(res, 200, { ok: true, revoked: true, revokedCount: 0 });
      }
      const batch = db.batch();
      existingSnap.docs.forEach(docSnap => {
        batch.delete(docSnap.ref);
      });
      await batch.commit();

      return sendJson(res, 200, {
        ok: true,
        revoked: true,
        revokedCount: existingSnap.docs.length,
      });
    }

    throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅支援 GET、POST、DELETE');
  } catch (err) {
    return sendError(res, err);
  }
}

/**
 * GET /api/v1/meta
 * Authenticated with Personal Bearer Token.
 * Lists active categories (including subcategories), ledger accounts, credit cards, and investment accounts.
 */
export async function handleMeta(req, res, { db }) {
  if (handlePreflight(req, res)) return;

  try {
    if (req.method !== 'GET') {
      throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅支援 GET');
    }

    const { uid } = await verifyPersonalToken(req, db);
    const settings = await loadUserSettings(db, uid);

    const disabledSet = new Set(settings.disabledCategories || []);
    const activeParents = settings.categories.filter(cat => !disabledSet.has(cat));

    const categories = [];
    const flatCategories = [];

    for (const parent of activeParents) {
      const rawSubs = Array.isArray(settings.subCategories?.[parent]) ? settings.subCategories[parent] : [];
      const activeSubs = rawSubs.filter(sub => !disabledSet.has(formatSubCategoryKey(parent, sub)));

      const catType = getCategoryType(parent, settings.categoryTypes);
      const icon = getCategoryIcon(parent, settings.categoryIcons);

      categories.push({
        name: parent,
        type: catType,
        icon,
        subCategories: activeSubs.map(sub => ({
          name: sub,
          fullName: formatSubCategoryKey(parent, sub),
        })),
      });

      flatCategories.push(parent);
      activeSubs.forEach(sub => flatCategories.push(formatSubCategoryKey(parent, sub)));
    }

    const bankAccounts = settings.accounts
      .filter(a => a.type === 'bank')
      .map(a => ({ id: a.id, name: a.name, type: 'bank', institution: a.institution || '' }));

    const ewalletAccounts = settings.accounts
      .filter(a => a.type === 'ewallet')
      .map(a => ({ id: a.id, name: a.name, type: 'ewallet', institution: a.institution || '' }));

    const creditCards = settings.creditCards.map(c => ({
      id: c.id,
      name: c.name,
      type: 'credit',
      bank: c.bank || '',
      limit: Number(c.limit || 0),
    }));

    const investmentAccounts = settings.investmentAccounts.map(a => ({
      id: a.id,
      name: a.name,
      broker: a.broker || '',
      isDefault: Boolean(a.isDefault),
    }));

    return sendJson(res, 200, {
      ok: true,
      timezone: TIMEZONE,
      today: getTaipeiDateString(),
      categories,
      flatCategories,
      accounts: {
        cash: { id: 'cash', name: '現金', type: 'cash' },
        bank: bankAccounts,
        ewallet: ewalletAccounts,
        credit: creditCards,
      },
      investmentAccounts,
    });
  } catch (err) {
    return sendError(res, err);
  }
}

/**
 * GET /api/v1/transactions?month=YYYY-MM
 * POST /api/v1/transactions
 * Authenticated with Personal Bearer Token.
 */
export async function handleTransactions(req, res, { db }) {
  if (handlePreflight(req, res)) return;

  try {
    const { uid } = await verifyPersonalToken(req, db);

    if (req.method === 'GET') {
      const month = validateMonthString(req.query?.month);
      const [txSnap, settings] = await Promise.all([
        db.collection('transactions').where('uid', '==', uid).get(),
        loadUserSettings(db, uid),
      ]);

      const monthTxs = txSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => typeof t.date === 'string' && t.date.startsWith(month))
        .sort((a, b) => {
          const dateDiff = new Date(b.date) - new Date(a.date);
          return dateDiff !== 0 ? dateDiff : (b.createdAt || 0) - (a.createdAt || 0);
        });

      const income = round2(
        monthTxs.filter(t => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const expense = round2(
        monthTxs.filter(t => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );
      const balance = round2(income - expense);
      const transferTotal = round2(
        monthTxs.filter(t => t.type === 'transfer').reduce((s, t) => s + (Number(t.amount) || 0), 0)
      );

      const formattedTxs = monthTxs.map(tx => ({
        id: tx.id,
        date: tx.date,
        type: tx.type,
        amount: round2(tx.amount),
        category: tx.category || '',
        ...(tx.parentCategory ? { parentCategory: tx.parentCategory } : {}),
        ...(tx.subCategory ? { subCategory: tx.subCategory } : {}),
        description: tx.description || '',
        paymentMethod: tx.paymentMethod || 'cash',
        account: getTransactionAccountLabel(tx, {
          accounts: settings.accounts,
          creditCards: settings.creditCards,
        }),
        ...(tx.type === 'transfer'
          ? {
              fromAccountName: tx.fromAccountName || null,
              toAccountName: tx.toAccountName || null,
            }
          : {}),
        createdAt: tx.createdAt || null,
      }));

      return sendJson(res, 200, {
        ok: true,
        month,
        timezone: TIMEZONE,
        summary: {
          income,
          expense,
          balance,
          transferTotal,
          count: formattedTxs.length,
        },
        transactions: formattedTxs,
      });
    }

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      const idempotencyKey = extractIdempotencyKey(req, body);
      const idemDocId = idempotencyKey ? buildIdempotencyDocId(uid, 'transactions:create', idempotencyKey) : null;

      // Fast-path idempotency check before validating/querying
      if (idemDocId) {
        const existingIdem = await db.collection('api_idempotency').doc(idemDocId).get();
        if (existingIdem.exists && existingIdem.data()?.responseBody) {
          const cached = existingIdem.data().responseBody;
          return sendJson(res, 200, {
            ...cached,
            created: false,
            idempotentReplay: true,
          });
        }
      }

      const type = normalizeTransactionType(body.type);
      const rawAmount = Number(body.amount);
      if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
        throw new ApiError(400, 'INVALID_AMOUNT', 'amount 必須為大於 0 的數字');
      }
      const amount = round2(rawAmount);
      const date = validateDateString(body.date, 'date');
      const description = String(body.description ?? body.note ?? '').trim();
      const force = Boolean(body.force);

      const settings = await loadUserSettings(db, uid);
      let payload;

      if (type === 'transfer') {
        const fromSide = resolveTransferSide(
          body.fromAccount ?? body.from ?? body.fromAccountName,
          settings,
          'fromAccount'
        );
        const toSide = resolveTransferSide(
          body.toAccount ?? body.to ?? body.toAccountName,
          settings,
          'toAccount'
        );
        if (fromSide.key === toSide.key) {
          throw new ApiError(400, 'SAME_TRANSFER_ACCOUNT', '轉出與轉入帳戶不可相同');
        }

        payload = {
          type: 'transfer',
          amount,
          category: toSide.type === 'credit' ? '繳卡費' : '轉帳',
          description,
          date,
          paymentMethod: fromSide.type,
          cardId: null,
          cardName: null,
          accountId: fromSide.type === 'bank' || fromSide.type === 'ewallet' ? fromSide.id : null,
          accountName: fromSide.name,
          fromAccountType: fromSide.type,
          fromAccountId: fromSide.id,
          fromAccountName: fromSide.name,
          toAccountType: toSide.type,
          toAccountId: toSide.id,
          toAccountName: toSide.name,
        };
      } else {
        const rawCat = String(body.category || '').trim();
        const rawSub = String(body.subCategory || '').trim();
        if (!rawCat) {
          throw new ApiError(400, 'MISSING_CATEGORY', '支出與收入紀錄必須提供 category（可先呼叫 GET /api/v1/meta 查詢）');
        }
        const fullCategory = rawSub && !rawCat.includes(' > ')
          ? formatSubCategoryKey(rawCat, rawSub)
          : rawCat;
        const { parent: catParent, sub: catSub } = parseCategoryPath(fullCategory);

        const resolvedAcc = resolveLedgerAccount(
          {
            account: body.account,
            paymentMethod: body.paymentMethod,
            accountId: body.accountId,
            accountName: body.accountName,
            cardId: body.cardId,
            cardName: body.cardName,
          },
          settings
        );

        payload = {
          type,
          amount,
          category: fullCategory,
          ...(catSub ? { parentCategory: catParent, subCategory: catSub } : {}),
          description,
          date,
          paymentMethod: resolvedAcc.paymentMethod,
          cardId: resolvedAcc.cardId,
          cardName: resolvedAcc.cardName,
          accountId: resolvedAcc.accountId,
          accountName: resolvedAcc.accountName,
        };
      }

      // Check suspected duplicates (same date + same amount + same/similar note OR same account)
      const existingTxSnap = await db.collection('transactions').where('uid', '==', uid).get();
      const sameDateTxs = existingTxSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(t => t.date === date);

      const dupMatch = findPotentialDuplicate(payload, sameDateTxs);
      const duplicateWarning = dupMatch
        ? {
            reason: dupMatch.reason,
            message: '偵測到同日疑似重複紀錄',
            existing: {
              id: dupMatch.duplicate.id,
              date: dupMatch.duplicate.date,
              type: dupMatch.duplicate.type,
              amount: round2(dupMatch.duplicate.amount),
              category: dupMatch.duplicate.category || '',
              account: getTransactionAccountLabel(dupMatch.duplicate, {
                accounts: settings.accounts,
                creditCards: settings.creditCards,
              }),
              description: dupMatch.duplicate.description || '',
            },
          }
        : null;

      // Never silently create a duplicate; return 409 with warning unless caller explicitly sets force: true
      if (duplicateWarning && !force) {
        return sendJson(res, 409, {
          ok: false,
          created: false,
          idempotentReplay: false,
          duplicateWarning,
          hint: '未寫入重複紀錄。如確認要強制建立，請帶入 "force": true 並使用新的 Idempotency-Key 重送。',
        });
      }

      const now = Date.now();
      const docToSave = {
        ...payload,
        uid,
        createdAt: now,
        source: 'api',
      };

      const buildSuccessBody = (docId) => ({
        ok: true,
        created: true,
        idempotentReplay: false,
        transaction: {
          id: docId,
          ...payload,
          account: getTransactionAccountLabel(payload, {
            accounts: settings.accounts,
            creditCards: settings.creditCards,
          }),
          createdAt: now,
        },
        ...(duplicateWarning ? { duplicateWarning } : {}),
      });

      if (idemDocId) {
        const idemRef = db.collection('api_idempotency').doc(idemDocId);
        const result = await db.runTransaction(async (tx) => {
          const idemSnap = await tx.get(idemRef);
          if (idemSnap.exists && idemSnap.data()?.responseBody) {
            return { replay: true, body: idemSnap.data().responseBody };
          }
          const newRef = db.collection('transactions').doc();
          const responseBody = buildSuccessBody(newRef.id);
          tx.set(newRef, docToSave);
          tx.set(idemRef, {
            uid,
            scope: 'transactions:create',
            status: 'completed',
            resourceId: newRef.id,
            responseBody,
            createdAt: now,
          });
          return { replay: false, body: responseBody };
        });

        if (result.replay) {
          return sendJson(res, 200, {
            ...result.body,
            created: false,
            idempotentReplay: true,
          });
        }
        return sendJson(res, 201, result.body);
      }

      const newRef = db.collection('transactions').doc();
      await newRef.set(docToSave);
      return sendJson(res, 201, buildSuccessBody(newRef.id));
    }

    throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅支援 GET、POST');
  } catch (err) {
    return sendError(res, err);
  }
}

/**
 * GET /api/v1/investments[?month=YYYY-MM]
 * POST /api/v1/investments
 * Authenticated with Personal Bearer Token.
 * Supports both Amount Mode (investedAmount + currency + optional exchangeRate + optional shares)
 * and Shares Mode (price + shares + fee + tax), matching InvestmentContext / InvestmentModal fields exactly.
 */
export async function handleInvestments(req, res, { db }) {
  if (handlePreflight(req, res)) return;

  try {
    const { uid } = await verifyPersonalToken(req, db);

    if (req.method === 'GET') {
      const monthFilter = req.query?.month ? validateMonthString(req.query.month) : null;
      const snap = await db.collection('investments').where('uid', '==', uid).get();

      let list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      if (monthFilter) {
        list = list.filter(item => typeof item.date === 'string' && item.date.startsWith(monthFilter));
      }
      list.sort((a, b) => {
        const dateDiff = new Date(b.date) - new Date(a.date);
        return dateDiff !== 0 ? dateDiff : (b.createdAt || 0) - (a.createdAt || 0);
      });

      return sendJson(res, 200, {
        ok: true,
        ...(monthFilter ? { month: monthFilter } : {}),
        timezone: TIMEZONE,
        count: list.length,
        investments: list,
      });
    }

    if (req.method === 'POST') {
      const body = parseJsonBody(req);
      const idempotencyKey = extractIdempotencyKey(req, body);
      const idemDocId = idempotencyKey ? buildIdempotencyDocId(uid, 'investments:create', idempotencyKey) : null;

      if (idemDocId) {
        const existingIdem = await db.collection('api_idempotency').doc(idemDocId).get();
        if (existingIdem.exists && existingIdem.data()?.responseBody) {
          const cached = existingIdem.data().responseBody;
          return sendJson(res, 200, {
            ...cached,
            created: false,
            idempotentReplay: true,
          });
        }
      }

      const action = normalizeInvestmentAction(body.action);
      const assetType = normalizeAssetType(body.assetType);
      const symbol = String(body.symbol || '').trim();
      if (!symbol) {
        throw new ApiError(400, 'MISSING_SYMBOL', '必須提供標的代號或名稱 symbol（例如 VOO 或 0050 元大台灣50）');
      }

      const currency = normalizeCurrency(body.currency);
      const date = validateDateString(body.date, 'date');
      const force = Boolean(body.force);
      const notes = String(body.notes ?? body.description ?? '').trim();

      // Determine inputMode ('amount' | 'shares')
      let inputMode;
      const rawMode = String(body.inputMode || '').trim().toLowerCase();
      if (rawMode === 'amount' || rawMode === '金額' || rawMode === '金額模式') {
        inputMode = 'amount';
      } else if (rawMode === 'shares' || rawMode === '股數' || rawMode === '股數模式') {
        inputMode = 'shares';
      } else if (
        (body.investedAmount !== undefined || body.amount !== undefined || body.turnover !== undefined) &&
        (body.price === undefined || body.price === null || body.price === '')
      ) {
        inputMode = 'amount';
      } else {
        inputMode = 'shares';
      }

      const fee = round2(body.fee ?? 0);
      const tax = action === 'sell' ? round2(body.tax ?? 0) : round2(body.tax ?? 0);
      if (fee < 0 || tax < 0) {
        throw new ApiError(400, 'INVALID_FEE', 'fee 與 tax 不可為負數');
      }

      let price = 0;
      let shares = 0;
      let turnover = 0;

      if (inputMode === 'amount') {
        const rawInvested = Number(body.investedAmount ?? body.amount ?? body.turnover);
        if (!Number.isFinite(rawInvested) || rawInvested <= 0) {
          throw new ApiError(400, 'INVALID_AMOUNT', '金額模式必須提供大於 0 的 investedAmount（或 amount）');
        }
        turnover = round2(rawInvested);
        const rawShares = body.shares !== undefined && body.shares !== null && body.shares !== ''
          ? Number(body.shares)
          : 0;
        if (!Number.isFinite(rawShares) || rawShares < 0) {
          throw new ApiError(400, 'INVALID_SHARES', 'shares 不可為負數');
        }
        shares = roundShares(rawShares);
        price = shares > 0 ? roundPrice(turnover / shares) : 0;
      } else {
        const rawPrice = Number(body.price);
        const rawShares = Number(body.shares);
        if (!Number.isFinite(rawPrice) || rawPrice <= 0) {
          throw new ApiError(400, 'INVALID_PRICE', '股數模式必須提供大於 0 的 price（成交單價）');
        }
        if (!Number.isFinite(rawShares) || rawShares <= 0) {
          throw new ApiError(400, 'INVALID_SHARES', '股數模式必須提供大於 0 的 shares（成交股數，支援小數）');
        }
        price = rawPrice;
        shares = roundShares(rawShares);
        turnover = round2(price * shares);
      }

      const totalAmount = action === 'buy'
        ? round2(turnover + fee)
        : Math.max(0, round2(turnover - fee - tax));

      const rawRate = body.exchangeRate !== undefined && body.exchangeRate !== null && body.exchangeRate !== ''
        ? Number(body.exchangeRate)
        : 0;
      if (currency === 'USD' && body.exchangeRate !== undefined && body.exchangeRate !== null && body.exchangeRate !== '' && (!Number.isFinite(rawRate) || rawRate <= 0)) {
        throw new ApiError(400, 'INVALID_EXCHANGE_RATE', 'exchangeRate 必須為大於 0 的數字');
      }
      const exchangeRate = currency === 'USD' && rawRate > 0 ? rawRate : null;

      const twdTurnover = currency === 'USD'
        ? (exchangeRate ? round2(turnover * exchangeRate) : null)
        : turnover;
      const twdTotalAmount = currency === 'USD'
        ? (exchangeRate ? round2(totalAmount * exchangeRate) : null)
        : totalAmount;

      const settings = await loadUserSettings(db, uid);
      const { accountId, accountName } = resolveInvestmentAccount(
        {
          account: body.account,
          accountId: body.accountId,
          accountName: body.accountName,
        },
        settings
      );

      const payload = {
        action,
        assetType,
        symbol,
        accountId,
        accountName,
        isDCA: action === 'buy' ? Boolean(body.isDCA) : false,
        inputMode,
        currency,
        exchangeRate,
        date,
        price,
        shares,
        fee,
        tax,
        turnover,
        totalAmount,
        twdTurnover,
        twdTotalAmount,
        notes,
      };

      // Check suspected duplicate investments
      const existingInvSnap = await db.collection('investments').where('uid', '==', uid).get();
      const sameDateInvs = existingInvSnap.docs
        .map(d => ({ id: d.id, ...d.data() }))
        .filter(inv => inv.date === date);

      const dupMatch = findDuplicateInvestment(payload, sameDateInvs);
      const duplicateWarning = dupMatch
        ? {
            reason: dupMatch.reason,
            message: '偵測到同日疑似重複投資紀錄',
            existing: {
              id: dupMatch.duplicate.id,
              date: dupMatch.duplicate.date,
              action: dupMatch.duplicate.action,
              symbol: dupMatch.duplicate.symbol,
              currency: dupMatch.duplicate.currency || 'TWD',
              totalAmount: round2(dupMatch.duplicate.totalAmount),
              accountName: dupMatch.duplicate.accountName || '預設主帳戶',
              notes: dupMatch.duplicate.notes || '',
            },
          }
        : null;

      if (duplicateWarning && !force) {
        return sendJson(res, 409, {
          ok: false,
          created: false,
          idempotentReplay: false,
          duplicateWarning,
          hint: '未寫入重複投資紀錄。如確認要強制建立，請帶入 "force": true 並使用新的 Idempotency-Key 重送。',
        });
      }

      const now = Date.now();
      const docToSave = {
        ...payload,
        uid,
        createdAt: now,
        source: 'api',
      };

      const buildSuccessBody = (docId) => ({
        ok: true,
        created: true,
        idempotentReplay: false,
        investment: {
          id: docId,
          ...payload,
          createdAt: now,
        },
        ...(duplicateWarning ? { duplicateWarning } : {}),
      });

      if (idemDocId) {
        const idemRef = db.collection('api_idempotency').doc(idemDocId);
        const result = await db.runTransaction(async (tx) => {
          const idemSnap = await tx.get(idemRef);
          if (idemSnap.exists && idemSnap.data()?.responseBody) {
            return { replay: true, body: idemSnap.data().responseBody };
          }
          const newRef = db.collection('investments').doc();
          const responseBody = buildSuccessBody(newRef.id);
          tx.set(newRef, docToSave);
          tx.set(idemRef, {
            uid,
            scope: 'investments:create',
            status: 'completed',
            resourceId: newRef.id,
            responseBody,
            createdAt: now,
          });
          return { replay: false, body: responseBody };
        });

        if (result.replay) {
          return sendJson(res, 200, {
            ...result.body,
            created: false,
            idempotentReplay: true,
          });
        }
        return sendJson(res, 201, result.body);
      }

      const newRef = db.collection('investments').doc();
      await newRef.set(docToSave);
      return sendJson(res, 201, buildSuccessBody(newRef.id));
    }

    throw new ApiError(405, 'METHOD_NOT_ALLOWED', '僅支援 GET、POST');
  } catch (err) {
    return sendError(res, err);
  }
}
