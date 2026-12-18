import { useState } from 'react'
import { api, money } from '../api'
import { useFetch, Badge, Err, Empty, Pager, Modal, useToast, Toast } from './ui'

const ST = { CRITICAL: ['red', 'Cần nhập gấp'], WARNING: ['amber', 'Sắp hết'], OK: ['green', 'Ổn định'], OVERSTOCK: ['blue', 'Tồn dư'] }

function Chart({ d }) {
  const all = [...d.history, ...d.forecast], max = Math.max(1, ...all.map((p) => p.value)), W = 640, H = 160
  const x = (i) => (i / (all.length - 1)) * W, y = (v) => H - (v / max) * (H - 10) - 4
  const line = (arr, off) => arr.map((p, i) => `${i ? 'L' : 'M'}${x(i + off).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ')
  const n = d.history.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded border bg-white">
      <line x1={x(n - 1)} x2={x(n - 1)} y1="0" y2={H} stroke="#cbd5e1" strokeDasharray="4" />
      <path d={line(d.history, 0)} fill="none" stroke="#475569" strokeWidth="1.5" />
      <path d={line(d.forecast, n)} fill="none" stroke="#ea580c" strokeWidth="2" strokeDasharray="5 3" />
      <text x="6" y="12" fontSize="10" fill="#475569">Đã bán (60 ngày)</text>
      <text x={W - 6} y="12" fontSize="10" fill="#ea580c" textAnchor="end">Dự báo 30 ngày (Random Forest)</text>
    </svg>
  )
}

function Demand() {
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [page, setPage] = useState(1)
  const { data, error, loading, reload } = useFetch('/admin/forecast', { q, status, page, size: 12 })
  const [sel, setSel] = useState(null); const [detail, setDetail] = useState(null); const [busy, setBusy] = useState(false); const t = useToast()
  const open = async (r) => { setSel(r); setDetail(null); try { setDetail(await api(`/admin/forecast/variant/${r.variant_id}`)) } catch (e) { t.show(e.message, 'error') } }
  const run = async () => { setBusy(true); try { const r = await api('/admin/forecast/run', { method: 'POST' }); t.show(`Đã chạy dự báo ${r.variants} biến thể: tạo ${r.created}, cập nhật ${r.updated} cảnh báo.`) } catch (e) { t.show(e.message, 'error') } finally { setBusy(false) } }
  const retrain = async () => { if (!confirm('Huấn luyện lại mô hình bằng dữ liệu bán hàng hiện tại?')) return; setBusy(true); try { await api('/admin/forecast/retrain', { method: 'POST' }); t.show('Đã huấn luyện lại mô hình.'); reload() } catch (e) { t.show(e.message, 'error') } finally { setBusy(false) } }
  const meta = data?.model
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <input className="input !w-56" placeholder="Tìm SKU / tên sản phẩm" value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} />
        <select className="input !w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}><option value="">Tất cả trạng thái</option>{Object.entries(ST).map(([k, v]) => <option key={k} value={k}>{v[1]}</option>)}</select>
        <div className="ml-auto flex gap-2"><button className="btn-outline" disabled={busy} onClick={retrain}>↻ Huấn luyện lại</button><button className="btn-primary" disabled={busy} onClick={run}>⚡ Chạy dự báo & tạo cảnh báo</button></div>
      </div>
      {data?.counts && <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">{Object.entries(ST).map(([k, v]) => <button key={k} onClick={() => { setStatus(status === k ? '' : k); setPage(1) }} className={`card p-3 text-left ${status === k ? 'ring-2 ring-orange-400' : ''}`}><div className="text-xs text-slate-500">{v[1]}</div><div className="text-2xl font-bold">{data.counts[k]}</div></button>)}</div>}
      {meta?.metrics && <p className="mb-2 text-xs text-slate-500">Mô hình Random Forest · huấn luyện {meta.trained_at?.slice(0, 16).replace('T', ' ')} · sai số 7 ngày MAE {meta.metrics.h7?.mae?.toFixed?.(1)} (R² {meta.metrics.h7?.r2?.toFixed?.(2)}), 30 ngày MAE {meta.metrics.h30?.mae?.toFixed?.(1)} (R² {meta.metrics.h30?.r2?.toFixed?.(2)}).</p>}
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">SKU</th><th>Sản phẩm</th><th>Tồn</th><th>Đã bán 28 ngày</th><th>Dự báo 7 ngày</th><th>Dự báo 30 ngày</th><th>Đủ bán</th><th>Nên nhập</th><th>Trạng thái</th></tr></thead>
        <tbody>{data?.items?.map((r) => <tr key={r.variant_id} className="cursor-pointer border-t hover:bg-slate-50" onClick={() => open(r)}>
          <td className="p-2 font-medium">{r.sku}</td><td>{r.product}{r.color && <span className="text-slate-500"> · {r.color}</span>}</td><td>{r.stock}</td><td>{r.sold_28d}</td>
          <td>{r.forecast_7d}<span className="text-xs text-slate-400"> ({r.forecast_7d_low}–{r.forecast_7d_high})</span></td>
          <td>{r.forecast_30d}<span className="text-xs text-slate-400"> ({r.forecast_30d_low}–{r.forecast_30d_high})</span></td>
          <td>{r.days_of_cover == null ? '—' : `${r.days_of_cover} ngày`}</td><td className="font-semibold">{r.reorder_qty > 0 ? `+${r.reorder_qty}` : '—'}</td>
          <td><Badge tone={ST[r.status][0]}>{ST[r.status][1]}</Badge></td></tr>)}</tbody></table>
        {data && !data.items.length && <Empty text="Không có biến thể phù hợp." />}{loading && !data && <Empty text="Đang tải…" />}</div>
      {data && <Pager page={data.page} size={data.size} total={data.total} onPage={setPage} />}
      {sel && <Modal wide title={`${sel.sku} – ${sel.product}`} onClose={() => setSel(null)}>
        {!detail ? <Empty text="Đang tải…" /> : <>
          <Chart d={detail} />
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <div><dt className="text-xs text-slate-500">Tồn kho</dt><dd className="font-semibold">{detail.stock} (ngưỡng {detail.threshold})</dd></div>
            <div><dt className="text-xs text-slate-500">Dự báo 30 ngày</dt><dd className="font-semibold">{detail.forecast_30d}</dd></div>
            <div><dt className="text-xs text-slate-500">Đủ bán</dt><dd className="font-semibold">{detail.days_of_cover == null ? '—' : `${detail.days_of_cover} ngày`}</dd></div>
            <div><dt className="text-xs text-slate-500">Gợi ý nhập</dt><dd className="font-semibold">{detail.reorder_qty}</dd></div></dl>
          <p className="mt-2 text-xs text-slate-500">Khoảng trong ngoặc là dải tin cậy 10–90% từ độ phân tán dự đoán của các cây trong rừng.</p></>}
      </Modal>}
      <Toast {...t} />
    </div>
  )
}

function Slow() {
  const [days, setDays] = useState(30)
  const { data, error, loading, reload } = useFetch('/admin/forecast/slow-stock', { days })
  const [pick, setPick] = useState(null); const [pct, setPct] = useState(10); const [busy, setBusy] = useState(false); const t = useToast()
  const apply = async () => {
    setBusy(true)
    try { await api(`/admin/products/${pick.product_id}/discount`, { method: 'PUT', body: { percent: pct } }); t.show(`Đã giảm giá ${pct}% cho ${pick.product}.`); setPick(null); reload() }
    catch (e) { t.show(e.message, 'error') } finally { setBusy(false) }
  }
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2"><label className="text-sm">Không bán được từ <select className="input !inline-block !w-28" value={days} onChange={(e) => setDays(+e.target.value)}>{[30, 60, 90, 180].map((d) => <option key={d} value={d}>{d} ngày</option>)}</select></label>
        {data && <span className="ml-auto text-sm text-slate-600">{data.total} biến thể · vốn bị đọng <b>{money(data.locked_value)}</b></span>}</div>
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">SKU</th><th>Sản phẩm</th><th>Tồn</th><th>Số ngày không bán</th><th>Vốn đọng</th><th>Giảm giá hiện tại</th><th>Gợi ý</th><th></th></tr></thead>
        <tbody>{data?.items?.map((r) => <tr key={r.variant_id} className="border-t">
          <td className="p-2 font-medium">{r.sku}</td><td>{r.product}{r.color && <span className="text-slate-500"> · {r.color}</span>}</td><td>{r.stock}</td>
          <td>{r.never_sold ? <Badge tone="red">Chưa từng bán</Badge> : <Badge tone={r.days_since_sold >= 90 ? 'red' : 'amber'}>{r.days_since_sold} ngày</Badge>}</td>
          <td>{money(r.locked_value)}</td><td>{r.current_discount ? `${r.current_discount}%` : '—'}</td><td>Giảm {r.suggested_discount}%</td>
          <td className="p-2"><button className="btn-primary !py-0.5 text-xs" onClick={() => { setPick(r); setPct(r.suggested_discount) }}>🏷 Giảm giá</button></td></tr>)}</tbody></table>
        {data && !data.items.length && <Empty text="Không có hàng tồn lâu 🎉" />}{loading && !data && <Empty text="Đang tải…" />}</div>
      {pick && <Modal title="Giảm giá kích cầu" onClose={() => setPick(null)}>
        <p className="mb-2 text-sm">{pick.product} (áp dụng cho mọi biến thể của sản phẩm)</p>
        <label className="text-sm">Phần trăm giảm <input type="number" min="1" max="90" className="input" value={pct} onChange={(e) => setPct(Math.max(1, Math.min(90, +e.target.value || 1)))} /></label>
        <div className="mt-3 flex justify-end gap-2"><button className="btn-outline" onClick={() => setPick(null)}>Huỷ</button><button className="btn-primary" disabled={busy} onClick={apply}>Áp dụng</button></div></Modal>}
      <Toast {...t} />
    </div>
  )
}

export default function Forecast() {
  const [tab, setTab] = useState('demand')
  return (
    <div>
      <div className="mb-3"><div className="text-xs text-slate-500">Admin › Dự báo & tồn kho</div><h1 className="text-xl font-bold">Dự báo nhu cầu & tồn kho</h1></div>
      <div className="mb-3 flex gap-2">{[['demand', 'Dự báo nhu cầu'], ['slow', 'Hàng tồn lâu']].map(([k, l]) => <button key={k} className={`rounded-full border px-3 py-1 text-sm ${tab === k ? 'bg-brand-500 text-white' : 'bg-white'}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'demand' ? <Demand /> : <Slow />}
    </div>
  )
}
