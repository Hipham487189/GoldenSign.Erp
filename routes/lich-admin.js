const express = require('express');
const mongoose = require('mongoose');
const LichAdmin = require('../models/LichAdmin');

const boDinhTuyen = express.Router();

const CAC_DANH_MUC = ['hop', 'cong_viec', 'khach_hang', 'tai_chinh', 'ca_nhan', 'khac'];
const CAC_MUC_DO = ['binh_thuong', 'quan_trong', 'khan_cap'];
const CAC_TRANG_THAI = ['sap_toi', 'hoan_thanh', 'da_huy'];
const CAC_MOC_NHAC_TRUOC_PHUT = [-1, 0, 5, 10, 15, 30, 60, 120, 1440, 2880];
const TRUONG_DU_LIEU = '_id tieuDe moTa diaDiem ngayBatDau ngayKetThuc caNgay danhMuc mucDo trangThai nhacTruocPhut nhacHenLuc daNhacLuc nguoiTaoId nguoiTaoTen taoLuc capNhatLuc';
const SO_NGAY_KHOANG_TOI_DA = 93;

function thoatRegex(chuoi) {
	return String(chuoi || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function tinhNhacHenLuc(ngayBatDau, nhacTruocPhut) {
	if (!(ngayBatDau instanceof Date) || Number.isNaN(ngayBatDau.getTime())) return null;
	if (!CAC_MOC_NHAC_TRUOC_PHUT.includes(nhacTruocPhut) || nhacTruocPhut === -1) return null;
	return new Date(ngayBatDau.getTime() - nhacTruocPhut * 60 * 1000);
}

function chuanHoaDuLieuLich(body = {}, { macDinhTrangThai = 'sap_toi' } = {}) {
	if (typeof body.tieuDe !== 'string') {
		return { error: 'Tiêu đề lịch không hợp lệ.' };
	}
	const tieuDe = body.tieuDe.trim();
	if (!tieuDe) return { error: 'Vui lòng nhập tiêu đề lịch.' };
	if (tieuDe.length > 200) return { error: 'Tiêu đề không được vượt quá 200 ký tự.' };

	const moTa = typeof body.moTa === 'string' ? body.moTa.trim() : '';
	if (moTa.length > 3000) return { error: 'Mô tả không được vượt quá 3.000 ký tự.' };

	const diaDiem = typeof body.diaDiem === 'string' ? body.diaDiem.trim() : '';
	if (diaDiem.length > 300) return { error: 'Địa điểm không được vượt quá 300 ký tự.' };

	if (!body.ngayBatDau) return { error: 'Vui lòng chọn thời gian bắt đầu.' };
	const ngayBatDau = new Date(body.ngayBatDau);
	if (Number.isNaN(ngayBatDau.getTime())) return { error: 'Thời gian bắt đầu không hợp lệ.' };

	let ngayKetThuc = null;
	if (body.ngayKetThuc) {
		ngayKetThuc = new Date(body.ngayKetThuc);
		if (Number.isNaN(ngayKetThuc.getTime())) return { error: 'Thời gian kết thúc không hợp lệ.' };
		if (ngayKetThuc < ngayBatDau) return { error: 'Thời gian kết thúc phải lớn hơn hoặc bằng thời gian bắt đầu.' };
	}

	const caNgay = Boolean(body.caNgay);
	const danhMuc = body.danhMuc ? String(body.danhMuc) : 'cong_viec';
	if (!CAC_DANH_MUC.includes(danhMuc)) return { error: 'Danh mục lịch không hợp lệ.' };

	const mucDo = body.mucDo ? String(body.mucDo) : 'binh_thuong';
	if (!CAC_MUC_DO.includes(mucDo)) return { error: 'Mức độ ưu tiên không hợp lệ.' };

	const trangThai = body.trangThai ? String(body.trangThai) : macDinhTrangThai;
	if (!CAC_TRANG_THAI.includes(trangThai)) return { error: 'Trạng thái lịch không hợp lệ.' };

	const nhacTruocPhut = body.nhacTruocPhut === undefined || body.nhacTruocPhut === null || body.nhacTruocPhut === ''
		? 15
		: Number(body.nhacTruocPhut);
	if (!Number.isInteger(nhacTruocPhut) || !CAC_MOC_NHAC_TRUOC_PHUT.includes(nhacTruocPhut)) {
		return { error: 'Mốc thông báo trước không hợp lệ.' };
	}

	const nhacHenLuc = tinhNhacHenLuc(ngayBatDau, nhacTruocPhut);

	return {
		data: {
			tieuDe,
			moTa,
			diaDiem,
			ngayBatDau,
			ngayKetThuc,
			caNgay,
			danhMuc,
			mucDo,
			trangThai,
			nhacTruocPhut,
			nhacHenLuc
		}
	};
}

function khoangThangMacDinh() {
	const now = new Date();
	const tuNgay = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
	const denNgay = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
	return { tuNgay, denNgay };
}

boDinhTuyen.get('/', async (req, res) => {
	try {
		const macDinh = khoangThangMacDinh();
		const tuNgay = req.query.tuNgay ? new Date(String(req.query.tuNgay)) : macDinh.tuNgay;
		const denNgay = req.query.denNgay ? new Date(String(req.query.denNgay)) : macDinh.denNgay;
		if (Number.isNaN(tuNgay.getTime()) || Number.isNaN(denNgay.getTime())) {
			return res.status(400).json({ success: false, message: 'Khoảng thời gian tra cứu không hợp lệ.' });
		}
		if (denNgay < tuNgay) {
			return res.status(400).json({ success: false, message: 'Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.' });
		}
		const soNgay = (denNgay.getTime() - tuNgay.getTime()) / (24 * 60 * 60 * 1000);
		if (soNgay > SO_NGAY_KHOANG_TOI_DA) {
			return res.status(400).json({ success: false, message: `Khoảng thời gian tối đa mỗi lần tải là ${SO_NGAY_KHOANG_TOI_DA} ngày.` });
		}

		const limitRaw = req.query.limit === undefined ? 300 : Number(req.query.limit);
		if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 500) {
			return res.status(400).json({ success: false, message: 'Giới hạn số lượng lịch không hợp lệ (1–500).' });
		}

		const boLoc = {
			$or: [
				{ ngayKetThuc: null, ngayBatDau: { $gte: tuNgay, $lte: denNgay } },
				{ ngayKetThuc: { $ne: null, $gte: tuNgay }, ngayBatDau: { $lte: denNgay } }
			]
		};

		if (req.query.danhMuc) {
			const dm = String(req.query.danhMuc);
			if (!CAC_DANH_MUC.includes(dm)) return res.status(400).json({ success: false, message: 'Danh mục lọc không hợp lệ.' });
			boLoc.danhMuc = dm;
		}
		if (req.query.mucDo) {
			const md = String(req.query.mucDo);
			if (!CAC_MUC_DO.includes(md)) return res.status(400).json({ success: false, message: 'Mức độ lọc không hợp lệ.' });
			boLoc.mucDo = md;
		}
		if (req.query.trangThai) {
			const tt = String(req.query.trangThai);
			if (!CAC_TRANG_THAI.includes(tt)) return res.status(400).json({ success: false, message: 'Trạng thái lọc không hợp lệ.' });
			boLoc.trangThai = tt;
		}
		if (req.query.q) {
			const tuKhoa = String(req.query.q).trim().slice(0, 100);
			if (tuKhoa) {
				const regex = new RegExp(thoatRegex(tuKhoa), 'i');
				boLoc.$and = [{ $or: [{ tieuDe: regex }, { moTa: regex }, { diaDiem: regex }] }];
			}
		}

		const danhSach = await LichAdmin.find(boLoc)
			.select(TRUONG_DU_LIEU)
			.sort({ ngayBatDau: 1 })
			.limit(limitRaw)
			.lean();

		res.json({ success: true, data: danhSach });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.get('/sap-toi', async (req, res) => {
	try {
		const limitRaw = req.query.limit === undefined ? 20 : Number(req.query.limit);
		if (!Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > 50) {
			return res.status(400).json({ success: false, message: 'Giới hạn lịch sắp tới không hợp lệ (1–50).' });
		}
		const dauHomNay = new Date();
		dauHomNay.setHours(0, 0, 0, 0);

		const danhSach = await LichAdmin.find({
			trangThai: 'sap_toi',
			$or: [
				{ ngayBatDau: { $gte: dauHomNay } },
				{ ngayKetThuc: { $ne: null, $gte: dauHomNay } }
			]
		})
			.select(TRUONG_DU_LIEU)
			.sort({ ngayBatDau: 1 })
			.limit(limitRaw)
			.lean();

		res.json({ success: true, data: danhSach });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.post('/', async (req, res) => {
	try {
		const ketQua = chuanHoaDuLieuLich(req.body);
		if (ketQua.error) return res.status(400).json({ success: false, message: ketQua.error });

		const nguoiTaoTen = req.auth?.userRecord?.employeeId?.name || req.auth?.username || 'Admin';
		const banGhi = await LichAdmin.create({
			...ketQua.data,
			nguoiTaoId: req.auth.userId,
			nguoiTaoTen
		});

		const duLieu = await LichAdmin.findById(banGhi._id).select(TRUONG_DU_LIEU).lean();
		res.status(201).json({ success: true, data: duLieu });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.put('/:id', async (req, res) => {
	try {
		if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
			return res.status(400).json({ success: false, message: 'Mã lịch không hợp lệ.' });
		}
		const hienTai = await LichAdmin.findById(req.params.id).select('_id ngayBatDau nhacTruocPhut trangThai nhacHenLuc daNhacLuc').lean();
		if (!hienTai) return res.status(404).json({ success: false, message: 'Không tìm thấy lịch cần cập nhật.' });

		const ketQua = chuanHoaDuLieuLich(req.body, { macDinhTrangThai: hienTai.trangThai });
		if (ketQua.error) return res.status(400).json({ success: false, message: ketQua.error });

		const thayDoiThoiGian =
			new Date(hienTai.ngayBatDau).getTime() !== ketQua.data.ngayBatDau.getTime() ||
			hienTai.nhacTruocPhut !== ketQua.data.nhacTruocPhut;
		const quayLaiSapToi = hienTai.trangThai !== 'sap_toi' && ketQua.data.trangThai === 'sap_toi';
		const now = new Date();
		const canResetNhac = (thayDoiThoiGian || quayLaiSapToi) && ketQua.data.nhacHenLuc && ketQua.data.nhacHenLuc > now;

		const capNhat = {
			...ketQua.data,
			...(canResetNhac ? { daNhacLuc: null } : {}),
			...(ketQua.data.nhacHenLuc === null ? { daNhacLuc: null } : {})
		};

		const duLieu = await LichAdmin.findByIdAndUpdate(
			req.params.id,
			{ $set: capNhat },
			{ new: true, runValidators: true }
		).select(TRUONG_DU_LIEU).lean();

		res.json({ success: true, data: duLieu });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.patch('/:id/trang-thai', async (req, res) => {
	try {
		if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
			return res.status(400).json({ success: false, message: 'Mã lịch không hợp lệ.' });
		}
		const trangThai = String(req.body?.trangThai || '');
		if (!CAC_TRANG_THAI.includes(trangThai)) {
			return res.status(400).json({ success: false, message: 'Trạng thái lịch không hợp lệ.' });
		}
		const hienTai = await LichAdmin.findById(req.params.id).select('_id nhacHenLuc').lean();
		if (!hienTai) return res.status(404).json({ success: false, message: 'Không tìm thấy lịch.' });

		const setFields = { trangThai };
		if (trangThai === 'sap_toi' && hienTai.nhacHenLuc && new Date(hienTai.nhacHenLuc) > new Date()) {
			setFields.daNhacLuc = null;
		}

		const duLieu = await LichAdmin.findByIdAndUpdate(
			req.params.id,
			{ $set: setFields },
			{ new: true, runValidators: true }
		).select(TRUONG_DU_LIEU).lean();

		res.json({ success: true, data: duLieu });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.delete('/:id', async (req, res) => {
	try {
		if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
			return res.status(400).json({ success: false, message: 'Mã lịch không hợp lệ.' });
		}
		const daXoa = await LichAdmin.findByIdAndDelete(req.params.id).select('_id').lean();
		if (!daXoa) return res.status(404).json({ success: false, message: 'Không tìm thấy lịch cần xóa.' });
		res.json({ success: true, message: 'Đã xóa lịch.' });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.post('/nhac-hen/kiem-tra', async (req, res) => {
	try {
		const gioHienTai = new Date();
		const mocQuaKhu = new Date(gioHienTai.getTime() - 24 * 60 * 60 * 1000);
		const danhSachDenHan = await LichAdmin.find({
			trangThai: 'sap_toi',
			nhacHenLuc: { $ne: null, $lte: gioHienTai },
			daNhacLuc: null,
			ngayBatDau: { $gte: mocQuaKhu }
		})
			.select('_id')
			.sort({ nhacHenLuc: 1 })
			.limit(20)
			.lean();

		const daNhac = await Promise.all(danhSachDenHan.map(item => LichAdmin.findOneAndUpdate(
			{ _id: item._id, trangThai: 'sap_toi', daNhacLuc: null },
			{ $set: { daNhacLuc: gioHienTai } },
			{ new: true }
		).select('_id tieuDe diaDiem ngayBatDau danhMuc mucDo nhacTruocPhut nhacHenLuc').lean()));

		res.json({ success: true, data: daNhac.filter(Boolean) });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
});

boDinhTuyen.tinhNhacHenLuc = tinhNhacHenLuc;
boDinhTuyen.chuanHoaDuLieuLich = chuanHoaDuLieuLich;

module.exports = boDinhTuyen;
