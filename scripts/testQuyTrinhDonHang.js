const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { tinhQuyTrinhDonHang } = require('../services/quyTrinhDonHang');

// 1. Đơn mới soạn hồ sơ
const flow1 = tinhQuyTrinhDonHang({
  'TÌNH TRẠNG': 'Soạn Hồ Sơ',
  'Thành Tiền': 1790000,
  'Thực Thu': 1250000,
  'KH Thanh Toán': 0
});
assert.strictEqual(flow1.length, 6);
assert.deepStrictEqual(flow1.map(n => n.nhan), [
  'Soạn Hồ Sơ',
  'Kích Hoạt',
  'Xuất Hóa Đơn',
  'Thanh Toán',
  'Giao Nhận',
  'Hồ Sơ'
]);
assert.strictEqual(flow1[0].trangThai, 'dang_xu_ly');
assert.strictEqual(flow1[1].trangThai, 'chua_bat_dau');
assert.strictEqual(flow1[2].trangThai, 'chua_bat_dau');
assert.strictEqual(flow1[3].trangThai, 'chua_bat_dau');
assert.strictEqual(flow1[4].trangThai, 'chua_bat_dau');
assert.strictEqual(flow1[5].trangThai, 'chua_bat_dau');

// 2. Đơn đã kích hoạt, đã xuất hóa đơn, đã thanh toán đủ, đang giao nhận, đã nộp hồ sơ NCC
const flow2 = tinhQuyTrinhDonHang(
  {
    'TÌNH TRẠNG': 'Đã Kích Hoạt',
    'Xuất Hóa Đơn': 'Đã Xuất',
    'Thực Thu': 1250000,
    'KH Thanh Toán': 1250000,
    'Còn lại': 0
  },
  {
    'TÌNH TRẠNG': 'Đang Trên Đường Giao',
    quyTrinhGiaoNhan: { buocHienTai: 'dang_giao' }
  },
  {
    'TÌNH TRẠNG HỒ SƠ': 'Đã nộp',
    'Nơi Nộp': 'VINA',
    quyTrinhHoSo: { buocHienTai: 'nop_ncc' }
  }
);
assert.strictEqual(flow2[0].trangThai, 'hoan_thanh');
assert.strictEqual(flow2[1].trangThai, 'hoan_thanh');
assert.strictEqual(flow2[2].trangThai, 'hoan_thanh');
assert.strictEqual(flow2[3].trangThai, 'hoan_thanh');
assert.strictEqual(flow2[4].trangThai, 'dang_xu_ly');
assert.strictEqual(flow2[5].trangThai, 'hoan_thanh');

// 3. Đơn nhiều sản phẩm kích hoạt 1/2
const flow3 = tinhQuyTrinhDonHang({
  'TÌNH TRẠNG': 'Soạn Hồ Sơ',
  chiTietSanPham: [
    { trangThai: 'Đã Kích Hoạt' },
    { trangThai: 'Soạn Hồ Sơ' }
  ],
  'Hợp Đồng / GDK': '__HAS_ATTACHMENT__'
});
assert.strictEqual(flow3[0].trangThai, 'hoan_thanh');
assert.strictEqual(flow3[1].trangThai, 'dang_xu_ly');
assert.strictEqual(flow3[1].moTa, 'Kích hoạt 1/2 SP');
assert.strictEqual(flow3[5].trangThai, 'dang_xu_ly');

// 4. Các biến thể trạng thái Xuất Hóa Đơn (SmartSign / Boolean / String) trên cả backend và frontend fallback
const html = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
const startFn = html.indexOf('    function taoQuyTrinhTamTuDon(');
const endFn = html.indexOf('    function renderOrderProcessFlow(', startFn);
assert.ok(startFn >= 0 && endFn > startFn, 'Không tìm thấy taoQuyTrinhTamTuDon trong HTML');
const ctx = {
  parseMoneyValue: v => (typeof v === 'number' ? v : Number(String(v ?? '').replace(/[^0-9-]/g, '')) || 0)
};
vm.runInNewContext(`${html.slice(startFn, endFn)}\nthis.taoQuyTrinhTamTuDon = taoQuyTrinhTamTuDon;`, ctx);
const taoQuyTrinhTamTuDon = ctx.taoQuyTrinhTamTuDon;

