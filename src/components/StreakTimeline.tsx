import React, { useMemo, useState } from "react";
import { getBarColor, groupHistoricalStreaks } from "../engine/grouping";
import { TIMEFRAME_KEYS, type TimeframeKey, type TimeframeSeries } from "../engine/types";

interface StreakTimelineProps {
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  currentBaseIdx: number;
  onJumpToTime: (timeMs: number) => void;
}

export const StreakTimeline: React.FC<StreakTimelineProps> = ({
  seriesMap,
  currentBaseIdx,
  onJumpToTime,
}) => {
  const [tf, setTf] = useState<TimeframeKey>("1d");
  const series = seriesMap[tf];
  const activeTfIdx = series.baseToTfIndex[currentBaseIdx] ?? 0;

  // Show a crisp 80-bar window ending around activeTfIdx (or tail) so outer boxes are sharp & readable
  const windowData = useMemo(() => {
    const count = 72;
    const end = Math.min(series.bars.length - 1, Math.max(count - 1, activeTfIdx + 12));
    const start = Math.max(0, end - count + 1);
    const slice = series.bars.slice(start, end + 1);
    const segments = groupHistoricalStreaks(slice);
    return { start, slice, segments };
  }, [series.bars, activeTfIdx]);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Historical Consecutive Streak Strip (Click Any Box to Jump)
          </h2>
          <p className="text-xs text-slate-400">
            Consecutive same-color {tf} candles wrapped in matching outer boxes ({windowData.slice.length} bars shown)
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          {TIMEFRAME_KEYS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setTf(k)}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                tf === k ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto pb-2">
        {windowData.segments.map((seg) => {
          const isOuter = seg.length >= 2;
          const isGreen = seg.color === "green";
          return (
            <div
              key={`${seg.startIndex}-${seg.endIndex}`}
              className={`flex shrink-0 items-center gap-1 rounded-lg p-1 ${
                isOuter
                  ? isGreen
                    ? "border-2 border-emerald-400 bg-emerald-950/40"
                    : "border-2 border-rose-400 bg-rose-950/40"
                  : "border border-transparent"
              }`}
            >
              {windowData.slice.slice(seg.startIndex, seg.endIndex + 1).map((bar, offset) => {
                const absIdx = windowData.start + seg.startIndex + offset;
                const isSelected = absIdx === activeTfIdx;
                const col = getBarColor(bar);
                return (
                  <button
                    key={bar.time}
                    type="button"
                    onClick={() => onJumpToTime(bar.time)}
                    title={`${bar.label} | O:${bar.open.toFixed(1)} C:${bar.close.toFixed(1)}`}
                    className={`h-7 w-4 rounded-sm transition ${
                      col === "green" ? "bg-emerald-500 hover:bg-emerald-400" : "bg-rose-500 hover:bg-rose-400"
                    } ${isSelected ? "ring-2 ring-sky-300 ring-offset-2 ring-offset-slate-950" : ""}`}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
};
