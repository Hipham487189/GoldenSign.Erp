const express = require('express');
const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const DangKyThongBaoDay = require('../models/DangKyThongBaoDay');
const { requirePermission } = require('../middleware/auth');
const { coCauHinhDay, layKhoaCongKhai, guiThongBaoMoiChoTatCa } = require('../services/thongBaoDay');
const { luuTepNang, docTepNang, xoaTepNang, laThamChieuTep } = require('../services/fileStorageService');

const router = express.Router();
const PUSH_ALLOWED_HOSTS = new Set(['fcm.googleapis.com', 'android.googleapis.com', 'web.push.apple.com']);
const PUSH_ALLOWED_SUFFIXES = ['.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com', '.push.samsungosp.com'];
const NOTIFICATION_ALLOWED_FIELDS = ['title', 'announcer', 'content', 'priority', 'isPublished', 'showOnBanner', 'attachmentName', 'attachmentData'];

function laEndpointPushHopLe(endpoint) {
  try {
    const parsed = new URL(String(endpoint || '').trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    return PUSH_ALLOWED_HOSTS.has(host) || PUSH_ALLOWED_SUFFIXES.some(suffix => host.endsWith(suffix));
  } catch (_) {
    return false;
  }
}

function locDuLieuThongBao(body) {
  const payload = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return payload;
  NOTIFICATION_ALLOWED_FIELDS.forEach(field => {
    if (!Object.prototype.hasOwnProperty.call(body, field)) return;
    if (field === 'isPublished' || field === 'showOnBanner') {
      payload[field] = Boolean(body[field]);
    } else if (typeof body[field] === 'string' || typeof body[field] === 'number') {
      payload[field] = String(body[field]);
    }
  });
  return payload;
}

router.get('/push-config', requirePermission('view_notifications'), (req, res) => {
  res.json({
    success: true,
    data: {
      enabled: coCauHinhDay(),
      publicKey: layKhoaCongKhai()
    }
  });
});

router.post('/push-subscribe', requirePermission('view_notifications'), async (req, res) => {
  try {
    const endpoint = String(req.body?.endpoint || '').trim();
    const p256dh = String(req.body?.keys?.p256dh || '').trim();
    const auth = String(req.body?.keys?.auth || '').trim();
    if (!laEndpointPushHopLe(endpoint) || endpoint.length > 2000 || !p256dh || !auth) {
      return res.status(400).json({ success: false, message: 'Thông tin đăng ký thông báo đẩy không hợp lệ.' });
    }
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
    await DangKyThongBaoDay.findOneAndUpdate(
      { endpoint },
      {
        $set: {
          userId: req.auth.userId,
          endpoint,
          keys: { p256dh, auth },
          userAgent
        },
        $setOnInsert: { soChuaDoc: 0, lanCuoiDocLuc: new Date() }
      },
      { upsert: true, new: true }
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/push-unsubscribe', requirePermission('view_notifications'), async (req, res) => {
  try {
    const endpoint = String(req.body?.endpoint || '').trim();
    if (!endpoint) return res.status(400).json({ success: false, message: 'Thiếu endpoint.' });
    await DangKyThongBaoDay.deleteOne({ endpoint, userId: req.auth.userId });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/mark-read', requirePermission('view_notifications'), async (req, res) => {
  try {
    await DangKyThongBaoDay.updateMany(
      { userId: req.auth.userId },
      { $set: { soChuaDoc: 0, lanCuoiDocLuc: new Date() } }
    );
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/unread-count', requirePermission('view_notifications'), async (req, res) => {
  try {
    const banGhi = await DangKyThongBaoDay.findOne({ userId: req.auth.userId, lanCuoiDocLuc: { $ne: null } })
      .sort({ lanCuoiDocLuc: -1 })
      .select('lanCuoiDocLuc')
      .lean();
    let moc = banGhi?.lanCuoiDocLuc || null;
    if (!moc && req.query.since) {
      const d = new Date(String(req.query.since));
      if (!Number.isNaN(d.getTime())) moc = d;
    }
    const filter = { isPublished: true, ...(moc ? { createdAt: { $gt: moc } } : {}) };
    const ds = await Notification.find(filter).select('_id').sort({ createdAt: -1 }).limit(100).lean();
    res.json({ success: true, data: { count: ds.length } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/', requirePermission('view_notifications'), async (req, res) => {
  try {
    const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));
    const filter = req.query.published === '1' ? { isPublished: true } : {};
    const [data, total] = await Promise.all([
      Notification.find(filter).select('-content -attachmentData').sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Notification.countDocuments(filter)
    ]);
    res.json({ success: true, data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
router.get('/detail/:id', requirePermission('view_notifications'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Mã thông báo không hợp lệ.' });
    const data = await Notification.findById(req.params.id).lean();
    if (!data) return res.status(404).json({ success: false, message: 'Not found' });
    if (laThamChieuTep(data.attachmentData)) {
      const tep = await docTepNang(data.attachmentData);
      if (tep?.dataUrl) data.attachmentData = tep.dataUrl;
    }
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
router.post('/create', requirePermission('manage_notifications'), async (req, res) => {
  let storedRef = '';
  try {
    const payload = locDuLieuThongBao(req.body);
    if (payload.attachmentData && payload.attachmentData.startsWith('data:')) {
      storedRef = await luuTepNang({
        dataUrl: payload.attachmentData,
        fileName: payload.attachmentName || 'thong-bao',
        prefix: 'notification'
      });
      payload.attachmentData = storedRef;
    }
    const doc = await Notification.create(payload);
    if (doc.isPublished !== false) {
      guiThongBaoMoiChoTatCa(doc).catch(err => console.error('Lỗi gửi push thông báo:', err.message));
    }
    const o = doc.toObject();
    delete o.content;
    delete o.attachmentData;
    res.status(201).json({ success: true, data: o });
  } catch (error) {
    if (storedRef) xoaTepNang(storedRef).catch(() => {});
    res.status(400).json({ success: false, message: error.message });
  }
});
router.put('/update/:id', requirePermission('manage_notifications'), async (req, res) => {
  let storedRef = '';
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Mã thông báo không hợp lệ.' });
    const truoc = await Notification.findById(req.params.id).select('isPublished attachmentData').lean();
    const updates = locDuLieuThongBao(req.body);
    if (updates.attachmentData === '__HAS_ATTACHMENT__') {
      delete updates.attachmentData;
    } else if (updates.attachmentData && updates.attachmentData.startsWith('data:')) {
      storedRef = await luuTepNang({
        dataUrl: updates.attachmentData,
        fileName: updates.attachmentName || 'thong-bao',
        prefix: 'notification'
      });
      updates.attachmentData = storedRef;
    }
    const data = await Notification.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true, select: '-content -attachmentData', lean: true });
    if (!data) {
      if (storedRef) xoaTepNang(storedRef).catch(() => {});
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo' });
    }
    if (laThamChieuTep(truoc?.attachmentData) && Object.prototype.hasOwnProperty.call(updates, 'attachmentData') && updates.attachmentData !== truoc.attachmentData) {
      xoaTepNang(truoc.attachmentData).catch(() => {});
    }
    if (truoc && truoc.isPublished === false && data.isPublished === true) {
      guiThongBaoMoiChoTatCa(data).catch(err => console.error('Lỗi gửi push thông báo:', err.message));
    }
    res.json({ success: true, data });
  } catch (error) {
    if (storedRef) xoaTepNang(storedRef).catch(() => {});
    res.status(400).json({ success: false, message: error.message });
  }
});
router.delete('/delete/:id', requirePermission('manage_notifications'), async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Mã thông báo không hợp lệ.' });
    const deleted = await Notification.findByIdAndDelete(req.params.id);
    if (laThamChieuTep(deleted?.attachmentData)) {
      xoaTepNang(deleted.attachmentData).catch(() => {});
    }
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
