// Lớp gọi API: gắn JWT, tự làm mới access token khi 401, chuẩn hoá thông báo lỗi.
const KEY = 'kho_auth'

export const storage = {
  get() { try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch { /* bỏ qua */ } },
  clear() { try { localStorage.removeItem(KEY) } catch { /* bỏ qua */ } },
}

export function errorMessage(detail) {
  if (!detail) return 'Có lỗi xảy ra'
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) return detail.map((d) => d.msg).join('; ')
  if (detail.message) return detail.items?.length ? `${detail.message}: ${detail.items.map((i) => i.reason).join('; ')}` : detail.message
  return 'Có lỗi xảy ra'
}

async function refresh() {
  const auth = storage.get()
  if (!auth?.refresh_token) return false
  const r = await fetch('/api/auth/refresh', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: auth.refresh_token }),
  })
  if (!r.ok) { storage.clear(); return false }
  storage.set(await r.json())
  return true
}

export async function api(path, { method = 'GET', body, params, retry = true } = {}) {
  const qs = params ? '?' + new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)) : ''
  const auth = storage.get()
  const res = await fetch(`/api${path}${qs}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth.access_token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (res.status === 401 && retry && auth && (await refresh())) return api(path, { method, body, params, retry: false })
  if (!res.ok) {
    let data = null
    try { data = await res.json() } catch { /* không có body */ }
    const err = new Error(errorMessage(data?.detail))
    err.status = res.status
    throw err
  }
  return res.status === 204 ? null : res.json()
}

export const money = (n) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(n)

export function wsUrl(path) {
  const token = storage.get()?.access_token ?? ''
  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  return `${proto}://${location.host}${path}?token=${encodeURIComponent(token)}`
}

// Tải nhiều ảnh (multipart) – không đặt Content-Type để trình duyệt tự thêm boundary.
export async function uploadImages(files) {
  const fd = new FormData()
  for (const f of files) fd.append('files', f)
  const auth = storage.get()
  const res = await fetch('/api/admin/uploads', { method: 'POST', body: fd, headers: auth ? { Authorization: `Bearer ${auth.access_token}` } : {} })
  if (!res.ok) {
    let d = null; try { d = await res.json() } catch { /* không có body */ }
    throw new Error(errorMessage(d?.detail))
  }
  return (await res.json()).urls
}
