const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loginImage = require('../routes/login-image');

const {
  DESTINATIONS,
  DIA_DIEM_GIOI_THIEU,
  timDiaDiemTheoAnh,
  taoNoiDungTheoDiaDiem,
  locUngVienTheoDiaDiem
} = loginImage;

const haGiang = DESTINATIONS.find(d => d.name === 'Hà Giang');

// 1. Ảnh có location London (UK) -> trả về đúng London + nội dung giới thiệu London
const anhLondon = {
  id: 'uk1',
  location: { name: 'London, UK', city: 'London', country: 'United Kingdom' },
  alt_description: 'tower bridge at sunset'
};
const kqLondon = timDiaDiemTheoAnh(anhLondon);
assert.equal(kqLondon.verified, true);
assert.equal(kqLondon.dest?.name, 'London, Anh');
const ndLondon = taoNoiDungTheoDiaDiem(kqLondon);
assert.equal(ndLondon.name, 'London, Anh');
assert.match(ndLondon.headline, /London/);
assert.match(ndLondon.intro, /Thames|Anh/);

// 2. Ảnh có location Rome / Roma (Italy) -> trả về đúng Roma + nội dung giới thiệu Roma
const anhRoma = {
  id: 'it1',
  location: { name: 'Rome, Italy', city: 'Rome', country: 'Italy' },
  alt_description: 'colosseum in the evening'
};
const kqRoma = timDiaDiemTheoAnh(anhRoma);
assert.equal(kqRoma.verified, true);
assert.equal(kqRoma.dest?.name, 'Roma, Ý');
const ndRoma = taoNoiDungTheoDiaDiem(kqRoma);
assert.equal(ndRoma.name, 'Roma, Ý');
assert.match(ndRoma.intro, /La Mã/);

// 3. Ảnh có location Bangkok (Thailand) -> phải trả về Bangkok, KHÔNG bao giờ nhận nhầm Phú Quốc dù alt_description/tags có chữ phu quoc
const anhBangkok = {
  id: 'th1',
  location: { name: 'Bangkok, Thailand', city: 'Bangkok', country: 'Thailand' },
  slug: 'phu-quoc-beach-sunset',
  alt_description: 'phu quoc tropical beach sunset',
  tags: [{ title: 'phu quoc' }]
};
const kqBangkok = timDiaDiemTheoAnh(anhBangkok);
assert.equal(kqBangkok.verified, true);
assert.equal(kqBangkok.dest?.name, 'Bangkok, Thái Lan');
const ndBangkok = taoNoiDungTheoDiaDiem(kqBangkok);
assert.equal(ndBangkok.name, 'Bangkok, Thái Lan');
assert.match(ndBangkok.headline, /Bangkok/);

// 4. Ảnh KHÔNG có location nhưng tags/slug/alt_description có phu quoc hoặc ha giang -> verified === false, dest === null
const anhKhongCoLocation = {
  id: 'no-loc-1',
  slug: 'ma-pi-leng-pass-ha-giang-vietnam',
  alt_description: 'phu quoc island sunset in ha giang',
  tags: [{ title: 'phu quoc' }, { title: 'ha giang' }]
};
const kqKhongLoc = timDiaDiemTheoAnh(anhKhongCoLocation);
assert.equal(kqKhongLoc.verified, false);
assert.equal(kqKhongLoc.dest, null);
assert.equal(taoNoiDungTheoDiaDiem(kqKhongLoc), null);

// 5. Ảnh London, Ontario, Canada -> không nhận nhầm thành London, Anh, tạo nội dung động đúng London, Canada
const anhLondonCanada = {
  id: 'ca1',
  location: { name: 'London, Ontario, Canada', city: 'London', country: 'Canada' }
};
const kqLondonCa = timDiaDiemTheoAnh(anhLondonCanada);
assert.equal(kqLondonCa.verified, true);
assert.equal(kqLondonCa.dest, null);
const ndLondonCa = taoNoiDungTheoDiaDiem(kqLondonCa);
assert.equal(ndLondonCa.name, 'London, Canada');
assert.match(ndLondonCa.headline, /London/);
assert.match(ndLondonCa.intro, /London, Canada/);

