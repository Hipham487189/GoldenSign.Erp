const express = require('express');
const mongoose = require('mongoose');
const DanhMucLoiNhuan = require('../models/DanhMucLoiNhuan');
const GiaoDichLoiNhuan = require('../models/GiaoDichLoiNhuan');
const CauHinhLoiNhuan = require('../models/CauHinhLoiNhuan');
const { yeuCauQuyenLoiNhuan } = require('../middleware/auth');
const { ngayHienTaiVietNam } = require('../services/ngayThongKe');
const {
  NHOM_LOI_NHUAN,
  damBaoDanhMucMacDinh,
  layCauHinhLoiNhuan,
  tongHopErpTheoNam,
  tongHopGiaoDichTheoNam,
  tinhMaTranLoiNhuan,
  tinhNgayDichSaoChep,
  taoWorkbookExcelLoiNhuan
} = require('../services/loiNhuanCongTy');

const router = express.Router();

const GIOI_HAN_MAC_DINH = 50;
const GIOI_HAN_TOI_DA = 100;
const SO_TRANG_TOI_DA = 10000;
const SO_TIEN_TOI_DA = 1e14;
const GIOI_HAN_DANH_MUC = 200;
const GIOI_HAN_XUAT_EXCEL = 20000;

function docSoNguyen(giaTri, min, max) {
  if (giaTri === '' || giaTri === null || giaTri === undefined) return NaN;
  const so = Number(giaTri);
  return Number.isSafeInteger(so) && so >= min && so <= max ? so : NaN;
}

function docNgayHopLe(giaTri) {
  const chuoi = String(giaTri ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(chuoi)) return null;
  const ngay = new Date(`${chuoi}T00:00:00.000Z`);
  if (Number.isNaN(ngay.getTime()) || ngay.toISOString().slice(0, 10) !== chuoi) return null;
  return ngay;
}

function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function chuanHoaMaKhongDau(ten) {
  return String(ten || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32) || 'KHOAN_MUC';
}

function kyHieuKyTruoc(nam, thang) {
  return thang > 1 ? { nam, thang: thang - 1 } : { nam: nam - 1, thang: 12 };
}

function thayKyTrongDienGiai(dienGiai, tuNam, tuThang, denNam, denThang) {
  const goc = String(dienGiai || '').trim();
  const mauKy = new RegExp(`(th[áa]ng\\s*)0?${tuThang}(\\s*[/\\-]\\s*${tuNam})?`, 'gi');
  if (mauKy.test(goc)) {
    return goc.replace(mauKy, (_, tienTo, phanNam) => `${tienTo}${String(denThang).padStart(2, '0')}${phanNam ? `/${denNam}` : ''}`);
  }
  return goc;
}

async function kiemTraDuLieuGiaoDich(body = {}) {
  const khoanMucId = String(body.khoanMucId || '').trim();
  if (!mongoose.Types.ObjectId.isValid(khoanMucId)) {
    return { loi: 'Khoản mục thu/chi không hợp lệ.' };
  }
  const khoanMuc = await DanhMucLoiNhuan.findById(khoanMucId).lean();
  if (!khoanMuc) {
    return { loi: 'Không tìm thấy khoản mục thu/chi đã chọn.' };
  }

  const soTien = docSoNguyen(body.soTien, 1, SO_TIEN_TOI_DA);
  if (Number.isNaN(soTien)) {
    return { loi: 'Số tiền phải là số nguyên dương từ 1 đến 100.000.000.000.000 đồng.' };
  }

  const ngayPhatSinh = docNgayHopLe(body.ngayPhatSinh);
  if (!ngayPhatSinh) {
    return { loi: 'Ngày phát sinh không hợp lệ (định dạng YYYY-MM-DD).' };
  }

  const nam = docSoNguyen(body.nam ?? ngayPhatSinh.getUTCFullYear(), 2000, 2100);
  const thang = docSoNguyen(body.thang ?? (ngayPhatSinh.getUTCMonth() + 1), 1, 12);
  if (Number.isNaN(nam) || Number.isNaN(thang)) {
    return { loi: 'Kỳ hạch toán (tháng/năm) không hợp lệ.' };
  }

  const dienGiai = String(body.dienGiai || '').trim().replace(/\s+/g, ' ');
  if (!dienGiai) return { loi: 'Vui lòng nhập diễn giải khoản thu/chi.' };
  if (dienGiai.length > 250) return { loi: 'Diễn giải không được vượt quá 250 ký tự.' };

  const doiTuong = String(body.doiTuong || '').trim().slice(0, 120);
  const soChungTu = String(body.soChungTu || '').trim().slice(0, 60);
  const ghiChu = String(body.ghiChu || '').trim().slice(0, 500);
  const hinhThucThanhToan = ['CHUYEN_KHOAN', 'TIEN_MAT', 'KHAC'].includes(body.hinhThucThanhToan)
    ? body.hinhThucThanhToan
    : 'CHUYEN_KHOAN';

  return {
    duLieu: {
      khoanMucId: khoanMuc._id,
      maKhoanMuc: khoanMuc.ma,
      loai: khoanMuc.loai,
      nam,
      thang,
      ngayPhatSinh,
      soTien,
      dienGiai,
      doiTuong,
      hinhThucThanhToan,
      soChungTu,
      ghiChu
    }
  };
}

