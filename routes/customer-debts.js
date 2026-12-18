const express = require('express');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Employee = require('../models/Employee');
const Customer = require('../models/Customer');
const EmployeePayment = require('../models/EmployeePayment');
const User = require('../models/User');
const OrderHistory = require('../models/OrderHistory');
const KhauTruCongNoKhach = require('../models/KhauTruCongNoKhach');
const KhoaSoCongNoKhach = require('../models/KhoaSoCongNoKhach');
const ExcelJS = require('exceljs');
const { TRANG_THAI_KICH_HOAT, tinhTongChiTiet } = require('../services/chiTietDonHang');
const { tongHopDongKichHoat } = require('../services/tongHopChiTietDonHang');
const { daBatTinhNang } = require('../services/tinhNangDonNhieuSanPham');

const router = express.Router();
const ORDER_DATE = 'registeredAtDate';
const CUSTOMER_NAME = 'Tên Khách Hàng';
const EMPLOYEE_NAME = 'Nhân Viên Đăng Ký';
const ACTIVE_ORDER = { 'TÌNH TRẠNG': TRANG_THAI_KICH_HOAT };
const hoTroNhieuSanPham = daBatTinhNang(process.env.DON_NHIEU_SAN_PHAM_ENABLED);
const tongDong = tongHopDongKichHoat();

function dieuKienDonKhach() {
  if (!hoTroNhieuSanPham) return { ...ACTIVE_ORDER };
  return { $or: [
    { chiTietSanPham: { $not: { $type: 'array' } }, ...ACTIVE_ORDER },
    { chiTietSanPham: { $elemMatch: { trangThai: TRANG_THAI_KICH_HOAT } } }
  ] };
}

function chonTheoChiTiet(giaTriMoi, giaTriCu) {
  return hoTroNhieuSanPham
    ? { $cond: [{ $isArray: '$chiTietSanPham' }, giaTriMoi, giaTriCu] }
    : giaTriCu;
}

function soLieuKhach(don) {
  if (hoTroNhieuSanPham && Array.isArray(don.chiTietSanPham)) {
    const tong = tinhTongChiTiet(don.chiTietSanPham).daKichHoat;
    return { sales: tong.thanhTien, due: tong.phaiThuKhach, paid: tong.khachDaThanhToan };
  }
  return {
    sales: soTienDon(don['Thành Tiền']),
    due: Math.max(0, soTienDon(don['Thực Thu'])),
    paid: Math.max(0, soTienDon(don['KH Thanh Toán']))
  };
}

function soTienDon(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  const so = Number(String(value ?? '').replace(/[^0-9-]/g, ''));
  return Number.isFinite(so) ? so : 0;
}

