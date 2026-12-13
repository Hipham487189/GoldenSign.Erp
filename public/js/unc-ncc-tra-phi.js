(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);

  const apiBase = () => `${window.API_BASE_URL || ''}/api/unc-ncc-tra-phi`;
  const isAdmin = () => Boolean(currentUser?.role?.name === 'Admin' || currentUser?.isSuperAdmin);

  const tabState = {
    items: [],
    page: 1,
    total: 0,
    choDuyet: 0,
    totalPages: 1,
    status: 'ALL',
    ncc: 'ALL',
    nccs: [],
    reqId: 0
  };

  let uploadFileState = { name: '', dataUrl: '' };

  function thongBao(msg, title = 'UNC NCC Trả Phí') {
    if (typeof window.showAppToast === 'function') window.showAppToast(msg, title);
    else window.alert(`${title}: ${msg}`);
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function docUncBangAi(dataUrl) {
    const statusEl = document.getElementById('untpAiStatus');
    if (statusEl) statusEl.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> AI đang đọc ảnh/PDF UNC...';
    try {
      const res = await fetch(`${window.API_URL || `${window.API_BASE_URL || ''}/api/orders`}/unc/doc-ai`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duLieuTep: dataUrl })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'AI chưa đọc được tệp UNC.');
      const d = json.data || {};
      const amountEl = document.getElementById('untpAmount');
      const dateEl = document.getElementById('untpDate');
      const periodEl = document.getElementById('untpPeriod');
      const bankEl = document.getElementById('untpBank');
      const txEl = document.getElementById('untpTxCode');
      const noteEl = document.getElementById('untpNote');

      if (amountEl && Number(d.soTien) > 0) amountEl.value = String(Math.round(Number(d.soTien)));
      if (dateEl && d.ngayThanhToan) {
        dateEl.value = d.ngayThanhToan;
        if (periodEl) periodEl.value = String(d.ngayThanhToan).slice(0, 7);
      }
      if (bankEl && d.tenNganHang) bankEl.value = d.tenNganHang;
      if (txEl && d.maGiaoDich) txEl.value = d.maGiaoDich;
      if (noteEl && d.noiDungChuyenKhoan) noteEl.value = d.noiDungChuyenKhoan;

      if (statusEl) {
        statusEl.innerHTML = '<span style="color:var(--status-success);"><i class="fa-solid fa-wand-magic-sparkles"></i> AI đã trích xuất thông tin UNC. Vui lòng kiểm tra và chọn NCC trước khi gửi duyệt.</span>';
      }
    } catch (err) {
      if (statusEl) {
        statusEl.innerHTML = `<span style="color:var(--status-warning);"><i class="fa-solid fa-triangle-exclamation"></i> ${esc(err.message)} (anh có thể tự nhập tay bên dưới).</span>`;
      }
    }
  }

  async function chonTepUnc(file) {
    if (!file) return;
    const okType = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || file.type === 'application/pdf';
    if (!okType) return thongBao('Chỉ hỗ trợ ảnh (PNG, JPG, WEBP, GIF) hoặc PDF.', 'Tệp không hợp lệ');
    if (file.size > 8 * 1024 * 1024) return thongBao('Tệp UNC tối đa 8MB.', 'Quá dung lượng');

    const dataUrl = await readFileAsDataUrl(file);
    uploadFileState = { name: file.name || `unc-ncc-${Date.now()}.png`, dataUrl };
    const nameEl = document.getElementById('untpFileName');
    if (nameEl) nameEl.textContent = uploadFileState.name;
    await docUncBangAi(dataUrl);
  }

  function populateSupplierOptions() {
    const select = document.getElementById('untpSupplier');
    if (!select) return;
    const cur = select.value;
    const list = new Set();
    const products = (typeof allProducts !== 'undefined' && Array.isArray(allProducts))
      ? allProducts
      : (Array.isArray(window.allProducts) ? window.allProducts : []);
    products.forEach(p => {
      const name = String(p?.NCC || '').trim();
      if (name) list.add(name);
    });
    const standalone = document.getElementById('standalonePaymentSupplier');
    if (standalone) {
      Array.from(standalone.options || []).forEach(opt => {
        const v = String(opt.value || '').trim();
        if (v && !v.startsWith('__GROUP__:')) list.add(v);
      });
    }
    const hasNex = [...list].some(s => s.toUpperCase() === 'NEX');
    if (!hasNex) list.add('NEX');

    const suppliers = [...list].sort((a, b) => a.localeCompare(b, 'vi'));
    const defaultNex = suppliers.find(s => s.toUpperCase() === 'NEX') || 'NEX';
    select.innerHTML = '<option value="">-- Chọn NCC chuyển tiền về --</option>'
      + suppliers.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
    select.value = (cur && suppliers.includes(cur)) ? cur : defaultNex;
  }

  function ensureFormInModal(form) {
    if (!form) return;
    const switchWrap = form.querySelector('#paymentTypeSwitch');
    if (switchWrap && !switchWrap.querySelector('#paymentNccTraPhiTypeButton')) {
      switchWrap.insertAdjacentHTML(
        'beforeend',
        '<button type="button" id="paymentNccTraPhiTypeButton" class="btn btn-secondary" onclick="setSupplierPaymentType(\'ncc-tra-phi\')"><i class="fa-solid fa-file-invoice-dollar"></i> NCC Trả Phí (UNC)</button>'
      );
    }

    if (!form.querySelector('#uncNccTraPhiForm')) {
      const today = new Date().toISOString().slice(0, 10);
      const html = `
        <div id="uncNccTraPhiForm" style="display:none;">
          <div class="form-grid">
            <div class="form-group" style="grid-column:1 / -1;">
              <label class="form-label">Ảnh / PDF UNC NCC chuyển về (AI tự đọc) *</label>
              <div id="untpDropzone" class="supplier-payment-dropzone" tabindex="0">
                <i class="fa-solid fa-cloud-arrow-up"></i>
                <span>Kéo thả, bấm chọn tệp hoặc dán ảnh (Ctrl+V)</span>
                <span id="untpFileName" class="supplier-payment-file-name">Chưa chọn tệp</span>
                <input id="untpFileInput" type="file" accept="image/*,application/pdf" hidden>
              </div>
              <div id="untpAiStatus" class="cell-sub" style="margin-top:6px;">Hỗ trợ ảnh hoặc PDF tối đa 8MB.</div>
            </div>
            <div class="form-group">
              <label class="form-label">Nhà Cung Cấp *</label>
              <select id="untpSupplier" class="form-select"><option value="">-- Chọn NCC chuyển tiền về --</option></select>
            </div>
            <div class="form-group">
              <label class="form-label">Số Tiền NCC Trả Phí *</label>
              <input id="untpAmount" class="form-input" type="number" min="1" step="1" placeholder="Số tiền...">
            </div>
            <div class="form-group">
              <label class="form-label">Ngày Thanh Toán *</label>
              <input id="untpDate" class="form-input" type="date" value="${today}">
            </div>
            <div class="form-group">
              <label class="form-label">Kỳ Ghi Nhận (Năm - Tháng) *</label>
              <input id="untpPeriod" class="form-input" type="month" value="${today.slice(0, 7)}">
            </div>
            <div class="form-group">
              <label class="form-label">Ngân Hàng</label>
              <input id="untpBank" class="form-input" maxlength="160" placeholder="Tên ngân hàng...">
            </div>
            <div class="form-group">
              <label class="form-label">Mã Giao Dịch</label>
              <input id="untpTxCode" class="form-input" maxlength="160" placeholder="Mã giao dịch UNC...">
            </div>
            <div class="form-group" style="grid-column:1 / -1;">
              <label class="form-label">Nội Dung UNC</label>
              <textarea id="untpNote" class="form-input" rows="2" maxlength="500" placeholder="Nội dung chuyển khoản..."></textarea>
            </div>
          </div>
          <div class="notification-form-actions">
            <button type="button" class="btn btn-primary" id="untpSubmitBtn"><i class="fa-solid fa-paper-plane"></i> Gửi Duyệt UNC</button>
          </div>
        </div>
      `;
      const modalBody = form.querySelector('.supplier-payment-modal-content') || form.querySelector('.modal-content') || form;
      const historyEl = modalBody.querySelector('#supplierPaymentHistory');
      if (historyEl) historyEl.insertAdjacentHTML('beforebegin', html);
      else modalBody.insertAdjacentHTML('beforeend', html);

      const dropzone = form.querySelector('#untpDropzone');
      const fileInput = form.querySelector('#untpFileInput');
      dropzone?.addEventListener('click', () => fileInput?.click());
      dropzone?.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
      dropzone?.addEventListener('dragleave', e => { e.preventDefault(); dropzone.classList.remove('is-dragover'); });
      dropzone?.addEventListener('drop', e => {
        e.preventDefault();
        dropzone.classList.remove('is-dragover');
        if (e.dataTransfer.files?.[0]) chonTepUnc(e.dataTransfer.files[0]);
      });
      dropzone?.addEventListener('paste', e => {
        const img = Array.from(e.clipboardData?.items || []).find(it => it.type?.startsWith('image/'));
        if (img) { e.preventDefault(); chonTepUnc(img.getAsFile()); }
      });
      fileInput?.addEventListener('change', e => {
        if (e.target.files?.[0]) chonTepUnc(e.target.files[0]);
        e.target.value = '';
      });
      form.querySelector('#untpDate')?.addEventListener('change', e => {
        const p = form.querySelector('#untpPeriod');
        if (p && e.target.value) p.value = e.target.value.slice(0, 7);
      });
      form.querySelector('#untpSubmitBtn')?.addEventListener('click', submitUncNccTraPhi);
    }

    populateSupplierOptions();
  }

  async function submitUncNccTraPhi() {
    const btn = document.getElementById('untpSubmitBtn');
    const supplier = document.getElementById('untpSupplier')?.value.trim();
    const amount = Number(document.getElementById('untpAmount')?.value || 0);
    const paymentDate = document.getElementById('untpDate')?.value || '';
    const paymentPeriod = document.getElementById('untpPeriod')?.value || '';

    if (!uploadFileState.dataUrl) return thongBao('Vui lòng đính kèm ảnh hoặc PDF UNC.', 'Thiếu tệp UNC');
    if (!supplier || !paymentDate || !paymentPeriod || !Number.isFinite(amount) || amount <= 0) {
      return thongBao('Vui lòng chọn NCC và nhập đầy đủ ngày, kỳ, số tiền hợp lệ.', 'Thiếu thông tin');
    }

    if (btn) btn.disabled = true;
    try {
      const res = await fetch(apiBase(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          supplier,
          amount,
          paymentDate,
          paymentPeriod,
          tenNganHang: document.getElementById('untpBank')?.value.trim() || '',
          maGiaoDich: document.getElementById('untpTxCode')?.value.trim() || '',
          noiDung: document.getElementById('untpNote')?.value.trim() || '',
          imageData: uploadFileState.dataUrl,
          imageName: uploadFileState.name
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể gửi UNC NCC trả phí.');

      uploadFileState = { name: '', dataUrl: '' };
      document.getElementById('untpFileName').textContent = 'Chưa chọn tệp';
      document.getElementById('untpAmount').value = '';
      document.getElementById('untpBank').value = '';
      document.getElementById('untpTxCode').value = '';
      document.getElementById('untpNote').value = '';
      document.getElementById('untpAiStatus').textContent = 'Hỗ trợ ảnh hoặc PDF tối đa 8MB.';
      thongBao('Đã gửi UNC NCC Trả Phí sang tab UNC để Admin duyệt.');
    } catch (err) {
      thongBao(err.message || 'Lỗi gửi UNC.', 'Lỗi');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function taiDanhSach(pageMoi = tabState.page) {
    const reqId = ++tabState.reqId;
    const params = new URLSearchParams({
      page: String(pageMoi),
      limit: '50',
      status: tabState.status,
      ncc: tabState.ncc
    });
    const res = await fetch(`${apiBase()}?${params.toString()}`);
    const json = await res.json().catch(() => ({}));
    if (reqId !== tabState.reqId) return false;
    if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải danh sách UNC NCC trả phí.');
    const d = json.data || {};
    tabState.items = d.items || [];
    tabState.total = d.total || 0;
    tabState.choDuyet = d.choDuyet || 0;
    tabState.page = d.page || 1;
    tabState.totalPages = d.totalPages || 1;
    tabState.nccs = d.nccs || [];
    return true;
  }

  function renderSubTabs(activeMode) {
    const badge = tabState.choDuyet > 0 ? ` <span class="status-badge status-pending" style="margin-left:4px;">${tabState.choDuyet}</span>` : '';
    const choDuyetTamUng = window.UncTamUngNhanVien?.laySoChoDuyetHienTai?.() || 0;
    const badgeTamUng = choDuyetTamUng > 0 ? ` <span class="status-badge status-pending" style="margin-left:4px;">${choDuyetTamUng}</span>` : '';
    const choDuyetUncGop = window.UncGopKhach?.laySoChoDuyetHienTai?.() || 0;
    const badgeUncGop = choDuyetUncGop > 0 ? ` <span class="status-badge status-pending" style="margin-left:4px;">${choDuyetUncGop}</span>` : '';
    return `
      <div class="emp-subtabs" style="margin-bottom:12px;" role="tablist" aria-label="Loại phiếu UNC">
        <button type="button" class="emp-subtab-btn ${activeMode === 'orders' ? 'active' : ''}" data-unc-subtab="orders"><i class="fa-solid fa-file-circle-check"></i> UNC Đơn Hàng</button>
        <button type="button" class="emp-subtab-btn ${activeMode === 'ncc-tra-phi' ? 'active' : ''}" data-unc-subtab="ncc-tra-phi"><i class="fa-solid fa-building-circle-arrow-right"></i> UNC NCC Trả Phí${badge}</button>
        <button type="button" class="emp-subtab-btn ${activeMode === 'tam-ung-nv' ? 'active' : ''}" data-unc-subtab="tam-ung-nv"><i class="fa-solid fa-hand-holding-dollar"></i> UNC Tạm Ứng NV${badgeTamUng}</button>
        <button type="button" class="emp-subtab-btn ${activeMode === 'unc-gop-khach' ? 'active' : ''}" data-unc-subtab="unc-gop-khach"><i class="fa-solid fa-layer-group"></i> UNC Gộp KH${badgeUncGop}</button>
      </div>
    `;
  }

  function veBang(container, onSwitchOrderUnc) {
    document.getElementById('currentMonthRevenue').innerText = `${tabState.total} phiếu UNC`;
    document.getElementById('totalOrdersCount').innerText = `${tabState.choDuyet} chờ duyệt`;

    const nccOpts = tabState.nccs.map(n => `<option value="${esc(n)}" ${tabState.ncc === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
    const rowsHtml = tabState.items.length
      ? tabState.items.map(item => {
        const cls = item.trangThai === 'Đã Duyệt' ? 'status-yes' : item.trangThai === 'Từ Chối' ? 'status-no' : 'status-pending';
        const ckMeta = [item.tenNganHang, item.maGiaoDich ? `GD: ${item.maGiaoDich}` : '', item.noiDung].filter(Boolean).join(' · ');
        const canReview = isAdmin() && item.trangThai !== 'Đã Duyệt';
        return `
          <tr>
            <td><strong>${esc(item.supplier)}</strong></td>
            <td style="text-align:right;font-weight:700;color:var(--primary);">${Number(item.amount || 0).toLocaleString('vi-VN')} đ</td>
            <td>${esc(item.paymentDate || '--')}<small class="cell-sub">Kỳ ${esc(item.paymentPeriod || '--')}</small></td>
            <td style="max-width:260px;overflow-wrap:anywhere;word-break:break-word;"><div>${esc(item.imageName || '--')}</div>${ckMeta ? `<small class="cell-sub">${esc(ckMeta)}</small>` : ''}</td>
            <td>${esc(item.nguoiGui || '--')}<small class="cell-sub">${item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : ''}</small></td>
            <td>
              <span class="status-badge ${cls}">${esc(item.trangThai)}</span>
              ${item.nguoiDuyet ? `<small class="cell-sub">${esc(item.nguoiDuyet)}</small>` : ''}
              ${item.trangThai === 'Từ Chối' && item.lyDoTuChoi ? `<small class="cell-sub" style="color:var(--status-danger);">Lý do: ${esc(item.lyDoTuChoi)}</small>` : ''}
            </td>
            <td>
              <div class="unc-action-buttons">
                ${item.hasImage ? `<button type="button" class="btn btn-secondary unc-action-btn" data-untp-view="${esc(item._id)}" title="Xem UNC"><i class="fa-solid fa-eye"></i></button>` : ''}
                ${isAdmin() ? `<button type="button" class="btn btn-primary unc-action-btn" data-untp-edit="${esc(item._id)}" title="Chỉnh sửa (Admin)"><i class="fa-solid fa-pen-to-square"></i></button>` : ''}
                ${canReview ? `<button type="button" class="btn btn-success unc-action-btn" data-untp-approve="${esc(item._id)}" title="Duyệt"><i class="fa-solid fa-check"></i></button>` : ''}
                ${isAdmin() && item.trangThai === 'Chờ Duyệt' ? `<button type="button" class="btn btn-danger unc-action-btn" data-untp-reject="${esc(item._id)}" title="Từ chối"><i class="fa-solid fa-xmark"></i></button>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('')
      : '<tr><td colspan="7" class="empty-state">Chưa có phiếu UNC NCC trả phí nào.</td></tr>';

    container.innerHTML = `
      ${renderSubTabs('ncc-tra-phi')}
      <div class="overview-card" style="width:100%;">
        <div class="overview-card-title"><i class="fa-solid fa-building-circle-arrow-right"></i> Danh Sách UNC NCC Trả Phí</div>
        <div class="unc-filter-bar">
          <div class="form-group">
            <label class="form-label" for="untpFilterStatus">Trạng thái</label>
            <select id="untpFilterStatus" class="form-select">
              <option value="ALL">Tất cả trạng thái</option>
              ${['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'].map(s => `<option value="${s}" ${tabState.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="untpFilterNcc">Nhà cung cấp</label>
            <select id="untpFilterNcc" class="form-select">
              <option value="ALL">Tất cả NCC</option>
              ${nccOpts}
            </select>
          </div>
          <span class="unc-filter-count">${tabState.total.toLocaleString('vi-VN')} kết quả</span>
        </div>
        <div style="overflow-x:auto;">
          <table class="unc-management-table">
            <thead>
              <tr><th>Nhà Cung Cấp</th><th style="text-align:right;">Số Tiền</th><th>Ngày / Kỳ</th><th>Tệp & Nội Dung UNC</th><th>Người Gửi</th><th>Trạng Thái</th><th>Thao Tác</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <div style="margin-top:10px;">
          Trang ${tabState.page}/${tabState.totalPages}
          <button type="button" class="btn btn-secondary" id="untpPrevBtn" ${tabState.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="btn btn-secondary" id="untpNextBtn" ${tabState.page >= tabState.totalPages ? 'disabled' : ''}>Tiếp</button>
        </div>
      </div>
    `;

    container.querySelector('[data-unc-subtab="orders"]')?.addEventListener('click', () => onSwitchOrderUnc?.());
    container.querySelector('[data-unc-subtab="tam-ung-nv"]')?.addEventListener('click', () => {
      window.UncTamUngNhanVien?.renderTab(container, onSwitchOrderUnc);
    });
    container.querySelector('[data-unc-subtab="unc-gop-khach"]')?.addEventListener('click', () => {
      window.UncGopKhach?.renderTab(container, onSwitchOrderUnc);
    });
    container.querySelector('#untpFilterStatus')?.addEventListener('change', async e => {
      tabState.status = e.target.value;
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#untpFilterNcc')?.addEventListener('change', async e => {
      tabState.ncc = e.target.value;
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#untpPrevBtn')?.addEventListener('click', async () => {
      if (tabState.page > 1 && await taiDanhSach(tabState.page - 1)) veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#untpNextBtn')?.addEventListener('click', async () => {
      if (tabState.page < tabState.totalPages && await taiDanhSach(tabState.page + 1)) veBang(container, onSwitchOrderUnc);
    });

    container.querySelectorAll('[data-untp-view]').forEach(btn => {
      btn.addEventListener('click', () => xemTepUnc(btn.dataset.untpView));
    });
    container.querySelectorAll('[data-untp-edit]').forEach(btn => {
      btn.addEventListener('click', () => moModalChinhSua(btn.dataset.untpEdit, container, onSwitchOrderUnc));
    });
    container.querySelectorAll('[data-untp-approve]').forEach(btn => {
      btn.addEventListener('click', () => duyetPhieu(btn.dataset.untpApprove, 'Đã Duyệt', container, onSwitchOrderUnc));
    });
    container.querySelectorAll('[data-untp-reject]').forEach(btn => {
      btn.addEventListener('click', () => duyetPhieu(btn.dataset.untpReject, 'Từ Chối', container, onSwitchOrderUnc));
    });
  }

  function layDanhSachNccChoSelect(currentSupplier = '') {
    const list = new Set();
    const products = (typeof allProducts !== 'undefined' && Array.isArray(allProducts))
      ? allProducts
      : (Array.isArray(window.allProducts) ? window.allProducts : []);
    products.forEach(p => {
      const name = String(p?.NCC || '').trim();
      if (name) list.add(name);
    });
    const standalone = document.getElementById('standalonePaymentSupplier');
    if (standalone) {
      Array.from(standalone.options || []).forEach(opt => {
        const v = String(opt.value || '').trim();
        if (v && !v.startsWith('__GROUP__:')) list.add(v);
      });
    }
    (tabState.nccs || []).forEach(n => {
      const v = String(n || '').trim();
      if (v) list.add(v);
    });
    const cur = String(currentSupplier || '').trim();
    if (cur) list.add(cur);
    return [...list].sort((a, b) => a.localeCompare(b, 'vi'));
  }

  function moModalChinhSua(id, container, onSwitchOrderUnc) {
    if (!isAdmin()) return thongBao('Chỉ Admin mới có quyền chỉnh sửa phiếu UNC NCC trả phí.', 'Không có quyền');
    const item = tabState.items.find(it => String(it._id) === String(id));
    if (!item) return thongBao('Không tìm thấy thông tin phiếu UNC.', 'Lỗi');

    document.getElementById('untpEditModal')?.remove();
    const suppliers = layDanhSachNccChoSelect(item.supplier);
    const nccOptions = suppliers
      .map(s => `<option value="${esc(s)}" ${s === item.supplier ? 'selected' : ''}>${esc(s)}</option>`)
      .join('');
    const approvedNote = item.trangThai === 'Đã Duyệt'
      ? '<div style="margin-bottom:10px;padding:8px 12px;border-radius:8px;background:#fff7ed;border:1px solid #fdba74;color:#9a3412;font-size:12.5px;"><i class="fa-solid fa-triangle-exclamation"></i> Phiếu <strong>đã duyệt</strong> — thay đổi NCC, Số tiền hoặc Kỳ ghi nhận sẽ tự động cập nhật lại bảng <strong>Công Nợ NCC</strong>.</div>'
      : '';

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal active" id="untpEditModal" onclick="if(event.target===this)this.remove()" style="z-index:1200;">
        <div class="modal-content" role="dialog" aria-modal="true" style="max-width:600px;width:95vw;">
          <div class="modal-header">
            <h3 style="margin:0;font-size:1rem;"><i class="fa-solid fa-pen-to-square"></i> Chỉnh sửa UNC NCC Trả Phí</h3>
            <button type="button" class="btn btn-secondary" aria-label="Đóng" id="untpEditCloseBtn" style="padding:.25rem .6rem;"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div style="padding:.75rem 0;">
            ${approvedNote}
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label" for="untpEditSupplier">Nhà Cung Cấp *</label>
                <select id="untpEditSupplier" class="form-select">${nccOptions}</select>
              </div>
              <div class="form-group">
                <label class="form-label" for="untpEditAmount">Số Tiền (VNĐ) *</label>
                <input id="untpEditAmount" class="form-input" type="number" min="1" step="1" value="${Math.round(Number(item.amount || 0))}">
              </div>
              <div class="form-group">
                <label class="form-label" for="untpEditDate">Ngày Thanh Toán *</label>
                <input id="untpEditDate" class="form-input" type="date" value="${esc(item.paymentDate || '')}">
              </div>
              <div class="form-group">
                <label class="form-label" for="untpEditPeriod">Kỳ Ghi Nhận (Năm - Tháng) *</label>
                <input id="untpEditPeriod" class="form-input" type="month" value="${esc(item.paymentPeriod || '')}">
              </div>
              <div class="form-group">
                <label class="form-label" for="untpEditBank">Ngân Hàng</label>
                <input id="untpEditBank" class="form-input" maxlength="160" value="${esc(item.tenNganHang || '')}">
              </div>
              <div class="form-group">
                <label class="form-label" for="untpEditTxCode">Mã Giao Dịch</label>
                <input id="untpEditTxCode" class="form-input" maxlength="160" value="${esc(item.maGiaoDich || '')}">
              </div>
              <div class="form-group" style="grid-column:1 / -1;">
                <label class="form-label" for="untpEditNote">Nội Dung UNC</label>
                <textarea id="untpEditNote" class="form-input" rows="2" maxlength="500">${esc(item.noiDung || '')}</textarea>
              </div>
            </div>
            <div id="untpEditError" style="display:none;color:#dc2626;font-size:13px;margin-top:6px;"></div>
          </div>
          <div class="modal-footer" style="display:flex;justify-content:flex-end;gap:.5rem;">
            <button type="button" class="btn btn-secondary" id="untpEditCancelBtn">Hủy</button>
            <button type="button" class="btn btn-primary" id="untpEditSaveBtn"><i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi</button>
          </div>
        </div>
      </div>
    `);

    const modal = document.getElementById('untpEditModal');
    const closeModal = () => modal?.remove();
    modal.querySelector('#untpEditCloseBtn')?.addEventListener('click', closeModal);
    modal.querySelector('#untpEditCancelBtn')?.addEventListener('click', closeModal);
    modal.querySelector('#untpEditDate')?.addEventListener('change', e => {
      const p = modal.querySelector('#untpEditPeriod');
      if (p && !p.value && e.target.value) p.value = e.target.value.slice(0, 7);
    });
    modal.querySelector('#untpEditSaveBtn')?.addEventListener('click', async () => {
      const btn = modal.querySelector('#untpEditSaveBtn');
      const errEl = modal.querySelector('#untpEditError');
      errEl.style.display = 'none';
      const showErr = msg => { errEl.textContent = msg; errEl.style.display = 'block'; };

      const supplier = modal.querySelector('#untpEditSupplier').value.trim();
      const amount = Math.round(Number(modal.querySelector('#untpEditAmount').value || 0));
      const paymentDate = modal.querySelector('#untpEditDate').value.trim();
      const paymentPeriod = modal.querySelector('#untpEditPeriod').value.trim();
      const tenNganHang = modal.querySelector('#untpEditBank').value.trim();
      const maGiaoDich = modal.querySelector('#untpEditTxCode').value.trim();
      const noiDung = modal.querySelector('#untpEditNote').value.trim();

      if (!supplier || !paymentDate || !paymentPeriod || !Number.isFinite(amount) || amount <= 0) {
        return showErr('Vui lòng nhập đầy đủ NCC, ngày, kỳ và số tiền hợp lệ.');
      }

      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
      try {
        const res = await fetch(`${apiBase()}/${encodeURIComponent(id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ supplier, amount, paymentDate, paymentPeriod, tenNganHang, maGiaoDich, noiDung })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.message || 'Không thể cập nhật phiếu UNC.');
        closeModal();
        thongBao('Đã cập nhật phiếu UNC NCC Trả Phí.');
        await taiDanhSach(tabState.page);
        veBang(container, onSwitchOrderUnc);
      } catch (err) {
        showErr(err.message || 'Lỗi kết nối máy chủ.');
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi';
      }
    });
  }

  async function xemTepUnc(id) {
    try {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(id)}/image`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải tệp UNC.');
      const dataUrl = json.data?.imageData || '';
      const name = json.data?.imageName || 'unc-ncc-tra-phi';
      if (typeof window.openImagePreview === 'function' && dataUrl.startsWith('data:image/')) {
        window.openImagePreview(dataUrl, name);
        return;
      }
      const w = window.open('', '_blank');
      if (w) {
        w.document.write(dataUrl.startsWith('data:application/pdf')
          ? `<iframe src="${dataUrl}" style="width:100%;height:100vh;border:none;"></iframe>`
          : `<img src="${dataUrl}" style="max-width:100%;display:block;margin:auto;">`);
      }
    } catch (err) {
      thongBao(err.message || 'Không thể xem tệp UNC.', 'Lỗi');
    }
  }

  async function duyetPhieu(id, trangThai, container, onSwitchOrderUnc) {
    let lyDoTuChoi = '';
    if (trangThai === 'Từ Chối') {
      const lyDo = window.prompt('Nhập lý do từ chối phiếu UNC này:', '');
      if (lyDo === null) return;
      lyDoTuChoi = lyDo.trim();
    }
    try {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(id)}/duyet`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai, lyDoTuChoi })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể cập nhật trạng thái duyệt.');
      thongBao(trangThai === 'Đã Duyệt' ? 'Đã duyệt UNC NCC Trả Phí và ghi nhận vào Công Nợ NCC.' : 'Đã từ chối phiếu UNC.');
      await taiDanhSach(tabState.page);
      veBang(container, onSwitchOrderUnc);
    } catch (err) {
      thongBao(err.message || 'Lỗi duyệt phiếu.', 'Lỗi');
    }
  }

  async function renderTab(container, onSwitchOrderUnc) {
    if (!container) return;
    container.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải UNC NCC trả phí...</span></div>';
    try {
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    } catch (err) {
      container.innerHTML = `<div class="empty-state">${esc(err.message)}</div>`;
    }
  }

  async function laySoChoDuyet() {
    try {
      const res = await fetch(`${apiBase()}?page=1&limit=1&status=Chờ%20Duyệt`);
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        tabState.choDuyet = json.data?.choDuyet || 0;
        return tabState.choDuyet;
      }
    } catch (_) {}
    return 0;
  }

  window.UncNccTraPhi = {
    ensureFormInModal,
    populateSupplierOptions,
    renderTab,
    renderSubTabs,
    laySoChoDuyet
  };
})();
