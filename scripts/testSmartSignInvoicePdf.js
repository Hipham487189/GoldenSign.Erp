const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const mongoose = require('mongoose');
const {
  tinhMaTrangThaiHoaDon,
  coTheDungPdfDaLuu,
  canCapNhatPdfKhiDongBo,
  laBufferPdfHopLe
} = require('../services/smartSignInvoiceStatus');

const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

function extractRouteBlock(startMarker) {
  const start = serverSource.indexOf(startMarker);
  const end = serverSource.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start, `Không tìm thấy route block: ${startMarker}`);
  return serverSource.slice(start, end + 4);
}

function makePdfBuffer(label) {
  return Buffer.from(`%PDF-1.4\n% ${label}\n%%EOF`);
}

function testHelpers() {
  assert.equal(tinhMaTrangThaiHoaDon({ 'SmartSign TTHDon': 3, 'Trạng Thái Hóa Đơn': 'Chưa ký' }), 3);
  assert.equal(tinhMaTrangThaiHoaDon({ 'Trạng Thái Hóa Đơn': 'Đã cấp mã' }), 3);
  assert.equal(tinhMaTrangThaiHoaDon({ 'Trạng Thái Hóa Đơn': 'Đã gửi' }), 2);
  assert.equal(tinhMaTrangThaiHoaDon({ 'Trạng Thái Hóa Đơn': 'Đã ký' }), 1);
  assert.equal(tinhMaTrangThaiHoaDon({ 'Trạng Thái Hóa Đơn': 'Đã tạo trên SmartSign' }), 0);

  // Đơn cũ đã cấp mã nhưng cache FileRef chưa có Source -> không được dùng cache cũ
  assert.equal(coTheDungPdfDaLuu({
    'Trạng Thái Hóa Đơn': 'Đã cấp mã',
    'SmartSign TTHDon': 3,
    'SmartSign PDF FileRef': 'gridfs://draft-old'
  }), false);

  // Cache là draft -> không được dùng khi đã cấp mã
  assert.equal(coTheDungPdfDaLuu({
    'Trạng Thái Hóa Đơn': 'Đã cấp mã',
    'SmartSign TTHDon': 3,
    'SmartSign PDF FileRef': 'gridfs://draft-1',
    'SmartSign PDF Source': 'draft',
    'SmartSign PDF TTHDon': 0
  }), false);

  // Cache official nhưng mới ở trạng thái Đã ký (1) trong khi đơn đã lên Đã cấp mã (3)
  assert.equal(coTheDungPdfDaLuu({
    'Trạng Thái Hóa Đơn': 'Đã cấp mã',
    'SmartSign TTHDon': 3,
    'SmartSign PDF FileRef': 'gridfs://signed-1',
    'SmartSign PDF Source': 'official',
    'SmartSign PDF TTHDon': 1
  }), false);

  // Cache official ở trạng thái 3 -> hợp lệ khi không forceRefresh
  const officialOrder = {
    'Trạng Thái Hóa Đơn': 'Đã cấp mã',
    'SmartSign TTHDon': 3,
    'SmartSign PDF FileRef': 'gridfs://official-3',
    'SmartSign PDF Source': 'official',
    'SmartSign PDF TTHDon': 3
  };
  assert.equal(coTheDungPdfDaLuu(officialOrder, false), true);
  assert.equal(coTheDungPdfDaLuu(officialOrder, true), false);

  assert.equal(canCapNhatPdfKhiDongBo({ 'SmartSign PDF Available': true, 'SmartSign PDF FileRef': 'gridfs://draft' }, 3), true);
  assert.equal(canCapNhatPdfKhiDongBo({ 'SmartSign PDF FileRef': 'gridfs://signed', 'SmartSign PDF Source': 'official', 'SmartSign PDF TTHDon': 1 }, 3), true);
  assert.equal(canCapNhatPdfKhiDongBo({ 'SmartSign PDF FileRef': 'gridfs://official', 'SmartSign PDF Source': 'official', 'SmartSign PDF TTHDon': 3 }, 3), false);
  assert.equal(canCapNhatPdfKhiDongBo({ 'SmartSign PDF FileRef': 'gridfs://draft' }, 0), false);

  assert.equal(laBufferPdfHopLe(makePdfBuffer('ok'), 'application/pdf'), true);
  assert.equal(laBufferPdfHopLe(Buffer.from('{"error":"not pdf"}'), 'application/json'), false);
  assert.equal(laBufferPdfHopLe(Buffer.from('<html>not pdf</html>'), 'application/pdf'), false);
}