const caHoaDon = [
  {
    ten: 'Xuất Hóa Đơn: true + Đã cấp mã + SmartSign TTHDon: 3',
    order: { 'Xuất Hóa Đơn': true, 'Trạng Thái Hóa Đơn': 'Đã cấp mã', 'SmartSign TTHDon': 3 },
    trangThai: 'hoan_thanh',
    moTa: 'Đã cấp mã'
  },
  {
    ten: 'Trạng Thái Hóa Đơn: Đã xuất (Xuất Hóa Đơn: false)',
    order: { 'Xuất Hóa Đơn': false, 'Trạng Thái Hóa Đơn': 'Đã xuất' },
    trangThai: 'hoan_thanh',
    moTa: 'Đã xuất'
  },
  {
    ten: 'Trạng Thái Hóa Đơn: Đã ký',
    order: { 'Trạng Thái Hóa Đơn': 'Đã ký' },
    trangThai: 'hoan_thanh',
    moTa: 'Đã ký'
  },
  {
    ten: 'Trạng Thái Hóa Đơn: Đã gửi',
    order: { 'Trạng Thái Hóa Đơn': 'Đã gửi' },
    trangThai: 'hoan_thanh',
    moTa: 'Đã gửi'
  },
  {
    ten: 'Trạng Thái Hóa Đơn: Đã tạo trên SmartSign',
    order: { 'Trạng Thái Hóa Đơn': 'Đã tạo trên SmartSign' },
    trangThai: 'hoan_thanh',
    moTa: 'Đã tạo trên SmartSign'
  },
  {
    ten: 'Xuất Hóa Đơn: true (không có Trạng Thái Hóa Đơn)',
    order: { 'Xuất Hóa Đơn': true },
    trangThai: 'hoan_thanh',
    moTa: 'Đã xuất hóa đơn'
  },
  {
    ten: 'DaXuatHoaDon: true',
    order: { DaXuatHoaDon: true },
    trangThai: 'hoan_thanh',
    moTa: 'Đã xuất hóa đơn'
  },
  {
    ten: 'SmartSign TTHDon: 3 (không có chuỗi)',
    order: { 'SmartSign TTHDon': 3 },
    trangThai: 'hoan_thanh',
    moTa: 'Đã cấp mã'
  },
  {
    ten: 'Xuất Hóa Đơn: true + Chưa ký + SmartSign TTHDon: 0',
    order: { 'Xuất Hóa Đơn': true, 'Trạng Thái Hóa Đơn': 'Chưa ký', 'SmartSign TTHDon': 0 },
    trangThai: 'dang_xu_ly',
    moTa: 'Chưa ký'
  },
  {
    ten: 'Xuất Hóa Đơn: true + Chưa xuất',
    order: { 'Xuất Hóa Đơn': true, 'Trạng Thái Hóa Đơn': 'Chưa xuất' },
    trangThai: 'chua_bat_dau',
    moTa: 'Chưa xuất'
  },
  {
    ten: 'Trạng Thái Hóa Đơn: Không hợp lệ (SmartSign TTHDon: 4)',
    order: { 'Trạng Thái Hóa Đơn': 'Không hợp lệ', 'SmartSign TTHDon': 4 },
    trangThai: 'chua_bat_dau',
    moTa: 'Không hợp lệ'
  }
];

for (const c of caHoaDon) {
  const beNode = tinhQuyTrinhDonHang(c.order)[2];
  const feNode = taoQuyTrinhTamTuDon(c.order)[2];
  assert.strictEqual(beNode.trangThai, c.trangThai, `Backend sai trangThai ở ca: ${c.ten}`);
  assert.strictEqual(beNode.moTa, c.moTa, `Backend sai moTa ở ca: ${c.ten}`);
  assert.strictEqual(feNode.trangThai, c.trangThai, `Frontend sai trangThai ở ca: ${c.ten}`);
  assert.strictEqual(feNode.moTa, c.moTa, `Frontend sai moTa ở ca: ${c.ten}`);
}

console.log('✅ Tất cả kiểm thử Quy Trình Đơn Hàng 6 node đã đạt!');
