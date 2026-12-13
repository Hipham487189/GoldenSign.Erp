const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { tinhTongChiTiet, dieuChinhThanhToanKhach, kiemTraNgay } = require('../services/chiTietDonHang');

async function kiemTraBackendDongBoNgayThanhToan() {
  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  const patchStart = serverSrc.indexOf("app.patch('/api/orders/:id/cong-no-chi-tiet'");
  const patchEnd = serverSrc.indexOf("\napp.post('/api/orders/:id/thanh-toan-san-pham'", patchStart);
  assert.ok(patchStart >= 0 && patchEnd > patchStart);

  const postStart = patchEnd;
  const postEnd = serverSrc.indexOf("\napp.patch('/api/orders/:id/thuc-thu-chi-tiet'", postStart);
  assert.ok(postStart >= 0 && postEnd > postStart);

  let patchHandler;
  let postHandler;
  let stored = {
    _id: 'valid',
    chiTietSanPham: [
      {
        maDong: 'd1',
        soLuong: 1,
        trangThai: 'Đã Kích Hoạt',
        giaBan: 500000,
        giaDongCongTy: 300000,
        giaNoNcc: 250000,
        phaiThuKhach: 500000,
        thanhToanKhach: [],
        thanhToanNcc: []
      }
    ],
    phieuUnc: [],
    'Thực Thu': 500000,
    'KH Thanh Toán': 0,
    'Còn lại': 500000,
    'Ngày KH thanh toán': ''
  };
  let audits = [];

  const ctx = {
    app: {
      patch: (...args) => { patchHandler = args.at(-1); },
      post: (...args) => { postHandler = args.at(-1); }
    },
    requireAuth() {},
    requirePermission: () => () => {},
    hoTroNhieuSanPham: true,
    mongoose: { isValidObjectId: id => id === 'valid' },
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: ['view_debts'] } }),
    canViewFinancialOrderFields: () => true,
    buildOrderFilter: () => ({ archivedAt: null }),
    locChiTietSanPhamTheoQuyen: don => ({ chiTietSanPham: don.chiTietSanPham }),
    sanitizeOrderForUser: don => don,
    tinhTongChiTiet,
    dieuChinhThanhToanKhach,
    kiemTraNgay,
    ngayHienTaiVietNam: () => new Date('2026-12-11T00:00:00.000Z'),
    writeOrderAudit: async (...args) => { audits.push(args); },
    DonHang: {
      findOne: () => ({ select: () => ({ lean: async () => structuredClone(stored) }) }),
      findOneAndUpdate: (filter, update) => ({
        select: () => ({
          lean: async () => {
            Object.assign(stored, update.$set);
            return structuredClone(stored);
          }
        })
      })
    },
    console
  };
  vm.runInNewContext(serverSrc.slice(patchStart, patchEnd), ctx);
  vm.runInNewContext(serverSrc.slice(postStart, postEnd), ctx);

  const callHandler = async (handler, body) => {
    let resBody;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(data) { resBody = data; return this; }
    };
    await handler({ params: { id: 'valid' }, body, auth: {} }, res);
    return { status: res.statusCode, body: resBody };
  };

  // 1. Nhập Thực thu + Đã thanh toán + Ngày thanh toán với capNhatNgayThanhToan: true
  const res1 = await callHandler(patchHandler, {
    ngayThanhToan: '2026-12-10',
    capNhatNgayThanhToan: true,
    chiTiet: [{ maDong: 'd1', phaiThuCu: 500000, phaiThuKhach: 600000, daThuCu: 0, daThuKhach: 400000 }]
  });
  assert.equal(res1.status, 200);
  assert.equal(stored['Thực Thu'], 600000);
  assert.equal(stored['KH Thanh Toán'], 400000);
  assert.equal(stored['Còn lại'], 200000);
  assert.equal(stored['Ngày KH thanh toán'], '10/12/2026');
  assert.equal(res1.body.data['Ngày KH thanh toán'], '10/12/2026');
  assert.equal(audits.at(-1)[3].some(c => c.field === 'Ngày KH thanh toán' && c.to === '10/12/2026'), true);

  // 2. Chỉ sửa Ngày thanh toán khi Thực thu & Đã thanh toán giữ nguyên
  const res2 = await callHandler(patchHandler, {
    ngayThanhToan: '2026-12-11',
    capNhatNgayThanhToan: true,
    chiTiet: [{ maDong: 'd1', phaiThuCu: 600000, phaiThuKhach: 600000, daThuCu: 400000, daThuKhach: 400000 }]
  });
  assert.equal(res2.status, 200);
  assert.equal(stored['Ngày KH thanh toán'], '11/12/2026');

  // 3. Xóa Ngày thanh toán khi capNhatNgayThanhToan: true và ngayThanhToan rỗng
  const res3 = await callHandler(patchHandler, {
    ngayThanhToan: '',
    capNhatNgayThanhToan: true,
    chiTiet: [{ maDong: 'd1', phaiThuCu: 600000, phaiThuKhach: 600000, daThuCu: 400000, daThuKhach: 400000 }]
  });
  assert.equal(res3.status, 200);
  assert.equal(stored['Ngày KH thanh toán'], '');

  // 4. Giảm đã thanh toán về 0 -> ngày về rỗng
  const res4 = await callHandler(patchHandler, {
    ngayThanhToan: '',
    capNhatNgayThanhToan: true,
    chiTiet: [{ maDong: 'd1', phaiThuCu: 600000, phaiThuKhach: 600000, daThuCu: 400000, daThuKhach: 0 }]
  });
  assert.equal(res4.status, 200);
  assert.equal(stored['KH Thanh Toán'], 0);
  assert.equal(stored['Ngày KH thanh toán'], '');

  // 5. Gọi từ màn hình Công nợ KH (không có capNhatNgayThanhToan) vẫn đồng bộ ngày mới nhất từ thanhToanKhach
  const res5 = await callHandler(patchHandler, {
    ngayThanhToan: '2026-12-09',
    chiTiet: [{ maDong: 'd1', phaiThuCu: 600000, phaiThuKhach: 600000, daThuCu: 0, daThuKhach: 250000 }]
  });
  assert.equal(res5.status, 200);
  assert.equal(stored['Ngày KH thanh toán'], '09/12/2026');

  // 6. POST /api/orders/:id/thanh-toan-san-pham cập nhật Ngày KH thanh toán
  const res6 = await callHandler(postHandler, {
    maDong: 'd1',
    ngay: '2026-12-12',
    soTien: 150000,
    thanhToanCu: stored.chiTietSanPham[0].thanhToanKhach
  });
  assert.equal(res6.status, 201);
  assert.equal(stored['KH Thanh Toán'], 400000);
  assert.equal(stored['Ngày KH thanh toán'], '12/12/2026');
}