function numberExpression(field) {
  return {
    $convert: {
      input: {
        $replaceAll: {
          input: {
            $replaceAll: {
              input: { $convert: { input: `$${field}`, to: 'string', onError: '', onNull: '' } },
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
  };
}

function requestError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function sendRouteError(res, error, label) {
  if (!error.status || error.status >= 500) console.error(`${label}:`, error);
  return res.status(error.status || 500).json({ success: false, message: error.message || 'Không thể tải báo cáo công nợ.' });
}

function dateExpression(field) {
  const value = { $convert: { input: `$${field}`, to: 'string', onError: '', onNull: '' } };
  return {
    $switch: {
      branches: [
        {
          case: { $regexMatch: { input: value, regex: /^\d{1,2}\/\d{1,2}\/\d{4}$/ } },
          then: { $dateFromString: { dateString: value, format: '%d/%m/%Y', onError: null, onNull: null } }
        },
        {
          case: { $regexMatch: { input: value, regex: /^\d{4}-\d{1,2}-\d{1,2}$/ } },
          then: { $dateFromString: { dateString: value, format: '%Y-%m-%d', onError: null, onNull: null } }
        }
      ],
      default: { $convert: { input: `$${field}`, to: 'date', onError: null, onNull: null } }
    }
  };
}

function validYear(value) {
  if (value === undefined || value === null || String(value).trim() === '') return new Date().getUTCFullYear();
  const year = Number.parseInt(value, 10);
  if (!Number.isInteger(year) || year < 2000 || year > 2100 || String(year) !== String(value).trim()) {
    throw requestError('Năm báo cáo không hợp lệ.');
  }
  return year;
}

function parseDate(value, endOfDay = false) {
  const text = String(value || '').trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (date.getUTCFullYear() !== Number(match[1]) || date.getUTCMonth() !== Number(match[2]) - 1 || date.getUTCDate() !== Number(match[3])) return null;
  if (endOfDay) date.setUTCHours(23, 59, 59, 999);
  return date;
}

function reportOrderRange(query) {
  const fromDate = parseDate(query.fromDate);
  const toDate = parseDate(query.toDate, true);
  if (query.fromDate && !fromDate) throw requestError('Ngày bắt đầu không hợp lệ.');
  if (query.toDate && !toDate) throw requestError('Ngày kết thúc không hợp lệ.');
  if (fromDate && toDate && fromDate > toDate) throw requestError('Ngày bắt đầu phải trước ngày kết thúc.');
  if (fromDate || toDate) {
    const range = {};
    if (fromDate) range.$gte = fromDate;
    if (toDate) range.$lte = toDate;
    return { [ORDER_DATE]: range };
  }
  const year = validYear(query.year);
  return { [ORDER_DATE]: { $gte: new Date(Date.UTC(year, 0, 1)), $lt: new Date(Date.UTC(year + 1, 0, 1)) } };
}

async function authorizeDebtAccess(req, res, next) {
  try {
    const user = await User.findById(req.auth?.userId).populate('roleId').populate('employeeId').lean();
    if (!user?.isActive || !user.roleId) return res.status(403).json({ success: false, message: 'Tài khoản không có quyền xem công nợ.' });

    const isAdmin = user.roleId.name === 'Admin' || req.auth?.isSuperAdmin;
    const hasDebtPermission = (user.roleId.permissions || []).includes('view_debts');
    const ownScope = user.roleId.dataScopes?.orders === 'own' || ['Nhân Viên', 'Chỉ Xem'].includes(user.roleId.name);
    const employeeName = String(user.employeeId?.name || '').trim();

    if (!isAdmin && !hasDebtPermission && !(ownScope && employeeName)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xem báo cáo công nợ.' });
    }
    if (!isAdmin && ownScope && !employeeName) {
      return res.status(403).json({ success: false, message: 'Tài khoản chưa được liên kết với nhân viên.' });
    }

    req.debtAccess = {
      isAdmin,
      employeeName: !isAdmin && ownScope ? employeeName : '',
      employeeId: !isAdmin && ownScope ? String(user.employeeId._id) : ''
    };
    next();
  } catch (error) {
    console.error('Không thể kiểm tra quyền báo cáo công nợ:', error);
    res.status(500).json({ success: false, message: 'Không thể kiểm tra quyền truy cập công nợ.' });
  }
}

router.use(authorizeDebtAccess);

async function scopedEmployee(req, requested) {
  const value = String(requested || '').trim();
  if (req.debtAccess.employeeName) {
    if (value && value !== req.debtAccess.employeeName && value !== req.debtAccess.employeeId) {
      throw requestError('Nhân viên chỉ được xem công nợ của chính mình.', 403);
    }
    return req.debtAccess.employeeName;
  }
  if (!value) return '';
  if (/^[a-f\d]{24}$/i.test(value) && mongoose.isValidObjectId(value)) {
    const employee = await Employee.findById(value).select('name').lean();
    if (!employee) throw requestError('Không tìm thấy nhân viên được chọn.');
    return String(employee.name || '').trim();
  }
  return value;
}

function orderMatch(employeeName, customerName = '') {
  const match = dieuKienDonKhach();
  if (employeeName) match[EMPLOYEE_NAME] = employeeName;
  if (customerName) match[CUSTOMER_NAME] = customerName;
  return match;
}

async function resolveCustomerName(value) {
  const customerKey = String(value || '').trim();
  if (!customerKey) return '';
  if (!mongoose.isValidObjectId(customerKey)) return customerKey;
  const customer = await Customer.findOne({ _id: customerKey, isActive: { $ne: false } }).select('name').lean();
  if (!customer) throw requestError('Không tìm thấy khách hàng trong Quản lý khách hàng.');
  return String(customer.name || '').trim();
}

function customerDueExpression() {
  return chonTheoChiTiet(tongDong.phaiThuKhach, { $max: [0, numberExpression('Thực Thu')] });
}

function orderMoneyFields() {
  return {
    dueValue: customerDueExpression(),
    paidValue: chonTheoChiTiet(tongDong.khachDaThanhToan, numberExpression('KH Thanh Toán')),
    salesValue: chonTheoChiTiet(tongDong.thanhTien, numberExpression('Thành Tiền')),
    paidAt: {
      $ifNull: [
        dateExpression('Ngày KH thanh toán'),
        { $ifNull: [dateExpression('Ngày Thanh Toán UNC'), `$${ORDER_DATE}`] }
      ]
    }
  };
}

function cacBuocThanhToanKhach() {
  return [
    { $addFields: { cacLanThanhToan: chonTheoChiTiet(
      { $map: { input: tongDong.thanhToanKhach, as: 'lan', in: {
        ngay: { $dateFromString: { dateString: '$$lan.ngay', format: '%Y-%m-%d', onError: null, onNull: null } },
        soTien: '$$lan.soTien',
        kyThanhToan: {
          $let: {
            vars: {
              phieu: {
                $arrayElemAt: [{
                  $filter: {
                    input: { $cond: [{ $isArray: '$phieuUnc' }, '$phieuUnc', []] },
                    as: 'phieu',
                    cond: { $eq: ['$$phieu.maPhieu', '$$lan.maPhieuUnc'] }
                  }
                }, 0]
              }
            },
            in: {
              $ifNull: [
                '$$lan.kyThanhToan',
                { $ifNull: [
                  '$$phieu.kyThanhToan',
                  { $substrCP: [{ $convert: { input: { $ifNull: ['$$phieu.ngay', '$$lan.ngay'] }, to: 'string', onError: '', onNull: '' } }, 0, 7] }
                ] }
              ]
            }
          }
        }
      } } },
      [{ ngay: '$paidAt', soTien: '$paidValue', kyThanhToan: { $ifNull: ['$Kỳ Thanh Toán UNC', { $dateToString: { date: '$paidAt', format: '%Y-%m' } }] } }]
    ) } },
    { $unwind: { path: '$cacLanThanhToan', includeArrayIndex: 'viTriThanhToan' } },
    { $addFields: {
      paidAt: '$cacLanThanhToan.ngay',
      paidValue: '$cacLanThanhToan.soTien',
      paymentPeriod: { $ifNull: ['$cacLanThanhToan.kyThanhToan', { $dateToString: { date: '$cacLanThanhToan.ngay', format: '%Y-%m' } }] },
      paymentPeriodAt: {
        $dateFromString: {
          dateString: {
            $concat: [
              { $ifNull: ['$cacLanThanhToan.kyThanhToan', { $dateToString: { date: '$cacLanThanhToan.ngay', format: '%Y-%m' } }] },
              '-01'
            ]
          },
          format: '%Y-%m-%d',
          onError: null,
          onNull: null
        }
      }
    } }
  ];
}

function pageParams(query) {
  return {
    page: Math.max(1, Number.parseInt(query.page, 10) || 1),
    limit: Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25))
  };
}

function dieuKienThoiGianKhauTru(range) {
  const r = range && range[ORDER_DATE];
  if (!r) return null;
  const kyCond = {};
  if (r.$gte instanceof Date) kyCond.$gte = r.$gte.toISOString().slice(0, 7);
  if (r.$lte instanceof Date) kyCond.$lte = r.$lte.toISOString().slice(0, 7);
  else if (r.$lt instanceof Date) kyCond.$lte = new Date(r.$lt.getTime() - 1).toISOString().slice(0, 7);
  if (!Object.keys(kyCond).length) return { ngayPhatSinhDate: r };
  return {
    $or: [
      { kyApDung: kyCond },
      { kyApDung: { $in: [null, ''] }, ngayPhatSinhDate: r }
    ]
  };
}

function ngayApDungKhauTruExpression() {
  return {
    $cond: [
      {
        $regexMatch: {
          input: { $convert: { input: '$kyApDung', to: 'string', onError: '', onNull: '' } },
          regex: /^\d{4}-(0[1-9]|1[0-2])$/
        }
      },
      {
        $dateFromString: {
          dateString: { $concat: ['$kyApDung', '-01'] },
          format: '%Y-%m-%d',
          onError: '$ngayPhatSinhDate',
          onNull: '$ngayPhatSinhDate'
        }
      },
      '$ngayPhatSinhDate'
    ]
  };
}

function khauTruFilter(employeeName, customerName, range) {
  const filter = { trangThai: 'Đã Duyệt' };
  if (employeeName) filter.nhanVienPhuTrach = employeeName;
  if (customerName) filter.tenKhachHang = customerName;
  const thoiGian = dieuKienThoiGianKhauTru(range);
  if (thoiGian) Object.assign(filter, thoiGian);
  return filter;
}

function bieuThucKhauTruGiamNo() {
  return { $cond: [{ $eq: ['$chieuDieuChinh', 'chi_tra_khach'] }, 0, '$soTien'] };
}

function bieuThucChiTraKhach() {
  return { $cond: [{ $eq: ['$chieuDieuChinh', 'chi_tra_khach'] }, '$soTien', 0] };
}

async function aggregateOrderSummary(match, range, employeeName = '', customerName = '') {
  const fields = orderMoneyFields();
  const [[result], [khauTruResult]] = await Promise.all([
    Order.aggregate([
      { $match: { ...match, ...range } },
      { $addFields: fields },
      {
        $group: {
          _id: null,
          orderCount: { $sum: 1 },
          sales: { $sum: '$salesValue' },
          debt: { $sum: '$dueValue' },
          paid: { $sum: '$paidValue' },
        }
      }
    ]).option({ maxTimeMS: 20000 }),
    KhauTruCongNoKhach.aggregate([
      { $match: khauTruFilter(employeeName, customerName, range) },
      {
        $group: {
          _id: null,
          deduction: { $sum: bieuThucKhauTruGiamNo() },
          refund: { $sum: bieuThucChiTraKhach() }
        }
      }
    ]).option({ maxTimeMS: 10000 })
  ]);
  const base = result || { orderCount: 0, sales: 0, debt: 0, paid: 0 };
  const deduction = khauTruResult?.deduction || 0;
  const refund = khauTruResult?.refund || 0;
  return {
    ...base,
    deduction,
    refund,
    remaining: (base.debt || 0) - (base.paid || 0) - deduction + refund
  };
}

async function orderMonthlyData(match, year, employeeName = '', customerName = '') {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const khoaSoQuery = { nam: { $lt: year }, chuyenNoNamSauBang0: true };
  if (customerName) khoaSoQuery.tenKhachHang = customerName;
  const khoaSoList = await KhoaSoCongNoKhach.find(khoaSoQuery)
    .select('tenKhachHang nam')
    .lean();

  let openingResetByYear = null;
  let openingStart = null;
  const maxLockedByCustomer = new Map();
  if (khoaSoList.length) {
    if (customerName) {
      const namKhoa = Math.max(...khoaSoList.map(k => k.nam));
      openingResetByYear = namKhoa;
      openingStart = new Date(Date.UTC(namKhoa + 1, 0, 1));
    } else {
      for (const k of khoaSoList) {
        const prev = maxLockedByCustomer.get(k.tenKhachHang) || 0;
        if (k.nam > prev) maxLockedByCustomer.set(k.tenKhachHang, k.nam);
      }
    }
  }

  const openingOrderRange = openingStart ? { $gte: openingStart, $lt: start } : { $lt: start };
  const openingKtRange = openingStart ? { $gte: openingStart, $lt: start } : { $lt: start };
  const skipOpeningForCustomer = Boolean(openingStart && openingStart >= start);

  const fields = orderMoneyFields();
  const [[result], [khauTruMonthly]] = await Promise.all([
    Order.aggregate([
      { $match: { ...match, [ORDER_DATE]: { $lt: end } } },
      { $addFields: fields },
      {
        $facet: {
          newDebt: [
            { $match: { [ORDER_DATE]: { $gte: start, $lt: end } } },
            { $group: { _id: { $month: `$${ORDER_DATE}` }, amount: { $sum: '$dueValue' } } }
          ],
          monthlyPaid: [
            ...cacBuocThanhToanKhach(),
            { $match: { paymentPeriodAt: { $gte: start, $lt: end }, paidValue: { $gt: 0 } } },
            { $group: { _id: { $month: '$paymentPeriodAt' }, amount: { $sum: '$paidValue' } } }
          ],
          ...(skipOpeningForCustomer
            ? {}
            : {
                openingDebt: [
                  { $match: { [ORDER_DATE]: openingOrderRange } },
                  { $group: { _id: null, amount: { $sum: '$dueValue' } } }
                ],
                openingPaid: [
                  ...cacBuocThanhToanKhach(),
                  { $match: { [ORDER_DATE]: openingOrderRange, paymentPeriodAt: openingKtRange, paidValue: { $gt: 0 } } },
                  { $group: { _id: null, amount: { $sum: '$paidValue' } } }
                ]
              }),
          missingPaymentDate: [
            { $match: {
              [ORDER_DATE]: { $gte: start, $lt: end },
              paidValue: { $gt: 0 },
              ...(hoTroNhieuSanPham ? { chiTietSanPham: { $not: { $type: 'array' } } } : {}),
              $expr: {
                $eq: [
                  { $ifNull: [dateExpression('Ngày KH thanh toán'), dateExpression('Ngày Thanh Toán UNC')] },
                  null
                ]
              }
            } },
            { $count: 'count' }
          ]
        }
      }
    ]).option({ maxTimeMS: 30000 }),
    KhauTruCongNoKhach.aggregate([
      { $match: khauTruFilter(employeeName, customerName, null) },
      { $addFields: { ngayApDungKt: ngayApDungKhauTruExpression() } },
      { $match: { ngayApDungKt: { $lt: end } } },
      {
        $facet: {
          monthly: [
            { $match: { ngayApDungKt: { $gte: start, $lt: end } } },
            {
              $group: {
                _id: { $month: '$ngayApDungKt' },
                deduction: { $sum: bieuThucKhauTruGiamNo() },
                refund: { $sum: bieuThucChiTraKhach() }
              }
            }
          ],
          ...(skipOpeningForCustomer
            ? {}
            : {
                opening: [
                  { $match: { ngayApDungKt: openingKtRange } },
                  {
                    $group: {
                      _id: null,
                      deduction: { $sum: bieuThucKhauTruGiamNo() },
                      refund: { $sum: bieuThucChiTraKhach() }
                    }
                  }
                ]
              })
        }
      }
    ]).option({ maxTimeMS: 10000 })
  ]);

  const monthAmounts = items => Object.fromEntries((items || []).map(item => [item._id, item.amount || 0]));
  const newDebt = monthAmounts(result?.newDebt);
  const monthlyPaid = monthAmounts(result?.monthlyPaid);
  const monthlyDeduction = Object.fromEntries((khauTruMonthly?.monthly || []).map(item => [item._id, item.deduction || 0]));
  const monthlyRefund = Object.fromEntries((khauTruMonthly?.monthly || []).map(item => [item._id, item.refund || 0]));
  const openingDebt = result?.openingDebt?.[0]?.amount || 0;
  const openingPaid = result?.openingPaid?.[0]?.amount || 0;
  const openingDeduction = khauTruMonthly?.opening?.[0]?.deduction || 0;
  const openingRefund = khauTruMonthly?.opening?.[0]?.refund || 0;
  let openingBalance = skipOpeningForCustomer ? 0 : (openingDebt - openingPaid - openingDeduction + openingRefund);

  if (!customerName && maxLockedByCustomer.size) {
    const lockedNames = [...maxLockedByCustomer.keys()];
    const lockedOrdersMatch = { ...match, [CUSTOMER_NAME]: { $in: lockedNames }, [ORDER_DATE]: { $lt: start } };
    const [lockedOrderRows, lockedKtRows] = await Promise.all([
      Order.aggregate([
        { $match: lockedOrdersMatch },
        { $addFields: fields },
        {
          $facet: {
            debt: [
              { $group: { _id: { c: `$${CUSTOMER_NAME}`, y: { $year: `$${ORDER_DATE}` } }, amount: { $sum: '$dueValue' } } }
            ],
            paid: [
              ...cacBuocThanhToanKhach(),
              { $match: { paymentPeriodAt: { $lt: start }, paidValue: { $gt: 0 } } },
              { $group: { _id: { c: `$${CUSTOMER_NAME}`, y: { $year: '$paymentPeriodAt' } }, amount: { $sum: '$paidValue' } } }
            ]
          }
        }
      ]).option({ maxTimeMS: 20000 }),
      KhauTruCongNoKhach.aggregate([
        { $match: { ...khauTruFilter(employeeName, '', null), tenKhachHang: { $in: lockedNames } } },
        { $addFields: { ngayApDungKt: ngayApDungKhauTruExpression() } },
        { $match: { ngayApDungKt: { $lt: start } } },
        {
          $group: {
            _id: { c: '$tenKhachHang', y: { $year: '$ngayApDungKt' } },
            deduction: { $sum: bieuThucKhauTruGiamNo() },
            refund: { $sum: bieuThucChiTraKhach() }
          }
        }
      ]).option({ maxTimeMS: 10000 })
    ]);
    let lockedPreBalance = 0;
    for (const r of lockedOrderRows?.[0]?.debt || []) {
      const namKhoa = maxLockedByCustomer.get(r._id?.c);
      if (namKhoa && r._id?.y <= namKhoa) lockedPreBalance += (r.amount || 0);
    }
    for (const r of lockedOrderRows?.[0]?.paid || []) {
      const namKhoa = maxLockedByCustomer.get(r._id?.c);
      if (namKhoa && r._id?.y <= namKhoa) lockedPreBalance -= (r.amount || 0);
    }
    for (const r of lockedKtRows || []) {
      const namKhoa = maxLockedByCustomer.get(r._id?.c);
      if (namKhoa && r._id?.y <= namKhoa) lockedPreBalance -= ((r.deduction || 0) - (r.refund || 0));
    }
    openingBalance -= lockedPreBalance;
  }

  let carry = openingBalance;
  const months = Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const incurred = newDebt[month] || 0;
    const oldDebt = carry;
    const receivable = oldDebt + incurred;
    const paid = monthlyPaid[month] || 0;
    const deduction = monthlyDeduction[month] || 0;
    const refund = monthlyRefund[month] || 0;
    carry = receivable - paid - deduction + refund;
    return { month, incurred, oldDebt, receivable, paid, deduction, refund, remaining: carry };
  });
  return {
    year,
    openingResetByYear,
    months,
    totals: months.reduce((total, month) => ({
      incurred: total.incurred + month.incurred,
      paid: total.paid + month.paid,
      deduction: total.deduction + month.deduction,
      refund: total.refund + month.refund,
      remaining: month.remaining,
      receivable: total.receivable + month.incurred
    }), { incurred: 0, paid: 0, deduction: 0, refund: 0, remaining: carry, receivable: openingBalance }),
    missingPaymentDateCount: result?.missingPaymentDate?.[0]?.count || 0
  };
}

function employeePaymentMatch(employeeName) {
  return employeeName ? { employee: employeeName } : {};
}

async function aggregateEmployeePayments(employeeName, start, end) {
  const parsedPaymentDate = dateExpression('paymentDate');
  const [result] = await EmployeePayment.aggregate([
    { $match: employeePaymentMatch(employeeName) },
    { $addFields: { paidAt: parsedPaymentDate } },
    ...(start || end ? [{ $match: { paidAt: { ...(start ? { $gte: start } : {}), ...(end ? { $lt: end } : {}) } } }] : []),
    { $group: { _id: null, paid: { $sum: numberExpression('amount') } } }
  ]).option({ maxTimeMS: 20000 });
  return result?.paid || 0;
}

async function employeeMonthlyPayments(employeeName, year) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));
  const parsedPaymentDate = dateExpression('paymentDate');
  const monthly = await EmployeePayment.aggregate([
    { $match: employeePaymentMatch(employeeName) },
    { $addFields: { paidAt: parsedPaymentDate } },
    { $match: { paidAt: { $gte: start, $lt: end } } },
    { $group: { _id: { $month: '$paidAt' }, amount: { $sum: numberExpression('amount') } } }
  ]).option({ maxTimeMS: 20000 });
  return Object.fromEntries(monthly.map(item => [item._id, item.amount || 0]));
}

