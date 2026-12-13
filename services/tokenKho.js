const mongoose = require('mongoose');
const TokenKho = require('../models/TokenKho');
const TokenGiaoDich = require('../models/TokenGiaoDich');
const Employee = require('../models/Employee');
const SanPham = require('../models/SanPham');
const { taoBoLocSanPhamConApDung } = require('./sanPhamHetHan');

const chuanHoa = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/Đ/g, 'D').replace(/đ/g, 'd').toUpperCase().trim();
const soNguyen = (value, ten, toiDa = 1000000) => {
  const so = Number(value);
  if (!Number.isSafeInteger(so) || so < 1 || so > toiDa) throw new Error(`${ten} phải từ 1 đến ${toiDa.toLocaleString('vi-VN')}.`);
  return so;
};

async function kiemTraNccChuKySo(nhaCungCap) {
  const ncc = String(nhaCungCap || '').trim();
  const regexLoai = /^\s*CHỮ KÝ SỐ\s*$/i;
  const hopLe = await SanPham.exists({
    $and: [
      { $or: [{ 'LOẠI SẢN PHẨM': regexLoai }, { 'Loại Sản Phẩm': regexLoai }] },
      { NCC: new RegExp(`^\\s*${ncc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i') },
      taoBoLocSanPhamConApDung()
    ]
  });
  if (!hopLe) throw new Error('Vui lòng chọn nhà cung cấp thuộc sản phẩm Chữ Ký Số đang áp dụng.');
}

async function themNhatKyToken(data) {
  return TokenGiaoDich.create(data);
}

async function nhapToken(data, nguoiDung) {
  const nhaCungCap = String(data.nhaCungCap || '').trim();
  if (!nhaCungCap || nhaCungCap.length > 200) throw new Error('Nhà cung cấp không hợp lệ.');
  await kiemTraNccChuKySo(nhaCungCap);
  const soLuong = soNguyen(data.soLuong, 'Số lượng token');
  const donGia = Number(data.donGia || 0);
  if (!Number.isFinite(donGia) || donGia < 0) throw new Error('Đơn giá token không hợp lệ.');
  return themNhatKyToken({
    loai: 'NHAP',
    nhaCungCap,
    soLuong,
    donGia,
    thanhTien: Math.round(donGia * soLuong),
    ngayNhap: data.ngayNhap ? new Date(data.ngayNhap) : new Date(),
    trangThaiNhap: 'CHO_NHAN',
    ngayNhanKho: null,
    soHoaDon: String(data.soHoaDon || '').trim().slice(0, 100),
    trangThaiUnc: ['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'].includes(data.trangThaiUnc) ? data.trangThaiUnc : 'CHUA_CO',
    soPhieuUnc: String(data.soPhieuUnc || '').trim().slice(0, 100),
    ngayThanhToanUnc: data.ngayThanhToanUnc ? new Date(data.ngayThanhToanUnc) : null,
    noiDungUnc: String(data.noiDungUnc || '').trim().slice(0, 500),
    tepUnc: String(data.tepUnc || '').trim(),
    ghiChu: String(data.ghiChu || '').trim().slice(0, 2000),
    nguoiTaoId: nguoiDung?._id || null,
    nguoiTao: nguoiDung?.employeeId?.name || nguoiDung?.username || ''
  });
}

async function nhanTokenVaoKho(id, nguoiDung) {
  if (!mongoose.isValidObjectId(id)) throw new Error('Phiếu nhập token không hợp lệ.');
  const tenNguoiNhan = nguoiDung?.employeeId?.name || nguoiDung?.username || 'Hệ thống';
  const phieu = await TokenGiaoDich.findOneAndUpdate(
    { _id: id, loai: 'NHAP', trangThaiNhap: 'CHO_NHAN' },
    { $set: { trangThaiNhap: 'DA_NHAP', ngayNhanKho: new Date(), nguoiNhanKho: tenNguoiNhan } },
    { returnDocument: 'after' }
  );
  if (!phieu) throw new Error('Phiếu đã nhập kho hoặc không còn ở trạng thái Chờ Nhận.');
  try {
    await TokenKho.findOneAndUpdate(
      { nhaCungCap: phieu.nhaCungCap },
      { $inc: { tongNhap: phieu.soLuong, tonCongTy: phieu.soLuong }, $setOnInsert: { nhaCungCap: phieu.nhaCungCap } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
    );
    return phieu;
  } catch (error) {
    await TokenGiaoDich.updateOne(
      { _id: phieu._id, trangThaiNhap: 'DA_NHAP' },
      { $set: { trangThaiNhap: 'CHO_NHAN', ngayNhanKho: null, nguoiNhanKho: '' } }
    );
    throw error;
  }
}

async function capPhatToken({ nhaCungCap, employeeId, soLuong, ghiChu }, nguoiDung) {
  const ncc = String(nhaCungCap || '').trim();
  await kiemTraNccChuKySo(ncc);
  const sl = soNguyen(soLuong, 'Số lượng cấp phát');
  if (!mongoose.isValidObjectId(employeeId)) throw new Error('Nhân viên nhận token không hợp lệ.');
  const nhanVien = await Employee.findOne({ _id: employeeId, isActive: { $ne: false } }).select('name').lean();
  if (!nhanVien) throw new Error('Nhân viên nhận token không tồn tại hoặc đã ngừng hoạt động.');
  const duongDan = `tonNhanVien.${employeeId}.soLuong`;
  const kho = await TokenKho.findOneAndUpdate(
    { nhaCungCap: ncc, tonCongTy: { $gte: sl } },
    { $inc: { tonCongTy: -sl, [duongDan]: sl } },
    { returnDocument: 'after' }
  );
  if (!kho) throw new Error(`Kho ${ncc} không đủ token để cấp phát.`);
  try {
    return await themNhatKyToken({
      loai: 'CAP_PHAT', nhaCungCap: ncc, soLuong: sl, employeeId: nhanVien._id,
      tenNhanVien: nhanVien.name, ghiChu: String(ghiChu || '').trim().slice(0, 2000),
      nguoiTaoId: nguoiDung?._id || null, nguoiTao: nguoiDung?.employeeId?.name || nguoiDung?.username || ''
    });
  } catch (error) {
    await TokenKho.updateOne(
      { _id: kho._id },
      { $inc: { tonCongTy: sl, [duongDan]: -sl } }
    );
    throw error;
  }
}

function dongTokenChoDon(donHang) {
  const dong = Array.isArray(donHang.chiTietSanPham) && donHang.chiTietSanPham.length
    ? donHang.chiTietSanPham
    : [{
        loaiSanPham: donHang['Loại Sản Phẩm'],
        ncc: donHang.NCC,
        hinhThuc: donHang['Hình Thức'],
        soLuong: 1
      }];
  const gom = new Map();
  dong.forEach((item, index) => {
    const loai = chuanHoa(item.loaiSanPham);
    const hinhThuc = chuanHoa(item.hinhThuc);
    if (!loai.includes('CHU KY SO') || (!hinhThuc.includes('DANG KY MOI') && !hinhThuc.includes('LIEN KET'))) return;
    const nhaCungCap = String(item.ncc || '').trim();
    if (!nhaCungCap) throw new Error('Đơn chữ ký số thiếu nhà cung cấp để xác định kho token.');
    const soLuong = soNguyen(item.soLuong || 1, `Số lượng token dòng ${index + 1}`, 1000);
    gom.set(nhaCungCap, (gom.get(nhaCungCap) || 0) + soLuong);
  });
  return [...gom].map(([nhaCungCap, soLuong]) => ({ nhaCungCap, soLuong }));
}

async function truTokenChoDon(donHang, nhanVienId, maDonHang) {
  const canDung = dongTokenChoDon(donHang);
  if (!canDung.length) return [];
  const khoQuanLy = await TokenKho.find({
    nhaCungCap: { $in: canDung.map(item => item.nhaCungCap) }
  }).select('nhaCungCap').lean();
  const tapNccQuanLy = new Set(khoQuanLy.map(item => item.nhaCungCap));
  const canTru = canDung.filter(item => tapNccQuanLy.has(item.nhaCungCap));
  if (!canTru.length) return [];
  if (!mongoose.isValidObjectId(nhanVienId)) {
    throw new Error('Đơn chữ ký số cần chọn nhân viên đăng ký đang hoạt động để trừ token.');
  }
  const nhanVien = await Employee.findOne({ _id: nhanVienId, isActive: { $ne: false } }).select('name').lean();
  if (!nhanVien) throw new Error('Nhân viên đăng ký không tồn tại hoặc đã ngừng hoạt động.');
  const daTru = [];
  try {
    for (const item of canTru) {
      const duongDan = `tonNhanVien.${nhanVienId}.soLuong`;
      const kho = await TokenKho.findOneAndUpdate(
        { nhaCungCap: item.nhaCungCap, [duongDan]: { $gte: item.soLuong } },
        { $inc: { [duongDan]: -item.soLuong, tongSuDung: item.soLuong } },
        { returnDocument: 'after' }
      );
      if (!kho) throw new Error(`Token ${item.nhaCungCap} của ${nhanVien.name} không đủ. Tồn hiện tại không đáp ứng ${item.soLuong} token.`);
      daTru.push(item);
      await themNhatKyToken({
        loai: 'SU_DUNG',
        nhaCungCap: item.nhaCungCap,
        soLuong: item.soLuong,
        employeeId: nhanVien._id,
        tenNhanVien: nhanVien.name,
        maDonHang,
        khoaDongToken: `${maDonHang}:${item.nhaCungCap}:SU_DUNG`,
        nguoiTao: nhanVien.name
      });
    }
    return daTru;
  } catch (error) {
    await Promise.all(daTru.map(async item => {
      await TokenKho.updateOne(
        { nhaCungCap: item.nhaCungCap },
        { $inc: { [`tonNhanVien.${nhanVienId}.soLuong`]: item.soLuong, tongSuDung: -item.soLuong } }
      );
      await TokenGiaoDich.deleteOne({
        loai: 'SU_DUNG', maDonHang, nhaCungCap: item.nhaCungCap, employeeId: nhanVienId
      });
    }));
    throw error;
  }
}

async function hoanTokenDon(maDonHang) {
  const giaoDich = await TokenGiaoDich.find({ loai: 'SU_DUNG', maDonHang }).lean();
  for (const item of giaoDich) {
    if (!item.employeeId) continue;
    await TokenKho.updateOne(
      { nhaCungCap: item.nhaCungCap },
      { $inc: { [`tonNhanVien.${item.employeeId}.soLuong`]: item.soLuong, tongSuDung: -item.soLuong } }
    );
  }
  if (giaoDich.length) {
    await TokenGiaoDich.updateMany(
      { loai: 'SU_DUNG', maDonHang },
      { $set: { loai: 'HOAN_TRA', ghiChu: 'Hoàn token do không thể lưu đơn hàng.' } }
    );
  }
}

function taoNgayCapNhat(rawDate, baseDate) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') return null;
  const text = String(rawDate).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) throw new Error('Ngày giao dịch không hợp lệ.');
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const goc = baseDate ? new Date(baseDate) : null;
  const validGoc = goc && !Number.isNaN(goc.getTime()) ? goc : null;
  const ketQua = new Date(
    y,
    m - 1,
    d,
    validGoc ? validGoc.getHours() : 0,
    validGoc ? validGoc.getMinutes() : 0,
    validGoc ? validGoc.getSeconds() : 0,
    validGoc ? validGoc.getMilliseconds() : 0
  );
  if (ketQua.getFullYear() !== y || ketQua.getMonth() !== m - 1 || ketQua.getDate() !== d) {
    throw new Error('Ngày giao dịch không hợp lệ.');
  }
  return ketQua;
}

async function suaGiaoDichToken(id, data, nguoiDung) {
  if (!mongoose.isValidObjectId(id)) throw new Error('Mã giao dịch token không hợp lệ.');
  const phieuCu = await TokenGiaoDich.findById(id).lean();
  if (!phieuCu) throw new Error('Không tìm thấy giao dịch token.');
  const ngayMoi = taoNgayCapNhat(data.ngayGiaoDich || data.ngayNhap, phieuCu.createdAt);

  if (phieuCu.loai === 'NHAP') {
    const soLuong = soNguyen(data.soLuong, 'Số lượng token');
    const donGia = Number(data.donGia || 0);
    if (!Number.isFinite(donGia) || donGia < 0) throw new Error('Đơn giá token không hợp lệ.');
    const thanhTien = Math.round(donGia * soLuong);
    const daNhapKho = (phieuCu.trangThaiNhap || 'DA_NHAP') !== 'CHO_NHAN';
    const chenhLech = soLuong - Number(phieuCu.soLuong || 0);

    let daCapNhatKho = false;
    if (daNhapKho && chenhLech !== 0) {
      const dieuKienKho = {
        nhaCungCap: phieuCu.nhaCungCap,
        ...(chenhLech < 0 ? { tonCongTy: { $gte: -chenhLech } } : {})
      };
      const kho = await TokenKho.findOneAndUpdate(
        dieuKienKho,
        { $inc: { tongNhap: chenhLech, tonCongTy: chenhLech } },
        { returnDocument: 'after' }
      );
      if (!kho) {
        throw new Error('Không thể giảm số lượng nhập vì tồn tại công ty hiện không đủ để trừ phần chênh lệch.');
      }
      daCapNhatKho = true;
    }

    const capNhat = {
      soLuong,
      donGia,
      thanhTien,
      soHoaDon: String(data.soHoaDon ?? phieuCu.soHoaDon ?? '').trim().slice(0, 100),
      soPhieuUnc: String(data.soPhieuUnc ?? phieuCu.soPhieuUnc ?? '').trim().slice(0, 100),
      ghiChu: String(data.ghiChu ?? phieuCu.ghiChu ?? '').trim().slice(0, 2000),
      updatedAt: new Date()
    };
    if (ngayMoi) {
      capNhat.ngayNhap = ngayMoi;
      capNhat.createdAt = ngayMoi;
    }
    if (data.ngayThanhToanUnc !== undefined) {
      capNhat.ngayThanhToanUnc = data.ngayThanhToanUnc ? new Date(data.ngayThanhToanUnc) : null;
    }
    if (data.trangThaiUnc !== undefined) {
      if (!['CHUA_CO', 'CHO_DUYET', 'DA_DUYET', 'DA_THANH_TOAN', 'TU_CHOI'].includes(data.trangThaiUnc)) {
        if (daCapNhatKho) {
          await TokenKho.updateOne({ nhaCungCap: phieuCu.nhaCungCap }, { $inc: { tongNhap: -chenhLech, tonCongTy: -chenhLech } });
        }
        throw new Error('Trạng thái UNC không hợp lệ.');
      }
      capNhat.trangThaiUnc = data.trangThaiUnc;
    }

    try {
      const capNhatPhieu = await TokenGiaoDich.findByIdAndUpdate(
        id,
        { $set: capNhat },
        { returnDocument: 'after', timestamps: false }
      ).lean();
      return { ...capNhatPhieu, coTepUnc: Boolean(capNhatPhieu.tepUnc), tepUnc: undefined };
    } catch (error) {
      if (daCapNhatKho) {
        await TokenKho.updateOne({ nhaCungCap: phieuCu.nhaCungCap }, { $inc: { tongNhap: -chenhLech, tonCongTy: -chenhLech } });
      }
      throw error;
    }
  }

  if (phieuCu.loai === 'CAP_PHAT') {
    const soLuong = soNguyen(data.soLuong, 'Số lượng cấp phát');
    const chenhLech = soLuong - Number(phieuCu.soLuong || 0);
    const duongDan = `tonNhanVien.${phieuCu.employeeId}.soLuong`;

    let daCapNhatKho = false;
    if (chenhLech !== 0) {
      if (!phieuCu.employeeId) throw new Error('Giao dịch cấp phát thiếu mã nhân viên để điều chỉnh tồn kho.');
      const dieuKienKho = chenhLech > 0
        ? { nhaCungCap: phieuCu.nhaCungCap, tonCongTy: { $gte: chenhLech } }
        : { nhaCungCap: phieuCu.nhaCungCap, [duongDan]: { $gte: -chenhLech } };
      const kho = await TokenKho.findOneAndUpdate(
        dieuKienKho,
        { $inc: { tonCongTy: -chenhLech, [duongDan]: chenhLech } },
        { returnDocument: 'after' }
      );
      if (!kho) {
        throw new Error(chenhLech > 0
          ? `Kho ${phieuCu.nhaCungCap} không đủ tồn công ty để tăng thêm ${chenhLech} token.`
          : `Nhân viên ${phieuCu.tenNhanVien || ''} không đủ tồn để giảm ${-chenhLech} token.`);
      }
      daCapNhatKho = true;
    }

    const capNhat = {
      soLuong,
      ghiChu: String(data.ghiChu ?? phieuCu.ghiChu ?? '').trim().slice(0, 2000),
      updatedAt: new Date()
    };
    if (ngayMoi) capNhat.createdAt = ngayMoi;

    try {
      const capNhatPhieu = await TokenGiaoDich.findByIdAndUpdate(
        id,
        { $set: capNhat },
        { returnDocument: 'after', timestamps: false }
      ).lean();
      return capNhatPhieu;
    } catch (error) {
      if (daCapNhatKho) {
        await TokenKho.updateOne({ nhaCungCap: phieuCu.nhaCungCap }, { $inc: { tonCongTy: chenhLech, [duongDan]: -chenhLech } });
      }
      throw error;
    }
  }

  const capNhat = {
    ghiChu: String(data.ghiChu ?? phieuCu.ghiChu ?? '').trim().slice(0, 2000),
    updatedAt: new Date()
  };
  if (ngayMoi) capNhat.createdAt = ngayMoi;

  return TokenGiaoDich.findByIdAndUpdate(
    id,
    { $set: capNhat },
    { returnDocument: 'after', timestamps: false }
  ).lean();
}

module.exports = { nhapToken, nhanTokenVaoKho, capPhatToken, truTokenChoDon, hoanTokenDon, dongTokenChoDon, suaGiaoDichToken };
