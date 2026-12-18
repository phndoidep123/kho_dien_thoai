import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'

export default function Footer() {
  const [s, setS] = useState(null)
  useEffect(() => { api('/site').then(setS).catch(() => setS({})) }, [])
  const name = s?.store_name || 'Kho Điện Thoại'
  const link = 'block text-slate-300 hover:text-white'
  return (
    <footer className="mb-[calc(3.5rem+env(safe-area-inset-bottom))] bg-slate-800 text-sm text-slate-300 md:mb-0">
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:grid-cols-2 sm:py-8 lg:grid-cols-4">
        <div>
          <p className="text-base font-bold text-white">📱 {name}</p>
          <p className="mt-2 text-slate-400">Điện thoại chính hãng, phụ kiện tương thích, tư vấn bằng AI và giao hàng theo dõi thời gian thực.</p>
        </div>
        <div className="space-y-1.5">
          <p className="font-semibold text-white">Cửa hàng</p>
          <Link to="/" className={link}>Sản phẩm</Link>
          <Link to="/huong-dan" className={link}>Hướng dẫn sử dụng</Link>
          <Link to="/gioi-thieu" className={link}>Giới thiệu</Link>
        </div>
        <div className="space-y-1.5">
          <p className="font-semibold text-white">Hỗ trợ khách hàng</p>
          <Link to="/don-hang" className={link}>Theo dõi đơn hàng</Link>
          <Link to="/gio-hang" className={link}>Giỏ hàng</Link>
          <Link to="/dang-nhap" className={link}>Tài khoản</Link>
        </div>
        <div className="space-y-1.5">
          <p className="font-semibold text-white">Liên hệ</p>
          {s?.store_address && <p>📍 {s.store_address}</p>}
          {s?.store_phone && <p>📞 <a className="hover:text-white" href={`tel:${s.store_phone.replace(/\s/g, '')}`}>{s.store_phone}</a></p>}
          {s?.store_email && <p>✉️ <a className="hover:text-white" href={`mailto:${s.store_email}`}>{s.store_email}</a></p>}
          {s?.store_hours && <p>🕒 {s.store_hours}</p>}
        </div>
      </div>
      <div className="border-t border-slate-700 py-3 text-center text-xs text-slate-400">© {new Date().getFullYear()} {name}. Bảo lưu mọi quyền.</div>
    </footer>
  )
}