async function taoBoLocGiaoDich(query = {}) {
  const andConditions = [];
  if (query.nam !== undefined && query.nam !== '' && query.nam !== 'ALL') {
    const nam = docSoNguyen(query.nam, 2000, 2100);
    if (Number.isNaN(nam)) throw new Error('Năm lọc không hợp lệ.');
    andConditions.push({ nam });
  }
  if (query.thang !== undefined && query.thang !== '' && query.thang !== 'ALL') {
    const thang = docSoNguyen(query.thang, 1, 12);
    if (Number.isNaN(thang)) throw new Error('Tháng lọc không hợp lệ.');
    andConditions.push({ thang });
  }
  if (query.loai === 'THU' || query.loai === 'CHI') {
    andConditions.push({ loai: query.loai });
  }
  if (query.khoanMucId) {
    const id = String(query.khoanMucId).trim();
    if (!mongoose.Types.ObjectId.isValid(id)) throw new Error('Mã khoản mục lọc không hợp lệ.');
    andConditions.push({ khoanMucId: new mongoose.Types.ObjectId(id) });
  }
  if (query.nhom && NHOM_LOI_NHUAN[query.nhom]) {
    const danhMucIds = await DanhMucLoiNhuan.find({ nhom: query.nhom }).select('_id').lean();
    andConditions.push({ khoanMucId: { $in: danhMucIds.map(d => d._id) } });
  }
  const tuKhoa = String(query.q || '').trim().slice(0, 100);
  if (tuKhoa) {
    const regex = new RegExp(escapeRegex(tuKhoa), 'i');
    andConditions.push({
      $or: [
        { dienGiai: regex },
        { doiTuong: regex },
        { soChungTu: regex },
        { ghiChu: regex },
        { maKhoanMuc: regex }
      ]
    });
  }
  return andConditions.length ? { $and: andConditions } : {};
}

async function layThang12NamTruoc(namTruoc, danhMuc, cauHinh) {
  if (namTruoc < 2000) return null;
  const [erpNamTruoc, gdNamTruoc] = await Promise.all([
    tongHopErpTheoNam(namTruoc),
    tongHopGiaoDichTheoNam(namTruoc)
  ]);
  const baoCaoNamTruoc = tinhMaTranLoiNhuan({
    nam: namTruoc,
    thang: 12,
    danhMuc,
    tongHopGiaoDich: gdNamTruoc,
    thamKhaoErp: erpNamTruoc,
    cauHinh
  });
  return baoCaoNamTruoc.tongHopThang.hienTai;
}

