const path = require('path');
const JSZip = require('jszip');

const MAX_DOCX_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_IMAGE_CHARS = 4 * 1024 * 1024;
const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp'
};

const escapeHtml = value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char]));

function giaiMaXml(value) {
  return String(value || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}

function layThuocTinhXml(tag, attrName) {
  const rx = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const match = rx.exec(tag);
  return match ? (match[1] ?? match[2] ?? '') : '';
}

function chuanHoaDuongDanWord(baseDir, target) {
  const raw = String(target || '').trim().replace(/\\/g, '/');
  if (!raw || /^[a-z]+:/i.test(raw)) return '';
  if (raw.startsWith('/')) return raw.replace(/^\/+/, '');
  return path.posix.normalize(path.posix.join(baseDir, raw));
}

async function docQuanHeXml(zip, relsPath, baseDir = 'word') {
  const map = new Map();
  const entry = zip.file(relsPath);
  if (!entry) return map;
  const relsXml = await entry.async('string');
  for (const match of relsXml.matchAll(/<Relationship\b([^>]*)\/?>/gi)) {
    const attrs = match[1];
    const id = layThuocTinhXml(attrs, 'Id');
    const targetMode = layThuocTinhXml(attrs, 'TargetMode');
    const target = layThuocTinhXml(attrs, 'Target');
    if (!id || !target || /^external$/i.test(targetMode)) continue;
    const normalized = chuanHoaDuongDanWord(baseDir, target);
    if (normalized) map.set(id, normalized);
  }
  return map;
}

async function taiAnhBase64(zip, mediaPath, imageCache) {
  if (!mediaPath) return '';
  if (imageCache.byPath.has(mediaPath)) return imageCache.byPath.get(mediaPath);
  const ext = path.posix.extname(mediaPath).toLowerCase();
  const mime = MIME_BY_EXT[ext];
  if (!mime) {
    imageCache.byPath.set(mediaPath, '');
    return '';
  }
  const entry = zip.file(mediaPath) || (!mediaPath.startsWith('word/') ? zip.file(`word/${mediaPath}`) : null);
  if (!entry) {
    imageCache.byPath.set(mediaPath, '');
    return '';
  }
  const buf = await entry.async('nodebuffer');
  const dataUri = `data:${mime};base64,${buf.toString('base64')}`;
  if (imageCache.totalChars + dataUri.length > MAX_TOTAL_IMAGE_CHARS) {
    imageCache.byPath.set(mediaPath, '');
    return '';
  }
  imageCache.totalChars += dataUri.length;
  imageCache.byPath.set(mediaPath, dataUri);
  return dataUri;
}

function emuSangPx(emu) {
  const num = Number(emu);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.max(12, Math.min(680, Math.round(num / 9525)));
}

function kichThuocTuVmlStyle(styleStr) {
  const wMatch = /\bwidth\s*:\s*([\d.]+)\s*(pt|px|in|cm|mm)?/i.exec(styleStr || '');
  if (!wMatch) return 0;
  const val = Number(wMatch[1]);
  const unit = (wMatch[2] || 'pt').toLowerCase();
  if (!Number.isFinite(val) || val <= 0) return 0;
  const px = unit === 'px' ? val
    : unit === 'in' ? val * 96
    : unit === 'cm' ? val * 37.795
    : unit === 'mm' ? val * 3.7795
    : val * 1.333;
  return Math.max(12, Math.min(680, Math.round(px)));
}

async function trichXuatAnhTrongRun(run, ctx) {
  const { relsMap, zip, imageCache } = ctx;
  if (!relsMap || !zip) return [];
  const imgs = [];

  for (const drawingMatch of run.matchAll(/<w:drawing\b[\s\S]*?<\/w:drawing>/gi)) {
    const drawing = drawingMatch[0];
    const blipTag = /<a:blip\b[^>]*>/i.exec(drawing)?.[0] || '';
    const rId = layThuocTinhXml(blipTag, 'r:embed') || layThuocTinhXml(blipTag, 'r:link');
    if (!rId) continue;
    const mediaPath = relsMap.get(rId);
    const dataUri = await taiAnhBase64(zip, mediaPath, imageCache);
    if (!dataUri) continue;
    const extentTag = /<wp:extent\b[^>]*>/i.exec(drawing)?.[0] || '';
    const widthPx = emuSangPx(layThuocTinhXml(extentTag, 'cx'));
    const styleParts = ['max-width:100%', 'height:auto', 'vertical-align:middle'];
    if (widthPx) styleParts.push(`width:${widthPx}px`);
    imgs.push(`<img src="${dataUri}" alt="" style="${styleParts.join(';')}">`);
  }

  for (const pictMatch of run.matchAll(/<w:pict\b[\s\S]*?<\/w:pict>/gi)) {
    const pict = pictMatch[0];
    const imgTag = /<v:imagedata\b[^>]*>/i.exec(pict)?.[0] || '';
    const rId = layThuocTinhXml(imgTag, 'r:id') || layThuocTinhXml(imgTag, 'o:relid');
    if (!rId) continue;
    const mediaPath = relsMap.get(rId);
    const dataUri = await taiAnhBase64(zip, mediaPath, imageCache);
    if (!dataUri) continue;
    const shapeTag = /<v:shape\b[^>]*>/i.exec(pict)?.[0] || '';
    const widthPx = kichThuocTuVmlStyle(layThuocTinhXml(shapeTag, 'style'));
    const styleParts = ['max-width:100%', 'height:auto', 'vertical-align:middle'];
    if (widthPx) styleParts.push(`width:${widthPx}px`);
    imgs.push(`<img src="${dataUri}" alt="" style="${styleParts.join(';')}">`);
  }

  return imgs;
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

async function doanVanSangHtml(xml, ctx) {
  const { stylesById, defaultFont, defaultSize, isHeaderFooter } = ctx;
  const align = /<w:jc w:val="([^"]+)"/i.exec(xml)?.[1];
  const paragraphStyleId = /<w:pStyle w:val="([^"]+)"/i.exec(xml)?.[1] || '';

  const runPieces = [];
  let imageCount = 0;
  let textLength = 0;
  let hasTabOrAnchor = /<w:tab(?:\s|\/|>)|<wp:anchor\b/i.test(xml);

  for (const match of xml.matchAll(/<w:r\b[\s\S]*?<\/w:r>/gi)) {
    const run = match[0];
    const imgs = await trichXuatAnhTrongRun(run, ctx);
    if (imgs.length) {
      imageCount += imgs.length;
      runPieces.push(imgs.join(''));
    }
    const text = [...run.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map(item => giaiMaXml(item[1])).join('');
    if (text) {
      textLength += text.trim().length;
      const runStyle = thuocTinhChu(run, stylesById, paragraphStyleId, defaultFont, defaultSize);
      let value = `<span${runStyle}>${escapeHtml(text)}</span>`;
      if (/<w:b(?:\s|\/|>)/i.test(run)) value = `<b>${value}</b>`;
      if (/<w:i(?:\s|\/|>)/i.test(run)) value = `<i>${value}</i>`;
      if (/<w:u(?:\s|\/|>)/i.test(run)) value = `<u>${value}</u>`;
      runPieces.push(value);
    } else if (/<w:br(?:\s|\/|>)/i.test(run)) {
      runPieces.push('<br>');
    }
  }

  const content = runPieces.join('');
  if (!content.trim() && imageCount === 0) return '';

  if (isHeaderFooter && imageCount >= 2 && (textLength <= 20 || hasTabOrAnchor)) {
    return `<div class="docx-header-row">${content}</div>`;
  }
  const style = align ? ` style="text-align:${align === 'both' ? 'justify' : align}"` : '';
  return `<p${style}>${content}</p>`;
}

