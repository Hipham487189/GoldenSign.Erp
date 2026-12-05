const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';

const {
  DANH_MUC_MAC_DINH,
  tinhMaTranLoiNhuan,
  tinhNgayDichSaoChep,
  taoWorkbookExcelLoiNhuan
} = require('../services/loiNhuanCongTy');
const { chinhSachApi, layRegistry, quyenLoiNhuanTaiKhoan } = require('../services/permissionRegistry');

async function run() {
  // 1. Kiểm tra đăng ký phân quyền API & Model tách biệt
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/bao-cao', 'GET'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'view' });
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/giao-dich', 'POST'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'create' });
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/giao-dich/abc', 'PUT'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'edit' });
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/danh-muc/123', 'DELETE'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'delete' });
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/cau-hinh', 'PUT'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'configure' });
  assert.deepEqual(chinhSachApi('/api/loi-nhuan/export', 'GET'), { taiNguyen: 'loiNhuanCongTy', thaoTac: 'export' });

  // Kiểm tra ma trận quyền theo vai trò và theo từng tài khoản
  assert.equal(quyenLoiNhuanTaiKhoan({ roleId: { name: 'Admin' }, quyenLoiNhuan: 'chan' }, 'configure'), true);

  // Vai trò có quyền Token/Thanh toán (internalFinance) nhưng chưa được mở Lợi Nhuận Công Ty -> phải bị chặn
  const taiKhoanToken = {
    roleId: {
      name: 'Thủ kho Token',
      permissions: ['view_internal_finance', 'manage_internal_finance', 'manage_financials'],
      accessControl: {
        version: 1,
        resources: { internalFinance: { actions: ['full'], scope: 'all' } }
      }
    },
    quyenLoiNhuan: 'mac_dinh'
  };
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanToken, 'view'), false);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanToken, 'create'), false);

  // Mở riêng "Chỉ xem" cho 1 tài khoản cụ thể
  const taiKhoanMoXem = { ...taiKhoanToken, quyenLoiNhuan: 'xem' };
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoXem, 'view'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoXem, 'export'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoXem, 'create'), false);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoXem, 'configure'), false);

  // Mở riêng "Quản lý" cho 1 tài khoản cụ thể
  const taiKhoanMoQuanLy = { ...taiKhoanToken, quyenLoiNhuan: 'quan_ly' };
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoQuanLy, 'view'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoQuanLy, 'create'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoQuanLy, 'delete'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanMoQuanLy, 'configure'), true);

  // Chặn riêng tài khoản dù vai trò có quyền Lợi Nhuận Công Ty
  const taiKhoanBiChan = {
    roleId: {
      name: 'Kế toán trưởng',
      permissions: ['manage_company_profit'],
      accessControl: {
        version: 1,
        resources: { loiNhuanCongTy: { actions: ['full'], scope: 'all' } }
      }
    },
    quyenLoiNhuan: 'chan'
  };
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanBiChan, 'view'), false);
  assert.equal(quyenLoiNhuanTaiKhoan(taiKhoanBiChan, 'create'), false);

  // Vai trò accessControl v1 được cấp riêng loiNhuanCongTy
  const vaiTroV1Xem = {
    roleId: {
      name: 'Trợ lý',
      accessControl: {
        version: 1,
        resources: { loiNhuanCongTy: { actions: ['view', 'export'], scope: 'all' } }
      }
    },
    quyenLoiNhuan: 'mac_dinh'
  };
  assert.equal(quyenLoiNhuanTaiKhoan(vaiTroV1Xem, 'view'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(vaiTroV1Xem, 'export'), true);
  assert.equal(quyenLoiNhuanTaiKhoan(vaiTroV1Xem, 'edit'), false);
  assert.equal(quyenLoiNhuanTaiKhoan({
    roleId: {
      name: 'Trợ lý',
      accessControl: { version: 1, resources: { loiNhuanCongTy: { actions: ['full'], scope: 'none' } } }
    }
  }, 'view'), false);

  // Nạp các model mới để kiểm tra MODEL_RESOURCES
  require('../models/DanhMucLoiNhuan');
  require('../models/GiaoDichLoiNhuan');
  require('../models/CauHinhLoiNhuan');
  const registry = layRegistry();
  assert.ok(registry.resources.loiNhuanCongTy);
  const tenModelChuaCauHinh = registry.unconfigured.models.map(m => m.model);
  assert.equal(tenModelChuaCauHinh.includes('DanhMucLoiNhuan'), false);
  assert.equal(tenModelChuaCauHinh.includes('GiaoDichLoiNhuan'), false);
  assert.equal(tenModelChuaCauHinh.includes('CauHinhLoiNhuan'), false);

  // 2. Kiểm tra tính toán ma trận P&L
  const danhMucTest = DANH_MUC_MAC_DINH.map((item, idx) => ({
    _id: `id-${idx + 1}`,
    ...item,
    dangHoatDong: true
  }));
  // Thêm 1 danh mục đã ẩn nhưng vẫn có giao dịch trong năm để kiểm tra bảo toàn lịch sử
  danhMucTest.push({
    _id: 'id-hidden-used',
    ma: 'CP_CU_DA_AN',
    maChiTieu: '99',
    ten: 'Chi phí cũ đã ẩn',
    loai: 'CHI',
    nhom: 'QUAN_LY_KHAC',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 999,
    dangHoatDong: false
  });
  // Thêm 1 danh mục đã ẩn và không có phát sinh -> không hiển thị
  danhMucTest.push({
    _id: 'id-hidden-unused',
    ma: 'CP_CU_KHONG_DUNG',
    maChiTieu: '98',
    ten: 'Chi phí ẩn chưa phát sinh',
    loai: 'CHI',
    nhom: 'QUAN_LY_KHAC',
    laCoDinh: false,
    laHeThong: false,
    nguonTuDong: 'NHAP_TAY',
    thuTu: 998,
    dangHoatDong: false
  });

  const timId = ma => danhMucTest.find(m => m.ma === ma)._id;
  const erp12Thang = Array.from({ length: 12 }, (_, idx) => ({
    thang: idx + 1,
    soDon: idx === 0 ? 10 : idx === 1 ? 12 : 0,
    doanhSo: idx === 0 ? 120000000 : idx === 1 ? 150000000 : 0,
    thucThuDon: idx === 0 ? 100000000 : idx === 1 ? 80000000 : 0,
    giaVonNcc: idx === 0 ? 40000000 : idx === 1 ? 50000000 : 0,
    congNoKhach: idx === 0 ? 20000000 : 0,
    thucChiNcc: idx === 0 ? 35000000 : idx === 1 ? 60000000 : 0,
    thucChiNhanVien: 0
  }));

  const giaoDichTongHop = [
    { _id: { khoanMucId: timId('THU_TAI_CHINH'), thang: 1 }, tongTien: 5000000, soPhieu: 1 },
    { _id: { khoanMucId: timId('CP_LUONG'), thang: 1 }, tongTien: 25000000, soPhieu: 1 },
    { _id: { khoanMucId: timId('CP_MAT_BANG'), thang: 1 }, tongTien: 12000000, soPhieu: 1 },
    { _id: { khoanMucId: 'id-hidden-used', thang: 1 }, tongTien: 3000000, soPhieu: 1 },
    // Tháng 2 cố tình cho tổng chi > tổng thu để kiểm tra trường hợp lỗ
    { _id: { khoanMucId: timId('CP_LUONG'), thang: 2 }, tongTien: 30000000, soPhieu: 1 },
    { _id: { khoanMucId: timId('CP_MARKETING'), thang: 2 }, tongTien: 15000000, soPhieu: 2 }
  ];

  const baoCaoGiaVonDon = tinhMaTranLoiNhuan({
    nam: 2026,
    thang: 2,
    danhMuc: danhMucTest,
    tongHopGiaoDich: giaoDichTongHop,
    thamKhaoErp: erp12Thang,
    cauHinh: { tuDongThucThuDonHang: true, nguonChiPhiNcc: 'GIA_VON_DON_HANG' }
  });

  // Kiểm tra T1: Thu = 100tr + 5tr = 105tr; Giá vốn = 40tr => LN gộp = 65tr; Vận hành = 25 + 12 + 3 = 40tr => Tổng chi = 80tr => LN ròng = 25tr
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.thucThu[0], 105000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.giaVon[0], 40000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.loiNhuanGop[0], 65000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.chiPhiVanHanh[0], 40000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.tongChiPhi[0], 80000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.loiNhuanThucTe[0], 25000000);

  // Kiểm tra T2: Thu = 80tr; Giá vốn = 50tr; Vận hành = 45tr => Tổng chi = 95tr => Lỗ -15tr
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.thucThu[1], 80000000);
  assert.equal(baoCaoGiaVonDon.tongHopTheoThang.loiNhuanThucTe[1], -15000000);
  assert.equal(baoCaoGiaVonDon.tongHopThang.hienTai.loiNhuanThucTe, -15000000);
  assert.equal(baoCaoGiaVonDon.tongHopThang.thangTruoc.loiNhuanThucTe, 25000000);
  assert.equal(baoCaoGiaVonDon.tongHopThang.luyKeNam.loiNhuanThucTe, 10000000);

  // Kiểm tra Tổng Năm
  assert.equal(baoCaoGiaVonDon.tongHopNam.thucThu, 185000000);
  assert.equal(baoCaoGiaVonDon.tongHopNam.tongChiPhi, 175000000);
  assert.equal(baoCaoGiaVonDon.tongHopNam.loiNhuanThucTe, 10000000);
  assert.equal(baoCaoGiaVonDon.tongHopNam.bienLoiNhuanRong, 5.4);

  // Kiểm tra danh mục ẩn có phát sinh vẫn xuất hiện, danh mục ẩn không phát sinh bị lọc bỏ
  const nhomQuanLy = baoCaoGiaVonDon.cacNhom.find(n => n.maNhom === 'QUAN_LY_KHAC');
  assert.ok(nhomQuanLy.khoanMuc.some(k => k._id === 'id-hidden-used'));
  assert.equal(nhomQuanLy.khoanMuc.some(k => k._id === 'id-hidden-unused'), false);

  // Kiểm tra chế độ THUC_CHI_NCC và NHAP_TAY + tháng 1 lấy tháng 12 năm trước
  const baoCaoThucChi = tinhMaTranLoiNhuan({
    nam: 2026,
    thang: 1,
    danhMuc: danhMucTest,
    tongHopGiaoDich: giaoDichTongHop,
    thamKhaoErp: erp12Thang,
    cauHinh: { tuDongThucThuDonHang: false, nguonChiPhiNcc: 'THUC_CHI_NCC' },
    thamKhaoThangTruocNamTruoc: { thang: 12, thucThu: 50000000, loiNhuanThucTe: 12000000 }
  });
  assert.equal(baoCaoThucChi.tongHopTheoThang.thucThu[0], 5000000);
  assert.equal(baoCaoThucChi.tongHopTheoThang.giaVon[0], 35000000);
  assert.equal(baoCaoThucChi.tongHopThang.thangTruoc.loiNhuanThucTe, 12000000);

  const baoCaoNhapTay = tinhMaTranLoiNhuan({
    nam: 2026,
    thang: 1,
    danhMuc: danhMucTest,
    tongHopGiaoDich: giaoDichTongHop,
    thamKhaoErp: erp12Thang,
    cauHinh: { tuDongThucThuDonHang: false, nguonChiPhiNcc: 'NHAP_TAY' }
  });
  assert.equal(baoCaoNhapTay.tongHopTheoThang.giaVon[0], 0);

  // 3. Kiểm tra sao chép ngày cố định an toàn cuối tháng
  const ngay31Thang1 = new Date('2026-01-31T00:00:00.000Z');
  assert.equal(tinhNgayDichSaoChep(ngay31Thang1, 2026, 2).toISOString().slice(0, 10), '2026-02-28');
  assert.equal(tinhNgayDichSaoChep(ngay31Thang1, 2024, 2).toISOString().slice(0, 10), '2024-02-29');
  assert.equal(tinhNgayDichSaoChep(ngay31Thang1, 2026, 4).toISOString().slice(0, 10), '2026-04-30');

  // 4. Kiểm tra xuất Excel
  const wb = await taoWorkbookExcelLoiNhuan({
    baoCao: baoCaoGiaVonDon,
    giaoDich: [{
      ngayPhatSinh: new Date('2026-01-15T00:00:00.000Z'),
      thang: 1,
      nam: 2026,
      loai: 'CHI',
      maKhoanMuc: 'CP_LUONG',
      khoanMucId: { ten: 'Lương cơ bản & Phụ cấp nhân viên', nhom: 'NHAN_SU' },
      dienGiai: 'Lương T01/2026',
      doiTuong: 'Toàn công ty',
      hinhThucThanhToan: 'CHUYEN_KHOAN',
      soChungTu: 'UNC-01',
      soTien: 25000000,
      ghiChu: 'Test',
      nguoiTao: 'admin'
    }]
  });
  assert.equal(wb.worksheets.length, 2);
  const buffer = await wb.xlsx.writeBuffer();
  assert.ok(buffer.byteLength > 2000);

  // 5. Kiểm tra tích hợp HTML chính & tách phân quyền
  const html = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
  assert.ok(html.includes('public/css/loi-nhuan.css'));
  assert.ok(html.includes('public/js/loi-nhuan.js'));
  assert.ok(html.includes('id="menu-loi-nhuan"'));
  assert.ok(html.includes("else if (tab === 'loi-nhuan')"));
  assert.ok(html.includes('coQuyenXemLoiNhuan()'));
  assert.ok(html.includes('id="userProfitPermission"'));
  const startCheckFn = html.indexOf('    function coQuyenXemLoiNhuan()');
  const endCheckFn = html.indexOf('    function applyMenuPermissions()', startCheckFn);
  assert.equal(html.slice(startCheckFn, endCheckFn).includes('internalFinance'), false);

  console.log('ALL_LOI_NHUAN_TESTS_PASSED');
}

run().catch(error => {
  console.error(error);
  process.exit(1);
});
