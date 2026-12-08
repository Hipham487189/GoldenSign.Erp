(function () {
  const KHOA_TOKEN = 'datags_auth_token';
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

  function coQuyen(maQuyen) {
    if (laAdmin()) return true;
    const ds = trangThai.nguoiDung?.role?.permissions || [];
    return Array.isArray(ds) && ds.includes(maQuyen);
  }

  function phamViDon() {
    return trangThai.nguoiDung?.role?.dataScopes?.orders || 'all';
  }

  function duocXemUnc() {
    if (laAdmin() || coQuyen('view_debts')) return true;
    return phamViDon() === 'own' && coQuyen('view_orders');
  }

  function duocGuiUnc() {
    if (laAdmin()) return true;
    return phamViDon() === 'own' && coQuyen('manage_orders');
  }

  function duocXemCongNoNv() {
    if (laAdmin() || coQuyen('view_debts')) return true;
    const roleName = trangThai.nguoiDung?.role?.name || '';
    const ownScope = phamViDon() === 'own' || ['Nhân Viên', 'Chỉ Xem'].includes(roleName);
    return ownScope && Boolean(String(trangThai.nguoiDung?.employee?.name || '').trim());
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
    $('navTaoDon').hidden = !taoDon;
    $('navCongNo').hidden = !xemCongNo;
    $('navUnc').hidden = !xemUnc;
    $('btnMoGuiUncNhanh').hidden = !duocGuiUnc();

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
      'don-hang': { man: 'manDonHang', tieuDe: 'Đơn hàng', phuDe: 'Tra cứu & cập nhật nhanh' },
      'tao-don': { man: 'manTaoDon', tieuDe: 'Tạo đơn mới', phuDe: 'Nhập đơn hàng 3 bước' },
      'cong-no': { man: 'manCongNo', tieuDe: 'Công nợ NV', phuDe: 'Kiểm tra công nợ & đối soát' },
      'unc': { man: 'manUnc', tieuDe: 'Uỷ nhiệm chi', phuDe: 'Theo dõi & duyệt UNC' },
      'tai-khoan': { man: 'manTaiKhoan', tieuDe: 'Tài khoản', phuDe: 'Thông tin & cài đặt' }
    };
    Object.values(banDo).forEach(item => { $(item.man).hidden = true; });
    const hienTai = banDo[tab] || banDo['don-hang'];
    $(hienTai.man).hidden = false;
    $('tieuDeTrang').textContent = hienTai.tieuDe;
    $('phuDeTrang').textContent = hienTai.phuDe;

    document.querySelectorAll('.tab-day').forEach(btn => {
      btn.classList.toggle('dang-chon', btn.dataset.tab === tab);
    });

    if (tab === 'don-hang') taiDanhSachDon();
    if (tab === 'cong-no') khoiTaoVaTaiCongNoNv();
    if (tab === 'unc') taiDanhSachUnc();
    if (tab === 'tao-don') khoiTaoTabTaoDon();
  }

  // ==================== ĐĂNG NHẬP & KHỞI TẠO ====================
  async function khoiTaoUngDung() {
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
      hienKhungApp();
      chuyenTab('don-hang');
      if (duocXemUnc()) capNhatBadgeUnc();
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

      container.innerHTML = items.map(don => {
        const maDon = thoatHtml(don['Mã Đơn Hàng'] || '---');
        const tenKhach = thoatHtml(layTenKhach(don));
        const mst = thoatHtml(don.MST || '---');
        const goi = thoatHtml(don['Gói '] || (Array.isArray(don.chiTietSanPham) ? `${don.chiTietSanPham.length} sản phẩm` : '---'));
        const nv = thoatHtml(don['Nhân Viên Đăng Ký'] || '---');
        const tt = thoatHtml(don['TÌNH TRẠNG'] || 'MỚI');
        const ngay = thoatHtml(don['Ngày Đăng Ký'] || '');
        const thanhTien = don['Thành Tiền'] !== undefined ? dinhDangTien(don['Thành Tiền']) : '';
        return `
          <article class="the-don" data-order-id="${thoatHtml(don._id)}">
            <div class="the-dau">
              <span class="ma-don">${maDon}</span>
              <span class="nhan-tt ${layNhanTrangThaiClass(tt)}">${tt}</span>
            </div>
            <div class="ten-khach">${tenKhach}</div>
            ${taoDongTenKhachHang(don)}
            <div class="phu-de">MST: ${mst} • ${goi}</div>
            <div class="phu-de">NV: ${nv}${ngay ? ` • ${ngay}` : ''}</div>
            <div class="the-chan">
              <span>${thoatHtml(don['Hình Thức Thanh Toán'] || 'Chưa Thanh Toán')}</span>
              <span class="so-tien">${thanhTien}</span>
            </div>
          </article>
        `;
      }).join('');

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
      if (duocGuiUnc()) {
        nutHanhDong.push('<button type="button" class="nut nut-vang" id="btnCtGuiUnc">Gửi UNC</button>');
      }
      nutHanhDong.push('<button type="button" class="nut nut-phu" id="btnCtLichSu">Lịch sử</button>');
      nutHanhDong.push('<button type="button" class="nut nut-phu" id="btnCtGhiChu">Ghi chú KT</button>');

      $('ctChan').innerHTML = `<div class="luoi-hanh-dong">${nutHanhDong.join('')}</div>`;
      $('btnCtSuaDon')?.addEventListener('click', () => moSuaDon(don));
      $('btnCtGuiUnc')?.addEventListener('click', () => moGuiUnc(don));
      $('btnCtLichSu')?.addEventListener('click', () => moLichSuDon(don._id));
      $('btnCtGhiChu')?.addEventListener('click', () => moGhiChuKiemTra());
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
    const nhieuSp = Boolean(trangThai.cauHinhMobile.taoDonNhieuSanPham);
    $('khuVucMotSanPham').hidden = nhieuSp;
    $('khuVucNhieuSanPham').hidden = !nhieuSp;

    if (phamViDon() === 'own' && trangThai.nguoiDung?.employee?.name) {
      $('tdNhanVien').value = trangThai.nguoiDung.employee.name;
      $('tdNhanVien').readOnly = true;
    } else {
      $('tdNhanVien').readOnly = false;
    }

    if (!daKhoiTaoTaoDon) {
      daKhoiTaoTaoDon = true;
      taiTuyChonSanPham({ loaiSP: '', ncc: '', hinhThuc: '' });
    }
  }

  function chuyenBuocTaoDon(buoc) {
    trangThai.taoDon.buoc = buoc;
    [1, 2, 3].forEach(b => { $(`buocTaoDon${b}`).hidden = b !== buoc; });
    document.querySelectorAll('.buoc-tab').forEach(btn => {
      btn.classList.toggle('dang-chon', Number(btn.dataset.step) === buoc);
    });
  }

  async function traCuuMstTaoDon() {
    const mst = $('tdMst').value.trim();
    const kq = $('ketQuaTraCuuMst');
    if (!mst) return hienThongBao('Vui lòng nhập MST cần tra cứu', 'loi');
    kq.textContent = 'Đang tra cứu khách hàng...';
    try {
      const res = await goiApi(`/api/customers/search-by-mst?mst=${encodeURIComponent(mst)}`);
      const kh = res.data || {};
      $('tdTenKh').value = kh.tenKH || '';
      $('tdTenCongTy').value = kh.congTy || '';
      $('tdSdt').value = kh.sdt || '';
      $('tdEmail').value = kh.email || '';
      $('tdDiaChi').value = kh.diaChiGiaoNhan || kh.diaChiCongTy || '';
      kq.textContent = `Đã điền thông tin khách hàng: ${kh.congTy || kh.tenKH || mst}`;
    } catch (loi) {
      kq.textContent = loi.message || 'Không tìm thấy khách hàng theo MST này.';
    }
  }

  async function timNhanVienDangKy(tuKhoa) {
    if ($('tdNhanVien').readOnly) return;
    if (trangThai.taoDon.boDieuKhienNv) trangThai.taoDon.boDieuKhienNv.abort();
    const controller = new AbortController();
    trangThai.taoDon.boDieuKhienNv = controller;
    const hop = $('goiYNhanVien');
    try {
      const res = await goiApi(`/api/orders/nhan-vien-dang-ky?q=${encodeURIComponent(tuKhoa)}`, { signal: controller.signal });
      const items = res.data?.items || [];
      if (!items.length) {
        hop.hidden = true;
        return;
      }
      hop.innerHTML = items.map(nv => `<div class="muc-goi-y" data-nv="${thoatHtml(nv.name)}">${thoatHtml(nv.name)}</div>`).join('');
      hop.hidden = false;
    } catch (loi) {
      if (loi.name !== 'AbortError') hop.hidden = true;
    }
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
    if (!tenKh) { chuyenBuocTaoDon(1); return hienThongBao('Vui lòng nhập tên khách hàng', 'loi'); }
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
      const payload = {
        MST: $('tdMst').value.trim(),
        'Tên Khách Hàng': tenKh,
        'Tên Công Ty ': $('tdTenCongTy').value.trim(),
        SĐT: $('tdSdt').value.trim(),
        Email: $('tdEmail').value.trim(),
        'Địa Chỉ': $('tdDiaChi').value.trim(),
        'Nhân Viên Đăng Ký': nv,
        'Hình Thức Thanh Toán': $('tdHinhThucThanhToan').value,
        'TÌNH TRẠNG': $('tdTinhTrang').value,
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
      trangThai.taoDon.sanPhamChon = null;
      trangThai.taoDon.danhSachSp = [];
      trangThai.taoDon.tepDinhKem = {};
      $('ketQuaTraCuuMst').textContent = '';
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
      const dataUrl = res.data?.duLieu || res.data?.dataUrl;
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
      kiemTraTrungUnc();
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
      if (d.ngay) {
        $('uncNgay').value = d.ngay;
        $('uncKy').value = d.ngay.slice(0, 7);
      }
      if (d.tenNganHang) $('uncNganHang').value = d.tenNganHang;
      if (d.maGiaoDich) $('uncMaGiaoDich').value = d.maGiaoDich;
      if (d.ghiChu) $('uncNoiDung').value = d.ghiChu;
      if (d.maBamTep) trangThai.guiUnc.maBamTep = d.maBamTep;
      if (trangThai.cauHinhMobile.uncNhieuSanPham) tuPhanBoUnc();
      hienThongBao('Đã điền thông tin từ AI', 'thanh-cong');
      kiemTraTrungUnc();
    } catch (loi) {
      hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Đọc thông tin UNC bằng AI';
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
    $('btnDangXuat').addEventListener('click', () => dangXuat(true));
    $('btnLamMoi').addEventListener('click', () => chuyenTab(trangThai.tabHienTai));

    document.querySelectorAll('.tab-day').forEach(btn => {
      btn.addEventListener('click', () => chuyenTab(btn.dataset.tab));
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

    let henNv = null;
    $('tdNhanVien').addEventListener('input', e => {
      clearTimeout(henNv);
      henNv = setTimeout(() => timNhanVienDangKy(e.target.value), 300);
    });
    $('tdNhanVien').addEventListener('focus', () => timNhanVienDangKy($('tdNhanVien').value));
    $('goiYNhanVien').addEventListener('click', e => {
      const muc = e.target.closest('[data-nv]');
      if (!muc) return;
      $('tdNhanVien').value = muc.dataset.nv;
      $('goiYNhanVien').hidden = true;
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

  ganSuKien();
  khoiTaoUngDung();
})();
