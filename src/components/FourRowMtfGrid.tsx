import React from "react";
import { groupConsecutiveBoxes } from "../engine/grouping";
import { getRsiBoxColor, getWrBoxColor } from "../engine/indicators";
import { analyzeFiveCandles } from "../engine/patterns";
import {
  TIMEFRAME_DISPLAY_NUM,
  TIMEFRAME_KEYS,
  type BoxColor,
  type CandleBar,
  type OverboughtColorMode,
  type TimeframeKey,
} from "../engine/types";

export interface MtfColumnData {
  tf: TimeframeKey;
  bar: CandleBar | null;
  trailing5: CandleBar[];
  rsi: number;
  williamsR: number;
  color: BoxColor;
}

interface FourRowMtfGridProps {
  columns: MtfColumnData[];
  overboughtMode: OverboughtColorMode;
  showAllRow34: boolean;
  onToggleShowAllRow34: () => void;
}

function FiveCandleSvg({ candles }: { candles: CandleBar[] }) {
  if (candles.length === 0) {
    return (
      <div className="flex h-20 items-center justify-center text-xs text-slate-600">
        —
      </div>
    );
  }

  let minP = Infinity;
  let maxP = -Infinity;
  for (const c of candles) {
    if (c.low < minP) minP = c.low;
    if (c.high > maxP) maxP = c.high;
  }
  const span = Math.max(maxP - minP, 1e-4);
  const w = 150;
  const h = 76;
  const padX = 12;
  const padY = 8;
  const plotH = h - padY * 2;
  const slotW = (w - padX * 2) / 5;
  const yOf = (p: number) => padY + ((maxP - p) / span) * plotH;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-20 w-full select-none"
      role="img"
      aria-label="5-candle pattern"
    >
      {candles.map((c, idx) => {
        const offset = 5 - candles.length + idx;
        const cx = padX + offset * slotW + slotW / 2;
        const isGreen = c.close >= c.open;
        const fill = isGreen ? "#22c55e" : "#ef4444";
        const yH = yOf(c.high);
        const yL = yOf(c.low);
        const yO = yOf(c.open);
        const yC = yOf(c.close);
        const bodyTop = Math.min(yO, yC);
        const bodyH = Math.max(Math.abs(yC - yO), 2.5);
        const bodyW = Math.max(10, slotW * 0.56);

        return (
          <g key={c.time + "-" + idx}>
            <title>{`${c.label} | O:${c.open.toFixed(2)} H:${c.high.toFixed(2)} L:${c.low.toFixed(2)} C:${c.close.toFixed(2)}`}</title>
            <line x1={cx} y1={yH} x2={cx} y2={yL} stroke={fill} strokeWidth={2} strokeLinecap="round" />
            <rect
              x={cx - bodyW / 2}
              y={bodyTop}
              width={bodyW}
              height={bodyH}
              rx={1.5}
              fill={fill}
            />
          </g>
        );
      })}
    </svg>
  );
}

