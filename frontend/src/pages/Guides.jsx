import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'

// Bộ render Markdown tối giản (tiêu đề # / ##, gạch đầu dòng -) -> không cần dangerouslySetInnerHTML.
function Guide({ text }) {
  return (
    <div className="space-y-1">
      {text.split('\n').map((l, i) => {
        if (l.startsWith('## ')) return <h3 key={i} className="mt-4 text-lg font-semibold">{l.slice(3)}</h3>
        if (l.startsWith('# ')) return <h2 key={i} className="text-xl font-bold">{l.slice(2)}</h2>
        if (l.startsWith('- ')) return <li key={i} className="ml-5 list-disc">{l.slice(2)}</li>
        return l.trim() ? <p key={i}>{l}</p> : null
      })}
    </div>
  )
}

export default function Guides() {
  const { id } = useParams()
  const [list, setList] = useState([])
  const [g, setG] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api('/guides').then(setList).catch((e) => setErr(e.message)) }, [])
  useEffect(() => {
    setG(null)
    if (id) api(`/guides/${id}`).then(setG).catch((e) => setErr(e.message))
  }, [id])

  return (
    <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
      <aside className="card h-fit p-3">
        <h2 className="mb-2 font-semibold">📖 Hướng dẫn sử dụng</h2>
        <ul className="space-y-1 text-sm">
          {list.map((x) => (
            <li key={x.product_id}>
              <Link to={`/huong-dan/${x.product_id}`} className={`block rounded px-2 py-1 hover:bg-slate-100 ${String(x.product_id) === id ? 'bg-brand-50 font-medium' : ''}`}>{x.name}</Link>
            </li>
          ))}
        </ul>
      </aside>
      <section className="card p-5">
        {err && <p className="text-red-600">{err}</p>}
        {!id && <p className="text-slate-500">Chọn một thiết bị ở danh sách để xem hướng dẫn sử dụng chi tiết.</p>}
        {id && !g && !err && <p className="text-slate-500">Đang tải…</p>}
        {g && <><p className="mb-3 text-sm"><Link className="text-brand-600 underline" to={`/san-pham/${g.product_id}`}>Xem sản phẩm →</Link></p><Guide text={g.user_guide} /></>}
      </section>
    </div>
  )
}
