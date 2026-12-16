(function () {
  const KHOA_TOKEN = 'datags_auth_token';
  const KHOA_GHI_NHO_USER = 'datags_remembered_user';
  const KHOA_MOC_DOC_THONG_BAO = 'datags_last_read_notif';
  const CAU_HINH_NEN_TEP = { maxDimension: 1600, quality: 0.78, minCompressBytes: 120 * 1024, preferWebp: true };
  const CAU_HINH_NEN_UNC = { maxDimension: 1280, quality: 0.72, minCompressBytes: 40 * 1024, preferWebp: true };

  const trangThai = {
    token: localStorage.getItem(KHOA_TOKEN) || '',
    nguoiDung: null,
    cauHinhMobile: { version: '1.0.0', hoTroNhieuSanPham: false, taoDonNhieuSanPham: false, uncNhieuSanPham: false },
    tabHienTai: 'don-hang',
    donHang: {
      trang: 1,
      gioiHan: 20,
      tuKhoa: '',
      status: 'ALL',
      year: 'ALL',
      month: 'ALL',
      ncc: 'ALL',
      employee: 'ALL',
      paymentStatus: 'ALL',
      tongTrang: 1,
      coThem: false,
      boLocOptions: null,
      boDieuKhien: null
    },
    unc: {
      trang: 1,
      gioiHan: 20,
      status: 'Chờ Duyệt',
      tongTrang: 1,
      boDieuKhien: null
    },
    taoDon: {
      buoc: 1,
      sanPhamChon: null,
      danhSachSp: [],
      tepDinhKem: {},
      boDieuKhienGoi: null,
      boDieuKhienNv: null
    },
    chiTietDon: null,
    suaDon: { don: null, tepMoi: {} },
    guiUnc: { don: null, tenTep: '', duLieuTep: '', maBamTep: '', phanBo: [] },
    lichSu: { donId: '', nhom: 'tong', tatCa: [] },
    congNo: {
      nam: new Date().getFullYear(),
      thang: 0,
      employeeId: '',
      subTab: 'tong-quan',
      trangDon: 1,
      tongTrangDon: 1,
      daTaiOptions: false,
      boDieuKhien: null
    },
    dashboard: {
      cheDo: 'day',
      nam: new Date().getFullYear(),
      thang: new Date().getMonth() + 1,
      quy: Math.floor(new Date().getMonth() / 3) + 1,
      duLieu: null,
      boDieuKhien: null
    },
    giaoNhan: {
      trang: 1,
      tuKhoa: '',
      status: '',
      coThem: false,
      daTaiOptions: false,
      boDieuKhien: null,
      phieuDangMo: null
    }
  };

  const $ = id => document.getElementById(id);

  function thoatHtml(giaTri) {
    return String(giaTri ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function dinhDangTien(so) {
    const giaTri = Number(so);
    if (!Number.isFinite(giaTri)) return '0 đ';
    return `${Math.round(giaTri).toLocaleString('vi-VN')} đ`;
  }

  function ngayHomNayIso() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function layTenKhach(don) {
    return don?.['Tên Công Ty '] || don?.['Tên Khách Hàng'] || 'Khách lẻ';
  }

  function taoDongTenKhachHang(don) {
    const congTy = String(don?.['Tên Công Ty '] || '').trim();
    const khach = String(don?.['Tên Khách Hàng'] || '').trim();
    if (congTy && khach && congTy.toLowerCase() !== khach.toLowerCase()) {
      return `<div class="phu-de ten-khach-gold">KH: ${thoatHtml(khach)}</div>`;
    }
    return '';
  }

  async function saoChepVanBan(text) {
    const chuoi = String(text || '').trim();
    if (!chuoi) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(chuoi);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = chuoi;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-9999px;left:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (_) {
      return false;
    }
  }

  function taoNoiDungCopyDon(don) {
    if (!don) return '';
    const goi = Array.isArray(don.chiTietSanPham) && don.chiTietSanPham.length
      ? don.chiTietSanPham.map(sp => `${sp.tenSanPham || sp.ncc || 'Sản phẩm'} (x${sp.soLuong || 1})`).join(', ')
      : String(don['Gói '] || '').trim();
    const cacDong = [];
    if (don['Tên Công Ty ']) cacDong.push(`Công ty: ${String(don['Tên Công Ty ']).trim()}`);
    if (don.MST) cacDong.push(`MST: ${String(don.MST).trim()}`);
    if (don['Tên Khách Hàng']) cacDong.push(`Khách hàng: ${String(don['Tên Khách Hàng']).trim()}`);
    if (goi) cacDong.push(`Gói: ${goi}`);
    if (don['Thành Tiền'] !== undefined) cacDong.push(`Số tiền: ${dinhDangTien(don['Thành Tiền'])}`);
    return cacDong.join('\n');
  }

  async function saoChepThongTinDon(don) {
    const noiDung = taoNoiDungCopyDon(don);
    if (!noiDung) return hienThongBao('Không có thông tin để copy', 'loi');
    const ok = await saoChepVanBan(noiDung);
    if (ok) hienThongBao('Đã copy thông tin đơn hàng', 'thanh-cong');
    else hienThongBao('Trình duyệt không hỗ trợ copy tự động', 'loi');
  }

  function layClassThanhToan(ht) {
    const chu = String(ht || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!chu || chu.includes('chua thanh toan')) return 'do';
    if (chu.includes('chuyen') || chu.includes('tien mat')) return 'xanh-la';
    return 'vang';
  }

  function layNhanTrangThaiClass(tt) {
    const chu = String(tt || '').toLowerCase();
    if (chu.includes('đã duyệt') || chu.includes('kích hoạt') || chu.includes('hoàn tất')) return 'xanh-la';
    if (chu.includes('từ chối') || chu.includes('hủy')) return 'do';
    if (chu.includes('chờ')) return 'vang';
    return 'xanh-duong';
  }

  let henAnToast = null;
  function hienThongBao(noiDung, loai = '') {
    const el = $('toastThongBao');
    if (!el) return;
    el.textContent = noiDung;
    el.className = `toast-thong-bao ${loai}`.trim();
    el.hidden = false;
    clearTimeout(henAnToast);
    henAnToast = setTimeout(() => { el.hidden = true; }, 3200);
  }

  function laAdmin() {
    return trangThai.nguoiDung?.role?.name === 'Admin';
  }

  function laNhapLieu() {
    return trangThai.nguoiDung?.role?.name === 'Nhập Liệu';
  }

  function coQuyen(maQuyen) {
    if (laAdmin()) return true;
    const role = trangThai.nguoiDung?.role;
    const ds = role?.permissions || [];
    if (Array.isArray(ds) && ds.includes(maQuyen)) return true;
    if (role?.accessControl?.version === 1) {
      const actions = role.accessControl.resources?.orders?.actions || [];
      if (maQuyen === 'view_orders') return actions.includes('view') || actions.includes('full');
      if (maQuyen === 'manage_orders') return actions.includes('create') || actions.includes('edit') || actions.includes('full');
    }
    return false;
  }

  function phamViDon() {
    return trangThai.nguoiDung?.role?.dataScopes?.orders || 'all';
  }

  function duocXemUnc() {
    if (laAdmin() || coQuyen('view_debts')) return true;
    return (phamViDon() === 'own' || laNhapLieu()) && coQuyen('view_orders');
  }

  function duocGuiUnc() {
    if (laAdmin()) return true;
    return (phamViDon() === 'own' || laNhapLieu()) && coQuyen('manage_orders');
  }

  function duocXemCongNoNv() {
    if (laAdmin() || coQuyen('view_debts')) return true;
    const roleName = trangThai.nguoiDung?.role?.name || '';
    const ownScope = phamViDon() === 'own' || ['Nhân Viên', 'Chỉ Xem'].includes(roleName);
    return ownScope && Boolean(String(trangThai.nguoiDung?.employee?.name || '').trim());
  }

  function duocTaoGiaoNhan() {
    return laAdmin() || (coQuyen('view_orders') && coQuyen('manage_orders'));
  }

  function duocNopHoSo() {
    return laAdmin();
  }

  async function goiApi(url, tuyChon = {}) {
    const headers = { ...(tuyChon.headers || {}) };
    if (trangThai.token) headers.Authorization = `Bearer ${trangThai.token}`;
    if (tuyChon.body && typeof tuyChon.body === 'object' && !(tuyChon.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, {
      ...tuyChon,
      headers,
      body: tuyChon.body && typeof tuyChon.body === 'object' && !(tuyChon.body instanceof FormData)
        ? JSON.stringify(tuyChon.body)
        : tuyChon.body
    });
    const duLieu = await res.json().catch(() => ({}));
    if (res.status === 401) {
      dangXuat(false);
      throw new Error('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
    }
    if (!res.ok || duLieu.success === false) {
      const loi = new Error(duLieu.message || `Lỗi máy chủ (${res.status})`);
      loi.status = res.status;
      loi.code = duLieu.code;
      loi.data = duLieu.data;
      throw loi;
    }
    return duLieu;
  }

  function moSheet(id) {
    const el = $(id);
    if (el) el.hidden = false;
  }

  function dongSheet(id) {
    const el = $(id);
    if (el) el.hidden = true;
  }

  function hienManDangNhap() {
    $('manDangNhap').hidden = false;
    $('khungApp').hidden = true;
  }

  function hienKhungApp() {
    $('manDangNhap').hidden = true;
    $('khungApp').hidden = false;
  }

  function dangXuat(baoThongBao = true) {
    trangThai.token = '';
    trangThai.nguoiDung = null;
    localStorage.removeItem(KHOA_TOKEN);
    hienManDangNhap();
    if (baoThongBao) hienThongBao('Đã đăng xuất');
  }

  function capNhatQuyenGiaoDien() {
    const taoDon = coQuyen('manage_orders');
    const xemCongNo = duocXemCongNoNv();
    const xemUnc = duocXemUnc();
    const xemThongBao = coQuyen('view_notifications');
    const xemDon = coQuyen('view_orders');
    $('fabTaoDon').hidden = !taoDon || !['tong-quan', 'don-hang'].includes(trangThai.tabHienTai);
    $('navCongNo').hidden = !xemCongNo;
    $('navUnc').hidden = !xemUnc;
    const xemHoSo = laAdmin() || coQuyen('view_customers');
    $('btnMoGiaoNhan').hidden = !xemDon;
    $('btnShortcutGiaoNhan').hidden = !xemDon;
    $('btnMoHoSo').hidden = !xemHoSo;
    $('btnShortcutHoSo').hidden = !xemHoSo;
    $('btnMoTaoGiaoNhan').hidden = !taoDon;
    $('btnMoThongBao').hidden = !xemThongBao;
    $('btnMoGuiUncNhanh').hidden = !duocGuiUnc();
    window.MobileHoSo?.dongBoQuyen();

    const u = trangThai.nguoiDung || {};
    const hoTen = u.employee?.name || u.username || 'Người dùng';
    $('tkHoTen').textContent = hoTen;
    $('tkVaiTro').textContent = `Vai trò: ${u.role?.name || 'Nhân viên'}`;
    $('tkTenDangNhap').textContent = `Tài khoản: ${u.username || ''}`;
    $('avatarChu').textContent = hoTen.trim().slice(0, 2).toUpperCase() || 'GS';
    $('tkPhienBan').textContent = `v${String(trangThai.cauHinhMobile.version || '1.0.0').replace(/^v/i, '')}`;

    const laStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
    $('huongDanCaiApp').hidden = laStandalone;
  }

  function chuyenTab(tab) {
    trangThai.tabHienTai = tab;
    const banDo = {
      'tong-quan': { man: 'manTongQuan', tieuDe: 'Tổng quan', phuDe: 'Bảng điều khiển nhanh' },
      'don-hang': { man: 'manDonHang', tieuDe: 'Đơn hàng', phuDe: 'Tra cứu & cập nhật nhanh' },
      'tao-don': { man: 'manTaoDon', tieuDe: 'Tạo đơn mới', phuDe: 'Nhập đơn hàng 3 bước' },
      'cong-no': { man: 'manCongNo', tieuDe: 'Công nợ NV', phuDe: 'Kiểm tra công nợ & đối soát' },
      'unc': { man: 'manUnc', tieuDe: 'Uỷ nhiệm chi', phuDe: 'Theo dõi & duyệt UNC' },
      'tai-khoan': { man: 'manTaiKhoan', tieuDe: 'Tài khoản', phuDe: 'Thông tin & cài đặt' }
    };
    Object.values(banDo).forEach(item => { $(item.man).hidden = true; });
    const hienTai = banDo[tab] || banDo['tong-quan'];
    $(hienTai.man).hidden = false;
    $('tieuDeTrang').textContent = hienTai.tieuDe;
    $('phuDeTrang').textContent = hienTai.phuDe;

    document.querySelectorAll('.tab-day').forEach(btn => {
      btn.classList.toggle('dang-chon', btn.dataset.tab === tab);
    });
    if ($('fabTaoDon')) {
      $('fabTaoDon').hidden = !coQuyen('manage_orders') || !['tong-quan', 'don-hang'].includes(tab);
    }

    if (tab === 'tong-quan') taiBangDieuKhien();
    if (tab === 'don-hang') taiDanhSachDon();
    if (tab === 'cong-no') khoiTaoVaTaiCongNoNv();
    if (tab === 'unc') taiDanhSachUnc();
    if (tab === 'tao-don') khoiTaoTabTaoDon();
  }

  // ==================== ĐĂNG NHẬP & KHỞI TẠO ====================
  async function taiPhienBanDangNhap() {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (data?.version && $('dnPhienBan')) {
        $('dnPhienBan').textContent = `v${String(data.version).replace(/^v/i, '')}`;
      }
    } catch (_) {}
  }

  async function khoiTaoUngDung() {
    taiPhienBanDangNhap();
    const tenDaLuu = localStorage.getItem(KHOA_GHI_NHO_USER) || '';
    if (tenDaLuu && $('inpTaiKhoan')) {
      $('inpTaiKhoan').value = tenDaLuu;
      if ($('chkGhiNhoTaiKhoan')) $('chkGhiNhoTaiKhoan').checked = true;
    }
    if (!trangThai.token) {
      hienManDangNhap();
      return;
    }
    try {
      const [meRes, cfgRes] = await Promise.all([
        goiApi('/api/auth/me'),
        goiApi('/api/orders/mobile-config').catch(() => ({ data: trangThai.cauHinhMobile }))
      ]);
      trangThai.nguoiDung = meRes.user;
      if (cfgRes?.data) trangThai.cauHinhMobile = { ...trangThai.cauHinhMobile, ...cfgRes.data };
      capNhatQuyenGiaoDien();
      window.MobileGoku?.dongBoNguoiDung(trangThai.nguoiDung);
      hienKhungApp();
      chuyenTab('tong-quan');
      if (duocXemUnc()) capNhatBadgeUnc();
      if (coQuyen('view_notifications')) {
        dangKyServiceWorkerVaPush();
        capNhatSoThongBaoChuaDoc();
        setInterval(capNhatSoThongBaoChuaDoc, 60000);
        if (new URLSearchParams(window.location.search).get('moThongBao') === '1') {
          moSheetThongBao();
        }
      }
    } catch (_) {
      hienManDangNhap();
    }
  }

  async function xuLyDangNhap(e) {
    e.preventDefault();
    const btn = $('btnDangNhap');
    const hopLoi = $('loiDangNhap');
    hopLoi.hidden = true;
    btn.disabled = true;
    btn.textContent = 'Đang đăng nhập...';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: $('inpTaiKhoan').value.trim(),
          password: $('inpMatKhau').value
        })
      });
      const duLieu = await res.json().catch(() => ({}));
      if (!res.ok || !duLieu.success || !duLieu.token) {
        throw new Error(duLieu.message || 'Đăng nhập thất bại.');
      }
      trangThai.token = duLieu.token;
      localStorage.setItem(KHOA_TOKEN, duLieu.token);
      const taiKhoanNhap = $('inpTaiKhoan').value.trim();
      if ($('chkGhiNhoTaiKhoan')?.checked && taiKhoanNhap) {
        localStorage.setItem(KHOA_GHI_NHO_USER, taiKhoanNhap);
      } else {
        localStorage.removeItem(KHOA_GHI_NHO_USER);
      }
      $('inpMatKhau').value = '';
      await khoiTaoUngDung();
      hienThongBao('Đăng nhập thành công', 'thanh-cong');
    } catch (loi) {
      hopLoi.textContent = loi.message;
      hopLoi.hidden = false;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Đăng nhập';
    }
  }

  // ==================== TAB ĐƠN HÀNG ====================
  function taoQueryDonHang() {
    const p = new URLSearchParams();
    p.set('page', String(trangThai.donHang.trang));
    p.set('limit', String(trangThai.donHang.gioiHan));
    if (trangThai.donHang.tuKhoa) p.set('q', trangThai.donHang.tuKhoa);
    if (trangThai.donHang.status !== 'ALL') p.set('status', trangThai.donHang.status);
    if (trangThai.donHang.year !== 'ALL') p.set('year', trangThai.donHang.year);
    if (trangThai.donHang.month !== 'ALL') p.set('month', trangThai.donHang.month);
    if (trangThai.donHang.ncc !== 'ALL') p.set('ncc', trangThai.donHang.ncc);
    if (trangThai.donHang.employee !== 'ALL') p.set('employee', trangThai.donHang.employee);
    if (trangThai.donHang.paymentStatus !== 'ALL') p.set('paymentStatus', trangThai.donHang.paymentStatus);
    return p.toString();
  }

  function capNhatChamBoLoc() {
    const dh = trangThai.donHang;
    const coLoc = dh.year !== 'ALL' || dh.month !== 'ALL' || dh.ncc !== 'ALL' || dh.employee !== 'ALL' || dh.paymentStatus !== 'ALL';
    $('chamBoLoc').hidden = !coLoc;
  }

  async function taiDanhSachDon() {
    const container = $('danhSachDon');
    const thongTin = $('thongTinDanhSachDon');
    const phanTrang = $('phanTrangDon');
    if (trangThai.donHang.boDieuKhien) trangThai.donHang.boDieuKhien.abort();
    const controller = new AbortController();
    trangThai.donHang.boDieuKhien = controller;

    container.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div><div class="khung-cho"></div>';
    phanTrang.hidden = true;

    try {
      const res = await goiApi(`/api/orders?${taoQueryDonHang()}`, { signal: controller.signal });
      const data = res.data || {};
      const items = data.items || [];
      trangThai.donHang.tongTrang = data.totalPages || 1;
      trangThai.donHang.coThem = Boolean(data.hasMore);

      const tongText = data.total != null ? `${data.total.toLocaleString('vi-VN')} đơn hàng` : `${items.length} đơn`;
      thongTin.textContent = `Hiển thị ${items.length} / ${tongText}`;

      if (!items.length) {
        container.innerHTML = '<div class="trang-thai-rong">Không tìm thấy đơn hàng phù hợp.</div>';
        return;
      }

      container.innerHTML = items.map((don, idx) => {
        const maDon = thoatHtml(don['Mã Đơn Hàng'] || '---');
        const tenKhach = thoatHtml(layTenKhach(don));
        const mst = thoatHtml(don.MST || '---');
        const goi = thoatHtml(don['Gói '] || (Array.isArray(don.chiTietSanPham) ? `${don.chiTietSanPham.length} sản phẩm` : '---'));
        const nv = thoatHtml(don['Nhân Viên Đăng Ký'] || '---');
        const tt = thoatHtml(don['TÌNH TRẠNG'] || 'MỚI');
        const ngay = thoatHtml(don['Ngày Đăng Ký'] || '');
        const thanhTien = don['Thành Tiền'] !== undefined ? dinhDangTien(don['Thành Tiền']) : '';
        const hinhThucTt = don['Hình Thức Thanh Toán'] || 'Chưa Thanh Toán';
        const congTyRaw = String(don['Tên Công Ty '] || '').trim();
        const khachRaw = String(don['Tên Khách Hàng'] || '').trim();
        const coKhachRieng = Boolean(congTyRaw && khachRaw && congTyRaw.toLowerCase() !== khachRaw.toLowerCase());
        const dongKhachVaNv = coKhachRieng
          ? `<div class="phu-de"><span class="ten-khach-gold">KH: ${thoatHtml(khachRaw)}</span> • NV: ${nv}</div>`
          : `<div class="phu-de">NV: ${nv}</div>`;
        return `
          <article class="the-don" data-order-id="${thoatHtml(don._id)}">
            <div class="the-dau">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <span class="ma-don">${maDon}</span>
                ${ngay ? `<span class="phu-de" style="margin:0;">${ngay}</span>` : ''}
              </div>
              <span class="nhan-tt ${layNhanTrangThaiClass(tt)}">${tt}</span>
            </div>
            <div class="ten-khach">${tenKhach}</div>
            ${dongKhachVaNv}
            <div class="phu-de">MST: ${mst} • ${goi}</div>
            <div class="the-chan">
              <span class="nhan-tt ${layClassThanhToan(hinhThucTt)}">${thoatHtml(hinhThucTt)}</span>
              <span class="so-tien">${thanhTien}</span>
            </div>
            <div class="the-hanh-dong-don">
              ${duocTaoGiaoNhan() ? `
                <button type="button" class="nut-thao-tac-don nut-giao-nhan" data-gn-order="${idx}" title="Tạo giao nhận từ đơn">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg>
                  Giao nhận
                </button>
              ` : ''}
              ${duocNopHoSo() ? `
                <button type="button" class="nut-thao-tac-don nut-nop-hs" data-hs-order="${idx}" title="Nộp hồ sơ từ đơn">
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.93a2 2 0 0 1-1.66-.9l-.82-1.2A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13c0 1.1.9 2 2 2Z"/><path d="M12 10v6"/><path d="m9.5 13 2.5-3 2.5 3"/></svg>
                  Nộp HS
                </button>
              ` : ''}
              <button type="button" class="nut-thao-tac-don nut-copy-don" data-copy-order="${idx}" title="Copy thông tin đơn">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
                Copy
              </button>
            </div>
          </article>
        `;
      }).join('');
      container._items = items;

      phanTrang.hidden = false;
      $('nhanTrangDon').textContent = `Trang ${trangThai.donHang.trang} / ${trangThai.donHang.tongTrang}`;
      $('btnTrangTruocDon').disabled = trangThai.donHang.trang <= 1;
      $('btnTrangSauDon').disabled = !trangThai.donHang.coThem && trangThai.donHang.trang >= trangThai.donHang.tongTrang;
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      container.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function moBoLocDon() {
    moSheet('sheetBoLocDon');
    if (!trangThai.donHang.boLocOptions) {
      try {
        const res = await goiApi('/api/orders/filter-options');
        trangThai.donHang.boLocOptions = res.data || {};
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
        return;
      }
    }
    const opt = trangThai.donHang.boLocOptions;
    const dienSelect = (id, ds, giaTriHienTai) => {
      const sel = $(id);
      sel.innerHTML = '<option value="ALL">Tất cả</option>' + (ds || []).map(v => `<option value="${thoatHtml(v)}">${thoatHtml(v)}</option>`).join('');
      sel.value = giaTriHienTai || 'ALL';
    };
    dienSelect('locNam', opt.years, trangThai.donHang.year);
    dienSelect('locNcc', opt.nccs, trangThai.donHang.ncc);
    dienSelect('locNhanVien', opt.employees, trangThai.donHang.employee);
    dienSelect('locThanhToan', opt.paymentMethods, trangThai.donHang.paymentStatus);
    $('locThang').value = trangThai.donHang.month;
    $('locGioiHan').value = String(trangThai.donHang.gioiHan);
  }

  // ==================== CHI TIẾT ĐƠN HÀNG & SỬA ĐƠN ====================
  async function moChiTietDon(orderId) {
    $('ctTieuDe').textContent = 'Đang tải...';
    $('ctNoiDung').innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    $('ctChan').innerHTML = '';
    moSheet('sheetChiTietDon');

    try {
      const res = await goiApi(`/api/orders/detail/${encodeURIComponent(orderId)}`);
      const don = res.data;
      const quyTrinh = res.quyTrinh;
      trangThai.chiTietDon = don;
      $('ctTieuDe').textContent = `Đơn ${don['Mã Đơn Hàng'] || ''}`;

      const dong = (nhan, giaTri) => {
        if (giaTri === undefined || giaTri === null || giaTri === '') return '';
        return `<div class="dong-chi-tiet"><span>${thoatHtml(nhan)}</span><strong>${thoatHtml(giaTri)}</strong></div>`;
      };

      const truongTep = ['Hợp Đồng / GDK', 'Xác Nhận/ BBBG', 'GPKD', 'CCCD', 'File tong', 'FILE ĐÍNH KÈM'];
      const tepCoSan = truongTep.filter(f => don[f] === '__HAS_ATTACHMENT__');

      let htmlSanPham = '';
      if (Array.isArray(don.chiTietSanPham) && don.chiTietSanPham.length) {
        htmlSanPham = `
          <div class="nhom-chi-tiet">
            <h4>Sản phẩm (${don.chiTietSanPham.length})</h4>
            ${don.chiTietSanPham.map(sp => `
              <div class="dong-chi-tiet">
                <span>${thoatHtml(sp.tenSanPham || sp.ncc || 'Sản phẩm')} (x${thoatHtml(sp.soLuong || 1)})</span>
                <strong>${sp.thanhTien !== undefined ? dinhDangTien(sp.thanhTien) : thoatHtml(sp.trangThai || '')}</strong>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        htmlSanPham = `
          <div class="nhom-chi-tiet">
            <h4>Sản phẩm & Dịch vụ</h4>
            ${dong('Loại sản phẩm', don['Loại Sản Phẩm'])}
            ${dong('NCC', don.NCC)}
            ${dong('Hình thức', don['Hình Thức'])}
            ${dong('Gói', don['Gói '])}
          </div>
        `;
      }

      const sdtRaw = String(don.SĐT || '').trim();
      const sdtHtml = sdtRaw
        ? `<div class="dong-chi-tiet"><span>SĐT</span><a href="tel:${thoatHtml(sdtRaw)}">${thoatHtml(sdtRaw)}</a></div>`
        : '';

      const htmlTep = tepCoSan.length ? `
        <div class="nhom-chi-tiet">
          <h4>Tệp đính kèm (${tepCoSan.length})</h4>
          <div class="luoi-hanh-dong">
            ${tepCoSan.map(f => `<button type="button" class="nut nut-nho nut-phu" data-view-attach="${thoatHtml(f)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg> ${thoatHtml(f)}</button>`).join('')}
          </div>
        </div>
      ` : '';

      const htmlQuyTrinh = quyTrinh?.buocHienTai ? `
        <div class="nhom-chi-tiet">
          <h4>Quy trình xử lý</h4>
          ${dong('Bước hiện tại', quyTrinh.buocHienTai)}
          ${dong('Tiến độ', quyTrinh.moTa || '')}
        </div>
      ` : '';

      $('ctNoiDung').innerHTML = `
        <div class="nhom-chi-tiet">
          <h4>Thông tin khách hàng</h4>
          ${dong('Mã đơn', don['Mã Đơn Hàng'])}
          ${dong('Tình trạng', don['TÌNH TRẠNG'])}
          ${dong('Khách hàng', don['Tên Khách Hàng'])}
          ${dong('Công ty', don['Tên Công Ty '])}
          ${dong('MST', don.MST)}
          ${sdtHtml}
          ${dong('Email', don.Email)}
          ${dong('Địa chỉ', don['Địa Chỉ'])}
          ${dong('NV đăng ký', don['Nhân Viên Đăng Ký'])}
          ${dong('Ngày đăng ký', don['Ngày Đăng Ký'])}
          ${dong('Ghi chú', don['Ghi Chú'])}
        </div>
        ${htmlSanPham}
        <div class="nhom-chi-tiet">
          <h4>Thanh toán & Công nợ</h4>
          ${don['Thành Tiền'] !== undefined ? dong('Thành tiền', dinhDangTien(don['Thành Tiền'])) : ''}
          ${don['Thực Thu'] !== undefined ? dong('Thực thu', dinhDangTien(don['Thực Thu'])) : ''}
          ${don['KH Thanh Toán'] !== undefined ? dong('KH thanh toán', dinhDangTien(don['KH Thanh Toán'])) : ''}
          ${don['Còn lại'] !== undefined ? dong('Còn lại', dinhDangTien(don['Còn lại'])) : ''}
          ${dong('Hình thức TT', don['Hình Thức Thanh Toán'])}
          ${dong('Trạng thái UNC', don['Trạng Thái UNC'])}
        </div>
        ${htmlQuyTrinh}
        ${htmlTep}
      `;

      const nutHanhDong = [];
      if (coQuyen('manage_orders')) {
        nutHanhDong.push('<button type="button" class="nut nut-chinh" id="btnCtSuaDon">Sửa đơn</button>');
      }
      if (duocTaoGiaoNhan()) {
        nutHanhDong.push('<button type="button" class="nut nut-phu" id="btnCtGiaoNhan">Giao nhận</button>');
      }
      if (duocNopHoSo()) {
        nutHanhDong.push('<button type="button" class="nut nut-phu" id="btnCtNopHoSo">Nộp HS</button>');
      }
      nutHanhDong.push('<button type="button" class="nut nut-phu" id="btnCtLichSu">Lịch sử</button>');

      $('ctChan').innerHTML = `<div class="luoi-hanh-dong">${nutHanhDong.join('')}</div>`;
      $('btnCtSuaDon')?.addEventListener('click', () => moSuaDon(don));
      $('btnCtGiaoNhan')?.addEventListener('click', () => moTaoGiaoNhanTuDon(don));
      $('btnCtNopHoSo')?.addEventListener('click', () => moNopHoSoTuDon(don));
      $('btnCtLichSu')?.addEventListener('click', () => moLichSuDon(don._id));
    } catch (loi) {
      $('ctNoiDung').innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function xemTepDinhKem(orderId, field) {
    try {
      hienThongBao('Đang tải tệp...');
      const res = await goiApi(`/api/orders/detail/${encodeURIComponent(orderId)}/attachment?field=${encodeURIComponent(field)}`);
      moLightbox(field, res.data?.dataUrl);
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  function moLightbox(tieuDe, dataUrl) {
    if (!dataUrl) return hienThongBao('Không có dữ liệu tệp.', 'loi');
    $('lightboxTieuDe').textContent = tieuDe || 'Xem tệp';
    $('lightboxTaiXuong').href = dataUrl;
    const noiDung = $('lightboxNoiDung');
    if (String(dataUrl).startsWith('data:application/pdf')) {
      noiDung.innerHTML = `<iframe src="${dataUrl}" title="${thoatHtml(tieuDe)}"></iframe>`;
    } else {
      noiDung.innerHTML = `<img src="${dataUrl}" alt="${thoatHtml(tieuDe)}">`;
    }
    moSheet('lightboxTep');
  }

  function moSuaDon(don) {
    trangThai.suaDon = { don, tepMoi: {} };
    $('sdTieuDe').textContent = `Sửa ${don['Mã Đơn Hàng'] || ''}`;
    $('sdTenKh').value = don['Tên Khách Hàng'] || '';
    $('sdTenCongTy').value = don['Tên Công Ty '] || '';
    $('sdSdt').value = don.SĐT || '';
    $('sdEmail').value = don.Email || '';
    $('sdDiaChi').value = don['Địa Chỉ'] || '';
    $('sdTinhTrang').value = don['TÌNH TRẠNG'] || 'MỚI';
    $('sdHinhThucThanhToan').value = don['Hình Thức Thanh Toán'] || 'Chưa Thanh Toán';
    $('sdGhiChu').value = don['Ghi Chú'] || '';

    document.querySelectorAll('#luoiTepSuaDon .o-chon-tep').forEach(label => {
      label.classList.remove('co-tep');
      const input = label.querySelector('input');
      const small = label.querySelector('small');
      if (input) input.value = '';
      if (small) small.textContent = 'Giữ nguyên';
    });
    moSheet('sheetSuaDon');
  }

  async function luuSuaDon() {
    const don = trangThai.suaDon.don;
    if (!don) return;
    const btn = $('btnLuuSuaDon');
    btn.disabled = true;
    btn.textContent = 'Đang lưu...';
    try {
      const payload = { trangThaiDonCu: don['TÌNH TRẠNG'] || 'Soạn Hồ Sơ' };
      const ganNeuDoi = (truong, giaTriMoi) => {
        if (String(giaTriMoi ?? '') !== String(don[truong] ?? '')) payload[truong] = giaTriMoi;
      };
      ganNeuDoi('Tên Khách Hàng', $('sdTenKh').value.trim());
      ganNeuDoi('Tên Công Ty ', $('sdTenCongTy').value.trim());
      ganNeuDoi('SĐT', $('sdSdt').value.trim());
      ganNeuDoi('Email', $('sdEmail').value.trim());
      ganNeuDoi('Địa Chỉ', $('sdDiaChi').value.trim());
      ganNeuDoi('TÌNH TRẠNG', $('sdTinhTrang').value);
      ganNeuDoi('Hình Thức Thanh Toán', $('sdHinhThucThanhToan').value);
      ganNeuDoi('Ghi Chú', $('sdGhiChu').value.trim());
      Object.entries(trangThai.suaDon.tepMoi).forEach(([k, v]) => {
        if (v) payload[k] = v;
      });

      await goiApi(`/api/orders/update/${encodeURIComponent(don._id)}`, { method: 'PUT', body: payload });
      dongSheet('sheetSuaDon');
      hienThongBao('Đã cập nhật đơn hàng', 'thanh-cong');
      await moChiTietDon(don._id);
      taiDanhSachDon();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu thay đổi';
    }
  }

  // ==================== TẠO ĐƠN MỚI (3 BƯỚC) ====================
  let daKhoiTaoTaoDon = false;
  function khoiTaoTabTaoDon() {
    if (!$('tdNgayDangKy').value) $('tdNgayDangKy').value = ngayHomNayIso();
    if (!$('tdTinhTrang').value) $('tdTinhTrang').value = 'Soạn Hồ Sơ';
    const nhieuSp = Boolean(trangThai.cauHinhMobile.taoDonNhieuSanPham);
    $('khuVucMotSanPham').hidden = nhieuSp;
    $('khuVucNhieuSanPham').hidden = !nhieuSp;

    const btnNv = $('btnChonNhanVien');
    const nhanNv = $('nhanNhanVienChon');
    if (phamViDon() === 'own' && trangThai.nguoiDung?.employee?.name) {
      const tenNv = trangThai.nguoiDung.employee.name;
      $('tdNhanVien').value = tenNv;
      nhanNv.textContent = `${tenNv} (Tự động)`;
      nhanNv.classList.remove('chua-chon');
      btnNv.disabled = true;
    } else {
      btnNv.disabled = false;
      if (!$('tdNhanVien').value) {
        nhanNv.textContent = 'Chọn nhân viên đăng ký...';
        nhanNv.classList.add('chua-chon');
      }
    }

    if (!daKhoiTaoTaoDon) {
      daKhoiTaoTaoDon = true;
      taiTuyChonSanPham({ loaiSP: '', ncc: '', hinhThuc: '' });
    }
    chuyenBuocTaoDon(1);
  }

  function chuyenBuocTaoDon(buoc) {
    trangThai.taoDon.buoc = buoc;
    [1, 2, 3].forEach(b => { $(`buocTaoDon${b}`).hidden = b !== buoc; });
    document.querySelectorAll('.buoc-tab').forEach(btn => {
      btn.classList.toggle('dang-chon', Number(btn.dataset.step) === buoc);
    });
  }

  function capNhatBadgeTrangThaiCty(statusText) {
    const wrap = $('badgeTrangThaiCty');
    const chu = String(statusText || '').trim();
    if (!chu) {
      wrap.hidden = true;
      wrap.innerHTML = '';
      return;
    }
    const lower = chu.toLowerCase();
    const hoatDong = lower.includes('hoạt động') && !lower.includes('ngừng') && !lower.includes('tạm');
    wrap.innerHTML = `<span class="nhan-tt ${hoatDong ? 'xanh-la' : 'vang'}">Trạng thái MST: ${thoatHtml(chu)}</span>`;
    wrap.hidden = false;
  }

  async function traCuuMstTaoDon() {
    const mst = $('tdMst').value.trim().replace(/\s+/g, '');
    const kq = $('ketQuaTraCuuMst');
    if (!mst || mst.replace(/\D/g, '').length < 5) {
      return hienThongBao('Vui lòng nhập MST hợp lệ cần tra cứu', 'loi');
    }
    kq.textContent = 'Đang tra cứu MST từ API...';
    capNhatBadgeTrangThaiCty('');
    try {
      const response = await fetch(`https://api.vietqr.io/v2/business/${encodeURIComponent(mst)}`);
      const result = await response.json().catch(() => ({}));
      if (result.code === '00' && result.data) {
        const d = result.data;
        $('tdMst').value = d.id || mst;
        $('tdTenCongTy').value = d.name || '';
        $('tdDiaChi').value = d.address || d.diaChi || d.addresses || '';
        capNhatBadgeTrangThaiCty(d.status || '');
        kq.textContent = 'Đã lấy tên công ty, địa chỉ và trạng thái từ API.';
      } else {
        kq.textContent = 'Không tìm thấy thông tin MST này trên API.';
      }
    } catch (_) {
      kq.textContent = 'Lỗi kết nối API tra cứu MST.';
    }
  }

  // ---- CHỌN / THÊM KHÁCH HÀNG ----
  let boDieuKhienKhach = null;
  function datKhachHangChoDon(kh) {
    $('tdCustomerId').value = kh._id || '';
    $('tdTenKh').value = kh.name || '';
    const nhan = $('nhanKhachHangChon');
    nhan.textContent = kh.code ? `${kh.name} (${kh.code})` : (kh.name || 'Đã chọn khách hàng');
    nhan.classList.remove('chua-chon');

    if (kh.phone) $('tdSdt').value = kh.phone;
    if (kh.email) $('tdEmail').value = kh.email;
    if (!$('tdMst').value.trim() && kh.mst) $('tdMst').value = kh.mst;
    if (!$('tdTenCongTy').value.trim() && kh.company) $('tdTenCongTy').value = kh.company;
    if (!$('tdDiaChi').value.trim() && kh.deliveryAddress) $('tdDiaChi').value = kh.deliveryAddress;
  }

  async function timKhachHangTrongSheet(tuKhoa = '') {
    const hop = $('danhSachKhachHang');
    const chuoi = String(tuKhoa || '').trim();
    if (chuoi.length < 2) {
      if (boDieuKhienKhach) boDieuKhienKhach.abort();
      hop.innerHTML = '<div class="trang-thai-rong">Nhập ít nhất 2 ký tự (tên, SĐT, MST hoặc mã KH) để tìm kiếm...</div>';
      hop._items = [];
      return;
    }
    if (boDieuKhienKhach) boDieuKhienKhach.abort();
    const controller = new AbortController();
    boDieuKhienKhach = controller;
    hop.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    try {
      const p = new URLSearchParams({ page: '1', limit: '20', q: chuoi });
      const res = await goiApi(`/api/customers?${p.toString()}`, { signal: controller.signal });
      const items = res.data || [];
      if (!items.length) {
        hop.innerHTML = '<div class="trang-thai-rong">Không tìm thấy khách hàng. Bấm "+ Thêm mới" để tạo.</div>';
        return;
      }
      hop.innerHTML = items.map((kh, idx) => `
        <article class="the-don" data-pick-kh="${idx}">
          <div class="the-dau">
            <span class="ma-don">${thoatHtml(kh.code || 'KH')}</span>
            <span class="phu-de">${thoatHtml(kh.phone || '')}</span>
          </div>
          <div class="ten-khach ten-khach-gold">${thoatHtml(kh.name || '---')}</div>
          ${kh.company ? `<div class="phu-de">${thoatHtml(kh.company)}</div>` : ''}
          ${kh.mst ? `<div class="phu-de">MST: ${thoatHtml(kh.mst)}</div>` : ''}
        </article>
      `).join('');
      hop._items = items;
    } catch (loi) {
      if (loi.name !== 'AbortError') hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function moSheetChonKhachHang() {
    $('khPanelTim').hidden = false;
    $('khPanelThem').hidden = true;
    $('inpTimKhachHang').value = '';
    $('danhSachKhachHang').innerHTML = '<div class="trang-thai-rong">Nhập ít nhất 2 ký tự (tên, SĐT, MST hoặc mã KH) để tìm kiếm...</div>';
    $('danhSachKhachHang')._items = [];
    moSheet('sheetChonKhachHang');
    setTimeout(() => $('inpTimKhachHang')?.focus(), 120);
  }

  async function moFormThemKhachMoi() {
    $('khPanelTim').hidden = true;
    $('khPanelThem').hidden = false;
    $('khmTen').value = '';
    $('khmSdt').value = $('tdSdt').value.trim();
    $('khmEmail').value = $('tdEmail').value.trim();
    $('khmMst').value = $('tdMst').value.trim();
    $('khmCongTy').value = $('tdTenCongTy').value.trim();
    $('khmDiaChi').value = $('tdDiaChi').value.trim();

    const sel = $('khmNhanVienQl');
    sel.innerHTML = '<option value="">Đang tải...</option>';
    try {
      const res = await goiApi('/api/orders/nhan-vien-quan-ly');
      const items = res.data?.items || [];
      const duocChon = res.data?.duocChon;
      sel.innerHTML = items.map(nv => `<option value="${thoatHtml(nv._id)}">${thoatHtml(nv.name)}</option>`).join('');
      if (trangThai.nguoiDung?.employee?._id && items.some(nv => String(nv._id) === String(trangThai.nguoiDung.employee._id))) {
        sel.value = String(trangThai.nguoiDung.employee._id);
      }
      sel.disabled = !duocChon && items.length <= 1;
    } catch (loi) {
      sel.innerHTML = '<option value="">Không tải được nhân viên</option>';
    }
  }

  async function luuKhachHangMoi() {
    const name = $('khmTen').value.trim();
    const nhanVienQuanLy = $('khmNhanVienQl').value;
    if (!name) return hienThongBao('Vui lòng nhập tên khách hàng', 'loi');
    if (!nhanVienQuanLy) return hienThongBao('Vui lòng chọn nhân viên quản lý', 'loi');

    const btn = $('btnLuuKhachHangMoi');
    btn.disabled = true;
    btn.textContent = 'Đang lưu...';
    try {
      const body = {
        name,
        phone: $('khmSdt').value.trim(),
        email: $('khmEmail').value.trim(),
        mst: $('khmMst').value.trim(),
        company: $('khmCongTy').value.trim(),
        deliveryAddress: $('khmDiaChi').value.trim(),
        nhanVienQuanLy
      };
      const res = await goiApi('/api/orders/khach-hang-moi', { method: 'POST', body });
      const created = res.data || {};
      datKhachHangChoDon({
        _id: created._id,
        code: created.code,
        name: created.name || name,
        phone: body.phone,
        email: body.email,
        mst: body.mst,
        company: body.company,
        deliveryAddress: body.deliveryAddress
      });
      dongSheet('sheetChonKhachHang');
      hienThongBao(`Đã thêm khách hàng ${created.code || name}`, 'thanh-cong');
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu & Chọn khách hàng';
    }
  }

  // ---- CHỌN NHÂN VIÊN ĐĂNG KÝ (SHEET) ----
  async function timNhanVienTrongSheet(tuKhoa = '') {
    if (trangThai.taoDon.boDieuKhienNv) trangThai.taoDon.boDieuKhienNv.abort();
    const controller = new AbortController();
    trangThai.taoDon.boDieuKhienNv = controller;
    const hop = $('danhSachNhanVienSheet');
    hop.innerHTML = '<div class="khung-cho"></div>';
    try {
      const res = await goiApi(`/api/orders/nhan-vien-dang-ky?q=${encodeURIComponent(tuKhoa.trim())}`, { signal: controller.signal });
      const items = res.data?.items || [];
      if (!items.length) {
        hop.innerHTML = '<div class="trang-thai-rong">Không tìm thấy nhân viên phù hợp.</div>';
        return;
      }
      hop.innerHTML = items.map(nv => `
        <article class="the-don" data-pick-nv="${thoatHtml(nv.name)}">
          <div class="ten-khach">${thoatHtml(nv.name)}</div>
        </article>
      `).join('');
    } catch (loi) {
      if (loi.name !== 'AbortError') hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function moSheetChonNhanVien() {
    if ($('btnChonNhanVien').disabled) return;
    moSheet('sheetChonNhanVien');
    timNhanVienTrongSheet($('inpTimNhanVienSheet').value);
  }

  async function timNhanhGoiSanPham(tuKhoa) {
    const hop = $('goiYGoiSanPham');
    if (tuKhoa.trim().length < 2) {
      hop.hidden = true;
      return;
    }
    if (trangThai.taoDon.boDieuKhienGoi) trangThai.taoDon.boDieuKhienGoi.abort();
    const controller = new AbortController();
    trangThai.taoDon.boDieuKhienGoi = controller;
    try {
      const res = await goiApi(`/api/sanpham/order-package-search?q=${encodeURIComponent(tuKhoa.trim())}`, { signal: controller.signal });
      const ds = res.data?.products || [];
      if (!ds.length) {
        hop.innerHTML = '<div class="muc-goi-y">Không tìm thấy gói phù hợp</div>';
        hop.hidden = false;
        return;
      }
      hop.innerHTML = ds.map((sp, i) => {
        const ten = sp['TÊN SẢN PHẨM'] || sp['Tên Sản Phẩm'] || sp['Gói '] || sp.Gói || '';
        const gia = Number(sp['GIÁ SAU THUẾ'] ?? sp['SAU THUẾ'] ?? sp['Giá Sau Thuế'] ?? 0) || 0;
        return `<div class="muc-goi-y" data-sp-index="${i}"><strong>${thoatHtml(ten)}</strong><div class="phu-de">${thoatHtml(sp.NCC || '')} • ${dinhDangTien(gia)}</div></div>`;
      }).join('');
      hop._ds = ds;
      hop.hidden = false;
    } catch (loi) {
      if (loi.name !== 'AbortError') hop.hidden = true;
    }
  }

  async function taiTuyChonSanPham({ loaiSP, ncc, hinhThuc }) {
    const p = new URLSearchParams();
    if (loaiSP) p.set('loaiSP', loaiSP);
    if (ncc) p.set('ncc', ncc);
    if (hinhThuc) p.set('hinhThuc', hinhThuc);
    try {
      const res = await goiApi(`/api/sanpham/order-options?${p.toString()}`);
      const ds = res.data || [];
      if (!loaiSP) {
        $('tdLoaiSp').innerHTML = '<option value="">-- Chọn loại sản phẩm --</option>' + ds.map(v => `<option value="${thoatHtml(v)}">${thoatHtml(v)}</option>`).join('');
      } else if (!ncc) {
        $('tdNcc').innerHTML = '<option value="">-- Chọn NCC --</option>' + ds.map(v => `<option value="${thoatHtml(v)}">${thoatHtml(v)}</option>`).join('');
      } else if (!hinhThuc) {
        $('tdHinhThuc').innerHTML = '<option value="">-- Chọn hình thức --</option>' + ds.map(v => `<option value="${thoatHtml(v)}">${thoatHtml(v)}</option>`).join('');
      } else {
        $('tdGoi')._ds = ds;
        $('tdGoi').innerHTML = '<option value="">-- Chọn gói sản phẩm --</option>' + ds.map((sp, i) => {
          const ten = sp['TÊN SẢN PHẨM'] || sp['Tên Sản Phẩm'] || sp['Gói '] || sp.Gói || '';
          const gia = Number(sp['GIÁ SAU THUẾ'] ?? sp['SAU THUẾ'] ?? sp['Giá Sau Thuế'] ?? 0) || 0;
          return `<option value="${i}">${thoatHtml(ten)} (${dinhDangTien(gia)})</option>`;
        }).join('');
      }
    } catch (_) {}
  }

  function chonGoiSanPham(sp) {
    if (!sp) return;
    trangThai.taoDon.sanPhamChon = sp;
    const ten = sp['TÊN SẢN PHẨM'] || sp['Tên Sản Phẩm'] || sp['Gói '] || sp.Gói || '';
    const gia = Number(sp['GIÁ SAU THUẾ'] ?? sp['SAU THUẾ'] ?? sp['Giá Sau Thuế'] ?? 0) || 0;
    $('tdTimGoi').value = ten;
    $('tdThanhTien').value = String(gia);
    if (trangThai.cauHinhMobile.taoDonNhieuSanPham) {
      themDongSanPham(sp);
    }
  }

  function themDongSanPham(sp) {
    const ten = sp['TÊN SẢN PHẨM'] || sp['Tên Sản Phẩm'] || sp['Gói '] || sp.Gói || '';
    const gia = Number(sp['GIÁ SAU THUẾ'] ?? sp['SAU THUẾ'] ?? sp['Giá Sau Thuế'] ?? 0) || 0;
    trangThai.taoDon.danhSachSp.push({
      maSanPham: sp._id,
      tenSanPham: ten,
      loaiSanPham: sp['LOẠI SẢN PHẨM'] || sp['Loại Sản Phẩm'] || '',
      ncc: sp.NCC || '',
      hinhThuc: sp['Hình Thức'] || sp['HÌnh Thức'] || '',
      soLuong: 1,
      giaBan: gia
    });
    veDanhSachDongSp();
  }

  function veDanhSachDongSp() {
    const list = trangThai.taoDon.danhSachSp;
    const wrap = $('danhSachDongSp');
    if (!list.length) {
      wrap.innerHTML = '<div class="ghi-chu-nho">Chưa có sản phẩm nào. Hãy chọn gói rồi bấm "+ Thêm vào đơn".</div>';
      $('tongTienNhieuSp').innerHTML = '';
      return;
    }
    let tong = 0;
    wrap.innerHTML = list.map((sp, i) => {
      const thanhTien = (Number(sp.soLuong) || 1) * (Number(sp.giaBan) || 0);
      tong += thanhTien;
      return `
        <div class="dong-sp-item">
          <div class="hang-giua">
            <strong>${thoatHtml(sp.tenSanPham)}</strong>
            <button type="button" class="nut-xoa-nho" data-del-sp="${i}">✕</button>
          </div>
          <div class="phu-de">${thoatHtml(sp.ncc)} • ${thoatHtml(sp.hinhThuc)}</div>
          <div class="dong-sp-inputs">
            <input type="number" min="1" value="${sp.soLuong}" data-qty-sp="${i}" aria-label="Số lượng">
            <input type="number" min="0" value="${sp.giaBan}" data-price-sp="${i}" aria-label="Đơn giá">
          </div>
        </div>
      `;
    }).join('');
    $('tongTienNhieuSp').innerHTML = `<div class="hang-giua"><span>Tổng thành tiền</span><strong>${dinhDangTien(tong)}</strong></div>`;
  }

  async function guiTaoDonMoi(e) {
    e.preventDefault();
    const tenKh = $('tdTenKh').value.trim();
    const nv = $('tdNhanVien').value.trim();
    if (!tenKh) { chuyenBuocTaoDon(1); return hienThongBao('Vui lòng chọn hoặc thêm khách hàng', 'loi'); }
    if (!nv) { chuyenBuocTaoDon(1); return hienThongBao('Vui lòng chọn nhân viên đăng ký', 'loi'); }

    const nhieuSp = Boolean(trangThai.cauHinhMobile.taoDonNhieuSanPham);
    if (nhieuSp && !trangThai.taoDon.danhSachSp.length) {
      chuyenBuocTaoDon(2);
      return hienThongBao('Vui lòng thêm ít nhất 1 sản phẩm vào đơn', 'loi');
    }
    if (!nhieuSp && !trangThai.taoDon.sanPhamChon) {
      chuyenBuocTaoDon(2);
      return hienThongBao('Vui lòng chọn gói sản phẩm', 'loi');
    }

    const btn = $('btnGuiTaoDon');
    btn.disabled = true;
    btn.textContent = 'Đang tạo đơn...';
    try {
      const customerId = $('tdCustomerId').value.trim();
      const payload = {
        ...(customerId ? { customerId } : {}),
        MST: $('tdMst').value.trim(),
        'Tên Khách Hàng': tenKh,
        'Tên Công Ty ': $('tdTenCongTy').value.trim(),
        SĐT: $('tdSdt').value.trim(),
        Email: $('tdEmail').value.trim(),
        'Địa Chỉ': $('tdDiaChi').value.trim(),
        'Nhân Viên Đăng Ký': nv,
        'Hình Thức Thanh Toán': $('tdHinhThucThanhToan').value,
        'TÌNH TRẠNG': $('tdTinhTrang').value || 'Soạn Hồ Sơ',
        'Ngày Đăng Ký': $('tdNgayDangKy').value || ngayHomNayIso(),
        'Ghi Chú': $('tdGhiChu').value.trim(),
        ...trangThai.taoDon.tepDinhKem
      };

      if (nhieuSp) {
        payload.chiTietSanPham = trangThai.taoDon.danhSachSp.map(sp => ({
          maSanPham: sp.maSanPham,
          tenSanPham: sp.tenSanPham,
          loaiSanPham: sp.loaiSanPham,
          ncc: sp.ncc,
          hinhThuc: sp.hinhThuc,
          soLuong: Number(sp.soLuong) || 1,
          giaBan: Number(sp.giaBan) || 0,
          trangThai: $('tdTinhTrang').value === 'Đã Kích Hoạt' ? 'Đã Kích Hoạt' : 'MỚI'
        }));
      } else {
        const sp = trangThai.taoDon.sanPhamChon;
        payload.sanPhamId = sp._id;
        payload['Gói '] = sp['TÊN SẢN PHẨM'] || sp['Tên Sản Phẩm'] || sp['Gói '] || sp.Gói || '';
        payload['Loại Sản Phẩm'] = sp['LOẠI SẢN PHẨM'] || sp['Loại Sản Phẩm'] || '';
        payload.NCC = sp.NCC || '';
        payload['Hình Thức'] = sp['Hình Thức'] || sp['HÌnh Thức'] || '';
        const tien = Number($('tdThanhTien').value);
        if (Number.isFinite(tien) && tien >= 0) payload['Thành Tiền'] = tien;
      }

      const res = await goiApi('/api/orders/create', { method: 'POST', body: payload });
      hienThongBao(`Tạo đơn ${res.data?.['Mã Đơn Hàng'] || ''} thành công!`, 'thanh-cong');
      $('formTaoDon').reset();
      $('tdCustomerId').value = '';
      $('tdTenKh').value = '';
      $('nhanKhachHangChon').textContent = 'Chọn hoặc thêm khách hàng mới...';
      $('nhanKhachHangChon').classList.add('chua-chon');
      if (phamViDon() !== 'own') {
        $('tdNhanVien').value = '';
        $('nhanNhanVienChon').textContent = 'Chọn nhân viên đăng ký...';
        $('nhanNhanVienChon').classList.add('chua-chon');
      }
      $('tdTinhTrang').value = 'Soạn Hồ Sơ';
      trangThai.taoDon.sanPhamChon = null;
      trangThai.taoDon.danhSachSp = [];
      trangThai.taoDon.tepDinhKem = {};
      $('ketQuaTraCuuMst').textContent = '';
      capNhatBadgeTrangThaiCty('');
      document.querySelectorAll('#luoiTepTaoDon .o-chon-tep').forEach(label => {
        label.classList.remove('co-tep');
        const small = label.querySelector('small');
        if (small) small.textContent = 'Chưa chọn tệp';
      });
      veDanhSachDongSp();
      chuyenBuocTaoDon(1);
      chuyenTab('don-hang');
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tạo đơn hàng';
    }
  }

  // ==================== UỶ NHIỆM CHI (UNC) ====================
  async function capNhatBadgeUnc() {
    try {
      const res = await goiApi('/api/orders/unc/danh-sach?page=1&limit=20&status=Ch%E1%BB%9D%20Duy%E1%BB%87t');
      const choDuyet = res.data?.choDuyet || 0;
      const badge = $('badgeUncChoDuyet');
      badge.textContent = choDuyet > 99 ? '99+' : String(choDuyet);
      badge.hidden = choDuyet <= 0;
    } catch (_) {}
  }

  async function taiDanhSachUnc() {
    const container = $('danhSachUnc');
    const thongTin = $('thongTinDanhSachUnc');
    const phanTrang = $('phanTrangUnc');
    if (trangThai.unc.boDieuKhien) trangThai.unc.boDieuKhien.abort();
    const controller = new AbortController();
    trangThai.unc.boDieuKhien = controller;

    container.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    phanTrang.hidden = true;

    try {
      const p = new URLSearchParams({
        page: String(trangThai.unc.trang),
        limit: String(trangThai.unc.gioiHan),
        status: trangThai.unc.status
      });
      const res = await goiApi(`/api/orders/unc/danh-sach?${p.toString()}`, { signal: controller.signal });
      const data = res.data || {};
      const items = data.items || [];
      trangThai.unc.tongTrang = data.totalPages || 1;
      const choDuyet = data.choDuyet || 0;
      const badge = $('badgeUncChoDuyet');
      badge.textContent = choDuyet > 99 ? '99+' : String(choDuyet);
      badge.hidden = choDuyet <= 0;

      thongTin.textContent = `${data.total || 0} phiếu UNC (${choDuyet} chờ duyệt)`;
      if (!items.length) {
        container.innerHTML = '<div class="trang-thai-rong">Không có phiếu UNC nào.</div>';
        return;
      }

      container.innerHTML = items.map((item, idx) => {
        const phieu = item.phieu || {};
        const tt = phieu.trangThai || 'Chờ Duyệt';
        const canhBao = phieu.canhBaoTrungUnc?.coTrung ? '<div class="hop-canh-bao">Cảnh báo: Có dấu hiệu trùng UNC</div>' : '';
        const nutDuyet = laAdmin() && tt === 'Chờ Duyệt' ? `
          <div class="hang-2-nut" style="margin-top:10px;">
            <button type="button" class="nut nut-nho nut-do" data-reject-unc="${idx}">Từ chối</button>
            <button type="button" class="nut nut-nho nut-xanh" data-approve-unc="${idx}">✓ Duyệt</button>
          </div>
        ` : '';
        return `
          <article class="the-don">
            <div class="the-dau">
              <span class="ma-don">${thoatHtml(item['Mã Đơn Hàng'] || '---')}</span>
              <span class="nhan-tt ${layNhanTrangThaiClass(tt)}">${thoatHtml(tt)}</span>
            </div>
            <div class="ten-khach">${thoatHtml(layTenKhach(item))}</div>
            ${taoDongTenKhachHang(item)}
            <div class="phu-de">Số tiền: <strong class="so-tien">${dinhDangTien(phieu.soTien)}</strong> • Ngày: ${thoatHtml(phieu.ngay || '---')}</div>
            <div class="phu-de">${thoatHtml(phieu.tenNganHang || 'Ngân hàng: ---')}${phieu.maGiaoDich ? ` • GD: ${thoatHtml(phieu.maGiaoDich)}` : ''}</div>
            ${phieu.lyDoTuChoi ? `<div class="phu-de" style="color:var(--mau-do);">Lý do: ${thoatHtml(phieu.lyDoTuChoi)}</div>` : ''}
            ${canhBao}
            <div class="the-chan">
              <button type="button" class="nut nut-nho nut-phu" data-open-order="${thoatHtml(item._id)}">Xem đơn</button>
              ${phieu.coTep ? `<button type="button" class="nut nut-nho nut-phu" data-view-unc="${idx}">Xem ảnh UNC</button>` : '<span>Không có ảnh</span>'}
            </div>
            ${nutDuyet}
          </article>
        `;
      }).join('');
      container._items = items;

      phanTrang.hidden = false;
      $('nhanTrangUnc').textContent = `Trang ${trangThai.unc.trang} / ${trangThai.unc.tongTrang}`;
      $('btnTrangTruocUnc').disabled = trangThai.unc.trang <= 1;
      $('btnTrangSauUnc').disabled = trangThai.unc.trang >= trangThai.unc.tongTrang;
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      container.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function xemAnhUnc(item) {
    try {
      hienThongBao('Đang tải ảnh UNC...');
      const phieu = item.phieu || {};
      const url = phieu.loai === 'moi'
        ? `/api/orders/unc-nhieu-san-pham/${encodeURIComponent(item._id)}/${encodeURIComponent(phieu.maPhieu)}/file`
        : `/api/orders/unc/${encodeURIComponent(item._id)}/file`;
      const res = await goiApi(url);
      const dataUrl = res.data?.duLieu || res.data?.dataUrl || res.data?.['Ảnh UNC'];
      moLightbox(`UNC ${item['Mã Đơn Hàng'] || ''}`, dataUrl);
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  async function xuLyDuyetUnc(item, trangThaiMoi) {
    let lyDo = '';
    if (trangThaiMoi === 'Từ Chối') {
      lyDo = window.prompt('Nhập lý do từ chối phiếu UNC:') || '';
      if (!lyDo.trim()) return hienThongBao('Cần nhập lý do từ chối', 'loi');
    } else if (!window.confirm(`Xác nhận DUYỆT phiếu UNC ${dinhDangTien(item.phieu?.soTien)} cho đơn ${item['Mã Đơn Hàng']}?`)) {
      return;
    }
    try {
      const phieu = item.phieu || {};
      if (phieu.loai === 'moi') {
        await goiApi(`/api/orders/unc-nhieu-san-pham/${encodeURIComponent(item._id)}/${encodeURIComponent(phieu.maPhieu)}`, {
          method: 'PATCH',
          body: { trangThai: trangThaiMoi, lyDoTuChoi: lyDo.trim() }
        });
      } else {
        await goiApi(`/api/orders/unc/${encodeURIComponent(item._id)}/status`, {
          method: 'PATCH',
          body: { 'Trạng Thái UNC': trangThaiMoi, 'Ghi Chú Từ Chối UNC': lyDo.trim() }
        });
      }
      hienThongBao(trangThaiMoi === 'Đã Duyệt' ? 'Đã duyệt UNC' : 'Đã từ chối UNC', 'thanh-cong');
      taiDanhSachUnc();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  // ==================== GỬI PHIẾU UNC TỪ IPHONE ====================
  let henTimDonUnc = null;
  async function timDonDeGuiUnc(tuKhoa) {
    const hop = $('ketQuaDonGuiUnc');
    hop.innerHTML = '<div class="khung-cho"></div>';
    try {
      const p = new URLSearchParams({ page: '1', limit: '20' });
      if (tuKhoa.trim()) p.set('q', tuKhoa.trim());
      const res = await goiApi(`/api/orders?${p.toString()}`);
      const items = res.data?.items || [];
      if (!items.length) {
        hop.innerHTML = '<div class="trang-thai-rong">Không tìm thấy đơn hàng.</div>';
        return;
      }
      hop.innerHTML = items.map((d, i) => `
        <article class="the-don" data-pick-order="${i}">
          <div class="the-dau">
            <span class="ma-don">${thoatHtml(d['Mã Đơn Hàng'] || '---')}</span>
            <span class="so-tien">${d['Thành Tiền'] !== undefined ? dinhDangTien(d['Thành Tiền']) : ''}</span>
          </div>
          <div class="ten-khach">${thoatHtml(layTenKhach(d))}</div>
          ${taoDongTenKhachHang(d)}
          <div class="phu-de">MST: ${thoatHtml(d.MST || '---')}</div>
        </article>
      `).join('');
      hop._items = items;
    } catch (loi) {
      hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function moGuiUnc(don) {
    const ngay = ngayHomNayIso();
    trangThai.guiUnc = { don, tenTep: '', duLieuTep: '', maBamTep: '', phanBo: [] };
    $('uncTieuDeSheet').textContent = `Gửi UNC • ${don['Mã Đơn Hàng'] || ''}`;
    $('uncThongTinDon').innerHTML = `<strong>${thoatHtml(layTenKhach(don))}</strong><div class="phu-de">Mã đơn: ${thoatHtml(don['Mã Đơn Hàng'] || '')} • MST: ${thoatHtml(don.MST || '---')}</div>`;
    $('uncFileInput').value = '';
    $('uncFileTen').textContent = '';
    $('uncPreviewWrap').hidden = true;
    $('btnDocAiUnc').hidden = true;
    $('uncCanhBaoTrung').hidden = true;
    $('uncXacNhanTrungWrap').hidden = true;
    $('uncXacNhanTrung').checked = false;
    $('uncLyDoTrung').value = '';
    $('uncSoTien').value = '';
    $('uncNgay').value = ngay;
    $('uncKy').value = ngay.slice(0, 7);
    $('uncNganHang').value = '';
    $('uncMaGiaoDich').value = '';
    $('uncNoiDung').value = '';

    const laNhieuSp = Boolean(trangThai.cauHinhMobile.uncNhieuSanPham && Array.isArray(don.chiTietSanPham) && don.chiTietSanPham.length);
    $('uncPhanBoWrap').hidden = !laNhieuSp;
    if (laNhieuSp) vePhanBoUnc(don);

    dongSheet('sheetChonDonUnc');
    moSheet('sheetGuiUnc');
  }

  function vePhanBoUnc(don) {
    const list = don.chiTietSanPham || [];
    $('uncPhanBoList').innerHTML = list.map(sp => {
      const conLai = Math.max(0, (Number(sp.phaiThuKhach ?? sp.thanhTien) || 0) - (Number(sp.thanhToanKhach) || 0));
      return `
        <div class="dong-chi-tiet" style="align-items:center;">
          <span>${thoatHtml(sp.tenSanPham || sp.maDong)}<br><small>Còn: ${dinhDangTien(conLai)}</small></span>
          <input type="number" min="0" class="inp-phan-bo" data-ma-dong="${thoatHtml(sp.maDong)}" data-con-lai="${conLai}" value="0" style="width:120px;min-height:38px;padding:6px;border-radius:8px;border:1px solid var(--mau-vien);">
        </div>
      `;
    }).join('');
  }

  function tuPhanBoUnc() {
    let con = Math.max(0, Math.round(Number($('uncSoTien').value) || 0));
    document.querySelectorAll('.inp-phan-bo').forEach(inp => {
      if (con <= 0) { inp.value = '0'; return; }
      const maxDong = Number(inp.dataset.conLai) || con;
      const gan = Math.min(con, maxDong > 0 ? maxDong : con);
      inp.value = String(gan);
      con -= gan;
    });
  }

  async function xuLyChonTepUnc(file) {
    if (!file) return;
    try {
      const dataUrl = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_UNC);
      trangThai.guiUnc.tenTep = file.name || 'unc.webp';
      trangThai.guiUnc.duLieuTep = dataUrl;
      $('uncFileTen').textContent = `Đã chọn: ${trangThai.guiUnc.tenTep}`;
      if (dataUrl.startsWith('data:image/')) {
        $('uncPreviewImg').src = dataUrl;
        $('uncPreviewWrap').hidden = false;
      } else {
        $('uncPreviewWrap').hidden = true;
      }
      $('btnDocAiUnc').hidden = false;
      await docThongTinUncAi();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  async function docThongTinUncAi() {
    if (!trangThai.guiUnc.duLieuTep) return;
    const btn = $('btnDocAiUnc');
    btn.disabled = true;
    btn.textContent = 'Đang đọc ảnh bằng AI...';
    try {
      const res = await goiApi('/api/orders/unc/doc-ai', {
        method: 'POST',
        body: { duLieuTep: trangThai.guiUnc.duLieuTep }
      });
      const d = res.data || {};
      if (d.soTien) $('uncSoTien').value = String(Math.round(Number(d.soTien)));
      const ngayAi = d.ngayThanhToan || d.ngay || '';
      if (ngayAi) {
        $('uncNgay').value = ngayAi;
        $('uncKy').value = ngayAi.slice(0, 7);
      }
      if (d.tenNganHang) $('uncNganHang').value = d.tenNganHang;
      if (d.maGiaoDich) $('uncMaGiaoDich').value = d.maGiaoDich;
      const noiDungAi = d.noiDungChuyenKhoan || d.noiDungGop || d.ghiChu || '';
      if (noiDungAi) $('uncNoiDung').value = noiDungAi;
      if (d.maBamTep) trangThai.guiUnc.maBamTep = d.maBamTep;
      if (trangThai.cauHinhMobile.uncNhieuSanPham) tuPhanBoUnc();
      hienThongBao('AI đã đọc và điền thông tin UNC', 'thanh-cong');
      kiemTraTrungUnc();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Đọc lại thông tin bằng AI';
    }
  }

  async function kiemTraTrungUnc() {
    const don = trangThai.guiUnc.don;
    if (!don) return;
    try {
      const res = await goiApi('/api/orders/unc/kiem-tra-trung', {
        method: 'POST',
        body: {
          orderId: don._id,
          soTien: Number($('uncSoTien').value) || 0,
          ngay: $('uncNgay').value,
          tenNganHang: $('uncNganHang').value.trim(),
          maGiaoDich: $('uncMaGiaoDich').value.trim(),
          ghiChu: $('uncNoiDung').value.trim(),
          duLieuTep: trangThai.guiUnc.duLieuTep || undefined,
          maBamTep: trangThai.guiUnc.maBamTep || undefined
        }
      });
      const kq = res.data || {};
      if (kq.maBamTep) trangThai.guiUnc.maBamTep = kq.maBamTep;
      const box = $('uncCanhBaoTrung');
      if (kq.coTrung) {
        box.textContent = `Cảnh báo trùng UNC: ${kq.thongBao || 'Phát hiện phiếu UNC có thông tin tương tự.'}`;
        box.hidden = false;
        $('uncXacNhanTrungWrap').hidden = false;
      } else {
        box.hidden = true;
        $('uncXacNhanTrungWrap').hidden = true;
      }
    } catch (_) {}
  }

  async function luuGuiUnc() {
    const don = trangThai.guiUnc.don;
    if (!don) return;
    const soTien = Math.round(Number($('uncSoTien').value));
    const ngay = $('uncNgay').value;
    const ky = $('uncKy').value;
    if (!Number.isFinite(soTien) || soTien <= 0) return hienThongBao('Số tiền UNC phải lớn hơn 0', 'loi');
    if (!ngay || !/^\d{4}-(0[1-9]|1[0-2])$/.test(ky)) return hienThongBao('Vui lòng chọn ngày và kỳ thanh toán hợp lệ', 'loi');

    const btn = $('btnLuuGuiUnc');
    btn.disabled = true;
    btn.textContent = 'Đang gửi...';
    try {
      const laNhieuSp = Boolean(trangThai.cauHinhMobile.uncNhieuSanPham && Array.isArray(don.chiTietSanPham) && don.chiTietSanPham.length);
      const xacNhanTrungUnc = $('uncXacNhanTrung').checked;
      const lyDoTrungUnc = $('uncLyDoTrung').value.trim();

      if (laNhieuSp) {
        const phanBo = [];
        document.querySelectorAll('.inp-phan-bo').forEach(inp => {
          const tienDong = Math.round(Number(inp.value) || 0);
          if (tienDong > 0) phanBo.push({ maDong: inp.dataset.maDong, soTien: tienDong });
        });
        if (!phanBo.length) {
          tuPhanBoUnc();
          document.querySelectorAll('.inp-phan-bo').forEach(inp => {
            const tienDong = Math.round(Number(inp.value) || 0);
            if (tienDong > 0) phanBo.push({ maDong: inp.dataset.maDong, soTien: tienDong });
          });
        }
        await goiApi(`/api/orders/unc-nhieu-san-pham/${encodeURIComponent(don._id)}`, {
          method: 'POST',
          body: {
            soTien,
            ngay,
            kyThanhToan: ky,
            tenNganHang: $('uncNganHang').value.trim(),
            maGiaoDich: $('uncMaGiaoDich').value.trim(),
            ghiChu: $('uncNoiDung').value.trim(),
            phanBo,
            ...(trangThai.guiUnc.duLieuTep ? { tep: { ten: trangThai.guiUnc.tenTep, duLieu: trangThai.guiUnc.duLieuTep } } : {}),
            ...(xacNhanTrungUnc ? { xacNhanTrungUnc: true, lyDoTrungUnc } : {})
          }
        });
      } else {
        await goiApi(`/api/orders/unc/${encodeURIComponent(don._id)}`, {
          method: 'PATCH',
          body: {
            'Số Tiền UNC': soTien,
            'Ngày Thanh Toán UNC': ngay,
            'Kỳ Thanh Toán UNC': ky,
            'Tên Ngân Hàng UNC': $('uncNganHang').value.trim(),
            'Mã Giao Dịch UNC': $('uncMaGiaoDich').value.trim(),
            'Nội Dung UNC': $('uncNoiDung').value.trim(),
            ...(trangThai.guiUnc.duLieuTep ? { 'Ảnh UNC': trangThai.guiUnc.duLieuTep, 'Tên File UNC': trangThai.guiUnc.tenTep } : {}),
            ...(xacNhanTrungUnc ? { xacNhanTrungUnc: true, lyDoTrungUnc } : {})
          }
        });
      }

      dongSheet('sheetGuiUnc');
      hienThongBao('Đã gửi phiếu UNC thành công', 'thanh-cong');
      if (trangThai.tabHienTai === 'unc') taiDanhSachUnc();
      if (duocXemUnc()) capNhatBadgeUnc();
    } catch (loi) {
      if (loi.code === 'DUPLICATE_UNC_CONFIRM_REQUIRED') {
        $('uncCanhBaoTrung').textContent = `Cảnh báo: ${loi.message}`;
        $('uncCanhBaoTrung').hidden = false;
        $('uncXacNhanTrungWrap').hidden = false;
      }
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Gửi phiếu UNC';
    }
  }

  // ==================== LỊCH SỬ & GHI CHÚ KIỂM TRA ====================
  async function moLichSuDon(orderId, category = 'tong') {
    trangThai.lichSu.donId = orderId;
    trangThai.lichSu.nhom = category;
    document.querySelectorAll('#chipNhomLichSu .chip').forEach(c => {
      c.classList.toggle('dang-chon', c.dataset.cat === category);
    });
    $('noiDungLichSu').innerHTML = '<div class="khung-cho"></div>';
    moSheet('sheetLichSuDon');
    try {
      const res = await goiApi(`/api/orders/${encodeURIComponent(orderId)}/history?category=${encodeURIComponent(category)}`);
      const items = res.data || [];
      if (!items.length) {
        $('noiDungLichSu').innerHTML = '<div class="trang-thai-rong">Chưa có lịch sử cho nhóm này.</div>';
        return;
      }
      $('noiDungLichSu').innerHTML = items.map(item => {
        const thoiGian = item.changedAt ? new Date(item.changedAt).toLocaleString('vi-VN') : '';
        const changes = (item.changes || []).map(c => `<div>• <strong>${thoatHtml(c.field)}</strong>: ${thoatHtml(c.from || '—')} → ${thoatHtml(c.to || '—')}</div>`).join('');
        return `
          <div class="muc-lich-su">
            <div class="phu-de"><strong>${thoatHtml(item.changedBy || 'Hệ thống')}</strong> • ${thoatHtml(thoiGian)}</div>
            ${changes}
          </div>
        `;
      }).join('');
    } catch (loi) {
      $('noiDungLichSu').innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function moGhiChuKiemTra() {
    $('formThemGhiChuKiemTra').hidden = !coQuyen('manage_orders');
    $('danhSachGhiChuKiemTra').innerHTML = '<div class="khung-cho"></div>';
    moSheet('sheetGhiChuKiemTra');
    try {
      const res = await goiApi('/api/orders/check-notes');
      const items = res.data || [];
      if (!items.length) {
        $('danhSachGhiChuKiemTra').innerHTML = '<div class="trang-thai-rong">Chưa có ghi chú kiểm tra.</div>';
        return;
      }
      $('danhSachGhiChuKiemTra').innerHTML = items.map(item => `
        <div class="the-trang">
          <strong>${thoatHtml(item.ten)}</strong>
          <p style="margin:6px 0;">${thoatHtml(item.noiDung)}</p>
          <div class="phu-de">Cập nhật: ${thoatHtml(item.capNhatBoi || '---')}</div>
        </div>
      `).join('');
    } catch (loi) {
      $('danhSachGhiChuKiemTra').innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function luuGhiChuKiemTra() {
    const ten = $('gcTen').value.trim();
    const noiDung = $('gcNoiDung').value.trim();
    if (!ten) return hienThongBao('Vui lòng nhập tên đầu mục', 'loi');
    try {
      await goiApi('/api/orders/check-notes', { method: 'POST', body: { ten, noiDung } });
      $('gcTen').value = '';
      $('gcNoiDung').value = '';
      hienThongBao('Đã lưu ghi chú', 'thanh-cong');
      moGhiChuKiemTra();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  // ==================== GẮN SỰ KIỆN ====================
  function ganSuKien() {
    $('formDangNhap').addEventListener('submit', xuLyDangNhap);
    $('btnXemMatKhau')?.addEventListener('click', () => {
      const inp = $('inpMatKhau');
      const btn = $('btnXemMatKhau');
      const dangAn = inp.type === 'password';
      inp.type = dangAn ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(dangAn));
      btn.setAttribute('aria-label', dangAn ? 'Ẩn mật khẩu' : 'Hiện mật khẩu');
      btn.querySelector('.icon-mat-mo').hidden = dangAn;
      btn.querySelector('.icon-mat-dong').hidden = !dangAn;
    });
    $('btnDangXuat').addEventListener('click', () => dangXuat(true));
    $('btnLamMoi').addEventListener('click', () => chuyenTab(trangThai.tabHienTai));

    document.querySelectorAll('.tab-day').forEach(btn => {
      btn.addEventListener('click', () => chuyenTab(btn.dataset.tab));
    });
    $('fabTaoDon')?.addEventListener('click', () => chuyenTab('tao-don'));
    $('fabGokuAi')?.addEventListener('click', () => window.MobileGoku?.moChat());
    $('dbSubTabs')?.addEventListener('click', e => {
      const btn = e.target.closest('[data-db-tab]');
      if (!btn) return;
      trangThai.dashboard.cheDo = btn.dataset.dbTab;
      document.querySelectorAll('#dbSubTabs .buoc-tab').forEach(b => b.classList.toggle('dang-chon', b.dataset.dbTab === trangThai.dashboard.cheDo));
      taiBangDieuKhien();
    });
    ['dbNam', 'dbThang', 'dbQuy'].forEach(id => {
      $(id)?.addEventListener('change', () => {
        trangThai.dashboard.nam = Number($('dbNam').value) || new Date().getFullYear();
        trangThai.dashboard.thang = Number($('dbThang').value) || 1;
        trangThai.dashboard.quy = Number($('dbQuy').value) || 1;
        taiBangDieuKhien();
      });
    });

    document.querySelectorAll('[data-close-sheet]').forEach(btn => {
      btn.addEventListener('click', () => dongSheet(btn.dataset.closeSheet));
    });

    // Tìm kiếm đơn hàng debounce 350ms
    let henTimDon = null;
    $('inpTimDon').addEventListener('input', e => {
      const val = e.target.value;
      $('btnXoaTimDon').hidden = !val;
      clearTimeout(henTimDon);
      henTimDon = setTimeout(() => {
        trangThai.donHang.tuKhoa = val.trim();
        trangThai.donHang.trang = 1;
        taiDanhSachDon();
      }, 350);
    });

    $('btnXoaTimDon').addEventListener('click', () => {
      $('inpTimDon').value = '';
      $('btnXoaTimDon').hidden = true;
      trangThai.donHang.tuKhoa = '';
      trangThai.donHang.trang = 1;
      taiDanhSachDon();
    });

    $('chipTrangThaiDon').addEventListener('click', e => {
      const btn = e.target.closest('[data-status]');
      if (!btn) return;
      document.querySelectorAll('#chipTrangThaiDon .chip').forEach(c => c.classList.remove('dang-chon'));
      btn.classList.add('dang-chon');
      trangThai.donHang.status = btn.dataset.status;
      trangThai.donHang.trang = 1;
      taiDanhSachDon();
    });

    $('btnMoBoLocDon').addEventListener('click', moBoLocDon);
    $('btnApDungBoLoc').addEventListener('click', () => {
      trangThai.donHang.year = $('locNam').value;
      trangThai.donHang.month = $('locThang').value;
      trangThai.donHang.ncc = $('locNcc').value;
      trangThai.donHang.employee = $('locNhanVien').value;
      trangThai.donHang.paymentStatus = $('locThanhToan').value;
      trangThai.donHang.gioiHan = Number($('locGioiHan').value) || 20;
      trangThai.donHang.trang = 1;
      capNhatChamBoLoc();
      dongSheet('sheetBoLocDon');
      taiDanhSachDon();
    });

    $('btnDatLaiBoLoc').addEventListener('click', () => {
      Object.assign(trangThai.donHang, { year: 'ALL', month: 'ALL', ncc: 'ALL', employee: 'ALL', paymentStatus: 'ALL', gioiHan: 20, trang: 1 });
      capNhatChamBoLoc();
      dongSheet('sheetBoLocDon');
      taiDanhSachDon();
    });

    $('btnTrangTruocDon').addEventListener('click', () => {
      if (trangThai.donHang.trang > 1) { trangThai.donHang.trang -= 1; taiDanhSachDon(); }
    });
    $('btnTrangSauDon').addEventListener('click', () => {
      trangThai.donHang.trang += 1;
      taiDanhSachDon();
    });

    $('danhSachDon').addEventListener('click', e => {
      const btnGn = e.target.closest('[data-gn-order]');
      if (btnGn) {
        e.stopPropagation();
        const don = $('danhSachDon')._items?.[Number(btnGn.dataset.gnOrder)];
        if (don) moTaoGiaoNhanTuDon(don);
        return;
      }
      const btnHs = e.target.closest('[data-hs-order]');
      if (btnHs) {
        e.stopPropagation();
        const don = $('danhSachDon')._items?.[Number(btnHs.dataset.hsOrder)];
        if (don) moNopHoSoTuDon(don);
        return;
      }
      const btnCopy = e.target.closest('[data-copy-order]');
      if (btnCopy) {
        e.stopPropagation();
        const don = $('danhSachDon')._items?.[Number(btnCopy.dataset.copyOrder)];
        if (don) saoChepThongTinDon(don);
        return;
      }
      const card = e.target.closest('[data-order-id]');
      if (card) moChiTietDon(card.dataset.orderId);
    });

    $('ctNoiDung').addEventListener('click', e => {
      const btn = e.target.closest('[data-view-attach]');
      if (btn && trangThai.chiTietDon) xemTepDinhKem(trangThai.chiTietDon._id, btn.dataset.viewAttach);
    });

    $('btnLuuSuaDon').addEventListener('click', luuSuaDon);
    $('luoiTepSuaDon').addEventListener('change', async e => {
      const input = e.target;
      const field = input.dataset?.field;
      const file = input.files?.[0];
      if (!field || !file) return;
      try {
        trangThai.suaDon.tepMoi[field] = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_TEP);
        const label = input.closest('.o-chon-tep');
        label.classList.add('co-tep');
        label.querySelector('small').textContent = file.name;
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
      }
    });

    // Tạo đơn
    document.querySelectorAll('.buoc-tab').forEach(btn => {
      btn.addEventListener('click', () => chuyenBuocTaoDon(Number(btn.dataset.step)));
    });
    document.querySelectorAll('[data-next-step]').forEach(btn => {
      btn.addEventListener('click', () => chuyenBuocTaoDon(Number(btn.dataset.nextStep)));
    });
    document.querySelectorAll('[data-prev-step]').forEach(btn => {
      btn.addEventListener('click', () => chuyenBuocTaoDon(Number(btn.dataset.prevStep)));
    });

    $('btnTraCuuMst').addEventListener('click', traCuuMstTaoDon);

    // Chọn / Thêm khách hàng (Bottom Sheet)
    $('btnChonKhachHang').addEventListener('click', moSheetChonKhachHang);
    let henTimKh = null;
    $('inpTimKhachHang').addEventListener('input', e => {
      clearTimeout(henTimKh);
      henTimKh = setTimeout(() => timKhachHangTrongSheet(e.target.value), 350);
    });
    $('danhSachKhachHang').addEventListener('click', e => {
      const card = e.target.closest('[data-pick-kh]');
      if (!card) return;
      const kh = $('danhSachKhachHang')._items?.[Number(card.dataset.pickKh)];
      if (kh) {
        datKhachHangChoDon(kh);
        dongSheet('sheetChonKhachHang');
      }
    });
    $('btnMoThemKhachMoi').addEventListener('click', moFormThemKhachMoi);
    $('btnQuayLaiTimKhach').addEventListener('click', () => {
      $('khPanelThem').hidden = true;
      $('khPanelTim').hidden = false;
    });
    $('btnLuuKhachHangMoi').addEventListener('click', luuKhachHangMoi);

    // Chọn nhân viên đăng ký (Bottom Sheet)
    $('btnChonNhanVien').addEventListener('click', moSheetChonNhanVien);
    let henNv = null;
    $('inpTimNhanVienSheet').addEventListener('input', e => {
      clearTimeout(henNv);
      henNv = setTimeout(() => timNhanVienTrongSheet(e.target.value), 300);
    });
    $('danhSachNhanVienSheet').addEventListener('click', e => {
      const card = e.target.closest('[data-pick-nv]');
      if (!card) return;
      const ten = card.dataset.pickNv;
      $('tdNhanVien').value = ten;
      $('nhanNhanVienChon').textContent = ten;
      $('nhanNhanVienChon').classList.remove('chua-chon');
      dongSheet('sheetChonNhanVien');
    });

    let henGoi = null;
    $('tdTimGoi').addEventListener('input', e => {
      clearTimeout(henGoi);
      henGoi = setTimeout(() => timNhanhGoiSanPham(e.target.value), 350);
    });
    $('goiYGoiSanPham').addEventListener('click', e => {
      const muc = e.target.closest('[data-sp-index]');
      if (!muc) return;
      const sp = $('goiYGoiSanPham')._ds?.[Number(muc.dataset.spIndex)];
      $('goiYGoiSanPham').hidden = true;
      chonGoiSanPham(sp);
    });

    $('tdLoaiSp').addEventListener('change', () => {
      $('tdNcc').innerHTML = '<option value="">-- Chọn NCC --</option>';
      $('tdHinhThuc').innerHTML = '<option value="">-- Chọn hình thức --</option>';
      $('tdGoi').innerHTML = '<option value="">-- Chọn gói sản phẩm --</option>';
      if ($('tdLoaiSp').value) taiTuyChonSanPham({ loaiSP: $('tdLoaiSp').value });
    });
    $('tdNcc').addEventListener('change', () => {
      $('tdHinhThuc').innerHTML = '<option value="">-- Chọn hình thức --</option>';
      $('tdGoi').innerHTML = '<option value="">-- Chọn gói sản phẩm --</option>';
      if ($('tdNcc').value) taiTuyChonSanPham({ loaiSP: $('tdLoaiSp').value, ncc: $('tdNcc').value });
    });
    $('tdHinhThuc').addEventListener('change', () => {
      $('tdGoi').innerHTML = '<option value="">-- Chọn gói sản phẩm --</option>';
      if ($('tdHinhThuc').value) taiTuyChonSanPham({ loaiSP: $('tdLoaiSp').value, ncc: $('tdNcc').value, hinhThuc: $('tdHinhThuc').value });
    });
    $('tdGoi').addEventListener('change', () => {
      const idx = $('tdGoi').value;
      if (idx !== '') chonGoiSanPham($('tdGoi')._ds?.[Number(idx)]);
    });

    $('btnThemDongSp').addEventListener('click', () => {
      if (!trangThai.taoDon.sanPhamChon) return hienThongBao('Hãy chọn một gói sản phẩm trước', 'loi');
      themDongSanPham(trangThai.taoDon.sanPhamChon);
    });

    $('danhSachDongSp').addEventListener('click', e => {
      const btn = e.target.closest('[data-del-sp]');
      if (!btn) return;
      trangThai.taoDon.danhSachSp.splice(Number(btn.dataset.delSp), 1);
      veDanhSachDongSp();
    });
    $('danhSachDongSp').addEventListener('input', e => {
      if (e.target.dataset.qtySp !== undefined) {
        trangThai.taoDon.danhSachSp[Number(e.target.dataset.qtySp)].soLuong = Math.max(1, Number(e.target.value) || 1);
        veDanhSachDongSp();
      } else if (e.target.dataset.priceSp !== undefined) {
        trangThai.taoDon.danhSachSp[Number(e.target.dataset.priceSp)].giaBan = Math.max(0, Number(e.target.value) || 0);
        veDanhSachDongSp();
      }
    });

    $('luoiTepTaoDon').addEventListener('change', async e => {
      const input = e.target;
      const field = input.dataset?.field;
      const file = input.files?.[0];
      if (!field || !file) return;
      try {
        trangThai.taoDon.tepDinhKem[field] = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_TEP);
        const label = input.closest('.o-chon-tep');
        label.classList.add('co-tep');
        label.querySelector('small').textContent = file.name;
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
      }
    });

    $('formTaoDon').addEventListener('submit', guiTaoDonMoi);

    // UNC
    $('chipTrangThaiUnc').addEventListener('click', e => {
      const btn = e.target.closest('[data-status]');
      if (!btn) return;
      document.querySelectorAll('#chipTrangThaiUnc .chip').forEach(c => c.classList.remove('dang-chon'));
      btn.classList.add('dang-chon');
      trangThai.unc.status = btn.dataset.status;
      trangThai.unc.trang = 1;
      taiDanhSachUnc();
    });
    $('btnTrangTruocUnc').addEventListener('click', () => {
      if (trangThai.unc.trang > 1) { trangThai.unc.trang -= 1; taiDanhSachUnc(); }
    });
    $('btnTrangSauUnc').addEventListener('click', () => {
      trangThai.unc.trang += 1;
      taiDanhSachUnc();
    });
    $('danhSachUnc').addEventListener('click', e => {
      const items = $('danhSachUnc')._items || [];
      const openBtn = e.target.closest('[data-open-order]');
      if (openBtn) return moChiTietDon(openBtn.dataset.openOrder);
      const viewBtn = e.target.closest('[data-view-unc]');
      if (viewBtn) return xemAnhUnc(items[Number(viewBtn.dataset.viewUnc)]);
      const appBtn = e.target.closest('[data-approve-unc]');
      if (appBtn) return xuLyDuyetUnc(items[Number(appBtn.dataset.approveUnc)], 'Đã Duyệt');
      const rejBtn = e.target.closest('[data-reject-unc]');
      if (rejBtn) return xuLyDuyetUnc(items[Number(rejBtn.dataset.rejectUnc)], 'Từ Chối');
    });

    $('btnMoGuiUncNhanh').addEventListener('click', () => {
      moSheet('sheetChonDonUnc');
      timDonDeGuiUnc($('inpTimDonGuiUnc').value);
    });
    $('inpTimDonGuiUnc').addEventListener('input', e => {
      clearTimeout(henTimDonUnc);
      henTimDonUnc = setTimeout(() => timDonDeGuiUnc(e.target.value), 350);
    });
    $('ketQuaDonGuiUnc').addEventListener('click', e => {
      const card = e.target.closest('[data-pick-order]');
      if (!card) return;
      const don = $('ketQuaDonGuiUnc')._items?.[Number(card.dataset.pickOrder)];
      if (don) moGuiUnc(don);
    });

    $('uncFileInput').addEventListener('change', e => xuLyChonTepUnc(e.target.files?.[0]));
    $('btnDocAiUnc').addEventListener('click', docThongTinUncAi);
    $('btnTuPhanBoUnc').addEventListener('click', tuPhanBoUnc);
    $('btnLuuGuiUnc').addEventListener('click', luuGuiUnc);
    ['uncSoTien', 'uncNgay', 'uncMaGiaoDich'].forEach(id => {
      $(id).addEventListener('change', () => {
        if (id === 'uncNgay' && $('uncNgay').value) $('uncKy').value = $('uncNgay').value.slice(0, 7);
        kiemTraTrungUnc();
      });
    });

    $('chipNhomLichSu').addEventListener('click', e => {
      const btn = e.target.closest('[data-cat]');
      if (btn && trangThai.lichSu.donId) moLichSuDon(trangThai.lichSu.donId, btn.dataset.cat);
    });
    $('btnLuuGhiChuKiemTra').addEventListener('click', luuGhiChuKiemTra);

    // Tra cứu toàn hệ thống
    $('btnMoTraCuuToanHeThong').addEventListener('click', moSheetTraCuuHeThong);
    $('btnThucHienTraCuu').addEventListener('click', thucHienTraCuuHeThong);
    $('inpTraCuuHeThong').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        thucHienTraCuuHeThong();
      }
    });

    // Giao nhận
    $('btnMoGiaoNhan').addEventListener('click', moSheetGiaoNhan);
    $('btnShortcutGiaoNhan').addEventListener('click', moSheetGiaoNhan);
    $('btnMoHoSo')?.addEventListener('click', () => window.MobileHoSo?.moHoSo());
    $('btnShortcutHoSo')?.addEventListener('click', () => window.MobileHoSo?.moHoSo());
    let henTimGn = null;
    $('inpTimGiaoNhan').addEventListener('input', e => {
      clearTimeout(henTimGn);
      henTimGn = setTimeout(() => {
        trangThai.giaoNhan.tuKhoa = e.target.value.trim();
        trangThai.giaoNhan.trang = 1;
        taiDanhSachGiaoNhan();
      }, 350);
    });
    $('locTrangThaiGn').addEventListener('change', () => {
      trangThai.giaoNhan.status = $('locTrangThaiGn').value;
      trangThai.giaoNhan.trang = 1;
      taiDanhSachGiaoNhan();
    });
    $('btnGnTruoc').addEventListener('click', () => {
      if (trangThai.giaoNhan.trang > 1) { trangThai.giaoNhan.trang -= 1; taiDanhSachGiaoNhan(); }
    });
    $('btnGnSau').addEventListener('click', () => {
      if (trangThai.giaoNhan.coThem) { trangThai.giaoNhan.trang += 1; taiDanhSachGiaoNhan(); }
    });
    $('danhSachGiaoNhan').addEventListener('click', e => {
      if (e.target.closest('a')) return;
      const card = e.target.closest('[data-gn-index]');
      if (!card) return;
      const phieu = $('danhSachGiaoNhan')._items?.[Number(card.dataset.gnIndex)];
      if (phieu) moChiTietGiaoNhan(phieu);
    });
    $('btnMoTaoGiaoNhan').addEventListener('click', moTaoGiaoNhan);
    $('btnTraCuuMstGn').addEventListener('click', traCuuMstGiaoNhan);
    $('btnLuuTaoGiaoNhan').addEventListener('click', luuTaoGiaoNhan);
    $('hsNguoiNhanChips')?.addEventListener('click', e => {
      const chip = e.target.closest('[data-hs-receiver]');
      if (!chip) return;
      $('hsNguoiNhanDau').value = chip.dataset.hsReceiver;
      $('hsNguoiNhanChips').querySelectorAll('[data-hs-receiver]').forEach(btn => {
        btn.classList.toggle('dang-chon', btn === chip);
      });
    });
    $('hsFileInput')?.addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 8 * 1024 * 1024) {
        hsDinhKemTam = null;
        $('hsFileTen').textContent = '';
        return hienThongBao('Tệp đính kèm hồ sơ tối đa 8MB', 'loi');
      }
      try {
        let duLieu = '';
        if (file.type.startsWith('image/') && typeof window.nenTepTruocKhiTaiLen === 'function') {
          duLieu = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_TEP);
        } else {
          duLieu = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Không thể đọc tệp đính kèm.'));
            reader.readAsDataURL(file);
          });
        }
        hsDinhKemTam = { ten: file.name || `hoso-${Date.now()}`, duLieu };
        $('hsFileTen').textContent = `Đã chọn: ${file.name}`;
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
      }
    });
    $('btnLuuNopHoSo')?.addEventListener('click', luuNopHoSo);
    $('gnTaoFileInput').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        gnTaoDinhKemDataUrl = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_TEP);
        $('gnTaoFileTen').textContent = `Đã chọn: ${file.name}`;
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
      }
    });
    $('gnSuaFileInput').addEventListener('change', async e => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        gnSuaDinhKemDataUrl = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_TEP);
        $('gnSuaFileTen').textContent = `Đã chọn: ${file.name}`;
        if (gnSuaDinhKemDataUrl.startsWith('data:image/')) {
          $('gnSuaPreviewImg').src = gnSuaDinhKemDataUrl;
          $('gnSuaPreviewWrap').hidden = false;
        } else {
          $('gnSuaPreviewWrap').hidden = true;
        }
      } catch (loi) {
        hienThongBao(loi.message, 'loi');
      }
    });
    $('btnLuuSuaGiaoNhan').addEventListener('click', luuSuaGiaoNhan);

    // Thông báo
    $('btnMoThongBao').addEventListener('click', moSheetThongBao);
    $('btnBatThongBaoDay').addEventListener('click', batThongBaoDay);
    $('btnTbTruoc').addEventListener('click', () => {
      if (tbTrang > 1) { tbTrang -= 1; taiDanhSachThongBao(); }
    });
    $('btnTbSau').addEventListener('click', () => {
      if (tbTrang < tbTongTrang) { tbTrang += 1; taiDanhSachThongBao(); }
    });
    $('danhSachThongBao').addEventListener('click', e => {
      const card = e.target.closest('[data-notif-id]');
      if (card) moChiTietThongBao(card.dataset.notifId);
    });

    // Công nợ nhân viên
    $('cnNam').addEventListener('change', () => {
      trangThai.congNo.nam = Number($('cnNam').value) || new Date().getFullYear();
      trangThai.congNo.trangDon = 1;
      taiDuLieuCongNoNv();
    });
    $('cnThang').addEventListener('change', () => {
      trangThai.congNo.thang = Number($('cnThang').value) || 0;
      trangThai.congNo.trangDon = 1;
      taiDuLieuCongNoNv();
    });
    $('cnNhanVien').addEventListener('change', () => {
      trangThai.congNo.employeeId = $('cnNhanVien').value;
      trangThai.congNo.trangDon = 1;
      taiDuLieuCongNoNv();
    });
    $('cnSubTabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-cn-tab]');
      if (!btn) return;
      chuyenSubTabCongNo(btn.dataset.cnTab);
    });
    $('cnDanhSachThang').addEventListener('click', e => {
      const card = e.target.closest('[data-cn-month]');
      if (!card) return;
      const m = Number(card.dataset.cnMonth) || 0;
      trangThai.congNo.thang = trangThai.congNo.thang === m ? 0 : m;
      $('cnThang').value = String(trangThai.congNo.thang);
      taiDuLieuCongNoNv();
    });
    $('cnDanhSachDon').addEventListener('click', e => {
      const card = e.target.closest('[data-order-id]');
      if (card) moChiTietDon(card.dataset.orderId);
    });
    $('btnCnDonTruoc').addEventListener('click', () => {
      if (trangThai.congNo.trangDon > 1) {
        trangThai.congNo.trangDon -= 1;
        taiDuLieuCongNoNv();
      }
    });
    $('btnCnDonSau').addEventListener('click', () => {
      if (trangThai.congNo.trangDon < trangThai.congNo.tongTrangDon) {
        trangThai.congNo.trangDon += 1;
        taiDuLieuCongNoNv();
      }
    });
  }

  // ==================== CÔNG NỢ NHÂN VIÊN ====================
  async function khoiTaoVaTaiCongNoNv() {
    if (!$('cnNam').options.length) {
      const namHienTai = new Date().getFullYear();
      const dsNam = [];
      for (let y = namHienTai; y >= 2024; y -= 1) dsNam.push(y);
      $('cnNam').innerHTML = dsNam.map(y => `<option value="${y}">Năm ${y}</option>`).join('');
      $('cnNam').value = String(trangThai.congNo.nam);
    }

    if (!trangThai.congNo.daTaiOptions) {
      trangThai.congNo.daTaiOptions = true;
      try {
        const res = await goiApi('/api/cong-no/nhan-vien/options');
        const dsNv = res.data?.employees || [];
        if (dsNv.length > 1) {
          $('cnNhanVienWrap').hidden = false;
          $('cnNhanVien').innerHTML = '<option value="">Tất cả nhân viên</option>' +
            dsNv.map(nv => `<option value="${thoatHtml(nv.id)}">${thoatHtml(nv.name)}</option>`).join('');
        } else {
          $('cnNhanVienWrap').hidden = true;
          if (dsNv.length === 1) trangThai.congNo.employeeId = dsNv[0].id || '';
        }
      } catch (_) {
        $('cnNhanVienWrap').hidden = true;
      }
    }

    await taiDuLieuCongNoNv();
  }

  function chuyenSubTabCongNo(subTab) {
    trangThai.congNo.subTab = subTab;
    document.querySelectorAll('#cnSubTabs .buoc-tab').forEach(btn => {
      btn.classList.toggle('dang-chon', btn.dataset.cnTab === subTab);
    });
    $('cnPanelTongQuan').hidden = subTab !== 'tong-quan';
    $('cnPanelDonNo').hidden = subTab !== 'don-no';
    $('cnPanelThanhToan').hidden = subTab !== 'thanh-toan';
    taiDuLieuCongNoNv();
  }

  function taoQueryCongNo(coPhanTrang = false) {
    const p = new URLSearchParams();
    p.set('year', String(trangThai.congNo.nam));
    if (trangThai.congNo.thang > 0) p.set('month', String(trangThai.congNo.thang));
    if (trangThai.congNo.employeeId) p.set('employeeId', trangThai.congNo.employeeId);
    if (coPhanTrang) {
      p.set('page', String(trangThai.congNo.trangDon));
      p.set('limit', '20');
    }
    return p.toString();
  }

  async function taiDuLieuCongNoNv() {
    if (trangThai.congNo.boDieuKhien) trangThai.congNo.boDieuKhien.abort();
    const controller = new AbortController();
    trangThai.congNo.boDieuKhien = controller;

    const sub = trangThai.congNo.subTab;
    try {
      if (sub === 'tong-quan') {
        $('cnTongHopCards').innerHTML = '<div class="khung-cho" style="grid-column:span 2;"></div>';
        $('cnDanhSachThang').innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
        const res = await goiApi(`/api/cong-no/nhan-vien/settlement?${taoQueryCongNo(false)}`, { signal: controller.signal });
        const data = res.data || {};
        veTongQuanCongNoNv(data.summary || {}, data.months || []);
      } else if (sub === 'don-no') {
        $('cnDanhSachDon').innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
        $('cnPhanTrangDon').hidden = true;
        const res = await goiApi(`/api/cong-no/nhan-vien/orders?${taoQueryCongNo(true)}`, { signal: controller.signal });
        veDonCongNoNv(res.data || {});
      } else if (sub === 'thanh-toan') {
        $('cnDanhSachThanhToan').innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
        const res = await goiApi(`/api/cong-no/nhan-vien/payments?${taoQueryCongNo(false)}&limit=20`, { signal: controller.signal });
        veThanhToanCongNoNv(res.data || {});
      }
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      const htmlLoi = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
      if (sub === 'tong-quan') $('cnTongHopCards').innerHTML = htmlLoi;
      else if (sub === 'don-no') $('cnDanhSachDon').innerHTML = htmlLoi;
      else $('cnDanhSachThanhToan').innerHTML = htmlLoi;
    }
  }

  function veTongQuanCongNoNv(summary, months) {
    const remaining = Number(summary.remaining || 0);
    const incurred = Number(summary.incurred || 0);
    const paid = Number(summary.paid || 0);
    const payable = Number(summary.payable || 0);
    const net = Number(summary.net || 0);
    const opening = Number(summary.opening || 0);
    const kyText = trangThai.congNo.thang > 0 ? `Tháng ${trangThai.congNo.thang}/${trangThai.congNo.nam}` : `Cả năm ${trangThai.congNo.nam}`;

    $('cnTongHopCards').innerHTML = `
      <div class="the-chi-so-cn noi-bat">
        <div class="nhan-chi-so">Còn phải nộp (${thoatHtml(kyText)})</div>
        <div class="gia-tri-chi-so">${dinhDangTien(remaining)}</div>
        <div class="phu-de" style="color:rgba(255,255,255,0.82);margin-top:4px;">
          Nợ đầu kỳ: ${dinhDangTien(opening)} • ${thoatHtml(summary.status || '')}
        </div>
      </div>
      <div class="the-chi-so-cn">
        <div class="nhan-chi-so">Phát sinh đơn (${Number(summary.orderCount || 0)} đơn)</div>
        <div class="gia-tri-chi-so">${dinhDangTien(incurred)}</div>
      </div>
      <div class="the-chi-so-cn">
        <div class="nhan-chi-so">Đã nộp / Thanh toán</div>
        <div class="gia-tri-chi-so vang">${dinhDangTien(paid)}</div>
      </div>
      <div class="the-chi-so-cn">
        <div class="nhan-chi-so">Lương &amp; phí phải trả</div>
        <div class="gia-tri-chi-so">${dinhDangTien(payable)}</div>
      </div>
      <div class="the-chi-so-cn">
        <div class="nhan-chi-so">Đối soát thực nhận</div>
        <div class="gia-tri-chi-so ${net < 0 ? 'do' : ''}">${dinhDangTien(net)}</div>
      </div>
    `;

    if (!months.length) {
      $('cnDanhSachThang').innerHTML = '<div class="trang-thai-rong">Chưa có dữ liệu công nợ theo tháng.</div>';
      return;
    }

    $('cnDanhSachThang').innerHTML = months.map(m => {
      const dangChon = trangThai.congNo.thang === m.month;
      return `
        <article class="the-thang-cn ${dangChon ? 'dang-chon' : ''}" data-cn-month="${m.month}">
          <div class="the-dau">
            <span class="ma-don">Tháng ${m.month}/${trangThai.congNo.nam}</span>
            <span class="nhan-tt ${m.remaining > 0 ? 'vang' : 'xanh-la'}">${m.remaining > 0 ? `Còn ${dinhDangTien(m.remaining)}` : 'Đã cân đối'}</span>
          </div>
          <div class="phu-de">Đầu kỳ: ${dinhDangTien(m.opening)} • Phát sinh: ${dinhDangTien(m.incurred)}</div>
          <div class="phu-de">Đã nộp: ${dinhDangTien(m.paid)} • Lương/Phí: ${dinhDangTien(m.payable)}</div>
          <div class="the-chan">
            <span>${Number(m.orderCount || 0)} đơn phát sinh</span>
            <span class="so-tien">Đối soát: ${dinhDangTien(m.net)}</span>
          </div>
        </article>
      `;
    }).join('');
  }

  function veDonCongNoNv(data) {
    const items = data.items || [];
    trangThai.congNo.tongTrangDon = data.totalPages || 1;
    $('cnThongTinDon').textContent = `${data.total || 0} đơn phát sinh • Tổng phải nộp: ${dinhDangTien(data.totalCost || 0)}`;

    if (!items.length) {
      $('cnDanhSachDon').innerHTML = '<div class="trang-thai-rong">Không có đơn công nợ trong kỳ đã chọn.</div>';
      $('cnPhanTrangDon').hidden = true;
      return;
    }

    $('cnDanhSachDon').innerHTML = items.map(item => `
      <article class="the-don" data-order-id="${thoatHtml(item._id)}">
        <div class="the-dau">
          <span class="ma-don">${thoatHtml(item.code || '---')}</span>
          <span class="nhan-tt ${item.remaining > 0 ? 'vang' : 'xanh-la'}">${item.remaining > 0 ? `Còn ${dinhDangTien(item.remaining)}` : 'Đã nộp đủ'}</span>
        </div>
        <div class="ten-khach">${thoatHtml(item.company || 'Khách hàng')}</div>
        <div class="phu-de">MST: ${thoatHtml(item.mst || '---')} • ${thoatHtml(item.ncc || '')}</div>
        <div class="phu-de">${thoatHtml(item.pack || '')}${item.date ? ` • ${thoatHtml(item.date)}` : ''}</div>
        <div class="the-chan">
          <span>Đã UNC: ${dinhDangTien(item.uncPaid)}</span>
          <span class="so-tien">Phải nộp: ${dinhDangTien(item.cost)}</span>
        </div>
      </article>
    `).join('');

    $('cnPhanTrangDon').hidden = false;
    $('cnNhanTrangDon').textContent = `Trang ${trangThai.congNo.trangDon} / ${trangThai.congNo.tongTrangDon}`;
    $('btnCnDonTruoc').disabled = trangThai.congNo.trangDon <= 1;
    $('btnCnDonSau').disabled = trangThai.congNo.trangDon >= trangThai.congNo.tongTrangDon;
  }

  function veThanhToanCongNoNv(data) {
    const unc = data.unc || [];
    const ttDon = data.thanhToanDon || [];
    const trucTiep = data.items || [];
    const tong = Number(data.uncTotal || 0) + Number(data.thanhToanDonTotal || 0) + Number(data.directTotal || 0);
    $('cnThongTinThanhToan').textContent = `Tổng đã thanh toán / nộp: ${dinhDangTien(tong)}`;

    const khoi = [];
    if (unc.length) {
      khoi.push(`<div class="tieu-de-nho">UNC đã duyệt (${data.uncCount || unc.length} phiếu • ${dinhDangTien(data.uncTotal)})</div>`);
      khoi.push(...unc.map(u => `
        <article class="the-trang">
          <div class="the-dau">
            <span class="ma-don">${thoatHtml(u.code || 'UNC')}</span>
            <span class="so-tien">${dinhDangTien(u.amount)}</span>
          </div>
          <div class="phu-de">Kỳ: ${thoatHtml(u.paymentPeriod || '---')}${u.ncc ? ` • ${thoatHtml(u.ncc)}` : ''}</div>
          ${u.content ? `<div class="phu-de">${thoatHtml(u.content)}</div>` : ''}
        </article>
      `));
    }
    if (ttDon.length) {
      khoi.push(`<div class="tieu-de-nho">Khách thanh toán theo đơn (${data.thanhToanDonCount || ttDon.length} • ${dinhDangTien(data.thanhToanDonTotal)})</div>`);
      khoi.push(...ttDon.map(t => `
        <article class="the-trang">
          <div class="the-dau">
            <span class="ma-don">${thoatHtml(t.code || '---')}</span>
            <span class="so-tien">${dinhDangTien(t.amount)}</span>
          </div>
          <div class="phu-de">${t.date ? new Date(t.date).toLocaleDateString('vi-VN') : ''}</div>
        </article>
      `));
    }
    if (trucTiep.length) {
      khoi.push(`<div class="tieu-de-nho">Thanh toán trực tiếp (${data.total || trucTiep.length} • ${dinhDangTien(data.directTotal)})</div>`);
      khoi.push(...trucTiep.map(d => `
        <article class="the-trang">
          <div class="the-dau">
            <span class="ma-don">${thoatHtml(d.paymentMethod || 'Nộp trực tiếp')}</span>
            <span class="so-tien">${dinhDangTien(d.amount)}</span>
          </div>
          <div class="phu-de">Ngày: ${thoatHtml(d.paymentDate || '---')} • Kỳ: ${thoatHtml(d.paymentPeriod || '---')}</div>
          ${d.note ? `<div class="phu-de">${thoatHtml(d.note)}</div>` : ''}
        </article>
      `));
    }

    $('cnDanhSachThanhToan').innerHTML = khoi.length
      ? khoi.join('')
      : '<div class="trang-thai-rong">Chưa có lịch sử thanh toán trong kỳ này.</div>';
  }

  // ==================== BẢNG ĐIỀU KHIỂN (TỔNG QUAN) ====================
  function dinhDangTienGon(so) {
    const val = Number(so || 0);
    if (!Number.isFinite(val) || val === 0) return '0';
    const dau = val < 0 ? '-' : '';
    const abs = Math.abs(val);
    if (abs >= 1e9) return `${dau}${(abs / 1e9).toFixed(1).replace(/\.0$/, '')}tỷ`;
    if (abs >= 1e6) return `${dau}${(abs / 1e6).toFixed(1).replace(/\.0$/, '')}tr`;
    if (abs >= 1e3) return `${dau}${Math.round(abs / 1e3)}k`;
    return `${dau}${Math.round(abs)}`;
  }

  function tinhDeltaPhanTram(nay, truoc) {
    const h = Number(nay || 0);
    const t = Number(truoc || 0);
    if (h === t) return { text: '0%', cls: 'ngang' };
    if (t === 0) return { text: h > 0 ? 'Mới' : '-100%', cls: h > 0 ? 'tang' : 'giam' };
    const pct = ((h - t) / Math.abs(t)) * 100;
    const dau = pct > 0 ? '+' : '';
    return { text: `${dau}${pct.toFixed(1).replace(/\.0$/, '')}%`, cls: pct > 0 ? 'tang' : 'giam' };
  }

  function capNhatBoLocDashboard() {
    if ($('dbNam') && !$('dbNam').options.length) {
      const namHienTai = new Date().getFullYear();
      const ds = [];
      for (let y = namHienTai; y >= 2024; y -= 1) ds.push(y);
      $('dbNam').innerHTML = ds.map(y => `<option value="${y}">Năm ${y}</option>`).join('');
      $('dbNam').value = String(trangThai.dashboard.nam);
      $('dbThang').value = String(trangThai.dashboard.thang);
      $('dbQuy').value = String(trangThai.dashboard.quy);
    }
    const cheDo = trangThai.dashboard.cheDo;
    $('dbBoLocThoiGian').hidden = cheDo === 'day';
    $('dbThang').hidden = cheDo !== 'month';
    $('dbQuy').hidden = cheDo !== 'quarter';
  }

  async function taiBangDieuKhien() {
    capNhatBoLocDashboard();
    if (trangThai.dashboard.boDieuKhien) trangThai.dashboard.boDieuKhien.abort();
    const controller = new AbortController();
    trangThai.dashboard.boDieuKhien = controller;

    $('dbKpiChinh').innerHTML = '<div class="khung-cho" style="grid-column:span 2;"></div>';
    $('dbTrangThai').innerHTML = '<div class="khung-cho"></div>';
    $('dbBieuDo').innerHTML = '<div class="khung-cho"></div>';
    $('dbTopNcc').innerHTML = '<div class="khung-cho"></div>';

    try {
      const db = trangThai.dashboard;
      const p = new URLSearchParams({ period: db.cheDo });
      if (db.cheDo === 'month') {
        p.set('thangTongQuan', `${db.nam}-${String(db.thang).padStart(2, '0')}`);
      } else if (db.cheDo === 'quarter') {
        const thangDauQuy = (db.quy - 1) * 3 + 1;
        p.set('thangTongQuan', `${db.nam}-${String(thangDauQuy).padStart(2, '0')}`);
      } else if (db.cheDo === 'year') {
        p.set('thangTongQuan', `${db.nam}-01`);
      }

      const res = await goiApi(`/api/orders/stats?${p.toString()}`, { signal: controller.signal });
      trangThai.dashboard.duLieu = res.data || {};
      veBangDieuKhien();
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      $('dbKpiChinh').innerHTML = `<div class="hop-loi" style="grid-column:span 2;">${thoatHtml(loi.message)}</div>`;
      $('dbTrangThai').innerHTML = '';
      $('dbBieuDo').innerHTML = '';
      $('dbTopNcc').innerHTML = '';
    }
  }

  function veBangDieuKhien() {
    const d = trangThai.dashboard.duLieu;
    if (!d) return;

    const tenNv = trangThai.nguoiDung?.employee?.name || trangThai.nguoiDung?.username || '';
    $('dbLoiChao').textContent = tenNv ? `Xin chào, ${tenNv}` : 'Tổng quan hoạt động';
    $('dbCapNhatLuc').textContent = d.capNhatLuc
      ? `Cập nhật lúc ${new Date(d.capNhatLuc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`
      : 'Số liệu trực tiếp';

    const db = trangThai.dashboard;
    const nhanMap = {
      day: { ky: 'Hôm nay', soSanh: 'so với hôm qua' },
      month: { ky: `Tháng ${db.thang}/${db.nam}`, soSanh: 'so với tháng trước' },
      quarter: { ky: `Quý ${db.quy}/${db.nam}`, soSanh: 'so với quý trước' },
      year: { ky: `Năm ${db.nam}`, soSanh: 'so với năm trước' }
    };
    const { ky: nhanKy, soSanh: nhanSoSanh } = nhanMap[db.cheDo] || nhanMap.day;

    const cur = d.current || {};
    const prev = d.previous || {};

    const deltaDt = tinhDeltaPhanTram(cur.totalRevenue, prev.totalRevenue);
    const deltaDon = tinhDeltaPhanTram(cur.orderCount, prev.orderCount);
    const coTaiChinh = Boolean(d.coQuyenTaiChinh);

    const kpiCards = [
      `<div class="the-chi-so-cn noi-bat">
        <div class="nhan-chi-so">Doanh thu (${thoatHtml(nhanKy)}) <span class="db-ty-le-badge ${deltaDt.cls}">${thoatHtml(deltaDt.text)}</span></div>
        <div class="gia-tri-chi-so">${dinhDangTien(cur.totalRevenue)}</div>
        <div class="phu-de" style="color:rgba(255,255,255,0.82);margin-top:4px;">${thoatHtml(nhanSoSanh)}: ${dinhDangTien(prev.totalRevenue)}</div>
      </div>`,
      `<div class="the-chi-so-cn">
        <div class="nhan-chi-so">Tổng đơn <span class="db-ty-le-badge ${deltaDon.cls}">${thoatHtml(deltaDon.text)}</span></div>
        <div class="gia-tri-chi-so">${Number(cur.orderCount || 0).toLocaleString('vi-VN')}</div>
      </div>`,
      `<div class="the-chi-so-cn">
        <div class="nhan-chi-so">Đã kích hoạt</div>
        <div class="gia-tri-chi-so vang">${Number(cur.activatedCount || 0).toLocaleString('vi-VN')}</div>
      </div>`
    ];

    if (coTaiChinh) {
      kpiCards.push(
        `<div class="the-chi-so-cn">
          <div class="nhan-chi-so">Đã thu</div>
          <div class="gia-tri-chi-so">${dinhDangTien(cur.totalCollected)}</div>
        </div>`,
        `<div class="the-chi-so-cn">
          <div class="nhan-chi-so">Còn nợ</div>
          <div class="gia-tri-chi-so ${Number(cur.totalDebt || 0) > 0 ? 'do' : ''}">${dinhDangTien(cur.totalDebt)}</div>
        </div>`
      );
    }
    $('dbKpiChinh').innerHTML = kpiCards.join('');

    // Cơ cấu trạng thái trong kỳ
    const tongTt = Number(cur.orderCount || 0);
    const hoanThanh = Number(cur.completedCount || 0);
    const daKichHoat = Number(cur.activatedCount || 0);
    const daHuy = Number(cur.rejectedCount || 0);
    const dangXuLy = Math.max(0, tongTt - daKichHoat - daHuy);
    const danhMucTt = [
      { nhan: 'Hoàn thành', sl: hoanThanh, mau: '#047857' },
      { nhan: 'Đã kích hoạt', sl: daKichHoat, mau: '#0F8A64' },
      { nhan: 'Đang xử lý', sl: dangXuLy, mau: '#D4AF37' },
      { nhan: 'Đã hủy', sl: daHuy, mau: '#DC2626' }
    ];
    $('dbTrangThai').innerHTML = `
      <div class="hang-giua">
        <strong style="color:var(--mau-chinh);">Cơ cấu trạng thái (${thoatHtml(nhanKy)})</strong>
        <span class="phu-de">${tongTt} đơn</span>
      </div>
      <div class="thanh-ti-le-tong">
        ${tongTt > 0 ? danhMucTt.filter(x => x.sl > 0).map(x => `<span style="width:${(x.sl / tongTt) * 100}%;background:${x.mau};"></span>`).join('') : '<span style="width:100%;background:#E2E8F0;"></span>'}
      </div>
      <div class="chu-thich-trang-thai">
        ${danhMucTt.map(x => `
          <div class="muc-chu-thich">
            <span class="cham-mau" style="background:${x.mau};"></span>
            <span>${x.nhan}: <strong>${x.sl}</strong></span>
          </div>
        `).join('')}
      </div>
    `;

    // Biểu đồ xu hướng
    const rawXuHuong = Array.isArray(d.xuHuong) ? d.xuHuong : [];
    let cotList = [];
    let tieuDeBieuDo = 'Xu hướng doanh thu';
    if (db.cheDo === 'year') {
      tieuDeBieuDo = `Xu hướng doanh thu Năm ${db.nam}`;
      cotList = rawXuHuong.map(x => ({ nhan: x.nhan || '', giaTri: Number(x.doanhThu || 0) }));
    } else if (db.cheDo === 'quarter') {
      tieuDeBieuDo = `Xu hướng doanh thu Quý ${db.quy}/${db.nam}`;
      const gopThang = new Map();
      rawXuHuong.forEach(x => {
        const thang = Number(String(x.moc || '').slice(5, 7));
        if (!thang) return;
        gopThang.set(thang, (gopThang.get(thang) || 0) + Number(x.doanhThu || 0));
      });
      cotList = Array.from(gopThang.entries()).map(([t, gt]) => ({ nhan: `T${t}`, giaTri: gt }));
    } else {
      tieuDeBieuDo = db.cheDo === 'day' ? 'Xu hướng 7 ngày gần nhất' : `Xu hướng 7 ngày gần nhất (${nhanKy})`;
      const coDuLieu = rawXuHuong.filter(x => x.doanhThu > 0 || x.soDon > 0);
      const nguon = coDuLieu.length ? rawXuHuong.slice(0, rawXuHuong.lastIndexOf(coDuLieu[coDuLieu.length - 1]) + 1) : rawXuHuong;
      cotList = nguon.slice(-7).map(x => ({ nhan: x.nhan || '', giaTri: Number(x.doanhThu || 0) }));
    }

    const maxCot = Math.max(1, ...cotList.map(c => c.giaTri));
    $('dbBieuDo').innerHTML = `
      <strong style="color:var(--mau-chinh);">${thoatHtml(tieuDeBieuDo)}</strong>
      <div class="bieu-do-cot-wrap">
        ${cotList.length ? cotList.map(c => {
          const chieuCao = Math.max(4, Math.round((c.giaTri / maxCot) * 100));
          return `
            <div class="bieu-do-cot-item">
              <span class="bieu-do-gia-tri">${dinhDangTienGon(c.giaTri)}</span>
              <div class="bieu-do-cot" style="height:${chieuCao}%;"></div>
              <span class="bieu-do-nhan">${thoatHtml(c.nhan)}</span>
            </div>
          `;
        }).join('') : '<div class="phu-de">Chưa có dữ liệu xu hướng.</div>'}
      </div>
    `;

    // Top NCC trong kỳ
    const topNcc = (Array.isArray(d.theoNcc) ? d.theoNcc : []).slice(0, 6);
    const maxNcc = Math.max(1, ...topNcc.map(n => Number(n.doanhThu || 0)));
    $('dbTopNcc').innerHTML = `
      <strong style="color:var(--mau-chinh);">Top nhà cung cấp (${thoatHtml(nhanKy)})</strong>
      ${topNcc.length ? topNcc.map(n => {
        const dt = Number(n.doanhThu || 0);
        const pct = Math.max(4, Math.round((dt / maxNcc) * 100));
        return `
          <div class="muc-ncc-row">
            <div class="hang-giua" style="font-size:13px;">
              <span><strong>${thoatHtml(n.ncc || n._id || 'Khác')}</strong> (${Number(n.soDon || n.soLuong || 0)} đơn)</span>
              <span class="so-tien" style="font-size:13px;">${dinhDangTien(dt)}</span>
            </div>
            <div class="muc-ncc-bar"><span style="width:${pct}%;"></span></div>
          </div>
        `;
      }).join('') : '<div class="phu-de" style="margin-top:8px;">Chưa có số liệu NCC trong kỳ.</div>'}
    `;
  }

  // ==================== THÔNG BÁO (CHỈ XEM) & WEB PUSH ====================
  let tbTrang = 1;
  let tbTongTrang = 1;
  let swRegistration = null;

  function datBadgeAppIcon(so) {
    try {
      if (so > 0 && typeof navigator.setAppBadge === 'function') {
        navigator.setAppBadge(so).catch(() => {});
      } else if (so <= 0 && typeof navigator.clearAppBadge === 'function') {
        navigator.clearAppBadge().catch(() => {});
      }
    } catch (_) {}
  }

  function base64UrlSangUint8Array(base64Url) {
    const pad = '='.repeat((4 - (base64Url.length % 4)) % 4);
    const base64 = (base64Url + pad).replace(/-/g, '+').replace(/_/g, '/');
    const raw = window.atob(base64);
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i += 1) arr[i] = raw.charCodeAt(i);
    return arr;
  }

  async function dangKyServiceWorkerVaPush() {
    if (!('serviceWorker' in navigator)) return null;
    try {
      swRegistration = await navigator.serviceWorker.register('/mobile/sw.js', { scope: '/mobile' });
      navigator.serviceWorker.addEventListener('message', event => {
        if (event.data?.loai === 'MO_THONG_BAO') {
          moSheetThongBao();
        }
      });
      return swRegistration;
    } catch (_) {
      return null;
    }
  }

  async function capNhatSoThongBaoChuaDoc() {
    if (!trangThai.token || !coQuyen('view_notifications')) return;
    try {
      const since = localStorage.getItem(KHOA_MOC_DOC_THONG_BAO) || '';
      const q = since ? `?since=${encodeURIComponent(since)}` : '';
      const res = await goiApi(`/api/notifications/unread-count${q}`);
      const so = Number(res.data?.count || 0);
      const badge = $('badgeThongBaoHeader');
      badge.textContent = so > 99 ? '99+' : String(so);
      badge.hidden = so <= 0;
      datBadgeAppIcon(so);
    } catch (_) {}
  }

  async function capNhatTrangThaiNutPush() {
    const hop = $('hopBatPush');
    const txt = $('trangThaiPushText');
    const btn = $('btnBatThongBaoDay');
    if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) {
      hop.hidden = false;
      txt.textContent = 'Trên iPhone: bấm Chia sẻ (↑) → Thêm vào Màn hình chính để bật thông báo đẩy.';
      btn.hidden = true;
      return;
    }
    try {
      const cfg = await goiApi('/api/notifications/push-config');
      if (!cfg.data?.enabled || !cfg.data?.publicKey) {
        hop.hidden = true;
        return;
      }
      const reg = swRegistration || await dangKyServiceWorkerVaPush();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub && Notification.permission === 'granted') {
        hop.hidden = true;
        return;
      }
      hop.hidden = false;
      btn.hidden = Notification.permission === 'denied';
      txt.textContent = Notification.permission === 'denied'
        ? 'Bạn đã chặn thông báo. Hãy bật lại trong Cài đặt iPhone.'
        : 'Bật để hiện thông báo & số đỏ ngoài icon ứng dụng.';
    } catch (_) {
      hop.hidden = true;
    }
  }

  async function batThongBaoDay() {
    const btn = $('btnBatThongBaoDay');
    btn.disabled = true;
    btn.textContent = 'Đang bật...';
    try {
      const quyen = await Notification.requestPermission();
      if (quyen !== 'granted') {
        throw new Error('Bạn chưa cấp quyền nhận thông báo.');
      }
      const cfg = await goiApi('/api/notifications/push-config');
      const publicKey = cfg.data?.publicKey;
      if (!publicKey) throw new Error('Máy chủ chưa cấu hình khóa thông báo đẩy.');
      const reg = swRegistration || await dangKyServiceWorkerVaPush();
      if (!reg) throw new Error('Trình duyệt chưa hỗ trợ Service Worker.');

      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: base64UrlSangUint8Array(publicKey)
        });
      }
      await goiApi('/api/notifications/push-subscribe', {
        method: 'POST',
        body: sub.toJSON()
      });
      hienThongBao('Đã bật thông báo đẩy cho thiết bị này', 'thanh-cong');
      $('hopBatPush').hidden = true;
    } catch (loi) {
      hienThongBao(loi.message || 'Không thể bật thông báo đẩy', 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Bật ngay';
    }
  }

  async function moSheetThongBao() {
    tbTrang = 1;
    moSheet('sheetThongBao');
    capNhatTrangThaiNutPush();
    taiDanhSachThongBao();
    localStorage.setItem(KHOA_MOC_DOC_THONG_BAO, new Date().toISOString());
    $('badgeThongBaoHeader').hidden = true;
    datBadgeAppIcon(0);
    goiApi('/api/notifications/mark-read', { method: 'POST' }).catch(() => {});
  }

  async function taiDanhSachThongBao() {
    const hop = $('danhSachThongBao');
    const phanTrang = $('phanTrangThongBao');
    hop.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    phanTrang.hidden = true;
    try {
      const res = await goiApi(`/api/notifications?published=1&page=${tbTrang}&limit=20`);
      const items = res.data || [];
      tbTongTrang = res.meta?.totalPages || 1;
      if (!items.length) {
        hop.innerHTML = '<div class="trang-thai-rong">Chưa có thông báo nào.</div>';
        return;
      }
      const nhanMucDo = { urgent: ['Khẩn', 'do'], important: ['Quan trọng', 'vang'], normal: ['Thông báo', 'xanh-la'] };
      hop.innerHTML = items.map(tb => {
        const [nhan, cls] = nhanMucDo[tb.priority] || nhanMucDo.normal;
        const ngay = tb.createdAt ? new Date(tb.createdAt).toLocaleString('vi-VN') : '';
        return `
          <article class="the-thong-bao" data-notif-id="${thoatHtml(tb._id)}">
            <div class="the-dau">
              <span class="nhan-tt ${cls}">${nhan}</span>
              <span class="phu-de">${thoatHtml(ngay)}</span>
            </div>
            <div class="ten-khach">${thoatHtml(tb.title || 'Thông báo')}</div>
            <div class="phu-de">${tb.announcer ? `Người đăng: ${thoatHtml(tb.announcer)}` : 'Golden Sign ERP'}${tb.attachmentName ? ' • Có tệp đính kèm' : ''}</div>
          </article>
        `;
      }).join('');
      phanTrang.hidden = false;
      $('nhanTrangTb').textContent = `Trang ${tbTrang} / ${tbTongTrang}`;
      $('btnTbTruoc').disabled = tbTrang <= 1;
      $('btnTbSau').disabled = tbTrang >= tbTongTrang;
    } catch (loi) {
      hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function lamSachHtmlThongBao(rawHtml) {
    const chuoi = String(rawHtml || '').trim();
    if (!chuoi) return '';
    const coTheHtml = /<\/?[a-z][\s\S]*>/i.test(chuoi);
    if (!coTheHtml) {
      return thoatHtml(chuoi).replace(/\n/g, '<br>');
    }
    const theChoPhep = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'DIV', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'A', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD']);
    const theXoaBo = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'LINK', 'META']);
    const doc = new DOMParser().parseFromString(chuoi, 'text/html');

    function duyetNode(node) {
      Array.from(node.childNodes).forEach(con => {
        if (con.nodeType === Node.COMMENT_NODE) {
          con.remove();
          return;
        }
        if (con.nodeType !== Node.ELEMENT_NODE) return;
        const tag = con.tagName;
        if (theXoaBo.has(tag)) {
          con.remove();
          return;
        }
        duyetNode(con);
        if (!theChoPhep.has(tag)) {
          con.replaceWith(...Array.from(con.childNodes));
          return;
        }
        const href = tag === 'A' ? String(con.getAttribute('href') || '').trim() : '';
        Array.from(con.attributes).forEach(attr => con.removeAttribute(attr.name));
        if (tag === 'A' && /^(https?:|mailto:|tel:)/i.test(href)) {
          con.setAttribute('href', href);
          con.setAttribute('target', '_blank');
          con.setAttribute('rel', 'noopener noreferrer');
        }
      });
    }

    duyetNode(doc.body);
    return doc.body.innerHTML;
  }

  async function moChiTietThongBao(id) {
    $('ctTbTieuDe').textContent = 'Đang tải...';
    $('ctTbNoiDung').innerHTML = '<div class="khung-cho"></div>';
    moSheet('sheetChiTietThongBao');
    try {
      const res = await goiApi(`/api/notifications/detail/${encodeURIComponent(id)}`);
      const tb = res.data || {};
      $('ctTbTieuDe').textContent = tb.title || 'Chi tiết thông báo';
      const ngay = tb.createdAt ? new Date(tb.createdAt).toLocaleString('vi-VN') : '';
      const nutTep = tb.attachmentData
        ? `<div style="margin-top:12px;"><button type="button" id="btnXemTepThongBao" class="nut nut-vang nut-rong">Xem tệp đính kèm (${thoatHtml(tb.attachmentName || 'Tệp')})</button></div>`
        : '';
      $('ctTbNoiDung').innerHTML = `
        <div class="nhom-chi-tiet">
          <div class="phu-de"><strong>${thoatHtml(tb.announcer || 'Golden Sign ERP')}</strong>${ngay ? ` • ${thoatHtml(ngay)}` : ''}</div>
        </div>
        <div class="the-trang">
          <div class="noi-dung-thong-bao">${lamSachHtmlThongBao(tb.content || '')}</div>
          ${nutTep}
        </div>
      `;
      $('btnXemTepThongBao')?.addEventListener('click', () => {
        moLightbox(tb.attachmentName || 'Tệp thông báo', tb.attachmentData);
      });
    } catch (loi) {
      $('ctTbNoiDung').innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  // ==================== TRA CỨU TOÀN HỆ THỐNG ====================
  let boDieuKhienTraCuu = null;
  let nguCanhTraCuu = { mst: '', company: '', customerName: '', customerPhone: '' };

  function moSheetTraCuuHeThong() {
    moSheet('sheetTraCuuToanHeThong');
    setTimeout(() => $('inpTraCuuHeThong')?.focus(), 120);
  }

  async function thucHienTraCuuHeThong() {
    const tuKhoa = String($('inpTraCuuHeThong').value || '').trim();
    const hop = $('ketQuaTraCuuHeThong');
    if (tuKhoa.length < 2) {
      hop.innerHTML = '<div class="hop-loi">Vui lòng nhập ít nhất 2 ký tự để tra cứu.</div>';
      return;
    }

    if (boDieuKhienTraCuu) boDieuKhienTraCuu.abort();
    const controller = new AbortController();
    boDieuKhienTraCuu = controller;

    hop.innerHTML = '<div class="khung-cho"></div><div class="khung-cho" style="margin-top:10px;"></div>';

    try {
      const res = await goiApi(`/api/mst-lookup?q=${encodeURIComponent(tuKhoa)}`, { signal: controller.signal });
      const orders = res.data?.orders || [];
      const customers = res.data?.customers || [];
      const hoso = res.data?.hoso || [];

      if (!orders.length && !customers.length && !hoso.length) {
        hop.innerHTML = `<div class="trang-thai-rong">Không tìm thấy dữ liệu liên quan đến <strong>${thoatHtml(tuKhoa)}</strong>.</div>`;
        return;
      }

      const firstOrder = orders[0] || {};
      const firstCustomer = customers[0] || {};
      const firstHoso = hoso[0] || {};

      const mstSo = String(
        tuKhoa.replace(/\D/g, '').length >= 10
          ? tuKhoa.replace(/\D/g, '')
          : (firstOrder.MST || firstCustomer.mst || firstHoso.MST || '')
      ).replace(/\D/g, '');

      const company = firstOrder['Tên Công Ty '] || firstCustomer.company || firstHoso['TÊN CÔNG TY'] || firstCustomer.name || '--';
      const address = firstOrder['Địa Chỉ Công Ty'] || firstCustomer.deliveryAddress || '--';

      nguCanhTraCuu = {
        mst: mstSo,
        company,
        customerName: firstOrder['Tên Khách Hàng'] || firstCustomer.name || '',
        customerPhone: firstOrder.SĐT || firstCustomer.phone || ''
      };

      const tongGiaTri = orders.reduce((s, o) => s + (Number(o['Thành Tiền']) || 0), 0);
      const daThanhToan = orders.reduce((s, o) => s + (Number(o['KH Thanh Toán']) || Number(o['Thực Thu']) || 0), 0);
      const conNo = orders.reduce((s, o) => {
        const gt = Number(o['Thành Tiền']) || 0;
        const tt = Number(o['KH Thanh Toán']) || Number(o['Thực Thu']) || 0;
        return s + (o['Còn lại'] !== undefined ? (Number(o['Còn lại']) || 0) : Math.max(0, gt - tt));
      }, 0);

      const nutHoTro = mstSo
        ? `<div class="hang-2-nut" style="margin-bottom:12px;">
            ${coQuyen('manage_orders') ? '<button type="button" id="btnMoFormHoTro" class="nut nut-nho nut-chinh">Ghi nhận hỗ trợ</button>' : '<span></span>'}
            <button type="button" id="btnXemLichSuHoTro" class="nut nut-nho nut-vang">Lịch sử hỗ trợ</button>
          </div>`
        : '';

      hop.innerHTML = `
        <div class="the-trang khoang-duoi">
          <div class="ten-khach">${thoatHtml(company)}</div>
          <div class="phu-de">${mstSo ? `MST: ${thoatHtml(mstSo)} • ` : ''}${thoatHtml(address)}</div>
        </div>

        <div class="luoi-chi-so-cn">
          <div class="the-chi-so-cn">
            <div class="nhan-chi-so">Đơn hàng</div>
            <div class="gia-tri-chi-so">${orders.length}</div>
          </div>
          <div class="the-chi-so-cn">
            <div class="nhan-chi-so">Tổng giá trị</div>
            <div class="gia-tri-chi-so">${dinhDangTien(tongGiaTri)}</div>
          </div>
          <div class="the-chi-so-cn">
            <div class="nhan-chi-so">Đã thanh toán</div>
            <div class="gia-tri-chi-so">${dinhDangTien(daThanhToan)}</div>
          </div>
          <div class="the-chi-so-cn">
            <div class="nhan-chi-so">Còn nợ</div>
            <div class="gia-tri-chi-so ${conNo > 0 ? 'do' : ''}">${dinhDangTien(conNo)}</div>
          </div>
        </div>

        ${nutHoTro}

        <div id="hopHoTroOnline" class="the-form khoang-duoi" hidden>
          <div class="hang-giua khoang-duoi">
            <strong>Ghi nhận hỗ trợ online</strong>
            <button type="button" id="btnDongFormHoTro" class="nut nut-nho nut-phu">Đóng</button>
          </div>
          <label class="truong-nhap"><span>MST</span><input id="htMst" type="text" readonly value="${thoatHtml(mstSo)}"></label>
          <label class="truong-nhap">
            <span>Kênh hỗ trợ</span>
            <select id="htKenh">
              <option>Điện thoại</option><option>Zalo</option><option>Email</option><option>Trực tiếp</option><option>Khác</option>
            </select>
          </label>
          <label class="truong-nhap">
            <span>Loại hỗ trợ</span>
            <select id="htLoai">
              <option>Tư vấn</option><option>Hướng dẫn sử dụng</option><option>Xử lý lỗi</option>
              <option>Hỗ trợ hóa đơn</option><option>Thay đổi thông tin</option><option>Đăng ký mới</option><option>Khác</option>
            </select>
          </label>
          <label class="truong-nhap"><span>Nội dung cần hỗ trợ *</span><textarea id="htYeuCau" rows="2" maxlength="600" placeholder="Nhập vấn đề của khách hàng..."></textarea></label>
          <label class="truong-nhap"><span>Hướng xử lý / Đã hỗ trợ</span><textarea id="htXuLy" rows="2" maxlength="600" placeholder="Nội dung đã tư vấn hoặc xử lý..."></textarea></label>
          <label class="truong-nhap">
            <span>Trạng thái</span>
            <select id="htTrangThai">
              <option>Đã xử lý</option><option>Đang xử lý</option><option>Chờ khách hàng phản hồi</option><option>Cần chuyển bộ phận khác</option>
            </select>
          </label>
          <label class="truong-nhap"><span>Hẹn xử lý tiếp</span><input id="htHenTiep" type="text" maxlength="180" placeholder="VD: Gọi lại ngày mai..."></label>
          <button type="button" id="btnLuuHoTroOnline" class="nut nut-chinh nut-rong">Lưu hỗ trợ</button>
        </div>

        <div id="hopLichSuHoTro" class="khoang-duoi" hidden></div>

        <div class="thanh-buoc" id="tcSubTabs">
          <button type="button" class="buoc-tab dang-chon" data-tc-tab="don">Đơn (${orders.length})</button>
          <button type="button" class="buoc-tab" data-tc-tab="khach">Khách (${customers.length})</button>
          <button type="button" class="buoc-tab" data-tc-tab="hoso">Hồ sơ (${hoso.length})</button>
        </div>

        <div id="tcPanelDon" class="danh-sach-the">
          ${orders.length ? orders.map(don => {
            const gt = Number(don['Thành Tiền']) || 0;
            const tt = Number(don['KH Thanh Toán']) || Number(don['Thực Thu']) || 0;
            const no = don['Còn lại'] !== undefined ? (Number(don['Còn lại']) || 0) : Math.max(0, gt - tt);
            const tinhTrang = don['TÌNH TRẠNG'] || 'MỚI';
            return `
              <article class="the-don" data-order-id="${thoatHtml(don._id)}">
                <div class="the-dau">
                  <span class="ma-don">${thoatHtml(don['Mã Đơn Hàng'] || '---')}</span>
                  <span class="nhan-tt ${layNhanTrangThaiClass(tinhTrang)}">${thoatHtml(tinhTrang)}</span>
                </div>
                <div class="ten-khach">${thoatHtml(layTenKhach(don))}</div>
                ${taoDongTenKhachHang(don)}
                <div class="phu-de">MST: ${thoatHtml(don.MST || '---')} • ${thoatHtml(don['Gói '] || don.NCC || '---')}</div>
                <div class="the-chan">
                  <span>Giá trị: ${dinhDangTien(gt)}</span>
                  <span class="so-tien" style="${no > 0 ? 'color:var(--mau-do);' : ''}">${no > 0 ? `Nợ ${dinhDangTien(no)}` : 'Đã thanh toán'}</span>
                </div>
              </article>
            `;
          }).join('') : '<div class="trang-thai-rong">Chưa có đơn hàng nào.</div>'}
        </div>

        <div id="tcPanelKhach" class="danh-sach-the" hidden>
          ${customers.length ? customers.map(kh => `
            <article class="the-trang">
              <div class="the-dau">
                <span class="ma-don">${thoatHtml(kh.code || 'KH')}</span>
                ${kh.phone ? `<a href="tel:${thoatHtml(kh.phone)}" class="lien-ket-phu">${thoatHtml(kh.phone)}</a>` : ''}
              </div>
              <div class="ten-khach ten-khach-gold">${thoatHtml(kh.name || '---')}</div>
              ${kh.company ? `<div class="phu-de">${thoatHtml(kh.company)}</div>` : ''}
              ${kh.mst ? `<div class="phu-de">MST: ${thoatHtml(kh.mst)}</div>` : ''}
              ${kh.deliveryAddress ? `<div class="phu-de">${thoatHtml(kh.deliveryAddress)}</div>` : ''}
            </article>
          `).join('') : '<div class="trang-thai-rong">Không có hồ sơ khách hàng khớp.</div>'}
        </div>

        <div id="tcPanelHoso" class="danh-sach-the" hidden>
          ${hoso.length ? hoso.map(hs => `
            <article class="the-trang">
              <div class="the-dau">
                <span class="ma-don">${thoatHtml(hs.ID || 'HS')}</span>
                <span class="nhan-tt ${layNhanTrangThaiClass(hs['TÌNH TRẠNG HỒ SƠ'])}">${thoatHtml(hs['TÌNH TRẠNG HỒ SƠ'] || '---')}</span>
              </div>
              <div class="ten-khach">${thoatHtml(hs['TÊN CÔNG TY'] || '---')}</div>
              <div class="phu-de">MST: ${thoatHtml(hs.MST || '---')} • Ngày nhận: ${thoatHtml(hs['NGÀY NHẬN'] || '---')}</div>
              ${hs['TÊN NHÂN VIÊN NHẬN'] ? `<div class="phu-de">NV nhận: ${thoatHtml(hs['TÊN NHÂN VIÊN NHẬN'])}</div>` : ''}
            </article>
          `).join('') : '<div class="trang-thai-rong">Không có hồ sơ nào khớp.</div>'}
        </div>
      `;

      $('tcSubTabs').addEventListener('click', e => {
        const btn = e.target.closest('[data-tc-tab]');
        if (!btn) return;
        const tab = btn.dataset.tcTab;
        document.querySelectorAll('#tcSubTabs .buoc-tab').forEach(b => b.classList.toggle('dang-chon', b.dataset.tcTab === tab));
        $('tcPanelDon').hidden = tab !== 'don';
        $('tcPanelKhach').hidden = tab !== 'khach';
        $('tcPanelHoso').hidden = tab !== 'hoso';
      });

      $('tcPanelDon').addEventListener('click', e => {
        const card = e.target.closest('[data-order-id]');
        if (card) moChiTietDon(card.dataset.orderId);
      });

      $('btnMoFormHoTro')?.addEventListener('click', () => {
        $('hopLichSuHoTro').hidden = true;
        $('hopHoTroOnline').hidden = false;
      });
      $('btnDongFormHoTro')?.addEventListener('click', () => {
        $('hopHoTroOnline').hidden = true;
      });
      $('btnLuuHoTroOnline')?.addEventListener('click', luuHoTroOnline);
      $('btnXemLichSuHoTro')?.addEventListener('click', () => {
        $('hopHoTroOnline').hidden = true;
        taiLichSuHoTro(mstSo);
      });
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function taiLichSuHoTro(mst) {
    const box = $('hopLichSuHoTro');
    if (!box || !mst) return;
    box.hidden = false;
    box.innerHTML = '<div class="khung-cho"></div>';
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    try {
      const res = await goiApi(`/api/support-logs?mst=${encodeURIComponent(mst)}`);
      const logs = res.data || [];
      if (!logs.length) {
        box.innerHTML = '<div class="trang-thai-rong">Chưa có lịch sử hỗ trợ cho MST này.</div>';
        return;
      }
      box.innerHTML = `<div class="hang-giua khoang-duoi"><strong style="color:var(--mau-chinh);">Lịch sử hỗ trợ (${logs.length})</strong><button type="button" id="btnDongLichSuHoTro" class="nut nut-nho nut-phu">Đóng</button></div><div class="danh-sach-the">` +
        logs.map(log => {
          const tg = log.createdAt ? new Date(log.createdAt).toLocaleString('vi-VN') : '';
          return `
            <article class="the-trang">
              <div class="the-dau">
                <span class="ma-don">${thoatHtml(log.supportCode || 'HT')}</span>
                <span class="nhan-tt ${layNhanTrangThaiClass(log.status)}">${thoatHtml(log.status || '')}</span>
              </div>
              <div class="phu-de">${thoatHtml(log.channel || '')} • ${thoatHtml(log.type || '')}${tg ? ` • ${thoatHtml(tg)}` : ''}</div>
              <div style="margin-top:4px;font-size:13.5px;"><strong>Yêu cầu:</strong> ${thoatHtml(log.request || '')}</div>
              ${log.resolution ? `<div style="margin-top:2px;font-size:13.5px;"><strong>Xử lý:</strong> ${thoatHtml(log.resolution)}</div>` : ''}
            </article>
          `;
        }).join('') + '</div>';
      $('btnDongLichSuHoTro')?.addEventListener('click', () => { box.hidden = true; });
    } catch (loi) {
      box.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function luuHoTroOnline() {
    const request = $('htYeuCau').value.trim();
    if (!request) return hienThongBao('Vui lòng nhập nội dung cần hỗ trợ', 'loi');
    const btn = $('btnLuuHoTroOnline');
    btn.disabled = true;
    btn.textContent = 'Đang lưu...';
    try {
      await goiApi('/api/support-logs', {
        method: 'POST',
        body: {
          mst: nguCanhTraCuu.mst,
          company: nguCanhTraCuu.company,
          customerName: nguCanhTraCuu.customerName,
          customerPhone: nguCanhTraCuu.customerPhone,
          channel: $('htKenh').value,
          type: $('htLoai').value,
          request,
          resolution: $('htXuLy').value.trim(),
          status: $('htTrangThai').value,
          followUp: $('htHenTiep').value.trim()
        }
      });
      $('hopHoTroOnline').hidden = true;
      $('htYeuCau').value = '';
      $('htXuLy').value = '';
      $('htHenTiep').value = '';
      hienThongBao('Đã lưu ghi nhận hỗ trợ', 'thanh-cong');
      taiLichSuHoTro(nguCanhTraCuu.mst);
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu hỗ trợ';
    }
  }

  // ==================== GIAO NHẬN & CHUYỂN PHÁT NHANH ====================
  async function moSheetGiaoNhan() {
    moSheet('sheetGiaoNhan');
    if (!trangThai.giaoNhan.daTaiOptions) {
      trangThai.giaoNhan.daTaiOptions = true;
      try {
        const res = await goiApi('/api/giao-nhan/options');
        const ds = res.statuses || [];
        $('locTrangThaiGn').innerHTML = '<option value="">Tất cả trạng thái</option>' +
          ds.map(s => `<option value="${thoatHtml(s)}">${thoatHtml(s)}</option>`).join('');
      } catch (_) {}
    }
    taiDanhSachGiaoNhan();
  }

  async function taiDanhSachGiaoNhan() {
    const hop = $('danhSachGiaoNhan');
    const phanTrang = $('phanTrangGn');
    if (trangThai.giaoNhan.boDieuKhien) trangThai.giaoNhan.boDieuKhien.abort();
    const controller = new AbortController();
    trangThai.giaoNhan.boDieuKhien = controller;

    hop.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    phanTrang.hidden = true;

    try {
      const gn = trangThai.giaoNhan;
      const p = new URLSearchParams({ page: String(gn.trang), limit: '20' });
      if (gn.tuKhoa) p.set('q', gn.tuKhoa);
      if (gn.status) p.set('status', gn.status);
      const res = await goiApi(`/api/giao-nhan?${p.toString()}`, { signal: controller.signal });
      const items = res.items || [];
      gn.coThem = Boolean(res.hasMore);

      if (!items.length) {
        hop.innerHTML = '<div class="trang-thai-rong">Không có phiếu giao nhận phù hợp.</div>';
        return;
      }

      hop.innerHTML = items.map((phieu, idx) => {
        const tt = phieu['TÌNH TRẠNG'] || 'Mới';
        const tenCty = phieu['TÊN CÔNG TY'] || phieu['TÊN KHÁCH HÀNG'] || 'Khách hàng';
        const tenKh = phieu['TÊN KHÁCH HÀNG'] || '';
        const sdt = String(phieu['SỐ ĐIỆN THOẠI'] || '').trim();
        const diaChi = String(phieu['ĐỊA CHỈ NGƯỜI NHẬN'] || '').trim();
        const bill = phieu['SỐ  BILL'] || '';
        const donVi = phieu['ĐƠN VỊ CPN'] || '';
        return `
          <article class="the-don" data-gn-index="${idx}">
            <div class="the-dau">
              <span class="ma-don">${thoatHtml(phieu.ID || 'GN')}</span>
              <span class="nhan-tt ${layNhanTrangThaiClass(tt)}">${thoatHtml(tt)}</span>
            </div>
            <div class="ten-khach">${thoatHtml(tenCty)}</div>
            ${tenKh && tenKh !== tenCty ? `<div class="phu-de ten-khach-gold">KH: ${thoatHtml(tenKh)}</div>` : ''}
            <div class="phu-de">${phieu.MST ? `MST: ${thoatHtml(phieu.MST)} • ` : ''}${thoatHtml(phieu['LOẠI CÔNG VIỆC'] || phieu['MỤC ĐÍCH CPN'] || 'Giao nhận')}</div>
            ${diaChi ? `<div class="phu-de">${thoatHtml(diaChi)}</div>` : ''}
            <div class="the-chan">
              <span>${thoatHtml(phieu['Nhân Viên Thực Hiện'] || donVi || phieu['TÊN NHÂN VIÊN'] || '---')}${bill ? ` • Bill: ${thoatHtml(bill)}` : ''}</span>
              ${sdt ? `<a href="tel:${thoatHtml(sdt)}" class="lien-ket-phu">${thoatHtml(sdt)}</a>` : `<span>${thoatHtml(phieu['NGÀY GỬI'] || '')}</span>`}
            </div>
          </article>
        `;
      }).join('');
      hop._items = items;

      phanTrang.hidden = false;
      $('nhanTrangGn').textContent = `Trang ${gn.trang}`;
      $('btnGnTruoc').disabled = gn.trang <= 1;
      $('btnGnSau').disabled = !gn.coThem;
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      hop.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function moChiTietGiaoNhan(phieu) {
    trangThai.giaoNhan.phieuDangMo = phieu;
    $('ctGnTieuDe').textContent = `Phiếu ${phieu.ID || ''}`;
    const dong = (nhan, gt) => gt ? `<div class="dong-chi-tiet"><span>${thoatHtml(nhan)}</span><strong>${thoatHtml(gt)}</strong></div>` : '';
    const sdt = String(phieu['SỐ ĐIỆN THOẠI'] || '').trim();
    const diaChi = String(phieu['ĐỊA CHỈ NGƯỜI NHẬN'] || '').trim();
    const mapUrl = diaChi ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(diaChi)}` : '';
    const nguoiGiaoMacDinh = phieu['Nhân Viên Thực Hiện'] || trangThai.nguoiDung?.employee?.name || trangThai.nguoiDung?.username || '';
    const lichSu = Array.isArray(phieu.quyTrinhGiaoNhan?.lichSu) ? phieu.quyTrinhGiaoNhan.lichSu : [];

    const htmlQuyTrinh = coQuyen('manage_orders') ? `
      <div class="nhom-chi-tiet">
        <h4>Cập nhật quy trình giao nhận</h4>
        <label class="truong-nhap"><span>Người giao</span><input id="gnNguoiGiao" type="text" value="${thoatHtml(nguoiGiaoMacDinh)}"></label>
        <div class="hang-2-nut" style="margin-top:0;">
          <button type="button" class="nut nut-nho nut-vang" data-gn-step="dang_giao">Đang giao</button>
          <button type="button" class="nut nut-nho nut-xanh" data-gn-step="da_giao">✓ Đã giao</button>
        </div>
        ${laAdmin() ? '<button type="button" class="nut nut-nho nut-phu nut-rong" style="margin-top:8px;" data-gn-step="da_kich_hoat">Đặt lại Đã kích hoạt</button>' : ''}
      </div>
    ` : '';

    const htmlLichSu = lichSu.length ? `
      <div class="nhom-chi-tiet">
        <h4>Lịch sử quy trình</h4>
        ${lichSu.slice().reverse().map(ls => `
          <div class="phu-de" style="padding:4px 0;border-bottom:1px solid rgba(6,78,59,0.07);">
            <strong>${thoatHtml(ls.buoc)}</strong> • ${thoatHtml(ls.nguoiGiao || ls.nguoiThaoTac || '')}
            ${ls.thoiGian ? ` (${new Date(ls.thoiGian).toLocaleString('vi-VN')})` : ''}
          </div>
        `).join('')}
      </div>
    ` : '';

    const htmlHanhDongGn = `
      <div class="hang-2-nut" style="margin-bottom:12px;">
        ${phieu['ĐÍNH KÈM'] ? '<button type="button" id="btnXemAnhGn" class="nut nut-nho nut-vang">Xem ảnh đính kèm</button>' : '<span></span>'}
        ${coQuyen('manage_orders') ? '<button type="button" id="btnMoSuaGn" class="nut nut-nho nut-chinh">Sửa &amp; Đính kèm</button>' : '<span></span>'}
      </div>
    `;

    $('ctGnNoiDung').innerHTML = `
      ${(phieu['ĐÍNH KÈM'] || coQuyen('manage_orders')) ? htmlHanhDongGn : ''}
      <div class="nhom-chi-tiet">
        <h4>Thông tin người nhận</h4>
        ${dong('Mã phiếu', phieu.ID)}
        ${dong('Tình trạng', phieu['TÌNH TRẠNG'])}
        ${dong('Công ty', phieu['TÊN CÔNG TY'])}
        ${dong('Khách hàng', phieu['TÊN KHÁCH HÀNG'])}
        ${dong('MST', phieu.MST)}
        ${sdt ? `<div class="dong-chi-tiet"><span>SĐT</span><a href="tel:${thoatHtml(sdt)}">${thoatHtml(sdt)} (Gọi)</a></div>` : ''}
        ${diaChi ? `<div class="dong-chi-tiet"><span>Địa chỉ</span><a href="${mapUrl}" target="_blank" rel="noopener">${thoatHtml(diaChi)} (Bản đồ)</a></div>` : ''}
      </div>
      <div class="nhom-chi-tiet">
        <h4>Chi tiết chuyển phát</h4>
        ${dong('Ngày gửi', phieu['NGÀY GỬI'])}
        ${dong('Ngày thực hiện', phieu['NGÀY THỰC HIỆN'])}
        ${dong('NV gửi', phieu['TÊN NHÂN VIÊN'])}
        ${dong('NV thực hiện', phieu['Nhân Viên Thực Hiện'])}
        ${dong('Loại công việc', phieu['LOẠI CÔNG VIỆC'])}
        ${dong('Mục đích CPN', phieu['MỤC ĐÍCH CPN'])}
        ${dong('Đơn vị CPN', phieu['ĐƠN VỊ CPN'])}
        ${dong('Số Bill', phieu['SỐ  BILL'])}
        ${dong('Chi phí', phieu['CHI PHÍ'])}
        ${dong('Ghi chú KH', phieu['GHI CHÚ NHU CẦU KHÁCH HÀNG'])}
        ${dong('Ghi chú CPN', phieu['GHI CHÚ\nCPN'])}
      </div>
      ${htmlQuyTrinh}
      ${htmlLichSu}
    `;

    $('ctGnNoiDung').querySelectorAll('[data-gn-step]').forEach(btn => {
      btn.addEventListener('click', () => capNhatQuyTrinhGiaoNhan(btn.dataset.gnStep));
    });
    $('btnXemAnhGn')?.addEventListener('click', () => xemAnhGiaoNhan(phieu._id));
    $('btnMoSuaGn')?.addEventListener('click', () => moSuaGiaoNhan(phieu));
    moSheet('sheetChiTietGiaoNhan');
  }

  let gnTaoDinhKemDataUrl = '';
  let gnSuaDinhKemDataUrl = '';

  async function xemAnhGiaoNhan(id) {
    try {
      hienThongBao('Đang tải tệp đính kèm...');
      const res = await goiApi(`/api/giao-nhan/${encodeURIComponent(id)}/attachment`);
      if (res.data?.url) {
        window.open(res.data.url, '_blank', 'noopener');
        return;
      }
      moLightbox(res.data?.fileName || 'Ảnh giao nhận', res.data?.dataUrl);
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  function moSuaGiaoNhan(phieu) {
    trangThai.giaoNhan.phieuDangMo = phieu;
    gnSuaDinhKemDataUrl = '';
    $('gnSuaTieuDe').textContent = `Sửa ${phieu.ID || 'phiếu'}`;
    $('gnSuaSoBill').value = phieu['SỐ  BILL'] || '';
    $('gnSuaDonViCpn').value = phieu['ĐƠN VỊ CPN'] || '';
    $('gnSuaChiPhi').value = phieu['CHI PHÍ'] || '';
    $('gnSuaNvThucHien').value = phieu['Nhân Viên Thực Hiện'] || '';
    $('gnSuaCongTy').value = phieu['TÊN CÔNG TY'] || '';
    $('gnSuaKhachHang').value = phieu['TÊN KHÁCH HÀNG'] || '';
    $('gnSuaSdt').value = phieu['SỐ ĐIỆN THOẠI'] || '';
    $('gnSuaDiaChi').value = phieu['ĐỊA CHỈ NGƯỜI NHẬN'] || '';
    $('gnSuaLoaiCv').value = phieu['LOẠI CÔNG VIỆC'] || '';
    $('gnSuaMucDich').value = phieu['MỤC ĐÍCH CPN'] || '';
    $('gnSuaGhiChuKh').value = phieu['GHI CHÚ NHU CẦU KHÁCH HÀNG'] || '';
    $('gnSuaGhiChuCpn').value = phieu['GHI CHÚ\nCPN'] || '';
    $('gnSuaFileInput').value = '';
    $('gnSuaFileTen').textContent = phieu['ĐÍNH KÈM'] ? 'Đang có tệp đính kèm cũ (chọn ảnh mới nếu muốn thay)' : '';
    $('gnSuaPreviewWrap').hidden = true;
    moSheet('sheetSuaGiaoNhan');
  }

  async function luuSuaGiaoNhan() {
    const phieu = trangThai.giaoNhan.phieuDangMo;
    if (!phieu) return;
    const btn = $('btnLuuSuaGiaoNhan');
    btn.disabled = true;
    btn.textContent = 'Đang lưu...';
    try {
      const body = {
        'SỐ  BILL': $('gnSuaSoBill').value.trim(),
        'ĐƠN VỊ CPN': $('gnSuaDonViCpn').value.trim(),
        'CHI PHÍ': $('gnSuaChiPhi').value.trim(),
        'Nhân Viên Thực Hiện': $('gnSuaNvThucHien').value.trim(),
        'TÊN CÔNG TY': $('gnSuaCongTy').value.trim(),
        'TÊN KHÁCH HÀNG': $('gnSuaKhachHang').value.trim(),
        'SỐ ĐIỆN THOẠI': $('gnSuaSdt').value.trim(),
        'ĐỊA CHỈ NGƯỜI NHẬN': $('gnSuaDiaChi').value.trim(),
        'LOẠI CÔNG VIỆC': $('gnSuaLoaiCv').value.trim(),
        'MỤC ĐÍCH CPN': $('gnSuaMucDich').value.trim(),
        'GHI CHÚ NHU CẦU KHÁCH HÀNG': $('gnSuaGhiChuKh').value.trim(),
        'GHI CHÚ\nCPN': $('gnSuaGhiChuCpn').value.trim()
      };
      if (gnSuaDinhKemDataUrl) body['ĐÍNH KÈM'] = gnSuaDinhKemDataUrl;
      const res = await goiApi(`/api/giao-nhan/${encodeURIComponent(phieu._id)}`, { method: 'PUT', body });
      dongSheet('sheetSuaGiaoNhan');
      hienThongBao('Đã cập nhật phiếu giao nhận', 'thanh-cong');
      if (res.data) moChiTietGiaoNhan(res.data);
      taiDanhSachGiaoNhan();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu thay đổi';
    }
  }

  async function capNhatQuyTrinhGiaoNhan(buoc) {
    const phieu = trangThai.giaoNhan.phieuDangMo;
    if (!phieu) return;
    const nguoiGiao = $('gnNguoiGiao')?.value?.trim() || '';
    try {
      const res = await goiApi(`/api/giao-nhan/${encodeURIComponent(phieu._id)}/quy-trinh`, {
        method: 'PATCH',
        body: { buoc, nguoiGiao }
      });
      hienThongBao(res.message || 'Đã cập nhật quy trình giao nhận', 'thanh-cong');
      if (res.data) moChiTietGiaoNhan(res.data);
      taiDanhSachGiaoNhan();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    }
  }

  function moTaoGiaoNhan() {
    $('formTaoGiaoNhan').reset();
    gnTaoDinhKemDataUrl = '';
    $('gnTaoFileTen').textContent = '';
    $('gnTaoNgayGui').value = ngayHomNayIso();
    if (trangThai.nguoiDung?.employee?.name) {
      $('gnTaoNvThucHien').value = trangThai.nguoiDung.employee.name;
    }
    moSheet('sheetTaoGiaoNhan');
  }

  async function traCuuMstGiaoNhan() {
    const mst = $('gnTaoMst').value.trim().replace(/\s+/g, '');
    if (!mst || mst.replace(/\D/g, '').length < 5) return hienThongBao('Vui lòng nhập MST hợp lệ', 'loi');
    try {
      const response = await fetch(`https://api.vietqr.io/v2/business/${encodeURIComponent(mst)}`);
      const result = await response.json().catch(() => ({}));
      if (result.code === '00' && result.data) {
        $('gnTaoMst').value = result.data.id || mst;
        $('gnTaoCongTy').value = result.data.name || '';
        $('gnTaoDiaChi').value = result.data.address || result.data.diaChi || result.data.addresses || '';
        hienThongBao('Đã điền tên công ty & địa chỉ từ MST', 'thanh-cong');
      } else {
        hienThongBao('Không tìm thấy MST trên API', 'loi');
      }
    } catch (_) {
      hienThongBao('Lỗi kết nối API tra cứu MST', 'loi');
    }
  }

  async function luuTaoGiaoNhan() {
    const ngayGui = $('gnTaoNgayGui').value;
    const congTy = $('gnTaoCongTy').value.trim();
    const khach = $('gnTaoKhachHang').value.trim();
    const diaChi = $('gnTaoDiaChi').value.trim();
    if (!ngayGui) return hienThongBao('Vui lòng chọn ngày gửi', 'loi');
    if (!congTy && !khach) return hienThongBao('Vui lòng nhập tên công ty hoặc khách hàng', 'loi');
    if (!diaChi) return hienThongBao('Vui lòng nhập địa chỉ người nhận', 'loi');

    const btn = $('btnLuuTaoGiaoNhan');
    btn.disabled = true;
    btn.textContent = 'Đang tạo...';
    try {
      const body = {
        'NGÀY GỬI': ngayGui,
        MST: $('gnTaoMst').value.trim(),
        'TÊN CÔNG TY': congTy,
        'TÊN KHÁCH HÀNG': khach,
        'SỐ ĐIỆN THOẠI': $('gnTaoSdt').value.trim(),
        'ĐỊA CHỈ NGƯỜI NHẬN': diaChi,
        'LOẠI CÔNG VIỆC': $('gnTaoLoaiCv').value.trim(),
        'MỤC ĐÍCH CPN': $('gnTaoMucDich').value.trim(),
        'ĐƠN VỊ CPN': $('gnTaoDonViCpn').value.trim(),
        'SỐ  BILL': $('gnTaoSoBill').value.trim(),
        'Nhân Viên Thực Hiện': $('gnTaoNvThucHien').value.trim(),
        'CHI PHÍ': $('gnTaoChiPhi').value.trim(),
        'GHI CHÚ NHU CẦU KHÁCH HÀNG': $('gnTaoGhiChu').value.trim(),
        ...(gnTaoDinhKemDataUrl ? { 'ĐÍNH KÈM': gnTaoDinhKemDataUrl } : {})
      };
      const res = await goiApi('/api/giao-nhan', { method: 'POST', body });
      dongSheet('sheetTaoGiaoNhan');
      hienThongBao(`Đã tạo phiếu ${res.data?.ID || ''}`, 'thanh-cong');
      trangThai.giaoNhan.trang = 1;
      taiDanhSachGiaoNhan();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Tạo phiếu';
    }
  }

  let hsDinhKemTam = null;

  function chuyenNgayVnSangIso(giaTri) {
    const chuoi = String(giaTri || '').trim();
    const khopVn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(chuoi);
    if (khopVn) {
      return `${khopVn[3]}-${khopVn[2].padStart(2, '0')}-${khopVn[1].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(chuoi)) return chuoi.slice(0, 10);
    return '';
  }

  function chuyenNgayIsoSangVn(giaTri) {
    const chuoi = String(giaTri || '').trim();
    const khopIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chuoi);
    if (khopIso) return `${khopIso[3]}/${khopIso[2]}/${khopIso[1]}`;
    return chuoi;
  }

  function moTaoGiaoNhanTuDon(don) {
    if (!duocTaoGiaoNhan()) return hienThongBao('Bạn không có quyền tạo giao nhận', 'loi');
    moTaoGiaoNhan();
    $('gnTaoMst').value = don?.MST || '';
    $('gnTaoCongTy').value = don?.['Tên Công Ty '] || don?.['Tên Công Ty'] || '';
    $('gnTaoKhachHang').value = don?.['Tên Khách Hàng'] || '';
    $('gnTaoSdt').value = don?.['SĐT'] || '';
    $('gnTaoDiaChi').value = don?.['Địa Chỉ Giao Nhận'] || don?.['Địa Chỉ'] || don?.['Địa Chỉ Công Ty'] || '';
    $('gnTaoLoaiCv').value = [don?.['Loại Sản Phẩm'], don?.NCC].filter(Boolean).join(' - ');
    $('gnTaoGhiChu').value = don?.['Mã Đơn Hàng'] ? `Mã đơn: ${don['Mã Đơn Hàng']}` : '';
  }

  function moNopHoSoTuDon(don) {
    if (!duocNopHoSo()) return hienThongBao('Chỉ Admin mới được tạo hồ sơ', 'loi');
    $('formNopHoSo').reset();
    hsDinhKemTam = null;
    $('hsFileTen').textContent = '';

    const congTy = don?.['Tên Công Ty '] || don?.['Tên Công Ty'] || '';
    const mst = String(don?.MST || '').trim();
    const nvNhan = don?.['Nhân Viên Đăng Ký'] || don?.['Nhân Viên Nhập Liệu'] || trangThai.nguoiDung?.employee?.name || trangThai.nguoiDung?.username || '';

    $('hsBannerTuDong').innerHTML = `<strong>${thoatHtml(congTy || 'Chưa có tên công ty')}</strong><div class="phu-de">MST: ${thoatHtml(mst || 'Chưa có')}${don?.['Mã Đơn Hàng'] ? ` • Đơn: ${thoatHtml(don['Mã Đơn Hàng'])}` : ''}</div>`;
    $('hsNgayNhan').value = chuyenNgayVnSangIso(don?.['Ngày Đăng Ký']) || ngayHomNayIso();
    $('hsNgayNop').value = ngayHomNayIso();
    $('hsNvNhan').value = nvNhan;
    $('hsMst').value = mst;
    $('hsTenCongTy').value = congTy;
    $('hsLoai').value = don?.['Loại Sản Phẩm'] || don?.['Hình Thức'] || '';
    $('hsNcc').value = don?.NCC || '';

    const coHd = Boolean(String(don?.['HĐ/ Phiếu ĐK'] || '').trim());
    const coXn = Boolean(String(don?.['Giấy XN/ BBBG'] || '').trim());
    const coDkkd = Boolean(String(don?.['ĐKKD'] || '').trim());
    const coCmnd = Boolean(String(don?.['CMND'] || '').trim());
    $('hsGiayHd').checked = coHd;
    $('hsGiayXn').checked = coXn;
    $('hsGiayDkkd').checked = coDkkd;
    $('hsGiayCmnd').checked = coCmnd;
    const soGiayTo = [coHd, coXn, coDkkd, coCmnd].filter(Boolean).length;
    $('hsTinhTrang').value = soGiayTo === 4 ? 'Đủ hồ sơ' : (soGiayTo > 0 ? 'Chờ bổ sung' : '');

    $('hsNguoiGui').value = don?.['Tên Khách Hàng'] || '';
    $('hsSdtNguoiGui').value = String(don?.['SĐT'] || '').trim();
    $('hsDiaChi').value = don?.['Địa Chỉ Công Ty'] || don?.['Địa Chỉ'] || don?.['Địa Chỉ Giao Nhận'] || '';
    $('hsGhiChu').value = don?.['Ghi Chú'] || (don?.['Mã Đơn Hàng'] ? `Mã đơn: ${don['Mã Đơn Hàng']}` : '');

    const tenCuoi = String(nvNhan).trim().toLowerCase().split(/\s+/).pop();
    const goiY = ['Hi', 'Thắng', 'Nguyên'].find(t => t.toLowerCase() === tenCuoi) || 'Hi';
    $('hsNguoiNhanDau').value = goiY;
    $('hsNguoiNhanChips').querySelectorAll('[data-hs-receiver]').forEach(btn => {
      btn.classList.toggle('dang-chon', btn.dataset.hsReceiver === goiY);
    });

    moSheet('sheetNopHoSo');
  }

  async function luuNopHoSo() {
    const tenCongTy = $('hsTenCongTy').value.trim();
    const ngayNhan = chuyenNgayIsoSangVn($('hsNgayNhan').value);
    const ngayNop = chuyenNgayIsoSangVn($('hsNgayNop').value);
    if (!ngayNhan) return hienThongBao('Vui lòng chọn ngày nhận', 'loi');
    if (!tenCongTy) return hienThongBao('Vui lòng nhập tên công ty', 'loi');

    const btn = $('btnLuuNopHoSo');
    btn.disabled = true;
    btn.textContent = 'Đang nộp...';
    try {
      const body = {
        data: {
          'NGÀY NHẬN': ngayNhan,
          'TÊN NHÂN VIÊN NHẬN': $('hsNvNhan').value.trim(),
          MST: $('hsMst').value.trim(),
          'TÊN CÔNG TY': tenCongTy,
          'LOẠI': $('hsLoai').value.trim(),
          NCC: $('hsNcc').value.trim(),
          'TÌNH TRẠNG HỒ SƠ': $('hsTinhTrang').value,
          'HĐ/ Phiếu ĐK': $('hsGiayHd').checked ? 'Có' : '',
          'Giấy XN/ BBBG': $('hsGiayXn').checked ? 'Có' : '',
          'ĐKKD': $('hsGiayDkkd').checked ? 'Có' : '',
          'CMND': $('hsGiayCmnd').checked ? 'Có' : '',
          'NGƯỜI GỬI': $('hsNguoiGui').value.trim(),
          'SDT NGƯỜI GỪI': $('hsSdtNguoiGui').value.trim(),
          'ĐỊA CHỈ': $('hsDiaChi').value.trim(),
          'Nơi Nộp': $('hsNoiNop').value.trim(),
          'Ngày Nộp': ngayNop,
          'GHI CHÚ': $('hsGhiChu').value.trim()
        },
        nguoiNhanDauTien: $('hsNguoiNhanDau').value || 'Hi',
        ...(hsDinhKemTam ? { dinhKem: hsDinhKemTam } : {})
      };
      const res = await goiApi('/api/hoso', { method: 'POST', body });
      dongSheet('sheetNopHoSo');
      hienThongBao(`Đã tạo hồ sơ ${res.data?.ID || ''}`, 'thanh-cong');
      window.MobileHoSo?.lamMoiNeuDangMo();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Nộp hồ sơ';
    }
  }

  function lamMoiSauHanhDongGoku(loaiHanhDong) {
    if (loaiHanhDong === 'create_order' || loaiHanhDong === 'update_order') {
      if (trangThai.tabHienTai === 'don-hang') taiDanhSachDon();
      if (trangThai.tabHienTai === 'tong-quan') taiBangDieuKhien();
    } else if (loaiHanhDong === 'upload_unc') {
      if (duocXemUnc()) capNhatBadgeUnc();
      if (trangThai.tabHienTai === 'unc') taiDanhSachUnc();
    } else if (loaiHanhDong === 'create_giao_nhan' || loaiHanhDong === 'advance_giao_nhan') {
      const sheetGn = $('sheetGiaoNhan');
      if (sheetGn && !sheetGn.hidden) taiDanhSachGiaoNhan();
    } else if (loaiHanhDong === 'create_hoso' || loaiHanhDong === 'advance_hoso') {
      window.MobileHoSo?.lamMoiNeuDangMo();
    }
  }

  window.MobileAppBridge = {
    goiApi,
    layNguoiDung: () => trangThai.nguoiDung,
    moSheet,
    dongSheet,
    hienThongBao,
    moLightbox,
    moNopHoSoTuDon,
    lamMoiSauHanhDongGoku
  };

  ganSuKien();
  khoiTaoUngDung();
})();
