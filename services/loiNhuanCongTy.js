const mongoose = require('mongoose');
const ExcelJS = require('exceljs');
const DanhMucLoiNhuan = require('../models/DanhMucLoiNhuan');
const GiaoDichLoiNhuan = require('../models/GiaoDichLoiNhuan');
const CauHinhLoiNhuan = require('../models/CauHinhLoiNhuan');
const SupplierPayment = require('../models/SupplierPayment');
const EmployeePayment = require('../models/EmployeePayment');

const NHOM_LOI_NHUAN = {
  THUC_THU: { maNhom: 'THUC_THU', kyHieu: 'I', tenNhom: 'Thực Thu Công Ty', loai: 'THU', thuTu: 1 },
  GIA_VON: { maNhom: 'GIA_VON', kyHieu: 'II', tenNhom: 'Giá Vốn & Chi Phí Trực Tiếp', loai: 'CHI', thuTu: 2 },
  NHAN_SU: { maNhom: 'NHAN_SU', kyHieu: 'III.A', tenNhom: 'Chi Phí Nhân Sự', loai: 'CHI', thuTu: 3 },
  VAN_PHONG: { maNhom: 'VAN_PHONG', kyHieu: 'III.B', tenNhom: 'Chi Phí Văn Phòng & Hạ Tầng', loai: 'CHI', thuTu: 4 },
  BAN_HANG: { maNhom: 'BAN_HANG', kyHieu: 'III.C', tenNhom: 'Chi Phí Bán Hàng & Marketing', loai: 'CHI', thuTu: 5 },
  QUAN_LY_KHAC: { maNhom: 'QUAN_LY_KHAC', kyHieu: 'III.D', tenNhom: 'Chi Phí Quản Lý, Thuế & Tài Chính', loai: 'CHI', thuTu: 6 }
};

const DANH_SACH_NHOM = Object.values(NHOM_LOI_NHUAN).sort((a, b) => a.thuTu - b.thuTu);
const NHOM_CHI_PHI = DANH_SACH_NHOM.filter(nhom => nhom.loai === 'CHI');

