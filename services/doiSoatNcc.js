const { randomUUID } = require('node:crypto');
const ExcelJS = require('exceljs');

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_DONG_NCC = 5000;
const SO_COT_TOI_DA = 100;

const PHAN_MUC_BO_QUA_MAC_DINH = ['HỒ SƠ', 'GÓI MIỄN PHÍ', 'TĐTT', 'HỖ TRỢ ĐẠI LÝ'];

const TRANG_THAI_XU_LY_HOP_LE = new Set([
  'chua_xu_ly',
  'da_xac_nhan',
  'khieu_nai_ncc',
  'loi_noi_bo',
  'chap_nhan_ncc',
  'chuyen_thang_sau',
  'bo_qua'
]);

const NHAN_TRANG_THAI_XU_LY = {
  chua_xu_ly: 'Chưa xử lý',
  da_xac_nhan: 'Đã xác nhận',
  khieu_nai_ncc: 'Khiếu nại NCC',
  loi_noi_bo: 'Lỗi nội bộ',
  chap_nhan_ncc: 'Chấp nhận theo NCC',
  chuyen_thang_sau: 'Chuyển tháng sau',
  bo_qua: 'Bỏ qua'
};

const NHAN_COT_TIEN = {
  supplierCost: 'THỰC CÔNG NỢ CTY',
  totalAmount: 'Sau trừ tạm giữ token',
  chiPhiCongTy: 'Thực Đóng Công Ty'
};

function chuanHoaChuoi(giaTri) {
  return String(giaTri ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function chuanHoaMst(giaTri) {
  if (giaTri === null || giaTri === undefined) return '';
  let text = String(giaTri).trim();
  if (!text) return '';
  text = text.replace(/\s+/g, '').replace(/[–—]/g, '-');
  const match = text.match(/^(\d{8,14})(?:-(\d{1,4}))?$/);
  if (match) {
    let goc = match[1];
    if (goc.length === 9) goc = `0${goc}`;
    return match[2] ? `${goc}-${match[2]}` : goc;
  }
  const chiSo = text.replace(/[^0-9-]/g, '');
  const fallback = chiSo.match(/^(\d{8,14})(?:-(\d{1,4}))?$/);
  if (fallback) {
    let goc = fallback[1];
    if (goc.length === 9) goc = `0${goc}`;
    return fallback[2] ? `${goc}-${fallback[2]}` : goc;
  }
  return '';
}

function laMstHopLe(giaTri) {
  const chuan = chuanHoaMst(giaTri);
  return /^\d{10,14}(?:-\d{1,4})?$/.test(chuan);
}

function docSoTien(giaTri) {
  if (giaTri === null || giaTri === undefined || giaTri === '') return null;
  if (typeof giaTri === 'number') {
    if (!Number.isFinite(giaTri)) return null;
    const rounded = Math.round(giaTri);
    return Number.isSafeInteger(rounded) ? rounded : null;
  }
  let chuoi = String(giaTri).trim();
  if (!chuoi) return null;
  let laAm = false;
  if (/^\(.*\)$/.test(chuoi)) {
    laAm = true;
    chuoi = chuoi.slice(1, -1).trim();
  }
  chuoi = chuoi.replace(/(?:vnđ|vnd|đ|₫)/gi, '').replace(/\s+/g, '');
  if (!chuoi) return null;
  if (chuoi.startsWith('-')) {
    laAm = true;
    chuoi = chuoi.slice(1);
  } else if (chuoi.startsWith('+')) {
    chuoi = chuoi.slice(1);
  }
  let so = NaN;
  if (/^\d+$/.test(chuoi)) {
    so = Number(chuoi);
  } else if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(chuoi)) {
    so = Number(chuoi.replace(/,/g, ''));
  } else if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(chuoi)) {
    so = Number(chuoi.replace(/\./g, '').replace(',', '.'));
  } else if (/^\d+(?:[.,]\d+)?$/.test(chuoi)) {
    so = Number(chuoi.replace(',', '.'));
  }
  if (!Number.isFinite(so)) return null;
  const ketQua = Math.round(laAm ? -so : so);
  return Number.isSafeInteger(ketQua) ? ketQua : null;
}

function ngayHopLe(nam, thang, ngay) {
  const utc = new Date(Date.UTC(nam, thang - 1, ngay));
  return utc.getUTCFullYear() === nam && utc.getUTCMonth() === thang - 1 && utc.getUTCDate() === ngay;
}

function docNgayIso(giaTri) {
  if (giaTri === null || giaTri === undefined || giaTri === '') return '';
  if (giaTri instanceof Date && !Number.isNaN(giaTri.getTime())) {
    return giaTri.toISOString().slice(0, 10);
  }
  if (typeof giaTri === 'number' && Number.isFinite(giaTri) && giaTri >= 20000 && giaTri <= 90000) {
    const utc = new Date(Date.UTC(1899, 11, 30) + Math.floor(giaTri) * 86400000);
    return utc.toISOString().slice(0, 10);
  }
  const text = String(giaTri).trim();
  if (!text) return '';
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/);
  if (iso) {
    const [, y, m, d] = iso.map(Number);
    if (ngayHopLe(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  const dmy = text.match(/^(\d{1,2})[/. -](\d{1,2})[/. -](\d{4})(?:\s+.*)?$/);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (ngayHopLe(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  return text.slice(0, 30);
}

function layGiaTriO(raw) {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date) return raw;
  if (typeof raw !== 'object') return raw;
  if (raw.result !== undefined) return layGiaTriO(raw.result);
  if (typeof raw.text === 'string') return raw.text;
  if (Array.isArray(raw.richText)) return raw.richText.map(part => part?.text || '').join('');
  if (raw.hyperlink && raw.text) return raw.text;
  if (raw.error) return '';
  return String(raw.value ?? '');
}

function demKyTuNgoaiNgoac(line, sep) {
  let count = 0;
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') i += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && ch === sep) {
      count += 1;
    }
  }
  return count;
}

function phanTichCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] || '';
  const commaCount = demKyTuNgoaiNgoac(firstLine, ',');
  const semiCount = demKyTuNgoaiNgoac(firstLine, ';');
  const tabCount = demKyTuNgoaiNgoac(firstLine, '\t');
  let sep = ',';
  if (semiCount > commaCount && semiCount >= tabCount) sep = ';';
  else if (tabCount > commaCount && tabCount > semiCount) sep = '\t';

  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function giaiMaBase64File(base64Data, fileName) {
  const tenFile = String(fileName || '').trim();
  const ext = tenFile.toLowerCase().split('.').pop();
  if (!['xlsx', 'csv'].includes(ext)) {
    throw new Error('Chỉ hỗ trợ định dạng file .xlsx hoặc .csv.');
  }
  const raw = String(base64Data || '').trim();
  if (!raw) throw new Error('Thiếu dữ liệu file tải lên.');
  const payload = raw.includes(';base64,') ? raw.split(';base64,').pop() : raw;
  const buffer = Buffer.from(payload, 'base64');
  if (!buffer.length) throw new Error('File tải lên rỗng hoặc không đọc được.');
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error('Dung lượng file vượt quá giới hạn 15MB.');
  }
  return { buffer, ext, fileName: tenFile };
}

