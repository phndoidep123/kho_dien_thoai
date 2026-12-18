"""Fine-tune YOLOv8 phat hien lua/khoi (2 lop: fire, smoke).
Chay (tu thu muc backend): python scripts/train_fire.py --data duong_dan/data.yaml
Yeu cau: pip install ultralytics; bo anh gan nhan dinh dang YOLO (vd. tai tu Roboflow/Kaggle) voi data.yaml:
  train: images/train   val: images/val   nc: 2   names: [fire, smoke]
Ket qua: trained_models/fire_yolov8.pt + in mAP50, mAP50-95, Precision, Recall (dua vao bao cao)."""
import argparse
import shutil
from pathlib import Path

ap = argparse.ArgumentParser()
ap.add_argument("--data", required=True)
ap.add_argument("--epochs", type=int, default=50)
ap.add_argument("--imgsz", type=int, default=640)
ap.add_argument("--base", default="yolov8n.pt")
a = ap.parse_args()

from ultralytics import YOLO

model = YOLO(a.base)
model.train(data=a.data, epochs=a.epochs, imgsz=a.imgsz, project="runs_fire", name="train", exist_ok=True)
m = model.val()
print(f"mAP50={m.box.map50:.3f}  mAP50-95={m.box.map:.3f}  Precision={m.box.mp:.3f}  Recall={m.box.mr:.3f}")
best = Path("runs_fire/train/weights/best.pt")
out = Path(__file__).resolve().parents[1] / "trained_models" / "fire_yolov8.pt"
out.parent.mkdir(exist_ok=True)
shutil.copy(best, out)
print("Da luu", out)
