import { useState, useMemo } from 'react';
import { useExpense } from '../context/ExpenseContext';
import { useInvestment } from '../context/InvestmentContext';
import { getCategoryIcon } from '../utils/categories';
import { getCategoryColor } from '../utils/categoryColors';
import { buildMonthlyDrilldown, isInvestmentCategory, resolveAccountSummaryInfo } from '../utils/monthlyReport';
import { buildYoYReport } from '../utils/yoyReport';
import { formatAmount as formatRaw, formatTwdDollar as formatMoney, round2 } from '../utils/formatters';
import BudgetModal from './BudgetModal';
import { ChevronRight, ChevronLeft, ChevronDown, ChevronUp, ArrowUpRight, ArrowDownRight, AlertTriangle, Info } from 'lucide-react';

const MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

function MonthDrilldownContent({ report, categoryIcons }) {
  const [showSeparated, setShowSeparated] = useState(true);

  if (!report) return null;

  const hasConsumption = report.categoryBreakdown.length > 0;
  const hasSeparated = report.transfers.count > 0 || report.investments.hasAny;

  return (
    <div className="month-drilldown-body">
      {/* Header comparison summary */}
      <div className="drilldown-top-summary">
        <span className="drilldown-note">消費支出分析（不含轉帳與投資）</span>
        <div className="drilldown-mom-pill-wrap">
          <span className="drilldown-consumption-total">
            消費小計 NT$ {formatRaw(report.consumptionTotal)}
          </span>
          {report.prevConsumptionTotal > 0 && report.consumptionDiff !== 0 && (
            <span className={`drilldown-mom-badge tabular-nums ${report.consumptionDiff > 0 ? 'pos' : 'neg'}`}>
              較上月 {report.consumptionDiff > 0 ? '+' : '-'}NT$ {formatRaw(Math.abs(report.consumptionDiff))}
              {report.consumptionDiffPercent !== null ? ` (${report.consumptionDiff > 0 ? '+' : ''}${report.consumptionDiffPercent}%)` : ''}
            </span>
          )}
        </div>
      </div>

      {!hasConsumption ? (
        <div className="drilldown-empty-box">
          此月份尚無消費支出紀錄
        </div>
      ) : (
        <>
          {/* Section 1: Top 3 Category Changes vs Previous Month (Gold / Silver / Bronze left borders) */}
          <div className="drilldown-section">
            <div className="drilldown-section-title">
              與上月（{report.prevMonthStr}）相比：增減最多的前三個分類
            </div>
            {report.topCategoryChanges.length === 0 ? (
              <div className="drilldown-muted-hint">與上月相比各分類金額無變動</div>
            ) : (
              <div className="mom-top3-grid">
                {report.topCategoryChanges.map((item, idx) => {
                  const isUp = item.diff > 0;
                  const rankClasses = ['rank-gold', 'rank-silver', 'rank-bronze'];
                  return (
                    <div key={item.category} className={`mom-change-card ${rankClasses[idx] || ''}`}>
                      <div className="mom-card-top">
                        <span className={`mom-rank-badge ${rankClasses[idx] || ''}`}>#{idx + 1}</span>
                        <span className="mom-cat-label">
                          {getCategoryIcon(item.category, categoryIcons)} {item.category}
                        </span>
                      </div>
                      <div className={`mom-diff-val tabular-nums ${isUp ? 'num-pos' : 'num-neg'}`}>
                        {isUp ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />}
                        <span>
                          {isUp ? '+' : '-'}NT$ {formatRaw(Math.abs(item.diff))}
                        </span>
                      </div>
                      <div className="mom-prev-cur tabular-nums">
                        上月 ${formatRaw(item.prevAmount)} → 本月 ${formatRaw(item.currentAmount)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Section 2: Category Amount & Share (each category uses its own deterministic color) */}
          <div className="drilldown-section">
            <div className="drilldown-section-title">
              各分類金額與佔比（共 {report.categoryBreakdown.length} 類）
            </div>
            <div className="drilldown-bars-list">
              {report.categoryBreakdown.map((item, idx) => {
                const catColor = getCategoryColor(item.category, idx);
                return (
                <div key={item.category} className="drilldown-bar-row">
                  <div className="drilldown-bar-top">
                    <div className="drilldown-bar-name">
                      <span>{getCategoryIcon(item.category, categoryIcons)}</span>
                      <span className="drilldown-cat-text">{item.category}</span>
                      <span className="drilldown-count-tag">{item.count} 筆</span>
                    </div>
                    <div className="drilldown-bar-nums">
                      <span className="drilldown-amt tabular-nums">NT$ {formatRaw(item.amount)}</span>
                      <span className="drilldown-pct tabular-nums" style={{ color: catColor }}>{item.percent}%</span>
                    </div>
                  </div>
                  <div className="drilldown-progress-track">
                    <div
                      className="drilldown-progress-fill"
                      style={{ width: `${Math.min(100, item.percent)}%`, background: catColor }}
                    />
                  </div>
                  {item.diff !== 0 && (
                    <div className={`drilldown-sub-diff tabular-nums ${item.diff > 0 ? 'num-pos' : 'num-neg'}`}>
                      較上月 {item.diff > 0 ? '+' : '-'}NT$ {formatRaw(Math.abs(item.diff))}
                      {item.prevAmount === 0 ? '（上月無紀錄）' : ''}
                    </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>

          {/* Section 3: Account Subtotals */}
          <div className="drilldown-section">
            <div className="drilldown-section-title">
              各帳戶支出小計
            </div>
            <div className="drilldown-account-grid">
              {report.accountBreakdown.map(acc => (
                <div key={acc.key} className="drilldown-account-chip">
                  <div className="drilldown-acc-left">
                    <div>
                      <div className="drilldown-acc-name">{acc.label}</div>
                      <div className="drilldown-acc-count">{acc.count} 筆 · {acc.percent}%</div>
                    </div>
                  </div>
                  <div className="drilldown-acc-amt tabular-nums">NT$ {formatRaw(acc.amount)}</div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Section 4: Separated Transfers & Investments (NOT mixed into category share) */}
      {hasSeparated && (
        <div className="drilldown-section drilldown-separated-box">
          <button
            type="button"
            className="drilldown-separated-toggle"
            onClick={() => setShowSeparated(prev => !prev)}
          >
            <span>另計項目：轉帳與投資（不混入消費分類佔比）</span>
            {showSeparated ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showSeparated && (
            <div className="drilldown-separated-grid">
              {report.transfers.count > 0 && (
                <div className="separated-item-card transfer">
                  <div className="sep-title">轉帳與繳卡費（不算收入也不算支出）</div>
                  <div className="sep-val tabular-nums">NT$ {formatRaw(report.transfers.total)}</div>
                  <div className="sep-sub">
                    共 {report.transfers.count} 筆
                    {report.transfers.normalTransferCount > 0 ? ` · 帳戶互轉 ${report.transfers.normalTransferCount} 筆 ($${formatRaw(report.transfers.normalTransferTotal)})` : ''}
                    {report.transfers.cardBillCount > 0 ? ` · 繳卡費 ${report.transfers.cardBillCount} 筆 ($${formatRaw(report.transfers.cardBillTotal)})` : ''}
                  </div>
                </div>
              )}

              {report.investments.hasAny && (
                <div className="separated-item-card investment">
                  <div className="sep-title">當月投資紀錄（不計入消費支出）</div>
                  <div className="sep-val tabular-nums">
                    {report.investments.invBuyCount > 0 && (
                      <span>
                        買進 NT$ {formatRaw(report.investments.invBuyTwd)}
                        {report.investments.invBuyUsdUnconverted > 0 ? ` + US$ ${formatRaw(report.investments.invBuyUsdUnconverted)}` : ''}
                      </span>
                    )}
                    {report.investments.invBuyCount === 0 && report.investments.ledgerInvestCount > 0 && (
                      <span>NT$ {formatRaw(report.investments.ledgerInvestTotal)}</span>
                    )}
                    {report.investments.invBuyCount === 0 && report.investments.ledgerInvestCount === 0 && report.investments.invSellCount > 0 && (
                      <span>賣出回款 NT$ {formatRaw(report.investments.invSellTwd)}</span>
                    )}
                  </div>
                  <div className="sep-sub">
                    {report.investments.invBuyCount > 0 ? `投資頁買進 ${report.investments.invBuyCount} 筆` : ''}
                    {report.investments.invSellCount > 0 ? `${report.investments.invBuyCount > 0 ? ' · ' : ''}賣出 ${report.investments.invSellCount} 筆 ($${formatRaw(report.investments.invSellTwd)})` : ''}
                    {report.investments.ledgerInvestCount > 0 ? `${(report.investments.invBuyCount + report.investments.invSellCount) > 0 ? ' · ' : ''}主帳本「投資」分類 ${report.investments.ledgerInvestCount} 筆 ($${formatRaw(report.investments.ledgerInvestTotal)})` : ''}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function formatSignedDeltaText(diff, percent) {
  if (diff > 0) {
    const pctText = percent === null ? '—' : `+${percent}%`;
    return {
      verb: '增加',
      amountText: `+NT$ ${formatRaw(diff)}`,
      pctText,
      colorClass: 'num-pos',
    };
  }
  if (diff < 0) {
    const pctText = percent === null ? '—' : `${percent}%`;
    return {
      verb: '減少',
      amountText: `-NT$ ${formatRaw(Math.abs(diff))}`,
      pctText,
      colorClass: 'num-neg',
    };
  }
  return {
    verb: '持平',
    amountText: 'NT$ 0',
    pctText: percent === null ? '—' : '0%',
    colorClass: '',
  };
}

function YoYAnalysisSection({ report, viewYear, viewMonth, prevMonth, nextMonth, categoryIcons }) {
  const [expandedParents, setExpandedParents] = useState({});
  const [showAllCategories, setShowAllCategories] = useState(false);

  if (!report) return null;

  const toggleParent = (catName) => {
    setExpandedParents(prev => ({ ...prev, [catName]: !prev[catName] }));
  };

  const displayedCategories = showAllCategories
    ? report.allCategories
    : report.topCategories;

  const summaryCards = [
    {
      key: 'income',
      label: '收入',
      metric: report.summary.income,
      formatVal: (v) => (v > 0 ? `+${formatMoney(v)}` : formatMoney(0)),
      valColor: (v) => (v > 0 ? 'num-pos' : ''),
    },
    {
      key: 'expense',
      label: '消費支出',
      metric: report.summary.expense,
      formatVal: (v) => (v > 0 ? `-${formatMoney(v)}` : formatMoney(0)),
      valColor: (v) => (v > 0 ? 'num-neg' : ''),
    },
    {
      key: 'balance',
      label: '結餘',
      metric: report.summary.balance,
      formatVal: (v) => (v > 0 ? `+${formatMoney(v)}` : v < 0 ? `-${formatMoney(Math.abs(v))}` : formatMoney(0)),
      valColor: (v) => (v > 0 ? 'num-pos' : v < 0 ? 'num-neg' : ''),
    },
  ];

  const expenseDeltaSummary = formatSignedDeltaText(
    report.summary.expense.diff,
    report.summary.expense.percent
  );

  return (
    <>
      {/* 卡片 1：同比總覽（比較範圍、兩期筆數、完整度提示、收支結餘同比） */}
      <div className="analysis-card">
        <div className="analysis-card-header">
          <span className="card-title-main">花費同比分析</span>
          <div className="unified-month-stepper">
            <button type="button" className="stepper-btn" onClick={prevMonth} title="上一月" aria-label="上一月">
              <ChevronLeft size={18} />
            </button>
            <span className="stepper-label tabular-nums">
              {viewYear} 年 {MONTH_NAMES[viewMonth]}
            </span>
            <button type="button" className="stepper-btn" onClick={nextMonth} title="下一月" aria-label="下一月">
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* 比較日期區間與兩期筆數 */}
        <div className="yoy-range-banner">
          <div className="yoy-range-top-row">
            <span className="yoy-mode-pill">
              {report.isPartialMonth
                ? `同期間比較（截至當月 ${report.currentRange.endDay} 日）`
                : '整月比較'}
            </span>
            <span className="yoy-exclude-note">不含轉帳與投資</span>
          </div>
          <div className="yoy-range-pairs tabular-nums">
            <div className="yoy-range-item">
              <span className="yoy-range-tag">本期</span>
              <span className="yoy-range-dates">{report.currentRange.start} ～ {report.currentRange.end}</span>
              <span className="yoy-range-count">共 {report.currentCount} 筆</span>
            </div>
            <div className="yoy-range-item">
              <span className="yoy-range-tag">去年同期</span>
              <span className="yoy-range-dates">{report.prevRange.start} ～ {report.prevRange.end}</span>
              <span className="yoy-range-count">共 {report.prevCount} 筆</span>
            </div>
          </div>
        </div>

        {/* 去年同期無資料提示 */}
        {!report.hasPrevData && (
          <div className="yoy-alert-banner info" role="status">
            <Info size={17} style={{ flexShrink: 0, marginTop: '1px' }} />
            <div>
              <div className="yoy-alert-title">去年同期無資料</div>
              <div className="yoy-alert-desc">
                {report.prevRange.start} ～ {report.prevRange.end} 期間無收支紀錄，暫無法計算去年比較與增減百分比。
              </div>
            </div>
          </div>
        )}

        {/* 資料完整度差距提醒 */}
        {report.hasPrevData && report.isCountGapLarge && (
          <div className="yoy-alert-banner warning" role="alert">
            <AlertTriangle size={17} style={{ flexShrink: 0, marginTop: '1px' }} />
            <div>
              <div className="yoy-alert-title">兩期紀錄筆數差距大，可能有未記入的花費，同比僅供參考</div>
              <div className="yoy-alert-desc tabular-nums">
                本期有效收支 {report.currentCount} 筆、去年同期 {report.prevCount} 筆（較少一邊不到另一邊的一半）。
              </div>
            </div>
          </div>
        )}

        {/* 收支結餘同比三欄卡片 */}
        <div className="yoy-summary-grid">
          {summaryCards.map(({ key, label, metric, formatVal, valColor }) => {
            const delta = formatSignedDeltaText(metric.diff, metric.percent);
            return (
              <div key={key} className="yoy-metric-card">
                <div className="yoy-metric-label">{label}</div>
                <div className={`yoy-metric-current tabular-nums ${valColor(metric.current)}`}>
                  {formatVal(metric.current)}
                </div>

                <div className="yoy-metric-prev-row tabular-nums">
                  <span className="yoy-metric-prev-lbl">去年同期</span>
                  <span className={`yoy-metric-prev-val ${report.hasPrevData ? valColor(metric.prev) : ''}`}>
                    {report.hasPrevData ? formatVal(metric.prev) : '—'}
                  </span>
                </div>

                <div className="yoy-metric-delta-box tabular-nums">
                  {!report.hasPrevData ? (
                    <span className="yoy-delta-nodata">去年同期無資料</span>
                  ) : (
                    <>
                      <span className={`yoy-delta-main ${delta.colorClass}`}>
                        {delta.verb} {delta.amountText}
                      </span>
                      <span className={`yoy-delta-pct ${delta.colorClass}`}>
                        {delta.pctText}
                      </span>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 卡片 2：分類比較（以父分類彙總，增減金額前五名，可展開看子分類） */}
      <div className="analysis-card">
        <div className="analysis-card-header">
          <span className="card-title-main">支出分類同比（前五名增減）</span>
          <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
            子分類已併回父分類彙總
          </span>
        </div>

        {!report.hasPrevData ? (
          <div className="drilldown-empty-box">
            去年同期無資料，無法進行分類同比比較
          </div>
        ) : report.allCategories.length === 0 ? (
          <div className="drilldown-empty-box">
            兩期於比較區間內皆無消費支出紀錄
          </div>
        ) : (
          <>
            <div className="yoy-cat-list">
              {displayedCategories.map((item, idx) => {
                const isExpanded = Boolean(expandedParents[item.category]);
                const delta = formatSignedDeltaText(item.diff, item.percent);
                const catColor = getCategoryColor(item.category, idx);

                return (
                  <div key={item.category} className="yoy-cat-card" style={{ borderLeftColor: catColor }}>
                    <div
                      className={`yoy-cat-main ${item.hasSubCategories ? 'clickable' : ''}`}
                      onClick={() => item.hasSubCategories && toggleParent(item.category)}
                      role={item.hasSubCategories ? 'button' : undefined}
                      tabIndex={item.hasSubCategories ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (item.hasSubCategories && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          toggleParent(item.category);
                        }
                      }}
                    >
                      <div className="yoy-cat-top">
                        <div className="yoy-cat-name-wrap">
                          <span className="yoy-cat-rank tabular-nums">#{idx + 1}</span>
                          <span className="yoy-cat-icon">{getCategoryIcon(item.category, categoryIcons)}</span>
                          <span className="yoy-cat-name">{item.category}</span>
                          {item.hasSubCategories && (
                            <span className="yoy-sub-toggle-chip">
                              <span>子分類明細</span>
                              {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                            </span>
                          )}
                        </div>

                        <div className="yoy-cat-delta tabular-nums">
                          <span className={`yoy-cat-delta-amt ${delta.colorClass}`}>
                            {delta.verb} {delta.amountText}
                          </span>
                          <span className={`yoy-cat-delta-pct ${delta.colorClass}`}>
                            {delta.pctText}
                          </span>
                        </div>
                      </div>

                      <div className="yoy-cat-periods tabular-nums">
                        <div className="yoy-period-pair">
                          <span className="yoy-period-lbl">本期</span>
                          <span className={`yoy-period-val ${item.currentAmount > 0 ? 'num-neg' : ''}`}>
                            {item.currentAmount > 0 ? `-${formatMoney(item.currentAmount)}` : '$0'}
                          </span>
                        </div>
                        <div className="yoy-period-pair">
                          <span className="yoy-period-lbl">去年同期</span>
                          <span className={`yoy-period-val ${item.prevAmount > 0 ? 'num-neg' : ''}`}>
                            {item.prevAmount > 0 ? `-${formatMoney(item.prevAmount)}` : '$0'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 展開後的子分類明細 */}
                    {item.hasSubCategories && isExpanded && (
                      <div className="yoy-subcat-list">
                        {item.subCategories.map(sub => {
                          const subDelta = formatSignedDeltaText(sub.diff, sub.percent);
                          return (
                            <div key={sub.key} className="yoy-subcat-row">
                              <div className="yoy-subcat-top">
                                <span className="yoy-subcat-name">└ {sub.name}</span>
                                <span className={`yoy-subcat-delta tabular-nums ${subDelta.colorClass}`}>
                                  {subDelta.verb} {subDelta.amountText}（{subDelta.pctText}）
                                </span>
                              </div>
                              <div className="yoy-subcat-periods tabular-nums">
                                <span>本期 {sub.currentAmount > 0 ? `-${formatMoney(sub.currentAmount)}` : '$0'}</span>
                                <span>去年同期 {sub.prevAmount > 0 ? `-${formatMoney(sub.prevAmount)}` : '$0'}</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {report.allCategories.length > 5 && (
              <button
                type="button"
                className="month-drilldown-toggle-btn"
                onClick={() => setShowAllCategories(prev => !prev)}
              >
                <span>
                  {showAllCategories
                    ? '僅顯示前五名分類'
                    : `展開其餘 ${report.allCategories.length - 5} 個分類（共 ${report.allCategories.length} 類）`}
                </span>
                {showAllCategories ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>
            )}

            {/* 核對總和列：確保全分類增減加總等於支出增減總額 */}
            <div className="yoy-total-verify-row tabular-nums">
              <span className="yoy-verify-lbl">
                全部分類支出增減加總（共 {report.allCategories.length} 類）
              </span>
              <span className={`yoy-verify-val ${expenseDeltaSummary.colorClass}`}>
                {expenseDeltaSummary.verb} {expenseDeltaSummary.amountText}（{expenseDeltaSummary.pctText}）
              </span>
            </div>
          </>
        )}
      </div>
    </>
  );
}

export default function AnalysisPage() {
  const {
    viewYear,
    viewMonth,
    monthStr,
    setViewMonth,
    prevMonth,
    nextMonth,
    prevYear,
    nextYear,
    income,
    expense,
    balance,
    currentBudget,
    budgetRemaining,
    budgetUsedPercent,
    yearlyIncome,
    yearlyExpense,
    yearlyBalance,
    yearlyTransactions,
    yearlyMonthlyBreakdown,
    allYearsSummary,
    transactions,
    accounts,
    creditCards,
    categoryIcons,
  } = useExpense();

  const { investments } = useInvestment();

  // Mode: 'month' (月度分析) | 'year' (年度分析) | 'yoy' (同比分析)
  const [analysisMode, setAnalysisMode] = useState('month');
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showCurrentDrilldown, setShowCurrentDrilldown] = useState(true);
  const [expandedMonthStr, setExpandedMonthStr] = useState(null);

  const yoyReport = useMemo(
    () => buildYoYReport({ year: viewYear, monthIndex: viewMonth, transactions }),
    [viewYear, viewMonth, transactions]
  );

  const currentMonthReport = useMemo(
    () => buildMonthlyDrilldown({ monthStr, transactions, investments, accounts, creditCards }),
    [monthStr, transactions, investments, accounts, creditCards]
  );

  const expandedRowReport = useMemo(() => {
    if (!expandedMonthStr) return null;
    return buildMonthlyDrilldown({
      monthStr: expandedMonthStr,
      transactions,
      investments,
      accounts,
      creditCards,
    });
  }, [expandedMonthStr, transactions, investments, accounts, creditCards]);

  // Yearly account breakdown (consumption expenses only, excluding transfers & investments)
  const yearlyAccountBreakdown = useMemo(() => {
    const consumption = (yearlyTransactions || []).filter(
      t => t.type === 'expense' && !isInvestmentCategory(t.category)
    );
    const total = round2(consumption.reduce((s, t) => s + (Number(t.amount) || 0), 0));
    const accMap = {};
    consumption.forEach(t => {
      const info = resolveAccountSummaryInfo(t, { accounts, creditCards });
      if (!accMap[info.key]) {
        accMap[info.key] = { ...info, amount: 0, count: 0 };
      }
      accMap[info.key].amount = round2(accMap[info.key].amount + (Number(t.amount) || 0));
      accMap[info.key].count += 1;
    });
    return Object.values(accMap)
      .map(item => ({
        ...item,
        percent: total > 0 ? Math.round((item.amount / total) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [yearlyTransactions, accounts, creditCards]);

  // Circular gauge calculations
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const percentClamped = Math.min(Math.max(budgetUsedPercent, 0), 100);
  const strokeDashoffset = currentBudget > 0
    ? circumference - (percentClamped / 100) * circumference
    : circumference;

  const isOverBudget = currentBudget > 0 && expense > currentBudget;

  return (
    <div className="analysis-page-container">
      {/* ── Top Segmented Toggle ── */}
      <div className="analysis-top-toggle analysis-top-toggle-three">
        <button
          className={`analysis-toggle-btn ${analysisMode === 'month' ? 'active' : ''}`}
          onClick={() => setAnalysisMode('month')}
        >
          月度分析
        </button>
        <button
          className={`analysis-toggle-btn ${analysisMode === 'year' ? 'active' : ''}`}
          onClick={() => setAnalysisMode('year')}
        >
          年度分析
        </button>
        <button
          className={`analysis-toggle-btn ${analysisMode === 'yoy' ? 'active' : ''}`}
          onClick={() => setAnalysisMode('yoy')}
        >
          同比分析
        </button>
      </div>

      {/* ── Mode 1: 月度分析 ── */}
      {analysisMode === 'month' && (
        <>
          {/* Card 1: 每月統計 + 展開當月分類與帳戶明細 */}
          <div className="analysis-card">
            <div className="analysis-card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span className="card-title-main">每月統計</span>
              </div>
              <div className="unified-month-stepper">
                <button type="button" className="stepper-btn" onClick={prevMonth} title="上一月" aria-label="上一月">
                  <ChevronLeft size={18} />
                </button>
                <span className="stepper-label tabular-nums">
                  {viewYear} 年 {MONTH_NAMES[viewMonth]}
                </span>
                <button type="button" className="stepper-btn" onClick={nextMonth} title="下一月" aria-label="下一月">
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div className="analysis-stats-row">
              <div className="stats-col">
                <span className="stats-label">支出</span>
                <span className={`stats-val tabular-nums ${expense > 0 ? 'num-neg' : ''}`}>{formatRaw(expense)}</span>
              </div>
              <div className="stats-col">
                <span className="stats-label">收入</span>
                <span className={`stats-val tabular-nums ${income > 0 ? 'num-pos' : ''}`}>{formatRaw(income)}</span>
              </div>
              <div className="stats-col">
                <span className="stats-label">結餘</span>
                <span className={`stats-val tabular-nums ${balance > 0 ? 'num-pos' : balance < 0 ? 'num-neg' : ''}`}>
                  {formatRaw(balance)}
                </span>
              </div>
            </div>

            {/* Expand/Collapse Drill-Down Trigger */}
            <button
              type="button"
              className="month-drilldown-toggle-btn"
              onClick={() => setShowCurrentDrilldown(prev => !prev)}
            >
              <span>{showCurrentDrilldown ? '收合本月分類佔比與帳戶明細' : '展開本月分類佔比、帳戶小計與上月比較'}</span>
              {showCurrentDrilldown ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>

            {showCurrentDrilldown && (
              <MonthDrilldownContent
                report={currentMonthReport}
                categoryIcons={categoryIcons}
              />
            )}
          </div>

          {/* Card 2: 每月預算 */}
          <div className="analysis-card budget-card-interactive" onClick={() => setShowBudgetModal(true)}>
            <div className="analysis-card-header">
              <span className="card-title-main">每月預算</span>
              <span style={{ display: 'flex', alignItems: 'center', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {currentBudget > 0 ? '點擊修改' : '點擊設定'} <ChevronRight size={16} />
              </span>
            </div>

            <div className="budget-content-grid">
              {/* Left Column */}
              <div className="budget-left-details">
                <div className="budget-detail-item">
                  <span className="b-label">預算：</span>
                  <span className="b-val">{currentBudget > 0 ? formatRaw(currentBudget) : '0'}</span>
                </div>
                <div className="budget-detail-item">
                  <span className="b-label">支出：</span>
                  <span className={`b-val tabular-nums ${expense > 0 ? 'num-neg' : ''}`}>{formatRaw(expense)}</span>
                </div>

                <div className="budget-dashed-line" />

                <div className="budget-detail-item">
                  <span className="b-label">{isOverBudget ? '超支：' : '剩餘：'}</span>
                  <span className={`b-val tabular-nums ${currentBudget > 0 ? (budgetRemaining > 0 ? 'num-pos' : budgetRemaining < 0 ? 'num-neg' : '') : ''}`}>
                    {currentBudget > 0 ? (budgetRemaining < 0 ? `-${formatRaw(Math.abs(budgetRemaining))}` : formatRaw(budgetRemaining)) : '0'}
                  </span>
                </div>
              </div>

              {/* Right Column: Circular Progress Gauge */}
              <div className="budget-right-gauge">
                <div className="gauge-wrapper">
                  <svg width="104" height="104" viewBox="0 0 104 104">
                    <circle
                      cx="52"
                      cy="52"
                      r={radius}
                      fill="transparent"
                      stroke="var(--bg-pill)"
                      strokeWidth="8"
                    />
                    {currentBudget > 0 && (
                      <circle
                        cx="52"
                        cy="52"
                        r={radius}
                        fill="transparent"
                        stroke={isOverBudget ? 'var(--accent-red)' : 'var(--accent-blue)'}
                        strokeWidth="8"
                        strokeDasharray={circumference}
                        strokeDashoffset={strokeDashoffset}
                        strokeLinecap="round"
                        transform="rotate(-90 52 52)"
                        style={{ transition: 'stroke-dashoffset 0.5s ease' }}
                      />
                    )}
                  </svg>
                  <div className="gauge-center-text">
                    {currentBudget > 0 ? (
                      <>
                        <span className={`gauge-pct ${isOverBudget ? 'text-danger' : ''}`}>
                          {budgetUsedPercent}%
                        </span>
                        <span className="gauge-sub">
                          {isOverBudget ? '已超支' : '預算使用'}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="gauge-pct" style={{ fontSize: '1.2rem', color: 'var(--text-muted)' }}>--</span>
                        <span className="gauge-sub">預算設定</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: 各月份收支歷程 (每一列均可直接展開鑽取該月明細) */}
          <div className="analysis-card">
            <div className="analysis-card-header">
              <span className="card-title-main">{viewYear} 年度各月結餘明細</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>點擊月份展開分類與帳戶明細</span>
            </div>

            <div className="monthly-history-list">
              {yearlyMonthlyBreakdown.map(item => {
                const isRowExpanded = expandedMonthStr === item.monthStr;
                return (
                  <div key={item.monthStr} className="month-history-group">
                    <div
                      className={`month-history-row ${item.monthIndex === viewMonth ? 'selected-month-row' : ''}`}
                      onClick={() => {
                        setViewMonth(item.monthIndex);
                        setExpandedMonthStr(prev => prev === item.monthStr ? null : item.monthStr);
                      }}
                    >
                      <div className="mh-left">
                        <span className="mh-month-name">{item.monthName}</span>
                        <span className="mh-count">{item.count} 筆紀錄</span>
                      </div>
                      <div className="mh-right">
                        <div className="mh-amount-pair tabular-nums">
                          <span className={`mh-expense ${item.expense > 0 ? 'num-neg' : ''}`}>支 {formatRaw(item.expense)}</span>
                          <span className={`mh-income ${item.income > 0 ? 'num-pos' : ''}`}>收 {formatRaw(item.income)}</span>
                        </div>
                        <span className={`mh-balance tabular-nums ${item.balance > 0 ? 'num-pos' : item.balance < 0 ? 'num-neg' : ''}`}>
                          {item.balance > 0 ? '+' : ''}{formatMoney(item.balance)}
                        </span>
                        <span className="mh-expand-icon" aria-label={isRowExpanded ? '收合' : '展開'}>
                          {isRowExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </span>
                      </div>
                    </div>

                    {isRowExpanded && expandedRowReport && (
                      <div className="month-row-drilldown-container">
                        <MonthDrilldownContent
                          report={expandedRowReport}
                          categoryIcons={categoryIcons}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ── Mode 2: 年度分析 ── */}
      {analysisMode === 'year' && (
        <>
          <div className="analysis-card">
            <div className="analysis-card-header">
              <span className="card-title-main">年度總計</span>
              <div className="unified-month-stepper">
                <button type="button" className="stepper-btn" onClick={prevYear} title="前一年" aria-label="前一年">
                  <ChevronLeft size={18} />
                </button>
                <span className="stepper-label tabular-nums">
                  {viewYear} 年
                </span>
                <button type="button" className="stepper-btn" onClick={nextYear} title="後一年" aria-label="後一年">
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>

            <div className="analysis-stats-row">
              <div className="stats-col">
                <span className="stats-label">整年支出</span>
                <span className={`stats-val tabular-nums ${yearlyExpense > 0 ? 'num-neg' : ''}`}>{formatMoney(yearlyExpense)}</span>
              </div>
              <div className="stats-col">
                <span className="stats-label">整年收入</span>
                <span className={`stats-val tabular-nums ${yearlyIncome > 0 ? 'num-pos' : ''}`}>{formatMoney(yearlyIncome)}</span>
              </div>
              <div className="stats-col">
                <span className="stats-label">整年淨結餘</span>
                <span className={`stats-val tabular-nums ${yearlyBalance > 0 ? 'num-pos' : yearlyBalance < 0 ? 'num-neg' : ''}`}>
                  {formatMoney(yearlyBalance)}
                </span>
              </div>
            </div>
          </div>

          {/* Yearly Mode: 各月結餘列表 (比照月度分析，支援展開查看明細) */}
          <div className="analysis-card">
            <div className="analysis-card-header">
              <span className="card-title-main">{viewYear} 年各月結餘</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>點擊月份展開明細</span>
            </div>

            <div className="monthly-history-list">
              {yearlyMonthlyBreakdown.map(item => {
                const isRowExpanded = expandedMonthStr === item.monthStr;
                return (
                  <div key={item.monthStr} className="month-history-group">
                    <div
                      className={`month-history-row ${item.monthIndex === viewMonth ? 'selected-month-row' : ''}`}
                      onClick={() => {
                        setViewMonth(item.monthIndex);
                        setExpandedMonthStr(prev => prev === item.monthStr ? null : item.monthStr);
                      }}
                    >
                      <div className="mh-left">
                        <span className="mh-month-name">{item.monthName}</span>
                        <span className="mh-count">{item.count} 筆紀錄</span>
                      </div>
                      <div className="mh-right">
                        <div className="mh-amount-pair tabular-nums">
                          <span className={`mh-expense ${item.expense > 0 ? 'num-neg' : ''}`}>支 {formatRaw(item.expense)}</span>
                          <span className={`mh-income ${item.income > 0 ? 'num-pos' : ''}`}>收 {formatRaw(item.income)}</span>
                        </div>
                        <span className={`mh-balance tabular-nums ${item.balance > 0 ? 'num-pos' : item.balance < 0 ? 'num-neg' : ''}`}>
                          {item.balance > 0 ? '+' : ''}{formatMoney(item.balance)}
                        </span>
                        <span className="mh-expand-icon" aria-label={isRowExpanded ? '收合' : '展開'}>
                          {isRowExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                        </span>
                      </div>
                    </div>

                    {isRowExpanded && expandedRowReport && (
                      <div className="month-row-drilldown-container">
                        <MonthDrilldownContent
                          report={expandedRowReport}
                          categoryIcons={categoryIcons}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Yearly Mode: 年度各帳戶支出小計 */}
          <div className="analysis-card">
            <div className="analysis-card-header">
              <span className="card-title-main">{viewYear} 年各帳戶支出小計</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>不含轉帳與投資</span>
            </div>

            {yearlyAccountBreakdown.length === 0 ? (
              <div className="drilldown-empty-box">{viewYear} 年尚無消費支出紀錄</div>
            ) : (
              <div className="drilldown-account-grid">
                {yearlyAccountBreakdown.map(acc => (
                  <div key={acc.key} className="drilldown-account-chip">
                    <div className="drilldown-acc-left">
                      <div>
                        <div className="drilldown-acc-name">{acc.label}</div>
                        <div className="drilldown-acc-count">{acc.count} 筆 · {acc.percent}%</div>
                      </div>
                    </div>
                    <div className="drilldown-acc-amt tabular-nums num-neg">-NT$ {formatRaw(acc.amount)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="analysis-card">
            <div className="analysis-card-header">
              <span className="card-title-main">歷年收支結餘概覽</span>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>全紀錄匯總</span>
            </div>

            <div className="monthly-history-list">
              {allYearsSummary.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                  目前尚無記帳資料
                </div>
              ) : (
                allYearsSummary.map(y => (
                  <div key={y.year} className="month-history-row">
                    <div className="mh-left">
                      <span className="mh-month-name" style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                        {y.year} 年
                      </span>
                      <span className="mh-count">累計 {y.count} 筆紀錄</span>
                    </div>
                    <div className="mh-right">
                      <div className="mh-amount-pair tabular-nums">
                        <span className={`mh-expense ${y.expense > 0 ? 'num-neg' : ''}`}>總支出 {formatMoney(y.expense)}</span>
                        <span className={`mh-income ${y.income > 0 ? 'num-pos' : ''}`}>總收入 {formatMoney(y.income)}</span>
                      </div>
                      <span className={`mh-balance tabular-nums ${y.balance > 0 ? 'num-pos' : y.balance < 0 ? 'num-neg' : ''}`} style={{ fontSize: '1.05rem' }}>
                        {y.balance > 0 ? '+' : ''}{formatMoney(y.balance)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {/* ── Mode 3: 同比分析 ── */}
      {analysisMode === 'yoy' && (
        <YoYAnalysisSection
          report={yoyReport}
          viewYear={viewYear}
          viewMonth={viewMonth}
          prevMonth={prevMonth}
          nextMonth={nextMonth}
          categoryIcons={categoryIcons}
        />
      )}

      {/* Budget modal */}
      {showBudgetModal && <BudgetModal onClose={() => setShowBudgetModal(false)} />}
    </div>
  );
}