function makeFakeDom() {
  const docListeners = {};
  const elements = {};

  function createEl(tag, initial = {}) {
    const el = {
      tagName: String(tag || 'div').toUpperCase(),
      id: initial.id || '',
      className: initial.className || '',
      value: initial.value ?? '',
      textContent: initial.textContent ?? '',
      type: initial.type || '',
      checked: false,
      disabled: false,
      readOnly: false,
      hidden: false,
      isConnected: true,
      dataset: {},
      attributes: {},
      style: {},
      listeners: {},
      children: [],
      parentElement: null,
      _innerHTML: '',
      classList: {
        _set: new Set(),
        add(...cls) { cls.forEach(c => this._set.add(c)); },
        remove(...cls) { cls.forEach(c => this._set.delete(c)); },
        toggle(c, force) {
          if (force === undefined) {
            if (this._set.has(c)) this._set.delete(c); else this._set.add(c);
          } else if (force) this._set.add(c); else this._set.delete(c);
        },
        contains(c) { return this._set.has(c); }
      },
      setAttribute(k, v) { this.attributes[k] = String(v); },
      getAttribute(k) { return this.attributes[k]; },
      addEventListener(evt, cb) { (this.listeners[evt] ||= []).push(cb); },
      remove() { this.isConnected = false; },
      insertAdjacentHTML() {},
      querySelector() { return null; },
      querySelectorAll() { return []; },
      closest() { return null; }
    };
    return el;
  }

  return { docListeners, elements, createEl };
}

