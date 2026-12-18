import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api, money } from '../api'
import { useAuth } from '../context/Auth.jsx'
import { useCart } from '../context/Cart.jsx'

export default function Checkout() {
  const { user } = useAuth()
  const { items, total, clear } = useCart()
  const nav = useNavigate()
  const [address, setAddress] = useState(user?.address ?? '')
  const [done, setDone] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  if (done) return (
    <div className="card mx-auto max-w-md space-y-3 p-8 text-center">
      <div className="text-5xl">✅</div>
      <h1 className="text-xl font-bold text-green-700">Thanh toán thành công!</h1>
      <p className="text-sm text-slate-600">Đơn hàng #{done.id} · {money(done.total_amount)}</p>
      <div className="flex justify-center gap-2 pt-2">
        <button className="btn-primary" onClick={() => nav(`/don-hang/${done.id}`)}>Xem đơn hàng</button>
        <button className="btn-outline" onClick={() => nav('/')}>Tiếp tục mua sắm</button>
      </div>
    </div>
  )
  if (!items.length) return <Navigate to="/gio-hang" replace />

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const o = await api('/orders', {
        method: 'POST',
        body: { items: items.map((i) => ({ variant_id: i.variant_id, quantity: i.quantity })), shipping_address: address }
      })
      clear()
      setDone(o)
    } catch (e2) {
      setErr(e2.status === 409 ? `⚠ ${e2.message}. Vui lòng quay lại giỏ hàng để điều chỉnh.` : e2.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="card space-y-4 p-4">
        <h1 className="text-xl font-bold">Thanh toán</h1>
        <div>
          <label className="mb-1 block text-sm font-medium">Địa chỉ giao hàng</label>
          <textarea className="input" rows={3} required minLength={5} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Số nhà, đường, phường, quận/huyện, thành phố" />
        </div>
        {err && <p className="rounded bg-red-50 p-2 text-sm text-red-700">{err}</p>}
      </div>
      <aside className="card h-fit space-y-2 p-4 text-sm">
        <h2 className="font-semibold">Đơn hàng ({items.length} mặt hàng)</h2>
        {items.map((i) => <div key={i.variant_id} className="flex justify-between gap-2"><span>{i.name} × {i.quantity}</span><span>{money(i.price * i.quantity)}</span></div>)}
        <div className="flex justify-between border-t pt-2 text-base font-bold"><span>Tổng</span><span className="text-brand-600">{money(total)}</span></div>
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang xử lý…' : 'Xác nhận & thanh toán'}</button>
      </aside>
    </form>
  )
}