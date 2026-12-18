/**
 * Script chuyển toàn bộ tệp đang lưu trong MongoDB GridFS (bucket `tep_nang`)
 * lên Google Drive và cập nhật lại tham chiếu `gridfs:...` -> `gdrive:...`
 * trên tất cả collection đang sử dụng.
 *
 * Điều kiện: Đã cấu hình Google Drive trong `.env` (chạy `node scripts/setupGoogleDriveOAuth.js` nếu dùng OAuth).
 *
 * Cách dùng:
 *   node scripts/migrateTepNangLenDrive.js          (xem trước, chưa ghi/xóa)
 *   node scripts/migrateTepNangLenDrive.js --apply  (thực thi chuyển lên Google Drive)
 */
require('dotenv').config();
const mongoose = require('mongoose');
const googleDriveStorage = require('../services/googleDriveStorage');
const { phanTichThamChieu, giaiNenBuffer, docTepNang } = require('../services/fileStorageService');

function dinhDangDriveRef(fileId, mimeType, encoding, fileName) {
  const safeMime = String(mimeType || 'application/octet-stream')
    .split(';')[0]
    .replace(/[|\r\n\s]+/g, '')
    .toLowerCase() || 'application/octet-stream';
  const safeName = String(fileName || 'tep-dinh-kem')
    .replace(/[|\r\n\\/:"*?<>]+/g, '_')
    .trim()
    .slice(0, 120) || 'tep-dinh-kem';
  return `gdrive:${fileId}|${safeMime}|${encoding || 'raw'}|${safeName}`;
}

function collectGridFsRefs(value, colName, docId, refTargets) {
  if (!value) return;
  if (typeof value === 'string') {
    if (value.startsWith('gridfs:')) {
      const meta = phanTichThamChieu(value);
      if (!meta?.id) return;
      if (!refTargets.has(meta.id)) {
        refTargets.set(meta.id, { oldRefs: new Set(), docs: new Map() });
      }
      const entry = refTargets.get(meta.id);
      entry.oldRefs.add(value);
      const docKey = `${colName}:${String(docId)}`;
      if (!entry.docs.has(docKey)) {
        entry.docs.set(docKey, { colName, docId });
      }
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectGridFsRefs(item, colName, docId, refTargets);
    return;
  }
  if (typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    for (const key of Object.keys(value)) {
      if (key === '_id') continue;
      collectGridFsRefs(value[key], colName, docId, refTargets);
    }
  }
}

function replaceRefInValue(value, oldId, newRef) {
  if (typeof value === 'string') {
    if (value.startsWith(`gridfs:${oldId}|`) || value === `gridfs:${oldId}`) {
      return { value: newRef, changed: true };
    }
    return { value, changed: false };
  }
  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map(item => {
      const res = replaceRefInValue(item, oldId, newRef);
      if (res.changed) changed = true;
      return res.value;
    });
    return { value: changed ? next : value, changed };
  }
  if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    let changed = false;
    const next = {};
    for (const key of Object.keys(value)) {
      const res = replaceRefInValue(value[key], oldId, newRef);
      if (res.changed) changed = true;
      next[key] = res.value;
    }
    return { value: changed ? next : value, changed };
  }
  return { value, changed: false };
}

async function readGridFsBuffer(bucket, objectId) {
  const stream = bucket.openDownloadStream(objectId);
  const chunks = [];
  for await (const chunk of stream) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function countRemainingRefs(db, colNames, gridfsId) {
  let count = 0;
  for (const colName of colNames) {
    const cursor = db.collection(colName).find({});
    for await (const doc of cursor) {
      const tmp = new Map();
      collectGridFsRefs(doc, colName, doc._id, tmp);
      if (tmp.has(gridfsId)) count += 1;
    }
  }
  return count;
}

async function main() {
  const apply = process.argv.includes('--apply');

  if (!googleDriveStorage.isDriveWriteConfigured()) {
    console.error(
      'Chưa cấu hình Google Drive trong file .env.\n'
      + 'Vui lòng cấu hình GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_CLIENT_SECRET và chạy:\n'
      + '  node scripts/setupGoogleDriveOAuth.js\n'
      + '(hoặc cấu hình Service Account + GOOGLE_DRIVE_FOLDER_ID) trước khi chạy script này.'
    );
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: 'tep_nang' });

  const cols = (await db.listCollections().toArray())
    .map(c => c.name)
    .filter(name => name !== 'tep_nang.files' && name !== 'tep_nang.chunks');

  const refTargets = new Map();
  for (const colName of cols) {
    const cursor = db.collection(colName).find({});
    for await (const doc of cursor) {
      collectGridFsRefs(doc, colName, doc._id, refTargets);
    }
  }

  const files = await db.collection('tep_nang.files').find({}).toArray();
  const totalBytes = files.reduce((sum, f) => sum + (f.length || 0), 0);
  console.log(`Tìm thấy ${files.length} tệp trong GridFS tep_nang (~${(totalBytes / 1048576).toFixed(2)} MB), ${refTargets.size} tệp đang được tham chiếu.`);

  if (!apply) {
    console.log('[Dry-run] Chạy với `--apply` để tải lên Google Drive, cập nhật tham chiếu và xóa bản sao trong MongoDB.');
    await mongoose.disconnect();
    return;
  }

  let migrated = 0;
  let orphanDeleted = 0;
  let freedBytes = 0;
  let failed = 0;

  for (const file of files) {
    const idStr = String(file._id);
    const target = refTargets.get(idStr);
    if (!target || target.docs.size === 0) {
      await bucket.delete(file._id);
      orphanDeleted += 1;
      freedBytes += file.length || 0;
      continue;
    }

    const sampleRef = [...target.oldRefs][0];
    const parsed = phanTichThamChieu(sampleRef);
    const mimeType = parsed?.mimeType || file.metadata?.mimeType || 'application/octet-stream';
    const encoding = parsed?.encoding || file.metadata?.encoding || 'raw';
    const fileName = parsed?.fileName || file.filename || `file-${idStr}`;

    try {
      const storedBuffer = await readGridFsBuffer(bucket, file._id);
      const expectedRaw = giaiNenBuffer(storedBuffer, encoding);
      const driveFileName = encoding === 'gzip' ? `${fileName}.gz` : fileName;
      const driveMimeType = encoding === 'gzip' ? 'application/gzip' : mimeType;

      const { fileId } = await googleDriveStorage.uploadBufferToDrive({
        buffer: storedBuffer,
        fileName: driveFileName,
        mimeType: driveMimeType
      });
      if (!fileId) throw new Error('Google Drive không trả về fileId.');

      const newRef = dinhDangDriveRef(fileId, mimeType, encoding, fileName);
      const verified = await docTepNang(newRef);
      if (!verified?.buffer || !verified.buffer.equals(expectedRaw)) {
        await googleDriveStorage.deleteFileFromDrive(fileId).catch(() => {});
        throw new Error('Dữ liệu tải về từ Google Drive không khớp với bản gốc.');
      }

      for (const { colName, docId } of target.docs.values()) {
        const col = db.collection(colName);
        const doc = await col.findOne({ _id: docId });
        if (!doc) continue;
        const setFields = {};
        for (const key of Object.keys(doc)) {
          if (key === '_id') continue;
          const res = replaceRefInValue(doc[key], idStr, newRef);
          if (res.changed) setFields[key] = res.value;
        }
        if (Object.keys(setFields).length) {
          await col.updateOne({ _id: docId }, { $set: setFields });
        }
      }

      const remaining = await countRemainingRefs(db, cols, idStr);
      if (remaining > 0) {
        throw new Error(`Vẫn còn ${remaining} bản ghi trỏ tới gridfs:${idStr}, giữ lại bản GridFS để an toàn.`);
      }

      await bucket.delete(file._id);
      migrated += 1;
      freedBytes += file.length || 0;
    } catch (err) {
      failed += 1;
      console.error(`Lỗi migrate tệp ${idStr} (${fileName}):`, err.message);
    }
  }

  console.log(`Hoàn tất migrate: ${migrated} tệp lên Drive, ${orphanDeleted} tệp mồ côi đã xóa, giải phóng ~${(freedBytes / 1048576).toFixed(2)} MB, lỗi: ${failed}.`);
  await mongoose.disconnect();
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('Lỗi migrate lên Google Drive:', err.message);
  process.exit(1);
});
