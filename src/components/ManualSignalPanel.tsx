import React from "react";
import { Bell, Download, FileSpreadsheet, History, PlayCircle, Trash2, Volume2, VolumeX } from "lucide-react";
import { TIMEFRAME_KEYS, type ComparisonOp, type SignalLogEntry, type SignalRuleConfig, type TimeframeKey } from "../engine/types";

interface ManualSignalPanelProps {
  config: SignalRuleConfig;
  onChange: (next: SignalRuleConfig) => void;
  activeRsi: number;
  activeWr: number;
  evalResult: {
    triggered: boolean;
    rsiMatched: boolean;
    wrMatched: boolean;
    direction: "BULLISH" | "BEARISH" | "CUSTOM";
    summary: string;
  };
  historicalStats: {
    matchCount: number;
    validCount: number;
    matchPct: number;
  };
  logs: SignalLogEntry[];
  onClearLogs: () => void;
  onTestSound: () => void;
  onDownloadLogsExcel: () => void;
  onDownloadLogsCsv: () => void;
  onLoadHistoricalLogs: () => void;
}

const OPS: { value: ComparisonOp; label: string }[] = [
  { value: ">=", label: ">=" },
  { value: "<=", label: "<=" },
  { value: ">", label: ">" },
  { value: "<", label: "<" },
  { value: "between", label: "Between" },
];

