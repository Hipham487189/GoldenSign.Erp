const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chinhSachApi, layRegistry } = require('../services/permissionRegistry');
require('../models/UncTamUngNhanVien');
const registerEmployeeSettlement = require('../routes/employee-settlement');

async function kiemTraPhanQuyen() {
  assert.deepEqual(chinhSachApi('/api/unc-tam-ung-nhan-vien', 'GET'), { taiNguyen: 'internalFinance', thaoTac: 'view' });
  assert.deepEqual(chinhSachApi('/api/unc-tam-ung-nhan-vien', 'POST'), { taiNguyen: 'internalFinance', thaoTac: 'create' });
  assert.deepEqual(chinhSachApi('/api/unc-tam-ung-nhan-vien/abc/duyet', 'PATCH'), { taiNguyen: 'internalFinance', thaoTac: 'edit' });
  assert.deepEqual(chinhSachApi('/api/unc-tam-ung-nhan-vien/abc', 'DELETE'), { taiNguyen: 'internalFinance', thaoTac: 'delete' });
  const registry = layRegistry();
  assert.equal(registry.unconfigured.models.some(m => m.model === 'UncTamUngNhanVien'), false);
}

async function kiemTraRouteUncTamUng() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'routes', 'unc-tam-ung-nhan-vien.js'), 'utf8');
  const handlers = {};
  const router = {
    get(url, ...fns) { handlers[`GET ${url}`] = fns.at(-1); },
    post(url, ...fns) { handlers[`POST ${url}`] = fns.at(-1); },
    patch(url, ...fns) { handlers[`PATCH ${url}`] = fns.at(-1); },
    delete(url, ...fns) { handlers[`DELETE ${url}`] = fns.at(-1); }
  };

  const docs = [
    {
      _id: '507f1f77bcf86cd799439011',
      employee: 'Nguyễn Văn A',
      employeeKey: 'NGUYỄN VĂN A',
      amount: 1500000,
      paymentDate: '2026-12-03',
      paymentPeriod: '2026-12',
      imageData: 'gridfs:123',
      imageName: 'tamung.png',
      trangThai: 'Chờ Duyệt',
      createdAt: new Date('2026-12-03T01:00:00Z')
    }
  ];
  let createdDoc = null;
  let lastFilter = null;
  let updatedArgs = null;

  const UncTamUngNhanVien = {
    countDocuments: async filter => {
      if (filter?.trangThai === 'Chờ Duyệt') return docs.filter(d => d.trangThai === 'Chờ Duyệt').length;
      return docs.length;
    },
    find: filter => {
      lastFilter = filter;
      return {
        select: () => ({
          sort: () => ({
            skip: () => ({
              limit: () => ({ lean: async () => docs.map(d => ({ ...d })) })
            })
          })
        })
      };
    },
    distinct: async () => ['Nguyễn Văn A'],
    create: async payload => {
      createdDoc = { _id: '507f1f77bcf86cd799439012', ...payload };
      return createdDoc;
    },
    findById: () => ({
      select: () => ({ lean: async () => ({ imageData: 'gridfs:123', imageName: 'tamung.png' }) })
    }),
    findByIdAndUpdate: (id, update) => {
      updatedArgs = { id, update };
      return {
        select: () => ({
          lean: async () => ({ _id: id, employee: 'Nguyễn Văn A', employeeKey: 'NGUYỄN VĂN A', amount: 1500000, paymentPeriod: '2026-12', ...update.$set })
        })
      };
    },
    findByIdAndDelete: id => ({
      select: () => ({ lean: async () => ({ _id: id }) })
    })
  };

  const context = {
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name === 'mongoose') return { Types: { ObjectId: { isValid: id => /^[a-f\d]{24}$/i.test(String(id)) } } };
      if (name === '../models/UncTamUngNhanVien') return UncTamUngNhanVien;
      if (name === '../middleware/auth') return { requirePermission: () => () => {}, requireAdmin: () => {} };
      if (name === '../services/fileStorageService') {
        return {
          luuTepNang: async ({ fileName }) => `gridfs:${fileName}`,
          docTepNang: async () => ({ dataUrl: 'data:image/png;base64,AAA', fileName: 'tamung.png' }),
          laThamChieuTep: val => String(val).startsWith('gridfs:')
        };
      }
      if (name === '../services/chiTietDonHang') return require('../services/chiTietDonHang');
      return {};
    },
    module: { exports: {} },
    console
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'routes/unc-tam-ung-nhan-vien.js' });

  const call = async (key, req = {}) => {
    let body;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(data) { body = data; return this; }
    };
    await handlers[key](req, res);
    return { status: res.statusCode, body };
  };

  // GET /
  const listRes = await call('GET /', { query: { status: 'Chờ Duyệt', employee: 'Nguyễn Văn A', paymentPeriod: '2026-12' } });
  assert.equal(listRes.status, 200);
  assert.equal(lastFilter.employeeKey, 'NGUYỄN VĂN A');
  assert.equal(lastFilter.paymentPeriod, '2026-12');
  assert.equal(listRes.body.data.items[0].hasImage, true);
  assert.equal('imageData' in listRes.body.data.items[0], false);

  // POST / validation & creation
  const badPost = await call('POST /', { body: { employee: 'Nguyễn Văn A', amount: -10, paymentDate: '2026-12-03' } });
  assert.equal(badPost.status, 400);

  const bigPost = await call('POST /', { body: { employee: 'Nguyễn Văn A', amount: 500000, paymentDate: '2026-12-03', imageData: 'x'.repeat(8 * 1024 * 1024 + 1) } });
  assert.equal(bigPost.status, 400);

  const okPost = await call('POST /', {
    body: {
      employee: 'Nguyễn Văn A',
      amount: 500000,
      paymentDate: '2026-12-03',
      imageData: 'data:image/png;base64,AAA',
      imageName: 'unc.png'
    },
    auth: { username: 'ketoan' }
  });
  assert.equal(okPost.status, 201);
  assert.equal(createdDoc.employeeKey, 'NGUYỄN VĂN A');
  assert.equal(createdDoc.paymentPeriod, '2026-12');
  assert.equal(createdDoc.trangThai, 'Chờ Duyệt');

  // GET /:id/image
  const imgRes = await call('GET /:id/image', { params: { id: '507f1f77bcf86cd799439011' } });
  assert.equal(imgRes.status, 200);
  assert.equal(imgRes.body.data.imageData, 'data:image/png;base64,AAA');

  // PATCH /:id/duyet
  const approveRes = await call('PATCH /:id/duyet', {
    params: { id: '507f1f77bcf86cd799439011' },
    body: { trangThai: 'Đã Duyệt' },
    auth: { username: 'admin' }
  });
  assert.equal(approveRes.status, 200);
  assert.equal(updatedArgs.update.$set.trangThai, 'Đã Duyệt');

  // DELETE /:id
  const delRes = await call('DELETE /:id', { params: { id: '507f1f77bcf86cd799439011' } });
  assert.equal(delRes.status, 200);
}

