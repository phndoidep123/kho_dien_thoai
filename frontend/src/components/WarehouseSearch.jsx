import React, { useState } from 'react';
import { api, money, storage } from '../api';
import { useAuth } from '../context/Auth';

export default function WarehouseSearch() {
  const { user } = useAuth();

  const [keyword, setKeyword] = useState('');
  const [searchData, setSearchData] = useState(null);
  const [loadingSearch, setLoadingSearch] = useState(false);

  const [direction, setDirection] = useState('out');
  const [supplier, setSupplier] = useState('');
  const [method, setMethod] = useState('tay');
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [excelFile, setExcelFile] = useState(null);

  const [stockResult, setStockResult] = useState(null);
  const [stockError, setStockError] = useState(false);
  const [stockErrorMessage, setStockErrorMessage] = useState('');

  const isStaff = user && (user.role === 'staff' || user.role === 'admin' || user.role === 'employee');

  if (!isStaff) {
    return (
      <div className="mx-auto my-8 max-w-2xl p-5 sm:my-16 sm:p-8 bg-amber-50 border border-amber-200 rounded-2xl text-center shadow-sm">
        <div className="text-4xl mb-3">🔒</div>
        <h2 className="text-xl font-bold text-amber-800 mb-2">Khu Vực Quản Lý Kho Nội Bộ</h2>
        <p className="text-amber-700 text-sm mb-6">
          Bạn cần đăng nhập bằng tài khoản <strong>Nhân viên</strong> hoặc <strong>Quản trị viên</strong> để sử dụng tính năng Tra cứu vị trí kho và Lập phiếu kho.
        </p>
        <a
          href="/dang-nhap"
          className="inline-block px-6 py-2.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold rounded-xl transition-colors text-sm shadow"
        >
          Đăng nhập ngay
        </a>
      </div>
    );
  }

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!keyword.trim()) return;

    setLoadingSearch(true);
    try {
      const res = await api('/locations/search', {
        method: 'GET',
        params: { q: keyword }
      });
      setSearchData(res);
    } catch (error) {
      console.error("Lỗi tìm kiếm kho:", error);
      alert(error.message || "Không thể kết nối tới server tra cứu kho!");
    } finally {
      setLoadingSearch(false);
    }
  };

  const handleStockAction = async (e) => {
    e.preventDefault();
    setStockError(false);
    setStockErrorMessage('');
    setStockResult(null);

    try {
      let payload = { method: method, items: [] };
      const qty = parseInt(quantity);
      if (method !== 'excel' && !(qty >= 1)) throw new Error('Số lượng phải lớn hơn hoặc bằng 1!');

      if (method === 'excel') {
        if (!excelFile) throw new Error('Vui lòng chọn file Excel / CSV để tải lên!');
        const fd = new FormData();
        fd.append('file', excelFile);
        if (direction === 'in') {
          fd.append('supplier_name', supplier.trim() || 'Nhà cung cấp');
        }
        const auth = storage.get();
        const endpoint = direction === 'in' ? '/api/stock-in/excel' : '/api/stock-out/excel';
        const r = await fetch(endpoint, {
          method: 'POST',
          headers: auth ? { Authorization: `Bearer ${auth.access_token}` } : {},
          body: fd,
        });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Không xử lý được file Excel / CSV.');
        setStockResult(data);
        return;
      }

      if (method === 'tay') {
        if (!variantId) throw new Error('Vui lòng nhập ID biến thể hoặc mã SKU!');
        const v = variantId.trim();
        payload.items = [/^\d+$/.test(v) ? { variant_id: parseInt(v), quantity: qty } : { code: v, quantity: qty }];
      }

      if (direction === 'in') {
        if (!supplier.trim()) throw new Error('Vui lòng nhập tên nhà cung cấp!');
        payload.supplier_name = supplier.trim();
      }

      const res = await api(direction === 'in' ? '/stock-in' : '/stock-out', {
        method: 'POST',
        body: payload,
      });

      setStockResult(res);
    } catch (err) {
      setStockError(true);
      setStockErrorMessage(err.message || 'Lỗi hệ thống khi xử lý phiếu kho!');
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-3 sm:space-y-8 sm:p-6">

      {/* PHẦN 1: TRA CỨU VỊ TRÍ KHO (AI SEARCH) */}
      <div className="bg-white p-6 rounded-xl shadow-md border border-slate-200">
        <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
          🔍 Tra cứu vị trí kho (AI Search)
        </h2>

        <form onSubmit={handleSearch} className="flex gap-3">
          <input
            type="text"
            placeholder="Nhập tên sản phẩm hoặc mã SKU cần tìm..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            className="flex-1 px-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg transition-colors"
          >
            {loadingSearch ? 'Đang tìm...' : 'Tìm kiếm'}
          </button>
        </form>

        {searchData && (
          <div className="mt-6 space-y-4">
            <p className="text-sm font-medium text-slate-600"><strong>Trạng thái:</strong> {searchData.message}</p>
            {searchData.found ? (
              <div className="grid gap-4">
                {searchData.results.map((item) => (
                  <div key={item.product_variant_id} className="p-4 bg-slate-50 border border-slate-200 rounded-lg">
                    <h3 className="font-bold text-lg text-slate-800">{item.product_name} ({item.brand})</h3>
                    <p className="text-sm text-slate-600 mt-1">
                      <strong>SKU:</strong> {item.sku} | <strong>Màu:</strong> {item.color || 'N/A'} | <strong>RAM/ROM:</strong> {item.ram_gb}GB / {item.rom_gb}GB
                    </p>
                    <p className="text-sm mt-1">
                      <strong>Tồn kho:</strong> <span className="text-green-600 font-bold">{item.stock_quantity} cái</span>
                    </p>
                    <div className="mt-3 p-3 bg-sky-50 border border-sky-100 rounded-md text-sky-900 text-sm flex items-center gap-2">
                      📍 <strong>Vị trí trên sơ đồ kho:</strong> Kệ {item.shelf_code} | Tầng {item.floor_level} | {item.aisle_code}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 bg-red-50 border border-red-200 rounded-lg text-red-700">
                <p className="font-medium">❌ Không tìm thấy sản phẩm phù hợp.</p>
                {searchData.suggestions && searchData.suggestions.length > 0 && (
                  <ul className="mt-2 list-disc list-inside text-sm">
                    {searchData.suggestions.map((sug, idx) => (
                      <li key={idx}>{sug}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* PHẦN 2: LẬP PHIẾU XUẤT / NHẬP KHO & GỢI Ý COSINE */}
      <div className="bg-white p-6 rounded-xl shadow-md border border-slate-200">
        <h2 className="text-xl font-bold text-slate-800 mb-4 flex items-center gap-2">
          📦 Lập Phiếu Nhập / Xuất Kho & Gợi Ý Sản Phẩm
        </h2>

        <form onSubmit={handleStockAction} className="space-y-4">
          <div className="flex gap-2">
            <button type="button" onClick={() => { setDirection('out'); setStockResult(null); }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${direction === 'out' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-300'}`}>Xuất kho</button>
            <button type="button" onClick={() => { setDirection('in'); setStockResult(null); }}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${direction === 'in' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-300'}`}>Nhập kho</button>
          </div>

          {direction === 'in' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Nhà cung cấp:</label>
              <input type="text" value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder="VD: Digiworld"
                className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Kênh {direction === 'in' ? 'nhập' : 'xuất'} kho:</label>
            <select
              value={method}
              onChange={(e) => setMethod(e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
            >
              <option value="tay">Nhập tay</option>
              <option value="excel">File Excel / CSV (cột sku, quantity)</option>
            </select>
          </div>

          {method === 'tay' && (
            <>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">ID biến thể hoặc mã SKU:</label>
                <input
                  type="text"
                  value={variantId}
                  onChange={(e) => setVariantId(e.target.value)}
                  required
                  placeholder="Ví dụ: 1 hoặc SKU..."
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Số lượng:</label>
                <input
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  min="1"
                  required
                  className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </>
          )}

          {method === 'excel' && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Chọn file Excel / CSV danh sách {direction === 'in' ? 'nhập' : 'xuất'} kho:</label>
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={(e) => setExcelFile(e.target.files[0])}
                required
                className="w-full px-4 py-2 border border-slate-300 rounded-lg bg-slate-50 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>
          )}

          <button
            type="submit"
            className={`px-6 py-2.5 text-white font-semibold rounded-lg transition-colors ${direction === 'in' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {direction === 'in' ? 'Xác Nhận Nhập Kho' : 'Xác Nhận Xuất Kho'}
          </button>
        </form>

        {stockError && (
          <div className="mt-4 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg text-sm">
            {stockErrorMessage}
          </div>
        )}

        {stockResult && (
          <div className="mt-6 p-6 bg-emerald-50 border border-emerald-200 rounded-xl space-y-4">
            <div>
              <h3 className="text-lg font-bold text-emerald-800">{stockResult.message}</h3>
              <p className="text-sm text-emerald-700 mt-1"><strong>Mã giao dịch (Transaction ID):</strong> {stockResult.transaction_id}</p>
              <p className="text-sm text-emerald-700"><strong>Thời gian:</strong> {new Date(stockResult.created_at).toLocaleString()}</p>
            </div>

            {stockResult.recommendations && stockResult.recommendations.length > 0 && (
              <div className="border-t border-emerald-200 pt-4">
                <h4 className="font-bold text-slate-800 mb-3">💡 Gợi ý sản phẩm xuất cùng (Cosine Similarity):</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {stockResult.recommendations.map((item) => (
                    <div key={item.variant_id} className="bg-white p-4 rounded-lg border border-slate-200 flex items-center gap-4 shadow-sm">
                      {item.image_url && (
                        <img src={item.image_url} alt={item.name} className="w-16 h-16 object-cover rounded-md border" />
                      )}
                      <div>
                        <h5 className="font-bold text-slate-800 text-sm">{item.name}</h5>
                        <p className="text-xs text-slate-500 mt-0.5">Màu: {item.color || 'Mặc định'}</p>
                        <p className="text-xs text-blue-600 font-semibold mt-0.5">{money(item.sale_price)}</p>
                        <span className="inline-block mt-1 text-[10px] bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full font-medium">
                          Độ tương đồng: {(item.similarity * 100).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

    </div>
  );
}