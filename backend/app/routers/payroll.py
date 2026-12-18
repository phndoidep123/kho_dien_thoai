import calendar
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..deps import get_db, require_roles
from ..models import Attendance, Payroll, User, WorkSchedule

router = APIRouter(prefix="/api/payroll", tags=["Bảng lương"])


class AdjustBody(BaseModel):
    bonus: float = Field(0, ge=0)
    deduction: float = Field(0, ge=0)


def _month_range(month: Optional[str]):
    """month dạng 'YYYY-MM' (mặc định tháng hiện tại) → (ngày đầu, ngày cuối)."""
    if not month:
        t = (datetime.utcnow() + timedelta(hours=7)).date(); y, m = t.year, t.month
    else:
        try:
            y, m = (int(x) for x in month.split("-")); date(y, m, 1)
        except Exception:
            raise HTTPException(400, "Tháng không hợp lệ, định dạng đúng: YYYY-MM")
    return date(y, m, 1), date(y, m, calendar.monthrange(y, m)[1])


def _worked_shifts(db: Session, user_id: int, first: date, last: date):
    """Các ca trong tháng của nhân viên kèm điểm danh; ca tính lương = đã điểm danh vào ca."""
    rows = (db.query(WorkSchedule).filter(WorkSchedule.user_id == user_id, WorkSchedule.work_date >= first, WorkSchedule.work_date <= last)
              .order_by(WorkSchedule.work_date, WorkSchedule.shift).all())
    att = {a.schedule_id: a for a in db.query(Attendance).filter(Attendance.schedule_id.in_([r.id for r in rows] or [0])).all()}
    items = []
    for s in rows:
        a = att.get(s.id)
        counted = bool(a and a.check_in)
        items.append({"schedule_id": s.id, "work_date": s.work_date.isoformat(), "shift": s.shift, "counted": counted,
                      "check_in": a.check_in.isoformat() if a and a.check_in else None,
                      "check_out": a.check_out.isoformat() if a and a.check_out else None})
    return items


def _row(p: Payroll, user: Optional[User] = None):
    d = {"id": p.id, "user_id": p.user_id, "month": p.month.strftime("%Y-%m"), "total_shifts": p.total_shifts,
         "salary_per_shift": float(p.salary_per_shift), "bonus": float(p.bonus), "deduction": float(p.deduction),
         "finalized": True}
    if user:
        d["full_name"] = user.full_name
    return d


@router.get("/me")
def my_payroll(month: Optional[str] = None, db: Session = Depends(get_db), user: User = Depends(require_roles("staff", "admin"))):
    """Bảng lương tháng của chính nhân viên. Nếu admin chưa chốt: trả bản tạm tính từ số ca đã điểm danh."""
    first, last = _month_range(month)
    items = _worked_shifts(db, user.id, first, last)
    worked = sum(1 for i in items if i["counted"])
    p = db.query(Payroll).filter(Payroll.user_id == user.id, Payroll.month == first).first()
    if p:
        data = _row(p)
    else:
        per = float(user.salary_per_shift or 0)
        data = {"id": None, "user_id": user.id, "month": first.strftime("%Y-%m"), "total_shifts": worked, "salary_per_shift": per,
                "bonus": 0.0, "deduction": 0.0, "finalized": False}
    data.update({"scheduled_shifts": len(items), "absent_shifts": sum(1 for i in items if not i["counted"] and date.fromisoformat(i["work_date"]) < (datetime.utcnow() + timedelta(hours=7)).date()),
                 "shifts": items})
    return data


@router.get("/me/history")
def my_history(db: Session = Depends(get_db), user: User = Depends(require_roles("staff", "admin"))):
    rows = db.query(Payroll).filter(Payroll.user_id == user.id).order_by(Payroll.month.desc()).limit(24).all()
    return [_row(p) for p in rows]


@router.get("")
def list_payroll(month: Optional[str] = None, db: Session = Depends(get_db), _a: User = Depends(require_roles("admin"))):
    first, _ = _month_range(month)
    pairs = db.query(Payroll, User).join(User, User.id == Payroll.user_id).filter(Payroll.month == first).order_by(User.full_name).all()
    return {"month": first.strftime("%Y-%m"), "items": [_row(p, u) for p, u in pairs]}


@router.post("/generate")
def generate_payroll(month: Optional[str] = Query(None), db: Session = Depends(get_db), _a: User = Depends(require_roles("admin"))):
    """Chốt / tính lại lương tháng cho mọi nhân viên (giữ nguyên thưởng & khấu trừ đã nhập)."""
    first, last = _month_range(month)
    staff = db.query(User).filter(User.is_active == True).join(User.role).filter_by(name="staff").all()  # noqa: E712
    n = 0
    for u in staff:
        worked = sum(1 for i in _worked_shifts(db, u.id, first, last) if i["counted"])
        p = db.query(Payroll).filter(Payroll.user_id == u.id, Payroll.month == first).first()
        per = float(u.salary_per_shift or 0)
        if p:
            p.total_shifts = worked; p.salary_per_shift = per
        else:
            db.add(Payroll(user_id=u.id, month=first, total_shifts=worked, salary_per_shift=per, bonus=0, deduction=0))
        n += 1
    db.commit()
    return {"month": first.strftime("%Y-%m"), "employees": n}


@router.put("/{payroll_id}")
def adjust_payroll(payroll_id: int, body: AdjustBody, db: Session = Depends(get_db), _a: User = Depends(require_roles("admin"))):
    p = db.get(Payroll, payroll_id)
    if not p:
        raise HTTPException(404, "Không tìm thấy bảng lương")
    p.bonus = body.bonus; p.deduction = body.deduction
    db.commit(); db.refresh(p)
    return _row(p)
