import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useExpense } from '../context/ExpenseContext';
import {
  X,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Trash2,
  ShieldCheck,
  AlertTriangle,
  Link2,
} from 'lucide-react';

const STORAGE_KEY_API_BASE = 'my_expense_api_base_url';

function getInitialApiBase() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_API_BASE);
    if (saved && saved.trim()) return saved.trim().replace(/\/+$/, '');
  } catch {
    // ignore storage error
  }
  const envBase = import.meta.env.VITE_API_BASE_URL;
  if (envBase && String(envBase).trim()) {
    return String(envBase).trim().replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && /\.vercel\.app$/i.test(window.location.hostname)) {
    return window.location.origin;
  }
  return '';
}

function normalizeApiBase(raw) {
  let trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  trimmed = trimmed.replace(/\/api(?:\/v1)?$/i, '');
  if (!/^https?:\/\//i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

function formatDateTime(ts) {
  if (!ts) return '尚未使用';
  try {
    return new Date(ts).toLocaleString('zh-TW', {
      timeZone: 'Asia/Taipei',
      hour12: false,
    });
  } catch {
    return String(ts);
  }
}

export default function ApiAccessModal({ isOpen, onClose }) {
  const { user } = useExpense();

  const [apiBaseInput, setApiBaseInput] = useState(getInitialApiBase);
  const [activeApiBase, setActiveApiBase] = useState(getInitialApiBase);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Server-reported token status (never contains plaintext token)
  const [tokenStatus, setTokenStatus] = useState(null); // { hasToken, tokenPrefix, createdAt, lastUsedAt }
  // Ephemeral one-time plaintext token shown ONLY right after creation (never stored in localStorage)
  const [newlyCreatedToken, setNewlyCreatedToken] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const [copiedBase, setCopiedBase] = useState(false);

  const fetchTokenStatus = useCallback(async (baseUrl) => {
    if (!baseUrl || !user) return;
    setLoadingStatus(true);
    setErrorMsg('');
    try {
      const idToken = await user.getIdToken();
      const resp = await fetch(`${baseUrl}/api/v1/token`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error?.message || `連線失敗（HTTP ${resp.status}）`);
      }
      setTokenStatus({
        hasToken: Boolean(data.hasToken),
        tokenPrefix: data.tokenPrefix || null,
        createdAt: data.createdAt || null,
        lastUsedAt: data.lastUsedAt || null,
      });
    } catch (err) {
      setTokenStatus(null);
      setErrorMsg(err?.message || '無法連線至 API 伺服器，請確認 Vercel 網址與環境變數設定。');
    } finally {
      setLoadingStatus(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isOpen) {
      // Clear ephemeral plaintext token whenever modal closes
      setNewlyCreatedToken('');
      setCopiedToken(false);
      setStatusMsg('');
      return;
    }
    if (activeApiBase && user) {
      fetchTokenStatus(activeApiBase);
    }
  }, [isOpen, activeApiBase, user, fetchTokenStatus]);

  if (!isOpen) return null;

  const handleSaveApiBase = async () => {
    const normalized = normalizeApiBase(apiBaseInput);
    setErrorMsg('');
    setStatusMsg('');
    setNewlyCreatedToken('');

    if (!normalized) {
      try {
        localStorage.removeItem(STORAGE_KEY_API_BASE);
      } catch {
        // ignore
      }
      setActiveApiBase('');
      setTokenStatus(null);
      return;
    }

    try {
      const parsed = new URL(normalized);
      const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
      if (parsed.protocol !== 'https:' && !isLocal) {
        setErrorMsg('API 基礎網址必須使用 https://（本機測試可使用 http://localhost）');
        return;
      }
    } catch {
      setErrorMsg('請輸入有效的網址格式，例如 https://my-expense-tracker.vercel.app');
      return;
    }

    try {
      localStorage.setItem(STORAGE_KEY_API_BASE, normalized);
    } catch {
      // ignore
    }
    setApiBaseInput(normalized);
    setActiveApiBase(normalized);
    await fetchTokenStatus(normalized);
  };

  const handleGenerateToken = async () => {
    if (!activeApiBase || !user) return;
    if (tokenStatus?.hasToken) {
      const ok = window.confirm('重新產生個人 Token 後，原本的舊 Token 會立即失效且無法復原，確定繼續嗎？');
      if (!ok) return;
    }

    setActionLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    setCopiedToken(false);
    try {
      const idToken = await user.getIdToken(true);
      const resp = await fetch(`${activeApiBase}/api/v1/token`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok || !data.token) {
        throw new Error(data?.error?.message || `產生 Token 失敗（HTTP ${resp.status}）`);
      }

      setNewlyCreatedToken(data.token);
      setTokenStatus({
        hasToken: true,
        tokenPrefix: data.tokenPrefix || null,
        createdAt: data.createdAt || Date.now(),
        lastUsedAt: null,
      });
      setStatusMsg('已產生新的個人 Token，請立即複製保存。');
    } catch (err) {
      setErrorMsg(err?.message || '產生 Token 時發生錯誤');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeToken = async () => {
    if (!activeApiBase || !user) return;
    const ok = window.confirm('確定要撤銷目前的個人 API Token 嗎？撤銷後所有使用此 Token 的連接器將立即收到 401 並失效。');
    if (!ok) return;

    setActionLoading(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const idToken = await user.getIdToken(true);
      const resp = await fetch(`${activeApiBase}/api/v1/token`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data?.error?.message || `撤銷失敗（HTTP ${resp.status}）`);
      }

      setNewlyCreatedToken('');
      setTokenStatus({
        hasToken: false,
        tokenPrefix: null,
        createdAt: null,
        lastUsedAt: null,
      });
      setStatusMsg('已撤銷個人 Token，舊 Token 已立即失效。');
    } catch (err) {
      setErrorMsg(err?.message || '撤銷 Token 時發生錯誤');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyText = async (text, which) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'token') {
        setCopiedToken(true);
        setTimeout(() => setCopiedToken(false), 2500);
      } else {
        setCopiedBase(true);
        setTimeout(() => setCopiedBase(false), 2000);
      }
    } catch {
      setErrorMsg('瀏覽器不支援自動複製，請手動選取並複製。');
    }
  };

  const modalContent = (
    <div className="modal-overlay" style={{ zIndex: 620 }} onClick={onClose}>
      <div className="modal-sheet api-access-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-sticky-header">
          <div className="panel-handle" />
          <div className="modal-header-row" style={{ marginBottom: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <KeyRound size={21} style={{ color: 'var(--accent-blue)' }} />
              <div className="modal-title" style={{ margin: 0 }}>API 存取與個人 Token</div>
            </div>
            <button type="button" className="icon-btn modal-close-btn" onClick={onClose} aria-label="關閉">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="modal-scroll-body">
          <p className="modal-sub-hint">
            提供給 AI 助理或自訂連接器使用的伺服器端 REST API。Token 驗證於 Vercel 伺服器端進行，資料庫僅保存 SHA-256 雜湊值，不存明文。
          </p>

          {/* Section 1: Vercel API Base URL */}
          <div className="api-section-card">
            <div className="api-section-title">
              <Link2 size={15} style={{ color: 'var(--accent-blue)' }} />
              <span>1. API 伺服器網址（Vercel 部署網址）</span>
            </div>
            <div className="api-base-row">
              <input
                type="url"
                className="modal-input"
                placeholder="例如：https://my-expense-tracker.vercel.app"
                value={apiBaseInput}
                onChange={(e) => setApiBaseInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSaveApiBase()}
              />
              <button
                type="button"
                className="btn-blue"
                style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
                onClick={handleSaveApiBase}
                disabled={loadingStatus}
              >
                {loadingStatus ? '連線中...' : '儲存連線'}
              </button>
            </div>
            {activeApiBase && (
              <div className="api-base-preview-row">
                <span className="api-base-preview-text">API 基礎網址：<code>{activeApiBase}/api/v1</code></span>
                <button
                  type="button"
                  className="api-inline-copy-btn"
                  onClick={() => handleCopyText(`${activeApiBase}/api/v1`, 'base')}
                >
                  {copiedBase ? <><Check size={13} /> 已複製</> : <><Copy size={13} /> 複製</>}
                </button>
              </div>
            )}
          </div>

          {/* Alerts */}
          {errorMsg && (
            <div className="backup-error-alert" style={{ marginBottom: '0.85rem' }}>
              <AlertTriangle size={17} style={{ flexShrink: 0 }} />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="backup-success-alert" style={{ marginBottom: '0.85rem' }}>
              <ShieldCheck size={17} style={{ flexShrink: 0 }} />
              <span>{statusMsg}</span>
            </div>
          )}

          {/* One-time Plaintext Token Display */}
          {newlyCreatedToken && (
            <div className="api-token-once-card">
              <div className="api-token-once-header">
                <AlertTriangle size={16} />
                <span>請立即複製保存！此 Token 僅顯示這一次</span>
              </div>
              <p className="api-token-once-desc">
                關閉此視窗或重新整理後將無法再次查看明文。請將以下 Token 填入 AI 助理連接器的 <code>Authorization: Bearer &lt;Token&gt;</code> 標頭中。
              </p>
              <div className="api-token-code-box">
                <code className="api-token-plaintext">{newlyCreatedToken}</code>
              </div>
              <button
                type="button"
                className="btn-blue"
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45rem' }}
                onClick={() => handleCopyText(newlyCreatedToken, 'token')}
              >
                {copiedToken ? <><Check size={16} /> 已複製到剪貼簿</> : <><Copy size={16} /> 複製個人 Token</>}
              </button>
            </div>
          )}

          {/* Section 2: Token Status & Actions */}
          <div className="api-section-card">
            <div className="api-section-title">
              <ShieldCheck size={15} style={{ color: 'var(--accent-blue)' }} />
              <span>2. 個人 API Token 狀態</span>
            </div>

            {!activeApiBase ? (
              <div className="api-empty-hint">
                請先於上方填入部署完成後的 Vercel 網址並點擊「儲存連線」，即可在此產生或撤銷個人 Token。
              </div>
            ) : loadingStatus ? (
              <div className="api-empty-hint">正在向伺服器確認 Token 狀態...</div>
            ) : tokenStatus ? (
              <>
                <div className="api-status-grid">
                  <div className="api-status-row">
                    <span className="api-status-label">目前狀態</span>
                    <span className={`api-status-pill ${tokenStatus.hasToken ? 'active' : 'inactive'}`}>
                      {tokenStatus.hasToken ? '已啟用' : '未產生'}
                    </span>
                  </div>
                  {tokenStatus.hasToken && (
                    <>
                      <div className="api-status-row">
                        <span className="api-status-label">Token 識別前綴</span>
                        <code className="api-prefix-code">{tokenStatus.tokenPrefix || 'exp_live_...'}</code>
                      </div>
                      <div className="api-status-row">
                        <span className="api-status-label">建立時間</span>
                        <span className="api-status-val tabular-nums">{formatDateTime(tokenStatus.createdAt)}</span>
                      </div>
                      <div className="api-status-row">
                        <span className="api-status-label">最近使用</span>
                        <span className="api-status-val tabular-nums">{formatDateTime(tokenStatus.lastUsedAt)}</span>
                      </div>
                    </>
                  )}
                </div>

                <div className="api-token-actions">
                  <button
                    type="button"
                    className="btn-blue"
                    style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                    onClick={handleGenerateToken}
                    disabled={actionLoading}
                  >
                    <RefreshCw size={15} />
                    <span>{tokenStatus.hasToken ? '重新產生 Token' : '產生個人 Token'}</span>
                  </button>

                  {tokenStatus.hasToken && (
                    <button
                      type="button"
                      className="api-revoke-btn"
                      onClick={handleRevokeToken}
                      disabled={actionLoading}
                    >
                      <Trash2 size={15} />
                      <span>撤銷 Token</span>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="api-empty-hint">
                尚未連線成功，請確認 Vercel 網址正確且已設定 Firebase 服務帳號環境變數。
              </div>
            )}
          </div>

          {/* Section 3: Quick Endpoint Reference */}
          <div className="api-section-card">
            <div className="api-section-title">
              <span>3. 可用 API 端點速覽</span>
            </div>
            <div className="api-endpoints-list">
              <div className="api-endpoint-item">
                <span className="api-method get">GET</span>
                <code>/api/v1/meta</code>
                <span className="api-endpoint-desc">可用分類（含子分類）與帳戶清單</span>
              </div>
              <div className="api-endpoint-item">
                <span className="api-method get">GET</span>
                <code>/api/v1/transactions?month=YYYY-MM</code>
                <span className="api-endpoint-desc">查詢某月明細與收支結餘總額</span>
              </div>
              <div className="api-endpoint-item">
                <span className="api-method post">POST</span>
                <code>/api/v1/transactions</code>
                <span className="api-endpoint-desc">新增收支／轉帳（支援 Idempotency-Key）</span>
              </div>
              <div className="api-endpoint-item">
                <span className="api-method post">POST</span>
                <code>/api/v1/investments</code>
                <span className="api-endpoint-desc">新增投資（金額模式與股數模式）</span>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-sticky-footer">
          <button type="button" className="modal-btn cancel" style={{ width: '100%' }} onClick={onClose}>
            關閉
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
