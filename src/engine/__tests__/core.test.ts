import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { generateSampleNifty5Y, parseNiftyCsvOrJson } from "../dataLoader";
import { buildExcelWorkbook, buildSignalLogsWorkbook } from "../excelExport";
import { buildGoogleSheetsPayload } from "../googleSheetsSync";
import { getBarColor, groupConsecutiveBoxes } from "../grouping";
import {
  computeRsi,
  computeRsiStats,
  computeWilliamsR,
  computeWilliamsRStats,
} from "../indicators";
import { analyzeFiveCandles } from "../patterns";
import {
  analyzeMarketStructure,
  detectWrLocalExtrema,
  evaluateBreakoutLevels,
  scan5YearDowWrStructure,
} from "../marketStructure";
import { buildTimeframeSeries, getSnapshotAtBaseIndex } from "../resample";
import { evaluateSignalCondition } from "../signals";
import { TIMEFRAME_KEYS, type BoxColor, type CandleBar, type SignalRuleConfig } from "../types";

function makeBar(timeOffsetMin: number, open: number, high: number, low: number, close: number): CandleBar {
  const base = Date.parse("2025-01-06T09:15:00+05:30") + timeOffsetMin * 60_000;
  return {
    time: base,
    label: `2025-01-06 +${timeOffsetMin}m`,
    dateStr: "2025-01-06",
    open,
    high,
    low,
    close,
    volume: 1000,
  };
}

describe("NIFTY Resampling & No-Lookahead", () => {
  it("resamples 5m bars into 15m, 30m, 1hr, and 1d accurately", () => {
    const bars5m = [
      makeBar(0, 24000, 24020, 23990, 24010),
      makeBar(5, 24010, 24035, 24005, 24030),
      makeBar(10, 24030, 24040, 24015, 24025),
      makeBar(15, 24025, 24050, 24020, 24045),
    ];

    const s15 = buildTimeframeSeries(bars5m, "15m");
    expect(s15.bars.length).toBe(2);
    expect(s15.bars[0].open).toBe(24000);
    expect(s15.bars[0].high).toBe(24040);
    expect(s15.bars[0].low).toBe(23990);
    expect(s15.bars[0].close).toBe(24025);
    expect(s15.bars[0].volume).toBe(3000);

    // Forming bar at index 1 (only first two 5m bars) must not leak bar 2's high/close
    const snapAt1 = getSnapshotAtBaseIndex(bars5m, s15, 1, false);
    expect(snapAt1.bar?.high).toBe(24035);
    expect(snapAt1.bar?.close).toBe(24030);

    const s1d = buildTimeframeSeries(bars5m, "1d");
    expect(s1d.bars.length).toBe(1);
    expect(s1d.bars[0].high).toBe(24050);
    expect(s1d.bars[0].close).toBe(24045);
  });

  it("parses CSV timestamps and OHLCV correctly", () => {
    const csv = [
      "datetime,open,high,low,close,volume",
      "2025-01-06 09:15:00,24000,24020,23990,24015,12000",
      "2025-01-06 09:20:00,24015,24030,24010,24005,9500",
    ].join("\n");
    const parsed = parseNiftyCsvOrJson(csv);
    expect(parsed.length).toBe(2);
    expect(parsed[0].label).toBe("2025-01-06 09:15");
    expect(getBarColor(parsed[0])).toBe("green");
    expect(getBarColor(parsed[1])).toBe("red");
  });
});

describe("Consecutive Same-Color Outer Grouping", () => {
  it("groups all 64 (2^6) combinations into contiguous segments summing to 6", () => {
    for (let mask = 0; mask < 64; mask++) {
      const cols: BoxColor[] = TIMEFRAME_KEYS.map((_, bit) => ((mask >> bit) & 1 ? "green" : "red"));
      const groups = groupConsecutiveBoxes(cols, TIMEFRAME_KEYS);
      const totalLen = groups.reduce((acc, g) => acc + g.length, 0);
      expect(totalLen).toBe(6);
      for (let i = 1; i < groups.length; i++) {
        expect(groups[i].color).not.toBe(groups[i - 1].color);
      }
    }
  });
});

