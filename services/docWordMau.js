const path = require('path');
const JSZip = require('jszip');

const MAX_DOCX_BYTES = 5 * 1024 * 1024;
const MAX_TOTAL_IMAGE_CHARS = 4 * 1024 * 1024;
const MAX_HEADER_IMAGE_HEIGHT_PX = 96;
const DEFAULT_HEADER_IMAGE_HEIGHT_PX = 72;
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

function donViCssSangPx(val, unit) {
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const u = (unit || 'pt').toLowerCase();
  const px = u === 'px' ? num
    : u === 'in' ? num * 96
    : u === 'cm' ? num * 37.795
    : u === 'mm' ? num * 3.7795
    : num * 1.333;
  return Math.max(12, Math.min(680, Math.round(px)));
}

function kichThuocTuVmlStyle(styleStr) {
  const wMatch = /\bwidth\s*:\s*([\d.]+)\s*(pt|px|in|cm|mm)?/i.exec(styleStr || '');
  const hMatch = /\bheight\s*:\s*([\d.]+)\s*(pt|px|in|cm|mm)?/i.exec(styleStr || '');
  return {
    widthPx: wMatch ? donViCssSangPx(wMatch[1], wMatch[2]) : 0,
    heightPx: hMatch ? donViCssSangPx(hMatch[1], hMatch[2]) : 0
  };
}

function taoTheImg(dataUri, widthPx, heightPx, isHeaderFooter) {
  const styleParts = ['max-width:100%', 'vertical-align:middle'];
  if (isHeaderFooter) {
    styleParts.push('object-fit:contain');
    if (widthPx || heightPx) {
      let w = widthPx;
      let h = heightPx;
      if (h > MAX_HEADER_IMAGE_HEIGHT_PX) {
        if (w) w = Math.max(16, Math.round((w * MAX_HEADER_IMAGE_HEIGHT_PX) / h));
        h = MAX_HEADER_IMAGE_HEIGHT_PX;
      }
      if (w) styleParts.push(`width:${w}px`);
      styleParts.push(`max-height:${MAX_HEADER_IMAGE_HEIGHT_PX}px`);
      styleParts.push('height:auto');
    } else {
      styleParts.push(`max-height:${DEFAULT_HEADER_IMAGE_HEIGHT_PX}px`);
      styleParts.push('width:auto');
      styleParts.push('height:auto');
    }
  } else {
    styleParts.push('height:auto');
    if (widthPx) styleParts.push(`width:${widthPx}px`);
  }
  return `<img src="${dataUri}" alt="" style="${styleParts.join(';')}">`;
}

