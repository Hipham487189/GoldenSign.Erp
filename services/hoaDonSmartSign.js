const NGAY_CHUYEN_THUE_10_MAC_DINH = '2027-01-01';
const KY_HIEU_MAC_DINH_TIEN_TO = 'C';
const KY_HIEU_MAC_DINH_HAU_TO = 'TAA';

function safeString(value, fallback = '') {
  if (value === null || value === undefined) return fallback;
  const text = String(value).trim();
  return text || fallback;
}

function safeNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback;
  const raw = String(value).trim().replace(/\s+/g, '');
  if (!raw) return fallback;
  let normalized = raw;
  if (/^-?\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(raw)) {
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(raw)) {
    normalized = raw.replace(/,/g, '');
  } else {
    normalized = raw.replace(/[^0-9.-]/g, '');
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function chuanHoaChuoiKhongDau(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toUpperCase()
    .trim();
}

function layNgayGioVietNam(input = new Date()) {
  let dateObj;
  if (input instanceof Date && !Number.isNaN(input.getTime())) {
    dateObj = input;
  } else if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    const [y, m, d] = input.trim().split('-').map(Number);
    return {
      ngayIso: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      ngayGioIso: `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}T08:00:00`,
      nam: y,
      haiSoNam: String(y).slice(-2)
    };
  } else if (input) {
    const parsed = new Date(input);
    dateObj = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  } else {
    dateObj = new Date();
  }

  const vnMs = dateObj.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const pad = n => String(n).padStart(2, '0');
  const nam = vn.getUTCFullYear();
  const thang = pad(vn.getUTCMonth() + 1);
  const ngay = pad(vn.getUTCDate());
  const gio = pad(vn.getUTCHours());
  const phut = pad(vn.getUTCMinutes());
  const giay = pad(vn.getUTCSeconds());
  const ngayIso = `${nam}-${thang}-${ngay}`;
  return {
    ngayIso,
    ngayGioIso: `${ngayIso}T${gio}:${phut}:${giay}`,
    nam,
    haiSoNam: String(nam).slice(-2)
  };
}

function layNgayApDungThue10(cauHinh = {}) {
  const raw = safeString(cauHinh?.ngayApDungThue10 || NGAY_CHUYEN_THUE_10_MAC_DINH, NGAY_CHUYEN_THUE_10_MAC_DINH);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : NGAY_CHUYEN_THUE_10_MAC_DINH;
}

function layThueSuatChiuThueTheoNgay(ngayLap = new Date(), cauHinh = {}) {
  const { ngayIso } = layNgayGioVietNam(ngayLap);
  const moc = layNgayApDungThue10(cauHinh);
  return ngayIso >= moc ? 10 : 8;
}

function layKyHieuHoaDon(ngayLap = new Date(), cauHinh = {}) {
  const custom = safeString(cauHinh?.kyHieuHoaDon || '', '').toUpperCase();
  if (custom && custom !== 'AUTO' && /^[A-Z0-9]{4,10}$/.test(custom)) {
    return custom;
  }
  const { haiSoNam } = layNgayGioVietNam(ngayLap);
  return `${KY_HIEU_MAC_DINH_TIEN_TO}${haiSoNam}${KY_HIEU_MAC_DINH_HAU_TO}`;
}

function xacDinhNhomThueSanPham({ vat, loaiSanPham = '', tenSanPham = '' } = {}) {
  if (vat !== undefined && vat !== null && String(vat).trim() !== '') {
    const vatNorm = chuanHoaChuoiKhongDau(vat);
    if (vatNorm === 'KCT' || vatNorm.includes('KHONG CHIU THUE')) {
      return 'KCT';
    }
    const vatNum = Number(String(vat).replace(/%/g, '').replace(',', '.').trim());
    if (Number.isFinite(vatNum)) {
      return vatNum <= 0 ? 'KCT' : 'CHIU_THUE';
    }
  }

  const loaiNorm = chuanHoaChuoiKhongDau(loaiSanPham);
  if (/(HDDT|HOA DON DIEN TU|BHXH|BAO HIEM XA HOI|ECONTRACT|HOP DONG DIEN TU|KE TOAN|PHAN MEM|KCT|KHONG CHIU THUE)/.test(loaiNorm)) {
    return 'KCT';
  }
  if (/(CKS|CHU KY SO|TOKEN|MAY IN|LOGO|HO SO|GIAY PHEP|THIET BI)/.test(loaiNorm)) {
    return 'CHIU_THUE';
  }

  const tenNorm = chuanHoaChuoiKhongDau(tenSanPham);
  if (/(HDDT|HOA DON DIEN TU|BHXH|ECONTRACT|KE TOAN|PHAN MEM)/.test(tenNorm)) {
    return 'KCT';
  }
  return 'CHIU_THUE';
}

