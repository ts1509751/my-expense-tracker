/**
 * 投資成本與已實現損益圖表計算工具（純函式，不串接即時股價、不計算未實現損益）。
 *
 * 計算規則與 InvestmentContext.jsx 完全一致：
 *  - 同時支援「股數模式」與「金額模式」紀錄。
 *  - 台幣（TWD）與美金（USD）分開統計，絕不把不同幣別直接相加：
 *    * TWD 視角（includeConvertedUsd = true）：納入台幣標的＋「已填寫匯率」之美金標的（依紀錄匯率換算台幣並註記），
 *      其目前持倉總成本與投資頁上方「目前持股總成本（NT$）」精確一致；未填匯率之美金絕不混入。
 *    * TWD 視角（includeConvertedUsd = false）：僅統計純台幣標的。
 *    * USD 視角：僅統計 currency === 'USD' 的標的，一律顯示美金原額（US$）。
 *  - 折線圖（costTimeline）與占比圖（allocation）共用同一份 symbolMap 來源與逐筆累計邏輯，
 *    確保折線圖末端累計值與目前總成本、占比加總完全一致，且橫軸嚴格止於最後一筆交易日期。
 */

import { round2, roundShares, resolveInvestmentAmounts } from './formatters.js';

/**
 * 將各種可能的日期格式（YYYY-MM-DD、YYYY/M/D、ISO 字串、Date、Firestore Timestamp）
 * 統一正規化為標準 YYYY-MM-DD 字串；無法解析則回傳 null。
 */
