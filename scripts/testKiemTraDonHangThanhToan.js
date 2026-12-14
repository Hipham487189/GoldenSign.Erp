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

async function kiemTraBackendBaoThanhToan() {
  const serverSrc = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  const checkStart = serverSrc.indexOf("app.get('/api/orders/check'");
  const checkEnd = serverSrc.indexOf("\napp.get('/api/orders/check-notes'", checkStart);
  assert.ok(checkStart >= 0 && checkEnd > checkStart);

  const goStart = serverSrc.indexOf("app.post('/api/orders/:id/history/go-bao-thanh-toan'");
  assert.ok(goStart >= 0);

  let checkHandler;
  let goHandler;
  let lastAggregates = [];
  const histories = [
    { _id: 'h1', orderId: 'valid-bao', action: 'BAO_THANH_TOAN', changedAt: new Date('2026-12-10T05:00:00Z') },
    { _id: 'h2', orderId: 'valid-go', action: 'BAO_THANH_TOAN', changedAt: new Date('2026-12-10T05:00:00Z') },
    { _id: 'h3', orderId: 'valid-go', action: 'GO_BAO_THANH_TOAN', changedAt: new Date('2026-12-11T05:00:00Z') }
  ];

  const makeQueryChain = result => ({
    sort() { return this; },
    select() { return this; },
    lean: async () => result
  });

  const ctx = {
    app: {
      get: (...args) => { checkHandler = args.at(-1); },
      post: (...args) => { goHandler = args.at(-1); }
    },
    requireAuth() {},
    requirePermission: () => () => {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: ['view_orders', 'manage_orders'] } }),
    buildOrderFilter: () => ({ archivedAt: null }),
    escapeRegex: s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    dieuKienDonCoSanPhamKichHoat: () => ({ $or: [{ 'TÌNH TRẠNG': /Đã Kích Hoạt/i }] }),
    orderDebtExpression: () => ({ $max: [0, { $subtract: ['$Thực Thu', '$KH Thanh Toán'] }] }),
    sanitizeOrderForUser: don => don,
    mongoose: { Types: { ObjectId: { isValid: id => String(id).startsWith('valid-') } } },
    DonHang: {
      aggregate: pipeline => {
        lastAggregates.push(pipeline);
        const result = pipeline.some(stage => stage.$count) ? [{ total: 0 }] : [];
        return { option: async () => result };
      },
      distinct: () => ({ maxTimeMS: async () => [] }),
      findOne: query => {
        const idCond = (query.$and || []).find(c => c && c._id);
        const found = idCond && String(idCond._id).startsWith('valid-') && idCond._id !== 'valid-missing' ? { _id: idCond._id } : null;
        return { select: () => ({ lean: async () => found }) };
      }
    },
    OrderHistory: {
      findOne: query => {
        const list = histories
          .filter(h => h.orderId === query.orderId && query.action.$in.includes(h.action))
          .sort((a, b) => b.changedAt - a.changedAt);
        return makeQueryChain(list[0] || null);
      },
      create: async doc => {
        const created = { _id: `h-${histories.length + 1}`, ...doc };
        histories.push(created);
        return created;
      }
    },
    console
  };

  vm.runInNewContext(serverSrc.slice(checkStart, checkEnd), ctx);
  vm.runInNewContext(serverSrc.slice(goStart), ctx);

  const callReq = async (handler, req) => {
    let resBody;
    const res = {
      statusCode: 200,
      status(code) { this.statusCode = code; return this; },
      json(data) { resBody = data; return this; }
    };
    await handler(req, res);
    return { status: res.statusCode, body: resBody };
  };

  // 1. Kiểm tra pipeline GET /api/orders/check?type=reported
  lastAggregates = [];
  const checkRes = await callReq(checkHandler, { query: { type: 'reported', excludeCancelled: '1' }, auth: {} });
  assert.equal(checkRes.status, 200);
  const reportedPipeline = lastAggregates[0];
  const lookupStage = reportedPipeline.find(s => s.$lookup);
  assert.ok(lookupStage);
  assert.deepEqual(
    JSON.parse(JSON.stringify(lookupStage.$lookup.pipeline[0].$match.$expr.$and[1])),
    { $in: ['$action', ['BAO_THANH_TOAN', 'GO_BAO_THANH_TOAN']] }
  );
  assert.deepEqual(JSON.parse(JSON.stringify(lookupStage.$lookup.pipeline[1].$sort)), { changedAt: -1, _id: -1 });
  assert.ok(reportedPipeline.some(s => s.$match && s.$match.daBaoThanhToan === true));

  // Mô phỏng logic lọc 4 tình huống nghiệp vụ trên biểu thức daBaoThanhToan
  const danhGiaHienThiBaoTT = ({ lichSuMoiNhat, conNo, hinhThucTT }) => {
    const daBaoGoc = lichSuMoiNhat === 'BAO_THANH_TOAN';
    const dangChuaTT = conNo > 0 || /^\s*chưa\s+thanh\s+toán\s*$/i.test(String(hinhThucTT || ''));
    return daBaoGoc && dangChuaTT;
  };
  assert.equal(danhGiaHienThiBaoTT({ lichSuMoiNhat: 'BAO_THANH_TOAN', conNo: 600000, hinhThucTT: 'Chưa Thanh Toán' }), true);
  assert.equal(danhGiaHienThiBaoTT({ lichSuMoiNhat: 'BAO_THANH_TOAN', conNo: 0, hinhThucTT: 'Chuyển Khoản' }), false);
  assert.equal(danhGiaHienThiBaoTT({ lichSuMoiNhat: 'GO_BAO_THANH_TOAN', conNo: 600000, hinhThucTT: 'Chưa Thanh Toán' }), false);
  assert.equal(danhGiaHienThiBaoTT({ lichSuMoiNhat: 'BAO_THANH_TOAN', conNo: 0, hinhThucTT: 'Chưa Thanh Toán' }), true);

  // 2. Kiểm tra POST /api/orders/:id/history/go-bao-thanh-toan
  const badIdRes = await callReq(goHandler, { params: { id: 'bad-id' }, body: {}, auth: {} });
  assert.equal(badIdRes.status, 400);

  const notFoundRes = await callReq(goHandler, { params: { id: 'valid-missing' }, body: {}, auth: {} });
  assert.equal(notFoundRes.status, 404);

  const goOkRes = await callReq(goHandler, { params: { id: 'valid-bao' }, body: {}, auth: { username: 'admin' }, ip: '127.0.0.1' });
  assert.equal(goOkRes.status, 201);
  assert.equal(goOkRes.body.success, true);
  assert.equal(goOkRes.body.data.history.action, 'GO_BAO_THANH_TOAN');
  assert.equal(goOkRes.body.data.history.changes[0].field, 'Thanh toán');
  assert.match(goOkRes.body.data.noiDung, /^Gỡ khỏi Báo Thanh Toán /);
  // Lịch sử BAO_THANH_TOAN cũ vẫn được giữ nguyên
  assert.equal(histories.some(h => h.orderId === 'valid-bao' && h.action === 'BAO_THANH_TOAN'), true);

  // Gọi lại lần 2 -> không ghi trùng bản ghi
  const countTruoc = histories.length;
  const goAgainRes = await callReq(goHandler, { params: { id: 'valid-bao' }, body: {}, auth: { username: 'admin' } });
  assert.equal(goAgainRes.status, 200);
  assert.equal(goAgainRes.body.data.daGoTruocDo, true);
  assert.equal(histories.length, countTruoc);
}

