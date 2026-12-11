const { randomUUID } = require('node:crypto');
const {
  TRANG_THAI_KICH_HOAT,
  kiemTraNgay,
  tinhTongChiTiet,
  duyetPhieuUnc
} = require('./chiTietDonHang');
const {
  chuanHoaMaGiaoDich,
  tinhMaBamTepDataUrl,
  timPhieuUncTrung
} = require('./kiemTraTrungUnc');

function loiNghiepVu(message, statusCode = 400, code = '', data = null) {
  const err = new Error(message);
  err.statusCode = statusCode;
  if (code) err.code = code;
  if (data) err.data = data;
  return err;
}

function soTienDon(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : 0;
  const so = Number(String(value ?? '').replace(/[^0-9-]/g, ''));
  return Number.isFinite(so) ? Math.round(so) : 0;
}

function tinhConNoDonHang(don) {
  const laDonNhieuSanPham = Boolean(Array.isArray(don?.chiTietSanPham) && don.chiTietSanPham.length);
  if (laDonNhieuSanPham) {
    const dongKichHoat = don.chiTietSanPham.filter(dong => TRANG_THAI_KICH_HOAT.test(String(dong?.trangThai || '')));
    const dongConNo = [];
    let phaiThu = 0;
    let daThu = 0;
    for (const dong of dongKichHoat) {
      const dongPhaiThu = Math.max(0, Number(dong?.phaiThuKhach) || 0);
      const dongDaThu = Array.isArray(dong?.thanhToanKhach)
        ? dong.thanhToanKhach.reduce((tong, lan) => tong + Math.max(0, Number(lan?.soTien) || 0), 0)
        : 0;
      const dongCon = Math.max(0, dongPhaiThu - dongDaThu);
      phaiThu += dongPhaiThu;
      daThu += dongDaThu;
      if (dongCon > 0) {
        dongConNo.push({
          maDong: String(dong.maDong || ''),
          tenSanPham: String(dong.tenSanPham || ''),
          phaiThu: dongPhaiThu,
          daThu: dongDaThu,
          conNo: dongCon
        });
      }
    }
    return {
      laDonNhieuSanPham: true,
      phaiThu,
      daThu,
      conNo: Math.max(0, phaiThu - daThu),
      dongConNo
    };
  }

  const phaiThu = Math.max(0, soTienDon(don?.['Thực Thu']));
  const daThu = Math.max(0, soTienDon(don?.['KH Thanh Toán']));
  return {
    laDonNhieuSanPham: false,
    phaiThu,
    daThu,
    conNo: Math.max(0, phaiThu - daThu),
    dongConNo: []
  };
}

function tuDongPhanBoSanPham(dongConNo, soTienDonPhanBo) {
  let conLai = Math.max(0, Math.round(Number(soTienDonPhanBo) || 0));
  const ketQua = [];
  for (const dong of dongConNo || []) {
    if (conLai <= 0) break;
    const hanMuc = Math.max(0, Number(dong.conNo) || 0);
    if (!hanMuc) continue;
    const soTien = Math.min(hanMuc, conLai);
    ketQua.push({
      maDong: dong.maDong,
      tenSanPham: dong.tenSanPham || '',
      soTien
    });
    conLai -= soTien;
  }
  return ketQua;
}

function tuDongPhanBoFifo(danhSachDon, tongSoTien) {
  let conLai = Math.max(0, Math.round(Number(tongSoTien) || 0));
  const sapXep = [...(danhSachDon || [])]
    .filter(don => (Number(don.conNo) || 0) > 0)
    .sort((a, b) => {
      const timeA = a.registeredAtDate ? new Date(a.registeredAtDate).getTime() : 0;
      const timeB = b.registeredAtDate ? new Date(b.registeredAtDate).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;
      return String(a._id || a.orderId || '').localeCompare(String(b._id || b.orderId || ''));
    });

  const phanBo = [];
  for (const don of sapXep) {
    if (conLai <= 0) break;
    const hanMuc = Math.max(0, Math.round(Number(don.conNo) || 0));
    if (!hanMuc) continue;
    const soTien = Math.min(hanMuc, conLai);
    const dongConNo = Array.isArray(don.dongConNo) ? don.dongConNo : [];
    const phanBoSanPham = don.laDonNhieuSanPham ? tuDongPhanBoSanPham(dongConNo, soTien) : [];
    phanBo.push({
      orderId: String(don._id || don.orderId),
      maDon: don.maDon || don['Mã Đơn Hàng'] || '',
      loaiDon: don.laDonNhieuSanPham ? 'moi' : 'cu',
      soTien,
      phanBoSanPham
    });
    conLai -= soTien;
  }

  return {
    phanBo,
    tongPhanBo: Math.max(0, Math.round(Number(tongSoTien) || 0) - conLai),
    chuaPhanBo: conLai
  };
}

