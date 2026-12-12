import { useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useExpense } from '../context/ExpenseContext';
import { getCategoryIcon, formatSubCategoryKey, getCategoryType } from '../utils/categories';
import { formatAmount as formatRaw } from '../utils/formatters';
import { normalizeFrequency } from '../utils/recurringEngine';
import { X, Plus, Edit2, Trash2, Calendar, Clock, Play, CheckCircle, Banknote, CreditCard, Landmark, Smartphone } from 'lucide-react';

export default function RecurringModal({ isOpen, onClose }) {
  const {
    recurringExpenses,
    addRecurringExpense,
    updateRecurringExpense,
    deleteRecurringExpense,
    triggerRecurringItem,
    categories,
    activeCategories,
    subCategories,
    disabledCategories,
    categoryTypes,
    categoryIcons,
    creditCards,
    accounts,
  } = useExpense();

  const bankAccounts = useMemo(() => (accounts || []).filter(a => a.type === 'bank'), [accounts]);
  const ewalletAccounts = useMemo(() => (accounts || []).filter(a => a.type === 'ewallet'), [accounts]);

  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);

  // Form states
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('expense');

  // Build flat list of active categories & subcategories filtered by selected type (expense vs income)
  const categoryOptions = useMemo(() => {
    const allParents = activeCategories.length > 0 ? activeCategories : categories;
    const filteredParents = allParents.filter(p => getCategoryType(p, categoryTypes) === type);
    const parents = filteredParents.length > 0 ? filteredParents : allParents;
    const list = [];
    parents.forEach(p => {
      list.push({ value: p, label: `${getCategoryIcon(p, categoryIcons)} ${p}` });
      const subs = Array.isArray(subCategories?.[p]) ? subCategories[p] : [];
      subs.forEach(s => {
        const fk = formatSubCategoryKey(p, s);
        if (!(disabledCategories || []).includes(fk)) {
          list.push({ value: fk, label: `　└ ${p} > ${s}` });
        }
      });
    });
    return list;
  }, [activeCategories, categories, categoryTypes, type, subCategories, disabledCategories, categoryIcons]);

  const [category, setCategory] = useState(categoryOptions[0]?.value || '生活');
  const [paymentMethod, setPaymentMethod] = useState('cash'); // 'cash' | 'bank' | 'ewallet' | 'credit'
  const [cardId, setCardId] = useState(creditCards[0]?.id || '');
  const [accountId, setAccountId] = useState(bankAccounts[0]?.id || '');
  const [frequency, setFrequency] = useState('monthly'); // 'monthly' | 'bimonthly' | 'yearly'
  const [monthOfYear, setMonthOfYear] = useState(new Date().getMonth() + 1);
  const [startMonth, setStartMonth] = useState(new Date().getMonth() + 1);
  const [dayOfMonth, setDayOfMonth] = useState(1);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Ensure current category stays selectable when editing an item with a disabled category
  const selectOptions = useMemo(() => {
    if (category && !categoryOptions.some(o => o.value === category)) {
      return [{ value: category, label: `${getCategoryIcon(category, categoryIcons)} ${category} (已停用)` }, ...categoryOptions];
    }
    return categoryOptions;
  }, [category, categoryOptions, categoryIcons]);

  const bimonthlyMonthsPreview = useMemo(() => {
    const start = Math.max(1, Math.min(12, Number(startMonth) || 1));
    const months = [];
    for (let m = 1; m <= 12; m++) {
      if ((((m - start) % 2) + 2) % 2 === 0) months.push(m);
    }
    return months.join('、');
  }, [startMonth]);

  if (!isOpen) return null;

  const now = new Date();
  const currentYearStr = String(now.getFullYear());
  const currentMonthStr = `${currentYearStr}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const resetForm = () => {
    setName('');
    setAmount('');
    setType('expense');
    setCategory(categoryOptions[0]?.value || '生活');
    setPaymentMethod('cash');
    setCardId(creditCards[0]?.id || '');
    setAccountId(bankAccounts[0]?.id || '');
    setFrequency('monthly');
    setMonthOfYear(now.getMonth() + 1);
    setStartMonth(now.getMonth() + 1);
    setDayOfMonth(1);
    setStartDate('');
    setEndDate('');
    setIsAdding(false);
    setEditingId(null);
  };

  const handleStartEdit = (item) => {
    setEditingId(item.id);
    setName(item.name);
    setAmount(item.amount ? String(item.amount) : '');
    setType(item.type || 'expense');
    setCategory(item.category || categoryOptions[0]?.value || '生活');
    const pm = item.paymentMethod || 'cash';
    setPaymentMethod(pm);
    setCardId(item.cardId || creditCards[0]?.id || '');
    if (pm === 'bank') {
      setAccountId(item.accountId || bankAccounts[0]?.id || '');
    } else if (pm === 'ewallet') {
      setAccountId(item.accountId || ewalletAccounts[0]?.id || '');
    } else {
      setAccountId('');
    }
    const freq = normalizeFrequency(item.frequency);
    setFrequency(freq);
    setMonthOfYear(Number(item.monthOfYear) || (now.getMonth() + 1));
    setStartMonth(Number(item.startMonth) || (item.startDate ? Number(item.startDate.slice(5, 7)) : (now.getMonth() + 1)));
    setDayOfMonth(Number(item.dayOfMonth) || 1);
    setStartDate(item.startDate || '');
    setEndDate(item.endDate || '');
    setIsAdding(false);
  };

  const handleSave = async () => {
    if (!name.trim() || !amount || Number(amount) <= 0) return;
    if (startDate && endDate && endDate < startDate) {
      alert('結束日期不可早於開始日期');
      return;
    }

    const selectedCard = creditCards.find(c => c.id === cardId);
    const selectedBank = bankAccounts.find(b => b.id === accountId) || bankAccounts[0] || null;
    const selectedEwallet = ewalletAccounts.find(e => e.id === accountId) || ewalletAccounts[0] || null;

    let resolvedAccId = null;
    let resolvedAccName = null;
    if (paymentMethod === 'bank') {
      resolvedAccId = selectedBank ? selectedBank.id : 'default_bank';
      resolvedAccName = selectedBank ? selectedBank.name : '銀行帳戶';
    } else if (paymentMethod === 'ewallet') {
      resolvedAccId = selectedEwallet ? selectedEwallet.id : 'default_ewallet';
      resolvedAccName = selectedEwallet ? selectedEwallet.name : '電子支付';
    }

    const payload = {
      name: name.trim(),
      amount: Number(amount),
      type,
      category,
      paymentMethod,
      cardId: paymentMethod === 'credit' ? (selectedCard?.id || cardId || null) : null,
      cardName: paymentMethod === 'credit' && selectedCard ? selectedCard.name : null,
      accountId: resolvedAccId,
      accountName: resolvedAccName,
      frequency,
      monthOfYear: frequency === 'yearly' ? (Number(monthOfYear) || 1) : null,
      startMonth: frequency === 'bimonthly' ? (Number(startMonth) || 1) : null,
      dayOfMonth: Number(dayOfMonth) || 1,
      startDate: startDate || null,
      endDate: endDate || null,
    };

    if (editingId) {
      await updateRecurringExpense(editingId, payload);
    } else {
      await addRecurringExpense(payload);
    }
    resetForm();
  };

  const handleDelete = async (item) => {
    if (window.confirm(`確定要刪除定期支出「${item.name}」嗎？（已產生的歷史紀錄不會被刪除）`)) {
      await deleteRecurringExpense(item.id);
      if (editingId === item.id) resetForm();
    }
  };

  const handleToggleActive = async (item) => {
    await updateRecurringExpense(item.id, { active: item.active === false });
  };

  const handleTriggerNow = async (item) => {
    if (window.confirm(`確定要立即為「${item.name}」記一筆 NT$ ${formatRaw(item.amount)} 嗎？`)) {
      await triggerRecurringItem(item.id);
    }
  };

  // Monthly equivalent total of active recurring expenses
  const monthlyFixedTotal = recurringExpenses
    .filter(r => r.active !== false && r.type !== 'income')
    .reduce((sum, r) => {
      const amt = Number(r.amount || 0);
      const freq = normalizeFrequency(r.frequency);
      if (freq === 'yearly') return sum + Math.round(amt / 12);
      if (freq === 'bimonthly') return sum + Math.round(amt / 2);
      return sum + amt;
    }, 0);

  const renderPaymentBadge = (item) => {
    if (item.paymentMethod === 'credit') {
      const card = creditCards.find(c => c.id === item.cardId);
      return card?.name || item.cardName ? `💳 ${card?.name || item.cardName}` : '💳 信用卡';
    }
    if (item.paymentMethod === 'bank') {
      const acc = bankAccounts.find(a => a.id === item.accountId);
      return `🏦 ${acc?.name || item.accountName || '銀行帳戶'}`;
    }
    if (item.paymentMethod === 'ewallet') {
      const acc = ewalletAccounts.find(a => a.id === item.accountId);
      return `📱 ${acc?.name || item.accountName || '電子支付'}`;
    }
    return '💵 現金';
  };

  const modalContent = (
    <div className="modal-overlay" style={{ zIndex: 620 }} onClick={onClose}>
      <div className="modal-sheet recurring-manage-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-sticky-header">
          <div className="panel-handle" />
          {/* Header */}
          <div className="modal-header-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Clock size={22} style={{ color: 'var(--accent-green)' }} />
              <div className="modal-title" style={{ margin: 0 }}>定期支出 (自動記帳)</div>
            </div>
            <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="關閉">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">
          <p className="modal-sub-hint">
            支援每月、每兩個月或每年定期自動產生（如 World Gym 月費、雙月電信費、Google AI Pro 年費）。修改金額只影響之後產生的紀錄，不更動舊紀錄。
          </p>

        {/* Total Banner */}
        <div className="recurring-summary-banner">
          <div>
            <div className="banner-sub">每月固定支出折算總計</div>
            <div className={`banner-num tabular-nums ${monthlyFixedTotal > 0 ? 'num-neg' : ''}`}>
              {monthlyFixedTotal > 0 ? '-' : ''}NT$ {formatRaw(monthlyFixedTotal)}
            </div>
          </div>
          <div className="banner-badge">
            {recurringExpenses.filter(r => r.active !== false).length} 筆項目啟用中
          </div>
        </div>

        {/* Add / Edit Form */}
        {(isAdding || editingId) ? (
          <div className="editor-card recurring-form-card">
            <div className="editor-header">
              <span className="editor-title">
                {editingId ? '✏️ 編輯定期項目（僅影響之後產生）' : '✨ 設定新定期項目'}
              </span>
              <button type="button" className="btn-ghost" onClick={resetForm}>
                取消
              </button>
            </div>

            <div className="recurring-form-grid">
              {/* Type toggle */}
              <div className="modal-field" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="modal-label">收支類型</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className={`type-btn ${type === 'expense' ? 'active-expense' : ''}`}
                    onClick={() => setType('expense')}
                  >定期支出</button>
                  <button
                    type="button"
                    className={`type-btn ${type === 'income' ? 'active-income' : ''}`}
                    onClick={() => setType('income')}
                  >定期收入 (如薪水)</button>
                </div>
              </div>

              {/* Name */}
              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">項目名稱 *</label>
                <input
                  className="modal-input"
                  placeholder="例: World Gym、Google AI Pro"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  autoFocus
                />
              </div>

              {/* Amount */}
              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">扣款金額 (NT$) *</label>
                <input
                  className="modal-input"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  placeholder="例: 1188"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                />
              </div>

              {/* Category (including subcategories) */}
              <div className="modal-field" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="modal-label">分類（支援子分類）</label>
                <select
                  className="modal-input"
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                >
                  {selectOptions.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* Frequency: Monthly vs Bimonthly vs Yearly */}
              <div className="modal-field" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="modal-label">扣款週期</label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.45rem' }}>
                  <button
                    type="button"
                    className={`payment-method-btn ${frequency === 'monthly' ? 'active-bank' : ''}`}
                    style={{ fontSize: '0.8rem', padding: '0.55rem 0.25rem' }}
                    onClick={() => setFrequency('monthly')}
                  >
                    每月
                  </button>
                  <button
                    type="button"
                    className={`payment-method-btn ${frequency === 'bimonthly' ? 'active-ewallet' : ''}`}
                    style={{ fontSize: '0.8rem', padding: '0.55rem 0.25rem' }}
                    onClick={() => setFrequency('bimonthly')}
                  >
                    每兩個月
                  </button>
                  <button
                    type="button"
                    className={`payment-method-btn ${frequency === 'yearly' ? 'active-credit' : ''}`}
                    style={{ fontSize: '0.8rem', padding: '0.55rem 0.25rem' }}
                    onClick={() => setFrequency('yearly')}
                  >
                    每年
                  </button>
                </div>
              </div>

              {/* Schedule Date */}
              <div className="modal-field" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="modal-label">
                  {frequency === 'yearly'
                    ? '每年自動記帳日期'
                    : frequency === 'bimonthly'
                    ? '起始月份與扣款日（每兩個月一次）'
                    : '每月自動記帳日 (1~31 號)'}
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  {frequency === 'yearly' ? (
                    <>
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>每年</span>
                      <select
                        className="modal-input"
                        value={monthOfYear}
                        onChange={e => setMonthOfYear(Number(e.target.value))}
                        style={{ width: '90px' }}
                      >
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
                          <option key={m} value={m}>{m} 月</option>
                        ))}
                      </select>
                      <input
                        className="modal-input"
                        type="number"
                        min="1"
                        max="31"
                        value={dayOfMonth}
                        onChange={e => setDayOfMonth(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                        style={{ width: '76px', textAlign: 'center' }}
                      />
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>號自動記帳</span>
                    </>
                  ) : frequency === 'bimonthly' ? (
                    <>
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>自</span>
                      <select
                        className="modal-input"
                        value={startMonth}
                        onChange={e => setStartMonth(Number(e.target.value))}
                        style={{ width: '90px' }}
                      >
                        {Array.from({ length: 12 }, (_, idx) => idx + 1).map(m => (
                          <option key={m} value={m}>{m} 月</option>
                        ))}
                      </select>
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>起每 2 個月</span>
                      <input
                        className="modal-input"
                        type="number"
                        min="1"
                        max="31"
                        value={dayOfMonth}
                        onChange={e => setDayOfMonth(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                        style={{ width: '76px', textAlign: 'center' }}
                      />
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>號</span>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>每月</span>
                      <input
                        className="modal-input"
                        type="number"
                        min="1"
                        max="31"
                        value={dayOfMonth}
                        onChange={e => setDayOfMonth(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                        style={{ width: '80px', textAlign: 'center' }}
                      />
                      <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>號自動記帳</span>
                    </>
                  )}
                </div>
                {frequency === 'bimonthly' && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--accent-blue)', marginTop: '0.35rem' }}>
                    💡 將於每年 {bimonthlyMonthsPreview} 月的 {dayOfMonth} 號自動記帳
                  </div>
                )}
              </div>

              {/* Start Date & End Date (Optional) */}
              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">開始日期（選填）</label>
                <input
                  className="modal-input"
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                />
              </div>
              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">結束日期（選填）</label>
                <input
                  className="modal-input"
                  type="date"
                  value={endDate}
                  onChange={e => setEndDate(e.target.value)}
                />
              </div>

              {/* Payment Method / Account (Cash / Bank / E-Wallet / Credit) */}
              <div className="modal-field" style={{ margin: 0, gridColumn: 'span 2' }}>
                <label className="modal-label">扣款帳戶</label>
                <div className="payment-method-row four-cols" style={{ margin: '0 0 0.5rem 0' }}>
                  <button
                    type="button"
                    className={`payment-method-btn ${paymentMethod === 'cash' ? 'active-cash' : ''}`}
                    onClick={() => setPaymentMethod('cash')}
                  >
                    <Banknote size={15} />
                    <span>現金</span>
                  </button>
                  <button
                    type="button"
                    className={`payment-method-btn ${paymentMethod === 'bank' ? 'active-bank' : ''}`}
                    onClick={() => {
                      setPaymentMethod('bank');
                      if (!bankAccounts.some(b => b.id === accountId)) {
                        setAccountId(bankAccounts[0]?.id || 'default_bank');
                      }
                    }}
                  >
                    <Landmark size={15} />
                    <span>銀行</span>
                  </button>
                  <button
                    type="button"
                    className={`payment-method-btn ${paymentMethod === 'ewallet' ? 'active-ewallet' : ''}`}
                    onClick={() => {
                      setPaymentMethod('ewallet');
                      if (!ewalletAccounts.some(e => e.id === accountId)) {
                        setAccountId(ewalletAccounts[0]?.id || 'default_ewallet');
                      }
                    }}
                  >
                    <Smartphone size={15} />
                    <span>電子支付</span>
                  </button>
                  <button
                    type="button"
                    className={`payment-method-btn ${paymentMethod === 'credit' ? 'active-credit' : ''}`}
                    onClick={() => setPaymentMethod('credit')}
                  >
                    <CreditCard size={15} />
                    <span>信用卡</span>
                  </button>
                </div>

                {paymentMethod === 'bank' && bankAccounts.length > 0 && (
                  <div style={{ marginTop: '0.45rem' }}>
                    <label className="modal-label" style={{ fontSize: '0.75rem' }}>扣款銀行帳戶</label>
                    <select
                      className="modal-input"
                      value={accountId}
                      onChange={e => setAccountId(e.target.value)}
                    >
                      {bankAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          🏦 {acc.name} {acc.institution ? `(${acc.institution})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {paymentMethod === 'ewallet' && ewalletAccounts.length > 0 && (
                  <div style={{ marginTop: '0.45rem' }}>
                    <label className="modal-label" style={{ fontSize: '0.75rem' }}>扣款電子支付</label>
                    <select
                      className="modal-input"
                      value={accountId}
                      onChange={e => setAccountId(e.target.value)}
                    >
                      {ewalletAccounts.map(acc => (
                        <option key={acc.id} value={acc.id}>
                          📱 {acc.name} {acc.institution ? `(${acc.institution})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {paymentMethod === 'credit' && (
                  <div style={{ marginTop: '0.45rem' }}>
                    <label className="modal-label" style={{ fontSize: '0.75rem' }}>扣款信用卡</label>
                    {creditCards.length > 0 ? (
                      <select
                        className="modal-input"
                        value={cardId}
                        onChange={e => setCardId(e.target.value)}
                      >
                        {creditCards.map(c => (
                          <option key={c.id} value={c.id}>
                            💳 {c.name} {c.bank ? `(${c.bank})` : ''}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div style={{ fontSize: '0.8rem', color: 'var(--accent-orange)' }}>
                        尚未設定信用卡，可至「信用卡額度管理」新增卡片。
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="add-item-action-btn"
            onClick={() => setIsAdding(true)}
          >
            <Plus size={16} />
            <span>設定新定期支出</span>
          </button>
        )}

        {/* Recurring List */}
        <div className="recurring-items-list">
          {recurringExpenses.length === 0 ? (
            <div className="empty-state-box">
              <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>⏰</div>
              <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>尚未設定定期支出</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                點擊上方按鈕建立每月或每年定期自動扣款項目（如 World Gym、年費訂閱）
              </p>
            </div>
          ) : (
            recurringExpenses.map(item => {
              const freq = normalizeFrequency(item.frequency);
              const isYearly = freq === 'yearly';
              const isBimonthly = freq === 'bimonthly';
              const isRecordedCurrent = isYearly
                ? (item.lastRecordedPeriod === currentYearStr || (item.lastRecordedMonth || '').startsWith(currentYearStr))
                : (item.lastRecordedPeriod === currentMonthStr || item.lastRecordedMonth === currentMonthStr);
              const isInactive = item.active === false;

              return (
                <div key={item.id} className={`recurring-item-card ${isInactive ? 'inactive' : ''}`}>
                  <div className="rec-card-main">
                    <div className="rec-icon-box">
                      {getCategoryIcon(item.category, categoryIcons)}
                    </div>
                    <div className="rec-info-col">
                      <div className="rec-title-row">
                        <span className="rec-title">{item.name}</span>
                        {isYearly && (
                          <span className="rec-freq-badge yearly">年繳</span>
                        )}
                        {isBimonthly && (
                          <span className="rec-freq-badge bimonthly">每兩個月</span>
                        )}
                        {item.type === 'income' ? (
                          <span className="rec-type-badge income">收入</span>
                        ) : null}
                      </div>

                      <div className="rec-meta-row">
                        <span className="rec-meta-chip">
                          <Calendar size={12} />{' '}
                          {isYearly
                            ? `每年 ${item.monthOfYear || 1} 月 ${item.dayOfMonth || 1} 號`
                            : isBimonthly
                            ? `每 2 個月 (${item.startMonth || 1}月起) ${item.dayOfMonth || 1} 號`
                            : `每月 ${item.dayOfMonth || 1} 號`}
                        </span>
                        <span className="rec-meta-chip">
                          {renderPaymentBadge(item)}
                        </span>
                        <span className="rec-meta-chip">
                          {item.category}
                        </span>
                      </div>

                      {(item.startDate || item.endDate) && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                          期間：{item.startDate || '即日起'} ～ {item.endDate || '無結束日'}
                        </div>
                      )}
                    </div>

                    <div className="rec-amount-col">
                      <div className={`rec-amount tabular-nums ${item.type === 'income' ? 'num-pos' : 'num-neg'}`}>
                        {item.type === 'income' ? '+' : '-'}NT$ {formatRaw(item.amount)}
                      </div>

                      {/* Status indicator */}
                      <div className="rec-status-indicator">
                        {isInactive ? (
                          <span className="status-badge inactive">已暫停</span>
                        ) : isRecordedCurrent ? (
                          <span className="status-badge recorded">
                            <CheckCircle size={11} /> {isYearly ? '今年已記帳' : '本月已記帳'}
                          </span>
                        ) : (
                          <span className="status-badge pending">
                            <Clock size={11} /> {isYearly ? '今年待記帳' : '本月待記帳'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom action toolbar */}
                  <div className="rec-card-footer">
                    <button
                      type="button"
                      className="rec-tool-btn active-toggle"
                      onClick={() => handleToggleActive(item)}
                    >
                      {isInactive ? '▶ 啟用自動記帳' : '⏸ 暫停自動記帳'}
                    </button>

                    <button
                      type="button"
                      className="rec-tool-btn trigger-now"
                      onClick={() => handleTriggerNow(item)}
                      title="立即新增一筆此項目的記帳紀錄"
                    >
                      <Play size={12} /> 立即記帳
                    </button>

                    <div style={{ marginLeft: 'auto', display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="rec-tool-btn edit"
                        onClick={() => handleStartEdit(item)}
                        title="編輯"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        type="button"
                        className="rec-tool-btn delete"
                        onClick={() => handleDelete(item)}
                        title="刪除"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        </div>

        <div className="modal-sticky-footer">
          {(isAdding || editingId) ? (
            <div className="modal-btn-row" style={{ marginTop: 0 }}>
              <button type="button" className="modal-btn cancel" onClick={resetForm}>取消</button>
              <button
                type="button"
                className="modal-btn save"
                onClick={handleSave}
                disabled={!name.trim() || !amount || Number(amount) <= 0}
              >
                {editingId ? '儲存修改' : '建立定期項目'}
              </button>
            </div>
          ) : (
            <button type="button" className="modal-btn cancel" style={{ width: '100%' }} onClick={onClose}>
              關閉
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
