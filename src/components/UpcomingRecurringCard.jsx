import { useState, useMemo } from 'react';
import { useExpense } from '../context/ExpenseContext';
import { buildUpcomingRecurringList } from '../utils/upcomingRecurring';
import { formatTwdDollar } from '../utils/formatters';
import { Clock, ChevronDown, ChevronUp } from 'lucide-react';

const DEFAULT_VISIBLE_COUNT = 4;

const FREQ_LABEL = {
  bimonthly: '每兩月',
  yearly: '年繳',
};

export default function UpcomingRecurringCard() {
  const { recurringExpenses, transactions, accounts, creditCards } = useExpense();
  const [expanded, setExpanded] = useState(false);

  const upcoming = useMemo(
    () =>
      buildUpcomingRecurringList({
        recurringExpenses,
        transactions,
        accounts,
        creditCards,
        windowDays: 30,
      }),
    [recurringExpenses, transactions, accounts, creditCards]
  );

  // 若使用者尚未建立任何啟用中的定期支出，顯示精簡無項目狀態；有項目但 30 天內無扣款亦精簡呈現
  const displayedItems = expanded
    ? upcoming.items
    : upcoming.items.slice(0, DEFAULT_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, upcoming.items.length - DEFAULT_VISIBLE_COUNT);

  return (
    <div className="desktop-card upcoming-recurring-card">
      <div className="upcoming-header">
        <div className="upcoming-title-wrap">
          <Clock size={16} style={{ color: 'var(--accent-blue)', flexShrink: 0 }} />
          <span className="upcoming-title">即將扣款（未來 30 天）</span>
        </div>
        {upcoming.count > 0 && (
          <div className="upcoming-total-wrap tabular-nums">
            <span className="upcoming-total-count">共 {upcoming.count} 筆</span>
            <span className="upcoming-total-amt num-neg">
              -{formatTwdDollar(upcoming.totalAmount)}
            </span>
          </div>
        )}
      </div>

      {upcoming.count === 0 ? (
        <div className="upcoming-empty">
          {upcoming.activeRecurringCount === 0
            ? '目前尚無啟用中的定期支出'
            : '未來 30 天內無預定扣款項目'}
        </div>
      ) : (
        <>
          <div className="upcoming-list">
            {displayedItems.map((item) => (
              <div
                key={item.key}
                className={`upcoming-item ${item.isToday ? 'is-today' : ''}`}
              >
                <div className="upcoming-item-left">
                  <div className="upcoming-item-title-row">
                    <span className="upcoming-item-name" title={item.name}>
                      {item.name}
                    </span>
                    {FREQ_LABEL[item.frequency] && (
                      <span className={`upcoming-freq-tag ${item.frequency}`}>
                        {FREQ_LABEL[item.frequency]}
                      </span>
                    )}
                  </div>
                  <div className="upcoming-item-meta tabular-nums">
                    <span className={`upcoming-due-pill ${item.isToday ? 'today' : ''}`}>
                      {item.isToday ? '今日扣款' : `${item.daysUntil} 天後`}
                    </span>
                    <span className="upcoming-meta-date">{item.dueDate}</span>
                    <span className="upcoming-meta-sep">·</span>
                    <span className="upcoming-meta-acc" title={item.accountName}>
                      {item.accountName}
                    </span>
                    {item.isToday && item.isRecordedToday && (
                      <span className="upcoming-recorded-tag">已入帳</span>
                    )}
                  </div>
                </div>

                <div className="upcoming-item-amt tabular-nums num-neg">
                  -{formatTwdDollar(item.amount)}
                </div>
              </div>
            ))}
          </div>

          {hiddenCount > 0 && (
            <button
              type="button"
              className="upcoming-toggle-btn"
              onClick={() => setExpanded((prev) => !prev)}
            >
              <span>{expanded ? '收合部分項目' : `展開其餘 ${hiddenCount} 筆待扣項目`}</span>
              {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          )}
        </>
      )}
    </div>
  );
}
