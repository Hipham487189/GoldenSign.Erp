const JSZip = require('jszip');

const MAX_DOCX_BYTES = 5 * 1024 * 1024;
const escapeHtml = value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

function giaiMaXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function thuocTinhChu(run, stylesById, paragraphStyleId, defaultFont, defaultSize) {
  const ownFont = /<w:rFonts\b[^>]*?(?:w:hAnsi|w:ascii)="([^"]+)"/i.exec(run)?.[1];
  const ownSize = /<w:sz w:val="(\d+)"/i.exec(run)?.[1];
  const styleRun = paragraphStyleId ? stylesById.get(paragraphStyleId)?.run || {} : {};
  const font = ownFont || styleRun.font || defaultFont;
  const halfPoints = Number(ownSize || styleRun.size || defaultSize);
  const rules = [];
  if (font) rules.push(`font-family:'${font.replace(/['\\]/g, '')}'`);
  if (Number.isFinite(halfPoints) && halfPoints > 0) rules.push(`font-size:${Math.max(8, Math.min(36, halfPoints / 2))}pt`);
  return rules.length ? ` style="${rules.join(';')}"` : '';
}

function doanVanSangHtml(xml, stylesById = new Map(), defaultFont = '', defaultSize = '') {
  const align = /<w:jc w:val="([^"]+)"/i.exec(xml)?.[1];
  const paragraphStyleId = /<w:pStyle w:val="([^"]+)"/i.exec(xml)?.[1] || '';
  const runs = [...xml.matchAll(/<w:r\b[\s\S]*?<\/w:r>/gi)].map(match => {
    const run = match[0];
    const text = [...run.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map(item => giaiMaXml(item[1])).join('');
    if (!text) return '';
    const runStyle = thuocTinhChu(run, stylesById, paragraphStyleId, defaultFont, defaultSize);
    let value = `<span${runStyle}>${escapeHtml(text)}</span>`;
    if (/<w:b(?:\s|\/|>)/i.test(run)) value = `<b>${value}</b>`;
    if (/<w:i(?:\s|\/|>)/i.test(run)) value = `<i>${value}</i>`;
    if (/<w:u(?:\s|\/|>)/i.test(run)) value = `<u>${value}</u>`;
    return value;
  }).join('');
  if (!runs.trim()) return '';
  const style = align ? ` style="text-align:${align === 'both' ? 'justify' : align}"` : '';
  return `<p${style}>${runs}</p>`;
}

function bangSangHtml(xml, stylesById, defaultFont, defaultSize) {
  const rows = [...xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/gi)].map(row => {
    const cells = [...row[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/gi)].map(cell => {
      const content = [...cell[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/gi)]
        .map(item => doanVanSangHtml(item[0], stylesById, defaultFont, defaultSize))
        .filter(Boolean)
        .join('');
      return `<td>${content || '&nbsp;'}</td>`;
    }).join('');
    return cells ? `<tr>${cells}</tr>` : '';
  }).join('');
  return rows ? `<table class="hd-table"><tbody>${rows}</tbody></table>` : '';
}

async function docDocxSangHtml(dataUrl, tenTep = '') {
  if (!/\.docx$/i.test(String(tenTep || ''))) throw new Error('Vui lòng chọn file mẫu Word định dạng .docx.');
  const match = /^data:[^;,]+;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || '').trim());
  if (!match) throw new Error('Dữ liệu file Word không hợp lệ.');
  const buffer = Buffer.from(match[1], 'base64');
  if (!buffer.length || buffer.length > MAX_DOCX_BYTES) throw new Error('File Word tối đa 5 MB.');
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch (_) {
    throw new Error('File không đúng định dạng DOCX hoặc bị hỏng.');
  }
  const entry = zip.file('word/document.xml');
  if (!entry) throw new Error('Không tìm thấy nội dung văn bản trong file DOCX.');
  const xml = await entry.async('string');
  const stylesXml = await zip.file('word/styles.xml')?.async('string') || '';
  const stylesById = new Map();
  for (const match of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/gi)) {
    const font = /<w:rFonts\b[^>]*?(?:w:hAnsi|w:ascii)="([^"]+)"/i.exec(match[2])?.[1] || '';
    const size = /<w:sz w:val="(\d+)"/i.exec(match[2])?.[1] || '';
    stylesById.set(match[1], { run: { font, size } });
  }
  const defaultFont = /<w:docDefaults>[\s\S]*?<w:rPrDefault>[\s\S]*?<w:rFonts\b[^>]*?(?:w:hAnsi|w:ascii)="([^"]+)"/i.exec(stylesXml)?.[1] || '';
  const defaultSize = /<w:docDefaults>[\s\S]*?<w:rPrDefault>[\s\S]*?<w:sz w:val="(\d+)"/i.exec(stylesXml)?.[1] || '';
  const tables = [];
  const withoutTables = xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi, table => {
    const key = `__DOCX_TABLE_${tables.push(bangSangHtml(table, stylesById, defaultFont, defaultSize)) - 1}__`;
    return `<w:p><w:r><w:t>${key}</w:t></w:r></w:p>`;
  });
  let html = [...withoutTables.matchAll(/<w:p\b[\s\S]*?<\/w:p>/gi)]
    .map(item => doanVanSangHtml(item[0], stylesById, defaultFont, defaultSize))
    .filter(Boolean)
    .join('');
  html = html.replace(/__DOCX_TABLE_(\d+)__/g, (_, index) => tables[Number(index)] || '');
  html = html.replace(/<p[^>]*>\s*<\/p>/g, '');
  if (!html.trim()) throw new Error('File Word không có nội dung để tạo mẫu.');
  return html;
}

module.exports = { docDocxSangHtml };