router.get('/bao-cao', yeuCauQuyenLoiNhuan('view'), async (req, res) => {
  try {
    const hienTaiVn = ngayHienTaiVietNam();
    const namHienTai = hienTaiVn.getUTCFullYear();
    const thangHienTai = hienTaiVn.getUTCMonth() + 1;

    const nam = req.query.nam === undefined ? namHienTai : docSoNguyen(req.query.nam, 2000, 2100);
    if (Number.isNaN(nam)) {
      return res.status(400).json({ success: false, message: 'Năm báo cáo không hợp lệ (2000 - 2100).' });
    }
    const thangMacDinh = nam === namHienTai ? thangHienTai : 12;
    const thang = req.query.thang === undefined ? thangMacDinh : docSoNguyen(req.query.thang, 1, 12);
    if (Number.isNaN(thang)) {
      return res.status(400).json({ success: false, message: 'Tháng báo cáo không hợp lệ (1 - 12).' });
    }

    await damBaoDanhMucMacDinh();
    const [danhMuc, cauHinh, thamKhaoErp, tongHopGiaoDich] = await Promise.all([
      DanhMucLoiNhuan.find().sort({ thuTu: 1, _id: 1 }).limit(GIOI_HAN_DANH_MUC).lean(),
      layCauHinhLoiNhuan(),
      tongHopErpTheoNam(nam),
      tongHopGiaoDichTheoNam(nam)
    ]);

    const thamKhaoThangTruocNamTruoc = thang === 1
      ? await layThang12NamTruoc(nam - 1, danhMuc, cauHinh)
      : null;

    const baoCao = tinhMaTranLoiNhuan({
      nam,
      thang,
      danhMuc,
      tongHopGiaoDich,
      thamKhaoErp,
      cauHinh,
      thamKhaoThangTruocNamTruoc
    });

    return res.json({ success: true, data: baoCao });
  } catch (error) {
    console.error('Lỗi tải báo cáo lợi nhuận công ty:', error);
    return res.status(500).json({ success: false, message: 'Không thể tổng hợp báo cáo lợi nhuận công ty.' });
  }
});

router.get('/giao-dich', yeuCauQuyenLoiNhuan('view'), async (req, res) => {
  try {
    const trang = req.query.page === undefined ? 1 : docSoNguyen(req.query.page, 1, SO_TRANG_TOI_DA);
    if (Number.isNaN(trang)) {
      return res.status(400).json({ success: false, message: 'Số trang không hợp lệ.' });
    }
    const gioiHanRaw = req.query.limit === undefined ? GIOI_HAN_MAC_DINH : docSoNguyen(req.query.limit, 1, GIOI_HAN_TOI_DA);
    if (Number.isNaN(gioiHanRaw)) {
      return res.status(400).json({ success: false, message: 'Số bản ghi mỗi trang không hợp lệ.' });
    }
    const gioiHan = Math.min(gioiHanRaw, GIOI_HAN_TOI_DA);

    let filter;
    try {
      filter = await taoBoLocGiaoDich(req.query);
    } catch (err) {
      return res.status(400).json({ success: false, message: err.message });
    }

    const [items, thongKe] = await Promise.all([
      GiaoDichLoiNhuan.find(filter)
        .populate('khoanMucId', 'ma maChiTieu ten nhom loai laCoDinh')
        .sort({ ngayPhatSinh: -1, _id: -1 })
        .skip((trang - 1) * gioiHan)
        .limit(gioiHan)
        .lean(),
      GiaoDichLoiNhuan.aggregate([
        { $match: filter },
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            tongThu: { $sum: { $cond: [{ $eq: ['$loai', 'THU'] }, '$soTien', 0] } },
            tongChi: { $sum: { $cond: [{ $eq: ['$loai', 'CHI'] }, '$soTien', 0] } }
          }
        }
      ]).option({ maxTimeMS: 15000 })
    ]);

    const tongKet = thongKe[0] || { total: 0, tongThu: 0, tongChi: 0 };
    const total = Number(tongKet.total || 0);
    const totalPages = Math.max(1, Math.ceil(total / gioiHan));

    return res.json({
      success: true,
      data: {
        items,
        page: trang,
        limit: gioiHan,
        total,
        totalPages,
        hasMore: trang * gioiHan < total,
        tongThu: Number(tongKet.tongThu || 0),
        tongChi: Number(tongKet.tongChi || 0)
      }
    });
  } catch (error) {
    console.error('Lỗi tải sổ giao dịch lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải sổ chi tiết thu chi.' });
  }
});

router.post('/giao-dich', yeuCauQuyenLoiNhuan('create'), async (req, res) => {
  try {
    const ketQua = await kiemTraDuLieuGiaoDich(req.body);
    if (ketQua.loi) return res.status(400).json({ success: false, message: ketQua.loi });

    const nguoiThucHien = req.auth?.username || '';
    const banGhi = await GiaoDichLoiNhuan.create({
      ...ketQua.duLieu,
      nguoiTao: nguoiThucHien,
      nguoiCapNhat: nguoiThucHien
    });
    const populated = await GiaoDichLoiNhuan.findById(banGhi._id)
      .populate('khoanMucId', 'ma maChiTieu ten nhom loai laCoDinh')
      .lean();

    return res.status(201).json({ success: true, data: populated });
  } catch (error) {
    console.error('Lỗi tạo giao dịch lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu khoản thu/chi.' });
  }
});