async function kiemTraFrontendOrderCheck() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'order-check.js'), 'utf8');
  const { docListeners, createEl } = makeFakeDom();
  const ids = {
    cdFilters: createEl('form', { id: 'cdFilters' }),
    orderCheckModal: createEl('div', { id: 'orderCheckModal' }),
    ocYear: createEl('select', { id: 'ocYear', value: '2026' }),
    ocMonth: createEl('select', { id: 'ocMonth', value: '12' }),
    ocEmployee: createEl('select', { id: 'ocEmployee', value: 'ALL' }),
    ocSupplier: createEl('select', { id: 'ocSupplier', value: 'ALL' }),
    ocHideCancelled: createEl('input', { id: 'ocHideCancelled', type: 'checkbox' }),
    ocCustomer: createEl('input', { id: 'ocCustomer', value: '' }),
    ocSearch: createEl('input', { id: 'ocSearch', value: '' }),
    ocSummary: createEl('span', { id: 'ocSummary' }),
    ocBulk: createEl('div', { id: 'ocBulk' }),
    ocSelCount: createEl('strong', { id: 'ocSelCount' }),
    ocSelectAll: null,
    ocBody: createEl('div', { id: 'ocBody' }),
    ocRun: createEl('button', { id: 'ocRun' })
  };
  ids.ocHideCancelled.checked = true;
  ids.ocBody.querySelectorAll = () => [];
  ids.ocBody.querySelector = () => null;
  ids.orderCheckModal.querySelectorAll = () => [];

  let checkData = [
    {
      _id: 'ord-single',
      'Mã Đơn Hàng': 'DH-SINGLE',
      'Ngày Đăng Ký': '01/12/2026',
      'Thành Tiền': 1000000,
      'Thực Thu': 1000000,
      'KH Thanh Toán': 0,
      'Ngày KH thanh toán': '',
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Hình Thức Thanh Toán': 'Chưa Thanh Toán',
      laDonNhieuSanPham: false
    },
    {
      _id: 'ord-multi-1',
      'Mã Đơn Hàng': 'DH-MULTI-1',
      'Ngày Đăng Ký': '02/12/2026',
      'Thành Tiền': 500000,
      'Thực Thu': 500000,
      'KH Thanh Toán': 0,
      'Ngày KH thanh toán': '',
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Hình Thức Thanh Toán': 'Chưa Thanh Toán',
      laDonNhieuSanPham: true,
      chiTietSanPham: [{ maDong: 'd1', tenSanPham: 'Gói 1', phaiThuKhach: 500000, thanhToanKhach: [], thanhToanNcc: [] }]
    },
    {
      _id: 'ord-multi-2',
      'Mã Đơn Hàng': 'DH-MULTI-2',
      'Ngày Đăng Ký': '03/12/2026',
      'Thành Tiền': 900000,
      'Thực Thu': 900000,
      'KH Thanh Toán': 0,
      'Ngày KH thanh toán': '',
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Hình Thức Thanh Toán': 'Chưa Thanh Toán',
      laDonNhieuSanPham: true,
      chiTietSanPham: [
        { maDong: 'm1', tenSanPham: 'SP A', giaBan: 400000, soLuong: 1, trangThai: 'Đã Kích Hoạt', phaiThuKhach: 400000, thanhToanKhach: [], thanhToanNcc: [] },
        { maDong: 'm2', tenSanPham: 'SP B', giaBan: 500000, soLuong: 1, trangThai: 'Đã Kích Hoạt', phaiThuKhach: 500000, thanhToanKhach: [], thanhToanNcc: [] }
      ]
    }
  ];

  const fetchCalls = [];
  let cacheCleared = false;
  let pagedRendered = false;
  const allOrders = structuredClone(checkData);

  const sandbox = {
    window: {},
    API_URL: '/api/orders',
    allOrders,
    orderPageCache: { clear() { cacheCleared = true; } },
    renderPagedTable() { pagedRendered = true; },
    getProductStatusOptions: () => ['Soạn Hồ Sơ', 'Đã Kích Hoạt', 'Đã Thanh Toán'],
    getOrderPaymentMethodOptions: () => ['Chưa Thanh Toán', 'Chuyển Khoản'],
    showAppToast() {},
    alert(msg) { throw new Error(`Unexpected alert: ${msg}`); },
    confirm: () => true,
    MutationObserver: class { observe() {} },
    URLSearchParams,
    document: {
      body: { insertAdjacentHTML() {}, querySelectorAll: () => [] },
      getElementById: id => ids[id] || null,
      querySelector: sel => (sel === '.order-check-bar' ? createEl('div') : null),
      querySelectorAll: () => [],
      addEventListener(evt, cb) { (docListeners[evt] ||= []).push(cb); },
      createElement: tag => createEl(tag)
    },
    fetch: async (url, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : null;
      fetchCalls.push({ url, method: options.method || 'GET', body });
      if (url.startsWith('/api/orders/check?')) {
        return { ok: true, json: async () => ({ success: true, data: { type: 'unpaid', total: checkData.length, suppliers: [], items: structuredClone(checkData) } }) };
      }
      if (url.startsWith('/api/orders/detail/ord-multi-2')) {
        return { ok: true, json: async () => ({ success: true, data: structuredClone(checkData[2]) }) };
      }
      if (url.endsWith('/cong-no-chi-tiet')) {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: {
              _id: 'ord-multi-1',
              'Thực Thu': 650000,
              'KH Thanh Toán': 650000,
              'Còn lại': 0,
              'Ngày KH thanh toán': '11/12/2026'
            }
          })
        };
      }
      if (url.startsWith('/api/orders/update/')) {
        return { ok: true, json: async () => ({ success: true, data: body }) };
      }
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    },
    console
  };
  sandbox.window = sandbox;
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'public/js/order-check.js' });

  sandbox.openOrderCheck();
  await new Promise(resolve => setTimeout(resolve, 20));
  const renderedHtml = ids.ocBody.innerHTML;
  const trBlocks = [...renderedHtml.matchAll(/<tr data-id="([^"]+)">([\s\S]*?)<\/tr>/g)];
  assert.equal(trBlocks.length, 3);

  const rowHtmlById = Object.fromEntries(trBlocks.map(m => [m[1], m[2]]));
  // Đơn cũ: nhập trực tiếp và có nút Lưu
  assert.doesNotMatch(rowHtmlById['ord-single'], /oc-actual[^>]*readonly/);
  assert.doesNotMatch(rowHtmlById['ord-single'], /oc-customer-paid[^>]*readonly/);
  assert.match(rowHtmlById['ord-single'], /class="btn btn-primary oc-save"/);

  // Đơn 1 dòng chiTietSanPham: cho phép nhập trực tiếp Thực thu + Đã thanh toán + Ngày thanh toán và có nút Lưu
  assert.doesNotMatch(rowHtmlById['ord-multi-1'], /oc-actual[^>]*readonly/);
  assert.doesNotMatch(rowHtmlById['ord-multi-1'], /oc-customer-paid[^>]*readonly/);
  assert.doesNotMatch(rowHtmlById['ord-multi-1'], /oc-detail-actual/);
  assert.match(rowHtmlById['ord-multi-1'], /class="btn btn-primary oc-save"/);

  // Đơn 2+ dòng chiTietSanPham: có oc-detail-trigger, nút Nhập TT / Đã thu, VÀ vẫn có nút oc-save
  assert.match(rowHtmlById['ord-multi-2'], /oc-detail-trigger"[^>]*readonly/);
  assert.match(rowHtmlById['ord-multi-2'], /oc-detail-actual"[^>]*>Nhập TT \/ Đã thu</);
  assert.match(rowHtmlById['ord-multi-2'], /class="btn btn-primary oc-save"/);

  // Mô phỏng nhập liệu trên row và đổi Trạng thái ở đơn cũ -> KHÔNG mất 3 giá trị vừa nhập
  const makeRow = (id, actualVal, paidVal, dateVal, statusVal = 'Đã Thanh Toán') => {
    const actualEl = { value: actualVal };
    const paidEl = { value: paidVal };
    const dateEl = { value: dateVal };
    const statusEl = {
      value: statusVal,
      className: '',
      closest: sel => (sel === 'tr' ? row : null)
    };
    const row = {
      dataset: { id },
      querySelector: sel => {
        if (sel === '.oc-actual') return actualEl;
        if (sel === '.oc-customer-paid') return paidEl;
        if (sel === '.oc-payment-date') return dateEl;
        if (sel === '.oc-status') return statusEl;
        if (sel === '.oc-save') return { disabled: false, isConnected: true, classList: { toggle() {} } };
        return null;
      }
    };
    statusEl.closest = sel => (sel === 'tr' || sel === '#orderCheckModal .oc-status' ? (sel === 'tr' ? row : statusEl) : null);
    return { row, statusEl };
  };

  fetchCalls.length = 0;
  cacheCleared = false;
  pagedRendered = false;

  const singleMock = makeRow('ord-single', '1200000', '1200000', '2026-12-11', 'Đã Thanh Toán');
  await Promise.all((docListeners.change || []).map(fn => fn({
    target: {
      id: '',
      value: 'Đã Thanh Toán',
      className: '',
      matches: () => false,
      closest: sel => (sel === '#orderCheckModal .oc-status' ? singleMock.statusEl : sel === 'tr' ? singleMock.row : null)
    }
  })));
  const singlePut = fetchCalls.find(c => c.url === '/api/orders/update/ord-single');
  assert.ok(singlePut);
  assert.equal(singlePut.body['Thực Thu'], 1200000);
  assert.equal(singlePut.body['KH Thanh Toán'], 1200000);
  assert.equal(singlePut.body['Ngày KH thanh toán'], '11/12/2026');
  assert.equal(singlePut.body['Còn lại'], 0);
  assert.equal(singlePut.body['TÌNH TRẠNG'], 'Đã Thanh Toán');
  assert.equal(cacheCleared, true);
  assert.equal(pagedRendered, true);

  // Mô phỏng bấm Lưu ở đơn 1 dòng chiTietSanPham -> gọi PATCH /cong-no-chi-tiet với capNhatNgayThanhToan: true
  fetchCalls.length = 0;
  const multi1Mock = makeRow('ord-multi-1', '650000', '650000', '2026-12-11');
  const saveBtn1 = { closest: () => multi1Mock.row };
  (docListeners.click || []).forEach(fn => fn({
    target: {
      closest: sel => {
        if (sel === '#orderCheckModal tr[data-id]') return multi1Mock.row;
        if (sel === '.oc-save') return saveBtn1;
        return null;
      }
    }
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  const multi1Patch = fetchCalls.find(c => c.url === '/api/orders/ord-multi-1/cong-no-chi-tiet');
  assert.ok(multi1Patch);
  assert.equal(multi1Patch.method, 'PATCH');
  assert.equal(multi1Patch.body.ngayThanhToan, '2026-12-11');
  assert.equal(multi1Patch.body.capNhatNgayThanhToan, true);
  assert.deepEqual(multi1Patch.body.chiTiet, [
    { maDong: 'd1', phaiThuCu: 500000, phaiThuKhach: 650000, daThuCu: 0, daThuKhach: 650000 }
  ]);
  assert.equal(allOrders.find(o => o._id === 'ord-multi-1')['Ngày KH thanh toán'], '11/12/2026');

  // Mô phỏng đơn 2+ dòng chiTietSanPham: đổi ngày trên dòng và bấm Lưu -> cập nhật 'Ngày KH thanh toán'
  fetchCalls.length = 0;
  const multi2DateMock = makeRow('ord-multi-2', '900000', '0', '2026-12-11');
  (docListeners.click || []).forEach(fn => fn({
    target: {
      closest: sel => {
        if (sel === '#orderCheckModal tr[data-id]') return multi2DateMock.row;
        if (sel === '.oc-save') return { closest: () => multi2DateMock.row };
        return null;
      }
    }
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  const multi2DatePut = fetchCalls.find(c => c.url === '/api/orders/update/ord-multi-2');
  assert.ok(multi2DatePut);
  assert.equal(multi2DatePut.body['Ngày KH thanh toán'], '11/12/2026');

  // Mô phỏng mở panel chi tiết cho đơn 2+ dòng và lưu Thực thu + Đã thanh toán + Ngày thanh toán
  fetchCalls.length = 0;
  const actualInputs = [{ value: '450000' }, { value: '550000' }];
  const paidInputs = [{ value: '450000' }, { value: '300000' }];
  const detailDateInput = { value: '2026-12-11' };
  const detailSaveBtn = { disabled: false, listeners: {}, addEventListener(e, cb) { this.listeners[e] = cb; } };
  const detailContentEl = {
    innerHTML: '',
    textContent: '',
    addEventListener() {},
    querySelector: sel => {
      if (sel === '.oc-detail-date') return detailDateInput;
      if (sel === '.oc-detail-save') return detailSaveBtn;
      if (sel === '.oc-detail-error') return { textContent: '' };
      if (sel === '.oc-detail-total-actual') return { textContent: '' };
      if (sel === '.oc-detail-total-paid') return { textContent: '' };
      if (sel === '.oc-detail-close') return { addEventListener() {} };
      return null;
    },
    querySelectorAll: sel => {
      if (sel === '.oc-detail-value') return actualInputs;
      if (sel === '.oc-detail-paid') return paidInputs;
      return [];
    }
  };
  const detailRowEl = {
    isConnected: true,
    classList: { contains: c => c === 'oc-detail-row' },
    querySelector: sel => (sel === '.oc-detail-content' ? detailContentEl : null),
    remove() {}
  };
  const multi2RowEl = {
    dataset: { id: 'ord-multi-2' },
    nextElementSibling: null,
    insertAdjacentHTML() { this.nextElementSibling = detailRowEl; },
    querySelector: sel => {
      if (sel === '.oc-detail-actual') return { setAttribute() {} };
      if (sel === '.oc-payment-date') return { value: '' };
      return null;
    }
  };
  (docListeners.click || []).forEach(fn => fn({
    target: {
      closest: sel => {
        if (sel === '#orderCheckModal tr[data-id]') return multi2RowEl;
        if (sel === '.oc-detail-actual, .oc-detail-trigger') return { setAttribute() {} };
        return null;
      }
    }
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(detailContentEl.innerHTML, /oc-detail-paid/);
  assert.match(detailContentEl.innerHTML, /oc-detail-date/);
  await detailSaveBtn.listeners.click({ currentTarget: detailSaveBtn });
  const multi2Patch = fetchCalls.find(c => c.url === '/api/orders/ord-multi-2/cong-no-chi-tiet');
  assert.ok(multi2Patch);
  assert.equal(multi2Patch.body.ngayThanhToan, '2026-12-11');
  assert.equal(multi2Patch.body.capNhatNgayThanhToan, true);
  assert.deepEqual(multi2Patch.body.chiTiet, [
    { maDong: 'm1', phaiThuCu: 400000, phaiThuKhach: 450000, daThuCu: 0, daThuKhach: 450000 },
    { maDong: 'm2', phaiThuCu: 500000, phaiThuKhach: 550000, daThuCu: 0, daThuKhach: 300000 }
  ]);
}

async function kiemTraPaymentDate() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'payment-date.js'), 'utf8');
  let injectedHtml = '';
  let inputEl = null;

  const grid1 = { insertAdjacentHTML() { throw new Error('Should inject into last .order-finance-grid'); } };
  const grid2 = {
    insertAdjacentHTML(_pos, html) {
      injectedHtml = html;
      const valMatch = html.match(/value="([^"]*)"/);
      inputEl = {
        value: valMatch ? valMatch[1] : '',
        disabled: /\sdisabled(?:=|>|\s)/.test(html),
        dataset: {},
        addEventListener() {}
      };
    }
  };

  const sandbox = {
    window: {
      showDetail: async () => {},
      ketXuathChiTietDonHangHienTai: () => { inputEl = null; injectedHtml = ''; }
    },
    currentOrder: {
      'Ngày KH thanh toán': '',
      chiTietSanPham: [
        { thanhToanKhach: [{ ngay: '2026-12-03', soTien: 100000 }] },
        { thanhToanKhach: [{ ngay: '2026-12-11', soTien: 200000 }] }
      ]
    },
    dangSuaChiTietDon: false,
    document: {
      querySelectorAll: sel => (sel === '#modalBody .order-finance-grid' ? [grid1, grid2] : []),
      getElementById: id => (id === 'orderPaymentDate' ? inputEl : null)
    }
  };
  sandbox.window.document = sandbox.document;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'public/js/payment-date.js' });

  await sandbox.window.showDetail('ord-1');
  assert.match(injectedHtml, /id="orderPaymentDate"/);
  assert.equal(inputEl.value, '2026-12-11');
  assert.equal(inputEl.dataset.saveValue, '11/12/2026');
  assert.equal(inputEl.disabled, true);

  // Khi gọi ketXuathChiTietDonHangHienTai lúc đang cho phép sửa
  sandbox.currentOrder = { 'Ngày KH thanh toán': '05/12/2026' };
  sandbox.dangSuaChiTietDon = true;
  sandbox.window.ketXuathChiTietDonHangHienTai();
  assert.equal(inputEl.value, '2026-12-05');
  assert.equal(inputEl.dataset.saveValue, '05/12/2026');
  assert.equal(inputEl.disabled, false);
}

Promise.all([
  kiemTraBackendDongBoNgayThanhToan(),
  kiemTraFrontendOrderCheck(),
  kiemTraPaymentDate()
])
  .then(() => console.log('Đạt: đồng bộ Thực thu, Đã thanh toán và Ngày thanh toán từ Kiểm Tra sang Chi tiết đơn hàng.'))
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