const DANH_MUC_MAC_DINH = [
  // I. Thực thu công ty
  {
    ma: 'THU_DON_HANG',
    maChiTieu: '11',
    ten: 'Thực thu từ đơn hàng (ERP)',
    loai: 'THU',
    nhom: 'THUC_THU',
    laCoDinh: false,
    laHeThong: true,
    nguonTuDong: 'ERP_THUC_THU_DON',
    thuTu: 10,
    moTa: 'Tự động tổng hợp tiền khách đã thanh toán / thực thu từ đơn hàng trong hệ thống ERP.'
  },
  {
    ma: 'THU_CONG_NO_CU',
    maChiTieu: '12',
    ten: 'Thu hồi công nợ kỳ trước / ngoài hệ thống',
    loai: 'THU',
    nhom: 'THUC_THU',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 20,
    moTa: 'Các khoản thu hồi công nợ cũ hoặc thu ngoài sổ đơn hàng.'
  },
  {
    ma: 'THU_TAI_CHINH',
    maChiTieu: '13',
    ten: 'Doanh thu tài chính (lãi ngân hàng, chiết khấu)',
    loai: 'THU',
    nhom: 'THUC_THU',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 30,
    moTa: 'Lãi tiền gửi ngân hàng, hoàn phí hoặc chiết khấu thanh toán được hưởng.'
  },
  {
    ma: 'THU_KHAC',
    maChiTieu: '14',
    ten: 'Thực thu khác',
    loai: 'THU',
    nhom: 'THUC_THU',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 40,
    moTa: 'Các khoản thu nhập khác phát sinh trong kỳ.'
  },

  // II. Giá vốn & chi phí trực tiếp
  {
    ma: 'CP_NCC',
    maChiTieu: '21',
    ten: 'Chi phí Nhà Cung Cấp (Giá vốn dịch vụ)',
    loai: 'CHI',
    nhom: 'GIA_VON',
    laCoDinh: false,
    laHeThong: true,
    nguonTuDong: 'ERP_GIA_VON_NCC',
    thuTu: 110,
    moTa: 'Chi phí phải đóng / đã thanh toán cho nhà cung cấp theo cấu hình nguồn dữ liệu ERP.'
  },
  {
    ma: 'CP_TOKEN',
    maChiTieu: '22',
    ten: 'Chi phí mua Token / Thiết bị đầu vào',
    loai: 'CHI',
    nhom: 'GIA_VON',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 120,
    moTa: 'Chi phí nhập phôi token, thiết bị đầu vào phục vụ đơn hàng.'
  },
  {
    ma: 'CP_HO_SO_GIAO_NHAN',
    maChiTieu: '23',
    ten: 'Chi phí hồ sơ & Chuyển phát nhanh',
    loai: 'CHI',
    nhom: 'GIA_VON',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 130,
    moTa: 'Cước chuyển phát, ship hỏa tốc, phí công chứng, xử lý hồ sơ trực tiếp.'
  },
  {
    ma: 'CP_TRUC_TIEP_KHAC',
    maChiTieu: '24',
    ten: 'Chi phí trực tiếp khác',
    loai: 'CHI',
    nhom: 'GIA_VON',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 140,
    moTa: 'Chi phí trực tiếp khác gắn liền với việc cung cấp dịch vụ.'
  },

  // III.A. Chi phí nhân sự
  {
    ma: 'CP_LUONG',
    maChiTieu: '31',
    ten: 'Lương cơ bản & Phụ cấp nhân viên',
    loai: 'CHI',
    nhom: 'NHAN_SU',
    laCoDinh: true,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 210,
    moTa: 'Quỹ lương cứng, phụ cấp ăn trưa, xăng xe, điện thoại hàng tháng.'
  },
  {
    ma: 'CP_HOA_HONG',
    maChiTieu: '32',
    ten: 'Hoa hồng & Thưởng doanh số / KPI',
    loai: 'CHI',
    nhom: 'NHAN_SU',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 220,
    moTa: 'Hoa hồng kinh doanh, thưởng nóng, thưởng KPI theo tháng/quý.'
  },
  {
    ma: 'CP_BAO_HIEM',
    maChiTieu: '33',
    ten: 'BHXH, BHYT, BHTN & Công đoàn',
    loai: 'CHI',
    nhom: 'NHAN_SU',
    laCoDinh: true,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 230,
    moTa: 'Phần bảo hiểm bắt buộc doanh nghiệp đóng cho người lao động.'
  },
  {
    ma: 'CP_PHUC_LOI',
    maChiTieu: '34',
    ten: 'Phúc lợi, ăn trưa, đào tạo, nội bộ',
    loai: 'CHI',
    nhom: 'NHAN_SU',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 240,
    moTa: 'Liên hoan, sinh nhật, khám sức khỏe, đào tạo nhân sự.'
  },

  // III.B. Chi phí văn phòng & hạ tầng
  {
    ma: 'CP_MAT_BANG',
    maChiTieu: '41',
    ten: 'Thuê văn phòng / Mặt bằng',
    loai: 'CHI',
    nhom: 'VAN_PHONG',
    laCoDinh: true,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 310,
    moTa: 'Tiền thuê văn phòng, phí quản lý tòa nhà hàng tháng.'
  },
  {
    ma: 'CP_DIEN_NUOC_NET',
    maChiTieu: '42',
    ten: 'Điện, nước, internet, vệ sinh, gửi xe',
    loai: 'CHI',
    nhom: 'VAN_PHONG',
    laCoDinh: true,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 320,
    moTa: 'Chi phí tiện ích vận hành văn phòng cố định hàng tháng.'
  },
  {
    ma: 'CP_PHAN_MEM',
    maChiTieu: '43',
    ten: 'Phần mềm, Server, Cloud, Tên miền, AI',
    loai: 'CHI',
    nhom: 'VAN_PHONG',
    laCoDinh: true,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 330,
    moTa: 'Hosting, MongoDB, Google Workspace, API AI, phần mềm kế toán.'
  },
  {
    ma: 'CP_VPP_THIET_BI',
    maChiTieu: '44',
    ten: 'Văn phòng phẩm, mua sắm & khấu hao thiết bị',
    loai: 'CHI',
    nhom: 'VAN_PHONG',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 340,
    moTa: 'Giấy in, mực in, máy tính, bàn ghế, sửa chữa thiết bị văn phòng.'
  },

  // III.C. Chi phí bán hàng & marketing
  {
    ma: 'CP_MARKETING',
    maChiTieu: '51',
    ten: 'Quảng cáo & Marketing (Ads, truyền thông)',
    loai: 'CHI',
    nhom: 'BAN_HANG',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 410,
    moTa: 'Facebook Ads, Google Ads, TikTok, thiết kế truyền thông, SEO.'
  },
  {
    ma: 'CP_TIEP_KHACH_CTV',
    maChiTieu: '52',
    ten: 'Tiếp khách, chiết khấu CTV / Đối tác',
    loai: 'CHI',
    nhom: 'BAN_HANG',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 420,
    moTa: 'Chi phí gặp gỡ khách hàng, hoa hồng cộng tác viên, đối tác giới thiệu.'
  },

  // III.D. Chi phí quản lý, thuế & tài chính
  {
    ma: 'CP_THUE_LE_PHI',
    maChiTieu: '61',
    ten: 'Thuế (Môn bài, GTGT, TNDN) & Dịch vụ kế toán',
    loai: 'CHI',
    nhom: 'QUAN_LY_KHAC',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 510,
    moTa: 'Thuế môn bài, thuế GTGT/TNDN phải nộp, phí dịch vụ kế toán - kiểm toán.'
  },
  {
    ma: 'CP_NGAN_HANG',
    maChiTieu: '62',
    ten: 'Phí ngân hàng & Chi phí tài chính',
    loai: 'CHI',
    nhom: 'QUAN_LY_KHAC',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 520,
    moTa: 'Phí chuyển khoản, duy trì tài khoản, lãi vay ngân hàng (nếu có).'
  },
  {
    ma: 'CP_KHAC',
    maChiTieu: '63',
    ten: 'Chi phí phát sinh khác',
    loai: 'CHI',
    nhom: 'QUAN_LY_KHAC',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 530,
    moTa: 'Các khoản chi quản lý và phát sinh ngoài danh mục trên.'
  }
];

const CAU_HINH_MAC_DINH = {
  khoa: 'mac-dinh',
  tuDongThucThuDonHang: true,
  nguonChiPhiNcc: 'GIA_VON_DON_HANG'
};

