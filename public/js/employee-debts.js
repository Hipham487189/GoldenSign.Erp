(function () {
  const money = value => `${Math.round(Number(value || 0)).toLocaleString('vi-VN')} đ`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const monthName = month => `Tháng ${String(month).padStart(2, '0')}`;
  const apiBase = () => `${window.API_BASE_URL}/api/cong-no/nhan-vien`;
  const FEES = [['salary', 'Lương'], ['advance', 'Tạm ứng (được trừ)'], ['dossierFee', 'Trả phí hồ sơ'], ['otherFee', 'Phí khác'], ['deliveryFee', 'Trả phí giao nhận']];
  const DEBT_CHARGES = [['tienDienThoai', 'Tiền Điện Thoại'], ['chiPhiKhac', 'Chi Phí Khác']];
  let ctx = null;
  let data = null;
  let modal = null;
  const collapsedTables = Object.create(null);

  async function call(path, params = {}, options = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    const response = await fetch(`${apiBase()}/${path}${query ? `?${query}` : ''}`, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xử lý yêu cầu công nợ nhân viên.');
    return result;
  }

  const tone = value => (value > 0 ? 'cd-warning' : 'cd-positive');
  const netClass = net => (net > 0 ? 'cd-positive' : net < 0 ? 'cd-warning' : '');

  function tableToggle(tableId) {
    const collapsed = collapsedTables[tableId] === true;
    return `<button type="button" class="cd-table-toggle" data-table-toggle="${tableId}" aria-controls="edb-${tableId}-table-content" aria-expanded="${!collapsed}">
      <i class="fa-solid ${collapsed ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i> ${collapsed ? 'Hiện bảng' : 'Ẩn bảng'}
    </button>`;
  }

  function updateTableToggle(button, collapsed) {
    button.setAttribute('aria-expanded', String(!collapsed));
    button.innerHTML = `<i class="fa-solid ${collapsed ? 'fa-eye' : 'fa-eye-slash'}" aria-hidden="true"></i> ${collapsed ? 'Hiện bảng' : 'Ẩn bảng'}`;
  }

  function kpis(s, noCuNamTruoc, year, employee, months = []) {
    const cacThangTinh = s.month ? months.slice(0, s.month) : months;
    const phaiTraLuyKe = cacThangTinh.reduce((tong, row) => tong + (Number(row?.payable) || 0), 0);
    const doiSoatRongLuyKe = Math.round(phaiTraLuyKe - (Number(s.remaining) || 0));
    const noRongSauCanTru = -doiSoatRongLuyKe;
    const chenhLechNo = (Number(noCuNamTruoc) || 0) - noRongSauCanTru;
    const soSanhNo = chenhLechNo > 0
      ? `Giảm ${money(chenhLechNo)}`
      : chenhLechNo < 0 ? `Tăng ${money(Math.abs(chenhLechNo))}` : 'Không đổi';
    const lopSoSanhNo = chenhLechNo > 0 ? 'cd-kpi-clear edb-kpi-giam' : chenhLechNo < 0 ? 'cd-kpi-open edb-kpi-tang' : 'cd-kpi-debt';
    const ghiChuThanhToan = !employee || String(employee).trim().toLocaleLowerCase('vi-VN') === 'hi'
      ? `UNC ${money(s.uncPaid)} + Đơn hàng (chỉ NV Hi) ${money(s.daThanhToanDon)} + trực tiếp ${money(s.directPaid)}`
      : `UNC ${money(s.uncPaid)} + trực tiếp ${money(s.directPaid)}`;
    const items = [
      ['Công nợ phát sinh', s.incurred, `${s.orderCount} đơn • Thực Đóng Công Ty`, 'cd-kpi-sales'],
      ['Nợ cũ', s.opening, 'Còn nợ tháng trước', 'cd-kpi-debt'],
      ['Tổng phải thu', s.totalDue, 'Nợ cũ + phát sinh + HS Tạm Giữ + tiền điện thoại + chi phí khác', 'cd-kpi-debt'],
      ['Đã thanh toán', s.paid, ghiChuThanhToan, 'cd-kpi-paid'],
      ['Còn nợ', s.remaining, s.paid > s.totalDue ? `Thanh toán dư ${money(s.paid - s.totalDue)}` : 'Nhân viên phải nộp công ty', s.remaining ? 'cd-kpi-open' : 'cd-kpi-clear'],
      ['Công ty phải trả NV', s.payable, 'Lương + phí − tạm ứng', 'cd-kpi-sales'],
      ['Đối soát ròng', s.net, s.status, s.net < 0 ? 'cd-kpi-open' : 'cd-kpi-clear'],
      ['So với nợ cuối năm trước', soSanhNo, `Nợ cuối ${year - 1}: ${money(noCuNamTruoc)} • Đối soát ròng ${s.month ? `${monthName(s.month)}/${year}` : `cuối năm ${year}`}: ${money(doiSoatRongLuyKe)}`, lopSoSanhNo]
    ];
    return `<div class="cd-kpis">${items.map(([label, value, note, cls]) => `<article class="cd-kpi ${cls}"><span class="cd-kpi-label">${esc(label)}</span><strong>${typeof value === 'number' ? money(value) : esc(value)}</strong><small>${esc(note)}</small></article>`).join('')}</div>`;
  }

  function debtTable(months) {
    const sum = key => months.reduce((total, row) => total + (Number(row[key]) || 0), 0);
    const tongThanhToanDu = sum('incurred') + sum('dossierHold') + sum('tienDienThoai') + sum('chiPhiKhac') - sum('paid');
    const tongHsThieuPhi = sum('dossierHoldMissingCount');
    const hienThiThanhToanDu = value => value < 0
      ? `<span class="edb-negative">${money(value)}</span>`
      : value > 0 ? `<span class="edb-positive">${money(value)}</span>` : '—';
    const rows = months.map(row => {
      const hsThieuPhi = Number(row.dossierHoldMissingCount || 0);
      const thanhToanDu = row.overpay;
      return `<tr class="${row.month === data.month ? 'edb-current' : ''}"><td class="cd-month">${monthName(row.month)}</td><td>${money(row.opening)}${row.adjustment ? ' <span class="edb-over" title="Đã điều chỉnh">đã chỉnh</span>' : ''}${data.canEdit ? ` <button type="button" class="cd-link-button" data-edb="opening" data-month="${row.month}" title="Điều chỉnh nợ đầu kỳ" aria-label="Điều chỉnh nợ đầu kỳ"><i class="fa-solid fa-pen"></i></button>` : ''}</td>
      <td><button type="button" class="cd-link-button" data-edb="orders" data-month="${row.month}">${money(row.incurred)}</button></td><td>${hsThieuPhi ? `<span class="edb-over" title="Chưa có đơn giá áp dụng cho ngày đăng ký">${hsThieuPhi.toLocaleString('vi-VN')} HS thiếu phí</span>` : money(row.dossierHold)}</td>
      <td>${data.canEdit ? `<button type="button" class="cd-link-button" data-edb="debt-charge" data-month="${row.month}">${money(row.tienDienThoai)}</button>` : money(row.tienDienThoai)}</td>
      <td>${data.canEdit ? `<button type="button" class="cd-link-button" data-edb="debt-charge" data-month="${row.month}">${money(row.chiPhiKhac)}</button>` : money(row.chiPhiKhac)}</td>
      <td class="edb-total-due">${money(row.totalDue)}</td>
      <td><button type="button" class="cd-link-button" data-edb="payments" data-month="${row.month}">${money(row.paid)}</button></td>
      <td class="${tone(row.remaining)}">${money(row.remaining)}</td><td>${hienThiThanhToanDu(thanhToanDu)}</td></tr>`;
    }).join('');
    const collapsed = collapsedTables.debt === true;
    return `<section class="cd-card"><div class="cd-section-heading"><div><h3>Công nợ nhân viên phải nộp công ty</h3><p>Bấm số “Phát sinh” hoặc “Đã thanh toán” để xem chi tiết</p></div>${tableToggle('debt')}</div>
      <div id="edb-debt-table-content" data-table-content="debt" ${collapsed ? 'hidden' : ''}><div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Tháng</th><th>Nợ cũ</th><th>Công nợ phát sinh</th><th>HS Tạm Giữ</th><th>Tiền Điện Thoại</th><th>Chi Phí Khác</th><th class="edb-total-due">Tổng phải thu</th><th>Đã thanh toán</th><th>Còn nợ</th><th>Thanh toán dư</th></tr></thead>
      <tbody>${rows}<tr class="cd-total-row"><th>TỔNG NĂM</th><th>—</th><th><button type="button" class="cd-link-button" data-edb="orders" data-month="0">${money(sum('incurred'))}</button></th><th>${tongHsThieuPhi ? `<span class="edb-over" title="Chưa có đơn giá áp dụng cho ngày đăng ký">${tongHsThieuPhi.toLocaleString('vi-VN')} HS thiếu phí</span>` : money(sum('dossierHold'))}</th><th>${money(sum('tienDienThoai'))}</th><th>${money(sum('chiPhiKhac'))}</th><th class="edb-total-due">${money(sum('incurred') + sum('dossierHold') + sum('tienDienThoai') + sum('chiPhiKhac') + Number(months[0]?.opening || 0))}</th><th><button type="button" class="cd-link-button" data-edb="payments" data-month="0">${money(sum('paid'))}</button></th><th>—</th><th>${hienThiThanhToanDu(tongThanhToanDu)}</th></tr></tbody></table></div></div></section>`;
  }

  function payableTable(months) {
    const sum = key => months.reduce((total, row) => total + row[key], 0);
    const rows = months.map(row => `<tr class="${row.month === data.month ? 'edb-current' : ''}"><td class="cd-month">${monthName(row.month)}${row.fromSetup ? ' <span class="edb-over" title="Số liệu lấy tự động từ Thiết lập lương">theo thiết lập</span>' : ''}</td><td>${money(row.salary)}</td><td>${money(row.advance)}${row.uncAdvance > 0 ? ` <span class="edb-over" title="Gồm ${money(row.uncAdvance)} từ ${row.uncAdvanceCount || 0} phiếu UNC Tạm Ứng đã duyệt${row.manualAdvance > 0 ? ` + ${money(row.manualAdvance)} nhập tay` : ''}">UNC</span>` : ''}</td><td>${money(row.dossierFee)}</td><td>${money(row.otherFee)}</td><td>${money(row.deliveryFee)}</td>
      <td class="${netClass(row.payable)}"><strong>${money(row.payable)}</strong></td>${data.canEdit ? `<td><button type="button" class="cd-link-button" data-edb="edit" data-month="${row.month}"><i class="fa-solid fa-pen"></i> Nhập</button></td>` : ''}</tr>`).join('');
    const collapsed = collapsedTables.payable === true;
    return `<section class="cd-card"><div class="cd-section-heading"><div><h3>Các khoản công ty phải trả nhân viên</h3><p>Công ty phải trả = Lương + Phí hồ sơ + Phí khác + Phí giao nhận − Tạm ứng${data.canEdit ? '' : (ctx.isAdmin ? ' • Chọn một nhân viên để nhập số liệu' : '')}</p></div>${tableToggle('payable')}</div>
      <div id="edb-payable-table-content" data-table-content="payable" ${collapsed ? 'hidden' : ''}><div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Tháng</th><th>Lương</th><th>Tạm ứng</th><th>Phí hồ sơ</th><th>Phí khác</th><th>Phí giao nhận</th><th>Công ty phải trả</th>${data.canEdit ? '<th></th>' : ''}</tr></thead>
      <tbody>${rows}<tr class="cd-total-row"><th>TỔNG NĂM</th><th>${money(sum('salary'))}</th><th>${money(sum('advance'))}</th><th>${money(sum('dossierFee'))}</th><th>${money(sum('otherFee'))}</th><th>${money(sum('deliveryFee'))}</th><th>${money(sum('payable'))}</th>${data.canEdit ? '<th></th>' : ''}</tr></tbody></table></div></div></section>`;
  }

  function settlementTable(months) {
    const rows = months.map(row => `<tr class="${row.month === data.month ? 'edb-current' : ''}"><td class="cd-month">${monthName(row.month)}</td><td class="${tone(row.remaining)}">${money(row.remaining)}</td><td>${money(row.payable)}</td>
      <td class="${netClass(row.net)}"><strong>${money(row.net)}</strong></td><td class="${netClass(row.net)}">${esc(row.status)}</td></tr>`).join('');
    const tongNam = data.yearSummary;
    const collapsed = collapsedTables.settlement === true;
    return `<section class="cd-card"><div class="cd-section-heading"><div><h3>Đối soát</h3><p>Đối soát ròng = Công ty phải trả NV − NV còn nợ. Dương: công ty còn phải trả • Âm: nhân viên còn phải nộp</p></div>${tableToggle('settlement')}</div>
      <div id="edb-settlement-table-content" data-table-content="settlement" ${collapsed ? 'hidden' : ''}><div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Tháng</th><th>NV còn nợ</th><th>Công ty phải trả NV</th><th>Đối soát ròng</th><th>Trạng thái</th></tr></thead><tbody>${rows}${tongNam ? `<tr class="cd-total-row"><th>TỔNG CUỐI NĂM</th><th>${money(tongNam.remaining)}</th><th>${money(tongNam.payable)}</th><th class="${netClass(tongNam.net)}"><strong>${money(tongNam.net)}</strong></th><th class="${netClass(tongNam.net)}">${esc(tongNam.status)}</th></tr>` : ''}</tbody></table></div></div></section>`;
  }

  function draw() {
    const { container, notice } = ctx;
    if (notice) {
      notice.hidden = false;
      notice.textContent = 'Công nợ phát sinh tính theo “Thực Đóng Công Ty” của đơn đã kích hoạt (theo ngày đăng ký). HS Tạm Giữ NCC One = số lượng đăng ký mới và gia hạn đã kích hoạt trong tháng × đơn giá “Phí Tạm giữ HS one” đang áp dụng vào ngày đăng ký. Đã thanh toán = UNC + thanh toán trực tiếp; riêng nhân viên Hi, đơn không có UNC thì lấy “Thanh Toán” từ đơn hàng. Thanh toán dư = Công nợ phát sinh + HS Tạm Giữ + Tiền Điện Thoại + Chi Phí Khác − Đã thanh toán; số âm là đã thanh toán vượt các khoản phát sinh. Công thức này không tính nợ cũ.';
    }
    const label = data.employee || 'Tất cả nhân viên';
    const kyBaoCao = data.month ? `${monthName(data.month)}/${data.year}` : `Cả năm ${data.year}`;
    container.innerHTML = `<div class="cd-period"><span><i class="fa-regular fa-calendar"></i> ${esc(label)} • ${kyBaoCao}</span><span>${data.summary.orderCount} đơn ${data.month ? 'trong tháng' : 'trong năm'}</span></div>
      ${kpis(data.summary, data.months[0]?.opening ?? 0, data.year, data.employee, data.months)}${debtTable(data.months)}${payableTable(data.months)}${settlementTable(data.months)}`;
  }

  function closeModal() { modal?.remove(); modal = null; }
  function openModal(html) {
    closeModal();
    modal = document.createElement('div');
    modal.className = 'edb-modal';
    modal.innerHTML = `<div class="edb-card" role="dialog" aria-modal="true"><button type="button" class="edb-close" aria-label="Đóng">&times;</button>${html}</div>`;
    modal.addEventListener('click', event => { if (event.target === modal || event.target.closest('.edb-close')) closeModal(); });
    document.body.appendChild(modal);
    return modal;
  }

  const periodText = month => (month ? `${monthName(month)}/${data.year}` : `Năm ${data.year}`);

  async function showOrders(month, ncc = '', page = 1) {
    const body = openModal('<div class="cd-loading">Đang tải...</div>');
    try {
      const { data: d } = await call('orders', { employeeId: ctx.filters.employeeId, year: data.year, month: month || '', ncc, page, limit: 50 });
      const summary = month ? data.months[month - 1] : data.yearSummary;
      const matches = d.totalCost === summary.incurred || ncc;
      body.querySelector('.edb-card').innerHTML = `<button type="button" class="edb-close" aria-label="Đóng">&times;</button>
        <h3>Công nợ phát sinh • ${periodText(month)}</h3>
        <div class="edb-toolbar"><label>NCC <select id="edbNcc"><option value="">Tất cả NCC (${d.totalOrders ?? d.suppliers.reduce((s, x) => s + x.count, 0)})</option>${d.suppliers.map(s => `<option value="${esc(s.ncc)}" ${s.ncc === ncc ? 'selected' : ''}>${esc(s.ncc || 'Không rõ NCC')} — ${s.count} đơn — ${money(s.cost)}</option>`).join('')}</select></label>
        <span class="edb-total">Tổng: <strong>${money(d.totalCost)}</strong> ${matches ? '' : '<em class="edb-warn">(không khớp số phát sinh)</em>'}</span></div>
        ${d.items.some(o => o.khongPhanBoUnc) ? '<p class="edb-warn">Dấu —: UNC thuộc toàn bộ đơn và chưa phân bổ theo NCC; chọn tất cả NCC để xem số thanh toán và còn lại của đơn.</p>' : ''}
        <div class="cd-table-scroll"><table class="cd-table">        <thead><tr><th>Mã đơn / Ngày đơn</th><th>Tên công ty / MST</th><th>Gói / NCC</th><th>Nhân viên</th><th>Thực Đóng Công Ty</th><th>UNC đã thanh toán</th><th>Còn phải thu</th></tr></thead>
                <tbody>${d.items.length ? d.items.map(o => `<tr><td><strong>${esc(o.code)}</strong><small class="edb-sub">${esc(o.date)}</small></td><td class="edb-co" title="${esc(o.company || '')}"><span class="edb-ellipsis">${esc(o.company || '—')}</span><small class="edb-sub">MST: ${esc(o.mst || '—')}</small></td><td class="edb-co" title="${esc(o.pack || '')}"><span class="edb-ellipsis">${esc(o.pack || '—')}</span><small class="edb-sub">${esc(o.ncc || 'Không rõ NCC')}</small></td><td>${esc(o.employee)}</td><td>${money(o.cost)}</td><td class="cd-positive">${o.khongPhanBoUnc ? '<span title="UNC thuộc cả đơn, chưa phân bổ theo NCC">—</span>' : money(o.uncPaid)}</td><td class="${o.khongPhanBoUnc ? '' : tone(o.remaining)}">${o.khongPhanBoUnc ? '<span title="Không thể tính số còn lại theo NCC khi UNC chưa phân bổ">—</span>' : money(o.remaining)}</td></tr>`).join('') : '<tr><td colspan="7" class="cd-empty">Không có đơn hàng.</td></tr>'}</tbody></table></div>
        <div class="edb-pager"><span>${d.total} đơn • Trang ${d.page}/${d.totalPages}</span><span><button type="button" data-p="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Trước</button> <button type="button" data-p="${d.page + 1}" ${d.page >= d.totalPages ? 'disabled' : ''}>Sau</button></span></div>`;
      body.querySelector('#edbNcc').addEventListener('change', event => showOrders(month, event.target.value, 1));
      body.querySelectorAll('[data-p]').forEach(button => button.addEventListener('click', () => showOrders(month, ncc, Number(button.dataset.p))));
    } catch (error) {
      body.querySelector('.edb-card').insertAdjacentHTML('beforeend', `<div class="cd-error">${esc(error.message)}</div>`);
    }
  }

  async function showPayments(month, trangUnc = 1, trangTrucTiep = 1, trangThanhToanDon = 1) {
    const body = openModal('<div class="cd-loading">Đang tải...</div>');
    try {
      const { data: d } = await call('payments', { employeeId: ctx.filters.employeeId, year: data.year, month: month || '', page: trangTrucTiep, uncPage: trangUnc, thanhToanDonPage: trangThanhToanDon, limit: 50 });
      const hienThiThanhToanDon = !data.employee || String(data.employee).trim().toLocaleLowerCase('vi-VN') === 'hi';
      body.querySelector('.edb-card').innerHTML = `<button type="button" class="edb-close" aria-label="Đóng">&times;</button>
        <h3>Chi tiết thanh toán • ${periodText(month)}</h3>
        <h4>UNC trên đơn hàng đã duyệt — ${money(d.uncTotal)}</h4>
        <div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Mã đơn</th><th>Ngày</th><th>Kỳ thanh toán</th><th>Số tiền UNC</th><th>NCC</th><th>Thông tin UNC</th></tr></thead>
        <tbody>${d.unc.length ? d.unc.map(u => `<tr><td>${esc(u.code)}</td><td>${esc(u.date ? new Date(u.date).toLocaleDateString('vi-VN') : '—')}</td><td>${esc(u.paymentPeriod || '—')}</td><td class="cd-positive">${money(u.amount)}</td><td>${esc(u.ncc || '—')}</td><td>${esc([u.fileName, u.content].filter(Boolean).join(' • ') || '—')}</td></tr>`).join('') : '<tr><td colspan="6" class="cd-empty">Không có UNC đã duyệt.</td></tr>'}</tbody></table></div>
        <div class="edb-pager"><span>${d.uncCount} phiếu • Trang ${d.uncPage}/${d.uncTotalPages}</span><span><button type="button" data-trang-unc="${d.uncPage - 1}" ${d.uncPage <= 1 ? 'disabled' : ''}>Trước</button> <button type="button" data-trang-unc="${d.uncPage + 1}" ${d.uncPage >= d.uncTotalPages ? 'disabled' : ''}>Sau</button></span></div>
        ${hienThiThanhToanDon ? `<h4>Thanh Toán từ cột Đơn hàng (chỉ NV Hi, đơn không có UNC) — ${money(d.thanhToanDonTotal)}</h4>
        <div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Mã đơn</th><th>Ngày thanh toán</th><th>Nhân viên</th><th>Số tiền</th></tr></thead>
        <tbody>${d.thanhToanDon.length ? d.thanhToanDon.map(p => `<tr><td>${esc(p.code || '—')}</td><td>${esc(p.date ? new Date(p.date).toLocaleDateString('vi-VN') : '—')}</td><td>${esc(p.employee || '—')}</td><td class="cd-positive">${money(p.amount)}</td></tr>`).join('') : '<tr><td colspan="4" class="cd-empty">Không có khoản Thanh Toán thay thế UNC.</td></tr>'}</tbody></table></div>
        <div class="edb-pager"><span>${d.thanhToanDonCount} đơn • Trang ${d.thanhToanDonPage}/${d.thanhToanDonTotalPages}</span><span><button type="button" data-trang-thanh-toan-don="${d.thanhToanDonPage - 1}" ${d.thanhToanDonPage <= 1 ? 'disabled' : ''}>Trước</button> <button type="button" data-trang-thanh-toan-don="${d.thanhToanDonPage + 1}" ${d.thanhToanDonPage >= d.thanhToanDonTotalPages ? 'disabled' : ''}>Sau</button></span></div>` : ''}
        <h4>Thanh toán trực tiếp (Thanh toán → Thanh toán Nhân Viên) — ${money(d.directTotal)}</h4>
        <div class="cd-table-scroll"><table class="cd-table"><thead><tr><th>Ngày thanh toán</th><th>Kỳ thanh toán</th><th>Nhân viên</th><th>Số tiền</th><th>Phương thức</th><th>Nội dung</th><th>Người ghi nhận</th></tr></thead>
        <tbody>${d.items.length ? d.items.map(p => `<tr><td>${esc(p.paymentDate)}</td><td>${esc(p.paymentPeriod)}</td><td>${esc(p.employee)}</td><td class="cd-positive">${money(p.amount)}</td><td>${esc(p.paymentMethod || '—')}</td><td>${esc(p.note || '—')}</td><td>${esc(p.enteredBy || p.createdBy || '—')}</td></tr>`).join('') : '<tr><td colspan="7" class="cd-empty">Không có thanh toán trực tiếp.</td></tr>'}</tbody></table></div>
        <div class="edb-pager"><span>${d.total} phiếu • Trang ${d.page}/${d.totalPages}</span><span><button type="button" data-trang-truc-tiep="${d.page - 1}" ${d.page <= 1 ? 'disabled' : ''}>Trước</button> <button type="button" data-trang-truc-tiep="${d.page + 1}" ${d.page >= d.totalPages ? 'disabled' : ''}>Sau</button></span></div>
        <p class="edb-total">Tổng đã thanh toán: <strong>${money(d.uncTotal + d.thanhToanDonTotal + d.directTotal)}</strong></p>`;
      body.querySelectorAll('[data-trang-unc]').forEach(nut => nut.addEventListener('click', () => showPayments(month, Number(nut.dataset.trangUnc), d.page, d.thanhToanDonPage)));
      body.querySelectorAll('[data-trang-truc-tiep]').forEach(nut => nut.addEventListener('click', () => showPayments(month, d.uncPage, Number(nut.dataset.trangTrucTiep), d.thanhToanDonPage)));
      body.querySelectorAll('[data-trang-thanh-toan-don]').forEach(nut => nut.addEventListener('click', () => showPayments(month, d.uncPage, d.page, Number(nut.dataset.trangThanhToanDon))));
    } catch (error) {
      body.querySelector('.edb-card').insertAdjacentHTML('beforeend', `<div class="cd-error">${esc(error.message)}</div>`);
    }
  }

  function showEdit(month) {
    const row = data.months[month - 1];
    const uncAdvance = Number(row.uncAdvance || 0);
    const giaTriKhoan = key => (key === 'advance' ? (row.manualAdvance ?? row.advance ?? 0) : (row[key] || 0));
    const nhanKhoan = (key, label) => (key === 'advance' && uncAdvance > 0 ? `${label} nhập tay` : label);
    const body = openModal(`<h3>Các khoản công ty phải trả • ${esc(data.employee)} • ${periodText(month)}</h3>
      <form class="edb-form">${FEES.map(([key, label]) => `<label>${nhanKhoan(key, label)}<input type="number" name="${key}" min="0" step="1" value="${giaTriKhoan(key)}"></label>`).join('')}
      ${uncAdvance > 0 ? `<p class="edb-hint">Đã có <strong>${money(uncAdvance)}</strong> từ UNC Tạm Ứng đã duyệt (hệ thống tự động cộng thêm).</p>` : ''}
      <p class="edb-hint">Công ty phải trả = Lương + Phí hồ sơ + Phí khác + Phí giao nhận − Tạm ứng: <strong id="edbPreview"></strong></p>
      <div class="edb-actions"><button type="button" class="edb-delete">Xóa dữ liệu tháng</button><button type="submit" class="edb-save">Lưu</button></div><div class="edb-error" hidden></div></form>`);
    const form = body.querySelector('form');
    const value = name => Number(form.elements[name].value) || 0;
    const preview = () => { body.querySelector('#edbPreview').textContent = money(value('salary') + value('dossierFee') + value('otherFee') + value('deliveryFee') - value('advance') - uncAdvance); };
    preview();
    form.addEventListener('input', preview);
    const fail = error => { const box = form.querySelector('.edb-error'); box.hidden = false; box.textContent = error.message; };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await call('khoan-phai-tra', {}, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeId: ctx.filters.employeeId, year: data.year, month, ...Object.fromEntries(FEES.map(([key]) => [key, value(key)])) }) });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
    form.querySelector('.edb-delete').addEventListener('click', async () => {
      if (!window.confirm(`Xóa các khoản phải trả ${periodText(month)} của ${data.employee}?`)) return;
      try {
        await call('khoan-phai-tra', { employeeId: ctx.filters.employeeId, year: data.year, month }, { method: 'DELETE' });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
  }

  function showDebtCharge(month) {
    const row = data.months[month - 1];
    const body = openModal(`<h3>Các khoản nhân viên phải nộp • ${esc(data.employee)} • ${periodText(month)}</h3>
      <form class="edb-form">${DEBT_CHARGES.map(([key, label]) => `<label>${label}<input type="number" name="${key}" min="0" step="1" value="${row[key] || 0}"></label>`).join('')}
      <div class="edb-actions"><button type="button" class="edb-delete">Xóa dữ liệu tháng</button><button type="submit" class="edb-save">Lưu</button></div><div class="edb-error" hidden></div></form>`);
    const form = body.querySelector('form');
    const fail = error => { const box = form.querySelector('.edb-error'); box.hidden = false; box.textContent = error.message; };
    const values = () => Object.fromEntries(DEBT_CHARGES.map(([key]) => [key, Number(form.elements[key].value) || 0]));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await call('khoan-phai-nop', {}, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeId: ctx.filters.employeeId, year: data.year, month, ...values() }) });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
    form.querySelector('.edb-delete').addEventListener('click', async () => {
      if (!window.confirm(`Xóa các khoản phải nộp ${periodText(month)} của ${data.employee}?`)) return;
      try {
        await call('khoan-phai-nop', { employeeId: ctx.filters.employeeId, year: data.year, month }, { method: 'DELETE' });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
  }

  function showOpening(month) {
    const row = data.months[month - 1];
    const body = openModal(`<h3>Điều chỉnh nợ cũ • ${esc(data.employee)} • ${periodText(month)}</h3>
      <form class="edb-form"><p class="edb-hint">Nợ cũ hệ thống tính: <strong>${money(row.baseOpening)}</strong>. Nhập số nợ cũ muốn bắt đầu kỳ mới; các tháng sau sẽ tính tiếp từ số này.</p>
      <label>Nợ cũ mới (VNĐ)<input type="number" name="target" step="1" value="${row.opening}"></label>
      <label>Ghi chú<input type="text" name="note" maxlength="300" placeholder="Ví dụ: chốt sổ dữ liệu cũ"></label>
      <div class="edb-actions"><button type="button" class="edb-delete">Bỏ điều chỉnh</button><button type="submit" class="edb-save">Lưu</button></div><div class="edb-error" hidden></div></form>`);
    const form = body.querySelector('form');
    const fail = error => { const box = form.querySelector('.edb-error'); box.hidden = false; box.textContent = error.message; };
    form.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await call('no-dau-ky', {}, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employeeId: ctx.filters.employeeId, year: data.year, month, target: Number(form.elements.target.value) || 0, note: form.elements.note.value }) });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
    form.querySelector('.edb-delete').addEventListener('click', async () => {
      try {
        await call('no-dau-ky', { employeeId: ctx.filters.employeeId, year: data.year, month }, { method: 'DELETE' });
        closeModal();
        ctx.reload();
      } catch (error) { fail(error); }
    });
  }

  function bind(container) {
    if (container.dataset.edbBound) return;
    container.dataset.edbBound = '1';
    container.addEventListener('click', event => {
      const toggle = event.target.closest('[data-table-toggle]');
      if (toggle) {
        const content = toggle.closest('.cd-card')?.querySelector('[data-table-content]');
        if (!content) return;
        content.hidden = !content.hidden;
        collapsedTables[toggle.dataset.tableToggle] = content.hidden;
        updateTableToggle(toggle, content.hidden);
        return;
      }
      const button = event.target.closest('[data-edb]');
      if (!button || !data) return;
      const month = Number(button.dataset.month);
      if (button.dataset.edb === 'orders') {
        if (!month) { openModal(`<h3>Công nợ phát sinh</h3><p>Vui lòng bấm vào số của một tháng cụ thể để xem chi tiết đơn hàng.</p>`); return; }
        showOrders(month);
      } else if (button.dataset.edb === 'payments') showPayments(month);
      else if (button.dataset.edb === 'edit') showEdit(month);
      else if (button.dataset.edb === 'debt-charge') showDebtCharge(month);
      else if (button.dataset.edb === 'opening') showOpening(month);
    });
  }

  async function render(context) {
    ctx = context;
    bind(ctx.container);
    const filters = ctx.filters;
    const result = await call('settlement', { employeeId: filters.employeeId, year: filters.year, month: filters.month });
    data = result.data;
    draw();
  }

  window.EmployeeDebtReport = { render };
})();
