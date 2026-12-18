import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../context/Auth.jsx'

function Shell({ title, children, footer }) {
  return (
    <div className="mx-auto mt-6 max-w-md">
      <div className="card p-6"><h1 className="mb-4 text-xl font-bold">{title}</h1>{children}</div>
      <p className="mt-3 text-center text-sm">{footer}</p>
    </div>
  )
}

// 1. ĐĂNG NHẬP: Nhập Email + Mật khẩu -> Vào thẳng (Không cần OTP)
export function Login() {
  const { login } = useAuth(); const nav = useNavigate(); const loc = useLocation()
  const [f, setF] = useState({ email: '', password: '' }); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false)
  const successMsg = loc.state?.msg

  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const u = await login(f.email, f.password)
      nav(loc.state?.from ?? (u?.role === 'shipper' ? '/shipper' : u?.role === 'admin' ? '/admin' : '/'), { replace: true })
    } catch (x) {
      setErr(x.message); setBusy(false)
    }
  }
  return (
    <Shell title="Đăng nhập" footer={<>Chưa có tài khoản? <Link to="/dang-ky" className="text-brand-600 underline">Đăng ký</Link></>}>
      <form onSubmit={submit} className="space-y-3">
        {successMsg && <p className="rounded bg-green-50 p-2 text-xs text-green-700">{successMsg}</p>}
        <input className="input" type="email" required placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <input className="input" type="password" required placeholder="Mật khẩu" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <div className="text-right">
          <Link to="/quen-mat-khau" className="text-xs text-brand-600 hover:underline">Quên mật khẩu?</Link>
        </div>
        {err && <p className="text-sm text-red-600">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
    </Shell>
  )
}

// 2. ĐĂNG KÝ: Điền form -> Gửi OTP qua Mailtrap -> Nhập OTP để hoàn tất tạo tài khoản
export function Register() {
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [f, setF] = useState({ full_name: '', email: '', password: '', phone: '', address: '', otp: '' })
  const [err, setErr] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submitStep1 = async (e) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true)
    try {
      await api('/auth/register', {
        method: 'POST',
        body: {
          full_name: f.full_name,
          email: f.email,
          password: f.password,
          phone: f.phone || null,
          address: f.address || null
        }
      })
      setInfo('Mã OTP xác thực đã được gửi tới Mailtrap của bạn.')
      setStep(2)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  const submitStep2 = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api('/auth/register/verify', {
        method: 'POST',
        body: { email: f.email, otp: f.otp }
      })
      nav('/dang-nhap', { replace: true, state: { msg: 'Đăng ký thành công! Vui lòng đăng nhập.' } })
    } catch (x) {
      setErr(x.message); setBusy(false)
    }
  }

  return (
    <Shell
      title={step === 1 ? 'Đăng ký tài khoản' : 'Xác thực email đăng ký'}
      footer={<>Đã có tài khoản? <Link to="/dang-nhap" className="text-brand-600 underline">Đăng nhập</Link></>}
    >
      {step === 1 ? (
        <form onSubmit={submitStep1} className="space-y-3">
          <input className="input" required minLength={2} placeholder="Họ và tên" value={f.full_name} onChange={set('full_name')} />
          <input className="input" type="email" required placeholder="Email" value={f.email} onChange={set('email')} />
          <input className="input" type="password" required minLength={6} placeholder="Mật khẩu (từ 6 ký tự)" value={f.password} onChange={set('password')} />
          <input className="input" placeholder="Số điện thoại (không bắt buộc)" value={f.phone} onChange={set('phone')} />
          <input className="input" placeholder="Địa chỉ giao hàng (không bắt buộc)" value={f.address} onChange={set('address')} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang gửi mã OTP…' : 'Đăng ký'}</button>
        </form>
      ) : (
        <form onSubmit={submitStep2} className="space-y-3">
          {info && <p className="rounded bg-green-50 p-2 text-xs text-green-700">{info}</p>}
          <input
            className="input text-center font-bold tracking-widest"
            required
            maxLength={6}
            placeholder="Nhập mã OTP 6 số từ Mailtrap"
            value={f.otp}
            onChange={set('otp')}
          />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang tạo tài khoản…' : 'Xác nhận & Hoàn tất'}</button>
          <button type="button" onClick={() => { setStep(1); setErr('') }} className="w-full text-center text-xs text-slate-500 hover:underline">← Quay lại chỉnh sửa thông tin</button>
        </form>
      )}
    </Shell>
  )
}

// 3. QUÊN MẬT KHẨU: Nhập Email -> Gửi OTP qua Mailtrap -> Đổi mật khẩu mới
export function ForgotPassword() {
  const nav = useNavigate()
  const [step, setStep] = useState(1)
  const [email, setEmail] = useState('')
  const [otp, setOtp] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [err, setErr] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false)

  const sendOtp = async (e) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true)
    try {
      await api('/auth/forgot-password', { method: 'POST', body: { email } })
      setInfo('Đã gửi mã OTP qua Mailtrap. Kiểm tra hộp thư để lấy mã!')
      setStep(2)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }

  const resetPass = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      await api('/auth/reset-password', { method: 'POST', body: { email, otp, new_password: newPassword } })
      nav('/dang-nhap', { replace: true, state: { msg: 'Đặt lại mật khẩu thành công! Vui lòng đăng nhập.' } })
    } catch (x) {
      setErr(x.message); setBusy(false)
    }
  }

  return (
    <Shell title="Quên mật khẩu" footer={<Link to="/dang-nhap" className="text-brand-600 underline">← Quay lại đăng nhập</Link>}>
      {step === 1 ? (
        <form onSubmit={sendOtp} className="space-y-3">
          <input className="input" type="email" required placeholder="Nhập email tài khoản" value={email} onChange={(e) => setEmail(e.target.value)} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi mã OTP'}</button>
        </form>
      ) : (
        <form onSubmit={resetPass} className="space-y-3">
          {info && <p className="rounded bg-green-50 p-2 text-xs text-green-700">{info}</p>}
          <input className="input text-center font-bold tracking-widest" required maxLength={6} placeholder="Mã OTP 6 số" value={otp} onChange={(e) => setOtp(e.target.value)} />
          <input className="input" type="password" required minLength={6} placeholder="Mật khẩu mới (từ 6 ký tự)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          {err && <p className="text-sm text-red-600">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Đang lưu…' : 'Đổi mật khẩu'}</button>
        </form>
      )}
    </Shell>
  )
}