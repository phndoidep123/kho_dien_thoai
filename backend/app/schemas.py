from datetime import datetime
from pydantic import model_validator, BaseModel, EmailStr, Field, ConfigDict


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---- Auth ----
class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)
    phone: str | None = None
    address: str | None = None


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class RefreshIn(BaseModel):
    refresh_token: str


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=100)
    phone: str | None = None
    address: str | None = None


class UserOut(ORM):
    id: int
    full_name: str
    email: str
    phone: str | None = None
    address: str | None = None
    role: str


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- Sản phẩm ----
class VariantOut(ORM):
    id: int
    sku: str
    color: str | None = None
    ram_gb: int | None = None
    rom_gb: int | None = None
    specs: dict | None = None
    sale_price: float                       # giá đang bán (đã trừ giảm giá nếu có)
    original_price: float | None = None     # giá gốc, chỉ có ý nghĩa khi discount_percent > 0
    discount_percent: int = 0
    stock_quantity: int  # không trả import_price cho khách hàng


class ProductOut(BaseModel):
    id: int
    name: str
    brand: str | None
    category: str
    description: str | None
    image_url: str | None
    images: list[str] = []
    price_min: float
    price_max: float
    original_price_min: float | None = None
    original_price_max: float | None = None
    discount_percent: int = 0
    discount_ends_at: str | None = None
    in_stock: bool
    variants: list[VariantOut]


class ProductPage(BaseModel):
    items: list[ProductOut]
    total: int
    page: int
    limit: int


class GuideItem(BaseModel):
    product_id: int
    name: str
    brand: str | None
    image_url: str | None


class GuideOut(GuideItem):
    user_guide: str


class AccessoryOut(BaseModel):
    variant_id: int
    product_id: int
    name: str
    color: str | None
    sale_price: float
    stock_quantity: int
    image_url: str | None
    similarity: float


# ---- Đơn hàng & thanh toán ----
class OrderItemIn(BaseModel):
    variant_id: int
    quantity: int = Field(ge=1, le=20)


class OrderCreate(BaseModel):
    items: list[OrderItemIn] = Field(min_length=1)
    shipping_address: str = Field(min_length=5)


class OrderItemOut(BaseModel):
    variant_id: int
    name: str
    color: str | None
    ram_gb: int | None
    rom_gb: int | None
    quantity: int
    unit_price: float


class PaymentOut(ORM):
    id: int
    method: str
    transaction_code: str | None
    amount: float
    status: str
    paid_at: datetime | None


class OrderOut(BaseModel):
    id: int
    status: str
    total_amount: float
    shipping_address: str
    created_at: datetime
    items: list[OrderItemOut]
    payments: list[PaymentOut]
    shipper_name: str | None = None
    shipper_phone: str | None = None
    shipper_plate: str | None = None


class PaymentCreate(BaseModel):
    order_id: int
    method: str = Field(default="VNPAY", pattern="^(VNPAY|MOMO|ZALOPAY|CARD)$")


class PaymentCreated(BaseModel):
    payment_id: int
    transaction_code: str
    payment_url: str
    amount: float


class WebhookIn(BaseModel):
    transaction_code: str
    status: str = Field(pattern="^(SUCCESS|FAILED)$")
    amount: float | None = None


class MockPayIn(BaseModel):
    result: str = Field(pattern="^(SUCCESS|FAILED)$")


class TrackPoint(BaseModel):
    lat: float
    lng: float
    recorded_at: datetime


class TrackingOut(BaseModel):
    order_id: int
    status: str
    shipper_name: str | None
    shipper_phone: str | None
    shipper_plate: str | None
    last: TrackPoint | None
    history: list[TrackPoint]


# ---- Phản hồi & chatbot ----
class FeedbackIn(BaseModel):
    order_id: int | None = None
    product_id: int | None = None
    target_type: str = Field(default="product", pattern="^(product|service|shipper)$")
    rating: int = Field(ge=1, le=5)  # Số sao từ 1 đến 5
    content: str = Field(min_length=3, max_length=2000)


class FeedbackOut(ORM):
    id: int
    customer_id: int
    order_id: int | None
    product_id: int | None
    target_type: str
    rating: int
    content: str
    sentiment_label: str | None
    confidence: float | None
    status: str
    created_at: datetime


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=500)
    session_id: int | None = None


class ChatOut(BaseModel):
    session_id: int
    intent: str | None
    confidence: float
    reply: str
    entities: dict
    suggestions: list[ProductOut]


# ---- Bổ sung cho tính năng Xuất kho & Gợi ý Cosine ----
class StockOutItem(BaseModel):
    variant_id: int | None = None
    code: str | None = None           # SKU / barcode (kênh QR, Excel)
    quantity: int = Field(ge=1)

    @model_validator(mode="after")
    def _need_id_or_code(self):
        if not self.variant_id and not self.code:
            raise ValueError("Cần variant_id hoặc mã SKU / barcode")
        return self


class StockInRequest(BaseModel):
    method: str = Field(pattern="^(tay|excel|qr)$")
    supplier_name: str = Field(min_length=1, max_length=150)
    items: list[StockOutItem] = Field(min_length=1)


class StockOutRequest(BaseModel):
    method: str = Field(pattern="^(tay|excel|qr)$")
    items: list[StockOutItem] = Field(min_length=1)

# --- Cảnh báo hệ thống & Cháy nổ (SystemAlert) ---
class SystemAlertCreate(BaseModel):
    confidence: float
    snapshot_url: str | None = None
    message: str | None = None

class SystemAlertOut(BaseModel):
    id: int
    alert_type: str
    severity: str
    confidence: float | None = None
    snapshot_url: str | None = None
    message: str
    suggested_action: str | None = None
    status: str
    created_at: datetime

    class Config:
        from_attributes = True