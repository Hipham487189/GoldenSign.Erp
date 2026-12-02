(function () {
  const state = {
    templates: [],
    template: null,
    fields: {
      soTaiLieu: `HD-${new Date().getFullYear()}-001`,
      ngayLap: new Date().toISOString().slice(0, 10),
      khachHang: '',
      congTy: '',
      mst: '',
      diaChi: '',
      dienThoai: '',
      email: '',
      noiDung: 'Các điều kiện thanh toán, thời hạn giao hàng và phạm vi hỗ trợ được hai bên thống nhất khi ký xác nhận.',
      nguoiLap: ''
    },
    items: [],
    page: 1
  };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const tien = value => `${Number(value || 0).toLocaleString('vi-VN')} đ`;
  const canManage = () => currentUser?.role?.name === 'Admin' || (currentUser?.role?.permissions || []).includes('manage_orders');
  const api = async (url, options = {}) => {
    const response = await fetch(url, options);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xử lý yêu cầu.');
    return result;
  };
  const ngayText = value => {
    const [year, month, day] = String(value || '').split('-');
    return year && month && day ? `ngày ${day} tháng ${month} năm ${year}` : 'ngày .... tháng .... năm ....';
  };
  const docTepMauWord = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Không thể đọc file Word.'));
    reader.readAsDataURL(file);
  });

  window.renderContractBuilder = async function () {
    const box = document.getElementById('mainContainerBox');
    state.fields.nguoiLap = state.fields.nguoiLap || currentUser?.employee?.name || currentUser?.username || '';
    box.innerHTML = '<div class="contract-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tải mẫu hợp đồng...</div>';
    try {
      await taiMauTaiLieu();
      veTrang();
      if (state.templates.length) await chonMau(state.templates[0]._id);
    } catch (error) {
      box.innerHTML = `<div class="contract-empty error"><i class="fa-solid fa-circle-exclamation"></i><b>Không thể tải trang tài liệu</b><span>${esc(error.message)}</span></div>`;
    }
  };

  async function taiMauTaiLieu() {
    const result = await api('/api/contracts/templates?page=1&limit=100');
    state.templates = result.data.items;
  }

  function veTrang() {
    document.getElementById('mainContainerBox').innerHTML = `
      <section class="contract-shell">
        <div class="contract-hero">
          <div><span class="contract-kicker"><i class="fa-solid fa-file-signature"></i> Trung tâm tài liệu bán hàng</span><h2>Hợp đồng & Bảng giá</h2><p>Tạo, xem trước và xuất tài liệu nhanh từ dữ liệu khách hàng, sản phẩm hiện có.</p></div>
          <div class="contract-hero-actions">${canManage() ? '<button class="contract-btn contract-btn-light" onclick="moQuanLyMauTaiLieu()"><i class="fa-solid fa-layer-group"></i> Quản lý mẫu</button>' : ''}<button class="contract-btn contract-btn-primary" onclick="xuatPdfTaiLieu()"><i class="fa-solid fa-file-pdf"></i> Xuất PDF</button><button class="contract-btn contract-btn-white" onclick="xuatWordTaiLieu()"><i class="fa-solid fa-file-word"></i> Xuất Word</button></div>
        </div>
        <div class="contract-workspace">
          <aside class="contract-config">
            <div class="contract-step"><span>01</span><div><b>Chọn mẫu tài liệu</b><small>Dùng mẫu đã duyệt hoặc tự tạo</small></div></div>
            <label class="contract-field">Loại / mẫu
              <select id="contractTemplate" onchange="chonMau(this.value)">${state.templates.map(item => `<option value="${item._id}" ${item._id === state.template?._id ? 'selected' : ''}>${item.loai === 'BANG_GIA' ? 'Bảng giá' : 'Hợp đồng'} · ${esc(item.ten)}</option>`).join('')}</select>
            </label>
            <div class="contract-field-row"><label class="contract-field">Số tài liệu<input id="contractNumber" value="${esc(state.fields.soTaiLieu)}" oninput="capNhatTaiLieu('soTaiLieu',this.value)"></label><label class="contract-field">Ngày lập<input id="contractDate" type="date" value="${esc(state.fields.ngayLap)}" onchange="capNhatTaiLieu('ngayLap',this.value)"></label></div>
            <div class="contract-step"><span>02</span><div><b>Thông tin khách hàng</b><small>Tìm theo tên, MST hoặc số điện thoại</small></div></div>
            <div class="contract-search-wrap"><i class="fa-solid fa-magnifying-glass"></i><input id="contractCustomerSearch" placeholder="Tìm khách hàng..." oninput="timKhachTaiLieu(this.value)" autocomplete="off"><div class="contract-suggestions" id="contractCustomerSuggestions" hidden></div></div>
            <label class="contract-field">Công ty / đơn vị<input value="${esc(state.fields.congTy)}" oninput="capNhatTaiLieu('congTy',this.value)"></label>
            <div class="contract-field-row"><label class="contract-field">Người đại diện<input value="${esc(state.fields.khachHang)}" oninput="capNhatTaiLieu('khachHang',this.value)"></label><label class="contract-field">MST<input value="${esc(state.fields.mst)}" oninput="capNhatTaiLieu('mst',this.value)"></label></div>
            <div class="contract-field-row"><label class="contract-field">Điện thoại<input value="${esc(state.fields.dienThoai)}" oninput="capNhatTaiLieu('dienThoai',this.value)"></label><label class="contract-field">Email<input value="${esc(state.fields.email)}" oninput="capNhatTaiLieu('email',this.value)"></label></div>
            <label class="contract-field">Địa chỉ<textarea rows="2" oninput="capNhatTaiLieu('diaChi',this.value)">${esc(state.fields.diaChi)}</textarea></label>
            <div class="contract-step"><span>03</span><div><b>Ghi chú & thông tin thêm</b><small>Nội dung hiển thị trong tài liệu</small></div></div>
            <label class="contract-field">Người lập<input value="${esc(state.fields.nguoiLap)}" oninput="capNhatTaiLieu('nguoiLap',this.value)"></label>
            <label class="contract-field">Nội dung / điều khoản<textarea rows="4" oninput="capNhatTaiLieu('noiDung',this.value)">${esc(state.fields.noiDung)}</textarea></label>
          </aside>
          <main class="contract-main">
            <section class="contract-products">
              <div class="contract-section-head"><div><span>Sản phẩm / dịch vụ</span><h3>Danh mục tài liệu</h3></div><button class="contract-link-btn" onclick="themDongTaiLieu()"><i class="fa-solid fa-plus"></i> Thêm dòng</button></div>
              <div class="contract-product-search"><i class="fa-solid fa-box-open"></i><input id="contractProductSearch" placeholder="Tìm sản phẩm, gói dịch vụ, NCC..." oninput="timSanPhamTaiLieu(this.value)" autocomplete="off"><div class="contract-suggestions" id="contractProductSuggestions" hidden></div></div>
              <div class="contract-table-wrap"><table><thead><tr><th>Sản phẩm / dịch vụ</th><th>NCC</th><th style="width:80px">SL</th><th style="width:90px">ĐVT</th><th style="width:130px">Đơn giá</th><th style="width:135px">Thành tiền</th><th style="width:40px"></th></tr></thead><tbody id="contractItemsBody"></tbody></table></div>
              <div class="contract-total"><span>Tổng giá trị tài liệu</span><strong id="contractTotal">0 đ</strong></div>
            </section>
            <section class="contract-preview-panel">
              <div class="contract-section-head"><div><span>Xem trước</span><h3>Phiếu theo mẫu đã chọn</h3></div><span class="contract-preview-size">A4 · Tiếng Việt</span></div>
              <div class="contract-paper-frame"><article class="contract-paper" id="contractPreview"></article></div>
            </section>
          </main>
        </div>
      </section>`;
    veDongSanPham();
    capNhatXemTruoc();
  }

  window.chonMau = async function (id) {
    if (!id) return;
    try {
      const result = await api(`/api/contracts/templates/${encodeURIComponent(id)}`);
      state.template = result.data;
      const select = document.getElementById('contractTemplate');
      if (select) select.value = id;
      capNhatXemTruoc();
    } catch (error) { showAppToast(error.message, 'Không thể mở mẫu'); }
  };

  window.capNhatTaiLieu = function (field, value) {
    state.fields[field] = value;
    capNhatXemTruoc();
  };

  window.themDongTaiLieu = function () {
    state.items.push({ ten: '', ncc: '', soLuong: 1, donViTinh: 'Gói', donGia: 0 });
    veDongSanPham();
  };

  function veDongSanPham() {
    const body = document.getElementById('contractItemsBody');
    if (!body) return;
    if (!state.items.length) {
      body.innerHTML = '<tr><td colspan="7" class="contract-table-empty">Chưa có dòng nào. Tìm sản phẩm hoặc bấm “Thêm dòng”.</td></tr>';
      document.getElementById('contractTotal').textContent = '0 đ';
      capNhatXemTruoc();
      return;
    }
    body.innerHTML = state.items.map((item, index) => `<tr>
      <td><input data-index="${index}" data-field="ten" value="${esc(item.ten)}" placeholder="Tên sản phẩm"></td>
      <td><input data-index="${index}" data-field="ncc" value="${esc(item.ncc)}" placeholder="NCC"></td>
      <td><input class="num" data-index="${index}" data-field="soLuong" type="number" min="0" step="1" value="${item.soLuong}"></td>
      <td><input data-index="${index}" data-field="donViTinh" value="${esc(item.donViTinh)}"></td>
      <td><input class="num" data-index="${index}" data-field="donGia" type="number" min="0" step="1" value="${item.donGia}"></td>
      <td class="contract-line-total">${tien(Number(item.soLuong || 0) * Number(item.donGia || 0))}</td>
      <td><button class="contract-delete-row" onclick="xoaDongTaiLieu(${index})" title="Xóa dòng"><i class="fa-solid fa-xmark"></i></button></td>
    </tr>`).join('');
    body.querySelectorAll('input').forEach(input => input.addEventListener('input', () => {
      const index = Number(input.dataset.index);
      const field = input.dataset.field;
      state.items[index][field] = ['soLuong', 'donGia'].includes(field) ? Math.max(0, Number(input.value || 0)) : input.value;
      input.closest('tr').querySelector('.contract-line-total').textContent = tien(Number(state.items[index].soLuong) * Number(state.items[index].donGia));
      capNhatTongTien();
      capNhatXemTruoc();
    }));
    capNhatTongTien();
  }

  window.xoaDongTaiLieu = function (index) {
    state.items.splice(index, 1);
    veDongSanPham();
  };

  function capNhatTongTien() {
    const total = state.items.reduce((sum, item) => sum + Number(item.soLuong || 0) * Number(item.donGia || 0), 0);
    const el = document.getElementById('contractTotal');
    if (el) el.textContent = tien(total);
    return total;
  }

  function bangSanPhamHtml() {
    const rows = state.items.length ? state.items.map((item, index) => `<tr><td>${index + 1}</td><td>${esc(item.ten)}${item.ncc ? `<small>NCC: ${esc(item.ncc)}</small>` : ''}</td><td>${Number(item.soLuong || 0)}</td><td>${esc(item.donViTinh)}</td><td>${tien(item.donGia)}</td><td>${tien(Number(item.soLuong || 0) * Number(item.donGia || 0))}</td></tr>`).join('') : '<tr><td colspan="6">Chưa có sản phẩm/dịch vụ.</td></tr>';
    return `<table class="hd-table"><thead><tr><th>STT</th><th>Sản phẩm / dịch vụ</th><th>SL</th><th>ĐVT</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  function taoNoiDungTaiLieu() {
    if (!state.template?.noiDung) return '<div class="contract-paper-empty">Chưa chọn mẫu tài liệu.</div>';
    const values = {
      ...state.fields,
      ngayText: ngayText(state.fields.ngayLap),
      bangSanPham: bangSanPhamHtml(),
      tongTien: tien(capNhatTongTien())
    };
    return state.template.noiDung.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => values[key] !== undefined ? (key === 'bangSanPham' ? values[key] : esc(values[key])) : `{{${key}}}`);
  }

  function capNhatXemTruoc() {
    const preview = document.getElementById('contractPreview');
    if (preview) preview.innerHTML = taoNoiDungTaiLieu();
  }

  let customerTimer;
  window.timKhachTaiLieu = function (q) {
    clearTimeout(customerTimer);
    const suggestions = document.getElementById('contractCustomerSuggestions');
    if (suggestions) suggestions.hidden = !q.trim();
    if (!q.trim()) return;
    customerTimer = setTimeout(async () => {
      try {
        const result = await api(`/api/contracts/customers?q=${encodeURIComponent(q.trim())}`);
        suggestions.innerHTML = result.data.length ? result.data.map(item => `<button type="button" onclick='chonKhachTaiLieu(${JSON.stringify(item).replace(/'/g, '&#39;')})'><b>${esc(item.company || item.name)}</b><span>${esc(item.name || '')} · ${esc(item.mst || item.phone || '')}</span></button>`).join('') : '<div class="contract-suggestion-empty">Không tìm thấy khách hàng.</div>';
      } catch (error) { suggestions.innerHTML = `<div class="contract-suggestion-empty">${esc(error.message)}</div>`; }
    }, 350);
  };

  window.chonKhachTaiLieu = function (item) {
    Object.assign(state.fields, {
      khachHang: item.name || '',
      congTy: item.company || item.name || '',
      mst: item.mst || '',
      diaChi: item.deliveryAddress || '',
      dienThoai: item.phone || '',
      email: item.email || ''
    });
    document.getElementById('contractCustomerSuggestions').hidden = true;
    veTrang();
  };

  let productTimer;
  window.timSanPhamTaiLieu = function (q) {
    clearTimeout(productTimer);
    const suggestions = document.getElementById('contractProductSuggestions');
    suggestions.hidden = q.trim().length < 2;
    if (q.trim().length < 2) return;
    productTimer = setTimeout(async () => {
      try {
        const result = await api(`/api/contracts/products?q=${encodeURIComponent(q.trim())}`);
        suggestions.innerHTML = result.data.length ? result.data.map(item => {
          const ten = item['TÊN SẢN PHẨM'] || item['Tên Sản Phẩm'] || item['Gói '] || item.Gói || 'Sản phẩm';
          const gia = Number(item['GIÁ SAU THUẾ'] ?? item['SAU THUẾ'] ?? item['Giá Sau Thuế'] ?? item['Gia Sau Thue'] ?? item['GIÁ'] ?? item['Giá'] ?? 0);
          return `<button type="button" onclick='chonSanPhamTaiLieu(${JSON.stringify({ ten, ncc: item.NCC || '', gia }).replace(/'/g, '&#39;')})'><b>${esc(ten)}</b><span>${esc(item.NCC || 'NCC')} · ${tien(gia)}</span></button>`;
        }).join('') : '<div class="contract-suggestion-empty">Không tìm thấy sản phẩm.</div>';
      } catch (error) { suggestions.innerHTML = `<div class="contract-suggestion-empty">${esc(error.message)}</div>`; }
    }, 350);
  };

  window.chonSanPhamTaiLieu = function (item) {
    state.items.push({ ten: item.ten, ncc: item.ncc, soLuong: 1, donViTinh: 'Gói', donGia: Number(item.gia || 0) });
    document.getElementById('contractProductSearch').value = '';
    document.getElementById('contractProductSuggestions').hidden = true;
    veDongSanPham();
  };

  function taiLieuHtmlDayDu() {
    return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>${esc(state.fields.soTaiLieu)}</title><style>${window.CONTRACT_EXPORT_CSS || ''}</style></head><body>${document.getElementById('contractPreview')?.outerHTML || ''}</body></html>`;
  }

  window.xuatWordTaiLieu = function () {
    const content = taiLieuHtmlDayDu();
    const blob = new Blob(['\ufeff', content], { type: 'application/msword;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${state.fields.soTaiLieu || 'tai-lieu'}.doc`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  window.xuatPdfTaiLieu = async function () {
    const paper = document.getElementById('contractPreview');
    if (!paper) return;
    try {
      showAppToast('Đang tạo PDF...', 'Xuất tài liệu');
      if (!window.html2canvas) await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js');
      await ensureJsPDF();
      const canvas = await window.html2canvas(paper, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const pdf = new window.jspdf.jsPDF('p', 'mm', 'a4');
      const width = 190;
      const pageHeight = 277;
      const imageHeight = canvas.height * width / canvas.width;
      const image = canvas.toDataURL('image/jpeg', .94);
      let heightLeft = imageHeight;
      let position = 10;
      pdf.addImage(image, 'JPEG', 10, position, width, imageHeight);
      heightLeft -= pageHeight;
      while (heightLeft > 0) {
        position = 10 - (imageHeight - heightLeft);
        pdf.addPage();
        pdf.addImage(image, 'JPEG', 10, position, width, imageHeight);
        heightLeft -= pageHeight;
      }
      pdf.save(`${state.fields.soTaiLieu || 'tai-lieu'}.pdf`);
    } catch (error) { showAppToast(error.message, 'Không thể xuất PDF'); }
  };

  window.moQuanLyMauTaiLieu = function (mauTruyen) {
    dongModalMauTaiLieu();
    const mau = arguments.length ? mauTruyen : state.template;
    document.body.insertAdjacentHTML('beforeend', `<div class="contract-modal-backdrop" onclick="if(event.target===this)dongModalMauTaiLieu()"><section class="contract-template-modal">
      <div class="contract-template-head"><div><span>Mẫu tài liệu</span><h3>${mau ? 'Chỉnh sửa mẫu' : 'Tạo mẫu mới'}</h3></div><button onclick="dongModalMauTaiLieu()"><i class="fa-solid fa-xmark"></i></button></div>
      <div class="contract-template-picker"><button class="contract-btn contract-btn-white" onclick="moQuanLyMauTaiLieu(null)"><i class="fa-solid fa-plus"></i> Tạo mẫu mới</button>${state.templates.map(item => `<button class="contract-template-chip ${item._id === mau?._id ? 'active' : ''}" onclick="moSuaMauTaiLieu('${item._id}')">${esc(item.ten)}</button>`).join('')}</div>
      <form class="contract-template-form" onsubmit="luuMauTaiLieu(event)">
        <input type="hidden" name="id" value="${mau?._id || ''}">
        <label class="contract-word-import"><input type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" onchange="nhapMauTuWord(event)"><i class="fa-solid fa-file-word"></i><span><b>Nhập từ file Word (.docx)</b><small>Nội dung, đoạn văn, bảng và các biến {{...}} sẽ được đưa vào trình sửa mẫu.</small></span><em>Chọn file</em></label>
        <div class="contract-field-row"><label class="contract-field">Tên mẫu<input name="ten" required maxlength="150" value="${esc(mau?.ten || '')}"></label><label class="contract-field">Loại<select name="loai"><option value="HOP_DONG" ${mau?.loai !== 'BANG_GIA' ? 'selected' : ''}>Hợp đồng</option><option value="BANG_GIA" ${mau?.loai === 'BANG_GIA' ? 'selected' : ''}>Bảng giá</option></select></label></div>
        <label class="contract-field">Mô tả<input name="moTa" maxlength="500" value="${esc(mau?.moTa || '')}"></label>
        <div class="contract-template-editor-head"><b>Nội dung mẫu</b><div class="contract-template-tabs"><button type="button" class="active" onclick="chuyenCheDoMauTaiLieu('preview',this)">Chỉnh trực tiếp</button><button type="button" onclick="chuyenCheDoMauTaiLieu('html',this)">Xem HTML</button></div></div>
        <div class="contract-visual-toolbar">
          <button type="button" onclick="dinhDangMauTaiLieu('undo')" title="Hoàn tác"><i class="fa-solid fa-rotate-left"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('redo')" title="Làm lại"><i class="fa-solid fa-rotate-right"></i></button>
          <span></span>
          <button type="button" onclick="dinhDangMauTaiLieu('bold')" title="In đậm"><i class="fa-solid fa-bold"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('italic')" title="In nghiêng"><i class="fa-solid fa-italic"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('underline')" title="Gạch chân"><i class="fa-solid fa-underline"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('strikeThrough')" title="Gạch ngang"><i class="fa-solid fa-strikethrough"></i></button>
          <span></span>
          <select onchange="dinhDangMauTaiLieu('fontName',this.value)" title="Phông chữ"><option value="">Phông chữ</option><option value="Times New Roman">Times New Roman</option><option value="Arial">Arial</option><option value="Tahoma">Tahoma</option><option value="Calibri">Calibri</option><option value="Verdana">Verdana</option></select>
          <select onchange="dinhDangMauTaiLieu('fontSize',this.value)" title="Cỡ chữ"><option value="">Cỡ chữ</option><option value="1">8pt</option><option value="2">10pt</option><option value="3">12pt</option><option value="4">13pt</option><option value="5">18pt</option><option value="6">24pt</option><option value="7">30pt</option></select>
          <label class="contract-color-tool" title="Màu chữ"><i class="fa-solid fa-font"></i><input type="color" value="#172033" onchange="dinhDangMauTaiLieu('foreColor',this.value)"></label>
          <label class="contract-color-tool background" title="Màu nền chữ"><i class="fa-solid fa-highlighter"></i><input type="color" value="#fff4cc" onchange="dinhDangMauTaiLieu('hiliteColor',this.value)"></label>
          <span></span>
          <button type="button" onclick="dinhDangMauTaiLieu('justifyLeft')" title="Căn trái"><i class="fa-solid fa-align-left"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('justifyCenter')" title="Căn giữa"><i class="fa-solid fa-align-center"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('justifyRight')" title="Căn phải"><i class="fa-solid fa-align-right"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('justifyFull')" title="Căn đều"><i class="fa-solid fa-align-justify"></i></button>
          <span></span>
          <button type="button" onclick="dinhDangMauTaiLieu('insertUnorderedList')" title="Danh sách dấu chấm"><i class="fa-solid fa-list-ul"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('insertOrderedList')" title="Danh sách đánh số"><i class="fa-solid fa-list-ol"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('outdent')" title="Giảm thụt"><i class="fa-solid fa-outdent"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('indent')" title="Tăng thụt"><i class="fa-solid fa-indent"></i></button>
          <span></span>
          <button type="button" onclick="chenLienKetMauTaiLieu()" title="Chèn liên kết"><i class="fa-solid fa-link"></i></button>
          <button type="button" onclick="document.getElementById('contractInsertLogo').click()" title="Chèn logo / hình ảnh"><i class="fa-solid fa-image"></i></button>
          <button type="button" onclick="chenBangMauTaiLieu()" title="Chèn bảng"><i class="fa-solid fa-table"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('insertHorizontalRule')" title="Chèn đường kẻ"><i class="fa-solid fa-minus"></i></button>
          <button type="button" onclick="document.getElementById('contractInsertBackground').click()" title="Đặt hình nền trang"><i class="fa-solid fa-panorama"></i></button>
          <button type="button" onclick="dinhDangMauTaiLieu('removeFormat')" title="Xóa định dạng"><i class="fa-solid fa-eraser"></i></button>
          <button type="button" class="contract-visual-reset" onclick="capNhatXemTruocMauTaiLieu(true)" title="Tải lại từ dữ liệu mẫu"><i class="fa-solid fa-rotate-left"></i></button>
          <input id="contractInsertLogo" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange="chenHinhMauTaiLieu(event,'logo')">
          <input id="contractInsertBackground" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onchange="chenHinhMauTaiLieu(event,'background')">
        </div>
        <div class="contract-template-preview" id="contractTemplatePreview" contenteditable="true" spellcheck="false">${mau?.noiDung || ''}</div>
        <label class="contract-template-code contract-field" id="contractTemplateCode" hidden>Nội dung HTML<textarea name="noiDung" rows="13" required placeholder="Sử dụng {{khachHang}}, {{bangSanPham}}, {{tongTien}}..." oninput="capNhatXemTruocMauTaiLieu()">${esc(mau?.noiDung || '')}</textarea></label>
        <div class="contract-placeholder-help"><b>Biến có sẵn:</b> {{soTaiLieu}}, {{ngayText}}, {{khachHang}}, {{congTy}}, {{mst}}, {{diaChi}}, {{dienThoai}}, {{email}}, {{bangSanPham}}, {{tongTien}}, {{noiDung}}, {{nguoiLap}}</div>
        <div class="contract-template-actions">${mau?._id && !mau.macDinh ? `<button type="button" class="contract-btn contract-btn-danger" onclick="xoaMauTaiLieu('${mau._id}')">Xóa</button>` : ''}<span></span><button type="button" class="contract-btn contract-btn-white" onclick="dongModalMauTaiLieu()">Đóng</button><button class="contract-btn contract-btn-primary"><i class="fa-solid fa-floppy-disk"></i> Lưu mẫu</button></div>
      </form>
    </section></div>`);
    capNhatXemTruocMauTaiLieu();
  };

  window.moSuaMauTaiLieu = async function (id) {
    dongModalMauTaiLieu();
    await chonMau(id);
    moQuanLyMauTaiLieu(state.template);
  };
  window.dongModalMauTaiLieu = function () { document.querySelector('.contract-modal-backdrop')?.remove(); };
  window.chuyenCheDoMauTaiLieu = function (mode, button) {
    const preview = document.getElementById('contractTemplatePreview');
    const code = document.getElementById('contractTemplateCode');
    if (preview) preview.hidden = mode !== 'preview';
    if (code) code.hidden = mode !== 'html';
    button.closest('.contract-template-tabs').querySelectorAll('button').forEach(item => item.classList.toggle('active', item === button));
    if (mode === 'preview') capNhatXemTruocMauTaiLieu();
    document.querySelector('.contract-visual-toolbar')?.classList.toggle('is-hidden', mode !== 'preview');
  };
  window.dinhDangMauTaiLieu = function (command, value = null) {
    const editor = document.getElementById('contractTemplatePreview');
    editor?.focus();
    document.execCommand(command, false, value);
    dongBoHtmlTuXemTruocMau();
  };
  window.chenLienKetMauTaiLieu = function () {
    const url = window.prompt('Nhập liên kết:');
    if (!url) return;
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error();
      dinhDangMauTaiLieu('createLink', parsed.href);
    } catch (_) {
      showAppToast('Liên kết phải bắt đầu bằng http:// hoặc https://.', 'Liên kết không hợp lệ');
    }
  };
  window.chenHinhMauTaiLieu = async function (event, loai) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp|gif)$/i.test(file.type)) {
      showAppToast('Chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc GIF.', 'Ảnh không hợp lệ');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showAppToast('Ảnh tối đa 2 MB để mẫu tải và xuất ổn định.', 'Ảnh quá lớn');
      return;
    }
    try {
      const dataUrl = await docTepMauWord(file);
      const editor = document.getElementById('contractTemplatePreview');
      if (loai === 'background') {
        editor.style.backgroundImage = `linear-gradient(rgba(255,255,255,.82),rgba(255,255,255,.82)),url("${dataUrl}")`;
        editor.style.backgroundSize = 'cover';
        editor.style.backgroundPosition = 'center';
        editor.dataset.backgroundImage = dataUrl;
      } else {
        dinhDangMauTaiLieu('insertHTML', `<img src="${dataUrl}" alt="Logo" class="contract-logo-inserted" style="max-width:180px;height:auto;vertical-align:middle">`);
      }
      dongBoHtmlTuXemTruocMau();
    } catch (error) {
      showAppToast(error.message, 'Không thể chèn ảnh');
    } finally {
      event.currentTarget.value = '';
    }
  };
  window.chenBangMauTaiLieu = function () {
    const rows = Number(window.prompt('Số hàng (1–20):', '3'));
    const cols = Number(window.prompt('Số cột (1–10):', '3'));
    if (!Number.isInteger(rows) || rows < 1 || rows > 20 || !Number.isInteger(cols) || cols < 1 || cols > 10) {
      showAppToast('Số hàng tối đa 20, số cột tối đa 10.', 'Bảng không hợp lệ');
      return;
    }
    const table = `<table class="hd-table"><tbody>${Array.from({ length: rows }, (_, row) => `<tr>${Array.from({ length: cols }, (_, col) => `<td>${row === 0 ? `Tiêu đề ${col + 1}` : '&nbsp;'}</td>`).join('')}</tr>`).join('')}</tbody></table><p>&nbsp;</p>`;
    dinhDangMauTaiLieu('insertHTML', table);
  };
  function dongBoHtmlTuXemTruocMau() {
    const preview = document.getElementById('contractTemplatePreview');
    const textarea = document.querySelector('.contract-template-form textarea[name="noiDung"]');
    if (!preview || !textarea) return;
    const clone = preview.cloneNode(true);
    clone.querySelectorAll('[data-contract-placeholder]').forEach(node => {
      const key = node.getAttribute('data-contract-placeholder');
      node.replaceWith(document.createTextNode(`{{${key}}}`));
    });
    if (preview.dataset.backgroundImage) clone.setAttribute('style', `background-image:linear-gradient(rgba(255,255,255,.82),rgba(255,255,255,.82)),url(&quot;${preview.dataset.backgroundImage}&quot;);background-size:cover;background-position:center;${clone.style.cssText || ''}`);
    textarea.value = clone.outerHTML.includes('contract-template-preview')
      ? clone.innerHTML.replace(/^/, '')
      : clone.innerHTML;
    if (preview.dataset.backgroundImage) {
      textarea.value = `<div class="contract-page-background" style="background-image:linear-gradient(rgba(255,255,255,.82),rgba(255,255,255,.82)),url(&quot;${preview.dataset.backgroundImage}&quot;);background-size:cover;background-position:center;min-height:277mm;padding:0">${textarea.value}</div>`;
    }
  }
  window.capNhatXemTruocMauTaiLieu = function (force = false) {
    const textarea = document.querySelector('.contract-template-form textarea[name="noiDung"]');
    const preview = document.getElementById('contractTemplatePreview');
    if (!textarea || !preview) return;
    if (!force && preview.dataset.editing === '1') return;
    const sample = {
      soTaiLieu: state.fields.soTaiLieu,
      ngayText: ngayText(state.fields.ngayLap),
      khachHang: state.fields.khachHang || 'Nguyễn Văn A',
      congTy: state.fields.congTy || 'CÔNG TY TNHH KHÁCH HÀNG',
      mst: state.fields.mst || '0101234567',
      diaChi: state.fields.diaChi || 'Địa chỉ công ty khách hàng',
      dienThoai: state.fields.dienThoai || '0900 000 000',
      email: state.fields.email || 'khachhang@email.com',
      noiDung: state.fields.noiDung || 'Nội dung điều khoản mẫu.',
      nguoiLap: state.fields.nguoiLap || 'Nhân viên GoldenSign',
      bangSanPham: bangSanPhamHtml(),
      tongTien: tien(capNhatTongTien())
    };
    preview.innerHTML = textarea.value.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
      if (sample[key] === undefined) return `{{${key}}}`;
      const tag = key === 'bangSanPham' ? 'div' : 'span';
      return `<${tag} data-contract-placeholder="${key}">${sample[key]}</${tag}>`;
    });
    const pageBackground = preview.querySelector('.contract-page-background');
    if (pageBackground?.style.backgroundImage) {
      const match = /url\(["']?(data:image\/[^"')]+)["']?\)/i.exec(pageBackground.style.backgroundImage);
      if (match) preview.dataset.backgroundImage = match[1];
    }
  };
  window.nhapMauTuWord = async function (event) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!/\.docx$/i.test(file.name)) return showAppToast('Vui lòng chọn file Word định dạng .docx.', 'File chưa hỗ trợ');
    if (file.size > 5 * 1024 * 1024) return showAppToast('File Word tối đa 5 MB.', 'File quá lớn');
    const label = input.closest('.contract-word-import');
    label.classList.add('is-loading');
    label.querySelector('small').textContent = 'Đang đọc file Word...';
    try {
      const dataUrl = await docTepMauWord(file);
      const result = await api('/api/contracts/templates/import-word', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataUrl, tenTep: file.name })
      });
      const form = input.closest('form');
      form.elements.noiDung.value = result.data.noiDung;
      document.getElementById('contractTemplatePreview').dataset.editing = '0';
      if (!form.elements.ten.value) form.elements.ten.value = file.name.replace(/\.docx$/i, '');
      capNhatXemTruocMauTaiLieu(true);
      chuyenCheDoMauTaiLieu('preview', document.querySelector('.contract-template-tabs button'));
      label.querySelector('small').textContent = `${file.name} · đã đọc xong, kiểm tra nội dung bên dưới.`;
      label.classList.add('is-success');
      showAppToast('Đã nhập nội dung Word vào mẫu. Hãy kiểm tra biến và định dạng.', 'Thành công');
    } catch (error) {
      label.querySelector('small').textContent = error.message;
      label.classList.add('is-error');
      showAppToast(error.message, 'Không thể đọc file Word');
    } finally {
      label.classList.remove('is-loading');
      input.value = '';
    }
  };
  document.addEventListener('input', event => {
    if (event.target?.id !== 'contractTemplatePreview') return;
    event.target.dataset.editing = '1';
    dongBoHtmlTuXemTruocMau();
  });
  window.luuMauTaiLieu = async function (event) {
    event.preventDefault();
    dongBoHtmlTuXemTruocMau();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const id = data.id;
    delete data.id;
    try {
      const result = await api(id ? `/api/contracts/templates/${id}` : '/api/contracts/templates', {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      dongModalMauTaiLieu();
      await taiMauTaiLieu();
      state.template = result.data;
      veTrang();
      showAppToast('Đã lưu mẫu tài liệu.', 'Thành công');
    } catch (error) { showAppToast(error.message, 'Không thể lưu mẫu'); }
  };
  window.xoaMauTaiLieu = async function (id) {
    if (!confirm('Xóa mẫu tài liệu này?')) return;
    try {
      await api(`/api/contracts/templates/${id}`, { method: 'DELETE' });
      dongModalMauTaiLieu();
      await renderContractBuilder();
    } catch (error) { showAppToast(error.message, 'Không thể xóa mẫu'); }
  };

  window.CONTRACT_EXPORT_CSS = `body{font-family:"Times New Roman",Times,serif;color:#172033;margin:0;font-size:13pt;line-height:1.5}.contract-paper{width:190mm;min-height:277mm;margin:0;padding:12mm;background:#fff;box-sizing:border-box;font-family:"Times New Roman",Times,serif;font-size:13pt;line-height:1.5}h1{font-size:18pt;margin:0;text-align:center}h2{font-size:14pt;margin:18px 0 8px;color:#0f766e}.hd-head{display:flex;justify-content:space-between;align-items:center;padding-bottom:12px;border-bottom:2px solid #0f766e}.hd-head.quote{background:#f2f8f7}.hd-brand{font-size:15pt;font-weight:bold;color:#0f766e}.hd-box{border:1px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin:10px 0}.hd-box p,p{font-size:13pt;line-height:1.5;margin:4px 0}.hd-table{width:100%;border-collapse:collapse;margin:12px 0}.hd-table th,.hd-table td{border:1px solid #cbd5e1;padding:7px;font-size:11pt;line-height:1.35;text-align:left}.hd-table th{background:#edf5f4}.hd-table td p{font-size:11pt;margin:0}.hd-table small{display:block;color:#64748b;font-size:10pt}.hd-total{text-align:right;font-weight:bold;font-size:15pt;padding:10px 0;border-top:2px solid #0f766e}.hd-sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;text-align:center;margin-top:45px;font-size:13pt}.hd-sign span{display:block;font-weight:normal;font-size:12pt;margin-top:5px}`;
})();
