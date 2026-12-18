import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/Auth.jsx';
import { storage } from '../api';

export default function Attendance() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [statusType, setStatusType] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    async function startCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.error("Không thể bật camera:", err);
        setMessage("Không thể truy cập camera thiết bị.");
        setStatusType('error');
      }
    }
    startCamera();
    return () => streamRef.current?.getTracks().forEach((t) => t.stop());   // tắt camera khi rời trang
  }, []);

  const getPosition = () => new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Thiết bị không hỗ trợ định vị GPS.'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Không lấy được vị trí GPS. Hãy cho phép truy cập vị trí rồi thử lại.')),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  });

  if (!user) {
    return (
      <div className="mx-auto mt-6 max-w-xl rounded-lg bg-white p-4 text-center shadow-md sm:mt-16 sm:p-8">
        <h2 className="text-2xl font-bold mb-4 text-red-600">Yêu cầu đăng nhập</h2>
        <p className="text-gray-700 mb-6">Bạn cần đăng nhập tài khoản Quản trị viên (Admin) hoặc Nhân viên để sử dụng tính năng điểm danh.</p>
        <a
          href="/dang-nhap"
          className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 px-6 rounded-lg transition duration-200"
        >
          Đến trang Đăng nhập
        </a>
      </div>
    );
  }

  const handleCheckIn = async () => {
    setLoading(true);
    setMessage('');

    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      setMessage("Camera chưa sẵn sàng.");
      setStatusType('error');
      setLoading(false);
      return;
    }

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    let pos;
    try { pos = await getPosition(); } catch (e) {
      setMessage(e.message); setStatusType('error'); setLoading(false); return;
    }

    canvas.toBlob(async (blob) => {
      const formData = new FormData();
      formData.append('lat', pos.lat);
      formData.append('lng', pos.lng);
      formData.append('image', blob, 'face_checkin.jpg');

      try {
        // Lấy token chuẩn từ storage của ứng dụng
        const sessionData = storage.get();
        const token = sessionData?.access_token || sessionData?.token || '';

        const response = await fetch('/api/attendance/check-in', {
          method: 'POST',
          headers: {
            ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: formData
        });

        const data = await response.json();

        if (!response.ok) {
          let errorMsg = "Điểm danh thất bại.";
          if (Array.isArray(data.detail)) {
            errorMsg = data.detail.map(err => err.msg).join('; ');
          } else if (typeof data.detail === 'string') {
            errorMsg = data.detail;
          }
          throw new Error(errorMsg);
        }

        setMessage(data.message || "Điểm danh thành công!");
        setStatusType('success');
      } catch (error) {
        console.error("Lỗi API chi tiết:", error);
        setMessage(`Lỗi: ${error.message}`);
        setStatusType('error');
      } finally {
        setLoading(false);
      }
    }, 'image/jpeg');
  };

  const handleCheckOut = async () => {
    setLoading(true);
    try {
      const sessionData = storage.get();
      const token = sessionData?.access_token || '';
      const response = await fetch('/api/attendance/check-out', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Chấm công ra thất bại.');
      setMessage(data.message || 'Chấm công ra thành công!');
      setStatusType('success');
    } catch (error) {
      setMessage(`Lỗi: ${error.message}`);
      setStatusType('error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto mt-4 max-w-xl rounded-lg bg-white p-4 shadow-md sm:mt-10 sm:p-6">
      <h2 className="text-2xl font-bold mb-4 text-center text-gray-800">Điểm danh nhân viên (Khuôn mặt + GPS)</h2>
      
      <div className="relative mb-4 flex flex-col items-center">
        <video ref={videoRef} autoPlay playsInline className="h-56 w-full rounded-lg border bg-black object-cover sm:h-64"></video>
        <canvas ref={canvasRef} className="hidden"></canvas>
      </div>

      {message && (
        <div className={`p-3 mb-4 rounded text-center text-sm font-medium ${statusType === 'success' ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {message}
        </div>
      )}

      <button
        onClick={handleCheckIn}
        disabled={loading}
        className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-lg transition duration-200 disabled:opacity-50"
      >
        {loading ? "Đang xử lý & Xác thực GPS..." : "Xác nhận điểm danh (vào ca)"}
      </button>
      <button
        onClick={handleCheckOut}
        disabled={loading}
        className="w-full mt-3 bg-white border border-blue-600 text-blue-600 hover:bg-blue-50 font-bold py-3 rounded-lg transition duration-200 disabled:opacity-50"
      >
        Chấm công ra (hết ca)
      </button>
    </div>
  );
}