import { Link, useNavigate } from 'react-router-dom'
import { money } from '../api'
import { useCart } from '../context/Cart.jsx'
import AccessoryStrip from '../components/AccessoryStrip.jsx'

export default function Cart() {
  const { items, setQty, remove, total } = useCart()
  const nav = useNavigate()
  if (!items.length) return (
    <div className="py-16 text-center">
      <p className="text-lg">Giỏ hàng đang trống</p>
      <Link to="/" className="btn-primary mt-4">Tiếp tục mua sắm</Link>
    </div>
  )
  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">🛒 Giỏ hàng</h1>
      <div className="card divide-y divide-slate-100">
        {items.map((i) => (
          <div key={i.variant_id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-[10rem] flex-1">
              <p className="font-medium">{i.name}</p>
              <p className="text-xs text-slate-500">{[i.color, i.ram_gb && `${i.ram_gb}/${i.rom_gb}GB`].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="flex items-center gap-2">
              <button className="btn-outline !px-2 !py-1" onClick={() => setQty(i.variant_id, i.quantity - 1)}>−</button>
              <span className="w-6 text-center">{i.quantity}</span>
              <button className="btn-outline !px-2 !py-1" onClick={() => setQty(i.variant_id, i.quantity + 1)}>+</button>
            </div>
            <p className="ml-auto w-28 text-right font-semibold sm:w-32">{money(i.price * i.quantity)}</p>
            <button className="text-sm text-red-500 hover:underline" onClick={() => remove(i.variant_id)}>Xoá</button>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <p className="text-lg">Tạm tính: <b className="text-brand-600">{money(total)}</b></p>
        <button className="btn-primary" onClick={() => nav('/thanh-toan')}>Đặt hàng</button>
      </div>
      <AccessoryStrip variantId={items[0].variant_id} />
    </div>
  )
}