function bieuThucTienAnToan(tenTruong) {
  return {
    $cond: [
      { $isNumber: `$${tenTruong}` },
      { $convert: { input: `$${tenTruong}`, to: 'double', onError: 0, onNull: 0 } },
      {
        $convert: {
          input: {
            $replaceAll: {
              input: {
                $replaceAll: {
                  input: { $convert: { input: `$${tenTruong}`, to: 'string', onError: '', onNull: '' } },
                  find: ',',
                  replacement: ''
                }
              },
              find: '.',
              replacement: ''
            }
          },
          to: 'double',
          onError: 0,
          onNull: 0
        }
      }
    ]
  };
}

function bieuThucTienNhieuTruong(danhSachTruong) {
  let bieuThuc = 0;
  for (let i = danhSachTruong.length - 1; i >= 0; i -= 1) {
    const truong = danhSachTruong[i];
    bieuThuc = {
      $cond: [
        {
          $and: [
            { $ne: [{ $type: `$${truong}` }, 'missing'] },
            { $ne: [`$${truong}`, null] },
            { $ne: [`$${truong}`, ''] }
          ]
        },
        bieuThucTienAnToan(truong),
        bieuThuc
      ]
    };
  }
  return bieuThuc;
}

async function damBaoDanhMucMacDinh() {
  const soLuong = await DanhMucLoiNhuan.countDocuments();
  if (soLuong > 0) return;
  try {
    await DanhMucLoiNhuan.insertMany(DANH_MUC_MAC_DINH, { ordered: false });
  } catch (error) {
    if (error?.code !== 11000 && !String(error?.message || '').includes('E11000')) {
      throw error;
    }
  }
}

async function layCauHinhLoiNhuan() {
  const cauHinh = await CauHinhLoiNhuan.findOne({ khoa: 'mac-dinh' }).lean();
  if (!cauHinh) return { ...CAU_HINH_MAC_DINH };
  return {
    khoa: 'mac-dinh',
    tuDongThucThuDonHang: cauHinh.tuDongThucThuDonHang !== false,
    nguonChiPhiNcc: ['GIA_VON_DON_HANG', 'THUC_CHI_NCC', 'NHAP_TAY'].includes(cauHinh.nguonChiPhiNcc)
      ? cauHinh.nguonChiPhiNcc
      : 'GIA_VON_DON_HANG',
    nguoiCapNhat: cauHinh.nguoiCapNhat || '',
    updatedAt: cauHinh.updatedAt || null
  };
}

function boLocKyThanhToanTheoNam(nam) {
  const namSau = nam + 1;
  return {
    $or: [
      { paymentPeriod: { $gte: `${nam}-01`, $lt: `${namSau}-01` } },
      {
        $and: [
          { paymentPeriod: { $in: ['', null] } },
          { paymentDate: { $gte: `${nam}-01-01`, $lt: `${namSau}-01-01` } }
        ]
      }
    ]
  };
}

function bieuThucThangThanhToan() {
  return {
    $convert: {
      input: {
        $substrCP: [
          {
            $cond: [
              { $and: [{ $ne: ['$paymentPeriod', null] }, { $ne: ['$paymentPeriod', ''] }] },
              { $toString: '$paymentPeriod' },
              { $toString: { $ifNull: ['$paymentDate', ''] } }
            ]
          },
          5,
          2
        ]
      },
      to: 'int',
      onError: 0,
      onNull: 0
    }
  };
}

async function tongHopErpTheoNam(nam) {
  const DonHangModel = mongoose.models['GS-DONHANG'] || require('../models/Order');
  const tuNgay = new Date(Date.UTC(nam, 0, 1));
  const denNgay = new Date(Date.UTC(nam + 1, 0, 1));

  const thucThuExpr = bieuThucTienNhieuTruong(['KH Thanh Toán', 'Thực Thu']);
  const doanhSoExpr = bieuThucTienAnToan('Thành Tiền');
  const giaVonNccExpr = bieuThucTienNhieuTruong(['THỰC CÔNG NỢ CTY', 'THỰC CÔNG NỢ CÔNG TY', 'Thực Đóng Công Ty']);
  const thucThuGocExpr = bieuThucTienAnToan('Thực Thu');
  const khThanhToanExpr = bieuThucTienAnToan('KH Thanh Toán');
  const congNoKhachExpr = {
    $cond: [
      { $and: [{ $ne: [{ $type: '$Còn lại' }, 'missing'] }, { $ne: ['$Còn lại', null] }] },
      { $max: [0, bieuThucTienAnToan('Còn lại')] },
      { $max: [0, { $subtract: [thucThuGocExpr, khThanhToanExpr] }] }
    ]
  };

  const [donHangTheoThang, chiNccTheoThang, chiNvTheoThang] = await Promise.all([
    DonHangModel.aggregate([
      {
        $match: {
          registeredAtDate: { $gte: tuNgay, $lt: denNgay },
          'TÌNH TRẠNG': { $not: /hủy|huỷ|cancel|từ chối/i },
          $or: [{ archivedAt: null }, { archivedAt: { $exists: false } }]
        }
      },
      {
        $group: {
          _id: { $month: '$registeredAtDate' },
          soDon: { $sum: 1 },
          doanhSo: { $sum: doanhSoExpr },
          thucThuDon: { $sum: thucThuExpr },
          giaVonNcc: { $sum: giaVonNccExpr },
          congNoKhach: { $sum: congNoKhachExpr }
        }
      }
    ]).option({ maxTimeMS: 15000 }),
    SupplierPayment.aggregate([
      { $match: boLocKyThanhToanTheoNam(nam) },
      { $group: { _id: bieuThucThangThanhToan(), tongTien: { $sum: { $ifNull: ['$amount', 0] } } } }
    ]).option({ maxTimeMS: 15000 }),
    EmployeePayment.aggregate([
      { $match: boLocKyThanhToanTheoNam(nam) },
      { $group: { _id: bieuThangSafeExpr(), tongTien: { $sum: { $ifNull: ['$amount', 0] } } } }
    ]).option({ maxTimeMS: 15000 })
  ]);

  const ketQua = Array.from({ length: 12 }, (_, idx) => ({
    thang: idx + 1,
    soDon: 0,
    doanhSo: 0,
    thucThuDon: 0,
    giaVonNcc: 0,
    congNoKhach: 0,
    thucChiNcc: 0,
    thucChiNhanVien: 0
  }));

  donHangTheoThang.forEach(item => {
    const idx = Number(item?._id) - 1;
    if (idx >= 0 && idx < 12) {
      ketQua[idx].soDon = Math.round(Number(item.soDon || 0));
      ketQua[idx].doanhSo = Math.round(Number(item.doanhSo || 0));
      ketQua[idx].thucThuDon = Math.round(Number(item.thucThuDon || 0));
      ketQua[idx].giaVonNcc = Math.round(Number(item.giaVonNcc || 0));
      ketQua[idx].congNoKhach = Math.round(Number(item.congNoKhach || 0));
    }
  });

  chiNccTheoThang.forEach(item => {
    const idx = Number(item?._id) - 1;
    if (idx >= 0 && idx < 12) {
      ketQua[idx].thucChiNcc = Math.round(Number(item.tongTien || 0));
    }
  });

  chiNvTheoThang.forEach(item => {
    const idx = Number(item?._id) - 1;
    if (idx >= 0 && idx < 12) {
      ketQua[idx].thucChiNhanVien = Math.round(Number(item.tongTien || 0));
    }
  });

  return ketQua;
}

