"""Gợi ý phụ kiện đi kèm bằng Cosine Similarity (cùng kỹ thuật với ai_module/recommender.py).
Mỗi biến thể được biểu diễn bằng vector: các thẻ tương thích (multi-hot) + giá chuẩn hoá.
Điểm tương đồng giữa điện thoại và phụ kiện được lưu ở bảng product_accessories."""
import numpy as np
from sklearn.metrics.pairwise import cosine_similarity
from sqlalchemy import select, delete
from sqlalchemy.orm import Session
from .. import models


def _tags(v: models.ProductVariant) -> set[str]:
    return set((v.specs or {}).get("compat", []))


def build_accessory_links(db: Session, top_k: int = 6) -> int:
    phones = db.scalars(select(models.ProductVariant).join(models.Product).join(models.Category)
                        .where(models.Category.name == "Điện thoại")).all()
    accs = db.scalars(select(models.ProductVariant).join(models.Product).join(models.Category)
                      .where(models.Category.name == "Phụ kiện")).all()
    if not phones or not accs:
        return 0
##///////////////////////////////////////////
    vocab = sorted({t for v in phones + accs for t in _tags(v)})
    pmax = max(float(v.sale_price) for v in phones + accs) or 1.0
    allv = phones + accs
    # trọng số kiểu IDF: thẻ hiếm (magsafe, ios...) quan trọng hơn thẻ chung (usb-c, medium)
    w = {t: np.log(len(allv) / (1 + sum(t in _tags(v) for v in allv))) + 1.0 for t in vocab}

    def vec(v):
        return [w[t] if t in _tags(v) else 0.0 for t in vocab] + [float(v.sale_price) / pmax * 0.3]

    sim = cosine_similarity(np.array([vec(v) for v in phones]), np.array([vec(v) for v in accs]))
    db.execute(delete(models.ProductAccessory))
    n = 0
    seen = set()
    for i, ph in enumerate(phones):
        if ph.product_id in seen:
            continue  # liên kết theo product (ERD: product_accessories.product_id)
        seen.add(ph.product_id)
        for j in np.argsort(-sim[i])[:top_k]:
            if sim[i][j] <= 0:
                continue
            db.add(models.ProductAccessory(product_id=ph.product_id, accessory_variant_id=accs[j].id,
                                           similarity_score=round(float(sim[i][j]), 4)))
            n += 1
    db.commit()
    return n
