"""AD-11/AD-12: Dự báo nhu cầu (Random Forest) & hàng tồn lâu. Chỉ Admin."""
import math
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Optional

import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from ..ai.forecast import forecast_service
from ..deps import get_db, require_roles

router = APIRouter(prefix="/api/admin/forecast", tags=["Dự báo & tồn kho"], dependencies=[Depends(require_roles("admin"))])
PAID = ("PAID", "PREPARING", "SHIPPING", "DELIVERED")
HIST_DAYS = 120


def _today() -> date:
    return (datetime.utcnow() + timedelta(hours=7)).date()


def _daily_sales(db: Session, days: int = HIST_DAYS) -> dict[int, np.ndarray]:
    """{variant_id: mảng doanh số theo ngày, phần tử cuối = hôm nay}."""
    today = _today(); since = datetime.combine(today - timedelta(days=days - 1), datetime.min.time())
    rows = db.execute(select(m.OrderDetail.variant_id, m.Order.created_at, m.OrderDetail.quantity)
                      .join(m.Order, m.Order.id == m.OrderDetail.order_id)
                      .where(m.Order.status.in_(PAID), m.Order.created_at >= since)).all()
    out: dict[int, np.ndarray] = defaultdict(lambda: np.zeros(days))
    for vid, ts, q in rows:
        idx = days - 1 - (today - ts.date()).days
        if 0 <= idx < days: out[vid][idx] += q
    return out


def real_series(db: Session):
    """Chuỗi doanh số thật để trộn vào dữ liệu huấn luyện: [(ser, promo, price, start)]."""
    today = _today(); start = today - timedelta(days=HIST_DAYS - 1); res = []
    prices = {v.id: (float(v.sale_price), v.product.discount_percent) for v in db.scalars(select(m.ProductVariant)).unique()}
    for vid, ser in _daily_sales(db).items():
        p, d = prices.get(vid, (1e6, 0)); res.append((ser, np.full(len(ser), float(d)), p, start))
    return res


def _classify(stock: int, thr: int, f7: float, f30: float):
##///////////////////////////////////////////
    daily = f30 / 30.0
    cover = None if daily < 0.01 else stock / daily
    need = max(0, math.ceil(f30 + thr - stock))
    if stock <= thr or (cover is not None and cover < 7):
        st = "CRITICAL"
    elif cover is not None and cover < 14:
        st = "WARNING"
    elif cover is None or cover > 120:
        st = "OVERSTOCK" if stock > 3 * max(thr, 1) else "OK"
    else:
        st = "OK"
    return st, cover, need


def _compute(db: Session, only: Optional[int] = None):
    sales = _daily_sales(db); today = _today(); items = []
    q = select(m.ProductVariant)
    if only: q = q.where(m.ProductVariant.id == only)
    for v in db.scalars(q).unique():
        hist = sales.get(v.id, np.zeros(HIST_DAYS))
##///////////////////////////////////////////
        p = forecast_service.predict(hist, today, float(v.product.discount_percent), float(v.sale_price))
        st, cover, need = _classify(v.stock_quantity, v.min_threshold, p[7]["mean"], p[30]["mean"])
        items.append({"variant_id": v.id, "product_id": v.product_id, "sku": v.sku, "product": v.product.name,
                      "color": v.color, "stock": v.stock_quantity, "threshold": v.min_threshold,
                      "sold_28d": int(hist[-28:].sum()), "sold_7d": int(hist[-7:].sum()),
                      "forecast_7d": round(p[7]["mean"], 1), "forecast_7d_low": round(p[7]["low"], 1), "forecast_7d_high": round(p[7]["high"], 1),
                      "forecast_30d": round(p[30]["mean"], 1), "forecast_30d_low": round(p[30]["low"], 1), "forecast_30d_high": round(p[30]["high"], 1),
                      "days_of_cover": None if cover is None else round(cover, 1), "reorder_qty": need, "status": st})
    return items


@router.get("")
def list_forecast(q: str = "", status: str = "", page: int = Query(1, ge=1), size: int = Query(15, ge=1, le=100), db: Session = Depends(get_db)):
    items = _compute(db)
    counts = {k: sum(1 for i in items if i["status"] == k) for k in ("CRITICAL", "WARNING", "OK", "OVERSTOCK")}
    if q: items = [i for i in items if q.lower() in (i["sku"] + " " + i["product"]).lower()]
    if status: items = [i for i in items if i["status"] == status]
    order = {"CRITICAL": 0, "WARNING": 1, "OVERSTOCK": 2, "OK": 3}
    items.sort(key=lambda i: (order[i["status"]], i["days_of_cover"] if i["days_of_cover"] is not None else 1e9))
    total = len(items)
    forecast_service.ensure()
    return {"items": items[(page - 1) * size: page * size], "total": total, "page": page, "size": size, "counts": counts,
            "model": forecast_service.meta}


