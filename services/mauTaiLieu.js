const MauTaiLieu = require('../models/MauTaiLieu');

const BIEN_MAU_TAI_LIEU = [
  { key: 'soTaiLieu', label: 'Số hợp đồng / hồ sơ' },
  { key: 'ngayText', label: 'Ngày tháng năm (chữ)' },
  { key: 'ngayHopDong', label: 'Ngày hợp đồng (DD/MM/YYYY)' },
  { key: 'ncc', label: 'Nhà cung cấp (NCC)' },
  { key: 'congTy', label: 'Tên công ty' },
  { key: 'mst', label: 'Mã số thuế' },
  { key: 'diaChi', label: 'Địa chỉ công ty' },
  { key: 'khachHang', label: 'Người đại diện' },
  { key: 'chucVu', label: 'Chức vụ' },
  { key: 'cccd', label: 'Số CCCD/CMND' },
  { key: 'dienThoai', label: 'Điện thoại' },
  { key: 'email', label: 'Email' },
  { key: 'soTaiKhoan', label: 'Số tài khoản' },
  { key: 'nganHang', label: 'Ngân hàng' },
  { key: 'bangSanPham', label: 'Bảng sản phẩm' },
  { key: 'tongTien', label: 'Tổng tiền (số)' },
  { key: 'tongTienChu', label: 'Tổng tiền (bằng chữ)' },
  { key: 'noiDung', label: 'Ghi chú / Điều khoản' },
  { key: 'nguoiLap', label: 'Người lập hồ sơ' }
];

