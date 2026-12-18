import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Modal, Badge, Err, fmtTime } from './ui.jsx'

const STATE = { idle: ['Sẵn sàng', 'slate'], running: ['Đang huấn luyện…', 'blue'], done: ['Hoàn thành', 'green'], error: ['Lỗi', 'red'] }
const ICON = { sentiment: '💬', chatbot: '🤖', forecast: '📈', recommender: '🎧', yolov8: '🔥', faceid: '🧑' }

// Bảng huấn luyện lại 6 mô hình AI: bấm nút → máy chủ huấn luyện ở luồng nền, giao diện hỏi trạng thái mỗi 2 giây.
export default function TrainPanel({ onToast }) {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(true)
  const prev = useRef({})
  const running = list?.some((m) => m.state === 'running')

  const load = () => api('/admin/ai/train').then((d) => {
    d.forEach((m) => {   // báo khi một mô hình vừa chạy xong
      const was = prev.current[m.key]
      if (was === 'running' && m.state === 'done') onToast?.(`✔ ${m.label}: ${m.summary}`)
      if (was === 'running' && m.state === 'error') onToast?.(`${m.label}: ${m.message}`, 'error')
      prev.current[m.key] = m.state
    })
    setList(d); setErr('')
  }).catch((e) => setErr(e.message))

  useEffect(() => { load() }, [])
  useEffect(() => { if (!running) return; const t = setInterval(load, 2000); return () => clearInterval(t) }, [running])

  const start = async () => {
    setBusy(true)
    try { await api(`/admin/ai/train/${ask.key}`, { method: 'POST' }); prev.current[ask.key] = 'running'; setAsk(null); await load() }
    catch (e) { onToast?.(e.message, 'error'); setAsk(null) }
    finally { setBusy(false) }
  }

  return (
    <div className="card mb-3 p-3">
      <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(!open)}>
        <span className="font-semibold">🔁 Huấn luyện lại mô hình AI</span>
        <span className="text-sm text-slate-500">{open ? 'Thu gọn ▴' : 'Mở rộng ▾'}</span>
      </button>
      {open && <>
        <p className="mb-3 mt-1 text-xs text-slate-500">Mô hình mới thay thế bản hiện tại ngay khi huấn luyện xong. Mỗi lúc chỉ huấn luyện được một mô hình.</p>
        <Err msg={err} />
        {!list && !err && <p className="py-4 text-center text-sm text-slate-500">Đang tải…</p>}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list?.map((m) => (
            <div key={m.key} className="flex flex-col rounded-lg border border-slate-200 p-3">
              <div className="flex items-start gap-2">
                <span className="text-xl">{ICON[m.key]}</span>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-snug">{m.label}</p><p className="text-xs text-slate-500">{m.description}</p></div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <Badge tone={STATE[m.state][1]}>{STATE[m.state][0]}</Badge>
                <span className="text-slate-500">Lần gần nhất: {m.last_trained ? fmtTime(m.last_trained) : 'chưa có'}</span>
              </div>
              {m.state === 'running' && <div className="mt-2 h-1.5 overflow-hidden rounded bg-slate-200"><div className="h-full w-1/3 animate-pulse rounded bg-brand-500" /></div>}
              {m.state === 'done' && m.summary && <p className="mt-2 rounded bg-green-50 p-2 text-xs text-green-800">{m.summary}</p>}
              {m.state === 'error' && <p className="mt-2 rounded bg-red-50 p-2 text-xs text-red-700">{m.message}</p>}
              <button className="btn-primary mt-3 !py-1 text-sm" disabled={running} onClick={() => setAsk(m)}>{m.state === 'running' ? 'Đang chạy…' : '🔁 Huấn luyện lại'}</button>
            </div>
          ))}
        </div>
      </>}
      {ask && <Modal title="Huấn luyện lại mô hình?" onClose={() => setAsk(null)} locked={busy}>
        <p className="text-sm font-medium">{ask.label}</p>
        <p className="mt-1 text-sm text-slate-600">{ask.description}</p>
        <p className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Quá trình chạy nền, có thể mất từ vài giây đến vài phút. Mô hình hiện tại được giữ cho tới khi bản mới huấn luyện xong.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" disabled={busy} onClick={() => setAsk(null)}>Hủy</button><button className="btn-primary" disabled={busy} onClick={start}>Bắt đầu huấn luyện</button></div>
      </Modal>}
    </div>
  )
}
