import { useEffect, useState } from 'react'
import { api } from '../api'
import { Err, Field, Toast, useToast } from './ui.jsx'
import RichText from '../components/RichText.jsx'

const INFO = [['store_name', 'Tên cửa hàng'], ['store_address', 'Địa chỉ'], ['store_phone', 'Điện thoại'], ['store_email', 'Email'], ['store_hours', 'Giờ làm việc']]

export default function Site() {
  const [f, setF] = useState(null)
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const t = useToast()
  useEffect(() => { api('/admin/site').then(setF).catch((e) => setErr(e.message)) }, [])
  if (!f) return <div><Err msg={err} />{!err && <p className="text-slate-500">Đang tải…</p>}</div>
  const set = (k, v) => setF({ ...f, [k]: v })
  const save = async () => {
    setErr(''); setBusy(true)
    try { setF(await api('/admin/site', { method: 'PUT', body: f })); t.show('Đã lưu trang giới thiệu') } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-bold">Trang giới thiệu & thông tin liên hệ</h1>
        <a className="btn-outline" href="/gioi-thieu" target="_blank" rel="noreferrer">Xem trang ↗</a>
        <button className="btn-primary" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button>
      </div>
      <Err msg={err} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card space-y-3 p-4 lg:col-span-2">
          <Field label="Tiêu đề trang giới thiệu *"><input className="input" value={f.about_title} onChange={(e) => set('about_title', e.target.value)} /></Field>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-slate-600">Nội dung *</span>
            <button className="text-sm text-brand-600 underline" onClick={() => setPreview(!preview)}>{preview ? 'Quay lại soạn thảo' : 'Xem trước'}</button>
          </div>
          {preview
            ? <div className="rounded border border-slate-200 p-3"><RichText text={f.about_content} /></div>
            : <textarea className="input font-mono text-sm" rows={18} value={f.about_content} onChange={(e) => set('about_content', e.target.value)} />}
          <p className="text-xs text-slate-500">Cú pháp: <code>## Tiêu đề mục</code> · <code>- Gạch đầu dòng</code> · cách một dòng trống để tách đoạn.</p>
        </div>
        <div className="card space-y-3 p-4">
          <p className="font-semibold">Thông tin ở chân trang (footer)</p>
          {INFO.map(([k, l]) => <Field key={k} label={l}><input className="input" value={f[k] ?? ''} onChange={(e) => set(k, e.target.value)} /></Field>)}
        </div>
      </div>
      <Toast {...t} />
    </div>
  )
}
