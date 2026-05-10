from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse

from services.change_detection import compute_change


def create_analysis_router() -> APIRouter:
    router = APIRouter()
    history_dir = Path(__file__).resolve().parent.parent / "history"

    @router.post("/api/analyze-change", tags=["analysis"])
    async def analyze_change(
        pylon_id: str = Form(...),
        current_img: UploadFile = File(...),
    ):
        baseline = history_dir / pylon_id / "baseline.jpg"
        if not baseline.exists():
            raise HTTPException(404, f"No baseline found for pylon '{pylon_id}'")

        current_bytes = await current_img.read()
        try:
            result = compute_change(baseline, current_bytes)
        except Exception as exc:
            raise HTTPException(500, str(exc)) from exc

        return JSONResponse(
            {
                "pylon_id": pylon_id,
                "ssim_score": result.ssim_score,
                "change_pct": result.change_pct,
                "severity": result.severity,
                "bboxes": result.bboxes,
                "diff_img": result.diff_image_b64,
            }
        )

    @router.post("/api/save-baseline", tags=["analysis"])
    async def save_baseline(
        pylon_id: str = Form(...),
        frame: UploadFile = File(...),
    ):
        target = history_dir / pylon_id
        target.mkdir(parents=True, exist_ok=True)
        (target / "baseline.jpg").write_bytes(await frame.read())
        return {"status": "ok", "pylon_id": pylon_id}

    @router.get("/api/history/{pylon_id}/baseline.jpg", tags=["analysis"])
    async def get_baseline(pylon_id: str):
        baseline = history_dir / pylon_id / "baseline.jpg"
        if not baseline.exists():
            raise HTTPException(404, f"No baseline found for pylon '{pylon_id}'")
        return FileResponse(baseline)

    return router
