"""Nạp lịch làm việc mẫu 14 ngày cho nhân viên (chạy: python -m app.seed_schedules). Có thể chạy lại, không trùng."""
from datetime import datetime, timedelta
from sqlalchemy import select
from .database import SessionLocal
from . import models as m


def run(only_if_empty: bool = False):
    with SessionLocal() as db:
        if only_if_empty and db.scalar(select(m.WorkSchedule.id).limit(1)):
            return
        staff = db.scalars(select(m.User).join(m.Role).where(m.Role.name == "staff")).all()
        today = (datetime.utcnow() + timedelta(hours=7)).date()
        start = today - timedelta(days=today.weekday())
        n = 0
        for u in staff:
            for d in range(14):
                day = start + timedelta(days=d)
                if day.weekday() == 6:      # Chủ nhật nghỉ
                    continue
                shift = "NGAY"
                if not db.scalar(select(m.WorkSchedule).where(m.WorkSchedule.user_id == u.id, m.WorkSchedule.work_date == day)):
                    db.add(m.WorkSchedule(user_id=u.id, work_date=day, shift=shift)); n += 1
        db.commit()
        print(f"Đã thêm {n} ca làm việc mẫu.")


if __name__ == "__main__":
    run()
