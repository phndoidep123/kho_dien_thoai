import { useMemo, useState } from 'react'
import { api, money } from '../api'
import { useFetch, Modal, Badge, Err, Empty, Toast, useToast } from './ui.jsx'

const DAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); x.setHours(0, 0, 0, 0); return x }
const thisMonth = () => iso(new Date()).slice(0, 7)
const addMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); return iso(new Date(y, mo - 1 + n, 1)).slice(0, 7) }

function Schedules({ t }) {
  const [start, setStart] = useState(() => monday(new Date()))
  const end = new Date(start); end.setDate(end.getDate() + 6)
  const { data, error, reload } = useFetch('/schedules', { from: iso(start), to: iso(end) })
  const staff = useFetch('/admin/users', { role: 'staff', active: 'true', size: 100 })
  const [add, setAdd] = useState(null); const [err, setErr] = useState('')
  const days = useMemo(() => DAYS.map((n, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { n, d, k: iso(d) } }), [start])
  const by = useMemo(() => { const m = {}; (data?.items || []).forEach((s) => { (m[s.work_date] ||= []).push(s) }); return m }, [data])
  const shift = (n) => { const d = new Date(start); d.setDate(d.getDate() + n * 7); setStart(d) }
  const save = async () => { setErr(''); try { await api('/schedules', { method: 'POST', body: { user_id: +add.user_id, work_date: add.date } }); t.show('Đã phân ca'); setAdd(null); reload() } catch (e) { setErr(e.message) } }
  const del = async (s) => { if (!confirm(`Xóa ca trong ngày của ${s.full_name}?`)) return; try { await api(`/schedules/${s.id}`, { method: 'DELETE' }); t.show('Đã xóa ca'); reload() } catch (e) { t.show(e.message, 'error') } }
  return (<div>
    <div className="mb-3 flex items-center gap-2"><button className="btn-outline !py-1" onClick={() => shift(-1)}>‹</button><span className="font-semibold">{start.toLocaleDateString('vi-VN')} – {end.toLocaleDateString('vi-VN')}</span><button className="btn-outline !py-1" onClick={() => shift(1)}>›</button>
      <button className="btn-primary ml-auto" onClick={() => { setErr(''); setAdd({ user_id: staff.data?.items?.[0]?.id ?? '', date: iso(start) }) }}>+ Phân ca</button></div>
    <Err msg={error} />
    <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">{days.map((d) => <div key={d.k} className="card min-h-[7rem] p-2"><div className="mb-1 text-xs font-semibold text-slate-500">{d.n} {String(d.d.getDate()).padStart(2, '0')}/{String(d.d.getMonth() + 1).padStart(2, '0')}</div>
      {(by[d.k] || []).map((s) => <div key={s.id} className="mb-1 flex items-center justify-between rounded bg-slate-100 px-1.5 py-1 text-xs"><span>{s.full_name}</span><button className="text-red-500" onClick={() => del(s)}>✕</button></div>)}</div>)}</div>
    {add && <Modal title="Phân công ca" onClose={() => setAdd(null)}><Err msg={err} /><div className="space-y-3 text-sm">
      <label className="block">Nhân viên<select className="input" value={add.user_id} onChange={(e) => setAdd({ ...add, user_id: e.target.value })}>{staff.data?.items?.map((u) => <option key={u.id} value={u.id}>{u.full_name}</option>)}</select></label>
      <label className="block">Ngày<input type="date" className="input" value={add.date} onChange={(e) => setAdd({ ...add, date: e.target.value })} /></label>
      <p className="text-slate-500">Mỗi nhân viên được phân một ca trong ngày.</p></div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setAdd(null)}>Hủy</button><button className="btn-primary" onClick={save}>Lưu</button></div></Modal>}
  </div>)
}

