import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

export const fmtTime = (s) => (s ? new Date(s + (s.endsWith('Z') ? '' : 'Z')).toLocaleString('vi-VN') : '—')

/** Tải dữ liệu từ API, tự tải lại khi params đổi. */
export function useFetch(path, params) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const key = JSON.stringify(params ?? {})
  const reload = useCallback(() => {
    setLoading(true); setError('')
    return api(path, { params }).then(setData).catch((e) => setError(e.message)).finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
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
export const Field = ({ label, children }) => <label className="block text-sm"><span className="mb-1 block font-medium text-slate-600">{label}</span>{children}</label>
export const Empty = ({ text = 'Không có dữ liệu' }) => <p className="py-8 text-center text-sm text-slate-500">{text}</p>

export async function download(path, params, filename) {
  const { storage } = await import('../api')
  const qs = '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null))
  const r = await fetch(`/api${path}${qs}`, { headers: { Authorization: `Bearer ${storage.get()?.access_token}` } })
  if (!r.ok) { let m = 'Không thể xuất log'; try { m = (await r.json()).detail } catch { /* */ } throw new Error(m) }
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url)
}
