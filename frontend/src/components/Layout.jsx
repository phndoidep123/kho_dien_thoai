import { useState, useRef, useEffect } from 'react'
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/Auth.jsx'
import { useCart } from '../context/Cart.jsx'
import ChatWidget from './ChatWidget.jsx'
import Footer from './Footer.jsx'

const navCls = ({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-brand-500 text-white' : 'hover:bg-slate-200'}`

export default function Layout() {
  const { user, logout } = useAuth()
  const { count } = useCart()
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [staffMenuOpen, setStaffMenuOpen] = useState(false)
  const staffMenuRef = useRef(null)
  const [drawer, setDrawer] = useState(false)
  const loc = useLocation()
  useEffect(() => { setDrawer(false) }, [loc.pathname])
  useEffect(() => {
    document.body.style.overflow = drawer ? 'hidden' : ''
    const h = (e) => e.key === 'Escape' && setDrawer(false)
    window.addEventListener('keydown', h)
    return () => { window.removeEventListener('keydown', h); document.body.style.overflow = '' }
  }, [drawer])

  const search = (e) => { e.preventDefault(); nav(`/?q=${encodeURIComponent(q)}`) }

  const isLoggedIn = Boolean(user || localStorage.getItem('token') || localStorage.getItem('access_token'));
  
  // Kiểm tra xem user hiện tại có phải là nhân viên / quản trị viên hay không
  const isStaff = user && (user.role === 'staff' || user.role === 'admin' || user.role === 'employee' || user.role?.name === 'staff' || user.role?.name === 'admin');
  const isShipper = user?.role === 'shipper' || user?.role?.name === 'shipper';

  // Đóng menu thả xuống khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (staffMenuRef.current && !staffMenuRef.current.contains(event.target)) {
        setStaffMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-300 bg-slate-200 shadow-sm">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5">
          <button aria-label="Mở menu" className="-ml-1 rounded-lg p-1.5 text-xl leading-none hover:bg-slate-300 lg:hidden" onClick={() => setDrawer(true)}>☰</button>
          <Link to="/" className="shrink-0 text-base font-bold text-slate-800">📱 Shop DT</Link>
          
          <form onSubmit={search} className="mx-2 hidden max-w-md flex-1 md:block">
            <input className="input w-full" placeholder="Tìm điện thoại, hãng, phụ kiện…" value={q} onChange={(e) => setQ(e.target.value)} />
          </form>

          <nav className="ml-auto hidden items-center gap-1 lg:flex">
            <NavLink to="/" end className={navCls}>Cửa hàng</NavLink>
            <NavLink to="/huong-dan" className={navCls}>Hướng dẫn</NavLink>
            <NavLink to="/gioi-thieu" className={navCls}>Giới thiệu</NavLink>
            {isLoggedIn && !isShipper && <NavLink to="/don-hang" className={navCls}>Đơn hàng</NavLink>}
            {isShipper && <NavLink to="/shipper" className={navCls}>🛵 Đơn giao</NavLink>}
            
            {/* GOM NHÓM CÁC TÍNH NĂNG NGHIỆP VỤ NHÂN VIÊN VÀO DROPDOWN THẢ XUỐNG */}
            {isStaff && (
              <div className="relative" ref={staffMenuRef}>
                <button
                  onClick={() => setStaffMenuOpen(!staffMenuOpen)}
                  className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${staffMenuOpen ? 'bg-brand-500 text-white' : 'hover:bg-slate-300 text-slate-700'}`}
                >
                  <span>⚡ Nghiệp vụ ▾</span>
                </button>

                {staffMenuOpen && (
                  <div className="absolute right-0 mt-2 w-52 bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50 text-slate-700 animate-in fade-in zoom-in-95">
                    <NavLink to="/tra-cuu-kho" onClick={() => setStaffMenuOpen(false)} className="block px-4 py-2 hover:bg-slate-100 text-sm font-medium">📦 Tra cứu kho</NavLink>
                    <NavLink to="/attendance" onClick={() => setStaffMenuOpen(false)} className="block px-4 py-2 hover:bg-slate-100 text-sm font-medium">📅 Điểm danh</NavLink>
                    <NavLink to="/lich-lam-viec" onClick={() => setStaffMenuOpen(false)} className="block px-4 py-2 hover:bg-slate-100 text-sm font-medium">🗓️ Lịch làm việc</NavLink>
                    <NavLink to="/bang-luong" onClick={() => setStaffMenuOpen(false)} className="block px-4 py-2 hover:bg-slate-100 text-sm font-medium">💰 Bảng lương</NavLink>
                    {(user?.role === 'admin' || user?.role?.name === 'admin') && (
                      <>
                        <div className="my-1 border-t border-slate-200"></div>
                        <NavLink to="/admin" onClick={() => setStaffMenuOpen(false)} className="block px-4 py-2 hover:bg-brand-50 text-sm font-bold text-brand-600">🛠 Quản trị hệ thống</NavLink>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </nav>

          <Link to="/gio-hang" className="relative ml-auto flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-300 lg:ml-0">
            🛒 <span className="hidden sm:inline">Giỏ hàng</span>
            {count > 0 && <span className="ml-0.5 rounded-full bg-brand-500 px-1.5 py-0.5 text-xs text-white font-bold">{count}</span>}
          </Link>

          {isLoggedIn ? (
            <div className="hidden items-center gap-2 border-l border-slate-300 pl-3 text-sm sm:flex">
              <span className="hidden max-w-[8rem] truncate sm:inline font-medium text-slate-700">👤 {user?.full_name || 'Tài khoản'}</span>
              <button className="btn-outline !py-1 text-xs" onClick={() => { logout(); localStorage.removeItem('token'); localStorage.removeItem('access_token'); nav('/'); window.location.reload(); }}>Đăng xuất</button>
            </div>
          ) : (
            <Link to="/dang-nhap" className="btn-primary !min-h-0 !py-1.5 text-xs">Đăng nhập</Link>
          )}
        </div>

        <form onSubmit={search} className="px-4 pb-2 md:hidden">
          <input className="input w-full" placeholder="Tìm điện thoại…" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-4 sm:py-5 md:pb-8"><Outlet /></main>
      <Footer />
      <ChatWidget />

      {/* Điều hướng đáy cho Mobile (< 768px) */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-slate-300 bg-slate-200 text-center text-[11px] leading-tight md:hidden">
        {[
          ['/', '🏬', 'Cửa hàng', true],
          ['/huong-dan', '📖', 'Hướng dẫn'],
          isShipper ? ['/shipper', '🛵', 'Đơn giao'] : isLoggedIn ? ['/don-hang', '📦', 'Đơn hàng'] : ['/gioi-thieu', 'ℹ️', 'Giới thiệu'],
        ].map(([to, ic, t, end]) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `flex flex-col items-center justify-center gap-0.5 py-2 ${isActive ? 'font-semibold text-brand-600' : 'text-slate-700'}`}><span className="text-lg leading-none">{ic}</span>{t}</NavLink>
        ))}
        <button type="button" onClick={() => setDrawer(true)} className="flex flex-col items-center justify-center gap-0.5 py-2 text-slate-700"><span className="text-lg leading-none">☰</span>Menu</button>
      </nav>

      {/* Ngăn kéo menu (điện thoại và máy tính bảng) */}
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} />
          <aside className="pb-safe absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <span className="font-bold">📱 Shop DT</span>
              <button aria-label="Đóng menu" className="rounded p-1 text-xl leading-none text-slate-500" onClick={() => setDrawer(false)}>✕</button>
            </div>
            {isLoggedIn && <p className="border-b border-slate-100 px-4 py-3 text-sm font-medium text-slate-700">👤 {user?.full_name || 'Tài khoản'}</p>}
            <div className="flex-1 space-y-0.5 p-2 text-sm">
              {[
                ['/', '🏬 Cửa hàng', true], ['/huong-dan', '📖 Hướng dẫn sử dụng'], ['/gioi-thieu', 'ℹ️ Giới thiệu'], ['/gio-hang', '🛒 Giỏ hàng'],
                ...(isLoggedIn && !isShipper ? [['/don-hang', '📦 Đơn hàng của tôi']] : []),
                ...(isShipper ? [['/shipper', '🛵 Đơn giao hàng']] : []),
              ].map(([to, t, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `block rounded-lg px-3 py-2.5 font-medium ${isActive ? 'bg-brand-500 text-white' : 'hover:bg-slate-100'}`}>{t}</NavLink>)}
              {isStaff && (
                <>
                  <p className="px-3 pb-1 pt-3 text-xs font-semibold uppercase text-slate-400">Nghiệp vụ nhân viên</p>
                  {[['/tra-cuu-kho', '📦 Tra cứu kho'], ['/attendance', '📅 Điểm danh'], ['/lich-lam-viec', '🗓️ Lịch làm việc'], ['/bang-luong', '💰 Bảng lương']].map(([to, t]) =>
                    <NavLink key={to} to={to} className={({ isActive }) => `block rounded-lg px-3 py-2.5 font-medium ${isActive ? 'bg-brand-500 text-white' : 'hover:bg-slate-100'}`}>{t}</NavLink>)}
                  {(user?.role === 'admin' || user?.role?.name === 'admin') && <NavLink to="/admin" className="block rounded-lg px-3 py-2.5 font-bold text-brand-600 hover:bg-brand-50">🛠 Quản trị hệ thống</NavLink>}
                </>
              )}
            </div>
            <div className="border-t border-slate-200 p-3">
              {isLoggedIn
                ? <button className="btn-outline w-full text-red-600" onClick={() => { logout(); localStorage.removeItem('token'); localStorage.removeItem('access_token'); nav('/'); window.location.reload() }}>Đăng xuất</button>
                : <Link to="/dang-nhap" className="btn-primary w-full">Đăng nhập / Đăng ký</Link>}
            </div>
          </aside>
        </div>
      )}
    </div>
  )
}