import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { api, storage } from '../api'

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => storage.get()?.user ?? null)
  const [ready, setReady] = useState(false)

  useEffect(() => {  // xác thực lại token đã lưu khi mở trang
    if (!storage.get()) { setReady(true); return }
    api('/users/me').then(setUser).catch(() => { storage.clear(); setUser(null) }).finally(() => setReady(true))
  }, [])

  const login = useCallback(async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } })
    storage.set(data); setUser(data.user); return data.user
  }, [])

  const register = useCallback(async (form) => {
    const data = await api('/auth/register', { method: 'POST', body: form })
    storage.set(data); setUser(data.user); return data.user
  }, [])

  const logout = useCallback(() => { 
    storage.clear(); 
    // Xóa sạch giỏ hàng trong localStorage khi đăng xuất
    localStorage.removeItem('kho_cart');
    setUser(null);
    // Tải lại trang hoặc làm mới state giỏ hàng nếu cần thiết để cập nhật giao diện ngay lập tức
    window.location.href = '/';
  }, [])

  return <Ctx.Provider value={{ user, ready, login, register, logout }}>{children}</Ctx.Provider>
}