async function docBangDuLieuTuBuffer(buffer, ext, tenSheet = '') {
  if (ext === 'csv') {
    const rows = phanTichCsv(buffer.toString('utf8'));
    return {
      danhSachSheet: ['CSV'],
      tenSheet: 'CSV',
      rows
    };
  }

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const danhSachSheet = workbook.worksheets.map(ws => ws.name).filter(Boolean);
  if (!danhSachSheet.length) {
    throw new Error('File Excel không có sheet dữ liệu nào.');
  }
  const targetName = tenSheet && danhSachSheet.includes(tenSheet) ? tenSheet : danhSachSheet[0];
  const worksheet = workbook.getWorksheet(targetName);
  const rows = [];
  const maxRow = Math.min(worksheet.rowCount || 0, MAX_DONG_NCC + 100);
  const maxCol = Math.min(worksheet.columnCount || 0, SO_COT_TOI_DA);

  for (let r = 1; r <= maxRow; r += 1) {
    const wsRow = worksheet.getRow(r);
    const arr = [];
    for (let c = 1; c <= maxCol; c += 1) {
      arr.push(layGiaTriO(wsRow.getCell(c).value));
    }
    rows.push(arr);
  }
  return {
    danhSachSheet,
    tenSheet: targetName,
    rows
  };
}

function taoDanhSachCot(headerRow = []) {
  const used = new Map();
  const cols = [];
  for (let i = 0; i < Math.min(headerRow.length, SO_COT_TOI_DA); i += 1) {
    const rawText = String(headerRow[i] ?? '').replace(/\s+/g, ' ').trim();
    const baseName = rawText || `Cột ${i + 1}`;
    const count = (used.get(baseName) || 0) + 1;
    used.set(baseName, count);
    const key = count > 1 ? `${baseName} (${count})` : baseName;
    cols.push({
      index: i,
      key,
      label: rawText ? `${key}` : `Cột ${i + 1} (trống)`
    });
  }
  return cols;
}

function goiYAnhXaTuTieuDe(cacCot = []) {
  const ketQua = {
    mst: '',
    tenCongTy: '',
    goiSanPham: '',
    hinhThuc: '',
    ngay: '',
    soTien: '',
    serialCts: '',
    ghiChu: ''
  };
  const danhSach = cacCot.map(cot => ({
    key: cot.key,
    norm: chuanHoaChuoi(cot.key)
  }));
  const tim = patterns => {
    for (const pattern of patterns) {
      const found = danhSach.find(item => pattern.test(item.norm));
      if (found) return found.key;
    }
    return '';
  };

  ketQua.mst = tim([/\bmst\b/, /ma so thue/, /tax\s*code/, /taxid/]);
  ketQua.tenCongTy = tim([/ten cong ty/, /ten doanh nghiep/, /cong ty/, /don vi/, /khach hang/, /ten kh/, /company/]);
  ketQua.goiSanPham = tim([/goi dich vu/, /ten goi/, /goi cuoc/, /goi san pham/, /\bgoi\b/, /san pham/, /dich vu/, /package/, /product/]);
  ketQua.hinhThuc = tim([/hinh thuc/, /loai don/, /nghiep vu/, /cap moi/, /gia han/, /\bloai\b/]);
  ketQua.ngay = tim([/ngay kich hoat/, /ngay dang ky/, /ngay cap/, /ngay thang ghi phat sinh/, /ngay ct/, /\bngay\b/, /date/]);
  ketQua.soTien = tim([
    /tong gia tri.*co vat/,
    /\bco vat\b/,
    /thanh tien/,
    /thuc dong/,
    /so tien/,
    /tong gia tri/,
    /phai tra/,
    /cong no/,
    /tong tien/,
    /gia tri/,
    /\btien\b/,
    /cuoc/,
    /amount/,
    /price/
  ]);
  ketQua.serialCts = tim([/serial\s*cts/, /\bserial\b/, /so\s*seri/, /\bcts\b/]);
  ketQua.ghiChu = tim([/luu y/, /ghi chu/, /dien giai/, /noi dung/, /\bnote\b/]);
  return ketQua;
}

function tuDongTimDongTieuDe(rows = []) {
  const gioiHan = Math.min(rows.length, 50);
  let bestRow = 1;
  let bestScore = -1;

  for (let r = 0; r < gioiHan; r += 1) {
    const row = rows[r] || [];
    const norms = row.map(c => chuanHoaChuoi(c)).filter(Boolean);
    if (norms.length < 3) continue;

    const coMst = norms.some(n => /\bmst\b|ma so thue|tax\s*code|taxid/.test(n));
    const coGoi = norms.some(n => /\bgoi\b|goi cuoc|goi dich vu|san pham|dich vu|package|product/.test(n));
    const coTien = norms.some(n => /tong gia tri|thanh tien|so tien|thuc dong|cuoc|\btien\b|amount|price/.test(n));
    const coTen = norms.some(n => /ten kh|ten cong ty|khach hang|cong ty|doanh nghiep/.test(n));
    const coNgay = norms.some(n => /\bngay\b|date/.test(n));

    const score = (coMst ? 2 : 0) + (coGoi ? 1 : 0) + (coTien ? 1 : 0) + (coTen ? 1 : 0) + (coNgay ? 1 : 0);
    if (coMst && score > bestScore && score >= 4) {
      bestScore = score;
      bestRow = r + 1;
    }
  }
  return bestRow;
}

