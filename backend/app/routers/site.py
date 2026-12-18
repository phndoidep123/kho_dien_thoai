from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from ..deps import get_db
from ..site_content import get_site

router = APIRouter(prefix="/api", tags=["Nội dung web"])


@router.get("/site")
def site_info(db: Session = Depends(get_db)):
    """Công khai: nội dung trang giới thiệu + thông tin liên hệ cho footer."""
    return get_site(db)