async function trichXuatAnhTrongKhoi(xmlFragment, ctx) {
  const { relsMap, zip, imageCache, isHeaderFooter } = ctx;
  if (!relsMap || !zip || !xmlFragment) return [];
  const imgs = [];

  for (const drawingMatch of xmlFragment.matchAll(/<w:drawing\b[\s\S]*?<\/w:drawing>/gi)) {
    const drawing = drawingMatch[0];
    const outerExtentTag = /<wp:extent\b[^>]*>/i.exec(drawing)?.[0] || '';
    const outerWidth = emuSangPx(layThuocTinhXml(outerExtentTag, 'cx'));
    const outerHeight = emuSangPx(layThuocTinhXml(outerExtentTag, 'cy'));

    const pics = [...drawing.matchAll(/<pic:pic\b[\s\S]*?<\/pic:pic>/gi)];
    if (pics.length) {
      for (const picMatch of pics) {
        const pic = picMatch[0];
        const blipTag = /<a:blip\b[^>]*>/i.exec(pic)?.[0] || '';
        const rId = layThuocTinhXml(blipTag, 'r:embed') || layThuocTinhXml(blipTag, 'r:link');
        if (!rId) continue;
        const dataUri = await taiAnhBase64(zip, relsMap.get(rId), imageCache);
        if (!dataUri) continue;
        const picExtTag = /<a:ext\b[^>]*>/i.exec(pic)?.[0] || '';
        const w = emuSangPx(layThuocTinhXml(picExtTag, 'cx')) || outerWidth;
        const h = emuSangPx(layThuocTinhXml(picExtTag, 'cy')) || outerHeight;
        imgs.push(taoTheImg(dataUri, w, h, isHeaderFooter));
      }
    } else {
      for (const blipMatch of drawing.matchAll(/<a:blip\b[^>]*>/gi)) {
        const blipTag = blipMatch[0];
        const rId = layThuocTinhXml(blipTag, 'r:embed') || layThuocTinhXml(blipTag, 'r:link');
        if (!rId) continue;
        const dataUri = await taiAnhBase64(zip, relsMap.get(rId), imageCache);
        if (!dataUri) continue;
        imgs.push(taoTheImg(dataUri, outerWidth, outerHeight, isHeaderFooter));
      }
    }
  }

  for (const vmlBlockMatch of xmlFragment.matchAll(/<w:(?:pict|object)\b[\s\S]*?<\/w:(?:pict|object)>/gi)) {
    const vmlBlock = vmlBlockMatch[0];
    const shapes = [...vmlBlock.matchAll(/<v:(?:shape|rect|oval|roundrect|image)\b[\s\S]*?<\/v:(?:shape|rect|oval|roundrect|image)>/gi)];
    if (shapes.length) {
      for (const shapeMatch of shapes) {
        const shape = shapeMatch[0];
        const shapeTag = /<v:(?:shape|rect|oval|roundrect|image)\b[^>]*>/i.exec(shape)?.[0] || '';
        const { widthPx, heightPx } = kichThuocTuVmlStyle(layThuocTinhXml(shapeTag, 'style'));
        for (const imgMatch of shape.matchAll(/<v:imagedata\b[^>]*>/gi)) {
          const rId = layThuocTinhXml(imgMatch[0], 'r:id') || layThuocTinhXml(imgMatch[0], 'o:relid');
          if (!rId) continue;
          const dataUri = await taiAnhBase64(zip, relsMap.get(rId), imageCache);
          if (!dataUri) continue;
          imgs.push(taoTheImg(dataUri, widthPx, heightPx, isHeaderFooter));
        }
      }
    } else {
      for (const imgMatch of vmlBlock.matchAll(/<v:imagedata\b[^>]*>/gi)) {
        const rId = layThuocTinhXml(imgMatch[0], 'r:id') || layThuocTinhXml(imgMatch[0], 'o:relid');
        if (!rId) continue;
        const dataUri = await taiAnhBase64(zip, relsMap.get(rId), imageCache);
        if (!dataUri) continue;
        imgs.push(taoTheImg(dataUri, 0, 0, isHeaderFooter));
      }
      for (const selfClosingImg of vmlBlock.matchAll(/<v:image\b[^>]*\/>/gi)) {
        const tag = selfClosingImg[0];
        const rId = layThuocTinhXml(tag, 'r:id') || layThuocTinhXml(tag, 'o:relid');
        if (!rId) continue;
        const dataUri = await taiAnhBase64(zip, relsMap.get(rId), imageCache);
        if (!dataUri) continue;
        const { widthPx, heightPx } = kichThuocTuVmlStyle(layThuocTinhXml(tag, 'style'));
        imgs.push(taoTheImg(dataUri, widthPx, heightPx, isHeaderFooter));
      }
    }
  }

  return imgs;
}