async function kiemTraCongVaoCongNoVaLuong() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'routes', 'employee-settlement.js'), 'utf8');
  const routes = {};
  const router = {
    get(url, handler) { routes[`GET ${url}`] = handler; },
    put(url, handler) { routes[`PUT ${url}`] = handler; },
    delete(url, handler) { routes[`DELETE ${url}`] = handler; }
  };

  const emptyAgg = () => ({ option: async () => [] });
  const emptyFind = () => ({ lean: async () => [] });

  let uncAggregateCall = 0;
  const UncTamUngNhanVien = {
    aggregate: pipeline => {
      uncAggregateCall += 1;
      const match = pipeline[0]?.$match || {};
      assert.equal(match.trangThai, 'Đã Duyệt');
      return {
        option: async () => {
          // loadSeries group by $paymentPeriod; tinhBangLuongThang group by $employeeKey
          if (pipeline[1]?.$group?._id === '$paymentPeriod') {
            return [{ _id: '2026-12', amount: 2000000, count: 2 }];
          }
          return [{ _id: 'NGUYỄN VĂN A', amount: 2000000, count: 2 }];
        }
      };
    }
  };

  const Order = { aggregate: emptyAgg };
  const EmployeePayment = { aggregate: emptyAgg };
  const EmployeePayable = { find: () => ({ lean: async () => [{ employeeKey: 'NGUYỄN VĂN A', year: 2026, month: 12, salary: 10000000, advance: 500000, dossierFee: 0, otherFee: 0, deliveryFee: 0 }] }) };
  const EmployeeDebtCharge = { find: emptyFind };
  const EmployeeOpeningAdjustment = { find: emptyFind };
  const ThietLapLuongNhanVien = { find: emptyFind };
  const ExpenseRate = { find: () => ({ select: () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }) }) };
  const Employee = {
    countDocuments: async () => 1,
    find: () => ({
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({ lean: async () => [{ _id: 'e1', name: 'Nguyễn Văn A', department: 'KD', phone: '090' }] })
          })
        })
      })
    })
  };
  const ChuyenPhatNhanh = { aggregate: emptyAgg };
  const BangLuongNhanVien = { find: () => ({ lean: async () => [{ employeeKey: 'NGUYỄN VĂN A', year: 2026, month: 12, luongCung: 10000000, phiHoSo: 0, dienThoai: 0, tamUng: 500000 }] }) };

  const context = {
    require(name) {
      if (name === '../models/EmployeePayable') return EmployeePayable;
      if (name === '../models/EmployeeDebtCharge') return EmployeeDebtCharge;
      if (name === '../models/EmployeeOpeningAdjustment') return EmployeeOpeningAdjustment;
      if (name === '../models/ThietLapLuongNhanVien') return ThietLapLuongNhanVien;
      if (name === '../models/ExpenseRate') return ExpenseRate;
      if (name === '../models/Employee') return Employee;
      if (name === '../models/ChuyenPhatNhanh') return ChuyenPhatNhanh;
      if (name === '../models/BangLuongNhanVien') return BangLuongNhanVien;
      if (name === '../models/UncTamUngNhanVien') return UncTamUngNhanVien;
      if (name === 'exceljs') return {};
      if (name === '../services/chuyenPhatNhanhSheetSync') return require('../services/chuyenPhatNhanhSheetSync');
      if (name === '../services/tongHopChiTietDonHang') return require('../services/tongHopChiTietDonHang');
      if (name === '../services/nhatKyCongCu') return { ghiSauCapNhat: async () => {} };
      return {};
    },
    module: { exports: {} },
    console
  };
  vm.createContext(context);
  vm.runInContext(source, context, { filename: 'routes/employee-settlement.js' });

  context.module.exports(router, {
    Order,
    EmployeePayment,
    scopedEmployee: async () => 'Nguyễn Văn A',
    requestError: (m, s = 400) => Object.assign(new Error(m), { status: s }),
    sendRouteError: (res, err) => res.status(err.status || 500).json({ success: false, message: err.message }),
    dateExpression: () => null,
    validYear: y => Number(y),
    pageParams: () => ({ page: 1, limit: 50 }),
    ORDER_DATE: 'registeredAtDate',
    EMPLOYEE_NAME: 'Nhân Viên Đăng Ký',
    ACTIVE_ORDER: { 'TÌNH TRẠNG': /kích hoạt/i },
    hoTroNhieuSanPham: true,
    dieuKienDonKhach: () => ({})
  });

  // 1. Công nợ nhân viên (/nhan-vien/settlement)
  let settlementBody;
  await routes['GET /nhan-vien/settlement']({
    query: { employeeId: 'Nguyễn Văn A', year: '2026', month: '12' },
    debtAccess: { isAdmin: true }
  }, { status() { return this; }, json(b) { settlementBody = b; return this; } });

  const thang12 = settlementBody.data.months[11];
  assert.equal(thang12.manualAdvance, 500000);
  assert.equal(thang12.uncAdvance, 2000000);
  assert.equal(thang12.uncAdvanceCount, 2);
  assert.equal(thang12.advance, 2500000);
  assert.equal(thang12.payable, 10000000 - 2500000);

  // 2. Quản lý lương (/nhan-vien/quan-ly-luong)
  let luongBody;
  await routes['GET /nhan-vien/quan-ly-luong']({
    query: { year: '2026', month: '12' },
    debtAccess: { isAdmin: true }
  }, { status() { return this; }, json(b) { luongBody = b; return this; } });

  const rowLuong = luongBody.data.items[0];
  assert.equal(rowLuong.tamUngThuCong, 500000);
  assert.equal(rowLuong.tamUngUnc, 2000000);
  assert.equal(rowLuong.soPhieuTamUngUnc, 2);
  assert.equal(rowLuong.tamUng, 2500000);
  assert.equal(rowLuong.conLai, 10000000 - 2500000);
  assert.equal(uncAggregateCall, 2);
}

