import type { CandleBar } from "./types";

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

export interface MarketStructureSnapshot {
  currentIndex: number;
  currentLabel: string;
  currentPrice: number;
  currentWr: number;
  dowTrend: DowTrendLabel;
  wrStructure: string;
  coincidence: CoincidenceStatus;
  coincidenceScore: number; // 0..100 alignment meter
  sequenceLabel: string; // e.g. "HL -> HH -> HL -> HH"
  wrSequenceLabel: string; // e.g. "HL -> HH -> HL -> HH"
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

  // Detect raw fractal highs & lows first, alternating high/low swings cleanly
  interface RawPivot {
    index: number;
    type: "high" | "low";
    price: number;
    wr: number;
  }

  const rawPivots: RawPivot[] = [];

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

    const wrVal = (idx: number, mode: "high" | "low") => {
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

    if (isHigh) {
      rawPivots.push({ index: p, type: "high", price: cand.high, wr: wrVal(p, "high") });
    }
    if (isLow) {
      rawPivots.push({ index: p, type: "low", price: cand.low, wr: wrVal(p, "low") });
    }
  }

  // Enforce clean alternating swings (keep more extreme pivot if two consecutive same-type appear)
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

  const pivots: SwingPivot[] = alternating.map((rv) => {
    let priceTag: SwingKind;
    let wrTag: SwingKind;

    if (rv.type === "high") {
      priceTag = classifyHighPair(rv.price, prevHighPrice);
      wrTag = classifyHighPair(rv.wr, prevHighWr);
      prevHighPrice = rv.price;
      if (Number.isFinite(rv.wr)) prevHighWr = rv.wr;
    } else {
      priceTag = classifyLowPair(rv.price, prevLowPrice);
      wrTag = classifyLowPair(rv.wr, prevLowWr);
      prevLowPrice = rv.price;
      if (Number.isFinite(rv.wr)) prevLowWr = rv.wr;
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

  // Classify Dow Theory structure
  let dowTrend: DowTrendLabel = "WARMUP";
  const hTag = lastSwingHigh?.priceTag;
  const lTag = lastSwingLow?.priceTag;
  if (hTag && lTag) {
    if (hTag === "HH" && lTag === "HL") dowTrend = "UPTREND (HH+HL)";
    else if (hTag === "LH" && lTag === "LL") dowTrend = "DOWNTREND (LH+LL)";
    else if (hTag === "LH" && lTag === "HL") dowTrend = "CONSOLIDATION (LH+HL)";
    else if (hTag === "HH" && lTag === "LL") dowTrend = "EXPANSION (HH+LL)";
    else dowTrend = hTag === "HH" || lTag === "HL" ? "UPTREND (HH+HL)" : "DOWNTREND (LH+LL)";
  }

  const wrHTag = lastSwingHigh?.wrTag ?? "SH";
  const wrLTag = lastSwingLow?.wrTag ?? "SL";
  const wrStructure = `${wrHTag} + ${wrLTag}`;

  // Coincidence assessment between Price Dow Structure and Williams %R Swings
  let coincidence: CoincidenceStatus = "TRANSITION";
  const priceBull = dowTrend === "UPTREND (HH+HL)" || (hTag === "HH" && curBar.close > (lastSwingLow?.price ?? 0));
  const priceBear = dowTrend === "DOWNTREND (LH+LL)";
  const wrBull = (wrHTag === "HH" || wrLTag === "HL") && wrLTag !== "LL";
  const wrBear = (wrHTag === "LH" || wrLTag === "LL") && wrHTag !== "HH";

  if (priceBull && wrBull) {
    coincidence = "COINCIDING_BULLISH";
  } else if (priceBear && wrBear) {
    coincidence = "COINCIDING_BEARISH";
  } else if (lTag === "LL" && wrLTag === "HL") {
    coincidence = "BULLISH_DIVERGENCE";
  } else if (hTag === "HH" && wrHTag === "LH") {
    coincidence = "BEARISH_DIVERGENCE";
  }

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