router.put('/giao-dich/:id', yeuCauQuyenLoiNhuan('edit'), async (req, res) => {
  try {
    const banGhi = await GiaoDichLoiNhuan.findById(req.params.id);
    if (!banGhi) return res.status(404).json({ success: false, message: 'Không tìm thấy khoản thu/chi.' });

    const ketQua = await kiemTraDuLieuGiaoDich(req.body);
    if (ketQua.loi) return res.status(400).json({ success: false, message: ketQua.loi });

    Object.assign(banGhi, ketQua.duLieu, { nguoiCapNhat: req.auth?.username || '' });
    await banGhi.save();

    const populated = await GiaoDichLoiNhuan.findById(banGhi._id)
      .populate('khoanMucId', 'ma maChiTieu ten nhom loai laCoDinh')
      .lean();

    return res.json({ success: true, data: populated });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Mã giao dịch không hợp lệ.' });
    }
    console.error('Lỗi cập nhật giao dịch lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể cập nhật khoản thu/chi.' });
  }
});

router.delete('/giao-dich/:id', yeuCauQuyenLoiNhuan('delete'), async (req, res) => {
  try {
    const banGhi = await GiaoDichLoiNhuan.findById(req.params.id);
    if (!banGhi) return res.status(404).json({ success: false, message: 'Không tìm thấy khoản thu/chi.' });
    await banGhi.deleteOne();
    return res.json({ success: true });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Mã giao dịch không hợp lệ.' });
    }
    return res.status(500).json({ success: false, message: 'Không thể xóa khoản thu/chi.' });
  }
});

router.post('/sao-chep-co-dinh', yeuCauQuyenLoiNhuan('create'), async (req, res) => {
  try {
    const denNam = docSoNguyen(req.body?.denNam, 2000, 2100);
    const denThang = docSoNguyen(req.body?.denThang, 1, 12);
    if (Number.isNaN(denNam) || Number.isNaN(denThang)) {
      return res.status(400).json({ success: false, message: 'Kỳ đích (tháng/năm) không hợp lệ.' });
    }

    const macDinhNguon = kyHieuKyTruoc(denNam, denThang);
    const tuNam = docSoNguyen(req.body?.tuNam ?? macDinhNguon.nam, 2000, 2100);
    const tuThang = docSoNguyen(req.body?.tuThang ?? macDinhNguon.thang, 1, 12);
    if (Number.isNaN(tuNam) || Number.isNaN(tuThang)) {
      return res.status(400).json({ success: false, message: 'Kỳ nguồn (tháng/năm) không hợp lệ.' });
    }
    if (tuNam === denNam && tuThang === denThang) {
      return res.status(400).json({ success: false, message: 'Kỳ nguồn và kỳ đích không được trùng nhau.' });
    }

    const xemTruoc = Boolean(req.body?.xemTruoc);
    const danhMucCoDinh = await DanhMucLoiNhuan.find({ laCoDinh: true }).select('_id ten nhom ma').lean();
    const idCoDinh = danhMucCoDinh.map(item => item._id);

    if (!idCoDinh.length) {
      return res.json({ success: true, data: { items: [], daSaoChep: 0 } });
    }

    const [giaoDichNguon, giaoDichDich] = await Promise.all([
      GiaoDichLoiNhuan.find({ nam: tuNam, thang: tuThang, khoanMucId: { $in: idCoDinh } })
        .populate('khoanMucId', 'ma ten nhom loai')
        .sort({ ngayPhatSinh: 1, _id: 1 })
        .limit(200)
        .lean(),
      GiaoDichLoiNhuan.find({ nam: denNam, thang: denThang, khoanMucId: { $in: idCoDinh } })
        .select('khoanMucId')
        .limit(500)
        .lean()
    ]);

    const daTonTaiSet = new Set(giaoDichDich.map(item => String(item.khoanMucId)));
    const danhSachXemTruoc = giaoDichNguon.map(gd => ({
      _id: String(gd._id),
      khoanMucId: String(gd.khoanMucId?._id || gd.khoanMucId),
      tenKhoanMuc: gd.khoanMucId?.ten || gd.maKhoanMuc,
      loai: gd.loai,
      soTien: gd.soTien,
      dienGiai: thayKyTrongDienGiai(gd.dienGiai, tuNam, tuThang, denNam, denThang),
      doiTuong: gd.doiTuong || '',
      hinhThucThanhToan: gd.hinhThucThanhToan || 'CHUYEN_KHOAN',
      ngayDich: tinhNgayDichSaoChep(gd.ngayPhatSinh, denNam, denThang).toISOString().slice(0, 10),
      daTonTaiKyDich: daTonTaiSet.has(String(gd.khoanMucId?._id || gd.khoanMucId))
    }));

    if (xemTruoc) {
      return res.json({
        success: true,
        data: {
          tuKy: { nam: tuNam, thang: tuThang },
          denKy: { nam: denNam, thang: denThang },
          items: danhSachXemTruoc
        }
      });
    }

    const chonIds = Array.isArray(req.body?.chonIds) ? new Set(req.body.chonIds.map(String)) : null;
    const danhSachSaoChep = chonIds
      ? giaoDichNguon.filter(gd => chonIds.has(String(gd._id)))
      : giaoDichNguon;

    if (!danhSachSaoChep.length) {
      return res.status(400).json({ success: false, message: 'Không có khoản chi phí cố định nào được chọn để sao chép.' });
    }

    const nguoiThucHien = req.auth?.username || '';
    const banGhiMoi = danhSachSaoChep.map(gd => ({
      khoanMucId: gd.khoanMucId?._id || gd.khoanMucId,
      maKhoanMuc: gd.maKhoanMuc,
      loai: gd.loai,
      nam: denNam,
      thang: denThang,
      ngayPhatSinh: tinhNgayDichSaoChep(gd.ngayPhatSinh, denNam, denThang),
      soTien: gd.soTien,
      dienGiai: thayKyTrongDienGiai(gd.dienGiai, tuNam, tuThang, denNam, denThang),
      doiTuong: gd.doiTuong || '',
      hinhThucThanhToan: gd.hinhThucThanhToan || 'CHUYEN_KHOAN',
      soChungTu: '',
      ghiChu: gd.ghiChu ? `${gd.ghiChu} (Sao chép từ T${tuThang}/${tuNam})` : `Sao chép từ T${tuThang}/${tuNam}`,
      nguoiTao: nguoiThucHien,
      nguoiCapNhat: nguoiThucHien
    }));

    await GiaoDichLoiNhuan.insertMany(banGhiMoi);
    return res.json({
      success: true,
      data: { daSaoChep: banGhiMoi.length, tuKy: { nam: tuNam, thang: tuThang }, denKy: { nam: denNam, thang: denThang } }
    });
  } catch (error) {
    console.error('Lỗi sao chép chi phí cố định:', error);
    return res.status(500).json({ success: false, message: 'Không thể sao chép chi phí cố định.' });
  }
});

