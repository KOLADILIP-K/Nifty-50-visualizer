import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Pause,
  Play,
  Share2,
  SkipBack,
  SkipForward,
  Upload,
} from "lucide-react";
import { DataInspector } from "./components/DataInspector";
import { DowStructureStrip } from "./components/DowStructureStrip";
import { FourRowMtfGrid, type MtfColumnData } from "./components/FourRowMtfGrid";
import { GoogleSheetsModal } from "./components/GoogleSheetsModal";
import { IndicatorAnalytics } from "./components/IndicatorAnalytics";
import { ManualSignalPanel } from "./components/ManualSignalPanel";
import { StreakTimeline } from "./components/StreakTimeline";
import { generateSampleNifty5Y, parseNiftyCsvOrJson } from "./engine/dataLoader";
import {
  downloadNiftyExcel,
  downloadSignalLogsCsv,
  downloadSignalLogsExcel,
} from "./engine/excelExport";
import { buildGoogleSheetsPayload, pushToGoogleSheetsWebhook } from "./engine/googleSheetsSync";
import { getBarColor } from "./engine/grouping";
import { buildTimeframeSeries, getSnapshotAtBaseIndex } from "./engine/resample";
import { evaluateSignalCondition, scanHistoricalSignals } from "./engine/signals";
import { playSignalSound } from "./engine/soundAlert";
import {
  TIMEFRAME_KEYS,
  type CandleBar,
  type OverboughtColorMode,
  type SignalLogEntry,
  type SignalRuleConfig,
  type TimeframeKey,
  type TimeframeSeries,
} from "./engine/types";

