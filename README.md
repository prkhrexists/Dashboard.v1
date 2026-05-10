# Dashboard.v1 — Drone Inspection & Telemetry Platform

Real-time drone inspection dashboard with live telemetry, camera feed analysis, and automated change detection for pylon/structure inspection workflows.

## Features

- **Live Telemetry Panel** — altitude, battery, attitude (artificial horizon), compass, GPS status, flight data via WebSocket
- **Camera Feed** — MJPEG stream from drone with auto-capture interval controls
- **Change Detection** — captures frames and POSTs to `/api/analyze-change` for SSIM-based severity scoring (LOW / MODERATE / HIGH / CRITICAL)
- **Inspection Logging** — per-frame status log with severity alerts dispatched as custom `defect-detected` DOM events
- **FastAPI Backend** — WebSocket telemetry relay, video feed endpoint, analysis API
- **React Frontend** — dark-themed grid dashboard with instrument cards, SVG horizon/compass, segmented battery bar

## Quick Start

```bash
# Backend
cd app
pip install -r ../requirements.txt
python main.py

# Frontend
cd dashboard/drone-dashboard
npm install
npm run dev
```

Open `http://localhost:5173` (Vite dev) or `http://localhost:3030` (proxied).

## Architecture

```
app/
├── main.py                  # FastAPI entry point
├── routers/
│   ├── analysis.py          # POST /api/analyze-change
│   └── ollama_chat.py       # LLM chat endpoint
├── dashboard/
│   └── drone-dashboard/     # React + Vite SPA
│       └── src/
│           ├── components/
│           │   └── LiveFeedTab.tsx   # Telemetry panel + camera + capture controls
│           └── hooks/
│               └── useTelemetry.ts   # WebSocket telemetry hook
gcs-server/                  # Ground control station services
├── api_routes/
│   └── analysis.py          # Change detection service
└── services/
    └── change_detection.py  # SSIM-based image comparison
```

## Telemetry

WebSocket endpoint at `ws://localhost:8000/ws/telemetry` streams JSON telemetry packets. Falls back to simulated data (sine-wave altitude, rotating heading, steady battery) when offline.

## Auto-Capture

Configure capture interval (2–30s), target pylon ID, then start capture. Each frame:
1. Snapshot from the video feed `<img>` via hidden `<canvas>`
2. POST as JPEG blob to `/api/analyze-change`
3. Logs SSIM score and severity
4. Dispatches `defect-detected` CustomEvent for map/alert consumers

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS
- **Backend:** FastAPI, Python 3.11+
- **Drone Comms:** MAVSDK, PX4 SITL
- **Analysis:** SSIM (scikit-image), OpenCV
