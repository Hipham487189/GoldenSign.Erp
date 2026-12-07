const EmployeePayable = require('../models/EmployeePayable');
const EmployeeDebtCharge = require('../models/EmployeeDebtCharge');
const EmployeeOpeningAdjustment = require('../models/EmployeeOpeningAdjustment');
const ThietLapLuongNhanVien = require('../models/ThietLapLuongNhanVien');
const ExpenseRate = require('../models/ExpenseRate');
const Employee = require('../models/Employee');
const ChuyenPhatNhanh = require('../models/ChuyenPhatNhanh');
const BangLuongNhanVien = require('../models/BangLuongNhanVien');
const UncTamUngNhanVien = require('../models/UncTamUngNhanVien');
const ExcelJS = require('exceljs');
const { chuanHoaTimKiem } = require('../services/chuyenPhatNhanhSheetSync');
const { dongDaKichHoat, tongHopDongKichHoat } = require('../services/tongHopChiTietDonHang');
const { ghiSauCapNhat } = require('../services/nhatKyCongCu');

const UNC_APPROVED = 'Đã Duyệt';
const PAYABLE_FIELDS = ['salary', 'advance', 'dossierFee', 'otherFee', 'deliveryFee'];
const DEBT_CHARGE_FIELDS = ['tienDienThoai', 'chiPhiKhac'];
const MAX_AMOUNT = 1e12;
const CAC_TEN_PHI_HS_ONE_KEY = ['phí tạm giữ hs one', 'phí tạm giũ hs one'];
const GIOI_HAN_MUC_PHI_HS_ONE = 100;

const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const round = value => Math.round(Number(value) || 0);

function tinhConLaiLuong({ luongCung = 0, phiGiaoNhan = 0, phiHoSo = null, dienThoai = 0, tamUng = 0, tongCongNoThang = 0 } = {}) {
  return round(
    (Number(luongCung || 0) + Number(phiGiaoNhan || 0) + Number(phiHoSo || 0))
    + Number(dienThoai || 0)
    - Number(tamUng || 0)
    - Number(tongCongNoThang || 0)
  );
}