const MAU_MAC_DINH = [
  {
    maMacDinh: 'hop-dong-dich-vu',
    ten: 'Hợp đồng dịch vụ',
    loai: 'HOP_DONG',
    ncc: '',
    nhomPhieu: 'Hợp đồng',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Mẫu hợp đồng cung cấp dịch vụ chữ ký số, phần mềm và hỗ trợ.',
    noiDung: `<div class="hd-head"><div class="hd-brand">GOLDENSIGN ERP</div><div><h1>HỢP ĐỒNG CUNG CẤP DỊCH VỤ</h1><p>Số: {{soTaiLieu}}</p></div></div>
<p>Hợp đồng được lập {{ngayText}} giữa:</p>
<section class="hd-box"><h2>BÊN A · ĐƠN VỊ TRIỂN KHAI</h2><p><b>Công ty:</b> CÔNG TY GOLDENSIGN</p><p><b>Người lập:</b> {{nguoiLap}}</p></section>
<section class="hd-box"><h2>BÊN B · KHÁCH HÀNG</h2><p><b>Đơn vị:</b> {{congTy}}</p><p><b>Người đại diện:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>CCCD:</b> {{cccd}}</p><p><b>MST:</b> {{mst}} · <b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p><p><b>Địa chỉ:</b> {{diaChi}}</p></section>
<h2>ĐIỀU 1 · NỘI DUNG VÀ GIÁ TRỊ</h2>{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<h2>ĐIỀU 2 · GHI CHÚ VÀ ĐIỀU KHOẢN</h2><p>{{noiDung}}</p>
<h2>ĐIỀU 3 · THỜI HẠN VÀ PHƯƠNG THỨC THỰC HIỆN</h2><p>Hai bên thống nhất triển khai theo danh mục trên; thông tin chi tiết, lịch giao nhận và nghĩa vụ thanh toán được xác nhận trong hồ sơ kèm theo.</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÊN A</b><span>(Ký, đóng dấu)</span></div><div><b>ĐẠI DIỆN BÊN B</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'bang-gia-chuyen-nghiep',
    ten: 'Bảng giá chuyên nghiệp',
    loai: 'BANG_GIA',
    ncc: '',
    nhomPhieu: 'Bảng giá',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Bảng báo giá gọn, phù hợp gửi khách hàng qua email.',
    noiDung: `<div class="hd-head quote"><div class="hd-brand">GOLDENSIGN</div><div><h1>BẢNG BÁO GIÁ DỊCH VỤ</h1><p>{{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box hd-customer"><p><b>Kính gửi:</b> {{congTy}}</p><p><b>Khách hàng:</b> {{khachHang}} · <b>MST:</b> {{mst}}</p><p><b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p><p><b>Địa chỉ:</b> {{diaChi}}</p></section>
<p>GoldenSign trân trọng gửi tới Quý khách hàng bảng giá sản phẩm/dịch vụ như sau:</p>{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<section class="hd-box"><h2>GHI CHÚ BÁO GIÁ</h2><p>{{noiDung}}</p><p>Báo giá có hiệu lực theo thời gian thỏa thuận giữa hai bên. Giá trên có thể thay đổi khi thông tin thuế, gói hoặc phạm vi dịch vụ thay đổi.</p></section>
<div class="hd-sign"><div><b>NGƯỜI BÁO GIÁ</b><span>{{nguoiLap}}</span></div><div><b>XÁC NHẬN KHÁCH HÀNG</b><span>(Ký tên)</span></div></div>`
  },
  {
    maMacDinh: 'bang-gia-so-sanh-de-xuat',
    ten: 'Bảng giá so sánh & đề xuất gói',
    loai: 'BANG_GIA',
    ncc: '',
    nhomPhieu: 'Bảng giá',
    thuTu: 2,
    macDinhChon: false,
    moTa: 'Bảng giá kèm điều kiện triển khai và thông tin chuyển khoản, phù hợp gửi doanh nghiệp.',
    noiDung: `<div class="hd-head quote"><div class="hd-brand">GOLDENSIGN · BÁO GIÁ</div><div><h1>BẢNG BÁO GIÁ & ĐỀ XUẤT GIẢI PHÁP</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box hd-customer"><h2>THÔNG TIN KHÁCH HÀNG</h2><p><b>Đơn vị:</b> {{congTy}} · <b>MST:</b> {{mst}}</p><p><b>Người liên hệ:</b> {{khachHang}} (${'{{chucVu}}'}) · <b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p><p><b>Địa chỉ:</b> {{diaChi}}</p></section>
<h2>1. CHI TIẾT BÁO GIÁ DỊCH VỤ</h2>{{bangSanPham}}<div class="hd-total">TỔNG THANH TOÁN: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<section class="hd-box"><h2>2. ĐIỀU KIỆN TRIỂN KHAI & THANH TOÁN</h2><p>• Thời gian cấp phát / kích hoạt: Trong ngày làm việc sau khi xác nhận đơn hàng & hồ sơ.</p><p>• Hình thức thanh toán: Chuyển khoản hoặc tiền mặt (${'{{soTaiKhoan}}'} · ${'{{nganHang}}'}).</p><p>• <b>Ghi chú riêng:</b> {{noiDung}}</p></section>
<div class="hd-sign"><div><b>CHUYÊN VIÊN TƯ VẤN</b><span>{{nguoiLap}}</span></div><div><b>ĐẠI DIỆN KHÁCH HÀNG</b><span>(Ký xác nhận)</span></div></div>`
  },
  {
    maMacDinh: 'hop-dong-gon',
    ten: 'Hợp đồng gọn',
    loai: 'HOP_DONG',
    ncc: '',
    nhomPhieu: 'Hợp đồng',
    thuTu: 3,
    macDinhChon: false,
    moTa: 'Mẫu tối giản một trang cho giao dịch nhanh.',
    noiDung: `<div class="hd-head compact"><div><h1>THỎA THUẬN CUNG CẤP DỊCH VỤ</h1><p>{{soTaiLieu}} · {{ngayText}}</p></div></div>
<p>Bên A: <b>GOLDENSIGN</b></p><p>Bên B: <b>{{congTy}}</b> · Người đại diện: {{khachHang}} ({{chucVu}}) · MST: {{mst}}</p><p>Liên hệ: {{dienThoai}} · {{email}} · {{diaChi}}</p>
{{bangSanPham}}<div class="hd-total">TỔNG CỘNG: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p><p><b>Ghi chú:</b> {{noiDung}}</p><p>Hai bên đồng ý nội dung trên và ký xác nhận.</p>
<div class="hd-sign"><div><b>BÊN A</b><span>{{nguoiLap}}</span></div><div><b>BÊN B</b><span>{{khachHang}}</span></div></div>`
  },
  {
    maMacDinh: 'fpt-hop-dong-dang-ky',
    ten: 'FPT - Hợp đồng & Phiếu đăng ký dịch vụ',
    loai: 'HOP_DONG',
    ncc: 'FPT',
    nhomPhieu: 'Hợp đồng',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Bộ hồ sơ 1 phiếu chuẩn dành cho nhà cung cấp FPT (Chữ ký số / Hóa đơn điện tử).',
    noiDung: `<div class="hd-head"><div class="hd-brand">FPT · GOLDENSIGN</div><div><h1>HỢP ĐỒNG & PHIẾU ĐĂNG KÝ DỊCH VỤ FPT</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>I. THÔNG TIN TỔ CHỨC / DOANH NGHIỆP ĐĂNG KÝ</h2>
<p><b>Tên công ty:</b> {{congTy}}</p>
<p><b>Mã số thuế:</b> {{mst}} · <b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p>
<p><b>Địa chỉ trụ sở:</b> {{diaChi}}</p>
<p><b>Người đại diện pháp luật:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>CCCD/CMND:</b> {{cccd}}</p>
<p><b>Tài khoản ngân hàng:</b> {{soTaiKhoan}} · {{nganHang}}</p></section>
<h2>II. CHI TIẾT GÓI DỊCH VỤ FPT ĐĂNG KÝ</h2>
{{bangSanPham}}<div class="hd-total">TỔNG THANH TOÁN: {{tongTien}}</div><p><i>Số tiền bằng chữ: {{tongTienChu}}</i></p>
<section class="hd-box"><h2>III. CAM KẾT VÀ ĐIỀU KHOẢN THỰC HIỆN</h2>
<p>1. Khách hàng xác nhận các thông tin kê khai trên là chính xác và hoàn toàn chịu trách nhiệm trước pháp luật.</p>
<p>2. Nhà cung cấp FPT và đơn vị triển khai tiến hành cấp phát dịch vụ đúng gói cước, thời hạn đã đăng ký.</p>
<p>3. <b>Ghi chú bổ sung:</b> {{noiDung}}</p></section>
<div class="hd-sign"><div><b>ĐẠI DIỆN ĐƠN VỊ TRIỂN KHAI</b><span>{{nguoiLap}}</span></div><div><b>ĐẠI DIỆN KHÁCH HÀNG</b><span>(Ký, ghi rõ họ tên & đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'one-phieu-dang-ky',
    ten: 'ONE - Phiếu đăng ký dịch vụ',
    loai: 'HOP_DONG',
    ncc: 'ONE',
    nhomPhieu: 'Phiếu đăng ký',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Phiếu 1/3 trong bộ hồ sơ nhà cung cấp ONE.',
    noiDung: `<div class="hd-head"><div class="hd-brand">ONE · PHIẾU 01/03</div><div><h1>PHIẾU ĐĂNG KÝ SỬ DỤNG DỊCH VỤ ONE</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>1. THÔNG TIN KHÁCH HÀNG ĐĂNG KÝ</h2>
<p><b>Tên đơn vị:</b> {{congTy}}</p>
<p><b>Mã số thuế:</b> {{mst}} · <b>Email nhận thông báo:</b> {{email}}</p>
<p><b>Địa chỉ giao dịch:</b> {{diaChi}}</p>
<p><b>Người đại diện:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>SĐT:</b> {{dienThoai}} · <b>CCCD:</b> {{cccd}}</p></section>
<h2>2. DANH MỤC GÓI ĐĂNG KÝ</h2>
{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ ĐĂNG KÝ: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<p><b>Ghi chú:</b> {{noiDung}}</p>
<div class="hd-sign"><div><b>NHÂN VIÊN TIẾP NHẬN</b><span>{{nguoiLap}}</span></div><div><b>XÁC NHẬN KHÁCH HÀNG</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'one-hop-dong-cung-cap',
    ten: 'ONE - Hợp đồng cung cấp dịch vụ',
    loai: 'HOP_DONG',
    ncc: 'ONE',
    nhomPhieu: 'Hợp đồng',
    thuTu: 2,
    macDinhChon: true,
    moTa: 'Phiếu 2/3 trong bộ hồ sơ nhà cung cấp ONE.',
    noiDung: `<div class="hd-head"><div class="hd-brand">ONE · PHIẾU 02/03</div><div><h1>HỢP ĐỒNG CUNG CẤP DỊCH VỤ</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>BÊN A · ĐƠN VỊ CUNG CẤP / TRIỂN KHAI</h2><p><b>Đơn vị:</b> CÔNG TY GOLDENSIGN (Đối tác phân phối dịch vụ ONE)</p><p><b>Đại diện thực hiện:</b> {{nguoiLap}}</p></section>
<section class="hd-box"><h2>BÊN B · BÊN SỬ DỤNG DỊCH VỤ</h2><p><b>Công ty:</b> {{congTy}}</p><p><b>MST:</b> {{mst}} · <b>Địa chỉ:</b> {{diaChi}}</p><p><b>Người đại diện:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>CCCD:</b> {{cccd}}</p><p><b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}} · <b>TK Ngân hàng:</b> {{soTaiKhoan}} ({{nganHang}})</p></section>
<h2>ĐIỀU 1 · PHẠM VI DỊCH VỤ & GIÁ TRỊ HỢP ĐỒNG</h2>
{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<h2>ĐIỀU 2 · QUYỀN VÀ NGHĨA VỤ HAI BÊN</h2>
<p>Bên A bàn giao đúng gói dịch vụ, hướng dẫn sử dụng và bảo hành theo chính sách của ONE. Bên B cung cấp đầy đủ hồ sơ pháp lý và thanh toán đúng hạn.</p>
<p><b>Điều khoản bổ sung:</b> {{noiDung}}</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÊN A</b><span>(Ký, đóng dấu)</span></div><div><b>ĐẠI DIỆN BÊN B</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'one-bien-ban-ban-giao',
    ten: 'ONE - Biên bản bàn giao & nghiệm thu',
    loai: 'HOP_DONG',
    ncc: 'ONE',
    nhomPhieu: 'Biên bản bàn giao',
    thuTu: 3,
    macDinhChon: true,
    moTa: 'Phiếu 3/3 trong bộ hồ sơ nhà cung cấp ONE.',
    noiDung: `<div class="hd-head"><div class="hd-brand">ONE · PHIẾU 03/03</div><div><h1>BIÊN BẢN BÀN GIAO & NGHIỆM THU DỊCH VỤ</h1><p>Kèm HĐ số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>THÔNG TIN BÊN NHẬN BÀN GIAO</h2>
<p><b>Đơn vị:</b> {{congTy}} · <b>MST:</b> {{mst}}</p>
<p><b>Người tiếp nhận:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>SĐT:</b> {{dienThoai}}</p>
<p><b>Địa chỉ bàn giao:</b> {{diaChi}}</p></section>
<h2>NỘI DUNG BÀN GIAO</h2>
{{bangSanPham}}<div class="hd-total">GIÁ TRỊ NGHIỆM THU: {{tongTien}}</div>
<p>Hai bên xác nhận đã bàn giao đầy đủ thiết bị/tài khoản kích hoạt, hướng dẫn vận hành và kiểm tra hoạt động ổn định. {{noiDung}}</p>
<div class="hd-sign"><div><b>BÊN GIAO</b><span>{{nguoiLap}}</span></div><div><b>BÊN NHẬN</b><span>{{khachHang}}</span></div></div>`
  },
  {
    maMacDinh: 'viettel-hop-dong',
    ten: 'VIETTEL - Hợp đồng cung cấp dịch vụ',
    loai: 'HOP_DONG',
    ncc: 'VIETTEL',
    nhomPhieu: 'Hợp đồng',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Phiếu 1/2 dành cho nhà cung cấp VIETTEL.',
    noiDung: `<div class="hd-head"><div class="hd-brand">VIETTEL · GOLDENSIGN</div><div><h1>HỢP ĐỒNG CUNG CẤP DỊCH VỤ VIETTEL</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>THÔNG TIN KHÁCH HÀNG (BÊN B)</h2>
<p><b>Tên tổ chức/doanh nghiệp:</b> {{congTy}}</p>
<p><b>Mã số thuế:</b> {{mst}} · <b>Địa chỉ:</b> {{diaChi}}</p>
<p><b>Đại diện:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>CCCD:</b> {{cccd}}</p>
<p><b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p></section>
<h2>CHI TIẾT DỊCH VỤ & CƯỚC PHÍ</h2>
{{bangSanPham}}<div class="hd-total">TỔNG CỘNG: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<p><b>Ghi chú điều khoản:</b> {{noiDung}}</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÊN A</b><span>{{nguoiLap}}</span></div><div><b>ĐẠI DIỆN BÊN B</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'viettel-ban-giao',
    ten: 'VIETTEL - Phiếu yêu cầu & bàn giao',
    loai: 'HOP_DONG',
    ncc: 'VIETTEL',
    nhomPhieu: 'Biên bản bàn giao',
    thuTu: 2,
    macDinhChon: true,
    moTa: 'Phiếu 2/2 dành cho nhà cung cấp VIETTEL.',
    noiDung: `<div class="hd-head"><div class="hd-brand">VIETTEL · BÀN GIAO</div><div><h1>PHIẾU YÊU CẦU & BÀN GIAO DỊCH VỤ</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><p><b>Khách hàng:</b> {{congTy}} · <b>MST:</b> {{mst}}</p><p><b>Người nhận:</b> {{khachHang}} · <b>SĐT:</b> {{dienThoai}} · <b>Địa chỉ:</b> {{diaChi}}</p></section>
{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div>
<p>Xác nhận đã tiếp nhận yêu cầu và bàn giao dịch vụ theo đúng thông tin trên. {{noiDung}}</p>
<div class="hd-sign"><div><b>NGƯỜI BÀN GIAO</b><span>{{nguoiLap}}</span></div><div><b>NGƯỜI NHẬN</b><span>{{khachHang}}</span></div></div>`
  },
  {
    maMacDinh: 'vnpt-hop-dong',
    ten: 'VNPT - Hợp đồng dịch vụ chữ ký số / HĐĐT',
    loai: 'HOP_DONG',
    ncc: 'VNPT',
    nhomPhieu: 'Hợp đồng',
    thuTu: 1,
    macDinhChon: true,
    moTa: 'Phiếu 1/2 dành cho nhà cung cấp VNPT.',
    noiDung: `<div class="hd-head"><div class="hd-brand">VNPT · GOLDENSIGN</div><div><h1>HỢP ĐỒNG CUNG CẤP DỊCH VỤ VNPT</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><h2>THÔNG TIN BÊN SỬ DỤNG DỊCH VỤ</h2>
<p><b>Đơn vị:</b> {{congTy}} · <b>MST:</b> {{mst}}</p>
<p><b>Địa chỉ:</b> {{diaChi}}</p>
<p><b>Đại diện:</b> {{khachHang}} · <b>Chức vụ:</b> {{chucVu}} · <b>CCCD:</b> {{cccd}}</p>
<p><b>Điện thoại:</b> {{dienThoai}} · <b>Email:</b> {{email}}</p></section>
<h2>NỘI DUNG DỊCH VỤ</h2>
{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div><p><i>Bằng chữ: {{tongTienChu}}</i></p>
<p><b>Ghi chú:</b> {{noiDung}}</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÊN A</b><span>{{nguoiLap}}</span></div><div><b>ĐẠI DIỆN BÊN B</b><span>(Ký, đóng dấu)</span></div></div>`
  },
  {
    maMacDinh: 'vnpt-bien-ban-ban-giao',
    ten: 'VNPT - Biên bản bàn giao thiết bị',
    loai: 'HOP_DONG',
    ncc: 'VNPT',
    nhomPhieu: 'Biên bản bàn giao',
    thuTu: 2,
    macDinhChon: true,
    moTa: 'Phiếu 2/2 dành cho nhà cung cấp VNPT.',
    noiDung: `<div class="hd-head"><div class="hd-brand">VNPT · BÀN GIAO</div><div><h1>BIÊN BẢN BÀN GIAO THIẾT BỊ & DỊCH VỤ</h1><p>Số: {{soTaiLieu}} · {{ngayText}}</p></div></div>
<section class="hd-box"><p><b>Đơn vị:</b> {{congTy}} · <b>MST:</b> {{mst}}</p><p><b>Người tiếp nhận:</b> {{khachHang}} · <b>SĐT:</b> {{dienThoai}} · <b>Địa chỉ:</b> {{diaChi}}</p></section>
{{bangSanPham}}<div class="hd-total">TỔNG GIÁ TRỊ: {{tongTien}}</div>
<p>Hai bên đã kiểm tra và xác nhận bàn giao đầy đủ gói dịch vụ theo danh mục trên. {{noiDung}}</p>
<div class="hd-sign"><div><b>ĐẠI DIỆN BÀN GIAO</b><span>{{nguoiLap}}</span></div><div><b>ĐẠI DIỆN TIẾP NHẬN</b><span>{{khachHang}}</span></div></div>`
  }
];

function lamSachMau(value) {
  let html = String(value || '').trim();
  html = html.replace(/<\s*(script|iframe|object|embed)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '');
  html = html.replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  html = html.replace(/javascript\s*:/gi, '');
  return html;
}

let dangDamBaoMauPromise = null;

async function damBaoMauMacDinh() {
  if (dangDamBaoMauPromise) return dangDamBaoMauPromise;
  dangDamBaoMauPromise = (async () => {
    for (const mau of MAU_MAC_DINH) {
      const tonTai = await MauTaiLieu.exists({ ten: mau.ten, loai: mau.loai });
      if (!tonTai) {
        await MauTaiLieu.updateOne(
          { ten: mau.ten, loai: mau.loai },
          { $setOnInsert: { ...mau, nguoiTao: 'Hệ thống', macDinh: true } },
          { upsert: true }
        );
      }
    }
  })().finally(() => {
    dangDamBaoMauPromise = null;
  });
  return dangDamBaoMauPromise;
}

module.exports = { BIEN_MAU_TAI_LIEU, MAU_MAC_DINH, lamSachMau, damBaoMauMacDinh };