function bangKhongVien(tableXml) {
  const bordersMatch = /<w:tblBorders\b[\s\S]*?<\/w:tblBorders>/i.exec(tableXml);
  if (!bordersMatch) return false;
  const borders = bordersMatch[0];
  const vals = [...borders.matchAll(/\bw:val="([^"]+)"/gi)].map(m => m[1].toLowerCase());
  return vals.length > 0 && vals.every(v => v === 'none' || v === 'nil');
}

async function bangSangHtml(xml, ctx) {
  const isLayoutTable = ctx.isHeaderFooter || bangKhongVien(xml);
  const rows = [];
  for (const row of xml.matchAll(/<w:tr\b[\s\S]*?<\/w:tr>/gi)) {
    const cells = [];
    for (const cell of row[0].matchAll(/<w:tc\b[\s\S]*?<\/w:tc>/gi)) {
      const parts = [];
      for (const item of cell[0].matchAll(/<w:p\b[\s\S]*?<\/w:p>/gi)) {
        const pHtml = await doanVanSangHtml(item[0], ctx);
        if (pHtml) parts.push(pHtml);
      }
      cells.push(`<td>${parts.join('') || '&nbsp;'}</td>`);
    }
    if (cells.length) rows.push(`<tr>${cells.join('')}</tr>`);
  }
  if (!rows.length) return '';
  const cls = isLayoutTable ? 'docx-layout-table' : 'hd-table';
  return `<table class="${cls}"><tbody>${rows.join('')}</tbody></table>`;
}

async function chuyenPhanXmlSangHtml(xml, ctx) {
  const tables = [];
  const tableMatches = [...xml.matchAll(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi)];
  for (const tableMatch of tableMatches) {
    tables.push(await bangSangHtml(tableMatch[0], ctx));
  }
  let tableIdx = 0;
  const withoutTables = xml.replace(/<w:tbl\b[\s\S]*?<\/w:tbl>/gi, () => `<w:p><w:r><w:t>__DOCX_TABLE_${tableIdx++}__</w:t></w:r></w:p>`);

  const paragraphs = [];
  for (const item of withoutTables.matchAll(/<w:p\b[\s\S]*?<\/w:p>/gi)) {
    const pHtml = await doanVanSangHtml(item[0], ctx);
    if (pHtml) paragraphs.push(pHtml);
  }
  let html = paragraphs.join('');
  html = html.replace(/<p[^>]*>(?:<span[^>]*>)?__DOCX_TABLE_(\d+)__(?:<\/span>)?<\/p>|__DOCX_TABLE_(\d+)__/g, (_, i1, i2) => tables[Number(i1 ?? i2)] || '');
  html = html.replace(/<p[^>]*>\s*<\/p>/g, '');
  return html;
}