module.exports = function registerEmployeeSettlement(router, h) {
  const { Order, EmployeePayment, scopedEmployee, requestError, sendRouteError, dateExpression, validYear, pageParams, ORDER_DATE, EMPLOYEE_NAME, ACTIVE_ORDER, hoTroNhieuSanPham, dieuKienDonKhach } = h;

  const money = field => ({ $convert: { input: { $replaceAll: { input: { $toString: { $ifNull: [`$${field}`, ''] } }, find: ',', replacement: '' } }, to: 'double', onError: 0, onNull: 0 } });
  const nameCondition = name => ({ $regex: `^${escapeRegex(name)}$`, $options: 'i' });
  const kyThanhToanNhanVien = {
    $cond: [
      { $ne: [{ $ifNull: ['$paymentPeriod', ''] }, ''] },
      '$paymentPeriod',
      { $substrBytes: [{ $convert: { input: '$paymentDate', to: 'string', onError: '', onNull: '' } }, 0, 7] }
    ]
  };
  const ngayTheoKyThanhToan = {
    $dateFromString: { dateString: { $concat: ['$kyThanhToan', '-01'] }, format: '%Y-%m-%d', onError: null, onNull: null }
  };
  const orderBase = name => ({ ...(hoTroNhieuSanPham ? dieuKienDonKhach() : ACTIVE_ORDER), ...(name ? { [EMPLOYEE_NAME]: nameCondition(name) } : {}) });
  const paymentBase = name => (name ? { employee: nameCondition(name) } : {});
  const uncPaidAt = { $ifNull: [dateExpression('Ngày Thanh Toán UNC'), { $ifNull: [dateExpression('Ngày Upload UNC'), `$${ORDER_DATE}`] }] };
  const chuoiKy = expr => ({ $trim: { input: { $convert: { input: expr, to: 'string', onError: '', onNull: '' } } } });
  const kyHopLe = expr => ({ $cond: [{ $regexMatch: { input: chuoiKy(expr), regex: '^\\d{4}-(0[1-9]|1[0-2])$' } }, chuoiKy(expr), null] });
  const ngayTheoKyHoacNgay = (kyExpr, ngayFallbackExpr) => ({
    $cond: [
      { $regexMatch: { input: chuoiKy(kyExpr), regex: '^\\d{4}-(0[1-9]|1[0-2])$' } },
      { $dateFromString: { dateString: { $concat: [chuoiKy(kyExpr), '-01'] }, format: '%Y-%m-%d', onError: null, onNull: null } },
      ngayFallbackExpr
    ]
  });
  const uncCu = {
    $cond: [{ $eq: ['$Trạng Thái UNC', UNC_APPROVED] },
      [{
        amount: money('Số Tiền UNC'),
        date: uncPaidAt,
        periodDate: ngayTheoKyHoacNgay('$Kỳ Thanh Toán UNC', uncPaidAt),
        paymentPeriod: kyHopLe('$Kỳ Thanh Toán UNC'),
        fileName: '$Tên File UNC', content: '$Nội Dung UNC', status: '$Trạng Thái UNC'
      }],
      []]
  };
  const phieuDaDuyet = {
    $filter: {
      input: { $cond: [{ $isArray: '$phieuUnc' }, '$phieuUnc', []] },
      as: 'phieu', cond: { $eq: ['$$phieu.trangThai', UNC_APPROVED] }
    }
  };
  const uncMoiDate = { $dateFromString: { dateString: '$$phieu.ngay', format: '%Y-%m-%d', onError: null, onNull: null } };
  const uncMoi = {
    $map: { input: phieuDaDuyet, as: 'phieu', in: {
      amount: '$$phieu.soTien',
      date: uncMoiDate,
      periodDate: ngayTheoKyHoacNgay('$$phieu.kyThanhToan', uncMoiDate),
      paymentPeriod: kyHopLe('$$phieu.kyThanhToan'),
      fileName: '$$phieu.tep.ten', content: '$$phieu.ghiChu', status: '$$phieu.trangThai',
      maPhieu: '$$phieu.maPhieu'
    } }
  };
  const cacPhieuUnc = hoTroNhieuSanPham ? { $concatArrays: [uncCu, uncMoi] } : uncCu;
  const tongUncDon = {
    $reduce: { input: cacPhieuUnc, initialValue: 0, in: { $add: ['$$value', '$$this.amount'] } }
  };
  const cacBuocUnc = hoTroNhieuSanPham ? [
    { $project: {
      phieu: cacPhieuUnc, 'Mã Đơn Hàng': 1, NCC: 1, [EMPLOYEE_NAME]: 1,
      laNhieuSanPham: { $isArray: '$chiTietSanPham' }
    } },
    { $unwind: '$phieu' },
    { $addFields: {
      uncAmount: '$phieu.amount',
      paidAt: '$phieu.periodDate',
      uncDate: '$phieu.date',
      uncPaymentPeriod: '$phieu.paymentPeriod'
    } }
  ] : [{
    $addFields: {
      uncAmount: money('Số Tiền UNC'),
      paidAt: ngayTheoKyHoacNgay('$Kỳ Thanh Toán UNC', uncPaidAt),
      uncDate: uncPaidAt,
      uncPaymentPeriod: kyHopLe('$Kỳ Thanh Toán UNC')
    }
  }];
  const dieuKienUnc = name => hoTroNhieuSanPham
    ? orderBase(name) : { ...orderBase(name), 'Trạng Thái UNC': UNC_APPROVED };
  const coApDungThanhToanDon = name => !name || String(name).trim().toLocaleLowerCase('vi-VN') === 'hi';
  const bieuThucCoUnc = {
    $or: [
      { $gt: [money('Số Tiền UNC'), 0] },
      { $gt: [{ $size: { $cond: [{ $isArray: '$phieuUnc' }, '$phieuUnc', []] } }, 0] }
    ]
  };
  const cacBuocThanhToanDon = (name, start, end) => [
    { $match: orderBase(name) },
    { $addFields: {
      coUnc: bieuThucCoUnc,
      soTienThanhToanDon: money('KH Thanh Toán'),
      ngayThanhToanDon: { $ifNull: [dateExpression('Ngày KH thanh toán'), dateExpression(ORDER_DATE)] }
    } },
    { $match: {
      coUnc: false,
      soTienThanhToanDon: { $gt: 0 },
      ngayThanhToanDon: { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) }
    } }
  ];
  const costExpression = hoTroNhieuSanPham
    ? { $cond: [{ $isArray: '$chiTietSanPham' }, tongHopDongKichHoat().thucDongCongTy, money('Thực Đóng Công Ty')] }
    : money('Thực Đóng Công Ty');
  const khoaNcc = field => ({
    $replaceAll: {
      input: { $toUpper: { $trim: { input: { $convert: { input: { $ifNull: [field, ''] }, to: 'string', onError: '', onNull: '' } } } } },
      find: ' ', replacement: ''
    }
  });
  const loaiDangKyCu = { $ifNull: ['$Hình Thức', { $ifNull: ['$HÌnh Thức', { $ifNull: ['$Hình Thức ', '$HÌnh Thức '] }] }] };
  const cacDangKyNcc = hoTroNhieuSanPham
    ? { $cond: [
      { $isArray: '$chiTietSanPham' },
      { $map: { input: dongDaKichHoat(), as: 'dong', in: {
        ncc: '$$dong.ncc',
        soLuong: '$$dong.soLuong',
        hinhThuc: { $ifNull: ['$$dong.hinhThuc', loaiDangKyCu] }
      } } },
      [{ ncc: '$NCC', soLuong: 1, hinhThuc: loaiDangKyCu }]
    ] }
    : [{ ncc: '$NCC', soLuong: 1, hinhThuc: loaiDangKyCu }];
  const pipelineDangKyNccOne = (name, start, end) => [
    { $match: { ...orderBase(name), [ORDER_DATE]: { $lt: end } } },
    { $addFields: { cacDangKyNcc: cacDangKyNcc, ngayDangKy: dateExpression(ORDER_DATE) } },
    { $unwind: '$cacDangKyNcc' },
    { $addFields: {
      khoaNccDangKy: khoaNcc('$cacDangKyNcc.ncc'),
      loaiDangKy: { $convert: { input: { $ifNull: ['$cacDangKyNcc.hinhThuc', ''] }, to: 'string', onError: '', onNull: '' } }
    } },
    { $match: {
      khoaNccDangKy: 'ONE-CA',
      loaiDangKy: { $regex: '(đăng ký mới|dang ky moi|gia hạn|gia han)', $options: 'i' },
      ngayDangKy: { $gte: start, $lt: end }
    } },
    { $group: {
      _id: { $dateToString: { format: '%Y-%m-%d', date: '$ngayDangKy' } },
      soLuong: { $sum: { $convert: { input: '$cacDangKyNcc.soLuong', to: 'double', onError: 1, onNull: 1 } } }
    } }
  ];

  const tongChiPhi = input => ({
    $reduce: { input, initialValue: 0, in: { $add: ['$$value', { $multiply: ['$$this.giaDongCongTy', '$$this.soLuong'] }] } }
  });
  const noiChuoi = input => ({
    $reduce: { input, initialValue: '', in: { $concat: ['$$value', { $cond: [{ $eq: ['$$value', ''] }, '', ', '] }, '$$this'] } }
  });

  function chiTietNhieuSanPham(ncc, page, limit) {
    const locDong = ncc ? { $filter: { input: '$dongKichHoat', as: 'dong', cond: { $eq: ['$$dong.ncc', ncc] } } } : '$dongKichHoat';
    const dieuKienNcc = ncc ? [{ $match: { $or: [{ laNhieuSanPham: false, NCC: ncc }, { laNhieuSanPham: true, 'dongChon.0': { $exists: true } }] } }] : [];
    return [
      { $addFields: { laNhieuSanPham: { $isArray: '$chiTietSanPham' }, dongKichHoat: dongDaKichHoat(), cost: costExpression } },
      { $addFields: { dongChon: locDong } },
      { $facet: {
        allOrders: [{ $count: 'count' }],
        suppliers: [
          { $project: { dong: { $cond: ['$laNhieuSanPham', '$dongKichHoat', [{ ncc: '$NCC', giaDongCongTy: '$cost', soLuong: 1 }]] } } },
          { $unwind: '$dong' },
          { $group: { _id: { don: '$_id', ncc: '$dong.ncc' }, cost: { $sum: { $multiply: ['$dong.giaDongCongTy', '$dong.soLuong'] } } } },
          { $group: { _id: '$_id.ncc', cost: { $sum: '$cost' }, count: { $sum: 1 } } },
          { $sort: { _id: 1 } }
        ],
        totals: [
          ...dieuKienNcc,
          { $group: { _id: null, cost: { $sum: { $cond: ['$laNhieuSanPham', tongChiPhi('$dongChon'), '$cost'] } }, count: { $sum: 1 } } }
        ],
        items: [
          ...dieuKienNcc,
          { $sort: { [ORDER_DATE]: 1, 'Mã Đơn Hàng': 1, _id: 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
          { $addFields: {
            chiPhiChon: { $cond: ['$laNhieuSanPham', tongChiPhi('$dongChon'), '$cost'] },
            khongPhanBoUnc: { $and: ['$laNhieuSanPham', Boolean(ncc), { $gt: [{ $size: '$dongKichHoat' }, { $size: '$dongChon' }] }] },
            uncPaid: tongUncDon
          } },
          { $project: {
            _id: 1, code: '$Mã Đơn Hàng', date: '$Ngày Đăng Ký', company: '$Tên Công Ty ', mst: '$MST',
            pack: { $cond: ['$laNhieuSanPham', noiChuoi({ $map: { input: '$dongChon', as: 'dong', in: '$$dong.tenSanPham' } }), '$Gói '] },
            ncc: { $cond: ['$laNhieuSanPham', noiChuoi({ $setUnion: [{ $map: { input: '$dongChon', as: 'dong', in: '$$dong.ncc' } }, []] }), '$NCC'] },
            employee: `$${EMPLOYEE_NAME}`, cost: '$chiPhiChon', khongPhanBoUnc: 1,
            uncPaid: { $cond: ['$khongPhanBoUnc', null, '$uncPaid'] },
            remaining: { $cond: ['$khongPhanBoUnc', null, { $max: [0, { $subtract: ['$chiPhiChon', '$uncPaid'] }] }] }
          } }
        ]
      } }
    ];
  }

  function validMonth(value, year) {
    if (value === undefined || value === null || String(value).trim() === '') {
      const now = new Date();
      return year === now.getUTCFullYear() ? now.getUTCMonth() + 1 : 12;
    }
    const month = Number.parseInt(value, 10);
    if (!Number.isInteger(month) || month < 1 || month > 12) throw requestError('Tháng báo cáo không hợp lệ.');
    return month;
  }

  const monthRange = (year, month) => ({ start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 1)) });
  const byKey = rows => Object.fromEntries(rows.map(row => [`${row._id.y}-${row._id.m}`, row]));
  const statusOf = net => (net > 0 ? 'Công ty còn phải trả nhân viên' : net < 0 ? 'Nhân viên còn phải nộp công ty' : 'Đã đối soát đủ');

  async function loadSeries(name, year) {
    const end = new Date(Date.UTC(year + 1, 0, 1));
    const start = new Date(Date.UTC(year, 0, 1));
    const group = dateField => ({ _id: { y: { $year: dateField }, m: { $month: dateField } } });
    const [incurredRows, uncRows, danhSachThanhToanDon, directRows, payableRows, debtChargeRows, adjustmentRows, setupRows, nccOneRows, mucPhiHsOneRows, uncTamUngRows] = await Promise.all([
      Order.aggregate([
        { $match: { ...orderBase(name), [ORDER_DATE]: { $lt: end } } },
        { $group: { ...group(`$${ORDER_DATE}`), amount: { $sum: costExpression }, count: { $sum: 1 } } }
      ]).option({ maxTimeMS: 20000 }),
      Order.aggregate([
        { $match: dieuKienUnc(name) },
        ...cacBuocUnc,
        { $match: { uncAmount: { $gt: 0 }, paidAt: { $lt: end } } },
        { $group: { ...group('$paidAt'), amount: { $sum: '$uncAmount' } } }
      ]).option({ maxTimeMS: 20000 }),
      coApDungThanhToanDon(name)
        ? Order.aggregate([
          ...cacBuocThanhToanDon(name || 'Hi', null, end),
          { $group: { ...group('$ngayThanhToanDon'), amount: { $sum: '$soTienThanhToanDon' } } }
        ]).option({ maxTimeMS: 20000 })
        : Promise.resolve([]),
      EmployeePayment.aggregate([
        { $match: paymentBase(name) },
        { $addFields: { kyThanhToan: kyThanhToanNhanVien } },
        { $addFields: { paidAt: ngayTheoKyThanhToan } },
        { $match: { paidAt: { $lt: end } } },
        { $group: { ...group('$paidAt'), amount: { $sum: money('amount') } } }
      ]).option({ maxTimeMS: 20000 }),
      EmployeePayable.find({ year, ...(name ? { employeeKey: name.toUpperCase() } : {}) }).lean(),
      EmployeeDebtCharge.find({ year, ...(name ? { employeeKey: name.toUpperCase() } : {}) }).lean(),
      EmployeeOpeningAdjustment.find({ year: { $lte: year }, ...(name ? { employeeKey: name.toUpperCase() } : {}) }).lean(),
      ThietLapLuongNhanVien.find({ tuNam: { $lte: year }, ...(name ? { employeeKey: name.toUpperCase() } : {}) }).lean(),
      Order.aggregate(pipelineDangKyNccOne(name, start, end)).option({ maxTimeMS: 20000 }),
      ExpenseRate.find({
        tenChiPhiKey: { $in: CAC_TEN_PHI_HS_ONE_KEY },
        tuNgay: { $lt: end },
        $or: [{ denNgay: null }, { denNgay: { $gte: start } }]
      }).select('donGia tuNgay denNgay').sort({ tuNgay: 1 }).limit(GIOI_HAN_MUC_PHI_HS_ONE + 1).lean(),
      UncTamUngNhanVien.aggregate([
        { $match: {
          trangThai: UNC_APPROVED,
          paymentPeriod: { $gte: `${year}-01`, $lte: `${year}-12` },
          ...(name ? { employeeKey: name.trim().toUpperCase() } : {})
        } },
        { $group: { _id: '$paymentPeriod', amount: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]).option({ maxTimeMS: 15000 })
    ]);
    if (mucPhiHsOneRows.length > GIOI_HAN_MUC_PHI_HS_ONE) {
      throw new Error(`Có quá ${GIOI_HAN_MUC_PHI_HS_ONE} mức phí HS One áp dụng trong năm ${year}; không thể tính báo cáo đầy đủ.`);
    }
    const phiHoSoTamGiuOneTheoThang = {};
    const soHoSoThieuPhiTheoThang = {};
    nccOneRows.forEach(row => {
      const ngayDangKy = new Date(`${row._id}T00:00:00.000Z`);
      const soLuong = round(Number(row.soLuong));
      const mucPhi = mucPhiHsOneRows.find(item => item.tuNgay <= ngayDangKy && (!item.denNgay || item.denNgay >= ngayDangKy));
      const khoaKy = `${ngayDangKy.getUTCFullYear()}-${ngayDangKy.getUTCMonth() + 1}`;
      if (!mucPhi) {
        soHoSoThieuPhiTheoThang[khoaKy] = (soHoSoThieuPhiTheoThang[khoaKy] || 0) + soLuong;
        return;
      }
      phiHoSoTamGiuOneTheoThang[khoaKy] = (phiHoSoTamGiuOneTheoThang[khoaKy] || 0) + round(soLuong * Number(mucPhi.donGia));
    });
    const adjustments = {};
    adjustmentRows.forEach(item => {
      const key = `${item.year}-${item.month}`;
      adjustments[key] = item;
    });
    const incurred = byKey(incurredRows);
    const unc = byKey(uncRows);
    const thanhToanTheoDon = byKey(danhSachThanhToanDon);
    const direct = byKey(directRows);
    const debtCharges = {};
    debtChargeRows.forEach(item => {
      const key = `${item.year}-${item.month}`;
      if (!debtCharges[key]) debtCharges[key] = { tienDienThoai: 0, chiPhiKhac: 0 };
      DEBT_CHARGE_FIELDS.forEach(field => { debtCharges[key][field] += Number(item[field]) || 0; });
    });
    const uncAdvanceByMonth = {};
    const uncAdvanceCountByMonth = {};
    (uncTamUngRows || []).forEach(item => {
      const m = Number.parseInt(String(item._id || '').split('-')[1], 10);
      if (m >= 1 && m <= 12) {
        uncAdvanceByMonth[m] = round(item.amount);
        uncAdvanceCountByMonth[m] = Number(item.count || 0);
      }
    });
    const payables = {};
    const payableByEmployee = new Map(payableRows.map(item => [`${item.employeeKey}|${item.month}`, item]));
    const setupByEmployee = {};
    setupRows.forEach(item => { (setupByEmployee[item.employeeKey] ||= []).push(item); });
    const employeeKeys = new Set([...payableRows.map(item => item.employeeKey), ...Object.keys(setupByEmployee)]);
    for (let m = 1; m <= 12; m += 1) {
      const sum = payables[m] = { salary: 0, advance: 0, manualAdvance: 0, uncAdvance: 0, uncAdvanceCount: 0, dossierFee: 0, otherFee: 0, deliveryFee: 0, fromSetup: false };
      employeeKeys.forEach(employeeKey => {
        const manual = payableByEmployee.get(`${employeeKey}|${m}`);
        if (manual) {
          PAYABLE_FIELDS.forEach(field => { sum[field] += Number(manual[field]) || 0; });
          return;
        }
        const setup = (setupByEmployee[employeeKey] || []).filter(item => item.tuNam * 12 + item.tuThang <= year * 12 + m)
          .reduce((latest, item) => (!latest || item.tuNam * 12 + item.tuThang > latest.tuNam * 12 + latest.tuThang ? item : latest), null);
        if (!setup) return;
        sum.salary += Number(setup.luongCoBan) || 0;
        sum.otherFee += Number(setup.phuCap) || 0;
        sum.deliveryFee += Number(setup.phiGiaoNhan) || 0;
        sum.dossierFee += Number(setup.phiHoSo) || 0;
        sum.fromSetup = true;
      });
      sum.manualAdvance = round(sum.advance);
      sum.uncAdvance = round(uncAdvanceByMonth[m]);
      sum.uncAdvanceCount = uncAdvanceCountByMonth[m] || 0;
      sum.advance = round(sum.manualAdvance + sum.uncAdvance);
    }

    const keys = [...Object.keys(incurred), ...Object.keys(unc), ...Object.keys(thanhToanTheoDon), ...Object.keys(direct), ...Object.keys(phiHoSoTamGiuOneTheoThang), ...Object.keys(soHoSoThieuPhiTheoThang), ...Object.keys(debtCharges)].map(key => key.split('-').map(Number));
    let [cursorYear, cursorMonth] = keys.length ? keys.reduce((min, key) => (key[0] < min[0] || (key[0] === min[0] && key[1] < min[1]) ? key : min)) : [year, 1];
    if (cursorYear > year) [cursorYear, cursorMonth] = [year, 1];

    let opening = 0;
    const months = [];
    while (cursorYear < year || (cursorYear === year && cursorMonth <= 12)) {
      const key = `${cursorYear}-${cursorMonth}`;
      const baseOpening = opening;
      const adjustment = Number(adjustments[key]?.delta) || 0;
      const targetOpening = adjustments[key]?.target;
      opening = targetOpening === undefined
        ? (opening < 0 ? opening + adjustment : Math.max(0, opening + adjustment))
        : Number(targetOpening) || 0;
      const incurredAmount = round(incurred[key]?.amount);
      const dossierHold = round(phiHoSoTamGiuOneTheoThang[key]);
      const dossierHoldMissingCount = round(soHoSoThieuPhiTheoThang[key]);
      const tienDienThoai = round(debtCharges[key]?.tienDienThoai);
      const chiPhiKhac = round(debtCharges[key]?.chiPhiKhac);
      const uncPaid = round(unc[key]?.amount);
      const daThanhToanDon = round(thanhToanTheoDon[key]?.amount);
      const directPaid = round(direct[key]?.amount);
      const paid = uncPaid + daThanhToanDon + directPaid;
      const totalDue = opening + incurredAmount + dossierHold + tienDienThoai + chiPhiKhac;
      const remaining = opening < 0 ? totalDue - paid : Math.max(0, totalDue - paid);
      if (cursorYear === year) {
        const fees = payables[cursorMonth];
        const payable = round(fees.salary + fees.dossierFee + fees.otherFee + fees.deliveryFee - fees.advance);
        const net = payable - remaining;
        months.push({
          month: cursorMonth, opening, baseOpening, adjustment, incurred: incurredAmount, dossierHold, dossierHoldMissingCount, tienDienThoai, chiPhiKhac, orderCount: incurred[key]?.count || 0, totalDue,
          uncPaid, daThanhToanDon, directPaid, paid, remaining, overpay: incurredAmount + dossierHold + tienDienThoai + chiPhiKhac - paid,
          salary: round(fees.salary), advance: round(fees.advance), manualAdvance: round(fees.manualAdvance), uncAdvance: round(fees.uncAdvance), uncAdvanceCount: fees.uncAdvanceCount || 0, dossierFee: round(fees.dossierFee), otherFee: round(fees.otherFee), deliveryFee: round(fees.deliveryFee),
          fromSetup: fees.fromSetup,
          payable, net, status: statusOf(net)
        });
      }
      opening = remaining;
      cursorMonth += 1;
      if (cursorMonth > 12) { cursorMonth = 1; cursorYear += 1; }
    }
    return months;
  }

  const monthlyView = row => ({ month: row.month, opening: row.opening, adjustment: row.adjustment, incurred: row.incurred, dossierHold: row.dossierHold, dossierHoldMissingCount: row.dossierHoldMissingCount, tienDienThoai: row.tienDienThoai, chiPhiKhac: row.chiPhiKhac, totalDue: row.totalDue, paid: row.paid, uncPaid: row.uncPaid, daThanhToanDon: row.daThanhToanDon, directPaid: row.directPaid, remaining: row.remaining, overpay: row.overpay });
  const sum = (months, field) => months.reduce((total, row) => total + (Number(row[field]) || 0), 0);
  const yearSummary = months => {
    const first = months[0] || {};
    const last = months[months.length - 1] || {};
    const incurred = round(sum(months, 'incurred'));
    const dossierHold = round(sum(months, 'dossierHold'));
    const tienDienThoai = round(sum(months, 'tienDienThoai'));
    const chiPhiKhac = round(sum(months, 'chiPhiKhac'));
    const paid = round(sum(months, 'paid'));
    const payable = round(sum(months, 'payable'));
    const remaining = round(last.remaining);
    const net = payable - remaining;
    return {
      ...first,
      month: 0,
      opening: round(first.opening),
      incurred,
      dossierHold,
      tienDienThoai,
      chiPhiKhac,
      dossierHoldMissingCount: round(sum(months, 'dossierHoldMissingCount')),
      orderCount: round(sum(months, 'orderCount')),
      totalDue: round((Number(first.opening) || 0) + incurred + dossierHold + tienDienThoai + chiPhiKhac),
      uncPaid: round(sum(months, 'uncPaid')),
      daThanhToanDon: round(sum(months, 'daThanhToanDon')),
      directPaid: round(sum(months, 'directPaid')),
      paid,
      remaining,
      overpay: round(incurred + dossierHold + tienDienThoai + chiPhiKhac - paid),
      salary: round(sum(months, 'salary')),
      advance: round(sum(months, 'advance')),
      manualAdvance: round(sum(months, 'manualAdvance')),
      uncAdvance: round(sum(months, 'uncAdvance')),
      dossierFee: round(sum(months, 'dossierFee')),
      otherFee: round(sum(months, 'otherFee')),
      deliveryFee: round(sum(months, 'deliveryFee')),
      payable,
      net,
      status: statusOf(net)
    };
  };

  router.get('/nhan-vien/summary', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      const year = validYear(req.query.year);
      const months = await loadSeries(name, year);
      const month = req.query.month ? validMonth(req.query.month, year) : 0;
      const tongNam = yearSummary(months);
      res.json({ success: true, data: { employee: name, year, month, summary: month ? months[month - 1] : tongNam, yearSummary: tongNam } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tổng hợp công nợ nhân viên');
    }
  });

  router.get('/nhan-vien/monthly', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      const year = validYear(req.query.year);
      const months = await loadSeries(name, year);
      res.json({ success: true, data: { employee: name, year, months: months.map(monthlyView) } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tổng hợp công nợ nhân viên theo tháng');
    }
  });

  router.get('/nhan-vien/settlement', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      const year = validYear(req.query.year);
      const months = await loadSeries(name, year);
      const month = req.query.month ? validMonth(req.query.month, year) : 0;
      const tongNam = yearSummary(months);
      res.json({ success: true, data: { employee: name, year, month, canEdit: Boolean(req.debtAccess.isAdmin && name), months, summary: month ? months[month - 1] : tongNam, yearSummary: tongNam } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể đối soát công nợ nhân viên');
    }
  });

  router.get('/nhan-vien/orders', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      const year = validYear(req.query.year);
      const month = req.query.month ? validMonth(req.query.month, year) : 0;
      const { page, limit } = pageParams(req.query);
      const ncc = String(req.query.ncc || '').trim();
      const range = month
        ? monthRange(year, month)
        : { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year + 1, 0, 1)) };
      const nccMatch = ncc ? [{ $match: { NCC: ncc } }] : [];
      const pipeline = [
        { $match: { ...orderBase(name), [ORDER_DATE]: { $gte: range.start, $lt: range.end } } },
        ...(hoTroNhieuSanPham ? chiTietNhieuSanPham(ncc, page, limit) : [
        { $addFields: { cost: costExpression } },
        { $facet: {
          suppliers: [{ $group: { _id: '$NCC', cost: { $sum: '$cost' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
          totals: [...nccMatch, { $group: { _id: null, cost: { $sum: '$cost' }, count: { $sum: 1 } } }],
          items: [
            ...nccMatch,
            { $sort: { [ORDER_DATE]: 1, 'Mã Đơn Hàng': 1 } }, { $skip: (page - 1) * limit }, { $limit: limit },
            { $addFields: { uncPaid: { $cond: [{ $eq: ['$Trạng Thái UNC', UNC_APPROVED] }, money('Số Tiền UNC'), 0] } } },
            { $project: { _id: 1, code: '$Mã Đơn Hàng', date: '$Ngày Đăng Ký', company: '$Tên Công Ty ', mst: '$MST', pack: '$Gói ', ncc: '$NCC', employee: `$${EMPLOYEE_NAME}`, cost: 1, uncPaid: 1, remaining: { $max: [0, { $subtract: ['$cost', '$uncPaid'] }] } } }
          ]
        } }
        ])
      ];
      const [result] = await Order.aggregate(pipeline).option({ maxTimeMS: 20000 });
      const total = result?.totals?.[0]?.count || 0;
      res.json({ success: true, data: {
        year, month, items: result?.items || [], page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
        totalCost: round(result?.totals?.[0]?.cost),
        ...(hoTroNhieuSanPham ? { totalOrders: result?.allOrders?.[0]?.count || 0 } : {}),
        suppliers: (result?.suppliers || []).map(item => ({ ncc: item._id || '', count: item.count, cost: round(item.cost) }))
      } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tải chi tiết công nợ phát sinh');
    }
  });

  router.get('/nhan-vien/payments', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      const year = validYear(req.query.year);
      const month = req.query.month ? validMonth(req.query.month, year) : 0;
      const { page, limit } = pageParams(req.query);
      const range = month ? monthRange(year, month) : { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year + 1, 0, 1)) };
      const { page: trangUnc } = pageParams({ page: req.query.uncPage, limit });
      const { page: trangThanhToanDon } = pageParams({ page: req.query.thanhToanDonPage, limit });
      const [directResult, ketQuaUnc, ketQuaThanhToanDon] = await Promise.all([
        EmployeePayment.aggregate([
          { $match: paymentBase(name) },
          { $addFields: { kyThanhToan: kyThanhToanNhanVien } },
          { $addFields: { paidAt: ngayTheoKyThanhToan } },
          { $addFields: { parsedPaymentDate: dateExpression('paymentDate') } },
          { $match: { paidAt: { $gte: range.start, $lt: range.end } } },
          { $sort: { parsedPaymentDate: -1, createdAt: -1 } },
          { $facet: {
            items: [{ $skip: (page - 1) * limit }, { $limit: limit }, { $project: { _id: 1, employee: 1, amount: 1, paymentDate: 1, paymentPeriod: '$kyThanhToan', paymentMethod: 1, note: 1, enteredBy: 1, createdBy: 1 } }],
            totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: money('amount') } } }]
          } }
        ]).option({ maxTimeMS: 20000 }),
        Order.aggregate([
          { $match: dieuKienUnc(name) },
          ...cacBuocUnc,
          { $match: { uncAmount: { $gt: 0 }, paidAt: { $gte: range.start, $lt: range.end } } },
          { $facet: {
            items: [
              { $sort: { uncDate: -1, paidAt: -1, _id: 1, 'phieu.maPhieu': 1 } },
              { $skip: (trangUnc - 1) * limit }, { $limit: limit },
              { $project: { _id: 1, code: '$Mã Đơn Hàng', date: '$uncDate', paymentPeriod: { $ifNull: ['$uncPaymentPeriod', { $dateToString: { date: '$paidAt', format: '%Y-%m' } }] }, amount: '$uncAmount',
                ncc: hoTroNhieuSanPham ? { $cond: ['$laNhieuSanPham', null, '$NCC'] } : '$NCC', employee: `$${EMPLOYEE_NAME}`,
                ...(hoTroNhieuSanPham ? { fileName: '$phieu.fileName', content: '$phieu.content', status: '$phieu.status', maPhieu: '$phieu.maPhieu' }
                  : { fileName: '$Tên File UNC', content: '$Nội Dung UNC', status: '$Trạng Thái UNC' }) } }
            ],
            totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$uncAmount' } } }]
          } }
        ]).option({ maxTimeMS: 20000 }),
        coApDungThanhToanDon(name)
          ? Order.aggregate([
            ...cacBuocThanhToanDon(name || 'Hi', range.start, range.end),
            { $sort: { ngayThanhToanDon: -1, _id: 1 } },
            { $facet: {
              items: [{ $skip: (trangThanhToanDon - 1) * limit }, { $limit: limit }, { $project: {
                _id: 1, code: '$Mã Đơn Hàng', date: '$ngayThanhToanDon', employee: `$${EMPLOYEE_NAME}`,
                amount: '$soTienThanhToanDon'
              } }],
              totals: [{ $group: { _id: null, count: { $sum: 1 }, amount: { $sum: '$soTienThanhToanDon' } } }]
            } }
          ]).option({ maxTimeMS: 20000 })
          : Promise.resolve([])
      ]);
      const total = directResult[0]?.totals?.[0]?.count || 0;
      const tongSoUnc = ketQuaUnc[0]?.totals?.[0]?.count || 0;
      const tongSoThanhToanDon = ketQuaThanhToanDon[0]?.totals?.[0]?.count || 0;
      res.json({ success: true, data: {
        items: directResult[0]?.items || [], page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)),
        directTotal: round(directResult[0]?.totals?.[0]?.amount),
        unc: ketQuaUnc[0]?.items || [], uncTotal: round(ketQuaUnc[0]?.totals?.[0]?.amount),
        uncPage: trangUnc, uncCount: tongSoUnc, uncTotalPages: Math.max(1, Math.ceil(tongSoUnc / limit)),
        thanhToanDon: ketQuaThanhToanDon[0]?.items || [],
        thanhToanDonTotal: round(ketQuaThanhToanDon[0]?.totals?.[0]?.amount),
        thanhToanDonPage: trangThanhToanDon, thanhToanDonCount: tongSoThanhToanDon,
        thanhToanDonTotalPages: Math.max(1, Math.ceil(tongSoThanhToanDon / limit))
      } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tải chi tiết thanh toán nhân viên');
    }
  });

  async function adminEmployee(req) {
    if (!req.debtAccess.isAdmin) throw requestError('Chỉ Admin được thay đổi dữ liệu công nợ nhân viên.', 403);
    const name = await scopedEmployee(req, req.body?.employeeId ?? req.query.employeeId);
    if (!name) throw requestError('Vui lòng chọn một nhân viên cụ thể.');
    return name;
  }

  router.get('/nhan-vien/thiet-lap-luong', async (req, res) => {
    try {
      const name = await scopedEmployee(req, req.query.employeeId);
      if (!name) throw requestError('Vui lòng chọn một nhân viên cụ thể.');
      const items = await ThietLapLuongNhanVien.find({ employeeKey: name.toUpperCase() })
        .select('tuNam tuThang luongCoBan phuCap phiGiaoNhan phiHoSo ghiChu updatedBy updatedAt')
        .sort({ tuNam: -1, tuThang: -1 }).limit(120).lean();
      res.json({ success: true, data: { employee: name, canEdit: Boolean(req.debtAccess.isAdmin), items } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tải thiết lập lương nhân viên');
    }
  });

  router.put('/nhan-vien/thiet-lap-luong', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const tuNam = Number.parseInt(req.body.tuNam, 10);
      const tuThang = Number.parseInt(req.body.tuThang, 10);
      if (!Number.isInteger(tuNam) || tuNam < 2000 || tuNam > 2100) throw requestError('Năm áp dụng không hợp lệ.');
      if (!Number.isInteger(tuThang) || tuThang < 1 || tuThang > 12) throw requestError('Tháng áp dụng không hợp lệ.');
      const values = {};
      for (const field of ['luongCoBan', 'phuCap', 'phiGiaoNhan', 'phiHoSo']) {
        const value = Number(req.body[field] ?? 0);
        if (!Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) throw requestError('Số tiền thiết lập lương phải là số không âm hợp lệ.');
        values[field] = Math.round(value);
      }
      const saved = await ThietLapLuongNhanVien.findOneAndUpdate(
        { employeeKey: name.toUpperCase(), tuNam, tuThang },
        { $set: { ...values, employee: name, ghiChu: String(req.body.ghiChu || '').trim().slice(0, 300), updatedBy: req.auth?.username || 'Hệ thống' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      ).lean();
      await ghiSauCapNhat(req, res, 'thiet-lap-luong', 'cap-nhat', `${name} (${tuThang}/${tuNam})`);
      res.json({ success: true, data: saved });
    } catch (error) {
      sendRouteError(res, error, 'Không thể lưu thiết lập lương nhân viên');
    }
  });

  router.delete('/nhan-vien/thiet-lap-luong', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const tuNam = Number.parseInt(req.query.tuNam, 10);
      const tuThang = Number.parseInt(req.query.tuThang, 10);
      if (!Number.isInteger(tuNam) || !Number.isInteger(tuThang)) throw requestError('Kỳ áp dụng không hợp lệ.');
      const result = await ThietLapLuongNhanVien.deleteOne({ employeeKey: name.toUpperCase(), tuNam, tuThang });
      if (result.deletedCount) await ghiSauCapNhat(req, res, 'thiet-lap-luong', 'xoa', `${name} (${tuThang}/${tuNam})`);
      res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
      sendRouteError(res, error, 'Không thể xóa thiết lập lương nhân viên');
    }
  });

  router.put('/nhan-vien/khoan-phai-tra', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.body.year);
      const month = validMonth(req.body.month, year);
      const values = {};
      for (const field of PAYABLE_FIELDS) {
        const value = Number(req.body[field] ?? 0);
        if (!Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) throw requestError('Số tiền các khoản phải trả phải là số không âm hợp lệ.');
        values[field] = Math.round(value);
      }
      const saved = await EmployeePayable.findOneAndUpdate(
        { employeeKey: name.toUpperCase(), year, month },
        { $set: { ...values, employee: name, updatedBy: req.auth?.username || 'Hệ thống' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      res.json({ success: true, data: saved });
    } catch (error) {
      sendRouteError(res, error, 'Không thể lưu khoản công ty phải trả nhân viên');
    }
  });

  router.put('/nhan-vien/khoan-phai-nop', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.body.year);
      const month = validMonth(req.body.month, year);
      const values = {};
      for (const field of DEBT_CHARGE_FIELDS) {
        const value = Number(req.body[field] ?? 0);
        if (!Number.isFinite(value) || value < 0 || value > MAX_AMOUNT) throw requestError('Số tiền nhân viên phải nộp phải là số không âm hợp lệ.');
        values[field] = Math.round(value);
      }
      const saved = await EmployeeDebtCharge.findOneAndUpdate(
        { employeeKey: name.toUpperCase(), year, month },
        { $set: { ...values, employee: name, updatedBy: req.auth?.username || 'Hệ thống' } },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      ).lean();
      await ghiSauCapNhat(req, res, 'khoan-phai-nop-nhan-vien', 'cap-nhat', `${name} (${month}/${year})`);
      res.json({ success: true, data: saved });
    } catch (error) {
      sendRouteError(res, error, 'Không thể lưu khoản nhân viên phải nộp');
    }
  });

  router.delete('/nhan-vien/khoan-phai-nop', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const result = await EmployeeDebtCharge.deleteOne({ employeeKey: name.toUpperCase(), year, month });
      if (result.deletedCount) await ghiSauCapNhat(req, res, 'khoan-phai-nop-nhan-vien', 'xoa', `${name} (${month}/${year})`);
      res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
      sendRouteError(res, error, 'Không thể xóa khoản nhân viên phải nộp');
    }
  });

  router.put('/nhan-vien/no-dau-ky', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.body.year);
      const month = validMonth(req.body.month, year);
      const target = Number(req.body.target);
      if (!Number.isFinite(target) || Math.abs(target) > MAX_AMOUNT) throw requestError('Nợ đầu kỳ phải là số hợp lệ trong giới hạn cho phép.');
      const months = await loadSeries(name, year);
      const delta = Math.round(target) - months[month - 1].baseOpening;
      const filter = { employeeKey: name.toUpperCase(), year, month };
      if (delta === 0) {
        await EmployeeOpeningAdjustment.deleteOne(filter);
        return res.json({ success: true, data: null });
      }
      const saved = await EmployeeOpeningAdjustment.findOneAndUpdate(
        filter,
        { $set: { employee: name, target: Math.round(target), delta, note: String(req.body.note || '').trim().slice(0, 300), updatedBy: req.auth?.username || 'Hệ thống' } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      ).lean();
      res.json({ success: true, data: saved });
    } catch (error) {
      sendRouteError(res, error, 'Không thể điều chỉnh nợ đầu kỳ');
    }
  });

  router.delete('/nhan-vien/no-dau-ky', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const result = await EmployeeOpeningAdjustment.deleteOne({ employeeKey: name.toUpperCase(), year, month });
      res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
      sendRouteError(res, error, 'Không thể xóa điều chỉnh nợ đầu kỳ');
    }
  });

  router.delete('/nhan-vien/khoan-phai-tra', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const result = await EmployeePayable.deleteOne({ employeeKey: name.toUpperCase(), year, month });
      res.json({ success: true, deleted: result.deletedCount });
    } catch (error) {
      sendRouteError(res, error, 'Không thể xóa khoản công ty phải trả nhân viên');
    }
  });

  // =========================================================
  // QUẢN LÝ LƯƠNG NHÂN VIÊN (CHỈ ADMIN)
  // =========================================================
  const chiPhiGiaoNhanExpr = {
    $convert: {
      input: {
        $reduce: {
          input: {
            $regexFindAll: {
              input: { $convert: { input: { $ifNull: ['$CHI PHÍ', ''] }, to: 'string', onError: '', onNull: '' } },
              regex: '[0-9]+'
            }
          },
          initialValue: '',
          in: { $concat: ['$$value', '$$this.match'] }
        }
      },
      to: 'double',
      onError: 0,
      onNull: 0
    }
  };

  const empKeyExpr = field => ({
    $toUpper: { $trim: { input: { $convert: { input: { $ifNull: [`$${field}`, ''] }, to: 'string', onError: '', onNull: '' } } } }
  });

  async function tinhBangLuongThang(year, month, employees) {
    if (!employees.length) return [];

    const endOfYear = new Date(Date.UTC(year + 1, 0, 1));
    const startOfYear = new Date(Date.UTC(year, 0, 1));
    const range = monthRange(year, month);
    const empKeys = employees.map(e => String(e.name || '').trim().toUpperCase()).filter(Boolean);
    const empKeySet = new Set(empKeys);
    const tenTimKiemList = [...new Set(employees.map(e => chuanHoaTimKiem(e.name)).filter(Boolean))];

    const groupEmpMonth = (empExpr, dateExpr) => ({
      _id: { emp: empExpr, y: { $year: dateExpr }, m: { $month: dateExpr } }
    });

    const kyThang = `${year}-${String(month).padStart(2, '0')}`;
    const [
      incurredRows,
      uncRows,
      thanhToanDonHiRows,
      directRows,
      debtChargeRows,
      adjustmentRows,
      nccOneRows,
      mucPhiHsOneRows,
      giaoNhanRows,
      setupRows,
      payableRows,
      bangLuongRows,
      uncTamUngRows
    ] = await Promise.all([
      Order.aggregate([
        { $match: { ...(hoTroNhieuSanPham ? dieuKienDonKhach() : ACTIVE_ORDER), [ORDER_DATE]: { $lt: endOfYear } } },
        { $addFields: { _empKey: empKeyExpr(EMPLOYEE_NAME) } },
        { $match: { _empKey: { $in: empKeys } } },
        { $group: { ...groupEmpMonth('$_empKey', `$${ORDER_DATE}`), amount: { $sum: costExpression } } }
      ]).option({ maxTimeMS: 20000 }),
      Order.aggregate([
        { $match: hoTroNhieuSanPham ? (hoTroNhieuSanPham ? dieuKienDonKhach() : ACTIVE_ORDER) : { ...ACTIVE_ORDER, 'Trạng Thái UNC': UNC_APPROVED } },
        ...cacBuocUnc,
        { $addFields: { _empKey: empKeyExpr(EMPLOYEE_NAME) } },
        { $match: { _empKey: { $in: empKeys }, uncAmount: { $gt: 0 }, paidAt: { $lt: endOfYear } } },
        { $group: { ...groupEmpMonth('$_empKey', '$paidAt'), amount: { $sum: '$uncAmount' } } }
      ]).option({ maxTimeMS: 20000 }),
      empKeySet.has('HI')
        ? Order.aggregate([
          ...cacBuocThanhToanDon('Hi', null, endOfYear),
          { $group: { _id: { y: { $year: '$ngayThanhToanDon' }, m: { $month: '$ngayThanhToanDon' } }, amount: { $sum: '$soTienThanhToanDon' } } }
        ]).option({ maxTimeMS: 20000 })
        : Promise.resolve([]),
      EmployeePayment.aggregate([
        { $addFields: { _empKey: empKeyExpr('employee'), kyThanhToan: kyThanhToanNhanVien } },
        { $addFields: { paidAt: ngayTheoKyThanhToan } },
        { $match: { _empKey: { $in: empKeys }, paidAt: { $lt: endOfYear } } },
        { $group: { ...groupEmpMonth('$_empKey', '$paidAt'), amount: { $sum: money('amount') } } }
      ]).option({ maxTimeMS: 20000 }),
      EmployeeDebtCharge.find({ year: { $lte: year }, employeeKey: { $in: empKeys } }).lean(),
      EmployeeOpeningAdjustment.find({ year: { $lte: year }, employeeKey: { $in: empKeys } }).lean(),
      Order.aggregate([
        { $match: { ...(hoTroNhieuSanPham ? dieuKienDonKhach() : ACTIVE_ORDER), [ORDER_DATE]: { $lt: endOfYear } } },
        { $addFields: { _empKey: empKeyExpr(EMPLOYEE_NAME), cacDangKyNcc: cacDangKyNcc, ngayDangKy: dateExpression(ORDER_DATE) } },
        { $match: { _empKey: { $in: empKeys }, ngayDangKy: { $gte: startOfYear, $lt: endOfYear } } },
        { $unwind: '$cacDangKyNcc' },
        { $addFields: {
          khoaNccDangKy: khoaNcc('$cacDangKyNcc.ncc'),
          loaiDangKy: { $convert: { input: { $ifNull: ['$cacDangKyNcc.hinhThuc', ''] }, to: 'string', onError: '', onNull: '' } }
        } },
        { $match: { khoaNccDangKy: 'ONE-CA', loaiDangKy: { $regex: '(đăng ký mới|dang ky moi|gia hạn|gia han)', $options: 'i' } } },
        { $group: {
          _id: { emp: '$_empKey', date: { $dateToString: { format: '%Y-%m-%d', date: '$ngayDangKy' } } },
          soLuong: { $sum: { $convert: { input: '$cacDangKyNcc.soLuong', to: 'double', onError: 1, onNull: 1 } } }
        } }
      ]).option({ maxTimeMS: 20000 }),
      ExpenseRate.find({
        tenChiPhiKey: { $in: CAC_TEN_PHI_HS_ONE_KEY },
        tuNgay: { $lt: endOfYear },
        $or: [{ denNgay: null }, { denNgay: { $gte: startOfYear } }]
      }).select('donGia tuNgay denNgay').sort({ tuNgay: 1 }).limit(GIOI_HAN_MUC_PHI_HS_ONE + 1).lean(),
      tenTimKiemList.length
        ? ChuyenPhatNhanh.aggregate([
          { $match: { ngayGuiDate: { $gte: range.start, $lt: range.end }, nhanVienThucHienTimKiem: { $in: tenTimKiemList } } },
          { $group: { _id: '$nhanVienThucHienTimKiem', phiGiaoNhan: { $sum: chiPhiGiaoNhanExpr }, soPhieu: { $sum: 1 } } }
        ]).option({ maxTimeMS: 15000 })
        : Promise.resolve([]),
      ThietLapLuongNhanVien.find({ tuNam: { $lte: year }, employeeKey: { $in: empKeys } }).lean(),
      EmployeePayable.find({ year, month, employeeKey: { $in: empKeys } }).lean(),
      BangLuongNhanVien.find({ year, month, employeeKey: { $in: empKeys } }).lean(),
      UncTamUngNhanVien.aggregate([
        { $match: {
          trangThai: UNC_APPROVED,
          paymentPeriod: kyThang,
          employeeKey: { $in: empKeys }
        } },
        { $group: { _id: '$employeeKey', amount: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]).option({ maxTimeMS: 15000 })
    ]);

    const incurredByEmp = new Map();
    const uncByEmp = new Map();
    const directByEmp = new Map();
    const debtChargeByEmp = new Map();
    const adjByEmp = new Map();
    const hsOneByEmp = new Map();
    const allKeysByEmp = new Map();

    const addEmpMonth = (map, empKey, y, m, amount) => {
      if (!empKey || !y || !m) return;
      if (!map.has(empKey)) map.set(empKey, {});
      const obj = map.get(empKey);
      const k = `${y}-${m}`;
      obj[k] = (obj[k] || 0) + (Number(amount) || 0);
      if (!allKeysByEmp.has(empKey)) allKeysByEmp.set(empKey, []);
      allKeysByEmp.get(empKey).push([y, m]);
    };

    incurredRows.forEach(r => addEmpMonth(incurredByEmp, r._id?.emp, r._id?.y, r._id?.m, r.amount));
    uncRows.forEach(r => addEmpMonth(uncByEmp, r._id?.emp, r._id?.y, r._id?.m, r.amount));
    directRows.forEach(r => addEmpMonth(directByEmp, r._id?.emp, r._id?.y, r._id?.m, r.amount));
    thanhToanDonHiRows.forEach(r => addEmpMonth(directByEmp, 'HI', r._id?.y, r._id?.m, r.amount));

    debtChargeRows.forEach(item => {
      const empKey = String(item.employeeKey || '').toUpperCase();
      const tong = (Number(item.tienDienThoai) || 0) + (Number(item.chiPhiKhac) || 0);
      addEmpMonth(debtChargeByEmp, empKey, item.year, item.month, tong);
    });

    adjustmentRows.forEach(item => {
      const empKey = String(item.employeeKey || '').toUpperCase();
      if (!adjByEmp.has(empKey)) adjByEmp.set(empKey, {});
      adjByEmp.get(empKey)[`${item.year}-${item.month}`] = item;
    });

    nccOneRows.forEach(row => {
      const empKey = row._id?.emp;
      const ngayDangKy = new Date(`${row._id?.date}T00:00:00.000Z`);
      if (!empKey || Number.isNaN(ngayDangKy.getTime())) return;
      const mucPhi = mucPhiHsOneRows.find(item => item.tuNgay <= ngayDangKy && (!item.denNgay || item.denNgay >= ngayDangKy));
      if (!mucPhi) return;
      addEmpMonth(hsOneByEmp, empKey, ngayDangKy.getUTCFullYear(), ngayDangKy.getUTCMonth() + 1, round(Number(row.soLuong) * Number(mucPhi.donGia)));
    });

    const giaoNhanMap = new Map(giaoNhanRows.map(r => [r._id, { phiGiaoNhan: round(r.phiGiaoNhan), soPhieu: Number(r.soPhieu || 0) }]));

    const setupByEmp = new Map();
    setupRows.forEach(item => {
      const empKey = String(item.employeeKey || '').toUpperCase();
      if (!setupByEmp.has(empKey)) setupByEmp.set(empKey, []);
      setupByEmp.get(empKey).push(item);
    });

    const payableMap = new Map(payableRows.map(item => [String(item.employeeKey || '').toUpperCase(), item]));
    const bangLuongMap = new Map(bangLuongRows.map(item => [String(item.employeeKey || '').toUpperCase(), item]));
    const uncTamUngMap = new Map((uncTamUngRows || []).map(item => [String(item._id || '').toUpperCase(), { amount: round(item.amount), count: Number(item.count || 0) }]));

    return employees.map(emp => {
      const name = String(emp.name || '').trim();
      const empKey = name.toUpperCase();
      const keys = allKeysByEmp.get(empKey) || [];
      let [cursorYear, cursorMonth] = keys.length
        ? keys.reduce((min, key) => (key[0] < min[0] || (key[0] === min[0] && key[1] < min[1]) ? key : min))
        : [year, 1];
      if (cursorYear > year) [cursorYear, cursorMonth] = [year, 1];

      let opening = 0;
      let noDauKiThang = 0;
      let tongCongNoThang = 0;
      const empInc = incurredByEmp.get(empKey) || {};
      const empUnc = uncByEmp.get(empKey) || {};
      const empDir = directByEmp.get(empKey) || {};
      const empDc = debtChargeByEmp.get(empKey) || {};
      const empAdj = adjByEmp.get(empKey) || {};
      const empHs = hsOneByEmp.get(empKey) || {};

      while (cursorYear < year || (cursorYear === year && cursorMonth <= month)) {
        const key = `${cursorYear}-${cursorMonth}`;
        const adjustment = Number(empAdj[key]?.delta) || 0;
        const targetOpening = empAdj[key]?.target;
        opening = targetOpening === undefined
          ? (opening < 0 ? opening + adjustment : Math.max(0, opening + adjustment))
          : Number(targetOpening) || 0;
        const totalDue = opening + round(empInc[key]) + round(empHs[key]) + round(empDc[key]);
        const paid = round(empUnc[key]) + round(empDir[key]);
        const remaining = opening < 0 ? totalDue - paid : Math.max(0, totalDue - paid);
        if (cursorYear === year && cursorMonth === month) {
          noDauKiThang = round(opening);
          tongCongNoThang = round(remaining);
        }
        opening = remaining;
        cursorMonth += 1;
        if (cursorMonth > 12) { cursorMonth = 1; cursorYear += 1; }
      }

      const setup = (setupByEmp.get(empKey) || [])
        .filter(item => item.tuNam * 12 + item.tuThang <= year * 12 + month)
        .reduce((latest, item) => (!latest || item.tuNam * 12 + item.tuThang > latest.tuNam * 12 + latest.tuThang ? item : latest), null);

      const saved = bangLuongMap.get(empKey);
      const payable = payableMap.get(empKey);

      const luongCungMacDinh = round(setup?.luongCoBan);
      const luongCung = saved && saved.luongCung !== null && saved.luongCung !== undefined
        ? round(saved.luongCung)
        : luongCungMacDinh;
      const luongCungTuThietLap = !(saved && saved.luongCung !== null && saved.luongCung !== undefined);

      const gn = giaoNhanMap.get(chuanHoaTimKiem(name)) || { phiGiaoNhan: 0, soPhieu: 0 };
      const phiGiaoNhan = gn.phiGiaoNhan;
      const phiHoSo = saved && saved.phiHoSo !== null && saved.phiHoSo !== undefined ? round(saved.phiHoSo) : null;
      const dienThoai = saved ? round(saved.dienThoai) : 0;
      const tamUngThuCong = saved && saved.tamUng !== null && saved.tamUng !== undefined
        ? round(saved.tamUng)
        : round(payable?.advance);
      const tamUngUncInfo = uncTamUngMap.get(empKey);
      const tamUngUnc = round(tamUngUncInfo?.amount);
      const soPhieuTamUngUnc = Number(tamUngUncInfo?.count || 0);
      const tamUng = round(tamUngThuCong + tamUngUnc);

      const conLai = tinhConLaiLuong({
        luongCung,
        phiGiaoNhan,
        phiHoSo,
        dienThoai,
        tamUng,
        tongCongNoThang
      });

      return {
        employeeId: String(emp._id),
        employee: name,
        department: emp.department || '',
        phone: emp.phone || '',
        luongCung,
        luongCungMacDinh,
        luongCungTuThietLap,
        phiGiaoNhan,
        soPhieuGiaoNhan: gn.soPhieu,
        phiHoSo,
        dienThoai,
        tongCongNoThang,
        tamUng,
        tamUngThuCong,
        tamUngUnc,
        soPhieuTamUngUnc,
        conLai,
        noDauKi: noDauKiThang,
        ghiChu: saved?.ghiChu || ''
      };
    });
  }

  router.get('/nhan-vien/quan-ly-luong', async (req, res) => {
    try {
      if (!req.debtAccess?.isAdmin) throw requestError('Chỉ Admin được truy cập Quản Lý Lương.', 403);
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const { page, limit } = pageParams(req.query);
      const q = String(req.query.q || '').trim().slice(0, 100);

      const empFilter = { isActive: { $ne: false } };
      if (q) {
        const rx = new RegExp(escapeRegex(q), 'i');
        empFilter.$or = [{ name: rx }, { department: rx }, { phone: rx }];
      }

      const [total, pageEmployees] = await Promise.all([
        Employee.countDocuments(empFilter),
        Employee.find(empFilter).select('_id name department phone').sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean()
      ]);

      const items = await tinhBangLuongThang(year, month, pageEmployees);
      const totals = items.reduce((acc, row) => ({
        luongCung: acc.luongCung + row.luongCung,
        phiGiaoNhan: acc.phiGiaoNhan + row.phiGiaoNhan,
        phiHoSo: acc.phiHoSo + (row.phiHoSo || 0),
        dienThoai: acc.dienThoai + row.dienThoai,
        tongCongNoThang: acc.tongCongNoThang + row.tongCongNoThang,
        tamUng: acc.tamUng + row.tamUng,
        conLai: acc.conLai + row.conLai,
        noDauKi: acc.noDauKi + row.noDauKi
      }), { luongCung: 0, phiGiaoNhan: 0, phiHoSo: 0, dienThoai: 0, tongCongNoThang: 0, tamUng: 0, conLai: 0, noDauKi: 0 });

      res.json({
        success: true,
        data: {
          year,
          month,
          items,
          totals,
          meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }
        }
      });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tải bảng quản lý lương');
    }
  });

  router.put('/nhan-vien/quan-ly-luong', async (req, res) => {
    try {
      const name = await adminEmployee(req);
      const year = validYear(req.body.year);
      const month = validMonth(req.body.month, year);

      const parseNullableAmount = (raw, label) => {
        if (raw === null || raw === undefined || String(raw).trim() === '') return null;
        const val = Number(raw);
        if (!Number.isFinite(val) || val < 0 || val > MAX_AMOUNT) throw requestError(`${label} phải là số không âm hợp lệ.`);
        return round(val);
      };

      const luongCung = parseNullableAmount(req.body.luongCung, 'Lương cứng');
      const phiHoSo = parseNullableAmount(req.body.phiHoSo, 'Phí hồ sơ');
      const tamUng = parseNullableAmount(req.body.tamUng, 'Tạm ứng');
      const dienThoaiRaw = req.body.dienThoai === null || req.body.dienThoai === undefined || String(req.body.dienThoai).trim() === ''
        ? 0
        : Number(req.body.dienThoai);
      if (!Number.isFinite(dienThoaiRaw) || dienThoaiRaw < 0 || dienThoaiRaw > MAX_AMOUNT) {
        throw requestError('Tiền điện thoại phải là số không âm hợp lệ.');
      }
      const dienThoai = round(dienThoaiRaw);
      const ghiChu = String(req.body.ghiChu || '').trim().slice(0, 300);

      const saved = await BangLuongNhanVien.findOneAndUpdate(
        { employeeKey: name.toUpperCase(), year, month },
        {
          $set: {
            employee: name,
            luongCung,
            phiHoSo,
            dienThoai,
            tamUng,
            ghiChu,
            updatedBy: req.auth?.username || 'Hệ thống'
          }
        },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      ).lean();

      await ghiSauCapNhat(req, res, 'quan-ly-luong', 'cap-nhat', `${name} (${month}/${year})`);
      res.json({ success: true, data: saved });
    } catch (error) {
      sendRouteError(res, error, 'Không thể lưu thông tin lương nhân viên');
    }
  });

  router.get('/nhan-vien/quan-ly-luong/giao-nhan', async (req, res) => {
    try {
      if (!req.debtAccess?.isAdmin) throw requestError('Chỉ Admin được xem chi tiết giao nhận lương.', 403);
      const name = await scopedEmployee(req, req.query.employeeId);
      if (!name) throw requestError('Vui lòng chọn một nhân viên cụ thể.');
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const range = monthRange(year, month);

      const items = await ChuyenPhatNhanh.find({
        ngayGuiDate: { $gte: range.start, $lt: range.end },
        nhanVienThucHienTimKiem: chuanHoaTimKiem(name)
      })
        .select('ID "NGÀY GỬI" "TÊN KHÁCH HÀNG" "TÊN CÔNG TY" "LOẠI CÔNG VIỆC" "ĐƠN VỊ CPN" "CHI PHÍ" "TÌNH TRẠNG"')
        .sort({ ngayGuiDate: 1, _id: 1 })
        .limit(100)
        .lean();

      res.json({ success: true, data: { employee: name, year, month, items } });
    } catch (error) {
      sendRouteError(res, error, 'Không thể tải chi tiết phí giao nhận');
    }
  });

  router.get('/nhan-vien/quan-ly-luong/export', async (req, res) => {
    try {
      if (!req.debtAccess?.isAdmin) throw requestError('Chỉ Admin được xuất bảng lương.', 403);
      const year = validYear(req.query.year);
      const month = validMonth(req.query.month, year);
      const q = String(req.query.q || '').trim().slice(0, 100);

      const empFilter = { isActive: { $ne: false } };
      if (q) {
        const rx = new RegExp(escapeRegex(q), 'i');
        empFilter.$or = [{ name: rx }, { department: rx }, { phone: rx }];
      }

      const employees = await Employee.find(empFilter).select('_id name department phone').sort({ name: 1, _id: 1 }).limit(300).lean();
      const rows = await tinhBangLuongThang(year, month, employees);

      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(`Luong_${String(month).padStart(2, '0')}_${year}`);
      ws.columns = [
        { header: 'Nhân Viên', key: 'employee', width: 24 },
        { header: 'Bộ Phận', key: 'department', width: 18 },
        { header: 'Lương Cứng', key: 'luongCung', width: 16 },
        { header: 'Phí Giao Nhận', key: 'phiGiaoNhan', width: 16 },
        { header: 'Phí Hồ Sơ', key: 'phiHoSo', width: 16 },
        { header: 'Điện Thoại', key: 'dienThoai', width: 16 },
        { header: 'Tổng Công Nợ Tháng', key: 'tongCongNoThang', width: 20 },
        { header: 'Tạm Ứng', key: 'tamUng', width: 16 },
        { header: 'Còn Lại', key: 'conLai', width: 18 },
        { header: 'Nợ Đầu Kì', key: 'noDauKi', width: 16 },
        { header: 'Ghi Chú', key: 'ghiChu', width: 28 }
      ];
      ws.getRow(1).font = { bold: true };
      rows.forEach(r => ws.addRow({
        ...r,
        phiHoSo: r.phiHoSo === null ? '' : r.phiHoSo
      }));

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="Bang_Luong_Thang_${String(month).padStart(2, '0')}_${year}.xlsx"`);
      await wb.xlsx.write(res);
      res.end();
    } catch (error) {
      sendRouteError(res, error, 'Không thể xuất Excel bảng lương');
    }
  });
};

module.exports.tinhConLaiLuong = tinhConLaiLuong;
