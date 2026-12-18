// Hiển thị nội dung văn bản đơn giản do Admin soạn: "## Tiêu đề", "- gạch đầu dòng", đoạn văn cách nhau dòng trống.
// Không dùng dangerouslySetInnerHTML nên an toàn trước chèn mã.
export default function RichText({ text = '' }) {
  const blocks = []
  let list = null
  const flush = () => { if (list) { blocks.push({ t: 'ul', items: list }); list = null } }
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    if (/^##\s+/.test(line)) { flush(); blocks.push({ t: 'h', v: line.replace(/^##\s+/, '') }) }
    else if (/^[-*]\s+/.test(line)) { (list ??= []).push(line.replace(/^[-*]\s+/, '')) }
    else if (!line.trim()) flush()
    else { flush(); blocks.push({ t: 'p', v: line }) }
  }
  flush()
  return (
    <div className="space-y-3 text-slate-700 leading-relaxed">
      {blocks.map((b, i) => b.t === 'h' ? <h2 key={i} className="pt-2 text-lg font-bold text-slate-900">{b.v}</h2>
        : b.t === 'ul' ? <ul key={i} className="list-disc space-y-1 pl-6">{b.items.map((x, k) => <li key={k}>{x}</li>)}</ul>
        : <p key={i}>{b.v}</p>)}
    </div>
  )
}
