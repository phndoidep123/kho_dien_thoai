# Tuần 6 – Khởi tạo Backend FastAPI & Frontend React.js; Phân hệ Khách hàng

Đề tài: Hệ thống quản lý kho điện thoại di động tích hợp AI (Lê Hoàng Hữu Lộc – 1250080101).

## Cấu trúc
```
backend/    FastAPI (REST + WebSocket), SQLAlchemy ORM 18 bảng theo ERD T3.1, dịch vụ AI nạp từ trained_models/
frontend/   React 18 + Vite + Tailwind CSS (Responsive Mobile/Tablet/Desktop) + Leaflet
```

## Chạy backend
```bash
cd backend
python -m venv .venv && source .venv/bin/activate      # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # bỏ trống DATABASE_URL để chạy thử bằng SQLite; dùng PostgreSQL khi triển khai thật
python train_chatbot.py         # (đã có sẵn trained_models/*.pkl; chạy lại nếu sửa chatbot_intents.json)
python -m app.seed              # nạp dữ liệu mẫu (sản phẩm, phụ kiện + liên kết cosine, tài khoản, 1 đơn đang giao)
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000               # Swagger: http://localhost:8000/docs
```
## Chạy frontend
```bash
cd frontend && npm install && npm run dev                # http://localhost:5173
```
Tài khoản demo: `khach@kho.vn / khach123` (khách) · `ship@kho.vn / ship123` · `admin@kho.vn / admin123` · `nv@kho.vn / nv1234`.

Demo bản đồ realtime: đăng nhập khách → "Đơn hàng" → mở đơn #1 (đang giao), rồi ở terminal khác chạy
`python backend/scripts/simulate_shipper.py 1` (shipper gửi GPS mỗi 5 giây qua WebSocket).

## Phạm vi tuần 6 so với sơ đồ tuần 2–3
| Chức năng Use Case T3.4 | API (T2.6) | Giao diện |
|---|---|---|
| Đăng ký / Đăng nhập | POST /api/auth/register · login · refresh · GET/PUT /api/users/me | /dang-ky, /dang-nhap |
| Tra cứu sản phẩm & thông số | GET /api/products?q&category&brand&min_price&max_price&ram · /products/{id} | Trang chủ (bộ lọc), Chi tiết SP |
| Xem hướng dẫn sử dụng | GET /api/guides · /guides/{product_id} | /huong-dan |
| Chat AI Chatbot | POST /api/chatbot/ask (Intent + NLU, T3.13) | Khung chat nổi |
| Phụ kiện gợi ý | GET /api/recommend/accessories/{variant_id} (Cosine) | Chi tiết SP, Giỏ hàng |
| Tạo đơn + thanh toán | POST /api/orders (409 nếu hết hàng) · POST /api/payments · webhook (T3.9) | Giỏ, Thanh toán, /pay/:code |
| Theo dõi giao hàng | GET /api/orders/{id}/tracking · WS /ws/tracking/{order_id} (T3.10) | Chi tiết đơn + bản đồ |
| Gửi phản hồi | POST /api/feedbacks → TF-IDF + Naive Bayes (T3.12) | Form trong chi tiết đơn |
| Lịch sử đơn hàng | GET /api/orders | /don-hang |

Đã có sẵn khung cho các tuần sau: `/ws/shipper/{order_id}` (tuần 8), `/ws/admin/alerts` và `GET /api/feedbacks/negative` (tuần 9), đủ 18 bảng ORM.

## Điểm khác/bổ sung so với thiết kế tuần 2–3 (cần cập nhật lại sơ đồ nếu muốn khớp 100%)
1. Bảng `products` thêm cột `brand` (ERD chưa có) để lọc theo hãng.
2. Trạng thái thanh toán nằm ở `payments.status`; `orders.status`: PENDING → PAID → PREPARING → SHIPPING → DELIVERED / CANCELLED (ERD không có `orders.payment_status`).
3. Cổng thanh toán đang **mô phỏng** (`/pay/:code`); khi dùng cổng thật chỉ thay `create_payment_url()` và xác thực chữ ký ở webhook.
4. Dùng SQLAlchemy đồng bộ trong route `def` (FastAPI chạy trong threadpool), WebSocket vẫn bất đồng bộ; tạo bảng bằng `create_all`, chuyển sang Alembic ở tuần sau.
5. Gợi ý phụ kiện: cosine similarity trên vector thẻ tương thích (trọng số IDF) + giá; kết quả lưu ở `product_accessories`. (`ai_module/recommender.py` dùng dữ liệu Kaggle retail không có khái niệm phụ kiện điện thoại nên không dùng trực tiếp.)
6. Chatbot: giữ 3 intent gốc trong `chatbot_intents.json`, bổ sung 8 intent (chào hỏi, chụp ảnh, pin, giá rẻ, cao cấp, vận chuyển, thanh toán, cảm ơn). Intent nhận diện bằng TF-IDF ký tự + Logistic Regression; ngân sách/RAM/hãng rút bằng regex rồi truy vấn `product_variants`.


