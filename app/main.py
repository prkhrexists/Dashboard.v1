from fastapi import FastAPI, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import os
import asyncio
import math

from app.routers.analysis import router as analysis_router
from app.routers.ollama_chat import router as chat_router

app = FastAPI(title="AEGIS Ground Control Station")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs("app/static/splats", exist_ok=True)
os.makedirs("app/history", exist_ok=True)
app.mount("/static", StaticFiles(directory="app/static"), name="static")
app.mount("/history", StaticFiles(directory="app/history"), name="history")

app.include_router(analysis_router)
app.include_router(chat_router)


@app.websocket("/ws/telemetry")
async def telemetry_ws(websocket: WebSocket):
    await websocket.accept()
    t = 0.0
    while True:
        await websocket.send_json(
            {
                "pitch_deg": round(math.sin(t * 0.5) * 5, 2),
                "roll_deg": round(math.cos(t * 0.3) * 8, 2),
                "altitude_m": round(50 + math.sin(t * 0.1) * 5, 2),
                "battery_pct": max(0, 85 - int(t / 20)),
                "heading_deg": round((t * 2) % 360, 1),
                "ground_speed_ms": round(4.5 + math.sin(t) * 0.5, 1),
                "gps_fix": "3D",
            }
        )
        t += 0.2
        await asyncio.sleep(0.2)
