import { useState, useEffect, useMemo } from 'react';
import { useExpense } from './context/ExpenseContext';
import Login from './components/Login';
import BalanceHero from './components/BalanceHero';
import UpcomingRecurringCard from './components/UpcomingRecurringCard';
import TransactionList from './components/TransactionList';
import QuickAddPanel from './components/QuickAddPanel';
import EditModal from './components/EditModal';
import ChartPage from './components/Chart';
import AnalysisPage from './components/AnalysisPage';
import InvestmentPage from './components/investment/InvestmentPage';
import SettingsModal from './components/SettingsModal';
import { Home, BarChart2, FileText, TrendingUp, Plus, Check } from 'lucide-react';
import { formatAmount, formatTwdDollar, round2 } from './utils/formatters';
import { getCategoryIcon } from './utils/categories';
import { getCategoryColor } from './utils/categoryColors';
import { isInvestmentCategory } from './utils/monthlyReport';
import appLogo from './assets/logo.png';

const formatMoney = (n) => formatAmount(Math.abs(n));

const VALID_TABS = ['ledger', 'chart', 'analysis', 'investment'];

function getTabFromHash() {
  if (typeof window === 'undefined') return 'ledger';
  const rawHash = window.location.hash.replace(/^#\/?/, '').trim().toLowerCase();
  return VALID_TABS.includes(rawHash) ? rawHash : 'ledger';
}

function App() {
  const {
    user,
    authLoading,
    dataLoading,
    successAnim,
    filteredTransactions,
    categoryIcons,
    viewYear,
    viewMonth,
  } = useExpense();
  const [tab, setTab] = useState(() => getTabFromHash());
  const [showAdd, setShowAdd] = useState(false);
  const [showInvestmentAdd, setShowInvestmentAdd] = useState(false);
  const [editingTx, setEditingTx] = useState(null);

  // Top 3 consumption expense categories for current month (excluding transfers & investments)
  const topExpenseCategories = useMemo(() => {
    const expenses = (filteredTransactions || []).filter(
      t => t.type === 'expense' && !isInvestmentCategory(t.category)
    );
    const total = round2(expenses.reduce((sum, t) => sum + (Number(t.amount) || 0), 0));
    if (total <= 0) return { total: 0, items: [] };

    const map = {};
    expenses.forEach(t => {
      const cat = t.category || '未分類';
      map[cat] = round2((map[cat] || 0) + (Number(t.amount) || 0));
    });

    const items = Object.entries(map)
      .map(([category, amount]) => ({
        category,
        amount,
        percent: Math.round((amount / total) * 1000) / 10,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 3);

    return { total, items };
  }, [filteredTransactions]);

  // Smooth tab navigation using browser history (avoids page reload on mobile back/forward)
  const navigateToTab = (newTab) => {
    if (newTab === tab) return;
    setTab(newTab);
    window.history.pushState({ tab: newTab }, '', `#${newTab}`);
  };

  useEffect(() => {
    const currentTab = getTabFromHash();
    if (!window.history.state || window.history.state.tab !== currentTab) {
      window.history.replaceState({ tab: currentTab }, '', `#${currentTab}`);
    }

    const handlePopState = (e) => {
      const targetTab = e.state?.tab || getTabFromHash();
      setTab(targetTab);
      setShowAdd(false);
      setShowInvestmentAdd(false);
      setEditingTx(null);
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  if (authLoading) {
    return (
      <div className="app-shell">
        <div className="skeleton-page-wrap">
          <div className="skeleton-card skeleton-hero-box">
            <div className="skeleton-line w-35" />
            <div className="skeleton-line h-lg w-55" />
            <div className="skeleton-line w-45" />
          </div>
          <div className="skeleton-card skeleton-list-box">
            <div className="skeleton-line w-30" />
            {[1, 2, 3, 4].map(i => (
              <div key={i} className="skeleton-tx-row">
                <div className="skeleton-circle" />
                <div className="skeleton-tx-mid">
                  <div className="skeleton-line w-40" />
                  <div className="skeleton-line w-60" />
                </div>
                <div className="skeleton-line w-20" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!user) return <Login />;

  return (
    <div className="app-shell">
      {/* ── Top App Bar ── */}
      <header className="app-bar">
        <div className="app-bar-left">
          <img src={appLogo} alt="Logo" className="app-bar-logo-img" />
          <span className="app-bar-title">我的記帳本</span>
        </div>


        {/* Desktop Navigation Tabs */}
        <nav className="desktop-nav-tabs">
          <button
            className={`desktop-tab ${tab === 'ledger' ? 'active' : ''}`}
            onClick={() => navigateToTab('ledger')}
          >
            <Home size={18} />
            <span>首頁</span>
          </button>
          <button
            className={`desktop-tab ${tab === 'chart' ? 'active' : ''}`}
            onClick={() => navigateToTab('chart')}
          >
            <BarChart2 size={18} />
            <span>統計圖表</span>
          </button>
          <button
            className={`desktop-tab ${tab === 'analysis' ? 'active' : ''}`}
            onClick={() => navigateToTab('analysis')}
          >
            <FileText size={18} />
            <span>分析預算</span>
          </button>
          <button
            className={`desktop-tab ${tab === 'investment' ? 'active' : ''}`}
            onClick={() => navigateToTab('investment')}
          >
            <TrendingUp size={18} />
            <span>投資理財</span>
          </button>
        </nav>

        {/* Right action group */}
        <div className="app-bar-right">
          {tab === 'investment' ? (
            <button
              className="desktop-add-btn"
              onClick={() => setShowInvestmentAdd(true)}
              title="新增投資紀錄"
            >
              <Plus size={18} />
              <span>投資</span>
            </button>
          ) : (
            <button
              className="desktop-add-btn"
              onClick={() => setShowAdd(true)}
              title="新增記帳"
            >
              <Plus size={18} />
              <span>記帳</span>
            </button>
          )}
          <SettingsModal />
        </div>
      </header>

      {/* ── Scrollable Body ── */}
      <main className="app-body">
        {dataLoading ? (
          <div className="ledger-layout skeleton-ledger-layout" aria-label="資料載入中">
            <aside className="ledger-summary-col">
              <div className="desktop-card skeleton-card skeleton-hero-box">
                <div className="skeleton-row-between">
                  <div className="skeleton-line w-35" />
                  <div className="skeleton-line w-30" />
                </div>
                <div className="skeleton-line h-lg w-60" style={{ margin: '0.85rem auto' }} />
                <div className="skeleton-row-center">
                  <div className="skeleton-line w-30" />
                  <div className="skeleton-line w-30" />
                </div>
              </div>
              <div className="desktop-card skeleton-card desktop-only">
                <div className="skeleton-line w-45" style={{ marginBottom: '0.85rem' }} />
                {[1, 2, 3].map(i => (
                  <div key={i} className="skeleton-top-cat-row">
                    <div className="skeleton-row-between">
                      <div className="skeleton-line w-40" />
                      <div className="skeleton-line w-25" />
                    </div>
                    <div className="skeleton-bar" />
                  </div>
                ))}
              </div>
            </aside>
            <section className="ledger-tx-col">
              <div className="desktop-card tx-card skeleton-card">
                <div className="skeleton-line h-md w-100" style={{ marginBottom: '0.75rem' }} />
                <div className="skeleton-tabs-row">
                  <div className="skeleton-pill" />
                  <div className="skeleton-pill" />
                  <div className="skeleton-pill" />
                  <div className="skeleton-pill" />
                </div>
                {[1, 2, 3, 4, 5, 6].map(i => (
                  <div key={i} className="skeleton-tx-row">
                    <div className="skeleton-circle" />
                    <div className="skeleton-tx-mid">
                      <div className="skeleton-line w-35" />
                      <div className="skeleton-line w-60" />
                    </div>
                    <div className="skeleton-line w-20" />
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : tab === 'ledger' ? (
          <div className="ledger-layout">
            <aside className="ledger-summary-col">
              <div className="desktop-card hero-card">
                <BalanceHero />
              </div>
              <UpcomingRecurringCard />
              <div className="desktop-card top-expense-card desktop-only">
                <div className="top-expense-header">
                  <span className="prompt-title" style={{ marginBottom: 0 }}>本月支出分類前三名</span>
                  <span className="top-expense-period tabular-nums">{viewYear} 年 {viewMonth + 1} 月</span>
                </div>
                {topExpenseCategories.items.length === 0 ? (
                  <div className="top-expense-empty">本月尚無消費支出紀錄</div>
                ) : (
                  <div className="top-expense-list">
                    {topExpenseCategories.items.map((item, idx) => {
                      const catColor = getCategoryColor(item.category, idx);
                      const rankLabels = ['第 1 名', '第 2 名', '第 3 名'];
                      const rankClasses = ['rank-gold', 'rank-silver', 'rank-bronze'];
                      return (
                        <div key={item.category} className={`top-expense-item ${rankClasses[idx] || ''}`}>
                          <div className="top-expense-row">
                            <div className="top-expense-left">
                              <span className="top-expense-icon">{getCategoryIcon(item.category, categoryIcons)}</span>
                              <div className="top-expense-name-col">
                                <span className="top-expense-name" title={item.category}>{item.category}</span>
                                <span className="top-expense-rank">{rankLabels[idx]}</span>
                              </div>
                            </div>
                            <div className="top-expense-right">
                              <span className="top-expense-amt tabular-nums num-neg">-{formatTwdDollar(item.amount)}</span>
                              <span className="top-expense-pct tabular-nums">{item.percent}%</span>
                            </div>
                          </div>
                          <div className="top-expense-bar-track">
                            <div
                              className="top-expense-bar-fill"
                              style={{ width: `${Math.min(100, item.percent)}%`, backgroundColor: catColor }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </aside>
            <section className="ledger-tx-col">
              <div className="desktop-card tx-card">
                <TransactionList onEdit={(tx) => setEditingTx(tx)} />
              </div>
            </section>
          </div>
        ) : tab === 'chart' ? (
          <div className="chart-layout">
            <div className="desktop-card hero-card chart-hero-card">
              <BalanceHero />
            </div>
            <div className="chart-content-area">
              <ChartPage />
            </div>
          </div>
        ) : tab === 'analysis' ? (
          <div className="analysis-layout">
            <AnalysisPage />
          </div>
        ) : (
          <div className="investment-layout">
            <InvestmentPage
              externalOpenAdd={showInvestmentAdd}
              onCloseExternalAdd={() => setShowInvestmentAdd(false)}
            />
          </div>
        )}
      </main>

      {/* ── Mobile Bottom Navigation (Hidden on Desktop) ── */}
      <nav className="bottom-nav mobile-only">
        <button className={`nav-tab ${tab === 'ledger' ? 'active' : ''}`} onClick={() => navigateToTab('ledger')}>
          <Home size={19} />
          <span>首頁</span>
        </button>

        <button className={`nav-tab ${tab === 'chart' ? 'active' : ''}`} onClick={() => navigateToTab('chart')}>
          <BarChart2 size={19} />
          <span>圖表</span>
        </button>

        {/* FAB-style Add button */}
        <button
          onClick={() => {
            if (tab === 'investment') {
              setShowInvestmentAdd(true);
            } else {
              setShowAdd(true);
            }
          }}
          className="mobile-fab-btn"
          aria-label={tab === 'investment' ? '新增投資紀錄' : '新增記帳'}
        >
          <Plus size={26} />
        </button>

        <button className={`nav-tab ${tab === 'analysis' ? 'active' : ''}`} onClick={() => navigateToTab('analysis')}>
          <FileText size={19} />
          <span>報告</span>
        </button>

        <button className={`nav-tab ${tab === 'investment' ? 'active' : ''}`} onClick={() => navigateToTab('investment')}>
          <TrendingUp size={19} />
          <span>投資</span>
        </button>
      </nav>

      {/* ── Micro-animation Success Toast ── */}
      {successAnim && (
        <div className="success-toast-banner" key={successAnim.key}>
          <div className="success-toast-icon-wrapper">
            <Check size={17} strokeWidth={3} />
          </div>
          <div className="success-toast-text">
            <span className="success-toast-title">
              {successAnim.type === 'transfer' ? '轉帳已記錄！' : '記帳成功！'}
            </span>
            <span className="success-toast-sub">
              {successAnim.category} · {successAnim.type === 'expense' ? '-' : successAnim.type === 'income' ? '+' : ''}NT$ {formatMoney(successAnim.amount)}
            </span>
          </div>
        </div>
      )}

      {/* ── Overlays ── */}
      {showAdd && <QuickAddPanel onClose={() => setShowAdd(false)} />}
      {editingTx && <EditModal transaction={editingTx} onClose={() => setEditingTx(null)} />}
    </div>
  );
}

export default App;
