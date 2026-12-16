const NCC_DUOC_CHUYEN_UNC = new Set([
  'NEX',
  'FPT',
  'EASYINVOICEHUONG',
  'WIN',
  'CA2NCM',
  'ICA',
  'NCCA',
  'WINCA',
  'VIETTEL'
]);

function escapeRegex(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Chuẩn hóa tên nhà cung cấp về chữ in hoa không dấu, chỉ giữ A-Z0-9 để đối chiếu.
 */
function chuanHoaNcc(ncc) {
  return String(ncc || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Kiểm tra NCC có thuộc danh sách được phép chuyển từ UNC sang Thanh Toán NCC hay không.
 */
function laNccDuocChuyen(ncc) {
  return NCC_DUOC_CHUYEN_UNC.has(chuanHoaNcc(ncc));
}

/**
 * Tách mã phiếu UNC gốc từ sourceUncId (hỗ trợ cả dạng đơn lẻ và dạng tách `maPhieu::NCC`).
 */
function tachMaPhieuGoc(sourceUncId) {
  return String(sourceUncId || '').split('::')[0];
}

/**
 * Tạo điều kiện MongoDB kiểm tra phiếu UNC đã được chuyển sang SupplierPayment (đơn lẻ hoặc tách nhiều NCC).
 */
function taoDieuKienDaChuyenNcc(sourceOrderId, baseUncId) {
  const orderId = String(sourceOrderId || '').trim();
  const uncId = String(baseUncId || '').trim();
  const prefixRegex = new RegExp(`^${escapeRegex(uncId)}::`);
  return {
    sourceOrderId: orderId,
    $or: [
      { sourceUncId: uncId },
      { sourceUncId: prefixRegex }
    ]
  };
}

function themNhomNcc(nhomTheoNcc, supplierRaw, soTien) {
  const supplier = String(supplierRaw || '').trim();
  const nccChuan = chuanHoaNcc(supplier);
  if (!nccChuan) return;
  const hienTai = nhomTheoNcc.get(nccChuan);
  if (hienTai) {
    hienTai.amount += soTien;
  } else {
    nhomTheoNcc.set(nccChuan, {
      supplier,
      nccChuan,
      amount: soTien,
      eligible: NCC_DUOC_CHUYEN_UNC.has(nccChuan)
    });
  }
}

/**
 * Phân tích các khoản thanh toán NCC cần tạo từ một phiếu UNC (hỗ trợ cả đơn 1 SP và nhiều SP).
 */
function tinhPhanBoChuyenNcc(order, phieu) {
  const tongPhieuRaw = Number(phieu?.soTien || 0);
  const tongPhieu = Number.isFinite(tongPhieuRaw) && tongPhieuRaw > 0 ? tongPhieuRaw : 0;
  const dsSp = Array.isArray(order?.chiTietSanPham)
    ? order.chiTietSanPham
    : (Array.isArray(order?.chiTietNcc) ? order.chiTietNcc : []);
  const nccDon = String(order?.NCC || '').trim();
  const laPhieuMoi = phieu?.loai === 'moi' || Boolean(phieu?.maPhieu);
  const phanBoList = Array.isArray(phieu?.phanBo) ? phieu.phanBo : [];

  const nhomTheoNcc = new Map();
  let thieuPhanBoNhieuNcc = false;

  if (laPhieuMoi || phanBoList.length > 0) {
    const spTheoMaDong = new Map();
    dsSp.forEach(sp => {
      const maDong = String(sp?.maDong || '').trim();
      if (maDong) spTheoMaDong.set(maDong, sp);
    });
    phanBoList.forEach(pb => {
      const soTien = Number(pb?.soTien || 0);
      if (!Number.isFinite(soTien) || soTien <= 0) return;
      const maDong = String(pb?.maDong || '').trim();
      const dong = maDong ? spTheoMaDong.get(maDong) : null;
      const supplier = String(dong?.ncc || nccDon).trim();
      themNhomNcc(nhomTheoNcc, supplier, soTien);
    });
  }

  if (nhomTheoNcc.size === 0) {
    const nccDuyNhat = new Map();
    const layTuSp = laPhieuMoi || (!nccDon && dsSp.length > 0);
    if (layTuSp) {
      dsSp.forEach(sp => {
        const supplier = String(sp?.ncc || '').trim();
        const nccChuan = chuanHoaNcc(supplier);
        if (nccChuan && !nccDuyNhat.has(nccChuan)) nccDuyNhat.set(nccChuan, supplier);
      });
    }
    if (nccDuyNhat.size === 0 && nccDon) {
      const nccChuan = chuanHoaNcc(nccDon);
      if (nccChuan) nccDuyNhat.set(nccChuan, nccDon);
    }

    if (nccDuyNhat.size === 1 && tongPhieu > 0) {
      const [onlySupplier] = nccDuyNhat.values();
      themNhomNcc(nhomTheoNcc, onlySupplier, tongPhieu);
    } else if (nccDuyNhat.size >= 2) {
      thieuPhanBoNhieuNcc = true;
    }
  }

  const tatCa = Array.from(nhomTheoNcc.values());
  let chuaPhanBo = 0;

  if (tatCa.length === 1) {
    tatCa[0].amount = tongPhieu;
    chuaPhanBo = 0;
  } else if (tatCa.length > 1) {
    const tongDaPhanBo = tatCa.reduce((sum, item) => sum + item.amount, 0);
    chuaPhanBo = Math.max(0, tongPhieu - tongDaPhanBo);
  }

  const duDieuKien = tatCa.filter(item => item.eligible && item.amount > 0);
  const khongDuDieuKien = tatCa.filter(item => !item.eligible && item.amount > 0);
  const tongChuyen = duDieuKien.reduce((sum, item) => sum + item.amount, 0);

  return {
    coTheChuyen: !thieuPhanBoNhieuNcc && duDieuKien.length > 0,
    nhieuNcc: tatCa.length > 1 || thieuPhanBoNhieuNcc,
    tongPhieu,
    tongChuyen,
    chuaPhanBo,
    duDieuKien,
    khongDuDieuKien,
    thieuPhanBoNhieuNcc
  };
}

module.exports = {
  NCC_DUOC_CHUYEN_UNC,
  chuanHoaNcc,
  laNccDuocChuyen,
  tachMaPhieuGoc,
  taoDieuKienDaChuyenNcc,
  tinhPhanBoChuyenNcc
};
