import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, money } from '../api'
import { StatusBadge } from '../components/StatusTimeline.jsx'

export default function Orders() {
  const [orders, setOrders] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => { 
    api('/orders')
            .then(setOrders)
      .catch((e) => setErr(e.message)) 
  }, [])

  if (err) return <p className="text-red-600">{err}</p>
  if (!orders) return <p className="py-10 text-center text-slate-500">Đang tải…</p>

  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">📦 Đơn hàng của tôi</h1>
      {!orders.length && <p className="text-slate-500">Bạn chưa có đơn hàng nào.</p>}
      <div className="space-y-3">
        {orders.map((o) => (
          <Link key={o.id} to={`/don-hang/${o.id}`} className="card block p-3 hover:border-brand-500">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>Đơn #{o.id}</b><StatusBadge status={o.status} />
            </div>
            <p className="mt-1 text-sm text-slate-600">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</p>
            <p className="mt-1 text-sm"><span className="text-slate-500">{new Date(o.created_at + 'Z').toLocaleString('vi-VN')}</span> · <b className="text-brand-600">{money(o.total_amount)}</b></p>
          </Link>
        ))}
      </div>
    </div>
  )
}