## Phân hệ Nhân viên (bổ sung)
Đăng nhập `nv@kho.vn / nv1234`. Các API bên dưới chỉ cho vai trò `staff` / `admin` (khách hàng nhận 403).

| Chức năng | API | Giao diện |
|---|---|---|
| Điểm danh vào ca (khuôn mặt ORB + GPS thật) | POST /api/attendance/check-in | /attendance |
| Chấm công ra ca | POST /api/attendance/check-out | /attendance |
| Tra cứu vị trí kho | GET /api/locations/search?q= | /tra-cuu-kho |
| Xuất kho (tay / QR-barcode / Excel-CSV) | POST /api/stock-out · POST /api/stock-out/excel (cột `sku`,`quantity`) | /tra-cuu-kho |
| Nhập kho (tay / QR-barcode, kèm nhà cung cấp) | POST /api/stock-in | /tra-cuu-kho |
| Lịch làm việc theo tuần | GET /api/schedules/me?from=&to= | /lich-lam-viec |
| Bảng lương theo tháng (tạm tính / đã chốt) | GET /api/payroll/me?month=YYYY-MM · /me/history | /bang-luong |
| (Admin) phân ca, xem / chốt lương | /api/schedules · /api/payroll · POST /api/payroll/generate · PUT /api/payroll/{id} | — |

- Nạp lịch mẫu cho DB đã có dữ liệu: `python -m app.seed_schedules`.
- Lương = số ca đã điểm danh × lương mỗi ca + thưởng − khấu trừ; ca đã qua mà chưa điểm danh không được tính.
- Ca: `SANG` 06–14, `CHIEU` 14–22, `TOI` 22–06 (giả định, chưa có trong sơ đồ).
- Điểm danh dùng GPS của trình duyệt (cần HTTPS hoặc localhost) và camera; cần thư mục ảnh mẫu `backend/datasets/faces/NVxx/`.


## Phân hệ Shipper (bổ sung)
Đăng nhập `ship@kho.vn / ship123` (tự chuyển tới `/shipper`). Các API chỉ cho vai trò `shipper` (vai trò khác nhận 403).

| Chức năng | API | Giao diện |
|---|---|---|
| Danh sách đơn chờ nhận (đã thanh toán / đã xuất kho, chưa có shipper) | GET /api/shipper/orders/available | /shipper (tab Chờ nhận) |
| Đơn của tôi: đang giao / đã giao | GET /api/shipper/orders/mine?state=active\|done | /shipper (tab Đang giao, Đã giao) |
| Thống kê nhanh | GET /api/shipper/stats | /shipper |
| Nhận đơn (khoá hàng chống 2 người nhận cùng lúc → 409) | POST /api/shipper/orders/{id}/accept | nút "Nhận đơn" |
| Gửi vị trí GPS mỗi 5 giây | WS /ws/shipper/{order_id} (dự phòng: POST /api/shipper/orders/{id}/location) | /shipper/don/:id |
| Xác nhận đã giao (khách thấy đổi trạng thái realtime) | POST /api/shipper/orders/{id}/deliver | nút "Đã giao hàng" |

- Nhận đơn chuyển trạng thái `PAID/PREPARING → SHIPPING`; xác nhận giao chuyển `SHIPPING → DELIVERED` và đẩy `STATUS` qua `/ws/tracking/{order_id}` cho khách.
- Trang chuyến giao dùng `navigator.geolocation` (cần HTTPS hoặc localhost); không có GPS thật có thể dùng `python backend/scripts/simulate_shipper.py <order_id>`.
- Seed mẫu thêm 2 đơn đã thanh toán chưa có shipper; với DB cũ chạy lại `python -m app.seed` trên DB trống hoặc tự tạo đơn `PAID` không có `shipper_id`.
- Chưa có use case "giao thất bại / hoàn hàng" trong sơ đồ nên chưa làm; đơn COD (chưa thanh toán) hiện chỉ hiển thị nhắc thu tiền, chưa ghi nhận thanh toán khi giao.


## Phân hệ Admin (bổ sung)
Đăng nhập `admin@kho.vn / admin123` (tự chuyển tới `/admin`). Toàn bộ `/api/admin/*` chỉ cho vai trò `admin`.

