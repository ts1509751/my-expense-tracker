import { useExpense } from '../context/ExpenseContext';
import { formatTwdDollar as fmt, round2 } from '../utils/formatters';
import { getCategoryIcon } from '../utils/categories';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

const COLORS = [
  '#4a9eff', '#f87171', '#34d399', '#fbbf24',
  '#a78bfa', '#ec4899', '#06b6d4', '#f97316',
  '#84cc16', '#14b8a6', '#e879f9', '#fb7185',
];

export default function ChartPage() {
  const { filteredTransactions, theme, viewYear, viewMonth, categoryIcons } = useExpense();
  const MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

  const textColor = theme === 'dark' ? '#e8e8f5' : '#18182e';
  const tooltipBg = theme === 'dark' ? '#1f1f2e' : '#ffffff';

  const expenseByCat = filteredTransactions
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => {
      const f = acc.find(x => x.name === t.category);
      if (f) f.value = round2(f.value + Number(t.amount));
      else acc.push({ name: t.category, value: round2(Number(t.amount)) });
      return acc;
    }, [])
    .sort((a, b) => b.value - a.value);

  const incomeByCat = filteredTransactions
    .filter(t => t.type === 'income')
    .reduce((acc, t) => {
      const f = acc.find(x => x.name === t.category);
      if (f) f.value = round2(f.value + Number(t.amount));
      else acc.push({ name: t.category, value: round2(Number(t.amount)) });
      return acc;
    }, [])
    .sort((a, b) => b.value - a.value);

  const expenseTotal = round2(expenseByCat.reduce((sum, item) => sum + item.value, 0));
  const incomeTotal = round2(incomeByCat.reduce((sum, item) => sum + item.value, 0));

  const tooltipStyle = {
    backgroundColor: tooltipBg,
    border: '1px solid var(--border)',
    borderRadius: '12px',
    color: textColor,
  };

  if (expenseByCat.length === 0 && incomeByCat.length === 0) {
    return (
      <div className="chart-page">
        <div className="empty-tx" style={{ marginTop: '3rem' }}>
          <div style={{ fontSize: '3rem' }}>📊</div>
          <p>此月份尚無收支資料</p>
        </div>
      </div>
    );
  }

  const renderDonutSection = (title, data, total, centerLabel, totalClass) => (
    <div className="chart-card">
      <h3>{title}</h3>
      <div className="chart-donut-layout">
        <div className="chart-donut-wrap">
          <ResponsiveContainer width="100%" height={230}>
            <PieChart>
              <Pie
                data={data}
                cx="50%"
                cy="50%"
                innerRadius={64}
                outerRadius={98}
                paddingAngle={data.length > 1 ? 2 : 0}
                dataKey="value"
                stroke="none"
              >
                {data.map((_, i) => (
                  <Cell key={i} fill={COLORS[i % COLORS.length]} stroke="transparent" />
                ))}
              </Pie>
              <Tooltip
                formatter={(val) => fmt(val)}
                contentStyle={tooltipStyle}
                itemStyle={{ color: textColor }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="chart-donut-center" aria-hidden="true">
            <span className="chart-donut-center-label">{centerLabel}</span>
            <span className={`chart-donut-center-val tabular-nums ${totalClass}`}>
              {fmt(total)}
            </span>
          </div>
        </div>

        <div className="chart-legend-list" role="list">
          {data.map((item, i) => {
            const pct = total > 0 ? ((item.value / total) * 100).toFixed(1) : '0.0';
            const color = COLORS[i % COLORS.length];
            return (
              <div key={item.name} className="chart-legend-row" role="listitem">
                <div className="chart-legend-left">
                  <span className="chart-legend-dot" style={{ backgroundColor: color }} />
                  <span className="chart-legend-icon">{getCategoryIcon(item.name, categoryIcons)}</span>
                  <span className="chart-legend-name" title={item.name}>{item.name}</span>
                </div>
                <div className="chart-legend-right">
                  <span className="chart-legend-amt tabular-nums">{fmt(item.value)}</span>
                  <span className="chart-legend-pct tabular-nums">{pct}%</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <div className="chart-page">
      {expenseByCat.length > 0 && renderDonutSection(
        `💸 支出分佈（${viewYear} 年 ${MONTH_NAMES[viewMonth]}）`,
        expenseByCat,
        expenseTotal,
        '總支出',
        'text-danger'
      )}

      {incomeByCat.length > 0 && renderDonutSection(
        `💵 收入分佈（${viewYear} 年 ${MONTH_NAMES[viewMonth]}）`,
        incomeByCat,
        incomeTotal,
        '總收入',
        'text-success'
      )}
    </div>
  );
}
