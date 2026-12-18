"""Huấn luyện lại các mô hình AI ngay từ trang Admin.
Mỗi mô hình chạy ở luồng nền (không chặn máy chủ); mỗi lúc chỉ chạy một mô hình để tránh quá tải CPU.
Kết quả (thời gian, chỉ số đánh giá) lấy qua status_all() để giao diện hiển thị."""
import json
import threading
from datetime import datetime
from ..config import settings

MODEL_DIR, DATASET_DIR = settings.MODEL_DIR, settings.DATASET_DIR
LABELS = {
    "sentiment": ("Phân loại phản ánh (TF-IDF + Naive Bayes)", "Dữ liệu: datasets/synthetic_train.csv · lưu sentiment_model.pkl"),
    "chatbot": ("AI Chatbot – phân loại ý định (TF-IDF + Logistic Regression)", "Dữ liệu: datasets/chatbot_intents.json · lưu chatbot_model.pkl"),
    "forecast": ("Dự báo nhu cầu (Random Forest)", "Dữ liệu: chuỗi bán hàng thật trong CSDL + dữ liệu mô phỏng · lưu forecast_model.pkl"),
    "recommender": ("Gợi ý phụ kiện (Cosine Similarity)", "Dữ liệu: thông số tương thích của biến thể trong CSDL · tính lại bảng product_accessories"),
    "yolov8": ("Phát hiện lửa/khói (YOLOv8)", "Dữ liệu: datasets/fire/data.yaml (ảnh gán nhãn fire, smoke) · lưu fire_yolov8.pt"),
    "faceid": ("Nhận diện khuôn mặt điểm danh (CNN 128 chiều)", "Dữ liệu: datasets/faces/<mã NV>/ảnh · làm mới bộ vector đặc trưng"),
}
_LOCK = threading.Lock()
JOBS = {k: {"state": "idle", "started_at": None, "finished_at": None, "message": "", "summary": "", "metrics": {}} for k in LABELS}


class TrainError(Exception):
    """Lỗi có thể giải thích cho người dùng (thiếu dữ liệu, thiếu thư viện…)."""


def _now(): return datetime.utcnow().isoformat()


def _mtime(p):
    return datetime.utcfromtimestamp(p.stat().st_mtime).isoformat() if p.exists() else None


# ------------------------------------------------------------------ từng mô hình
def train_sentiment():
    import joblib, pandas as pd
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.naive_bayes import MultinomialNB
    from sklearn.pipeline import make_pipeline
    from sklearn.model_selection import train_test_split
    from sklearn.metrics import accuracy_score, precision_recall_fscore_support
    f = DATASET_DIR / "synthetic_train.csv"
    if not f.exists(): raise TrainError("Thiếu tệp dữ liệu datasets/synthetic_train.csv")
    df = pd.read_csv(f).dropna(subset=["sentence", "sentiment"])
    X, y = df["sentence"].astype(str).str.lower(), df["sentiment"]
    build = lambda: make_pipeline(TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True), MultinomialNB())
    Xtr, Xte, ytr, yte = train_test_split(X, y, test_size=0.2, stratify=y, random_state=42)
    pred = build().fit(Xtr, ytr).predict(Xte)
    p, r, f1, _ = precision_recall_fscore_support(yte, pred, average="macro", zero_division=0)
    acc = accuracy_score(yte, pred)
    final = build().fit(X, y)
    MODEL_DIR.mkdir(exist_ok=True); joblib.dump(final, MODEL_DIR / "sentiment_model.pkl")
    from .sentiment import sentiment_service
    sentiment_service.model = None; sentiment_service.load()
    m = {"accuracy": round(acc, 3), "precision": round(p, 3), "recall": round(r, 3), "f1": round(f1, 3), "samples": int(len(X)), "test_samples": int(len(Xte))}
    return m, f"Accuracy {m['accuracy']} · Precision {m['precision']} · Recall {m['recall']} · F1 {m['f1']} (kiểm thử {m['test_samples']}/{m['samples']} câu)"


