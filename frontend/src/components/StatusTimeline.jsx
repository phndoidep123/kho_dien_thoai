const LABEL = { PENDING: 'Chờ thanh toán', PAID: 'Đã thanh toán', PREPARING: 'Đã xuất kho', SHIPPING: 'Đang giao', DELIVERED: 'Đã giao', CANCELLED: 'Đã huỷ' }
const COLOR = { PENDING: 'bg-amber-100 text-amber-700', PAID: 'bg-sky-100 text-sky-700', PREPARING: 'bg-sky-100 text-sky-700', SHIPPING: 'bg-indigo-100 text-indigo-700', DELIVERED: 'bg-emerald-100 text-emerald-700', CANCELLED: 'bg-red-100 text-red-700' }

export const StatusBadge = ({ status }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${COLOR[status] ?? 'bg-slate-100'}`}>{LABEL[status] ?? status}</span>

// Wireframe tuần 2: ● Đã đặt → ● Đã xuất kho → ● Đang giao → ○ Đã giao
const STEPS = [['PAID', 'Đã đặt'], ['PREPARING', 'Đã xuất kho'], ['SHIPPING', 'Đang giao'], ['DELIVERED', 'Đã giao']]
export default function StatusTimeline({ status }) {
  if (status === 'PENDING' || status === 'CANCELLED') return <StatusBadge status={status} />
  const cur = STEPS.findIndex(([k]) => k === status)
  return (
    <ol className="flex items-center gap-1 text-xs sm:text-sm">
      {STEPS.map(([k, l], i) => (
        <li key={k} className="flex items-center gap-1">
          <span className={i <= cur ? 'text-brand-600' : 'text-slate-300'}>{i <= cur ? '●' : '○'}</span>
          <span className={i <= cur ? 'font-medium' : 'text-slate-400'}>{l}</span>
          {i < STEPS.length - 1 && <span className="mx-1 text-slate-300">→</span>}
        </li>
      ))}
    </ol>
  )
}
