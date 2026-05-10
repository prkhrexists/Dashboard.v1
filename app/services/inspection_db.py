"""
Simple file-based inspection database.
Stores baselines and inspection history as files + JSON index.
No external DB needed.
"""
import json, time, shutil
from pathlib import Path
from dataclasses import dataclass, asdict
from typing import Optional, List
from datetime import datetime

BASE_DIR     = Path("app/inspection_data")
BASELINE_DIR = BASE_DIR / "baselines"
HISTORY_DIR  = BASE_DIR / "history"
INDEX_FILE   = BASE_DIR / "index.json"


def _init():
    BASELINE_DIR.mkdir(parents=True, exist_ok=True)
    HISTORY_DIR.mkdir(parents=True, exist_ok=True)
    if not INDEX_FILE.exists():
        INDEX_FILE.write_text(json.dumps({"pylons": {}}))

_init()


def _load_index() -> dict:
    return json.loads(INDEX_FILE.read_text())

def _save_index(idx: dict):
    INDEX_FILE.write_text(json.dumps(idx, indent=2))


def has_baseline(pylon_id: str) -> bool:
    return (BASELINE_DIR / pylon_id / "baseline.jpg").exists()


def save_baseline(pylon_id: str, image_bytes: bytes) -> dict:
    """Save first-flight image as baseline. Called automatically on first capture."""
    target = BASELINE_DIR / pylon_id
    target.mkdir(parents=True, exist_ok=True)
    (target / "baseline.jpg").write_bytes(image_bytes)

    idx = _load_index()
    idx["pylons"].setdefault(pylon_id, {})
    idx["pylons"][pylon_id]["baseline_created"] = datetime.utcnow().isoformat()
    idx["pylons"][pylon_id]["baseline_path"] = str(target / "baseline.jpg")
    idx["pylons"][pylon_id]["inspection_count"] = 0
    idx["pylons"][pylon_id]["defects"] = []
    _save_index(idx)

    return {"status": "baseline_saved", "pylon_id": pylon_id,
            "message": "First flight baseline stored. Future captures will be compared against this."}


def save_inspection_result(pylon_id: str, image_bytes: bytes,
                            result: dict) -> dict:
    """Save a new inspection image and its comparison result to history."""
    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    hist_dir = HISTORY_DIR / pylon_id
    hist_dir.mkdir(parents=True, exist_ok=True)

    img_path = hist_dir / f"inspection_{ts}.jpg"
    img_path.write_bytes(image_bytes)

    record = {
        "timestamp":   datetime.utcnow().isoformat(),
        "image_path":  str(img_path),
        "ssim_score":  result.get("ssim_score"),
        "change_pct":  result.get("change_pct"),
        "severity":    result.get("severity"),
        "bboxes":      result.get("bboxes", []),
    }

    idx = _load_index()
    idx["pylons"].setdefault(pylon_id, {"defects": [], "inspection_count": 0})
    idx["pylons"][pylon_id].setdefault("defects", [])
    idx["pylons"][pylon_id]["defects"].append(record)
    idx["pylons"][pylon_id]["inspection_count"] = \
        idx["pylons"][pylon_id].get("inspection_count", 0) + 1
    idx["pylons"][pylon_id]["last_inspected"] = record["timestamp"]
    _save_index(idx)

    return record


def get_pylon_history(pylon_id: str) -> dict:
    idx = _load_index()
    return idx["pylons"].get(pylon_id, {})


def get_all_pylons() -> dict:
    return _load_index()["pylons"]


def get_baseline_path(pylon_id: str) -> Optional[Path]:
    p = BASELINE_DIR / pylon_id / "baseline.jpg"
    return p if p.exists() else None


def reset_baseline(pylon_id: str):
    """Delete baseline so next capture becomes the new baseline."""
    target = BASELINE_DIR / pylon_id / "baseline.jpg"
    if target.exists():
        target.unlink()
    idx = _load_index()
    if pylon_id in idx["pylons"]:
        idx["pylons"][pylon_id].pop("baseline_created", None)
        idx["pylons"][pylon_id].pop("baseline_path", None)
    _save_index(idx)
    return {"status": "baseline_reset", "pylon_id": pylon_id}
