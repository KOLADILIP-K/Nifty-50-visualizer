import type { NumericRule, SignalRuleConfig, TimeframeSeries } from "./types";

export function evaluateNumericRule(val: number, rule: NumericRule): boolean {
  if (!rule.enabled) return true;
  if (!Number.isFinite(val)) return false;

  switch (rule.op) {
    case ">=":
      return val >= rule.value;
    case "<=":
      return val <= rule.value;
    case ">":
      return val > rule.value;
    case "<":
      return val < rule.value;
    case "between": {
      const lo = Math.min(rule.value, rule.maxValue);
      const hi = Math.max(rule.value, rule.maxValue);
      return val >= lo && val <= hi;
    }
  }
}

export function evaluateSignalCondition(
  rsi: number,
  wr: number,
  config: SignalRuleConfig,
  sameColor5m15m = true
): {
  triggered: boolean;
  rsiMatched: boolean;
  wrMatched: boolean;
  direction: "BULLISH" | "BEARISH" | "CUSTOM";
  summary: string;
} {
  const rsiMatched = evaluateNumericRule(rsi, config.rsiRule);
  const wrMatched = evaluateNumericRule(wr, config.wrRule);

  const bothDisabled = !config.rsiRule.enabled && !config.wrRule.enabled;
  if (bothDisabled) {
    return {
      triggered: false,
      rsiMatched: false,
      wrMatched: false,
      direction: "CUSTOM",
      summary: "Enable at least one RSI or Williams %R rule.",
    };
  }

  let ruleHit = false;
  if (config.rsiRule.enabled && config.wrRule.enabled) {
    ruleHit = config.combinator === "AND" ? rsiMatched && wrMatched : rsiMatched || wrMatched;
  } else if (config.rsiRule.enabled) {
    ruleHit = rsiMatched;
  } else {
    ruleHit = wrMatched;
  }

  const triggered = ruleHit && (!config.requireSameColor5m15m || sameColor5m15m);

  let direction: "BULLISH" | "BEARISH" | "CUSTOM" = "CUSTOM";
  if (Number.isFinite(rsi) && Number.isFinite(wr)) {
    if (rsi >= 50 && wr >= -50) direction = "BULLISH";
    else if (rsi < 50 && wr < -50) direction = "BEARISH";
  }

  const parts: string[] = [];
  if (config.rsiRule.enabled) {
    parts.push(`RSI ${Number.isFinite(rsi) ? rsi.toFixed(1) : "N/A"} ${config.rsiRule.op} ${config.rsiRule.value}`);
  }
  if (config.wrRule.enabled) {
    parts.push(`W%R ${Number.isFinite(wr) ? wr.toFixed(1) : "N/A"} ${config.wrRule.op} ${config.wrRule.value}`);
  }
  const summary = parts.join(` ${config.combinator} `);

  return { triggered, rsiMatched, wrMatched, direction, summary };
}

export function scanHistoricalSignals(
  series: TimeframeSeries,
  config: SignalRuleConfig,
  maxLogRows = 250
): {
  matchCount: number;
  validCount: number;
  matchPct: number;
  samples: Array<{ index: number; label: string; rsi: number; wr: number; direction: "BULLISH" | "BEARISH" | "CUSTOM" }>;
} {
  let matchCount = 0;
  let validCount = 0;
  const samples: Array<{
    index: number;
    label: string;
    rsi: number;
    wr: number;
    direction: "BULLISH" | "BEARISH" | "CUSTOM";
  }> = [];

  for (let i = 0; i < series.bars.length; i++) {
    const r = series.rsi[i];
    const w = series.williamsR[i];
    if (!Number.isFinite(r) || !Number.isFinite(w)) continue;
    validCount++;
    const res = evaluateSignalCondition(r, w, { ...config, requireSameColor5m15m: false }, true);
    if (res.triggered) {
      matchCount++;
      if (samples.length < maxLogRows) {
        samples.push({
          index: i,
          label: series.bars[i].label,
          rsi: r,
          wr: w,
          direction: res.direction,
        });
      }
    }
  }

  return {
    matchCount,
    validCount,
    matchPct: validCount === 0 ? 0 : (matchCount / validCount) * 100,
    samples,
  };
}