describe("5-Candle Pattern Detection", () => {
  it("detects Bullish Engulfing and Three White Soldiers", () => {
    const engulfing = [
      makeBar(0, 100, 102, 99, 101),
      makeBar(5, 101, 102, 99, 100),
      makeBar(10, 100, 101, 98, 99),
      makeBar(15, 105, 106, 99, 100),
      makeBar(20, 99, 108, 98, 107),
    ];
    expect(analyzeFiveCandles(engulfing).patternName).toBe("Bullish Engulfing");

    const soldiers = [
      makeBar(0, 105, 106, 100, 101),
      makeBar(5, 101, 102, 99, 100),
      makeBar(10, 100, 105, 99.5, 104.5),
      makeBar(15, 104.5, 110, 104, 109.5),
      makeBar(20, 109.5, 116, 109, 115.5),
    ];
    expect(analyzeFiveCandles(soldiers).patternName).toBe("Three White Soldiers");
  });
});

describe("RSI (14) & Williams %R (14) Formulas and Stats", () => {
  it("computes bounded RSI and Williams %R with zone counts summing to 100%", () => {
    const sample = generateSampleNifty5Y(20); // 1,500 5m bars
    const rsi = computeRsi(sample, 14);
    const wr = computeWilliamsR(sample, 14);

    for (let i = 14; i < sample.length; i++) {
      expect(rsi[i]).toBeGreaterThanOrEqual(0);
      expect(rsi[i]).toBeLessThanOrEqual(100);
      expect(wr[i]).toBeGreaterThanOrEqual(-100);
      expect(wr[i]).toBeLessThanOrEqual(0);
    }

    const rStats = computeRsiStats(rsi, "momentum");
    const wStats = computeWilliamsRStats(wr, "momentum");
    expect(rStats.zones.reduce((s, z) => s + z.count, 0)).toBe(rStats.totalValid);
    expect(wStats.zones.reduce((s, z) => s + z.count, 0)).toBe(wStats.totalValid);
    expect(rStats.bullishPct + rStats.bearishPct).toBeCloseTo(100, 5);
    expect(wStats.bullishPct + wStats.bearishPct).toBeCloseTo(100, 5);
  });
});

