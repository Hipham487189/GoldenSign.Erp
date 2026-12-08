const webpush = require('web-push');
const DangKyThongBaoDay = require('../models/DangKyThongBaoDay');

let daCauHinhVapid = false;

function damBaoCauHinhVapid() {
  const publicKey = String(process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = String(process.env.VAPID_SUBJECT || 'mailto:admin@goldensign.io.vn').trim();
  if (!publicKey || !privateKey) return false;
  if (!daCauHinhVapid) {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    daCauHinhVapid = true;
  }
  return true;
}

function coCauHinhDay() {
  return Boolean(String(process.env.VAPID_PUBLIC_KEY || '').trim() && String(process.env.VAPID_PRIVATE_KEY || '').trim());
}

function layKhoaCongKhai() {
  return String(process.env.VAPID_PUBLIC_KEY || '').trim();
}

async function guiThongBaoMoiChoTatCa(thongBao) {
  if (!thongBao || !damBaoCauHinhVapid()) return { daGui: 0, daXoa: 0 };

  await DangKyThongBaoDay.updateMany({}, { $inc: { soChuaDoc: 1 } });

  const cursor = DangKyThongBaoDay.find({})
    .select('_id endpoint keys soChuaDoc')
    .lean()
    .cursor();

  let daGui = 0;
  const danhSachXoa = [];

  for await (const sub of cursor) {
    const payload = JSON.stringify({
      title: String(thongBao.title || 'Thông báo mới'),
      body: thongBao.announcer
        ? `Từ ${thongBao.announcer}`
        : 'Bạn có thông báo mới từ Golden Sign ERP',
      id: String(thongBao._id || ''),
      url: '/mobile?moThongBao=1',
      badge: Math.max(1, Number(sub.soChuaDoc) || 1)
    });

    try {
      await webpush.sendNotification(
        { endpoint: sub.endpoint, keys: sub.keys },
        payload,
        { TTL: 86400 }
      );
      daGui += 1;
    } catch (loi) {
      const ma = Number(loi?.statusCode || 0);
      if (ma === 404 || ma === 410) {
        danhSachXoa.push(sub._id);
      } else {
        console.error('Lỗi gửi Web Push:', loi.message);
      }
    }
  }

  if (danhSachXoa.length) {
    await DangKyThongBaoDay.deleteMany({ _id: { $in: danhSachXoa } });
  }

  return { daGui, daXoa: danhSachXoa.length };
}

module.exports = {
  coCauHinhDay,
  layKhoaCongKhai,
  guiThongBaoMoiChoTatCa
};