function bieuThangSafeExpr() {
  return bieuThangThanhToanSafe();
}

function bieuThangThanhToanSafe() {
  return bieuThucThangThanhToan();
}

async function tongHopGiaoDichTheoNam(nam) {
  return GiaoDichLoiNhuan.aggregate([
    { $match: { nam } },
    {
      $group: {
        _id: { khoanMucId: '$khoanMucId', thang: '$thang' },
        tongTien: { $sum: '$soTien' },
        soPhieu: { $sum: 1 }
      }
    }
  ]).option({ maxTimeMS: 15000 });
}

function lamTronPhanTram(tuSo, mauSo) {
  const mau = Number(mauSo || 0);
  if (!mau) return 0;
  return Math.round((Number(tuSo || 0) / mau) * 1000) / 10;
}

function tinhTongMang(mang) {
  return mang.reduce((tong, giaTri) => tong + Number(giaTri || 0), 0);
}

function congMang(mangA, mangB) {
  return mangA.map((giaTri, idx) => Number(giaTri || 0) + Number(mangB[idx] || 0));
}

function truMang(mangA, mangB) {
  return mangA.map((giaTri, idx) => Number(giaTri || 0) - Number(mangB[idx] || 0));
}

function taoBanDoGiaoDich(tongHopGiaoDich = []) {
  const banDo = new Map();
  tongHopGiaoDich.forEach(item => {
    const khoanMucId = String(item?._id?.khoanMucId || item?.khoanMucId || '');
    const thang = Number(item?._id?.thang || item?.thang || 0);
    if (!khoanMucId || thang < 1 || thang > 12) return;
    if (!banDo.has(khoanMucId)) {
      banDo.set(khoanMucId, {
        tien: Array(12).fill(0),
        soPhieu: Array(12).fill(0)
      });
    }
    const muc = banDo.get(khoanMucId);
    muc.tien[thang - 1] += Math.round(Number(item.tongTien || 0));
    muc.soPhieu[thang - 1] += Number(item.soPhieu || 0);
  });
  return banDo;
}