function chuanHoaVaKiemTraPhanBo(danhSachDonDb, tongSoTien, phanBoYeuCau) {
  if (!Number.isSafeInteger(tongSoTien) || tongSoTien <= 0) {
    throw loiNghiepVu('Tổng số tiền UNC phải là số nguyên dương.');
  }
  if (!Array.isArray(phanBoYeuCau) || !phanBoYeuCau.length) {
    throw loiNghiepVu('Vui lòng chọn ít nhất một đơn hàng để phân bổ UNC.');
  }

  const donTheoId = new Map(danhSachDonDb.map(don => [String(don._id), don]));
  const daChon = new Set();
  const danhSachPhanBo = [];
  let tongPhanBo = 0;

  for (let i = 0; i < phanBoYeuCau.length; i += 1) {
    const muc = phanBoYeuCau[i];
    const orderId = String(muc?.orderId || '').trim();
    if (!orderId) throw loiNghiepVu(`Dòng phân bổ ${i + 1}: thiếu mã đơn hàng.`);
    if (daChon.has(orderId)) throw loiNghiepVu(`Đơn hàng ${orderId} bị lặp trong danh sách phân bổ.`);
    const don = donTheoId.get(orderId);
    if (!don) throw loiNghiepVu(`Không tìm thấy đơn hàng hoặc đơn không thuộc quyền thao tác.`, 404);
    daChon.add(orderId);

    const soTien = Number(muc?.soTien);
    if (!Number.isSafeInteger(soTien) || soTien <= 0) {
      throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: số tiền phân bổ phải là số nguyên dương.`);
    }

    const info = tinhConNoDonHang(don);
    if (info.conNo <= 0) {
      throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId} đã thanh toán đủ, không còn nợ.`);
    }
    if (soTien > info.conNo) {
      throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: số tiền phân bổ (${soTien.toLocaleString('vi-VN')} đ) vượt quá số còn nợ (${info.conNo.toLocaleString('vi-VN')} đ).`);
    }

    tongPhanBo += soTien;
    if (tongPhanBo > tongSoTien) {
      throw loiNghiepVu('Tổng số tiền phân bổ cho các đơn không được vượt quá tổng tiền UNC.');
    }

    let phanBoSanPham = [];
    if (info.laDonNhieuSanPham) {
      if (Array.isArray(muc.phanBoSanPham) && muc.phanBoSanPham.length) {
        const dongTheoMa = new Map(info.dongConNo.map(d => [d.maDong, d]));
        const maDaDung = new Set();
        let tongSp = 0;
        for (const sp of muc.phanBoSanPham) {
          const maDong = String(sp?.maDong || '').trim();
          const soTienSp = Number(sp?.soTien);
          if (!maDong || !dongTheoMa.has(maDong)) {
            throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: dòng sản phẩm ${maDong} không hợp lệ hoặc đã hết nợ.`);
          }
          if (maDaDung.has(maDong)) {
            throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: dòng sản phẩm ${maDong} bị trùng.`);
          }
          if (!Number.isSafeInteger(soTienSp) || soTienSp <= 0) {
            throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: số tiền sản phẩm phải là số nguyên dương.`);
          }
          const dong = dongTheoMa.get(maDong);
          if (soTienSp > dong.conNo) {
            throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId} (${dong.tenSanPham}): số tiền vượt quá nợ còn lại.`);
          }
          maDaDung.add(maDong);
          tongSp += soTienSp;
          phanBoSanPham.push({ maDong, tenSanPham: dong.tenSanPham, soTien: soTienSp });
        }
        if (tongSp !== soTien) {
          throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: tổng phân bổ các sản phẩm (${tongSp}) phải bằng số tiền của đơn (${soTien}).`);
        }
      } else {
        phanBoSanPham = tuDongPhanBoSanPham(info.dongConNo, soTien);
        const tongSp = phanBoSanPham.reduce((s, x) => s + x.soTien, 0);
        if (tongSp !== soTien) {
          throw loiNghiepVu(`Đơn ${don['Mã Đơn Hàng'] || orderId}: không đủ công nợ dòng sản phẩm để phân bổ.`);
        }
      }
    }

    danhSachPhanBo.push({
      orderId: don._id,
      maDon: String(don['Mã Đơn Hàng'] || ''),
      loaiDon: info.laDonNhieuSanPham ? 'moi' : 'cu',
      soTien,
      maPhieuCon: randomUUID(),
      phanBoSanPham
    });
  }

  return {
    danhSachPhanBo,
    tongPhanBo,
    chuaPhanBo: tongSoTien - tongPhanBo
  };
}

