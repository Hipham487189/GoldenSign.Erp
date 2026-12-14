// Nút "Kiểm Tra": đơn chưa kích hoạt và đơn đã kích hoạt nhưng chưa thanh toán, có sửa nhanh.
(function () {
  const state = { type: 'inactive', items: [], total: 0 };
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
  window.closeOrderCheck = () => el('orderCheckModal')?.remove();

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

  async function renderQuickNotes() {
    document.querySelector('.order-check-bar').hidden = true;
    el('ocBulk').hidden = true;
    el('ocSummary').textContent = '';
    const body = el('ocBody');
    body.innerHTML = '<div class="order-check-empty"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải ghi chú...</div>';
    try {
      const response = await fetch(`${API_URL}/check-notes`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải ghi chú.');
      const items = result.data;
      body.innerHTML = `<div class="oc-quick-notes"><div class="oc-quick-notes-head"><div><h3>Bảng ghi chú mục tiêu</h3><p>Sửa trực tiếp như Excel: tên người, nợ bao nhiêu và đang xử lý tới đâu.</p></div><button type="button" class="btn btn-primary oc-note-add"><i class="fa-solid fa-plus"></i> Thêm hàng</button></div><div class="oc-quick-note-sheet"><table><thead><tr><th class="oc-note-index">STT</th><th>Tên người / Nhóm</th><th>Mục tiêu · Nợ · Tiến độ</th><th>Cập nhật</th><th>Thao tác</th></tr></thead><tbody>${items.map((item, index) => `<tr class="oc-quick-note-row"><td class="oc-note-index">${index + 1}</td><td><input class="form-input oc-quick-note-name" value="${esc(item.ten)}" readonly aria-label="Tên người"></td><td><textarea class="form-input oc-quick-note-input" maxlength="2000" placeholder="Ví dụ: Nợ 500.000 - đang thu hồi..." data-ten="${esc(item.ten)}">${esc(item.noiDung)}</textarea></td><td><strong>${esc(item.capNhatBoi || '--')}</strong><small>${item.updatedAt ? esc(new Date(item.updatedAt).toLocaleString('vi-VN')) : '--'}</small></td><td><button type="button" class="btn btn-success oc-quick-note-save"><i class="fa-solid fa-floppy-disk"></i> Lưu</button></td></tr>`).join('')}${items.length ? '' : '<tr><td colspan="5" class="oc-quick-note-empty">Chưa có dòng ghi chú. Bấm “Thêm hàng” để bắt đầu.</td></tr>'}</tbody></table></div></div>`;
      body.querySelector('.oc-note-add').addEventListener('click', async () => {
        if (body.querySelector('.oc-quick-note-new')) return body.querySelector('.oc-quick-note-new input')?.focus();
        const tbody = body.querySelector('.oc-quick-note-sheet tbody');
        tbody.querySelector('.oc-quick-note-empty')?.closest('tr')?.remove();
        tbody.insertAdjacentHTML('beforeend', `<tr class="oc-quick-note-row oc-quick-note-new"><td class="oc-note-index">${tbody.children.length + 1}</td><td><input class="form-input oc-quick-note-name" maxlength="120" placeholder="Ví dụ: Anh Thành..." aria-label="Tên người"></td><td><textarea class="form-input oc-quick-note-input" maxlength="2000" placeholder="Ví dụ: Nợ bao nhiêu, đang xử lý tới đâu..."></textarea></td><td><strong>Hàng mới</strong><small>Chưa lưu</small></td><td><button type="button" class="btn btn-success oc-quick-note-create"><i class="fa-solid fa-floppy-disk"></i> Lưu</button></td></tr>`);
        const card = body.querySelector('.oc-quick-note-new');
        card.querySelector('.oc-quick-note-name').focus();
        card.querySelector('.oc-quick-note-create').addEventListener('click', async () => {
          const ten = card.querySelector('.oc-quick-note-name').value.trim();
          if (!ten) return card.querySelector('.oc-quick-note-name').focus();
          await luuGhiChuNhanh(ten, card.querySelector('.oc-quick-note-input').value);
          renderQuickNotes();
        });
      });
      body.querySelectorAll('.oc-quick-note-save').forEach(button => button.addEventListener('click', async () => {
        const card = button.closest('.oc-quick-note-row');
        const input = card.querySelector('.oc-quick-note-input');
        await luuGhiChuNhanh(input.dataset.ten, input.value);
        renderQuickNotes();
      }));
    } catch (error) {
      body.innerHTML = `<div class="order-check-empty">Lỗi: ${esc(error.message)}</div>`;
    }
  }

  async function luuGhiChuNhanh(ten, noiDung) {
    const response = await fetch(`${API_URL}/check-notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ten, noiDung })
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể lưu ghi chú.');
    if (typeof showAppToast === 'function') showAppToast('Đã lưu ghi chú nhanh.');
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
      return `<tr data-id="${id}"><td><input type="checkbox" class="oc-select" ${selected.has(String(o._id)) ? 'checked' : ''}></td><td><strong>${esc(o['Mã Đơn Hàng'] || '--')}</strong><br><small>${esc(o['Ngày Đăng Ký'] || '--')}</small></td><td><strong class="oc-mst">${esc(o.MST || '--')}</strong><br><small class="oc-company-name">${esc(o['Tên Công Ty '] || '')}</small><div class="oc-company-actions"><button type="button" class="oc-icon-button oc-copy-mst" title="Copy MST" aria-label="Copy MST"><i class="fa-solid fa-copy"></i></button><button type="button" class="oc-icon-button oc-copy-company" title="Copy tên công ty và MST" aria-label="Copy tên công ty và MST"><i class="fa-solid fa-copy"></i></button><span class="oc-note-wrap"><button type="button" class="oc-icon-button oc-note-button ${ghiChu ? 'has-note' : ''}" title="${ghiChu ? 'Xem hoặc chỉnh sửa ghi chú' : 'Thêm ghi chú'}" aria-label="Ghi chú đơn hàng"><i class="fa-solid fa-comment-dots"></i>${ghiChu ? '<span class="oc-note-dot"></span>' : ''}</button>${ghiChu ? `<span class="oc-note-tooltip">${esc(ghiChu)}</span>` : ''}</span></div></td><td><strong class="oc-customer-name">${esc(o['Tên Khách Hàng'] || '--')}</strong><br><small>${esc(o['Nhân Viên Đăng Ký'] || '--')}</small></td><td><strong>${esc(nccHienThi || '--')}</strong><br><small title="${esc(tenGoi)}" class="oc-package-list">${esc(tenGoi || 'Không có tên gói')}</small></td><td class="num">${money(o['Thành Tiền'])}</td><td><input class="form-input oc-paid oc-actual${choSuaTrucTiep ? '' : ' oc-detail-trigger'}" type="text" inputmode="numeric" value="${money(macDinh.thucThu)}" ${choSuaTrucTiep ? '' : 'readonly title="Bấm để nhập Thực thu / Đã thanh toán theo từng sản phẩm"'}><div class="oc-amount-shortcuts"><button type="button" class="oc-full-inline">Full (${money(o['Thành Tiền'])})</button>${nhieuSanPham && !motDongChiTiet ? '<button type="button" class="oc-detail-actual" aria-expanded="false">Nhập TT / Đã thu</button>' : ''}</div></td><td><div class="oc-payment-cell"><input class="form-input oc-paid oc-customer-paid${choSuaTrucTiep ? '' : ' oc-detail-trigger'}" type="text" inputmode="numeric" value="${money(macDinh.daThu)}" ${choSuaTrucTiep ? '' : 'readonly title="Bấm để nhập Thực thu / Đã thanh toán theo từng sản phẩm"'}></div></td><td><input class="form-input oc-payment-date" type="date" value="${esc(macDinh.ngayIso)}">${o.ngayBaoThanhToan ? `<small class="oc-reported-at">Báo: ${esc(new Date(o.ngayBaoThanhToan).toLocaleString('vi-VN'))}</small>` : ''}</td><td class="num oc-debt-cell" style="color:#f43f5e;font-weight:700;">${money(debtOf(o))}</td><td><select class="form-select oc-status ${statusColorClass(current)}">${options.map(s => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><select class="form-select oc-pay" style="margin-top:.35rem">${payOptions(o['Hình Thức Thanh Toán']).map(s => `<option value="${esc(s)}" ${s === (o['Hình Thức Thanh Toán'] || '') ? 'selected' : ''}>${esc(s || '-- Chọn hình thức --')}</option>`).join('')}</select></td><td><div class="oc-actions">${state.type === 'reported' ? '<button type="button" class="btn oc-unreport-payment" title="Gỡ khỏi Báo Thanh Toán (vẫn giữ lịch sử)" aria-label="Gỡ khỏi Báo Thanh Toán"><i class="fa-solid fa-circle-xmark"></i> Gỡ báo</button>' : `<button type="button" class="btn oc-report-payment" title="Báo Thanh Toán" aria-label="Báo Thanh Toán"><i class="fa-solid fa-bell"></i></button>`}<button type="button" class="btn btn-primary oc-save" title="Lưu thay đổi"><i class="fa-solid fa-floppy-disk"></i></button></div></td></tr>`;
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