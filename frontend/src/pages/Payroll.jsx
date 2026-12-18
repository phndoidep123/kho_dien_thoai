import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, money } from '../api'
import { useAuth } from '../context/Auth'

const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const addMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }

// Ép hiểu chuỗi giờ từ Backend là UTC (thêm 'Z' nếu chưa có) rồi chuyển sang giờ Việt Nam (UTC+7)
const hhmm = (s) => {
  if (!s) return '—'
  const iso = /([zZ]|[+-]\d{2}:\d{2})$/.test(s) ? s : `${s}Z`
  return new Date(iso).toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh'
  })
}

function Card({ label, value, tone = '' }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white p-4 ${tone}`}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-bold">{value}</div>
    </div>
  )
}

export default function Payroll() {
  const { user } = useAuth()
  const [month, setMonth] = useState(thisMonth())
  const [data, setData] = useState(null)
  const [history, setHistory] = useState([])
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const isStaff = user && (user.role === 'staff' || user.role === 'admin')

  useEffect(() => {
    if (!isStaff) return
    setLoading(true); setError('')
    api('/payroll/me', { params: { month } }).then(setData)
      .catch((e) => setError(e.message || 'Không tải được bảng lương'))
      .finally(() => setLoading(false))
  }, [month, isStaff])

  useEffect(() => { if (isStaff) api('/payroll/me/history').then(setHistory).catch(() => {}) }, [isStaff])

  if (!user) return <p className="p-10 text-center">Vui lòng <Link className="text-blue-600 underline" to="/dang-nhap">đăng nhập</Link> để xem bảng lương.</p>
  if (!isStaff) return <p className="p-10 text-center text-slate-600">Khu vực dành cho nhân viên.</p>

  const [y, m] = month.split('-')
  const netSalary = data
    ? (data.net_salary ?? ((data.total_shifts || 0) * (data.salary_per_shift || 0) + (data.bonus || 0) - (data.deduction || 0)))
    : 0

  return (
    <div className="mx-auto max-w-4xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">💰 Bảng lương của tôi</h1>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn-outline !py-1" onClick={() => setMonth(addMonth(month, -1))}>‹</button>
          <span className="min-w-[7rem] text-center font-semibold">Tháng {m}/{y}</span>
          <button className="btn-outline !py-1" onClick={() => setMonth(addMonth(month, 1))} disabled={month >= thisMonth()}>›</button>
        </div>
      </div>

      {error && <div className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <p className="text-sm text-slate-500">Đang tải…</p>}

      {data && !loading && (
        <>
          <div className={`mb-3 rounded p-2 text-sm ${data.finalized ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'}`}>
            {data.finalized ? '✔ Bảng lương đã được quản trị viên chốt.' : 'Bản tạm tính theo số ca đã điểm danh — chưa chốt, chưa gồm thưởng / khấu trừ.'}
          </div>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
            <Card label="Số ca đã làm" value={`${data.total_shifts} / ${data.scheduled_shifts}`} />
            <Card label="Lương mỗi ca" value={money(data.salary_per_shift)} />
            <Card label="Thưởng" value={`+ ${money(data.bonus)}`} tone="text-green-700" />
            <Card label="Khấu trừ" value={`− ${money(data.deduction)}`} tone="text-red-700" />
            <Card label="Thực lĩnh" value={money(netSalary)} tone="border-blue-400 bg-blue-50 text-blue-800" />
          </div>
          {data.absent_shifts > 0 && <p className="mb-3 text-sm text-red-600">Có {data.absent_shifts} ca đã qua nhưng chưa điểm danh — các ca này không được tính lương.</p>}

          <h2 className="mb-2 font-semibold">Chi tiết các ca trong tháng</h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-sm">
              <thead className="bg-slate-100 text-left text-slate-600">
                <tr><th className="p-2">Ngày</th><th className="p-2">Ca</th><th className="p-2">Vào</th><th className="p-2">Ra</th><th className="p-2 text-right">Tính lương</th></tr>
              </thead>
              <tbody>
                {data.shifts.length === 0 && <tr><td colSpan={5} className="p-4 text-center text-slate-400">Không có ca nào trong tháng này.</td></tr>}
                {data.shifts.map((s) => (
                  <tr key={s.schedule_id} className="border-t">
                    <td className="p-2">{new Date(s.work_date).toLocaleDateString('vi-VN')}</td>
                    <td className="p-2">Ca trong ngày</td>
                    <td className="p-2">{hhmm(s.check_in)}</td>
                    <td className="p-2">{hhmm(s.check_out)}</td>
                    <td className="p-2 text-right">{s.counted ? <span className="font-medium text-green-700">+ {money(data.salary_per_shift)}</span> : <span className="text-slate-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {history.length > 0 && (
            <>
              <h2 className="mb-2 mt-6 font-semibold">Lịch sử các tháng đã chốt</h2>
              <div className="flex flex-wrap gap-2">
                {history.map((h) => {
                  const hNet = h.net_salary ?? ((h.total_shifts || 0) * (h.salary_per_shift || 0) + (h.bonus || 0) - (h.deduction || 0))
                  return (
                    <button key={h.id} onClick={() => setMonth(h.month)} className={`rounded-lg border px-3 py-1.5 text-sm ${h.month === month ? 'border-blue-500 bg-blue-50' : 'bg-white'}`}>
                      {h.month} · {money(hNet)}
                    </button>
                  )
                })}
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}