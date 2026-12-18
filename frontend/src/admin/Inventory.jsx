import { useState } from 'react'
import { useFetch, Pager, Badge, Err, Empty, fmtTime } from './ui.jsx'

export default function Inventory() {
  const [tab, setTab] = useState('tx')
  const [f, setF] = useState({ type: '', q: '', from: '', to: '', page: 1 })
  const tx = useFetch('/admin/inventory', { ...f, size: 15 })
  const sup = useFetch('/admin/suppliers')
  const set = (k, v) => setF({ ...f, [k]: v, page: k === 'page' ? v : 1 })
  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">Giám sát nhập / xuất kho & nhà cung cấp</h1>
      <div className="mb-3 flex gap-2">{[['tx', 'Giao dịch kho'], ['sup', 'Nhà cung cấp']].map(([k, l]) => <button key={k} className={`rounded-full border px-3 py-1 text-sm ${tab === k ? 'bg-brand-500 text-white' : 'bg-white'}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'tx' ? <>
        <div className="mb-3 grid gap-2 sm:grid-cols-4"><select className="input" value={f.type} onChange={(e) => set('type', e.target.value)}><option value="">Nhập + Xuất</option><option value="IN">Nhập kho</option><option value="OUT">Xuất kho</option></select>
          <input className="input" placeholder="SKU / nhà cung cấp" value={f.q} onChange={(e) => set('q', e.target.value)} />
          <input type="date" className="input" value={f.from} onChange={(e) => set('from', e.target.value)} /><input type="date" className="input" value={f.to} onChange={(e) => set('to', e.target.value)} /></div>
        <Err msg={tx.error} />
        <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">Thời gian</th><th>Loại</th><th>SKU</th><th>Sản phẩm</th><th className="text-right">SL</th><th>Phương thức</th><th>NCC</th><th>Người thực hiện</th></tr></thead>
          <tbody>{tx.data?.items.map((t) => <tr key={t.id} className="border-t"><td className="p-2">{fmtTime(t.time)}</td><td><Badge tone={t.type === 'IN' ? 'green' : 'amber'}>{t.type === 'IN' ? 'Nhập' : 'Xuất'}</Badge></td><td className="font-medium">{t.sku}</td><td>{t.product}</td>
            <td className={`text-right font-semibold ${t.quantity > 100 ? 'text-red-600' : ''}`}>{t.quantity}{t.quantity > 100 && ' ⚠'}</td><td>{t.method}</td><td>{t.supplier ?? '—'}</td><td>{t.user}</td></tr>)}</tbody></table>
          {tx.data && !tx.data.items.length && <Empty />}</div>
        {tx.data && <Pager page={tx.data.page} size={tx.data.size} total={tx.data.total} onPage={(p) => set('page', p)} />}</> : <>
        <Err msg={sup.error} /><div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">Nhà cung cấp</th><th className="text-right">Số phiếu nhập</th><th className="text-right">Tổng SL</th><th>Lần nhập gần nhất</th></tr></thead>
          <tbody>{sup.data?.map((s) => <tr key={s.supplier} className="border-t"><td className="p-2 font-medium">{s.supplier}</td><td className="text-right">{s.receipts}</td><td className="text-right">{s.quantity}</td><td>{fmtTime(s.last_at)}</td></tr>)}</tbody></table>
          {sup.data && !sup.data.length && <Empty text="Chưa có phiếu nhập kèm nhà cung cấp" />}</div></>}
    </div>
  )
}
