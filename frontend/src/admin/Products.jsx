import { Fragment, useState } from 'react'
import { api, money, uploadImages } from '../api'
import DiscountDialog from '../components/DiscountDialog.jsx'
import { useFetch, Modal, Pager, Badge, Err, Field, Empty, Toast, useToast } from './ui.jsx'

const emptyP = { name: '', category_id: '', brand: '', description: '', image_url: '', images: [], user_guide: '', is_active: true }
const emptyV = { sku: '', barcode: '', color: '', ram_gb: '', rom_gb: '', import_price: 0, sale_price: 0, stock_quantity: 0, min_threshold: 5 }
const num = (v) => (v === '' || v == null ? null : Number(v))

export default function Products() {
  const [f, setF] = useState({ q: '', category_id: '', status: 'all', page: 1 })
  const { data, error, loading, reload } = useFetch('/admin/products', { ...f, size: 10 })
  const cats = useFetch('/admin/categories')
  const [pm, setPm] = useState(null)      // modal sản phẩm
  const [vm, setVm] = useState(null)      // modal biến thể {productId, v}
  const [cm, setCm] = useState(null)      // modal danh mục
  const [dm, setDm] = useState(null)      // modal giảm giá (sản phẩm)
  const [open, setOpen] = useState({})
  const [err, setErr] = useState(''); const t = useToast()
  const set = (k, v) => setF({ ...f, [k]: v, page: k === 'page' ? v : 1 })

  const run = async (fn, ok) => { setErr(''); try { await fn(); t.show(ok); setPm(null); setVm(null); setCm(null); reload(); cats.reload() } catch (e) { setErr(e.message) } }
  const [urlIn, setUrlIn] = useState(''); const [up, setUp] = useState(false)
  const imgs = pm?.images ?? []
  const setImgs = (a) => setPm({ ...pm, images: a })
  const onFiles = async (e) => {
    const files = [...e.target.files]; e.target.value = ''
    if (!files.length) return
    setUp(true); setErr('')
    try { setImgs([...imgs, ...(await uploadImages(files))]) } catch (x) { setErr(x.message) } finally { setUp(false) }
  }
  const addUrl = () => { const u = urlIn.trim(); if (u) { setImgs([...imgs, u]); setUrlIn('') } }
  const moveImg = (k, d) => { const a = [...imgs]; const j = k + d; if (j < 0 || j >= a.length) return; [a[k], a[j]] = [a[j], a[k]]; setImgs(a) }
  const saveP = () => {
    if ((pm.user_guide ?? '').trim().length < 10) { setErr('Bắt buộc nhập hướng dẫn sử dụng sản phẩm (tối thiểu 10 ký tự)'); return }
    return run(() => api(pm.id ? `/admin/products/${pm.id}` : '/admin/products', { method: pm.id ? 'PUT' : 'POST', body: { ...pm, images: pm.images ?? [], category_id: +pm.category_id } }), 'Đã lưu sản phẩm')
  }
  const saveV = () => { const v = vm.v; const body = { ...v, ram_gb: num(v.ram_gb), rom_gb: num(v.rom_gb), import_price: +v.import_price, sale_price: +v.sale_price, stock_quantity: +v.stock_quantity, min_threshold: +v.min_threshold, barcode: v.barcode || null }
    run(() => api(v.id ? `/admin/variants/${v.id}` : `/admin/products/${vm.productId}/variants`, { method: v.id ? 'PUT' : 'POST', body }), 'Đã lưu biến thể') }
  const hide = (p) => confirm(`Ẩn sản phẩm "${p.name}"?`) && run(() => api(`/admin/products/${p.id}`, { method: 'DELETE' }), 'Đã ẩn sản phẩm')
  const saveC = () => run(() => api(cm.id ? `/admin/categories/${cm.id}` : '/admin/categories', { method: cm.id ? 'PUT' : 'POST', body: cm }), 'Đã lưu danh mục')

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2"><h1 className="mr-auto text-xl font-bold">Sản phẩm & biến thể</h1>
        <button className="btn-outline" onClick={() => { setErr(''); setCm({ name: '', description: '' }) }}>+ Danh mục</button>
        <button className="btn-primary" onClick={() => { setErr(''); setPm({ ...emptyP, category_id: cats.data?.[0]?.id ?? '' }) }}>+ Thêm sản phẩm</button></div>
      <div className="mb-3 grid gap-2 sm:grid-cols-3">
        <input className="input" placeholder="Tìm tên, hãng…" value={f.q} onChange={(e) => set('q', e.target.value)} />
        <select className="input" value={f.category_id} onChange={(e) => set('category_id', e.target.value)}><option value="">Tất cả danh mục</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.product_count})</option>)}</select>
        <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}><option value="all">Mọi trạng thái</option><option value="active">Đang bán</option><option value="hidden">Đã ẩn</option></select></div>
      <Err msg={error} />
      <div className="card overflow-x-auto"><table className="w-full text-sm"><thead className="bg-slate-50 text-left text-xs text-slate-500"><tr><th className="p-2">ID</th><th>Sản phẩm</th><th>Hãng</th><th>Danh mục</th><th>Biến thể</th><th>Trạng thái</th><th></th></tr></thead>
        <tbody>{data?.items.map((p) => <Fragment key={p.id}>
          <tr className="border-t"><td className="p-2">{p.id}</td><td className="font-medium">{p.name}{p.discount_percent > 0 && <span className="ml-2 rounded bg-red-500 px-1.5 py-0.5 text-xs font-semibold text-white">-{p.discount_percent}%</span>}</td><td>{p.brand}</td><td>{p.category}</td>
            <td><button className="text-brand-600 underline" onClick={() => setOpen({ ...open, [p.id]: !open[p.id] })}>{p.variants.length} biến thể {open[p.id] ? '▴' : '▾'}</button></td>
            <td>{p.is_active ? <Badge tone="green">Đang bán</Badge> : <Badge>Đã ẩn</Badge>}</td>
            <td className="space-x-1 whitespace-nowrap p-2"><button className="btn-outline !py-0.5" onClick={() => { setErr(''); setPm({ ...p, images: p.images ?? (p.image_url ? [p.image_url] : []) }) }}>Sửa</button>
              <button className="btn-outline !py-0.5 text-orange-600" onClick={() => setDm(p)}>🏷 Giảm giá</button>
              {p.is_active && <button className="btn-outline !py-0.5 text-red-600" onClick={() => hide(p)}>Ẩn</button>}</td></tr>
          {open[p.id] && <tr className="bg-slate-50"><td colSpan={7} className="p-3">
            <table className="w-full text-xs"><thead className="text-left text-slate-500"><tr><th>SKU</th><th>Màu</th><th>RAM/ROM</th><th className="text-right">Giá nhập</th><th className="text-right">Giá bán</th><th className="text-right">Tồn</th><th></th></tr></thead>
              <tbody>{p.variants.map((v) => <tr key={v.id} className="border-t"><td className="py-1 font-medium">{v.sku}</td><td>{v.color}</td><td>{v.ram_gb ?? '—'}/{v.rom_gb ?? '—'}</td><td className="text-right">{money(v.import_price)}</td><td className="text-right">{money(v.sale_price)}</td>
                <td className={`text-right font-semibold ${v.stock_quantity <= v.min_threshold ? 'text-red-600' : ''}`}>{v.stock_quantity}</td>
                <td className="text-right"><button className="text-brand-600 underline" onClick={() => { setErr(''); setVm({ productId: p.id, v: { ...v } }) }}>Sửa</button></td></tr>)}</tbody></table>
            <button className="btn-outline mt-2 !py-0.5 text-xs" onClick={() => { setErr(''); setVm({ productId: p.id, v: { ...emptyV } }) }}>+ Thêm biến thể</button></td></tr>}
        </Fragment>)}</tbody></table>
        {data && !data.items.length && <Empty text="Không có sản phẩm" />}{loading && !data && <Empty text="Đang tải…" />}</div>
      {data && <Pager page={data.page} size={data.size} total={data.total} onPage={(p) => set('page', p)} />}

      {pm && <Modal title={pm.id ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} onClose={() => setPm(null)} wide><Err msg={err} /><div className="grid gap-3 sm:grid-cols-2">
        <Field label="Tên *"><input className="input" value={pm.name} onChange={(e) => setPm({ ...pm, name: e.target.value })} /></Field>
        <Field label="Hãng"><input className="input" value={pm.brand ?? ''} onChange={(e) => setPm({ ...pm, brand: e.target.value })} /></Field>
        <Field label="Danh mục *"><select className="input" value={pm.category_id} onChange={(e) => setPm({ ...pm, category_id: e.target.value })}>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <div className="sm:col-span-2"><Field label={`Hình ảnh sản phẩm (${imgs.length}) – ảnh đầu tiên là ảnh đại diện`}>
          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-outline cursor-pointer">{up ? 'Đang tải…' : '📷 Chọn nhiều ảnh'}<input type="file" accept="image/*" multiple hidden disabled={up} onChange={onFiles} /></label>
            <input className="input min-w-0 flex-1" placeholder="…hoặc dán URL ảnh rồi bấm Thêm" value={urlIn} onChange={(e) => setUrlIn(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addUrl())} />
            <button type="button" className="btn-outline" onClick={addUrl}>Thêm</button></div>
          {imgs.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{imgs.map((u, k) => (
            <div key={u + k} className={`w-24 rounded-lg border p-1 text-center ${k === 0 ? 'border-red-500' : 'border-slate-200'}`}>
              <img src={u} alt="" className="h-20 w-full object-contain" />
              <div className="mt-1 flex justify-between text-xs">
                <button type="button" disabled={k === 0} onClick={() => moveImg(k, -1)} title="Dời trái">◀</button>
                <button type="button" className="text-red-600" onClick={() => setImgs(imgs.filter((_, j) => j !== k))} title="Xóa">🗑</button>
                <button type="button" disabled={k === imgs.length - 1} onClick={() => moveImg(k, 1)} title="Dời phải">▶</button></div>
              {k === 0 && <span className="text-[10px] text-red-600">Đại diện</span>}</div>))}</div>}
        </Field></div>
        <div className="sm:col-span-2"><Field label="Mô tả"><textarea className="input" rows={2} value={pm.description ?? ''} onChange={(e) => setPm({ ...pm, description: e.target.value })} /></Field></div>
        <div className="sm:col-span-2"><Field label="Hướng dẫn sử dụng * (bắt buộc)"><textarea className="input" rows={6} placeholder="Ví dụ: 1. Khởi động máy… 2. Cài đặt vân tay… 3. Sạc pin…" value={pm.user_guide ?? ''} onChange={(e) => setPm({ ...pm, user_guide: e.target.value })} /></Field></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pm.is_active} onChange={(e) => setPm({ ...pm, is_active: e.target.checked })} /> Đang bán</label></div>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setPm(null)}>Hủy</button><button className="btn-primary" onClick={saveP}>Lưu</button></div></Modal>}

      {vm && <Modal title={vm.v.id ? 'Sửa biến thể' : 'Thêm biến thể'} onClose={() => setVm(null)} wide><Err msg={err} /><div className="grid gap-3 sm:grid-cols-3">
        {[['sku', 'SKU *'], ['barcode', 'Barcode'], ['color', 'Màu'], ['ram_gb', 'RAM (GB)', 'number'], ['rom_gb', 'ROM (GB)', 'number'], ['import_price', 'Giá nhập *', 'number'], ['sale_price', 'Giá bán *', 'number'], ['stock_quantity', 'Tồn kho', 'number'], ['min_threshold', 'Ngưỡng cảnh báo', 'number']]
          .map(([k, l, ty]) => <Field key={k} label={l}><input className="input" type={ty || 'text'} min={ty ? 0 : undefined} value={vm.v[k] ?? ''} onChange={(e) => setVm({ ...vm, v: { ...vm.v, [k]: e.target.value } })} /></Field>)}</div>
        <p className="mt-2 text-xs text-slate-500">Giá bán không được thấp hơn giá nhập. SKU / barcode không được trùng.</p>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setVm(null)}>Hủy</button><button className="btn-primary" onClick={saveV}>Lưu</button></div></Modal>}

      {cm && <Modal title="Danh mục" onClose={() => setCm(null)}><Err msg={err} />
        <ul className="mb-3 max-h-40 space-y-1 overflow-auto text-sm">{cats.data?.map((c) => <li key={c.id} className="flex justify-between border-b py-1"><span>{c.name} <span className="text-slate-400">({c.product_count})</span></span><button className="text-brand-600 underline" onClick={() => setCm({ ...c })}>Sửa</button></li>)}</ul>
        <Field label={cm.id ? 'Sửa danh mục' : 'Thêm danh mục'}><input className="input" value={cm.name} onChange={(e) => setCm({ ...cm, name: e.target.value })} /></Field>
        <div className="mt-2"><Field label="Mô tả"><input className="input" value={cm.description ?? ''} onChange={(e) => setCm({ ...cm, description: e.target.value })} /></Field></div>
        <div className="mt-4 flex justify-end gap-2"><button className="btn-outline" onClick={() => setCm({ name: '', description: '' })}>Mới</button><button className="btn-primary" onClick={saveC}>Lưu</button></div></Modal>}
      {dm && <DiscountDialog product={dm} onClose={() => setDm(null)} onDone={() => { t.show('Đã cập nhật giảm giá'); reload() }}
        variants={dm.variants.map((v) => ({ id: v.id, price: v.sale_price, label: `${v.color ?? v.sku}${v.ram_gb ? ` · ${v.ram_gb}/${v.rom_gb}GB` : ''}` }))} />}
      <Toast {...t} />
    </div>
  )
}
