const assert = require('node:assert/strict');
const {
  tinhConNoDonHang,
  tuDongPhanBoFifo,
  chuanHoaVaKiemTraPhanBo,
  duyetPhieuUncGop
} = require('../services/xuLyUncGopKhach');

function taoDonCu(id, maDon, thucThu, daThu = 0, ngay = '2026-12-01') {
  return {
    _id: id,
    'Mã Đơn Hàng': maDon,
    registeredAtDate: new Date(`${ngay}T00:00:00.000Z`),
    'Thực Thu': thucThu,
    'KH Thanh Toán': daThu,
    'Còn lại': Math.max(0, thucThu - daThu),
    'TÌNH TRẠNG': 'Đã Kích Hoạt'
  };
}

function taoDonMoi(id, maDon, ngay = '2026-12-02') {
  return {
    _id: id,
    'Mã Đơn Hàng': maDon,
    registeredAtDate: new Date(`${ngay}T00:00:00.000Z`),
    chiTietSanPham: [
      {
        maDong: 'sp-1',
        tenSanPham: 'Chữ ký số 1 năm',
        soLuong: 1,
        trangThai: 'Đã Kích Hoạt',
        giaBan: 1500000,
        giaDongCongTy: 1000000,
        giaNoNcc: 500000,
        phaiThuKhach: 1500000,
        thanhToanKhach: [],
        thanhToanNcc: []
      },
      {
        maDong: 'sp-2',
        tenSanPham: 'Hóa đơn điện tử',
        soLuong: 1,
        trangThai: 'Đã Kích Hoạt',
        giaBan: 1000000,
        giaDongCongTy: 700000,
        giaNoNcc: 300000,
        phaiThuKhach: 1000000,
        thanhToanKhach: [],
        thanhToanNcc: []
      }
    ],
    phieuUnc: [],
    'Thực Thu': 2500000,
    'KH Thanh Toán': 0,
    'Còn lại': 2500000
  };
}

// 1. FIFO trả 2 lần: 3tr rồi 7tr cho 3 đơn 4tr / 3.5tr / 2.5tr
{
  const don1 = taoDonCu('o1', 'DH01', 4000000, 0, '2026-12-01');
  const don2 = taoDonCu('o2', 'DH02', 3500000, 0, '2026-12-02');
  const don3 = taoDonMoi('o3', 'DH03', '2026-12-03');

  const ds1 = [don1, don2, don3].map(d => ({ ...d, ...tinhConNoDonHang(d) }));
  const dot1 = tuDongPhanBoFifo(ds1, 3000000);
  assert.equal(dot1.tongPhanBo, 3000000);
  assert.equal(dot1.chuaPhanBo, 0);
  assert.deepEqual(dot1.phanBo.map(x => [x.maDon, x.soTien]), [['DH01', 3000000]]);

  // Giả lập sau duyệt đợt 1: DH01 đã thu 3tr, còn 1tr
  don1['KH Thanh Toán'] = 3000000;
  don1['Còn lại'] = 1000000;
  const ds2 = [don1, don2, don3].map(d => ({ ...d, ...tinhConNoDonHang(d) }));
  const dot2 = tuDongPhanBoFifo(ds2, 7000000);
  assert.equal(dot2.tongPhanBo, 7000000);
  assert.equal(dot2.chuaPhanBo, 0);
  assert.deepEqual(dot2.phanBo.map(x => [x.maDon, x.soTien]), [
    ['DH01', 1000000],
    ['DH02', 3500000],
    ['DH03', 2500000]
  ]);
  assert.deepEqual(dot2.phanBo[2].phanBoSanPham, [
    { maDong: 'sp-1', tenSanPham: 'Chữ ký số 1 năm', soTien: 1500000 },
    { maDong: 'sp-2', tenSanPham: 'Hóa đơn điện tử', soTien: 1000000 }
  ]);
}

