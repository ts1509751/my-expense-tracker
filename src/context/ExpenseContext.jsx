import { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { auth, db } from '../firebase/config';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { collection, query, where, onSnapshot, addDoc, updateDoc, deleteDoc, doc, setDoc, writeBatch, getDocs } from 'firebase/firestore';
import { DEFAULT_CATEGORIES, formatSubCategoryKey, SUBCATEGORY_SEPARATOR } from '../utils/categories';
import {
  evaluateDueRecurringItems,
  buildRecurringTransactionPayload,
  normalizeFrequency,
} from '../utils/recurringEngine';

const ExpenseContext = createContext();
export const useExpense = () => useContext(ExpenseContext);

export const ExpenseProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [dataLoading, setDataLoading] = useState(true);

  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'dark');
  const [transactions, setTransactions] = useState([]);
  
  // Categories (synced with Firestore)
  const [categories, setCategories] = useState(() => {
    try {
      const saved = localStorage.getItem('categories');
      return saved ? JSON.parse(saved) : DEFAULT_CATEGORIES;
    } catch {
      return DEFAULT_CATEGORIES;
    }
  });

  // Custom Category Icons map: { '咖啡': '☕', ... }
  const [categoryIcons, setCategoryIcons] = useState(() => {
    try {
      const saved = localStorage.getItem('categoryIcons');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Subcategories map: { '生活': ['生活用品', '電信費'], ... }
  const [subCategories, setSubCategories] = useState(() => {
    try {
      const saved = localStorage.getItem('subCategories');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Disabled categories list: ['娛樂', '生活 > 電信費', ...] (hidden from new entry, preserved on old records)
  const [disabledCategories, setDisabledCategories] = useState(() => {
    try {
      const saved = localStorage.getItem('disabledCategories');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Category types map: { '薪水': 'income', '餐飲': 'expense', ... } (optional, falls back to smart pattern)
  const [categoryTypes, setCategoryTypes] = useState(() => {
    try {
      const saved = localStorage.getItem('categoryTypes');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Credit Cards: [{ id, name, bank, limit, color }]
  const [creditCards, setCreditCards] = useState(() => {
    try {
      const saved = localStorage.getItem('creditCards');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Custom Accounts (Bank & E-Wallet): [{ id, name, type: 'bank' | 'ewallet', institution, color }]
  const [accounts, setAccounts] = useState(() => {
    try {
      const saved = localStorage.getItem('accounts');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Recurring Expenses: [{ id, name, amount, type, category, paymentMethod, cardId, dayOfMonth, active, lastRecordedMonth }]
  const [recurringExpenses, setRecurringExpenses] = useState(() => {
    try {
      const saved = localStorage.getItem('recurringExpenses');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Monthly budgets map: { '2026-09': 20000, ... }
  const [budgets, setBudgets] = useState(() => {
    try {
      const saved = localStorage.getItem('budgets');
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });

  // Privacy / Hide Amounts Mode
  const [hideAmounts, setHideAmounts] = useState(() => {
    try {
      return localStorage.getItem('hideAmounts') === 'true';
    } catch {
      return false;
    }
  });

  const toggleHideAmounts = () => {
    setHideAmounts(prev => {
      const next = !prev;
      try {
        localStorage.setItem('hideAmounts', String(next));
      } catch (e) {
        console.error('Failed to save hideAmounts to localStorage', e);
      }
      return next;
    });
  };

  // Derived month navigation state
  const today = new Date();
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-indexed

  // Theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  // Local storage caching
  useEffect(() => {
    localStorage.setItem('categories', JSON.stringify(categories));
  }, [categories]);

  useEffect(() => {
    localStorage.setItem('categoryIcons', JSON.stringify(categoryIcons));
  }, [categoryIcons]);

  useEffect(() => {
    localStorage.setItem('subCategories', JSON.stringify(subCategories));
  }, [subCategories]);

  useEffect(() => {
    localStorage.setItem('disabledCategories', JSON.stringify(disabledCategories));
  }, [disabledCategories]);

  useEffect(() => {
    localStorage.setItem('categoryTypes', JSON.stringify(categoryTypes));
  }, [categoryTypes]);

  useEffect(() => {
    localStorage.setItem('creditCards', JSON.stringify(creditCards));
  }, [creditCards]);

  useEffect(() => {
    localStorage.setItem('accounts', JSON.stringify(accounts));
  }, [accounts]);

  useEffect(() => {
    localStorage.setItem('recurringExpenses', JSON.stringify(recurringExpenses));
  }, [recurringExpenses]);

  useEffect(() => {
    localStorage.setItem('budgets', JSON.stringify(budgets));
  }, [budgets]);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return unsub;
  }, []);

  // Firestore transactions & user settings (budgets, categories, cards, recurring) listener
  useEffect(() => {
    if (!user) {
      setTransactions([]);
      setDataLoading(false);
      return;
    }
    setDataLoading(true);

    // Transactions listener
    const q = query(collection(db, 'transactions'), where('uid', '==', user.uid));
    const unsubTx = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      data.sort((a, b) => {
        const dateDiff = new Date(b.date) - new Date(a.date);
        return dateDiff !== 0 ? dateDiff : (b.createdAt || 0) - (a.createdAt || 0);
      });
      setTransactions(data);
      setDataLoading(false);
    });

    // User settings (budgets, categories, icons, cards, recurring) listener
    const budgetDocRef = doc(db, 'user_budgets', user.uid);
    const unsubBudget = onSnapshot(budgetDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data) {
          if (Array.isArray(data.categories) && data.categories.length > 0) {
            setCategories(data.categories);
          }
          if (data.categoryIcons) {
            setCategoryIcons(data.categoryIcons);
          }
          if (data.subCategories && typeof data.subCategories === 'object') {
            setSubCategories(data.subCategories);
          }
          if (Array.isArray(data.disabledCategories)) {
            setDisabledCategories(data.disabledCategories);
          }
          if (data.categoryTypes && typeof data.categoryTypes === 'object') {
            setCategoryTypes(data.categoryTypes);
          }
          if (data.budgets) {
            setBudgets(prev => ({ ...prev, ...data.budgets }));
          }
          if (Array.isArray(data.creditCards)) {
            setCreditCards(data.creditCards);
          }
          if (Array.isArray(data.accounts)) {
            setAccounts(data.accounts);
          }
          if (Array.isArray(data.recurringExpenses)) {
            setRecurringExpenses(data.recurringExpenses);
          }
        }
      } else {
        // Initialize Firestore with current default categories if not existing
        setDoc(budgetDocRef, {
          categories: categories.length ? categories : DEFAULT_CATEGORIES,
          categoryIcons: categoryIcons,
          subCategories: {},
          disabledCategories: [],
          creditCards: [],
          accounts: [],
          recurringExpenses: [],
        }, { merge: true }).catch(err => console.error('Failed to init user settings:', err));
      }
    });

    return () => {
      unsubTx();
      unsubBudget();
    };
  }, [user]);

  const toggleTheme = () => setTheme(p => p === 'dark' ? 'light' : 'dark');
  const logout = () => signOut(auth);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewMonth(11); setViewYear(y => y - 1); }
    else setViewMonth(m => m - 1);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewMonth(0); setViewYear(y => y + 1); }
    else setViewMonth(m => m + 1);
  };

  const prevYear = () => setViewYear(y => y - 1);
  const nextYear = () => setViewYear(y => y + 1);

  const monthStr = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  // Monthly filtered transactions
  const filteredTransactions = useMemo(
    () => transactions.filter(t => t.date.startsWith(monthStr)),
    [transactions, monthStr]
  );

  const income  = useMemo(() => filteredTransactions.filter(t => t.type === 'income' ).reduce((s, t) => s + Number(t.amount), 0), [filteredTransactions]);
  const expense = useMemo(() => filteredTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0), [filteredTransactions]);
  const balance = income - expense;

  // Yearly filtered transactions for viewYear
  const yearStr = String(viewYear);
  const yearlyTransactions = useMemo(
    () => transactions.filter(t => t.date.startsWith(yearStr)),
    [transactions, yearStr]
  );
  const yearlyIncome  = useMemo(() => yearlyTransactions.filter(t => t.type === 'income' ).reduce((s, t) => s + Number(t.amount), 0), [yearlyTransactions]);
  const yearlyExpense = useMemo(() => yearlyTransactions.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0), [yearlyTransactions]);
  const yearlyBalance = yearlyIncome - yearlyExpense;

  // Monthly breakdown for selected year (all 12 months)
  const yearlyMonthlyBreakdown = useMemo(() => {
    const list = [];
    for (let m = 0; m < 12; m++) {
      const mPrefix = `${viewYear}-${String(m + 1).padStart(2, '0')}`;
      const mTx = transactions.filter(t => t.date.startsWith(mPrefix));
      const mIncome = mTx.filter(t => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const mExpense = mTx.filter(t => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      const mBalance = mIncome - mExpense;
      list.push({
        monthIndex: m,
        monthName: `${m + 1}月`,
        monthStr: mPrefix,
        income: mIncome,
        expense: mExpense,
        balance: mBalance,
        count: mTx.length,
      });
    }
    return list;
  }, [transactions, viewYear]);

  // All years summary
  const allYearsSummary = useMemo(() => {
    const yearMap = {};
    transactions.forEach(t => {
      const y = t.date.substring(0, 4);
      if (!yearMap[y]) yearMap[y] = { year: y, income: 0, expense: 0, count: 0 };
      if (t.type === 'income') yearMap[y].income += Number(t.amount);
      if (t.type === 'expense') yearMap[y].expense += Number(t.amount);
      yearMap[y].count++;
    });
    return Object.values(yearMap)
      .map(y => ({ ...y, balance: y.income - y.expense }))
      .sort((a, b) => Number(b.year) - Number(a.year));
  }, [transactions]);

  // Budget calculations for current month
  const currentBudget = Number(budgets[monthStr] || 0);
  const budgetRemaining = currentBudget > 0 ? currentBudget - expense : 0;
  const budgetUsedPercent = currentBudget > 0 ? Math.round((expense / currentBudget) * 100) : 0;

  const setBudget = async (targetMonthStr, amount) => {
    const numAmount = Number(amount) || 0;
    const updated = { ...budgets, [targetMonthStr]: numAmount };
    setBudgets(updated);

    if (user) {
      try {
        const budgetDocRef = doc(db, 'user_budgets', user.uid);
        await setDoc(budgetDocRef, { budgets: { [targetMonthStr]: numAmount } }, { merge: true });
      } catch (err) {
        console.error('Failed to sync budget to Firebase:', err);
      }
    }
  };

  const [successAnim, setSuccessAnim] = useState(null);

  const addTransaction = async (tx) => {
    if (!user) return;
    const paymentMethod = tx.paymentMethod || 'cash';
    const docRef = await addDoc(collection(db, 'transactions'), {
      ...tx,
      paymentMethod,
      uid: user.uid,
      createdAt: Date.now(),
    });
    setSuccessAnim({
      id: docRef?.id,
      category: tx.category,
      type: tx.type,
      amount: tx.amount,
      key: Date.now(),
    });
    setTimeout(() => {
      setSuccessAnim(null);
    }, 2400);
    return docRef;
  };

  const updateTransaction = async (id, data) => {
    await updateDoc(doc(db, 'transactions', id), data);
  };

  const deleteTransaction = async (id) => {
    await deleteDoc(doc(db, 'transactions', id));
  };

  // Active (non-disabled) top-level categories for new transaction forms
  const activeCategories = useMemo(
    () => categories.filter(c => !disabledCategories.includes(c)),
    [categories, disabledCategories]
  );

  const commitBatchUpdates = async (docUpdates) => {
    const BATCH_SIZE = 400;
    for (let i = 0; i < docUpdates.length; i += BATCH_SIZE) {
      const slice = docUpdates.slice(i, i + BATCH_SIZE);
      const batch = writeBatch(db);
      slice.forEach(({ ref, data }) => batch.update(ref, data));
      await batch.commit();
    }
  };

  const addCategory = async (cat, icon = '📌', catType = null) => {
    if (!cat) return;
    const trimmed = cat.trim();
    if (!trimmed) return;
    const updatedCats = categories.includes(trimmed) ? categories : [...categories, trimmed];
    const updatedIcons = { ...categoryIcons, [trimmed]: icon || '📌' };
    // Re-enable if it was previously disabled
    const updatedDisabled = disabledCategories.filter(k => k !== trimmed);
    const updatedTypes = catType === 'income' || catType === 'expense'
      ? { ...categoryTypes, [trimmed]: catType }
      : categoryTypes;

    setCategories(updatedCats);
    setCategoryIcons(updatedIcons);
    setDisabledCategories(updatedDisabled);
    if (catType) setCategoryTypes(updatedTypes);

    if (user) {
      try {
        const budgetDocRef = doc(db, 'user_budgets', user.uid);
        await setDoc(budgetDocRef, {
          categories: updatedCats,
          categoryIcons: updatedIcons,
          disabledCategories: updatedDisabled,
          ...(catType ? { categoryTypes: updatedTypes } : {}),
        }, { merge: true });
      } catch (err) {
        console.error('Failed to sync category to Firebase:', err);
      }
    }
  };

  const updateCategory = async (oldName, newName, newIcon, newType = null) => {
    const trimmedOld = oldName.trim();
    const trimmedNew = newName.trim();
    if (!trimmedNew) return;

    let updatedCats = categories.map(c => c === trimmedOld ? trimmedNew : c);
    updatedCats = Array.from(new Set(updatedCats));

    const updatedIcons = { ...categoryIcons };
    const updatedSubs = { ...subCategories };
    const updatedTypes = { ...categoryTypes };
    let updatedDisabled = [...disabledCategories];

    if (trimmedOld !== trimmedNew) {
      delete updatedIcons[trimmedOld];
      if (updatedTypes[trimmedOld]) {
        updatedTypes[trimmedNew] = newType || updatedTypes[trimmedOld];
        delete updatedTypes[trimmedOld];
      }
      // Migrate subcategories and their icon/disabled keys
      if (Array.isArray(updatedSubs[trimmedOld])) {
        const oldSubList = updatedSubs[trimmedOld];
        const mergedTarget = Array.from(new Set([...(updatedSubs[trimmedNew] || []), ...oldSubList]));
        updatedSubs[trimmedNew] = mergedTarget;
        delete updatedSubs[trimmedOld];

        oldSubList.forEach(sub => {
          const oldKey = formatSubCategoryKey(trimmedOld, sub);
          const newKey = formatSubCategoryKey(trimmedNew, sub);
          if (updatedIcons[oldKey]) {
            updatedIcons[newKey] = updatedIcons[oldKey];
            delete updatedIcons[oldKey];
          }
        });
      }
      updatedDisabled = updatedDisabled.map(k => {
        if (k === trimmedOld) return trimmedNew;
        if (k.startsWith(`${trimmedOld}${SUBCATEGORY_SEPARATOR}`)) {
          return `${trimmedNew}${k.slice(trimmedOld.length)}`;
        }
        return k;
      });
    }
    updatedIcons[trimmedNew] = newIcon || '📌';
    if (newType === 'income' || newType === 'expense') {
      updatedTypes[trimmedNew] = newType;
    }

    setCategories(updatedCats);
    setCategoryIcons(updatedIcons);
    setSubCategories(updatedSubs);
    setDisabledCategories(updatedDisabled);
    setCategoryTypes(updatedTypes);

    if (user) {
      try {
        const budgetDocRef = doc(db, 'user_budgets', user.uid);
        await setDoc(budgetDocRef, {
          categories: updatedCats,
          categoryIcons: updatedIcons,
          subCategories: updatedSubs,
          disabledCategories: updatedDisabled,
          categoryTypes: updatedTypes,
        }, { merge: true });

        // If category was renamed, update all associated transactions (direct + subcategories)
        if (trimmedOld !== trimmedNew) {
          const qAll = query(
            collection(db, 'transactions'),
            where('uid', '==', user.uid)
          );
          const snap = await getDocs(qAll);
          const updates = [];
          snap.docs.forEach(d => {
            const txCat = d.data().category || '';
            if (txCat === trimmedOld) {
              updates.push({ ref: d.ref, data: { category: trimmedNew } });
            } else if (txCat.startsWith(`${trimmedOld}${SUBCATEGORY_SEPARATOR}`)) {
              const subPart = txCat.slice(trimmedOld.length + SUBCATEGORY_SEPARATOR.length);
              updates.push({
                ref: d.ref,
                data: {
                  category: formatSubCategoryKey(trimmedNew, subPart),
                  parentCategory: trimmedNew,
                },
              });
            }
          });
          if (updates.length > 0) {
            await commitBatchUpdates(updates);
          }
        }
      } catch (err) {
        console.error('Failed to update category in Firebase:', err);
      }
    }
  };

  const addSubCategory = async (parentCat, subName, icon = null) => {
    const p = (parentCat || '').trim();
    const s = (subName || '').trim();
    if (!p || !s) return null;

    const existing = Array.isArray(subCategories[p]) ? subCategories[p] : [];
    const updatedList = existing.includes(s) ? existing : [...existing, s];
    const updatedSubs = { ...subCategories, [p]: updatedList };

    const fullKey = formatSubCategoryKey(p, s);
    const updatedIcons = { ...categoryIcons };
    if (icon) updatedIcons[fullKey] = icon;
    const updatedDisabled = disabledCategories.filter(k => k !== fullKey);

    setSubCategories(updatedSubs);
    setCategoryIcons(updatedIcons);
    setDisabledCategories(updatedDisabled);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), {
          subCategories: updatedSubs,
          categoryIcons: updatedIcons,
          disabledCategories: updatedDisabled,
        }, { merge: true });
      } catch (err) {
        console.error('Failed to add subcategory:', err);
      }
    }
    return fullKey;
  };

  const updateSubCategory = async (parentCat, oldSubName, newSubName, newIcon = null) => {
    const p = (parentCat || '').trim();
    const oldS = (oldSubName || '').trim();
    const newS = (newSubName || '').trim();
    if (!p || !oldS || !newS) return;

    const existing = Array.isArray(subCategories[p]) ? subCategories[p] : [];
    const updatedList = Array.from(new Set(existing.map(item => item === oldS ? newS : item)));
    const updatedSubs = { ...subCategories, [p]: updatedList };

    const oldKey = formatSubCategoryKey(p, oldS);
    const newKey = formatSubCategoryKey(p, newS);

    const updatedIcons = { ...categoryIcons };
    if (oldKey !== newKey && updatedIcons[oldKey]) {
      updatedIcons[newKey] = newIcon || updatedIcons[oldKey];
      delete updatedIcons[oldKey];
    } else if (newIcon) {
      updatedIcons[newKey] = newIcon;
    }

    const updatedDisabled = oldKey !== newKey
      ? disabledCategories.map(k => k === oldKey ? newKey : k)
      : disabledCategories;

    setSubCategories(updatedSubs);
    setCategoryIcons(updatedIcons);
    setDisabledCategories(updatedDisabled);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), {
          subCategories: updatedSubs,
          categoryIcons: updatedIcons,
          disabledCategories: updatedDisabled,
        }, { merge: true });

        if (oldKey !== newKey) {
          const q = query(
            collection(db, 'transactions'),
            where('uid', '==', user.uid),
            where('category', '==', oldKey)
          );
          const snap = await getDocs(q);
          if (!snap.empty) {
            await commitBatchUpdates(
              snap.docs.map(d => ({
                ref: d.ref,
                data: { category: newKey, parentCategory: p, subCategory: newS },
              }))
            );
          }
        }
      } catch (err) {
        console.error('Failed to update subcategory:', err);
      }
    }
  };

  // Disable / Re-enable category or subcategory (NEVER deletes so old records stay intact)
  const toggleDisableCategory = async (catKey) => {
    if (!catKey) return;
    const isCurrentlyDisabled = disabledCategories.includes(catKey);
    const updatedDisabled = isCurrentlyDisabled
      ? disabledCategories.filter(k => k !== catKey)
      : [...disabledCategories, catKey];

    setDisabledCategories(updatedDisabled);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), {
          disabledCategories: updatedDisabled,
        }, { merge: true });
      } catch (err) {
        console.error('Failed to toggle category disable state:', err);
      }
    }
  };

  const deleteCategory = async (catName) => {
    // Keep exported for backwards compatibility, delegates to disabling instead of destructive delete
    await toggleDisableCategory(catName);
  };

  // ── Credit Card Management ──
  const addCreditCard = async ({ name, bank, limit, color }) => {
    const newCard = {
      id: 'card_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      bank: (bank || '').trim(),
      limit: Number(limit) || 0,
      color: color || '#3b82f6',
    };
    const updated = [...creditCards, newCard];
    setCreditCards(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { creditCards: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to add credit card:', err);
      }
    }
    return newCard;
  };

  const updateCreditCard = async (id, data) => {
    const updated = creditCards.map(c => c.id === id ? { ...c, ...data, limit: Number(data.limit) || c.limit } : c);
    setCreditCards(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { creditCards: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to update credit card:', err);
      }
    }
  };

  const deleteCreditCard = async (id) => {
    const updated = creditCards.filter(c => c.id !== id);
    setCreditCards(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { creditCards: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to delete credit card:', err);
      }
    }
  };

  // ── Custom Accounts Management (Bank & E-Wallet) ──
  const addAccount = async ({ name, type = 'bank', institution = '', color }) => {
    const newAcc = {
      id: `${type}_` + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: name.trim(),
      type: type === 'ewallet' ? 'ewallet' : 'bank',
      institution: (institution || '').trim(),
      color: color || (type === 'ewallet' ? '#059669' : '#0284c7'),
    };
    const updated = [...accounts, newAcc];
    setAccounts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { accounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to add account:', err);
      }
    }
    return newAcc;
  };

  const updateAccount = async (id, data) => {
    const updated = accounts.map(a => a.id === id ? { ...a, ...data } : a);
    setAccounts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { accounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to update account:', err);
      }
    }
  };

  const deleteAccount = async (id) => {
    const updated = accounts.filter(a => a.id !== id);
    setAccounts(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { accounts: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to delete account:', err);
      }
    }
  };

  // Monthly credit card usage calculation (only counts actual credit card expenses, never card-bill transfers)
  const cardUsageMap = useMemo(() => {
    const usage = {};
    creditCards.forEach(card => {
      // Sum expense transactions in current viewing month for this card
      const used = filteredTransactions
        .filter(t => t.type === 'expense' && t.paymentMethod === 'credit' && t.cardId === card.id)
        .reduce((sum, t) => sum + Number(t.amount || 0), 0);

      const limit = Number(card.limit) || 0;
      const remaining = Math.max(0, limit - used);
      const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
      const isOver = limit > 0 && used > limit;

      usage[card.id] = {
        card,
        used,
        limit,
        remaining,
        percent,
        isOver,
      };
    });
    return usage;
  }, [creditCards, filteredTransactions]);

  // ── Recurring / Fixed Expenses Management ──
  const inFlightRecurringIdsRef = useRef(new Set());

  const addRecurringExpense = async (item) => {
    const frequency = normalizeFrequency(item.frequency);
    const newRec = {
      id: 'rec_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      name: item.name.trim(),
      amount: Number(item.amount) || 0,
      type: item.type || 'expense',
      category: item.category || (activeCategories[0] || categories[0] || '生活'),
      paymentMethod: item.paymentMethod || 'cash',
      cardId: item.paymentMethod === 'credit' ? (item.cardId || null) : null,
      cardName: item.paymentMethod === 'credit' ? (item.cardName || null) : null,
      accountId: (item.paymentMethod === 'bank' || item.paymentMethod === 'ewallet') ? (item.accountId || null) : null,
      accountName: (item.paymentMethod === 'bank' || item.paymentMethod === 'ewallet') ? (item.accountName || null) : null,
      frequency,
      monthOfYear: frequency === 'yearly' ? (Number(item.monthOfYear) || 1) : null,
      startMonth: frequency === 'bimonthly' ? (Number(item.startMonth) || (new Date().getMonth() + 1)) : null,
      dayOfMonth: Number(item.dayOfMonth) || 1,
      startDate: item.startDate || null,
      endDate: item.endDate || null,
      active: item.active !== false,
      lastRecordedMonth: null,
      lastRecordedPeriod: null,
    };
    const updated = [...recurringExpenses, newRec];
    setRecurringExpenses(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { recurringExpenses: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to add recurring expense:', err);
      }
    }
    return newRec;
  };

  // Updates ONLY the recurring item definition; never retroactively alters previously generated transactions
  const updateRecurringExpense = async (id, data) => {
    const updated = recurringExpenses.map(r => r.id === id ? { ...r, ...data } : r);
    setRecurringExpenses(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { recurringExpenses: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to update recurring expense:', err);
      }
    }
  };

  const deleteRecurringExpense = async (id) => {
    const updated = recurringExpenses.filter(r => r.id !== id);
    setRecurringExpenses(updated);

    if (user) {
      try {
        await setDoc(doc(db, 'user_budgets', user.uid), { recurringExpenses: updated }, { merge: true });
      } catch (err) {
        console.error('Failed to delete recurring expense:', err);
      }
    }
  };

  // Manual immediate recording of a recurring item for testing or instant bookkeeping
  const triggerRecurringItem = async (recId) => {
    if (!user) return;
    const rec = recurringExpenses.find(r => r.id === recId);
    if (!rec) return;

    const now = new Date();
    const curYearStr = String(now.getFullYear());
    const curMonth = `${curYearStr}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const curDayStr = String(now.getDate()).padStart(2, '0');
    const txDate = `${curMonth}-${curDayStr}`;

    const payload = buildRecurringTransactionPayload(rec, txDate, user.uid);
    await addDoc(collection(db, 'transactions'), payload);

    const periodMark = rec.frequency === 'yearly' ? curYearStr : curMonth;
    const updated = recurringExpenses.map(r =>
      r.id === recId ? { ...r, lastRecordedMonth: curMonth, lastRecordedPeriod: periodMark } : r
    );
    setRecurringExpenses(updated);

    try {
      await setDoc(doc(db, 'user_budgets', user.uid), { recurringExpenses: updated }, { merge: true });
    } catch (err) {
      console.error('Failed to sync triggered recurring item:', err);
    }
  };

  // ── Auto-Bookkeeping Engine (Automatic Execution on Load & New Due Recurring Items) ──
  useEffect(() => {
    if (!user || dataLoading || recurringExpenses.length === 0) return;

    const dueList = evaluateDueRecurringItems(recurringExpenses, transactions, new Date())
      .filter(({ rec }) => !inFlightRecurringIdsRef.current.has(rec.id));

    if (dueList.length === 0) return;

    // Lock in-flight IDs immediately to prevent duplicate creation across concurrent renders
    dueList.forEach(({ rec }) => inFlightRecurringIdsRef.current.add(rec.id));

    const runAutoBookkeeping = async () => {
      let modified = false;
      const updatedRecs = [...recurringExpenses];

      for (const { rec, occurrence } of dueList) {
        try {
          const payload = buildRecurringTransactionPayload(rec, occurrence.scheduledDate, user.uid);
          await addDoc(collection(db, 'transactions'), payload);

          const periodMark = occurrence.frequency === 'yearly' ? occurrence.yearStr : occurrence.periodKey;
          const idx = updatedRecs.findIndex(r => r.id === rec.id);
          if (idx !== -1) {
            updatedRecs[idx] = {
              ...updatedRecs[idx],
              lastRecordedMonth: occurrence.periodKey,
              lastRecordedPeriod: periodMark,
            };
            modified = true;
          }
        } catch (err) {
          console.error(`Auto-bookkeeping failed for ${rec.name}:`, err);
          inFlightRecurringIdsRef.current.delete(rec.id);
        }
      }

      if (modified) {
        setRecurringExpenses(updatedRecs);
        try {
          await setDoc(doc(db, 'user_budgets', user.uid), { recurringExpenses: updatedRecs }, { merge: true });
        } catch (err) {
          console.error('Failed to sync updated recurring status:', err);
        }
      }
    };

    runAutoBookkeeping();
  }, [user, dataLoading, recurringExpenses, transactions]);

  const value = {
    user, authLoading, dataLoading, logout,
    theme, toggleTheme,
    transactions, filteredTransactions,
    addTransaction, updateTransaction, deleteTransaction,
    successAnim,
    // Categories, Subcategories, Disable State, Category Types & Custom Icons
    categories, activeCategories, subCategories, disabledCategories, categoryTypes,
    addCategory, updateCategory, deleteCategory,
    addSubCategory, updateSubCategory, toggleDisableCategory,
    categoryIcons,
    // Credit Cards & Limits
    creditCards, addCreditCard, updateCreditCard, deleteCreditCard, cardUsageMap,
    // Bank & E-Wallet Custom Accounts
    accounts, addAccount, updateAccount, deleteAccount,
    // Recurring / Fixed Expenses (Auto Bookkeeping)
    recurringExpenses, addRecurringExpense, updateRecurringExpense, deleteRecurringExpense, triggerRecurringItem,
    income, expense, balance,
    hideAmounts, toggleHideAmounts,
    viewYear, viewMonth, setViewYear, setViewMonth, prevMonth, nextMonth, prevYear, nextYear, monthStr,
    // Budget & Analysis
    budgets, setBudget, currentBudget, budgetRemaining, budgetUsedPercent,
    yearlyIncome, yearlyExpense, yearlyBalance, yearlyMonthlyBreakdown, allYearsSummary,
  };

  return <ExpenseContext.Provider value={value}>{children}</ExpenseContext.Provider>;
};
