import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, money } from '../api'

const QUICK = ['Máy chơi game mượt dưới 15 triệu', 'Điện thoại chụp ảnh đẹp', 'Pin trâu dùng cả ngày', 'Chính sách bảo hành']

export default function ChatWidget() {
  const [open, setOpen] = useState(false)
  const [sid, setSid] = useState(null)
  const [msgs, setMsgs] = useState([{ role: 'bot', text: 'Xin chào! Mình là trợ lý AI, bạn cần tư vấn điện thoại như thế nào?' }])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, open])

  const send = async (t) => {
    const message = (t ?? text).trim()
    if (!message || busy) return
    setText(''); setBusy(true)
    setMsgs((m) => [...m, { role: 'user', text: message }])
    try {
      const r = await api('/chatbot/ask', { method: 'POST', body: { message, session_id: sid } })
      setSid(r.session_id)
      setMsgs((m) => [...m, { role: 'bot', text: r.reply, products: r.suggestions }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'bot', text: 'Xin lỗi, mình đang gặp sự cố kết nối. Bạn thử lại sau nhé.' }])
    }
    setBusy(false)
  }

  return (
    <>
      <button onClick={() => setOpen(!open)} aria-label="Chatbot tư vấn"
        className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] right-3 z-40 rounded-full bg-brand-500 px-4 py-3 text-white shadow-lg hover:bg-brand-600 md:bottom-6 md:right-4">
        {open ? '✕' : '💬 Chatbot'}
      </button>
      {open && (
        <div className="fixed bottom-[calc(8rem+env(safe-area-inset-bottom))] right-3 z-40 flex h-[min(28rem,calc(100dvh-11rem))] w-[calc(100vw-1.5rem)] max-w-sm flex-col rounded-2xl border border-slate-300 bg-white shadow-2xl md:bottom-20 md:right-4">
          <div className="rounded-t-2xl bg-brand-500 px-4 py-2 font-semibold text-white">🤖 Tư vấn điện thoại (AI)</div>
          <div className="flex-1 space-y-2 overflow-y-auto p-3 text-sm">
            {msgs.map((m, i) => (
              <div key={i} className={m.role === 'user' ? 'text-right' : ''}>
                <span className={`inline-block max-w-[85%] rounded-xl px-3 py-2 text-left ${m.role === 'user' ? 'bg-brand-500 text-white' : 'bg-slate-100'}`}>{m.text}</span>
                {m.products?.map((p) => (
                  <Link key={p.id} to={`/san-pham/${p.id}`} onClick={() => setOpen(false)} className="mt-1 block rounded-lg border border-slate-200 p-2 text-left hover:border-brand-500">
                    <b>{p.name}</b><br /><span className="text-brand-600">{money(p.price_min)}</span>
                  </Link>
                ))}
              </div>
            ))}
            {busy && <p className="text-slate-400">Đang trả lời…</p>}
            <div ref={end} />
          </div>
          <div className="flex flex-wrap gap-1 px-3 pb-1">
            {QUICK.map((q) => <button key={q} onClick={() => send(q)} className="rounded-full border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-100">{q}</button>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send() }} className="flex gap-2 border-t p-2">
            <input className="input" placeholder="Nhập câu hỏi…" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} />
            <button className="btn-primary" disabled={busy}>Gửi</button>
          </form>
        </div>
      )}
    </>
  )
}
