import { useState, useMemo } from 'react';
import { useExpense } from '../../context/ExpenseContext';
import {
  formatCurrencyRounded,
  formatCurrency,
} from '../../utils/formatters';
import { getCategoryColor } from '../../utils/categoryColors';
import {
  inspectInvestmentCurrencies,
  buildInvestmentChartData,
} from '../../utils/investmentCharts';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  ComposedChart,
  Bar,
  Line,
  ReferenceLine,
} from 'recharts';

function formatCompactMoney(val, currency = 'TWD') {
  const n = Number(val) || 0;
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (currency === 'USD') {
    if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
    return `${sign}$${Math.round(abs)}`;
  }
  if (abs >= 10000) {
    const w = abs / 10000;
    return `${sign}${Number.isInteger(w) ? w : w.toFixed(1)}萬`;
  }
  if (abs >= 1000) return `${sign}${Math.round(abs / 1000)}k`;
  return `${sign}${Math.round(abs)}`;
}

export default function InvestmentCharts({ investments = [] }) {
  const { theme } = useExpense();
  const currencyMeta = useMemo(() => inspectInvestmentCurrencies(investments), [investments]);

  // 預設優先顯示台幣；若完全沒有台幣紀錄且有美金紀錄則自動切到美金
  const [selectedCurrency, setSelectedCurrency] = useState(() =>
    !currencyMeta.hasTwd && currencyMeta.hasUsd ? 'USD' : 'TWD'
  );
  const [includeConvertedUsd, setIncludeConvertedUsd] = useState(true);

  const effectiveCurrency =
    selectedCurrency === 'USD' && !currencyMeta.hasUsd
      ? 'TWD'
      : selectedCurrency === 'TWD' && !currencyMeta.hasTwd && currencyMeta.hasUsd
      ? 'USD'
      : selectedCurrency;

  const chartData = useMemo(
    () =>
      buildInvestmentChartData(investments, {
        currencyView: effectiveCurrency,
        includeConvertedUsd,
      }),
    [investments, effectiveCurrency, includeConvertedUsd]
  );

  const textColor = theme === 'dark' ? '#e8e8f5' : '#18182e';
  const mutedAxisColor = theme === 'dark' ? '#9a9ab8' : '#5d617a';
  const gridColor = theme === 'dark' ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
  const tooltipBg = theme === 'dark' ? '#1f1f2e' : '#ffffff';

  const tooltipStyle = {
    backgroundColor: tooltipBg,
    border: '1px solid var(--border)',
    borderRadius: '12px',
    color: textColor,
    fontSize: '0.82rem',
  };

  const cur = chartData.currencyView;

  if (!investments || investments.length === 0) {
    return (
      <div className="empty-tx desktop-card" style={{ padding: '3rem 1rem' }}>
        <p style={{ fontWeight: 600 }}>尚無投資交易紀錄，新增後將自動繪製成本與損益圖表</p>
      </div>
    );
  }

  return (
    <div className="inv-charts-container">
      {/* ── 幣別切換與匯率註記列（台幣與美金分開顯示，不混算） ── */}
      <div className="desktop-card inv-charts-toolbar">
        <div className="inv-charts-toolbar-top">
          <div className="inv-currency-switch" role="tablist" aria-label="投資圖表幣別切換">
            {currencyMeta.hasTwd && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveCurrency === 'TWD'}
                className={`inv-currency-switch-btn ${effectiveCurrency === 'TWD' ? 'active' : ''}`}
                onClick={() => setSelectedCurrency('TWD')}
              >
                台幣（TWD）
              </button>
            )}
            {currencyMeta.hasUsd && (
              <button
                type="button"
                role="tab"
                aria-selected={effectiveCurrency === 'USD'}
                className={`inv-currency-switch-btn ${effectiveCurrency === 'USD' ? 'active' : ''}`}
                onClick={() => setSelectedCurrency('USD')}
              >
                美金（USD 原額）
              </button>
            )}
          </div>

          {effectiveCurrency === 'TWD' && currencyMeta.usdWithRateCount > 0 && (
            <label className="inv-fx-toggle-label">
              <input
                type="checkbox"
                checked={includeConvertedUsd}
                onChange={(e) => setIncludeConvertedUsd(e.target.checked)}
              />
              <span>含已填匯率之美金（依紀錄匯率換算台幣）</span>
            </label>
          )}
        </div>

        <div className="inv-charts-note-bar">
          {effectiveCurrency === 'TWD' ? (
            <>
              <span>
                僅整理歷史投入成本與已實現損益（不含未實現損益）。
                {includeConvertedUsd && chartData.convertedUsdHoldingCount > 0
                  ? ' 美金標的已依交易紀錄內匯率換算為台幣。'
                  : ' 目前僅顯示純台幣標的。'}
              </span>
              {chartData.unconvertedUsdCost > 0 && (
                <span className="inv-charts-fx-warn tabular-nums">
                  另有 {formatCurrencyRounded(chartData.unconvertedUsdCost, 'USD')} 未填匯率美金未併入，請切換至「美金（USD 原額）」查看。
                </span>
              )}
            </>
          ) : (
            <span>
              美金視角一律以美金原額（US$）呈現，不與台幣混算；僅整理歷史成本與已實現損益。
            </span>
          )}
        </div>
      </div>

      {/* ── 圖表 1：持倉總成本隨時間變化圖 ── */}
      <div className="desktop-card inv-chart-card">
        <div className="inv-chart-card-header">
          <div>
            <h3 className="inv-chart-title">持倉總成本隨時間變化</h3>
            <span className="inv-chart-sub">依交易日期累計（買入增加、賣出依成本比例扣減）</span>
          </div>
          <div className="inv-chart-kpi">
            <span className="inv-chart-kpi-label">目前總成本</span>
            <span className="inv-chart-kpi-val tabular-nums">
              {formatCurrencyRounded(chartData.currentTotalCost, cur)}
            </span>
          </div>
        </div>

        {chartData.costTimeline.length === 0 ? (
          <div className="drilldown-empty-box">此幣別視角尚無交易紀錄</div>
        ) : (
          <div className="inv-chart-canvas-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart
                data={chartData.costTimeline}
                margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="invCostFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4a9eff" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#4a9eff" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactMoney(v, cur)}
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(val) => [formatCurrencyRounded(val, cur), '持倉總成本']}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.date}（當日 ${p.txCount} 筆交易）` : '';
                  }}
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: textColor }}
                />
                <Area
                  type="monotone"
                  dataKey="totalCost"
                  stroke="#4a9eff"
                  strokeWidth={2.5}
                  fill="url(#invCostFill)"
                  dot={chartData.costTimeline.length <= 15 ? { r: 3.5, fill: '#4a9eff' } : false}
                  activeDot={{ r: 5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* ── 圖表 2：依標的的成本占比圖（金額模式與股數模式皆計入） ── */}
      <div className="desktop-card inv-chart-card">
        <div className="inv-chart-card-header">
          <div>
            <h3 className="inv-chart-title">標的成本占比</h3>
            <span className="inv-chart-sub">
              共 {chartData.allocation.length} 檔持倉（含股數模式與金額模式）
            </span>
          </div>
        </div>

        {chartData.allocation.length === 0 ? (
          <div className="drilldown-empty-box">此幣別視角目前無持倉部位</div>
        ) : (
          <div className="chart-donut-layout inv-allocation-layout">
            <div className="chart-donut-wrap">
              <ResponsiveContainer width="100%" height={230}>
                <PieChart>
                  <Pie
                    data={chartData.allocation}
                    cx="50%"
                    cy="50%"
                    innerRadius={64}
                    outerRadius={98}
                    paddingAngle={chartData.allocation.length > 1 ? 2 : 0}
                    dataKey="cost"
                    nameKey="symbol"
                    stroke="none"
                  >
                    {chartData.allocation.map((entry, idx) => (
                      <Cell
                        key={entry.key}
                        fill={getCategoryColor(entry.symbol, idx)}
                        stroke="transparent"
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val, _name, props) => [
                      `${formatCurrencyRounded(val, cur)}（${props?.payload?.percent ?? 0}%）`,
                      props?.payload?.symbol || '成本',
                    ]}
                    contentStyle={tooltipStyle}
                    itemStyle={{ color: textColor }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="chart-donut-center" aria-hidden="true">
                <span className="chart-donut-center-label">持倉總成本</span>
                <span className="chart-donut-center-val tabular-nums">
                  {formatCurrencyRounded(chartData.currentTotalCost, cur)}
                </span>
              </div>
            </div>

            <div className="chart-legend-list" role="list">
              {chartData.allocation.map((item, idx) => {
                const color = getCategoryColor(item.symbol, idx);
                return (
                  <div key={item.key} className="chart-legend-row" role="listitem">
                    <div className="chart-legend-left">
                      <span className="chart-legend-dot" style={{ backgroundColor: color }} />
                      <span className="chart-legend-name" title={item.symbol}>{item.symbol}</span>
                      {item.isConvertedFromUsd && (
                        <span className="inv-chart-mini-tag">匯率換算</span>
                      )}
                      {item.hasAmountMode && (
                        <span className="inv-chart-mini-tag">金額記帳</span>
                      )}
                    </div>
                    <div className="chart-legend-right">
                      <span className="chart-legend-amt tabular-nums">
                        {formatCurrencyRounded(item.cost, cur)}
                      </span>
                      <span className="chart-legend-pct tabular-nums">{item.percent}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* ── 圖表 3：累計已實現損益圖（僅有賣出紀錄時繪製） ── */}
      {chartData.hasSellRecords ? (
        <div className="desktop-card inv-chart-card">
          <div className="inv-chart-card-header">
            <div>
              <h3 className="inv-chart-title">累計已實現損益</h3>
              <span className="inv-chart-sub">
                共 {chartData.totalSellCount} 筆賣出結算（長條為當日實現損益、折線為累計損益）
              </span>
            </div>
            <div className="inv-chart-kpi">
              <span className="inv-chart-kpi-label">累計損益</span>
              <span
                className={`inv-chart-kpi-val tabular-nums ${
                  chartData.totalRealizedPnL > 0
                    ? 'num-pos'
                    : chartData.totalRealizedPnL < 0
                    ? 'num-neg'
                    : ''
                }`}
              >
                {chartData.totalRealizedPnL > 0 ? '+' : ''}
                {formatCurrencyRounded(chartData.totalRealizedPnL, cur)}
              </span>
            </div>
          </div>

          <div className="inv-chart-canvas-wrap">
            <ResponsiveContainer width="100%" height={240}>
              <ComposedChart
                data={chartData.realizedPnLTimeline}
                margin={{ top: 10, right: 12, left: -8, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <ReferenceLine y={0} stroke={mutedAxisColor} strokeDasharray="3 3" />
                <XAxis
                  dataKey="shortDate"
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={{ stroke: gridColor }}
                  tickLine={false}
                  minTickGap={20}
                />
                <YAxis
                  tickFormatter={(v) => formatCompactMoney(v, cur)}
                  tick={{ fill: mutedAxisColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(val, name) => {
                    const num = Number(val) || 0;
                    const prefix = num > 0 ? '+' : '';
                    return [`${prefix}${formatCurrency(num, cur)}`, name];
                  }}
                  labelFormatter={(_, payload) => {
                    const p = payload?.[0]?.payload;
                    return p ? `${p.date}（賣出 ${p.sellCount} 筆）` : '';
                  }}
                  contentStyle={tooltipStyle}
                  itemStyle={{ color: textColor }}
                />
                <Bar dataKey="dailyPnL" name="單日已實現損益" maxBarSize={28} radius={[4, 4, 0, 0]}>
                  {chartData.realizedPnLTimeline.map((entry) => (
                    <Cell
                      key={entry.date}
                      fill={entry.dailyPnL >= 0 ? '#f87171' : '#34d399'}
                    />
                  ))}
                </Bar>
                <Line
                  type="monotone"
                  dataKey="cumulativePnL"
                  name="累計已實現損益"
                  stroke={chartData.totalRealizedPnL < 0 ? '#34d399' : '#f87171'}
                  strokeWidth={2.5}
                  dot={{ r: 3.5 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="inv-pnl-legend-row">
            <span className="trend-legend-item">
              <span className="dot-red" /> 獲利（正數）
            </span>
            <span className="trend-legend-item">
              <span className="dot-green" /> 虧損（負數）
            </span>
          </div>
        </div>
      ) : (
        <div className="desktop-card inv-chart-card inv-pnl-empty-note">
          此幣別視角目前尚無賣出紀錄，因此略過「已實現損益累計圖」；待有賣出結算後將自動顯示。
        </div>
      )}
    </div>
  );
}
