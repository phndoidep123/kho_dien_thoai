from fastapi import APIRouter, Depends, HTTPException, Query
import difflib
import unicodedata
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_
from typing import Optional, List
from pydantic import BaseModel
from ..deps import get_db, require_roles
from ..models import ProductVariant, Product

def _norm(t: str) -> str:
    t = unicodedata.normalize("NFD", (t or "").lower().replace("đ", "d"))
    return "".join(c for c in t if unicodedata.category(c) != "Mn")

##///////////////////////////////////////////
def _score(keyword: str, v) -> float:
    """Độ tương đồng 0-1 giữa từ khoá và tên/hãng/SKU (không dấu, chịu sai chính tả)."""
    k = _norm(keyword)
    best = 0.0
    for field in (v.product.name, v.product.brand, v.sku):
        f = _norm(field)
        if not f:
            continue
        if k in f:
            best = max(best, 0.8 + 0.2 * len(k) / len(f))
        else:
            best = max(best, difflib.SequenceMatcher(None, k, f).ratio(),
                       max((difflib.SequenceMatcher(None, k, w).ratio() for w in f.split()), default=0))
    return best


router = APIRouter(prefix="/api/locations", tags=["Tra cứu vị trí kho (AI Search)"])


class WarehouseLocationResponse(BaseModel):
    product_variant_id: int
    product_name: str
    brand: str
    sku: Optional[str] = None
    color: Optional[str] = None
    ram_gb: Optional[int] = None
    rom_gb: Optional[int] = None
    stock_quantity: int
    shelf_code: Optional[str] = None
    floor_level: Optional[int] = None
    aisle_code: Optional[str] = None
    image_url: Optional[str] = None


class SearchResultResponse(BaseModel):
    success: bool
    keyword: str
    found: bool
    message: str
    results: List[WarehouseLocationResponse] = []
    suggestions: List[str] = []


@router.get("/search", response_model=SearchResultResponse)
def ai_search_warehouse_location(
    q: str = Query(..., description="Từ khóa nhập vào: Tên sản phẩm hoặc SKU"),
    db: Session = Depends(get_db),
    _user=Depends(require_roles("staff", "admin")),
):
    keyword = q.strip()
    if not keyword:
        raise HTTPException(status_code=400, detail="Từ khóa tìm kiếm không được để trống")

    query = db.query(ProductVariant).join(Product).filter(Product.is_active == True)

    search_filter = or_(
        Product.name.ilike(f"%{keyword}%"),
        Product.brand.ilike(f"%{keyword}%"),
        ProductVariant.sku.ilike(f"%{keyword}%"),
    )

    query = query.options(joinedload(ProductVariant.location))
    variants = query.filter(search_filter).all()
    if not variants:  # tìm gần đúng khi ILIKE không ra kết quả
        cands = query.all()
        scored = [(_score(keyword, v), v) for v in cands]
        variants = [v for sc, v in sorted(scored, key=lambda x: -x[0]) if sc >= 0.6]
    else:
        variants.sort(key=lambda v: -_score(keyword, v))
    variants = variants[:10]

    recommendations = []

    if variants:
        for v in variants:
            recommendations.append(
                WarehouseLocationResponse(
                    product_variant_id=v.id,
                    product_name=v.product.name,
                    brand=v.product.brand,
                    sku=v.sku,
                    color=v.color,
                    ram_gb=v.ram_gb,
                    rom_gb=v.rom_gb,
                    stock_quantity=v.stock_quantity,
                    shelf_code=v.location.shelf if v.location else None,
                    floor_level=v.location.level if v.location else None,
                    aisle_code=v.location.aisle if v.location else None,
                    image_url=v.product.image_url,
                )
            )

        return SearchResultResponse(
            success=True,
            keyword=keyword,
            found=True,
            message=f"Tìm thấy {len(variants)} sản phẩm phù hợp trên sơ đồ kho.",
            results=recommendations,
        )
    else:
        fallback_variants = db.query(Product).filter(Product.is_active == True).limit(3).all()
        suggestions = [p.name for p in fallback_variants]

        return SearchResultResponse(
            success=True,
            keyword=keyword,
            found=False,
            message="Không tìm thấy sản phẩm khớp với từ khóa. Vui lòng xem gợi ý bên dưới.",
            results=[],
            suggestions=suggestions,
        )