function tuDongTimKhoangNgay(rows = [], headerIdx = 1) {
  const gioiHan = Math.min(rows.length, Math.max(1, headerIdx - 1));
  for (let r = 0; r < gioiHan; r += 1) {
    const row = rows[r] || [];
    const text = row.map(c => String(c ?? '').trim()).filter(Boolean).join(' ');
    if (!text) continue;
    const norm = chuanHoaChuoi(text);
    const match = norm.match(/\btu\s+(?:ngay\s+)?(\d{1,2})\s+(\d{1,2})(?:\s+(\d{4}))?\s+(?:den|toi)\s+(?:ngay\s+)?(\d{1,2})\s+(\d{1,2})(?:\s+nam)?\s+(\d{4})\b/);
    if (match) {
      const d1 = Number(match[1]);
      const m1 = Number(match[2]);
      const explicitY1 = match[3] ? Number(match[3]) : null;
      const d2 = Number(match[4]);
      const m2 = Number(match[5]);
      const y2 = Number(match[6]);
      const y1 = explicitY1 || (m1 > m2 ? y2 - 1 : y2);
      if (ngayHopLe(y1, m1, d1) && ngayHopLe(y2, m2, d2)) {
        const pad = n => String(n).padStart(2, '0');
        return {
          tuNgay: `${y1}-${pad(m1)}-${pad(d1)}`,
          denNgay: `${y2}-${pad(m2)}-${pad(d2)}`
        };
      }
    }
  }
  return null;
}

function laDongChanTrang(row = []) {
  const joined = chuanHoaChuoi(row.map(c => String(c ?? '').trim()).filter(Boolean).join(' '));
  if (!joined) return false;
  return (
    /^(?:1\s*so tien|2\s*so tien|xin cam ket|xac nhan so lieu|da thu)\b/.test(joined)
    || joined.includes('so tien dai ly phai thanh toan')
    || joined.includes('hoan lai tien ky quy token')
    || joined.includes('cam ket chiu hoan toan trach nhiem')
  );
}

function nhanDienTieuDePhanMuc(row = [], idxMst = -1) {
  const firstRaw = String(row[0] ?? '').trim();
  const isRoman = /^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/i.test(firstRaw);
  const textCells = row
    .map((val, colIdx) => ({ colIdx, text: String(val ?? '').replace(/\s+/g, ' ').trim() }))
    .filter(item => item.text && item.colIdx !== 0 && item.colIdx !== idxMst);

  if (isRoman && textCells.length) {
    return `${firstRaw.toUpperCase()}. ${textCells[0].text}`.slice(0, 140);
  }
  if (!firstRaw && textCells.length === 1) {
    const label = textCells[0].text;
    const norm = chuanHoaChuoi(label);
    if (!norm || /^(tong|tong cong|cong|total|grand total|sum)\b/.test(norm)) return '';
    if (/^\d+(?:[.,]\d+)?$/.test(label)) return '';
    if (label.length >= 3) return label.slice(0, 140);
  }
  return '';
}

function laDongTongCong(mstRaw, tenCongTyRaw, goiRaw, firstCellRaw) {
  if (String(mstRaw || '').trim()) return false;
  const gop = chuanHoaChuoi(`${tenCongTyRaw || ''} ${goiRaw || ''} ${firstCellRaw || ''}`);
  if (!gop) return true;
  return /^(tong|tong cong|cong|total|grand total|sum)\b/.test(gop);
}

function laPhanMucBiBoQua(tenPhanMuc, phanMucBoQua = PHAN_MUC_BO_QUA_MAC_DINH) {
  const tenNorm = chuanHoaChuoi(tenPhanMuc);
  if (!tenNorm) return false;
  const danhSach = Array.isArray(phanMucBoQua) ? phanMucBoQua : PHAN_MUC_BO_QUA_MAC_DINH;
  return danhSach.some(boQua => {
    const bNorm = chuanHoaChuoi(boQua);
    if (!bNorm) return false;
    return tenNorm === bNorm || (bNorm.length >= 4 && tenNorm.includes(bNorm));
  });
}

function duyetCacDongFile({ rows, headerIdx, cacCot, anhXaCot }) {
  const cotTheoKey = new Map(cacCot.map(cot => [cot.key, cot.index]));
  const layChiSo = field => {
    const key = String(anhXaCot?.[field] || '').trim();
    if (!key) return -1;
    if (cotTheoKey.has(key)) return cotTheoKey.get(key);
    const normKey = chuanHoaChuoi(key);
    const found = cacCot.find(cot => chuanHoaChuoi(cot.key) === normKey);
    return found ? found.index : -1;
  };

  const idxMst = layChiSo('mst');
  const idxGoi = layChiSo('goiSanPham');
  const idxTien = layChiSo('soTien');
  const idxTen = layChiSo('tenCongTy');
  const idxHinhThuc = layChiSo('hinhThuc');
  const idxNgay = layChiSo('ngay');
  const idxSerial = layChiSo('serialCts');
  const idxGhiChu = layChiSo('ghiChu');

  const tatCaDong = [];
  const loiDong = [];
  let phanMucHienTai = 'Chung';

  for (let r = headerIdx; r < rows.length; r += 1) {
    const row = rows[r] || [];
    const coDuLieu = row.some(val => String(val ?? '').trim() !== '');
    if (!coDuLieu) continue;

    const mstRaw = idxMst >= 0 ? String(row[idxMst] ?? '').trim() : '';
    const mstHopLe = laMstHopLe(mstRaw);

    if (!mstHopLe) {
      if (laDongChanTrang(row)) break;
      const tenPhanMuc = nhanDienTieuDePhanMuc(row, idxMst);
      if (tenPhanMuc) {
        phanMucHienTai = tenPhanMuc;
      }
      continue;
    }

    const mstChuan = chuanHoaMst(mstRaw);
    const tenRaw = idxTen >= 0 ? String(row[idxTen] ?? '').trim() : '';
    const goiRaw = idxGoi >= 0 ? String(row[idxGoi] ?? '').trim() : '';
    const firstNonEmpty = row.find(val => String(val ?? '').trim() !== '') ?? '';
    if (laDongTongCong(mstRaw, tenRaw, goiRaw, firstNonEmpty)) continue;

    const soTien = idxTien >= 0 ? docSoTien(row[idxTien]) : 0;
    if (soTien === null) {
      loiDong.push(`Dòng ${r + 1} (MST ${mstChuan}): số tiền không hợp lệ.`);
      continue;
    }

    tatCaDong.push({
      dongSo: r + 1,
      mst: mstRaw,
      mstChuan,
      tenCongTy: tenRaw.slice(0, 300),
      goiSanPham: goiRaw.slice(0, 200),
      hinhThuc: idxHinhThuc >= 0 ? String(row[idxHinhThuc] ?? '').trim().slice(0, 120) : '',
      ngay: idxNgay >= 0 ? docNgayIso(row[idxNgay]) : '',
      soTien,
      serialCts: idxSerial >= 0 ? String(row[idxSerial] ?? '').trim().slice(0, 120) : '',
      phanMuc: phanMucHienTai,
      ghiChu: idxGhiChu >= 0 ? String(row[idxGhiChu] ?? '').trim().slice(0, 400) : ''
    });

    if (tatCaDong.length > MAX_DONG_NCC) {
      throw new Error(`File vượt quá giới hạn tối đa ${MAX_DONG_NCC} dòng dữ liệu.`);
    }
  }

  return { tatCaDong, loiDong, idxMst, idxGoi, idxTien };
}

