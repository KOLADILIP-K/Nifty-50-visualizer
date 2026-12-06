/**
 * NIFTY 5-Year Multi-Timeframe Color-Coded Dashboard -> Google Sheets Auto-Updater
 *
 * Setup (2 minutes):
 * 1. Open https://sheets.new to create a blank Google Sheet.
 * 2. Click Extensions -> Apps Script, delete any existing code, paste this file, and Save.
 * 3. Click Deploy -> New deployment -> Type: Web app
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 4. Authorize when prompted, copy the Web App URL, and paste it into the Dashboard's
 *    "Google Sheets Auto-Sync" modal.
 */

function doGet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ensurePublicReadAccess_(ss);
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, sheetUrl: ss.getUrl(), name: ss.getName() }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    ensurePublicReadAccess_(ss);

    updateFourRowSheet_(ss, payload);
    updateStatsSheet_(ss, payload);
    updateSignalsSheet_(ss, payload);
    updateMtfTimelineSheet_(ss, payload);
    updateStructureSheet_(ss, payload);
    updatePerTfDowHistorySheets_(ss, payload);
    updatePerTfBoEventsSheets_(ss, payload);

    return ContentService
      .createTextOutput(
        JSON.stringify({
          ok: true,
          sheetUrl: ss.getUrl(),
          updatedAt: new Date().toISOString(),
        })
      )
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function ensurePublicReadAccess_(ss) {
  try {
    var file = DriveApp.getFileById(ss.getId());
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (_e) {
    // Fallback if DriveApp scope wasn't granted yet
  }
}

function getOrCreateSheet_(ss, name) {
  var ws = ss.getSheetByName(name);
  if (!ws) ws = ss.insertSheet(name);
  return ws;
}

function updateFourRowSheet_(ss, payload) {
  var ws = getOrCreateSheet_(ss, "Dashboard_4Row_View");
  ws.clear();

  var cols = payload.columns || [];
  var groups = payload.outerGroups || [];
  var showAllRow34 = payload.showAllRow34 !== false;

  for (var c = 1; c <= cols.length; c++) {
    ws.setColumnWidth(c, 140);
  }
  ws.setRowHeight(1, 44);
  ws.setRowHeight(2, 56);
  ws.setRowHeight(3, 34);
  ws.setRowHeight(4, 34);

  // Row 1: Timeframe numbers (5, 15, 30, 1hr, 1d) + Green/Red fills + Outer Boxes
  for (var i = 0; i < cols.length; i++) {
    var col = cols[i];
    var colNum = i + 1;
    var isGreen = col.color === "green";
    var bg = isGreen ? "#16A34A" : "#DC2626";

    var c1 = ws.getRange(1, colNum);
    c1.setValue(col.displayNum);
    c1.setBackground(bg);
    c1.setFontColor("#FFFFFF");
    c1.setFontWeight("bold");
    c1.setFontSize(15);
    c1.setHorizontalAlignment("center");
    c1.setVerticalAlignment("middle");

    // Outer box thick borders for consecutive matching boxes
    var grp = null;
    for (var g = 0; g < groups.length; g++) {
      if (i >= groups[g].startIdx && i <= groups[g].endIdx) {
        grp = groups[g];
        break;
      }
    }
    if (grp) {
      var borderColor = grp.color === "green" ? "#14532D" : "#7F1D1D";
      var style = grp.length >= 2 ? SpreadsheetApp.BorderStyle.SOLID_THICK : SpreadsheetApp.BorderStyle.SOLID;
      c1.setBorder(
        true,
        i === grp.startIdx,
        true,
        i === grp.endIdx,
        false,
        false,
        borderColor,
        style
      );
    }

    // Row 2: 5-Candle visual strip formula (SPARKLINE) or clean bar color summary
    var c2 = ws.getRange(2, colNum);
    var candleColors = col.fiveCandleDirs || [];
    var barText = candleColors.map(function (d) { return d === "green" ? "▲" : "▼"; }).join("  ");
    c2.setValue(barText || "-");
    c2.setBackground("#0F172A");
    c2.setFontColor(isGreen ? "#4ADE80" : "#F87171");
    c2.setFontWeight("bold");
    c2.setFontSize(13);
    c2.setHorizontalAlignment("center");
    c2.setVerticalAlignment("middle");
    c2.setBorder(true, true, true, true, false, false, "#334155", SpreadsheetApp.BorderStyle.SOLID);

    // Row 3 & Row 4: RSI & Williams %R across all timeframes by default (Number & Color only)
    var includeRsiWr = showAllRow34 || col.tf === "5m" || col.tf === "15m";
    if (includeRsiWr) {
      if (col.rsi !== null && col.rsi !== undefined) {
        var c3 = ws.getRange(3, colNum);
        c3.setValue(Number(col.rsi.toFixed(1)));
        c3.setNumberFormat("0.0");
        c3.setBackground(col.rsiColor === "green" ? "#16A34A" : "#DC2626");
        c3.setFontColor("#FFFFFF");
        c3.setFontWeight("bold");
        c3.setFontSize(12);
        c3.setHorizontalAlignment("center");
        c3.setVerticalAlignment("middle");
        c3.setBorder(true, true, true, true, false, false, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);
      }

      if (col.williamsR !== null && col.williamsR !== undefined) {
        var c4 = ws.getRange(4, colNum);
        c4.setValue(Number(col.williamsR.toFixed(1)));
        c4.setNumberFormat("0.0");
        c4.setBackground(col.wrColor === "green" ? "#16A34A" : "#DC2626");
        c4.setFontColor("#FFFFFF");
        c4.setFontWeight("bold");
        c4.setFontSize(12);
        c4.setHorizontalAlignment("center");
        c4.setVerticalAlignment("middle");
        c4.setBorder(true, true, true, true, false, false, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);
      }
    }
  }

  // Metadata footer cleanly placed below the 4-row grid
  var meta = ws.getRange(6, 1, 1, Math.max(1, cols.length));
  meta.merge();
  meta.setValue(
    "Updated: " + (payload.timestampLabel || "") + " IST  |  Signal: " + (payload.signalBanner || "None")
  );
  meta.setFontColor("#475569");
  meta.setFontSize(9);
}

function updateStatsSheet_(ss, payload) {
  var ws = getOrCreateSheet_(ss, "RSI_WR_5Y_Stats");
  ws.clear();

  var headers = ["Indicator", "Timeframe", "Zone", "Condition", "Count", "Percentage", "Valid Bars", "Color"];
  var rows = payload.statsRows || [];
  var allRows = [headers].concat(rows);

  var range = ws.getRange(1, 1, allRows.length, headers.length);
  range.setValues(allRows);
  range.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);

  var hdr = ws.getRange(1, 1, 1, headers.length);
  hdr.setBackground("#0F172A");
  hdr.setFontColor("#FFFFFF");
  hdr.setFontWeight("bold");
  hdr.setHorizontalAlignment("center");
  ws.setFrozenRows(1);

  if (rows.length > 0) {
    ws.getRange(2, 5, rows.length, 1).setNumberFormat("#,##0");
    ws.getRange(2, 6, rows.length, 1).setNumberFormat("0.00%");
    ws.getRange(2, 7, rows.length, 1).setNumberFormat("#,##0");

    for (var i = 0; i < rows.length; i++) {
      var colorCell = ws.getRange(i + 2, 8);
      var colText = String(rows[i][7] || "");
      var isG = colText === "GREEN";
      colorCell.setBackground(isG ? "#DCFCE7" : colText === "RED/AMBER" ? "#FEF3C7" : "#FEE2E2");
      colorCell.setFontColor(isG ? "#14532D" : colText === "RED/AMBER" ? "#78350F" : "#7F1D1D");
      colorCell.setFontWeight("bold");
      colorCell.setHorizontalAlignment("center");
    }
  }
  ws.autoResizeColumns(1, headers.length);
}

