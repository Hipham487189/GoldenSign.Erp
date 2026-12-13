const express = require('express');
const mongoose = require('mongoose');
const Employee = require('../models/Employee');
const User = require('../models/User');
const { requireAuth, requirePermission } = require('../middleware/auth');
const router = express.Router();
const EMPLOYEE_ALLOWED_FIELDS = ['name', 'phone', 'email', 'department', 'bankAccount', 'birthDate', 'avatar', 'isActive'];
function locDuLieuNhanVien(body) {
  const payload = {};
  if (!body || typeof body !== 'object' || Array.isArray(body)) return payload;
  EMPLOYEE_ALLOWED_FIELDS.forEach(field => {
    if (!Object.prototype.hasOwnProperty.call(body, field)) return;
    if (field === 'isActive') {
      payload.isActive = body.isActive !== false;
    } else if (typeof body[field] === 'string' || typeof body[field] === 'number') {
      payload[field] = String(body[field]).trim();
    }
  });
  return payload;
}
router.get('/', requireAuth, requirePermission('view_employees'), async (req, res) => {
  try {
    const page = Math.max(1, Math.min(100000, parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit, 10) || 50));
    const q = String(req.query.q || '').trim().slice(0, 100);
    const filter = { isActive: { $ne: false } };
    if (q) {
      const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: regex }, { email: regex }, { phone: regex }, { department: regex }];
    }
    const [data, total] = await Promise.all([
      Employee.find(filter).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
      Employee.countDocuments(filter)
    ]);
    res.json({ success: true, data, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
router.get('/options', requireAuth, requirePermission('view_employees'), async (req, res) => {
  try {
    const data = await Employee.find({ isActive: { $ne: false } }).select('name').sort({ name: 1 }).limit(100).lean();
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});
router.patch('/me/profile', requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.auth.userId).select('username employeeId');
    if (!user) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản đang đăng nhập.' });

    const fields = ['name', 'phone', 'email', 'department', 'bankAccount', 'birthDate', 'avatar'];
    const updates = {};
    fields.forEach(field => {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        updates[field] = typeof req.body[field] === 'string' ? req.body[field].trim() : '';
      }
    });
    if (!updates.name) return res.status(400).json({ success: false, message: 'Vui lòng nhập họ tên nhân viên.' });
    if (updates.avatar && updates.avatar.length > 300000) return res.status(400).json({ success: false, message: 'Ảnh đại diện quá lớn. Vui lòng chọn ảnh khác.' });

    let employee;
    if (user.employeeId) {
      employee = await Employee.findOneAndUpdate(
        { _id: user.employeeId, isActive: { $ne: false } },
        { $set: updates },
        { new: true, runValidators: true }
      );
    } else {
      const username = String(user.username || '');
      const existingByEmail = username.includes('@')
        ? await Employee.findOne({ email: new RegExp(`^${username.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'), isActive: { $ne: false } })
        : null;
      if (existingByEmail) {
        Object.assign(existingByEmail, updates);
        employee = await existingByEmail.save();
      } else {
        employee = await Employee.create({ ...updates, isActive: true });
      }
      user.employeeId = employee._id;
      await user.save();
    }
    if (!employee) return res.status(404).json({ success: false, message: 'Không tìm thấy hồ sơ nhân viên đang hoạt động.' });
    res.json({ success: true, data: employee });
  } catch (error) {
    console.error('Lỗi cập nhật hồ sơ nhân viên của người dùng:', error.message);
    const status = error.name === 'ValidationError' || error.name === 'CastError' ? 400 : 500;
    res.status(status).json({ success: false, message: error.message });
  }
});
router.post('/create', requireAuth, requirePermission('manage_employees'), async (req, res) => { try { const data = locDuLieuNhanVien(req.body); res.status(201).json({ success: true, data: await Employee.create(data) }); } catch (error) { res.status(400).json({ success: false, message: error.message }); } });
router.put('/update/:id', requireAuth, requirePermission('manage_employees'), async (req, res) => { try { if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Mã nhân viên không hợp lệ.' }); const updates = locDuLieuNhanVien(req.body); const employee = await Employee.findByIdAndUpdate(req.params.id, { $set: updates }, { new: true, runValidators: true }); if (!employee) return res.status(404).json({ success: false, message: 'Không tìm thấy nhân viên.' }); res.json({ success: true, data: employee }); } catch (error) { res.status(400).json({ success: false, message: error.message }); } });
router.delete('/delete/:id', requireAuth, requirePermission('manage_employees'), async (req, res) => { try { if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Mã nhân viên không hợp lệ.' }); const employee = await Employee.findByIdAndUpdate(req.params.id, { $set: { isActive: false } }, { new: true }); if (!employee) return res.status(404).json({ success: false, message: 'Không tìm thấy nhân viên.' }); res.json({ success: true, data: employee }); } catch (error) { res.status(500).json({ success: false, message: error.message }); } });
module.exports = router;
