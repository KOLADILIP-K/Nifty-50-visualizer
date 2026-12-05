# NIFTY 5-Year Multi-Timeframe Color-Coded Dashboard

Interactive dashboard and Excel (`.xlsx`) exporter for **5 years of NIFTY 50 `5m` data** (~93,750 candles) across **`5m`, `15m`, `30m`, `1hr`, and `1d`** timeframes.

## Live Deployment
- **GitHub Pages**: https://koladilip-k.github.io/Nifty-50-visualizer/

## Key Features
- **4-Row Core Grid**:
  - **Row 1**: Color-coded timeframe number boxes (`5`, `15`, `30`, `1hr`, `1d`) with consecutive same-color outer bounding boxes.
  - **Row 2**: Trailing 5-candle SVG pattern chart directly below each box.
  - **Row 3 & Row 4**: `5m` & `15m` RSI (14) and Williams `%R` (14) color-coded numeric boxes (with toggle for all 5 timeframes).
- **Manual RSI & Williams `%R` Signals + Sound Alerts**: Custom rules, manual value override mode, 5-year historical match counts/`%`, Web Audio API chimes, and downloadable `.xlsx` / `.csv` signal logs.
- **5-Year Analytics & Manual Data Inspector**: Zone counts & percentages across all 5 timeframes, clickable streak strip, manual date/time jump controls, and searchable/filterable OHLCV data table.
- **Formatted Excel (`.xlsx`) Export**: `Dashboard_4Row_View` (with embedded 5-candle PNG images), `RSI_WR_5Y_Stats`, `Signals_Log`, `MTF_Aligned_Timeline`, and per-timeframe sheets (`5m_Data`–`1d_Data`).
- **Google Sheets Auto-Sync (`google-sheets/Code.gs`)**: Live webhook sync updating a public view-only Google Sheet (`Dashboard_4Row_View`, `RSI_WR_5Y_Stats`, `Signals_Log`) whenever bars or signals change.

## Local Development
```bash
npm install
npm test
npm run dev
```