function Payroll({ t }) {
  const [month, setMonth] = useState(thisMonth())
  const { data, error, reload } = useFetch('/payroll', { month })
  const [e, setE] = useState(null)
  const gen = async () => { try { const r = await api('/payroll/generate', { method: 'POST', params: { month } }); t.show(`Đã chốt lương ${r.employees} nhân viên`); reload() } catch (x) { t.show(x.message, 'error') } }
  const adj = async () => { try { await api(`/payroll/${e.id}`, { method: 'PUT', body: { bonus: +e.bonus, deduction: +e.deduction } }); t.show('Đã cập nhật'); setE(null); reload() } catch (x) { t.show(x.message, 'error') } }

  const calcNet = (p) => p.net_salary ?? (p.total_shifts * p.salary_per_shift + (p.bonus || 0) - (p.deduction || 0))
  const totalAll = (data?.items || []).reduce((sum, p) => sum + calcNet(p), 0)

  return (<div>
    <div className="mb-3 flex flex-wrap items-center gap-2"><button className="btn-outline !py-1" onClick={() => setMonth(addMonth(month, -1))}>‹</button><span className="min-w-[7rem] text-center font-semibold">Tháng {month.slice(5)}/{month.slice(0, 4)}</span>
      <button className="btn-outline !py-1" disabled={month >= thisMonth()} onClick={() => setMonth(addMonth(month, 1))}>›</button><button className="btn-primary ml-auto" onClick={gen}>⚙ Tính / chốt lương tháng</button></div>
    <Err msg={error} />
    <div className="card overflow-x-auto"><table className="w-full text-sm">
      <thead className="bg-slate-50 text-left text-xs text-slate-500">
        <tr>
          <th className="p-2">Nhân viên</th>
          <th className="text-right">Số ca</th>
          <th className="text-right">Lương/ca</th>
          <th className="text-right">Thưởng</th>
          <th className="text-right">Khấu trừ</th>
          <th className="text-right">Thực nhận</th>
          <th></th>
        </tr>
      </thead>
      <tbody>{data?.items.map((p) => (
        <tr key={p.id} className="border-t">
          <td className="p-2 font-medium">{p.full_name}</td>
          <td className="text-right">{p.total_shifts}</td>
          <td className="text-right">{money(p.salary_per_shift)}</td>
          <td className="text-right">{money(p.bonus)}</td>
          <td className="text-right">{money(p.deduction)}</td>
          <td className="text-right font-bold text-slate-800">{money(calcNet(p))}</td>
          <td className="p-2 text-right"><button className="btn-outline !py-0.5" onClick={() => setE({ ...p })}>Thưởng / khấu trừ</button></td>
        </tr>
      ))}</tbody>
      {data?.items?.length > 0 && (
        <tfoot>
          <tr className="border-t bg-slate-50 font-bold">
            <td colSpan={5} className="p-2">Tổng chi lương</td>
            <td className="text-right text-brand-600">{money(totalAll)}</td>
            <td></td>
          </tr>
        </tfoot>
      )}
    </table>
      {data && !data.items.length && <Empty text="Chưa chốt lương tháng này — bấm “Tính / chốt lương tháng”." />}</div>
    {e && <Modal title={`Điều chỉnh lương – ${e.full_name}`} onClose={() => setE(null)}><div className="space-y-3 text-sm">
      <label className="block">Thưởng (VND)<input type="number" min="0" className="input" value={e.bonus} onChange={(x) => setE({ ...e, bonus: x.target.value })} /></label>
      <label className="block">Khấu trừ (VND)<input type="number" min="0" className="input" value={e.deduction} onChange={(x) => setE({ ...e, deduction: x.target.value })} /></label></div>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setE(null)}>Hủy</button><button className="btn-primary" onClick={adj}>Lưu</button></div></Modal>}
  </div>)
}
export default function HR() {
  const [tab, setTab] = useState('sch'); const t = useToast()
  return (<div><h1 className="mb-3 text-xl font-bold">Phân ca & tính lương</h1>
    <div className="mb-3 flex gap-2">{[['sch', '🗓 Lịch phân ca'], ['pay', '💰 Bảng lương']].map(([k, l]) => <button key={k} className={`rounded-full border px-3 py-1 text-sm ${tab === k ? 'bg-brand-500 text-white' : 'bg-white'}`} onClick={() => setTab(k)}>{l}</button>)}</div>
    {tab === 'sch' ? <Schedules t={t} /> : <Payroll t={t} />}<Toast {...t} /></div>)
}
