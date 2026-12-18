"""Phân hệ Admin: dashboard, sản phẩm / biến thể / danh mục, tài khoản, đơn hàng, nhật ký kho,
phản ánh tiêu cực + cấu hình AI (AD-13). Phân ca & lương dùng lại /api/schedules và /api/payroll."""
import csv, io, uuid
from pathlib import Path
from datetime import datetime, date, timedelta
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, EmailStr
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session
from .. import models as m
from ..deps import get_db, require_roles
from ..security import hash_password
from .. import ai_config

router = APIRouter(prefix="/api/admin", tags=["Admin"], dependencies=[Depends(require_roles("admin"))])
ORDER_FLOW = {"PENDING": ["PAID", "CANCELLED"], "PAID": ["PREPARING", "CANCELLED"],
              "PREPARING": ["SHIPPING", "CANCELLED"], "SHIPPING": ["DELIVERED"], "DELIVERED": [], "CANCELLED": []}


def _page(q, db: Session, page: int, size: int):
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    rows = db.scalars(q.limit(size).offset((page - 1) * size)).unique().all()
    return total, rows


# ---------------- Dashboard ----------------
@router.get("/dashboard")
def dashboard(days: int = Query(7, ge=1, le=90), db: Session = Depends(get_db)):
    since = datetime.utcnow() - timedelta(days=days)
    paid = ("PAID", "PREPARING", "SHIPPING", "DELIVERED")
    revenue = db.scalar(select(func.coalesce(func.sum(m.Order.total_amount), 0)).where(m.Order.status.in_(paid), m.Order.created_at >= since))
    by_day = {}
    for o in db.scalars(select(m.Order).where(m.Order.status.in_(paid), m.Order.created_at >= since)).unique():
        k = o.created_at.date().isoformat(); by_day[k] = by_day.get(k, 0) + float(o.total_amount)
    series = [{"date": (date.today() - timedelta(days=i)).isoformat()} for i in range(days - 1, -1, -1)]
    for s in series: s["revenue"] = by_day.get(s["date"], 0)
    low = db.execute(select(m.ProductVariant, m.Product).join(m.Product).where(m.ProductVariant.stock_quantity <= m.ProductVariant.min_threshold)
                     .order_by(m.ProductVariant.stock_quantity).limit(10)).all()
    return {
        "kpi": {
            "revenue": float(revenue), "orders": db.scalar(select(func.count(m.Order.id)).where(m.Order.created_at >= since)),
            "pending_orders": db.scalar(select(func.count(m.Order.id)).where(m.Order.status.in_(("PENDING", "PAID", "PREPARING")))),
            "low_stock": db.scalar(select(func.count(m.ProductVariant.id)).where(m.ProductVariant.stock_quantity <= m.ProductVariant.min_threshold)),
            "negative_feedbacks": db.scalar(select(func.count(m.Feedback.id)).where(m.Feedback.sentiment_label == "negative", m.Feedback.status == "NEW")),
            "users": db.scalar(select(func.count(m.User.id))),
        },
        "revenue_by_day": series,
        "low_stock_items": [{"variant_id": v.id, "sku": v.sku, "product": p.name, "color": v.color, "stock": v.stock_quantity, "threshold": v.min_threshold} for v, p in low],
    }


