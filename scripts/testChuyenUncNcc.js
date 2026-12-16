const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const mongoose = require('mongoose');
const {
  chuanHoaNcc,
  laNccDuocChuyen,
  tachMaPhieuGoc,
  taoDieuKienDaChuyenNcc,
  tinhPhanBoChuyenNcc
} = require('../services/chuyenUncNcc');
const taoRouterUncNhieuSanPham = require('../routes/unc-nhieu-san-pham');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

function extractBlock(startMarker, endMarker = '\n});') {
  const start = serverSource.indexOf(startMarker);
  const end = serverSource.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, `Không tìm thấy block: ${startMarker}`);
  return serverSource.slice(start, end + endMarker.length);
}

function testServiceHelpers() {
  assert.equal(chuanHoaNcc('Easy-Invoice Hương'), 'EASYINVOICEHUONG');
  assert.equal(laNccDuocChuyen('nex'), true);
  assert.equal(laNccDuocChuyen('NCC_LA'), false);
  assert.equal(tachMaPhieuGoc('p1::NEX'), 'p1');
  assert.equal(tachMaPhieuGoc('cu'), 'cu');

  const cond = taoDieuKienDaChuyenNcc('64a000000000000000000001', 'p1.test');
  assert.equal(cond.sourceOrderId, '64a000000000000000000001');
  assert.equal(cond.$or[0].sourceUncId, 'p1.test');
  assert.equal(cond.$or[1].sourceUncId.test('p1.test::NEX'), true);
  assert.equal(cond.$or[1].sourceUncId.test('p1Xtest::NEX'), false);

  // 1. Đơn 1 sản phẩm (cũ)
  const donCu = tinhPhanBoChuyenNcc(
    { NCC: 'NEX' },
    { loai: 'cu', soTien: 1134000 }
  );
  assert.equal(donCu.coTheChuyen, true);
  assert.equal(donCu.nhieuNcc, false);
  assert.equal(donCu.tongChuyen, 1134000);
  assert.equal(donCu.chuaPhanBo, 0);
  assert.deepEqual(donCu.duDieuKien.map(x => [x.supplier, x.amount]), [['NEX', 1134000]]);

  // 2. Đơn nhiều sản phẩm cùng 1 NCC, có tiền chưa phân bổ -> chuyển toàn bộ phiếu
  const nhieuSpMotNcc = tinhPhanBoChuyenNcc(
    {
      NCC: '',
      chiTietSanPham: [
        { maDong: 'd1', ncc: 'NEX' },
        { maDong: 'd2', ncc: 'nex ' }
      ]
    },
    { loai: 'moi', maPhieu: 'p1', soTien: 1134000, phanBo: [{ maDong: 'd1', soTien: 800000 }] }
  );
  assert.equal(nhieuSpMotNcc.coTheChuyen, true);
  assert.equal(nhieuSpMotNcc.nhieuNcc, false);
  assert.equal(nhieuSpMotNcc.tongChuyen, 1134000);
  assert.equal(nhieuSpMotNcc.chuaPhanBo, 0);
  assert.equal(nhieuSpMotNcc.duDieuKien.length, 1);
  assert.equal(nhieuSpMotNcc.duDieuKien[0].amount, 1134000);

  // 3. Đơn nhiều sản phẩm nhiều NCC đủ điều kiện + còn tiền chưa phân bổ
  const nhieuNccDuDieuKien = tinhPhanBoChuyenNcc(
    {
      NCC: '',
      chiTietSanPham: [
        { maDong: 'd1', ncc: 'NEX' },
        { maDong: 'd2', ncc: 'FPT' },
        { maDong: 'd3', ncc: 'nex' }
      ]
    },
    {
      loai: 'moi',
      maPhieu: 'p2',
      soTien: 1200000,
      phanBo: [
        { maDong: 'd1', soTien: 400000 },
        { maDong: 'd2', soTien: 400000 },
        { maDong: 'd3', soTien: 200000 }
      ]
    }
  );
  assert.equal(nhieuNccDuDieuKien.coTheChuyen, true);
  assert.equal(nhieuNccDuDieuKien.nhieuNcc, true);
  assert.equal(nhieuNccDuDieuKien.tongChuyen, 1000000);
  assert.equal(nhieuNccDuDieuKien.chuaPhanBo, 200000);
  assert.deepEqual(
    nhieuNccDuDieuKien.duDieuKien.map(x => [x.nccChuan, x.amount]),
    [['NEX', 600000], ['FPT', 400000]]
  );

  // 4. Lẫn NCC được phép và NCC không được phép
  const lanNcc = tinhPhanBoChuyenNcc(
    {
      NCC: '',
      chiTietSanPham: [
        { maDong: 'd1', ncc: 'NEX' },
        { maDong: 'd2', ncc: 'NCC_NGOAI' }
      ]
    },
    {
      loai: 'moi',
      maPhieu: 'p3',
      soTien: 1000000,
      phanBo: [{ maDong: 'd1', soTien: 600000 }, { maDong: 'd2', soTien: 400000 }]
    }
  );
  assert.equal(lanNcc.coTheChuyen, true);
  assert.equal(lanNcc.nhieuNcc, true);
  assert.equal(lanNcc.tongChuyen, 600000);
  assert.equal(lanNcc.chuaPhanBo, 0);
  assert.deepEqual(lanNcc.duDieuKien.map(x => [x.supplier, x.amount]), [['NEX', 600000]]);
  assert.deepEqual(lanNcc.khongDuDieuKien.map(x => [x.supplier, x.amount]), [['NCC_NGOAI', 400000]]);

  // 5. Chỉ có NCC không được phép
  const khongDuDieuKien = tinhPhanBoChuyenNcc(
    { NCC: '', chiTietSanPham: [{ maDong: 'd1', ncc: 'NCC_NGOAI' }] },
    { loai: 'moi', maPhieu: 'p4', soTien: 500000, phanBo: [{ maDong: 'd1', soTien: 500000 }] }
  );
  assert.equal(khongDuDieuKien.coTheChuyen, false);
  assert.equal(khongDuDieuKien.duDieuKien.length, 0);
  assert.equal(khongDuDieuKien.khongDuDieuKien.length, 1);
}