export function App() {
  const [baseBars, setBaseBars] = useState<CandleBar[]>(() => generateSampleNifty5Y());
  const [datasetLabel, setDatasetLabel] = useState<string>(
    "NIFTY 50 Real 5Y (^NSEI · 2021-12-06 to 2026-12-04)"
  );
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [rsiPeriod, setRsiPeriod] = useState<number>(14);
  const [wrPeriod, setWrPeriod] = useState<number>(14);
  const [closedOnly, setClosedOnly] = useState<boolean>(false);
  const [overboughtMode, setOverboughtMode] = useState<OverboughtColorMode>("momentum");
  const [showAllRow34, setShowAllRow34] = useState<boolean>(true);
  const [analyticsTf, setAnalyticsTf] = useState<TimeframeKey>("5m");

  const [currentIdx, setCurrentIdx] = useState<number>(() => Math.max(0, baseBars.length - 1));
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [signalConfig, setSignalConfig] = useState<SignalRuleConfig>({
    mode: "live",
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
  });

  const [signalLogs, setSignalLogs] = useState<SignalLogEntry[]>([]);
  const [manualDateTimeText, setManualDateTimeText] = useState<string>("");
  const [gsModalOpen, setGsModalOpen] = useState<boolean>(false);
  const [gsWebhookUrl, setGsWebhookUrl] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem("nifty_gs_webhook") ?? "" : ""
  );
  const [gsShareUrl, setGsShareUrl] = useState<string>(() =>
    typeof window !== "undefined"
      ? localStorage.getItem("nifty_gs_share") ??
        "https://docs.google.com/spreadsheets/d/1USQfyW7X8D_OXDoBZLBltFcKUMEkEvyCu3DFt4590sY/edit"
      : "https://docs.google.com/spreadsheets/d/1USQfyW7X8D_OXDoBZLBltFcKUMEkEvyCu3DFt4590sY/edit"
  );
  const [gsAutoSync, setGsAutoSync] = useState<boolean>(() =>
    typeof window !== "undefined" ? localStorage.getItem("nifty_gs_auto") === "true" : false
  );
  const [gsSyncStatus, setGsSyncStatus] = useState<{
    syncing: boolean;
    lastSyncedAt: string | null;
    error: string | null;
  }>({ syncing: false, lastSyncedAt: null, error: null });
  const [exportState, setExportState] = useState<{ busy: boolean; pct: number; stage: string }>({
    busy: false,
    pct: 0,
    stage: "",
  });

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);
  const lastTriggerSignatureRef = useRef<string>("");

  // Build all 6 timeframe series whenever baseBars or indicator periods change
  const seriesMap = useMemo<Record<TimeframeKey, TimeframeSeries>>(() => {
    return {
      "5m": buildTimeframeSeries(baseBars, "5m", rsiPeriod, wrPeriod),
      "15m": buildTimeframeSeries(baseBars, "15m", rsiPeriod, wrPeriod),
      "30m": buildTimeframeSeries(baseBars, "30m", rsiPeriod, wrPeriod),
      "1hr": buildTimeframeSeries(baseBars, "1hr", rsiPeriod, wrPeriod),
      "4hr": buildTimeframeSeries(baseBars, "4hr", rsiPeriod, wrPeriod),
      "1d": buildTimeframeSeries(baseBars, "1d", rsiPeriod, wrPeriod),
    };
  }, [baseBars, rsiPeriod, wrPeriod]);

  // Clamp currentIdx safely if dataset changes
  const safeIdx = Math.min(Math.max(0, currentIdx), Math.max(0, baseBars.length - 1));

  // Replay timer
  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setCurrentIdx((prev) => {
        if (prev >= baseBars.length - 1) {
          setIsPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 350);
    return () => window.clearInterval(timer);
  }, [isPlaying, baseBars.length]);

  // Compute exact 5-column snapshot at safeIdx (no lookahead)
  const columns = useMemo<MtfColumnData[]>(() => {
    return TIMEFRAME_KEYS.map((tf) => {
      const snap = getSnapshotAtBaseIndex(
        baseBars,
        seriesMap[tf],
        safeIdx,
        closedOnly,
        rsiPeriod,
        wrPeriod
      );
      return {
        tf,
        bar: snap.bar,
        trailing5: snap.trailing5,
        rsi: snap.rsi,
        williamsR: snap.williamsR,
        color: getBarColor(snap.bar),
      };
    });
  }, [baseBars, seriesMap, safeIdx, closedOnly, rsiPeriod, wrPeriod]);

  const activeColForSignal =
    columns.find((c) => c.tf === signalConfig.timeframe) ?? columns[0];

  const evalRsi =
    signalConfig.mode === "manual" ? signalConfig.manualRsi : activeColForSignal.rsi;
  const evalWr =
    signalConfig.mode === "manual" ? signalConfig.manualWr : activeColForSignal.williamsR;

  const sameColor5m15m = columns[0]?.color === columns[1]?.color;

  const signalEval = useMemo(
    () => evaluateSignalCondition(evalRsi, evalWr, signalConfig, sameColor5m15m),
    [evalRsi, evalWr, signalConfig, sameColor5m15m]
  );

  const historicalStats = useMemo(
    () => scanHistoricalSignals(seriesMap[signalConfig.timeframe], signalConfig),
    [seriesMap, signalConfig]
  );

  // Trigger audio chime + log entry when signal fires (and input/bar changes)
  useEffect(() => {
    if (!signalEval.triggered) {
      lastTriggerSignatureRef.current = "";
      return;
    }

    const sigKey =
      signalConfig.mode === "manual"
        ? `manual:${signalConfig.manualRsi}:${signalConfig.manualWr}:${signalEval.summary}`
        : `live:${safeIdx}:${signalEval.summary}`;

    if (lastTriggerSignatureRef.current === sigKey) return;
    lastTriggerSignatureRef.current = sigKey;

    if (signalConfig.soundEnabled) {
      playSignalSound(signalEval.direction, signalConfig.volume, signalConfig.cooldownMs);
    }

    const tsLabel =
      signalConfig.mode === "manual"
        ? `${baseBars[safeIdx]?.label ?? "Manual"} (Override)`
        : baseBars[safeIdx]?.label ?? "Live";

    setSignalLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestampLabel: tsLabel,
        source: signalConfig.mode === "manual" ? "Manual Input" : "Live/Replay",
        timeframe: signalConfig.timeframe,
        rsi: evalRsi,
        williamsR: evalWr,
        direction: signalEval.direction,
        summary: signalEval.summary,
      },
      ...prev.slice(0, 199),
    ]);
  }, [
    signalEval.triggered,
    signalEval.direction,
    signalEval.summary,
    signalConfig.mode,
    signalConfig.manualRsi,
    signalConfig.manualWr,
    signalConfig.soundEnabled,
    signalConfig.volume,
    signalConfig.cooldownMs,
    signalConfig.timeframe,
    safeIdx,
    baseBars,
    evalRsi,
    evalWr,
  ]);

  const handleFileUpload = async (file: File) => {
    try {
      setUploadError(null);
      const text = await file.text();
      const parsed = parseNiftyCsvOrJson(text);
      if (parsed.length === 0) {
        setUploadError("No valid OHLC rows found in uploaded file.");
        return;
      }
      setBaseBars(parsed);
      setDatasetLabel(`${file.name} (${parsed.length.toLocaleString()} 5m bars)`);
      setCurrentIdx(parsed.length - 1);
      setIsPlaying(false);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Failed to parse CSV/JSON file.");
    }
  };

  const handleResetSample = () => {
    const sample = generateSampleNifty5Y();
    const firstDate = sample[0]?.dateStr ?? "2021-12-06";
    const lastDate = sample[sample.length - 1]?.dateStr ?? "2026-12-04";
    setBaseBars(sample);
    setDatasetLabel(`NIFTY 50 Real 5Y (^NSEI · ${sample.length.toLocaleString()} 5m bars · ${firstDate} to ${lastDate})`);
    setCurrentIdx(sample.length - 1);
    setUploadError(null);
    setIsPlaying(false);
  };

  const handleJumpToTime = (timeMs: number) => {
    // Binary search nearest base index <= timeMs
    let lo = 0;
    let hi = baseBars.length - 1;
    let ans = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (baseBars[mid].time <= timeMs) {
        ans = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    setCurrentIdx(ans);
  };

  const handleJumpDateTime = (dateStr: string, timeStr: string) => {
    if (!dateStr) return;
    const cleanTime = /^\d{2}:\d{2}$/.test(timeStr) ? timeStr : "09:15";
    const dayIdx = baseBars.findIndex((b) => b.dateStr >= dateStr);
    const resolvedDate = dayIdx >= 0 ? baseBars[dayIdx].dateStr : baseBars[baseBars.length - 1]?.dateStr;
    if (!resolvedDate) return;
    const targetMs = Date.parse(`${resolvedDate}T${cleanTime}:00+05:30`);
    if (Number.isFinite(targetMs)) {
      handleJumpToTime(targetMs);
    }
  };

  const handleManualDateTimeApply = () => {
    const raw = manualDateTimeText.trim();
    if (!raw) return;
    // Accept YYYY-MM-DD HH:mm or DD-MM-YYYY HH:mm (with optional seconds)
    const ymd = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})(?:[ T](\d{2}):(\d{2}))?/);
    if (ymd) {
      const [, y, m, d, hh = "09", mm = "15"] = ymd;
      handleJumpDateTime(`${y}-${m}-${d}`, `${hh}:${mm}`);
      return;
    }
    const dmy = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:[ T](\d{2}):(\d{2}))?/);
    if (dmy) {
      const [, d, m, y, hh = "09", mm = "15"] = dmy;
      handleJumpDateTime(`${y}-${m}-${d}`, `${hh}:${mm}`);
    }
  };

  const buildHistoricalLogEntries = (): SignalLogEntry[] => {
    const res = scanHistoricalSignals(seriesMap[signalConfig.timeframe], signalConfig, 5000);
    return res.samples.map((s) => ({
      id: `hist-${signalConfig.timeframe}-${s.index}`,
      timestampLabel: s.label,
      source: "Live/Replay",
      timeframe: signalConfig.timeframe,
      rsi: s.rsi,
      williamsR: s.wr,
      direction: s.direction,
      summary: `5Y Rule Match (RSI ${s.rsi.toFixed(1)}, W%R ${s.wr.toFixed(1)})`,
    }));
  };

  const handleLoadHistoricalLogs = () => {
    const entries = buildHistoricalLogEntries();
    setSignalLogs((prev) => {
      const existingIds = new Set(prev.map((p) => p.id));
      const merged = [...prev, ...entries.filter((e) => !existingIds.has(e.id))];
      return merged.slice(0, 500);
    });
  };

  const handleDownloadLogsExcel = async () => {
    const histEntries = buildHistoricalLogEntries();
    const primaryLogs = signalLogs.length > 0 ? signalLogs : histEntries;
    await downloadSignalLogsExcel(primaryLogs, overboughtMode, histEntries);
  };

  const handleDownloadLogsCsv = () => {
    const histEntries = buildHistoricalLogEntries();
    const primaryLogs = signalLogs.length > 0 ? signalLogs : histEntries;
    downloadSignalLogsCsv(primaryLogs);
  };

  const handleExcelDownload = async (scope: "summary_window" | "full_5y") => {
    if (exportState.busy) return;
    try {
      setExportState({ busy: true, pct: 5, stage: "Preparing Excel workbook..." });
      const windowSize = 375; // ~5 trading days around current scrubber for fast export
      const winEnd = safeIdx;
      const winStart = Math.max(0, winEnd - windowSize + 1);

      await downloadNiftyExcel({
        baseBars,
        seriesMap,
        snapshots: columns,
        overboughtMode,
        showAllRow34,
        signalConfig,
        signalLogs,
        scope,
        windowStartIdx: winStart,
        windowEndIdx: winEnd,
        onProgress: (pct, stage) => setExportState({ busy: true, pct, stage }),
      });
    } finally {
      setExportState({ busy: false, pct: 0, stage: "" });
    }
  };

  const currentBar = baseBars[safeIdx];
  const currentTimeStr = currentBar ? currentBar.label.slice(11, 16) : "09:15";
  const analyticsCol = columns.find((c) => c.tf === analyticsTf) ?? columns[0];

  useEffect(() => {
    if (typeof window !== "undefined") {
      localStorage.setItem("nifty_gs_webhook", gsWebhookUrl);
      localStorage.setItem("nifty_gs_share", gsShareUrl);
      localStorage.setItem("nifty_gs_auto", String(gsAutoSync));
    }
  }, [gsWebhookUrl, gsShareUrl, gsAutoSync]);

  const handleSyncGoogleSheet = async () => {
    if (!gsWebhookUrl.trim()) return;
    try {
      setGsSyncStatus((s) => ({ ...s, syncing: true, error: null }));
      const payload = buildGoogleSheetsPayload({
        timestampLabel: currentBar?.label ?? "",
        showAllRow34,
        overboughtMode,
        signalBanner: signalEval.triggered
          ? `${signalEval.direction}: ${signalEval.summary}`
          : "No active signal",
        columns,
        seriesMap,
        signalLogs,
      });
      const res = await pushToGoogleSheetsWebhook(gsWebhookUrl, payload);
      if (res.sheetUrl) setGsShareUrl(res.sheetUrl);
      setGsSyncStatus({
        syncing: false,
        lastSyncedAt: new Date().toLocaleTimeString(),
        error: null,
      });
    } catch (err) {
      setGsSyncStatus((s) => ({
        ...s,
        syncing: false,
        error: err instanceof Error ? err.message : "Failed to sync to Google Sheets.",
      }));
    }
  };

  useEffect(() => {
    if (!gsAutoSync || !gsWebhookUrl.trim()) return;
    const timer = window.setTimeout(() => {
      void handleSyncGoogleSheet();
    }, 650);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gsAutoSync, gsWebhookUrl, safeIdx, signalEval.triggered, signalLogs.length, overboughtMode, showAllRow34]);

  useEffect(() => {
    if (currentBar) {
      setManualDateTimeText(currentBar.label);
    }
  }, [currentBar?.label]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {/* TOP HEADER & DATA / EXPORT CONTROLS */}
        <header className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white sm:text-xl">
                NIFTY 5-Year Multi-Timeframe Color-Coded Dashboard
              </h1>
              <p className="text-xs text-slate-400">
                Dataset: <span className="font-medium text-sky-300">{datasetLabel}</span> ({baseBars.length.toLocaleString()} 5m bars) · NSE IST (09:15–15:30)
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt,.json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileUpload(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 transition hover:border-sky-500 hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5 text-sky-400" />
                Upload CSV / JSON
              </button>

              <button
                type="button"
                onClick={handleResetSample}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-slate-700"
              >
                Load Real 5Y NIFTY
              </button>

              <button
                type="button"
                disabled={exportState.busy}
                onClick={() => void handleExcelDownload("summary_window")}
                className="flex items-center gap-1.5 rounded-xl border border-emerald-500/70 bg-emerald-700 px-3 py-2 text-xs font-bold text-white shadow transition hover:bg-emerald-600 disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Download Excel (.xlsx)
              </button>

              <button
                type="button"
                disabled={exportState.busy}
                onClick={() => void handleExcelDownload("full_5y")}
                title="Exports all 5-year 5m rows and all 5 timeframes to Excel"
                className="flex items-center gap-1.5 rounded-xl border border-emerald-600/60 bg-emerald-950 px-3 py-2 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-900 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Full 5Y Excel
              </button>

              <button
                type="button"
                onClick={() => setGsModalOpen(true)}
                className="flex items-center gap-1.5 rounded-xl border border-sky-500/60 bg-sky-950/80 px-3 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-900"
              >
                <Share2 className="h-3.5 w-3.5 text-sky-400" />
                Google Sheets Auto-Sync
                {gsAutoSync && gsWebhookUrl.trim() && (
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-400" />
                )}
              </button>
            </div>
          </div>

          {uploadError && (
            <div className="mt-2 rounded-lg border border-rose-500/60 bg-rose-950/70 px-3 py-1.5 text-xs text-rose-200">
              {uploadError}
            </div>
          )}

          {exportState.busy && (
            <div className="mt-2 rounded-lg border border-emerald-500/50 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
              <div className="mb-1 flex justify-between">
                <span>{exportState.stage}</span>
                <span>{exportState.pct}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{ width: `${exportState.pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Scrubber & Settings Row */}
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-3 py-2.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setCurrentIdx(0)}
                title="Jump to start"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <SkipBack className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentIdx((p) => Math.max(0, p - 1))}
                title="Previous 5m bar"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-sky-500"
              >
                {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                onClick={() => setCurrentIdx((p) => Math.min(baseBars.length - 1, p + 1))}
                title="Next 5m bar"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentIdx(baseBars.length - 1)}
                title="Jump to latest"
                className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800"
              >
                <SkipForward className="h-4 w-4" />
              </button>
            </div>

            <input
              type="range"
              min={0}
              max={Math.max(0, baseBars.length - 1)}
              value={safeIdx}
              onChange={(e) => setCurrentIdx(Number(e.target.value))}
              className="min-w-[180px] flex-1 accent-sky-400"
            />

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1">
                <button
                  type="button"
                  onClick={() => dateInputRef.current?.showPicker?.()}
                  title="Open calendar"
                  className="text-sky-400 hover:text-sky-300"
                >
                  <Calendar className="h-4 w-4" />
                </button>
                <input
                  ref={dateInputRef}
                  type="date"
                  value={currentBar?.dateStr ?? ""}
                  min={baseBars[0]?.dateStr}
                  max={baseBars[baseBars.length - 1]?.dateStr}
                  onChange={(e) => handleJumpDateTime(e.target.value, currentTimeStr)}
                  title="Select trading date"
                  className="bg-transparent text-xs text-slate-100 outline-none [color-scheme:dark]"
                />
              </div>
              <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1">
                <button
                  type="button"
                  onClick={() => timeInputRef.current?.showPicker?.()}
                  title="Open time picker"
                  className="text-sky-400 hover:text-sky-300"
                >
                  <Clock className="h-4 w-4" />
                </button>
                <input
                  ref={timeInputRef}
                  type="time"
                  step={300}
                  min="09:15"
                  max="15:25"
                  value={currentTimeStr}
                  onChange={(e) => handleJumpDateTime(currentBar?.dateStr ?? "", e.target.value)}
                  title="Select 5m IST time (09:15–15:25)"
                  className="bg-transparent font-mono text-xs text-slate-100 outline-none [color-scheme:dark]"
                />
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleManualDateTimeApply();
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="text"
                  value={manualDateTimeText}
                  onChange={(e) => setManualDateTimeText(e.target.value)}
                  placeholder="YYYY-MM-DD HH:mm"
                  title="Type Date & Time manually (YYYY-MM-DD HH:mm or DD-MM-YYYY HH:mm)"
                  className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-sky-300"
                />
                <button
                  type="submit"
                  className="rounded-lg border border-sky-500/60 bg-sky-950/70 px-2.5 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-900"
                >
                  Go
                </button>
              </form>
              <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 font-mono font-semibold text-sky-300">
                {currentBar ? `${currentBar.label} IST` : "—"}
              </span>
            </div>
          </div>

          {/* Period & Color Options */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5">
                RSI Period:
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={rsiPeriod}
                  onChange={(e) => setRsiPeriod(Math.max(2, Math.min(50, Number(e.target.value) || 14)))}
                  className="w-14 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex items-center gap-1.5">
                W%R Period:
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={wrPeriod}
                  onChange={(e) => setWrPeriod(Math.max(2, Math.min(50, Number(e.target.value) || 14)))}
                  className="w-14 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono text-slate-100"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setClosedOnly((v) => !v)}
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-medium text-slate-300 hover:border-slate-500"
              >
                {closedOnly ? "Higher TF: Closed Bars Only" : "Higher TF: Forming Bars"}
              </button>
              <button
                type="button"
                onClick={() =>
                  setOverboughtMode((m) => (m === "momentum" ? "reversal" : "momentum"))
                }
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 font-medium text-slate-300 hover:border-slate-500"
              >
                {overboughtMode === "momentum"
                  ? "Overbought Color: Green (Momentum)"
                  : "Overbought Color: Red/Amber (Reversal)"}
              </button>
            </div>
          </div>
        </header>

        {/* CORE 4-ROW GRID */}
        <FourRowMtfGrid
          columns={columns}
          overboughtMode={overboughtMode}
          showAllRow34={showAllRow34}
          onToggleShowAllRow34={() => setShowAllRow34((v) => !v)}
        />

        {/* DOW THEORY MARKET STRUCTURE & WILLIAMS %R COINCIDENCE */}
        <DowStructureStrip
          seriesMap={seriesMap}
          currentBaseIdx={safeIdx}
          closedOnly={closedOnly}
          onJumpToTime={handleJumpToTime}
        />

        {/* MANUAL RSI & WILLIAMS %R SIGNAL + SOUND ALERT */}
        <ManualSignalPanel
          config={signalConfig}
          onChange={setSignalConfig}
          activeRsi={evalRsi}
          activeWr={evalWr}
          evalResult={signalEval}
          historicalStats={historicalStats}
          logs={signalLogs}
          onClearLogs={() => setSignalLogs([])}
          onTestSound={() =>
            playSignalSound(signalEval.direction, signalConfig.volume, 0, true)
          }
          onDownloadLogsExcel={() => void handleDownloadLogsExcel()}
          onDownloadLogsCsv={handleDownloadLogsCsv}
          onLoadHistoricalLogs={handleLoadHistoricalLogs}
        />

        {/* 5-YEAR RSI & WILLIAMS %R COUNT + PERCENTAGE ANALYTICS */}
        <IndicatorAnalytics
          selectedTf={analyticsTf}
          onSelectTf={setAnalyticsTf}
          seriesMap={seriesMap}
          currentRsi={analyticsCol.rsi}
          currentWr={analyticsCol.williamsR}
          overboughtMode={overboughtMode}
        />

        {/* HISTORICAL CONSECUTIVE STREAK STRIP */}
        <StreakTimeline
          seriesMap={seriesMap}
          currentBaseIdx={safeIdx}
          onJumpToTime={handleJumpToTime}
        />

        {/* MANUAL DATA LOOK & INSPECTOR TABLE */}
        <DataInspector
          seriesMap={seriesMap}
          currentBaseIdx={safeIdx}
          overboughtMode={overboughtMode}
          signalConfig={signalConfig}
          onJumpToTime={handleJumpToTime}
        />
      </div>

      <GoogleSheetsModal
        open={gsModalOpen}
        onClose={() => setGsModalOpen(false)}
        webhookUrl={gsWebhookUrl}
        onChangeWebhookUrl={setGsWebhookUrl}
        shareSheetUrl={gsShareUrl}
        onChangeShareSheetUrl={setGsShareUrl}
        autoSync={gsAutoSync}
        onToggleAutoSync={setGsAutoSync}
        syncStatus={gsSyncStatus}
        onSyncNow={() => void handleSyncGoogleSheet()}
      />
    </div>
  );
}

export default App;
