const crypto = require('node:crypto');

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function chuanHoaMaGiaoDich(giaTri) {
  const chuan = String(giaTri || '')
    .trim()
    .replace(/[\s\-_./]+/g, '')
    .toUpperCase();
  return chuan.length >= 4 ? chuan.slice(0, 100) : '';
}

function chuanHoaVanBanSoSanh(giaTri) {
  return String(giaTri || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tinhMaBamTepDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string') return '';
  const khop = /^data:(image\/[a-zA-Z0-9.+-]+|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl.trim());
  if (!khop || khop[2].length % 4 !== 0) return '';
  const buffer = Buffer.from(khop[2], 'base64');
  if (!buffer.length) return '';
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function chuanHoaNgayChuoi(giaTri) {
  if (giaTri instanceof Date && !Number.isNaN(giaTri.getTime())) {
    return giaTri.toISOString().slice(0, 10);
  }
  const chuoi = String(giaTri || '').trim();
  const khop = /^(\d{4}-\d{2}-\d{2})/.exec(chuoi);
  return khop ? khop[1] : '';
}

function taoRegexMaGiaoDichCu(maGiaoDichChuan) {
  if (!maGiaoDichChuan || maGiaoDichChuan.length > 64) return null;
  const pattern = maGiaoDichChuan
    .split('')
    .map(kyTu => escapeRegex(kyTu))
    .join('[\\s\\-_./]*');
  return new RegExp(`^\\s*${pattern}\\s*$`, 'i');
}

function taoKetQuaRong() {
  return {
    coTrung: false,
    chanCung: false,
    canXacNhan: false,
    danhSachTrung: [],
    thongBao: ''
  };
}

async function timPhieuUncTrung(Order, thongTin = {}) {
  if (typeof Order?.find !== 'function') return taoKetQuaRong();

  const orderId = String(thongTin.orderId || '').trim();
  const boQuaMaPhieu = String(thongTin.boQuaMaPhieu || '').trim();
  const boQuaPhieuCu = thongTin.boQuaPhieuCu === true;
  const soTienSo = Number(thongTin.soTien) || 0;
  const ngayChuan = chuanHoaNgayChuoi(thongTin.ngay);
  const nganHangChuan = chuanHoaVanBanSoSanh(thongTin.tenNganHang);
  const maGiaoDichChuan = chuanHoaMaGiaoDich(thongTin.maGiaoDich);
  const ghiChuChuan = chuanHoaVanBanSoSanh(thongTin.ghiChu);
  const maBam = /^[a-f0-9]{64}$/i.test(String(thongTin.maBamTep || '').trim())
    ? String(thongTin.maBamTep).trim().toLowerCase()
    : '';

  const dieuKienOr = [];
  if (maGiaoDichChuan) {
    dieuKienOr.push(
      { 'Mã Giao Dịch UNC Chuẩn': maGiaoDichChuan },
      { 'phieuUnc.maGiaoDichChuan': maGiaoDichChuan }
    );
    const regexCu = taoRegexMaGiaoDichCu(maGiaoDichChuan);
    if (regexCu) {
      dieuKienOr.push(
        { 'Mã Giao Dịch UNC': regexCu },
        { 'phieuUnc.maGiaoDich': regexCu }
      );
    }
  }
  if (maBam) {
    dieuKienOr.push(
      { 'Mã Băm Tệp UNC': maBam },
      { 'phieuUnc.maBamTep': maBam }
    );
  }
  if (soTienSo > 0 && /^\d{4}-\d{2}-\d{2}$/.test(ngayChuan)) {
    dieuKienOr.push(
      { 'Số Tiền UNC': soTienSo, 'Ngày Thanh Toán UNC': ngayChuan },
      { phieuUnc: { $elemMatch: { soTien: soTienSo, ngay: ngayChuan } } }
    );
  }

  if (!dieuKienOr.length) return taoKetQuaRong();

  const docs = await Order.find({ archivedAt: null, $or: dieuKienOr })
    .select({
      _id: 1,
      'Mã Đơn Hàng': 1,
      'Tên Công Ty ': 1,
      'Tên Khách Hàng': 1,
      MST: 1,
      'Số Tiền UNC': 1,
      'Ngày Thanh Toán UNC': 1,
      'Trạng Thái UNC': 1,
      'Tên Ngân Hàng UNC': 1,
      'Mã Giao Dịch UNC': 1,
      'Mã Giao Dịch UNC Chuẩn': 1,
      'Nội Dung UNC': 1,
      'Mã Băm Tệp UNC': 1,
      'phieuUnc.maPhieu': 1,
      'phieuUnc.soTien': 1,
      'phieuUnc.ngay': 1,
      'phieuUnc.trangThai': 1,
      'phieuUnc.tenNganHang': 1,
      'phieuUnc.maGiaoDich': 1,
      'phieuUnc.maGiaoDichChuan': 1,
      'phieuUnc.ghiChu': 1,
      'phieuUnc.maBamTep': 1
    })
    .limit(30)
    .maxTimeMS(10000)
    .lean();

  const danhSachTrung = [];
  for (const doc of docs) {
    const cungDon = Boolean(orderId && String(doc._id) === orderId);
    const maDon = String(doc['Mã Đơn Hàng'] || String(doc._id || '')).trim();
    const tenCongTy = String(doc['Tên Công Ty '] || doc['Tên Khách Hàng'] || '--').trim();
    const mst = String(doc.MST || '--').trim();

    const ungVien = [];
    if (Number(doc['Số Tiền UNC']) > 0) {
      ungVien.push({
        loai: 'cu',
        maPhieu: 'cu',
        soTien: Number(doc['Số Tiền UNC']) || 0,
        ngay: chuanHoaNgayChuoi(doc['Ngày Thanh Toán UNC']),
        trangThai: String(doc['Trạng Thái UNC'] || '').trim() || 'Chờ Duyệt',
        tenNganHang: String(doc['Tên Ngân Hàng UNC'] || '').trim(),
        maGiaoDich: String(doc['Mã Giao Dịch UNC'] || '').trim(),
        maGiaoDichChuan: doc['Mã Giao Dịch UNC Chuẩn'] || chuanHoaMaGiaoDich(doc['Mã Giao Dịch UNC']),
        ghiChu: String(doc['Nội Dung UNC'] || '').trim(),
        maBamTep: String(doc['Mã Băm Tệp UNC'] || '').trim().toLowerCase()
      });
    }
    if (Array.isArray(doc.phieuUnc)) {
      for (const item of doc.phieuUnc) {
        if (!item || typeof item !== 'object') continue;
        ungVien.push({
          loai: 'moi',
          maPhieu: String(item.maPhieu || '').trim(),
          soTien: Number(item.soTien) || 0,
          ngay: chuanHoaNgayChuoi(item.ngay),
          trangThai: String(item.trangThai || '').trim() || 'Chờ Duyệt',
          tenNganHang: String(item.tenNganHang || '').trim(),
          maGiaoDich: String(item.maGiaoDich || '').trim(),
          maGiaoDichChuan: item.maGiaoDichChuan || chuanHoaMaGiaoDich(item.maGiaoDich),
          ghiChu: String(item.ghiChu || '').trim(),
          maBamTep: String(item.maBamTep || '').trim().toLowerCase()
        });
      }
    }

    for (const uv of ungVien) {
      if (uv.trangThai === 'Từ Chối') continue;
      if (cungDon && ((uv.loai === 'cu' && boQuaPhieuCu) || (uv.loai === 'moi' && boQuaMaPhieu && uv.maPhieu === boQuaMaPhieu))) {
        continue;
      }

      const uvRef = uv.maGiaoDichChuan;
      const uvBank = chuanHoaVanBanSoSanh(uv.tenNganHang);
      const uvNote = chuanHoaVanBanSoSanh(uv.ghiChu);

      const trungMaGiaoDich = Boolean(maGiaoDichChuan && uvRef && maGiaoDichChuan === uvRef);
      const trungTep = Boolean(maBam && uv.maBamTep && maBam === uv.maBamTep);
      const khacMaGiaoDich = Boolean(maGiaoDichChuan && uvRef && maGiaoDichChuan !== uvRef);
      const trungSoTienNgay = Boolean(soTienSo > 0 && ngayChuan && uv.soTien === soTienSo && uv.ngay === ngayChuan);
      const trungNganHangHoacNoiDung = Boolean(
        (nganHangChuan && uvBank && nganHangChuan === uvBank)
        || (ghiChuChuan.length >= 6 && uvNote && ghiChuChuan === uvNote)
      );

      const lyDoTrung = [];
      if (trungMaGiaoDich) lyDoTrung.push('Trùng mã giao dịch');
      if (trungTep) lyDoTrung.push('Trùng tệp ảnh/PDF');

      let mucDo = '';
      if (trungMaGiaoDich || trungTep) {
        mucDo = 'cao';
      } else if (!khacMaGiaoDich && trungSoTienNgay && trungNganHangHoacNoiDung) {
        mucDo = 'nghi_ngo';
        lyDoTrung.push('Trùng số tiền, ngày và ngân hàng/nội dung');
      } else if (!khacMaGiaoDich && trungSoTienNgay && !maGiaoDichChuan && !uvRef && cungDon) {
        mucDo = 'nghi_ngo';
        lyDoTrung.push('Trùng số tiền và ngày trên cùng đơn');
      }

      if (!lyDoTrung.length) continue;

      danhSachTrung.push({
        orderId: String(doc._id),
        maDon,
        tenCongTy,
        mst,
        soTien: uv.soTien,
        ngay: uv.ngay,
        trangThai: uv.trangThai,
        tenNganHang: uv.tenNganHang,
        maGiaoDich: uv.maGiaoDich,
        cungDon,
        mucDo,
        lyDoTrung
      });
    }
  }

  danhSachTrung.sort((a, b) => {
    if (a.cungDon !== b.cungDon) return a.cungDon ? -1 : 1;
    if (a.mucDo !== b.mucDo) return a.mucDo === 'cao' ? -1 : 1;
    return String(b.ngay || '').localeCompare(String(a.ngay || ''));
  });

  const ketQuaTrung = danhSachTrung.slice(0, 10);
  const trungCungDon = ketQuaTrung.filter(item => item.cungDon);
  const chanCung = trungCungDon.some(
    item => item.mucDo === 'cao' || item.lyDoTrung.includes('Trùng số tiền, ngày và ngân hàng/nội dung')
  );
  const coTrung = ketQuaTrung.length > 0;
  const canXacNhan = !chanCung && coTrung;

  let thongBao = '';
  if (chanCung) {
    const lyDo = [...new Set(trungCungDon.flatMap(item => item.lyDoTrung))].join(', ');
    thongBao = `Phát hiện UNC trùng trên chính đơn hàng này (${lyDo}). Không thể gửi trùng.`;
  } else if (canXacNhan) {
    const maDons = [...new Set(ketQuaTrung.map(item => item.maDon))].slice(0, 3).join(', ');
    thongBao = `Phát hiện phiếu UNC có dấu hiệu trùng với đơn ${maDons}. Vui lòng kiểm tra và xác nhận lý do nếu đây là chuyển khoản gộp nhiều đơn.`;
  }

  return { coTrung, chanCung, canXacNhan, danhSachTrung: ketQuaTrung, thongBao };
}

async function kiemTraTrungUncTruocKhiLuu(Order, thongTin = {}) {
  const ketQua = await timPhieuUncTrung(Order, thongTin);
  if (!ketQua.coTrung) return null;

  if (ketQua.chanCung) {
    const err = new Error(ketQua.thongBao || 'Phiếu UNC bị trùng trên cùng đơn hàng.');
    err.statusCode = 409;
    err.code = 'UNC_TRUNG_CUNG_DON';
    err.data = ketQua;
    throw err;
  }

  const lyDo = String(thongTin.lyDoTrungUnc || '').trim();
  if (thongTin.xacNhanTrungUnc !== true || lyDo.length < 5 || lyDo.length > 300) {
    const err = new Error(
      'Phát hiện phiếu UNC có dấu hiệu trùng. Vui lòng tích xác nhận và nhập lý do (từ 5 đến 300 ký tự) để gửi lên Admin duyệt.'
    );
    err.statusCode = 409;
    err.code = 'UNC_TRUNG_CAN_XAC_NHAN';
    err.data = ketQua;
    throw err;
  }

  return {
    coTrung: true,
    mucDo: ketQua.danhSachTrung.some(item => item.mucDo === 'cao') ? 'cao' : 'nghi_ngo',
    lyDoXacNhan: lyDo,
    nguoiXacNhan: String(thongTin.nguoiGui || '').trim().slice(0, 120),
    thoiDiemXacNhan: new Date(),
    cacDonTrung: ketQua.danhSachTrung.slice(0, 10).map(item => ({
      maDon: item.maDon,
      tenCongTy: item.tenCongTy,
      mst: item.mst,
      soTien: item.soTien,
      ngay: item.ngay,
      trangThai: item.trangThai,
      lyDoTrung: item.lyDoTrung,
      cungDon: item.cungDon
    }))
  };
}

module.exports = {
  chuanHoaMaGiaoDich,
  chuanHoaVanBanSoSanh,
  tinhMaBamTepDataUrl,
  timPhieuUncTrung,
  kiemTraTrungUncTruocKhiLuu
};