export const FourRowMtfGrid: React.FC<FourRowMtfGridProps> = ({
  columns,
  overboughtMode,
  showAllRow34,
  onToggleShowAllRow34,
}) => {
  const colors = columns.map((c) => c.color);
  const groups = groupConsecutiveBoxes(colors, TIMEFRAME_KEYS);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Multi-Timeframe 4-Row Color Grid
          </h2>
          <p className="text-xs text-slate-400">
            Row 1: Timeframe Box & Outer Same-Color Grouping · Row 2: 5-Candle Image · Row 3: RSI · Row 4: Williams %R
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleShowAllRow34}
          className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:border-slate-500 hover:bg-slate-700"
        >
          {showAllRow34 ? "Rows 3–4: All 6 TFs" : "Rows 3–4: 5m & 15m Only"}
        </button>
      </div>

      {/* ROW 1: Horizontal Boxes with Consecutive Same-Color Outer Grouping */}
      <div className="flex flex-col gap-3 md:flex-row md:items-stretch">
        {groups.map((grp) => {
          const isOuter = grp.length >= 2;
          const isGreen = grp.color === "green";
          const outerBorderClass = isOuter
            ? isGreen
              ? "border-2 border-emerald-400 bg-emerald-950/35 shadow-[0_0_24px_rgba(16,185,129,0.18)]"
              : "border-2 border-rose-400 bg-rose-950/35 shadow-[0_0_24px_rgba(244,63,94,0.18)]"
            : "border border-transparent bg-transparent";

          return (
            <div
              key={`${grp.startIdx}-${grp.endIdx}`}
              style={{ flex: grp.length }}
              className={`rounded-xl p-2 transition-all ${outerBorderClass}`}
            >
              {isOuter && (
                <div
                  className={`mb-1.5 flex items-center justify-between px-1 text-[11px] font-bold tracking-wider uppercase ${
                    isGreen ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  <span>{`${grp.length}x ${grp.color.toUpperCase()} OUTER BOX`}</span>
                  <span className="opacity-80">{grp.timeframes.join(" · ")}</span>
                </div>
              )}

              <div
                className="grid gap-2"
                style={{ gridTemplateColumns: `repeat(${grp.length}, minmax(0, 1fr))` }}
              >
                {columns.slice(grp.startIdx, grp.endIdx + 1).map((col) => {
                  const bar = col.bar;
                  const retPct =
                    bar && bar.open !== 0 ? ((bar.close - bar.open) / bar.open) * 100 : 0;
                  const boxBg =
                    col.color === "green"
                      ? "border-emerald-400/90 bg-emerald-600 text-white hover:bg-emerald-500"
                      : "border-rose-400/90 bg-rose-600 text-white hover:bg-rose-500";
                  const pat = analyzeFiveCandles(col.trailing5);
                  const showRsiWr = showAllRow34 || col.tf === "5m" || col.tf === "15m";
                  const rsiColor = getRsiBoxColor(col.rsi, overboughtMode);
                  const wrColor = getWrBoxColor(col.williamsR, overboughtMode);

                  return (
                    <div key={col.tf} className="flex flex-col gap-2">
                      {/* ROW 1 CELL: Number Only inside Green/Red Box */}
                      <div
                        title={
                          bar
                            ? `${col.tf} (${bar.label}) | O:${bar.open.toFixed(2)} H:${bar.high.toFixed(2)} L:${bar.low.toFixed(2)} C:${bar.close.toFixed(2)} (${retPct >= 0 ? "+" : ""}${retPct.toFixed(2)}%)`
                            : col.tf
                        }
                        className={`flex h-16 items-center justify-center rounded-lg border-2 text-2xl font-extrabold tracking-tight shadow-inner transition-colors ${boxBg}`}
                      >
                        {TIMEFRAME_DISPLAY_NUM[col.tf]}
                      </div>

                      {/* ROW 2 CELL: 5-Candle Image Only (nothing else) */}
                      <div
                        title={`${col.tf} 5-Candle Pattern: ${pat.ratioLabel} · ${pat.patternName}`}
                        className="flex h-22 items-center justify-center rounded-lg border border-slate-800 bg-slate-950/90 px-1.5"
                      >
                        <FiveCandleSvg candles={col.trailing5} />
                      </div>

                      {/* ROW 3 CELL: RSI (Number & Color Only) */}
                      {showRsiWr ? (
                        <div
                          title={`${col.tf} RSI(14): ${Number.isFinite(col.rsi) ? col.rsi.toFixed(2) : "Warmup"}`}
                          className={`flex h-10 items-center justify-center rounded-lg border text-base font-bold tabular-nums ${
                            !Number.isFinite(col.rsi)
                              ? "border-slate-700 bg-slate-800 text-slate-400"
                              : rsiColor === "green"
                                ? "border-emerald-400/80 bg-emerald-700/90 text-white"
                                : "border-rose-400/80 bg-rose-700/90 text-white"
                          }`}
                        >
                          {Number.isFinite(col.rsi) ? col.rsi.toFixed(1) : "—"}
                        </div>
                      ) : (
                        <div className="h-10 rounded-lg border border-dashed border-slate-800/60 bg-slate-950/20" />
                      )}

                      {/* ROW 4 CELL: Williams %R (Number & Color Only) */}
                      {showRsiWr ? (
                        <div
                          title={`${col.tf} Williams %R(14): ${Number.isFinite(col.williamsR) ? col.williamsR.toFixed(2) : "Warmup"}`}
                          className={`flex h-10 items-center justify-center rounded-lg border text-base font-bold tabular-nums ${
                            !Number.isFinite(col.williamsR)
                              ? "border-slate-700 bg-slate-800 text-slate-400"
                              : wrColor === "green"
                                ? "border-emerald-400/80 bg-emerald-700/90 text-white"
                                : "border-rose-400/80 bg-rose-700/90 text-white"
                          }`}
                        >
                          {Number.isFinite(col.williamsR) ? col.williamsR.toFixed(1) : "—"}
                        </div>
                      ) : (
                        <div className="h-10 rounded-lg border border-dashed border-slate-800/60 bg-slate-950/20" />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
