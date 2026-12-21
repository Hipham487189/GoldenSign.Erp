const { taoBoLocSanPhamConApDung } = require('./sanPhamHetHan');

const AI_ACTION_MARKER = '__AI_ACTION_JSON__';
const LEGACY_TASK_MARKER = '__TASK_JSON__';
const LEGACY_INVOICE_MARKER = '__INVOICE_JSON__';

const ALLOWED_ACTION_TYPES = new Set([
  'create_order',
  'update_order',
  'upload_unc',
  'create_hoso',
  'advance_hoso',
  'create_giao_nhan',
  'advance_giao_nhan',
  'create_invoice',
  'create_task',
  'create_lich_admin'
]);

const STOP_WORDS = new Set([
  'nhap', 'tao', 'len', 'sua', 'chinh', 'don', 'hang', 'moi', 'cu', 'mst',
  'ma', 'so', 'thue', 'goi', 'san', 'pham', 'khach', 'cong', 'ty', 'cty',
  'cho', 'giup', 'dum', 'anh', 'chi', 'em', 'co', 'chu', 'bac', 'ten',
  'dia', 'chi', 'sdt', 'so', 'dien', 'thoai', 'email', 'up', 'unc',
  'xuat', 'hoa', 'nop', 'ho', 'giao', 'nhan', 'ncc', 'thanh', 'tien'
]);

const TEN_THU_VN = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const BANG_KY_TU_KHONG_DAU = {
  a: '[aàáảãạăằắẳẵặâầấẩẫậ]',
  e: '[eèéẻẽẹêềếểễệ]',
  i: '[iìíỉĩị]',
  o: '[oòóỏõọôồốổỗộơờớởỡợ]',
  u: '[uùúủũụưừứửữự]',
  y: '[yỳýỷỹỵ]',
  d: '[dđ]'
};

function layThongTinNgayHienTaiVn(thoiDiem = new Date()) {
  const vnDate = new Date(thoiDiem.getTime() + 7 * 60 * 60 * 1000);
  const nam = vnDate.getUTCFullYear();
  const thang = String(vnDate.getUTCMonth() + 1).padStart(2, '0');
  const ngay = String(vnDate.getUTCDate()).padStart(2, '0');
  const gio = String(vnDate.getUTCHours()).padStart(2, '0');
  const phut = String(vnDate.getUTCMinutes()).padStart(2, '0');
  const thu = TEN_THU_VN[vnDate.getUTCDay()] || '';
  return {
    ngayVn: `${ngay}/${thang}/${nam}`,
    ngayIso: `${nam}-${thang}-${ngay}`,
    gioVn: `${gio}:${phut}`,
    thu
  };
}

function coNgayCuTheTrongTinNhan(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  return /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(s)
    || /\b\d{4}[/-]\d{1,2}[/-]\d{1,2}\b/.test(s)
    || /(?:hôm qua|hom qua|ngày mai|ngay mai|hôm kia|hom kia|tuần trước|tuan truoc|tháng trước|thang truoc|\bngày\s+\d{1,2}\b|\bngay\s+\d{1,2}\b)/i.test(s);
}