router.get('/khach-hang/options', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const searchText = String(req.query.q || '').trim().slice(0, 80);
    const customerNameRegex = searchText ? new RegExp(searchText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
    const customerFilter = { isActive: { $ne: false } };
    if (customerNameRegex) {
      customerFilter.$or = [
        { name: customerNameRegex }, { code: customerNameRegex }, { company: customerNameRegex },
        { phone: customerNameRegex }, { mst: customerNameRegex }
      ];
    }
    const [employees, customers] = await Promise.all([
      !req.debtAccess.employeeName && !searchText
        ? Employee.find({ isActive: { $ne: false } }).select('name').sort({ name: 1 }).limit(500).lean()
        : Promise.resolve([]),
      Customer.aggregate([
        { $match: customerFilter },
        ...(employeeName ? [{
          $lookup: {
            from: 'GS-DONHANG',
            let: { managedCustomerName: '$name' },
            pipeline: [
              { $match: {
                ...dieuKienDonKhach(),
                $expr: { $and: [
                  { $eq: [`$${CUSTOMER_NAME}`, '$$managedCustomerName'] },
                  { $eq: [`$${EMPLOYEE_NAME}`, employeeName] }
                ] }
              } },
              { $limit: 1 },
              { $project: { _id: 1 } }
            ],
            as: 'assignedOrders'
          }
        }, { $match: { 'assignedOrders.0': { $exists: true } } }] : []),
        { $sort: { name: 1 } },
        { $limit: 100 },
        { $project: { _id: 1, name: 1, company: 1, mst: 1, code: 1 } }
      ]).option({ maxTimeMS: 20000 })
    ]);
    res.json({ success: true, data: {
      employees: employees.map(item => ({ id: String(item._id), name: item.name })),
      customers: customers.map(item => ({ id: String(item._id), name: item.name, company: item.company, mst: item.mst, code: item.code }))
    } });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tải bộ lọc công nợ khách hàng');
  }
});

