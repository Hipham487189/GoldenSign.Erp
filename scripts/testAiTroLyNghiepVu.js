const assert = require('assert');
const {
  AI_ACTION_MARKER,
  layThongTinNgayHienTaiVn,
  coNgayCuTheTrongTinNhan,
  taoRegexKhongPhanBietDau,
  moRongVietTat,
  taiDuLieuHuanLuyenDangBat,
  xoaCacheHuanLuyenGoku,
  phanTichLenhDayGoku,
  tachDoanTaiLieu,
  timDoanTaiLieuLienQuan,
  boSungNguCanhThongMinh,
  laCauHoiThongKeDonHang,
  phanTichKhoangThoiGianDonHang,
  xayDungPromptTroLy,
  chuanHoaActionTuNguCanh,
  tachHanhDongTuPhanHoi
} = require('../services/aiTroLyNghiepVu');

function matchesFilter(doc, filter) {
  if (!filter || typeof filter !== 'object') return true;
  if (Array.isArray(filter.$and)) return filter.$and.every(sub => matchesFilter(doc, sub));
  if (Array.isArray(filter.$or)) return filter.$or.some(sub => matchesFilter(doc, sub));
  if (Array.isArray(filter.$nor)) return !filter.$nor.some(sub => matchesFilter(doc, sub));

  return Object.entries(filter).every(([field, cond]) => {
    const val = doc[field];
    if (cond instanceof RegExp) {
      return val !== undefined && val !== null && cond.test(String(val));
    }
    if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
      if (cond.$ne !== undefined && val === cond.$ne) return false;
      if (cond.$type === 'string' && typeof val !== 'string') return false;
      if (cond.$type === 'date' && !(val instanceof Date)) return false;
      if (cond.$type === 'number' && typeof val !== 'number') return false;
      if (cond.$regex instanceof RegExp && !cond.$regex.test(String(val ?? ''))) return false;
      if (cond.$lt !== undefined) {
        if (val === undefined || val === null) return false;
        return val < cond.$lt;
      }
      return true;
    }
    return val === cond;
  });
}

function createFilterAwareMock(items) {
  return {
    lastFilter: null,
    find(filter = {}) {
      this.lastFilter = filter;
      const filtered = items.filter(doc => matchesFilter(doc, filter));
      return {
        select() { return this; },
        limit(n) {
          this._limit = n;
          return this;
        },
        lean: async () => (this._limit ? filtered.slice(0, this._limit) : filtered)
      };
    }
  };
}