async function kiemTraTrungUncGop(Order, PhieuUncGop, thongTin = {}) {
  const maGiaoDichChuan = chuanHoaMaGiaoDich(thongTin.maGiaoDich);
  const maBam = /^[a-f0-9]{64}$/i.test(String(thongTin.maBamTep || '').trim())
    ? String(thongTin.maBamTep).trim().toLowerCase()
    : '';

  if (PhieuUncGop && (maGiaoDichChuan || maBam)) {
    const orConds = [];
    if (maGiaoDichChuan) orConds.push({ maGiaoDichChuan });
    if (maBam) orConds.push({ maBamTep: maBam });
    const trungGop = await PhieuUncGop.findOne({
      trangThai: { $ne: 'Từ Chối' },
      $or: orConds
    }).select('maPhieuGop tenKhachHang tongSoTien ngayThanhToan trangThai').lean();
    if (trungGop) {
      throw loiNghiepVu(
        `Phiếu UNC này đã được gửi trong đợt gộp ${trungGop.maPhieuGop} (${trungGop.tenKhachHang} • ${Number(trungGop.tongSoTien || 0).toLocaleString('vi-VN')} đ • ${trungGop.trangThai}).`,
        409,
        'UNC_GOP_TRUNG'
      );
    }
  }

  const ketQua = await timPhieuUncTrung(Order, {
    soTien: thongTin.tongSoTien,
    ngay: thongTin.ngayThanhToan,
    tenNganHang: thongTin.tenNganHang,
    maGiaoDich: thongTin.maGiaoDich,
    ghiChu: thongTin.ghiChu,
    maBamTep: maBam
  });

  if (!ketQua.coTrung) return null;

  const lyDo = String(thongTin.lyDoTrungUnc || '').trim();
  if (thongTin.xacNhanTrungUnc !== true || lyDo.length < 5 || lyDo.length > 300) {
    throw loiNghiepVu(
      'Phát hiện phiếu UNC có dấu hiệu trùng với phiếu đơn lẻ trước đó. Vui lòng tích xác nhận và nhập lý do (5–300 ký tự).',
      409,
      'UNC_TRUNG_CAN_XAC_NHAN',
      ketQua
    );
  }

  return {
    coTrung: true,
    mucDo: ketQua.danhSachTrung.some(item => item.mucDo === 'cao') ? 'cao' : 'nghi_ngo',
    lyDoXacNhan: lyDo,
    nguoiXacNhan: String(thongTin.nguoiGui || '').trim().slice(0, 120),
    thoiDiemXacNhan: new Date(),
    cacDonTrung: ketQua.danhSachTrung.slice(0, 10)
  };
}