function tinhMaTranLoiNhuan({
  nam,
  thang,
  danhMuc = [],
  tongHopGiaoDich = [],
  thamKhaoErp = [],
  cauHinh = CAU_HINH_MAC_DINH,
  thamKhaoThangTruocNamTruoc = null
}) {
  const banDoGd = taoBanDoGiaoDich(tongHopGiaoDich);
  const erpChuan = Array.from({ length: 12 }, (_, idx) => {
    const duLieuThang = thamKhaoErp[idx] || {};
    return {
      thang: idx + 1,
      soDon: Number(duLieuThang.soDon || 0),
      doanhSo: Number(duLieuThang.doanhSo || 0),
      thucThuDon: Number(duLieuThang.thucThuDon || 0),
      giaVonNcc: Number(duLieuThang.giaVonNcc || 0),
      congNoKhach: Number(duLieuThang.congNoKhach || 0),
      thucChiNcc: Number(duLieuThang.thucChiNcc || 0),
      thucChiNhanVien: Number(duLieuThang.thucChiNhanVien || 0)
    };
  });

  const cacKhoanDaTinh = danhMuc.map(muc => {
    const idStr = String(muc._id || muc.ma || '');
    const gd = banDoGd.get(idStr) || { tien: Array(12).fill(0), soPhieu: Array(12).fill(0) };
    const tuDongTheoThang = Array.from({ length: 12 }, (_, idx) => {
      if (muc.nguonTuDong === 'ERP_THUC_THU_DON') {
        return cauHinh.tuDongThucThuDonHang ? erpChuan[idx].thucThuDon : 0;
      }
      if (muc.nguonTuDong === 'ERP_GIA_VON_NCC') {
        if (cauHinh.nguonChiPhiNcc === 'GIA_VON_DON_HANG') return erpChuan[idx].giaVonNcc;
        if (cauHinh.nguonChiPhiNcc === 'THUC_CHI_NCC') return erpChuan[idx].thucChiNcc;
        return 0;
      }
      return 0;
    });
    const nhapTayTheoThang = gd.tien.slice();
    const giaTriTheoThang = congMang(tuDongTheoThang, nhapTayTheoThang);
    const tongNam = tinhTongMang(giaTriTheoThang);
    const tongTuDong = tinhTongMang(tuDongTheoThang);
    const tongNhapTay = tinhTongMang(nhapTayTheoThang);

    return {
      _id: idStr,
      ma: muc.ma,
      maChiTieu: muc.maChiTieu || '',
      ten: muc.ten,
      loai: muc.loai,
      nhom: muc.nhom,
      laCoDinh: Boolean(muc.laCoDinh),
      laHeThong: Boolean(muc.laHeThong),
      nguonTuDong: muc.nguonTuDong || 'NHAP_TAY',
      thuTu: Number(muc.thuTu || 100),
      moTa: muc.moTa || '',
      dangHoatDong: muc.dangHoatDong !== false,
      tuDongTheoThang,
      nhapTayTheoThang,
      giaTriTheoThang,
      soPhieuTheoThang: gd.soPhieu.slice(),
      tongNam,
      tongTuDong,
      tongNhapTay
    };
  });

  const cacNhom = DANH_SACH_NHOM.map(thongTinNhom => {
    const khoanMucTrongNhom = cacKhoanDaTinh
      .filter(km => km.nhom === thongTinNhom.maNhom && (km.dangHoatDong || km.tongNam > 0))
      .sort((a, b) => (a.thuTu - b.thuTu) || a.ten.localeCompare(b.ten, 'vi'));

    const tongTheoThang = Array(12).fill(0);
    khoanMucTrongNhom.forEach(km => {
      for (let i = 0; i < 12; i += 1) {
        tongTheoThang[i] += km.giaTriTheoThang[i];
      }
    });

    return {
      ...thongTinNhom,
      khoanMuc: khoanMucTrongNhom,
      tongTheoThang,
      tongNam: tinhTongMang(tongTheoThang)
    };
  });

  const timNhom = maNhom => cacNhom.find(n => n.maNhom === maNhom) || { tongTheoThang: Array(12).fill(0), tongNam: 0 };

  const tongThucThuTheoThang = timNhom('THUC_THU').tongTheoThang.slice();
  const tongGiaVonTheoThang = timNhom('GIA_VON').tongTheoThang.slice();
  const loiNhuanGopTheoThang = truMang(tongThucThuTheoThang, tongGiaVonTheoThang);

  const tongChiPhiVanHanhTheoThang = Array(12).fill(0);
  ['NHAN_SU', 'VAN_PHONG', 'BAN_HANG', 'QUAN_LY_KHAC'].forEach(maNhom => {
    const mangNhom = timNhom(maNhom).tongTheoThang;
    for (let i = 0; i < 12; i += 1) {
      tongChiPhiVanHanhTheoThang[i] += mangNhom[i];
    }
  });

  const tongChiPhiTheoThang = congMang(tongGiaVonTheoThang, tongChiPhiVanHanhTheoThang);
  const loiNhuanThucTeTheoThang = truMang(tongThucThuTheoThang, tongChiPhiTheoThang);

  const tongThucThuNam = tinhTongMang(tongThucThuTheoThang);
  const tongGiaVonNam = tinhTongMang(tongGiaVonTheoThang);
  const loiNhuanGopNam = tongThucThuNam - tongGiaVonNam;
  const tongChiPhiVanHanhNam = tinhTongMang(tongChiPhiVanHanhTheoThang);
  const tongChiPhiNam = tongGiaVonNam + tongChiPhiVanHanhNam;
  const loiNhuanThucTeNam = tongThucThuNam - tongChiPhiNam;

  // Gắn % Thực thu cho từng nhóm và từng khoản mục
  cacNhom.forEach(nhom => {
    nhom.tyLeThucThuNam = lamTronPhanTram(nhom.tongNam, tongThucThuNam);
    nhom.khoanMuc.forEach(km => {
      km.tyLeThucThuNam = lamTronPhanTram(km.tongNam, tongThucThuNam);
    });
  });

  const bienLoiNhuanGopTheoThang = tongThucThuTheoThang.map((thu, idx) => lamTronPhanTram(loiNhuanGopTheoThang[idx], thu));
  const bienLoiNhuanRongTheoThang = tongThucThuTheoThang.map((thu, idx) => lamTronPhanTram(loiNhuanThucTeTheoThang[idx], thu));

  const chiSoThang = Math.max(0, Math.min(11, Number(thang || 1) - 1));
  const taoChiSoKy = idx => ({
    thang: idx + 1,
    thucThu: tongThucThuTheoThang[idx],
    giaVon: tongGiaVonTheoThang[idx],
    loiNhuanGop: loiNhuanGopTheoThang[idx],
    chiPhiVanHanh: tongChiPhiVanHanhTheoThang[idx],
    tongChiPhi: tongChiPhiTheoThang[idx],
    loiNhuanThucTe: loiNhuanThucTeTheoThang[idx],
    bienLoiNhuanGop: bienLoiNhuanGopTheoThang[idx],
    bienLoiNhuanRong: bienLoiNhuanRongTheoThang[idx],
    thucThuErp: cauHinh.tuDongThucThuDonHang ? erpChuan[idx].thucThuDon : 0,
    thucThuKhac: tongThucThuTheoThang[idx] - (cauHinh.tuDongThucThuDonHang ? erpChuan[idx].thucThuDon : 0)
  });

  const hienTai = taoChiSoKy(chiSoThang);
  const thangTruoc = chiSoThang > 0
    ? taoChiSoKy(chiSoThang - 1)
    : (thamKhaoThangTruocNamTruoc || {
      thang: 12,
      thucThu: 0,
      giaVon: 0,
      loiNhuanGop: 0,
      chiPhiVanHanh: 0,
      tongChiPhi: 0,
      loiNhuanThucTe: 0,
      bienLoiNhuanGop: 0,
      bienLoiNhuanRong: 0,
      thucThuErp: 0,
      thucThuKhac: 0
    });

  const luyKeThucThu = tinhTongMang(tongThucThuTheoThang.slice(0, chiSoThang + 1));
  const luyKeGiaVon = tinhTongMang(tongGiaVonTheoThang.slice(0, chiSoThang + 1));
  const luyKeChiPhiVanHanh = tinhTongMang(tongChiPhiVanHanhTheoThang.slice(0, chiSoThang + 1));
  const luyKeTongChiPhi = luyKeGiaVon + luyKeChiPhiVanHanh;
  const luyKeLoiNhuanGop = luyKeThucThu - luyKeGiaVon;
  const luyKeLoiNhuanThucTe = luyKeThucThu - luyKeTongChiPhi;

  const luyKeNam = {
    denThang: chiSoThang + 1,
    thucThu: luyKeThucThu,
    giaVon: luyKeGiaVon,
    loiNhuanGop: luyKeLoiNhuanGop,
    chiPhiVanHanh: luyKeChiPhiVanHanh,
    tongChiPhi: luyKeTongChiPhi,
    loiNhuanThucTe: luyKeLoiNhuanThucTe,
    bienLoiNhuanGop: lamTronPhanTram(luyKeLoiNhuanGop, luyKeThucThu),
    bienLoiNhuanRong: lamTronPhanTram(luyKeLoiNhuanThucTe, luyKeThucThu)
  };

  const taoCoCauChiPhi = laySoTien => NHOM_CHI_PHI.map(thongTinNhom => {
    const nhom = timNhom(thongTinNhom.maNhom);
    const soTien = laySoTien(nhom);
    return {
      maNhom: thongTinNhom.maNhom,
      kyHieu: thongTinNhom.kyHieu,
      tenNhom: thongTinNhom.tenNhom,
      soTien,
      tyTrongChiPhi: 0,
      tyLeThucThu: 0
    };
  });

  const coCauNam = taoCoCauChiPhi(nhom => nhom.tongNam);
  coCauNam.forEach(item => {
    item.tyTrongChiPhi = lamTronPhanTram(item.soTien, tongChiPhiNam);
    item.tyLeThucThu = lamTronPhanTram(item.soTien, tongThucThuNam);
  });

  const coCauThang = taoCoCauChiPhi(nhom => nhom.tongTheoThang[chiSoThang]);
  coCauThang.forEach(item => {
    item.tyTrongChiPhi = lamTronPhanTram(item.soTien, hienTai.tongChiPhi);
    item.tyLeThucThu = lamTronPhanTram(item.soTien, hienTai.thucThu);
  });

  return {
    nam: Number(nam),
    thang: chiSoThang + 1,
    cauHinh,
    cacNhom,
    tongHopTheoThang: {
      thucThu: tongThucThuTheoThang,
      giaVon: tongGiaVonTheoThang,
      loiNhuanGop: loiNhuanGopTheoThang,
      chiPhiVanHanh: tongChiPhiVanHanhTheoThang,
      tongChiPhi: tongChiPhiTheoThang,
      loiNhuanThucTe: loiNhuanThucTeTheoThang,
      bienLoiNhuanGop: bienLoiNhuanGopTheoThang,
      bienLoiNhuanRong: bienLoiNhuanRongTheoThang
    },
    tongHopNam: {
      thucThu: tongThucThuNam,
      giaVon: tongGiaVonNam,
      loiNhuanGop: loiNhuanGopNam,
      chiPhiVanHanh: tongChiPhiVanHanhNam,
      tongChiPhi: tongChiPhiNam,
      loiNhuanThucTe: loiNhuanThucTeNam,
      bienLoiNhuanGop: lamTronPhanTram(loiNhuanGopNam, tongThucThuNam),
      bienLoiNhuanRong: lamTronPhanTram(loiNhuanThucTeNam, tongThucThuNam),
      thucThuErp: cauHinh.tuDongThucThuDonHang ? erpChuan.reduce((s, t) => s + t.thucThuDon, 0) : 0,
      doanhSoErp: erpChuan.reduce((s, t) => s + t.doanhSo, 0),
      congNoKhachErp: erpChuan.reduce((s, t) => s + t.congNoKhach, 0),
      thucChiNccErp: erpChuan.reduce((s, t) => s + t.thucChiNcc, 0),
      thucChiNhanVienErp: erpChuan.reduce((s, t) => s + t.thucChiNhanVien, 0)
    },
    tongHopThang: {
      hienTai,
      thangTruoc,
      luyKeNam
    },
    coCauChiPhi: {
      theoNam: coCauNam,
      theoThang: coCauThang
    },
    thamKhaoErp: erpChuan
  };
}

