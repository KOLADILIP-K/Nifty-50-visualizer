import ExcelJS from "exceljs";
import { getBarColor, groupConsecutiveBoxes, groupHistoricalStreaks } from "./grouping";
import {
  computeRsiStats,
  computeWilliamsRStats,
  getRsiBoxColor,
  getWrBoxColor,
} from "./indicators";
import { analyzeFiveCandles, renderFiveCandlesPng } from "./patterns";
import { analyzeMarketStructure, scan5YearDowWrStructure } from "./marketStructure";
import { evaluateSignalCondition } from "./signals";
import {
  TIMEFRAME_DISPLAY_NUM,
  TIMEFRAME_KEYS,
  type BoxColor,
  type CandleBar,
  type OverboughtColorMode,
  type SignalLogEntry,
  type SignalRuleConfig,
  type TimeframeKey,
  type TimeframeSeries,
} from "./types";

export interface SnapshotForExport {
  tf: TimeframeKey;
  bar: CandleBar | null;
  trailing5: CandleBar[];
  rsi: number;
  williamsR: number;
  color: BoxColor;
}

export interface BuildWorkbookParams {
  baseBars: CandleBar[];
  seriesMap: Record<TimeframeKey, TimeframeSeries>;
  snapshots: SnapshotForExport[];
  overboughtMode: OverboughtColorMode;
  showAllRow34?: boolean;
  signalConfig: SignalRuleConfig;
  signalLogs: SignalLogEntry[];
  scope: "summary_window" | "full_5y";
  windowStartIdx: number;
  windowEndIdx: number;
  fiveCandlePngs?: Partial<Record<TimeframeKey, Uint8Array>>;
  onProgress?: (pct: number, stage: string) => void;
}

const GREEN_CELL_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF16A34A" },
};
const GREEN_SOFT_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFDCFCE7" },
};
const RED_CELL_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFDC2626" },
};
const RED_SOFT_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFEE2E2" },
};
const AMBER_SOFT_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFFEF3C7" },
};
const HEADER_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF0F172A" },
};
const ZEBRA_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFF8FAFC" },
};
const DARK_IMAGE_FILL: ExcelJS.Fill = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF0F172A" },
};

const WHITE_BOLD: Partial<ExcelJS.Font> = {
  name: "Calibri",
  bold: true,
  color: { argb: "FFFFFFFF" },
  size: 11,
};
const GREEN_TEXT_BOLD: Partial<ExcelJS.Font> = {
  name: "Calibri",
  bold: true,
  color: { argb: "FF14532D" },
  size: 10.5,
};
const RED_TEXT_BOLD: Partial<ExcelJS.Font> = {
  name: "Calibri",
  bold: true,
  color: { argb: "FF7F1D1D" },
  size: 10.5,
};
const AMBER_TEXT_BOLD: Partial<ExcelJS.Font> = {
  name: "Calibri",
  bold: true,
  color: { argb: "FF78350F" },
  size: 10.5,
};
const BASE_CELL_FONT: Partial<ExcelJS.Font> = {
  name: "Calibri",
  color: { argb: "FF0F172A" },
  size: 10.5,
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FFCBD5E1" } },
  bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
  left: { style: "thin", color: { argb: "FFCBD5E1" } },
  right: { style: "thin", color: { argb: "FFCBD5E1" } },
};

function styleHeaderRow(ws: ExcelJS.Worksheet, colCount: number) {
  const headerRow = ws.getRow(1);
  headerRow.height = 32;
  for (let c = 1; c <= colCount; c++) {
    const col = ws.getColumn(c);
    const hdrText = String(headerRow.getCell(c).value ?? "");
    if (hdrText.length + 6 > (col.width ?? 12)) {
      col.width = Math.max(col.width ?? 12, Math.min(48, hdrText.length + 6));
    }
    const cell = headerRow.getCell(c);
    cell.fill = HEADER_FILL;
    cell.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "medium", color: { argb: "FF0F172A" } },
      bottom: { style: "medium", color: { argb: "FF38BDF8" } },
      left: { style: "thin", color: { argb: "FF334155" } },
      right: { style: "thin", color: { argb: "FF334155" } },
    };
  }
  const lastColLetter = ws.getColumn(colCount).letter;
  ws.autoFilter = `A1:${lastColLetter}1`;
}

function styleBaseRow(row: ExcelJS.Row, colCount: number, isEven: boolean) {
  row.height = 20;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.font = BASE_CELL_FONT;
    cell.border = THIN_BORDER;
    cell.alignment = { vertical: "middle", horizontal: c === 1 ? "left" : "right" };
    if (isEven) {
      cell.fill = ZEBRA_FILL;
    }
  }
}

function applyBoxBorder(
  cell: ExcelJS.Cell,
  groupColor: BoxColor,
  isLeftEdge: boolean,
  isRightEdge: boolean,
  isGrouped: boolean,
  isSoft = false
) {
  const outerRgb = groupColor === "green" ? "FF15803D" : "FFB91C1C";
  const thinRgb = "FF94A3B8";
  const outerStyle: ExcelJS.BorderStyle = isGrouped ? "thick" : isSoft ? "thin" : "medium";
  cell.border = {
    top: { style: outerStyle, color: { argb: outerRgb } },
    bottom: { style: outerStyle, color: { argb: outerRgb } },
    left: { style: isLeftEdge ? outerStyle : "thin", color: { argb: isLeftEdge ? outerRgb : thinRgb } },
    right: { style: isRightEdge ? outerStyle : "thin", color: { argb: isRightEdge ? outerRgb : thinRgb } },
  };
}

