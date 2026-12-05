(function () {
  const hienTai = new Date(Date.now() + 7 * 60 * 60 * 1000);
  const state = {
    nam: hienTai.getUTCFullYear(),
    thang: hienTai.getUTCMonth() + 1,
    cheDoXem: 'year', // 'year' | 'month'
    subTab: 'pnl', // 'pnl' | 'ledger' | 'categories'
    hienBieuDo: true,
    anDongBangKhong: false,
    tuKhoaBang: '',
    nhomThuGon: new Set(),
    baoCao: null,
    danhMuc: [],
    soChiTiet: {
      items: [],
      page: 1,
      limit: 50,
      total: 0,
      totalPages: 1,
      hasMore: false,
      tongThu: 0,
      tongChi: 0,
      thang: '',
      loai: '',
      nhom: '',
      khoanMucId: '',
      q: ''
    },
    baoCaoReqId: 0,
    soReqId: 0,
    danhMucReqId: 0,
    timKiemTimer: null,
    modalEl: null,
    charts: []
  };

  const NHAN_NHOM = {
    THUC_THU: 'I. Thực Thu Công Ty',
    GIA_VON: 'II. Giá Vốn & Chi Phí Trực Tiếp',
    NHAN_SU: 'III.A. Chi Phí Nhân Sự',
    VAN_PHONG: 'III.B. Chi Phí Văn Phòng & Hạ Tầng',
    BAN_HANG: 'III.C. Chi Phí Bán Hàng & Marketing',
    QUAN_LY_KHAC: 'III.D. Chi Phí Quản Lý, Thuế & Tài Chính'
  };

  const MAU_NHOM_CHI = {
    GIA_VON: '#0284c7',
    NHAN_SU: '#8b5cf6',
    VAN_PHONG: '#14b8a6',
    BAN_HANG: '#f59e0b',
    QUAN_LY_KHAC: '#ec4899'
  };

  const NHAN_HINH_THUC = {
    CHUYEN_KHOAN: 'Chuyển khoản',
    TIEN_MAT: 'Tiền mặt',
    KHAC: 'Khác'
  };

  const apiBase = () => `${window.API_BASE_URL || ''}/api/loi-nhuan`;

  const esc = giaTri => String(giaTri ?? '').replace(/[&<>"']/g, kyTu => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[kyTu]);

  const dinhDangSo = giaTri => Math.round(Number(giaTri || 0)).toLocaleString('vi-VN');
  const dinhDangTien = giaTri => `${dinhDangSo(giaTri)} đ`;
  const dinhDangPhanTram = giaTri => `${Number(giaTri || 0).toFixed(1)}%`;
  const dinhDangNgay = giaTri => giaTri ? String(giaTri).slice(0, 10).split('-').reverse().join('/') : '--';
  const ngayHomNayIso = () => new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

  function layNguoiDungHienTai() {
    if (typeof currentUser !== 'undefined' && currentUser) return currentUser;
    return window.currentUser || null;
  }

  function coQuyenThaoTac(cacThaoTac = []) {
    const user = layNguoiDungHienTai();
    const role = user?.role;
    if (!role) return false;
    if (role.name === 'Admin' || user?.isSuperAdmin) return true;
    const rieng = user?.quyenLoiNhuan || 'mac_dinh';
    if (rieng === 'chan' || rieng === 'xem') return false;
    if (rieng === 'quan_ly') return true;
    if (role.accessControl?.version === 1) {
      const quyTac = role.accessControl.resources?.loiNhuanCongTy;
      if (!quyTac || quyTac.scope === 'none') return false;
      const actions = quyTac.actions || [];
      return actions.includes('full') || cacThaoTac.some(action => actions.includes(action));
    }
    const permissions = Array.isArray(role.permissions) ? role.permissions : [];
    return permissions.includes('manage_company_profit');
  }

  function coQuyenSua() {
    return coQuyenThaoTac(['create', 'edit', 'delete']);
  }

  function coQuyenCauHinh() {
    return coQuyenThaoTac(['configure']);
  }

  function thongBao(noiDung, tieuDe = 'Thông báo') {
    if (typeof window.showAppToast === 'function') {
      window.showAppToast(noiDung, tieuDe);
    } else {
      window.alert(`${tieuDe}: ${noiDung}`);
    }
  }

  async function goiApi(duongDan, options = {}) {
    const phanHoi = await fetch(`${apiBase()}${duongDan}`, options);
    const duLieu = await phanHoi.json().catch(() => ({}));
    if (!phanHoi.ok || !duLieu.success) {
      throw new Error(duLieu.message || 'Không thể xử lý yêu cầu lợi nhuận công ty.');
    }
    return duLieu.data;
  }

  function huyBieuDo() {
    while (state.charts.length) {
      const bieuDo = state.charts.pop();
      try { bieuDo.destroy(); } catch (_) { /* ignore */ }
    }
  }

  window.huyBieuDoLoiNhuan = huyBieuDo;

  function dongModal() {
    state.modalEl?.remove();
    state.modalEl = null;
  }

  function moModal(noiDungHtml, rong = false) {
    dongModal();
    const backdrop = document.createElement('div');
    backdrop.className = 'ln-modal-backdrop';
    backdrop.innerHTML = `<div class="ln-modal ${rong ? 'ln-modal-lg' : ''}" role="dialog" aria-modal="true">${noiDungHtml}</div>`;
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop) dongModal();
    });
    document.body.appendChild(backdrop);
    state.modalEl = backdrop;
    return backdrop;
  }

  function layDanhMucPhang() {
    if (state.danhMuc.length) return state.danhMuc;
    if (!state.baoCao?.cacNhom) return [];
    const ds = [];
    state.baoCao.cacNhom.forEach(nhom => {
      (nhom.khoanMuc || []).forEach(km => ds.push(km));
    });
    return ds;
  }

  function timKhoanMuc(id) {
    return layDanhMucPhang().find(item => String(item._id) === String(id)) || null;
  }

  function moTaNguonErpNgan(cauHinh = {}) {
    const thu = cauHinh.tuDongThucThuDonHang ? 'Thực thu đơn: ERP' : 'Thực thu đơn: Nhập tay';
    const ncc = cauHinh.nguonChiPhiNcc === 'GIA_VON_DON_HANG'
      ? 'Giá vốn NCC: Đơn ERP'
      : cauHinh.nguonChiPhiNcc === 'THUC_CHI_NCC'
        ? 'Giá vốn NCC: Thực chi NCC'
        : 'Giá vốn NCC: Nhập tay';
    return `${thu} · ${ncc}`;
  }

  function taoNhanBienDong(hienTaiVal, truocVal, daoChieu = false) {
    const chenh = Number(hienTaiVal || 0) - Number(truocVal || 0);
    if (!truocVal && !hienTaiVal) {
      return '<span class="ln-badge ln-badge-neutral">Chưa phát sinh</span>';
    }
    if (!truocVal) {
      return '<span class="ln-badge ln-badge-info">Mới phát sinh kỳ này</span>';
    }
    const phanTram = Math.round((chenh / Math.abs(truocVal)) * 1000) / 10;
    const tot = daoChieu ? chenh <= 0 : chenh >= 0;
    const dau = chenh > 0 ? '+' : '';
    const icon = chenh >= 0 ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
    return `<span class="ln-badge ${tot ? 'ln-badge-success' : 'ln-badge-danger'}"><i class="fa-solid ${icon}"></i> ${dau}${phanTram}% so với T${state.thang === 1 ? 12 : state.thang - 1}</span>`;
  }

  window.renderLoiNhuanCongTy = async function (navigationId) {
    const box = document.getElementById('mainContainerBox');
    if (!box) return;
    box.classList.add('loi-nhuan-page-active');
    box.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tổng hợp báo cáo lợi nhuận công ty...</span></div>';
    await taiBaoCao(navigationId);
  };

  async function taiBaoCao(navigationId = null) {
    const reqId = ++state.baoCaoReqId;
    try {
      const [baoCao, danhMuc] = await Promise.all([
        goiApi(`/bao-cao?nam=${state.nam}&thang=${state.thang}`),
        goiApi('/danh-muc')
      ]);
      if (reqId !== state.baoCaoReqId) return;
      const navHienTai = typeof tabNavigationId !== 'undefined' ? tabNavigationId : window.tabNavigationId;
      const tabHienTai = typeof currentTab !== 'undefined' ? currentTab : window.currentTab;
      if (navigationId && navHienTai !== undefined && navigationId !== navHienTai) return;
      if (tabHienTai !== undefined && tabHienTai !== 'loi-nhuan') return;
      state.baoCao = baoCao;
      state.danhMuc = danhMuc || [];
      veGiaoDienChinh();
    } catch (error) {
      if (reqId !== state.baoCaoReqId) return;
      const box = document.getElementById('mainContainerBox');
      if (box) {
        box.innerHTML = `<div class="ln-card"><div class="ln-empty"><i class="fa-solid fa-circle-exclamation ln-neg"></i><p><strong>Không thể tải trang Lợi Nhuận Công Ty</strong></p><p>${esc(error.message)}</p><button type="button" class="ln-btn ln-btn-primary" id="lnRetryBtn"><i class="fa-solid fa-rotate-right"></i> Thử lại</button></div></div>`;
        box.querySelector('#lnRetryBtn')?.addEventListener('click', () => taiBaoCao());
      }
    }
  }

  function veGiaoDienChinh() {
    const box = document.getElementById('mainContainerBox');
    if (!box || !state.baoCao) return;
    huyBieuDo();

    const sua = coQuyenSua();
    const bc = state.baoCao;
    const laThang = state.cheDoXem === 'month';
    const soLieu = laThang ? bc.tongHopThang.hienTai : bc.tongHopNam;
    const soLieuTruoc = bc.tongHopThang.thangTruoc;
    const thucThuErp = laThang ? bc.tongHopThang.hienTai.thucThuErp : bc.tongHopNam.thucThuErp;
    const thucThuKhac = Number(soLieu.thucThu || 0) - Number(thucThuErp || 0);
    const tyLeChiPhi = soLieu.thucThu ? Math.round((soLieu.tongChiPhi / soLieu.thucThu) * 1000) / 10 : 0;
    const laLai = Number(soLieu.loiNhuanThucTe || 0) >= 0;

    const pillThangHtml = Array.from({ length: 12 }, (_, idx) => {
      const t = idx + 1;
      const coPhatSinh = bc.tongHopTheoThang.thucThu[idx] > 0 || bc.tongHopTheoThang.tongChiPhi[idx] > 0;
      const dangChon = laThang && state.thang === t;
      return `<button type="button" class="ln-month-pill ${dangChon ? 'active' : ''}" data-ln-month="${t}" title="Xem chi tiết tháng ${t}/${state.nam}">T${t}${coPhatSinh ? '<span class="ln-month-dot"></span>' : ''}</button>`;
    }).join('');

    box.innerHTML = `
      <div class="ln-shell">
        <section class="ln-toolbar">
          <div class="ln-toolbar-top">
            <div class="ln-toolbar-left">
              <div class="ln-segmented" role="tablist" aria-label="Chế độ xem báo cáo">
                <button type="button" class="ln-seg-btn ${state.cheDoXem === 'month' ? 'active' : ''}" data-ln-mode="month"><i class="fa-solid fa-calendar-day"></i> Theo Tháng</button>
                <button type="button" class="ln-seg-btn ${state.cheDoXem === 'year' ? 'active' : ''}" data-ln-mode="year"><i class="fa-solid fa-calendar-days"></i> Theo Năm</button>
              </div>
              <div class="ln-year-picker">
                <button type="button" class="ln-year-btn" data-ln-year="-1" title="Năm trước"><i class="fa-solid fa-chevron-left"></i></button>
                <span class="ln-year-value ln-mono">Năm ${bc.nam}</span>
                <button type="button" class="ln-year-btn" data-ln-year="1" title="Năm sau"><i class="fa-solid fa-chevron-right"></i></button>
              </div>
              <span class="ln-source-pill" title="Cấu hình nguồn tự động từ dữ liệu ERP"><i class="fa-solid fa-link"></i> ${esc(moTaNguonErpNgan(bc.cauHinh))}</span>
            </div>
            <div class="ln-toolbar-right">
              ${sua ? `<button type="button" class="ln-btn ln-btn-primary" data-ln-action="add-tx"><i class="fa-solid fa-plus"></i> Ghi nhận Thu / Chi</button>` : ''}
              ${sua ? `<button type="button" class="ln-btn" data-ln-action="copy-fixed" title="Sao chép các khoản chi phí cố định từ tháng trước"><i class="fa-solid fa-copy"></i> Sao chép cố định</button>` : ''}
              ${coQuyenCauHinh() ? `<button type="button" class="ln-btn" data-ln-action="erp-config"><i class="fa-solid fa-sliders"></i> Nguồn ERP</button>` : ''}
              <button type="button" class="ln-btn ln-btn-success" data-ln-action="export-excel"><i class="fa-solid fa-file-excel"></i> Xuất Excel</button>
            </div>
          </div>
          <div class="ln-months-bar">
            <span class="ln-months-label">${laThang ? 'Chọn tháng xem chi tiết:' : 'Chuyển nhanh sang tháng:'}</span>
            ${pillThangHtml}
          </div>
        </section>

        <section class="ln-kpi-grid">
          <article class="ln-kpi-card" style="--ln-accent: #0284c7;">
            <div class="ln-kpi-head">
              <span class="ln-kpi-label">${laThang ? `Tổng Thực Thu T${state.thang}` : `Tổng Thực Thu Năm ${bc.nam}`}</span>
              <span class="ln-kpi-icon"><i class="fa-solid fa-sack-dollar"></i></span>
            </div>
            <div class="ln-kpi-value ln-mono">${dinhDangTien(soLieu.thucThu)}</div>
            <div class="ln-kpi-sub">
              <span>Đơn ERP: <strong class="ln-mono">${dinhDangTien(thucThuErp)}</strong> · Thu khác: <strong class="ln-mono">${dinhDangTien(thucThuKhac)}</strong></span>
              ${laThang ? taoNhanBienDong(soLieu.thucThu, soLieuTruoc.thucThu) : `<span class="ln-badge ln-badge-info">Doanh số ERP: ${dinhDangTien(bc.tongHopNam.doanhSoErp)}</span>`}
            </div>
          </article>

          <article class="ln-kpi-card" style="--ln-accent: #f59e0b;">
            <div class="ln-kpi-head">
              <span class="ln-kpi-label">${laThang ? `Tổng Chi Phí T${state.thang}` : `Tổng Chi Phí Năm ${bc.nam}`}</span>
              <span class="ln-kpi-icon"><i class="fa-solid fa-receipt"></i></span>
            </div>
            <div class="ln-kpi-value ln-mono">${dinhDangTien(soLieu.tongChiPhi)}</div>
            <div class="ln-kpi-sub">
              <span>Giá vốn: <strong class="ln-mono">${dinhDangTien(soLieu.giaVon)}</strong> · Vận hành: <strong class="ln-mono">${dinhDangTien(soLieu.chiPhiVanHanh)}</strong></span>
              <span class="ln-badge ln-badge-warning">${tyLeChiPhi}% / Thực thu</span>
            </div>
          </article>

          <article class="ln-kpi-card" style="--ln-accent: #14b8a6;">
            <div class="ln-kpi-head">
              <span class="ln-kpi-label">${laThang ? `Lợi Nhuận Gộp T${state.thang}` : `Lợi Nhuận Gộp Năm ${bc.nam}`}</span>
              <span class="ln-kpi-icon"><i class="fa-solid fa-chart-simple"></i></span>
            </div>
            <div class="ln-kpi-value ln-mono ${soLieu.loiNhuanGop >= 0 ? 'ln-pos' : 'ln-neg'}">${dinhDangTien(soLieu.loiNhuanGop)}</div>
            <div class="ln-kpi-sub">
              <span>Thực thu − Giá vốn trực tiếp</span>
              <span class="ln-badge ln-badge-info">Biên gộp: ${dinhDangPhanTram(soLieu.bienLoiNhuanGop)}</span>
            </div>
          </article>

          <article class="ln-kpi-card is-profit" style="--ln-accent: ${laLai ? '#10b981' : '#ef4444'};">
            <div class="ln-kpi-head">
              <span class="ln-kpi-label">${laThang ? `Lợi Nhuận Thực Tế T${state.thang}` : `Lợi Nhuận Thực Tế ${bc.nam}`}</span>
              <span class="ln-kpi-icon"><i class="fa-solid ${laLai ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}"></i></span>
            </div>
            <div class="ln-kpi-value ln-mono ${laLai ? 'ln-pos' : 'ln-neg'}">${dinhDangTien(soLieu.loiNhuanThucTe)}</div>
            <div class="ln-kpi-sub">
              <span>Biên LN ròng: <strong>${dinhDangPhanTram(soLieu.bienLoiNhuanRong)}</strong></span>
              ${laThang ? taoNhanBienDong(soLieu.loiNhuanThucTe, soLieuTruoc.loiNhuanThucTe) : `<span class="ln-badge ${laLai ? 'ln-badge-success' : 'ln-badge-danger'}">${laLai ? 'Có lãi' : 'Đang lỗ'}</span>`}
            </div>
          </article>
        </section>

        <section class="ln-charts-wrap" id="lnChartsWrap">
          ${veKhungBieuDo(bc)}
        </section>

        <section class="ln-subtabs-bar">
          <div class="ln-subtabs">
            <button type="button" class="ln-subtab ${state.subTab === 'pnl' ? 'active' : ''}" data-ln-subtab="pnl"><i class="fa-solid fa-table-list"></i> Báo cáo P&L theo chiều dọc</button>
            <button type="button" class="ln-subtab ${state.subTab === 'ledger' ? 'active' : ''}" data-ln-subtab="ledger"><i class="fa-solid fa-book"></i> Sổ Chi Tiết Thu – Chi</button>
            <button type="button" class="ln-subtab ${state.subTab === 'categories' ? 'active' : ''}" data-ln-subtab="categories"><i class="fa-solid fa-tags"></i> Danh Mục Khoản Mục</button>
          </div>
          <div id="lnSubtabControls" class="ln-table-controls"></div>
        </section>

        <section id="lnSubtabContent"></section>
      </div>
    `;

    ganSuKienKhungChinh(box);
    if (state.hienBieuDo) {
      veBieuDoChartJs();
    }
    veNoiDungSubTab();
  }

  function veKhungBieuDo(bc) {
    if (!state.hienBieuDo) {
      return `<div class="ln-card" style="padding: 0.65rem 1.1rem;"><div class="ln-card-head"><span class="ln-card-title"><i class="fa-solid fa-chart-column"></i> Biểu đồ xu hướng & Cơ cấu chi phí (đang thu gọn)</span><button type="button" class="ln-btn ln-btn-sm" data-ln-action="toggle-charts"><i class="fa-solid fa-chevron-down"></i> Hiện biểu đồ</button></div></div>`;
    }
    const coCau = state.cheDoXem === 'month' ? bc.coCauChiPhi.theoThang : bc.coCauChiPhi.theoNam;
    const tongChi = coCau.reduce((s, item) => s + item.soTien, 0);

    const legendHtml = coCau.map(item => {
      const mau = MAU_NHOM_CHI[item.maNhom] || '#64748b';
      return `
        <div class="ln-cost-legend-item">
          <div class="ln-cost-legend-top">
            <span class="ln-cost-legend-name"><span class="ln-color-dot" style="background:${mau}"></span>${esc(item.tenNhom)}</span>
            <span class="ln-mono"><strong>${dinhDangPhanTram(item.tyTrongChiPhi)}</strong> (${dinhDangSo(item.soTien)})</span>
          </div>
          <div class="ln-cost-bar-track"><div class="ln-cost-bar-fill" style="width:${Math.min(100, item.tyTrongChiPhi)}%;background:${mau}"></div></div>
        </div>
      `;
    }).join('');

    return `
      <div class="ln-charts-grid">
        <article class="ln-card">
          <div class="ln-card-head">
            <div>
              <div class="ln-card-title"><i class="fa-solid fa-chart-column"></i> Diễn biến Thực Thu – Chi Phí – Lợi Nhuận Năm ${bc.nam}</div>
              <div class="ln-card-subtitle">Đơn vị: VNĐ · So sánh dòng thực thu, tổng chi phí và lợi nhuận thực tế qua 12 tháng</div>
            </div>
            <button type="button" class="ln-btn ln-btn-sm" data-ln-action="toggle-charts"><i class="fa-solid fa-chevron-up"></i> Thu gọn</button>
          </div>
          <div class="ln-chart-box"><canvas id="lnTrendCanvas"></canvas></div>
        </article>
        <article class="ln-card">
          <div class="ln-card-head">
            <div>
              <div class="ln-card-title"><i class="fa-solid fa-chart-pie"></i> Cơ cấu Chi Phí ${state.cheDoXem === 'month' ? `T${state.thang}/${bc.nam}` : `Năm ${bc.nam}`}</div>
              <div class="ln-card-subtitle">Tổng chi: <strong class="ln-mono">${dinhDangTien(tongChi)}</strong></div>
            </div>
          </div>
          <div class="ln-cost-structure">
            <div class="ln-doughnut-box"><canvas id="lnCostCanvas"></canvas></div>
            <div class="ln-cost-legend">${legendHtml}</div>
          </div>
        </article>
      </div>
    `;
  }

  async function veBieuDoChartJs() {
    if (!state.baoCao) return;
    try {
      if (typeof window.ensureChartJs === 'function') {
        await window.ensureChartJs();
      }
      if (!window.Chart) return;
    } catch (_) {
      return;
    }

    const styles = getComputedStyle(document.body);
    const mauChu = styles.getPropertyValue('--text-muted').trim() || '#94a3b8';
    const mauLuoi = styles.getPropertyValue('--border-color').trim() || 'rgba(148,163,184,0.16)';
    const bc = state.baoCao;

    const trendCanvas = document.getElementById('lnTrendCanvas');
    if (trendCanvas) {
      const trendChart = new window.Chart(trendCanvas.getContext('2d'), {
        type: 'bar',
        data: {
          labels: Array.from({ length: 12 }, (_, idx) => `T${idx + 1}`),
          datasets: [
            {
              label: 'Thực Thu',
              data: bc.tongHopTheoThang.thucThu,
              backgroundColor: 'rgba(2, 132, 199, 0.78)',
              borderRadius: 6,
              order: 2
            },
            {
              label: 'Tổng Chi Phí',
              data: bc.tongHopTheoThang.tongChiPhi,
              backgroundColor: 'rgba(245, 158, 11, 0.78)',
              borderRadius: 6,
              order: 3
            },
            {
              label: 'Lợi Nhuận Thực Tế',
              type: 'line',
              data: bc.tongHopTheoThang.loiNhuanThucTe,
              borderColor: '#10b981',
              backgroundColor: 'rgba(16, 185, 129, 0.16)',
              borderWidth: 2.5,
              pointRadius: 4,
              pointBackgroundColor: bc.tongHopTheoThang.loiNhuanThucTe.map(v => v >= 0 ? '#10b981' : '#ef4444'),
              tension: 0.25,
              order: 1
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: mauChu, boxWidth: 12, font: { size: 11, weight: '600' } } },
            tooltip: {
              callbacks: {
                label: ctx => `${ctx.dataset.label}: ${dinhDangTien(ctx.raw)}`
              }
            }
          },
          scales: {
            x: { ticks: { color: mauChu }, grid: { display: false } },
            y: {
              ticks: {
                color: mauChu,
                callback: val => {
                  if (Math.abs(val) >= 1e9) return `${(val / 1e9).toFixed(1)} tỷ`;
                  if (Math.abs(val) >= 1e6) return `${(val / 1e6).toFixed(0)} tr`;
                  return dinhDangSo(val);
                }
              },
              grid: { color: mauLuoi }
            }
          }
        }
      });
      state.charts.push(trendChart);
    }

    const costCanvas = document.getElementById('lnCostCanvas');
    if (costCanvas) {
      const coCau = state.cheDoXem === 'month' ? bc.coCauChiPhi.theoThang : bc.coCauChiPhi.theoNam;
      const duLieu = coCau.map(item => item.soTien);
      const coDuLieu = duLieu.some(v => v > 0);
      const costChart = new window.Chart(costCanvas.getContext('2d'), {
        type: 'doughnut',
        data: {
          labels: coDuLieu ? coCau.map(item => item.tenNhom) : ['Chưa có chi phí'],
          datasets: [{
            data: coDuLieu ? duLieu : [1],
            backgroundColor: coDuLieu ? coCau.map(item => MAU_NHOM_CHI[item.maNhom] || '#64748b') : ['rgba(148,163,184,0.22)'],
            borderWidth: 0
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '64%',
          plugins: {
            legend: { display: false },
            tooltip: {
              enabled: coDuLieu,
              callbacks: {
                label: ctx => `${ctx.label}: ${dinhDangTien(ctx.raw)}`
              }
            }
          }
        }
      });
      state.charts.push(costChart);
    }
  }

  function ganSuKienKhungChinh(box) {
    box.querySelectorAll('[data-ln-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.getAttribute('data-ln-mode');
        if (mode === state.cheDoXem) return;
        state.cheDoXem = mode;
        veGiaoDienChinh();
      });
    });

    box.querySelectorAll('[data-ln-year]').forEach(btn => {
      btn.addEventListener('click', () => {
        const delta = Number(btn.getAttribute('data-ln-year'));
        const namMoi = Math.max(2000, Math.min(2100, state.nam + delta));
        if (namMoi === state.nam) return;
        state.nam = namMoi;
        taiBaoCao();
      });
    });

    box.querySelectorAll('[data-ln-month]').forEach(btn => {
      btn.addEventListener('click', () => {
        const thangMoi = Number(btn.getAttribute('data-ln-month'));
        state.thang = thangMoi;
        state.cheDoXem = 'month';
        taiBaoCao();
      });
    });

    box.querySelectorAll('[data-ln-subtab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.subTab = btn.getAttribute('data-ln-subtab');
        box.querySelectorAll('[data-ln-subtab]').forEach(b => b.classList.toggle('active', b === btn));
        veNoiDungSubTab();
      });
    });

    box.querySelector('[data-ln-action="add-tx"]')?.addEventListener('click', () => moFormGiaoDich());
    box.querySelector('[data-ln-action="copy-fixed"]')?.addEventListener('click', () => moSaoChepCoDinh());
    box.querySelector('[data-ln-action="erp-config"]')?.addEventListener('click', () => moCauHinhNguonErp());
    box.querySelector('[data-ln-action="export-excel"]')?.addEventListener('click', () => xuatExcel());
    box.querySelector('[data-ln-action="toggle-charts"]')?.addEventListener('click', () => {
      state.hienBieuDo = !state.hienBieuDo;
      huyBieuDo();
      const wrap = document.getElementById('lnChartsWrap');
      if (wrap && state.baoCao) {
        wrap.innerHTML = veKhungBieuDo(state.baoCao);
        wrap.querySelector('[data-ln-action="toggle-charts"]')?.addEventListener('click', () => {
          state.hienBieuDo = !state.hienBieuDo;
          veGiaoDienChinh();
        });
        if (state.hienBieuDo) veBieuDoChartJs();
      }
    });
  }

  function veNoiDungSubTab() {
    const controlsEl = document.getElementById('lnSubtabControls');
    const contentEl = document.getElementById('lnSubtabContent');
    if (!controlsEl || !contentEl) return;

    if (state.subTab === 'pnl') {
      veControlsPnl(controlsEl);
      veBangPnl(contentEl);
    } else if (state.subTab === 'ledger') {
      controlsEl.innerHTML = coQuyenSua()
        ? `<button type="button" class="ln-btn ln-btn-sm ln-btn-primary" id="lnLedgerAddBtn"><i class="fa-solid fa-plus"></i> Thêm Thu / Chi</button>`
        : '';
      controlsEl.querySelector('#lnLedgerAddBtn')?.addEventListener('click', () => moFormGiaoDich());
      veKhungSoChiTiet(contentEl);
      taiSoChiTiet(1);
    } else if (state.subTab === 'categories') {
      controlsEl.innerHTML = coQuyenSua()
        ? `<button type="button" class="ln-btn ln-btn-sm ln-btn-primary" id="lnCatAddBtn"><i class="fa-solid fa-plus"></i> Thêm khoản mục mới</button>`
        : '';
      controlsEl.querySelector('#lnCatAddBtn')?.addEventListener('click', () => moFormDanhMuc());
      veBangDanhMuc(contentEl);
    }
  }

  function veControlsPnl(controlsEl) {
    controlsEl.innerHTML = `
      <div class="ln-search-wrap">
        <i class="fa-solid fa-magnifying-glass"></i>
        <input type="text" class="ln-search-input" id="lnPnlSearch" placeholder="Tìm khoản mục..." value="${esc(state.tuKhoaBang)}">
      </div>
      <label class="ln-toggle-check">
        <input type="checkbox" id="lnHideZeroToggle" ${state.anDongBangKhong ? 'checked' : ''}>
        Ẩn dòng = 0
      </label>
      <button type="button" class="ln-btn ln-btn-sm" id="lnToggleGroupsBtn"><i class="fa-solid fa-folder-tree"></i> ${state.nhomThuGon.size ? 'Mở tất cả nhóm' : 'Thu gọn nhóm'}</button>
    `;

    controlsEl.querySelector('#lnPnlSearch')?.addEventListener('input', event => {
      state.tuKhoaBang = event.target.value;
      const contentEl = document.getElementById('lnSubtabContent');
      if (contentEl) veBangPnl(contentEl);
    });

    controlsEl.querySelector('#lnHideZeroToggle')?.addEventListener('change', event => {
      state.anDongBangKhong = Boolean(event.target.checked);
      const contentEl = document.getElementById('lnSubtabContent');
      if (contentEl) veBangPnl(contentEl);
    });

    controlsEl.querySelector('#lnToggleGroupsBtn')?.addEventListener('click', () => {
      if (state.nhomThuGon.size) {
        state.nhomThuGon.clear();
      } else {
        (state.baoCao?.cacNhom || []).forEach(n => state.nhomThuGon.add(n.maNhom));
      }
      veControlsPnl(controlsEl);
      const contentEl = document.getElementById('lnSubtabContent');
      if (contentEl) veBangPnl(contentEl);
    });
  }

  function veBangPnl(contentEl) {
    const bc = state.baoCao;
    if (!bc) return;
    const laNam = state.cheDoXem === 'year';
    const tuKhoa = state.tuKhoaBang.trim().toLowerCase();
    const thangIdx = state.thang - 1;
    const thangTruocVal = state.thang === 1 ? 12 : state.thang - 1;
    const sua = coQuyenSua();

    const hienThiSo = giaTri => {
      const so = Math.round(Number(giaTri || 0));
      return so === 0 ? '0' : dinhDangSo(so);
    };

    const taoDongPhanTram = (giaTri, mauSo) => {
      const mau = Number(mauSo || 0);
      if (!mau) return '0.0%';
      return `${(Math.round((Number(giaTri || 0) / mau) * 1000) / 10).toFixed(1)}%`;
    };

    let theadHtml = '';
    if (laNam) {
      const colsThang = Array.from({ length: 12 }, (_, idx) => {
        const laThangHienTai = idx + 1 === state.thang;
        return `<th class="ln-col-num ${laThangHienTai ? 'is-current-month' : ''}">T${idx + 1}</th>`;
      }).join('');
      theadHtml = `
        <tr>
          <th class="ln-col-name ln-sticky-left">Mã & Khoản mục (Theo chiều dọc)</th>
          ${colsThang}
          <th class="ln-col-num ln-sticky-right-total">Tổng Năm ${bc.nam}</th>
          <th class="ln-col-pct ln-sticky-right-pct">% Thực thu</th>
        </tr>
      `;
    } else {
      theadHtml = `
        <tr>
          <th class="ln-col-name ln-sticky-left">Mã & Khoản mục (Theo chiều dọc)</th>
          <th class="ln-col-num is-current-month">Tháng ${String(state.thang).padStart(2, '0')}/${bc.nam}</th>
          <th class="ln-col-num">Tháng ${String(thangTruocVal).padStart(2, '0')}</th>
          <th class="ln-col-num">Chênh lệch</th>
          <th class="ln-col-num">Lũy kế T1–T${state.thang}</th>
          <th class="ln-col-pct">% Thực thu</th>
          ${sua ? '<th class="ln-col-actions" style="width:90px;text-align:center;">Thao tác</th>' : ''}
        </tr>
      `;
    }

    const dongHtml = [];
    const tongThucThuKy = laNam ? bc.tongHopNam.thucThu : bc.tongHopThang.hienTai.thucThu;

    const veDongTongHop = (lop, ma, tieuDe, mangGiaTri, tongNamVal, giaTriThangNay, giaTriThangTruoc, giaTriLuyKe, loaiPhanTram = false) => {
      const giaTriHienTai = laNam ? tongNamVal : giaTriThangNay;
      if (laNam) {
        const oThang = mangGiaTri.map((val, idx) => {
          const isCur = idx + 1 === state.thang;
          const valStr = loaiPhanTram ? `${Number(val || 0).toFixed(1)}%` : hienThiSo(val);
          return `<td class="ln-col-num ln-mono ${isCur ? 'is-current-month' : ''}">${valStr}</td>`;
        }).join('');
        const tongStr = loaiPhanTram ? `${Number(tongNamVal || 0).toFixed(1)}%` : hienThiSo(tongNamVal);
        const pctStr = loaiPhanTram ? `${Number(tongNamVal || 0).toFixed(1)}%` : taoNhanPhanTramAnToan(tongNamVal, tongThucThuKy);
        return `
          <tr class="${lop}">
            <td class="ln-col-name ln-sticky-left"><span class="ln-group-code">${esc(ma)}</span> ${esc(tieuDe)}</td>
            ${oThang}
            <td class="ln-col-num ln-mono ln-sticky-right-total">${tongStr}</td>
            <td class="ln-col-pct ln-mono ln-sticky-right-pct">${pctStr}</td>
          </tr>
        `;
      }

      const chenh = Number(giaTriThangNay || 0) - Number(giaTriThangTruoc || 0);
      const chenhStr = loaiPhanTram
        ? `${chenh >= 0 ? '+' : ''}${chenh.toFixed(1)}%`
        : `${chenh > 0 ? '+' : ''}${hienThiSo(chenh)}`;
      const curStr = loaiPhanTram ? `${Number(giaTriThangNay || 0).toFixed(1)}%` : hienThiSo(giaTriThangNay);
      const prevStr = loaiPhanTram ? `${Number(giaTriThangTruoc || 0).toFixed(1)}%` : hienThiSo(giaTriThangTruoc);
      const ytdStr = loaiPhanTram ? `${Number(giaTriLuyKe || 0).toFixed(1)}%` : hienThiSo(giaTriLuyKe);
      const pctStr = loaiPhanTram ? `${Number(giaTriHienTai || 0).toFixed(1)}%` : taoNhanPhanTramAnToan(giaTriThangNay, tongThucThuKy);

      return `
        <tr class="${lop}">
          <td class="ln-col-name ln-sticky-left"><span class="ln-group-code">${esc(ma)}</span> ${esc(tieuDe)}</td>
          <td class="ln-col-num ln-mono is-current-month">${curStr}</td>
          <td class="ln-col-num ln-mono">${prevStr}</td>
          <td class="ln-col-num ln-mono ${chenh >= 0 ? 'ln-pos' : 'ln-neg'}">${chenhStr}</td>
          <td class="ln-col-num ln-mono">${ytdStr}</td>
          <td class="ln-col-pct ln-mono">${pctStr}</td>
          ${sua ? '<td></td>' : ''}
        </tr>
      `;
    };

    function taoNhanPhanTramAnToan(tu, mau) {
      return taoDongPhanTram(tu, mau);
    }

    bc.cacNhom.forEach(nhom => {
      const dangThuGon = state.nhomThuGon.has(nhom.maNhom);
      const khoanMucLoc = nhom.khoanMuc.filter(km => {
        if (tuKhoa) {
          const khop = km.ten.toLowerCase().includes(tuKhoa) || km.ma.toLowerCase().includes(tuKhoa) || (km.maChiTieu || '').toLowerCase().includes(tuKhoa);
          if (!khop) return false;
        }
        if (state.anDongBangKhong) {
          const giaTriKiemTra = laNam ? km.tongNam : km.giaTriTheoThang[thangIdx];
          if (giaTriKiemTra === 0) return false;
        }
        return true;
      });

      if (laNam) {
        const oNhom = nhom.tongTheoThang.map((val, idx) => `<td class="ln-col-num ln-mono ${idx + 1 === state.thang ? 'is-current-month' : ''}">${hienThiSo(val)}</td>`).join('');
        dongHtml.push(`
          <tr class="ln-row-group">
            <td class="ln-col-name ln-sticky-left">
              <button type="button" class="ln-group-toggle" data-ln-group="${nhom.maNhom}">
                <i class="fa-solid ${dangThuGon ? 'fa-chevron-right' : 'fa-chevron-down'}"></i>
                <span class="ln-group-code">${esc(nhom.kyHieu)}</span>
                <span>${esc(nhom.tenNhom)}</span>
              </button>
            </td>
            ${oNhom}
            <td class="ln-col-num ln-mono ln-sticky-right-total">${hienThiSo(nhom.tongNam)}</td>
            <td class="ln-col-pct ln-mono ln-sticky-right-pct">${taoDongPhanTram(nhom.tongNam, tongThucThuKy)}</td>
          </tr>
        `);
      } else {
        const valCur = nhom.tongTheoThang[thangIdx];
        const valPrev = thangIdx > 0 ? nhom.tongTheoThang[thangIdx - 1] : 0;
        const valYtd = nhom.tongTheoThang.slice(0, thangIdx + 1).reduce((s, v) => s + v, 0);
        const chenh = valCur - valPrev;
        dongHtml.push(`
          <tr class="ln-row-group">
            <td class="ln-col-name ln-sticky-left">
              <button type="button" class="ln-group-toggle" data-ln-group="${nhom.maNhom}">
                <i class="fa-solid ${dangThuGon ? 'fa-chevron-right' : 'fa-chevron-down'}"></i>
                <span class="ln-group-code">${esc(nhom.kyHieu)}</span>
                <span>${esc(nhom.tenNhom)}</span>
              </button>
            </td>
            <td class="ln-col-num ln-mono is-current-month">${hienThiSo(valCur)}</td>
            <td class="ln-col-num ln-mono">${thangIdx > 0 ? hienThiSo(valPrev) : '--'}</td>
            <td class="ln-col-num ln-mono ${chenh >= 0 ? 'ln-pos' : 'ln-neg'}">${thangIdx > 0 ? `${chenh > 0 ? '+' : ''}${hienThiSo(chenh)}` : '--'}</td>
            <td class="ln-col-num ln-mono">${hienThiSo(valYtd)}</td>
            <td class="ln-col-pct ln-mono">${taoDongPhanTram(valCur, tongThucThuKy)}</td>
            ${sua ? '<td></td>' : ''}
          </tr>
        `);
      }

      if (!dangThuGon || tuKhoa) {
        khoanMucLoc.forEach(km => {
          const tags = [
            km.nguonTuDong !== 'NHAP_TAY' ? '<span class="ln-tag ln-tag-erp" title="Có đồng bộ dữ liệu ERP">ERP</span>' : '',
            km.laCoDinh ? '<span class="ln-tag ln-tag-fixed" title="Chi phí cố định hàng tháng">Cố định</span>' : ''
          ].join('');

          const tenHtml = `
            <div class="ln-item-cell">
              <div class="ln-item-title-wrap" title="${esc(km.moTa || km.ten)}">
                <span class="ln-item-code ln-mono">${esc(km.maChiTieu || km.ma)}</span>
                <span class="ln-item-name">${esc(km.ten)}</span>
              </div>
              <span class="ln-item-tags">${tags}</span>
            </div>
          `;

          if (laNam) {
            const cells = km.giaTriTheoThang.map((val, idx) => {
              const t = idx + 1;
              const soPhieu = km.soPhieuTheoThang[idx] || 0;
              return `<td class="ln-col-num ln-mono ${t === state.thang ? 'is-current-month' : ''}">
                <button type="button" class="ln-cell-btn ${val === 0 ? 'is-zero' : ''}" data-ln-cell="${esc(km._id)}" data-ln-cell-month="${t}" title="Bấm để xem chi tiết hoặc ghi nhận T${t}/${bc.nam}">
                  ${soPhieu > 0 ? `<span class="ln-cell-count">${soPhieu}</span>` : ''}
                  <span>${hienThiSo(val)}</span>
                </button>
              </td>`;
            }).join('');

            dongHtml.push(`
              <tr class="ln-row-item">
                <td class="ln-col-name ln-sticky-left">${tenHtml}</td>
                ${cells}
                <td class="ln-col-num ln-mono ln-sticky-right-total"><strong>${hienThiSo(km.tongNam)}</strong></td>
                <td class="ln-col-pct ln-mono ln-sticky-right-pct">${taoDongPhanTram(km.tongNam, tongThucThuKy)}</td>
              </tr>
            `);
          } else {
            const cur = km.giaTriTheoThang[thangIdx];
            const prev = thangIdx > 0 ? km.giaTriTheoThang[thangIdx - 1] : 0;
            const ytd = km.giaTriTheoThang.slice(0, thangIdx + 1).reduce((s, v) => s + v, 0);
            const chenh = cur - prev;
            const soPhieu = km.soPhieuTheoThang[thangIdx] || 0;

            dongHtml.push(`
              <tr class="ln-row-item">
                <td class="ln-col-name ln-sticky-left">${tenHtml}</td>
                <td class="ln-col-num ln-mono is-current-month">
                  <button type="button" class="ln-cell-btn ${cur === 0 ? 'is-zero' : ''}" data-ln-cell="${esc(km._id)}" data-ln-cell-month="${state.thang}">
                    ${soPhieu > 0 ? `<span class="ln-cell-count">${soPhieu}</span>` : ''}
                    <strong>${hienThiSo(cur)}</strong>
                  </button>
                </td>
                <td class="ln-col-num ln-mono">${thangIdx > 0 ? hienThiSo(prev) : '--'}</td>
                <td class="ln-col-num ln-mono">${thangIdx > 0 ? `${chenh > 0 ? '+' : ''}${hienThiSo(chenh)}` : '--'}</td>
                <td class="ln-col-num ln-mono">${hienThiSo(ytd)}</td>
                <td class="ln-col-pct ln-mono">${taoDongPhanTram(cur, tongThucThuKy)}</td>
                ${sua ? `<td style="text-align:center;"><button type="button" class="ln-icon-action" data-ln-quick-add="${esc(km._id)}" title="Nhập nhanh cho khoản mục này"><i class="fa-solid fa-plus"></i> Nhập</button></td>` : ''}
              </tr>
            `);
          }
        });
      }

      if (nhom.maNhom === 'GIA_VON') {
        dongHtml.push(veDongTongHop(
          'ln-row-gross',
          'LN1',
          'LỢI NHUẬN GỘP (I − II)',
          bc.tongHopTheoThang.loiNhuanGop,
          bc.tongHopNam.loiNhuanGop,
          bc.tongHopThang.hienTai.loiNhuanGop,
          bc.tongHopThang.thangTruoc.loiNhuanGop,
          bc.tongHopThang.luyKeNam.loiNhuanGop
        ));
      }
    });

    dongHtml.push(veDongTongHop(
      'ln-row-opex',
      'III',
      'TỔNG CHI PHÍ VẬN HÀNH (III.A + III.B + III.C + III.D)',
      bc.tongHopTheoThang.chiPhiVanHanh,
      bc.tongHopNam.chiPhiVanHanh,
      bc.tongHopThang.hienTai.chiPhiVanHanh,
      bc.tongHopThang.thangTruoc.chiPhiVanHanh,
      bc.tongHopThang.luyKeNam.chiPhiVanHanh
    ));

    dongHtml.push(veDongTongHop(
      'ln-row-total-cost',
      'TC',
      'TỔNG CHI PHÍ CÔNG TY (II + III)',
      bc.tongHopTheoThang.tongChiPhi,
      bc.tongHopNam.tongChiPhi,
      bc.tongHopThang.hienTai.tongChiPhi,
      bc.tongHopThang.thangTruoc.tongChiPhi,
      bc.tongHopThang.luyKeNam.tongChiPhi
    ));

    const laLaiDong = (laNam ? bc.tongHopNam.loiNhuanThucTe : bc.tongHopThang.hienTai.loiNhuanThucTe) >= 0;
    dongHtml.push(veDongTongHop(
      `ln-row-net-profit ${laLaiDong ? '' : 'is-loss'}`,
      'LN',
      'LỢI NHUẬN THỰC TẾ (I − II − III)',
      bc.tongHopTheoThang.loiNhuanThucTe,
      bc.tongHopNam.loiNhuanThucTe,
      bc.tongHopThang.hienTai.loiNhuanThucTe,
      bc.tongHopThang.thangTruoc.loiNhuanThucTe,
      bc.tongHopThang.luyKeNam.loiNhuanThucTe
    ));

    dongHtml.push(veDongTongHop(
      'ln-row-margin',
      '%',
      'Biên lợi nhuận ròng (% / Thực thu)',
      bc.tongHopTheoThang.bienLoiNhuanRong,
      bc.tongHopNam.bienLoiNhuanRong,
      bc.tongHopThang.hienTai.bienLoiNhuanRong,
      bc.tongHopThang.thangTruoc.bienLoiNhuanRong,
      bc.tongHopThang.luyKeNam.bienLoiNhuanRong,
      true
    ));

    contentEl.innerHTML = `
      <div class="ln-pnl-card">
        <div class="ln-pnl-header">
          <div>
            <div class="ln-card-title"><i class="fa-solid fa-file-invoice-dollar"></i> Bảng Báo Cáo Kết Quả Hoạt Động Kinh Doanh (P&L) — ${laNam ? `Năm ${bc.nam}` : `Tháng ${String(state.thang).padStart(2, '0')}/${bc.nam}`}</div>
            <div class="ln-pnl-hint">Bấm trực tiếp vào từng ô số liệu để xem đối chiếu ERP, xem các phiếu chi tiết hoặc nhập nhanh khoản phát sinh.</div>
          </div>
        </div>
        <div class="ln-pnl-wrap">
          <table class="ln-pnl-table">
            <thead>${theadHtml}</thead>
            <tbody>${dongHtml.join('')}</tbody>
          </table>
        </div>
      </div>
    `;

    contentEl.querySelectorAll('[data-ln-group]').forEach(btn => {
      btn.addEventListener('click', () => {
        const maNhom = btn.getAttribute('data-ln-group');
        if (state.nhomThuGon.has(maNhom)) state.nhomThuGon.delete(maNhom);
        else state.nhomThuGon.add(maNhom);
        const controlsEl = document.getElementById('lnSubtabControls');
        if (controlsEl) veControlsPnl(controlsEl);
        veBangPnl(contentEl);
      });
    });

    contentEl.querySelectorAll('[data-ln-cell]').forEach(btn => {
      btn.addEventListener('click', () => {
        const kmId = btn.getAttribute('data-ln-cell');
        const thang = Number(btn.getAttribute('data-ln-cell-month'));
        moChiTietO(kmId, thang);
      });
    });

    contentEl.querySelectorAll('[data-ln-quick-add]').forEach(btn => {
      btn.addEventListener('click', () => {
        const kmId = btn.getAttribute('data-ln-quick-add');
        moFormGiaoDich(null, { khoanMucId: kmId, nam: state.nam, thang: state.thang });
      });
    });
  }

  function veKhungSoChiTiet(contentEl) {
    const danhMucOptions = layDanhMucPhang().map(km => `<option value="${esc(km._id)}" ${state.soChiTiet.khoanMucId === km._id ? 'selected' : ''}>${esc(km.ten)}</option>`).join('');
    const nhomOptions = Object.entries(NHAN_NHOM).map(([ma, ten]) => `<option value="${ma}" ${state.soChiTiet.nhom === ma ? 'selected' : ''}>${esc(ten)}</option>`).join('');
    const thangOptions = Array.from({ length: 12 }, (_, idx) => {
      const t = String(idx + 1);
      return `<option value="${t}" ${String(state.soChiTiet.thang) === t ? 'selected' : ''}>Tháng ${t}</option>`;
    }).join('');

    contentEl.innerHTML = `
      <div class="ln-pnl-card">
        <div class="ln-ledger-toolbar">
          <div class="ln-filter-group">
            <div class="ln-search-wrap">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input type="text" class="ln-search-input" id="lnLedgerSearch" placeholder="Tìm diễn giải, đối tượng, chứng từ..." value="${esc(state.soChiTiet.q)}">
            </div>
            <select class="ln-select" id="lnLedgerMonth"><option value="">Cả năm ${state.nam}</option>${thangOptions}</select>
            <select class="ln-select" id="lnLedgerType">
              <option value="">Tất cả Thu / Chi</option>
              <option value="THU" ${state.soChiTiet.loai === 'THU' ? 'selected' : ''}>Thực thu</option>
              <option value="CHI" ${state.soChiTiet.loai === 'CHI' ? 'selected' : ''}>Chi phí</option>
            </select>
            <select class="ln-select" id="lnLedgerGroup"><option value="">Tất cả nhóm</option>${nhomOptions}</select>
            <select class="ln-select" id="lnLedgerCat"><option value="">Tất cả khoản mục</option>${danhMucOptions}</select>
          </div>
          <div class="ln-ledger-summary" id="lnLedgerSummary"></div>
        </div>
        <div id="lnLedgerTableWrap"><div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải sổ thu chi...</span></div></div>
      </div>
    `;

    const napLai = () => taiSoChiTiet(1);
    contentEl.querySelector('#lnLedgerSearch')?.addEventListener('input', event => {
      state.soChiTiet.q = event.target.value;
      clearTimeout(state.timKiemTimer);
      state.timKiemTimer = setTimeout(() => taiSoChiTiet(1), 350);
    });
    contentEl.querySelector('#lnLedgerMonth')?.addEventListener('change', e => { state.soChiTiet.thang = e.target.value; napLai(); });
    contentEl.querySelector('#lnLedgerType')?.addEventListener('change', e => { state.soChiTiet.loai = e.target.value; napLai(); });
    contentEl.querySelector('#lnLedgerGroup')?.addEventListener('change', e => { state.soChiTiet.nhom = e.target.value; napLai(); });
    contentEl.querySelector('#lnLedgerCat')?.addEventListener('change', e => { state.soChiTiet.khoanMucId = e.target.value; napLai(); });
  }

  async function taiSoChiTiet(page = state.soChiTiet.page) {
    const reqId = ++state.soReqId;
    state.soChiTiet.page = page;
    const wrap = document.getElementById('lnLedgerTableWrap');
    if (wrap) wrap.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải sổ thu chi...</span></div>';

    try {
      const params = new URLSearchParams({
        nam: String(state.nam),
        page: String(page),
        limit: String(state.soChiTiet.limit)
      });
      if (state.soChiTiet.thang) params.set('thang', state.soChiTiet.thang);
      if (state.soChiTiet.loai) params.set('loai', state.soChiTiet.loai);
      if (state.soChiTiet.nhom) params.set('nhom', state.soChiTiet.nhom);
      if (state.soChiTiet.khoanMucId) params.set('khoanMucId', state.soChiTiet.khoanMucId);
      if (state.soChiTiet.q.trim()) params.set('q', state.soChiTiet.q.trim());

      const data = await goiApi(`/giao-dich?${params.toString()}`);
      if (reqId !== state.soReqId) return;
      Object.assign(state.soChiTiet, {
        items: data.items || [],
        page: data.page || 1,
        limit: data.limit || 50,
        total: data.total || 0,
        totalPages: data.totalPages || 1,
        hasMore: Boolean(data.hasMore),
        tongThu: data.tongThu || 0,
        tongChi: data.tongChi || 0
      });
      veBangSoChiTiet();
    } catch (error) {
      if (reqId !== state.soReqId) return;
      if (wrap) wrap.innerHTML = `<div class="ln-empty ln-neg">${esc(error.message)}</div>`;
    }
  }

  function veBangSoChiTiet() {
    const summaryEl = document.getElementById('lnLedgerSummary');
    const wrap = document.getElementById('lnLedgerTableWrap');
    if (!wrap) return;
    const sc = state.soChiTiet;
    const sua = coQuyenSua();

    if (summaryEl) {
      summaryEl.innerHTML = `
        <span class="ln-summary-chip ln-pos">Tổng thu nhập tay: <strong class="ln-mono">${dinhDangTien(sc.tongThu)}</strong></span>
        <span class="ln-summary-chip ln-neg">Tổng chi nhập tay: <strong class="ln-mono">${dinhDangTien(sc.tongChi)}</strong></span>
        <span class="ln-summary-chip">Tổng phiếu: <strong class="ln-mono">${dinhDangSo(sc.total)}</strong></span>
      `;
    }

    const rowsHtml = sc.items.length
      ? sc.items.map(gd => {
        const km = gd.khoanMucId && typeof gd.khoanMucId === 'object' ? gd.khoanMucId : {};
        const laThu = gd.loai === 'THU';
        return `
          <tr>
            <td class="ln-mono">${dinhDangNgay(gd.ngayPhatSinh)}</td>
            <td class="ln-mono">T${String(gd.thang).padStart(2, '0')}/${gd.nam}</td>
            <td><span class="ln-badge ${laThu ? 'ln-badge-success' : 'ln-badge-danger'}">${laThu ? 'Thực thu' : 'Chi phí'}</span></td>
            <td><strong>${esc(km.ten || gd.maKhoanMuc)}</strong><div class="ln-muted" style="font-size:0.72rem;">${esc(NHAN_NHOM[km.nhom] || '')}</div></td>
            <td>${esc(gd.dienGiai)}${gd.ghiChu ? `<div class="ln-muted" style="font-size:0.72rem;">${esc(gd.ghiChu)}</div>` : ''}</td>
            <td>${esc(gd.doiTuong || '—')}</td>
            <td>${esc(NHAN_HINH_THUC[gd.hinhThucThanhToan] || gd.hinhThucThanhToan || '')}${gd.soChungTu ? `<div class="ln-mono ln-muted" style="font-size:0.72rem;">CT: ${esc(gd.soChungTu)}</div>` : ''}</td>
            <td class="right ln-mono ${laThu ? 'ln-pos' : 'ln-neg'}"><strong>${laThu ? '+' : '−'}${dinhDangTien(gd.soTien)}</strong></td>
            ${sua ? `<td style="white-space:nowrap;">
              <button type="button" class="ln-icon-action" data-ln-edit-tx="${esc(gd._id)}" title="Sửa"><i class="fa-solid fa-pen"></i></button>
              <button type="button" class="ln-icon-action danger" data-ln-del-tx="${esc(gd._id)}" title="Xóa"><i class="fa-solid fa-trash"></i></button>
            </td>` : ''}
          </tr>
        `;
      }).join('')
      : `<tr><td colspan="${sua ? 9 : 8}" class="ln-empty">Chưa có chứng từ thu/chi thủ công nào khớp bộ lọc.</td></tr>`;

    wrap.innerHTML = `
      <div class="ln-pnl-wrap">
        <table class="ln-table-simple">
          <thead>
            <tr>
              <th>Ngày PS</th>
              <th>Kỳ</th>
              <th>Loại</th>
              <th>Khoản mục</th>
              <th>Diễn giải</th>
              <th>Đối tượng</th>
              <th>Thanh toán</th>
              <th class="right">Số tiền</th>
              ${sua ? '<th>Thao tác</th>' : ''}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="ln-pager">
        <div>Trang <strong>${sc.page}</strong> / ${sc.totalPages} · Tổng ${dinhDangSo(sc.total)} phiếu</div>
        <div class="ln-pager-actions">
          <select class="ln-select" id="lnLedgerLimit" style="height:30px;">
            ${[20, 50, 100].map(n => `<option value="${n}" ${sc.limit === n ? 'selected' : ''}>${n} dòng/trang</option>`).join('')}
          </select>
          <button type="button" class="ln-btn ln-btn-sm" id="lnLedgerPrev" ${sc.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="ln-btn ln-btn-sm" id="lnLedgerNext" ${!sc.hasMore ? 'disabled' : ''}>Sau</button>
        </div>
      </div>
    `;

    wrap.querySelector('#lnLedgerLimit')?.addEventListener('change', e => {
      state.soChiTiet.limit = Number(e.target.value) || 50;
      taiSoChiTiet(1);
    });
    wrap.querySelector('#lnLedgerPrev')?.addEventListener('click', () => {
      if (sc.page > 1) taiSoChiTiet(sc.page - 1);
    });
    wrap.querySelector('#lnLedgerNext')?.addEventListener('click', () => {
      if (sc.hasMore) taiSoChiTiet(sc.page + 1);
    });
    wrap.querySelectorAll('[data-ln-edit-tx]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-ln-edit-tx');
        const gd = sc.items.find(item => String(item._id) === String(id));
        if (gd) moFormGiaoDich(gd);
      });
    });
    wrap.querySelectorAll('[data-ln-del-tx]').forEach(btn => {
      btn.addEventListener('click', () => xoaGiaoDich(btn.getAttribute('data-ln-del-tx')));
    });
  }

  function veBangDanhMuc(contentEl) {
    const sua = coQuyenSua();
    const rowsHtml = state.danhMuc.length
      ? state.danhMuc.map(muc => `
        <tr>
          <td class="ln-mono"><strong>${esc(muc.maChiTieu || '—')}</strong></td>
          <td class="ln-mono">${esc(muc.ma)}</td>
          <td>
            <strong>${esc(muc.ten)}</strong>
            ${muc.moTa ? `<div class="ln-muted" style="font-size:0.72rem;">${esc(muc.moTa)}</div>` : ''}
          </td>
          <td>${esc(NHAN_NHOM[muc.nhom] || muc.nhom)}</td>
          <td><span class="ln-badge ${muc.loai === 'THU' ? 'ln-badge-success' : 'ln-badge-warning'}">${muc.loai === 'THU' ? 'Thực thu' : 'Chi phí'}</span></td>
          <td>${muc.laCoDinh ? '<span class="ln-tag ln-tag-fixed">Cố định</span>' : '<span class="ln-muted">Biến đổi</span>'}</td>
          <td>${muc.laHeThong ? '<span class="ln-tag ln-tag-erp">Hệ thống ERP</span>' : '<span class="ln-muted">Tùy chỉnh</span>'}</td>
          <td class="right ln-mono">${dinhDangSo(muc.soGiaoDich || 0)}</td>
          <td><span class="ln-badge ${muc.dangHoatDong !== false ? 'ln-badge-success' : 'ln-badge-neutral'}">${muc.dangHoatDong !== false ? 'Đang dùng' : 'Đang ẩn'}</span></td>
          ${sua ? `<td style="white-space:nowrap;">
            <button type="button" class="ln-icon-action" data-ln-edit-cat="${esc(muc._id)}"><i class="fa-solid fa-pen"></i> Sửa</button>
            ${!muc.laHeThong ? `<button type="button" class="ln-icon-action danger" data-ln-del-cat="${esc(muc._id)}"><i class="fa-solid fa-trash"></i></button>` : ''}
          </td>` : ''}
        </tr>
      `).join('')
      : `<tr><td colspan="${sua ? 10 : 9}" class="ln-empty">Chưa có danh mục khoản mục nào.</td></tr>`;

    contentEl.innerHTML = `
      <div class="ln-pnl-card">
        <div class="ln-pnl-header">
          <div>
            <div class="ln-card-title"><i class="fa-solid fa-tags"></i> Danh Mục Khoản Mục Thu – Chi Chuẩn Kế Toán</div>
            <div class="ln-pnl-hint">Cấu hình danh mục chi phí cố định (tiền thuê, lương, phần mềm...) để sao chép nhanh mỗi đầu tháng.</div>
          </div>
        </div>
        <div class="ln-pnl-wrap">
          <table class="ln-table-simple">
            <thead>
              <tr>
                <th>Mã CT</th>
                <th>Mã hệ thống</th>
                <th>Tên khoản mục</th>
                <th>Nhóm kế toán</th>
                <th>Loại</th>
                <th>Tính chất</th>
                <th>Nguồn</th>
                <th class="right">Số phiếu</th>
                <th>Trạng thái</th>
                ${sua ? '<th>Thao tác</th>' : ''}
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    contentEl.querySelectorAll('[data-ln-edit-cat]').forEach(btn => {
      btn.addEventListener('click', () => {
        const muc = state.danhMuc.find(item => String(item._id) === String(btn.getAttribute('data-ln-edit-cat')));
        if (muc) moFormDanhMuc(muc);
      });
    });
    contentEl.querySelectorAll('[data-ln-del-cat]').forEach(btn => {
      btn.addEventListener('click', () => xoaDanhMuc(btn.getAttribute('data-ln-del-cat')));
    });
  }

  function taoSelectKhoanMucHtml(selectedId = '') {
    const danhSach = layDanhMucPhang().filter(item => item.dangHoatDong !== false || String(item._id) === String(selectedId));
    return Object.entries(NHAN_NHOM).map(([maNhom, tenNhom]) => {
      const cacMuc = danhSach.filter(item => item.nhom === maNhom);
      if (!cacMuc.length) return '';
      const opts = cacMuc.map(item => `<option value="${esc(item._id)}" ${String(item._id) === String(selectedId) ? 'selected' : ''}>${esc(item.ten)}</option>`).join('');
      return `<optgroup label="${esc(tenNhom)}">${opts}</optgroup>`;
    }).join('');
  }

  function moFormGiaoDich(item = null, preset = {}) {
    const isEdit = Boolean(item?._id);
    const macDinhKhoanMuc = item?.khoanMucId?._id || item?.khoanMucId || preset.khoanMucId || (layDanhMucPhang().find(m => m.loai === 'CHI' && !m.laHeThong)?._id || '');
    const macDinhNgay = item?.ngayPhatSinh
      ? String(item.ngayPhatSinh).slice(0, 10)
      : `${preset.nam || state.nam}-${String(preset.thang || state.thang).padStart(2, '0')}-${String(Math.min(28, Number(ngayHomNayIso().slice(8, 10)))).padStart(2, '0')}`;
    const macDinhNam = item?.nam || preset.nam || state.nam;
    const macDinhThang = item?.thang || preset.thang || state.thang;

    const modal = moModal(`
      <div class="ln-modal-head">
        <div>
          <h3><i class="fa-solid fa-file-invoice-dollar"></i> ${isEdit ? 'Cập nhật khoản Thu / Chi' : 'Ghi nhận khoản Thu / Chi mới'}</h3>
          <p>Ghi nhận khoản thực thu ngoài đơn hàng hoặc chi phí vận hành của công ty.</p>
        </div>
        <button type="button" class="ln-modal-close" aria-label="Đóng">&times;</button>
      </div>
      <form id="lnTxForm" class="ln-form-grid">
        <label class="ln-field full">
          Khoản mục kế toán *
          <select name="khoanMucId" required>${taoSelectKhoanMucHtml(macDinhKhoanMuc)}</select>
        </label>
        <label class="ln-field">
          Số tiền (VNĐ) *
          <input name="soTien" type="number" min="1" max="100000000000000" step="1" required placeholder="Ví dụ: 15000000" value="${item?.soTien ?? ''}">
          <span class="ln-money-preview ln-mono" id="lnMoneyPreview">${item?.soTien ? dinhDangTien(item.soTien) : '0 đ'}</span>
        </label>
        <label class="ln-field">
          Ngày phát sinh *
          <input name="ngayPhatSinh" type="date" required value="${esc(macDinhNgay)}">
        </label>
        <label class="ln-field">
          Kỳ hạch toán (Tháng) *
          <select name="thang" required>
            ${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${Number(macDinhThang) === i + 1 ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}
          </select>
        </label>
        <label class="ln-field">
          Kỳ hạch toán (Năm) *
          <input name="nam" type="number" min="2000" max="2100" required value="${macDinhNam}">
        </label>
        <label class="ln-field full">
          Diễn giải chi tiết *
          <input name="dienGiai" type="text" required maxlength="250" placeholder="Ví dụ: Tiền thuê văn phòng tháng ${String(macDinhThang).padStart(2, '0')}/${macDinhNam}" value="${esc(item?.dienGiai || '')}">
        </label>
        <label class="ln-field">
          Đối tượng (NCC / Nhân viên / Chủ nhà)
          <input name="doiTuong" type="text" maxlength="120" placeholder="Ví dụ: Công ty BĐS ABC" value="${esc(item?.doiTuong || '')}">
        </label>
        <label class="ln-field">
          Hình thức thanh toán
          <select name="hinhThucThanhToan">
            <option value="CHUYEN_KHOAN" ${item?.hinhThucThanhToan === 'CHUYEN_KHOAN' ? 'selected' : ''}>Chuyển khoản ngân hàng</option>
            <option value="TIEN_MAT" ${item?.hinhThucThanhToan === 'TIEN_MAT' ? 'selected' : ''}>Tiền mặt</option>
            <option value="KHAC" ${item?.hinhThucThanhToan === 'KHAC' ? 'selected' : ''}>Khác</option>
          </select>
        </label>
        <label class="ln-field">
          Số chứng từ / Hóa đơn
          <input name="soChungTu" type="text" maxlength="60" placeholder="Ví dụ: UNC-2026-01" value="${esc(item?.soChungTu || '')}">
        </label>
        <label class="ln-field">
          Ghi chú thêm
          <input name="ghiChu" type="text" maxlength="500" value="${esc(item?.ghiChu || '')}">
        </label>
        <div class="ln-form-error full" id="lnTxError" hidden></div>
        <div class="ln-modal-actions full">
          <button type="button" class="ln-btn" data-ln-close>Hủy</button>
          <button type="submit" class="ln-btn ln-btn-primary"><i class="fa-solid fa-floppy-disk"></i> ${isEdit ? 'Lưu thay đổi' : 'Lưu khoản Thu / Chi'}</button>
        </div>
      </form>
    `);

    modal.querySelector('.ln-modal-close')?.addEventListener('click', dongModal);
    modal.querySelector('[data-ln-close]')?.addEventListener('click', dongModal);

    const form = modal.querySelector('#lnTxForm');
    const soTienInput = form.querySelector('input[name="soTien"]');
    const moneyPreview = form.querySelector('#lnMoneyPreview');
    soTienInput?.addEventListener('input', () => {
      moneyPreview.textContent = dinhDangTien(Number(soTienInput.value || 0));
    });

    const ngayInput = form.querySelector('input[name="ngayPhatSinh"]');
    ngayInput?.addEventListener('change', () => {
      if (/^\d{4}-\d{2}-\d{2}$/.test(ngayInput.value) && !isEdit) {
        form.querySelector('input[name="nam"]').value = Number(ngayInput.value.slice(0, 4));
        form.querySelector('select[name="thang"]').value = String(Number(ngayInput.value.slice(5, 7)));
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const errEl = form.querySelector('#lnTxError');
      errEl.hidden = true;
      const fd = new FormData(form);
      const payload = {
        khoanMucId: fd.get('khoanMucId'),
        soTien: Number(fd.get('soTien')),
        ngayPhatSinh: fd.get('ngayPhatSinh'),
        nam: Number(fd.get('nam')),
        thang: Number(fd.get('thang')),
        dienGiai: String(fd.get('dienGiai') || '').trim(),
        doiTuong: String(fd.get('doiTuong') || '').trim(),
        hinhThucThanhToan: fd.get('hinhThucThanhToan'),
        soChungTu: String(fd.get('soChungTu') || '').trim(),
        ghiChu: String(fd.get('ghiChu') || '').trim()
      };

      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        if (isEdit) {
          await goiApi(`/giao-dich/${item._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          thongBao('Đã cập nhật khoản thu/chi.', 'Thành công');
        } else {
          await goiApi('/giao-dich', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          thongBao('Đã ghi nhận khoản thu/chi mới.', 'Thành công');
        }
        dongModal();
        await taiBaoCao();
        if (state.subTab === 'ledger') await taiSoChiTiet();
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  async function xoaGiaoDich(id) {
    if (!window.confirm('Bạn có chắc chắn muốn xóa chứng từ thu/chi này?')) return;
    try {
      await goiApi(`/giao-dich/${id}`, { method: 'DELETE' });
      thongBao('Đã xóa khoản thu/chi.', 'Đã xóa');
      await taiBaoCao();
      if (state.subTab === 'ledger') await taiSoChiTiet();
    } catch (error) {
      thongBao(error.message, 'Lỗi xóa');
    }
  }

  async function moChiTietO(khoanMucId, thang) {
    const km = timKhoanMuc(khoanMucId);
    if (!km || !state.baoCao) return;
    const sua = coQuyenSua();
    const erpThang = state.baoCao.thamKhaoErp?.[thang - 1] || {};
    const tuDongVal = km.tuDongTheoThang?.[thang - 1] || 0;
    const nhapTayVal = km.nhapTayTheoThang?.[thang - 1] || 0;
    const tongVal = km.giaTriTheoThang?.[thang - 1] || 0;

    let erpBoxHtml = '';
    if (km.nguonTuDong === 'ERP_THUC_THU_DON') {
      erpBoxHtml = `
        <div class="ln-erp-box">
          <div class="ln-erp-stat"><span>Số đơn hàng ERP (T${thang}/${state.nam})</span><strong class="ln-mono">${dinhDangSo(erpThang.soDon || 0)} đơn</strong></div>
          <div class="ln-erp-stat"><span>Tổng doanh số (Thành tiền)</span><strong class="ln-mono">${dinhDangTien(erpThang.doanhSo || 0)}</strong></div>
          <div class="ln-erp-stat"><span>Thực thu ERP (KH Thanh Toán)</span><strong class="ln-mono ln-pos">${dinhDangTien(erpThang.thucThuDon || 0)}</strong></div>
          <div class="ln-erp-stat"><span>Công nợ khách còn lại</span><strong class="ln-mono ln-warn">${dinhDangTien(erpThang.congNoKhach || 0)}</strong></div>
          <div class="ln-erp-stat"><span>Đang cộng vào báo cáo</span><strong class="ln-mono">${dinhDangTien(tuDongVal)}</strong></div>
          <div class="ln-erp-stat"><span>Điều chỉnh nhập tay</span><strong class="ln-mono">${dinhDangTien(nhapTayVal)}</strong></div>
        </div>
      `;
    } else if (km.nguonTuDong === 'ERP_GIA_VON_NCC') {
      erpBoxHtml = `
        <div class="ln-erp-box">
          <div class="ln-erp-stat"><span>Giá vốn NCC theo đơn ERP</span><strong class="ln-mono">${dinhDangTien(erpThang.giaVonNcc || 0)}</strong></div>
          <div class="ln-erp-stat"><span>Thực chi thanh toán NCC</span><strong class="ln-mono">${dinhDangTien(erpThang.thucChiNcc || 0)}</strong></div>
          <div class="ln-erp-stat"><span>Đang tính vào báo cáo</span><strong class="ln-mono ln-neg">${dinhDangTien(tuDongVal)}</strong></div>
        </div>
      `;
    }

    const modal = moModal(`
      <div class="ln-modal-head">
        <div>
          <h3><i class="fa-solid fa-magnifying-glass-chart"></i> ${esc(km.ten)} — Tháng ${String(thang).padStart(2, '0')}/${state.nam}</h3>
          <p>Tổng cộng trong kỳ: <strong class="ln-mono">${dinhDangTien(tongVal)}</strong>${km.nguonTuDong !== 'NHAP_TAY' ? ` (ERP: ${dinhDangTien(tuDongVal)} + Điều chỉnh tay: ${dinhDangTien(nhapTayVal)})` : ''}</p>
        </div>
        <button type="button" class="ln-modal-close" aria-label="Đóng">&times;</button>
      </div>
      ${erpBoxHtml}
      <div id="lnCellListWrap"><div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải các phiếu trong kỳ...</span></div></div>
      ${sua ? `
        <form id="lnQuickCellForm" class="ln-card" style="padding:0.85rem;gap:0.65rem;">
          <div class="ln-card-title" style="font-size:0.84rem;"><i class="fa-solid fa-bolt"></i> Nhập nhanh cho ${esc(km.ten)} (T${String(thang).padStart(2, '0')}/${state.nam})</div>
          <div class="ln-form-grid">
            <label class="ln-field">Số tiền (VNĐ) *<input name="soTien" type="number" min="1" max="100000000000000" required placeholder="Nhập số tiền..."></label>
            <label class="ln-field">Ngày phát sinh *<input name="ngayPhatSinh" type="date" required value="${state.nam}-${String(thang).padStart(2, '0')}-${String(Math.min(28, Number(ngayHomNayIso().slice(8, 10)))).padStart(2, '0')}"></label>
            <label class="ln-field full">Diễn giải *<input name="dienGiai" type="text" required maxlength="250" value="${esc(`${km.ten} tháng ${String(thang).padStart(2, '0')}/${state.nam}`)}"></label>
            <label class="ln-field">Đối tượng<input name="doiTuong" type="text" maxlength="120" placeholder="NCC / Nhân viên / Bên nhận..."></label>
            <label class="ln-field">Hình thức<select name="hinhThucThanhToan"><option value="CHUYEN_KHOAN">Chuyển khoản</option><option value="TIEN_MAT">Tiền mặt</option><option value="KHAC">Khác</option></select></label>
          </div>
          <div class="ln-form-error" id="lnQuickCellErr" hidden></div>
          <div style="display:flex;justify-content:flex-end;">
            <button type="submit" class="ln-btn ln-btn-primary ln-btn-sm"><i class="fa-solid fa-plus"></i> Ghi nhận nhanh</button>
          </div>
        </form>
      ` : ''}
    `, true);

    modal.querySelector('.ln-modal-close')?.addEventListener('click', dongModal);

    async function taiPhieuTrongO() {
      const listWrap = modal.querySelector('#lnCellListWrap');
      try {
        const res = await goiApi(`/giao-dich?nam=${state.nam}&thang=${thang}&khoanMucId=${encodeURIComponent(khoanMucId)}&limit=50`);
        const items = res.items || [];
        if (!items.length) {
          listWrap.innerHTML = `<div class="ln-empty" style="padding:1rem;">Chưa có chứng từ nhập tay nào cho khoản mục này trong T${String(thang).padStart(2, '0')}/${state.nam}.</div>`;
          return;
        }
        listWrap.innerHTML = `
          <div class="ln-pnl-wrap">
            <table class="ln-table-simple">
              <thead><tr><th>Ngày</th><th>Diễn giải</th><th>Đối tượng</th><th class="right">Số tiền</th>${sua ? '<th>Thao tác</th>' : ''}</tr></thead>
              <tbody>
                ${items.map(gd => `
                  <tr>
                    <td class="ln-mono">${dinhDangNgay(gd.ngayPhatSinh)}</td>
                    <td>${esc(gd.dienGiai)}</td>
                    <td>${esc(gd.doiTuong || '—')}</td>
                    <td class="right ln-mono"><strong>${dinhDangTien(gd.soTien)}</strong></td>
                    ${sua ? `<td style="white-space:nowrap;">
                      <button type="button" class="ln-icon-action" data-cell-edit="${esc(gd._id)}"><i class="fa-solid fa-pen"></i></button>
                      <button type="button" class="ln-icon-action danger" data-cell-del="${esc(gd._id)}"><i class="fa-solid fa-trash"></i></button>
                    </td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        listWrap.querySelectorAll('[data-cell-edit]').forEach(btn => {
          btn.addEventListener('click', () => {
            const gd = items.find(i => String(i._id) === String(btn.getAttribute('data-cell-edit')));
            if (gd) moFormGiaoDich(gd);
          });
        });
        listWrap.querySelectorAll('[data-cell-del]').forEach(btn => {
          btn.addEventListener('click', async () => {
            await xoaGiaoDich(btn.getAttribute('data-cell-del'));
            if (state.modalEl) await taiPhieuTrongO();
          });
        });
      } catch (error) {
        listWrap.innerHTML = `<div class="ln-empty ln-neg">${esc(error.message)}</div>`;
      }
    }

    taiPhieuTrongO();

    modal.querySelector('#lnQuickCellForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.target;
      const errEl = form.querySelector('#lnQuickCellErr');
      errEl.hidden = true;
      const fd = new FormData(form);
      const submitBtn = form.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        await goiApi('/giao-dich', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            khoanMucId,
            nam: state.nam,
            thang,
            soTien: Number(fd.get('soTien')),
            ngayPhatSinh: fd.get('ngayPhatSinh'),
            dienGiai: String(fd.get('dienGiai') || '').trim(),
            doiTuong: String(fd.get('doiTuong') || '').trim(),
            hinhThucThanhToan: fd.get('hinhThucThanhToan')
          })
        });
        thongBao('Đã ghi nhận khoản phát sinh.', 'Thành công');
        dongModal();
        await taiBaoCao();
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  async function moSaoChepCoDinh() {
    const tuMacDinh = state.thang > 1 ? { nam: state.nam, thang: state.thang - 1 } : { nam: state.nam - 1, thang: 12 };
    const modal = moModal(`
      <div class="ln-modal-head">
        <div>
          <h3><i class="fa-solid fa-copy"></i> Sao chép Chi Phí Cố Định sang T${String(state.thang).padStart(2, '0')}/${state.nam}</h3>
          <p>Tự động lấy các khoản chi phí cố định (lương cứng, mặt bằng, điện nước, phần mềm...) từ kỳ trước.</p>
        </div>
        <button type="button" class="ln-modal-close" aria-label="Đóng">&times;</button>
      </div>
      <div class="ln-filter-group">
        <span class="ln-muted" style="font-size:0.8rem;font-weight:700;">Lấy từ kỳ:</span>
        <select class="ln-select" id="lnCopyFromMonth">
          ${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${tuMacDinh.thang === i + 1 ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}
        </select>
        <input class="ln-input" id="lnCopyFromYear" type="number" min="2000" max="2100" value="${tuMacDinh.nam}" style="width:90px;">
        <button type="button" class="ln-btn ln-btn-sm" id="lnCopyPreviewBtn"><i class="fa-solid fa-rotate"></i> Xem danh sách</button>
      </div>
      <div id="lnCopyBody"><div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang kiểm tra chi phí cố định kỳ trước...</span></div></div>
      <div class="ln-form-error" id="lnCopyErr" hidden></div>
      <div class="ln-modal-actions">
        <button type="button" class="ln-btn" data-ln-close>Đóng</button>
        <button type="button" class="ln-btn ln-btn-primary" id="lnCopyConfirmBtn" disabled><i class="fa-solid fa-check"></i> Sao chép các khoản đã chọn</button>
      </div>
    `, true);

    modal.querySelector('.ln-modal-close')?.addEventListener('click', dongModal);
    modal.querySelector('[data-ln-close]')?.addEventListener('click', dongModal);

    async function taiXemTruoc() {
      const tuNam = Number(modal.querySelector('#lnCopyFromYear').value);
      const tuThang = Number(modal.querySelector('#lnCopyFromMonth').value);
      const bodyEl = modal.querySelector('#lnCopyBody');
      const errEl = modal.querySelector('#lnCopyErr');
      const confirmBtn = modal.querySelector('#lnCopyConfirmBtn');
      errEl.hidden = true;
      confirmBtn.disabled = true;
      bodyEl.innerHTML = '<div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải...</span></div>';

      try {
        const res = await goiApi('/sao-chep-co-dinh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tuNam, tuThang, denNam: state.nam, denThang: state.thang, xemTruoc: true })
        });
        const items = res.items || [];
        if (!items.length) {
          bodyEl.innerHTML = `<div class="ln-empty">Kỳ T${String(tuThang).padStart(2, '0')}/${tuNam} chưa có khoản chi phí cố định nào được ghi nhận.</div>`;
          return;
        }
        confirmBtn.disabled = false;
        bodyEl.innerHTML = `
          <div class="ln-pnl-wrap">
            <table class="ln-table-simple">
              <thead><tr><th style="width:36px;"><input type="checkbox" id="lnCopyCheckAll" checked></th><th>Khoản mục</th><th>Diễn giải kỳ mới</th><th>Ngày</th><th class="right">Số tiền</th><th>Trạng thái kỳ đích</th></tr></thead>
              <tbody>
                ${items.map(item => `
                  <tr>
                    <td><input type="checkbox" class="ln-copy-check" value="${esc(item._id)}" ${item.daTonTaiKyDich ? '' : 'checked'}></td>
                    <td><strong>${esc(item.tenKhoanMuc)}</strong></td>
                    <td>${esc(item.dienGiai)}</td>
                    <td class="ln-mono">${dinhDangNgay(item.ngayDich)}</td>
                    <td class="right ln-mono"><strong>${dinhDangTien(item.soTien)}</strong></td>
                    <td>${item.daTonTaiKyDich ? '<span class="ln-badge ln-badge-warning">Đã có khoản cùng mục</span>' : '<span class="ln-badge ln-badge-success">Sẵn sàng chép</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
        const checkAll = bodyEl.querySelector('#lnCopyCheckAll');
        const allChecks = Array.from(bodyEl.querySelectorAll('.ln-copy-check'));
        checkAll.checked = allChecks.some(c => c.checked);
        checkAll?.addEventListener('change', () => {
          allChecks.forEach(c => { c.checked = checkAll.checked; });
        });
      } catch (error) {
        bodyEl.innerHTML = '';
        errEl.textContent = error.message;
        errEl.hidden = false;
      }
    }

    modal.querySelector('#lnCopyPreviewBtn')?.addEventListener('click', taiXemTruoc);
    modal.querySelector('#lnCopyConfirmBtn')?.addEventListener('click', async () => {
      const tuNam = Number(modal.querySelector('#lnCopyFromYear').value);
      const tuThang = Number(modal.querySelector('#lnCopyFromMonth').value);
      const chonIds = Array.from(modal.querySelectorAll('.ln-copy-check:checked')).map(c => c.value);
      const errEl = modal.querySelector('#lnCopyErr');
      const btn = modal.querySelector('#lnCopyConfirmBtn');
      errEl.hidden = true;
      btn.disabled = true;
      try {
        const res = await goiApi('/sao-chep-co-dinh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tuNam, tuThang, denNam: state.nam, denThang: state.thang, xemTruoc: false, chonIds })
        });
        thongBao(`Đã sao chép ${res.daSaoChep} khoản chi phí cố định sang T${String(state.thang).padStart(2, '0')}/${state.nam}.`, 'Hoàn tất');
        dongModal();
        await taiBaoCao();
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        btn.disabled = false;
      }
    });

    taiXemTruoc();
  }

  function moCauHinhNguonErp() {
    const ch = state.baoCao?.cauHinh || { tuDongThucThuDonHang: true, nguonChiPhiNcc: 'GIA_VON_DON_HANG' };
    const modal = moModal(`
      <div class="ln-modal-head">
        <div>
          <h3><i class="fa-solid fa-sliders"></i> Cấu hình nguồn dữ liệu ERP</h3>
          <p>Chọn cách đồng bộ Thực thu đơn hàng & Chi phí Nhà Cung Cấp vào báo cáo P&L.</p>
        </div>
        <button type="button" class="ln-modal-close" aria-label="Đóng">&times;</button>
      </div>
      <form id="lnErpCfgForm" class="ln-form-grid">
        <label class="ln-field full" style="flex-direction:row;align-items:center;gap:0.6rem;padding:0.65rem 0.8rem;border:1px solid var(--border-color);border-radius:10px;cursor:pointer;">
          <input type="checkbox" name="tuDongThucThuDonHang" style="width:auto;" ${ch.tuDongThucThuDonHang ? 'checked' : ''}>
          <span><strong>Tự động lấy Thực thu từ Đơn hàng ERP</strong> (tổng hợp cột KH Thanh Toán / Thực Thu theo tháng đăng ký)</span>
        </label>
        <label class="ln-field full">
          Nguồn tính Chi phí Nhà Cung Cấp (Giá vốn)
          <select name="nguonChiPhiNcc">
            <option value="GIA_VON_DON_HANG" ${ch.nguonChiPhiNcc === 'GIA_VON_DON_HANG' ? 'selected' : ''}>Giá vốn đơn hàng ERP (THỰC CÔNG NỢ CTY — chuẩn kế toán dồn tích)</option>
            <option value="THUC_CHI_NCC" ${ch.nguonChiPhiNcc === 'THUC_CHI_NCC' ? 'selected' : ''}>Thực chi thanh toán NCC (Sổ SUPPLIER_PAYMENTS — chuẩn dòng tiền thực chi)</option>
            <option value="NHAP_TAY" ${ch.nguonChiPhiNcc === 'NHAP_TAY' ? 'selected' : ''}>Nhập tay hoàn toàn (Không tự động cộng từ ERP)</option>
          </select>
        </label>
        <div class="ln-form-error full" id="lnCfgErr" hidden></div>
        <div class="ln-modal-actions full">
          <button type="button" class="ln-btn" data-ln-close>Hủy</button>
          <button type="submit" class="ln-btn ln-btn-primary"><i class="fa-solid fa-check"></i> Áp dụng cấu hình</button>
        </div>
      </form>
    `);

    modal.querySelector('.ln-modal-close')?.addEventListener('click', dongModal);
    modal.querySelector('[data-ln-close]')?.addEventListener('click', dongModal);
    modal.querySelector('#lnErpCfgForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.target;
      const errEl = form.querySelector('#lnCfgErr');
      errEl.hidden = true;
      const tuDongThucThuDonHang = form.querySelector('input[name="tuDongThucThuDonHang"]').checked;
      const nguonChiPhiNcc = form.querySelector('select[name="nguonChiPhiNcc"]').value;
      try {
        await goiApi('/cau-hinh', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tuDongThucThuDonHang, nguonChiPhiNcc })
        });
        thongBao('Đã cập nhật nguồn dữ liệu ERP.', 'Thành công');
        dongModal();
        await taiBaoCao();
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
      }
    });
  }

  function moFormDanhMuc(muc = null) {
    const isEdit = Boolean(muc?._id);
    const nhomOptions = Object.entries(NHAN_NHOM).map(([ma, ten]) => {
      if (isEdit && muc.laHeThong && ma !== muc.nhom) return '';
      if (isEdit && !muc.laHeThong) {
        const laThu = ma === 'THUC_THU';
        if ((muc.loai === 'THU' && !laThu) || (muc.loai === 'CHI' && laThu)) return '';
      }
      return `<option value="${ma}" ${muc?.nhom === ma ? 'selected' : ''}>${esc(ten)}</option>`;
    }).join('');

    const modal = moModal(`
      <div class="ln-modal-head">
        <div>
          <h3><i class="fa-solid fa-tags"></i> ${isEdit ? 'Chỉnh sửa Khoản mục' : 'Thêm Khoản mục mới'}</h3>
          <p>Phân loại khoản thu hoặc chi phí theo nhóm chuẩn kế toán.</p>
        </div>
        <button type="button" class="ln-modal-close" aria-label="Đóng">&times;</button>
      </div>
      <form id="lnCatForm" class="ln-form-grid">
        <label class="ln-field full">Tên khoản mục *<input name="ten" required maxlength="120" value="${esc(muc?.ten || '')}" placeholder="Ví dụ: Chi phí thuê xe công tác"></label>
        <label class="ln-field">Nhóm kế toán *<select name="nhom" ${muc?.laHeThong ? 'disabled' : ''}>${nhomOptions}</select></label>
        <label class="ln-field">Mã chỉ tiêu (hiển thị bảng)<input name="maChiTieu" maxlength="20" value="${esc(muc?.maChiTieu || '')}" placeholder="Ví dụ: 45"></label>
        <label class="ln-field">Thứ tự sắp xếp<input name="thuTu" type="number" min="1" max="9999" value="${muc?.thuTu ?? 350}"></label>
        <label class="ln-field" style="justify-content:center;">
          <span>Tính chất định kỳ</span>
          <label style="display:flex;align-items:center;gap:0.45rem;font-weight:600;color:var(--text-main);">
            <input type="checkbox" name="laCoDinh" style="width:auto;" ${muc?.laCoDinh ? 'checked' : ''} ${muc?.laHeThong ? 'disabled' : ''}>
            Là chi phí cố định hàng tháng
          </label>
        </label>
        ${isEdit && !muc?.laHeThong ? `
          <label class="ln-field full" style="flex-direction:row;align-items:center;gap:0.5rem;">
            <input type="checkbox" name="dangHoatDong" style="width:auto;" ${muc?.dangHoatDong !== false ? 'checked' : ''}>
            <span>Đang hoạt động (bỏ chọn để ẩn khỏi form nhập mới nhưng vẫn giữ lịch sử số liệu)</span>
          </label>
        ` : ''}
        <label class="ln-field full">Mô tả<input name="moTa" maxlength="300" value="${esc(muc?.moTa || '')}"></label>
        <div class="ln-form-error full" id="lnCatErr" hidden></div>
        <div class="ln-modal-actions full">
          <button type="button" class="ln-btn" data-ln-close>Hủy</button>
          <button type="submit" class="ln-btn ln-btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu khoản mục</button>
        </div>
      </form>
    `);

    modal.querySelector('.ln-modal-close')?.addEventListener('click', dongModal);
    modal.querySelector('[data-ln-close]')?.addEventListener('click', dongModal);
    modal.querySelector('#lnCatForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.target;
      const errEl = form.querySelector('#lnCatErr');
      errEl.hidden = true;
      const payload = {
        ten: form.querySelector('input[name="ten"]').value.trim(),
        maChiTieu: form.querySelector('input[name="maChiTieu"]').value.trim(),
        thuTu: Number(form.querySelector('input[name="thuTu"]').value || 100),
        moTa: form.querySelector('input[name="moTa"]').value.trim()
      };
      if (!muc?.laHeThong) {
        payload.nhom = form.querySelector('select[name="nhom"]').value;
        payload.laCoDinh = form.querySelector('input[name="laCoDinh"]').checked;
        const activeEl = form.querySelector('input[name="dangHoatDong"]');
        if (activeEl) payload.dangHoatDong = activeEl.checked;
      }

      try {
        if (isEdit) {
          await goiApi(`/danh-muc/${muc._id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          thongBao('Đã cập nhật khoản mục.', 'Thành công');
        } else {
          await goiApi('/danh-muc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          thongBao('Đã thêm khoản mục mới.', 'Thành công');
        }
        dongModal();
        await taiBaoCao();
      } catch (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
      }
    });
  }

  async function xoaDanhMuc(id) {
    if (!window.confirm('Xác nhận xóa khoản mục này?')) return;
    try {
      await goiApi(`/danh-muc/${id}`, { method: 'DELETE' });
      thongBao('Đã xóa khoản mục.', 'Đã xóa');
      await taiBaoCao();
    } catch (error) {
      thongBao(error.message, 'Không thể xóa');
    }
  }

  async function xuatExcel() {
    try {
      const phanHoi = await fetch(`${apiBase()}/export?nam=${state.nam}&thang=${state.thang}`);
      if (!phanHoi.ok) {
        const loi = await phanHoi.json().catch(() => ({}));
        throw new Error(loi.message || 'Không thể xuất file Excel.');
      }
      const blob = await phanHoi.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `Bao_cao_Loi_Nhuan_Cong_Ty_${state.nam}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      thongBao(error.message, 'Lỗi xuất Excel');
    }
  }
})();
