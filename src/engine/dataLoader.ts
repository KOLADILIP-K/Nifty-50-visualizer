import type { CandleBar } from "./types";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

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

/**
 * Generates a deterministic 5-year NIFTY 50 5-minute dataset (~93,750 bars:
 * 1,250 NSE trading days x 75 bars/day from 09:15 to 15:25 IST)
 * with realistic market regimes, trends, and mean-reversion waves.
 */
export function generateSampleNifty5Y(tradingDays = 1250): CandleBar[] {
  const bars: CandleBar[] = new Array(tradingDays * 75);
  let seed = 20211205;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const randn = () => {
    const u1 = Math.max(rand(), 1e-7);
    const u2 = rand();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };

  // Start ~5 years prior to 2026-12-04
  let dayMs = Date.UTC(2021, 11, 6, 3, 45, 0); // 09:15 IST in UTC
  let price = 17150;
  let regimeDrift = 0.00004;
  let idx = 0;

  for (let d = 0; d < tradingDays; d++) {
    // Skip weekends
    let utcDay = new Date(dayMs + IST_OFFSET_MS).getUTCDay();
    while (utcDay === 0 || utcDay === 6) {
      dayMs += 24 * 60 * 60 * 1000;
      utcDay = new Date(dayMs + IST_OFFSET_MS).getUTCDay();
    }

    // Periodic macro regime shifts (bullish runs, pullbacks, consolidation)
    if (d % 45 === 0) {
      const cycle = Math.sin(d * 0.07);
      regimeDrift = 0.00003 + cycle * 0.00018;
    }

    // Slight overnight gap
    price = Math.max(12000, price * (1 + randn() * 0.0022 + regimeDrift * 3));

    for (let b = 0; b < 75; b++) {
      const t = dayMs + b * 5 * 60 * 1000;
      const intradayWave = Math.sin((d * 75 + b) * 0.045) * 0.00035;
      const ret = regimeDrift + intradayWave + randn() * 0.00145;
      const open = Number(price.toFixed(2));
      const close = Number(Math.max(10000, open * (1 + ret)).toFixed(2));
      const body = Math.abs(close - open);
      const wickUp = Math.abs(randn()) * Math.max(4, body * 0.75);
      const wickDn = Math.abs(randn()) * Math.max(4, body * 0.75);
      const high = Number((Math.max(open, close) + wickUp).toFixed(2));
      const low = Number((Math.min(open, close) - wickDn).toFixed(2));
      const volume = Math.round(65000 + Math.abs(ret) * 4.5e7 + rand() * 35000);
      const parts = formatIstParts(t);

      bars[idx++] = {
        time: t,
        label: parts.label,
        dateStr: parts.dateStr,
        open,
        high,
        low,
        close,
        volume,
      };
      price = close;
    }

    dayMs += 24 * 60 * 60 * 1000;
  }

  return bars;
}