async function testGetInvoicePdfRoute() {
  const block = extractRouteBlock("app.get('/api/invoice/pdf'");
  const orderId1 = '64b000000000000000000001';
  const orderId2 = '64b000000000000000000002';

  const fileStore = new Map([
    ['ref-draft-legacy', makePdfBuffer('LEGACY_DRAFT')],
    ['ref-draft-2', makePdfBuffer('UNSIGNED_DRAFT')]
  ]);
  const orders = {
    [orderId1]: {
      _id: orderId1,
      'Mã Đơn Hàng': 'DH-BAOCHI-01',
      'SmartSign MBMat': 'MB01',
      'SmartSign TTHDon': 3,
      'Trạng Thái Hóa Đơn': 'Đã cấp mã',
      'SmartSign PDF Available': true,
      'SmartSign PDF FileRef': 'ref-draft-legacy',
      'SmartSign PDF Payload': { TTChung: { MBMat: 'MB01' } }
    },
    [orderId2]: {
      _id: orderId2,
      'Mã Đơn Hàng': 'DH-CHUAKY-02',
      'SmartSign MBMat': 'MB02',
      'SmartSign TTHDon': 0,
      'Trạng Thái Hóa Đơn': 'Đã tạo trên SmartSign',
      'SmartSign PDF Available': true,
      'SmartSign PDF FileRef': 'ref-draft-2',
      'SmartSign PDF Source': 'draft',
      'SmartSign PDF TTHDon': 0,
      'SmartSign PDF Payload': { TTChung: { MBMat: 'MB02' } }
    }
  };

  let refCounter = 1;
  let getPdfCalls = 0;
  let getPdfDraftCalls = 0;
  let simulateGetPdfFail = false;
  let handler;

  const context = {
    app: { get(url, mw1, mw2, fn) { handler = fn; } },
    mongoose,
    requireAuth() {},
    requirePermission() {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: ['view_orders'] } }),
    buildOrderFilter: () => ({}),
    tinhMaTrangThaiHoaDon,
    coTheDungPdfDaLuu,
    laBufferPdfHopLe,
    getSmartSignToken: async () => 'token-123',
    docTepNang: async ref => (fileStore.has(ref) ? { buffer: fileStore.get(ref) } : null),
    luuTepNang: async ({ buffer }) => {
      const ref = `ref-new-${refCounter++}`;
      fileStore.set(ref, buffer);
      return ref;
    },
    DonHang: {
      findOne(filter) {
        const cond = filter.$and[1];
        return {
          select() { return this; },
          async lean() {
            if (cond._id) return orders[cond._id] ? { ...orders[cond._id] } : null;
            return Object.values(orders).find(o => o['SmartSign MBMat'] === cond['SmartSign MBMat']) || null;
          }
        };
      },
      async updateOne(filter, update) {
        const order = orders[filter._id];
        if (order && update.$set) Object.assign(order, update.$set);
      }
    },
    axios: {
      async get(url) {
        assert.match(url, /HDon\/GetPDF$/);
        getPdfCalls += 1;
        if (simulateGetPdfFail) {
          const err = new Error('SmartSign GetPDF unavailable');
          err.response = { status: 404 };
          throw err;
        }
        return {
          data: makePdfBuffer(`OFFICIAL_${getPdfCalls}`),
          headers: { 'content-type': 'application/pdf' }
        };
      },
      async post(url) {
        assert.match(url, /HDon\/GetPDFDraft$/);
        getPdfDraftCalls += 1;
        return {
          data: makePdfBuffer(`DRAFT_FALLBACK_${getPdfDraftCalls}`),
          headers: { 'content-type': 'application/pdf' }
        };
      }
    },
    Buffer,
    console
  };
  vm.runInNewContext(block, context);

  async function callPdf(query) {
    const headers = {};
    let sent;
    let statusCode = 200;
    const res = {
      set(k, v) { headers[k] = v; },
      status(c) { statusCode = c; return this; },
      send(b) { sent = b; return this; },
      json(d) { sent = d; return this; }
    };
    await handler({ query, auth: {} }, res);
    return { status: statusCode, headers, body: sent };
  }

  // 1. Đơn Đã cấp mã có cache draft cũ -> bỏ qua cache cũ, gọi GetPDF và lưu official
  const r1 = await callPdf({ orderId: orderId1, MBMat: 'MB01' });
  assert.equal(r1.status, 200);
  assert.equal(getPdfCalls, 1);
  assert.equal(getPdfDraftCalls, 0);
  assert.equal(r1.headers['X-SmartSign-PDF-Source'], 'official');
  assert.equal(r1.headers['X-SmartSign-PDF-TTHDon'], '3');
  assert.match(r1.body.toString('utf8'), /OFFICIAL_1/);
  assert.equal(orders[orderId1]['SmartSign PDF Source'], 'official');
  assert.equal(orders[orderId1]['SmartSign PDF TTHDon'], 3);

  // 2. Lần 2 trên cùng đơn đã có cache official TTHDon=3 -> dùng cache, không gọi GetPDF
  const r2 = await callPdf({ orderId: orderId1, MBMat: 'MB01' });
  assert.equal(r2.status, 200);
  assert.equal(getPdfCalls, 1);
  assert.match(r2.body.toString('utf8'), /OFFICIAL_1/);

  // 3. refresh=1 -> bắt buộc tải lại từ SmartSign
  const r3 = await callPdf({ orderId: orderId1, MBMat: 'MB01', refresh: '1' });
  assert.equal(r3.status, 200);
  assert.equal(getPdfCalls, 2);
  assert.match(r3.body.toString('utf8'), /OFFICIAL_2/);

  // 4. Đơn Đã cấp mã khi GetPDF lỗi và refresh=1 -> KHÔNG fallback sang GetPDFDraft
  simulateGetPdfFail = true;
  const r4 = await callPdf({ orderId: orderId1, MBMat: 'MB01', refresh: '1' });
  assert.equal(r4.status, 502);
  assert.equal(getPdfDraftCalls, 0);

  // 5. Đơn chưa ký (TTHDon=0) khi GetPDF lỗi -> fallback sang GetPDFDraft
  const r5 = await callPdf({ orderId: orderId2, MBMat: 'MB02' });
  assert.equal(r5.status, 200);
  assert.equal(getPdfDraftCalls, 1);
  assert.equal(r5.headers['X-SmartSign-PDF-Source'], 'draft');
  assert.match(r5.body.toString('utf8'), /DRAFT_FALLBACK_1/);
}

