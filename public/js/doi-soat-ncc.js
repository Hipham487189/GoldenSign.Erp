(function () {
  const apiBase = () => `${window.API_BASE_URL || ''}/api/doi-soat-ncc`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[ch]);
  const money = value => `${Math.round(Number(value || 0)).toLocaleString('vi-VN')} đ`;

  const NHAN_COT_TIEN = {
    supplierCost: 'THỰC CÔNG NỢ CTY',
    totalAmount: 'Sau trừ tạm giữ token',
    chiPhiCongTy: 'Thực Đóng Công Ty'
  };

  const NHAN_TRANG_THAI = {
    chua_xu_ly: 'Chưa xử lý',
    da_xac_nhan: 'Đã xác nhận',
    khieu_nai_ncc: 'Khiếu nại NCC',
    loi_noi_bo: 'Lỗi nội bộ',
    chap_nhan_ncc: 'Chấp nhận theo NCC',
    chuyen_thang_sau: 'Chuyển tháng sau',
    bo_qua: 'Bỏ qua'
  };

  const NHAN_TT_THANH_TOAN = {
    chua_tao: 'Chưa tạo TT NCC',
    cho_duyet: 'Chờ Admin duyệt TT',
    da_duyet: 'Đã duyệt TT NCC',
    tu_choi: 'Từ chối TT NCC'
  };

  const state = {
    host: null,
    onBack: null,
    mode: 'new', // 'new' | 'history' | 'session'
    nccOptions: [],
    selectedNcc: '',
    periodMode: 'month', // 'month' | 'range'
    kyDoiSoat: '',
    tuNgay: '',
    denNgay: '',
    file: {
      name: '',
      base64Data: '',
      danhSachSheet: [],
      tenSheet: '',
      dongTieuDe: 1,
      cacCot: [],
      danhSachPhanMuc: [],
      phanMucChon: new Set(),
      xemTruoc: []
    },
    template: {
      cotTienHeThong: 'supplierCost',
      saiSoChoPhep: 0,
      anhXaCot: { mst: '', tenCongTy: '', goiSanPham: '', hinhThuc: '', ngay: '', soTien: '', serialCts: '', ghiChu: '' },
      phanMucBoQua: ['HỒ SƠ', 'GÓI MIỄN PHÍ', 'TĐTT', 'HỖ TRỢ ĐẠI LÝ'],
      quyDoiGoi: []
    },
    history: {
      items: [],
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 1,
      hasMore: false,
      ncc: '',
      kyDoiSoat: '',
      trangThaiThanhToan: '',
      loadId: 0
    },
    session: {
      id: '',
      meta: null,
      tab: 'khop_dung',
      q: '',
      trangThaiXuLy: '',
      page: 1,
      limit: 50,
      total: 0,
      totalPages: 1,
      hasMore: false,
      items: [],
      selectedIds: new Set(),
      loadId: 0,
      searchTimer: null
    },
    modal: null
  };

  function injectStyles() {
    if (document.getElementById('doiSoatNccStyles')) return;
    const link = document.createElement('link');
    link.id = 'doiSoatNccStyles';
    link.rel = 'stylesheet';
    link.href = 'public/css/doi-soat-ncc.css?v=11';
    document.head.appendChild(link);
  }

  function layGiaTriMauCot(colKey) {
    if (!colKey || !Array.isArray(state.file.xemTruoc) || !state.file.xemTruoc.length) return '';
    const mstKey = state.template.anhXaCot.mst;
    const dongCoMst = mstKey
      ? state.file.xemTruoc.find(r => /\d{9,}/.test(String(r[mstKey] || '')) && String(r[colKey] || '').trim() !== '')
      : null;
    const dong = dongCoMst || state.file.xemTruoc.find(r => String(r[colKey] || '').trim() !== '');
    if (!dong) return '';
    const val = String(dong[colKey] || '').trim();
    return val ? `Mẫu dòng ${dong._dongSo}: ${val}` : '';
  }

  function toast(msg, title = 'Đối Soát NCC') {
    if (typeof window.showAppToast === 'function') {
      window.showAppToast(msg, title);
    } else {
      window.alert(`${title}: ${msg}`);
    }
  }

  async function request(path, options = {}) {
    const response = await fetch(`${apiBase()}${path}`, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Không thể xử lý yêu cầu đối soát NCC.');
    }
    return result.data;
  }

  function currentMonthDefault() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  function nextMonthOf(ky) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(ky || ''))) {
      const now = new Date();
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    const [y, m] = ky.split('-').map(Number);
    const d = new Date(Date.UTC(y, m, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không thể đọc file đã chọn.'));
      reader.readAsDataURL(file);
    });
  }

  function closeModal() {
    state.modal?.remove();
    state.modal = null;
  }

  function openModal({ title, bodyHtml, footHtml, onMount }) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'dsn-modal-backdrop';
    backdrop.innerHTML = `<div class="dsn-modal" role="dialog" aria-modal="true">
      <div class="dsn-modal-head">
        <h3>${esc(title)}</h3>
        <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-close><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="dsn-modal-body">${bodyHtml}</div>
      <div class="dsn-modal-foot">${footHtml || ''}</div>
    </div>`;
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop || e.target.closest('[data-dsn-close]')) closeModal();
    });
    document.body.appendChild(backdrop);
    state.modal = backdrop;
    if (typeof onMount === 'function') onMount(backdrop);
  }

  function setStatus(selector, text, isError = false) {
    const el = state.host?.querySelector(selector);
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-error', Boolean(isError));
  }

  async function loadNccOptions() {
    try {
      const data = await request('/ncc-options');
      state.nccOptions = data.items || [];
    } catch (error) {
      toast(error.message, 'Lỗi tải NCC');
    }
  }

  async function loadTemplateForNcc(ncc) {
    if (!ncc) return;
    try {
      const data = await request(`/mau?ncc=${encodeURIComponent(ncc)}`);
      state.template = {
        cotTienHeThong: data.cotTienHeThong || 'supplierCost',
        saiSoChoPhep: Number(data.saiSoChoPhep || 0),
        anhXaCot: {
          mst: data.anhXaCot?.mst || '',
          tenCongTy: data.anhXaCot?.tenCongTy || '',
          goiSanPham: data.anhXaCot?.goiSanPham || '',
          hinhThuc: data.anhXaCot?.hinhThuc || '',
          ngay: data.anhXaCot?.ngay || '',
          soTien: data.anhXaCot?.soTien || '',
          serialCts: data.anhXaCot?.serialCts || '',
          ghiChu: data.anhXaCot?.ghiChu || ''
        },
        phanMucBoQua: Array.isArray(data.phanMucBoQua) ? data.phanMucBoQua : ['HỒ SƠ', 'GÓI MIỄN PHÍ', 'TĐTT', 'HỖ TRỢ ĐẠI LÝ'],
        quyDoiGoi: Array.isArray(data.quyDoiGoi) ? data.quyDoiGoi : []
      };
      if (data.tenSheetMacDinh && !state.file.base64Data) {
        state.file.tenSheet = data.tenSheetMacDinh;
      }
      if (data.dongTieuDe && !state.file.base64Data) {
        state.file.dongTieuDe = Number(data.dongTieuDe) || 1;
      }
      if (state.file.base64Data) {
        await previewUploadedFile(false);
      } else {
        renderScreen();
      }
    } catch (error) {
      setStatus('[data-dsn="uploadStatus"]', error.message, true);
    }
  }

  async function previewUploadedFile(tuDongDoTieuDe = false) {
    if (!state.file.base64Data) return;
    setStatus('[data-dsn="uploadStatus"]', 'Đang phân tích file NCC...');
    try {
      const data = await request('/xem-truoc-file', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ncc: state.selectedNcc,
          base64Data: state.file.base64Data,
          fileName: state.file.name,
          tenSheet: state.file.tenSheet,
          dongTieuDe: state.file.dongTieuDe,
          tuDongDoTieuDe,
          phanMucBoQua: state.template.phanMucBoQua
        })
      });
      state.file.danhSachSheet = data.danhSachSheet || [];
      state.file.tenSheet = data.tenSheet || '';
      state.file.dongTieuDe = data.dongTieuDe || 1;
      state.file.cacCot = data.cacCot || [];
      state.file.xemTruoc = data.xemTruoc || [];
      state.file.danhSachPhanMuc = data.danhSachPhanMuc || [];
      state.file.phanMucChon = new Set(
        state.file.danhSachPhanMuc.filter(m => m.macDinhChon).map(m => m.ten)
      );

      if (tuDongDoTieuDe && data.goiYKy?.tuNgay && data.goiYKy?.denNgay) {
        state.periodMode = 'range';
        state.tuNgay = data.goiYKy.tuNgay;
        state.denNgay = data.goiYKy.denNgay;
      }

      const availableKeys = new Set(state.file.cacCot.map(c => c.key));
      const suggested = data.goiYAnhXaCot || {};
      ['mst', 'tenCongTy', 'goiSanPham', 'hinhThuc', 'ngay', 'soTien', 'serialCts', 'ghiChu'].forEach(field => {
        const cur = state.template.anhXaCot[field];
        if (!cur || !availableKeys.has(cur)) {
          state.template.anhXaCot[field] = suggested[field] || '';
        }
      });

      renderScreen();
      const kyMsg = data.goiYKy ? ` · Tự nhận kỳ ${data.goiYKy.tuNgay} → ${data.goiYKy.denNgay}` : '';
      setStatus('[data-dsn="uploadStatus"]', `Đã đọc ${state.file.name} (${data.tongDongHopLe || 0} dòng hợp lệ dưới dòng tiêu đề ${state.file.dongTieuDe}${kyMsg}).`);
    } catch (error) {
      setStatus('[data-dsn="uploadStatus"]', error.message, true);
    }
  }

  async function handleFileSelect(file) {
    if (!file) return;
    const ext = String(file.name || '').toLowerCase().split('.').pop();
    if (!['xlsx', 'csv'].includes(ext)) {
      setStatus('[data-dsn="uploadStatus"]', 'Chỉ hỗ trợ file .xlsx hoặc .csv.', true);
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setStatus('[data-dsn="uploadStatus"]', 'Dung lượng file không được vượt quá 15MB.', true);
      return;
    }
    try {
      const base64Data = await readFileAsBase64(file);
      state.file.name = file.name;
      state.file.base64Data = base64Data;
      state.file.tenSheet = '';
      await previewUploadedFile(true);
    } catch (error) {
      setStatus('[data-dsn="uploadStatus"]', error.message, true);
    }
  }

  function layPhanMucBoQuaTuGiaoDien() {
    if (!state.file.danhSachPhanMuc.length) return state.template.phanMucBoQua;
    return state.file.danhSachPhanMuc
      .filter(m => !state.file.phanMucChon.has(m.ten))
      .map(m => m.ten);
  }

  async function saveTemplate() {
    if (!state.selectedNcc) {
      toast('Vui lòng chọn NCC trước khi lưu mẫu.', 'Thiếu NCC');
      return;
    }
    state.template.phanMucBoQua = layPhanMucBoQuaTuGiaoDien();
    setStatus('[data-dsn="uploadStatus"]', 'Đang lưu cấu hình mẫu NCC...');
    try {
      await request('/mau', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ncc: state.selectedNcc,
          tenSheetMacDinh: state.file.tenSheet,
          dongTieuDe: state.file.dongTieuDe,
          anhXaCot: state.template.anhXaCot,
          cotTienHeThong: state.template.cotTienHeThong,
          saiSoChoPhep: state.template.saiSoChoPhep,
          phanMucBoQua: state.template.phanMucBoQua,
          quyDoiGoi: state.template.quyDoiGoi
        })
      });
      await loadNccOptions();
      setStatus('[data-dsn="uploadStatus"]', `Đã lưu mẫu cấu hình cho NCC "${state.selectedNcc}".`);
      toast(`Đã lưu mẫu cấu hình cho ${state.selectedNcc}.`);
    } catch (error) {
      setStatus('[data-dsn="uploadStatus"]', error.message, true);
    }
  }

  async function runReconciliation() {
    if (!state.selectedNcc) {
      setStatus('[data-dsn="uploadStatus"]', 'Vui lòng chọn Nhà cung cấp.', true);
      return;
    }
    if (!state.file.base64Data) {
      setStatus('[data-dsn="uploadStatus"]', 'Vui lòng tải lên file đối soát của NCC (.xlsx / .csv).', true);
      return;
    }
    if (!state.template.anhXaCot.mst || !state.template.anhXaCot.goiSanPham || !state.template.anhXaCot.soTien) {
      setStatus('[data-dsn="uploadStatus"]', 'Vui lòng ánh xạ đủ 3 cột bắt buộc: MST, Gói sản phẩm, Số tiền.', true);
      return;
    }
    const payload = {
      ncc: state.selectedNcc,
      kyDoiSoat: state.periodMode === 'month' ? state.kyDoiSoat : '',
      tuNgay: state.periodMode === 'range' ? state.tuNgay : '',
      denNgay: state.periodMode === 'range' ? state.denNgay : '',
      cotTienHeThong: state.template.cotTienHeThong,
      saiSoChoPhep: Number(state.template.saiSoChoPhep || 0),
      base64Data: state.file.base64Data,
      fileName: state.file.name,
      tenSheet: state.file.tenSheet,
      dongTieuDe: state.file.dongTieuDe,
      anhXaCot: state.template.anhXaCot,
      phanMucChon: state.file.danhSachPhanMuc.length ? [...state.file.phanMucChon] : null,
      phanMucBoQua: layPhanMucBoQuaTuGiaoDien(),
      quyDoiGoi: state.template.quyDoiGoi
    };

    setStatus('[data-dsn="uploadStatus"]', 'Đang chạy đối soát (chỉ đọc) với GSDATA...');
    try {
      const data = await request('/chay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (Array.isArray(data.canhBao) && data.canhBao.length) {
        toast(`Có ${data.canhBao.length} dòng bị bỏ qua khi đọc file (vd: ${data.canhBao[0]}).`, 'Lưu ý khi đọc file');
      }
      await openSession(data._id, 'khop_dung');
    } catch (error) {
      setStatus('[data-dsn="uploadStatus"]', error.message, true);
    }
  }

  async function loadHistory(page = state.history.page) {
    const loadId = ++state.history.loadId;
    state.history.page = Math.max(1, page);
    const params = new URLSearchParams({
      page: String(state.history.page),
      limit: String(state.history.limit)
    });
    if (state.history.ncc) params.set('ncc', state.history.ncc);
    if (state.history.kyDoiSoat) params.set('kyDoiSoat', state.history.kyDoiSoat);
    if (state.history.trangThaiThanhToan) params.set('trangThaiThanhToan', state.history.trangThaiThanhToan);

    try {
      const data = await request(`/phien?${params.toString()}`);
      if (loadId !== state.history.loadId || state.mode !== 'history') return;
      state.history.items = data.items || [];
      state.history.page = data.page || 1;
      state.history.total = data.total || 0;
      state.history.totalPages = data.totalPages || 1;
      state.history.hasMore = Boolean(data.hasMore);
      renderScreen();
    } catch (error) {
      if (loadId === state.history.loadId) toast(error.message, 'Lỗi tải lịch sử');
    }
  }

  async function openSession(sessionId, tab = 'khop_dung') {
    state.mode = 'session';
    state.session.id = sessionId;
    state.session.tab = tab;
    state.session.page = 1;
    state.session.q = '';
    state.session.trangThaiXuLy = '';
    state.session.selectedIds = new Set();
    await loadSessionPage(1);
  }

  async function loadSessionPage(page = state.session.page) {
    const loadId = ++state.session.loadId;
    state.session.page = Math.max(1, page);
    const params = new URLSearchParams({
      tab: state.session.tab,
      page: String(state.session.page),
      limit: String(state.session.limit)
    });
    if (state.session.q) params.set('q', state.session.q);
    if (state.session.trangThaiXuLy) params.set('trangThaiXuLy', state.session.trangThaiXuLy);

    try {
      const data = await request(`/phien/${encodeURIComponent(state.session.id)}?${params.toString()}`);
      if (loadId !== state.session.loadId || state.mode !== 'session') return;
      state.session.meta = data.phien;
      state.session.items = data.items || [];
      state.session.page = data.page || 1;
      state.session.total = data.total || 0;
      state.session.totalPages = data.totalPages || 1;
      state.session.hasMore = Boolean(data.hasMore);
      renderScreen();
    } catch (error) {
      if (loadId === state.session.loadId) toast(error.message, 'Lỗi tải phiên đối soát');
    }
  }

  async function rerunSession() {
    if (!state.session.id) return;
    try {
      await request(`/phien/${encodeURIComponent(state.session.id)}/doi-soat-lai`, { method: 'POST' });
      state.session.selectedIds.clear();
      await loadSessionPage(1);
      toast('Đã đối soát lại với dữ liệu GSDATA mới nhất.');
    } catch (error) {
      toast(error.message, 'Lỗi đối soát lại');
    }
  }

  async function updateRowDecision(idDong, patch) {
    try {
      const data = await request(`/phien/${encodeURIComponent(state.session.id)}/dong/${encodeURIComponent(idDong)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      if (state.session.meta) state.session.meta.tongHop = data.tongHop;
      const idx = state.session.items.findIndex(d => d.idDong === idDong);
      if (idx >= 0) state.session.items[idx] = data.dong;
      renderScreen();
    } catch (error) {
      toast(error.message, 'Không thể lưu xử lý dòng');
    }
  }

  async function exportSessionExcel(sessionId = state.session.id, maPhien = state.session.meta?.maPhien || 'doi-soat') {
    try {
      const response = await fetch(`${apiBase()}/phien/${encodeURIComponent(sessionId)}/export`);
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.message || 'Không thể xuất file Excel.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `doi-soat-${maPhien}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast(error.message, 'Lỗi xuất Excel');
    }
  }

  function openQuickAddOrder(dong) {
    const nccData = dong.duLieuNcc || {};
    const meta = state.session.meta || {};
    const params = new URLSearchParams({
      from: 'doi-soat-ncc',
      ncc: meta.ncc || '',
      mst: nccData.mstChuan || nccData.mst || '',
      congTy: nccData.tenCongTy || '',
      goiNcc: nccData.goiSanPham || '',
      hinhThucNcc: nccData.hinhThuc || '',
      ngay: nccData.ngay || '',
      soTienNcc: String(nccData.soTien ?? ''),
      maPhien: meta.maPhien || ''
    });
    window.open(`/add-order?${params.toString()}`, '_blank', 'noopener');
  }

  function openOrderDetail(orderId) {
    if (!orderId) return;
    if (typeof window.showDetail === 'function') {
      window.showDetail(orderId);
    } else {
      toast('Không tìm thấy hàm xem chi tiết đơn hàng trên màn hình chính.', 'Thông báo');
    }
  }

  async function tickQuocAnCheckSelected() {
    const selected = state.session.items.filter(d => state.session.selectedIds.has(d.idDong) && d.duLieuHeThong?.orderId);
    const orderIds = [...new Set(selected.map(d => d.duLieuHeThong.orderId))];
    if (!orderIds.length) {
      toast('Vui lòng chọn ít nhất 1 dòng có đơn hàng GSDATA để tick Quốc An Check.', 'Chưa chọn dòng');
      return;
    }
    openModal({
      title: 'Xác nhận Tick Quốc An Check trên GSDATA',
      bodyHtml: `<p>Bạn đang chọn <strong>${orderIds.length} đơn hàng</strong> để đánh dấu <code>Quốc An Check = Đã kiểm tra</code> trực tiếp trên GSDATA.</p>
        <p class="dsn-subtext">Hệ thống sẽ chỉ cập nhật trường Quốc An Check và ghi nhật ký lịch sử đơn hàng; không thay đổi giá tiền hay bất kỳ trường nào khác.</p>`,
      footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Hủy</button>
        <button type="button" class="btn btn-primary" data-dsn-confirm-check><i class="fa-solid fa-check-double"></i> Xác nhận cập nhật</button>`,
      onMount: modal => {
        modal.querySelector('[data-dsn-confirm-check]').addEventListener('click', async () => {
          try {
            const res = await request(`/phien/${encodeURIComponent(state.session.id)}/quoc-an-check`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderIds })
            });
            closeModal();
            state.session.selectedIds.clear();
            await loadSessionPage();
            toast(`Đã cập nhật Quốc An Check cho ${res.daCapNhat} đơn (trên tổng ${res.tongChon} đơn chọn).`);
          } catch (error) {
            toast(error.message, 'Lỗi cập nhật Quốc An Check');
          }
        });
      }
    });
  }

  async function openManualMatchModal(sourceRow) {
    const laThieu = sourceRow.nhom === 'thieu_gsdata';
    const targetTab = laThieu ? 'du_gsdata' : 'thieu_gsdata';
    try {
      const data = await request(`/phien/${encodeURIComponent(state.session.id)}?tab=${targetTab}&page=1&limit=100`);
      const candidates = data.items || [];
      if (!candidates.length) {
        toast(`Không có dòng nào ở tab ${laThieu ? 'Dư trên GSDATA' : 'Thiếu trên GSDATA'} để ghép tay.`, 'Không có dữ liệu ghép');
        return;
      }

      const sourceInfo = laThieu
        ? `Dòng file NCC: MST <strong>${esc(sourceRow.duLieuNcc?.mstChuan)}</strong> · ${esc(sourceRow.duLieuNcc?.tenCongTy)} · Gói: <strong>${esc(sourceRow.duLieuNcc?.goiSanPham)}</strong> · ${money(sourceRow.duLieuNcc?.soTien)}`
        : `Đơn GSDATA: <strong>${esc(sourceRow.duLieuHeThong?.maDonHang)}</strong> · MST <strong>${esc(sourceRow.duLieuHeThong?.mstChuan)}</strong> · Gói: <strong>${esc(sourceRow.duLieuHeThong?.goiSanPham)}</strong> · ${money(sourceRow.duLieuHeThong?.soTienSoSanh)}`;

      const optionsHtml = candidates.map(c => {
        const label = laThieu
          ? `${c.duLieuHeThong?.maDonHang || ''} | MST ${c.duLieuHeThong?.mstChuan || ''} | ${c.duLieuHeThong?.goiSanPham || ''} | ${money(c.duLieuHeThong?.soTienSoSanh)}`
          : `MST ${c.duLieuNcc?.mstChuan || ''} | ${c.duLieuNcc?.tenCongTy || ''} | ${c.duLieuNcc?.goiSanPham || ''} | ${money(c.duLieuNcc?.soTien)}`;
        return `<option value="${esc(c.idDong)}">${esc(label)}</option>`;
      }).join('');

      openModal({
        title: 'Ghép tay đơn đối soát',
        bodyHtml: `<div class="dsn-banner-readonly" style="margin-bottom:0.5rem;">${sourceInfo}</div>
          <div class="dsn-field">
            <label>Chọn dòng tương ứng ở tab ${laThieu ? 'Dư trên GSDATA' : 'Thiếu trên GSDATA'}</label>
            <select class="form-select" data-dsn-match-target>${optionsHtml}</select>
          </div>
          <div class="dsn-field" style="margin-top:0.6rem;">
            <label>Ghi chú ghép tay</label>
            <input type="text" class="form-input" data-dsn-match-note value="Ghép tay bởi Admin" maxlength="500">
          </div>
          <label style="display:flex;align-items:center;gap:0.45rem;margin-top:0.65rem;font-size:0.84rem;cursor:pointer;">
            <input type="checkbox" data-dsn-save-alias checked>
            <span>Lưu quy đổi tên gói NCC ↔ GSDATA vào mẫu của NCC này (lần sau tự khớp)</span>
          </label>`,
        footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Hủy</button>
          <button type="button" class="btn btn-primary" data-dsn-confirm-match><i class="fa-solid fa-link"></i> Xác nhận ghép tay</button>`,
        onMount: modal => {
          modal.querySelector('[data-dsn-confirm-match]').addEventListener('click', async () => {
            const targetId = modal.querySelector('[data-dsn-match-target]').value;
            const ghiChuXuLy = modal.querySelector('[data-dsn-match-note]').value;
            const luuQuyDoiGoi = modal.querySelector('[data-dsn-save-alias]').checked;
            try {
              await request(`/phien/${encodeURIComponent(state.session.id)}/ghep-tay`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  idDongThieu: laThieu ? sourceRow.idDong : targetId,
                  idDongDu: laThieu ? targetId : sourceRow.idDong,
                  ghiChuXuLy,
                  luuQuyDoiGoi
                })
              });
              closeModal();
              await loadSessionPage(1);
              toast('Đã ghép tay thành công.');
            } catch (error) {
              toast(error.message, 'Lỗi ghép tay');
            }
          });
        }
      });
    } catch (error) {
      toast(error.message, 'Lỗi tải danh sách ghép tay');
    }
  }

  function openCarryForwardModal(idDongs) {
    const list = (Array.isArray(idDongs) ? idDongs : [idDongs]).filter(Boolean);
    if (!list.length) {
      toast('Vui lòng chọn ít nhất 1 dòng Dư trên GSDATA để chuyển tháng sau.', 'Chưa chọn dòng');
      return;
    }
    const defaultTarget = nextMonthOf(state.session.meta?.kyDoiSoat);
    openModal({
      title: 'Chuyển đơn Dư trên GSDATA sang tháng sau',
      bodyHtml: `<p>Số dòng sẽ chuyển sang kỳ sau: <strong>${list.length}</strong></p>
        <p class="dsn-subtext">Thao tác này không làm thay đổi Ngày Đăng Ký gốc trên GS-DONHANG; kỳ đối soát đích sẽ tự động kéo các đơn này vào để đối chiếu tiếp.</p>
        <div class="dsn-grid" style="margin-top:0.5rem;">
          <div class="dsn-field">
            <label>Kỳ đối soát đích (YYYY-MM)</label>
            <input type="month" class="form-input" data-dsn-carry-month value="${esc(defaultTarget)}">
          </div>
          <div class="dsn-field">
            <label>Ghi chú chuyển kỳ</label>
            <input type="text" class="form-input" data-dsn-carry-note value="NCC chưa lên bảng kê kỳ này, chuyển sang kỳ sau" maxlength="400">
          </div>
        </div>`,
      footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Hủy</button>
        <button type="button" class="btn btn-primary" data-dsn-confirm-carry><i class="fa-solid fa-forward"></i> Xác nhận chuyển kỳ</button>`,
      onMount: modal => {
        modal.querySelector('[data-dsn-confirm-carry]').addEventListener('click', async () => {
          const kyDich = modal.querySelector('[data-dsn-carry-month]').value;
          const ghiChu = modal.querySelector('[data-dsn-carry-note]').value;
          try {
            const res = await request(`/phien/${encodeURIComponent(state.session.id)}/chuyen-thang-sau`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idDongs: list, kyDich, ghiChu })
            });
            closeModal();
            state.session.selectedIds.clear();
            await loadSessionPage();
            toast(`Đã chuyển ${res.soLuong} đơn sang kỳ đối soát ${res.kyDich}.`);
          } catch (error) {
            toast(error.message, 'Lỗi chuyển tháng sau');
          }
        });
      }
    });
  }

  function openSyncCostModal(dong) {
    const meta = state.session.meta || {};
    const ht = dong?.duLieuHeThong;
    const ncc = dong?.duLieuNcc;
    if (!ht?.orderId || !ncc) {
      toast('Dòng này chưa đủ thông tin đơn hàng DATAGS hoặc file NCC.', 'Không thể cập nhật');
      return;
    }
    const cot = meta.cotTienHeThong || 'supplierCost';
    const tenCotChinh = cot === 'chiPhiCongTy' ? 'Thực Đóng Công Ty' : 'THỰC CÔNG NỢ CTY';
    const tenCotPhu = cot === 'chiPhiCongTy' ? 'THỰC CÔNG NỢ CTY' : 'Thực Đóng Công Ty';
    const tokenHold = Math.round(Number(ht.tokenHold || 0));
    const giaCuTruong = Math.round(Number(cot === 'chiPhiCongTy' ? ht.chiPhiCongTy : ht.supplierCost) || 0);
    const giaMoiNcc = Math.round(Number(ncc.soTien || 0));
    if (giaMoiNcc < 0) {
      toast('Dòng NCC có số tiền âm, không thể cập nhật trực tiếp vào giá vốn đơn hàng.', 'Không hợp lệ');
      return;
    }
    const giaMoiTruong = cot === 'totalAmount' ? Math.round(giaMoiNcc + tokenHold) : giaMoiNcc;
    const chenhTruong = giaMoiTruong - giaCuTruong;
    const chenhText = chenhTruong > 0 ? `+${money(chenhTruong)}` : money(chenhTruong);
    const lyDoMacDinh = `Cập nhật ${tenCotChinh} theo đối soát NCC ${meta.ncc || ''} (${meta.maPhien || ''}): ${money(giaCuTruong)} -> ${money(giaMoiTruong)}`;

    const tokenNoteHtml = cot === 'totalAmount' && tokenHold > 0
      ? `<div class="dsn-subtext">= Tiền NCC (${money(giaMoiNcc)}) + Tạm giữ token (${money(tokenHold)})</div>`
      : '';
    const zeroWarnHtml = giaMoiTruong === 0
      ? `<div class="dsn-confirm-explain is-warn">
          <strong><i class="fa-solid fa-triangle-exclamation"></i> Lưu ý khi cập nhật về 0 đ:</strong>
          Chỉ nên dùng nếu đây đúng là gói miễn phí / NCC không tính phí. Kiểm tra kỹ tránh nhầm dòng cấn trừ hoặc thiếu số liệu.
        </div>`
      : '';

    openModal({
      title: 'Xác nhận cập nhật giá vốn trên DATAGS theo NCC',
      bodyHtml: `<div class="dsn-subtext">
          Đơn hàng: <strong>${esc(ht.maDonHang || '--')}</strong> · MST: <strong>${esc(ht.mstChuan || ht.mst || '--')}</strong><br>
          Công ty: <strong>${esc(ht.tenCongTy || ncc.tenCongTy || '--')}</strong> · Gói: <strong>${esc(ht.goiSanPham || ncc.goiSanPham || '--')}</strong>
        </div>

        <div class="dsn-confirm-compare">
          <div class="dsn-confirm-col">
            <span class="dsn-kpi-label">Giá hiện tại trên DATAGS</span>
            <span class="dsn-subtext">Cột <strong>${esc(tenCotChinh)}</strong></span>
            <strong style="font-size:1.05rem;">${money(giaCuTruong)}</strong>
          </div>
          <div class="dsn-confirm-arrow">
            <i class="fa-solid fa-arrow-right-long" style="font-size:1rem;color:var(--dsn-primary);"></i>
            <span class="${chenhTruong >= 0 ? 'dsn-diff-pos' : 'dsn-diff-neg'}">${chenhText}</span>
          </div>
          <div class="dsn-confirm-col is-new">
            <span class="dsn-kpi-label">Giá mới theo NCC</span>
            <span class="dsn-subtext">Cột <strong>${esc(tenCotChinh)}</strong></span>
            <strong style="font-size:1.05rem;color:#059669;">${money(giaMoiTruong)}</strong>
            ${tokenNoteHtml}
          </div>
        </div>

        <div class="dsn-confirm-explain">
          <strong><i class="fa-solid fa-circle-info"></i> Giải thích phạm vi tác động:</strong>
          <ul>
            <li><strong>Sẽ cập nhật:</strong> Ghi đè trường <strong>${esc(tenCotChinh)}</strong> trực tiếp trên đơn hàng <strong>${esc(ht.maDonHang || '')}</strong> (nếu là đơn nhiều sản phẩm sẽ cập nhật đúng dòng sản phẩm con theo mã dòng và cộng lại tổng đơn cha); dòng đối soát tự chuyển sang tab <strong>1. Khớp đúng</strong> (trạng thái <strong>Chấp nhận theo NCC</strong>), cập nhật <strong>Chốt duyệt TT</strong> thành <strong>${money(giaMoiNcc)}</strong> và lưu đầy đủ lịch sử <strong>OrderAudit</strong>.</li>
            <li><strong>Không bị ảnh hưởng:</strong> Tiền khách hàng (Thành Tiền, Thực Thu, KH Thanh Toán, Còn lại), ngày đăng ký, trạng thái đơn, phiếu UNC giữ nguyên. Khi tải lại hoặc sửa thông tin khác trên đơn hàng sẽ <strong>không bị nhảy lại giá cũ</strong> (trừ khi cố tình đổi sang gói dịch vụ khác).</li>
          </ul>
        </div>
        ${zeroWarnHtml}

        <label class="dsn-subtext" style="display:flex;align-items:flex-start;gap:0.5rem;margin-bottom:0.65rem;cursor:pointer;">
          <input type="checkbox" data-dsn-sync-both style="margin-top:0.2rem;">
          <span>Đồng thời cập nhật cả cột <strong>${esc(tenCotPhu)}</strong> bằng <strong>${money(giaMoiTruong)}</strong> (để đồng bộ luôn Công nợ NCC &amp; Chi phí Công ty / Lợi nhuận).</span>
        </label>

        <div class="dsn-field">
          <label>Lý do / Giải thích cập nhật (lưu vào Lịch Sử Đơn Hàng) *</label>
          <input type="text" class="form-input" data-dsn-sync-reason value="${esc(lyDoMacDinh)}" maxlength="500" placeholder="Nhập lý do cập nhật ít nhất 5 ký tự...">
        </div>

        <label class="dsn-confirm-check-box">
          <input type="checkbox" data-dsn-sync-confirm>
          <span>Tôi đã kiểm tra kỹ chênh lệch và xác nhận ghi đè giá vốn mới lên đơn hàng ${esc(ht.maDonHang || '')} trên DATAGS.</span>
        </label>`,
      footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Hủy</button>
        <button type="button" class="btn btn-primary" data-dsn-confirm-sync disabled><i class="fa-solid fa-pen-to-square"></i> Xác nhận cập nhật lên DATAGS</button>`,
      onMount: modal => {
        const reasonInput = modal.querySelector('[data-dsn-sync-reason]');
        const confirmBox = modal.querySelector('[data-dsn-sync-confirm]');
        const bothBox = modal.querySelector('[data-dsn-sync-both]');
        const submitBtn = modal.querySelector('[data-dsn-confirm-sync]');

        const syncBtnState = () => {
          const validReason = reasonInput.value.trim().length >= 5;
          submitBtn.disabled = !(confirmBox.checked && validReason);
        };
        reasonInput.addEventListener('input', syncBtnState);
        confirmBox.addEventListener('change', syncBtnState);
        syncBtnState();

        submitBtn.addEventListener('click', async () => {
          const lyDo = reasonInput.value.trim();
          if (!confirmBox.checked || lyDo.length < 5) return;
          submitBtn.disabled = true;
          try {
            const data = await request(`/phien/${encodeURIComponent(state.session.id)}/dong/${encodeURIComponent(dong.idDong)}/cap-nhat-gia-von`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                xacNhan: true,
                dongBoHaiCot: Boolean(bothBox?.checked),
                lyDo
              })
            });
            closeModal();
            state.session.selectedIds.delete(dong.idDong);
            await loadSessionPage();
            toast(`Đã cập nhật giá vốn đơn ${data.maDonHang || ht.maDonHang || ''} trên DATAGS và chuyển sang Khớp đúng.`);
          } catch (error) {
            submitBtn.disabled = false;
            toast(error.message, 'Không thể cập nhật giá vốn');
          }
        });
      }
    });
  }

  function openPaymentProposalModal() {
    const meta = state.session.meta;
    if (!meta) return;
    const tongDuyet = Number(meta.tongHop?.tongTienDuyetThanhToan || 0);
    const today = new Date().toISOString().slice(0, 10);
    const ky = meta.kyDoiSoat || today.slice(0, 7);

    openModal({
      title: 'Tạo Phiếu Thanh Toán NCC (Chờ Duyệt)',
      bodyHtml: `<p class="dsn-subtext">Phiếu được tạo ở trạng thái <strong>Chờ duyệt</strong> trong phân hệ đối soát — chưa ghi vào bảng Công nợ/Thanh toán NCC chính thức cho đến khi Admin bấm Duyệt.</p>
        <div class="dsn-grid">
          <div class="dsn-field">
            <label>Nhà cung cấp</label>
            <input type="text" class="form-input" value="${esc(meta.ncc)}" readonly>
          </div>
          <div class="dsn-field">
            <label>Số tiền đề nghị thanh toán (VNĐ)</label>
            <input type="number" class="form-input" data-dsn-pay-amount min="1" step="1" value="${tongDuyet}">
          </div>
          <div class="dsn-field">
            <label>Ngày thanh toán</label>
            <input type="date" class="form-input" data-dsn-pay-date value="${esc(today)}">
          </div>
          <div class="dsn-field">
            <label>Kỳ thanh toán (YYYY-MM)</label>
            <input type="month" class="form-input" data-dsn-pay-period value="${esc(ky)}">
          </div>
          <div class="dsn-field">
            <label>Hình thức thanh toán</label>
            <input type="text" class="form-input" data-dsn-pay-method value="Chuyển khoản" maxlength="100">
          </div>
          <div class="dsn-field">
            <label>Ghi chú phiếu thanh toán</label>
            <input type="text" class="form-input" data-dsn-pay-note value="Thanh toán NCC từ đối soát ${esc(meta.maPhien)}" maxlength="500">
          </div>
        </div>`,
      footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Hủy</button>
        <button type="button" class="btn btn-primary" data-dsn-confirm-propose><i class="fa-solid fa-file-invoice-dollar"></i> Tạo phiếu Chờ duyệt</button>`,
      onMount: modal => {
        modal.querySelector('[data-dsn-confirm-propose]').addEventListener('click', async () => {
          const soTien = Number(modal.querySelector('[data-dsn-pay-amount]').value || 0);
          const ngayThanhToan = modal.querySelector('[data-dsn-pay-date]').value;
          const kyThanhToan = modal.querySelector('[data-dsn-pay-period]').value;
          const hinhThucThanhToan = modal.querySelector('[data-dsn-pay-method]').value;
          const ghiChu = modal.querySelector('[data-dsn-pay-note]').value;
          try {
            await request(`/phien/${encodeURIComponent(state.session.id)}/de-nghi-thanh-toan`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ soTien, ngayThanhToan, kyThanhToan, hinhThucThanhToan, ghiChu })
            });
            closeModal();
            await loadSessionPage();
            toast('Đã tạo phiếu thanh toán NCC ở trạng thái Chờ duyệt.');
          } catch (error) {
            toast(error.message, 'Lỗi tạo đề nghị thanh toán');
          }
        });
      }
    });
  }

  function openPaymentApprovalModal() {
    const meta = state.session.meta;
    const dn = meta?.deNghiThanhToan;
    if (!dn) return;
    openModal({
      title: 'Admin Kiểm Tra & Duyệt Phiếu Thanh Toán NCC',
      bodyHtml: `<div class="dsn-kpi-grid" style="margin-bottom:0.5rem;">
          <div class="dsn-kpi"><span class="dsn-kpi-label">Nhà cung cấp</span><span class="dsn-kpi-val">${esc(meta.ncc)}</span></div>
          <div class="dsn-kpi"><span class="dsn-kpi-label">Số tiền thanh toán</span><span class="dsn-kpi-val" style="color:#34d399;">${money(dn.soTien)}</span></div>
          <div class="dsn-kpi"><span class="dsn-kpi-label">Ngày / Kỳ TT</span><span class="dsn-kpi-val">${esc(dn.ngayThanhToan)} · ${esc(dn.kyThanhToan)}</span></div>
        </div>
        <p class="dsn-subtext">Khi bấm <strong>Duyệt & Ghi SupplierPayment</strong>, hệ thống sẽ tạo phiếu thanh toán chính thức vào Công nợ NCC, Lợi nhuận và Google Sheet TTNCC.</p>
        <div class="dsn-field">
          <label>Lý do từ chối (nếu từ chối để sửa lại)</label>
          <input type="text" class="form-input" data-dsn-reject-reason placeholder="Nhập lý do từ chối nếu cần..." maxlength="500">
        </div>`,
      footHtml: `<button type="button" class="btn btn-secondary" data-dsn-close>Đóng</button>
        <button type="button" class="btn btn-danger" data-dsn-reject-pay><i class="fa-solid fa-ban"></i> Từ chối</button>
        <button type="button" class="btn btn-success" data-dsn-approve-pay><i class="fa-solid fa-circle-check"></i> Duyệt &amp; Ghi SupplierPayment</button>`,
      onMount: modal => {
        modal.querySelector('[data-dsn-approve-pay]').addEventListener('click', async () => {
          try {
            await request(`/phien/${encodeURIComponent(state.session.id)}/duyet-thanh-toan`, { method: 'POST' });
            closeModal();
            await loadSessionPage();
            toast('Đã duyệt và ghi nhận phiếu Thanh toán NCC thành công.');
          } catch (error) {
            toast(error.message, 'Lỗi duyệt thanh toán');
          }
        });
        modal.querySelector('[data-dsn-reject-pay]').addEventListener('click', async () => {
          const lyDoTuChoi = modal.querySelector('[data-dsn-reject-reason]').value;
          try {
            await request(`/phien/${encodeURIComponent(state.session.id)}/tu-choi-thanh-toan`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ lyDoTuChoi })
            });
            closeModal();
            await loadSessionPage();
            toast('Đã chuyển đề nghị thanh toán sang trạng thái Từ chối để chỉnh sửa lại.');
          } catch (error) {
            toast(error.message, 'Lỗi từ chối thanh toán');
          }
        });
      }
    });
  }

  function tinhTomTatPhanMuc() {
    if (!state.file.danhSachPhanMuc.length) return '';
    const tongMuc = state.file.danhSachPhanMuc.length;
    const daChon = state.file.danhSachPhanMuc.filter(m => state.file.phanMucChon.has(m.ten));
    const tongDong = daChon.reduce((s, m) => s + Number(m.soDong || 0), 0);
    return `Đang chọn ${daChon.length}/${tongMuc} phân mục · ${tongDong} dòng đơn hàng`;
  }

  function renderTopbar() {
    const buoc = state.mode === 'session' ? 3 : (state.file.base64Data ? 2 : 1);
    const stepClass = n => (state.mode === 'history' ? '' : (n < buoc ? 'is-done' : n === buoc ? 'is-active' : ''));
    const stepperHtml = state.mode === 'history' ? '' : `<div class="dsn-stepper" aria-label="Tiến trình đối soát">
      <span class="dsn-step-item ${stepClass(1)}"><span class="dsn-step-num">${buoc > 1 ? '✓' : '1'}</span>Nguồn &amp; File</span>
      <span class="dsn-step-sep">›</span>
      <span class="dsn-step-item ${stepClass(2)}"><span class="dsn-step-num">${buoc > 2 ? '✓' : '2'}</span>Ghép cặp cột</span>
      <span class="dsn-step-sep">›</span>
      <span class="dsn-step-item ${stepClass(3)}"><span class="dsn-step-num">3</span>Kết quả 4 tab</span>
    </div>`;

    return `<div class="dsn-topbar">
      <div class="dsn-topbar-left">
        <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-action="back"><i class="fa-solid fa-arrow-left"></i> Quay lại</button>
        <span class="dsn-topbar-title"><i class="fa-solid fa-scale-balanced"></i> Đối Soát NCC</span>
        <span class="dsn-readonly-pill" title="Nạp file và so sánh 4 tab hoàn toàn chỉ đọc, không làm thay đổi GSDATA nếu Admin chưa xác nhận">
          <i class="fa-solid fa-shield-halved"></i> Chỉ đọc · Admin
        </span>
        ${stepperHtml}
      </div>
      <div class="dsn-segmented" role="tablist" aria-label="Chế độ đối soát">
        <button type="button" class="dsn-seg-btn ${state.mode === 'new' ? 'is-active' : ''}" data-dsn-action="mode-new"><i class="fa-solid fa-file-arrow-up"></i> Tạo đối soát mới</button>
        <button type="button" class="dsn-seg-btn ${state.mode === 'history' ? 'is-active' : ''}" data-dsn-action="mode-history"><i class="fa-solid fa-clock-rotate-left"></i> Lịch sử phiên</button>
      </div>
    </div>`;
  }

  function renderNewSessionView() {
    const nccChoices = state.nccOptions.map(item =>
      `<option value="${esc(item.ncc)}" ${state.selectedNcc === item.ncc ? 'selected' : ''}>${esc(item.ncc)}${item.daCoMau ? ' (Đã có mẫu)' : ''}</option>`
    ).join('');

    const colOptions = selectedVal => [
      '<option value="">-- Không chọn --</option>',
      ...state.file.cacCot.map(c => `<option value="${esc(c.key)}" ${selectedVal === c.key ? 'selected' : ''}>${esc(c.label)}</option>`)
    ].join('');

    const sheetOptions = state.file.danhSachSheet.map(s =>
      `<option value="${esc(s)}" ${state.file.tenSheet === s ? 'selected' : ''}>${esc(s)}</option>`
    ).join('');

    const previewTableHtml = state.file.xemTruoc.length ? `<div class="dsn-table-wrap">
      <table class="dsn-table">
        <thead><tr><th>Dòng</th>${state.file.cacCot.map(c => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
        <tbody>${state.file.xemTruoc.slice(0, 6).map(r => `<tr><td>${r._dongSo}</td>${state.file.cacCot.map(c => `<td>${esc(r[c.key] || '')}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>
    </div>` : '';

    const aliasRowsHtml = state.template.quyDoiGoi.map((item, idx) => `<div class="dsn-mapping-row">
      <input type="text" class="form-input" data-dsn-alias-ncc="${idx}" value="${esc(item.tenGoiNcc)}" placeholder="Tên gói trên file NCC">
      <input type="text" class="form-input" data-dsn-alias-ht="${idx}" value="${esc(item.tenGoiHeThong)}" placeholder="Tên gói trên GSDATA">
      <button type="button" class="btn btn-danger dsn-btn-xs" data-dsn-remove-alias="${idx}"><i class="fa-solid fa-trash"></i></button>
    </div>`).join('');

    const fileExt = state.file.name ? String(state.file.name).split('.').pop().toUpperCase() : '';
    const tongHopLe = state.file.danhSachPhanMuc.reduce((s, m) => s + Number(m.soDong || 0), 0);

    const renderPairRow = pair => {
      const selectedCol = state.template.anhXaCot[pair.field] || '';
      const sampleText = layGiaTriMauCot(selectedCol);
      const rowCls = pair.isMoney ? 'is-money' : pair.required ? 'is-required' : '';
      const dotCls = selectedCol ? 'is-ok' : (pair.required ? 'is-miss' : '');
      return `<div class="dsn-pair-row ${rowCls}">
        <div class="dsn-pair-col">
          <div class="dsn-pair-label-row">
            <span class="dsn-pair-label-wrap">
              <span class="dsn-field-icon"><i class="fa-solid ${pair.icon}"></i></span>
              <span class="dsn-pair-label">${esc(pair.label)}</span>
              <span class="dsn-dot ${dotCls}" data-dsn-dot="${pair.field}" title="${selectedCol ? 'Đã ánh xạ cột' : 'Chưa chọn cột'}"></span>
            </span>
            <span class="dsn-sample-chip" data-dsn-sample="${pair.field}" title="${esc(sampleText)}">${sampleText ? esc(sampleText) : 'Chưa có mẫu'}</span>
          </div>
          <select class="form-select" data-dsn-map="${pair.field}">${colOptions(selectedCol)}</select>
        </div>
        <div class="dsn-pair-arrow">
          <span class="dsn-pair-arrow-circle">↔</span>
          <span class="dsn-role-pill ${pair.roleCls || ''}">${esc(pair.role)}</span>
        </div>
        <div class="dsn-pair-col">
          ${pair.gsCustom || `<div class="dsn-gs-target"><strong>${esc(pair.gsTitle)}</strong><span>${esc(pair.gsDesc)}</span></div>`}
        </div>
      </div>`;
    };

    const requiredPairs = [
      {
        field: 'mst', label: 'Mã số thuế (MST) *', icon: 'fa-fingerprint', required: true, role: 'Khóa khớp', roleCls: 'is-key',
        gsTitle: 'MST', gsDesc: 'Chuẩn hóa số, giữ nhánh (-008), tự bù số 0 đầu'
      },
      {
        field: 'goiSanPham', label: 'Gói sản phẩm *', icon: 'fa-box-open', required: true, role: 'Khóa khớp', roleCls: 'is-key',
        gsTitle: 'Gói  (chiTietSanPham.tenSanPham) + Hình Thức', gsDesc: 'Khớp trực tiếp, quy đổi hoặc ngữ nghĩa (nhóm + năm + loại)'
      },
      {
        field: 'soTien', label: 'Số tiền NCC đối chiếu *', icon: 'fa-coins', required: true, isMoney: true, role: 'So tiền', roleCls: 'is-money',
        gsCustom: `<select class="form-select" data-dsn="cotTienHeThong">
          <option value="supplierCost" ${state.template.cotTienHeThong === 'supplierCost' ? 'selected' : ''}>A. THỰC CÔNG NỢ CTY (gốc chưa trừ tạm giữ)</option>
          <option value="totalAmount" ${state.template.cotTienHeThong === 'totalAmount' ? 'selected' : ''}>B. Sau trừ tạm giữ token (ONE-CA / I-CA-GS)</option>
          <option value="chiPhiCongTy" ${state.template.cotTienHeThong === 'chiPhiCongTy' ? 'selected' : ''}>C. Thực Đóng Công Ty</option>
        </select>`
      }
    ];

    const optionalPairs = [
      {
        field: 'tenCongTy', label: 'Tên công ty / Khách hàng', icon: 'fa-building', role: 'Tham chiếu',
        gsTitle: 'Tên Công Ty  / Tên Khách Hàng', gsDesc: 'Hiển thị song song để kiểm tra nhanh'
      },
      {
        field: 'ngay', label: 'Ngày phát sinh', icon: 'fa-calendar-day', role: 'Tham chiếu',
        gsTitle: 'Ngày Đăng Ký', gsDesc: 'Ưu tiên ghép đơn gần ngày nhất khi trùng MST + Gói'
      },
      {
        field: 'hinhThuc', label: 'Hình thức', icon: 'fa-tags', role: 'Bổ trợ',
        gsTitle: 'Hình Thức', gsDesc: 'Phân biệt Đăng ký mới / Gia hạn / Cấp lại'
      },
      {
        field: 'serialCts', label: 'Serial CTS', icon: 'fa-barcode', role: 'Phân biệt',
        gsTitle: 'Serial CTS (phân biệt đơn trùng)', gsDesc: 'Phân biệt khi 1 MST có nhiều đơn cùng gói trong ngày'
      },
      {
        field: 'ghiChu', label: 'Ghi chú / Lưu ý', icon: 'fa-note-sticky', role: 'Ghi chú',
        gsTitle: 'Ghi Chú', gsDesc: 'Nhận biết dòng hủy, cấn trừ âm hoặc lưu ý từ NCC'
      }
    ];

    return `<div class="dsn-card">
        <div class="dsn-card-title"><span><span class="dsn-step-badge">1</span>Chọn NCC, Kỳ Đối Soát &amp; Tải File (.xlsx / .csv)</span></div>
        <div class="dsn-grid">
          <div class="dsn-field">
            <label>Nhà cung cấp *</label>
            <select class="form-select" data-dsn="selectNcc">
              <option value="">-- Chọn Nhà cung cấp --</option>
              ${nccChoices}
            </select>
          </div>
          <div class="dsn-field">
            <label>Kiểu kỳ đối soát</label>
            <select class="form-select" data-dsn="periodMode">
              <option value="month" ${state.periodMode === 'month' ? 'selected' : ''}>Theo Tháng / Năm</option>
              <option value="range" ${state.periodMode === 'range' ? 'selected' : ''}>Theo Khoảng Ngày</option>
            </select>
          </div>
          ${state.periodMode === 'month' ? `<div class="dsn-field">
            <label>Kỳ đối soát (Tháng/Năm) *</label>
            <input type="month" class="form-input" data-dsn="kyDoiSoat" value="${esc(state.kyDoiSoat)}">
          </div>` : `<div class="dsn-field">
            <label>Từ ngày</label>
            <input type="date" class="form-input" data-dsn="tuNgay" value="${esc(state.tuNgay)}">
          </div>
          <div class="dsn-field">
            <label>Đến ngày</label>
            <input type="date" class="form-input" data-dsn="denNgay" value="${esc(state.denNgay)}">
          </div>`}
        </div>
        <div class="dsn-dropzone" data-dsn="dropzone">
          <input type="file" accept=".xlsx,.csv" data-dsn="fileInput" hidden>
          <div class="dsn-dropzone-info">
            <span class="dsn-dropzone-icon"><i class="fa-solid fa-cloud-arrow-up"></i></span>
            <div class="dsn-dropzone-meta">
              ${state.file.name
                ? `<span class="dsn-file-ext">${esc(fileExt)}</span><strong>${esc(state.file.name)}</strong>${tongHopLe ? `<span class="dsn-file-pill">${tongHopLe} dòng hợp lệ</span>` : ''}${state.periodMode === 'range' && state.tuNgay && state.denNgay ? `<span class="dsn-file-pill">${esc(state.tuNgay)} → ${esc(state.denNgay)}</span>` : ''}`
                : '<span style="font-size:0.83rem;">Kéo thả file đối soát NCC (.xlsx, .csv — tối đa 15MB) vào đây</span>'}
            </div>
          </div>
          <span class="btn btn-secondary dsn-btn-xs">${state.file.name ? 'Đổi file' : 'Chọn file'}</span>
        </div>
        <div class="dsn-status-msg" data-dsn="uploadStatus"></div>
      </div>

      <div class="dsn-card">
        <div class="dsn-card-title">
          <span><span class="dsn-step-badge">2</span>Cấu Hình Cặp Cột &amp; Tiền Đối Chiếu (${esc(state.selectedNcc || 'Chưa chọn NCC')})</span>
          <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-action="save-template"><i class="fa-solid fa-floppy-disk"></i> Lưu mẫu NCC</button>
        </div>
        <div class="dsn-grid-3">
          <div class="dsn-field">
            <label>Sheet dữ liệu</label>
            <select class="form-select" data-dsn="tenSheet" ${state.file.danhSachSheet.length ? '' : 'disabled'}>${sheetOptions || '<option value="">-- Chưa tải file --</option>'}</select>
          </div>
          <div class="dsn-field">
            <label>Dòng chứa tiêu đề cột</label>
            <input type="number" class="form-input" data-dsn="dongTieuDe" min="1" max="50" value="${Number(state.file.dongTieuDe || 1)}">
          </div>
          <div class="dsn-field">
            <label>Sai số làm tròn cho phép (VNĐ)</label>
            <input type="number" class="form-input" data-dsn="saiSoChoPhep" min="0" step="1" value="${Number(state.template.saiSoChoPhep || 0)}">
          </div>
        </div>

        <div class="dsn-pair-board">
          <div class="dsn-pair-head">
            <div><i class="fa-solid fa-file-excel"></i> Cột trên File NCC (${esc(state.file.name || 'Chưa tải file')})</div>
            <div class="dsn-pair-head-center">So sánh</div>
            <div><i class="fa-solid fa-database"></i> Cột tương ứng trên GSDATA</div>
          </div>
          <div class="dsn-pair-group-title"><span>Trường cốt lõi (Bắt buộc)</span><span>3 cặp</span></div>
          ${requiredPairs.map(renderPairRow).join('')}
          <details class="dsn-pair-details">
            <summary class="dsn-pair-details-summary">
              <span class="dsn-pair-details-title"><i class="fa-solid fa-sliders"></i> Trường tham chiếu &amp; phân biệt đơn trùng (5 cặp tùy chọn) <span class="dsn-badge" data-dsn="optMappedCount">Đã chọn ${optionalPairs.filter(p => Boolean(state.template.anhXaCot[p.field])).length}/5</span></span>
              <span class="dsn-pair-toggle-hint"><span class="dsn-lbl-closed">Mở rộng</span><span class="dsn-lbl-open">Thu gọn</span> <i class="fa-solid fa-chevron-down dsn-pair-chevron"></i></span>
            </summary>
            ${optionalPairs.map(renderPairRow).join('')}
          </details>
        </div>

        ${state.file.danhSachPhanMuc.length ? `<div>
          <strong style="font-size:0.8rem;display:block;margin-bottom:0.4rem;">Phân mục trong file (bỏ tick mục không đối chiếu đơn hàng)</strong>
          <div class="dsn-section-chips">
            ${state.file.danhSachPhanMuc.map((m, idx) => {
              const checked = state.file.phanMucChon.has(m.ten);
              return `<label class="dsn-section-chip ${checked ? 'is-selected' : ''}">
                <input type="checkbox" data-dsn-section="${idx}" ${checked ? 'checked' : ''}>
                <span><strong>${esc(m.ten)}</strong> (${m.soDong} · ${money(m.tongTien)})</span>
              </label>`;
            }).join('')}
          </div>
        </div>` : ''}

        <details class="dsn-collapsible" ${state.template.quyDoiGoi.length ? 'open' : ''}>
          <summary>
            <span><i class="fa-solid fa-arrows-left-right"></i> Bảng quy đổi tên gói NCC ↔ GSDATA (${state.template.quyDoiGoi.length})</span>
            <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-action="add-alias"><i class="fa-solid fa-plus"></i> Thêm quy đổi</button>
          </summary>
          <div class="dsn-collapsible-body">
            <div class="dsn-mapping-list">${aliasRowsHtml || '<span class="dsn-subtext">Chưa có quy đổi tên gói. Hệ thống đã tự khớp theo nhóm/năm/loại; có thể thêm tay tại đây hoặc khi Ghép tay.</span>'}</div>
          </div>
        </details>

        ${previewTableHtml ? `<details class="dsn-collapsible">
          <summary><span><i class="fa-solid fa-table"></i> Xem trước 6 dòng đầu từ file (${esc(state.file.tenSheet)})</span><span class="dsn-subtext">Bấm để mở rộng</span></summary>
          <div class="dsn-collapsible-body">${previewTableHtml}</div>
        </details>` : ''}

        <div class="dsn-action-bar">
          <span class="dsn-action-summary" data-dsn="actionSummary">
            <i class="fa-solid fa-circle-info"></i> ${esc(tinhTomTatPhanMuc() || 'Sẵn sàng đối chiếu chỉ đọc với GSDATA')}
          </span>
          <div class="dsn-toolbar-group">
            <button type="button" class="btn btn-secondary" data-dsn-action="save-template"><i class="fa-solid fa-floppy-disk"></i> Lưu mẫu NCC</button>
            <button type="button" class="btn dsn-btn-cta" data-dsn-action="run-reconcile"><i class="fa-solid fa-magnifying-glass-chart"></i> Chạy Đối Soát (Chỉ Đọc) →</button>
          </div>
        </div>
      </div>`;
  }

  function renderHistoryView() {
    const h = state.history;
    const rowsHtml = h.items.length ? h.items.map(item => {
      const th = item.tongHop || {};
      const dn = item.deNghiThanhToan || {};
      const kyHienThi = item.kyDoiSoat || `${item.tuNgay || '...'} → ${item.denNgay || '...'}`;
      return `<tr>
        <td><strong>${esc(item.maPhien)}</strong><div class="dsn-subtext">${new Date(item.createdAt).toLocaleString('vi-VN')}</div></td>
        <td><strong>${esc(item.ncc)}</strong><div class="dsn-subtext">${esc(item.tenFileNcc || '')}</div></td>
        <td>${esc(kyHienThi)}</td>
        <td>
          <span class="dsn-badge dsn-badge-ok">Khớp: ${th.soKhopDung || 0}</span>
          <span class="dsn-badge dsn-badge-warn">Lệch: ${th.soLechTien || 0}</span>
          <span class="dsn-badge dsn-badge-danger">Thiếu: ${th.soThieuGsdata || 0}</span>
          <span class="dsn-badge dsn-badge-info">Dư: ${th.soDuGsdata || 0}</span>
        </td>
        <td class="dsn-money">${money(th.tongTienNcc)}<div class="dsn-subtext">GS: ${money(th.tongTienHeThong)}</div></td>
        <td class="dsn-money"><strong>${money(th.tongTienDuyetThanhToan)}</strong><div class="dsn-subtext">${esc(NHAN_TT_THANH_TOAN[dn.trangThai] || 'Chưa tạo')}</div></td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-primary dsn-btn-xs" data-dsn-open-session="${esc(item._id)}"><i class="fa-solid fa-folder-open"></i> Mở</button>
          <button type="button" class="btn btn-success dsn-btn-xs" data-dsn-export-session="${esc(item._id)}" data-dsn-code="${esc(item.maPhien)}"><i class="fa-solid fa-file-excel"></i></button>
          ${dn.trangThai !== 'da_duyet' ? `<button type="button" class="btn btn-danger dsn-btn-xs" data-dsn-delete-session="${esc(item._id)}" data-dsn-code="${esc(item.maPhien)}"><i class="fa-solid fa-trash"></i></button>` : ''}
        </td>
      </tr>`;
    }).join('') : '<tr><td colspan="7" class="dsn-empty">Chưa có phiên đối soát nào.</td></tr>';

    return `<div class="dsn-card">
      <div class="dsn-card-title"><span>Lịch Sử Phiên Đối Soát Nhà Cung Cấp</span></div>
      <div class="dsn-toolbar">
        <div class="dsn-toolbar-group">
          <input type="text" class="form-input" data-dsn-hist="ncc" placeholder="Lọc NCC..." value="${esc(h.ncc)}" style="width:180px;">
          <input type="month" class="form-input" data-dsn-hist="ky" value="${esc(h.kyDoiSoat)}" style="width:160px;">
          <select class="form-select" data-dsn-hist="tt" style="width:190px;">
            <option value="">-- Tất cả trạng thái TT --</option>
            <option value="chua_tao" ${h.trangThaiThanhToan === 'chua_tao' ? 'selected' : ''}>Chưa tạo TT NCC</option>
            <option value="cho_duyet" ${h.trangThaiThanhToan === 'cho_duyet' ? 'selected' : ''}>Chờ Admin duyệt TT</option>
            <option value="da_duyet" ${h.trangThaiThanhToan === 'da_duyet' ? 'selected' : ''}>Đã duyệt TT NCC</option>
            <option value="tu_choi" ${h.trangThaiThanhToan === 'tu_choi' ? 'selected' : ''}>Từ chối TT NCC</option>
          </select>
          <button type="button" class="btn btn-secondary" data-dsn-action="filter-history"><i class="fa-solid fa-filter"></i> Lọc</button>
        </div>
      </div>
      <div class="dsn-table-wrap">
        <table class="dsn-table">
          <thead><tr><th>Mã phiên</th><th>Nhà cung cấp</th><th>Kỳ</th><th>Kết quả 4 tab</th><th>Tổng tiền NCC / GS</th><th>Chốt duyệt TT</th><th>Thao tác</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="dsn-pager">
        <span>Trang ${h.page} / ${h.totalPages} · ${h.total} phiên</span>
        <div class="dsn-toolbar-group">
          <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-hist-page="prev" ${h.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-hist-page="next" ${!h.hasMore ? 'disabled' : ''}>Tiếp</button>
        </div>
      </div>
    </div>`;
  }

  function renderSessionRows(items, tab, locked) {
    if (!items.length) {
      return `<tr><td colspan="10" class="dsn-empty">Không có dòng nào trong tab này.</td></tr>`;
    }
    return items.map((dong, idx) => {
      const ncc = dong.duLieuNcc;
      const ht = dong.duLieuHeThong;
      const checked = state.session.selectedIds.has(dong.idDong) ? 'checked' : '';
      const diffCls = dong.chenhLech > 0 ? 'dsn-diff-pos' : dong.chenhLech < 0 ? 'dsn-diff-neg' : 'dsn-diff-zero';
      const statusOptions = Object.entries(NHAN_TRANG_THAI).map(([k, v]) =>
        `<option value="${k}" ${dong.trangThaiXuLy === k ? 'selected' : ''}>${v}</option>`
      ).join('');

      const nccInfoHtml = ncc ? `<strong>${esc(ncc.mstChuan || ncc.mst)}</strong>${ncc.phanMuc ? ` <span class="dsn-badge">${esc(ncc.phanMuc)}</span>` : ''}
        <div class="dsn-company-name">${esc(ncc.tenCongTy || '--')}</div>
        <div class="dsn-pkg-pill is-ncc"><i class="fa-solid fa-box"></i><span>${esc(ncc.goiSanPham || '--')}</span></div>
        ${ncc.ngay ? `<div class="dsn-meta-line"><span><i class="fa-regular fa-calendar"></i> ${esc(ncc.ngay)}</span></div>` : ''}
        ${ncc.serialCts ? `<div class="dsn-subtext" style="margin-top:0.2rem;">Serial: <code>${esc(ncc.serialCts)}</code></div>` : ''}
        ${ncc.ghiChu ? `<div class="dsn-subtext" style="color:#d97706;margin-top:0.18rem;">Lưu ý: ${esc(ncc.ghiChu)}</div>` : ''}` : '<span class="dsn-subtext">Không có trên file NCC</span>';

      const htMetaParts = [ht?.ngayDangKy, ht?.tinhTrang].filter(Boolean).map(v => esc(v));
      const htInfoHtml = ht ? `<strong>${esc(ht.maDonHang || '--')}</strong> ${dong.tuKyTruoc ? '<span class="dsn-badge dsn-badge-info">Từ kỳ trước</span>' : ''} ${dong.laGhepTay ? '<span class="dsn-badge dsn-badge-warn">Ghép tay</span>' : ''}
        <div class="dsn-company-name">${esc(ht.tenCongTy || '--')} <span class="dsn-subtext">(${esc(ht.mstChuan || ht.mst)})</span></div>
        <div class="dsn-pkg-pill is-gs"><i class="fa-solid fa-cube"></i><span>${esc(ht.goiSanPham || '--')}</span></div>
        ${htMetaParts.length ? `<div class="dsn-meta-line">${htMetaParts.join(' · ')}</div>` : ''}` : '<span class="dsn-subtext">Chưa có trên GSDATA kỳ này</span>';

      const goiYHtml = tab === 'thieu_gsdata' && Array.isArray(dong.goiYHeThong) && dong.goiYHeThong.length
        ? `<div class="dsn-suggest-box">${dong.goiYHeThong.map(g => `<div class="dsn-suggest-item">
            <div><strong>${esc(g.maDonHang)}</strong> · ${esc(g.lyDo)}</div>
            <div class="dsn-pkg-pill is-gs" style="margin-top:0.2rem;"><i class="fa-solid fa-cube"></i><span>${esc(g.goiSanPham)}</span></div>
            <div class="dsn-meta-line">${esc(g.ngayDangKy)} · ${money(g.soTien)}</div>
            <button type="button" class="btn btn-secondary dsn-btn-xs" style="margin-top:0.25rem;" data-dsn-open-order="${esc(g.orderId)}">Mở đơn gợi ý</button>
          </div>`).join('')}</div>`
        : '';

      const checkBadge = ht
        ? (ht.quocAnCheck || dong.daTickQuocAnCheck ? '<span class="dsn-badge dsn-badge-ok">Đã check</span>' : '<span class="dsn-badge">Chưa check</span>')
        : '--';

      const actions = [];
      if (ht?.orderId) {
        actions.push(`<button type="button" class="btn btn-secondary dsn-icon-btn" title="Mở chi tiết đơn GSDATA" aria-label="Mở chi tiết đơn GSDATA" data-dsn-open-order="${esc(ht.orderId)}"><i class="fa-solid fa-up-right-from-square"></i></button>`);
      }
      if (tab === 'lech_tien' && !locked && ht?.orderId && ncc && Number(ncc.soTien) >= 0) {
        actions.push(`<button type="button" class="btn btn-primary dsn-icon-btn" title="Cập nhật giá vốn DATAGS theo NCC" aria-label="Cập nhật giá vốn DATAGS theo NCC" data-dsn-sync-cost="${idx}"><i class="fa-solid fa-pen-to-square"></i></button>`);
      }
      if (tab === 'thieu_gsdata') {
        actions.push(`<button type="button" class="btn btn-primary dsn-icon-btn" title="Thêm đơn hàng nhanh" aria-label="Thêm đơn hàng nhanh" data-dsn-quick-add="${idx}"><i class="fa-solid fa-plus"></i></button>`);
        if (!locked) actions.push(`<button type="button" class="btn btn-secondary dsn-icon-btn" title="Ghép tay với đơn GSDATA" aria-label="Ghép tay với đơn GSDATA" data-dsn-manual-match="${idx}"><i class="fa-solid fa-link"></i></button>`);
      }
      if (tab === 'du_gsdata') {
        if (!locked) {
          actions.push(`<button type="button" class="btn btn-primary dsn-icon-btn" title="Chuyển tháng sau" aria-label="Chuyển tháng sau" data-dsn-carry-one="${esc(dong.idDong)}"><i class="fa-solid fa-forward"></i></button>`);
          actions.push(`<button type="button" class="btn btn-secondary dsn-icon-btn" title="Ghép tay với đơn GSDATA" aria-label="Ghép tay với đơn GSDATA" data-dsn-manual-match="${idx}"><i class="fa-solid fa-link"></i></button>`);
        }
      }

      return `<tr>
        <td style="text-align:center;"><input type="checkbox" data-dsn-select-row="${esc(dong.idDong)}" ${checked}></td>
        <td class="dsn-col-info">${nccInfoHtml}</td>
        <td class="dsn-col-info">${htInfoHtml}${goiYHtml}</td>
        <td class="dsn-money">${ncc ? money(ncc.soTien) : '--'}</td>
        <td class="dsn-money">${ht ? money(ht.soTienSoSanh) : '--'}</td>
        <td class="dsn-money ${diffCls}">${money(dong.chenhLech)}</td>
        <td style="text-align:center;">${checkBadge}</td>
        <td>
          <select class="form-select dsn-status-select" data-dsn-row-status="${esc(dong.idDong)}" data-status="${esc(dong.trangThaiXuLy || 'chua_xu_ly')}" title="${esc(NHAN_TRANG_THAI[dong.trangThaiXuLy] || '')}" ${locked ? 'disabled' : ''}>${statusOptions}</select>
          ${dong.chuyenSangKy ? `<div class="dsn-subtext">→ Kỳ ${esc(dong.chuyenSangKy)}</div>` : ''}
        </td>
        <td>
          <input type="number" class="form-input" data-dsn-row-pay="${esc(dong.idDong)}" step="1" value="${Number(dong.soTienDuyetThanhToan || 0)}" ${locked ? 'disabled' : ''} style="width:112px;text-align:right;font-size:0.78rem;padding:0.28rem;">
          <input type="text" class="form-input" data-dsn-row-note="${esc(dong.idDong)}" value="${esc(dong.ghiChuXuLy || '')}" placeholder="Ghi chú xử lý..." ${locked ? 'disabled' : ''} style="width:132px;margin-top:0.22rem;font-size:0.76rem;padding:0.26rem;">
        </td>
        <td><div class="dsn-row-actions">${actions.join('')}</div></td>
      </tr>`;
    }).join('');
  }

  function renderSessionView() {
    const meta = state.session.meta;
    if (!meta) return '<div class="dsn-card"><div class="dsn-empty">Đang tải phiên đối soát...</div></div>';
    const th = meta.tongHop || {};
    const dn = meta.deNghiThanhToan || {};
    const locked = dn.trangThai === 'da_duyet';
    const tab = state.session.tab;
    const kyHienThi = meta.kyDoiSoat || `${meta.tuNgay || '...'} → ${meta.denNgay || '...'}`;

    const paymentButtons = [];
    if (dn.trangThai === 'chua_tao' || dn.trangThai === 'tu_choi') {
      paymentButtons.push(`<button type="button" class="btn btn-primary" data-dsn-action="propose-payment"><i class="fa-solid fa-file-invoice-dollar"></i> Tạo phiếu TT NCC (Chờ duyệt)</button>`);
    } else if (dn.trangThai === 'cho_duyet') {
      paymentButtons.push(`<button type="button" class="btn btn-success" data-dsn-action="review-payment"><i class="fa-solid fa-circle-check"></i> Kiểm tra &amp; Duyệt TT NCC</button>`);
      paymentButtons.push(`<button type="button" class="btn btn-secondary" data-dsn-action="propose-payment"><i class="fa-solid fa-pen"></i> Sửa đề nghị TT</button>`);
    }

    const tabsMeta = [
      { id: 'khop_dung', label: '1. Khớp đúng', count: th.soKhopDung || 0, cls: 'dsn-badge-ok' },
      { id: 'lech_tien', label: '2. Lệch tiền', count: th.soLechTien || 0, cls: 'dsn-badge-warn' },
      { id: 'thieu_gsdata', label: '3. Thiếu trên GSDATA', count: th.soThieuGsdata || 0, cls: 'dsn-badge-danger' },
      { id: 'du_gsdata', label: '4. Dư trên GSDATA', count: th.soDuGsdata || 0, cls: 'dsn-badge-info' }
    ];

    const statusFilterOptions = Object.entries(NHAN_TRANG_THAI).map(([k, v]) =>
      `<option value="${k}" ${state.session.trangThaiXuLy === k ? 'selected' : ''}>${v}</option>`
    ).join('');

    const allOnPageSelected = state.session.items.length > 0 && state.session.items.every(d => state.session.selectedIds.has(d.idDong));

    const boQuaHtml = Array.isArray(meta.thongKePhanMucBoQua) && meta.thongKePhanMucBoQua.length
      ? `<div class="dsn-subtext" style="padding:0.4rem 0.75rem;border:1px solid var(--border-color,rgba(148,163,184,0.22));border-radius:8px;">
          <strong>Phân mục tách riêng:</strong> ${meta.thongKePhanMucBoQua.map(m => `${esc(m.ten)} (${m.soDong} dòng · ${money(m.tongTien)})`).join(' · ')}
        </div>`
      : '';

    return `<div class="dsn-summary-bar">
        <span><strong>${esc(meta.maPhien)}</strong> · ${esc(meta.ncc)} · Kỳ ${esc(kyHienThi)}</span>
        <span>So sánh: <strong>${esc(NHAN_COT_TIEN[meta.cotTienHeThong] || meta.cotTienHeThong)}</strong> (sai số ±${money(meta.saiSoChoPhep)})</span>
      </div>
      ${boQuaHtml}

      <div class="dsn-kpi-grid">
        <div class="dsn-kpi">
          <span class="dsn-kpi-icon"><i class="fa-solid fa-layer-group"></i></span>
          <div class="dsn-kpi-body">
            <span class="dsn-kpi-label">Số dòng đối chiếu</span>
            <span class="dsn-kpi-val">NCC: ${th.tongDongNcc || 0} / GS: ${th.tongDongHeThong || 0}</span>
            <span class="dsn-kpi-sub">File: ${esc(meta.tenFileNcc || '--')}</span>
          </div>
        </div>
        <div class="dsn-kpi">
          <span class="dsn-kpi-icon is-blue"><i class="fa-solid fa-file-invoice-dollar"></i></span>
          <div class="dsn-kpi-body">
            <span class="dsn-kpi-label">Tổng tiền File NCC</span>
            <span class="dsn-kpi-val" style="color:#0284c7;">${money(th.tongTienNcc)}</span>
            <span class="dsn-kpi-sub">Tổng tiền GSDATA: ${money(th.tongTienHeThong)}</span>
          </div>
        </div>
        <div class="dsn-kpi">
          <span class="dsn-kpi-icon is-amber"><i class="fa-solid fa-scale-unbalanced"></i></span>
          <div class="dsn-kpi-body">
            <span class="dsn-kpi-label">Chênh lệch (NCC − GSDATA)</span>
            <span class="dsn-kpi-val ${th.tongChenhLech === 0 ? 'dsn-diff-zero' : 'dsn-diff-pos'}">${money(th.tongChenhLech)}</span>
            <span class="dsn-kpi-sub">Khớp ${th.soKhopDung || 0} · Lệch ${th.soLechTien || 0} · Thiếu ${th.soThieuGsdata || 0} · Dư ${th.soDuGsdata || 0}</span>
          </div>
        </div>
        <div class="dsn-kpi">
          <span class="dsn-kpi-icon is-green"><i class="fa-solid fa-circle-check"></i></span>
          <div class="dsn-kpi-body">
            <span class="dsn-kpi-label">Tổng tiền chốt duyệt TT</span>
            <span class="dsn-kpi-val" style="color:#059669;">${money(th.tongTienDuyetThanhToan)}</span>
            <span class="dsn-kpi-sub">${esc(NHAN_TT_THANH_TOAN[dn.trangThai] || 'Chưa tạo')}${dn.lyDoTuChoi ? ` (${esc(dn.lyDoTuChoi)})` : ''}</span>
          </div>
        </div>
      </div>

      <div class="dsn-card">
        <div class="dsn-toolbar">
          <div class="dsn-toolbar-group">
            ${!locked ? `<button type="button" class="btn btn-secondary" data-dsn-action="rerun"><i class="fa-solid fa-rotate"></i> Đối soát lại với GSDATA mới nhất</button>` : ''}
            <button type="button" class="btn btn-success" data-dsn-action="export-current"><i class="fa-solid fa-file-excel"></i> Xuất Excel 4 tab</button>
          </div>
          <div class="dsn-toolbar-group">
            ${paymentButtons.join('')}
          </div>
        </div>

        <div class="dsn-tabs" role="tablist">
          ${tabsMeta.map(t => `<button type="button" class="dsn-tab ${tab === t.id ? 'is-active' : ''}" data-dsn-tab="${t.id}">
            <span>${t.label}</span><span class="dsn-badge ${t.cls}">${t.count}</span>
          </button>`).join('')}
        </div>

        <div class="dsn-toolbar">
          <div class="dsn-toolbar-group">
            <input type="search" class="form-input" data-dsn="sessionSearch" value="${esc(state.session.q)}" placeholder="Tìm MST, mã đơn, công ty, gói..." style="width:250px;">
            <select class="form-select" data-dsn="sessionStatusFilter" style="width:190px;">
              <option value="">-- Tất cả trạng thái xử lý --</option>
              ${statusFilterOptions}
            </select>
          </div>
          <div class="dsn-toolbar-group">
            ${(tab === 'khop_dung' || tab === 'lech_tien') ? `<button type="button" class="btn btn-primary dsn-btn-xs" data-dsn-action="tick-check"><i class="fa-solid fa-check-double"></i> Tick Quốc An Check (${state.session.selectedIds.size})</button>` : ''}
            ${tab === 'du_gsdata' && !locked ? `<button type="button" class="btn btn-primary dsn-btn-xs" data-dsn-action="carry-selected"><i class="fa-solid fa-forward"></i> Chuyển tháng sau (${state.session.selectedIds.size})</button>` : ''}
          </div>
        </div>

        <div class="dsn-table-wrap">
          <table class="dsn-table dsn-session-table">
            <thead>
              <tr>
                <th class="dsn-col-fit" style="width:34px;text-align:center;"><input type="checkbox" data-dsn="selectAllPage" ${allOnPageSelected ? 'checked' : ''}></th>
                <th class="dsn-col-info">Thông tin File NCC</th>
                <th class="dsn-col-info">Đơn hàng GSDATA / Gợi ý</th>
                <th class="dsn-money dsn-col-fit">Tiền NCC</th>
                <th class="dsn-money dsn-col-fit">Tiền GSDATA</th>
                <th class="dsn-money dsn-col-fit">Chênh lệch</th>
                <th class="dsn-col-fit" style="text-align:center;">Quốc An Check</th>
                <th class="dsn-col-fit">Trạng thái</th>
                <th class="dsn-col-fit">Chốt duyệt TT &amp; Ghi chú</th>
                <th class="dsn-col-fit" style="text-align:center;">Thao tác</th>
              </tr>
            </thead>
            <tbody>${renderSessionRows(state.session.items, tab, locked)}</tbody>
          </table>
        </div>

        <div class="dsn-pager">
          <span>Trang ${state.session.page} / ${state.session.totalPages} · ${state.session.total} dòng trong tab</span>
          <div class="dsn-toolbar-group">
            <label>Số dòng/trang
              <select class="form-select" data-dsn="sessionLimit" style="width:auto;display:inline-block;margin-left:0.35rem;">
                ${[20, 50, 100].map(n => `<option value="${n}" ${state.session.limit === n ? 'selected' : ''}>${n}</option>`).join('')}
              </select>
            </label>
            <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-sess-page="prev" ${state.session.page <= 1 ? 'disabled' : ''}>Trước</button>
            <button type="button" class="btn btn-secondary dsn-btn-xs" data-dsn-sess-page="next" ${!state.session.hasMore ? 'disabled' : ''}>Tiếp</button>
          </div>
        </div>
      </div>`;
  }

  function bindEvents() {
    const root = state.host;
    if (!root) return;

    root.querySelector('[data-dsn-action="back"]')?.addEventListener('click', () => {
      if (typeof state.onBack === 'function') state.onBack();
    });
    root.querySelector('[data-dsn-action="mode-new"]')?.addEventListener('click', () => {
      state.mode = 'new';
      renderScreen();
    });
    root.querySelector('[data-dsn-action="mode-history"]')?.addEventListener('click', () => {
      state.mode = 'history';
      loadHistory(1);
    });

    if (state.mode === 'new') {
      root.querySelector('[data-dsn="selectNcc"]')?.addEventListener('change', e => {
        state.selectedNcc = e.target.value;
        loadTemplateForNcc(state.selectedNcc);
      });
      root.querySelector('[data-dsn="periodMode"]')?.addEventListener('change', e => {
        state.periodMode = e.target.value;
        renderScreen();
      });
      root.querySelector('[data-dsn="kyDoiSoat"]')?.addEventListener('change', e => {
        state.kyDoiSoat = e.target.value;
      });
      root.querySelector('[data-dsn="tuNgay"]')?.addEventListener('change', e => {
        state.tuNgay = e.target.value;
      });
      root.querySelector('[data-dsn="denNgay"]')?.addEventListener('change', e => {
        state.denNgay = e.target.value;
      });

      const dropzone = root.querySelector('[data-dsn="dropzone"]');
      const fileInput = root.querySelector('[data-dsn="fileInput"]');
      if (dropzone && fileInput) {
        dropzone.addEventListener('click', () => fileInput.click());
        dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
        dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
        dropzone.addEventListener('drop', e => {
          e.preventDefault();
          dropzone.classList.remove('is-dragover');
          const file = e.dataTransfer?.files?.[0];
          if (file) handleFileSelect(file);
        });
        fileInput.addEventListener('change', e => {
          const file = e.target.files?.[0];
          if (file) handleFileSelect(file);
        });
      }

      root.querySelector('[data-dsn="tenSheet"]')?.addEventListener('change', e => {
        state.file.tenSheet = e.target.value;
        previewUploadedFile(false);
      });
      root.querySelector('[data-dsn="dongTieuDe"]')?.addEventListener('change', e => {
        state.file.dongTieuDe = Math.max(1, Math.min(50, Number.parseInt(e.target.value, 10) || 1));
        previewUploadedFile(false);
      });
      root.querySelectorAll('[data-dsn-section]').forEach(cb => {
        cb.addEventListener('change', e => {
          const item = state.file.danhSachPhanMuc[Number(e.target.dataset.dsnSection)];
          if (!item) return;
          if (e.target.checked) state.file.phanMucChon.add(item.ten);
          else state.file.phanMucChon.delete(item.ten);
          e.target.closest('.dsn-section-chip')?.classList.toggle('is-selected', e.target.checked);
          const summaryEl = root.querySelector('[data-dsn="actionSummary"]');
          if (summaryEl) {
            summaryEl.innerHTML = `<i class="fa-solid fa-circle-info"></i> ${esc(tinhTomTatPhanMuc() || 'Sẵn sàng đối chiếu chỉ đọc với GSDATA')}`;
          }
        });
      });
      root.querySelector('[data-dsn="cotTienHeThong"]')?.addEventListener('change', e => {
        state.template.cotTienHeThong = e.target.value;
      });
      root.querySelector('[data-dsn="saiSoChoPhep"]')?.addEventListener('change', e => {
        state.template.saiSoChoPhep = Math.max(0, Number(e.target.value) || 0);
      });
      root.querySelectorAll('[data-dsn-map]').forEach(sel => {
        sel.addEventListener('change', e => {
          const field = e.target.dataset.dsnMap;
          const colKey = e.target.value;
          state.template.anhXaCot[field] = colKey;
          const sampleEl = root.querySelector(`[data-dsn-sample="${field}"]`);
          if (sampleEl) {
            const sampleText = layGiaTriMauCot(colKey);
            sampleEl.textContent = sampleText || 'Chưa có mẫu';
            sampleEl.title = sampleText || '';
          }
          const dotEl = root.querySelector(`[data-dsn-dot="${field}"]`);
          if (dotEl) {
            const batBuoc = ['mst', 'goiSanPham', 'soTien'].includes(field);
            dotEl.className = `dsn-dot ${colKey ? 'is-ok' : (batBuoc ? 'is-miss' : '')}`;
            dotEl.title = colKey ? 'Đã ánh xạ cột' : 'Chưa chọn cột';
          }
          const optCountEl = root.querySelector('[data-dsn="optMappedCount"]');
          if (optCountEl) {
            const optFields = ['tenCongTy', 'ngay', 'hinhThuc', 'serialCts', 'ghiChu'];
            const dem = optFields.filter(f => Boolean(state.template.anhXaCot[f])).length;
            optCountEl.textContent = `Đã chọn ${dem}/5`;
          }
        });
      });

      root.querySelector('[data-dsn-action="add-alias"]')?.addEventListener('click', e => {
        e.preventDefault();
        e.stopPropagation();
        state.template.quyDoiGoi.push({ tenGoiNcc: '', tenGoiHeThong: '' });
        renderScreen();
      });
      root.querySelectorAll('[data-dsn-alias-ncc]').forEach(inp => {
        inp.addEventListener('input', e => {
          const idx = Number(e.target.dataset.dsnAliasNcc);
          if (state.template.quyDoiGoi[idx]) state.template.quyDoiGoi[idx].tenGoiNcc = e.target.value;
        });
      });
      root.querySelectorAll('[data-dsn-alias-ht]').forEach(inp => {
        inp.addEventListener('input', e => {
          const idx = Number(e.target.dataset.dsnAliasHt);
          if (state.template.quyDoiGoi[idx]) state.template.quyDoiGoi[idx].tenGoiHeThong = e.target.value;
        });
      });
      root.querySelectorAll('[data-dsn-remove-alias]').forEach(btn => {
        btn.addEventListener('click', e => {
          const idx = Number(e.currentTarget.dataset.dsnRemoveAlias);
          state.template.quyDoiGoi.splice(idx, 1);
          renderScreen();
        });
      });

      root.querySelectorAll('[data-dsn-action="save-template"]').forEach(btn => btn.addEventListener('click', saveTemplate));
      root.querySelector('[data-dsn-action="run-reconcile"]')?.addEventListener('click', runReconciliation);
    }

    if (state.mode === 'history') {
      root.querySelector('[data-dsn-action="filter-history"]')?.addEventListener('click', () => {
        state.history.ncc = root.querySelector('[data-dsn-hist="ncc"]').value.trim();
        state.history.kyDoiSoat = root.querySelector('[data-dsn-hist="ky"]').value;
        state.history.trangThaiThanhToan = root.querySelector('[data-dsn-hist="tt"]').value;
        loadHistory(1);
      });
      root.querySelectorAll('[data-dsn-open-session]').forEach(btn => {
        btn.addEventListener('click', () => openSession(btn.dataset.dsnOpenSession));
      });
      root.querySelectorAll('[data-dsn-export-session]').forEach(btn => {
        btn.addEventListener('click', () => exportSessionExcel(btn.dataset.dsnExportSession, btn.dataset.dsnCode));
      });
      root.querySelectorAll('[data-dsn-delete-session]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const code = btn.dataset.dsnCode || '';
          if (!window.confirm(`Bạn chắc chắn muốn xóa phiên đối soát ${code}?`)) return;
          try {
            await request(`/phien/${encodeURIComponent(btn.dataset.dsnDeleteSession)}`, { method: 'DELETE' });
            loadHistory(state.history.page);
          } catch (error) {
            toast(error.message, 'Không thể xóa phiên');
          }
        });
      });
      root.querySelector('[data-dsn-hist-page="prev"]')?.addEventListener('click', () => loadHistory(state.history.page - 1));
      root.querySelector('[data-dsn-hist-page="next"]')?.addEventListener('click', () => loadHistory(state.history.page + 1));
    }

    if (state.mode === 'session') {
      root.querySelectorAll('[data-dsn-tab]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.session.tab = btn.dataset.dsnTab;
          state.session.selectedIds.clear();
          loadSessionPage(1);
        });
      });
      root.querySelector('[data-dsn="sessionSearch"]')?.addEventListener('input', e => {
        clearTimeout(state.session.searchTimer);
        state.session.q = e.target.value.trim();
        state.session.searchTimer = setTimeout(() => loadSessionPage(1), 350);
      });
      root.querySelector('[data-dsn="sessionStatusFilter"]')?.addEventListener('change', e => {
        state.session.trangThaiXuLy = e.target.value;
        loadSessionPage(1);
      });
      root.querySelector('[data-dsn="sessionLimit"]')?.addEventListener('change', e => {
        state.session.limit = Number(e.target.value) || 50;
        loadSessionPage(1);
      });
      root.querySelector('[data-dsn-sess-page="prev"]')?.addEventListener('click', () => loadSessionPage(state.session.page - 1));
      root.querySelector('[data-dsn-sess-page="next"]')?.addEventListener('click', () => loadSessionPage(state.session.page + 1));

      root.querySelector('[data-dsn="selectAllPage"]')?.addEventListener('change', e => {
        state.session.items.forEach(d => {
          if (e.target.checked) state.session.selectedIds.add(d.idDong);
          else state.session.selectedIds.delete(d.idDong);
        });
        renderScreen();
      });
      root.querySelectorAll('[data-dsn-select-row]').forEach(cb => {
        cb.addEventListener('change', e => {
          const id = e.target.dataset.dsnSelectRow;
          if (e.target.checked) state.session.selectedIds.add(id);
          else state.session.selectedIds.delete(id);
          renderScreen();
        });
      });

      root.querySelector('[data-dsn-action="rerun"]')?.addEventListener('click', rerunSession);
      root.querySelector('[data-dsn-action="export-current"]')?.addEventListener('click', () => exportSessionExcel());
      root.querySelector('[data-dsn-action="tick-check"]')?.addEventListener('click', tickQuocAnCheckSelected);
      root.querySelector('[data-dsn-action="carry-selected"]')?.addEventListener('click', () => openCarryForwardModal([...state.session.selectedIds]));
      root.querySelector('[data-dsn-action="propose-payment"]')?.addEventListener('click', openPaymentProposalModal);
      root.querySelector('[data-dsn-action="review-payment"]')?.addEventListener('click', openPaymentApprovalModal);

      root.querySelectorAll('[data-dsn-row-status]').forEach(sel => {
        sel.addEventListener('change', e => updateRowDecision(e.target.dataset.dsnRowStatus, { trangThaiXuLy: e.target.value }));
      });
      root.querySelectorAll('[data-dsn-row-pay]').forEach(inp => {
        inp.addEventListener('change', e => updateRowDecision(e.target.dataset.dsnRowPay, { soTienDuyetThanhToan: Number(e.target.value || 0) }));
      });
      root.querySelectorAll('[data-dsn-row-note]').forEach(inp => {
        inp.addEventListener('change', e => updateRowDecision(e.target.dataset.dsnRowNote, { ghiChuXuLy: e.target.value }));
      });

      root.querySelectorAll('[data-dsn-open-order]').forEach(btn => {
        btn.addEventListener('click', () => openOrderDetail(btn.dataset.dsnOpenOrder));
      });
      root.querySelectorAll('[data-dsn-sync-cost]').forEach(btn => {
        btn.addEventListener('click', () => {
          const row = state.session.items[Number(btn.dataset.dsnSyncCost)];
          if (row) openSyncCostModal(row);
        });
      });
      root.querySelectorAll('[data-dsn-quick-add]').forEach(btn => {
        btn.addEventListener('click', () => {
          const row = state.session.items[Number(btn.dataset.dsnQuickAdd)];
          if (row) openQuickAddOrder(row);
        });
      });
      root.querySelectorAll('[data-dsn-manual-match]').forEach(btn => {
        btn.addEventListener('click', () => {
          const row = state.session.items[Number(btn.dataset.dsnManualMatch)];
          if (row) openManualMatchModal(row);
        });
      });
      root.querySelectorAll('[data-dsn-carry-one]').forEach(btn => {
        btn.addEventListener('click', () => openCarryForwardModal([btn.dataset.dsnCarryOne]));
      });
    }
  }

  function renderScreen() {
    if (!state.host) return;
    let body = '';
    if (state.mode === 'new') body = renderNewSessionView();
    else if (state.mode === 'history') body = renderHistoryView();
    else body = renderSessionView();

    state.host.innerHTML = `<section class="dsn-wrap">${renderTopbar()}${body}</section>`;
    bindEvents();
  }

  window.DoiSoatNcc = {
    async render(container, options = {}) {
      injectStyles();
      state.host = container;
      state.onBack = typeof options.onBack === 'function' ? options.onBack : null;
      state.mode = options.mode === 'history' ? 'history' : 'new';

      if (options.year && options.year !== 'ALL' && options.month && options.month !== 'ALL') {
        state.periodMode = 'month';
        state.kyDoiSoat = `${options.year}-${String(Number(options.month)).padStart(2, '0')}`;
      } else if (options.fromDate || options.toDate) {
        state.periodMode = 'range';
        state.tuNgay = options.fromDate || '';
        state.denNgay = options.toDate || '';
      } else if (!state.kyDoiSoat) {
        state.kyDoiSoat = currentMonthDefault();
      }

      if (options.ncc) state.selectedNcc = options.ncc;

      renderScreen();
      await loadNccOptions();
      if (state.selectedNcc) {
        await loadTemplateForNcc(state.selectedNcc);
      } else {
        renderScreen();
      }
      if (state.mode === 'history') {
        await loadHistory(1);
      }
    }
  };
})();
