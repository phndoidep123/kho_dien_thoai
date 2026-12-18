"""Cấu hình ngưỡng tin cậy cho các dịch vụ AI (lưu file JSON, dùng cho màn Admin AD-13)."""
import json
from pathlib import Path
from threading import Lock

_FILE = Path(__file__).resolve().parent.parent / "ai_config.json"
DEFAULTS = {"sentiment": 0.65, "yolov8": 0.60, "faceid": 0.80, "forecast": None}   # forecast: hồi quy, không có ngưỡng
_lock = Lock()


def _load() -> dict:
    try:
        return {**DEFAULTS, **json.loads(_FILE.read_text("utf-8"))}
    except Exception:
        return dict(DEFAULTS)


def get_threshold(model: str):
    return _load().get(model)


def set_threshold(model: str, value: float):
    with _lock:
        cfg = _load(); cfg[model] = value
        _FILE.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), "utf-8")


def all_config() -> dict:
    return _load()