function chonThamChieuHeaderFooter(xml, tagName, documentRels) {
  const refs = [];
  const rx = new RegExp(`<w:${tagName}\\b([^>]*)\\/?>`, 'gi');
  for (const match of xml.matchAll(rx)) {
    const attrs = match[1];
    const type = (layThuocTinhXml(attrs, 'w:type') || 'default').toLowerCase();
    const rId = layThuocTinhXml(attrs, 'r:id');
    const target = rId ? documentRels.get(rId) : '';
    if (target) refs.push({ type, target });
  }
  if (!refs.length) return [];
  const hasTitlePg = /<w:titlePg(?:\s|\/|>)/i.test(xml);
  const picked = [];
  if (hasTitlePg) {
    const first = refs.find(r => r.type === 'first');
    if (first) picked.push(first.target);
  }
  const def = refs.find(r => r.type === 'default');
  if (def && !picked.includes(def.target)) picked.push(def.target);
  if (!picked.length) picked.push(refs[0].target);
  return picked;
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
  for (const styleMatch of stylesXml.matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/gi)) {
    const font = /<w:rFonts\b[^>]*?(?:w:hAnsi|w:ascii)="([^"]+)"/i.exec(styleMatch[2])?.[1] || '';
    const size = /<w:sz w:val="(\d+)"/i.exec(styleMatch[2])?.[1] || '';
    stylesById.set(styleMatch[1], { run: { font, size } });
  }
  const defaultFont = /<w:docDefaults>[\s\S]*?<w:rPrDefault>[\s\S]*?<w:rFonts\b[^>]*?(?:w:hAnsi|w:ascii)="([^"]+)"/i.exec(stylesXml)?.[1] || '';
  const defaultSize = /<w:docDefaults>[\s\S]*?<w:rPrDefault>[\s\S]*?<w:sz w:val="(\d+)"/i.exec(stylesXml)?.[1] || '';

  const imageCache = { byPath: new Map(), totalChars: 0 };
  const documentRels = await docQuanHeXml(zip, 'word/_rels/document.xml.rels', 'word');

  let headerTargets = chonThamChieuHeaderFooter(xml, 'headerReference', documentRels);
  if (!headerTargets.length && zip.file('word/header1.xml')) {
    headerTargets = ['word/header1.xml'];
  }
  const headerHtmlParts = [];
  for (const headerPath of headerTargets) {
    const headerEntry = zip.file(headerPath);
    if (!headerEntry) continue;
    const headerXml = await headerEntry.async('string');
    const relsName = `word/_rels/${path.posix.basename(headerPath)}.rels`;
    const headerRels = await docQuanHeXml(zip, relsName, path.posix.dirname(headerPath));
    const headerHtml = await chuyenPhanXmlSangHtml(headerXml, {
      stylesById, defaultFont, defaultSize, relsMap: headerRels, zip, imageCache, isHeaderFooter: true
    });
    if (headerHtml.trim()) headerHtmlParts.push(headerHtml);
  }

  const footerTargets = chonThamChieuHeaderFooter(xml, 'footerReference', documentRels);
  const footerHtmlParts = [];
  for (const footerPath of footerTargets) {
    const footerEntry = zip.file(footerPath);
    if (!footerEntry) continue;
    const footerXml = await footerEntry.async('string');
    const relsName = `word/_rels/${path.posix.basename(footerPath)}.rels`;
    const footerRels = await docQuanHeXml(zip, relsName, path.posix.dirname(footerPath));
    const footerHtml = await chuyenPhanXmlSangHtml(footerXml, {
      stylesById, defaultFont, defaultSize, relsMap: footerRels, zip, imageCache, isHeaderFooter: true
    });
    if (footerHtml.trim()) footerHtmlParts.push(footerHtml);
  }

  const bodyHtml = await chuyenPhanXmlSangHtml(xml, {
    stylesById, defaultFont, defaultSize, relsMap: documentRels, zip, imageCache, isHeaderFooter: false
  });

  const parts = [];
  if (headerHtmlParts.length) parts.push(`<div class="docx-header">${headerHtmlParts.join('')}</div>`);
  if (bodyHtml.trim()) parts.push(bodyHtml);
  if (footerHtmlParts.length) parts.push(`<div class="docx-footer">${footerHtmlParts.join('')}</div>`);

  const html = parts.join('');
  if (!html.trim()) throw new Error('File Word không có nội dung để tạo mẫu.');
  return html;
}

module.exports = { docDocxSangHtml };
