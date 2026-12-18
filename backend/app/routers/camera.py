"""AD-10: Camera giám sát cháy nổ (Admin)."""
import os
import cv2, numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from ..ai.camera_monitor import camera_monitor as mon, UPLOAD_FIRE
from ..ai.fire_detector import annotate
from ..deps import get_db, require_roles, _user_from_token

router = APIRouter(prefix="/api/admin/camera", tags=["Camera cháy nổ"], dependencies=[Depends(require_roles("admin"))])
stream_router = APIRouter(tags=["AI Stream"])     # <img src> không gửi được header → xác thực bằng ?token=


@stream_router.get("/api/admin/ai/stream")
def ai_camera_stream(token: str = Query(...), db: Session = Depends(get_db)):
    u = _user_from_token(token, db)
    if u.role.name != "admin":
        raise HTTPException(403, "Chỉ Admin được xem camera")
    if not mon.running: mon.start()
    return StreamingResponse(mon.frames_mjpeg(), media_type="multipart/x-mixed-replace; boundary=frame")


class StartBody(BaseModel):
    source: str | None = None


@router.get("/status")
def status():
    return mon.status()


@router.post("/start")
def start(body: StartBody | None = None):
    if mon.running and body and body.source and body.source != mon.source: mon.stop()
    mon.start(body.source if body else None); return mon.status()


@router.post("/stop")
def stop():
    mon.stop(); return mon.status()


@router.post("/simulate-fire")
def simulate(on: bool = True):
    """Bật/tắt lửa mô phỏng (chỉ có tác dụng khi nguồn là 'demo') để trình diễn."""
    if mon.source != "demo": raise HTTPException(400, "Chỉ dùng được khi nguồn camera là demo")
    mon.simulate = on
    if not mon.running: mon.start()
    return mon.status()


@router.post("/test-image")
async def test_image(file: UploadFile = File(...)):
    """Tải ảnh lên để kiểm thử bộ phát hiện (không tạo cảnh báo)."""
    data = np.frombuffer(await file.read(), np.uint8); img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    if img is None: raise HTTPException(400, "Không đọc được ảnh")
    conf, boxes, thr = mon.analyze_image(img)
    ok, buf = cv2.imencode(".jpg", annotate(img, boxes, conf, thr))
    import base64
    return {"confidence": conf, "threshold": thr, "detected": conf >= thr, "boxes": [{"x": b[0], "y": b[1], "w": b[2], "h": b[3], "label": b[4], "conf": b[5]} for b in boxes],
            "image": "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()}
