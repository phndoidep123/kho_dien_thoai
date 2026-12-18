import React, { useState, useEffect } from 'react'

// Danh sách các hình ảnh trưng bày / banner cửa hàng
const SLIDES = [
  {
    id: 1,
    image: '/ke-trung-bay-dien-thoai-1.png', 
  },
  {
    id: 2,
    image: '/ke-trung-bay-dien-thoai-6.png',
  },
  {
    id: 3,
    image: '/ke-trung-bay-dien-thoai-7.png',
  }
]

export default function StoreBanner() {
  const [currentIndex, setCurrentIndex] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % SLIDES.length)
    }, 5000)
    return () => clearInterval(timer)
  }, [])

  const prevSlide = () => setCurrentIndex((prev) => (prev === 0 ? SLIDES.length - 1 : prev - 1))
  const nextSlide = () => setCurrentIndex((prev) => (prev + 1) % SLIDES.length)
  const current = SLIDES[currentIndex]

  return (
    <div className="relative mb-5 overflow-hidden rounded-2xl shadow-lg border border-slate-200 bg-slate-900 group">
      <div className="relative h-64 sm:h-80 md:h-[380px] w-full overflow-hidden">
        <img
          src={current.image}
          alt="Store Banner"
          className="h-full w-full object-cover transition-all duration-700 ease-in-out group-hover:scale-105"
        />
      </div>

      {/* Nút bấm chuyển trái / phải */}
      <button
        onClick={prevSlide}
        className="absolute left-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white backdrop-blur-sm transition-all hover:bg-amber-500 hover:text-slate-950 focus:outline-none shadow-lg"
        aria-label="Previous Slide"
      >
        ❮
      </button>
      <button
        onClick={nextSlide}
        className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2.5 text-white backdrop-blur-sm transition-all hover:bg-amber-500 hover:text-slate-950 focus:outline-none shadow-lg"
        aria-label="Next Slide"
      >
        ❯
      </button>

      {/* Dấu chấm chuyển slide (Dots) */}
      <div className="absolute bottom-4 right-6 flex items-center gap-2 z-10">
        {SLIDES.map((_, idx) => (
          <button
            key={idx}
            onClick={() => setCurrentIndex(idx)}
            className={`h-2 rounded-full transition-all ${
              currentIndex === idx ? 'w-8 bg-amber-500' : 'w-2 bg-white/50 hover:bg-white'
            }`}
            aria-label={`Go to slide ${idx + 1}`}
          />
        ))}
      </div>
    </div>
  )
}