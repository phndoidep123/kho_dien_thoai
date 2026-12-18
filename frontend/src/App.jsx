import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import { useAuth } from './context/Auth.jsx'
import Home from './pages/Home.jsx'
import ProductDetail from './pages/ProductDetail.jsx'
import Guides from './pages/Guides.jsx'
import About from './pages/About.jsx'
import Cart from './pages/Cart.jsx'
import Checkout from './pages/Checkout.jsx'
import PayMock from './pages/PayMock.jsx'
import Orders from './pages/Orders.jsx'
import OrderDetail from './pages/OrderDetail.jsx'
import Attendance from './pages/Attendance.jsx'
import Schedule from './pages/Schedule.jsx'
import Payroll from './pages/Payroll.jsx'
import WarehouseSearch from './components/WarehouseSearch.jsx' // Component AI Search Kho vừa tạo
import ShipperOrders from './pages/ShipperOrders.jsx'
import ShipperDelivery from './pages/ShipperDelivery.jsx'
import { Login, Register, ForgotPassword } from './pages/AuthPages.jsx'
import AdminLayout from './admin/AdminLayout.jsx'
import AdminDashboard from './admin/Dashboard.jsx'
import AdminProducts from './admin/Products.jsx'
import AdminUsers from './admin/Users.jsx'
import AdminOrders from './admin/Orders.jsx'
import AdminInventory from './admin/Inventory.jsx'
import AdminAI from './admin/AI.jsx'
import AdminHR from './admin/HR.jsx'
import AdminForecast from './admin/Forecast.jsx'
import AdminSite from './admin/Site.jsx'

function RequireCustomer({ children }) {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <p className="p-8 text-center text-slate-500">Đang tải…</p>
  if (!user) return <Navigate to="/dang-nhap" state={{ from: loc.pathname }} replace />
  if (user.role !== 'customer') return (
    <div className="mx-auto max-w-xl p-8 text-center">
      <p className="text-lg font-semibold">Khu vực dành cho khách hàng</p>
    </div>
  )
  return children
}

function RequireShipper({ children }) {
  const { user, ready } = useAuth()
  const loc = useLocation()
  if (!ready) return <p className="p-8 text-center text-slate-500">Đang tải…</p>
  if (!user) return <Navigate to="/dang-nhap" state={{ from: loc.pathname }} replace />
  if (user.role !== 'shipper') return (
    <div className="mx-auto max-w-xl p-8 text-center">
      <p className="text-lg font-semibold">Khu vực dành cho shipper</p>
    </div>
  )
  return children
}

export default function App() {
  return (
    <Routes>
      <Route path="/pay/:code" element={<PayMock />} />
      <Route path="admin" element={<AdminLayout />}>
        <Route index element={<AdminDashboard />} />
        <Route path="products" element={<AdminProducts />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="inventory" element={<AdminInventory />} />
        <Route path="ai" element={<AdminAI />} />
        <Route path="forecast" element={<AdminForecast />} />
        <Route path="hr" element={<AdminHR />} />
        <Route path="users" element={<AdminUsers />} />
        <Route path="site" element={<AdminSite />} />
      </Route>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="san-pham/:id" element={<ProductDetail />} />
        <Route path="gioi-thieu" element={<About />} />
        <Route path="huong-dan" element={<Guides />} />
        <Route path="huong-dan/:id" element={<Guides />} />
        <Route path="gio-hang" element={<Cart />} />
        <Route path="thanh-toan" element={<RequireCustomer><Checkout /></RequireCustomer>} />
        <Route path="don-hang" element={<RequireCustomer><Orders /></RequireCustomer>} />
        <Route path="don-hang/:id" element={<RequireCustomer><OrderDetail /></RequireCustomer>} />
        <Route path="shipper" element={<RequireShipper><ShipperOrders /></RequireShipper>} />
        <Route path="shipper/don/:id" element={<RequireShipper><ShipperDelivery /></RequireShipper>} />
        <Route path="attendance" element={<Attendance />} />
        <Route path="lich-lam-viec" element={<Schedule />} />
        <Route path="bang-luong" element={<Payroll />} />
        {/* Thêm Route cho Tra cứu vị trí kho (AI Search) */}
        <Route path="tra-cuu-kho" element={<WarehouseSearch />} />
        <Route path="dang-nhap" element={<Login />} />
<Route path="dang-ky" element={<Register />} />
<Route path="quen-mat-khau" element={<ForgotPassword />} />
        <Route path="*" element={<p className="p-10 text-center">Không tìm thấy trang.</p>} />
      </Route>
    </Routes>
  )
}