export function normalizeInvestmentDate(rawDate) {
  if (!rawDate) return null;

  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim();
    if (!trimmed) return null;

    // 支援 YYYY-MM-DD、YYYY/M/D、YYYY-M-D 及後面帶時間的 ISO 字串
    const match = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
    if (match) {
      const y = Number(match[1]);
      const m = Number(match[2]);
      const d = Number(match[3]);
      if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
        return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      }
    }

    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = parsed.getMonth() + 1;
      const d = parsed.getDate();
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    return null;
  }

  // Firestore Timestamp ({ seconds } 或 { toDate() }) 或原生 Date
  if (typeof rawDate === 'object') {
    let dt = null;
    if (rawDate instanceof Date) {
      dt = rawDate;
    } else if (typeof rawDate.toDate === 'function') {
      dt = rawDate.toDate();
    } else if (typeof rawDate.seconds === 'number') {
      dt = new Date(rawDate.seconds * 1000);
    }
    if (dt && !Number.isNaN(dt.getTime())) {
      const y = dt.getFullYear();
      const m = dt.getMonth() + 1;
      const d = dt.getDate();
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return null;
}

function toCreatedAtMs(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const n = Number(val);
    if (Number.isFinite(n)) return n;
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (val && typeof val === 'object') {
    if (typeof val.toMillis === 'function') {
      const ms = val.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof val.seconds === 'number') return val.seconds * 1000;
    if (val instanceof Date && !Number.isNaN(val.getTime())) return val.getTime();
  }
  return 0;
}

function formatShortDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[0].slice(2)}/${parts[1]}/${parts[2]}`;
}

function resolveTxTwdValue(rawAmt, storedTwd, currency, exchangeRate) {
  if (currency === 'TWD') return { value: round2(rawAmt), hasRate: true };
  if (storedTwd !== undefined && storedTwd !== null && storedTwd !== '') {
    const numStored = Number(storedTwd);
    if (Number.isFinite(numStored) && (numStored > 0 || rawAmt === 0)) {
      return { value: round2(numStored), hasRate: true };
    }
  }
  const rate = Number(exchangeRate) || 0;
  if (rate > 0) return { value: round2(rawAmt * rate), hasRate: true };
  return { value: 0, hasRate: false };
}

/**
 * 依據實際最大值動態計算縱軸上限與等距刻度（不寫死任何上限，確保上限恆 >= 實際最大值）。
 */
export function buildDynamicYAxisScale(maxValue, segments = 4) {
  const safeMax = Number.isFinite(Number(maxValue)) && Number(maxValue) > 0 ? Number(maxValue) : 0;
  if (safeMax <= 0) {
    return { max: 1000, ticks: [0, 250, 500, 750, 1000] };
  }

  const rawStep = safeMax / segments;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const normalized = rawStep / magnitude;

  // 選擇美觀且緊湊的步長倍數，讓最大刻度自然略高於實際最大值
  let niceFactor = 10;
  if (normalized <= 1) niceFactor = 1;
  else if (normalized <= 1.25) niceFactor = 1.25;
  else if (normalized <= 1.5) niceFactor = 1.5;
  else if (normalized <= 2) niceFactor = 2;
  else if (normalized <= 2.5) niceFactor = 2.5;
  else if (normalized <= 3) niceFactor = 3;
  else if (normalized <= 4) niceFactor = 4;
  else if (normalized <= 5) niceFactor = 5;
  else if (normalized <= 6) niceFactor = 6;
  else if (normalized <= 8) niceFactor = 8;

  let step = niceFactor * magnitude;
  // 若浮點誤差造成 step * segments 略小於 safeMax，微調往上取
  if (step * segments < safeMax) {
    step = Math.ceil(safeMax / segments / (magnitude / 4)) * (magnitude / 4);
  }

  const ticks = [];
  for (let i = 0; i <= segments; i += 1) {
    ticks.push(round2(step * i));
  }
  const max = ticks[ticks.length - 1];
  return { max, ticks };
}

/**
 * 檢查投資清單包含哪些幣別。
 */
export function inspectInvestmentCurrencies(investments = []) {
  let twdCount = 0;
  let usdCount = 0;
  let usdWithRateCount = 0;
  let usdWithoutRateCount = 0;

  for (const tx of investments || []) {
    if (!tx) continue;
    const cur = String(tx.currency || 'TWD').trim().toUpperCase();
    if (cur === 'USD') {
      usdCount += 1;
      const numStoredTwd =
        tx.twdTotalAmount !== undefined && tx.twdTotalAmount !== null && tx.twdTotalAmount !== ''
          ? Number(tx.twdTotalAmount)
          : 0;
      const hasRate = (Number.isFinite(numStoredTwd) && numStoredTwd > 0) || Number(tx.exchangeRate) > 0;
      if (hasRate) usdWithRateCount += 1;
      else usdWithoutRateCount += 1;
    } else {
      twdCount += 1;
    }
  }

  return {
    twdCount,
    usdCount,
    usdWithRateCount,
    usdWithoutRateCount,
    hasTwd: twdCount > 0,
    hasUsd: usdCount > 0,
  };
}

/**
 * 依據指定幣別視角，計算三張投資圖表所需資料：
 *  1. costTimeline：持倉總成本隨時間變化（與 allocation 共用同一份資料與累計狀態）
 *  2. allocation：目前持倉標的成本占比（含金額模式與股數模式）
 *  3. realizedPnLTimeline：累計已實現損益（僅在有賣出紀錄時產生）
 */
export function buildInvestmentChartData(
  investments = [],
  { currencyView = 'TWD', includeConvertedUsd = true } = {}
) {
  const view = currencyView === 'USD' ? 'USD' : 'TWD';
  const currencyMeta = inspectInvestmentCurrencies(investments);

  // 正規化日期與時間戳，嚴格依 YYYY-MM-DD 升冪排序（缺日期舊紀錄排在最前，確保併入累計且不產生假日期）
  const chronoSorted = (investments || [])
    .filter((tx) => Boolean(tx))
    .map((tx, idx) => ({
      tx,
      normDate: normalizeInvestmentDate(tx.date),
      createdAtMs: toCreatedAtMs(tx.createdAt),
      idx,
    }))
    .sort((a, b) => {
      if (a.normDate === null && b.normDate !== null) return -1;
      if (a.normDate !== null && b.normDate === null) return 1;
      if (a.normDate !== null && b.normDate !== null && a.normDate !== b.normDate) {
        return a.normDate < b.normDate ? -1 : 1;
      }
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.idx - b.idx;
    });

  // 追蹤每個標的的持倉狀態（與 InvestmentContext 邏輯完全對齊）
  const symbolMap = {};
  const costByDateMap = new Map(); // normDate -> { date, shortDate, totalCost, txCount }
  const sellByDateMap = new Map(); // normDate -> { date, dailyPnL, sellCount }

  let totalSellCount = 0;
  let undatedIncludedCount = 0;

  for (const { tx, normDate } of chronoSorted) {
    const cur = String(tx.currency || 'TWD').trim().toUpperCase();
    const action = String(tx.action || 'buy').trim().toLowerCase();
    const sym = (tx.symbol || '').trim() || '未命名標的';
    const key = `${sym}__${cur}`;

    const { turnover, totalAmount: resolvedTotal, shares } = resolveInvestmentAmounts(tx);
    const { value: twdTotal, hasRate } = resolveTxTwdValue(
      resolvedTotal,
      tx.twdTotalAmount,
      cur,
      tx.exchangeRate
    );
    const { value: twdTurnover } = resolveTxTwdValue(
      turnover,
      tx.twdTurnover,
      cur,
      tx.exchangeRate
    );

    // 判斷此筆是否納入目前幣別視角
    let includedInView = false;
    let amountInView = 0;
    let turnoverInView = 0;

    if (view === 'USD') {
      if (cur === 'USD') {
        includedInView = true;
        amountInView = resolvedTotal;
        turnoverInView = turnover;
      }
    } else {
      // view === 'TWD'
      if (cur === 'TWD') {
        includedInView = true;
        amountInView = resolvedTotal;
        turnoverInView = turnover;
      } else if (cur === 'USD' && includeConvertedUsd && hasRate) {
        includedInView = true;
        amountInView = twdTotal;
        turnoverInView = twdTurnover;
      }
    }

    if (!symbolMap[key]) {
      symbolMap[key] = {
        key,
        symbol: sym,
        currency: cur,
        assetType: tx.assetType || 'stock',
        isConvertedFromUsd: view === 'TWD' && cur === 'USD',
        hasAmountMode: tx.inputMode === 'amount',
        currentShares: 0,
        viewCost: 0,
        unconvertedCost: 0,
        realizedPnL: 0,
      };
    }

    const pos = symbolMap[key];
    if (tx.inputMode === 'amount') pos.hasAmountMode = true;

    if (!includedInView) {
      // 單獨追蹤未填匯率美金持倉餘額（給 TWD 視角顯示提示，絕不混入台幣）
      if (view === 'TWD' && cur === 'USD' && !hasRate) {
        if (action === 'buy') {
          pos.unconvertedCost = round2(pos.unconvertedCost + resolvedTotal);
          pos.currentShares = roundShares(pos.currentShares + shares);
        } else if (action === 'sell') {
          let ratio = 0;
          if (pos.currentShares > 0 && shares > 0) {
            const soldSh = Math.min(shares, pos.currentShares);
            ratio = soldSh / pos.currentShares;
            pos.currentShares = Math.max(0, roundShares(pos.currentShares - shares));
          } else if (pos.unconvertedCost > 0) {
            ratio = Math.min(1, turnover / pos.unconvertedCost);
          }
          pos.unconvertedCost = Math.max(0, round2(pos.unconvertedCost * (1 - ratio)));
        }
      }
      continue;
    }

    // 更新該標的在目前視角下的持倉成本與已實現損益
    if (action === 'buy') {
      pos.viewCost = round2(pos.viewCost + amountInView);
      pos.currentShares = roundShares(pos.currentShares + shares);
    } else if (action === 'sell') {
      let costOfSold = 0;
      if (pos.currentShares > 0 && shares > 0) {
        const avgCost = pos.viewCost / pos.currentShares;
        const sharesToSell = Math.min(shares, pos.currentShares);
        costOfSold = round2(avgCost * sharesToSell);
        pos.currentShares = Math.max(0, roundShares(pos.currentShares - shares));
      } else if (pos.viewCost > 0) {
        costOfSold = Math.min(pos.viewCost, turnoverInView);
      }

      const pnl = round2(amountInView - costOfSold);
      pos.realizedPnL = round2(pos.realizedPnL + pnl);
      pos.viewCost = Math.max(0, round2(pos.viewCost - costOfSold));

      totalSellCount += 1;
      if (normDate) {
        const existingSell = sellByDateMap.get(normDate) || {
          date: normDate,
          dailyPnL: 0,
          sellCount: 0,
        };
        existingSell.dailyPnL = round2(existingSell.dailyPnL + pnl);
        existingSell.sellCount += 1;
        sellByDateMap.set(normDate, existingSell);
      }
    }

    if (!normDate) {
      undatedIncludedCount += 1;
      continue;
    }

    // 計算此筆交易後，目前視角下所有標的的持倉總成本
    const snapshotTotalCost = round2(
      Object.values(symbolMap).reduce((sum, item) => sum + item.viewCost, 0)
    );
    const existingDateEntry = costByDateMap.get(normDate);
    costByDateMap.set(normDate, {
      date: normDate,
      shortDate: formatShortDate(normDate),
      totalCost: snapshotTotalCost,
      txCount: (existingDateEntry?.txCount || 0) + 1,
    });
  }

  // 彙總目前所有持倉標的與占比
  const activePositions = Object.values(symbolMap).filter((p) => p.viewCost > 0);
  const convertedUsdHoldingCount = activePositions.filter((p) => p.isConvertedFromUsd).length;
  const unconvertedUsdCost = round2(
    Object.values(symbolMap).reduce((sum, p) => sum + p.unconvertedCost, 0)
  );

  const currentTotalCost = round2(
    activePositions.reduce((sum, p) => sum + p.viewCost, 0)
  );

  const allocation = activePositions
    .map((p) => ({
      key: p.key,
      symbol: p.symbol,
      currency: p.currency,
      assetType: p.assetType,
      isConvertedFromUsd: p.isConvertedFromUsd,
      hasAmountMode: p.hasAmountMode,
      cost: round2(p.viewCost),
      percent: currentTotalCost > 0 ? Math.round((p.viewCost / currentTotalCost) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.cost - a.cost);

  const allocationSum = round2(allocation.reduce((sum, a) => sum + a.cost, 0));

  // 時間軸依標準日期嚴格升冪排序並補上當日成本淨變動
  const sortedTimelineRaw = Array.from(costByDateMap.values()).sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0
  );

  let prevCost = 0;
  const costTimeline = sortedTimelineRaw.map((entry) => {
    const dailyDelta = round2(entry.totalCost - prevCost);
    prevCost = entry.totalCost;
    return {
      ...entry,
      dailyDelta,
    };
  });

  // 計算時間軸最大值與高點，供縱軸動態尺度與核對摘要使用
  let maxTimelineCost = currentTotalCost;
  let peakPoint = costTimeline.length > 0 ? costTimeline[0] : null;
  for (const pt of costTimeline) {
    if (pt.totalCost >= maxTimelineCost) {
      maxTimelineCost = pt.totalCost;
    }
    if (!peakPoint || pt.totalCost >= peakPoint.totalCost) {
      peakPoint = pt;
    }
  }
  maxTimelineCost = round2(maxTimelineCost);

  const yAxisScale = buildDynamicYAxisScale(maxTimelineCost, 4);
  const timelineStartDate = costTimeline.length > 0 ? costTimeline[0].date : null;
  const timelineEndDate =
    costTimeline.length > 0 ? costTimeline[costTimeline.length - 1].date : null;

  // 累計已實現損益時間軸（依日期升冪排序）
  let runningPnL = 0;
  const realizedPnLTimeline = Array.from(sellByDateMap.values())
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((entry) => {
      runningPnL = round2(runningPnL + entry.dailyPnL);
      return {
        date: entry.date,
        shortDate: formatShortDate(entry.date),
        dailyPnL: entry.dailyPnL,
        cumulativePnL: runningPnL,
        sellCount: entry.sellCount,
      };
    });

  const totalRealizedPnL = round2(
    Object.values(symbolMap).reduce((sum, p) => sum + p.realizedPnL, 0)
  );

  return {
    currencyView: view,
    includeConvertedUsd: view === 'TWD' ? Boolean(includeConvertedUsd) : false,
    currencyMeta,
    convertedUsdHoldingCount,
    unconvertedUsdCost,
    undatedIncludedCount,
    currentTotalCost,
    allocation,
    allocationSum,
    costTimeline,
    maxTimelineCost,
    peakPoint,
    yAxisScale,
    timelineStartDate,
    timelineEndDate,
    hasSellRecords: totalSellCount > 0,
    totalSellCount,
    totalRealizedPnL,
    realizedPnLTimeline,
  };
}