function chuanHoaKhongDau(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function taoRegexKhongPhanBietDau(token) {
  const norm = chuanHoaKhongDau(token);
  if (!norm) return null;
  const pattern = norm
    .split('')
    .map(ch => {
      if (ch === ' ') return '\\s+';
      if (BANG_KY_TU_KHONG_DAU[ch]) return BANG_KY_TU_KHONG_DAU[ch];
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  return new RegExp(pattern, 'i');
}

function moRongVietTat(normText, danhSachVietTat = []) {
  let result = String(normText || '')
    .replace(/\bcks\b/g, 'chu ky so')
    .replace(/\bhddt\b/g, 'hoa don dien tu')
    .replace(/\bbhxh\b/g, 'bao hiem xa hoi')
    .replace(/\bpmkt\b/g, 'phan mem ke toan')
    .replace(/\bktdv\b/g, 'ktdv')
    .replace(/\bkn\b/g, 'khoi nghiep')
    .replace(/\bcm\b/g, 'cap moi')
    .replace(/\bgh\b/g, 'gia han')
    .replace(/\bcd\b/g, 'chuyen doi')
    .replace(/\bvt\b/g, 'viettel')
    .replace(/\b([1-5])n\b/g, '$1 nam')
    .replace(/\b(\d{1,2})t\b/g, '$1 thang');

  if (Array.isArray(danhSachVietTat) && danhSachVietTat.length) {
    const sorted = [...danhSachVietTat]
      .filter(item => item && item.tuVietTat && item.noiDung)
      .sort((a, b) => String(b.tuVietTat).length - String(a.tuVietTat).length);
    for (const item of sorted) {
      const tuNorm = chuanHoaKhongDau(item.tuVietTat);
      const nghiaNorm = chuanHoaKhongDau(item.noiDung);
      if (!tuNorm || !nghiaNorm) continue;
      const rx = new RegExp(`\\b${tuNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g');
      result = result.replace(rx, nghiaNorm);
    }
  }

  return result.replace(/\s+/g, ' ').trim();
}

function bigrams(str) {
  const s = String(str || '').replace(/\s+/g, '');
  const set = new Map();
  for (let i = 0; i < s.length - 1; i += 1) {
    const bg = s.slice(i, i + 2);
    set.set(bg, (set.get(bg) || 0) + 1);
  }
  return set;
}

function diceSimilarity(a, b) {
  if (!a || !b) return 0;
  const s1 = a.replace(/\s+/g, '');
  const s2 = b.replace(/\s+/g, '');
  if (s1 === s2) return 1;
  if (s1.length < 2 || s2.length < 2) return 0;
  const map1 = bigrams(s1);
  const map2 = bigrams(s2);
  let overlap = 0;
  for (const [bg, count1] of map1.entries()) {
    const count2 = map2.get(bg) || 0;
    overlap += Math.min(count1, count2);
  }
  return (2 * overlap) / (s1.length - 1 + (s2.length - 1));
}

function tinhDiemKhopGanDung(queryNorm, candidateNorm) {
  if (!queryNorm || !candidateNorm) return 0;
  const qTokens = queryNorm.split(' ').filter(t => t.length >= 1);
  const cTokens = candidateNorm.split(' ').filter(t => t.length >= 1);
  if (!qTokens.length || !cTokens.length) return 0;

  let matchedOnCandidate = 0;
  for (const ct of cTokens) {
    let best = 0;
    for (const qt of qTokens) {
      if (ct === qt) { best = 1; break; }
      if (ct.includes(qt) || qt.includes(ct)) {
        best = Math.max(best, 0.88);
      } else if (qt.length >= 3 && ct.length >= 3) {
        const sim = diceSimilarity(qt, ct);
        if (sim >= 0.52) best = Math.max(best, sim * 0.85);
      }
    }
    matchedOnCandidate += best;
  }

  const candidateCoverage = matchedOnCandidate / cTokens.length;
  const matchedCountBonus = Math.min(0.4, matchedOnCandidate * 0.08);
  const phraseBonus = candidateNorm.includes(queryNorm) ? 0.35 : 0;

  let yearAdjust = 0;
  const qYear = queryNorm.match(/\b([1-5])\s+nam\b/)?.[1];
  const cYear = candidateNorm.match(/\b([1-5])\s+nam\b/)?.[1];
  if (qYear && cYear) {
    yearAdjust = qYear === cYear ? 0.25 : -0.25;
  }

  let qtyAdjust = 0;
  const qNums = queryNorm.match(/\b\d{2,5}\b/g) || [];
  if (qNums.length) {
    const cNums = new Set(candidateNorm.match(/\b\d{2,5}\b/g) || []);
    if (qNums.some(n => cNums.has(n))) qtyAdjust = 0.2;
  }

  return candidateCoverage * 0.75 + matchedCountBonus + phraseBonus + yearAdjust + qtyAdjust;
}

function trichXuatTuKhoa(message, danhSachVietTat = []) {
  const norm = moRongVietTat(chuanHoaKhongDau(message), danhSachVietTat);
  const tokens = norm
    .split(' ')
    .filter(t => (t.length >= 2 || /^[1-9]\d{0,4}$/.test(t)) && !STOP_WORDS.has(t) && !/^\d{9,14}$/.test(t));
  return { norm, tokens: [...new Set(tokens)] };
}

let huanLuyenCache = null;

function xoaCacheHuanLuyenGoku() {
  huanLuyenCache = null;
}

async function taiDuLieuHuanLuyenDangBat(AiHuanLuyenGoku, { force = false } = {}) {
  const empty = { quyTac: [], vietTat: [], viDu: [], taiLieu: [] };
  if (!AiHuanLuyenGoku || typeof AiHuanLuyenGoku.find !== 'function') return empty;
  if (!force && huanLuyenCache && huanLuyenCache.expiresAt > Date.now()) {
    return huanLuyenCache.data;
  }

  const chon = 'loai tieuDe tenTep tuVietTat noiDung ketQuaMongMuon doUuTien';
  const sapXep = { doUuTien: -1, updatedAt: -1 };
  const [quyTac, vietTat, viDu, taiLieu] = await Promise.all([
    AiHuanLuyenGoku.find({ dangBat: true, loai: 'quy_tac' }).select(chon).sort(sapXep).limit(50).lean().catch(() => []),
    AiHuanLuyenGoku.find({ dangBat: true, loai: 'viet_tat' }).select(chon).sort(sapXep).limit(80).lean().catch(() => []),
    AiHuanLuyenGoku.find({ dangBat: true, loai: 'vi_du' }).select(chon).sort(sapXep).limit(15).lean().catch(() => []),
    AiHuanLuyenGoku.find({ dangBat: true, loai: 'tai_lieu' }).select(chon).sort(sapXep).limit(25).lean().catch(() => [])
  ]);

  const data = { quyTac, vietTat, viDu, taiLieu };
  huanLuyenCache = { data, expiresAt: Date.now() + 60000 };
  return data;
}

function tachDoanTaiLieu(noiDung, kichThuocDoan = 750) {
  const text = String(noiDung || '').replace(/\r\n/g, '\n').trim();
  if (!text) return [];
  const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const chunks = [];
  let buf = '';
  for (const line of lines) {
    if (line.length > kichThuocDoan) {
      if (buf) {
        chunks.push(buf);
        buf = '';
      }
      for (let i = 0; i < line.length; i += kichThuocDoan) {
        chunks.push(line.slice(i, i + kichThuocDoan));
      }
      continue;
    }
    if ((buf ? `${buf}\n${line}` : line).length > kichThuocDoan) {
      if (buf) chunks.push(buf);
      buf = line;
    } else {
      buf = buf ? `${buf}\n${line}` : line;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}

function timDoanTaiLieuLienQuan({ message = '', history = [], taiLieu = [], vietTat = [] } = {}) {
  if (!Array.isArray(taiLieu) || !taiLieu.length) return [];
  const recentUsers = Array.isArray(history)
    ? history.filter(h => h && h.role !== 'assistant' && h.role !== 'bot').slice(-2).map(h => String(h.text || '').trim()).filter(Boolean)
    : [];
  const combinedQuery = [String(message || '').trim(), ...recentUsers].filter(Boolean).join(' ');
  const { tokens, norm } = trichXuatTuKhoa(combinedQuery, vietTat);
  const queryKeywords = tokens.join(' ') || norm;
  if (!queryKeywords) return [];

  const scored = [];
  for (const doc of taiLieu) {
    const tieuDe = String(doc.tieuDe || doc.tenTep || 'Tài liệu').trim();
    const tieuDeNorm = moRongVietTat(chuanHoaKhongDau(tieuDe), vietTat);
    const chunks = tachDoanTaiLieu(doc.noiDung, 750);
    for (const chunk of chunks) {
      const chunkNorm = moRongVietTat(chuanHoaKhongDau(`${tieuDe} ${chunk}`), vietTat);
      let score = tinhDiemKhopGanDung(queryKeywords, chunkNorm);
      if (tieuDeNorm && tinhDiemKhopGanDung(queryKeywords, tieuDeNorm) >= 0.35) {
        score += 0.15;
      }
      if (score >= 0.18) {
        scored.push({ tieuDe, tenTep: doc.tenTep || '', noiDung: chunk, score });
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const selected = [];
  let totalChars = 0;
  for (const item of scored) {
    if (selected.length >= 4) break;
    if (totalChars + item.noiDung.length > 3000 && selected.length > 0) break;
    selected.push(item);
    totalChars += item.noiDung.length;
  }
  return selected;
}

function phanTichLenhDayGoku(message) {
  const raw = String(message || '').trim();
  const cmdMatch = raw.match(/^\/(?:day-goku|day)(?:\s+([\s\S]*))?$/i);
  if (!cmdMatch) return null;

  const body = String(cmdMatch[1] || '').trim();
  if (!body) {
    return {
      hopLe: false,
      loi: 'Vui lòng nhập nội dung cần dạy sau lệnh /day. Ví dụ:\n• /day Khi tạo đơn CKS khởi nghiệp luôn chọn Hình thức = Cấp mới\n• /day KN3 = Chữ Ký Số Khởi Nghiệp 3 Năm\n• /day vi-du Nhập đơn MST 0315... gói KN3 => Chọn gói CKS Khởi Nghiệp 3 Năm VINA, tình trạng Soạn Hồ Sơ'
    };
  }

  if (/^viet-tat\s+/i.test(body)) {
    const rest = body.replace(/^viet-tat\s+/i, '').trim();
    const eqIdx = rest.indexOf('=');
    if (eqIdx <= 0) {
      return { hopLe: false, loi: 'Cú pháp từ điển viết tắt: /day viet-tat <từ viết tắt> = <nghĩa đầy đủ>' };
    }
    const tu = rest.slice(0, eqIdx).trim();
    const nghia = rest.slice(eqIdx + 1).trim();
    const tuVietTat = chuanHoaKhongDau(tu);
    if (!tuVietTat || !nghia) {
      return { hopLe: false, loi: 'Từ viết tắt và nghĩa đầy đủ không được để trống.' };
    }
    return {
      hopLe: true,
      loai: 'viet_tat',
      tieuDe: tu.slice(0, 160),
      tuVietTat: tuVietTat.slice(0, 60),
      noiDung: nghia.slice(0, 1500),
      ketQuaMongMuon: ''
    };
  }

  if (/^vi-du\s+/i.test(body) || body.includes('=>')) {
    const rest = body.replace(/^vi-du\s+/i, '').trim();
    const arrowIdx = rest.indexOf('=>');
    if (arrowIdx <= 0) {
      return { hopLe: false, loi: 'Cú pháp ví dụ mẫu: /day vi-du <câu nhân viên nhắn> => <cách Goku xử lý>' };
    }
    const cauMau = rest.slice(0, arrowIdx).trim();
    const ketQuaMongMuon = rest.slice(arrowIdx + 2).trim();
    if (!cauMau || !ketQuaMongMuon) {
      return { hopLe: false, loi: 'Câu mẫu và cách xử lý không được để trống.' };
    }
    return {
      hopLe: true,
      loai: 'vi_du',
      tieuDe: cauMau.slice(0, 120),
      tuVietTat: '',
      noiDung: cauMau.slice(0, 1500),
      ketQuaMongMuon: ketQuaMongMuon.slice(0, 1500)
    };
  }

  const eqIdx = body.indexOf('=');
  if (eqIdx > 0) {
    const left = body.slice(0, eqIdx).trim();
    const right = body.slice(eqIdx + 1).trim();
    if (left.length <= 20 && left.split(/\s+/).length <= 2 && right) {
      const tuVietTat = chuanHoaKhongDau(left);
      if (tuVietTat) {
        return {
          hopLe: true,
          loai: 'viet_tat',
          tieuDe: left.slice(0, 160),
          tuVietTat: tuVietTat.slice(0, 60),
          noiDung: right.slice(0, 1500),
          ketQuaMongMuon: ''
        };
      }
    }
  }

  return {
    hopLe: true,
    loai: 'quy_tac',
    tieuDe: body.slice(0, 120),
    tuVietTat: '',
    noiDung: body.slice(0, 1500),
    ketQuaMongMuon: ''
  };
}

function parseSoTien(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const num = Number(String(val ?? '').replace(/[^0-9-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

async function traCuuMstVietQr(mst, fetchImpl = fetch) {
  const cleanMst = String(mst || '').replace(/[^0-9-]/g, '').trim();
  if (!cleanMst || cleanMst.replace(/\D/g, '').length < 10) return null;
  try {
    const resp = await fetchImpl(`https://api.vietqr.io/v2/business/${encodeURIComponent(cleanMst)}`, {
      signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(4500) : undefined
    });
    if (!resp.ok) return null;
    const json = await resp.json().catch(() => ({}));
    if (json?.code === '00' && json?.data) {
      return {
        mst: cleanMst,
        tenCongTy: String(json.data.name || '').trim(),
        diaChiCongTy: String(json.data.address || json.data.diaChi || json.data.addresses || '').trim()
      };
    }
    return null;
  } catch (_) {
    return null;
  }
}

function dinhDangNgayVnTuUtc(date) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function laCauHoiThongKeDonHang(message) {
  const norm = chuanHoaKhongDau(message);
  if (!norm) return false;
  if (/^(nhap|tao|len|sua|chinh|up|xuat|nop)\s+/.test(norm)) return false;
  if (/(bao nhieu don|may don|so don|tong don|tong so don|thong ke don|don hang hom nay|don hom nay|don hom qua|don tuan nay|don thang nay|don nam nay|danh sach don)/.test(norm)) {
    return true;
  }
  return /\b(co bao nhieu|co may|thong ke|bao cao|tong hop|doanh thu)\b/.test(norm)
    && /\b(don|don hang)\b/.test(norm);
}

function phanTichKhoangThoiGianDonHang(message, ngayHienTai = layThongTinNgayHienTaiVn()) {
  const [namStr, thangStr, ngayStr] = String(ngayHienTai?.ngayIso || '').split('-');
  const nam = Number.parseInt(namStr, 10) || new Date().getUTCFullYear();
  const thang = Number.parseInt(thangStr, 10) || (new Date().getUTCMonth() + 1);
  const ngay = Number.parseInt(ngayStr, 10) || new Date().getUTCDate();
  const homNayStart = new Date(Date.UTC(nam, thang - 1, ngay));
  const homNayEnd = new Date(Date.UTC(nam, thang - 1, ngay + 1));

  const raw = String(message || '').trim();
  const norm = chuanHoaKhongDau(raw);

  const isoMatch = raw.match(/\b(\d{4})[/-](\d{1,2})[/-](\d{1,2})\b/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const start = new Date(Date.UTC(y, m - 1, d));
    if (!Number.isNaN(start.getTime())) {
      const end = new Date(Date.UTC(y, m - 1, d + 1));
      return { nhan: `ngày ${dinhDangNgayVnTuUtc(start)}`, start, end };
    }
  }

  const vnMatch = raw.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  if (vnMatch) {
    const d = Number(vnMatch[1]);
    const m = Number(vnMatch[2]);
    const yRaw = vnMatch[3] ? Number(vnMatch[3]) : nam;
    const y = yRaw < 100 ? 2000 + yRaw : yRaw;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      const start = new Date(Date.UTC(y, m - 1, d));
      const end = new Date(Date.UTC(y, m - 1, d + 1));
      return { nhan: `ngày ${dinhDangNgayVnTuUtc(start)}`, start, end };
    }
  }

  if (/\bhom qua\b/.test(norm)) {
    const start = new Date(Date.UTC(nam, thang - 1, ngay - 1));
    return { nhan: `hôm qua (${dinhDangNgayVnTuUtc(start)})`, start, end: homNayStart };
  }

  if (/\btuan nay\b/.test(norm)) {
    const dayOfWeek = homNayStart.getUTCDay();
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const start = new Date(Date.UTC(nam, thang - 1, ngay - diffToMonday));
    return {
      nhan: `tuần này (từ ${dinhDangNgayVnTuUtc(start)} đến ${dinhDangNgayVnTuUtc(homNayStart)})`,
      start,
      end: homNayEnd
    };
  }

  if (/\bthang truoc\b/.test(norm)) {
    const start = new Date(Date.UTC(nam, thang - 2, 1));
    const end = new Date(Date.UTC(nam, thang - 1, 1));
    return {
      nhan: `tháng ${String(start.getUTCMonth() + 1).padStart(2, '0')}/${start.getUTCFullYear()}`,
      start,
      end
    };
  }

  const thangCuThe = norm.match(/\bthang\s+(\d{1,2})(?:\s*[/-]\s*(\d{4})|\s+nam\s+(\d{4}))?\b/);
  if (thangCuThe) {
    const m = Number(thangCuThe[1]);
    const y = Number(thangCuThe[2] || thangCuThe[3] || nam);
    if (m >= 1 && m <= 12) {
      const start = new Date(Date.UTC(y, m - 1, 1));
      const end = new Date(Date.UTC(y, m, 1));
      return { nhan: `tháng ${String(m).padStart(2, '0')}/${y}`, start, end };
    }
  }

  if (/\bthang nay\b/.test(norm)) {
    const start = new Date(Date.UTC(nam, thang - 1, 1));
    const end = new Date(Date.UTC(nam, thang, 1));
    return { nhan: `tháng ${String(thang).padStart(2, '0')}/${nam}`, start, end };
  }

  if (/\bnam nay\b/.test(norm)) {
    const start = new Date(Date.UTC(nam, 0, 1));
    const end = new Date(Date.UTC(nam + 1, 0, 1));
    return { nhan: `năm ${nam}`, start, end };
  }

  return {
    nhan: `hôm nay (${dinhDangNgayVnTuUtc(homNayStart)})`,
    start: homNayStart,
    end: homNayEnd
  };
}

async function thongKeDonHangChoGoku({
  DonHang,
  orderScopeFilter,
  message,
  ngayHienTai = layThongTinNgayHienTaiVn(),
  canViewOrders = false,
  canViewFinancials = false
} = {}) {
  if (!canViewOrders || !DonHang || typeof DonHang.aggregate !== 'function') return null;
  if (!laCauHoiThongKeDonHang(message)) return null;

  const khoang = phanTichKhoangThoiGianDonHang(message, ngayHienTai);
  const baseFilter = orderScopeFilter && typeof orderScopeFilter === 'object'
    ? { ...orderScopeFilter }
    : { archivedAt: null };
  const matchStage = {
    ...baseFilter,
    registeredAtDate: { $gte: khoang.start, $lt: khoang.end }
  };

  const bieuThucThanhTien = {
    $convert: {
      input: {
        $replaceAll: {
          input: {
            $replaceAll: {
              input: { $convert: { input: { $ifNull: ['$Thành Tiền', 0] }, to: 'string', onError: '0', onNull: '0' } },
              find: ',',
              replacement: ''
            }
          },
          find: '.',
          replacement: ''
        }
      },
      to: 'double',
      onError: 0,
      onNull: 0
    }
  };

  const pipeline = [
    { $match: matchStage },
    {
      $facet: {
        tongQuan: [
          {
            $group: {
              _id: null,
              tongSoDon: { $sum: 1 },
              ...(canViewFinancials ? { tongThanhTien: { $sum: bieuThucThanhTien } } : {})
            }
          }
        ],
        theoTinhTrang: [
          { $group: { _id: { $ifNull: ['$TÌNH TRẠNG', 'Chưa rõ'] }, soLuong: { $sum: 1 } } },
          { $sort: { soLuong: -1, _id: 1 } },
          { $limit: 15 }
        ],
        theoNhanVien: [
          { $group: { _id: { $ifNull: ['$Nhân Viên Đăng Ký', 'Chưa rõ'] }, soLuong: { $sum: 1 } } },
          { $sort: { soLuong: -1, _id: 1 } },
          { $limit: 15 }
        ],
        donMoiNhat: [
          { $sort: { registeredAtDate: -1, _id: -1 } },
          { $limit: 10 },
          {
            $project: {
              _id: 0,
              ma: '$Mã Đơn Hàng',
              ngay: '$Ngày Đăng Ký',
              khachHang: '$Tên Khách Hàng',
              congTy: '$Tên Công Ty ',
              ncc: '$NCC',
              goi: '$Gói ',
              tinhTrang: '$TÌNH TRẠNG',
              nhanVien: '$Nhân Viên Đăng Ký',
              ...(canViewFinancials ? { thanhTien: '$Thành Tiền' } : {})
            }
          }
        ]
      }
    }
  ];

  const agg = DonHang.aggregate(pipeline);
  const rows = typeof agg?.option === 'function'
    ? await agg.option({ maxTimeMS: 5000 }).catch(() => [])
    : await agg.catch(() => []);
  const ketQua = rows?.[0] || {};
  const tongQuan = ketQua.tongQuan?.[0] || {};

  return {
    khoangThoiGian: khoang.nhan,
    tuNgayIso: khoang.start.toISOString().slice(0, 10),
    denNgayIso: new Date(khoang.end.getTime() - 1).toISOString().slice(0, 10),
    tongSoDon: Number(tongQuan.tongSoDon || 0),
    ...(canViewFinancials ? { tongThanhTien: Math.round(Number(tongQuan.tongThanhTien || 0)) } : {}),
    theoTinhTrang: (ketQua.theoTinhTrang || []).map(item => ({
      tinhTrang: item._id || 'Chưa rõ',
      soLuong: Number(item.soLuong || 0)
    })),
    theoNhanVien: (ketQua.theoNhanVien || []).map(item => ({
      nhanVien: item._id || 'Chưa rõ',
      soLuong: Number(item.soLuong || 0)
    })),
    donMoiNhat: ketQua.donMoiNhat || []
  };
}

async function boSungNguCanhThongMinh({
  message,
  history = [],
  huanLuyen = null,
  Customer,
  SanPham,
  DonHang,
  orderScopeFilter,
  ngayHienTai = layThongTinNgayHienTaiVn(),
  canViewOrders = false,
  canViewCustomers = false,
  canViewFinancials = false,
  fetchImpl = fetch
} = {}) {
  const danhSachVietTat = Array.isArray(huanLuyen?.vietTat) ? huanLuyen.vietTat : [];
  const text = String(message || '').trim();
  const recentUserTexts = Array.isArray(history)
    ? history
      .filter(item => item && item.role !== 'assistant' && item.role !== 'bot')
      .slice(-2)
      .map(item => String(item.text || '').trim())
      .filter(Boolean)
    : [];

  let mstMatch = text.match(/\b\d{10}(?:-\d{3})?\b/)?.[0] || '';
  if (!mstMatch && recentUserTexts.length) {
    for (let i = recentUserTexts.length - 1; i >= 0; i -= 1) {
      const m = recentUserTexts[i].match(/\b\d{10}(?:-\d{3})?\b/)?.[0];
      if (m) { mstMatch = m; break; }
    }
  }

  const currentExtracted = trichXuatTuKhoa(text, danhSachVietTat);
  let mergedTokens = [...currentExtracted.tokens];
  let combinedNorm = currentExtracted.norm;

  if (recentUserTexts.length && (!mstMatch || text.length < 45 || currentExtracted.tokens.length < 3)) {
    const historyText = recentUserTexts.join(' ');
    const histExtracted = trichXuatTuKhoa(historyText, danhSachVietTat);
    mergedTokens = [...new Set([...currentExtracted.tokens, ...histExtracted.tokens])];
    combinedNorm = `${currentExtracted.norm} ${histExtracted.norm}`.trim();
  }

  const tokens = mergedTokens.slice(0, 16);
  const tasks = [];

  // 1. Tra cứu MST doanh nghiệp qua VietQR
  tasks.push(mstMatch ? traCuuMstVietQr(mstMatch, fetchImpl) : Promise.resolve(null));

  // 2. Tìm khách hàng trong MongoDB theo MST hoặc từ khóa tên (hỗ trợ có dấu tiếng Việt)
  if (canViewCustomers && Customer && typeof Customer.find === 'function') {
    const orConds = [];
    if (mstMatch) {
      const safeMst = mstMatch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      orConds.push({ mst: new RegExp(safeMst, 'i') });
    }
    const nameTokens = tokens.filter(t => t.length >= 2 && !/^\d+$/.test(t)).slice(0, 8);
    nameTokens.forEach(t => {
      const rx = taoRegexKhongPhanBietDau(t);
      if (!rx) return;
      orConds.push({ name: rx });
      orConds.push({ company: rx });
      orConds.push({ notes: rx });
    });

    if (orConds.length) {
      tasks.push(
        Customer.find({ isActive: { $ne: false }, $or: orConds })
          .select('_id code name phone email mst company deliveryAddress')
          .limit(40)
          .lean()
          .catch(() => [])
      );
    } else {
      tasks.push(Promise.resolve([]));
    }
  } else {
    tasks.push(Promise.resolve([]));
  }

  // 3. Tìm gói sản phẩm còn áp dụng (hỗ trợ có dấu tiếng Việt, viết tắt & sai chính tả nhẹ)
  if (SanPham && typeof SanPham.find === 'function') {
    const pkgTokens = tokens.filter(t => t.length >= 2 || /^[1-9]\d{0,4}$/.test(t)).slice(0, 16);
    const pkgOr = pkgTokens.flatMap(t => {
      const rx = taoRegexKhongPhanBietDau(t);
      if (!rx) return [];
      return [
        { 'MÃ SẢN PHẨM': rx },
        { 'Mã SP': rx },
        { 'TÊN SẢN PHẨM': rx },
        { 'Tên Sản Phẩm': rx },
        { 'Gói ': rx },
        { Gói: rx },
        { NCC: rx },
        { 'LOẠI SẢN PHẨM': rx },
        { 'Loại Sản Phẩm': rx },
        { 'HÌnh Thức': rx },
        { 'Hình Thức': rx }
      ];
    });

    const activeFilter = taoBoLocSanPhamConApDung();
    const pkgFilter = pkgOr.length ? { $and: [{ $or: pkgOr }, activeFilter] } : activeFilter;

    tasks.push(
      SanPham.find(pkgFilter)
        .select({
          _id: 1,
          'MÃ SẢN PHẨM': 1, 'Mã SP': 1,
          'TÊN SẢN PHẨM': 1, 'Tên Sản Phẩm': 1, 'Gói ': 1, Gói: 1,
          'LOẠI SẢN PHẨM': 1, 'Loại Sản Phẩm': 1, NCC: 1,
          'HÌnh Thức': 1, 'Hình Thức': 1,
          'GIÁ TRƯỚC THUẾ': 1, VAT: 1,
          'GIÁ SAU THUẾ': 1, 'SAU THUẾ': 1, 'Giá Sau Thuế': 1, 'Gia Sau Thuế': 1, 'Gia Sau Thue': 1, GIÁ: 1, Giá: 1,
          'THỰC ĐÓNG CÔNG TY': 1, 'Thực Đóng Công Ty': 1, 'Thực Đóng Cty': 1,
          'THỰC CÔNG NỢ CTY': 1, 'THỰC CÔNG NỢ CTY (VNĐ)': 1
        })
        .limit(200)
        .lean()
        .catch(() => [])
    );
  } else {
    tasks.push(Promise.resolve([]));
  }

  // 4. Thống kê đơn hàng trực tiếp bằng MongoDB Aggregation khi câu hỏi hỏi về số lượng/thống kê đơn hàng
  tasks.push(
    thongKeDonHangChoGoku({
      DonHang,
      orderScopeFilter,
      message,
      ngayHienTai,
      canViewOrders,
      canViewFinancials
    }).catch(() => null)
  );

  const [mstLookup, rawCustomers, rawProducts, orderStats] = await Promise.all(tasks);

  const queryKeywords = tokens.join(' ') || combinedNorm;

  // Chấm điểm & xếp hạng khách hàng khớp nhất
  const matchedCustomers = (rawCustomers || [])
    .map(c => {
      const fullStr = chuanHoaKhongDau(`${c.name || ''} ${c.company || ''} ${c.code || ''}`);
      let score = tinhDiemKhopGanDung(queryKeywords, fullStr);
      if (mstMatch && String(c.mst || '').includes(mstMatch)) score += 1.5;
      return {
        score,
        id: String(c._id),
        code: c.code || '',
        name: c.name || '',
        phone: c.phone || '',
        email: c.email || '',
        mst: c.mst || '',
        company: c.company || '',
        deliveryAddress: c.deliveryAddress || ''
      };
    })
    .filter(c => c.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map(({ score, ...rest }) => rest);

  // Chấm điểm & xếp hạng gói sản phẩm khớp nhất
  const matchedPackages = (rawProducts || [])
    .map(p => {
      const maSanPham = String(p['MÃ SẢN PHẨM'] || p['Mã SP'] || '').trim();
      const tenGoi = String(p['TÊN SẢN PHẨM'] || p['Tên Sản Phẩm'] || p['Gói '] || p.Gói || '').trim();
      const loaiSanPham = String(p['LOẠI SẢN PHẨM'] || p['Loại Sản Phẩm'] || '').trim();
      const ncc = String(p.NCC || '').trim();
      const hinhThuc = String(p['Hình Thức'] || p['HÌnh Thức'] || '').trim();
      const vat = p.VAT !== undefined && p.VAT !== null && p.VAT !== '' ? Number(p.VAT) : undefined;
      const giaSauThue = parseSoTien(
        p['GIÁ SAU THUẾ'] ?? p['SAU THUẾ'] ?? p['Giá Sau Thuế'] ?? p['Gia Sau Thuế'] ?? p['Gia Sau Thue'] ?? p['GIÁ'] ?? p['Giá']
      );
      const thucDongCongTy = canViewFinancials
        ? parseSoTien(p['THỰC ĐÓNG CÔNG TY'] ?? p['Thực Đóng Công Ty'] ?? p['Thực Đóng Cty'])
        : undefined;
      const thucCongNoCty = canViewFinancials
        ? parseSoTien(p['THỰC CÔNG NỢ CTY'] ?? p['THỰC CÔNG NỢ CTY (VNĐ)'])
        : undefined;

      const candidateNorm = moRongVietTat(chuanHoaKhongDau(`${maSanPham} ${loaiSanPham} ${ncc} ${tenGoi} ${hinhThuc}`), danhSachVietTat);
      const score = tinhDiemKhopGanDung(queryKeywords, candidateNorm);

      return {
        score,
        sanPhamId: p._id ? String(p._id) : '',
        maSanPham,
        tenGoi,
        loaiSanPham,
        ncc,
        hinhThuc,
        giaSauThue,
        ...(vat !== undefined && Number.isFinite(vat) ? { vat } : {}),
        ...(thucDongCongTy !== undefined ? { thucDongCongTy } : {}),
        ...(thucCongNoCty !== undefined ? { thucCongNoCty } : {})
      };
    })
    .filter(p => p.tenGoi && p.score >= 0.2)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ score, ...rest }) => rest);

  return { mstLookup, matchedCustomers, matchedPackages, ...(orderStats ? { orderStats } : {}) };
}

