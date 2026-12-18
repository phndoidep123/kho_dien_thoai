import { createContext, useContext, useEffect, useState } from 'react'
import { storage } from '../api'

const Ctx = createContext(null)
export const useCart = () => useContext(Ctx)
const KEY = 'kho_cart'

// Mỗi dòng: { variant_id, name, color, ram_gb, rom_gb, price, stock, image_url, quantity }
export function CartProvider({ children }) {
  const [items, setItems] = useState(() => { try { return JSON.parse(localStorage.getItem(KEY)) ?? [] } catch { return [] } })
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(items)) } catch { /* bỏ qua */ } }, [items])

  const add = (line, qty = 1) => {
    // Kiểm tra xem người dùng đã đăng nhập hay chưa dựa vào storage của api.js hoặc localStorage
    const authData = storage.get();
    const token = authData?.token || authData?.access_token || localStorage.getItem('token') || localStorage.getItem('access_token');

    if (!token) {
      alert('Vui lòng đăng nhập trước khi thêm sản phẩm vào giỏ hàng!');
      return false;
    }

    // Nếu đã đăng nhập -> Cho phép thêm sản phẩm vào giỏ hàng bình thường
    setItems((cur) => {
      const found = cur.find((i) => i.variant_id === line.variant_id)
      if (found) return cur.map((i) => i.variant_id === line.variant_id ? { ...i, quantity: Math.min(i.quantity + qty, i.stock, 20) } : i)
      return [...cur, { ...line, quantity: Math.min(qty, line.stock, 20) }]
    })
    return true
  }

  const setQty = (id, q) => setItems((cur) => cur.map((i) => i.variant_id === id ? { ...i, quantity: Math.max(1, Math.min(q, i.stock, 20)) } : i))
  const remove = (id) => setItems((cur) => cur.filter((i) => i.variant_id !== id))
  const clear = () => setItems([])
  const count = items.reduce((s, i) => s + i.quantity, 0)
  const total = items.reduce((s, i) => s + i.quantity * i.price, 0)

  return <Ctx.Provider value={{ items, add, setQty, remove, clear, count, total }}>{children}</Ctx.Provider>
}

export const lineFrom = (product, v) => ({
  variant_id: v.id, name: product.name, color: v.color, ram_gb: v.ram_gb, rom_gb: v.rom_gb,
  price: v.sale_price, stock: v.stock_quantity, image_url: product.image_url,
})