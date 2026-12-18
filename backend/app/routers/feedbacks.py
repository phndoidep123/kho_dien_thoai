import anyio
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, func
from sqlalchemy.orm import Session
from .. import models, schemas
from ..ai.sentiment import sentiment_service
from ..deps import get_db, get_current_user, require_roles
from ..ws_manager import manager, ADMIN_ROOM
from .. import ai_config

router = APIRouter(prefix="/api", tags=["Phản hồi & Sentiment"])


@router.post("/feedbacks", response_model=schemas.FeedbackOut, status_code=201)
def create_feedback(
    body: schemas.FeedbackIn,
    user: models.User = Depends(require_roles("customer")),
    db: Session = Depends(get_db),
):
    product_id = body.product_id

    if body.order_id is not None:
        o = db.get(models.Order, body.order_id)
        if not o or o.customer_id != user.id:
            raise HTTPException(404, "Không tìm thấy đơn hàng")
        # Tự lấy product_id từ đơn hàng nếu frontend chưa truyền đúng
        if body.target_type == "product" and not product_id and o.items:
            product_id = o.items[0].variant.product_id

    # 1. Chặn đánh giá trùng sản phẩm (Mỗi tài khoản chỉ được đánh giá 1 lần / sản phẩm)
    if body.target_type == "product" and product_id:
        existing_fb = db.scalars(
            select(models.Feedback).where(
                models.Feedback.customer_id == user.id,
                models.Feedback.product_id == product_id,
                models.Feedback.target_type == "product",
            )
        ).first()
        if existing_fb:
            raise HTTPException(400, "Bạn đã đánh giá sản phẩm này rồi. Mỗi tài khoản chỉ được đánh giá 1 lần!")

    # 2. Chặn đánh giá trùng Dịch vụ / Shipper trên cùng 1 đơn hàng
    if body.target_type in ("service", "shipper") and body.order_id is not None:
        existing_order_fb = db.scalars(
            select(models.Feedback).where(
                models.Feedback.customer_id == user.id,
                models.Feedback.order_id == body.order_id,
                models.Feedback.target_type == body.target_type,
            )
        ).first()
        if existing_order_fb:
            raise HTTPException(400, "Bạn đã gửi đánh giá cho mục này rồi!")
##///////////////////////////////////////////
    label, conf = sentiment_service.predict(body.content)

    fb = models.Feedback(
        customer_id=user.id,
        order_id=body.order_id,
        product_id=product_id if body.target_type == "product" else None,
        target_type=body.target_type,
        rating=body.rating,
        content=body.content.strip(),
        sentiment_label=label,
        confidence=round(conf, 4),
    )
    db.add(fb)
    db.commit()
    db.refresh(fb)
##///////////////////////////////////////////
    if label == "negative" and conf >= (ai_config.get_threshold("sentiment") or 0):
        anyio.from_thread.run(
            manager.broadcast,
            ADMIN_ROOM,
            {
                "type": "NEGATIVE_FEEDBACK",
                "feedback_id": fb.id,
                "content": fb.content,
                "target_type": fb.target_type,
                "confidence": fb.confidence,
            },
        )

    return fb


@router.get("/feedbacks/mine", response_model=list[schemas.FeedbackOut])
def my_feedbacks(user: models.User = Depends(require_roles("customer")), db: Session = Depends(get_db)):
    return db.scalars(select(models.Feedback).where(models.Feedback.customer_id == user.id)
                      .order_by(models.Feedback.id.desc())).all()


@router.get("/feedbacks/negative", response_model=list[schemas.FeedbackOut])
def negative_feedbacks(_: models.User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    return db.scalars(select(models.Feedback).where(models.Feedback.sentiment_label == "negative")
                      .order_by(models.Feedback.id.desc())).all()


@router.get("/feedbacks/product/{product_id}")
def get_product_feedbacks(product_id: int, db: Session = Depends(get_db)):
    """Lấy danh sách đánh giá và tính trung bình số sao (tổng điểm / số lượng đánh giá)."""
    feedbacks = db.scalars(
        select(models.Feedback)
        .where(models.Feedback.product_id == product_id, models.Feedback.target_type == "product")
        .order_by(models.Feedback.id.desc())
    ).all()

    total_reviews = len(feedbacks)
    avg_rating = 0.0
    if total_reviews > 0:
        total_score = sum(fb.rating for fb in feedbacks)
        avg_rating = round(total_score / total_reviews, 1)  # Số sao trung bình = tổng / số lượng

    return {
        "average_rating": avg_rating,
        "total_reviews": total_reviews,
        "feedbacks": [
            {
                "id": fb.id,
                "customer_id": fb.customer_id,
                "order_id": fb.order_id,
                "product_id": fb.product_id,
                "target_type": fb.target_type,
                "rating": fb.rating,
                "content": fb.content,
                "sentiment_label": fb.sentiment_label,
                "confidence": fb.confidence,
                "status": fb.status,
                "created_at": fb.created_at
            }
            for fb in feedbacks
        ]
    }