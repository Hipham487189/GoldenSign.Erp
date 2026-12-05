const assert = require('node:assert/strict');
const {
  chuanHoaMaGiaoDich,
  tinhMaBamTepDataUrl,
  timPhieuUncTrung,
  kiemTraTrungUncTruocKhiLuu
} = require('../services/kiemTraTrungUnc');

function taoOrderGia(duLieu) {
  let danhSach = duLieu;
  return {
    setData(moi) { danhSach = moi; },
    find() {
      return {
        select() { return this; },
        limit() { return this; },
        maxTimeMS() { return this; },
        async lean() { return JSON.parse(JSON.stringify(danhSach)); }
      };
    }
  };
}

async function kiemTra() {
  // 1. Chuẩn hóa mã giao dịch & băm tệp SHA-256
  assert.equal(chuanHoaMaGiaoDich('abc'), '');
  assert.equal(chuanHoaMaGiaoDich('  ft-26331 001/a '), 'FT26331001A');

  const dataUrl1 = `data:image/png;base64,${Buffer.from('unc-image-1').toString('base64')}`;
  const dataUrl1Copy = `data:image/jpeg;base64,${Buffer.from('unc-image-1').toString('base64')}`;
  const dataUrl2 = `data:image/png;base64,${Buffer.from('unc-image-2').toString('base64')}`;
  const hash1 = tinhMaBamTepDataUrl(dataUrl1);
  const hash1Copy = tinhMaBamTepDataUrl(dataUrl1Copy);
  const hash2 = tinhMaBamTepDataUrl(dataUrl2);
  assert.match(hash1, /^[a-f0-9]{64}$/);
  assert.equal(hash1, hash1Copy);
  assert.notEqual(hash1, hash2);

  const Order = taoOrderGia([
    {
      _id: 'don-1',
      'Mã Đơn Hàng': 'DH1226-00001',
      'Tên Công Ty ': 'Công ty A',
      MST: '0311111111',
      phieuUnc: [
        {
          maPhieu: 'p-1',
          soTien: 1250000,
          ngay: '2026-12-03',
          tenNganHang: 'MB Bank',
          maGiaoDich: 'FT-26331 001',
          maGiaoDichChuan: 'FT26331001',
          ghiChu: 'Thanh toan don 1',
          maBamTep: hash1,
          trangThai: 'Chờ Duyệt'
        },
        {
          maPhieu: 'p-rejected',
          soTien: 500000,
          ngay: '2026-12-02',
          tenNganHang: 'ACB',
          maGiaoDich: 'FT999999',
          maGiaoDichChuan: 'FT999999',
          maBamTep: hash2,
          trangThai: 'Từ Chối'
        }
      ]
    },
    {
      _id: 'don-2',
      'Mã Đơn Hàng': 'DH1226-00002',
      'Tên Công Ty ': 'Công ty B',
      MST: '0322222222',
      'Số Tiền UNC': 900000,
      'Ngày Thanh Toán UNC': '2026-12-01',
      'Trạng Thái UNC': 'Đã Duyệt',
      'Tên Ngân Hàng UNC': 'Vietcombank',
      'Nội Dung UNC': 'Cong ty B chuyen khoan hoa don'
    }
  ]);

  // 2. Trùng trên CÙNG đơn -> chặn cứng dù có tick xác nhận
  const cungDon = await timPhieuUncTrung(Order, {
    orderId: 'don-1',
    soTien: 1250000,
    ngay: '2026-12-03',
    maGiaoDich: 'ft26331-001',
    maBamTep: hash1
  });
  assert.equal(cungDon.coTrung, true);
  assert.equal(cungDon.chanCung, true);
  assert.equal(cungDon.canXacNhan, false);
  await assert.rejects(
    () => kiemTraTrungUncTruocKhiLuu(Order, {
      orderId: 'don-1',
      soTien: 1250000,
      ngay: '2026-12-03',
      maGiaoDich: 'ft26331-001',
      xacNhanTrungUnc: true,
      lyDoTrungUnc: 'Cố tình gửi lại'
    }),
    err => err.statusCode === 409 && err.code === 'UNC_TRUNG_CUNG_DON'
  );

  // 3. Phiếu đã Từ Chối được bỏ qua -> cho phép up lại
  const sauTuChoi = await timPhieuUncTrung(Order, {
    orderId: 'don-1',
    soTien: 500000,
    ngay: '2026-12-02',
    maGiaoDich: 'FT999999',
    maBamTep: hash2
  });
  assert.equal(sauTuChoi.coTrung, false);

  // 4. Trùng với ĐƠN KHÁC theo Mã GD hoặc Hash -> yêu cầu xác nhận + lý do
  const khacDon = await timPhieuUncTrung(Order, {
    orderId: 'don-3',
    soTien: 1250000,
    ngay: '2026-12-03',
    maGiaoDich: 'FT26331001',
    maBamTep: hash1
  });
  assert.equal(khacDon.coTrung, true);
  assert.equal(khacDon.chanCung, false);
  assert.equal(khacDon.canXacNhan, true);
  assert.equal(khacDon.danhSachTrung[0].maDon, 'DH1226-00001');

  await assert.rejects(
    () => kiemTraTrungUncTruocKhiLuu(Order, {
      orderId: 'don-3',
      soTien: 1250000,
      ngay: '2026-12-03',
      maGiaoDich: 'FT26331001',
      xacNhanTrungUnc: false
    }),
    err => err.statusCode === 409 && err.code === 'UNC_TRUNG_CAN_XAC_NHAN'
  );

  const canhBao = await kiemTraTrungUncTruocKhiLuu(Order, {
    orderId: 'don-3',
    soTien: 1250000,
    ngay: '2026-12-03',
    maGiaoDich: 'FT26331001',
    maBamTep: hash1,
    xacNhanTrungUnc: true,
    lyDoTrungUnc: 'Khách chuyển khoản gộp chung với đơn DH1226-00001',
    nguoiGui: 'thanhhi'
  });
  assert.equal(canhBao.coTrung, true);
  assert.equal(canhBao.mucDo, 'cao');
  assert.equal(canhBao.nguoiXacNhan, 'thanhhi');
  assert.equal(canhBao.cacDonTrung[0].maDon, 'DH1226-00001');

  // 5. Cùng số tiền + ngày nhưng KHÁC mã giao dịch -> không báo trùng giả
  const khacMaGd = await timPhieuUncTrung(Order, {
    orderId: 'don-1',
    soTien: 1250000,
    ngay: '2026-12-03',
    tenNganHang: 'MB Bank',
    maGiaoDich: 'FT88888888'
  });
  assert.equal(khacMaGd.coTrung, false);

  // 6. Không có mã GD nhưng trùng Số tiền + Ngày + Ngân hàng ở đơn khác -> nghi ngờ, cần xác nhận
  const nghiNgo = await timPhieuUncTrung(Order, {
    orderId: 'don-3',
    soTien: 900000,
    ngay: '2026-12-01',
    tenNganHang: 'Vietcombank'
  });
  assert.equal(nghiNgo.coTrung, true);
  assert.equal(nghiNgo.chanCung, false);
  assert.equal(nghiNgo.canXacNhan, true);
  assert.equal(nghiNgo.danhSachTrung[0].mucDo, 'nghi_ngo');
  assert.equal(nghiNgo.danhSachTrung[0].maDon, 'DH1226-00002');

  // 7. Chế độ sửa bỏ qua chính phiếu đang sửa nhưng vẫn đối chiếu phiếu/đơn khác
  const suaChinhMinh = await timPhieuUncTrung(Order, {
    orderId: 'don-1',
    boQuaMaPhieu: 'p-1',
    soTien: 1250000,
    ngay: '2026-12-03',
    maGiaoDich: 'FT26331001',
    maBamTep: hash1
  });
  assert.equal(suaChinhMinh.coTrung, false);

  const suaDonCu = await timPhieuUncTrung(Order, {
    orderId: 'don-2',
    boQuaPhieuCu: true,
    soTien: 900000,
    ngay: '2026-12-01',
    tenNganHang: 'Vietcombank'
  });
  assert.equal(suaDonCu.coTrung, false);
}

kiemTra()
  .then(() => console.log('Đạt: kiểm tra trùng UNC (chặn cùng đơn, cảnh báo/xác nhận khác đơn, bỏ qua từ chối & tự sửa).'))
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