async function testTransferHandler() {
  const block = extractBlock("app.post('/api/orders/unc/:id/chuyen-ncc'");
  const orderId1 = '64a000000000000000000011';
  const orderId2 = '64a000000000000000000012';
  const orderId3 = '64a000000000000000000013';

  const orders = {
    [orderId1]: {
      _id: orderId1,
      'Mã Đơn Hàng': 'DH1226-00234',
      NCC: '',
      'Nhân Viên Đăng Ký': 'Chị Ngọc',
      chiTietSanPham: [
        { maDong: 'd1', ncc: 'NEX' },
        { maDong: 'd2', ncc: 'NEX' }
      ],
      phieuUnc: [
        {
          maPhieu: 'p1',
          soTien: 1134000,
          ngay: '2026-12-14',
          kyThanhToan: '2026-12',
          trangThai: 'Đã Duyệt',
          tenNganHang: 'VCB',
          maGiaoDich: 'GD1',
          ghiChu: 'Test 1 NCC',
          phanBo: [{ maDong: 'd1', soTien: 900000 }]
        }
      ]
    },
    [orderId2]: {
      _id: orderId2,
      'Mã Đơn Hàng': 'DH1226-00235',
      NCC: '',
      'Nhân Viên Đăng Ký': 'Anh A',
      chiTietSanPham: [
        { maDong: 'd1', ncc: 'NEX' },
        { maDong: 'd2', ncc: 'FPT' },
        { maDong: 'd3', ncc: 'NCC_KHAC' }
      ],
      phieuUnc: [
        {
          maPhieu: 'p2',
          soTien: 1500000,
          ngay: '2026-12-15',
          kyThanhToan: '2026-12',
          trangThai: 'Đã Duyệt',
          phanBo: [
            { maDong: 'd1', soTien: 600000 },
            { maDong: 'd2', soTien: 400000 },
            { maDong: 'd3', soTien: 300000 }
          ]
        }
      ]
    },
    [orderId3]: {
      _id: orderId3,
      'Mã Đơn Hàng': 'DH1226-00236',
      NCC: '',
      chiTietSanPham: [{ maDong: 'd1', ncc: 'NCC_KHAC' }],
      phieuUnc: [
        {
          maPhieu: 'p3',
          soTien: 500000,
          ngay: '2026-12-15',
          kyThanhToan: '2026-12',
          trangThai: 'Đã Duyệt',
          phanBo: [{ maDong: 'd1', soTien: 500000 }]
        }
      ]
    }
  };

  let payments = [];
  let failInsertMany = false;
  let deletedFilter = null;
  const audits = [];
  let handler;

  const SupplierPayment = {
    async exists(filter) {
      return payments.some(p => {
        if (p.sourceOrderId !== filter.sourceOrderId) return false;
        if (filter.$or) {
          return filter.$or.some(cond => (
            cond.sourceUncId instanceof RegExp
              ? cond.sourceUncId.test(p.sourceUncId)
              : cond.sourceUncId === p.sourceUncId
          ));
        }
        return p.sourceUncId === filter.sourceUncId;
      });
    },
    async create(doc) {
      const created = { _id: `sp_${payments.length + 1}`, ...doc };
      payments.push(created);
      return created;
    },
    async insertMany(docs) {
      if (failInsertMany) {
        const first = { _id: 'sp_partial_1', ...docs[0] };
        payments.push(first);
        const err = new Error('Simulated partial failure');
        err.insertedDocs = [first];
        throw err;
      }
      const created = docs.map((doc, idx) => ({ _id: `sp_${payments.length + idx + 1}`, ...doc }));
      payments.push(...created);
      return created;
    },
    async deleteMany(filter) {
      deletedFilter = filter;
      const ids = new Set(filter?._id?.$in || []);
      payments = payments.filter(p => !ids.has(p._id));
    }
  };

  const context = {
    app: { post(url, mw1, mw2, fn) { handler = fn; } },
    mongoose,
    requireAuth() {},
    requirePermission() {},
    DonHang: {
      findById(id) {
        return {
          select() { return this; },
          async lean() { return orders[id] || null; }
        };
      }
    },
    SupplierPayment,
    tinhPhanBoChuyenNcc,
    taoDieuKienDaChuyenNcc,
    getPaymentPeriod: (date, period) => period || String(date).slice(0, 7),
    writeOrderAudit: async (...args) => audits.push(args),
    console
  };
  vm.runInNewContext(block, context);

  async function callTransfer(id, body) {
    let payload;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(data) { payload = data; return this; }
    };
    await handler({ params: { id }, body, auth: { username: 'admin' } }, res);
    return { status: res.statusCode, body: payload };
  }

  // Case 1: Đơn nhiều SP cùng 1 NCC (order.NCC rỗng)
  const r1 = await callTransfer(orderId1, { maPhieu: 'p1', paymentPeriod: '2026-12' });
  assert.equal(r1.status, 201);
  assert.equal(r1.body.items.length, 1);
  assert.equal(r1.body.data.supplier, 'NEX');
  assert.equal(r1.body.data.amount, 1134000);
  assert.equal(r1.body.data.sourceUncId, 'p1');

  // Chặn chuyển trùng
  const r1Dup = await callTransfer(orderId1, { maPhieu: 'p1', paymentPeriod: '2026-12' });
  assert.equal(r1Dup.status, 409);

  // Case 2: Đơn nhiều SP nhiều NCC (NEX + FPT + skipped NCC_KHAC + chưa phân bổ 200k)
  const r2 = await callTransfer(orderId2, { maPhieu: 'p2', paymentPeriod: '2026-12' });
  assert.equal(r2.status, 201);
  assert.equal(r2.body.items.length, 2);
  assert.deepEqual(
    r2.body.items.map(x => [x.supplier, x.amount, x.sourceUncId]),
    [
      ['NEX', 600000, 'p2::NEX'],
      ['FPT', 400000, 'p2::FPT']
    ]
  );
  assert.equal(r2.body.skippedSuppliers.length, 1);
  assert.equal(r2.body.skippedSuppliers[0].supplier, 'NCC_KHAC');
  assert.equal(r2.body.unallocatedAmount, 200000);
  assert.equal(audits.length, 2);

  // Chặn chuyển trùng sau khi tách nhiều NCC
  const r2Dup = await callTransfer(orderId2, { maPhieu: 'p2', paymentPeriod: '2026-12' });
  assert.equal(r2Dup.status, 409);

  // Case 3: Đơn chỉ có NCC không được phép
  const r3 = await callTransfer(orderId3, { maPhieu: 'p3', paymentPeriod: '2026-12' });
  assert.equal(r3.status, 403);

  // Case 4: insertMany lỗi giữa chừng -> dọn sạch bản ghi dở dang
  payments = payments.filter(p => p.sourceOrderId !== orderId2);
  failInsertMany = true;
  const rFail = await callTransfer(orderId2, { maPhieu: 'p2', paymentPeriod: '2026-12' });
  assert.equal(rFail.status, 500);
  assert.deepEqual(
    JSON.parse(JSON.stringify(deletedFilter)),
    { _id: { $in: ['sp_partial_1'] } }
  );
  assert.equal(payments.some(p => p.sourceOrderId === orderId2), false);
}