function populateSignalLogWorksheet(
  wsSig: ExcelJS.Worksheet,
  signalLogs: SignalLogEntry[],
  overboughtMode: OverboughtColorMode
) {
  wsSig.columns = [
    { header: "Timestamp (IST)", key: "ts", width: 22 },
    { header: "Source", key: "src", width: 16 },
    { header: "Timeframe", key: "tf", width: 13 },
    { header: "RSI", key: "rsi", width: 11 },
    { header: "Williams %R", key: "wr", width: 14 },
    { header: "Direction", key: "dir", width: 14 },
    { header: "Rule Summary", key: "sum", width: 42 },
  ];
  styleHeaderRow(wsSig, 7);

  if (signalLogs.length > 0) {
    signalLogs.forEach((entry, sIdx) => {
      const row = wsSig.addRow({
        ts: entry.timestampLabel,
        src: entry.source,
        tf: entry.timeframe,
        rsi: Number(entry.rsi.toFixed(1)),
        wr: Number(entry.williamsR.toFixed(1)),
        dir: entry.direction,
        sum: entry.summary,
      });
      styleBaseRow(row, 7, sIdx % 2 === 1);
      row.getCell("src").alignment = { vertical: "middle", horizontal: "center" };
      row.getCell("tf").alignment = { vertical: "middle", horizontal: "center" };
      row.getCell("sum").alignment = { vertical: "middle", horizontal: "left" };

      const rsiCell = row.getCell("rsi");
      rsiCell.numFmt = "0.0";
      rsiCell.alignment = { vertical: "middle", horizontal: "center" };
      const isRsiG = getRsiBoxColor(entry.rsi, overboughtMode) === "green";
      rsiCell.fill = isRsiG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      rsiCell.font = isRsiG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;

      const wrCell = row.getCell("wr");
      wrCell.numFmt = "0.0";
      wrCell.alignment = { vertical: "middle", horizontal: "center" };
      const isWrG = getWrBoxColor(entry.williamsR, overboughtMode) === "green";
      wrCell.fill = isWrG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      wrCell.font = isWrG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;

      const dirCell = row.getCell("dir");
      dirCell.alignment = { vertical: "middle", horizontal: "center" };
      const isBull = entry.direction === "BULLISH";
      dirCell.fill = isBull ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      dirCell.font = isBull ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
    });
  } else {
    const emptyRow = wsSig.addRow({
      ts: "-",
      src: "Info",
      tf: "-",
      rsi: null,
      wr: null,
      dir: "-",
      sum: "No triggered signals recorded yet.",
    });
    styleBaseRow(emptyRow, 7, false);
    emptyRow.getCell("sum").alignment = { vertical: "middle", horizontal: "left" };
  }
}

