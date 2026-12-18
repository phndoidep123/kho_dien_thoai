import os
from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy.orm import Session
from .. import models, schemas
from ..deps import get_db, require_roles, get_optional_user
from ..ws_manager import manager, ADMIN_ROOM
import anyio

# Sửa lại thành prefix="/alerts" để khi kết hợp với /api ở frontend sẽ vừa khít thành /api/alerts
router = APIRouter(prefix="/alerts", tags=["Cảnh báo AI & Cháy nổ"])

@router.post("/fire-detection", status_code=201)
def report_fire_hazard(body: schemas.SystemAlertCreate, db: Session = Depends(get_db),
                       x_camera_key: str | None = Header(None), user=Depends(get_optional_user)):
    # Chỉ camera có khoá CAMERA_KEY hoặc Admin được gửi cảnh báo
    key = os.getenv("CAMERA_KEY")
    if not ((key and x_camera_key == key) or (user and user.role.name == "admin")):
        raise HTTPException(401, "Không có quyền gửi cảnh báo cháy")
    alert = models.SystemAlert(
        alert_type="FIRE_HAZARD",
        severity="CRITICAL",
        confidence=body.confidence,
        snapshot_url=body.snapshot_url,
        message=body.message or "⚠️ CẢNH BÁO: Phát hiện nguy cơ cháy nổ trong kho qua camera AI!",
        status="NEW"
    )
    db.add(alert)
    db.commit()
    db.refresh(alert)

    anyio.from_thread.run(manager.broadcast, ADMIN_ROOM, {
        "type": "FIRE_ALERT",
        "alert_id": alert.id,
        "message": alert.message,
        "snapshot_url": alert.snapshot_url,
        "confidence": alert.confidence
    })

    return {"status": "success", "alert_id": alert.id}

@router.patch("/{alert_id}/ack", dependencies=[Depends(require_roles("admin"))])
def acknowledge_alert(alert_id: int, db: Session = Depends(get_db)):
    alert = db.get(models.SystemAlert, alert_id)
    if alert:
        alert.status = "ACKNOWLEDGED"
        db.commit()
    return {"status": "acknowledged", "alert_id": alert_id}

@router.get("", dependencies=[Depends(require_roles("admin"))], response_model=list[schemas.SystemAlertOut])
def get_alerts(severity: str | None = None, status: str | None = None, db: Session = Depends(get_db)):
    query = db.query(models.SystemAlert)
    if severity:
        query = query.filter(models.SystemAlert.severity == severity)
    if status:
        query = query.filter(models.SystemAlert.status == status)
    return query.order_by(models.SystemAlert.id.desc()).all()