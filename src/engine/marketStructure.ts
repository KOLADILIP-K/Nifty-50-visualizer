import type { CandleBar, TimeframeKey } from "./types";

export type SwingKind = "HH" | "LH" | "HL" | "LL" | "SH" | "SL";

export interface SwingPivot {
  index: number;
  label: string;
  type: "high" | "low";
  price: number;
  priceTag: SwingKind;
  wr: number;
  wrTag: SwingKind;
  coincides: boolean;
}

export type DowTrendLabel =
  | "UPTREND (HH+HL)"
  | "DOWNTREND (LH+LL)"
  | "CONSOLIDATION (LH+HL)"
  | "EXPANSION (HH+LL)"
  | "WARMUP";

export type CoincidenceStatus =
  | "COINCIDING_BULLISH"
  | "COINCIDING_BEARISH"
  | "BULLISH_DIVERGENCE"
  | "BEARISH_DIVERGENCE"
  | "TRANSITION";

export interface DistanceMetric {
  targetPrice: number;
  targetWr: number;
  targetTag: SwingKind;
  targetLabel: string;
  barsAgo: number;
  pointsDiff: number;
  pctDiff: number;
  wrDiff: number;
  breached: boolean;
}

export interface NotCoincidingGap {
  isCoinciding: boolean;
  /** Exact W%R points needed for Williams %R to coincide with Price Dow structure (0 if coinciding) */
  wrGapPts: number;
  /** Human-readable explanation of how far price/W%R is from coinciding */
  howFarText: string;
  /** Bar lag between the last swing high/low alignment attempt */
  directionNeeded: "UP" | "DOWN" | "ALIGNED";
}

export interface MarketStructureSnapshot {
  currentIndex: number;
  currentLabel: string;
  currentPrice: number;
  currentWr: number;
  dowTrend: DowTrendLabel;
  wrStructure: string;
  coincidence: CoincidenceStatus;
  isCoinciding: boolean;
  gapIfNotCoinciding: NotCoincidingGap;
  coincidenceScore: number; // 0..100 alignment meter
  sequenceLabel: string;
  wrSequenceLabel: string;
  lastSwingHigh: SwingPivot | null;
  lastSwingLow: SwingPivot | null;
  lastHigherHigh: SwingPivot | null;
  lastHigherLow: SwingPivot | null;
  distFromSwingHigh: DistanceMetric | null;
  distFromSwingLow: DistanceMetric | null;
  distFromHigherHigh: DistanceMetric | null;
  distFromHigherLow: DistanceMetric | null;
  pivots: SwingPivot[];
}

export interface FiveYearDowWrRow {
  barIndex: number;
  label: string;
  dateStr: string;
  close: number;
  wr: number;
  dowTrend: DowTrendLabel;
  wrStructure: string;
  coincidence: CoincidenceStatus;
  isCoinciding: boolean;
  wrGapPts: number;
  howFarText: string;
  distHHPts: number | null;
  distHHPct: number | null;
  distHLPts: number | null;
  distHLPct: number | null;
}

export interface FiveYearDowWrSummary {
  tf: TimeframeKey;
  totalBars: number;
  evaluatedBars: number;
  coincidingCount: number;
  coincidingPct: number;
  bullishCoincCount: number;
  bearishCoincCount: number;
  notCoincidingCount: number;
  notCoincidingPct: number;
  bullishDivCount: number;
  bearishDivCount: number;
  transitionCount: number;
  avgWrGapWhenNotCoinciding: number;
  maxWrGapWhenNotCoinciding: number;
  avgDistHHPct: number;
  avgDistHLPct: number;
  dailyRows: FiveYearDowWrRow[];
}

function classifyHighPair(curr: number, prev: number | null): SwingKind {
  if (prev === null || !Number.isFinite(curr) || !Number.isFinite(prev)) return "SH";
  return curr >= prev ? "HH" : "LH";
}

function classifyLowPair(curr: number, prev: number | null): SwingKind {
  if (prev === null || !Number.isFinite(curr) || !Number.isFinite(prev)) return "SL";
  return curr >= prev ? "HL" : "LL";
}

