from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func, or_
from sqlalchemy.orm import Session
from .. import models, schemas
from ..deps import get_db
from ..serializers import product_out

router = APIRouter(prefix="/api", tags=["Sản phẩm & Danh mục"])


@router.get("/categories")
def categories(db: Session = Depends(get_db)):
    return [{"id": c.id, "name": c.name, "description": c.description} for c in db.scalars(select(models.Category))]


@router.get("/brands")
def brands(category: str | None = None, db: Session = Depends(get_db)):
    q = select(models.Product.brand).where(models.Product.is_active, models.Product.brand.is_not(None)).distinct()
    if category:
        q = q.join(models.Category).where(models.Category.name == category)
    return sorted(b for b in db.scalars(q) if b)


@router.get("/products", response_model=schemas.ProductPage)
def list_products(q: str | None = None, category: str | None = None, brand: str | None = None,
                  min_price: float | None = Query(None, ge=0), max_price: float | None = Query(None, ge=0),
                  ram: int | None = None, in_stock: bool = False,
                  sort: str = Query("newest", pattern="^(newest|price_asc|price_desc)$"),
                  page: int = Query(1, ge=1), limit: int = Query(12, ge=1, le=60),
                  db: Session = Depends(get_db)):
    stmt = select(models.Product).join(models.Category).where(models.Product.is_active)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(models.Product.name.ilike(like), models.Product.brand.ilike(like),
                              models.Product.description.ilike(like)))
    if category:
        stmt = stmt.where(models.Category.name == category)
    if brand:
        stmt = stmt.where(models.Product.brand == brand)
    # Điều kiện theo biến thể (giá, RAM, còn hàng) -> dùng EXISTS
    vc = []
    if min_price is not None: vc.append(models.ProductVariant.sale_price >= min_price)
    if max_price is not None: vc.append(models.ProductVariant.sale_price <= max_price)
    if ram is not None: vc.append(models.ProductVariant.ram_gb == ram)
    if in_stock: vc.append(models.ProductVariant.stock_quantity > 0)
    if vc:
        stmt = stmt.where(select(models.ProductVariant.id).where(
            models.ProductVariant.product_id == models.Product.id, *vc).exists())
    total = db.scalar(select(func.count()).select_from(stmt.subquery()))
    items = db.scalars(stmt.order_by(models.Product.id.desc()).offset(0)).unique().all()
    out = [product_out(p) for p in items]
    if sort == "price_asc": out.sort(key=lambda p: p.price_min)
    elif sort == "price_desc": out.sort(key=lambda p: -p.price_min)
    start = (page - 1) * limit
    return schemas.ProductPage(items=out[start:start + limit], total=total, page=page, limit=limit)


@router.get("/products/{product_id}", response_model=schemas.ProductOut)
def product_detail(product_id: int, db: Session = Depends(get_db)):
    p = db.get(models.Product, product_id)
    if not p or not p.is_active:
        raise HTTPException(404, "Không tìm thấy sản phẩm")
    return product_out(p)


@router.get("/guides", response_model=list[schemas.GuideItem])
def guide_list(db: Session = Depends(get_db)):
    rows = db.scalars(select(models.Product).where(models.Product.is_active,
                                                   models.Product.user_guide.is_not(None))).unique().all()
    return [schemas.GuideItem(product_id=p.id, name=p.name, brand=p.brand, image_url=p.image_url) for p in rows]


@router.get("/guides/{product_id}", response_model=schemas.GuideOut)
def guide_detail(product_id: int, db: Session = Depends(get_db)):
    p = db.get(models.Product, product_id)
    if not p or not p.user_guide:
        raise HTTPException(404, "Sản phẩm chưa có hướng dẫn sử dụng")
    return schemas.GuideOut(product_id=p.id, name=p.name, brand=p.brand, image_url=p.image_url,
                            user_guide=p.user_guide)


@router.get("/recommend/accessories/{variant_id}", response_model=list[schemas.AccessoryOut])
def recommend_accessories(variant_id: int, limit: int = Query(4, ge=1, le=10), db: Session = Depends(get_db)):
    v = db.get(models.ProductVariant, variant_id)
    if not v:
        raise HTTPException(404, "Không tìm thấy biến thể")
    rows = db.execute(
        select(models.ProductAccessory, models.ProductVariant)
        .select_from(models.ProductAccessory)
        .join(models.ProductVariant, models.ProductVariant.id == models.ProductAccessory.accessory_variant_id)
        .where(models.ProductAccessory.product_id == v.product_id, models.ProductVariant.stock_quantity > 0)
        .order_by(models.ProductAccessory.similarity_score.desc()).limit(limit)).all()
    return [schemas.AccessoryOut(variant_id=av.id, product_id=av.product_id, name=av.product.name, color=av.color,
                                 sale_price=av.final_price, stock_quantity=av.stock_quantity,
                                 image_url=av.product.image_url, similarity=pa.similarity_score)
            for pa, av in rows]