router.get('/khach-hang/summary', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const customerName = await resolveCustomerName(req.query.customerId);
    const range = reportOrderRange(req.query);
    const page = pageParams(req.query);
    const sortFields = { remaining: 'remaining', debt: 'debt', sales: 'sales', paid: 'paid', name: '_id' };
    const requestedSort = String(req.query.sort || 'remaining');
    const sortField = Object.prototype.hasOwnProperty.call(sortFields, requestedSort) ? sortFields[requestedSort] : 'remaining';
    const sortDirection = req.query.direction === 'asc' ? 1 : -1;
    const customerSort = { [sortField]: sortDirection };
    if (sortField !== '_id') customerSort._id = 1;
    const match = orderMatch(employeeName, customerName);
    const [summary, customerPage] = await Promise.all([
      aggregateOrderSummary(match, range, employeeName, customerName),
      Order.aggregate([
        { $match: { ...match, ...range } },
        { $match: { [CUSTOMER_NAME]: { $type: 'string', $ne: '' } } },
        { $sort: { [ORDER_DATE]: -1, _id: -1 } },
        { $addFields: orderMoneyFields() },
        { $group: {
          _id: `$${CUSTOMER_NAME}`,
          employee: { $last: `$${EMPLOYEE_NAME}` },
          mst: { $last: '$MST' },
          orderCount: { $sum: 1 },
          sales: { $sum: '$salesValue' },
          debt: { $sum: '$dueValue' },
          paid: { $sum: '$paidValue' },
        } },
        { $addFields: { remaining: { $subtract: ['$debt', '$paid'] } } },
        { $sort: customerSort },
        { $facet: {
          items: [{ $skip: (page.page - 1) * page.limit }, { $limit: page.limit }, { $project: { _id: 0, name: '$_id', employee: 1, mst: 1, orderCount: 1, sales: 1, debt: 1, paid: 1, remaining: 1 } }],
          total: [{ $count: 'value' }]
        } }
      ]).option({ maxTimeMS: 20000 })
    ]);
    const customerResult = customerPage[0] || {};
    const customerItems = customerResult.items || [];
    const customerNames = customerItems.map(item => item.name).filter(Boolean);
    const khauTruTheoKhach = customerNames.length
      ? await KhauTruCongNoKhach.aggregate([
          { $match: { ...khauTruFilter(employeeName, '', range), tenKhachHang: { $in: customerNames } } },
          {
            $group: {
              _id: '$tenKhachHang',
              deduction: { $sum: bieuThucKhauTruGiamNo() },
              refund: { $sum: bieuThucChiTraKhach() }
            }
          }
        ]).option({ maxTimeMS: 10000 })
      : [];
    const deductionMap = new Map(khauTruTheoKhach.map(item => [item._id, {
      deduction: item.deduction || 0,
      refund: item.refund || 0
    }]));
    const customersWithDeduction = customerItems.map(item => {
      const adj = deductionMap.get(item.name) || { deduction: 0, refund: 0 };
      return {
        ...item,
        deduction: adj.deduction,
        refund: adj.refund,
        remaining: (item.debt || 0) - (item.paid || 0) - adj.deduction + adj.refund
      };
    });
    res.json({ success: true, data: {
      ...summary,
      customers: customersWithDeduction,
      page: page.page,
      limit: page.limit,
      totalCustomers: customerResult.total?.[0]?.value || 0,
      totalPages: Math.max(1, Math.ceil((customerResult.total?.[0]?.value || 0) / page.limit))
    } });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tổng hợp công nợ khách hàng');
  }
});