function tinhNgayDichSaoChep(ngayGoc, denNam, denThang) {
  const goc = ngayGoc instanceof Date ? ngayGoc : new Date(ngayGoc);
  const ngayTrongThang = Number.isNaN(goc.getTime()) ? 1 : goc.getUTCDate();
  const ngayCuoiThangDich = new Date(Date.UTC(denNam, denThang, 0)).getUTCDate();
  const ngayChuan = Math.min(ngayTrongThang, ngayCuoiThangDich);
  return new Date(Date.UTC(denNam, denThang - 1, ngayChuan));
}

function moTaNguonErp(cauHinh = {}) {
  const phanThu = cauHinh.tuDongThucThuDonHang
    ? 'Thực thu đơn hàng: Tự động lấy từ ERP (KH Thanh Toán / Thực Thu)'
    : 'Thực thu đơn hàng: Nhập tay hoàn toàn';
  const phanChiNcc = cauHinh.nguonChiPhiNcc === 'GIA_VON_DON_HANG'
    ? 'Giá vốn NCC: Giá vốn đơn hàng ERP (THỰC CÔNG NỢ CTY)'
    : cauHinh.nguonChiPhiNcc === 'THUC_CHI_NCC'
      ? 'Giá vốn NCC: Thực chi thanh toán NCC (SUPPLIER_PAYMENTS)'
      : 'Giá vốn NCC: Nhập tay hoàn toàn';
  return `${phanThu} | ${phanChiNcc}`;
}

