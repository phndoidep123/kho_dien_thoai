import { useEffect, useRef, useState } from 'react'
import { api, storage } from '../api'

/** Khung camera trực tiếp + điều khiển + kiểm thử ảnh cho phát hiện cháy nổ (AD-10). */
export default function CameraPanel({ onToast }) {
  const [st, setSt] = useState(null); const [err, setErr] = useState(false); const [nonce, setNonce] = useState(0)
  const [res, setRes] = useState(null); const [busy, setBusy] = useState(false); const file = useRef()
  const load = () => api('/admin/camera/status').then(setSt).catch(() => {})
  useEffect(() => { load(); const i = setInterval(load, 2000); return () => clearInterval(i) }, [])
  const act = async (path, opts) => { setBusy(true); try { setSt(await api(path, opts)); setErr(false); setNonce((n) => n + 1) } catch (e) { onToast?.(e.message, 'error') } finally { setBusy(false) } }
  const test = async (f) => {
    if (!f) return
    const fd = new FormData(); fd.append('file', f); setBusy(true)
    try {
      const r = await fetch('/api/admin/camera/test-image', { method: 'POST', body: fd, headers: { Authorization: `Bearer ${storage.get()?.access_token}` } })
      const d = await r.json(); if (!r.ok) throw new Error(d.detail || 'Lỗi'); setRes(d)
    } catch (e) { onToast?.(e.message, 'error') } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  const token = storage.get()?.access_token ?? ''
  const hot = st && st.confidence >= (st.threshold ?? 0.6)
  return (
    <div className="card mb-4 p-4">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><span className={`h-3 w-3 rounded-full ${st?.state === 'online' ? 'animate-ping bg-red-500' : 'bg-slate-400'}`} />Camera AI – Khu vực nhà kho</h2>
        <span className={`rounded px-2 py-0.5 text-xs font-bold ${st?.state === 'online' ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-600'}`}>{st?.state === 'online' ? 'LIVE' : st?.state === 'offline' ? 'MẤT KẾT NỐI' : 'ĐÃ DỪNG'}</span>
        {st && <span className="text-xs text-slate-500">Nguồn: {st.source} · Bộ phát hiện: {st.mode === 'yolov8' ? 'YOLOv8' : 'OpenCV (màu + chuyển động)'} · {st.fps} fps</span>}
        <div className="ml-auto flex flex-wrap gap-2">
          {st?.running ? <button className="btn-outline" disabled={busy} onClick={() => act('/admin/camera/stop', { method: 'POST' })}>■ Dừng</button> : <button className="btn-primary" disabled={busy} onClick={() => act('/admin/camera/start', { method: 'POST', body: {} })}>▶ Bật camera</button>}
          {st?.source === 'demo' && <button className={st.simulate ? 'btn-primary' : 'btn-outline'} disabled={busy} onClick={() => act(`/admin/camera/simulate-fire?on=${!st.simulate}`, { method: 'POST' })}>🔥 {st.simulate ? 'Tắt lửa mô phỏng' : 'Mô phỏng cháy'}</button>}
          <button className="btn-outline" disabled={busy} onClick={() => file.current?.click()}>🖼 Thử với ảnh</button>
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => test(e.target.files[0])} />
        </div>
      </div>
      <div className="relative flex aspect-video items-center justify-center overflow-hidden rounded-xl border bg-slate-900">
        {st?.running && !err ? <img key={nonce} src={`/api/admin/ai/stream?token=${encodeURIComponent(token)}`} alt="Camera" className="h-full w-full object-cover" onError={() => setErr(true)} />
          : <div className="p-4 text-center text-slate-400"><div className="mb-2 text-4xl">📷</div><p className="text-sm">{err ? 'Không tải được luồng camera.' : 'Camera đang dừng.'}</p>{err && <button className="btn-outline mt-2" onClick={() => { setErr(false); setNonce((n) => n + 1) }}>Thử lại</button>}</div>}
        {hot && <div className="absolute left-2 top-2 rounded bg-red-600 px-2 py-1 text-xs font-bold text-white">⚠ NGHI CHÁY – {Math.round(st.confidence * 100)}%</div>}
      </div>
      {st && <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <span>Độ tin cậy hiện tại: <b>{Math.round(st.confidence * 100)}%</b> / ngưỡng {Math.round((st.threshold ?? 0.6) * 100)}%</span>
        <span className="inline-block h-1.5 w-40 rounded bg-slate-200 align-middle"><span className={`block h-full rounded ${hot ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${Math.round(st.confidence * 100)}%` }} /></span>
        {st.last_alert_at && <span className="text-xs text-slate-500">Cảnh báo gần nhất: {st.last_alert_at}{st.cooldown_left > 0 && ` (chờ ${st.cooldown_left}s mới báo lại)`}</span>}</div>}
      <p className="mt-1 text-xs text-slate-500">Cảnh báo chỉ phát khi ≥ 4/10 lần quét liên tiếp vượt ngưỡng (giảm báo động giả).</p>
      {res && <div className="mt-3 rounded border p-3"><div className="mb-2 flex items-center gap-2 text-sm"><b>Kết quả thử ảnh:</b><span className={res.detected ? 'font-semibold text-red-600' : 'text-green-700'}>{res.detected ? '🔥 Phát hiện nguy cơ cháy' : '✔ Không phát hiện'}</span><span className="text-slate-500">({Math.round(res.confidence * 100)}% / ngưỡng {Math.round(res.threshold * 100)}%)</span><button className="ml-auto text-slate-400" onClick={() => setRes(null)}>✕</button></div><img src={res.image} alt="" className="max-h-64 rounded" /></div>}
    </div>
  )
}
