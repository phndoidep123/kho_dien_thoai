import React, { useEffect, useState } from 'react';
import { api } from '../api';

export default function FireAlertWidget() {
  const [alerts, setAlerts] = useState([]);

  const fetchCriticalAlerts = async () => {
    try {
      // Đã bỏ /api ở đây để khớp hoàn toàn với hàm api() tự động thêm tiền tố
      const res = await api('/alerts?severity=CRITICAL&status=NEW');
      setAlerts(res);
    } catch (err) {
      console.error("Không tải được danh sách cảnh báo", err);
    }
  };

  useEffect(() => {
    fetchCriticalAlerts();
    const interval = setInterval(fetchCriticalAlerts, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleAcknowledge = async (alertId) => {
    try {
      await api(`/alerts/${alertId}/ack`, { method: 'PATCH' });
      setAlerts(alerts.filter(a => a.id !== alertId));
    } catch (err) {
      console.error("Lỗi khi tắt cảnh báo", err);
    }
  };

  if (alerts.length === 0) return null;

  return (
    <div className="mb-6 p-5 bg-red-50 border-2 border-red-500 rounded-2xl shadow-xl animate-pulse">
      <div className="flex items-center gap-3">
        <span className="text-3xl animate-bounce">🔥</span>
        <div>
          <h2 className="text-lg font-bold text-red-700">CẢNH BÁO KHẨN CẤP: PHÁT HIỆN SỰ CỐ CHÁY NỔ!</h2>
          <p className="text-sm text-red-600">Hệ thống AI YOLOv8 đã phát hiện dấu hiệu khói/lửa tại khu vực nhà kho.</p>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {alerts.map((alert) => (
          <div key={alert.id} className="bg-white p-4 rounded-xl border border-red-200 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex justify-between items-center text-xs text-slate-500 mb-1">
                <span>Mã sự cố: #{alert.id}</span>
                <span className="text-red-600 font-bold">Độ tin cậy: {(alert.confidence * 100).toFixed(1)}%</span>
              </div>
              <p className="font-semibold text-slate-800">{alert.message}</p>
              <p className="text-xs text-slate-400 mt-1">Thời gian: {new Date(alert.created_at).toLocaleString()}</p>
              
              {alert.snapshot_url && (
                <div className="mt-3 overflow-hidden rounded-lg border border-slate-200">
                  <img src={alert.snapshot_url} alt="Fire Snapshot" className="w-full h-36 object-cover" />
                </div>
              )}
            </div>

            <button
              onClick={() => handleAcknowledge(alert.id)}
              className="mt-4 w-full py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-lg shadow transition-colors"
            >
              🚨 Tắt còi & Xác nhận đã xử lý (ACK)
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}