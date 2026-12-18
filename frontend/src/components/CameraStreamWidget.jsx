import React from 'react';

export default function CameraStreamWidget() {
  // Thay thế URL này bằng endpoint stream video từ Python backend của bạn (ví dụ FastAPI Video Streaming)
  const streamUrl = 'http://localhost:8000/api/ai/camera-stream'; 

  return (
    <div className="card p-4 mt-5">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-semibold flex items-center gap-2">
          <span className="h-3 w-3 rounded-full bg-red-500 animate-ping"></span>
          Camera Giám Sát Cháy Nổ (AI YOLOv8 Realtime)
        </h2>
        <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded">Khu vực: Nhà kho chính</span>
      </div>
      
      <div className="relative aspect-video bg-black rounded-xl overflow-hidden border border-slate-200 shadow-inner flex items-center justify-center">
        {/* Nếu backend trả về MJPEG stream qua thẻ img */}
        <img 
          src={streamUrl} 
          alt="AI Camera Stream" 
          className="w-full h-full object-cover"
          onError={(e) => {
            e.currentTarget.style.display = 'none';
            document.getElementById('stream-fallback').style.display = 'flex';
          }}
        />
        
        {/* Fallback khi chưa bật luồng stream từ camera */}
        <div id="stream-fallback" className="absolute inset-0 hidden flex-col items-center justify-center bg-slate-900 text-slate-400 p-4 text-center">
          <span className="text-4xl mb-2">📷</span>
          <p className="text-sm font-medium">Chưa kết nối luồng Video Stream từ Camera AI.</p>
          <p className="text-xs text-slate-500 mt-1">Hãy khởi động tiến trình YOLOv8 stream ở backend để hiển thị hình ảnh trực tiếp tại đây.</p>
        </div>
      </div>
    </div>
  );
}