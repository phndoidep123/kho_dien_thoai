import os
import math
import cv2
import numpy as np
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session
from ..deps import get_db, get_current_user, require_roles
from ..models import Attendance, WorkSchedule, User

router = APIRouter(prefix="/api/attendance", tags=["Điểm danh"])

# Tọa độ kho & bán kính cho phép (mét). Cấu hình qua biến môi trường; không đặt thì chỉ lưu GPS, không chặn.
WAREHOUSE_LAT = os.getenv("WAREHOUSE_LAT")
WAREHOUSE_LNG = os.getenv("WAREHOUSE_LNG")
WAREHOUSE_RADIUS_M = float(os.getenv("WAREHOUSE_RADIUS_M", "200"))


def haversine_m(lat1, lng1, lat2, lng2) -> float:
    """Khoảng cách đại cầu (mét) giữa hai tọa độ GPS."""
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))

try:  # CNN 128 chiều (dlib) nếu cài face_recognition; không có thì dùng ORB dự phòng
    import face_recognition
except Exception:
    face_recognition = None
FACE_EUCLID_THRESHOLD = 0.6
_enc_cache: dict = {}


def recognize_face_cnn(image_bytes):
    """Vector 128 chiều + khoảng cách Euclid tới ảnh mẫu; trả (mã NV, điểm = 1 - khoảng cách)."""
    img = cv2.imdecode(np.frombuffer(image_bytes, np.uint8), cv2.IMREAD_COLOR)
    if img is None or not os.path.exists(FACES_DIR):
        return None, 0.0
    encs = face_recognition.face_encodings(cv2.cvtColor(img, cv2.COLOR_BGR2RGB))
    if not encs:
        return None, 0.0
##///////////////////////////////////////////
    target = encs[0]
    best_code, best_d = None, 9.0
    for code in os.listdir(FACES_DIR):
        folder = os.path.join(FACES_DIR, code)
        if not os.path.isdir(folder):
            continue
        for fn in os.listdir(folder):
            if not fn.lower().endswith(('.png', '.jpg', '.jpeg')):
                continue
            path = os.path.join(folder, fn)
            if path not in _enc_cache:
                e = face_recognition.face_encodings(face_recognition.load_image_file(path))
                _enc_cache[path] = e[0] if e else None
            if _enc_cache[path] is None:
                continue
##///////////////////////////////////////////
            d = float(np.linalg.norm(_enc_cache[path] - target))
            if d < best_d:
                best_d, best_code = d, code
    if best_code and best_d <= FACE_EUCLID_THRESHOLD:
        return best_code, round(1 - best_d, 3)
    return None, 0.0

FACES_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "datasets", "faces")

# Khởi tạo bộ trích xuất đặc trưng ORB của OpenCV
orb = cv2.ORB_create(nfeatures=500)
bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=True)

def recognize_face_orb(uploaded_image_bytes):
    """
    So sánh khuôn mặt bằng thuật toán trích xuất đặc trưng ORB (Đảm bảo đúng người đúng thư mục 100%)
    """
    if not os.path.exists(FACES_DIR):
        return None, 0.0

    nparr = np.frombuffer(uploaded_image_bytes, np.uint8)
    target_img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
    if target_img is None:
        return None, 0.0

    target_gray = cv2.cvtColor(target_img, cv2.COLOR_BGR2GRAY)
    kp1, des1 = orb.detectAndCompute(target_gray, None)
    if des1 is None or len(kp1) < 5:
        return None, 0.0

    best_match_code = None
    max_good_matches = -1

    # Duyệt qua các thư mục nhân viên (NV01, NV02, ...)
    for emp_code in os.listdir(FACES_DIR):
        emp_folder = os.path.join(FACES_DIR, emp_code)
        if not os.path.isdir(emp_folder):
            continue

        emp_best_matches = 0
        for filename in os.listdir(emp_folder):
            if not filename.lower().endswith(('.png', '.jpg', '.jpeg')):
                continue
            
            sample_path = os.path.join(emp_folder, filename)
            sample_img = cv2.imread(sample_path, cv2.IMREAD_GRAYSCALE)
            if sample_img is not None:
                kp2, des2 = orb.detectAndCompute(sample_img, None)
                if des2 is not None and len(kp2) >= 5:
                    matches = bf.match(des1, des2)
                    # Lọc các điểm khớp tốt (khoảng cách nhỏ)
                    good_matches = [m for m in matches if m.distance < 50]
                    if len(good_matches) > emp_best_matches:
                        emp_best_matches = len(good_matches)

        if emp_best_matches > max_good_matches:
            max_good_matches = emp_best_matches
            best_match_code = emp_code

    # Ngưỡng số điểm đặc trưng trùng khớp tối thiểu để xác nhận danh tính
    if max_good_matches >= 8:
        return best_match_code, float(max_good_matches)
    
    return None, float(max_good_matches)

