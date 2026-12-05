import React, { useState } from "react";
import { Check, Copy, ExternalLink, RefreshCw, Share2, X } from "lucide-react";
import appsScriptCode from "../../google-sheets/Code.gs?raw";

interface GoogleSheetsModalProps {
  open: boolean;
  onClose: () => void;
  webhookUrl: string;
  onChangeWebhookUrl: (url: string) => void;
  shareSheetUrl: string;
  onChangeShareSheetUrl: (url: string) => void;
  autoSync: boolean;
  onToggleAutoSync: (val: boolean) => void;
  syncStatus: { syncing: boolean; lastSyncedAt: string | null; error: string | null };
  onSyncNow: () => void;
}

export const GoogleSheetsModal: React.FC<GoogleSheetsModalProps> = ({
  open,
  onClose,
  webhookUrl,
  onChangeWebhookUrl,
  shareSheetUrl,
  onChangeShareSheetUrl,
  autoSync,
  onToggleAutoSync,
  syncStatus,
  onSyncNow,
}) => {
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (!open) return null;

  const handleCopyScript = async () => {
    await navigator.clipboard.writeText(appsScriptCode);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 2000);
  };

  const handleCopyLink = async () => {
    if (!shareSheetUrl.trim()) return;
    await navigator.clipboard.writeText(shareSheetUrl.trim());
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Share2 className="h-5 w-5 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-white">
                Google Sheets Live Auto-Sync &amp; Shareable Link
              </h2>
              <p className="text-xs text-slate-400">
                Auto-updates your 4-row grid, 5Y RSI/W%R stats &amp; Signal Logs into a public view-only Google Sheet
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Step 1: Apps Script Setup */}
        <div className="mb-4 rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 text-xs text-slate-300">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-sky-300">
              One-Time Setup (Takes 2 Minutes · Works Directly from GitHub Pages)
            </span>
            <button
              type="button"
              onClick={() => void handleCopyScript()}
              className="flex items-center gap-1.5 rounded-lg border border-sky-500/60 bg-sky-950/70 px-2.5 py-1 font-semibold text-sky-300 hover:bg-sky-900"
            >
              {copiedScript ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedScript ? "Copied Code.gs!" : "Copy Apps Script (Code.gs)"}
            </button>
          </div>
          <ol className="list-decimal space-y-1 pl-4 text-slate-400">
            <li>
              Create a new Google Sheet at{" "}
              <a
                href="https://sheets.new"
                target="_blank"
                rel="noreferrer"
                className="text-sky-400 underline hover:text-sky-300"
              >
                sheets.new
              </a>
              .
            </li>
            <li>
              Click <strong>Extensions → Apps Script</strong>, replace the code with the copied{" "}
              <code>Code.gs</code>, and save.
            </li>
            <li>
              Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>,
              Who has access: <strong>Anyone</strong>) and authorize.
            </li>
            <li>Paste the Web App URL below and click <strong>Sync Now</strong> — your shareable Sheet link fills in automatically!</li>
          </ol>
        </div>

        {/* Step 2: Webhook URL & Auto-Sync Toggle */}
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Google Apps Script Web App URL
            </label>
            <input
              type="url"
              value={webhookUrl}
              onChange={(e) => onChangeWebhookUrl(e.target.value)}
              placeholder="https://script.google.com/macros/s/.../exec"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 placeholder:text-slate-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2.5">
            <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-200">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => onToggleAutoSync(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              Auto-Update Google Sheet on Bar / Signal Change
            </label>

            <button
              type="button"
              disabled={!webhookUrl.trim() || syncStatus.syncing}
              onClick={onSyncNow}
              className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncStatus.syncing ? "animate-spin" : ""}`} />
              {syncStatus.syncing ? "Syncing..." : "Sync Now"}
            </button>
          </div>

          {syncStatus.error && (
            <div className="rounded-lg border border-rose-500/60 bg-rose-950/70 px-3 py-2 text-xs text-rose-200">
              {syncStatus.error}
            </div>
          )}
          {syncStatus.lastSyncedAt && !syncStatus.error && (
            <div className="rounded-lg border border-emerald-500/50 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">
              Synced to Google Sheets at {syncStatus.lastSyncedAt}
            </div>
          )}

          {/* Step 3: Shareable Public Link */}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-300">
              Shareable Google Sheet Link (Anyone with link can view)
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                value={shareSheetUrl}
                onChange={(e) => onChangeShareSheetUrl(e.target.value)}
                placeholder="Auto-filled on first sync (https://docs.google.com/spreadsheets/d/...)"
                className="min-w-[220px] flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-emerald-300 placeholder:text-slate-600"
              />
              <button
                type="button"
                disabled={!shareSheetUrl.trim()}
                onClick={() => void handleCopyLink()}
                className="flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedLink ? "Copied!" : "Copy Link"}
              </button>
              {shareSheetUrl.trim() && (
                <a
                  href={shareSheetUrl.trim()}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-1 rounded-xl border border-emerald-500/60 bg-emerald-950 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-900"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Sheet
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
