import { getBarColor, groupConsecutiveBoxes } from "./grouping";
import {
  computeRsiStats,
  computeWilliamsRStats,
  getRsiBoxColor,
  getWrBoxColor,
} from "./indicators";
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
}

export function buildGoogleSheetsPayload(params: {
  timestampLabel: string;
  showAllRow34: boolean;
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
  const { timestampLabel, showAllRow34, overboughtMode, signalBanner, columns, seriesMap, signalLogs } = params;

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

  return {
    timestampLabel,
    showAllRow34,
    signalBanner,
    columns: colPayload,
    outerGroups,
    statsRows,
    signalRows,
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
