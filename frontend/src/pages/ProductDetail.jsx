import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, money } from '../api'
import { useCart, lineFrom } from '../context/Cart.jsx'
import ImageGallery from '../components/ImageGallery.jsx'
import AccessoryStrip from '../components/AccessoryStrip.jsx'
import ProductFeedback from '../components/ProductFeedback.jsx'
import DiscountDialog from '../components/DiscountDialog.jsx'
import { useAuth } from '../context/Auth.jsx'

const LABELS = { chipset: 'Chip xử lý', screen: 'Màn hình', camera_mp: 'Camera chính (MP)', battery_mah: 'Pin (mAh)', os: 'Hệ điều hành' }

export default function ProductDetail() {
  const { id } = useParams()
  const nav = useNavigate()
  const { add } = useCart()
  const [p, setP] = useState(null)
  const [err, setErr] = useState('')
  const [sel, setSel] = useState(null)
  const [added, setAdded] = useState(false)
  const { user } = useAuth()
  const [disc, setDisc] = useState(false)
  const load = (keepSel) => api(`/products/${id}`).then((d) => { setP(d); if (!keepSel) setSel((d.variants.find((v) => v.stock_quantity > 0) ?? d.variants[0])?.id) }).catch((e) => setErr(e.message))

  useEffect(() => { setP(null); setErr(''); load(false) }, [id])

  if (err) return <p className="py-10 text-center text-red-600">{err}</p>
  if (!p) return <p className="py-10 text-center text-slate-500">Đang tải…</p>
  const v = p.variants.find((x) => x.id === sel)
  const isPhone = p.category === 'Điện thoại'
  const specRows = v?.specs ? Object.entries(LABELS).filter(([k]) => v.specs[k] != null).map(([k, l]) => [l, v.specs[k]]) : []
  if (v?.ram_gb) specRows.unshift(['RAM / Bộ nhớ', `${v.ram_gb} GB / ${v.rom_gb} GB`])

  const addToCart = () => { add(lineFrom(p, v)); setAdded(true); setTimeout(() => setAdded(false), 1500) }

  // Hàm quay lại trang trước đó (quay về điện thoại khi xem xong phụ kiện)
  const handleBack = () => {
    if (window.history.length > 2) {
      nav(-1);
    } else {
      nav('/');
    }
  }

  return (
    <div>
      <button onClick={handleBack} className="text-sm text-slate-500 hover:underline flex items-center gap-1 mb-2">
        ← Quay lại
      </button>

      <div className="card mt-2 grid gap-6 p-4 md:grid-cols-2">
        <ImageGallery images={p.images?.length ? p.images : (p.image_url ? [p.image_url] : [])} alt={p.name} fallback={p.category === 'Phụ kiện' ? '🎧' : '📱'} className="h-72" />
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">{p.brand}</p>
          <h1 className="text-2xl font-bold">{p.name}</h1>
          <p className="mt-1 text-slate-600">{p.description}</p>
          <p className="mt-3 flex flex-wrap items-baseline gap-2 text-2xl font-bold text-brand-600">{v ? money(v.sale_price) : '—'}
            {v?.discount_percent > 0 && <>
              <span className="text-base font-normal text-slate-400 line-through">{money(v.original_price)}</span>
              <span className="rounded bg-red-500 px-2 py-0.5 text-sm font-semibold text-white">-{v.discount_percent}%</span></>}</p>
          {p.discount_percent > 0 && p.discount_ends_at && <p className="text-xs text-red-500">Giảm giá đến hết ngày {new Date(p.discount_ends_at).toLocaleDateString('vi-VN')}</p>}

          <p className="mt-4 text-sm font-medium">Phiên bản</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {p.variants.map((x) => (
              <button key={x.id} onClick={() => setSel(x.id)} disabled={x.stock_quantity === 0}
                className={`rounded-lg border px-3 py-1.5 text-sm ${x.id === sel ? 'border-brand-500 bg-brand-50' : 'border-slate-300'} disabled:opacity-40`}>
                {x.color}{x.ram_gb ? ` · ${x.ram_gb}/${x.rom_gb}GB` : ''}{x.stock_quantity === 0 ? ' (hết)' : ''}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm">{v?.stock_quantity > 0 ? <span className="text-emerald-600">Còn {v.stock_quantity} sản phẩm</span> : <span className="text-red-500">Hết hàng</span>}</p>

          <div className="mt-4 flex flex-wrap gap-2">
            <button className="btn-primary" disabled={!v || v.stock_quantity === 0} onClick={addToCart}>{added ? '✓ Đã thêm' : 'Thêm vào giỏ'}</button>
            <button className="btn-outline" disabled={!v || v.stock_quantity === 0} onClick={() => { add(lineFrom(p, v)); nav('/gio-hang') }}>Mua ngay</button>
          </div>
          {user?.role === 'admin' && <button className="btn-outline mt-3 border-red-300 text-red-600 hover:bg-red-50" onClick={() => setDisc(true)}>🏷 {p.discount_percent > 0 ? `Giảm giá (đang -${p.discount_percent}%)` : 'Giảm giá sản phẩm'}</button>}
          <br />
          {isPhone && <Link to={`/huong-dan/${p.id}`} className="mt-3 inline-block text-sm text-brand-600 underline">📖 Xem hướng dẫn sử dụng</Link>}
        </div>
      </div>

      {specRows.length > 0 && (
        <section className="card mt-4 p-4">
          <h2 className="mb-2 font-semibold">Thông số kỹ thuật</h2>
          <table className="w-full text-sm"><tbody>
            {specRows.map(([k, val]) => <tr key={k} className="border-t border-slate-100"><td className="w-1/3 py-2 text-slate-500">{k}</td><td>{val}</td></tr>)}
          </tbody></table>
        </section>
      )}
      {isPhone && <AccessoryStrip variantId={sel} />}
      {disc && <DiscountDialog product={p} onClose={() => setDisc(false)} onDone={() => load(true)}
        variants={p.variants.map((x) => ({ id: x.id, price: x.original_price ?? x.sale_price, label: `${x.color ?? ''}${x.ram_gb ? ` · ${x.ram_gb}/${x.rom_gb}GB` : ''}` }))} />}

      {/* Phần hiển thị danh sách đánh giá và form gửi đánh giá ngay trong chi tiết sản phẩm */}
      <ProductFeedback productId={p.id} />
    </div>
  )
}