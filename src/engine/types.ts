export type TimeframeKey = "5m" | "15m" | "30m" | "1hr" | "4hr" | "1d";

export const TIMEFRAME_KEYS: TimeframeKey[] = ["5m", "15m", "30m", "1hr", "4hr", "1d"];

export const TIMEFRAME_DISPLAY_NUM: Record<TimeframeKey, string> = {
  "5m": "5",
  "15m": "15",
  "30m": "30",
  "1hr": "1hr",
  "4hr": "4hr",
  "1d": "1d",
};

export type BoxColor = "green" | "red";

export type OverboughtColorMode = "momentum" | "reversal";

export interface CandleBar {
  /** Epoch milliseconds */
  time: number;
  /** Formatted IST label: YYYY-MM-DD HH:mm */
  label: string;
  /** YYYY-MM-DD in IST */
  dateStr: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface TimeframeSeries {
  tf: TimeframeKey;
  bars: CandleBar[];
  rsi: Float64Array;
  williamsR: Float64Array;
  /** For each base 5m bar index, the index of the active/forming bar in this timeframe */
  baseToTfIndex: Int32Array;
  /** For each base 5m bar index, the index of the latest COMPLETED bar in this timeframe (-1 if none) */
  baseToClosedTfIndex: Int32Array;
}

export interface ConsecutiveGroup {
  color: BoxColor;
  startIdx: number;
  endIdx: number;
  length: number;
  timeframes: TimeframeKey[];
}

export interface IndicatorZoneStat {
  key: "overbought" | "bullish" | "bearish" | "oversold";
  label: string;
  rangeText: string;
  count: number;
  percentage: number;
  colorClass: string;
  hexColor: string;
}

export interface IndicatorStats {
  totalValid: number;
  bullishCount: number;
  bullishPct: number;
  bearishCount: number;
  bearishPct: number;
  zones: IndicatorZoneStat[];
}

export type ComparisonOp = ">=" | "<=" | ">" | "<" | "between";

export interface NumericRule {
  enabled: boolean;
  op: ComparisonOp;
  value: number;
  maxValue: number;
}

export interface SignalRuleConfig {
  mode: "live" | "manual";
  timeframe: TimeframeKey;
  combinator: "AND" | "OR";
  rsiRule: NumericRule;
  wrRule: NumericRule;
  manualRsi: number;
  manualWr: number;
  requireSameColor5m15m: boolean;
  soundEnabled: boolean;
  volume: number;
  cooldownMs: number;
}

export interface SignalLogEntry {
  id: string;
  timestampLabel: string;
  source: "Live/Replay" | "Manual Input";
  timeframe: TimeframeKey;
  rsi: number;
  williamsR: number;
  direction: "BULLISH" | "BEARISH" | "CUSTOM";
  summary: string;
}
