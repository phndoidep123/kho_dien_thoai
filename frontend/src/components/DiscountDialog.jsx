import { useState } from 'react'
import { api, money } from '../api'
import { Modal, Err, Field } from '../admin/ui.jsx'

// Hộp thoại giảm giá cho Admin. product: { id, name, discount_percent, discount_ends_at }, variants: [{ id, label, price }] (giá GỐC)
export default function DiscountDialog({ product, variants = [], onClose, onDone }) {
  const [pct, setPct] = useState(product.discount_percent || 10)
  const [end, setEnd] = useState(product.discount_ends_at ? product.discount_ends_at.slice(0, 10) : '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const p = Math.min(90, Math.max(0, Number(pct) || 0))
  const after = (price) => Math.round((price * (100 - p)) / 100 / 1000) * 1000

  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); onDone?.(); onClose() } catch (e) { setErr(e.message) } finally { setBusy(false) } }
  const apply = () => run(() => api(`/admin/products/${product.id}/discount`, { method: 'PUT', body: { percent: p, ends_at: end || null } }))
  const clear = () => run(() => api(`/admin/products/${product.id}/discount`, { method: 'DELETE' }))

  return (
    <Modal title={`Giảm giá: ${product.name}`} onClose={onClose}>
      <Err msg={err} />
      <Field label="Phần trăm giảm (1 – 90%)">
        <input className="input" type="number" min={1} max={90} value={pct} onChange={(e) => setPct(e.target.value)} />
      </Field>
      <div className="mt-2 flex flex-wrap gap-2">
        {[5, 10, 15, 20, 30, 50].map((n) => <button key={n} type="button" className={`rounded-full border px-3 py-0.5 text-sm ${p === n ? 'border-brand-500 bg-brand-50' : 'border-slate-300'}`} onClick={() => setPct(n)}>{n}%</button>)}
      </div>
      <div className="mt-3"><Field label="Áp dụng đến hết ngày (bỏ trống = không thời hạn)">
        <input className="input" type="date" value={end} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setEnd(e.target.value)} />
      </Field></div>
      {variants.length > 0 && p > 0 && (
        <table className="mt-3 w-full text-sm"><thead className="text-left text-xs text-slate-500"><tr><th>Phiên bản</th><th className="text-right">Giá gốc</th><th className="text-right">Sau giảm</th></tr></thead>
          <tbody>{variants.map((v) => <tr key={v.id} className="border-t"><td className="py-1">{v.label}</td><td className="text-right text-slate-500 line-through">{money(v.price)}</td><td className="text-right font-semibold text-red-600">{money(after(v.price))}</td></tr>)}</tbody></table>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {product.discount_percent > 0 && <button className="btn-outline mr-auto text-red-600" disabled={busy} onClick={clear}>Gỡ giảm giá</button>}
        <button className="btn-outline" onClick={onClose}>Hủy</button>
        <button className="btn-primary" disabled={busy || p < 1} onClick={apply}>{busy ? 'Đang lưu…' : 'Áp dụng'}</button>
      </div>
    </Modal>
  )
}
