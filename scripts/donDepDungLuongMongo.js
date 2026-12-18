/**
 * Script dọn dẹp dung lượng MongoDB Atlas an toàn cho GoldenSign ERP:
 *  - Mặc định chạy ở chế độ xem trước (dry-run), KHÔNG ghi/xóa dữ liệu.
 *  - Thêm `--apply` để thực thi dọn dẹp trong DB DATAGS.
 *  - Thêm `--drop-unused-dbs` (kèm `--apply`) để xóa DB mẫu `sample_mflix` và DB cũ `test`.
 *
 * Cách dùng:
 *   node scripts/donDepDungLuongMongo.js
 *   node scripts/donDepDungLuongMongo.js --apply --drop-unused-dbs
 */
require('dotenv').config();
const mongoose = require('mongoose');
const { luuTepNang, docTepNang, xoaTepNang } = require('../services/fileStorageService');

const UNUSED_DB_WHITELIST = new Set(['sample_mflix', 'test']);
const ORDER_FILE_FIELDS = ['Hợp Đồng / GDK', 'Xác Nhận/ BBBG', 'GPKD', 'CCCD', 'File tong', 'FILE ĐÍNH KÈM', 'Ảnh UNC'];

function isBase64DataUrl(value) {
  return typeof value === 'string' && /^data:[^;,]+;base64,/i.test(value.trim());
}