| Chức năng | API | Giao diện |
|---|---|---|
| Dashboard: KPI, doanh thu theo ngày, tồn kho thấp | GET /api/admin/dashboard?days= | /admin |
| Sản phẩm: thêm / sửa / ẩn (xóa mềm), lọc | GET/POST /api/admin/products · PUT/DELETE /products/{id} | /admin/products |
| Biến thể: thêm / sửa (kiểm SKU, barcode, giá bán ≥ giá nhập) | POST /api/admin/products/{id}/variants · PUT /variants/{id} | /admin/products |
| Danh mục | GET/POST /api/admin/categories · PUT /categories/{id} | /admin/products (nút + Danh mục) |
| Tài khoản: tạo, đổi vai trò, khóa / mở (không tự khóa mình) | GET/POST /api/admin/users · PATCH /users/{id} | /admin/users |
| Đơn hàng: lọc, chuyển trạng thái, hủy, phân công shipper | GET /api/admin/orders · PATCH /orders/{id}/status · /assign · GET /shippers | /admin/orders |
| Giám sát nhập / xuất kho + thống kê nhà cung cấp | GET /api/admin/inventory · /suppliers | /admin/inventory |
| Phản ánh tiêu cực & dịch vụ AI (AD-13): chọn mô hình, lọc ngày, xử lý, chỉnh ngưỡng, xuất log CSV/Excel, realtime WS | GET /api/admin/ai/models · /ai/events · PATCH /ai/events/{model}/{id}/resolve · PUT /ai/config/{model} · GET /ai/logs/export | /admin/ai |
| Phân ca & tính lương (dùng API có sẵn) | /api/schedules · /api/payroll | /admin/hr |

- Ngưỡng tin cậy lưu ở `backend/ai_config.json`; ngưỡng "Cảm xúc" được áp dụng thật: phản hồi tiêu cực có độ tin cậy thấp hơn ngưỡng sẽ không đẩy cảnh báo realtime tới Admin.
- Mô hình YOLOv8 / Dự báo hiển thị dữ liệu từ bảng `system_alerts` (hiện chưa có dịch vụ nào ghi vào bảng này → bảng sẽ rỗng); FaceID lấy từ bảng `attendance`.
- Chưa làm: giám sát cháy realtime (YOLOv8), chạy dự báo Random Forest, đề xuất xả hàng, nhập/xuất báo cáo Excel, nhật ký hoạt động (cần bảng log).

## Dự báo nhu cầu (Random Forest) & hàng tồn lâu – Admin › Dự báo & tồn kho
- Mô hình: `backend/app/ai/forecast.py` (`RandomForestRegressor`, dự báo 7 và 30 ngày; đặc trưng: doanh số 7/14/28 ngày, tỷ lệ xu hướng, số ngày từ lần bán cuối, tháng, thứ, % giảm giá, giá). Dự đoán dư so với đường cơ sở (trung bình 28 ngày) → thắng baseline; khoảng 10–90% lấy từ độ phân tán giữa các cây.
- Lần chạy đầu tự huấn luyện (dữ liệu mô phỏng) nếu chưa có `trained_models/forecast_model.pkl`. Khi đã có đơn hàng thật: `cd backend && python scripts/train_forecast.py` hoặc nút **Huấn luyện lại** trên giao diện (trộn chuỗi bán hàng thật vào).
- API (admin): `GET /api/admin/forecast` (bảng dự báo, tồn, số ngày đủ bán, SL nên nhập, trạng thái), `GET /api/admin/forecast/variant/{id}` (biểu đồ), `POST /run` (tạo cảnh báo LOW_STOCK / SLOW_MOVING), `GET /slow-stock?days=30|60|90` (gợi ý giảm 10/20/30%, áp qua `PUT /api/admin/products/{id}/discount`), `GET /model`, `POST /retrain`.

## Camera phát hiện cháy nổ – Admin › Phản ánh & Camera cháy (AI) › chọn YOLOv8
- `backend/app/ai/fire_detector.py`: dùng YOLOv8 nếu có `ultralytics` + `trained_models/fire_yolov8.pt`; nếu không dùng bộ phát hiện OpenCV (mặt nạ màu HSV của lửa + độ nhấp nháy + khói xám chuyển động).
- `backend/app/ai/camera_monitor.py`: luồng nền đọc camera, bỏ phiếu ≥4/10 lần quét vượt ngưỡng (ngưỡng chỉnh ở màn Cấu hình AI), chống lặp 60 giây → lưu ảnh `uploads/fire/…`, tạo `SystemAlert FIRE_HAZARD` và đẩy WebSocket `FIRE_ALERT` tới Admin.
- Biến môi trường: `CAMERA_SOURCE` = `demo` (mặc định, video mô phỏng có nút "Mô phỏng cháy") | `0` (webcam) | đường dẫn video | `rtsp://…`; `CAMERA_AUTOSTART=0` để không tự bật; `CAMERA_KEY` = khoá cho thiết bị ngoài gọi `POST /api/alerts/fire-detection` (header `X-Camera-Key`).
- Luồng xem `GET /api/admin/ai/stream?token=<JWT admin>` (đã bắt xác thực); `/api/admin/camera/{status,start,stop,simulate-fire,test-image}`. `/api/alerts` giờ chỉ Admin.
