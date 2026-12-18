import React, { useState, useEffect } from 'react';
import { api } from '../api';
import { useAuth } from '../context/Auth';

export default function ProductFeedback({ productId }) {
  const { user } = useAuth();
  const [data, setData] = useState({ average_rating: 0, total_reviews: 0, feedbacks: [] });
  const [rating, setRating] = useState(5);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchFeedbacks = async () => {
    try {
      const res = await api(`/feedbacks/product/${productId}`);
      setData(res);
    } catch (err) {
      console.error("Không tải được đánh giá sản phẩm", err);
    }
  };

  useEffect(() => {
    if (productId) {
      fetchFeedbacks();
    }
  }, [productId]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!content.trim()) return;
    setLoading(true);
    setError('');
    setSuccess('');

    try {
      await api('/feedbacks', {
        method: 'POST',
        body: {
          product_id: productId,
          target_type: 'product',
          rating: parseInt(rating),
          content: content.trim()
        }
      });
      setSuccess('Gửi đánh giá thành công!');
      setContent('');
      fetchFeedbacks();
    } catch (err) {
      setError(err.message || 'Lỗi khi gửi đánh giá');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="card mt-4 p-6 space-y-6">
      <div className="flex justify-between items-center border-b pb-4">
        <h2 className="text-xl font-bold text-slate-800">💬 Đánh giá & Phản hồi sản phẩm</h2>
        <div className="text-right">
          <span className="text-2xl font-bold text-amber-500">★ {data.average_rating}</span>
          <span className="text-sm text-slate-500 ml-1">({data.total_reviews} đánh giá)</span>
        </div>
      </div>

      {/* Danh sách đánh giá */}
      <div className="space-y-4">
        {data.feedbacks.length === 0 ? (
          <p className="text-sm text-slate-500 italic">Chưa có đánh giá nào cho sản phẩm này.</p>
        ) : (
          data.feedbacks.map((fb) => (
            <div key={fb.id} className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
              <div className="flex justify-between items-center">
                <span className="text-xs font-semibold text-slate-700">Khách hàng #{fb.customer_id}</span>
                <span className="text-amber-500 font-bold">{"★".repeat(fb.rating)}{"☆".repeat(5 - fb.rating)}</span>
              </div>
              <p className="text-sm text-slate-800">{fb.content}</p>
              <span className="text-[10px] text-slate-400">{new Date(fb.created_at).toLocaleString()}</span>
            </div>
          ))
        )}
      </div>

      {/* Form gửi đánh giá */}
      {user ? (
        <form onSubmit={handleSubmit} className="space-y-3 pt-4 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-700">Viết đánh giá của bạn</h3>
          
          <div className="flex items-center gap-2">
            <label className="text-sm text-slate-600">Số sao:</label>
            <select 
              value={rating} 
              onChange={(e) => setRating(e.target.value)}
              className="p-1.5 border border-slate-300 rounded-lg text-sm font-semibold text-amber-600 bg-white"
            >
              <option value="5">★★★★★ (5 sao)</option>
              <option value="4">★★★★☆ (4 sao)</option>
              <option value="3">★★★☆☆ (3 sao)</option>
              <option value="2">★★☆☆☆ (2 sao)</option>
              <option value="1">★☆☆☆☆ (1 sao)</option>
            </select>
          </div>

          <textarea
            className="w-full p-3 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            rows="3"
            placeholder="Chia sẻ trải nghiệm của bạn về sản phẩm này..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
          {error && <p className="text-xs text-red-600">{error}</p>}
          {success && <p className="text-xs text-emerald-600">{success}</p>}
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-sm disabled:opacity-50"
          >
            {loading ? 'Đang gửi...' : 'Gửi đánh giá'}
          </button>
        </form>
      ) : (
        <p className="text-sm text-slate-500 pt-4 border-t border-slate-200">
          Vui lòng <a href="/dang-nhap" className="text-brand-600 underline font-semibold">đăng nhập</a> để viết đánh giá sản phẩm.
        </p>
      )}
    </section>
  );
}