import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Crosshair, Search, Table2 } from "lucide-react";
import { getBarColor } from "../engine/grouping";
import { getRsiBoxColor, getWrBoxColor } from "../engine/indicators";
import { analyzeFiveCandles } from "../engine/patterns";
import { evaluateSignalCondition } from "../engine/signals";
import {
  TIMEFRAME_KEYS,
  type OverboughtColorMode,
  type SignalRuleConfig,
  type TimeframeKey,
  type TimeframeSeries,
} from "../engine/types";

interface DataInspectorProps {
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  currentBaseIdx: number;
  overboughtMode: OverboughtColorMode;
  signalConfig: SignalRuleConfig;
  onJumpToTime: (timeMs: number) => void;
}

type DataFilterMode =
  | "all"
  | "green"
  | "red"
  | "rsi_ob"
  | "rsi_os"
  | "wr_ob"
  | "wr_os"
  | "signal";

export const DataInspector: React.FC<DataInspectorProps> = ({
  seriesMap,
  currentBaseIdx,
  overboughtMode,
  signalConfig,
  onJumpToTime,
}) => {
  const [tf, setTf] = useState<TimeframeKey>("5m");
  const [filterMode, setFilterMode] = useState<DataFilterMode>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(0);

  const series = seriesMap[tf];
  const activeTfIdx = series.baseToTfIndex[currentBaseIdx] ?? 0;

  // Build filtered index list cleanly in O(N) typed iteration
  const filteredIndices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const out: number[] = [];
    const len = series.bars.length;

    for (let i = len - 1; i >= 0; i--) {
      const bar = series.bars[i];
      if (q && !bar.label.toLowerCase().includes(q)) continue;

      if (filterMode === "green" && getBarColor(bar) !== "green") continue;
      if (filterMode === "red" && getBarColor(bar) !== "red") continue;

      const r = series.rsi[i];
      const w = series.williamsR[i];
      if (filterMode === "rsi_ob" && !(Number.isFinite(r) && r >= 70)) continue;
      if (filterMode === "rsi_os" && !(Number.isFinite(r) && r <= 30)) continue;
      if (filterMode === "wr_ob" && !(Number.isFinite(w) && w >= -20)) continue;
      if (filterMode === "wr_os" && !(Number.isFinite(w) && w <= -80)) continue;

      if (filterMode === "signal") {
        const res = evaluateSignalCondition(r, w, { ...signalConfig, requireSameColor5m15m: false }, true);
        if (!res.triggered) continue;
      }

      out.push(i);
    }
    return out;
  }, [series, filterMode, searchQuery, signalConfig]);

  const totalPages = Math.max(1, Math.ceil(filteredIndices.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const pageIndices = filteredIndices.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const handleJumpToActivePage = () => {
    const pos = filteredIndices.indexOf(activeTfIdx);
    if (pos >= 0) {
      setPage(Math.floor(pos / pageSize));
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Table2 className="h-4 w-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              Manual Data Look & Inspector ({filteredIndices.length.toLocaleString()} rows)
            </h2>
            <p className="text-xs text-slate-400">
              Inspect raw & resampled OHLCV, RSI, Williams %R, and color-coded status · Click any row to load into the 4-Row Grid
            </p>
          </div>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          {TIMEFRAME_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setTf(k);
                setPage(0);
              }}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                tf === k ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      {/* Search, Filter & Page Controls */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search date/time (e.g. 2024-07-18 11:25)"
              className="w-60 rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-2.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <select
            value={filterMode}
            onChange={(e) => {
              setFilterMode(e.target.value as DataFilterMode);
              setPage(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Filter: All Bars</option>
            <option value="green">Green Candles Only</option>
            <option value="red">Red Candles Only</option>
            <option value="rsi_ob">RSI &gt;= 70 (Overbought)</option>
            <option value="rsi_os">RSI &lt;= 30 (Oversold)</option>
            <option value="wr_ob">W%R &gt;= -20 (Overbought)</option>
            <option value="wr_os">W%R &lt;= -80 (Oversold)</option>
            <option value="signal">Custom Signal Matches Only</option>
          </select>

          <button
            type="button"
            onClick={handleJumpToActivePage}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:border-sky-500"
          >
            <Crosshair className="h-3.5 w-3.5" /> Locate Active Bar
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-400">
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
          >
            <option value={25}>25 / page</option>
            <option value={50}>50 / page</option>
            <option value={100}>100 / page</option>
          </select>

          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="font-mono text-slate-300">
            Page {safePage + 1} / {totalPages.toLocaleString()}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            className="rounded-lg border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:bg-slate-800 disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Data Table */}
      <div className="max-h-96 overflow-auto rounded-xl border border-slate-800 bg-slate-950">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-900 text-[11px] uppercase text-slate-400">
            <tr className="border-b border-slate-800">
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Timestamp (IST)</th>
              <th className="px-3 py-2 text-right">Open</th>
              <th className="px-3 py-2 text-right">High</th>
              <th className="px-3 py-2 text-right">Low</th>
              <th className="px-3 py-2 text-right">Close</th>
              <th className="px-3 py-2 text-right">Volume</th>
              <th className="px-3 py-2 text-center">Color</th>
              <th className="px-3 py-2">5-Candle Pattern</th>
              <th className="px-3 py-2 text-center">RSI (14)</th>
              <th className="px-3 py-2 text-center">W%R (14)</th>
              <th className="px-3 py-2 text-center">Signal</th>
            </tr>
          </thead>
          <tbody>
            {pageIndices.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-4 py-6 text-center text-slate-500">
                  No bars match your current search or filter.
                </td>
              </tr>
            ) : (
              pageIndices.map((idx) => {
                const b = series.bars[idx];
                const col = getBarColor(b);
                const r = series.rsi[idx];
                const w = series.williamsR[idx];
                const rsiCol = getRsiBoxColor(r, overboughtMode);
                const wrCol = getWrBoxColor(w, overboughtMode);
                const pat = analyzeFiveCandles(series.bars.slice(Math.max(0, idx - 4), idx + 1));
                const sig = evaluateSignalCondition(
                  r,
                  w,
                  { ...signalConfig, requireSameColor5m15m: false },
                  true
                );
                const isActive = idx === activeTfIdx;

                return (
                  <tr
                    key={b.time + "-" + idx}
                    onClick={() => onJumpToTime(b.time)}
                    className={`cursor-pointer border-b border-slate-900/90 transition hover:bg-slate-800/70 ${
                      isActive ? "bg-sky-950/60 ring-1 ring-inset ring-sky-500/60" : ""
                    }`}
                  >
                    <td className="px-3 py-1.5 font-mono text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-1.5 font-mono text-slate-200">{b.label}</td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-300">
                      {b.open.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-300">
                      {b.high.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-300">
                      {b.low.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-semibold text-white">
                      {b.close.toFixed(2)}
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-slate-400">
                      {b.volume.toLocaleString()}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      <span
                        className={`inline-block rounded px-2 py-0.5 text-[10px] font-bold ${
                          col === "green"
                            ? "bg-emerald-950 text-emerald-300"
                            : "bg-rose-950 text-rose-300"
                        }`}
                      >
                        {col.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-slate-300">
                      {pat.ratioLabel} · {pat.patternName}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      {Number.isFinite(r) ? (
                        <span
                          className={`inline-block min-w-[46px] rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                            rsiCol === "green"
                              ? "bg-emerald-700/80 text-white"
                              : "bg-rose-700/80 text-white"
                          }`}
                        >
                          {r.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      {Number.isFinite(w) ? (
                        <span
                          className={`inline-block min-w-[46px] rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                            wrCol === "green"
                              ? "bg-emerald-700/80 text-white"
                              : "bg-rose-700/80 text-white"
                          }`}
                        >
                          {w.toFixed(1)}
                        </span>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      {sig.triggered ? (
                        <span
                          className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            sig.direction === "BULLISH"
                              ? "bg-emerald-600 text-white"
                              : "bg-rose-600 text-white"
                          }`}
                        >
                          {sig.direction}
                        </span>
                      ) : (
                        <span className="text-slate-700">—</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