function chuanBiCapNhatDonKhiDuyet(don, muc, phieuGop, nguoiDuyet) {
  const info = tinhConNoDonHang(don);
  if (muc.soTien > info.conNo) {
    throw loiNghiepVu(
      `Đơn ${don['Mã Đơn Hàng'] || muc.orderId} hiện chỉ còn nợ ${info.conNo.toLocaleString('vi-VN')} đ, nhỏ hơn mức phân bổ ${muc.soTien.toLocaleString('vi-VN')} đ.`,
      409
    );
  }

  if (info.laDonNhieuSanPham) {
    const phieuCon = {
      maPhieu: muc.maPhieuCon || randomUUID(),
      maPhieuGop: phieuGop.maPhieuGop,
      soTien: muc.soTien,
      ngay: phieuGop.ngayThanhToan,
      kyThanhToan: phieuGop.kyThanhToan,
      ngayGui: phieuGop.ngayGui || new Date(),
      ghiChu: phieuGop.ghiChu ? `[UNC gộp ${phieuGop.maPhieuGop}] ${phieuGop.ghiChu}` : `UNC gộp ${phieuGop.maPhieuGop}`,
      tenNganHang: phieuGop.tenNganHang || '',
      maGiaoDich: phieuGop.maGiaoDich || '',
      maGiaoDichChuan: phieuGop.maGiaoDichChuan || '',
      maBamTep: phieuGop.maBamTep || '',
      ...(phieuGop.tep?.thamChieu ? { tep: phieuGop.tep } : {}),
      phanBo: (muc.phanBoSanPham || []).map(sp => ({ maDong: sp.maDong, soTien: sp.soTien })),
      chuaPhanBo: 0,
      trangThai: 'Chờ Duyệt',
      lyDoTuChoi: '',
      nguoiDuyet
    };
    const ketQuaDuyet = duyetPhieuUnc(don.chiTietSanPham, phieuCon);
    const tong = tinhTongChiTiet(ketQuaDuyet.chiTietSanPham).daKichHoat;
    const conLaiMoi = Math.max(0, tong.phaiThuKhach - tong.khachDaThanhToan);
    const danhSachPhieu = [...(Array.isArray(don.phieuUnc) ? don.phieuUnc : []), ketQuaDuyet.phieu];
    const ngayThanhToan = String(don['Ngày KH thanh toán'] || '').trim() || phieuGop.ngayThanhToan;
    return {
      loai: 'moi',
      filter: {
        _id: don._id,
        chiTietSanPham: don.chiTietSanPham,
        ...(don.phieuUnc === undefined ? { phieuUnc: { $exists: false } } : { phieuUnc: don.phieuUnc })
      },
      update: {
        $set: {
          chiTietSanPham: ketQuaDuyet.chiTietSanPham,
          phieuUnc: danhSachPhieu,
          'Thực Thu': tong.phaiThuKhach,
          'KH Thanh Toán': tong.khachDaThanhToan,
          'Còn lại': conLaiMoi,
          'Ngày KH thanh toán': ngayThanhToan
        }
      },
      changes: [
        {
          field: `UNC_GOP.${phieuGop.maPhieuGop}`,
          from: `Đã thu: ${info.daThu.toLocaleString('vi-VN')} đ`,
          to: `Duyệt UNC gộp +${muc.soTien.toLocaleString('vi-VN')} đ (Đã thu: ${tong.khachDaThanhToan.toLocaleString('vi-VN')} đ)`
        }
      ]
    };
  }

  const tongDaThanhToan = info.daThu + muc.soTien;
  const conLaiMoi = Math.max(0, info.phaiThu - tongDaThanhToan);
  const ngayCu = String(don['Ngày KH thanh toán'] || '').trim();
  const capNhatSet = {
    'KH Thanh Toán': tongDaThanhToan,
    'Còn lại': conLaiMoi,
    'Hình Thức Thanh Toán': 'Chuyển Khoản',
    'Ngày KH thanh toán': ngayCu || phieuGop.ngayThanhToan,
    ...(conLaiMoi === 0 ? { 'TÌNH TRẠNG': 'Đã Thanh Toán' } : {})
  };
  const banGhiGop = {
    maPhieuGop: phieuGop.maPhieuGop,
    maPhieuCon: muc.maPhieuCon,
    soTien: muc.soTien,
    ngay: phieuGop.ngayThanhToan,
    kyThanhToan: phieuGop.kyThanhToan,
    nguoiDuyet,
    ngayDuyet: new Date()
  };
  return {
    loai: 'cu',
    filter: {
      _id: don._id,
      ...(don['KH Thanh Toán'] === undefined ? { 'KH Thanh Toán': { $exists: false } } : { 'KH Thanh Toán': don['KH Thanh Toán'] }),
      ...(don['Thực Thu'] === undefined ? { 'Thực Thu': { $exists: false } } : { 'Thực Thu': don['Thực Thu'] })
    },
    update: {
      $set: capNhatSet,
      $push: { lichSuUncGop: banGhiGop }
    },
    changes: [
      {
        field: `UNC_GOP.${phieuGop.maPhieuGop}`,
        from: `Đã thu: ${info.daThu.toLocaleString('vi-VN')} đ`,
        to: `Duyệt UNC gộp +${muc.soTien.toLocaleString('vi-VN')} đ (Đã thu: ${tongDaThanhToan.toLocaleString('vi-VN')} đ, Còn lại: ${conLaiMoi.toLocaleString('vi-VN')} đ)`
      }
    ]
  };
}