function thongKePhanMuc(tatCaDong = [], phanMucBoQua = PHAN_MUC_BO_QUA_MAC_DINH) {
  const map = new Map();
  tatCaDong.forEach(d => {
    const ten = d.phanMuc || 'Chung';
    if (!map.has(ten)) {
      map.set(ten, {
        ten,
        soDong: 0,
        tongTien: 0,
        macDinhChon: !laPhanMucBiBoQua(ten, phanMucBoQua)
      });
    }
    const item = map.get(ten);
    item.soDong += 1;
    item.tongTien += Number(d.soTien || 0);
  });
  return [...map.values()];
}

async function xemTruocFile({
  base64Data,
  fileName,
  tenSheet = '',
  dongTieuDe = 1,
  tuDongDoTieuDe = false,
  phanMucBoQua = PHAN_MUC_BO_QUA_MAC_DINH
}) {
  const { buffer, ext } = giaiMaBase64File(base64Data, fileName);
  const parsed = await docBangDuLieuTuBuffer(buffer, ext, tenSheet);
  const detectedHeader = tuDongDoTieuDe ? tuDongTimDongTieuDe(parsed.rows) : (Number.parseInt(dongTieuDe, 10) || 1);
  const headerIdx = Math.max(1, Math.min(50, detectedHeader));
  const headerRow = parsed.rows[headerIdx - 1] || [];
  const cacCot = taoDanhSachCot(headerRow);
  const goiYAnhXaCot = goiYAnhXaTuTieuDe(cacCot);
  const goiYKy = tuDongTimKhoangNgay(parsed.rows, headerIdx);

  const { tatCaDong } = duyetCacDongFile({
    rows: parsed.rows,
    headerIdx,
    cacCot,
    anhXaCot: goiYAnhXaCot
  });
  const danhSachPhanMuc = thongKePhanMuc(tatCaDong, phanMucBoQua);

  const xemTruoc = [];
  for (let r = headerIdx; r < parsed.rows.length && xemTruoc.length < 10; r += 1) {
    const row = parsed.rows[r] || [];
    const coDuLieu = row.some(val => String(val ?? '').trim() !== '');
    if (!coDuLieu) continue;
    const obj = { _dongSo: r + 1 };
    cacCot.forEach(cot => {
      const giaTri = row[cot.index];
      obj[cot.key] = giaTri instanceof Date ? giaTri.toISOString().slice(0, 10) : String(giaTri ?? '').trim();
    });
    xemTruoc.push(obj);
  }

  return {
    danhSachSheet: parsed.danhSachSheet,
    tenSheet: parsed.tenSheet,
    dongTieuDe: headerIdx,
    goiYKy,
    tongSoDong: Math.max(0, parsed.rows.length - headerIdx),
    tongDongHopLe: tatCaDong.length,
    cacCot,
    goiYAnhXaCot,
    danhSachPhanMuc,
    xemTruoc
  };
}

async function trichXuatDongNcc({
  base64Data,
  fileName,
  tenSheet = '',
  dongTieuDe = 1,
  anhXaCot = {},
  phanMucChon = null,
  phanMucBoQua = PHAN_MUC_BO_QUA_MAC_DINH
}) {
  const { buffer, ext } = giaiMaBase64File(base64Data, fileName);
  const parsed = await docBangDuLieuTuBuffer(buffer, ext, tenSheet);
  const headerIdx = Math.max(1, Math.min(50, Number.parseInt(dongTieuDe, 10) || 1));
  const headerRow = parsed.rows[headerIdx - 1] || [];
  const cacCot = taoDanhSachCot(headerRow);

  const { tatCaDong, loiDong, idxMst, idxGoi, idxTien } = duyetCacDongFile({
    rows: parsed.rows,
    headerIdx,
    cacCot,
    anhXaCot
  });
  if (idxMst < 0 || idxGoi < 0 || idxTien < 0) {
    throw new Error('Vui lòng ánh xạ đủ 3 cột bắt buộc: MST, Gói sản phẩm và Số tiền.');
  }

  const coPhanMucChon = Array.isArray(phanMucChon) && phanMucChon.length > 0;
  const tapChon = coPhanMucChon ? new Set(phanMucChon.map(s => String(s || '').trim())) : null;

  const danhSach = [];
  const boQuaMap = new Map();

  tatCaDong.forEach(dong => {
    const giu = coPhanMucChon
      ? tapChon.has(dong.phanMuc)
      : !laPhanMucBiBoQua(dong.phanMuc, phanMucBoQua);
    if (giu) {
      danhSach.push(dong);
    } else {
      const key = dong.phanMuc || 'Khác';
      if (!boQuaMap.has(key)) boQuaMap.set(key, { ten: key, soDong: 0, tongTien: 0 });
      const entry = boQuaMap.get(key);
      entry.soDong += 1;
      entry.tongTien += Number(dong.soTien || 0);
    }
  });

  if (!danhSach.length) {
    throw new Error(loiDong[0] || 'Không đọc được dòng dữ liệu hợp lệ nào trong các phân mục đã chọn.');
  }

  return {
    tenSheet: parsed.tenSheet,
    dongTieuDe: headerIdx,
    danhSach,
    phanMucDaChon: [...new Set(danhSach.map(d => d.phanMuc))],
    thongKePhanMucBoQua: [...boQuaMap.values()],
    canhBao: loiDong.slice(0, 20)
  };
}

function taoBanDoQuyDoiGoi(quyDoiGoi = []) {
  const map = new Map();
  (Array.isArray(quyDoiGoi) ? quyDoiGoi : []).forEach(muc => {
    const nguon = chuanHoaChuoi(muc?.tenGoiNcc);
    const dich = chuanHoaChuoi(muc?.tenGoiHeThong);
    if (nguon && dich) map.set(nguon, dich);
  });
  return map;
}

