import { useMemo } from 'react';
import { useExpense } from '../context/ExpenseContext';
import { formatTwdDollar as fmt, round2 } from '../utils/formatters';
import { getCategoryIcon } from '../utils/categories';
import { getCategoryColor } from '../utils/categoryColors';
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';

const MONTH_NAMES = ['1月','2月','3月','4月','5月','6月','7月','8月','9月','10月','11月','12月'];

function formatCompactAxis(val) {
  const n = Number(val) || 0;
  if (n >= 10000) {
    const w = n / 10000;
    return `${Number.isInteger(w) ? w : w.toFixed(1)}萬`;
  }
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

export default function ChartPage() {
  const { transactions, filteredTransactions, theme, viewYear, viewMonth, categoryIcons } = useExpense();

  const textColor = theme === 'dark' ? '#e8e8f5' : '#18182e';
  const mutedAxisColor = theme === 'dark' ? '#9a9ab8' : '#5d617a';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const tooltipBg = theme === 'dark' ? '#1f1f2e' : '#ffffff';

  const expenseByCat = useMemo(() => (
    filteredTransactions
      .filter(t => t.type === 'expense')
      .reduce((acc, t) => {
        const f = acc.find(x => x.name === t.category);
        if (f) f.value = round2(f.value + Number(t.amount));
        else acc.push({ name: t.category, value: round2(Number(t.amount)) });
        return acc;
      }, [])
      .sort((a, b) => b.value - a.value)
  ), [filteredTransactions]);

  const incomeByCat = useMemo(() => (
    filteredTransactions
      .filter(t => t.type === 'income')
      .reduce((acc, t) => {
        const f = acc.find(x => x.name === t.category);
        if (f) f.value = round2(f.value + Number(t.amount));
        else acc.push({ name: t.category, value: round2(Number(t.amount)) });
        return acc;
      }, [])
      .sort((a, b) => b.value - a.value)
  ), [filteredTransactions]);

  const expenseTotal = round2(expenseByCat.reduce((sum, item) => sum + item.value, 0));
  const incomeTotal = round2(incomeByCat.reduce((sum, item) => sum + item.value, 0));

  // Last 6 months income & expense trend ending at (viewYear, viewMonth)
  const sixMonthTrend = useMemo(() => {
    const list = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(viewYear, viewMonth - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      const monthTxs = (transactions || []).filter(t => (t.date || '').startsWith(prefix));
      const inc = round2(monthTxs.filter(t => t.type === 'income').reduce((s, t) => s + (Number(t.amount) || 0), 0));
      const exp = round2(monthTxs.filter(t => t.type === 'expense').reduce((s, t) => s + (Number(t.amount) || 0), 0));
      list.push({
        key: prefix,
        label: y !== viewYear ? `${String(y).slice(2)}/${m + 1}月` : `${m + 1}月`,
        fullLabel: `${y} 年 ${m + 1} 月`,
        income: inc,
        expense: exp,
        balance: round2(inc - exp),
      });
    }
    return list;
  }, [transactions, viewYear, viewMonth]);

  const hasTrendData = sixMonthTrend.some(m => m.income > 0 || m.expense > 0);

  const tooltipStyle = {
    backgroundColor: tooltipBg,
    border: '1px solid var(--border)',
    borderRadius: '12px',
    color: textColor,
  };

  if (expenseByCat.length === 0 && incomeByCat.length === 0 && !hasTrendData) {
    return (
      <div className="chart-page">
        <div className="empty-tx" style={{ marginTop: '3rem' }}>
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
                {data.map((entry, i) => (
                  <Cell key={entry.name} fill={getCategoryColor(entry.name, i)} stroke="transparent" />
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
            const color = getCategoryColor(item.name, i);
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
        `支出分佈（${viewYear} 年 ${MONTH_NAMES[viewMonth]}）`,
        expenseByCat,
        expenseTotal,
        '總支出',
        expenseTotal > 0 ? 'num-neg' : ''
      )}

      {incomeByCat.length > 0 && renderDonutSection(
        `收入分佈（${viewYear} 年 ${MONTH_NAMES[viewMonth]}）`,
        incomeByCat,
        incomeTotal,
        '總收入',
        incomeTotal > 0 ? 'num-pos' : ''
      )}

      {expenseByCat.length === 0 && incomeByCat.length === 0 && (
        <div className="chart-card chart-full-span">
          <div className="empty-tx" style={{ padding: '2rem 1rem' }}>
            <p>{viewYear} 年 {MONTH_NAMES[viewMonth]} 尚無收支資料</p>
          </div>
        </div>
      )}

      {/* ── 近六個月收支趨勢長條圖（收入紅柱、支出綠柱、結餘正紅負綠） ── */}
      {hasTrendData && (
        <div className="chart-card chart-full-span chart-trend-card">
          <div className="chart-trend-header">
            <div>
              <h3 style={{ marginBottom: '0.2rem' }}>近六個月收支趨勢</h3>
              <span className="chart-trend-sub">
                {sixMonthTrend[0]?.fullLabel} ～ {sixMonthTrend[sixMonthTrend.length - 1]?.fullLabel}
              </span>
            </div>
            <div className="chart-trend-legend">
              <span className="trend-legend-item">
                <span className="dot-red" /> 收入
              </span>
              <span className="trend-legend-item">
                <span className="dot-green" /> 支出
              </span>
            </div>
          </div>

          <div className="chart-trend-bar-wrap">
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={sixMonthTrend} margin={{ top: 10, right: 8, left: -12, bottom: 0 }} barGap={4}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatCompactAxis}
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(val, name) => [fmt(val), name]}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.fullLabel || ''}
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: textColor }}
                  cursor={{ fill: theme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' }}
                />
                <Bar dataKey="income" name="收入" fill="#f87171" radius={[6, 6, 0, 0]} maxBarSize={26} />
                <Bar dataKey="expense" name="支出" fill="#34d399" radius={[6, 6, 0, 0]} maxBarSize={26} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="trend-balance-grid">
            {sixMonthTrend.map(m => (
              <div key={m.key} className="trend-balance-cell">
                <span className="trend-cell-month">{m.label} 結餘</span>
                <span className={`trend-cell-val tabular-nums ${m.balance > 0 ? 'num-pos' : m.balance < 0 ? 'num-neg' : ''}`}>
                  {m.balance > 0 ? '+' : m.balance < 0 ? '-' : ''}{fmt(Math.abs(m.balance))}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