export const ManualSignalPanel: React.FC<ManualSignalPanelProps> = ({
  config,
  onChange,
  activeRsi,
  activeWr,
  evalResult,
  historicalStats,
  logs,
  onClearLogs,
  onTestSound,
  onDownloadLogsExcel,
  onDownloadLogsCsv,
  onLoadHistoricalLogs,
}) => {
  const bannerStyle = evalResult.triggered
    ? evalResult.direction === "BEARISH"
      ? "border-rose-400 bg-rose-950/70 text-rose-100 shadow-[0_0_25px_rgba(244,63,94,0.28)]"
      : "border-emerald-400 bg-emerald-950/70 text-emerald-100 shadow-[0_0_25px_rgba(16,185,129,0.28)]"
    : "border-slate-700 bg-slate-950/70 text-slate-400";

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 shadow-xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className={`h-4 w-4 ${evalResult.triggered ? "animate-bounce text-emerald-400" : "text-slate-400"}`} />
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            Manual RSI & Williams %R Entry · Signal & Sound Alert
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Live vs Manual Value Override */}
          <div className="flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => onChange({ ...config, mode: "live" })}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                config.mode === "live" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Live / Replay Values
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...config, mode: "manual" })}
              className={`rounded-md px-2.5 py-1 font-medium transition ${
                config.mode === "manual" ? "bg-sky-600 text-white" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Manual Value Input
            </button>
          </div>

          {/* Sound Toggle + Volume + Test */}
          <button
            type="button"
            onClick={() => onChange({ ...config, soundEnabled: !config.soundEnabled })}
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
              config.soundEnabled
                ? "border-emerald-500/60 bg-emerald-950/60 text-emerald-300"
                : "border-slate-700 bg-slate-800 text-slate-400"
            }`}
          >
            {config.soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {config.soundEnabled ? "Sound ON" : "Muted"}
          </button>

          <input
            type="range"
            min={0.1}
            max={1}
            step={0.1}
            value={config.volume}
            onChange={(e) => onChange({ ...config, volume: Number(e.target.value) })}
            title={`Alert volume: ${Math.round(config.volume * 100)}%`}
            className="h-1.5 w-16 accent-emerald-400"
          />

          <button
            type="button"
            onClick={onTestSound}
            className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:bg-slate-700"
          >
            <PlayCircle className="h-3.5 w-3.5 text-sky-400" />
            Test Sound
          </button>
        </div>
      </div>

      {/* Condition Builder + Manual Input Row */}
      <div className="grid gap-3 lg:grid-cols-12">
        {/* RSI Rule */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 lg:col-span-4">
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <input
                type="checkbox"
                checked={config.rsiRule.enabled}
                onChange={(e) =>
                  onChange({ ...config, rsiRule: { ...config.rsiRule, enabled: e.target.checked } })
                }
                className="accent-emerald-500"
              />
              RSI Threshold Condition
            </label>
            <span className="font-mono text-xs text-slate-400">
              Active: {Number.isFinite(activeRsi) ? activeRsi.toFixed(1) : "—"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={config.rsiRule.op}
              onChange={(e) =>
                onChange({ ...config, rsiRule: { ...config.rsiRule, op: e.target.value as ComparisonOp } })
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
            >
              {OPS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.5"
              min={0}
              max={100}
              value={config.rsiRule.value}
              onChange={(e) =>
                onChange({ ...config, rsiRule: { ...config.rsiRule, value: Number(e.target.value) } })
              }
              className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100"
            />
            {config.rsiRule.op === "between" && (
              <>
                <span className="text-xs text-slate-500">to</span>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  value={config.rsiRule.maxValue}
                  onChange={(e) =>
                    onChange({ ...config, rsiRule: { ...config.rsiRule, maxValue: Number(e.target.value) } })
                  }
                  className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </>
            )}
          </div>
        </div>

        {/* Combinator + TF */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/80 p-3 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Logic</span>
            <select
              value={config.combinator}
              onChange={(e) => onChange({ ...config, combinator: e.target.value as "AND" | "OR" })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-sky-300"
            >
              <option value="AND">AND</option>
              <option value="OR">OR</option>
            </select>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <span className="text-xs text-slate-400">Eval TF</span>
            <select
              value={config.timeframe}
              onChange={(e) => onChange({ ...config, timeframe: e.target.value as TimeframeKey })}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-100"
            >
              {TIMEFRAME_KEYS.map((tf) => (
                <option key={tf} value={tf}>
                  {tf}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Williams %R Rule */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-200">
              <input
                type="checkbox"
                checked={config.wrRule.enabled}
                onChange={(e) =>
                  onChange({ ...config, wrRule: { ...config.wrRule, enabled: e.target.checked } })
                }
                className="accent-emerald-500"
              />
              Williams %R Condition
            </label>
            <span className="font-mono text-xs text-slate-400">
              Active: {Number.isFinite(activeWr) ? activeWr.toFixed(1) : "—"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={config.wrRule.op}
              onChange={(e) =>
                onChange({ ...config, wrRule: { ...config.wrRule, op: e.target.value as ComparisonOp } })
              }
              className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-slate-100"
            >
              {OPS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="1"
              min={-100}
              max={0}
              value={config.wrRule.value}
              onChange={(e) =>
                onChange({ ...config, wrRule: { ...config.wrRule, value: Number(e.target.value) } })
              }
              className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100"
            />
            {config.wrRule.op === "between" && (
              <>
                <span className="text-xs text-slate-500">to</span>
                <input
                  type="number"
                  step="1"
                  min={-100}
                  max={0}
                  value={config.wrRule.maxValue}
                  onChange={(e) =>
                    onChange({ ...config, wrRule: { ...config.wrRule, maxValue: Number(e.target.value) } })
                  }
                  className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono text-xs text-slate-100"
                />
              </>
            )}
          </div>
        </div>

        {/* Manual Input Override Fields */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 lg:col-span-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold text-sky-300">Manual RSI & W%R Entry</span>
            <label className="flex items-center gap-1 text-[11px] text-slate-400">
              <input
                type="checkbox"
                checked={config.requireSameColor5m15m}
                onChange={(e) => onChange({ ...config, requireSameColor5m15m: e.target.checked })}
                className="accent-emerald-500"
              />
              5m=15m Color
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Manual RSI</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={100}
                value={config.manualRsi}
                onChange={(e) =>
                  onChange({ ...config, mode: "manual", manualRsi: Number(e.target.value) })
                }
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100"
              />
            </div>
            <div>
              <span className="block text-[10px] uppercase text-slate-400">Manual W%R</span>
              <input
                type="number"
                step="0.5"
                min={-100}
                max={0}
                value={config.manualWr}
                onChange={(e) =>
                  onChange({ ...config, mode: "manual", manualWr: Number(e.target.value) })
                }
                className="mt-0.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 font-mono text-xs text-slate-100"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live Signal Banner */}
      <div className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 transition-all ${bannerStyle}`}>
        <div className="flex items-center gap-2 text-xs font-bold">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              evalResult.triggered
                ? evalResult.direction === "BEARISH"
                  ? "bg-rose-400 animate-ping"
                  : "bg-emerald-400 animate-ping"
                : "bg-slate-600"
            }`}
          />
          {evalResult.triggered ? (
            <span>{`SIGNAL TRIGGERED (${evalResult.direction}): ${evalResult.summary}`}</span>
          ) : (
            <span>{`Waiting for condition: ${evalResult.summary}`}</span>
          )}
        </div>
        <div className="text-xs font-semibold">
          {`5Y Historical Matches (${config.timeframe}): ${historicalStats.matchCount.toLocaleString()} / ${historicalStats.validCount.toLocaleString()} (${historicalStats.matchPct.toFixed(2)}%)`}
        </div>
      </div>

      {/* RSI & Williams %R Signal Trigger Log + Direct Downloads */}
      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <span className="font-semibold text-slate-200">
            RSI & Williams %R Signal Logs ({logs.length})
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onLoadHistoricalLogs}
              title="Load historical 5-year rule matches into the log"
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-sky-300 hover:border-sky-500 hover:bg-slate-800"
            >
              <History className="h-3 w-3" /> Load 5Y Matches
            </button>
            <button
              type="button"
              onClick={onDownloadLogsExcel}
              className="flex items-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-950/70 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-900/70"
            >
              <FileSpreadsheet className="h-3 w-3" /> Download Logs (.xlsx)
            </button>
            <button
              type="button"
              onClick={onDownloadLogsCsv}
              className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-200 hover:border-slate-500 hover:bg-slate-800"
            >
              <Download className="h-3 w-3" /> Download Logs (.csv)
            </button>
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClearLogs}
                className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:text-rose-400"
              >
                <Trash2 className="h-3 w-3" /> Clear
              </button>
            )}
          </div>
        </div>

        {logs.length > 0 ? (
          <div className="max-h-36 overflow-y-auto text-xs">
            <table className="w-full text-left">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] text-slate-500">
                  <th className="py-1 pr-2">Timestamp</th>
                  <th className="py-1 pr-2">Source</th>
                  <th className="py-1 pr-2">TF</th>
                  <th className="py-1 pr-2">RSI</th>
                  <th className="py-1 pr-2">W%R</th>
                  <th className="py-1 pr-2">Direction</th>
                  <th className="py-1">Rule</th>
                </tr>
              </thead>
              <tbody>
                {logs.slice(0, 50).map((l) => (
                  <tr key={l.id} className="border-b border-slate-900/80 text-slate-300">
                    <td className="py-1 pr-2 font-mono">{l.timestampLabel}</td>
                    <td className="py-1 pr-2">{l.source}</td>
                    <td className="py-1 pr-2 font-mono text-sky-300">{l.timeframe}</td>
                    <td className="py-1 pr-2 font-mono">{l.rsi.toFixed(1)}</td>
                    <td className="py-1 pr-2 font-mono">{l.williamsR.toFixed(1)}</td>
                    <td className="py-1 pr-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          l.direction === "BULLISH"
                            ? "bg-emerald-950 text-emerald-300"
                            : l.direction === "BEARISH"
                              ? "bg-rose-950 text-rose-300"
                              : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {l.direction}
                      </span>
                    </td>
                    <td className="py-1 text-slate-400">{l.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            No live/manual signals triggered yet. Trigger a rule, click &quot;Load 5Y Matches&quot;, or download the Excel log directly (includes all 5Y rule matches).
          </p>
        )}
      </div>
    </section>
  );
};
