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
 */

import { round2, roundShares, resolveInvestmentAmounts } from './formatters.js';

function formatShortDate(dateStr) {
  if (!dateStr || typeof dateStr !== 'string') return '';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[0].slice(2)}/${parts[1]}/${parts[2]}`;
}

function resolveTxTwdValue(rawAmt, storedTwd, currency, exchangeRate) {
  if (currency === 'TWD') return { value: round2(rawAmt), hasRate: true };
  if (storedTwd !== undefined && storedTwd !== null && storedTwd !== '') {
    return { value: round2(Number(storedTwd)), hasRate: true };
  }
  const rate = Number(exchangeRate) || 0;
  if (rate > 0) return { value: round2(rawAmt * rate), hasRate: true };
  return { value: 0, hasRate: false };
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
    const cur = tx.currency || 'TWD';
    if (cur === 'USD') {
      usdCount += 1;
      const hasRate =
        (tx.twdTotalAmount !== undefined && tx.twdTotalAmount !== null && tx.twdTotalAmount !== '') ||
        Number(tx.exchangeRate) > 0;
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
 *  1. costTimeline：持倉總成本隨時間變化
 *  2. allocation：目前持倉標的成本占比（含金額模式與股數模式）
 *  3. realizedPnLTimeline：累計已實現損益（僅在有賣出紀錄時產生）
 */
export function buildInvestmentChartData(
  investments = [],
  { currencyView = 'TWD', includeConvertedUsd = true } = {}
) {
  const view = currencyView === 'USD' ? 'USD' : 'TWD';
  const currencyMeta = inspectInvestmentCurrencies(investments);

  // 依日期升冪排序（同日再依 createdAt 升冪）
  const chronoSorted = [...(investments || [])]
    .filter(tx => tx && tx.date)
    .sort((a, b) => {
      const d = new Date(a.date) - new Date(b.date);
      return d !== 0 ? d : (a.createdAt || 0) - (b.createdAt || 0);
    });

  // 追蹤每個標的的持倉狀態（同時追蹤原幣與已換算台幣，與 InvestmentContext 邏輯對齊）
  const symbolMap = {};
  const costByDateMap = new Map(); // date -> { date, totalCost, txCount }
  const sellByDateMap = new Map(); // date -> { date, dailyPnL, sellCount }

  let convertedUsdHoldingCount = 0;
  let totalSellCount = 0;
  let unconvertedUsdCost = 0;

  for (const tx of chronoSorted) {
    const cur = tx.currency || 'TWD';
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

    // 即使未納入 TWD 視角，仍追蹤未填匯率的美金持倉成本作為提示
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
      // 單獨追蹤未填匯率美金持倉餘額（給 TWD 視角顯示「另有 US$... 未填匯率」）
      if (view === 'TWD' && cur === 'USD' && !hasRate) {
        if (tx.action === 'buy') {
          pos.unconvertedCost = round2(pos.unconvertedCost + resolvedTotal);
          pos.currentShares = roundShares(pos.currentShares + shares);
        } else if (tx.action === 'sell') {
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
    if (tx.action === 'buy') {
      pos.viewCost = round2(pos.viewCost + amountInView);
      pos.currentShares = roundShares(pos.currentShares + shares);
    } else if (tx.action === 'sell') {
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
      const existingSell = sellByDateMap.get(tx.date) || { date: tx.date, dailyPnL: 0, sellCount: 0 };
      existingSell.dailyPnL = round2(existingSell.dailyPnL + pnl);
      existingSell.sellCount += 1;
      sellByDateMap.set(tx.date, existingSell);
    }

    // 計算此筆交易後，目前視角下所有標的的持倉總成本
    const snapshotTotalCost = round2(
      Object.values(symbolMap).reduce((sum, item) => sum + item.viewCost, 0)
    );
    const existingDateEntry = costByDateMap.get(tx.date);
    costByDateMap.set(tx.date, {
      date: tx.date,
      shortDate: formatShortDate(tx.date),
      totalCost: snapshotTotalCost,
      txCount: (existingDateEntry?.txCount || 0) + 1,
    });
  }

  // 彙總目前所有持倉標的與占比
  const activePositions = Object.values(symbolMap).filter((p) => p.viewCost > 0);
  convertedUsdHoldingCount = activePositions.filter((p) => p.isConvertedFromUsd).length;
  unconvertedUsdCost = round2(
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

  // 時間軸陣列
  const costTimeline = Array.from(costByDateMap.values());

  // 累計已實現損益時間軸
  let runningPnL = 0;
  const realizedPnLTimeline = Array.from(sellByDateMap.values()).map((entry) => {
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
    currentTotalCost,
    allocation,
    allocationSum,
    costTimeline,
    hasSellRecords: totalSellCount > 0,
    totalSellCount,
    totalRealizedPnL,
    realizedPnLTimeline,
  };
}
