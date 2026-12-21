(function () {
  const esc = value => (typeof escapeHtml === 'function'
    ? escapeHtml(value)
    : String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]));

  const fmt = n => Math.round(Number(n) || 0).toLocaleString('vi-VN');
  const apiBase = () => window.API_BASE_URL || '';

  const state = {
    order: null,
    config: null,
    cheDoGia: 'SAU_THUE',
    items: [],
    submitting: false,
    previewing: false,
    pdfUrl: '',
    pdfTitle: 'PDF Mẫu Hóa Đơn',
    pdfFileName: 'hoa-don-mau.pdf',
    pdfIssued: false,
    pdfZoom: 1,
    escHandler: null
  };

  function docSoTienBangChu(soTien) {
    const soNguyen = Math.round(Number(soTien) || 0);
    if (!Number.isFinite(soNguyen) || soNguyen <= 0) return 'Không đồng';
    const chuSo = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    const hang = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];
    const docBaSo = (baSo, docDayDu) => {
      const tram = Math.floor(baSo / 100);
      const chuc = Math.floor((baSo % 100) / 10);
      const donVi = baSo % 10;
      const kq = [];
      if (tram > 0 || docDayDu) {
        kq.push(`${chuSo[tram]} trăm`);
        if (chuc === 0 && donVi > 0) kq.push('linh');
      }
      if (chuc > 1) {
        kq.push(`${chuSo[chuc]} mươi`);
        if (donVi === 1) kq.push('mốt');
        else if (donVi === 5) kq.push('lăm');
        else if (donVi > 0) kq.push(chuSo[donVi]);
      } else if (chuc === 1) {
        kq.push('mười');
        if (donVi === 5) kq.push('lăm');
        else if (donVi > 0) kq.push(chuSo[donVi]);
      } else if (donVi > 0) {
        kq.push(chuSo[donVi]);
      }
      return kq.join(' ');
    };
    let conLai = soNguyen;
    const nhom = [];
    while (conLai > 0) {
      nhom.push(conLai % 1000);
      conLai = Math.floor(conLai / 1000);
    }
    const phanChu = [];
    for (let i = nhom.length - 1; i >= 0; i -= 1) {
      if (nhom[i] === 0) continue;
      phanChu.push(`${docBaSo(nhom[i], i < nhom.length - 1)}${hang[i] ? ` ${hang[i]}` : ''}`);
    }
    const cau = `${phanChu.join(' ').trim()} đồng`;
    return cau.charAt(0).toUpperCase() + cau.slice(1);
  }

  function calcItem(item, cheDoGia) {
    const qtyRaw = Number(item.soLuong);
    const soLuong = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;
    const giaNhap = Math.max(0, Number(item.giaNhap) || 0);
    const thueSuat = item.thueSuat === 'KCT' ? 'KCT' : (Number(item.thueSuat) === 8 ? 8 : 10);

    let truocThue = 0;
    let tienThue = 0;
    let sauThue = 0;
    if (thueSuat === 'KCT') {
      truocThue = cheDoGia === 'TRUOC_THUE' ? Math.round(Math.round(giaNhap) * soLuong) : Math.round(giaNhap);
      tienThue = 0;
      sauThue = truocThue;
    } else {
      const rate = thueSuat / 100;
      if (cheDoGia === 'TRUOC_THUE') {
        truocThue = Math.round(Math.round(giaNhap) * soLuong);
        tienThue = Math.round(truocThue * rate);
        sauThue = truocThue + tienThue;
      } else {
        sauThue = Math.round(giaNhap);
        truocThue = Math.round(sauThue / (1 + rate));
        tienThue = sauThue - truocThue;
      }
    }
    return { soLuong, giaNhap, thueSuat, truocThue, tienThue, sauThue };
  }

  function calcAll() {
    const nhom = {
      kct: { truocThue: 0, thue: 0, sauThue: 0 },
      thue8: { truocThue: 0, thue: 0, sauThue: 0 },
      thue10: { truocThue: 0, thue: 0, sauThue: 0 }
    };
    let tongTruocThue = 0;
    let tongThue = 0;
    let tongSauThue = 0;
    const rates = new Set();

    const calculated = state.items.map(item => {
      const c = calcItem(item, state.cheDoGia);
      rates.add(c.thueSuat);
      tongTruocThue += c.truocThue;
      tongThue += c.tienThue;
      tongSauThue += c.sauThue;
      if (c.thueSuat === 'KCT') {
        nhom.kct.truocThue += c.truocThue;
        nhom.kct.sauThue += c.sauThue;
      } else if (c.thueSuat === 8) {
        nhom.thue8.truocThue += c.truocThue;
        nhom.thue8.thue += c.tienThue;
        nhom.thue8.sauThue += c.sauThue;
      } else {
        nhom.thue10.truocThue += c.truocThue;
        nhom.thue10.thue += c.tienThue;
        nhom.thue10.sauThue += c.sauThue;
      }
      return c;
    });

    return {
      calculated,
      nhom,
      tongTruocThue,
      tongThue,
      tongSauThue,
      coNhieuThueSuat: rates.size > 1,
      bangChu: docSoTienBangChu(tongSauThue)
    };
  }

  function revokePdfUrl() {
    if (state.pdfUrl) {
      try { URL.revokeObjectURL(state.pdfUrl); } catch (_) {}
      state.pdfUrl = '';
    }
  }

  function closeSidePdf() {
    const pane = document.getElementById('invPdfPane');
    const workspace = document.getElementById('invWorkspace');
    const viewer = document.getElementById('invPdfViewer');
    if (viewer) viewer.innerHTML = '';
    if (pane) pane.hidden = true;
    workspace?.classList.remove('has-pdf-preview');
  }

  function close() {
    if (state.escHandler) {
      document.removeEventListener('keydown', state.escHandler);
      state.escHandler = null;
    }
    revokePdfUrl();
    document.getElementById('invModalBackdrop')?.remove();
  }

  function showError(msg) {
    const box = document.getElementById('invModalError');
    if (!box) return;
    if (!msg) {
      box.hidden = true;
      box.textContent = '';
    } else {
      box.hidden = false;
      box.textContent = msg;
    }
  }

  function updatePdfZoomLabel() {
    const label = document.getElementById('invPdfZoomResetBtn');
    if (label) label.textContent = `${Math.round((state.pdfZoom || 1) * 100)}%`;
  }

  async function renderSidePdfCurrent({ resetScroll = false } = {}) {
    const viewer = document.getElementById('invPdfViewer');
    if (!viewer || !state.pdfUrl) return;
    updatePdfZoomLabel();
    const prevTop = resetScroll ? 0 : viewer.scrollTop;
    const prevLeft = resetScroll ? 0 : viewer.scrollLeft;
    try {
      if (typeof renderPdfIntoViewer === 'function') {
        await renderPdfIntoViewer(viewer, state.pdfUrl, { zoom: state.pdfZoom });
      } else {
        viewer.innerHTML = `<iframe src="${esc(state.pdfUrl)}" title="${esc(state.pdfTitle)}"></iframe>`;
      }
      if (resetScroll) {
        viewer.scrollTop = 0;
        viewer.scrollLeft = 0;
      } else {
        viewer.scrollTop = prevTop;
        viewer.scrollLeft = prevLeft;
      }
    } catch (err) {
      viewer.innerHTML = `<iframe src="${esc(state.pdfUrl)}" title="${esc(state.pdfTitle)}"></iframe>`;
    }
  }

  async function openSidePdf(pdfUrl, { title = 'PDF Mẫu Hóa Đơn', fileName = 'hoa-don-mau.pdf', isIssued = false, keepZoom = false } = {}) {
    const workspace = document.getElementById('invWorkspace');
    const pane = document.getElementById('invPdfPane');
    const viewer = document.getElementById('invPdfViewer');
    const titleEl = document.getElementById('invPdfPaneTitle');
    const downloadEl = document.getElementById('invPdfDownloadLink');
    if (!pane || !viewer || !workspace) return;

    if (state.pdfUrl && state.pdfUrl !== pdfUrl) {
      try { URL.revokeObjectURL(state.pdfUrl); } catch (_) {}
    }
    state.pdfUrl = pdfUrl;
    state.pdfTitle = title;
    state.pdfFileName = fileName;
    state.pdfIssued = isIssued;
    if (!keepZoom) state.pdfZoom = 1;

    if (titleEl) titleEl.innerHTML = `<i class="fa-solid fa-file-pdf"></i> ${esc(title)}`;
    if (downloadEl) {
      downloadEl.href = pdfUrl;
      downloadEl.download = fileName;
    }
    updatePdfZoomLabel();

    pane.hidden = false;
    workspace.classList.add('has-pdf-preview');
    viewer.innerHTML = '<div class="invoice-pdf-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang hiển thị PDF...</div>';

    // Wait two frames so viewer.clientWidth reflects the updated side column width.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await renderSidePdfCurrent({ resetScroll: true });
  }

  function updateSummaryUI() {
    const totals = calcAll();
    const order = state.order || {};
    const giaGoc = order.thucThuDon > 0 ? order.thucThuDon : order.thanhTienDon;
    const chenhLech = totals.tongSauThue - giaGoc;

    totals.calculated.forEach((c, idx) => {
      const row = document.querySelector(`tr[data-inv-idx="${idx}"]`);
      if (!row) return;
      row.querySelector('[data-calc="truoc"]').textContent = `${fmt(c.truocThue)} đ`;
      row.querySelector('[data-calc="thue"]').textContent = c.thueSuat === 'KCT' ? '--' : `${fmt(c.tienThue)} đ`;
      row.querySelector('[data-calc="sau"]').textContent = `${fmt(c.sauThue)} đ`;
    });

    const headerEl = document.getElementById('invPriceInputHeader');
    if (headerEl) headerEl.textContent = state.cheDoGia === 'TRUOC_THUE' ? 'Trước thuế' : 'Gồm VAT';

    const elTotal = document.getElementById('invKpiTotal');
    const elDiff = document.getElementById('invKpiDiff');
    const elDiffBox = document.getElementById('invKpiDiffBox');
    if (elTotal) elTotal.textContent = `${fmt(totals.tongSauThue)} đ`;
    if (elDiff) elDiff.textContent = `${chenhLech > 0 ? '+' : ''}${fmt(chenhLech)} đ`;
    if (elDiffBox) elDiffBox.classList.toggle('is-zero', chenhLech === 0);

    const diffReasonWrap = document.getElementById('invDiffReasonWrap');
    if (diffReasonWrap) diffReasonWrap.hidden = chenhLech === 0;

    const breakdown = document.getElementById('invTaxBreakdown');
    if (breakdown) {
      const parts = [];
      if (totals.nhom.kct.sauThue > 0) parts.push(`<span>KCT: <strong>${fmt(totals.nhom.kct.sauThue)} đ</strong></span>`);
      if (totals.nhom.thue8.sauThue > 0) parts.push(`<span>VAT 8%: <strong>${fmt(totals.nhom.thue8.truocThue)} đ</strong> + thuế <strong>${fmt(totals.nhom.thue8.thue)} đ</strong></span>`);
      if (totals.nhom.thue10.sauThue > 0) parts.push(`<span>VAT 10%: <strong>${fmt(totals.nhom.thue10.truocThue)} đ</strong> + thuế <strong>${fmt(totals.nhom.thue10.thue)} đ</strong></span>`);
      parts.push(`<span>Tổng trước thuế: <strong>${fmt(totals.tongTruocThue)} đ</strong></span>`);
      parts.push(`<span>Tổng thuế: <strong>${fmt(totals.tongThue)} đ</strong></span>`);
      parts.push(`<span>Tổng thanh toán: <strong>${fmt(totals.tongSauThue)} đ</strong></span>`);
      breakdown.innerHTML = parts.join('');
    }

    const wordsEl = document.getElementById('invWords');
    if (wordsEl) wordsEl.textContent = `Bằng chữ: ${totals.bangChu}`;

    const mixedEl = document.getElementById('invMixedTaxNotice');
    if (mixedEl) mixedEl.hidden = !totals.coNhieuThueSuat;
  }

  function renderItemsRows() {
    const tbody = document.getElementById('invItemsBody');
    if (!tbody) return;
    const canDelete = state.items.length > 1;
    tbody.innerHTML = state.items.map((item, idx) => `
      <tr data-inv-idx="${idx}">
        <td>
          <input type="text" class="form-input" data-inv-field="tenSanPham" value="${esc(item.tenSanPham)}" maxlength="250" placeholder="Tên hàng hóa / dịch vụ">
        </td>
        <td>
          <input type="text" class="form-input" data-inv-field="donViTinh" value="${esc(item.donViTinh || 'Gói')}" maxlength="30">
        </td>
        <td>
          <input type="number" class="form-input" data-inv-field="soLuong" inputmode="decimal" min="0.01" step="1" value="${esc(item.soLuong ?? 1)}">
        </td>
        <td>
          <input type="number" class="form-input" data-inv-field="giaNhap" min="0" step="1000" value="${esc(item.giaNhap || 0)}">
        </td>
        <td>
          <select class="form-select" data-inv-field="thueSuat">
            <option value="10" ${String(item.thueSuat) === '10' ? 'selected' : ''}>10%</option>
            <option value="KCT" ${String(item.thueSuat) === 'KCT' ? 'selected' : ''}>KCT</option>
            <option value="8" ${String(item.thueSuat) === '8' ? 'selected' : ''}>8%</option>
          </select>
        </td>
        <td class="num" data-calc="truoc">0 đ</td>
        <td class="num" data-calc="thue">0 đ</td>
        <td class="num"><strong data-calc="sau">0 đ</strong></td>
        <td style="text-align:center;">
          <button type="button" class="inv-del-btn" data-inv-del="${idx}" title="Xóa dòng" ${canDelete ? '' : 'disabled'}><i class="fa-solid fa-trash"></i></button>
        </td>
      </tr>`).join('');
    updateSummaryUI();
  }

  function collectInvoiceData() {
    const mst = document.getElementById('invMst')?.value.trim() || '';
    const tenCongTy = document.getElementById('invCompany')?.value.trim() || '';
    const diaChi = document.getElementById('invAddress')?.value.trim() || '';
    const sdt = document.getElementById('invPhone')?.value.trim() || '';
    const email = document.getElementById('invEmail')?.value.trim() || '';
    const hinhThucThanhToan = document.getElementById('invPaymentMethod')?.value || 'TM/CK';
    const kyHieuHoaDon = document.getElementById('invKyHieu')?.value.trim().toUpperCase() || '';
    const lyDoChenhLech = document.getElementById('invDiffReason')?.value.trim() || '';

    return {
      maDon: state.order.maDonHang,
      ngayDK: state.order.ngayDangKy,
      tenKhachHang: state.order.tenKhachHang,
      tenCongTy: tenCongTy || state.order.tenKhachHang,
      mst,
      diaChi,
      sdt,
      email,
      hinhThucThanhToan,
      kyHieuHoaDon,
      cheDoGia: state.cheDoGia,
      lyDoChenhLech,
      items: state.items.map((item, idx) => ({
        tenSanPham: String(item.tenSanPham || 'Dịch vụ').trim(),
        donViTinh: String(item.donViTinh || 'Gói').trim(),
        maSanPham: String(item.maSanPham || `SP${String(idx + 1).padStart(2, '0')}`).trim(),
        soLuong: Number(item.soLuong) > 0 ? Number(item.soLuong) : 1,
        giaNhap: Math.max(0, Number(item.giaNhap) || 0),
        thueSuat: item.thueSuat === 'KCT' ? 'KCT' : (Number(item.thueSuat) === 8 ? 8 : 10),
        cheDoGia: state.cheDoGia,
        loaiSanPham: item.loaiSanPham || ''
      }))
    };
  }

  function validateForm(data) {
    if (!data.mst) return 'Vui lòng nhập MST trước khi xuất hóa đơn.';
    if (!data.diaChi) return 'Vui lòng nhập địa chỉ công ty trước khi xuất hóa đơn.';
    if (!data.items.length) return 'Phải có ít nhất 1 dòng hàng hóa/dịch vụ.';
    const totals = calcAll();
    if (totals.tongSauThue <= 0) return 'Tổng tiền xuất hóa đơn phải lớn hơn 0.';
    if (data.items.some(i => !i.tenSanPham)) return 'Vui lòng nhập đầy đủ tên hàng hóa/dịch vụ.';
    return '';
  }

  async function handlePreviewPdf() {
    if (state.previewing || state.submitting) return;
    const invoiceData = collectInvoiceData();
    const err = validateForm(invoiceData);
    if (err) return showError(err);
    showError('');

    const workspace = document.getElementById('invWorkspace');
    const pane = document.getElementById('invPdfPane');
    const viewer = document.getElementById('invPdfViewer');
    const titleEl = document.getElementById('invPdfPaneTitle');
    if (pane && workspace && viewer) {
      pane.hidden = false;
      workspace.classList.add('has-pdf-preview');
      if (titleEl) titleEl.innerHTML = '<i class="fa-solid fa-file-pdf"></i> PDF Mẫu Hóa Đơn';
      viewer.innerHTML = '<div class="invoice-pdf-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang tạo PDF mẫu từ SmartSign...</div>';
    }

    const btn = document.getElementById('invPreviewBtn');
    state.previewing = true;
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang tải PDF...'; }
    try {
      const resp = await fetch(`${apiBase()}/api/invoice/pdf-draft`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: state.order._id, invoiceData, previewOnly: true })
      });
      if (!resp.ok) {
        const errObj = await resp.json().catch(() => ({}));
        throw new Error(errObj.message || 'Không tạo được PDF xem trước.');
      }
      const pdfUrl = URL.createObjectURL(await resp.blob());
      const maDon = String(state.order.maDonHang || state.order._id).replace(/[^a-zA-Z0-9._-]+/g, '-');
      await openSidePdf(pdfUrl, {
        title: `PDF Mẫu · ${state.order.maDonHang || state.order._id}`,
        fileName: `hoa-don-mau-${maDon}.pdf`,
        isIssued: false
      });
    } catch (error) {
      if (viewer) viewer.innerHTML = `<div class="invoice-pdf-loading" style="color:#fb7185;">${esc(error.message || 'Không tạo được PDF xem trước.')}</div>`;
      showError(error.message || 'Không tạo được PDF xem trước.');
    } finally {
      state.previewing = false;
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-regular fa-file-pdf"></i> Xem trước PDF mẫu'; }
    }
  }

  async function handleSubmit() {
    if (state.submitting || state.previewing) return;
    const invoiceData = collectInvoiceData();
    const err = validateForm(invoiceData);
    if (err) return showError(err);
    showError('');

    const totals = calcAll();
    const confirmText = `Xác nhận xuất hóa đơn SmartSign cho đơn [${state.order.maDonHang || state.order._id}]?\n`
      + `• Ký hiệu: ${invoiceData.kyHieuHoaDon || state.config.kyHieuHoaDon}\n`
      + `• Tổng tiền xuất HĐ: ${fmt(totals.tongSauThue)} đ (gồm thuế ${fmt(totals.tongThue)} đ)\n`
      + `• Không làm thay đổi Thành tiền, Thực thu hay Công nợ đơn hàng.`;
    if (!window.confirm(confirmText)) return;

    const btn = document.getElementById('invSubmitBtn');
    state.submitting = true;
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang xuất HĐ...'; }
    try {
      const resp = await fetch(`${apiBase()}/api/invoice/push-smartsign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: state.order._id, invoiceData })
      });
      const result = await resp.json().catch(() => ({}));
      if (!resp.ok || !result.success) {
        if (result.alreadyCreated && result.mbMat) {
          close();
          alert(result.message || 'Đơn hàng đã có hóa đơn SmartSign.');
          if (typeof reopenInvoicePdfPreview === 'function') {
            await reopenInvoicePdfPreview({ stopPropagation() {} }, state.order._id);
          }
          return;
        }
        throw new Error(result.message || 'Không thể xuất hóa đơn SmartSign.');
      }

      const orderRef = (typeof allOrders !== 'undefined' && Array.isArray(allOrders))
        ? allOrders.find(o => String(o._id) === String(state.order._id))
        : null;
      if (orderRef) {
        orderRef['SmartSign MBMat'] = result.mbMat;
        orderRef['SmartSign KHHDon'] = result.summary?.kyHieuHoaDon || invoiceData.kyHieuHoaDon;
        orderRef['SmartSign InvoiceCreated'] = true;
        orderRef['Trạng Thái Hóa Đơn'] = 'Đã tạo trên SmartSign';
        orderRef['Xuất Hóa Đơn'] = true;
        orderRef['SmartSign Tổng Tiền Xuất HĐ'] = result.summary?.tongThanhToan || totals.tongSauThue;
      }

      state.order.daXuatHoaDon = true;
      state.order.mbMat = result.mbMat;

      const issuedBadge = document.getElementById('invIssuedBadge');
      if (issuedBadge) {
        issuedBadge.hidden = false;
        issuedBadge.innerHTML = `<i class="fa-solid fa-circle-check"></i> Đã tạo: ${esc(result.mbMat)}`;
      }
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-circle-check"></i> Đã xuất HĐ SmartSign';
      }

      if (result.invoicePayload) {
        const pdfResp = await fetch(`${apiBase()}/api/invoice/pdf-draft`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: state.order._id, invoicePayload: result.invoicePayload })
        });
        if (pdfResp.ok) {
          const pdfUrl = URL.createObjectURL(await pdfResp.blob());
          if (typeof clearInvoicePdfPreviewCache === 'function') clearInvoicePdfPreviewCache();
          const maDon = String(state.order.maDonHang || state.order._id).replace(/[^a-zA-Z0-9._-]+/g, '-');
          await openSidePdf(pdfUrl, {
            title: `PDF Hóa Đơn · ${result.mbMat}`,
            fileName: `hoa-don-${maDon}.pdf`,
            isIssued: true
          });
        } else {
          alert(result.message || 'Đã xuất hóa đơn thành công!');
        }
      } else {
        alert(result.message || 'Đã xuất hóa đơn thành công!');
      }
      if (typeof refreshData === 'function') refreshData();
    } catch (error) {
      showError(error.message || 'Không thể xuất hóa đơn SmartSign.');
      if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Xuất Hóa Đơn SmartSign'; }
    } finally {
      state.submitting = false;
    }
  }

  function renderModal() {
    close();
    const { order, config } = state;
    const isRate10 = Number(config.thueSuatChiuThue) === 10;
    const policyText = isRate10
      ? `Hiện hành: 10% · Ký hiệu ${config.kyHieuHoaDon}`
      : `Hiện hành: 8% (lên 10% từ ${config.ngayApDungThue10.split('-').reverse().join('/')}) · Ký hiệu ${config.kyHieuHoaDon}`;

    document.body.insertAdjacentHTML('beforeend', `
      <div class="inv-modal-backdrop" id="invModalBackdrop">
        <div class="inv-modal-card" role="dialog" aria-modal="true" aria-labelledby="invModalTitle">
          <header class="inv-modal-header">
            <div class="inv-header-left">
              <button type="button" class="inv-back-btn" id="invBackBtn"><i class="fa-solid fa-arrow-left"></i> Quay lại</button>
              <div class="inv-modal-title-wrap">
                <h3 id="invModalTitle"><i class="fa-solid fa-file-invoice-dollar"></i> Xuất Hóa Đơn SmartSign · ${esc(order.maDonHang || order._id)}</h3>
                <span class="inv-policy-badge ${isRate10 ? 'is-10' : ''}"><i class="fa-solid fa-scale-balanced"></i> ${esc(policyText)}</span>
                <span class="inv-issued-badge" id="invIssuedBadge" ${order.daXuatHoaDon ? '' : 'hidden'}><i class="fa-solid fa-circle-check"></i> ${esc(order.mbMat ? `Đã tạo: ${order.mbMat}` : 'Đã tạo hóa đơn')}</span>
              </div>
            </div>
            <button type="button" class="inv-modal-close" id="invCloseBtn" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
          </header>

          <div class="inv-workspace" id="invWorkspace">
            <div class="inv-form-pane">
              <div class="inv-modal-body">
                <div class="inv-section">
                  <div class="inv-section-head">
                    <h4><i class="fa-solid fa-building"></i> Thông tin người mua &amp; ký hiệu</h4>
                  </div>
                  <div class="inv-buyer-grid">
                    <div class="inv-field span-3">
                      <label for="invMst">Mã số thuế (MST) *</label>
                      <input id="invMst" class="form-input" value="${esc(order.mst)}" maxlength="20" placeholder="MST công ty">
                    </div>
                    <div class="inv-field span-6">
                      <label for="invCompany">Tên đơn vị mua hàng *</label>
                      <input id="invCompany" class="form-input" value="${esc(order.tenCongTy || order.tenKhachHang)}" maxlength="250" placeholder="Tên công ty">
                    </div>
                    <div class="inv-field span-3">
                      <label for="invKyHieu">Ký hiệu HĐ (KHHDon)</label>
                      <input id="invKyHieu" class="form-input" value="${esc(config.kyHieuHoaDon)}" maxlength="10" placeholder="C26TAA / C27TAA">
                    </div>
                    <div class="inv-field span-5">
                      <label for="invAddress">Địa chỉ xuất hóa đơn *</label>
                      <input id="invAddress" class="form-input" value="${esc(order.diaChi)}" maxlength="300" placeholder="Địa chỉ công ty trên GPKD">
                    </div>
                    <div class="inv-field span-3">
                      <label for="invEmail">Email nhận HĐ</label>
                      <input id="invEmail" class="form-input" type="email" value="${esc(order.email)}" maxlength="160">
                    </div>
                    <div class="inv-field span-2">
                      <label for="invPhone">SĐT</label>
                      <input id="invPhone" class="form-input" value="${esc(order.sdt)}" maxlength="30">
                    </div>
                    <div class="inv-field span-2">
                      <label for="invPaymentMethod">HTTT</label>
                      <select id="invPaymentMethod" class="form-select">
                        <option value="TM/CK" selected>TM/CK</option>
                        <option value="CK">CK</option>
                        <option value="TM">TM</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div class="inv-section">
                  <div class="inv-section-head">
                    <h4><i class="fa-solid fa-list"></i> Chi tiết hàng hóa / dịch vụ</h4>
                    <div class="inv-head-actions">
                      <div class="inv-mode-toggle" id="invModeToggle">
                        <button type="button" data-mode="SAU_THUE" class="${state.cheDoGia === 'SAU_THUE' ? 'is-active' : ''}">Giá gồm VAT</button>
                        <button type="button" data-mode="TRUOC_THUE" class="${state.cheDoGia === 'TRUOC_THUE' ? 'is-active' : ''}">Trước thuế</button>
                      </div>
                      <button type="button" class="btn btn-secondary" id="invAddRowBtn" style="padding:.28rem .6rem;font-size:.74rem;"><i class="fa-solid fa-plus"></i> Thêm dòng</button>
                    </div>
                  </div>
                  <div class="inv-table-wrap">
                    <table class="inv-items-table">
                      <colgroup>
                        <col class="inv-col-name">
                        <col class="inv-col-dvt">
                        <col class="inv-col-sl">
                        <col class="inv-col-price">
                        <col class="inv-col-tax">
                        <col class="inv-col-pre">
                        <col class="inv-col-vat">
                        <col class="inv-col-total">
                        <col class="inv-col-del">
                      </colgroup>
                      <thead>
                        <tr>
                          <th>Tên hàng hóa / dịch vụ</th>
                          <th>ĐVT</th>
                          <th style="text-align:center;">SL</th>
                          <th id="invPriceInputHeader">Gồm VAT</th>
                          <th>Thuế</th>
                          <th class="num">Trước thuế</th>
                          <th class="num">Tiền thuế</th>
                          <th class="num">Thành tiền</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody id="invItemsBody"></tbody>
                    </table>
                  </div>
                  <div class="inv-tax-breakdown" id="invTaxBreakdown"></div>
                  <div class="inv-words" id="invWords"></div>
                  <div class="inv-notice" id="invMixedTaxNotice" hidden>
                    <i class="fa-solid fa-circle-info"></i> Hóa đơn gồm nhiều mức thuế suất — hệ thống tự cộng tách riêng từng nhóm KCT / 8% / 10% khi gửi SmartSign.
                  </div>
                </div>

                <div class="inv-section">
                  <div class="inv-section-head">
                    <h4><i class="fa-solid fa-code-compare"></i> Đối chiếu giá đơn hàng &amp; giá xuất hóa đơn</h4>
                  </div>
                  <div class="inv-compare-strip">
                    <div class="inv-kpi"><span>Thành tiền đơn</span><strong>${fmt(order.thanhTienDon)} đ</strong></div>
                    <div class="inv-kpi"><span>Thực thu đơn</span><strong>${fmt(order.thucThuDon)} đ</strong></div>
                    <div class="inv-kpi is-highlight"><span>Tổng xuất HĐ</span><strong id="invKpiTotal">0 đ</strong></div>
                    <div class="inv-kpi is-diff is-zero" id="invKpiDiffBox"><span>Lệch (${order.thucThuDon > 0 ? 'Thực thu' : 'Giá đơn'})</span><strong id="invKpiDiff">0 đ</strong></div>
                  </div>
                  <div class="inv-field" id="invDiffReasonWrap" style="margin-top:.55rem;" hidden>
                    <label for="invDiffReason">Ghi chú / lý do xuất khác giá đơn (tùy chọn — lưu vào lịch sử đơn)</label>
                    <input id="invDiffReason" class="form-input" maxlength="400" placeholder="VD: Khách yêu cầu xuất theo giá hợp đồng / gộp phí dịch vụ...">
                  </div>
                  <div class="inv-notice is-warn">
                    <i class="fa-solid fa-shield-halved"></i> Giá xuất hóa đơn lưu riêng để đối chiếu, <strong>không làm thay đổi Thành tiền, Thực thu hay Công nợ</strong> đơn hàng.
                  </div>
                </div>

                <div class="inv-error" id="invModalError" hidden></div>
              </div>

              <footer class="inv-modal-footer">
                <button type="button" class="btn btn-secondary" id="invCancelBtn">Đóng</button>
                <button type="button" class="btn btn-secondary" id="invPreviewBtn"><i class="fa-regular fa-file-pdf"></i> Xem trước PDF mẫu</button>
                <button type="button" class="btn btn-primary" id="invSubmitBtn"><i class="fa-solid fa-paper-plane"></i> Xuất Hóa Đơn SmartSign</button>
              </footer>
            </div>

            <aside class="inv-pdf-pane" id="invPdfPane" hidden>
              <div class="inv-pdf-pane-head">
                <span class="inv-pdf-pane-title" id="invPdfPaneTitle"><i class="fa-solid fa-file-pdf"></i> PDF Mẫu Hóa Đơn</span>
                <div class="inv-pdf-pane-actions">
                  <button type="button" class="inv-pdf-icon-btn" id="invPdfZoomOutBtn" title="Thu nhỏ PDF"><i class="fa-solid fa-magnifying-glass-minus"></i></button>
                  <button type="button" class="inv-pdf-zoom-label" id="invPdfZoomResetBtn" title="Về 100% vừa khung">100%</button>
                  <button type="button" class="inv-pdf-icon-btn" id="invPdfZoomInBtn" title="Phóng to PDF"><i class="fa-solid fa-magnifying-glass-plus"></i></button>
                  <button type="button" class="inv-pdf-icon-btn" id="invPdfReloadBtn" title="Cập nhật lại PDF theo nội dung hiện tại"><i class="fa-solid fa-rotate"></i></button>
                  <button type="button" class="inv-pdf-icon-btn" id="invPdfExpandBtn" title="Mở phóng to PDF"><i class="fa-solid fa-up-right-and-down-left-from-center"></i></button>
                  <a class="inv-pdf-icon-btn" id="invPdfDownloadLink" download="hoa-don-mau.pdf" title="Tải PDF"><i class="fa-solid fa-download"></i></a>
                  <button type="button" class="inv-pdf-icon-btn" id="invPdfCloseBtn" title="Đóng khung PDF"><i class="fa-solid fa-xmark"></i></button>
                </div>
              </div>
              <div class="inv-pdf-pane-body" id="invPdfViewer"></div>
            </aside>
          </div>
        </div>
      </div>`);

    state.escHandler = event => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', state.escHandler);

    document.getElementById('invBackBtn')?.addEventListener('click', close);
    document.getElementById('invCloseBtn')?.addEventListener('click', close);
    document.getElementById('invCancelBtn')?.addEventListener('click', close);
    document.getElementById('invPreviewBtn')?.addEventListener('click', handlePreviewPdf);
    document.getElementById('invSubmitBtn')?.addEventListener('click', handleSubmit);
    document.getElementById('invPdfCloseBtn')?.addEventListener('click', closeSidePdf);
    document.getElementById('invPdfZoomOutBtn')?.addEventListener('click', () => {
      if (!state.pdfUrl) return;
      state.pdfZoom = Math.max(0.75, Math.round((state.pdfZoom - 0.25) * 100) / 100);
      renderSidePdfCurrent();
    });
    document.getElementById('invPdfZoomResetBtn')?.addEventListener('click', () => {
      if (!state.pdfUrl) return;
      state.pdfZoom = 1;
      renderSidePdfCurrent();
    });
    document.getElementById('invPdfZoomInBtn')?.addEventListener('click', () => {
      if (!state.pdfUrl) return;
      state.pdfZoom = Math.min(2.25, Math.round((state.pdfZoom + 0.25) * 100) / 100);
      renderSidePdfCurrent();
    });
    document.getElementById('invPdfReloadBtn')?.addEventListener('click', () => {
      if (state.pdfIssued && typeof reopenInvoicePdfPreview === 'function') {
        reopenInvoicePdfPreview({ stopPropagation() {} }, state.order._id, true);
      } else {
        handlePreviewPdf();
      }
    });
    document.getElementById('invPdfExpandBtn')?.addEventListener('click', () => {
      if (state.pdfUrl && typeof showInvoicePdf === 'function') {
        showInvoicePdf(state.pdfUrl, {
          isInvoice: state.pdfIssued,
          orderId: state.order._id,
          pdfSource: 'draft',
          pdfTthDon: 0
        });
      }
    });

    document.getElementById('invAddRowBtn')?.addEventListener('click', () => {
      state.items.push({
        tenSanPham: '',
        donViTinh: 'Gói',
        maSanPham: `SP${String(state.items.length + 1).padStart(2, '0')}`,
        soLuong: 1,
        giaNhap: 0,
        thueSuat: state.config.thueSuatChiuThue,
        loaiSanPham: ''
      });
      renderItemsRows();
    });

    document.getElementById('invModeToggle')?.addEventListener('click', event => {
      const btn = event.target.closest('button[data-mode]');
      if (!btn || btn.dataset.mode === state.cheDoGia) return;
      state.cheDoGia = btn.dataset.mode;
      document.querySelectorAll('#invModeToggle button').forEach(b => b.classList.toggle('is-active', b.dataset.mode === state.cheDoGia));
      updateSummaryUI();
    });

    const tbody = document.getElementById('invItemsBody');
    tbody?.addEventListener('input', event => {
      const field = event.target.dataset.invField;
      const row = event.target.closest('tr[data-inv-idx]');
      if (!field || !row) return;
      const idx = Number(row.dataset.invIdx);
      if (!state.items[idx]) return;
      state.items[idx][field] = event.target.value;
      updateSummaryUI();
    });
    tbody?.addEventListener('change', event => {
      const field = event.target.dataset.invField;
      const row = event.target.closest('tr[data-inv-idx]');
      if (!field || !row) return;
      const idx = Number(row.dataset.invIdx);
      if (!state.items[idx]) return;
      state.items[idx][field] = event.target.value;
      updateSummaryUI();
    });
    tbody?.addEventListener('click', event => {
      const delBtn = event.target.closest('button[data-inv-del]');
      if (!delBtn || state.items.length <= 1) return;
      const idx = Number(delBtn.dataset.invDel);
      state.items.splice(idx, 1);
      renderItemsRows();
    });

    renderItemsRows();
  }

  async function open(orderId) {
    if (!orderId) return;
    try {
      const resp = await fetch(`${apiBase()}/api/invoice/prepare/${encodeURIComponent(orderId)}`);
      const result = await resp.json().catch(() => ({}));
      if (!resp.ok || !result.success) {
        throw new Error(result.message || 'Không thể tải thông tin xuất hóa đơn.');
      }
      state.order = result.data.order;
      state.config = result.data.config;
      state.cheDoGia = 'SAU_THUE';
      state.items = (result.data.items || []).map(item => ({ ...item }));
      state.submitting = false;
      state.previewing = false;
      state.pdfZoom = 1;
      renderModal();
    } catch (error) {
      alert(error.message || 'Không thể mở màn hình xuất hóa đơn.');
    }
  }

  window.InvoiceModal = { open, close };
})();