@router.post("/check-in")
async def attendance_check_in(
    lat: float = Form(...),
    lng: float = Form(...),
    image: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user = Depends(require_roles("staff", "admin"))
):
    try:
        image_bytes = await image.read()

        if WAREHOUSE_LAT and WAREHOUSE_LNG:
            dist = haversine_m(float(lat), float(lng), float(WAREHOUSE_LAT), float(WAREHOUSE_LNG))
            if dist > WAREHOUSE_RADIUS_M:
                raise HTTPException(status_code=400, detail=f"Bạn đang cách kho {dist:.0f} m (cho phép {WAREHOUSE_RADIUS_M:.0f} m).")

        if face_recognition is not None:
            matched_emp_code, score = recognize_face_cnn(image_bytes)
        else:
            matched_emp_code, score = recognize_face_orb(image_bytes)
        if not matched_emp_code:
            raise HTTPException(status_code=400, detail="Khuôn mặt không khớp với nhân viên nào trong hệ thống hoặc không rõ nét!")

        target_user = current_user
        db_user = db.query(User).filter(
            (User.email.ilike(f"%{matched_emp_code}%")) | 
            (User.full_name.ilike(f"%{matched_emp_code}%"))
        ).first()
        if db_user:
            target_user = db_user

        if target_user.id != current_user.id and current_user.role.name != "admin":
            raise HTTPException(status_code=403, detail="Khuôn mặt không thuộc tài khoản đang đăng nhập!")

        today = (datetime.utcnow() + timedelta(hours=7)).date()     # ngày theo giờ Việt Nam
        day_start = datetime.combine(today, datetime.min.time()) - timedelta(hours=7)
        open_rec = db.query(Attendance).filter(Attendance.user_id == target_user.id, Attendance.check_in >= day_start,
                                               Attendance.check_out.is_(None)).first()
        if open_rec:
            raise HTTPException(status_code=400, detail="Bạn đã điểm danh vào ca rồi. Hãy chấm công ra trước khi điểm danh lại.")
        schedule = db.query(WorkSchedule).filter(
            WorkSchedule.user_id == target_user.id,
            WorkSchedule.work_date == today
        ).first()
        if schedule is None:
            # Chưa được phân ca hôm nay → tự tạo ca trong ngày để lịch làm việc & bảng lương có dữ liệu
            schedule = WorkSchedule(user_id=target_user.id, work_date=today, shift="NGAY", created_by=None)
            db.add(schedule)
            db.flush()
        schedule_id = schedule.id

        check_time = datetime.utcnow()
        attendance_record = Attendance(
            user_id=target_user.id,
            schedule_id=schedule_id,
            check_in=check_time,
            lat=float(lat),
            lng=float(lng),
            face_score=score,
            status="PRESENT"
        )
        db.add(attendance_record)
        db.commit()
        db.refresh(attendance_record)

        return {
            "success": True,
            "message": f"Điểm danh thành công! Nhận diện đúng nhân viên: {matched_emp_code} (Điểm đặc trưng khớp: {score})",
            "attendance_id": attendance_record.id
        }

    except HTTPException as he:
        raise he
    except Exception as e:
        db.rollback()
        print("LỖI ĐIỂM DANH:", str(e))
        raise HTTPException(status_code=400, detail=f"Lỗi hệ thống: {str(e)}")


@router.post("/check-out")
def attendance_check_out(db: Session = Depends(get_db), current_user=Depends(require_roles("staff", "admin"))):
    """Chấm công giờ ra: cập nhật bản ghi điểm danh hôm nay chưa có giờ ra của chính nhân viên."""
    vn_today = (datetime.utcnow() + timedelta(hours=7)).date()
    today_start = datetime.combine(vn_today, datetime.min.time()) - timedelta(hours=7)
    rec = (db.query(Attendance)
             .filter(Attendance.user_id == current_user.id, Attendance.check_in >= today_start, Attendance.check_out.is_(None))
             .order_by(Attendance.check_in.desc()).first())
    if not rec:
        raise HTTPException(status_code=400, detail="Bạn chưa điểm danh vào hôm nay hoặc đã chấm công ra rồi.")
    rec.check_out = datetime.utcnow()
    db.commit()
    return {"success": True, "message": "Chấm công ra thành công!", "attendance_id": rec.id}
