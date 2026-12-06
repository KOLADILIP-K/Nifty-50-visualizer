import { formatIstParts } from "./dataLoader";
import { computeRsi, computeWilliamsR } from "./indicators";
import type { CandleBar, TimeframeKey, TimeframeSeries } from "./types";

const NSE_OPEN_MINUTES = 9 * 60 + 15; // 09:15 IST

function getBucketKey(bar: CandleBar, tf: TimeframeKey): string {
  if (tf === "5m") return String(bar.time);
  if (tf === "1d") return bar.dateStr;

  const { dateStr, minuteOfDay } = formatIstParts(bar.time);
  const offset = Math.max(0, minuteOfDay - NSE_OPEN_MINUTES);
  const stepMinutes =
    tf === "15m" ? 15 : tf === "30m" ? 30 : tf === "1hr" ? 60 : tf === "4hr" ? 240 : 60;
  const bucketIdx = Math.floor(offset / stepMinutes);
  return `${dateStr}#${bucketIdx}`;
}

function getBucketStartTime(bar: CandleBar, tf: TimeframeKey): number {
  if (tf === "5m") return bar.time;
  if (tf === "1d") {
    const d = Date.parse(`${bar.dateStr}T09:15:00+05:30`);
    return Number.isFinite(d) ? d : bar.time;
  }
  const { dateStr, minuteOfDay } = formatIstParts(bar.time);
  const offset = Math.max(0, minuteOfDay - NSE_OPEN_MINUTES);
  const stepMinutes =
    tf === "15m" ? 15 : tf === "30m" ? 30 : tf === "1hr" ? 60 : tf === "4hr" ? 240 : 60;
  const bucketStartOffset = Math.floor(offset / stepMinutes) * stepMinutes;
  const totalMin = NSE_OPEN_MINUTES + bucketStartOffset;
  const hh = String(Math.floor(totalMin / 60)).padStart(2, "0");
  const mm = String(totalMin % 60).padStart(2, "0");
  const parsed = Date.parse(`${dateStr}T${hh}:${mm}:00+05:30`);
  return Number.isFinite(parsed) ? parsed : bar.time;
}

export function buildTimeframeSeries(
  baseBars: CandleBar[],
  tf: TimeframeKey,
  rsiPeriod = 14,
  wrPeriod = 14
): TimeframeSeries {
  const n = baseBars.length;
  const baseToTfIndex = new Int32Array(n);
  const baseToClosedTfIndex = new Int32Array(n);

  if (n === 0) {
    return {
      tf,
      bars: [],
      rsi: new Float64Array(0),
      williamsR: new Float64Array(0),
      baseToTfIndex,
      baseToClosedTfIndex,
    };
  }

  if (tf === "5m") {
    for (let i = 0; i < n; i++) {
      baseToTfIndex[i] = i;
      baseToClosedTfIndex[i] = i;
    }
    return {
      tf,
      bars: baseBars,
      rsi: computeRsi(baseBars, rsiPeriod),
      williamsR: computeWilliamsR(baseBars, wrPeriod),
      baseToTfIndex,
      baseToClosedTfIndex,
    };
  }

  const tfBars: CandleBar[] = [];
  let prevKey = "";
  let currBar: CandleBar | null = null;

  for (let i = 0; i < n; i++) {
    const b = baseBars[i];
    const key = getBucketKey(b, tf);

    if (key !== prevKey) {
      if (currBar) tfBars.push(currBar);
      const startTime = getBucketStartTime(b, tf);
      const parts = formatIstParts(startTime);
      currBar = {
        time: startTime,
        label: parts.label,
        dateStr: parts.dateStr,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
        volume: b.volume,
      };
      prevKey = key;
    } else if (currBar) {
      if (b.high > currBar.high) currBar.high = b.high;
      if (b.low < currBar.low) currBar.low = b.low;
      currBar.close = b.close;
      currBar.volume += b.volume;
    }

    const activeIdx = tfBars.length; // index currBar will occupy
    baseToTfIndex[i] = activeIdx;
    // Check if next bar leaves the bucket or this is the final bar
    const nextLeavesBucket = i === n - 1 || getBucketKey(baseBars[i + 1], tf) !== key;
    baseToClosedTfIndex[i] = nextLeavesBucket ? activeIdx : activeIdx - 1;
  }

  if (currBar) tfBars.push(currBar);

  return {
    tf,
    bars: tfBars,
    rsi: computeRsi(tfBars, rsiPeriod),
    williamsR: computeWilliamsR(tfBars, wrPeriod),
    baseToTfIndex,
    baseToClosedTfIndex,
  };
}

