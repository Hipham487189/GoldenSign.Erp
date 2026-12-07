const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TRANG_THAI_KICH_HOAT, tinhTongChiTiet } = require('../services/chiTietDonHang');
const { tongHopDongKichHoat } = require('../services/tongHopChiTietDonHang');
const { daBatTinhNang } = require('../services/tinhNangDonNhieuSanPham');

async function kiemTraBackendDetail() {
  const nguon = fs.readFileSync(path.join(__dirname, '..', 'routes', 'customer-debts.js'), 'utf8');
  const routes = {};
  const router = { use() {}, get(url, handler) { routes[url] = handler; }, post() {}, put() {}, delete() {} };

  const orders = [
    {
      _id: 'ord-multi',
      'Mã Đơn Hàng': 'DH1126-00047',
      'Ngày Đăng Ký': '01/12/2026',
      'Tên Công Ty ': 'HKD LÊ MẪN STUDIO',
      MST: '079078006581',
      'Nhân Viên Đăng Ký': 'HI',
      'Tên Khách Hàng': 'Chị Linh Quận 12',
      'TÌNH TRẠNG': 'Đã Thanh Toán',
      chiTietSanPham: [
        {
          maDong: 'd1',
          tenSanPham: 'Phần mềm HĐĐT VINA EPOS',
          trangThai: 'Đã Kích Hoạt',
          soLuong: 1,
          giaBan: 560000,
          giaDongCongTy: 319200,
          giaNoNcc: 280000,
          phaiThuKhach: 750000,
          thanhToanKhach: [{ ngay: '2026-12-03', soTien: 750000 }],
          thanhToanNcc: []
        },
        {
          maDong: 'd2',
          tenSanPham: 'Bản quyền phần mềm HĐĐT VINA 1 năm',
          trangThai: 'Đã Kích Hoạt',
          soLuong: 1,
          giaBan: 500000,
          giaDongCongTy: 285000,
          giaNoNcc: 250000,
          phaiThuKhach: 500000,
          thanhToanKhach: [{ ngay: '2026-12-03', soTien: 500000 }],
          thanhToanNcc: []
        }
      ]
    },
    {
      _id: 'ord-single',
      'Mã Đơn Hàng': 'DH1126-00020',
      'Ngày Đăng Ký': '01/12/2026',
      'Tên Công Ty ': 'CÔNG TY TNHH HẠ TẦNG LONG VẠN PHÁT',
      MST: '0319297725',
      'Nhân Viên Đăng Ký': 'HI',
      'Tên Khách Hàng': 'Chị Linh Quận 12',
      'Gói ': 'ONE-CA 3 năm',
      'Thành Tiền': 3080000,
      'Thực Thu': 1500000,
      'KH Thanh Toán': 1500000,
      'TÌNH TRẠNG': 'Đã Thanh Toán'
    }
  ];

  const histories = [
    {
      orderId: 'ord-multi',
      changedAt: new Date('2026-12-07T03:00:00.000Z'),
      changedBy: 'admin',
      changes: [
        { field: 'chiTietSanPham.d1.phaiThuKhach', from: 0, to: 750000 },
        { field: 'chiTietSanPham.d2.phaiThuKhach', from: 0, to: 500000 }
      ]
    },
    {
      orderId: 'ord-single',
      changedAt: new Date('2026-12-07T02:57:02.000Z'),
      changedBy: 'admin',
      changes: [{ field: 'Ngày KH thanh toán', from: '', to: '03/12/2026' }]
    }
  ];

  let historyQueryCaptured = null;
  const Order = {
    aggregate: () => ({ option: async () => [{ orderCount: 2, sales: 4140000, debt: 2750000, paid: 2750000, remaining: 0 }] }),
    countDocuments: () => ({ maxTimeMS: async () => orders.length }),
    find: () => ({
      select: () => ({
        sort: () => ({
          skip: () => ({
            limit: () => ({ lean: async () => orders })
          })
        })
      })
    })
  };
  const Customer = { findOne: () => ({ select: () => ({ lean: async () => ({ company: 'Cty', mst: '0123' }) }) }) };
  const OrderHistory = {
    find: query => {
      historyQueryCaptured = query;
      return { select: () => ({ sort: () => ({ limit: () => ({ lean: async () => histories }) }) }) };
    }
  };

  const context = {
    require(name) {
      if (name === 'express') return { Router: () => router };
      if (name === 'mongoose') return { isValidObjectId: () => false };
      if (name === '../models/Order') return Order;
      if (name === '../models/Customer') return Customer;
      if (name === '../models/OrderHistory') return OrderHistory;
      if (name === '../services/chiTietDonHang') return { TRANG_THAI_KICH_HOAT, tinhTongChiTiet };
      if (name === '../services/tongHopChiTietDonHang') return { tongHopDongKichHoat };
      if (name === '../services/tinhNangDonNhieuSanPham') return { daBatTinhNang };
      if (name === './employee-settlement') return () => {};
      return {};
    },
    process: { env: {} },
    module: { exports: {} },
    console
  };
  vm.createContext(context);
  vm.runInContext(nguon, context, { filename: 'customer-debts.js' });

  let body;
  const res = {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    json(data) { body = data; return this; }
  };
  await routes['/khach-hang/detail']({
    query: { customerId: 'Chị Linh Quận 12', year: '2026', page: '1', limit: '50' },
    debtAccess: { employeeName: '', employeeId: '' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(body.success, true);
  assert.ok(historyQueryCaptured['changes.field'].$in.some(item => Object.prototype.toString.call(item) === '[object RegExp]'));
  const multi = body.data.orders.find(o => o.id === 'ord-multi');
  const single = body.data.orders.find(o => o.id === 'ord-single');
  assert.equal(multi.laDonNhieuSanPham, true);
  assert.equal(multi.customerPrice, 1250000);
  assert.equal(single.laDonNhieuSanPham, false);
  assert.equal(single.customerPrice, 1500000);
  assert.ok(multi.paymentHistory.some(p => p.field === 'Thực Thu (Phần mềm HĐĐT VINA EPOS)' && p.from === 0 && p.to === 750000));
  assert.ok(multi.paymentHistory.some(p => p.field === 'KH Thanh Toán' && p.to === 500000));
  assert.ok(single.paymentHistory.some(p => p.field === 'Ngày KH thanh toán' && p.to === '03/12/2026'));
}

async function kiemTraFrontendDrawer() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'customer-debts.js'), 'utf8');
  assert.match(source, /customer-debts\.css\?v=customer-multi-thuc-thu-1/);
  assert.match(source, /data-detail-actual=/);
  assert.match(source, /\/api\/orders\/detail\//);
  assert.match(source, /\/thuc-thu-chi-tiet/);

  const calls = [];
  const multiOrderDetail = {
    _id: 'ord-multi',
    chiTietSanPham: [
      { maDong: 'd1', tenSanPham: 'SP 1', trangThai: 'Đã Kích Hoạt', giaBan: 560000, soLuong: 1, phaiThuKhach: 0, thanhToanKhach: [{ ngay: '2026-12-03', soTien: 750000 }] },
      { maDong: 'd2', tenSanPham: 'SP 2', trangThai: 'Đã Kích Hoạt', giaBan: 500000, soLuong: 1, phaiThuKhach: 0, thanhToanKhach: [{ ngay: '2026-12-03', soTien: 500000 }] }
    ]
  };

  function makeEl(tag) {
    return {
      tagName: tag.toUpperCase(),
      className: '',
      dataset: {},
      attributes: {},
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach(c => this._set.add(c)); },
        remove(...cls) { cls.forEach(c => this._set.delete(c)); },
        toggle(c, force) { if (force === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (force) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); }
      },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      addEventListener() {},
      insertAdjacentElement() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      appendChild() {}
    };
  }

  const drawerEl = makeEl('aside');
  const rootEl = {
    innerHTML: '',
    querySelector: sel => (sel === '#cdDrawer' ? drawerEl : null),
    querySelectorAll: () => [],
    appendChild() {}
  };

  const sandbox = {
    window: { API_BASE_URL: '' },
    document: {
      getElementById: id => (id === 'mainContainerBox' ? rootEl : null),
      querySelector: () => null,
      querySelectorAll: () => [],
      createElement: makeEl,
      head: { appendChild() {} },
      addEventListener() {},
      removeEventListener() {}
    },
    URLSearchParams,
    fetch: async (url, options = {}) => {
      calls.push({ url, method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null });
      if (url.startsWith('/api/orders/detail/')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, data: multiOrderDetail }) };
      }
      if (url.endsWith('/thuc-thu-chi-tiet')) {
        return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, data: { _id: 'ord-multi', 'Thực Thu': 1250000, 'KH Thanh Toán': 1250000, 'Còn lại': 0 } }) };
      }
      if (url.startsWith('/api/orders/update/')) {
        return { ok: true, status: 200, json: async () => ({ success: true }) };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, data: {} }) };
    },
    console,
    setTimeout,
    clearTimeout
  };
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'public/js/customer-debts.js' });

  // Verify HTML rendering splits multi-product vs single-product orders properly
  const renderMatch = source.match(/function renderCustomerDetail\(data\)[\s\S]*?\n  \}/);
  assert.ok(renderMatch);
  let capturedHtml = '';
  const renderTestCtx = {
    state: { coQuyenSuaTaiChinh: true, employeeSelfName: '', customerLabel: 'Chị Linh Quận 12' },
    find: () => ({ set innerHTML(v) { capturedHtml = v; } }),
    money: v => `${Number(v || 0).toLocaleString('vi-VN')} đ`,
    escapeHtml: v => String(v ?? ''),
    statusBadge: r => (r <= 0 ? 'Đã thanh toán' : 'Còn nợ')
  };
  vm.createContext(renderTestCtx);
  vm.runInContext(renderMatch[0], renderTestCtx);
  renderTestCtx.renderCustomerDetail({
    customer: { name: 'Chị Linh Quận 12', company: '', mst: '', employee: 'HI' },
    summary: { orderCount: 2, sales: 4140000, debt: 1500000, paid: 2750000, remaining: 0 },
    orders: [
      { id: 'ord-multi', orderCode: 'DH1126-00047', date: '01/12/2026', product: 'SP 1, SP 2', laDonNhieuSanPham: true, sales: 1060000, customerPrice: 0, paid: 1250000, remaining: 0, company: 'HKD', mst: '079', employee: 'HI', paymentHistory: [] },
      { id: 'ord-single', orderCode: 'DH1126-00020', date: '01/12/2026', product: 'ONE-CA', laDonNhieuSanPham: false, sales: 3080000, customerPrice: 1500000, paid: 1500000, remaining: 0, company: 'LVP', mst: '031', employee: 'HI', paymentHistory: [] }
    ],
    page: 1,
    totalPages: 1,
    total: 2
  });

  assert.match(capturedHtml, /data-order-detail="ord-multi" data-multi-product="1"/);
  assert.match(capturedHtml, /data-detail-actual-trigger="ord-multi"/);
  assert.match(capturedHtml, /data-detail-actual="ord-multi"/);
  assert.doesNotMatch(capturedHtml, /data-save-order="ord-multi"/);
  assert.match(capturedHtml, /data-order-detail="ord-single" data-multi-product="0"/);
  assert.match(capturedHtml, /data-save-order="ord-single"/);

  // Verify moThucThuTheoSanPham calls GET /api/orders/detail/:id and PATCH /api/orders/:id/thuc-thu-chi-tiet (never PUT /api/orders/update/:id)
  const fnMatch = source.match(/async function moThucThuTheoSanPham\(row\)[\s\S]*?\n  \}/);
  assert.ok(fnMatch);
  let renderedPanel = '';
  let reloaded = false;
  let toastMsg = '';
  const listeners = {};
  const inputMocks = [{ value: '750000', disabled: false }, { value: '500000', disabled: false }];
  const saveBtnMock = { disabled: false, textContent: 'Lưu thực thu', addEventListener(evt, cb) { listeners[`save:${evt}`] = cb; } };
  const closeBtnMock = { addEventListener() {} };
  const errorElMock = { isConnected: true, textContent: '' };
  const totalElMock = { textContent: '' };
  const panelMock = {
    set innerHTML(html) { renderedPanel = html; },
    addEventListener(evt, cb) { listeners[`panel:${evt}`] = cb; },
    querySelector(sel) {
      if (sel === '.cd-detail-actual-total') return totalElMock;
      if (sel === '.cd-detail-actual-close') return closeBtnMock;
      if (sel === '.cd-detail-actual-save') return saveBtnMock;
      if (sel === '.cd-detail-actual-error') return errorElMock;
      return null;
    },
    querySelectorAll(sel) {
      if (sel === '.cd-detail-actual-value') return inputMocks;
      return [];
    }
  };
  const detailRowMock = {
    isConnected: true,
    classList: { contains: c => c === 'cd-detail-actual-row' },
    querySelector: sel => (sel === '.cd-detail-actual-panel' ? panelMock : null),
    remove() {}
  };
  const rowMock = {
    dataset: { orderDetail: 'ord-multi' },
    cells: { length: 10 },
    nextElementSibling: null,
    closest: () => ({ querySelectorAll: () => [] }),
    querySelector(sel) {
      if (sel === '[data-detail-actual]') return { setAttribute() {} };
      if (sel === '[data-order]') return { textContent: 'DH1126-00047' };
      return null;
    },
    insertAdjacentHTML() { this.nextElementSibling = detailRowMock; }
  };

  const fnCtx = {
    baseUrl: '',
    state: { customerLabel: 'Chị Linh Quận 12' },
    fetch: sandbox.fetch,
    money: v => `${Number(v || 0).toLocaleString('vi-VN')} đ`,
    escapeHtml: v => String(v ?? ''),
    find: () => ({ textContent: '' }),
    openCustomerDetail: async () => { reloaded = true; },
    loadReport: async () => {},
    window: { showAppToast: msg => { toastMsg = msg; } }
  };
  vm.createContext(fnCtx);
  vm.runInContext(fnMatch[0], fnCtx);
  await fnCtx.moThucThuTheoSanPham(rowMock);

  assert.match(renderedPanel, /SP 1/);
  assert.match(renderedPanel, /SP 2/);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/orders/detail/ord-multi');

  // Test invalid input is rejected without calling API
  inputMocks[0].value = '-5';
  await listeners['save:click']({ currentTarget: saveBtnMock });
  assert.match(errorElMock.textContent, /số nguyên không âm/);
  assert.equal(calls.length, 1);

  // Test valid input saves via PATCH /thuc-thu-chi-tiet
  inputMocks[0].value = '750000';
  await listeners['save:click']({ currentTarget: saveBtnMock });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'PATCH');
  assert.equal(calls[1].url, '/api/orders/ord-multi/thuc-thu-chi-tiet');
  assert.deepEqual(calls[1].body.chiTiet, [
    { maDong: 'd1', phaiThuCu: 0, phaiThuKhach: 750000 },
    { maDong: 'd2', phaiThuCu: 0, phaiThuKhach: 500000 }
  ]);
  assert.equal(reloaded, true);
  assert.equal(toastMsg, 'Đã lưu thực thu theo sản phẩm.');
  assert.equal(calls.some(c => c.url.includes('/api/orders/update/')), false);
}

Promise.all([kiemTraBackendDetail(), kiemTraFrontendDrawer()])
  .then(() => console.log('Đạt: Công nợ khách hàng hiển thị và lưu Thực Thu đơn nhiều sản phẩm qua chi tiết sản phẩm (mô phỏng).'))
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