async function testSyncStatusesRoute() {
  const block = extractRouteBlock("app.post('/api/invoice/sync-statuses'");
  const id1 = new mongoose.Types.ObjectId().toString();
  const id2 = new mongoose.Types.ObjectId().toString();
  const orders = {
    [id1]: {
      _id: id1,
      'Mã Đơn Hàng': 'DH-SYNC-1',
      'SmartSign MBMat': 'MB-SYNC-1',
      'SmartSign PDF Available': true,
      'SmartSign TTHDon': 0,
      'SmartSign PDF FileRef': 'old-draft-ref-1'
    },
    [id2]: {
      _id: id2,
      'Mã Đơn Hàng': 'DH-SYNC-2',
      'SmartSign MBMat': 'MB-SYNC-2',
      'SmartSign PDF Available': true,
      'SmartSign TTHDon': 0,
      'SmartSign PDF FileRef': 'old-draft-ref-2'
    }
  };
  let handler;

  const context = {
    app: { post(url, mw1, mw2, fn) { handler = fn; } },
    mongoose,
    requireAuth() {},
    requirePermission() {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: ['view_orders'] } }),
    buildOrderFilter: () => ({}),
    extractSmartSignInvoice: d => d,
    smartSignStatusLabel: code => ({ 3: 'Đã cấp mã' }[code] || String(code)),
    canCapNhatPdfKhiDongBo,
    laBufferPdfHopLe,
    getSmartSignToken: async () => 'token-sync',
    luuTepNang: async ({ fileName }) => `new-ref-${fileName}`,
    DonHang: {
      find() {
        return {
          select() { return this; },
          async lean() { return Object.values(orders); }
        };
      },
      async updateOne(filter, updateOp) {
        const order = orders[String(filter._id)];
        if (order && updateOp.$set) Object.assign(order, updateOp.$set);
        if (order && updateOp.$unset) {
          Object.keys(updateOp.$unset).forEach(k => { delete order[k]; });
        }
      }
    },
    axios: {
      async get(url, opts) {
        if (url.endsWith('GetInvoiceInfo')) {
          return { data: { TTHDon: 3, MTCuu: 'MC1', SHDon: '0001' } };
        }
        if (url.endsWith('GetPDF')) {
          if (opts.params.MBMat === 'MB-SYNC-2') {
            const err = new Error('Not ready');
            err.response = { status: 404 };
            throw err;
          }
          return { data: makePdfBuffer('SYNC_OFFICIAL'), headers: { 'content-type': 'application/pdf' } };
        }
        throw new Error(`Unexpected URL ${url}`);
      }
    },
    Buffer,
    console
  };
  vm.runInNewContext(block, context);

  let payload;
  const res = {
    statusCode: 200,
    status(c) { this.statusCode = c; return this; },
    json(d) { payload = d; return this; }
  };
  await handler({ body: { orderIds: [id1, id2] }, auth: {} }, res);
  assert.equal(res.statusCode, 200);
  const res1 = payload.data.find(x => x.orderId === id1);
  const res2 = payload.data.find(x => x.orderId === id2);
  assert.equal(res1.pdfUpdated, true);
  assert.equal(res1.pdfSource, 'official');
  assert.equal(orders[id1]['SmartSign PDF Source'], 'official');
  assert.equal(orders[id1]['SmartSign PDF TTHDon'], 3);
  assert.equal(orders[id1]['SmartSign PDF FileRef'], 'new-ref-DH-SYNC-1-hoadon.pdf');

  // Đơn 2 GetPDF lỗi khi sync -> xóa cache draft cũ
  assert.equal(res2.pdfUpdated, false);
  assert.equal(orders[id2]['SmartSign PDF FileRef'], undefined);
  assert.equal(orders[id2]['SmartSign PDF Source'], undefined);
}