async function run() {
  // 1. Kiểm tra ngày hiện tại chuẩn VN (UTC+7), kể cả lúc 17:30 UTC (00:30 sáng hôm sau ở VN)
  const lateUtc = new Date('2026-11-29T17:30:00.000Z');
  const vnInfo = layThongTinNgayHienTaiVn(lateUtc);
  assert.strictEqual(vnInfo.ngayVn, '30/11/2026');
  assert.strictEqual(vnInfo.ngayIso, '2026-11-30');
  assert.strictEqual(vnInfo.thu, 'Thứ Hai');

  assert.strictEqual(coNgayCuTheTrongTinNhan('Nhập đơn MST 0315505043 gói CKS 3n'), false);
  assert.strictEqual(coNgayCuTheTrongTinNhan('Nhập đơn ngày 25/11/2026 cho khách A'), true);
  assert.strictEqual(coNgayCuTheTrongTinNhan('Nhập đơn hôm qua'), true);

  // 2. Regex không phân biệt dấu khớp được chuỗi có dấu tiếng Việt
  const rxKhoi = taoRegexKhongPhanBietDau('khoi');
  const rxNghiep = taoRegexKhongPhanBietDau('nghiep');
  const rxNgoc = taoRegexKhongPhanBietDau('ngoc');
  assert.ok(rxKhoi.test('Chữ Ký Số Khởi Nghiệp 3 Năm'));
  assert.ok(rxNghiep.test('Chữ Ký Số Khởi Nghiệp 3 Năm'));
  assert.ok(rxNgoc.test('Chị Ngọc KTDV'));

  // 3. Prompt chứa ngày hiện tại VN và kiến thức nghiệp vụ DATAGS
  const prompt = xayDungPromptTroLy({
    message: 'Nhập đơn cho anh Minh 0909123456',
    context: JSON.stringify({ orders: [] }),
    history: [
      { role: 'user', text: 'Chào AI' },
      { role: 'assistant', text: 'Chào bạn, tôi có thể giúp gì?' }
    ],
    userInfo: { username: 'minh', role: 'Nhân Viên', employeeName: 'Nguyễn Văn Minh' },
    ngayHienTai: vnInfo
  });
  assert.ok(prompt.includes('30/11/2026'));
  assert.ok(prompt.includes('2026-11-30'));
  assert.ok(prompt.includes('Soạn Hồ Sơ'));
  assert.ok(prompt.includes('sanPhamId'));
  assert.ok(prompt.includes('Nguyễn Văn Minh'));
  assert.ok(prompt.includes('Nhân viên: Chào AI'));

  // 4. Tách __AI_ACTION_JSON__ cho create_order & upload_unc & legacy & invalid type
  const res1 = tachHanhDongTuPhanHoi(
    `Tôi đã chuẩn bị đơn hàng mới.\n${AI_ACTION_MARKER}{"type":"create_order","summary":"Đơn anh Minh","data":{"tenKhachHang":"Anh Minh","sdt":"0909123456","ncc":"VIETTEL"}}`
  );
  assert.strictEqual(res1.answer, 'Tôi đã chuẩn bị đơn hàng mới.');
  assert.strictEqual(res1.action.type, 'create_order');

  const res2 = tachHanhDongTuPhanHoi(
    `Đã đọc phiếu UNC 1.500.000đ.\n${AI_ACTION_MARKER}{"type":"upload_unc","summary":"Up UNC DH-1126-00001","data":{"orderCode":"DH-1126-00001","soTien":1500000,"ngayThanhToan":"2026-11-27"}}`
  );
  assert.strictEqual(res2.action.type, 'upload_unc');
  assert.strictEqual(res2.action.data.soTien, 1500000);

  const res3 = tachHanhDongTuPhanHoi(`Xin lỗi.\n${AI_ACTION_MARKER}{"type":"delete_database","data":{}}`);
  assert.strictEqual(res3.action, null);

  const res4 = tachHanhDongTuPhanHoi('Đã tìm thấy đơn.\n__INVOICE_JSON__{"orderId":"abc","orderCode":"DH-1126-00002","company":"ABC"}');
  assert.strictEqual(res4.action.type, 'create_invoice');

  // 5. Test tìm kiếm thực sự qua MongoDB filter mock: có dấu, viết tắt, sai chính tả nhẹ, lọc hết hạn, tách bạch tài chính
  const CustomerMock = createFilterAwareMock([
    { _id: 'cust-ngoc-1', code: 'KH001', name: 'Chị Ngọc KTDV', phone: '0909888777', email: 'ngoc@ktdv.vn', mst: '', company: 'KTDV Ngọc', deliveryAddress: '123 Lê Lợi, Q1', isActive: true },
    { _id: 'cust-other', code: 'KH002', name: 'Anh Hùng', phone: '0911222333', email: '', mst: '', company: 'Công ty B', isActive: true }
  ]);
  const SanPhamMock = createFilterAwareMock([
    {
      _id: 'sp-vina-kn-3n',
      'MÃ SẢN PHẨM': 'VINA-CKS-KN-3N',
      'TÊN SẢN PHẨM': 'Chữ Ký Số Khởi Nghiệp 3 Năm',
      'LOẠI SẢN PHẨM': 'Chữ Ký Số',
      NCC: 'VINA',
      'Hình Thức': 'Cấp mới',
      VAT: 8,
      'GIÁ SAU THUẾ': 1850000,
      'THỰC ĐÓNG CÔNG TY': 900000,
      'THỰC CÔNG NỢ CTY': 650000
    },
    {
      _id: 'sp-vina-kn-1n',
      'MÃ SẢN PHẨM': 'VINA-CKS-KN-1N',
      'TÊN SẢN PHẨM': 'Chữ Ký Số Khởi Nghiệp 1 Năm',
      'LOẠI SẢN PHẨM': 'Chữ Ký Số',
      NCC: 'VINA',
      'Hình Thức': 'Cấp mới',
      VAT: 8,
      'GIÁ SAU THUẾ': 990000,
      'THỰC ĐÓNG CÔNG TY': 500000,
      'THỰC CÔNG NỢ CTY': 350000
    },
    {
      _id: 'sp-expired',
      'MÃ SẢN PHẨM': 'OLD-CKS-3N',
      'TÊN SẢN PHẨM': 'Chữ Ký Số Khởi Nghiệp 3 Năm (Cũ)',
      'LOẠI SẢN PHẨM': 'Chữ Ký Số',
      NCC: 'VINA',
      'Hình Thức': 'Cấp mới',
      'GIÁ SAU THUẾ': 1200000,
      'Ngày kết thúc': '2020-01-01'
    },
    {
      _id: 'sp-hddt-300',
      'MÃ SẢN PHẨM': 'VT-HDDT-300',
      'TÊN SẢN PHẨM': 'Hóa Đơn Điện Tử 300 Số',
      'LOẠI SẢN PHẨM': 'Hóa Đơn Điện Tử',
      NCC: 'VIETTEL',
      'Hình Thức': 'Cấp mới',
      'GIÁ SAU THUẾ': 500000,
      'THỰC ĐÓNG CÔNG TY': 250000,
      'THỰC CÔNG NỢ CTY': 200000
    }
  ]);

  const mockVietQrFetch = async (url) => {
    assert.ok(url.includes('0315505043'));
    return {
      ok: true,
      async json() {
        return {
          code: '00',
          data: { name: 'CÔNG TY TNHH MẪU 0315505043', address: 'Quận 1, TP. Hồ Chí Minh' }
        };
      }
    };
  };

  const smart = await boSungNguCanhThongMinh({
    message: 'Nhập Đơn Hàng Mới MST: 0315505043\nGói CKS khởi ngiệp 3n\nChị Ngọc KTDV',
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    canViewCustomers: true,
    canViewFinancials: true,
    fetchImpl: mockVietQrFetch
  });

  assert.strictEqual(smart.mstLookup.tenCongTy, 'CÔNG TY TNHH MẪU 0315505043');
  assert.strictEqual(smart.matchedCustomers[0].id, 'cust-ngoc-1');
  assert.strictEqual(smart.matchedCustomers[0].deliveryAddress, '123 Lê Lợi, Q1');
  assert.ok(smart.matchedPackages.every(p => p.sanPhamId !== 'sp-expired'), 'Không được trả gói đã hết hạn');
  assert.strictEqual(smart.matchedPackages[0].sanPhamId, 'sp-vina-kn-3n');
  assert.strictEqual(smart.matchedPackages[0].maSanPham, 'VINA-CKS-KN-3N');
  assert.strictEqual(smart.matchedPackages[0].tenGoi, 'Chữ Ký Số Khởi Nghiệp 3 Năm');
  assert.strictEqual(smart.matchedPackages[0].giaSauThue, 1850000);
  assert.strictEqual(smart.matchedPackages[0].thucDongCongTy, 900000);
  assert.strictEqual(smart.matchedPackages[0].thucCongNoCty, 650000);

  // Ẩn tài chính khi canViewFinancials = false
  const smartNoFin = await boSungNguCanhThongMinh({
    message: 'Gói HDDT 300 số VT',
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    canViewCustomers: false,
    canViewFinancials: false,
    fetchImpl: mockVietQrFetch
  });
  assert.strictEqual(smartNoFin.matchedPackages[0].sanPhamId, 'sp-hddt-300');
  assert.strictEqual(smartNoFin.matchedPackages[0].thucDongCongTy, undefined);
  assert.strictEqual(smartNoFin.matchedPackages[0].thucCongNoCty, undefined);

  // 6. Hậu kiểm chuanHoaActionTuNguCanh: sửa ngày sai từ AI, điền đủ thông tin sản phẩm & khách hàng
  const aiWrongAction = {
    type: 'create_order',
    summary: 'Tạo đơn CKS',
    data: {
      ngayDangKy: '15/01/2024',
      tenKhachHang: 'Chị Ngọc KTDV',
      goi: 'Chữ Ký Số Khởi Nghiệp 3 Năm',
      ncc: 'VINA'
    }
  };
  const fixedAction = chuanHoaActionTuNguCanh(aiWrongAction, {
    smartContext: smart,
    message: 'Nhập đơn MST 0315505043 gói CKS KN 3n cho Chị Ngọc KTDV',
    ngayHienTai: vnInfo,
    canViewFinancials: true
  });
  assert.strictEqual(fixedAction.data.ngayDangKy, '30/11/2026');
  assert.strictEqual(fixedAction.data.sanPhamId, 'sp-vina-kn-3n');
  assert.strictEqual(fixedAction.data.maSanPham, 'VINA-CKS-KN-3N');
  assert.strictEqual(fixedAction.data.loaiSanPham, 'Chữ Ký Số');
  assert.strictEqual(fixedAction.data.hinhThuc, 'Cấp mới');
  assert.strictEqual(fixedAction.data.thanhTien, 1850000);
  assert.strictEqual(fixedAction.data.thucDongCongTy, 900000);
  assert.strictEqual(fixedAction.data.thucCongNoCty, 650000);
  assert.strictEqual(fixedAction.data.customerId, 'cust-ngoc-1');
  assert.strictEqual(fixedAction.data.sdt, '0909888777');
  assert.strictEqual(fixedAction.data.diaChiGiaoNhan, '123 Lê Lợi, Q1');
  assert.strictEqual(fixedAction.data.tenCongTy, 'CÔNG TY TNHH MẪU 0315505043');
  assert.strictEqual(fixedAction.data.tinhTrang, 'Soạn Hồ Sơ');

  // Khi user nêu ngày cụ thể -> giữ nguyên ngày đó
  const fixedExplicitDate = chuanHoaActionTuNguCanh(aiWrongAction, {
    smartContext: smart,
    message: 'Nhập đơn ngày 15/01/2024 MST 0315505043 gói CKS KN 3n',
    ngayHienTai: vnInfo,
    canViewFinancials: true
  });
  assert.strictEqual(fixedExplicitDate.data.ngayDangKy, '15/01/2024');

  // 7. Ngữ cảnh đa lượt qua history
  const smartMultiTurn = await boSungNguCanhThongMinh({
    message: 'Chọn gói 3 năm VINA nhé',
    history: [{ role: 'user', text: 'Lên đơn MST 0315505043 gói CKS khởi nghiệp cho Chị Ngọc KTDV' }],
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    canViewCustomers: true,
    canViewFinancials: true,
    fetchImpl: mockVietQrFetch
  });
  assert.strictEqual(smartMultiTurn.mstLookup.mst, '0315505043');
  assert.strictEqual(smartMultiTurn.matchedCustomers[0].id, 'cust-ngoc-1');
  assert.strictEqual(smartMultiTurn.matchedPackages[0].sanPhamId, 'sp-vina-kn-3n');

  // 8. Test phân tích lệnh /day (Cách 2)
  assert.strictEqual(phanTichLenhDayGoku('Nhập đơn bình thường'), null);
  assert.strictEqual(phanTichLenhDayGoku('/day').hopLe, false);
  const cmdRule = phanTichLenhDayGoku('/day Khi tạo đơn CKS khởi nghiệp luôn chọn Cấp mới');
  assert.strictEqual(cmdRule.hopLe, true);
  assert.strictEqual(cmdRule.loai, 'quy_tac');
  const cmdAlias = phanTichLenhDayGoku('/day KN3 = Chữ Ký Số Khởi Nghiệp 3 Năm');
  assert.strictEqual(cmdAlias.hopLe, true);
  assert.strictEqual(cmdAlias.loai, 'viet_tat');
  assert.strictEqual(cmdAlias.tuVietTat, 'kn3');
  const cmdExample = phanTichLenhDayGoku('/day vi-du Nhập đơn KN3 cho chị Ngọc => Chọn gói VINA CKS Khởi Nghiệp 3 Năm');
  assert.strictEqual(cmdExample.hopLe, true);
  assert.strictEqual(cmdExample.loai, 'vi_du');

  // 9. Test cache + áp dụng từ điển viết tắt & quy tắc tự dạy vào tìm kiếm và prompt
  let dbQueryCount = 0;
  const AiHuanLuyenMock = {
    find(filter) {
      dbQueryCount += 1;
      const items = [
        { loai: 'quy_tac', tieuDe: 'Mặc định Cấp mới', noiDung: 'Gói KN3 luôn chọn Hình thức = Cấp mới', dangBat: true },
        { loai: 'viet_tat', tieuDe: 'KN3', tuVietTat: 'kn3', noiDung: 'Chữ Ký Số Khởi Nghiệp 3 Năm', dangBat: true },
        { loai: 'vi_du', tieuDe: 'Mẫu KN3', noiDung: 'Lên đơn KN3 cho chị Ngọc', ketQuaMongMuon: 'Chọn gói VINA CKS Khởi Nghiệp 3 Năm', dangBat: true },
        { loai: 'tai_lieu', tieuDe: 'Quy trình hoàn tất hồ sơ CKS', tenTep: 'quy-trinh-cks.pdf', noiDung: 'Khi nộp hồ sơ chữ ký số VINA cần đủ GPKD, CCCD người đại diện và Giấy đăng ký có đóng dấu mộc.', dangBat: true }
      ].filter(x => x.loai === filter.loai && x.dangBat);
      return {
        select() { return this; },
        sort() { return this; },
        limit() { return this; },
        lean: async () => items
      };
    }
  };
  xoaCacheHuanLuyenGoku();
  const huanLuyen1 = await taiDuLieuHuanLuyenDangBat(AiHuanLuyenMock);
  assert.strictEqual(dbQueryCount, 4);
  const huanLuyen2 = await taiDuLieuHuanLuyenDangBat(AiHuanLuyenMock);
  assert.strictEqual(dbQueryCount, 4, 'Lần gọi thứ 2 phải dùng cache');
  xoaCacheHuanLuyenGoku();
  await taiDuLieuHuanLuyenDangBat(AiHuanLuyenMock);
  assert.strictEqual(dbQueryCount, 8, 'Sau xoaCacheHuanLuyenGoku phải query lại');

  // 10. Test tách đoạn & tìm đoạn tài liệu liên quan nạp vào prompt
  const chunks = tachDoanTaiLieu('Dòng 1 ngắn\nDòng 2 ngắn', 15);
  assert.strictEqual(chunks.length, 2);
  const relatedDocs = timDoanTaiLieuLienQuan({
    message: 'Nộp hồ sơ chữ ký số VINA cần giấy tờ gì?',
    taiLieu: huanLuyen1.taiLieu,
    vietTat: huanLuyen1.vietTat
  });
  assert.strictEqual(relatedDocs.length, 1);
  assert.ok(relatedDocs[0].noiDung.includes('GPKD, CCCD'));

  const promptDoc = xayDungPromptTroLy({
    message: 'Nộp hồ sơ chữ ký số VINA cần giấy tờ gì?',
    huanLuyen: huanLuyen1,
    ngayHienTai: vnInfo
  });
  assert.ok(promptDoc.includes('TÀI LIỆU NGHIỆP VỤ LIÊN QUAN ĐÃ HUẤN LUYỆN'));
  assert.ok(promptDoc.includes('quy-trinh-cks.pdf'));

  assert.strictEqual(moRongVietTat('goi kn3', huanLuyen1.vietTat), 'goi chu ky so khoi nghiep 3 nam');
  const smartTrained = await boSungNguCanhThongMinh({
    message: 'Nhập đơn gói KN3 cho Chị Ngọc KTDV',
    huanLuyen: huanLuyen1,
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    canViewCustomers: true,
    canViewFinancials: true,
    fetchImpl: mockVietQrFetch
  });
  assert.strictEqual(smartTrained.matchedPackages[0].sanPhamId, 'sp-vina-kn-3n');

  const promptTrained = xayDungPromptTroLy({
    message: 'Nhập đơn gói KN3',
    huanLuyen: huanLuyen1,
    ngayHienTai: vnInfo
  });
  assert.ok(promptTrained.includes('QUY TẮC HUẤN LUYỆN RIÊNG CỦA QUẢN TRỊ VIÊN'));
  assert.ok(promptTrained.includes('Gói KN3 luôn chọn Hình thức = Cấp mới'));
  assert.ok(promptTrained.includes('"kn3" = "Chữ Ký Số Khởi Nghiệp 3 Năm"'));
  assert.ok(promptTrained.includes('Lên đơn KN3 cho chị Ngọc'));

  // 7. Thống kê đơn hàng cho Goku: nhận diện đúng câu hỏi, phân tích khoảng thời gian & không chạy khi không cần
  const ngayTestStats = { ngayVn: '03/12/2026', ngayIso: '2026-12-03', thu: 'Thứ Năm' };
  assert.strictEqual(laCauHoiThongKeDonHang('vậy hôm nay trong đơn hàng có bao nhiêu đơn'), true);
  assert.strictEqual(laCauHoiThongKeDonHang('thống kê đơn hàng tháng này'), true);
  assert.strictEqual(laCauHoiThongKeDonHang('nhập đơn mới cho công ty ABC'), false);

  const khoangHomNay = phanTichKhoangThoiGianDonHang('hôm nay có bao nhiêu đơn', ngayTestStats);
  assert.strictEqual(khoangHomNay.start.toISOString(), '2026-12-03T00:00:00.000Z');
  assert.strictEqual(khoangHomNay.end.toISOString(), '2026-12-04T00:00:00.000Z');

  const khoangHomQua = phanTichKhoangThoiGianDonHang('hôm qua có mấy đơn', ngayTestStats);
  assert.strictEqual(khoangHomQua.start.toISOString(), '2026-12-02T00:00:00.000Z');
  assert.strictEqual(khoangHomQua.end.toISOString(), '2026-12-03T00:00:00.000Z');

  const khoangThangNay = phanTichKhoangThoiGianDonHang('tháng này có bao nhiêu đơn', ngayTestStats);
  assert.strictEqual(khoangThangNay.start.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.strictEqual(khoangThangNay.end.toISOString(), '2027-01-01T00:00:00.000Z');

  const khoangNgayCuThe = phanTichKhoangThoiGianDonHang('ngày 02/12/2026 có bao nhiêu đơn', ngayTestStats);
  assert.strictEqual(khoangNgayCuThe.start.toISOString(), '2026-12-02T00:00:00.000Z');
  assert.strictEqual(khoangNgayCuThe.end.toISOString(), '2026-12-03T00:00:00.000Z');

  const aggCalls = [];
  const DonHangMock = {
    aggregate(pipeline) {
      aggCalls.push(pipeline);
      return {
        option() {
          return Promise.resolve([{
            tongQuan: [{ _id: null, tongSoDon: 5, tongThanhTien: 7500000 }],
            theoTinhTrang: [{ _id: 'Đã Kích Hoạt', soLuong: 3 }, { _id: 'Soạn Hồ Sơ', soLuong: 2 }],
            theoNhanVien: [{ _id: 'Hi', soLuong: 5 }],
            donMoiNhat: [{ ma: 'DH2026-0001', tinhTrang: 'Đã Kích Hoạt', nhanVien: 'Hi' }]
          }]);
        }
      };
    }
  };

  const smartStats = await boSungNguCanhThongMinh({
    message: 'vậy hôm nay trong đơn hàng có bao nhiêu đơn',
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    DonHang: DonHangMock,
    orderScopeFilter: { archivedAt: null, 'Nhân Viên Đăng Ký': 'Hi' },
    ngayHienTai: ngayTestStats,
    canViewOrders: true,
    canViewCustomers: true,
    canViewFinancials: true,
    fetchImpl: mockVietQrFetch
  });
  assert.strictEqual(aggCalls.length, 1);
  assert.strictEqual(aggCalls[0][0].$match['Nhân Viên Đăng Ký'], 'Hi');
  assert.strictEqual(aggCalls[0][0].$match.registeredAtDate.$gte.toISOString(), '2026-12-03T00:00:00.000Z');
  assert.strictEqual(smartStats.orderStats.tongSoDon, 5);
  assert.strictEqual(smartStats.orderStats.tongThanhTien, 7500000);

  // Không chạy aggregate khi hỏi nhập đơn bình thường hoặc không có quyền xem đơn
  await boSungNguCanhThongMinh({
    message: 'nhập đơn CKS 3 năm cho công ty ABC',
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    DonHang: DonHangMock,
    orderScopeFilter: { archivedAt: null },
    ngayHienTai: ngayTestStats,
    canViewOrders: true,
    fetchImpl: mockVietQrFetch
  });
  await boSungNguCanhThongMinh({
    message: 'hôm nay có bao nhiêu đơn',
    Customer: CustomerMock,
    SanPham: SanPhamMock,
    DonHang: DonHangMock,
    orderScopeFilter: { archivedAt: null },
    ngayHienTai: ngayTestStats,
    canViewOrders: false,
    fetchImpl: mockVietQrFetch
  });
  assert.strictEqual(aggCalls.length, 1);

  console.log('✅ Tất cả kiểm thử AI Goku (ngày VN, tìm kiếm có dấu, đủ thông tin sản phẩm, đa lượt, huấn luyện & /day) đã đạt!');
}

run().catch(err => {
  console.error('❌ Test thất bại:', err);
  process.exit(1);
});
