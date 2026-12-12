import { useState, useEffect, useMemo } from 'react';
import { useExpense } from '../context/ExpenseContext';
import { getCategoryIcon, parseCategoryPath, formatSubCategoryKey, getCategoryType } from '../utils/categories';
import { useDragScroll } from '../hooks/useDragScroll';
import { CreditCard, Banknote, Landmark, Smartphone, ArrowLeftRight, X } from 'lucide-react';

export default function EditModal({ transaction, onClose }) {
  const { updateTransaction, categories, activeCategories, subCategories, disabledCategories, categoryTypes, categoryIcons, creditCards, cardUsageMap, accounts } = useExpense();

  const bankAccounts = useMemo(() => (accounts || []).filter(a => a.type === 'bank'), [accounts]);
  const ewalletAccounts = useMemo(() => (accounts || []).filter(a => a.type === 'ewallet'), [accounts]);

  const transferAccountOptions = useMemo(() => {
    const list = [
      { key: 'cash:cash', type: 'cash', id: 'cash', name: '現金', icon: '💵' },
    ];
    if (bankAccounts.length > 0) {
      bankAccounts.forEach(b => list.push({ key: `bank:${b.id}`, type: 'bank', id: b.id, name: b.name, icon: '🏦' }));
    } else {
      list.push({ key: 'bank:default_bank', type: 'bank', id: 'default_bank', name: '銀行帳戶', icon: '🏦' });
    }
    if (ewalletAccounts.length > 0) {
      ewalletAccounts.forEach(e => list.push({ key: `ewallet:${e.id}`, type: 'ewallet', id: e.id, name: e.name, icon: '📱' }));
    } else {
      list.push({ key: 'ewallet:default_ewallet', type: 'ewallet', id: 'default_ewallet', name: '電子支付', icon: '📱' });
    }
    if (creditCards.length > 0) {
      creditCards.forEach(c => list.push({ key: `credit:${c.id}`, type: 'credit', id: c.id, name: c.name, icon: '💳' }));
    } else {
      list.push({ key: 'credit:default_credit', type: 'credit', id: 'default_credit', name: '信用卡', icon: '💳' });
    }
    return list;
  }, [bankAccounts, ewalletAccounts, creditCards]);

  const buildInitialForm = (tx) => {
    const fromKey = tx?.fromAccountType && tx?.fromAccountId
      ? `${tx.fromAccountType}:${tx.fromAccountId}`
      : (bankAccounts[0] ? `bank:${bankAccounts[0].id}` : 'bank:default_bank');
    const toKey = tx?.toAccountType && tx?.toAccountId
      ? `${tx.toAccountType}:${tx.toAccountId}`
      : 'cash:cash';

    return {
      ...tx,
      paymentMethod: tx?.paymentMethod || 'cash',
      cardId: tx?.cardId || (creditCards[0]?.id || ''),
      accountId: tx?.accountId || '',
      fromAccountKey: fromKey,
      toAccountKey: toKey,
    };
  };

  const [form, setForm] = useState(() => buildInitialForm(transaction));

  const { dragProps, isDragging, hasMoved } = useDragScroll();

  useEffect(() => {
    setForm(buildInitialForm(transaction));
  }, [transaction, creditCards, accounts]);

  const fromObj = transferAccountOptions.find(o => o.key === form.fromAccountKey) || transferAccountOptions[0];
  const toObj = transferAccountOptions.find(o => o.key === form.toAccountKey) || transferAccountOptions[1] || transferAccountOptions[0];
  const isSameTransfer = form.type === 'transfer' && fromObj && toObj && fromObj.key === toObj.key;

  const handleSave = async () => {
    if (!form.amount || Number(form.amount) <= 0 || !form.date) return;

    if (form.type === 'transfer') {
      if (!fromObj || !toObj || fromObj.key === toObj.key) return;
      await updateTransaction(transaction.id, {
        type: 'transfer',
        amount: Number(form.amount),
        category: toObj.type === 'credit' ? '繳卡費' : '轉帳',
        description: form.description || '',
        date: form.date,
        paymentMethod: fromObj.type,
        cardId: null,
        cardName: null,
        accountId: fromObj.type === 'bank' || fromObj.type === 'ewallet' ? fromObj.id : null,
        accountName: fromObj.name,
        fromAccountType: fromObj.type,
        fromAccountId: fromObj.id,
        fromAccountName: fromObj.name,
        toAccountType: toObj.type,
        toAccountId: toObj.id,
        toAccountName: toObj.name,
      });
      onClose();
      return;
    }

    const finalCategory = form.category && form.category !== '轉帳' && form.category !== '繳卡費'
      ? form.category
      : (activeCategories[0] || categories[0] || '生活');
    const { parent: catParent, sub: catSub } = parseCategoryPath(finalCategory);

    let cardName = null;
    let cardIdToSave = null;
    let accountIdToSave = null;
    let accountNameToSave = null;

    if (form.paymentMethod === 'credit') {
      cardIdToSave = form.cardId || (creditCards[0]?.id || null);
      const matched = creditCards.find(c => c.id === cardIdToSave);
      if (matched) cardName = matched.name;
    } else if (form.paymentMethod === 'bank') {
      const matched = bankAccounts.find(b => b.id === form.accountId) || bankAccounts[0] || null;
      accountIdToSave = matched ? matched.id : 'default_bank';
      accountNameToSave = matched ? matched.name : (form.accountName || '銀行帳戶');
    } else if (form.paymentMethod === 'ewallet') {
      const matched = ewalletAccounts.find(e => e.id === form.accountId) || ewalletAccounts[0] || null;
      accountIdToSave = matched ? matched.id : 'default_ewallet';
      accountNameToSave = matched ? matched.name : (form.accountName || '電子支付');
    }

    await updateTransaction(transaction.id, {
      type: form.type,
      amount: Number(form.amount),
      category: finalCategory,
      parentCategory: catSub ? catParent : null,
      subCategory: catSub || null,
      description: form.description || '',
      date: form.date,
      paymentMethod: form.paymentMethod || 'cash',
      cardId: cardIdToSave,
      cardName,
      accountId: accountIdToSave,
      accountName: accountNameToSave,
      fromAccountType: null,
      fromAccountId: null,
      fromAccountName: null,
      toAccountType: null,
      toAccountId: null,
      toAccountName: null,
    });
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet" onClick={e => e.stopPropagation()}>
        <div className="modal-sticky-header">
          <div className="panel-handle" />
          <div className="modal-header-row" style={{ marginBottom: 0 }}>
            <div className="modal-title" style={{ margin: 0 }}>編輯紀錄</div>
            <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="關閉">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">

        {/* Type */}
        <div className="modal-field">
          <label className="modal-label">類型</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
            <button
              type="button"
              className={`type-btn ${form.type === 'expense' ? 'active-expense' : ''}`}
              onClick={() => setForm(f => ({
                ...f,
                type: 'expense',
                category: (f.category === '轉帳' || f.category === '繳卡費' || !f.category) ? (categories[0] || '生活') : f.category,
              }))}
            >💸 支出</button>
            <button
              type="button"
              className={`type-btn ${form.type === 'income' ? 'active-income' : ''}`}
              onClick={() => setForm(f => ({
                ...f,
                type: 'income',
                category: (f.category === '轉帳' || f.category === '繳卡費' || !f.category) ? (categories[0] || '生活') : f.category,
              }))}
            >💵 收入</button>
            <button
              type="button"
              className={`type-btn ${form.type === 'transfer' ? 'active-transfer' : ''}`}
              onClick={() => setForm(f => ({ ...f, type: 'transfer' }))}
            >🔄 轉帳</button>
          </div>
        </div>

        {/* Transfer From / To OR Payment Method */}
        {form.type === 'transfer' ? (
          <div className="modal-field">
            <label className="modal-label">轉帳帳戶（不計入收支）</label>
            <div className="transfer-pair-row">
              <div className="transfer-select-col">
                <label className="transfer-select-label">轉出帳戶 (從)</label>
                <select
                  className="modal-input transfer-select"
                  value={form.fromAccountKey}
                  onChange={e => setForm(f => ({ ...f, fromAccountKey: e.target.value }))}
                >
                  {transferAccountOptions.map(opt => (
                    <option key={opt.key} value={opt.key}>
                      {opt.icon} {opt.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                className="transfer-swap-btn"
                onClick={() => setForm(f => ({ ...f, fromAccountKey: f.toAccountKey, toAccountKey: f.fromAccountKey }))}
                title="交換帳戶"
              >
                <ArrowLeftRight size={16} />
              </button>
              <div className="transfer-select-col">
                <label className="transfer-select-label">轉入帳戶 (到)</label>
                <select
                  className="modal-input transfer-select"
                  value={form.toAccountKey}
                  onChange={e => setForm(f => ({ ...f, toAccountKey: e.target.value }))}
                >
                  {transferAccountOptions.map(opt => (
                    <option key={opt.key} value={opt.key}>
                      {opt.icon} {opt.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {isSameTransfer && (
              <div className="transfer-hint-banner warning" style={{ marginTop: '0.5rem' }}>
                ⚠️ 轉出與轉入帳戶不可相同
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="modal-field">
              <label className="modal-label">付款 / 帳戶</label>
              <div className="payment-method-row four-cols" style={{ margin: 0 }}>
                <button
                  type="button"
                  className={`payment-method-btn ${form.paymentMethod === 'cash' ? 'active-cash' : ''}`}
                  onClick={() => setForm(f => ({ ...f, paymentMethod: 'cash' }))}
                >
                  <Banknote size={15} />
                  <span>現金</span>
                </button>
                <button
                  type="button"
                  className={`payment-method-btn ${form.paymentMethod === 'bank' ? 'active-bank' : ''}`}
                  onClick={() => setForm(f => ({
                    ...f,
                    paymentMethod: 'bank',
                    accountId: bankAccounts.some(b => b.id === f.accountId) ? f.accountId : (bankAccounts[0]?.id || 'default_bank'),
                  }))}
                >
                  <Landmark size={15} />
                  <span>銀行</span>
                </button>
                <button
                  type="button"
                  className={`payment-method-btn ${form.paymentMethod === 'ewallet' ? 'active-ewallet' : ''}`}
                  onClick={() => setForm(f => ({
                    ...f,
                    paymentMethod: 'ewallet',
                    accountId: ewalletAccounts.some(e => e.id === f.accountId) ? f.accountId : (ewalletAccounts[0]?.id || 'default_ewallet'),
                  }))}
                >
                  <Smartphone size={15} />
                  <span>電子支付</span>
                </button>
                <button
                  type="button"
                  className={`payment-method-btn ${form.paymentMethod === 'credit' ? 'active-credit' : ''}`}
                  onClick={() => setForm(f => ({ ...f, paymentMethod: 'credit' }))}
                >
                  <CreditCard size={15} />
                  <span>信用卡</span>
                </button>
              </div>

              {form.paymentMethod === 'bank' && bankAccounts.length > 0 && (
                <div style={{ marginTop: '0.65rem' }}>
                  <label className="modal-label" style={{ fontSize: '0.78rem' }}>選擇銀行帳戶</label>
                  <select
                    className="modal-input"
                    value={form.accountId || ''}
                    onChange={e => setForm(f => ({ ...f, accountId: e.target.value }))}
                  >
                    {bankAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        🏦 {acc.name} {acc.institution ? `(${acc.institution})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {form.paymentMethod === 'ewallet' && ewalletAccounts.length > 0 && (
                <div style={{ marginTop: '0.65rem' }}>
                  <label className="modal-label" style={{ fontSize: '0.78rem' }}>選擇電子支付</label>
                  <select
                    className="modal-input"
                    value={form.accountId || ''}
                    onChange={e => setForm(f => ({ ...f, accountId: e.target.value }))}
                  >
                    {ewalletAccounts.map(acc => (
                      <option key={acc.id} value={acc.id}>
                        📱 {acc.name} {acc.institution ? `(${acc.institution})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {form.paymentMethod === 'credit' && creditCards.length > 0 && (
                <div style={{ marginTop: '0.65rem' }}>
                  <label className="modal-label" style={{ fontSize: '0.78rem' }}>使用卡片</label>
                  <select
                    className="modal-input"
                    value={form.cardId || ''}
                    onChange={e => setForm(f => ({ ...f, cardId: e.target.value }))}
                  >
                    {creditCards.map(c => {
                      const usage = cardUsageMap[c.id] || { remaining: c.limit || 0 };
                      return (
                        <option key={c.id} value={c.id}>
                          💳 {c.name} {c.bank ? `(${c.bank})` : ''} · 剩餘額度: NT${Number(usage.remaining || 0).toLocaleString()}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </div>

            {/* Category & Subcategory pills with drag-to-scroll (filtered by expense/income type, preserving original category on old records) */}
            {(() => {
              const { parent: curParent, sub: curSub } = parseCategoryPath(form.category || '');
              const baseParents = activeCategories.length > 0 ? activeCategories : categories;
              const typeFiltered = baseParents.filter(c => getCategoryType(c, categoryTypes) === (form.type === 'income' ? 'income' : 'expense'));
              const activeForType = typeFiltered.length > 0 ? typeFiltered : baseParents;
              // Keep original parent visible even if it was disabled or another type so old records stay intact
              const parentOptions = curParent && !activeForType.includes(curParent)
                ? [curParent, ...activeForType]
                : activeForType;
              const rawSubs = curParent && Array.isArray(subCategories?.[curParent]) ? subCategories[curParent] : [];
              const subOptions = rawSubs.filter(s => {
                const fk = formatSubCategoryKey(curParent, s);
                return !(disabledCategories || []).includes(fk) || form.category === fk;
              });
              if (curSub && !subOptions.includes(curSub)) {
                subOptions.unshift(curSub);
              }

              return (
                <div className="modal-field">
                  <label className="modal-label">分類</label>
                  <div
                    className={`category-scroll ${isDragging ? 'is-dragging' : ''}`}
                    {...dragProps}
                    title="可使用滑鼠按住左右拖曳或滾動滾輪"
                  >
                    {parentOptions.map(cat => (
                      <button
                        key={cat}
                        type="button"
                        className={`cat-pill ${curParent === cat ? 'active' : ''}`}
                        onClick={() => {
                          if (!hasMoved()) setForm(f => ({ ...f, category: cat }));
                        }}
                      >
                        <span className="cat-icon">{getCategoryIcon(cat, categoryIcons)}</span>
                        <span className="cat-name">{cat}</span>
                      </button>
                    ))}
                  </div>
                  {curParent && subOptions.length > 0 && (
                    <div className="subcat-chips-row" style={{ marginTop: '0.5rem' }}>
                      <span className="subcat-row-label">子分類：</span>
                      <button
                        type="button"
                        className={`subcat-chip ${form.category === curParent ? 'active' : ''}`}
                        onClick={() => setForm(f => ({ ...f, category: curParent }))}
                      >
                        {curParent} (不細分)
                      </button>
                      {subOptions.map(sub => {
                        const fk = formatSubCategoryKey(curParent, sub);
                        return (
                          <button
                            key={fk}
                            type="button"
                            className={`subcat-chip ${form.category === fk ? 'active' : ''}`}
                            onClick={() => setForm(f => ({ ...f, category: fk }))}
                          >
                            {sub}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </>
        )}

        {/* Amount */}
        <div className="modal-field">
          <label className="modal-label">金額</label>
          <input
            className="modal-input"
            type="number"
            step="any"
            value={form.amount}
            onChange={e => setForm(f => ({ ...f, amount: e.target.value }))}
            inputMode="decimal"
          />
        </div>

        {/* Date */}
        <div className="modal-field">
          <label className="modal-label">日期</label>
          <input
            className="modal-input"
            type="date"
            value={form.date}
            onChange={e => setForm(f => ({ ...f, date: e.target.value }))}
          />
        </div>

        {/* Description */}
        <div className="modal-field">
          <label className="modal-label">備註（選填）</label>
          <input
            className="modal-input"
            type="text"
            value={form.description || ''}
            onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
            placeholder={form.type === 'transfer' ? '例如：繳國泰卡費、轉入交割戶...' : '例如：午餐、電影票...'}
          />
        </div>

        </div>

        <div className="modal-sticky-footer">
          <div className="modal-btn-row" style={{ marginTop: 0 }}>
            <button type="button" className="modal-btn cancel" onClick={onClose}>取消</button>
            <button type="button" className="modal-btn save" onClick={handleSave} disabled={isSameTransfer}>儲存</button>
          </div>
        </div>
      </div>
    </div>
  );
}