async function testDanhSachUncHandler() {
  const block = extractBlock("app.get('/api/orders/unc/danh-sach'");
  let handler;
  let capturedSelect;
  const orderId1 = '64a000000000000000000021';
  const orderId2 = '64a000000000000000000022';

  const context = {
    app: { get(url, mw, fn) { handler = fn; } },
    requireAuth() {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: [] } }),
    orderScope: () => 'all',
    quyenMa: () => true,
    buildOrderFilter: () => ({}),
    escapeRegex: v => String(v),
    DonHang: {
      aggregate() {
        return {
          async option() {
            return [{
              items: [
                {
                  _id: orderId1,
                  'Mã Đơn Hàng': 'DH1226-00234',
                  NCC: '',
                  chiTietNcc: [{ maDong: 'd1', ncc: 'NEX' }],
                  phieu: {
                    loai: 'moi',
                    maPhieu: 'p1',
                    soTien: 1134000,
                    trangThai: 'Đã Duyệt',
                    phanBo: [{ maDong: 'd1', soTien: 1134000 }],
                    nccList: ['NEX']
                  }
                },
                {
                  _id: orderId2,
                  'Mã Đơn Hàng': 'DH1226-00235',
                  NCC: '',
                  chiTietNcc: [{ maDong: 'd1', ncc: 'NEX' }, { maDong: 'd2', ncc: 'FPT' }],
                  phieu: {
                    loai: 'moi',
                    maPhieu: 'p2',
                    soTien: 1000000,
                    trangThai: 'Đã Duyệt',
                    phanBo: [{ maDong: 'd1', soTien: 600000 }, { maDong: 'd2', soTien: 400000 }],
                    nccList: ['NEX', 'FPT']
                  }
                }
              ],
              tong: [{ soPhieu: 2, choDuyet: 0 }]
            }];
          }
        };
      },
      distinct() {
        return { maxTimeMS: async () => ['NEX', 'FPT'] };
      }
    },
    SupplierPayment: {
      find() {
        return {
          select(sel) { capturedSelect = sel; return this; },
          async lean() {
            return [{ sourceOrderId: orderId2, sourceUncId: 'p2::NEX' }];
          }
        };
      }
    },
    tinhPhanBoChuyenNcc,
    tachMaPhieuGoc,
    console
  };
  vm.runInNewContext(block, context);

  let payload;
  const res = {
    statusCode: 200,
    status(c) { this.statusCode = c; return this; },
    json(d) { payload = d; return this; }
  };
  await handler({ query: {}, auth: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(
    JSON.parse(JSON.stringify(capturedSelect)),
    { sourceOrderId: 1, sourceUncId: 1, _id: 0 }
  );
  const [item1, item2] = payload.data.items;
  assert.equal(item1.chiTietNcc, undefined);
  assert.equal(item1.phieu.daChuyenNcc, false);
  assert.equal(item1.phieu.chuyenNcc.coTheChuyen, true);
  assert.equal(item1.phieu.chuyenNcc.tongChuyen, 1134000);
  assert.equal(item2.phieu.daChuyenNcc, true);
  assert.equal(item2.phieu.chuyenNcc.duDieuKien.length, 2);
}

async function testEditLockOnSplitTransfer() {
  const orderId = '64a000000000000000000031';
  const app = express();
  app.use(express.json());
  app.use('/unc-nhieu-san-pham', taoRouterUncNhieuSanPham({
    Order: {},
    SupplierPayment: {
      async exists(filter) {
        return filter.sourceOrderId === orderId
          && filter.$or.some(cond => cond.sourceUncId instanceof RegExp && cond.sourceUncId.test('p2::NEX'));
      }
    },
    daBat: () => true,
    requireAuth(req, res, next) { req.auth = { username: 'admin' }; next(); },
    async getAccessUser() {
      return { isActive: true, username: 'admin', roleId: { name: 'Admin', permissions: [] } };
    },
    orderScope: () => 'all',
    buildOrderFilter: () => ({}),
    ghiLichSu: async () => {}
  }));

  const server = await new Promise(resolve => {
    const inst = app.listen(0, '127.0.0.1', () => resolve(inst));
  });
  try {
    const resp = await fetch(`http://127.0.0.1:${server.address().port}/unc-nhieu-san-pham/${orderId}/p2`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ soTien: 1000 })
    });
    const body = await resp.json();
    assert.equal(resp.status, 409);
    assert.match(body.message, /Thanh Toán NCC/);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

