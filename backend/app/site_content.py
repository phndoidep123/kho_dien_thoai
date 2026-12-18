"""Nội dung web do Admin chỉnh được (trang giới thiệu + thông tin liên hệ ở footer). Lưu ở bảng site_settings."""
from sqlalchemy.orm import Session
from . import models

DEFAULTS = {
    "about_title": "Về Kho Điện Thoại",
    "about_content": (
        "## Chúng tôi là ai\n"
        "Kho Điện Thoại là cửa hàng bán lẻ và kho điện thoại di động ứng dụng công nghệ AI, mang đến cho khách hàng "
        "những dòng máy chính hãng cùng phụ kiện đi kèm với giá minh bạch và dịch vụ tận tâm.\n\n"
        "## Sứ mệnh\n"
        "Giúp mỗi khách hàng chọn được chiếc điện thoại phù hợp nhu cầu và ngân sách, mua sắm nhanh chóng, "
        "nhận hàng an toàn và được hỗ trợ sau bán hàng đầy đủ.\n\n"
        "## Điểm nổi bật\n"
        "- Sản phẩm chính hãng, thông số kỹ thuật chi tiết, có hướng dẫn sử dụng cho từng thiết bị.\n"
        "- AI Chatbot tư vấn dòng máy theo nhu cầu và ngân sách.\n"
        "- Gợi ý phụ kiện tương thích đi kèm.\n"
        "- Theo dõi vị trí đơn hàng của shipper theo thời gian thực trên bản đồ.\n"
        "- Tiếp nhận và xử lý phản ánh của khách hàng kịp thời.\n\n"
        "## Liên hệ\n"
        "Thông tin liên hệ được hiển thị ở cuối trang. Mọi góp ý xin gửi về email của cửa hàng."
    ),
    "store_name": "Kho Điện Thoại",
    "store_address": "TP. Hồ Chí Minh",
    "store_phone": "1900 0000",
    "store_email": "support@khodienthoai.vn",
    "store_hours": "8:00 – 21:00 (Thứ 2 – Chủ nhật)",
}
LIMITS = {"about_content": 20000}


def get_site(db: Session) -> dict:
    out = dict(DEFAULTS)
    for r in db.query(models.SiteSetting).all():
        if r.key in DEFAULTS:
            out[r.key] = r.value
    return out


def save_site(db: Session, data: dict) -> dict:
    for k, v in data.items():
        if k not in DEFAULTS:
            continue
        v = (v or "").strip()
        if len(v) > LIMITS.get(k, 300):
            raise ValueError(f"Nội dung '{k}' quá dài")
        row = db.get(models.SiteSetting, k)
        if row: row.value = v
        else: db.add(models.SiteSetting(key=k, value=v))
    db.commit()
    return get_site(db)
