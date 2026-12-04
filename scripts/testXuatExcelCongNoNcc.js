const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const vm = require('node:vm');
const ExcelJS = require('exceljs');

async function kiemTra() {
  const serverCode = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

  // 1. Kiểm tra phân quyền route /api/orders/ncc-debts/export
  const middlewareIdx = serverCode.indexOf("app.use('/api/orders/ncc-debts', chiAdminCongNoNcc);");
  const exportRouteIdx = serverCode.indexOf("app.get('/api/orders/ncc-debts/export', requirePermission('view_debts')");
  assert.ok(middlewareIdx > -1, 'Thiếu middleware chiAdminCongNoNcc.');
  assert.ok(exportRouteIdx > middlewareIdx, 'Route export phải nằm sau middleware chiAdminCongNoNcc và dùng requirePermission(view_debts).');

  // 2. Kiểm tra helper taoTenSheetNcc và dinhDangMstXuatExcel
  const helperMatch = serverCode.match(/function taoTenSheetNcc\(ncc, usedSheetNames\) \{[\s\S]*?\nfunction dinhDangMstXuatExcel\(mst\) \{[\s\S]*?\n\}/);
  assert.ok(helperMatch, 'Không tìm thấy helper tạo tên sheet và định dạng MST.');
  const helperCtx = {};
  vm.runInNewContext(helperMatch[0], helperCtx);

  const used = new Set(['TongHopNCC']);
  assert.equal(helperCtx.taoTenSheetNcc('VINA/CA*?', used), 'DS - VINA_CA__');
  const tenDai = 'NHÀ CUNG CẤP TÊN RẤT DÀI VƯỢT QUÁ 31 KÝ TỰ';
  const sheetDai1 = helperCtx.taoTenSheetNcc(tenDai, used);
  const sheetDai2 = helperCtx.taoTenSheetNcc(tenDai, used);
  assert.equal(sheetDai1.length, 31);
  assert.equal(sheetDai2.length, 31);
  assert.notEqual(sheetDai1, sheetDai2);
  assert.match(sheetDai2, / \(2\)$/);
  assert.equal(helperCtx.dinhDangMstXuatExcel(' 0101234567 '), '0101234567');
  assert.equal(helperCtx.dinhDangMstXuatExcel(''), '--');

  // 3. Kiểm tra route /api/orders/ncc-debts/export với streaming > 100 dòng (150 dòng VINA + 5 dòng FPT)
  const routeExportMatch = serverCode.match(/app\.get\('\/api\/orders\/ncc-debts\/export',[\s\S]*?\n\}\);/);
  assert.ok(routeExportMatch, 'Không tìm thấy route /api/orders/ncc-debts/export.');

  const danhSachDon = [
    ...Array.from({ length: 150 }, (_, i) => ({
      _id: `v-${i + 1}`,
      nccKey: 'VINA',
      'Ngày Đăng Ký': '2026-11-10',
      'Mã Đơn Hàng': `DH-VINA-${i + 1}`,
      'Tên Khách Hàng': `Khách VINA ${i + 1}`,
      'Tên Công Ty ': `Công ty VINA ${i + 1}`,
      MST: '0101234567',
      'Gói ': 'CA-3N',
      supplierCost: 300000,
      tokenHold: 0,
      totalAmount: 300000
    })),
    ...Array.from({ length: 5 }, (_, i) => ({
      _id: `f-${i + 1}`,
      nccKey: 'FPT',
      'Ngày Đăng Ký': '2026-11-11',
      'Mã Đơn Hàng': `DH-FPT-${i + 1}`,
      'Tên Khách Hàng': `Khách FPT ${i + 1}`,
      'Tên Công Ty': `Công ty FPT ${i + 1}`,
      MST: '0309876543',
      'Gói ': 'CA-1N',
      supplierCost: 200000,
      tokenHold: 0,
      totalAmount: 200000
    }))
  ];

  let handler;
  let aggCall = 0;
  const routeCtx = {
    app: { get: (_path, _perm, cb) => { handler = cb; } },
    requirePermission: () => () => {},
    getAccessUser: async () => ({ isActive: true, roleId: { name: 'Admin' } }),
    buildOrderFilter: () => ({ archivedAt: null }),
    hoTroNhieuSanPham: true,
    dieuKienDonCoSanPhamKichHoat: () => ({}),
    taoCacBuocDongNcc: () => [],
    escapeRegex: v => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    taoBoLocThanhToanNcc: () => ({}),
    orderMoneyExpression: () => 0,
    getNccDebtPeriodKey: () => '2026-11',
    taoTenSheetNcc: helperCtx.taoTenSheetNcc,
    dinhDangMstXuatExcel: helperCtx.dinhDangMstXuatExcel,
    ExcelJS,
    DonHang: {
      aggregate: () => {
        aggCall += 1;
        if (aggCall === 1) {
          return {
            option: async () => [
              { ncc: 'VINA', count: 150, newCount: 26, cost: 45000000, tokenHold: 0, revenue: 60000000 },
              { ncc: 'FPT', count: 5, newCount: 1, cost: 1000000, tokenHold: 0, revenue: 1500000 }
            ]
          };
        }
        return {
          allowDiskUse: () => ({
            cursor: () => ({
              async *[Symbol.asyncIterator]() {
                for (const item of danhSachDon) yield item;
              },
              async close() {}
            })
          })
        };
      }
    },
    SupplierPayment: { aggregate: () => ({ option: async () => [] }) },
    SupplierDebtAdjustment: { find: () => ({ lean: async () => [] }) },
    console
  };

  vm.createContext(routeCtx);
  vm.runInContext(routeExportMatch[0], routeCtx);

  const chunks = [];
  const resStream = new PassThrough();
  resStream.on('data', chunk => chunks.push(chunk));
  resStream.headers = {};
  resStream.setHeader = (k, v) => { resStream.headers[k] = v; };
  resStream.status = code => { resStream.statusCode = code; return resStream; };
  resStream.json = body => { resStream.body = body; return resStream; };

  await handler({ query: { year: '2026', month: '11' } }, resStream);
  const buffer = Buffer.concat(chunks);

  assert.match(resStream.headers['Content-Disposition'], /CongNoNCC_all_all\.xlsx/);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  assert.deepEqual(wb.worksheets.map(s => s.name), ['TongHopNCC', 'DS - VINA', 'DS - FPT']);

  const sheetTongHop = wb.getWorksheet('TongHopNCC');
  assert.equal(sheetTongHop.rowCount, 3);
  assert.equal(sheetTongHop.getRow(2).getCell(1).value, 'VINA');
  assert.equal(sheetTongHop.getRow(2).getCell(2).value, '26/150');

  const sheetVina = wb.getWorksheet('DS - VINA');
  assert.equal(sheetVina.rowCount, 151); // 1 header + 150 dòng (> 100 dòng)
  assert.equal(sheetVina.getRow(151).getCell(2).value, 'DH-VINA-150');

  const sheetFpt = wb.getWorksheet('DS - FPT');
  assert.equal(sheetFpt.rowCount, 6); // 1 header + 5 dòng
  assert.equal(sheetFpt.getRow(2).getCell(5).value, 'Công ty FPT 1');

  // 4. Kiểm tra hàm exportNccDebtToExcel trong HTML gọi đúng /api/orders/ncc-debts/export
  const html = fs.readFileSync(path.join(__dirname, '..', 'DATAGS_modern_youth_lux_smooth (1).html'), 'utf8');
  const xuatExcel = html.match(/    async function exportNccDebtToExcel\(\) \{[\s\S]*?(?=\n    async function exportSingleNccToExcel)/);
  assert.ok(xuatExcel, 'Không tìm thấy hàm exportNccDebtToExcel trong HTML.');
  let thongBaoLoi = '';
  let urlDaGoi = '';
  let tenFileTai = '';
  const nutXuat = { disabled: false, innerHTML: 'Xuất Excel' };
  const htmlCtx = {
    nccDebtSummaryData: [{ ncc: 'VINA' }],
    getNccDebtFilters: () => ({ year: '2026', month: '11', fromDate: '', toDate: '', search: '' }),
    URLSearchParams,
    API_URL: '/api/orders',
    document: {
      getElementById: id => id === 'nccDebtExportBtn' ? nutXuat : null,
      createElement: () => ({ click() { tenFileTai = this.download; } })
    },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    setTimeout: fn => fn(),
    fetch: async url => {
      urlDaGoi = url;
      return { ok: true, blob: async () => Buffer.from('xlsx') };
    },
    showAppToast: message => { thongBaoLoi = message; },
    alert: message => { throw new Error(message); }
  };
  vm.createContext(htmlCtx);
  vm.runInContext(xuatExcel[0], htmlCtx);
  await htmlCtx.exportNccDebtToExcel();
  assert.match(urlDaGoi, /^\/api\/orders\/ncc-debts\/export\?/);
  assert.doesNotMatch(urlDaGoi, /ncc-debts\/details/);
  assert.equal(tenFileTai, 'CongNoNCC_all_all.xlsx');
  assert.equal(nutXuat.disabled, false);

  htmlCtx.fetch = async () => ({ ok: false, json: async () => ({ message: 'Lỗi xuất thử nghiệm' }) });
  await htmlCtx.exportNccDebtToExcel();
  assert.equal(thongBaoLoi, 'Lỗi xuất thử nghiệm');

  console.log('Đạt: xuất Excel Công Nợ NCC streaming đầy đủ > 100 dòng, đúng sheet, cột, quyền và frontend.');
}

kiemTra().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
