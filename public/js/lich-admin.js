(function () {
  const THU_TRONG_TUAN = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

  const NHAN_DANH_MUC = {
    hop: 'Họp / Trao đổi',
    cong_viec: 'Công việc',
    khach_hang: 'Khách hàng',
    tai_chinh: 'Tài chính / Thu chi',
    ca_nhan: 'Cá nhân',
    khac: 'Khác'
  };

  const NHAN_MUC_DO = {
    binh_thuong: 'Bình thường',
    quan_trong: 'Quan trọng',
    khan_cap: 'Khẩn cấp'
  };

  const NHAN_TRANG_THAI = {
    sap_toi: 'Sắp tới',
    hoan_thanh: 'Hoàn thành',
    da_huy: 'Đã hủy'
  };

  const MOC_NHAC_TRUOC = [
    { value: -1, label: 'Không nhắc' },
    { value: 0, label: 'Đúng giờ bắt đầu' },
    { value: 5, label: 'Trước 5 phút' },
    { value: 10, label: 'Trước 10 phút' },
    { value: 15, label: 'Trước 15 phút' },
    { value: 30, label: 'Trước 30 phút' },
    { value: 60, label: 'Trước 1 giờ' },
    { value: 120, label: 'Trước 2 giờ' },
    { value: 1440, label: 'Trước 1 ngày' },
    { value: 2880, label: 'Trước 2 ngày' }
  ];

  const state = {
    cheDoXem: 'month', // 'month' | 'week' | 'list'
    ngayMoc: new Date(),
    ngayChon: new Date(),
    anThanhBen: false,
    danhSach: [],
    locDanhMuc: '',
    locTrangThai: '',
    tuKhoa: '',
    dangTai: false,
    loi: '',
    reqId: 0,
    timKiemTimer: null,
    modalEl: null,
    dangKiemTraNhac: false,
    danhSachDangSua: null
  };

  const apiBase = () => `${window.API_BASE_URL || ''}/api/lich-admin`;

  const esc = val => String(val ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[ch]);

  const pad2 = n => String(n).padStart(2, '0');

  function laAdminHienTai() {
    const u = typeof currentUser !== 'undefined' ? currentUser : window.currentUser;
    return Boolean(u && (u.isSuperAdmin || u.role?.name === 'Admin'));
  }

  function khoaNgay(date) {
    const d = new Date(date);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function dauNgay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function cuoiNgay(date) {
    const d = new Date(date);
    d.setHours(23, 59, 59, 999);
    return d;
  }

  function dauTuanThu2(date) {
    const d = dauNgay(date);
    const thu = d.getDay(); // 0 = CN, 1 = T2 ...
    const lech = thu === 0 ? -6 : 1 - thu;
    d.setDate(d.getDate() + lech);
    return d;
  }

  function dinhDangGio(date) {
    const d = new Date(date);
    return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function dinhDangNgayVn(date) {
    const d = new Date(date);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function dinhDangNgayGioInput(date) {
    if (!date) return '';
    const d = new Date(date);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  }

  function nhanNhacTruoc(phut) {
    const found = MOC_NHAC_TRUOC.find(m => m.value === Number(phut));
    return found ? found.label : `Trước ${phut} phút`;
  }

  function thongBao(noiDung, tieuDe = 'Lịch Admin') {
    if (typeof window.showAppToast === 'function') {
      window.showAppToast(noiDung, tieuDe);
    } else {
      window.alert(`${tieuDe}: ${noiDung}`);
    }
  }

  function layKhoangHienTai() {
    const moc = dauNgay(state.ngayMoc);
    if (state.cheDoXem === 'week') {
      const tu = dauTuanThu2(moc);
      const den = cuoiNgay(new Date(tu.getFullYear(), tu.getMonth(), tu.getDate() + 6));
      return { tu, den };
    }
    const dauThang = new Date(moc.getFullYear(), moc.getMonth(), 1);
    const luoiBatDau = dauTuanThu2(dauThang);
    const luoiKetThuc = cuoiNgay(new Date(luoiBatDau.getFullYear(), luoiBatDau.getMonth(), luoiBatDau.getDate() + 41));
    return { tu: luoiBatDau, den: luoiKetThuc };
  }

  function tieuDeKhoang() {
    const moc = state.ngayMoc;
    if (state.cheDoXem === 'week') {
      const { tu, den } = layKhoangHienTai();
      return `${dinhDangNgayVn(tu)} – ${dinhDangNgayVn(den)}`;
    }
    return `Tháng ${moc.getMonth() + 1} / ${moc.getFullYear()}`;
  }

  async function goiApi(duongDan, options = {}) {
    const res = await fetch(`${apiBase()}${duongDan}`, options);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.message || 'Không thể xử lý yêu cầu Lịch Admin.');
    }
    return data;
  }

  async function taiDanhSachLich() {
    const reqId = ++state.reqId;
    state.dangTai = true;
    state.loi = '';
    capNhatNoiDungBang();

    const { tu, den } = layKhoangHienTai();
    const params = new URLSearchParams({
      tuNgay: tu.toISOString(),
      denNgay: den.toISOString(),
      limit: '500'
    });
    if (state.locDanhMuc) params.set('danhMuc', state.locDanhMuc);
    if (state.locTrangThai) params.set('trangThai', state.locTrangThai);
    if (state.tuKhoa.trim()) params.set('q', state.tuKhoa.trim());

    try {
      const res = await goiApi(`/?${params.toString()}`);
      if (reqId !== state.reqId) return;
      state.danhSach = Array.isArray(res.data) ? res.data : [];
    } catch (err) {
      if (reqId !== state.reqId) return;
      state.loi = err.message || 'Không thể tải dữ liệu lịch.';
    } finally {
      if (reqId === state.reqId) {
        state.dangTai = false;
        capNhatNoiDungBang();
        renderThanhBen();
      }
    }
  }

  function suKienTrongNgay(keyNgay) {
    return state.danhSach.filter(item => {
      const batDauKey = khoaNgay(item.ngayBatDau);
      const ketThucKey = item.ngayKetThuc ? khoaNgay(item.ngayKetThuc) : batDauKey;
      return keyNgay >= batDauKey && keyNgay <= ketThucKey;
    });
  }

  function renderKhungChinh() {
    const box = document.getElementById('mainContainerBox');
    if (!box) return;
    box.classList.add('lich-admin-page-active');
    box.innerHTML = `
      <div class="la-shell" id="laShell">
        <div class="la-toolbar">
          <div class="la-toolbar-left">
            <div class="la-nav-group">
              <button type="button" class="la-btn" id="laBtnToday">Hôm nay</button>
              <button type="button" class="la-btn la-btn-icon" id="laBtnPrev" title="Kỳ trước" aria-label="Kỳ trước"><i class="fa-solid fa-chevron-left"></i></button>
              <button type="button" class="la-btn la-btn-icon" id="laBtnNext" title="Kỳ sau" aria-label="Kỳ sau"><i class="fa-solid fa-chevron-right"></i></button>
            </div>
            <h2 class="la-period-title" id="laPeriodTitle">${esc(tieuDeKhoang())}</h2>
          </div>

          <div class="la-toolbar-center">
            <div class="la-view-switch" role="tablist" aria-label="Chế độ xem lịch">
              <button type="button" class="la-view-btn ${state.cheDoXem === 'month' ? 'active' : ''}" data-view="month">Tháng</button>
              <button type="button" class="la-view-btn ${state.cheDoXem === 'week' ? 'active' : ''}" data-view="week">Tuần</button>
              <button type="button" class="la-view-btn ${state.cheDoXem === 'list' ? 'active' : ''}" data-view="list">Danh sách</button>
            </div>
          </div>

          <div class="la-toolbar-right">
            <div class="la-search-box">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input type="text" id="laSearchInput" class="la-search-input" maxlength="100" placeholder="Tìm tiêu đề, địa điểm..." value="${esc(state.tuKhoa)}">
            </div>
            <select id="laFilterDanhMuc" class="la-select" aria-label="Lọc danh mục">
              <option value="">Tất cả danh mục</option>
              ${Object.entries(NHAN_DANH_MUC).map(([k, v]) => `<option value="${k}" ${state.locDanhMuc === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
            <select id="laFilterTrangThai" class="la-select" aria-label="Lọc trạng thái">
              <option value="">Tất cả trạng thái</option>
              ${Object.entries(NHAN_TRANG_THAI).map(([k, v]) => `<option value="${k}" ${state.locTrangThai === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
            </select>
            <button type="button" class="la-btn" id="laBtnToggleSide" title="Ẩn/hiện chi tiết ngày">
              <i class="fa-solid fa-table-columns"></i><span>${state.anThanhBen ? 'Hiện chi tiết' : 'Full bảng'}</span>
            </button>
            <button type="button" class="la-btn la-btn-primary" id="laBtnCreate">
              <i class="fa-solid fa-plus"></i><span>Thêm lịch</span>
            </button>
          </div>
        </div>

        <div class="la-workspace ${state.anThanhBen ? 'is-sidebar-collapsed' : ''}" id="laWorkspace">
          <div class="la-board-card">
            <div class="la-board-meta">
              <div class="la-legend">
                ${Object.entries(NHAN_DANH_MUC).map(([k, v]) => `<span class="la-legend-item la-cat-${k}"><span class="la-dot" style="background:var(--la-cat-color)"></span>${esc(v)}</span>`).join('')}
              </div>
              <span id="laCountLabel">0 sự kiện</span>
            </div>
            <div id="laBoardContent" style="display:flex;flex-direction:column;flex:1;"></div>
          </div>

          <aside class="la-side-panel" id="laSidePanel"></aside>
        </div>
      </div>
    `;

    ganSuKienToolbar();
    capNhatNoiDungBang();
    renderThanhBen();
  }

  function ganSuKienToolbar() {
    document.getElementById('laBtnToday')?.addEventListener('click', () => {
      state.ngayMoc = new Date();
      state.ngayChon = new Date();
      document.getElementById('laPeriodTitle').textContent = tieuDeKhoang();
      taiDanhSachLich();
    });

    document.getElementById('laBtnPrev')?.addEventListener('click', () => {
      const d = new Date(state.ngayMoc);
      if (state.cheDoXem === 'week') d.setDate(d.getDate() - 7);
      else d.setMonth(d.getMonth() - 1);
      state.ngayMoc = d;
      document.getElementById('laPeriodTitle').textContent = tieuDeKhoang();
      taiDanhSachLich();
    });

    document.getElementById('laBtnNext')?.addEventListener('click', () => {
      const d = new Date(state.ngayMoc);
      if (state.cheDoXem === 'week') d.setDate(d.getDate() + 7);
      else d.setMonth(d.getMonth() + 1);
      state.ngayMoc = d;
      document.getElementById('laPeriodTitle').textContent = tieuDeKhoang();
      taiDanhSachLich();
    });

    document.querySelectorAll('.la-view-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const view = btn.dataset.view;
        if (!view || view === state.cheDoXem) return;
        state.cheDoXem = view;
        document.querySelectorAll('.la-view-btn').forEach(b => b.classList.toggle('active', b.dataset.view === view));
        document.getElementById('laPeriodTitle').textContent = tieuDeKhoang();
        taiDanhSachLich();
      });
    });

    document.getElementById('laSearchInput')?.addEventListener('input', e => {
      state.tuKhoa = e.target.value;
      window.clearTimeout(state.timKiemTimer);
      state.timKiemTimer = window.setTimeout(() => {
        taiDanhSachLich();
      }, 350);
    });

    document.getElementById('laFilterDanhMuc')?.addEventListener('change', e => {
      state.locDanhMuc = e.target.value;
      taiDanhSachLich();
    });

    document.getElementById('laFilterTrangThai')?.addEventListener('change', e => {
      state.locTrangThai = e.target.value;
      taiDanhSachLich();
    });

    document.getElementById('laBtnToggleSide')?.addEventListener('click', () => {
      state.anThanhBen = !state.anThanhBen;
      document.getElementById('laWorkspace')?.classList.toggle('is-sidebar-collapsed', state.anThanhBen);
      const span = document.querySelector('#laBtnToggleSide span');
      if (span) span.textContent = state.anThanhBen ? 'Hiện chi tiết' : 'Full bảng';
    });

    document.getElementById('laBtnCreate')?.addEventListener('click', () => {
      moModalLich(null, state.ngayChon);
    });
  }

  function capNhatNoiDungBang() {
    const content = document.getElementById('laBoardContent');
    const countLabel = document.getElementById('laCountLabel');
    if (countLabel) countLabel.textContent = `${state.danhSach.length} sự kiện`;
    if (!content) return;

    if (state.dangTai) {
      content.innerHTML = '<div class="la-empty"><i class="fa-solid fa-spinner fa-spin"></i>Đang tải bảng lịch...</div>';
      return;
    }
    if (state.loi) {
      content.innerHTML = `<div class="la-empty"><i class="fa-solid fa-triangle-exclamation"></i>${esc(state.loi)}</div>`;
      return;
    }

    if (state.cheDoXem === 'week') renderBangTuan(content);
    else if (state.cheDoXem === 'list') renderBangDanhSach(content);
    else renderBangThang(content);
  }

  function taoNutSuKien(item) {
    const gio = item.caNgay ? 'Cả ngày' : dinhDangGio(item.ngayBatDau);
    const doneClass = item.trangThai === 'hoan_thanh' ? 'is-done' : (item.trangThai === 'da_huy' ? 'is-cancelled' : '');
    const urgentClass = item.mucDo === 'khan_cap' ? 'is-urgent' : '';
    const coNhac = Number(item.nhacTruocPhut) !== -1 && item.trangThai === 'sap_toi';
    return `
      <button type="button" class="la-event-pill la-cat-${esc(item.danhMuc)} ${doneClass} ${urgentClass}" data-event-id="${esc(item._id)}" title="${esc(item.tieuDe)}">
        <span class="la-event-time">${esc(gio)}</span>
        <span class="la-event-title">${esc(item.tieuDe)}</span>
        ${coNhac ? '<i class="fa-solid fa-bell la-event-bell" aria-hidden="true"></i>' : ''}
      </button>
    `;
  }

  function renderBangThang(container) {
    const { tu } = layKhoangHienTai();
    const thangHienTai = state.ngayMoc.getMonth();
    const homNayKey = khoaNgay(new Date());
    const chonKey = khoaNgay(state.ngayChon);

    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(tu.getFullYear(), tu.getMonth(), tu.getDate() + i);
      const key = khoaNgay(d);
      const isOutside = d.getMonth() !== thangHienTai;
      const isToday = key === homNayKey;
      const isSelected = key === chonKey;
      const events = suKienTrongNgay(key);
      const hienThi = events.slice(0, 3);
      const conLai = events.length - hienThi.length;

      cells.push(`
        <div class="la-day-cell ${isOutside ? 'is-outside' : ''} ${isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}" data-day="${key}">
          <div class="la-day-head">
            <span class="la-day-num">${d.getDate()}</span>
            <button type="button" class="la-day-add" data-add-day="${key}" title="Thêm lịch ngày ${dinhDangNgayVn(d)}" aria-label="Thêm lịch ngày ${dinhDangNgayVn(d)}"><i class="fa-solid fa-plus"></i></button>
          </div>
          <div class="la-day-events">
            ${hienThi.map(taoNutSuKien).join('')}
            ${conLai > 0 ? `<button type="button" class="la-more-btn" data-more-day="${key}">+${conLai} lịch khác</button>` : ''}
          </div>
        </div>
      `);
    }

    container.innerHTML = `
      <div class="la-month-weekdays">
        ${THU_TRONG_TUAN.map((t, idx) => `<div class="la-weekday-cell ${idx >= 5 ? 'is-weekend' : ''}">${t}</div>`).join('')}
      </div>
      <div class="la-month-grid">${cells.join('')}</div>
    `;

    ganSuKienLuoi(container);
  }

  function renderBangTuan(container) {
    const { tu } = layKhoangHienTai();
    const homNayKey = khoaNgay(new Date());
    const ngayTrongTuan = Array.from({ length: 7 }, (_, i) => new Date(tu.getFullYear(), tu.getMonth(), tu.getDate() + i));
    const gioBatDau = 7;
    const gioKetThuc = 22;

    const headHtml = `
      <div class="la-week-head">
        <div class="la-week-time-label">Giờ</div>
        ${ngayTrongTuan.map((d, idx) => {
          const key = khoaNgay(d);
          return `
            <div class="la-week-head-cell ${key === homNayKey ? 'is-today' : ''}" data-day="${key}">
              <div class="la-week-head-name">${THU_TRONG_TUAN[idx]}</div>
              <div class="la-week-head-date">${d.getDate()}/${d.getMonth() + 1}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;

    const allDayHtml = `
      <div class="la-week-allday">
        <div class="la-week-time-label">Cả ngày</div>
        ${ngayTrongTuan.map(d => {
          const key = khoaNgay(d);
          const list = suKienTrongNgay(key).filter(item => item.caNgay);
          return `<div class="la-week-slot" data-add-day="${key}">${list.map(taoNutSuKien).join('')}</div>`;
        }).join('')}
      </div>
    `;

    const rows = [];
    for (let h = gioBatDau; h <= gioKetThuc; h++) {
      rows.push(`
        <div class="la-week-row">
          <div class="la-week-time-label">${pad2(h)}:00</div>
          ${ngayTrongTuan.map(d => {
            const key = khoaNgay(d);
            const list = suKienTrongNgay(key).filter(item => {
              if (item.caNgay) return false;
              const dt = new Date(item.ngayBatDau);
              const gio = dt.getHours();
              if (h === gioBatDau && gio < gioBatDau) return true;
              if (h === gioKetThuc && gio > gioKetThuc) return true;
              return gio === h;
            });
            return `<div class="la-week-slot" data-add-day="${key}" data-add-hour="${h}">${list.map(taoNutSuKien).join('')}</div>`;
          }).join('')}
        </div>
      `);
    }

    container.innerHTML = `<div class="la-week-wrap">${headHtml}${allDayHtml}${rows.join('')}</div>`;
    ganSuKienLuoi(container);
  }

  function renderBangDanhSach(container) {
    if (!state.danhSach.length) {
      container.innerHTML = '<div class="la-empty"><i class="fa-regular fa-calendar-xmark"></i>Không có lịch nào trong khoảng thời gian này.</div>';
      return;
    }

    const nhom = new Map();
    state.danhSach.forEach(item => {
      const key = khoaNgay(item.ngayBatDau);
      if (!nhom.has(key)) nhom.set(key, []);
      nhom.get(key).push(item);
    });

    const html = Array.from(nhom.entries()).map(([key, items]) => {
      const d = new Date(`${key}T00:00:00`);
      return `
        <div class="la-list-group">
          <div class="la-list-group-head">
            <span>${dinhDangNgayVn(d)}</span>
            <span>${items.length} sự kiện</span>
          </div>
          ${items.map(item => {
            const timeText = item.caNgay
              ? 'Cả ngày'
              : `${dinhDangGio(item.ngayBatDau)}${item.ngayKetThuc ? ` – ${dinhDangGio(item.ngayKetThuc)}` : ''}`;
            const statusClass = item.trangThai === 'hoan_thanh' ? 'is-done' : (item.trangThai === 'da_huy' ? 'is-cancelled' : '');
            return `
              <div class="la-list-row">
                <div class="la-list-time">${esc(timeText)}</div>
                <div>
                  <div class="la-list-title ${statusClass}">${esc(item.tieuDe)}</div>
                  <div class="la-list-meta">
                    <span class="la-badge la-badge-cat la-cat-${esc(item.danhMuc)}">${esc(NHAN_DANH_MUC[item.danhMuc] || item.danhMuc)}</span>
                    <span><i class="fa-solid fa-bell"></i> ${esc(nhanNhacTruoc(item.nhacTruocPhut))}</span>
                    ${item.diaDiem ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(item.diaDiem)}</span>` : ''}
                    <span>${esc(NHAN_TRANG_THAI[item.trangThai] || item.trangThai)}</span>
                  </div>
                </div>
                <div class="la-list-actions">
                  ${item.trangThai === 'sap_toi' ? `<button type="button" class="la-mini-btn" data-done-id="${esc(item._id)}"><i class="fa-solid fa-check"></i> Xong</button>` : ''}
                  <button type="button" class="la-mini-btn" data-edit-id="${esc(item._id)}"><i class="fa-solid fa-pen"></i> Sửa</button>
                  <button type="button" class="la-mini-btn is-danger" data-delete-id="${esc(item._id)}"><i class="fa-solid fa-trash"></i></button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }).join('');

    container.innerHTML = `<div class="la-list-wrap">${html}</div>`;
    ganSuKienLuoi(container);
  }

  function ganSuKienLuoi(container) {
    container.querySelectorAll('[data-event-id]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const item = state.danhSach.find(x => String(x._id) === btn.dataset.eventId);
        if (item) moModalLich(item);
      });
    });

    container.querySelectorAll('[data-add-day]').forEach(el => {
      el.addEventListener('click', e => {
        if (e.target.closest('[data-event-id]')) return;
        e.stopPropagation();
        const ngay = new Date(`${el.dataset.addDay}T09:00:00`);
        if (el.dataset.addHour) ngay.setHours(Number(el.dataset.addHour), 0, 0, 0);
        state.ngayChon = new Date(ngay);
        if (el.tagName === 'BUTTON' || el.classList.contains('la-week-slot')) {
          moModalLich(null, ngay);
        }
      });
    });

    container.querySelectorAll('[data-day]').forEach(cell => {
      cell.addEventListener('click', e => {
        if (e.target.closest('[data-event-id],[data-add-day],[data-more-day]')) return;
        state.ngayChon = new Date(`${cell.dataset.day}T09:00:00`);
        container.querySelectorAll('.la-day-cell').forEach(c => c.classList.toggle('is-selected', c.dataset.day === cell.dataset.day));
        if (state.anThanhBen) {
          state.anThanhBen = false;
          document.getElementById('laWorkspace')?.classList.remove('is-sidebar-collapsed');
          const span = document.querySelector('#laBtnToggleSide span');
          if (span) span.textContent = 'Full bảng';
        }
        renderThanhBen();
      });

      cell.addEventListener('dblclick', e => {
        if (e.target.closest('[data-event-id]')) return;
        const ngay = new Date(`${cell.dataset.day}T09:00:00`);
        moModalLich(null, ngay);
      });
    });

    container.querySelectorAll('[data-more-day]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        state.ngayChon = new Date(`${btn.dataset.moreDay}T09:00:00`);
        state.anThanhBen = false;
        document.getElementById('laWorkspace')?.classList.remove('is-sidebar-collapsed');
        const span = document.querySelector('#laBtnToggleSide span');
        if (span) span.textContent = 'Full bảng';
        renderThanhBen();
      });
    });

    container.querySelectorAll('[data-edit-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = state.danhSach.find(x => String(x._id) === btn.dataset.editId);
        if (item) moModalLich(item);
      });
    });

    container.querySelectorAll('[data-done-id]').forEach(btn => {
      btn.addEventListener('click', () => capNhatTrangThaiNhanh(btn.dataset.doneId, 'hoan_thanh'));
    });

    container.querySelectorAll('[data-delete-id]').forEach(btn => {
      btn.addEventListener('click', () => xoaLich(btn.dataset.deleteId));
    });
  }

  function renderThanhBen() {
    const side = document.getElementById('laSidePanel');
    if (!side) return;
    const key = khoaNgay(state.ngayChon);
    const items = suKienTrongNgay(key);

    side.innerHTML = `
      <div class="la-side-head">
        <div>
          <div class="la-side-date">Ngày ${dinhDangNgayVn(state.ngayChon)}</div>
          <div class="la-side-sub">${items.length} lịch trong ngày</div>
        </div>
        <button type="button" class="la-mini-btn" id="laSideAddBtn"><i class="fa-solid fa-plus"></i> Thêm</button>
      </div>
      <div class="la-side-list">
        ${items.length ? items.map(item => {
          const timeText = item.caNgay
            ? 'Cả ngày'
            : `${dinhDangGio(item.ngayBatDau)}${item.ngayKetThuc ? ` – ${dinhDangGio(item.ngayKetThuc)}` : ''}`;
          const statusClass = item.trangThai === 'hoan_thanh' ? 'is-done' : (item.trangThai === 'da_huy' ? 'is-cancelled' : '');
          return `
            <div class="la-side-card la-cat-${esc(item.danhMuc)}">
              <div class="la-side-card-top">
                <div class="la-side-card-title ${statusClass}">${esc(item.tieuDe)}</div>
                <span class="la-badge la-badge-cat">${esc(NHAN_DANH_MUC[item.danhMuc] || item.danhMuc)}</span>
              </div>
              <div class="la-side-card-meta">
                <span><i class="fa-regular fa-clock"></i> ${esc(timeText)} · ${esc(NHAN_TRANG_THAI[item.trangThai] || item.trangThai)}</span>
                <span><i class="fa-solid fa-bell"></i> ${esc(nhanNhacTruoc(item.nhacTruocPhut))}</span>
                ${item.diaDiem ? `<span><i class="fa-solid fa-location-dot"></i> ${esc(item.diaDiem)}</span>` : ''}
                ${item.moTa ? `<span>${esc(item.moTa)}</span>` : ''}
              </div>
              <div class="la-side-card-actions">
                ${item.trangThai === 'sap_toi' ? `<button type="button" class="la-mini-btn" data-side-done="${esc(item._id)}"><i class="fa-solid fa-check"></i> Hoàn thành</button>` : ''}
                <button type="button" class="la-mini-btn" data-side-edit="${esc(item._id)}"><i class="fa-solid fa-pen"></i> Sửa</button>
                <button type="button" class="la-mini-btn is-danger" data-side-del="${esc(item._id)}"><i class="fa-solid fa-trash"></i> Xóa</button>
              </div>
            </div>
          `;
        }).join('') : '<div class="la-empty"><i class="fa-regular fa-calendar"></i>Chưa có lịch trong ngày này.</div>'}
      </div>
    `;

    document.getElementById('laSideAddBtn')?.addEventListener('click', () => moModalLich(null, state.ngayChon));
    side.querySelectorAll('[data-side-edit]').forEach(btn => {
      btn.addEventListener('click', () => {
        const item = state.danhSach.find(x => String(x._id) === btn.dataset.sideEdit);
        if (item) moModalLich(item);
      });
    });
    side.querySelectorAll('[data-side-done]').forEach(btn => {
      btn.addEventListener('click', () => capNhatTrangThaiNhanh(btn.dataset.sideDone, 'hoan_thanh'));
    });
    side.querySelectorAll('[data-side-del]').forEach(btn => {
      btn.addEventListener('click', () => xoaLich(btn.dataset.sideDel));
    });
  }

  function damBaoModal() {
    if (state.modalEl && document.body.contains(state.modalEl)) return state.modalEl;
    const backdrop = document.createElement('div');
    backdrop.id = 'laModalBackdrop';
    backdrop.className = 'la-modal-backdrop';
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="la-modal" role="dialog" aria-modal="true" aria-labelledby="laModalTitle">
        <div class="la-modal-head">
          <h3 id="laModalTitle">Thêm lịch mới</h3>
          <button type="button" class="la-btn la-btn-icon" id="laModalClose" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <form id="laForm">
          <div class="la-modal-body">
            <div class="la-form-error" id="laFormError" hidden></div>
            <div class="la-form-grid">
              <div class="la-field is-full">
                <label for="laInputTieuDe">Tiêu đề lịch *</label>
                <input id="laInputTieuDe" class="la-input" maxlength="200" required placeholder="VD: Họp giao ban đầu tuần, Ký hợp đồng...">
              </div>
              <div class="la-field">
                <label for="laInputBatDau">Bắt đầu *</label>
                <input id="laInputBatDau" type="datetime-local" class="la-input" required>
              </div>
              <div class="la-field">
                <label for="laInputKetThuc">Kết thúc (tùy chọn)</label>
                <input id="laInputKetThuc" type="datetime-local" class="la-input">
              </div>
              <div class="la-field is-full">
                <label class="la-check-row">
                  <input id="laInputCaNgay" type="checkbox">
                  <span>Sự kiện cả ngày</span>
                </label>
              </div>
              <div class="la-field">
                <label for="laInputDanhMuc">Danh mục</label>
                <select id="laInputDanhMuc" class="la-select">
                  ${Object.entries(NHAN_DANH_MUC).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
                </select>
              </div>
              <div class="la-field">
                <label for="laInputMucDo">Mức độ ưu tiên</label>
                <select id="laInputMucDo" class="la-select">
                  ${Object.entries(NHAN_MUC_DO).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
                </select>
              </div>
              <div class="la-field">
                <label for="laInputNhacTruoc">Thông báo trước</label>
                <select id="laInputNhacTruoc" class="la-select">
                  ${MOC_NHAC_TRUOC.map(m => `<option value="${m.value}">${esc(m.label)}</option>`).join('')}
                </select>
              </div>
              <div class="la-field">
                <label for="laInputTrangThai">Trạng thái</label>
                <select id="laInputTrangThai" class="la-select">
                  ${Object.entries(NHAN_TRANG_THAI).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}
                </select>
              </div>
              <div class="la-field is-full">
                <div class="la-reminder-preview" id="laReminderPreview"></div>
              </div>
              <div class="la-field is-full">
                <label for="laInputDiaDiem">Địa điểm / Link họp</label>
                <input id="laInputDiaDiem" class="la-input" maxlength="300" placeholder="Phòng họp, Google Meet, địa chỉ khách hàng...">
              </div>
              <div class="la-field is-full">
                <label for="laInputMoTa">Ghi chú chi tiết</label>
                <textarea id="laInputMoTa" class="la-textarea" maxlength="3000" placeholder="Nội dung cần chuẩn bị..."></textarea>
              </div>
            </div>
          </div>
          <div class="la-modal-foot">
            <button type="button" class="la-btn la-btn-danger" id="laBtnModalDelete" hidden><i class="fa-solid fa-trash"></i> Xóa lịch</button>
            <div class="la-modal-foot-right">
              <button type="button" class="la-btn" id="laBtnModalCancel">Hủy</button>
              <button type="submit" class="la-btn la-btn-primary" id="laBtnModalSave"><i class="fa-solid fa-floppy-disk"></i> Lưu lịch</button>
            </div>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) dongModalLich();
    });
    document.getElementById('laModalClose')?.addEventListener('click', dongModalLich);
    document.getElementById('laBtnModalCancel')?.addEventListener('click', dongModalLich);
    document.getElementById('laInputBatDau')?.addEventListener('change', capNhatPreviewNhacHen);
    document.getElementById('laInputNhacTruoc')?.addEventListener('change', capNhatPreviewNhacHen);
    document.getElementById('laForm')?.addEventListener('submit', luuLichTuModal);
    document.getElementById('laBtnModalDelete')?.addEventListener('click', () => {
      if (state.danhSachDangSua?._id) xoaLich(state.danhSachDangSua._id, true);
    });

    state.modalEl = backdrop;
    return backdrop;
  }

  function capNhatPreviewNhacHen() {
    const preview = document.getElementById('laReminderPreview');
    if (!preview) return;
    const batDauVal = document.getElementById('laInputBatDau')?.value;
    const phut = Number(document.getElementById('laInputNhacTruoc')?.value ?? 15);
    if (phut === -1) {
      preview.textContent = 'Lịch này sẽ không bật thông báo nhắc hẹn.';
      return;
    }
    if (!batDauVal) {
      preview.textContent = 'Chọn thời gian bắt đầu để xem giờ báo nhắc.';
      return;
    }
    const batDau = new Date(batDauVal);
    if (Number.isNaN(batDau.getTime())) {
      preview.textContent = 'Thời gian bắt đầu chưa hợp lệ.';
      return;
    }
    const lucNhac = new Date(batDau.getTime() - phut * 60 * 1000);
    preview.textContent = `Hệ thống sẽ nhắc trước lúc ${dinhDangGio(lucNhac)} ngày ${dinhDangNgayVn(lucNhac)}.`;
  }

  function moModalLich(item = null, ngayMacDinh = null) {
    const backdrop = damBaoModal();
    state.danhSachDangSua = item || null;

    const errBox = document.getElementById('laFormError');
    if (errBox) {
      errBox.hidden = true;
      errBox.textContent = '';
    }

    document.getElementById('laModalTitle').textContent = item ? 'Chỉnh sửa lịch Admin' : 'Thêm lịch Admin mới';
    document.getElementById('laInputTieuDe').value = item?.tieuDe || '';

    const macDau = ngayMacDinh ? new Date(ngayMacDinh) : new Date();
    if (!item && macDau.getHours() === 0 && macDau.getMinutes() === 0) macDau.setHours(9, 0, 0, 0);
    document.getElementById('laInputBatDau').value = dinhDangNgayGioInput(item?.ngayBatDau || macDau);
    document.getElementById('laInputKetThuc').value = item?.ngayKetThuc ? dinhDangNgayGioInput(item.ngayKetThuc) : '';
    document.getElementById('laInputCaNgay').checked = Boolean(item?.caNgay);
    document.getElementById('laInputDanhMuc').value = item?.danhMuc || 'cong_viec';
    document.getElementById('laInputMucDo').value = item?.mucDo || 'binh_thuong';
    document.getElementById('laInputNhacTruoc').value = String(item?.nhacTruocPhut ?? 15);
    document.getElementById('laInputTrangThai').value = item?.trangThai || 'sap_toi';
    document.getElementById('laInputDiaDiem').value = item?.diaDiem || '';
    document.getElementById('laInputMoTa').value = item?.moTa || '';

    const delBtn = document.getElementById('laBtnModalDelete');
    if (delBtn) delBtn.hidden = !item;

    capNhatPreviewNhacHen();
    backdrop.hidden = false;
    document.getElementById('laInputTieuDe')?.focus();
  }

  function dongModalLich() {
    if (state.modalEl) state.modalEl.hidden = true;
    state.danhSachDangSua = null;
  }

  async function luuLichTuModal(e) {
    e.preventDefault();
    const errBox = document.getElementById('laFormError');
    const saveBtn = document.getElementById('laBtnModalSave');

    const tieuDe = document.getElementById('laInputTieuDe').value.trim();
    const batDauVal = document.getElementById('laInputBatDau').value;
    const ketThucVal = document.getElementById('laInputKetThuc').value;
    const nhacTruocPhut = Number(document.getElementById('laInputNhacTruoc').value);

    const payload = {
      tieuDe,
      ngayBatDau: batDauVal ? new Date(batDauVal).toISOString() : '',
      ngayKetThuc: ketThucVal ? new Date(ketThucVal).toISOString() : null,
      caNgay: document.getElementById('laInputCaNgay').checked,
      danhMuc: document.getElementById('laInputDanhMuc').value,
      mucDo: document.getElementById('laInputMucDo').value,
      nhacTruocPhut,
      trangThai: document.getElementById('laInputTrangThai').value,
      diaDiem: document.getElementById('laInputDiaDiem').value.trim(),
      moTa: document.getElementById('laInputMoTa').value.trim()
    };

    if (nhacTruocPhut !== -1 && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch (_) {}
    }

    saveBtn.disabled = true;
    if (errBox) errBox.hidden = true;

    try {
      const dangSua = state.danhSachDangSua;
      if (dangSua?._id) {
        await goiApi(`/${dangSua._id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        thongBao('Đã cập nhật lịch Admin.', 'Lịch Admin');
      } else {
        await goiApi('/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        thongBao('Đã thêm lịch Admin mới.', 'Lịch Admin');
      }
      dongModalLich();
      await taiDanhSachLich();
    } catch (err) {
      if (errBox) {
        errBox.textContent = err.message || 'Không thể lưu lịch.';
        errBox.hidden = false;
      }
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function capNhatTrangThaiNhanh(id, trangThai) {
    try {
      await goiApi(`/${id}/trang-thai`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai })
      });
      thongBao('Đã cập nhật trạng thái lịch.', 'Lịch Admin');
      await taiDanhSachLich();
    } catch (err) {
      thongBao(err.message || 'Không thể cập nhật trạng thái.', 'Lỗi');
    }
  }

  async function xoaLich(id, dongModal = false) {
    if (!window.confirm('Bạn có chắc muốn xóa lịch này không?')) return;
    try {
      await goiApi(`/${id}`, { method: 'DELETE' });
      if (dongModal) dongModalLich();
      thongBao('Đã xóa lịch.', 'Lịch Admin');
      await taiDanhSachLich();
    } catch (err) {
      thongBao(err.message || 'Không thể xóa lịch.', 'Lỗi');
    }
  }

  function phatAmBaoNhacLich() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.06, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch (_) {}
  }

  function hienPopupNhacLich(items) {
    if (!items.length) return;
    let stack = document.getElementById('laReminderStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'laReminderStack';
      stack.className = 'la-reminder-stack';
      document.body.appendChild(stack);
    }

    items.forEach(item => {
      const card = document.createElement('div');
      card.className = 'la-reminder-card';
      card.innerHTML = `
        <div class="la-reminder-title">
          <span><i class="fa-solid fa-bell" style="color:var(--status-warning)"></i> Nhắc lịch Admin</span>
          <button type="button" class="la-mini-btn" data-close-reminder>Đóng</button>
        </div>
        <div style="font-weight:700;color:var(--text-main);font-size:0.9rem">${esc(item.tieuDe)}</div>
        <div class="la-reminder-body">
          Bắt đầu lúc <b>${dinhDangGio(item.ngayBatDau)}</b> ngày ${dinhDangNgayVn(item.ngayBatDau)} (${esc(nhanNhacTruoc(item.nhacTruocPhut))})
          ${item.diaDiem ? `<br><i class="fa-solid fa-location-dot"></i> ${esc(item.diaDiem)}` : ''}
        </div>
        <div class="la-reminder-actions">
          <button type="button" class="la-mini-btn" data-open-calendar><i class="fa-solid fa-calendar-days"></i> Mở Lịch</button>
        </div>
      `;
      card.querySelector('[data-close-reminder]')?.addEventListener('click', () => card.remove());
      card.querySelector('[data-open-calendar]')?.addEventListener('click', () => {
        card.remove();
        if (typeof window.switchTab === 'function') window.switchTab('lich-admin');
      });
      stack.appendChild(card);
    });
  }

  window.kiemTraNhacHenLichAdmin = async function () {
    if (!laAdminHienTai() || state.dangKiemTraNhac) return;
    state.dangKiemTraNhac = true;
    try {
      const res = await goiApi('/nhac-hen/kiem-tra', { method: 'POST' });
      const items = Array.isArray(res.data) ? res.data : [];
      if (!items.length) return;

      phatAmBaoNhacLich();
      hienPopupNhacLich(items);

      if ('Notification' in window && Notification.permission === 'granted') {
        items.forEach(item => {
          try {
            const tb = new Notification(`Nhắc lịch: ${item.tieuDe}`, {
              body: `Lúc ${dinhDangGio(item.ngayBatDau)} ngày ${dinhDangNgayVn(item.ngayBatDau)}${item.diaDiem ? ` · ${item.diaDiem}` : ''}`,
              tag: `lich-admin-${item._id}`
            });
            tb.onclick = () => {
              window.focus();
              if (typeof window.switchTab === 'function') window.switchTab('lich-admin');
              tb.close();
            };
          } catch (_) {}
        });
      }
    } catch (_) {
      // Bỏ qua lỗi mạng tạm thời khi polling
    } finally {
      state.dangKiemTraNhac = false;
    }
  };

  window.renderLichAdmin = async function (navigationId) {
    if (!laAdminHienTai()) return;
    renderKhungChinh();
    await taiDanhSachLich();
    if (typeof tabNavigationId !== 'undefined' && navigationId !== undefined && navigationId !== tabNavigationId) return;
  };

  window.huyTrangLichAdmin = function () {
    window.clearTimeout(state.timKiemTimer);
    dongModalLich();
  };
})();