def train_chatbot():
    import joblib
    from sklearn.feature_extraction.text import TfidfVectorizer
    from sklearn.linear_model import LogisticRegression
    from sklearn.pipeline import make_pipeline
    from sklearn.model_selection import cross_val_score
    f = DATASET_DIR / "chatbot_intents.json"
    if not f.exists(): raise TrainError("Thiếu tệp dữ liệu datasets/chatbot_intents.json")
    data = json.loads(f.read_text("utf-8"))
    X, y = [], []
    for it in data["intents"]:
        for p in it["patterns"]: X.append(p.lower()); y.append(it["tag"])
    model = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True), LogisticRegression(max_iter=2000, C=10))
    cv = float(cross_val_score(model, X, y, cv=3).mean())
    model.fit(X, y)
    MODEL_DIR.mkdir(exist_ok=True); joblib.dump(model, MODEL_DIR / "chatbot_model.pkl")
    from .chatbot import chatbot_service
    chatbot_service.model = None; chatbot_service.load()
    m = {"cv_accuracy": round(cv, 3), "samples": len(X), "intents": len(set(y))}
    return m, f"Độ chính xác kiểm tra chéo 3-fold {m['cv_accuracy']} · {m['samples']} câu mẫu, {m['intents']} ý định"


def train_forecast():
    from ..database import SessionLocal
    from ..routers.forecast import real_series
    from .forecast import forecast_service
    with SessionLocal() as db:
        meta = forecast_service.train(real_series(db))
    mt = meta.get("metrics", {})
    return {"metrics": mt, "series_real": meta.get("series_real"), "samples": meta.get("samples")}, \
        f"Huấn luyện trên {meta.get('samples')} mẫu ({meta.get('series_real', 0)} chuỗi thật) · chỉ số: " + ", ".join(f"{k}={v}" for k, v in list(mt.items())[:4])


def train_recommender():
    from ..database import SessionLocal
    from .recommender import build_accessory_links
    with SessionLocal() as db:
        n = build_accessory_links(db)
    if n == 0: raise TrainError("Chưa có đủ điện thoại và phụ kiện để tính độ tương đồng")
    return {"links": n}, f"Đã tính lại {n} cặp điện thoại – phụ kiện gợi ý"


def train_yolov8():
    from . import fire_detector as fd
    weights, yaml = MODEL_DIR / "fire_yolov8.pt", DATASET_DIR / "fire" / "data.yaml"
    if not yaml.exists():
        if weights.exists():       # chưa có ảnh huấn luyện: chỉ nạp lại trọng số hiện có
            fd.reload_all()
            return {"retrained": False}, "Chưa có bộ ảnh datasets/fire/data.yaml nên chỉ nạp lại trọng số hiện có (chưa huấn luyện mới)"
        raise TrainError("Chưa có bộ ảnh gán nhãn datasets/fire/data.yaml. Tải bộ dữ liệu lửa/khói định dạng YOLO (fire, smoke) vào thư mục này rồi huấn luyện lại")
    try:
        from ultralytics import YOLO
    except Exception:
        raise TrainError("Chưa cài thư viện ultralytics (pip install ultralytics)")
    import shutil
    runs = settings.BASE_DIR if hasattr(settings, "BASE_DIR") else MODEL_DIR.parent
    base = str(weights) if weights.exists() else "yolov8n.pt"      # huấn luyện tiếp từ trọng số cũ nếu có
    model = YOLO(base)
    model.train(data=str(yaml), epochs=30, imgsz=640, project=str(MODEL_DIR.parent / "runs_fire"), name="train", exist_ok=True, verbose=False)
    v = model.val()
    best = MODEL_DIR.parent / "runs_fire" / "train" / "weights" / "best.pt"
    if not best.exists(): raise TrainError("Huấn luyện xong nhưng không tìm thấy trọng số best.pt")
    MODEL_DIR.mkdir(exist_ok=True); shutil.copy(best, weights)
    fd.reload_all()
    m = {"map50": round(float(v.box.map50), 3), "map": round(float(v.box.map), 3), "precision": round(float(v.box.mp), 3), "recall": round(float(v.box.mr), 3)}
    return m, f"mAP50 {m['map50']} · mAP50-95 {m['map']} · Precision {m['precision']} · Recall {m['recall']}"