function chuanHoaTenGoi(tenGoi, quyDoiMap = null) {
  const chuan = chuanHoaChuoi(tenGoi);
  if (!chuan) return '';
  if (quyDoiMap && quyDoiMap.has(chuan)) return quyDoiMap.get(chuan);
  return chuan;
}

const CAC_LOAI_DICH_VU_RIENG = new Set([
  'thay_doi_thong_tin',
  'cap_bu',
  'kich_do',
  'cap_lai',
  'thu_hoi',
  'chuyen_doi',
  'phi_mau_hoa_don',
  'phi_duy_tri',
  'thiet_bi_token'
]);

function trichXuatDacTrungGoi(tenGoi, hinhThuc = '') {
  const gop = chuanHoaChuoi(`${tenGoi || ''} ${hinhThuc || ''}`);
  if (!gop) return { nhomSp: '', thoiHan: '', loai: '', laCaNhan: false, laDoanhNghiep: false };

  let nhomSp = 'cks';
  if (/\bhddt\b|hoa don|einvoice|invoice|invoce|\btvan\b|\bmtt\b/.test(gop)) nhomSp = 'hddt';
  else if (/\bbhxh\b|bao hiem/.test(gop)) nhomSp = 'bhxh';

  let thoiHan = '';
  const mNam = gop.match(/\b(\d+)\s*(?:nam|n)\b/) || gop.match(/\bkhoi nghiep\s*(\d+)\b/);
  const mThang = gop.match(/\b(\d+)\s*thang\b/);
  if (mNam) {
    thoiHan = mNam[1];
  } else if (mThang) {
    const soThang = Number(mThang[1]);
    if (soThang >= 12 && soThang % 12 === 0) thoiHan = String(soThang / 12);
    else thoiHan = `${soThang}t`;
  } else if (nhomSp === 'hddt') {
    const mSo = gop.match(/\b(\d{2,6})\b/);
    if (mSo) thoiHan = mSo[1];
  }

  let loai = '';
  if (/thay doi thong tin|cap nhat thong tin|doi thong tin|\btdtt\b/.test(gop)) loai = 'thay_doi_thong_tin';
  else if (/cap bu|bu thoi han|bu thang/.test(gop)) loai = 'cap_bu';
  else if (/kich do/.test(gop)) loai = 'kich_do';
  else if (/cap lai|doi token|mat token|token loi|mo khoa|reset pin/.test(gop)) loai = 'cap_lai';
  else if (/thu hoi|huy chung thu|huy cts/.test(gop)) loai = 'thu_hoi';
  else if (/chuyen doi/.test(gop)) loai = 'chuyen_doi';
  else if (/thiet ke|khoi tao hoa don mau|doi mau|mau hoa don/.test(gop)) loai = 'phi_mau_hoa_don';
  else if (/phi duy tri|duy tri tvan|\btvan\b/.test(gop)) loai = 'phi_duy_tri';
  else if (/khoi nghiep/.test(gop)) loai = 'khoi_nghiep';
  else if (/gia han/.test(gop)) loai = 'gia_han';
  else if (/dang ky moi|dang ki moi|cap moi|tao moi|\bdkm\b/.test(gop)) loai = 'dang_ky_moi';
  else if (!thoiHan && /thiet bi trang|usb token|\btoken\b/.test(gop)) loai = 'thiet_bi_token';

  return {
    nhomSp,
    thoiHan,
    loai,
    laCaNhan: /ca nhan/.test(gop),
    laDoanhNghiep: /doanh nghiep|\bdn\b/.test(gop)
  };
}

function laGoiNguNghiaKhop(dacTrungNcc, dacTrungHt) {
  if (!dacTrungNcc?.nhomSp || !dacTrungHt?.nhomSp) return false;
  if (dacTrungNcc.nhomSp !== dacTrungHt.nhomSp) return false;
  if ((dacTrungNcc.laCaNhan && dacTrungHt.laDoanhNghiep) || (dacTrungHt.laCaNhan && dacTrungNcc.laDoanhNghiep)) {
    return false;
  }

  if (CAC_LOAI_DICH_VU_RIENG.has(dacTrungNcc.loai) || CAC_LOAI_DICH_VU_RIENG.has(dacTrungHt.loai)) {
    if (dacTrungNcc.loai !== dacTrungHt.loai) return false;
    if (dacTrungNcc.thoiHan && dacTrungHt.thoiHan && dacTrungNcc.thoiHan !== dacTrungHt.thoiHan) {
      return false;
    }
    return true;
  }

  if (dacTrungNcc.thoiHan && dacTrungHt.thoiHan && dacTrungNcc.thoiHan !== dacTrungHt.thoiHan) {
    return false;
  }
  if (dacTrungNcc.loai && dacTrungHt.loai && dacTrungNcc.loai !== dacTrungHt.loai) {
    const capTuongThich = new Set([dacTrungNcc.loai, dacTrungHt.loai]);
    if (!(capTuongThich.has('khoi_nghiep') && capTuongThich.has('dang_ky_moi'))) {
      return false;
    }
  }
  return Boolean(
    (dacTrungNcc.thoiHan && dacTrungNcc.thoiHan === dacTrungHt.thoiHan)
    || (dacTrungNcc.loai && dacTrungHt.loai)
  );
}

function layCacSoTrongChuoi(chuoi) {
  const matches = String(chuoi || '').match(/\d+/g);
  return matches ? matches.join('|') : '';
}

function laGoiGanDung(goiNccChuan, goiHeThongChuan) {
  if (!goiNccChuan || !goiHeThongChuan) return false;
  if (goiNccChuan === goiHeThongChuan) return true;
  const soA = layCacSoTrongChuoi(goiNccChuan);
  const soB = layCacSoTrongChuoi(goiHeThongChuan);
  if (soA && soB && soA !== soB) return false;
  if (goiNccChuan.length >= 4 && goiHeThongChuan.length >= 4) {
    if (goiNccChuan.includes(goiHeThongChuan) || goiHeThongChuan.includes(goiNccChuan)) {
      return true;
    }
  }
  const tokensA = new Set(goiNccChuan.split(' ').filter(Boolean));
  const tokensB = new Set(goiHeThongChuan.split(' ').filter(Boolean));
  if (!tokensA.size || !tokensB.size) return false;
  let trung = 0;
  tokensA.forEach(tok => { if (tokensB.has(tok)) trung += 1; });
  const tyLe = trung / Math.max(tokensA.size, tokensB.size);
  return tyLe >= 0.75;
}

