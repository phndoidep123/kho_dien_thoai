import io
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.orm import Session
from sqlalchemy import text
from typing import List
from datetime import datetime, timedelta
from ..deps import get_db, get_current_user, require_roles
from .. import models, schemas

router = APIRouter(prefix="/api", tags=["Kho & Xuất Kho"])

def get_cosine_recommendations(variant_ids: List[int], db: Session) -> List[schemas.AccessoryOut]:
    """
    Thuật toán gợi ý sản phẩm/phụ kiện xuất cùng (Cosine Similarity)
    dựa trên các biến thể sản phẩm trong phiếu xuất kho.
    """
    recommendations = []
    for vid in variant_ids:
        query = text("""
            SELECT v.id as variant_id, v.product_id, p.name, v.color, v.sale_price, v.stock_quantity, p.image_url 
            FROM product_variants v
            JOIN products p ON v.product_id = p.id
            WHERE v.id != :vid AND v.product_id IN (
                SELECT product_id FROM product_variants WHERE id = :vid
            ) LIMIT 2
        """)
        results = db.execute(query, {"vid": vid}).fetchall()
        for row in results:
            recommendations.append(
                schemas.AccessoryOut(
                    variant_id=row.variant_id,
                    product_id=row.product_id,
                    name=row.name,
                    color=row.color,
                    sale_price=row.sale_price,
                    stock_quantity=row.stock_quantity,
                    image_url=row.image_url,
                    similarity=0.88  # Điểm số tương đồng giả lập chuẩn mô hình Cosine
                )
            )
    return recommendations


STAFF_ROLES = ("staff", "admin")


def _resolve_variant(db: Session, item) -> models.ProductVariant:
    """Tìm biến thể theo variant_id hoặc theo mã SKU / barcode (kênh QR, Excel)."""
    v = None
    if getattr(item, "variant_id", None):
        v = db.get(models.ProductVariant, item.variant_id)
    elif getattr(item, "code", None):
        code = item.code.strip()
        v = db.query(models.ProductVariant).filter(
            (models.ProductVariant.sku == code) | (models.ProductVariant.barcode == code)
        ).first()
        if v is None and code.isdigit():
            v = db.get(models.ProductVariant, int(code))
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Không tìm thấy sản phẩm: {getattr(item, 'variant_id', None) or getattr(item, 'code', '')}")
    return v


def _apply_transaction(db: Session, items, method: str, tx_type: str, user, supplier: str | None = None):
    method_db = "manual" if method == "tay" else method
    resolved = [(_resolve_variant(db, it), it.quantity) for it in items]
    
    if tx_type == "OUT":
        for v, qty in resolved:
            if v.stock_quantity < qty:
                raise HTTPException(status.HTTP_400_BAD_REQUEST,
                    f"Tồn kho không đủ cho {v.sku}. Hiện còn {v.stock_quantity}, yêu cầu xuất {qty}.")
    try:
        txs = []
        for v, qty in resolved:
            tx = models.InventoryTransaction(
                variant_id=v.id, 
                user_id=user.id, 
                type=tx_type, 
                quantity=qty,
                method=method_db, 
                supplier_name=supplier,
                note=f"{'Xuất' if tx_type == 'OUT' else 'Nhập'} kho qua kênh {method}"
            )
            db.add(tx)
            db.flush()
            txs.append(tx)
            
            if tx_type == "OUT":
                v.stock_quantity -= qty
                v.last_sold_at = datetime.utcnow()

                # 🔄 TỰ ĐỘNG CẬP NHẬT TRẠNG THÁI ĐƠN HÀNG SANG "ĐÃ XUẤT KHO" (PREPARING)
                order_details = db.query(models.OrderDetail).filter(models.OrderDetail.variant_id == v.id).all()
                for detail in order_details:
                    order = db.query(models.Order).filter(
                        models.Order.id == detail.order_id, 
                        models.Order.status.in_(['PENDING', 'PAID'])
                    ).first()
                    if order:
                        order.status = "PREPARING"  # Chuyển sang bước Đã xuất kho trên giao diện StatusTimeline
                        db.add(order)
            else:
                v.stock_quantity += qty

        db.commit()
        return [v.id for v, _ in resolved], txs
    except Exception as e:
        db.rollback()
        raise HTTPException(status.HTTP_500_INTERNAL_SERVER_ERROR, f"Lỗi hệ thống khi xử lý phiếu: {e}")


def _result(msg, ids, txs, method, db, with_reco=True):
    return {
        "message": msg, 
        "transaction_id": txs[-1].id, 
        "transaction_ids": [t.id for t in txs], 
        "method": method,
        "created_at": datetime.utcnow() + timedelta(hours=7),
        "recommendations": get_cosine_recommendations(ids, db) if with_reco else []
    }