router.get('/danh-muc', yeuCauQuyenLoiNhuan('view'), async (req, res) => {
  try {
    await damBaoDanhMucMacDinh();
    const [danhMuc, demGiaoDich] = await Promise.all([
      DanhMucLoiNhuan.find().sort({ thuTu: 1, _id: 1 }).limit(GIOI_HAN_DANH_MUC).lean(),
      GiaoDichLoiNhuan.aggregate([
        { $group: { _id: '$khoanMucId', soGiaoDich: { $sum: 1 } } }
      ]).option({ maxTimeMS: 15000 })
    ]);
    const banDoDem = new Map(demGiaoDich.map(item => [String(item._id), Number(item.soGiaoDich || 0)]));
    const items = danhMuc.map(muc => ({
      ...muc,
      soGiaoDich: banDoDem.get(String(muc._id)) || 0
    }));
    return res.json({ success: true, data: items });
  } catch (error) {
    console.error('Lỗi tải danh mục lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể tải danh mục khoản mục.' });
  }
});

router.post('/danh-muc', yeuCauQuyenLoiNhuan('create'), async (req, res) => {
  try {
    await damBaoDanhMucMacDinh();
    const tongDanhMuc = await DanhMucLoiNhuan.countDocuments();
    if (tongDanhMuc >= GIOI_HAN_DANH_MUC) {
      return res.status(400).json({ success: false, message: `Danh mục tối đa ${GIOI_HAN_DANH_MUC} khoản mục.` });
    }

    const ten = String(req.body?.ten || '').trim().replace(/\s+/g, ' ');
    if (!ten) return res.status(400).json({ success: false, message: 'Vui lòng nhập tên khoản mục.' });
    if (ten.length > 120) return res.status(400).json({ success: false, message: 'Tên khoản mục tối đa 120 ký tự.' });

    const nhom = String(req.body?.nhom || '').trim();
    const thongTinNhom = NHOM_LOI_NHUAN[nhom];
    if (!thongTinNhom) return res.status(400).json({ success: false, message: 'Nhóm kế toán không hợp lệ.' });

    const loai = thongTinNhom.loai;
    const maChiTieu = String(req.body?.maChiTieu || '').trim().slice(0, 20);
    const thuTu = Number.isFinite(Number(req.body?.thuTu)) ? Number(req.body.thuTu) : 100;
    const moTa = String(req.body?.moTa || '').trim().slice(0, 300);
    const laCoDinh = Boolean(req.body?.laCoDinh);

    let ma = chuanHoaMaKhongDau(req.body?.ma || ten);
    const tonTai = await DanhMucLoiNhuan.exists({ ma });
    if (tonTai) {
      let hauTo = 2;
      while (await DanhMucLoiNhuan.exists({ ma: `${ma.slice(0, 34)}_${hauTo}` })) {
        hauTo += 1;
      }
      ma = `${ma.slice(0, 34)}_${hauTo}`;
    }

    const item = await DanhMucLoiNhuan.create({
      ma,
      maChiTieu,
      ten,
      loai,
      nhom,
      laCoDinh,
      laHeThong: false,
      nguonTuDong: 'NHAP_TAY',
      thuTu,
      moTa,
      dangHoatDong: true,
      nguoiCapNhat: req.auth?.username || ''
    });

    return res.status(201).json({ success: true, data: item });
  } catch (error) {
    console.error('Lỗi thêm danh mục lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể thêm khoản mục mới.' });
  }
});