function chuanHoaThueSuatDong(thueSuatInput, ngayLap = new Date(), cauHinh = {}, loaiSanPham = '', tenSanPham = '') {
  if (thueSuatInput !== undefined && thueSuatInput !== null && String(thueSuatInput).trim() !== '') {
    const norm = chuanHoaChuoiKhongDau(thueSuatInput).replace(/%$/, '').trim();
    if (norm === 'KCT' || norm.includes('KHONG CHIU THUE') || norm === '0' || norm === '-1') return 'KCT';
    if (norm === '10') return 10;
    if (norm === '8') return 8;
    if (norm === 'CHIU_THUE' || norm === 'CHIU THUE' || norm === 'AUTO') {
      return layThueSuatChiuThueTheoNgay(ngayLap, cauHinh);
    }
    const num = Number(norm);
    if (num === 10 || num === 8) return num;
    if (num === 0 || num === -1) return 'KCT';
  }
  const nhom = xacDinhNhomThueSanPham({ vat: thueSuatInput, loaiSanPham, tenSanPham });
  return nhom === 'KCT' ? 'KCT' : layThueSuatChiuThueTheoNgay(ngayLap, cauHinh);
}

function chuyenThueSuatSangMaSmartSign(thueSuat) {
  if (thueSuat === 'KCT') return -1;
  const norm = chuanHoaChuoiKhongDau(thueSuat).replace(/%$/, '').trim();
  if (norm === 'KCT' || norm === '-1') return -1;
  const num = Number(norm);
  if (Number.isFinite(num)) return num === -1 ? -1 : num;
  return -1;
}

function chuanHoaMstHoaDon(mstRaw) {
  const cleaned = String(mstRaw || '').replace(/[^0-9-]/g, '').trim();
  if (!cleaned) return '';
  if (/^\d{10}-\d{1,3}$/.test(cleaned)) {
    const [base, branch] = cleaned.split('-');
    return `${base}-${branch.padStart(3, '0')}`;
  }
  const digits = cleaned.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 13) return `${digits.slice(0, 10)}-${digits.slice(10)}`;
  if (digits.length === 12) return digits;
  return digits.length < 10 ? digits.padStart(10, '0') : digits;
}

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
  for (let i = nhom.length - 1; i >= 0; i -= 1) {
    if (nhom[i] === 0) continue;
    const docDayDu = i < nhom.length - 1;
    phanChu.push(`${docBaSo(nhom[i], docDayDu)}${hang[i] ? ` ${hang[i]}` : ''}`);
  }
  const cau = `${phanChu.join(' ').trim()} đồng`;
  return cau.charAt(0).toUpperCase() + cau.slice(1);
}

