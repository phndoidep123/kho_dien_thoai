import { useEffect, useRef, useState } from 'react'

// Gallery kiểu trang chi tiết sản phẩm: ảnh lớn + nút ‹ › + dải ảnh nhỏ (viền đỏ ở ảnh đang chọn).
export default function ImageGallery({ images = [], alt = '', fallback = '📱', className = 'h-72' }) {
  const [i, setI] = useState(0)
  const strip = useRef(null)
  const n = images.length
  useEffect(() => { setI(0) }, [images.join('|')])
  useEffect(() => { strip.current?.children[i]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }) }, [i])
  const go = (d) => setI((x) => (x + d + n) % n)

  if (!n) return <div className={`${className} flex w-full items-center justify-center rounded-lg bg-gradient-to-br from-brand-100 to-slate-100 text-5xl`}>{fallback}</div>
  const arrow = 'absolute top-1/2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-slate-400/60 text-lg text-white hover:bg-slate-500/80'
  return (
    <div onKeyDown={(e) => { if (n > 1 && e.key === 'ArrowLeft') go(-1); if (n > 1 && e.key === 'ArrowRight') go(1) }} tabIndex={0} className="outline-none">
      <div className={`relative flex items-center justify-center rounded-2xl border border-slate-200 bg-white ${className}`}>
        <img src={images[i]} alt={alt} className="h-full max-w-full rounded-2xl object-contain p-2" />
        {n > 1 && <>
          <button type="button" aria-label="Ảnh trước" className={`${arrow} left-2`} onClick={() => go(-1)}>‹</button>
          <button type="button" aria-label="Ảnh sau" className={`${arrow} right-2`} onClick={() => go(1)}>›</button>
          <span className="absolute bottom-2 right-3 rounded-full bg-black/50 px-2 py-0.5 text-xs text-white">{i + 1}/{n}</span>
        </>}
      </div>
      {n > 1 && (
        <div ref={strip} className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {images.map((src, k) => (
            <button type="button" key={src + k} onClick={() => setI(k)}
              className={`h-16 w-16 shrink-0 rounded-xl border bg-white p-1 ${k === i ? 'border-red-500 ring-1 ring-red-500' : 'border-slate-200'}`}>
              <img src={src} alt="" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