async function taoWorkbookExcelLoiNhuan({ baoCao, giaoDich = [] }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GoldenSign ERP';
  workbook.created = new Date();

  // Sheet 1: Báo cáo P&L theo chiều dọc
  const sheetPnl = workbook.addWorksheet(`Bao cao P&L ${baoCao.nam}`, {
    views: [{ state: 'frozen', xSplit: 2, ySplit: 4 }]
  });

  sheetPnl.mergeCells('A1:P1');
  const titleCell = sheetPnl.getCell('A1');
  titleCell.value = `BÁO CÁO LỢI NHUẬN CÔNG TY (P&L) — NĂM ${baoCao.nam}`;
  titleCell.font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  sheetPnl.getRow(1).height = 28;

  sheetPnl.mergeCells('A2:P2');
  const noteCell = sheetPnl.getCell('A2');
  noteCell.value = `Đơn vị tính: VNĐ | ${moTaNguonErp(baoCao.cauHinh)}`;
  noteCell.font = { name: 'Arial', size: 10, italic: true, color: { argb: 'FF475569' } };
  sheetPnl.getRow(2).height = 20;

  const headers = [
    'Mã CT',
    'Khoản mục Thu / Chi & Chỉ tiêu Lợi nhuận',
    ...Array.from({ length: 12 }, (_, idx) => `Tháng ${idx + 1}`),
    'Tổng Năm',
    '% Thực thu'
  ];
  const headerRow = sheetPnl.getRow(4);
  headerRow.values = headers;
  headerRow.height = 24;
  headerRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = {
      vertical: 'middle',
      horizontal: colNumber <= 2 ? 'left' : 'right'
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FF0F766E' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
    };
  });

  const dinhDangDong = (row, { bgHex = null, bold = false, fontHex = 'FF0F172A', doubleBottom = false, isPercent = false } = {}) => {
    row.height = bold ? 22 : 20;
    row.eachCell((cell, colNumber) => {
      cell.font = { name: 'Arial', size: 10, bold, color: { argb: fontHex } };
      if (bgHex) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: doubleBottom ? 'double' : 'thin', color: { argb: doubleBottom ? 'FF0F172A' : 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
      if (colNumber <= 2) {
        cell.alignment = { vertical: 'middle', horizontal: colNumber === 1 ? 'center' : 'left' };
      } else if (colNumber === 16 || isPercent) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '0.0"%"';
      } else {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '#,##0';
      }
    });
  };

  const themDongChiTieu = (ma, ten, mangThang, tongNam, tyLeThucThu, style = {}) => {
    const row = sheetPnl.addRow([
      ma,
      ten,
      ...mangThang.map(v => Number(v || 0)),
      Number(tongNam || 0),
      Number(tyLeThucThu || 0)
    ]);
    dinhDangDong(row, style);
    return row;
  };

  baoCao.cacNhom.forEach(nhom => {
    themDongChiTieu(
      nhom.kyHieu,
      `${nhom.kyHieu}. ${nhom.tenNhom.toUpperCase()}`,
      nhom.tongTheoThang,
      nhom.tongNam,
      nhom.tyLeThucThuNam,
      { bgHex: 'FFF1F5F9', bold: true, fontHex: 'FF0F172A' }
    );
    nhom.khoanMuc.forEach(km => {
      themDongChiTieu(
        km.maChiTieu || km.ma,
        `    ${km.ten}`,
        km.giaTriTheoThang,
        km.tongNam,
        km.tyLeThucThuNam,
        { bold: false }
      );
    });

    if (nhom.maNhom === 'GIA_VON') {
      themDongChiTieu(
        'LN1',
        'LỢI NHUẬN GỘP (I - II)',
        baoCao.tongHopTheoThang.loiNhuanGop,
        baoCao.tongHopNam.loiNhuanGop,
        baoCao.tongHopNam.bienLoiNhuanGop,
        { bgHex: 'FFCCFBF1', bold: true, fontHex: 'FF115E59' }
      );
    }
  });

  themDongChiTieu(
    'III',
    'TỔNG CHI PHÍ VẬN HÀNH (III.A + III.B + III.C + III.D)',
    baoCao.tongHopTheoThang.chiPhiVanHanh,
    baoCao.tongHopNam.chiPhiVanHanh,
    lamTronPhanTram(baoCao.tongHopNam.chiPhiVanHanh, baoCao.tongHopNam.thucThu),
    { bgHex: 'FFFEF3C7', bold: true, fontHex: 'FF92400E' }
  );

  themDongChiTieu(
    'TC',
    'TỔNG CHI PHÍ CÔNG TY (II + III)',
    baoCao.tongHopTheoThang.tongChiPhi,
    baoCao.tongHopNam.tongChiPhi,
    lamTronPhanTram(baoCao.tongHopNam.tongChiPhi, baoCao.tongHopNam.thucThu),
    { bgHex: 'FFFEE2E2', bold: true, fontHex: 'FF991B1B' }
  );

  const laLai = baoCao.tongHopNam.loiNhuanThucTe >= 0;
  themDongChiTieu(
    'LN',
    'LỢI NHUẬN THỰC TẾ (I - II - III)',
    baoCao.tongHopTheoThang.loiNhuanThucTe,
    baoCao.tongHopNam.loiNhuanThucTe,
    baoCao.tongHopNam.bienLoiNhuanRong,
    {
      bgHex: laLai ? 'FFDCFCE7' : 'FFFEE2E2',
      bold: true,
      fontHex: laLai ? 'FF14532D' : 'FF991B1B',
      doubleBottom: true
    }
  );

  themDongChiTieu(
    '%',
    'Biên lợi nhuận ròng (% / Thực thu)',
    baoCao.tongHopTheoThang.bienLoiNhuanRong,
    baoCao.tongHopNam.bienLoiNhuanRong,
    baoCao.tongHopNam.bienLoiNhuanRong,
    { bgHex: 'FFF8FAFC', bold: true, fontHex: 'FF334155', isPercent: true }
  );

  sheetPnl.getColumn(1).width = 10;
  sheetPnl.getColumn(2).width = 44;
  for (let c = 3; c <= 15; c += 1) sheetPnl.getColumn(c).width = 16;
  sheetPnl.getColumn(16).width = 12;

  // Sheet 2: Sổ chi tiết Thu - Chi
  const sheetSo = workbook.addWorksheet('So chi tiet Thu Chi', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });
  const headerSo = sheetSo.addRow([
    'STT',
    'Ngày phát sinh',
    'Kỳ hạch toán',
    'Loại',
    'Nhóm',
    'Khoản mục',
    'Diễn giải',
    'Đối tượng',
    'Hình thức TT',
    'Số chứng từ',
    'Số tiền (VNĐ)',
    'Ghi chú',
    'Người tạo'
  ]);
  headerSo.height = 24;
  headerSo.eachCell(cell => {
    cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const nhanHinhThuc = {
    CHUYEN_KHOAN: 'Chuyển khoản',
    TIEN_MAT: 'Tiền mặt',
    KHAC: 'Khác'
  };

  giaoDich.forEach((gd, index) => {
    const km = gd.khoanMucId && typeof gd.khoanMucId === 'object' ? gd.khoanMucId : {};
    const thongTinNhom = NHOM_LOI_NHUAN[km.nhom] || {};
    const ngayPs = gd.ngayPhatSinh ? new Date(gd.ngayPhatSinh).toISOString().slice(0, 10) : '';
    const row = sheetSo.addRow([
      index + 1,
      ngayPs,
      `${String(gd.thang).padStart(2, '0')}/${gd.nam}`,
      gd.loai === 'THU' ? 'Thực thu' : 'Chi phí',
      thongTinNhom.tenNhom || km.nhom || '',
      km.ten || gd.maKhoanMuc || '',
      gd.dienGiai || '',
      gd.doiTuong || '',
      nhanHinhThuc[gd.hinhThucThanhToan] || gd.hinhThucThanhToan || '',
      gd.soChungTu || '',
      Number(gd.soTien || 0),
      gd.ghiChu || '',
      gd.nguoiTao || ''
    ]);
    row.getCell(11).numFmt = '#,##0';
    row.getCell(11).alignment = { horizontal: 'right' };
  });

  [6, 14, 13, 10, 28, 32, 36, 22, 15, 16, 18, 28, 16].forEach((w, idx) => {
    sheetSo.getColumn(idx + 1).width = w;
  });

  return workbook;
}

module.exports = {
  NHOM_LOI_NHUAN,
  DANH_SACH_NHOM,
  NHOM_CHI_PHI,
  DANH_MUC_MAC_DINH,
  CAU_HINH_MAC_DINH,
  damBaoDanhMucMacDinh,
  layCauHinhLoiNhuan,
  tongHopErpTheoNam,
  tongHopGiaoDichTheoNam,
  tinhMaTranLoiNhuan,
  tinhNgayDichSaoChep,
  taoWorkbookExcelLoiNhuan,
  lamTronPhanTram
};
