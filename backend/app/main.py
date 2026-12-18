from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from .config import settings
from .database import Base, engine
from . import models  # noqa: F401  (đăng ký bảng)
from .ai.sentiment import sentiment_service
from .ai.chatbot import chatbot_service
from .routers import auth, products, orders, payments, feedbacks, chatbot, attendance, ws, warehouse_search, inventory, schedules, payroll, shipper, admin, alerts, site, forecast, camera


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)       # tuần 6: tạo bảng trực tiếp; tuần sau chuyển sang Alembic migration
    print("Sentiment model:", "OK" if sentiment_service.load() else "THIẾU trained_models/sentiment_model.pkl")
    print("Chatbot model:", "OK" if chatbot_service.load() else "THIẾU - chạy python train_chatbot.py")
    try:
        from .seed_schedules import run as _seed_schedules
        _seed_schedules(only_if_empty=True)
    except Exception as e:
        print("Bỏ qua lịch mẫu:", e)
    try:
        from .seed_images import run as _seed_images
        _seed_images()
    except Exception as e:
        print("Bỏ qua ảnh mẫu:", e)
    import asyncio, os
    from .ai.camera_monitor import camera_monitor
    camera_monitor.set_loop(asyncio.get_running_loop())
    if os.getenv("CAMERA_AUTOSTART", "1") == "1":
        camera_monitor.start()
    try:
        from .routers.forecast import forecast_service as _fs; _fs.ensure()
    except Exception as e:
        print("Bỏ qua nạp mô hình dự báo:", e)
    yield
    camera_monitor.stop()


app = FastAPI(title="Hệ thống quản lý kho điện thoại tích hợp AI", version="0.6.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

# Đăng ký các router thông thường
for r in (auth.router, products.router, orders.router, payments.router, feedbacks.router, chatbot.router, attendance.router, warehouse_search.router, ws.router, inventory.router, schedules.router, payroll.router, shipper.router, admin.router, site.router, forecast.router, camera.router):
    app.include_router(r)

# Đăng ký alerts router với tiền tố /api để khớp chính xác với /api/alerts từ frontend
app.include_router(alerts.router, prefix="/api")

# Đăng ký riêng stream_router không bị chặn token 401 để camera stream hoạt động mượt mà
from .routers.camera import stream_router   # xác thực bằng ?token=
app.include_router(stream_router)


from .routers.admin import UPLOAD_DIR
app.mount("/uploads", StaticFiles(directory=UPLOAD_DIR), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok"}