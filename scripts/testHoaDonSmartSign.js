const assert = require('node:assert/strict');
const {
  layNgayGioVietNam,
  layThueSuatChiuThueTheoNgay,
  layKyHieuHoaDon,
  xacDinhNhomThueSanPham,
  chuanHoaThueSuatDong,
  chuyenThueSuatSangMaSmartSign,
  chuanHoaMstHoaDon,
  xayDungDuLieuHoaDonSmartSign
} = require('../services/hoaDonSmartSign');

// 1. Mốc thời gian Việt Nam (UTC+7): 2026-12-31T17:00:01Z == 2027-01-01T00:00:01+07:00
const truocMoc = new Date('2026-12-31T16:59:59Z'); // 23:59:59 31/12/2026 VN
const dungMoc = new Date('2026-12-31T17:00:01Z');  // 00:00:01 01/01/2027 VN
assert.equal(layNgayGioVietNam(truocMoc).ngayIso, '2026-12-31');
assert.equal(layNgayGioVietNam(dungMoc).ngayIso, '2027-01-01');
assert.equal(layThueSuatChiuThueTheoNgay(truocMoc), 8);
assert.equal(layThueSuatChiuThueTheoNgay(dungMoc), 10);
assert.equal(layKyHieuHoaDon(truocMoc, { kyHieuHoaDon: 'AUTO' }), 'C26TAA');
assert.equal(layKyHieuHoaDon(dungMoc, { kyHieuHoaDon: 'AUTO' }), 'C27TAA');
assert.equal(layKyHieuHoaDon(dungMoc, { kyHieuHoaDon: 'C27TBB' }), 'C27TBB');

// 2. Phân loại nhóm thuế mặc định từ SanPham.VAT & LOẠI SẢN PHẨM
assert.equal(xacDinhNhomThueSanPham({ vat: 8, loaiSanPham: 'HĐĐT' }), 'CHIU_THUE');
assert.equal(xacDinhNhomThueSanPham({ vat: 10, loaiSanPham: 'CHỮ KÝ SỐ' }), 'CHIU_THUE');
assert.equal(xacDinhNhomThueSanPham({ vat: 'KCT', loaiSanPham: 'CHỮ KÝ SỐ' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: 0, loaiSanPham: 'CHỮ KÝ SỐ' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'CHỮ KÝ SỐ' }), 'CHIU_THUE');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'HĐĐT' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'BHXH' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'FPT-GS eContract' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'Phần Mềm Kế Toán' }), 'KCT');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'LOGO' }), 'CHIU_THUE');
assert.equal(xacDinhNhomThueSanPham({ vat: undefined, loaiSanPham: 'Máy in bill' }), 'CHIU_THUE');

// 3. Chuẩn hóa MST (giữ dấu gạch chi nhánh 10-3 và CCCD 12 số)
assert.equal(chuanHoaMstHoaDon('0315505043'), '0315505043');
assert.equal(chuanHoaMstHoaDon('0315505043-1'), '0315505043-001');
assert.equal(chuanHoaMstHoaDon('0315505043001'), '0315505043-001');
assert.equal(chuanHoaMstHoaDon('079199001234'), '079199001234');

// 4. Tính giá sau thuế (SAU_THUE) 10% từ 01/01/2027
const hd10Sau = xayDungDuLieuHoaDonSmartSign({
  mst: '0315505043',
  tenCongTy: 'Công ty Test',
  diaChi: 'TP.HCM',
  ngayLap: '2027-01-01',
  cheDoGia: 'SAU_THUE',
  items: [{ tenSanPham: 'CKS VINA 1 năm', loaiSanPham: 'CHỮ KÝ SỐ', soLuong: 1, giaNhap: 1100000 }]
});
assert.equal(hd10Sau.payload.TTChung.KHHDon, 'C27TAA');
assert.equal(hd10Sau.payload.DSHHDVu.HHDVu[0].TSuat, 10);
assert.equal(hd10Sau.payload.DSHHDVu.HHDVu[0].ThTien, '1000000');
assert.equal(hd10Sau.payload.TToan.TgTThue10, '100000');
assert.equal(hd10Sau.payload.TToan.TgTTTBSo, '1100000');
assert.equal(hd10Sau.payload.TToan.TgTTTThue0, '0');
assert.equal(hd10Sau.payload.TToan.TgTTTBChu, 'Một triệu một trăm nghìn đồng');

