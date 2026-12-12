const express = require('express');
const mongoose = require('mongoose');
const MauDoiSoatNcc = require('../models/MauDoiSoatNcc');
const PhienDoiSoatNcc = require('../models/PhienDoiSoatNcc');
const DonChuyenKyNcc = require('../models/DonChuyenKyNcc');
const { dieuKienDonCoSanPhamKichHoat, taoCacBuocDongNcc } = require('../services/tongHopNccNhieuSanPham');
const { tinhTongChiTiet } = require('../services/chiTietDonHang');
const { ghiSauCapNhat } = require('../services/nhatKyCongCu');
const {
  PHAN_MUC_BO_QUA_MAC_DINH,
  TRANG_THAI_XU_LY_HOP_LE,
  chuanHoaChuoi,
  chuanHoaMst,
  xemTruocFile,
  trichXuatDongNcc,
  chayDoiSoat,
  tinhTongHopPhien,
  xuatExcelDoiSoat
} = require('../services/doiSoatNcc');

const MA_CONG_CU = 'doi-soat-ncc';
const COT_TIEN_HOP_LE = new Set(['supplierCost', 'totalAmount', 'chiPhiCongTy']);
const NHOM_HOP_LE = new Set(['khop_dung', 'lech_tien', 'thieu_gsdata', 'du_gsdata']);
const GIOI_HAN_MAC_DINH = 50;
const GIOI_HAN_TOI_DA = 100;

