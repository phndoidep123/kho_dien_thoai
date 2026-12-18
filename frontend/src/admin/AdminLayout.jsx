import { NavLink, Outlet, Link, Navigate } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '../context/Auth.jsx'

const MENU = [
  ['/admin', '📊', 'Dashboard', true], 
  ['/admin/products', '📦', 'Sản phẩm'], 
  ['/admin/orders', '🧾', 'Đơn hàng'],
  ['/admin/inventory', '🏬', 'Kho & Nhà cung cấp'], 
  ['/admin/ai', '🤖', 'Phản ánh & Camera cháy (AI)'],
  ['/admin/forecast', '📈', 'Dự báo & tồn kho'],
  ['/admin/hr', '👥', 'Phân ca & Lương'], 
  ['/admin/users', '🔑', 'Tài khoản'],
  ['/admin/site', '🏠', 'Trang giới thiệu'],
]

const cls = ({ isActive }) => `block rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-500 text-white' : 'text-slate-700 hover:bg-slate-200'}`

export default function AdminLayout() {
  const { user, ready, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const loc = useLocation()
  useEffect(() => { setOpen(false) }, [loc.pathname])
  useEffect(() => { document.body.style.overflow = open ? 'hidden' : ''; return () => { document.body.style.overflow = '' } }, [open])

  if (!ready) return <p className="p-8 text-center text-slate-500">Đang tải…</p>
  if (!user) return <Navigate to="/dang-nhap" state={{ from: '/admin' }} replace />
  if (user.role !== 'admin') return (
    <div className="p-10 text-center">
      <p className="text-lg font-semibold">403 – Bạn không có quyền truy cập.</p>
      <Link className="text-brand-600 underline" to="/">Về cửa hàng</Link>
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-300 bg-white px-4 py-2 shadow-sm">
        <button aria-label="Mở menu" className="-ml-1 rounded-lg p-1.5 text-xl leading-none hover:bg-slate-100 lg:hidden" onClick={() => setOpen(!open)}>{open ? '✕' : '☰'}</button>
        <Link to="/admin" className="flex items-center gap-2 font-bold text-brand-600">
  <img src="/logo.png" alt="Logo" className="h-8 w-auto object-contain" />
  <span className="hidden sm:inline">Shop DT Admin</span>
</Link>
        <span className="ml-auto hidden text-sm font-medium text-slate-700 md:inline">👤 {user.full_name}</span>
        <Link to="/" className="btn-outline ml-auto !min-h-0 !py-1 text-xs md:ml-0">Cửa hàng</Link>
        <button className="btn-outline !py-1 text-xs text-red-600 border-red-300 hover:bg-red-50" onClick={() => { logout(); location.href = '/dang-nhap' }}>Thoát</button>
      </header>
      <div className="flex">
        {open && <div className="fixed inset-0 top-12 z-10 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
        <aside className={`${open ? 'translate-x-0' : '-translate-x-full'} fixed bottom-0 left-0 top-12 z-20 w-64 max-w-[85vw] space-y-1 overflow-y-auto border-r bg-white p-3 shadow-lg transition-transform duration-200 lg:sticky lg:h-[calc(100vh-3rem)] lg:w-60 lg:max-w-none lg:translate-x-0 lg:shadow-sm`}>
          {MENU.map(([to, ic, t, end]) => <NavLink key={to} to={to} end={end} className={cls}>{ic} {t}</NavLink>)}
        </aside>
        <main className="min-w-0 flex-1 p-3 sm:p-4 lg:p-6"><Outlet /></main>
      </div>
    </div>
  )
}