import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, money } from '../api'

// Trang cổng thanh toán GIẢ LẬP (bước 10-11 của sơ đồ T3.9). Khi dùng cổng thật, trang này do cổng cung cấp.
export default function PayMock() {
  const { code } = useParams()
  const [info, setInfo] = useState(null)
  const [done, setDone] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api(`/payments/mock/${code}`).then(setInfo).catch((e) => setErr(e.message)) }, [code])

  const pay = async (result) => {
    try { setDone(await api(`/payments/mock/${code}/pay`, { method: 'POST', body: { result } })) } catch (e) { setErr(e.message) }
  }

  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border bg-white p-6 shadow">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Cổng thanh toán mô phỏng</p>
      {err && <p className="mt-3 text-red-600">{err}</p>}
      {info && !done && (
        <>
          <h1 className="mt-2 text-xl font-bold">Thanh toán đơn #{info.order_id}</h1>
          <p className="mt-1 text-3xl font-bold text-brand-600">{money(info.amount)}</p>
          <p className="text-sm text-slate-500">Phương thức: {info.method} · Mã GD: {info.transaction_code}</p>
          {info.status !== 'PENDING' ? <p className="mt-4">Giao dịch đã xử lý: <b>{info.status}</b></p> : (
            <div className="mt-5 flex gap-2">
              <button className="btn-primary flex-1" onClick={() => pay('SUCCESS')}>Thanh toán thành công</button>
              <button className="btn-outline flex-1" onClick={() => pay('FAILED')}>Giả lập thất bại</button>
            </div>
          )}
        </>
      )}
      {done && (
        <div className="mt-3 text-center">
          <p className="text-4xl">{done.status === 'SUCCESS' ? '✅' : '❌'}</p>
          <p className="mt-2 font-semibold">{done.status === 'SUCCESS' ? 'Thanh toán thành công' : 'Thanh toán không thành công'}</p>
          {done.order_status === 'CANCELLED' && done.status !== 'SUCCESS' && <p className="text-sm text-red-600">Đơn đã bị huỷ (có thể do hết hàng).</p>}
          <Link to={`/don-hang/${done.order_id}`} className="btn-primary mt-4">Xem đơn hàng</Link>
        </div>
      )}
    </div>
  )
}
