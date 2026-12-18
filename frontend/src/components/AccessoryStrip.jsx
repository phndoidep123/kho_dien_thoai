import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api, money } from '../api'
import { useCart } from '../context/Cart.jsx'

// Gợi ý phụ kiện đi kèm (AI - Cosine Similarity). variantId: biến thể điện thoại làm gốc.
export default function AccessoryStrip({ variantId }) {
  const [list, setList] = useState([])
  const { add } = useCart()
  const nav = useNavigate()

  useEffect(() => {
    if (!variantId) { setList([]); return }
    let on = true
    api(`/recommend/accessories/${variantId}`, { params: { limit: 4 } }).then((d) => on && setList(d)).catch(() => on && setList([]))
    return () => { on = false }
  }, [variantId])

  if (!list.length) return null

  return (
    <section className="mt-6">
      <h3 className="mb-2 font-semibold">✨ Phụ kiện gợi ý cho máy này (AI)</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {list.map((a) => (
          <div key={a.variant_id} className="card flex flex-col p-3 text-sm">
            {/* Bấm vào tên phụ kiện sẽ chuyển hướng sang trang chi tiết và lưu state từ điện thoại nào sang */}
            <button 
              onClick={() => nav(`/san-pham/${a.product_id}`, { state: { fromVariantId: variantId } })} 
              className="text-left font-medium hover:text-brand-600 line-clamp-1"
            >
              {a.name}
            </button>
            <p className="font-semibold text-brand-600">{money(a.sale_price)}</p>
            <p className="text-xs text-slate-500">Độ phù hợp {(a.similarity * 100).toFixed(0)}%</p>
            <button className="btn-outline mt-2 !py-1" onClick={() => add({ variant_id: a.variant_id, name: a.name, color: a.color, price: a.sale_price, stock: a.stock_quantity })}>+ Thêm giỏ</button>
          </div>
        ))}
      </div>
    </section>
  )
}