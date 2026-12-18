import hashlib, hmac, os
from datetime import datetime, timedelta, timezone
import jwt
from .config import settings


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 200_000)
    return f"pbkdf2${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, salt, dk = stored.split("$")
        new = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 200_000)
        return hmac.compare_digest(new.hex(), dk)
    except Exception:
        return False


def _make_token(sub: int, role: str, kind: str, delta: timedelta) -> str:
    now = datetime.now(timezone.utc)
    payload = {"sub": str(sub), "role": role, "type": kind, "iat": now, "exp": now + delta}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_access_token(user_id: int, role: str) -> str:
    return _make_token(user_id, role, "access", timedelta(minutes=settings.ACCESS_TOKEN_MINUTES))


def create_refresh_token(user_id: int, role: str) -> str:
    return _make_token(user_id, role, "refresh", timedelta(days=settings.REFRESH_TOKEN_DAYS))


def decode_token(token: str, expected: str = "access") -> dict:
    data = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    if data.get("type") != expected:
        raise jwt.InvalidTokenError("Sai loại token")
    return data
