"""ORM cho 18 bảng theo sơ đồ ERD (T3.1).
Lưu ý: bảng products được bổ sung cột `brand` (không có trong ERD tuần 3) để phục vụ bộ lọc theo hãng ở Storefront."""
from datetime import datetime, date
from sqlalchemy import (String, Text, Integer, Float, Boolean, Numeric, DateTime, Date, BigInteger,
                        ForeignKey, JSON)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .database import Base

JsonType = JSON().with_variant(JSONB(), "postgresql")
BigPK = BigInteger().with_variant(Integer, "sqlite")  # SQLite chỉ autoincrement với INTEGER


def now():
    return datetime.utcnow()


# ---------- Nhóm 1: Người dùng & phân quyền ----------
class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(30), unique=True)
    description: Mapped[str | None] = mapped_column(Text)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"))
    full_name: Mapped[str] = mapped_column(String(100))
    email: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    phone: Mapped[str | None] = mapped_column(String(20))
    address: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    face_vector: Mapped[list | None] = mapped_column(JsonType)
    salary_per_shift: Mapped[float | None] = mapped_column(Numeric(12, 2))
    vehicle_plate: Mapped[str | None] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    role: Mapped[Role] = relationship(lazy="joined")


# ---------- Nhóm 2: Sản phẩm & kho hàng ----------
class Category(Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str | None] = mapped_column(Text)


class WarehouseLocation(Base):
    __tablename__ = "warehouse_locations"
    id: Mapped[int] = mapped_column(primary_key=True)
    shelf: Mapped[str] = mapped_column(String(20))
    level: Mapped[int] = mapped_column(Integer)
    aisle: Mapped[str] = mapped_column(String(20))
    coord_x: Mapped[float | None] = mapped_column(Float)
    coord_y: Mapped[float | None] = mapped_column(Float)
    description: Mapped[str | None] = mapped_column(Text)


class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    name: Mapped[str] = mapped_column(String(150))
    brand: Mapped[str | None] = mapped_column(String(50), index=True)  # bổ sung so với ERD
    description: Mapped[str | None] = mapped_column(Text)
    image_url: Mapped[str | None] = mapped_column(String(255))
    user_guide: Mapped[str | None] = mapped_column(Text)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    category: Mapped[Category] = relationship(lazy="joined")
    variants: Mapped[list["ProductVariant"]] = relationship(back_populates="product", lazy="selectin",
                                                            order_by="ProductVariant.sale_price")
    images: Mapped[list["ProductImage"]] = relationship(lazy="selectin", cascade="all, delete-orphan",
                                                        order_by="ProductImage.position")

    discount: Mapped["ProductDiscount | None"] = relationship(lazy="selectin", cascade="all, delete-orphan", uselist=False)

    @property
    def discount_percent(self) -> int:
        """% giảm giá đang có hiệu lực (0 nếu chưa đặt hoặc đã hết hạn)."""
        d = self.discount
        if d and (d.ends_at is None or d.ends_at > datetime.now()):
            return d.percent
        return 0

    @property
    def image_list(self) -> list[str]:
        """Danh sách URL ảnh theo thứ tự; sản phẩm cũ chỉ có image_url thì trả về 1 ảnh đó."""
        urls = [i.url for i in self.images]
        return urls or ([self.image_url] if self.image_url else [])


class ProductDiscount(Base):
    """Giảm giá theo phần trăm cho cả sản phẩm (áp dụng mọi biến thể). Bảng mới – create_all tự tạo."""
    __tablename__ = "product_discounts"
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), primary_key=True)
    percent: Mapped[int] = mapped_column(Integer)
    ends_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.now)


class SiteSetting(Base):
    """Cấu hình nội dung web do Admin chỉnh: trang giới thiệu, thông tin liên hệ ở footer."""
    __tablename__ = "site_settings"
    key: Mapped[str] = mapped_column(String(50), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


class ProductImage(Base):
    """Nhiều ảnh cho mỗi sản phẩm (bảng mới – create_all tự tạo, không cần migrate dev.db)."""
    __tablename__ = "product_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), index=True)
    url: Mapped[str] = mapped_column(String(500))
    position: Mapped[int] = mapped_column(Integer, default=0)


class ProductVariant(Base):
    __tablename__ = "product_variants"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    location_id: Mapped[int | None] = mapped_column(ForeignKey("warehouse_locations.id"))
    sku: Mapped[str] = mapped_column(String(50), unique=True)
    barcode: Mapped[str | None] = mapped_column(String(50), unique=True)
    color: Mapped[str | None] = mapped_column(String(30))
    ram_gb: Mapped[int | None] = mapped_column(Integer)
    rom_gb: Mapped[int | None] = mapped_column(Integer)
    specs: Mapped[dict | None] = mapped_column(JsonType)
    import_price: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    sale_price: Mapped[float] = mapped_column(Numeric(14, 2))
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    min_threshold: Mapped[int] = mapped_column(Integer, default=5)
    last_sold_at: Mapped[datetime | None] = mapped_column(DateTime)
    product: Mapped[Product] = relationship(back_populates="variants")
    location: Mapped["WarehouseLocation | None"] = relationship(lazy="joined")

    @property
    def final_price(self) -> float:
        """Giá bán sau giảm giá (làm tròn 1.000đ). Đây là giá khách thấy và giá tính khi đặt hàng."""
        pct = self.product.discount_percent if self.product else 0
        base = float(self.sale_price)
        return float(round(base * (100 - pct) / 100 / 1000) * 1000) if pct else base


class ProductAccessory(Base):
    __tablename__ = "product_accessories"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    accessory_variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"))
    similarity_score: Mapped[float] = mapped_column(Float)


class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"
    id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"))
    type: Mapped[str] = mapped_column(String(10))  # IN / OUT
    quantity: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(20), default="manual")  # manual / excel / qr
    supplier_name: Mapped[str | None] = mapped_column(String(150))
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


