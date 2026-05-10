from fastapi import FastAPI, WebSocket, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import StreamingResponse, Response as FResponse
import os
import asyncio
import dataclasses
import httpx
from dotenv import load_dotenv

load_dotenv()

from app.routers.analysis import router as analysis_router
from app.routers.ollama_chat import router as chat_router
from app.services.telemetry_service import current_telemetry, telemetry_loop

app = FastAPI(title="AEGIS Ground Control Station")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

os.makedirs("app/static/splats", exist_ok=True)
os.makedirs("app/history", exist_ok=True)
os.makedirs("app/inspection_data", exist_ok=True)
app.mount("/static", StaticFiles(directory="app/static"), name="static")
app.mount("/history", StaticFiles(directory="app/history"), name="history")
app.mount("/inspection-images", StaticFiles(directory="app/inspection_data"), name="inspection")

app.include_router(analysis_router)
app.include_router(chat_router)

# ─── Pi Camera Configuration ──────────────────────────────────────────────
PI_CAMERA_URL = os.getenv("PI_CAMERA_URL", "http://192.168.1.100:5001")


@app.on_event("startup")
async def startup_event():
    asyncio.create_task(telemetry_loop())


@app.websocket("/ws/telemetry")
async def telemetry_ws(websocket: WebSocket):
    await websocket.accept()
    try:
        while True:
            await websocket.send_json(dataclasses.asdict(current_telemetry))
            await asyncio.sleep(0.2)
    except Exception:
        pass  # client disconnected


# ─── Pi Camera Proxy Endpoints ────────────────────────────────────────────

@app.get("/api/video-feed")
async def video_feed():
    """Proxy the Pi camera MJPEG stream to the dashboard."""
    try:
        async def stream_proxy():
            async with httpx.AsyncClient(timeout=None) as client:
                async with client.stream("GET",
                    f"{PI_CAMERA_URL}/stream") as resp:
                    async for chunk in resp.aiter_bytes(1024):
                        yield chunk
        return StreamingResponse(
            stream_proxy(),
            media_type="multipart/x-mixed-replace; boundary=frame")
    except Exception as e:
        return FResponse(
            content=b"",
            status_code=503,
            headers={"X-Camera-Status": f"Pi unreachable: {e}"}
        )


@app.get("/api/snapshot")
async def get_snapshot():
    """Get a single JPEG frame from the Pi camera."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(f"{PI_CAMERA_URL}/snapshot")
            return FResponse(content=resp.content,
                             media_type="image/jpeg")
    except Exception as e:
        raise HTTPException(503, f"Pi camera unreachable: {e}")


@app.get("/api/camera-status")
async def camera_status():
    """Check if Pi camera is reachable."""
    try:
        async with httpx.AsyncClient(timeout=2.0) as client:
            await client.get(f"{PI_CAMERA_URL}/snapshot")
        return {"status": "online", "url": PI_CAMERA_URL}
    except Exception:
        return {"status": "offline", "url": PI_CAMERA_URL}
