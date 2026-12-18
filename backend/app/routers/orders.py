from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import models, schemas
from ..deps import get_db, get_current_user
from ..serializers import order_out
from .payments import apply_payment_result
import uuid

router = APIRouter(prefix="/api", tags=["Đơn hàng"])


def _get_order_for(db: Session, order_id: int, user: models.User) -> models.Order:
    o = db.get(models.Order, order_id)
    if not o:
        raise HTTPException(404, "Không tìm thấy đơn hàng")
    role = user.role.name
    allowed = (role == "admin" or o.customer_id == user.id or (role == "shipper" and o.shipper_id == user.id))
    if not allowed:  # Khách chỉ truy cập dữ liệu của chính mình
        raise HTTPException(403, "Bạn không có quyền xem đơn hàng này")
    return o


@router.post("/orders", response_model=schemas.OrderOut, status_code=201)
def create_order(body: schemas.OrderCreate, user: models.User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    if user.role.name != "customer":
        raise HTTPException(403, "Chỉ khách hàng mới được tạo đơn")
    # gộp các dòng trùng biến thể
    qty: dict[int, int] = {}
    for it in body.items:
        qty[it.variant_id] = qty.get(it.variant_id, 0) + it.quantity
    variants = {v.id: v for v in db.scalars(select(models.ProductVariant)
                                            .where(models.ProductVariant.id.in_(qty)).with_for_update())}
    problems = []
    for vid, n in qty.items():
        v = variants.get(vid)
        if not v or not v.product.is_active:
            problems.append({"variant_id": vid, "reason": "Sản phẩm không tồn tại"})
        elif v.stock_quantity < n:  # alt [Không đủ hàng] -> 409
            problems.append({"variant_id": vid, "reason": f"{v.product.name}: chỉ còn {v.stock_quantity}",
                             "available": v.stock_quantity})
    if problems:
        raise HTTPException(409, {"message": "Hết hàng hoặc không đủ số lượng", "items": problems})
    order = models.Order(customer_id=user.id, shipping_address=body.shipping_address.strip(), status="PENDING")
    total = 0.0
    for vid, n in qty.items():
        price = float(variants[vid].final_price)  # luôn lấy giá từ CSDL, không tin giá từ client
        order.items.append(models.OrderDetail(variant_id=vid, quantity=n, unit_price=price))
        total += price * n
    order.total_amount = total
    db.add(order); db.flush()
    # Thanh toán xác nhận ngay khi đặt hàng (không qua trang cổng thanh toán): ghi Payment, trừ kho, đơn -> PAID
    pay = models.Payment(order_id=order.id, method="ONLINE", amount=order.total_amount,
                         transaction_code=uuid.uuid4().hex[:20].upper(), status="PENDING")
    db.add(pay); db.commit(); db.refresh(pay)
    apply_payment_result(db, pay, "SUCCESS")
    db.refresh(order)
    if order.status != "PAID":
        raise HTTPException(409, "Hết hàng hoặc không đủ số lượng")
    return order_out(order)


@router.get("/orders", response_model=list[schemas.OrderOut])
def my_orders(user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(models.Order).order_by(models.Order.id.desc())
    role = user.role.name
    if role == "customer":
        stmt = stmt.where(models.Order.customer_id == user.id)
    elif role == "shipper":
        stmt = stmt.where(models.Order.shipper_id == user.id)
    elif role != "admin":
        raise HTTPException(403, "Không có quyền")
    return [order_out(o) for o in db.scalars(stmt).unique().all()]


@router.get("/orders/{order_id}", response_model=schemas.OrderOut)
def order_detail(order_id: int, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    return order_out(_get_order_for(db, order_id, user))


@router.post("/orders/{order_id}/cancel", response_model=schemas.OrderOut)
def cancel_order(order_id: int, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    o = _get_order_for(db, order_id, user)
    if o.customer_id != user.id or o.status != "PENDING":
        raise HTTPException(409, "Chỉ huỷ được đơn của bạn khi chưa thanh toán")
    o.status = "CANCELLED"
    for p in o.payments:
        if p.status == "PENDING":
            p.status = "CANCELLED"
    db.commit(); db.refresh(o)
    return order_out(o)


@router.get("/orders/{order_id}/tracking", response_model=schemas.TrackingOut)
def order_tracking(order_id: int, user: models.User = Depends(get_current_user), db: Session = Depends(get_db)):
    o = _get_order_for(db, order_id, user)
    pts = db.scalars(select(models.ShipmentTracking).where(models.ShipmentTracking.order_id == order_id)
                     .order_by(models.ShipmentTracking.recorded_at.desc()).limit(50)).all()
    history = [schemas.TrackPoint(lat=p.lat, lng=p.lng, recorded_at=p.recorded_at) for p in reversed(pts)]
    return schemas.TrackingOut(order_id=o.id, status=o.status,
                               shipper_name=o.shipper.full_name if o.shipper else None,
                               shipper_phone=o.shipper.phone if o.shipper else None,
                               shipper_plate=o.shipper.vehicle_plate if o.shipper else None,
                               last=history[-1] if history else None, history=history)
