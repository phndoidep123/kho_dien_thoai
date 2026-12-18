from datetime import date, datetime, timedelta


def vn_today() -> date:
    return (datetime.utcnow() + timedelta(hours=7)).date()

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..deps import get_db, require_roles
from ..models import Attendance, User, WorkSchedule

router = APIRouter(prefix="/api/schedules", tags=["Lịch làm việc"])

DAY_SHIFT = "NGAY"   # chỉ còn một "ca trong ngày", không chia sáng / chiều / tối
SHIFTS = {DAY_SHIFT: "Ca trong ngày"}


class ScheduleCreate(BaseModel):
    user_id: int
    work_date: date


def _out(s: WorkSchedule, att: Optional[Attendance], user: Optional[User] = None):
    today = vn_today()
    if att and att.check_in:
        status = "DONE" if att.check_out else "CHECKED_IN"
    elif s.work_date < today:
        status = "ABSENT"
    else:
        status = "UPCOMING"
    d = {
        "id": s.id, "user_id": s.user_id, "work_date": s.work_date.isoformat(), "shift": DAY_SHIFT,
        "shift_time": "", "status": status,
        "check_in": att.check_in.isoformat() if att and att.check_in else None,
        "check_out": att.check_out.isoformat() if att and att.check_out else None,
    }
    if user:
        d["full_name"] = user.full_name
    return d


def _range(frm: Optional[date], to: Optional[date]):
    t = vn_today()
    frm = frm or t - timedelta(days=t.weekday())   # thứ Hai tuần này
    to = to or frm + timedelta(days=6)
    if to < frm:
        raise HTTPException(400, "Khoảng ngày không hợp lệ")
    if (to - frm).days > 62:
        raise HTTPException(400, "Chỉ xem tối đa 63 ngày một lần")
    return frm, to


def _attendance_map(db: Session, schedules):
    ids = [s.id for s in schedules]
    if not ids:
        return {}
    rows = db.query(Attendance).filter(Attendance.schedule_id.in_(ids)).all()
    return {r.schedule_id: r for r in rows}


@router.get("/me")
def my_schedule(frm: Optional[date] = Query(None, alias="from"), to: Optional[date] = None,
                db: Session = Depends(get_db), user: User = Depends(require_roles("staff", "admin"))):
    """Lịch làm việc của chính nhân viên đăng nhập kèm trạng thái điểm danh từng ca."""
    frm, to = _range(frm, to)
    rows = (db.query(WorkSchedule)
              .filter(WorkSchedule.user_id == user.id, WorkSchedule.work_date >= frm, WorkSchedule.work_date <= to)
              .order_by(WorkSchedule.work_date, WorkSchedule.shift).all())
    att = _attendance_map(db, rows)
    return {"from": frm.isoformat(), "to": to.isoformat(), "shifts": SHIFTS,
            "items": [_out(s, att.get(s.id)) for s in rows]}


@router.get("")
def list_schedules(frm: Optional[date] = Query(None, alias="from"), to: Optional[date] = None,
                   user_id: Optional[int] = None, db: Session = Depends(get_db),
                   _admin: User = Depends(require_roles("admin"))):
    """Admin xem lịch của toàn bộ nhân viên (hoặc một nhân viên)."""
    frm, to = _range(frm, to)
    q = db.query(WorkSchedule, User).join(User, User.id == WorkSchedule.user_id) \
          .filter(WorkSchedule.work_date >= frm, WorkSchedule.work_date <= to)
    if user_id:
        q = q.filter(WorkSchedule.user_id == user_id)
    pairs = q.order_by(WorkSchedule.work_date, WorkSchedule.shift).all()
    att = _attendance_map(db, [s for s, _ in pairs])
    return {"from": frm.isoformat(), "to": to.isoformat(), "shifts": SHIFTS,
            "items": [_out(s, att.get(s.id), u) for s, u in pairs]}


@router.post("", status_code=201)
def create_schedule(body: ScheduleCreate, db: Session = Depends(get_db), admin: User = Depends(require_roles("admin"))):
    """Admin phân công ca cho nhân viên (mỗi nhân viên một ca trong ngày)."""
    target = db.get(User, body.user_id)
    if not target or target.role.name != "staff":
        raise HTTPException(400, "Chỉ phân công ca cho tài khoản nhân viên")
    if db.query(WorkSchedule).filter_by(user_id=body.user_id, work_date=body.work_date).first():
        raise HTTPException(409, "Nhân viên đã có ca trong ngày này")
    s = WorkSchedule(user_id=body.user_id, work_date=body.work_date, shift=DAY_SHIFT, created_by=admin.id)
    db.add(s); db.commit(); db.refresh(s)
    return _out(s, None, target)


@router.delete("/{schedule_id}", status_code=204)
def delete_schedule(schedule_id: int, db: Session = Depends(get_db), _admin: User = Depends(require_roles("admin"))):
    s = db.get(WorkSchedule, schedule_id)
    if not s:
        raise HTTPException(404, "Không tìm thấy ca làm việc")
    if db.query(Attendance).filter(Attendance.schedule_id == s.id).first():
        raise HTTPException(409, "Ca đã có dữ liệu điểm danh, không thể xóa")
    db.delete(s); db.commit()