function updateSignalsSheet_(ss, payload) {
  var ws = getOrCreateSheet_(ss, "Signals_Log");
  ws.clear();

  var headers = ["Timestamp (IST)", "Source", "Timeframe", "RSI", "Williams %R", "Direction", "Rule Summary"];
  var rows = payload.signalRows || [];
  var allRows = [headers].concat(rows);

  var range = ws.getRange(1, 1, allRows.length, headers.length);
  range.setValues(allRows);
  range.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);

  var hdr = ws.getRange(1, 1, 1, headers.length);
  hdr.setBackground("#0F172A");
  hdr.setFontColor("#FFFFFF");
  hdr.setFontWeight("bold");
  hdr.setHorizontalAlignment("center");
  ws.setFrozenRows(1);

  if (rows.length > 0) {
    ws.getRange(2, 4, rows.length, 2).setNumberFormat("0.0");
    for (var i = 0; i < rows.length; i++) {
      var dirCell = ws.getRange(i + 2, 6);
      var isBull = String(rows[i][5] || "") === "BULLISH";
      dirCell.setBackground(isBull ? "#DCFCE7" : "#FEE2E2");
      dirCell.setFontColor(isBull ? "#14532D" : "#7F1D1D");
      dirCell.setFontWeight("bold");
      dirCell.setHorizontalAlignment("center");
    }
  }
  ws.autoResizeColumns(1, headers.length);
}