function buildDistance(
  currentPrice: number,
  currentWr: number,
  currentIdx: number,
  pivot: SwingPivot | null,
  isHigh: boolean
): DistanceMetric | null {
  if (!pivot || pivot.price === 0) return null;
  const pointsDiff = currentPrice - pivot.price;
  const pctDiff = (pointsDiff / pivot.price) * 100;
  const wrDiff =
    Number.isFinite(currentWr) && Number.isFinite(pivot.wr) ? currentWr - pivot.wr : 0;
  const breached = isHigh ? currentPrice > pivot.price : currentPrice < pivot.price;
  return {
    targetPrice: pivot.price,
    targetWr: pivot.wr,
    targetTag: pivot.priceTag,
    targetLabel: pivot.label,
    barsAgo: Math.max(0, currentIdx - pivot.index),
    pointsDiff,
    pctDiff,
    wrDiff,
    breached,
  };
}

function computeNotCoincidingGap(
  coincidence: CoincidenceStatus,
  dowTrend: DowTrendLabel,
  curWr: number,
  curPrice: number,
  lastHighPrice: number | null,
  lastLowPrice: number | null,
  prevHighWr: number | null,
  lastHighWr: number | null,
  prevLowWr: number | null,
  lastLowWr: number | null,
  hTag: SwingKind | undefined,
  lTag: SwingKind | undefined,
  wrHTag: SwingKind,
  wrLTag: SwingKind
): NotCoincidingGap {
  if (coincidence === "COINCIDING_BULLISH" || coincidence === "COINCIDING_BEARISH") {
    return {
      isCoinciding: true,
      wrGapPts: 0,
      howFarText: "0.0 W%R pts (Coinciding)",
      directionNeeded: "ALIGNED",
    };
  }

  const safeWr = Number.isFinite(curWr) ? curWr : -50;

  // Check bullish gap: price has HH/HL or bullish bias, compute W%R deficit vs prevHighWr/prevLowWr
  if (dowTrend === "UPTREND (HH+HL)" || hTag === "HH" || lTag === "HL") {
    const targetWrHigh = prevHighWr ?? lastHighWr;
    const wrDeficitForHH =
      targetWrHigh !== null && wrHTag !== "HH" ? Math.max(0, targetWrHigh - safeWr) : 0;
    const targetWrLow = prevLowWr ?? lastLowWr;
    const wrDeficitForHL =
      targetWrLow !== null && wrLTag !== "HL" ? Math.max(0, targetWrLow - safeWr) : 0;
    const gap = Math.max(wrDeficitForHH, wrDeficitForHL);
    const roundedGap = Number((gap > 0 ? gap : Math.abs(-50 - safeWr)).toFixed(1));
    const priceGapHH = lastHighPrice !== null ? (curPrice - lastHighPrice).toFixed(1) : "—";
    return {
      isCoinciding: false,
      wrGapPts: roundedGap,
      howFarText: `Need +${roundedGap.toFixed(1)} W%R pts to coincide (Price Δ from High: ${priceGapHH} pts)`,
      directionNeeded: "UP",
    };
  }

  // Check bearish gap: price has LH/LL, compute W%R excess above prevLowWr/prevHighWr
  if (dowTrend === "DOWNTREND (LH+LL)" || hTag === "LH" || lTag === "LL") {
    const targetWrLow = prevLowWr ?? lastLowWr;
    const wrExcessForLL =
      targetWrLow !== null && wrLTag !== "LL" ? Math.max(0, safeWr - targetWrLow) : 0;
    const targetWrHigh = prevHighWr ?? lastHighWr;
    const wrExcessForLH =
      targetWrHigh !== null && wrHTag !== "LH" ? Math.max(0, safeWr - targetWrHigh) : 0;
    const gap = Math.max(wrExcessForLL, wrExcessForLH);
    const roundedGap = Number((gap > 0 ? gap : Math.abs(safeWr - -50)).toFixed(1));
    const priceGapLL = lastLowPrice !== null ? (curPrice - lastLowPrice).toFixed(1) : "—";
    return {
      isCoinciding: false,
      wrGapPts: roundedGap,
      howFarText: `Need -${roundedGap.toFixed(1)} W%R pts to coincide (Price Δ from Low: ${priceGapLL} pts)`,
      directionNeeded: "DOWN",
    };
  }

  // Consolidation / Expansion / Transition: distance to breakout HH (bull) vs LL (bear)
  const distToBreakHigh =
    lastHighPrice !== null && lastHighPrice > 0 ? Math.abs(lastHighPrice - curPrice) : 0;
  const wrDistFromMid = Number(Math.abs(safeWr - -50).toFixed(1));
  const wrNeeded =
    safeWr >= -50
      ? Number(Math.max(0.1, (prevHighWr ?? -20) - safeWr).toFixed(1))
      : Number(Math.max(0.1, safeWr - (prevLowWr ?? -80)).toFixed(1));
  return {
    isCoinciding: false,
    wrGapPts: Math.max(wrDistFromMid, wrNeeded),
    howFarText: `${Math.max(wrDistFromMid, wrNeeded).toFixed(1)} W%R pts & ${distToBreakHigh.toFixed(1)} price pts from trend coincidence`,
    directionNeeded: safeWr >= -50 ? "UP" : "DOWN",
  };
}

