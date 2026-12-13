(function () {
  const state = { dashboard: null, ledger: null, page: 1, limit: 20, loai: '', q: '' };
  const nhanLoai = { NHAP: 'Nhập kho', CAP_PHAT: 'Cấp phát', SU_DUNG: 'Đơn hàng', HOAN_TRA: 'Hoàn token', DIEU_CHINH: 'Điều chỉnh' };

  const laAdmin = () => Boolean(
    window.currentUser?.role?.name === 'Admin'
    || currentUser?.role?.name === 'Admin'
    || window.currentUser?.isSuperAdmin
    || currentUser?.isSuperAdmin
  );
  const coQuyenSua = () => {
    const permissions = window.currentUser?.role?.permissions || currentUser?.role?.permissions || [];
    return laAdmin() || permissions.includes('manage_internal_finance');
  };
  const so = value => Number(value || 0).toLocaleString('vi-VN');
  const tien = value => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
  const ngay = value => value ? new Date(value).toLocaleDateString('vi-VN') : '--';
  const apiJson = async (url, options = {}) => {
    const response = await fetch(url, options);
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xử lý yêu cầu.');
    return result;
  };
  const trangThaiUnc = value => ({
    CHUA_CO: 'Chưa có UNC',
    CHO_DUYET: 'Chờ duyệt',
    DA_DUYET: 'Đã duyệt',
    DA_THANH_TOAN: 'Đã thanh toán',
    TU_CHOI: 'Từ chối'
  }[value] || value);
  const trangThaiNhap = item => item?.trangThaiNhap || 'DA_NHAP';

  window.renderTokenManagement = async function () {
    const box = document.getElementById('mainContainerBox');
    box.innerHTML = '<div class="token-page-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang đồng bộ kho token...</div>';
    try {
      const result = await apiJson('/api/tokens/dashboard');
      state.dashboard = result.data;
      veTrangToken();
      await taiSoToken();
    } catch (error) {
      box.innerHTML = `<div class="token-empty-state error"><i class="fa-solid fa-circle-exclamation"></i><strong>Không thể tải trang token</strong><span>${escapeHtml(error.message)}</span></div>`;
    }
  };

  function veTrangToken() {
    const { tongQuan, kho, nhanVien, giaoDichGanDay } = state.dashboard;
    const daCap = kho.reduce((sum, item) => sum + Object.values(item.tonNhanVien || {}).reduce((cong, nv) => cong + Number(nv?.soLuong || 0), 0), 0);
    const chiTietNcc = (layGiaTri) => kho.length
      ? kho.map(item => `<div class="token-stat-breakdown-row"><span>${escapeHtml(item.nhaCungCap)}</span><strong>${so(layGiaTri(item))}</strong></div>`).join('')
      : '<div class="token-stat-breakdown-empty">Chưa có dữ liệu NCC</div>';
    const canNhap = kho.filter(item => Number(item.tonCongTy || 0) <= Number(item.nguongCanhBao || 20));
    document.getElementById('mainContainerBox').innerHTML = `
      <section class="token-shell">
        <div class="token-hero">
          <div><span class="token-kicker"><i class="fa-solid fa-shield-halved"></i> Trung tâm điều phối chữ ký số</span><h2>Kho Token GoldenSign</h2><p>Kiểm soát toàn bộ vòng đời token từ nhà cung cấp đến từng đơn hàng.</p></div>
          <div class="token-hero-actions">
            ${coQuyenSua() ? '<button class="token-btn token-btn-light" onclick="moNhapToken()"><i class="fa-solid fa-plus"></i> Nhập token</button><button class="token-btn token-btn-primary" onclick="moCapPhatToken()"><i class="fa-solid fa-share-nodes"></i> Cấp phát</button>' : ''}
          </div>
        </div>
        ${canNhap.length ? `<div class="token-alert"><i class="fa-solid fa-triangle-exclamation"></i><div><strong>Cần bổ sung token</strong><span>${canNhap.map(item => `${escapeHtml(item.nhaCungCap)}: còn ${so(item.tonCongTy)}`).join(' · ')}</span></div></div>` : ''}
        <div class="token-stats">
          <div class="token-stat token-stat-blue"><span>Tổng đã nhập</span><strong>${so(tongQuan.tongNhap)}</strong><div class="token-stat-breakdown">${chiTietNcc(item => item.tongNhap)}</div></div>
          <div class="token-stat token-stat-teal"><span>Tồn tại công ty</span><strong>${so(tongQuan.tonCongTy)}</strong><div class="token-stat-breakdown">${chiTietNcc(item => item.tonCongTy)}</div></div>
          <div class="token-stat token-stat-purple"><span>Đang ở nhân viên</span><strong>${so(daCap)}</strong><div class="token-stat-breakdown">${chiTietNcc(item => Object.values(item.tonNhanVien || {}).reduce((sum, nv) => sum + Number(nv?.soLuong || 0), 0))}</div></div>
          <div class="token-stat token-stat-amber"><span>Đã sử dụng</span><strong>${so(tongQuan.tongSuDung)}</strong><div class="token-stat-breakdown">${chiTietNcc(item => item.tongSuDung)}</div></div>
        </div>
        <div class="token-layout">
          <section class="token-panel">
            <div class="token-panel-head"><div><span class="token-eyebrow">Sức khỏe kho</span><h3>Tồn theo nhà cung cấp</h3></div><span class="token-panel-count">${kho.length} NCC</span></div>
            <div class="token-stock-list">${kho.length ? kho.map(item => veKho(item)).join('') : veTrong('Chưa có lô token nào', 'Bấm “Nhập token” để tạo lô đầu tiên.')}</div>
          </section>
          <section class="token-panel">
            <div class="token-panel-head"><div><span class="token-eyebrow">Phân bổ hiện tại</span><h3>Tồn theo nhân viên</h3></div><span class="token-panel-count">${nhanVien.filter(item => item.ton > 0).length} người</span></div>
            <div class="token-employee-list">${nhanVien.filter(item => item.ton > 0).length ? nhanVien.filter(item => item.ton > 0).map(veNhanVien).join('') : veTrong('Chưa cấp phát token', 'Token sẽ hiển thị sau khi phân bổ cho nhân viên.')}</div>
          </section>
          <section class="token-panel token-activity-panel">
            <div class="token-panel-head"><div><span class="token-eyebrow">Hoạt động mới nhất</span><h3>Diễn biến kho token</h3></div><button class="token-link-btn" onclick="xemToanBoSoToken()"><i class="fa-solid fa-list"></i> Xem sổ</button></div>
            <div class="token-recent-list">${giaoDichGanDay.length ? giaoDichGanDay.map(veGiaoDichNgan).join('') : veTrong('Chưa phát sinh giao dịch', '')}</div>
          </section>
        </div>
        <section class="token-panel token-ledger-panel" id="tokenLedgerPanel" hidden>
          <div class="token-panel-head"><div><span class="token-eyebrow">Đối soát</span><h3>Sổ nhập – xuất – tồn</h3></div></div>
          <div class="token-ledger-toolbar">
            <div class="token-search"><i class="fa-solid fa-magnifying-glass"></i><input id="tokenSearch" placeholder="Tìm đơn, nhân viên, UNC..." onkeydown="if(event.key==='Enter')locSoToken()"></div>
            <select id="tokenLoai" class="token-select" onchange="locSoToken()"><option value="">Tất cả loại giao dịch</option><option value="NHAP">Nhập kho</option><option value="CAP_PHAT">Cấp phát</option><option value="SU_DUNG">Sử dụng</option><option value="HOAN_TRA">Hoàn token</option></select>
          </div>
          <div class="token-table-wrap"><table class="token-table"><thead><tr><th>Thời gian</th><th>Giao dịch</th><th>NCC</th><th>Nhân viên / Đơn</th><th class="right">Số lượng</th><th>UNC</th><th>Người tạo</th>${laAdmin() ? '<th style="width:76px;text-align:center;">Thao tác</th>' : ''}</tr></thead><tbody id="tokenLedgerBody"></tbody></table></div>
          <div class="token-pagination" id="tokenLedgerPagination"></div>
        </section>
      </section>`;
  }

  function veKho(item) {
    const nhanVienTon = Object.values(item.tonNhanVien || {}).reduce((sum, nv) => sum + Number(nv?.soLuong || 0), 0);
    const tongTon = Number(item.tonCongTy || 0) + nhanVienTon;
    const canNhap = Number(item.tonCongTy || 0) <= Number(item.nguongCanhBao || 20);
    const chiem = item.tongNhap ? Math.min(100, Math.round(tongTon / item.tongNhap * 100)) : 0;
    return `<article class="token-stock-card ${canNhap ? 'warning' : ''}">
      <div class="token-stock-title"><span class="token-stock-icon"><i class="fa-solid fa-cubes-stacked"></i></span><div><strong>${escapeHtml(item.nhaCungCap)}</strong><span>${canNhap ? 'Đang dưới ngưỡng cảnh báo' : 'Kho ổn định'}</span></div>${coQuyenSua() ? `<button class="token-icon-btn" title="Đặt ngưỡng cảnh báo" onclick="datNguongToken('${item._id}',${item.nguongCanhBao || 20})"><i class="fa-solid fa-sliders"></i></button>` : ''}</div>
      <div class="token-stock-numbers"><div><strong>${so(item.tonCongTy)}</strong><span>Tồn công ty</span></div><div><strong>${so(nhanVienTon)}</strong><span>Tồn nhân viên</span></div><div><strong>${so(item.tongSuDung)}</strong><span>Đã dùng</span></div></div>
      <div class="token-progress"><span style="width:${chiem}%"></span></div><div class="token-progress-meta"><span>Ngưỡng cảnh báo: ${so(item.nguongCanhBao || 20)}</span><span>${chiem}% còn lại</span></div>
    </article>`;
  }

  function veNhanVien(item) {
    const chiTiet = item.tonTheoNcc.filter(ncc => ncc.soLuong > 0).map(ncc => `${escapeHtml(ncc.nhaCungCap)} ${so(ncc.soLuong)}`).join(' · ');
    return `<div class="token-employee-row"><span class="token-avatar">${escapeHtml((item.name || '?').split(/\s+/).slice(-2).map(s => s[0]).join(''))}</span><div><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(item.department || 'Nhân viên')} · ${chiTiet}</span></div><b>${so(item.ton)}</b></div>`;
  }

  function veGiaoDichNgan(item) {
    const choNhan = item.loai === 'NHAP' && trangThaiNhap(item) === 'CHO_NHAN';
    const coUnc = Boolean(item.soPhieuUnc || item.coTepUnc || item.tepUnc || item.trangThaiUnc !== 'CHUA_CO');
    const dau = ['CAP_PHAT', 'SU_DUNG'].includes(item.loai) ? '−' : '+';
    const hanhDong = choNhan && coQuyenSua()
      ? `<button class="token-receive-btn" onclick="xacNhanNhapKhoToken('${item._id}')"><i class="fa-solid fa-boxes-stacked"></i> Nhập kho</button>`
      : item.loai === 'NHAP'
        ? '<span class="token-received-badge"><i class="fa-solid fa-check"></i> Đã nhập</span>'
        : '';
    const unc = item.loai === 'NHAP'
      ? `<button class="token-link-btn compact ${coUnc ? 'has-unc' : 'no-unc'}" onclick="moCapNhatUnc('${item._id}')"><i class="fa-solid fa-file-invoice"></i> ${coUnc ? 'Xem UNC' : 'Thêm UNC'}</button>`
      : '';
    const doiTuong = item.tenNhanVien || item.maDonHang || 'Công ty';
    return `<article class="token-activity-item ${choNhan ? 'is-pending' : ''}">
      <div class="token-activity-top">
        <span class="token-activity-icon ${item.loai.toLowerCase()}"><i class="fa-solid ${item.loai === 'NHAP' ? 'fa-arrow-down' : item.loai === 'SU_DUNG' ? 'fa-bolt' : 'fa-arrow-right'}"></i></span>
        <div class="token-activity-copy">
          <div class="token-activity-title"><strong>${nhanLoai[item.loai]}</strong>${choNhan ? '<span class="token-receive-badge">Chờ nhận</span>' : ''}</div>
          <span>${escapeHtml(item.nhaCungCap)} · ${escapeHtml(doiTuong)}</span>
        </div>
        <div class="token-activity-value">
          <b>${dau}${so(item.soLuong)} token</b>
          ${item.loai === 'NHAP' ? `<small>${tien(item.thanhTien)}</small>` : ''}
        </div>
      </div>
      <div class="token-activity-bottom">
        <span class="token-activity-date"><i class="fa-regular fa-clock"></i> ${ngay(item.createdAt)}${item.soPhieuUnc ? ` · UNC ${escapeHtml(item.soPhieuUnc)}` : ''}</span>
        <div class="token-activity-actions">${hanhDong}${unc}</div>
      </div>
    </article>`;
  }

  function veTrong(title, subtitle) {
    return `<div class="token-empty-state"><i class="fa-solid fa-box-open"></i><strong>${title}</strong><span>${subtitle || ''}</span></div>`;
  }

  async function taiSoToken() {
    const body = document.getElementById('tokenLedgerBody');
    if (!body) return;
    const cols = laAdmin() ? 8 : 7;
    body.innerHTML = `<tr><td colspan="${cols}" class="token-table-loading">Đang tải...</td></tr>`;
    try {
      const params = new URLSearchParams({ page: state.page, limit: state.limit });
      if (state.loai) params.set('loai', state.loai);
      if (state.q) params.set('q', state.q);
      const result = await apiJson(`/api/tokens/ledger?${params}`);
      state.ledger = result.data;
      body.innerHTML = state.ledger.items.length ? state.ledger.items.map(veDongSo).join('') : `<tr><td colspan="${cols}" class="token-table-loading">Không có giao dịch phù hợp.</td></tr>`;
      const paging = document.getElementById('tokenLedgerPagination');
      paging.innerHTML = `<span>Trang ${state.ledger.page}/${state.ledger.totalPages} · ${so(state.ledger.total)} giao dịch</span><div><button class="token-link-btn" ${state.page <= 1 ? 'disabled' : ''} onclick="trangSoToken(-1)"><i class="fa-solid fa-chevron-left"></i></button><button class="token-link-btn" ${state.page >= state.ledger.totalPages ? 'disabled' : ''} onclick="trangSoToken(1)"><i class="fa-solid fa-chevron-right"></i></button></div>`;
    } catch (error) {
      body.innerHTML = `<tr><td colspan="${cols}" class="token-table-error">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  function veDongSo(item) {
    const choNhan = item.loai === 'NHAP' && trangThaiNhap(item) === 'CHO_NHAN';
    const dau = ['CAP_PHAT', 'SU_DUNG'].includes(item.loai) ? '−' : '+';
    const thaoTac = laAdmin()
      ? `<td style="text-align:center;"><button type="button" class="token-icon-btn" title="Chỉnh sửa giao dịch (Admin)" onclick="moSuaGiaoDichToken('${escapeHtml(item._id)}')"><i class="fa-solid fa-pen-to-square"></i></button></td>`
      : '';
    return `<tr><td>${new Date(item.createdAt).toLocaleString('vi-VN')}</td><td><span class="token-type-badge ${item.loai.toLowerCase()}">${nhanLoai[item.loai]}</span>${choNhan ? '<small class="token-waiting-text">Chờ Nhận</small>' : item.loai === 'NHAP' ? '<small class="token-received-text">Đã nhập kho</small>' : ''}</td><td><strong>${escapeHtml(item.nhaCungCap)}</strong></td><td>${escapeHtml(item.tenNhanVien || item.maDonHang || 'Công ty')}${item.maDonHang ? `<small>${escapeHtml(item.tenNhanVien || '')}</small>` : ''}${choNhan && coQuyenSua() ? `<button class="token-receive-btn table" onclick="xacNhanNhapKhoToken('${item._id}')"><i class="fa-solid fa-boxes-stacked"></i> Nhập kho</button>` : ''}</td><td class="right token-quantity">${choNhan ? 'Chờ ' : dau}${so(item.soLuong)}${item.loai === 'NHAP' ? `<small>${tien(item.thanhTien)}</small>` : ''}</td><td>${item.loai === 'NHAP' ? `<button class="token-unc-badge ${item.soPhieuUnc || item.coTepUnc || item.trangThaiUnc !== 'CHUA_CO' ? 'has-unc' : 'no-unc'}" onclick="moCapNhatUnc('${item._id}')">${trangThaiUnc(item.trangThaiUnc)}</button><small>${escapeHtml(item.soPhieuUnc || '')}</small>` : '—'}</td><td>${escapeHtml(item.nguoiTao || 'Hệ thống')}</td>${thaoTac}</tr>`;
  }

  window.moSuaGiaoDichToken = function (id) {
    if (!laAdmin()) return showAppToast('Chỉ Admin mới có quyền chỉnh sửa giao dịch token.', 'Không có quyền');
    const item = (state.ledger?.items || []).find(it => String(it._id) === String(id));
    if (!item) return showAppToast('Không tìm thấy giao dịch token.', 'Lỗi');
    const toLocalDateInput = val => {
      if (!val) return '';
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return '';
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const ngayHienTai = toLocalDateInput(item.createdAt || item.ngayNhap);
    let fieldsHtml = '';
    if (item.loai === 'NHAP') {
      const daNhap = trangThaiNhap(item) !== 'CHO_NHAN';
      fieldsHtml = `
        ${daNhap ? '<div class="token-alert" style="margin:0;"><i class="fa-solid fa-triangle-exclamation"></i><div><strong>Phiếu đã nhập kho</strong><span>Thay đổi số lượng sẽ tự động điều chỉnh tồn tại công ty (không cho phép tồn âm).</span></div></div>' : ''}
        <div class="token-form-grid">
          <label>Nhà cung cấp <input value="${escapeHtml(item.nhaCungCap)}" disabled></label>
          <label>Số lượng * <input name="soLuong" type="number" min="1" max="1000000" required value="${Number(item.soLuong || 0)}"></label>
        </div>
        <div class="token-form-grid">
          <label>Đơn giá (VNĐ) <input name="donGia" type="number" min="0" step="1" value="${Number(item.donGia || 0)}"></label>
          <label>Ngày giao dịch / Ngày nhập * <input name="ngayGiaoDich" type="date" required value="${ngayHienTai}"></label>
        </div>
        <div class="token-form-grid">
          <label>Số hóa đơn <input name="soHoaDon" maxlength="100" value="${escapeHtml(item.soHoaDon || '')}"></label>
          <label>Số phiếu UNC <input name="soPhieuUnc" maxlength="100" value="${escapeHtml(item.soPhieuUnc || '')}"></label>
        </div>
        <div class="token-form-grid">
          <label>Trạng thái UNC <select name="trangThaiUnc">${['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'].map(st => `<option value="${st}" ${item.trangThaiUnc === st ? 'selected' : ''}>${trangThaiUnc(st)}</option>`).join('')}</select></label>
          <label>Ngày thanh toán UNC <input name="ngayThanhToanUnc" type="date" value="${toLocalDateInput(item.ngayThanhToanUnc)}"></label>
        </div>`;
    } else if (item.loai === 'CAP_PHAT') {
      fieldsHtml = `
        <div class="token-alert" style="margin:0;"><i class="fa-solid fa-circle-info"></i><div><strong>Điều chỉnh tồn kho tự động</strong><span>Tăng/giảm số lượng cấp phát sẽ tự động chuyển chênh lệch giữa kho công ty và tồn của <strong>${escapeHtml(item.tenNhanVien || '')}</strong>.</span></div></div>
        <div class="token-form-grid">
          <label>Nhà cung cấp <input value="${escapeHtml(item.nhaCungCap)}" disabled></label>
          <label>Nhân viên <input value="${escapeHtml(item.tenNhanVien || '')}" disabled></label>
        </div>
        <div class="token-form-grid">
          <label>Số lượng cấp phát * <input name="soLuong" type="number" min="1" max="1000000" required value="${Number(item.soLuong || 0)}"></label>
          <label>Ngày giao dịch * <input name="ngayGiaoDich" type="date" required value="${ngayHienTai}"></label>
        </div>`;
    } else {
      fieldsHtml = `
        <div class="token-form-grid">
          <label>Nhà cung cấp <input value="${escapeHtml(item.nhaCungCap)}" disabled></label>
          <label>Số lượng <input value="${so(item.soLuong)}" disabled></label>
        </div>
        <label>Ngày giao dịch * <input name="ngayGiaoDich" type="date" required value="${ngayHienTai}"></label>
        <small style="color:#64748b;">Giao dịch ${nhanLoai[item.loai] || item.loai} chỉ cho phép sửa ngày giao dịch và ghi chú để đảm bảo khớp đơn hàng.</small>`;
    }
    modal(`${modalHead('fa-pen-to-square', `Chỉnh sửa · ${nhanLoai[item.loai] || item.loai}`, `${escapeHtml(item.nhaCungCap)} · ${new Date(item.createdAt).toLocaleString('vi-VN')}`)}
      <form class="token-form" onsubmit="luuSuaGiaoDichToken(event, '${escapeHtml(item._id)}')">
        ${fieldsHtml}
        <label>Ghi chú <textarea name="ghiChu" maxlength="2000" rows="3">${escapeHtml(item.ghiChu || '')}</textarea></label>
        <div class="token-form-actions">
          <button type="button" class="token-btn token-btn-ghost" onclick="dongModalToken()">Hủy</button>
          <button class="token-btn token-btn-primary" type="submit"><i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi</button>
        </div>
      </form>`);
  };

  window.luuSuaGiaoDichToken = async function (event, id) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"]');
    const data = Object.fromEntries(new FormData(form));
    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
    }
    try {
      await apiJson(`/api/tokens/ledger/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      dongModalToken();
      showAppToast('Đã cập nhật giao dịch token và đồng bộ tồn kho.', 'Thành công');
      await renderTokenManagement();
      const panel = document.getElementById('tokenLedgerPanel');
      if (panel) {
        panel.hidden = false;
        await taiSoToken();
      }
    } catch (error) {
      showAppToast(error.message, 'Không thể lưu chỉnh sửa');
      if (button) {
        button.disabled = false;
        button.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Lưu thay đổi';
      }
    }
  };

  window.locSoToken = function () {
    state.q = document.getElementById('tokenSearch')?.value.trim() || '';
    state.loai = document.getElementById('tokenLoai')?.value || '';
    state.page = 1;
    taiSoToken();
  };
  window.trangSoToken = function (delta) { state.page = Math.max(1, state.page + delta); taiSoToken(); };
  window.xemToanBoSoToken = function () {
    const panel = document.getElementById('tokenLedgerPanel');
    panel.hidden = false;
    panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    taiSoToken();
  };

  function modal(noiDung) {
    dongModalToken();
    document.body.insertAdjacentHTML('beforeend', `<div class="token-modal-backdrop" onclick="if(event.target===this)dongModalToken()"><section class="token-modal">${noiDung}</section></div>`);
  }
  window.dongModalToken = function () { document.querySelector('.token-modal-backdrop')?.remove(); };
  const modalHead = (icon, title, subtitle) => `<div class="token-modal-head"><span class="token-modal-icon"><i class="fa-solid ${icon}"></i></span><div><h3>${title}</h3><p>${subtitle}</p></div><button class="token-icon-btn" onclick="dongModalToken()"><i class="fa-solid fa-xmark"></i></button></div>`;
  const taiNccChuKySo = async (select) => {
    select.innerHTML = '<option value="">Đang tải NCC chữ ký số...</option>';
    const result = await apiJson('/api/tokens/suppliers');
    select.innerHTML = `<option value="">Chọn nhà cung cấp</option>${result.data.map(item => `<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`).join('')}`;
  };

  window.moNhapToken = function () {
    modal(`${modalHead('fa-cart-arrow-down', 'Nhập token', 'Ghi nhận số lượng từ nhà cung cấp và phiếu UNC.')}
      <form class="token-form" onsubmit="luuNhapToken(event)">
        <label>Nhà cung cấp chữ ký số <select name="nhaCungCap" required><option value="">Đang tải NCC chữ ký số...</option></select></label>
        <div class="token-form-grid"><label>Số lượng <input name="soLuong" type="number" min="1" max="1000000" required placeholder="0"></label><label>Đơn giá <input name="donGia" type="number" min="0" step="1" required placeholder="0"></label></div>
        <div class="token-form-grid"><label>Ngày nhập <input name="ngayNhap" type="date" value="${new Date().toISOString().slice(0, 10)}" required></label><label>Số hóa đơn <input name="soHoaDon" maxlength="100" placeholder="Không bắt buộc"></label></div>
        <div class="token-divider"><span>Thông tin UNC</span></div>
        <div class="token-form-grid"><label>Số phiếu UNC <input name="soPhieuUnc" maxlength="100" placeholder="VD: UNC-001"></label><label>Trạng thái <select name="trangThaiUnc"><option value="CHUA_CO">Chưa có UNC</option><option value="CHO_DUYET">Chờ duyệt</option><option value="DA_DUYET">Đã duyệt</option><option value="DA_THANH_TOAN">Đã thanh toán</option></select></label></div>
        <div class="token-form-grid"><label>Ngày thanh toán <input name="ngayThanhToanUnc" type="date"></label><label>Ảnh/chứng từ UNC <input name="tepUncFile" type="file" accept="image/*,.pdf"></label></div>
        <label>Ghi chú <textarea name="ghiChu" maxlength="2000" rows="3" placeholder="Nội dung giao dịch, thông tin chuyển khoản..."></textarea></label>
        <div class="token-form-actions"><button type="button" class="token-btn token-btn-ghost" onclick="dongModalToken()">Hủy</button><button class="token-btn token-btn-primary"><i class="fa-solid fa-clock"></i> Lưu phiếu · Chờ nhận</button></div>
      </form>`);
    taiNccChuKySo(document.querySelector('.token-modal select[name="nhaCungCap"]')).catch(error => showAppToast(error.message, 'Không thể tải nhà cung cấp'));
  };

  window.luuNhapToken = async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('[type="submit"],button:not([type])');
    const data = Object.fromEntries(new FormData(form));
    const file = form.elements.tepUncFile.files[0];
    if (file) {
      if (file.size > 3 * 1024 * 1024) return showAppToast('Chứng từ UNC tối đa 3 MB.', 'Tệp quá lớn');
      data.tepUnc = await docFileToken(file);
      data.tenTepUnc = file.name;
    }
    delete data.tepUncFile;
    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang lưu...';
    try {
      await apiJson('/api/tokens/imports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      dongModalToken();
      showAppToast('Đã lưu phiếu nhập. Token sẽ vào kho sau khi xác nhận Nhập kho.', 'Chờ Nhận');
      renderTokenManagement();
    } catch (error) { showAppToast(error.message, 'Không thể nhập token'); }
    finally { button.disabled = false; }
  };

  window.moCapPhatToken = function () {
    const kho = state.dashboard?.kho || [];
    modal(`${modalHead('fa-share-nodes', 'Cấp phát token', 'Chuyển từ tồn công ty sang tồn của nhân viên.')}
      <form class="token-form" onsubmit="luuCapPhatToken(event)">
        <label>Nhà cung cấp <select name="nhaCungCap" required><option value="">Chọn nhà cung cấp</option>${kho.map(item => `<option value="${escapeHtml(item.nhaCungCap)}">${escapeHtml(item.nhaCungCap)} · còn ${so(item.tonCongTy)}</option>`).join('')}</select></label>
        <label>Nhân viên nhận <select name="employeeId" required><option value="">Đang tải danh sách...</option></select></label>
        <label>Số lượng token <input name="soLuong" type="number" min="1" max="1000000" required placeholder="0"></label>
        <label>Ghi chú <textarea name="ghiChu" maxlength="2000" rows="3" placeholder="Lý do hoặc đợt cấp phát..."></textarea></label>
        <div class="token-form-actions"><button type="button" class="token-btn token-btn-ghost" onclick="dongModalToken()">Hủy</button><button class="token-btn token-btn-primary"><i class="fa-solid fa-check"></i> Xác nhận cấp phát</button></div>
      </form>`);
    apiJson('/api/tokens/employees').then(result => {
      const select = document.querySelector('.token-modal select[name="employeeId"]');
      if (select) select.innerHTML = `<option value="">Chọn nhân viên</option>${result.data.map(item => `<option value="${item._id}">${escapeHtml(item.name)}${item.department ? ` · ${escapeHtml(item.department)}` : ''}</option>`).join('')}`;
    }).catch(error => showAppToast(error.message, 'Không thể tải nhân viên'));
  };

  window.luuCapPhatToken = async function (event) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button:not([type])');
    const data = Object.fromEntries(new FormData(form));
    button.disabled = true;
    try {
      await apiJson('/api/tokens/allocations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      dongModalToken();
      showAppToast('Đã cấp phát token cho nhân viên.', 'Thành công');
      renderTokenManagement();
    } catch (error) { showAppToast(error.message, 'Không thể cấp phát'); }
    finally { button.disabled = false; }
  };

  window.xacNhanNhapKhoToken = async function (id) {
    if (!window.confirm('Xác nhận đã nhận đủ số lượng token từ NCC và nhập vào kho?')) return;
    try {
      const result = await apiJson(`/api/tokens/imports/${id}/receive`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' }
      });
      showAppToast(result.message || 'Đã nhập kho token.', 'Thành công');
      await renderTokenManagement();
    } catch (error) {
      showAppToast(error.message, 'Không thể nhập kho');
    }
  };

  window.moCapNhatUnc = function (id) {
    const item = state.dashboard?.giaoDichGanDay?.find(x => x._id === id) || state.ledger?.items?.find(x => x._id === id);
    if (!item || !coQuyenSua()) return;
    modal(`${modalHead('fa-file-circle-check', 'Cập nhật UNC', `${escapeHtml(item.nhaCungCap)} · ${so(item.soLuong)} token · ${tien(item.thanhTien)}`)}
      <form class="token-form" onsubmit="luuCapNhatUnc(event,'${id}')">
        <div class="token-unc-reader">
          ${item.coTepUnc ? `<button type="button" class="token-view-unc-btn" onclick="xemPhieuUncToken('${item._id}')"><i class="fa-solid fa-eye"></i> Xem phiếu UNC đã lưu</button>` : ''}
          <div class="token-unc-dropzone" id="tokenUncDropzone" tabindex="0" role="button" aria-label="Kéo thả chứng từ UNC để AI đọc thông tin">
            <span class="token-unc-reader-icon"><i class="fa-solid fa-cloud-arrow-up"></i></span>
            <div><strong>Kéo thả UNC, giấy báo Có hoặc biên lai vào đây</strong><span id="tokenUncFileLabel">Ảnh/PDF tối đa 3 MB · AI sẽ đọc và điền thông tin</span></div>
            <span class="token-unc-reader-badge"><i class="fa-solid fa-wand-magic-sparkles"></i> AI đọc tự động</span>
            <input id="tokenUncFile" name="tepUncFile" type="file" accept="image/*,.pdf" hidden>
          </div>
          <div id="tokenUncAiStatus" class="token-unc-ai-status" hidden></div>
        </div>
        <div class="token-form-grid"><label>Số phiếu UNC <input name="soPhieuUnc" maxlength="100" value="${escapeHtml(item.soPhieuUnc || '')}"></label><label>Trạng thái <select name="trangThaiUnc">${['CHUA_CO','CHO_DUYET','DA_DUYET','DA_THANH_TOAN','TU_CHOI'].map(key => `<option value="${key}" ${item.trangThaiUnc === key ? 'selected' : ''}>${trangThaiUnc(key)}</option>`).join('')}</select></label></div>
        <div class="token-form-grid"><label>Ngày thanh toán <input name="ngayThanhToanUnc" type="date" value="${item.ngayThanhToanUnc ? String(item.ngayThanhToanUnc).slice(0,10) : ''}"></label><label>Người nhận / ngân hàng <input name="tenNganHangUnc" maxlength="100" placeholder="AI tự điền hoặc nhập tay"></label></div>
        <label>Nội dung phiếu <textarea name="noiDungUnc" maxlength="500" rows="3">${escapeHtml(item.noiDungUnc || '')}</textarea></label>
        <div class="token-form-actions"><button type="button" class="token-btn token-btn-ghost" onclick="dongModalToken()">Hủy</button><button class="token-btn token-btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu trạng thái</button></div>
      </form>`);
    khoiTaoKhuVucUnc();
  };

  function khoiTaoKhuVucUnc() {
    const zone = document.getElementById('tokenUncDropzone');
    const input = document.getElementById('tokenUncFile');
    if (!zone || !input) return;
    const chon = () => input.click();
    zone.addEventListener('click', chon);
    zone.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        chon();
      }
    });
    zone.addEventListener('dragover', event => {
      event.preventDefault();
      zone.classList.add('is-dragover');
    });
    zone.addEventListener('dragleave', () => zone.classList.remove('is-dragover'));
    zone.addEventListener('drop', event => {
      event.preventDefault();
      zone.classList.remove('is-dragover');
      const file = event.dataTransfer?.files?.[0];
      if (file) nhanTepUncToken(input, file);
    });
    input.addEventListener('change', () => docUncTokenBangAi(input.files?.[0]));
  }

  function nhanTepUncToken(input, file) {
    if (typeof DataTransfer !== 'function') {
      docUncTokenBangAi(file);
      return;
    }
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    docUncTokenBangAi(file);
  }

  async function docUncTokenBangAi(file) {
    const status = document.getElementById('tokenUncAiStatus');
    const label = document.getElementById('tokenUncFileLabel');
    const zone = document.getElementById('tokenUncDropzone');
    if (!file || !status) return;
    if (file.size > 3 * 1024 * 1024) {
      status.hidden = false;
      status.className = 'token-unc-ai-status is-error';
      status.innerHTML = '<i class="fa-solid fa-triangle-exclamation"></i> Tệp tối đa 3 MB.';
      return;
    }

    window.xemPhieuUncToken = async function (id) {
      try {
        const response = await fetch(`/api/tokens/imports/${id}/unc-file`);
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.message || 'Không thể tải chứng từ UNC.');
        }
        const blob = await response.blob();
        const url = URL.createObjectURL(blob);
        const isPdf = blob.type === 'application/pdf';
        document.body.insertAdjacentHTML('beforeend', `<div class="token-file-viewer" onclick="if(event.target===this){URL.revokeObjectURL('${url}');this.remove()}"><section><div class="token-file-viewer-head"><strong>Phiếu UNC đã lưu</strong><button type="button" onclick="URL.revokeObjectURL('${url}');this.closest('.token-file-viewer').remove()"><i class="fa-solid fa-xmark"></i></button></div>${isPdf ? `<iframe src="${url}" title="Phiếu UNC"></iframe>` : `<img src="${url}" alt="Phiếu UNC">`}</section></div>`);
      } catch (error) {
        showAppToast(error.message, 'Không thể xem UNC');
      }
    };
    label.textContent = file.name;
    zone.classList.add('has-file');
    status.hidden = false;
    status.className = 'token-unc-ai-status is-loading';
    status.innerHTML = '<i class="fa-solid fa-wand-magic-sparkles fa-spin"></i> AI đang đọc mã giao dịch, ngày và nội dung chứng từ...';
    try {
      let dataUrl = await docFileToken(file);
      if (/^image\//i.test(file.type) && typeof window.nenTepTruocKhiTaiLen === 'function') {
        dataUrl = await window.nenTepTruocKhiTaiLen(file, { maxDimension: 1280, quality: 0.72, minCompressBytes: 40 * 1024, preferWebp: true });
      }
      const result = await apiJson('/api/orders/unc/doc-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duLieuTep: dataUrl })
      });
      const form = status.closest('form');
      const data = result.data || {};
      if (data.maGiaoDich) form.elements.soPhieuUnc.value = data.maGiaoDich;
      if (data.ngayThanhToan) form.elements.ngayThanhToanUnc.value = data.ngayThanhToan;
      if (data.tenNganHang) form.elements.tenNganHangUnc.value = data.tenNganHang;
      if (data.noiDungGop || data.noiDungChuyenKhoan) {
        form.elements.noiDungUnc.value = data.noiDungGop || data.noiDungChuyenKhoan;
      }
      status.className = 'token-unc-ai-status is-success';
      status.innerHTML = '<i class="fa-solid fa-circle-check"></i> AI đã điền thông tin từ chứng từ. Vui lòng kiểm tra lại trước khi lưu.';
    } catch (error) {
      status.className = 'token-unc-ai-status is-error';
      status.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> ${escapeHtml(error.message || 'AI chưa đọc được chứng từ. Có thể nhập tay.')}`;
    }
  }

  window.luuCapNhatUnc = async function (event, id) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    const file = form.elements.tepUncFile.files[0];
    if (file) {
      if (file.size > 3 * 1024 * 1024) return showAppToast('Chứng từ UNC tối đa 3 MB.', 'Tệp quá lớn');
      data.tepUnc = await docFileToken(file);
      data.tenTepUnc = file.name;
    }
    delete data.tepUncFile;
    delete data.tenNganHangUnc;
    try {
      await apiJson(`/api/tokens/imports/${id}/unc`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      dongModalToken();
      showAppToast('Đã cập nhật UNC.', 'Thành công');
      renderTokenManagement();
    } catch (error) { showAppToast(error.message, 'Không thể cập nhật UNC'); }
  };

  window.datNguongToken = async function (id, hienTai) {
    const giaTri = window.prompt('Nhập số lượng tồn tối thiểu để cảnh báo bổ sung:', String(hienTai || 20));
    if (giaTri === null) return;
    try {
      await apiJson(`/api/tokens/warehouse/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nguongCanhBao: Number(giaTri) }) });
      showAppToast('Đã cập nhật ngưỡng cảnh báo.', 'Thành công');
      renderTokenManagement();
    } catch (error) { showAppToast(error.message, 'Không thể cập nhật'); }
  };

  function docFileToken(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Không thể đọc tệp UNC.'));
      reader.readAsDataURL(file);
    });
  }
})();
