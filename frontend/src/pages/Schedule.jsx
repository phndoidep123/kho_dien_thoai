import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../context/Auth'

const DAYS = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'CN']
const STATUS = {
  UPCOMING: { text: 'Sắp tới', cls: 'bg-slate-100 text-slate-600' },
  CHECKED_IN: { text: 'Đang làm (đã vào ca)', cls: 'bg-blue-100 text-blue-700' },
  DONE: { text: 'Hoàn thành', cls: 'bg-green-100 text-green-700' },
  ABSENT: { text: 'Vắng / chưa điểm danh', cls: 'bg-red-100 text-red-700' },
}

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const monday = (d) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); x.setHours(0, 0, 0, 0); return x }

// Xử lý chuẩn múi giờ Việt Nam (Asia/Ho_Chi_Minh) cho giờ check-in / check-out
const hhmm = (s) => {
  if (!s) return '—'
  const parsedDate = new Date(s.endsWith('Z') || s.includes('+') ? s : s + 'Z')
  if (isNaN(parsedDate.getTime())) {
    // Fallback cắt chuỗi trực tiếp nếu định dạng dạng thô
    return s.length >= 16 ? s.slice(11, 16) : s
  }
  return parsedDate.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  })
}

export default function Schedule() {
  const { user } = useAuth()
  const [start, setStart] = useState(() => monday(new Date()))
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const isStaff = user && (user.role === 'staff' || user.role === 'admin')

  useEffect(() => {
    if (!isStaff) return
    const end = new Date(start); end.setDate(end.getDate() + 6)
    setLoading(true); setError('')
    api('/schedules/me', { params: { from: iso(start), to: iso(end) } })
      .then(setData)
      .catch((e) => setError(e.message || 'Không tải được lịch làm việc'))
      .finally(() => setLoading(false))
  }, [start, isStaff])

  const days = useMemo(() => DAYS.map((name, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return { name, date: d, key: iso(d) } }), [start])
  const byDay = useMemo(() => {
    const m = {}; (data?.items || []).forEach((s) => { (m[s.work_date] ||= []).push(s) }); return m
  }, [data])
  const todayKey = iso(new Date())
  const shift = (n) => setStart((s) => { const d = new Date(s); d.setDate(d.getDate() + n * 7); return d })
  const total = data?.items?.length || 0
  const done = (data?.items || []).filter((s) => s.status === 'DONE' || s.status === 'CHECKED_IN').length

  if (!user) return <p className="p-10 text-center">Vui lòng <Link className="text-blue-600 underline" to="/dang-nhap">đăng nhập</Link> để xem lịch làm việc.</p>
  if (!isStaff) return <p className="p-10 text-center text-slate-600">Khu vực dành cho nhân viên.</p>

  return (
    <div className="mx-auto max-w-5xl p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">🗓️ Lịch làm việc của tôi</h1>
        <div className="ml-auto flex items-center gap-2">
          <button className="btn-outline !py-1" onClick={() => shift(-1)}>‹ Tuần trước</button>
          <button className="btn-outline !py-1" onClick={() => setStart(monday(new Date()))}>Tuần này</button>
          <button className="btn-outline !py-1" onClick={() => shift(1)}>Tuần sau ›</button>
        </div>
      </div>
      <p className="mb-3 text-sm text-slate-600">
        {days[0].date.toLocaleDateString('vi-VN')} – {days[6].date.toLocaleDateString('vi-VN')} · {total} ca · {done} ca đã vào làm
      </p>

      {error && <div className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {loading && <p className="text-sm text-slate-500">Đang tải…</p>}
      {!loading && !error && total === 0 && (
        <div className="mb-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">Tuần này bạn chưa được phân công ca nào.</div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7">
        {days.map((d) => {
          const items = byDay[d.key] || []
          const isToday = d.key === todayKey
          return (
            <div key={d.key} className={`rounded-xl border p-3 ${isToday ? 'border-blue-500 bg-blue-50' : 'border-slate-200 bg-white'}`}>
              <div className="mb-2 flex items-baseline justify-between">
                <span className="font-semibold">{d.name}</span>
                <span className="text-xs text-slate-500">{String(d.date.getDate()).padStart(2, '0')}/{String(d.date.getMonth() + 1).padStart(2, '0')}</span>
              </div>
              {items.length === 0 && <p className="text-xs text-slate-400">Nghỉ</p>}
              {items.map((s) => {
                const st = STATUS[s.status] || STATUS.UPCOMING
                return (
                  <div key={s.id} className="mb-2 rounded-lg border border-slate-200 bg-white p-2 text-sm">
                    <div className="font-medium">Ca trong ngày</div>
                    <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-xs font-medium ${st.cls}`}>{st.text}</span>
                    {s.check_in && <div className="mt-1 text-xs text-slate-600">Vào {hhmm(s.check_in)} · Ra {hhmm(s.check_out)}</div>}
                    {isToday && s.status === 'UPCOMING' && <Link to="/attendance" className="mt-1 block text-xs font-semibold text-blue-600 underline">Điểm danh ngay</Link>}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}