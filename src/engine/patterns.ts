import { getBarColor } from "./grouping";
import type { CandleBar } from "./types";

export interface FiveCandleSummary {
  greenCount: number;
  redCount: number;
  ratioLabel: string;
  patternName: string;
}

export function analyzeFiveCandles(candles: CandleBar[]): FiveCandleSummary {
  if (candles.length === 0) {
    return { greenCount: 0, redCount: 0, ratioLabel: "0G / 0R", patternName: "No Data" };
  }

  let greenCount = 0;
  let redCount = 0;
  for (const c of candles) {
    if (getBarColor(c) === "green") greenCount++;
    else redCount++;
  }

  const ratioLabel = `${greenCount}G / ${redCount}R`;
  const last = candles[candles.length - 1];
  const prev = candles.length >= 2 ? candles[candles.length - 2] : null;
  const prev2 = candles.length >= 3 ? candles[candles.length - 3] : null;

  const body = (c: CandleBar) => Math.abs(c.close - c.open);
  const range = (c: CandleBar) => Math.max(c.high - c.low, 1e-6);
  const uw = (c: CandleBar) => c.high - Math.max(c.open, c.close);
  const lw = (c: CandleBar) => Math.min(c.open, c.close) - c.low;

  const lastBody = body(last);
  const lastRange = range(last);
  const lastUw = uw(last);
  const lastLw = lw(last);

  let patternName = greenCount >= redCount ? "Bullish Bias" : "Bearish Bias";

  if (prev2 && prev) {
    const c1 = getBarColor(prev2);
    const c2 = getBarColor(prev);
    const c3 = getBarColor(last);
    if (
      c1 === "green" &&
      c2 === "green" &&
      c3 === "green" &&
      prev.close > prev2.close &&
      last.close > prev.close &&
      body(prev2) > 0.5 * range(prev2) &&
      body(prev) > 0.5 * range(prev) &&
      lastBody > 0.5 * lastRange
    ) {
      return { greenCount, redCount, ratioLabel, patternName: "Three White Soldiers" };
    }
    if (
      c1 === "red" &&
      c2 === "red" &&
      c3 === "red" &&
      prev.close < prev2.close &&
      last.close < prev.close &&
      body(prev2) > 0.5 * range(prev2) &&
      body(prev) > 0.5 * range(prev) &&
      lastBody > 0.5 * lastRange
    ) {
      return { greenCount, redCount, ratioLabel, patternName: "Three Black Crows" };
    }
  }

  if (prev) {
    if (
      prev.close < prev.open &&
      last.close > last.open &&
      last.open <= prev.close &&
      last.close >= prev.open
    ) {
      return { greenCount, redCount, ratioLabel, patternName: "Bullish Engulfing" };
    }
    if (
      prev.close > prev.open &&
      last.close < last.open &&
      last.open >= prev.close &&
      last.close <= prev.open
    ) {
      return { greenCount, redCount, ratioLabel, patternName: "Bearish Engulfing" };
    }
  }

  if (lastBody <= 0.1 * lastRange) {
    patternName = "Doji";
  } else if (lastLw >= 2 * lastBody && lastUw <= 0.3 * lastBody) {
    patternName = getBarColor(last) === "green" ? "Hammer" : "Hanging Man";
  } else if (lastUw >= 2 * lastBody && lastLw <= 0.3 * lastBody) {
    patternName = getBarColor(last) === "green" ? "Inverted Hammer" : "Shooting Star";
  } else if (candles.length === 5 && greenCount === 5) {
    patternName = "5-Bar Green Streak";
  } else if (candles.length === 5 && redCount === 5) {
    patternName = "5-Bar Red Streak";
  }

  return { greenCount, redCount, ratioLabel, patternName };
}

/**
 * Renders the trailing 5 candles into an offscreen HTML5 Canvas PNG Uint8Array
 * for direct embedding into Excel Row 2 ("one row will be image, nothing else").
 */
export async function renderFiveCandlesPng(
  candles: CandleBar[],
  width = 180,
  height = 76
): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8Array(0);

  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, width, height);

  if (candles.length === 0) {
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array(0);
  }

  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of candles) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }
  const span = Math.max(maxP - minP, 1e-4);
  const padX = 14;
  const padY = 8;
  const plotH = height - padY * 2;
  const slotW = (width - padX * 2) / 5;

  const yOf = (price: number) => padY + ((maxP - price) / span) * plotH;

  candles.forEach((c, idx) => {
    const offset = 5 - candles.length + idx;
    const cx = padX + offset * slotW + slotW / 2;
    const isGreen = c.close >= c.open;
    const col = isGreen ? "#22c55e" : "#ef4444";

    const yH = yOf(c.high);
    const yL = yOf(c.low);
    const yO = yOf(c.open);
    const yC = yOf(c.close);

    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, yH);
    ctx.lineTo(cx, yL);
    ctx.stroke();

    const bodyTop = Math.min(yO, yC);
    const bodyH = Math.max(Math.abs(yC - yO), 3);
    const bodyW = Math.max(10, slotW * 0.54);
    ctx.fillStyle = col;
    ctx.fillRect(cx - bodyW / 2, bodyTop, bodyW, bodyH);
  });

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
  return blob ? new Uint8Array(await blob.arrayBuffer()) : new Uint8Array(0);
}