// 6. Ảnh ở địa điểm ngoài danh mục có sẵn (Florence, Italy & Phuket, Thailand) -> tạo nội dung động đúng tên + quốc gia tiếng Việt, không lặp tên nước
const anhFlorence = {
  id: 'it2',
  location: { name: 'Florence, Italy', city: 'Florence', country: 'Italy' }
};
const ndFlorence = taoNoiDungTheoDiaDiem(timDiaDiemTheoAnh(anhFlorence));
assert.equal(ndFlorence.name, 'Florence, Ý');
assert.match(ndFlorence.headline, /Florence/);

const anhPhuket = {
  id: 'th2',
  location: { name: 'Phuket, Thailand', country: 'Thailand' }
};
const ndPhuket = taoNoiDungTheoDiaDiem(timDiaDiemTheoAnh(anhPhuket));
assert.equal(ndPhuket.name, 'Phuket, Thái Lan');
assert.match(ndPhuket.intro, /Phuket, Thái Lan/);

// 7. Địa điểm Việt Nam (Phú Quốc, Huế, Hà Nội) và không nhận nhầm từ tiếng Anh "hue"
const anhPhuQuoc = {
  id: 'vn1',
  location: { name: 'Phu Quoc, Vietnam', city: 'Phu Quoc', country: 'Vietnam' }
};
assert.equal(timDiaDiemTheoAnh(anhPhuQuoc).dest?.name, 'Phú Quốc');

const anhHue = {
  id: 'vn2',
  location: { city: 'Hue', country: 'Vietnam' }
};
assert.equal(timDiaDiemTheoAnh(anhHue).dest?.name, 'Huế');

const anhMauSac = {
  id: 'color1',
  alt_description: 'mountain ridge in blue hue at dusk'
};
assert.equal(timDiaDiemTheoAnh(anhMauSac).verified, false);
assert.equal(timDiaDiemTheoAnh(anhMauSac).dest, null);

// Kiểm tra locUngVienTheoDiaDiem ưu tiên ảnh đúng địa điểm
const anhHaNoi = { id: 'p1', likes: 500, location: { name: 'Hanoi, Vietnam', city: 'Hanoi', country: 'Vietnam' } };
const anhHaGiangLoc = { id: 'p2', likes: 120, location: { name: 'Ha Giang, Vietnam', city: 'Ha Giang', country: 'Vietnam' } };
const anhChuaRo = { id: 'p3', likes: 50, alt_description: 'green mountain valley' };
assert.deepEqual(locUngVienTheoDiaDiem([anhHaNoi, anhHaGiangLoc, anhChuaRo], haGiang).map(p => p.id), ['p2']);
assert.deepEqual(locUngVienTheoDiaDiem([anhHaNoi, anhChuaRo], haGiang).map(p => p.id), ['p3', 'p1']);
assert.ok(DIA_DIEM_GIOI_THIEU.length >= 20);

// 8. Kiểm tra login-ui.js: có mô tả riêng cho từng ảnh cục bộ và chỉ cập nhật chữ trong onload
const uiSource = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'login-ui.js'), 'utf8');
assert.match(uiSource, /headline:\s*'Đệ nhất hùng quan giữa biển trời miền Trung'/);
assert.match(uiSource, /image\.onload\s*=\s*function\s*\(\)\s*\{[\s\S]*?applyCaption\(photo\);/);
assert.match(uiSource, /REQUEST_TIMEOUT_MS\s*=\s*8000/);

console.log('Đạt: kiểm tra khớp địa điểm ảnh Unsplash (Việt Nam & quốc tế) và đồng bộ hiển thị login-ui.');
