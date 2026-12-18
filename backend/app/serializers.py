from . import models, schemas


def variant_out(v: models.ProductVariant) -> schemas.VariantOut:
    return schemas.VariantOut(
        id=v.id, sku=v.sku, color=v.color, ram_gb=v.ram_gb, rom_gb=v.rom_gb, specs=v.specs,
        sale_price=v.final_price, original_price=float(v.sale_price),
        discount_percent=v.product.discount_percent, stock_quantity=v.stock_quantity)


def product_out(p: models.Product) -> schemas.ProductOut:
    variants = [v for v in p.variants]
    prices = [v.final_price for v in variants] or [0.0]
    origin = [float(v.sale_price) for v in variants] or [0.0]
    pct = p.discount_percent
    return schemas.ProductOut(
        id=p.id, name=p.name, brand=p.brand, category=p.category.name, description=p.description,
        image_url=p.image_url, images=p.image_list, price_min=min(prices), price_max=max(prices),
        original_price_min=min(origin), original_price_max=max(origin), discount_percent=pct,
        discount_ends_at=(p.discount.ends_at.isoformat() if pct and p.discount.ends_at else None),
        in_stock=any(v.stock_quantity > 0 for v in variants),
        variants=[variant_out(v) for v in variants])


def user_out(u: models.User) -> schemas.UserOut:
    return schemas.UserOut(id=u.id, full_name=u.full_name, email=u.email, phone=u.phone,
                           address=u.address, role=u.role.name)


def order_out(o: models.Order) -> schemas.OrderOut:
    items = [schemas.OrderItemOut(
        variant_id=d.variant_id, name=d.variant.product.name, color=d.variant.color,
        ram_gb=d.variant.ram_gb, rom_gb=d.variant.rom_gb, quantity=d.quantity,
        unit_price=float(d.unit_price)) for d in o.items]
    return schemas.OrderOut(
        id=o.id, status=o.status, total_amount=float(o.total_amount), shipping_address=o.shipping_address,
        created_at=o.created_at, items=items,
        payments=[schemas.PaymentOut.model_validate(p) for p in o.payments],
        shipper_name=o.shipper.full_name if o.shipper else None,
        shipper_phone=o.shipper.phone if o.shipper else None,
        shipper_plate=o.shipper.vehicle_plate if o.shipper else None)
