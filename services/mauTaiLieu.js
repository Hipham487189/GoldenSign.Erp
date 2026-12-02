const MauTaiLieu = require('../models/MauTaiLieu');

const MAU_MAC_DINH = [
  {
    maMacDinh: 'hop-dong-dich-vu',
    ten: 'Hợp đồng dịch vụ',
    loai: 'HOP_DONG',
    moTa: 'Mẫu hợp đồng cung cấp dịch vụ chữ ký số, phần mềm và hỗ trợ.',
    noiDung: `<div class="hd-head"><div class="hd-brand">GOLDENSIGN ERP</div><div><h1>HỢP ĐỒNG CUNG CẤP DỊCH VỤ</h1><p>Số: {{soTaiLieu}}</p></div></div>
<p>Hợp đồng được lập ngày {{ngayText}} giữa:</p>
<section class="hd-box"><h2>BÊN A · NHÀ CUNG CẤP</h2><p><b>Công ty:</b> CÔNG TY GOLDENSIGN</p><p><b>Người lập:</b> {{nguoiLap}}</p></section>
<section class="hd-box"><h2>BÊN B · KHÁCH HÀNG</h2><p><b>Đơn vị:</b> {{congTy}}</p><p><b>Người đại diện:</b> {{khachHang}}</p><p><b>MST:</b> {{mst}} · <b>Điện thoại:</b> {{dienThoai}}</p><p><b>Địa chỉ:</b> {{diaChi}}</p></section>
<h2>ĐIỀU 1 · NỘI DUNG VÀ GIÁ TRỊ</h2>{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div>
<h2>ĐIỀU 2 · GHI CHÚ VÀ ĐIỀU KHOẢN</h2><p>{{noiDung}}</p>
<h2>ĐIỀU 3 · THỜI HẠN VÀ PHƯƠNG THỨC THỰC HIỆN</h2><p>Hai bên thống nhất triển khai theo danh mục trên; thông tin chi tiết, lịch giao nhận và nghĩa vụ thanh toán được xác nhận trong hồ sơ kèm theo.</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÊN A</b><span>(Ký, đóng dấu)</span></div><div><b>ĐẠI DIỆN BÊN B</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'bang-gia-chuyen-nghiep',
    ten: 'Bảng giá chuyên nghiệp',
    loai: 'BANG_GIA',
    moTa: 'Bảng báo giá gọn, phù hợp gửi khách hàng qua email.',
    noiDung: `<div class="hd-head quote"><div class="hd-brand">GOLDENSIGN</div><div><h1>BẢNG BÁO GIÁ DỊCH VỤ</h1><p>{{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box hd-customer"><p><b>Kính gửi:</b> {{congTy}}</p><p><b>Khách hàng:</b> {{khachHang}} · <b>MST:</b> {{mst}}</p><p><b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p></section>
<p>GoldenSign trân trọng gửi tới Quý khách hàng bảng giá sản phẩm/dịch vụ như sau:</p>{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div>
<section class="hd-box"><h2>GHI CHÚ BÁO GIÁ</h2><p>{{noiDung}}</p><p>Báo giá có hiệu lực theo thời gian thỏa thuận giữa hai bên. Giá trên có thể thay đổi khi thông tin thuế, gói hoặc phạm vi dịch vụ thay đổi.</p></section>
<div class="hd-sign"><div><b>NGƯỜI BÁO GIÁ</b><span>{{nguoiLap}}</span></div><div><b>XÁC NHẬN KHÁCH HÀNG</b><span>(Ký tên)</span></div></div>`
  },
  {
    maMacDinh: 'hop-dong-gon',
    ten: 'Hợp đồng gọn',
    loai: 'HOP_DONG',
    moTa: 'Mẫu tối giản một trang cho giao dịch nhanh.',
    noiDung: `<div class="hd-head compact"><div><h1>THỎA THUẬN CUNG CẤP DỊCH VỤ</h1><p>{{soTaiLieu}} · {{ngayText}}</p></div></div>
<p>Bên A: <b>GOLDENSIGN</b></p><p>Bên B: <b>{{congTy}}</b> · Người đại diện: {{khachHang}} · MST: {{mst}}</p><p>Liên hệ: {{dienThoai}} · {{email}} · {{diaChi}}</p>
{{bangSanPham}}<div class="hd-total">TỔNG CỘNG: {{tongTien}}</div><p><b>Ghi chú:</b> {{noiDung}}</p><p>Hai bên đồng ý nội dung trên và ký xác nhận.</p>
<div class="hd-sign"><div><b>BÊN A</b><span>{{nguoiLap}}</span></div><div><b>BÊN B</b><span>{{khachHang}}</span></div></div>`
  }
];

function lamSachMau(value) {
  let html = String(value || '').trim();
  html = html.replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/javascript\s*:/gi, '');
  return html;
}

async function damBaoMauMacDinh() {
  for (const mau of MAU_MAC_DINH) {
    await MauTaiLieu.updateOne(
      { ten: mau.ten, loai: mau.loai },
      { $setOnInsert: { ...mau, nguoiTao: 'Hệ thống', macDinh: true } },
      { upsert: true }
    );
  }
}

module.exports = { MAU_MAC_DINH, lamSachMau, damBaoMauMacDinh };