router.put('/danh-muc/:id', yeuCauQuyenLoiNhuan('edit'), async (req, res) => {
  try {
    const item = await DanhMucLoiNhuan.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Không tìm thấy khoản mục.' });

    const ten = String(req.body?.ten ?? item.ten).trim().replace(/\s+/g, ' ');
    if (!ten) return res.status(400).json({ success: false, message: 'Tên khoản mục không được để trống.' });
    if (ten.length > 120) return res.status(400).json({ success: false, message: 'Tên khoản mục tối đa 120 ký tự.' });

    if (req.body?.nhom !== undefined && req.body.nhom !== item.nhom) {
      if (item.laHeThong) {
        return res.status(400).json({ success: false, message: 'Không thể đổi nhóm của khoản mục hệ thống ERP.' });
      }
      const nhomMoi = NHOM_LOI_NHUAN[req.body.nhom];
      if (!nhomMoi) return res.status(400).json({ success: false, message: 'Nhóm kế toán không hợp lệ.' });
      if (nhomMoi.loai !== item.loai) {
        return res.status(400).json({ success: false, message: 'Không thể chuyển khoản mục giữa nhóm Thu và nhóm Chi.' });
      }
      item.nhom = req.body.nhom;
    }

    item.ten = ten;
    if (req.body?.maChiTieu !== undefined) item.maChiTieu = String(req.body.maChiTieu || '').trim().slice(0, 20);
    if (req.body?.laCoDinh !== undefined && !item.laHeThong) item.laCoDinh = Boolean(req.body.laCoDinh);
    if (req.body?.thuTu !== undefined && Number.isFinite(Number(req.body.thuTu))) item.thuTu = Number(req.body.thuTu);
    if (req.body?.moTa !== undefined) item.moTa = String(req.body.moTa || '').trim().slice(0, 300);
    if (req.body?.dangHoatDong !== undefined && !item.laHeThong) item.dangHoatDong = Boolean(req.body.dangHoatDong);
    item.nguoiCapNhat = req.auth?.username || '';

    await item.save();
    return res.json({ success: true, data: item });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Mã khoản mục không hợp lệ.' });
    }
    return res.status(500).json({ success: false, message: 'Không thể cập nhật khoản mục.' });
  }
});

