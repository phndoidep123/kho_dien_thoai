import { useState } from 'react'
import { api, money } from '../api'
import { useAuth } from '../context/Auth.jsx'
import { useFetch, Modal, Pager, Badge, Err, Field, Empty, Toast, useToast } from './ui.jsx'

const ROLES = { customer: 'Khách hàng', staff: 'Nhân viên', shipper: 'Shipper', admin: 'Admin' }
const blank = { full_name: '', email: '', password: '', role: 'staff', phone: '', salary_per_shift: '', vehicle_plate: '' }

export default function Users() {
  const { user: me } = useAuth()
  const [f, setF] = useState({ q: '', role: '', active: '', page: 1 })
  const { data, error, reload } = useFetch('/admin/users', { ...f, size: 10 })
  const [m, setM] = useState(null); const [err, setErr] = useState(''); const t = useToast()
  const set = (k, v) => setF({ ...f, [k]: v, page: k === 'page' ? v : 1 })
  const act = async (fn, ok) => { setErr(''); try { await fn(); t.show(ok); setM(null); reload() } catch (e) { setErr(e.message); t.show(e.message, 'error') } }
  const create = () => act(() => api('/admin/users', { method: 'POST', body: { ...m, salary_per_shift: m.salary_per_shift === '' ? null : +m.salary_per_shift } }), 'Đã tạo tài khoản')
  const save = () => act(() => api(`/admin/users/${m.id}`, { method: 'PATCH', body: { full_name: m.full_name, phone: m.phone, role: m.role, salary_per_shift: m.salary_per_shift === '' || m.salary_per_shift == null ? null : +m.salary_per_shift, vehicle_plate: m.vehicle_plate } }), 'Đã cập nhật')
  const toggle = (u) => confirm(`${u.is_active ? 'Khóa' : 'Mở khóa'} tài khoản ${u.email}?`) && act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { is_active: !u.is_active } }), u.is_active ? 'Đã khóa' : 'Đã mở khóa')
  return (
    <div>
      <div className="mb-3 flex items-center"><h1 className="mr-auto text-xl font-bold">Tài khoản & phân quyền</h1><button className="btn-primary" onClick={() => { setErr(''); setM({ ...blank }) }}>+ Tạo tài khoản</button></div>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <input className="input" placeholder="Tìm tên, email…" value={f.q} onChange={(e) => set('q', e.target.value)} />
        <select className="input" value={f.role} onChange={(e) => set('role', e.target.value)}><option value="">Mọi vai trò</option>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="input" value={f.active} onChange={(e) => set('active', e.target.value)}><option value="">Mọi trạng thái</option><option value="true">Đang hoạt động</option><option value="false">Đã khóa</option></select></div>
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">ID</th><th>Họ tên</th><th>Email</th><th>Vai trò</th><th>Lương/ca</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>{data?.items.map((u) => <tr key={u.id} className="border-t"><td className="p-2">{u.id}</td><td className="font-medium">{u.full_name}</td><td>{u.email}</td><td><Badge tone="blue">{ROLES[u.role]}</Badge></td>
          <td>{u.salary_per_shift != null ? money(u.salary_per_shift) : '—'}</td><td>{u.is_active ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="red">Đã khóa</Badge>}</td>
          <td className="space-x-1 whitespace-nowrap p-2"><button className="btn-outline !py-0.5" onClick={() => { setErr(''); setM({ ...u }) }}>Sửa</button>
            <button className="btn-outline !py-0.5" disabled={u.id === me.id} title={u.id === me.id ? 'Không thể khóa chính mình' : ''} onClick={() => toggle(u)}>{u.is_active ? '🔒 Khóa' : '🔓 Mở'}</button></td></tr>)}</tbody></table>
        {data && !data.items.length && <Empty />}</div>
      {data && <Pager page={data.page} size={data.size} total={data.total} onPage={(p) => set('page', p)} />}
      {m && <Modal title={m.id ? 'Sửa tài khoản' : 'Tạo tài khoản'} onClose={() => setM(null)}><Err msg={err} /><div className="space-y-3">
        <Field label="Họ tên *"><input className="input" value={m.full_name} onChange={(e) => setM({ ...m, full_name: e.target.value })} /></Field>
        <Field label="Email *"><input className="input" disabled={!!m.id} value={m.email} onChange={(e) => setM({ ...m, email: e.target.value })} /></Field>
        {!m.id && <Field label="Mật khẩu * (≥ 6 ký tự)"><input type="password" className="input" value={m.password} onChange={(e) => setM({ ...m, password: e.target.value })} /></Field>}
        <Field label="Vai trò"><select className="input" disabled={m.id === me.id} value={m.role} onChange={(e) => setM({ ...m, role: e.target.value })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Điện thoại"><input className="input" value={m.phone ?? ''} onChange={(e) => setM({ ...m, phone: e.target.value })} /></Field>
        {m.role === 'staff' && <Field label="Lương mỗi ca (VND)"><input type="number" min="0" className="input" value={m.salary_per_shift ?? ''} onChange={(e) => setM({ ...m, salary_per_shift: e.target.value })} /></Field>}
        {m.role === 'shipper' && <Field label="Biển số xe"><input className="input" value={m.vehicle_plate ?? ''} onChange={(e) => setM({ ...m, vehicle_plate: e.target.value })} /></Field>}</div>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setM(null)}>Hủy</button><button className="btn-primary" onClick={m.id ? save : create}>Lưu</button></div></Modal>}
      <Toast {...t} />
    </div>
  )
}
