import { useEffect, useRef, useState, useCallback } from 'react'
import { api, wsUrl, storage } from '../api'
import CameraPanel from './CameraPanel'
import TrainPanel from './TrainPanel.jsx'

// --- Các hàm UI dùng chung gộp trực tiếp để loại bỏ lỗi đường dẫn import ---
export const fmtTime = (s) => (s ? new Date(s + (s.endsWith('Z') ? '' : 'Z')).toLocaleString('vi-VN') : '—')

export function useFetch(path, params) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const key = JSON.stringify(params ?? {})
  const reload = useCallback(() => {
    setLoading(true); setError('')
    return api(path, { params }).then(setData).catch((e) => setError(e.message)).finally(() => setLoading(false))
  }, [path, key])
  useEffect(() => { reload() }, [reload])
  return { data, error, loading, reload, setData }
}

export function Toast({ toast, clear }) {
  useEffect(() => { if (!toast) return; const t = setTimeout(clear, 4000); return () => clearTimeout(t) }, [toast, clear])
  if (!toast) return null
  const cls = toast.type === 'error' ? 'bg-red-600' : toast.type === 'warn' ? 'bg-amber-500' : 'bg-green-600'
  return <div className={`fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 rounded-lg px-4 py-2 text-sm text-white shadow-lg sm:inset-x-auto sm:bottom-4 sm:right-4 sm:max-w-sm ${cls}`} onClick={toast.onClick}>{toast.text}</div>
}

export function useToast() {
  const [toast, setToast] = useState(null)
  return { toast, show: (text, type = 'ok', onClick) => setToast({ text, type, onClick }), clear: () => setToast(null) }
}

export function Modal({ title, onClose, children, wide, locked }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && !locked && onClose()
    window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h)
  }, [onClose, locked])
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4" onMouseDown={() => !locked && onClose()}>
      <div className={`card max-h-[92dvh] w-full overflow-auto !rounded-b-none p-4 sm:max-h-[90vh] sm:!rounded-b-xl sm:p-5 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between"><h3 className="text-lg font-bold">{title}</h3>
          {!locked && <button className="text-slate-400 hover:text-slate-700" onClick={onClose}>✕</button>}</div>
        {children}
      </div>
    </div>
  )
}

export function Pager({ page, size, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / size))
  const a = total ? (page - 1) * size + 1 : 0
  return (
    <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
      <span>Hiển thị {a}–{Math.min(page * size, total)} / {total}</span>
      <div className="flex gap-1">
        <button className="btn-outline !py-1" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <span className="px-2 py-1">{page} / {pages}</span>
        <button className="btn-outline !py-1" disabled={page >= pages} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  )
}

export const Badge = ({ children, tone = 'slate' }) => {
  const t = { slate: 'bg-slate-100 text-slate-700', green: 'bg-green-100 text-green-700', red: 'bg-red-100 text-red-700', amber: 'bg-amber-100 text-amber-800', blue: 'bg-blue-100 text-blue-700' }
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${t[tone]}`}>{children}</span>
}

export const Err = ({ msg }) => (msg ? <div className="mb-3 rounded border border-red-200 bg-red-50 p-3 text-sm text-red-700">{msg}</div> : null)
export const Empty = ({ text = 'Không có dữ liệu' }) => <p className="py-8 text-center text-sm text-slate-500">{text}</p>

export async function download(path, params, filename) {
  const qs = '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))
  const r = await fetch(`/api${path}${qs}`, { headers: { Authorization: `Bearer ${storage.get()?.access_token}` } })
  if (!r.ok) { let m = 'Không thể xuất log'; try { m = (await r.json()).detail } catch { /* */ } throw new Error(m) }
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
}

// --- Thành phần chính AI ---
const MODELS = [['sentiment', 'Cảm xúc (Naive Bayes)'], ['yolov8', 'YOLOv8 (Cháy nổ)'], ['faceid', 'FaceID (Điểm danh)']]
const iso = (d) => d.toISOString().slice(0, 10)
const TABS = [['pending', 'Chưa xử lý'], ['resolved', 'Đã giải quyết'], ['all', 'Tất cả']]

