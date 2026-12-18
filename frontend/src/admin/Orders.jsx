import { useState } from 'react'
import { api, money } from '../api'
import { useFetch, Modal, Pager, Badge, Err, Empty, Toast, useToast, fmtTime } from './ui.jsx'

const ST = { PENDING: ['Chờ thanh toán', 'amber'], PAID: ['Đã thanh toán', 'blue'], PREPARING: ['Đang chuẩn bị', 'blue'], SHIPPING: ['Đang giao', 'blue'], DELIVERED: ['Đã giao', 'green'], CANCELLED: ['Đã hủy', 'red'] }

export default function Orders() {
  const [f, setF] = useState({ status: '', q: '', page: 1 })
  const { data, error, reload } = useFetch('/admin/orders', { ...f, size: 10 })
  const shippers = useFetch('/admin/shippers')
  const [d, setD] = useState(null); const t = useToast()
  const set = (k, v) => setF({ ...f, [k]: v, page: k === 'page' ? v : 1 })
  const act = async (fn, ok) => { try { const o = await fn(); t.show(ok); setD(o); reload() } catch (e) { t.show(e.message, 'error') } }
  const move = (o, s) => (s !== 'CANCELLED' || confirm(`Hủy đơn #${o.id}?`)) && act(() => api(`/admin/orders/${o.id}/status`, { method: 'PATCH', body: { status: s } }), `Đơn #${o.id}: ${ST[s][0]}`)
  const assign = (o, id) => act(() => api(`/admin/orders/${o.id}/assign`, { method: 'PATCH', body: { shipper_id: id ? +id : null } }), 'Đã cập nhật shipper')
  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">Quản lý đơn hàng & phân công Shipper</h1>
      <div className="mb-3 flex flex-wrap gap-2"><input className="input !w-48" placeholder="Mã đơn #" value={f.q} onChange={(e) => set('q', e.target.value)} />
        {['', ...Object.keys(ST)].map((s) => <button key={s} className={`rounded-full border px-3 py-1 text-sm ${f.status === s ? 'bg-brand-500 text-white' : 'bg-white'}`} onClick={() => set('status', s)}>{s ? ST[s][0] : 'Tất cả'}</button>)}</div>
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">Mã</th><th>Khách hàng</th><th>Tổng tiền</th><th>Trạng thái</th><th>Shipper</th><th>Ngày đặt</th><th></th></tr></thead>
        <tbody>{data?.items.map((o) => <tr key={o.id} className="border-t"><td className="p-2 font-medium">#{o.id}</td><td>{o.customer}</td><td>{money(o.total_amount)}</td><td><Badge tone={ST[o.status][1]}>{ST[o.status][0]}</Badge></td><td>{o.shipper ?? '—'}</td><td>{fmtTime(o.created_at)}</td>
          <td className="p-2"><button className="btn-outline !py-0.5" onClick={() => setD(o)}>Chi tiết</button></td></tr>)}</tbody></table>{data && !data.items.length && <Empty />}</div>
      {data && <Pager page={data.page} size={data.size} total={data.total} onPage={(p) => set('page', p)} />}
      {d && <Modal title={`Đơn #${d.id}`} onClose={() => setD(null)} wide>
        <div className="mb-2 flex items-center gap-2"><Badge tone={ST[d.status][1]}>{ST[d.status][0]}</Badge>{d.paid && <Badge tone="green">Đã thu tiền</Badge>}</div>
        <p className="text-sm">👤 {d.customer} · {d.customer_phone ?? '—'}<br />📍 {d.shipping_address}</p>
        <table className="my-3 w-full text-sm"><tbody>{d.items.map((i, k) => <tr key={k} className="border-t"><td className="py-1">{i.name} {i.color} <span className="text-slate-400">({i.sku})</span></td><td className="text-right">× {i.quantity}</td><td className="text-right">{money(i.unit_price)}</td></tr>)}
          <tr className="border-t font-bold"><td colSpan={2}>Tổng</td><td className="text-right">{money(d.total_amount)}</td></tr></tbody></table>
        {!['DELIVERED', 'CANCELLED', 'SHIPPING'].includes(d.status) && <div className="mb-3"><label className="mb-1 block text-sm font-medium text-slate-600">Phân công shipper</label>
          <select className="input" value={d.shipper_id ?? ''} onChange={(e) => assign(d, e.target.value)}><option value="">— Chưa phân công (shipper tự nhận) —</option>{shippers.data?.map((s) => <option key={s.id} value={s.id}>{s.full_name} {s.vehicle_plate && `· ${s.vehicle_plate}`}</option>)}</select></div>}
        <div className="flex flex-wrap justify-end gap-2">{d.next.map((s) => <button key={s} className={s === 'CANCELLED' ? 'btn-outline text-red-600' : 'btn-primary'} onClick={() => move(d, s)}>{s === 'CANCELLED' ? 'Hủy đơn' : `→ ${ST[s][0]}`}</button>)}</div></Modal>}
      <Toast {...t} />
    </div>
  )
}
