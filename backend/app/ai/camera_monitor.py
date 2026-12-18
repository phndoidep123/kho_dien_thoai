"""Luồng giám sát camera chạy nền: đọc khung hình → phát hiện cháy → bỏ phiếu thời gian → tạo cảnh báo + đẩy WebSocket cho Admin.
Nguồn camera: biến môi trường CAMERA_SOURCE = 0 (webcam) | đường dẫn file | rtsp://... | demo (video mô phỏng)."""
import asyncio, os, threading, time
from collections import deque
from datetime import datetime
from pathlib import Path
import cv2
import numpy as np
from .. import ai_config
from .fire_detector import fire_detector, annotate

UPLOAD_FIRE = Path(__file__).resolve().parent.parent.parent / "uploads" / "fire"
COOLDOWN = 60          # giây giữa 2 cảnh báo
VOTE_WINDOW, VOTE_NEED = 10, 4
PROCESS_EVERY = 3


def _placeholder(text: str):
    img = np.full((480, 640, 3), 30, np.uint8)
    cv2.putText(img, text, (30, 240), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (200, 200, 200), 2)
    return img


def _demo_frame(t: int, burning: bool):
    rng = np.random.default_rng(t)
    f = np.full((480, 640, 3), (70, 70, 75), np.uint8)
    for i in range(5):
        cv2.rectangle(f, (30 + i * 120, 260), (130 + i * 120, 470), (110 - i * 8, 90, 70 + i * 10), -1)
        cv2.putText(f, f"KE {i + 1}", (50 + i * 120, 300), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (230, 230, 230), 2)
    cv2.putText(f, "DEMO CAMERA KHO", (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
    if burning:
        for _ in range(6):
            cx = 330 + int(rng.integers(-25, 25)); hh = int(110 + rng.integers(-30, 40))
            cv2.fillPoly(f, [np.array([[cx - 45, 440], [cx + int(rng.integers(-20, 20)), 440 - hh], [cx + 45, 440]])], (0, int(90 + rng.integers(0, 60)), 255))
        cv2.circle(f, (330, 420), 30, (150, 230, 255), -1)
    return f


class CameraMonitor:
    def __init__(self):
        self.source = os.getenv("CAMERA_SOURCE", "demo"); self.running = False; self.thread = None
        self.lock = threading.Lock(); self.jpeg = None; self.state = "stopped"      # stopped|online|offline
        self.conf = 0.0; self.votes = deque(maxlen=VOTE_WINDOW); self.last_alert = 0.0; self.last_alert_at = None
        self.simulate = False; self.fps = 0.0; self.loop = None; self.frames = 0

    # ---- điều khiển
    def set_loop(self, loop): self.loop = loop

    def start(self, source=None):
        if source is not None: self.source = str(source)
        if self.running: return
        self.running = True; self.thread = threading.Thread(target=self._run, daemon=True, name="camera-monitor"); self.thread.start()

    def stop(self):
        self.running = False; self.state = "stopped"
        if self.thread: self.thread.join(timeout=3)
        self.thread = None

    def status(self):
        return {"running": self.running, "state": self.state, "source": "demo" if self.source == "demo" else self.source,
                "mode": fire_detector.mode, "confidence": round(self.conf, 3), "threshold": ai_config.get_threshold("yolov8"),
                "simulate": self.simulate, "fps": round(self.fps, 1), "last_alert_at": self.last_alert_at,
                "cooldown_left": max(0, int(COOLDOWN - (time.time() - self.last_alert))) if self.last_alert else 0}

    # ---- vòng lặp
    def _open(self):
        if self.source == "demo": return None
        src = int(self.source) if self.source.isdigit() else self.source
        cap = cv2.VideoCapture(src)
        return cap if cap.isOpened() else False

    def _run(self):
        cap = self._open(); fire_detector.load(); fire_detector.reset(); n = 0; t0 = time.time(); boxes = []; t = 0
        while self.running:
            if cap is False:
                self._publish(_placeholder("CAMERA OFFLINE - kiem tra CAMERA_SOURCE")); self.state = "offline"; time.sleep(1)
                cap = self._open(); continue
            if cap is None: frame = _demo_frame(t, self.simulate); t += 1; time.sleep(0.08)
            else:
                ok, frame = cap.read()
                if not ok:
                    if isinstance(self.source, str) and Path(self.source).is_file(): cap.set(cv2.CAP_PROP_POS_FRAMES, 0); continue
                    cap.release(); cap = False; continue
            self.state = "online"; n += 1; self.frames += 1
            if n % PROCESS_EVERY == 0:
                try:
                    self.conf, boxes = fire_detector.detect(frame)
                except Exception as e:
                    print("Lỗi nhận diện:", e); self.conf, boxes = 0.0, []
                thr = ai_config.get_threshold("yolov8") or 0.6
                self.votes.append(self.conf >= thr)
                if sum(self.votes) >= VOTE_NEED and time.time() - self.last_alert > COOLDOWN:
                    self._raise_alert(frame, boxes, self.conf, thr); self.votes.clear()
            thr = ai_config.get_threshold("yolov8") or 0.6
            self._publish(annotate(frame, boxes if self.conf > 0 else [], self.conf, thr))
            self.fps = n / max(0.001, time.time() - t0)
            if n > 300: n = 0; t0 = time.time()
        if cap: cap.release()

    def _publish(self, img):
        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 75])
        if ok:
            with self.lock: self.jpeg = buf.tobytes()

    def frames_mjpeg(self):
        last = None
        while True:
            with self.lock: jpg = self.jpeg
            if jpg is not None and jpg is not last:
                last = jpg; yield b"--frame\r\nContent-Type: image/jpeg\r\n\r\n" + jpg + b"\r\n"
            time.sleep(0.06)

    def snapshot(self): 
        with self.lock: return self.jpeg

    # ---- cảnh báo
    def _raise_alert(self, frame, boxes, conf, thr, source_note="Camera kho"):
        from ..database import SessionLocal
        from .. import models as m
        from ..ws_manager import manager, ADMIN_ROOM
        self.last_alert = time.time(); self.last_alert_at = datetime.now().strftime("%H:%M:%S %d/%m/%Y")
        UPLOAD_FIRE.mkdir(parents=True, exist_ok=True)
        name = f"fire_{datetime.now():%Y%m%d_%H%M%S}.jpg"; cv2.imwrite(str(UPLOAD_FIRE / name), annotate(frame, boxes, conf, thr))
        kinds = sorted({b[4] for b in boxes}) or ["fire"]
        msg = f"⚠️ CẢNH BÁO: Phát hiện {'/'.join('lửa' if k == 'fire' else 'khói' for k in kinds)} tại {source_note} (độ tin cậy {conf:.0%})."
        with SessionLocal() as db:
            a = m.SystemAlert(alert_type="FIRE_HAZARD", severity="CRITICAL", confidence=float(conf), snapshot_url=f"/uploads/fire/{name}",
                              message=msg, suggested_action="Kiểm tra hiện trường ngay, ngắt điện khu vực, gọi PCCC 114 nếu xác nhận.", status="NEW")
            db.add(a); db.commit(); db.refresh(a)
            payload = {"type": "FIRE_ALERT", "alert_id": a.id, "message": a.message, "snapshot_url": a.snapshot_url, "confidence": a.confidence}
        if self.loop and self.loop.is_running():
            asyncio.run_coroutine_threadsafe(manager.broadcast(ADMIN_ROOM, payload), self.loop)
        print("🔥", msg)

    def analyze_image(self, img):
        """Phân tích 1 ảnh tĩnh (kiểm thử). Không tạo cảnh báo."""
        from .fire_detector import FireDetector
        d = fire_detector if fire_detector.yolo else FireDetector(); d._tried = True
        d.reset()
        if d.yolo is None:
            d.detect(img)         # khung 1 chỉ khởi tạo nền; dùng chính ảnh làm khung thứ 2 → không có chuyển động
        conf, boxes = d.detect(img); thr = ai_config.get_threshold("yolov8") or 0.6
        return conf, boxes, thr


camera_monitor = CameraMonitor()
