import { Link } from 'react-router-dom'
import { money } from '../api'
import { useCart, lineFrom } from '../context/Cart.jsx'

export function Thumb({ product, className = 'h-40' }) {
  if (product.image_url) return <img src={product.image_url} alt={product.name} className={`${className} w-full object-contain`} />
  const isAcc = product.category === 'Phụ kiện'
  return (
    <div className={`${className} flex w-full items-center justify-center rounded-lg bg-gradient-to-br from-brand-100 to-slate-100 text-5xl`}>
      {isAcc ? '🎧' : '📱'}
    </div>
  )
}

export default function ProductCard({ product }) {
  const { add } = useCart()
  const first = product.variants.find((v) => v.stock_quantity > 0)
  const range = product.price_min === product.price_max ? money(product.price_min) : `${money(product.price_min)} – ${money(product.price_max)}`
  return (
    <div className="card flex flex-col p-3">
      <Link to={`/san-pham/${product.id}`}><Thumb product={product} /></Link>
      <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">{product.brand}</p>
      <Link to={`/san-pham/${product.id}`} className="font-semibold leading-snug hover:text-brand-600">{product.name}</Link>
      <p className="mt-1 font-bold text-brand-600">{range}
        {product.discount_percent > 0 && <span className="ml-2 rounded bg-red-500 px-1.5 py-0.5 align-middle text-xs font-semibold text-white">-{product.discount_percent}%</span>}</p>
      {product.discount_percent > 0 && <p className="text-xs text-slate-400 line-through">{product.original_price_min === product.original_price_max ? money(product.original_price_min) : `${money(product.original_price_min)} – ${money(product.original_price_max)}`}</p>}
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        <span className={`text-xs ${product.in_stock ? 'text-emerald-600' : 'text-red-500'}`}>{product.in_stock ? 'Còn hàng' : 'Hết hàng'}</span>
        <button className="btn-primary !px-3 !py-1.5" disabled={!first} onClick={() => add(lineFrom(product, first))}>Thêm giỏ</button>
      </div>
    </div>
  )
}
