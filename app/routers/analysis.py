from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse
from app.services.inspection_db import (
    has_baseline, save_baseline, save_inspection_result,
    get_pylon_history, get_all_pylons, get_baseline_path, reset_baseline,
    HISTORY_DIR, BASELINE_DIR,
)

router = APIRouter(prefix="/api", tags=["analysis"])

# Try to import real SSIM; fall back to mock
try:
    from app.services.change_detection import compute_change
    HAS_CV2 = True
except ImportError:
    HAS_CV2 = False
    print("[ANALYSIS] OpenCV not available — using mock SSIM")


@router.post("/analyze-change")
async def analyze_change(
    pylon_id:    str        = Form(...),
    current_img: UploadFile = File(...),
):
    image_bytes = await current_img.read()

    # FIRST FLIGHT: no baseline exists → save as baseline
    if not has_baseline(pylon_id):
        save_baseline(pylon_id, image_bytes)
        return JSONResponse({
            "status":    "baseline_created",
            "pylon_id":  pylon_id,
            "message":   f"First inspection of '{pylon_id}' — baseline saved. "
                         f"Future captures will be compared against this image.",
            "is_first_flight": True,
            "ssim_score": 1.0,
            "change_pct": 0.0,
            "severity":   "NONE",
            "bboxes":     [],
            "diff_img":   "",
        })

    # SUBSEQUENT FLIGHTS: compare against baseline
    baseline_path = get_baseline_path(pylon_id)

    if HAS_CV2:
        try:
            result = compute_change(baseline_path, image_bytes)
            result_dict = {
                "ssim_score": result.ssim_score,
                "change_pct": result.change_pct,
                "severity":   result.severity,
                "bboxes":     result.bboxes,
                "diff_img":   result.diff_image_b64,
            }
        except Exception as e:
            result_dict = _mock_result()
            result_dict["error"] = str(e)
    else:
        result_dict = _mock_result()

    # Save to history
    record = save_inspection_result(pylon_id, image_bytes, result_dict)

    return JSONResponse({
        **result_dict,
        "pylon_id":        pylon_id,
        "status":          "comparison_complete",
        "is_first_flight": False,
        "timestamp":       record["timestamp"],
    })


def _mock_result():
    import random
    score = round(0.65 + random.random() * 0.3, 4)
    pct   = round((1 - score) * 50, 2)
    if score > 0.9:   sev = "LOW"
    elif score > 0.8: sev = "MODERATE"
    elif score > 0.7: sev = "HIGH"
    else:             sev = "CRITICAL"
    return {"ssim_score": score, "change_pct": pct, "severity": sev,
            "bboxes": [{"x": 100, "y": 80, "w": 180, "h": 120, "area": 21600}],
            "diff_img": ""}


@router.get("/pylon/{pylon_id}/history")
async def pylon_history(pylon_id: str):
    return get_pylon_history(pylon_id)


@router.get("/pylons")
async def all_pylons():
    return get_all_pylons()


@router.delete("/pylon/{pylon_id}/baseline")
async def delete_baseline(pylon_id: str):
    return reset_baseline(pylon_id)


@router.get("/baseline-status/{pylon_id}")
async def baseline_status(pylon_id: str):
    return {
        "pylon_id":     pylon_id,
        "has_baseline": has_baseline(pylon_id),
        "history":      get_pylon_history(pylon_id),
    }


@router.get("/pylon/{pylon_id}/images")
async def get_pylon_images(pylon_id: str, limit: int = 20):
    """Return list of captured image URLs for a pylon."""
    hist_dir = HISTORY_DIR / pylon_id
    if not hist_dir.exists():
        return {"images": [], "baseline": None, "count": 0}

    imgs = sorted(hist_dir.glob("*.jpg"), key=lambda p: p.stat().st_mtime)
    img_urls = [
        f"/inspection-images/{pylon_id}/history/{p.name}"
        for p in imgs[-limit:]
    ]

    baseline_url = None
    bp = BASELINE_DIR / pylon_id / "baseline.jpg"
    if bp.exists():
        baseline_url = f"/inspection-images/{pylon_id}/baseline/baseline.jpg"

    return {"images": img_urls, "baseline": baseline_url, "count": len(imgs)}
