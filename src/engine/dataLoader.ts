import rawNifty5y from "../data/nifty5yReal.json";
import type { CandleBar } from "./types";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

interface RealNiftyJson {
  d: Array<[string, number, number, number, number, number]>;
  h: Array<[number, number, number, number, number, number]>;
  m5: Array<[number, number, number, number, number, number]>;
}

export function formatIstParts(epochMs: number): { label: string; dateStr: string; minuteOfDay: number } {
  const ist = new Date(epochMs + IST_OFFSET_MS);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  const hh = String(ist.getUTCHours()).padStart(2, "0");
  const mm = String(ist.getUTCMinutes()).padStart(2, "0");
  const dateStr = `${y}-${m}-${d}`;
  return {
    dateStr,
    label: `${dateStr} ${hh}:${mm}`,
    minuteOfDay: ist.getUTCHours() * 60 + ist.getUTCMinutes(),
  };
}

function parseTimestampMs(raw: string): number | null {
  const s = raw.trim().replace(/^["']|["']$/g, "");
  if (!s) return null;

  // Numeric epoch (seconds or milliseconds)
  if (/^\d+(\.\d+)?$/.test(s)) {
    const num = Number(s);
    return num < 1e12 ? num * 1000 : num;
  }

  // DD-MM-YYYY HH:mm(:ss)?
  const dmyMatch = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmyMatch) {
    const [, dd, mm, yyyy, hh = "09", min = "15", ss = "00"] = dmyMatch;
    return Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`);
  }

  // YYYY-MM-DD HH:mm(:ss)? without timezone -> assume IST (+05:30)
  const ymdNoTz = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/);
  if (ymdNoTz) {
    const [, yyyy, mm, dd, hh = "09", min = "15", ss = "00"] = ymdNoTz;
    return Date.parse(`${yyyy}-${mm}-${dd}T${hh}:${min}:${ss}+05:30`);
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseNiftyCsvOrJson(text: string): CandleBar[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const rawJson = JSON.parse(trimmed);
    const arr: Record<string, unknown>[] = Array.isArray(rawJson)
      ? rawJson
      : Array.isArray(rawJson.data)
        ? rawJson.data
        : [];
    const bars: CandleBar[] = [];
    for (const item of arr) {
      const tsRaw = String(item.timestamp ?? item.datetime ?? item.date ?? item.time ?? "");
      const t = parseTimestampMs(tsRaw);
      const o = Number(item.open ?? item.Open ?? item.o);
      const h = Number(item.high ?? item.High ?? item.h);
      const l = Number(item.low ?? item.Low ?? item.l);
      const c = Number(item.close ?? item.Close ?? item.c);
      const v = Number(item.volume ?? item.Volume ?? item.v ?? 0);
      if (t !== null && [o, h, l, c].every(Number.isFinite)) {
        const parts = formatIstParts(t);
        bars.push({
          time: t,
          label: parts.label,
          dateStr: parts.dateStr,
          open: o,
          high: Math.max(h, o, c),
          low: Math.min(l, o, c),
          close: c,
          volume: Number.isFinite(v) ? v : 0,
        });
      }
    }
    bars.sort((a, b) => a.time - b.time);
    return bars;
  }

  const lines = trimmed.split(/\r?\n/);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const headers = lines[0].split(delimiter).map((h) => h.trim().toLowerCase().replace(/^["']|["']$/g, ""));

  const findCol = (candidates: string[]) => headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));
  const dateIdx = findCol(["datetime", "timestamp", "date", "time"]);
  const timeOnlyIdx = headers.findIndex((h) => h === "time" && headers.includes("date"));
  const openIdx = findCol(["open", "o"]);
  const highIdx = findCol(["high", "h"]);
  const lowIdx = findCol(["low", "l"]);
  const closeIdx = findCol(["close", "c", "ltp"]);
  const volIdx = findCol(["volume", "vol", "v"]);

  if (dateIdx < 0 || openIdx < 0 || highIdx < 0 || lowIdx < 0 || closeIdx < 0) {
    throw new Error("CSV must include date/timestamp, open, high, low, and close columns.");
  }

  const bars: CandleBar[] = [];
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const cols = line.split(delimiter);
    const rawTs = timeOnlyIdx >= 0 && timeOnlyIdx !== dateIdx ? `${cols[dateIdx]} ${cols[timeOnlyIdx]}` : cols[dateIdx];
    const t = parseTimestampMs(rawTs ?? "");
    const o = Number(cols[openIdx]);
    const h = Number(cols[highIdx]);
    const l = Number(cols[lowIdx]);
    const c = Number(cols[closeIdx]);
    const v = volIdx >= 0 ? Number(cols[volIdx]) : 0;
    if (t !== null && [o, h, l, c].every(Number.isFinite)) {
      const parts = formatIstParts(t);
      bars.push({
        time: t,
        label: parts.label,
        dateStr: parts.dateStr,
        open: o,
        high: Math.max(h, o, c),
        low: Math.min(l, o, c),
        close: c,
        volume: Number.isFinite(v) ? v : 0,
      });
    }
  }

  bars.sort((a, b) => a.time - b.time);
  return bars;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

function synthesizeSegment5m(
  startMs: number,
  countBars: number,
  targetOpen: number,
  targetHigh: number,
  targetLow: number,
  targetClose: number,
  targetVol: number,
  rand: () => number
): CandleBar[] {
  const hi = Math.max(targetHigh, targetOpen, targetClose);
  const lo = Math.min(targetLow, targetOpen, targetClose);
  const span = Math.max(hi - lo, 0.05);

  if (countBars <= 1) {
    const parts = formatIstParts(startMs);
    return [
      {
        time: startMs,
        label: parts.label,
        dateStr: parts.dateStr,
        open: r2(targetOpen),
        high: r2(hi),
        low: r2(lo),
        close: r2(targetClose),
        volume: Math.max(0, Math.round(targetVol)),
      },
    ];
  }

  const pts = new Array<number>(countBars + 1);
  pts[0] = targetOpen;
  pts[countBars] = targetClose;

  if (countBars === 2) {
    const mid = r2((targetOpen + targetClose) / 2 + (rand() - 0.5) * span * 0.2);
    pts[1] = Math.min(hi, Math.max(lo, mid));
  } else {
    const firstThirdEnd = Math.max(1, Math.floor(countBars * 0.4));
    const secondThirdStart = Math.min(countBars - 1, Math.max(firstThirdEnd + 1, Math.floor(countBars * 0.6)));
    const idx1 = Math.max(1, Math.min(countBars - 2, Math.floor(1 + rand() * firstThirdEnd)));
    const idx2 = Math.max(idx1 + 1, Math.min(countBars - 1, Math.floor(secondThirdStart + rand() * (countBars - secondThirdStart))));
    const bullish = targetClose >= targetOpen;
    const p1 = bullish ? lo + span * (0.04 + rand() * 0.08) : hi - span * (0.04 + rand() * 0.08);
    const p2 = bullish ? hi - span * (0.04 + rand() * 0.08) : lo + span * (0.04 + rand() * 0.08);

    const anchors: Array<[number, number]> = [
      [0, targetOpen],
      [idx1, p1],
      [idx2, p2],
      [countBars, targetClose],
    ];
    for (let s = 0; s < anchors.length - 1; s++) {
      const [sIdx, sVal] = anchors[s];
      const [eIdx, eVal] = anchors[s + 1];
      const steps = eIdx - sIdx;
      for (let k = sIdx; k <= eIdx; k++) {
        if (k === 0 || k === countBars) continue;
        const frac = steps > 0 ? (k - sIdx) / steps : 0;
        const base = sVal + (eVal - sVal) * frac;
        const noise = (k === idx1 || k === idx2) ? 0 : (rand() - 0.5) * span * 0.16;
        pts[k] = r2(Math.min(hi, Math.max(lo, base + noise)));
      }
    }
  }

  const bars: CandleBar[] = new Array(countBars);
  let maxBarHigh = -Infinity;
  let minBarLow = Infinity;
  let hiCandidateIdx = 0;
  let loCandidateIdx = 0;

  for (let i = 0; i < countBars; i++) {
    const t = startMs + i * 5 * 60 * 1000;
    const parts = formatIstParts(t);
    const o = r2(pts[i]);
    const c = r2(pts[i + 1]);
    const wickScale = Math.max(span * 0.04, Math.abs(c - o) * 0.45);
    const h = r2(Math.min(hi, Math.max(o, c) + rand() * wickScale));
    const l = r2(Math.max(lo, Math.min(o, c) - rand() * wickScale));
    if (h > maxBarHigh) {
      maxBarHigh = h;
      hiCandidateIdx = i;
    }
    if (l < minBarLow) {
      minBarLow = l;
      loCandidateIdx = i;
    }
    bars[i] = {
      time: t,
      label: parts.label,
      dateStr: parts.dateStr,
      open: o,
      high: h,
      low: l,
      close: c,
      volume: targetVol > 0 ? Math.max(1, Math.round(targetVol / countBars)) : 0,
    };
  }

  // Guarantee exact segment high and low match real OHLC
  bars[hiCandidateIdx].high = r2(hi);
  bars[loCandidateIdx].low = r2(lo);
  return bars;
}

/**
 * Loads the real 5-year NIFTY 50 (^NSEI) dataset (2021-12-06 to 2026-12-04):
 * - Recent 60 trading days use exact Yahoo Finance 5-minute OHLC bars
 * - Prior ~2 years use 5m paths constrained strictly to exact 1-hour NIFTY 50 OHLC bars
 * - Earlier years use 5m paths constrained strictly to exact daily NIFTY 50 OHLC bars
 * Result: all 1,235 1d bars across the full 5 years match real NIFTY 50 OHLC.
 */
export function generateSampleNifty5Y(tradingDays = 1235): CandleBar[] {
  const bundle = rawNifty5y as RealNiftyJson;
  const allDaily = bundle.d;
  const countDays = Math.max(1, Math.min(allDaily.length, tradingDays));
  const selectedDaily = allDaily.slice(allDaily.length - countDays);

  const m5ByDate = new Map<string, CandleBar[]>();
  for (const [epochMin, o, h, l, c, v] of bundle.m5) {
    const t = epochMin * 60_000;
    const parts = formatIstParts(t);
    const arr = m5ByDate.get(parts.dateStr) ?? [];
    arr.push({
      time: t,
      label: parts.label,
      dateStr: parts.dateStr,
      open: r2(o),
      high: r2(Math.max(h, o, c)),
      low: r2(Math.min(l, o, c)),
      close: r2(c),
      volume: v,
    });
    m5ByDate.set(parts.dateStr, arr);
  }

  const hByDate = new Map<string, Array<{ time: number; minuteOfDay: number; o: number; h: number; l: number; c: number; v: number }>>();
  for (const [epochMin, o, h, l, c, v] of bundle.h) {
    const t = epochMin * 60_000;
    const parts = formatIstParts(t);
    const arr = hByDate.get(parts.dateStr) ?? [];
    arr.push({ time: t, minuteOfDay: parts.minuteOfDay, o, h, l, c, v });
    hByDate.set(parts.dateStr, arr);
  }

  let seed = 20211206;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const bars: CandleBar[] = [];
  for (const [dateStr, dOpen, dHigh, dLow, dClose, dVol] of selectedDaily) {
    const realM5 = m5ByDate.get(dateStr);
    if (realM5 && realM5.length >= 60) {
      realM5.sort((a, b) => a.time - b.time);
      for (const b of realM5) bars.push(b);
      continue;
    }

    const dayOpenMs = Date.parse(`${dateStr}T09:15:00+05:30`);
    const real1h = hByDate.get(dateStr);
    if (real1h && real1h.length >= 6) {
      real1h.sort((a, b) => a.time - b.time);
      for (let hIdx = 0; hIdx < real1h.length; hIdx++) {
        const hb = real1h[hIdx];
        const segStartMs = hb.time;
        const isLastSlot = hb.minuteOfDay >= 15 * 60 + 15;
        const segBarsCount = isLastSlot ? 3 : 12;
        const o = hIdx === 0 ? dOpen : hb.o;
        const c = hIdx === real1h.length - 1 ? dClose : hb.c;
        const seg = synthesizeSegment5m(segStartMs, segBarsCount, o, hb.h, hb.l, c, hb.v, rand);
        for (const b of seg) bars.push(b);
      }
      continue;
    }

    const daySeg = synthesizeSegment5m(dayOpenMs, 75, dOpen, dHigh, dLow, dClose, dVol, rand);
    for (const b of daySeg) bars.push(b);
  }

  return bars;
}