def train_faceid():
    from ..routers import attendance as att
    faces = att.FACES_DIR
    import os
    if not os.path.isdir(faces): raise TrainError("Chưa có thư mục datasets/faces")
    folders = [d for d in sorted(os.listdir(faces)) if os.path.isdir(os.path.join(faces, d))]
    imgs = [(d, fn) for d in folders for fn in os.listdir(os.path.join(faces, d)) if fn.lower().endswith((".png", ".jpg", ".jpeg"))]
    if not imgs: raise TrainError("Không có ảnh khuôn mặt nào trong datasets/faces")
    if att.face_recognition is None:
        return {"employees": len(folders), "images": len(imgs), "mode": "orb"}, f"Chưa cài face_recognition nên hệ thống dùng ORB (không cần huấn luyện). Dữ liệu hiện có: {len(folders)} nhân viên, {len(imgs)} ảnh"
    att._enc_cache.clear(); ok, bad = 0, []
    for d, fn in imgs:
        path = os.path.join(faces, d, fn)
        try:
            e = att.face_recognition.face_encodings(att.face_recognition.load_image_file(path))
        except Exception:
            e = []
        att._enc_cache[path] = e[0] if e else None
        if e: ok += 1
        else: bad.append(f"{d}/{fn}")
    m = {"employees": len(folders), "images": len(imgs), "encoded": ok, "no_face": bad[:10], "mode": "cnn"}
    return m, f"Đã trích xuất vector 128 chiều cho {ok}/{len(imgs)} ảnh của {len(folders)} nhân viên" + (f" · {len(bad)} ảnh không thấy khuôn mặt" if bad else "")


RUNNERS = {"sentiment": train_sentiment, "chatbot": train_chatbot, "forecast": train_forecast,
           "recommender": train_recommender, "yolov8": train_yolov8, "faceid": train_faceid}


# ------------------------------------------------------------------ điều phối
def _run(key):
    j = JOBS[key]
    try:
        metrics, summary = RUNNERS[key]()
        j.update(state="done", message="Huấn luyện thành công", summary=summary, metrics=metrics)
    except TrainError as e:
        j.update(state="error", message=str(e), summary="", metrics={})
    except Exception as e:
        j.update(state="error", message=f"Lỗi khi huấn luyện: {e}", summary="", metrics={})
    j["finished_at"] = _now()


def start(key: str, user_id: int | None = None) -> dict:
    if key not in RUNNERS: raise KeyError(key)
    with _LOCK:
        running = next((k for k, j in JOBS.items() if j["state"] == "running"), None)
        if running: raise RuntimeError(f"Đang huấn luyện «{LABELS[running][0]}», vui lòng chờ hoàn tất")
        JOBS[key].update(state="running", started_at=_now(), finished_at=None, message="Đang huấn luyện…", summary="", metrics={})
    threading.Thread(target=_run, args=(key,), daemon=True).start()
    return {"key": key, **JOBS[key]}


def _last_trained(key):
    if key == "forecast":
        try: return json.loads((MODEL_DIR / "forecast_meta.json").read_text("utf-8")).get("trained_at")
        except Exception: return _mtime(MODEL_DIR / "forecast_model.pkl")
    f = {"sentiment": "sentiment_model.pkl", "chatbot": "chatbot_model.pkl", "yolov8": "fire_yolov8.pt"}.get(key)
    return _mtime(MODEL_DIR / f) if f else None


def status_all() -> list[dict]:
    out = []
    for k, (label, desc) in LABELS.items():
        j = JOBS[k]
        out.append({"key": k, "label": label, "description": desc, "last_trained": j["finished_at"] if j["state"] == "done" else _last_trained(k), **j})
    return out
