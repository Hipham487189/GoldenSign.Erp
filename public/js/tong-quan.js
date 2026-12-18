// Trang Tổng Quan Hệ Thống: thống kê số lượng, biểu đồ trực quan & thông tin cơ bản
(function () {
  const BANG_MAU_NCC = [
    '#0284c7', '#059669', '#7c3aed', '#ea580c',
    '#0891b2', '#d97706', '#db2777', '#4f46e5',
    '#0d9488', '#dc2626', '#65a30d', '#9333ea'
  ];
  const BANG_MAU_NCC_TOI = [
    '#38bdf8', '#34d399', '#a78bfa', '#fb923c',
    '#22d3ee', '#fbbf24', '#f472b6', '#818cf8',
    '#2dd4bf', '#fb7185', '#a3e635', '#c084fc'
  ];

  const trangThaiTongQuan = {
    stats: null,
    cheDoXuHuong: 'tonghop',
    cheDoNcc: 'soluong',
    cheDoPhanBo: 'loai',
    bieuDo: [],
    theoDoiTheme: null
  };

  function laGiaoDienToi() {
    return document.documentElement.getAttribute('data-theme') === 'dark'
      || !document.body.classList.contains('light-mode');
  }

  function layBangMau() {
    const toi = laGiaoDienToi();
    const styles = getComputedStyle(document.body);
    return {
      toi,
      chuChinh: styles.getPropertyValue('--text').trim() || (toi ? '#f8fafc' : '#0f172a'),
      chuPhu: styles.getPropertyValue('--text-secondary').trim() || (toi ? '#94a3b8' : '#64748b'),
      duongLuoi: toi ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.08)',
      nenTooltip: toi ? 'rgba(15, 23, 42, 0.96)' : 'rgba(255, 255, 255, 0.98)',
      vienTooltip: toi ? 'rgba(148, 163, 184, 0.28)' : 'rgba(226, 232, 240, 1)',
      xanhDuong: toi ? '#38bdf8' : '#0284c7',
      xanhNgoc: toi ? '#34d399' : '#059669',
      tim: toi ? '#a78bfa' : '#7c3aed',
      cam: toi ? '#fbbf24' : '#d97706',
      hong: toi ? '#fb7185' : '#e11d48',
      xam: toi ? '#94a3b8' : '#64748b',
      bangNcc: toi ? BANG_MAU_NCC_TOI : BANG_MAU_NCC
    };
  }

  function dinhDangSo(so) {
    return Number(so || 0).toLocaleString('vi-VN');
  }

  function dinhDangTien(so) {
    return `${dinhDangSo(so)} đ`;
  }

  function dinhDangTienGon(so) {
    const v = Number(so || 0);
    const abs = Math.abs(v);
    if (abs >= 1e9) return `${(v / 1e9).toFixed(1).replace(/\.0$/, '')} tỷ`;
    if (abs >= 1e6) return `${(v / 1e6).toFixed(1).replace(/\.0$/, '')} tr`;
    if (abs >= 1e3) return `${(v / 1e3).toFixed(0)} k`;
    return `${v}`;
  }

  function huyBieuDoTongQuan() {
    if (trangThaiTongQuan.bieuDo.length) {
      trangThaiTongQuan.bieuDo.forEach(item => {
        try { item.destroy(); } catch (_) { /* ignore */ }
      });
      trangThaiTongQuan.bieuDo = [];
    }
    if (typeof revenueChartInstance !== 'undefined' && revenueChartInstance) {
      try { revenueChartInstance.destroy(); } catch (_) { /* ignore */ }
      revenueChartInstance = null;
    }
  }

  function tinhPhanTramThayDoi(hienTai, truoc) {
    const cur = Number(hienTai || 0);
    const prev = Number(truoc || 0);
    if (!cur && !prev) return { lop: 'flat', icon: '→', chu: '0% so với kỳ trước' };
    if (!prev) return { lop: 'up', icon: '↑', chu: 'Mới phát sinh kỳ này' };
    const pct = ((cur - prev) / prev) * 100;
    if (Math.abs(pct) < 0.05) return { lop: 'flat', icon: '→', chu: '0% so với kỳ trước' };
    return {
      lop: pct > 0 ? 'up' : 'down',
      icon: pct > 0 ? '↑' : '↓',
      chu: `${Math.abs(pct).toFixed(1)}% so với kỳ trước`
    };
  }

  function mauTheoTrangThai(tenTrangThai, bang) {
    const chuan = String(tenTrangThai || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (chuan.includes('hoan tat') || chuan.includes('hoan thanh') || chuan.includes('da thanh toan')) return bang.xanhDuong;
    if (chuan.includes('da kich hoat') || (chuan.includes('kich hoat') && !chuan.includes('chua') && !chuan.includes('cho'))) return bang.xanhNgoc;
    if (chuan.includes('dang xu ly') || chuan.includes('da duyet') || chuan.includes('da dang ky')) return bang.tim;
    if (chuan.includes('soan ho so') || chuan.includes('cho')) return bang.cam;
    if (chuan.includes('tu choi') || chuan.includes('huy')) return bang.hong;
    return bang.xam;
  }

  function lopBadgeTrangThai(tenTrangThai) {
    const chuan = String(tenTrangThai || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (chuan.includes('hoan tat') || chuan.includes('hoan thanh') || (chuan.includes('kich hoat') && !chuan.includes('chua') && !chuan.includes('cho'))) return 'status-active';
    if (chuan.includes('tu choi') || chuan.includes('huy')) return 'status-no';
    if (chuan.includes('soan ho so') || chuan.includes('cho')) return 'status-pending';
    return 'status-processing';
  }

  function coQuyenTaoDon() {
    const vaiTro = typeof currentUser !== 'undefined' ? currentUser?.role : null;
    const quyen = vaiTro?.permissions || [];
    return Boolean(currentUser?.isSuperAdmin || vaiTro?.name === 'Admin' || quyen.includes('manage_orders'));
  }

  function layPhamViHienThi() {
    const vaiTro = typeof currentUser !== 'undefined' ? currentUser?.role : null;
    const tenVaiTro = vaiTro?.name || 'Nhân viên';
    const phamVi = vaiTro?.dataScopes?.orders;
    if (currentUser?.isSuperAdmin || tenVaiTro === 'Admin' || vaiTro?.permissions?.includes('view_all_orders') || phamVi === 'all') {
      return `Toàn hệ thống · ${tenVaiTro}`;
    }
    if (phamVi === 'department') return `Theo bộ phận · ${tenVaiTro}`;
    return `Đơn phụ trách · ${tenVaiTro}`;
  }

  function renderKhungTaiTongQuan() {
    const container = document.getElementById('mainContainerBox');
    if (!container) return;
    container.classList.add('overview-page-active');
    container.innerHTML = `
      <div class="tq-skeleton-grid" aria-label="Đang tải dữ liệu tổng quan">
        <div class="tq-skeleton-kpis">
          <div class="tq-skeleton-box"></div>
          <div class="tq-skeleton-box"></div>
          <div class="tq-skeleton-box"></div>
          <div class="tq-skeleton-box"></div>
        </div>
        <div class="tq-skeleton-box tq-skeleton-chart"></div>
      </div>
    `;
  }

  function dungHtmlKpi(stats) {
    const cur = stats.current || {};
    const prev = stats.previous || {};
    const soDon = Number(cur.orderCount || 0);
    const kichHoat = Number(cur.activatedCount || 0);
    const hoanThanh = Number(cur.completedCount || 0);
    const tuChoi = Number(cur.rejectedCount || 0);
    const doanhThu = Number(cur.totalRevenue || 0);
    const soKhach = Number(cur.distinctCustomerCount || 0);
    const soSanPham = Number(cur.totalProductQty || 0);
    const soNcc = Array.isArray(stats.theoNcc) ? stats.theoNcc.length : 0;

    const tyLeKichHoat = soDon > 0 ? Math.min(100, Math.round((kichHoat / soDon) * 100)) : 0;
    const chuaKichHoat = Math.max(0, soDon - kichHoat - tuChoi);
    const tbDon = soDon > 0 ? Math.round(doanhThu / soDon) : 0;

    const xuHuongDon = tinhPhanTramThayDoi(soDon, prev.orderCount);
    const xuHuongThu = tinhPhanTramThayDoi(doanhThu, prev.totalRevenue);

    const hinhThucChinh = (stats.theoHinhThuc || []).slice(0, 2)
      .map(item => `${escapeHtml(item.hinhThuc)}: <strong>${dinhDangSo(item.soLuong)}</strong>`)
      .join(' · ') || 'Chưa có phân loại';

    const theTaiChinh = stats.coQuyenTaiChinh ? (() => {
      const daThu = Number(cur.totalCollected || 0);
      const conNo = Number(cur.totalDebt || 0);
      const donNo = Number(cur.unpaidOrderCount || 0);
      const tyLeThu = doanhThu > 0 ? Math.min(100, Math.round((daThu / doanhThu) * 100)) : 0;
      return `
        <article class="tq-kpi tq-kpi-collected">
          <div class="tq-kpi-top">
            <span class="tq-kpi-label">Thực Thu & Công Nợ</span>
            <span class="tq-kpi-icon"><i class="fa-solid fa-wallet"></i></span>
          </div>
          <div class="tq-kpi-value-row">
            <strong class="tq-kpi-value">${dinhDangTien(daThu)}</strong>
            <span class="tq-trend ${tyLeThu >= 70 ? 'up' : 'flat'}">${tyLeThu}% đã thu</span>
          </div>
          <div class="tq-progress"><div class="tq-progress-fill" style="width:${tyLeThu}%;"></div></div>
          <div class="tq-kpi-sub">
            <span>Còn nợ: <strong>${dinhDangTien(conNo)}</strong></span>
            <span>${dinhDangSo(donNo)} đơn nợ</span>
          </div>
        </article>
      `;
    })() : '';

    return `
      <section class="tq-kpi-grid" aria-label="Chỉ số kinh doanh chính">
        <article class="tq-kpi tq-kpi-orders">
          <div class="tq-kpi-top">
            <span class="tq-kpi-label">Tổng Đơn Hàng</span>
            <span class="tq-kpi-icon"><i class="fa-solid fa-clipboard-list"></i></span>
          </div>
          <div class="tq-kpi-value-row">
            <strong class="tq-kpi-value">${dinhDangSo(soDon)} đơn</strong>
            <span class="tq-trend ${xuHuongDon.lop}">${xuHuongDon.icon} ${xuHuongDon.chu}</span>
          </div>
          <div class="tq-kpi-sub">
            <span>${hinhThucChinh}</span>
          </div>
        </article>

        <article class="tq-kpi tq-kpi-activated">
          <div class="tq-kpi-top">
            <span class="tq-kpi-label">Đã Kích Hoạt & Hoàn Tất</span>
            <span class="tq-kpi-icon"><i class="fa-solid fa-circle-check"></i></span>
          </div>
          <div class="tq-kpi-value-row">
            <strong class="tq-kpi-value">${dinhDangSo(kichHoat)}/${dinhDangSo(soDon)}</strong>
            <span class="tq-trend ${tyLeKichHoat >= 60 ? 'up' : 'flat'}">${tyLeKichHoat}% hoàn thiện</span>
          </div>
          <div class="tq-progress"><div class="tq-progress-fill" style="width:${tyLeKichHoat}%;"></div></div>
          <div class="tq-kpi-sub">
            <span>Chưa kích hoạt: <strong>${dinhDangSo(chuaKichHoat)}</strong></span>
            <span>Hoàn tất: <strong>${dinhDangSo(hoanThanh)}</strong></span>
          </div>
        </article>

        <article class="tq-kpi tq-kpi-revenue">
          <div class="tq-kpi-top">
            <span class="tq-kpi-label">Tổng Doanh Thu</span>
            <span class="tq-kpi-icon"><i class="fa-solid fa-sack-dollar"></i></span>
          </div>
          <div class="tq-kpi-value-row">
            <strong class="tq-kpi-value">${dinhDangTien(doanhThu)}</strong>
            <span class="tq-trend ${xuHuongThu.lop}">${xuHuongThu.icon} ${xuHuongThu.chu}</span>
          </div>
          <div class="tq-kpi-sub">
            <span>Trung bình/đơn: <strong>${dinhDangTien(tbDon)}</strong></span>
          </div>
        </article>

        <article class="tq-kpi tq-kpi-customers">
          <div class="tq-kpi-top">
            <span class="tq-kpi-label">Khách Hàng & Sản Phẩm</span>
            <span class="tq-kpi-icon"><i class="fa-solid fa-boxes-stacked"></i></span>
          </div>
          <div class="tq-kpi-value-row">
            <strong class="tq-kpi-value">${dinhDangSo(soKhach)} KH</strong>
            <span class="tq-trend flat">${dinhDangSo(soSanPham)} gói/SP</span>
          </div>
          <div class="tq-kpi-sub">
            <span>NCC phát sinh: <strong>${dinhDangSo(soNcc)}</strong></span>
            <span>Hủy/Từ chối: <strong>${dinhDangSo(tuChoi)}</strong></span>
          </div>
        </article>

        ${theTaiChinh}
      </section>
    `;
  }

  function layCongViecDangMo() {
    const danhSach = typeof allTasks !== 'undefined' && Array.isArray(allTasks) ? allTasks : [];
    return danhSach.filter(task => (typeof taskStatus === 'function' ? taskStatus(task) : task.status) !== 'Hoàn thành');
  }

  function layThongBaoCongKhai() {
    const danhSach = typeof allNotifications !== 'undefined' && Array.isArray(allNotifications) ? allNotifications : [];
    return danhSach.filter(item => item.isPublished);
  }

  function dungHtmlPulseStrip(stats) {
    const cur = stats.current || {};
    const soDon = Number(cur.orderCount || 0);
    const kichHoat = Number(cur.activatedCount || 0);
    const tuChoi = Number(cur.rejectedCount || 0);
    const choXuLy = Math.max(0, soDon - kichHoat - tuChoi);
    const chuaHoaDon = Number(cur.invoicePendingCount || 0);
    const uncChoDuyet = Number(cur.uncPendingCount || 0);
    const congViecMo = layCongViecDangMo().length;
    const thongBao = layThongBaoCongKhai().length;

    return `
      <section class="tq-pulse-strip" aria-label="Chỉ số vận hành cần chú ý">
        <button type="button" class="tq-pulse-pill is-warning" onclick="switchTab('orders')">
          <span class="tq-pulse-dot"><i class="fa-solid fa-hourglass-half"></i></span>
          <span class="tq-pulse-copy">
            <strong>${dinhDangSo(choXuLy)} đơn</strong>
            <span>Đang xử lý / Chờ kích hoạt</span>
          </span>
        </button>
        <button type="button" class="tq-pulse-pill is-info" onclick="switchTab('orders')">
          <span class="tq-pulse-dot"><i class="fa-solid fa-file-invoice"></i></span>
          <span class="tq-pulse-copy">
            <strong>${dinhDangSo(chuaHoaDon)} đơn</strong>
            <span>Chưa xuất hóa đơn</span>
          </span>
        </button>
        ${stats.coQuyenTaiChinh ? `
          <button type="button" class="tq-pulse-pill is-danger" onclick="switchTab('unc-management')">
            <span class="tq-pulse-dot"><i class="fa-solid fa-file-circle-check"></i></span>
            <span class="tq-pulse-copy">
              <strong>${dinhDangSo(uncChoDuyet)} phiếu</strong>
              <span>UNC đang chờ duyệt</span>
            </span>
          </button>
        ` : ''}
        <button type="button" class="tq-pulse-pill is-purple" onclick="switchTab('tasks')">
          <span class="tq-pulse-dot"><i class="fa-solid fa-list-check"></i></span>
          <span class="tq-pulse-copy">
            <strong id="tqPulseTaskCount">${dinhDangSo(congViecMo)} việc</strong>
            <span>Công việc đang mở</span>
          </span>
        </button>
        <button type="button" class="tq-pulse-pill is-primary" onclick="switchTab('notifications')">
          <span class="tq-pulse-dot"><i class="fa-solid fa-bell"></i></span>
          <span class="tq-pulse-copy">
            <strong id="tqPulseNotifCount">${dinhDangSo(thongBao)} tin</strong>
            <span>Thông báo nội bộ</span>
          </span>
        </button>
      </section>
    `;
  }

  function dungHtmlDonGanDay(stats) {
    const ds = Array.isArray(stats.donGanDay) ? stats.donGanDay : [];
    if (!ds.length) {
      return '<div class="tq-empty-state"><i class="fa-regular fa-folder-open"></i><span>Chưa có đơn hàng nào trong khoảng thời gian này.</span></div>';
    }
    const rows = ds.map(don => {
      const khach = escapeHtml(don.khachHang || don.congTy || 'Khách lẻ');
      const congTy = don.congTy && don.congTy !== don.khachHang ? `<span class="tq-subtext">${escapeHtml(don.congTy)}</span>` : '';
      const soSp = Number(don.soSanPham || 1);
      const goi = soSp > 1 ? `${soSp} sản phẩm` : (don.goi || '--');
      const trangThai = don.tinhTrang || 'Soạn Hồ Sơ';
      return `
        <tr class="is-clickable" onclick="showDetail('${escapeHtml(String(don._id))}')">
          <td>
            <span class="tq-code">${escapeHtml(don.maDon || '--')}</span>
            <span class="tq-subtext">${escapeHtml(don.ngayDangKy || '--')}</span>
          </td>
          <td><strong>${khach}</strong>${congTy}</td>
          <td>
            <span>${escapeHtml(don.ncc || '--')}</span>
            <span class="tq-subtext">${escapeHtml(goi)}</span>
          </td>
          <td class="tq-money">${dinhDangTien(don.thanhTien)}</td>
          <td><span class="status-badge ${lopBadgeTrangThai(trangThai)}">${escapeHtml(trangThai)}</span></td>
        </tr>
      `;
    }).join('');
    return `
      <div class="tq-table-wrap">
        <table class="tq-table">
          <thead>
            <tr>
              <th>Mã Đơn</th>
              <th>Khách Hàng / Công Ty</th>
              <th>NCC & Gói</th>
              <th style="text-align:right;">Giá Trị</th>
              <th>Trạng Thái</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function dungHtmlTopKhachHang(stats) {
    const ds = (stats.topCustomers || []).slice(0, 8);
    if (!ds.length) {
      return '<div class="tq-empty-state"><i class="fa-solid fa-trophy"></i><span>Chưa có giao dịch khách hàng trong kỳ.</span></div>';
    }
    const maxRev = Math.max(...ds.map(item => Number(item.totalRev || 0)), 1);
    const rows = ds.map((item, idx) => {
      const rankClass = idx < 3 ? `rank-${idx + 1}` : '';
      const pct = Math.max(4, Math.round((Number(item.totalRev || 0) / maxRev) * 100));
      const companySub = item.company && item.company !== item.name
        ? `<span class="tq-subtext">${escapeHtml(item.company)}</span>`
        : '';
      return `
        <tr>
          <td style="text-align:center;"><span class="tq-rank-badge ${rankClass}">#${idx + 1}</span></td>
          <td>
            <strong>${escapeHtml(item.name || 'Khách lẻ')}</strong>
            ${companySub}
            <div class="tq-share-bar"><span style="width:${pct}%;"></span></div>
          </td>
          <td style="text-align:center;"><strong>${dinhDangSo(item.orderCount)}</strong></td>
          <td class="tq-money" style="color:var(--primary);">${dinhDangTien(item.totalRev)}</td>
        </tr>
      `;
    }).join('');
    return `
      <div class="tq-table-wrap">
        <table class="tq-table">
          <thead>
            <tr>
              <th style="width:46px;text-align:center;">Top</th>
              <th>Khách Hàng / Công Ty</th>
              <th style="text-align:center;">Đơn</th>
              <th style="text-align:right;">Doanh Thu</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function dungHtmlThongBao() {
    const notifications = layThongBaoCongKhai().slice(0, 5);
    if (!notifications.length) {
      return `
        <div class="tq-empty-state">
          <i class="fa-solid fa-bullhorn"></i>
          <span>Chưa có thông báo mới nào được đăng tải.</span>
        </div>
      `;
    }
    return `
      <div class="tq-notif-list">
        ${notifications.map(item => `
          <div class="tq-notif-item">
            <button type="button" class="tq-notif-link" onclick="showNotificationDetail('${escapeHtml(String(item._id))}')">
              <strong>${escapeHtml(item.title || 'Thông báo')}</strong>
              <span class="tq-notif-meta">
                <i class="fa-solid fa-user"></i> ${escapeHtml(item.announcer || 'Admin hệ thống')}
                ${item.createdAt ? ` · ${new Date(item.createdAt).toLocaleString('vi-VN')}` : ''}
              </span>
            </button>
            ${item.attachmentName ? `
              <div class="tq-notif-files">
                <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.55rem;font-size:0.7rem;" onclick="viewNotificationFile('${escapeHtml(String(item._id))}')"><i class="fa-solid fa-eye"></i> Xem file</button>
                <button type="button" class="btn btn-secondary" style="padding:0.25rem 0.55rem;font-size:0.7rem;" onclick="downloadNotificationFile('${escapeHtml(String(item._id))}')"><i class="fa-solid fa-download"></i> Tải file</button>
              </div>
            ` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function dungHtmlCongViec() {
    const tasks = layCongViecDangMo()
      .filter(task => task.showInOverview !== false)
      .slice(0, 6);
    if (!tasks.length) {
      return `
        <div class="tq-empty-state">
          <i class="fa-solid fa-circle-check"></i>
          <span>Không có công việc tồn đọng đang hiển thị trên tổng quan.</span>
        </div>
      `;
    }
    return `
      <div class="tq-task-grid">
        ${tasks.map(task => {
          const st = typeof taskStatus === 'function' ? taskStatus(task) : (task.status || 'Chưa bắt đầu');
          const statusCls = st === 'Hoàn thành' ? 'status-completed' : ['Bắt đầu', 'Đang Hỗ trợ'].includes(st) ? 'status-processing' : 'status-pending';
          const prioCls = task.priority === 'Cao' ? 'priority-high' : task.priority === 'Trung bình' ? 'priority-medium' : 'priority-low';
          const dueText = task.due ? new Date(`${task.due}T00:00:00`).toLocaleDateString('vi-VN') : '--';
          return `
            <div class="tq-task-card">
              <div>
                <div class="tq-task-head">
                  <div class="tq-task-title">${escapeHtml(task.title || 'Công việc chưa đặt tên')}</div>
                  <div class="tq-task-badges">
                    <span class="assignment-status ${statusCls}">${escapeHtml(st)}</span>
                    <span class="assignment-priority ${prioCls}">${escapeHtml(task.priority || 'Thường')}</span>
                  </div>
                </div>
                <div class="tq-task-desc" style="margin-top:0.35rem;">${escapeHtml(task.description || 'Chưa có mô tả')}</div>
              </div>
              <div class="tq-task-meta">
                <span><strong>Phụ trách:</strong> ${escapeHtml(task.owner || '--')}</span>
                <span><strong>Hạn:</strong> ${escapeHtml(dueText)}</span>
                ${task.receivedBy ? `<span style="color:var(--primary);"><i class="fa-solid fa-user-check"></i> ${escapeHtml(task.receivedBy)}</span>` : ''}
              </div>
              ${st === 'Chưa bắt đầu' ? `
                <button type="button" class="btn btn-primary" data-task-id="${escapeHtml(String(task.id))}" onclick="handleReceiveTask(this)" style="align-self:flex-start;padding:0.32rem 0.65rem;font-size:0.72rem;"><i class="fa-solid fa-hand"></i> Nhận việc</button>
              ` : st === 'Đang Hỗ trợ' ? `
                <button type="button" class="btn btn-success" data-task-id="${escapeHtml(String(task.id))}" onclick="handleCompleteTask(this)" style="align-self:flex-start;padding:0.32rem 0.65rem;font-size:0.72rem;"><i class="fa-solid fa-check"></i> Hoàn thành</button>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function veBieuDoXuHuong(stats, bang) {
    const canvas = document.getElementById('tqTrendChart');
    if (!canvas || !window.Chart) return;
    const xuHuong = Array.isArray(stats.xuHuong) ? stats.xuHuong : [];
    const nhan = xuHuong.map(item => item.nhan);
    const doanhThu = xuHuong.map(item => Number(item.doanhThu || 0));
    const soDon = xuHuong.map(item => Number(item.soDon || 0));
    const kichHoat = xuHuong.map(item => Number(item.soDonKichHoat || 0));

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, 290);
    gradient.addColorStop(0, bang.toi ? 'rgba(56, 189, 248, 0.78)' : 'rgba(2, 132, 199, 0.78)');
    gradient.addColorStop(1, bang.toi ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.15)');

    const cheDo = trangThaiTongQuan.cheDoXuHuong;
    const config = cheDo === 'kichhoat' ? {
      type: 'bar',
      data: {
        labels: nhan,
        datasets: [
          {
            label: 'Tổng đơn hàng',
            data: soDon,
            backgroundColor: bang.toi ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.35)',
            borderColor: bang.xam,
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 28
          },
          {
            label: 'Đã kích hoạt',
            data: kichHoat,
            backgroundColor: bang.xanhNgoc,
            borderRadius: 6,
            maxBarThickness: 28
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: bang.chuChinh, usePointStyle: true, boxWidth: 8 } },
          tooltip: {
            backgroundColor: bang.nenTooltip,
            titleColor: bang.chuChinh,
            bodyColor: bang.chuChinh,
            borderColor: bang.vienTooltip,
            borderWidth: 1,
            padding: 10
          }
        },
        scales: {
          x: { ticks: { color: bang.chuPhu, maxRotation: 0, autoSkip: true }, grid: { display: false } },
          y: { beginAtZero: true, ticks: { color: bang.chuPhu, precision: 0 }, grid: { color: bang.duongLuoi } }
        }
      }
    } : {
      type: 'bar',
      data: {
        labels: nhan,
        datasets: [
          {
            label: 'Doanh thu (VNĐ)',
            data: doanhThu,
            backgroundColor: gradient,
            borderColor: bang.xanhDuong,
            borderWidth: 1.5,
            borderRadius: 7,
            maxBarThickness: 32,
            yAxisID: 'y',
            order: 2
          },
          {
            type: 'line',
            label: 'Số lượng đơn',
            data: soDon,
            borderColor: bang.cam,
            backgroundColor: bang.cam,
            borderWidth: 2.5,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            tension: 0.32,
            yAxisID: 'y1',
            order: 1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: bang.chuChinh, usePointStyle: true, boxWidth: 8 } },
          tooltip: {
            backgroundColor: bang.nenTooltip,
            titleColor: bang.chuChinh,
            bodyColor: bang.chuChinh,
            borderColor: bang.vienTooltip,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: context => {
                if (context.dataset.yAxisID === 'y') return ` Doanh thu: ${dinhDangTien(context.parsed.y)}`;
                const item = xuHuong[context.dataIndex] || {};
                return ` Số đơn: ${dinhDangSo(context.parsed.y)} (Kích hoạt: ${dinhDangSo(item.soDonKichHoat)})`;
              }
            }
          }
        },
        scales: {
          x: { ticks: { color: bang.chuPhu, maxRotation: 0, autoSkip: true }, grid: { display: false } },
          y: {
            beginAtZero: true,
            position: 'left',
            ticks: { color: bang.chuPhu, callback: v => dinhDangTienGon(v) },
            grid: { color: bang.duongLuoi }
          },
          y1: {
            beginAtZero: true,
            position: 'right',
            ticks: { color: bang.cam, precision: 0 },
            grid: { drawOnChartArea: false }
          }
        }
      }
    };

    trangThaiTongQuan.bieuDo.push(new Chart(ctx, config));
  }

  function veBieuDoTrangThai(stats, bang) {
    const canvas = document.getElementById('tqStatusChart');
    const legendEl = document.getElementById('tqStatusLegend');
    const centerEl = document.getElementById('tqStatusTotal');
    const ds = Array.isArray(stats.theoTrangThai) ? stats.theoTrangThai : [];
    const tong = ds.reduce((s, item) => s + Number(item.soDon || 0), 0);
    if (centerEl) centerEl.textContent = dinhDangSo(tong);

    if (!ds.length) {
      if (legendEl) legendEl.innerHTML = '<div class="tq-empty-state" style="padding:1rem;"><span>Chưa có đơn trong kỳ</span></div>';
      return;
    }

    const mauSac = ds.map(item => mauTheoTrangThai(item.trangThai, bang));
    if (legendEl) {
      legendEl.innerHTML = ds.map((item, idx) => {
        const pct = tong > 0 ? ((Number(item.soDon || 0) / tong) * 100).toFixed(1) : '0.0';
        return `
          <div class="tq-legend-row">
            <span class="tq-legend-swatch" style="background:${mauSac[idx]};"></span>
            <span class="tq-legend-name" title="${escapeHtml(item.trangThai)}">${escapeHtml(item.trangThai)}</span>
            <span class="tq-legend-count">${dinhDangSo(item.soDon)}</span>
            <span class="tq-legend-pct">${pct}%</span>
          </div>
        `;
      }).join('');
    }

    if (!canvas || !window.Chart) return;
    const chart = new Chart(canvas.getContext('2d'), {
      type: 'doughnut',
      data: {
        labels: ds.map(item => item.trangThai),
        datasets: [{
          data: ds.map(item => Number(item.soDon || 0)),
          backgroundColor: mauSac,
          borderColor: bang.toi ? '#0f172a' : '#ffffff',
          borderWidth: 2,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: bang.nenTooltip,
            titleColor: bang.chuChinh,
            bodyColor: bang.chuChinh,
            borderColor: bang.vienTooltip,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: context => {
                const item = ds[context.dataIndex] || {};
                const pct = tong > 0 ? ((Number(item.soDon || 0) / tong) * 100).toFixed(1) : '0.0';
                return ` ${dinhDangSo(item.soDon)} đơn (${pct}%) · ${dinhDangTien(item.doanhThu)}`;
              }
            }
          }
        }
      }
    });
    trangThaiTongQuan.bieuDo.push(chart);
  }

  function veBieuDoNcc(stats, bang) {
    const canvas = document.getElementById('tqNccChart');
    const emptyEl = document.getElementById('tqNccEmpty');
    const ds = (Array.isArray(stats.theoNcc) ? stats.theoNcc : []).slice(0, 8);
    if (!ds.length) {
      if (canvas) canvas.style.display = 'none';
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (canvas) canvas.style.display = '';
    if (emptyEl) emptyEl.hidden = true;
    if (!canvas || !window.Chart) return;

    const theoDoanhThu = trangThaiTongQuan.cheDoNcc === 'doanhthu';
    const sapXep = [...ds].sort((a, b) => theoDoanhThu
      ? Number(b.doanhThu || 0) - Number(a.doanhThu || 0)
      : Number(b.soLuong || 0) - Number(a.soLuong || 0));
    const tong = sapXep.reduce((s, i) => s + Number(theoDoanhThu ? i.doanhThu : i.soLuong || 0), 0);

    const chart = new Chart(canvas.getContext('2d'), {
      type: 'bar',
      data: {
        labels: sapXep.map(item => item.ncc),
        datasets: [{
          label: theoDoanhThu ? 'Doanh thu (VNĐ)' : 'Số lượng sản phẩm / gói',
          data: sapXep.map(item => Number(theoDoanhThu ? item.doanhThu : item.soLuong || 0)),
          backgroundColor: sapXep.map((_, idx) => bang.bangNcc[idx % bang.bangNcc.length]),
          borderRadius: 6,
          maxBarThickness: 24
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: bang.nenTooltip,
            titleColor: bang.chuChinh,
            bodyColor: bang.chuChinh,
            borderColor: bang.vienTooltip,
            borderWidth: 1,
            padding: 10,
            callbacks: {
              label: context => {
                const item = sapXep[context.dataIndex] || {};
                const val = Number(theoDoanhThu ? item.doanhThu : item.soLuong || 0);
                const pct = tong > 0 ? ((val / tong) * 100).toFixed(1) : '0.0';
                return ` ${dinhDangSo(item.soLuong)} SP (${dinhDangSo(item.soDon)} đơn) · ${dinhDangTien(item.doanhThu)} (${pct}%)`;
              }
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: {
              color: bang.chuPhu,
              precision: theoDoanhThu ? undefined : 0,
              callback: v => (theoDoanhThu ? dinhDangTienGon(v) : dinhDangSo(v))
            },
            grid: { color: bang.duongLuoi }
          },
          y: {
            ticks: { color: bang.chuChinh, font: { weight: '600' } },
            grid: { display: false }
          }
        }
      }
    });
    trangThaiTongQuan.bieuDo.push(chart);
  }

  function veBieuDoPhanBo(stats, bang) {
    const canvas = document.getElementById('tqBreakdownChart');
    const emptyEl = document.getElementById('tqBreakdownEmpty');
    const cheDo = trangThaiTongQuan.cheDoPhanBo;

    let ds = [];
    if (cheDo === 'hinhthuc') ds = Array.isArray(stats.theoHinhThuc) ? stats.theoHinhThuc : [];
    else if (cheDo === 'nhanvien') ds = Array.isArray(stats.theoNhanVien) ? stats.theoNhanVien : [];
    else ds = Array.isArray(stats.theoLoaiSanPham) ? stats.theoLoaiSanPham : [];

    if (!ds.length) {
      if (canvas) canvas.style.display = 'none';
      if (emptyEl) emptyEl.hidden = false;
      return;
    }
    if (canvas) canvas.style.display = '';
    if (emptyEl) emptyEl.hidden = true;
    if (!canvas || !window.Chart) return;

    const ctx = canvas.getContext('2d');
    let config;
    if (cheDo === 'hinhthuc') {
      const tong = ds.reduce((s, i) => s + Number(i.soLuong || 0), 0);
      config = {
        type: 'doughnut',
        data: {
          labels: ds.map(i => i.hinhThuc),
          datasets: [{
            data: ds.map(i => Number(i.soLuong || 0)),
            backgroundColor: ds.map((_, idx) => bang.bangNcc[idx % bang.bangNcc.length]),
            borderColor: bang.toi ? '#0f172a' : '#ffffff',
            borderWidth: 2
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '58%',
          plugins: {
            legend: { position: 'right', labels: { color: bang.chuChinh, boxWidth: 10, padding: 12 } },
            tooltip: {
              backgroundColor: bang.nenTooltip,
              titleColor: bang.chuChinh,
              bodyColor: bang.chuChinh,
              borderColor: bang.vienTooltip,
              borderWidth: 1,
              callbacks: {
                label: context => {
                  const item = ds[context.dataIndex] || {};
                  const pct = tong > 0 ? ((Number(item.soLuong || 0) / tong) * 100).toFixed(1) : '0.0';
                  return ` ${dinhDangSo(item.soLuong)} SP (${pct}%) · ${dinhDangTien(item.doanhThu)}`;
                }
              }
            }
          }
        }
      };
    } else if (cheDo === 'nhanvien') {
      config = {
        type: 'bar',
        data: {
          labels: ds.map(i => i.nhanVien),
          datasets: [
            {
              label: 'Tổng đơn',
              data: ds.map(i => Number(i.soDon || 0)),
              backgroundColor: bang.xanhDuong,
              borderRadius: 6,
              maxBarThickness: 20
            },
            {
              label: 'Đã kích hoạt',
              data: ds.map(i => Number(i.soDonKichHoat || 0)),
              backgroundColor: bang.xanhNgoc,
              borderRadius: 6,
              maxBarThickness: 20
            }
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { labels: { color: bang.chuChinh, usePointStyle: true, boxWidth: 8 } },
            tooltip: {
              backgroundColor: bang.nenTooltip,
              titleColor: bang.chuChinh,
              bodyColor: bang.chuChinh,
              borderColor: bang.vienTooltip,
              borderWidth: 1,
              callbacks: {
                afterBody: items => {
                  const idx = items?.[0]?.dataIndex;
                  const row = ds[idx];
                  return row ? `Doanh thu: ${dinhDangTien(row.doanhThu)}` : '';
                }
              }
            }
          },
          scales: {
            x: { beginAtZero: true, ticks: { color: bang.chuPhu, precision: 0 }, grid: { color: bang.duongLuoi } },
            y: { ticks: { color: bang.chuChinh, font: { weight: '600' } }, grid: { display: false } }
          }
        }
      };
    } else {
      config = {
        type: 'bar',
        data: {
          labels: ds.map(i => i.loai),
          datasets: [{
            label: 'Số lượng sản phẩm',
            data: ds.map(i => Number(i.soLuong || 0)),
            backgroundColor: ds.map((_, idx) => bang.bangNcc[(idx + 2) % bang.bangNcc.length]),
            borderRadius: 6,
            maxBarThickness: 24
          }]
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              backgroundColor: bang.nenTooltip,
              titleColor: bang.chuChinh,
              bodyColor: bang.chuChinh,
              borderColor: bang.vienTooltip,
              borderWidth: 1,
              callbacks: {
                label: context => {
                  const item = ds[context.dataIndex] || {};
                  return ` ${dinhDangSo(item.soLuong)} SP · ${dinhDangTien(item.doanhThu)}`;
                }
              }
            }
          },
          scales: {
            x: { beginAtZero: true, ticks: { color: bang.chuPhu, precision: 0 }, grid: { color: bang.duongLuoi } },
            y: { ticks: { color: bang.chuChinh, font: { weight: '600' } }, grid: { display: false } }
          }
        }
      };
    }

    trangThaiTongQuan.bieuDo.push(new Chart(ctx, config));
  }

  async function veTatCaBieuDo(stats, yeuCauId) {
    try {
      await ensureChartJs();
    } catch (error) {
      if (yeuCauId === tongQuanYeuCauId && currentTab === 'overview') {
        showAppToast?.(error.message || 'Không thể tải thư viện biểu đồ.', 'Lỗi biểu đồ');
      }
      return;
    }
    if (yeuCauId !== tongQuanYeuCauId || currentTab !== 'overview') return;
    huyBieuDoTongQuan();
    const bang = layBangMau();
    veBieuDoXuHuong(stats, bang);
    veBieuDoTrangThai(stats, bang);
    veBieuDoNcc(stats, bang);
    veBieuDoPhanBo(stats, bang);
  }

  function ganSuKienChuyenCheDo(stats) {
    const container = document.getElementById('mainContainerBox');
    if (!container) return;

    container.querySelectorAll('[data-tq-trend-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tqTrendMode;
        if (!mode || trangThaiTongQuan.cheDoXuHuong === mode) return;
        trangThaiTongQuan.cheDoXuHuong = mode;
        container.querySelectorAll('[data-tq-trend-mode]').forEach(el => el.classList.toggle('is-active', el === btn));
        veTatCaBieuDo(stats, tongQuanYeuCauId);
      });
    });

    container.querySelectorAll('[data-tq-ncc-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tqNccMode;
        if (!mode || trangThaiTongQuan.cheDoNcc === mode) return;
        trangThaiTongQuan.cheDoNcc = mode;
        container.querySelectorAll('[data-tq-ncc-mode]').forEach(el => el.classList.toggle('is-active', el === btn));
        veTatCaBieuDo(stats, tongQuanYeuCauId);
      });
    });

    container.querySelectorAll('[data-tq-breakdown-mode]').forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.tqBreakdownMode;
        if (!mode || trangThaiTongQuan.cheDoPhanBo === mode) return;
        trangThaiTongQuan.cheDoPhanBo = mode;
        container.querySelectorAll('[data-tq-breakdown-mode]').forEach(el => el.classList.toggle('is-active', el === btn));
        veTatCaBieuDo(stats, tongQuanYeuCauId);
      });
    });
  }

  function dangKyTheoDoiTheme() {
    if (trangThaiTongQuan.theoDoiTheme || typeof MutationObserver === 'undefined') return;
    trangThaiTongQuan.theoDoiTheme = new MutationObserver(mutations => {
      if (currentTab !== 'overview' || !trangThaiTongQuan.stats) return;
      if (mutations.some(m => m.attributeName === 'data-theme')) {
        veTatCaBieuDo(trangThaiTongQuan.stats, tongQuanYeuCauId);
      }
    });
    trangThaiTongQuan.theoDoiTheme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  async function renderOverviewDashboard() {
    const yeuCauId = ++tongQuanYeuCauId;
    capNhatBoChonKyTongQuan();
    document.querySelectorAll('.overview-period-btn').forEach(button => {
      button.classList.toggle('active', button.dataset.period === overviewPeriod);
    });
    const periodLabel = typeof getOverviewPeriodLabel === 'function' ? getOverviewPeriodLabel() : 'Tháng này';
    const periodLabelElement = document.getElementById('overviewPeriodLabel');
    if (periodLabelElement) periodLabelElement.textContent = `Khoảng thời gian: ${periodLabel}`;

    renderKhungTaiTongQuan();

    let stats;
    try {
      const thamSo = new URLSearchParams({ period: overviewPeriod });
      if (['month', 'quarter', 'year'].includes(overviewPeriod)) {
        thamSo.set('thangTongQuan', `${ngayTongQuan.getFullYear()}-${String(ngayTongQuan.getMonth() + 1).padStart(2, '0')}`);
      }
      const response = await fetch(`${API_URL}/stats?${thamSo}`);
      const result = await response.json();
      if (yeuCauId !== tongQuanYeuCauId || currentTab !== 'overview') return;
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải thống kê tổng quan');
      stats = result.data || {};
    } catch (error) {
      if (yeuCauId !== tongQuanYeuCauId || currentTab !== 'overview') return;
      console.error('Lỗi tải thống kê tổng quan:', error);
      const container = document.getElementById('mainContainerBox');
      if (container) {
        container.innerHTML = `
          <div class="tq-card">
            <div class="tq-empty-state">
              <i class="fa-solid fa-triangle-exclamation" style="color:var(--danger);"></i>
              <strong>Không thể tải dữ liệu tổng quan</strong>
              <span>${escapeHtml(error.message || 'Vui lòng thử lại sau ít phút.')}</span>
              <button type="button" class="btn btn-primary" onclick="renderOverviewDashboard()"><i class="fa-solid fa-rotate-right"></i> Thử lại</button>
            </div>
          </div>
        `;
      }
      showAppToast?.(error.message, 'Lỗi tổng quan');
      return;
    }

    trangThaiTongQuan.stats = stats;
    const totalRev = Number(stats.current?.totalRevenue || 0);
    const totalOrders = Number(stats.current?.orderCount || 0);
    const activatedCount = Number(stats.current?.activatedCount || 0);
    const previousOrders = stats.previous || { orderCount: 0, totalRevenue: 0 };

    const revEl = document.getElementById('currentMonthRevenue');
    const countEl = document.getElementById('totalOrdersCount');
    if (revEl) revEl.innerText = dinhDangTien(totalRev);
    if (countEl) countEl.innerText = `${dinhDangSo(activatedCount)}/${dinhDangSo(totalOrders)} Đơn`;
    if (typeof renderOverviewComparison === 'function') {
      renderOverviewComparison(totalRev, totalOrders, previousOrders);
    }

    const coNhanVien = Array.isArray(stats.theoNhanVien) && stats.theoNhanVien.length > 1;
    if (trangThaiTongQuan.cheDoPhanBo === 'nhanvien' && !coNhanVien) {
      trangThaiTongQuan.cheDoPhanBo = 'loai';
    }

    const capNhatGio = stats.capNhatLuc
      ? new Date(stats.capNhatLuc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      : new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const moTaXuHuong = overviewPeriod === 'day'
      ? 'Xu hướng 7 ngày gần nhất (tính đến hôm nay)'
      : `Diễn biến số đơn & doanh thu trong ${periodLabel}`;

    const container = document.getElementById('mainContainerBox');
    if (!container) return;
    container.classList.add('overview-page-active');
    container.innerHTML = `
      <div class="tq-page">
        <div class="tq-hero-bar">
          <div class="tq-hero-info">
            <span class="tq-hero-badge"><i class="fa-solid fa-calendar-days"></i> ${escapeHtml(periodLabel)}</span>
            <span class="tq-hero-scope"><i class="fa-solid fa-shield-halved"></i> ${escapeHtml(layPhamViHienThi())}</span>
            <span class="tq-hero-updated"><i class="fa-regular fa-clock"></i> Cập nhật lúc ${escapeHtml(capNhatGio)}</span>
          </div>
          <div class="tq-hero-actions">
            <button type="button" class="btn btn-secondary" onclick="renderOverviewDashboard()"><i class="fa-solid fa-rotate-right"></i> Làm mới</button>
            <button type="button" class="btn btn-secondary" onclick="switchTab('orders')"><i class="fa-solid fa-clipboard-list"></i> Quản lý đơn</button>
            ${coQuyenTaoDon() ? '<button type="button" class="btn btn-primary" onclick="openAddModal()"><i class="fa-solid fa-plus"></i> Tạo đơn hàng</button>' : ''}
          </div>
        </div>

        ${dungHtmlKpi(stats)}
        ${dungHtmlPulseStrip(stats)}

        <div class="tq-charts-row-main">
          <section class="tq-card tq-span-8">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-chart-column"></i> Xu Hướng Kinh Doanh</h3>
                <div class="tq-card-subtitle">${escapeHtml(moTaXuHuong)}</div>
              </div>
              <div class="tq-seg-tabs" role="tablist" aria-label="Chế độ biểu đồ xu hướng">
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoXuHuong === 'tonghop' ? 'is-active' : ''}" data-tq-trend-mode="tonghop">Doanh thu & Số đơn</button>
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoXuHuong === 'kichhoat' ? 'is-active' : ''}" data-tq-trend-mode="kichhoat">Tổng đơn & Kích hoạt</button>
              </div>
            </div>
            <div class="tq-chart-box is-tall"><canvas id="tqTrendChart"></canvas></div>
          </section>

          <section class="tq-card tq-span-4">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-chart-pie"></i> Cơ Cấu Trạng Thái</h3>
                <div class="tq-card-subtitle">Phân bổ đơn hàng theo tình trạng xử lý</div>
              </div>
            </div>
            <div class="tq-donut-layout">
              <div class="tq-donut-wrap">
                <canvas id="tqStatusChart"></canvas>
                <div class="tq-donut-center">
                  <strong id="tqStatusTotal">${dinhDangSo(totalOrders)}</strong>
                  <span>Tổng đơn</span>
                </div>
              </div>
              <div class="tq-donut-legend" id="tqStatusLegend"></div>
            </div>
          </section>
        </div>

        <div class="tq-charts-row-secondary">
          <section class="tq-card tq-span-6">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-building"></i> Thống Kê Theo Nhà Cung Cấp</h3>
                <div class="tq-card-subtitle">Xếp hạng NCC theo số lượng sản phẩm hoặc doanh thu</div>
              </div>
              <div class="tq-seg-tabs" role="tablist" aria-label="Tiêu chí xếp hạng NCC">
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoNcc === 'soluong' ? 'is-active' : ''}" data-tq-ncc-mode="soluong">Số lượng</button>
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoNcc === 'doanhthu' ? 'is-active' : ''}" data-tq-ncc-mode="doanhthu">Doanh thu</button>
              </div>
            </div>
            <div class="tq-chart-box">
              <canvas id="tqNccChart"></canvas>
              <div id="tqNccEmpty" class="tq-empty-state" hidden><i class="fa-solid fa-building"></i><span>Chưa có dữ liệu nhà cung cấp trong kỳ.</span></div>
            </div>
          </section>

          <section class="tq-card tq-span-6">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-layer-group"></i> Phân Bổ Sản Phẩm & Hoạt Động</h3>
                <div class="tq-card-subtitle">Thống kê chi tiết theo loại sản phẩm, hình thức và nhân sự</div>
              </div>
              <div class="tq-seg-tabs" role="tablist" aria-label="Nhóm phân bổ">
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoPhanBo === 'loai' ? 'is-active' : ''}" data-tq-breakdown-mode="loai">Loại SP</button>
                <button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoPhanBo === 'hinhthuc' ? 'is-active' : ''}" data-tq-breakdown-mode="hinhthuc">Hình thức</button>
                ${coNhanVien ? `<button type="button" class="tq-seg-btn ${trangThaiTongQuan.cheDoPhanBo === 'nhanvien' ? 'is-active' : ''}" data-tq-breakdown-mode="nhanvien">Nhân viên</button>` : ''}
              </div>
            </div>
            <div class="tq-chart-box">
              <canvas id="tqBreakdownChart"></canvas>
              <div id="tqBreakdownEmpty" class="tq-empty-state" hidden><i class="fa-solid fa-layer-group"></i><span>Chưa có dữ liệu phân bổ trong kỳ.</span></div>
            </div>
          </section>
        </div>

        <div class="tq-info-grid">
          <section class="tq-card tq-span-7">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-receipt"></i> Đơn Hàng Mới Nhất Trong Kỳ</h3>
                <div class="tq-card-subtitle">Nhấn vào một dòng để xem nhanh chi tiết đơn hàng</div>
              </div>
              <button type="button" class="btn btn-secondary" style="padding:0.28rem 0.65rem;font-size:0.72rem;" onclick="switchTab('orders')">Xem tất cả</button>
            </div>
            ${dungHtmlDonGanDay(stats)}
          </section>

          <section class="tq-card tq-span-5">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-trophy"></i> Top Khách Hàng Tiêu Biểu</h3>
                <div class="tq-card-subtitle">Xếp hạng theo tổng doanh thu ${escapeHtml(periodLabel.toLowerCase())}</div>
              </div>
            </div>
            ${dungHtmlTopKhachHang(stats)}
          </section>
        </div>

        <div class="tq-ops-grid">
          <section class="tq-card tq-span-5">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-bell"></i> Thông Báo Nội Bộ</h3>
                <div class="tq-card-subtitle">Tin tức và tài liệu mới nhất từ quản trị viên</div>
              </div>
              <button type="button" class="btn btn-secondary" style="padding:0.28rem 0.65rem;font-size:0.72rem;" onclick="switchTab('notifications')">Tất cả</button>
            </div>
            <div id="tqNotifBody">${dungHtmlThongBao()}</div>
          </section>

          <section class="tq-card tq-span-7">
            <div class="tq-card-head">
              <div class="tq-card-title-group">
                <h3 class="tq-card-title"><i class="fa-solid fa-list-check"></i> Công Việc Đang Phân Công</h3>
                <div class="tq-card-subtitle">Theo dõi nhanh tiến độ và nhận việc trực tiếp</div>
              </div>
              <button type="button" class="btn btn-secondary" style="padding:0.28rem 0.65rem;font-size:0.72rem;" onclick="switchTab('tasks')">Bảng công việc</button>
            </div>
            <div id="tqTaskBody">${dungHtmlCongViec()}</div>
          </section>
        </div>
      </div>
    `;

    ganSuKienChuyenCheDo(stats);
    dangKyTheoDoiTheme();
    await veTatCaBieuDo(stats, yeuCauId);
  }

  function capNhatCongViecTongQuan() {
    if (currentTab !== 'overview') return;
    const taskBody = document.getElementById('tqTaskBody');
    const pulseTask = document.getElementById('tqPulseTaskCount');
    if (taskBody) taskBody.innerHTML = dungHtmlCongViec();
    if (pulseTask) pulseTask.textContent = `${dinhDangSo(layCongViecDangMo().length)} việc`;
  }

  function capNhatThongBaoTongQuan() {
    if (currentTab !== 'overview') return;
    const notifBody = document.getElementById('tqNotifBody');
    const pulseNotif = document.getElementById('tqPulseNotifCount');
    if (notifBody) notifBody.innerHTML = dungHtmlThongBao();
    if (pulseNotif) pulseNotif.textContent = `${dinhDangSo(layThongBaoCongKhai().length)} tin`;
  }

  window.renderOverviewDashboard = renderOverviewDashboard;
  window.huyBieuDoTongQuan = huyBieuDoTongQuan;
  window.capNhatCongViecTongQuan = capNhatCongViecTongQuan;
  window.capNhatThongBaoTongQuan = capNhatThongBaoTongQuan;
})();
