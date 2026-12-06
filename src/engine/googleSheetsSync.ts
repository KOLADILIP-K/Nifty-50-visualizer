import { getBarColor, groupConsecutiveBoxes } from "./grouping";
import {
  computeRsiStats,
  computeWilliamsRStats,
  getRsiBoxColor,
  getWrBoxColor,
} from "./indicators";
import { analyzeMarketStructure, scan5YearDowWrStructure } from "./marketStructure";
import {
  TIMEFRAME_DISPLAY_NUM,
  TIMEFRAME_KEYS,
  type BoxColor,
  type CandleBar,
  type ConsecutiveGroup,
  type OverboughtColorMode,
  type SignalLogEntry,
  type TimeframeKey,
  type TimeframeSeries,
} from "./types";

export interface GoogleSheetColumnPayload {
  tf: TimeframeKey;
  displayNum: string | number;
  color: BoxColor;
  fiveCandleDirs: BoxColor[];
  rsi: number | null;
  rsiColor: BoxColor;
  williamsR: number | null;
  wrColor: BoxColor;
}

export interface GoogleSheetSyncPayload {
  timestampLabel: string;
  showAllRow34: boolean;
  signalBanner: string;
  columns: GoogleSheetColumnPayload[];
  outerGroups: ConsecutiveGroup[];
  statsRows: Array<[string, string, string, string, number, number, number, string]>;
  signalRows: Array<[string, string, string, number, number, string, string]>;
  mtfRows: Array<(string | number | null)[]>;
  structureRows: Array<Array<string | number | null>>;
  dow5yRows: Array<Array<string | number | null>>;
  boEventRows: Array<Array<string | number | null>>;
}