async function testFrontendUncManagement() {
  const uiCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'unc-management.js'), 'utf8');
  const elements = {
    currentMonthRevenue: {},
    totalOrdersCount: {},
    mainContainerBox: {}
  };
  let insertedModalHtml = '';
  const body = {
    insertAdjacentHTML(_pos, html) { insertedModalHtml = html; }
  };
  const ctx = {
    window: {},
    document: {
      body,
      getElementById: id => elements[id] || null,
      querySelector: () => null
    },
    currentUser: { role: { name: 'Admin', permissions: [] } },
    currentTab: 'unc-management',
    API_URL: '/api/orders',
    URLSearchParams,
    escapeHtml: v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]),
    fetch: async () => ({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          page: 1,
          total: 3,
          choDuyet: 0,
          totalPages: 1,
          nccs: ['NEX', 'FPT'],
          items: [
            {
              _id: 'o1',
              'Mã Đơn Hàng': 'DH1226-00234',
              NCC: '',
              phieu: {
                loai: 'moi',
                maPhieu: 'p1',
                soTien: 1134000,
                ngay: '2026-12-14',
                trangThai: 'Đã Duyệt',
                nccList: ['NEX'],
                daChuyenNcc: false,
                chuyenNcc: {
                  coTheChuyen: true,
                  nhieuNcc: false,
                  tongPhieu: 1134000,
                  tongChuyen: 1134000,
                  chuaPhanBo: 0,
                  duDieuKien: [{ supplier: 'NEX', nccChuan: 'NEX', amount: 1134000 }],
                  khongDuDieuKien: []
                }
              }
            },
            {
              _id: 'o2',
              'Mã Đơn Hàng': 'DH1226-00235',
              NCC: '',
              phieu: {
                loai: 'moi',
                maPhieu: 'p2',
                soTien: 1500000,
                ngay: '2026-12-15',
                trangThai: 'Đã Duyệt',
                nccList: ['NEX', 'FPT', 'NCC_NGOAI'],
                daChuyenNcc: false,
                chuyenNcc: {
                  coTheChuyen: true,
                  nhieuNcc: true,
                  tongPhieu: 1500000,
                  tongChuyen: 1000000,
                  chuaPhanBo: 200000,
                  duDieuKien: [
                    { supplier: 'NEX', nccChuan: 'NEX', amount: 600000 },
                    { supplier: 'FPT', nccChuan: 'FPT', amount: 400000 }
                  ],
                  khongDuDieuKien: [{ supplier: 'NCC_NGOAI', nccChuan: 'NCCNGOAI', amount: 300000 }]
                }
              }
            },
            {
              _id: 'o3',
              'Mã Đơn Hàng': 'DH1226-00236',
              NCC: '',
              phieu: {
                loai: 'moi',
                maPhieu: 'p3',
                soTien: 500000,
                ngay: '2026-12-15',
                trangThai: 'Đã Duyệt',
                nccList: ['NCC_NGOAI'],
                daChuyenNcc: false,
                chuyenNcc: {
                  coTheChuyen: false,
                  nhieuNcc: false,
                  tongPhieu: 500000,
                  tongChuyen: 0,
                  chuaPhanBo: 0,
                  duDieuKien: [],
                  khongDuDieuKien: [{ supplier: 'NCC_NGOAI', nccChuan: 'NCCNGOAI', amount: 500000 }]
                }
              }
            }
          ]
        }
      })
    }),
    showAppToast() {},
    alert(msg) { throw new Error(msg); },
    console
  };
  vm.createContext(ctx);
  vm.runInContext(uiCode, ctx);

  await ctx.window.renderUncManagement();
  const html = elements.mainContainerBox.innerHTML;
  assert.match(html, /chuyenUncSangNcc\(decodeURIComponent\('o1'\), decodeURIComponent\('p1'\)\)/);
  assert.match(html, /chuyenUncSangNcc\(decodeURIComponent\('o2'\), decodeURIComponent\('p2'\)\)/);
  assert.doesNotMatch(html, /chuyenUncSangNcc\(decodeURIComponent\('o3'\)/);

  ctx.window.chuyenUncSangNcc('o2', 'p2');
  assert.match(insertedModalHtml, /NEX, FPT/);
  assert.match(insertedModalHtml, /1\.000\.000 đ/);
  assert.match(insertedModalHtml, /Sẽ tách thành 2 phiếu Thanh Toán NCC/);
  assert.match(insertedModalHtml, /Bỏ qua NCC chưa cho phép chuyển: NCC_NGOAI/);
  assert.match(insertedModalHtml, /200\.000 đ/);
}

async function run() {
  testServiceHelpers();
  await testTransferHandler();
  await testDanhSachUncHandler();
  await testEditLockOnSplitTransfer();
  await testFrontendUncManagement();
  console.log('Đạt: toàn bộ test chuyển UNC sang Thanh Toán NCC cho đơn nhiều sản phẩm.');
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