/**
 * Returns a no-lookahead snapshot of the active bar (and trailing 5 candles + live RSI/W%R)
 * for a given timeframe at base 5m index `baseIdx`.
 */
export function getSnapshotAtBaseIndex(
  baseBars: CandleBar[],
  series: TimeframeSeries,
  baseIdx: number,
  closedOnly: boolean,
  rsiPeriod = 14,
  wrPeriod = 14
): {
  bar: CandleBar | null;
  trailing5: CandleBar[];
  rsi: number;
  williamsR: number;
} {
  if (baseBars.length === 0 || baseIdx < 0 || baseIdx >= baseBars.length) {
    return { bar: null, trailing5: [], rsi: Number.NaN, williamsR: Number.NaN };
  }

  if (series.tf === "5m") {
    const start = Math.max(0, baseIdx - 4);
    return {
      bar: series.bars[baseIdx],
      trailing5: series.bars.slice(start, baseIdx + 1),
      rsi: series.rsi[baseIdx],
      williamsR: series.williamsR[baseIdx],
    };
  }

  if (closedOnly) {
    const tfIdx = series.baseToClosedTfIndex[baseIdx];
    if (tfIdx < 0) return { bar: null, trailing5: [], rsi: Number.NaN, williamsR: Number.NaN };
    const start = Math.max(0, tfIdx - 4);
    return {
      bar: series.bars[tfIdx],
      trailing5: series.bars.slice(start, tfIdx + 1),
      rsi: series.rsi[tfIdx],
      williamsR: series.williamsR[tfIdx],
    };
  }

  // Forming bar up to baseIdx (no lookahead)
  const tfIdx = series.baseToTfIndex[baseIdx];
  const bucketKey = getBucketKey(baseBars[baseIdx], series.tf);
  let bucketStartBase = baseIdx;
  while (bucketStartBase > 0 && getBucketKey(baseBars[bucketStartBase - 1], series.tf) === bucketKey) {
    bucketStartBase--;
  }

  const first = baseBars[bucketStartBase];
  let high = first.high;
  let low = first.low;
  let vol = first.volume;
  for (let i = bucketStartBase + 1; i <= baseIdx; i++) {
    const b = baseBars[i];
    if (b.high > high) high = b.high;
    if (b.low < low) low = b.low;
    vol += b.volume;
  }

  const formingBar: CandleBar = {
    time: series.bars[tfIdx].time,
    label: series.bars[tfIdx].label,
    dateStr: series.bars[tfIdx].dateStr,
    open: first.open,
    high,
    low,
    close: baseBars[baseIdx].close,
    volume: vol,
  };

  const prevStart = Math.max(0, tfIdx - 4);
  const completedPrev = series.bars.slice(prevStart, tfIdx);
  const trailing5 = [...completedPrev, formingBar];

  // Recompute live RSI & W%R on a short lookback tail ending at formingBar so no lookahead leaks in
  const tailLookback = Math.max(rsiPeriod * 6, wrPeriod + 5);
  const tailStart = Math.max(0, tfIdx - tailLookback);
  const tailBars = [...series.bars.slice(tailStart, tfIdx), formingBar];
  const liveRsiArr = computeRsi(tailBars, rsiPeriod);
  const liveWrArr = computeWilliamsR(tailBars, wrPeriod);

  // If tfIdx is past warmup and formingBar happens to match full bar close (e.g. end of bucket), series.rsi[tfIdx] is exact;
  // for long histories (>80 bars before tfIdx) Wilder smoothing error on 84-bar tail is < 0.005
  const isEndOfBucket = series.baseToClosedTfIndex[baseIdx] === tfIdx;
  const rsi = isEndOfBucket ? series.rsi[tfIdx] : liveRsiArr[tailBars.length - 1];
  const williamsR = isEndOfBucket ? series.williamsR[tfIdx] : liveWrArr[tailBars.length - 1];

  return {
    bar: formingBar,
    trailing5,
    rsi,
    williamsR,
  };
}