@router.get("/slow-stock")
def slow_stock(days: int = Query(30, ge=7, le=365), db: Session = Depends(get_db)):
    """Hàng tồn lâu: còn tồn nhưng không bán được trong ≥ `days` ngày. Gợi ý giảm giá theo số ngày."""
    now = datetime.utcnow(); out = []
    for v in db.scalars(select(m.ProductVariant).where(m.ProductVariant.stock_quantity > 0)).unique():
        since = (now - v.last_sold_at).days if v.last_sold_at else 999
        if since < days: continue
        sug = 30 if since >= 90 else 20 if since >= 60 else 10
        out.append({"variant_id": v.id, "product_id": v.product_id, "sku": v.sku, "product": v.product.name, "color": v.color,
                    "stock": v.stock_quantity, "days_since_sold": since, "never_sold": v.last_sold_at is None,
                    "locked_value": round(float(v.import_price) * v.stock_quantity), "current_discount": v.product.discount_percent,
                    "suggested_discount": sug})
    out.sort(key=lambda i: -i["days_since_sold"])
    return {"items": out, "total": len(out), "locked_value": sum(i["locked_value"] for i in out), "days": days}


@router.get("/model")
def model_info():
    forecast_service.ensure(); return forecast_service.meta


@router.post("/retrain")
def retrain(db: Session = Depends(get_db)):
    return forecast_service.train(real_series(db))


@router.get("/variant/{vid}")
def variant_detail(vid: int, db: Session = Depends(get_db)):
    """Lịch sử 60 ngày + đường dự báo 30 ngày tới (phân bổ theo hệ số thứ trong tuần của chính biến thể)."""
    it = _compute(db, vid)
    if not it: raise HTTPException(404, "Không tìm thấy biến thể")
    it = it[0]; hist = _daily_sales(db).get(vid, np.zeros(HIST_DAYS)); today = _today()
    w = np.ones(7)
    for k in range(7):
        vals = [hist[i] for i in range(len(hist)) if (today - timedelta(days=len(hist) - 1 - i)).weekday() == k]
        w[k] = (np.mean(vals) + 0.1) if vals else 1.0
    w = w / w.mean()
    fut = [{"date": (today + timedelta(days=i + 1)).isoformat(), "value": round(it["forecast_30d"] / 30 * w[(today + timedelta(days=i + 1)).weekday()], 2)} for i in range(30)]
    past = [{"date": (today - timedelta(days=59 - i)).isoformat(), "value": float(hist[-60:][i])} for i in range(60)]
    return {**it, "history": past, "forecast": fut}


@router.post("/run")
def run_forecast(db: Session = Depends(get_db)):
    """Chạy dự báo cho mọi biến thể, tạo / cập nhật cảnh báo LOW_STOCK và SLOW_MOVING (hiển thị ở Phản ánh & Dịch vụ AI)."""
    items = _compute(db); made = upd = 0
    def upsert(atype, vid, sev, msg, action, demand):
        nonlocal made, upd
        a = db.scalar(select(m.SystemAlert).where(m.SystemAlert.alert_type == atype, m.SystemAlert.variant_id == vid, m.SystemAlert.status == "NEW"))
        if a: a.message, a.suggested_action, a.predicted_demand, a.severity = msg, action, demand, sev; upd += 1
        else: db.add(m.SystemAlert(alert_type=atype, variant_id=vid, severity=sev, message=msg, suggested_action=action, predicted_demand=demand, status="NEW")); made += 1
    for i in items:
        if i["status"] in ("CRITICAL", "WARNING"):
            cover = "—" if i["days_of_cover"] is None else f"{i['days_of_cover']:.0f} ngày"
            upsert("LOW_STOCK", i["variant_id"], "HIGH" if i["status"] == "CRITICAL" else "MEDIUM",
                   f"{i['sku']} – {i['product']}: tồn {i['stock']}, dự báo bán {i['forecast_30d']:.0f} trong 30 ngày (đủ {cover}).",
                   f"Nhập thêm khoảng {i['reorder_qty']} sản phẩm.", i["forecast_30d"])
    for s in slow_stock(30, db)["items"]:
        upsert("SLOW_MOVING", s["variant_id"], "LOW", f"{s['sku']} – {s['product']}: {s['stock']} sp không bán được {s['days_since_sold']} ngày.",
               f"Giảm giá {s['suggested_discount']}% để kích cầu.", None)
    db.commit()
    return {"variants": len(items), "created": made, "updated": upd}
