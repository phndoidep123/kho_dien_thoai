"""Huấn luyện mô hình Random Forest dự báo nhu cầu. Chạy: python scripts/train_forecast.py  (từ thư mục backend)"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.database import SessionLocal
from app.routers.forecast import real_series
from app.ai.forecast import forecast_service

with SessionLocal() as db:
    meta = forecast_service.train(real_series(db))
print("Đã lưu trained_models/forecast_model.pkl")
for k, v in meta["metrics"].items(): print(k, v)
print("Đặc trưng quan trọng nhất:", meta["importances"][:4])