export default function AI() {
  const today = new Date(), wk = new Date(Date.now() - 6 * 864e5)
  const [model, setModel] = useState('sentiment')
  const [from, setFrom] = useState(iso(wk)); const [to, setTo] = useState(iso(today))
  const [status, setStatus] = useState('pending'); const [page, setPage] = useState(1)
  const dateErr = from && to && from > to ? 'Ngày bắt đầu không được sau ngày kết thúc.' : ''
  const { data, error, loading, reload } = useFetch(dateErr ? '/admin/ai/models' : '/admin/ai/events', dateErr ? undefined : { model, status, from, to, page, size: 10 })
  const ev = dateErr ? null : data
  const [thr, setThr] = useState(null); const [saved, setSaved] = useState(null)
  const [resolve, setResolve] = useState(null); const [note, setNote] = useState('')
  const [light, setLight] = useState(null); const [confirmSave, setConfirmSave] = useState(false); const [busy, setBusy] = useState(false)
  const [exp, setExp] = useState(false); const [live, setLive] = useState(false); const t = useToast()
  const reloadRef = useRef(reload); reloadRef.current = reload

  useEffect(() => { if (ev && !Array.isArray(ev)) { setThr(ev.threshold == null ? null : Math.round(ev.threshold * 100)); setSaved(ev.threshold) } }, [ev?.threshold, model])
  useEffect(() => { setPage(1) }, [model, status, from, to])

  useEffect(() => {
    let ws, stop = false, timer
    const open = () => {
      ws = new WebSocket(wsUrl('/ws/admin/alerts'))
      ws.onopen = () => setLive(true)
      ws.onmessage = (m) => { try { const d = JSON.parse(m.data); if (d.type === 'FIRE_ALERT') { t.show('🔥 ' + d.message, 'error'); reloadRef.current() } else if (d.type === 'NEGATIVE_FEEDBACK') { t.show('Có phản ánh tiêu cực mới. Bấm để xem.', 'warn', () => { setModel('sentiment'); setStatus('pending'); reloadRef.current() }); reloadRef.current() } } catch { /* ping */ } }
      ws.onclose = () => { setLive(false); if (!stop) timer = setTimeout(open, 3000) }
    }
    open(); return () => { stop = true; clearTimeout(timer); ws?.close() }
  }, [])

  const changeModel = (m) => {
    if (thr != null && saved != null && thr !== Math.round(saved * 100) && !confirm('Bạn có thay đổi chưa lưu. Bỏ thay đổi và chuyển mô hình?')) return
    setModel(m)
  }
  const doResolve = async () => {
    setBusy(true)
    try { await api(`/admin/ai/events/${model}/${resolve.id}/resolve`, { method: 'PATCH', body: { note: note || null } }); t.show(`Đã chuyển AI-${resolve.id} sang "Đã giải quyết".`); setResolve(null); setNote(''); reload() }
    catch (e) { t.show(e.status === 409 ? 'Sự kiện này đã được giải quyết trước đó. Danh sách đã được tải lại.' : e.message, 'error'); if (e.status === 409) { setResolve(null); reload() } }
    finally { setBusy(false) }
  }
  const doSave = async () => {
    setBusy(true)
    try { const r = await api(`/admin/ai/config/${model}`, { method: 'PUT', body: { confidence_threshold: thr / 100 } }); setSaved(r.confidence_threshold); t.show(`Đã lưu ngưỡng tin cậy ${thr}% cho mô hình ${MODELS.find((x) => x[0] === model)[1]}.`); setConfirmSave(false) }
    catch (e) { t.show('Không thể áp dụng cấu hình. Cấu hình cũ được giữ nguyên.', 'error'); setConfirmSave(false) }
    finally { setBusy(false) }
  }
  const doExport = async (format) => {
    setExp(false); t.show(`Đang tạo file ${format.toUpperCase()}…`, 'warn')
    try { await download('/admin/ai/logs/export', { model, status, from, to, format }, `ai_log_${model}.${format}`); t.show('Đã xuất log hệ thống.') }
    catch (e) { t.show(e.message === 'Không có dữ liệu để xuất' ? 'Không có dữ liệu để xuất trong bộ lọc hiện tại.' : e.message, 'error') }
  }
  const dirty = thr != null && saved != null && thr !== Math.round(saved * 100)
  const noThr = model === 'forecast'

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2"><div><div className="text-xs text-slate-500">Admin › Phản ánh › Phản ánh tiêu cực (AI)</div><h1 className="text-xl font-bold">Quản lý dịch vụ AI & Cảnh báo</h1></div>
        <span className={`ml-2 rounded px-2 py-0.5 text-xs ${live ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>{live ? '● Realtime' : '○ Đang kết nối lại…'}</span>
        <div className="relative ml-auto"><button className="btn-outline" onClick={() => setExp(!exp)}>⤓ Xuất log hệ thống ▾</button>
          {exp && <div className="absolute right-0 z-10 mt-1 w-40 rounded-lg border bg-white py-1 shadow">{[['csv', 'CSV'], ['xlsx', 'Excel (.xlsx)']].map(([k, l]) => <button key={k} className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => doExport(k)}>{l}</button>)}</div>}</div></div>

      <div className="card mb-3 grid gap-3 p-3 sm:grid-cols-3">
        <label className="text-sm"><span className="mb-1 block font-medium text-slate-600">Chọn mô hình AI</span><select className="input" value={model} onChange={(e) => changeModel(e.target.value)}>{MODELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="text-sm"><span className="mb-1 block font-medium text-slate-600">Từ ngày</span><input type="date" className="input" max={iso(today)} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="text-sm"><span className="mb-1 block font-medium text-slate-600">Đến ngày</span><input type="date" className="input" max={iso(today)} value={to} onChange={(e) => setTo(e.target.value)} /></label>
        {dateErr && <p className="text-sm text-red-600 sm:col-span-3">{dateErr}</p>}</div>

      <TrainPanel onToast={t.show} />

      {model === 'yolov8' && <CameraPanel onToast={t.show} />}

      <div className="mb-2 flex gap-2">{TABS.map(([k, l]) => <button key={k} className={`rounded-full border px-3 py-1 text-sm ${status === k ? 'bg-brand-500 text-white' : 'bg-white'}`} onClick={() => setStatus(k)}>{l}{ev?.counts && ` (${ev.counts[k]})`}</button>)}</div>
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">ID</th><th>Thời gian</th><th>Camera / Vị trí</th><th>Loại sự kiện</th><th>Độ tin cậy</th><th>Trạng thái xử lý</th><th>Bằng chứng</th><th></th></tr></thead>
        <tbody>{ev?.items?.map((r) => <tr key={r.id} className={`border-t ${r.status === 'Chưa xử lý' ? 'bg-orange-50' : ''}`}>
          <td className="p-2 font-medium">AI-{String(r.id).padStart(4, '0')}</td><td className="whitespace-nowrap">{fmtTime(r.time)}</td><td>{r.location}</td>
          <td title={r.detail}>{r.event}<div className="max-w-xs truncate text-xs text-slate-500">{r.detail}</div></td>
          <td className="whitespace-nowrap">{model === 'forecast' ? '—' : <><span className="mr-1 inline-block h-1.5 w-12 rounded bg-slate-200 align-middle"><span className="block h-full rounded bg-brand-500" style={{ width: `${Math.round(r.confidence * 100)}%` }} /></span>{Math.round(r.confidence * 100)}%</>}</td>
          <td><Badge tone={r.status === 'Chưa xử lý' ? 'red' : 'green'}>{r.status}</Badge></td>
          <td>{r.evidence ? <img src={r.evidence} alt="" className="h-9 w-12 cursor-zoom-in rounded object-cover" onClick={() => setLight(r)} onError={(e) => { e.currentTarget.replaceWith(Object.assign(document.createElement('span'), { textContent: '🖼', title: 'Không tải được ảnh' })) }} /> : '—'}</td>
          <td className="p-2">{r.status === 'Chưa xử lý' && model !== 'faceid' && <button className="btn-primary !py-0.5 text-xs" onClick={() => { setNote(''); setResolve(r) }}>✔ Cập nhật</button>}</td></tr>)}</tbody></table>
        {ev?.items && !ev.items.length && <Empty text="Không có sự kiện AI trong khoảng thời gian đã chọn." />}{loading && !ev && <Empty text="Đang tải…" />}</div>
      {ev?.items && <Pager page={ev.page} size={ev.size} total={ev.total} onPage={setPage} />}

      <div className="card mt-5 p-4"><h2 className="mb-1 font-semibold">Cấu hình mô hình AI – {MODELS.find((x) => x[0] === model)[1]}</h2>
        {noThr ? <p className="rounded bg-amber-50 p-2 text-sm text-amber-800">Mô hình Dự báo (Random Forest) không dùng ngưỡng tin cậy.</p> : thr == null ? <p className="text-sm text-slate-500">Đang tải…</p> : <>
          <p className="mb-2 text-sm text-slate-600">Ngưỡng tin cậy (Confidence Threshold) — chỉ ghi nhận / cảnh báo khi độ tin cậy ≥ ngưỡng.</p>
          <div className="flex flex-wrap items-center gap-3"><span className="text-xs text-slate-500">0%</span>
            <input type="range" min="0" max="100" step="1" value={thr} onChange={(e) => setThr(+e.target.value)} className="min-w-[12rem] flex-1 accent-orange-600" />
            <span className="text-xs text-slate-500">100%</span>
            <div className="flex items-center gap-1"><input type="number" min="0" max="100" className="input !w-20" value={thr} onChange={(e) => setThr(Math.max(0, Math.min(100, +e.target.value || 0)))} /><span className="text-sm">% ({(thr / 100).toFixed(2)})</span></div></div>
          <p className="mt-2 text-xs text-slate-500">Ngưỡng cao → ít báo động giả (False Positive) nhưng dễ bỏ sót; ngưỡng thấp → nhạy hơn.</p>
          <div className="mt-3 flex gap-2"><button className="btn-primary" disabled={!dirty} onClick={() => setConfirmSave(true)}>💾 Lưu cấu hình</button><button className="btn-outline" disabled={!dirty} onClick={() => setThr(Math.round(saved * 100))}>↺ Hoàn tác</button></div></>}</div>

      {resolve && <Modal title="Cập nhật trạng thái xử lý?" onClose={() => setResolve(null)} locked={busy}>
        <p className="text-sm">AI-{String(resolve.id).padStart(4, '0')} · {resolve.event} · tin cậy {Math.round(resolve.confidence * 100)}%</p>
        <p className="my-2 text-sm font-medium">Chưa xử lý → Đã giải quyết</p>
        <textarea className="input" rows={3} maxLength={500} placeholder="Ghi chú xử lý (tuỳ chọn, tối đa 500 ký tự)" value={note} onChange={(e) => setNote(e.target.value)} />
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" disabled={busy} onClick={() => setResolve(null)}>Hủy</button><button className="btn-primary" disabled={busy} onClick={doResolve}>✔ Xác nhận</button></div></Modal>}
      {confirmSave && <Modal title="Lưu cấu hình?" onClose={() => setConfirmSave(false)} locked={busy}>
        <p className="text-sm">Áp dụng ngưỡng <b>{thr}%</b> cho mô hình {MODELS.find((x) => x[0] === model)[1]}?</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" disabled={busy} onClick={() => setConfirmSave(false)}>Hủy</button><button className="btn-primary" disabled={busy} onClick={doSave}>Áp dụng</button></div></Modal>}
      {light && <Modal title={`AI-${String(light.id).padStart(4, '0')} · ${light.event}`} onClose={() => setLight(null)} wide><img src={light.evidence} alt="Bằng chứng" className="mx-auto max-h-[60vh] rounded" />
        <p className="mt-2 text-sm text-slate-600">{fmtTime(light.time)} · tin cậy {Math.round(light.confidence * 100)}%</p></Modal>}
      <Toast {...t} />
    </div>
  )
}