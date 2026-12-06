import React, { useMemo, useState } from "react";
import { Activity, ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Compass, GitCompareArrows, Layers, Search, TrendingUp } from "lucide-react";
import {
  analyzeMarketStructure,
  scan5YearDowWrStructure,
  type BreakoutConfluence,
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

function confluenceMeta(conf: BreakoutConfluence) {
  switch (conf) {
    case "BULLISH_CONFLUENT":
      return {
        label: "CONFLUENT BREAKOUT",
        cls: "border-emerald-400/80 bg-emerald-950/80 text-emerald-300",
      };
    case "BEARISH_CONFLUENT":
      return {
        label: "CONFLUENT BREAKDOWN",
        cls: "border-rose-400/80 bg-rose-950/80 text-rose-300",
      };
    case "PRICE_ONLY_BO":
      return {
        label: "PRICE BREAKOUT",
        cls: "border-emerald-500/60 bg-emerald-950/50 text-emerald-300",
      };
    case "PRICE_ONLY_BD":
      return {
        label: "PRICE BREAKDOWN",
        cls: "border-rose-500/60 bg-rose-950/50 text-rose-300",
      };
    case "WR_ONLY_BO":
      return {
        label: "W%R BREAKOUT",
        cls: "border-sky-500/60 bg-sky-950/50 text-sky-300",
      };
    case "WR_ONLY_BD":
      return {
        label: "W%R BREAKDOWN",
        cls: "border-amber-500/60 bg-amber-950/50 text-amber-300",
      };
    default:
      return {
        label: "RANGE BOUND",
        cls: "border-slate-700 bg-slate-900 text-slate-300",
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
  const [histScope, setHistScope] = useState<"all_tf" | "selected_tf">("all_tf");
  const [histView, setHistView] = useState<"daily" | "events">("daily");
  const [histFilter, setHistFilter] = useState<
    "all" | "coinciding" | "not_coinciding" | "breakout" | "breakdown" | "confluent"
  >("all");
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
  const bo = activeSnap.breakout;
  const boMeta = confluenceMeta(bo.confluence);

  const filtered5yRows = useMemo(() => {
    const q = histSearch.trim().toLowerCase();
    const tfsToInclude = histScope === "all_tf" ? TIMEFRAME_KEYS : [selectedTf];

    if (histView === "events") {
      const combinedEvents = tfsToInclude
        .flatMap((tf) => fiveYearByTf[tf].boEvents)
        .filter((ev) => {
          if (histFilter === "coinciding" && !ev.isCoinciding) return false;
          if (histFilter === "not_coinciding" && ev.isCoinciding) return false;
          if (
            histFilter === "breakout" &&
            ev.priceState !== "PRICE_BREAKOUT" &&
            ev.wrState !== "WR_BREAKOUT" &&
            ev.confluence !== "BULLISH_CONFLUENT"
          ) {
            return false;
          }
          if (
            histFilter === "breakdown" &&
            ev.priceState !== "PRICE_BREAKDOWN" &&
            ev.wrState !== "WR_BREAKDOWN" &&
            ev.confluence !== "BEARISH_CONFLUENT"
          ) {
            return false;
          }
          if (
            histFilter === "confluent" &&
            ev.confluence !== "BULLISH_CONFLUENT" &&
            ev.confluence !== "BEARISH_CONFLUENT"
          ) {
            return false;
          }
          if (
            q &&
            !ev.label.toLowerCase().includes(q) &&
            !ev.tf.toLowerCase().includes(q) &&
            !ev.confluence.toLowerCase().includes(q)
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => (a.dateStr === b.dateStr ? a.tf.localeCompare(b.tf) : b.dateStr.localeCompare(a.dateStr)));
      return combinedEvents.map((ev) => ({ kind: "event" as const, tf: ev.tf, ev }));
    }

    const combinedDaily = tfsToInclude
      .flatMap((tf) => fiveYearByTf[tf].dailyRows.map((r) => ({ tf, r })))
      .filter(({ tf, r }) => {
        if (histFilter === "coinciding" && !r.isCoinciding) return false;
        if (histFilter === "not_coinciding" && r.isCoinciding) return false;
        if (
          histFilter === "breakout" &&
          r.priceBreakoutState !== "PRICE_BREAKOUT" &&
          r.wrBreakoutState !== "WR_BREAKOUT" &&
          r.breakoutConfluence !== "BULLISH_CONFLUENT" &&
          r.sessionBreakouts === 0
        ) {
          return false;
        }
        if (
          histFilter === "breakdown" &&
          r.priceBreakoutState !== "PRICE_BREAKDOWN" &&
          r.wrBreakoutState !== "WR_BREAKDOWN" &&
          r.breakoutConfluence !== "BEARISH_CONFLUENT" &&
          r.sessionBreakdowns === 0
        ) {
          return false;
        }
        if (
          histFilter === "confluent" &&
          r.breakoutConfluence !== "BULLISH_CONFLUENT" &&
          r.breakoutConfluence !== "BEARISH_CONFLUENT"
        ) {
          return false;
        }
        if (
          q &&
          !r.label.toLowerCase().includes(q) &&
          !tf.toLowerCase().includes(q) &&
          !r.dowTrend.toLowerCase().includes(q) &&
          !r.breakoutConfluence.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      });
    if (histScope === "all_tf") {
      combinedDaily.sort((a, b) => b.r.dateStr.localeCompare(a.r.dateStr));
    }
    return combinedDaily.map(({ tf, r }) => ({ kind: "daily" as const, tf, r }));
  }, [fiveYearByTf, selectedTf, histScope, histView, histFilter, histSearch]);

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
    const visibleWrExtrema = activeSnap.wrExtrema.filter(
      (e) => e.index >= startIdx && e.index <= endIdx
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

    return { startIdx, bars, wrVals, visiblePivots, visibleWrExtrema, minP, maxP };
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
              5-Year Dow Theory, Local Extrema &amp; Breakout / Breakdown Levels
            </h2>
            <p className="text-xs text-slate-400">
              Independent Price &amp; Williams %R local maxima/minima, breakout/breakdown levels &amp; coincidence across all 6 timeframes
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${boMeta.cls}`}>
            {boMeta.label}
          </span>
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

      {/* Price Breakout/Breakdown Levels & Independent Williams %R Local Maxima/Minima */}
      <div className="mb-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
              {selectedTf} Candle Breakout &amp; Breakdown Levels
            </span>
            <span className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${boMeta.cls}`}>
              {bo.priceState.replace("_", " ")}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-emerald-900/50 bg-emerald-950/25 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-emerald-400">Breakout Resistance (Max)</div>
              <div className="mt-0.5 flex items-baseline justify-between font-mono">
                <span className="font-bold text-slate-100">
                  {bo.priceBreakoutLevel !== null
                    ? bo.priceBreakoutLevel.toLocaleString("en-IN", { maximumFractionDigits: 2 })
                    : "—"}
                </span>
                <span className="text-[11px] text-emerald-300">
                  {bo.distToPriceBreakoutPts !== null
                    ? bo.distToPriceBreakoutPts <= 0
                      ? `BO +${Math.abs(bo.distToPriceBreakoutPts).toFixed(1)}`
                      : `Δ ${bo.distToPriceBreakoutPts.toFixed(1)} (${bo.distToPriceBreakoutPct?.toFixed(2)}%)`
                    : "—"}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-rose-900/50 bg-rose-950/25 px-2.5 py-1.5">
              <div className="text-[10px] uppercase text-rose-400">Breakdown Support (Min)</div>
              <div className="mt-0.5 flex items-baseline justify-between font-mono">
                <span className="font-bold text-slate-100">
                  {bo.priceBreakdownLevel !== null
                    ? bo.priceBreakdownLevel.toLocaleString("en-IN", { maximumFractionDigits: 2 })
                    : "—"}
                </span>
                <span className="text-[11px] text-rose-300">
                  {bo.distToPriceBreakdownPts !== null
                    ? bo.distToPriceBreakdownPts <= 0
                      ? `BD -${Math.abs(bo.distToPriceBreakdownPts).toFixed(1)}`
                      : `+${bo.distToPriceBreakdownPts.toFixed(1)} (${bo.distToPriceBreakdownPct?.toFixed(2)}%)`
                    : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-950/85 p-3">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              <Layers className="h-3.5 w-3.5 text-sky-400" />
              Independent W%R Local Max / Min &amp; Breakout ({selectedTf})
            </span>
            <span className="font-mono text-[10px] text-slate-400">
              {bo.extremaBarGap !== null ? `Extrema Gap: ${bo.extremaBarGap} bars` : "Warmup"}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border border-sky-900/50 bg-sky-950/25 px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase text-sky-400">
                <span>W%R Local High (BO)</span>
                <span>{bo.latestWrMax?.wrTag ?? ""}</span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between font-mono">
                <span className="font-bold text-slate-100">
                  {bo.wrBreakoutLevel !== null ? bo.wrBreakoutLevel.toFixed(1) : "—"}
                </span>
                <span className="text-[11px] text-sky-300">
                  {bo.distToWrBreakout !== null
                    ? bo.distToWrBreakout <= 0
                      ? `BO +${Math.abs(bo.distToWrBreakout).toFixed(1)}`
                      : `Δ ${bo.distToWrBreakout.toFixed(1)} pts`
                    : "—"}
                </span>
              </div>
            </div>
            <div className="rounded-lg border border-amber-900/50 bg-amber-950/25 px-2.5 py-1.5">
              <div className="flex items-center justify-between text-[10px] uppercase text-amber-400">
                <span>W%R Local Low (BD)</span>
                <span>{bo.latestWrMin?.wrTag ?? ""}</span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between font-mono">
                <span className="font-bold text-slate-100">
                  {bo.wrBreakdownLevel !== null ? bo.wrBreakdownLevel.toFixed(1) : "—"}
                </span>
                <span className="text-[11px] text-amber-300">
                  {bo.distToWrBreakdown !== null
                    ? bo.distToWrBreakdown <= 0
                      ? `BD -${Math.abs(bo.distToWrBreakdown).toFixed(1)}`
                      : `+${bo.distToWrBreakdown.toFixed(1)} pts`
                    : "—"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* All-6-Timeframe Live Coincidence, No Coincidence, Local Extrema, Breakout & Breakdown Matrix */}
      <div className="mb-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/85">
        <div className="border-b border-slate-800 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-200">
          All-Timeframe Coincidence, No Coincidence, Local Extrema, Breakout &amp; Breakdown Matrix ({TIMEFRAME_KEYS.join(" · ")})
        </div>
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <th className="px-2.5 py-2">TF</th>
              <th className="px-2.5 py-2">Coincidence / No Coincidence</th>
              <th className="px-2.5 py-2">How Far (If No Coinc.)</th>
              <th className="px-2.5 py-2">Price Extrema (Max / Min)</th>
              <th className="px-2.5 py-2">W%R Extrema (Max / Min)</th>
              <th className="px-2.5 py-2">Breakout Level &amp; Dist</th>
              <th className="px-2.5 py-2">Breakdown Level &amp; Dist</th>
              <th className="px-2.5 py-2 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {TIMEFRAME_KEYS.map((tf) => {
              const s = structureByTf[tf];
              const tfBo = s.breakout;
              const tfConf = confluenceMeta(tfBo.confluence);
              return (
                <tr
                  key={`matrix-${tf}`}
                  onClick={() => {
                    setSelectedTf(tf);
                    setHistPage(0);
                  }}
                  className={`cursor-pointer transition hover:bg-slate-900 ${
                    selectedTf === tf ? "bg-slate-900/90" : ""
                  }`}
                >
                  <td className="px-2.5 py-2 font-bold text-sky-300">{tf}</td>
                  <td className="px-2.5 py-2">
                    {s.isCoinciding ? (
                      <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                        COINCIDING ({s.coincidence === "COINCIDING_BULLISH" ? "BULL" : "BEAR"})
                      </span>
                    ) : (
                      <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        NO COINCIDENCE
                      </span>
                    )}
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {s.dowTrend} · {s.wrStructure}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px] text-slate-300">
                    {s.isCoinciding ? "0.0 W%R pts (Aligned)" : `${s.gapIfNotCoinciding.wrGapPts.toFixed(1)} W%R pts`}
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px] text-slate-200">
                    <span className="text-emerald-300">
                      H:{tfBo.latestPriceMax ? Math.round(tfBo.latestPriceMax.price) : "—"}
                    </span>{" "}
                    /{" "}
                    <span className="text-rose-300">
                      L:{tfBo.latestPriceMin ? Math.round(tfBo.latestPriceMin.price) : "—"}
                    </span>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px] text-slate-200">
                    <span className="text-sky-300">
                      {tfBo.latestWrMax ? `${tfBo.latestWrMax.value.toFixed(1)}(${tfBo.latestWrMax.wrTag})` : "—"}
                    </span>{" "}
                    /{" "}
                    <span className="text-amber-300">
                      {tfBo.latestWrMin ? `${tfBo.latestWrMin.value.toFixed(1)}(${tfBo.latestWrMin.wrTag})` : "—"}
                    </span>
                    <div className="text-[10px] text-slate-400">
                      Gap: {tfBo.extremaBarGap !== null ? `${tfBo.extremaBarGap} bars` : "—"}
                    </div>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">
                    <div className="text-emerald-300">
                      {tfBo.priceBreakoutLevel !== null ? tfBo.priceBreakoutLevel.toFixed(1) : "—"}{" "}
                      <span className="text-[10px] text-slate-400">
                        ({tfBo.distToPriceBreakoutPts !== null
                          ? tfBo.distToPriceBreakoutPts <= 0
                            ? `BO +${Math.abs(tfBo.distToPriceBreakoutPts).toFixed(1)}`
                            : `Δ${tfBo.distToPriceBreakoutPts.toFixed(1)}`
                          : "—"})
                      </span>
                    </div>
                    <div className="text-[10px] text-sky-300">
                      W%R: {tfBo.wrBreakoutLevel !== null ? tfBo.wrBreakoutLevel.toFixed(1) : "—"} (
                      {tfBo.distToWrBreakout !== null
                        ? tfBo.distToWrBreakout <= 0
                          ? "BO"
                          : `Δ${tfBo.distToWrBreakout.toFixed(1)}`
                        : "—"}
                      )
                    </div>
                  </td>
                  <td className="px-2.5 py-2 font-mono text-[11px]">
                    <div className="text-rose-300">
                      {tfBo.priceBreakdownLevel !== null ? tfBo.priceBreakdownLevel.toFixed(1) : "—"}{" "}
                      <span className="text-[10px] text-slate-400">
                        ({tfBo.distToPriceBreakdownPts !== null
                          ? tfBo.distToPriceBreakdownPts <= 0
                            ? `BD -${Math.abs(tfBo.distToPriceBreakdownPts).toFixed(1)}`
                            : `+${tfBo.distToPriceBreakdownPts.toFixed(1)}`
                          : "—"})
                      </span>
                    </div>
                    <div className="text-[10px] text-amber-300">
                      W%R: {tfBo.wrBreakdownLevel !== null ? tfBo.wrBreakdownLevel.toFixed(1) : "—"} (
                      {tfBo.distToWrBreakdown !== null
                        ? tfBo.distToWrBreakdown <= 0
                          ? "BD"
                          : `+${tfBo.distToWrBreakdown.toFixed(1)}`
                        : "—"}
                      )
                    </div>
                  </td>
                  <td className="px-2.5 py-2 text-right">
                    <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${tfConf.cls}`}>
                      {tfConf.label}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Synchronized Price Dow + Williams %R Visual */}
      <div className="mb-4 overflow-hidden rounded-xl border border-slate-800 bg-slate-950/90 p-2">
        <svg viewBox={`0 0 ${svgW} ${priceH + wrH + 8}`} className="w-full select-none">
          {bo.priceBreakoutLevel !== null && (
            <g>
              <line
                x1={padL}
                y1={yPrice(bo.priceBreakoutLevel)}
                x2={svgW - padR}
                y2={yPrice(bo.priceBreakoutLevel)}
                stroke="#22c55e"
                strokeWidth={1.3}
                strokeDasharray="6 3"
                opacity={0.9}
              />
              <text x={svgW - padR + 4} y={yPrice(bo.priceBreakoutLevel) + 3} fill="#4ade80" fontSize={9.5} fontWeight="bold" fontFamily="monospace">
                BO {Math.round(bo.priceBreakoutLevel)}
              </text>
            </g>
          )}
          {bo.priceBreakdownLevel !== null && (
            <g>
              <line
                x1={padL}
                y1={yPrice(bo.priceBreakdownLevel)}
                x2={svgW - padR}
                y2={yPrice(bo.priceBreakdownLevel)}
                stroke="#f43f5e"
                strokeWidth={1.3}
                strokeDasharray="6 3"
                opacity={0.9}
              />
              <text x={svgW - padR + 4} y={yPrice(bo.priceBreakdownLevel) + 3} fill="#fb7185" fontSize={9.5} fontWeight="bold" fontFamily="monospace">
                BD {Math.round(bo.priceBreakdownLevel)}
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
            {bo.wrBreakoutLevel !== null && (
              <g>
                <line
                  x1={padL}
                  y1={yWr(bo.wrBreakoutLevel)}
                  x2={svgW - padR}
                  y2={yWr(bo.wrBreakoutLevel)}
                  stroke="#34d399"
                  strokeWidth={1.1}
                  strokeDasharray="5 3"
                  opacity={0.85}
                />
                <text x={padL + 4} y={Math.max(9, yWr(bo.wrBreakoutLevel) - 3)} fill="#34d399" fontSize={8.5} fontFamily="monospace">
                  W%R BO {bo.wrBreakoutLevel.toFixed(1)}
                </text>
              </g>
            )}
            {bo.wrBreakdownLevel !== null && (
              <g>
                <line
                  x1={padL}
                  y1={yWr(bo.wrBreakdownLevel)}
                  x2={svgW - padR}
                  y2={yWr(bo.wrBreakdownLevel)}
                  stroke="#fb7185"
                  strokeWidth={1.1}
                  strokeDasharray="5 3"
                  opacity={0.85}
                />
                <text x={padL + 4} y={Math.min(wrH - 2, yWr(bo.wrBreakdownLevel) + 9)} fill="#fb7185" fontSize={8.5} fontFamily="monospace">
                  W%R BD {bo.wrBreakdownLevel.toFixed(1)}
                </text>
              </g>
            )}
            {wrPathD && <path d={wrPathD} fill="none" stroke="#38bdf8" strokeWidth={1.6} />}
            {chartData.visibleWrExtrema.map((ex) => {
              const cx = xAt(ex.index - chartData.startIdx);
              const cy = yWr(ex.value);
              const isMax = ex.kind === "WR_MAX";
              const col = isMax ? "#4ade80" : "#fb7185";
              const pts = isMax
                ? `${cx},${cy - 5} ${cx - 4},${cy + 2} ${cx + 4},${cy + 2}`
                : `${cx},${cy + 5} ${cx - 4},${cy - 2} ${cx + 4},${cy - 2}`;
              return (
                <g key={`wr-ex-${ex.index}-${ex.kind}`}>
                  <polygon points={pts} fill={col} stroke="#0f172a" strokeWidth={0.8} />
                  <text
                    x={cx}
                    y={isMax ? Math.max(8, cy - 7) : Math.min(wrH - 2, cy + 12)}
                    textAnchor="middle"
                    fill={col}
                    fontSize={7.8}
                    fontWeight="bold"
                    fontFamily="monospace"
                  >
                    {isMax ? "WHi" : "WLo"}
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
              <th className="px-3 py-2 text-right">Avg W%R Gap</th>
              <th className="px-3 py-2 text-right">5Y Local Extrema (P | W%R)</th>
              <th className="px-3 py-2 text-right">Price BO / BD</th>
              <th className="px-3 py-2 text-right">W%R BO / BD</th>
              <th className="px-3 py-2 text-right">Confluent BO / BD</th>
              <th className="px-3 py-2 text-right">Extrema Gap</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {TIMEFRAME_KEYS.map((tf) => {
              const fy = fiveYearByTf[tf];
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
                    {fy.avgWrGapWhenNotCoinciding.toFixed(1)} pts
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[11px] text-slate-200">
                    <span className="text-emerald-300">{fy.priceMaxCount}/{fy.priceMinCount}</span>{" "}
                    <span className="text-slate-500">|</span>{" "}
                    <span className="text-sky-300">{fy.wrMaxCount}/{fy.wrMinCount}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-200">
                    <span className="text-emerald-400">{fy.priceBreakoutCount.toLocaleString()}</span> /{" "}
                    <span className="text-rose-400">{fy.priceBreakdownCount.toLocaleString()}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-200">
                    <span className="text-sky-400">{fy.wrBreakoutCount.toLocaleString()}</span> /{" "}
                    <span className="text-amber-300">{fy.wrBreakdownCount.toLocaleString()}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-200">
                    <span className="text-emerald-300">{fy.confluentBreakoutCount.toLocaleString()}</span> /{" "}
                    <span className="text-rose-300">{fy.confluentBreakdownCount.toLocaleString()}</span>
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-300">
                    {fy.avgExtremaBarGap.toFixed(1)} bars
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* 5-Year Historical Coincidence, No Coincidence, Local Extrema & Breakout/Breakdown Log */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              5-Year {histScope === "all_tf" ? "All 6 Timeframes" : selectedTf}{" "}
              {histView === "events" ? "Exact BO/BD Bar Triggers" : "Daily Rollup"} (
              {filtered5yRows.length.toLocaleString()} rows)
            </span>
            <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setHistScope("all_tf");
                  setHistPage(0);
                }}
                className={`rounded px-2 py-0.5 font-bold ${
                  histScope === "all_tf" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                All 6 TFs
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistScope("selected_tf");
                  setHistPage(0);
                }}
                className={`rounded px-2 py-0.5 font-bold ${
                  histScope === "selected_tf" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {selectedTf} Only
              </button>
            </div>
            <div className="flex rounded-lg border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setHistView("daily");
                  setHistPage(0);
                }}
                className={`rounded px-2 py-0.5 font-bold ${
                  histView === "daily" ? "bg-emerald-700 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                5Y Daily Log
              </button>
              <button
                type="button"
                onClick={() => {
                  setHistView("events");
                  setHistPage(0);
                }}
                className={`rounded px-2 py-0.5 font-bold ${
                  histView === "events" ? "bg-emerald-700 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                5Y BO/BD Triggers
              </button>
            </div>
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
                placeholder="Date, TF, breakout..."
                className="w-40 rounded-lg border border-slate-700 bg-slate-900 py-1 pl-7 pr-2 text-xs text-slate-100 placeholder:text-slate-500"
              />
            </div>
            <select
              value={histFilter}
              onChange={(e) => {
                setHistFilter(
                  e.target.value as "all" | "coinciding" | "not_coinciding" | "breakout" | "breakdown" | "confluent"
                );
                setHistPage(0);
              }}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200"
            >
              <option value="all">All 5Y Rows</option>
              <option value="coinciding">Coinciding Only</option>
              <option value="not_coinciding">No Coincidence Only (Gap &gt; 0)</option>
              <option value="breakout">Breakout Only (Price / W%R BO)</option>
              <option value="breakdown">Breakdown Only (Price / W%R BD)</option>
              <option value="confluent">Confluent BO / BD Only</option>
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
                <th className="px-2 py-1.5">TF</th>
                <th className="px-2 py-1.5">Date/Time</th>
                <th className="px-2 py-1.5 text-right">Close</th>
                <th className="px-2 py-1.5 text-right">W%R</th>
                <th className="px-2 py-1.5">Coinciding / Gap</th>
                <th className="px-2 py-1.5">Local Extrema (Price | W%R)</th>
                <th className="px-2 py-1.5">BO / BD Status</th>
                <th className="px-2 py-1.5 text-right">BO / BD Dist</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {pageRows.map((item) => {
                const rowTf = item.tf;
                const rowData = item.kind === "daily" ? item.r : item.ev;
                const conf = item.kind === "daily" ? item.r.breakoutConfluence : item.ev.confluence;
                const cMeta = confluenceMeta(conf);
                const boDist = item.kind === "daily" ? item.r.distToBreakoutPts : item.ev.distToBreakoutPts;
                const bdDist = item.kind === "daily" ? item.r.distToBreakdownPts : item.ev.distToBreakdownPts;
                return (
                  <tr
                    key={`${rowTf}-${rowData.barIndex}`}
                    onClick={() => onJumpToTime(seriesMap[rowTf].bars[rowData.barIndex]?.time ?? 0)}
                    className="cursor-pointer transition hover:bg-slate-900"
                  >
                    <td className="px-2 py-1.5 font-bold text-sky-300">{rowTf}</td>
                    <td className="px-2 py-1.5 font-mono text-slate-300">{rowData.label}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-200">
                      {rowData.close.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-300">{rowData.wr.toFixed(1)}</td>
                    <td className="px-2 py-1.5">
                      {rowData.isCoinciding ? (
                        <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                          COINC ({rowData.coincidence === "COINCIDING_BULLISH" ? "BULL" : "BEAR"})
                        </span>
                      ) : (
                        <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                          NO COINC ({rowData.wrGapPts.toFixed(1)} pts)
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[11px] text-slate-300">
                      H:{rowData.priceBreakoutLevel !== null ? Math.round(rowData.priceBreakoutLevel) : "—"}/
                      L:{rowData.priceBreakdownLevel !== null ? Math.round(rowData.priceBreakdownLevel) : "—"} |{" "}
                      {rowData.wrBreakoutLevel !== null ? rowData.wrBreakoutLevel.toFixed(0) : "—"}/
                      {rowData.wrBreakdownLevel !== null ? rowData.wrBreakdownLevel.toFixed(0) : "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${cMeta.cls}`}>
                        {cMeta.label}
                      </span>
                      {item.kind === "daily" &&
                        (item.r.sessionBreakouts > 0 || item.r.sessionBreakdowns > 0) && (
                          <span className="ml-1 font-mono text-[10px] text-slate-400">
                            ({item.r.sessionBreakouts}↑/{item.r.sessionBreakdowns}↓)
                          </span>
                        )}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-[11px] text-slate-300">
                      {boDist !== null ? `BO:${boDist.toFixed(0)}` : "—"} /{" "}
                      {bdDist !== null ? `BD:${bdDist.toFixed(0)}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};
