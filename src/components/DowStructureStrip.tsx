import React, { useMemo, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Compass, GitCompareArrows, Search } from "lucide-react";
import {
  analyzeMarketStructure,
  scan5YearDowWrStructure,
  type FiveYearDowWrSummary,
  type MarketStructureSnapshot,
  type SwingKind,
} from "../engine/marketStructure";
import { TIMEFRAME_KEYS, type TimeframeKey, type TimeframeSeries } from "../engine/types";

interface DowStructureStripProps {
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  currentBaseIdx: number;
  closedOnly: boolean;
  onJumpToTime: (timeMs: number) => void;
}

function tagColor(tag: SwingKind): string {
  if (tag === "HH" || tag === "HL") return "#10b981";
  if (tag === "LH" || tag === "LL") return "#f43f5e";
  return "#94a3b8";
}

function coincidenceMeta(status: MarketStructureSnapshot["coincidence"]) {
  switch (status) {
    case "COINCIDING_BULLISH":
      return {
        label: "COINCIDING BULLISH (HH/HL)",
        cls: "border-emerald-400/80 bg-emerald-950/80 text-emerald-300",
      };
    case "COINCIDING_BEARISH":
      return {
        label: "COINCIDING BEARISH (LH/LL)",
        cls: "border-rose-400/80 bg-rose-950/80 text-rose-300",
      };
    case "BULLISH_DIVERGENCE":
      return {
        label: "NOT COINCIDING · BULL DIV",
        cls: "border-sky-400/80 bg-sky-950/80 text-sky-300",
      };
    case "BEARISH_DIVERGENCE":
      return {
        label: "NOT COINCIDING · BEAR DIV",
        cls: "border-amber-400/80 bg-amber-950/80 text-amber-300",
      };
    default:
      return {
        label: "NOT COINCIDING · TRANSITION",
        cls: "border-amber-500/60 bg-slate-900 text-amber-300",
      };
  }
}