function evaluateStateAtBar(
  dowTrend: DowTrendLabel,
  hTag: SwingKind | undefined,
  lTag: SwingKind | undefined,
  wrHTag: SwingKind,
  wrLTag: SwingKind,
  curPrice: number,
  lastLowPrice: number | null
): CoincidenceStatus {
  const priceBull =
    dowTrend === "UPTREND (HH+HL)" || (hTag === "HH" && curPrice > (lastLowPrice ?? 0));
  const priceBear = dowTrend === "DOWNTREND (LH+LL)";
  const wrBull = (wrHTag === "HH" || wrLTag === "HL") && wrLTag !== "LL";
  const wrBear = (wrHTag === "LH" || wrLTag === "LL") && wrHTag !== "HH";

  if (priceBull && wrBull) return "COINCIDING_BULLISH";
  if (priceBear && wrBear) return "COINCIDING_BEARISH";
  if (lTag === "LL" && wrLTag === "HL") return "BULLISH_DIVERGENCE";
  if (hTag === "HH" && wrHTag === "LH") return "BEARISH_DIVERGENCE";
  return "TRANSITION";
}

function classifyDowTrend(hTag: SwingKind | undefined, lTag: SwingKind | undefined): DowTrendLabel {
  if (!hTag || !lTag) return "WARMUP";
  if (hTag === "HH" && lTag === "HL") return "UPTREND (HH+HL)";
  if (hTag === "LH" && lTag === "LL") return "DOWNTREND (LH+LL)";
  if (hTag === "LH" && lTag === "HL") return "CONSOLIDATION (LH+HL)";
  if (hTag === "HH" && lTag === "LL") return "EXPANSION (HH+LL)";
  return hTag === "HH" || lTag === "HL" ? "UPTREND (HH+HL)" : "DOWNTREND (LH+LL)";
}

/**
 * Analyzes Dow Theory Market Structure (HH/HL/LH/LL) and coinciding
 * Williams %R swing structure up to `upToIdx` with zero future lookahead.
 */
