import random
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from .. import models, schemas
from ..deps import get_db, get_current_user
from ..security import hash_password, verify_password, create_access_token, create_refresh_token, decode_token
from ..serializers import user_out

router = APIRouter(prefix="/api", tags=["Auth & Tài khoản"])

# ================= CẤU HÌNH MAILTRAP =================
SMTP_HOST = "sandbox.smtp.mailtrap.io"
SMTP_PORT = 2525
SMTP_USER = "81720a387773d0"
SMTP_PASS = "bd9d4d2ab85d11"

otp_storage: dict[str, dict] = {}


def _send_mailtrap_otp(to_email: str, otp_code: str, subject_title: str):
    msg = MIMEMultipart()
    msg["From"] = '"Shop DT" <no-reply@shopdt.vn>'
    msg["To"] = to_email
    msg["Subject"] = f"[Shop DT] {subject_title}: {otp_code}"

    html = f"""
    <div style="font-family: sans-serif; line-height: 1.6;">
        <h3>Xin chào,</h3>
        <p>Mã xác thực OTP cho yêu cầu <b>{subject_title}</b> của bạn tại Shop DT là:</p>
        <div style="font-size: 26px; font-weight: bold; color: #d97706; letter-spacing: 6px; margin: 12px 0;">
            {otp_code}
        </div>
        <p>Vui lòng nhập mã này để hoàn tất.</p>
    </div>
    """
    msg.attach(MIMEText(html, "html"))

    try:
        with smtplib.SMTP(SMTP_HOST, SMTP_PORT) as server:
            server.starttls()
            server.login(SMTP_USER, SMTP_PASS)
            server.send_message(msg)
    except Exception as e:
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, f"Lỗi gửi email Mailtrap: {str(e)}")


class VerifyOtpIn(BaseModel):
    email: EmailStr
    otp: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    email: EmailStr
    otp: str
    new_password: str = Field(..., min_length=6)


def _tokens(u: models.User) -> schemas.TokenOut:
    return schemas.TokenOut(
        access_token=create_access_token(u.id, u.role.name),
        refresh_token=create_refresh_token(u.id, u.role.name),
        user=user_out(u),
    )


# ================= ĐĂNG KÝ (CÓ GỬI OTP MAILTRAP) =================
# Bước 1: Kiểm tra email chưa tồn tại -> Lưu tạm thông tin & gửi OTP
@router.post("/auth/register")
def register_step1(body: schemas.RegisterIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    if db.scalar(select(models.User).where(models.User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email đã được đăng ký")

    otp = f"{random.randint(100000, 999999)}"
    otp_storage[email] = {
        "otp": otp,
        "purpose": "register",
        "data": body.model_dump(),
    }
    _send_mailtrap_otp(email, otp, "Xác thực đăng ký tài khoản")
    return {"message": "Mã OTP xác thực đăng ký đã được gửi qua Mailtrap"}


# Bước 2: Xác nhận mã OTP -> Tạo tài khoản chính thức trong DB
@router.post("/auth/register/verify", response_model=schemas.TokenOut, status_code=201)
def register_verify(body: VerifyOtpIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    record = otp_storage.get(email)
    if not record or record["purpose"] != "register" or record["otp"] != body.otp.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã OTP không đúng hoặc đã hết hạn")

    if db.scalar(select(models.User).where(models.User.email == email)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Email đã được đăng ký")

    reg_data = record["data"]
    role = db.scalar(select(models.Role).where(models.Role.name == "customer"))
    user = models.User(
        role_id=role.id,
        full_name=reg_data["full_name"].strip(),
        email=email,
        password_hash=hash_password(reg_data["password"]),
        phone=reg_data.get("phone"),
        address=reg_data.get("address"),
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    del otp_storage[email]
    return _tokens(user)


# ================= ĐĂNG NHẬP TRỰC TIẾP (KHÔNG CẦN OTP) =================
@router.post("/auth/login", response_model=schemas.TokenOut)
def login(body: schemas.LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(select(models.User).where(models.User.email == body.email.lower()))
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email hoặc mật khẩu không đúng")
    if not user.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Tài khoản đã bị khoá")
    return _tokens(user)


# ================= QUÊN MẬT KHẨU (CÓ GỬI OTP MAILTRAP) =================
@router.post("/auth/forgot-password")
def forgot_password(body: ForgotPasswordIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    user = db.scalar(select(models.User).where(models.User.email == email))
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Email chưa được đăng ký trong hệ thống")

    otp = f"{random.randint(100000, 999999)}"
    otp_storage[email] = {"otp": otp, "purpose": "reset"}
    _send_mailtrap_otp(email, otp, "Khôi phục mật khẩu")
    return {"message": "Mã OTP đặt lại mật khẩu đã được gửi qua Mailtrap"}


@router.post("/auth/reset-password")
def reset_password(body: ResetPasswordIn, db: Session = Depends(get_db)):
    email = body.email.lower()
    record = otp_storage.get(email)
    if not record or record["purpose"] != "reset" or record["otp"] != body.otp.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Mã OTP không hợp lệ")

    user = db.scalar(select(models.User).where(models.User.email == email))
    if not user:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Không tìm thấy người dùng")

    user.password_hash = hash_password(body.new_password)
    db.commit()
    del otp_storage[email]
    return {"message": "Đổi mật khẩu thành công"}


@router.post("/auth/refresh", response_model=schemas.TokenOut)
def refresh(body: schemas.RefreshIn, db: Session = Depends(get_db)):
    try:
        data = decode_token(body.refresh_token, "refresh")
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Refresh token không hợp lệ")
    user = db.get(models.User, int(data["sub"]))
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Tài khoản không hợp lệ")
    return _tokens(user)


@router.get("/users/me", response_model=schemas.UserOut)
def me(user: models.User = Depends(get_current_user)):
    return user_out(user)


@router.put("/users/me", response_model=schemas.UserOut)
def update_me(
    body: schemas.UserUpdate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(user, k, v)
    db.commit()
    db.refresh(user)
    return user_out(user)