function tinhToanDongHoaDon(item = {}, index = 0, ngayLap = new Date(), cauHinh = {}, cheDoGiaMacDinh = 'SAU_THUE') {
  const tenSanPham = safeString(item.tenSanPham || item.THHDVu || 'Dịch vụ', 'Dịch vụ');
  const donViTinh = safeString(item.donViTinh || item.DVTinh || 'Gói', 'Gói');
  const maSanPham = safeString(item.maSanPham || item.MHHDVu || `SP${String(index + 1).padStart(2, '0')}`, `SP${String(index + 1).padStart(2, '0')}`);
  const rawQty = safeNumber(item.soLuong ?? item.SLuong ?? 1, 1);
  const soLuong = rawQty > 0 ? Number(rawQty.toFixed(4)) : 1;
  const cheDoGia = chuanHoaChuoiKhongDau(item.cheDoGia || cheDoGiaMacDinh) === 'TRUOC_THUE' ? 'TRUOC_THUE' : 'SAU_THUE';
  const thueSuat = chuanHoaThueSuatDong(
    item.thueSuat ?? item.TSuat ?? item.vat,
    ngayLap,
    cauHinh,
    item.loaiSanPham || '',
    tenSanPham
  );

  const giaNhap = Math.max(0, safeNumber(
    item.giaNhap ?? (cheDoGia === 'TRUOC_THUE' ? (item.donGiaTruocThue ?? item.DGia ?? item.thanhTienTruocThue) : (item.thanhTienSauThue ?? item.thanhTien ?? item.giaSauThue)),
    0
  ));

  let donGia = 0;
  let thanhTienTruocThue = 0;
  let tienThue = 0;
  let thanhTienSauThue = 0;

  if (thueSuat === 'KCT') {
    if (cheDoGia === 'TRUOC_THUE') {
      donGia = Math.round(giaNhap);
      thanhTienTruocThue = Math.round(donGia * soLuong);
    } else {
      thanhTienTruocThue = Math.round(giaNhap);
      donGia = soLuong === 1 ? thanhTienTruocThue : Number((thanhTienTruocThue / soLuong).toFixed(2));
    }
    tienThue = 0;
    thanhTienSauThue = thanhTienTruocThue;
  } else {
    const rate = thueSuat / 100;
    if (cheDoGia === 'TRUOC_THUE') {
      donGia = Math.round(giaNhap);
      thanhTienTruocThue = Math.round(donGia * soLuong);
      tienThue = Math.round(thanhTienTruocThue * rate);
      thanhTienSauThue = thanhTienTruocThue + tienThue;
    } else {
      thanhTienSauThue = Math.round(giaNhap);
      thanhTienTruocThue = Math.round(thanhTienSauThue / (1 + rate));
      tienThue = thanhTienSauThue - thanhTienTruocThue;
      donGia = soLuong === 1 ? thanhTienTruocThue : Number((thanhTienTruocThue / soLuong).toFixed(2));
    }
  }

  const hhdVu = {
    TChat: 1,
    THHDVu: tenSanPham,
    DVTinh: donViTinh,
    SLuong: String(soLuong),
    DGia: String(donGia),
    TLCKhau: 0,
    STCKhau: '0.0',
    ThTien: String(thanhTienTruocThue),
    TSuat: chuyenThueSuatSangMaSmartSign(thueSuat),
    MHHDVu: maSanPham
  };

  const summaryItem = {
    tenSanPham,
    donViTinh,
    maSanPham,
    soLuong,
    cheDoGia,
    giaNhap: Math.round(giaNhap),
    donGia,
    thueSuat,
    thanhTienTruocThue,
    tienThue,
    thanhTienSauThue
  };

  return { hhdVu, summaryItem };
}

