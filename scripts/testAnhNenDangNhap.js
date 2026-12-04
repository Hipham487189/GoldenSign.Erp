const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loginImage = require('../routes/login-image');

const { DESTINATIONS, timDiaDiemTheoAnh, locUngVienTheoDiaDiem } = loginImage;
const haGiang = DESTINATIONS.find(d => d.name === 'Hà Giang');
const haNoi = DESTINATIONS.find(d => d.name === 'Hà Nội');
const hue = DESTINATIONS.find(d => d.name === 'Huế');

// 1. Ảnh có location Hà Nội không được nhận nhầm là Hà Giang
const anhHaNoi = {
  id: 'p1',
  likes: 500,
  location: { name: 'Hanoi, Vietnam', city: 'Hanoi', country: 'Vietnam' },
  alt_description: 'city tower by the lake'
};
const kqHaNoi = timDiaDiemTheoAnh(anhHaNoi);
assert.equal(kqHaNoi.dest?.name, 'Hà Nội');
assert.equal(kqHaNoi.source, 'location');

// 2. Ảnh có metadata Hà Giang được nhận đúng Hà Giang
const anhHaGiang = {
  id: 'p2',
  likes: 120,
  slug: 'ma-pi-leng-pass-ha-giang-vietnam',
  alt_description: 'mountain pass in Ha Giang'
};
const kqHaGiang = timDiaDiemTheoAnh(anhHaGiang);
assert.equal(kqHaGiang.dest?.name, 'Hà Giang');

// 3. Từ tiếng Anh "hue" (sắc độ màu) không bị nhận nhầm thành cố đô Huế
const anhMauSac = {
  id: 'p3',
  alt_description: 'mountain ridge in blue hue at dusk'
};
assert.equal(timDiaDiemTheoAnh(anhMauSac).dest, null);

// Nhưng location city Hue, Vietnam phải nhận đúng Huế
const anhHue = {
  id: 'p4',
  location: { city: 'Hue', country: 'Vietnam' }
};
assert.equal(timDiaDiemTheoAnh(anhHue).dest?.name, 'Huế');

// 4. locUngVienTheoDiaDiem ưu tiên ảnh đúng địa điểm và loại ảnh thuộc địa điểm khác
const anhDaNang = { id: 'p5', likes: 999, location: { city: 'Da Nang', country: 'Vietnam' } };
const ungVien = locUngVienTheoDiaDiem([anhHaNoi, anhDaNang, anhHaGiang], haGiang);
assert.deepEqual(ungVien.map(p => p.id), ['p2']);

// Nếu chưa có ảnh khớp rõ, giữ ảnh chưa rõ location nhưng loại bỏ ảnh thuộc địa điểm khác
const anhChuaRo = { id: 'p6', likes: 50, alt_description: 'green mountain valley' };
const ungVienChuaRo = locUngVienTheoDiaDiem([anhHaNoi, anhChuaRo], haGiang);
assert.deepEqual(ungVienChuaRo.map(p => p.id), ['p6']);

// 5. Kiểm tra login-ui.js: có mô tả riêng cho từng ảnh cục bộ và chỉ cập nhật chữ trong onload
const uiSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'login-ui.js'), 'utf8');
assert.match(uiSource, /headline:\s*'Đệ nhất hùng quan giữa biển trời miền Trung'/);
assert.match(uiSource, /image\.onload\s*=\s*function\s*\(\)\s*\{[\s\S]*?applyCaption\(photo\);/);
assert.ok(!/headline:\s*'Vẻ đẹp Việt Nam qua từng miền đất'/.test(uiSource));

console.log('Đạt: kiểm tra khớp địa điểm ảnh Unsplash và đồng bộ hiển thị login-ui.');