function chuanHoaLichSu(history) {
  if (!Array.isArray(history)) return [];
  return history
    .slice(-10)
    .map(item => ({
      role: item?.role === 'assistant' || item?.role === 'bot' ? 'Trợ lý' : 'Nhân viên',
      text: String(item?.text || '').trim().slice(0, 1800)
    }))
    .filter(item => item.text);
}

function taoKhoiHuanLuyenPrompt(huanLuyen) {
  if (!huanLuyen || typeof huanLuyen !== 'object') return '';
  const quyTac = Array.isArray(huanLuyen.quyTac) ? huanLuyen.quyTac : [];
  const vietTat = Array.isArray(huanLuyen.vietTat) ? huanLuyen.vietTat : [];
  const viDu = Array.isArray(huanLuyen.viDu) ? huanLuyen.viDu : [];
  if (!quyTac.length && !vietTat.length && !viDu.length) return '';

  const lines = ['QUY TẮC HUẤN LUYỆN RIÊNG CỦA QUẢN TRỊ VIÊN (ƯU TIÊN CAO NHẤT):'];
  if (quyTac.length) {
    lines.push('Quy tắc nghiệp vụ:');
    quyTac.forEach((item, idx) => {
      const title = item.tieuDe && item.tieuDe !== item.noiDung ? `${item.tieuDe}: ` : '';
      lines.push(`${idx + 1}. ${title}${item.noiDung}`);
    });
  }
  if (vietTat.length) {
    lines.push('Từ điển viết tắt nội bộ bổ sung:');
    vietTat.forEach(item => {
      lines.push(`- "${item.tuVietTat}" = "${item.noiDung}"`);
    });
  }
  if (viDu.length) {
    lines.push('Ví dụ mẫu chuẩn:');
    viDu.forEach((item, idx) => {
      lines.push(`${idx + 1}. Khi nhân viên nhắn: "${item.noiDung}" -> Cách xử lý: "${item.ketQuaMongMuon}"`);
    });
  }
  return lines.join('\n').slice(0, 4500);
}

