(function () {
  const hienTai = new Date();
  const state = {
    year: hienTai.getFullYear(),
    month: hienTai.getMonth() + 1,
    q: '',
    page: 1,
    limit: 50,
    total: 0,
    totalPages: 1,
    items: [],
    totals: null,
    loading: false,
    error: '',
    reqId: 0,
    searchTimer: null,
    host: null,
    modalEl: null
  };

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);

  const money = v => `${Math.round(Number(v || 0)).toLocaleString('vi-VN')} đ`;
  const apiBase = () => `${window.API_BASE_URL || ''}/api/cong-no/nhan-vien`;

  function thongBao(msg, title = 'Quản Lý Lương') {
    if (typeof window.showAppToast === 'function') window.showAppToast(msg, title);
    else window.alert(`${title}: ${msg}`);
  }

  async function goiApi(path, params = {}, options = {}) {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null)).toString();
    const res = await fetch(`${apiBase()}/${path}${query ? `?${query}` : ''}`, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) throw new Error(data.message || 'Không thể xử lý yêu cầu Quản Lý Lương.');
    return data;
  }

  function closeModal() {
    state.modalEl?.remove();
    state.modalEl = null;
  }

  function openModal(html, wide = false) {
    closeModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'qll-modal-backdrop';
    backdrop.innerHTML = `<div class="qll-modal ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop || e.target.closest('[data-qll-close]')) closeModal();
    });
    document.body.appendChild(backdrop);
    state.modalEl = backdrop;
    return backdrop;
  }

  function renderShell() {
    if (!state.host) return;
    const yearOpts = [];
    for (let y = hienTai.getFullYear() + 1; y >= 2022; y--) {
      yearOpts.push(`<option value="${y}" ${y === state.year ? 'selected' : ''}>${y}</option>`);
    }
    const monthOpts = Array.from({ length: 12 }, (_, i) => i + 1)
      .map(m => `<option value="${m}" ${m === state.month ? 'selected' : ''}>Tháng ${String(m).padStart(2, '0')}</option>`)
      .join('');

    state.host.innerHTML = `
      <div class="qll-wrap">
        <div class="qll-toolbar">
          <div class="qll-filters">
            <label class="qll-filter-label">Tháng
              <select id="qllMonth" class="qll-select">${monthOpts}</select>
            </label>
            <label class="qll-filter-label">Năm
              <select id="qllYear" class="qll-select">${yearOpts.join('')}</select>
            </label>
            <input type="search" id="qllSearch" class="qll-input qll-search" maxlength="100" placeholder="Tìm tên nhân viên, bộ phận..." value="${esc(state.q)}">
            <label class="qll-filter-label">Hiển thị
              <select id="qllLimit" class="qll-select">
                <option value="20" ${state.limit === 20 ? 'selected' : ''}>20</option>
                <option value="50" ${state.limit === 50 ? 'selected' : ''}>50</option>
                <option value="100" ${state.limit === 100 ? 'selected' : ''}>100</option>
              </select>
            </label>
          </div>
          <div class="qll-actions">
            <button type="button" class="btn btn-secondary" id="qllRefreshBtn"><i class="fa-solid fa-rotate-right"></i> Làm mới</button>
            <button type="button" class="btn btn-success" id="qllExportBtn"><i class="fa-solid fa-file-excel"></i> Xuất Excel</button>
          </div>
        </div>
        <div id="qllBody"></div>
      </div>
    `;

    state.host.querySelector('#qllMonth')?.addEventListener('change', e => {
      state.month = Number(e.target.value);
      state.page = 1;
      taiDuLieu();
    });
    state.host.querySelector('#qllYear')?.addEventListener('change', e => {
      state.year = Number(e.target.value);
      state.page = 1;
      taiDuLieu();
    });
    state.host.querySelector('#qllLimit')?.addEventListener('change', e => {
      state.limit = Number(e.target.value);
      state.page = 1;
      taiDuLieu();
    });
    state.host.querySelector('#qllSearch')?.addEventListener('input', e => {
      state.q = e.target.value;
      window.clearTimeout(state.searchTimer);
      state.searchTimer = window.setTimeout(() => {
        state.page = 1;
        taiDuLieu();
      }, 350);
    });
    state.host.querySelector('#qllRefreshBtn')?.addEventListener('click', taiDuLieu);
    state.host.querySelector('#qllExportBtn')?.addEventListener('click', xuatExcel);
  }

  async function taiDuLieu() {
    const body = state.host?.querySelector('#qllBody');
    if (!body) return;
    const reqId = ++state.reqId;
    state.loading = true;
    state.error = '';
    body.innerHTML = '<div class="cd-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tổng hợp bảng lương...</div>';

    try {
      const res = await goiApi('quan-ly-luong', {
        year: state.year,
        month: state.month,
        page: state.page,
        limit: state.limit,
        q: state.q.trim()
      });
      if (reqId !== state.reqId) return;
      state.items = res.data?.items || [];
      state.totals = res.data?.totals || null;
      state.total = res.data?.meta?.total || 0;
      state.page = res.data?.meta?.page || 1;
      state.totalPages = res.data?.meta?.totalPages || 1;
    } catch (err) {
      if (reqId !== state.reqId) return;
      state.error = err.message || 'Không thể tải bảng lương.';
    } finally {
      if (reqId === state.reqId) {
        state.loading = false;
        renderBody();
      }
    }
  }

  function renderBody() {
    const body = state.host?.querySelector('#qllBody');
    if (!body) return;

    if (state.error) {
      body.innerHTML = `<div class="cd-error">${esc(state.error)}</div>`;
      return;
    }

    const t = state.totals || { luongCung: 0, phiGiaoNhan: 0, phiHoSo: 0, dienThoai: 0, tongCongNoThang: 0, tamUng: 0, conLai: 0, noDauKi: 0 };

    const revEl = document.getElementById('currentMonthRevenue');
    const cntEl = document.getElementById('totalOrdersCount');
    if (revEl) revEl.innerText = money(t.conLai);
    if (cntEl) cntEl.innerText = `${state.total} nhân viên`;

    const kpisHtml = `
      <div class="qll-kpis">
        <div class="qll-kpi">
          <span class="qll-kpi-label">Tổng Lương Cứng</span>
          <span class="qll-kpi-value">${money(t.luongCung)}</span>
          <span class="qll-kpi-sub">Theo thiết lập trong Công Cụ</span>
        </div>
        <div class="qll-kpi">
          <span class="qll-kpi-label">Tổng Phí Giao Nhận</span>
          <span class="qll-kpi-value">${money(t.phiGiaoNhan)}</span>
          <span class="qll-kpi-sub">Tổng hợp từ bảng Giao Nhận T${String(state.month).padStart(2, '0')}</span>
        </div>
        <div class="qll-kpi">
          <span class="qll-kpi-label">Tổng Công Nợ Tháng</span>
          <span class="qll-kpi-value is-warning">${money(t.tongCongNoThang)}</span>
          <span class="qll-kpi-sub">Còn nợ tháng theo Công Nợ NV</span>
        </div>
        <div class="qll-kpi">
          <span class="qll-kpi-label">Tổng Còn Lại</span>
          <span class="qll-kpi-value ${t.conLai >= 0 ? 'is-positive' : 'is-danger'}">${money(t.conLai)}</span>
          <span class="qll-kpi-sub">${state.items.length} nhân viên trên trang này</span>
        </div>
      </div>
    `;

    const rowsHtml = state.items.length
      ? state.items.map((row, idx) => {
        const conLaiCls = row.conLai > 0 ? 'is-positive' : (row.conLai < 0 ? 'is-negative' : '');
        const phiHoSoHtml = row.phiHoSo === null || row.phiHoSo === undefined ? '—' : money(row.phiHoSo);
        return `
          <tr>
            <td>
              <div class="qll-emp-name">${esc(row.employee)}</div>
              <div class="qll-emp-sub">${esc(row.department || row.phone || '--')}${row.ghiChu ? ` · ${esc(row.ghiChu)}` : ''}</div>
            </td>
            <td class="is-num">
              ${money(row.luongCung)}
              <span class="qll-tag ${row.luongCungTuThietLap ? '' : 'is-custom'}" title="${row.luongCungTuThietLap ? 'Lấy tự động từ Thiết lập lương' : 'Đã chỉnh tay cho tháng này'}">${row.luongCungTuThietLap ? 'thiết lập' : 'chỉnh tay'}</span>
            </td>
            <td class="is-num">
              ${row.soPhieuGiaoNhan > 0
                ? `<button type="button" class="qll-link-num" data-qll-gn="${idx}" title="Xem ${row.soPhieuGiaoNhan} phiếu giao nhận">${money(row.phiGiaoNhan)}</button>`
                : money(row.phiGiaoNhan)}
            </td>
            <td class="is-num">${phiHoSoHtml}</td>
            <td class="is-num">${money(row.dienThoai)}</td>
            <td class="is-num">${money(row.tongCongNoThang)}</td>
            <td class="is-num">
              ${money(row.tamUng)}${row.tamUngUnc > 0 ? ` <span class="qll-tag is-custom" title="Gồm ${money(row.tamUngUnc)} từ ${row.soPhieuTamUngUnc || 0} phiếu UNC Tạm Ứng đã duyệt${row.tamUngThuCong > 0 ? ` + ${money(row.tamUngThuCong)} nhập tay` : ''}">UNC</span>` : ''}
            </td>
            <td class="is-num qll-con-lai ${conLaiCls}">${money(row.conLai)}</td>
            <td class="is-num">${money(row.noDauKi)}</td>
            <td>
              <button type="button" class="btn btn-secondary notification-action-btn" data-qll-edit="${idx}" title="Sửa lương tháng"><i class="fa-solid fa-pen"></i></button>
            </td>
          </tr>
        `;
      }).join('')
      : '<tr><td colspan="10" style="text-align:center;padding:2rem;color:var(--text-muted);">Không có nhân viên phù hợp.</td></tr>';

    const totalRowHtml = state.items.length ? `
      <tr class="qll-total-row">
        <td>TỔNG TRANG</td>
        <td class="is-num">${money(t.luongCung)}</td>
        <td class="is-num">${money(t.phiGiaoNhan)}</td>
        <td class="is-num">${t.phiHoSo ? money(t.phiHoSo) : '—'}</td>
        <td class="is-num">${money(t.dienThoai)}</td>
        <td class="is-num">${money(t.tongCongNoThang)}</td>
        <td class="is-num">${money(t.tamUng)}</td>
        <td class="is-num qll-con-lai ${t.conLai >= 0 ? 'is-positive' : 'is-negative'}">${money(t.conLai)}</td>
        <td class="is-num">${money(t.noDauKi)}</td>
        <td></td>
      </tr>
    ` : '';

    body.innerHTML = `
      ${kpisHtml}
      <div class="qll-card" style="margin-top:14px;">
        <div class="qll-card-head">
          <h3>Bảng Lương Tháng ${String(state.month).padStart(2, '0')}/${state.year}</h3>
          <span class="qll-formula-note">Còn Lại = (Lương Cứng + Phí Giao Nhận + Phí Hồ Sơ) + Điện Thoại − Tạm Ứng − Tổng Công Nợ Tháng</span>
        </div>
        <div class="qll-table-wrap">
          <table class="qll-table">
            <thead>
              <tr>
                <th>Nhân Viên</th>
                <th class="is-num">Lương Cứng</th>
                <th class="is-num">Phí Giao Nhận</th>
                <th class="is-num">Phí Hồ Sơ</th>
                <th class="is-num">Điện Thoại</th>
                <th class="is-num">Tổng Công Nợ Tháng</th>
                <th class="is-num">Tạm Ứng</th>
                <th class="is-num">Còn Lại</th>
                <th class="is-num">Nợ Đầu Kì</th>
                <th>Thao Tác</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}${totalRowHtml}</tbody>
          </table>
        </div>
        <div class="qll-pager">
          <span>Tổng ${state.total} nhân viên · Trang ${state.page}/${state.totalPages}</span>
          <div style="display:flex;gap:6px;">
            <button type="button" class="btn btn-secondary" id="qllPrevBtn" ${state.page <= 1 ? 'disabled' : ''}>Trước</button>
            <button type="button" class="btn btn-secondary" id="qllNextBtn" ${state.page >= state.totalPages ? 'disabled' : ''}>Sau</button>
          </div>
        </div>
      </div>
    `;

    body.querySelector('#qllPrevBtn')?.addEventListener('click', () => {
      if (state.page > 1) { state.page -= 1; taiDuLieu(); }
    });
    body.querySelector('#qllNextBtn')?.addEventListener('click', () => {
      if (state.page < state.totalPages) { state.page += 1; taiDuLieu(); }
    });
    body.querySelectorAll('[data-qll-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const row = state.items[Number(btn.dataset.qllEdit)];
        if (row) moModalSua(row);
      });
    });
    body.querySelectorAll('[data-qll-gn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const row = state.items[Number(btn.dataset.qllGn)];
        if (row) moModalGiaoNhan(row);
      });
    });
  }

  function moModalSua(row) {
    const backdrop = openModal(`
      <div class="qll-modal-head">
        <h3>Chỉnh sửa lương • ${esc(row.employee)} (T${String(state.month).padStart(2, '0')}/${state.year})</h3>
        <button type="button" class="btn btn-secondary" data-qll-close aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <form id="qllEditForm">
        <div class="qll-modal-body">
          <div class="qll-form-grid">
            <div class="qll-field">
              <label for="qllLuongCung">Lương Cứng (để trống = ${money(row.luongCungMacDinh)})</label>
              <input id="qllLuongCung" type="number" min="0" step="1" class="qll-input" value="${row.luongCungTuThietLap ? '' : row.luongCung}" placeholder="Theo thiết lập: ${row.luongCungMacDinh}">
            </div>
            <div class="qll-field">
              <label for="qllPhiHoSo">Phí Hồ Sơ (để trống nếu không có)</label>
              <input id="qllPhiHoSo" type="number" min="0" step="1" class="qll-input" value="${row.phiHoSo === null || row.phiHoSo === undefined ? '' : row.phiHoSo}" placeholder="Để trống">
            </div>
            <div class="qll-field">
              <label for="qllDienThoai">Điện Thoại (+ vào lương)</label>
              <input id="qllDienThoai" type="number" min="0" step="1" class="qll-input" value="${row.dienThoai}">
            </div>
            <div class="qll-field">
              <label for="qllTamUng">Tạm Ứng nhập tay (− trừ vào lương)${row.tamUngUnc > 0 ? ` · + ${money(row.tamUngUnc)} UNC` : ''}</label>
              <input id="qllTamUng" type="number" min="0" step="1" class="qll-input" value="${row.tamUngThuCong ?? row.tamUng}">
            </div>
            <div class="qll-field is-full">
              <label for="qllGhiChu">Ghi chú</label>
              <input id="qllGhiChu" type="text" maxlength="300" class="qll-input" value="${esc(row.ghiChu || '')}" placeholder="Ghi chú tháng lương...">
            </div>
          </div>
          <div class="qll-preview" id="qllEditPreview"></div>
        </div>
        <div class="qll-modal-foot">
          <button type="button" class="btn btn-secondary" data-qll-close>Hủy</button>
          <button type="submit" class="btn btn-primary" id="qllSaveBtn"><i class="fa-solid fa-floppy-disk"></i> Lưu</button>
        </div>
      </form>
    `);

    const form = backdrop.querySelector('#qllEditForm');
    const previewEl = backdrop.querySelector('#qllEditPreview');
    const updatePreview = () => {
      const lcRaw = form.querySelector('#qllLuongCung').value.trim();
      const luongCung = lcRaw === '' ? row.luongCungMacDinh : (Number(lcRaw) || 0);
      const phiHoSo = Number(form.querySelector('#qllPhiHoSo').value || 0);
      const dienThoai = Number(form.querySelector('#qllDienThoai').value || 0);
      const tamUngThuCong = Number(form.querySelector('#qllTamUng').value || 0);
      const tamUngUnc = Number(row.tamUngUnc || 0);
      const tamUng = tamUngThuCong + tamUngUnc;
      const conLai = Math.round((luongCung + row.phiGiaoNhan + phiHoSo) + dienThoai - tamUng - row.tongCongNoThang);
      previewEl.innerHTML = `
        <div>Phí Giao Nhận: <b>${money(row.phiGiaoNhan)}</b> · Tổng Công Nợ Tháng: <b>${money(row.tongCongNoThang)}</b> · Nợ Đầu Kì: <b>${money(row.noDauKi)}</b>${tamUngUnc > 0 ? ` · UNC Tạm Ứng đã duyệt: <b>${money(tamUngUnc)}</b>` : ''}</div>
        <div>Còn Lại dự kiến: <b style="color:${conLai >= 0 ? 'var(--status-success)' : 'var(--status-danger)'}">${money(conLai)}</b></div>
      `;
    };
    updatePreview();
    form.addEventListener('input', updatePreview);

    form.addEventListener('submit', async e => {
      e.preventDefault();
      const saveBtn = form.querySelector('#qllSaveBtn');
      saveBtn.disabled = true;
      try {
        const lcRaw = form.querySelector('#qllLuongCung').value.trim();
        const hsRaw = form.querySelector('#qllPhiHoSo').value.trim();
        const tuRaw = form.querySelector('#qllTamUng').value.trim();
        const dtRaw = form.querySelector('#qllDienThoai').value.trim();
        await goiApi('quan-ly-luong', {}, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeId: row.employeeId,
            year: state.year,
            month: state.month,
            luongCung: lcRaw === '' ? null : Number(lcRaw),
            phiHoSo: hsRaw === '' ? null : Number(hsRaw),
            dienThoai: dtRaw === '' ? 0 : Number(dtRaw),
            tamUng: tuRaw === '' ? null : Number(tuRaw),
            ghiChu: form.querySelector('#qllGhiChu').value.trim()
          })
        });
        closeModal();
        thongBao(`Đã lưu bảng lương tháng ${state.month}/${state.year} của ${row.employee}.`);
        await taiDuLieu();
      } catch (err) {
        thongBao(err.message || 'Không thể lưu lương.', 'Lỗi');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  async function moModalGiaoNhan(row) {
    const backdrop = openModal(`
      <div class="qll-modal-head">
        <h3>Chi tiết Phí Giao Nhận • ${esc(row.employee)} (T${String(state.month).padStart(2, '0')}/${state.year})</h3>
        <button type="button" class="btn btn-secondary" data-qll-close aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
      </div>
      <div class="qll-modal-body" id="qllGnBody">
        <div class="cd-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải phiếu giao nhận...</div>
      </div>
      <div class="qll-modal-foot">
        <button type="button" class="btn btn-secondary" data-qll-close>Đóng</button>
      </div>
    `, true);

    const gnBody = backdrop.querySelector('#qllGnBody');
    try {
      const res = await goiApi('quan-ly-luong/giao-nhan', {
        employeeId: row.employeeId,
        year: state.year,
        month: state.month
      });
      const items = res.data?.items || [];
      if (!items.length) {
        gnBody.innerHTML = '<div class="cd-empty">Không có phiếu giao nhận nào trong tháng này.</div>';
        return;
      }
      gnBody.innerHTML = `
        <div class="qll-table-wrap">
          <table class="qll-table" style="min-width:640px;">
            <thead>
              <tr><th>Mã Phiếu</th><th>Ngày Gửi</th><th>Khách Hàng / Công Ty</th><th>Loại Công Việc</th><th>Đơn Vị</th><th class="is-num">Chi Phí</th><th>Tình Trạng</th></tr>
            </thead>
            <tbody>
              ${items.map(it => `
                <tr>
                  <td><b>${esc(it.ID || '--')}</b></td>
                  <td>${esc(it['NGÀY GỬI'] || '--')}</td>
                  <td>${esc(it['TÊN CÔNG TY'] || it['TÊN KHÁCH HÀNG'] || '--')}</td>
                  <td>${esc(it['LOẠI CÔNG VIỆC'] || '--')}</td>
                  <td>${esc(it['ĐƠN VỊ CPN'] || '--')}</td>
                  <td class="is-num">${esc(it['CHI PHÍ'] || '0')}</td>
                  <td>${esc(it['TÌNH TRẠNG'] || '--')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } catch (err) {
      gnBody.innerHTML = `<div class="cd-error">${esc(err.message)}</div>`;
    }
  }

  async function xuatExcel() {
    try {
      const params = new URLSearchParams({
        year: String(state.year),
        month: String(state.month),
        ...(state.q.trim() ? { q: state.q.trim() } : {})
      });
      const res = await fetch(`${apiBase()}/quan-ly-luong/export?${params.toString()}`);
      if (!res.ok) throw new Error('Không thể xuất file Excel.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Bang_Luong_Thang_${String(state.month).padStart(2, '0')}_${state.year}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      thongBao(err.message || 'Lỗi xuất Excel.', 'Lỗi');
    }
  }

  window.QuanLyLuong = {
    render(container) {
      state.host = container;
      renderShell();
      taiDuLieu();
    },
    destroy() {
      window.clearTimeout(state.searchTimer);
      closeModal();
      state.host = null;
    }
  };
})();
