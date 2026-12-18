import { useEffect, useState } from 'react'
import { api } from '../api'
import RichText from '../components/RichText.jsx'

export default function About() {
  const [s, setS] = useState(null)
  const [err, setErr] = useState('')
  useEffect(() => { api('/site').then(setS).catch((e) => setErr(e.message)) }, [])
  if (err) return <p className="py-10 text-center text-red-600">{err}</p>
  if (!s) return <p className="py-10 text-center text-slate-500">Đang tải…</p>
  return (
    <article className="card mx-auto max-w-3xl p-6">
      <h1 className="mb-4 text-2xl font-bold">{s.about_title}</h1>
      <RichText text={s.about_content} />
    </article>
  )
}
