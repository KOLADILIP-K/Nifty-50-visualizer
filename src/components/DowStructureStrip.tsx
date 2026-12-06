import React, { useMemo, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, Compass, GitCompareArrows } from "lucide-react";
import { analyzeMarketStructure, type MarketStructureSnapshot, type SwingKind } from "../engine/marketStructure";
import { TIMEFRAME_KEYS, type TimeframeKey, type TimeframeSeries } from "../engine/types";

interface DowStructureStripProps {
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  currentBaseIdx: number;
  closedOnly: boolean;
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
        label: "BULLISH DIVERGENCE (W%R HL vs Price LL)",
        cls: "border-sky-400/80 bg-sky-950/80 text-sky-300",
      };
    case "BEARISH_DIVERGENCE":
      return {
        label: "BEARISH DIVERGENCE (W%R LH vs Price HH)",
        cls: "border-amber-400/80 bg-amber-950/80 text-amber-300",
      };
    default:
      return {
        label: "TRANSITION / MIXED",
        cls: "border-slate-600 bg-slate-900 text-slate-300",
      };
  }
}

export const DowStructureStrip: React.FC<DowStructureStripProps> = ({
  seriesMap,
  currentBaseIdx,
  closedOnly,
}) => {
  const [selectedTf, setSelectedTf] = useState<TimeframeKey>("5m");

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
  const meta = coincidenceMeta(activeSnap.coincidence);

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
              Dow Theory Market Structure &amp; Williams %R Coincidence
            </h2>
            <p className="text-xs text-slate-400">
              Price Dow swings (HH/HL/LH/LL) aligned with Williams %R swings and exact distance from Higher High / Higher Low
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
                onClick={() => setSelectedTf(tf)}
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

      {/* 4 Compact Metrics */}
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
            <span>Williams %R Swings</span>
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div className="mt-1 flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-100">{activeSnap.wrStructure}</span>
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                Number.isFinite(activeSnap.currentWr) && activeSnap.currentWr >= -50
                  ? "bg-emerald-950 text-emerald-300"
                  : "bg-rose-950 text-rose-300"
              }`}
            >
              {Number.isFinite(activeSnap.currentWr) ? activeSnap.currentWr.toFixed(1) : "—"}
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
      <div className="mb-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90 p-2">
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

      {/* All 6 Timeframe Confluence Row */}
      <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {TIMEFRAME_KEYS.map((tf) => {
          const s = structureByTf[tf];
          const hh = s.distFromHigherHigh;
          const m = coincidenceMeta(s.coincidence);
          return (
            <button
              key={tf}
              type="button"
              onClick={() => setSelectedTf(tf)}
              className={`rounded-xl border p-2 text-left transition ${
                selectedTf === tf
                  ? "border-sky-500 bg-slate-900"
                  : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-sky-300">{tf}</span>
                <span className="font-mono text-[11px] text-slate-400">{s.coincidenceScore}%</span>
              </div>
              <div className="mt-0.5 truncate text-[11px] font-semibold text-slate-200">{s.dowTrend}</div>
              <div className={`mt-1 inline-block rounded border px-1 py-0.5 text-[10px] font-bold ${m.cls}`}>
                {s.wrStructure}
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-400">
                HH Δ: {hh ? `${hh.pointsDiff >= 0 ? "+" : ""}${hh.pointsDiff.toFixed(1)}` : "—"}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
