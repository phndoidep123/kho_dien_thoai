"""Phát hiện lửa / khói từ khung hình camera.
Ưu tiên YOLOv8 (trained_models/fire_yolov8.pt + ultralytics). Nếu thiếu → dùng bộ phát hiện thị giác cổ điển (OpenCV):
  - Lửa: mặt nạ HSV (cam-vàng, bão hoà & sáng cao) + độ nhấp nháy giữa các khung.
  - Khói: vùng xám ít bão hoà, độ sáng trung bình, có chuyển động.
Trả về (confidence 0..1, danh sách hộp [(x,y,w,h,label,conf)])."""
import weakref
import cv2
import numpy as np
from ..config import settings

_instances = weakref.WeakSet()


def reload_all():
    """Nạp lại trọng số YOLOv8 cho mọi bộ phát hiện đang chạy (sau khi huấn luyện lại)."""
    for d in list(_instances):
        d.yolo = None; d.mode = "opencv"; d._tried = False; d.load()

YOLO_PATH = settings.MODEL_DIR / "fire_yolov8.pt"


class FireDetector:
    def __init__(self):
        self.yolo = None; self.mode = "opencv"; self._prev = None; self._tried = False
        _instances.add(self)

    def load(self):
        if self._tried: return self.mode
        self._tried = True
        if YOLO_PATH.exists():
            try:
                from ultralytics import YOLO
                self.yolo = YOLO(str(YOLO_PATH)); self.mode = "yolov8"
            except Exception as e:
                print("Không nạp được YOLOv8, dùng OpenCV:", e)
        return self.mode

    def reset(self): self._prev = None

    def detect(self, frame):
        self.load()
        if self.yolo is not None:
            return self._yolo(frame)
        return self._cv(frame)

    def _yolo(self, frame):
        res = self.yolo.predict(frame, verbose=False, conf=0.25)[0]; boxes = []; best = 0.0
        for b in res.boxes:
            x1, y1, x2, y2 = map(int, b.xyxy[0].tolist()); c = float(b.conf[0])
            label = self.yolo.names.get(int(b.cls[0]), "fire"); boxes.append((x1, y1, x2 - x1, y2 - y1, label, c)); best = max(best, c)
        return best, boxes

    def _cv(self, frame):
        small = cv2.resize(frame, (320, 240)); h, w = small.shape[:2]; area = h * w
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV); gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        fire = cv2.inRange(hsv, (0, 120, 190), (35, 255, 255))
        # lõi lửa rất sáng (gần trắng-vàng) cũng tính
        fire |= cv2.inRange(hsv, (10, 40, 245), (40, 140, 255))
        fire = cv2.morphologyEx(fire, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
        fire = cv2.morphologyEx(fire, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))
        smoke = cv2.inRange(hsv, (0, 0, 90), (180, 45, 200))
        motion = np.zeros_like(gray); flicker = 0.0
        if self._prev is not None:
            diff = cv2.absdiff(gray, self._prev); motion = (diff > 18).astype(np.uint8) * 255
            fm = cv2.bitwise_and(fire, motion); flicker = float(fm.sum() / 255) / max(1.0, float(fire.sum() / 255))
        self._prev = gray
        boxes = []; conf = 0.0
        cnts, _ = cv2.findContours(fire, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE); k = 320 / frame.shape[1]; kh = 240 / frame.shape[0]
        fire_ratio = float(fire.sum() / 255) / area
        for c in cnts:
            a = cv2.contourArea(c)
            if a < area * 0.004: continue
            x, y, bw, bh = cv2.boundingRect(c); roi = gray[y:y + bh, x:x + bw]
            texture = float(roi.std()) / 64.0                      # lửa thật có kết cấu / viền không đều
            score = min(1.0, 0.25 + min(0.25, a / area * 4) + min(0.35, flicker * 0.6) + min(0.10, texture))
            boxes.append((int(x / k), int(y / kh), int(bw / k), int(bh / kh), "fire", round(score, 2))); conf = max(conf, score)
        if fire_ratio < 0.004: conf = 0.0
        # khói: vùng xám lớn đang chuyển động
        sm = cv2.bitwise_and(smoke, motion); sm = cv2.morphologyEx(sm, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
        cs, _ = cv2.findContours(sm, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in cs:
            a = cv2.contourArea(c)
            if a < area * 0.04: continue
            x, y, bw, bh = cv2.boundingRect(c); s = min(0.85, 0.40 + a / area)
            boxes.append((int(x / k), int(y / kh), int(bw / k), int(bh / kh), "smoke", round(s, 2))); conf = max(conf, s * 0.9)
        return round(conf, 3), boxes


def annotate(frame, boxes, conf, threshold):
    out = frame.copy()
    for x, y, w, h, label, c in boxes:
        col = (0, 0, 255) if label == "fire" else (0, 165, 255)
        cv2.rectangle(out, (x, y), (x + w, y + h), col, 2); cv2.putText(out, f"{label} {c:.0%}", (x, max(14, y - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.55, col, 2)
    if conf >= threshold:
        cv2.rectangle(out, (0, 0), (out.shape[1] - 1, out.shape[0] - 1), (0, 0, 255), 6)
        cv2.putText(out, "CANH BAO CHAY NO", (14, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 255), 3)
    return out


fire_detector = FireDetector()
