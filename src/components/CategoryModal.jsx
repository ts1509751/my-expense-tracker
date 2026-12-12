import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useExpense } from '../context/ExpenseContext';
import { getCategoryIcon, POPULAR_ICONS, formatSubCategoryKey, getCategoryType } from '../utils/categories';
import { X, Edit2, Plus, Smile, Check, ArrowLeft, EyeOff, Eye, ChevronDown, ChevronRight } from 'lucide-react';

export default function CategoryModal({ isOpen, onClose }) {
  const {
    categories,
    categoryIcons,
    subCategories,
    disabledCategories,
    categoryTypes,
    addCategory,
    updateCategory,
    addSubCategory,
    updateSubCategory,
    toggleDisableCategory,
  } = useExpense();

  // State for creating new top-level category
  const [isAdding, setIsAdding] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('📌');
  const [newCatType, setNewCatType] = useState('expense');
  const [showNewIconPicker, setShowNewIconPicker] = useState(false);

  // State for editing existing top-level category
  const [editingCat, setEditingCat] = useState(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('📌');
  const [editType, setEditType] = useState('expense');
  const [showEditIconPicker, setShowEditIconPicker] = useState(false);

  // Subcategory states
  const [expandedParents, setExpandedParents] = useState({});
  const [addingSubFor, setAddingSubFor] = useState(null);
  const [newSubName, setNewSubName] = useState('');
  const [editingSub, setEditingSub] = useState(null); // { parent, oldName }
  const [editSubName, setEditSubName] = useState('');

  if (!isOpen) return null;

  const isDisabled = (key) => (disabledCategories || []).includes(key);

  const toggleExpand = (cat) => {
    setExpandedParents(prev => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleStartEdit = (cat) => {
    setEditingCat(cat);
    setEditName(cat);
    setEditIcon(getCategoryIcon(cat, categoryIcons));
    setEditType(getCategoryType(cat, categoryTypes));
    setShowEditIconPicker(false);
  };

  const handleSaveEdit = async () => {
    if (!editName.trim()) return;
    await updateCategory(editingCat, editName.trim(), editIcon, editType);
    setEditingCat(null);
  };

  const handleCreate = async () => {
    if (!newCatName.trim()) return;
    await addCategory(newCatName.trim(), newCatIcon, newCatType);
    setNewCatName('');
    setNewCatIcon('📌');
    setNewCatType('expense');
    setIsAdding(false);
    setShowNewIconPicker(false);
  };

  const handleCreateSub = async (parentCat) => {
    if (!newSubName.trim()) return;
    await addSubCategory(parentCat, newSubName.trim());
    setNewSubName('');
    setAddingSubFor(null);
    setExpandedParents(prev => ({ ...prev, [parentCat]: true }));
  };

  const handleSaveSubEdit = async () => {
    if (!editingSub || !editSubName.trim()) return;
    await updateSubCategory(editingSub.parent, editingSub.oldName, editSubName.trim());
    setEditingSub(null);
    setEditSubName('');
  };

  const modalContent = (
    <div className="modal-overlay" style={{ zIndex: 620 }} onClick={onClose}>
      <div className="modal-sheet category-manage-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-sticky-header">
          <div className="panel-handle" />
          {/* Header */}
          <div className="modal-header-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontSize: '1.2rem' }}>🏷️</span>
              <div className="modal-title" style={{ margin: 0 }}>分類與子分類管理</div>
            </div>
            <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="關閉">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">
          <p className="modal-sub-hint">
            支援新增、改名、停用分類與建立子分類（如「生活 &gt; 生活用品」）。停用的分類不會刪除，舊紀錄仍會正常顯示原名稱。
          </p>

        {/* Add new category accordion */}
        {!isAdding ? (
          <button
            type="button"
            className="add-item-action-btn"
            onClick={() => setIsAdding(true)}
          >
            <Plus size={16} />
            <span>新增自訂主分類</span>
          </button>
        ) : (
          <div className="editor-card new-cat-editor">
            <div className="editor-header">
              <span className="editor-title">✨ 新增主分類</span>
              <button
                type="button"
                className="btn-ghost"
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.8rem' }}
                onClick={() => { setIsAdding(false); setShowNewIconPicker(false); }}
              >
                取消
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginBottom: '0.6rem' }}>
              <button
                type="button"
                className={`type-btn ${newCatType === 'expense' ? 'active-expense' : ''}`}
                style={{ padding: '0.4rem' }}
                onClick={() => setNewCatType('expense')}
              >
                💸 支出分類
              </button>
              <button
                type="button"
                className={`type-btn ${newCatType === 'income' ? 'active-income' : ''}`}
                style={{ padding: '0.4rem' }}
                onClick={() => setNewCatType('income')}
              >
                💵 收入分類
              </button>
            </div>

            <div className="cat-form-row">
              <button
                type="button"
                className="icon-select-trigger"
                onClick={() => setShowNewIconPicker(!showNewIconPicker)}
                title="點擊選擇圖示"
              >
                <span className="trigger-emoji">{newCatIcon}</span>
                <span className="trigger-label">選圖示 ▾</span>
              </button>
              <input
                className="modal-input"
                style={{ flex: 1 }}
                placeholder="分類名稱 (例: 咖啡、寵物、健身)"
                value={newCatName}
                onChange={e => setNewCatName(e.target.value)}
                autoFocus
                onKeyDown={e => e.key === 'Enter' && handleCreate()}
              />
              <button className="btn-blue" onClick={handleCreate} disabled={!newCatName.trim()}>
                新增
              </button>
            </div>

            {showNewIconPicker && (
              <div className="emoji-picker-container" style={{ marginTop: '0.6rem' }}>
                <div className="emoji-picker-title">
                  <Smile size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                  選擇分類圖示：
                </div>
                <div className="emoji-picker-grid">
                  {POPULAR_ICONS.map(icon => (
                    <button
                      key={icon}
                      type="button"
                      className={`emoji-pick-btn ${newCatIcon === icon ? 'active' : ''}`}
                      onClick={() => { setNewCatIcon(icon); setShowNewIconPicker(false); }}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Existing Categories List */}
        <div className="cat-manage-list">
          {categories.map(cat => {
            const currentIcon = getCategoryIcon(cat, categoryIcons);
            const catType = getCategoryType(cat, categoryTypes);
            const isThisEditing = editingCat === cat;
            const catDisabled = isDisabled(cat);
            const subs = Array.isArray(subCategories?.[cat]) ? subCategories[cat] : [];
            const isExpanded = expandedParents[cat] || subs.length > 0 || addingSubFor === cat;

            return (
              <div key={cat} className={`cat-manage-card ${isThisEditing ? 'editing' : ''} ${catDisabled ? 'cat-disabled' : ''}`}>
                {isThisEditing ? (
                  <div className="cat-inline-edit-box">
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.45rem', marginBottom: '0.5rem', width: '100%' }}>
                      <button
                        type="button"
                        className={`type-btn ${editType === 'expense' ? 'active-expense' : ''}`}
                        style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                        onClick={() => setEditType('expense')}
                      >
                        💸 支出分類
                      </button>
                      <button
                        type="button"
                        className={`type-btn ${editType === 'income' ? 'active-income' : ''}`}
                        style={{ padding: '0.35rem', fontSize: '0.8rem' }}
                        onClick={() => setEditType('income')}
                      >
                        💵 收入分類
                      </button>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', width: '100%' }}>
                      <button
                        type="button"
                        className="icon-select-trigger"
                        onClick={() => setShowEditIconPicker(!showEditIconPicker)}
                        title="更換圖示"
                      >
                        <span className="trigger-emoji">{editIcon}</span>
                        <span className="trigger-label">換圖示 ▾</span>
                      </button>
                      <input
                        className="modal-input"
                        style={{ flex: 1 }}
                        value={editName}
                        onChange={e => setEditName(e.target.value)}
                        placeholder="分類名稱"
                        onKeyDown={e => e.key === 'Enter' && handleSaveEdit()}
                      />
                      <button className="btn-blue" onClick={handleSaveEdit} title="儲存">
                        <Check size={16} />
                      </button>
                      <button className="btn-ghost" onClick={() => setEditingCat(null)} title="取消">
                        <ArrowLeft size={16} />
                      </button>
                    </div>

                    {showEditIconPicker && (
                      <div className="emoji-picker-container" style={{ marginTop: '0.6rem', width: '100%' }}>
                        <div className="emoji-picker-title">
                          <Smile size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: '4px' }} />
                          點選新圖示：
                        </div>
                        <div className="emoji-picker-grid">
                          {POPULAR_ICONS.map(icon => (
                            <button
                              key={icon}
                              type="button"
                              className={`emoji-pick-btn ${editIcon === icon ? 'active' : ''}`}
                              onClick={() => { setEditIcon(icon); setShowEditIconPicker(false); }}
                            >
                              {icon}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="cat-row-display">
                      <div className="cat-row-left" onClick={() => toggleExpand(cat)} style={{ cursor: 'pointer' }}>
                        <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center' }}>
                          {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </span>
                        <span className="cat-display-icon">{currentIcon}</span>
                        <span className="cat-display-name">{cat}</span>
                        <span className={`cat-type-pill ${catType}`}>
                          {catType === 'income' ? '收入' : '支出'}
                        </span>
                        {catDisabled && <span className="cat-disabled-badge">已停用</span>}
                        {subs.length > 0 && (
                          <span className="cat-sub-count-badge">{subs.length} 子分類</span>
                        )}
                      </div>
                      <div className="cat-row-actions">
                        <button
                          type="button"
                          className="cat-action-btn sub-add"
                          onClick={() => {
                            setAddingSubFor(addingSubFor === cat ? null : cat);
                            setNewSubName('');
                            setExpandedParents(prev => ({ ...prev, [cat]: true }));
                          }}
                          title="新增子分類"
                        >
                          <Plus size={13} />
                          <span>子分類</span>
                        </button>
                        <button
                          type="button"
                          className="cat-action-btn edit"
                          onClick={() => handleStartEdit(cat)}
                          title="修改圖示或名稱"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          className={`cat-action-btn ${catDisabled ? 'enable' : 'disable'}`}
                          onClick={() => toggleDisableCategory(cat)}
                          title={catDisabled ? '重新啟用此分類' : '停用此分類（不刪除舊紀錄）'}
                        >
                          {catDisabled ? <Eye size={13} /> : <EyeOff size={13} />}
                          <span>{catDisabled ? '啟用' : '停用'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Subcategories section */}
                    {isExpanded && (subs.length > 0 || addingSubFor === cat) && (
                      <div className="subcat-manage-area">
                        {subs.map(sub => {
                          const fullKey = formatSubCategoryKey(cat, sub);
                          const subDisabled = isDisabled(fullKey);
                          const isEditingThisSub = editingSub && editingSub.parent === cat && editingSub.oldName === sub;

                          return (
                            <div key={fullKey} className={`subcat-row ${subDisabled ? 'cat-disabled' : ''}`}>
                              {isEditingThisSub ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', width: '100%' }}>
                                  <input
                                    className="modal-input"
                                    style={{ flex: 1, padding: '0.35rem 0.6rem', fontSize: '0.84rem' }}
                                    value={editSubName}
                                    onChange={e => setEditSubName(e.target.value)}
                                    onKeyDown={e => e.key === 'Enter' && handleSaveSubEdit()}
                                    autoFocus
                                  />
                                  <button type="button" className="btn-blue" style={{ padding: '0.35rem 0.55rem' }} onClick={handleSaveSubEdit}>
                                    <Check size={14} />
                                  </button>
                                  <button type="button" className="btn-ghost" style={{ padding: '0.35rem 0.55rem' }} onClick={() => setEditingSub(null)}>
                                    <ArrowLeft size={14} />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="subcat-label-wrap">
                                    <span className="subcat-branch">└</span>
                                    <span className="subcat-name">{cat} &gt; {sub}</span>
                                    {subDisabled && <span className="cat-disabled-badge">已停用</span>}
                                  </div>
                                  <div className="cat-row-actions">
                                    <button
                                      type="button"
                                      className="cat-action-btn edit"
                                      style={{ padding: '0.22rem 0.45rem' }}
                                      onClick={() => {
                                        setEditingSub({ parent: cat, oldName: sub });
                                        setEditSubName(sub);
                                      }}
                                      title="改名子分類"
                                    >
                                      <Edit2 size={12} />
                                    </button>
                                    <button
                                      type="button"
                                      className={`cat-action-btn ${subDisabled ? 'enable' : 'disable'}`}
                                      style={{ padding: '0.24rem 0.55rem', fontSize: '0.75rem' }}
                                      onClick={() => toggleDisableCategory(fullKey)}
                                      title={subDisabled ? '重新啟用子分類' : '停用子分類（保留舊紀錄）'}
                                    >
                                      {subDisabled ? '啟用' : '停用'}
                                    </button>
                                  </div>
                                </>
                              )}
                            </div>
                          );
                        })}

                        {addingSubFor === cat && (
                          <div className="subcat-add-row">
                            <input
                              className="modal-input"
                              style={{ flex: 1, padding: '0.4rem 0.65rem', fontSize: '0.84rem' }}
                              placeholder={`在「${cat}」下新增子分類 (例: 生活用品、電信費)`}
                              value={newSubName}
                              onChange={e => setNewSubName(e.target.value)}
                              onKeyDown={e => e.key === 'Enter' && handleCreateSub(cat)}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="btn-blue"
                              style={{ padding: '0.4rem 0.7rem', fontSize: '0.82rem' }}
                              onClick={() => handleCreateSub(cat)}
                              disabled={!newSubName.trim()}
                            >
                              新增
                            </button>
                            <button
                              type="button"
                              className="btn-ghost"
                              style={{ padding: '0.4rem 0.6rem', fontSize: '0.82rem' }}
                              onClick={() => setAddingSubFor(null)}
                            >
                              取消
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        </div>

        <div className="modal-sticky-footer">
          <button type="button" className="modal-btn cancel" style={{ width: '100%' }} onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