# ---------- Nhóm 3: Bán hàng & vận chuyển ----------
class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    shipper_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    total_amount: Mapped[float] = mapped_column(Numeric(14, 2), default=0)
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    shipping_address: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)
    items: Mapped[list["OrderDetail"]] = relationship(back_populates="order", lazy="selectin",
                                                    cascade="all, delete-orphan")
    payments: Mapped[list["Payment"]] = relationship(back_populates="order", lazy="selectin")
    customer: Mapped[User] = relationship(foreign_keys=[customer_id], lazy="joined")
    shipper: Mapped[User | None] = relationship(foreign_keys=[shipper_id], lazy="joined")


class OrderDetail(Base):
    __tablename__ = "order_details"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    variant_id: Mapped[int] = mapped_column(ForeignKey("product_variants.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price: Mapped[float] = mapped_column(Numeric(14, 2))
    order: Mapped[Order] = relationship(back_populates="items")
    variant: Mapped[ProductVariant] = relationship(lazy="joined")


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    method: Mapped[str] = mapped_column(String(30))
    transaction_code: Mapped[str | None] = mapped_column(String(100), unique=True)
    amount: Mapped[float] = mapped_column(Numeric(14, 2))
    status: Mapped[str] = mapped_column(String(20), default="PENDING")
    paid_at: Mapped[datetime | None] = mapped_column(DateTime)
    order: Mapped[Order] = relationship(back_populates="payments")


class ShipmentTracking(Base):
    __tablename__ = "shipment_tracking"
    id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"), index=True)
    shipper_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    recorded_at: Mapped[datetime] = mapped_column(DateTime, default=now)


# ---------- Nhóm 4: Nhân sự & chấm công ----------
class WorkSchedule(Base):
    __tablename__ = "work_schedules"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    work_date: Mapped[date] = mapped_column(Date)
    shift: Mapped[str] = mapped_column(String(10))
    created_by: Mapped[int | None] = mapped_column(Integer)


class Attendance(Base):
    __tablename__ = "attendance"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    schedule_id: Mapped[int | None] = mapped_column(ForeignKey("work_schedules.id"))
    check_in: Mapped[datetime | None] = mapped_column(DateTime)
    check_out: Mapped[datetime | None] = mapped_column(DateTime)
    lat: Mapped[float | None] = mapped_column(Float)
    lng: Mapped[float | None] = mapped_column(Float)
    face_image_url: Mapped[str | None] = mapped_column(String(255))
    face_score: Mapped[float | None] = mapped_column(Float)
    status: Mapped[str | None] = mapped_column(String(20))


class Payroll(Base):
    __tablename__ = "payroll"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    month: Mapped[date] = mapped_column(Date)
    total_shifts: Mapped[int] = mapped_column(Integer, default=0)
    salary_per_shift: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    bonus: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    deduction: Mapped[float] = mapped_column(Numeric(12, 2), default=0)
    net_salary: Mapped[float] = mapped_column(Numeric(14, 2), default=0)


# ---------- Nhóm 5: Tương tác KH & cảnh báo AI ----------
class Feedback(Base):
    __tablename__ = "feedbacks"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    order_id: Mapped[int | None] = mapped_column(ForeignKey("orders.id"), nullable=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True)  # Bổ sung liên kết sản phẩm
    target_type: Mapped[str] = mapped_column(String(20), default="product")  # product / service / shipper
    rating: Mapped[int] = mapped_column(Integer, default=5)  # Số sao đánh giá từ 1 đến 5
    content: Mapped[str] = mapped_column(Text)
    sentiment_label: Mapped[str | None] = mapped_column(String(10), nullable=True)
    confidence: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="NEW")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class ChatSession(Base):
    __tablename__ = "chat_sessions"
    id: Mapped[int] = mapped_column(primary_key=True)
    customer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    messages: Mapped[list] = mapped_column(JsonType, default=list)
    intent: Mapped[str | None] = mapped_column(String(60))
    started_at: Mapped[datetime] = mapped_column(DateTime, default=now)


class SystemAlert(Base):
    __tablename__ = "system_alerts"
    id: Mapped[int] = mapped_column(BigPK, primary_key=True, autoincrement=True)
    alert_type: Mapped[str] = mapped_column(String(20))
    variant_id: Mapped[int | None] = mapped_column(ForeignKey("product_variants.id"))
    handled_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    severity: Mapped[str | None] = mapped_column(String(10))
    confidence: Mapped[float | None] = mapped_column(Float)
    predicted_demand: Mapped[float | None] = mapped_column(Float)
    snapshot_url: Mapped[str | None] = mapped_column(String(255))
    message: Mapped[str | None] = mapped_column(Text)
    suggested_action: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default="NEW")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)