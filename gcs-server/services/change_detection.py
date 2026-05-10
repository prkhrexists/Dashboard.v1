import base64
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from skimage.metrics import structural_similarity as ssim


@dataclass
class ChangeResult:
    ssim_score: float
    change_pct: float
    diff_image_b64: str
    bboxes: list[dict[str, Any]]
    severity: str


def compute_change(
    historical_path: Path,
    current_bytes: bytes,
    threshold: float = 0.05,
) -> ChangeResult:
    """
    Compare a historical baseline JPEG with a current frame.
    Returns SSIM score, changed-pixel %, and a visualized diff map.
    """

    hist_arr = cv2.imread(str(historical_path))
    curr_arr = cv2.imdecode(np.frombuffer(current_bytes, np.uint8), cv2.IMREAD_COLOR)
    if hist_arr is None or curr_arr is None:
        raise ValueError("Could not decode one or both images.")

    h, w = hist_arr.shape[:2]
    curr_arr = cv2.resize(curr_arr, (w, h))

    hist_gray = cv2.cvtColor(hist_arr, cv2.COLOR_BGR2GRAY)
    curr_gray = cv2.cvtColor(curr_arr, cv2.COLOR_BGR2GRAY)

    score, diff = ssim(hist_gray, curr_gray, full=True)
    diff = (diff * 255).astype(np.uint8)

    _, mask = cv2.threshold(
        cv2.bitwise_not(diff), int(threshold * 255), 255, cv2.THRESH_BINARY
    )

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, kernel)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    bboxes = []
    vis = curr_arr.copy()
    for cnt in contours:
        area = cv2.contourArea(cnt)
        if area < 200:
            continue
        x, y, bw, bh = cv2.boundingRect(cnt)
        bboxes.append({"x": x, "y": y, "w": bw, "h": bh, "area": int(area)})
        cv2.rectangle(vis, (x, y), (x + bw, y + bh), (0, 212, 255), 2)

    change_pct = float(np.count_nonzero(mask)) / (h * w) * 100

    if score > 0.95 or change_pct < 2:
        severity = "LOW"
    elif score > 0.85 or change_pct < 10:
        severity = "MODERATE"
    elif score > 0.70 or change_pct < 25:
        severity = "HIGH"
    else:
        severity = "CRITICAL"

    heatmap = cv2.applyColorMap(cv2.bitwise_not(diff), cv2.COLORMAP_JET)
    overlay = cv2.addWeighted(curr_arr, 0.6, heatmap, 0.4, 0)
    _, buf = cv2.imencode(".png", overlay)
    diff_b64 = base64.b64encode(buf).decode()

    return ChangeResult(
        ssim_score=round(float(score), 4),
        change_pct=round(change_pct, 2),
        diff_image_b64=diff_b64,
        bboxes=bboxes,
        severity=severity,
    )
