import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, money } from '../api'

const TABS = [['available', '🆕 Chờ nhận'], ['active', '🛵 Đang giao'], ['done', '✅ Đã giao']]

// Phân hệ Shipper: danh sách đơn theo 3 tab + thống kê nhanh
export default function ShipperOrders() {
  const [tab, setTab] = useState('available')
  const [orders, setOrders] = useState(null)
  const [stats, setStats] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(0)

  const load = useCallback(() => {
    setErr('')
    const path = tab === 'available' ? '/shipper/orders/available' : `/shipper/orders/mine?state=${tab}`
    const [p, q] = path.split('?')
    api(p, { params: q ? Object.fromEntries(new URLSearchParams(q)) : undefined }).then(setOrders).catch((e) => setErr(e.message))
    api('/shipper/stats').then(setStats).catch(() => {})
  }, [tab])

  useEffect(() => { setOrders(null); load() }, [load])
  useEffect(() => { if (tab !== 'available') return; const t = setInterval(load, 15000); return () => clearInterval(t) }, [tab, load])

  const accept = async (id) => {
    setBusy(id); setErr('')
    try { 
      await api(`/shipper/orders/${id}/accept`, { method: 'POST' }); 
      setTab('active'); // Chuyển sang tab Đang giao
      load(); // Tải lại ngay lập tức danh sách đơn hàng mới
    }
    catch (e) { 
      setErr(e.message); 
      load(); 
    } 
    finally { 
      setBusy(0); 
    }
  }

  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">🛵 Đơn giao hàng</h1>
      {stats && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[['Chờ nhận', stats.available], ['Đang giao', stats.active], ['Giao hôm nay', stats.delivered_today], ['Tổng đã giao', stats.delivered_total]].map(([l, v]) => (
            <div key={l} className="card p-3 text-center"><div className="text-2xl font-bold text-brand-600">{v}</div><div className="text-xs text-slate-500">{l}</div></div>
          ))}
        </div>
      )}
      <div className="mb-3 flex gap-1">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === k ? 'bg-brand-500 text-white' : 'bg-slate-200 hover:bg-slate-300'}`}>{l}</button>
        ))}
      </div>
      {err && <p className="mb-2 rounded-lg bg-red-50 p-2 text-sm text-red-600">{err}</p>}
      {!orders ? <p className="py-10 text-center text-slate-500">Đang tải…</p> : !orders.length ? (
        <p className="py-10 text-center text-slate-500">{tab === 'available' ? 'Hiện chưa có đơn nào cần giao.' : 'Chưa có đơn nào.'}</p>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => (
            <div key={o.id} className="card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>Đơn #{o.id}</b>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${o.paid ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{o.paid ? 'Đã thanh toán' : 'Thu tiền khi giao'}</span>
              </div>
              <p className="mt-1 text-sm text-slate-600">{o.items.map((i) => `${i.name}${i.color ? ' (' + i.color + ')' : ''} × ${i.quantity}`).join(', ')}</p>
              <p className="mt-1 text-sm">📍 {o.shipping_address}</p>
              <p className="mt-1 text-sm">👤 {o.customer_name}{o.customer_phone && <> · <a className="text-brand-600 underline" href={`tel:${o.customer_phone}`}>{o.customer_phone}</a></>}</p>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <b className="text-brand-600">{money(o.total_amount)}</b>
                {tab === 'available' && <button className="btn-primary" disabled={busy === o.id} onClick={() => accept(o.id)}>{busy === o.id ? 'Đang nhận…' : 'Nhận đơn'}</button>}
                {tab === 'active' && <Link to={`/shipper/don/${o.id}`} className="btn-primary">Mở chuyến giao →</Link>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