router.get('/khach-hang/monthly', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const customerName = await resolveCustomerName(req.query.customerId);
    const year = validYear(req.query.year);
    const data = await orderMonthlyData(orderMatch(employeeName, customerName), year, employeeName, customerName);
    res.json({ success: true, data });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tổng hợp công nợ khách hàng theo tháng');
  }
});

router.get('/khach-hang/monthly-payments', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const customerName = await resolveCustomerName(req.query.customerId);
    const nam = validYear(req.query.year);
    const thangYeuCau = String(req.query.month || '').trim();
    const thang = thangYeuCau === 'all' ? 0 : Number(thangYeuCau);
    if (thangYeuCau !== 'all' && (!Number.isInteger(thang) || thang < 1 || thang > 12 || String(thang) !== thangYeuCau)) {
      throw requestError('Tháng thanh toán không hợp lệ.');
    }
    const { page, limit } = pageParams(req.query);
    const ngayBatDau = thang ? new Date(Date.UTC(nam, thang - 1, 1)) : new Date(Date.UTC(nam, 0, 1));
    const ngayKetThuc = thang ? new Date(Date.UTC(nam, thang, 1)) : new Date(Date.UTC(nam + 1, 0, 1));
    const [ketQua] = await Order.aggregate([
      { $match: { ...orderMatch(employeeName, customerName), [ORDER_DATE]: { $lt: new Date(Date.UTC(nam + 1, 0, 1)) } } },
      { $addFields: orderMoneyFields() },
      ...cacBuocThanhToanKhach(),
      { $match: { paymentPeriodAt: { $gte: ngayBatDau, $lt: ngayKetThuc }, paidValue: { $gt: 0 } } },
      {
        $facet: {
          items: [
            { $sort: { paidAt: -1, _id: 1, ...(hoTroNhieuSanPham ? { viTriThanhToan: 1 } : {}) } },
            { $skip: (page - 1) * limit },
            { $limit: limit },
            {
              $project: {
                _id: 0,
                date: '$paidAt',
                orderCode: { $ifNull: ['$Mã Đơn Hàng', ''] },
                customer: { $ifNull: [`$${CUSTOMER_NAME}`, ''] },
                company: { $ifNull: ['$Tên Công Ty ', { $ifNull: ['$Tên Công Ty', ''] }] },
                mst: { $ifNull: ['$MST', ''] },
                employee: { $ifNull: [`$${EMPLOYEE_NAME}`, ''] },
                amount: '$paidValue',
                period: '$paymentPeriod'
              }
            }
          ],
          summary: [
            { $group: { _id: null, total: { $sum: 1 }, totalPaid: { $sum: '$paidValue' } } }
          ]
        }
      }
    ]).option({ maxTimeMS: 20000 });
    const tongKet = ketQua?.summary?.[0] || { total: 0, totalPaid: 0 };
    res.json({ success: true, data: {
      year: nam,
      month: thang ? thang : 'all',
      page,
      limit,
      total: tongKet.total,
      totalPaid: tongKet.totalPaid,
      totalPages: Math.max(1, Math.ceil(tongKet.total / limit)),
      items: ketQua?.items || []
    } });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tải chi tiết thanh toán khách hàng theo tháng');
  }
});

const EXCEL_COLUMNS_DEF = {
  date: { header: 'Ngày đăng ký', width: 16 },
  orderCode: { header: 'Mã đơn hàng', width: 20 },
  customer: { header: 'Khách hàng', width: 26 },
  company: { header: 'Tên công ty', width: 32 },
  mst: { header: 'MST', width: 18 },
  employee: { header: 'Nhân viên', width: 22 },
  product: { header: 'Sản phẩm', width: 32 },
  sales: { header: 'Doanh số', width: 18, isMoney: true },
  due: { header: 'Thực Thu', width: 18, isMoney: true },
  paid: { header: 'Đã thu', width: 18, isMoney: true },
  remaining: { header: 'Còn nợ', width: 18, isMoney: true },
  status: { header: 'Trạng thái', width: 20 }
};

const EXCEL_DEFAULT_COLUMNS = ['date', 'orderCode', 'customer', 'company', 'mst', 'employee', 'product', 'sales', 'due', 'paid', 'remaining'];

function tinhTrangThaiDonExcel({ sales, due, paid, remaining }) {
  if (due <= 0 && paid <= 0 && sales <= 0) return 'Không phát sinh';
  if (due <= 0 && paid <= 0 && sales > 0) return 'Chưa nhập Thực Thu';
  if (due <= 0 && paid > 0) return 'Thiếu Thực Thu';
  if (due > 0 && remaining <= 0) return 'Đã thanh toán';
  if (due > 0 && paid > 0 && remaining > 0) return 'Thanh toán 1 phần';
  return 'Chưa thanh toán';
}

function khopBoLocThanhToanExcel(paymentFilter, { due, paid, remaining }) {
  if (paymentFilter === 'remaining') return remaining > 0;
  if (paymentFilter === 'unpaid') return due > 0 && paid <= 0;
  if (paymentFilter === 'paid') return due > 0 && remaining <= 0;
  if (paymentFilter === 'missing_due') return due <= 0;
  return true;
}

