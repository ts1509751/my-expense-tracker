import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useExpense } from '../context/ExpenseContext';
import { X, Plus, Edit2, Trash2, Landmark, Smartphone, Check } from 'lucide-react';

const ACCOUNT_COLORS = [
  '#0284c7', // Sky Blue
  '#059669', // Emerald
  '#2563eb', // Blue
  '#7c3aed', // Purple
  '#d97706', // Amber
  '#e11d48', // Rose
  '#0891b2', // Cyan
  '#475569', // Slate
];

export default function AccountModal({ isOpen, onClose, defaultType = 'bank' }) {
  const { accounts, addAccount, updateAccount, deleteAccount } = useExpense();

  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState(null);

  const [accType, setAccType] = useState(defaultType);
  const [name, setName] = useState('');
  const [institution, setInstitution] = useState('');
  const [color, setColor] = useState(defaultType === 'ewallet' ? '#059669' : '#0284c7');

  useEffect(() => {
    if (isOpen && !editingId) {
      setAccType(defaultType);
      setColor(defaultType === 'ewallet' ? '#059669' : '#0284c7');
    }
  }, [isOpen, defaultType, editingId]);

  if (!isOpen) return null;

  const bankAccounts = (accounts || []).filter(a => a.type === 'bank');
  const ewalletAccounts = (accounts || []).filter(a => a.type === 'ewallet');

  const resetForm = () => {
    setName('');
    setInstitution('');
    setAccType(defaultType);
    setColor(defaultType === 'ewallet' ? '#059669' : '#0284c7');
    setIsAdding(false);
    setEditingId(null);
  };

  const handleStartEdit = (acc) => {
    setEditingId(acc.id);
    setAccType(acc.type === 'ewallet' ? 'ewallet' : 'bank');
    setName(acc.name);
    setInstitution(acc.institution || '');
    setColor(acc.color || (acc.type === 'ewallet' ? '#059669' : '#0284c7'));
    setIsAdding(false);
  };

  const handleSave = async () => {
    if (!name.trim()) return;

    if (editingId) {
      await updateAccount(editingId, {
        name: name.trim(),
        type: accType,
        institution: institution.trim(),
        color,
      });
    } else {
      await addAccount({
        name: name.trim(),
        type: accType,
        institution: institution.trim(),
        color,
      });
    }
    resetForm();
  };

  const handleDelete = async (acc) => {
    if (window.confirm(`確定要刪除「${acc.name}」嗎？（已記帳之歷史紀錄仍會保留）`)) {
      await deleteAccount(acc.id);
      if (editingId === acc.id) resetForm();
    }
  };

  const renderAccountCard = (acc) => (
    <div
      key={acc.id}
      className="credit-card-visual-card"
      style={{ '--card-accent': acc.color || (acc.type === 'ewallet' ? '#059669' : '#0284c7'), padding: '0.85rem 1rem' }}
    >
      <div className="cc-card-top" style={{ marginBottom: 0 }}>
        <div>
          <div className="cc-bank-label">
            {acc.type === 'ewallet' ? '📱 電子支付' : '🏦 銀行帳戶'}
            {acc.institution ? ` · ${acc.institution}` : ''}
          </div>
          <div className="cc-name-label">{acc.name}</div>
        </div>
        <div className="cc-card-actions">
          <button
            type="button"
            className="cc-action-btn"
            onClick={() => handleStartEdit(acc)}
            title="編輯帳戶"
          >
            <Edit2 size={14} />
          </button>
          <button
            type="button"
            className="cc-action-btn delete"
            onClick={() => handleDelete(acc)}
            title="刪除帳戶"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  );

  const modalContent = (
    <div className="modal-overlay" style={{ zIndex: 620 }} onClick={onClose}>
      <div className="modal-sheet credit-card-manage-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-sticky-header">
          <div className="panel-handle" />
          {/* Header */}
          <div className="modal-header-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Landmark size={22} style={{ color: 'var(--accent-blue)' }} />
              <div className="modal-title" style={{ margin: 0 }}>銀行與電子支付帳戶</div>
            </div>
            <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="關閉">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">
          <p className="modal-sub-hint">
            自訂您的銀行帳戶與電子支付名稱（如玉山銀行、台新 Richart、LINE Pay、街口支付），記帳與轉帳時可直接選用。
          </p>

        {/* Add / Edit Form */}
        {(isAdding || editingId) ? (
          <div className="editor-card card-form-card">
            <div className="editor-header">
              <span className="editor-title">
                {editingId ? '✏️ 修改帳戶' : '✨ 新增帳戶'}
              </span>
              <button type="button" className="btn-ghost" onClick={resetForm}>
                取消
              </button>
            </div>

            {/* Type Toggle */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.85rem' }}>
              <button
                type="button"
                className={`payment-method-btn ${accType === 'bank' ? 'active-bank' : ''}`}
                onClick={() => {
                  setAccType('bank');
                  if (!editingId) setColor('#0284c7');
                }}
              >
                <Landmark size={15} />
                <span>銀行帳戶</span>
              </button>
              <button
                type="button"
                className={`payment-method-btn ${accType === 'ewallet' ? 'active-ewallet' : ''}`}
                onClick={() => {
                  setAccType('ewallet');
                  if (!editingId) setColor('#059669');
                }}
              >
                <Smartphone size={15} />
                <span>電子支付</span>
              </button>
            </div>

            <div className="card-form-grid">
              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">帳戶名稱 *</label>
                <input
                  className="modal-input"
                  placeholder={accType === 'bank' ? '例: 玉山薪轉、國泰世華、台新 Richart' : '例: LINE Pay、街口支付、悠遊付'}
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSave()}
                  autoFocus
                />
              </div>

              <div className="modal-field" style={{ margin: 0 }}>
                <label className="modal-label">銀行 / 備註 (選填)</label>
                <input
                  className="modal-input"
                  placeholder={accType === 'bank' ? '例: 末四碼 1234、薪轉戶' : '例: 綁定郵局、日常小額'}
                  value={institution}
                  onChange={e => setInstitution(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSave()}
                />
              </div>

              <div className="modal-field" style={{ margin: 0, gridColumn: '1 / -1' }}>
                <label className="modal-label">標籤顏色</label>
                <div className="color-picker-palette">
                  {ACCOUNT_COLORS.map(c => (
                    <button
                      key={c}
                      type="button"
                      className={`color-pick-circle ${color === c ? 'active' : ''}`}
                      style={{ backgroundColor: c }}
                      onClick={() => setColor(c)}
                    >
                      {color === c && <Check size={14} color="#fff" />}
                    </button>
                  ))}
                </div>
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
            <span>新增銀行帳戶 / 電子支付</span>
          </button>
        )}

        {/* Accounts List */}
        <div className="credit-cards-list">
          {(accounts || []).length === 0 ? (
            <div className="empty-state-box">
              <div style={{ fontSize: '2.5rem', marginBottom: '0.5rem' }}>🏦</div>
              <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>尚未建立銀行或電子支付帳戶</p>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                點擊上方按鈕新增，之後即可用於銀行轉帳支出、帳戶互轉與繳信用卡費
              </p>
            </div>
          ) : (
            <>
              {bankAccounts.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', paddingLeft: '0.2rem' }}>
                    🏦 銀行帳戶 ({bankAccounts.length})
                  </div>
                  {bankAccounts.map(renderAccountCard)}
                </div>
              )}

              {ewalletAccounts.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: bankAccounts.length > 0 ? '0.6rem' : 0 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', paddingLeft: '0.2rem' }}>
                    📱 電子支付 ({ewalletAccounts.length})
                  </div>
                  {ewalletAccounts.map(renderAccountCard)}
                </div>
              )}
            </>
          )}
        </div>

        </div>

        <div className="modal-sticky-footer">
          {(isAdding || editingId) ? (
            <div className="modal-btn-row" style={{ marginTop: 0 }}>
              <button type="button" className="modal-btn cancel" onClick={resetForm}>取消</button>
              <button type="button" className="modal-btn save" onClick={handleSave} disabled={!name.trim()}>
                {editingId ? '儲存修改' : '建立帳戶'}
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