async function trichXuatAnhTrongRun(run, ctx) {
  const { relsMap, zip } = ctx;
  if (!relsMap || !zip) return [];
  const imgs = [];

  const rest = [];
  let cursor = 0;
  for (const altMatch of run.matchAll(/<mc:AlternateContent\b[\s\S]*?<\/mc:AlternateContent>/gi)) {
    const start = altMatch.index ?? 0;
    if (start > cursor) rest.push(run.slice(cursor, start));
    cursor = start + altMatch[0].length;

    const altBlock = altMatch[0];
    const choiceXml = /<mc:Choice\b[^>]*>([\s\S]*?)<\/mc:Choice>/i.exec(altBlock)?.[1] || '';
    const fallbackXml = /<mc:Fallback\b[^>]*>([\s\S]*?)<\/mc:Fallback>/i.exec(altBlock)?.[1] || '';

    const choiceImgs = choiceXml ? await trichXuatAnhTrongKhoi(choiceXml, ctx) : [];
    if (choiceImgs.length) {
      imgs.push(...choiceImgs);
    } else if (fallbackXml) {
      const fallbackImgs = await trichXuatAnhTrongKhoi(fallbackXml, ctx);
      imgs.push(...fallbackImgs);
    }
  }
  if (cursor < run.length) rest.push(run.slice(cursor));

  const outsideXml = rest.join('');
  if (outsideXml) {
    imgs.push(...await trichXuatAnhTrongKhoi(outsideXml, ctx));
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

const CHECKBOX_EMPTY_SYMS = new Set(['F06F', 'F0A8', 'F071', 'F072', 'F0A3', '006F', '00A8', '2610', '25A1']);
const CHECKBOX_CHECKED_SYMS = new Set(['F0FE', 'F0FD', 'F052', 'F053', 'F051', 'F0FC', '2611', '2612']);

function dinhDangKyTuCheckboxHtml(text) {
  return escapeHtml(text).replace(/[☐□☑☒]/g, ch => {
    const checked = ch === '☑' || ch === '☒';
    return `<span class="docx-checkbox" data-checked="${checked ? '1' : '0'}">${checked ? '☑' : '☐'}</span>`;
  });
}

function kiemTraCheckboxTrongRun(run) {
  for (const symMatch of run.matchAll(/<w:sym\b([^>]*)\/?>/gi)) {
    const charCode = layThuocTinhXml(symMatch[1], 'w:char').toUpperCase();
    if (CHECKBOX_CHECKED_SYMS.has(charCode)) return '<span class="docx-checkbox" data-checked="1">☑</span>';
    if (CHECKBOX_EMPTY_SYMS.has(charCode)) return '<span class="docx-checkbox" data-checked="0">☐</span>';
  }
  const ffMatch = /<w:checkBox\b[\s\S]*?<\/w:checkBox>/i.exec(run);
  if (ffMatch) {
    const checked = /<w:checked\b(?![^>]*w:val="0")/i.test(ffMatch[0]) || /<w:default\b[^>]*w:val="1"/i.test(ffMatch[0]);
    return `<span class="docx-checkbox" data-checked="${checked ? '1' : '0'}">${checked ? '☑' : '☐'}</span>`;
  }
  return '';
}

async function doanVanSangHtml(xml, ctx) {
  const { stylesById, defaultFont, defaultSize, isHeaderFooter } = ctx;
  const align = /<w:jc w:val="([^"]+)"/i.exec(xml)?.[1];
  const paragraphStyleId = /<w:pStyle w:val="([^"]+)"/i.exec(xml)?.[1] || '';

  const runPieces = [];
  let imageCount = 0;
  let textLength = 0;
  const hasTabOrAnchor = /<w:tab(?:\s|\/|>)|<wp:anchor\b/i.test(xml);

  const sdtCheckbox = /<w14:checkbox\b[\s\S]*?<\/w14:checkbox>/i.exec(xml);
  let sdtCheckboxHandled = false;

  for (const match of xml.matchAll(/<w:r\b[\s\S]*?<\/w:r>/gi)) {
    const run = match[0];
    const imgs = await trichXuatAnhTrongRun(run, ctx);
    if (imgs.length) {
      imageCount += imgs.length;
      imgs.forEach(imgTag => runPieces.push({ isImg: true, isBlank: false, html: imgTag }));
    }
    const cbHtml = kiemTraCheckboxTrongRun(run);
    if (cbHtml) {
      textLength += 1;
      runPieces.push({ isImg: false, isBlank: false, html: cbHtml });
    }
    const text = [...run.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/gi)].map(item => giaiMaXml(item[1])).join('');
    if (text) {
      const trimmedLen = text.trim().length;
      textLength += trimmedLen;
      if (sdtCheckbox && !sdtCheckboxHandled && /^[☐□☑☒]$/.test(text.trim())) {
        sdtCheckboxHandled = true;
        const checked = /<w14:checked\b[^>]*w(?:14)?:val="1"/i.test(sdtCheckbox[0]);
        runPieces.push({
          isImg: false,
          isBlank: false,
          html: `<span class="docx-checkbox" data-checked="${checked ? '1' : '0'}">${checked ? '☑' : '☐'}</span>`
        });
        continue;
      }
      const runStyle = thuocTinhChu(run, stylesById, paragraphStyleId, defaultFont, defaultSize);
      let value = `<span${runStyle}>${dinhDangKyTuCheckboxHtml(text)}</span>`;
      if (/<w:b(?:\s|\/|>)/i.test(run)) value = `<b>${value}</b>`;
      if (/<w:i(?:\s|\/|>)/i.test(run)) value = `<i>${value}</i>`;
      if (/<w:u(?:\s|\/|>)/i.test(run)) value = `<u>${value}</u>`;
      runPieces.push({ isImg: false, isBlank: trimmedLen === 0, html: value });
    } else if (/<w:br(?:\s|\/|>)/i.test(run)) {
      runPieces.push({ isImg: false, isBlank: true, html: '<br>' });
    }
  }

  const content = runPieces.map(p => p.html).join('');
  if (!content.trim() && imageCount === 0) return '';

  if (isHeaderFooter && imageCount >= 2 && (textLength <= 20 || hasTabOrAnchor)) {
    const cleanRow = runPieces.filter(p => !p.isBlank).map(p => p.html).join('');
    return `<div class="docx-header-row">${cleanRow}</div>`;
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

function demSoImg(html) {
  return (String(html || '').match(/<img\b/gi) || []).length;
}

function coNoiDungThuc(html) {
  if (demSoImg(html) > 0) return true;
  const text = String(html || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .trim();
  return text.length > 0;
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
  for (const r of refs) {
    if (!picked.includes(r.target)) picked.push(r.target);
  }
  return picked;
}

function laySrcAnhTrongThe(imgTag) {
  return /src="([^"]+)"/i.exec(imgTag)?.[1] || '';
}

