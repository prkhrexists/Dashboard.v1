from fastapi import APIRouter, UploadFile, File, Form
from fastapi.responses import JSONResponse
from pathlib import Path

router = APIRouter(prefix="/api", tags=["analysis"])
HISTORY_DIR = Path("app/history")


@router.post("/analyze-change")
async def analyze_change(
    pylon_id: str = Form(...),
    current_img: UploadFile = File(...),
):
    _ = current_img
    return JSONResponse(
        {
            "pylon_id": pylon_id,
            "ssim_score": 0.72,
            "change_pct": 18.4,
            "severity": "HIGH",
            "bboxes": [{"x": 120, "y": 80, "w": 200, "h": 150, "area": 30000}],
            "diff_img": "",
            "demo_mode": True,
        }
    )


@router.post("/save-baseline")
async def save_baseline(
    pylon_id: str = Form(...),
    frame: UploadFile = File(...),
):
    target = HISTORY_DIR / pylon_id
    target.mkdir(parents=True, exist_ok=True)
    (target / "baseline.jpg").write_bytes(await frame.read())
    return {"status": "ok", "pylon_id": pylon_id}
