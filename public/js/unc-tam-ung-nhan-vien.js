(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);

  const apiBase = () => `${window.API_BASE_URL || ''}/api/unc-tam-ung-nhan-vien`;
  const isAdmin = () => Boolean(window.currentUser?.role?.name === 'Admin' || window.currentUser?.isSuperAdmin || (typeof currentUser !== 'undefined' && (currentUser?.role?.name === 'Admin' || currentUser?.isSuperAdmin)));

  const tabState = {
    items: [],
    page: 1,
    total: 0,
    choDuyet: 0,
    totalPages: 1,
    status: 'ALL',
    employee: 'ALL',
    paymentPeriod: '',
    employees: [],
    reqId: 0
  };

  let uploadFileState = { name: '', dataUrl: '' };

  function thongBao(msg, title = 'UNC Tạm Ứng Nhân Viên') {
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
    const statusEl = document.getElementById('utunvAiStatus');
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
      const amountEl = document.getElementById('utunvAmount');
      const dateEl = document.getElementById('utunvDate');
      const periodEl = document.getElementById('utunvPeriod');
      const bankEl = document.getElementById('utunvBank');
      const txEl = document.getElementById('utunvTxCode');
      const noteEl = document.getElementById('utunvNote');

      if (amountEl && Number(d.soTien) > 0) amountEl.value = String(Math.round(Number(d.soTien)));
      if (dateEl && d.ngayThanhToan) {
        dateEl.value = d.ngayThanhToan;
        if (periodEl) periodEl.value = String(d.ngayThanhToan).slice(0, 7);
      }
      if (bankEl && d.tenNganHang) bankEl.value = d.tenNganHang;
      if (txEl && d.maGiaoDich) txEl.value = d.maGiaoDich;
      if (noteEl && d.noiDungChuyenKhoan) noteEl.value = d.noiDungChuyenKhoan;

      if (statusEl) {
        statusEl.innerHTML = '<span style="color:var(--status-success);"><i class="fa-solid fa-wand-magic-sparkles"></i> AI đã trích xuất thông tin UNC. Vui lòng kiểm tra và chọn nhân viên trước khi gửi duyệt.</span>';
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
    uploadFileState = { name: file.name || `unc-tam-ung-nv-${Date.now()}.png`, dataUrl };
    const nameEl = document.getElementById('utunvFileName');
    if (nameEl) nameEl.textContent = uploadFileState.name;
    await docUncBangAi(dataUrl);
  }

  async function populateEmployeeOptions() {
    const select = document.getElementById('utunvEmployee');
    if (!select) return;
    const cur = select.value;
    let records = (typeof allEmployees !== 'undefined' && Array.isArray(allEmployees))
      ? allEmployees
      : (Array.isArray(window.allEmployees) ? window.allEmployees : []);
    if (!records.length) {
      try {
        const res = await fetch(`${window.API_BASE_URL || ''}/api/employees`);
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success && Array.isArray(json.data)) records = json.data;
      } catch (_) {}
    }
    const employees = [...new Set(
      records
        .filter(emp => emp && emp.isActive !== false && emp.name)
        .map(emp => String(emp.name).trim())
        .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'vi'));

    select.innerHTML = '<option value="">-- Chọn nhân viên tạm ứng --</option>'
      + employees.map(name => `<option value="${esc(name)}">${esc(name)}</option>`).join('');
    if (cur && employees.includes(cur)) select.value = cur;
  }

  function ensureFormInModal(form) {
    if (!form) return;
    const switchWrap = form.querySelector('#paymentTypeSwitch');
    if (switchWrap && !switchWrap.querySelector('#paymentTamUngNvTypeButton')) {
      switchWrap.insertAdjacentHTML(
        'beforeend',
        '<button type="button" id="paymentTamUngNvTypeButton" class="btn btn-secondary" onclick="setSupplierPaymentType(\'tam-ung-nv\')"><i class="fa-solid fa-hand-holding-dollar"></i> Tạm Ứng Nhân Viên (UNC)</button>'
      );
    }

    if (!form.querySelector('#uncTamUngNvForm')) {
      const today = new Date().toISOString().slice(0, 10);
      const html = `
        <div id="uncTamUngNvForm" style="display:none;">
          <div class="form-grid">
            <div class="form-group" style="grid-column:1 / -1;">
              <label class="form-label">Ảnh / PDF UNC Tạm Ứng Nhân Viên (AI tự đọc) *</label>
              <div id="utunvDropzone" class="supplier-payment-dropzone" tabindex="0">
                <i class="fa-solid fa-cloud-arrow-up"></i>
                <span>Kéo thả, bấm chọn tệp hoặc dán ảnh (Ctrl+V)</span>
                <span id="utunvFileName" class="supplier-payment-file-name">Chưa chọn tệp</span>
                <input id="utunvFileInput" type="file" accept="image/*,application/pdf" hidden>
              </div>
              <div id="utunvAiStatus" class="cell-sub" style="margin-top:6px;">Hỗ trợ ảnh hoặc PDF tối đa 8MB.</div>
            </div>
            <div class="form-group">
              <label class="form-label">Nhân Viên Tạm Ứng *</label>
              <select id="utunvEmployee" class="form-select"><option value="">-- Chọn nhân viên tạm ứng --</option></select>
            </div>
            <div class="form-group">
              <label class="form-label">Số Tiền Tạm Ứng *</label>
              <input id="utunvAmount" class="form-input" type="number" min="1" step="1" placeholder="Số tiền...">
            </div>
            <div class="form-group">
              <label class="form-label">Ngày Tạm Ứng *</label>
              <input id="utunvDate" class="form-input" type="date" value="${today}">
            </div>
            <div class="form-group">
              <label class="form-label">Kỳ Lương Áp Dụng (Năm - Tháng) *</label>
              <input id="utunvPeriod" class="form-input" type="month" value="${today.slice(0, 7)}">
            </div>
            <div class="form-group">
              <label class="form-label">Ngân Hàng</label>
              <input id="utunvBank" class="form-input" maxlength="160" placeholder="Tên ngân hàng...">
            </div>
            <div class="form-group">
              <label class="form-label">Mã Giao Dịch</label>
              <input id="utunvTxCode" class="form-input" maxlength="160" placeholder="Mã giao dịch UNC...">
            </div>
            <div class="form-group" style="grid-column:1 / -1;">
              <label class="form-label">Nội Dung UNC</label>
              <textarea id="utunvNote" class="form-input" rows="2" maxlength="500" placeholder="Nội dung chuyển khoản tạm ứng..."></textarea>
            </div>
          </div>
          <div class="notification-form-actions">
            <button type="button" class="btn btn-primary" id="utunvSubmitBtn"><i class="fa-solid fa-paper-plane"></i> Gửi Duyệt UNC</button>
          </div>
        </div>
      `;
      const modalBody = form.querySelector('.supplier-payment-modal-content') || form.querySelector('.modal-content') || form;
      const historyEl = modalBody.querySelector('#supplierPaymentHistory');
      if (historyEl) historyEl.insertAdjacentHTML('beforebegin', html);
      else modalBody.insertAdjacentHTML('beforeend', html);

      const dropzone = form.querySelector('#utunvDropzone');
      const fileInput = form.querySelector('#utunvFileInput');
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
      form.querySelector('#utunvDate')?.addEventListener('change', e => {
        const p = form.querySelector('#utunvPeriod');
        if (p && e.target.value) p.value = e.target.value.slice(0, 7);
      });
      form.querySelector('#utunvSubmitBtn')?.addEventListener('click', submitUncTamUngNv);
    }

    populateEmployeeOptions();
  }

  async function submitUncTamUngNv() {
    const btn = document.getElementById('utunvSubmitBtn');
    const employee = document.getElementById('utunvEmployee')?.value.trim();
    const amount = Number(document.getElementById('utunvAmount')?.value || 0);
    const paymentDate = document.getElementById('utunvDate')?.value || '';
    const paymentPeriod = document.getElementById('utunvPeriod')?.value || '';

    if (!uploadFileState.dataUrl) return thongBao('Vui lòng đính kèm ảnh hoặc PDF UNC.', 'Thiếu tệp UNC');
    if (!employee || !paymentDate || !paymentPeriod || !Number.isFinite(amount) || amount <= 0) {
      return thongBao('Vui lòng chọn nhân viên và nhập đầy đủ ngày, kỳ, số tiền hợp lệ.', 'Thiếu thông tin');
    }

    if (btn) btn.disabled = true;
    try {
      const res = await fetch(apiBase(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employee,
          amount,
          paymentDate,
          paymentPeriod,
          tenNganHang: document.getElementById('utunvBank')?.value.trim() || '',
          maGiaoDich: document.getElementById('utunvTxCode')?.value.trim() || '',
          noiDung: document.getElementById('utunvNote')?.value.trim() || '',
          imageData: uploadFileState.dataUrl,
          imageName: uploadFileState.name
        })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể gửi UNC tạm ứng nhân viên.');

      uploadFileState = { name: '', dataUrl: '' };
      const fileNameEl = document.getElementById('utunvFileName');
      if (fileNameEl) fileNameEl.textContent = 'Chưa chọn tệp';
      document.getElementById('utunvAmount').value = '';
      document.getElementById('utunvBank').value = '';
      document.getElementById('utunvTxCode').value = '';
      document.getElementById('utunvNote').value = '';
      const aiStatus = document.getElementById('utunvAiStatus');
      if (aiStatus) aiStatus.textContent = 'Hỗ trợ ảnh hoặc PDF tối đa 8MB.';
      thongBao('Đã gửi UNC Tạm Ứng Nhân Viên sang tab UNC để Admin duyệt.');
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
      employee: tabState.employee
    });
    if (tabState.paymentPeriod) params.set('paymentPeriod', tabState.paymentPeriod);
    const res = await fetch(`${apiBase()}?${params.toString()}`);
    const json = await res.json().catch(() => ({}));
    if (reqId !== tabState.reqId) return false;
    if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải danh sách UNC tạm ứng nhân viên.');
    const d = json.data || {};
    tabState.items = d.items || [];
    tabState.total = d.total || 0;
    tabState.choDuyet = d.choDuyet || 0;
    tabState.page = d.page || 1;
    tabState.totalPages = d.totalPages || 1;
    tabState.employees = d.employees || [];
    return true;
  }

  function veBang(container, onSwitchOrderUnc) {
    const revEl = document.getElementById('currentMonthRevenue');
    const countEl = document.getElementById('totalOrdersCount');
    if (revEl) revEl.innerText = `${tabState.total} phiếu UNC`;
    if (countEl) countEl.innerText = `${tabState.choDuyet} chờ duyệt`;

    const subTabsHtml = window.UncNccTraPhi?.renderSubTabs ? window.UncNccTraPhi.renderSubTabs('tam-ung-nv') : '';
    const empOpts = tabState.employees.map(emp => `<option value="${esc(emp)}" ${tabState.employee === emp ? 'selected' : ''}>${esc(emp)}</option>`).join('');
    const rowsHtml = tabState.items.length
      ? tabState.items.map(item => {
        const cls = item.trangThai === 'Đã Duyệt' ? 'status-yes' : item.trangThai === 'Từ Chối' ? 'status-no' : 'status-pending';
        const ckMeta = [item.tenNganHang, item.maGiaoDich ? `GD: ${item.maGiaoDich}` : '', item.noiDung].filter(Boolean).join(' · ');
        const canReview = isAdmin() && item.trangThai !== 'Đã Duyệt';
        return `
          <tr>
            <td><strong>${esc(item.employee)}</strong></td>
            <td style="text-align:right;font-weight:700;color:var(--primary);">${Number(item.amount || 0).toLocaleString('vi-VN')} đ</td>
            <td>${esc(item.paymentDate || '--')}<small class="cell-sub">Kỳ ${esc(item.paymentPeriod || '--')}</small></td>
            <td><div>${esc(item.imageName || '--')}</div>${ckMeta ? `<small class="cell-sub">${esc(ckMeta)}</small>` : ''}</td>
            <td>${esc(item.nguoiGui || '--')}<small class="cell-sub">${item.createdAt ? new Date(item.createdAt).toLocaleString('vi-VN') : ''}</small></td>
            <td>
              <span class="status-badge ${cls}">${esc(item.trangThai)}</span>
              ${item.nguoiDuyet ? `<small class="cell-sub">${esc(item.nguoiDuyet)}</small>` : ''}
              ${item.trangThai === 'Từ Chối' && item.lyDoTuChoi ? `<small class="cell-sub" style="color:var(--status-danger);">Lý do: ${esc(item.lyDoTuChoi)}</small>` : ''}
            </td>
            <td>
              <div class="unc-action-buttons">
                ${item.hasImage ? `<button type="button" class="btn btn-secondary unc-action-btn" data-utunv-view="${esc(item._id)}" title="Xem UNC"><i class="fa-solid fa-eye"></i></button>` : ''}
                ${canReview ? `<button type="button" class="btn btn-success unc-action-btn" data-utunv-approve="${esc(item._id)}" title="Duyệt"><i class="fa-solid fa-check"></i></button>` : ''}
                ${isAdmin() && item.trangThai === 'Chờ Duyệt' ? `<button type="button" class="btn btn-danger unc-action-btn" data-utunv-reject="${esc(item._id)}" title="Từ chối"><i class="fa-solid fa-xmark"></i></button>` : ''}
                ${isAdmin() ? `<button type="button" class="btn btn-danger unc-action-btn" data-utunv-delete="${esc(item._id)}" title="Xóa phiếu"><i class="fa-solid fa-trash"></i></button>` : ''}
              </div>
            </td>
          </tr>
        `;
      }).join('')
      : '<tr><td colspan="7" class="empty-state">Chưa có phiếu UNC tạm ứng nhân viên nào.</td></tr>';

    container.innerHTML = `
      ${subTabsHtml}
      <div class="overview-card" style="width:100%;">
        <div class="overview-card-title"><i class="fa-solid fa-hand-holding-dollar"></i> Danh Sách UNC Tạm Ứng Nhân Viên</div>
        <div class="unc-filter-bar">
          <div class="form-group">
            <label class="form-label" for="utunvFilterStatus">Trạng thái</label>
            <select id="utunvFilterStatus" class="form-select">
              <option value="ALL">Tất cả trạng thái</option>
              ${['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'].map(s => `<option value="${s}" ${tabState.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="utunvFilterEmp">Nhân viên</label>
            <select id="utunvFilterEmp" class="form-select">
              <option value="ALL">Tất cả nhân viên</option>
              ${empOpts}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="utunvFilterPeriod">Kỳ lương</label>
            <input id="utunvFilterPeriod" type="month" class="form-input" value="${esc(tabState.paymentPeriod)}">
          </div>
          <span class="unc-filter-count">${tabState.total.toLocaleString('vi-VN')} kết quả</span>
        </div>
        <div style="overflow-x:auto;">
          <table class="unc-management-table">
            <thead>
              <tr><th>Nhân Viên</th><th style="text-align:right;">Số Tiền</th><th>Ngày / Kỳ</th><th>Tệp & Nội Dung UNC</th><th>Người Gửi</th><th>Trạng Thái</th><th>Thao Tác</th></tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <div style="margin-top:10px;">
          Trang ${tabState.page}/${tabState.totalPages}
          <button type="button" class="btn btn-secondary" id="utunvPrevBtn" ${tabState.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="btn btn-secondary" id="utunvNextBtn" ${tabState.page >= tabState.totalPages ? 'disabled' : ''}>Tiếp</button>
        </div>
      </div>
    `;

    container.querySelector('[data-unc-subtab="orders"]')?.addEventListener('click', () => onSwitchOrderUnc?.());
    container.querySelector('[data-unc-subtab="ncc-tra-phi"]')?.addEventListener('click', () => {
      window.UncNccTraPhi?.renderTab(container, onSwitchOrderUnc);
    });
    container.querySelector('[data-unc-subtab="unc-gop-khach"]')?.addEventListener('click', () => {
      window.UncGopKhach?.renderTab(container, onSwitchOrderUnc);
    });
    container.querySelector('#utunvFilterStatus')?.addEventListener('change', async e => {
      tabState.status = e.target.value;
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#utunvFilterEmp')?.addEventListener('change', async e => {
      tabState.employee = e.target.value;
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#utunvFilterPeriod')?.addEventListener('change', async e => {
      tabState.paymentPeriod = e.target.value;
      await taiDanhSach(1);
      veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#utunvPrevBtn')?.addEventListener('click', async () => {
      if (tabState.page > 1 && await taiDanhSach(tabState.page - 1)) veBang(container, onSwitchOrderUnc);
    });
    container.querySelector('#utunvNextBtn')?.addEventListener('click', async () => {
      if (tabState.page < tabState.totalPages && await taiDanhSach(tabState.page + 1)) veBang(container, onSwitchOrderUnc);
    });

    container.querySelectorAll('[data-utunv-view]').forEach(btn => {
      btn.addEventListener('click', () => xemTepUnc(btn.dataset.utunvView));
    });
    container.querySelectorAll('[data-utunv-approve]').forEach(btn => {
      btn.addEventListener('click', () => duyetPhieu(btn.dataset.utunvApprove, 'Đã Duyệt', container, onSwitchOrderUnc));
    });
    container.querySelectorAll('[data-utunv-reject]').forEach(btn => {
      btn.addEventListener('click', () => duyetPhieu(btn.dataset.utunvReject, 'Từ Chối', container, onSwitchOrderUnc));
    });
    container.querySelectorAll('[data-utunv-delete]').forEach(btn => {
      btn.addEventListener('click', () => xoaPhieu(btn.dataset.utunvDelete, container, onSwitchOrderUnc));
    });
  }

  async function xemTepUnc(id) {
    try {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(id)}/image`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải tệp UNC.');
      const dataUrl = json.data?.imageData || '';
      const name = json.data?.imageName || 'unc-tam-ung-nhan-vien';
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
      const lyDo = window.prompt('Nhập lý do từ chối phiếu UNC tạm ứng này:', '');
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
      thongBao(trangThai === 'Đã Duyệt' ? 'Đã duyệt UNC Tạm Ứng và cộng vào Quản Lý Lương & Công Nợ Nhân Viên.' : 'Đã từ chối phiếu UNC tạm ứng.');
      await taiDanhSach(tabState.page);
      veBang(container, onSwitchOrderUnc);
    } catch (err) {
      thongBao(err.message || 'Lỗi duyệt phiếu.', 'Lỗi');
    }
  }

  async function xoaPhieu(id, container, onSwitchOrderUnc) {
    if (!window.confirm('Xóa phiếu UNC tạm ứng nhân viên này? Nếu phiếu đã duyệt, số tiền tạm ứng sẽ tự động trừ lại khỏi bảng lương & công nợ.')) return;
    try {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể xóa phiếu UNC.');
      thongBao('Đã xóa phiếu UNC tạm ứng nhân viên.');
      await taiDanhSach(tabState.page);
      veBang(container, onSwitchOrderUnc);
    } catch (err) {
      thongBao(err.message || 'Lỗi xóa phiếu.', 'Lỗi');
    }
  }

  async function renderTab(container, onSwitchOrderUnc) {
    if (!container) return;
    container.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải UNC tạm ứng nhân viên...</span></div>';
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

  function laySoChoDuyetHienTai() {
    return tabState.choDuyet || 0;
  }

  window.UncTamUngNhanVien = {
    ensureFormInModal,
    populateEmployeeOptions,
    renderTab,
    laySoChoDuyet,
    laySoChoDuyetHienTai
  };
})();
