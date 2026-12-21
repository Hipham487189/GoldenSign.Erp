(function () {
  const history = [];
  let pendingAttachment = null; // { name, mimeType, dataUrl, uncExtracted }
  let actionSeq = 0;
  const pendingActions = new Map();

  const ACTION_META = {
    create_order: { label: 'Nhập đơn hàng mới', icon: 'fa-solid fa-cart-plus' },
    update_order: { label: 'Chỉnh sửa đơn hàng', icon: 'fa-solid fa-pen-to-square' },
    upload_unc: { label: 'Cập nhật phiếu UNC', icon: 'fa-solid fa-file-invoice-dollar' },
    create_hoso: { label: 'Tạo hồ sơ nộp', icon: 'fa-solid fa-folder-plus' },
    advance_hoso: { label: 'Chuyển bước hồ sơ', icon: 'fa-solid fa-share-nodes' },
    create_giao_nhan: { label: 'Tạo phiếu giao nhận', icon: 'fa-solid fa-truck-fast' },
    advance_giao_nhan: { label: 'Cập nhật giao nhận', icon: 'fa-solid fa-truck-ramp-box' },
    create_invoice: { label: 'Xuất hóa đơn', icon: 'fa-solid fa-file-invoice' },
    create_task: { label: 'Tạo công việc', icon: 'fa-solid fa-list-check' },
    create_lich_admin: { label: 'Thêm Lịch Admin', icon: 'fa-solid fa-calendar-plus' }
  };

  const TEMPLATES = {
    create_order: 'Nhập đơn mới: Khách hàng [Tên KH], SĐT [SĐT], Công ty [Tên công ty], MST [MST], NCC [VIETTEL/VINA/BKAV...], Gói [Tên gói], Thành tiền [Số tiền].',
    update_order: 'Sửa đơn [Mã đơn DH...]: đổi [trường cần sửa] thành [giá trị mới].',
    upload_unc: 'Up UNC cho đơn [Mã đơn DH...] (hãy đính kèm ảnh/PDF UNC bằng nút kẹp ghim hoặc Ctrl+V).',
    create_hoso: 'Nộp hồ sơ cho MST [MST], Công ty [Tên công ty], loại [Chữ ký số/Hóa đơn...], NCC [NCC].',
    create_giao_nhan: 'Tạo giao nhận cho khách [Tên KH], SĐT [SĐT], địa chỉ nhận [Địa chỉ], nội dung [Bàn giao token/hồ sơ...].',
    create_invoice: 'Xuất hóa đơn cho đơn [Mã đơn DH... hoặc MST].',
    create_lich_admin: 'Thêm lịch ngày [DD/MM/YYYY hoặc ngày mai] lúc [HH:mm]: [Tiêu đề lịch], địa điểm [Phòng họp/Meet], nhắc trước [15 phút/1 giờ].'
  };

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, ch => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[ch]));
  }

  function baseUrl() {
    return window.API_BASE_URL || '';
  }

  function getCurrentUser() {
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return window.currentUser || null;
  }

  function isAdminUser() {
    const u = getCurrentUser();
    return Boolean(u && (u.role?.name === 'Admin' || u.isSuperAdmin));
  }

  function getDefaultRegistrarName() {
    const u = getCurrentUser();
    return String(u?.employee?.name || u?.employeeId?.name || u?.name || u?.username || '').trim();
  }

  const registrarStates = new Map();

  async function loadRegistrars(cardId, q = '', force = false) {
    const select = document.getElementById(`${cardId}-registrar`);
    const statusEl = document.getElementById(`${cardId}-registrar-status`);
    if (!select) return;

    const state = registrarStates.get(cardId) || { loaded: false, reqSeq: 0, timer: null };
    if (state.loaded && !force) return;

    const seq = ++state.reqSeq;
    registrarStates.set(cardId, state);
    if (statusEl) statusEl.textContent = 'Đang tải danh sách nhân viên...';

    try {
      const params = new URLSearchParams({ page: '1' });
      if (q) params.set('q', q);
      const resp = await fetch(`${baseUrl()}/api/orders/nhan-vien-dang-ky?${params.toString()}`);
      const res = await resp.json().catch(() => ({}));
      if (seq !== (registrarStates.get(cardId)?.reqSeq)) return;
      if (!resp.ok || !res.success) throw new Error(res.message || 'Không thể tải danh sách nhân viên.');

      const items = Array.isArray(res.data?.items) ? res.data.items : [];
      const currentVal = select.value;
      const options = ['<option value="">-- Chọn Người Đăng Ký --</option>'];
      const seen = new Set();

      items.forEach(item => {
        const name = String(item?.name || '').trim();
        if (!name || seen.has(name)) return;
        seen.add(name);
        options.push(`<option value="${esc(name)}"${name === currentVal ? ' selected' : ''}>${esc(name)}</option>`);
      });

      if (currentVal && !seen.has(currentVal)) {
        options.splice(1, 0, `<option value="${esc(currentVal)}" selected>${esc(currentVal)}</option>`);
      }

      select.innerHTML = options.join('');
      state.loaded = true;
      registrarStates.set(cardId, state);
      if (statusEl) {
        statusEl.textContent = items.length ? '' : 'Không tìm thấy nhân viên phù hợp.';
      }
    } catch (err) {
      if (seq !== (registrarStates.get(cardId)?.reqSeq)) return;
      if (statusEl) statusEl.textContent = err.message || 'Không thể tải danh sách nhân viên.';
    }
  }

  function onRegistrarSearch(cardId, value) {
    const state = registrarStates.get(cardId) || { loaded: false, reqSeq: 0, timer: null };
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      loadRegistrars(cardId, String(value || '').trim(), true);
    }, 350);
    registrarStates.set(cardId, state);
  }

  function todayVn() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  function todayIso() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  async function safeGetJson(url) {
    try {
      const resp = await fetch(url);
      if (!resp.ok) return null;
      return await resp.json();
    } catch (_) {
      return null;
    }
  }

  function extractLookupTerm(message) {
    const text = String(message || '');
    const orderCode = text.match(/DH-?\d{4}-\d{4,6}/i)?.[0];
    if (orderCode) return orderCode;
    const hoSoCode = text.match(/HS-[A-Za-z0-9-]+/i)?.[0];
    if (hoSoCode) return hoSoCode;
    const mst = text.match(/\b\d{10}(?:-\d{3})?\b/)?.[0];
    if (mst) return mst;
    return '';
  }

  async function gatherAgentContext(message, uncExtracted) {
    const term = extractLookupTerm(message) || extractLookupTerm(uncExtracted?.noiDungChuyenKhoan || '');
    const jobs = [];

    if (term) {
      jobs.push(safeGetJson(`${baseUrl()}/api/orders?${new URLSearchParams({ q: term, page: '1', limit: '15' })}`));
    } else {
      jobs.push(Promise.resolve(null));
    }

    if (/hồ sơ|ho so|nộp|nop|HS-/i.test(message)) {
      const qHs = term || '';
      jobs.push(safeGetJson(`${baseUrl()}/api/hoso?${new URLSearchParams({ q: qHs, page: '1', limit: '10' })}`));
    } else {
      jobs.push(Promise.resolve(null));
    }

    if (/giao nhận|giao nhan|cpn|ship|bill|GN/i.test(message)) {
      jobs.push(safeGetJson(`${baseUrl()}/api/giao-nhan?${new URLSearchParams({ q: term || '', page: '1', limit: '10' })}`));
    } else {
      jobs.push(Promise.resolve(null));
    }

    const [ordersRes, hosoRes, giaoNhanRes] = await Promise.all(jobs);

    const localOrders = typeof window.allOrders !== 'undefined' && Array.isArray(window.allOrders)
      ? window.allOrders.slice(-25)
      : [];
    const fetchedOrders = ordersRes?.data?.items || [];
    const mergedOrders = [...new Map([...localOrders, ...fetchedOrders].map(o => [String(o._id), o])).values()]
      .slice(0, 25)
      .map(o => ({
        id: o._id,
        ma: o['Mã Đơn Hàng'],
        ngay: o['Ngày Đăng Ký'],
        khachHang: o['Tên Khách Hàng'],
        congTy: o['Tên Công Ty '],
        mst: o['MST'],
        sdt: o['SĐT'],
        ncc: o['NCC'],
        goi: o['Gói '],
        thanhTien: o['Thành Tiền'],
        tinhTrang: o['TÌNH TRẠNG'],
        trangThaiUnc: o['Trạng Thái UNC']
      }));

    const hoSoList = (hosoRes?.data?.items || []).slice(0, 10).map(h => ({
      ID: h.ID,
      MST: h.MST,
      tenCongTy: h['TÊN CÔNG TY'],
      loai: h['LOẠI'],
      ncc: h.NCC,
      buoc: h.quyTrinhHoSo?.buocHienTai || '',
      nguoiGiu: h.quyTrinhHoSo?.nguoiGiu || ''
    }));

    const giaoNhanList = (giaoNhanRes?.data?.items || []).slice(0, 10).map(g => ({
      id: g._id,
      ma: g.ID,
      khachHang: g['TÊN KHÁCH HÀNG'],
      congTy: g['TÊN CÔNG TY'],
      mst: g.MST,
      tinhTrang: g['TÌNH TRẠNG'],
      nguoiGiao: g['Nhân Viên Thực Hiện']
    }));

    const employees = (window.allEmployees || [])
      .filter(e => e.isActive !== false)
      .slice(0, 40)
      .map(e => e.name);

    return JSON.stringify({
      orders: mergedOrders,
      hoSoList,
      giaoNhanList,
      employees,
      uncExtracted: uncExtracted || null
    });
  }

  function renderAttachmentBar() {
    const bar = document.getElementById('aiChatAttachBar');
    const nameEl = document.getElementById('aiChatAttachName');
    if (!bar || !nameEl) return;
    if (!pendingAttachment) {
      bar.hidden = true;
      nameEl.textContent = '';
      return;
    }
    bar.hidden = false;
    nameEl.textContent = pendingAttachment.name || 'tep-unc';
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function coYeuCauDocUnc(text) {
    return /\b(unc|uy nhiem chi|ủy nhiệm chi|chuyen khoan|chuyển khoản|bien lai|biên lai)\b/i.test(String(text || ''));
  }

  async function attachUncFile(file) {
    if (!file) return;
    const isOkType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || file.type === 'application/pdf';
    if (!isOkType) {
      alert('Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF) hoặc tệp PDF.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      alert('Tệp đính kèm tối đa 6MB.');
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    pendingAttachment = {
      name: file.name || `tep-${Date.now()}.png`,
      mimeType: file.type,
      dataUrl,
      uncExtracted: null
    };
    renderAttachmentBar();
  }

  function clearAttachment() {
    pendingAttachment = null;
    renderAttachmentBar();
  }

  function renderActionCard(action, uncFileSnapshot) {
    const id = `act-${++actionSeq}`;
    pendingActions.set(id, { action, uncFileSnapshot });
    const meta = ACTION_META[action.type] || { label: 'Thực hiện tác vụ', icon: 'fa-solid fa-bolt' };
    const isCreateOrder = action.type === 'create_order';
    const admin = isAdminUser();
    const previewData = { ...(action.data || {}) };

    // Ẩn số liệu nội bộ nhạy cảm khỏi phần xem trước chat (vẫn giữ nguyên trong action.data để ghi nhận vào đơn)
    delete previewData.thucCongNoCty;
    delete previewData['THỰC CÔNG NỢ CTY'];
    delete previewData['Thực Công Nợ Cty'];
    if (previewData.updates && typeof previewData.updates === 'object' && !Array.isArray(previewData.updates)) {
      const safeUpdates = { ...previewData.updates };
      delete safeUpdates.thucCongNoCty;
      delete safeUpdates['THỰC CÔNG NỢ CTY'];
      delete safeUpdates['Thực Công Nợ Cty'];
      previewData.updates = safeUpdates;
    }

    if (isCreateOrder) {
      previewData.nhanVienNhapLieu = 'Ai Goku';
      if (admin) {
        delete previewData.nhanVienDangKy;
      } else {
        previewData.nhanVienDangKy = getDefaultRegistrarName();
      }
    }

    if (action.type === 'create_lich_admin') {
      const dmMap = { hop: 'Họp / Trao đổi', cong_viec: 'Công việc', khach_hang: 'Khách hàng', tai_chinh: 'Tài chính / Thu chi', ca_nhan: 'Cá nhân', khac: 'Khác' };
      const mdMap = { binh_thuong: 'Bình thường', quan_trong: 'Quan trọng', khan_cap: 'Khẩn cấp' };
      const fmtDt = val => {
        if (!val) return '';
        const dt = new Date(val);
        return Number.isNaN(dt.getTime()) ? String(val) : dt.toLocaleString('vi-VN', { hour12: false });
      };
      if (previewData.ngayBatDau) previewData.ngayBatDau = fmtDt(previewData.ngayBatDau);
      if (previewData.ngayKetThuc) previewData.ngayKetThuc = fmtDt(previewData.ngayKetThuc);
      previewData.caNgay = previewData.caNgay ? 'Có' : 'Không';
      if (previewData.danhMuc) previewData.danhMuc = dmMap[previewData.danhMuc] || previewData.danhMuc;
      if (previewData.mucDo) previewData.mucDo = mdMap[previewData.mucDo] || previewData.mucDo;
      if (previewData.nhacTruocPhut !== undefined && previewData.nhacTruocPhut !== null) {
        const p = Number(previewData.nhacTruocPhut);
        previewData.nhacTruocPhut = p === -1 ? 'Không nhắc' : p === 0 ? 'Đúng giờ' : p >= 1440 ? `Trước ${p / 1440} ngày` : p >= 60 && p % 60 === 0 ? `Trước ${p / 60} giờ` : `Trước ${p} phút`;
      }
    }

    const entries = flattenFields(previewData);

    const fieldsHtml = entries.length
      ? `<dl class="ai-action-fields">${entries.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`
      : '';

    const preselectedRegistrar = String(action.data?.nhanVienDangKy || '').trim();
    const registrarHtml = isCreateOrder && admin
      ? `<div class="ai-action-registrar">
          <label class="ai-action-registrar-label" for="${id}-registrar">Người đăng ký</label>
          <input type="search" id="${id}-registrar-search" class="ai-action-input" placeholder="Tìm nhân viên..." oninput="AiAgentChat.onRegistrarSearch('${id}', this.value)">
          <select id="${id}-registrar" class="ai-action-select" onfocus="AiAgentChat.loadRegistrars('${id}')">
            <option value="">-- Chọn Người Đăng Ký --</option>
            ${preselectedRegistrar ? `<option value="${esc(preselectedRegistrar)}" selected>${esc(preselectedRegistrar)}</option>` : ''}
          </select>
          <div id="${id}-registrar-status" class="ai-action-registrar-status" aria-live="polite"></div>
        </div>`
      : '';

    return `
      <div class="ai-action-card" id="${id}">
        <div class="ai-action-title"><i class="${meta.icon}"></i> ${esc(meta.label)}</div>
        ${action.summary ? `<div class="ai-action-summary">${esc(action.summary)}</div>` : ''}
        ${fieldsHtml}
        ${registrarHtml}
        <div class="ai-action-buttons">
          <button type="button" class="ai-action-btn-confirm" onclick="AiAgentChat.confirmAction('${id}')">
            <i class="fa-solid fa-check"></i> Xác nhận thực hiện
          </button>
          <button type="button" class="ai-action-btn-cancel" onclick="AiAgentChat.cancelAction('${id}')">Hủy</button>
        </div>
        <div class="ai-action-result" id="${id}-result"></div>
      </div>
    `;
  }

  const FIELD_LABELS = {
    ngayDangKy: 'Ngày đăng ký',
    nhanVienDangKy: 'Người đăng ký',
    nhanVienNhapLieu: 'Nhân viên nhập',
    ngayGui: 'Ngày gửi',
    ngayThanhToan: 'Ngày thanh toán',
    tenKhachHang: 'Tên khách hàng',
    sdt: 'SĐT',
    tenCongTy: 'Tên công ty',
    mst: 'MST',
    diaChiCongTy: 'Địa chỉ công ty',
    diaChiGiaoNhan: 'Địa chỉ giao nhận',
    diaChiNguoiNhan: 'Địa chỉ người nhận',
    email: 'Email',
    maSanPham: 'Mã sản phẩm',
    loaiSanPham: 'Loại sản phẩm',
    ncc: 'NCC',
    hinhThuc: 'Hình thức',
    goi: 'Gói sản phẩm',
    thanhTien: 'Thành tiền',
    thucDongCongTy: 'Thực đóng Cty',
    thucCongNoCty: 'Thực công nợ Cty',
    tinhTrang: 'Tình trạng',
    hinhThucThanhToan: 'Hình thức thanh toán',
    ghiChu: 'Ghi chú',
    orderCode: 'Mã đơn hàng',
    hoSoId: 'Mã hồ sơ',
    maPhieu: 'Mã phiếu',
    soTien: 'Số tiền',
    tieuDe: 'Tiêu đề lịch',
    ngayBatDau: 'Bắt đầu',
    ngayKetThuc: 'Kết thúc',
    caNgay: 'Cả ngày',
    danhMuc: 'Danh mục',
    mucDo: 'Mức độ',
    nhacTruocPhut: 'Thông báo trước',
    diaDiem: 'Địa điểm',
    moTa: 'Ghi chú chi tiết'
  };
  const HIDDEN_INTERNAL_FIELDS = new Set(['sanPhamId', 'customerId', 'orderId', 'giaoNhanId']);

  function flattenFields(obj, prefix = '') {
    const out = [];
    Object.entries(obj || {}).forEach(([k, v]) => {
      if (HIDDEN_INTERNAL_FIELDS.has(k)) return;
      if (v === undefined || v === null || v === '') return;
      if (typeof v === 'object' && !Array.isArray(v)) {
        out.push(...flattenFields(v, prefix ? `${prefix}.${k}` : k));
      } else {
        const rawKey = prefix ? `${prefix}.${k}` : k;
        const label = FIELD_LABELS[k] || rawKey;
        out.push([label, Array.isArray(v) ? v.join(', ') : String(v)]);
      }
    });
    return out.slice(0, 20);
  }

  async function apiPostJson(url, method, payload) {
    const resp = await fetch(`${baseUrl()}${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const res = await resp.json().catch(() => ({}));
    if (!resp.ok || !res.success) {
      throw new Error(res.message || `Lỗi máy chủ (HTTP ${resp.status})`);
    }
    return res;
  }

  async function resolveOrderId(data) {
    if (data.orderId) return data.orderId;
    if (!data.orderCode) throw new Error('Thiếu mã đơn hàng để xác định đơn.');
    const res = await safeGetJson(`${baseUrl()}/api/orders?${new URLSearchParams({ q: data.orderCode, page: '1', limit: '5' })}`);
    const match = (res?.data?.items || []).find(o => String(o['Mã Đơn Hàng'] || '').toUpperCase() === String(data.orderCode).toUpperCase());
    if (!match?._id) throw new Error(`Không tìm thấy đơn hàng ${data.orderCode}.`);
    return match._id;
  }

  async function executeAction(action, uncFileSnapshot, cardId = '') {
    const d = action.data || {};
    switch (action.type) {
      case 'create_order': {
        const registrarEl = cardId ? document.getElementById(`${cardId}-registrar`) : null;
        const nguoiDangKy = isAdminUser()
          ? String(registrarEl?.value || d.nhanVienDangKy || '').trim()
          : getDefaultRegistrarName();
        const payload = {
          ...(d.customerId ? { customerId: d.customerId } : {}),
          ...(d.sanPhamId ? { sanPhamId: d.sanPhamId } : {}),
          nguonTaoDon: 'ai_goku',
          'Ngày Đăng Ký': d.ngayDangKy || todayVn(),
          'Nhân Viên Đăng Ký': nguoiDangKy,
          'Nhân Viên Nhập Liệu': 'Ai Goku',
          'Tên Khách Hàng': d.tenKhachHang || d.tenCongTy || '',
          'SĐT': d.sdt || '',
          'Tên Công Ty ': d.tenCongTy || '',
          'MST': d.mst || '',
          'Địa Chỉ Công Ty': d.diaChiCongTy || '',
          'Địa Chỉ Giao Nhận': d.diaChiGiaoNhan || '',
          'Email': d.email || '',
          'Loại Sản Phẩm': d.loaiSanPham || 'Chữ Ký Số',
          'NCC': d.ncc || '',
          'Hình Thức': d.hinhThuc || 'Cấp mới',
          'Gói ': d.goi || '',
          'Thành Tiền': Number(d.thanhTien || 0),
          ...(d.khThanhToan !== undefined && Number(d.khThanhToan) > 0 ? { 'KH Thanh Toán': Number(d.khThanhToan) } : {}),
          ...(d.thucDongCongTy !== undefined && d.thucDongCongTy !== null ? {
            'Thực Đóng NCC': Number(d.thucDongCongTy),
            'Thực Đóng Công Ty': Number(d.thucDongCongTy)
          } : {}),
          ...(d.thucCongNoCty !== undefined && d.thucCongNoCty !== null ? {
            'THỰC CÔNG NỢ CTY': Number(d.thucCongNoCty)
          } : {}),
          'TÌNH TRẠNG': d.tinhTrang || 'Soạn Hồ Sơ',
          'Hình Thức Thanh Toán': d.hinhThucThanhToan || 'Chưa Thanh Toán',
          'Ghi Chú': d.ghiChu || ''
        };
        const res = await apiPostJson('/api/orders/create', 'POST', payload);
        if (typeof window.loadOrders === 'function' && window.currentTab === 'orders') window.loadOrders();
        return `Đã tạo đơn hàng mới: ${res.data?.['Mã Đơn Hàng'] || 'Thành công'}.`;
      }

      case 'update_order': {
        const orderId = await resolveOrderId(d);
        if (!d.updates || !Object.keys(d.updates).length) {
          throw new Error('Không có trường thông tin nào cần cập nhật.');
        }
        await apiPostJson(`/api/orders/update/${encodeURIComponent(orderId)}`, 'PUT', d.updates);
        if (typeof window.loadOrders === 'function' && window.currentTab === 'orders') window.loadOrders();
        return `Đã cập nhật đơn hàng ${d.orderCode || orderId}.`;
      }

      case 'upload_unc': {
        const orderId = await resolveOrderId(d);
        const payload = {
          'Số Tiền UNC': Number(d.soTien || 0),
          'Ngày Thanh Toán UNC': d.ngayThanhToan || todayIso(),
          'Nội Dung UNC': d.noiDung || '',
          'Tên Ngân Hàng UNC': d.tenNganHang || '',
          'Mã Giao Dịch UNC': d.maGiaoDich || ''
        };
        if (uncFileSnapshot?.dataUrl) {
          payload['Ảnh UNC'] = uncFileSnapshot.dataUrl;
          payload['Tên File UNC'] = uncFileSnapshot.name || 'unc.png';
        }
        await apiPostJson(`/api/orders/unc/${encodeURIComponent(orderId)}`, 'PATCH', payload);
        if (typeof window.loadOrders === 'function' && window.currentTab === 'orders') window.loadOrders();
        return `Đã cập nhật phiếu UNC (Chờ Duyệt) cho đơn ${d.orderCode || orderId}.`;
      }

      case 'create_hoso': {
        const res = await apiPostJson('/api/hoso', 'POST', {
          data: {
            MST: d.mst || '',
            'TÊN CÔNG TY': d.tenCongTy || '',
            'LOẠI': d.loai || 'Chữ Ký Số',
            NCC: d.ncc || '',
            'GÓI': d.goi || '',
            'GHI CHÚ': d.ghiChu || ''
          }
        });
        return res.message || `Đã tạo hồ sơ ${res.data?.ID || ''}.`;
      }

      case 'advance_hoso': {
        if (!d.hoSoId) throw new Error('Thiếu mã hồ sơ (ID).');
        const res = await apiPostJson(`/api/hoso/${encodeURIComponent(d.hoSoId)}/quy-trinh`, 'PATCH', {
          hanhDong: d.hanhDong || 'chuyen',
          nccNop: d.nccNop || '',
          ghiChu: d.ghiChu || ''
        });
        return res.message || `Đã cập nhật quy trình hồ sơ ${d.hoSoId}.`;
      }

      case 'create_giao_nhan': {
        const res = await apiPostJson('/api/giao-nhan', 'POST', {
          'NGÀY GỬI': d.ngayGui || todayVn(),
          'TÊN KHÁCH HÀNG': d.tenKhachHang || d.tenCongTy || '',
          'TÊN CÔNG TY': d.tenCongTy || '',
          'SỐ ĐIỆN THOẠI': d.sdt || '',
          MST: d.mst || '',
          'ĐỊA CHỈ NGƯỜI NHẬN': d.diaChiNguoiNhan || '',
          'LOẠI CÔNG VIỆC': d.loaiCongViec || 'Giao hồ sơ / Token',
          'MỤC ĐÍCH CPN': d.mucDichCpn || '',
          'ĐƠN VỊ CPN': d.donViCpn || '',
          'GHI CHÚ NHU CẦU KHÁCH HÀNG': d.ghiChu || ''
        });
        return `Đã tạo phiếu giao nhận ${res.data?.ID || ''}.`;
      }

      case 'advance_giao_nhan': {
        if (!d.giaoNhanId) throw new Error('Thiếu ID phiếu giao nhận.');
        const res = await apiPostJson(`/api/giao-nhan/${encodeURIComponent(d.giaoNhanId)}/quy-trinh`, 'PATCH', {
          buoc: d.buoc || 'dang_giao',
          nguoiGiao: d.nguoiGiao || '',
          donViCpn: d.donViCpn || '',
          soBill: d.soBill || '',
          chiPhi: d.chiPhi || '',
          ghiChu: d.ghiChu || ''
        });
        return res.message || 'Đã cập nhật bước giao nhận.';
      }

      case 'create_invoice': {
        const orderId = await resolveOrderId(d);
        if (typeof window.xuatHoaDonVina === 'function') {
          await window.xuatHoaDonVina(orderId);
          return `Đã gửi yêu cầu xuất hóa đơn cho đơn ${d.orderCode || orderId}.`;
        }
        const res = await apiPostJson('/api/invoice/push-smartsign', 'POST', { orderId });
        return res.message || 'Đã xuất hóa đơn thành công.';
      }

      case 'create_task': {
        if (typeof window.addAiTaskDraft === 'function') {
          window.addAiTaskDraft(d);
          return 'Đã xử lý tạo công việc.';
        }
        throw new Error('Không tìm thấy trình tạo công việc.');
      }

      case 'create_lich_admin': {
        if (!isAdminUser()) {
          throw new Error('Chỉ Admin mới có quyền thêm Lịch Admin.');
        }
        const nhacTruocPhut = d.nhacTruocPhut === undefined || d.nhacTruocPhut === null ? 15 : Number(d.nhacTruocPhut);
        if (nhacTruocPhut !== -1 && 'Notification' in window && Notification.permission === 'default') {
          try { await Notification.requestPermission(); } catch (_) {}
        }
        const res = await apiPostJson('/api/lich-admin', 'POST', {
          tieuDe: d.tieuDe || '',
          ngayBatDau: d.ngayBatDau || '',
          ngayKetThuc: d.ngayKetThuc || null,
          caNgay: Boolean(d.caNgay),
          danhMuc: d.danhMuc || 'cong_viec',
          mucDo: d.mucDo || 'binh_thuong',
          nhacTruocPhut,
          diaDiem: d.diaDiem || '',
          moTa: d.moTa || ''
        });
        if (typeof window.renderLichAdmin === 'function' && window.currentTab === 'lich-admin') {
          window.renderLichAdmin();
        }
        return `Đã thêm lịch "${res.data?.tieuDe || d.tieuDe || 'Thành công'}" vào Lịch Admin.`;
      }

      default:
        throw new Error(`Tác vụ "${action.type}" chưa được hỗ trợ.`);
    }
  }

  async function confirmAction(id) {
    const entry = pendingActions.get(id);
    const card = document.getElementById(id);
    const resultEl = document.getElementById(`${id}-result`);
    if (!entry || !card || !resultEl) return;

    const btn = card.querySelector('.ai-action-btn-confirm');
    const cancelBtn = card.querySelector('.ai-action-btn-cancel');
    const registrarSelect = document.getElementById(`${id}-registrar`);
    const registrarSearch = document.getElementById(`${id}-registrar-search`);
    if (btn) btn.disabled = true;
    if (cancelBtn) cancelBtn.disabled = true;
    if (registrarSelect) registrarSelect.disabled = true;
    if (registrarSearch) registrarSearch.disabled = true;
    resultEl.className = 'ai-action-result';
    resultEl.textContent = 'Đang thực thi...';

    try {
      const msg = await executeAction(entry.action, entry.uncFileSnapshot, id);
      resultEl.textContent = msg;
      if (btn) btn.remove();
      if (cancelBtn) cancelBtn.remove();
      pendingActions.delete(id);
    } catch (error) {
      resultEl.className = 'ai-action-result error';
      resultEl.textContent = error.message || 'Thực hiện thất bại.';
      if (btn) btn.disabled = false;
      if (cancelBtn) cancelBtn.disabled = false;
      if (registrarSelect) registrarSelect.disabled = false;
      if (registrarSearch) registrarSearch.disabled = false;
    }
  }

  function cancelAction(id) {
    pendingActions.delete(id);
    const card = document.getElementById(id);
    if (card) {
      card.querySelector('.ai-action-buttons')?.remove();
      const res = document.getElementById(`${id}-result`);
      if (res) {
        res.className = 'ai-action-result error';
        res.textContent = 'Đã hủy thao tác.';
      }
    }
  }

  function useTemplate(type) {
    const input = document.getElementById('aiChatInput');
    if (!input) return;
    input.value = TEMPLATES[type] || '';
    input.focus();
  }

  function resetChat() {
    history.length = 0;
    pendingActions.clear();
    clearAttachment();
    const body = document.getElementById('aiChatBody');
    if (body) {
      body.innerHTML = `<div class="goku-welcome-panel"><span class="goku-welcome-avatar"><i class="fa-solid fa-bolt"></i></span><div class="goku-welcome-card"><p>Xin chào! Tôi là <b>Goku AI</b>. Bạn muốn xử lý nhanh tác vụ nào hôm nay?</p><div class="ai-chat-quick-bar"><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('create_order')"><i class="fa-solid fa-cart-plus"></i><span>Nhập đơn</span></button><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('update_order')"><i class="fa-solid fa-pen-to-square"></i><span>Sửa đơn</span></button><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('upload_unc')"><i class="fa-solid fa-file-invoice-dollar"></i><span>Up UNC</span></button><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('create_hoso')"><i class="fa-solid fa-folder-plus"></i><span>Nộp hồ sơ</span></button><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('create_giao_nhan')"><i class="fa-solid fa-truck-fast"></i><span>Giao nhận</span></button><button type="button" class="ai-quick-chip" onclick="AiAgentChat.useTemplate('create_invoice')"><i class="fa-solid fa-file-invoice"></i><span>Xuất hóa đơn</span></button>${isAdminUser() ? '<button type="button" class="ai-quick-chip" id="aiQuickChipLichAdmin" onclick="AiAgentChat.useTemplate(\'create_lich_admin\')"><i class="fa-solid fa-calendar-plus"></i><span>Thêm lịch</span></button>' : ''}</div></div></div>`;
    }
  }

  async function sendAiChatAgent() {
    const input = document.getElementById('aiChatInput');
    const body = document.getElementById('aiChatBody');
    const message = input?.value.trim();
    if ((!message && !pendingAttachment) || !body) return;

    const finalMsg = message || `Đọc tệp đính kèm (${pendingAttachment?.name || 'tệp'}) và trích xuất thông tin chính.`;
    const fileSnapshot = pendingAttachment ? { ...pendingAttachment } : null;

    body.insertAdjacentHTML(
      'beforeend',
      `<div class="ai-chat-message user">${esc(finalMsg)}${fileSnapshot ? `<div style="margin-top:4px;font-size:.72rem;opacity:.85;"><i class="fa-solid fa-paperclip"></i> ${esc(fileSnapshot.name)}</div>` : ''}</div>`
    );
    input.value = '';
    clearAttachment();

    body.insertAdjacentHTML('beforeend', '<div class="ai-chat-message bot" id="aiTyping"><i class="fa-solid fa-spinner fa-spin"></i> Đang phân tích yêu cầu...</div>');
    body.scrollTop = body.scrollHeight;

    try {
      let uncExtracted = null;
      if (fileSnapshot?.dataUrl && coYeuCauDocUnc(finalMsg)) {
        try {
          const uncRes = await fetch(`${baseUrl()}/api/orders/unc/doc-ai`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ duLieuTep: fileSnapshot.dataUrl })
          });
          const uncJson = await uncRes.json().catch(() => ({}));
          if (uncRes.ok && uncJson.success) {
            uncExtracted = uncJson.data || null;
          }
        } catch (_) {
          // Tiếp tục gửi trực tiếp tệp đính kèm cho Goku AI đọc
        }
      }

      const context = await gatherAgentContext(finalMsg, uncExtracted);
      const attachment = fileSnapshot?.dataUrl
        ? {
            name: fileSnapshot.name || '',
            mimeType: fileSnapshot.mimeType || '',
            dataUrl: fileSnapshot.dataUrl
          }
        : null;
      const response = await fetch(`${baseUrl()}/api/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: finalMsg,
          context,
          history: history.slice(-10),
          attachment
        })
      });
      const result = await response.json().catch(() => ({}));
      document.getElementById('aiTyping')?.remove();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'AI không phản hồi.');
      }

      const answerText = result.answer || '';
      history.push({ role: 'user', text: finalMsg });
      history.push({
        role: 'assistant',
        text: result.action
          ? `${answerText}\n[Dữ liệu tác vụ trước đó: ${JSON.stringify(result.action)}]`
          : answerText
      });

      const actionHtml = result.action ? renderActionCard(result.action, fileSnapshot) : '';
      body.insertAdjacentHTML('beforeend', `<div class="ai-chat-message bot">${esc(answerText).replace(/\n/g, '<br>')}${actionHtml}</div>`);
    } catch (error) {
      document.getElementById('aiTyping')?.remove();
      body.insertAdjacentHTML('beforeend', `<div class="ai-chat-message bot" style="color:#f43f5e;">${esc(error.message)}</div>`);
    }
    body.scrollTop = body.scrollHeight;
  }

  function bindPasteAndFile() {
    const input = document.getElementById('aiChatInput');
    if (input && !input.dataset.agentBound) {
      input.dataset.agentBound = '1';
      input.addEventListener('paste', e => {
        const items = Array.from(e.clipboardData?.items || []);
        const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
        if (imgItem) {
          e.preventDefault();
          attachUncFile(imgItem.getAsFile());
        }
      });
    }
    const fileInput = document.getElementById('aiChatFileInput');
    if (fileInput && !fileInput.dataset.agentBound) {
      fileInput.dataset.agentBound = '1';
      fileInput.addEventListener('change', e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) attachUncFile(file);
      });
    }
  }

  async function askAgent({ message, file, history: externalHistory } = {}) {
    const finalMsg = String(message || '').trim() || `Đọc tệp đính kèm (${file?.name || 'tệp'}) và trích xuất thông tin chính.`;
    let fileSnapshot = null;
    if (file) {
      if (file.dataUrl) {
        fileSnapshot = { ...file };
      } else {
        const isOkType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || file.type === 'application/pdf';
        if (!isOkType) throw new Error('Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF) hoặc tệp PDF.');
        if (file.size > 6 * 1024 * 1024) throw new Error('Tệp đính kèm tối đa 6MB.');
        const dataUrl = await readFileAsDataUrl(file);
        fileSnapshot = { name: file.name || `tep-${Date.now()}.png`, mimeType: file.type, dataUrl };
      }
    }

    let uncExtracted = null;
    if (fileSnapshot?.dataUrl && coYeuCauDocUnc(finalMsg)) {
      try {
        const uncRes = await fetch(`${baseUrl()}/api/orders/unc/doc-ai`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duLieuTep: fileSnapshot.dataUrl })
        });
        const uncJson = await uncRes.json().catch(() => ({}));
        if (uncRes.ok && uncJson.success) {
          uncExtracted = uncJson.data || null;
        }
      } catch (_) {
        // Tiếp tục gửi trực tiếp tệp đính kèm cho Goku AI đọc
      }
    }

    const context = await gatherAgentContext(finalMsg, uncExtracted);
    const attachment = fileSnapshot?.dataUrl
      ? {
          name: fileSnapshot.name || '',
          mimeType: fileSnapshot.mimeType || '',
          dataUrl: fileSnapshot.dataUrl
        }
      : null;
    const response = await fetch(`${baseUrl()}/api/ai/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: finalMsg,
        context,
        history: (Array.isArray(externalHistory) ? externalHistory : history).slice(-10),
        attachment
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Goku không phản hồi.');
    }
    return {
      answer: result.answer || '',
      action: result.action || null,
      uncFileSnapshot: fileSnapshot
    };
  }

  const trainState = {
    editingId: '',
    loai: '',
    q: '',
    page: 1,
    totalPages: 1,
    reqSeq: 0,
    searchTimer: null,
    items: [],
    tenTep: ''
  };

  function renderTrainingPage(container, { onBack } = {}) {
    if (!container) return;
    trainState.editingId = '';
    trainState.loai = '';
    trainState.q = '';
    trainState.page = 1;
    trainState.tenTep = '';

    container.innerHTML = `
      <div class="ai-train-page">
        <div class="ai-train-page-card">
          <div class="ai-train-page-header">
            <div class="ai-train-page-title">
              ${typeof onBack === 'function' ? '<button type="button" class="ai-train-btn-secondary" id="aiTrainBackBtn"><i class="fa-solid fa-arrow-left"></i> Quay lại Công Cụ</button>' : ''}
              <div>
                <h2><i class="fa-solid fa-graduation-cap" style="color:#f97316;"></i> Huấn Luyện AI Goku</h2>
                <div class="ai-train-modal-sub">Mẹo: Admin có thể dạy nhanh ngay trong chat bằng lệnh <code>/day ...</code> hoặc <code>/day KN3 = Chữ Ký Số Khởi Nghiệp 3 Năm</code></div>
              </div>
            </div>
          </div>

          <form class="ai-train-form" id="aiTrainForm">
            <div class="ai-train-form-row">
              <div class="ai-train-field">
                <label for="aiTrainLoai">Loại kiến thức</label>
                <select id="aiTrainLoai">
                  <option value="quy_tac">Quy tắc nghiệp vụ</option>
                  <option value="viet_tat">Từ điển viết tắt</option>
                  <option value="vi_du">Ví dụ mẫu</option>
                  <option value="tai_lieu">Tài liệu cho Goku học</option>
                </select>
              </div>
              <div class="ai-train-field" id="aiTrainTieuDeWrap">
                <label for="aiTrainTieuDe" id="aiTrainTieuDeLabel">Tiêu đề ngắn (tuỳ chọn)</label>
                <input id="aiTrainTieuDe" type="text" maxlength="160" placeholder="VD: Quy tắc gói khởi nghiệp">
              </div>
              <div class="ai-train-field" id="aiTrainVietTatWrap" hidden>
                <label for="aiTrainTuVietTat">Từ viết tắt *</label>
                <input id="aiTrainTuVietTat" type="text" maxlength="60" placeholder="VD: KN3">
              </div>
              <div class="ai-train-field" style="max-width:130px;">
                <label for="aiTrainUuTien">Độ ưu tiên</label>
                <input id="aiTrainUuTien" type="number" min="-100" max="100" value="0">
              </div>
            </div>

            <div class="ai-train-doc-box" id="aiTrainDocBox" hidden>
              <input type="file" id="aiTrainDocFile" accept=".pdf,.xlsx,.txt,.md,.csv,.json,.xml,.html,image/png,image/jpeg,image/webp,image/gif" style="display:none;">
              <button type="button" class="ai-train-btn-secondary" id="aiTrainPickDocBtn"><i class="fa-solid fa-file-arrow-up"></i> Chọn tệp tài liệu</button>
              <button type="button" class="ai-train-btn-primary" id="aiTrainReadDocBtn" style="display:none;"><i class="fa-solid fa-wand-magic-sparkles"></i> Đọc tài liệu vào nội dung</button>
              <span class="ai-train-doc-status" id="aiTrainDocStatus">Hỗ trợ PDF, Excel (.xlsx), TXT, MD, CSV, JSON hoặc Ảnh (tối đa 8MB).</span>
            </div>

            <div class="ai-train-field">
              <label for="aiTrainNoiDung" id="aiTrainNoiDungLabel">Nội dung quy tắc *</label>
              <textarea id="aiTrainNoiDung" rows="3" maxlength="30000" placeholder="VD: Khi tạo đơn gói CKS Khởi Nghiệp luôn chọn Hình thức = Cấp mới"></textarea>
            </div>
            <div class="ai-train-field" id="aiTrainKetQuaWrap" hidden>
              <label for="aiTrainKetQua">Cách Goku xử lý mong muốn *</label>
              <textarea id="aiTrainKetQua" rows="2" maxlength="1500" placeholder="VD: Chọn gói Chữ Ký Số Khởi Nghiệp 3 Năm của VINA, tình trạng Soạn Hồ Sơ"></textarea>
            </div>
            <div class="ai-train-form-actions">
              <span id="aiTrainFormStatus" style="margin-right:auto;font-size:.78rem;color:#f43f5e;"></span>
              <button type="button" class="ai-train-btn-secondary" id="aiTrainCancelEditBtn" hidden>Hủy sửa</button>
              <button type="submit" class="ai-train-btn-primary" id="aiTrainSaveBtn"><i class="fa-solid fa-floppy-disk"></i> Lưu kiến thức</button>
            </div>
          </form>

          <div class="ai-train-toolbar">
            <div class="ai-train-tabs" id="aiTrainTabs">
              <button type="button" class="ai-train-tab active" data-loai="">Tất cả</button>
              <button type="button" class="ai-train-tab" data-loai="quy_tac">Quy tắc</button>
              <button type="button" class="ai-train-tab" data-loai="viet_tat">Viết tắt</button>
              <button type="button" class="ai-train-tab" data-loai="vi_du">Ví dụ</button>
              <button type="button" class="ai-train-tab" data-loai="tai_lieu">Tài liệu</button>
            </div>
            <input type="search" class="ai-train-search" id="aiTrainSearch" placeholder="Tìm quy tắc, viết tắt, tài liệu...">
          </div>

          <div class="ai-train-list" id="aiTrainList"></div>

          <div class="ai-train-pager">
            <span id="aiTrainCountInfo"></span>
            <div style="display:flex;gap:0.4rem;">
              <button type="button" class="ai-train-btn-secondary" id="aiTrainPrevBtn">Trước</button>
              <button type="button" class="ai-train-btn-secondary" id="aiTrainNextBtn">Sau</button>
            </div>
          </div>
        </div>
      </div>
    `;

    let selectedDocFile = null;

    const syncFormByType = () => {
      const loai = document.getElementById('aiTrainLoai').value;
      document.getElementById('aiTrainTieuDeWrap').hidden = loai === 'viet_tat';
      document.getElementById('aiTrainVietTatWrap').hidden = loai !== 'viet_tat';
      document.getElementById('aiTrainKetQuaWrap').hidden = loai !== 'vi_du';
      document.getElementById('aiTrainDocBox').hidden = loai !== 'tai_lieu';

      const tieuDeLabel = document.getElementById('aiTrainTieuDeLabel');
      const label = document.getElementById('aiTrainNoiDungLabel');
      const input = document.getElementById('aiTrainNoiDung');
      if (loai === 'viet_tat') {
        label.textContent = 'Nghĩa đầy đủ *';
        input.rows = 2;
        input.maxLength = 1500;
        input.placeholder = 'VD: Chữ Ký Số Khởi Nghiệp 3 Năm';
      } else if (loai === 'vi_du') {
        tieuDeLabel.textContent = 'Tiêu đề ngắn (tuỳ chọn)';
        label.textContent = 'Câu nhân viên nhắn mẫu *';
        input.rows = 2;
        input.maxLength = 1500;
        input.placeholder = 'VD: Nhập đơn MST 0315... gói KN3 cho chị Ngọc';
      } else if (loai === 'tai_lieu') {
        tieuDeLabel.textContent = 'Tên tài liệu *';
        label.textContent = 'Nội dung tài liệu cho Goku học (tối đa 30.000 ký tự) *';
        input.rows = 7;
        input.maxLength = 30000;
        input.placeholder = 'Chọn tệp PDF/Excel/TXT/Ảnh rồi bấm "Đọc tài liệu vào nội dung", hoặc dán trực tiếp nội dung tài liệu vào đây...';
      } else {
        tieuDeLabel.textContent = 'Tiêu đề ngắn (tuỳ chọn)';
        label.textContent = 'Nội dung quy tắc *';
        input.rows = 3;
        input.maxLength = 1500;
        input.placeholder = 'VD: Khi tạo đơn gói CKS Khởi Nghiệp luôn chọn Hình thức = Cấp mới';
      }
    };

    if (typeof onBack === 'function') {
      document.getElementById('aiTrainBackBtn')?.addEventListener('click', onBack);
    }
    document.getElementById('aiTrainLoai').addEventListener('change', syncFormByType);
    document.getElementById('aiTrainCancelEditBtn').addEventListener('click', resetTrainForm);

    const fileInput = document.getElementById('aiTrainDocFile');
    const pickBtn = document.getElementById('aiTrainPickDocBtn');
    const readBtn = document.getElementById('aiTrainReadDocBtn');
    const docStatus = document.getElementById('aiTrainDocStatus');

    pickBtn.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', e => {
      const f = e.target.files?.[0];
      e.target.value = '';
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) {
        docStatus.textContent = 'Tệp vượt quá giới hạn 8MB.';
        selectedDocFile = null;
        readBtn.style.display = 'none';
        return;
      }
      selectedDocFile = f;
      trainState.tenTep = f.name || '';
      docStatus.textContent = `Đã chọn: ${f.name} (${Math.round(f.size / 1024)} KB) — bấm "Đọc tài liệu vào nội dung".`;
      readBtn.style.display = '';
    });

    readBtn.addEventListener('click', async () => {
      if (!selectedDocFile) return;
      const statusEl = document.getElementById('aiTrainFormStatus');
      statusEl.textContent = '';
      readBtn.disabled = true;
      pickBtn.disabled = true;
      docStatus.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang trích xuất nội dung tài liệu...';
      try {
        const dataUrl = await readFileAsDataUrl(selectedDocFile);
        const res = await apiPostJson('/api/ai/huan-luyen/doc-tai-lieu', 'POST', {
          fileName: selectedDocFile.name,
          mimeType: selectedDocFile.type,
          dataUrl
        });
        const tieuDeEl = document.getElementById('aiTrainTieuDe');
        if (!tieuDeEl.value.trim() && res.data?.tieuDe) tieuDeEl.value = res.data.tieuDe;
        document.getElementById('aiTrainNoiDung').value = res.data?.noiDung || '';
        trainState.tenTep = res.data?.tenTep || selectedDocFile.name;
        docStatus.textContent = `Đã đọc xong ${res.data?.soKyTu || 0} ký tự${res.data?.biCatBot ? ' (đã cắt gọn tối đa 30.000 ký tự)' : ''}. Hãy kiểm tra lại rồi bấm Lưu kiến thức.`;
      } catch (err) {
        docStatus.textContent = 'Đọc tài liệu thất bại.';
        statusEl.textContent = err.message || 'Không thể đọc tài liệu.';
      } finally {
        readBtn.disabled = false;
        pickBtn.disabled = false;
      }
    });

    document.getElementById('aiTrainForm').addEventListener('submit', async e => {
      e.preventDefault();
      const statusEl = document.getElementById('aiTrainFormStatus');
      const saveBtn = document.getElementById('aiTrainSaveBtn');
      statusEl.textContent = '';
      const loai = document.getElementById('aiTrainLoai').value;
      const payload = {
        loai,
        tieuDe: document.getElementById('aiTrainTieuDe').value.trim(),
        tenTep: loai === 'tai_lieu' ? trainState.tenTep : '',
        tuVietTat: document.getElementById('aiTrainTuVietTat').value.trim(),
        noiDung: document.getElementById('aiTrainNoiDung').value.trim(),
        ketQuaMongMuon: document.getElementById('aiTrainKetQua').value.trim(),
        doUuTien: Number(document.getElementById('aiTrainUuTien').value || 0)
      };

      saveBtn.disabled = true;
      try {
        if (trainState.editingId) {
          await apiPostJson(`/api/ai/huan-luyen/${encodeURIComponent(trainState.editingId)}`, 'PUT', payload);
        } else {
          await apiPostJson('/api/ai/huan-luyen', 'POST', payload);
        }
        selectedDocFile = null;
        readBtn.style.display = 'none';
        docStatus.textContent = 'Hỗ trợ PDF, Excel (.xlsx), TXT, MD, CSV, JSON hoặc Ảnh (tối đa 8MB).';
        resetTrainForm();
        await loadTrainingItems();
      } catch (err) {
        statusEl.textContent = err.message || 'Không thể lưu.';
      } finally {
        saveBtn.disabled = false;
      }
    });

    document.getElementById('aiTrainTabs').addEventListener('click', e => {
      const btn = e.target.closest('.ai-train-tab');
      if (!btn) return;
      document.querySelectorAll('#aiTrainTabs .ai-train-tab').forEach(el => el.classList.remove('active'));
      btn.classList.add('active');
      trainState.loai = btn.dataset.loai || '';
      trainState.page = 1;
      loadTrainingItems();
    });

    document.getElementById('aiTrainSearch').addEventListener('input', e => {
      clearTimeout(trainState.searchTimer);
      const val = e.target.value.trim();
      trainState.searchTimer = setTimeout(() => {
        trainState.q = val;
        trainState.page = 1;
        loadTrainingItems();
      }, 350);
    });

    document.getElementById('aiTrainPrevBtn').addEventListener('click', () => {
      if (trainState.page > 1) {
        trainState.page -= 1;
        loadTrainingItems();
      }
    });
    document.getElementById('aiTrainNextBtn').addEventListener('click', () => {
      if (trainState.page < trainState.totalPages) {
        trainState.page += 1;
        loadTrainingItems();
      }
    });

    syncFormByType();
    loadTrainingItems();
  }

  function resetTrainForm() {
    trainState.editingId = '';
    trainState.tenTep = '';
    document.getElementById('aiTrainLoai').value = 'quy_tac';
    document.getElementById('aiTrainTieuDe').value = '';
    document.getElementById('aiTrainTuVietTat').value = '';
    document.getElementById('aiTrainNoiDung').value = '';
    document.getElementById('aiTrainKetQua').value = '';
    document.getElementById('aiTrainUuTien').value = '0';
    document.getElementById('aiTrainFormStatus').textContent = '';
    document.getElementById('aiTrainCancelEditBtn').hidden = true;
    document.getElementById('aiTrainSaveBtn').innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu kiến thức';
    document.getElementById('aiTrainLoai').dispatchEvent(new Event('change'));
  }

  async function loadTrainingItems() {
    const listEl = document.getElementById('aiTrainList');
    const infoEl = document.getElementById('aiTrainCountInfo');
    if (!listEl) return;
    const seq = ++trainState.reqSeq;
    listEl.innerHTML = '<div style="padding:1rem;text-align:center;color:var(--text-muted);font-size:.82rem;"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải...</div>';

    try {
      const qs = new URLSearchParams({
        page: String(trainState.page),
        limit: '20',
        ...(trainState.loai ? { loai: trainState.loai } : {}),
        ...(trainState.q ? { q: trainState.q } : {})
      });
      const resp = await fetch(`${baseUrl()}/api/ai/huan-luyen?${qs}`);
      const json = await resp.json().catch(() => ({}));
      if (seq !== trainState.reqSeq) return;
      if (!resp.ok || !json.success) {
        throw new Error(json.message || 'Không thể tải danh sách huấn luyện.');
      }

      const items = json.data?.items || [];
      trainState.items = items;
      trainState.totalPages = json.data?.totalPages || 1;
      const total = json.data?.total || 0;
      if (infoEl) infoEl.textContent = `Tổng ${total} mục · Trang ${trainState.page}/${trainState.totalPages}`;
      document.getElementById('aiTrainPrevBtn').disabled = trainState.page <= 1;
      document.getElementById('aiTrainNextBtn').disabled = trainState.page >= trainState.totalPages;

      if (!items.length) {
        listEl.innerHTML = '<div style="padding:1rem;text-align:center;color:var(--text-muted);font-size:.82rem;">Chưa có kiến thức nào. Hãy thêm quy tắc, tài liệu mới hoặc dùng lệnh <code>/day</code> trong chat.</div>';
        return;
      }

      const badgeLabel = { quy_tac: 'Quy tắc', viet_tat: 'Viết tắt', vi_du: 'Ví dụ', tai_lieu: 'Tài liệu' };
      listEl.innerHTML = items.map(item => {
        let bodyHtml = '';
        if (item.loai === 'viet_tat') {
          bodyHtml = `<strong>${esc(item.tuVietTat)}</strong> &rarr; ${esc(item.noiDung)}`;
        } else if (item.loai === 'vi_du') {
          bodyHtml = `<div><b>Mẫu:</b> ${esc(item.noiDung)}</div><div style="margin-top:2px;color:#10b981;"><b>Xử lý:</b> ${esc(item.ketQuaMongMuon)}</div>`;
        } else if (item.loai === 'tai_lieu') {
          const preview = String(item.noiDung || '').slice(0, 260) + (String(item.noiDung || '').length > 260 ? '...' : '');
          bodyHtml = `<div><b>${esc(item.tieuDe || item.tenTep || 'Tài liệu')}</b> ${item.tenTep ? `<span style="color:var(--text-muted);font-size:.74rem;">(${esc(item.tenTep)} · ${String(item.noiDung || '').length} ký tự)</span>` : ''}</div><div style="margin-top:3px;color:var(--text-muted);white-space:pre-line;">${esc(preview)}</div>`;
        } else {
          bodyHtml = `${item.tieuDe && item.tieuDe !== item.noiDung ? `<b>${esc(item.tieuDe)}:</b> ` : ''}${esc(item.noiDung)}`;
        }
        return `
          <div class="ai-train-item ${item.dangBat ? '' : 'is-off'}">
            <div style="min-width:0;flex:1;font-size:.82rem;line-height:1.45;">
              <div>
                <span class="ai-train-badge ${esc(item.loai)}">${esc(badgeLabel[item.loai] || item.loai)}</span>
                ${item.doUuTien ? `<span style="font-size:.7rem;color:var(--text-muted);">Ưu tiên: ${esc(item.doUuTien)}</span>` : ''}
              </div>
              <div style="margin-top:0.3rem;word-break:break-word;">${bodyHtml}</div>
            </div>
            <div class="ai-train-item-actions">
              <button type="button" class="ai-chat-icon-btn" title="${item.dangBat ? 'Tắt' : 'Bật'}" onclick="AiAgentChat._toggleTrainItem('${esc(item._id)}', ${!item.dangBat})">
                <i class="fa-solid ${item.dangBat ? 'fa-toggle-on' : 'fa-toggle-off'}" style="color:${item.dangBat ? '#10b981' : 'var(--text-muted)'};"></i>
              </button>
              <button type="button" class="ai-chat-icon-btn" title="Sửa" onclick="AiAgentChat._editTrainItem('${esc(item._id)}')">
                <i class="fa-solid fa-pen"></i>
              </button>
              <button type="button" class="ai-chat-icon-btn" title="Xóa" onclick="AiAgentChat._deleteTrainItem('${esc(item._id)}')">
                <i class="fa-solid fa-trash" style="color:#f43f5e;"></i>
              </button>
            </div>
          </div>
        `;
      }).join('');
    } catch (err) {
      if (seq !== trainState.reqSeq) return;
      listEl.innerHTML = `<div style="padding:1rem;text-align:center;color:#f43f5e;font-size:.82rem;">${esc(err.message)}</div>`;
    }
  }

  function _editTrainItem(id) {
    const item = trainState.items.find(x => String(x._id) === String(id));
    if (!item) return;
    trainState.editingId = String(item._id);
    trainState.tenTep = item.tenTep || '';
    document.getElementById('aiTrainLoai').value = item.loai || 'quy_tac';
    document.getElementById('aiTrainLoai').dispatchEvent(new Event('change'));
    document.getElementById('aiTrainTieuDe').value = item.tieuDe || '';
    document.getElementById('aiTrainTuVietTat').value = item.tuVietTat || '';
    document.getElementById('aiTrainNoiDung').value = item.noiDung || '';
    document.getElementById('aiTrainKetQua').value = item.ketQuaMongMuon || '';
    document.getElementById('aiTrainUuTien').value = String(item.doUuTien || 0);
    document.getElementById('aiTrainCancelEditBtn').hidden = false;
    document.getElementById('aiTrainSaveBtn').innerHTML = '<i class="fa-solid fa-check"></i> Cập nhật';
    document.getElementById('aiTrainNoiDung').focus();
  }

  async function _toggleTrainItem(id, nextState) {
    try {
      await apiPostJson(`/api/ai/huan-luyen/${encodeURIComponent(id)}/trang-thai`, 'PATCH', { dangBat: nextState });
      await loadTrainingItems();
    } catch (err) {
      alert(err.message || 'Không thể đổi trạng thái.');
    }
  }

  async function _deleteTrainItem(id) {
    if (!confirm('Xóa kiến thức huấn luyện này?')) return;
    try {
      await apiPostJson(`/api/ai/huan-luyen/${encodeURIComponent(id)}`, 'DELETE', {});
      if (trainState.editingId === String(id)) resetTrainForm();
      await loadTrainingItems();
    } catch (err) {
      alert(err.message || 'Không thể xóa.');
    }
  }

  window.sendAiChat = sendAiChatAgent;
  window.AiAgentChat = {
    confirmAction,
    cancelAction,
    useTemplate,
    resetChat,
    clearAttachment,
    askAgent,
    renderActionCard,
    loadRegistrars,
    onRegistrarSearch,
    renderTrainingPage,
    _editTrainItem,
    _toggleTrainItem,
    _deleteTrainItem,
    getTemplate: type => TEMPLATES[type] || '',
    triggerFile: () => document.getElementById('aiChatFileInput')?.click()
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindPasteAndFile);
  } else {
    bindPasteAndFile();
  }
})();