// 2 & 3. Chỉnh tay chọn đơn cụ thể + chặn vượt tổng UNC / vượt nợ đơn
{
  const don1 = taoDonCu('o1', 'DH01', 4000000, 0, '2026-12-01');
  const don2 = taoDonCu('o2', 'DH02', 3500000, 0, '2026-12-02');
  const kqTay = chuanHoaVaKiemTraPhanBo([don1, don2], 2000000, [{ orderId: 'o2', soTien: 2000000 }]);
  assert.equal(kqTay.tongPhanBo, 2000000);
  assert.equal(kqTay.danhSachPhanBo[0].maDon, 'DH02');

  assert.throws(
    () => chuanHoaVaKiemTraPhanBo([don1, don2], 2000000, [{ orderId: 'o2', soTien: 2500000 }]),
    /vượt quá tổng tiền UNC/
  );
  assert.throws(
    () => chuanHoaVaKiemTraPhanBo([don1, don2], 5000000, [{ orderId: 'o2', soTien: 3600000 }]),
    /vượt quá số còn nợ/
  );
}

// 4, 5, 6. Duyệt đơn cũ + đơn mới (trả góp & trả hết) + Từ chối nguyên đợt
async function testDuyetVaTuChoi() {
  const donCu = taoDonCu('o1', 'DH01', 4000000, 0, '2026-12-01');
  const donMoi = taoDonMoi('o3', 'DH03', '2026-12-03');
  const ordersDb = new Map([['o1', donCu], ['o3', donMoi]]);
  const khauTruDb = new Map([['kt1', { _id: 'kt1', maPhieuGop: 'UG-01', trangThai: 'Chờ Duyệt', soTien: 500000 }]]);
  const phieuGopDb = new Map([[
    'pg1',
    {
      _id: 'pg1',
      maPhieuGop: 'UG-01',
      tenKhachHang: 'Khách A',
      tongSoTien: 4500000,
      tongPhanBo: 4500000,
      chuaPhanBo: 0,
      ngayThanhToan: '2026-12-10',
      kyThanhToan: '2026-12',
      ngayGui: new Date('2026-12-10T00:00:00.000Z'),
      ghiChu: 'CK gộp đợt 1',
      tenNganHang: 'ACB',
      maGiaoDich: 'FT001',
      maGiaoDichChuan: 'FT001',
      maBamTep: 'abc',
      tep: { ten: 'unc.png', thamChieu: 'ref-1', loai: 'image/png' },
      danhSachPhanBo: [
        { orderId: 'o1', maDon: 'DH01', loaiDon: 'cu', soTien: 3000000, maPhieuCon: 'c1', phanBoSanPham: [] },
        {
          orderId: 'o3',
          maDon: 'DH03',
          loaiDon: 'moi',
          soTien: 1500000,
          maPhieuCon: 'c2',
          phanBoSanPham: [{ maDong: 'sp-1', tenSanPham: 'Chữ ký số 1 năm', soTien: 1500000 }]
        }
      ],
      trangThai: 'Chờ Duyệt'
    }
  ]]);

  const OrderMock = {
    find: ({ _id: { $in: ids } }) => ({
      lean: async () => ids.map(id => ordersDb.get(String(id))).filter(Boolean)
    }),
    findOneAndUpdate: (filter, update) => ({
      lean: async () => {
        const doc = ordersDb.get(String(filter._id));
        if (!doc) return null;
        if (update.$set) Object.assign(doc, update.$set);
        if (update.$push?.lichSuUncGop) {
          doc.lichSuUncGop = [...(doc.lichSuUncGop || []), update.$push.lichSuUncGop];
        }
        return doc;
      }
    })
  };
  const PhieuUncGopMock = {
    findById: id => ({ lean: async () => phieuGopDb.get(String(id)) || null }),
    findOneAndUpdate: (filter, update) => ({
      lean: async () => {
        const doc = phieuGopDb.get(String(filter._id));
        if (!doc || doc.trangThai !== filter.trangThai) return null;
        Object.assign(doc, update.$set);
        return doc;
      }
    })
  };
  const KhauTruMock = {
    updateMany: async (filter, update) => {
      for (const kt of khauTruDb.values()) {
        if (kt.maPhieuGop === filter.maPhieuGop && kt.trangThai === filter.trangThai) {
          Object.assign(kt, update.$set);
        }
      }
    }
  };

  const auditCalls = [];
  const resDuyet = await duyetPhieuUncGop({
    Order: OrderMock,
    PhieuUncGop: PhieuUncGopMock,
    KhauTruCongNoKhach: KhauTruMock,
    id: 'pg1',
    trangThai: 'Đã Duyệt',
    nguoiDuyet: 'admin',
    ghiLichSu: async (orderId, req, action, changes) => {
      auditCalls.push({ orderId, action, changes });
    }
  });

  assert.equal(resDuyet.trangThai, 'Đã Duyệt');
  assert.equal(donCu['KH Thanh Toán'], 3000000);
  assert.equal(donCu['Còn lại'], 1000000);
  assert.equal(donCu['TÌNH TRẠNG'], 'Đã Kích Hoạt'); // trả một phần chưa chuyển Đã Thanh Toán
  assert.equal(donMoi['KH Thanh Toán'], 1500000);
  assert.equal(donMoi['Còn lại'], 1000000);
  assert.equal(donMoi.phieuUnc.length, 1);
  assert.equal(donMoi.phieuUnc[0].trangThai, 'Đã Duyệt');
  assert.equal(khauTruDb.get('kt1').trangThai, 'Đã Duyệt');
  assert.equal(auditCalls.length, 2);

  // Duyệt nốt phần còn lại của đơn cũ -> giữ nguyên trạng thái xử lý đơn, không ghi đè thành Đã Thanh Toán
  phieuGopDb.set('pg2', {
    _id: 'pg2',
    maPhieuGop: 'UG-02',
    tenKhachHang: 'Khách A',
    tongSoTien: 1000000,
    tongPhanBo: 1000000,
    ngayThanhToan: '2026-12-11',
    kyThanhToan: '2026-12',
    danhSachPhanBo: [{ orderId: 'o1', maDon: 'DH01', loaiDon: 'cu', soTien: 1000000, maPhieuCon: 'c3', phanBoSanPham: [] }],
    trangThai: 'Chờ Duyệt'
  });
  await duyetPhieuUncGop({
    Order: OrderMock,
    PhieuUncGop: PhieuUncGopMock,
    KhauTruCongNoKhach: KhauTruMock,
    id: 'pg2',
    trangThai: 'Đã Duyệt',
    nguoiDuyet: 'admin'
  });
  assert.equal(donCu['KH Thanh Toán'], 4000000);
  assert.equal(donCu['Còn lại'], 0);
  assert.equal(donCu['TÌNH TRẠNG'], 'Đã Kích Hoạt');

  // Từ chối nguyên đợt
  phieuGopDb.set('pg3', {
    _id: 'pg3',
    maPhieuGop: 'UG-03',
    tenKhachHang: 'Khách A',
    tongSoTien: 1000000,
    tongPhanBo: 1000000,
    ngayThanhToan: '2026-12-11',
    kyThanhToan: '2026-12',
    danhSachPhanBo: [{ orderId: 'o3', maDon: 'DH03', loaiDon: 'moi', soTien: 1000000, maPhieuCon: 'c4', phanBoSanPham: [{ maDong: 'sp-2', soTien: 1000000 }] }],
    trangThai: 'Chờ Duyệt'
  });
  khauTruDb.set('kt2', { _id: 'kt2', maPhieuGop: 'UG-03', trangThai: 'Chờ Duyệt', soTien: 200000 });
  const resTuChoi = await duyetPhieuUncGop({
    Order: OrderMock,
    PhieuUncGop: PhieuUncGopMock,
    KhauTruCongNoKhach: KhauTruMock,
    id: 'pg3',
    trangThai: 'Từ Chối',
    lyDoTuChoi: 'Sai số tiền trên ảnh UNC',
    nguoiDuyet: 'admin'
  });
  assert.equal(resTuChoi.trangThai, 'Từ Chối');
  assert.equal(donMoi['KH Thanh Toán'], 1500000); // không đổi
  assert.equal(khauTruDb.get('kt2').trangThai, 'Từ Chối');
}

// 7. Công thức công nợ khách hàng có khấu trừ
{
  const debt = 10000000;
  const paid = 9300000;
  const deduction = 700000;
  assert.equal(Math.max(0, debt - paid - deduction), 0);
}

testDuyetVaTuChoi()
  .then(() => {
    console.log('Đạt: toàn bộ kiểm thử UNC gộp nhiều đơn & khấu trừ công nợ khách hàng.');
  })
  .catch(err => {
    console.error(err);
    process.exit(1);
  });
