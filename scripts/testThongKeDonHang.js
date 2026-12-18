const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ngayHienTaiVietNam } = require('../services/ngayThongKe');
const { tinhBieuThuc } = require('./testTongHopChiTietDonHang');
const { DashboardHelpers } = require('../public/js/dashboard');

assert.equal(ngayHienTaiVietNam(new Date('2026-11-07T16:59:59Z')).toISOString(), '2026-11-07T00:00:00.000Z');
assert.equal(ngayHienTaiVietNam(new Date('2026-11-07T17:00:00Z')).toISOString(), '2026-11-08T00:00:00.000Z');
assert.equal(ngayHienTaiVietNam(new Date('2026-12-31T17:00:00Z')).toISOString(), '2027-01-01T00:00:00.000Z');

const source = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const batDau = source.indexOf('function getStatsRange(period, thangDuocChon)');
const ketThuc = source.indexOf("\napp.get('/api/orders/debts'", batDau);
assert.ok(batDau >= 0 && ketThuc > batDau);
const handlers = {};
const pipelines = [];
const user = { isActive: true, roleId: { name: 'Nhân Viên' } };
let coQuyenTaiChinhGiaLap = false;
let ketQuaAggregateTuyBien = null;
const context = {
  app: { get: (url, permission, handler) => { handlers[url] = handler; } },
  requirePermission: () => () => {},
  getAccessUser: async () => user,
  ngayHienTaiVietNam: () => ngayHienTaiVietNam(new Date('2026-11-07T20:06:00Z')),
  buildOrderFilter: (query, options) => {
    assert.equal(options.scopeUser, user);
    return { archivedAt: null, 'Nhân Viên Đăng Ký': 'Nhân viên A' };
  },
  canViewFinancialOrderFields: () => coQuyenTaiChinhGiaLap,
  orderMoneyExpression: field => ({ $convert: { input: `$${field}`, to: 'double', onError: 0, onNull: 0 } }),
  orderDebtExpression: () => 0,
  DonHang: { aggregate: pipeline => {
    const chiSo = pipelines.length;
    pipelines.push(pipeline);
    return { option: async () => (ketQuaAggregateTuyBien ? ketQuaAggregateTuyBien(chiSo) : []) };
  } },
  console
};
vm.runInNewContext(source.slice(batDau, ketThuc), context);
function response() {
  return { status(code) { this.code = code; return this; }, json(value) { this.body = value; return this; } };
}
async function kiemTra() {
  const res = response();
  coQuyenTaiChinhGiaLap = false;
  ketQuaAggregateTuyBien = chiSo => {
    if (chiSo === 4) {
      return [{
        theoTrangThai: [{ trangThai: 'Đã Kích Hoạt', soDon: 2, doanhThu: 2000000 }],
        theoThoiGian: [{ _id: '2026-11-08', soDon: 2, soDonKichHoat: 2, doanhThu: 2000000 }],
        theoNcc: [{ ncc: 'VINA-GS', soLuong: 2, soDon: 2, doanhThu: 2000000 }],
        theoLoaiSanPham: [{ loai: 'CKS', soLuong: 2, doanhThu: 2000000 }],
        theoHinhThuc: [{ hinhThuc: 'Đăng ký mới', soLuong: 2, doanhThu: 2000000 }],
        theoNhanVien: [{ nhanVien: 'Nhân viên A', soDon: 2, soDonKichHoat: 2, doanhThu: 2000000 }],
        donGanDay: [{ _id: '1', maDon: 'DH1126-00001', thanhTien: 1000000, tinhTrang: 'Đã Kích Hoạt' }]
      }];
    }
    return [];
  };
  await handlers['/api/orders/stats']({ query: { period: 'day' }, auth: {} }, res);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.coQuyenTaiChinh, false);
  assert.equal(res.body.data.current.totalCollected, undefined);
  assert.equal(res.body.data.current.uncPendingCount, undefined);
  assert.equal(res.body.data.current.totalDebt, 0);
  assert.equal(res.body.data.xuHuong.length, 7);
  assert.equal(res.body.data.theoTrangThai.length, 1);
  assert.equal(res.body.data.theoNcc[0].ncc, 'VINA-GS');
  assert.equal(res.body.data.theoLoaiSanPham[0].loai, 'CKS');
  assert.equal(res.body.data.theoHinhThuc[0].hinhThuc, 'Đăng ký mới');
  assert.equal(res.body.data.theoNhanVien[0].nhanVien, 'Nhân viên A');
  assert.equal(res.body.data.donGanDay[0].maDon, 'DH1126-00001');
  assert.equal(pipelines[0][0].$match.registeredAtDate.$gte.toISOString(), '2026-11-08T00:00:00.000Z');
  assert.equal(pipelines[0][0].$match.registeredAtDate.$lt.toISOString(), '2026-11-09T00:00:00.000Z');
  assert.equal(pipelines[0][0].$match.$and[1]['Nhân Viên Đăng Ký'], 'Nhân viên A');
  const bieuThuc = pipelines[3][1].$project.dongDoanhThu;
  const nhieuDong = tinhBieuThuc(bieuThuc, { chiTietSanPham: [
    { ncc: 'VINA -GS', giaBan: 3050000, soLuong: 1, trangThai: 'Soạn Hồ Sơ' },
    { ncc: 'VISNAM-ONE-GS', giaBan: 380000, soLuong: 1, trangThai: 'Soạn Hồ Sơ' }
  ] });
  assert.equal(nhieuDong[0].doanhThu, 3050000);
  assert.equal(nhieuDong[1].doanhThu, 380000);
  const donCu = tinhBieuThuc(bieuThuc, { NCC: 'NCC cũ', 'Thành Tiền': 123000 });
  assert.equal(donCu[0].ncc, 'NCC cũ');
  assert.equal(donCu[0].doanhThu, 123000);
  pipelines.length = 0;
  coQuyenTaiChinhGiaLap = true;
  await handlers['/api/orders/stats']({ query: { period: 'month' }, auth: {} }, res);
  assert.equal(res.body.data.coQuyenTaiChinh, true);
  assert.equal(typeof res.body.data.current.totalCollected, 'number');
  assert.equal(typeof res.body.data.current.uncPendingCount, 'number');
  assert.equal(pipelines[0][0].$match.registeredAtDate.$lt.toISOString(), '2026-11-09T00:00:00.000Z');

  ketQuaAggregateTuyBien = null;
  for (const [period, thangTongQuan, batDauKy, ketThucKy, batDauTruoc, soMoc] of [
    ['month', '2024-02', '2024-02-01', '2024-03-01', '2024-01-01', 29],
    ['month', '2025-01', '2025-01-01', '2025-02-01', '2024-12-01', 31],
    ['quarter', '2025-12', '2025-10-01', '2026-01-01', '2025-07-01', 92],
    ['year', '2024-05', '2024-01-01', '2025-01-01', '2023-01-01', 12]
  ]) {
    pipelines.length = 0;
    await handlers['/api/orders/stats']({ query: { period, thangTongQuan }, auth: {} }, res);
    assert.equal(res.body.success, true);
    assert.equal(pipelines[0][0].$match.registeredAtDate.$gte.toISOString().slice(0, 10), batDauKy);
    assert.equal(pipelines[0][0].$match.registeredAtDate.$lt.toISOString().slice(0, 10), ketThucKy);
    assert.equal(pipelines[1][0].$match.registeredAtDate.$gte.toISOString().slice(0, 10), batDauTruoc);
    assert.equal(pipelines[1][0].$match.registeredAtDate.$lt.toISOString().slice(0, 10), batDauKy);
    assert.equal(pipelines[0][0].$match.$and[1]['Nhân Viên Đăng Ký'], 'Nhân viên A');
    assert.equal(res.body.data.xuHuong.length, soMoc);
  }
  pipelines.length = 0;
  await handlers['/api/orders/stats']({ query: { period: 'quarter', thangTongQuan: '2026-10' }, auth: {} }, res);
  assert.equal(pipelines[0][0].$match.registeredAtDate.$lt.toISOString(), '2026-11-09T00:00:00.000Z');
  for (const query of [
    { period: 'month', thangTongQuan: '2024-13' },
    { period: 'month', thangTongQuan: '' },
    { period: 'year', thangTongQuan: '9999-01' },
    { period: 'week', thangTongQuan: '2024-01' },
    { period: 'month', thangTongQuan: ['2024-01'] }
  ]) {
    pipelines.length = 0;
    const loi = response();
    await handlers['/api/orders/stats']({ query, auth: {} }, loi);
    assert.equal(loi.code, 400);
    assert.equal(loi.body.success, false);
    assert.equal(pipelines.length, 0);
  }

  const html = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
  const dauGiaoDien = html.indexOf('    function getOverviewPeriodLabel()');
  const cuoiGiaoDien = html.indexOf('    function getSupplierCost(', dauGiaoDien);
  assert.ok(dauGiaoDien >= 0 && cuoiGiaoDien > dauGiaoDien);
  const phanTu = {
    overviewPeriodPicker: {},
    overviewMonth: { validity: { valid: true } },
    overviewQuarter: {},
    overviewYear: {},
    overviewPeriodLabel: {}
  };
  let soLanTai = 0;
  let thongBao = '';
  const giaoDien = {
    document: { getElementById: id => phanTu[id], querySelectorAll: () => [] },
    overviewPeriod: 'month',
    ngayTongQuan: new Date(2026, 10, 8),
    currentTab: 'overview',
    renderOverviewDashboard: () => { soLanTai += 1; },
    showAppToast: message => { thongBao = message; }
  };
  vm.runInNewContext(html.slice(dauGiaoDien, cuoiGiaoDien), giaoDien);
  giaoDien.capNhatBoChonKyTongQuan();
  assert.equal(phanTu.overviewMonth.value, '2026-11');
  phanTu.overviewMonth.value = '2024-02';
  giaoDien.chonKyTongQuan();
  assert.equal(giaoDien.getOverviewPeriodLabel(), 'Tháng 2/2024');
  giaoDien.setOverviewPeriod('quarter');
  phanTu.overviewQuarter.value = '4';
  phanTu.overviewYear.value = '2023';
  giaoDien.chonKyTongQuan();
  assert.equal(giaoDien.getOverviewPeriodLabel(), 'Quý 4/2023');
  giaoDien.setOverviewPeriod('year');
  phanTu.overviewYear.value = '2022';
  giaoDien.chonKyTongQuan();
  assert.equal(giaoDien.getOverviewPeriodLabel(), 'Năm 2022');
  const truocLoi = soLanTai;
  phanTu.overviewYear.value = '';
  giaoDien.chonKyTongQuan();
  assert.equal(soLanTai, truocLoi);
  assert.equal(phanTu.overviewYear.value, 2022);
  assert.ok(thongBao.includes('năm từ 1900 đến 9998'));
  giaoDien.setOverviewPeriod('week');
  assert.equal(phanTu.overviewPeriodPicker.hidden, true);

  pipelines.length = 0;
  coQuyenTaiChinhGiaLap = false;
  ketQuaAggregateTuyBien = null;
  await handlers['/api/orders/dashboard']({ query: {}, auth: {} }, res);
  assert.equal(res.body.success, true);
  assert.equal(pipelines[0][0].$match.$and[2].registeredAtDate.$gte.toISOString(), '2026-11-08T00:00:00.000Z');
  assert.equal(pipelines[0][0].$match.$and[1]['Nhân Viên Đăng Ký'], 'Nhân viên A');
  assert.equal(res.body.data.loiNhuanThang, null);
  assert.equal(res.body.data.tongQuanThang.thangNay.loiNhuan, undefined);
  assert.equal(res.body.data.tongQuanThang.thangNay.chiPhi, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body.data.coCauTrangThaiThang)), { hoanThanh: 0, daKichHoat: 0, dangXuLy: 0, daHuy: 0 });
  assert.ok(Array.isArray(res.body.data.coCauNccThang));
  assert.ok(typeof res.body.data.capNhatLuc === 'string' && res.body.data.capNhatLuc.length > 0);

  const bieuThucNccDashboard = pipelines[5][1].$project.dongDoanhThu;
  const nhieuDongDash = tinhBieuThuc(bieuThucNccDashboard, { chiTietSanPham: [
    { ncc: 'VIETTEL', giaBan: 1200000, soLuong: 2 },
    { ncc: 'FPT', giaBan: 500000, soLuong: 1 }
  ] });
  assert.equal(nhieuDongDash[0].doanhThu, 2400000);
  assert.equal(nhieuDongDash[1].doanhThu, 500000);
  const donCuDash = tinhBieuThuc(bieuThucNccDashboard, { NCC: 'ONE-CA', 'Thành Tiền': 890000 });
  assert.equal(donCuDash[0].ncc, 'ONE-CA');
  assert.equal(donCuDash[0].doanhThu, 890000);

  coQuyenTaiChinhGiaLap = true;
  ketQuaAggregateTuyBien = chiSo => {
    if (chiSo === 2) {
      return [{ _id: '2026-11', soDon: 10, doanhThu: 20000000, chiPhi: 12000000, daThu: 15000000, congNo: 5000000, soDonKichHoat: 8, soDonHoanThanh: 6 }];
    }
    if (chiSo === 4) {
      return [
        { _id: 'hoanThanh', soLuong: 6 },
        { _id: 'daKichHoat', soLuong: 2 },
        { _id: 'dangXuLy', soLuong: 2 }
      ];
    }
    if (chiSo === 5) {
      return [
        { _id: 'NCC-1', doanhThu: 5000000, soLuong: 4 },
        { _id: 'NCC-2', doanhThu: 4000000, soLuong: 3 },
        { _id: 'NCC-3', doanhThu: 3000000, soLuong: 2 },
        { _id: 'NCC-4', doanhThu: 2500000, soLuong: 2 },
        { _id: 'NCC-5', doanhThu: 2000000, soLuong: 2 },
        { _id: 'NCC-6', doanhThu: 1500000, soLuong: 1 },
        { _id: 'NCC-7', doanhThu: 800000, soLuong: 1 },
        { _id: 'NCC-8', doanhThu: 200000, soLuong: 1 }
      ];
    }
    return [];
  };
  pipelines.length = 0;
  await handlers['/api/orders/dashboard']({ query: {}, auth: {} }, res);
  assert.equal(res.body.data.loiNhuanThang.thangNay.loiNhuan, 8000000);
  assert.equal(res.body.data.tongQuanThang.thangNay.loiNhuan, 8000000);
  assert.deepEqual(JSON.parse(JSON.stringify(res.body.data.coCauTrangThaiThang)), { hoanThanh: 6, daKichHoat: 2, dangXuLy: 2, daHuy: 0 });
  assert.equal(res.body.data.coCauNccThang.length, 7);
  assert.equal(res.body.data.coCauNccThang[6].ncc, 'Khác');
  assert.equal(res.body.data.coCauNccThang[6].doanhThu, 1000000);
  assert.equal(res.body.data.coCauNccThang[6].soLuong, 2);

  assert.equal(DashboardHelpers.dinhDangTrucTien(0), '0');
  assert.equal(DashboardHelpers.dinhDangTrucTien(-2500000), '-2,5 tr');
  assert.equal(DashboardHelpers.dinhDangTrucTien(1200000000), '1,2 tỷ');
  assert.equal(DashboardHelpers.tinhPhanTramThayDoi(100, 0).nhan, 'Mới');
  assert.equal(DashboardHelpers.tinhPhanTramThayDoi(150, 100).lop, 'is-up');
  assert.equal(DashboardHelpers.tinhPhanTramThayDoi(120, 100, true).lop, 'is-down');
  assert.equal(DashboardHelpers.tinhTyLe(5, 0), 0);
  assert.equal(DashboardHelpers.tinhTyLe(25, 100), 25);

  console.log('Đạt: ngày Việt Nam, dữ liệu cũ, doanh thu theo NCC, dashboard mở rộng, helper và phạm vi quyền (mô phỏng).');
}
kiemTra().catch(error => { console.error(error); process.exitCode = 1; });