async function duyetPhieuUncGop({
  Order,
  PhieuUncGop,
  KhauTruCongNoKhach,
  id,
  trangThai,
  lyDoTuChoi = '',
  nguoiDuyet = '',
  req = null,
  ghiLichSu
}) {
  if (!['Đã Duyệt', 'Từ Chối'].includes(trangThai)) {
    throw loiNghiepVu('Trạng thái duyệt không hợp lệ.');
  }
  const phieu = await PhieuUncGop.findById(id).lean();
  if (!phieu) throw loiNghiepVu('Không tìm thấy phiếu UNC gộp.', 404);
  if (phieu.trangThai !== 'Chờ Duyệt') {
    throw loiNghiepVu('Chỉ xử lý phiếu UNC gộp đang chờ duyệt.', 409);
  }

  const nguoi = String(nguoiDuyet || '').trim().slice(0, 120);
  const lyDo = String(lyDoTuChoi || '').trim().slice(0, 300);
  if (trangThai === 'Từ Chối') {
    if (!lyDo) throw loiNghiepVu('Vui lòng nhập lý do từ chối.');
    const capNhat = await PhieuUncGop.findOneAndUpdate(
      { _id: id, trangThai: 'Chờ Duyệt' },
      { $set: { trangThai: 'Từ Chối', lyDoTuChoi: lyDo, nguoiDuyet: nguoi, ngayDuyet: new Date() } },
      { new: true }
    ).lean();
    if (!capNhat) throw loiNghiepVu('Phiếu UNC gộp đã được xử lý trước đó.', 409);
    if (KhauTruCongNoKhach && phieu.maPhieuGop) {
      await KhauTruCongNoKhach.updateMany(
        { maPhieuGop: phieu.maPhieuGop, trangThai: 'Chờ Duyệt' },
        { $set: { trangThai: 'Từ Chối', lyDoTuChoi: lyDo, nguoiDuyet: nguoi, ngayDuyet: new Date() } }
      );
    }
    return capNhat;
  }

  const orderIds = (phieu.danhSachPhanBo || []).map(m => m.orderId);
  const docs = await Order.find({ _id: { $in: orderIds } }).lean();
  const docTheoId = new Map(docs.map(d => [String(d._id), d]));

  const keHoachCapNhat = [];
  for (const muc of phieu.danhSachPhanBo || []) {
    const don = docTheoId.get(String(muc.orderId));
    if (!don) {
      throw loiNghiepVu(`Không tìm thấy đơn hàng ${muc.maDon || muc.orderId} trong hệ thống.`, 404);
    }
    keHoachCapNhat.push(chuanBiCapNhatDonKhiDuyet(don, muc, phieu, nguoi));
  }

  for (const tacVu of keHoachCapNhat) {
    const ketQua = await Order.findOneAndUpdate(tacVu.filter, tacVu.update, { new: true, projection: { _id: 1 } }).lean();
    if (!ketQua) {
      throw loiNghiepVu('Dữ liệu một đơn hàng trong đợt vừa thay đổi. Vui lòng tải lại và duyệt lại.', 409);
    }
    if (typeof ghiLichSu === 'function') {
      const auditReq = req || { auth: { username: nguoi || 'Hệ thống' }, ip: '' };
      await ghiLichSu(tacVu.filter._id, auditReq, 'UPDATE', tacVu.changes, `Duyệt phiếu UNC gộp ${phieu.maPhieuGop}`);
    }
  }

  if (KhauTruCongNoKhach && phieu.maPhieuGop) {
    await KhauTruCongNoKhach.updateMany(
      { maPhieuGop: phieu.maPhieuGop, trangThai: 'Chờ Duyệt' },
      { $set: { trangThai: 'Đã Duyệt', nguoiDuyet: nguoi, ngayDuyet: new Date(), lyDoTuChoi: '' } }
    );
  }

  return PhieuUncGop.findOneAndUpdate(
    { _id: id, trangThai: 'Chờ Duyệt' },
    { $set: { trangThai: 'Đã Duyệt', nguoiDuyet: nguoi, ngayDuyet: new Date(), lyDoTuChoi: '' } },
    { new: true }
  ).lean();
}

module.exports = {
  loiNghiepVu,
  soTienDon,
  tinhConNoDonHang,
  tuDongPhanBoFifo,
  chuanHoaVaKiemTraPhanBo,
  kiemTraTrungUncGop,
  duyetPhieuUncGop,
  kiemTraNgay,
  tinhMaBamTepDataUrl,
  chuanHoaMaGiaoDich
};
