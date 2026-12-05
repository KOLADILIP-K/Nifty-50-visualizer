import type { BoxColor, CandleBar, IndicatorStats, OverboughtColorMode } from "./types";

/**
 * Wilder's Smoothed RSI.
 * Returns Float64Array of length bars.length where indices < period are NaN.
 */
export function computeRsi(bars: CandleBar[], period = 14): Float64Array {
  const n = bars.length;
  const out = new Float64Array(n);
  out.fill(Number.NaN);
  if (n <= period || period < 1) return out;

  let sumGain = 0;
  let sumLoss = 0;
  for (let i = 1; i <= period; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    if (delta >= 0) sumGain += delta;
    else sumLoss -= delta;
  }

  let avgGain = sumGain / period;
  let avgLoss = sumLoss / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < n; i++) {
    const delta = bars[i].close - bars[i - 1].close;
    const gain = delta > 0 ? delta : 0;
    const loss = delta < 0 ? -delta : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }

  return out;
}

/**
 * Williams %R in range [-100, 0].
 * Returns Float64Array of length bars.length where indices < period - 1 are NaN.
 */
export function computeWilliamsR(bars: CandleBar[], period = 14): Float64Array {
  const n = bars.length;
  const out = new Float64Array(n);
  out.fill(Number.NaN);
  if (n < period || period < 1) return out;

  for (let i = period - 1; i < n; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      if (bars[j].high > hh) hh = bars[j].high;
      if (bars[j].low < ll) ll = bars[j].low;
    }
    const denom = hh - ll;
    out[i] = denom === 0 ? -50 : -100 * ((hh - bars[i].close) / denom);
  }

  return out;
}

export function getRsiBoxColor(rsi: number, mode: OverboughtColorMode = "momentum"): BoxColor {
  if (!Number.isFinite(rsi)) return "green";
  if (mode === "reversal" && rsi >= 70) return "red";
  return rsi >= 50 ? "green" : "red";
}

export function getWrBoxColor(wr: number, mode: OverboughtColorMode = "momentum"): BoxColor {
  if (!Number.isFinite(wr)) return "green";
  if (mode === "reversal" && wr >= -20) return "red";
  return wr >= -50 ? "green" : "red";
}

export function computeRsiStats(
  values: Float64Array,
  mode: OverboughtColorMode = "momentum"
): IndicatorStats {
  let valid = 0;
  let ob = 0;
  let bull = 0;
  let bear = 0;
  let os = 0;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    valid++;
    if (v >= 70) ob++;
    else if (v >= 50) bull++;
    else if (v > 30) bear++;
    else os++;
  }

  const pct = (c: number) => (valid === 0 ? 0 : (c / valid) * 100);
  const bullishCount = ob + bull;
  const bearishCount = bear + os;

  return {
    totalValid: valid,
    bullishCount,
    bullishPct: pct(bullishCount),
    bearishCount,
    bearishPct: pct(bearishCount),
    zones: [
      {
        key: "overbought",
        label: "Overbought",
        rangeText: "RSI >= 70",
        count: ob,
        percentage: pct(ob),
        colorClass: mode === "reversal" ? "bg-amber-500" : "bg-emerald-500",
        hexColor: mode === "reversal" ? "#F59E0B" : "#16A34A",
      },
      {
        key: "bullish",
        label: "Bullish Mid",
        rangeText: "50 <= RSI < 70",
        count: bull,
        percentage: pct(bull),
        colorClass: "bg-green-400",
        hexColor: "#4ADE80",
      },
      {
        key: "bearish",
        label: "Bearish Mid",
        rangeText: "30 < RSI < 50",
        count: bear,
        percentage: pct(bear),
        colorClass: "bg-rose-400",
        hexColor: "#FB7185",
      },
      {
        key: "oversold",
        label: "Oversold",
        rangeText: "RSI <= 30",
        count: os,
        percentage: pct(os),
        colorClass: "bg-red-600",
        hexColor: "#DC2626",
      },
    ],
  };
}

export function computeWilliamsRStats(
  values: Float64Array,
  mode: OverboughtColorMode = "momentum"
): IndicatorStats {
  let valid = 0;
  let ob = 0;
  let bull = 0;
  let bear = 0;
  let os = 0;

  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!Number.isFinite(v)) continue;
    valid++;
    if (v >= -20) ob++;
    else if (v >= -50) bull++;
    else if (v > -80) bear++;
    else os++;
  }

  const pct = (c: number) => (valid === 0 ? 0 : (c / valid) * 100);
  const bullishCount = ob + bull;
  const bearishCount = bear + os;

  return {
    totalValid: valid,
    bullishCount,
    bullishPct: pct(bullishCount),
    bearishCount,
    bearishPct: pct(bearishCount),
    zones: [
      {
        key: "overbought",
        label: "Overbought",
        rangeText: "%R >= -20",
        count: ob,
        percentage: pct(ob),
        colorClass: mode === "reversal" ? "bg-amber-500" : "bg-emerald-500",
        hexColor: mode === "reversal" ? "#F59E0B" : "#16A34A",
      },
      {
        key: "bullish",
        label: "Bullish Mid",
        rangeText: "-50 <= %R < -20",
        count: bull,
        percentage: pct(bull),
        colorClass: "bg-green-400",
        hexColor: "#4ADE80",
      },
      {
        key: "bearish",
        label: "Bearish Mid",
        rangeText: "-80 < %R < -50",
        count: bear,
        percentage: pct(bear),
        colorClass: "bg-rose-400",
        hexColor: "#FB7185",
      },
      {
        key: "oversold",
        label: "Oversold",
        rangeText: "%R <= -80",
        count: os,
        percentage: pct(os),
        colorClass: "bg-red-600",
        hexColor: "#DC2626",
      },
    ],
  };
}