function laySoTienHeThong(dongHeThong, cotTienHeThong = 'supplierCost') {
  if (!dongHeThong) return 0;
  if (cotTienHeThong === 'totalAmount') return Math.round(Number(dongHeThong.totalAmount || 0));
  if (cotTienHeThong === 'chiPhiCongTy') return Math.round(Number(dongHeThong.chiPhiCongTy || 0));
  return Math.round(Number(dongHeThong.supplierCost || 0));
}

function tinhKhoangCachNgay(ngayA, ngayB) {
  const a = Date.parse(String(ngayA || '').slice(0, 10));
  const b = Date.parse(String(ngayB || '').slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b)) return Number.MAX_SAFE_INTEGER;
  return Math.abs(a - b);
}

function chonUngVienTotNhat(ungVienList, dongNcc, cotTienHeThong, saiSoChoPhep) {
  return [...ungVienList].sort((a, b) => {
    const tienA = laySoTienHeThong(a, cotTienHeThong);
    const tienB = laySoTienHeThong(b, cotTienHeThong);
    const lechA = Math.abs(Number(dongNcc.soTien || 0) - tienA);
    const lechB = Math.abs(Number(dongNcc.soTien || 0) - tienB);
    const khopA = lechA <= saiSoChoPhep ? 0 : 1;
    const khopB = lechB <= saiSoChoPhep ? 0 : 1;
    if (khopA !== khopB) return khopA - khopB;
    if (lechA !== lechB) return lechA - lechB;
    return tinhKhoangCachNgay(dongNcc.ngay, a.ngayDangKy) - tinhKhoangCachNgay(dongNcc.ngay, b.ngayDangKy);
  })[0];
}

function tinhTongHopPhien(cacDong = []) {
  const tongHop = {
    tongDongNcc: 0,
    tongDongHeThong: 0,
    soKhopDung: 0,
    soLechTien: 0,
    soThieuGsdata: 0,
    soDuGsdata: 0,
    tongTienNcc: 0,
    tongTienHeThong: 0,
    tongChenhLech: 0,
    tongTienDuyetThanhToan: 0
  };

  cacDong.forEach(dong => {
    if (dong.duLieuNcc) {
      tongHop.tongDongNcc += 1;
      tongHop.tongTienNcc += Number(dong.duLieuNcc.soTien || 0);
    }
    if (dong.duLieuHeThong) {
      tongHop.tongDongHeThong += 1;
      tongHop.tongTienHeThong += Number(dong.duLieuHeThong.soTienSoSanh || 0);
    }
    if (dong.nhom === 'khop_dung') tongHop.soKhopDung += 1;
    else if (dong.nhom === 'lech_tien') tongHop.soLechTien += 1;
    else if (dong.nhom === 'thieu_gsdata') tongHop.soThieuGsdata += 1;
    else if (dong.nhom === 'du_gsdata') tongHop.soDuGsdata += 1;

    tongHop.tongTienDuyetThanhToan += Number(dong.soTienDuyetThanhToan || 0);
  });

  tongHop.tongChenhLech = tongHop.tongTienNcc - tongHop.tongTienHeThong;
  return tongHop;
}