async function testPdfDraftDoesNotOverwriteOfficial() {
  const block = extractRouteBlock("app.post('/api/invoice/pdf-draft'");
  const signedId = '64b000000000000000000010';
  const draftId = '64b000000000000000000011';
  const orders = {
    [signedId]: {
      _id: signedId,
      'SmartSign MBMat': 'MB-SIGNED',
      'SmartSign TTHDon': 3,
      'Trạng Thái Hóa Đơn': 'Đã cấp mã',
      'SmartSign PDF FileRef': 'official-ref-keep',
      'SmartSign PDF Source': 'official',
      'SmartSign PDF TTHDon': 3
    },
    [draftId]: {
      _id: draftId,
      'SmartSign MBMat': 'MB-DRAFT',
      'SmartSign TTHDon': 0,
      'Trạng Thái Hóa Đơn': 'Đã tạo trên SmartSign'
    }
  };
  let handler;

  const context = {
    app: { post(url, mw1, mw2, fn) { handler = fn; } },
    mongoose,
    requireAuth() {},
    requirePermission() {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin', permissions: ['manage_orders'] } }),
    buildOrderFilter: () => ({}),
    quyenMa: () => true,
    tinhMaTrangThaiHoaDon,
    getSmartSignToken: async () => 'token-draft',
    luuTepNang: async ({ fileName }) => `saved-${fileName}`,
    DonHang: {
      findOne(filter) {
        const id = filter.$and[1]._id;
        return {
          select() { return this; },
          async lean() { return orders[id] ? { ...orders[id] } : null; }
        };
      },
      async updateOne(filter, updateOp) {
        const order = orders[filter._id];
        if (order && updateOp.$set) Object.assign(order, updateOp.$set);
      }
    },
    axios: {
      async post() {
        return { data: makePdfBuffer('DRAFT_BODY'), headers: { 'content-type': 'application/pdf' } };
      }
    },
    Buffer,
    console
  };
  vm.runInNewContext(block, context);

  async function callDraft(orderId, mbMat) {
    let statusCode = 200;
    const res = {
      set() {},
      status(c) { statusCode = c; return this; },
      send() { return this; },
      json() { return this; }
    };
    await handler({ body: { orderId, invoicePayload: { TTChung: { MBMat: mbMat } } }, auth: {} }, res);
    return statusCode;
  }

  assert.equal(await callDraft(signedId, 'MB-SIGNED'), 200);
  assert.equal(orders[signedId]['SmartSign PDF FileRef'], 'official-ref-keep');
  assert.equal(orders[signedId]['SmartSign PDF Source'], 'official');

  assert.equal(await callDraft(draftId, 'MB-DRAFT'), 200);
  assert.equal(orders[draftId]['SmartSign PDF Source'], 'draft');
  assert.equal(orders[draftId]['SmartSign PDF TTHDon'], 0);
  assert.equal(orders[draftId]['SmartSign PDF FileRef'], 'saved-MB-DRAFT-draft.pdf');
}

async function run() {
  testHelpers();
  await testGetInvoicePdfRoute();
  await testSyncStatusesRoute();
  await testPdfDraftDoesNotOverwriteOfficial();
  console.log('Đạt: tự động làm mới PDF hóa đơn SmartSign khi đã ký / đã cấp mã.');
}

run().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