export async function buildExcelWorkbook(params: BuildWorkbookParams): Promise<ArrayBuffer> {
  const {
    baseBars,
    seriesMap,
    snapshots,
    overboughtMode,
    showAllRow34 = true,
    signalConfig,
    signalLogs,
    scope,
    windowStartIdx,
    windowEndIdx,
    fiveCandlePngs,
    onProgress,
  } = params;

  onProgress?.(5, "Creating formatted workbook & 4-row view...");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NIFTY 5Y Color-Coded Dashboard";
  workbook.created = new Date();

  // =========================================================================
  // 1. Dashboard_4Row_View — Exact 4-Row Layout
  //    Row 1: Only timeframe numbers (5, 15, 30, 1hr, 1d) in Green/Red boxes + outer border
  //    Row 2: 5-candle PNG image only (nothing else)
  //    Row 3: RSI number & color only (all 5 timeframes by default)
  //    Row 4: Williams %R number & color only (all 5 timeframes by default)
  // =========================================================================
  const ws4 = workbook.addWorksheet("Dashboard_4Row_View", {
    views: [{ showGridLines: true }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
  });

  TIMEFRAME_KEYS.forEach((_, idx) => {
    ws4.getColumn(idx + 1).width = 23;
  });

  const row1 = ws4.getRow(1);
  row1.height = 38;
  const row2 = ws4.getRow(2);
  row2.height = 64;
  const row3 = ws4.getRow(3);
  row3.height = 28;
  const row4 = ws4.getRow(4);
  row4.height = 28;

  const colors = snapshots.map((s) => s.color);
  const groups = groupConsecutiveBoxes(colors, TIMEFRAME_KEYS);

  snapshots.forEach((snap, idx) => {
    const colNum = idx + 1;
    const cell1 = row1.getCell(colNum);
    const displayNum = TIMEFRAME_DISPLAY_NUM[snap.tf];
    cell1.value = /^\d+$/.test(displayNum) ? Number(displayNum) : displayNum;
    cell1.fill = snap.color === "green" ? GREEN_CELL_FILL : RED_CELL_FILL;
    cell1.font = { name: "Calibri", bold: true, size: 16, color: { argb: "FFFFFFFF" } };
    cell1.alignment = { vertical: "middle", horizontal: "center" };

    const grp = groups.find((g) => idx >= g.startIdx && idx <= g.endIdx);
    if (grp) {
      applyBoxBorder(
        cell1,
        grp.color,
        idx === grp.startIdx,
        idx === grp.endIdx,
        grp.length >= 2
      );
    }

    // Row 2: 5-Candle Image Only (dark canvas backdrop + embedded PNG)
    const cell2 = row2.getCell(colNum);
    cell2.fill = DARK_IMAGE_FILL;
    cell2.border = THIN_BORDER;
    const pngBytes = fiveCandlePngs?.[snap.tf];
    if (pngBytes && pngBytes.length > 0) {
      const imgId = workbook.addImage({
        buffer: pngBytes as unknown as ExcelJS.Buffer,
        extension: "png",
      });
      ws4.addImage(imgId, {
        tl: { col: idx + 0.06, row: 1.06 },
        ext: { width: 152, height: 68 },
      });
    }

    // Row 3 & Row 4: 5m & 15m only by default (Number & Color only)
    const includeRsiWr = showAllRow34 || snap.tf === "5m" || snap.tf === "15m";
    if (includeRsiWr) {
      const cell3 = row3.getCell(colNum);
      if (Number.isFinite(snap.rsi)) {
        const rsiCol = getRsiBoxColor(snap.rsi, overboughtMode);
        cell3.value = Number(snap.rsi.toFixed(1));
        cell3.numFmt = "0.0";
        cell3.fill = rsiCol === "green" ? GREEN_CELL_FILL : RED_CELL_FILL;
        cell3.font = WHITE_BOLD;
        cell3.alignment = { vertical: "middle", horizontal: "center" };
        cell3.border = THIN_BORDER;
      }

      const cell4 = row4.getCell(colNum);
      if (Number.isFinite(snap.williamsR)) {
        const wrCol = getWrBoxColor(snap.williamsR, overboughtMode);
        cell4.value = Number(snap.williamsR.toFixed(1));
        cell4.numFmt = "0.0";
        cell4.fill = wrCol === "green" ? GREEN_CELL_FILL : RED_CELL_FILL;
        cell4.font = WHITE_BOLD;
        cell4.alignment = { vertical: "middle", horizontal: "center" };
        cell4.border = THIN_BORDER;
      }
    }
  });

  // =========================================================================
  // 2. RSI_WR_5Y_Stats — Full 5-Year Count & Percentage Matrix
  // =========================================================================
  onProgress?.(20, "Formatting 5-year RSI & Williams %R counts and percentages...");
  const wsStats = workbook.addWorksheet("RSI_WR_5Y_Stats", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  wsStats.columns = [
    { header: "Indicator", key: "indicator", width: 18 },
    { header: "Timeframe", key: "tf", width: 13 },
    { header: "Zone", key: "zone", width: 16 },
    { header: "Condition", key: "cond", width: 20 },
    { header: "Count", key: "count", width: 15 },
    { header: "Percentage", key: "pct", width: 14 },
    { header: "Valid Bars", key: "total", width: 15 },
    { header: "Color", key: "color", width: 15 },
  ];
  styleHeaderRow(wsStats, 8);

  let statRowIdx = 0;
  for (const tf of TIMEFRAME_KEYS) {
    const s = seriesMap[tf];
    const rsiStats = computeRsiStats(s.rsi, overboughtMode);
    for (const z of rsiStats.zones) {
      statRowIdx++;
      const isReversalOb = overboughtMode === "reversal" && z.key === "overbought";
      const isGreen = z.key === "bullish" || (z.key === "overbought" && overboughtMode === "momentum");
      const r = wsStats.addRow({
        indicator: "RSI (14)",
        tf,
        zone: z.label,
        cond: z.rangeText,
        count: z.count,
        pct: z.percentage / 100,
        total: rsiStats.totalValid,
        color: isReversalOb ? "RED/AMBER" : isGreen ? "GREEN" : "RED",
      });
      styleBaseRow(r, 8, statRowIdx % 2 === 0);
      r.getCell("tf").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("zone").alignment = { vertical: "middle", horizontal: "left" };
      r.getCell("cond").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("count").numFmt = "#,##0";
      r.getCell("pct").numFmt = "0.00%";
      r.getCell("total").numFmt = "#,##0";
      r.getCell("color").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("color").fill = isReversalOb ? AMBER_SOFT_FILL : isGreen ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      r.getCell("color").font = isReversalOb ? AMBER_TEXT_BOLD : isGreen ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
    }
    const wrStats = computeWilliamsRStats(s.williamsR, overboughtMode);
    for (const z of wrStats.zones) {
      statRowIdx++;
      const isReversalOb = overboughtMode === "reversal" && z.key === "overbought";
      const isGreen = z.key === "bullish" || (z.key === "overbought" && overboughtMode === "momentum");
      const r = wsStats.addRow({
        indicator: "Williams %R (14)",
        tf,
        zone: z.label,
        cond: z.rangeText,
        count: z.count,
        pct: z.percentage / 100,
        total: wrStats.totalValid,
        color: isReversalOb ? "RED/AMBER" : isGreen ? "GREEN" : "RED",
      });
      styleBaseRow(r, 8, statRowIdx % 2 === 0);
      r.getCell("tf").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("zone").alignment = { vertical: "middle", horizontal: "left" };
      r.getCell("cond").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("count").numFmt = "#,##0";
      r.getCell("pct").numFmt = "0.00%";
      r.getCell("total").numFmt = "#,##0";
      r.getCell("color").alignment = { vertical: "middle", horizontal: "center" };
      r.getCell("color").fill = isReversalOb ? AMBER_SOFT_FILL : isGreen ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      r.getCell("color").font = isReversalOb ? AMBER_TEXT_BOLD : isGreen ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
    }
  }

  // =========================================================================
  // 3. Signals_Log — Manual & Historical Signal Hits
  // =========================================================================
  onProgress?.(35, "Formatting signal log...");
  const wsSig = workbook.addWorksheet("Signals_Log", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  populateSignalLogWorksheet(wsSig, signalLogs, overboughtMode);

  // =========================================================================
  // 4. MTF_Aligned_Timeline — With Outer Borders on Consecutive Matching Boxes
  // =========================================================================
  onProgress?.(50, "Formatting multi-timeframe aligned timeline...");
  const wsMtf = workbook.addWorksheet("MTF_Aligned_Timeline", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  wsMtf.columns = [
    { header: "Timestamp (IST)", key: "ts", width: 20 },
    { header: "5", key: "c5", width: 12 },
    { header: "15", key: "c15", width: 12 },
    { header: "30", key: "c30", width: 12 },
    { header: "1hr", key: "c1h", width: 12 },
    { header: "4hr", key: "c4h", width: 12 },
    { header: "1d", key: "c1d", width: 12 },
    { header: "Outer_Confluence", key: "outer", width: 34 },
    { header: "5m_RSI", key: "rsi5", width: 11 },
    { header: "15m_RSI", key: "rsi15", width: 11 },
    { header: "30m_RSI", key: "rsi30", width: 11 },
    { header: "1hr_RSI", key: "rsi1h", width: 11 },
    { header: "4hr_RSI", key: "rsi4h", width: 11 },
    { header: "1d_RSI", key: "rsi1d", width: 11 },
    { header: "5m_W%R", key: "wr5", width: 11 },
    { header: "15m_W%R", key: "wr15", width: 11 },
    { header: "30m_W%R", key: "wr30", width: 11 },
    { header: "1hr_W%R", key: "wr1h", width: 11 },
    { header: "4hr_W%R", key: "wr4h", width: 11 },
    { header: "1d_W%R", key: "wr1d", width: 11 },
    { header: "Signal", key: "sig", width: 13 },
  ];
  styleHeaderRow(wsMtf, 21);

  const startIdx = scope === "full_5y" ? 0 : Math.max(0, windowStartIdx);
  const endIdx = scope === "full_5y" ? baseBars.length - 1 : Math.min(baseBars.length - 1, windowEndIdx);

  const rsiKeys = ["rsi5", "rsi15", "rsi30", "rsi1h", "rsi4h", "rsi1d"] as const;
  const wrKeys = ["wr5", "wr15", "wr30", "wr1h", "wr4h", "wr1d"] as const;

  for (let i = startIdx; i <= endIdx; i++) {
    const b = baseBars[i];
    const tfCols: BoxColor[] = [];
    const tfCloses: number[] = [];
    const tfRsis: number[] = [];
    const tfWrs: number[] = [];

    for (const tf of TIMEFRAME_KEYS) {
      const s = seriesMap[tf];
      const idx = s.baseToTfIndex[i];
      const bar = s.bars[idx];
      tfCols.push(getBarColor(bar));
      tfCloses.push(bar ? bar.close : b.close);
      tfRsis.push(s.rsi[idx]);
      tfWrs.push(s.williamsR[idx]);
    }

    const rowGroups = groupConsecutiveBoxes(tfCols, TIMEFRAME_KEYS);
    const outerStr = rowGroups
      .filter((g) => g.length >= 2)
      .map((g) => `${g.timeframes.join("-")}: ${g.length}x ${g.color.toUpperCase()}`)
      .join(" | ");

    const evalTfIdx = Math.max(0, TIMEFRAME_KEYS.indexOf(signalConfig.timeframe));
    const sigEval = evaluateSignalCondition(
      tfRsis[evalTfIdx],
      tfWrs[evalTfIdx],
      signalConfig,
      tfCols[0] === tfCols[1]
    );

    const row = wsMtf.addRow({
      ts: b.label,
      c5: tfCloses[0],
      c15: tfCloses[1],
      c30: tfCloses[2],
      c1h: tfCloses[3],
      c4h: tfCloses[4],
      c1d: tfCloses[5],
      outer: outerStr || "-",
      rsi5: Number.isFinite(tfRsis[0]) ? Number(tfRsis[0].toFixed(1)) : null,
      rsi15: Number.isFinite(tfRsis[1]) ? Number(tfRsis[1].toFixed(1)) : null,
      rsi30: Number.isFinite(tfRsis[2]) ? Number(tfRsis[2].toFixed(1)) : null,
      rsi1h: Number.isFinite(tfRsis[3]) ? Number(tfRsis[3].toFixed(1)) : null,
      rsi4h: Number.isFinite(tfRsis[4]) ? Number(tfRsis[4].toFixed(1)) : null,
      rsi1d: Number.isFinite(tfRsis[5]) ? Number(tfRsis[5].toFixed(1)) : null,
      wr5: Number.isFinite(tfWrs[0]) ? Number(tfWrs[0].toFixed(1)) : null,
      wr15: Number.isFinite(tfWrs[1]) ? Number(tfWrs[1].toFixed(1)) : null,
      wr30: Number.isFinite(tfWrs[2]) ? Number(tfWrs[2].toFixed(1)) : null,
      wr1h: Number.isFinite(tfWrs[3]) ? Number(tfWrs[3].toFixed(1)) : null,
      wr4h: Number.isFinite(tfWrs[4]) ? Number(tfWrs[4].toFixed(1)) : null,
      wr1d: Number.isFinite(tfWrs[5]) ? Number(tfWrs[5].toFixed(1)) : null,
      sig: sigEval.triggered ? sigEval.direction : "",
    });
    styleBaseRow(row, 21, (i - startIdx) % 2 === 1);
    row.getCell("outer").alignment = { vertical: "middle", horizontal: "left" };

    const colKeys = ["c5", "c15", "c30", "c1h", "c4h", "c1d"];
    colKeys.forEach((ck, kIdx) => {
      const cell = row.getCell(ck);
      const isG = tfCols[kIdx] === "green";
      cell.fill = isG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      cell.font = isG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
      cell.numFmt = "#,##0.00";
      const grp = rowGroups.find((g) => kIdx >= g.startIdx && kIdx <= g.endIdx);
      if (grp) {
        applyBoxBorder(
          cell,
          grp.color,
          kIdx === grp.startIdx,
          kIdx === grp.endIdx,
          grp.length >= 2,
          true
        );
      }
    });

    const formatIndicatorCell = (
      cell: ExcelJS.Cell,
      val: number,
      colorFn: (v: number, m: OverboughtColorMode) => BoxColor
    ) => {
      if (!Number.isFinite(val)) return;
      const isG = colorFn(val, overboughtMode) === "green";
      cell.fill = isG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      cell.font = isG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
      cell.numFmt = "0.0";
      cell.alignment = { vertical: "middle", horizontal: "center" };
    };

    rsiKeys.forEach((rk, idx) => formatIndicatorCell(row.getCell(rk), tfRsis[idx], getRsiBoxColor));
    wrKeys.forEach((wk, idx) => formatIndicatorCell(row.getCell(wk), tfWrs[idx], getWrBoxColor));

    if (sigEval.triggered) {
      const sigCell = row.getCell("sig");
      const isBull = sigEval.direction === "BULLISH";
      sigCell.fill = isBull ? GREEN_CELL_FILL : RED_CELL_FILL;
      sigCell.font = WHITE_BOLD;
      sigCell.alignment = { vertical: "middle", horizontal: "center" };
    }
  }

  // =========================================================================
  // 5. Per-Timeframe Data Sheets (5m_Data .. 1d_Data)
  // =========================================================================
  let tfStep = 0;
  for (const tf of TIMEFRAME_KEYS) {
    tfStep++;
    onProgress?.(65 + tfStep * 6, `Formatting ${tf}_Data sheet...`);
    const s = seriesMap[tf];
    const ws = workbook.addWorksheet(`${tf}_Data`, {
      views: [{ state: "frozen", ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
    });
    ws.columns = [
      { header: "Timestamp (IST)", key: "ts", width: 20 },
      { header: "Open", key: "open", width: 12 },
      { header: "High", key: "high", width: 12 },
      { header: "Low", key: "low", width: 12 },
      { header: "Close", key: "close", width: 12 },
      { header: "Volume", key: "vol", width: 14 },
      { header: "Color", key: "color", width: 11 },
      { header: "Streak_Len", key: "streak", width: 12 },
      { header: "5_Candle_Pattern", key: "pat", width: 24 },
      { header: "RSI_14", key: "rsi", width: 11 },
      { header: "Williams_R_14", key: "wr", width: 14 },
    ];
    styleHeaderRow(ws, 11);

    const streaks = groupHistoricalStreaks(s.bars);
    const barStreakLen = new Int32Array(s.bars.length);
    for (const seg of streaks) {
      for (let idx = seg.startIndex; idx <= seg.endIndex; idx++) {
        barStreakLen[idx] = seg.length;
      }
    }

    const minTime = baseBars[startIdx]?.time ?? 0;
    const maxTime = baseBars[endIdx]?.time ?? Infinity;

    let rowCount = 0;
    for (let i = 0; i < s.bars.length; i++) {
      const bar = s.bars[i];
      if (scope !== "full_5y" && (bar.time < minTime || bar.time > maxTime)) continue;

      rowCount++;
      const col = getBarColor(bar);
      const trail = s.bars.slice(Math.max(0, i - 4), i + 1);
      const pat = analyzeFiveCandles(trail);
      const r = s.rsi[i];
      const w = s.williamsR[i];

      const row = ws.addRow({
        ts: bar.label,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close,
        vol: bar.volume,
        color: col.toUpperCase(),
        streak: barStreakLen[i],
        pat: `${pat.ratioLabel} - ${pat.patternName}`,
        rsi: Number.isFinite(r) ? Number(r.toFixed(1)) : null,
        wr: Number.isFinite(w) ? Number(w.toFixed(1)) : null,
      });
      styleBaseRow(row, 11, rowCount % 2 === 0);

      for (const k of ["open", "high", "low", "close"]) {
        row.getCell(k).numFmt = "#,##0.00";
      }
      row.getCell("vol").numFmt = "#,##0";
      row.getCell("streak").numFmt = "0";
      row.getCell("streak").alignment = { vertical: "middle", horizontal: "center" };
      row.getCell("pat").alignment = { vertical: "middle", horizontal: "left" };

      const colorCell = row.getCell("color");
      colorCell.alignment = { vertical: "middle", horizontal: "center" };
      colorCell.fill = col === "green" ? GREEN_SOFT_FILL : RED_SOFT_FILL;
      colorCell.font = col === "green" ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;

      if (Number.isFinite(r)) {
        const rsiCell = row.getCell("rsi");
        const isRsiG = getRsiBoxColor(r, overboughtMode) === "green";
        rsiCell.numFmt = "0.0";
        rsiCell.alignment = { vertical: "middle", horizontal: "center" };
        rsiCell.fill = isRsiG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
        rsiCell.font = isRsiG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
      }

      if (Number.isFinite(w)) {
        const wrCell = row.getCell("wr");
        const isWrG = getWrBoxColor(w, overboughtMode) === "green";
        wrCell.numFmt = "0.0";
        wrCell.alignment = { vertical: "middle", horizontal: "center" };
        wrCell.fill = isWrG ? GREEN_SOFT_FILL : RED_SOFT_FILL;
        wrCell.font = isWrG ? GREEN_TEXT_BOLD : RED_TEXT_BOLD;
      }
    }
  }

  // =========================================================================
  // 6. Dow_WR_Structure — 5-Year & Live Dow Theory HH/HL Coincidence + Gap
  // =========================================================================
  const wsStruct = workbook.addWorksheet("Dow_WR_Structure", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  wsStruct.columns = [
    { header: "Timeframe", key: "tf", width: 11 },
    { header: "Dow_Trend", key: "dow", width: 22 },
    { header: "WR_Swings", key: "wSeq", width: 26 },
    { header: "Coinciding", key: "isCoinc", width: 12 },
    { header: "How_Far_If_Not_Coinciding", key: "howFar", width: 42 },
    { header: "WR_Gap_Pts", key: "wrGap", width: 13 },
    { header: "Dist_HH_Pts", key: "hhPts", width: 14 },
    { header: "Dist_HL_Pts", key: "hlPts", width: 14 },
    { header: "5Y_Eval_Bars", key: "bars5y", width: 13 },
    { header: "5Y_Coinc_Pct", key: "cPct5y", width: 14 },
    { header: "5Y_Not_Coinc_Pct", key: "ncPct5y", width: 16 },
    { header: "5Y_Avg_WR_Gap", key: "avgGap5y", width: 15 },
    { header: "Price_BO_Level", key: "pBO", width: 15 },
    { header: "Price_BD_Level", key: "pBD", width: 15 },
    { header: "Dist_To_BO_Pts", key: "distBO", width: 15 },
    { header: "Dist_To_BD_Pts", key: "distBD", width: 15 },
    { header: "WR_Local_Max", key: "wMax", width: 14 },
    { header: "WR_Local_Min", key: "wMin", width: 14 },
    { header: "Breakout_Status", key: "boStatus", width: 21 },
    { header: "Extrema_Bar_Gap", key: "exGap", width: 16 },
    { header: "5Y_Price_BO", key: "pBOCnt", width: 13 },
    { header: "5Y_Price_BD", key: "pBDCnt", width: 13 },
    { header: "5Y_WR_BO", key: "wBOCnt", width: 12 },
    { header: "5Y_WR_BD", key: "wBDCnt", width: 12 },
    { header: "5Y_Confluent_BO_BD", key: "confCnt", width: 19 },
  ];
  styleHeaderRow(wsStruct, 25);

  const dow5ySummaries = TIMEFRAME_KEYS.map((tf) =>
    scan5YearDowWrStructure(tf, seriesMap[tf].bars, seriesMap[tf].williamsR)
  );

  TIMEFRAME_KEYS.forEach((tf, idx) => {
    const s = seriesMap[tf];
    const upTo = s.baseToTfIndex[endIdx] ?? Math.max(0, s.bars.length - 1);
    const ms = analyzeMarketStructure(s.bars, s.williamsR, upTo);
    const fy = dow5ySummaries[idx];
    const dHH = ms.distFromHigherHigh;
    const dHL = ms.distFromHigherLow;
    const bo = ms.breakout;
    const row = wsStruct.addRow({
      tf,
      dow: ms.dowTrend,
      wSeq: ms.wrSequenceLabel,
      isCoinc: ms.isCoinciding ? "YES" : "NO",
      howFar: ms.gapIfNotCoinciding.howFarText,
      wrGap: ms.gapIfNotCoinciding.wrGapPts,
      hhPts: dHH ? Number(dHH.pointsDiff.toFixed(2)) : null,
      hlPts: dHL ? Number(dHL.pointsDiff.toFixed(2)) : null,
      bars5y: fy.evaluatedBars,
      cPct5y: fy.coincidingPct / 100,
      ncPct5y: fy.notCoincidingPct / 100,
      avgGap5y: Number(fy.avgWrGapWhenNotCoinciding.toFixed(1)),
      pBO: bo.priceBreakoutLevel,
      pBD: bo.priceBreakdownLevel,
      distBO: bo.distToPriceBreakoutPts,
      distBD: bo.distToPriceBreakdownPts,
      wMax: bo.wrBreakoutLevel,
      wMin: bo.wrBreakdownLevel,
      boStatus: bo.confluence,
      exGap: bo.extremaBarGap,
      pBOCnt: fy.priceBreakoutCount,
      pBDCnt: fy.priceBreakdownCount,
      wBOCnt: fy.wrBreakoutCount,
      wBDCnt: fy.wrBreakdownCount,
      confCnt: fy.confluentBreakoutCount + fy.confluentBreakdownCount,
    });
    styleBaseRow(row, 25, idx % 2 === 1);
    row.getCell("tf").alignment = { vertical: "middle", horizontal: "center" };
    row.getCell("isCoinc").alignment = { vertical: "middle", horizontal: "center" };
    row.getCell("howFar").alignment = { vertical: "middle", horizontal: "left" };
    row.getCell("wrGap").numFmt = "0.0";
    row.getCell("hhPts").numFmt = "+#,##0.00;-#,##0.00;0.00";
    row.getCell("hlPts").numFmt = "+#,##0.00;-#,##0.00;0.00";
    row.getCell("bars5y").numFmt = "#,##0";
    row.getCell("cPct5y").numFmt = "0.00%";
    row.getCell("ncPct5y").numFmt = "0.00%";
    row.getCell("avgGap5y").numFmt = "0.0";
    row.getCell("pBO").numFmt = "#,##0.00";
    row.getCell("pBD").numFmt = "#,##0.00";
    row.getCell("distBO").numFmt = "+#,##0.00;-#,##0.00;0.00";
    row.getCell("distBD").numFmt = "+#,##0.00;-#,##0.00;0.00";
    row.getCell("wMax").numFmt = "0.0";
    row.getCell("wMin").numFmt = "0.0";
    row.getCell("exGap").numFmt = "#,##0";
    row.getCell("pBOCnt").numFmt = "#,##0";
    row.getCell("pBDCnt").numFmt = "#,##0";
    row.getCell("wBOCnt").numFmt = "#,##0";
    row.getCell("wBDCnt").numFmt = "#,##0";
    row.getCell("confCnt").numFmt = "#,##0";
    const cCell = row.getCell("isCoinc");
    cCell.fill = ms.isCoinciding ? GREEN_SOFT_FILL : AMBER_SOFT_FILL;
    cCell.font = ms.isCoinciding ? GREEN_TEXT_BOLD : AMBER_TEXT_BOLD;
    const boCell = row.getCell("boStatus");
    boCell.alignment = { vertical: "middle", horizontal: "center" };
    if (bo.confluence === "BULLISH_CONFLUENT" || bo.confluence === "PRICE_ONLY_BO") {
      boCell.fill = GREEN_SOFT_FILL;
      boCell.font = GREEN_TEXT_BOLD;
    } else if (bo.confluence === "BEARISH_CONFLUENT" || bo.confluence === "PRICE_ONLY_BD") {
      boCell.fill = RED_SOFT_FILL;
      boCell.font = RED_TEXT_BOLD;
    }
  });

  // =========================================================================
  // 7. Per-Timeframe 5Y History & Exact BO/BD Event Sheets (Never Mixed)
  // =========================================================================
  for (const fy of dow5ySummaries) {
    const wsDowHist = workbook.addWorksheet(`${fy.tf}_5Y_History`, {
      views: [{ state: "frozen", ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
    });
    wsDowHist.columns = [
      { header: "Date_Time", key: "dt", width: 19 },
      { header: "Close", key: "close", width: 13 },
      { header: "Williams_R", key: "wr", width: 12 },
      { header: "Dow_Trend", key: "dow", width: 22 },
      { header: "WR_Swings", key: "wrSeq", width: 16 },
      { header: "Coinciding", key: "coinc", width: 12 },
      { header: "Status", key: "status", width: 21 },
      { header: "WR_Gap_Pts", key: "wrGap", width: 12 },
      { header: "How_Far_If_Not_Coinciding", key: "howFar", width: 44 },
      { header: "Dist_HH_Pts", key: "distHH", width: 13 },
      { header: "Dist_HL_Pts", key: "distHL", width: 13 },
      { header: "Price_Local_Max_BO", key: "pBO", width: 17 },
      { header: "Price_Local_Min_BD", key: "pBD", width: 17 },
      { header: "WR_Local_Max_BO", key: "wBO", width: 15 },
      { header: "WR_Local_Min_BD", key: "wBD", width: 15 },
      { header: "Dist_To_BO_Pts", key: "distBO", width: 14 },
      { header: "Dist_To_BD_Pts", key: "distBD", width: 14 },
      { header: "Breakout_Confluence", key: "boConf", width: 20 },
      { header: "Extrema_Bar_Gap", key: "exGap", width: 15 },
      { header: "Price_BO_State", key: "pState", width: 17 },
      { header: "WR_BO_State", key: "wState", width: 15 },
      { header: "Day_BO_Events", key: "dayBO", width: 13 },
      { header: "Day_BD_Events", key: "dayBD", width: 13 },
    ];
    styleHeaderRow(wsDowHist, 23);

    fy.dailyRows.forEach((r, dhIdx) => {
      const row = wsDowHist.addRow({
        dt: r.label,
        close: r.close,
        wr: r.wr,
        dow: r.dowTrend,
        wrSeq: r.wrStructure,
        coinc: r.isCoinciding ? "YES" : "NO",
        status: r.coincidence,
        wrGap: r.wrGapPts,
        howFar: r.howFarText,
        distHH: r.distHHPts,
        distHL: r.distHLPts,
        pBO: r.priceBreakoutLevel,
        pBD: r.priceBreakdownLevel,
        wBO: r.wrBreakoutLevel,
        wBD: r.wrBreakdownLevel,
        distBO: r.distToBreakoutPts,
        distBD: r.distToBreakdownPts,
        boConf: r.breakoutConfluence,
        exGap: r.extremaBarGap,
        pState: r.priceBreakoutState,
        wState: r.wrBreakoutState,
        dayBO: r.sessionBreakouts,
        dayBD: r.sessionBreakdowns,
      });
      styleBaseRow(row, 23, dhIdx % 2 === 1);
      row.getCell("close").numFmt = "#,##0.00";
      row.getCell("wr").numFmt = "0.0";
      row.getCell("wrGap").numFmt = "0.0";
      row.getCell("distHH").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("distHL").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("pBO").numFmt = "#,##0.00";
      row.getCell("pBD").numFmt = "#,##0.00";
      row.getCell("wBO").numFmt = "0.0";
      row.getCell("wBD").numFmt = "0.0";
      row.getCell("distBO").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("distBD").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("exGap").numFmt = "#,##0";
      row.getCell("dayBO").numFmt = "#,##0";
      row.getCell("dayBD").numFmt = "#,##0";
      row.getCell("howFar").alignment = { vertical: "middle", horizontal: "left" };
      const cc = row.getCell("coinc");
      cc.alignment = { vertical: "middle", horizontal: "center" };
      cc.fill = r.isCoinciding ? GREEN_SOFT_FILL : AMBER_SOFT_FILL;
      cc.font = r.isCoinciding ? GREEN_TEXT_BOLD : AMBER_TEXT_BOLD;
      const bc = row.getCell("boConf");
      bc.alignment = { vertical: "middle", horizontal: "center" };
      if (r.breakoutConfluence === "BULLISH_CONFLUENT" || r.breakoutConfluence === "PRICE_ONLY_BO") {
        bc.fill = GREEN_SOFT_FILL;
        bc.font = GREEN_TEXT_BOLD;
      } else if (r.breakoutConfluence === "BEARISH_CONFLUENT" || r.breakoutConfluence === "PRICE_ONLY_BD") {
        bc.fill = RED_SOFT_FILL;
        bc.font = RED_TEXT_BOLD;
      }
    });

    const wsEvents = workbook.addWorksheet(`${fy.tf}_BO_BD_Events`, {
      views: [{ state: "frozen", ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
    });
    wsEvents.columns = [
      { header: "Date_Time", key: "dt", width: 19 },
      { header: "Close", key: "close", width: 13 },
      { header: "Williams_R", key: "wr", width: 12 },
      { header: "Coinciding", key: "coinc", width: 12 },
      { header: "Status", key: "status", width: 21 },
      { header: "WR_Gap_Pts", key: "wrGap", width: 12 },
      { header: "How_Far_If_Not_Coinciding", key: "howFar", width: 42 },
      { header: "Price_Local_Max_BO", key: "pBO", width: 17 },
      { header: "Price_Local_Min_BD", key: "pBD", width: 17 },
      { header: "WR_Local_Max_BO", key: "wBO", width: 15 },
      { header: "WR_Local_Min_BD", key: "wBD", width: 15 },
      { header: "Dist_To_BO_Pts", key: "distBO", width: 14 },
      { header: "Dist_To_BD_Pts", key: "distBD", width: 14 },
      { header: "Price_State", key: "pState", width: 17 },
      { header: "WR_State", key: "wState", width: 15 },
      { header: "Breakout_Confluence", key: "conf", width: 20 },
      { header: "Extrema_Bar_Gap", key: "gap", width: 15 },
    ];
    styleHeaderRow(wsEvents, 17);

    fy.boEvents.forEach((ev, evIdx) => {
      const row = wsEvents.addRow({
        dt: ev.label,
        close: ev.close,
        wr: ev.wr,
        coinc: ev.isCoinciding ? "YES" : "NO",
        status: ev.coincidence,
        wrGap: ev.wrGapPts,
        howFar: ev.howFarText,
        pBO: ev.priceBreakoutLevel,
        pBD: ev.priceBreakdownLevel,
        wBO: ev.wrBreakoutLevel,
        wBD: ev.wrBreakdownLevel,
        distBO: ev.distToBreakoutPts,
        distBD: ev.distToBreakdownPts,
        pState: ev.priceState,
        wState: ev.wrState,
        conf: ev.confluence,
        gap: ev.extremaBarGap,
      });
      styleBaseRow(row, 17, evIdx % 2 === 1);
      row.getCell("close").numFmt = "#,##0.00";
      row.getCell("wr").numFmt = "0.0";
      row.getCell("wrGap").numFmt = "0.0";
      row.getCell("pBO").numFmt = "#,##0.00";
      row.getCell("pBD").numFmt = "#,##0.00";
      row.getCell("wBO").numFmt = "0.0";
      row.getCell("wBD").numFmt = "0.0";
      row.getCell("distBO").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("distBD").numFmt = "+#,##0.00;-#,##0.00;0.00";
      row.getCell("gap").numFmt = "#,##0";
      row.getCell("howFar").alignment = { vertical: "middle", horizontal: "left" };
    });
  }

  onProgress?.(96, "Compressing .xlsx workbook...");
  return workbook.xlsx.writeBuffer();
}

export async function downloadNiftyExcel(params: BuildWorkbookParams): Promise<void> {
  const pngs: Partial<Record<TimeframeKey, Uint8Array>> = {};
  for (const snap of params.snapshots) {
    pngs[snap.tf] = await renderFiveCandlesPng(snap.trailing5);
  }
  const buffer = await buildExcelWorkbook({
    ...params,
    fiveCandlePngs: pngs,
  });

  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download =
    params.scope === "full_5y"
      ? "NIFTY_5Y_ColorCoding_Full_Report.xlsx"
      : "NIFTY_5Y_ColorCoding_Report.xlsx";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export async function buildSignalLogsWorkbook(
  signalLogs: SignalLogEntry[],
  overboughtMode: OverboughtColorMode,
  historicalMatches: SignalLogEntry[] = []
): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "NIFTY 5Y Color-Coded Dashboard";
  workbook.created = new Date();

  const wsLogs = workbook.addWorksheet("RSI_WR_Signal_Logs", {
    views: [{ state: "frozen", ySplit: 1 }],
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
  });
  populateSignalLogWorksheet(wsLogs, signalLogs, overboughtMode);

  if (historicalMatches.length > 0) {
    const wsHist = workbook.addWorksheet("5Y_Rule_Matches", {
      views: [{ state: "frozen", ySplit: 1 }],
      pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1 },
    });
    populateSignalLogWorksheet(wsHist, historicalMatches, overboughtMode);
  }

  return workbook.xlsx.writeBuffer();
}

export async function downloadSignalLogsExcel(
  signalLogs: SignalLogEntry[],
  overboughtMode: OverboughtColorMode,
  historicalMatches: SignalLogEntry[] = []
): Promise<void> {
  const buffer = await buildSignalLogsWorkbook(signalLogs, overboughtMode, historicalMatches);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "NIFTY_RSI_WR_Signal_Logs.xlsx";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadSignalLogsCsv(signalLogs: SignalLogEntry[]): void {
  const header = ["Timestamp (IST)", "Source", "Timeframe", "RSI", "Williams %R", "Direction", "Rule Summary"];
  const escapeCsv = (val: string) => `"${val.replace(/"/g, '""')}"`;
  const rows = signalLogs.map((l) => [
    escapeCsv(l.timestampLabel),
    escapeCsv(l.source),
    escapeCsv(l.timeframe),
    l.rsi.toFixed(2),
    l.williamsR.toFixed(2),
    escapeCsv(l.direction),
    escapeCsv(l.summary),
  ]);
  const csvContent = [header.join(","), ...rows.map((r) => r.join(","))].join("\r\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "NIFTY_RSI_WR_Signal_Logs.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
