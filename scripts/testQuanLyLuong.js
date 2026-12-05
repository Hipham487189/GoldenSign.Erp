const assert = require('assert');
const employeeSettlement = require('../routes/employee-settlement');
const { chinhSachApi } = require('../services/permissionRegistry');
const { chuanHoaTimKiem } = require('../services/chuyenPhatNhanhSheetSync');

const { tinhConLaiLuong } = employeeSettlement;

assert.strictEqual(typeof chuanHoaTimKiem, 'function', 'chuanHoaTimKiem phải được export dưới dạng hàm');
assert.strictEqual(chuanHoaTimKiem('Nguyễn Văn Đạt'), 'nguyen van dat');

assert.strictEqual(
  chinhSachApi('/api/cong-no/nhan-vien/quan-ly-luong', 'GET')?.taiNguyen,
  'debts',
  '/api/cong-no/nhan-vien/quan-ly-luong phải thuộc debts'
);

// Trường hợp 1: Đầy đủ các khoản, Phí Hồ Sơ để trống (null)
assert.strictEqual(
  tinhConLaiLuong({
    luongCung: 8000000,
    phiGiaoNhan: 1200000,
    phiHoSo: null,
    dienThoai: 300000,
    tamUng: 2000000,
    tongCongNoThang: 1500000
  }),
  6000000,
  'Còn lại phải bằng (8tr + 1.2tr + 0) + 300k - 2tr - 1.5tr = 6tr'
);

// Trường hợp 2: Có nhập Phí Hồ Sơ
assert.strictEqual(
  tinhConLaiLuong({
    luongCung: 7000000,
    phiGiaoNhan: 500000,
    phiHoSo: 400000,
    dienThoai: 200000,
    tamUng: 0,
    tongCongNoThang: 1000000
  }),
  7100000
);

// Trường hợp 3: Công nợ lớn hơn lương -> Còn Lại âm
assert.strictEqual(
  tinhConLaiLuong({
    luongCung: 5000000,
    phiGiaoNhan: 0,
    phiHoSo: null,
    dienThoai: 100000,
    tamUng: 1000000,
    tongCongNoThang: 6000000
  }),
  -1900000
);

console.log('✅ Tất cả kiểm thử Quản Lý Lương đều đạt!');