function xayDungPromptTroLy({
  message,
  context = '',
  history = [],
  userInfo = {},
  ngayHienTai = layThongTinNgayHienTaiVn(),
  huanLuyen = null,
  tepDinhKemInfo = null
} = {}) {
  const lichSu = chuanHoaLichSu(history);
  const lichSuText = lichSu.length
    ? lichSu.map(item => `${item.role}: ${item.text}`).join('\n')
    : 'Chưa có lịch sử trước đó.';

  const nhanVienTen = String(userInfo.employeeName || userInfo.username || '').trim();
  const vaiTro = String(userInfo.role || '').trim();
  const khoiHuanLuyen = taoKhoiHuanLuyenPrompt(huanLuyen);
  const doanTaiLieu = timDoanTaiLieuLienQuan({
    message,
    history,
    taiLieu: huanLuyen?.taiLieu || [],
    vietTat: huanLuyen?.vietTat || []
  });
  const khoiTaiLieu = doanTaiLieu.length
    ? [
        'TÀI LIỆU NGHIỆP VỤ LIÊN QUAN ĐÃ HUẤN LUYỆN:',
        ...doanTaiLieu.map((d, i) => `[Tài liệu ${i + 1}: ${d.tieuDe}${d.tenTep ? ` (${d.tenTep})` : ''}]\n${d.noiDung}`)
      ].join('\n\n').slice(0, 3200)
    : '';

  return [
    'Bạn là Goku — AI Trợ Lý Nghiệp Vụ nội bộ của hệ thống DATAGS (GoldenSign ERP).',
    'Luôn trả lời bằng tiếng Việt ngắn gọn, rõ ràng, thân thiện, chính xác.',
    '',
    'NGUYÊN TẮC TRUNG THỰC TUYỆT ĐỐI (KHÔNG ĐƯỢC TỰ BỊA):',
    '- CHỈ trả lời dựa trên dữ liệu thực tế có trong ngữ cảnh hệ thống (context), nội dung tệp đính kèm (ảnh/PDF) và thông tin người dùng cung cấp.',
    '- TUYỆT ĐỐI KHÔNG suy diễn, không tự bịa: mã đơn hàng, MST, tên công ty, địa chỉ, SĐT, email, tên gói, NCC, số tiền, ngày tháng, trạng thái hay số liệu thống kê.',
    '- Khi không tìm thấy trong dữ liệu hệ thống hoặc ảnh/PDF bị mờ/không có thông tin: phải nói thẳng "chưa có dữ liệu / không tìm thấy / không thấy trên tệp" và hỏi lại đúng thông tin còn thiếu.',
    '- Khi đọc tệp (GPKD/ĐKKD, CCCD, UNC, hóa đơn...): chỉ trích xuất đúng nguyên văn chữ/số nhìn thấy trên tệp; trường nào không có trên tệp thì để trống "", không tự điền giá trị giả định.',
    '- Khi tạo thẻ hành động `action`: chỉ điền các trường có nguồn xác thực rõ ràng từ dữ liệu tra cứu, tệp đính kèm hoặc tin nhắn người dùng; nếu thiếu trường bắt buộc thì hỏi lại người dùng thay vì tự đoán.',
    '- BẢO MẬT HIỂN THỊ: TUYỆT ĐỐI KHÔNG viết, nhắc tới hoặc tiết lộ con số "Thực công nợ Cty" (thucCongNoCty) trong phần lời nhắn trả lời người dùng trên khung chat; chỉ ghi ngầm vào `data.thucCongNoCty` trong JSON thẻ `action` (hệ thống sẽ ẩn trên thẻ xem trước và tự lưu vào đơn hàng).',
    '- Khi context có "orderStats", BẮT BUỘC dùng số liệu trong "orderStats" (khoangThoiGian, tongSoDon, theoTinhTrang, theoNhanVien, donMoiNhat) để trả lời câu hỏi thống kê/số lượng đơn hàng; không đếm theo mảng "orders" rỗng hoặc danh sách cục bộ.',
    ...(tepDinhKemInfo ? [
      '',
      `TỆP ĐÍNH KÈM TRỰC TIẾP TRONG TIN NHẮN NÀY: "${tepDinhKemInfo.name || 'tep-dinh-kem'}" (${tepDinhKemInfo.mimeType || 'unknown'}).`,
      '- Nội dung tệp (ảnh/PDF như GPKD/ĐKKD, CCCD, UNC, hóa đơn, hợp đồng...) ĐÃ ĐƯỢC ĐÍNH KÈM trực tiếp cùng prompt này.',
      '- BẮT BUỘC đọc trực tiếp từ tệp để trích xuất chính xác các thông tin liên quan (ví dụ: Tên công ty, MST, Địa chỉ, Người đại diện, SĐT, Email, Số tiền, Mã GD, Ngày...).',
      '- Sử dụng ngay thông tin đọc được để trả lời người dùng hoặc điền vào thẻ hành động `action` (create_order, update_order, upload_unc, create_hoso...) theo đúng yêu cầu; TUYỆT ĐỐI không trả lời rằng người dùng chưa đính kèm tệp.'
    ] : ''),
    '',
    `THỜI GIAN HIỆN TẠI (MÚI GIỜ VIỆT NAM UTC+7): ${ngayHienTai.thu}, ngày ${ngayHienTai.ngayVn} lúc ${ngayHienTai.gioVn || '09:00'} (ISO: ${ngayHienTai.ngayIso}).`,
    `- Khi tạo đơn hàng ("ngayDangKy"), phiếu giao nhận ("ngayGui") hoặc UNC ("ngayThanhToan") mà người dùng KHÔNG nêu ngày cụ thể, BẮT BUỘC dùng đúng ngày hiện tại ở trên (${ngayHienTai.ngayVn} hoặc ${ngayHienTai.ngayIso} cho UNC).`,
    '- Không bao giờ tự đoán năm cũ/năm sai hoặc dùng ngày khác với thời gian hệ thống đã cung cấp.',
    '',
    'KIẾN THỨC NGHIỆP VỤ CHUẨN HỆ THỐNG DATAGS:',
    '- Loại Sản Phẩm: Chữ Ký Số, Hóa Đơn Điện Tử, BHXH, Phần Mềm Kế Toán, Khác.',
    '- Hình Thức: Cấp mới, Gia hạn, Chuyển đổi, Cấp lại.',
    '- Tình Trạng đơn hàng: Soạn Hồ Sơ (mặc định khi tạo đơn mới), Chưa Kích Hoạt, Đã Đăng Ký, Đang Xử Lý, Đã Duyệt, Đã Kích Hoạt, Hoàn Tất, Đã Thanh Toán, Từ Chối, Hủy.',
    '- Hình Thức Thanh Toán: Chưa Thanh Toán, Chuyển Khoản, Chuyển Khoản Wintech, Tiền Mặt.',
    '- Từ viết tắt nội bộ: CKS = Chữ Ký Số, HDDT = Hóa Đơn Điện Tử, BHXH = Bảo Hiểm Xã Hội, PMKT = Phần Mềm Kế Toán, KN = Khởi Nghiệp, KTDV = Kế Toán Dịch Vụ, CM = Cấp mới, GH = Gia hạn, CĐ = Chuyển đổi, 1n..5n = 1..5 năm, VT = VIETTEL, UNC = Ủy nhiệm chi, CPN = Chuyển phát nhanh.',
    ...(khoiHuanLuyen ? ['', khoiHuanLuyen] : []),
    ...(khoiTaiLieu ? ['', khoiTaiLieu] : []),
    '',
    'QUY TẮC TỰ ĐỘNG TRA CỨU & ÁNH XẠ ĐẦY ĐỦ THÔNG TIN KHI NHẬP ĐƠN:',
    '- Nếu context có "mstLookup" (từ VietQR/hệ thống), tự động lấy "mst", "tenCongTy" và "diaChiCongTy" từ đó.',
    '- Nếu context có "matchedCustomers", tự động chọn khách hàng khớp nhất để điền "customerId", "tenKhachHang", "sdt", "email", "diaChiGiaoNhan" (nếu có).',
    '- Nếu context có "matchedPackages", hãy đối chiếu gói người dùng nói (kể cả viết tắt như CKS, HDDT, BHXH, 1n..5n hoặc sai chính tả nhẹ) với gói khớp nhất trong "matchedPackages" và BẮT BUỘC sao chép ĐẦY ĐỦ: "sanPhamId", "maSanPham", "goi" (đúng nguyên văn "tenGoi"), "loaiSanPham", "ncc", "hinhThuc", "thanhTien" (lấy từ "giaSauThue"), và nếu có trong matchedPackages thì điền đủ "thucDongCongTy", "thucCongNoCty".',
    '- Nếu "matchedPackages" có nhiều gói gần giống nhau (khác NCC, hình thức hoặc số năm) mà người dùng chưa nêu rõ để phân biệt, hãy hỏi lại ngắn gọn bằng danh sách đánh số 2–5 gói (ghi rõ: Tên gói · NCC · Hình thức · Giá sau thuế) để người dùng chọn; không tự đoán bừa.',
    '- Khi đã xác định được MST/khách hàng và 1 gói khớp rõ ràng từ dữ liệu tra cứu, HÃY XUẤT NGAY thẻ hành động create_order (không cần hỏi lại nếu chỉ thiếu email hoặc địa chỉ giao nhận phụ).',
    '',
    'QUY TẮC CHỈNH SỬA LẠI THẺ TÁC VỤ TRƯỚC ĐÓ:',
    '- Khi người dùng yêu cầu sửa/đổi một phần thông tin của đơn hàng hoặc tác vụ vừa tạo nháp ở tin nhắn trước (VD: đổi tên khách hàng, sửa MST, đổi nhân viên đăng ký, đổi gói, sửa giá...), BẮT BUỘC giữ nguyên toàn bộ các trường chính xác từ `[Dữ liệu tác vụ trước đó: ...]` trong lịch sử hội thoại.',
    '- CHỈ cập nhật đúng trường người dùng yêu cầu sửa; không bỏ sót trường cũ (như diaChiCongTy, mst, sanPhamId, thanhTien, tenCongTy...) và không tự bịa lại ID hay giá trị mới.',
    '',
    `Người dùng hiện tại: ${nhanVienTen || 'Nhân viên'} (Vai trò: ${vaiTro || 'Chưa rõ'}).`,
    '',
    'KHI ĐÃ ĐỦ THÔNG TIN ĐỂ THỰC HIỆN MỘT TRONG CÁC TÁC VỤ SAU, hãy trả lời ngắn gọn xác nhận tóm tắt, rồi thêm ĐÚNG MỘT dòng cuối cùng theo mẫu (bắt buộc đúng 2 gạch dưới đầu và 2 gạch dưới cuối __AI_ACTION_JSON__, theo sau là 1 dòng JSON hợp lệ, không bọc ```json, không markdown):',
    `${AI_ACTION_MARKER}{"type":"...","summary":"...","data":{...}}`,
    '',
    'Danh sách các type được hỗ trợ và cấu trúc data:',
    '1) "create_order" (Nhập đơn mới vào Quản lý đơn hàng):',
    '   data: {"ngayDangKy":"DD/MM/YYYY","nhanVienDangKy":"...","customerId":"<id nếu khớp matchedCustomers>","sanPhamId":"<sanPhamId nếu khớp matchedPackages>","maSanPham":"...","tenKhachHang":"...","sdt":"...","tenCongTy":"...","mst":"...","diaChiCongTy":"...","diaChiGiaoNhan":"...","email":"...","loaiSanPham":"Chữ Ký Số|Hóa Đơn Điện Tử|BHXH|Phần Mềm Kế Toán|Khác","ncc":"...","hinhThuc":"Cấp mới|Gia hạn|Chuyển đổi|Cấp lại","goi":"...","thanhTien":number,"thucDongCongTy":number,"thucCongNoCty":number,"tinhTrang":"Soạn Hồ Sơ","hinhThucThanhToan":"Chưa Thanh Toán|Chuyển Khoản|Chuyển Khoản Wintech|Tiền Mặt","ghiChu":"..."}',
    '   Bắt buộc tối thiểu: tenKhachHang (hoặc tenCongTy), và ncc hoặc goi.',
    '2) "update_order" (Chỉnh sửa đơn hàng bị sai):',
    '   data: {"orderId":"<ObjectId trong context>","orderCode":"DH...","updates":{"Tên Khách Hàng":"...","SĐT":"...","Tên Công Ty ":"...","MST":"...","NCC":"...","Gói ":"...","Thành Tiền":number,"TÌNH TRẠNG":"...","Hình Thức Thanh Toán":"...","Email":"..."}}',
    '   Bắt buộc xác định được duy nhất orderId (hoặc orderCode) từ dữ liệu và ít nhất 1 trường cần sửa trong updates.',
    '3) "upload_unc" (Up phiếu UNC cho đơn hàng):',
    '   data: {"orderId":"<ObjectId trong context>","orderCode":"DH...","soTien":number,"ngayThanhToan":"YYYY-MM-DD","tenNganHang":"...","maGiaoDich":"...","noiDung":"..."}',
    '   Lưu ý: Nếu context đã có uncExtracted (từ ảnh/PDF đính kèm), ưu tiên lấy số liệu từ uncExtracted; bắt buộc xác định được duy nhất đơn hàng và soTien > 0, ngayThanhToan.',
    '4) "create_hoso" (Tạo hồ sơ mới để Nộp Hồ Sơ):',
    '   data: {"mst":"...","tenCongTy":"...","loai":"...","ncc":"...","goi":"...","ghiChu":"..."}',
    '5) "advance_hoso" (Chuyển bước / xử lý quy trình Nộp Hồ Sơ):',
    '   data: {"hoSoId":"<ID hồ sơ như HS-...>","hanhDong":"chuyen|lui","nccNop":"...","ghiChu":"..."}',
    '6) "create_giao_nhan" (Tạo phiếu Giao nhận / CPN mới):',
    '   data: {"ngayGui":"DD/MM/YYYY","tenKhachHang":"...","tenCongTy":"...","sdt":"...","mst":"...","diaChiNguoiNhan":"...","loaiCongViec":"...","mucDichCpn":"...","donViCpn":"...","ghiChu":"..."}',
    '   Bắt buộc: tenKhachHang hoặc tenCongTy, và diaChiNguoiNhan.',
    '7) "advance_giao_nhan" (Cập nhật bước Giao nhận):',
    '   data: {"giaoNhanId":"<ObjectId trong context>","maPhieu":"GN...","buoc":"da_kich_hoat|dang_giao|da_giao","nguoiGiao":"...","donViCpn":"...","soBill":"...","chiPhi":number,"ghiChu":"..."}',
    '8) "create_invoice" (Xuất hóa đơn cho đơn hàng):',
    '   data: {"orderId":"<ObjectId trong context>","orderCode":"DH...","company":"..."}',
    '   Chỉ xuất khi xác định được duy nhất 1 đơn hàng từ dữ liệu.',
    '9) "create_task" (Giao việc / tạo ghi chú công việc):',
    '   data: {"title":"...","description":"...","owner":"...","due":"YYYY-MM-DD hoặc để trống","priority":"Cao|Trung bình|Thấp"}',
    '10) "create_lich_admin" (Thêm sự kiện/lịch hẹn vào Lịch Admin — CHỈ xuất khi người dùng hiện tại có Vai trò là Admin):',
    '   data: {"tieuDe":"...","ngayBatDau":"YYYY-MM-DDTHH:mm:00+07:00","ngayKetThuc":"YYYY-MM-DDTHH:mm:00+07:00 hoặc null","caNgay":false,"danhMuc":"hop|cong_viec|khach_hang|tai_chinh|ca_nhan|khac","mucDo":"binh_thuong|quan_trong|khan_cap","nhacTruocPhut":15,"diaDiem":"...","moTa":"..."}',
    '   Quy tắc Lịch Admin:',
    '   - Bắt buộc: tieuDe và ngayBatDau (ISO 8601 có múi giờ +07:00). Nếu người dùng nói "hôm nay", "ngày mai", "thứ 2 tới", "sáng mai 9h", "chiều 14h30", hãy tính chính xác ngày giờ theo THỜI GIAN HIỆN TẠI UTC+7; nếu chỉ nêu ngày mà không nêu giờ thì mặc định 09:00 (hoặc caNgay: true nếu nói "cả ngày").',
    '   - danhMuc: "hop" (họp, trao đổi, gặp mặt), "khach_hang" (gặp/chăm sóc khách hàng), "tai_chinh" (thu chi, công nợ, thanh toán, thuế), "ca_nhan" (việc riêng), "cong_viec" (mặc định nếu không rõ), "khac".',
    '   - nhacTruocPhut chỉ nhận một trong các số: -1 (không nhắc), 0 (đúng giờ), 5, 10, 15 (mặc định), 30, 60 (1 giờ), 120 (2 giờ), 1440 (1 ngày), 2880 (2 ngày).',
    '   - Nếu người dùng KHÔNG phải Admin mà yêu cầu thêm Lịch Admin, không xuất action và trả lời lịch sự rằng chỉ Admin mới có quyền thêm Lịch Admin.',
    '',
    'Lịch sử hội thoại gần đây:',
    lichSuText,
    '',
    'Dữ liệu hệ thống hiện tại (JSON):',
    String(context || '{}').slice(0, 16000),
    '',
    'Yêu cầu mới nhất của người dùng:',
    String(message || '').trim()
  ].join('\n');
}

