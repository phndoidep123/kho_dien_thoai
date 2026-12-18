import { Link } from 'react-router-dom'
import { useState } from 'react'
import { money } from '../api'
import { useFetch, Err } from './ui.jsx'
import FireAlertWidget from '../components/FireAlertWidget'

const Kpi = ({ label, value, to, tone = '' }) => (
  <Link to={to || '#'} className={`card block p-4 hover:shadow ${tone}`}><div className="text-xs font-medium text-slate-500">{label}</div><div className="mt-1 text-2xl font-bold">{value}</div></Link>
)

export default function Dashboard() {
  const [days, setDays] = useState(7)
  const { data, error, loading } = useFetch('/admin/dashboard', { days })
  const max = Math.max(1, ...(data?.revenue_by_day ?? []).map((d) => d.revenue))
  
  return (
    <div>
      {/* Khung cảnh báo cháy nổ khẩn cấp */}
      <FireAlertWidget />

      <div className="mb-4 flex items-center gap-3"><h1 className="text-xl font-bold">Dashboard tổng quan</h1>
        <select className="input !w-auto" value={days} onChange={(e) => setDays(+e.target.value)}>{[7, 30, 90].map((d) => <option key={d} value={d}>{d} ngày</option>)}</select></div>
      <Err msg={error} />{loading && !data && <p className="text-slate-500">Đang tải…</p>}
      {data && <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <Kpi label={`Doanh thu ${days} ngày`} value={money(data.kpi.revenue)} />
          <Kpi label="Đơn hàng mới" value={data.kpi.orders} to="/admin/orders" />
          <Kpi label="Đơn cần xử lý" value={data.kpi.pending_orders} to="/admin/orders" tone="border-amber-300" />
          <Kpi label="Biến thể sắp hết" value={data.kpi.low_stock} to="/admin/products" tone={data.kpi.low_stock ? 'border-red-300' : ''} />
          <Kpi label="Phản ánh tiêu cực chờ" value={data.kpi.negative_feedbacks} to="/admin/ai" tone={data.kpi.negative_feedbacks ? 'border-red-300' : ''} />
          <Kpi label="Tài khoản" value={data.kpi.users} to="/admin/users" />
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-2">
          <div className="card p-4"><h2 className="mb-3 font-semibold">Doanh thu theo ngày</h2>
            <div className="flex h-44 items-end gap-1">{data.revenue_by_day.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center justify-end" title={`${d.date}: ${money(d.revenue)}`}>
                <div className="w-full rounded-t bg-brand-500" style={{ height: `${(d.revenue / max) * 100}%`, minHeight: d.revenue ? 3 : 1 }} />
                {days <= 14 && <span className="mt-1 text-[10px] text-slate-500">{d.date.slice(8)}/{d.date.slice(5, 7)}</span>}
              </div>))}</div></div>
          <div className="card p-4"><h2 className="mb-3 font-semibold">Cảnh báo tồn kho thấp</h2>
            {data.low_stock_items.length === 0 ? <p className="text-sm text-slate-500">Không có biến thể nào dưới ngưỡng.</p> :
              <table className="w-full text-sm"><thead className="text-left text-xs text-slate-500"><tr><th>SKU</th><th>Sản phẩm</th><th className="text-right">Tồn / Ngưỡng</th></tr></thead>
                <tbody>{data.low_stock_items.map((i) => <tr key={i.variant_id} className="border-t"><td className="py-1 font-medium">{i.sku}</td><td>{i.product} {i.color}</td>
                  <td className={`text-right font-semibold ${i.stock === 0 ? 'text-red-600' : 'text-amber-600'}`}>{i.stock} / {i.threshold}</td></tr>)}</tbody></table>}</div>
        </div></>}
    </div>
  )
}