function chayDoiSoat({
  dongNccList = [],
  dongHeThongList = [],
  cotTienHeThong = 'supplierCost',
  saiSoChoPhep = 0,
  quyDoiGoi = [],
  goiYTheoMst = new Map()
}) {
  const saiSo = Math.max(0, Number(saiSoChoPhep) || 0);
  const quyDoiMap = taoBanDoQuyDoiGoi(quyDoiGoi);
  const heThongDaDung = new Set();
  const nccDaKhop = new Set();

  const heThongChuan = dongHeThongList.map((item, idx) => {
    const soTienSoSanh = laySoTienHeThong(item, cotTienHeThong);
    return {
      idx,
      item: {
        ...item,
        mstChuan: item.mstChuan || chuanHoaMst(item.mst),
        soTienSoSanh
      },
      goiChuan: chuanHoaTenGoi(item.goiSanPham),
      dacTrung: trichXuatDacTrungGoi(item.goiSanPham, item.hinhThuc)
    };
  });

  const chiMucChinhXac = new Map();
  const chiMucTheoMst = new Map();
  heThongChuan.forEach(entry => {
    const key = `${entry.item.mstChuan}|${entry.goiChuan}`;
    if (!chiMucChinhXac.has(key)) chiMucChinhXac.set(key, []);
    chiMucChinhXac.get(key).push(entry);

    if (!chiMucTheoMst.has(entry.item.mstChuan)) chiMucTheoMst.set(entry.item.mstChuan, []);
    chiMucTheoMst.get(entry.item.mstChuan).push(entry);
  });

  const ketQua = [];

  const taoDongKhop = (dongNcc, htEntry) => {
    const tienNcc = Number(dongNcc.soTien || 0);
    const tienHt = Number(htEntry.item.soTienSoSanh || 0);
    const chenhLech = tienNcc - tienHt;
    const nhom = Math.abs(chenhLech) <= saiSo ? 'khop_dung' : 'lech_tien';
    return {
      idDong: randomUUID(),
      nhom,
      laGhepTay: false,
      tuKyTruoc: Boolean(htEntry.item.tuKyTruoc),
      duLieuNcc: { ...dongNcc },
      duLieuHeThong: { ...htEntry.item },
      chenhLech,
      goiYHeThong: [],
      trangThaiXuLy: nhom === 'khop_dung' ? 'da_xac_nhan' : 'chua_xu_ly',
      ghiChuXuLy: '',
      soTienDuyetThanhToan: tienHt,
      daTickQuocAnCheck: Boolean(htEntry.item.quocAnCheck),
      chuyenSangKy: ''
    };
  };

  // Vòng 1: Khớp chính xác MST + Gói (sau quy đổi)
  dongNccList.forEach((dongNcc, nccIdx) => {
    const mstChuan = dongNcc.mstChuan || chuanHoaMst(dongNcc.mst);
    const goiChuan = chuanHoaTenGoi(dongNcc.goiSanPham, quyDoiMap);
    const key = `${mstChuan}|${goiChuan}`;
    const ungVien = (chiMucChinhXac.get(key) || []).filter(entry => !heThongDaDung.has(entry.idx));
    if (!ungVien.length) return;
    const chon = chonUngVienTotNhat(ungVien.map(u => u.item), dongNcc, cotTienHeThong, saiSo);
    const entry = ungVien.find(u => u.item === chon) || ungVien[0];
    heThongDaDung.add(entry.idx);
    nccDaKhop.add(nccIdx);
    ketQua.push(taoDongKhop(dongNcc, entry));
  });

  // Vòng 2: Khớp ngữ nghĩa theo nhóm SP + số năm + loại (Gia hạn / Đăng ký mới / Khởi nghiệp / Cấp lại)
  dongNccList.forEach((dongNcc, nccIdx) => {
    if (nccDaKhop.has(nccIdx)) return;
    const mstChuan = dongNcc.mstChuan || chuanHoaMst(dongNcc.mst);
    const dacTrungNcc = trichXuatDacTrungGoi(dongNcc.goiSanPham, dongNcc.hinhThuc);
    const ungVien = (chiMucTheoMst.get(mstChuan) || []).filter(
      entry => !heThongDaDung.has(entry.idx) && laGoiNguNghiaKhop(dacTrungNcc, entry.dacTrung)
    );
    if (!ungVien.length) return;
    const chon = chonUngVienTotNhat(ungVien.map(u => u.item), dongNcc, cotTienHeThong, saiSo);
    const entry = ungVien.find(u => u.item === chon) || ungVien[0];
    heThongDaDung.add(entry.idx);
    nccDaKhop.add(nccIdx);
    ketQua.push(taoDongKhop(dongNcc, entry));
  });

  // Vòng 3: Khớp gần đúng theo cùng MST + tên gói tương đồng
  dongNccList.forEach((dongNcc, nccIdx) => {
    if (nccDaKhop.has(nccIdx)) return;
    const mstChuan = dongNcc.mstChuan || chuanHoaMst(dongNcc.mst);
    const goiChuan = chuanHoaTenGoi(dongNcc.goiSanPham, quyDoiMap);
    const ungVien = (chiMucTheoMst.get(mstChuan) || []).filter(
      entry => !heThongDaDung.has(entry.idx) && laGoiGanDung(goiChuan, entry.goiChuan)
    );
    if (!ungVien.length) return;
    const chon = chonUngVienTotNhat(ungVien.map(u => u.item), dongNcc, cotTienHeThong, saiSo);
    const entry = ungVien.find(u => u.item === chon) || ungVien[0];
    heThongDaDung.add(entry.idx);
    nccDaKhop.add(nccIdx);
    ketQua.push(taoDongKhop(dongNcc, entry));
  });

  // Vòng 4: Các dòng NCC chưa khớp -> Thiếu trên GSDATA
  dongNccList.forEach((dongNcc, nccIdx) => {
    if (nccDaKhop.has(nccIdx)) return;
    const mstChuan = dongNcc.mstChuan || chuanHoaMst(dongNcc.mst);
    const donDuCungMst = (chiMucTheoMst.get(mstChuan) || [])
      .filter(entry => !heThongDaDung.has(entry.idx))
      .slice(0, 2)
      .map(entry => ({
        orderId: entry.item.orderId,
        maDonHang: entry.item.maDonHang,
        ncc: '',
        goiSanPham: entry.item.goiSanPham,
        ngayDangKy: entry.item.ngayDangKy,
        tinhTrang: entry.item.tinhTrang,
        soTien: Number(entry.item.soTienSoSanh || 0),
        lyDo: 'Cùng MST đang ở tab Dư (khác tên gói — bấm Ghép tay)'
      }));
    const daCoGoiYIds = new Set(donDuCungMst.map(g => g.orderId));
    const goiYTuDb = (goiYTheoMst.get(mstChuan) || []).filter(g => !daCoGoiYIds.has(g.orderId));
    const goiY = [...donDuCungMst, ...goiYTuDb].slice(0, 3);
    ketQua.push({
      idDong: randomUUID(),
      nhom: 'thieu_gsdata',
      laGhepTay: false,
      tuKyTruoc: false,
      duLieuNcc: { ...dongNcc },
      duLieuHeThong: null,
      chenhLech: Number(dongNcc.soTien || 0),
      goiYHeThong: goiY,
      trangThaiXuLy: 'chua_xu_ly',
      ghiChuXuLy: '',
      soTienDuyetThanhToan: 0,
      daTickQuocAnCheck: false,
      chuyenSangKy: ''
    });
  });

  // Vòng 5: Các dòng hệ thống chưa khớp -> Dư trên GSDATA
  heThongChuan.forEach(entry => {
    if (heThongDaDung.has(entry.idx)) return;
    ketQua.push({
      idDong: randomUUID(),
      nhom: 'du_gsdata',
      laGhepTay: false,
      tuKyTruoc: Boolean(entry.item.tuKyTruoc),
      duLieuNcc: null,
      duLieuHeThong: { ...entry.item },
      chenhLech: -Number(entry.item.soTienSoSanh || 0),
      goiYHeThong: [],
      trangThaiXuLy: 'chua_xu_ly',
      ghiChuXuLy: '',
      soTienDuyetThanhToan: 0,
      daTickQuocAnCheck: Boolean(entry.item.quocAnCheck),
      chuyenSangKy: ''
    });
  });

  return {
    cacDong: ketQua,
    tongHop: tinhTongHopPhien(ketQua)
  };
}

function styleHeaderRow(row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
  row.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  row.height = 24;
}

