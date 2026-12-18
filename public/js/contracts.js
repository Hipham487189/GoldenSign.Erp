(function () {
  const CHUNG_KEY = '__CHUNG__';
  const state = {
    pageMode: 'HOP_DONG',
    activeTab: 'builder',
    nccs: [],
    tatCaNccSanPham: [],
    bienMau: [],
    selectedNcc: '',
    templates: [],
    templateCache: {},
    selectedTemplateIds: [],
    activePreviewId: 'ALL',
    editingSinglePreview: false,
    customContents: {},
    editingArchiveId: null,
    editingArchiveMeta: null,
    autoSaveOnExport: true,
    fields: {
      soTaiLieu: `HD-${new Date().getFullYear()}-001`,
      ngayLap: new Date().toISOString().slice(0, 10),
      khachHang: '',
      chucVu: 'Giám đốc',
      cccd: '',
      congTy: '',
      mst: '',
      diaChi: '',
      dienThoai: '',
      email: '',
      soTaiKhoan: '',
      nganHang: '',
      noiDung: 'Các điều kiện thanh toán, thời hạn giao hàng và phạm vi hỗ trợ được hai bên thống nhất khi ký xác nhận.',
      nguoiLap: '',
      maDoanhNghiep: '',
      tenDangNhapHaiQuan: '',
      matKhauHaiQuan: '',
      dinhDanhMayTram: '',
      khoaTruyCapMayTram: '',
      taiKhoanQuanTri: '',
      matKhauQuanTri: '',
      soSerialCks: '',
      ngayHetHieuLucCks: ''
    },
    items: [],
    customerResults: [],
    productResults: [],
    archives: {
      items: [],
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 1,
      q: '',
      ncc: '',
      loading: false,
      error: ''
    },
    modalNccFilter: '',
    customNccs: [],
    mgrNccFilter: '',
    mgrSearch: '',
    mgrEditingId: null,
    mgrDraftTemplate: null,
    mgrNewNccInput: false
  };

  let customerReqSeq = 0;
  let productReqSeq = 0;
  let archiveReqSeq = 0;
  let customerTimer;
  let productTimer;
  let archiveTimer;
  let lastEditorRange = null;

  document.addEventListener('selectionchange', () => {
    const preview = document.getElementById('contractTemplatePreview');
    if (!preview || preview.hidden) return;
    const sel = window.getSelection();
    if (!sel || !sel.rangeCount) return;
    const range = sel.getRangeAt(0);
    if (preview.contains(range.commonAncestorContainer)) {
      lastEditorRange = range.cloneRange();
    }
  });

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const tien = value => `${Math.round(Number(value || 0)).toLocaleString('vi-VN')} đ`;
  const canManage = () => currentUser?.role?.name === 'Admin' || (currentUser?.role?.permissions || []).includes('manage_orders');
  function modeConfig() {
    if (state.pageMode === 'BANG_GIA') {
      return {
        isQuote: true,
        isCustoms: false,
        kicker: 'Trung tâm báo giá chuyên nghiệp',
        title: 'Báo Giá Dịch Vụ',
        desc: 'Chọn mẫu báo giá theo NCC, điền thông tin khách hàng/sản phẩm, lưu 7 ngày để chỉnh sửa & xuất lại PDF/Word.',
        tabBuilder: 'Soạn & Xuất Báo Giá',
        tabArchive: 'Kho Báo Giá 7 Ngày',
        btnManage: 'Quản lý mẫu Báo giá',
        step1Title: 'Chọn NCC & Mẫu báo giá',
        step1Sub: 'Chọn một hoặc nhiều báo giá cần xuất',
        docNumberLabel: 'Số báo giá',
        docPrefix: 'BG',
        archiveNoun: 'báo giá',
        emptyPreview: 'Vui lòng chọn ít nhất 1 mẫu báo giá ở cột bên trái để xem trước.'
      };
    }
    if (state.pageMode === 'PHIEU_HAI_QUAN') {
      return {
        isQuote: false,
        isCustoms: true,
        kicker: 'Trung tâm xuất phiếu Hải Quan điện tử',
        title: 'Hợp Đồng · Phiếu Hải Quan',
        desc: 'Chọn loại Phiếu Hải Quan, nhập thông tin công ty và tài khoản VNACCS/CKS, lưu trữ vĩnh viễn (không xóa) để tra cứu, sửa & xuất PDF/Word.',
        tabBuilder: 'Soạn & Xuất Phiếu HQ',
        tabArchive: 'Kho Phiếu HQ',
        btnManage: 'Quản lý mẫu Phiếu HQ',
        step1Title: 'Chọn Loại & Mẫu phiếu',
        step1Sub: 'Chọn thẳng mẫu Phiếu Hải Quan dùng chung',
        docNumberLabel: 'Số phiếu Hải Quan',
        docPrefix: 'HQ',
        archiveNoun: 'phiếu Hải Quan',
        emptyPreview: 'Vui lòng chọn ít nhất 1 mẫu Phiếu Hải Quan ở cột bên trái để xem trước.'
      };
    }
    return {
      isQuote: false,
      isCustoms: false,
      kicker: 'Trung tâm xuất bộ hồ sơ hợp đồng',
      title: 'Hợp Đồng',
      desc: 'Chọn NCC & bộ phiếu, điền thông tin công ty/sản phẩm, lưu trữ 7 ngày để sửa/xuất lại PDF & Word hoàn thiện.',
      tabBuilder: 'Soạn & Xuất Hợp Đồng',
      tabArchive: 'Kho Hợp Đồng 7 Ngày',
      btnManage: 'Quản lý mẫu Hợp đồng',
      step1Title: 'Chọn Loại, NCC & Phiếu',
      step1Sub: 'Chọn Hợp đồng hoặc Phiếu Hải Quan, có thể chọn nhiều phiếu',
      docNumberLabel: 'Số hợp đồng / hồ sơ',
      docPrefix: 'HD',
      archiveNoun: 'hợp đồng',
      emptyPreview: 'Vui lòng chọn ít nhất 1 phiếu hợp đồng ở cột bên trái để xem trước.'
    };
  }
  const notify = (msg, title = 'Thông báo') => {
    if (typeof showAppToast === 'function') showAppToast(msg, title);
    else alert(`${title}: ${msg}`);
  };

  const api = async (url, options = {}) => {
    const response = await fetch(url, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xử lý yêu cầu.');
    return result;
  };

  const ngayText = value => {
    const [year, month, day] = String(value || '').split('-');
    return year && month && day ? `ngày ${day} tháng ${month} năm ${year}` : 'ngày .... tháng .... năm ....';
  };
  const ngaySo = (value, allowEmpty = false) => {
    const raw = String(value || '').trim();
    if (!raw) return allowEmpty ? '' : '.../.../....';
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) return raw;
    const [year, month, day] = raw.split('-');
    return year && month && day ? `${day}/${month}/${year}` : (allowEmpty ? raw : '.../.../....');
  };

  function docSoTienBangChu(soTien) {
    const soNguyen = Math.round(Number(soTien) || 0);
    if (!Number.isFinite(soNguyen) || soNguyen <= 0) return 'Không đồng';
    const chuSo = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    const hang = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
    const docBaSo = (baSo, docDayDu) => {
      const tram = Math.floor(baSo / 100);
      const chuc = Math.floor((baSo % 100) / 10);
      const donVi = baSo % 10;
      const ketQua = [];
      if (tram > 0 || docDayDu) {
        ketQua.push(`${chuSo[tram]} trăm`);
        if (chuc === 0 && donVi > 0) ketQua.push('linh');
      }
      if (chuc > 1) {
        ketQua.push(`${chuSo[chuc]} mươi`);
        if (donVi === 1) ketQua.push('mốt');
        else if (donVi === 5) ketQua.push('lăm');
        else if (donVi > 0) ketQua.push(chuSo[donVi]);
      } else if (chuc === 1) {
        ketQua.push('mười');
        if (donVi === 5) ketQua.push('lăm');
        else if (donVi > 0) ketQua.push(chuSo[donVi]);
      } else if (donVi > 0) {
        ketQua.push(chuSo[donVi]);
      }
      return ketQua.join(' ');
    };
    let conLai = soNguyen;
    const nhom = [];
    while (conLai > 0) {
      nhom.push(conLai % 1000);
      conLai = Math.floor(conLai / 1000);
    }
    const phanChu = [];
    for (let i = nhom.length - 1; i >= 0; i--) {
      if (nhom[i] === 0) continue;
      const docDayDu = i < nhom.length - 1;
      phanChu.push(`${docBaSo(nhom[i], docDayDu)}${hang[i] ? ' ' + hang[i] : ''}`);
    }
    const cau = `${phanChu.join(' ').trim()} đồng`;
    return cau.charAt(0).toUpperCase() + cau.slice(1);
  }

  const docTepMauWord = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Không thể đọc file Word.'));
    reader.readAsDataURL(file);
  });

  function tinhThoiGianConLai(hetHanLuc, loai = '') {
    if (loai === 'PHIEU_HAI_QUAN' || !hetHanLuc) {
      return { text: 'Lưu vĩnh viễn', urgent: false, permanent: true };
    }
    const diffMs = new Date(hetHanLuc).getTime() - Date.now();
    if (!Number.isFinite(diffMs) || diffMs <= 0) return { text: 'Hết hạn', urgent: true, permanent: false };
    const totalHours = Math.floor(diffMs / 3600000);
    const days = Math.floor(totalHours / 24);
    const hours = totalHours % 24;
    if (days >= 2) return { text: `Còn ${days} ngày ${hours}g`, urgent: false, permanent: false };
    if (days === 1) return { text: `Còn 1 ngày ${hours}g`, urgent: true, permanent: false };
    return { text: `Còn ${Math.max(1, totalHours)} giờ`, urgent: true, permanent: false };
  }

  function safeFileName(prefix = 'HoSo') {
    const so = String(state.fields.soTaiLieu || prefix).trim();
    const cty = String(state.fields.congTy || '').trim();
    const raw = [so, cty].filter(Boolean).join('_');
    return raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'BoHoSoHopDong';
  }

  function tongTienHienTai() {
    return state.items.reduce((sum, item) => sum + Number(item.soLuong || 0) * Number(item.donGia || 0), 0);
  }

  function layMauDaChon() {
    const idSet = new Set(state.selectedTemplateIds);
    return state.templates.filter(t => idSet.has(t._id));
  }

  async function taiNccVaMau() {
    const loaiParam = encodeURIComponent(state.pageMode);
    const [nccRes, tplRes, archRes] = await Promise.all([
      api(`/api/contracts/nccs?loai=${loaiParam}`),
      api(`/api/contracts/templates?loai=${loaiParam}&page=1&limit=100`),
      api(`/api/contracts/archives?loai=${loaiParam}&page=1&limit=20`).catch(() => ({ data: { items: [], total: 0, totalPages: 1, page: 1, limit: 20 } }))
    ]);
    state.nccs = nccRes.data.items || [];
    state.tatCaNccSanPham = nccRes.data.tatCaNccSanPham || [];
    state.bienMau = nccRes.data.bienMau || [];
    state.templates = tplRes.data.items || [];
    if (archRes?.data) {
      state.archives.items = archRes.data.items || [];
      state.archives.total = Number(archRes.data.total || 0);
      state.archives.totalPages = Number(archRes.data.totalPages || 1);
    }

    if (state.pageMode === 'PHIEU_HAI_QUAN') {
      state.selectedNcc = CHUNG_KEY;
    } else if (!state.selectedNcc && state.nccs.length) {
      const uuTien = state.nccs.find(x => x.ncc) || state.nccs[0];
      state.selectedNcc = uuTien ? (uuTien.ncc || CHUNG_KEY) : '';
    }
    await apDungChonMacDinhTheoNcc(false);
  }

  async function taiChiTietMau(id) {
    if (!id) return null;
    if (state.templateCache[id]) return state.templateCache[id];
    const result = await api(`/api/contracts/templates/${encodeURIComponent(id)}`);
    state.templateCache[id] = result.data;
    return result.data;
  }

  async function napNoiDungChoCacPhieuDaChon() {
    await Promise.all(state.selectedTemplateIds.map(id => taiChiTietMau(id).catch(() => null)));
  }

  function layMauTheoNccHienTai() {
    if (!state.selectedNcc) return state.templates;
    if (state.selectedNcc === CHUNG_KEY) return state.templates.filter(t => !t.ncc);
    return state.templates.filter(t => String(t.ncc || '').toUpperCase() === state.selectedNcc.toUpperCase());
  }

  async function apDungChonMacDinhTheoNcc(resetCustom = true) {
    const list = layMauTheoNccHienTai();
    const macDinhIds = list.filter(t => t.macDinhChon !== false).map(t => t._id);
    if (!state.selectedTemplateIds.length || resetCustom) {
      state.selectedTemplateIds = macDinhIds.length ? macDinhIds : (list[0] ? [list[0]._id] : []);
      if (resetCustom) state.customContents = {};
    }
    if (state.activePreviewId !== 'ALL' && !state.selectedTemplateIds.includes(state.activePreviewId)) {
      state.activePreviewId = state.selectedTemplateIds.length > 1 ? 'ALL' : (state.selectedTemplateIds[0] || 'ALL');
    }
    if (!state.selectedTemplateIds.length) state.activePreviewId = 'ALL';
    await napNoiDungChoCacPhieuDaChon();
  }

  window.renderContractBuilder = async function (mode = 'HOP_DONG') {
    const nextMode = ['BANG_GIA', 'PHIEU_HAI_QUAN'].includes(mode) ? mode : 'HOP_DONG';
    const modeChanged = state.pageMode !== nextMode;
    state.pageMode = nextMode;
    if (modeChanged) {
      state.activeTab = 'builder';
      state.selectedNcc = '';
      state.selectedTemplateIds = [];
      state.activePreviewId = 'ALL';
      state.editingSinglePreview = false;
      state.customContents = {};
      state.editingArchiveId = null;
      state.editingArchiveMeta = null;
      state.modalNccFilter = '';
      state.customNccs = [];
      state.mgrNccFilter = '';
      state.mgrSearch = '';
      state.mgrEditingId = null;
      state.mgrDraftTemplate = null;
      state.mgrNewNccInput = false;
      state.archives.page = 1;
      state.archives.q = '';
      state.archives.ncc = '';
      if (/^(HD|BG|HQ)-\d{4}-\d+$/i.test(state.fields.soTaiLieu || '')) {
        const prefix = nextMode === 'BANG_GIA' ? 'BG' : nextMode === 'PHIEU_HAI_QUAN' ? 'HQ' : 'HD';
        state.fields.soTaiLieu = `${prefix}-${new Date().getFullYear()}-001`;
      }
    }
    const cfg = modeConfig();
    const box = document.getElementById('mainContainerBox');
    state.fields.nguoiLap = state.fields.nguoiLap || currentUser?.employee?.name || currentUser?.username || '';
    box.innerHTML = `<div class="contract-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải trang ${esc(cfg.title)}...</div>`;
    try {
      await taiNccVaMau();
      veTrang();
    } catch (error) {
      box.innerHTML = `<div class="contract-empty error"><i class="fa-solid fa-circle-exclamation"></i><b>Không thể tải trang tài liệu</b><span>${esc(error.message)}</span></div>`;
    }
  };

  function veBoChonLoaiHopDongHtml() {
    if (state.pageMode === 'BANG_GIA') return '';
    return `
      <div class="contract-type-switch" role="group" aria-label="Chọn loại hồ sơ">
        <button type="button" class="${state.pageMode === 'HOP_DONG' ? 'active' : ''}" onclick="chonLoaiHoSoHopDong('HOP_DONG')">
          <i class="fa-solid fa-file-signature"></i> Hợp đồng
        </button>
        <button type="button" class="${state.pageMode === 'PHIEU_HAI_QUAN' ? 'active' : ''}" onclick="chonLoaiHoSoHopDong('PHIEU_HAI_QUAN')">
          <i class="fa-solid fa-ship"></i> Phiếu Hải Quan
        </button>
      </div>`;
  }

  window.chonLoaiHoSoHopDong = async function (nextLoai) {
    const loaiHopLe = nextLoai === 'PHIEU_HAI_QUAN' ? 'PHIEU_HAI_QUAN' : 'HOP_DONG';
    if (state.pageMode === loaiHopLe) return;
    state.pageMode = loaiHopLe;
    state.selectedNcc = '';
    state.selectedTemplateIds = [];
    state.activePreviewId = 'ALL';
    state.editingSinglePreview = false;
    state.customContents = {};
    state.editingArchiveId = null;
    state.editingArchiveMeta = null;
    state.mgrNccFilter = '';
    state.mgrSearch = '';
    state.mgrEditingId = null;
    state.mgrDraftTemplate = null;
    state.mgrNewNccInput = false;
    state.archives.page = 1;
    state.archives.ncc = '';
    if (/^(HD|BG|HQ)-\d{4}-\d+$/i.test(state.fields.soTaiLieu || '')) {
      state.fields.soTaiLieu = `${loaiHopLe === 'PHIEU_HAI_QUAN' ? 'HQ' : 'HD'}-${new Date().getFullYear()}-001`;
    }
    if (loaiHopLe === 'PHIEU_HAI_QUAN' && !state.fields.maDoanhNghiep && state.fields.mst) {
      state.fields.maDoanhNghiep = state.fields.mst;
    }
    await taiNccVaMau();
    if (state.activeTab === 'templates' && state.templates.length) {
      state.mgrEditingId = state.templates[0]._id;
      await taiChiTietMau(state.mgrEditingId).catch(() => null);
    } else if (state.activeTab === 'archives') {
      await taiKhoLuuTru(1);
      return;
    }
    veTrang();
  };

  function veStepperHtml() {
    const cfg = modeConfig();
    const phieuCount = state.selectedTemplateIds.length;
    const hasCompany = Boolean(state.fields.congTy.trim() && (state.fields.mst.trim() || state.fields.khachHang.trim()));
    const hasCustoms = Boolean(state.fields.tenDangNhapHaiQuan.trim() || state.fields.dinhDanhMayTram.trim() || state.fields.soSerialCks.trim());
    const hasProducts = state.items.length > 0;
    const nccLabel = cfg.isCustoms ? 'Phiếu Hải Quan' : (state.selectedNcc === CHUNG_KEY ? 'Dùng chung' : (state.selectedNcc || 'Tất cả'));
    const step3Done = cfg.isCustoms ? hasCustoms : hasProducts;
    const step3Title = cfg.isCustoms ? 'Thông tin Hải Quan' : 'Sản phẩm & Xem trước';
    const step3Sub = cfg.isCustoms
      ? (hasCustoms ? (state.fields.tenDangNhapHaiQuan || state.fields.maDoanhNghiep || 'Đã nhập') : 'Nhập tài khoản HQ & CKS')
      : (hasProducts ? `${state.items.length} dòng · ${tien(tongTienHienTai())}` : 'Thêm sản phẩm');
    return `
      <div class="contract-stepper">
        <div class="contract-step-pill ${phieuCount ? 'is-done' : 'is-active'}">
          <span>1</span>
          <div><b>${cfg.isCustoms ? 'Chọn Loại & Phiếu' : 'Chọn NCC & Phiếu'}</b><small>${esc(nccLabel)} · ${phieuCount} phiếu</small></div>
        </div>
        <div class="contract-step-pill ${hasCompany ? 'is-done' : (phieuCount ? 'is-active' : '')}">
          <span>2</span>
          <div><b>Thông tin Công ty</b><small>${hasCompany ? esc(state.fields.congTy) : 'Chưa nhập đủ'}</small></div>
        </div>
        <div class="contract-step-pill ${step3Done ? 'is-done' : (hasCompany ? 'is-active' : '')}">
          <span>3</span>
          <div><b>${step3Title}</b><small>${esc(step3Sub)}</small></div>
        </div>
        <div class="contract-step-pill ${state.editingArchiveId ? 'is-done' : ''}">
          <span>4</span>
          <div><b>${cfg.isCustoms ? 'Lưu vĩnh viễn & Xuất bộ' : 'Lưu 7 ngày & Xuất bộ'}</b><small>${state.editingArchiveId ? `Đã lưu ${esc(state.editingArchiveMeta?.maHoSo || '')}` : 'PDF / Word'}</small></div>
        </div>
      </div>`;
  }

  function veTrang() {
    lastEditorRange = null;
    const box = document.getElementById('mainContainerBox');
    if (!box) return;
    const cfg = modeConfig();
    const isArchiveTab = state.activeTab === 'archives';
    const isTemplateTab = state.activeTab === 'templates';
    const danhSachMauHienTai = layMauTheoNccHienTai();

    box.innerHTML = `
      <section class="contract-shell ${cfg.isQuote ? 'is-quote' : ''}">
        <div class="contract-hero ${cfg.isQuote ? 'is-quote' : ''}">
          <div>
            <span class="contract-kicker"><i class="fa-solid ${cfg.isQuote ? 'fa-file-invoice-dollar' : 'fa-file-signature'}"></i> ${esc(cfg.kicker)}</span>
            <h2>${esc(cfg.title)}</h2>
            <p>${esc(cfg.desc)}</p>
          </div>
          <div class="contract-hero-actions">
            <div class="contract-main-tabs">
              <button type="button" class="${state.activeTab === 'builder' ? 'active' : ''}" onclick="chuyenTabHopDong('builder')"><i class="fa-solid fa-pen-to-square"></i> ${esc(cfg.tabBuilder)}</button>
              ${canManage() ? `<button type="button" class="${isTemplateTab ? 'active' : ''}" onclick="chuyenTabHopDong('templates')"><i class="fa-solid fa-layer-group"></i> Kho Mẫu & NCC <em>${state.templates.length}</em></button>` : ''}
              <button type="button" class="${isArchiveTab ? 'active' : ''}" onclick="chuyenTabHopDong('archives')"><i class="fa-solid fa-box-archive"></i> ${esc(cfg.tabArchive)} <em>${state.archives.total}</em></button>
            </div>
            ${state.activeTab === 'builder' ? `
              ${canManage() ? `<button type="button" class="contract-btn contract-btn-glass" onclick="luuHoSoBayNgay(true)"><i class="fa-solid fa-floppy-disk"></i> ${state.editingArchiveId ? (cfg.isCustoms ? 'Cập nhật phiếu' : 'Cập nhật lưu') : (cfg.isCustoms ? 'Lưu vĩnh viễn' : 'Lưu 7 ngày')}</button>` : ''}
              <button type="button" class="contract-btn contract-btn-white" onclick="xuatWordBoHoSo()"><i class="fa-solid fa-file-word"></i> Xuất Word</button>
              <button type="button" class="contract-btn contract-btn-primary" onclick="xuatPdfBoHoSo()"><i class="fa-solid fa-file-pdf"></i> Xuất PDF</button>
            ` : ''}
          </div>
        </div>

        ${isArchiveTab ? veKhoLuuTruHtml() : isTemplateTab ? veQuanLyMauFullPageHtml() : `
          ${veStepperHtml()}
          ${state.editingArchiveId ? `
            <div class="contract-archive-banner">
              <div>
                <i class="fa-solid fa-clock-rotate-left"></i>
                <span>Đang mở chỉnh sửa ${esc(cfg.archiveNoun)} <b>${esc(state.editingArchiveMeta?.maHoSo || '')}</b> (${esc(tinhThoiGianConLai(state.editingArchiveMeta?.hetHanLuc, state.editingArchiveMeta?.loai || state.pageMode).text)})</span>
              </div>
              <button type="button" class="contract-btn contract-btn-white" onclick="taoHoSoMoi()"><i class="fa-solid fa-plus"></i> Tạo ${esc(cfg.archiveNoun)} mới</button>
            </div>` : ''}

          <div class="contract-workspace">
            <aside class="contract-config">
              <div class="contract-step"><span>01</span><div><b>${esc(cfg.step1Title)}</b><small>${esc(cfg.step1Sub)}</small></div></div>
              ${veBoChonLoaiHopDongHtml()}

              <div class="contract-field-row">
                <label class="contract-field">${esc(cfg.docNumberLabel)}<input id="contractNumber" value="${esc(state.fields.soTaiLieu)}" oninput="capNhatTaiLieu('soTaiLieu',this.value)"></label>
                <label class="contract-field">Ngày lập<input id="contractDate" type="date" value="${esc(state.fields.ngayLap)}" onchange="capNhatTaiLieu('ngayLap',this.value)"></label>
              </div>

              ${cfg.isCustoms ? '' : `
              <div class="contract-ncc-pills">
                <button type="button" class="contract-ncc-chip ${state.selectedNcc === '' ? 'active' : ''}" onclick="chonNccHopDong('')">Tất cả <em>${state.templates.length}</em></button>
                ${state.nccs.map(item => {
                  const key = item.ncc || CHUNG_KEY;
                  const label = item.ncc || 'Dùng chung';
                  return `<button type="button" class="contract-ncc-chip ${state.selectedNcc === key ? 'active' : ''}" onclick="chonNccHopDong('${esc(key)}')">${esc(label)} <em>${item.soMau}</em></button>`;
                }).join('')}
              </div>`}

              <div class="contract-checklist-head">
                <span>Chọn phiếu xuất (${state.selectedTemplateIds.length}/${danhSachMauHienTai.length})</span>
                <div>
                  <button type="button" class="contract-link-btn" onclick="chonTatCaPhieuNcc(true)">Chọn tất cả</button>
                  <button type="button" class="contract-link-btn" onclick="chonTatCaPhieuNcc(false)">Bỏ chọn</button>
                </div>
              </div>

              <div class="contract-template-checklist">
                ${danhSachMauHienTai.length ? danhSachMauHienTai.map((item, idx) => {
                  const checked = state.selectedTemplateIds.includes(item._id);
                  const isCustom = Boolean(state.customContents[item._id]);
                  return `
                    <div class="contract-check-card ${checked ? 'is-checked' : ''}">
                      <label>
                        <input type="checkbox" ${checked ? 'checked' : ''} onchange="batTatPhieuHopDong('${item._id}', this.checked)">
                        <div>
                          <b><span class="contract-check-order">#${idx + 1}</span> ${esc(item.ten)}</b>
                          <small>${esc(item.nhomPhieu || (item.loai === 'BANG_GIA' ? 'Báo giá' : item.loai === 'PHIEU_HAI_QUAN' ? 'Phiếu Hải Quan' : 'Hợp đồng'))}${item.ncc ? ` · ${esc(item.ncc)}` : ''}${isCustom ? ' · <span class="edited-dot">Đã sửa tay</span>' : ''}</small>
                        </div>
                      </label>
                      ${canManage() ? `<button type="button" class="contract-icon-btn" title="Chỉnh sửa mẫu gốc" onclick="moSuaMauTaiLieu('${item._id}')"><i class="fa-solid fa-pen"></i></button>` : ''}
                    </div>`;
                }).join('') : '<div class="contract-empty-mini">Chưa có mẫu cho NCC này.</div>'}
              </div>

              <div class="contract-step"><span>02</span><div><b>Thông tin Công ty</b><small>Tìm nhanh theo tên, MST, SĐT hoặc nhập mới</small></div></div>
              <div class="contract-search-wrap">
                <i class="fa-solid fa-magnifying-glass"></i>
                <input id="contractCustomerSearch" placeholder="Tìm khách hàng / MST..." oninput="timKhachTaiLieu(this.value)" autocomplete="off">
                <div class="contract-suggestions" id="contractCustomerSuggestions" hidden></div>
              </div>
              <label class="contract-field">Tên công ty / đơn vị<input value="${esc(state.fields.congTy)}" oninput="capNhatTaiLieu('congTy',this.value)" placeholder="CÔNG TY TNHH ..."></label>
              <div class="contract-field-row">
                <label class="contract-field">Mã số thuế (MST)<input value="${esc(state.fields.mst)}" oninput="capNhatTaiLieu('mst',this.value)" placeholder="0101234567"></label>
                <label class="contract-field">Người đại diện<input value="${esc(state.fields.khachHang)}" oninput="capNhatTaiLieu('khachHang',this.value)" placeholder="Họ và tên"></label>
              </div>
              ${cfg.isCustoms ? '' : `
              <div class="contract-field-row">
                <label class="contract-field">Chức vụ<input value="${esc(state.fields.chucVu)}" oninput="capNhatTaiLieu('chucVu',this.value)" placeholder="Giám đốc"></label>
                <label class="contract-field">Số CCCD/CMND<input value="${esc(state.fields.cccd)}" oninput="capNhatTaiLieu('cccd',this.value)" placeholder="Số CCCD"></label>
              </div>`}
              <div class="contract-field-row">
                <label class="contract-field">Điện thoại<input value="${esc(state.fields.dienThoai)}" oninput="capNhatTaiLieu('dienThoai',this.value)" placeholder="09xx..."></label>
                <label class="contract-field">Email<input value="${esc(state.fields.email)}" oninput="capNhatTaiLieu('email',this.value)" placeholder="email@congty.vn"></label>
              </div>
              <label class="contract-field">Địa chỉ công ty<textarea rows="2" oninput="capNhatTaiLieu('diaChi',this.value)" placeholder="Địa chỉ xuất hóa đơn / trụ sở">${esc(state.fields.diaChi)}</textarea></label>

              ${cfg.isCustoms ? `
              <div class="contract-step"><span>03</span><div><b>Thông tin Hải Quan & CKS</b><small>Mã doanh nghiệp tự động lấy theo Mã số thuế (MST)</small></div></div>
              <div class="contract-field-row">
                <label class="contract-field">Tên đăng nhập (User ID)<input value="${esc(state.fields.tenDangNhapHaiQuan)}" oninput="capNhatTaiLieu('tenDangNhapHaiQuan',this.value)" placeholder="U0000001"></label>
                <label class="contract-field">Mật khẩu (Password)<input value="${esc(state.fields.matKhauHaiQuan)}" oninput="capNhatTaiLieu('matKhauHaiQuan',this.value)" placeholder="Mật khẩu VNACCS"></label>
              </div>
              <div class="contract-field-row">
                <label class="contract-field">Định danh máy trạm (Terminal ID)<input value="${esc(state.fields.dinhDanhMayTram)}" oninput="capNhatTaiLieu('dinhDanhMayTram',this.value)" placeholder="X0000A"></label>
                <label class="contract-field">Khóa truy cập máy trạm (Access Key)<input value="${esc(state.fields.khoaTruyCapMayTram)}" oninput="capNhatTaiLieu('khoaTruyCapMayTram',this.value)" placeholder="MA_KHOA_MAU_16KT"></label>
              </div>
              <div class="contract-field-row">
                <label class="contract-field">Tài khoản quản trị<input value="${esc(state.fields.taiKhoanQuanTri)}" oninput="capNhatTaiLieu('taiKhoanQuanTri',this.value)" placeholder="0100000000"></label>
                <label class="contract-field">Mật khẩu quản trị<input value="${esc(state.fields.matKhauQuanTri)}" oninput="capNhatTaiLieu('matKhauQuanTri',this.value)" placeholder="Mật khẩu quản trị"></label>
              </div>
              <div class="contract-field-row">
                <label class="contract-field">Số serial CKS<input value="${esc(state.fields.soSerialCks)}" oninput="capNhatTaiLieu('soSerialCks',this.value)" placeholder="0000000000..."></label>
                <label class="contract-field">Ngày hết hiệu lực CKS<input type="date" value="${esc(state.fields.ngayHetHieuLucCks)}" onchange="capNhatTaiLieu('ngayHetHieuLucCks',this.value)"></label>
              </div>` : ''}

              <details class="contract-more-details">
                <summary><i class="fa-solid fa-sliders"></i> ${cfg.isCustoms ? 'Người lập & Ghi chú' : 'Thông tin bổ sung & Điều khoản'}</summary>
                <div class="contract-more-body">
                  ${cfg.isCustoms ? '' : `
                  <div class="contract-field-row">
                    <label class="contract-field">Số tài khoản<input value="${esc(state.fields.soTaiKhoan)}" oninput="capNhatTaiLieu('soTaiKhoan',this.value)"></label>
                    <label class="contract-field">Ngân hàng<input value="${esc(state.fields.nganHang)}" oninput="capNhatTaiLieu('nganHang',this.value)"></label>
                  </div>`}
                  <label class="contract-field">Người lập hồ sơ<input value="${esc(state.fields.nguoiLap)}" oninput="capNhatTaiLieu('nguoiLap',this.value)"></label>
                  <label class="contract-field">Ghi chú / Điều khoản<textarea rows="3" oninput="capNhatTaiLieu('noiDung',this.value)">${esc(state.fields.noiDung)}</textarea></label>
                </div>
              </details>

              <div class="contract-config-actions">
                ${canManage() ? `<button type="button" class="contract-btn contract-btn-primary" onclick="luuHoSoBayNgay(true)"><i class="fa-solid fa-floppy-disk"></i> ${state.editingArchiveId ? (cfg.isCustoms ? 'Cập nhật phiếu' : 'Cập nhật lưu') : (cfg.isCustoms ? 'Lưu phiếu Hải Quan' : 'Lưu 7 ngày')}</button>` : ''}
                <button type="button" class="contract-btn contract-btn-danger" onclick="xoaThongTinHoSo()"><i class="fa-solid fa-eraser"></i> Xóa thông tin</button>
              </div>
            </aside>

            <main class="contract-main">
              ${cfg.isCustoms ? '' : `
              <section class="contract-products">
                <div class="contract-section-head">
                  <div><span>Bước 03 · Thông tin sản phẩm</span><h3>Danh mục sản phẩm / dịch vụ</h3></div>
                  <div class="contract-product-head-actions">
                    ${state.selectedNcc && state.selectedNcc !== CHUNG_KEY ? `<button type="button" class="contract-link-btn" onclick="goiYSanPhamTheoNcc()"><i class="fa-solid fa-wand-magic-sparkles"></i> Gợi ý SP ${esc(state.selectedNcc)}</button>` : ''}
                    <button type="button" class="contract-link-btn" onclick="themDongTaiLieu()"><i class="fa-solid fa-plus"></i> Thêm dòng</button>
                  </div>
                </div>
                <div class="contract-product-search">
                  <i class="fa-solid fa-box-open"></i>
                  <input id="contractProductSearch" placeholder="Tìm sản phẩm, gói dịch vụ, NCC..." oninput="timSanPhamTaiLieu(this.value)" autocomplete="off">
                  <div class="contract-suggestions" id="contractProductSuggestions" hidden></div>
                </div>
                <div class="contract-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Sản phẩm / dịch vụ</th>
                        <th style="width:95px">NCC</th>
                        <th style="width:95px">Thời hạn</th>
                        <th style="width:68px">SL</th>
                        <th style="width:80px">ĐVT</th>
                        <th style="width:125px">Đơn giá</th>
                        <th style="width:130px">Thành tiền</th>
                        <th style="width:36px"></th>
                      </tr>
                    </thead>
                    <tbody id="contractItemsBody"></tbody>
                  </table>
                </div>
                <div class="contract-total-bar">
                  <div class="contract-total-words" id="contractTotalWords">Bằng chữ: Không đồng</div>
                  <div class="contract-total"><span>Tổng giá trị hồ sơ</span><strong id="contractTotal">0 đ</strong></div>
                </div>
              </section>`}

              <section class="contract-preview-panel">
                <div class="contract-section-head wrap">
                  <div><span>Bước 04 · Xem trước & Xuất bộ hồ sơ</span><h3>Bộ phiếu hoàn thiện (${state.selectedTemplateIds.length} phiếu)</h3></div>
                  <div class="contract-preview-tools">
                    <label class="contract-autosave-toggle">
                      <input type="checkbox" ${state.autoSaveOnExport ? 'checked' : ''} onchange="stateAutoSaveToggle(this.checked)">
                      <span>Tự lưu ${cfg.isCustoms ? 'Kho vĩnh viễn' : 'Kho 7 ngày'} khi xuất</span>
                    </label>
                    ${canManage() ? `<button type="button" class="contract-btn contract-btn-primary contract-btn-sm" onclick="luuHoSoBayNgay(true)"><i class="fa-solid fa-floppy-disk"></i> ${state.editingArchiveId ? 'Cập nhật lưu' : (cfg.isCustoms ? 'Lưu phiếu' : 'Lưu 7 ngày')}</button>` : ''}
                    <button type="button" class="contract-btn contract-btn-white contract-btn-sm" onclick="xuatWordBoHoSo()"><i class="fa-solid fa-file-word"></i> Xuất Word</button>
                    <button type="button" class="contract-btn contract-btn-white contract-btn-sm" onclick="xuatPdfBoHoSo()"><i class="fa-solid fa-file-pdf"></i> Xuất PDF</button>
                    <button type="button" class="contract-btn contract-btn-white contract-btn-sm" onclick="inBoHoSoSắcNet()"><i class="fa-solid fa-print"></i> In / PDF trình duyệt</button>
                  </div>
                </div>

                <div class="contract-preview-tabs" id="contractPreviewTabs"></div>
                <div class="contract-preview-inline-bar" id="contractInlineEditBar" hidden></div>
                <div class="contract-paper-frame" id="contractPreviewFrame">
                  <div id="contractPreviewContainer"></div>
                </div>
              </section>
            </main>
          </div>
        `}
      </section>`;

    if (state.activeTab === 'builder') {
      veDongSanPham();
      veThanhTabXemTruoc();
      capNhatXemTruoc();
    } else if (state.activeTab === 'templates') {
      capNhatXemTruocMauTaiLieu(true);
    }
  }

  window.stateAutoSaveToggle = function (checked) {
    state.autoSaveOnExport = Boolean(checked);
  };

  window.chuyenTabHopDong = async function (tab) {
    state.activeTab = tab;
    if (tab === 'archives') {
      veTrang();
      await taiKhoLuuTru(1);
    } else if (tab === 'templates') {
      if (!state.mgrEditingId && !state.mgrDraftTemplate) {
        const firstId = state.selectedTemplateIds[0] || state.templates[0]?._id || null;
        if (firstId) {
          state.mgrEditingId = firstId;
          await taiChiTietMau(firstId).catch(() => null);
        }
      } else if (state.mgrEditingId) {
        await taiChiTietMau(state.mgrEditingId).catch(() => null);
      }
      veTrang();
    } else {
      veTrang();
    }
  };

  window.chonNccHopDong = async function (nccKey) {
    state.selectedNcc = nccKey;
    state.editingSinglePreview = false;
    await apDungChonMacDinhTheoNcc(true);
    veTrang();
  };

  window.chonTatCaPhieuNcc = async function (selectAll) {
    const list = layMauTheoNccHienTai();
    state.selectedTemplateIds = selectAll ? list.map(t => t._id) : [];
    state.activePreviewId = state.selectedTemplateIds.length > 1 ? 'ALL' : (state.selectedTemplateIds[0] || 'ALL');
    state.editingSinglePreview = false;
    await napNoiDungChoCacPhieuDaChon();
    veTrang();
  };

  window.batTatPhieuHopDong = async function (id, checked) {
    if (checked) {
      if (!state.selectedTemplateIds.includes(id)) state.selectedTemplateIds.push(id);
      await taiChiTietMau(id).catch(() => null);
    } else {
      state.selectedTemplateIds = state.selectedTemplateIds.filter(x => x !== id);
    }
    if (state.activePreviewId !== 'ALL' && !state.selectedTemplateIds.includes(state.activePreviewId)) {
      state.activePreviewId = state.selectedTemplateIds.length > 1 ? 'ALL' : (state.selectedTemplateIds[0] || 'ALL');
    }
    state.editingSinglePreview = false;
    veTrang();
  };

  window.capNhatTaiLieu = function (field, value) {
    state.fields[field] = value;
    capNhatXemTruoc();
  };

  window.themDongTaiLieu = function () {
    const nccMacDinh = state.selectedNcc && state.selectedNcc !== CHUNG_KEY ? state.selectedNcc : '';
    state.items.push({ ten: '', ncc: nccMacDinh, thoiHan: '', soLuong: 1, donViTinh: 'Gói', donGia: 0 });
    veDongSanPham();
  };

  function veDongSanPham() {
    const body = document.getElementById('contractItemsBody');
    if (!body) return;
    if (!state.items.length) {
      body.innerHTML = '<tr><td colspan="8" class="contract-table-empty">Chưa có sản phẩm nào. Tìm kiếm phía trên hoặc bấm “Thêm dòng”.</td></tr>';
      capNhatTongTien();
      capNhatXemTruoc();
      return;
    }
    body.innerHTML = state.items.map((item, index) => `<tr>
      <td><input data-index="${index}" data-field="ten" value="${esc(item.ten)}" placeholder="Tên sản phẩm / gói"></td>
      <td><input data-index="${index}" data-field="ncc" value="${esc(item.ncc)}" placeholder="NCC"></td>
      <td><input data-index="${index}" data-field="thoiHan" value="${esc(item.thoiHan || '')}" placeholder="1 năm..."></td>
      <td><input class="num" data-index="${index}" data-field="soLuong" type="number" min="0" step="1" value="${item.soLuong}"></td>
      <td><input data-index="${index}" data-field="donViTinh" value="${esc(item.donViTinh)}"></td>
      <td><input class="num" data-index="${index}" data-field="donGia" type="number" min="0" step="1" value="${item.donGia}"></td>
      <td class="contract-line-total">${tien(Number(item.soLuong || 0) * Number(item.donGia || 0))}</td>
      <td><button type="button" class="contract-delete-row" onclick="xoaDongTaiLieu(${index})" title="Xóa dòng"><i class="fa-solid fa-xmark"></i></button></td>
    </tr>`).join('');
    body.querySelectorAll('input').forEach(input => input.addEventListener('input', () => {
      const index = Number(input.dataset.index);
      const field = input.dataset.field;
      state.items[index][field] = ['soLuong', 'donGia'].includes(field) ? Math.max(0, Number(input.value || 0)) : input.value;
      input.closest('tr').querySelector('.contract-line-total').textContent = tien(Number(state.items[index].soLuong) * Number(state.items[index].donGia));
      capNhatTongTien();
      capNhatXemTruoc();
    }));
    capNhatTongTien();
  }

  window.xoaDongTaiLieu = function (index) {
    state.items.splice(index, 1);
    veDongSanPham();
  };

  function capNhatTongTien() {
    const total = tongTienHienTai();
    const el = document.getElementById('contractTotal');
    const wordsEl = document.getElementById('contractTotalWords');
    if (el) el.textContent = tien(total);
    if (wordsEl) wordsEl.textContent = `Bằng chữ: ${docSoTienBangChu(total)}`;
    return total;
  }

  function bangSanPhamHtml() {
    const rows = state.items.length ? state.items.map((item, index) => `<tr>
      <td>${index + 1}</td>
      <td>${esc(item.ten)}${(item.ncc || item.thoiHan) ? `<small>${[item.ncc ? `NCC: ${esc(item.ncc)}` : '', item.thoiHan ? `Thời hạn: ${esc(item.thoiHan)}` : ''].filter(Boolean).join(' · ')}</small>` : ''}</td>
      <td>${Number(item.soLuong || 0)}</td>
      <td>${esc(item.donViTinh)}</td>
      <td>${tien(item.donGia)}</td>
      <td>${tien(Number(item.soLuong || 0) * Number(item.donGia || 0))}</td>
    </tr>`).join('') : '<tr><td colspan="6">Chưa có sản phẩm/dịch vụ.</td></tr>';
    return `<table class="hd-table"><thead><tr><th>STT</th><th>Sản phẩm / dịch vụ</th><th>SL</th><th>ĐVT</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function renderNoiDungChoPhieu(templateObj) {
    if (!templateObj) return '<div class="contract-paper-empty">Không tìm thấy nội dung mẫu.</div>';
    if (state.customContents[templateObj._id]) {
      return state.customContents[templateObj._id];
    }
    const detail = state.templateCache[templateObj._id] || templateObj;
    const rawHtml = detail?.noiDung || '';
    if (!rawHtml) return '<div class="contract-paper-empty">Đang tải nội dung mẫu...</div>';
    const tong = tongTienHienTai();
    const values = {
      ...state.fields,
      maDoanhNghiep: state.fields.mst || state.fields.maDoanhNghiep || '',
      ngayHetHieuLucCks: ngaySo(state.fields.ngayHetHieuLucCks, true),
      ncc: state.selectedNcc && state.selectedNcc !== CHUNG_KEY ? state.selectedNcc : (templateObj.ncc || ''),
      ngayText: ngayText(state.fields.ngayLap),
      ngayHopDong: ngaySo(state.fields.ngayLap),
      bangSanPham: bangSanPhamHtml(),
      tongTien: tien(tong),
      tongTienChu: docSoTienBangChu(tong)
    };
    return rawHtml.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
      if (values[key] === undefined) return `{{${key}}}`;
      return key === 'bangSanPham' ? values[key] : esc(values[key]);
    });
  }

  function veThanhTabXemTruoc() {
    const tabsEl = document.getElementById('contractPreviewTabs');
    const inlineBar = document.getElementById('contractInlineEditBar');
    if (!tabsEl) return;
    const selected = layMauDaChon();
    if (!selected.length) {
      tabsEl.innerHTML = '';
      if (inlineBar) inlineBar.hidden = true;
      return;
    }
    const tabs = [];
    if (selected.length > 1) {
      tabs.push(`<button type="button" class="${state.activePreviewId === 'ALL' ? 'active' : ''}" onclick="chonTabXemTruoc('ALL')"><i class="fa-solid fa-layer-group"></i> Xem cả bộ (${selected.length} phiếu)</button>`);
    }
    selected.forEach((tpl, idx) => {
      const hasCustom = Boolean(state.customContents[tpl._id]);
      tabs.push(`<button type="button" class="${state.activePreviewId === tpl._id ? 'active' : ''}" onclick="chonTabXemTruoc('${tpl._id}')">${idx + 1}. ${esc(tpl.nhomPhieu || tpl.ten)}${hasCustom ? ' *' : ''}</button>`);
    });
    tabsEl.innerHTML = tabs.join('');

    if (inlineBar) {
      if (state.activePreviewId !== 'ALL') {
        const isEdited = Boolean(state.customContents[state.activePreviewId]);
        inlineBar.hidden = false;
        inlineBar.innerHTML = `
          <span><i class="fa-solid fa-wand-magic-sparkles"></i> ${state.editingSinglePreview ? 'Đang bật sửa trực tiếp trên phiếu này (chỉ áp dụng cho bộ hồ sơ hiện tại).' : 'Muốn sửa câu chữ riêng cho khách hàng này?'}</span>
          <div>
            <button type="button" class="contract-btn contract-btn-sm ${state.editingSinglePreview ? 'contract-btn-primary' : 'contract-btn-white'}" onclick="batTatSuaNhanhPhieu()">${state.editingSinglePreview ? '<i class="fa-solid fa-check"></i> Xong' : '<i class="fa-solid fa-pen-nib"></i> Chỉnh nhanh phiếu này'}</button>
            ${isEdited ? `<button type="button" class="contract-btn contract-btn-sm contract-btn-danger" onclick="datLaiPhieuTheoMau('${state.activePreviewId}')"><i class="fa-solid fa-rotate-left"></i> Đặt lại theo mẫu</button>` : ''}
          </div>`;
      } else {
        inlineBar.hidden = true;
      }
    }
  }

  window.chonTabXemTruoc = function (id) {
    state.activePreviewId = id;
    state.editingSinglePreview = false;
    veThanhTabXemTruoc();
    capNhatXemTruoc();
  };

  window.batTatSuaNhanhPhieu = function () {
    if (state.activePreviewId === 'ALL') return;
    state.editingSinglePreview = !state.editingSinglePreview;
    veThanhTabXemTruoc();
    capNhatXemTruoc();
    if (state.editingSinglePreview) {
      document.querySelector('#contractPreviewContainer .contract-paper')?.focus();
    }
  };

  window.datLaiPhieuTheoMau = function (id) {
    delete state.customContents[id];
    state.editingSinglePreview = false;
    veThanhTabXemTruoc();
    capNhatXemTruoc();
    veTrang();
  };

  function chuanHoaCheckboxTrongDom(rootEl) {
    if (!rootEl) return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      if (current.parentElement?.closest('.docx-checkbox')) continue;
      if (/[☐□☑☒]/.test(current.nodeValue || '')) nodes.push(current);
    }
    nodes.forEach(textNode => {
      const parts = String(textNode.nodeValue || '').split(/([☐□☑☒])/);
      if (parts.length <= 1) return;
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        if (!part) return;
        if (/^[☐□☑☒]$/.test(part)) {
          const checked = part === '☑' || part === '☒';
          const span = document.createElement('span');
          span.className = 'docx-checkbox';
          span.setAttribute('data-checked', checked ? '1' : '0');
          span.title = 'Bấm để đánh dấu / bỏ chọn';
          span.textContent = checked ? '☑' : '☐';
          frag.appendChild(span);
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      });
      textNode.replaceWith(frag);
    });
    rootEl.querySelectorAll('.docx-checkbox').forEach(cb => {
      if (!cb.title) cb.title = 'Bấm để đánh dấu / bỏ chọn';
    });
  }

  function doiTrangThaiCheckbox(cb) {
    const isChecked = cb.getAttribute('data-checked') === '1' || cb.textContent.trim() === '☑' || cb.textContent.trim() === '☒';
    const next = !isChecked;
    cb.setAttribute('data-checked', next ? '1' : '0');
    cb.textContent = next ? '☑' : '☐';
  }

  function capNhatXemTruoc() {
    const container = document.getElementById('contractPreviewContainer');
    if (!container) return;
    const selected = layMauDaChon();
    if (!selected.length) {
      container.innerHTML = `<div class="contract-paper"><div class="contract-paper-empty">${esc(modeConfig().emptyPreview)}</div></div>`;
      return;
    }
    const listToShow = state.activePreviewId === 'ALL'
      ? selected
      : selected.filter(t => t._id === state.activePreviewId);
    const editable = state.activePreviewId !== 'ALL' && state.editingSinglePreview;

    container.innerHTML = listToShow.map((tpl, idx) => `
      <div class="contract-paper-wrap">
        ${listToShow.length > 1 ? `<div class="contract-paper-badge">Phiếu ${idx + 1}/${listToShow.length} · ${esc(tpl.ten)}</div>` : ''}
        <article class="contract-paper ${editable ? 'is-inline-editing' : ''}" data-template-id="${tpl._id}" ${editable ? 'contenteditable="true" spellcheck="false"' : ''}>${renderNoiDungChoPhieu(tpl)}</article>
      </div>`).join('');

    container.querySelectorAll('.contract-paper').forEach(paper => chuanHoaCheckboxTrongDom(paper));

    if (!container.dataset.checkboxBound) {
      container.dataset.checkboxBound = '1';
      container.addEventListener('click', event => {
        const cb = event.target.closest('.docx-checkbox');
        if (!cb) return;
        const paper = cb.closest('.contract-paper');
        const tplId = paper?.dataset?.templateId;
        if (!paper || !tplId) return;
        event.preventDefault();
        doiTrangThaiCheckbox(cb);
        state.customContents[tplId] = paper.innerHTML;
      });
    }

    if (editable) {
      const paper = container.querySelector('.contract-paper');
      paper?.addEventListener('input', () => {
        state.customContents[state.activePreviewId] = paper.innerHTML;
      });
    }
  }

  window.timKhachTaiLieu = function (q) {
    clearTimeout(customerTimer);
    const suggestions = document.getElementById('contractCustomerSuggestions');
    if (suggestions) suggestions.hidden = !q.trim();
    if (!q.trim()) return;
    const seq = ++customerReqSeq;
    customerTimer = setTimeout(async () => {
      try {
        const result = await api(`/api/contracts/customers?q=${encodeURIComponent(q.trim())}`);
        if (seq !== customerReqSeq) return;
        state.customerResults = result.data || [];
        suggestions.innerHTML = state.customerResults.length
          ? state.customerResults.map((item, idx) => `<button type="button" onclick="chonKhachTaiLieu(${idx})"><b>${esc(item.company || item.name)}</b><span>${esc(item.name || '')} · ${esc(item.mst || item.phone || '')}</span></button>`).join('')
          : '<div class="contract-suggestion-empty">Không tìm thấy khách hàng.</div>';
      } catch (error) {
        if (seq !== customerReqSeq) return;
        suggestions.innerHTML = `<div class="contract-suggestion-empty">${esc(error.message)}</div>`;
      }
    }, 350);
  };

  window.chonKhachTaiLieu = function (idx) {
    const item = state.customerResults[idx];
    if (!item) return;
    Object.assign(state.fields, {
      khachHang: item.name || '',
      congTy: item.company || item.name || '',
      mst: item.mst || '',
      diaChi: item.deliveryAddress || '',
      dienThoai: item.phone || '',
      email: item.email || '',
      soTaiKhoan: item.bankAccount || state.fields.soTaiKhoan,
      maDoanhNghiep: item.mst || state.fields.maDoanhNghiep,
      taiKhoanQuanTri: item.mst || state.fields.taiKhoanQuanTri
    });
    const sug = document.getElementById('contractCustomerSuggestions');
    if (sug) sug.hidden = true;
    veTrang();
  };

  window.goiYSanPhamTheoNcc = async function () {
    const suggestions = document.getElementById('contractProductSuggestions');
    if (!suggestions) return;
    suggestions.hidden = false;
    suggestions.innerHTML = '<div class="contract-suggestion-empty">Đang tải sản phẩm của NCC...</div>';
    const seq = ++productReqSeq;
    try {
      const result = await api(`/api/contracts/products?ncc=${encodeURIComponent(state.selectedNcc)}`);
      if (seq !== productReqSeq) return;
      hienThiGoiYSanPham(result.data || [], suggestions);
    } catch (error) {
      if (seq !== productReqSeq) return;
      suggestions.innerHTML = `<div class="contract-suggestion-empty">${esc(error.message)}</div>`;
    }
  };

  function hienThiGoiYSanPham(list, suggestions) {
    state.productResults = list.map(item => {
      const ten = item['TÊN SẢN PHẨM'] || item['Tên Sản Phẩm'] || item['Gói '] || item.Gói || 'Sản phẩm';
      const gia = Number(item['GIÁ SAU THUẾ'] ?? item['SAU THUẾ'] ?? item['Giá Sau Thuế'] ?? item['Gia Sau Thue'] ?? item['GIÁ'] ?? item['Giá'] ?? 0);
      const thoiHan = item['THỜI HẠN'] || item['Thời Hạn'] || '';
      const dvt = item['ĐVT'] || item['Đơn Vị Tính'] || 'Gói';
      return { ten, ncc: item.NCC || '', gia, thoiHan, dvt };
    });
    suggestions.innerHTML = state.productResults.length
      ? state.productResults.map((item, idx) => `<button type="button" onclick="chonSanPhamTaiLieu(${idx})"><b>${esc(item.ten)}</b><span>${esc(item.ncc || 'NCC')}${item.thoiHan ? ` · ${esc(item.thoiHan)}` : ''} · ${tien(item.gia)}</span></button>`).join('')
      : '<div class="contract-suggestion-empty">Không tìm thấy sản phẩm phù hợp.</div>';
  }

  window.timSanPhamTaiLieu = function (q) {
    clearTimeout(productTimer);
    const suggestions = document.getElementById('contractProductSuggestions');
    if (!suggestions) return;
    suggestions.hidden = q.trim().length < 2;
    if (q.trim().length < 2) return;
    const seq = ++productReqSeq;
    productTimer = setTimeout(async () => {
      try {
        const result = await api(`/api/contracts/products?q=${encodeURIComponent(q.trim())}`);
        if (seq !== productReqSeq) return;
        hienThiGoiYSanPham(result.data || [], suggestions);
      } catch (error) {
        if (seq !== productReqSeq) return;
        suggestions.innerHTML = `<div class="contract-suggestion-empty">${esc(error.message)}</div>`;
      }
    }, 350);
  };

  window.chonSanPhamTaiLieu = function (idx) {
    const item = state.productResults[idx];
    if (!item) return;
    state.items.push({
      ten: item.ten,
      ncc: item.ncc,
      thoiHan: item.thoiHan || '',
      soLuong: 1,
      donViTinh: item.dvt || 'Gói',
      donGia: Number(item.gia || 0)
    });
    const input = document.getElementById('contractProductSearch');
    const sug = document.getElementById('contractProductSuggestions');
    if (input) input.value = '';
    if (sug) sug.hidden = true;
    veDongSanPham();
  };

  function chuanBiDuLieuLuuHoSo(dinhDangXuat = 'CHUA_XUAT') {
    const selected = layMauDaChon();
    return {
      loai: state.pageMode,
      soTaiLieu: state.fields.soTaiLieu,
      ncc: state.selectedNcc === CHUNG_KEY ? '' : state.selectedNcc,
      thongTinCongTy: { ...state.fields },
      thongTinHaiQuan: {
        maDoanhNghiep: state.fields.mst || state.fields.maDoanhNghiep || '',
        tenDangNhapHaiQuan: state.fields.tenDangNhapHaiQuan || '',
        matKhauHaiQuan: state.fields.matKhauHaiQuan || '',
        dinhDanhMayTram: state.fields.dinhDanhMayTram || '',
        khoaTruyCapMayTram: state.fields.khoaTruyCapMayTram || '',
        taiKhoanQuanTri: state.fields.taiKhoanQuanTri || '',
        matKhauQuanTri: state.fields.matKhauQuanTri || '',
        soSerialCks: state.fields.soSerialCks || '',
        ngayHetHieuLucCks: state.fields.ngayHetHieuLucCks || ''
      },
      sanPham: state.pageMode === 'PHIEU_HAI_QUAN' ? [] : state.items.map(item => ({
        ten: item.ten,
        ncc: item.ncc,
        thoiHan: item.thoiHan || '',
        soLuong: Number(item.soLuong || 0),
        donViTinh: item.donViTinh || 'Gói',
        donGia: Number(item.donGia || 0)
      })),
      danhSachPhieu: selected.map(tpl => ({
        mauId: tpl._id,
        tenMau: tpl.ten,
        loai: tpl.loai,
        nhomPhieu: tpl.nhomPhieu || 'Hợp đồng',
        noiDungTuyChinh: state.customContents[tpl._id] || '',
        noiDungDaDien: renderNoiDungChoPhieu(tpl)
      })),
      dinhDangXuatCuoi: dinhDangXuat
    };
  }

  window.luuHoSoBayNgay = async function (showMessage = true, dinhDangXuat = 'CHUA_XUAT') {
    if (!canManage()) return null;
    const selected = layMauDaChon();
    if (!selected.length) {
      if (showMessage) notify('Vui lòng chọn ít nhất 1 phiếu hợp đồng để lưu.', 'Chưa chọn phiếu');
      return null;
    }
    try {
      const payload = chuanBiDuLieuLuuHoSo(dinhDangXuat);
      const isUpdate = Boolean(state.editingArchiveId);
      const result = await api(isUpdate ? `/api/contracts/archives/${state.editingArchiveId}` : '/api/contracts/archives', {
        method: isUpdate ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      state.editingArchiveId = result.data._id;
      state.editingArchiveMeta = result.data;
      if (!isUpdate) state.archives.total += 1;
      if (showMessage) {
        const laHaiQuan = result.data?.loai === 'PHIEU_HAI_QUAN' || state.pageMode === 'PHIEU_HAI_QUAN';
        notify(
          laHaiQuan
            ? `Đã lưu phiếu Hải Quan ${result.data.maHoSo} vào Kho lưu trữ vĩnh viễn.`
            : `Đã lưu hồ sơ ${result.data.maHoSo} vào Kho 7 ngày.`,
          'Lưu thành công'
        );
        veTrang();
      }
      return result.data;
    } catch (error) {
      if (showMessage) notify(error.message, 'Không thể lưu hồ sơ');
      return null;
    }
  };

  window.taoHoSoMoi = function () {
    state.editingArchiveId = null;
    state.editingArchiveMeta = null;
    state.customContents = {};
    state.editingSinglePreview = false;
    state.fields.soTaiLieu = `${modeConfig().docPrefix}-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`;
    veTrang();
  };

  window.xoaThongTinHoSo = function () {
    if (!window.confirm('Xóa toàn bộ thông tin đang nhập trên biểu mẫu?')) return;
    state.editingArchiveId = null;
    state.editingArchiveMeta = null;
    state.customContents = {};
    state.editingSinglePreview = false;
    state.items = [];
    Object.assign(state.fields, {
      soTaiLieu: `${modeConfig().docPrefix}-${new Date().getFullYear()}-001`,
      ngayLap: new Date().toISOString().slice(0, 10),
      khachHang: '',
      chucVu: 'Giám đốc',
      cccd: '',
      congTy: '',
      mst: '',
      diaChi: '',
      dienThoai: '',
      email: '',
      soTaiKhoan: '',
      nganHang: '',
      noiDung: '',
      nguoiLap: currentUser?.employee?.name || currentUser?.username || '',
      maDoanhNghiep: '',
      tenDangNhapHaiQuan: '',
      matKhauHaiQuan: '',
      dinhDanhMayTram: '',
      khoaTruyCapMayTram: '',
      taiKhoanQuanTri: '',
      matKhauQuanTri: '',
      soSerialCks: '',
      ngayHetHieuLucCks: ''
    });
    veTrang();
    notify('Đã xóa toàn bộ thông tin đang nhập.', 'Xóa thông tin');
  };

  function taiLieuHtmlNhieuPhieu(papersHtmlList, title = 'BoHoSo') {
    const pages = papersHtmlList.map((html, idx) => `${idx > 0 ? '<div class="contract-page-break" style="page-break-before:always"></div>' : ''}<div class="contract-paper">${html}</div>`).join('');
    return `<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" lang="vi"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${window.CONTRACT_EXPORT_CSS || ''}</style></head><body>${pages}</body></html>`;
  }

  function chuanHoaHtmlChoWord(rawHtml) {
    const root = document.createElement('div');
    root.innerHTML = String(rawHtml || '');

    root.querySelectorAll('.hd-head').forEach(head => {
      const children = [...head.children];
      const brandEl = head.querySelector('.hd-brand');
      const isQuoteHead = head.classList.contains('quote');
      const bgCss = isQuoteHead ? 'background-color:#f2f8f7;' : '';
      const table = document.createElement('table');
      table.setAttribute('width', '100%');
      table.setAttribute('border', '0');
      table.setAttribute('cellspacing', '0');
      table.setAttribute('cellpadding', '6');
      table.setAttribute('style', `width:100%;border-collapse:collapse;border:0;border-bottom:2pt solid #0f766e;mso-border-bottom-alt:solid #0f766e 1.5pt;margin:0 0 10pt 0;${bgCss}`);
      const tr = document.createElement('tr');

      if (brandEl && children.length >= 2) {
        const rightWrap = document.createElement('div');
        children.filter(el => el !== brandEl).forEach(el => rightWrap.appendChild(el.cloneNode(true)));
        rightWrap.querySelectorAll('h1').forEach(h1 => {
          h1.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:15pt;font-weight:bold;color:#0f172a;margin:0;text-align:center;");
        });
        rightWrap.querySelectorAll('p').forEach(p => {
          p.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:11pt;color:#475569;margin:3pt 0 0 0;text-align:center;");
        });

        const tdLeft = document.createElement('td');
        tdLeft.setAttribute('width', '24%');
        tdLeft.setAttribute('valign', 'middle');
        tdLeft.setAttribute('align', 'left');
        tdLeft.setAttribute('style', "width:24%;border:0;border-bottom:2pt solid #0f766e;mso-border-bottom-alt:solid #0f766e 1.5pt;padding:6pt 6pt 8pt 0;vertical-align:middle;text-align:left;font-family:'Times New Roman',Times,serif;font-size:12.5pt;font-weight:bold;color:#0f766e;");
        tdLeft.innerHTML = brandEl.innerHTML;

        const tdRight = document.createElement('td');
        tdRight.setAttribute('width', '76%');
        tdRight.setAttribute('valign', 'middle');
        tdRight.setAttribute('align', 'center');
        tdRight.setAttribute('style', "width:76%;border:0;border-bottom:2pt solid #0f766e;mso-border-bottom-alt:solid #0f766e 1.5pt;padding:6pt 0 8pt 6pt;vertical-align:middle;text-align:center;");
        tdRight.innerHTML = rightWrap.innerHTML;

        tr.appendChild(tdLeft);
        tr.appendChild(tdRight);
      } else {
        const clone = head.cloneNode(true);
        clone.querySelectorAll('h1').forEach(h1 => {
          h1.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:15pt;font-weight:bold;color:#0f172a;margin:0;text-align:center;");
        });
        clone.querySelectorAll('p').forEach(p => {
          p.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:11pt;color:#475569;margin:3pt 0 0 0;text-align:center;");
        });
        const td = document.createElement('td');
        td.setAttribute('width', '100%');
        td.setAttribute('align', 'center');
        td.setAttribute('style', "width:100%;border:0;border-bottom:2pt solid #0f766e;mso-border-bottom-alt:solid #0f766e 1.5pt;padding:6pt 0 8pt 0;text-align:center;");
        td.innerHTML = clone.innerHTML;
        tr.appendChild(td);
      }

      table.appendChild(tr);
      head.replaceWith(table);
    });

    root.querySelectorAll('.hd-box').forEach(box => {
      const boxClone = box.cloneNode(true);
      boxClone.querySelectorAll('h2').forEach(h2 => {
        h2.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:12pt;font-weight:bold;color:#0f766e;margin:0 0 5pt 0;");
      });
      boxClone.querySelectorAll('p').forEach(p => {
        p.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:11.5pt;line-height:1.45;color:#172033;margin:2.5pt 0;");
      });
      const table = document.createElement('table');
      table.setAttribute('width', '100%');
      table.setAttribute('border', '1');
      table.setAttribute('cellspacing', '0');
      table.setAttribute('cellpadding', '8');
      table.setAttribute('style', 'width:100%;border-collapse:collapse;border:1pt solid #cbd5e1;mso-border-alt:solid #cbd5e1 .75pt;margin:8pt 0;background-color:#ffffff;');
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.setAttribute('style', "border:1pt solid #cbd5e1;mso-border-alt:solid #cbd5e1 .75pt;padding:8pt 10pt;background-color:#ffffff;font-family:'Times New Roman',Times,serif;font-size:11.5pt;line-height:1.45;color:#172033;");
      td.innerHTML = boxClone.innerHTML;
      tr.appendChild(td);
      table.appendChild(tr);
      box.replaceWith(table);
    });

    root.querySelectorAll('table.hd-customs-table').forEach(table => {
      table.setAttribute('width', '100%');
      table.setAttribute('border', '1');
      table.setAttribute('cellspacing', '0');
      table.setAttribute('cellpadding', '6');
      table.setAttribute('style', 'width:100%;border-collapse:collapse;border:1pt solid #1e293b;mso-border-alt:solid #1e293b .75pt;margin:8pt 0;table-layout:fixed;');
      const colWidths = ['19%', '16%', '16%', '18%', '31%'];
      table.querySelectorAll('tr').forEach((tr, rowIdx) => {
        const cells = [...tr.children].filter(el => el.tagName === 'TH' || el.tagName === 'TD');
        cells.forEach((cell, colIdx) => {
          const isTh = cell.tagName === 'TH';
          const isLabel = cell.classList.contains('hd-customs-label');
          const colspan = Number(cell.getAttribute('colspan') || 1);
          cell.setAttribute('align', 'center');
          cell.setAttribute('valign', 'middle');
          let widthCss = '';
          if (colspan === 1 && cells.length === 5 && colWidths[colIdx]) {
            cell.setAttribute('width', colWidths[colIdx]);
            widthCss = `width:${colWidths[colIdx]};`;
          } else if (colspan > 1) {
            cell.setAttribute('width', '81%');
            widthCss = 'width:81%;';
          }
          const bgCss = isTh ? 'background-color:#f1f5f9;' : 'background-color:#ffffff;';
          const weightCss = isTh ? 'font-weight:bold;' : (isLabel ? 'font-weight:normal;' : (rowIdx > 0 && colspan > 1 ? 'font-weight:bold;word-break:break-all;' : ''));
          cell.setAttribute(
            'style',
            `${widthCss}${bgCss}${weightCss}border:1pt solid #1e293b;mso-border-alt:solid #1e293b .75pt;padding:6pt 5pt;text-align:center;vertical-align:middle;font-family:'Times New Roman',Times,serif;font-size:10.5pt;line-height:1.35;color:#0f172a;`
          );
          cell.querySelectorAll('p').forEach(p => {
            p.setAttribute('style', "margin:0;text-align:center;font-family:'Times New Roman',Times,serif;font-size:10.5pt;line-height:1.35;");
          });
        });
      });
    });

    root.querySelectorAll('table.hd-table:not(.hd-customs-table)').forEach(table => {
      table.setAttribute('width', '100%');
      table.setAttribute('border', '1');
      table.setAttribute('cellspacing', '0');
      table.setAttribute('cellpadding', '5');
      table.setAttribute('style', 'width:100%;border-collapse:collapse;border:1pt solid #94a3b8;mso-border-alt:solid #94a3b8 .5pt;margin:8pt 0;');
      table.querySelectorAll('th, td').forEach(cell => {
        const isTh = cell.tagName === 'TH';
        cell.setAttribute(
          'style',
          `${isTh ? 'background-color:#edf5f4;font-weight:bold;' : 'background-color:#ffffff;'}border:1pt solid #94a3b8;mso-border-alt:solid #94a3b8 .5pt;padding:5pt 6pt;font-family:'Times New Roman',Times,serif;font-size:10.5pt;line-height:1.35;text-align:left;color:#172033;`
        );
      });
    });

    root.querySelectorAll('.hd-total').forEach(el => {
      el.setAttribute('style', "text-align:right;font-weight:bold;font-size:13pt;padding:6pt 0;border-top:1.5pt solid #0f766e;margin:8pt 0 4pt 0;font-family:'Times New Roman',Times,serif;color:#0f172a;");
    });

    root.querySelectorAll('.hd-sign').forEach(sign => {
      const cols = [...sign.children];
      const table = document.createElement('table');
      table.setAttribute('width', '100%');
      table.setAttribute('border', '0');
      table.setAttribute('cellspacing', '0');
      table.setAttribute('cellpadding', '4');
      table.setAttribute('style', 'width:100%;border-collapse:collapse;border:0;margin-top:24pt;');
      const tr = document.createElement('tr');
      const pct = cols.length > 0 ? `${Math.floor(100 / cols.length)}%` : '50%';
      cols.forEach(col => {
        const bEl = col.querySelector('b');
        const spEl = col.querySelector('span');
        const td = document.createElement('td');
        td.setAttribute('width', pct);
        td.setAttribute('align', 'center');
        td.setAttribute('valign', 'top');
        td.setAttribute('style', `width:${pct};border:0;padding:4pt 8pt;text-align:center;vertical-align:top;font-family:'Times New Roman',Times,serif;font-size:11.5pt;`);
        if (bEl || spEl) {
          const titleHtml = bEl ? `<p style="margin:0;text-align:center;font-family:'Times New Roman',Times,serif;font-size:11.5pt;font-weight:bold;color:#0f172a;">${bEl.innerHTML}</p>` : '';
          const subHtml = spEl ? `<p style="margin:4pt 0 0 0;text-align:center;font-family:'Times New Roman',Times,serif;font-size:11pt;font-weight:normal;font-style:italic;color:#334155;">${spEl.innerHTML}</p>` : '';
          td.innerHTML = `${titleHtml}${subHtml}<p style="margin:0;line-height:46pt;">&nbsp;</p>`;
        } else {
          td.innerHTML = `${col.innerHTML}<p style="margin:0;line-height:46pt;">&nbsp;</p>`;
        }
        tr.appendChild(td);
      });
      table.appendChild(tr);
      sign.replaceWith(table);
    });

    root.querySelectorAll(':scope > h2').forEach(h2 => {
      h2.setAttribute('style', "font-family:'Times New Roman',Times,serif;font-size:12.5pt;font-weight:bold;color:#0f766e;margin:12pt 0 5pt 0;");
    });
    root.querySelectorAll(':scope > p').forEach(p => {
      const txt = p.textContent.trim();
      const alignCss = /^Ghi chú:/i.test(txt) ? 'text-align:justify;' : '';
      p.setAttribute('style', `font-family:'Times New Roman',Times,serif;font-size:11.5pt;line-height:1.45;color:#172033;margin:4pt 0;${alignCss}`);
    });

    return root.innerHTML;
  }

  function taiLieuWordNhieuPhieu(papersHtmlList, title = 'BoHoSo') {
    const pages = papersHtmlList.map((html, idx) => {
      const pageBreak = idx > 0 ? '<br clear="all" style="page-break-before:always;mso-break-type:page-break">' : '';
      return `${pageBreak}<div class="WordPage">${chuanHoaHtmlChoWord(html)}</div>`;
    }).join('');
    return `<!doctype html>
<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns:m="http://schemas.microsoft.com/office/2004/12/omml" xmlns="http://www.w3.org/TR/REC-html40" lang="vi">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<!--[if gte mso 9]><xml>
<w:WordDocument>
<w:View>Print</w:View>
<w:Zoom>100</w:Zoom>
<w:DoNotOptimizeForBrowser/>
</w:WordDocument>
</xml><![endif]-->
<style>
@page WordSection1 { size: 210mm 297mm; margin: 15mm 16mm 15mm 16mm; mso-header-margin: 10mm; mso-footer-margin: 10mm; mso-paper-source: 0; }
div.WordSection1 { page: WordSection1; }
body { font-family: "Times New Roman", Times, serif; color: #172033; margin: 0; font-size: 12pt; line-height: 1.45; }
table { border-collapse: collapse; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
p { margin: 3pt 0; font-family: "Times New Roman", Times, serif; }
</style>
</head>
<body><div class="WordSection1">${pages}</div></body>
</html>`;
  }

  window.xuatWordBoHoSo = async function () {
    const selected = layMauDaChon();
    if (!selected.length) return notify('Vui lòng chọn ít nhất 1 phiếu hợp đồng để xuất Word.', 'Chưa chọn phiếu');
    await napNoiDungChoCacPhieuDaChon();
    const htmlList = selected.map(tpl => renderNoiDungChoPhieu(tpl));
    const content = taiLieuWordNhieuPhieu(htmlList, state.fields.soTaiLieu);
    const blob = new Blob(['\ufeff', content], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeFileName()}.doc`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (state.autoSaveOnExport && canManage()) {
      await luuHoSoBayNgay(false, 'WORD');
      veTrang();
    } else if (state.editingArchiveId) {
      api(`/api/contracts/archives/${state.editingArchiveId}/export-log`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dinhDang: 'WORD' })
      }).catch(() => {});
    }
    notify(`Đã xuất bộ hồ sơ Word (${selected.length} phiếu).`, 'Xuất Word thành công');
  };

  async function renderVaTaiPdfTuDanhSachHtml(htmlList, fileName) {
    if (!window.html2canvas) await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
    await ensureJsPDF();

    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1;pointer-events:none;';
    document.body.appendChild(host);

    try {
      const pdf = new window.jspdf.jsPDF('p', 'mm', 'a4');
      const width = 190;
      const pageHeight = 277;
      let firstPage = true;

      for (const html of htmlList) {
        host.innerHTML = `<div class="contract-paper" style="box-shadow:none;margin:0">${html}</div>`;
        const paper = host.firstElementChild;
        const canvas = await window.html2canvas(paper, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
        const imageHeight = canvas.height * width / canvas.width;
        const image = canvas.toDataURL('image/jpeg', 0.94);

        let heightLeft = imageHeight;
        let position = 10;
        if (!firstPage) pdf.addPage();
        firstPage = false;
        pdf.addImage(image, 'JPEG', 10, position, width, imageHeight);
        heightLeft -= pageHeight;
        while (heightLeft > 2) {
          position = 10 - (imageHeight - heightLeft);
          pdf.addPage();
          pdf.addImage(image, 'JPEG', 10, position, width, imageHeight);
          heightLeft -= pageHeight;
        }
      }
      pdf.save(`${fileName}.pdf`);
    } finally {
      host.remove();
    }
  }

  window.xuatPdfBoHoSo = async function () {
    const selected = layMauDaChon();
    if (!selected.length) return notify('Vui lòng chọn ít nhất 1 phiếu hợp đồng để xuất PDF.', 'Chưa chọn phiếu');
    try {
      notify(`Đang tạo bộ hồ sơ PDF (${selected.length} phiếu)...`, 'Xuất PDF');
      await napNoiDungChoCacPhieuDaChon();
      const htmlList = selected.map(tpl => renderNoiDungChoPhieu(tpl));
      await renderVaTaiPdfTuDanhSachHtml(htmlList, safeFileName());
      if (state.autoSaveOnExport && canManage()) {
        await luuHoSoBayNgay(false, 'PDF');
        veTrang();
      } else if (state.editingArchiveId) {
        api(`/api/contracts/archives/${state.editingArchiveId}/export-log`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dinhDang: 'PDF' })
        }).catch(() => {});
      }
      notify(`Đã xuất PDF hoàn thiện (${selected.length} phiếu).`, 'Hoàn tất');
    } catch (error) {
      notify(error.message, 'Không thể xuất PDF');
    }
  };

  window.inBoHoSoSắcNet = async function () {
    const selected = layMauDaChon();
    if (!selected.length) return notify('Vui lòng chọn ít nhất 1 phiếu hợp đồng để in.', 'Chưa chọn phiếu');
    await napNoiDungChoCacPhieuDaChon();
    const htmlList = selected.map(tpl => renderNoiDungChoPhieu(tpl));
    const iframe = document.createElement('iframe');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(taiLieuHtmlNhieuPhieu(htmlList, state.fields.soTaiLieu));
    doc.close();
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => iframe.remove(), 2000);
    }, 300);
  };

  // ==================== KHO HỒ SƠ 7 NGÀY ====================
  function veKhoLuuTruHtml() {
    const { items, page, limit, total, totalPages, q, ncc, loading, error } = state.archives;
    const isCustoms = state.pageMode === 'PHIEU_HAI_QUAN';
    return `
      <section class="contract-archive-panel">
        <div class="contract-archive-toolbar">
          ${veBoChonLoaiHopDongHtml()}
          <div class="contract-search-wrap" style="flex:1;min-width:220px">
            <i class="fa-solid fa-magnifying-glass"></i>
            <input id="archiveSearchInput" value="${esc(q)}" placeholder="Tìm mã hồ sơ, số HĐ, tên công ty, MST..." oninput="timKhoLuuTru(this.value)">
          </div>
          ${isCustoms ? '' : `<select class="contract-archive-select" onchange="locNccKhoLuuTru(this.value)">
            <option value="">Tất cả NCC</option>
            ${state.nccs.filter(x => x.ncc).map(x => `<option value="${esc(x.ncc)}" ${ncc === x.ncc ? 'selected' : ''}>${esc(x.ncc)}</option>`).join('')}
          </select>`}
          <select class="contract-archive-select" onchange="doiLimitKhoLuuTru(this.value)">
            <option value="20" ${limit === 20 ? 'selected' : ''}>20 / trang</option>
            <option value="50" ${limit === 50 ? 'selected' : ''}>50 / trang</option>
            <option value="100" ${limit === 100 ? 'selected' : ''}>100 / trang</option>
          </select>
          <button type="button" class="contract-btn contract-btn-white" onclick="taiKhoLuuTru(${page})"><i class="fa-solid fa-rotate"></i> Làm mới</button>
        </div>

        <div class="contract-archive-note">
          <i class="fa-solid fa-circle-info"></i>
          <span>${isCustoms
            ? 'Phiếu Hải Quan được lưu trữ <b>vĩnh viễn (không xóa)</b>. Anh có thể mở lại để tra cứu, chỉnh sửa hoặc xuất lại PDF/Word bất cứ lúc nào.'
            : 'Hồ sơ được lưu trữ tự động trong <b>7 ngày</b> kể từ lần lưu/cập nhật gần nhất. Anh có thể mở lại để chỉnh sửa hoặc xuất lại PDF/Word bất cứ lúc nào trong thời gian này.'}</span>
        </div>

        ${loading ? '<div class="contract-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải kho hồ sơ...</div>'
          : error ? `<div class="contract-empty error"><i class="fa-solid fa-circle-exclamation"></i><b>Lỗi tải kho hồ sơ</b><span>${esc(error)}</span></div>`
          : !items.length ? `<div class="contract-empty"><i class="fa-regular fa-folder-open" style="font-size:2rem"></i><b>${isCustoms ? 'Chưa có phiếu Hải Quan nào trong kho lưu trữ' : 'Chưa có hồ sơ nào trong kho 7 ngày'}</b><span>${isCustoms ? 'Khi bấm "Lưu phiếu Hải Quan" hoặc xuất PDF/Word, phiếu sẽ tự động lưu vĩnh viễn tại đây.' : 'Khi xuất PDF/Word hoặc bấm "Lưu 7 ngày", hồ sơ sẽ tự động lưu tại đây.'}</span></div>`
          : `
            <div class="contract-table-wrap">
              <table class="contract-archive-table">
                <thead>
                  <tr>
                    <th>Mã hồ sơ / Số HĐ</th>
                    <th>NCC & Bộ phiếu</th>
                    <th>Khách hàng / Công ty</th>
                    <th style="text-align:right">${isCustoms ? 'Mã DN / Hết hạn CKS' : 'Tổng giá trị'}</th>
                    <th>Thời hạn lưu</th>
                    <th>Xuất gần nhất</th>
                    <th style="text-align:right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${items.map(item => {
                    const ttl = tinhThoiGianConLai(item.hetHanLuc, item.loai);
                    const phieuList = Array.isArray(item.danhSachPhieu) ? item.danhSachPhieu : [];
                    const laHaiQuan = isCustoms || item.loai === 'PHIEU_HAI_QUAN';
                    return `<tr>
                      <td>
                        <b>${esc(item.maHoSo)}</b>
                        <div class="sub">${esc(item.soTaiLieu || 'Chưa đặt số')}</div>
                      </td>
                      <td>
                        <span class="contract-badge-ncc">${esc(item.ncc || 'Dùng chung')}</span>
                        <div class="sub">${phieuList.length} phiếu: ${esc(phieuList.map(p => p.nhomPhieu || p.tenMau).join(', '))}</div>
                      </td>
                      <td>
                        <b>${esc(item.thongTinCongTy?.congTy || 'Chưa có tên công ty')}</b>
                        <div class="sub">MST: ${esc(item.thongTinCongTy?.mst || '---')} · ${esc(item.thongTinCongTy?.khachHang || '')}</div>
                      </td>
                      <td style="text-align:right;font-weight:750">${isCustoms
                        ? `<div>${esc(item.thongTinHaiQuan?.maDoanhNghiep || item.thongTinHaiQuan?.tenDangNhapHaiQuan || '---')}</div><div class="sub">${esc(ngaySo(item.thongTinHaiQuan?.ngayHetHieuLucCks, true) || item.thongTinHaiQuan?.soSerialCks || '')}</div>`
                        : tien(item.tongTien)}</td>
                      <td><span class="contract-ttl-badge ${ttl.permanent ? 'permanent' : (ttl.urgent ? 'urgent' : '')}">${esc(ttl.text)}</span></td>
                      <td>
                        <span class="contract-export-tag">${esc(item.dinhDangXuatCuoi || 'CHUA_XUAT')}</span>
                        <div class="sub">${item.soLanXuat || 0} lần · ${esc(item.nguoiTao || '')}</div>
                      </td>
                      <td style="text-align:right;white-space:nowrap">
                        <button type="button" class="contract-btn contract-btn-sm contract-btn-white" onclick="moHoSoLuuTru('${item._id}')"><i class="fa-solid fa-pen-to-square"></i> Mở sửa</button>
                        <button type="button" class="contract-btn contract-btn-sm contract-btn-primary" onclick="xuatLaiTuKho('${item._id}','PDF')"><i class="fa-solid fa-file-pdf"></i> PDF</button>
                        <button type="button" class="contract-btn contract-btn-sm contract-btn-white" onclick="xuatLaiTuKho('${item._id}','WORD')"><i class="fa-solid fa-file-word"></i> Word</button>
                        ${canManage() && !laHaiQuan ? `<button type="button" class="contract-btn contract-btn-sm contract-btn-danger" onclick="xoaHoSoLuuTru('${item._id}')" title="Xóa hồ sơ"><i class="fa-solid fa-trash"></i></button>` : ''}
                      </td>
                    </tr>`;
                  }).join('')}
                </tbody>
              </table>
            </div>
            <div class="contract-archive-pagination">
              <span>Tổng ${total} hồ sơ · Trang ${page}/${totalPages}</span>
              <div>
                <button type="button" class="contract-btn contract-btn-sm contract-btn-white" ${page <= 1 ? 'disabled' : ''} onclick="taiKhoLuuTru(${page - 1})">Trước</button>
                <button type="button" class="contract-btn contract-btn-sm contract-btn-white" ${page >= totalPages ? 'disabled' : ''} onclick="taiKhoLuuTru(${page + 1})">Sau</button>
              </div>
            </div>
          `}
      </section>`;
  }

  window.taiKhoLuuTru = async function (page = 1) {
    state.archives.page = Math.max(1, Number(page) || 1);
    state.archives.loading = true;
    state.archives.error = '';
    if (state.activeTab === 'archives') veTrang();
    const seq = ++archiveReqSeq;
    try {
      const params = new URLSearchParams({
        loai: state.pageMode,
        page: String(state.archives.page),
        limit: String(state.archives.limit)
      });
      if (state.archives.q) params.set('q', state.archives.q);
      if (state.archives.ncc) params.set('ncc', state.archives.ncc);
      const res = await api(`/api/contracts/archives?${params.toString()}`);
      if (seq !== archiveReqSeq) return;
      state.archives.items = res.data.items || [];
      state.archives.total = Number(res.data.total || 0);
      state.archives.totalPages = Number(res.data.totalPages || 1);
    } catch (error) {
      if (seq !== archiveReqSeq) return;
      state.archives.error = error.message;
    } finally {
      if (seq === archiveReqSeq) {
        state.archives.loading = false;
        if (state.activeTab === 'archives') veTrang();
      }
    }
  };

  window.timKhoLuuTru = function (q) {
    state.archives.q = q.trim();
    clearTimeout(archiveTimer);
    archiveTimer = setTimeout(() => taiKhoLuuTru(1), 350);
  };

  window.locNccKhoLuuTru = function (ncc) {
    state.archives.ncc = ncc;
    taiKhoLuuTru(1);
  };

  window.doiLimitKhoLuuTru = function (limit) {
    state.archives.limit = Number(limit) || 20;
    taiKhoLuuTru(1);
  };

  window.moHoSoLuuTru = async function (id) {
    try {
      const res = await api(`/api/contracts/archives/${encodeURIComponent(id)}`);
      const doc = res.data;
      state.editingArchiveId = doc._id;
      state.editingArchiveMeta = doc;
      state.selectedNcc = doc.ncc || CHUNG_KEY;
      Object.assign(state.fields, {
        soTaiLieu: doc.soTaiLieu || '',
        ...(doc.thongTinCongTy || {}),
        maDoanhNghiep: doc.thongTinHaiQuan?.maDoanhNghiep || '',
        tenDangNhapHaiQuan: doc.thongTinHaiQuan?.tenDangNhapHaiQuan || '',
        matKhauHaiQuan: doc.thongTinHaiQuan?.matKhauHaiQuan || '',
        dinhDanhMayTram: doc.thongTinHaiQuan?.dinhDanhMayTram || '',
        khoaTruyCapMayTram: doc.thongTinHaiQuan?.khoaTruyCapMayTram || '',
        taiKhoanQuanTri: doc.thongTinHaiQuan?.taiKhoanQuanTri || '',
        matKhauQuanTri: doc.thongTinHaiQuan?.matKhauQuanTri || '',
        soSerialCks: doc.thongTinHaiQuan?.soSerialCks || '',
        ngayHetHieuLucCks: doc.thongTinHaiQuan?.ngayHetHieuLucCks || ''
      });
      state.items = (doc.sanPham || []).map(item => ({
        ten: item.ten || '',
        ncc: item.ncc || '',
        thoiHan: item.thoiHan || '',
        soLuong: Number(item.soLuong || 1),
        donViTinh: item.donViTinh || 'Gói',
        donGia: Number(item.donGia || 0)
      }));
      state.customContents = {};
      const ids = [];
      (doc.danhSachPhieu || []).forEach(p => {
        if (p.mauId) {
          ids.push(String(p.mauId));
          if (p.noiDungTuyChinh) state.customContents[String(p.mauId)] = p.noiDungTuyChinh;
        }
      });
      state.selectedTemplateIds = ids.length ? ids : state.selectedTemplateIds;
      state.activePreviewId = state.selectedTemplateIds.length > 1 ? 'ALL' : (state.selectedTemplateIds[0] || 'ALL');
      state.editingSinglePreview = false;
      await napNoiDungChoCacPhieuDaChon();
      state.activeTab = 'builder';
      veTrang();
      notify(`Đã mở hồ sơ ${doc.maHoSo} để chỉnh sửa.`, 'Mở hồ sơ');
    } catch (error) {
      notify(error.message, 'Không thể mở hồ sơ');
    }
  };

  window.xuatLaiTuKho = async function (id, dinhDang) {
    try {
      const res = await api(`/api/contracts/archives/${encodeURIComponent(id)}`);
      const doc = res.data;
      const htmlList = (doc.danhSachPhieu || []).map(p => p.noiDungDaDien || p.noiDungTuyChinh || '').filter(Boolean);
      if (!htmlList.length) return notify('Hồ sơ này không có nội dung phiếu để xuất.', 'Trống');
      const fileBase = `${doc.soTaiLieu || doc.maHoSo}_${doc.thongTinCongTy?.congTy || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || doc.maHoSo;
      if (dinhDang === 'WORD') {
        const content = taiLieuWordNhieuPhieu(htmlList, doc.soTaiLieu || doc.maHoSo);
        const blob = new Blob(['\ufeff', content], { type: 'application/msword;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${fileBase}.doc`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        notify(`Đang tạo lại file PDF (${htmlList.length} phiếu)...`, 'Xuất PDF');
        await renderVaTaiPdfTuDanhSachHtml(htmlList, fileBase);
      }
      await api(`/api/contracts/archives/${id}/export-log`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dinhDang })
      }).catch(() => {});
      taiKhoLuuTru(state.archives.page);
    } catch (error) {
      notify(error.message, 'Không thể xuất lại hồ sơ');
    }
  };

  window.xoaHoSoLuuTru = async function (id) {
    if (!confirm('Xóa hồ sơ lưu trữ này khỏi Kho 7 ngày?')) return;
    try {
      await api(`/api/contracts/archives/${id}`, { method: 'DELETE' });
      if (state.editingArchiveId === id) {
        state.editingArchiveId = null;
        state.editingArchiveMeta = null;
      }
      notify('Đã xóa hồ sơ khỏi kho lưu trữ.', 'Đã xóa');
      taiKhoLuuTru(state.archives.page);
    } catch (error) {
      notify(error.message, 'Không thể xóa hồ sơ');
    }
  };

  // ==================== QUẢN LÝ MẪU & NCC (FULL TRANG) ====================
  function layDanhSachNccQuanLy() {
    const map = new Map();
    state.nccs.forEach(item => {
      const key = item.ncc || CHUNG_KEY;
      map.set(key, { key, label: item.ncc || 'Dùng chung', soMau: item.soMau || 0, isChung: !item.ncc });
    });
    state.customNccs.forEach(name => {
      const clean = String(name || '').trim();
      if (!clean) return;
      const exists = [...map.values()].some(x => x.key.toUpperCase() === clean.toUpperCase());
      if (!exists) map.set(clean, { key: clean, label: clean, soMau: 0, isChung: false });
    });
    if (!map.has(CHUNG_KEY)) {
      map.set(CHUNG_KEY, { key: CHUNG_KEY, label: 'Dùng chung', soMau: 0, isChung: true });
    }
    return [...map.values()];
  }

  function layMauLocTrongKho() {
    let list = state.templates;
    if (state.mgrNccFilter === CHUNG_KEY) {
      list = list.filter(t => !t.ncc);
    } else if (state.mgrNccFilter) {
      list = list.filter(t => String(t.ncc || '').toUpperCase() === state.mgrNccFilter.toUpperCase());
    }
    const q = state.mgrSearch.trim().toLowerCase();
    if (q) {
      list = list.filter(t =>
        String(t.ten || '').toLowerCase().includes(q)
        || String(t.nhomPhieu || '').toLowerCase().includes(q)
        || String(t.ncc || '').toLowerCase().includes(q)
      );
    }
    return list;
  }

  function veQuanLyMauFullPageHtml() {
    const nccRows = layDanhSachNccQuanLy();
    const filteredTemplates = layMauLocTrongKho();
    const nccListSuggest = [...new Set([...nccRows.filter(x => !x.isChung).map(x => x.label), ...state.tatCaNccSanPham])];
    const mau = state.mgrDraftTemplate || (state.mgrEditingId ? (state.templateCache[state.mgrEditingId] || state.templates.find(t => t._id === state.mgrEditingId)) : null);
    const defaultNccForNew = state.mgrNccFilter && state.mgrNccFilter !== CHUNG_KEY ? state.mgrNccFilter : '';
    const loaiEditor = mau?.loai || state.pageMode;
    const bienMauLoc = state.bienMau.filter(v => !v.nhom || v.nhom === 'chung' || (loaiEditor === 'PHIEU_HAI_QUAN' ? v.nhom === 'hai_quan' : v.nhom === 'hop_dong'));

    return `
      <div class="contract-mgr-layout">
        <aside class="contract-mgr-sidebar">
          ${veBoChonLoaiHopDongHtml()}
          ${state.pageMode === 'PHIEU_HAI_QUAN' ? '' : `
          <section class="contract-mgr-card">
            <div class="contract-mgr-card-head">
              <div><span>Bước 1 · Nhà cung cấp</span><h4>Danh mục NCC (${nccRows.filter(x => !x.isChung).length})</h4></div>
              <button type="button" class="contract-btn contract-btn-sm contract-btn-primary" onclick="batTatThemNccMoi(true)"><i class="fa-solid fa-plus"></i> Thêm NCC</button>
            </div>
            ${state.mgrNewNccInput ? `
              <div class="contract-mgr-new-ncc">
                <input id="mgrNewNccName" placeholder="Nhập tên NCC mới (VD: MISA, BKAV...)" onkeydown="if(event.key==='Enter'){event.preventDefault();xacNhanThemNccMoi();}">
                <button type="button" class="contract-btn contract-btn-sm contract-btn-primary" onclick="xacNhanThemNccMoi()">Tạo</button>
                <button type="button" class="contract-btn contract-btn-sm contract-btn-white" onclick="batTatThemNccMoi(false)">Hủy</button>
              </div>` : ''}
            <div class="contract-mgr-ncc-list">
              <div class="contract-mgr-ncc-row ${!state.mgrNccFilter ? 'active' : ''}" onclick="chonNccTrongKhoMau('')">
                <div class="info"><i class="fa-solid fa-layer-group"></i><b>Tất cả mẫu</b></div>
                <em>${state.templates.length}</em>
              </div>
              ${nccRows.map(item => `
                <div class="contract-mgr-ncc-row ${state.mgrNccFilter === item.key ? 'active' : ''}" onclick="chonNccTrongKhoMau('${esc(item.key)}')">
                  <div class="info"><i class="fa-solid ${item.isChung ? 'fa-folder-open' : 'fa-building'}"></i><b>${esc(item.label)}</b></div>
                  <div class="actions" onclick="event.stopPropagation()">
                    <em>${item.soMau}</em>
                    ${!item.isChung ? `
                      <button type="button" title="Đổi tên NCC" onclick="suaTenNcc('${esc(item.label)}')"><i class="fa-solid fa-pen"></i></button>
                      <button type="button" class="danger" title="Xóa NCC" onclick="xoaNcc('${esc(item.label)}')"><i class="fa-solid fa-trash"></i></button>
                    ` : ''}
                  </div>
                </div>`).join('')}
            </div>
          </section>`}

          <section class="contract-mgr-card">
            <div class="contract-mgr-card-head">
              <div><span>Bước 2 · Kho mẫu</span><h4>Danh sách phiếu (${filteredTemplates.length})</h4></div>
              <button type="button" class="contract-btn contract-btn-sm contract-btn-white" onclick="taoMauMoiTrongKho()"><i class="fa-solid fa-plus"></i> Thêm mẫu</button>
            </div>
            <div class="contract-search-wrap" style="margin-bottom:.6rem">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input value="${esc(state.mgrSearch)}" placeholder="Tìm tên mẫu, nhóm phiếu..." oninput="timMauTrongKho(this.value)">
            </div>
            <div class="contract-mgr-tpl-list">
              ${filteredTemplates.length ? filteredTemplates.map(item => `
                <div class="contract-mgr-tpl-item ${item._id === mau?._id && !state.mgrDraftTemplate ? 'active' : ''}" onclick="chonMauSuaTrongKho('${item._id}')">
                  <div class="meta">
                    <span class="order-badge">#${Number(item.thuTu || 0)}</span>
                    <span class="group-badge">${esc(item.nhomPhieu || 'Hợp đồng')}</span>
                    ${item.ncc ? `<span class="ncc-badge">${esc(item.ncc)}</span>` : '<span class="ncc-badge chung">Dùng chung</span>'}
                  </div>
                  <b>${esc(item.ten)}</b>
                  <div class="row-actions" onclick="event.stopPropagation()">
                    <small>${item.macDinhChon !== false ? 'Tự động chọn' : 'Chọn thủ công'}</small>
                    <div>
                      <button type="button" title="Nhân bản mẫu" onclick="nhanBanMauTheoId('${item._id}')"><i class="fa-solid fa-copy"></i></button>
                      <button type="button" class="danger" title="Xóa mẫu" onclick="xoaMauTaiLieu('${item._id}')"><i class="fa-solid fa-trash"></i></button>
                    </div>
                  </div>
                </div>`).join('') : '<div class="contract-empty-mini">Chưa có mẫu nào trong mục này. Bấm “Thêm mẫu” để tạo mới.</div>'}
            </div>
          </section>
        </aside>

        <section class="contract-mgr-editor">
          <form class="contract-template-form" onsubmit="luuMauTaiLieu(event)">
            <input type="hidden" name="id" value="${mau?._id || ''}">
            <div class="contract-mgr-editor-head">
              <div>
                <span>${mau?._id ? 'Đang chỉnh sửa mẫu' : 'Tạo mẫu mới'}</span>
                <h3>${mau?._id ? esc(mau.ten) : (defaultNccForNew ? `Mẫu mới cho NCC ${esc(defaultNccForNew)}` : 'Soạn thảo mẫu tài liệu mới')}</h3>
              </div>
              <div class="contract-mgr-editor-actions">
                ${mau?._id ? `<button type="button" class="contract-btn contract-btn-sm contract-btn-white" onclick="nhanBanMauHienTai()"><i class="fa-solid fa-copy"></i> Nhân bản</button>` : ''}
                ${mau?._id ? `<button type="button" class="contract-btn contract-btn-sm contract-btn-danger" onclick="xoaMauTaiLieu('${mau._id}')"><i class="fa-solid fa-trash"></i> Xóa mẫu</button>` : ''}
                <button type="submit" class="contract-btn contract-btn-sm contract-btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu mẫu</button>
              </div>
            </div>

            <label class="contract-word-import">
              <input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onchange="nhapMauTuWord(event)">
              <i class="fa-solid fa-file-word"></i>
              <span><b>Nhập nhanh từ file Word (.docx)</b><small>Nội dung, bảng và các biến {{...}} sẽ được đưa thẳng vào trình soạn thảo bên dưới.</small></span>
              <em>Chọn file .docx</em>
            </label>

            <div class="contract-field-row-4">
              ${loaiEditor === 'PHIEU_HAI_QUAN'
                ? `<input type="hidden" name="ncc" value="">`
                : `<label class="contract-field">Nhà cung cấp (NCC)
                <input name="ncc" list="contractNccDatalist" value="${esc(mau ? (mau.ncc ?? '') : defaultNccForNew)}" placeholder="Để trống nếu Dùng chung" onchange="capNhatThuTuTuDongKhiTaoMoi()">
                <datalist id="contractNccDatalist">${nccListSuggest.map(n => `<option value="${esc(n)}">`).join('')}</datalist>
              </label>`}
              <label class="contract-field">Nhóm phiếu
                <input name="nhomPhieu" value="${esc(mau?.nhomPhieu || (state.pageMode === 'BANG_GIA' ? 'Báo giá' : state.pageMode === 'PHIEU_HAI_QUAN' ? 'Phiếu Hải Quan' : 'Hợp đồng'))}" placeholder="Hợp đồng / Phiếu Hải Quan / Biên bản...">
              </label>
              <label class="contract-field">Thứ tự
                <input name="thuTu" type="number" min="0" max="999" value="${Number(mau?.thuTu ?? 1)}">
              </label>
              <label class="contract-field">Loại trang
                <select name="loai" onchange="doiLoaiMauTrongEditor(this.value)">
                  <option value="HOP_DONG" ${loaiEditor === 'HOP_DONG' ? 'selected' : ''}>Hợp đồng / Phiếu</option>
                  <option value="PHIEU_HAI_QUAN" ${loaiEditor === 'PHIEU_HAI_QUAN' ? 'selected' : ''}>Phiếu Hải Quan</option>
                  <option value="BANG_GIA" ${loaiEditor === 'BANG_GIA' ? 'selected' : ''}>Báo giá</option>
                </select>
              </label>
            </div>

            <div class="contract-field-row">
              <label class="contract-field">Tên mẫu<input name="ten" required maxlength="150" value="${esc(mau?.ten || '')}" placeholder="VD: ONE - Phiếu đăng ký dịch vụ"></label>
              <label class="contract-field">Mô tả<input name="moTa" maxlength="500" value="${esc(mau?.moTa || '')}" placeholder="Ghi chú ngắn về phiếu này"></label>
            </div>

            <label class="contract-check-inline">
              <input type="checkbox" name="macDinhChon" ${mau?.macDinhChon !== false ? 'checked' : ''}>
              <span>Tự động chọn phiếu này khi người dùng chọn NCC tương ứng ở màn hình soạn thảo</span>
            </label>

            <div class="contract-template-editor-head">
              <div>
                <b>Nội dung mẫu</b>
                <small class="contract-editor-hint">Bấm trực tiếp vào biến {{...}} để sửa, xóa hoặc chọn biến mới ở thanh bên dưới</small>
              </div>
              <div class="contract-template-tabs">
                <button type="button" class="active" onclick="chuyenCheDoMauTaiLieu('preview',this)">Chỉnh trực tiếp</button>
                <button type="button" onclick="chuyenCheDoMauTaiLieu('sample',this)">Xem dữ liệu mẫu</button>
                <button type="button" onclick="chuyenCheDoMauTaiLieu('html',this)">Xem HTML</button>
              </div>
            </div>

            <div class="contract-visual-toolbar">
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('undo')" title="Hoàn tác"><i class="fa-solid fa-rotate-left"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('redo')" title="Làm lại"><i class="fa-solid fa-rotate-right"></i></button>
              <span></span>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('bold')" title="In đậm"><i class="fa-solid fa-bold"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('italic')" title="In nghiêng"><i class="fa-solid fa-italic"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('underline')" title="Gạch chân"><i class="fa-solid fa-underline"></i></button>
              <span></span>
              <select onchange="dinhDangMauTaiLieu('fontName',this.value)" title="Phông chữ"><option value="">Phông chữ</option><option value="Times New Roman">Times New Roman</option><option value="Arial">Arial</option><option value="Tahoma">Tahoma</option><option value="Calibri">Calibri</option></select>
              <select onchange="dinhDangMauTaiLieu('fontSize',this.value)" title="Cỡ chữ"><option value="">Cỡ chữ</option><option value="2">10pt</option><option value="3">12pt</option><option value="4">13pt</option><option value="5">18pt</option><option value="6">24pt</option></select>
              <label class="contract-color-tool" title="Màu chữ"><i class="fa-solid fa-font"></i><input type="color" value="#172033" onchange="dinhDangMauTaiLieu('foreColor',this.value)"></label>
              <span></span>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('justifyLeft')" title="Căn trái"><i class="fa-solid fa-align-left"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('justifyCenter')" title="Căn giữa"><i class="fa-solid fa-align-center"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('justifyRight')" title="Căn phải"><i class="fa-solid fa-align-right"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('justifyFull')" title="Căn đều"><i class="fa-solid fa-align-justify"></i></button>
              <span></span>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('insertUnorderedList')" title="Danh sách"><i class="fa-solid fa-list-ul"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('insertOrderedList')" title="Đánh số"><i class="fa-solid fa-list-ol"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="document.getElementById('contractInsertLogo').click()" title="Chèn logo / hình ảnh"><i class="fa-solid fa-image"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="chenBangMauTaiLieu()" title="Chèn bảng"><i class="fa-solid fa-table"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="chenCheckboxMauTaiLieu()" title="Chèn ô tick chọn (☐)"><i class="fa-regular fa-square-check"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('insertHorizontalRule')" title="Đường kẻ"><i class="fa-solid fa-minus"></i></button>
              <button type="button" onmousedown="event.preventDefault()" onclick="dinhDangMauTaiLieu('removeFormat')" title="Xóa định dạng"><i class="fa-solid fa-eraser"></i></button>
              <input id="contractInsertLogo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange="chenHinhMauTaiLieu(event,'logo')">
            </div>

            <div class="contract-var-bar" id="contractVarBar">
              <span>Chèn nhanh biến:</span>
              ${bienMauLoc.map(v => `<button type="button" onmousedown="event.preventDefault()" onclick="chenBienVaoMau('${v.key}')" title="${esc(v.label)}">{{${v.key}}}</button>`).join('')}
            </div>

            <div class="contract-template-preview fullpage" id="contractTemplatePreview" contenteditable="true" spellcheck="false">${mau?.noiDung || ''}</div>
            <div class="contract-template-preview contract-template-sample fullpage" id="contractTemplateSample" hidden></div>
            <label class="contract-template-code contract-field" id="contractTemplateCode" hidden>Nội dung HTML<textarea name="noiDung" rows="18" required oninput="danhDauCanDongBoXemTruocMau()">${esc(mau?.noiDung || '')}</textarea></label>
          </form>
        </section>
      </div>`;
  }

  window.chonNccTrongKhoMau = async function (nccKey) {
    state.mgrNccFilter = nccKey;
    state.mgrDraftTemplate = null;
    const list = layMauLocTrongKho();
    state.mgrEditingId = list[0]?._id || null;
    if (state.mgrEditingId) await taiChiTietMau(state.mgrEditingId).catch(() => null);
    veTrang();
  };

  window.timMauTrongKho = function (q) {
    state.mgrSearch = q;
    veTrang();
  };

  window.batTatThemNccMoi = function (show) {
    state.mgrNewNccInput = Boolean(show);
    veTrang();
    if (show) document.getElementById('mgrNewNccName')?.focus();
  };

  window.xacNhanThemNccMoi = function () {
    const val = String(document.getElementById('mgrNewNccName')?.value || '').trim();
    if (!val) return notify('Vui lòng nhập tên nhà cung cấp.', 'Thiếu tên NCC');
    if (!state.customNccs.some(x => x.toUpperCase() === val.toUpperCase())) {
      state.customNccs.push(val);
    }
    state.mgrNewNccInput = false;
    state.mgrNccFilter = val;
    taoMauMoiTrongKho();
  };

  window.suaTenNcc = async function (oldNcc) {
    const newNcc = window.prompt(`Đổi tên nhà cung cấp "${oldNcc}" thành:`, oldNcc);
    if (!newNcc || !newNcc.trim() || newNcc.trim() === oldNcc) return;
    try {
      await api('/api/contracts/nccs/rename', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ oldNcc, newNcc: newNcc.trim(), loai: state.pageMode })
      });
      if (state.mgrNccFilter.toUpperCase() === oldNcc.toUpperCase()) state.mgrNccFilter = newNcc.trim();
      if (state.selectedNcc.toUpperCase() === oldNcc.toUpperCase()) state.selectedNcc = newNcc.trim();
      state.templateCache = {};
      await taiNccVaMau();
      veTrang();
      notify(`Đã đổi tên NCC "${oldNcc}" thành "${newNcc.trim()}".`, 'Thành công');
    } catch (error) {
      notify(error.message, 'Không thể đổi tên NCC');
    }
  };

  window.xoaNcc = async function (ncc) {
    const xoaCaMau = window.confirm(
      `Bạn muốn XÓA toàn bộ mẫu của NCC "${ncc}"?\n\n- Bấm OK để XÓA tất cả mẫu của "${ncc}".\n- Bấm Cancel (Hủy) nếu chỉ muốn gỡ tên NCC và chuyển các mẫu sang mục "Dùng chung".`
    );
    let mode = 'archive';
    if (!xoaCaMau) {
      if (!window.confirm(`Chuyển toàn bộ mẫu của "${ncc}" sang mục "Dùng chung"?`)) return;
      mode = 'move';
    }
    try {
      await api(`/api/contracts/nccs?ncc=${encodeURIComponent(ncc)}&loai=${encodeURIComponent(state.pageMode)}&mode=${mode}`, {
        method: 'DELETE'
      });
      state.customNccs = state.customNccs.filter(x => x.toUpperCase() !== ncc.toUpperCase());
      if (state.mgrNccFilter.toUpperCase() === ncc.toUpperCase()) state.mgrNccFilter = '';
      if (state.selectedNcc.toUpperCase() === ncc.toUpperCase()) state.selectedNcc = '';
      state.mgrEditingId = null;
      state.templateCache = {};
      await taiNccVaMau();
      if (state.templates.length) {
        state.mgrEditingId = state.templates[0]._id;
        await taiChiTietMau(state.mgrEditingId).catch(() => null);
      }
      veTrang();
      notify(mode === 'archive' ? `Đã xóa NCC "${ncc}" và các mẫu liên quan.` : `Đã chuyển mẫu của "${ncc}" sang Dùng chung.`, 'Đã cập nhật');
    } catch (error) {
      notify(error.message, 'Không thể xóa NCC');
    }
  };

  function thuTuTiepTheoTheoNcc(ncc, loai, excludeId = '') {
    const nccNorm = String(ncc || '').trim().toUpperCase();
    const loaiNorm = loai || state.pageMode;
    const cungNhom = state.templates.filter(t =>
      (t.loai || 'HOP_DONG') === loaiNorm &&
      String(t.ncc || '').trim().toUpperCase() === nccNorm &&
      String(t._id || '') !== String(excludeId || '')
    );
    const maxThuTu = cungNhom.reduce((max, t) => Math.max(max, Number(t.thuTu || 0)), 0);
    return Math.min(999, maxThuTu + 1);
  }

  window.capNhatThuTuTuDongKhiTaoMoi = function () {
    const form = document.querySelector('.contract-template-form');
    if (!form || form.elements.id?.value) return;
    form.elements.thuTu.value = thuTuTiepTheoTheoNcc(form.elements.ncc.value, form.elements.loai.value);
  };

  window.doiLoaiMauTrongEditor = function (loaiMoi) {
    const varBar = document.getElementById('contractVarBar');
    if (varBar) {
      const bienMauLoc = state.bienMau.filter(v => !v.nhom || v.nhom === 'chung' || (loaiMoi === 'PHIEU_HAI_QUAN' ? v.nhom === 'hai_quan' : v.nhom === 'hop_dong'));
      varBar.innerHTML = `<span>Chèn nhanh biến:</span>${bienMauLoc.map(v => `<button type="button" onmousedown="event.preventDefault()" onclick="chenBienVaoMau('${v.key}')" title="${esc(v.label)}">{{${v.key}}}</button>`).join('')}`;
    }
    const nhomInput = document.querySelector('.contract-template-form input[name="nhomPhieu"]');
    if (nhomInput && ['Hợp đồng', 'Bảng giá', 'Báo giá', 'Phiếu Hải Quan', ''].includes(nhomInput.value.trim())) {
      nhomInput.value = loaiMoi === 'BANG_GIA' ? 'Báo giá' : loaiMoi === 'PHIEU_HAI_QUAN' ? 'Phiếu Hải Quan' : 'Hợp đồng';
    }
    capNhatThuTuTuDongKhiTaoMoi();
  };

  window.taoMauMoiTrongKho = function () {
    state.mgrEditingId = null;
    const isQuote = state.pageMode === 'BANG_GIA';
    const isCustoms = state.pageMode === 'PHIEU_HAI_QUAN';
    const nccMacDinh = state.mgrNccFilter && state.mgrNccFilter !== CHUNG_KEY ? state.mgrNccFilter : '';
    state.mgrDraftTemplate = {
      ten: '',
      loai: state.pageMode,
      ncc: nccMacDinh,
      nhomPhieu: isQuote ? 'Báo giá' : isCustoms ? 'Phiếu Hải Quan' : 'Hợp đồng',
      thuTu: thuTuTiepTheoTheoNcc(nccMacDinh, state.pageMode),
      macDinhChon: true,
      moTa: '',
      noiDung: isCustoms
        ? `<div class="hd-head"><div class="hd-brand">GOLDENSIGN</div><div><h1>PHIẾU THÔNG TIN HẢI QUAN ĐIỆN TỬ (VNACCS)</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div><section class="hd-box"><h2>THÔNG TIN CÔNG TY</h2><p><b>Công ty:</b> {{congTy}} · <b>MST:</b> {{mst}}</p><p><b>Người đại diện:</b> {{khachHang}} · <b>SĐT:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p><p><b>Địa chỉ:</b> {{diaChi}}</p></section><table class="hd-table hd-customs-table"><thead><tr><th>Mã doanh nghiệp</th><th>Tên đăng nhập<br>(User ID)</th><th>Mật khẩu<br>(Password)</th><th>Định danh máy trạm<br>(Terminal ID)</th><th>Khóa truy cập máy trạm<br>(Terminal Access Key)</th></tr></thead><tbody><tr><td>{{maDoanhNghiep}}</td><td><b>{{tenDangNhapHaiQuan}}</b></td><td><b>{{matKhauHaiQuan}}</b></td><td><b>{{dinhDanhMayTram}}</b></td><td><b>{{khoaTruyCapMayTram}}</b></td></tr><tr><td class="hd-customs-label">Tài khoản quản trị</td><td colspan="4"><b>{{taiKhoanQuanTri}}</b></td></tr><tr><td class="hd-customs-label">Mật khẩu quản trị</td><td colspan="4"><b>{{matKhauQuanTri}}</b></td></tr><tr><td class="hd-customs-label">Số serial</td><td colspan="4"><b>{{soSerialCks}}</b></td></tr><tr><td class="hd-customs-label">Ngày hết hiệu lực CKS</td><td colspan="4"><b>{{ngayHetHieuLucCks}}</b></td></tr></tbody></table><p><b>Ghi chú:</b> {{noiDung}}</p>`
        : `<div class="hd-head"><div class="hd-brand">GOLDENSIGN</div><div><h1>${isQuote ? 'BẢNG BÁO GIÁ DỊCH VỤ' : 'HỢP ĐỒNG CUNG CẤP DỊCH VỤ'}</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div><p><b>Đơn vị:</b> {{congTy}} · <b>MST:</b> {{mst}}</p><p><b>Đại diện:</b> {{khachHang}} · <b>SĐT:</b> {{dienThoai}}</p>{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div>`
    };
    veTrang();
  };

  window.chonMauSuaTrongKho = async function (id) {
    state.mgrDraftTemplate = null;
    state.mgrEditingId = id;
    await taiChiTietMau(id).catch(() => null);
    veTrang();
  };

  window.nhanBanMauTheoId = async function (id) {
    const mau = await taiChiTietMau(id).catch(() => null);
    if (!mau) return;
    state.mgrEditingId = null;
    state.mgrDraftTemplate = {
      ...mau,
      _id: '',
      ten: `${mau.ten} (Bản sao)`,
      thuTu: thuTuTiepTheoTheoNcc(mau.ncc, mau.loai || state.pageMode)
    };
    veTrang();
    notify('Đã tạo bản sao mẫu. Chỉnh sửa nội dung và bấm "Lưu mẫu".', 'Nhân bản mẫu');
  };

  window.moQuanLyMauTaiLieu = async function (mauTruyen) {
    state.activeTab = 'templates';
    state.mgrDraftTemplate = null;
    if (arguments.length && mauTruyen === null) {
      taoMauMoiTrongKho();
      return;
    }
    const targetId = mauTruyen?._id || state.selectedTemplateIds[0] || state.templates[0]?._id || null;
    if (targetId) {
      state.mgrEditingId = targetId;
      const detail = await taiChiTietMau(targetId).catch(() => null);
      if (detail) state.mgrNccFilter = detail.ncc || CHUNG_KEY;
    } else {
      taoMauMoiTrongKho();
      return;
    }
    veTrang();
  };

  window.nhanBanMauHienTai = function () {
    const form = document.querySelector('.contract-template-form');
    if (!form) return;
    dongBoHtmlTuXemTruocMau();
    state.mgrEditingId = null;
    state.mgrDraftTemplate = {
      _id: '',
      ncc: form.elements.ncc.value,
      nhomPhieu: form.elements.nhomPhieu.value,
      thuTu: thuTuTiepTheoTheoNcc(form.elements.ncc.value, form.elements.loai.value),
      loai: form.elements.loai.value,
      ten: `${form.elements.ten.value} (Bản sao)`,
      moTa: form.elements.moTa.value,
      macDinhChon: form.elements.macDinhChon.checked,
      noiDung: form.elements.noiDung.value
    };
    veTrang();
    notify('Đã chuyển sang tạo mẫu mới từ bản sao. Hãy chỉnh sửa và bấm Lưu mẫu.', 'Nhân bản mẫu');
  };

  function restoreOrEndRange(editor) {
    const sel = window.getSelection();
    if (!sel) return null;
    if (sel.rangeCount > 0) {
      const current = sel.getRangeAt(0);
      if (editor.contains(current.commonAncestorContainer)) {
        return current.cloneRange();
      }
    }
    if (lastEditorRange && editor.contains(lastEditorRange.commonAncestorContainer)) {
      const cloned = lastEditorRange.cloneRange();
      sel.removeAllRanges();
      sel.addRange(cloned);
      return cloned;
    }
    const endRange = document.createRange();
    endRange.selectNodeContents(editor);
    endRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(endRange);
    return endRange;
  }

  window.chenBienVaoMau = function (key) {
    const codeBox = document.getElementById('contractTemplateCode');
    const preview = document.getElementById('contractTemplatePreview');
    const token = `{{${key}}}`;
    if (codeBox && !codeBox.hidden) {
      const textarea = codeBox.querySelector('textarea');
      const start = textarea.selectionStart || 0;
      const end = textarea.selectionEnd || 0;
      textarea.value = textarea.value.slice(0, start) + token + textarea.value.slice(end);
      textarea.focus();
      textarea.setSelectionRange(start + token.length, start + token.length);
      if (preview) preview.dataset.editing = '0';
      return;
    }
    if (!preview) return;
    if (preview.hidden) {
      chuyenCheDoMauTaiLieu('preview', document.querySelector('.contract-template-tabs button'));
    }
    preview.focus();
    const range = restoreOrEndRange(preview);
    if (!range) return;

    const getChip = node => (node?.nodeType === 1 ? node.closest('[data-var-chip]') : node?.parentElement?.closest('[data-var-chip]'));
    const startChip = getChip(range.startContainer);
    const endChip = getChip(range.endContainer);

    if (range.collapsed && startChip && preview.contains(startChip)) {
      const preRange = document.createRange();
      preRange.selectNodeContents(startChip);
      preRange.setEnd(range.startContainer, range.startOffset);
      const offset = preRange.toString().length;
      const len = (startChip.textContent || '').length;
      if (offset === 0) {
        range.setStartBefore(startChip);
        range.collapse(true);
      } else if (offset >= len) {
        range.setStartAfter(startChip);
        range.collapse(true);
      } else {
        range.selectNode(startChip);
      }
    } else if (!range.collapsed && startChip && startChip === endChip && preview.contains(startChip)) {
      range.selectNode(startChip);
    }

    const newChip = taoChipBien(key);
    range.deleteContents();
    range.insertNode(newChip);

    const afterRange = document.createRange();
    afterRange.setStartAfter(newChip);
    afterRange.collapse(true);
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(afterRange);
    }
    lastEditorRange = afterRange.cloneRange();
    preview.dataset.editing = '1';
    dongBoHtmlTuXemTruocMau();
  };

  window.moSuaMauTaiLieu = async function (id) {
    state.activeTab = 'templates';
    state.mgrDraftTemplate = null;
    state.mgrEditingId = id;
    const mau = await taiChiTietMau(id).catch(() => null);
    if (mau) state.mgrNccFilter = mau.ncc || CHUNG_KEY;
    veTrang();
  };

  window.dongModalMauTaiLieu = function () { document.querySelector('.contract-modal-backdrop')?.remove(); };

  window.chuyenCheDoMauTaiLieu = function (mode, button) {
    const preview = document.getElementById('contractTemplatePreview');
    const sampleBox = document.getElementById('contractTemplateSample');
    const code = document.getElementById('contractTemplateCode');
    if (preview && !preview.hidden && mode !== 'preview') {
      dongBoHtmlTuXemTruocMau();
    }
    if (preview) preview.hidden = mode !== 'preview';
    if (sampleBox) sampleBox.hidden = mode !== 'sample';
    if (code) code.hidden = mode !== 'html';
    button?.closest('.contract-template-tabs')?.querySelectorAll('button').forEach(item => item.classList.toggle('active', item === button));
    document.querySelector('.contract-visual-toolbar')?.classList.toggle('is-hidden', mode !== 'preview');
    document.getElementById('contractVarBar')?.classList.toggle('is-hidden', mode === 'sample');
    if (mode === 'preview') capNhatXemTruocMauTaiLieu(true);
    else if (mode === 'sample') capNhatXemDuLieuMau();
  };

  window.dinhDangMauTaiLieu = function (command, value = null) {
    const editor = document.getElementById('contractTemplatePreview');
    if (!editor) return;
    editor.focus();
    restoreOrEndRange(editor);
    document.execCommand(command, false, value);
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      lastEditorRange = sel.getRangeAt(0).cloneRange();
    }
    editor.dataset.editing = '1';
    dongBoHtmlTuXemTruocMau();
  };

  window.chenHinhMauTaiLieu = async function (event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) return notify('Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.', 'Ảnh không hợp lệ');
    if (file.size > 2 * 1024 * 1024) return notify('Ảnh tối đa 2 MB.', 'Ảnh quá lớn');
    try {
      const dataUrl = await docTepMauWord(file);
      dinhDangMauTaiLieu('insertHTML', `<img src="${dataUrl}" alt="Logo" class="contract-logo-inserted" style="max-width:180px;height:auto;vertical-align:middle">`);
      dongBoHtmlTuXemTruocMau();
    } catch (error) {
      notify(error.message, 'Không thể chèn ảnh');
    } finally {
      event.currentTarget.value = '';
    }
  };

  window.chenBangMauTaiLieu = function () {
    const rows = Number(window.prompt('Số hàng (1–20):', '3'));
    const cols = Number(window.prompt('Số cột (1–10):', '3'));
    if (!Number.isInteger(rows) || rows < 1 || rows > 20 || !Number.isInteger(cols) || cols < 1 || cols > 10) {
      return notify('Số hàng tối đa 20, số cột tối đa 10.', 'Bảng không hợp lệ');
    }
    const table = `<table class="hd-table"><tbody>${Array.from({ length: rows }, (_, row) => `<tr>${Array.from({ length: cols }, (_, col) => `<td>${row === 0 ? `Tiêu đề ${col + 1}` : '&nbsp;'}</td>`).join('')}</tr>`).join('')}</tbody></table><p>&nbsp;</p>`;
    dinhDangMauTaiLieu('insertHTML', table);
  };

  window.chenCheckboxMauTaiLieu = function () {
    dinhDangMauTaiLieu('insertHTML', '<span class="docx-checkbox" data-checked="0" title="Bấm để đánh dấu / bỏ chọn">☐</span>&nbsp;');
  };

  function taoChipBien(key) {
    const info = state.bienMau.find(v => v.key === key);
    const span = document.createElement('span');
    span.className = info ? 'contract-var-chip' : 'contract-var-chip is-unknown';
    span.setAttribute('data-var-chip', '1');
    span.title = info
      ? `Biến: ${info.label} ({{${key}}}) — Bấm trực tiếp để sửa, xóa hoặc bấm biến ở thanh trên để thay thế`
      : `Biến tùy chỉnh ({{${key}}}) — Bấm trực tiếp để sửa hoặc xóa`;
    span.textContent = `{{${key}}}`;
    return span;
  }

  function bocBienTrongEditor(rootEl) {
    if (!rootEl) return;
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      if (current.parentElement?.closest('[data-var-chip]')) continue;
      if (/\{\{[a-zA-Z0-9_]+\}\}/.test(current.nodeValue || '')) nodes.push(current);
    }
    nodes.forEach(textNode => {
      const parts = String(textNode.nodeValue || '').split(/(\{\{[a-zA-Z0-9_]+\}\})/g);
      if (parts.length <= 1) return;
      const frag = document.createDocumentFragment();
      parts.forEach(part => {
        if (!part) return;
        const match = part.match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
        if (match) {
          frag.appendChild(taoChipBien(match[1]));
        } else {
          frag.appendChild(document.createTextNode(part));
        }
      });
      textNode.replaceWith(frag);
    });
  }

  function dongBoHtmlTuXemTruocMau() {
    const preview = document.getElementById('contractTemplatePreview');
    const textarea = document.querySelector('.contract-template-form textarea[name="noiDung"]');
    if (!preview || !textarea || preview.hidden) return;
    const clone = preview.cloneNode(true);
    clone.querySelectorAll('[data-var-chip]').forEach(node => {
      const frag = document.createDocumentFragment();
      while (node.firstChild) frag.appendChild(node.firstChild);
      node.replaceWith(frag);
    });
    clone.querySelectorAll('[data-contract-placeholder]').forEach(node => {
      node.replaceWith(document.createTextNode(node.textContent || ''));
    });
    clone.normalize();
    textarea.value = clone.innerHTML;
  }

  window.danhDauCanDongBoXemTruocMau = function () {
    const preview = document.getElementById('contractTemplatePreview');
    if (preview) preview.dataset.editing = '0';
  };

  window.capNhatXemTruocMauTaiLieu = function (force = false) {
    const textarea = document.querySelector('.contract-template-form textarea[name="noiDung"]');
    const preview = document.getElementById('contractTemplatePreview');
    if (!textarea || !preview) return;
    if (!force && preview.dataset.editing === '1') return;
    preview.innerHTML = textarea.value || '';
    bocBienTrongEditor(preview);
    chuanHoaCheckboxTrongDom(preview);
    preview.dataset.editing = '0';
    if (!preview.dataset.checkboxBound) {
      preview.dataset.checkboxBound = '1';
      preview.addEventListener('click', event => {
        const cb = event.target.closest('.docx-checkbox');
        if (!cb) return;
        event.preventDefault();
        doiTrangThaiCheckbox(cb);
        dongBoHtmlTuXemTruocMau();
      });
    }
  };

  window.capNhatXemDuLieuMau = function () {
    const textarea = document.querySelector('.contract-template-form textarea[name="noiDung"]');
    const sampleBox = document.getElementById('contractTemplateSample');
    if (!textarea || !sampleBox) return;
    const tong = tongTienHienTai();
    const sample = {
      soTaiLieu: state.fields.soTaiLieu,
      ngayText: ngayText(state.fields.ngayLap),
      ngayHopDong: ngaySo(state.fields.ngayLap),
      ncc: state.selectedNcc && state.selectedNcc !== CHUNG_KEY ? state.selectedNcc : 'FPT',
      khachHang: state.fields.khachHang || 'Nguyễn Văn A',
      chucVu: state.fields.chucVu || 'Giám đốc',
      cccd: state.fields.cccd || '001090000001',
      congTy: state.fields.congTy || 'CÔNG TY TNHH KHÁCH HÀNG',
      mst: state.fields.mst || '0101234567',
      diaChi: state.fields.diaChi || 'Địa chỉ công ty khách hàng',
      dienThoai: state.fields.dienThoai || '0900 000 000',
      email: state.fields.email || 'khachhang@email.com',
      soTaiKhoan: state.fields.soTaiKhoan || '0123456789',
      nganHang: state.fields.nganHang || 'Vietcombank',
      noiDung: state.fields.noiDung || 'Nội dung điều khoản mẫu.',
      nguoiLap: state.fields.nguoiLap || 'Nhân viên GoldenSign',
      maDoanhNghiep: state.fields.mst || state.fields.maDoanhNghiep || '0100000000',
      tenDangNhapHaiQuan: state.fields.tenDangNhapHaiQuan || 'U0000001',
      matKhauHaiQuan: state.fields.matKhauHaiQuan || '********',
      dinhDanhMayTram: state.fields.dinhDanhMayTram || 'X0000A',
      khoaTruyCapMayTram: state.fields.khoaTruyCapMayTram || 'MA_KHOA_MAU_16KT',
      taiKhoanQuanTri: state.fields.taiKhoanQuanTri || '0100000000',
      matKhauQuanTri: state.fields.matKhauQuanTri || 'MAT_KHAU_MAU',
      soSerialCks: state.fields.soSerialCks || '00000000000000000000000000000000',
      ngayHetHieuLucCks: ngaySo(state.fields.ngayHetHieuLucCks, true) || '24/02/2028',
      bangSanPham: bangSanPhamHtml(),
      tongTien: tien(tong),
      tongTienChu: docSoTienBangChu(tong)
    };
    sampleBox.innerHTML = (textarea.value || '').replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
      if (sample[key] === undefined) return `{{${key}}}`;
      return key === 'bangSanPham' ? sample[key] : esc(sample[key]);
    });
    chuanHoaCheckboxTrongDom(sampleBox);
  };

  window.nhapMauTuWord = async function (event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) return notify('Vui lòng chọn file Word định dạng .docx.', 'File chưa hỗ trợ');
    if (file.size > 5 * 1024 * 1024) return notify('File Word tối đa 5 MB.', 'File quá lớn');
    const label = input.closest('.contract-word-import');
    label.classList.add('is-loading');
    label.querySelector('small').textContent = 'Đang đọc file Word...';
    try {
      const dataUrl = await docTepMauWord(file);
      const result = await api('/api/contracts/templates/import-word', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, tenTep: file.name })
      });
      const form = input.closest('form');
      form.elements.noiDung.value = result.data.noiDung;
      document.getElementById('contractTemplatePreview').dataset.editing = '0';
      if (!form.elements.ten.value) form.elements.ten.value = file.name.replace(/\.docx$/i, '');
      capNhatXemTruocMauTaiLieu(true);
      chuyenCheDoMauTaiLieu('preview', document.querySelector('.contract-template-tabs button'));
      label.querySelector('small').textContent = `${file.name} · đã đọc xong.`;
      label.classList.add('is-success');
      notify('Đã nhập nội dung Word vào mẫu.', 'Thành công');
    } catch (error) {
      label.querySelector('small').textContent = error.message;
      label.classList.add('is-error');
      notify(error.message, 'Không thể đọc file Word');
    } finally {
      label.classList.remove('is-loading');
      input.value = '';
    }
  };

  document.addEventListener('input', event => {
    if (event.target?.id !== 'contractTemplatePreview') return;
    const preview = event.target;
    preview.dataset.editing = '1';
    preview.querySelectorAll('[data-var-chip]').forEach(chip => {
      const match = (chip.textContent || '').trim().match(/^\{\{([a-zA-Z0-9_]+)\}\}$/);
      if (match) {
        const isKnown = state.bienMau.some(v => v.key === match[1]);
        chip.classList.add('contract-var-chip');
        chip.classList.toggle('is-unknown', !isKnown);
      } else {
        chip.classList.remove('contract-var-chip', 'is-unknown');
      }
    });
    dongBoHtmlTuXemTruocMau();
  });

  window.luuMauTaiLieu = async function (event) {
    event.preventDefault();
    dongBoHtmlTuXemTruocMau();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    data.macDinhChon = form.elements.macDinhChon.checked;
    const id = data.id;
    delete data.id;
    const nccNorm = String(data.ncc || '').trim().toUpperCase();
    const loaiNorm = data.loai || state.pageMode;
    const tenNorm = String(data.ten || '').trim().toLowerCase();
    const thuTuSo = Number(data.thuTu || 0);
    const cungNhomKhac = state.templates.filter(t =>
      (t.loai || 'HOP_DONG') === loaiNorm &&
      String(t.ncc || '').trim().toUpperCase() === nccNorm &&
      String(t._id || '') !== String(id || '')
    );
    const trungTen = cungNhomKhac.find(t => String(t.ten || '').trim().toLowerCase() === tenNorm);
    const trungThuTu = cungNhomKhac.find(t => Number(t.thuTu || 0) === thuTuSo);
    if (trungTen || trungThuTu) {
      const thuTuGoiY = thuTuTiepTheoTheoNcc(data.ncc, loaiNorm, id);
      const canhBao = [];
      if (trungTen) canhBao.push(`• Tên mẫu "${trungTen.ten}" đã tồn tại (#${Number(trungTen.thuTu || 0)}).`);
      if (trungThuTu) canhBao.push(`• Số thứ tự #${thuTuSo} đang trùng với mẫu "${trungThuTu.ten}".`);
      const huongDan = [
        'Phát hiện thông tin mẫu bị trùng trong cùng NCC:',
        ...canhBao,
        '',
        'Hướng dẫn:',
        trungTen ? '- Nếu muốn cập nhật mẫu cũ: bấm "Hủy" rồi chọn mẫu đó ở cột danh sách bên trái để sửa.' : null,
        trungTen ? '- Nếu muốn tạo mẫu mới riêng: bấm "Hủy" và đặt Tên mẫu khác.' : null,
        trungThuTu ? `- Để không trùng thứ tự: bấm "Hủy" và đổi Thứ tự sang #${thuTuGoiY} (hoặc bấm OK nếu vẫn muốn lưu).` : '- Bấm "OK" nếu bạn vẫn xác nhận muốn lưu.'
      ].filter(Boolean).join('\n');
      if (!window.confirm(huongDan)) {
        if (trungThuTu && !trungTen && form.elements.thuTu) {
          form.elements.thuTu.value = thuTuGoiY;
          form.elements.thuTu.focus();
        } else {
          form.elements.ten?.focus();
        }
        return;
      }
    }
    try {
      const result = await api(id ? `/api/contracts/templates/${id}` : '/api/contracts/templates', {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      state.templateCache[result.data._id] = result.data;
      state.mgrDraftTemplate = null;
      state.mgrEditingId = result.data._id;
      const savedNcc = String(result.data.ncc || '').trim();
      if (savedNcc) {
        state.customNccs = state.customNccs.filter(x => x.toUpperCase() !== savedNcc.toUpperCase());
        state.mgrNccFilter = savedNcc;
      } else {
        state.mgrNccFilter = CHUNG_KEY;
      }
      await taiNccVaMau();
      if (!state.selectedTemplateIds.includes(result.data._id)) {
        state.selectedTemplateIds.push(result.data._id);
      }
      veTrang();
      notify('Đã lưu mẫu tài liệu.', 'Thành công');
    } catch (error) {
      notify(error.message, 'Không thể lưu mẫu');
    }
  };

  window.xoaMauTaiLieu = async function (id) {
    if (!confirm('Xóa mẫu tài liệu này khỏi kho mẫu?')) return;
    try {
      await api(`/api/contracts/templates/${id}`, { method: 'DELETE' });
      delete state.templateCache[id];
      state.selectedTemplateIds = state.selectedTemplateIds.filter(x => x !== id);
      if (state.mgrEditingId === id) state.mgrEditingId = null;
      state.mgrDraftTemplate = null;
      await taiNccVaMau();
      const remaining = layMauLocTrongKho();
      if (!state.mgrEditingId && remaining.length) {
        state.mgrEditingId = remaining[0]._id;
        await taiChiTietMau(state.mgrEditingId).catch(() => null);
      }
      veTrang();
      notify('Đã xóa mẫu tài liệu.', 'Đã xóa');
    } catch (error) {
      notify(error.message, 'Không thể xóa mẫu');
    }
  };

  window.CONTRACT_EXPORT_CSS = `@page{size:A4;margin:10mm}body{font-family:"Times New Roman",Times,serif;color:#172033;margin:0;font-size:13pt;line-height:1.5}.contract-paper{width:190mm;min-height:270mm;margin:0 auto;padding:10mm 12mm;background:#fff;box-sizing:border-box;font-family:"Times New Roman",Times,serif;font-size:13pt;line-height:1.5}h1{font-size:17pt;margin:0;text-align:center}h2{font-size:13.5pt;margin:14px 0 6px;color:#0f766e}.hd-head{display:flex;justify-content:space-between;align-items:center;padding-bottom:10px;border-bottom:2px solid #0f766e;margin-bottom:10px}.hd-head.quote{background:#f2f8f7;padding:10px}.hd-brand{font-size:13pt;font-weight:bold;color:#0f766e}.hd-box{border:1px solid #cbd5e1;border-radius:6px;padding:9px 12px;margin:9px 0}.hd-box p,p{font-size:12.5pt;line-height:1.48;margin:4px 0}.hd-table{width:100%;border-collapse:collapse;margin:10px 0}.hd-table th,.hd-table td{border:1px solid #cbd5e1;padding:6px 7px;font-size:11pt;line-height:1.35;text-align:left}.hd-table th{background:#edf5f4}.hd-table td p{font-size:11pt;margin:0}.hd-table small{display:block;color:#64748b;font-size:9.5pt}.hd-table.hd-customs-table th,.hd-table.hd-customs-table td{border:1px solid #1e293b;text-align:center;vertical-align:middle;padding:8px 6px;font-size:11pt}.hd-table.hd-customs-table th{background:#f8fafc;font-weight:normal}.hd-table.hd-customs-table td.hd-customs-label{font-weight:normal;background:#fff}.hd-total{text-align:right;font-weight:bold;font-size:14pt;padding:8px 0;border-top:2px solid #0f766e}.hd-sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;text-align:center;margin-top:36px;font-size:12.5pt}.hd-sign span{display:block;font-weight:normal;font-size:11.5pt;margin-top:5px}img{max-width:100%;height:auto;vertical-align:middle}.docx-header{margin-bottom:10px}.docx-header img{max-height:96px;width:auto;max-width:100%;object-fit:contain}.docx-footer{margin-top:16px}.docx-header-row{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:8px}.docx-layout-table{width:100%;border-collapse:collapse;border:0;margin:0 0 8px}.docx-layout-table td{border:0;padding:2px 4px;vertical-align:middle}.docx-checkbox{display:inline;font-family:"Segoe UI Symbol","DejaVu Sans","Times New Roman",serif}`;
})();
