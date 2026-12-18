"""Nạp dữ liệu mẫu: python -m app.seed   (an toàn khi chạy lại: chỉ nạp nếu CSDL còn trống)."""
from datetime import datetime, timedelta
from sqlalchemy import select, func
from .database import Base, engine, SessionLocal
from . import models as m
from .security import hash_password
from .ai.recommender import build_accessory_links

GUIDE_PHONE = """# Hướng dẫn sử dụng {name}

## 1. Khởi động lần đầu
- Giữ nút nguồn 3 giây để bật máy, chọn ngôn ngữ và kết nối Wi-Fi.
- Đăng nhập tài khoản {brand} / Google để đồng bộ danh bạ và ảnh.

## 2. Sạc pin đúng cách
- Dùng củ sạc và cáp chính hãng hoặc đạt chuẩn; tránh vừa sạc vừa chơi game nặng.
- Nên giữ pin trong khoảng 20–80% để tăng tuổi thọ pin.

## 3. Bảo mật
- Thiết lập vân tay / khuôn mặt tại Cài đặt > Bảo mật.
- Bật tính năng Tìm thiết bị để định vị khi thất lạc.

## 4. Bảo hành
- Bảo hành chính hãng 12 tháng; đổi 1-1 trong 30 ngày đầu nếu lỗi nhà sản xuất.
"""

PHONES = [
    # name, brand, desc, chipset, tier, cam, battery, screen, compat, variants[(color,ram,rom,import,sale,stock)]
    ("iPhone 15 Pro Max", "Apple", "Khung titan, chip A17 Pro, camera tele 5x.", "Apple A17 Pro", 5, 48, 4422, '6.7" OLED 120Hz',
     ["usb-c", "magsafe", "ios", "large"], [("Titan tự nhiên", 8, 256, 26_000_000, 29_990_000, 15), ("Titan đen", 8, 512, 31_000_000, 35_990_000, 8)]),
    ("iPhone 15", "Apple", "Dynamic Island, camera chính 48MP, cổng USB-C.", "Apple A16 Bionic", 4, 48, 3349, '6.1" OLED 60Hz',
     ["usb-c", "magsafe", "ios", "medium"], [("Hồng", 6, 128, 17_000_000, 19_990_000, 20), ("Xanh", 6, 256, 20_000_000, 22_990_000, 10)]),
    ("Samsung Galaxy S24 Ultra", "Samsung", "Bút S Pen, camera 200MP, Galaxy AI.", "Snapdragon 8 Gen 3", 5, 200, 5000, '6.8" AMOLED 120Hz',
     ["usb-c", "android", "large", "stylus"], [("Xám titan", 12, 256, 23_000_000, 27_990_000, 12), ("Đen", 12, 512, 26_000_000, 31_990_000, 6)]),
    ("Samsung Galaxy A55 5G", "Samsung", "Thiết kế kim loại, pin bền, giá tầm trung.", "Exynos 1480", 3, 50, 5000, '6.6" AMOLED 120Hz',
     ["usb-c", "android", "medium"], [("Xanh", 8, 128, 8_500_000, 10_490_000, 25), ("Tím", 8, 256, 9_500_000, 11_990_000, 14)]),
    ("Xiaomi 14T Pro", "Xiaomi", "Camera Leica, sạc nhanh 120W.", "Dimensity 9300+", 5, 50, 5000, '6.67" AMOLED 144Hz',
     ["usb-c", "android", "medium"], [("Xám", 12, 256, 12_000_000, 14_990_000, 18), ("Xanh", 12, 512, 14_000_000, 17_490_000, 9)]),
    ("Redmi Note 13 Pro", "Xiaomi", "Camera 200MP, màn AMOLED sáng, giá rẻ.", "Snapdragon 7s Gen 2", 3, 200, 5100, '6.67" AMOLED 120Hz',
     ["usb-c", "android", "medium"], [("Đen", 8, 256, 5_200_000, 6_490_000, 40), ("Tím", 12, 512, 6_500_000, 7_990_000, 22)]),
    ("OPPO Reno11 F 5G", "Oppo", "Chụp chân dung đẹp, sạc nhanh SUPERVOOC.", "Dimensity 7050", 3, 64, 5000, '6.7" AMOLED 120Hz',
     ["usb-c", "android", "medium"], [("Xanh", 8, 256, 6_800_000, 8_490_000, 17)]),
    ("Realme C67", "Realme", "Điện thoại giá rẻ cho sinh viên, pin 5000mAh.", "Snapdragon 685", 2, 108, 5000, '6.72" LCD 90Hz',
     ["usb-c", "android", "medium"], [("Xanh lá", 6, 128, 3_400_000, 4_290_000, 50), ("Đen", 8, 256, 4_100_000, 4_990_000, 0)]),
]
ACCS = [  # name, brand, desc, compat, price, import, stock, color
    ("Ốp lưng MagSafe trong suốt", "Spigen", "Ốp chống sốc, hỗ trợ sạc MagSafe.", ["magsafe", "ios", "medium", "case"], 390_000, 180_000, 60, "Trong suốt"),
    ("Ốp lưng chống sốc Android", "Ringke", "Ốp chống sốc quân đội cho máy Android.", ["android", "medium", "case"], 250_000, 100_000, 80, "Đen"),
    ("Củ sạc nhanh 65W GaN", "Anker", "Sạc nhanh USB-C PD, nhỏ gọn.", ["usb-c", "ios", "android", "charger", "large", "medium"], 690_000, 350_000, 45, "Trắng"),
    ("Sạc không dây MagSafe 15W", "Apple", "Đế sạc không dây từ tính.", ["magsafe", "ios", "charger", "medium"], 1_190_000, 800_000, 20, "Trắng"),
    ("Cáp USB-C to USB-C 2m", "Baseus", "Cáp bện dù 100W, bền.", ["usb-c", "ios", "android", "cable", "medium", "large"], 190_000, 70_000, 120, "Đen"),
    ("Tai nghe Bluetooth TWS", "Soundcore", "Chống ồn chủ động, pin 30 giờ.", ["usb-c", "ios", "android", "audio", "medium", "large"], 1_290_000, 700_000, 35, "Đen"),
    ("Kính cường lực Full màn", "Mipow", "Kính cường lực 9H chống vân tay.", ["ios", "android", "medium", "large", "screen"], 150_000, 40_000, 200, "Trong suốt"),
    ("Pin dự phòng 20000mAh", "Xiaomi", "Sạc nhanh 22.5W, 2 cổng ra.", ["usb-c", "ios", "android", "powerbank", "medium", "large"], 590_000, 330_000, 55, "Đen"),
]