// 5. Tính giá trước thuế (TRUOC_THUE) với làm tròn chính xác
const hd10Truoc = xayDungDuLieuHoaDonSmartSign({
  mst: '0315505043',
  tenCongTy: 'Công ty Test',
  diaChi: 'TP.HCM',
  ngayLap: '2027-01-15',
  cheDoGia: 'TRUOC_THUE',
  items: [{ tenSanPham: 'CKS VINA', thueSuat: 10, soLuong: 2, giaNhap: 500000 }]
});
assert.equal(hd10Truoc.summary.tongTruocThue, 1000000);
assert.equal(hd10Truoc.summary.tongTienThue, 100000);
assert.equal(hd10Truoc.summary.tongThanhToan, 1100000);

// 6. KCT map đúng TgTTTKCThue, KHÔNG điền nhầm sang TgTTTThue0
const hdKct = xayDungDuLieuHoaDonSmartSign({
  mst: '0315505043',
  tenCongTy: 'Công ty Test',
  tenKhachHang: 'Chị Thùy Lưu',
  diaChi: 'TP.HCM',
  ngayLap: '2027-01-15',
  items: [{ tenSanPham: 'Phần mềm HĐĐT 300 số', loaiSanPham: 'HĐĐT', soLuong: 1, giaNhap: 550000 }]
});
assert.equal(hdKct.payload.NMua.HVTNMHang, '');
assert.equal(hdKct.payload.DSHHDVu.HHDVu[0].TSuat, -1);
assert.equal(hdKct.payload.TToan.TgTTTKCThue, '550000');
assert.equal(hdKct.payload.TToan.TgTSKCThue, '550000');
assert.equal(hdKct.payload.TToan.TgTTTThue0, '0');
assert.equal(hdKct.payload.TToan.TgTSTCThue0, '0');
assert.equal(hdKct.payload.TToan.TSuat, '-1');
assert.equal(hdKct.summary.items[0].thueSuat, 'KCT');

// 7. Hóa đơn nhiều dòng kết hợp 10% + KCT
const hdHonHop = xayDungDuLieuHoaDonSmartSign({
  mst: '0315505043',
  tenCongTy: 'Công ty Hỗn Hợp',
  diaChi: 'Hà Nội',
  ngayLap: '2027-02-01',
  cheDoGia: 'SAU_THUE',
  items: [
    { tenSanPham: 'Chữ ký số 2 năm', thueSuat: 10, soLuong: 1, giaNhap: 2200000 },
    { tenSanPham: 'Phần mềm HĐĐT 500 số', thueSuat: 'KCT', soLuong: 1, giaNhap: 700000 }
  ]
});
assert.equal(hdHonHop.summary.coNhieuThueSuat, true);
assert.equal(hdHonHop.payload.DSHHDVu.HHDVu[0].TSuat, 10);
assert.equal(hdHonHop.payload.DSHHDVu.HHDVu[1].TSuat, -1);
assert.equal(hdHonHop.payload.TToan.TSuat, '');
assert.equal(hdHonHop.payload.TToan.TgTTTThue10, '2000000');
assert.equal(hdHonHop.payload.TToan.TgTThue10, '200000');
assert.equal(hdHonHop.payload.TToan.TgTSTCThue10, '2200000');
assert.equal(hdHonHop.payload.TToan.TgTTTKCThue, '700000');
assert.equal(hdHonHop.payload.TToan.TgTCThue, '2700000');
assert.equal(hdHonHop.payload.TToan.TgTThue, '200000');
assert.equal(hdHonHop.payload.TToan.TgTTTBSo, '2900000');
assert.equal(hdHonHop.payload.TToan.TgTTTBChu, 'Hai triệu chín trăm nghìn đồng');

// 8. Chuyển đổi mã thuế SmartSign và đọc ngược -1 / '-1' -> 'KCT'
assert.equal(chuyenThueSuatSangMaSmartSign('KCT'), -1);
assert.equal(chuyenThueSuatSangMaSmartSign(-1), -1);
assert.equal(chuyenThueSuatSangMaSmartSign('-1'), -1);
assert.equal(chuyenThueSuatSangMaSmartSign(0), 0);
assert.equal(chuyenThueSuatSangMaSmartSign(5), 5);
assert.equal(chuyenThueSuatSangMaSmartSign(8), 8);
assert.equal(chuyenThueSuatSangMaSmartSign(10), 10);
assert.equal(chuanHoaThueSuatDong(-1), 'KCT');
assert.equal(chuanHoaThueSuatDong('-1'), 'KCT');

console.log('Đạt: toàn bộ kiểm thử chuẩn hóa thuế suất 8%->10% / KCT, ký hiệu C26TAA/C27TAA, nhập giá sau/trước thuế và hóa đơn hỗn hợp.');
