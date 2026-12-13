const mongoose = require('mongoose');

const duLieuNccSchema = new mongoose.Schema({
  dongSo: { type: Number, default: 0 },
  mst: { type: String, default: '' },
  mstChuan: { type: String, default: '' },
  tenCongTy: { type: String, default: '' },
  goiSanPham: { type: String, default: '' },
  hinhThuc: { type: String, default: '' },
  ngay: { type: String, default: '' },
  soTien: { type: Number, default: 0 },
  serialCts: { type: String, default: '' },
  phanMuc: { type: String, default: '' },
  ghiChu: { type: String, default: '' }
}, { _id: false });

const duLieuHeThongSchema = new mongoose.Schema({
  orderId: { type: String, default: '' },
  maDong: { type: String, default: '' },
  maDonHang: { type: String, default: '' },
  mst: { type: String, default: '' },
  mstChuan: { type: String, default: '' },
  tenCongTy: { type: String, default: '' },
  goiSanPham: { type: String, default: '' },
  hinhThuc: { type: String, default: '' },
  ngayDangKy: { type: String, default: '' },
  tinhTrang: { type: String, default: '' },
  quocAnCheck: { type: Boolean, default: false },
  supplierCost: { type: Number, default: 0 },
  tokenHold: { type: Number, default: 0 },
  totalAmount: { type: Number, default: 0 },
  chiPhiCongTy: { type: Number, default: 0 },
  soTienSoSanh: { type: Number, default: 0 }
}, { _id: false });

const goiYHeThongSchema = new mongoose.Schema({
  orderId: { type: String, default: '' },
  maDonHang: { type: String, default: '' },
  ncc: { type: String, default: '' },
  goiSanPham: { type: String, default: '' },
  ngayDangKy: { type: String, default: '' },
  tinhTrang: { type: String, default: '' },
  soTien: { type: Number, default: 0 },
  lyDo: { type: String, default: '' }
}, { _id: false });

const dongDoiSoatSchema = new mongoose.Schema({
  idDong: { type: String, required: true },
  nhom: {
    type: String,
    enum: ['khop_dung', 'lech_tien', 'thieu_gsdata', 'du_gsdata'],
    required: true
  },
  laGhepTay: { type: Boolean, default: false },
  tuKyTruoc: { type: Boolean, default: false },
  duLieuNcc: { type: duLieuNccSchema, default: null },
  duLieuHeThong: { type: duLieuHeThongSchema, default: null },
  chenhLech: { type: Number, default: 0 },
  goiYHeThong: { type: [goiYHeThongSchema], default: [] },
  trangThaiXuLy: {
    type: String,
    enum: ['chua_xu_ly', 'da_xac_nhan', 'khieu_nai_ncc', 'loi_noi_bo', 'chap_nhan_ncc', 'chuyen_thang_sau', 'bo_qua'],
    default: 'chua_xu_ly'
  },
  ghiChuXuLy: { type: String, default: '', trim: true, maxlength: 1000 },
  soTienDuyetThanhToan: { type: Number, default: 0 },
  daTickQuocAnCheck: { type: Boolean, default: false },
  chuyenSangKy: { type: String, default: '' }
}, { _id: false });

const phienDoiSoatNccSchema = new mongoose.Schema({
  maPhien: { type: String, required: true, unique: true, trim: true },
  ncc: { type: String, required: true, trim: true, maxlength: 160 },
  kyDoiSoat: { type: String, default: '', trim: true },
  tuNgay: { type: String, default: '', trim: true },
  denNgay: { type: String, default: '', trim: true },
  cotTienHeThong: {
    type: String,
    enum: ['supplierCost', 'totalAmount', 'chiPhiCongTy'],
    default: 'supplierCost'
  },
  saiSoChoPhep: { type: Number, default: 0, min: 0 },
  tenFileNcc: { type: String, default: '', trim: true, maxlength: 260 },
  tenSheet: { type: String, default: '', trim: true, maxlength: 120 },
  dongTieuDe: { type: Number, default: 1, min: 1, max: 50 },
  anhXaCot: { type: mongoose.Schema.Types.Mixed, default: {} },
  phanMucDaChon: { type: [String], default: [] },
  thongKePhanMucBoQua: { type: [mongoose.Schema.Types.Mixed], default: [] },
  duLieuNccGoc: { type: [duLieuNccSchema], default: [] },
  cacDong: { type: [dongDoiSoatSchema], default: [] },
  tongHop: {
    tongDongNcc: { type: Number, default: 0 },
    tongDongHeThong: { type: Number, default: 0 },
    soKhopDung: { type: Number, default: 0 },
    soLechTien: { type: Number, default: 0 },
    soThieuGsdata: { type: Number, default: 0 },
    soDuGsdata: { type: Number, default: 0 },
    tongTienNcc: { type: Number, default: 0 },
    tongTienHeThong: { type: Number, default: 0 },
    tongChenhLech: { type: Number, default: 0 },
    tongTienDuyetThanhToan: { type: Number, default: 0 }
  },
  deNghiThanhToan: {
    trangThai: {
      type: String,
      enum: ['chua_tao', 'cho_duyet', 'da_duyet', 'tu_choi'],
      default: 'chua_tao'
    },
    soTien: { type: Number, default: 0 },
    ngayThanhToan: { type: String, default: '' },
    kyThanhToan: { type: String, default: '' },
    hinhThucThanhToan: { type: String, default: '' },
    ghiChu: { type: String, default: '', trim: true, maxlength: 500 },
    nguoiTao: { type: String, default: '' },
    taoLuc: { type: Date, default: null },
    nguoiDuyet: { type: String, default: '' },
    duyetLuc: { type: Date, default: null },
    lyDoTuChoi: { type: String, default: '', trim: true, maxlength: 500 },
    supplierPaymentId: { type: mongoose.Schema.Types.ObjectId, ref: 'SupplierPayment', default: null }
  },
  nguoiTao: { type: String, default: 'Hệ thống', trim: true },
  capNhatBoi: { type: String, default: 'Hệ thống', trim: true }
}, {
  collection: 'PHIEN_DOI_SOAT_NCC',
  timestamps: true
});

phienDoiSoatNccSchema.index({ ncc: 1, kyDoiSoat: -1, createdAt: -1 });
phienDoiSoatNccSchema.index({ createdAt: -1 });
phienDoiSoatNccSchema.index({ 'deNghiThanhToan.trangThai': 1, createdAt: -1 });

module.exports = mongoose.model('PhienDoiSoatNcc', phienDoiSoatNccSchema);