router.get('/khach-hang/export', async (req, res) => {
  let boDemDon;
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const customerName = await resolveCustomerName(req.query.customerId);
    if (!customerName) throw requestError('Vui lòng chọn khách hàng cần xuất.');
    const namBaoCao = validYear(req.query.year);
    const tuNgay = String(req.query.fromDate || '').trim();
    const denNgay = String(req.query.toDate || '').trim();
    const thangYeuCau = String(req.query.month || '').trim();
    const paymentFilterRaw = String(req.query.paymentFilter || 'all').trim();
    const paymentFilter = ['all', 'remaining', 'unpaid', 'paid', 'missing_due'].includes(paymentFilterRaw) ? paymentFilterRaw : 'all';
    const includeDeductions = req.query.includeDeductions !== '0';
    const includeSummary = req.query.includeSummary !== '0';
    const requestedCols = String(req.query.columns || '')
      .split(',')
      .map(c => c.trim())
      .filter(c => Object.prototype.hasOwnProperty.call(EXCEL_COLUMNS_DEF, c));
    const selectedColumns = requestedCols.length ? [...new Set(requestedCols)] : EXCEL_DEFAULT_COLUMNS;

    let thangBaoCao = 0;
    let range;
    if (!tuNgay && !denNgay && thangYeuCau) {
      thangBaoCao = Number(thangYeuCau);
      if (!Number.isInteger(thangBaoCao) || thangBaoCao < 1 || thangBaoCao > 12 || String(thangBaoCao) !== thangYeuCau) {
        throw requestError('Tháng xuất Excel không hợp lệ.');
      }
      range = { [ORDER_DATE]: { $gte: new Date(Date.UTC(namBaoCao, thangBaoCao - 1, 1)), $lt: new Date(Date.UTC(namBaoCao, thangBaoCao, 1)) } };
    } else {
      range = reportOrderRange(req.query);
    }
    const boLocDon = {
      ...orderMatch(employeeName, customerName),
      ...range
    };
    const dinhDangNgayBaoCao = ngay => ngay ? ngay.split('-').reverse().join('/') : 'Không giới hạn';
    const moTaThoiGian = thangBaoCao
      ? `Tháng ${String(thangBaoCao).padStart(2, '0')}/${namBaoCao}`
      : (tuNgay || denNgay)
        ? `${dinhDangNgayBaoCao(tuNgay)} - ${dinhDangNgayBaoCao(denNgay)}`
        : `Năm ${namBaoCao}`;
    const moTaBoLoc = {
      all: 'Tất cả đơn hàng',
      remaining: 'Chỉ các đơn còn nợ (> 0)',
      unpaid: 'Chỉ các đơn chưa thanh toán hoàn toàn',
      paid: 'Chỉ các đơn đã thanh toán',
      missing_due: 'Chỉ các đơn chưa nhập / thiếu Thực Thu'
    }[paymentFilter];

    const danhSachKhauTru = includeDeductions
      ? await KhauTruCongNoKhach.find(khauTruFilter(employeeName, customerName, range))
          .select('ngayPhatSinh loai chieuDieuChinh soTien ghiChu maPhieuGop')
          .sort({ ngayPhatSinhDate: 1, _id: 1 })
          .limit(500)
          .lean()
      : [];
    const tongKhauTru = danhSachKhauTru
      .filter(item => item.chieuDieuChinh !== 'chi_tra_khach')
      .reduce((s, item) => s + (Number(item.soTien) || 0), 0);
    const tongChiTraKhach = danhSachKhauTru
      .filter(item => item.chieuDieuChinh === 'chi_tra_khach')
      .reduce((s, item) => s + (Number(item.soTien) || 0), 0);

    const truongXuat = {
      'Mã Đơn Hàng': 1, [ORDER_DATE]: 1, 'Ngày Đăng Ký': 1, 'Tên Khách Hàng': 1, 'Tên Công Ty ': 1, 'Tên Công Ty': 1,
      MST: 1, 'Nhân Viên Đăng Ký': 1, 'Gói ': 1, 'Loại Sản Phẩm': 1, 'Thành Tiền': 1, 'Thực Thu': 1, 'KH Thanh Toán': 1,
      ...(hoTroNhieuSanPham ? { chiTietSanPham: 1 } : {})
    };
    const sachExcel = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: res, useStyles: true, useSharedStrings: false });
    const bangPhatSinh = sachExcel.addWorksheet('Khoan phat sinh');
    const dinhDangBang = (bang, tieuDe, doRong, cotTien = []) => {
      bang.columns = tieuDe.map((tieuDeCot, viTri) => ({ header: tieuDeCot, width: doRong[viTri] }));
      bang.views = [{ state: 'frozen', ySplit: 1 }];
      bang.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      bang.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF147D70' } };
      cotTien.forEach(viTri => { bang.getColumn(viTri).numFmt = '#,##0 "đ"'; });
    };
    const moneyColIndices = selectedColumns
      .map((colKey, idx) => (EXCEL_COLUMNS_DEF[colKey].isMoney ? idx + 1 : 0))
      .filter(Boolean);
    dinhDangBang(
      bangPhatSinh,
      selectedColumns.map(colKey => EXCEL_COLUMNS_DEF[colKey].header),
      selectedColumns.map(colKey => EXCEL_COLUMNS_DEF[colKey].width),
      moneyColIndices
    );

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const tenTep = customerName.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').replace(/[^a-zA-Z0-9-]+/g, '-').replace(/^-|-$/g, '') || 'KhachHang';
    const tenPhamVi = thangBaoCao
      ? `${namBaoCao}-${String(thangBaoCao).padStart(2, '0')}`
      : `${(tuNgay || `${namBaoCao}-01-01`).replace(/-/g, '')}-${(denNgay || `${namBaoCao}-12-31`).replace(/-/g, '')}`;
    res.setHeader('Content-Disposition', `attachment; filename="HoSoKhachHang-${tenTep}-${tenPhamVi}.xlsx"`);
    res.setHeader('Cache-Control', 'no-store');
    res.flushHeaders();

    let filteredCount = 0;
    let filteredSales = 0;
    let filteredDebt = 0;
    let filteredPaid = 0;

    boDemDon = Order.find(boLocDon).select(truongXuat).sort({ [ORDER_DATE]: 1, _id: 1 }).lean().cursor();
    try {
      for await (const don of boDemDon) {
        if (res.destroyed) break;
        const { sales, due: thucThu, paid: daThu } = soLieuKhach(don);
        const remaining = thucThu - daThu;
        if (!khopBoLocThanhToanExcel(paymentFilter, { due: thucThu, paid: daThu, remaining })) {
          continue;
        }
        filteredCount += 1;
        filteredSales += sales;
        filteredDebt += thucThu;
        filteredPaid += daThu;

        const rowValuesByKey = {
          date: don['Ngày Đăng Ký'] || don[ORDER_DATE] || '',
          orderCode: don['Mã Đơn Hàng'] || '',
          customer: don['Tên Khách Hàng'] || '',
          company: don['Tên Công Ty '] || don['Tên Công Ty'] || '',
          mst: String(don.MST || ''),
          employee: don[EMPLOYEE_NAME] || '',
          product: hoTroNhieuSanPham && Array.isArray(don.chiTietSanPham)
            ? don.chiTietSanPham.filter(dong => TRANG_THAI_KICH_HOAT.test(dong.trangThai)).map(dong => dong.tenSanPham).join(', ')
            : don['Gói '] || don['Loại Sản Phẩm'] || '',
          sales,
          due: thucThu,
          paid: daThu,
          remaining,
          status: tinhTrangThaiDonExcel({ sales, due: thucThu, paid: daThu, remaining })
        };
        bangPhatSinh.addRow(selectedColumns.map(colKey => rowValuesByKey[colKey])).commit();
      }
    } finally {
      const conTroDon = boDemDon;
      boDemDon = null;
      await conTroDon.close();
    }
    if (!res.destroyed) {
      bangPhatSinh.commit();
      if (includeSummary) {
        const bangKhachHang = sachExcel.addWorksheet('Khach dang ky');
        bangKhachHang.columns = [{ width: 36 }, { width: 32 }];
        bangKhachHang.views = [{ state: 'frozen', ySplit: 5 }];
        const dongTieuDe = bangKhachHang.addRow([`TỔNG KẾT KHÁCH HÀNG - ${moTaThoiGian}`]);
        dongTieuDe.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
        dongTieuDe.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF147D70' } };
        dongTieuDe.commit();
        bangKhachHang.addRow(['Khách hàng', customerName]).commit();
        bangKhachHang.addRow(['Thời gian', moTaThoiGian]).commit();
        bangKhachHang.addRow(['Điều kiện lọc', moTaBoLoc]).commit();
        const dongTieuDeCot = bangKhachHang.addRow(['Chỉ tiêu', 'Giá trị']);
        dongTieuDeCot.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        dongTieuDeCot.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF147D70' } };
        dongTieuDeCot.commit();
        const tongConLai = filteredDebt - filteredPaid - (includeDeductions ? tongKhauTru : 0) + (includeDeductions ? tongChiTraKhach : 0);
        [
          ['Tổng số đơn (theo bộ lọc)', filteredCount, '#,##0'],
          ['Tổng Doanh Số', filteredSales, '#,##0 "đ"'],
          ['Tổng Thực Thu', filteredDebt, '#,##0 "đ"'],
          ['Tổng Đã Thanh Toán', filteredPaid, '#,##0 "đ"'],
          ...(includeDeductions ? [
            ['Khấu trừ / Phí khác đã duyệt', tongKhauTru, '#,##0 "đ"'],
            ['Đã chi trả HH / Hoàn tiền', tongChiTraKhach, '#,##0 "đ"']
          ] : []),
          ['Còn phải thanh toán', tongConLai, '#,##0 "đ"']
        ].forEach(([chiTieu, giaTri, dinhDang]) => {
          const dong = bangKhachHang.addRow([chiTieu, giaTri]);
          dong.getCell(2).numFmt = dinhDang;
          dong.commit();
        });
        bangKhachHang.commit();
      }
      if (includeDeductions && danhSachKhauTru.length) {
        const bangKhauTru = sachExcel.addWorksheet('Khau tru phi khac');
        dinhDangBang(bangKhauTru, ['Ngày phát sinh', 'Chiều điều chỉnh', 'Loại', 'Số tiền', 'Ghi chú', 'Mã UNC gộp'], [16, 28, 26, 18, 36, 20], [4]);
        danhSachKhauTru.forEach(kt => {
          const chieuLabel = kt.chieuDieuChinh === 'chi_tra_khach'
            ? 'Công ty chi trả HH / Hoàn tiền (+)'
            : 'Khấu trừ giảm nợ (-)';
          bangKhauTru.addRow([kt.ngayPhatSinh || '', chieuLabel, kt.loai || '', kt.soTien || 0, kt.ghiChu || '', kt.maPhieuGop || '']).commit();
        });
        bangKhauTru.commit();
      }
      await sachExcel.commit();
    }
  } catch (error) {
    if (boDemDon) {
      try {
        await boDemDon.close();
      } catch (closeError) {
        console.error('Không thể đóng con trỏ xuất Excel công nợ khách hàng:', closeError);
      }
    }
    if (res.headersSent) {
      console.error('Không thể xuất Excel công nợ khách hàng:', error);
      res.destroy(error);
      return;
    }
    sendRouteError(res, error, 'Không thể xuất Excel công nợ khách hàng');
  }
});