function collectGridFsIds(value, ids) {
  if (!value) return;
  if (typeof value === 'string') {
    if (value.startsWith('gridfs:')) {
      const id = value.slice(7).split('|')[0];
      if (id) ids.add(id);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectGridFsIds(item, ids);
    return;
  }
  if (typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
    for (const key of Object.keys(value)) {
      if (key === '_id') continue;
      collectGridFsIds(value[key], ids);
    }
  }
}

async function printStats(title, db) {
  console.log(`\n=== ${title} ===`);
  try {
    const dbs = await db.admin().listDatabases();
    console.table(dbs.databases.map(d => ({
      database: d.name,
      sizeMB: +(d.sizeOnDisk / 1048576).toFixed(2)
    })));
  } catch (err) {
    console.log('Không liệt kê được danh sách database:', err.message);
  }

  const st = await db.stats();
  console.log('DATAGS stats (MB):', {
    collections: st.collections,
    objects: st.objects,
    dataMB: +(Number(st.dataSize || 0) / 1048576).toFixed(2),
    storageMB: +(Number(st.storageSize || 0) / 1048576).toFixed(2),
    indexMB: +(Number(st.indexSize || 0) / 1048576).toFixed(2)
  });

  const cols = await db.listCollections().toArray();
  const rows = [];
  for (const c of cols) {
    try {
      const cs = await db.command({ collStats: c.name, scale: 1048576 });
      rows.push({
        collection: c.name,
        count: cs.count,
        dataMB: +Number(cs.size || 0).toFixed(2),
        storageMB: +Number(cs.storageSize || 0).toFixed(2)
      });
    } catch (_) {}
  }
  rows.sort((a, b) => b.dataMB - a.dataMB || b.storageMB - a.storageMB);
  console.table(rows.slice(0, 12));
}

async function dropUnusedDatabases(client, apply) {
  const admin = client.db().admin();
  let dbNames = [];
  try {
    const res = await admin.listDatabases();
    dbNames = res.databases.map(d => d.name).filter(name => UNUSED_DB_WHITELIST.has(name));
  } catch (err) {
    console.warn('Bỏ qua bước kiểm tra DB thừa:', err.message);
    return [];
  }

  const dropped = [];
  for (const name of dbNames) {
    if (!apply) {
      console.log(`[Dry-run] Sẽ xóa DB không dùng: ${name}`);
      continue;
    }
    try {
      await client.db(name).dropDatabase();
      dropped.push(name);
      console.log(`Đã xóa DB không dùng: ${name}`);
    } catch (err) {
      console.warn(`Không thể xóa DB ${name}:`, err.message);
    }
  }
  return dropped;
}

async function cleanOrderHistoryBase64(db, apply) {
  const col = db.collection('ORDER_HISTORY');
  const cursor = col.find({
    $or: [{ 'changes.from': /^data:/i }, { 'changes.to': /^data:/i }]
  });

  let docsUpdated = 0;
  let fieldsCleaned = 0;
  let bytesFreed = 0;

  for await (const doc of cursor) {
    if (!Array.isArray(doc.changes)) continue;
    let changed = false;
    const nextChanges = doc.changes.map(item => {
      if (!item || typeof item !== 'object') return item;
      const updated = { ...item };
      if (isBase64DataUrl(updated.from)) {
        bytesFreed += Buffer.byteLength(updated.from, 'utf8');
        updated.from = '[Tệp đính kèm]';
        fieldsCleaned += 1;
        changed = true;
      }
      if (isBase64DataUrl(updated.to)) {
        bytesFreed += Buffer.byteLength(updated.to, 'utf8');
        updated.to = '[Tệp đính kèm]';
        fieldsCleaned += 1;
        changed = true;
      }
      return updated;
    });

    if (changed) {
      docsUpdated += 1;
      if (apply) {
        await col.updateOne({ _id: doc._id }, { $set: { changes: nextChanges } });
      }
    }
  }

  console.log(`${apply ? 'Đã dọn' : '[Dry-run] Sẽ dọn'} ORDER_HISTORY: ${docsUpdated} bản ghi, ${fieldsCleaned} trường base64 (~${(bytesFreed / 1048576).toFixed(2)} MB).`);
  return { docsUpdated, fieldsCleaned, mbFreed: +(bytesFreed / 1048576).toFixed(2) };
}

async function migrateBase64Collection(db, { colName, fields, prefix, getFileName }, apply) {
  const col = db.collection(colName);
  const orQuery = fields.map(f => ({ [f]: /^data:/i }));
  const cursor = col.find({ $or: orQuery });

  let docsUpdated = 0;
  let fieldsMigrated = 0;
  let rawBytes = 0;

  for await (const doc of cursor) {
    const updates = {};
    for (const field of fields) {
      const val = doc[field];
      if (!isBase64DataUrl(val)) continue;
      rawBytes += Buffer.byteLength(val, 'utf8');
      fieldsMigrated += 1;
      if (apply) {
        const ref = await luuTepNang({
          dataUrl: val,
          fileName: getFileName(doc, field),
          prefix: typeof prefix === 'function' ? prefix(field) : prefix
        });
        const verified = await docTepNang(ref);
        if (!verified?.buffer?.length) {
          await xoaTepNang(ref).catch(() => {});
          throw new Error(`Xác minh thất bại sau khi lưu tệp cho ${colName}:${doc._id} trường ${field}`);
        }
        updates[field] = ref;
      }
    }

    if (Object.keys(updates).length) {
      await col.updateOne({ _id: doc._id }, { $set: updates });
      docsUpdated += 1;
    } else if (!apply && fieldsMigrated > 0) {
      docsUpdated += 1;
    }
  }

  console.log(`${apply ? 'Đã chuyển' : '[Dry-run] Sẽ chuyển'} ${colName}: ${docsUpdated} bản ghi, ${fieldsMigrated} trường base64 (~${(rawBytes / 1048576).toFixed(2)} MB).`);
  return { colName, docsUpdated, fieldsMigrated, mbRaw: +(rawBytes / 1048576).toFixed(2) };
}

async function deleteOrphanGridFsFiles(db, apply) {
  const referencedIds = new Set();
  const cols = await db.listCollections().toArray();

  for (const c of cols) {
    if (c.name === 'tep_nang.files' || c.name === 'tep_nang.chunks') continue;
    const cursor = db.collection(c.name).find({});
    for await (const doc of cursor) {
      collectGridFsIds(doc, referencedIds);
    }
  }

  const files = await db.collection('tep_nang.files').find({}).toArray();
  const orphans = files.filter(f => !referencedIds.has(String(f._id)));
  const orphanBytes = orphans.reduce((sum, f) => sum + (f.length || 0), 0);

  if (apply && orphans.length) {
    const bucket = new mongoose.mongo.GridFSBucket(db, { bucketName: 'tep_nang' });
    for (const file of orphans) {
      await bucket.delete(file._id);
    }
  }

  console.log(`${apply ? 'Đã xóa' : '[Dry-run] Sẽ xóa'} tệp GridFS mồ côi (tep_nang): ${orphans.length} tệp (~${(orphanBytes / 1048576).toFixed(2)} MB).`);
  return { count: orphans.length, mbFreed: +(orphanBytes / 1048576).toFixed(2) };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const apply = args.has('--apply');
  const dropUnusedDbs = args.has('--drop-unused-dbs');

  console.log(`Chế độ chạy: ${apply ? 'THỰC THI (--apply)' : 'XEM TRƯỚC (dry-run)'}`);
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const client = mongoose.connection.getClient();

  await printStats('TRƯỚC KHI DỌN DẸP', db);

  if (dropUnusedDbs) {
    await dropUnusedDatabases(client, apply);
  }

  await cleanOrderHistoryBase64(db, apply);

  await migrateBase64Collection(db, {
    colName: 'GS-DONHANG',
    fields: ORDER_FILE_FIELDS,
    prefix: (field) => (field === 'Ảnh UNC' ? 'unc' : 'order'),
    getFileName: (doc, field) => {
      if (field === 'Ảnh UNC') return doc['Tên File UNC'] || `unc-${doc['Mã Đơn Hàng'] || doc._id}`;
      const safeField = field.replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();
      return `${doc['Mã Đơn Hàng'] || doc._id}-${safeField}`;
    }
  }, apply);

  await migrateBase64Collection(db, {
    colName: 'SUPPORT_FILES',
    fields: ['fileData'],
    prefix: 'support',
    getFileName: (doc) => doc.name || `support-${doc._id}`
  }, apply);

  await migrateBase64Collection(db, {
    colName: 'NOTIFICATIONS',
    fields: ['attachmentData'],
    prefix: 'notification',
    getFileName: (doc) => doc.attachmentName || `thong-bao-${doc._id}`
  }, apply);

  await migrateBase64Collection(db, {
    colName: 'CHAT_MESSAGES',
    fields: ['attachmentData'],
    prefix: 'chat',
    getFileName: (doc) => doc.attachmentName || `chat-${doc._id}`
  }, apply);

  await deleteOrphanGridFsFiles(db, apply);

  if (apply) {
    await printStats('SAU KHI DỌN DẸP', db);
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error('Lỗi khi chạy script dọn dẹp:', err.message);
  process.exit(1);
});
