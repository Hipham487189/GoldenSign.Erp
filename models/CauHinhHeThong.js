const mongoose = require('mongoose');

const NHOM_CAU_HINH = [
  { ma: 'tich_hop', ten: 'Tích hợp & AI' },
  { ma: 'don_hang', ten: 'Đơn hàng & Nghiệp vụ' },
  { ma: 'cong_no', ten: 'Công nợ & Thanh toán' },
  { ma: 'giao_dien', ten: 'Giao diện & Tiện ích' },
  { ma: 'chung', ten: 'Cấu hình chung' }
];

const CAU_HINH_MAC_DINH = [
  {
    ma: 'bat_goku_ai',
    ten: 'Trợ lý AI Goku',
    moTa: 'Bật trợ lý Goku AI hỗ trợ nhập đơn, tra cứu MST và thống kê đơn hàng.',
    nhom: 'tich_hop',
    dangBat: true,
    thuTu: 1
  },
  {
    ma: 'bat_doc_unc_ai',
    ten: 'Đọc phiếu UNC bằng AI',
    moTa: 'Cho phép trích xuất tự động số tiền, ngày và nội dung từ ảnh/PDF UNC.',
    nhom: 'tich_hop',
    dangBat: true,
    thuTu: 2
  },
  {
    ma: 'tu_dong_dong_bo_google_sheet',
    ten: 'Đồng bộ Google Sheet tự động',
    moTa: 'Tự động đồng bộ dữ liệu đơn hàng lên Google Sheet theo lịch định kỳ.',
    nhom: 'tich_hop',
    dangBat: true,
    thuTu: 3
  },
  {
    ma: 'bat_tra_cuu_mst_vietqr',
    ten: 'Tra cứu MST nhanh (VietQR)',
    moTa: 'Cho phép tra cứu nhanh tên công ty và địa chỉ theo mã số thuế.',
    nhom: 'tich_hop',
    dangBat: true,
    thuTu: 4
  },
  {
    ma: 'bat_don_nhieu_san_pham',
    ten: 'Đơn hàng nhiều sản phẩm',
    moTa: 'Hỗ trợ tạo và quản lý nhiều dòng sản phẩm trên cùng một đơn hàng.',
    nhom: 'don_hang',
    dangBat: true,
    thuTu: 11
  },
  {
    ma: 'bat_kiem_tra_don_hang',
    ten: 'Kiểm tra đơn hàng & Ghi chú nhanh',
    moTa: 'Hiển thị công cụ rà soát đơn chưa kích hoạt, chưa thanh toán và ghi chú nhanh.',
    nhom: 'don_hang',
    dangBat: true,
    thuTu: 12
  },
  {
    ma: 'bat_xuat_hoa_don_smartsign',
    ten: 'Xuất hóa đơn SmartSign',
    moTa: 'Bật tích hợp lập và theo dõi trạng thái hóa đơn điện tử SmartSign.',
    nhom: 'don_hang',
    dangBat: true,
    thuTu: 13
  },
  {
    ma: 'bat_kiem_tra_token_khi_tao_don',
    ten: 'Kiểm tra & trừ tồn kho Token khi tạo đơn',
    moTa: 'Khi bật: bắt buộc nhân viên có đủ tồn kho token CKS mới tạo được đơn và tự động trừ kho. Khi tắt: cho phép tạo đơn không cần kiểm tra số lượng token.',
    nhom: 'don_hang',
    dangBat: false,
    thuTu: 14
  },
  {
    ma: 'ky_hieu_hoa_don_smartsign',
    ten: 'Ký hiệu hóa đơn SmartSign (KHHDon)',
    moTa: 'Nhập AUTO để tự động theo năm (C26TAA năm 2026, C27TAA từ 2027), hoặc nhập ký hiệu cố định (VD: C27TAA).',
    nhom: 'don_hang',
    kieuDuLieu: 'text',
    giaTri: 'AUTO',
    dangBat: true,
    thuTu: 15
  },
  {
    ma: 'ngay_ap_dung_thue_10',
    ten: 'Ngày áp dụng thuế suất VAT 10%',
    moTa: 'Ngày bắt đầu chuyển sản phẩm chịu thuế từ 8% lên 10% (định dạng YYYY-MM-DD, mặc định 2027-01-01).',
    nhom: 'don_hang',
    kieuDuLieu: 'text',
    giaTri: '2027-01-01',
    dangBat: true,
    thuTu: 16
  },
  {
    ma: 'bat_duyet_unc_nhieu_phieu',
    ten: 'Quản lý & duyệt phiếu UNC',
    moTa: 'Cho phép gửi nhiều phiếu UNC trên mỗi đơn và quy trình duyệt UNC.',
    nhom: 'cong_no',
    dangBat: true,
    thuTu: 21
  },
  {
    ma: 'bat_tinh_unc_theo_ky',
    ten: 'Tính công nợ nhân viên theo kỳ UNC',
    moTa: 'Ưu tiên ghi nhận UNC đã duyệt vào công nợ nhân viên theo Kỳ thanh toán.',
    nhom: 'cong_no',
    dangBat: true,
    thuTu: 22
  },
  {
    ma: 'bat_cong_no_ncc',
    ten: 'Theo dõi công nợ Nhà cung cấp',
    moTa: 'Hiển thị báo cáo công nợ phải trả và đối soát thanh toán nhà cung cấp.',
    nhom: 'cong_no',
    dangBat: true,
    thuTu: 23
  },
  {
    ma: 'bat_anh_nen_dang_nhap_unsplash',
    ten: 'Ảnh nền đăng nhập theo địa danh',
    moTa: 'Hiển thị ảnh phong cảnh Việt Nam thay đổi theo khung giờ ở màn hình đăng nhập.',
    nhom: 'giao_dien',
    dangBat: true,
    thuTu: 31
  },
  {
    ma: 'bat_chat_nhom_noi_bo',
    ten: 'Chat nhóm & Sổ ghi chú',
    moTa: 'Bật tính năng thảo luận nhóm nội bộ và Sổ ghi chú cá nhân.',
    nhom: 'giao_dien',
    dangBat: true,
    thuTu: 32
  }
];

const CauHinhHeThongSchema = new mongoose.Schema({
  ma: { type: String, required: true, unique: true, lowercase: true, trim: true },
  ten: { type: String, required: true, trim: true },
  moTa: { type: String, default: '', trim: true },
  nhom: {
    type: String,
    enum: ['tich_hop', 'don_hang', 'cong_no', 'giao_dien', 'chung'],
    default: 'chung'
  },
  dangBat: { type: Boolean, default: true },
  kieuDuLieu: { type: String, enum: ['boolean', 'text'], default: 'boolean' },
  giaTri: { type: String, default: '', trim: true },
  laMacDinh: { type: Boolean, default: false },
  thuTu: { type: Number, default: 100 },
  nguoiCapNhat: { type: String, default: '', trim: true }
}, {
  collection: 'CAU_HINH_HE_THONG',
  timestamps: true
});

CauHinhHeThongSchema.index({ nhom: 1, thuTu: 1 });

const CauHinhHeThong = mongoose.model('CauHinhHeThong', CauHinhHeThongSchema);

module.exports = CauHinhHeThong;
module.exports.CAU_HINH_MAC_DINH = CAU_HINH_MAC_DINH;
module.exports.NHOM_CAU_HINH = NHOM_CAU_HINH;
