import { useState, useMemo } from 'react';
import { useInvestment } from '../../context/InvestmentContext';
import InvestmentModal from './InvestmentModal';
import InvestmentAccountModal from './InvestmentAccountModal';
import DcaPlanModal from './DcaPlanModal';
import InvestmentCharts from './InvestmentCharts';
import { Edit2, Trash2, Layers, History, PieChart as PieChartIcon, ArrowDownRight, ArrowUpRight, Search, X, ChevronRight, Briefcase, Calendar } from 'lucide-react';
import {
  round2,
  formatAmount,
  formatFixed2,
  formatCurrency,
  formatCurrencyRounded,
  formatShares,
  resolveInvestmentAmounts,
} from '../../utils/formatters';

// Normalize query: full-width to half-width, lowercase, trim
function normalizeQuery(str) {
  if (!str) return '';
  return String(str)
    .replace(/[\uFF10-\uFF19]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF21-\uFF3A]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[\uFF41-\uFF5A]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .trim()
    .toLowerCase();
}

export default function InvestmentPage({ externalOpenAdd, onCloseExternalAdd }) {
  const {
    investments,
    activeInvestments,
    loading,
    holdings,
    totalCostBasis,
    totalRealizedPnL,
    totalUsdCostUnconverted,
    totalUsdRealizedPnLUnconverted,
    deleteInvestment,
    investmentAccounts,
    selectedAccountId,
    setSelectedAccountId,
    accountStatsMap,
    dcaPlans,
  } = useInvestment();

  const plans = Array.isArray(dcaPlans) ? dcaPlans : [];
  const accounts = Array.isArray(investmentAccounts) ? investmentAccounts : [];

  const resolveAccountName = (tx) => {
    const matched = accounts.find(a => a.id === (tx.accountId || 'default'));
    return matched?.name || tx.accountName || '預設主帳戶';
  };

  const [activeTab, setActiveTab] = useState('holdings'); // 'holdings' | 'history' | 'charts'
  const [showModal, setShowModal] = useState(false);
  const [editingTx, setEditingTx] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Submodals
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [showDcaModal, setShowDcaModal] = useState(false);

  const isModalOpen = showModal || Boolean(externalOpenAdd);

  const handleClose = () => {
    setShowModal(false);
    setEditingTx(null);
    if (onCloseExternalAdd) onCloseExternalAdd();
  };

  const handleEdit = (tx) => {
    setEditingTx(tx);
    setShowModal(true);
  };

  // Quick DCA buy action from DCA plan modal
  const handleQuickDcaBuy = (plan) => {
    setEditingTx({
      action: 'buy',
      assetType: plan.assetType || 'stock',
      symbol: plan.symbol,
      accountId: plan.accountId,
      accountName: plan.accountName,
      fixedAmount: plan.fixedAmount,
      isDCA: true,
      notes: `定期定額約定扣款 (約定 NT$${plan.fixedAmount})`,
    });
    setShowModal(true);
  };

  // Switch to history tab and filter by stock symbol
  const handleViewStockHistory = (sym) => {
    setSearchQuery(sym);
    setActiveTab('history');
  };

  // Filter open holdings (currently holding shares > 0 OR tracked via amount mode with cost > 0)
  const openHoldings = holdings.filter(h => h.currentShares > 0 || h.totalCost > 0);
  const closedHoldings = holdings.filter(h => h.currentShares === 0 && h.totalCost === 0 && h.sellCount > 0);

  // Extract all unique stock symbols from active investments
  const allSymbols = useMemo(() => {
    const set = new Set();
    activeInvestments.forEach(tx => {
      if (tx.symbol) set.add(tx.symbol);
    });
    return Array.from(set);
  }, [activeInvestments]);

  // Filter investments by search query (symbol, notes, accountName, currency, or dca)
  const normalizedSearch = normalizeQuery(searchQuery);
  const filteredInvestments = useMemo(() => {
    if (!normalizedSearch) return activeInvestments;
    return activeInvestments.filter(tx => {
      const sym = normalizeQuery(tx.symbol || '');
      const notes = normalizeQuery(tx.notes || '');
      const accName = normalizeQuery(resolveAccountName(tx));
      const curTag = normalizeQuery(tx.currency === 'USD' ? 'usd 美金 美元' : 'twd 台幣');
      const dcaTag = tx.isDCA ? '定期定額 dca' : '單筆';
      return sym.includes(normalizedSearch) || notes.includes(normalizedSearch) || accName.includes(normalizedSearch) || dcaTag.includes(normalizedSearch) || curTag.includes(normalizedSearch);
    });
  }, [activeInvestments, normalizedSearch, accounts]);

  // Compute breakdown metrics for queried stock
  const summaryStats = useMemo(() => {
    if (!normalizedSearch || filteredInvestments.length === 0) return null;

    let buyShares = 0;
    let buyAmount = 0;
    let buyTurnover = 0;
    let sellShares = 0;
    let sellAmount = 0;
    let totalFees = 0;
    let totalTaxes = 0;
    const currencies = new Set();

    filteredInvestments.forEach(tx => {
      const cur = tx.currency || 'TWD';
      currencies.add(cur);
      const { turnover, totalAmount: resolvedTotal, fee, tax, shares } = resolveInvestmentAmounts(tx);
      totalFees = round2(totalFees + fee);
      totalTaxes = round2(totalTaxes + tax);

      if (tx.action === 'buy') {
        buyShares += shares;
        buyTurnover = round2(buyTurnover + turnover);
        buyAmount = round2(buyAmount + resolvedTotal);
      } else if (tx.action === 'sell') {
        sellShares += shares;
        sellAmount = round2(sellAmount + resolvedTotal);
      }
    });

    const summaryCurrency = currencies.size === 1 ? Array.from(currencies)[0] : 'TWD';
    const remainingShares = Math.max(0, Math.round(((buyShares - sellShares) + Number.EPSILON) * 1000000) / 1000000);

    // Look for matching holding for realized PnL, cost & unified average cost (including fees)
    const matchedHolding = holdings.find(h =>
      normalizeQuery(h.symbol).includes(normalizedSearch) ||
      normalizedSearch.includes(normalizeQuery(h.symbol))
    );

    // Unified average cost (including fees) matching the holding card calculation
    const avgCostWithFee = matchedHolding && matchedHolding.currentShares > 0
      ? matchedHolding.avgPrice
      : (buyShares > 0 ? (buyAmount / buyShares) : 0);

    const estimatedHoldingCost = matchedHolding
      ? matchedHolding.totalCost
      : (remainingShares > 0 ? round2(avgCostWithFee * remainingShares) : Math.max(0, round2(buyAmount - sellAmount)));

    return {
      currency: summaryCurrency,
      buyShares,
      buyAmount: round2(buyAmount),
      buyTurnover: round2(buyTurnover),
      avgBuyPrice: avgCostWithFee,
      sellShares,
      sellAmount: round2(sellAmount),
      remainingShares,
      estimatedHoldingCost,
      totalFees: round2(totalFees),
      totalTaxes: round2(totalTaxes),
      realizedPnL: matchedHolding ? matchedHolding.realizedPnL : null,
      matchedHolding,
    };
  }, [filteredInvestments, normalizedSearch, holdings]);

  if (loading) {
    return (
      <div className="investment-page-container" aria-label="載入投資資料中">
        <div className="skeleton-tabs-row" style={{ marginBottom: 0 }}>
          <div className="skeleton-pill" style={{ maxWidth: 110 }} />
          <div className="skeleton-pill" style={{ maxWidth: 130 }} />
          <div className="skeleton-pill" style={{ maxWidth: 120 }} />
        </div>
        <div className="investment-hero-grid">
          {[1, 2].map(i => (
            <div key={i} className="desktop-card skeleton-card">
              <div className="skeleton-row-between">
                <div className="skeleton-line w-40" />
                <div className="skeleton-line w-25" />
              </div>
              <div className="skeleton-line h-lg w-55" style={{ margin: '0.75rem 0 0.5rem' }} />
              <div className="skeleton-line w-35" />
            </div>
          ))}
        </div>
        <div className="holdings-cards-grid">
          {[1, 2, 3].map(i => (
            <div key={i} className="desktop-card skeleton-card">
              <div className="skeleton-row-between" style={{ marginBottom: '0.85rem' }}>
                <div style={{ flex: 1 }}>
                  <div className="skeleton-line w-55" style={{ marginBottom: '0.4rem' }} />
                  <div className="skeleton-line w-35" />
                </div>
                <div className="skeleton-line w-25" />
              </div>
              <div className="skeleton-block-lg" />
              <div className="skeleton-line w-100" style={{ marginTop: '0.75rem', height: 32 }} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="investment-page-container">
      {/* ── Sub-Account Filter Bar & DCA Tool Buttons ── */}
      <div className="inv-subaccount-bar">
        <div className="inv-subaccount-scroll">
          <button
            type="button"
            className={`inv-account-pill ${selectedAccountId === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedAccountId('all')}
          >
            <span className="inv-pill-name">全部帳戶</span>
            <span className="inv-pill-count">({investments.length})</span>
          </button>

          {accounts.map(acc => {
            const isSelected = selectedAccountId === acc.id;
            const stats = accountStatsMap[acc.id] || { txCount: 0 };
            return (
              <button
                key={acc.id}
                type="button"
                className={`inv-account-pill ${isSelected ? 'active' : ''}`}
                style={{ '--acc-color': acc.color || '#2563eb' }}
                onClick={() => setSelectedAccountId(acc.id)}
              >
                <span className="inv-pill-dot" style={{ backgroundColor: acc.color || '#2563eb' }} />
                <span className="inv-pill-name">{acc.name}</span>
                <span className="inv-pill-count">({stats.txCount})</span>
              </button>
            );
          })}
        </div>

        <div className="inv-subaccount-actions">
          <button
            type="button"
            className="inv-top-tool-btn"
            onClick={() => setShowDcaModal(true)}
            title="定期定額存股計劃"
          >
            <Calendar size={14} />
            <span className="tool-btn-text">定期定額</span>
            {plans.filter(p => p && p.active !== false).length > 0 && (
              <span className="tool-btn-badge">{plans.filter(p => p && p.active !== false).length}</span>
            )}
          </button>

          <button
            type="button"
            className="inv-top-tool-btn"
            onClick={() => setShowAccountModal(true)}
            title="管理投資分帳戶"
          >
            <Briefcase size={14} />
            <span className="tool-btn-text">分帳戶管理</span>
          </button>
        </div>
      </div>

      {/* ── Top Portfolio Overview Cards ── */}
      <div className="investment-hero-grid">
        <div className="desktop-card investment-hero-card">
          <div className="inv-hero-header">
            <span className="inv-hero-label">目前持股總成本</span>
            <span className="inv-badge-blue">
              {selectedAccountId === 'all' ? '全部庫存' : accounts.find(a => a.id === selectedAccountId)?.name || '分帳戶庫存'}
            </span>
          </div>
          <div className="inv-hero-val tabular-nums">{formatCurrencyRounded(totalCostBasis, 'TWD')}</div>
          {totalUsdCostUnconverted > 0 && (
            <div className="tabular-nums" style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--accent-blue)', marginTop: '0.15rem' }}>
              + {formatCurrencyRounded(totalUsdCostUnconverted, 'USD')} <span style={{ fontWeight: 500, fontSize: '0.75rem', color: 'var(--text-muted)' }}>(未填匯率)</span>
            </div>
          )}
          <div className="inv-hero-sub">共持有 {openHoldings.length} 檔標的</div>
        </div>

        <div className="desktop-card investment-hero-card">
          <div className="inv-hero-header">
            <span className="inv-hero-label">累計已實現損益</span>
            <span className={totalRealizedPnL > 0 ? 'inv-badge-green' : totalRealizedPnL < 0 ? 'inv-badge-red' : 'inv-badge-blue'}>
              {totalRealizedPnL > 0 ? '獲利結算' : totalRealizedPnL < 0 ? '虧損結算' : '損益兩平'}
            </span>
          </div>
          <div className={`inv-hero-val tabular-nums ${totalRealizedPnL > 0 ? 'num-pos' : totalRealizedPnL < 0 ? 'num-neg' : ''}`}>
            {Math.round(totalRealizedPnL) > 0 ? '+' : ''}{formatCurrencyRounded(totalRealizedPnL, 'TWD')}
          </div>
          {totalUsdRealizedPnLUnconverted !== 0 && (
            <div className={`tabular-nums ${totalUsdRealizedPnLUnconverted > 0 ? 'num-pos' : totalUsdRealizedPnLUnconverted < 0 ? 'num-neg' : ''}`} style={{ fontSize: '0.84rem', fontWeight: 700, marginTop: '0.15rem' }}>
              {Math.round(totalUsdRealizedPnLUnconverted) > 0 ? '+' : ''}{formatCurrencyRounded(totalUsdRealizedPnLUnconverted, 'USD')} <span style={{ fontWeight: 500, fontSize: '0.75rem', color: 'var(--text-muted)' }}>(未填匯率)</span>
            </div>
          )}
          <div className="inv-hero-sub">已結算賣出之盈虧</div>
        </div>
      </div>

      {/* ── Subtab Bar (頂欄已保留「+ 投資」入口，不重複顯示) ── */}
      <div className="investment-nav-row">
        <div className="analysis-top-toggle analysis-top-toggle-three" style={{ margin: 0, maxWidth: '420px' }}>
          <button
            className={`analysis-toggle-btn ${activeTab === 'holdings' ? 'active' : ''}`}
            onClick={() => setActiveTab('holdings')}
          >
            <Layers size={15} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
            持股庫存 ({openHoldings.length})
          </button>
          <button
            className={`analysis-toggle-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            <History size={15} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
            交易明細 ({activeInvestments.length})
          </button>
          <button
            className={`analysis-toggle-btn ${activeTab === 'charts' ? 'active' : ''}`}
            onClick={() => setActiveTab('charts')}
          >
            <PieChartIcon size={15} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
            損益圖表
          </button>
        </div>
      </div>

      {/* ── Subtab 1: 目前持股庫存 (Holdings) ── */}
      {activeTab === 'holdings' && (
        <div className="holdings-view">
          {openHoldings.length === 0 ? (
            <div className="empty-tx desktop-card" style={{ padding: '3.5rem 1rem' }}>
              <div style={{ fontSize: '3rem' }}>📈</div>
              <p style={{ fontWeight: 600, marginTop: '0.75rem' }}>目前尚未持有任何股票或基金</p>
              <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                點擊上方「投資」開始記錄您的第一筆買進吧！
              </p>
            </div>
          ) : (
            <div className="holdings-cards-grid">
              {openHoldings.map(h => {
                const cur = h.currency || 'TWD';
                const isAmountOnly = h.currentShares <= 0 && h.totalCost > 0;
                return (
                  <div key={h.key || `${h.symbol}_${cur}`} className="desktop-card holding-card">
                    <div className="holding-card-top">
                      <div className="holding-card-title-col">
                        <div className="holding-title-row">
                          <div className="holding-symbol" title={h.symbol}>{h.symbol}</div>
                          {cur === 'USD' && (
                            <span className="inv-currency-tag usd">USD</span>
                          )}
                        </div>
                        <div className="holding-tags-row">
                          <span className="holding-type-tag">
                            {h.assetType === 'etf' ? 'ETF' : h.assetType === 'fund' ? '基金' : '股票'}
                          </span>
                          {isAmountOnly && (
                            <span className="holding-amount-mode-pill">金額記帳 · 未填股數</span>
                          )}
                          {h.dcaCount > 0 && (
                            <span className="holding-dca-tag">
                              定期定額 {h.dcaCount} 筆
                            </span>
                          )}
                        </div>
                      </div>
                      {!isAmountOnly && (
                        <div className="holding-shares-col">
                          <div className="holding-shares-count tabular-nums">
                            {formatShares(h.currentShares)} <span className="holding-shares-unit">股</span>
                          </div>
                          <div className="holding-sub-label">持有股數</div>
                        </div>
                      )}
                    </div>

                    <div className="holding-stats-grid">
                      <div className="holding-stat-item">
                        <span className="h-stat-label">平均成本 (含費)</span>
                        <span className="h-stat-val tabular-nums">
                          {h.currentShares > 0
                            ? `${cur === 'USD' ? 'US$' : '$'}${formatFixed2(h.avgPrice)}`
                            : '—'}
                        </span>
                      </div>
                      <div className="holding-stat-item">
                        <span className="h-stat-label">總持股成本</span>
                        <span className="h-stat-val tabular-nums">
                          {formatCurrencyRounded(h.totalCost, cur)}
                          {cur === 'USD' && h.totalCostTwd > 0 && (
                            <span className="holding-twd-sub tabular-nums">
                              ≈ {formatCurrencyRounded(h.totalCostTwd, 'TWD')}
                            </span>
                          )}
                        </span>
                      </div>
                      <div className="holding-stat-item holding-stat-pnl-row">
                        <span className="h-stat-label">已實現損益</span>
                        <span className={`h-stat-val tabular-nums ${h.realizedPnL > 0 ? 'num-pos' : h.realizedPnL < 0 ? 'num-neg' : ''}`}>
                          {Math.round(h.realizedPnL) > 0 ? '+' : ''}{formatCurrencyRounded(h.realizedPnL, cur)}
                        </span>
                      </div>
                    </div>

                    {/* Quick drill-down to history */}
                    <button
                      type="button"
                      className="holding-view-detail-btn"
                      onClick={() => handleViewStockHistory(h.symbol)}
                    >
                      <span>查看各項交易明細</span>
                      <ChevronRight size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Closed positions if any */}
          {closedHoldings.length > 0 && (
            <div style={{ marginTop: '2rem' }}>
              <span className="prompt-title">已出清標的歷史</span>
              <div className="holdings-cards-grid" style={{ marginTop: '0.5rem' }}>
                {closedHoldings.map(h => {
                  const cur = h.currency || 'TWD';
                  return (
                    <div key={h.key || `${h.symbol}_${cur}`} className="desktop-card holding-card" style={{ opacity: 0.88 }}>
                      <div className="holding-card-top">
                        <div className="holding-card-title-col">
                          <div className="holding-symbol" title={h.symbol}>{h.symbol}</div>
                          <div className="holding-tags-row">
                            <span className="holding-type-tag" style={{ background: 'var(--bg-pill)' }}>已出清</span>
                          </div>
                        </div>
                        <div className="holding-shares-col">
                          <div className={`holding-shares-count tabular-nums ${h.realizedPnL > 0 ? 'num-pos' : h.realizedPnL < 0 ? 'num-neg' : ''}`}>
                            {Math.round(h.realizedPnL) > 0 ? '+' : ''}{formatCurrencyRounded(h.realizedPnL, cur)}
                          </div>
                          <div className="holding-sub-label">最終實現損益</div>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="holding-view-detail-btn"
                        onClick={() => handleViewStockHistory(h.symbol)}
                      >
                        <span>查看歷史買賣紀錄</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Subtab 2: 交易紀錄明細 (History) ── */}
      {activeTab === 'history' && (
        <div className="desktop-card investment-history-card">
          {/* Search bar & filter chips */}
          <div className="list-search-container" style={{ marginBottom: '0.85rem' }}>
            <div className="list-search-input-wrapper">
              <Search size={16} className="list-search-icon" />
              <input
                type="text"
                className="list-search-input"
                placeholder="輸入代號或名稱查詢 (例如: 2330, 0050, 台積電)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className="list-search-clear-btn"
                  onClick={() => setSearchQuery('')}
                  aria-label="清除搜尋"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {/* Quick stock chips */}
            {allSymbols.length > 0 && (
              <div className="stock-chips-scroll">
                <button
                  type="button"
                  className={`stock-filter-chip ${!searchQuery ? 'active' : ''}`}
                  onClick={() => setSearchQuery('')}
                >
                  全部 ({investments.length})
                </button>
                {allSymbols.map(sym => (
                  <button
                    key={sym}
                    type="button"
                    className={`stock-filter-chip ${searchQuery === sym ? 'active' : ''}`}
                    onClick={() => setSearchQuery(sym === searchQuery ? '' : sym)}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Queried Stock Detail Summary Card */}
          {summaryStats && (
            <div className="stock-detail-summary-card">
              <div className="stock-summary-header">
                <div className="stock-summary-title">
                  <span className="stock-summary-name">
                    {summaryStats.matchedHolding ? summaryStats.matchedHolding.symbol : searchQuery}
                  </span>
                  <span className="stock-summary-badge">各項明細彙整</span>
                </div>
                <span className="stock-summary-count">共 {filteredInvestments.length} 筆交易紀錄</span>
              </div>

              <div className="stock-summary-metrics-grid">
                <div className="stock-summary-metric">
                  <div className="metric-lbl">累計買進</div>
                  <div className="metric-val">
                    {summaryStats.buyShares > 0
                      ? <>{formatShares(summaryStats.buyShares)} <span className="metric-unit">股</span></>
                      : <span style={{ fontSize: '0.95rem' }}>金額記帳</span>}
                  </div>
                  <div className="metric-sub">
                    總支出 {formatCurrency(summaryStats.buyAmount, summaryStats.currency)}
                    {summaryStats.avgBuyPrice > 0
                      ? ` (平均成本含費 ${summaryStats.currency === 'USD' ? 'US$' : '$'}${formatFixed2(summaryStats.avgBuyPrice)})`
                      : ''}
                  </div>
                </div>

                <div className="stock-summary-metric">
                  <div className="metric-lbl">累計賣出</div>
                  <div className="metric-val">{formatShares(summaryStats.sellShares)} <span className="metric-unit">股</span></div>
                  <div className="metric-sub">實收回款 {formatCurrency(summaryStats.sellAmount, summaryStats.currency)}</div>
                </div>

                <div className="stock-summary-metric">
                  <div className="metric-lbl">目前剩餘庫存</div>
                  <div className={`metric-val ${summaryStats.remainingShares > 0 || summaryStats.estimatedHoldingCost > 0 ? 'text-primary' : 'text-muted'}`}>
                    {summaryStats.remainingShares > 0
                      ? <>{formatShares(summaryStats.remainingShares)} <span className="metric-unit">股</span></>
                      : (summaryStats.estimatedHoldingCost > 0 ? <span style={{ fontSize: '0.95rem' }}>金額記帳</span> : <>0 <span className="metric-unit">股</span></>)}
                  </div>
                  <div className="metric-sub">
                    {summaryStats.remainingShares > 0 || summaryStats.estimatedHoldingCost > 0
                      ? `庫存成本 ${formatCurrency(summaryStats.estimatedHoldingCost, summaryStats.currency)}`
                      : '已全數結清'}
                  </div>
                </div>

                <div className="stock-summary-metric">
                  <div className="metric-lbl">累計稅費支出</div>
                  <div className="metric-val">{formatCurrency(summaryStats.totalFees + summaryStats.totalTaxes, summaryStats.currency)}</div>
                  <div className="metric-sub">
                    手續費 {formatCurrency(summaryStats.totalFees, summaryStats.currency)} {summaryStats.totalTaxes > 0 ? `· 證交稅 ${formatCurrency(summaryStats.totalTaxes, summaryStats.currency)}` : ''}
                  </div>
                </div>

                {summaryStats.realizedPnL !== null && (
                  <div className="stock-summary-metric" style={{ gridColumn: '1 / -1' }}>
                    <div className="metric-lbl">已結算實現損益</div>
                    <div className={`metric-val tabular-nums ${summaryStats.realizedPnL > 0 ? 'num-pos' : summaryStats.realizedPnL < 0 ? 'num-neg' : ''}`} style={{ fontSize: '1.25rem' }}>
                      {summaryStats.realizedPnL > 0 ? '+' : ''}{formatCurrency(summaryStats.realizedPnL, summaryStats.currency)}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Transaction list */}
          {filteredInvestments.length === 0 ? (
            <div className="empty-tx" style={{ padding: '3rem 1rem' }}>
              <div style={{ fontSize: '3rem' }}>🔍</div>
              <p style={{ fontWeight: 600, marginTop: '0.6rem' }}>
                {normalizedSearch ? `找不到代號或名稱符合「${searchQuery}」的交易紀錄` : '尚無投資買賣紀錄'}
              </p>
              {normalizedSearch && (
                <button
                  type="button"
                  className="scope-switch-prompt-btn"
                  onClick={() => setSearchQuery('')}
                >
                  清除篩選，查看全部交易紀錄
                </button>
              )}
            </div>
          ) : (
            <div className="tx-list">
              {filteredInvestments.map(tx => {
                const cur = tx.currency || 'TWD';
                const isAmountMode = tx.inputMode === 'amount';
                const { turnover: resolvedTurnover, totalAmount: resolvedTotal, fee: resolvedFee, tax: resolvedTax } = resolveInvestmentAmounts(tx);
                const hasRate = cur === 'USD' && (Number(tx.exchangeRate) > 0 || (tx.twdTotalAmount !== undefined && tx.twdTotalAmount !== null));
                const twdEq = hasRate
                  ? (tx.twdTotalAmount !== undefined && tx.twdTotalAmount !== null
                    ? round2(tx.twdTotalAmount)
                    : round2(resolvedTotal * Number(tx.exchangeRate)))
                  : null;
                const displayAccName = resolveAccountName(tx);

                return (
                  <div key={tx.id} className="tx-item investment-tx-item">
                    <div className={`tx-icon ${tx.action === 'buy' ? 'inv-action-buy' : 'inv-action-sell'}`}>
                      {tx.action === 'buy' ? <ArrowDownRight size={22} /> : <ArrowUpRight size={22} />}
                    </div>

                    <div className="tx-info">
                      {/* 最多兩個純文字標籤：買進／賣出 ＋ 定期定額（不放裝飾 emoji） */}
                      <div className="tx-title-row">
                        <span className="tx-category-title">{tx.symbol}</span>
                        <span className={tx.action === 'buy' ? 'inv-badge-green' : 'inv-badge-red'}>
                          {tx.action === 'buy' ? '買進' : '賣出'}
                        </span>
                        {tx.isDCA && (
                          <span className="inv-badge-dca">
                            定期定額
                          </span>
                        )}
                      </div>
                      <div className="tx-meta">
                        {tx.date} · {displayAccName}
                        {cur === 'USD' ? ' · USD' : ''}
                        {isAmountMode ? ' · 金額模式' : ''}
                        {isAmountMode ? (
                          <>
                            {' · '}投入 {formatCurrency(resolvedTurnover, cur)}
                            {Number(tx.shares) > 0 ? ` · ${formatShares(tx.shares)} 股` : ''}
                          </>
                        ) : (
                          <>
                            {' · '}單價 {cur === 'USD' ? 'US$' : '$'}{formatAmount(tx.price)} · {formatShares(tx.shares)} 股
                          </>
                        )}
                      </div>
                      {(resolvedFee > 0 || resolvedTax > 0) && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                          手續費: {formatCurrency(resolvedFee, cur)} {resolvedTax > 0 ? `· 證交稅: ${formatCurrency(resolvedTax, cur)}` : ''}
                        </div>
                      )}
                      {tx.notes && (
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                          {tx.notes}
                        </div>
                      )}
                    </div>

                    <div className="tx-right-group">
                      <div style={{ textAlign: 'right' }}>
                        <div className={`tx-amount-right tabular-nums ${tx.action === 'buy' ? 'num-neg' : 'num-pos'}`}>
                          {tx.action === 'buy' ? '-' : '+'}{formatCurrency(resolvedTotal, cur)}
                        </div>
                        {cur === 'USD' && twdEq !== null && (
                          <div className="tabular-nums" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                            ≈ {formatCurrency(twdEq, 'TWD')}
                            {Number(tx.exchangeRate) > 0 ? ` (@${tx.exchangeRate})` : ''}
                          </div>
                        )}
                      </div>
                      <div className="tx-action-btns">
                        <button className="tx-mini-btn edit" onClick={() => handleEdit(tx)} aria-label="編輯" title="編輯">
                          <Edit2 size={15} />
                        </button>
                        <button className="tx-mini-btn delete" onClick={() => deleteInvestment(tx.id)} aria-label="刪除" title="刪除">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Subtab 3: 投資損益圖表 (Charts) ── */}
      {activeTab === 'charts' && (
        <InvestmentCharts investments={activeInvestments} />
      )}

      {/* Investment Modal */}
      {isModalOpen && (
        <InvestmentModal
          transaction={editingTx}
          onClose={handleClose}
        />
      )}

      {/* Sub-account Management Modal */}
      {showAccountModal && (
        <InvestmentAccountModal
          isOpen={showAccountModal}
          onClose={() => setShowAccountModal(false)}
        />
      )}

      {/* DCA Plan Modal */}
      {showDcaModal && (
        <DcaPlanModal
          isOpen={showDcaModal}
          onClose={() => setShowDcaModal(false)}
          onQuickDcaBuy={handleQuickDcaBuy}
        />
      )}
    </div>
  );
}

