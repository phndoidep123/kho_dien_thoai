"""Phân hệ Shipper: danh sách đơn, nhận đơn, gửi vị trí GPS, xác nhận đã giao.
Vị trí realtime đi qua WebSocket /ws/shipper/{order_id} (đã có ở ws.py); các API REST ở đây là phần quản lý đơn
và đường dự phòng (POST /location) khi WebSocket bị chặn."""
from datetime import datetime, date
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from .. import models
from ..database import SessionLocal
from ..deps import get_db, require_roles
from ..ws_manager import manager, tracking_room

router = APIRouter(prefix="/api/shipper", tags=["Shipper"])
shipper_only = require_roles("shipper")
AVAILABLE = ("PENDING", "PAID", "PREPARING")      # Cho phép nhận đơn ở các trạng thái này


class ShipperItem(BaseModel):
    name: str
    color: str | None
    quantity: int


class ShipperOrder(BaseModel):
    id: int
    status: str
    total_amount: float
    shipping_address: str
    created_at: datetime
    customer_name: str
    customer_phone: str | None
    paid: bool
    items: list[ShipperItem]


class LocationIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


def _out(o: models.Order) -> ShipperOrder:
    return ShipperOrder(
        id=o.id, status=o.status, total_amount=float(o.total_amount), shipping_address=o.shipping_address,
        created_at=o.created_at, customer_name=o.customer.full_name, customer_phone=o.customer.phone,
        paid=any(p.status == "SUCCESS" for p in o.payments),
        items=[ShipperItem(name=d.variant.product.name, color=d.variant.color, quantity=d.quantity) for d in o.items])


@router.get("/orders/available", response_model=list[ShipperOrder])
def available_orders(user: models.User = Depends(shipper_only), db: Session = Depends(get_db)):
    stmt = (select(models.Order).where(models.Order.shipper_id.is_(None), models.Order.status.in_(AVAILABLE))
            .order_by(models.Order.id))
    return [_out(o) for o in db.scalars(stmt).unique().all()]


@router.get("/orders/mine", response_model=list[ShipperOrder])
def my_orders(state: str = "active", user: models.User = Depends(shipper_only), db: Session = Depends(get_db)):
    """state=active → đang giao; state=done → đã giao (50 đơn gần nhất)."""
    st = ("SHIPPING",) if state == "active" else ("DELIVERED",)
    stmt = (select(models.Order).where(models.Order.shipper_id == user.id, models.Order.status.in_(st))
            .order_by(models.Order.id.desc()).limit(50))
    return [_out(o) for o in db.scalars(stmt).unique().all()]


@router.get("/stats")
def stats(user: models.User = Depends(shipper_only), db: Session = Depends(get_db)):
    base = select(func.count(models.Order.id)).where(models.Order.shipper_id == user.id)
    start = datetime.combine(date.today(), datetime.min.time())
    return {
        "available": db.scalar(select(func.count(models.Order.id)).where(
            models.Order.shipper_id.is_(None), models.Order.status.in_(AVAILABLE))) or 0,
        "active": db.scalar(base.where(models.Order.status == "SHIPPING")) or 0,
        "delivered_total": db.scalar(base.where(models.Order.status == "DELIVERED")) or 0,
        "delivered_today": db.scalar(base.where(models.Order.status == "DELIVERED",
                                                models.Order.created_at >= start)) or 0,
    }


def _accept(order_id: int, shipper_id: int) -> ShipperOrder:
    with SessionLocal() as db:
        # Bỏ .with_for_update() để tương thích tốt với SQLite và PostgreSQL
        o = db.scalar(select(models.Order).where(models.Order.id == order_id))
        if not o:
            raise HTTPException(404, "Không tìm thấy đơn hàng")
        if o.shipper_id is not None:
            raise HTTPException(409, "Đơn này đã có shipper khác nhận")
        if o.status not in AVAILABLE:
            raise HTTPException(409, f"Đơn hàng đang ở trạng thái {o.status}, chưa sẵn sàng giao")
        
        o.shipper_id = shipper_id
        o.status = "SHIPPING"
        db.commit()
        db.refresh(o)
        return _out(o)


@router.post("/orders/{order_id}/accept", response_model=ShipperOrder)
async def accept(order_id: int, user: models.User = Depends(shipper_only)):
    out = await run_in_threadpool(_accept, order_id, user.id)
    try:
        await manager.broadcast(tracking_room(order_id), {"type": "STATUS", "status": "SHIPPING"})
    except Exception as e:
        # Bắt lỗi WebSocket để không làm gián đoạn luồng nhận đơn của shipper
        print(f"WebSocket broadcast error: {e}")
    return out

def _owned_shipping(db: Session, order_id: int, shipper_id: int) -> models.Order:
    o = db.get(models.Order, order_id)
    if not o or o.shipper_id != shipper_id:
        raise HTTPException(404, "Không tìm thấy đơn của bạn")
    if o.status != "SHIPPING":
        raise HTTPException(409, "Đơn không ở trạng thái đang giao")
    return o


def _save_location(order_id: int, shipper_id: int, lat: float, lng: float):
    with SessionLocal() as db:
        _owned_shipping(db, order_id, shipper_id)
        db.add(models.ShipmentTracking(order_id=order_id, shipper_id=shipper_id, lat=lat, lng=lng))
        db.commit()


@router.post("/orders/{order_id}/location", status_code=204)
async def post_location(order_id: int, body: LocationIn, user: models.User = Depends(shipper_only)):
    await run_in_threadpool(_save_location, order_id, user.id, body.lat, body.lng)
    await manager.broadcast(tracking_room(order_id), {"type": "POSITION", "lat": body.lat, "lng": body.lng,
                                                    "ts": datetime.utcnow().timestamp()})


def _deliver(order_id: int, shipper_id: int) -> ShipperOrder:
    with SessionLocal() as db:
        o = _owned_shipping(db, order_id, shipper_id)
        o.status = "DELIVERED"
        db.commit()
        db.refresh(o)
        return _out(o)


@router.post("/orders/{order_id}/deliver", response_model=ShipperOrder)
async def deliver(order_id: int, user: models.User = Depends(shipper_only)):
    out = await run_in_threadpool(_deliver, order_id, user.id)
    await manager.broadcast(tracking_room(order_id), {"type": "STATUS", "status": "DELIVERED"})
    return out