async function docCacPhanHeaderFooter(targets, zip, sharedCtx, kind = 'header') {
  const tatCaTargets = [...targets];
  if (kind === 'header') {
    const extraHeaders = Object.keys(zip.files)
      .filter(name => /^word\/header\d*\.xml$/i.test(name))
      .sort();
    for (const h of extraHeaders) {
      if (!tatCaTargets.includes(h)) tatCaTargets.push(h);
    }
  }

  let bestWithImg = null;
  let firstWithContent = null;

  for (const targetPath of tatCaTargets) {
    const entry = zip.file(targetPath);
    if (!entry) continue;
    const partXml = await entry.async('string');
    const relsName = `word/_rels/${path.posix.basename(targetPath)}.rels`;
    const partRels = await docQuanHeXml(zip, relsName, path.posix.dirname(targetPath));
    const ctx = { ...sharedCtx, relsMap: partRels, zip, isHeaderFooter: true };

    let partHtml = await chuyenPhanXmlSangHtml(partXml, ctx);
    const directImgs = await trichXuatAnhTrongRun(partXml, ctx);
    if (directImgs.length > demSoImg(partHtml)) {
      const existingSrcs = new Set([...partHtml.matchAll(/<img\b[^>]*src="([^"]+)"/gi)].map(m => m[1]));
      const missingImgs = directImgs.filter(tag => {
        const src = laySrcAnhTrongThe(tag);
        if (!src || existingSrcs.has(src)) return false;
        existingSrcs.add(src);
        return true;
      });
      if (missingImgs.length) {
        const prefix = missingImgs.length >= 2
          ? `<div class="docx-header-row">${missingImgs.join('')}</div>`
          : `<p>${missingImgs.join('')}</p>`;
        partHtml = `${prefix}${partHtml}`;
      }
    }

    const imgCount = demSoImg(partHtml);
    if (imgCount > 0 && (!bestWithImg || imgCount > bestWithImg.imgCount)) {
      bestWithImg = { html: partHtml, imgCount };
    }
    if (!firstWithContent && coNoiDungThuc(partHtml)) {
      firstWithContent = partHtml;
    }
  }

  if (bestWithImg) return [bestWithImg.html];
  if (firstWithContent) return [firstWithContent];
  return [];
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
  const sharedCtx = { stylesById, defaultFont, defaultSize, imageCache };
  const documentRels = await docQuanHeXml(zip, 'word/_rels/document.xml.rels', 'word');

  const headerTargets = chonThamChieuHeaderFooter(xml, 'headerReference', documentRels);
  const headerHtmlParts = await docCacPhanHeaderFooter(headerTargets, zip, sharedCtx, 'header');

  const footerTargets = chonThamChieuHeaderFooter(xml, 'footerReference', documentRels);
  const footerHtmlParts = await docCacPhanHeaderFooter(footerTargets, zip, sharedCtx, 'footer');

  const bodyHtml = await chuyenPhanXmlSangHtml(xml, {
    ...sharedCtx, relsMap: documentRels, zip, isHeaderFooter: false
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