export function buildGoogleSheetsPayload(params: {
  timestampLabel: string;
  showAllRow34?: boolean;
  overboughtMode: OverboughtColorMode;
  signalBanner: string;
  columns: Array<{
    tf: TimeframeKey;
    bar: CandleBar | null;
    trailing5: CandleBar[];
    rsi: number;
    williamsR: number;
    color: BoxColor;
  }>;
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  signalLogs: SignalLogEntry[];
}): GoogleSheetSyncPayload {
  const { timestampLabel, showAllRow34 = true, overboughtMode, signalBanner, columns, seriesMap, signalLogs } = params;

  const colors = columns.map((c) => c.color);
  const outerGroups = groupConsecutiveBoxes(colors, TIMEFRAME_KEYS);

  const colPayload: GoogleSheetColumnPayload[] = columns.map((c) => {
    const rawNum = TIMEFRAME_DISPLAY_NUM[c.tf];
    return {
      tf: c.tf,
      displayNum: /^\d+$/.test(rawNum) ? Number(rawNum) : rawNum,
      color: c.color,
      fiveCandleDirs: c.trailing5.map((b) => getBarColor(b)),
      rsi: Number.isFinite(c.rsi) ? Number(c.rsi.toFixed(1)) : null,
      rsiColor: getRsiBoxColor(c.rsi, overboughtMode),
      williamsR: Number.isFinite(c.williamsR) ? Number(c.williamsR.toFixed(1)) : null,
      wrColor: getWrBoxColor(c.williamsR, overboughtMode),
    };
  });

  const statsRows: GoogleSheetSyncPayload["statsRows"] = [];
  for (const tf of TIMEFRAME_KEYS) {
    const s = seriesMap[tf];
    const rs = computeRsiStats(s.rsi, overboughtMode);
    for (const z of rs.zones) {
      const isReversalOb = overboughtMode === "reversal" && z.key === "overbought";
      const isGreen = z.key === "bullish" || (z.key === "overbought" && overboughtMode === "momentum");
      statsRows.push([
        "RSI (14)",
        tf,
        z.label,
        z.rangeText,
        z.count,
        z.percentage / 100,
        rs.totalValid,
        isReversalOb ? "RED/AMBER" : isGreen ? "GREEN" : "RED",
      ]);
    }
    const ws = computeWilliamsRStats(s.williamsR, overboughtMode);
    for (const z of ws.zones) {
      const isReversalOb = overboughtMode === "reversal" && z.key === "overbought";
      const isGreen = z.key === "bullish" || (z.key === "overbought" && overboughtMode === "momentum");
      statsRows.push([
        "Williams %R (14)",
        tf,
        z.label,
        z.rangeText,
        z.count,
        z.percentage / 100,
        ws.totalValid,
        isReversalOb ? "RED/AMBER" : isGreen ? "GREEN" : "RED",
      ]);
    }
  }

  const signalRows: GoogleSheetSyncPayload["signalRows"] = signalLogs.slice(0, 200).map((l) => [
    l.timestampLabel,
    l.source,
    l.timeframe,
    Number(l.rsi.toFixed(1)),
    Number(l.williamsR.toFixed(1)),
    l.direction,
    l.summary,
  ]);

  const baseSeries = seriesMap["5m"];
  const mtfRows: GoogleSheetSyncPayload["mtfRows"] = [];
  const totalBase = baseSeries.bars.length;
  // Collect the end-of-day bar index for every trading day across the entire 5-year dataset
  const dayEndIndices: number[] = [];
  for (let i = 0; i < totalBase; i++) {
    const isDayEnd = i === totalBase - 1 || baseSeries.bars[i + 1].dateStr !== baseSeries.bars[i].dateStr;
    if (isDayEnd) dayEndIndices.push(i);
  }
  const selectedIndices =
    dayEndIndices.length > 5
      ? dayEndIndices.slice().reverse()
      : Array.from({ length: totalBase }, (_, idx) => totalBase - 1 - idx);

  for (const i of selectedIndices) {
    const row: (string | number | null)[] = [baseSeries.bars[i].label];
    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      const tfIdx = s.baseToTfIndex[i] ?? 0;
      const bar = s.bars[tfIdx];
      row.push(bar ? Number(bar.close.toFixed(2)) : null);
    }
    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      const tfIdx = s.baseToTfIndex[i] ?? 0;
      const r = s.rsi[tfIdx];
      row.push(Number.isFinite(r) ? Number(r.toFixed(1)) : null);
    }
    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      const tfIdx = s.baseToTfIndex[i] ?? 0;
      const w = s.williamsR[tfIdx];
      row.push(Number.isFinite(w) ? Number(w.toFixed(1)) : null);
    }
    mtfRows.push(row);
  }

  const dow5ySummaries = TIMEFRAME_KEYS.map((tf) =>
    scan5YearDowWrStructure(tf, seriesMap[tf].bars, seriesMap[tf].williamsR)
  );

  const structureRows: GoogleSheetSyncPayload["structureRows"] = TIMEFRAME_KEYS.map((tf, idx) => {
    const s = seriesMap[tf];
    const ms = analyzeMarketStructure(s.bars, s.williamsR, Math.max(0, s.bars.length - 1));
    const fy = dow5ySummaries[idx];
    const dHH = ms.distFromHigherHigh;
    const dHL = ms.distFromHigherLow;
    const bo = ms.breakout;
    return [
      tf,
      ms.dowTrend,
      ms.wrSequenceLabel,
      ms.isCoinciding ? "YES" : "NO",
      ms.gapIfNotCoinciding.howFarText,
      ms.gapIfNotCoinciding.wrGapPts,
      dHH ? Number(dHH.pointsDiff.toFixed(2)) : null,
      dHL ? Number(dHL.pointsDiff.toFixed(2)) : null,
      fy.evaluatedBars,
      fy.coincidingCount,
      fy.coincidingPct / 100,
      fy.notCoincidingCount,
      fy.notCoincidingPct / 100,
      Number(fy.avgWrGapWhenNotCoinciding.toFixed(1)),
      fy.maxWrGapWhenNotCoinciding,
      bo.priceBreakoutLevel,
      bo.priceBreakdownLevel,
      bo.distToPriceBreakoutPts,
      bo.distToPriceBreakdownPts,
      bo.wrBreakoutLevel,
      bo.wrBreakdownLevel,
      bo.confluence,
      bo.extremaBarGap,
      fy.priceBreakoutCount,
      fy.priceBreakdownCount,
      fy.wrBreakoutCount,
      fy.wrBreakdownCount,
      fy.confluentBreakoutCount + fy.confluentBreakdownCount,
      fy.priceMaxCount,
      fy.priceMinCount,
      fy.wrMaxCount,
      fy.wrMinCount,
    ];
  });

  const dow5yRows: GoogleSheetSyncPayload["dow5yRows"] = [];
  const boEventRows: GoogleSheetSyncPayload["boEventRows"] = [];
  for (const fy of dow5ySummaries) {
    for (const r of fy.dailyRows) {
      dow5yRows.push([
        r.label,
        fy.tf,
        r.close,
        r.wr,
        r.dowTrend,
        r.wrStructure,
        r.isCoinciding ? "YES" : "NO",
        r.coincidence,
        r.wrGapPts,
        r.howFarText,
        r.distHHPts,
        r.distHLPts,
        r.priceBreakoutLevel,
        r.priceBreakdownLevel,
        r.wrBreakoutLevel,
        r.wrBreakdownLevel,
        r.distToBreakoutPts,
        r.distToBreakdownPts,
        r.breakoutConfluence,
        r.extremaBarGap,
        r.priceBreakoutState,
        r.wrBreakoutState,
        r.sessionBreakouts,
        r.sessionBreakdowns,
      ]);
    }
    for (const ev of fy.boEvents) {
      boEventRows.push([
        ev.label,
        ev.tf,
        ev.close,
        ev.wr,
        ev.isCoinciding ? "YES" : "NO",
        ev.coincidence,
        ev.wrGapPts,
        ev.howFarText,
        ev.priceBreakoutLevel,
        ev.priceBreakdownLevel,
        ev.wrBreakoutLevel,
        ev.wrBreakdownLevel,
        ev.distToBreakoutPts,
        ev.distToBreakdownPts,
        ev.priceState,
        ev.wrState,
        ev.confluence,
        ev.extremaBarGap,
      ]);
    }
  }

  return {
    timestampLabel,
    showAllRow34,
    signalBanner,
    columns: colPayload,
    outerGroups,
    statsRows,
    signalRows,
    mtfRows,
    structureRows,
    dow5yRows,
    boEventRows,
  };
}

export async function pushToGoogleSheetsWebhook(
  webhookUrl: string,
  payload: GoogleSheetSyncPayload
): Promise<{ ok: boolean; sheetUrl?: string; updatedAt?: string; error?: string }> {
  const res = await fetch(webhookUrl.trim(), {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Google Sheets webhook returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as { ok?: boolean; sheetUrl?: string; updatedAt?: string; error?: string };
  if (!data.ok) {
    throw new Error(data.error || "Google Apps Script returned an error.");
  }
  return { ok: true, sheetUrl: data.sheetUrl, updatedAt: data.updatedAt };
}
