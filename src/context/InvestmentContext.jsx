import { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { auth, db } from '../firebase/config';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc } from 'firebase/firestore';

const InvestmentContext = createContext();
export const useInvestment = () => useContext(InvestmentContext);

const DEFAULT_ACCOUNTS = [
  { id: 'default', name: '預設主帳戶', broker: '證券戶', color: '#2563eb', isDefault: true }
];

const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const roundShares = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 1000000) / 1000000;
const roundPrice = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 10000) / 10000;

export const InvestmentProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const [investments, setInvestments] = useState(() => {
    try {
      const saved = localStorage.getItem('investments');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Investment sub-accounts: [{ id, name, broker, color, notes, isDefault }]
  const [investmentAccounts, setInvestmentAccounts] = useState(() => {
    try {
      const saved = localStorage.getItem('investmentAccounts');
      return saved ? JSON.parse(saved) : DEFAULT_ACCOUNTS;
    } catch {
      return DEFAULT_ACCOUNTS;
    }
  });

  // Currently selected account filter: 'all' | accountId
  const [selectedAccountId, setSelectedAccountId] = useState('all');

  // Regular fixed-amount DCA plans: [{ id, symbol, assetType, accountId, accountName, fixedAmount, dayOfMonth, active, notes }]
  const [dcaPlans, setDcaPlans] = useState(() => {
    try {
      const saved = localStorage.getItem('dcaPlans');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Local storage persistence
  useEffect(() => {
    localStorage.setItem('investments', JSON.stringify(investments));
  }, [investments]);

  useEffect(() => {
    localStorage.setItem('investmentAccounts', JSON.stringify(investmentAccounts));
  }, [investmentAccounts]);

  useEffect(() => {
    localStorage.setItem('dcaPlans', JSON.stringify(dcaPlans));
  }, [dcaPlans]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
    });
    return unsub;
  }, []);

  // Firestore listener
  useEffect(() => {
    if (!user) {
      setInvestments([]);
      setLoading(false);
      return;
    }
    setLoading(true);

    // Investments transactions listener
    const q = query(collection(db, 'investments'), where('uid', '==', user.uid));
    const unsubInv = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      // Sort by date descending, then createdAt descending
      data.sort((a, b) => {
        const dateDiff = new Date(b.date) - new Date(a.date);
        return dateDiff !== 0 ? dateDiff : (b.createdAt || 0) - (a.createdAt || 0);
      });
      setInvestments(data);
      setLoading(false);
    });

    // Sub-accounts & DCA Plans listener (stored under user_budgets document)
    const userDocRef = doc(db, 'user_budgets', user.uid);
    const unsubSettings = onSnapshot(userDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data) {
          if (Array.isArray(data.investmentAccounts) && data.investmentAccounts.length > 0) {
            setInvestmentAccounts(data.investmentAccounts);
          }
          if (Array.isArray(data.dcaPlans)) {
            setDcaPlans(data.dcaPlans);
          }
        }
      } else {
        // Initialize default account if not exists
        setDoc(userDocRef, {
          investmentAccounts: DEFAULT_ACCOUNTS,
          dcaPlans: [],
        }, { merge: true }).catch(err => console.error('Failed to init investment accounts:', err));
      }
    });

    return () => {
      unsubInv();
      unsubSettings();
    };
  }, [user]);

  // Sub-account CRUD
  const addAccount = async ({ name, broker, color, notes }) => {
    const newAccount = {
      id: 'acc_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      broker: (broker || '').trim(),
      color: color || '#2563eb',
      notes: (notes || '').trim(),
      isDefault: false,
    };
    const updated = [...investmentAccounts, newAccount];
    setInvestmentAccounts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { investmentAccounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to add investment account:', err);
      }
    }
    return newAccount;
  };

  const updateAccount = async (id, data) => {
    const updated = investmentAccounts.map(a => a.id === id ? { ...a, ...data } : a);
    setInvestmentAccounts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { investmentAccounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to update investment account:', err);
      }
    }
  };

  const deleteAccount = async (id) => {
    if (investmentAccounts.length <= 1) {
      alert('請至少保留一個投資帳戶');
      return;
    }
    const updated = investmentAccounts.filter(a => a.id !== id);
    setInvestmentAccounts(updated);
    if (selectedAccountId === id) {
      setSelectedAccountId('all');
    }

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { investmentAccounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to delete investment account:', err);
      }
    }
  };

  // DCA Plans CRUD
  const addDcaPlan = async (plan) => {
    const newPlan = {
      id: 'dca_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      symbol: plan.symbol.trim(),
      assetType: plan.assetType || 'stock',
      accountId: plan.accountId || investmentAccounts[0]?.id || 'default',
      accountName: plan.accountName || investmentAccounts[0]?.name || '預設主帳戶',
      fixedAmount: Math.floor(Number(plan.fixedAmount) || 0),
      dayOfMonth: Number(plan.dayOfMonth) || 1,
      active: plan.active !== false,
      notes: (plan.notes || '').trim(),
      createdAt: Date.now(),
    };
    const updated = [...dcaPlans, newPlan];
    setDcaPlans(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { dcaPlans: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to add DCA plan:', err);
      }
    }
    return newPlan;
  };

  const updateDcaPlan = async (id, data) => {
    const updated = dcaPlans.map(p => p.id === id ? { ...p, ...data } : p);
    setDcaPlans(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { dcaPlans: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to update DCA plan:', err);
      }
    }
  };

  const deleteDcaPlan = async (id) => {
    const updated = dcaPlans.filter(p => p.id !== id);
    setDcaPlans(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { dcaPlans: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to delete DCA plan:', err);
      }
    }
  };

  const sanitizeInvestmentPayload = (item) => {
    const accountId = item.accountId || investmentAccounts[0]?.id || 'default';
    const accountObj = investmentAccounts.find(a => a.id === accountId);
    const accountName = item.accountName || accountObj?.name || '預設主帳戶';

    const inputMode = item.inputMode === 'amount' ? 'amount' : 'shares';
    const currency = item.currency || 'TWD';
    const parsedRate = Number(item.exchangeRate);
    const exchangeRate = currency === 'USD' && parsedRate > 0 ? parsedRate : null;

    const shares = roundShares(item.shares);
    const fee = round2(item.fee);
    const tax = round2(item.tax);

    let turnover;
    let price;
    if (inputMode === 'amount') {
      turnover = round2(item.turnover ?? item.investedAmount ?? 0);
      price = shares > 0 ? roundPrice(turnover / shares) : 0;
    } else {
      price = Number(item.price) || 0;
      turnover = item.turnover !== undefined && item.turnover !== null && item.turnover !== ''
        ? round2(item.turnover)
        : round2(price * shares);
    }

    const totalAmount = item.totalAmount !== undefined && item.totalAmount !== null && item.totalAmount !== ''
      ? round2(item.totalAmount)
      : (item.action === 'buy' ? round2(turnover + fee) : Math.max(0, round2(turnover - fee - tax)));

    const twdTurnover = currency === 'USD'
      ? (exchangeRate ? round2(turnover * exchangeRate) : null)
      : turnover;
    const twdTotalAmount = currency === 'USD'
      ? (exchangeRate ? round2(totalAmount * exchangeRate) : null)
      : totalAmount;

    return {
      ...item,
      accountId,
      accountName,
      isDCA: Boolean(item.isDCA),
      inputMode,
      currency,
      exchangeRate,
      price,
      shares,
      fee,
      tax,
      turnover,
      totalAmount,
      twdTurnover,
      twdTotalAmount,
    };
  };

  // Add transaction
  const addInvestment = async (item) => {
    if (!user) return;
    const sanitized = sanitizeInvestmentPayload(item);

    await addDoc(collection(db, 'investments'), {
      ...sanitized,
      uid: user.uid,
      createdAt: Date.now(),
    });
  };

  // Update transaction
  const updateInvestment = async (id, data) => {
    const sanitized = sanitizeInvestmentPayload(data);
    await updateDoc(doc(db, 'investments', id), sanitized);
  };

  // Delete transaction
  const deleteInvestment = async (id) => {
    await deleteDoc(doc(db, 'investments', id));
  };

  // Filtered investments by currently selected account
  const activeInvestments = useMemo(() => {
    if (selectedAccountId === 'all') return investments;
    return investments.filter(t => (t.accountId || 'default') === selectedAccountId);
  }, [investments, selectedAccountId]);

  // Portfolio calculations (Holdings & Realized PnL) for active view
  const {
    holdings,
    totalCostBasis,
    totalRealizedPnL,
    totalUsdCostUnconverted,
    totalUsdRealizedPnLUnconverted,
  } = useMemo(() => {
    // Sort chronological (oldest to newest) to correctly compute weighted avg cost & realized PnL
    const chronoSorted = [...activeInvestments].sort((a, b) => {
      const d = new Date(a.date) - new Date(b.date);
      return d !== 0 ? d : (a.createdAt || 0) - (b.createdAt || 0);
    });

    const symbolMap = {};

    chronoSorted.forEach(tx => {
      const sym = (tx.symbol || '').trim();
      const currency = tx.currency || 'TWD';
      const key = `${sym}__${currency}`;

      if (!symbolMap[key]) {
        symbolMap[key] = {
          key,
          symbol: sym,
          currency,
          assetType: tx.assetType || 'stock',
          currentShares: 0,
          totalCost: 0,
          totalCostTwd: 0,
          unconvertedUsdCost: 0,
          realizedPnL: 0,
          realizedPnLTwd: 0,
          unconvertedUsdPnL: 0,
          totalBuyShares: 0,
          totalSellShares: 0,
          buyCount: 0,
          sellCount: 0,
          dcaCount: 0,
          dcaTotalAmount: 0,
          hasAmountModeOnly: true,
        };
      }

      const item = symbolMap[key];
      const shares = roundShares(tx.shares);
      const price = Number(tx.price) || 0;
      const fee = round2(tx.fee);
      const tax = round2(tx.tax);

      const hasStoredTurnover = tx.turnover !== undefined && tx.turnover !== null && tx.turnover !== '';
      const turnover = hasStoredTurnover ? Number(tx.turnover) : round2(price * shares);
      const hasStoredTotal = tx.totalAmount !== undefined && tx.totalAmount !== null && tx.totalAmount !== '';

      const rate = Number(tx.exchangeRate) || 0;
      const resolveTwd = (rawAmt, storedTwd) => {
        if (currency === 'TWD') return { twd: rawAmt, hasRate: true };
        if (storedTwd !== undefined && storedTwd !== null && storedTwd !== '') {
          return { twd: Number(storedTwd), hasRate: true };
        }
        if (rate > 0) return { twd: round2(rawAmt * rate), hasRate: true };
        return { twd: 0, hasRate: false };
      };

      if (shares > 0) {
        item.hasAmountModeOnly = false;
      }

      if (tx.action === 'buy') {
        const buyAmount = hasStoredTotal ? Number(tx.totalAmount) : round2(turnover + fee);
        const { twd, hasRate } = resolveTwd(buyAmount, tx.twdTotalAmount);

        if (tx.isDCA) {
          item.dcaCount++;
          item.dcaTotalAmount = round2(item.dcaTotalAmount + buyAmount);
        }

        item.totalCost = round2(item.totalCost + buyAmount);
        if (hasRate) {
          item.totalCostTwd = round2(item.totalCostTwd + twd);
        } else {
          item.unconvertedUsdCost = round2(item.unconvertedUsdCost + buyAmount);
        }
        item.currentShares = roundShares(item.currentShares + shares);
        item.totalBuyShares = roundShares(item.totalBuyShares + shares);
        item.buyCount++;
      } else if (tx.action === 'sell') {
        const netSellProceeds = hasStoredTotal ? Number(tx.totalAmount) : Math.max(0, round2(turnover - fee - tax));
        const { twd, hasRate } = resolveTwd(netSellProceeds, tx.twdTotalAmount);

        let costOfSold = 0;
        let ratio = 0;

        if (item.currentShares > 0 && shares > 0) {
          const avgCost = item.totalCost / item.currentShares;
          const sharesToSell = Math.min(shares, item.currentShares);
          ratio = sharesToSell / item.currentShares;
          costOfSold = round2(avgCost * sharesToSell);
          item.currentShares = Math.max(0, roundShares(item.currentShares - shares));
        } else if (item.totalCost > 0) {
          costOfSold = Math.min(item.totalCost, turnover);
          ratio = item.totalCost > 0 ? costOfSold / item.totalCost : 0;
        }

        const pnl = round2(netSellProceeds - costOfSold);
        item.realizedPnL = round2(item.realizedPnL + pnl);
        item.totalCost = Math.max(0, round2(item.totalCost - costOfSold));

        const costOfSoldTwd = round2(item.totalCostTwd * ratio);
        const costOfSoldUnconverted = round2(item.unconvertedUsdCost * ratio);
        item.totalCostTwd = Math.max(0, round2(item.totalCostTwd - costOfSoldTwd));
        item.unconvertedUsdCost = Math.max(0, round2(item.unconvertedUsdCost - costOfSoldUnconverted));

        if (currency === 'TWD') {
          item.realizedPnLTwd = round2(item.realizedPnLTwd + pnl);
        } else if (hasRate && costOfSoldUnconverted === 0) {
          item.realizedPnLTwd = round2(item.realizedPnLTwd + round2(twd - costOfSoldTwd));
        } else {
          item.unconvertedUsdPnL = round2(item.unconvertedUsdPnL + pnl);
        }

        item.totalSellShares = roundShares(item.totalSellShares + shares);
        item.sellCount++;
      }
    });

    let overallCostTwd = 0;
    let overallUsdCostUnconverted = 0;
    let overallPnLTwd = 0;
    let overallUsdPnLUnconverted = 0;

    const list = Object.values(symbolMap).map(h => {
      const avgPrice = h.currentShares > 0 ? h.totalCost / h.currentShares : 0;
      const roundedTotalCost = round2(h.totalCost);
      const roundedTotalCostTwd = round2(h.totalCostTwd);
      const roundedUnconvertedUsdCost = round2(h.unconvertedUsdCost);
      const roundedPnL = round2(h.realizedPnL);
      const roundedPnLTwd = round2(h.realizedPnLTwd);
      const roundedUnconvertedUsdPnL = round2(h.unconvertedUsdPnL);

      overallCostTwd = round2(overallCostTwd + roundedTotalCostTwd);
      overallUsdCostUnconverted = round2(overallUsdCostUnconverted + roundedUnconvertedUsdCost);
      overallPnLTwd = round2(overallPnLTwd + roundedPnLTwd);
      overallUsdPnLUnconverted = round2(overallUsdPnLUnconverted + roundedUnconvertedUsdPnL);

      return {
        ...h,
        totalCost: roundedTotalCost,
        totalCostTwd: roundedTotalCostTwd,
        unconvertedUsdCost: roundedUnconvertedUsdCost,
        realizedPnL: roundedPnL,
        realizedPnLTwd: roundedPnLTwd,
        unconvertedUsdPnL: roundedUnconvertedUsdPnL,
        avgPrice,
      };
    });

    return {
      holdings: list,
      totalCostBasis: round2(overallCostTwd),
      totalRealizedPnL: round2(overallPnLTwd),
      totalUsdCostUnconverted: round2(overallUsdCostUnconverted),
      totalUsdRealizedPnLUnconverted: round2(overallUsdPnLUnconverted),
    };
  }, [activeInvestments]);

  // Overall account statistics map: { [accId]: { totalCost, usdCostUnconverted, holdingsCount, txCount } }
  const accountStatsMap = useMemo(() => {
    const stats = {};
    investmentAccounts.forEach(acc => {
      const accTxs = investments.filter(t => (t.accountId || 'default') === acc.id);
      
      // Calculate active holdings
      const symMap = {};
      const sorted = [...accTxs].sort((a, b) => {
        const d = new Date(a.date) - new Date(b.date);
        return d !== 0 ? d : (a.createdAt || 0) - (b.createdAt || 0);
      });
      sorted.forEach(t => {
        const sym = (t.symbol || '').trim();
        const cur = t.currency || 'TWD';
        const key = `${sym}__${cur}`;
        if (!symMap[key]) symMap[key] = { shares: 0, cost: 0, costTwd: 0, usdUnconverted: 0, currency: cur };

        const sh = roundShares(t.shares);
        const fee = round2(t.fee);
        const hasStoredTo = t.turnover !== undefined && t.turnover !== null && t.turnover !== '';
        const to = hasStoredTo ? Number(t.turnover) : round2((Number(t.price) || 0) * sh);
        const hasStoredTotal = t.totalAmount !== undefined && t.totalAmount !== null && t.totalAmount !== '';
        const rate = Number(t.exchangeRate) || 0;

        if (t.action === 'buy') {
          const buyAmt = hasStoredTotal ? Number(t.totalAmount) : round2(to + fee);
          symMap[key].shares = roundShares(symMap[key].shares + sh);
          symMap[key].cost = round2(symMap[key].cost + buyAmt);
          if (cur === 'TWD') {
            symMap[key].costTwd = round2(symMap[key].costTwd + buyAmt);
          } else if (t.twdTotalAmount !== undefined && t.twdTotalAmount !== null) {
            symMap[key].costTwd = round2(symMap[key].costTwd + Number(t.twdTotalAmount));
          } else if (rate > 0) {
            symMap[key].costTwd = round2(symMap[key].costTwd + round2(buyAmt * rate));
          } else {
            symMap[key].usdUnconverted = round2(symMap[key].usdUnconverted + buyAmt);
          }
        } else if (t.action === 'sell') {
          let ratio = 0;
          if (symMap[key].shares > 0 && sh > 0) {
            const soldSh = Math.min(sh, symMap[key].shares);
            ratio = soldSh / symMap[key].shares;
            symMap[key].shares = Math.max(0, roundShares(symMap[key].shares - sh));
          } else if (symMap[key].cost > 0) {
            ratio = Math.min(1, to / symMap[key].cost);
          }
          symMap[key].cost = Math.max(0, round2(symMap[key].cost * (1 - ratio)));
          symMap[key].costTwd = Math.max(0, round2(symMap[key].costTwd * (1 - ratio)));
          symMap[key].usdUnconverted = Math.max(0, round2(symMap[key].usdUnconverted * (1 - ratio)));
        }
      });

      const activeItems = Object.values(symMap).filter(s => s.shares > 0 || s.cost > 0);
      const accCostTwd = activeItems.reduce((sum, s) => round2(sum + s.costTwd), 0);
      const accUsdUnconverted = activeItems.reduce((sum, s) => round2(sum + s.usdUnconverted), 0);

      stats[acc.id] = {
        totalCost: round2(accCostTwd),
        usdCostUnconverted: round2(accUsdUnconverted),
        holdingsCount: activeItems.length,
        txCount: accTxs.length,
      };
    });
    return stats;
  }, [investmentAccounts, investments]);

  const value = {
    investments,
    activeInvestments,
    loading,
    addInvestment,
    updateInvestment,
    deleteInvestment,
    holdings,
    totalCostBasis,
    totalRealizedPnL,
    totalUsdCostUnconverted,
    totalUsdRealizedPnLUnconverted,
    // Sub-accounts
    investmentAccounts,
    selectedAccountId,
    setSelectedAccountId,
    addAccount,
    updateAccount,
    deleteAccount,
    accountStatsMap,
    // Regular fixed-amount DCA
    dcaPlans,
    addDcaPlan,
    updateDcaPlan,
    deleteDcaPlan,
  };

  return <InvestmentContext.Provider value={value}>{children}</InvestmentContext.Provider>;
};