function updateMtfTimelineSheet_(ss, payload) {
  var rows = payload.mtfRows || [];
  if (rows.length === 0) return;

  var ws = getOrCreateSheet_(ss, "MTF_Aligned_Timeline");
  ws.clear();

  var headers = [
    "Timestamp (IST)",
    "5m Close", "15m Close", "30m Close", "1hr Close", "4hr Close", "1d Close",
    "5m RSI", "15m RSI", "30m RSI", "1hr RSI", "4hr RSI", "1d RSI",
    "5m W%R", "15m W%R", "30m W%R", "1hr W%R", "4hr W%R", "1d W%R"
  ];
  var allRows = [headers].concat(rows);
  var range = ws.getRange(1, 1, allRows.length, headers.length);
  range.setValues(allRows);
  range.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);

  var hdr = ws.getRange(1, 1, 1, headers.length);
  hdr.setBackground("#0F172A");
  hdr.setFontColor("#FFFFFF");
  hdr.setFontWeight("bold");
  hdr.setHorizontalAlignment("center");
  ws.setFrozenRows(1);

  ws.getRange(2, 2, rows.length, 6).setNumberFormat("#,##0.00");
  ws.getRange(2, 8, rows.length, 12).setNumberFormat("0.0").setHorizontalAlignment("center");

  var rsiRange = ws.getRange(2, 8, rows.length, 6);
  var wrRange = ws.getRange(2, 14, rows.length, 6);
  ws.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberGreaterThanOrEqualTo(50)
      .setBackground("#DCFCE7")
      .setFontColor("#14532D")
      .setBold(true)
      .setRanges([rsiRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberLessThan(50)
      .setBackground("#FEE2E2")
      .setFontColor("#7F1D1D")
      .setBold(true)
      .setRanges([rsiRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberGreaterThanOrEqualTo(-50)
      .setBackground("#DCFCE7")
      .setFontColor("#14532D")
      .setBold(true)
      .setRanges([wrRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenNumberLessThan(-50)
      .setBackground("#FEE2E2")
      .setFontColor("#7F1D1D")
      .setBold(true)
      .setRanges([wrRange])
      .build(),
  ]);
  ws.autoResizeColumns(1, headers.length);
}

function updateStructureSheet_(ss, payload) {
  var rows = payload.structureRows || [];
  if (rows.length === 0) return;

  var ws = getOrCreateSheet_(ss, "Dow_WR_Structure");
  ws.clear();

  var headers = [
    "Timeframe", "Dow_Trend", "WR_Swings", "Coinciding", "How_Far_If_Not_Coinciding",
    "WR_Gap_Pts", "Dist_HH_Pts", "Dist_HL_Pts",
    "5Y_Eval_Bars", "5Y_Coinc_Bars", "5Y_Coinc_Pct",
    "5Y_Not_Coinc_Bars", "5Y_Not_Coinc_Pct", "5Y_Avg_WR_Gap", "5Y_Max_WR_Gap",
    "Price_BO_Level", "Price_BD_Level", "Dist_To_BO_Pts", "Dist_To_BD_Pts",
    "WR_Local_Max", "WR_Local_Min", "Breakout_Status", "Extrema_Bar_Gap",
    "5Y_Price_BO", "5Y_Price_BD", "5Y_WR_BO", "5Y_WR_BD", "5Y_Confluent_BO_BD",
    "5Y_Price_Max_Cnt", "5Y_Price_Min_Cnt", "5Y_WR_Max_Cnt", "5Y_WR_Min_Cnt"
  ];
  var allRows = [headers].concat(rows);
  var range = ws.getRange(1, 1, allRows.length, headers.length);
  range.setValues(allRows);
  range.setBorder(true, true, true, true, true, true, "#CBD5E1", SpreadsheetApp.BorderStyle.SOLID);

  var hdr = ws.getRange(1, 1, 1, headers.length);
  hdr.setBackground("#0F172A");
  hdr.setFontColor("#FFFFFF");
  hdr.setFontWeight("bold");
  hdr.setHorizontalAlignment("center");
  ws.setFrozenRows(1);

  ws.getRange(2, 6, rows.length, 1).setNumberFormat("0.0");
  ws.getRange(2, 7, rows.length, 2).setNumberFormat("+#,##0.00;-#,##0.00;0.00");
  ws.getRange(2, 9, rows.length, 2).setNumberFormat("#,##0");
  ws.getRange(2, 11, rows.length, 1).setNumberFormat("0.00%");
  ws.getRange(2, 12, rows.length, 1).setNumberFormat("#,##0");
  ws.getRange(2, 13, rows.length, 1).setNumberFormat("0.00%");
  ws.getRange(2, 14, rows.length, 2).setNumberFormat("0.0");
  ws.getRange(2, 16, rows.length, 2).setNumberFormat("#,##0.00");
  ws.getRange(2, 18, rows.length, 2).setNumberFormat("+#,##0.00;-#,##0.00;0.00");
  ws.getRange(2, 20, rows.length, 2).setNumberFormat("0.0");
  ws.getRange(2, 23, rows.length, 10).setNumberFormat("#,##0");

  var statusRange = ws.getRange(2, 22, rows.length, 1);
  ws.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains("CONFLUENT")
      .setBackground("#DCFCE7")
      .setFontColor("#14532D")
      .setBold(true)
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextContains("BREAKDOWN")
      .setBackground("#FEE2E2")
      .setFontColor("#7F1D1D")
      .setBold(true)
      .setRanges([statusRange])
      .build(),
  ]);
  ws.autoResizeColumns(1, headers.length);
}

function updatePerTfDowHistorySheets_(ss, payload) {
  var byTf = payload.dow5yByTf || {};
  var headers = [
    "Date_Time", "Close", "Williams_R", "Dow_Trend",
    "WR_Swings", "Coinciding", "Status", "WR_Gap_Pts",
    "How_Far_If_Not_Coinciding", "Dist_HH_Pts", "Dist_HL_Pts",
    "Price_Local_Max_BO", "Price_Local_Min_BD", "WR_Local_Max_BO", "WR_Local_Min_BD",
    "Dist_To_BO_Pts", "Dist_To_BD_Pts", "Breakout_Confluence", "Extrema_Bar_Gap",
    "Price_BO_State", "WR_BO_State", "Day_BO_Events", "Day_BD_Events"
  ];
  var tfs = ["5m", "15m", "30m", "1hr", "4hr", "1d"];
  for (var t = 0; t < tfs.length; t++) {
    var tf = tfs[t];
    var rows = byTf[tf] || [];
    if (rows.length === 0) continue;

    var ws = getOrCreateSheet_(ss, tf + "_5Y_History");
    ws.clear();

    var allRows = [headers].concat(rows);
    ws.getRange(1, 1, allRows.length, headers.length).setValues(allRows);

    var hdr = ws.getRange(1, 1, 1, headers.length);
    hdr.setBackground("#0F172A");
    hdr.setFontColor("#FFFFFF");
    hdr.setFontWeight("bold");
    hdr.setHorizontalAlignment("center");
    ws.setFrozenRows(1);

    ws.getRange(2, 2, rows.length, 1).setNumberFormat("#,##0.00");
    ws.getRange(2, 3, rows.length, 1).setNumberFormat("0.0");
    ws.getRange(2, 8, rows.length, 1).setNumberFormat("0.0");
    ws.getRange(2, 10, rows.length, 2).setNumberFormat("+#,##0.00;-#,##0.00;0.00");
    ws.getRange(2, 12, rows.length, 2).setNumberFormat("#,##0.00");
    ws.getRange(2, 14, rows.length, 2).setNumberFormat("0.0");
    ws.getRange(2, 16, rows.length, 2).setNumberFormat("+#,##0.00;-#,##0.00;0.00");
    ws.getRange(2, 19, rows.length, 1).setNumberFormat("#,##0");
    ws.getRange(2, 22, rows.length, 2).setNumberFormat("#,##0");
    ws.autoResizeColumns(1, headers.length);
  }
}

function updatePerTfBoEventsSheets_(ss, payload) {
  var byTf = payload.boEventsByTf || {};
  var headers = [
    "Date_Time", "Close", "Williams_R", "Coinciding", "Status",
    "WR_Gap_Pts", "How_Far_If_Not_Coinciding", "Price_Local_Max_BO", "Price_Local_Min_BD",
    "WR_Local_Max_BO", "WR_Local_Min_BD", "Dist_To_BO_Pts", "Dist_To_BD_Pts",
    "Price_BO_State", "WR_BO_State", "Breakout_Confluence", "Extrema_Bar_Gap"
  ];
  var tfs = ["5m", "15m", "30m", "1hr", "4hr", "1d"];
  for (var t = 0; t < tfs.length; t++) {
    var tf = tfs[t];
    var rows = byTf[tf] || [];
    if (rows.length === 0) continue;

    var ws = getOrCreateSheet_(ss, tf + "_BO_BD_Events");
    ws.clear();

    var allRows = [headers].concat(rows);
    ws.getRange(1, 1, allRows.length, headers.length).setValues(allRows);

    var hdr = ws.getRange(1, 1, 1, headers.length);
    hdr.setBackground("#0F172A");
    hdr.setFontColor("#FFFFFF");
    hdr.setFontWeight("bold");
    hdr.setHorizontalAlignment("center");
    ws.setFrozenRows(1);

    ws.getRange(2, 2, rows.length, 1).setNumberFormat("#,##0.00");
    ws.getRange(2, 3, rows.length, 1).setNumberFormat("0.0");
    ws.getRange(2, 6, rows.length, 1).setNumberFormat("0.0");
    ws.getRange(2, 8, rows.length, 2).setNumberFormat("#,##0.00");
    ws.getRange(2, 10, rows.length, 2).setNumberFormat("0.0");
    ws.getRange(2, 12, rows.length, 2).setNumberFormat("+#,##0.00;-#,##0.00;0.00");
    ws.getRange(2, 17, rows.length, 1).setNumberFormat("#,##0");
    ws.autoResizeColumns(1, headers.length);
  }
}