async function kiemTraFrontendGoBaoThanhToan() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'order-check.js'), 'utf8');
  const { docListeners, createEl } = makeFakeDom();
  const tabInactive = createEl('button');
  tabInactive.dataset = { type: 'inactive' };
  const tabReported = createEl('button');
  tabReported.dataset = { type: 'reported' };
  const tabButtons = [tabInactive, tabReported];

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
    ocBulkUnreport: createEl('button', { id: 'ocBulkUnreport' }),
    ocSelCount: createEl('strong', { id: 'ocSelCount' }),
    ocSelectAll: null,
    ocBody: createEl('div', { id: 'ocBody' }),
    ocRun: createEl('button', { id: 'ocRun' })
  };
  ids.ocHideCancelled.checked = true;
  ids.ocBody.querySelectorAll = () => [];
  ids.ocBody.querySelector = () => null;
  ids.orderCheckModal.querySelectorAll = sel => (sel === '.order-check-tabs button' ? tabButtons : []);

  let reportedItems = [
    {
      _id: 'rep-1',
      'Mã Đơn Hàng': 'GS006497',
      'Ngày Đăng Ký': '01/10/2026',
      'Thành Tiền': 750000,
      'Thực Thu': 600000,
      'KH Thanh Toán': 0,
      'Ngày KH thanh toán': '',
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Hình Thức Thanh Toán': 'Chưa Thanh Toán',
      ngayBaoThanhToan: '2026-12-10T05:22:51.000Z',
      laDonNhieuSanPham: false
    },
    {
      _id: 'rep-2',
      'Mã Đơn Hàng': 'GS006500',
      'Ngày Đăng Ký': '02/10/2026',
      'Thành Tiền': 500000,
      'Thực Thu': 500000,
      'KH Thanh Toán': 0,
      'Ngày KH thanh toán': '',
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Hình Thức Thanh Toán': 'Chưa Thanh Toán',
      ngayBaoThanhToan: '2026-12-10T06:00:00.000Z',
      laDonNhieuSanPham: false
    }
  ];

  const fetchCalls = [];
  const sandbox = {
    window: {},
    API_URL: '/api/orders',
    getProductStatusOptions: () => ['Đã Kích Hoạt', 'Đã Thanh Toán'],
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
      fetchCalls.push({ url, method: options.method || 'GET' });
      if (url.startsWith('/api/orders/check?')) {
        const params = new URLSearchParams(url.split('?')[1]);
        const list = params.get('type') === 'reported' ? reportedItems : [];
        return { ok: true, json: async () => ({ success: true, data: { type: params.get('type'), total: list.length, suppliers: [], items: structuredClone(list) } }) };
      }
      if (url.endsWith('/history/go-bao-thanh-toan')) {
        const id = url.split('/')[3];
        reportedItems = reportedItems.filter(item => item._id !== id);
        return { ok: true, json: async () => ({ success: true, data: { noiDung: 'Gỡ khỏi Báo Thanh Toán' } }) };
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

  // Chuyển sang tab "Đã Báo Thanh Toán"
  tabReported.listeners.click.forEach(fn => fn());
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.match(ids.ocBody.innerHTML, /oc-unreport-payment/);
  assert.doesNotMatch(ids.ocBody.innerHTML, /oc-report-payment/);

  // Chọn 1 dòng -> hiện nút #ocBulkUnreport
  const row1 = { dataset: { id: 'rep-1' } };
  (docListeners.change || []).forEach(fn => fn({
    target: {
      id: '',
      checked: true,
      matches: sel => sel === '#orderCheckModal .oc-select',
      closest: sel => (sel === 'tr' ? row1 : null)
    }
  }));
  assert.equal(ids.ocBulk.hidden, false);
  assert.equal(ids.ocBulkUnreport.hidden, false);

  // Bấm nút Gỡ báo trên dòng rep-1
  fetchCalls.length = 0;
  const unreportBtn = { disabled: false, isConnected: true };
  (docListeners.click || []).forEach(fn => fn({
    target: {
      closest: sel => {
        if (sel === '#orderCheckModal tr[data-id]') return row1;
        if (sel === '.oc-unreport-payment') return unreportBtn;
        return null;
      }
    }
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(fetchCalls.some(c => c.url === '/api/orders/rep-1/history/go-bao-thanh-toan' && c.method === 'POST'), true);
  assert.equal(fetchCalls.some(c => c.url.startsWith('/api/orders/check?type=reported')), true);
  assert.equal(reportedItems.length, 1);

  // Chọn dòng còn lại (rep-2) và bấm nút Gỡ khỏi Báo TT hàng loạt
  const row2 = { dataset: { id: 'rep-2' } };
  (docListeners.change || []).forEach(fn => fn({
    target: {
      id: '',
      checked: true,
      matches: sel => sel === '#orderCheckModal .oc-select',
      closest: sel => (sel === 'tr' ? row2 : null)
    }
  }));
  fetchCalls.length = 0;
  (docListeners.click || []).forEach(fn => fn({
    target: {
      closest: sel => (sel === '#ocBulkUnreport' ? ids.ocBulkUnreport : null)
    }
  }));
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(fetchCalls.some(c => c.url === '/api/orders/rep-2/history/go-bao-thanh-toan' && c.method === 'POST'), true);
  assert.equal(reportedItems.length, 0);
}

Promise.all([
  kiemTraBackendDongBoNgayThanhToan(),
  kiemTraFrontendOrderCheck(),
  kiemTraPaymentDate(),
  kiemTraBackendBaoThanhToan(),
  kiemTraFrontendGoBaoThanhToan()
])
  .then(() => console.log('Đạt: đồng bộ Thực thu, Đã thanh toán, Ngày thanh toán và cơ chế loại khỏi Báo Thanh Toán.'))
  .catch(err => {
    console.error(err);
    process.exitCode = 1;
  });