function xayDungDuLieuHoaDonSmartSign(invoiceData = {}, cauHinh = {}) {
  const vnNow = layNgayGioVietNam(invoiceData.ngayLap || new Date());
  const cheDoGia = chuanHoaChuoiKhongDau(invoiceData.cheDoGia || 'SAU_THUE') === 'TRUOC_THUE' ? 'TRUOC_THUE' : 'SAU_THUE';
  const kyHieuRaw = safeString(invoiceData.kyHieuHoaDon || '', '').toUpperCase();
  const kyHieuHoaDon = kyHieuRaw && kyHieuRaw !== 'AUTO'
    ? kyHieuRaw
    : layKyHieuHoaDon(vnNow.ngayIso, cauHinh);
  const thueSuatChiuThue = layThueSuatChiuThueTheoNgay(vnNow.ngayIso, cauHinh);
  const mbMat = safeString(invoiceData.mbMat || '', `DRAFT-${Date.now()}`);

  const rawItems = Array.isArray(invoiceData.items) && invoiceData.items.length
    ? invoiceData.items
    : [{
      tenSanPham: invoiceData.tenSanPham || 'Dịch vụ',
      donViTinh: invoiceData.donViTinh || 'Gói',
      maSanPham: invoiceData.maSanPham || 'SP01',
      soLuong: invoiceData.soLuong || 1,
      loaiSanPham: invoiceData.loaiSanPham || invoiceData.productType || '',
      thueSuat: invoiceData.thueSuat ?? invoiceData.vat,
      cheDoGia,
      giaNhap: cheDoGia === 'TRUOC_THUE'
        ? (invoiceData.donGiaTruocThue ?? invoiceData.thanhTienTruocThue ?? invoiceData.thanhTienSauThue ?? invoiceData.thanhTien ?? 0)
        : (invoiceData.thanhTienSauThue ?? invoiceData.thanhTien ?? 0)
    }];

  const hhdVuList = [];
  const summaryItems = [];
  const nhomThue = {
    kct: { truocThue: 0, thue: 0, sauThue: 0 },
    thue8: { truocThue: 0, thue: 0, sauThue: 0 },
    thue10: { truocThue: 0, thue: 0, sauThue: 0 }
  };

  let tongTruocThue = 0;
  let tongTienThue = 0;
  let tongThanhToan = 0;
  const distinctRates = new Set();

  rawItems.forEach((rawItem, idx) => {
    const { hhdVu, summaryItem } = tinhToanDongHoaDon(rawItem, idx, vnNow.ngayIso, cauHinh, cheDoGia);
    hhdVuList.push(hhdVu);
    summaryItems.push(summaryItem);
    distinctRates.add(summaryItem.thueSuat);
    tongTruocThue += summaryItem.thanhTienTruocThue;
    tongTienThue += summaryItem.tienThue;
    tongThanhToan += summaryItem.thanhTienSauThue;

    if (summaryItem.thueSuat === 'KCT') {
      nhomThue.kct.truocThue += summaryItem.thanhTienTruocThue;
      nhomThue.kct.sauThue += summaryItem.thanhTienSauThue;
    } else if (summaryItem.thueSuat === 8) {
      nhomThue.thue8.truocThue += summaryItem.thanhTienTruocThue;
      nhomThue.thue8.thue += summaryItem.tienThue;
      nhomThue.thue8.sauThue += summaryItem.thanhTienSauThue;
    } else if (summaryItem.thueSuat === 10) {
      nhomThue.thue10.truocThue += summaryItem.thanhTienTruocThue;
      nhomThue.thue10.thue += summaryItem.tienThue;
      nhomThue.thue10.sauThue += summaryItem.thanhTienSauThue;
    }
  });

  const bangChu = docSoTienBangChu(tongThanhToan);
  const tSuatTong = distinctRates.size === 1
    ? String(chuyenThueSuatSangMaSmartSign([...distinctRates][0]))
    : '';
  const companyName = safeString(invoiceData.tenCongTy || invoiceData.tenKhachHang || 'Công ty', 'Công ty');
  const normalizedMst = chuanHoaMstHoaDon(invoiceData.mst || '');

  const payload = {
    TTChung: {
      MSTCNhanh: '',
      KHMSHDon: 1,
      KHHDon: kyHieuHoaDon,
      SHDon: 0,
      NLap: vnNow.ngayGioIso,
      DVTTe: 'VND',
      TGia: '1',
      HTTToan: safeString(invoiceData.hinhThucThanhToan || 'TM/CK', 'TM/CK'),
      MBMat: mbMat,
      MNBo: mbMat,
      MTCuu: null,
      PTTToan: '',
      NgayChungTu: vnNow.ngayGioIso
    },
    NMua: {
      Ten: companyName,
      MST: normalizedMst,
      DChi: safeString(invoiceData.diaChi || '', ''),
      SDThoai: safeString(invoiceData.sdt || '', ''),
      DCTDTu: safeString(invoiceData.email || '', ''),
      HVTNMHang: '',
      STKNHang: null,
      TNHang: null,
      CMND: safeString(invoiceData.cccd || '', '')
    },
    DSHHDVu: {
      HHDVu: hhdVuList
    },
    TToan: {
      TgTTTKCThue: String(nhomThue.kct.truocThue),
      TgTSKCThue: String(nhomThue.kct.sauThue),
      TgTTTThue0: '0',
      TgTSTCThue0: '0',
      TgTTTThue5: '0',
      TgTThue5: '0',
      TgTSTCThue5: '0',
      TgTTTThue8: String(nhomThue.thue8.truocThue),
      TgTThue8: String(nhomThue.thue8.thue),
      TgTSTCThue8: String(nhomThue.thue8.sauThue),
      TgTTTThue10: String(nhomThue.thue10.truocThue),
      TgTThue10: String(nhomThue.thue10.thue),
      TgTSTCThue10: String(nhomThue.thue10.sauThue),
      TSuat: tSuatTong,
      TgTCThue: String(tongTruocThue),
      TgTThue: String(tongTienThue),
      TTCKTMai: '0',
      TgTTTBSo: String(tongThanhToan),
      TgTTTBChu: bangChu
    }
  };

  return {
    payload,
    summary: {
      kyHieuHoaDon,
      ngayLapIso: vnNow.ngayIso,
      ngayLapGioIso: vnNow.ngayGioIso,
      ngayApDungThue10: layNgayApDungThue10(cauHinh),
      thueSuatChiuThue,
      cheDoGia,
      items: summaryItems,
      tongTruocThue,
      tongTienThue,
      tongThanhToan,
      bangChu,
      nhomThue,
      coNhieuThueSuat: distinctRates.size > 1,
      taxRatesUsed: [...distinctRates]
    }
  };
}

module.exports = {
  NGAY_CHUYEN_THUE_10_MAC_DINH,
  layNgayGioVietNam,
  layNgayApDungThue10,
  layThueSuatChiuThueTheoNgay,
  layKyHieuHoaDon,
  xacDinhNhomThueSanPham,
  chuanHoaThueSuatDong,
  chuyenThueSuatSangMaSmartSign,
  chuanHoaMstHoaDon,
  docSoTienBangChu,
  tinhToanDongHoaDon,
  xayDungDuLieuHoaDonSmartSign
};