export function analyzeMarketStructure(
  bars: CandleBar[],
  williamsR: Float64Array,
  upToIdx: number,
  leftBars = 3,
  rightBars = 2,
  lookbackWindow = 220
): MarketStructureSnapshot {
  const safeEnd = Math.min(bars.length - 1, Math.max(0, upToIdx));
  const curBar = bars[safeEnd];
  const curWr = safeEnd < williamsR.length ? williamsR[safeEnd] : Number.NaN;

  if (!curBar || safeEnd < leftBars + rightBars) {
    return {
      currentIndex: safeEnd,
      currentLabel: curBar?.label ?? "",
      currentPrice: curBar?.close ?? 0,
      currentWr: curWr,
      dowTrend: "WARMUP",
      wrStructure: "WARMUP",
      coincidence: "TRANSITION",
      isCoinciding: false,
      gapIfNotCoinciding: {
        isCoinciding: false,
        wrGapPts: 0,
        howFarText: "Warmup",
        directionNeeded: "ALIGNED",
      },
      coincidenceScore: 50,
      sequenceLabel: "-",
      wrSequenceLabel: "-",
      lastSwingHigh: null,
      lastSwingLow: null,
      lastHigherHigh: null,
      lastHigherLow: null,
      distFromSwingHigh: null,
      distFromSwingLow: null,
      distFromHigherHigh: null,
      distFromHigherLow: null,
      pivots: [],
    };
  }

  const scanStart = Math.max(leftBars, safeEnd - lookbackWindow);
  const maxConfirmIdx = safeEnd - rightBars;

  interface RawPivot {
    index: number;
    type: "high" | "low";
    price: number;
    wr: number;
  }

  const rawPivots: RawPivot[] = [];
  const wrAtWindow = (idx: number, mode: "high" | "low") => {
    let best = Number.isFinite(williamsR[idx]) ? williamsR[idx] : Number.NaN;
    for (let off = -1; off <= 1; off++) {
      const j = idx + off;
      if (j < 0 || j > maxConfirmIdx) continue;
      const w = williamsR[j];
      if (!Number.isFinite(w)) continue;
      if (!Number.isFinite(best)) best = w;
      else best = mode === "high" ? Math.max(best, w) : Math.min(best, w);
    }
    return best;
  };

  for (let p = scanStart; p <= maxConfirmIdx; p++) {
    const cand = bars[p];
    let isHigh = true;
    let isLow = true;

    for (let k = p - leftBars; k <= p + rightBars; k++) {
      if (k === p) continue;
      if (bars[k].high > cand.high) isHigh = false;
      if (bars[k].low < cand.low) isLow = false;
      if (!isHigh && !isLow) break;
    }

    if (isHigh) {
      rawPivots.push({ index: p, type: "high", price: cand.high, wr: wrAtWindow(p, "high") });
    }
    if (isLow) {
      rawPivots.push({ index: p, type: "low", price: cand.low, wr: wrAtWindow(p, "low") });
    }
  }

  const alternating: RawPivot[] = [];
  for (const rv of rawPivots) {
    const prev = alternating[alternating.length - 1];
    if (!prev || prev.type !== rv.type) {
      alternating.push(rv);
    } else if (rv.type === "high" && rv.price >= prev.price) {
      alternating[alternating.length - 1] = rv;
    } else if (rv.type === "low" && rv.price <= prev.price) {
      alternating[alternating.length - 1] = rv;
    }
  }

  let prevHighPrice: number | null = null;
  let prevLowPrice: number | null = null;
  let prevHighWr: number | null = null;
  let prevLowWr: number | null = null;
  let penultHighWr: number | null = null;
  let penultLowWr: number | null = null;

  const pivots: SwingPivot[] = alternating.map((rv) => {
    let priceTag: SwingKind;
    let wrTag: SwingKind;

    if (rv.type === "high") {
      priceTag = classifyHighPair(rv.price, prevHighPrice);
      wrTag = classifyHighPair(rv.wr, prevHighWr);
      prevHighPrice = rv.price;
      if (Number.isFinite(rv.wr)) {
        penultHighWr = prevHighWr;
        prevHighWr = rv.wr;
      }
    } else {
      priceTag = classifyLowPair(rv.price, prevLowPrice);
      wrTag = classifyLowPair(rv.wr, prevLowWr);
      prevLowPrice = rv.price;
      if (Number.isFinite(rv.wr)) {
        penultLowWr = prevLowWr;
        prevLowWr = rv.wr;
      }
    }

    const coincides =
      priceTag !== "SH" &&
      priceTag !== "SL" &&
      wrTag !== "SH" &&
      wrTag !== "SL" &&
      priceTag === wrTag;

    return {
      index: rv.index,
      label: bars[rv.index].label,
      type: rv.type,
      price: rv.price,
      priceTag,
      wr: rv.wr,
      wrTag,
      coincides,
    };
  });

  const highs = pivots.filter((p) => p.type === "high");
  const lows = pivots.filter((p) => p.type === "low");
  const lastSwingHigh = highs.length > 0 ? highs[highs.length - 1] : null;
  const lastSwingLow = lows.length > 0 ? lows[lows.length - 1] : null;

  const hhList = highs.filter((p) => p.priceTag === "HH");
  const hlList = lows.filter((p) => p.priceTag === "HL");
  const lastHigherHigh = hhList.length > 0 ? hhList[hhList.length - 1] : lastSwingHigh;
  const lastHigherLow = hlList.length > 0 ? hlList[hlList.length - 1] : lastSwingLow;

  const hTag = lastSwingHigh?.priceTag;
  const lTag = lastSwingLow?.priceTag;
  const dowTrend = classifyDowTrend(hTag, lTag);

  const wrHTag = lastSwingHigh?.wrTag ?? "SH";
  const wrLTag = lastSwingLow?.wrTag ?? "SL";
  const wrStructure = `${wrHTag} + ${wrLTag}`;

  const coincidence = evaluateStateAtBar(
    dowTrend,
    hTag,
    lTag,
    wrHTag,
    wrLTag,
    curBar.close,
    lastSwingLow?.price ?? null
  );
  const gapIfNotCoinciding = computeNotCoincidingGap(
    coincidence,
    dowTrend,
    curWr,
    curBar.close,
    lastSwingHigh?.price ?? null,
    lastSwingLow?.price ?? null,
    penultHighWr,
    lastSwingHigh && Number.isFinite(lastSwingHigh.wr) ? lastSwingHigh.wr : null,
    penultLowWr,
    lastSwingLow && Number.isFinite(lastSwingLow.wr) ? lastSwingLow.wr : null,
    hTag,
    lTag,
    wrHTag,
    wrLTag
  );

  const tagged = pivots.filter((p) => p.priceTag !== "SH" && p.priceTag !== "SL");
  const matched = tagged.filter((p) => p.coincides).length;
  const coincidenceScore =
    tagged.length > 0 ? Math.round((matched / tagged.length) * 100) : 50;

  const recentTagged = pivots.slice(-6);
  const sequenceLabel =
    recentTagged.length > 0 ? recentTagged.map((p) => p.priceTag).join(" -> ") : "-";
  const wrSequenceLabel =
    recentTagged.length > 0 ? recentTagged.map((p) => p.wrTag).join(" -> ") : "-";

  return {
    currentIndex: safeEnd,
    currentLabel: curBar.label,
    currentPrice: curBar.close,
    currentWr: curWr,
    dowTrend,
    wrStructure,
    coincidence,
    isCoinciding: gapIfNotCoinciding.isCoinciding,
    gapIfNotCoinciding,
    coincidenceScore,
    sequenceLabel,
    wrSequenceLabel,
    lastSwingHigh,
    lastSwingLow,
    lastHigherHigh,
    lastHigherLow,
    distFromSwingHigh: buildDistance(curBar.close, curWr, safeEnd, lastSwingHigh, true),
    distFromSwingLow: buildDistance(curBar.close, curWr, safeEnd, lastSwingLow, false),
    distFromHigherHigh: buildDistance(curBar.close, curWr, safeEnd, lastHigherHigh, true),
    distFromHigherLow: buildDistance(curBar.close, curWr, safeEnd, lastHigherLow, false),
    pivots,
  };
}

