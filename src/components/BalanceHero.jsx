import { useExpense } from '../context/ExpenseContext';
import { formatTwdDollar } from '../utils/formatters';
import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';

const formatMoney = (n) => formatTwdDollar(Math.abs(n));

const MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

export default function BalanceHero() {
  const { balance, income, expense, viewYear, viewMonth, prevMonth, nextMonth, hideAmounts, toggleHideAmounts } = useExpense();

  return (
    <div className="balance-hero">
      {/* Header Row: Title + Privacy Toggle on left, Unified Month Stepper on right */}
      <div className="balance-header-row">
        <div className="balance-title-group">
          <span className="balance-title-label">本月總結餘</span>
          <button
            type="button"
            className="privacy-toggle-btn"
            onClick={toggleHideAmounts}
            title={hideAmounts ? '點擊顯示金額' : '點擊隱藏金額'}
            aria-label={hideAmounts ? '點擊顯示金額' : '點擊隱藏金額'}
          >
            {hideAmounts ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{hideAmounts ? '隱藏中' : '顯示中'}</span>
          </button>
        </div>

        <div className="unified-month-stepper">
          <button type="button" className="stepper-btn" onClick={prevMonth} title="上一月" aria-label="上一月">
            <ChevronLeft size={18} />
          </button>
          <span className="stepper-label tabular-nums">{viewYear} 年 {MONTH_NAMES[viewMonth]}</span>
          <button type="button" className="stepper-btn" onClick={nextMonth} title="下一月" aria-label="下一月">
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* Main Balance Amount: Neutral white when >= 0, Red when < 0 */}
      <div className={`balance-amount tabular-nums ${hideAmounts ? 'masked' : ''} ${balance < 0 ? 'negative' : ''}`}>
        {hideAmounts ? '••••••' : (balance < 0 ? `-${formatMoney(balance)}` : formatMoney(balance))}
      </div>

      {/* Income (Green) & Expense (Red) sub-row */}
      <div className="balance-sub">
        <span className="balance-sub-item income tabular-nums">
          <span className="dot-green" /> 收入 {hideAmounts ? '••••' : formatMoney(income)}
        </span>
        <span className="balance-sub-item expense tabular-nums">
          <span className="dot-red" /> 支出 {hideAmounts ? '••••' : formatMoney(expense)}
        </span>
      </div>
    </div>
  );
}
