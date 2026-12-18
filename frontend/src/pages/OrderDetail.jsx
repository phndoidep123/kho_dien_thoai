import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, money } from '../api'
import StatusTimeline from '../components/StatusTimeline.jsx'
import TrackingMap from '../components/TrackingMap.jsx'
import FeedbackForm from '../components/FeedbackForm.jsx'

export default function OrderDetail() {
  const { id } = useParams()
  const [o, setO] = useState(null)
  const [err, setErr] = useState('')
  

  const load = () => api(`/orders/${id}`).then(setO).catch((e) => setErr(e.message))
  useEffect(() => { setO(null); load() }, [id]) // eslint-disable-line react-hooks/exhaustive-deps


  if (err && !o) return <p className="text-red-600">{err}</p>
  if (!o) return <p className="py-10 text-center text-slate-500">Đang tải…</p>
  const trackable = ['PAID', 'PREPARING', 'SHIPPING', 'DELIVERED'].includes(o.status)

  return (
    <div className="space-y-4">
      <Link to="/don-hang" className="text-sm text-slate-500 hover:underline">← Đơn hàng của tôi</Link>
      <div className="card space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-bold">Đơn hàng #{o.id}</h1><StatusTimeline status={o.status} /></div>
        <table className="w-full text-sm"><tbody>
          {o.items.map((i) => (
            <tr key={i.variant_id} className="border-t border-slate-100">
              <td className="py-2">{i.name} <span className="text-slate-500">{[i.color, i.ram_gb && `${i.ram_gb}/${i.rom_gb}GB`].filter(Boolean).join(' · ')}</span></td>
              <td className="text-center">× {i.quantity}</td><td className="text-right">{money(i.unit_price * i.quantity)}</td>
            </tr>
          ))}
          <tr className="border-t font-bold"><td colSpan={2} className="py-2">Tổng cộng</td><td className="text-right text-brand-600">{money(o.total_amount)}</td></tr>
        </tbody></table>
        <p className="text-sm text-slate-600">📍 {o.shipping_address}</p>
        {err && <p className="text-sm text-red-600">{err}</p>}
        
      </div>

      {trackable && <div className="card p-4"><h2 className="mb-2 font-semibold">🗺 Theo dõi giao hàng</h2><TrackingMap orderId={o.id} onStatus={() => load()} /></div>}
      {trackable && <FeedbackForm orderId={o.id} items={o.items} />}
    </div>
  )
}