import React from "react";
import { computeRsiStats, computeWilliamsRStats, getRsiBoxColor, getWrBoxColor } from "../engine/indicators";
import {
  TIMEFRAME_KEYS,
  type IndicatorStats,
  type OverboughtColorMode,
  type TimeframeKey,
  type TimeframeSeries,
} from "../engine/types";

interface IndicatorAnalyticsProps {
  selectedTf: TimeframeKey;
  onSelectTf: (tf: TimeframeKey) => void;
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  currentRsi: number;
  currentWr: number;
  overboughtMode: OverboughtColorMode;
}

function IndicatorCard({
  title,
  currentValue,
  currentColor,
  stats,
}: {
  title: string;
  currentValue: number;
  currentColor: "green" | "red";
  stats: IndicatorStats;
}) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <p className="text-xs text-slate-400">
            Valid Bars: {stats.totalValid.toLocaleString()} · Bullish: {stats.bullishCount.toLocaleString()} (
            {stats.bullishPct.toFixed(1)}%) · Bearish: {stats.bearishCount.toLocaleString()} (
            {stats.bearishPct.toFixed(1)}%)
          </p>
        </div>
        <span
          className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-bold ${
            !Number.isFinite(currentValue)
              ? "border-slate-700 bg-slate-800 text-slate-400"
              : currentColor === "green"
                ? "border-emerald-400/70 bg-emerald-950/80 text-emerald-300"
                : "border-rose-400/70 bg-rose-950/80 text-rose-300"
          }`}
        >
          Now: {Number.isFinite(currentValue) ? currentValue.toFixed(1) : "—"} (
          {currentColor.toUpperCase()})
        </span>
      </div>

      {/* Stacked Percentage Distribution Bar */}
      <div className="mb-4 flex h-4 w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
        {stats.zones.map((z) => (
          <div
            key={z.key}
            style={{ width: `${Math.max(z.percentage, 0)}%`, backgroundColor: z.hexColor }}
            title={`${z.label} (${z.rangeText}): ${z.count.toLocaleString()} (${z.percentage.toFixed(2)}%)`}
            className="h-full transition-all"
          />
        ))}
      </div>

      {/* Zone Breakdown Table */}
      <div className="space-y-2">
        {stats.zones.map((z) => (
          <div key={z.key} className="grid grid-cols-12 items-center gap-2 text-xs">
            <div className="col-span-4 flex items-center gap-2">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
                style={{ backgroundColor: z.hexColor }}
              />
              <span className="font-medium text-slate-200">{z.label}</span>
              <span className="hidden text-[11px] text-slate-500 sm:inline">({z.rangeText})</span>
            </div>
            <div className="col-span-3 text-right font-mono text-slate-300">
              {z.count.toLocaleString()}
            </div>
            <div className="col-span-2 text-right font-mono font-bold text-slate-100">
              {z.percentage.toFixed(1)}%
            </div>
            <div className="col-span-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${Math.min(100, z.percentage)}%`, backgroundColor: z.hexColor }}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export const IndicatorAnalytics: React.FC<IndicatorAnalyticsProps> = ({
  selectedTf,
  onSelectTf,
  seriesMap,
  currentRsi,
  currentWr,
  overboughtMode,
}) => {
  const activeSeries = seriesMap[selectedTf];
  const rsiStats = computeRsiStats(activeSeries.rsi, overboughtMode);
  const wrStats = computeWilliamsRStats(activeSeries.williamsR, overboughtMode);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            5-Year RSI (14) & Williams %R (14) Count & Percentage Analytics
          </h2>
          <p className="text-xs text-slate-400">
            Select a timeframe to inspect exact 5-year zone counts, percentages, and color-coded distributions
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-slate-900 p-1">
          {TIMEFRAME_KEYS.map((tf) => (
            <button
              key={tf}
              type="button"
              onClick={() => onSelectTf(tf)}
              className={`rounded-lg px-3 py-1 text-xs font-bold transition ${
                selectedTf === tf
                  ? "bg-sky-600 text-white shadow"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <IndicatorCard
          title={`RSI (14) — ${selectedTf} 5-Year Distribution`}
          currentValue={currentRsi}
          currentColor={getRsiBoxColor(currentRsi, overboughtMode)}
          stats={rsiStats}
        />
        <IndicatorCard
          title={`Williams %R (14) — ${selectedTf} 5-Year Distribution`}
          currentValue={currentWr}
          currentColor={getWrBoxColor(currentWr, overboughtMode)}
          stats={wrStats}
        />
      </div>

      {/* All-5-Timeframe Summary Matrix */}
      <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          All-Timeframe 5-Year Green / Red Momentum Matrix
        </h3>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-3">TF</th>
              <th className="py-2 pr-3">Total Bars</th>
              <th className="py-2 pr-3">RSI Bullish (Green)</th>
              <th className="py-2 pr-3">RSI Bearish (Red)</th>
              <th className="py-2 pr-3">W%R Bullish (Green)</th>
              <th className="py-2">W%R Bearish (Red)</th>
            </tr>
          </thead>
          <tbody>
            {TIMEFRAME_KEYS.map((tf) => {
              const s = seriesMap[tf];
              const rs = computeRsiStats(s.rsi, overboughtMode);
              const ws = computeWilliamsRStats(s.williamsR, overboughtMode);
              return (
                <tr key={tf} className="border-b border-slate-800/60 text-slate-200">
                  <td className="py-2 pr-3 font-bold text-sky-300">{tf}</td>
                  <td className="py-2 pr-3 font-mono">{s.bars.length.toLocaleString()}</td>
                  <td className="py-2 pr-3 font-mono text-emerald-300">
                    {rs.bullishCount.toLocaleString()} ({rs.bullishPct.toFixed(1)}%)
                  </td>
                  <td className="py-2 pr-3 font-mono text-rose-300">
                    {rs.bearishCount.toLocaleString()} ({rs.bearishPct.toFixed(1)}%)
                  </td>
                  <td className="py-2 pr-3 font-mono text-emerald-300">
                    {ws.bullishCount.toLocaleString()} ({ws.bullishPct.toFixed(1)}%)
                  </td>
                  <td className="py-2 font-mono text-rose-300">
                    {ws.bearishCount.toLocaleString()} ({ws.bearishPct.toFixed(1)}%)
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
};
