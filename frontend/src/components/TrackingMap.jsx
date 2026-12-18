import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { api, wsUrl } from '../api'

const icon = L.divIcon({ html: '<div style="font-size:26px;line-height:26px">🛵</div>', className: '', iconSize: [26, 26], iconAnchor: [13, 13] })
const HCM = [10.7769, 106.7009]

// Bản đồ Leaflet/OpenStreetMap + WebSocket /ws/tracking/{order_id} (sơ đồ T3.10)
export default function TrackingMap({ orderId, onStatus }) {
  const el = useRef(null)
  const map = useRef(null)
  const marker = useRef(null)
  const line = useRef(null)
  const path = useRef([])
  const [live, setLive] = useState(false)
  const [info, setInfo] = useState(null)

  const move = (lat, lng) => {
    const prev = path.current[path.current.length - 1]
    // Nếu khoảng cách nhảy đột ngột (> ~0.02 độ ~ 2.2km) do đổi chế độ GPS/Mô phỏng thì reset đường nối cũ
    if (prev && (Math.abs(prev[0] - lat) > 0.02 || Math.abs(prev[1] - lng) > 0.02)) {
      path.current = []
    }
    path.current.push([lat, lng])
    if (!map.current) return
    if (!marker.current) marker.current = L.marker([lat, lng], { icon }).addTo(map.current)
    else marker.current.setLatLng([lat, lng])
    line.current?.setLatLngs(path.current)
    map.current.panTo([lat, lng])
  }

  useEffect(() => {
    map.current = L.map(el.current).setView(HCM, 13)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap', maxZoom: 19 }).addTo(map.current)
    line.current = L.polyline([], { color: '#c97a18', weight: 4 }).addTo(map.current)
    let closed = false, ws, timer, ping, tries = 0

    api(`/orders/${orderId}/tracking`).then((t) => {
      setInfo(t)
      t.history.forEach((p) => move(p.lat, p.lng))
      if (t.history.length) map.current.setView([t.last.lat, t.last.lng], 15)
    }).catch(() => {})

    const connect = () => {
      ws = new WebSocket(wsUrl(`/ws/tracking/${orderId}`))
      ws.onopen = () => { tries = 0; setLive(true); ping = setInterval(() => ws.readyState === 1 && ws.send('ping'), 25000) }
      ws.onmessage = (e) => {
        if (e.data === 'pong') return
        const m = JSON.parse(e.data)
        if (m.type === 'POSITION') move(m.lat, m.lng)
        if (m.type === 'STATUS') onStatus?.(m.status)
      }
      ws.onclose = (e) => {
        setLive(false); clearInterval(ping)
        if (!closed && e.code < 4000) timer = setTimeout(connect, Math.min(1000 * 2 ** tries++, 15000))  // tự nối lại, backoff
      }
    }
    connect()
    return () => { closed = true; clearTimeout(timer); clearInterval(ping); ws?.close(); map.current?.remove(); map.current = marker.current = null; path.current = [] }
  }, [orderId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span>{info?.shipper_name ? <>Shipper: <b>{info.shipper_name}</b> · {info.shipper_phone} · {info.shipper_plate}</> : 'Chưa có shipper nhận đơn'}</span>
        <span className={live ? 'text-emerald-600' : 'text-slate-400'}>{live ? '● Đang cập nhật trực tiếp' : '○ Đang kết nối…'}</span>
      </div>
      <div ref={el} className="h-72 w-full overflow-hidden rounded-lg border border-slate-200 sm:h-96" />
    </div>
  )
}
