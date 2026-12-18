"""Tạo ảnh minh hoạ (SVG, 3 góc nhìn) cho sản phẩm chưa có ảnh, để giao diện/gallery có hình ngay.
Chạy tự động khi backend khởi động (chỉ với sản phẩm chưa có ảnh). Thay bằng ảnh thật trong Admin > Sản phẩm."""
import hashlib
from html import escape
from sqlalchemy import select
from .database import SessionLocal
from . import models as m

PALETTE = {"APPLE": ("#e5e7eb", "#6b7280"), "SAMSUNG": ("#1e3a8a", "#60a5fa"), "XIAOMI": ("#f97316", "#fdba74"),
           "OPPO": ("#16a34a", "#86efac"), "REALME": ("#eab308", "#fde68a"), "VIVO": ("#2563eb", "#93c5fd")}


def _colors(p):
    key = (p.brand or "").upper()
    if key in PALETTE:
        return PALETTE[key]
    h = hashlib.md5((p.name or "x").encode()).hexdigest()
    return f"#{h[:6]}", f"#{h[6:12]}"


def _svg(p, view):
    c1, c2 = _colors(p)
    name = escape(p.name or "")
    acc = (p.category.name == "Phụ kiện") if p.category else False
    body = f'<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs>'
    bg = '<rect width="480" height="480" fill="#ffffff"/>'
    if acc:
        shape = f'<rect x="130" y="130" width="220" height="220" rx="40" fill="url(#g)"/><circle cx="240" cy="240" r="55" fill="#fff" opacity=".85"/>'
        label = f'<text x="240" y="400" text-anchor="middle" font-family="Arial" font-size="20" font-weight="bold" fill="#334155">{name}</text>'
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">{body}{bg}{shape}{label}</svg>'
    if view == 0:    # mặt trước
        phone = (f'<rect x="150" y="50" width="180" height="380" rx="28" fill="#111827"/>'
                 f'<rect x="160" y="62" width="160" height="356" rx="20" fill="url(#g)"/>'
                 f'<rect x="215" y="68" width="50" height="10" rx="5" fill="#111827"/>'
                 f'<text x="240" y="245" text-anchor="middle" font-family="Arial" font-size="16" font-weight="bold" fill="#fff">{name}</text>')
    elif view == 1:  # mặt sau
        phone = (f'<rect x="150" y="50" width="180" height="380" rx="28" fill="url(#g)" stroke="#111827" stroke-width="4"/>'
                 f'<rect x="168" y="68" width="76" height="86" rx="18" fill="#111827" opacity=".85"/>'
                 f'<circle cx="190" cy="92" r="13" fill="#374151"/><circle cx="222" cy="92" r="13" fill="#374151"/><circle cx="206" cy="128" r="13" fill="#374151"/>'
                 f'<circle cx="240" cy="260" r="30" fill="#fff" opacity=".7"/>')
    else:            # nghiêng / hai máy
        phone = (f'<g transform="rotate(-10 200 240)"><rect x="110" y="70" width="150" height="320" rx="24" fill="url(#g)" stroke="#111827" stroke-width="4"/></g>'
                 f'<g transform="rotate(8 300 240)"><rect x="240" y="60" width="150" height="320" rx="24" fill="#111827"/>'
                 f'<rect x="248" y="70" width="134" height="300" rx="16" fill="url(#g)"/></g>')
    label = f'<text x="240" y="462" text-anchor="middle" font-family="Arial" font-size="18" fill="#64748b">{name}</text>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 480">{body}{bg}{phone}{label}</svg>'


def run():
    from .routers.admin import UPLOAD_DIR
    with SessionLocal() as db:
        n = 0
        for p in db.scalars(select(m.Product)).unique().all():
            if p.images or p.image_url:
                continue
            urls = []
            for v in range(1 if (p.category and p.category.name == "Phụ kiện") else 3):
                fn = f"sample_{p.id}_{v}.svg"
                (UPLOAD_DIR / fn).write_text(_svg(p, v), encoding="utf-8")
                urls.append(f"/uploads/{fn}")
            p.images = [m.ProductImage(url=u, position=i) for i, u in enumerate(urls)]
            p.image_url = urls[0]
            n += 1
        db.commit()
        if n:
            print(f"Đã tạo ảnh mẫu cho {n} sản phẩm")
