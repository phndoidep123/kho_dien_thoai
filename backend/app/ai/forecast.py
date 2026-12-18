"""Dự báo nhu cầu bán hàng bằng Random Forest (scikit-learn).

Mô hình học từ chuỗi doanh số theo ngày của từng biến thể: với mỗi "cửa sổ" 28 ngày quá khứ, dự đoán tổng số lượng
bán ra trong 7 ngày và 30 ngày tiếp theo. Khoảng tin cậy (p10–p90) lấy từ phân bố dự đoán của từng cây trong rừng.
Dữ liệu huấn luyện = doanh số thật trong DB (nếu đủ) + dữ liệu mô phỏng có mùa vụ / khuyến mãi để mô hình tổng quát hoá.
"""
from __future__ import annotations
import json, math
from datetime import date, datetime, timedelta
from threading import Lock

import joblib
import numpy as np

from ..config import settings

FEATURES = ["s7", "s14", "s28", "ratio7_28", "max14", "days_since_sale", "active_days28", "month", "dow", "discount", "log_price"]
HORIZONS = (7, 30)
MODEL_PATH = settings.MODEL_DIR / "forecast_model.pkl"
META_PATH = settings.MODEL_DIR / "forecast_meta.json"


# ---------------------------------------------------------------- đặc trưng
def make_features(hist: np.ndarray, end_day: date, discount: float, price: float) -> list[float]:
    """hist: doanh số 28 ngày gần nhất (cũ → mới), end_day = ngày cuối cùng của cửa sổ."""
    h = np.asarray(hist, dtype=float)[-28:]
    if len(h) < 28:
        h = np.concatenate([np.zeros(28 - len(h)), h])
    s7, s14, s28 = h[-7:].sum(), h[-14:].sum(), h.sum()
    nz = np.nonzero(h)[0]
    since = 28 if len(nz) == 0 else 27 - nz[-1]
    ratio = (s7 / 7) / (s28 / 28 + 0.05)
    nxt = end_day + timedelta(days=1)
    return [s7, s14, s28, ratio, h[-14:].max(), since, float((h > 0).sum()), nxt.month, nxt.weekday(), discount, math.log10(max(price, 1))]


def _base(X, h: int):
    """Đường cơ sở: doanh số trung bình 28 ngày × số ngày dự báo (cột s28 = chỉ số 2)."""
    return np.asarray(X)[:, 2] / 28.0 * h


# ---------------------------------------------------------------- dữ liệu mô phỏng
def synth_series(rng: np.random.Generator, days: int = 420):
    base = rng.uniform(0.15, 7.0)
    price = float(rng.choice([2e5, 5e5, 2e6, 6e6, 1.2e7, 2.5e7, 3.2e7]))
    elastic = 0.6 if price < 1e6 else 0.9
    start = date(2025, 1, 1)
    dow_w = np.array([0.9, 0.9, 0.95, 1.0, 1.1, 1.25, 1.2]) * rng.uniform(0.9, 1.1, 7)
    month_w = np.array([1.15, 1.0, 0.9, 0.9, 0.95, 1.0, 0.95, 1.0, 1.05, 1.1, 1.35, 1.4])   # Tết, 11.11, Black Friday
    trend = rng.uniform(-0.0012, 0.0018)
    promo = np.zeros(days)
    for _ in range(rng.integers(0, 6)):
        s = int(rng.integers(0, days - 10)); promo[s:s + int(rng.integers(3, 14))] = rng.choice([5, 10, 15, 20, 30])
    ser = np.zeros(days)
    for i in range(days):
        d = start + timedelta(days=i)
        lam = base * dow_w[d.weekday()] * month_w[d.month - 1] * (1 + trend * i) * (1 + elastic * promo[i] / 10)
        ser[i] = rng.poisson(max(lam, 0.0))
    return ser, promo, price, start


def _windows(ser, promo, price, start, step=3):
    X, Y = [], []
    for t in range(28, len(ser) - 30, step):
        d_end = start + timedelta(days=t - 1)
        X.append(make_features(ser[t - 28:t], d_end, float(promo[t - 1]), price))
        Y.append([ser[t:t + 7].sum(), ser[t:t + 30].sum()])
    return X, Y


