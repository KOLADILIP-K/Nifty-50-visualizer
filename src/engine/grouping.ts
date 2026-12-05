import type { BoxColor, CandleBar, ConsecutiveGroup, TimeframeKey } from "./types";

export function getBarColor(bar: Pick<CandleBar, "open" | "close"> | null | undefined): BoxColor {
  if (!bar) return "green";
  return bar.close >= bar.open ? "green" : "red";
}

export function groupConsecutiveBoxes(
  colors: BoxColor[],
  timeframes: TimeframeKey[]
): ConsecutiveGroup[] {
  if (colors.length === 0) return [];
  const groups: ConsecutiveGroup[] = [];
  let start = 0;

  for (let i = 1; i <= colors.length; i++) {
    if (i === colors.length || colors[i] !== colors[start]) {
      groups.push({
        color: colors[start],
        startIdx: start,
        endIdx: i - 1,
        length: i - start,
        timeframes: timeframes.slice(start, i),
      });
      start = i;
    }
  }
  return groups;
}

export interface TimeStreakSegment {
  color: BoxColor;
  startIndex: number;
  endIndex: number;
  length: number;
}

export function groupHistoricalStreaks(bars: CandleBar[]): TimeStreakSegment[] {
  if (bars.length === 0) return [];
  const segments: TimeStreakSegment[] = [];
  let start = 0;
  let startColor = getBarColor(bars[0]);

  for (let i = 1; i <= bars.length; i++) {
    const col = i < bars.length ? getBarColor(bars[i]) : null;
    if (col !== startColor) {
      segments.push({
        color: startColor,
        startIndex: start,
        endIndex: i - 1,
        length: i - start,
      });
      if (i < bars.length && col) {
        start = i;
        startColor = col;
      }
    }
  }
  return segments;
}