function kiemTraKetNoiGiaoDien() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
  const utunvJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'unc-tam-ung-nhan-vien.js'), 'utf8');
  const untpJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'unc-ncc-tra-phi.js'), 'utf8');
  const uncMgmtJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'unc-management.js'), 'utf8');
  const qllJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'quan-ly-luong.js'), 'utf8');
  const edbJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'employee-debts.js'), 'utf8');

  assert.match(html, /public\/js\/unc-tam-ung-nhan-vien\.js/);
  assert.match(html, /setSupplierPaymentType\('tam-ung-nv'\)|isTamUngNv = type === 'tam-ung-nv'/);
  assert.match(html, /window\.UncTamUngNhanVien\?\.ensureFormInModal/);
  assert.match(utunvJs, /paymentTamUngNvTypeButton/);
  assert.match(utunvJs, /\/api\/unc-tam-ung-nhan-vien/);
  assert.match(utunvJs, /\/unc\/doc-ai/);
  assert.match(untpJs, /data-unc-subtab="tam-ung-nv"/);
  assert.match(uncMgmtJs, /data-unc-subtab="tam-ung-nv"/);
  assert.match(qllJs, /tamUngThuCong/);
  assert.match(qllJs, /tamUngUnc/);
  assert.match(edbJs, /manualAdvance/);
  assert.match(edbJs, /uncAdvance/);
}

Promise.all([kiemTraPhanQuyen(), kiemTraRouteUncTamUng(), kiemTraCongVaoCongNoVaLuong()])
  .then(() => {
    kiemTraKetNoiGiaoDien();
    console.log('Đạt: Up/Duyệt UNC Tạm Ứng Nhân Viên và tự động cộng vào Quản Lý Lương & Công Nợ Nhân Viên (mô phỏng).');
  })
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