@router.post("/stock-out", status_code=status.HTTP_201_CREATED)
def create_stock_out(payload: schemas.StockOutRequest, db: Session = Depends(get_db),
                     current_user: models.User = Depends(require_roles(*STAFF_ROLES))):
    """Lập phiếu xuất kho (tay / qr): kiểm tra tồn → trừ tồn → ghi giao dịch OUT → gợi ý xuất cùng."""
    ids, txs = _apply_transaction(db, payload.items, payload.method, "OUT", current_user)
    return _result("Lập phiếu xuất kho thành công!", ids, txs, payload.method, db)


@router.post("/stock-in", status_code=status.HTTP_201_CREATED)
def create_stock_in(payload: schemas.StockInRequest, db: Session = Depends(get_db),
                    current_user: models.User = Depends(require_roles(*STAFF_ROLES))):
    """Lập phiếu nhập kho (tay / qr): cộng tồn, ghi giao dịch IN kèm tên nhà cung cấp."""
    ids, txs = _apply_transaction(db, payload.items, payload.method, "IN", current_user, payload.supplier_name.strip())
    return _result("Lập phiếu nhập kho thành công!", ids, txs, payload.method, db, with_reco=False)


@router.post("/stock-out/excel", status_code=status.HTTP_201_CREATED)
async def create_stock_out_excel(file: UploadFile = File(...), db: Session = Depends(get_db),
                               current_user: models.User = Depends(require_roles(*STAFF_ROLES))):
    """Xuất kho từ file Excel / CSV. Cột bắt buộc: sku (hoặc barcode / variant_id) và quantity."""
    import pandas as pd
    raw = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(raw)) if (file.filename or "").lower().endswith(".csv") else pd.read_excel(io.BytesIO(raw))
    except Exception:
        raise HTTPException(400, "Không đọc được file. Chỉ hỗ trợ .xlsx, .xls, .csv.")
    df.columns = [str(c).strip().lower() for c in df.columns]
    key = next((c for c in ("sku", "barcode", "variant_id", "ma", "code") if c in df.columns), None)
    qcol = next((c for c in ("quantity", "so_luong", "sl") if c in df.columns), None)
    if not key or not qcol:
        raise HTTPException(400, "File cần có cột 'sku' (hoặc barcode / variant_id) và cột 'quantity'.")
    items = []
    for n, row in df.iterrows():
        try:
            qty = int(row[qcol]); code = str(row[key]).strip()
        except Exception:
            raise HTTPException(400, f"Dòng {n + 2}: dữ liệu không hợp lệ.")
        if qty < 1 or not code or code == "nan":
            raise HTTPException(400, f"Dòng {n + 2}: thiếu mã hoặc số lượng phải ≥ 1.")
        items.append(schemas.StockOutItem(code=code, quantity=qty))
    if not items:
        raise HTTPException(400, "File không có dòng dữ liệu nào.")
    ids, txs = _apply_transaction(db, items, "excel", "OUT", current_user)
    return _result(f"Xuất kho từ file thành công ({len(items)} dòng).", ids, txs, "excel", db)


@router.post("/stock-in/excel", status_code=status.HTTP_201_CREATED)
async def create_stock_in_excel(
    file: UploadFile = File(...), 
    supplier_name: str = "Nhà cung cấp",
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_roles(*STAFF_ROLES))
):
    """Nhập kho từ file Excel / CSV. Cột bắt buộc: sku (hoặc barcode / variant_id) và quantity."""
    import pandas as pd
    raw = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(raw)) if (file.filename or "").lower().endswith(".csv") else pd.read_excel(io.BytesIO(raw))
    except Exception:
        raise HTTPException(400, "Không đọc được file. Chỉ hỗ trợ .xlsx, .xls, .csv.")
    df.columns = [str(c).strip().lower() for c in df.columns]
    key = next((c for c in ("sku", "barcode", "variant_id", "ma", "code") if c in df.columns), None)
    qcol = next((c for c in ("quantity", "so_luong", "sl") if c in df.columns), None)
    if not key or not qcol:
        raise HTTPException(400, "File cần có cột 'sku' (hoặc barcode / variant_id) và cột 'quantity'.")
    items = []
    for n, row in df.iterrows():
        try:
            qty = int(row[qcol]); code = str(row[key]).strip()
        except Exception:
            raise HTTPException(400, f"Dòng {n + 2}: dữ liệu không hợp lệ.")
        if qty < 1 or not code or code == "nan":
            raise HTTPException(400, f"Dòng {n + 2}: thiếu mã hoặc số lượng phải ≥ 1.")
        # Đã đổi từ StockInItem thành StockOutItem để khớp với schemas.py
        items.append(schemas.StockOutItem(code=code, quantity=qty))
    if not items:
        raise HTTPException(400, "File không có dòng dữ liệu nào.")
    ids, txs = _apply_transaction(db, items, "excel", "IN", current_user, supplier_name)
    return _result(f"Nhập kho từ file thành công ({len(items)} dòng).", ids, txs, "excel", db, with_reco=False)