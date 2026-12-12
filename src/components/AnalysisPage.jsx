import { useState, useMemo } from 'react';
import { useExpense } from '../context/ExpenseContext';
import { useInvestment } from '../context/InvestmentContext';
import { getCategoryIcon } from '../utils/categories';
import { getCategoryColor } from '../utils/categoryColors';
import { buildMonthlyDrilldown, isInvestmentCategory, resolveAccountSummaryInfo } from '../utils/monthlyReport';
import { formatAmount as formatRaw, formatTwdDollar as formatMoney, round2 } from '../utils/formatters';
import BudgetModal from './BudgetModal';
import { ChevronRight, ChevronLeft, ChevronDown, ChevronUp, ArrowUpRight, ArrowDownRight } from 'lucide-react';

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

  // Mode: 'month' (月度分析) or 'year' (年度分析)
  const [analysisMode, setAnalysisMode] = useState('month');
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showCurrentDrilldown, setShowCurrentDrilldown] = useState(true);
  const [expandedMonthStr, setExpandedMonthStr] = useState(null);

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
      <div className="analysis-top-toggle">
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

      {/* Budget modal */}
      {showBudgetModal && <BudgetModal onClose={() => setShowBudgetModal(false)} />}
    </div>
  );
}
