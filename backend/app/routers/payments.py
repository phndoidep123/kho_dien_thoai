"""Thanh toán trực tuyến. Cổng thanh toán được MÔ PHỎNG (mock) để chạy được khi demo;
khi tích hợp cổng thật chỉ cần thay create_payment_url() và xác thực chữ ký ở /payments/webhook."""
import uuid
from datetime import datetime
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import models, schemas
from ..config import settings
from ..deps import get_db, get_current_user

router = APIRouter(prefix="/api/payments", tags=["Thanh toán"])


def create_payment_url(code: str) -> str:
    return f"{settings.FRONTEND_URL}/pay/{code}"


def apply_payment_result(db: Session, pay: models.Payment, status: str) -> models.Payment:
    """Xử lý kết quả thanh toán (idempotent). Thành công -> kiểm tra lại tồn kho, trừ kho, ghi phiếu xuất OUT."""
    if pay.status in ("SUCCESS", "FAILED", "CANCELLED"):
        return pay
    order = pay.order
    if status != "SUCCESS":
        pay.status = "FAILED"
        db.commit()
        return pay
    ids = [d.variant_id for d in order.items]
    variants = {v.id: v for v in db.scalars(select(models.ProductVariant)
                                            .where(models.ProductVariant.id.in_(ids)).with_for_update())}
    if any(variants[d.variant_id].stock_quantity < d.quantity for d in order.items):
        pay.status = "FAILED"; order.status = "CANCELLED"   # hết hàng giữa chừng -> huỷ, cần hoàn tiền
        db.commit()
        return pay
    for d in order.items:
        v = variants[d.variant_id]
        v.stock_quantity -= d.quantity
        v.last_sold_at = datetime.utcnow()
        db.add(models.InventoryTransaction(variant_id=v.id, user_id=order.customer_id, order_id=order.id,
                                           type="OUT", quantity=d.quantity, method="manual",
                                           note="Bán hàng trực tuyến"))
    pay.status = "SUCCESS"; pay.paid_at = datetime.utcnow()
    order.status = "PAID"
    db.commit()
    return pay


@router.post("", response_model=schemas.PaymentCreated, status_code=201)
def create_payment(body: schemas.PaymentCreate, user: models.User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    order = db.get(models.Order, body.order_id)
    if not order or order.customer_id != user.id:
        raise HTTPException(404, "Không tìm thấy đơn hàng")
    if order.status != "PENDING":
        raise HTTPException(409, "Đơn hàng không ở trạng thái chờ thanh toán")
    for p in order.payments:           # bấm "thanh toán lại" -> huỷ phiên cũ
        if p.status == "PENDING":
            p.status = "CANCELLED"
    pay = models.Payment(order_id=order.id, method=body.method, amount=order.total_amount,
                         transaction_code=uuid.uuid4().hex[:20].upper(), status="PENDING")
    db.add(pay); db.commit(); db.refresh(pay)
    return schemas.PaymentCreated(payment_id=pay.id, transaction_code=pay.transaction_code,
                                  payment_url=create_payment_url(pay.transaction_code), amount=float(pay.amount))


@router.post("/webhook")
def webhook(body: schemas.WebhookIn, x_webhook_secret: str = Header(default=""), db: Session = Depends(get_db)):
    if x_webhook_secret != settings.PAYMENT_WEBHOOK_SECRET:
        raise HTTPException(401, "Sai chữ ký webhook")
    pay = db.scalar(select(models.Payment).where(models.Payment.transaction_code == body.transaction_code))
    if not pay:
        raise HTTPException(404, "Không tìm thấy giao dịch")
    if body.amount is not None and abs(body.amount - float(pay.amount)) > 0.01:
        raise HTTPException(400, "Số tiền không khớp")
    apply_payment_result(db, pay, body.status)
    return {"ok": True, "status": pay.status}


# ---- Cổng thanh toán giả lập (chỉ để demo) ----
@router.get("/mock/{code}")
def mock_info(code: str, db: Session = Depends(get_db)):
    pay = db.scalar(select(models.Payment).where(models.Payment.transaction_code == code))
    if not pay:
        raise HTTPException(404, "Không tìm thấy giao dịch")
    return {"transaction_code": code, "order_id": pay.order_id, "amount": float(pay.amount),
            "method": pay.method, "status": pay.status}


@router.post("/mock/{code}/pay")
def mock_pay(code: str, body: schemas.MockPayIn, db: Session = Depends(get_db)):
    pay = db.scalar(select(models.Payment).where(models.Payment.transaction_code == code))
    if not pay:
        raise HTTPException(404, "Không tìm thấy giao dịch")
    apply_payment_result(db, pay, body.result)
    return {"status": pay.status, "order_status": pay.order.status, "order_id": pay.order_id}
