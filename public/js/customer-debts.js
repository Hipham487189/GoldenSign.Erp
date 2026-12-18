(function () {
  const root = document.getElementById('mainContainerBox');
  const baseUrl = window.API_BASE_URL;
  const state = {
    tab: 'customer',
    employee: '',
    customerId: '',
    customerLabel: '',
    year: new Date().getFullYear(),
    page: 1,
    pageSize: 25,
    detailPage: 1,
    summary: null,
    monthly: null,
    paymentHistory: null,
    paymentPage: 1,
    chiTietThanhToanTrang: 1,
    chiTietThanhToanThang: '',
    chiTietThanhToanYeuCau: 0,
    sort: 'remaining',
    chartMode: 'combo',
    collapsedTables: Object.create(null),
    options: { employees: [], customers: [] },
    isAdmin: false,
    username: '',
    coQuyenSuaTaiChinh: false,
    detailDeductions: [],
    detailEmployeeName: '',
    detailRemaining: 0,
    employeeSelfId: '',
    employeeSelfName: ''
  };
  let customerSearchTimer = null;
  let customerSearchRequest = 0;

  const money = value => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
  const formatMoneyInput = value => {
    const raw = String(value ?? '').replace(/[^\d]/g, '');
    return raw ? Number(raw).toLocaleString('vi-VN') : '';
  };
  const parseMoneyInput = value => {
    const raw = String(value ?? '').replace(/[^\d]/g, '');
    return raw ? Number(raw) : NaN;
  };
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const query = values => new URLSearchParams(Object.entries(values).filter(([, value]) => value !== '' && value !== null && value !== undefined)).toString();

  function injectStyles() {
    if (document.getElementById('customerDebtStyles')) return;
    const link = document.createElement('link');
    link.id = 'customerDebtStyles';
    link.rel = 'stylesheet';
    link.href = 'public/css/customer-debts.css?v=ugk-5';
    document.head.appendChild(link);
    const employeeLink = link.cloneNode();
    employeeLink.id = 'employeeDebtStyles';
    employeeLink.href = 'public/css/employee-debts.css?v=edb-sosanh-color-1';
    document.head.appendChild(employeeLink);
  }

  async function request(path, params = {}) {
    const url = `${baseUrl}/api/cong-no/${path}?${query(params)}`;
    const response = await fetch(url);
    const responseText = await response.text();
    let result;
    try {
      result = JSON.parse(responseText);
    } catch (error) {
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html') || /^\s*<!doctype html/i.test(responseText)) {
        throw new Error(`API ${path} trả về trang HTML thay vì JSON (HTTP ${response.status}). Hãy khởi động lại backend để nạp API công nợ mới.`);
      }
      throw new Error(`API ${path} trả về dữ liệu không hợp lệ (HTTP ${response.status}).`);
    }
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải báo cáo công nợ.');
    return result.data;
  }

  const find = selector => root.querySelector(selector) || document.querySelector('#cdFilters ' + selector.replace(/^#cdFilters\s*/, '')) || (selector === '#cdFilters' ? document.getElementById('cdFilters') : null);
  const findAll = selector => [...root.querySelectorAll(selector), ...document.querySelectorAll('#cdFilters ' + selector)];

  function renderShell() {
    const currentYear = new Date().getFullYear();
    const years = Array.from({ length: 7 }, (_, index) => currentYear - 5 + index);
    const employeeRecords = [...state.options.employees];
    if (state.employeeSelfId && !employeeRecords.some(employee => employee.id === state.employeeSelfId)) {
      employeeRecords.unshift({ id: state.employeeSelfId, name: state.employeeSelfName });
    }
    const employeeOptions = employeeRecords.map(employee => `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.name)}</option>`).join('');
    root.innerHTML = `
      <section class="customer-debt-dashboard" aria-label="Quản lý công nợ">
        <form class="cd-filters" id="cdFilters">
          <label class="cd-filter cd-employee-filter">
            <span>Nhân viên</span>
            <select id="cdEmployee" ${state.employeeSelfId ? 'disabled' : ''}>
              <option value="">Tất cả nhân viên</option>${employeeOptions}
            </select>
          </label>
          <label class="cd-filter cd-customer-filter">
            <span>Khách hàng</span>
            <div class="cd-combobox">
              <input id="cdCustomer" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="cdCustomerOptions" autocomplete="off" placeholder="Tất cả khách hàng">
              <div id="cdCustomerOptions" class="cd-combobox-options" role="listbox" hidden></div>
            </div>
          </label>
          <label class="cd-filter cd-date-filter">
            <span>Từ ngày</span>
            <input id="cdFromDate" type="date" value="${currentYear}-01-01">
          </label>
          <label class="cd-filter cd-date-filter">
            <span>Đến ngày</span>
            <input id="cdToDate" type="date" value="${currentYear}-12-31">
          </label>
          <label class="cd-filter cd-year-filter">
            <span>Năm báo cáo</span>
            <select id="cdYear">${years.map(year => `<option value="${year}" ${year === currentYear ? 'selected' : ''}>${year}</option>`).join('')}</select>
          </label>
          <label class="cd-filter cd-month-filter">
            <span>Tháng</span>
            <select id="cdMonth"><option value="">Cả năm</option>${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">Tháng ${i + 1}</option>`).join('')}</select>
          </label>
          <button class="cd-report-button" type="submit"><i class="fa-solid fa-chart-line"></i> Xem báo cáo</button>
        </form>
        <div id="cdNotice" class="cd-notice" hidden></div>
        <div id="cdReport" class="cd-report"><div class="cd-loading">Chọn bộ lọc và nhấn “Xem báo cáo”.</div></div>
        <aside id="cdDrawer" class="cd-drawer" aria-hidden="true"></aside>
      </section>`;
    const tabs = document.createElement('div');
    tabs.id = 'customerDebtHeaderTabs';
    tabs.className = 'cd-tabs cd-header-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Loại công nợ');
    tabs.innerHTML = `
      <button type="button" class="cd-tab is-active" data-tab="customer" role="tab" aria-selected="true">Công nợ khách hàng</button>
      <button type="button" class="cd-tab" data-tab="employee" role="tab" aria-selected="false">Công nợ nhân viên</button>`;
    document.getElementById('pageTitle')?.insertAdjacentElement('afterend', tabs);
    const filters = root.querySelector('#cdFilters');
    const headingRow = document.querySelector('.page-heading-row');
    if (filters && headingRow) {
      filters.classList.add('cd-filters-header');
      headingRow.classList.add('cd-heading-row');
      headingRow.appendChild(filters);
    }
    find('#cdEmployee').value = state.employeeSelfId || state.employee;
    find('#cdCustomer').value = state.customerLabel;
    const currentMonth = () => (Number(find('#cdYear').value) === new Date().getFullYear() ? String(new Date().getMonth() + 1) : '');
    find('#cdYear').addEventListener('change', event => {
      const year = Number(event.target.value);
      find('#cdMonth').value = currentMonth();
      find('#cdMonth').dispatchEvent(new Event('change'));
    });
    find('#cdMonth').addEventListener('change', event => {
      const year = Number(find('#cdYear').value);
      const month = Number(event.target.value);
      if (!month) { find('#cdFromDate').value = `${year}-01-01`; find('#cdToDate').value = `${year}-12-31`; return; }
      const mm = String(month).padStart(2, '0');
      const last = new Date(year, month, 0).getDate();
      find('#cdFromDate').value = `${year}-${mm}-01`;
      find('#cdToDate').value = `${year}-${mm}-${last}`;
    });
    find('#cdMonth').value = currentMonth();
    if (find('#cdMonth').value) find('#cdMonth').dispatchEvent(new Event('change'));

    find('.cd-year-filter').hidden = false;
    find('#cdEmployee').addEventListener('change', async event => {
      state.employee = event.target.value;
      state.customerId = '';
      state.customerLabel = '';
      find('#cdCustomer').value = '';
      await loadCustomerOptions().catch(showFilterError);
    });
    find('#cdCustomer').addEventListener('input', event => {
      state.customerId = '';
      state.customerLabel = event.target.value.trim();
      setCustomerOptionsOpen(true);
      clearTimeout(customerSearchTimer);
      customerSearchTimer = setTimeout(() => loadCustomerOptions().catch(showFilterError), 250);
    });
    find('#cdCustomer').addEventListener('focus', () => {
      setCustomerOptionsOpen(true);
      loadCustomerOptions().catch(showFilterError);
    });
    find('#cdCustomer').addEventListener('keydown', handleCustomerKeydown);
    find('#cdCustomerOptions').addEventListener('click', event => {
      const option = event.target.closest('[data-customer-option]');
      if (!option) return;
      state.customerId = option.dataset.customerOption;
      state.customerLabel = option.dataset.customerName;
      find('#cdCustomer').value = state.customerLabel;
      setCustomerOptionsOpen(false);
    });
    document.addEventListener('pointerdown', handleCustomerOutsideClick);
    find('#cdFilters').addEventListener('submit', event => {
      event.preventDefault();
      state.page = 1;
      state.employee = find('#cdEmployee').value;
      if (!state.customerId) state.customerLabel = find('#cdCustomer').value.trim();
      state.year = Number(find('#cdYear').value);
      loadReport();
    });
    tabs.addEventListener('click', event => {
      const button = event.target.closest('[data-tab]');
      if (!button || button.dataset.tab === state.tab) return;
      state.tab = button.dataset.tab;
      state.page = 1;
      tabs.querySelectorAll('.cd-tab').forEach(tab => {
        const active = tab === button;
        tab.classList.toggle('is-active', active);
        tab.setAttribute('aria-selected', String(active));
      });
      find('.cd-customer-filter').hidden = state.tab === 'employee';
      find('#cdFromDate').parentElement.hidden = state.tab === 'employee';
      find('#cdToDate').parentElement.hidden = state.tab === 'employee';
      loadReport();
    });
    find('#cdReport').addEventListener('click', handleReportClick);
    find('#cdReport').addEventListener('keydown', event => {
      if ((event.key === 'Enter' || event.key === ' ') && event.target.closest?.('.cd-chart-hit')) {
        event.preventDefault();
        event.target.closest('.cd-chart-hit').click();
      }
    });
    find('#cdReport').addEventListener('mouseover', event => {
      const hit = event.target.closest?.('.cd-chart-hit');
      if (hit) updateChartHover(Number(hit.dataset.monthIdx));
    });
    find('#cdReport').addEventListener('focusin', event => {
      const hit = event.target.closest?.('.cd-chart-hit');
      if (hit) updateChartHover(Number(hit.dataset.monthIdx));
    });
    find('#cdReport').addEventListener('mouseleave', () => clearChartHover());
    find('#cdReport').addEventListener('focusout', event => {
      if (!event.relatedTarget?.closest?.('.cd-chart-stage')) clearChartHover();
    });
    find('#cdReport').addEventListener('change', event => {
      if (event.target.id === 'cdCustomerSort') {
        state.sort = event.target.value;
        loadReport();
      }
    });
    find('#cdDrawer').addEventListener('click', handleDrawerClick);
    find('#cdDrawer').addEventListener('input', event => {
      const moneyInput = event.target.closest('[data-order-field]');
      if (moneyInput) moneyInput.value = formatMoneyInput(moneyInput.value);
    });
  }

  async function loadOptions() {
    const data = await request('khach-hang/options', { employeeId: state.employeeSelfId || state.employee });
    state.options = data;
    const select = find('#cdEmployee');
    if (select) {
      const selected = state.employeeSelfId || state.employee;
      const employeeRecords = [...(data.employees || [])];
      if (state.employeeSelfId && !employeeRecords.some(employee => employee.id === state.employeeSelfId)) {
        employeeRecords.unshift({ id: state.employeeSelfId, name: state.employeeSelfName });
      }
      select.innerHTML = `<option value="">Tất cả nhân viên</option>${employeeRecords.map(employee => `<option value="${escapeHtml(employee.id)}">${escapeHtml(employee.name)}</option>`).join('')}`;
      select.value = selected;
      select.disabled = Boolean(state.employeeSelfId);
    }
    applyCustomerOptions(data.customers || []);
  }

  async function loadCustomerOptions() {
    const customerQuery = find('#cdCustomer')?.value.trim() || '';
    const requestId = ++customerSearchRequest;
    const data = await request('khach-hang/options', { employeeId: state.employeeSelfId || state.employee, q: customerQuery });
    if (requestId !== customerSearchRequest) return;
    state.options.customers = data.customers || [];
    applyCustomerOptions(state.options.customers);
  }

  function applyCustomerOptions(customers) {
    const options = find('#cdCustomerOptions');
    if (!options) return;
    const optionsHtml = [`<button type="button" role="option" aria-selected="false" data-customer-option="" data-customer-name="">Tất cả khách hàng</button>`,
      ...customers.map(customer => `<button type="button" role="option" aria-selected="false" data-customer-option="${escapeHtml(customer.id)}" data-customer-name="${escapeHtml(customer.name)}">${escapeHtml(customer.name)}${customer.company ? ` · ${escapeHtml(customer.company)}` : ''}${customer.mst ? ` · MST ${escapeHtml(customer.mst)}` : ''}</button>`)];
    options.innerHTML = optionsHtml.join('');
    options.querySelectorAll('[data-customer-option]').forEach(option => {
      option.setAttribute('aria-selected', String(option.dataset.customerOption === state.customerId));
    });
    if (find('#cdCustomer')?.getAttribute('aria-expanded') === 'true') setCustomerOptionsOpen(true);
  }

  function setCustomerOptionsOpen(open) {
    const input = find('#cdCustomer');
    const options = find('#cdCustomerOptions');
    if (!input || !options) return;
    options.hidden = !open;
    input.setAttribute('aria-expanded', String(open));
    if (open) options.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }

  function handleCustomerKeydown(event) {
    const options = [...findAll('#cdCustomerOptions [data-customer-option]')];
    if (event.key === 'Escape') {
      setCustomerOptionsOpen(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setCustomerOptionsOpen(true);
      const activeIndex = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
      const nextIndex = event.key === 'ArrowDown'
        ? Math.min(options.length - 1, activeIndex + 1)
        : Math.max(0, activeIndex < 0 ? options.length - 1 : activeIndex - 1);
      options.forEach((option, index) => option.setAttribute('aria-selected', String(index === nextIndex)));
      options[nextIndex]?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && find('#cdCustomerOptions').hidden === false) {
      const active = find('#cdCustomerOptions [aria-selected="true"]');
      if (active) {
        event.preventDefault();
        state.customerId = active.dataset.customerOption;
        state.customerLabel = active.dataset.customerName;
        find('#cdCustomer').value = state.customerLabel;
        setCustomerOptionsOpen(false);
      }
    }
  }

  function handleCustomerOutsideClick(event) {
    if (!event.target.closest('.cd-combobox')) setCustomerOptionsOpen(false);
  }

  function showFilterError(error) {
    const notice = find('#cdNotice');
    notice.hidden = false;
    notice.textContent = error.message || 'Không thể tải danh sách khách hàng.';
  }

  function selectedFilters() {
    const employee = state.employeeSelfId || find('#cdEmployee')?.value || state.employee;
    const year = Number(find('#cdYear')?.value || state.year);
    if (state.tab === 'employee') return { employeeId: employee, year, month: find('#cdMonth')?.value || '' };
    return {
      employeeId: employee,
      customerId: state.customerId || find('#cdCustomer')?.value || state.customerLabel,
      year,
      fromDate: find('#cdFromDate')?.value || '',
      toDate: find('#cdToDate')?.value || ''
    };
  }

  async function loadReport() {
    const report = find('#cdReport');
    const filters = selectedFilters();
    state.year = filters.year;
    state.paymentPage = Math.max(1, state.paymentPage);
    report.innerHTML = '<div class="cd-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tổng hợp dữ liệu...</div>';
    try {
      if (state.tab === 'employee') {
        const notice = find('#cdNotice');
        await window.EmployeeDebtReport.render({ container: report, notice, filters, isAdmin: state.isAdmin, reload: loadReport });
      } else {
        const [summary, monthly] = await Promise.all([
          request('khach-hang/summary', { ...filters, page: state.page, limit: state.pageSize, sort: state.sort }),
          request('khach-hang/monthly', { employeeId: filters.employeeId, customerId: filters.customerId, year: filters.year })
        ]);
        state.summary = summary;
        state.monthly = monthly;
        renderCustomerReport();
      }
    } catch (error) {
      report.innerHTML = `<div class="cd-error"><i class="fa-solid fa-circle-exclamation"></i> ${escapeHtml(error.message)}</div>`;
    }
  }

  async function xuatExcelThangKhachHang(event) {
    const nut = event.currentTarget;
    const options = event.options || {};
    const tenKhachHang = state.customerLabel.trim();
    if (!tenKhachHang) {
      showFilterError(new Error('Không xác định được khách hàng cần xuất.'));
      return false;
    }
    const boLoc = selectedFilters();
    const nhanCu = nut.innerHTML;
    nut.disabled = true;
    nut.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xuất...';
    try {
      const phanHoi = await fetch(`${baseUrl}/api/cong-no/khach-hang/export?${query({
        employeeId: boLoc.employeeId,
        customerId: tenKhachHang,
        year: boLoc.year,
        fromDate: boLoc.fromDate,
        toDate: boLoc.toDate,
        paymentFilter: options.paymentFilter || 'all',
        columns: Array.isArray(options.columns) && options.columns.length ? options.columns.join(',') : '',
        includeDeductions: options.includeDeductions === false ? '0' : '1',
        includeSummary: options.includeSummary === false ? '0' : '1'
      })}`);
      if (!phanHoi.ok) {
        const loi = await phanHoi.json().catch(() => ({}));
        throw new Error(loi.message || 'Không thể xuất Excel.');
      }
      const duongDan = URL.createObjectURL(await phanHoi.blob());
      const tepTai = document.createElement('a');
      tepTai.href = duongDan;
      const tenTep = tenKhachHang.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '');
      const tuNgay = boLoc.fromDate || `${boLoc.year}-01-01`;
      const denNgay = boLoc.toDate || `${boLoc.year}-12-31`;
      const hauTo = options.paymentFilter && options.paymentFilter !== 'all' ? `-${options.paymentFilter}` : '';
      tepTai.download = `HoSoKhachHang-${tenTep || 'KhachHang'}-${tuNgay}-${denNgay}${hauTo}.xlsx`;
      tepTai.click();
      setTimeout(() => URL.revokeObjectURL(duongDan), 1000);
      return true;
    } catch (loi) {
      showFilterError(loi);
      return false;
    } finally {
      nut.disabled = false;
      nut.innerHTML = nhanCu;
    }
  }

  function moModalTuyChinhXuatExcel() {
    document.getElementById('cdExportOptionsModal')?.remove();
    const danhSachCot = [
      { key: 'date', label: 'Ngày đăng ký', checked: true },
      { key: 'orderCode', label: 'Mã đơn hàng', checked: true },
      { key: 'company', label: 'Tên công ty', checked: true },
      { key: 'mst', label: 'MST', checked: true },
      { key: 'product', label: 'Sản phẩm', checked: true },
      { key: 'customer', label: 'Khách hàng', checked: true },
      { key: 'employee', label: 'Nhân viên', checked: true },
      { key: 'sales', label: 'Doanh số', checked: true },
      { key: 'due', label: 'Thực Thu', checked: true },
      { key: 'paid', label: 'Đã thu', checked: true },
      { key: 'remaining', label: 'Còn nợ', checked: true },
      { key: 'status', label: 'Trạng thái', checked: true }
    ];
    const nhomLoc = [
      { value: 'all', label: 'Tất cả đơn hàng' },
      { value: 'remaining', label: 'Chỉ các đơn còn nợ (Còn nợ > 0)' },
      { value: 'unpaid', label: 'Chỉ các đơn chưa thanh toán hoàn toàn (Đã thu = 0)' },
      { value: 'paid', label: 'Chỉ các đơn đã thanh toán' },
      { value: 'missing_due', label: 'Chỉ các đơn chưa nhập / thiếu Thực Thu' }
    ];

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="cdExportOptionsModal" onclick="if(event.target===this)this.remove()">
        <div class="modal-content" role="dialog" aria-modal="true" style="max-width:640px;width:95vw;">
          <div class="modal-header">
            <h3><i class="fa-solid fa-file-excel"></i> Tùy chỉnh Xuất Excel • ${escapeHtml(state.customerLabel || '')}</h3>
            <button type="button" style="width:34px;height:34px;border-radius:50%;border:1px solid #cbd5e1;background:#f1f5f9;color:#475569;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;" aria-label="Đóng" onclick="document.getElementById('cdExportOptionsModal')?.remove()"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="payment-upload-form" style="display:flex;flex-direction:column;gap:14px;">
            <div class="form-group">
              <label class="form-label" for="cdExportPaymentFilter">1. Nhóm đơn hàng cần xuất</label>
              <select id="cdExportPaymentFilter" class="form-select">
                ${nhomLoc.map(op => `<option value="${op.value}">${op.label}</option>`).join('')}
              </select>
            </div>
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
                <label class="form-label" style="margin:0;">2. Chọn cột dữ liệu muốn xuất</label>
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-secondary" id="cdExportPresetCustomer" style="padding:4px 10px;font-size:12px;">Mẫu gửi khách</button>
                  <button type="button" class="btn btn-secondary" id="cdExportPresetAll" style="padding:4px 10px;font-size:12px;">Chọn tất cả</button>
                </div>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;padding:10px 12px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;">
                ${danhSachCot.map(c => `
                  <label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer;">
                    <input type="checkbox" class="cd-export-col-chk" value="${c.key}" ${c.checked ? 'checked' : ''}>
                    <span>${c.label}</span>
                  </label>
                `).join('')}
              </div>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                <input type="checkbox" id="cdExportIncludeDeductions" checked>
                <span>Kèm sheet Khấu trừ / Phí khác (nếu có)</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;">
                <input type="checkbox" id="cdExportIncludeSummary" checked>
                <span>Kèm sheet Tổng kết đối soát</span>
              </label>
            </div>
            <div id="cdExportErr" style="color:#dc2626;font-size:13px;display:none;"></div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('cdExportOptionsModal')?.remove()">Hủy</button>
            <button type="button" class="btn btn-primary" id="cdExportDownloadBtn"><i class="fa-solid fa-download"></i> Tải file Excel</button>
          </div>
        </div>
      </div>`);

    const modal = document.getElementById('cdExportOptionsModal');
    const colChecks = [...modal.querySelectorAll('.cd-export-col-chk')];
    modal.querySelector('#cdExportPresetCustomer')?.addEventListener('click', () => {
      const anNoiBo = new Set(['customer', 'employee', 'sales']);
      colChecks.forEach(chk => { chk.checked = !anNoiBo.has(chk.value); });
      modal.querySelector('#cdExportPaymentFilter').value = 'remaining';
    });
    modal.querySelector('#cdExportPresetAll')?.addEventListener('click', () => {
      colChecks.forEach(chk => { chk.checked = true; });
    });
    modal.querySelector('#cdExportDownloadBtn')?.addEventListener('click', async e => {
      const errEl = modal.querySelector('#cdExportErr');
      errEl.style.display = 'none';
      const columns = colChecks.filter(chk => chk.checked).map(chk => chk.value);
      if (!columns.length) {
        errEl.textContent = 'Vui lòng chọn ít nhất 1 cột để xuất.';
        errEl.style.display = 'block';
        return;
      }
      const ok = await xuatExcelThangKhachHang({
        currentTarget: e.currentTarget,
        options: {
          paymentFilter: modal.querySelector('#cdExportPaymentFilter').value,
          columns,
          includeDeductions: modal.querySelector('#cdExportIncludeDeductions').checked,
          includeSummary: modal.querySelector('#cdExportIncludeSummary').checked
        }
      });
      if (ok) modal.remove();
    });
  }

  function renderKpis(items) {
    return `<div class="cd-kpis">${items.map(item => `
      <article class="cd-kpi ${item.className || ''}">
        <span class="cd-kpi-label">${escapeHtml(item.label)}</span>
        <strong>${money(item.value)}</strong>
        <small>${escapeHtml(item.note || '')}</small>
      </article>`).join('')}</div>`;
  }

  function formatCompactMoney(value) {
    const num = Number(value || 0);
    if (!Number.isFinite(num) || num === 0) return '0';
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    const fmt = (div, unit) => {
      const v = abs / div;
      const hasDecimal = v < 100 && Math.round(v * 10) % 10 !== 0;
      return `${sign}${v.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: hasDecimal ? 1 : 0 })} ${unit}`;
    };
    if (abs >= 1e9) return fmt(1e9, 'tỷ');
    if (abs >= 1e6) return fmt(1e6, 'tr');
    if (abs >= 1e3) return fmt(1e3, 'k');
    return `${sign}${Math.round(abs).toLocaleString('vi-VN')}`;
  }

  function computeNiceAxis(values) {
    const nums = (values || []).map(v => (Number.isFinite(Number(v)) ? Number(v) : 0));
    const rawMin = Math.min(0, ...nums);
    const rawMax = Math.max(0, ...nums);
    if (rawMin === 0 && rawMax === 0) {
      return { min: 0, max: 1000000, step: 250000, ticks: [0, 250000, 500000, 750000, 1000000] };
    }
    const span = rawMax - rawMin || 1;
    const roughStep = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const norm = roughStep / mag;
    const niceNorm = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    const step = niceNorm * mag;
    const min = rawMin < 0 ? Math.floor(rawMin / step) * step : 0;
    const max = rawMax > 0 ? Math.ceil(rawMax / step) * step : 0;
    const ticks = [];
    const count = Math.min(8, Math.round((max - min) / step));
    for (let i = 0; i <= count; i++) {
      ticks.push(Number((min + i * step).toFixed(6)));
    }
    if (!ticks.includes(0)) ticks.push(0);
    ticks.sort((a, b) => a - b);
    return { min, max, step, ticks };
  }

  function buildMonotoneSmoothPath(points) {
    if (!Array.isArray(points) || !points.length) return '';
    if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    const n = points.length;
    const dx = [];
    const dy = [];
    const slopes = [];
    for (let i = 0; i < n - 1; i++) {
      const dxi = points[i + 1].x - points[i].x || 1;
      const dyi = points[i + 1].y - points[i].y;
      dx.push(dxi);
      dy.push(dyi);
      slopes.push(dyi / dxi);
    }
    const tangents = [slopes[0]];
    for (let i = 1; i < n - 1; i++) {
      if (slopes[i - 1] * slopes[i] <= 0) {
        tangents.push(0);
      } else {
        tangents.push((slopes[i - 1] + slopes[i]) / 2);
      }
    }
    tangents.push(slopes[n - 2]);
    for (let i = 0; i < n - 1; i++) {
      if (Math.abs(slopes[i]) < 1e-9) {
        tangents[i] = 0;
        tangents[i + 1] = 0;
      } else {
        const a = tangents[i] / slopes[i];
        const b = tangents[i + 1] / slopes[i];
        const s = a * a + b * b;
        if (s > 9) {
          const tau = 3 / Math.sqrt(s);
          tangents[i] = tau * a * slopes[i];
          tangents[i + 1] = tau * b * slopes[i];
        }
      }
    }
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < n - 1; i++) {
      const h = dx[i] / 3;
      const cp1x = points[i].x + h;
      const cp1y = points[i].y + tangents[i] * h;
      const cp2x = points[i + 1].x - h;
      const cp2y = points[i + 1].y - tangents[i + 1] * h;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
    }
    return d;
  }

  function normalizedMonthlySeries(months) {
    const map = new Map((Array.isArray(months) ? months : []).map(m => [Number(m?.month), m]));
    return Array.from({ length: 12 }, (_, idx) => {
      const m = map.get(idx + 1) || {};
      return {
        month: idx + 1,
        incurred: Number(m.incurred || 0),
        oldDebt: Number(m.oldDebt || 0),
        receivable: Number(m.receivable || 0),
        paid: Number(m.paid || 0),
        remaining: Number(m.remaining || 0)
      };
    });
  }

  function clearChartHover() {
    const stage = find('.cd-chart-stage');
    if (!stage) return;
    stage.querySelectorAll('.cd-chart-col-bg.is-hovered, .cd-chart-dot.is-hovered, .cd-chart-xlabel.is-hovered').forEach(el => el.classList.remove('is-hovered'));
    const tooltip = stage.querySelector('#cdChartTooltip');
    if (tooltip) tooltip.hidden = true;
  }

  function updateChartHover(index) {
    const stage = find('.cd-chart-stage');
    if (!stage || !Number.isInteger(index) || index < 0 || index > 11) return;
    const series = normalizedMonthlySeries(state.monthly?.months || []);
    const item = series[index];
    if (!item) return;

    stage.querySelectorAll('.cd-chart-col-bg').forEach(el => el.classList.toggle('is-hovered', Number(el.dataset.colIdx) === index));
    stage.querySelectorAll('.cd-chart-dot').forEach(el => el.classList.toggle('is-hovered', Number(el.dataset.dotIdx) === index));
    stage.querySelectorAll('.cd-chart-xlabel').forEach(el => el.classList.toggle('is-hovered', Number(el.dataset.labelIdx) === index));

    const tooltip = stage.querySelector('#cdChartTooltip');
    if (!tooltip) return;
    const rate = item.receivable > 0 ? Math.min(999, Math.round((item.paid / item.receivable) * 100)) : 0;
    const year = state.monthly?.year || state.year || new Date().getFullYear();
    tooltip.innerHTML = `
      <div class="cd-chart-tt-head">
        <strong>Tháng ${String(item.month).padStart(2, '0')} / ${year}</strong>
        ${item.receivable > 0 ? `<span class="cd-chart-tt-rate">Thu ${rate}%</span>` : ''}
      </div>
      <div class="cd-chart-tt-rows">
        <div><span><i style="background:#6366f1"></i>Phải thu</span><strong>${money(item.receivable)}</strong></div>
        <div><span><i style="background:#10b981"></i>Đã thanh toán</span><strong class="is-paid">${money(item.paid)}</strong></div>
        <div><span><i style="background:#f59e0b"></i>Còn lại</span><strong class="${item.remaining > 0 ? 'is-rem' : 'is-paid'}">${money(item.remaining)}</strong></div>
      </div>
      ${item.paid > 0 ? '<div class="cd-chart-tt-hint"><i class="fa-regular fa-hand-pointer"></i> Bấm để xem chi tiết thanh toán</div>' : ''}`;

    const pct = ((64 + ((960 - 64 - 24) / 12) * (index + 0.5)) / 960) * 100;
    tooltip.classList.remove('align-left', 'align-right');
    if (index <= 1) {
      tooltip.classList.add('align-left');
      tooltip.style.left = `${Math.max(2, pct - 1)}%`;
      tooltip.style.right = 'auto';
    } else if (index >= 10) {
      tooltip.classList.add('align-right');
      tooltip.style.left = 'auto';
      tooltip.style.right = `${Math.max(2, 100 - pct - 1)}%`;
    } else {
      tooltip.style.left = `${pct}%`;
      tooltip.style.right = 'auto';
    }
    tooltip.hidden = false;
  }

  function renderMonthlyChart(months) {
    const series = normalizedMonthlySeries(months);
    const mode = state.chartMode === 'area' ? 'area' : 'combo';
    const chartWidth = 960;
    const chartHeight = 290;
    const left = 64;
    const right = 24;
    const top = 28;
    const bottom = 36;
    const plotWidth = chartWidth - left - right;
    const plotHeight = chartHeight - top - bottom;
    const groupWidth = plotWidth / 12;

    const allValues = series.flatMap(m => [m.receivable, m.paid, m.remaining]);
    const axis = computeNiceAxis(allValues);
    const range = axis.max - axis.min || 1;
    const yOf = val => top + ((axis.max - val) / range) * plotHeight;
    const zeroY = yOf(0);
    const xOf = index => left + groupWidth * index + groupWidth / 2;

    const totals = state.monthly?.totals || {};
    const tongPhaiThu = Number(totals.receivable ?? series.reduce((s, m) => s + m.incurred, 0)) || 0;
    const tongDaThu = Number(totals.paid ?? series.reduce((s, m) => s + m.paid, 0)) || 0;
    const collectionRate = tongPhaiThu > 0 ? Math.min(999, Math.round((tongDaThu / tongPhaiThu) * 100)) : null;
    const peakMonth = series.reduce((best, cur) => (cur.remaining > best.remaining ? cur : best), series[0]);

    const currentDate = new Date();
    const highlightMonth = Number(state.monthly?.year || state.year) === currentDate.getFullYear()
      ? currentDate.getMonth() + 1
      : 0;

    const gridHtml = axis.ticks.map(tick => {
      const y = yOf(tick);
      const isZero = Math.abs(tick) < 1e-6;
      return `
        <line x1="${left}" x2="${chartWidth - right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" class="${isZero ? 'cd-chart-axis' : 'cd-chart-grid'}"/>
        <text x="${left - 10}" y="${(y + 3.5).toFixed(1)}" text-anchor="end" class="cd-chart-ylabel">${escapeHtml(formatCompactMoney(tick))}</text>`;
    }).join('');

    const colBandsHtml = series.map((m, index) => {
      const x = left + groupWidth * index;
      return `<rect x="${(x + 3).toFixed(1)}" y="${top - 8}" width="${(groupWidth - 6).toFixed(1)}" height="${(plotHeight + 12).toFixed(1)}" rx="8" class="cd-chart-col-bg" data-col-idx="${index}"/>`;
    }).join('');

    const xLabelsHtml = series.map((m, index) => {
      const cx = xOf(index);
      const isCurrent = m.month === highlightMonth;
      return `<text x="${cx.toFixed(1)}" y="${chartHeight - 10}" text-anchor="middle" class="cd-chart-xlabel${isCurrent ? ' is-current' : ''}" data-label-idx="${index}">T${m.month}</text>`;
    }).join('');

    const hitTargetsHtml = series.map((m, index) => {
      const x = left + groupWidth * index;
      const aria = `Tháng ${String(m.month).padStart(2, '0')}: Phải thu ${money(m.receivable)}, Đã thu ${money(m.paid)}, Còn lại ${money(m.remaining)}`;
      return `<rect x="${x.toFixed(1)}" y="${top - 8}" width="${groupWidth.toFixed(1)}" height="${(plotHeight + bottom).toFixed(1)}" class="cd-chart-hit" data-month-idx="${index}" data-month-num="${m.month}" tabindex="0" role="button" aria-label="${escapeHtml(aria)}"/>`;
    }).join('');

    const buildAreaPath = pts => {
      const line = buildMonotoneSmoothPath(pts);
      if (!line) return '';
      const last = pts[pts.length - 1];
      const first = pts[0];
      return `${line} L ${last.x.toFixed(1)} ${zeroY.toFixed(1)} L ${first.x.toFixed(1)} ${zeroY.toFixed(1)} Z`;
    };

    const recPts = series.map((m, i) => ({ x: xOf(i), y: yOf(m.receivable), val: m.receivable, idx: i }));
    const paidPts = series.map((m, i) => ({ x: xOf(i), y: yOf(m.paid), val: m.paid, idx: i }));
    const remPts = series.map((m, i) => ({ x: xOf(i), y: yOf(m.remaining), val: m.remaining, idx: i }));

    let seriesHtml = '';
    if (mode === 'combo') {
      const barWidth = Math.min(16, Math.max(10, groupWidth * 0.23));
      const gap = 4;
      const barsHtml = series.map((m, index) => {
        const cx = xOf(index);
        const barSpecs = [
          { val: m.receivable, x: cx - barWidth - gap / 2, fill: 'url(#cdGradReceivable)' },
          { val: m.paid, x: cx + gap / 2, fill: 'url(#cdGradPaid)' }
        ];
        return barSpecs.map(b => {
          const valY = yOf(b.val);
          const y = b.val >= 0 ? valY : zeroY;
          const h = Math.max(b.val === 0 ? 1.5 : 3, Math.abs(zeroY - valY));
          return `<rect x="${b.x.toFixed(1)}" y="${y.toFixed(1)}" width="${barWidth.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${b.fill}" class="cd-chart-bar"/>`;
        }).join('');
      }).join('');

      const remArea = buildAreaPath(remPts);
      const remLine = buildMonotoneSmoothPath(remPts);
      const remDotsAndLabels = remPts.map((pt, index) => {
        const label = pt.val !== 0 ? formatCompactMoney(pt.val) : '';
        const labelY = pt.val >= 0 ? Math.max(top - 6, pt.y - 10) : Math.min(chartHeight - bottom + 14, pt.y + 16);
        return `
          <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.5" fill="#f59e0b" class="cd-chart-dot" data-dot-idx="${index}"/>
          ${label ? `<text x="${pt.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" class="cd-chart-val-label">${escapeHtml(label)}</text>` : ''}`;
      }).join('');

      seriesHtml = `
        ${barsHtml}
        <path d="${remArea}" fill="url(#cdGradRemainingArea)" class="cd-chart-area"/>
        <path d="${remLine}" fill="none" stroke="#f59e0b" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" filter="url(#cdLineGlow)" class="cd-chart-line"/>
        ${remDotsAndLabels}`;
    } else {
      const layers = [
        { pts: recPts, area: 'url(#cdGradReceivableArea)', stroke: '#6366f1', dash: 'stroke-dasharray="5 4"', width: 2.2, r: 3.5 },
        { pts: paidPts, area: 'url(#cdGradPaidArea)', stroke: '#10b981', dash: '', width: 2.6, r: 4 },
        { pts: remPts, area: 'url(#cdGradRemainingArea)', stroke: '#f59e0b', dash: '', width: 3, r: 4.5 }
      ];
      seriesHtml = layers.map(layer => {
        const areaPath = buildAreaPath(layer.pts);
        const linePath = buildMonotoneSmoothPath(layer.pts);
        const dots = layer.pts.map((pt, index) => `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="${layer.r}" fill="${layer.stroke}" class="cd-chart-dot" data-dot-idx="${index}"/>`).join('');
        return `
          <path d="${areaPath}" fill="${layer.area}" class="cd-chart-area"/>
          <path d="${linePath}" fill="none" stroke="${layer.stroke}" stroke-width="${layer.width}" ${layer.dash} stroke-linecap="round" stroke-linejoin="round" class="cd-chart-line"/>
          ${dots}`;
      }).join('');
    }

    const insightHtml = [
      collectionRate !== null ? `<span class="cd-chart-insight is-rate"><i class="fa-solid fa-circle-check"></i> Tỷ lệ thu năm: <strong>${collectionRate}%</strong></span>` : '',
      peakMonth && peakMonth.remaining > 0 ? `<span class="cd-chart-insight is-peak"><i class="fa-solid fa-arrow-trend-up"></i> Dư nợ cao nhất T${peakMonth.month}: <strong>${escapeHtml(formatCompactMoney(peakMonth.remaining))}</strong></span>` : ''
    ].filter(Boolean).join('');

    return `<section class="cd-card cd-chart-card">
      <div class="cd-section-heading">
        <div>
          <h3>Diễn biến công nợ</h3>
          <p>Phải thu, đã thu và số dư chuyển tháng</p>
          ${insightHtml ? `<div class="cd-chart-insights">${insightHtml}</div>` : ''}
        </div>
        <div class="cd-chart-header-right">
          <div class="cd-chart-switcher" role="group" aria-label="Kiểu hiển thị biểu đồ">
            <button type="button" class="cd-chart-mode-btn ${mode === 'combo' ? 'is-active' : ''}" data-chart-mode="combo"><i class="fa-solid fa-chart-column"></i> Cột &amp; Đường</button>
            <button type="button" class="cd-chart-mode-btn ${mode === 'area' ? 'is-active' : ''}" data-chart-mode="area"><i class="fa-solid fa-chart-area"></i> Xu hướng</button>
          </div>
          <div class="cd-legend">
            <span><i class="legend-total"></i>Phải thu</span>
            <span><i class="legend-paid"></i>Đã thanh toán</span>
            <span><i class="legend-left"></i>Còn lại</span>
          </div>
        </div>
      </div>
      <div class="cd-chart-stage">
        <div class="cd-chart-wrap">
          <svg viewBox="0 0 ${chartWidth} ${chartHeight}" role="img" aria-label="Biểu đồ diễn biến công nợ theo tháng">
            <defs>
              <linearGradient id="cdGradReceivable" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#6366f1"/>
                <stop offset="100%" stop-color="#818cf8" stop-opacity="0.72"/>
              </linearGradient>
              <linearGradient id="cdGradPaid" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#10b981"/>
                <stop offset="100%" stop-color="#059669" stop-opacity="0.82"/>
              </linearGradient>
              <linearGradient id="cdGradRemainingArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#f59e0b" stop-opacity="0.24"/>
                <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.01"/>
              </linearGradient>
              <linearGradient id="cdGradPaidArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#10b981" stop-opacity="0.22"/>
                <stop offset="100%" stop-color="#10b981" stop-opacity="0.01"/>
              </linearGradient>
              <linearGradient id="cdGradReceivableArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#6366f1" stop-opacity="0.16"/>
                <stop offset="100%" stop-color="#6366f1" stop-opacity="0.01"/>
              </linearGradient>
              <filter id="cdLineGlow" x="-10%" y="-20%" width="120%" height="140%">
                <feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-color="#f59e0b" flood-opacity="0.32"/>
              </filter>
            </defs>
            ${gridHtml}
            ${colBandsHtml}
            ${seriesHtml}
            ${xLabelsHtml}
            ${hitTargetsHtml}
          </svg>
        </div>
        <div class="cd-chart-tooltip" id="cdChartTooltip" hidden></div>
      </div>
    </section>`;
  }

  function renderMonthlyTable(monthly, employee = false) {
    const label = employee ? 'Nợ phát sinh NV' : 'Nợ phát sinh';
    const months = monthly.months || [];
    const totals = monthly.totals || {};
    const collapsed = state.collapsedTables.monthly === true;
    return `<section class="cd-card cd-monthly-card">
      <div class="cd-section-heading"><div><h3>Chi tiết công nợ theo tháng</h3><p>Năm ${monthly.year} · Nợ cũ được chuyển từ số dư tháng trước${monthly.openingResetByYear ? ` · <strong style="color:#0f766e;">Đã khóa sổ năm ${monthly.openingResetByYear}, công nợ đầu năm chuyển về 0 đ</strong>` : ''}</p></div>${renderTableToggle('monthly', collapsed)}</div>
      <div id="cd-monthly-table-content" data-table-content="monthly" ${collapsed ? 'hidden' : ''}><div class="cd-table-scroll"><table class="cd-table">
        <thead><tr><th>Tháng</th><th>${label}</th><th>Nợ cũ</th><th>Tổng phải ${employee ? 'đóng' : 'thu'}</th><th>Đã thanh toán</th>${!employee ? '<th>Khấu trừ</th><th>Trả HH / Hoàn tiền</th>' : ''}<th>Còn lại</th></tr></thead>
        <tbody>${months.map(row => `<tr>
          <td class="cd-month">Tháng ${String(row.month).padStart(2, '0')}</td>
          <td>${money(row.incurred)}</td><td>${money(row.oldDebt)}</td><td>${money(row.receivable)}</td>
          <td class="cd-positive">${row.paid > 0
            ? `<button type="button" class="cd-link-button cd-payment-detail-button" data-payment-detail="${row.month}" aria-label="Xem chi tiết đã thanh toán tháng ${String(row.month).padStart(2, '0')}">${money(row.paid)}</button>`
            : money(row.paid)}</td>${!employee ? `<td>${money(row.deduction || 0)}</td><td>${money(row.refund || 0)}</td>` : ''}<td class="${row.remaining > 0 ? 'cd-warning' : 'cd-positive'}">${money(row.remaining)}</td>
        </tr>`).join('')}
        <tr class="cd-total-row"><th>TỔNG NĂM</th><th>${money(totals.incurred)}</th><th>—</th><th>${money(totals.receivable)}</th><th class="cd-positive">${totals.paid > 0
          ? `<button type="button" class="cd-link-button cd-payment-detail-button" data-payment-detail="all" aria-label="Xem chi tiết đã thanh toán cả năm">${money(totals.paid)}</button>`
          : money(totals.paid)}</th>${!employee ? `<th>${money(totals.deduction || 0)}</th><th>${money(totals.refund || 0)}</th>` : ''}<th class="${totals.remaining > 0 ? 'cd-warning' : 'cd-positive'}">${money(totals.remaining)}</th></tr></tbody>
      </table></div></div>
    </section>`;
  }

  async function moChiTietThanhToanThang(thang, trang = 1) {
    state.chiTietThanhToanThang = String(thang);
    state.chiTietThanhToanTrang = trang;
    const maYeuCau = ++state.chiTietThanhToanYeuCau;
    const drawer = find('#cdDrawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    drawer.innerHTML = '<div class="cd-drawer-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải chi tiết thanh toán...</div>';
    try {
      const filters = selectedFilters();
      const data = await request('khach-hang/monthly-payments', {
        employeeId: filters.employeeId,
        customerId: filters.customerId,
        year: filters.year,
        month: state.chiTietThanhToanThang,
        page: state.chiTietThanhToanTrang,
        limit: 50
      });
      if (maYeuCau !== state.chiTietThanhToanYeuCau) return;
      hienThiChiTietThanhToanThang(data);
    } catch (error) {
      if (maYeuCau !== state.chiTietThanhToanYeuCau) return;
      drawer.innerHTML = `<div class="cd-drawer-head"><button type="button" data-close-drawer aria-label="Đóng">&times;</button></div><div class="cd-error">${escapeHtml(error.message)}</div>`;
    }
  }

  function hienThiChiTietThanhToanThang(data) {
    const drawer = find('#cdDrawer');
    const tieuDeThang = data.month === 'all' ? 'cả năm' : `tháng ${String(data.month).padStart(2, '0')}`;
    drawer.innerHTML = `
      <header class="cd-drawer-head cd-payment-detail-head">
        <div class="cd-drawer-title"><span class="cd-drawer-eyebrow"><i class="fa-solid fa-money-bill-wave"></i> CHI TIẾT THANH TOÁN</span><h3>${tieuDeThang} / ${data.year}</h3><p class="cd-payment-customer">Khách hàng: ${escapeHtml(state.customerLabel || 'Tất cả khách hàng')}</p></div>
        <div class="cd-drawer-head-actions"><button type="button" class="cd-back-button" data-close-drawer><i class="fa-solid fa-xmark"></i><span>Đóng</span></button></div>
      </header>
      <section class="cd-drawer-section">
        <div class="cd-drawer-section-heading"><div><h4>Tổng đã thanh toán: ${money(data.totalPaid)}</h4><p>Mỗi dòng là số đã thanh toán hiện được ghi nhận trên đơn; hệ thống chưa lưu riêng đầy đủ từng lần trả góp.</p></div><span class="cd-section-count">${Number(data.total || 0).toLocaleString('vi-VN')} đơn</span></div>
        <div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Ngày thanh toán</th><th>Kỳ thanh toán</th><th>Mã đơn</th><th>Khách hàng</th><th>Tên công ty</th><th>MST</th><th>Nhân viên</th><th>Đã thanh toán</th></tr></thead>
          <tbody>${data.items.length ? data.items.map(item => `<tr><td>${escapeHtml(item.date ? new Date(item.date).toLocaleDateString('vi-VN') : '—')}</td><td>${escapeHtml(item.period || '—')}</td><td>${escapeHtml(item.orderCode || '—')}</td><td>${escapeHtml(item.customer || '—')}</td><td>${escapeHtml(item.company || '—')}</td><td>${escapeHtml(item.mst || '—')}</td><td>${escapeHtml(item.employee || '—')}</td><td class="cd-positive">${money(item.amount)}</td></tr>`).join('') : '<tr><td colspan="8" class="cd-empty">Không có khoản thanh toán trong khoảng thời gian này.</td></tr>'}</tbody>
        </table></div>
        ${renderPager(data.page, data.totalPages, data.total, 'cd-monthly-payment-page', 'đơn thanh toán')}
      </section>`;
  }

  function renderTableToggle(tableId, collapsed) {
    return `<button type="button" class="cd-table-toggle" data-table-toggle="${tableId}" aria-controls="cd-${tableId}-table-content" aria-expanded="${!collapsed}">
      <i class="fa-solid ${collapsed ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i> ${collapsed ? 'Hiện bảng' : 'Ẩn bảng'}
    </button>`;
  }

  function updateTableToggle(button, collapsed) {
    button.setAttribute('aria-expanded', String(!collapsed));
    button.innerHTML = `<i class="fa-solid ${collapsed ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i> ${collapsed ? 'Hiện bảng' : 'Ẩn bảng'}`;
  }

  function statusBadge(item) {
    const sales = Number(item?.sales) || 0;
    const debt = Number(item?.debt ?? item?.customerPrice) || 0;
    const paid = Number(item?.paid) || 0;
    const deduction = Number(item?.deduction) || 0;
    const remaining = Number(item?.remaining) || 0;
    if (debt <= 0 && paid <= 0 && sales <= 0) return '<span class="cd-status is-neutral">Không phát sinh</span>';
    if (debt <= 0 && paid <= 0 && sales > 0) return '<span class="cd-status is-missing">Chưa nhập Thực Thu</span>';
    if (debt <= 0 && paid > 0) return '<span class="cd-status is-warn">Thiếu Thực Thu</span>';
    if (debt > 0 && remaining <= 0) return '<span class="cd-status is-paid">Đã thanh toán</span>';
    if (debt > 0 && (paid > 0 || deduction > 0) && remaining > 0) return '<span class="cd-status is-partial">Thanh toán 1 phần</span>';
    return '<span class="cd-status is-unpaid">Chưa thanh toán</span>';
  }

  function renderCustomerReport() {
    const summary = state.summary;
    const monthly = state.monthly;
    const notice = find('#cdNotice');
    notice.hidden = !monthly.missingPaymentDateCount;
    notice.textContent = monthly.missingPaymentDateCount
      ? `${monthly.missingPaymentDateCount} đơn có tiền đã thu nhưng thiếu ngày thanh toán; hệ thống tạm ghi nhận theo ngày đăng ký đơn. Báo cáo tháng chỉ phản ánh chính xác khi có lịch sử thu tiền theo từng lần. `
      : 'Dữ liệu thanh toán khách hàng hiện lưu tổng đã thu và một ngày thanh toán trên đơn; báo cáo tháng không thể tách các lần trả góp đã ghi đè. ';
    notice.textContent += 'Chưa có trường hạn thanh toán nên không thể xác định trạng thái quá hạn.';
    notice.hidden = false;
    const filterDates = `${escapeHtml(find('#cdFromDate').value)} — ${escapeHtml(find('#cdToDate').value)}`;
    const customersCollapsed = state.collapsedTables.customers === true;
    find('#cdReport').innerHTML = `
      <div class="cd-period"><span><i class="fa-regular fa-calendar"></i> ${filterDates}</span><span>${summary.orderCount || 0} đơn hàng</span></div>
      ${renderKpis([
        { label: 'Doanh số khách hàng', value: summary.sales, note: 'Theo ngày đăng ký đơn', className: 'cd-kpi-sales' },
        { label: 'Công nợ khách hàng', value: summary.debt, note: 'Theo GIÁ THỰC THU KHÁCH HÀNG', className: 'cd-kpi-debt' },
        { label: 'Đã thanh toán', value: summary.paid, note: 'Tổng KH Thanh Toán trên đơn', className: 'cd-kpi-paid' },
        { label: 'Còn phải thu', value: summary.remaining, note: (summary.deduction > 0 || summary.refund > 0) ? `Khấu trừ ${money(summary.deduction || 0)} · Trả HH/Hoàn tiền ${money(summary.refund || 0)}` : (summary.remaining > 0 ? 'Đang còn công nợ' : (summary.remaining < 0 ? 'Khách thanh toán dư' : 'Đã thanh toán hết')), className: summary.remaining > 0 ? 'cd-kpi-open' : 'cd-kpi-clear' }
      ])}
      ${renderMonthlyChart(monthly.months || [])}
      ${renderMonthlyTable(monthly)}
      <section class="cd-card cd-customers-card">
        <div class="cd-section-heading"><div><h3>Khách hàng theo công nợ</h3><p>Chọn một khách hàng để xem hồ sơ và từng đơn hàng</p></div>
          <div class="cd-section-actions"><label class="cd-sort">Sắp xếp<select id="cdCustomerSort"><option value="remaining" ${state.sort === 'remaining' ? 'selected' : ''}>Còn nợ cao nhất</option><option value="debt" ${state.sort === 'debt' ? 'selected' : ''}>Công nợ cao nhất</option><option value="sales" ${state.sort === 'sales' ? 'selected' : ''}>Doanh số cao nhất</option><option value="paid" ${state.sort === 'paid' ? 'selected' : ''}>Đã thu cao nhất</option><option value="name" ${state.sort === 'name' ? 'selected' : ''}>Tên khách hàng</option></select></label>${renderTableToggle('customers', customersCollapsed)}</div>
        </div>
        <div id="cd-customers-table-content" data-table-content="customers" ${customersCollapsed ? 'hidden' : ''}><div class="cd-table-scroll"><table class="cd-table">
          <thead><tr><th>Khách hàng</th><th>Nhân viên phụ trách</th><th>Số đơn</th><th>Doanh số</th><th>Công nợ</th><th>Đã thu</th><th>Khấu trừ</th><th>Trả HH / Hoàn tiền</th><th>Còn nợ</th><th>Trạng thái</th></tr></thead>
          <tbody>${summary.customers?.length ? summary.customers.map(customer => `<tr class="cd-customer-row" data-customer="${escapeHtml(customer.name)}">
            <td><button type="button" class="cd-link-button" data-customer-detail="${escapeHtml(customer.name)}">${escapeHtml(customer.name || 'Khách lẻ')}</button></td>
            <td>${escapeHtml(customer.employee || '—')}</td><td>${customer.orderCount || 0}</td>
            <td>${money(customer.sales)}</td><td>${money(customer.debt)}</td><td class="cd-positive">${money(customer.paid)}</td>
            <td>${money(customer.deduction || 0)}</td>
            <td>${money(customer.refund || 0)}</td>
            <td class="${customer.remaining > 0 ? 'cd-warning' : 'cd-positive'}">${money(customer.remaining)}</td><td>${statusBadge(customer)}</td>
          </tr>`).join('') : '<tr><td colspan="10" class="cd-empty">Không có dữ liệu phù hợp với bộ lọc.</td></tr>'}</tbody>
        </table></div>
        ${renderPager(summary.page, summary.totalPages, summary.totalCustomers, 'cd-customer-page')}</div>
      </section>`;
  }

  function renderPager(page, totalPages, total, action, noun = 'khách hàng') {
    if (totalPages <= 1) return `<div class="cd-pager-note">${Number(total || 0).toLocaleString('vi-VN')} ${noun}</div>`;
    return `<div class="cd-pager"><span>${Number(total || 0).toLocaleString('vi-VN')} ${noun} · Trang ${page}/${totalPages}</span>
      <div><button type="button" data-page-action="${action}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Trước</button>
      <button type="button" data-page-action="${action}" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Tiếp</button></div></div>`;
  }

  async function openCustomerDetail(customerName) {
    state.chiTietThanhToanYeuCau += 1;
    state.customerLabel = customerName;
    const drawer = find('#cdDrawer');
    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    drawer.innerHTML = '<div class="cd-drawer-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải hồ sơ khách hàng...</div>';
    try {
      const filters = selectedFilters();
      const data = await request('khach-hang/detail', { ...filters, customerId: customerName, page: state.detailPage, limit: 50 });
      renderCustomerDetail(data);
    } catch (error) {
      drawer.innerHTML = `<div class="cd-drawer-head"><button type="button" data-close-drawer aria-label="Đóng">&times;</button></div><div class="cd-error">${escapeHtml(error.message)}</div>`;
    }
  }

  function layNamDonHang(rawDate) {
    const str = String(rawDate || '').trim();
    const iso = /^(\d{4})-\d{1,2}-\d{1,2}/.exec(str);
    if (iso) return Number(iso[1]);
    const vn = /^\d{1,2}\/\d{1,2}\/(\d{4})/.exec(str);
    if (vn) return Number(vn[1]);
    const parsed = Date.parse(str);
    return Number.isNaN(parsed) ? 0 : new Date(parsed).getUTCFullYear();
  }

  function renderCustomerDetail(data) {
    const drawer = find('#cdDrawer');
    const item = data.summary;
    const lockedYears = new Set((data.danhSachKhoaSo || []).map(k => Number(k.nam)));
    state.detailYear = Number(data.year) || new Date().getFullYear();
    state.detailKhoaSo = data.khoaSo || null;
    state.detailLockedYears = [...lockedYears];
    state.detailDeductions = Array.isArray(data.deductions) ? data.deductions : [];
    state.detailEmployeeName = String(data.customer?.employee || '');
    state.detailRemaining = Number(item?.remaining) || 0;
    const coTheSuaDonHang = order => state.coQuyenSuaTaiChinh && !lockedYears.has(layNamDonHang(order.date)) && (!state.employeeSelfName || order.employee === state.employeeSelfName);
    const paymentHistory = data.orders.flatMap(order => (order.paymentHistory || []).map(payment => ({ ...payment, orderCode: order.orderCode })));
    state.detailPaymentHistory = paymentHistory;
    const nutKhoaSo = state.isAdmin
      ? `<button class="cd-report-button" type="button" data-open-lock-book style="${state.detailKhoaSo ? 'background:linear-gradient(135deg,#ef4444,#dc2626);box-shadow:0 2px 8px rgba(220,38,38,.35);' : 'background:linear-gradient(135deg,#f59e0b,#d97706);box-shadow:0 2px 8px rgba(217,119,6,.35);'}"><i class="fa-solid fa-${state.detailKhoaSo ? 'lock' : 'lock-open'}"></i><span>${state.detailKhoaSo ? `Đã khóa sổ ${state.detailYear}` : `Khóa sổ ${state.detailYear}`}</span></button>`
      : (state.detailKhoaSo ? `<span class="cd-status is-warn"><i class="fa-solid fa-lock" style="margin-right:4px;"></i>Đã khóa sổ ${state.detailYear}</span>` : '');
    const bannerKhoaSo = state.detailKhoaSo
      ? `<div class="cd-notice" style="margin:0;">
          <i class="fa-solid fa-lock"></i> <strong>Đã khóa sổ năm ${state.detailKhoaSo.nam}</strong> bởi <strong>${escapeHtml(state.detailKhoaSo.nguoiKhoa || 'Admin')}</strong>
          (${state.detailKhoaSo.ngayKhoa ? new Date(state.detailKhoaSo.ngayKhoa).toLocaleDateString('vi-VN') : '—'})
          · Số dư chốt năm: <strong>${money(state.detailKhoaSo.soDuChotNam)}</strong>
          ${state.detailKhoaSo.chuyenNoNamSauBang0 ? ` · <strong>Công nợ chuyển sang năm ${state.detailKhoaSo.nam + 1}: 0 đ</strong>` : ''}
          ${state.detailKhoaSo.ghiChu ? ` · Ghi chú: ${escapeHtml(state.detailKhoaSo.ghiChu)}` : ''}
        </div>`
      : '';
    drawer.innerHTML = `
      <header class="cd-drawer-head">
        <div class="cd-drawer-back-group"><button type="button" class="cd-back-button" data-close-drawer><i class="fa-solid fa-arrow-left"></i><span>Quay lại</span></button><span class="cd-drawer-assignee"><i class="fa-solid fa-user-tie"></i><span><small>PHỤ TRÁCH</small><strong>${escapeHtml(data.customer.employee || 'Chưa có')}</strong></span></span></div>
        <div class="cd-drawer-title"><span class="cd-drawer-eyebrow"><i class="fa-regular fa-id-card"></i> HỒ SƠ KHÁCH HÀNG</span><h3>${escapeHtml(data.customer.name)}</h3></div>
        <div class="cd-drawer-head-actions">
          ${state.coQuyenGuiUnc && !state.detailKhoaSo ? `<button class="cd-report-button" type="button" data-open-batch-unc data-customer-name="${escapeHtml(data.customer.name)}" data-employee-name="${escapeHtml(data.customer.employee || '')}"><i class="fa-solid fa-layer-group"></i><span>Up UNC gộp</span></button>
          <button class="cd-report-button" type="button" data-open-deduction data-customer-name="${escapeHtml(data.customer.name)}" data-employee-name="${escapeHtml(data.customer.employee || '')}"><i class="fa-solid fa-tags"></i><span>+ Khấu trừ / Phí khác</span></button>
          <button class="cd-report-button cd-refund-button" type="button" data-open-refund data-customer-name="${escapeHtml(data.customer.name)}" data-employee-name="${escapeHtml(data.customer.employee || '')}"><i class="fa-solid fa-hand-holding-dollar"></i><span>+ Trả HH / Hoàn tiền</span></button>` : ''}
          ${nutKhoaSo}
          <button class="cd-report-button" type="button" data-open-payment-history><i class="fa-solid fa-clock-rotate-left"></i><span>Lịch sử (${paymentHistory.length})</span></button>
          <button class="cd-report-button cd-export-button" type="button" data-export-customer><i class="fa-solid fa-file-excel"></i><span>Xuất Excel</span></button>
        </div>
      </header>
      ${bannerKhoaSo}
      <section class="cd-drawer-kpis" aria-label="Tổng quan công nợ">
        <div><small>Tổng số đơn</small><strong>${item.orderCount || 0}</strong><span>Đơn hàng</span></div>
        <div><small>Doanh số</small><strong>${money(item.sales)}</strong><span>Giá trị đơn hàng</span></div>
        <div><small>Công nợ</small><strong>${money(item.debt)}</strong><span>Thực thu khách hàng</span></div>
        <div><small>Đã thanh toán</small><strong>${money(item.paid)}</strong><span>Khách đã thanh toán</span></div>
        <div><small>Khấu trừ / Phí khác</small><strong>${money(item.deduction || 0)}</strong><span>Khoản đã duyệt</span></div>
        <div><small>Đã chi trả HH / Hoàn tiền</small><strong>${money(item.refund || 0)}</strong><span>Công ty đã chi trả</span></div>
        <div><small>Còn nợ</small><strong>${money(item.remaining)}</strong><span>${item.remaining > 0 ? 'Cần tiếp tục thanh toán' : (item.remaining < 0 ? 'Khách thanh toán dư' : 'Đã thanh toán đủ')}</span></div>
      </section>
      <div id="cdDrawerSaveStatus" class="cd-save-status" role="status" aria-live="polite"></div>
      <section class="cd-drawer-section cd-orders-section">
        <div class="cd-drawer-section-heading"><div><span class="cd-section-eyebrow">CHI TIẾT</span><h4>Đơn hàng của khách</h4><p>Thực Thu và số đã thu có thể chỉnh sửa trực tiếp tại bảng; đơn nhiều sản phẩm bấm vào ô Thực Thu, Đã thu hoặc nút "Nhập TT / Đã thu" để nhập theo từng sản phẩm.</p></div><span class="cd-section-count">${Number(data.total || 0).toLocaleString('vi-VN')} đơn</span></div>
        <div class="cd-drawer-table-wrap"><table class="cd-table cd-order-table"><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Tên công ty / MST</th><th>Sản phẩm</th><th>Doanh số</th><th>Thực Thu</th><th>Đã thu</th><th>Còn nợ</th><th>Trạng thái</th>${state.coQuyenSuaTaiChinh ? '<th>Cập nhật</th>' : ''}</tr></thead>
      <tbody>${data.orders.length ? data.orders.map(order => {
        const laNhieuSanPham = order.laDonNhieuSanPham === true;
        const coQuyenSua = coTheSuaDonHang(order);
        const oThucThu = !coQuyenSua
          ? money(order.customerPrice)
          : laNhieuSanPham
            ? `<input class="cd-money-input is-readonly is-clickable" type="text" value="${escapeHtml(Number(order.customerPrice || 0).toLocaleString('vi-VN'))}" readonly data-detail-actual-trigger="${escapeHtml(order.id)}" title="Đơn nhiều sản phẩm: bấm để nhập Thực Thu / Đã Thu theo từng sản phẩm" aria-label="Thực Thu đơn ${escapeHtml(order.orderCode)}">`
            : `<input class="cd-money-input" type="text" inputmode="numeric" value="${escapeHtml(formatMoneyInput(order.customerPrice ?? 0))}" data-order-field="Thực Thu" aria-label="Thực Thu đơn ${escapeHtml(order.orderCode)}">`;
        const oDaThu = !coQuyenSua
          ? money(order.paid)
          : laNhieuSanPham
            ? `<input class="cd-money-input is-readonly is-clickable" type="text" value="${escapeHtml(Number(order.paid || 0).toLocaleString('vi-VN'))}" readonly data-detail-actual-trigger="${escapeHtml(order.id)}" title="Đơn nhiều sản phẩm: bấm để nhập Thực Thu / Đã Thu theo từng sản phẩm" aria-label="Đã thu đơn ${escapeHtml(order.orderCode)}">`
            : `<input class="cd-money-input" type="text" inputmode="numeric" value="${escapeHtml(formatMoneyInput(order.paid ?? 0))}" data-order-field="KH Thanh Toán" aria-label="Đã thu đơn ${escapeHtml(order.orderCode)}">`;
        const donBiKhoa = lockedYears.has(layNamDonHang(order.date));
        const oCapNhat = state.coQuyenSuaTaiChinh
          ? `<td>${donBiKhoa
            ? '<span class="cd-muted-note">Đã khóa sổ</span>'
            : !coQuyenSua
              ? '<span class="cd-muted-note">Chỉ sửa đơn của bạn</span>'
              : laNhieuSanPham
                ? `<button type="button" class="cd-save-payment cd-detail-actual-btn" data-detail-actual="${escapeHtml(order.id)}" aria-expanded="false">Nhập TT / Đã thu</button>`
                : `<button type="button" class="cd-save-payment" data-save-order="${escapeHtml(order.id)}">Lưu</button><span class="cd-save-feedback" aria-live="polite"></span>`}</td>`
          : '';
        return `<tr data-order-detail="${escapeHtml(order.id)}" data-multi-product="${laNhieuSanPham ? '1' : '0'}" data-company="${escapeHtml(order.company || data.customer.company)}" data-mst="${escapeHtml(order.mst || data.customer.mst)}" data-customer-name="${escapeHtml(data.customer.name)}">
        <td><button type="button" class="cd-link-button" data-order="${escapeHtml(order.id)}">${escapeHtml(order.orderCode || '—')}</button></td>
        <td>${escapeHtml(order.date || '—')}</td><td class="cd-company-cell"><strong>${escapeHtml(order.company || data.customer.company || '—')}</strong><small>${escapeHtml(order.mst || data.customer.mst || 'Chưa có MST')}</small></td>
        <td>${escapeHtml(order.product || '—')}</td><td>${money(order.sales)}</td>
        <td>${oThucThu}</td>
        <td class="cd-positive">${oDaThu}</td>
        <td class="${order.remaining > 0 ? 'cd-warning' : 'cd-positive'}">${money(order.remaining)}</td><td>${statusBadge(order)}</td>
        ${oCapNhat}
      </tr>`;
      }).join('') : `<tr><td colspan="${state.coQuyenSuaTaiChinh ? 10 : 9}" class="cd-empty">Không có đơn hàng trong khoảng thời gian này.</td></tr>`}</tbody></table></div>
        <div class="cd-pager"><span>${Number(data.total || 0).toLocaleString('vi-VN')} đơn hàng · Trang ${data.page}/${data.totalPages}</span><div>
          <button type="button" data-detail-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" data-detail-page="${data.page + 1}" ${data.page >= data.totalPages ? 'disabled' : ''}>Tiếp</button></div></div>
      </section>
      <section class="cd-drawer-section cd-deductions-section">
        <div class="cd-drawer-section-heading"><div><span class="cd-section-eyebrow">ĐỐI SOÁT</span><h4>Khoản khấu trừ &amp; Chi trả HH / Hoàn tiền</h4><p>Các khoản giảm nợ khách (-) hoặc công ty chi trả HH / hoàn tiền dư (+) — chỉ khoản Đã Duyệt mới tính vào Còn nợ.</p></div><span class="cd-section-count">${(data.deductions || []).length} khoản</span></div>
        <div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Ngày phát sinh</th><th>Chiều</th><th>Loại</th><th>Số tiền</th><th>Ghi chú</th><th>Trạng thái</th><th>Người gửi</th><th>Thao tác</th></tr></thead>
        <tbody>${(data.deductions || []).length ? data.deductions.map(kt => {
          const badgeCls = kt.trangThai === 'Đã Duyệt' ? 'cd-badge-clear' : kt.trangThai === 'Từ Chối' ? 'cd-badge-open' : 'cd-badge-open';
          const isRefund = kt.chieuDieuChinh === 'chi_tra_khach';
          const chieuBadge = isRefund
            ? '<span class="cd-badge cd-badge-refund">+ Chi trả HH / Hoàn tiền</span>'
            : '<span class="cd-badge cd-badge-deduct">- Giảm nợ</span>';
          const namKt = Number(String(kt.ngayPhatSinh || '').slice(0, 4));
          const biKhoaSo = Number.isInteger(namKt) && lockedYears.has(namKt);
          const coTheSuaXoa = state.coQuyenGuiUnc && !biKhoaSo && (state.isAdmin || (kt.trangThai === 'Chờ Duyệt' && kt.nguoiGui === state.username));
          const nutXem = kt.tep?.ten
            ? `<button type="button" class="cd-ded-action-btn" data-view-deduction-file="${escapeHtml(kt._id)}" title="Xem chứng từ: ${escapeHtml(kt.tep.ten)}"><i class="fa-solid fa-eye"></i><span>Xem</span></button>`
            : '';
          const nutSuaXoa = coTheSuaXoa
            ? `<button type="button" class="cd-ded-action-btn cd-ded-edit-btn" data-edit-deduction="${escapeHtml(kt._id)}" title="Chỉnh sửa"><i class="fa-solid fa-pen-to-square"></i><span>Sửa</span></button><button type="button" class="cd-ded-action-btn cd-ded-delete-btn" data-delete-deduction="${escapeHtml(kt._id)}" title="Xóa"><i class="fa-solid fa-trash-can"></i><span>Xóa</span></button>`
            : (state.coQuyenGuiUnc && biKhoaSo ? `<span class="cd-muted" title="Đã khóa sổ năm ${namKt}"><i class="fa-solid fa-lock"></i></span>` : '');
          const thaoTacHtml = (nutXem || nutSuaXoa) ? `<div class="cd-ded-actions">${nutXem}${nutSuaXoa}</div>` : '—';
          return `<tr><td>${escapeHtml(kt.ngayPhatSinh || '—')}</td><td>${chieuBadge}</td><td>${escapeHtml(kt.loai || '—')}</td><td><strong>${money(kt.soTien)}</strong></td><td>${escapeHtml(kt.ghiChu || '—')}${kt.maPhieuGop ? ` <small>(${escapeHtml(kt.maPhieuGop)})</small>` : ''}</td><td><span class="cd-badge ${badgeCls}">${escapeHtml(kt.trangThai || '')}</span></td><td>${escapeHtml(kt.nguoiGui || '—')}</td><td>${thaoTacHtml}</td></tr>`;
        }).join('') : '<tr><td colspan="8" class="cd-empty">Chưa có khoản khấu trừ / chi trả HH nào trong kỳ.</td></tr>'}</tbody></table></div>
      </section>`;
  }

  function moModalKhoaSo() {
    document.getElementById('cdLockBookModal')?.remove();
    const nam = state.detailYear || new Date().getFullYear();
    const daKhoa = state.detailKhoaSo && Number(state.detailKhoaSo.nam) === Number(nam) ? state.detailKhoaSo : null;
    const baseUrl = window.API_BASE_URL || '';

    const bodyHtml = daKhoa
      ? `<div style="padding:12px 14px;background:#fff7ed;border:1px solid #fdba74;border-radius:10px;font-size:13px;line-height:1.6;">
          <div><strong>Khách hàng:</strong> ${escapeHtml(state.customerLabel)}</div>
          <div><strong>Năm đã khóa:</strong> ${daKhoa.nam}</div>
          <div><strong>Số dư chốt năm:</strong> ${money(daKhoa.soDuChotNam)}</div>
          <div><strong>Chuyển công nợ sang năm ${daKhoa.nam + 1}:</strong> ${daKhoa.chuyenNoNamSauBang0 ? 'Về 0 đ (không cộng dồn sang năm sau)' : 'Giữ nguyên theo số dư'}</div>
          <div><strong>Người khóa:</strong> ${escapeHtml(daKhoa.nguoiKhoa || 'Admin')} (${daKhoa.ngayKhoa ? new Date(daKhoa.ngayKhoa).toLocaleString('vi-VN') : '—'})</div>
          ${daKhoa.ghiChu ? `<div><strong>Ghi chú:</strong> ${escapeHtml(daKhoa.ghiChu)}</div>` : ''}
        </div>
        <div id="cdLockBookErr" style="color:#dc2626;font-size:13px;margin-top:8px;display:none;"></div>`
      : `<div style="display:flex;flex-direction:column;gap:12px;">
          <div class="form-group">
            <label class="form-label" for="cdLockBookYear">Năm khóa sổ</label>
            <input id="cdLockBookYear" class="form-input" type="number" min="2000" max="2100" value="${nam}">
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;cursor:pointer;">
            <input id="cdLockBookResetZero" type="checkbox" checked>
            <span>Chuyển công nợ sang năm sau (<span id="cdLockNextYear">${nam + 1}</span>) bằng 0 đ</span>
          </label>
          <div class="form-group">
            <label class="form-label" for="cdLockBookNote">Ghi chú khóa sổ</label>
            <input id="cdLockBookNote" class="form-input" type="text" placeholder="Ví dụ: Đã đối soát chốt sổ cuối năm ${nam}">
          </div>
          <div id="cdLockBookErr" style="color:#dc2626;font-size:13px;display:none;"></div>
        </div>`;

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="cdLockBookModal" onclick="if(event.target===this)this.remove()">
        <div class="modal-content" role="dialog" aria-modal="true" style="max-width:520px;">
          <div class="modal-header">
            <h3><i class="fa-solid fa-lock"></i> Khóa sổ công nợ • ${escapeHtml(state.customerLabel || '')}</h3>
            <button type="button" style="width:34px;height:34px;border-radius:50%;border:1px solid #cbd5e1;background:#f1f5f9;color:#475569;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;" aria-label="Đóng" onclick="document.getElementById('cdLockBookModal')?.remove()"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="payment-upload-form">${bodyHtml}</div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('cdLockBookModal')?.remove()">Đóng</button>
            ${daKhoa
              ? '<button type="button" class="btn btn-danger" id="cdUnlockBookBtn"><i class="fa-solid fa-lock-open"></i> Mở khóa sổ</button>'
              : '<button type="button" class="btn btn-primary" id="cdConfirmLockBookBtn"><i class="fa-solid fa-lock"></i> Xác nhận khóa sổ</button>'}
          </div>
        </div>
      </div>`);

    const modal = document.getElementById('cdLockBookModal');
    const yearInput = modal.querySelector('#cdLockBookYear');
    yearInput?.addEventListener('input', () => {
      const nextEl = modal.querySelector('#cdLockNextYear');
      if (nextEl) nextEl.textContent = String((Number(yearInput.value) || nam) + 1);
    });

    modal.querySelector('#cdConfirmLockBookBtn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      const errEl = modal.querySelector('#cdLockBookErr');
      errEl.style.display = 'none';
      btn.disabled = true;
      try {
        const res = await fetch(`${baseUrl}/api/cong-no/khach-hang/khoa-so`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: state.customerLabel,
            year: Number(yearInput?.value) || nam,
            chuyenNoNamSauBang0: Boolean(modal.querySelector('#cdLockBookResetZero')?.checked),
            ghiChu: modal.querySelector('#cdLockBookNote')?.value?.trim() || ''
          })
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.message || 'Không thể khóa sổ.');
        modal.remove();
        if (typeof window.showAppToast === 'function') window.showAppToast(`Đã khóa sổ năm ${Number(yearInput?.value) || nam} cho ${state.customerLabel}.`);
        await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
        btn.disabled = false;
      }
    });

    modal.querySelector('#cdUnlockBookBtn')?.addEventListener('click', async e => {
      const btn = e.currentTarget;
      const errEl = modal.querySelector('#cdLockBookErr');
      errEl.style.display = 'none';
      btn.disabled = true;
      try {
        const params = new URLSearchParams({ customerName: state.customerLabel, year: String(daKhoa.nam) });
        const res = await fetch(`${baseUrl}/api/cong-no/khach-hang/khoa-so?${params.toString()}`, { method: 'DELETE' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) throw new Error(json.message || 'Không thể mở khóa sổ.');
        modal.remove();
        if (typeof window.showAppToast === 'function') window.showAppToast(`Đã mở khóa sổ năm ${daKhoa.nam} cho ${state.customerLabel}.`);
        await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.style.display = 'block';
        btn.disabled = false;
      }
    });
  }

  function moModalLichSuCongNo() {
    document.getElementById('cdPaymentHistoryModal')?.remove();
    const list = state.detailPaymentHistory || [];
    const hienThiGiaTriLichSu = val => {
      if (val === '' || val === null || val === undefined) return '—';
      if (typeof val === 'number' && Number.isFinite(val)) return escapeHtml(val.toLocaleString('vi-VN'));
      const str = String(val).trim();
      if (/^-?\d+$/.test(str)) return escapeHtml(Number(str).toLocaleString('vi-VN'));
      return escapeHtml(str);
    };
    const rows = list.length
      ? list.map(payment => `<tr><td>${escapeHtml(payment.date ? new Date(payment.date).toLocaleString('vi-VN') : '—')}</td><td><strong>${escapeHtml(payment.orderCode || '—')}</strong></td><td>${escapeHtml(payment.field)}</td><td>${hienThiGiaTriLichSu(payment.from)}</td><td>${hienThiGiaTriLichSu(payment.to)}</td><td>${escapeHtml(payment.by || '—')}</td></tr>`).join('')
      : '<tr><td colspan="6" class="cd-empty">Không có lịch sử thay đổi thanh toán được lưu cho các đơn trong trang này.</td></tr>';
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="cdPaymentHistoryModal" onclick="if(event.target===this)this.remove()">
        <div class="modal-content" role="dialog" aria-modal="true" style="max-width:860px;width:95vw;">
          <div class="modal-header">
            <h3><i class="fa-solid fa-clock-rotate-left"></i> Lịch sử công nợ &amp; thanh toán • ${escapeHtml(state.customerLabel || '')}</h3>
            <button type="button" style="width:34px;height:34px;border-radius:50%;border:1px solid #cbd5e1;background:#f1f5f9;color:#475569;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;" aria-label="Đóng" onclick="document.getElementById('cdPaymentHistoryModal')?.remove()"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div style="max-height:65vh;overflow:auto;margin-top:8px;">
            <table class="cd-table">
              <thead><tr><th>Thời điểm</th><th>Mã đơn</th><th>Trường</th><th>Giá trị trước</th><th>Giá trị sau</th><th>Người cập nhật</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" onclick="document.getElementById('cdPaymentHistoryModal')?.remove()">Đóng</button>
          </div>
        </div>
      </div>`);
  }

  async function showOrder(orderId) {
    const drawer = find('#cdDrawer');
    const row = drawer.querySelector(`[data-order-detail="${CSS.escape(orderId)}"]`);
    if (!row) return;
    const cells = Array.from(row.cells).filter(cell => !cell.classList.contains('cd-company-cell')).map(cell => cell.querySelector('input')?.value || cell.textContent.trim());
    const modal = document.createElement('div');
    modal.className = 'cd-order-modal';
    modal.innerHTML = `<div class="cd-order-modal-card" role="dialog" aria-modal="true" aria-label="Chi tiết đơn hàng">
      <button type="button" class="cd-modal-close" aria-label="Đóng">&times;</button><span class="cd-order-modal-eyebrow">HỒ SƠ KHÁCH HÀNG · ${escapeHtml(row.dataset.customerName || '—')}</span><h3>Chi tiết đơn hàng ${escapeHtml(cells[0])}</h3>
      <dl>
        <div><dt>Tên công ty</dt><dd>${escapeHtml(row.dataset.company || 'Chưa có thông tin')}</dd></div>
        <div><dt>MST</dt><dd>${escapeHtml(row.dataset.mst || 'Chưa có')}</dd></div>
        ${['Ngày đăng ký', 'Sản phẩm', 'Doanh số', 'Thực Thu', 'Đã thu', 'Còn nợ', 'Trạng thái'].map((label, index) => `<div><dt>${label}</dt><dd>${escapeHtml(cells[index + 1] || '—')}</dd></div>`).join('')}
      </dl>
    </div>`;
    root.appendChild(modal);
    modal.addEventListener('click', event => {
      if (event.target === modal || event.target.closest('.cd-modal-close')) modal.remove();
    });
  }

  async function moThucThuTheoSanPham(row) {
    const nutMo = row.querySelector('[data-detail-actual]');
    const hangCu = row.nextElementSibling;
    if (hangCu?.classList.contains('cd-detail-actual-row')) {
      hangCu.remove();
      nutMo?.setAttribute('aria-expanded', 'false');
      return;
    }
    const table = row.closest('table');
    table?.querySelectorAll('tr.cd-detail-actual-row').forEach(hangKhac => {
      hangKhac.previousElementSibling?.querySelector('[data-detail-actual]')?.setAttribute('aria-expanded', 'false');
      hangKhac.remove();
    });
    const orderId = row.dataset.orderDetail;
    const orderCode = row.querySelector('[data-order]')?.textContent.trim() || '';
    const colspan = row.cells.length || 10;
    row.insertAdjacentHTML('afterend', `<tr class="cd-detail-actual-row"><td colspan="${colspan}"><div class="cd-detail-actual-panel"><div class="cd-drawer-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải chi tiết sản phẩm...</div></div></td></tr>`);
    const hang = row.nextElementSibling;
    const noiDung = hang.querySelector('.cd-detail-actual-panel');
    nutMo?.setAttribute('aria-expanded', 'true');
    const dongPanel = () => {
      hang.remove();
      nutMo?.setAttribute('aria-expanded', 'false');
    };
    try {
      const response = await fetch(`${baseUrl}/api/orders/detail/${encodeURIComponent(orderId)}`);
      const responseText = await response.text();
      let result;
      try {
        result = JSON.parse(responseText);
      } catch (error) {
        throw new Error('Không thể đọc dữ liệu chi tiết đơn hàng.');
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải chi tiết đơn hàng.');
      if (!hang.isConnected) return;
      const ds = result.data?.chiTietSanPham;
      if (!Array.isArray(ds) || !ds.length || ds.some(dong => !dong || typeof dong.maDong !== 'string' || !dong.maDong || !Number.isSafeInteger(dong.phaiThuKhach) || dong.phaiThuKhach < 0 || !Array.isArray(dong.thanhToanKhach))) {
        throw new Error('Không có quyền xem hoặc dữ liệu thực thu / đã thu không hợp lệ.');
      }
      const daThuCuList = ds.map(dong => dong.thanhToanKhach.reduce((tong, lan) => tong + Number(lan?.soTien || 0), 0));
      const tongThucThuBanDau = ds.reduce((tong, dong) => tong + dong.phaiThuKhach, 0);
      const tongDaThuBanDau = daThuCuList.reduce((tong, so) => tong + so, 0);
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      noiDung.innerHTML = `
        <div class="cd-detail-actual-head">
          <div>
            <strong>Thực thu &amp; Đã thu theo sản phẩm · ${escapeHtml(orderCode || 'Đơn hàng')}</strong>
            <p>Nhập Thực Thu và số Đã Thu cho từng sản phẩm. Nếu có UNC chờ duyệt trên sản phẩm, cần xử lý UNC trước khi chỉnh số Đã Thu của sản phẩm đó.</p>
          </div>
          <button type="button" class="cd-detail-actual-close">Đóng</button>
        </div>
        <div class="cd-detail-actual-table-wrap">
          <table class="cd-table cd-detail-actual-table">
            <thead><tr><th>Sản phẩm</th><th>Trạng thái</th><th>Doanh số</th><th>Thực thu (VNĐ)</th><th>Đã thu (VNĐ)</th></tr></thead>
            <tbody>${ds.map((dong, index) => {
              const doanhSoDong = Number(dong.giaBan || 0) * Number(dong.soLuong || 1);
              const daThuDong = daThuCuList[index];
              return `<tr>
                <td class="cd-detail-actual-name">${escapeHtml(dong.tenSanPham || 'Sản phẩm')}</td>
                <td>${escapeHtml(dong.trangThai || '—')}</td>
                <td>${money(doanhSoDong)}</td>
                <td><input class="cd-money-input cd-detail-actual-value" type="number" min="0" step="1" value="${dong.phaiThuKhach}" aria-label="Thực thu ${escapeHtml(dong.tenSanPham || 'sản phẩm')}"></td>
                <td class="cd-positive"><input class="cd-money-input cd-detail-paid-value" type="number" min="0" step="1" value="${daThuDong}" aria-label="Đã thu ${escapeHtml(dong.tenSanPham || 'sản phẩm')}"></td>
              </tr>`;
            }).join('')}</tbody>
            <tfoot><tr class="cd-total-row"><th colspan="3">Tổng cộng</th><th class="cd-detail-actual-total">${money(tongThucThuBanDau)}</th><th class="cd-detail-paid-total cd-positive">${money(tongDaThuBanDau)}</th></tr></tfoot>
          </table>
        </div>
        <div class="cd-detail-actual-actions">
          <label class="cd-detail-actual-date-wrap">Ngày ghi nhận (nếu tăng Đã thu)
            <input type="date" class="cd-detail-actual-date" value="${todayStr}">
          </label>
          <button type="button" class="cd-save-payment cd-detail-actual-save">Lưu thay đổi</button>
          <span class="cd-detail-actual-error" role="alert"></span>
        </div>`;
      const thucThuInputs = [...noiDung.querySelectorAll('.cd-detail-actual-value')];
      const daThuInputs = [...noiDung.querySelectorAll('.cd-detail-paid-value')];
      const dateInput = noiDung.querySelector('.cd-detail-actual-date');
      const tongThucThuEl = noiDung.querySelector('.cd-detail-actual-total');
      const tongDaThuEl = noiDung.querySelector('.cd-detail-paid-total');
      const tinhTong = list => list.reduce((tong, input) => tong + (Number.isFinite(Number(input.value)) && Number(input.value) >= 0 ? Math.trunc(Number(input.value)) : 0), 0);
      noiDung.addEventListener('input', event => {
        if (event.target.classList.contains('cd-detail-actual-value') && tongThucThuEl) {
          tongThucThuEl.textContent = money(tinhTong(thucThuInputs));
        } else if (event.target.classList.contains('cd-detail-paid-value') && tongDaThuEl) {
          tongDaThuEl.textContent = money(tinhTong(daThuInputs));
        }
      });
      noiDung.querySelector('.cd-detail-actual-close')?.addEventListener('click', dongPanel);
      noiDung.querySelector('.cd-detail-actual-save')?.addEventListener('click', async event => {
        const nutLuu = event.currentTarget;
        const thongBao = noiDung.querySelector('.cd-detail-actual-error');
        const chiTiet = ds.map((dong, i) => ({
          maDong: dong.maDong,
          phaiThuCu: dong.phaiThuKhach,
          phaiThuKhach: Number(thucThuInputs[i].value),
          daThuCu: daThuCuList[i],
          daThuKhach: Number(daThuInputs[i].value)
        }));
        const allInputs = [...thucThuInputs, ...daThuInputs];
        if (allInputs.some(input => !/^\d+$/.test(input.value)) || chiTiet.some(dong => !Number.isSafeInteger(dong.phaiThuKhach) || dong.phaiThuKhach < 0 || !Number.isSafeInteger(dong.daThuKhach) || dong.daThuKhach < 0)) {
          thongBao.textContent = 'Vui lòng nhập số nguyên không âm hợp lệ cho Thực thu và Đã thu.';
          return;
        }
        const ngayThanhToan = dateInput?.value ? String(dateInput.value).trim() : '';
        if (ngayThanhToan && !/^\d{4}-\d{2}-\d{2}$/.test(ngayThanhToan)) {
          thongBao.textContent = 'Ngày ghi nhận không hợp lệ.';
          return;
        }
        nutLuu.disabled = true;
        nutLuu.textContent = 'Đang lưu';
        allInputs.forEach(input => { input.disabled = true; });
        if (dateInput) dateInput.disabled = true;
        thongBao.textContent = '';
        try {
          const responseLuu = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(orderId)}/cong-no-chi-tiet`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chiTiet, ...(ngayThanhToan ? { ngayThanhToan } : {}) })
          });
          const textLuu = await responseLuu.text();
          let ketQua = {};
          try {
            ketQua = textLuu ? JSON.parse(textLuu) : {};
          } catch (error) {
            throw new Error(`Không thể đọc phản hồi từ máy chủ (HTTP ${responseLuu.status}).`);
          }
          if (!responseLuu.ok || !ketQua.success) throw new Error(ketQua.message || 'Không thể lưu Thực Thu và Đã Thu theo sản phẩm.');
          await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
          const trangThaiChung = find('#cdDrawerSaveStatus');
          if (trangThaiChung) trangThaiChung.textContent = 'Đã lưu Thực Thu và Đã Thu theo sản phẩm.';
          if (typeof window.showAppToast === 'function') window.showAppToast('Đã lưu Thực Thu và Đã Thu theo sản phẩm.');
        } catch (loi) {
          if (thongBao.isConnected) thongBao.textContent = loi.message || 'Không thể lưu Thực Thu và Đã Thu theo sản phẩm.';
          nutLuu.disabled = false;
          nutLuu.textContent = 'Lưu thay đổi';
          allInputs.forEach(input => { input.disabled = false; });
          if (dateInput) dateInput.disabled = false;
        }
      });
    } catch (loi) {
      if (hang.isConnected) {
        noiDung.innerHTML = `<div class="cd-detail-actual-head"><span class="cd-detail-actual-error" role="alert">${escapeHtml(loi.message || 'Không thể tải chi tiết sản phẩm.')}</span><button type="button" class="cd-detail-actual-close">Đóng</button></div>`;
        noiDung.querySelector('.cd-detail-actual-close')?.addEventListener('click', dongPanel);
      }
    }
  }

  async function luuThanhToanDonHang(nut) {
    const dong = nut.closest('tr');
    if (dong?.dataset.multiProduct === '1') {
      await moThucThuTheoSanPham(dong);
      return;
    }
    const baoLoi = dong.querySelector('.cd-save-feedback');
    const oNhap = [...dong.querySelectorAll('[data-order-field]')];
    const thucThu = parseMoneyInput(oNhap[0]?.value);
    const daThu = parseMoneyInput(oNhap[1]?.value);
    if (!Number.isFinite(thucThu) || !Number.isFinite(daThu) || thucThu < 0 || daThu < 0) {
      baoLoi.textContent = 'Nhập số tiền hợp lệ.';
      return;
    }

    nut.disabled = true;
    nut.textContent = 'Đang lưu';
    baoLoi.textContent = '';
    try {
      const phanHoi = await fetch(`${baseUrl}/api/orders/update/${encodeURIComponent(nut.dataset.saveOrder)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          'Thực Thu': thucThu,
          'KH Thanh Toán': daThu,
          'Còn lại': thucThu - daThu,
          historyReason: 'Cập nhật thanh toán từ hồ sơ khách hàng'
        })
      });
      const ketQua = await phanHoi.json().catch(() => ({}));
      if (!phanHoi.ok || !ketQua.success) throw new Error(ketQua.message || 'Không thể cập nhật đơn hàng.');
      await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
      const thongBao = find('#cdDrawerSaveStatus');
      if (thongBao) thongBao.textContent = 'Đã lưu thay đổi.';
    } catch (loi) {
      nut.disabled = false;
      nut.textContent = 'Lưu';
      baoLoi.textContent = loi.message || 'Không thể cập nhật đơn hàng.';
    }
  }

  function handleReportClick(event) {
    const chartModeBtn = event.target.closest('[data-chart-mode]');
    if (chartModeBtn) {
      const nextMode = chartModeBtn.dataset.chartMode === 'area' ? 'area' : 'combo';
      if (state.chartMode !== nextMode) {
        state.chartMode = nextMode;
        const card = chartModeBtn.closest('.cd-chart-card');
        if (card) card.outerHTML = renderMonthlyChart(state.monthly?.months || []);
      }
      return;
    }
    const chartHit = event.target.closest('.cd-chart-hit');
    if (chartHit) {
      const monthNum = Number(chartHit.dataset.monthNum);
      const series = normalizedMonthlySeries(state.monthly?.months || []);
      const found = series.find(item => item.month === monthNum);
      if (found && found.paid > 0) moChiTietThanhToanThang(monthNum);
      return;
    }
    const paymentDetail = event.target.closest('[data-payment-detail]');
    if (paymentDetail) {
      moChiTietThanhToanThang(paymentDetail.dataset.paymentDetail);
      return;
    }
    const toggle = event.target.closest('[data-table-toggle]');
    if (toggle && ['monthly', 'customers'].includes(toggle.dataset.tableToggle)) {
      const content = toggle.closest('.cd-card')?.querySelector('[data-table-content]');
      if (!content) return;
      content.hidden = !content.hidden;
      state.collapsedTables[toggle.dataset.tableToggle] = content.hidden;
      updateTableToggle(toggle, content.hidden);
      return;
    }
    const customerButton = event.target.closest('[data-customer-detail]');
    if (customerButton) {
      state.detailPage = 1;
      openCustomerDetail(customerButton.dataset.customerDetail);
      return;
    }
    const pager = event.target.closest('[data-page-action]');
    if (pager) {
      if (pager.dataset.pageAction === 'cd-employee-payment-page') state.paymentPage = Number(pager.dataset.page);
      else state.page = Number(pager.dataset.page);
      loadReport();
    }
  }

  function handleDrawerClick(event) {
    const batchUncButton = event.target.closest('[data-open-batch-unc]');
    const deductionButton = event.target.closest('[data-open-deduction]');
    const refundButton = event.target.closest('[data-open-refund]');
    const viewDeductionFileButton = event.target.closest('[data-view-deduction-file]');
    const editDeductionButton = event.target.closest('[data-edit-deduction]');
    const deleteDeductionButton = event.target.closest('[data-delete-deduction]');
    const lockBookButton = event.target.closest('[data-open-lock-book]');
    const historyButton = event.target.closest('[data-open-payment-history]');
    const exportButton = event.target.closest('[data-export-customer]');
    const detailActualButton = event.target.closest('[data-detail-actual], [data-detail-actual-trigger]');
    const saveButton = event.target.closest('[data-save-order]');
    if (batchUncButton) {
      window.UncGopKhach?.openBatchUncModal({
        customerName: batchUncButton.dataset.customerName || state.customerLabel,
        employeeName: batchUncButton.dataset.employeeName || '',
        year: state.year || new Date().getFullYear(),
        onSuccess: async () => {
          await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
        }
      });
    } else if (deductionButton) {
      window.UncGopKhach?.openDeductionModal({
        customerName: deductionButton.dataset.customerName || state.customerLabel,
        employeeName: deductionButton.dataset.employeeName || '',
        defaultDirection: 'giam_no',
        onSuccess: async () => {
          await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
        }
      });
    } else if (refundButton) {
      window.UncGopKhach?.openDeductionModal({
        customerName: refundButton.dataset.customerName || state.customerLabel,
        employeeName: refundButton.dataset.employeeName || '',
        defaultDirection: 'chi_tra_khach',
        suggestedRefund: state.detailRemaining < 0 ? Math.abs(state.detailRemaining) : 0,
        onSuccess: async () => {
          await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
        }
      });
    } else if (viewDeductionFileButton) {
      window.UncGopKhach?.xemTepKhauTru(viewDeductionFileButton.dataset.viewDeductionFile);
    } else if (editDeductionButton) {
      const id = editDeductionButton.dataset.editDeduction;
      const kt = (state.detailDeductions || []).find(item => String(item._id) === String(id));
      if (!kt) return;
      window.UncGopKhach?.openDeductionModal({
        customerName: state.customerLabel,
        employeeName: state.detailEmployeeName || '',
        deduction: kt,
        onSuccess: async () => {
          await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
        }
      });
    } else if (deleteDeductionButton) {
      xoaKhoanKhauTru(deleteDeductionButton);
    } else if (lockBookButton) {
      moModalKhoaSo();
    } else if (historyButton) {
      moModalLichSuCongNo();
    } else if (exportButton) {
      moModalTuyChinhXuatExcel();
    } else if (detailActualButton) {
      const row = detailActualButton.closest('tr[data-order-detail]');
      if (row) moThucThuTheoSanPham(row);
    } else if (saveButton) {
      luuThanhToanDonHang(saveButton);
    } else if (event.target.closest('[data-close-drawer]')) {
      const drawer = find('#cdDrawer');
      state.chiTietThanhToanYeuCau += 1;
      drawer.classList.remove('is-open');
      drawer.setAttribute('aria-hidden', 'true');
    } else if (event.target.closest('[data-order]')) {
      showOrder(event.target.closest('[data-order]').dataset.order);
    } else if (event.target.closest('[data-detail-page]')) {
      state.detailPage = Number(event.target.closest('[data-detail-page]').dataset.detailPage);
      openCustomerDetail(state.customerLabel);
    } else if (event.target.closest('[data-page-action="cd-monthly-payment-page"]')) {
      moChiTietThanhToanThang(state.chiTietThanhToanThang, Number(event.target.closest('[data-page-action="cd-monthly-payment-page"]').dataset.page));
    }
  }

  async function xoaKhoanKhauTru(button) {
    const id = button?.dataset?.deleteDeduction;
    if (!id) return;
    const kt = (state.detailDeductions || []).find(item => String(item._id) === String(id));
    const moTa = kt ? `${kt.loai || 'Khấu trừ'} (${money(kt.soTien)})` : 'khoản khấu trừ này';
    if (!window.confirm(`Xác nhận xóa ${moTa}?`)) return;
    const originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    try {
      const baseUrl = window.API_BASE_URL || '';
      const response = await fetch(`${baseUrl}/api/unc-gop-khach/khau-tru/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Không thể xóa khoản khấu trừ.');
      }
      if (typeof window.showToast === 'function') window.showToast('Đã xóa khoản khấu trừ.', 'success');
      await Promise.all([openCustomerDetail(state.customerLabel), loadReport()]);
    } catch (error) {
      window.alert(error.message || 'Không thể xóa khoản khấu trừ.');
      button.disabled = false;
      button.innerHTML = originalHtml;
    }
  }

  async function init(user) {
    if (!root) return;
    document.getElementById('customerDebtHeaderTabs')?.remove();
    document.getElementById('cdFilters')?.remove();
    injectStyles();
    if (state.initialized) document.removeEventListener('pointerdown', handleCustomerOutsideClick);
    state.initialized = true;
    state.tab = 'customer';
    state.isAdmin = user?.role?.name === 'Admin';
    state.username = String(user?.username || '').trim();
    const quyen = user?.role?.permissions || [];
    state.coQuyenGuiUnc = state.isAdmin || quyen.includes('manage_orders');
    state.coQuyenSuaTaiChinh = quyen.includes('manage_orders') && (
      state.isAdmin || quyen.some(quyenHan => ['view_debts', 'manage_financials', 'manage_orders_financial'].includes(quyenHan))
    );
    const ownScope = user?.role?.dataScopes?.orders === 'own' || ['Nhân Viên', 'Chỉ Xem'].includes(user?.role?.name);
    state.employeeSelfId = !state.isAdmin && ownScope ? String(user?.employee?._id || user?.employee?.name || '') : '';
    state.employeeSelfName = !state.isAdmin && ownScope ? String(user?.employee?.name || '') : '';
    state.employee = state.employeeSelfId;
    renderShell();
    try {
      await loadOptions();
      await loadReport();
    } catch (error) {
      find('#cdReport').innerHTML = `<div class="cd-error">${escapeHtml(error.message)}</div>`;
    }
  }

  window.CustomerDebtDashboard = { init };
})();