router.delete('/danh-muc/:id', yeuCauQuyenLoiNhuan('delete'), async (req, res) => {
  try {
    const item = await DanhMucLoiNhuan.findById(req.params.id);
    if (!item) return res.status(404).json({ success: false, message: 'Không tìm thấy khoản mục.' });
    if (item.laHeThong) {
      return res.status(400).json({ success: false, message: 'Không thể xóa khoản mục hệ thống ERP.' });
    }
    const daPhatSinh = await GiaoDichLoiNhuan.exists({ khoanMucId: item._id });
    if (daPhatSinh) {
      return res.status(409).json({
        success: false,
        message: 'Khoản mục này đã có phát sinh thu/chi. Vui lòng tắt trạng thái hoạt động (Ẩn) thay vì xóa để bảo toàn lịch sử kế toán.'
      });
    }
    await item.deleteOne();
    return res.json({ success: true });
  } catch (error) {
    if (error.name === 'CastError') {
      return res.status(400).json({ success: false, message: 'Mã khoản mục không hợp lệ.' });
    }
    return res.status(500).json({ success: false, message: 'Không thể xóa khoản mục.' });
  }
});

router.put('/cau-hinh', yeuCauQuyenLoiNhuan('configure'), async (req, res) => {
  try {
    const tuDongThucThuDonHang = req.body?.tuDongThucThuDonHang !== false;
    const nguonChiPhiNcc = String(req.body?.nguonChiPhiNcc || '').trim();
    if (!['GIA_VON_DON_HANG', 'THUC_CHI_NCC', 'NHAP_TAY'].includes(nguonChiPhiNcc)) {
      return res.status(400).json({ success: false, message: 'Nguồn chi phí NCC không hợp lệ.' });
    }

    const cauHinh = await CauHinhLoiNhuan.findOneAndUpdate(
      { khoa: 'mac-dinh' },
      {
        $set: {
          khoa: 'mac-dinh',
          tuDongThucThuDonHang,
          nguonChiPhiNcc,
          nguoiCapNhat: req.auth?.username || ''
        }
      },
      { upsert: true, new: true }
    ).lean();

    return res.json({ success: true, data: cauHinh });
  } catch (error) {
    console.error('Lỗi lưu cấu hình lợi nhuận:', error);
    return res.status(500).json({ success: false, message: 'Không thể lưu cấu hình nguồn dữ liệu.' });
  }
});

router.get('/export', yeuCauQuyenLoiNhuan('export'), async (req, res) => {
  try {
    const hienTaiVn = ngayHienTaiVietNam();
    const nam = req.query.nam === undefined ? hienTaiVn.getUTCFullYear() : docSoNguyen(req.query.nam, 2000, 2100);
    if (Number.isNaN(nam)) {
      return res.status(400).json({ success: false, message: 'Năm xuất báo cáo không hợp lệ.' });
    }
    const thang = req.query.thang && req.query.thang !== 'ALL'
      ? docSoNguyen(req.query.thang, 1, 12)
      : 12;
    if (Number.isNaN(thang)) {
      return res.status(400).json({ success: false, message: 'Tháng xuất báo cáo không hợp lệ.' });
    }

    await damBaoDanhMucMacDinh();
    const [danhMuc, cauHinh, thamKhaoErp, tongHopGiaoDich] = await Promise.all([
      DanhMucLoiNhuan.find().sort({ thuTu: 1, _id: 1 }).limit(GIOI_HAN_DANH_MUC).lean(),
      layCauHinhLoiNhuan(),
      tongHopErpTheoNam(nam),
      tongHopGiaoDichTheoNam(nam)
    ]);

    const baoCao = tinhMaTranLoiNhuan({
      nam,
      thang,
      danhMuc,
      tongHopGiaoDich,
      thamKhaoErp,
      cauHinh
    });

    const filterGiaoDich = { nam };
    if (req.query.chiThang === '1' && req.query.thang && req.query.thang !== 'ALL') {
      filterGiaoDich.thang = thang;
    }

    const giaoDich = [];
    const cursor = GiaoDichLoiNhuan.find(filterGiaoDich)
      .populate('khoanMucId', 'ma ten nhom loai')
      .sort({ ngayPhatSinh: -1, _id: -1 })
      .limit(GIOI_HAN_XUAT_EXCEL)
      .lean()
      .cursor();
    for await (const doc of cursor) {
      giaoDich.push(doc);
    }

    const workbook = await taoWorkbookExcelLoiNhuan({ baoCao, giaoDich });
    const buffer = await workbook.xlsx.writeBuffer();
    const tenFile = `Bao_cao_Loi_Nhuan_Cong_Ty_${nam}.xlsx`;

    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${tenFile}"`);
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('Lỗi xuất Excel lợi nhuận công ty:', error);
    return res.status(500).json({ success: false, message: 'Không thể xuất file Excel báo cáo lợi nhuận.' });
  }
});

module.exports = router;