async function xuatExcelDoiSoat(phien) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'GoldenSign ERP';
  workbook.created = new Date();

  const tongHop = phien.tongHop || tinhTongHopPhien(phien.cacDong || []);
  const kyHienThi = phien.kyDoiSoat || `${phien.tuNgay || '...'} -> ${phien.denNgay || '...'}`;

  const wsTong = workbook.addWorksheet('Tong hop');
  wsTong.columns = [
    { header: 'Chỉ tiêu', key: 'chiTieu', width: 42 },
    { header: 'Giá trị', key: 'giaTri', width: 34 }
  ];
  styleHeaderRow(wsTong.getRow(1));

  const tongRows = [
    ['Mã phiên đối soát', phien.maPhien || ''],
    ['Nhà cung cấp', phien.ncc || ''],
    ['Kỳ đối soát', kyHienThi],
    ['Cột tiền đối chiếu GSDATA', NHAN_COT_TIEN[phien.cotTienHeThong] || phien.cotTienHeThong || ''],
    ['Sai số cho phép (VNĐ)', Number(phien.saiSoChoPhep || 0)],
    ['File NCC', phien.tenFileNcc || ''],
    ['Tổng dòng file NCC', Number(tongHop.tongDongNcc || 0)],
    ['Tổng dòng GSDATA', Number(tongHop.tongDongHeThong || 0)],
    ['1. Khớp đúng (dòng)', Number(tongHop.soKhopDung || 0)],
    ['2. Lệch tiền (dòng)', Number(tongHop.soLechTien || 0)],
    ['3. Thiếu trên GSDATA (dòng)', Number(tongHop.soThieuGsdata || 0)],
    ['4. Dư trên GSDATA (dòng)', Number(tongHop.soDuGsdata || 0)],
    ['Tổng tiền file NCC (VNĐ)', Number(tongHop.tongTienNcc || 0)],
    ['Tổng tiền GSDATA (VNĐ)', Number(tongHop.tongTienHeThong || 0)],
    ['Chênh lệch (NCC - GSDATA) (VNĐ)', Number(tongHop.tongChenhLech || 0)],
    ['Tổng tiền Admin chốt duyệt TT (VNĐ)', Number(tongHop.tongTienDuyetThanhToan || 0)]
  ];
  (phien.thongKePhanMucBoQua || []).forEach(muc => {
    tongRows.push([
      `Phân mục tách riêng: ${muc.ten} (${muc.soDong} dòng)`,
      Number(muc.tongTien || 0)
    ]);
  });

  tongRows.forEach(([chiTieu, giaTri]) => {
    const r = wsTong.addRow({ chiTieu, giaTri });
    if (typeof giaTri === 'number') r.getCell('giaTri').numFmt = '#,##0';
  });

  const dinhNghiaSheet = [
    { ten: '1. Khop dung', nhom: 'khop_dung' },
    { ten: '2. Lech tien', nhom: 'lech_tien' },
    { ten: '3. Thieu tren GSDATA', nhom: 'thieu_gsdata' },
    { ten: '4. Du tren GSDATA', nhom: 'du_gsdata' }
  ];

  dinhNghiaSheet.forEach(({ ten, nhom }) => {
    const ws = workbook.addWorksheet(ten);
    ws.columns = [
      { header: 'STT', key: 'stt', width: 7 },
      { header: 'Phân mục', key: 'phanMuc', width: 22 },
      { header: 'MST', key: 'mst', width: 16 },
      { header: 'Công ty (NCC)', key: 'tenNcc', width: 32 },
      { header: 'Gói (NCC)', key: 'goiNcc', width: 28 },
      { header: 'Ngày (NCC)', key: 'ngayNcc', width: 14 },
      { header: 'Serial CTS', key: 'serialCts', width: 32 },
      { header: 'Tiền NCC', key: 'tienNcc', width: 16 },
      { header: 'Mã đơn GSDATA', key: 'maDon', width: 18 },
      { header: 'Công ty (GSDATA)', key: 'tenHt', width: 32 },
      { header: 'Gói (GSDATA)', key: 'goiHt', width: 28 },
      { header: 'Ngày ĐK', key: 'ngayHt', width: 14 },
      { header: 'Tiền GSDATA', key: 'tienHt', width: 16 },
      { header: 'Chênh lệch', key: 'chenhLech', width: 16 },
      { header: 'Trạng thái xử lý', key: 'trangThai', width: 22 },
      { header: 'Tiền chốt duyệt TT', key: 'tienDuyet', width: 18 },
      { header: 'Ghi chú xử lý', key: 'ghiChu', width: 34 }
    ];
    styleHeaderRow(ws.getRow(1));

    const danhSach = (phien.cacDong || []).filter(d => d.nhom === nhom);
    danhSach.forEach((dong, idx) => {
      const row = ws.addRow({
        stt: idx + 1,
        phanMuc: dong.duLieuNcc?.phanMuc || '',
        mst: dong.duLieuNcc?.mstChuan || dong.duLieuHeThong?.mstChuan || '',
        tenNcc: dong.duLieuNcc?.tenCongTy || '',
        goiNcc: dong.duLieuNcc?.goiSanPham || '',
        ngayNcc: dong.duLieuNcc?.ngay || '',
        serialCts: dong.duLieuNcc?.serialCts || '',
        tienNcc: dong.duLieuNcc ? Number(dong.duLieuNcc.soTien || 0) : null,
        maDon: dong.duLieuHeThong?.maDonHang || '',
        tenHt: dong.duLieuHeThong?.tenCongTy || '',
        goiHt: dong.duLieuHeThong?.goiSanPham || '',
        ngayHt: dong.duLieuHeThong?.ngayDangKy || '',
        tienHt: dong.duLieuHeThong ? Number(dong.duLieuHeThong.soTienSoSanh || 0) : null,
        chenhLech: Number(dong.chenhLech || 0),
        trangThai: NHAN_TRANG_THAI_XU_LY[dong.trangThaiXuLy] || dong.trangThaiXuLy || '',
        tienDuyet: Number(dong.soTienDuyetThanhToan || 0),
        ghiChu: dong.ghiChuXuLy || dong.duLieuNcc?.ghiChu || (dong.chuyenSangKy ? `Chuyển sang kỳ ${dong.chuyenSangKy}` : '')
      });
      ['tienNcc', 'tienHt', 'chenhLech', 'tienDuyet'].forEach(colKey => {
        const cell = row.getCell(colKey);
        if (typeof cell.value === 'number') cell.numFmt = '#,##0';
      });
    });
  });

  return workbook.xlsx.writeBuffer();
}

module.exports = {
  MAX_FILE_BYTES,
  MAX_DONG_NCC,
  PHAN_MUC_BO_QUA_MAC_DINH,
  TRANG_THAI_XU_LY_HOP_LE,
  NHAN_TRANG_THAI_XU_LY,
  NHAN_COT_TIEN,
  chuanHoaChuoi,
  chuanHoaMst,
  laMstHopLe,
  docSoTien,
  docNgayIso,
  phanTichCsv,
  tuDongTimDongTieuDe,
  tuDongTimKhoangNgay,
  xemTruocFile,
  trichXuatDongNcc,
  chuanHoaTenGoi,
  trichXuatDacTrungGoi,
  laGoiNguNghiaKhop,
  chayDoiSoat,
  tinhTongHopPhien,
  xuatExcelDoiSoat
};
