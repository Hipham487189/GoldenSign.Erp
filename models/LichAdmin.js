const mongoose = require('mongoose');

const CAC_DANH_MUC = ['hop', 'cong_viec', 'khach_hang', 'tai_chinh', 'ca_nhan', 'khac'];
const CAC_MUC_DO = ['binh_thuong', 'quan_trong', 'khan_cap'];
const CAC_TRANG_THAI = ['sap_toi', 'hoan_thanh', 'da_huy'];
const CAC_MOC_NHAC_TRUOC_PHUT = [-1, 0, 5, 10, 15, 30, 60, 120, 1440, 2880];

const lichAdminSchema = new mongoose.Schema({
	tieuDe: { type: String, required: true, trim: true, maxlength: 200 },
	moTa: { type: String, default: '', trim: true, maxlength: 3000 },
	diaDiem: { type: String, default: '', trim: true, maxlength: 300 },
	ngayBatDau: { type: Date, required: true },
	ngayKetThuc: { type: Date, default: null },
	caNgay: { type: Boolean, default: false },
	danhMuc: { type: String, enum: CAC_DANH_MUC, default: 'cong_viec' },
	mucDo: { type: String, enum: CAC_MUC_DO, default: 'binh_thuong' },
	trangThai: { type: String, enum: CAC_TRANG_THAI, default: 'sap_toi' },
	nhacTruocPhut: { type: Number, enum: CAC_MOC_NHAC_TRUOC_PHUT, default: 15 },
	nhacHenLuc: { type: Date, default: null },
	daNhacLuc: { type: Date, default: null },
	nguoiTaoId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
	nguoiTaoTen: { type: String, default: '', trim: true, maxlength: 120 }
}, {
	collection: 'LICH_ADMIN',
	timestamps: { createdAt: 'taoLuc', updatedAt: 'capNhatLuc' }
});

lichAdminSchema.index({ ngayBatDau: 1, ngayKetThuc: 1 });
lichAdminSchema.index({ trangThai: 1, nhacHenLuc: 1, daNhacLuc: 1 });

module.exports = mongoose.model('LichAdmin', lichAdminSchema);
