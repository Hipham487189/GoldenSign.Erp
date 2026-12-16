const statusLabels = {
  0: 'Chưa ký',
  1: 'Đã ký',
  2: 'Đã gửi',
  3: 'Đã cấp mã',
  4: 'Không hợp lệ'
};

function extractSmartSignInvoice(responseData) {
  let data = responseData;
  for (let depth = 0; depth < 3; depth += 1) {
    if (Array.isArray(data)) return data[0] || {};
    const nested = data?.data ?? data?.Data ?? data?.HDon ?? data?.Invoice;
    if (!nested || nested === data) break;
    data = nested;
  }
  return data && typeof data === 'object' ? data : {};
}

function smartSignStatusLabel(code) {
  const normalizedCode = Number(code);
  return statusLabels[normalizedCode] || `Không xác định (${code ?? '--'})`;
}

function parseFiniteStatusCode(value) {
  if (value === undefined || value === null || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Suy ra mã trạng thái hóa đơn SmartSign (ưu tiên số SmartSign TTHDon, fallback từ nhãn text).
 */
function tinhMaTrangThaiHoaDon(order) {
  const numericCode = parseFiniteStatusCode(order?.['SmartSign TTHDon']);
  if (numericCode !== null) return numericCode;
  const status = String(order?.['Trạng Thái Hóa Đơn'] || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
  if (status.includes('da cap ma')) return 3;
  if (status.includes('da gui')) return 2;
  if (status.includes('da ky')) return 1;
  return 0;
}

/**
 * Chỉ dùng PDF cache nếu đây là bản official và đã ở trạng thái mới nhất (tối thiểu Đã cấp mã).
 */
function coTheDungPdfDaLuu(order, forceRefresh = false) {
  if (forceRefresh || !order?.['SmartSign PDF FileRef']) return false;
  if (String(order['SmartSign PDF Source'] || '').toLowerCase() !== 'official') return false;
  const cachedCode = parseFiniteStatusCode(order['SmartSign PDF TTHDon']);
  if (cachedCode === null) return false;
  return cachedCode >= Math.max(tinhMaTrangThaiHoaDon(order), 3);
}

/**
 * Xác định có cần tải lại PDF chính thức từ SmartSign khi đồng bộ trạng thái hay không.
 */
function canCapNhatPdfKhiDongBo(order, statusCode) {
  const code = parseFiniteStatusCode(statusCode);
  if (code === null || code < 1) return false;
  if (!order?.['SmartSign PDF FileRef']) return true;
  if (String(order['SmartSign PDF Source'] || '').toLowerCase() !== 'official') return true;
  const cachedCode = parseFiniteStatusCode(order['SmartSign PDF TTHDon']);
  return cachedCode === null || cachedCode < code;
}

/**
 * Kiểm tra buffer nhận được thực sự là tệp PDF hợp lệ (không phải JSON/HTML lỗi).
 */
function laBufferPdfHopLe(buffer, contentType = '') {
  const normalizedType = String(contentType || '').toLowerCase();
  if (normalizedType.includes('json') || normalizedType.includes('html') || normalizedType.includes('text')) {
    return false;
  }
  return Buffer.isBuffer(buffer) && buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === '%PDF';
}

module.exports = {
  extractSmartSignInvoice,
  smartSignStatusLabel,
  tinhMaTrangThaiHoaDon,
  coTheDungPdfDaLuu,
  canCapNhatPdfKhiDongBo,
  laBufferPdfHopLe
};