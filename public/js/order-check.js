// Nút "Kiểm Tra": đơn chưa kích hoạt và đơn đã kích hoạt nhưng chưa thanh toán, có sửa nhanh.
(function () {
  const state = { type: 'inactive', items: [], total: 0 };
  const quickNotesState = {
    ky: '',
    trangThai: 'all',
    q: '',
    page: 1,
    limit: 50,
    reqSeq: 0,
    debounceTimer: null,
    suggestTimer: null
  };
  const moneyNumber = value => {
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    const number = Number(String(value ?? '').replace(/[^0-9-]/g, ''));
    return Number.isFinite(number) ? number : 0;
  };
  const money = value => moneyNumber(value).toLocaleString('vi-VN');
  const moneyInput = input => moneyNumber(input?.value);
  const esc = value => (typeof escapeHtml === 'function' ? escapeHtml(value) : String(value ?? ''));
  const el = id => document.getElementById(id);
  const paymentDateIso = value => {
    const text = String(value || '').trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
    const match = text.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
    return match ? `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}` : '';
  };
  const paymentDateSave = value => {
    const match = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
  };
  const ngayHomNayIso = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const dongChiTietDaThu = dong => (Array.isArray(dong?.thanhToanKhach)
    ? dong.thanhToanKhach.reduce((tong, lan) => tong + moneyNumber(lan?.soTien), 0)
    : 0);
  const ngayThanhToanHienThi = order => {
    const ngayDon = paymentDateIso(order?.['Ngày KH thanh toán']);
    if (ngayDon) return ngayDon;
    let max = '';
    if (Array.isArray(order?.chiTietSanPham)) {
      order.chiTietSanPham.forEach(dong => {
        (dong?.thanhToanKhach || []).forEach(lan => {
          const iso = paymentDateIso(lan?.ngay);
          if (iso && iso > max) max = iso;
        });
      });
    }
    return max;
  };
  const laDon1DongChiTiet = order => Boolean(
    order?.laDonNhieuSanPham === true
    && Array.isArray(order.chiTietSanPham)
    && order.chiTietSanPham.length === 1
    && typeof order.chiTietSanPham[0]?.maDong === 'string'
    && order.chiTietSanPham[0].maDong
    && Number.isSafeInteger(order.chiTietSanPham[0].phaiThuKhach)
    && Array.isArray(order.chiTietSanPham[0].thanhToanKhach)
  );
  const giaTriMacDinhDong = order => {
    const motDongChiTiet = laDon1DongChiTiet(order);
    return {
      thucThu: motDongChiTiet ? order.chiTietSanPham[0].phaiThuKhach : moneyNumber(order?.['Thực Thu']),
      daThu: motDongChiTiet ? dongChiTietDaThu(order.chiTietSanPham[0]) : moneyNumber(order?.['KH Thanh Toán']),
      ngayIso: ngayThanhToanHienThi(order)
    };
  };
  const xoaBoNhoTrangDonHang = (orderId, duLieuMoi = null) => {
    const cached = (typeof allOrders !== 'undefined' && Array.isArray(allOrders))
      ? allOrders.find(o => String(o._id) === String(orderId))
      : null;
    if (cached && duLieuMoi) Object.assign(cached, duLieuMoi);
    if (typeof orderPageCache !== 'undefined' && typeof orderPageCache?.clear === 'function') {
      orderPageCache.clear();
    }
  };
  const lamMoiBangDonHang = () => {
    try { if (typeof renderPagedTable === 'function') renderPagedTable(); } catch (e) { /* tab đơn hàng chưa mở */ }
  };
  const copyText = async value => {
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(value);
    const input = document.createElement('textarea');
    input.value = value;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  };

  function ensureButton() {
    document.getElementById('btnOrderCheck')?.closest('#actionButtonsGroup') && el('btnOrderCheck').remove();
    const form = el('cdFilters');
    if (!form || form.querySelector('#btnOrderCheck')) return;
    form.insertAdjacentHTML('beforeend', '<button class="cd-report-button cd-check-button" id="btnOrderCheck" type="button" onclick="openOrderCheck()"><i class="fa-solid fa-clipboard-check"></i> Kiểm Tra</button>');
  }

  const selected = new Set();
  function nextMonthFirst(value) {
    const match = String(value || '').match(/(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})/);
    const base = match ? new Date(Number(match[3]), Number(match[2]) - 1, 1) : new Date();
    base.setMonth(base.getMonth() + 1, 1);
    return `01/${String(base.getMonth() + 1).padStart(2, '0')}/${base.getFullYear()}`;
  }

  function bulkStatusOptions() {
    const list = typeof getProductStatusOptions === 'function' ? getProductStatusOptions('') : [];
    return list.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  }

  function employeeOptions() {
    const names = [...document.querySelectorAll('#cdEmployee option')].map(o => o.textContent.trim()).filter((n, i) => o_valid(n));
    return [...new Set(names)].map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  }
  const o_valid = name => name && !/^tất cả/i.test(name);

  function initialFilters() {
    const emp = el('cdEmployee');
    const employee = emp && emp.value ? emp.options[emp.selectedIndex].textContent.trim() : '';
    return { employee, customer: (el('cdCustomer')?.value || '').trim(), year: el('cdYear')?.value || String(new Date().getFullYear()), month: el('cdMonth')?.value || '' };
  }

  window.openOrderCheck = function () {
    const initial = initialFilters();
    el('orderCheckModal')?.remove();
    const now = new Date().getFullYear();
    const years = Array.from({ length: 7 }, (_, i) => now - 5 + i).reverse();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal order-check-modal active" id="orderCheckModal" onclick="if(event.target === this) closeOrderCheck()"><div class="modal-content">
      <div class="modal-header order-check-header"><div class="order-check-title-group"><button type="button" class="order-check-back" onclick="closeOrderCheck()"><i class="fa-solid fa-arrow-left"></i><span>Quay lại</span></button><div><h3><i class="fa-solid fa-clipboard-check"></i> Kiểm tra đơn hàng</h3><p>Kiểm tra trạng thái, thanh toán và ghi chú nhanh</p></div></div><button type="button" class="order-check-close" onclick="closeOrderCheck()" title="Thoát Kiểm tra đơn hàng" aria-label="Thoát Kiểm tra đơn hàng"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="order-check-tabs"><button type="button" data-type="inactive" class="is-active">Chưa kích hoạt</button><button type="button" data-type="unpaid">Đã kích hoạt - chưa thanh toán</button><button type="button" data-type="reported">Đã Báo Thanh Toán</button><button type="button" data-type="notes">Ghi chú nhanh</button></div>
      <div class="order-check-bar">
        <select id="ocYear" class="form-select"><option value="ALL">Tất cả năm</option>${years.map(y => `<option value="${y}" ${String(y) === String(initial.year) ? 'selected' : ''}>Năm ${y}</option>`).join('')}</select>
        <select id="ocMonth" class="form-select"><option value="ALL">Tất cả tháng</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${String(i + 1) === String(initial.month) ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select>
        <select id="ocEmployee" class="form-select"><option value="ALL">Tất cả nhân viên</option>${employeeOptions()}</select>
        <select id="ocSupplier" class="form-select"><option value="ALL">Tất cả NCC</option></select>
        <label class="order-check-toggle"><input type="checkbox" id="ocHideCancelled" checked> Bỏ hủy</label>
        <input id="ocCustomer" class="form-input" placeholder="Khách hàng..." value="${esc(initial.customer)}">
        <input id="ocSearch" class="form-input" placeholder="Lọc theo mã/khách/NV...">
        <button type="button" class="btn btn-primary" id="ocRun"><i class="fa-solid fa-magnifying-glass"></i> Kiểm tra</button>
        <span class="order-check-summary" id="ocSummary"></span>
      </div>
      <div class="order-check-bulk" id="ocBulk" hidden><strong id="ocSelCount"></strong><select id="ocBulkStatus" class="form-select"><option value="">Đổi trạng thái...</option>${bulkStatusOptions()}</select><button type="button" class="btn btn-primary" id="ocBulkApply">Áp dụng</button><button type="button" class="btn btn-success" id="ocBulkPaid">Thanh toán đủ</button><button type="button" class="btn oc-bulk-unreport" id="ocBulkUnreport" hidden><i class="fa-solid fa-circle-xmark"></i> Gỡ khỏi Báo TT</button><button type="button" class="btn btn-secondary" id="ocBulkMonth"><i class="fa-solid fa-calendar-arrow-down"></i> Chuyển tháng</button></div>
      <div class="order-check-body" id="ocBody"><div class="order-check-empty">Bấm "Kiểm tra" để xem kết quả.</div></div></div></div>`);
    const modal = el('orderCheckModal');
    modal.querySelectorAll('.order-check-tabs button').forEach(btn => btn.addEventListener('click', () => {
      state.type = btn.dataset.type;
      selected.clear();
      modal.querySelectorAll('.order-check-tabs button').forEach(b => b.classList.toggle('is-active', b === btn));
      state.type === 'notes' ? renderQuickNotes() : run();
    }));
    el('ocRun').addEventListener('click', run);
    ['ocYear', 'ocMonth', 'ocEmployee', 'ocSupplier', 'ocHideCancelled'].forEach(id => el(id).addEventListener('change', run));
    el('ocSearch').addEventListener('input', render);
    el('ocCustomer').addEventListener('keydown', event => { if (event.key === 'Enter') run(); });
    el('ocCustomer').addEventListener('change', run);
    if (initial.employee) el('ocEmployee').value = initial.employee;
    state.type = 'inactive';
    selected.clear();
    run();
  };
  window.closeOrderCheck = () => {
    document.getElementById('ocQnSuggestPortal')?.remove();
    document.getElementById('ocQnKtdvPickerModal')?.remove();
    el('orderCheckModal')?.remove();
  };
  window.refreshOrderCheck = () => { if (el('orderCheckModal') && state.type !== 'notes') run(); };

  function syncSupplierOptions(suppliers) {
    const select = el('ocSupplier');
    if (!select) return;
    const current = select.value || 'ALL';
    const list = Array.isArray(suppliers) ? [...suppliers] : [];
    if (current !== 'ALL' && !list.includes(current)) list.unshift(current);
    select.innerHTML = `<option value="ALL">Tất cả NCC</option>${list.map(ncc => `<option value="${esc(ncc)}">${esc(ncc)}</option>`).join('')}`;
    select.value = current;
  }

  async function run() {
    el('ocSummary').textContent = '';
    document.querySelector('.order-check-bar').hidden = false;
    el('ocBulk').hidden = true;
    const body = el('ocBody');
    body.innerHTML = '<div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang kiểm tra...</div>';
    try {
      const params = new URLSearchParams({
        type: state.type,
        year: el('ocYear').value,
        month: el('ocMonth').value,
        employee: el('ocEmployee').value,
        ncc: el('ocSupplier')?.value || 'ALL',
        customer: el('ocCustomer').value.trim(),
        excludeCancelled: el('ocHideCancelled').checked ? '1' : '0'
      });
      const response = await fetch(`${API_URL}/check?${params}`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể kiểm tra.');
      syncSupplierOptions(result.data.suppliers);
      state.items = result.data.items;
      state.total = result.data.total;
      render();
    } catch (error) { body.innerHTML = `<div class="order-check-empty">Lỗi: ${esc(error.message)}</div>`; }
  }

  function kyMacDinhGhiChu() {
    const now = new Date();
    const yRaw = el('ocYear')?.value;
    const mRaw = el('ocMonth')?.value;
    const y = yRaw && yRaw !== 'ALL' ? Number(yRaw) : now.getFullYear();
    const m = mRaw && mRaw !== 'ALL' ? Number(mRaw) : (now.getMonth() + 1);
    return `${y}-${String(m).padStart(2, '0')}`;
  }

  function dinhDangKy(ky) {
    const [nam, thang] = String(ky || '').split('-');
    return nam && thang ? `Tháng ${Number(thang)}/${nam}` : '';
  }

  function nhanNguonGhiChu(nguon) {
    if (nguon === 'ktdv_thang') return 'KTDV tháng';
    if (nguon === 'sao_chep') return 'Copy tháng trước';
    return 'Thủ công';
  }

  const TRANG_THAI_GHI_CHU = [
    { val: 'chua_check', label: 'Chưa check' },
    { val: 'da_check', label: 'Đã Check' },
    { val: 'bao_thanh_toan', label: 'Báo Thanh Toán' },
    { val: 'da_thanh_toan', label: 'Đã Thanh Toán' }
  ];

  function chuanHoaTrangThaiGhiChu(item) {
    const valid = ['chua_check', 'da_check', 'bao_thanh_toan', 'da_thanh_toan'];
    if (valid.includes(item?.trangThai)) return item.trangThai;
    return item?.daKiemTra === true ? 'da_thanh_toan' : 'chua_check';
  }

  function nhanTrangThaiGhiChu(trangThai) {
    return TRANG_THAI_GHI_CHU.find(t => t.val === trangThai)?.label || 'Chưa check';
  }

  async function goiApiGhiChu(url, options = {}) {
    const response = await fetch(url, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Thao tác thất bại.');
    return result.data;
  }

  async function renderQuickNotes() {
    document.querySelector('.order-check-bar').hidden = true;
    el('ocBulk').hidden = true;
    el('ocSummary').textContent = '';
    if (!quickNotesState.ky) quickNotesState.ky = kyMacDinhGhiChu();

    const body = el('ocBody');
    const [namHienTai, thangHienTai] = quickNotesState.ky.split('-').map(Number);
    const nowYear = new Date().getFullYear();
    const years = Array.from({ length: 7 }, (_, i) => nowYear - 5 + i).reverse();
    if (!years.includes(namHienTai)) years.unshift(namHienTai);

    if (!body.querySelector('.oc-quick-notes')) {
      body.innerHTML = `<div class="oc-quick-notes">
        <div class="oc-quick-notes-head">
          <div>
            <h3>Checklist công nợ KTDV theo tháng</h3>
            <p>Theo dõi nhanh khách hàng KTDV cần tính công nợ mỗi tháng. Tick ô kiểm tra để đánh dấu hoàn tất.</p>
          </div>
          <div class="oc-qn-progress" id="ocQnProgress"></div>
        </div>
        <div class="oc-qn-toolbar">
          <div class="oc-qn-period">
            <select id="ocQnMonth" class="form-select" aria-label="Chọn tháng">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${i + 1 === thangHienTai ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select>
            <select id="ocQnYear" class="form-select" aria-label="Chọn năm">${years.map(y => `<option value="${y}" ${y === namHienTai ? 'selected' : ''}>Năm ${y}</option>`).join('')}</select>
          </div>
          <div class="oc-qn-filters" id="ocQnFilters">
            <button type="button" data-status="all" class="${quickNotesState.trangThai === 'all' ? 'is-active' : ''}">Tất cả <span class="oc-qn-count" data-count="tong">0</span></button>
            <button type="button" data-status="chua_check" class="${quickNotesState.trangThai === 'chua_check' ? 'is-active' : ''}">Chưa check <span class="oc-qn-count" data-count="chuaCheck">0</span></button>
            <button type="button" data-status="da_check" class="${quickNotesState.trangThai === 'da_check' ? 'is-active' : ''}">Đã Check <span class="oc-qn-count" data-count="daCheck">0</span></button>
            <button type="button" data-status="bao_thanh_toan" class="${quickNotesState.trangThai === 'bao_thanh_toan' ? 'is-active' : ''}">Báo TT <span class="oc-qn-count" data-count="baoThanhToan">0</span></button>
            <button type="button" data-status="da_thanh_toan" class="${quickNotesState.trangThai === 'da_thanh_toan' ? 'is-active' : ''}">Đã TT <span class="oc-qn-count" data-count="daThanhToan">0</span></button>
          </div>
          <input id="ocQnSearch" class="form-input oc-qn-search" placeholder="Tìm khách hàng / ghi chú..." value="${esc(quickNotesState.q)}">
          <div class="oc-qn-actions-bar">
            <button type="button" class="btn btn-secondary oc-qn-sync-ktdv" title="Tự động lấy khách hàng KTDV có đơn trong tháng"><i class="fa-solid fa-users-viewfinder"></i> Lấy KH KTDV tháng này</button>
            <button type="button" class="btn btn-secondary oc-qn-sync-debt" title="Điền số tiền công nợ tháng từ dữ liệu đơn hàng"><i class="fa-solid fa-calculator"></i> Lấy số tiền từ DL</button>
            <button type="button" class="btn btn-secondary oc-qn-copy-prev" title="Sao chép danh sách từ tháng trước (chưa check)"><i class="fa-solid fa-copy"></i> Copy tháng trước</button>
            <button type="button" class="btn btn-primary oc-note-add"><i class="fa-solid fa-plus"></i> Thêm khách</button>
            <button type="button" class="btn oc-qn-delete-all" title="Xóa toàn bộ danh sách trong kỳ đang chọn"><i class="fa-solid fa-trash-can"></i> Xóa danh sách</button>
          </div>
        </div>
        <div class="oc-quick-note-sheet" id="ocQnSheet">
          <div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách...</div>
        </div>
        <div class="oc-qn-pagination" id="ocQnPagination" hidden></div>
      </div>`;
      ganSuKienKhungGhiChu(body);
    }

    await taiDanhSachGhiChu();
  }

  function ganSuKienKhungGhiChu(body) {
    const capNhatKy = () => {
      const m = Number(el('ocQnMonth')?.value || 1);
      const y = Number(el('ocQnYear')?.value || new Date().getFullYear());
      quickNotesState.ky = `${y}-${String(m).padStart(2, '0')}`;
      quickNotesState.page = 1;
      taiDanhSachGhiChu();
    };
    el('ocQnMonth')?.addEventListener('change', capNhatKy);
    el('ocQnYear')?.addEventListener('change', capNhatKy);

    el('ocQnFilters')?.addEventListener('click', event => {
      const btn = event.target.closest('button[data-status]');
      if (!btn) return;
      quickNotesState.trangThai = btn.dataset.status;
      quickNotesState.page = 1;
      el('ocQnFilters').querySelectorAll('button').forEach(b => b.classList.toggle('is-active', b === btn));
      taiDanhSachGhiChu();
    });

    el('ocQnSearch')?.addEventListener('input', event => {
      quickNotesState.q = event.target.value.trim();
      quickNotesState.page = 1;
      clearTimeout(quickNotesState.debounceTimer);
      quickNotesState.debounceTimer = setTimeout(() => { taiDanhSachGhiChu(); }, 350);
    });

    body.querySelector('.oc-qn-sync-ktdv')?.addEventListener('click', () => {
      moPopupChonKtdv();
    });

    body.querySelector('.oc-qn-sync-debt')?.addEventListener('click', async () => {
      const tong = Number(body.querySelector('[data-count="tong"]')?.textContent || 0);
      if (tong <= 0) {
        if (typeof showAppToast === 'function') showAppToast('Chưa có khách hàng nào trong kỳ này.');
        return;
      }
      if (!confirm(`Lấy số tiền công nợ ${dinhDangKy(quickNotesState.ky)} từ dữ liệu đơn hàng cho toàn bộ ${tong} dòng?`)) return;
      const btn = body.querySelector('.oc-qn-sync-debt');
      btn.disabled = true;
      try {
        const data = await goiApiGhiChu(`${API_URL}/check-notes/lay-so-tien-du-lieu`, {
          method: 'POST',
          body: JSON.stringify({ ky: quickNotesState.ky, ghiDe: true })
        });
        if (typeof showAppToast === 'function') {
          showAppToast(`Đã cập nhật số tiền cho ${data.daCapNhat}/${data.tongDong} khách hàng.`);
        }
        await taiDanhSachGhiChu();
      } catch (error) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    body.querySelector('.oc-qn-copy-prev')?.addEventListener('click', async () => {
      const btn = body.querySelector('.oc-qn-copy-prev');
      btn.disabled = true;
      try {
        const data = await goiApiGhiChu(`${API_URL}/check-notes/sao-chep-thang-truoc`, {
          method: 'POST',
          body: JSON.stringify({ ky: quickNotesState.ky })
        });
        if (typeof showAppToast === 'function') {
          showAppToast(`Đã copy từ ${dinhDangKy(data.tuKy)}: thêm ${data.themMoi} KH, giữ nguyên ${data.daTonTai} KH đã có.`);
        }
        quickNotesState.page = 1;
        await taiDanhSachGhiChu();
      } catch (error) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    body.querySelector('.oc-note-add')?.addEventListener('click', () => moHangThemKhach(body));

    body.querySelector('.oc-qn-delete-all')?.addEventListener('click', async () => {
      const tong = Number(body.querySelector('[data-count="tong"]')?.textContent || 0);
      if (tong <= 0) {
        if (typeof showAppToast === 'function') showAppToast('Danh sách kỳ này đang trống.');
        return;
      }
      if (!confirm(`Xóa toàn bộ ${tong} khách hàng trong danh sách ${dinhDangKy(quickNotesState.ky)}? Hành động này không thể hoàn tác.`)) return;
      const btn = body.querySelector('.oc-qn-delete-all');
      btn.disabled = true;
      try {
        const data = await goiApiGhiChu(`${API_URL}/check-notes?ky=${encodeURIComponent(quickNotesState.ky)}`, {
          method: 'DELETE'
        });
        if (typeof showAppToast === 'function') {
          showAppToast(`Đã xóa ${data.daXoa} dòng khỏi ${dinhDangKy(data.ky)}.`);
        }
        quickNotesState.page = 1;
        await taiDanhSachGhiChu();
      } catch (error) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function moPopupChonKtdv() {
    document.getElementById('ocQnKtdvPickerModal')?.remove();
    const picker = {
      selected: new Map(),
      q: '',
      chiCoDonThang: false,
      page: 1,
      limit: 100,
      reqSeq: 0,
      debounceTimer: null,
      currentItems: []
    };

    document.body.insertAdjacentHTML('beforeend', `<div class="oc-qn-picker-backdrop" id="ocQnKtdvPickerModal" role="dialog" aria-modal="true" aria-label="Chọn khách hàng KTDV">
      <div class="oc-qn-picker-dialog">
        <div class="oc-qn-picker-head">
          <div>
            <h3><i class="fa-solid fa-users-viewfinder"></i> Chọn khách hàng KTDV — ${esc(dinhDangKy(quickNotesState.ky))}</h3>
            <p>Tích chọn các khách hàng Kế toán Dịch vụ muốn đưa vào danh sách theo dõi tháng này.</p>
          </div>
          <button type="button" class="order-check-close oc-qn-picker-close" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="oc-qn-picker-toolbar">
          <input type="search" class="form-input oc-qn-picker-search" placeholder="Tìm tên, mã KH, công ty, MST...">
          <label class="oc-qn-picker-only-month"><input type="checkbox" class="oc-qn-picker-month-cb"> Chỉ KH có đơn tháng này</label>
          <div class="oc-qn-picker-quick">
            <button type="button" class="btn btn-secondary oc-qn-picker-select-page">Chọn cả trang</button>
            <button type="button" class="btn btn-secondary oc-qn-picker-clear">Bỏ chọn</button>
          </div>
        </div>
        <div class="oc-qn-picker-list" id="ocQnPickerList">
          <div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách KTDV...</div>
        </div>
        <div class="oc-qn-picker-footer">
          <div class="oc-qn-picker-paging" id="ocQnPickerPaging"></div>
          <div class="oc-qn-picker-submit-group">
            <button type="button" class="btn btn-secondary oc-qn-picker-cancel">Hủy</button>
            <button type="button" class="btn btn-primary oc-qn-picker-submit" disabled><i class="fa-solid fa-plus"></i> Đưa vào danh sách (<span id="ocQnPickerCount">0</span>)</button>
          </div>
        </div>
      </div>
    </div>`);

    const modal = document.getElementById('ocQnKtdvPickerModal');
    const listBox = document.getElementById('ocQnPickerList');
    const pagingBox = document.getElementById('ocQnPickerPaging');
    const submitBtn = modal.querySelector('.oc-qn-picker-submit');
    const countSpan = document.getElementById('ocQnPickerCount');

    const dongPopup = () => modal.remove();
    const capNhatSoChon = () => {
      const n = picker.selected.size;
      if (countSpan) countSpan.textContent = String(n);
      if (submitBtn) submitBtn.disabled = n === 0;
    };

    const taiDanhSachKtdv = async () => {
      const seq = ++picker.reqSeq;
      listBox.innerHTML = '<div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách KTDV...</div>';
      try {
        const params = new URLSearchParams({
          ky: quickNotesState.ky,
          q: picker.q,
          chiCoDonThang: picker.chiCoDonThang ? '1' : '0',
          page: String(picker.page),
          limit: String(picker.limit)
        });
        const data = await goiApiGhiChu(`${API_URL}/check-notes/danh-sach-ktdv?${params}`);
        if (seq !== picker.reqSeq || !modal.isConnected) return;
        picker.currentItems = data.items || [];
        veDanhSachPicker(picker.currentItems);
        vePhanTrangPicker(data.meta || { page: 1, total: 0, totalPages: 1 });
      } catch (error) {
        if (seq !== picker.reqSeq || !modal.isConnected) return;
        listBox.innerHTML = `<div class="order-check-empty">Lỗi: ${esc(error.message)}</div>`;
        if (pagingBox) pagingBox.innerHTML = '';
      }
    };

    const veDanhSachPicker = items => {
      if (!items.length) {
        listBox.innerHTML = '<div class="order-check-empty">Không tìm thấy khách hàng KTDV phù hợp.</div>';
        return;
      }
      listBox.innerHTML = items.map(kh => {
        const id = String(kh._id);
        const daCo = kh.daCoTrongDanhSach === true;
        const checked = daCo || picker.selected.has(id);
        const metaText = [kh.code, kh.company, kh.phone].filter(Boolean).join(' · ');
        return `<label class="oc-qn-picker-item ${daCo ? 'is-existing' : ''}">
          <input type="checkbox" class="oc-qn-picker-cb" data-id="${esc(id)}" data-name="${esc(kh.name)}" ${checked ? 'checked' : ''} ${daCo ? 'disabled' : ''}>
          <div class="oc-qn-picker-info">
            <strong>${esc(kh.name)}</strong>
            ${metaText ? `<small>${esc(metaText)}</small>` : ''}
          </div>
          <div class="oc-qn-picker-badges">
            ${kh.coDonTrongThang ? '<span class="oc-qn-picker-badge is-month">Có đơn tháng này</span>' : ''}
            ${daCo ? '<span class="oc-qn-picker-badge is-added">Đã có trong DS</span>' : ''}
          </div>
        </label>`;
      }).join('');
    };

    const vePhanTrangPicker = meta => {
      const total = Number(meta.total || 0);
      const page = Number(meta.page || 1);
      const totalPages = Math.max(1, Number(meta.totalPages || 1));
      if (!total) {
        pagingBox.innerHTML = '';
        return;
      }
      pagingBox.innerHTML = `<span>Trang <strong>${page}/${totalPages}</strong> (Tổng ${total} KH KTDV)</span>
        <button type="button" class="btn btn-secondary oc-qn-picker-prev" ${page <= 1 ? 'disabled' : ''}>Trước</button>
        <button type="button" class="btn btn-secondary oc-qn-picker-next" ${page >= totalPages ? 'disabled' : ''}>Sau</button>`;
      pagingBox.querySelector('.oc-qn-picker-prev')?.addEventListener('click', () => {
        if (picker.page > 1) { picker.page -= 1; taiDanhSachKtdv(); }
      });
      pagingBox.querySelector('.oc-qn-picker-next')?.addEventListener('click', () => {
        if (picker.page < totalPages) { picker.page += 1; taiDanhSachKtdv(); }
      });
    };

    modal.addEventListener('click', event => { if (event.target === modal) dongPopup(); });
    modal.querySelector('.oc-qn-picker-close')?.addEventListener('click', dongPopup);
    modal.querySelector('.oc-qn-picker-cancel')?.addEventListener('click', dongPopup);

    modal.querySelector('.oc-qn-picker-search')?.addEventListener('input', event => {
      picker.q = event.target.value.trim();
      picker.page = 1;
      clearTimeout(picker.debounceTimer);
      picker.debounceTimer = setTimeout(taiDanhSachKtdv, 300);
    });

    modal.querySelector('.oc-qn-picker-month-cb')?.addEventListener('change', event => {
      picker.chiCoDonThang = event.target.checked;
      picker.page = 1;
      taiDanhSachKtdv();
    });

    listBox.addEventListener('change', event => {
      const cb = event.target.closest('.oc-qn-picker-cb');
      if (!cb || cb.disabled) return;
      const id = cb.dataset.id;
      const ten = cb.dataset.name;
      if (cb.checked) picker.selected.set(id, { id, ten });
      else picker.selected.delete(id);
      capNhatSoChon();
    });

    modal.querySelector('.oc-qn-picker-select-page')?.addEventListener('click', () => {
      listBox.querySelectorAll('.oc-qn-picker-cb:not(:disabled)').forEach(cb => {
        cb.checked = true;
        picker.selected.set(cb.dataset.id, { id: cb.dataset.id, ten: cb.dataset.name });
      });
      capNhatSoChon();
    });

    modal.querySelector('.oc-qn-picker-clear')?.addEventListener('click', () => {
      picker.selected.clear();
      listBox.querySelectorAll('.oc-qn-picker-cb:not(:disabled)').forEach(cb => { cb.checked = false; });
      capNhatSoChon();
    });

    submitBtn?.addEventListener('click', async () => {
      if (!picker.selected.size) return;
      submitBtn.disabled = true;
      try {
        const data = await goiApiGhiChu(`${API_URL}/check-notes/dong-bo-ktdv`, {
          method: 'POST',
          body: JSON.stringify({
            ky: quickNotesState.ky,
            khachHangs: [...picker.selected.values()]
          })
        });
        dongPopup();
        if (typeof showAppToast === 'function') {
          showAppToast(`${dinhDangKy(data.ky)}: đã đưa ${data.themMoi} KH KTDV vào danh sách${data.daTonTai ? ` (${data.daTonTai} KH đã có sẵn)` : ''}.`);
        }
        quickNotesState.page = 1;
        await taiDanhSachGhiChu();
      } catch (error) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        submitBtn.disabled = false;
      }
    });

    taiDanhSachKtdv();
  }

  async function taiDanhSachGhiChu() {
    document.getElementById('ocQnSuggestPortal')?.remove();
    const sheet = el('ocQnSheet');
    const pagination = el('ocQnPagination');
    if (!sheet) return;
    const seq = ++quickNotesState.reqSeq;
    sheet.innerHTML = '<div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải danh sách...</div>';

    try {
      const params = new URLSearchParams({
        ky: quickNotesState.ky,
        trangThai: quickNotesState.trangThai,
        q: quickNotesState.q,
        page: String(quickNotesState.page),
        limit: String(quickNotesState.limit)
      });
      const data = await goiApiGhiChu(`${API_URL}/check-notes?${params}`);
      if (seq !== quickNotesState.reqSeq) return;

      capNhatTienDoGhiChu(data.thongKe || { tong: 0, daKiemTra: 0, chuaKiemTra: 0 });
      veBangGhiChu(sheet, data.items || [], data.meta || { page: 1, limit: quickNotesState.limit, total: 0, totalPages: 1 });
      vePhanTrangGhiChu(pagination, data.meta || { page: 1, limit: quickNotesState.limit, total: 0, totalPages: 1 });
    } catch (error) {
      if (seq !== quickNotesState.reqSeq) return;
      sheet.innerHTML = `<div class="order-check-empty">Lỗi: ${esc(error.message)}</div>`;
      if (pagination) pagination.hidden = true;
    }
  }

  function capNhatTienDoGhiChu(thongKe) {
    const tong = Number(thongKe?.tong || 0);
    const chuaCheck = Number(thongKe?.chuaCheck ?? thongKe?.chuaKiemTra ?? 0);
    const daCheck = Number(thongKe?.daCheck || 0);
    const baoThanhToan = Number(thongKe?.baoThanhToan || 0);
    const daThanhToan = Number(thongKe?.daThanhToan ?? thongKe?.daKiemTra ?? 0);
    const tongSoTien = Number(thongKe?.tongSoTien || 0);
    const phanTram = tong > 0 ? Math.round((daThanhToan / tong) * 100) : 0;

    const progress = el('ocQnProgress');
    if (progress) {
      progress.innerHTML = `<div class="oc-qn-progress-text">Đã thanh toán <strong>${daThanhToan}/${tong} KH</strong> (${phanTram}%) · Tổng tiền: <strong>${money(tongSoTien)} đ</strong></div>
        <div class="oc-qn-progress-bar"><span style="width:${phanTram}%"></span></div>`;
    }
    const filters = el('ocQnFilters');
    if (filters) {
      const map = { tong, chuaCheck, daCheck, baoThanhToan, daThanhToan };
      Object.entries(map).forEach(([key, val]) => {
        const badge = filters.querySelector(`[data-count="${key}"]`);
        if (badge) badge.textContent = String(val);
      });
    }
  }

  function veBangGhiChu(sheet, items, meta) {
    const offset = ((meta.page || 1) - 1) * (meta.limit || quickNotesState.limit);
    const rowsHtml = items.map((item, index) => {
      const trangThai = chuanHoaTrangThaiGhiChu(item);
      const daThanhToan = trangThai === 'da_thanh_toan';
      const checkInfo = trangThai !== 'chua_check' && item.kiemTraLuc
        ? `${nhanTrangThaiGhiChu(trangThai)} · ${esc(item.kiemTraBoi || '--')} · ${esc(new Date(item.kiemTraLuc).toLocaleString('vi-VN'))}`
        : nhanNguonGhiChu(item.nguon);
      const optionsHtml = TRANG_THAI_GHI_CHU.map(t => `<option value="${t.val}" ${t.val === trangThai ? 'selected' : ''}>${t.label}</option>`).join('');
      const coSoTien = item.soTien !== null && item.soTien !== undefined;
      const noHeThong = Number(item.noHeThong || 0);
      const soDonHeThong = Number(item.soDonHeThong || 0);
      return `<tr class="oc-quick-note-row ${daThanhToan ? 'is-checked' : ''}" data-note-id="${esc(item._id)}">
        <td class="oc-note-index">${offset + index + 1}</td>
        <td class="oc-qn-check-col">
          <select class="form-select oc-qn-status oc-qn-status--${trangThai}" data-prev="${trangThai}" aria-label="Trạng thái ${esc(item.ten)}">${optionsHtml}</select>
        </td>
        <td>
          <input class="form-input oc-quick-note-name" value="${esc(item.ten)}" readonly aria-label="Tên khách hàng">
          <div class="oc-qn-meta"><span class="oc-qn-badge ${daThanhToan ? 'is-done' : ''}">${checkInfo}</span></div>
        </td>
        <td class="oc-qn-amount-col">
          <input type="text" inputmode="numeric" class="form-input oc-qn-amount" value="${coSoTien ? money(item.soTien) : ''}" placeholder="Nhập số tiền..." aria-label="Số tiền ${esc(item.ten)}">
          <div class="oc-qn-debt-hint">
            <span>DL tháng: <strong>${money(noHeThong)}</strong> (${soDonHeThong} đơn)</span>
            <button type="button" class="oc-qn-fill-debt" data-amount="${noHeThong}" title="Điền & lưu số tiền từ dữ liệu tháng">Lấy số</button>
          </div>
        </td>
        <td><textarea class="form-input oc-quick-note-input" maxlength="2000" placeholder="Ghi chú công nợ, tình trạng đối chiếu...">${esc(item.noiDung || '')}</textarea></td>
        <td><strong>${esc(item.capNhatBoi || '--')}</strong><small>${item.updatedAt ? esc(new Date(item.updatedAt).toLocaleString('vi-VN')) : '--'}</small></td>
        <td>
          <div class="oc-qn-actions">
            <button type="button" class="btn btn-success oc-quick-note-save" title="Lưu ghi chú (Ctrl+Enter)"><i class="fa-solid fa-floppy-disk"></i> Lưu</button>
            <button type="button" class="btn oc-qn-delete" title="Xóa khỏi kỳ này"><i class="fa-solid fa-trash"></i></button>
          </div>
        </td>
      </tr>`;
    }).join('');

    const emptyHtml = `<tr><td colspan="7" class="oc-quick-note-empty">Chưa có khách hàng nào trong ${esc(dinhDangKy(quickNotesState.ky))}. Bấm <strong>Lấy KH KTDV tháng này</strong>, <strong>Copy tháng trước</strong> hoặc <strong>Thêm khách</strong>.</td></tr>`;

    sheet.innerHTML = `<table>
      <thead><tr><th class="oc-note-index">STT</th><th class="oc-qn-check-col">Trạng thái</th><th>Khách hàng KTDV / Nhóm</th><th class="oc-qn-amount-col">Số tiền (đ)</th><th>Ghi chú nhanh</th><th>Cập nhật</th><th>Thao tác</th></tr></thead>
      <tbody>${rowsHtml || emptyHtml}</tbody>
    </table>`;

    ganSuKienBangGhiChu(sheet);
  }

  function ganSuKienBangGhiChu(sheet) {
    sheet.querySelectorAll('.oc-qn-status').forEach(select => {
      select.addEventListener('change', async () => {
        const row = select.closest('.oc-quick-note-row');
        const id = row?.dataset.noteId;
        if (!id) return;
        const trangThai = select.value;
        const prev = select.dataset.prev || 'chua_check';
        select.disabled = true;
        try {
          await goiApiGhiChu(`${API_URL}/check-notes/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ trangThai })
          });
          if (typeof showAppToast === 'function') {
            showAppToast(`Đã chuyển sang: ${nhanTrangThaiGhiChu(trangThai)}.`);
          }
          await taiDanhSachGhiChu();
        } catch (error) {
          select.value = prev;
          if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        } finally {
          select.disabled = false;
        }
      });
    });

    sheet.querySelectorAll('.oc-qn-amount').forEach(input => {
      input.addEventListener('focus', () => {
        const raw = input.value.replace(/[^\d]/g, '');
        input.value = raw;
        input.select();
      });
      input.addEventListener('input', () => {
        input.value = input.value.replace(/[^\d]/g, '');
      });
      input.addEventListener('blur', () => {
        const raw = input.value.replace(/[^\d]/g, '');
        input.value = raw ? money(Number(raw)) : '';
      });
      input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          input.closest('.oc-quick-note-row')?.querySelector('.oc-quick-note-save')?.click();
        }
      });
    });

    sheet.querySelectorAll('.oc-qn-fill-debt').forEach(button => {
      button.addEventListener('click', async () => {
        const row = button.closest('.oc-quick-note-row');
        const id = row?.dataset.noteId;
        const amount = Number(button.dataset.amount || 0);
        if (!id) return;
        button.disabled = true;
        try {
          await goiApiGhiChu(`${API_URL}/check-notes/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ soTien: amount })
          });
          if (typeof showAppToast === 'function') showAppToast(`Đã lấy số tiền ${money(amount)} đ.`);
          await taiDanhSachGhiChu();
        } catch (error) {
          if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        } finally {
          button.disabled = false;
        }
      });
    });

    sheet.querySelectorAll('.oc-quick-note-save').forEach(button => {
      button.addEventListener('click', async () => {
        const row = button.closest('.oc-quick-note-row');
        const id = row?.dataset.noteId;
        const input = row?.querySelector('.oc-quick-note-input');
        const amountInput = row?.querySelector('.oc-qn-amount');
        if (!id || !input) return;
        const rawTien = String(amountInput?.value || '').replace(/[^\d]/g, '');
        const soTien = rawTien === '' ? null : Number(rawTien);
        button.disabled = true;
        try {
          await goiApiGhiChu(`${API_URL}/check-notes/${encodeURIComponent(id)}`, {
            method: 'PATCH',
            body: JSON.stringify({ noiDung: input.value, soTien })
          });
          if (typeof showAppToast === 'function') showAppToast('Đã lưu số tiền & ghi chú.');
          await taiDanhSachGhiChu();
        } catch (error) {
          if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        } finally {
          button.disabled = false;
        }
      });
    });

    sheet.querySelectorAll('.oc-quick-note-input').forEach(textarea => {
      textarea.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault();
          textarea.closest('.oc-quick-note-row')?.querySelector('.oc-quick-note-save')?.click();
        }
      });
    });

    sheet.querySelectorAll('.oc-qn-delete').forEach(button => {
      button.addEventListener('click', async () => {
        const row = button.closest('.oc-quick-note-row');
        const id = row?.dataset.noteId;
        const ten = row?.querySelector('.oc-quick-note-name')?.value || 'dòng này';
        if (!id || !confirm(`Xóa "${ten}" khỏi danh sách ${dinhDangKy(quickNotesState.ky)}?`)) return;
        button.disabled = true;
        try {
          await goiApiGhiChu(`${API_URL}/check-notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
          if (typeof showAppToast === 'function') showAppToast('Đã xóa khỏi danh sách.');
          await taiDanhSachGhiChu();
        } catch (error) {
          if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        } finally {
          button.disabled = false;
        }
      });
    });
  }

  function moHangThemKhach(body) {
    const tbody = body.querySelector('#ocQnSheet tbody');
    if (!tbody) return;
    const existing = tbody.querySelector('.oc-quick-note-new');
    if (existing) {
      existing.querySelector('.oc-quick-note-name')?.focus();
      return;
    }
    tbody.querySelector('.oc-quick-note-empty')?.closest('tr')?.remove();
    tbody.insertAdjacentHTML('afterbegin', `<tr class="oc-quick-note-row oc-quick-note-new">
      <td class="oc-note-index">+</td>
      <td class="oc-qn-check-col">
        <select class="form-select oc-qn-status oc-qn-new-status" aria-label="Trạng thái">
          ${TRANG_THAI_GHI_CHU.map(t => `<option value="${t.val}">${t.label}</option>`).join('')}
        </select>
      </td>
      <td>
        <div class="oc-qn-suggest-wrap">
          <input class="form-input oc-quick-note-name" maxlength="120" placeholder="Gõ tìm KH KTDV hoặc nhập tên..." autocomplete="off" aria-label="Tên khách hàng">
        </div>
      </td>
      <td class="oc-qn-amount-col"><input type="text" inputmode="numeric" class="form-input oc-qn-amount oc-qn-new-amount" placeholder="Nhập số tiền..." aria-label="Số tiền"></td>
      <td><textarea class="form-input oc-quick-note-input" maxlength="2000" placeholder="Ghi chú công nợ, tình trạng đối chiếu..."></textarea></td>
      <td><strong>Hàng mới</strong><small>Chưa lưu</small></td>
      <td>
        <div class="oc-qn-actions">
          <button type="button" class="btn btn-success oc-quick-note-create"><i class="fa-solid fa-floppy-disk"></i> Lưu</button>
          <button type="button" class="btn oc-qn-cancel-new" title="Hủy"><i class="fa-solid fa-xmark"></i></button>
        </div>
      </td>
    </tr>`);

    const row = tbody.querySelector('.oc-quick-note-new');
    const nameInput = row.querySelector('.oc-quick-note-name');
    document.getElementById('ocQnSuggestPortal')?.remove();
    const suggestList = document.createElement('div');
    suggestList.id = 'ocQnSuggestPortal';
    suggestList.className = 'oc-qn-suggest-list';
    suggestList.hidden = true;
    document.body.appendChild(suggestList);
    let selectedCustomerId = null;

    const anGoiY = () => { suggestList.hidden = true; };
    const dinhViGoiY = () => {
      if (!nameInput.isConnected) return anGoiY();
      const rect = nameInput.getBoundingClientRect();
      const duoi = window.innerHeight - rect.bottom - 12;
      const rong = Math.max(rect.width, 280);
      suggestList.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - rong - 8))}px`;
      suggestList.style.width = `${rong}px`;
      if (duoi < 180 && rect.top > 200) {
        suggestList.style.top = 'auto';
        suggestList.style.bottom = `${window.innerHeight - rect.top + 4}px`;
        suggestList.style.maxHeight = `${Math.min(280, rect.top - 12)}px`;
      } else {
        suggestList.style.bottom = 'auto';
        suggestList.style.top = `${rect.bottom + 4}px`;
        suggestList.style.maxHeight = `${Math.max(140, Math.min(280, duoi))}px`;
      }
    };

    const taiGoiY = async q => {
      try {
        const items = await goiApiGhiChu(`${API_URL}/check-notes/goi-y-ktdv?q=${encodeURIComponent(q)}`);
        if (!row.isConnected) { suggestList.remove(); return; }
        if (!items.length) return anGoiY();
        suggestList.innerHTML = items.map(kh => `<button type="button" class="oc-qn-suggest-item" data-id="${esc(kh._id)}" data-name="${esc(kh.name)}"><strong>${esc(kh.name)}</strong>${kh.company ? `<small>${esc(kh.company)}</small>` : ''}</button>`).join('');
        dinhViGoiY();
        suggestList.hidden = false;
      } catch (e) {
        anGoiY();
      }
    };

    nameInput.addEventListener('focus', () => taiGoiY(nameInput.value.trim()));
    nameInput.addEventListener('input', () => {
      selectedCustomerId = null;
      clearTimeout(quickNotesState.suggestTimer);
      quickNotesState.suggestTimer = setTimeout(() => taiGoiY(nameInput.value.trim()), 300);
    });
    suggestList.addEventListener('mousedown', event => {
      const btn = event.target.closest('.oc-qn-suggest-item');
      if (!btn) return;
      event.preventDefault();
      nameInput.value = btn.dataset.name || '';
      selectedCustomerId = btn.dataset.id || null;
      anGoiY();
      row.querySelector('.oc-quick-note-input')?.focus();
    });
    nameInput.addEventListener('blur', () => { setTimeout(anGoiY, 150); });

    row.querySelector('.oc-qn-cancel-new').addEventListener('click', () => {
      suggestList.remove();
      row.remove();
      if (!tbody.children.length) taiDanhSachGhiChu();
    });

    row.querySelector('.oc-quick-note-create').addEventListener('click', async () => {
      const ten = nameInput.value.trim();
      if (!ten) return nameInput.focus();
      const createBtn = row.querySelector('.oc-quick-note-create');
      const rawTien = String(row.querySelector('.oc-qn-new-amount')?.value || '').replace(/[^\d]/g, '');
      const soTien = rawTien === '' ? null : Number(rawTien);
      createBtn.disabled = true;
      try {
        await goiApiGhiChu(`${API_URL}/check-notes`, {
          method: 'POST',
          body: JSON.stringify({
            ky: quickNotesState.ky,
            ten,
            khachHangId: selectedCustomerId,
            trangThai: row.querySelector('.oc-qn-new-status')?.value || 'chua_check',
            soTien,
            noiDung: row.querySelector('.oc-quick-note-input').value
          })
        });
        suggestList.remove();
        if (typeof showAppToast === 'function') showAppToast('Đã thêm khách vào checklist.');
        await taiDanhSachGhiChu();
      } catch (error) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'error');
        createBtn.disabled = false;
      }
    });

    nameInput.focus();
  }

  function vePhanTrangGhiChu(container, meta) {
    if (!container) return;
    const total = Number(meta.total || 0);
    const page = Number(meta.page || 1);
    const totalPages = Math.max(1, Number(meta.totalPages || 1));
    const limit = Number(meta.limit || quickNotesState.limit);

    if (!total) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    container.innerHTML = `<span class="oc-qn-page-info">Trang <strong>${page}/${totalPages}</strong> (Tổng ${total} KH)</span>
      <div class="oc-qn-page-controls">
        <select class="form-select oc-qn-limit" aria-label="Số dòng mỗi trang">
          ${[20, 50, 100].map(n => `<option value="${n}" ${n === limit ? 'selected' : ''}>${n} dòng/trang</option>`).join('')}
        </select>
        <button type="button" class="btn btn-secondary oc-qn-prev" ${page <= 1 ? 'disabled' : ''}>Trước</button>
        <button type="button" class="btn btn-secondary oc-qn-next" ${page >= totalPages ? 'disabled' : ''}>Sau</button>
      </div>`;

    container.querySelector('.oc-qn-limit')?.addEventListener('change', event => {
      quickNotesState.limit = Number(event.target.value) || 50;
      quickNotesState.page = 1;
      taiDanhSachGhiChu();
    });
    container.querySelector('.oc-qn-prev')?.addEventListener('click', () => {
      if (quickNotesState.page > 1) {
        quickNotesState.page -= 1;
        taiDanhSachGhiChu();
      }
    });
    container.querySelector('.oc-qn-next')?.addEventListener('click', () => {
      if (quickNotesState.page < totalPages) {
        quickNotesState.page += 1;
        taiDanhSachGhiChu();
      }
    });
  }

  function visibleItems() {
    const q = (el('ocSearch')?.value || '').trim().toLowerCase();
    if (!q) return state.items;
    return state.items.filter(o => [o['Mã Đơn Hàng'], o['Tên Khách Hàng'], o['Tên Công Ty '], o['Nhân Viên Đăng Ký'], o.NCC].some(v => String(v || '').toLowerCase().includes(q)));
  }

  function debtOf(order) {
    if (order.debtValue !== undefined && Number.isFinite(Number(order.debtValue))) return Math.max(0, Number(order.debtValue));
    if (order['Còn lại'] !== undefined && order['Còn lại'] !== '') {
      return Math.max(0, moneyNumber(order['Còn lại']));
    }
    return Math.max(0, moneyNumber(order['Thực Thu']) - moneyNumber(order['KH Thanh Toán']));
  }

  function payOptions(current) {
    const list = typeof getOrderPaymentMethodOptions === 'function' ? [...getOrderPaymentMethodOptions(current || '')] : [];
    if (current && !list.includes(current)) list.unshift(current);
    return list.includes('') ? list : ['', ...list];
  }

  function statusColorClass(value) {
    const status = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (status.includes('tu choi')) return 'oc-status--rejected';
    if (status.includes('hoan tat') || status.includes('thanh toan') || status.includes('kich hoat')) return 'oc-status--success';
    if (status.includes('dang xu ly')) return 'oc-status--processing';
    if (status.includes('da duyet')) return 'oc-status--approved';
    if (status.includes('da dang ky')) return 'oc-status--registered';
    if (status.includes('soan ho so')) return 'oc-status--draft';
    return 'oc-status--default';
  }

  function render() {
    const items = visibleItems();
    const totalDebt = state.type !== 'inactive' ? items.reduce((sum, o) => sum + debtOf(o), 0) : 0;
    el('ocSummary').textContent = `${state.total} đơn${state.total > state.items.length ? ` (hiện ${state.items.length})` : ''}${state.type !== 'inactive' ? ` • Còn nợ ${money(totalDebt)} đ` : ''}`;
    if (!items.length) { el('ocBody').innerHTML = '<div class="order-check-empty"><i class="fa-solid fa-circle-check"></i> Không có đơn nào cần xử lý.</div>'; return; }
    const rows = items.map(o => {
      const id = esc(o._id);
      const current = o['TÌNH TRẠNG'] || 'Soạn Hồ Sơ';
      const options = typeof getProductStatusOptions === 'function' ? getProductStatusOptions(o['LOẠI SẢN PHẨM'] || '') : [current];
      if (!options.includes(current)) options.unshift(current);
      const nhieuSanPham = o.laDonNhieuSanPham === true;
      const motDongChiTiet = laDon1DongChiTiet(o);
      const choSuaTrucTiep = !nhieuSanPham || motDongChiTiet;
      const macDinh = giaTriMacDinhDong(o);
      const ghiChu = String(o['Ghi Chú'] || '').trim();
      const tenGoi = nhieuSanPham
        ? (Array.isArray(o.chiTietSanPham) ? [...new Set(o.chiTietSanPham.map(dong => String(dong?.tenSanPham || '').trim()).filter(Boolean))].join(' • ') : '')
        : String(o['Gói '] || '');
      const nccHienThi = nhieuSanPham
        ? [...new Set((o.chiTietSanPham || []).map(dong => String(dong?.ncc || '').trim()).filter(Boolean))].join(' • ') || o.NCC
        : o.NCC;
      return `<tr data-id="${id}"><td><input type="checkbox" class="oc-select" ${selected.has(String(o._id)) ? 'checked' : ''}></td><td><strong>${esc(o['Mã Đơn Hàng'] || '--')}</strong><br><small>${esc(o['Ngày Đăng Ký'] || '--')}</small></td><td><strong class="oc-mst">${esc(o.MST || '--')}</strong><br><small class="oc-company-name">${esc(o['Tên Công Ty '] || '')}</small><div class="oc-company-actions"><button type="button" class="oc-icon-button oc-copy-mst" title="Copy MST" aria-label="Copy MST"><i class="fa-solid fa-copy"></i></button><button type="button" class="oc-icon-button oc-copy-company" title="Copy tên công ty và MST" aria-label="Copy tên công ty và MST"><i class="fa-solid fa-copy"></i></button><span class="oc-note-wrap"><button type="button" class="oc-icon-button oc-note-button ${ghiChu ? 'has-note' : ''}" title="${ghiChu ? 'Xem hoặc chỉnh sửa ghi chú' : 'Thêm ghi chú'}" aria-label="Ghi chú đơn hàng"><i class="fa-solid fa-comment-dots"></i>${ghiChu ? '<span class="oc-note-dot"></span>' : ''}</button>${ghiChu ? `<span class="oc-note-tooltip">${esc(ghiChu)}</span>` : ''}</span></div></td><td><strong class="oc-customer-name">${esc(o['Tên Khách Hàng'] || '--')}</strong><br><small>${esc(o['Nhân Viên Đăng Ký'] || '--')}</small></td><td><strong>${esc(nccHienThi || '--')}</strong><br><small title="${esc(tenGoi)}" class="oc-package-list">${esc(tenGoi || 'Không có tên gói')}</small></td><td class="num">${money(o['Thành Tiền'])}</td><td><input class="form-input oc-paid oc-actual${choSuaTrucTiep ? '' : ' oc-detail-trigger'}" type="text" inputmode="numeric" value="${money(macDinh.thucThu)}" ${choSuaTrucTiep ? '' : 'readonly title="Bấm để nhập Thực thu / Đã thanh toán theo từng sản phẩm"'}><div class="oc-amount-shortcuts"><button type="button" class="oc-full-inline">Full (${money(o['Thành Tiền'])})</button>${nhieuSanPham && !motDongChiTiet ? '<button type="button" class="oc-detail-actual" aria-expanded="false">Nhập TT / Đã thu</button>' : ''}</div></td><td><div class="oc-payment-cell"><input class="form-input oc-paid oc-customer-paid${choSuaTrucTiep ? '' : ' oc-detail-trigger'}" type="text" inputmode="numeric" value="${money(macDinh.daThu)}" ${choSuaTrucTiep ? '' : 'readonly title="Bấm để nhập Thực thu / Đã thanh toán theo từng sản phẩm"'}></div></td><td><input class="form-input oc-payment-date" type="date" value="${esc(macDinh.ngayIso)}">${o.ngayBaoThanhToan ? `<small class="oc-reported-at">Báo: ${esc(new Date(o.ngayBaoThanhToan).toLocaleString('vi-VN'))}</small>` : ''}</td><td class="num oc-debt-cell" style="color:#f43f5e;font-weight:700;">${money(debtOf(o))}</td><td><select class="form-select oc-status ${statusColorClass(current)}">${options.map(s => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><select class="form-select oc-pay" style="margin-top:.35rem">${payOptions(o['Hình Thức Thanh Toán']).map(s => `<option value="${esc(s)}" ${s === (o['Hình Thức Thanh Toán'] || '') ? 'selected' : ''}>${esc(s || '-- Chọn hình thức --')}</option>`).join('')}</select></td><td><div class="oc-actions"><button type="button" class="btn oc-upload-unc" title="Gửi phiếu UNC" aria-label="Gửi phiếu UNC"><i class="fa-solid fa-file-arrow-up"></i> UNC</button>${state.type === 'reported' ? '<button type="button" class="btn oc-unreport-payment" title="Gỡ khỏi Báo Thanh Toán (vẫn giữ lịch sử)" aria-label="Gỡ khỏi Báo Thanh Toán"><i class="fa-solid fa-circle-xmark"></i> Gỡ báo</button>' : `<button type="button" class="btn oc-report-payment" title="Báo Thanh Toán" aria-label="Báo Thanh Toán"><i class="fa-solid fa-bell"></i></button>`}<button type="button" class="btn btn-primary oc-save" title="Lưu thay đổi"><i class="fa-solid fa-floppy-disk"></i></button></div></td></tr>`;
    }).join('');
    el('ocBody').innerHTML = `<table><thead><tr><th><input type="checkbox" id="ocSelectAll" title="Chọn tất cả"></th><th>Mã đơn / Ngày ĐK</th><th>MST / Tên công ty</th><th>Khách hàng / Nhân viên</th><th>NCC / Gói cước</th><th style="text-align:right">Thành tiền</th><th style="text-align:right">Thực thu</th><th>Đã thanh toán</th><th>Ngày thanh toán</th><th style="text-align:right">Còn nợ</th><th>Trạng thái / Hình thức TT</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
    el('ocBody').querySelectorAll('.oc-full-inline').forEach(button => button.remove());
    el('ocBody').querySelectorAll('.oc-paid:not([readonly])').forEach(input => {
      input.addEventListener('focus', () => { input.value = String(moneyNumber(input.value)); input.select(); });
      input.addEventListener('input', () => {
        input.value = input.value.replace(/[^\d]/g, '');
        capNhatTrangThaiDong(input.closest('tr'));
      });
      input.addEventListener('blur', () => {
        input.value = money(input.value);
        capNhatTrangThaiDong(input.closest('tr'));
      });
    });
    el('ocBody').querySelectorAll('.oc-payment-date').forEach(input => {
      input.addEventListener('change', () => capNhatTrangThaiDong(input.closest('tr')));
    });
    syncBulk(items);
  }

  function docGiaTriDong(row) {
    const actual = Math.max(0, moneyInput(row?.querySelector('.oc-actual')));
    const paid = Math.max(0, moneyInput(row?.querySelector('.oc-customer-paid')));
    const ngayIso = String(row?.querySelector('.oc-payment-date')?.value || '').trim();
    return { actual, paid, ngayIso };
  }

  function capNhatTrangThaiDong(row) {
    if (!row) return;
    const order = state.items.find(o => String(o._id) === row.dataset.id);
    if (!order) return;
    const { actual, paid, ngayIso } = docGiaTriDong(row);
    const macDinh = giaTriMacDinhDong(order);
    const choSuaTrucTiep = !order.laDonNhieuSanPham || laDon1DongChiTiet(order);
    if (choSuaTrucTiep) {
      const debtCell = row.querySelector('.oc-debt-cell');
      if (debtCell) debtCell.textContent = money(Math.max(0, actual - paid));
    }
    const daSua = (choSuaTrucTiep && (actual !== macDinh.thucThu || paid !== macDinh.daThu)) || ngayIso !== macDinh.ngayIso;
    row.querySelector('.oc-save')?.classList.toggle('is-dirty', daSua);
  }

  function syncBulk(items = visibleItems()) {
    const ids = new Set(items.map(o => String(o._id)));
    [...selected].forEach(id => { if (!ids.has(id)) selected.delete(id); });
    el('ocBulk').hidden = selected.size === 0;
    const nutGoHangLoat = el('ocBulkUnreport');
    if (nutGoHangLoat) nutGoHangLoat.hidden = state.type !== 'reported';
    el('ocSelCount').textContent = `Đã chọn ${selected.size} đơn`;
    const all = el('ocSelectAll');
    if (all) { all.checked = items.length > 0 && selected.size === items.length; all.indeterminate = selected.size > 0 && selected.size < items.length; }
  }

  async function bulkSave(buildPatch, label) {
    const targets = state.items.filter(o => selected.has(String(o._id)));
    if (!targets.length || !confirm(`${label} cho ${targets.length} đơn?`)) return;
    let failed = 0;
    for (const order of targets) {
      try {
        const patch = buildPatch(order);
        const response = await fetch(`${API_URL}/update/${order._id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...patch, historyReason: 'Sửa hàng loạt từ nút Kiểm Tra' }) });
        const result = await response.json();
        if (!response.ok || !result.success) throw new Error(result.message);
        const duLieuMoi = result.data || patch;
        Object.assign(order, duLieuMoi);
        xoaBoNhoTrangDonHang(order._id, duLieuMoi);
        selected.delete(String(order._id));
      } catch (error) { failed++; console.error('Chuyển hàng loạt lỗi:', error); }
    }
    selected.clear();
    await run();
    lamMoiBangDonHang();
    if (failed) alert(`Có ${failed} đơn không lưu được.`);
    else if (typeof showAppToast === 'function') showAppToast('Đã cập nhật hàng loạt.');
  }

  async function bulkMarkPaid() {
    const targets = state.items.filter(o => selected.has(String(o._id)));
    if (!targets.length || !confirm(`Đánh dấu thanh toán đủ cho ${targets.length} đơn?`)) return;
    let failed = 0;
    const homNay = ngayHomNayIso();
    for (const order of targets) {
      try {
        if (order.laDonNhieuSanPham) {
          const detailRes = await fetch(`${API_URL}/detail/${encodeURIComponent(order._id)}`);
          const detailJson = await detailRes.json();
          if (!detailRes.ok || !detailJson.success) throw new Error(detailJson.message || 'Không thể tải chi tiết đơn.');
          const ds = detailJson.data?.chiTietSanPham;
          if (!Array.isArray(ds) || !ds.length) throw new Error('Không có chi tiết sản phẩm.');
          const chiTiet = ds.map(dong => ({
            maDong: dong.maDong,
            phaiThuCu: dong.phaiThuKhach,
            phaiThuKhach: dong.phaiThuKhach,
            daThuCu: dongChiTietDaThu(dong),
            daThuKhach: dong.phaiThuKhach
          }));
          const ngayChot = ngayThanhToanHienThi(detailJson.data) || homNay;
          const patchRes = await fetch(`${API_URL}/${encodeURIComponent(order._id)}/cong-no-chi-tiet`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chiTiet, ngayThanhToan: ngayChot, capNhatNgayThanhToan: true })
          });
          const patchJson = await patchRes.json();
          if (!patchRes.ok || !patchJson.success) throw new Error(patchJson.message || 'Không thể thanh toán đủ.');
          Object.assign(order, patchJson.data || {});
          xoaBoNhoTrangDonHang(order._id, patchJson.data);
        } else {
          const thucThu = moneyNumber(order['Thực Thu']);
          const patch = {
            'KH Thanh Toán': thucThu,
            'Còn lại': 0,
            ...(order['Ngày KH thanh toán'] ? {} : { 'Ngày KH thanh toán': paymentDateSave(homNay) })
          };
          const response = await fetch(`${API_URL}/update/${order._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...patch, historyReason: 'Đánh dấu thanh toán đủ từ nút Kiểm Tra' })
          });
          const result = await response.json();
          if (!response.ok || !result.success) throw new Error(result.message);
          const duLieuMoi = result.data || patch;
          Object.assign(order, duLieuMoi);
          xoaBoNhoTrangDonHang(order._id, duLieuMoi);
        }
        selected.delete(String(order._id));
      } catch (error) { failed++; console.error('Đánh dấu thanh toán đủ lỗi:', error); }
    }
    selected.clear();
    await run();
    lamMoiBangDonHang();
    if (failed) alert(`Có ${failed} đơn không lưu được.`);
    else if (typeof showAppToast === 'function') showAppToast('Đã cập nhật thanh toán đủ.');
  }

  async function guiYeuCauGoBaoThanhToan(orderId) {
    const response = await fetch(`${API_URL}/${encodeURIComponent(orderId)}/history/go-bao-thanh-toan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể gỡ khỏi Báo Thanh Toán.');
    return result;
  }

  async function goBaoThanhToan(order, nut = null) {
    const maDon = order['Mã Đơn Hàng'] || '';
    if (!confirm(`Gỡ đơn ${maDon} khỏi danh sách Đã Báo Thanh Toán?\n(Lịch sử Báo Thanh Toán vẫn được giữ nguyên)`)) return;
    if (nut) nut.disabled = true;
    try {
      const result = await guiYeuCauGoBaoThanhToan(order._id);
      selected.delete(String(order._id));
      await run();
      if (typeof showAppToast === 'function') showAppToast(result.data?.noiDung || 'Đã gỡ khỏi Báo Thanh Toán.');
    } catch (error) {
      alert(`Không thể gỡ khỏi Báo Thanh Toán: ${error.message}`);
    } finally {
      if (nut?.isConnected) nut.disabled = false;
    }
  }

  async function bulkGoBaoThanhToan() {
    const targets = state.items.filter(o => selected.has(String(o._id)));
    if (!targets.length || !confirm(`Gỡ ${targets.length} đơn khỏi danh sách Đã Báo Thanh Toán?\n(Lịch sử Báo Thanh Toán vẫn được giữ nguyên)`)) return;
    let failed = 0;
    for (const order of targets) {
      try {
        await guiYeuCauGoBaoThanhToan(order._id);
        selected.delete(String(order._id));
      } catch (error) { failed++; console.error('Gỡ khỏi Báo Thanh Toán lỗi:', error); }
    }
    selected.clear();
    await run();
    if (failed) alert(`Có ${failed} đơn không gỡ được.`);
    else if (typeof showAppToast === 'function') showAppToast('Đã gỡ các đơn đã chọn khỏi Báo Thanh Toán.');
  }

  document.addEventListener('change', event => {
    if (event.target.id === 'ocSelectAll') {
      visibleItems().forEach(o => event.target.checked ? selected.add(String(o._id)) : selected.delete(String(o._id)));
      render();
    } else if (event.target.matches?.('#orderCheckModal .oc-select')) {
      const id = event.target.closest('tr').dataset.id;
      event.target.checked ? selected.add(id) : selected.delete(id);
      syncBulk();
    }
  });
  document.addEventListener('click', event => {
    if (event.target.closest?.('#ocBulkApply')) {
      const status = el('ocBulkStatus').value;
      if (!status) return alert('Vui lòng chọn trạng thái.');
      bulkSave(() => ({ 'TÌNH TRẠNG': status }), `Đổi trạng thái thành "${status}"`);
    } else if (event.target.closest?.('#ocBulkMonth')) {
      bulkSave(o => ({ 'Ngày Đăng Ký': nextMonthFirst(o['Ngày Đăng Ký']) }), 'Chuyển ngày đăng ký sang ngày 01 tháng sau');
    } else if (event.target.closest?.('#ocBulkPaid')) {
      bulkMarkPaid();
    } else if (event.target.closest?.('#ocBulkUnreport')) {
      bulkGoBaoThanhToan();
    }
  });

  async function save(row, patch, options = {}) {
    const order = state.items.find(o => String(o._id) === row.dataset.id);
    if (!order) return false;
    try {
      const response = await fetch(`${API_URL}/update/${order._id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...patch, historyReason: 'Sửa nhanh từ nút Kiểm Tra' }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể lưu.');
      const duLieuMoi = result.data || patch;
      Object.assign(order, duLieuMoi);
      xoaBoNhoTrangDonHang(order._id, duLieuMoi);
      selected.delete(String(order._id));
      if (options.reload !== false) {
        await run();
        lamMoiBangDonHang();
      }
      if (options.toast !== false && typeof showAppToast === 'function') showAppToast(options.toastMessage || 'Đã lưu thay đổi.');
      return true;
    } catch (error) {
      alert(`Không thể lưu: ${error.message}`);
      return false;
    }
  }

  async function luuCongNo1DongChiTiet(order, actual, paid, ngayIso) {
    if (!Number.isSafeInteger(actual) || actual < 0 || !Number.isSafeInteger(paid) || paid < 0) {
      throw new Error('Vui lòng nhập số nguyên không âm hợp lệ cho Thực thu và Đã thanh toán.');
    }
    if (ngayIso && !/^\d{4}-\d{2}-\d{2}$/.test(ngayIso)) {
      throw new Error('Ngày thanh toán không hợp lệ.');
    }
    const dong = order.chiTietSanPham[0];
    const response = await fetch(`${API_URL}/${encodeURIComponent(order._id)}/cong-no-chi-tiet`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chiTiet: [{
          maDong: dong.maDong,
          phaiThuCu: dong.phaiThuKhach,
          phaiThuKhach: actual,
          daThuCu: dongChiTietDaThu(dong),
          daThuKhach: paid
        }],
        ngayThanhToan: ngayIso,
        capNhatNgayThanhToan: true
      })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể lưu thanh toán.');
    const duLieuMoi = result.data || {};
    Object.assign(order, duLieuMoi);
    xoaBoNhoTrangDonHang(order._id, duLieuMoi);
    return duLieuMoi;
  }

  async function luuThanhToanDong(row) {
    const order = state.items.find(o => String(o._id) === row?.dataset.id);
    if (!order) return;
    const { actual, paid, ngayIso } = docGiaTriDong(row);
    const macDinh = giaTriMacDinhDong(order);
    if (!order.laDonNhieuSanPham) {
      await save(row, {
        'Thực Thu': actual,
        'KH Thanh Toán': paid,
        'Ngày KH thanh toán': paymentDateSave(ngayIso),
        'Còn lại': Math.max(0, actual - paid)
      });
      return;
    }
    if (laDon1DongChiTiet(order)) {
      const nutLuu = row.querySelector('.oc-save');
      if (nutLuu) nutLuu.disabled = true;
      try {
        await luuCongNo1DongChiTiet(order, actual, paid, ngayIso);
        selected.delete(String(order._id));
        await run();
        lamMoiBangDonHang();
        if (typeof showAppToast === 'function') showAppToast('Đã lưu Thực thu, Đã thanh toán và Ngày thanh toán.');
      } catch (error) {
        alert(`Không thể lưu: ${error.message}`);
      } finally {
        if (nutLuu?.isConnected) nutLuu.disabled = false;
      }
      return;
    }
    if (ngayIso !== macDinh.ngayIso) {
      await save(row, { 'Ngày KH thanh toán': paymentDateSave(ngayIso) });
      return;
    }
    moThucThuTheoSanPham(row, row.querySelector('.oc-detail-actual'));
  }

  function moSuaGhiChu(row, order) {
    document.getElementById('orderCheckNoteEditor')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="order-check-note-backdrop" id="orderCheckNoteEditor"><div class="order-check-note-dialog" role="dialog" aria-modal="true" aria-labelledby="orderCheckNoteTitle"><div class="order-check-note-heading"><h3 id="orderCheckNoteTitle"><i class="fa-solid fa-comment-dots"></i> Ghi chú đơn hàng</h3><button type="button" class="oc-note-close" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button></div><div class="order-check-note-order">${esc(order['Mã Đơn Hàng'] || '')} · ${esc(order['Tên Công Ty '] || order['Tên Khách Hàng'] || '')}</div><textarea class="form-input oc-note-input" maxlength="2000" rows="6" placeholder="Nhập hoặc bổ sung ghi chú...">${esc(order['Ghi Chú'] || '')}</textarea><div class="order-check-note-help">Có thể sửa nội dung hiện tại hoặc viết tiếp ở dòng mới.</div><div class="order-check-note-actions"><button type="button" class="btn btn-secondary oc-note-close">Hủy</button><button type="button" class="btn btn-primary oc-note-save"><i class="fa-solid fa-floppy-disk"></i> Lưu ghi chú</button></div></div></div>`);
    const editor = el('orderCheckNoteEditor');
    const input = editor.querySelector('.oc-note-input');
    const close = () => editor.remove();
    editor.querySelectorAll('.oc-note-close').forEach(button => button.addEventListener('click', close));
    editor.addEventListener('click', event => { if (event.target === editor) close(); });
    editor.querySelector('.oc-note-save').addEventListener('click', async () => {
      const note = input.value.trim();
      await save(row, { 'Ghi Chú': note });
      close();
    });
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }

  async function moThucThuTheoSanPham(row, nut) {
    const nutMo = row.querySelector('.oc-detail-actual') || nut;
    const hangCu = row.nextElementSibling;
    if (hangCu?.classList.contains('oc-detail-row')) {
      hangCu.remove();
      nutMo?.setAttribute('aria-expanded', 'false');
      return;
    }
    row.insertAdjacentHTML('afterend', '<tr class="oc-detail-row"><td colspan="12"><div class="oc-detail-content">Đang tải chi tiết sản phẩm...</div></td></tr>');
    const hang = row.nextElementSibling;
    const noiDung = hang.querySelector('.oc-detail-content');
    nutMo?.setAttribute('aria-expanded', 'true');
    try {
      const response = await fetch(`${API_URL}/detail/${encodeURIComponent(row.dataset.id)}`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải chi tiết.');
      if (!hang.isConnected) return;
      const ds = result.data?.chiTietSanPham;
      if (!Array.isArray(ds) || !ds.length || ds.some(dong => !dong.maDong || !Number.isSafeInteger(dong.phaiThuKhach) || dong.phaiThuKhach < 0 || !Array.isArray(dong.thanhToanKhach))) {
        throw new Error('Không có quyền xem hoặc dữ liệu thực thu / đã thu không hợp lệ.');
      }
      const daThuCuList = ds.map(dong => dongChiTietDaThu(dong));
      const tongThucThu = ds.reduce((tong, dong) => tong + dong.phaiThuKhach, 0);
      const tongDaThu = daThuCuList.reduce((tong, so) => tong + so, 0);
      const ngayHienTai = String(row.querySelector('.oc-payment-date')?.value || '').trim() || ngayThanhToanHienThi(result.data) || ngayHomNayIso();
      noiDung.innerHTML = `<div class="oc-detail-head"><div><strong>Thực thu &amp; Đã thanh toán theo sản phẩm</strong><p>Nhập Thực thu, Đã thanh toán theo từng sản phẩm và Ngày thanh toán để đồng bộ vào Chi tiết đơn hàng.</p></div><button type="button" class="btn btn-secondary oc-detail-close">Đóng</button></div><div class="oc-detail-table-wrap"><table><thead><tr><th>Sản phẩm</th><th>Trạng thái</th><th style="text-align:right">Doanh số</th><th>Thực thu (VNĐ)</th><th>Đã thanh toán (VNĐ)</th></tr></thead><tbody>${ds.map((dong, index) => {
        const doanhSo = Number(dong.giaBan || 0) * Number(dong.soLuong || 1);
        return `<tr><td>${esc(dong.tenSanPham || 'Sản phẩm')}</td><td>${esc(dong.trangThai || '--')}</td><td class="num">${money(doanhSo)}</td><td><input class="form-input oc-detail-value" type="number" min="0" step="1" value="${dong.phaiThuKhach}"></td><td><input class="form-input oc-detail-paid" type="number" min="0" step="1" value="${daThuCuList[index]}"></td></tr>`;
      }).join('')}</tbody><tfoot><tr><th colspan="3">Tổng cộng</th><th class="oc-detail-total-actual">${money(tongThucThu)} đ</th><th class="oc-detail-total-paid">${money(tongDaThu)} đ</th></tr></tfoot></table></div><div class="oc-detail-actions"><label class="oc-detail-date-wrap">Ngày thanh toán <input type="date" class="form-input oc-detail-date" value="${esc(ngayHienTai)}"></label><button type="button" class="btn btn-primary oc-detail-save">Lưu thay đổi</button><span class="oc-detail-error" role="alert"></span></div>`;
      const thucThuInputs = [...noiDung.querySelectorAll('.oc-detail-value')];
      const daThuInputs = [...noiDung.querySelectorAll('.oc-detail-paid')];
      const dateInput = noiDung.querySelector('.oc-detail-date');
      const totalActualEl = noiDung.querySelector('.oc-detail-total-actual');
      const totalPaidEl = noiDung.querySelector('.oc-detail-total-paid');
      const tongInputs = list => list.reduce((tong, input) => tong + (Number.isFinite(Number(input.value)) && Number(input.value) >= 0 ? Math.trunc(Number(input.value)) : 0), 0);
      noiDung.addEventListener('input', event => {
        if (event.target.classList.contains('oc-detail-value') && totalActualEl) totalActualEl.textContent = `${money(tongInputs(thucThuInputs))} đ`;
        else if (event.target.classList.contains('oc-detail-paid') && totalPaidEl) totalPaidEl.textContent = `${money(tongInputs(daThuInputs))} đ`;
      });
      noiDung.querySelector('.oc-detail-close')?.addEventListener('click', () => {
        hang.remove();
        nutMo?.setAttribute('aria-expanded', 'false');
      });
      noiDung.querySelector('.oc-detail-save').addEventListener('click', async event => {
        const nutLuu = event.currentTarget;
        const thongBao = noiDung.querySelector('.oc-detail-error');
        const chiTiet = ds.map((dong, i) => ({
          maDong: dong.maDong,
          phaiThuCu: dong.phaiThuKhach,
          phaiThuKhach: Number(thucThuInputs[i].value),
          daThuCu: daThuCuList[i],
          daThuKhach: Number(daThuInputs[i].value)
        }));
        const allInputs = [...thucThuInputs, ...daThuInputs];
        if (allInputs.some(input => !/^\d+$/.test(input.value)) || chiTiet.some(dong => !Number.isSafeInteger(dong.phaiThuKhach) || dong.phaiThuKhach < 0 || !Number.isSafeInteger(dong.daThuKhach) || dong.daThuKhach < 0)) {
          thongBao.textContent = 'Vui lòng nhập số nguyên không âm hợp lệ cho Thực thu và Đã thanh toán.';
          return;
        }
        const ngayThanhToan = dateInput?.value ? String(dateInput.value).trim() : '';
        if (ngayThanhToan && !/^\d{4}-\d{2}-\d{2}$/.test(ngayThanhToan)) {
          thongBao.textContent = 'Ngày thanh toán không hợp lệ.';
          return;
        }
        nutLuu.disabled = true;
        thongBao.textContent = '';
        try {
          const responseLuu = await fetch(`${API_URL}/${encodeURIComponent(row.dataset.id)}/cong-no-chi-tiet`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chiTiet, ngayThanhToan, capNhatNgayThanhToan: true })
          });
          const ketQua = await responseLuu.json();
          if (!responseLuu.ok || !ketQua.success) throw new Error(ketQua.message || 'Không thể lưu thanh toán.');
          xoaBoNhoTrangDonHang(row.dataset.id, ketQua.data);
          await run();
          lamMoiBangDonHang();
          if (typeof showAppToast === 'function') showAppToast('Đã lưu Thực thu, Đã thanh toán và Ngày thanh toán.');
        } catch (loi) {
          thongBao.textContent = `Không thể lưu: ${loi.message}`;
        } finally { nutLuu.disabled = false; }
      });
    } catch (loi) {
      if (hang.isConnected) noiDung.textContent = `Lỗi: ${loi.message}`;
    }
  }

  document.addEventListener('change', async event => {
    const select = event.target.closest?.('#orderCheckModal .oc-status');
    const pay = event.target.closest?.('#orderCheckModal .oc-pay');
    if (!select && !pay) return;
    const row = (select || pay).closest('tr');
    const order = state.items.find(o => String(o._id) === row?.dataset.id);
    if (!order) return;
    if (select) select.className = `form-select oc-status ${statusColorClass(select.value)}`;
    const patch = select ? { 'TÌNH TRẠNG': select.value } : { 'Hình Thức Thanh Toán': pay.value };
    const { actual, paid, ngayIso } = docGiaTriDong(row);
    const macDinh = giaTriMacDinhDong(order);
    if (!order.laDonNhieuSanPham) {
      if (actual !== macDinh.thucThu || paid !== macDinh.daThu || ngayIso !== macDinh.ngayIso) {
        Object.assign(patch, {
          'Thực Thu': actual,
          'KH Thanh Toán': paid,
          'Ngày KH thanh toán': paymentDateSave(ngayIso),
          'Còn lại': Math.max(0, actual - paid)
        });
      }
      await save(row, patch);
      return;
    }
    if (laDon1DongChiTiet(order)) {
      if (actual !== macDinh.thucThu || paid !== macDinh.daThu || ngayIso !== macDinh.ngayIso) {
        try {
          await luuCongNo1DongChiTiet(order, actual, paid, ngayIso);
        } catch (loi) {
          alert(`Không thể lưu thanh toán: ${loi.message}`);
          return;
        }
      }
      await save(row, patch);
      return;
    }
    if (ngayIso !== macDinh.ngayIso) {
      patch['Ngày KH thanh toán'] = paymentDateSave(ngayIso);
    }
    await save(row, patch);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Enter') return;
    const input = event.target.closest?.('#orderCheckModal .oc-actual, #orderCheckModal .oc-customer-paid, #orderCheckModal .oc-payment-date');
    if (!input || input.readOnly) return;
    event.preventDefault();
    luuThanhToanDong(input.closest('tr'));
  });
  document.addEventListener('click', event => {
    const row = event.target.closest?.('#orderCheckModal tr[data-id]');
    if (!row) return;
    const order = state.items.find(o => String(o._id) === row.dataset.id);
    if (!order) return;
    const nutChiTiet = event.target.closest('.oc-detail-actual, .oc-detail-trigger');
    if (nutChiTiet) { moThucThuTheoSanPham(row, nutChiTiet); return; }
    const nutCopyMst = event.target.closest('.oc-copy-mst');
    if (nutCopyMst) {
      const noiDung = String(order.MST || '');
      copyText(noiDung).then(() => {
        if (typeof showAppToast === 'function') showAppToast('Đã copy MST.');
      }).catch(loi => alert(`Không thể copy: ${loi.message}`));
      return;
    }
    const nutCopyCongTy = event.target.closest('.oc-copy-company');
    if (nutCopyCongTy) {
      const noiDung = [order['Tên Công Ty '] || '', `MST: ${order.MST || ''}`].filter(Boolean).join('\n');
      copyText(noiDung).then(() => {
        if (typeof showAppToast === 'function') showAppToast('Đã copy tên công ty và MST.');
      }).catch(loi => alert(`Không thể copy: ${loi.message}`));
      return;
    }
    const nutGhiChu = event.target.closest('.oc-note-button');
    if (nutGhiChu) {
      moSuaGhiChu(row, order);
      return;
    }
    if (event.target.closest('.oc-upload-unc')) {
      if (typeof window.openPaymentUploadModal === 'function') {
        window.openPaymentUploadModal(order._id, order);
      } else {
        alert('Chức năng gửi phiếu UNC chưa sẵn sàng.');
      }
      return;
    }
    if (event.target.closest('.oc-report-payment')) {
      if (typeof window.baoThanhToanDonHang === 'function') {
        window.baoThanhToanDonHang(event, row.dataset.id).then(success => { if (success) run(); });
      } else {
        alert('Chức năng Báo Thanh Toán chưa sẵn sàng.');
      }
      return;
    }
    const nutGoBao = event.target.closest('.oc-unreport-payment');
    if (nutGoBao) {
      goBaoThanhToan(order, nutGoBao);
      return;
    }
    if (event.target.closest('.oc-save')) {
      luuThanhToanDong(row);
    }
  });

  ensureButton();
  new MutationObserver(ensureButton).observe(document.body, { childList: true, subtree: true });
})();