describe("Manual Signal Rule Evaluation & Excel Workbook", () => {
  const baseCfg: SignalRuleConfig = {
    mode: "manual",
    timeframe: "5m",
    combinator: "AND",
    rsiRule: { enabled: true, op: ">=", value: 60, maxValue: 80 },
    wrRule: { enabled: true, op: ">=", value: -30, maxValue: -10 },
    manualRsi: 64,
    manualWr: -25,
    requireSameColor5m15m: false,
    soundEnabled: true,
    volume: 0.7,
    cooldownMs: 900,
  };

  it("evaluates manual RSI & W%R conditions accurately", () => {
    const hit = evaluateSignalCondition(64, -25, baseCfg, true);
    expect(hit.triggered).toBe(true);
    expect(hit.direction).toBe("BULLISH");

    const miss = evaluateSignalCondition(55, -25, baseCfg, true);
    expect(miss.triggered).toBe(false);
  });

  it("builds a valid .xlsx workbook with 4-row sheet and all-timeframe RSI & W%R cells", async () => {
    const sample = generateSampleNifty5Y(20); // 1500 bars -> enough daily bars for RSI(14) & W%R(14)
    const seriesMap = {
      "5m": buildTimeframeSeries(sample, "5m"),
      "15m": buildTimeframeSeries(sample, "15m"),
      "30m": buildTimeframeSeries(sample, "30m"),
      "1hr": buildTimeframeSeries(sample, "1hr"),
      "4hr": buildTimeframeSeries(sample, "4hr"),
      "1d": buildTimeframeSeries(sample, "1d"),
    };
    const lastIdx = sample.length - 1;
    const snapshots = TIMEFRAME_KEYS.map((tf) => {
      const snap = getSnapshotAtBaseIndex(sample, seriesMap[tf], lastIdx, false);
      return {
        tf,
        bar: snap.bar,
        trailing5: snap.trailing5,
        rsi: snap.rsi,
        williamsR: snap.williamsR,
        color: getBarColor(snap.bar),
      };
    });

    // Tiny 1x1 PNG bytes for test embedding
    const dummyPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196,
      137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 96, 0, 0, 0, 2, 0, 1, 226, 33, 188, 51, 0, 0, 0, 0, 73, 69, 78, 68,
      174, 66, 96, 130,
    ]);

    const buf = await buildExcelWorkbook({
      baseBars: sample,
      seriesMap,
      snapshots,
      overboughtMode: "momentum",
      showAllRow34: true,
      signalConfig: baseCfg,
      signalLogs: [],
      scope: "summary_window",
      windowStartIdx: sample.length - 50,
      windowEndIdx: lastIdx,
      fiveCandlePngs: {
        "5m": dummyPng,
        "15m": dummyPng,
        "30m": dummyPng,
        "1hr": dummyPng,
        "4hr": dummyPng,
        "1d": dummyPng,
      },
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const ws4 = wb.getWorksheet("Dashboard_4Row_View");
    expect(ws4).toBeDefined();
    // Row 1: Only numbers/labels 5, 15, 30, 1hr, 4hr, 1d
    expect(ws4!.getRow(1).getCell(1).value).toBe(5);
    expect(ws4!.getRow(1).getCell(2).value).toBe(15);
    expect(ws4!.getRow(1).getCell(3).value).toBe(30);
    expect(ws4!.getRow(1).getCell(4).value).toBe("1hr");
    expect(ws4!.getRow(1).getCell(5).value).toBe("4hr");
    expect(ws4!.getRow(1).getCell(6).value).toBe("1d");
    // Row 2: Image only (cell text empty)
    expect(ws4!.getRow(2).getCell(1).value).toBeNull();
    expect(ws4!.getImages().length).toBe(6);
    // Row 3 & 4: All 6 timeframes (5m, 15m, 30m, 1hr, 4hr, 1d) have numeric RSI & W%R
    for (let colIdx = 1; colIdx <= 6; colIdx++) {
      expect(typeof ws4!.getRow(3).getCell(colIdx).value).toBe("number");
      expect(typeof ws4!.getRow(4).getCell(colIdx).value).toBe("number");
    }

    expect(wb.getWorksheet("RSI_WR_5Y_Stats")).toBeDefined();
    expect(wb.getWorksheet("Signals_Log")).toBeDefined();
    expect(wb.getWorksheet("MTF_Aligned_Timeline")).toBeDefined();
    expect(wb.getWorksheet("5m_Data")).toBeDefined();
    expect(wb.getWorksheet("4hr_Data")).toBeDefined();
    expect(wb.getWorksheet("1d_Data")).toBeDefined();
    expect(wb.getWorksheet("Dow_WR_Structure")).toBeDefined();
    expect(wb.getWorksheet("Dow_WR_Structure")!.columnCount).toBe(25);
    expect(wb.getWorksheet("Dow_WR_5Y_History")).toBeUndefined();
    expect(wb.getWorksheet("5Y_BO_BD_Events")).toBeUndefined();
    for (const tf of TIMEFRAME_KEYS) {
      expect(wb.getWorksheet(`${tf}_5Y_History`)).toBeDefined();
      expect(wb.getWorksheet(`${tf}_5Y_History`)!.columnCount).toBe(23);
      expect(wb.getWorksheet(`${tf}_BO_BD_Events`)).toBeDefined();
      expect(wb.getWorksheet(`${tf}_BO_BD_Events`)!.columnCount).toBe(17);
    }

    // Verify formatting (fills, number formats, borders, autoFilters)
    const wsStats = wb.getWorksheet("RSI_WR_5Y_Stats")!;
    expect(wsStats.autoFilter).toBe("A1:H1");
    expect(wsStats.getRow(2).getCell(6).numFmt).toBe("0.00%");
    expect(wsStats.getRow(2).getCell(5).numFmt).toBe("#,##0");

    const wsMtf = wb.getWorksheet("MTF_Aligned_Timeline")!;
    expect(wsMtf.autoFilter).toBe("A1:U1");
    expect(wsMtf.getRow(2).getCell(2).numFmt).toBe("#,##0.00");
    // All 6 RSI cols (9..14) and all 6 W%R cols (15..20) populated
    for (let c = 9; c <= 20; c++) {
      expect(typeof wsMtf.getRow(wsMtf.rowCount).getCell(c).value).toBe("number");
    }

    const ws5m = wb.getWorksheet("5m_Data")!;
    expect(ws5m.autoFilter).toBe("A1:K1");
    expect(ws5m.getRow(2).getCell(2).numFmt).toBe("#,##0.00");
    expect(ws5m.getRow(20).getCell(10).fill).toBeDefined();
  });

  it("builds a formatted RSI & W%R Signal Logs Excel workbook", async () => {
    const logs = [
      {
        id: "1",
        timestampLabel: "2026-12-04 11:25",
        source: "Manual Input" as const,
        timeframe: "5m" as const,
        rsi: 64.2,
        williamsR: -25.1,
        direction: "BULLISH" as const,
        summary: "RSI 64.2 >= 60 AND W%R -25.1 >= -30",
      },
    ];
    const buf = await buildSignalLogsWorkbook(logs, "momentum", logs);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);

    const wsLogs = wb.getWorksheet("RSI_WR_Signal_Logs")!;
    expect(wsLogs).toBeDefined();
    expect(wsLogs.autoFilter).toBe("A1:G1");
    expect(wsLogs.getRow(2).getCell(4).value).toBe(64.2);
    expect(wsLogs.getRow(2).getCell(4).numFmt).toBe("0.0");
    expect(wsLogs.getRow(2).getCell(5).value).toBe(-25.1);
    expect(wb.getWorksheet("5Y_Rule_Matches")).toBeDefined();
  });

  it("loads the full 5-year real NIFTY 50 dataset with exact daily OHLC bounds", () => {
    const full = generateSampleNifty5Y();
    expect(full[0].dateStr).toBe("2021-12-06");
    expect(full[full.length - 1].dateStr).toBe("2026-12-04");
    expect(full[full.length - 1].close).toBeCloseTo(25698.9, 1);
    const s1d = buildTimeframeSeries(full, "1d");
    expect(s1d.bars.length).toBe(1235);
    expect(s1d.bars[0].close).toBeCloseTo(16912.25, 1);
    expect(s1d.bars[s1d.bars.length - 1].close).toBeCloseTo(25698.9, 1);
  });

  it("builds a complete Google Sheets auto-sync payload", () => {
    const sample = generateSampleNifty5Y(10);
    const seriesMap = {
      "5m": buildTimeframeSeries(sample, "5m"),
      "15m": buildTimeframeSeries(sample, "15m"),
      "30m": buildTimeframeSeries(sample, "30m"),
      "1hr": buildTimeframeSeries(sample, "1hr"),
      "4hr": buildTimeframeSeries(sample, "4hr"),
      "1d": buildTimeframeSeries(sample, "1d"),
    };
    const lastIdx = sample.length - 1;
    const cols = TIMEFRAME_KEYS.map((tf) => {
      const snap = getSnapshotAtBaseIndex(sample, seriesMap[tf], lastIdx, false);
      return {
        tf,
        bar: snap.bar,
        trailing5: snap.trailing5,
        rsi: snap.rsi,
        williamsR: snap.williamsR,
        color: getBarColor(snap.bar),
      };
    });
    const payload = buildGoogleSheetsPayload({
      timestampLabel: sample[lastIdx].label,
      overboughtMode: "momentum",
      signalBanner: "BULLISH",
      columns: cols,
      seriesMap,
      signalLogs: [],
    });
    expect(payload.showAllRow34).toBe(true);
    expect(payload.columns).toHaveLength(6);
    expect(payload.statsRows.length).toBe(6 * 8);
    expect(payload.mtfRows.length).toBe(10);
    expect(payload.mtfRows[0]).toHaveLength(19);
    expect(payload.structureRows).toHaveLength(6);
    expect(payload.outerGroups.reduce((s, g) => s + g.length, 0)).toBe(6);

    const ms4h = analyzeMarketStructure(
      seriesMap["4hr"].bars,
      seriesMap["4hr"].williamsR,
      seriesMap["4hr"].bars.length - 1
    );
    expect(ms4h.currentPrice).toBeGreaterThan(0);
    expect(ms4h.distFromHigherHigh).not.toBeNull();
    expect(ms4h.gapIfNotCoinciding.wrGapPts).toBeGreaterThanOrEqual(0);

    const fy5m = scan5YearDowWrStructure("5m", sample, seriesMap["5m"].williamsR);
    expect(fy5m.evaluatedBars).toBeGreaterThan(0);
    expect(fy5m.coincidingCount + fy5m.notCoincidingCount).toBe(fy5m.evaluatedBars);
    expect(payload.structureRows[0]).toHaveLength(32);
    for (const tf of TIMEFRAME_KEYS) {
      expect(Array.isArray(payload.dow5yByTf[tf])).toBe(true);
      expect(Array.isArray(payload.boEventsByTf[tf])).toBe(true);
    }
    expect(payload.dow5yByTf["5m"].length).toBeGreaterThan(0);
    expect(payload.dow5yByTf["5m"][0]).toHaveLength(23);
    expect(payload.dow5yByTf["15m"].length).toBeGreaterThan(0);
    expect(payload.boEventsByTf["5m"].length).toBeGreaterThan(0);
    expect(payload.boEventsByTf["5m"][0]).toHaveLength(17);
  });

  it("detects independent W%R local maxima/minima and breakout/breakdown levels across all 6 timeframes with zero lookahead", () => {
    // Construct synthetic bars with clear swing High (bar 4), swing Low (bar 9), then Breakout (bar 12), then Breakdown
    const closes = [
      24000, 24020, 24050, 24090, 24150, 24110, 24070, 24030, 23980, 23920,
      23960, 24010, 24210, 24250, 24200, 24100, 23990, 23850,
    ];
    const bars: CandleBar[] = closes.map((c, idx) => {
      const high = idx === 4 ? 24180 : c + 15;
      const low = idx === 9 ? 23900 : c - 15;
      return makeBar(idx * 5, c - 5, high, low, c);
    });
    const wr = Float64Array.from([
      -70, -60, -45, -25, -8, -28, -50, -72, -88, -96,
      -76, -55, -5, -4, -18, -58, -82, -98,
    ]);

    const snapAt12 = analyzeMarketStructure(bars, wr, 12, 2, 1, 50);
    expect(snapAt12.wrExtrema.some((e) => e.kind === "WR_MAX")).toBe(true);
    expect(snapAt12.wrExtrema.some((e) => e.kind === "WR_MIN")).toBe(true);
    expect(snapAt12.breakout.priceBreakoutLevel).toBe(24180);
    expect(snapAt12.breakout.priceBreakdownLevel).toBe(23900);
    expect(snapAt12.breakout.wrBreakoutLevel).toBe(-8);
    expect(snapAt12.breakout.wrBreakdownLevel).toBe(-96);
    expect(snapAt12.breakout.priceState).toBe("PRICE_BREAKOUT");
    expect(snapAt12.breakout.wrState).toBe("WR_BREAKOUT");
    expect(snapAt12.breakout.confluence).toBe("BULLISH_CONFLUENT");
    expect(snapAt12.breakout.isBreakoutEvent).toBe(true);

    // Zero lookahead check: mutating future bars 13..17 must not alter snapshot at index 12
    const mutatedBars = bars.map((b, i) => (i > 12 ? { ...b, high: 99999, low: 1000, close: 50000 } : b));
    const mutatedWr = Float64Array.from(wr);
    mutatedWr[14] = 0;
    mutatedWr[15] = -100;
    const snapMutated = analyzeMarketStructure(mutatedBars, mutatedWr, 12, 2, 1, 50);
    expect(snapMutated.breakout).toEqual(snapAt12.breakout);
    expect(snapMutated.wrExtrema).toEqual(snapAt12.wrExtrema);

    // Independent helpers work directly
    const wrEx = detectWrLocalExtrema(bars, wr, 12, snapAt12.pivots, 2, 1, 50);
    expect(wrEx.length).toBeGreaterThanOrEqual(2);
    const boAt17 = evaluateBreakoutLevels(
      bars,
      wr,
      analyzeMarketStructure(bars, wr, 17, 2, 1, 50).pivots,
      detectWrLocalExtrema(bars, wr, 17, [], 2, 1, 50),
      17
    );
    expect(["PRICE_BREAKDOWN", "BELOW_SUPPORT"]).toContain(boAt17.priceState);
    expect(["WR_BREAKDOWN", "BELOW_WR_MIN"]).toContain(boAt17.wrState);

    // Real NIFTY multi-timeframe scan across ALL 6 timeframes
    const sample = generateSampleNifty5Y(80);
    for (const tf of TIMEFRAME_KEYS) {
      const s = buildTimeframeSeries(sample, tf);
      const summary = scan5YearDowWrStructure(tf, s.bars, s.williamsR);
      expect(summary.evaluatedBars).toBeGreaterThan(0);
      expect(summary.priceBreakoutCount + summary.priceBreakdownCount).toBeGreaterThanOrEqual(0);
      const live = analyzeMarketStructure(s.bars, s.williamsR, s.bars.length - 1);
      expect(live.breakout).toBeDefined();
    }
  });
});