# ---------------------------------------------------------------- dịch vụ
class ForecastService:
    def __init__(self):
        self.models: dict | None = None
        self.meta: dict = {}
        self._lock = Lock()

    def load(self) -> bool:
        if MODEL_PATH.exists():
            self.models = joblib.load(MODEL_PATH)
            if META_PATH.exists():
                self.meta = json.loads(META_PATH.read_text("utf-8"))
            return True
        return False

    def ensure(self):
        if self.models is None and not self.load():
            self.train()

    def train(self, real_series: list | None = None, n_synth: int = 260, seed: int = 42) -> dict:
        """real_series: [(ser, promo, price, start_date)] lấy từ DB (có thể rỗng)."""
        from sklearn.ensemble import RandomForestRegressor
        from sklearn.metrics import mean_absolute_error, r2_score, mean_squared_error
        rng = np.random.default_rng(seed)
        groups = [synth_series(rng) for _ in range(n_synth)]
        n_real = 0
        for s in real_series or []:
            if len(s[0]) >= 60 and np.sum(s[0]) > 0:
                groups.append(s); n_real += 1
        # chia theo THỨ TỰ THỜI GIAN trong từng chuỗi: 80% đầu huấn luyện, 20% cuối kiểm tra (cách 30 ngày để không rò rỉ nhãn)
        def stack_time(part):
            X, Y = [], []
            for g in groups:
                a, b = _windows(*g)
                n = len(a); cut_i = int(n * 0.8); gap = 10   # step=3 -> 10 cửa sổ ~ 30 ngày
                sl = slice(0, max(cut_i - gap, 0)) if part == "train" else slice(cut_i, n)
                X += a[sl]; Y += b[sl]
            return np.array(X), np.array(Y)

        def stack(ids):
            X, Y = [], []
            for i in ids:
                a, b = _windows(*groups[i]); X += a; Y += b
            return np.array(X), np.array(Y)

        Xtr, Ytr = stack_time("train"); Xte, Yte = stack_time("test")
        models, metrics = {}, {}
        for k, h in enumerate(HORIZONS):
            rf = RandomForestRegressor(n_estimators=120, max_depth=14, min_samples_leaf=3, n_jobs=-1, random_state=seed)
            rf.fit(Xtr, Ytr[:, k] - _base(Xtr, h))
            pred = np.maximum(rf.predict(Xte) + _base(Xte, h), 0)
            metrics[f"h{h}"] = {"mae": round(float(mean_absolute_error(Yte[:, k], pred)), 3), "rmse": round(float(mean_squared_error(Yte[:, k], pred) ** 0.5), 3), "r2": round(float(r2_score(Yte[:, k], pred)), 3),
                                "baseline_mae": round(float(mean_absolute_error(Yte[:, k], Xte[:, 2] / 28 * h)), 3)}   # đường cơ sở: TB 28 ngày
            models[h] = rf
        # huấn luyện lại trên toàn bộ dữ liệu cho bản cuối
        Xall, Yall = stack(range(len(groups)))
        for k, h in enumerate(HORIZONS):
            models[h].fit(Xall, Yall[:, k] - _base(Xall, h))
        imp = sorted(zip(FEATURES, models[30].feature_importances_), key=lambda x: -x[1])
        meta = {"trained_at": datetime.utcnow().isoformat(), "algorithm": "RandomForestRegressor (120 cây, depth 14)",
                "samples": int(len(Xall)), "series_synthetic": n_synth, "series_real": n_real, "metrics": metrics,
                "importances": [{"feature": f, "value": round(float(v), 4)} for f, v in imp]}
        with self._lock:
            self.models, self.meta = models, meta
            joblib.dump(models, MODEL_PATH); META_PATH.write_text(json.dumps(meta, ensure_ascii=False, indent=2), "utf-8")
        return meta

    def predict(self, hist, end_day: date, discount: float, price: float) -> dict:
        self.ensure()
        x = np.array([make_features(hist, end_day, discount, price)])
        out = {}
        for h in HORIZONS:
            rf = self.models[h]
            base = float(_base(x, h)[0])
            per_tree = np.array([t.predict(x)[0] for t in rf.estimators_]) + base
            out[h] = {"mean": float(max(per_tree.mean(), 0)), "low": float(max(np.percentile(per_tree, 10), 0)), "high": float(np.percentile(per_tree, 90))}
        return out


forecast_service = ForecastService()
