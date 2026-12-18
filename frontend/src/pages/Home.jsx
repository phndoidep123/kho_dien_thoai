import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import ProductCard from '../components/ProductCard.jsx'

// --- Component Banner trưng bày cửa hàng kèm hiệu ứng chuyển slide ---
const SLIDES = [
  {
    id: 1,
    image: '/ke-trung-bay-dien-thoai-1.png',
  },
  {
    id: 2,
    image: '/ke-trung-bay-dien-thoai-6.png',
  },
  {
    id: 3,
    image: '/ke-trung-bay-dien-thoai-7.png',
  }
]

function StoreBanner() {
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % SLIDES.length)
    }, 5000)
    return () => clearInterval(timer)
  }, [])

  const prevSlide = () => setCurrentIndex((prev) => (prev === 0 ? SLIDES.length - 1 : prev - 1))
  const nextSlide = () => setCurrentIndex((prev) => (prev + 1) % SLIDES.length)
  const current = SLIDES[currentIndex]

  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl shadow-lg border border-slate-200 bg-slate-900 group">
      <div className="relative h-64 sm:h-80 md:h-[380px] w-full overflow-hidden">
        <img
          src={current.image}
          alt={current.title}
          className="h-full w-full object-cover transition-all duration-700 ease-in-out brightness-90 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-5 md:p-8 text-white">
          <span className="inline-block mb-2 rounded-md bg-amber-500 px-2.5 py-1 text-xs font-bold tracking-wide uppercase text-slate-950 shadow">
            {current.badge}
          </span>
          <h2 className="text-xl md:text-3xl font-extrabold tracking-tight mb-2 drop-shadow-md">
            {current.title}
          </h2>
          <p className="text-sm md:text-base text-slate-200 max-w-2xl drop-shadow">
            {current.subtitle}
          </p>
        </div>
      </div>

      <button
        onClick={prevSlide}
        className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white backdrop-blur-sm transition-all hover:bg-amber-500 hover:text-slate-950 focus:outline-none shadow-lg"
        aria-label="Previous Slide"
      >
        ❮
      </button>
      <button
        onClick={nextSlide}
        className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white backdrop-blur-sm transition-all hover:bg-amber-500 hover:text-slate-950 focus:outline-none shadow-lg"
        aria-label="Next Slide"
      >
        ❯
      </button>

      <div className="absolute bottom-4 right-6 flex items-center gap-2 z-10">
        {SLIDES.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentIndex(idx)}
            className={`h-2 rounded-full transition-all ${
              currentIndex === idx ? 'w-8 bg-amber-500' : 'w-2 bg-white/50 hover:bg-white'
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  )
}

const PRICE = [
  { label: 'Mọi mức giá', min: '', max: '' },
  { label: 'Dưới 5 triệu', min: '', max: 5_000_000 },
  { label: '5 – 10 triệu', min: 5_000_000, max: 10_000_000 },
  { label: '10 – 20 triệu', min: 10_000_000, max: 20_000_000 },
  { label: 'Trên 20 triệu', min: 20_000_000, max: '' },
]

export default function Home() {
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') ?? ''
  const [f, setF] = useState({ category: 'Điện thoại', brand: '', price: 0, ram: '', in_stock: false, sort: 'newest' })
  const [brands, setBrands] = useState([])
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], total: 0, limit: 12 })
  const [state, setState] = useState('loading')

  useEffect(() => { api('/brands', { params: { category: f.category } }).then(setBrands).catch(() => setBrands([])) }, [f.category])
  useEffect(() => { setPage(1) }, [q, f])

  useEffect(() => {
    let on = true
    setState('loading')
    const p = PRICE[f.price]
    api('/products', { params: { q, category: f.category, brand: f.brand, min_price: p.min, max_price: p.max, ram: f.ram, in_stock: f.in_stock || '', sort: f.sort, page, limit: 12 } })
      .then((d) => { if (on) { setData(d); setState('ok') } })
      .catch(() => on && setState('error'))
    return () => { on = false }
  }, [q, f, page])

  const set = (k, v) => setF((cur) => ({ ...cur, [k]: v }))
  const pages = Math.max(1, Math.ceil(data.total / data.limit))

  return (
    <div>
      {/* Thêm Banner hình ảnh chính trưng bày cửa hàng có nút bấm qua lại */}
      <StoreBanner />

      <div className="mb-4 rounded-2xl bg-gradient-to-r from-brand-500 to-amber-400 p-4 text-white sm:mb-5 sm:p-6 shadow-sm">
        <h1 className="text-xl font-bold sm:text-2xl">Điện thoại chính hãng – Giao nhanh trong ngày</h1>
        <p className="mt-1 text-sm text-white/90">Chat với AI để được tư vấn máy phù hợp nhu cầu và ngân sách của bạn.</p>
      </div>

      <div className="card mb-4 grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 sm:gap-3 lg:grid-cols-6 shadow-sm">
        <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value, brand: '' })}>
          <option>Điện thoại</option><option>Phụ kiện</option>
        </select>
        <select className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)}>
          <option value="">Mọi hãng</option>{brands.map((b) => <option key={b}>{b}</option>)}
        </select>
        <select className="input" value={f.price} onChange={(e) => set('price', Number(e.target.value))}>
          {PRICE.map((p, i) => <option key={p.label} value={i}>{p.label}</option>)}
        </select>
        <select className="input" value={f.ram} onChange={(e) => set('ram', e.target.value)} disabled={f.category !== 'Điện thoại'}>
          <option value="">Mọi RAM</option>{[4, 6, 8, 12].map((r) => <option key={r} value={r}>{r} GB</option>)}
        </select>
        <select className="input" value={f.sort} onChange={(e) => set('sort', e.target.value)}>
          <option value="newest">Mới nhất</option><option value="price_asc">Giá tăng dần</option><option value="price_desc">Giá giảm dần</option>
        </select>
        <label className="flex items-center gap-2 text-sm cursor-pointer"><input type="checkbox" checked={f.in_stock} onChange={(e) => set('in_stock', e.target.checked)} /> Chỉ còn hàng</label>
      </div>

      {q && <p className="mb-3 text-sm">Kết quả cho “<b>{q}</b>” · <button className="text-brand-600 underline" onClick={() => setSp({})}>Xoá tìm kiếm</button></p>}
      {state === 'loading' && <p className="py-10 text-center text-slate-500">Đang tải sản phẩm…</p>}
      {state === 'error' && <p className="py-10 text-center text-red-600">Không kết nối được máy chủ. Hãy chắc chắn backend đang chạy ở cổng 8000.</p>}
      {state === 'ok' && !data.items.length && <p className="py-10 text-center text-slate-500">Không có sản phẩm phù hợp bộ lọc.</p>}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-4">{data.items.map((p) => <ProductCard key={p.id} product={p} />)}</div>

      {pages > 1 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button className="btn-outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Trước</button>
          <span className="text-sm">Trang {page}/{pages}</span>
          <button className="btn-outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>Sau →</button>
        </div>
      )}
    </div>
  )
}