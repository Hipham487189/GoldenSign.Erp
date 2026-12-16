const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-unc-nhap-lieu';

const User = require('../models/User');
const { requireApiPermission, xoaCacheNguoiDung } = require('../middleware/auth');
const { quyenMa, phamViDuLieu } = require('../services/permissionRegistry');
const tepUncMongoPath = require.resolve('../services/tepUncMongo');

function extractServerBlock(source, signature) {
  const start = source.indexOf(signature);
  assert.ok(start >= 0, `Không tìm thấy route: ${signature}`);
  const end = source.indexOf('\n});', start);
  assert.ok(end > start, `Không tìm thấy kết thúc route: ${signature}`);
  return source.slice(start, end + 4);
}

async function runTests() {
  const serverSource = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const htmlSource = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
  const uncMgmtSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'unc-management.js'), 'utf8');
  const mobileSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'mobile-app.js'), 'utf8');

  // Lưu lại exports gốc để khôi phục trong finally
  const origUserFindById = User.findById;
  require(tepUncMongoPath);
  const origTepUncExports = require.cache[tepUncMongoPath].exports;

  // Kho tệp giả cho routes/unc-nhieu-san-pham và routes/unc-gop-khach
  const fileStore = new Map();
  let fileSeq = 0;
  require.cache[tepUncMongoPath].exports = {
    async luuTepUnc(_Order, tep) {
      const ref = `gridfs:mock-${++fileSeq}|application/pdf|raw|${tep.ten || 'unc.pdf'}`;
      fileStore.set(ref, { ten: tep.ten || 'unc.pdf', duLieu: tep.duLieu });
      return { ten: tep.ten || 'unc.pdf', thamChieu: ref, loai: 'application/pdf' };
    },
    async xoaTepUnc() {},
    async docTepUnc(_Order, tep) {
      if (tep?.duLieu) return { ten: tep.ten, duLieu: tep.duLieu };
      const saved = fileStore.get(tep?.thamChieu);
      if (!saved) throw new Error('Không tìm thấy tệp UNC.');
      return saved;
    }
  };
  const taoRouterUncNhieuSanPham = require('../routes/unc-nhieu-san-pham');
  const taoRouterUncGopKhach = require('../routes/unc-gop-khach');

  // Người dùng test
  const USERS = {
    nhapLieu: {
      _id: '64b000000000000000000001',
      username: 'nhaplieu1',
      isActive: true,
      employeeId: { _id: '64c000000000000000000001', name: 'NV Nhập Liệu' },
      roleId: {
        _id: '64d000000000000000000001',
        name: 'Nhập Liệu',
        permissions: ['view_orders', 'manage_orders', 'view_customers'],
        dataScopes: { orders: 'all' }
      }
    },
    nhapLieuV1: {
      _id: '64b000000000000000000002',
      username: 'nhaplieu_v1',
      isActive: true,
      employeeId: { _id: '64c000000000000000000002', name: 'NV Nhập Liệu V1' },
      roleId: {
        _id: '64d000000000000000000002',
        name: 'Nhập Liệu',
        permissions: [],
        accessControl: {
          version: 1,
          resources: {
            orders: { actions: ['view', 'create', 'edit', 'delete'], scope: 'all' }
          }
        }
      }
    },
    nhapLieuInactive: {
      _id: '64b000000000000000000003',
      username: 'nhaplieu_locked',
      isActive: false,
      roleId: {
        _id: '64d000000000000000000001',
        name: 'Nhập Liệu',
        permissions: ['view_orders', 'manage_orders'],
        dataScopes: { orders: 'all' }
      }
    },
    nhapLieuNoManage: {
      _id: '64b000000000000000000004',
      username: 'nhaplieu_readonly',
      isActive: true,
      roleId: {
        _id: '64d000000000000000000004',
        name: 'Nhập Liệu',
        permissions: ['view_orders'],
        dataScopes: { orders: 'all' }
      }
    },
    nhapLieuScopeNone: {
      _id: '64b000000000000000000005',
      username: 'nhaplieu_none',
      isActive: true,
      roleId: {
        _id: '64d000000000000000000005',
        name: 'Nhập Liệu',
        permissions: [],
        accessControl: {
          version: 1,
          resources: {
            orders: { actions: ['view', 'create', 'edit', 'delete'], scope: 'none' }
          }
        }
      }
    },
    quanLy: {
      _id: '64b000000000000000000006',
      username: 'quanly1',
      isActive: true,
      employeeId: { _id: '64c000000000000000000006', name: 'Quản Lý A' },
      roleId: {
        _id: '64d000000000000000000006',
        name: 'Quản Lý',
        permissions: ['view_orders', 'manage_orders', 'view_customers'],
        dataScopes: { orders: 'all' }
      }
    },
    chiXem: {
      _id: '64b000000000000000000007',
      username: 'chixem1',
      isActive: true,
      employeeId: { _id: '64c000000000000000000007', name: 'Chỉ Xem A' },
      roleId: {
        _id: '64d000000000000000000007',
        name: 'Chỉ Xem',
        permissions: ['view_orders', 'view_customers'],
        dataScopes: { orders: 'own' }
      }
    },
    nhanVien: {
      _id: '64b000000000000000000008',
      username: 'nv_b',
      isActive: true,
      employeeId: { _id: '64c000000000000000000008', name: 'Nhân Viên B' },
      roleId: {
        _id: '64d000000000000000000008',
        name: 'Nhân Viên',
        permissions: ['view_orders', 'manage_orders', 'view_customers'],
        dataScopes: { orders: 'own' }
      }
    },
    admin: {
      _id: '64b000000000000000000009',
      username: 'admin1',
      isActive: true,
      employeeId: { _id: '64c000000000000000000009', name: 'Admin' },
      roleId: {
        _id: '64d000000000000000000009',
        name: 'Admin',
        permissions: ['view_orders', 'manage_orders', 'view_debts'],
        dataScopes: { orders: 'all' }
      }
    }
  };

  const userById = new Map(Object.values(USERS).map(u => [u._id, u]));
  User.findById = id => {
    const q = {
      select() { return q; },
      populate() { return q; },
      async lean() { return userById.get(String(id)) || null; }
    };
    return q;
  };
  for (const u of userById.values()) xoaCacheNguoiDung(u._id);

  function tokenFor(userKey) {
    const u = USERS[userKey];
    return jwt.sign({ userId: u._id, username: u.username }, process.env.JWT_SECRET, { expiresIn: '1h' });
  }

  // Dữ liệu đơn hàng giả
  const ORDER_OTHER_ID = '64a000000000000000000011';
  const ORDER_APPROVED_ID = '64a000000000000000000012';
  const ORDER_MULTI_ID = '64a000000000000000000013';

  const ordersDb = new Map([
    [ORDER_OTHER_ID, {
      _id: ORDER_OTHER_ID,
      'Mã Đơn Hàng': 'DH-OTHER-01',
      'Tên Khách Hàng': 'Khách Hàng A',
      'Nhân Viên Đăng Ký': 'Nhân Viên B',
      'Thực Thu': 2000000,
      'KH Thanh Toán': 0,
      'Còn lại': 2000000,
      'TÌNH TRẠNG': 'Đã Kích Hoạt',
      'Số Tiền UNC': 500000,
      'Trạng Thái UNC': 'Chờ Duyệt',
      'Ảnh UNC': 'mock-ref',
      'Tên File UNC': 'unc-cu.pdf',
      toObject() { return { ...this }; }
    }],
    [ORDER_APPROVED_ID, {
      _id: ORDER_APPROVED_ID,
      'Mã Đơn Hàng': 'DH-APPROVED-02',
      'Tên Khách Hàng': 'Khách Hàng A',
      'Nhân Viên Đăng Ký': 'Nhân Viên B',
      'Thực Thu': 2000000,
      'KH Thanh Toán': 2000000,
      'Còn lại': 0,
      'TÌNH TRẠNG': 'Hoàn Tất',
      'Số Tiền UNC': 2000000,
      'Trạng Thái UNC': 'Đã Duyệt',
      toObject() { return { ...this }; }
    }],
    [ORDER_MULTI_ID, {
      _id: ORDER_MULTI_ID,
      'Mã Đơn Hàng': 'DH-MULTI-03',
      'Tên Khách Hàng': 'Khách Hàng A',
      'Nhân Viên Đăng Ký': 'Nhân Viên B',
      chiTietSanPham: [{
        maDong: 'd1',
        tenSanPham: 'Chữ ký số',
        trangThai: 'Đã Kích Hoạt',
        soLuong: 1,
        giaBan: 1500000,
        giaDongCongTy: 900000,
        giaNoNcc: 600000,
        phaiThuKhach: 1500000,
        thanhToanKhach: [],
        thanhToanNcc: []
      }],
      phieuUnc: [],
      toObject() { return { ...this }; }
    }]
  ]);

  function orderScope(user) {
    if (!user) return 'none';
    if (user.roleId?.permissions?.includes('view_all_orders')) return 'all';
    const phamVi = phamViDuLieu(user.roleId, 'orders');
    if (user.roleId?.accessControl?.version === 1 || phamVi !== 'none') return phamVi;
    return ['Nhân Viên', 'Chỉ Xem'].includes(user.roleId?.name) ? 'own' : 'all';
  }

  function buildOrderFilter(_query = {}, options = {}) {
    const scope = options.scopeUser ? orderScope(options.scopeUser) : 'all';
    if (scope === 'none') return { _id: null };
    if (scope === 'own') return { 'Nhân Viên Đăng Ký': options.scopeUser.employeeId?.name || '__NONE__' };
    return {};
  }

  function matchFilter(doc, filter = {}) {
    if (filter.$and) return filter.$and.every(sub => matchFilter(doc, sub));
    if (Object.prototype.hasOwnProperty.call(filter, '_id')) {
      if (filter._id === null) return false;
      if (String(doc._id) !== String(filter._id)) return false;
    }
    if (Object.prototype.hasOwnProperty.call(filter, 'Nhân Viên Đăng Ký')) {
      if (doc['Nhân Viên Đăng Ký'] !== filter['Nhân Viên Đăng Ký']) return false;
    }
    return true;
  }

  function cloneDoc(doc) {
    return doc ? JSON.parse(JSON.stringify(doc)) : null;
  }

  const DonHangMock = {
    findOne(filter) {
      return {
        select() { return this; },
        async lean() {
          for (const doc of ordersDb.values()) {
            if (matchFilter(doc, filter)) return cloneDoc(doc);
          }
          return null;
        }
      };
    },
    findById(id) {
      return {
        select() { return this; },
        async lean() { return cloneDoc(ordersDb.get(String(id)) || null); }
      };
    },
    find() {
      const q = {
        select() { return q; },
        limit() { return q; },
        sort() { return q; },
        maxTimeMS() { return q; },
        async lean() { return []; }
      };
      return q;
    },
    findOneAndUpdate(filter, update) {
      const targetFilter = filter.$and ? filter.$and[0] : filter;
      const run = () => {
        for (const [key, doc] of ordersDb.entries()) {
          if (!matchFilter(doc, targetFilter)) continue;
          if (update.$set) Object.assign(doc, JSON.parse(JSON.stringify(update.$set)));
          if (update.$unset) {
            for (const f of Object.keys(update.$unset)) delete doc[f];
          }
          ordersDb.set(key, doc);
          return {
            _id: doc._id,
            ...doc,
            toObject() { return cloneDoc(doc); }
          };
        }
        return null;
      };
      const result = run();
      const promise = Promise.resolve(result);
      promise.lean = async () => cloneDoc(result);
      return promise;
    },
    aggregate(pipeline) {
      const match = pipeline[0]?.$match || {};
      const matched = [...ordersDb.values()].filter(doc => matchFilter(doc, match));
      return {
        async option() {
          if (pipeline[1]?.$project?.phieuUnc) {
            const doc = matched[0];
            if (!doc) return [];
            const items = (doc.phieuUnc || []).map(({ tep, ...p }) => ({ ...p, tenTep: tep?.ten }));
            return [{ phieuUnc: items, tongPhieu: items.length }];
          }
          if (pipeline.some(st => st.$facet)) {
            return [{
              items: matched.map(d => ({
                _id: d._id,
                'Mã Đơn Hàng': d['Mã Đơn Hàng'],
                phieu: { loai: 'cu', soTien: d['Số Tiền UNC'] || 500000, trangThai: d['Trạng Thái UNC'] || 'Chờ Duyệt' }
              })),
              tong: [{ soPhieu: matched.length, choDuyet: matched.length }]
            }];
          }
          return matched.map(d => cloneDoc(d));
        },
        [Symbol.asyncIterator]: undefined,
        then(resolve, reject) {
          return Promise.resolve(matched.map(d => cloneDoc(d))).then(resolve, reject);
        }
      };
    },
    distinct() {
      return { async maxTimeMS() { return ['VNPT', 'Viettel']; } };
    }
  };

  // Express app dùng requireApiPermission thật + route trích từ server.js + routers thật
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api', requireApiPermission);

  const serverCtx = {
    app,
    mongoose: { isValidObjectId: v => /^[a-f0-9]{24}$/i.test(String(v || '')), Types: { ObjectId: function (v) { return String(v); } } },
    requireAuth: (_req, _res, next) => next(),
    requirePermission: () => (_req, _res, next) => next(),
    getAccessUser: async req => req.auth?.userRecord || userById.get(String(req.auth?.userId)) || null,
    orderScope,
    quyenMa,
    buildOrderFilter,
    DonHang: DonHangMock,
    SupplierPayment: {
      async exists() { return false; },
      find() { return { select() { return { async lean() { return []; } }; } }; }
    },
    OrderHistory: {
      find() { return { sort() { return { limit() { return { select() { return { async lean() { return []; } }; } }; } }; } }; }
    },
    docTepNang: async () => ({ dataUrl: 'data:application/pdf;base64,SGVsbG8=', fileName: 'unc-cu.pdf' }),
    luuTepNang: async () => 'mock-ref',
    writeOrderAudit: async () => {},
    locChiTietSanPhamTheoQuyen: (order) => order,
    sanitizeOrderForUser: (order) => order,
    luuKetQuaUncDonHangCu: async () => null,
    escapeRegex: v => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    console
  };

  const routesToMount = [
    "app.get('/api/orders/unc/danh-sach'",
    "app.get('/api/orders/unc'",
    "app.get('/api/orders/unc/:id/file'",
    "app.patch('/api/orders/unc/:id'",
    "app.delete('/api/orders/unc/:id'",
    "app.patch('/api/orders/unc/:id/status'",
    "app.get('/api/orders/unc/:id/history'"
  ];
  for (const sig of routesToMount) {
    vm.runInNewContext(extractServerBlock(serverSource, sig), serverCtx);
  }

  app.use('/api/orders/unc-nhieu-san-pham', taoRouterUncNhieuSanPham({
    Order: DonHangMock,
    SupplierPayment: { async exists() { return false; } },
    requireAuth: (_req, _res, next) => next(),
    getAccessUser: serverCtx.getAccessUser,
    orderScope,
    buildOrderFilter,
    quyenMa,
    daBat: () => true,
    ghiLichSu: async () => {}
  }));

  app.use('/api/unc-gop-khach', taoRouterUncGopKhach({
    Order: DonHangMock,
    Customer: { findOne() { return { select() { return { async lean() { return { name: 'Khách Hàng A' }; } }; } }; } },
    Employee: {},
    User: {},
    PhieuUncGop: {
      async countDocuments() { return 0; },
      find() { return { select() { return { sort() { return { skip() { return { limit() { return { async lean() { return []; } }; } }; } }; } }; } }; }
    },
    KhauTruCongNoKhach: {},
    requireAuth: (_req, _res, next) => next(),
    getAccessUser: serverCtx.getAccessUser,
    orderScope,
    buildOrderFilter,
    quyenMa,
    ghiLichSu: async () => {}
  }));

  const server = await new Promise(resolve => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(method, urlPath, userKey, body) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: {
        ...(userKey ? { Authorization: `Bearer ${tokenFor(userKey)}` } : {}),
        'Content-Type': 'application/json'
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, body: json };
  }

  try {
    const uncPayload = {
      'Số Tiền UNC': 600000,
      'Ngày Thanh Toán UNC': '2026-12-15',
      'Kỳ Thanh Toán UNC': '2026-12',
      'Nội Dung UNC': 'Nhập liệu upload cho nhân viên B'
    };

    // 1. PATCH /api/orders/unc/:id
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieu', uncPayload)).status, 200);
    assert.equal(ordersDb.get(ORDER_OTHER_ID)['Số Tiền UNC'], 600000);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieuV1', uncPayload)).status, 200);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_APPROVED_ID}`, 'nhapLieu', uncPayload)).status, 423);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieuInactive', uncPayload)).status, 401);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieuNoManage', uncPayload)).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieuScopeNone', uncPayload)).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'quanLy', uncPayload)).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'chiXem', uncPayload)).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhanVien', uncPayload)).status, 200);

    // 2. GET danh sách, file, history & PATCH status
    assert.equal((await request('GET', '/api/orders/unc/danh-sach', 'nhapLieu')).status, 200);
    assert.equal((await request('GET', '/api/orders/unc/danh-sach', 'quanLy')).status, 403);
    assert.equal((await request('GET', '/api/orders/unc', 'nhapLieu')).status, 200);
    assert.equal((await request('GET', '/api/orders/unc', 'quanLy')).status, 403);
    assert.equal((await request('GET', `/api/orders/unc/${ORDER_OTHER_ID}/file`, 'nhapLieu')).status, 200);
    assert.equal((await request('GET', `/api/orders/unc/${ORDER_OTHER_ID}/file`, 'quanLy')).status, 403);
    assert.equal((await request('GET', `/api/orders/unc/${ORDER_OTHER_ID}/history`, 'nhapLieu')).status, 200);
    assert.equal((await request('GET', `/api/orders/unc/${ORDER_OTHER_ID}/history`, 'quanLy')).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc/${ORDER_OTHER_ID}/status`, 'nhapLieu', { 'Trạng Thái UNC': 'Đã Duyệt' })).status, 403);

    // 3. DELETE /api/orders/unc/:id
    assert.equal((await request('DELETE', `/api/orders/unc/${ORDER_OTHER_ID}`, 'chiXem')).status, 403);
    assert.equal((await request('DELETE', `/api/orders/unc/${ORDER_OTHER_ID}`, 'quanLy')).status, 403);
    assert.equal((await request('DELETE', `/api/orders/unc/${ORDER_APPROVED_ID}`, 'nhapLieu')).status, 423);
    assert.equal((await request('DELETE', `/api/orders/unc/${ORDER_OTHER_ID}`, 'nhapLieu')).status, 200);

    // 4. routes/unc-nhieu-san-pham
    const multiPayload = {
      ngay: '2026-12-15',
      kyThanhToan: '2026-12',
      soTien: 500000,
      phanBo: [{ maDong: 'd1', soTien: 500000 }],
      tep: { ten: 'unc-multi.pdf', duLieu: 'data:application/pdf;base64,SGVsbG8=' }
    };
    assert.equal((await request('GET', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}`, 'quanLy')).status, 403);
    assert.equal((await request('GET', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}`, 'nhapLieu')).status, 200);
    const guiMulti = await request('POST', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}`, 'nhapLieu', multiPayload);
    assert.equal(guiMulti.status, 201);
    const maPhieu = guiMulti.body.data.maPhieu;
    assert.equal((await request('GET', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}/${maPhieu}/file`, 'nhapLieu')).status, 200);
    assert.equal((await request('PUT', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}/${maPhieu}`, 'nhapLieu', multiPayload)).status, 403);
    assert.equal((await request('PATCH', `/api/orders/unc-nhieu-san-pham/${ORDER_MULTI_ID}/${maPhieu}`, 'nhapLieu', { trangThai: 'Đã Duyệt' })).status, 403);

    // 5. routes/unc-gop-khach
    assert.equal((await request('GET', '/api/unc-gop-khach/unpaid-orders?customerName=Kh%C3%A1ch%20H%C3%A0ng%20A', 'nhapLieu')).status, 200);
    assert.equal((await request('GET', '/api/unc-gop-khach', 'nhapLieu')).status, 200);
    assert.equal((await request('GET', '/api/unc-gop-khach', 'quanLy')).status, 403);
    assert.equal((await request('PUT', `/api/unc-gop-khach/${ORDER_OTHER_ID}/duyet`, 'nhapLieu', { trangThai: 'Đã Duyệt' })).status, 403);

    // 6. Frontend: applyMenuPermissions trong HTML
    const startApply = htmlSource.indexOf('    function applyMenuPermissions()');
    const endApply = htmlSource.indexOf('    function canViewColumn(', startApply);
    assert.ok(startApply >= 0 && endApply > startApply);
    const menuIds = [
      'menu-orders', 'menu-giao-nhan', 'menu-contracts', 'menu-quotes',
      'menu-debts', 'menu-ncc-debts', 'menu-tokens', 'menu-unc-management',
      'menu-employees', 'menu-customers', 'menu-notifications', 'menu-access',
      'menu-tools', 'menu-customer-debts', 'menu-loi-nhuan', 'menu-lich-admin',
      'aiQuickChipLichAdmin', 'menu-system-config'
    ];
    const domMap = Object.fromEntries(menuIds.map(id => [id, { style: { display: '' } }]));
    const htmlCtx = {
      currentUser: {
        role: { name: 'Nhập Liệu', permissions: ['view_orders', 'manage_orders', 'view_customers'], dataScopes: { orders: 'all' } },
        employee: { name: 'NV Nhập Liệu' }
      },
      duocXemMenuCongCu: () => true,
      coQuyenXemLoiNhuan: () => false,
      capNhatSidebarAccordion: () => {},
      document: { getElementById: id => domMap[id] || null }
    };
    vm.runInNewContext(`${htmlSource.slice(startApply, endApply)}\napplyMenuPermissions();`, htmlCtx);
    assert.equal(domMap['menu-unc-management'].style.display, '');
    assert.equal(domMap['menu-customer-debts'].style.display, 'none');

    // Kiểm tra accessControl v1 với Nhập Liệu
    htmlCtx.currentUser.role = {
      name: 'Nhập Liệu',
      permissions: [],
      accessControl: { version: 1, resources: { orders: { actions: ['view', 'edit'], scope: 'all' } } }
    };
    vm.runInNewContext('applyMenuPermissions();', htmlCtx);
    assert.equal(domMap['menu-unc-management'].style.display, '');

    // 7. Frontend: canManageOwnUnc trong public/js/unc-management.js
    const startCanManage = uncMgmtSource.indexOf('  function isAdmin()');
    const endCanManage = uncMgmtSource.indexOf('  function mauNguoiDangKy(', startCanManage);
    assert.ok(startCanManage >= 0 && endCanManage > startCanManage);
    const umCtx = { currentUser: null };
    vm.runInNewContext(uncMgmtSource.slice(startCanManage, endCanManage), umCtx);
    umCtx.currentUser = { role: { name: 'Nhập Liệu', permissions: ['view_orders', 'manage_orders'], dataScopes: { orders: 'all' } } };
    assert.equal(umCtx.canManageOwnUnc(), true);
    umCtx.currentUser = { role: { name: 'Quản Lý', permissions: ['view_orders', 'manage_orders'], dataScopes: { orders: 'all' } } };
    assert.equal(umCtx.canManageOwnUnc(), false);
    umCtx.currentUser = { role: { name: 'Chỉ Xem', permissions: ['view_orders'], dataScopes: { orders: 'own' } } };
    assert.equal(umCtx.canManageOwnUnc(), false);

    // 8. Frontend: duocXemUnc & duocGuiUnc trong public/js/mobile-app.js
    const startMobile = mobileSource.indexOf('  function laAdmin()');
    const endMobile = mobileSource.indexOf('  function duocXemCongNoNv(', startMobile);
    assert.ok(startMobile >= 0 && endMobile > startMobile);
    const mobCtx = { trangThai: { nguoiDung: null } };
    vm.runInNewContext(mobileSource.slice(startMobile, endMobile), mobCtx);
    mobCtx.trangThai.nguoiDung = { role: { name: 'Nhập Liệu', permissions: ['view_orders', 'manage_orders'], dataScopes: { orders: 'all' } } };
    assert.equal(mobCtx.duocXemUnc(), true);
    assert.equal(mobCtx.duocGuiUnc(), true);
    mobCtx.trangThai.nguoiDung = { role: { name: 'Quản Lý', permissions: ['view_orders', 'manage_orders'], dataScopes: { orders: 'all' } } };
    assert.equal(mobCtx.duocXemUnc(), false);
    assert.equal(mobCtx.duocGuiUnc(), false);
    mobCtx.trangThai.nguoiDung = { role: { name: 'Chỉ Xem', permissions: ['view_orders'], dataScopes: { orders: 'own' } } };
    assert.equal(mobCtx.duocXemUnc(), true);
    assert.equal(mobCtx.duocGuiUnc(), false);

    console.log('Đạt: Mở quyền upload/quản lý UNC chưa duyệt cho tài khoản Nhập Liệu (Backend, Route UNC nhiều SP/gộp khách, Web & Mobile).');
  } finally {
    await new Promise(resolve => server.close(resolve));
    User.findById = origUserFindById;
    require.cache[tepUncMongoPath].exports = origTepUncExports;
  }
}

runTests().catch(err => {
  console.error(err);
  process.exitCode = 1;
});