# ---------------- Danh mục ----------------
class CategoryIn(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: Optional[str] = Field(None, max_length=500)


@router.get("/categories")
def categories(db: Session = Depends(get_db)):
    rows = db.execute(select(m.Category, func.count(m.Product.id)).outerjoin(m.Product, m.Product.category_id == m.Category.id).group_by(m.Category.id)).all()
    return [{"id": c.id, "name": c.name, "description": c.description, "product_count": n} for c, n in rows]


@router.post("/categories", status_code=201)
def create_category(b: CategoryIn, db: Session = Depends(get_db)):
    if db.scalar(select(m.Category).where(func.lower(m.Category.name) == b.name.strip().lower())):
        raise HTTPException(409, "Tên danh mục đã tồn tại")
    c = m.Category(name=b.name.strip(), description=b.description); db.add(c); db.commit()
    return {"id": c.id, "name": c.name, "description": c.description, "product_count": 0}


@router.put("/categories/{cid}")
def update_category(cid: int, b: CategoryIn, db: Session = Depends(get_db)):
    c = db.get(m.Category, cid)
    if not c: raise HTTPException(404, "Không tìm thấy danh mục")
    c.name, c.description = b.name.strip(), b.description; db.commit()
    return {"id": c.id, "name": c.name, "description": c.description}


# ---------------- Sản phẩm & biến thể ----------------
class ProductIn(BaseModel):
    name: str = Field(min_length=2, max_length=150)
    category_id: int
    brand: Optional[str] = None
    description: Optional[str] = None
    image_url: Optional[str] = None
    images: list[str] = Field(default_factory=list, max_length=20)   # nhiều ảnh, ảnh đầu = ảnh đại diện
    user_guide: Optional[str] = None
    is_active: bool = True


class VariantIn(BaseModel):
    sku: str = Field(min_length=2, max_length=50)
    barcode: Optional[str] = None
    color: Optional[str] = None
    ram_gb: Optional[int] = Field(None, ge=0)
    rom_gb: Optional[int] = Field(None, ge=0)
    import_price: float = Field(ge=0)
    sale_price: float = Field(gt=0)
    stock_quantity: int = Field(0, ge=0)
    min_threshold: int = Field(5, ge=0)
    location_id: Optional[int] = None


def _variant(v: m.ProductVariant):
    return {"final_price": v.final_price, "id": v.id, "sku": v.sku, "barcode": v.barcode, "color": v.color, "ram_gb": v.ram_gb, "rom_gb": v.rom_gb,
            "import_price": float(v.import_price), "sale_price": float(v.sale_price), "stock_quantity": v.stock_quantity,
            "min_threshold": v.min_threshold, "location_id": v.location_id}


def _product(p: m.Product):
    return {"id": p.id, "name": p.name, "brand": p.brand, "category_id": p.category_id, "category": p.category.name,
            "description": p.description, "image_url": p.image_url, "images": p.image_list, "user_guide": p.user_guide, "is_active": p.is_active,
            "discount_percent": p.discount_percent,
            "discount_ends_at": p.discount.ends_at.isoformat() if p.discount_percent and p.discount.ends_at else None,
            "variants": [_variant(v) for v in p.variants]}


UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
ALLOWED_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif"}


def _set_images(p: m.Product, urls: list[str], legacy_url: Optional[str]):
    """Ghi lại danh sách ảnh; image_url (ảnh đại diện) luôn = ảnh đầu tiên để thẻ sản phẩm vẫn hiển thị."""
    urls = [u.strip() for u in urls if u and u.strip()]
    if not urls and legacy_url:
        urls = [legacy_url]
    p.images = [m.ProductImage(url=u, position=i) for i, u in enumerate(urls)]
    p.image_url = urls[0] if urls else None


@router.post("/uploads", status_code=201)
async def upload_images(files: list[UploadFile] = File(...)):
    """Tải nhiều ảnh lên cùng lúc, trả về danh sách URL (/uploads/...)."""
    out = []
    for f in files:
        ext = Path(f.filename or "").suffix.lower()
        if ext not in ALLOWED_EXT:
            raise HTTPException(400, f"'{f.filename}': chỉ nhận ảnh JPG, PNG, WEBP, GIF")
        data = await f.read()
        if len(data) > 5 * 1024 * 1024:
            raise HTTPException(400, f"'{f.filename}' vượt quá 5MB")
        name = f"{uuid.uuid4().hex}{ext}"
        (UPLOAD_DIR / name).write_bytes(data)
        out.append(f"/uploads/{name}")
    return {"urls": out}


@router.get("/products")
def products(q: str = "", category_id: Optional[int] = None, status: str = "all", page: int = 1, size: int = 10, db: Session = Depends(get_db)):
    st = select(m.Product).order_by(m.Product.id.desc())
    if q: st = st.where(or_(m.Product.name.ilike(f"%{q}%"), m.Product.brand.ilike(f"%{q}%")))
    if category_id: st = st.where(m.Product.category_id == category_id)
    if status == "active": st = st.where(m.Product.is_active.is_(True))
    if status == "hidden": st = st.where(m.Product.is_active.is_(False))
    total, rows = _page(st, db, page, size)
    return {"total": total, "page": page, "size": size, "items": [_product(p) for p in rows]}


def _need_guide(b: "ProductIn"):
    if len((b.user_guide or "").strip()) < 10:
        raise HTTPException(422, "Bắt buộc nhập hướng dẫn sử dụng sản phẩm (tối thiểu 10 ký tự)")
    b.user_guide = b.user_guide.strip()


@router.post("/products", status_code=201)
def create_product(b: ProductIn, db: Session = Depends(get_db)):
    _need_guide(b)
    if not db.get(m.Category, b.category_id): raise HTTPException(400, "Danh mục không tồn tại")
    data = b.model_dump(); imgs = data.pop("images")
    p = m.Product(**data); _set_images(p, imgs, data.get("image_url")); db.add(p); db.commit(); db.refresh(p)
    return _product(p)


class DiscountIn(BaseModel):
    percent: int = Field(ge=1, le=90)
    ends_at: Optional[date] = None      # giảm giá đến hết ngày này; bỏ trống = không thời hạn


@router.put("/products/{pid}/discount")
def set_discount(pid: int, b: DiscountIn, db: Session = Depends(get_db)):
    """Đặt giảm giá % cho cả sản phẩm (mọi biến thể). Không cho giá sau giảm thấp hơn giá nhập."""
    p = db.get(m.Product, pid)
    if not p: raise HTTPException(404, "Không tìm thấy sản phẩm")
    end = datetime.combine(b.ends_at, datetime.max.time().replace(microsecond=0)) if b.ends_at else None
    if end and end <= datetime.now(): raise HTTPException(422, "Ngày kết thúc phải từ hôm nay trở đi")
    for v in p.variants:
        after = round(float(v.sale_price) * (100 - b.percent) / 100 / 1000) * 1000
        if after < float(v.import_price):
            raise HTTPException(422, f"Giảm {b.percent}% làm giá '{v.sku}' ({after:,.0f}đ) thấp hơn giá nhập ({float(v.import_price):,.0f}đ)")
    if p.discount: p.discount.percent, p.discount.ends_at = b.percent, end
    else: p.discount = m.ProductDiscount(percent=b.percent, ends_at=end)
    db.commit(); db.refresh(p)
    return _product(p)


@router.delete("/products/{pid}/discount")
def clear_discount(pid: int, db: Session = Depends(get_db)):
    p = db.get(m.Product, pid)
    if not p: raise HTTPException(404, "Không tìm thấy sản phẩm")
    p.discount = None
    db.commit(); db.refresh(p)
    return _product(p)


@router.get("/site")
def admin_site(db: Session = Depends(get_db)):
    from ..site_content import get_site
    return get_site(db)


@router.put("/site")
def admin_site_save(b: dict, db: Session = Depends(get_db)):
    """Admin sửa trang giới thiệu + thông tin liên hệ."""
    from ..site_content import save_site
    if not (b.get("about_title") or "").strip() or not (b.get("about_content") or "").strip():
        raise HTTPException(422, "Tiêu đề và nội dung trang giới thiệu không được để trống")
    try: return save_site(db, b)
    except ValueError as e: raise HTTPException(422, str(e))


@router.put("/products/{pid}")
def update_product(pid: int, b: ProductIn, db: Session = Depends(get_db)):
    _need_guide(b)
    p = db.get(m.Product, pid)
    if not p: raise HTTPException(404, "Không tìm thấy sản phẩm")
    data = b.model_dump(); imgs = data.pop("images")
    for k, v in data.items(): setattr(p, k, v)
    _set_images(p, imgs, data.get("image_url"))
    db.commit(); db.refresh(p)
    return _product(p)


@router.delete("/products/{pid}")
def hide_product(pid: int, db: Session = Depends(get_db)):
    """Xóa mềm: is_active = false."""
    p = db.get(m.Product, pid)
    if not p: raise HTTPException(404, "Không tìm thấy sản phẩm")
    p.is_active = False; db.commit()
    return {"id": pid, "is_active": False}


def _check_variant(db, b: VariantIn, vid: Optional[int] = None):
    if b.sale_price < b.import_price: raise HTTPException(422, "Giá bán không được thấp hơn giá nhập")
    for col, val in ((m.ProductVariant.sku, b.sku), (m.ProductVariant.barcode, b.barcode)):
        if val:
            other = db.scalar(select(m.ProductVariant).where(col == val))
            if other and other.id != vid: raise HTTPException(409, f"Trùng {col.key.upper()}: {val}")


@router.post("/products/{pid}/variants", status_code=201)
def create_variant(pid: int, b: VariantIn, db: Session = Depends(get_db)):
    if not db.get(m.Product, pid): raise HTTPException(404, "Không tìm thấy sản phẩm")
    _check_variant(db, b)
    v = m.ProductVariant(product_id=pid, **b.model_dump()); db.add(v); db.commit(); db.refresh(v)
    return _variant(v)


@router.put("/variants/{vid}")
def update_variant(vid: int, b: VariantIn, db: Session = Depends(get_db)):
    v = db.get(m.ProductVariant, vid)
    if not v: raise HTTPException(404, "Không tìm thấy biến thể")
    _check_variant(db, b, vid)
    for k, val in b.model_dump().items(): setattr(v, k, val)
    db.commit(); db.refresh(v)
    return _variant(v)


# ---------------- Tài khoản ----------------
class UserCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=6)
    role: str = Field(pattern="^(customer|staff|shipper|admin)$")
    phone: Optional[str] = None
    salary_per_shift: Optional[float] = Field(None, ge=0)
    vehicle_plate: Optional[str] = None