export const DowStructureStrip: React.FC<DowStructureStripProps> = ({
  seriesMap,
  currentBaseIdx,
  closedOnly,
  onJumpToTime,
}) => {
  const [selectedTf, setSelectedTf] = useState<TimeframeKey>("5m");
  const [histFilter, setHistFilter] = useState<"all" | "coinciding" | "not_coinciding">("all");
  const [histSearch, setHistSearch] = useState<string>("");
  const [histPage, setHistPage] = useState<number>(0);

  // Compute full 5-year Dow × Williams %R stats & daily history across all 6 timeframes
  const fiveYearByTf = useMemo(() => {
    const out = {} as Record<TimeframeKey, FiveYearDowWrSummary>;
    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      out[tf] = scan5YearDowWrStructure(tf, s.bars, s.williamsR);
    }
    return out;
  }, [seriesMap]);

  const structureByTf = useMemo(() => {
    const out = {} as Record<TimeframeKey, MarketStructureSnapshot>;
    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      const rawIdx =
        tf !== "5m" && closedOnly
          ? Math.max(0, s.baseToClosedTfIndex[currentBaseIdx] ?? 0)
          : s.baseToTfIndex[currentBaseIdx] ?? 0;
      out[tf] = analyzeMarketStructure(s.bars, s.williamsR, rawIdx);
    }
    return out;
  }, [seriesMap, currentBaseIdx, closedOnly]);

  const activeSnap = structureByTf[selectedTf];
  const activeSeries = seriesMap[selectedTf];
  const active5y = fiveYearByTf[selectedTf];
  const meta = coincidenceMeta(activeSnap.coincidence);

  const filtered5yRows = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    return active5y.dailyRows.filter((r) => {
      if (histFilter === "coinciding" && !r.isCoinciding) return false;
      if (histFilter === "not_coinciding" && r.isCoinciding) return false;
      if (q && !r.label.toLowerCase().includes(q) && !r.dowTrend.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [active5y.dailyRows, histFilter, histSearch]);

  const pageSize = 15;
  const totalPages = Math.max(1, Math.ceil(filtered5yRows.length / pageSize));
  const safePage = Math.min(histPage, totalPages - 1);
  const pageRows = filtered5yRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  const chartData = useMemo(() => {
    const endIdx = activeSnap.currentIndex;
    const startIdx = Math.max(0, endIdx - 74);
    const bars = activeSeries.bars.slice(startIdx, endIdx + 1);
    const wrVals = Array.from({ length: bars.length }, (_, i) => {
      const w = activeSeries.williamsR[startIdx + i];
      return Number.isFinite(w) ? w : null;
    });
    const visiblePivots = activeSnap.pivots.filter(
      (p) => p.index >= startIdx && p.index <= endIdx
    );

    let minP = Infinity;
    let maxP = -Infinity;
    for (const b of bars) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
    }
    const pad = Math.max((maxP - minP) * 0.14, 1);
    minP -= pad;
    maxP += pad;

    return { startIdx, bars, wrVals, visiblePivots, minP, maxP };
  }, [activeSeries, activeSnap]);

  const svgW = 860;
  const priceH = 148;
  const wrH = 92;
  const padL = 10;
  const padR = 64;
  const plotW = svgW - padL - padR;
  const nBars = Math.max(1, chartData.bars.length);
  const stepX = plotW / nBars;
  const xAt = (localIdx: number) => padL + localIdx * stepX + stepX / 2;
  const yPrice = (p: number) => {
    const span = Math.max(chartData.maxP - chartData.minP, 1e-4);
    return 12 + ((chartData.maxP - p) / span) * (priceH - 22);
  };
  const yWr = (w: number) => 10 + ((0 - Math.max(-100, Math.min(0, w))) / 100) * (wrH - 18);

  const wrPathD = chartData.wrVals
    .map((v, i) =>
      v === null
        ? ""
        : `${i === 0 || chartData.wrVals[i - 1] === null ? "M" : "L"} ${xAt(i).toFixed(1)} ${yWr(v).toFixed(1)}`
    )
    .filter(Boolean)
    .join(" ");

  const dHH = activeSnap.distFromHigherHigh;
  const dHL = activeSnap.distFromHigherLow;

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitCompareArrows className="h-4 w-4 text-emerald-400" />
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              5-Year Dow Theory Market Structure &amp; Williams %R Coincidence
            </h2>
            <p className="text-xs text-slate-400">
              Price Dow swings (HH/HL/LH/LL) aligned with Williams %R across all 5 years · Shows exact distance/gap whenever NOT coinciding
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${meta.cls}`}>
            {meta.label} · {activeSnap.coincidenceScore}% Sync
          </span>
          <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1">
            {TIMEFRAME_KEYS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setSelectedTf(tf);
                  setHistPage(0);
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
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
      </div>

      {/* Explicit Coinciding vs "If Not Coinciding How Far It Is" Banner */}
      <div
        className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
          activeSnap.isCoinciding
            ? "border-emerald-500/60 bg-emerald-950/50 text-emerald-200"
            : "border-amber-500/60 bg-amber-950/40 text-amber-200"
        }`}
      >
        <div className="flex items-center gap-2 font-semibold">
          <span>
            {activeSnap.isCoinciding
              ? `COINCIDING (${selectedTf}): Price Dow Structure (${activeSnap.dowTrend}) and Williams %R (${activeSnap.wrStructure}) are aligned.`
              : `NOT COINCIDING (${selectedTf}): ${activeSnap.gapIfNotCoinciding.howFarText}`}
          </span>
        </div>
        <span className="font-mono text-[11px]">
          5Y Coinciding: {active5y.coincidingPct.toFixed(1)}% ({active5y.coincidingCount.toLocaleString()}/{active5y.evaluatedBars.toLocaleString()}) · Avg Non-Coinciding Gap: {active5y.avgWrGapWhenNotCoinciding.toFixed(1)} W%R pts
        </span>
      </div>

      {/* 4 Compact Live Cards */}
      <div className="mb-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
            <span>Dow Theory ({selectedTf})</span>
            <Compass className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div
            className={`mt-1 text-sm font-extrabold ${
              activeSnap.dowTrend.startsWith("UPTREND")
                ? "text-emerald-400"
                : activeSnap.dowTrend.startsWith("DOWNTREND")
                  ? "text-rose-400"
                  : "text-amber-300"
            }`}
          >
            {activeSnap.dowTrend}
          </div>
          <div className="mt-1 truncate font-mono text-[11px] text-slate-400" title={activeSnap.sequenceLabel}>
            {activeSnap.sequenceLabel}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
            <span>W%R Swings &amp; Gap</span>
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-100">{activeSnap.wrStructure}</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                activeSnap.isCoinciding
                  ? "bg-emerald-950 text-emerald-300"
                  : "bg-amber-950 text-amber-300"
              }`}
            >
              {activeSnap.isCoinciding
                ? "0.0 Gap"
                : `Gap ${activeSnap.gapIfNotCoinciding.wrGapPts.toFixed(1)} pts`}
            </span>
          </div>
          <div className="mt-1 truncate font-mono text-[11px] text-slate-400" title={activeSnap.wrSequenceLabel}>
            {activeSnap.wrSequenceLabel}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
            <span>Distance from {dHH?.targetTag ?? "HH"}</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          {dHH ? (
            <>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-sm font-extrabold text-slate-100">
                  {dHH.targetPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    dHH.pointsDiff >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {dHH.pointsDiff >= 0 ? `+${dHH.pointsDiff.toFixed(1)}` : dHH.pointsDiff.toFixed(1)} (
                  {dHH.pctDiff >= 0 ? "+" : ""}
                  {dHH.pctDiff.toFixed(2)}%)
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>{dHH.barsAgo} bars ago</span>
                <span>W%R Δ {dHH.wrDiff >= 0 ? "+" : ""}{dHH.wrDiff.toFixed(1)}</span>
              </div>
            </>
          ) : (
            <div className="mt-2 text-xs text-slate-500">Warmup</div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-slate-400">
            <span>Distance from {dHL?.targetTag ?? "HL"}</span>
            <ArrowDownRight className="h-3.5 w-3.5 text-rose-400" />
          </div>
          {dHL ? (
            <>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-sm font-extrabold text-slate-100">
                  {dHL.targetPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                </span>
                <span
                  className={`font-mono text-xs font-bold ${
                    dHL.pointsDiff >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {dHL.pointsDiff >= 0 ? `+${dHL.pointsDiff.toFixed(1)}` : dHL.pointsDiff.toFixed(1)} (
                  {dHL.pctDiff >= 0 ? "+" : ""}
                  {dHL.pctDiff.toFixed(2)}%)
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
                <span>{dHL.barsAgo} bars ago</span>
                <span>W%R Δ {dHL.wrDiff >= 0 ? "+" : ""}{dHL.wrDiff.toFixed(1)}</span>
              </div>
            </>
          ) : (
            <div className="mt-2 text-xs text-slate-500">Warmup</div>
          )}
        </div>
      </div>

      {/* Synchronized Price Dow + Williams %R Visual */}
      <div className="mb-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90 p-2">
        <svg viewBox={`0 0 ${svgW} ${priceH + wrH + 8}`} className="w-full select-none">
          {dHH && (
            <g>
              <line
                x1={padL}
                y1={yPrice(dHH.targetPrice)}
                x2={svgW - padR}
                y2={yPrice(dHH.targetPrice)}
                stroke="#10b981"
                strokeWidth={1}
                strokeDasharray="4 3"
                opacity={0.75}
              />
              <text x={svgW - padR + 4} y={yPrice(dHH.targetPrice) + 3} fill="#34d399" fontSize={10} fontFamily="monospace">
                {dHH.targetTag} {Math.round(dHH.targetPrice)}
              </text>
            </g>
          )}
          {dHL && (
            <g>
              <line
                x1={padL}
                y1={yPrice(dHL.targetPrice)}
                x2={svgW - padR}
                y2={yPrice(dHL.targetPrice)}
                stroke="#38bdf8"
                strokeWidth={1}
                strokeDasharray="4 3"
                opacity={0.75}
              />
              <text x={svgW - padR + 4} y={yPrice(dHL.targetPrice) + 3} fill="#38bdf8" fontSize={10} fontFamily="monospace">
                {dHL.targetTag} {Math.round(dHL.targetPrice)}
              </text>
            </g>
          )}

          {chartData.bars.map((b, idx) => {
            const cx = xAt(idx);
            const col = b.close >= b.open ? "#22c55e" : "#ef4444";
            const bw = Math.max(2, stepX * 0.58);
            const yO = yPrice(b.open);
            const yC = yPrice(b.close);
            return (
              <g key={b.time + "-" + idx}>
                <line x1={cx} y1={yPrice(b.high)} x2={cx} y2={yPrice(b.low)} stroke={col} strokeWidth={1.2} />
                <rect x={cx - bw / 2} y={Math.min(yO, yC)} width={bw} height={Math.max(Math.abs(yC - yO), 1.5)} fill={col} />
              </g>
            );
          })}

          {chartData.visiblePivots.map((pv) => {
            const cx = xAt(pv.index - chartData.startIdx);
            const cy = yPrice(pv.price);
            const col = tagColor(pv.priceTag);
            return (
              <g key={`p-${pv.index}-${pv.type}`}>
                <circle cx={cx} cy={cy} r={2.8} fill={col} />
                <text x={cx} y={cy + (pv.type === "high" ? -6 : 11)} textAnchor="middle" fill={col} fontSize={8.5} fontWeight="bold" fontFamily="monospace">
                  {pv.priceTag}
                </text>
              </g>
            );
          })}

          <line x1={0} y1={priceH + 2} x2={svgW} y2={priceH + 2} stroke="#1e293b" strokeWidth={1} />

          <g transform={`translate(0, ${priceH + 6})`}>
            {[-20, -50, -80].map((lvl) => (
              <g key={lvl}>
                <line x1={padL} y1={yWr(lvl)} x2={svgW - padR} y2={yWr(lvl)} stroke="#334155" strokeDasharray="3 3" strokeWidth={1} />
                <text x={svgW - padR + 4} y={yWr(lvl) + 3} fill="#94a3b8" fontSize={9.5} fontFamily="monospace">
                  {lvl}
                </text>
              </g>
            ))}
            {wrPathD && <path d={wrPathD} fill="none" stroke="#38bdf8" strokeWidth={1.6} />}
            {chartData.visiblePivots.map((pv) => {
              if (!Number.isFinite(pv.wr)) return null;
              const cx = xAt(pv.index - chartData.startIdx);
              const cy = yWr(pv.wr);
              const col = tagColor(pv.wrTag);
              return (
                <g key={`w-${pv.index}-${pv.type}`}>
                  <circle cx={cx} cy={cy} r={pv.coincides ? 3.8 : 2.5} fill={col} stroke={pv.coincides ? "#fff" : "none"} strokeWidth={1} />
                  <text x={cx} y={pv.type === "high" ? Math.max(8, cy - 5) : Math.min(wrH - 2, cy + 10)} textAnchor="middle" fill={col} fontSize={8} fontWeight="bold" fontFamily="monospace">
                    {pv.wrTag}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      {/* Full 5-Year All-6-Timeframe Coincidence & Non-Coinciding Gap Summary Table */}
      <div className="mb-4 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/75">
        <div className="border-b border-slate-800 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-300">
          All 5-Year Dow Theory × Williams %R Coincidence &amp; Non-Coinciding Gap Summary (2021-12-06 to 2026-12-04)
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <th className="px-3 py-2">TF</th>
              <th className="px-3 py-2 text-right">5Y Bars</th>
              <th className="px-3 py-2 text-right">Coinciding</th>
              <th className="px-3 py-2 text-right">Not Coinciding</th>
              <th className="px-3 py-2 text-right">Avg W%R Gap (If Not Coinc.)</th>
              <th className="px-3 py-2 text-right">Max W%R Gap</th>
              <th className="px-3 py-2 text-right">Avg |Dist HH|</th>
              <th className="px-3 py-2 text-right">Now Status &amp; Gap</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {TIMEFRAME_KEYS.map((tf) => {
              const fy = fiveYearByTf[tf];
              const live = structureByTf[tf];
              return (
                <tr
                  key={tf}
                  onClick={() => {
                    setSelectedTf(tf);
                    setHistPage(0);
                  }}
                  className={`cursor-pointer transition hover:bg-slate-900 ${
                    selectedTf === tf ? "bg-slate-900/90" : ""
                  }`}
                >
                  <td className="px-3 py-2 font-bold text-sky-300">{tf}</td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300">{fy.evaluatedBars.toLocaleString()}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-emerald-400">
                    {fy.coincidingCount.toLocaleString()} ({fy.coincidingPct.toFixed(1)}%)
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-amber-300">
                    {fy.notCoincidingCount.toLocaleString()} ({fy.notCoincidingPct.toFixed(1)}%)
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-200">
                    {fy.avgWrGapWhenNotCoinciding.toFixed(1)} W%R pts
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-400">
                    {fy.maxWrGapWhenNotCoinciding.toFixed(1)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300">
                    {fy.avgDistHHPct.toFixed(2)}%
                  </td>
                  <td className="px-3 py-2 text-right font-mono">
                    {live.isCoinciding ? (
                      <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[11px] font-bold text-emerald-300">
                        COINCIDING
                      </span>
                    ) : (
                      <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[11px] font-bold text-amber-300">
                        {live.gapIfNotCoinciding.wrGapPts.toFixed(1)} W%R pts away
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 5-Year Historical Coincidence & Non-Coinciding Gap Log (All 1,235 Days) */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            5-Year {selectedTf} Daily Dow × W%R Log ({filtered5yRows.length.toLocaleString()} trading days · Click any day to inspect)
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={histSearch}
                onChange={(e) => {
                  setHistSearch(e.target.value);
                  setHistPage(0);
                }}
                placeholder="Date or trend..."
                className="w-40 rounded-lg border border-slate-700 bg-slate-900 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <select
              value={histFilter}
              onChange={(e) => {
                setHistFilter(e.target.value as "all" | "coinciding" | "not_coinciding");
                setHistPage(0);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
            >
              <option value="all">All 5Y Days</option>
              <option value="coinciding">Coinciding Only</option>
              <option value="not_coinciding">Not Coinciding Only (Gap &gt; 0)</option>
            </select>
            <div className="flex items-center gap-1 text-xs text-slate-400">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setHistPage((p) => Math.max(0, p - 1))}
                className="rounded border border-slate-700 bg-slate-900 p-1 disabled:opacity-40"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-1 font-mono text-[11px]">
                {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setHistPage((p) => Math.min(totalPages - 1, p + 1))}
                className="rounded border border-slate-700 bg-slate-900 p-1 disabled:opacity-40"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                <th className="px-2.5 py-1.5">Date/Time</th>
                <th className="px-2.5 py-1.5 text-right">Close</th>
                <th className="px-2.5 py-1.5 text-right">W%R</th>
                <th className="px-2.5 py-1.5">Dow Trend</th>
                <th className="px-2.5 py-1.5">W%R Swings</th>
                <th className="px-2.5 py-1.5">Coinciding?</th>
                <th className="px-2.5 py-1.5">How Far (If Not Coinciding)</th>
                <th className="px-2.5 py-1.5 text-right">Dist HH</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {pageRows.map((r) => (
                <tr
                  key={r.barIndex}
                  onClick={() => onJumpToTime(activeSeries.bars[r.barIndex]?.time ?? 0)}
                  className="cursor-pointer transition hover:bg-slate-900"
                >
                  <td className="px-2.5 py-1.5 font-mono text-slate-300">{r.label}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-200">
                    {r.close.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">{r.wr.toFixed(1)}</td>
                  <td className="px-2.5 py-1.5 font-medium text-slate-200">{r.dowTrend}</td>
                  <td className="px-2.5 py-1.5 font-mono text-slate-300">{r.wrStructure}</td>
                  <td className="px-2.5 py-1.5">
                    {r.isCoinciding ? (
                      <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        YES ({r.coincidence === "COINCIDING_BULLISH" ? "BULL" : "BEAR"})
                      </span>
                    ) : (
                      <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        NO ({r.coincidence})
                      </span>
                    )}
                  </td>
                  <td className="px-2.5 py-1.5 font-mono text-[11px] text-slate-300">{r.howFarText}</td>
                  <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">
                    {r.distHHPts !== null ? `${r.distHHPts >= 0 ? "+" : ""}${r.distHHPts.toFixed(1)}` : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
