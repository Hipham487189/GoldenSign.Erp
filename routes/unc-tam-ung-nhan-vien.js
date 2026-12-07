const express = require('express');
const mongoose = require('mongoose');
const UncTamUngNhanVien = require('../models/UncTamUngNhanVien');
const { requirePermission, requireAdmin } = require('../middleware/auth');
const { luuTepNang, docTepNang, laThamChieuTep } = require('../services/fileStorageService');
const { kiemTraNgay } = require('../services/chiTietDonHang');

const router = express.Router();

const CAC_TRANG_THAI = new Set(['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối']);
const MAX_AMOUNT = 1e12;

function chuanHoaKyThanhToan(paymentDate, rawPeriod) {
  const ky = String(rawPeriod || '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(ky)) return ky;
  const ngay = String(paymentDate || '').trim();
  if (/^\d{4}-(0[1-9]|1[0-2])-\d{2}$/.test(ngay)) return ngay.slice(0, 7);
  return '';
}

router.get('/', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limitRaw = Number.parseInt(req.query.limit, 10) || 50;
    const limit = Math.min(100, Math.max(1, limitRaw));
    const status = String(req.query.status || 'ALL').trim();
    const employee = String(req.query.employee || 'ALL').trim();
    const paymentPeriod = String(req.query.paymentPeriod || '').trim();

    const filter = {};
    if (status && status !== 'ALL' && CAC_TRANG_THAI.has(status)) filter.trangThai = status;
    if (employee && employee !== 'ALL') filter.employeeKey = employee.toUpperCase();
    if (paymentPeriod && /^\d{4}-(0[1-9]|1[0-2])$/.test(paymentPeriod)) filter.paymentPeriod = paymentPeriod;

    const [total, choDuyet, items, employees] = await Promise.all([
      UncTamUngNhanVien.countDocuments(filter),
      UncTamUngNhanVien.countDocuments({ trangThai: 'Chờ Duyệt' }),
      UncTamUngNhanVien.find(filter)
        .select('employee employeeKey amount paymentDate paymentPeriod tenNganHang maGiaoDich noiDung imageName imageData trangThai nguoiGui nguoiDuyet ngayDuyet lyDoTuChoi createdAt')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      UncTamUngNhanVien.distinct('employee')
    ]);

    const mapped = items.map(({ imageData, ...rest }) => ({
      ...rest,
      hasImage: Boolean(imageData)
    }));

    res.json({
      success: true,
      data: {
        items: mapped,
        total,
        choDuyet,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        employees: employees.filter(Boolean).sort((a, b) => a.localeCompare(b, 'vi'))
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/', requirePermission('manage_internal_finance'), async (req, res) => {
  try {
    const employee = String(req.body.employee || '').trim().slice(0, 160);
    const amountRaw = Number(req.body.amount || 0);
    const amount = Math.round(amountRaw);
    const paymentDate = String(req.body.paymentDate || '').trim();
    const paymentPeriod = chuanHoaKyThanhToan(paymentDate, req.body.paymentPeriod);
    if (!employee || !kiemTraNgay(paymentDate) || !paymentPeriod || !Number.isFinite(amountRaw) || amount <= 0 || amount > MAX_AMOUNT) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập đầy đủ nhân viên, ngày hợp lệ, kỳ và số tiền tạm ứng hợp lệ.' });
    }

    const rawImageData = String(req.body.imageData || '');
    if (rawImageData.length > 8 * 1024 * 1024) {
      return res.status(400).json({ success: false, message: 'Tệp UNC đính kèm không được vượt quá 8MB.' });
    }
    const imageName = String(req.body.imageName || '').trim().slice(0, 200);
    const imageData = rawImageData
      ? await luuTepNang({ dataUrl: rawImageData, fileName: imageName || `unc-tam-ung-nv-${Date.now()}`, prefix: 'unc-tam-ung-nv' })
      : '';

    const doc = await UncTamUngNhanVien.create({
      employee,
      employeeKey: employee.toUpperCase(),
      amount,
      paymentDate,
      paymentPeriod,
      tenNganHang: String(req.body.tenNganHang || '').trim().slice(0, 160),
      maGiaoDich: String(req.body.maGiaoDich || '').trim().slice(0, 160),
      noiDung: String(req.body.noiDung || '').trim().slice(0, 500),
      imageData,
      imageName,
      trangThai: 'Chờ Duyệt',
      nguoiGui: String(req.auth?.userRecord?.employeeId?.name || req.auth?.username || 'Hệ thống').trim()
    });

    res.status(201).json({
      success: true,
      data: {
        _id: doc._id,
        employee: doc.employee,
        employeeKey: doc.employeeKey,
        amount: doc.amount,
        paymentDate: doc.paymentDate,
        paymentPeriod: doc.paymentPeriod,
        trangThai: doc.trangThai
      }
    });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

router.get('/:id/image', requirePermission('view_internal_finance'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã phiếu UNC không hợp lệ.' });
    }
    const item = await UncTamUngNhanVien.findById(req.params.id).select('imageData imageName').lean();
    if (!item || !item.imageData) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tệp UNC.' });
    }
    let imageData = item.imageData;
    let imageName = item.imageName || 'unc-tam-ung-nhan-vien';
    if (laThamChieuTep(imageData)) {
      const tep = await docTepNang(imageData);
      imageData = tep.dataUrl;
      imageName = tep.fileName || imageName;
    }
    res.json({ success: true, data: { imageData, imageName } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.patch('/:id/duyet', requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã phiếu UNC không hợp lệ.' });
    }
    const trangThai = String(req.body.trangThai || '').trim();
    if (!['Đã Duyệt', 'Từ Chối'].includes(trangThai)) {
      return res.status(400).json({ success: false, message: 'Trạng thái duyệt không hợp lệ.' });
    }
    const lyDoTuChoi = trangThai === 'Từ Chối' ? String(req.body.lyDoTuChoi || '').trim().slice(0, 300) : '';
    const nguoiDuyet = String(req.auth?.userRecord?.employeeId?.name || req.auth?.username || 'Admin').trim();

    const updated = await UncTamUngNhanVien.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          trangThai,
          lyDoTuChoi,
          nguoiDuyet,
          ngayDuyet: new Date()
        }
      },
      { new: true, runValidators: true }
    ).select('_id employee employeeKey amount paymentPeriod trangThai nguoiDuyet ngayDuyet lyDoTuChoi').lean();

    if (!updated) return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu UNC.' });
    res.json({ success: true, data: updated });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.delete('/:id', requireAdmin, async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Mã phiếu UNC không hợp lệ.' });
    }
    const deleted = await UncTamUngNhanVien.findByIdAndDelete(req.params.id).select('_id').lean();
    if (!deleted) return res.status(404).json({ success: false, message: 'Không tìm thấy phiếu UNC cần xóa.' });
    res.json({ success: true, message: 'Đã xóa phiếu UNC tạm ứng nhân viên.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

module.exports = router;