def run():
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        if db.scalar(select(func.count()).select_from(m.Role)):
            print("CSDL đã có dữ liệu - bỏ qua seed."); return
        roles = {n: m.Role(name=n, description=d) for n, d in
                 [("admin", "Quản trị"), ("staff", "Nhân viên kho"), ("shipper", "Shipper"), ("customer", "Khách hàng")]}
        db.add_all(roles.values()); db.flush()
        def U(role, name, email, pw, **kw):
            u = m.User(role_id=roles[role].id, full_name=name, email=email, password_hash=hash_password(pw), **kw)
            db.add(u); return u
        U("admin", "Quản trị viên", "admin@kho.vn", "admin123")
        U("staff", "Nhân viên Kho", "nv@kho.vn", "nv1234", salary_per_shift=300_000)
        ship = U("shipper", "Nguyễn Văn A", "ship@kho.vn", "ship123", phone="0900000000", vehicle_plate="59X1-123.45")
        cust = U("customer", "Lê Khách Hàng", "khach@kho.vn", "khach123", phone="0911222333",
                 address="236B Lê Văn Sỹ, Phường Tân Sơn Hòa, TP.HCM")
        cat_phone, cat_acc = m.Category(name="Điện thoại", description="Điện thoại di động chính hãng"), \
                             m.Category(name="Phụ kiện", description="Ốp lưng, sạc, cáp, tai nghe")
        db.add_all([cat_phone, cat_acc]); db.flush()
        locs = [m.WarehouseLocation(shelf=f"K{i}", level=(i % 3) + 1, aisle=f"D{(i % 2) + 1}", coord_x=i * 2.0, coord_y=1.5)
                for i in range(1, 7)]
        db.add_all(locs); db.flush()
        n = 0
        for name, brand, desc, chip, tier, cam, bat, scr, compat, vs in PHONES:
            p = m.Product(category_id=cat_phone.id, name=name, brand=brand, description=desc,
                          user_guide=GUIDE_PHONE.format(name=name, brand=brand)); db.add(p); db.flush()
            for color, ram, rom, imp, sale, stock in vs:
                n += 1
                db.add(m.ProductVariant(
                    product_id=p.id, location_id=locs[n % len(locs)].id, sku=f"PH{n:04d}", barcode=f"89350000{n:05d}",
                    color=color, ram_gb=ram, rom_gb=rom, import_price=imp, sale_price=sale, stock_quantity=stock,
                    min_threshold=5, last_sold_at=datetime.utcnow() - timedelta(days=n),
                    specs={"chipset": chip, "chip_tier": tier, "camera_mp": cam, "battery_mah": bat,
                           "screen": scr, "os": "iOS" if brand == "Apple" else "Android", "compat": compat}))
        for i, (name, brand, desc, compat, sale, imp, stock, color) in enumerate(ACCS, 1):
            p = m.Product(category_id=cat_acc.id, name=name, brand=brand, description=desc); db.add(p); db.flush()
            db.add(m.ProductVariant(product_id=p.id, location_id=locs[i % len(locs)].id, sku=f"AC{i:04d}",
                                    barcode=f"89360000{i:05d}", color=color, import_price=imp, sale_price=sale,
                                    stock_quantity=stock, specs={"compat": compat}))
        db.commit()
        print("Liên kết phụ kiện (cosine):", build_accessory_links(db))
        # Đơn demo đang giao + vài điểm GPS để thử bản đồ
        v = db.scalar(select(m.ProductVariant).where(m.ProductVariant.sku == "PH0004"))
        o = m.Order(customer_id=cust.id, shipper_id=ship.id, status="SHIPPING", total_amount=v.sale_price,
                    shipping_address="236B Lê Văn Sỹ, Phường Tân Sơn Hòa, TP.HCM")
        o.items.append(m.OrderDetail(variant_id=v.id, quantity=1, unit_price=v.sale_price)); db.add(o); db.flush()
        db.add(m.Payment(order_id=o.id, method="VNPAY", amount=v.sale_price, status="SUCCESS",
                         transaction_code="DEMO0001", paid_at=datetime.utcnow()))
        for i, (la, ln) in enumerate([(10.7380, 106.7217), (10.7450, 106.7100), (10.7520, 106.6900)]):
            db.add(m.ShipmentTracking(order_id=o.id, shipper_id=ship.id, lat=la, lng=ln,
                                      recorded_at=datetime.utcnow() - timedelta(minutes=15 - i * 5)))
        # 2 đơn đã thanh toán, chưa có shipper → hiện ở tab "Chờ nhận" của phân hệ shipper
        for addr in ("12 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP.HCM", "45 Cách Mạng Tháng 8, Phường 6, Quận 3, TP.HCM"):
            w = m.Order(customer_id=cust.id, status="PAID", total_amount=v.sale_price, shipping_address=addr)
            w.items.append(m.OrderDetail(variant_id=v.id, quantity=1, unit_price=v.sale_price)); db.add(w); db.flush()
            db.add(m.Payment(order_id=w.id, method="VNPAY", amount=v.sale_price, status="SUCCESS",
                             transaction_code=f"DEMOPAID{w.id}", paid_at=datetime.utcnow()))
        db.commit()
        try:
            from .seed_schedules import run as seed_schedules
            seed_schedules()
        except Exception as e:      # không để lỗi lịch mẫu làm hỏng seed chính
            print("Bỏ qua lịch làm việc mẫu:", e)
        print("Đã nạp dữ liệu mẫu. Tài khoản: khach@kho.vn/khach123 · admin@kho.vn/admin123 · ship@kho.vn/ship123")


if __name__ == "__main__":
    run()