function escapeRegex(text) {
  return String(text || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function kiemTraNgayIso(val) {
  const str = String(val || '').trim();
  if (!str) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  const d = new Date(`${str}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === str ? str : null;
}

function kiemTraKy(val) {
  const str = String(val || '').trim();
  if (!str) return '';
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(str) ? str : null;
}

function tinhThangSau(ky) {
  const hopLe = kiemTraKy(ky);
  if (!hopLe) {
    const now = new Date();
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  const [y, m] = hopLe.split('-').map(Number);
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function taoBoLocKyTuDoiSoat({ kyDoiSoat, tuNgay, denNgay }) {
  if (kyDoiSoat) {
    const [nam, thang] = kyDoiSoat.split('-');
    return { year: nam, month: String(Number(thang)) };
  }
  return {
    year: 'ALL',
    month: 'ALL',
    fromDate: tuNgay || '',
    toDate: denNgay || ''
  };
}

function taoKhoangGoiYNgay({ kyDoiSoat, tuNgay, denNgay }) {
  if (kyDoiSoat) {
    const [y, m] = kyDoiSoat.split('-').map(Number);
    return {
      gte: new Date(Date.UTC(y, m - 2, 1)),
      lt: new Date(Date.UTC(y, m + 1, 1))
    };
  }
  const start = tuNgay ? new Date(`${tuNgay}T00:00:00.000Z`) : new Date(Date.now() - 45 * 86400000);
  const end = denNgay ? new Date(`${denNgay}T23:59:59.999Z`) : new Date();
  return {
    gte: new Date(start.getTime() - 35 * 86400000),
    lt: new Date(end.getTime() + 35 * 86400000)
  };
}

function laQuocAnCheck(val) {
  return val === true || String(val || '').trim().toUpperCase() === 'TRUE';
}

function anhXaDongHeThong(doc) {
  const mstRaw = String(doc.MST ?? '').trim();
  return {
    orderId: String(doc._id || ''),
    maDong: String(doc.dongNcc?.maDong || ''),
    maDonHang: String(doc['Mã Đơn Hàng'] || ''),
    mst: mstRaw,
    mstChuan: chuanHoaMst(mstRaw),
    tenCongTy: String(doc['Tên Công Ty '] || doc['Tên Khách Hàng'] || ''),
    goiSanPham: String(doc['Gói '] || doc['Gói'] || ''),
    hinhThuc: String(doc['Hình Thức'] || ''),
    ngayDangKy: String(doc['Ngày Đăng Ký'] || ''),
    tinhTrang: String(doc['TÌNH TRẠNG'] || ''),
    quocAnCheck: laQuocAnCheck(doc['Quốc An Check']),
    supplierCost: Math.round(Number(doc.supplierCost || 0)),
    tokenHold: Math.round(Number(doc.tokenHold || 0)),
    totalAmount: Math.round(Number(doc.totalAmount || 0)),
    chiPhiCongTy: Math.round(Number(doc.chiPhiCongTy || 0)),
    soTienSoSanh: 0,
    tuKyTruoc: Boolean(doc.tuKyTruoc)
  };
}

function taoMaPhien() {
  const now = new Date();
  const yyyymm = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `DS-${yyyymm}-${rand}`;
}

function taoDanhSachMstTruyVan(mstSet) {
  const giaTri = new Set();
  mstSet.forEach(mst => {
    const chuan = chuanHoaMst(mst);
    if (!chuan) return;
    giaTri.add(chuan);
    const khongSo0 = chuan.replace(/^0+/, '');
    if (khongSo0) {
      giaTri.add(khongSo0);
      if (/^\d+$/.test(khongSo0)) giaTri.add(Number(khongSo0));
    }
  });
  return [...giaTri];
}

module.exports = function taoRouterDoiSoatNcc(deps) {
  const {
    DonHang,
    SupplierPayment,
    buildOrderFilter,
    hoTroNhieuSanPham,
    layDonGiaPhiTokenIca,
    taoBieuThucTokenTamGiu,
    orderMoneyExpression,
    writeOrderAudit
  } = deps;

  const router = express.Router();

  async function layDongHeThongNcc({ ncc, kyDoiSoat, tuNgay, denNgay }) {
    const boLocKy = taoBoLocKyTuDoiSoat({ kyDoiSoat, tuNgay, denNgay });
    const filter = buildOrderFilter({ ...boLocKy, q: '', search: '', ncc: '' }, { activatedOnly: !hoTroNhieuSanPham });
    const nccRx = new RegExp(`^\\s*${escapeRegex(ncc)}\\s*$`, 'i');
    if (hoTroNhieuSanPham) {
      filter.$and = [...(filter.$and || []), dieuKienDonCoSanPhamKichHoat()];
    } else {
      filter.NCC = nccRx;
    }

    const donGiaTokenIca = await layDonGiaPhiTokenIca(boLocKy);
    const directCostExpression = {
      $convert: {
        input: {
          $replaceAll: {
            input: {
              $toString: {
                $ifNull: ['$THỰC CÔNG NỢ CTY', { $ifNull: ['$THỰC CÔNG NỢ CÔNG TY', '$Thực Đóng Công Ty'] }]
              }
            },
            find: ',',
            replacement: ''
          }
        },
        to: 'double',
        onError: 0,
        onNull: 0
      }
    };
    const isNewRegistrationExpression = {
      $regexMatch: { input: { $toString: { $ifNull: ['$Hình Thức', ''] } }, regex: 'đăng ký mới', options: 'i' }
    };
    const supplierNameExpression = {
      $replaceAll: {
        input: { $toUpper: { $trim: { input: { $toString: { $ifNull: ['$NCC', ''] } } } } },
        find: ' ',
        replacement: ''
      }
    };
    const tokenHoldExpression = taoBieuThucTokenTamGiu(isNewRegistrationExpression, supplierNameExpression, donGiaTokenIca);
    const chiPhiCongTyExpression = orderMoneyExpression('Thực Đóng Công Ty');

    const pipeline = [
      { $match: filter },
      ...(hoTroNhieuSanPham
        ? [
            ...taoCacBuocDongNcc(directCostExpression, orderMoneyExpression('Thành Tiền')),
            { $match: { NCC: nccRx } },
            {
              $addFields: {
                tokenHold: { $multiply: [tokenHoldExpression, '$dongNcc.soLuong'] },
                chiPhiCongTy: {
                  $cond: [
                    '$laDonNhieuSanPham',
                    { $ifNull: ['$dongNcc.chiPhiCongTy', 0] },
                    chiPhiCongTyExpression
                  ]
                }
              }
            }
          ]
        : [
            {
              $addFields: {
                supplierCost: directCostExpression,
                tokenHold: tokenHoldExpression,
                chiPhiCongTy: chiPhiCongTyExpression
              }
            }
          ]),
      {
        $addFields: {
          totalAmount: { $subtract: ['$supplierCost', '$tokenHold'] }
        }
      },
      {
        $project: {
          _id: 1,
          'Mã Đơn Hàng': 1,
          MST: 1,
          'Tên Công Ty ': 1,
          'Tên Khách Hàng': 1,
          'Gói ': 1,
          'Gói': 1,
          'Hình Thức': 1,
          'Ngày Đăng Ký': 1,
          'TÌNH TRẠNG': 1,
          'Quốc An Check': 1,
          'dongNcc.maDong': 1,
          supplierCost: 1,
          tokenHold: 1,
          totalAmount: 1,
          chiPhiCongTy: 1
        }
      }
    ];

    const docs = await DonHang.aggregate(pipeline).option({ maxTimeMS: 20000 });
    const danhSach = docs.map(anhXaDongHeThong);

    // Kéo thêm các đơn đã bấm Chuyển tháng sau ở kỳ trước sang kỳ này (nếu chưa trùng trong kỳ)
    if (kyDoiSoat) {
      const daCo = new Set(danhSach.map(item => `${item.orderId}|${item.maDong}`));
      const chuyenKyDocs = await DonChuyenKyNcc.find({
        ncc: nccRx,
        kyDich: kyDoiSoat,
        trangThai: 'cho_doi_soat'
      }).lean();

      const canTruyVanIds = [];
      chuyenKyDocs.forEach(item => {
        const key = `${String(item.orderId)}|${String(item.maDong || '')}`;
        if (!daCo.has(key) && mongoose.isValidObjectId(item.orderId)) {
          canTruyVanIds.push(item.orderId);
        }
      });

      if (canTruyVanIds.length) {
        const donBoSung = await DonHang.find({ _id: { $in: canTruyVanIds }, archivedAt: null })
          .select('Mã Đơn Hàng MST Tên Công Ty  Tên Khách Hàng Gói  Gói Hình Thức Ngày Đăng Ký TÌNH TRẠNG Quốc An Check THỰC CÔNG NỢ CTY Thực Đóng Công Ty NCC chiTietSanPham')
          .lean();
        const mapDon = new Map(donBoSung.map(d => [String(d._id), d]));

        chuyenKyDocs.forEach(item => {
          const orderIdStr = String(item.orderId);
          const maDongStr = String(item.maDong || '');
          const key = `${orderIdStr}|${maDongStr}`;
          if (daCo.has(key)) return;
          const don = mapDon.get(orderIdStr);
          if (!don) return;

          let goi = don['Gói '] || don['Gói'] || item.goiSanPham || '';
          let hinhThuc = don['Hình Thức'] || '';
          let supplierCost = Number(don['THỰC CÔNG NỢ CTY'] ?? don['Thực Đóng Công Ty'] ?? item.soTienHeThong ?? 0) || 0;
          let chiPhiCongTy = Number(don['Thực Đóng Công Ty'] ?? supplierCost) || 0;

          if (Array.isArray(don.chiTietSanPham) && maDongStr) {
            const sub = don.chiTietSanPham.find(s => String(s.maDong || '') === maDongStr);
            if (sub) {
              goi = sub.tenSanPham || goi;
              hinhThuc = sub.hinhThuc || hinhThuc;
              const sl = Number(sub.soLuong || 1);
              supplierCost = Math.round(Number(sub.giaNoNcc || 0) * sl);
              chiPhiCongTy = Math.round(Number(sub.giaDongCongTy || 0) * sl);
            }
          }

          daCo.add(key);
          danhSach.push({
            orderId: orderIdStr,
            maDong: maDongStr,
            maDonHang: String(don['Mã Đơn Hàng'] || item.maDonHang || ''),
            mst: String(don.MST ?? item.mst ?? ''),
            mstChuan: chuanHoaMst(don.MST ?? item.mst ?? ''),
            tenCongTy: String(don['Tên Công Ty '] || don['Tên Khách Hàng'] || item.tenCongTy || ''),
            goiSanPham: String(goi),
            hinhThuc: String(hinhThuc),
            ngayDangKy: String(don['Ngày Đăng Ký'] || ''),
            tinhTrang: String(don['TÌNH TRẠNG'] || ''),
            quocAnCheck: laQuocAnCheck(don['Quốc An Check']),
            supplierCost: Math.round(supplierCost),
            tokenHold: 0,
            totalAmount: Math.round(supplierCost),
            chiPhiCongTy: Math.round(chiPhiCongTy),
            soTienSoSanh: 0,
            tuKyTruoc: true
          });
        });
      }
    }

    return danhSach;
  }

  async function timGoiYChoMst({ dongNccList, ncc, kyDoiSoat, tuNgay, denNgay, daCoOrderIds }) {
    const goiYTheoMst = new Map();
    const mstValues = taoDanhSachMstTruyVan(new Set(dongNccList.map(d => d.mstChuan).filter(Boolean)));
    if (!mstValues.length) return goiYTheoMst;

    const khoang = taoKhoangGoiYNgay({ kyDoiSoat, tuNgay, denNgay });
    const docs = await DonHang.find({
      archivedAt: null,
      MST: { $in: mstValues },
      $or: [
        { registeredAtDate: { $gte: khoang.gte, $lt: khoang.lt } },
        { registeredAtDate: null }
      ]
    })
      .select('Mã Đơn Hàng MST NCC Gói  Ngày Đăng Ký TÌNH TRẠNG THỰC CÔNG NỢ CTY Thực Đóng Công Ty')
      .sort({ registeredAtDate: -1, _id: -1 })
      .limit(500)
      .lean();

    const nccChuan = chuanHoaChuoi(ncc);
    docs.forEach(doc => {
      const orderId = String(doc._id);
      if (daCoOrderIds.has(orderId)) return;
      const mstChuan = chuanHoaMst(doc.MST);
      if (!mstChuan) return;
      const tinhTrang = String(doc['TÌNH TRẠNG'] || '');
      const nccDon = String(doc.NCC || '');
      let lyDo = 'Lệch kỳ / khác tháng';
      if (chuanHoaChuoi(nccDon) !== nccChuan) {
        lyDo = `Đang gán NCC "${nccDon || 'Trống'}"`;
      } else if (/chưa\s+kích\s+hoạt|soạn|chờ|từ\s+chối|hủy/i.test(tinhTrang) || !/kích\s+hoạt|hoàn\s+(?:tất|thành)|đã\s+thanh\s+toán/i.test(tinhTrang)) {
        lyDo = `Trạng thái "${tinhTrang || 'Chưa rõ'}"`;
      }
      if (!goiYTheoMst.has(mstChuan)) goiYTheoMst.set(mstChuan, []);
      const list = goiYTheoMst.get(mstChuan);
      if (list.length < 3) {
        list.push({
          orderId,
          maDonHang: String(doc['Mã Đơn Hàng'] || ''),
          ncc: nccDon,
          goiSanPham: String(doc['Gói '] || ''),
          ngayDangKy: String(doc['Ngày Đăng Ký'] || ''),
          tinhTrang,
          soTien: Math.round(Number(doc['THỰC CÔNG NỢ CTY'] ?? doc['Thực Đóng Công Ty'] ?? 0) || 0),
          lyDo
        });
      }
    });

    return goiYTheoMst;
  }

  router.get('/ncc-options', async (req, res) => {
    try {
      const q = String(req.query.q || '').trim().slice(0, 100);
      const qNorm = chuanHoaChuoi(q);
      const [nccDonHang, nccChiTiet, cacMau] = await Promise.all([
        DonHang.distinct('NCC', { archivedAt: null, NCC: { $type: 'string', $ne: '' } }),
        hoTroNhieuSanPham
          ? DonHang.distinct('chiTietSanPham.ncc', { archivedAt: null, 'chiTietSanPham.ncc': { $type: 'string', $ne: '' } })
          : Promise.resolve([]),
        MauDoiSoatNcc.find({}).select('ncc cotTienHeThong updatedAt').lean()
      ]);

      const mauMap = new Map(cacMau.map(m => [String(m.ncc || '').trim(), m]));
      const tatCa = new Set();
      [...nccDonHang, ...nccChiTiet, ...cacMau.map(m => m.ncc)].forEach(val => {
        const clean = String(val || '').trim();
        if (clean) tatCa.add(clean);
      });

      const items = [...tatCa]
        .filter(ten => !qNorm || chuanHoaChuoi(ten).includes(qNorm))
        .sort((a, b) => a.localeCompare(b, 'vi'))
        .slice(0, 100)
        .map(ten => ({
          ncc: ten,
          daCoMau: mauMap.has(ten),
          cotTienHeThong: mauMap.get(ten)?.cotTienHeThong || 'supplierCost'
        }));

      res.json({ success: true, data: { items } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.get('/mau', async (req, res) => {
    try {
      const ncc = String(req.query.ncc || '').trim();
      if (!ncc) return res.status(400).json({ success: false, message: 'Thiếu tên nhà cung cấp.' });
      const mau = await MauDoiSoatNcc.findOne({ ncc }).lean();
      res.json({
        success: true,
        data: mau || {
          ncc,
          tenSheetMacDinh: '',
          dongTieuDe: 1,
          anhXaCot: { mst: '', tenCongTy: '', goiSanPham: '', hinhThuc: '', ngay: '', soTien: '', serialCts: '', ghiChu: '' },
          cotTienHeThong: 'supplierCost',
          saiSoChoPhep: 0,
          phanMucBoQua: [...PHAN_MUC_BO_QUA_MAC_DINH],
          quyDoiGoi: []
        }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.put('/mau', async (req, res) => {
    try {
      const ncc = String(req.body?.ncc || '').trim().slice(0, 160);
      if (!ncc) return res.status(400).json({ success: false, message: 'Vui lòng chọn nhà cung cấp.' });
      const dongTieuDe = Math.max(1, Math.min(50, Number.parseInt(req.body?.dongTieuDe, 10) || 1));
      const cotTienHeThong = COT_TIEN_HOP_LE.has(req.body?.cotTienHeThong) ? req.body.cotTienHeThong : 'supplierCost';
      const saiSoChoPhep = Math.max(0, Math.round(Number(req.body?.saiSoChoPhep || 0)) || 0);
      const rawMap = req.body?.anhXaCot || {};
      const anhXaCot = {
        mst: String(rawMap.mst || '').trim().slice(0, 120),
        tenCongTy: String(rawMap.tenCongTy || '').trim().slice(0, 120),
        goiSanPham: String(rawMap.goiSanPham || '').trim().slice(0, 120),
        hinhThuc: String(rawMap.hinhThuc || '').trim().slice(0, 120),
        ngay: String(rawMap.ngay || '').trim().slice(0, 120),
        soTien: String(rawMap.soTien || '').trim().slice(0, 120),
        serialCts: String(rawMap.serialCts || '').trim().slice(0, 120),
        ghiChu: String(rawMap.ghiChu || '').trim().slice(0, 120)
      };
      const phanMucBoQua = (Array.isArray(req.body?.phanMucBoQua) ? req.body.phanMucBoQua : PHAN_MUC_BO_QUA_MAC_DINH)
        .map(s => String(s || '').trim().slice(0, 140))
        .filter(Boolean)
        .slice(0, 50);
      const quyDoiGoi = (Array.isArray(req.body?.quyDoiGoi) ? req.body.quyDoiGoi : [])
        .map(item => ({
          tenGoiNcc: String(item?.tenGoiNcc || '').trim().slice(0, 200),
          tenGoiHeThong: String(item?.tenGoiHeThong || '').trim().slice(0, 200)
        }))
        .filter(item => item.tenGoiNcc && item.tenGoiHeThong)
        .slice(0, 300);

      const saved = await MauDoiSoatNcc.findOneAndUpdate(
        { ncc },
        {
          $set: {
            ncc,
            tenSheetMacDinh: String(req.body?.tenSheetMacDinh || '').trim().slice(0, 120),
            dongTieuDe,
            anhXaCot,
            cotTienHeThong,
            saiSoChoPhep,
            phanMucBoQua,
            quyDoiGoi,
            capNhatBoi: req.auth?.username || 'Hệ thống'
          }
        },
        { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
      ).lean();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Mẫu NCC: ${ncc}`);
      res.json({ success: true, data: saved });
    } catch (error) {
      res.status(400).json({ success: false, message: error.message });
    }
  });

  router.post('/xem-truoc-file', async (req, res) => {
    try {
      const ncc = String(req.body?.ncc || '').trim();
      const mauNcc = ncc ? await MauDoiSoatNcc.findOne({ ncc }).select('phanMucBoQua').lean() : null;
      const phanMucBoQua = Array.isArray(req.body?.phanMucBoQua)
        ? req.body.phanMucBoQua
        : (mauNcc?.phanMucBoQua || PHAN_MUC_BO_QUA_MAC_DINH);
      const preview = await xemTruocFile({
        base64Data: req.body?.base64Data,
        fileName: req.body?.fileName,
        tenSheet: req.body?.tenSheet || '',
        dongTieuDe: req.body?.dongTieuDe || 1,
        tuDongDoTieuDe: Boolean(req.body?.tuDongDoTieuDe),
        phanMucBoQua
      });
      res.json({ success: true, data: preview });
    } catch (error) {
      res.status(400).json({ success: false, message: error.message });
    }
  });

  router.post('/chay', async (req, res) => {
    try {
      const ncc = String(req.body?.ncc || '').trim().slice(0, 160);
      if (!ncc) return res.status(400).json({ success: false, message: 'Vui lòng chọn nhà cung cấp.' });

      const kyDoiSoat = kiemTraKy(req.body?.kyDoiSoat);
      if (kyDoiSoat === null) return res.status(400).json({ success: false, message: 'Kỳ đối soát phải có định dạng YYYY-MM.' });
      const tuNgay = kiemTraNgayIso(req.body?.tuNgay);
      const denNgay = kiemTraNgayIso(req.body?.denNgay);
      if (tuNgay === null || denNgay === null) return res.status(400).json({ success: false, message: 'Ngày lọc đối soát không hợp lệ.' });
      if (tuNgay && denNgay && tuNgay > denNgay) return res.status(400).json({ success: false, message: 'Từ ngày phải trước hoặc bằng đến ngày.' });
      if (!kyDoiSoat && !tuNgay && !denNgay) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn kỳ (tháng/năm) hoặc khoảng ngày đối soát.' });
      }

      const cotTienHeThong = COT_TIEN_HOP_LE.has(req.body?.cotTienHeThong) ? req.body.cotTienHeThong : 'supplierCost';
      const saiSoChoPhep = Math.max(0, Math.round(Number(req.body?.saiSoChoPhep || 0)) || 0);
      const anhXaCot = req.body?.anhXaCot || {};
      const mauNcc = await MauDoiSoatNcc.findOne({ ncc }).lean();
      const phanMucChon = Array.isArray(req.body?.phanMucChon) ? req.body.phanMucChon : null;
      const phanMucBoQua = Array.isArray(req.body?.phanMucBoQua)
        ? req.body.phanMucBoQua
        : (mauNcc?.phanMucBoQua || PHAN_MUC_BO_QUA_MAC_DINH);

      const trichXuat = await trichXuatDongNcc({
        base64Data: req.body?.base64Data,
        fileName: req.body?.fileName,
        tenSheet: req.body?.tenSheet || '',
        dongTieuDe: req.body?.dongTieuDe || 1,
        anhXaCot,
        phanMucChon,
        phanMucBoQua
      });

      const quyDoiGoi = Array.isArray(req.body?.quyDoiGoi)
        ? req.body.quyDoiGoi
        : (mauNcc?.quyDoiGoi || []);

      const dongHeThongList = await layDongHeThongNcc({ ncc, kyDoiSoat, tuNgay, denNgay });
      const daCoOrderIds = new Set(dongHeThongList.map(d => d.orderId));
      const goiYTheoMst = await timGoiYChoMst({
        dongNccList: trichXuat.danhSach,
        ncc,
        kyDoiSoat,
        tuNgay,
        denNgay,
        daCoOrderIds
      });

      const ketQua = chayDoiSoat({
        dongNccList: trichXuat.danhSach,
        dongHeThongList,
        cotTienHeThong,
        saiSoChoPhep,
        quyDoiGoi,
        goiYTheoMst
      });

      const phien = await PhienDoiSoatNcc.create({
        maPhien: taoMaPhien(),
        ncc,
        kyDoiSoat,
        tuNgay,
        denNgay,
        cotTienHeThong,
        saiSoChoPhep,
        tenFileNcc: String(req.body?.fileName || '').trim().slice(0, 260),
        tenSheet: trichXuat.tenSheet,
        dongTieuDe: trichXuat.dongTieuDe,
        anhXaCot,
        phanMucDaChon: trichXuat.phanMucDaChon,
        thongKePhanMucBoQua: trichXuat.thongKePhanMucBoQua,
        duLieuNccGoc: trichXuat.danhSach,
        cacDong: ketQua.cacDong,
        tongHop: ketQua.tongHop,
        nguoiTao: req.auth?.username || 'Hệ thống',
        capNhatBoi: req.auth?.username || 'Hệ thống'
      });

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'tao', `${phien.maPhien} · ${ncc}`, ketQua.cacDong.length);

      res.status(201).json({
        success: true,
        data: {
          _id: phien._id,
          maPhien: phien.maPhien,
          ncc: phien.ncc,
          kyDoiSoat: phien.kyDoiSoat,
          tuNgay: phien.tuNgay,
          denNgay: phien.denNgay,
          cotTienHeThong: phien.cotTienHeThong,
          saiSoChoPhep: phien.saiSoChoPhep,
          tenFileNcc: phien.tenFileNcc,
          tongHop: phien.tongHop,
          deNghiThanhToan: phien.deNghiThanhToan,
          canhBao: trichXuat.canhBao
        }
      });
    } catch (error) {
      res.status(400).json({ success: false, message: error.message });
    }
  });

  router.get('/phien', async (req, res) => {
    try {
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = Math.min(GIOI_HAN_TOI_DA, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
      const skip = (page - 1) * limit;
      const filter = {};
      const ncc = String(req.query.ncc || '').trim();
      const kyDoiSoat = kiemTraKy(req.query.kyDoiSoat);
      const trangThaiTt = String(req.query.trangThaiThanhToan || '').trim();

      if (ncc) filter.ncc = new RegExp(escapeRegex(ncc), 'i');
      if (kyDoiSoat) filter.kyDoiSoat = kyDoiSoat;
      if (['chua_tao', 'cho_duyet', 'da_duyet', 'tu_choi'].includes(trangThaiTt)) {
        filter['deNghiThanhToan.trangThai'] = trangThaiTt;
      }

      const [items, total] = await Promise.all([
        PhienDoiSoatNcc.find(filter)
          .select('-duLieuNccGoc -cacDong')
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        PhienDoiSoatNcc.countDocuments(filter)
      ]);

      res.json({
        success: true,
        data: {
          items,
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
          hasMore: skip + items.length < total
        }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.get('/phien/:id', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id).select('-duLieuNccGoc').lean();
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });

      const tab = NHOM_HOP_LE.has(req.query.tab) ? req.query.tab : 'khop_dung';
      const qNorm = chuanHoaChuoi(String(req.query.q || '').trim().slice(0, 120));
      const trangThaiXuLy = String(req.query.trangThaiXuLy || '').trim();
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const limit = Math.min(GIOI_HAN_TOI_DA, Math.max(1, Number.parseInt(req.query.limit, 10) || GIOI_HAN_MAC_DINH));

      const daLoc = (phien.cacDong || []).filter(dong => {
        if (dong.nhom !== tab) return false;
        if (trangThaiXuLy && TRANG_THAI_XU_LY_HOP_LE.has(trangThaiXuLy) && dong.trangThaiXuLy !== trangThaiXuLy) return false;
        if (!qNorm) return true;
        const chuoiTim = chuanHoaChuoi([
          dong.duLieuNcc?.mstChuan,
          dong.duLieuNcc?.tenCongTy,
          dong.duLieuNcc?.goiSanPham,
          dong.duLieuHeThong?.mstChuan,
          dong.duLieuHeThong?.maDonHang,
          dong.duLieuHeThong?.tenCongTy,
          dong.duLieuHeThong?.goiSanPham,
          dong.ghiChuXuLy
        ].filter(Boolean).join(' '));
        return chuoiTim.includes(qNorm);
      });

      const total = daLoc.length;
      const skip = (page - 1) * limit;
      const items = daLoc.slice(skip, skip + limit);

      res.json({
        success: true,
        data: {
          phien: {
            _id: phien._id,
            maPhien: phien.maPhien,
            ncc: phien.ncc,
            kyDoiSoat: phien.kyDoiSoat,
            tuNgay: phien.tuNgay,
            denNgay: phien.denNgay,
            cotTienHeThong: phien.cotTienHeThong,
            saiSoChoPhep: phien.saiSoChoPhep,
            tenFileNcc: phien.tenFileNcc,
            tenSheet: phien.tenSheet,
            phanMucDaChon: phien.phanMucDaChon || [],
            thongKePhanMucBoQua: phien.thongKePhanMucBoQua || [],
            tongHop: phien.tongHop,
            deNghiThanhToan: phien.deNghiThanhToan,
            nguoiTao: phien.nguoiTao,
            capNhatBoi: phien.capNhatBoi,
            createdAt: phien.createdAt,
            updatedAt: phien.updatedAt
          },
          tab,
          items,
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit) || 1,
          hasMore: skip + items.length < total
        }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/doi-soat-lai', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Phiên đã duyệt thanh toán NCC, không thể đối soát lại.' });
      }

      const [mauNcc, dongHeThongList] = await Promise.all([
        MauDoiSoatNcc.findOne({ ncc: phien.ncc }).lean(),
        layDongHeThongNcc({ ncc: phien.ncc, kyDoiSoat: phien.kyDoiSoat, tuNgay: phien.tuNgay, denNgay: phien.denNgay })
      ]);
      const daCoOrderIds = new Set(dongHeThongList.map(d => d.orderId));
      const goiYTheoMst = await timGoiYChoMst({
        dongNccList: phien.duLieuNccGoc || [],
        ncc: phien.ncc,
        kyDoiSoat: phien.kyDoiSoat,
        tuNgay: phien.tuNgay,
        denNgay: phien.denNgay,
        daCoOrderIds
      });

      // Giữ lại ghi chú xử lý cũ theo khóa orderId+maDong hoặc dongSo của file NCC
      const ghiChuCu = new Map();
      (phien.cacDong || []).forEach(d => {
        if (d.trangThaiXuLy === 'chua_xu_ly' && !d.ghiChuXuLy && !d.chuyenSangKy) return;
        if (d.duLieuHeThong?.orderId) {
          ghiChuCu.set(`HT:${d.duLieuHeThong.orderId}|${d.duLieuHeThong.maDong || ''}`, d);
        } else if (d.duLieuNcc?.dongSo) {
          ghiChuCu.set(`NCC:${d.duLieuNcc.dongSo}`, d);
        }
      });

      const ketQua = chayDoiSoat({
        dongNccList: phien.duLieuNccGoc || [],
        dongHeThongList,
        cotTienHeThong: phien.cotTienHeThong,
        saiSoChoPhep: phien.saiSoChoPhep,
        quyDoiGoi: mauNcc?.quyDoiGoi || [],
        goiYTheoMst
      });

      ketQua.cacDong.forEach(dong => {
        const cu = dong.duLieuHeThong?.orderId
          ? ghiChuCu.get(`HT:${dong.duLieuHeThong.orderId}|${dong.duLieuHeThong.maDong || ''}`)
          : (dong.duLieuNcc?.dongSo ? ghiChuCu.get(`NCC:${dong.duLieuNcc.dongSo}`) : null);
        if (cu && cu.nhom === dong.nhom) {
          dong.trangThaiXuLy = cu.trangThaiXuLy;
          dong.ghiChuXuLy = cu.ghiChuXuLy;
          dong.soTienDuyetThanhToan = cu.soTienDuyetThanhToan;
          dong.chuyenSangKy = cu.chuyenSangKy || '';
        }
      });

      phien.cacDong = ketQua.cacDong;
      phien.tongHop = tinhTongHopPhien(ketQua.cacDong);
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Đối soát lại ${phien.maPhien}`, phien.cacDong.length);
      res.json({ success: true, data: { tongHop: phien.tongHop } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.patch('/phien/:id/dong/:idDong', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Phiên đã duyệt thanh toán NCC, không thể sửa dòng.' });
      }

      const dong = phien.cacDong.find(d => d.idDong === req.params.idDong);
      if (!dong) return res.status(404).json({ success: false, message: 'Không tìm thấy dòng đối soát.' });

      if (req.body?.trangThaiXuLy !== undefined) {
        if (!TRANG_THAI_XU_LY_HOP_LE.has(req.body.trangThaiXuLy)) {
          return res.status(400).json({ success: false, message: 'Trạng thái xử lý không hợp lệ.' });
        }
        dong.trangThaiXuLy = req.body.trangThaiXuLy;
      }
      if (req.body?.ghiChuXuLy !== undefined) {
        dong.ghiChuXuLy = String(req.body.ghiChuXuLy || '').trim().slice(0, 1000);
      }
      if (req.body?.soTienDuyetThanhToan !== undefined) {
        const tien = Math.round(Number(req.body.soTienDuyetThanhToan));
        if (!Number.isSafeInteger(tien) || Math.abs(tien) > 1e12) {
          return res.status(400).json({ success: false, message: 'Số tiền chốt duyệt thanh toán không hợp lệ.' });
        }
        dong.soTienDuyetThanhToan = tien;
      }

      phien.tongHop = tinhTongHopPhien(phien.cacDong);
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      res.json({ success: true, data: { dong, tongHop: phien.tongHop } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/dong/:idDong/cap-nhat-gia-von', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      if (req.body?.xacNhan !== true) {
        return res.status(400).json({ success: false, message: 'Vui lòng tích xác nhận trước khi cập nhật giá vốn lên DATAGS.' });
      }
      const lyDo = String(req.body?.lyDo || '').trim().slice(0, 500);
      if (lyDo.length < 5) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập lý do / giải thích cập nhật (ít nhất 5 ký tự).' });
      }
      const dongBoHaiCot = Boolean(req.body?.dongBoHaiCot);

      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Phiên đã duyệt thanh toán NCC, không thể cập nhật giá vốn.' });
      }

      const dong = phien.cacDong.find(d => d.idDong === req.params.idDong);
      if (!dong) return res.status(404).json({ success: false, message: 'Không tìm thấy dòng đối soát.' });
      if (dong.nhom !== 'lech_tien' || !dong.duLieuNcc || !dong.duLieuHeThong?.orderId || !mongoose.isValidObjectId(dong.duLieuHeThong.orderId)) {
        return res.status(400).json({ success: false, message: 'Chỉ hỗ trợ cập nhật giá vốn cho dòng đang nằm ở nhóm Lệch tiền và đã gắn đơn hàng DATAGS hợp lệ.' });
      }

      const giaMoiNcc = Math.round(Number(dong.duLieuNcc.soTien));
      if (!Number.isSafeInteger(giaMoiNcc) || giaMoiNcc < 0 || giaMoiNcc > 1e12) {
        return res.status(400).json({ success: false, message: 'Số tiền NCC âm hoặc không hợp lệ, không thể cập nhật trực tiếp làm giá vốn đơn hàng.' });
      }

      const cot = phien.cotTienHeThong || 'supplierCost';
      const tokenHold = Math.round(Number(dong.duLieuHeThong.tokenHold || 0));
      const giaDich = cot === 'totalAmount' ? Math.round(giaMoiNcc + tokenHold) : giaMoiNcc;
      if (!Number.isSafeInteger(giaDich) || giaDich < 0 || giaDich > 1e12) {
        return res.status(400).json({ success: false, message: 'Số tiền giá vốn mục tiêu không hợp lệ.' });
      }

      const don = await DonHang.findOne({ _id: dong.duLieuHeThong.orderId, archivedAt: null }).lean();
      if (!don) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng gốc trên DATAGS (hoặc đơn đã lưu trữ).' });
      }

      const parseTienCu = val => {
        if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val);
        const num = Number(String(val ?? 0).replace(/[^0-9.-]/g, ''));
        return Number.isFinite(num) ? Math.round(num) : 0;
      };

      const auditChanges = [];
      if (Array.isArray(don.chiTietSanPham) && don.chiTietSanPham.length > 0) {
        const maDong = String(dong.duLieuHeThong.maDong || '');
        const matchingCount = don.chiTietSanPham.filter(s => String(s?.maDong || '') === maDong).length;
        const viTri = don.chiTietSanPham.findIndex(s => String(s?.maDong || '') === maDong);
        if (!maDong || viTri < 0 || matchingCount !== 1) {
          return res.status(409).json({ success: false, message: 'Không xác định được dòng sản phẩm tương ứng trên đơn hàng. Vui lòng bấm Đối soát lại.' });
        }

        const subCu = don.chiTietSanPham[viTri];
        const soLuong = Number(subCu.soLuong ?? 1);
        if (!Number.isSafeInteger(soLuong) || soLuong < 1) {
          return res.status(409).json({ success: false, message: 'Số lượng sản phẩm trên dòng không hợp lệ.' });
        }
        if (giaDich % soLuong !== 0) {
          return res.status(400).json({
            success: false,
            message: `Số tiền mục tiêu (${giaDich.toLocaleString('vi-VN')} đ) không chia hết cho số lượng (${soLuong}) trên dòng sản phẩm; vui lòng mở chi tiết đơn để điều chỉnh.`
          });
        }

        const donGiaMoi = giaDich / soLuong;
        const subMoi = { ...subCu };
        if (cot === 'chiPhiCongTy') {
          subMoi.giaDongCongTy = donGiaMoi;
          if (dongBoHaiCot) subMoi.giaNoNcc = donGiaMoi;
        } else {
          subMoi.giaNoNcc = donGiaMoi;
          if (dongBoHaiCot) subMoi.giaDongCongTy = donGiaMoi;
        }

        const chiTietMoi = don.chiTietSanPham.map((s, i) => (i === viTri ? subMoi : s));
        const tong = tinhTongChiTiet(chiTietMoi).tatCa;
        const capNhatDon = {
          chiTietSanPham: chiTietMoi,
          'THỰC CÔNG NỢ CTY': tong.congNoNcc,
          'Thực Đóng Công Ty': tong.thucDongCongTy,
          'Thực Đóng NCC': tong.thucDongCongTy
        };

        const updated = await DonHang.findOneAndUpdate(
          { _id: don._id, archivedAt: null, chiTietSanPham: don.chiTietSanPham },
          { $set: capNhatDon },
          { new: true }
        ).lean();
        if (!updated) {
          return res.status(409).json({ success: false, message: 'Đơn hàng vừa bị thay đổi bởi thao tác khác. Vui lòng tải lại.' });
        }

        if (Number(subCu.giaNoNcc) !== Number(subMoi.giaNoNcc)) {
          auditChanges.push({ field: `chiTietSanPham.${maDong}.giaNoNcc`, from: Number(subCu.giaNoNcc), to: Number(subMoi.giaNoNcc) });
        }
        if (Number(subCu.giaDongCongTy) !== Number(subMoi.giaDongCongTy)) {
          auditChanges.push({ field: `chiTietSanPham.${maDong}.giaDongCongTy`, from: Number(subCu.giaDongCongTy), to: Number(subMoi.giaDongCongTy) });
        }
        ['THỰC CÔNG NỢ CTY', 'Thực Đóng Công Ty', 'Thực Đóng NCC'].forEach(field => {
          const fromVal = parseTienCu(don[field]);
          const toVal = Math.round(Number(capNhatDon[field]));
          if (fromVal !== toVal) auditChanges.push({ field, from: fromVal, to: toVal });
        });
      } else {
        const capNhatDon = {};
        if (cot === 'chiPhiCongTy') {
          capNhatDon['Thực Đóng Công Ty'] = giaDich;
          capNhatDon['Thực Đóng NCC'] = giaDich;
          if (dongBoHaiCot) capNhatDon['THỰC CÔNG NỢ CTY'] = giaDich;
        } else {
          capNhatDon['THỰC CÔNG NỢ CTY'] = giaDich;
          if (dongBoHaiCot) {
            capNhatDon['Thực Đóng Công Ty'] = giaDich;
            capNhatDon['Thực Đóng NCC'] = giaDich;
          }
        }

        const updated = await DonHang.findOneAndUpdate(
          { _id: don._id, archivedAt: null },
          { $set: capNhatDon },
          { new: true }
        ).lean();
        if (!updated) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy đơn hàng gốc trên DATAGS (hoặc đơn đã lưu trữ).' });
        }

        Object.entries(capNhatDon).forEach(([field, toVal]) => {
          const fromVal = parseTienCu(don[field]);
          if (fromVal !== toVal) auditChanges.push({ field, from: fromVal, to: toVal });
        });
      }

      if (auditChanges.length && typeof writeOrderAudit === 'function') {
        await writeOrderAudit(don._id, req, 'UPDATE', auditChanges, lyDo);
      }
      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Cập nhật giá vốn ${don['Mã Đơn Hàng'] || don._id} (${phien.maPhien})`, 1);

      if (cot === 'chiPhiCongTy') {
        dong.duLieuHeThong.chiPhiCongTy = giaDich;
        if (dongBoHaiCot) {
          dong.duLieuHeThong.supplierCost = giaDich;
          dong.duLieuHeThong.totalAmount = giaDich - tokenHold;
        }
      } else {
        dong.duLieuHeThong.supplierCost = giaDich;
        dong.duLieuHeThong.totalAmount = giaDich - tokenHold;
        if (dongBoHaiCot) dong.duLieuHeThong.chiPhiCongTy = giaDich;
      }
      dong.duLieuHeThong.soTienSoSanh = giaMoiNcc;
      dong.chenhLech = 0;
      dong.nhom = 'khop_dung';
      dong.trangThaiXuLy = 'chap_nhan_ncc';
      dong.soTienDuyetThanhToan = giaMoiNcc;
      dong.ghiChuXuLy = lyDo;
      phien.markModified('cacDong');
      phien.tongHop = tinhTongHopPhien(phien.cacDong);
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      res.json({
        success: true,
        data: { dong, tongHop: phien.tongHop, maDonHang: don['Mã Đơn Hàng'] || '' }
      });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/ghep-tay', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const idDongThieu = String(req.body?.idDongThieu || '').trim();
      const idDongDu = String(req.body?.idDongDu || '').trim();
      if (!idDongThieu || !idDongDu) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn cả dòng thiếu trên GSDATA và dòng dư trên GSDATA.' });
      }

      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Phiên đã duyệt thanh toán NCC, không thể ghép tay.' });
      }

      const idxThieu = phien.cacDong.findIndex(d => d.idDong === idDongThieu && d.nhom === 'thieu_gsdata');
      const idxDu = phien.cacDong.findIndex(d => d.idDong === idDongDu && d.nhom === 'du_gsdata');
      if (idxThieu < 0 || idxDu < 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy cặp dòng hợp lệ để ghép tay.' });
      }

      const dongThieu = phien.cacDong[idxThieu];
      const dongDu = phien.cacDong[idxDu];
      const tienNcc = Number(dongThieu.duLieuNcc?.soTien || 0);
      const tienHt = Number(dongDu.duLieuHeThong?.soTienSoSanh || 0);
      const chenhLech = tienNcc - tienHt;
      const nhomMoi = Math.abs(chenhLech) <= Number(phien.saiSoChoPhep || 0) ? 'khop_dung' : 'lech_tien';

      const dongMoi = {
        idDong: dongThieu.idDong,
        nhom: nhomMoi,
        laGhepTay: true,
        tuKyTruoc: Boolean(dongDu.tuKyTruoc),
        duLieuNcc: dongThieu.duLieuNcc,
        duLieuHeThong: dongDu.duLieuHeThong,
        chenhLech,
        goiYHeThong: [],
        trangThaiXuLy: nhomMoi === 'khop_dung' ? 'da_xac_nhan' : 'chua_xu_ly',
        ghiChuXuLy: String(req.body?.ghiChuXuLy || 'Ghép tay bởi Admin').trim().slice(0, 1000),
        soTienDuyetThanhToan: tienHt,
        daTickQuocAnCheck: Boolean(dongDu.duLieuHeThong?.quocAnCheck),
        chuyenSangKy: ''
      };

      const maxIdx = Math.max(idxThieu, idxDu);
      const minIdx = Math.min(idxThieu, idxDu);
      phien.cacDong.splice(maxIdx, 1);
      phien.cacDong.splice(minIdx, 1, dongMoi);
      phien.tongHop = tinhTongHopPhien(phien.cacDong);
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      if (req.body?.luuQuyDoiGoi && dongThieu.duLieuNcc?.goiSanPham && dongDu.duLieuHeThong?.goiSanPham) {
        const goiNcc = String(dongThieu.duLieuNcc.goiSanPham).trim().slice(0, 200);
        const goiHt = String(dongDu.duLieuHeThong.goiSanPham).trim().slice(0, 200);
        if (goiNcc && goiHt) {
          const mau = await MauDoiSoatNcc.findOne({ ncc: phien.ncc });
          if (mau) {
            const daCo = mau.quyDoiGoi.some(q => chuanHoaChuoi(q.tenGoiNcc) === chuanHoaChuoi(goiNcc));
            if (!daCo) {
              mau.quyDoiGoi.push({ tenGoiNcc: goiNcc, tenGoiHeThong: goiHt });
              mau.capNhatBoi = req.auth?.username || 'Hệ thống';
              await mau.save();
            }
          } else {
            await MauDoiSoatNcc.create({
              ncc: phien.ncc,
              quyDoiGoi: [{ tenGoiNcc: goiNcc, tenGoiHeThong: goiHt }],
              capNhatBoi: req.auth?.username || 'Hệ thống'
            });
          }
        }
      }

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Ghép tay ${phien.maPhien}`);
      res.json({ success: true, data: { dong: dongMoi, tongHop: phien.tongHop } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/chuyen-thang-sau', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const idDongs = Array.isArray(req.body?.idDongs) ? req.body.idDongs.map(String) : [];
      if (!idDongs.length || idDongs.length > 200) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn từ 1 đến 200 dòng để chuyển kỳ sau.' });
      }

      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });

      const kyNguon = phien.kyDoiSoat || (phien.tuNgay ? phien.tuNgay.slice(0, 7) : tinhThangSau(''));
      const kyDich = kiemTraKy(req.body?.kyDich) || tinhThangSau(kyNguon);
      if (!kyDich) return res.status(400).json({ success: false, message: 'Kỳ đích phải có định dạng YYYY-MM.' });
      const ghiChu = String(req.body?.ghiChu || '').trim().slice(0, 500);

      const idSet = new Set(idDongs);
      const mucChon = phien.cacDong.filter(d => idSet.has(d.idDong) && d.nhom === 'du_gsdata' && d.duLieuHeThong?.orderId);
      if (!mucChon.length) {
        return res.status(400).json({ success: false, message: 'Không có dòng Dư trên GSDATA hợp lệ được chọn.' });
      }

      const ops = mucChon.map(dong => ({
        updateOne: {
          filter: {
            ncc: phien.ncc,
            orderId: new mongoose.Types.ObjectId(dong.duLieuHeThong.orderId),
            maDong: dong.duLieuHeThong.maDong || '',
            kyDich
          },
          update: {
            $set: {
              maDonHang: dong.duLieuHeThong.maDonHang || '',
              mst: dong.duLieuHeThong.mstChuan || dong.duLieuHeThong.mst || '',
              tenCongTy: dong.duLieuHeThong.tenCongTy || '',
              goiSanPham: dong.duLieuHeThong.goiSanPham || '',
              soTienHeThong: Number(dong.duLieuHeThong.soTienSoSanh || 0),
              kyNguon,
              phienNguonId: phien._id,
              ghiChu,
              trangThai: 'cho_doi_soat',
              nguoiTao: req.auth?.username || 'Hệ thống'
            }
          },
          upsert: true
        }
      }));

      await DonChuyenKyNcc.bulkWrite(ops, { ordered: false });

      mucChon.forEach(dong => {
        dong.trangThaiXuLy = 'chuyen_thang_sau';
        dong.chuyenSangKy = kyDich;
        if (ghiChu) dong.ghiChuXuLy = ghiChu;
      });
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Chuyển kỳ ${kyDich} (${phien.maPhien})`, mucChon.length);
      res.json({ success: true, data: { kyDich, soLuong: mucChon.length } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/quoc-an-check', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const orderIds = [...new Set((Array.isArray(req.body?.orderIds) ? req.body.orderIds : []).map(String))]
        .filter(id => mongoose.isValidObjectId(id))
        .slice(0, 200);
      if (!orderIds.length) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn ít nhất một đơn hàng hợp lệ.' });
      }

      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });

      const thuocPhien = new Set(
        phien.cacDong
          .filter(d => d.duLieuHeThong?.orderId)
          .map(d => String(d.duLieuHeThong.orderId))
      );
      const hopLeIds = orderIds.filter(id => thuocPhien.has(id)).map(id => new mongoose.Types.ObjectId(id));
      if (!hopLeIds.length) {
        return res.status(400).json({ success: false, message: 'Các đơn được chọn không thuộc phiên đối soát này.' });
      }

      const donChuaCheck = await DonHang.find({
        _id: { $in: hopLeIds },
        archivedAt: null,
        'Quốc An Check': { $ne: true }
      }).select('_id').lean();

      if (donChuaCheck.length) {
        await DonHang.updateMany(
          { _id: { $in: donChuaCheck.map(d => d._id) } },
          { $set: { 'Quốc An Check': true } }
        );
        if (typeof writeOrderAudit === 'function') {
          await Promise.all(donChuaCheck.map(d => writeOrderAudit(
            d._id,
            req,
            'update',
            [{ field: 'Quốc An Check', label: 'Đã kiểm tra', from: false, to: true }],
            `Admin tick kiểm tra từ phiên đối soát NCC ${phien.maPhien}`
          ).catch(() => null)));
        }
      }

      const idSet = new Set(hopLeIds.map(String));
      phien.cacDong.forEach(dong => {
        if (dong.duLieuHeThong?.orderId && idSet.has(String(dong.duLieuHeThong.orderId))) {
          dong.daTickQuocAnCheck = true;
          dong.duLieuHeThong.quocAnCheck = true;
        }
      });
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Tick Quốc An Check (${phien.maPhien})`, donChuaCheck.length);
      res.json({ success: true, data: { daCapNhat: donChuaCheck.length, tongChon: hopLeIds.length } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/de-nghi-thanh-toan', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Phiếu thanh toán NCC của phiên này đã được duyệt.' });
      }

      const tongDuyet = Number(phien.tongHop?.tongTienDuyetThanhToan || 0);
      const soTien = req.body?.soTien !== undefined ? Math.round(Number(req.body.soTien)) : tongDuyet;
      if (!Number.isSafeInteger(soTien) || soTien <= 0) {
        return res.status(400).json({ success: false, message: 'Số tiền đề nghị thanh toán phải lớn hơn 0.' });
      }

      const ngayThanhToan = kiemTraNgayIso(req.body?.ngayThanhToan) || new Date().toISOString().slice(0, 10);
      const kyThanhToan = kiemTraKy(req.body?.kyThanhToan) || phien.kyDoiSoat || ngayThanhToan.slice(0, 7);
      if (!ngayThanhToan || !kyThanhToan) {
        return res.status(400).json({ success: false, message: 'Ngày hoặc kỳ thanh toán không hợp lệ.' });
      }

      phien.deNghiThanhToan = {
        trangThai: 'cho_duyet',
        soTien,
        ngayThanhToan,
        kyThanhToan,
        hinhThucThanhToan: String(req.body?.hinhThucThanhToan || 'Chuyển khoản').trim().slice(0, 100),
        ghiChu: String(req.body?.ghiChu || `Đề nghị thanh toán từ đối soát ${phien.maPhien}`).trim().slice(0, 500),
        nguoiTao: req.auth?.username || 'Hệ thống',
        taoLuc: new Date(),
        nguoiDuyet: '',
        duyetLuc: null,
        lyDoTuChoi: '',
        supplierPaymentId: null
      };
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'tao', `Đề nghị TT NCC ${phien.maPhien}`);
      res.json({ success: true, data: phien.deNghiThanhToan });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/duyet-thanh-toan', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });

      const dn = phien.deNghiThanhToan;
      if (!dn || dn.trangThai !== 'cho_duyet') {
        return res.status(400).json({ success: false, message: 'Chỉ duyệt được đề nghị thanh toán đang ở trạng thái Chờ duyệt.' });
      }
      if (!Number.isFinite(dn.soTien) || dn.soTien <= 0) {
        return res.status(400).json({ success: false, message: 'Số tiền đề nghị thanh toán không hợp lệ.' });
      }

      const daTonTai = await SupplierPayment.exists({
        sourceOrderId: 'DOI_SOAT_NCC',
        sourceUncId: String(phien._id)
      });
      if (daTonTai) {
        return res.status(409).json({ success: false, message: 'Phiếu thanh toán NCC cho phiên này đã được tạo trước đó.' });
      }

      const payment = await SupplierPayment.create({
        supplier: phien.ncc,
        amount: dn.soTien,
        paymentDate: dn.ngayThanhToan || new Date().toISOString().slice(0, 10),
        paymentPeriod: dn.kyThanhToan || phien.kyDoiSoat || new Date().toISOString().slice(0, 7),
        enteredBy: req.auth?.username || 'Hệ thống',
        paymentMethod: dn.hinhThucThanhToan || 'Chuyển khoản',
        note: dn.ghiChu || `Thanh toán NCC từ phiên đối soát ${phien.maPhien}`,
        sourceOrderId: 'DOI_SOAT_NCC',
        sourceUncId: String(phien._id),
        createdBy: req.auth?.username || 'Hệ thống'
      });

      dn.trangThai = 'da_duyet';
      dn.nguoiDuyet = req.auth?.username || 'Hệ thống';
      dn.duyetLuc = new Date();
      dn.supplierPaymentId = payment._id;
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      // Đánh dấu các đơn chuyển từ kỳ trước đã được đối soát khớp trong phiên này
      const donTuKyTruoc = phien.cacDong
        .filter(d => d.tuKyTruoc && ['khop_dung', 'lech_tien'].includes(d.nhom) && d.duLieuHeThong?.orderId)
        .map(d => new mongoose.Types.ObjectId(d.duLieuHeThong.orderId));
      if (donTuKyTruoc.length && phien.kyDoiSoat) {
        await DonChuyenKyNcc.updateMany(
          { ncc: phien.ncc, kyDich: phien.kyDoiSoat, orderId: { $in: donTuKyTruoc }, trangThai: 'cho_doi_soat' },
          { $set: { trangThai: 'da_doi_soat', phienDaKhopId: phien._id } }
        );
      }

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Duyệt TT NCC ${phien.maPhien}`);
      res.json({ success: true, data: { deNghiThanhToan: phien.deNghiThanhToan, supplierPaymentId: payment._id } });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.post('/phien/:id/tu-choi-thanh-toan', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai !== 'cho_duyet') {
        return res.status(400).json({ success: false, message: 'Chỉ từ chối được đề nghị đang ở trạng thái Chờ duyệt.' });
      }
      phien.deNghiThanhToan.trangThai = 'tu_choi';
      phien.deNghiThanhToan.lyDoTuChoi = String(req.body?.lyDoTuChoi || 'Admin yêu cầu kiểm tra lại').trim().slice(0, 500);
      phien.deNghiThanhToan.nguoiDuyet = req.auth?.username || 'Hệ thống';
      phien.deNghiThanhToan.duyetLuc = new Date();
      phien.capNhatBoi = req.auth?.username || 'Hệ thống';
      await phien.save();

      await ghiSauCapNhat(req, res, MA_CONG_CU, 'cap-nhat', `Từ chối TT NCC ${phien.maPhien}`);
      res.json({ success: true, data: phien.deNghiThanhToan });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.get('/phien/:id/export', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id).select('-duLieuNccGoc').lean();
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });

      const buffer = await xuatExcelDoiSoat(phien);
      const tenNccSach = String(phien.ncc || 'NCC').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
      const tenFile = `doi-soat-${tenNccSach}-${phien.maPhien}.xlsx`;
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${tenFile}"`);
      res.send(Buffer.from(buffer));
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  router.delete('/phien/:id', async (req, res) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(400).json({ success: false, message: 'Mã phiên đối soát không hợp lệ.' });
      }
      const phien = await PhienDoiSoatNcc.findById(req.params.id);
      if (!phien) return res.status(404).json({ success: false, message: 'Không tìm thấy phiên đối soát.' });
      if (phien.deNghiThanhToan?.trangThai === 'da_duyet') {
        return res.status(400).json({ success: false, message: 'Không thể xóa phiên đã duyệt thanh toán NCC.' });
      }
      await PhienDoiSoatNcc.deleteOne({ _id: phien._id });
      await ghiSauCapNhat(req, res, MA_CONG_CU, 'xoa', phien.maPhien);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ success: false, message: error.message });
    }
  });

  return router;
};