router.get('/khach-hang/detail', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const customerName = await resolveCustomerName(req.query.customerId);
    if (!customerName) return res.status(400).json({ success: false, message: 'Vui lòng chọn khách hàng.' });
    const range = reportOrderRange(req.query);
    const { page, limit } = pageParams(req.query);
    const match = orderMatch(employeeName, customerName);
    const year = validYear(req.query.year);
    const [summary, total, orders, hoSoKhach, deductions, danhSachKhoaSo] = await Promise.all([
      aggregateOrderSummary(match, range, employeeName, customerName),
      Order.countDocuments({ ...match, ...range }).maxTimeMS(15000),
      Order.find({ ...match, ...range }).select({
        'Mã Đơn Hàng': 1, registeredAtDate: 1, 'Ngày Đăng Ký': 1, 'Gói ': 1, 'Loại Sản Phẩm': 1,
        'Tên Công Ty ': 1, 'Tên Công Ty': 1, 'Thành Tiền': 1, 'Thực Thu': 1, 'KH Thanh Toán': 1, 'TÌNH TRẠNG': 1,
        MST: 1, 'Nhân Viên Đăng Ký': 1, 'Tên Khách Hàng': 1,
        ...(hoTroNhieuSanPham ? { chiTietSanPham: 1 } : {})
      }).sort({ [ORDER_DATE]: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Customer.findOne({ name: customerName, isActive: { $ne: false } }).select('company mst').lean(),
      KhauTruCongNoKhach.find({
        tenKhachHang: customerName,
        ...(employeeName ? { nhanVienPhuTrach: employeeName } : {}),
        ...(dieuKienThoiGianKhauTru(range) || {})
      })
        .select('loai chieuDieuChinh soTien ngayPhatSinh kyApDung ghiChu maPhieuGop trangThai nguoiGui nguoiDuyet lyDoTuChoi tep.ten createdAt')
        .sort({ ngayPhatSinhDate: -1, createdAt: -1 })
        .limit(50)
        .lean(),
      KhoaSoCongNoKhach.find({ tenKhachHang: customerName }).sort({ nam: -1 }).lean()
    ]);
    const khoaSo = danhSachKhoaSo.find(k => k.nam === year) || null;
    const orderIds = orders.map(order => order._id);
    const TRUONG_LICH_SU_DON_CU = ['Thực Thu', 'KH Thanh Toán', 'Ngày KH thanh toán'];
    const LA_TRUONG_THUC_THU_SAN_PHAM = /^chiTietSanPham\.([^.]+)\.phaiThuKhach$/;
    const LA_TRUONG_DA_THU_SAN_PHAM = /^chiTietSanPham\.([^.]+)\.thanhToanKhach$/;
    const histories = orderIds.length ? await OrderHistory.find({
      orderId: { $in: orderIds },
      'changes.field': { $in: [...TRUONG_LICH_SU_DON_CU, LA_TRUONG_THUC_THU_SAN_PHAM, LA_TRUONG_DA_THU_SAN_PHAM] }
    }).select('orderId changedAt changedBy changes').sort({ changedAt: -1 }).limit(500).lean() : [];
    const paymentHistoryByOrder = new Map();
    histories.forEach(history => {
      const entries = (history.changes || [])
        .filter(change => {
          const f = String(change.field || '');
          return TRUONG_LICH_SU_DON_CU.includes(f) || LA_TRUONG_THUC_THU_SAN_PHAM.test(f) || LA_TRUONG_DA_THU_SAN_PHAM.test(f);
        })
        .map(change => ({ date: history.changedAt, by: history.changedBy, field: change.field, from: change.from, to: change.to }));
      if (!entries.length) return;
      const key = String(history.orderId);
      paymentHistoryByOrder.set(key, [...(paymentHistoryByOrder.get(key) || []), ...entries]);
    });
    const result = orders.map(order => {
      const { sales, due, paid } = soLieuKhach(order);
      const laDonNhieuSanPham = Boolean(hoTroNhieuSanPham && Array.isArray(order.chiTietSanPham));
      const chiTiet = laDonNhieuSanPham ? order.chiTietSanPham.filter(dong => TRANG_THAI_KICH_HOAT.test(dong.trangThai)) : null;
      const lichSuDon = paymentHistoryByOrder.get(String(order._id)) || [];
      let paymentHistory;
      if (laDonNhieuSanPham) {
        const tenSanPhamTheoMa = new Map(order.chiTietSanPham.map(dong => [String(dong?.maDong || ''), String(dong?.tenSanPham || '')]));
        const lichSuSuaChiTiet = lichSuDon
          .filter(muc => {
            const f = String(muc.field || '');
            return LA_TRUONG_THUC_THU_SAN_PHAM.test(f) || LA_TRUONG_DA_THU_SAN_PHAM.test(f);
          })
          .map(muc => {
            const f = String(muc.field || '');
            const matchThucThu = f.match(LA_TRUONG_THUC_THU_SAN_PHAM);
            if (matchThucThu) {
              const tenSanPham = tenSanPhamTheoMa.get(matchThucThu[1] || '');
              return { ...muc, field: tenSanPham ? `Thực Thu (${tenSanPham})` : 'Thực Thu' };
            }
            const matchDaThu = f.match(LA_TRUONG_DA_THU_SAN_PHAM);
            const tenSanPham = tenSanPhamTheoMa.get(matchDaThu?.[1] || '');
            return { ...muc, field: tenSanPham ? `Đã Thu (${tenSanPham})` : 'Đã Thu' };
          });
        const lichSuThanhToan = chiTiet.flatMap(dong => (dong.thanhToanKhach || []).map(lan => ({
          date: lan.ngay, by: '', field: 'KH Thanh Toán', from: '', to: lan.soTien
        })));
        paymentHistory = [...lichSuSuaChiTiet, ...lichSuThanhToan].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
      } else {
        paymentHistory = lichSuDon.filter(muc => TRUONG_LICH_SU_DON_CU.includes(muc.field));
      }
      return {
        id: order._id,
        orderCode: order['Mã Đơn Hàng'] || '',
        date: order['Ngày Đăng Ký'] || order[ORDER_DATE] || null,
        product: chiTiet ? chiTiet.map(dong => dong.tenSanPham).join(', ') : order['Gói '] || order['Loại Sản Phẩm'] || '',
        laDonNhieuSanPham,
        sales,
        customerPrice: due,
        paid,
        remaining: due - paid,
        status: order['TÌNH TRẠNG'] || '',
        company: order['Tên Công Ty '] || order['Tên Công Ty'] || '',
        mst: order.MST || '',
        employee: order[EMPLOYEE_NAME] || '',
        paymentHistory
      };
    });
    res.json({ success: true, data: {
      customer: {
        name: customerName,
        company: hoSoKhach?.company || result.find(order => order.company)?.company || '',
        mst: hoSoKhach?.mst || result.find(order => order.mst)?.mst || '',
        employee: result.find(order => order.employee)?.employee || ''
      },
      summary,
      orders: result,
      deductions,
      year,
      khoaSo,
      danhSachKhoaSo,
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    } });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tải chi tiết công nợ khách hàng');
  }
});

