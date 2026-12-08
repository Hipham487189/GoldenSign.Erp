(function () {
  const CAU_HINH_NEN_UNC = { maxDimension: 1280, quality: 0.72, minCompressBytes: 40 * 1024, preferWebp: true };

  const NHAN_HANH_DONG = {
    create_order: 'Nhập đơn hàng mới',
    update_order: 'Chỉnh sửa đơn hàng',
    upload_unc: 'Cập nhật phiếu UNC',
    create_hoso: 'Tạo hồ sơ nộp',
    advance_hoso: 'Chuyển bước hồ sơ',
    create_giao_nhan: 'Tạo phiếu giao nhận',
    advance_giao_nhan: 'Cập nhật giao nhận',
    create_invoice: 'Xuất hóa đơn',
    create_lich_admin: 'Thêm Lịch Admin'
  };

  const MAU_LENH = {
    create_order: 'Nhập đơn mới: Khách hàng [Tên KH], SĐT [SĐT], Công ty [Tên công ty], MST [MST], NCC [VIETTEL/VINA/BKAV...], Gói [Tên gói], Thành tiền [Số tiền].',
    update_order: 'Sửa đơn [Mã đơn DH...]: đổi [trường cần sửa] thành [giá trị mới].',
    upload_unc: 'Up UNC cho đơn [Mã đơn DH...] (hãy bấm nút kẹp ghim để đính kèm ảnh/PDF UNC).',
    create_hoso: 'Nộp hồ sơ cho MST [MST], Công ty [Tên công ty], loại [Chữ ký số/Hóa đơn...], NCC [NCC].',
    create_giao_nhan: 'Tạo giao nhận cho khách [Tên KH], SĐT [SĐT], địa chỉ nhận [Địa chỉ], nội dung [Bàn giao token/hồ sơ...].',
    create_invoice: 'Xuất hóa đơn cho đơn [Mã đơn DH... hoặc MST].',
    create_lich_admin: 'Thêm lịch ngày [DD/MM/YYYY hoặc ngày mai] lúc [HH:mm]: [Tiêu đề lịch], địa điểm [Phòng họp/Meet], nhắc trước [15 phút/1 giờ].'
  };

  const NHAN_TRUONG = {
    ngayDangKy: 'Ngày đăng ký',
    nhanVienDangKy: 'Người đăng ký',
    nhanVienNhapLieu: 'Nhân viên nhập',
    ngayGui: 'Ngày gửi',
    ngayThanhToan: 'Ngày thanh toán',
    tenKhachHang: 'Tên khách hàng',
    sdt: 'SĐT',
    tenCongTy: 'Tên công ty',
    mst: 'MST',
    diaChiCongTy: 'Địa chỉ công ty',
    diaChiGiaoNhan: 'Địa chỉ giao nhận',
    diaChiNguoiNhan: 'Địa chỉ người nhận',
    email: 'Email',
    maSanPham: 'Mã sản phẩm',
    loaiSanPham: 'Loại sản phẩm',
    ncc: 'NCC',
    hinhThuc: 'Hình thức',
    goi: 'Gói sản phẩm',
    thanhTien: 'Thành tiền',
    thucDongCongTy: 'Thực đóng Cty',
    thucCongNoCty: 'Thực công nợ Cty',
    tinhTrang: 'Tình trạng',
    hinhThucThanhToan: 'Hình thức thanh toán',
    ghiChu: 'Ghi chú',
    orderCode: 'Mã đơn hàng',
    hoSoId: 'Mã hồ sơ',
    maPhieu: 'Mã phiếu',
    soTien: 'Số tiền',
    tieuDe: 'Tiêu đề lịch',
    ngayBatDau: 'Bắt đầu',
    ngayKetThuc: 'Kết thúc',
    caNgay: 'Cả ngày',
    danhMuc: 'Danh mục',
    mucDo: 'Mức độ',
    nhacTruocPhut: 'Thông báo trước',
    diaDiem: 'Địa điểm',
    moTa: 'Ghi chú chi tiết'
  };

  const TRUONG_AN = new Set(['sanPhamId', 'customerId', 'orderId', 'giaoNhanId']);

  const trangThaiGoku = {
    nguoiDung: null,
    lichSuChat: [],
    tepChoGui: null,
    thuTuHanhDong: 0,
    hanhDongChoDuyet: new Map(),
    trangThaiNhanVien: new Map(),
    dangGui: false,
    daKhoiTaoGiaoDien: false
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

  function layCauNoi() {
    return window.MobileAppBridge || null;
  }

  function layNguoiDungHienTai() {
    return layCauNoi()?.layNguoiDung?.() || trangThaiGoku.nguoiDung || null;
  }

  function laAdmin() {
    const u = layNguoiDungHienTai();
    return Boolean(u && (u.role?.name === 'Admin' || u.isSuperAdmin));
  }

  function layTenNguoiDangKyMacDinh() {
    const u = layNguoiDungHienTai();
    return String(u?.employee?.name || u?.employeeId?.name || u?.name || u?.username || '').trim();
  }

  function ngayHomNayVn() {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  }

  function ngayHomNayIso() {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }

  function docTepThanhDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Không đọc được tệp đã chọn.'));
      reader.readAsDataURL(file);
    });
  }

  async function goiApiAnToan(url) {
    try {
      const bridge = layCauNoi();
      if (bridge?.goiApi) {
        return await bridge.goiApi(url);
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function trichXuatTuKhoaTraCuu(tinNhan) {
    const text = String(tinNhan || '');
    const maDon = text.match(/DH-?\d{4}-\d{4,6}/i)?.[0];
    if (maDon) return maDon;
    const maHs = text.match(/HS-[A-Za-z0-9-]+/i)?.[0];
    if (maHs) return maHs;
    const mst = text.match(/\b\d{10}(?:-\d{3})?\b/)?.[0];
    if (mst) return mst;
    return '';
  }

  async function thuThapNguCanhGoku(tinNhan, uncExtracted) {
    const tuKhoa = trichXuatTuKhoaTraCuu(tinNhan) || trichXuatTuKhoaTraCuu(uncExtracted?.noiDungChuyenKhoan || '');
    const tacVu = [];

    if (tuKhoa) {
      tacVu.push(goiApiAnToan(`/api/orders?${new URLSearchParams({ q: tuKhoa, page: '1', limit: '15' })}`));
    } else {
      tacVu.push(Promise.resolve(null));
    }

    if (/hồ sơ|ho so|nộp|nop|HS-/i.test(tinNhan)) {
      tacVu.push(goiApiAnToan(`/api/hoso?${new URLSearchParams({ q: tuKhoa || '', page: '1', limit: '10' })}`));
    } else {
      tacVu.push(Promise.resolve(null));
    }

    if (/giao nhận|giao nhan|cpn|ship|bill|GN/i.test(tinNhan)) {
      tacVu.push(goiApiAnToan(`/api/giao-nhan?${new URLSearchParams({ q: tuKhoa || '', page: '1', limit: '10' })}`));
    } else {
      tacVu.push(Promise.resolve(null));
    }

    const [ordersRes, hosoRes, giaoNhanRes] = await Promise.all(tacVu);

    const orders = (ordersRes?.data?.items || []).slice(0, 20).map(o => ({
      id: o._id,
      ma: o['Mã Đơn Hàng'],
      ngay: o['Ngày Đăng Ký'],
      khachHang: o['Tên Khách Hàng'],
      congTy: o['Tên Công Ty '],
      mst: o['MST'],
      sdt: o['SĐT'],
      ncc: o['NCC'],
      goi: o['Gói '],
      thanhTien: o['Thành Tiền'],
      tinhTrang: o['TÌNH TRẠNG'],
      trangThaiUnc: o['Trạng Thái UNC']
    }));

    const hoSoList = (hosoRes?.data?.items || []).slice(0, 10).map(h => ({
      ID: h.ID,
      MST: h.MST,
      tenCongTy: h['TÊN CÔNG TY'],
      loai: h['LOẠI'],
      ncc: h.NCC,
      buoc: h.quyTrinhHoSo?.buocHienTai || '',
      nguoiGiu: h.quyTrinhHoSo?.nguoiGiu || ''
    }));

    const giaoNhanList = (giaoNhanRes?.data?.items || []).slice(0, 10).map(g => ({
      id: g._id,
      ma: g.ID,
      khachHang: g['TÊN KHÁCH HÀNG'],
      congTy: g['TÊN CÔNG TY'],
      mst: g.MST,
      tinhTrang: g['TÌNH TRẠNG'],
      nguoiGiao: g['Nhân Viên Thực Hiện']
    }));

    return JSON.stringify({
      orders,
      hoSoList,
      giaoNhanList,
      employees: [],
      uncExtracted: uncExtracted || null
    });
  }

  function lamPhangTruong(obj, tienTo = '') {
    const kq = [];
    Object.entries(obj || {}).forEach(([k, v]) => {
      if (TRUONG_AN.has(k)) return;
      if (v === undefined || v === null || v === '') return;
      if (typeof v === 'object' && !Array.isArray(v)) {
        kq.push(...lamPhangTruong(v, tienTo ? `${tienTo}.${k}` : k));
      } else {
        const khoaTho = tienTo ? `${tienTo}.${k}` : k;
        const nhan = NHAN_TRUONG[k] || khoaTho;
        kq.push([nhan, Array.isArray(v) ? v.join(', ') : String(v)]);
      }
    });
    return kq.slice(0, 20);
  }

  function taoHtmlTheHanhDong(action, tepSnapshot) {
    const id = `goku-act-${++trangThaiGoku.thuTuHanhDong}`;
    trangThaiGoku.hanhDongChoDuyet.set(id, { action, tepSnapshot });
    const nhan = NHAN_HANH_DONG[action.type] || 'Thực hiện tác vụ';
    const laTaoDon = action.type === 'create_order';
    const admin = laAdmin();
    const duLieuXemTruoc = { ...(action.data || {}) };

    if (laTaoDon) {
      duLieuXemTruoc.nhanVienNhapLieu = 'Ai Goku';
      if (admin) {
        delete duLieuXemTruoc.nhanVienDangKy;
      } else {
        duLieuXemTruoc.nhanVienDangKy = layTenNguoiDangKyMacDinh();
      }
    }

    if (action.type === 'create_lich_admin') {
      const dmMap = { hop: 'Họp / Trao đổi', cong_viec: 'Công việc', khach_hang: 'Khách hàng', tai_chinh: 'Tài chính / Thu chi', ca_nhan: 'Cá nhân', khac: 'Khác' };
      const mdMap = { binh_thuong: 'Bình thường', quan_trong: 'Quan trọng', khan_cap: 'Khẩn cấp' };
      const fmtDt = val => {
        if (!val) return '';
        const dt = new Date(val);
        return Number.isNaN(dt.getTime()) ? String(val) : dt.toLocaleString('vi-VN', { hour12: false });
      };
      if (duLieuXemTruoc.ngayBatDau) duLieuXemTruoc.ngayBatDau = fmtDt(duLieuXemTruoc.ngayBatDau);
      if (duLieuXemTruoc.ngayKetThuc) duLieuXemTruoc.ngayKetThuc = fmtDt(duLieuXemTruoc.ngayKetThuc);
      duLieuXemTruoc.caNgay = duLieuXemTruoc.caNgay ? 'Có' : 'Không';
      if (duLieuXemTruoc.danhMuc) duLieuXemTruoc.danhMuc = dmMap[duLieuXemTruoc.danhMuc] || duLieuXemTruoc.danhMuc;
      if (duLieuXemTruoc.mucDo) duLieuXemTruoc.mucDo = mdMap[duLieuXemTruoc.mucDo] || duLieuXemTruoc.mucDo;
      if (duLieuXemTruoc.nhacTruocPhut !== undefined && duLieuXemTruoc.nhacTruocPhut !== null) {
        const p = Number(duLieuXemTruoc.nhacTruocPhut);
        duLieuXemTruoc.nhacTruocPhut = p === -1 ? 'Không nhắc' : p === 0 ? 'Đúng giờ' : p >= 1440 ? `Trước ${p / 1440} ngày` : p >= 60 && p % 60 === 0 ? `Trước ${p / 60} giờ` : `Trước ${p} phút`;
      }
    }

    const danhSachTruong = lamPhangTruong(duLieuXemTruoc);
    const htmlTruong = danhSachTruong.length
      ? `<dl class="goku-action-fields">${danhSachTruong.map(([k, v]) => `<dt>${thoatHtml(k)}</dt><dd>${thoatHtml(v)}</dd>`).join('')}</dl>`
      : '';

    const nguoiDangKySan = String(action.data?.nhanVienDangKy || '').trim();
    const htmlNguoiDangKy = laTaoDon && admin
      ? `<div class="goku-action-registrar">
          <label for="${id}-registrar">Người đăng ký</label>
          <input type="search" id="${id}-registrar-search" class="goku-registrar-search" data-goku-reg-search="${id}" placeholder="Tìm nhân viên...">
          <select id="${id}-registrar" class="goku-registrar-select" data-goku-reg-select="${id}">
            <option value="">-- Chọn Người Đăng Ký --</option>
            ${nguoiDangKySan ? `<option value="${thoatHtml(nguoiDangKySan)}" selected>${thoatHtml(nguoiDangKySan)}</option>` : ''}
          </select>
          <div id="${id}-registrar-status" class="goku-registrar-status" aria-live="polite"></div>
        </div>`
      : '';

    return `
      <div class="goku-action-card" id="${id}">
        <div class="goku-action-title">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>
          </svg>
          <span>${thoatHtml(nhan)}</span>
        </div>
        ${action.summary ? `<div class="goku-action-summary">${thoatHtml(action.summary)}</div>` : ''}
        ${htmlTruong}
        ${htmlNguoiDangKy}
        <div class="goku-action-buttons">
          <button type="button" class="nut nut-chinh nut-nho" data-goku-confirm="${id}">Xác nhận thực hiện</button>
          <button type="button" class="nut nut-phu nut-nho" data-goku-cancel="${id}">Hủy</button>
        </div>
        <div class="goku-action-result" id="${id}-result"></div>
      </div>
    `;
  }

  async function taiDanhSachNguoiDangKy(cardId, q = '', batBuoc = false) {
    const select = $(`${cardId}-registrar`);
    const statusEl = $(`${cardId}-registrar-status`);
    if (!select) return;

    const state = trangThaiGoku.trangThaiNhanVien.get(cardId) || { daTai: false, seq: 0, timer: null };
    if (state.daTai && !batBuoc) return;

    const seq = ++state.seq;
    trangThaiGoku.trangThaiNhanVien.set(cardId, state);
    if (statusEl) statusEl.textContent = 'Đang tải danh sách nhân viên...';

    try {
      const bridge = layCauNoi();
      const params = new URLSearchParams({ page: '1' });
      if (q) params.set('q', q);
      const res = await bridge.goiApi(`/api/orders/nhan-vien-dang-ky?${params.toString()}`);
      if (seq !== trangThaiGoku.trangThaiNhanVien.get(cardId)?.seq) return;

      const items = Array.isArray(res?.data?.items) ? res.data.items : [];
      const giaTriHienTai = select.value;
      const options = ['<option value="">-- Chọn Người Đăng Ký --</option>'];
      const daCo = new Set();

      items.forEach(item => {
        const name = String(item?.name || '').trim();
        if (!name || daCo.has(name)) return;
        daCo.add(name);
        options.push(`<option value="${thoatHtml(name)}"${name === giaTriHienTai ? ' selected' : ''}>${thoatHtml(name)}</option>`);
      });

      if (giaTriHienTai && !daCo.has(giaTriHienTai)) {
        options.splice(1, 0, `<option value="${thoatHtml(giaTriHienTai)}" selected>${thoatHtml(giaTriHienTai)}</option>`);
      }

      select.innerHTML = options.join('');
      state.daTai = true;
      trangThaiGoku.trangThaiNhanVien.set(cardId, state);
      if (statusEl) {
        statusEl.textContent = items.length ? '' : 'Không tìm thấy nhân viên phù hợp.';
      }
    } catch (loi) {
      if (seq !== trangThaiGoku.trangThaiNhanVien.get(cardId)?.seq) return;
      if (statusEl) statusEl.textContent = loi.message || 'Không thể tải danh sách nhân viên.';
    }
  }

  function timNguoiDangKy(cardId, giaTri) {
    const state = trangThaiGoku.trangThaiNhanVien.get(cardId) || { daTai: false, seq: 0, timer: null };
    if (state.timer) clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      taiDanhSachNguoiDangKy(cardId, String(giaTri || '').trim(), true);
    }, 350);
    trangThaiGoku.trangThaiNhanVien.set(cardId, state);
  }

  async function timIdDonHang(duLieu) {
    if (duLieu.orderId) return duLieu.orderId;
    if (!duLieu.orderCode) throw new Error('Thiếu mã đơn hàng để xác định đơn.');
    const res = await goiApiAnToan(`/api/orders?${new URLSearchParams({ q: duLieu.orderCode, page: '1', limit: '5' })}`);
    const match = (res?.data?.items || []).find(o => String(o['Mã Đơn Hàng'] || '').toUpperCase() === String(duLieu.orderCode).toUpperCase());
    if (!match?._id) throw new Error(`Không tìm thấy đơn hàng ${duLieu.orderCode}.`);
    return match._id;
  }

  async function thucThiHanhDong(action, tepSnapshot, cardId) {
    const bridge = layCauNoi();
    if (!bridge?.goiApi) throw new Error('Chưa sẵn sàng kết nối API.');
    const d = action.data || {};

    switch (action.type) {
      case 'create_order': {
        const registrarEl = cardId ? $(`${cardId}-registrar`) : null;
        const nguoiDangKy = laAdmin()
          ? String(registrarEl?.value || d.nhanVienDangKy || '').trim()
          : layTenNguoiDangKyMacDinh();
        const payload = {
          ...(d.customerId ? { customerId: d.customerId } : {}),
          ...(d.sanPhamId ? { sanPhamId: d.sanPhamId } : {}),
          nguonTaoDon: 'ai_goku',
          'Ngày Đăng Ký': d.ngayDangKy || ngayHomNayVn(),
          'Nhân Viên Đăng Ký': nguoiDangKy,
          'Nhân Viên Nhập Liệu': 'Ai Goku',
          'Tên Khách Hàng': d.tenKhachHang || d.tenCongTy || '',
          'SĐT': d.sdt || '',
          'Tên Công Ty ': d.tenCongTy || '',
          'MST': d.mst || '',
          'Địa Chỉ Công Ty': d.diaChiCongTy || '',
          'Địa Chỉ Giao Nhận': d.diaChiGiaoNhan || '',
          'Email': d.email || '',
          'Loại Sản Phẩm': d.loaiSanPham || 'Chữ Ký Số',
          'NCC': d.ncc || '',
          'Hình Thức': d.hinhThuc || 'Cấp mới',
          'Gói ': d.goi || '',
          'Thành Tiền': Number(d.thanhTien || 0),
          ...(d.khThanhToan !== undefined && Number(d.khThanhToan) > 0 ? { 'KH Thanh Toán': Number(d.khThanhToan) } : {}),
          ...(d.thucDongCongTy !== undefined && d.thucDongCongTy !== null ? {
            'Thực Đóng NCC': Number(d.thucDongCongTy),
            'Thực Đóng Công Ty': Number(d.thucDongCongTy)
          } : {}),
          ...(d.thucCongNoCty !== undefined && d.thucCongNoCty !== null ? {
            'THỰC CÔNG NỢ CTY': Number(d.thucCongNoCty)
          } : {}),
          'TÌNH TRẠNG': d.tinhTrang || 'Soạn Hồ Sơ',
          'Hình Thức Thanh Toán': d.hinhThucThanhToan || 'Chưa Thanh Toán',
          'Ghi Chú': d.ghiChu || ''
        };
        const res = await bridge.goiApi('/api/orders/create', { method: 'POST', body: payload });
        return `Đã tạo đơn hàng mới: ${res.data?.['Mã Đơn Hàng'] || 'Thành công'}.`;
      }

      case 'update_order': {
        const orderId = await timIdDonHang(d);
        if (!d.updates || !Object.keys(d.updates).length) {
          throw new Error('Không có trường thông tin nào cần cập nhật.');
        }
        await bridge.goiApi(`/api/orders/update/${encodeURIComponent(orderId)}`, { method: 'PUT', body: d.updates });
        return `Đã cập nhật đơn hàng ${d.orderCode || orderId}.`;
      }

      case 'upload_unc': {
        const orderId = await timIdDonHang(d);
        const payload = {
          'Số Tiền UNC': Number(d.soTien || 0),
          'Ngày Thanh Toán UNC': d.ngayThanhToan || ngayHomNayIso(),
          'Nội Dung UNC': d.noiDung || '',
          'Tên Ngân Hàng UNC': d.tenNganHang || '',
          'Mã Giao Dịch UNC': d.maGiaoDich || ''
        };
        if (tepSnapshot?.duLieu) {
          payload['Ảnh UNC'] = tepSnapshot.duLieu;
          payload['Tên File UNC'] = tepSnapshot.ten || 'unc.png';
        }
        await bridge.goiApi(`/api/orders/unc/${encodeURIComponent(orderId)}`, { method: 'PATCH', body: payload });
        return `Đã cập nhật phiếu UNC (Chờ Duyệt) cho đơn ${d.orderCode || orderId}.`;
      }

      case 'create_hoso': {
        const res = await bridge.goiApi('/api/hoso', {
          method: 'POST',
          body: {
            data: {
              MST: d.mst || '',
              'TÊN CÔNG TY': d.tenCongTy || '',
              'LOẠI': d.loai || 'Chữ Ký Số',
              NCC: d.ncc || '',
              'GÓI': d.goi || '',
              'GHI CHÚ': d.ghiChu || ''
            }
          }
        });
        return res.message || `Đã tạo hồ sơ ${res.data?.ID || ''}.`;
      }

      case 'advance_hoso': {
        if (!d.hoSoId) throw new Error('Thiếu mã hồ sơ (ID).');
        const res = await bridge.goiApi(`/api/hoso/${encodeURIComponent(d.hoSoId)}/quy-trinh`, {
          method: 'PATCH',
          body: {
            hanhDong: d.hanhDong || 'chuyen',
            nccNop: d.nccNop || '',
            ghiChu: d.ghiChu || ''
          }
        });
        return res.message || `Đã cập nhật quy trình hồ sơ ${d.hoSoId}.`;
      }

      case 'create_giao_nhan': {
        const res = await bridge.goiApi('/api/giao-nhan', {
          method: 'POST',
          body: {
            'NGÀY GỬI': d.ngayGui || ngayHomNayVn(),
            'TÊN KHÁCH HÀNG': d.tenKhachHang || d.tenCongTy || '',
            'TÊN CÔNG TY': d.tenCongTy || '',
            'SỐ ĐIỆN THOẠI': d.sdt || '',
            MST: d.mst || '',
            'ĐỊA CHỈ NGƯỜI NHẬN': d.diaChiNguoiNhan || '',
            'LOẠI CÔNG VIỆC': d.loaiCongViec || 'Giao hồ sơ / Token',
            'MỤC ĐÍCH CPN': d.mucDichCpn || '',
            'ĐƠN VỊ CPN': d.donViCpn || '',
            'GHI CHÚ NHU CẦU KHÁCH HÀNG': d.ghiChu || ''
          }
        });
        return `Đã tạo phiếu giao nhận ${res.data?.ID || ''}.`;
      }

      case 'advance_giao_nhan': {
        if (!d.giaoNhanId) throw new Error('Thiếu ID phiếu giao nhận.');
        const res = await bridge.goiApi(`/api/giao-nhan/${encodeURIComponent(d.giaoNhanId)}/quy-trinh`, {
          method: 'PATCH',
          body: {
            buoc: d.buoc || 'dang_giao',
            nguoiGiao: d.nguoiGiao || '',
            donViCpn: d.donViCpn || '',
            soBill: d.soBill || '',
            chiPhi: d.chiPhi || '',
            ghiChu: d.ghiChu || ''
          }
        });
        return res.message || 'Đã cập nhật bước giao nhận.';
      }

      case 'create_invoice': {
        const orderId = await timIdDonHang(d);
        const res = await bridge.goiApi('/api/invoice/push-smartsign', {
          method: 'POST',
          body: { orderId }
        });
        return res.message || 'Đã xuất hóa đơn thành công.';
      }

      case 'create_lich_admin': {
        if (!laAdmin()) throw new Error('Chỉ Admin mới có quyền thêm Lịch Admin.');
        const nhacTruocPhut = d.nhacTruocPhut === undefined || d.nhacTruocPhut === null ? 15 : Number(d.nhacTruocPhut);
        const res = await bridge.goiApi('/api/lich-admin', {
          method: 'POST',
          body: {
            tieuDe: d.tieuDe || '',
            ngayBatDau: d.ngayBatDau || '',
            ngayKetThuc: d.ngayKetThuc || null,
            caNgay: Boolean(d.caNgay),
            danhMuc: d.danhMuc || 'cong_viec',
            mucDo: d.mucDo || 'binh_thuong',
            nhacTruocPhut,
            diaDiem: d.diaDiem || '',
            moTa: d.moTa || ''
          }
        });
        return `Đã thêm lịch "${res.data?.tieuDe || d.tieuDe || 'Thành công'}" vào Lịch Admin.`;
      }

      default:
        throw new Error(`Tác vụ "${action.type}" chưa được hỗ trợ trên Mobile.`);
    }
  }

  async function xacNhanHanhDong(cardId) {
    const entry = trangThaiGoku.hanhDongChoDuyet.get(cardId);
    const card = $(cardId);
    const resultEl = $(`${cardId}-result`);
    if (!entry || !card || !resultEl) return;

    const btnConfirm = card.querySelector(`[data-goku-confirm="${cardId}"]`);
    const btnCancel = card.querySelector(`[data-goku-cancel="${cardId}"]`);
    const regSelect = $(`${cardId}-registrar`);
    const regSearch = $(`${cardId}-registrar-search`);

    if (btnConfirm) btnConfirm.disabled = true;
    if (btnCancel) btnCancel.disabled = true;
    if (regSelect) regSelect.disabled = true;
    if (regSearch) regSearch.disabled = true;
    resultEl.className = 'goku-action-result';
    resultEl.textContent = 'Đang thực thi...';

    try {
      const msg = await thucThiHanhDong(entry.action, entry.tepSnapshot, cardId);
      resultEl.className = 'goku-action-result success';
      resultEl.textContent = msg;
      card.querySelector('.goku-action-buttons')?.remove();
      trangThaiGoku.hanhDongChoDuyet.delete(cardId);
      layCauNoi()?.lamMoiSauHanhDongGoku?.(entry.action.type);
    } catch (loi) {
      resultEl.className = 'goku-action-result error';
      resultEl.textContent = loi.message || 'Thực hiện thất bại.';
      if (btnConfirm) btnConfirm.disabled = false;
      if (btnCancel) btnCancel.disabled = false;
      if (regSelect) regSelect.disabled = false;
      if (regSearch) regSearch.disabled = false;
    }
  }

  function huyHanhDong(cardId) {
    trangThaiGoku.hanhDongChoDuyet.delete(cardId);
    const card = $(cardId);
    if (!card) return;
    card.querySelector('.goku-action-buttons')?.remove();
    const resultEl = $(`${cardId}-result`);
    if (resultEl) {
      resultEl.className = 'goku-action-result error';
      resultEl.textContent = 'Đã hủy thao tác.';
    }
  }

  function capNhatThanhDinhKem() {
    const bar = $('gokuAttachBar');
    const nameEl = $('gokuAttachName');
    if (!bar || !nameEl) return;
    if (!trangThaiGoku.tepChoGui) {
      bar.hidden = true;
      nameEl.textContent = '';
      return;
    }
    bar.hidden = false;
    nameEl.textContent = trangThaiGoku.tepChoGui.ten || 'tep-unc';
  }

  function boTepDinhKem() {
    trangThaiGoku.tepChoGui = null;
    capNhatThanhDinhKem();
  }

  async function xuLyChonTepGoku(file) {
    if (!file) return;
    const hopLe = /^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type) || file.type === 'application/pdf';
    if (!hopLe) {
      layCauNoi()?.hienThongBao?.('Chỉ hỗ trợ ảnh hoặc tệp PDF cho phiếu UNC.', 'loi');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      layCauNoi()?.hienThongBao?.('Tệp đính kèm tối đa 6MB.', 'loi');
      return;
    }

    try {
      let duLieu = '';
      if (file.type.startsWith('image/') && typeof window.nenTepTruocKhiTaiLen === 'function') {
        duLieu = await window.nenTepTruocKhiTaiLen(file, CAU_HINH_NEN_UNC);
      } else {
        duLieu = await docTepThanhDataUrl(file);
      }
      trangThaiGoku.tepChoGui = {
        ten: file.name || `unc-${Date.now()}.webp`,
        loaiMime: file.type,
        duLieu
      };
      capNhatThanhDinhKem();
    } catch (loi) {
      layCauNoi()?.hienThongBao?.(loi.message || 'Không thể xử lý tệp đính kèm.', 'loi');
    }
  }

  function dungMauLenh(loai) {
    const input = $('gokuChatInput');
    if (!input) return;
    input.value = MAU_LENH[loai] || '';
    dieuChinhChieuCaoInput();
    input.focus();
  }

  function dieuChinhChieuCaoInput() {
    const input = $('gokuChatInput');
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 110)}px`;
  }

  function taoManChao() {
    const admin = laAdmin();
    const danhSachChip = [
      ['create_order', 'Nhập đơn'],
      ['update_order', 'Sửa đơn'],
      ['upload_unc', 'Up UNC'],
      ['create_hoso', 'Nộp hồ sơ'],
      ['create_giao_nhan', 'Giao nhận'],
      ['create_invoice', 'Xuất hóa đơn']
    ];
    if (admin) danhSachChip.push(['create_lich_admin', 'Thêm lịch']);

    return `
      <div class="goku-welcome">
        <div class="goku-welcome-title">Xin chào! Em là <strong>Goku AI</strong>.</div>
        <p class="goku-welcome-sub">Anh muốn tra cứu dữ liệu hay xử lý nhanh tác vụ nào hôm nay?</p>
        <div class="goku-quick-chips">
          ${danhSachChip.map(([loai, nhan]) => `<button type="button" class="goku-chip" data-goku-template="${loai}">${thoatHtml(nhan)}</button>`).join('')}
        </div>
        ${admin ? '<div class="goku-admin-tip">Mẹo Admin: dạy nhanh ngay trong chat bằng lệnh <code>/day ...</code> hoặc <code>/day KN3 = Chữ Ký Số Khởi Nghiệp 3 Năm</code>.</div>' : ''}
      </div>
    `;
  }

  function lamMoiChat() {
    trangThaiGoku.lichSuChat.length = 0;
    trangThaiGoku.hanhDongChoDuyet.clear();
    trangThaiGoku.trangThaiNhanVien.clear();
    boTepDinhKem();
    const body = $('gokuChatBody');
    if (body) {
      body.innerHTML = taoManChao();
      body.scrollTop = 0;
    }
    trangThaiGoku.daKhoiTaoGiaoDien = true;
  }

  async function guiTinNhanGoku() {
    if (trangThaiGoku.dangGui) return;
    const input = $('gokuChatInput');
    const body = $('gokuChatBody');
    const btnGui = $('btnGokuGui');
    const bridge = layCauNoi();
    if (!input || !body || !bridge?.goiApi) return;

    const noiDung = input.value.trim();
    if (!noiDung && !trangThaiGoku.tepChoGui) return;

    const tinNhanCuoi = noiDung || `Đọc phiếu UNC đính kèm (${trangThaiGoku.tepChoGui?.ten || 'UNC'}) và chuẩn bị Up UNC.`;
    const tepSnapshot = trangThaiGoku.tepChoGui ? { ...trangThaiGoku.tepChoGui } : null;

    trangThaiGoku.dangGui = true;
    if (btnGui) btnGui.disabled = true;

    body.insertAdjacentHTML(
      'beforeend',
      `<div class="goku-msg goku-msg-user">${thoatHtml(tinNhanCuoi)}${tepSnapshot ? `<div class="goku-msg-file">Đính kèm: ${thoatHtml(tepSnapshot.ten)}</div>` : ''}</div>`
    );
    input.value = '';
    dieuChinhChieuCaoInput();
    boTepDinhKem();

    const typingId = `goku-typing-${Date.now()}`;
    body.insertAdjacentHTML(
      'beforeend',
      `<div class="goku-msg goku-msg-bot" id="${typingId}"><span class="goku-typing-dots">Goku đang phân tích yêu cầu...</span></div>`
    );
    body.scrollTop = body.scrollHeight;

    try {
      let uncExtracted = null;
      if (tepSnapshot?.duLieu) {
        const uncRes = await bridge.goiApi('/api/orders/unc/doc-ai', {
          method: 'POST',
          body: { duLieuTep: tepSnapshot.duLieu }
        });
        uncExtracted = uncRes?.data || null;
      }

      const context = await thuThapNguCanhGoku(tinNhanCuoi, uncExtracted);
      const res = await bridge.goiApi('/api/ai/chat', {
        method: 'POST',
        body: {
          message: tinNhanCuoi,
          context,
          history: trangThaiGoku.lichSuChat.slice(-10)
        }
      });

      $(typingId)?.remove();

      const cauTraLoi = res?.answer || '';
      trangThaiGoku.lichSuChat.push({ role: 'user', text: tinNhanCuoi });
      trangThaiGoku.lichSuChat.push({ role: 'assistant', text: cauTraLoi });
      if (trangThaiGoku.lichSuChat.length > 20) {
        trangThaiGoku.lichSuChat.splice(0, trangThaiGoku.lichSuChat.length - 20);
      }

      const htmlAction = res?.action ? taoHtmlTheHanhDong(res.action, tepSnapshot) : '';
      body.insertAdjacentHTML(
        'beforeend',
        `<div class="goku-msg goku-msg-bot">${thoatHtml(cauTraLoi).replace(/\n/g, '<br>')}${htmlAction}</div>`
      );
    } catch (loi) {
      $(typingId)?.remove();
      body.insertAdjacentHTML(
        'beforeend',
        `<div class="goku-msg goku-msg-bot goku-msg-error">${thoatHtml(loi.message || 'Không thể kết nối Goku AI.')}</div>`
      );
    } finally {
      trangThaiGoku.dangGui = false;
      if (btnGui) btnGui.disabled = false;
      body.scrollTop = body.scrollHeight;
    }
  }

  function moChat() {
    if (!trangThaiGoku.daKhoiTaoGiaoDien) {
      lamMoiChat();
    }
    layCauNoi()?.moSheet?.('sheetGokuChat');
    setTimeout(() => {
      const body = $('gokuChatBody');
      if (body) body.scrollTop = body.scrollHeight;
    }, 80);
  }

  function dongBoNguoiDung(nguoiDung) {
    trangThaiGoku.nguoiDung = nguoiDung || null;
    if (!trangThaiGoku.lichSuChat.length) {
      lamMoiChat();
    }
  }

  function ganSuKienGoku() {
    $('btnGokuLamMoi')?.addEventListener('click', lamMoiChat);
    $('btnGokuBoTep')?.addEventListener('click', boTepDinhKem);
    $('btnGokuDinhKem')?.addEventListener('click', () => $('gokuFileInput')?.click());
    $('gokuFileInput')?.addEventListener('change', e => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) xuLyChonTepGoku(file);
    });
    $('btnGokuGui')?.addEventListener('click', guiTinNhanGoku);

    $('gokuChatInput')?.addEventListener('input', dieuChinhChieuCaoInput);
    $('gokuChatInput')?.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        guiTinNhanGoku();
      }
    });

    const body = $('gokuChatBody');
    body?.addEventListener('click', e => {
      const chip = e.target.closest('[data-goku-template]');
      if (chip) {
        dungMauLenh(chip.dataset.gokuTemplate);
        return;
      }
      const btnConfirm = e.target.closest('[data-goku-confirm]');
      if (btnConfirm) {
        xacNhanHanhDong(btnConfirm.dataset.gokuConfirm);
        return;
      }
      const btnCancel = e.target.closest('[data-goku-cancel]');
      if (btnCancel) {
        huyHanhDong(btnCancel.dataset.gokuCancel);
      }
    });

    body?.addEventListener('focusin', e => {
      const select = e.target.closest('[data-goku-reg-select]');
      if (select) {
        taiDanhSachNguoiDangKy(select.dataset.gokuRegSelect);
      }
    });

    body?.addEventListener('input', e => {
      const search = e.target.closest('[data-goku-reg-search]');
      if (search) {
        timNguoiDangKy(search.dataset.gokuRegSearch, search.value);
      }
    });
  }

  ganSuKienGoku();

  window.MobileGoku = {
    moChat,
    lamMoiChat,
    dongBoNguoiDung
  };
})();