/**
 * Single-pass O(N) 5-year scanner computing Dow Theory Market Structure × Williams %R
 * coincidence, exact non-coinciding gaps, and distances from HH/HL across the entire
 * 5-year dataset for a given timeframe.
 */
export function scan5YearDowWrStructure(
  tf: TimeframeKey,
  bars: CandleBar[],
  williamsR: Float64Array,
  leftBars = 3,
  rightBars = 2
): FiveYearDowWrSummary {
  const n = bars.length;
  let evaluatedBars = 0;
  let coincidingCount = 0;
  let bullishCoincCount = 0;
  let bearishCoincCount = 0;
  let notCoincidingCount = 0;
  let bullishDivCount = 0;
  let bearishDivCount = 0;
  let transitionCount = 0;
  let wrGapSum = 0;
  let maxWrGapWhenNotCoinciding = 0;
  let hhDistSumPct = 0;
  let hhDistCount = 0;
  let hlDistSumPct = 0;
  let hlDistCount = 0;

  let prevHighPrice: number | null = null;
  let lastHighPrice: number | null = null;
  let prevLowPrice: number | null = null;
  let lastLowPrice: number | null = null;
  let lastHHPrice: number | null = null;
  let lastHLPrice: number | null = null;

  let prevHighWr: number | null = null;
  let lastHighWr: number | null = null;
  let prevLowWr: number | null = null;
  let lastLowWr: number | null = null;

  let lastPivotType: "high" | "low" | null = null;
  let hTag: SwingKind | undefined;
  let lTag: SwingKind | undefined;
  let wrHTag: SwingKind = "SH";
  let wrLTag: SwingKind = "SL";

  const dailyRows: FiveYearDowWrRow[] = [];

  for (let i = 0; i < n; i++) {
    const p = i - rightBars;
    if (p >= leftBars) {
      const cand = bars[p];
      let isHigh = true;
      let isLow = true;
      for (let k = p - leftBars; k <= p + rightBars; k++) {
        if (k === p) continue;
        if (bars[k].high > cand.high) isHigh = false;
        if (bars[k].low < cand.low) isLow = false;
        if (!isHigh && !isLow) break;
      }

      const wrWin = (mode: "high" | "low") => {
        let best = Number.isFinite(williamsR[p]) ? williamsR[p] : Number.NaN;
        for (let off = -1; off <= 1; off++) {
          const j = p + off;
          if (j < 0 || j >= n) continue;
          const w = williamsR[j];
          if (!Number.isFinite(w)) continue;
          if (!Number.isFinite(best)) best = w;
          else best = mode === "high" ? Math.max(best, w) : Math.min(best, w);
        }
        return best;
      };

      const acceptHigh = () => {
        const wv = wrWin("high");
        hTag = classifyHighPair(cand.high, lastHighPrice);
        wrHTag = classifyHighPair(wv, lastHighWr);
        prevHighPrice = lastHighPrice;
        lastHighPrice = cand.high;
        if (hTag === "HH" || lastHHPrice === null) lastHHPrice = cand.high;
        if (Number.isFinite(wv)) {
          prevHighWr = lastHighWr;
          lastHighWr = wv;
        }
        lastPivotType = "high";
      };

      const acceptLow = () => {
        const wv = wrWin("low");
        lTag = classifyLowPair(cand.low, lastLowPrice);
        wrLTag = classifyLowPair(wv, lastLowWr);
        prevLowPrice = lastLowPrice;
        lastLowPrice = cand.low;
        if (lTag === "HL" || lastHLPrice === null) lastHLPrice = cand.low;
        if (Number.isFinite(wv)) {
          prevLowWr = lastLowWr;
          lastLowWr = wv;
        }
        lastPivotType = "low";
      };

      if (isHigh && (!isLow || lastPivotType === "low" || lastPivotType === null)) {
        if (lastPivotType === "high" && lastHighPrice !== null && cand.high >= lastHighPrice) {
          lastHighPrice = prevHighPrice;
          lastHighWr = prevHighWr;
        }
        acceptHigh();
      } else if (isLow) {
        if (lastPivotType === "low" && lastLowPrice !== null && cand.low <= lastLowPrice) {
          lastLowPrice = prevLowPrice;
          lastLowWr = prevLowWr;
        }
        acceptLow();
      }
    }

    const dowTrend = classifyDowTrend(hTag, lTag);
    const curWr = i < williamsR.length ? williamsR[i] : Number.NaN;
    const isDayEnd = i === n - 1 || bars[i + 1].dateStr !== bars[i].dateStr;

    if (dowTrend !== "WARMUP" && Number.isFinite(curWr)) {
      evaluatedBars++;
      const coincidence = evaluateStateAtBar(
        dowTrend,
        hTag,
        lTag,
        wrHTag,
        wrLTag,
        bars[i].close,
        lastLowPrice
      );
      const gap = computeNotCoincidingGap(
        coincidence,
        dowTrend,
        curWr,
        bars[i].close,
        lastHighPrice,
        lastLowPrice,
        prevHighWr,
        lastHighWr,
        prevLowWr,
        lastLowWr,
        hTag,
        lTag,
        wrHTag,
        wrLTag
      );

      if (gap.isCoinciding) {
        coincidingCount++;
        if (coincidence === "COINCIDING_BULLISH") bullishCoincCount++;
        else bearishCoincCount++;
      } else {
        notCoincidingCount++;
        if (coincidence === "BULLISH_DIVERGENCE") bullishDivCount++;
        else if (coincidence === "BEARISH_DIVERGENCE") bearishDivCount++;
        else transitionCount++;
        wrGapSum += gap.wrGapPts;
        if (gap.wrGapPts > maxWrGapWhenNotCoinciding) maxWrGapWhenNotCoinciding = gap.wrGapPts;
      }

      const distHHPts = lastHHPrice !== null ? bars[i].close - lastHHPrice : null;
      const distHHPct =
        lastHHPrice !== null && lastHHPrice > 0 ? ((bars[i].close - lastHHPrice) / lastHHPrice) * 100 : null;
      const distHLPts = lastHLPrice !== null ? bars[i].close - lastHLPrice : null;
      const distHLPct =
        lastHLPrice !== null && lastHLPrice > 0 ? ((bars[i].close - lastHLPrice) / lastHLPrice) * 100 : null;

      if (distHHPct !== null) {
        hhDistSumPct += Math.abs(distHHPct);
        hhDistCount++;
      }
      if (distHLPct !== null) {
        hlDistSumPct += Math.abs(distHLPct);
        hlDistCount++;
      }

      if (isDayEnd) {
        dailyRows.push({
          barIndex: i,
          label: bars[i].label,
          dateStr: bars[i].dateStr,
          close: bars[i].close,
          wr: Number(curWr.toFixed(1)),
          dowTrend,
          wrStructure: `${wrHTag} + ${wrLTag}`,
          coincidence,
          isCoinciding: gap.isCoinciding,
          wrGapPts: gap.wrGapPts,
          howFarText: gap.howFarText,
          distHHPts: distHHPts !== null ? Number(distHHPts.toFixed(2)) : null,
          distHHPct: distHHPct !== null ? Number(distHHPct.toFixed(2)) : null,
          distHLPts: distHLPts !== null ? Number(distHLPts.toFixed(2)) : null,
          distHLPct: distHLPct !== null ? Number(distHLPct.toFixed(2)) : null,
        });
      }
    }
  }

  return {
    tf,
    totalBars: n,
    evaluatedBars,
    coincidingCount,
    coincidingPct: evaluatedBars > 0 ? (coincidingCount / evaluatedBars) * 100 : 0,
    bullishCoincCount,
    bearishCoincCount,
    notCoincidingCount,
    notCoincidingPct: evaluatedBars > 0 ? (notCoincidingCount / evaluatedBars) * 100 : 0,
    bullishDivCount,
    bearishDivCount,
    transitionCount,
    avgWrGapWhenNotCoinciding: notCoincidingCount > 0 ? wrGapSum / notCoincidingCount : 0,
    maxWrGapWhenNotCoinciding,
    avgDistHHPct: hhDistCount > 0 ? hhDistSumPct / hhDistCount : 0,
    avgDistHLPct: hlDistCount > 0 ? hlDistSumPct / hlDistCount : 0,
    dailyRows: dailyRows.reverse(),
  };
}
