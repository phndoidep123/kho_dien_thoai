from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, or_
from sqlalchemy.orm import Session
from .. import models, schemas
from ..ai.chatbot import chatbot_service, extract_entities
from ..deps import get_db, get_optional_user
from ..serializers import product_out

router = APIRouter(prefix="/api", tags=["AI Chatbot"])

RANKERS = {  # action -> hàm xếp hạng giảm dần
    "recommend_gaming": lambda v: ((v.ram_gb or 0), (v.specs or {}).get("chip_tier", 0)),
    "recommend_camera": lambda v: (v.specs or {}).get("camera_mp", 0),
    "recommend_battery": lambda v: (v.specs or {}).get("battery_mah", 0),
    "recommend_cheap": lambda v: -v.final_price,
    "recommend_premium": lambda v: v.final_price,
    "recommend_accessory": lambda v: v.stock_quantity,
}

ACCESSORY_KEYWORDS = [
    "sạc", "củ sạc", "cục sạc", "cáp", "dây sạc", "magsafe",
    "pin dự phòng", "sạc dự phòng",
    "ốp", "ốp lưng", "cường lực", "kính cường lực",
    "tai nghe", "bluetooth", "airpods"
]


def suggest(db: Session, action: str, ent: dict, message: str = "", limit: int = 3):
    # Nếu là gợi ý phụ kiện -> lọc danh mục khác "Điện thoại" (tức là Phụ kiện)
    if action == "recommend_accessory":
        accessories = db.scalars(
            select(models.ProductVariant)
            .join(models.Product)
            .join(models.Category)
            .where(
                models.Category.name != "Điện thoại",
                models.Product.is_active,
                models.ProductVariant.stock_quantity > 0,
            )
        ).unique().all()

        msg_low = message.lower()
        matched_kws = [kw for kw in ACCESSORY_KEYWORDS if kw in msg_low]

        if matched_kws:
            filtered = [
                v for v in accessories
                if any(kw in (v.product.name or "").lower() for kw in matched_kws)
            ]
            pool = filtered if filtered else accessories
        else:
            pool = accessories

        pool.sort(key=RANKERS["recommend_accessory"], reverse=True)
        seen, out = set(), []
        for v in pool:
            if v.product_id not in seen:
                seen.add(v.product_id)
                out.append(v.product)
            if len(out) == limit:
                break
        return out, False

    # Các action gợi ý Điện thoại
    phones = db.scalars(
        select(models.ProductVariant)
        .join(models.Product)
        .join(models.Category)
        .where(
            models.Category.name == "Điện thoại",
            models.Product.is_active,
            models.ProductVariant.stock_quantity > 0,
        )
    ).unique().all()

    def ok(v, use_budget=True):
        if use_budget and "budget" in ent:
            b = ent["budget"]
            p = v.final_price
            if ent.get("budget_mode") == "max" and p > b:
                return False
            if ent.get("budget_mode") == "around" and not (b * 0.75 <= p <= b * 1.25):
                return False
        if "ram_gb" in ent and (v.ram_gb or 0) < ent["ram_gb"]:
            return False
        if "brand" in ent and (v.product.brand or "").lower() != ent["brand"].lower():
            return False
        return True

    pool, relaxed = [v for v in phones if ok(v)], False
    if not pool and "budget" in ent:
        pool, relaxed = [v for v in phones if ok(v, use_budget=False)], True
    pool.sort(key=RANKERS[action], reverse=True)
    seen, out = set(), []
    for v in pool:
        if v.product_id not in seen:
            seen.add(v.product_id)
            out.append(v.product)
        if len(out) == limit:
            break
    return out, relaxed


def search_products_by_text(db: Session, message: str, limit: int = 3):
    """Tìm nhanh sản phẩm nếu khách gõ trực tiếp tên máy / phụ kiện mà intent chưa bắt được."""
    tokens = [w.strip("?!.,") for w in message.lower().split() if len(w.strip("?!.,")) >= 3]
    stop = {"cho", "mua", "cần", "tìm", "xem", "shop", "bán", "không", "nào", "giá", "bao", "nhiêu", "với", "của"}
    kws = [t for t in tokens if t not in stop]
    if not kws:
        return []
    conds = [models.Product.name.ilike(f"%{kw}%") for kw in kws]
    prods = db.scalars(
        select(models.Product)
        .where(models.Product.is_active, or_(*conds))
        .limit(limit)
    ).unique().all()
    return prods


@router.post("/chatbot/ask", response_model=schemas.ChatOut)
def ask(
    body: schemas.ChatIn,
    user: models.User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    session = None
    if body.session_id:
        session = db.get(models.ChatSession, body.session_id)
        if session and session.customer_id not in (None, user.id if user else None):
            raise HTTPException(403, "Phiên chat không thuộc về bạn")
    if not session:
        session = models.ChatSession(customer_id=user.id if user else None, messages=[])
        db.add(session)
        db.flush()

    tag, conf = chatbot_service.classify(body.message)
    ent = extract_entities(body.message)
    reply, action = chatbot_service.reply_for(tag)
    products = []
##///////////////////////////////////////////
    if action in RANKERS:
        products, relaxed = suggest(db, action, ent, message=body.message)
        if relaxed:
            reply += " (Hiện chưa có máy đúng mức giá bạn nêu nên mình gợi ý các mẫu gần nhất.)"
        elif not products:
            reply += " Tiếc là hiện chưa có mẫu phù hợp còn hàng."
    elif tag in ("fallback", "unknown") or conf < 0.35:
        # Thử tìm trực tiếp sản phẩm khớp từ khóa trong kho trước khi báo không hiểu
        matched = search_products_by_text(db, body.message)
        if matched:
            products = matched
            reply = "Mình tìm thấy các sản phẩm liên quan đến yêu cầu của bạn tại Shop DT, bạn xem bên dưới nhé:"

    ts = datetime.utcnow().isoformat()
    session.messages = [
        *(session.messages or []),
        {"role": "user", "text": body.message, "ts": ts},
        {"role": "bot", "text": reply, "intent": tag, "ts": ts},
    ]
    session.intent = tag
    db.commit()
    return schemas.ChatOut(
        session_id=session.id,
        intent=tag,
        confidence=round(conf, 3),
        reply=reply,
        entities=ent,
        suggestions=[product_out(p) for p in products],
    )