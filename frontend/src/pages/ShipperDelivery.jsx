import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import L from 'leaflet'
import { api, money, wsUrl } from '../api'

const icon = L.divIcon({ html: '<div style="font-size:26px;line-height:26px">🛵</div>', className: '', iconSize: [26, 26], iconAnchor: [13, 13] })
const HCM = [10.7769, 106.7009]
const SEND_EVERY = 5000 // gửi GPS mỗi 5 giây

export default function ShipperDelivery() {
  const { id } = useParams()
  const nav = useNavigate()
  const [order, setOrder] = useState(null)
  const [err, setErr] = useState('')
  const [sharing, setSharing] = useState(false)
  const [simulating, setSimulating] = useState(false)
  const [wsOk, setWsOk] = useState(false)
  const [pos, setPos] = useState(null)
  const [busy, setBusy] = useState(false)

  const el = useRef(null), map = useRef(null), marker = useRef(null), line = useRef(null), path = useRef([])
  const last = useRef(null), ws = useRef(null), watch = useRef(null), timer = useRef(null), simTimer = useRef(null)

  useEffect(() => {
    api('/shipper/orders/mine', { params: { state: 'active' } })
      .then((list) => {
        const o = list.find((x) => String(x.id) === id)
        o ? setOrder(o) : setErr('Không tìm thấy đơn đang giao của bạn.')
      })
      .catch((e) => setErr(e.message))
  }, [id])

  useEffect(() => {
    if (!order || !el.current) return
    map.current = L.map(el.current).setView(HCM, 14)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(map.current)
    line.current = L.polyline([], { color: '#c97a18', weight: 4 }).addTo(map.current)
    return () => {
      map.current?.remove()
      map.current = marker.current = null
      path.current = []
    }
  }, [order])

  const resetTrack = () => {
    path.current = []
    line.current?.setLatLngs([])
  }

  const draw = (lat, lng) => {
    path.current.push([lat, lng])
    if (!map.current) return
    if (!marker.current) marker.current = L.marker([lat, lng], { icon }).addTo(map.current)
    else marker.current.setLatLng([lat, lng])
    line.current?.setLatLngs(path.current)
    map.current.panTo([lat, lng])
  }

  const stop = () => {
    if (navigator.geolocation && watch.current != null) {
      navigator.geolocation.clearWatch(watch.current)
    }
    clearInterval(timer.current)
    clearInterval(simTimer.current)
    watch.current = null
    timer.current = null
    simTimer.current = null
    ws.current?.close()
    ws.current = null
    setSharing(false)
    setSimulating(false)
    setWsOk(false)
  }
  useEffect(() => stop, []) // eslint-disable-line react-hooks/exhaustive-deps

  const openSocket = () => {
    const sock = new WebSocket(wsUrl(`/ws/shipper/${id}`))
    ws.current = sock
    sock.onopen = () => setWsOk(true)
    sock.onclose = () => setWsOk(false)
  }

  const start = () => {
    stop() // Dừng mô phỏng nếu đang chạy
    resetTrack()
    setErr('')
    if (!navigator.geolocation) return setErr('Trình duyệt không hỗ trợ GPS.')
    openSocket()
    watch.current = navigator.geolocation.watchPosition(
      (p) => {
        const c = { lat: p.coords.latitude, lng: p.coords.longitude }
        last.current = c
        setPos(c)
        draw(c.lat, c.lng)
      },
      (e) => {
        setErr(e.code === 1 ? 'Bạn chưa cho phép truy cập vị trí.' : 'Không lấy được vị trí GPS.')
        stop()
      },
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 15000 }
    )
    timer.current = setInterval(async () => {
      const c = last.current
      if (!c) return
      if (ws.current?.readyState === 1) ws.current.send(JSON.stringify({ ...c, ts: Date.now() / 1000 }))
      else try { await api(`/shipper/orders/${id}/location`, { method: 'POST', body: c }) } catch { /* thử lại sau */ }
    }, SEND_EVERY)
    setSharing(true)
  }

  // 🤖 Giả lập di chuyển bám theo đường thực tế (OSRM) và tự động tắt GPS thật để không xung đột
  const simulateMovement = async () => {
    stop() // Bắt buộc tắt watchPosition GPS thật trước khi mô phỏng
    resetTrack()
    setErr('')
    setSimulating(true)
    openSocket()

    const startPt = { lat: 10.7769, lng: 106.7009 } // Kho trung tâm
    const endPt = { lat: 10.7850, lng: 106.6700 }   // Điểm giao khách hàng

    let routePoints = [
      startPt,
      { lat: 10.7780, lng: 106.6930 },
      { lat: 10.7790, lng: 106.6850 },
      { lat: 10.7815, lng: 106.6780 },
      endPt,
    ]

    // Thử lấy tọa độ địa chỉ giao hàng & tuyến đường OSRM cho mượt
    try {
      let dest = endPt
      if (order?.shipping_address) {
        const geoRes = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(order.shipping_address)}`
        )
        const geo = await geoRes.json()
        if (geo?.[0]) {
          dest = { lat: parseFloat(geo[0].lat), lng: parseFloat(geo[0].lon) }
        }
      }
      const osrmRes = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${startPt.lng},${startPt.lat};${dest.lng},${dest.lat}?overview=full&geometries=geojson`
      )
      const osrm = await osrmRes.json()
      const coords = osrm?.routes?.[0]?.geometry?.coordinates
      if (coords && coords.length > 2) {
        // Lấy tối đa ~25 điểm dọc theo tuyến đường để chạy trong ~35 giây
        const step = Math.max(1, Math.floor(coords.length / 25))
        routePoints = coords
          .filter((_, idx) => idx % step === 0 || idx === coords.length - 1)
          .map(([lng, lat]) => ({ lat, lng }))
      }
    } catch {
      // Nếu mất mạng thì dùng routePoints dự phòng ở trên
    }

    let index = 0
    const sendStep = async () => {
      if (index >= routePoints.length) {
        clearInterval(simTimer.current)
        simTimer.current = null
        setSimulating(false)
        alert('Xe đã đến điểm giao hàng!')
        return
      }
      const pt = routePoints[index]
      setPos(pt)
      last.current = pt
      draw(pt.lat, pt.lng)

      if (ws.current?.readyState === 1) {
        ws.current.send(JSON.stringify({ ...pt, ts: Date.now() / 1000 }))
      } else {
        try {
          await api(`/shipper/orders/${id}/location`, { method: 'POST', body: pt })
        } catch { /* bỏ qua lỗi lẻ */ }
      }
      index++
    }

    await sendStep() // Chạy ngay bước đầu tiên không cần đợi 1.5s
    simTimer.current = setInterval(sendStep, 1500)
  }

  const deliver = async () => {
    if (!confirm('Xác nhận đã giao hàng cho khách?')) return
    setBusy(true)
    try {
      stop()
      await api(`/shipper/orders/${id}/deliver`, { method: 'POST' })
      nav('/shipper', { replace: true })
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }

  if (err && !order) return <div><p className="text-red-600">{err}</p><Link to="/shipper" className="btn-outline mt-3">← Về danh sách</Link></div>
  if (!order) return <p className="py-10 text-center text-slate-500">Đang tải…</p>

  const active = sharing || simulating
  const gmaps = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(order.shipping_address)}`

  return (
    <div className="space-y-4">
      <Link to="/shipper" className="text-sm text-brand-600">← Danh sách đơn</Link>
      <div className="card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold">Đơn #{order.id}</h1>
          <b className="text-brand-600">{money(order.total_amount)}</b>
        </div>
        <p className="mt-1 text-sm text-slate-600">{order.items.map((i) => `${i.name}${i.color ? ' (' + i.color + ')' : ''} × ${i.quantity}`).join(', ')}</p>
        <p className="mt-2 text-sm">📍 {order.shipping_address}</p>
        <p className="mt-1 text-sm">👤 {order.customer_name}{order.customer_phone && <> · <a className="text-brand-600 underline" href={`tel:${order.customer_phone}`}>📞 {order.customer_phone}</a></>}</p>
        <p className={`mt-2 text-sm font-medium ${order.paid ? 'text-emerald-600' : 'text-amber-600'}`}>
          {order.paid ? '✔ Đã thanh toán – không thu tiền' : `💵 Thu tiền khi giao: ${money(order.total_amount)}`}
        </p>
        <a href={gmaps} target="_blank" rel="noreferrer" className="btn-outline mt-3">🧭 Chỉ đường (Google Maps)</a>
      </div>

      <div className="card p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className={active ? (wsOk ? 'text-emerald-600' : 'text-amber-600') : 'text-slate-400'}>
            {simulating
              ? '● Đang chạy mô phỏng tuyến đường'
              : sharing
                ? (wsOk ? '● Đang chia sẻ vị trí GPS cho khách' : '● Đang kết nối GPS…')
                : '○ Chưa chia sẻ vị trí'}
          </span>
          {pos && <span className="text-xs text-slate-500">{pos.lat.toFixed(5)}, {pos.lng.toFixed(5)}</span>}
        </div>

        <div ref={el} className="h-72 w-full overflow-hidden rounded-lg border border-slate-200 sm:h-96" />

        <div className="mt-3 flex flex-wrap gap-2">
          {!active
            ? <button className="btn-primary" onClick={start}>▶ Bắt đầu chia sẻ vị trí</button>
            : <button className="btn-outline" onClick={stop}>⏸ Dừng chia sẻ</button>}

          <button
            className="btn-outline bg-amber-50 text-amber-700 border-amber-300 hover:bg-amber-100 font-semibold"
            disabled={simulating}
            onClick={simulateMovement}
          >
            🤖 Chạy xe mô phỏng tự động
          </button>

          <button className="btn-primary !bg-emerald-600 hover:!bg-emerald-700" disabled={busy} onClick={deliver}>
            ✅ Đã giao hàng
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Bấm "Chạy xe mô phỏng tự động" để xe tự động chạy theo tuyến đường thực tế đến địa chỉ khách mà không bị xung đột với GPS trình duyệt.
        </p>
      </div>

      {err && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-600">{err}</p>}
    </div>
  )
}