class UserPatch(BaseModel):
    full_name: Optional[str] = None
    phone: Optional[str] = None
    role: Optional[str] = Field(None, pattern="^(customer|staff|shipper|admin)$")
    is_active: Optional[bool] = None
    salary_per_shift: Optional[float] = Field(None, ge=0)
    vehicle_plate: Optional[str] = None


def _user(u: m.User):
    return {"id": u.id, "full_name": u.full_name, "email": u.email, "phone": u.phone, "role": u.role.name, "is_active": u.is_active,
            "salary_per_shift": float(u.salary_per_shift) if u.salary_per_shift is not None else None,
            "vehicle_plate": u.vehicle_plate, "created_at": u.created_at.isoformat()}


def _role_id(db, name):
    r = db.scalar(select(m.Role).where(m.Role.name == name))
    if not r: raise HTTPException(400, "Vai trò không tồn tại")
    return r.id


@router.get("/users")
def users(q: str = "", role: str = "", active: Optional[bool] = None, page: int = 1, size: int = 10, db: Session = Depends(get_db)):
    st = select(m.User).order_by(m.User.id)
    if q: st = st.where(or_(m.User.full_name.ilike(f"%{q}%"), m.User.email.ilike(f"%{q}%")))
    if role: st = st.join(m.Role).where(m.Role.name == role)
    if active is not None: st = st.where(m.User.is_active.is_(active))
    total, rows = _page(st, db, page, size)
    return {"total": total, "page": page, "size": size, "items": [_user(u) for u in rows]}


