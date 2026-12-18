import { useEffect, useState } from 'react'
import { api } from '../api'

const TARGETS = [['product', 'Sản phẩm'], ['service', 'Dịch vụ cửa hàng'], ['shipper', 'Shipper']]

export default function FeedbackForm({ orderId, items = [] }) {
  const products = []
  const seen = new Set()
  for (const it of items) {
    const pid = it.product_id
    if (pid && !seen.has(pid)) {
      seen.add(pid)
      products.push({ id: pid, name: it.name })
    }
  }

  const [allMine, setAllMine] = useState([])
  const [target, setTarget] = useState('product')
  const [productId, setProductId] = useState(products[0]?.id || '')
  const [rating, setRating] = useState(5)
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [isErr, setIsErr] = useState(false)

  const load = () => api('/feedbacks/mine').then(setAllMine).catch(() => {})
  useEffect(() => { load() }, [orderId]) // eslint-disable-line react-hooks/exhaustive-deps

  const orderFeedbacks = allMine.filter((x) => x.order_id === orderId)

  // Kiểm tra xem tab hiện tại đã được đánh giá chưa
  const alreadyReviewed =
    target === 'product'
      ? allMine.some(
          (x) =>
            x.target_type === 'product' &&
            (productId ? x.product_id === Number(productId) : x.order_id === orderId)
        )
      : orderFeedbacks.some((x) => x.target_type === target)

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setMsg(''); setIsErr(false)
    try {
      await api('/feedbacks', {
        method: 'POST',
        body: {
          order_id: orderId,
          product_id: target === 'product' && productId ? Number(productId) : null,
          target_type: target,
          rating: Number(rating),
          content: content.trim(),
        },
      })
      setContent(''); setMsg('Cảm ơn bạn đã gửi phản hồi!'); load()
    } catch (x) {
      setIsErr(true); setMsg(x.message)
    }
    setBusy(false)
  }

  return (
    <section className="card p-4">
      <h2 className="mb-2 font-semibold">⭐ Gửi đánh giá / phản hồi</h2>

      <div className="mb-3 flex gap-2">
        {TARGETS.map(([k, l]) => (
          <button
            type="button"
            key={k}
            onClick={() => { setTarget(k); setMsg(''); setIsErr(false) }}
            className={`rounded-full border px-3 py-1 text-sm ${target === k ? 'border-brand-500 bg-brand-50 font-medium' : 'border-slate-300'}`}
          >
            {l}
          </button>
        ))}
      </div>

      {target === 'product' && products.length > 1 && (
        <div className="mb-2">
          <select
            className="input text-sm"
            value={productId}
            onChange={(e) => { setProductId(e.target.value); setMsg('') }}
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </select>
        </div>
      )}

      {alreadyReviewed ? (
        <p className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">
          ✔ Bạn đã gửi đánh giá cho mục này rồi (mỗi tài khoản chỉ được đánh giá 1 lần).
        </p>
      ) : (
        <form onSubmit={submit} className="space-y-2">
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-600">Số sao:</label>
            <select
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white p-1.5 text-sm font-semibold text-amber-600"
            >
              <option value="5">★★★★★ (5 sao)</option>
              <option value="4">★★★★☆ (4 sao)</option>
              <option value="3">★★★☆☆ (3 sao)</option>
              <option value="2">★★☆☆☆ (2 sao)</option>
              <option value="1">★☆☆☆☆ (1 sao)</option>
            </select>
          </div>

          <textarea
            className="input"
            rows={3}
            required
            minLength={3}
            maxLength={2000}
            placeholder="Chia sẻ trải nghiệm của bạn…"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <button className="btn-primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi phản hồi'}</button>
          {msg && <span className={`ml-3 text-sm ${isErr ? 'text-red-600' : 'text-emerald-600'}`}>{msg}</span>}
        </form>
      )}

      {orderFeedbacks.length > 0 && (
        <ul className="mt-3 space-y-1 border-t pt-3 text-sm">
          {orderFeedbacks.map((f) => (
            <li key={f.id} className="flex items-center gap-2">
              <span>{f.sentiment_label === 'positive' ? '😊' : f.sentiment_label === 'negative' ? '😞' : '😐'}</span>
              {f.rating && <span className="font-bold text-amber-500">{"★".repeat(f.rating)}</span>}
              <span>{f.content}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}