router.post('/khach-hang/khoa-so', async (req, res) => {
  try {
    if (!req.debtAccess?.isAdmin) {
      throw requestError('Chỉ Admin mới có quyền khóa sổ công nợ khách hàng.', 403);
    }
    const customerName = await resolveCustomerName(req.body?.customerId || req.body?.customerName);
    if (!customerName) throw requestError('Vui lòng chọn khách hàng.');
    const year = validYear(req.body?.year);
    const chuyenNoNamSauBang0 = req.body?.chuyenNoNamSauBang0 !== false;
    const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 500);
    const monthly = await orderMonthlyData(orderMatch('', customerName), year, '', customerName);
    const soDuChotNam = Number(monthly?.totals?.remaining || 0);
    const nguoiKhoa = String(req.auth?.username || 'Admin').trim();

    const doc = await KhoaSoCongNoKhach.findOneAndUpdate(
      { tenKhachHang: customerName, nam: year },
      {
        $set: {
          chuyenNoNamSauBang0,
          soDuChotNam,
          ghiChu,
          nguoiKhoa,
          ngayKhoa: new Date()
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();
    res.json({ success: true, data: doc });
  } catch (error) {
    sendRouteError(res, error, 'Không thể khóa sổ công nợ khách hàng');
  }
});

router.delete('/khach-hang/khoa-so', async (req, res) => {
  try {
    if (!req.debtAccess?.isAdmin) {
      throw requestError('Chỉ Admin mới có quyền mở khóa sổ công nợ khách hàng.', 403);
    }
    const customerName = await resolveCustomerName(req.query?.customerId || req.query?.customerName || req.body?.customerId || req.body?.customerName);
    if (!customerName) throw requestError('Vui lòng chọn khách hàng.');
    const year = validYear(req.query?.year || req.body?.year);
    await KhoaSoCongNoKhach.deleteOne({ tenKhachHang: customerName, nam: year });
    res.json({ success: true });
  } catch (error) {
    sendRouteError(res, error, 'Không thể mở khóa sổ công nợ khách hàng');
  }
});

router.get('/nhan-vien/options', async (req, res) => {
  try {
    const employeeName = await scopedEmployee(req, req.query.employeeId);
    const employeeRecords = employeeName
      ? [{ _id: req.debtAccess.employeeId, name: employeeName }]
      : await Employee.find({ isActive: { $ne: false } }).select('name').sort({ name: 1 }).limit(500).lean();
    const employees = employeeRecords.map(item => ({ id: String(item._id), name: item.name }));
    res.json({ success: true, data: { employees } });
  } catch (error) {
    sendRouteError(res, error, 'Không thể tải bộ lọc công nợ nhân viên');
  }
});

require('./employee-settlement')(router, { Order, EmployeePayment, scopedEmployee, requestError, sendRouteError, dateExpression, validYear, pageParams, ORDER_DATE, EMPLOYEE_NAME, ACTIVE_ORDER, hoTroNhieuSanPham, dieuKienDonKhach });

module.exports = router;