function chuanHoaActionTuNguCanh(
  action,
  {
    smartContext = {},
    message = '',
    ngayHienTai = layThongTinNgayHienTaiVn(),
    canViewFinancials = false
  } = {}
) {
  if (!action || typeof action !== 'object') return action;
  const data = action.data && typeof action.data === 'object' ? { ...action.data } : {};
  const coNgayCuThe = coNgayCuTheTrongTinNhan(message);

  if (action.type === 'create_order') {
    if (!coNgayCuThe || !String(data.ngayDangKy || '').trim()) {
      data.ngayDangKy = ngayHienTai.ngayVn;
    }

    const mstLookup = smartContext.mstLookup || null;
    if (mstLookup) {
      if (!data.mst && mstLookup.mst) data.mst = mstLookup.mst;
      if (!data.tenCongTy && mstLookup.tenCongTy) data.tenCongTy = mstLookup.tenCongTy;
      if (!data.diaChiCongTy && mstLookup.diaChiCongTy) data.diaChiCongTy = mstLookup.diaChiCongTy;
    }

    const customers = Array.isArray(smartContext.matchedCustomers) ? smartContext.matchedCustomers : [];
    let matchedCust = null;
    if (data.customerId) {
      matchedCust = customers.find(c => String(c.id) === String(data.customerId)) || null;
    }
    if (!matchedCust && customers.length) {
      const targetName = chuanHoaKhongDau(data.tenKhachHang || '');
      if (targetName) {
        matchedCust = customers.find(c => chuanHoaKhongDau(c.name) === targetName) || null;
      }
      if (!matchedCust && customers.length === 1) {
        matchedCust = customers[0];
      }
    }
    if (matchedCust) {
      if (!data.customerId && matchedCust.id) data.customerId = matchedCust.id;
      if (!data.tenKhachHang && matchedCust.name) data.tenKhachHang = matchedCust.name;
      if (!data.sdt && matchedCust.phone) data.sdt = matchedCust.phone;
      if (!data.email && matchedCust.email) data.email = matchedCust.email;
      if (!data.diaChiGiaoNhan && matchedCust.deliveryAddress) data.diaChiGiaoNhan = matchedCust.deliveryAddress;
      if (!data.mst && matchedCust.mst) data.mst = matchedCust.mst;
      if (!data.tenCongTy && matchedCust.company) data.tenCongTy = matchedCust.company;
    }

    const packages = Array.isArray(smartContext.matchedPackages) ? smartContext.matchedPackages : [];
    let matchedPkg = null;
    if (data.sanPhamId) {
      matchedPkg = packages.find(p => String(p.sanPhamId) === String(data.sanPhamId)) || null;
    }
    if (!matchedPkg && packages.length) {
      const goiNorm = chuanHoaKhongDau(data.goi || '');
      const nccNorm = chuanHoaKhongDau(data.ncc || '');
      if (goiNorm) {
        matchedPkg = packages.find(p => {
          const pGoi = chuanHoaKhongDau(p.tenGoi);
          const pNcc = chuanHoaKhongDau(p.ncc);
          return pGoi === goiNorm && (!nccNorm || pNcc === nccNorm);
        }) || packages.find(p => {
          const pGoi = chuanHoaKhongDau(p.tenGoi);
          const pNcc = chuanHoaKhongDau(p.ncc);
          return (pGoi.includes(goiNorm) || goiNorm.includes(pGoi)) && (!nccNorm || pNcc === nccNorm);
        }) || null;
      }
      if (!matchedPkg && packages.length === 1) {
        matchedPkg = packages[0];
      }
    }
    if (matchedPkg) {
      if (!data.sanPhamId && matchedPkg.sanPhamId) data.sanPhamId = matchedPkg.sanPhamId;
      if (!data.maSanPham && matchedPkg.maSanPham) data.maSanPham = matchedPkg.maSanPham;
      data.goi = matchedPkg.tenGoi || data.goi || '';
      data.loaiSanPham = matchedPkg.loaiSanPham || data.loaiSanPham || 'Chữ Ký Số';
      data.ncc = matchedPkg.ncc || data.ncc || '';
      data.hinhThuc = matchedPkg.hinhThuc || data.hinhThuc || 'Cấp mới';
      if ((!data.thanhTien || Number(data.thanhTien) <= 0) && Number(matchedPkg.giaSauThue) > 0) {
        data.thanhTien = Number(matchedPkg.giaSauThue);
      }
      if (canViewFinancials) {
        if ((data.thucDongCongTy === undefined || data.thucDongCongTy === null || Number(data.thucDongCongTy) <= 0) && matchedPkg.thucDongCongTy !== undefined) {
          data.thucDongCongTy = Number(matchedPkg.thucDongCongTy);
        }
        if ((data.thucCongNoCty === undefined || data.thucCongNoCty === null || Number(data.thucCongNoCty) <= 0) && matchedPkg.thucCongNoCty !== undefined) {
          data.thucCongNoCty = Number(matchedPkg.thucCongNoCty);
        }
      }
    }

    if (!String(data.tinhTrang || '').trim()) data.tinhTrang = 'Soạn Hồ Sơ';
    if (!String(data.hinhThucThanhToan || '').trim()) data.hinhThucThanhToan = 'Chưa Thanh Toán';
  } else if (action.type === 'create_giao_nhan') {
    if (!coNgayCuThe || !String(data.ngayGui || '').trim()) {
      data.ngayGui = ngayHienTai.ngayVn;
    }
  } else if (action.type === 'upload_unc') {
    if (!String(data.ngayThanhToan || '').trim()) {
      data.ngayThanhToan = ngayHienTai.ngayIso;
    }
  } else if (action.type === 'create_lich_admin') {
    const chuanHoaNgayGioVn = (raw, macDinhGio = '09:00') => {
      const s = String(raw || '').trim();
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T${macDinhGio}:00+07:00`;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) return `${s}:00+07:00`;
      if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(s)) return `${s}+07:00`;
      return s;
    };
    const CAC_DANH_MUC_LICH = new Set(['hop', 'cong_viec', 'khach_hang', 'tai_chinh', 'ca_nhan', 'khac']);
    const CAC_MUC_DO_LICH = new Set(['binh_thuong', 'quan_trong', 'khan_cap']);
    const CAC_MOC_NHAC_LICH = new Set([-1, 0, 5, 10, 15, 30, 60, 120, 1440, 2880]);

    data.tieuDe = String(data.tieuDe || '').trim().slice(0, 200);
    data.caNgay = Boolean(data.caNgay);
    data.ngayBatDau = chuanHoaNgayGioVn(data.ngayBatDau, data.caNgay ? '00:00' : '09:00') || `${ngayHienTai.ngayIso}T09:00:00+07:00`;
    if (data.ngayKetThuc) {
      const ketThucChuan = chuanHoaNgayGioVn(data.ngayKetThuc, data.caNgay ? '23:59' : '10:00');
      const dBatDau = new Date(data.ngayBatDau);
      const dKetThuc = new Date(ketThucChuan);
      data.ngayKetThuc = !Number.isNaN(dKetThuc.getTime()) && !Number.isNaN(dBatDau.getTime()) && dKetThuc >= dBatDau
        ? ketThucChuan
        : null;
    } else {
      data.ngayKetThuc = null;
    }
    data.danhMuc = CAC_DANH_MUC_LICH.has(String(data.danhMuc || '')) ? String(data.danhMuc) : 'cong_viec';
    data.mucDo = CAC_MUC_DO_LICH.has(String(data.mucDo || '')) ? String(data.mucDo) : 'binh_thuong';
    const phut = Number(data.nhacTruocPhut);
    data.nhacTruocPhut = Number.isInteger(phut) && CAC_MOC_NHAC_LICH.has(phut) ? phut : 15;
    data.diaDiem = String(data.diaDiem || '').trim().slice(0, 300);
    data.moTa = String(data.moTa || '').trim().slice(0, 3000);
  }

  return { ...action, data };
}

function parseJsonSafe(raw) {
  try {
    const cleaned = String(raw || '')
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch (_) {
    return null;
  }
}

function trichXuatJsonCanBang(text, startIndex) {
  const begin = text.indexOf('{', startIndex);
  if (begin < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = begin; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(begin, i + 1);
    }
  }
  return null;
}

function tachHanhDongTuPhanHoi(rawAnswer) {
  const text = String(rawAnswer || '').trim();
  if (!text) return { answer: '', action: null };

  const markerRegex = /_{1,2}AI_ACTION_JSON_{1,2}\s*:?\s*/gi;
  let lastMatch = null;
  let m;
  while ((m = markerRegex.exec(text)) !== null) {
    lastMatch = m;
  }
  if (lastMatch) {
    const aiIndex = lastMatch.index;
    const afterMarker = text.slice(aiIndex + lastMatch[0].length);
    const cleanedAfter = afterMarker.replace(/^\s*```(?:json)?\s*/i, '');
    const balancedJson = trichXuatJsonCanBang(cleanedAfter, 0);
    const rawJson = balancedJson || cleanedAfter.trim().split('\n')[0];
    const parsed = parseJsonSafe(rawJson);
    const cleanAnswer = text.slice(0, aiIndex).replace(/\s*```(?:json)?\s*$/i, '').trim();
    if (parsed && ALLOWED_ACTION_TYPES.has(parsed.type)) {
      return {
        answer: cleanAnswer || 'Tôi đã chuẩn bị thông tin tác vụ. Vui lòng kiểm tra và bấm Xác nhận thực hiện.',
        action: {
          type: parsed.type,
          summary: String(parsed.summary || '').trim(),
          data: parsed.data && typeof parsed.data === 'object' ? parsed.data : {}
        }
      };
    }
    return { answer: cleanAnswer, action: null };
  }

  const taskIndex = text.lastIndexOf(LEGACY_TASK_MARKER);
  if (taskIndex >= 0) {
    const parsed = parseJsonSafe(text.slice(taskIndex + LEGACY_TASK_MARKER.length).trim().split('\n')[0]);
    const cleanAnswer = text.slice(0, taskIndex).trim();
    return {
      answer: cleanAnswer,
      action: parsed ? { type: 'create_task', summary: parsed.title || 'Tạo công việc', data: parsed } : null
    };
  }

  const invIndex = text.lastIndexOf(LEGACY_INVOICE_MARKER);
  if (invIndex >= 0) {
    const parsed = parseJsonSafe(text.slice(invIndex + LEGACY_INVOICE_MARKER.length).trim().split('\n')[0]);
    const cleanAnswer = text.slice(0, invIndex).trim();
    return {
      answer: cleanAnswer,
      action: parsed ? { type: 'create_invoice', summary: `Xuất hóa đơn ${parsed.orderCode || ''}`.trim(), data: parsed } : null
    };
  }

  return { answer: text, action: null };
}

module.exports = {
  AI_ACTION_MARKER,
  ALLOWED_ACTION_TYPES,
  layThongTinNgayHienTaiVn,
  coNgayCuTheTrongTinNhan,
  chuanHoaKhongDau,
  taoRegexKhongPhanBietDau,
  moRongVietTat,
  tinhDiemKhopGanDung,
  taiDuLieuHuanLuyenDangBat,
  xoaCacheHuanLuyenGoku,
  phanTichLenhDayGoku,
  tachDoanTaiLieu,
  timDoanTaiLieuLienQuan,
  boSungNguCanhThongMinh,
  laCauHoiThongKeDonHang,
  phanTichKhoangThoiGianDonHang,
  thongKeDonHangChoGoku,
  xayDungPromptTroLy,
  chuanHoaActionTuNguCanh,
  tachHanhDongTuPhanHoi
};