@router.post("/users", status_code=201)
def create_user(b: UserCreate, db: Session = Depends(get_db)):
    if db.scalar(select(m.User).where(m.User.email == b.email)): raise HTTPException(409, "Email đã được sử dụng")
    u = m.User(role_id=_role_id(db, b.role), full_name=b.full_name, email=b.email, password_hash=hash_password(b.password),
               phone=b.phone, salary_per_shift=b.salary_per_shift, vehicle_plate=b.vehicle_plate)
    db.add(u); db.commit(); db.refresh(u)
    return _user(u)


@router.patch("/users/{uid}")
def patch_user(uid: int, b: UserPatch, me: m.User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    u = db.get(m.User, uid)
    if not u: raise HTTPException(404, "Không tìm thấy tài khoản")
    data = b.model_dump(exclude_unset=True)
    if uid == me.id and (data.get("is_active") is False or (data.get("role") and data["role"] != "admin")):
        raise HTTPException(409, "Không thể tự khóa hoặc hạ quyền chính mình")
    if "role" in data: u.role_id = _role_id(db, data.pop("role"))
    for k, v in data.items(): setattr(u, k, v)
    db.commit(); db.refresh(u)
    return _user(u)


# ---------------- Đơn hàng ----------------
class StatusIn(BaseModel):
    status: str


class AssignIn(BaseModel):
    shipper_id: Optional[int] = None


def _order(o: m.Order):
    return {"id": o.id, "customer": o.customer.full_name, "customer_phone": o.customer.phone, "status": o.status,
            "total_amount": float(o.total_amount), "shipping_address": o.shipping_address, "created_at": o.created_at.isoformat(),
            "shipper_id": o.shipper_id, "shipper": o.shipper.full_name if o.shipper else None,
            "paid": any(p.status == "SUCCESS" for p in o.payments), "next": ORDER_FLOW.get(o.status, []),
            "items": [{"name": d.variant.product.name, "sku": d.variant.sku, "color": d.variant.color, "quantity": d.quantity, "unit_price": float(d.unit_price)} for d in o.items]}


@router.get("/orders")
def orders(status: str = "", q: str = "", page: int = 1, size: int = 10, db: Session = Depends(get_db)):
    st = select(m.Order).order_by(m.Order.id.desc())
    if status: st = st.where(m.Order.status == status)
    if q.strip().lstrip("#").isdigit(): st = st.where(m.Order.id == int(q.strip().lstrip("#")))
    total, rows = _page(st, db, page, size)
    return {"total": total, "page": page, "size": size, "items": [_order(o) for o in rows]}


@router.get("/shippers")
def shippers(db: Session = Depends(get_db)):
    rows = db.scalars(select(m.User).join(m.Role).where(m.Role.name == "shipper", m.User.is_active.is_(True))).unique().all()
    return [{"id": u.id, "full_name": u.full_name, "vehicle_plate": u.vehicle_plate} for u in rows]


@router.patch("/orders/{oid}/status")
def order_status(oid: int, b: StatusIn, db: Session = Depends(get_db)):
    o = db.get(m.Order, oid)
    if not o: raise HTTPException(404, "Không tìm thấy đơn hàng")
    if b.status not in ORDER_FLOW.get(o.status, []): raise HTTPException(409, f"Không thể chuyển {o.status} → {b.status}")
    o.status = b.status
    if b.status == "CANCELLED":
        for p in o.payments:
            if p.status == "PENDING": p.status = "CANCELLED"
    db.commit(); db.refresh(o)
    return _order(o)


@router.patch("/orders/{oid}/assign")
def assign_shipper(oid: int, b: AssignIn, db: Session = Depends(get_db)):
    o = db.get(m.Order, oid)
    if not o: raise HTTPException(404, "Không tìm thấy đơn hàng")
    if o.status in ("DELIVERED", "CANCELLED", "SHIPPING"): raise HTTPException(409, "Đơn đang giao / đã kết thúc, không đổi shipper")
    if b.shipper_id is not None:
        s = db.get(m.User, b.shipper_id)
        if not s or s.role.name != "shipper" or not s.is_active: raise HTTPException(400, "Shipper không hợp lệ")
    o.shipper_id = b.shipper_id; db.commit(); db.refresh(o)
    return _order(o)


# ---------------- Nhật ký kho ----------------
@router.get("/inventory")
def inventory(type: str = "", q: str = "", frm: Optional[date] = Query(None, alias="from"), to: Optional[date] = None,
              page: int = 1, size: int = 15, db: Session = Depends(get_db)):
    st = (select(m.InventoryTransaction).join(m.ProductVariant, m.ProductVariant.id == m.InventoryTransaction.variant_id)
          .order_by(m.InventoryTransaction.id.desc()))
    if type in ("IN", "OUT"): st = st.where(m.InventoryTransaction.type == type)
    if q: st = st.where(or_(m.ProductVariant.sku.ilike(f"%{q}%"), m.InventoryTransaction.supplier_name.ilike(f"%{q}%")))
    if frm: st = st.where(m.InventoryTransaction.created_at >= datetime.combine(frm, datetime.min.time()))
    if to: st = st.where(m.InventoryTransaction.created_at < datetime.combine(to + timedelta(days=1), datetime.min.time()))
    total, rows = _page(st, db, page, size)
    out = []
    for t in rows:
        v, u = db.get(m.ProductVariant, t.variant_id), db.get(m.User, t.user_id)
        out.append({"id": t.id, "time": t.created_at.isoformat(), "type": t.type, "sku": v.sku, "product": v.product.name,
                    "quantity": t.quantity, "method": t.method, "supplier": t.supplier_name, "user": u.full_name if u else None, "note": t.note})
    return {"total": total, "page": page, "size": size, "items": out}


@router.get("/suppliers")
def suppliers(db: Session = Depends(get_db)):
    """Thống kê nhập hàng theo nhà cung cấp (ERD chưa có bảng suppliers → gom theo supplier_name)."""
    rows = db.execute(select(m.InventoryTransaction.supplier_name, func.count(), func.sum(m.InventoryTransaction.quantity), func.max(m.InventoryTransaction.created_at))
                      .where(m.InventoryTransaction.type == "IN", m.InventoryTransaction.supplier_name.is_not(None))
                      .group_by(m.InventoryTransaction.supplier_name).order_by(func.sum(m.InventoryTransaction.quantity).desc())).all()
    return [{"supplier": s, "receipts": n, "quantity": int(q or 0), "last_at": t.isoformat() if t else None} for s, n, q, t in rows]


# ---------------- AD-13: Phản ánh tiêu cực & dịch vụ AI ----------------
MODELS = {"sentiment": "Cảm xúc (Naive Bayes)", "yolov8": "YOLOv8 (Cháy nổ)", "faceid": "FaceID (Điểm danh)", "forecast": "Dự báo"}
PENDING, DONE = "Chưa xử lý", "Đã giải quyết"


class ConfigIn(BaseModel):
    confidence_threshold: float = Field(ge=0, le=1)


class ResolveIn(BaseModel):
    note: Optional[str] = Field(None, max_length=500)


def _events(model: str, db: Session, frm, to):
    s = datetime.combine(frm, datetime.min.time()) if frm else None
    e = datetime.combine(to + timedelta(days=1), datetime.min.time()) if to else None
    rows = []
    if model == "sentiment":
        st = select(m.Feedback).where(m.Feedback.sentiment_label == "negative")
        if s: st = st.where(m.Feedback.created_at >= s)
        if e: st = st.where(m.Feedback.created_at < e)
        for f in db.scalars(st):
            rows.append({"id": f.id, "time": f.created_at, "location": f"Đơn #{f.order_id}" if f.order_id else "—", "event": f"Phản ánh tiêu cực ({f.target_type})",
                         "confidence": f.confidence or 0, "resolved": f.status == "RESOLVED", "detail": f.content, "evidence": None})
    elif model == "faceid":
        st = select(m.Attendance).where(m.Attendance.face_score.is_not(None))
        if s: st = st.where(m.Attendance.check_in >= s)
        if e: st = st.where(m.Attendance.check_in < e)
        for a in db.scalars(st):
            rows.append({"id": a.id, "time": a.check_in or datetime.utcnow(), "location": f"{a.lat:.4f}, {a.lng:.4f}" if a.lat is not None else "—",
                         "event": f"Điểm danh – {a.status or 'ghi nhận'}", "confidence": a.face_score or 0, "resolved": True,
                         "detail": f"Nhân viên #{a.user_id}", "evidence": a.face_image_url})
    elif model == "yolov8":
        st = select(m.SystemAlert)
        if s: st = st.where(m.SystemAlert.created_at >= s)
        if e: st = st.where(m.SystemAlert.created_at < e)
        for a in db.scalars(st):
            rows.append({"id": a.id, "time": a.created_at, "location": "Khu vực Nhà kho (AI Camera)", "event": a.alert_type, "confidence": a.confidence or 0,
                         "resolved": a.status != "NEW", "detail": a.message, "evidence": a.snapshot_url})
    else:
        types = ("LOW_STOCK", "SLOW_MOVING")
        st = select(m.SystemAlert).where(m.SystemAlert.alert_type.in_(types))
        if s: st = st.where(m.SystemAlert.created_at >= s)
        if e: st = st.where(m.SystemAlert.created_at < e)
        for a in db.scalars(st):
            rows.append({"id": a.id, "time": a.created_at, "location": a.message or "—", "event": a.alert_type, "confidence": a.confidence or 0,
                         "resolved": a.status != "NEW", "detail": a.message, "evidence": a.snapshot_url})
    rows.sort(key=lambda r: r["time"], reverse=True)
    return rows


def _filter(rows, status):
    if status == "pending": return [r for r in rows if not r["resolved"]]
    if status == "resolved": return [r for r in rows if r["resolved"]]
    return rows


@router.get("/ai/models")
def ai_models():
    cfg = ai_config.all_config()
    return [{"key": k, "label": v, "threshold": cfg.get(k)} for k, v in MODELS.items()]


@router.get("/ai/train")
def ai_train_status():
    """Trạng thái, thời điểm huấn luyện gần nhất và kết quả của từng mô hình AI."""
    from ..ai import trainers
    return trainers.status_all()


@router.post("/ai/train/{model}", status_code=202)
def ai_train(model: str, me: m.User = Depends(require_roles("admin"))):
    """Bắt đầu huấn luyện lại một mô hình ở luồng nền (mỗi lúc chỉ một mô hình)."""
    from ..ai import trainers
    try: return trainers.start(model, me.id)
    except KeyError: raise HTTPException(400, "Mô hình không hợp lệ")
    except RuntimeError as e: raise HTTPException(409, str(e))


@router.get("/ai/events")
def ai_events(model: str = "sentiment", status: str = "pending", frm: Optional[date] = Query(None, alias="from"), to: Optional[date] = None,
              page: int = 1, size: int = 10, db: Session = Depends(get_db)):
    if model not in MODELS: raise HTTPException(400, "Mô hình không hợp lệ")
    if frm and to and frm > to: raise HTTPException(400, "Ngày bắt đầu không được sau ngày kết thúc")
    allr = _events(model, db, frm, to)
    counts = {"pending": sum(1 for r in allr if not r["resolved"]), "resolved": sum(1 for r in allr if r["resolved"]), "all": len(allr)}
    rows = _filter(allr, status)
    items = [{**r, "time": r["time"].isoformat(), "status": DONE if r["resolved"] else PENDING} for r in rows[(page - 1) * size: page * size]]
    return {"total": len(rows), "page": page, "size": size, "counts": counts, "threshold": ai_config.get_threshold(model), "items": items}


@router.patch("/ai/events/{model}/{eid}/resolve")
def ai_resolve(model: str, eid: int, b: ResolveIn, me: m.User = Depends(require_roles("admin")), db: Session = Depends(get_db)):
    if model == "sentiment":
        obj, ok = db.get(m.Feedback, eid), lambda o: o.status != "RESOLVED"
        done = "RESOLVED"
    elif model in ("yolov8", "forecast"):
        obj, ok, done = db.get(m.SystemAlert, eid), (lambda o: o.status == "NEW"), "ACKNOWLEDGED"
    else:
        raise HTTPException(400, "Mô hình này không có bước xử lý")
    if not obj: raise HTTPException(404, "Không tìm thấy sự kiện")
    if not ok(obj): raise HTTPException(409, "Sự kiện đã được giải quyết trước đó")
    obj.status = done
    if isinstance(obj, m.SystemAlert): obj.handled_by = me.id
    db.commit()
    return {"id": eid, "status": DONE}


@router.put("/ai/config/{model}")
def ai_set_config(model: str, b: ConfigIn):
    if model not in MODELS: raise HTTPException(400, "Mô hình không hợp lệ")
    if model == "forecast": raise HTTPException(400, "Mô hình Dự báo không dùng ngưỡng tin cậy")
    ai_config.set_threshold(model, round(b.confidence_threshold, 2))
    return {"model": model, "confidence_threshold": round(b.confidence_threshold, 2), "restarted": False}


@router.get("/ai/logs/export")
def ai_export(model: str = "sentiment", status: str = "all", format: str = Query("csv", pattern="^(csv|xlsx)$"),
              frm: Optional[date] = Query(None, alias="from"), to: Optional[date] = None, db: Session = Depends(get_db)):
    rows = _filter(_events(model, db, frm, to), status)[:10000]
    if not rows: raise HTTPException(404, "Không có dữ liệu để xuất")
    head = ["ID", "Thời gian", "Vị trí", "Loại sự kiện", "Độ tin cậy (%)", "Trạng thái", "Nội dung"]
    data = [[r["id"], r["time"].strftime("%d/%m/%Y %H:%M:%S"), r["location"], r["event"], round(r["confidence"] * 100), DONE if r["resolved"] else PENDING, r["detail"]] for r in rows]
    name = f"ai_log_{model}_{datetime.now():%Y%m%d_%H%M}"
    if format == "csv":
        buf = io.StringIO(); w = csv.writer(buf); w.writerow(head); w.writerows(data)
        return StreamingResponse(iter(["\ufeff" + buf.getvalue()]), media_type="text/csv; charset=utf-8",
                                   headers={"Content-Disposition": f'attachment; filename="{name}.csv"'})
    import openpyxl
    wb = openpyxl.Workbook(); ws = wb.active; ws.append(head)
    for r in data: ws.append(r)
    out = io.BytesIO(); wb.save(out); out.seek(0)
    return StreamingResponse(out, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                             headers={"Content-Disposition": f'attachment; filename="{name}.xlsx"'})


# ---------------- AI Camera Streaming (Router riêng không cần token) ----------------
