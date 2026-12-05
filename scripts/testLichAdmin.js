const assert = require('assert');
const lichAdminRouter = require('../routes/lich-admin');
const { chinhSachApi } = require('../services/permissionRegistry');

const { tinhNhacHenLuc, chuanHoaDuLieuLich } = lichAdminRouter;

// 1. Kiểm tra đăng ký quyền API trong permissionRegistry
const chinhSachGet = chinhSachApi('/api/lich-admin?tuNgay=2026-12-01&denNgay=2026-12-31', 'GET');
assert.strictEqual(chinhSachGet?.taiNguyen, 'configuration', 'GET /api/lich-admin phải thuộc tài nguyên configuration');

const chinhSachPost = chinhSachApi('/api/lich-admin/nhac-hen/kiem-tra', 'POST');
assert.strictEqual(chinhSachPost?.taiNguyen, 'configuration', 'POST /api/lich-admin/nhac-hen/kiem-tra phải thuộc tài nguyên configuration');

// 2. Kiểm tra tinhNhacHenLuc với tất cả mốc
const batDau = new Date('2026-12-10T09:00:00.000Z');
assert.strictEqual(tinhNhacHenLuc(batDau, -1), null, 'Mốc -1 phải trả về null');
assert.strictEqual(tinhNhacHenLuc(batDau, 0).toISOString(), '2026-12-10T09:00:00.000Z');
assert.strictEqual(tinhNhacHenLuc(batDau, 15).toISOString(), '2026-12-10T08:45:00.000Z');
assert.strictEqual(tinhNhacHenLuc(batDau, 60).toISOString(), '2026-12-10T08:00:00.000Z');
assert.strictEqual(tinhNhacHenLuc(batDau, 1440).toISOString(), '2026-12-09T09:00:00.000Z');
assert.strictEqual(tinhNhacHenLuc(batDau, 999), null, 'Mốc không hợp lệ phải trả về null');

// 3. Kiểm tra validate chuanHoaDuLieuLich
assert.ok(chuanHoaDuLieuLich({ tieuDe: '   ', ngayBatDau: batDau.toISOString() }).error, 'Tiêu đề rỗng phải báo lỗi');
assert.ok(chuanHoaDuLieuLich({
	tieuDe: 'Họp đầu tuần',
	ngayBatDau: '2026-12-10T10:00:00.000Z',
	ngayKetThuc: '2026-12-10T09:00:00.000Z'
}).error, 'Ngày kết thúc nhỏ hơn ngày bắt đầu phải báo lỗi');

assert.ok(chuanHoaDuLieuLich({
	tieuDe: 'Họp đầu tuần',
	ngayBatDau: batDau.toISOString(),
	nhacTruocPhut: 999
}).error, 'Mốc nhắc trước không hợp lệ phải báo lỗi');

const hopLe = chuanHoaDuLieuLich({
	tieuDe: '  Họp ban lãnh đạo  ',
	diaDiem: 'Phòng họp A',
	moTa: 'Tổng kết tháng 12',
	ngayBatDau: batDau.toISOString(),
	ngayKetThuc: '2026-12-10T10:30:00.000Z',
	danhMuc: 'hop',
	mucDo: 'quan_trong',
	nhacTruocPhut: 30
});
assert.ok(!hopLe.error, `Dữ liệu hợp lệ không được báo lỗi: ${hopLe.error}`);
assert.strictEqual(hopLe.data.tieuDe, 'Họp ban lãnh đạo');
assert.strictEqual(hopLe.data.nhacHenLuc.toISOString(), '2026-12-10T08:30:00.000Z');

// 4. Kiểm tra Goku AI hỗ trợ create_lich_admin
const {
	ALLOWED_ACTION_TYPES,
	xayDungPromptTroLy,
	tachHanhDongTuPhanHoi,
	chuanHoaActionTuNguCanh
} = require('../services/aiTroLyNghiepVu');

assert.ok(ALLOWED_ACTION_TYPES.has('create_lich_admin'), 'ALLOWED_ACTION_TYPES phải có create_lich_admin');
const promptGoku = xayDungPromptTroLy({ message: 'Thêm lịch họp ngày mai lúc 9h', userInfo: { role: 'Admin' } });
assert.ok(promptGoku.includes('"create_lich_admin"'), 'Prompt Goku phải có hướng dẫn create_lich_admin');

const { action: parsedGoku } = tachHanhDongTuPhanHoi(
	'Tôi đã chuẩn bị lịch họp.\n__AI_ACTION_JSON__{"type":"create_lich_admin","summary":"Họp giao ban","data":{"tieuDe":"Họp giao ban","ngayBatDau":"2026-12-06T09:00","danhMuc":"hop","nhacTruocPhut":30}}'
);
assert.strictEqual(parsedGoku?.type, 'create_lich_admin');
const normalizedGoku = chuanHoaActionTuNguCanh(parsedGoku);
assert.strictEqual(normalizedGoku.data.ngayBatDau, '2026-12-06T09:00:00+07:00');
assert.strictEqual(normalizedGoku.data.danhMuc, 'hop');
assert.strictEqual(normalizedGoku.data.nhacTruocPhut, 30);

console.log('✅ Tất cả kiểm thử Lịch Admin đều đạt!');
