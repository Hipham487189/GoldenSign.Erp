// Quản lý UNC theo trang; tệp chỉ được tải khi xem.
(function () {
  let uncOrders = [];
  let trang = 1;
  let tong = 0;
  let choDuyet = 0;
  let tongTrang = 1;
  let lanTai = 0;
  let boLocTrangThai = 'ALL';
  let boLocNcc = 'ALL';
  let danhSachNcc = [];

  async function loadUncOrders(trangMoi = trang) {
    const thuTu = ++lanTai;
    const params = new URLSearchParams({ page: trangMoi, limit: 50, status: boLocTrangThai, ncc: boLocNcc });
    const response = await fetch(`${API_URL}/unc/danh-sach?${params.toString()}`);
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải danh sách UNC.');
    if (thuTu !== lanTai) return false;
    const duLieu = result.data;
    trang = duLieu.page;
    tong = duLieu.total;
    choDuyet = duLieu.choDuyet;
    tongTrang = duLieu.totalPages;
    danhSachNcc = duLieu.nccs || danhSachNcc;
    uncOrders = duLieu.items.map(don => ({
      ...don, loaiUnc: don.phieu.loai, maPhieu: don.phieu.maPhieu,
      'Số Tiền UNC': don.phieu.soTien, 'Ngày Thanh Toán UNC': don.phieu.ngay,
      'Kỳ Thanh Toán UNC': don.phieu.kyThanhToan || String(don.phieu.ngay || '').slice(0, 7),
      'Ngày Upload UNC': don.phieu.ngayGui, 'Trạng Thái UNC': don.phieu.trangThai,
      'Người Duyệt UNC': don.phieu.nguoiDuyet || '',
      'Ghi Chú Từ Chối UNC': don.phieu.lyDoTuChoi, 'Tên File UNC': don.phieu.tenTep,
      'Nội Dung UNC': don.phieu.ghiChu,
      'Tên Ngân Hàng UNC': don.phieu.tenNganHang || '',
      'Mã Giao Dịch UNC': don.phieu.maGiaoDich || '',
      phanBo: don.phieu.phanBo || [],
      chuyenNcc: don.phieu.chuyenNcc || null,
      daChuyenNcc: don.phieu.daChuyenNcc === true,
      hasUncImage: don.phieu.coTep,
      canhBaoTrungUnc: don.phieu.canhBaoTrungUnc || null,
      nccHienThi: Array.isArray(don.phieu.nccList) && don.phieu.nccList.length ? don.phieu.nccList.join(', ') : (don.NCC || '')
    }));
    return true;
  }

  function isAdmin() {
    return currentUser?.role?.name === 'Admin';
  }

  function canManageOwnUnc() {
    const role = currentUser?.role;
    const hasOwnScope = role?.dataScopes?.orders === 'own' || (!role?.dataScopes?.orders && ['Nhân Viên', 'Chỉ Xem'].includes(role?.name));
    const isNhapLieu = role?.name === 'Nhập Liệu';
    const actions = role?.accessControl?.resources?.orders?.actions || [];
    const hasManageOrders = Boolean(role?.permissions?.includes('manage_orders') || actions.includes('edit') || actions.includes('full'));
    return !isAdmin() && (hasOwnScope || isNhapLieu) && hasManageOrders;
  }

  function mauNguoiDangKy(ten) {
    const tenChuan = String(ten).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').trim().toUpperCase();
    const mauCoDinh = {
      HI: '#15803d',
      'QUOC AN': '#2563eb',
      YEN: '#dc2626',
      BOI: '#c2410c',
      THANG: '#7c3aed',
      NGUYEN: '#8b5cf6',
      THAO: '#0284c7'
    };
    if (mauCoDinh[tenChuan]) return mauCoDinh[tenChuan];
    let ma = 0;
    for (const kyTu of tenChuan) ma = (ma * 31 + kyTu.charCodeAt(0)) >>> 0;
    const bangMau = ['#0369a1', '#047857', '#0f766e', '#1d4ed8', '#0e7490', '#15803d', '#2563eb', '#0d9488'];
    return bangMau[ma % bangMau.length];
  }

  function chuanHoaNcc(ncc) {
    return String(ncc || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  const NCC_DUOC_CHUYEN_UNC = new Set(['NEX', 'FPT', 'EASYINVOICEHUONG', 'WIN', 'CA2NCM', 'ICA', 'NCCA', 'WINCA', 'VIETTEL']);

  function uncRow(order) {
    const status = order['Trạng Thái UNC'] || 'Chờ Duyệt';
    const statusClass = status === 'Đã Duyệt' ? 'status-yes' : status === 'Từ Chối' ? 'status-no' : 'status-pending';
    const id = encodeURIComponent(String(order._id)).replace(/'/g, '%27');
    const moi = order.loaiUnc === 'moi';
    const maPhieu = encodeURIComponent(String(order.maPhieu || '')).replace(/'/g, '%27');
    const viewBtn = order.hasUncImage ? `<button class="btn btn-secondary unc-action-btn" type="button" title="Xem UNC" aria-label="Xem UNC" onclick="${moi ? `viewUncMoi(decodeURIComponent('${id}'), decodeURIComponent('${maPhieu}'))` : `viewUncFile(decodeURIComponent('${id}'))`}"><i class="fa-solid fa-eye"></i></button>` : '';
    const historyBtn = `<button class="btn btn-secondary unc-action-btn" type="button" title="Lịch sử" aria-label="Xem lịch sử phiếu UNC" onclick="xemLichSuUnc(decodeURIComponent('${id}'), decodeURIComponent('${maPhieu}'))"><i class="fa-solid fa-clock-rotate-left"></i></button>`;
    const canReview = isAdmin() && (moi ? status === 'Chờ Duyệt' : status !== 'Đã Duyệt');
    const coTheChuyenNcc = order.chuyenNcc
      ? Boolean(order.chuyenNcc.coTheChuyen)
      : (() => {
          const nccs = Array.isArray(order.phieu?.nccList) && order.phieu.nccList.length
            ? order.phieu.nccList
            : [order.NCC];
          return nccs.some(ncc => NCC_DUOC_CHUYEN_UNC.has(chuanHoaNcc(ncc)));
        })();
    const canTransfer = (isAdmin() || currentUser?.role?.permissions?.includes('manage_internal_finance')) && status === 'Đã Duyệt' && coTheChuyenNcc;
    const transferBtn = canTransfer ? `<button class="btn btn-success unc-action-btn unc-transfer-btn" type="button" title="${order.daChuyenNcc ? 'Đã chuyển NCC' : 'Chuyển NCC'}" aria-label="${order.daChuyenNcc ? 'Đã chuyển NCC' : 'Chuyển sang Thanh Toán NCC'}" ${order.daChuyenNcc ? 'disabled' : `onclick="chuyenUncSangNcc(decodeURIComponent('${id}'), decodeURIComponent('${maPhieu}'))"`}><i class="fa-solid fa-${order.daChuyenNcc ? 'check-double' : 'money-bill-transfer'}"></i></button>` : '';
    const xuLy = moi ? `updateUncMoi(decodeURIComponent('${id}'), decodeURIComponent('${maPhieu}'), ` : `updateUncStatus(decodeURIComponent('${id}'), `;
    const reviewBtns = canReview ? `<button class="btn btn-success unc-action-btn" type="button" title="Duyệt" aria-label="Duyệt phiếu UNC" onclick="${xuLy}'Đã Duyệt')"><i class="fa-solid fa-check"></i></button><button class="btn btn-danger unc-action-btn" type="button" title="Từ chối" aria-label="Từ chối phiếu UNC" onclick="${xuLy}'Từ Chối')"><i class="fa-solid fa-xmark"></i></button>` : '';
    const canEdit = isAdmin() || (!moi && canManageOwnUnc() && status !== 'Đã Duyệt');
    const editBtns = canEdit ? `<button class="btn btn-secondary unc-action-btn" type="button" title="Sửa phiếu" aria-label="Sửa phiếu UNC" onclick="${moi ? `editUncMoi(decodeURIComponent('${id}'), decodeURIComponent('${maPhieu}'))` : `editUncPayment(decodeURIComponent('${id}'))`}"><i class="fa-solid fa-pen"></i></button>${!moi && canManageOwnUnc() ? `<button class="btn btn-danger unc-action-btn" type="button" title="Xóa phiếu" aria-label="Xóa phiếu UNC" onclick="deleteUncPayment(decodeURIComponent('${id}'))"><i class="fa-solid fa-trash"></i></button>` : ''}` : '';
    const rejectionNote = status === 'Từ Chối' && order['Ghi Chú Từ Chối UNC'] ? `<small style="display:block;margin-top:4px;">Lý do: ${escapeHtml(order['Ghi Chú Từ Chối UNC'])}</small>` : '';
    const tenNguoiDuyet = String(order['Người Duyệt UNC'] || '').trim();
    const mauNguoiDuyet = mauNguoiDangKy(tenNguoiDuyet || 'Chưa rõ');
    const nguoiDuyet = status === 'Đã Duyệt' && tenNguoiDuyet ? `<small class="unc-review-person" style="--unc-register-color:${mauNguoiDuyet}"><span aria-hidden="true"></span>${escapeHtml(tenNguoiDuyet)}</small>` : '';
    const ckParts = [
      order['Tên Ngân Hàng UNC'],
      order['Mã Giao Dịch UNC'] ? `GD: ${order['Mã Giao Dịch UNC']}` : '',
      order['Nội Dung UNC']
    ].filter(Boolean);
    const ckMeta = ckParts.length ? `<small style="display:block;margin-top:3px;color:var(--text-muted);max-width:240px;white-space:normal;word-break:break-word;">${escapeHtml(ckParts.join(' · '))}</small>` : '';
    const tenKhachHang = escapeHtml(order['Tên Khách Hàng'] || '--');
    const tenNguoiDangKy = String(order['Nhân Viên Đăng Ký'] || 'Chưa rõ').trim();
    const mauDangKy = mauNguoiDangKy(tenNguoiDangKy);
    const nguoiDangKy = escapeHtml(tenNguoiDangKy);
    const tenCongTy = escapeHtml(order['Tên Công Ty '] || '--');
    const mst = escapeHtml(order.MST || '--');
    const dupInfo = order.canhBaoTrungUnc?.coTrung ? order.canhBaoTrungUnc : null;
    const dupRowClass = dupInfo ? ' class="unc-row-duplicate"' : '';
    const dupDonText = (dupInfo?.cacDonTrung || []).slice(0, 3).map(d => {
      const donLabel = d.maDon || '--';
      const mstLabel = d.mst ? ` (${d.mst})` : '';
      const tienLabel = d.soTien ? ` · ${Number(d.soTien).toLocaleString('vi-VN')} đ` : '';
      return `${donLabel}${mstLabel}${tienLabel}`;
    }).join('; ');
    const dupBadge = dupInfo ? `<div class="unc-dup-flag"><div class="unc-dup-flag-title"><i class="fa-solid fa-triangle-exclamation"></i> CẢNH BÁO TRÙNG UNC</div>${dupDonText ? `<div class="unc-dup-flag-meta">Trùng: ${escapeHtml(dupDonText)}</div>` : ''}${dupInfo.lyDoXacNhan ? `<div class="unc-dup-flag-reason">Lý do gửi: ${escapeHtml(dupInfo.lyDoXacNhan)}</div>` : ''}</div>` : '';
    return `<tr${dupRowClass}><td>${escapeHtml(order['Mã Đơn Hàng'] || '--')}</td><td><span class="unc-customer-name">${tenKhachHang}</span><small class="unc-register-person" style="--unc-register-color:${mauDangKy}"><span aria-hidden="true"></span>${nguoiDangKy}</small></td><td><span class="unc-company-name">${tenCongTy}</span><small class="unc-mst">MST: ${mst}</small></td><td>${escapeHtml(order.nccHienThi || order.NCC || '--')}</td><td style="text-align:right;">${Number(order['Số Tiền UNC'] || 0).toLocaleString('vi-VN')} đ</td><td><div>${escapeHtml(order['Tên File UNC'] || '--')}</div>${ckMeta}</td><td>${escapeHtml(order['Ngày Thanh Toán UNC'] ? new Date(order['Ngày Thanh Toán UNC']).toLocaleDateString('vi-VN') : '--')}<small class="cell-sub">Kỳ ${escapeHtml(order['Kỳ Thanh Toán UNC'] || '--')}</small></td><td>${escapeHtml(order['Ngày Upload UNC'] ? new Date(order['Ngày Upload UNC']).toLocaleString('vi-VN') : '--')}</td><td><span class="status-badge ${statusClass}">${escapeHtml(status)}</span>${nguoiDuyet}${rejectionNote}${dupBadge}</td><td><div class="unc-action-buttons">${viewBtn}${historyBtn}${reviewBtns}${editBtns}${transferBtn}</div></td></tr>`;
  }

  function paintUncManagement() {
    document.getElementById('currentMonthRevenue').innerText = `${tong} phiếu UNC`;
    document.getElementById('totalOrdersCount').innerText = `${choDuyet} chờ duyệt`;
    const subTabsHtml = window.UncNccTraPhi?.renderSubTabs ? window.UncNccTraPhi.renderSubTabs('orders') : '';
    const rows = uncOrders.length ? uncOrders.map(uncRow).join('') : '<tr><td colspan="10" class="empty-state">Không có phiếu UNC phù hợp bộ lọc.</td></tr>';
    const boLocNccOptions = danhSachNcc.map(ncc => `<option value="${escapeHtml(ncc)}" ${boLocNcc === ncc ? 'selected' : ''}>${escapeHtml(ncc)}</option>`).join('');
    document.getElementById('mainContainerBox').innerHTML = `${subTabsHtml}<div class="overview-card" style="width:100%;"><div class="overview-card-title"><i class="fa-solid fa-file-circle-check"></i> Danh Sách Phiếu UNC</div><div class="unc-filter-bar"><div class="form-group"><label class="form-label" for="uncFilterStatus">Trạng thái</label><select id="uncFilterStatus" class="form-select" onchange="locDanhSachUnc()"><option value="ALL">Tất cả trạng thái</option>${['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'].map(item => `<option value="${item}" ${boLocTrangThai === item ? 'selected' : ''}>${item}</option>`).join('')}</select></div><div class="form-group"><label class="form-label" for="uncFilterNcc">Nhà cung cấp</label><select id="uncFilterNcc" class="form-select" onchange="locDanhSachUnc()"><option value="ALL">Tất cả NCC</option>${boLocNccOptions}</select></div><span class="unc-filter-count">${tong.toLocaleString('vi-VN')} kết quả</span></div><div style="overflow-x:auto;"><table class="unc-management-table"><thead><tr><th>Mã Đơn</th><th>Khách Hàng</th><th>Tên Công Ty / MST</th><th>NCC</th><th style="text-align:right;">Số Tiền UNC</th><th>Tệp UNC</th><th>Ngày / Kỳ Thanh Toán</th><th>Ngày Gửi</th><th>Trạng Thái</th><th>${isAdmin() ? 'Quản Lý Duyệt' : 'Cập Nhật'}</th></tr></thead><tbody>${rows}</tbody></table></div><div>Trang ${trang}/${tongTrang} <button type="button" class="btn btn-secondary" onclick="chuyenTrangUnc(${trang - 1})" ${trang <= 1 ? 'disabled' : ''}>Trước</button> <button type="button" class="btn btn-secondary" onclick="chuyenTrangUnc(${trang + 1})" ${trang >= tongTrang ? 'disabled' : ''}>Tiếp</button></div></div>`;
    document.querySelector('[data-unc-subtab="ncc-tra-phi"]')?.addEventListener('click', () => {
      const box = document.getElementById('mainContainerBox');
      window.UncNccTraPhi?.renderTab(box, () => window.renderUncManagement?.());
    });
    document.querySelector('[data-unc-subtab="tam-ung-nv"]')?.addEventListener('click', () => {
      const box = document.getElementById('mainContainerBox');
      window.UncTamUngNhanVien?.renderTab(box, () => window.renderUncManagement?.());
    });
    document.querySelector('[data-unc-subtab="unc-gop-khach"]')?.addEventListener('click', () => {
      const box = document.getElementById('mainContainerBox');
      window.UncGopKhach?.renderTab(box, () => window.renderUncManagement?.());
    });
  }

  window.locDanhSachUnc = async function () {
    boLocTrangThai = document.getElementById('uncFilterStatus')?.value || 'ALL';
    boLocNcc = document.getElementById('uncFilterNcc')?.value || 'ALL';
    try {
      await loadUncOrders(1);
      paintUncManagement();
    } catch (error) {
      showAppToast(error.message, 'Lỗi lọc phiếu UNC');
    }
  };

  window.xemLichSuUnc = async function (orderId, maPhieu) {
    document.getElementById('uncHistoryModal')?.remove();
    try {
      const response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}/history`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải lịch sử UNC.');
      const order = uncOrders.find(item => String(item._id) === String(orderId) && String(item.maPhieu || '') === String(maPhieu || ''));
      const rows = (result.data || []).map(item => {
        const changes = (item.changes || []).map(change => `<li><strong>${escapeHtml(change.field || 'Thay đổi')}</strong>${change.from ? `: ${escapeHtml(change.from)}` : ''}${change.to ? ` → ${escapeHtml(change.to)}` : ''}</li>`).join('');
        return `<div class="unc-history-item"><div><strong>${escapeHtml(item.changedBy || 'Hệ thống')}</strong><span>${new Date(item.changedAt).toLocaleString('vi-VN')}</span></div>${item.reason ? `<p>${escapeHtml(item.reason)}</p>` : ''}<ul>${changes}</ul></div>`;
      }).join('') || '<div class="empty-state">Chưa có lịch sử thay đổi UNC.</div>';
      document.body.insertAdjacentHTML('beforeend', `<div class="modal payment-upload-modal active" id="uncHistoryModal" onclick="if(event.target === this) closeUncHistoryModal()"><div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="uncHistoryTitle"><div class="modal-header"><h3 id="uncHistoryTitle"><i class="fa-solid fa-clock-rotate-left"></i> Lịch sử UNC • ${escapeHtml(order?.['Mã Đơn Hàng'] || orderId)}</h3><button type="button" class="modal-close-btn" onclick="closeUncHistoryModal()"><i class="fa-solid fa-xmark"></i></button></div><div class="unc-history-list">${rows}</div><div class="modal-footer"><button type="button" class="btn btn-secondary" onclick="closeUncHistoryModal()">Đóng</button></div></div></div>`);
    } catch (error) {
      showAppToast(error.message, 'Lỗi lịch sử UNC');
    }
  };

  window.closeUncHistoryModal = function () {
    document.getElementById('uncHistoryModal')?.remove();
  };

  window.renderUncManagement = async function () {
    const lan = lanTai + 1;
    if (currentTab === 'unc-management') document.getElementById('mainContainerBox').innerHTML = '<div class="empty-state">Đang tải danh sách UNC...</div>';
    try {
      const [ok] = await Promise.all([
        loadUncOrders(),
        window.UncNccTraPhi?.laySoChoDuyet?.().catch(() => 0),
        window.UncTamUngNhanVien?.laySoChoDuyet?.().catch(() => 0),
        window.UncGopKhach?.laySoChoDuyet?.().catch(() => 0)
      ]);
      if (ok && currentTab === 'unc-management') paintUncManagement();
    } catch (error) {
      if (lan === lanTai && currentTab === 'unc-management') {
        document.getElementById('mainContainerBox').innerHTML = `<div class="empty-state">Không thể tải danh sách UNC: ${escapeHtml(error.message)}</div>`;
      }
    }
  };

  window.chuyenTrangUnc = async function (trangMoi) {
    if (trangMoi < 1 || trangMoi > tongTrang) return;
    try { if (await loadUncOrders(trangMoi) && currentTab === 'unc-management') paintUncManagement(); }
    catch (error) { alert(`Không thể tải danh sách UNC: ${error.message}`); }
  };

  window.chuyenUncSangNcc = function (orderId, maPhieu) {
    const order = uncOrders.find(item => String(item._id) === String(orderId) && String(item.maPhieu || '') === String(maPhieu || ''));
    if (!order) return alert('Không tìm thấy phiếu UNC.');
    document.getElementById('uncTransferModal')?.remove();
    const ttChuyen = order.chuyenNcc;
    const duDieuKien = Array.isArray(ttChuyen?.duDieuKien) ? ttChuyen.duDieuKien : [];
    const khongDuDieuKien = Array.isArray(ttChuyen?.khongDuDieuKien) ? ttChuyen.khongDuDieuKien : [];
    const chuaPhanBo = Number(ttChuyen?.chuaPhanBo || 0);
    const tongPhieu = Number(order['Số Tiền UNC'] || 0);
    const soTienChuyen = duDieuKien.length ? Number(ttChuyen.tongChuyen || 0) : tongPhieu;
    const money = soTienChuyen.toLocaleString('vi-VN');
    const nccLabel = duDieuKien.length
      ? duDieuKien.map(item => item.supplier).join(', ')
      : (order.nccHienThi || order.NCC || '--');
    const soTienSub = duDieuKien.length && soTienChuyen !== tongPhieu
      ? `<small class="cell-sub">Tổng phiếu UNC: ${tongPhieu.toLocaleString('vi-VN')} đ</small>`
      : '';
    const canHienChiTiet = duDieuKien.length > 1 || khongDuDieuKien.length > 0 || chuaPhanBo > 0;
    const tachPhieuHtml = duDieuKien.length > 1
      ? `<div class="unc-transfer-split-list"><div class="unc-transfer-section-title">Sẽ tách thành ${duDieuKien.length} phiếu Thanh Toán NCC:</div>${duDieuKien.map(item => `<div class="unc-transfer-split-item"><span>${escapeHtml(item.supplier)}</span><strong>${Number(item.amount || 0).toLocaleString('vi-VN')} đ</strong></div>`).join('')}</div>`
      : '';
    const boQuaHtml = khongDuDieuKien.length
      ? `<div class="unc-transfer-skip-note"><i class="fa-solid fa-circle-info"></i> Bỏ qua NCC chưa cho phép chuyển: ${khongDuDieuKien.map(item => `${escapeHtml(item.supplier)} (${Number(item.amount || 0).toLocaleString('vi-VN')} đ)`).join(', ')}.</div>`
      : '';
    const chuaPhanBoHtml = chuaPhanBo > 0
      ? `<div class="unc-transfer-warn"><i class="fa-solid fa-triangle-exclamation"></i> Phiếu còn <strong>${chuaPhanBo.toLocaleString('vi-VN')} đ</strong> chưa phân bổ vào sản phẩm nên phần này không chuyển sang Thanh Toán NCC.</div>`
      : '';
    const breakdownHtml = canHienChiTiet ? `<div class="unc-transfer-breakdown">${tachPhieuHtml}${boQuaHtml}${chuaPhanBoHtml}</div>` : '';
    const paymentDate = order['Ngày Thanh Toán UNC'] ? new Date(order['Ngày Thanh Toán UNC']).toLocaleDateString('vi-VN') : '--';
    const note = order['Nội Dung UNC'] || '';
    document.body.insertAdjacentHTML('beforeend', `<div class="modal payment-upload-modal active" id="uncTransferModal" onclick="if(event.target === this) closeUncTransferModal()"><div class="modal-content" role="dialog" aria-modal="true" aria-labelledby="uncTransferTitle"><div class="modal-header"><h3 id="uncTransferTitle"><i class="fa-solid fa-money-bill-transfer"></i> Chuyển UNC sang Thanh Toán NCC</h3><button type="button" class="modal-close-btn" onclick="closeUncTransferModal()"><i class="fa-solid fa-xmark"></i></button></div><div class="payment-upload-order">Vui lòng kiểm tra thông tin trước khi xác nhận.</div><div class="payment-upload-form"><div class="payment-upload-row"><div class="form-group"><label class="form-label">Mã đơn</label><div class="form-input">${escapeHtml(order['Mã Đơn Hàng'] || '--')}</div></div><div class="form-group"><label class="form-label">Nhà cung cấp</label><div class="form-input">${escapeHtml(nccLabel)}</div></div></div><div class="payment-upload-row"><div class="form-group"><label class="form-label">Số tiền chuyển</label><div class="form-input"><strong>${money} đ</strong>${soTienSub}</div></div><div class="form-group"><label class="form-label">Ngày Thanh Toán</label><div class="form-input">${escapeHtml(paymentDate)}</div></div></div>${breakdownHtml}<div class="payment-upload-row"><div class="form-group"><label class="form-label">Nhân viên đăng ký</label><div class="form-input">${escapeHtml(order['Nhân Viên Đăng Ký'] || '--')}</div></div><div class="form-group"><label class="form-label" for="uncTransferPeriod">Kỳ Thanh Toán</label><input id="uncTransferPeriod" class="form-input" type="month" value="${escapeHtml(order['Kỳ Thanh Toán UNC'] || String(order['Ngày Thanh Toán UNC'] || '').slice(0, 7))}" required></div></div><div class="form-group"><label class="form-label">Ghi chú chuyển</label><div class="form-input" style="min-height:38px;white-space:normal;">${escapeHtml(note || 'Sao chép từ phiếu UNC')}</div></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" onclick="closeUncTransferModal()">Hủy</button><button type="button" id="uncTransferConfirmBtn" class="btn btn-success" onclick="xacNhanChuyenUncSangNcc(decodeURIComponent('${encodeURIComponent(orderId)}'), decodeURIComponent('${encodeURIComponent(maPhieu || '')}'))"><i class="fa-solid fa-money-bill-transfer"></i> Xác nhận chuyển NCC</button></div></div></div>`);
  };

  window.closeUncTransferModal = function () {
    document.getElementById('uncTransferModal')?.remove();
  };

  window.xacNhanChuyenUncSangNcc = async function (orderId, maPhieu) {
    const submitBtn = document.getElementById('uncTransferConfirmBtn');
    try {
      const paymentPeriod = document.getElementById('uncTransferPeriod')?.value || '';
      if (!paymentPeriod) return alert('Vui lòng chọn Kỳ Thanh Toán.');
      if (submitBtn) submitBtn.disabled = true;
      const response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}/chuyen-ncc`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ maPhieu, paymentPeriod })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể chuyển UNC sang Thanh Toán NCC.');
      closeUncTransferModal();
      await loadUncOrders();
      paintUncManagement();
      const soPhieuTao = Array.isArray(result.items) ? result.items.length : 1;
      showAppToast(soPhieuTao > 1
        ? `Đã chuyển phiếu UNC sang Thanh Toán NCC (${soPhieuTao} phiếu NCC).`
        : 'Đã chuyển phiếu UNC sang Thanh Toán NCC.');
    } catch (error) {
      alert(error.message);
    } finally {
      if (submitBtn && submitBtn.isConnected) submitBtn.disabled = false;
    }
  };

  function xacNhanDuyetPhieuTrung(order) {
    if (!order?.canhBaoTrungUnc?.coTrung) return true;
    const cacDon = (order.canhBaoTrungUnc.cacDonTrung || []).map(d => `- ${d.maDon || '--'} (${d.mst || '--'} · ${Number(d.soTien || 0).toLocaleString('vi-VN')} đ)`).join('\n');
    const lyDo = order.canhBaoTrungUnc.lyDoXacNhan || '(Không ghi lý do)';
    return window.confirm(`⚠ CẢNH BÁO: Phiếu UNC này có dấu hiệu TRÙNG!\n\n${cacDon || 'Có đơn trùng thông tin UNC.'}\n\nLý do người gửi: ${lyDo}\n\nAnh có chắc chắn muốn DUYỆT phiếu này không?`);
  }

  window.updateUncMoi = async function (orderId, maPhieu, trangThai) {
    if (trangThai === 'Đã Duyệt') {
      const order = uncOrders.find(item => String(item._id) === String(orderId) && String(item.maPhieu || '') === String(maPhieu || ''));
      if (!xacNhanDuyetPhieuTrung(order)) return;
    }
    const lyDoTuChoi = trangThai === 'Từ Chối' ? window.prompt('Nhập nguyên nhân từ chối phiếu UNC:') : '';
    if (lyDoTuChoi === null) return;
    if (trangThai === 'Từ Chối' && !lyDoTuChoi.trim()) return alert('Vui lòng nhập nguyên nhân từ chối.');
    try {
      const response = await fetch(`${API_URL}/unc-nhieu-san-pham/${encodeURIComponent(orderId)}/${encodeURIComponent(maPhieu)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trangThai, lyDoTuChoi })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xử lý phiếu UNC.');
      if (typeof orderPageCache !== 'undefined' && orderPageCache?.clear) orderPageCache.clear();
      await window.renderUncManagement();
      showAppToast(trangThai === 'Đã Duyệt' ? 'Đã duyệt phiếu UNC.' : 'Đã từ chối phiếu UNC.');
    } catch (error) { alert(`Không thể xử lý phiếu UNC: ${error.message}`); }
  };

  window.viewUncMoi = async function (orderId, maPhieu) {
    try {
      const response = await fetch(`${API_URL}/unc-nhieu-san-pham/${encodeURIComponent(orderId)}/${encodeURIComponent(maPhieu)}/file`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải tệp UNC.');
      const { ten, duLieu } = result.data;
      const viewer = document.getElementById('invoicePdfViewer');
      const download = document.getElementById('invoicePdfDownload');
      document.getElementById('invoicePdfModal').classList.add('active');
      download.href = duLieu;
      download.download = ten;
      download.onclick = null;
      if (duLieu.startsWith('data:application/pdf;base64,')) {
        const hienThi = showInvoicePdf(duLieu);
        download.onclick = null;
        await hienThi;
      } else if (duLieu.startsWith('data:image/')) {
        const anh = document.createElement('img');
        anh.src = duLieu;
        anh.alt = ten;
        anh.style.cssText = 'display:block;max-width:100%;max-height:100%;margin:auto;object-fit:contain;background:#fff';
        viewer.replaceChildren(anh);
      } else viewer.textContent = 'Định dạng này không hỗ trợ xem trực tiếp. Hãy bấm Tải xuống.';
    } catch (error) { alert(`Không thể xem tệp UNC: ${error.message}`); }
  };

  window.updateUncStatus = async function (orderId, status) {
    if (status === 'Đã Duyệt') {
      const order = uncOrders.find(item => item.loaiUnc === 'cu' && String(item._id) === String(orderId));
      if (!xacNhanDuyetPhieuTrung(order)) return;
    }
    const rejectionNote = status === 'Từ Chối' ? window.prompt('Nhập nguyên nhân từ chối phiếu UNC:') : '';
    if (status === 'Từ Chối' && rejectionNote === null) return;
    if (status === 'Từ Chối' && !rejectionNote.trim()) return alert('Vui lòng nhập nguyên nhân từ chối.');
    try {
      const response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 'Trạng Thái UNC': status, 'Ghi Chú Từ Chối UNC': rejectionNote })
      });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể cập nhật trạng thái UNC.');
      if (typeof orderPageCache !== 'undefined' && orderPageCache?.clear) orderPageCache.clear();
      await loadUncOrders();
      paintUncManagement();
      showAppToast(status === 'Đã Duyệt' ? 'Đã duyệt phiếu UNC.' : 'Đã từ chối phiếu UNC.');
    } catch (error) {
      alert(`Không thể cập nhật trạng thái UNC: ${error.message}`);
    }
  };

  window.editUncPayment = function (orderId) {
    const order = uncOrders.find(item => item.loaiUnc === 'cu' && String(item._id) === String(orderId));
    if (!order) return;
    const date = new Date(order['Ngày Thanh Toán UNC'] || '');
    const dateValue = Number.isNaN(date.getTime()) ? '' : new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    document.getElementById('paymentUploadModal')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<div class="modal payment-upload-modal active" id="paymentUploadModal" onclick="if(event.target === this) closePaymentUploadModal()"><div class="modal-content"><div class="modal-header"><h3><i class="fa-solid fa-pen"></i> Cập nhật phiếu UNC</h3><button type="button" class="modal-close-btn" onclick="closePaymentUploadModal()"><i class="fa-solid fa-xmark"></i></button></div><div class="payment-upload-order">Đơn <strong>${escapeHtml(order['Mã Đơn Hàng'] || '--')}</strong></div><div class="payment-upload-form"><div class="payment-upload-row"><div class="form-group"><label class="form-label">Số tiền UNC</label><input id="editUncAmount" class="form-input" type="number" min="1" step="1" value="${escapeHtml(order['Số Tiền UNC'] || '')}"></div><div class="form-group"><label class="form-label">Ngày thanh toán</label><input id="editUncDate" class="form-input" type="date" value="${dateValue}" onchange="document.getElementById('editUncPeriod').value=this.value.slice(0,7)"></div></div><div class="payment-upload-row"><div class="form-group"><label class="form-label">Kỳ Thanh Toán</label><input id="editUncPeriod" class="form-input" type="month" value="${escapeHtml(order['Kỳ Thanh Toán UNC'] || dateValue.slice(0, 7))}"></div><div class="form-group"><label class="form-label">Tên ngân hàng</label><input id="editUncBank" class="form-input" value="${escapeHtml(order['Tên Ngân Hàng UNC'] || '')}" placeholder="VD: Vietcombank, ACB..."></div></div><div class="payment-upload-row"><div class="form-group"><label class="form-label">Mã giao dịch / Tham chiếu</label><input id="editUncRef" class="form-input" value="${escapeHtml(order['Mã Giao Dịch UNC'] || '')}" placeholder="VD: FT26331..."></div><div class="form-group"><label class="form-label">Nội dung chuyển khoản / Ghi chú</label><input id="editUncNote" class="form-input" value="${escapeHtml(order['Nội Dung UNC'] || '')}"></div></div><div class="form-group"><label class="form-label">Ảnh UNC / giấy báo Có</label><div class="payment-upload-dropzone" onclick="document.getElementById('editUncFile').click()"><i class="fa-solid fa-cloud-arrow-up"></i><span>Chọn tệp mới nếu cần thay</span><small id="editUncFileName">${escapeHtml(order['Tên File UNC'] || 'PNG, JPG, PDF tối đa 3MB')}</small><input id="editUncFile" type="file" accept="image/*,.pdf" hidden onchange="document.getElementById('editUncFileName').textContent=this.files[0]?.name||''"></div></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" onclick="closePaymentUploadModal()">Hủy</button><button type="button" class="btn btn-primary" onclick="saveUncPayment('${escapeHtml(order._id)}')"><i class="fa-solid fa-floppy-disk"></i> Lưu cập nhật</button></div></div></div>`);
  };

  window.saveUncPayment = async function (orderId) {
    const amount = Number(document.getElementById('editUncAmount')?.value || 0);
    const paymentDate = document.getElementById('editUncDate')?.value || '';
    const paymentPeriod = document.getElementById('editUncPeriod')?.value || '';
    const bankName = document.getElementById('editUncBank')?.value.trim() || '';
    const transRef = document.getElementById('editUncRef')?.value.trim() || '';
    const note = document.getElementById('editUncNote')?.value.trim() || '';
    const file = document.getElementById('editUncFile')?.files?.[0];
    if (!Number.isFinite(amount) || amount <= 0) return alert('Vui lòng nhập số tiền UNC hợp lệ.');
    if (!paymentDate) return alert('Vui lòng chọn ngày thanh toán.');
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(paymentPeriod)) return alert('Vui lòng chọn kỳ thanh toán hợp lệ.');
    if (file && file.size > 3 * 1024 * 1024) return alert('Tệp UNC không được vượt quá 3MB.');
    try {
      const imageData = file
        ? (typeof window.nenTepTruocKhiTaiLen === 'function'
          ? await window.nenTepTruocKhiTaiLen(file, { maxDimension: 1280, quality: 0.72, minCompressBytes: 40 * 1024, preferWebp: true })
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            }))
        : '';
      const payload = {
        cheDoSua: true,
        'Số Tiền UNC': amount,
        'Ngày Thanh Toán UNC': paymentDate,
        'Kỳ Thanh Toán UNC': paymentPeriod,
        'Tên Ngân Hàng UNC': bankName,
        'Mã Giao Dịch UNC': transRef,
        'Nội Dung UNC': note
      };
      if (file) {
        payload['Ảnh UNC'] = imageData;
        payload['Tên File UNC'] = file.name;
      }
      let response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      let result = await response.json();
      if (response.status === 409 && result.code === 'UNC_TRUNG_CAN_XAC_NHAN') {
        const lyDoTrungUnc = window.prompt(`${result.message}\n\nNhập lý do xác nhận lưu (tối thiểu 5 ký tự):`);
        if (lyDoTrungUnc === null) return;
        if (lyDoTrungUnc.trim().length < 5) return alert('Lý do xác nhận phải có ít nhất 5 ký tự.');
        response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...payload, xacNhanTrungUnc: true, lyDoTrungUnc: lyDoTrungUnc.trim() })
        });
        result = await response.json();
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể cập nhật phiếu UNC.');
      closePaymentUploadModal();
      await loadUncOrders();
      paintUncManagement();
      showAppToast('Đã cập nhật phiếu UNC, khoản cũ được hoàn tác nếu đã duyệt và phiếu chờ duyệt lại.');
    } catch (error) {
      alert(`Không thể cập nhật phiếu UNC: ${error.message}`);
    }
  };

  window.editUncMoi = async function (orderId, maPhieu) {
    const order = uncOrders.find(item => item.loaiUnc === 'moi' && String(item._id) === String(orderId) && String(item.maPhieu) === String(maPhieu));
    if (!order) return alert('Không tìm thấy phiếu UNC.');
    document.getElementById('paymentUploadModal')?.remove();
    try {
      const response = await fetch(`${API_URL}/detail/${encodeURIComponent(orderId)}`);
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể tải chi tiết đơn hàng.');
      const danhSach = result.data?.chiTietSanPham || [];
      const phanBo = new Map((order.phanBo || []).map(item => [String(item.maDong), Number(item.soTien) || 0]));
      const fields = danhSach.map((dong, index) => `<div class="form-group"><label class="form-label">${escapeHtml(dong.tenSanPham || `Sản phẩm ${index + 1}`)}</label><input class="form-input edit-unc-allocation" data-line="${escapeHtml(dong.maDong)}" type="number" min="0" step="1" value="${phanBo.get(String(dong.maDong)) || 0}"></div>`).join('');
      document.body.insertAdjacentHTML('beforeend', `<div class="modal payment-upload-modal active" id="paymentUploadModal" onclick="if(event.target === this) closePaymentUploadModal()"><div class="modal-content"><div class="modal-header"><h3><i class="fa-solid fa-pen"></i> Admin chỉnh sửa UNC nhiều sản phẩm</h3><button type="button" class="modal-close-btn" onclick="closePaymentUploadModal()"><i class="fa-solid fa-xmark"></i></button></div><div class="payment-upload-order">Đơn <strong>${escapeHtml(order['Mã Đơn Hàng'] || '--')}</strong> · Phiếu ${escapeHtml(maPhieu)}</div><div class="payment-upload-form"><div class="payment-upload-row"><div class="form-group"><label class="form-label">Số tiền UNC</label><input id="editUncAmount" class="form-input" type="number" min="1" step="1" value="${Number(order['Số Tiền UNC']) || 0}"></div><div class="form-group"><label class="form-label">Ngày thanh toán</label><input id="editUncDate" class="form-input" type="date" value="${escapeHtml(order['Ngày Thanh Toán UNC'] || '')}" onchange="document.getElementById('editUncPeriod').value=this.value.slice(0,7)"></div></div><div class="payment-upload-row"><div class="form-group"><label class="form-label">Kỳ thanh toán</label><input id="editUncPeriod" class="form-input" type="month" value="${escapeHtml(order['Kỳ Thanh Toán UNC'] || '')}"></div><div class="form-group"><label class="form-label">Tên ngân hàng</label><input id="editUncBank" class="form-input" value="${escapeHtml(order['Tên Ngân Hàng UNC'] || '')}"></div></div><div class="payment-upload-row"><div class="form-group"><label class="form-label">Mã giao dịch</label><input id="editUncRef" class="form-input" value="${escapeHtml(order['Mã Giao Dịch UNC'] || '')}"></div><div class="form-group"><label class="form-label">Ghi chú</label><input id="editUncNote" class="form-input" value="${escapeHtml(order['Nội Dung UNC'] || '')}"></div></div><div class="payment-upload-phan-bo"><strong>Phân bổ theo sản phẩm</strong>${fields}</div><div class="form-group"><label class="form-label">Tệp UNC thay thế (không bắt buộc)</label><input id="editUncFile" class="form-input" type="file" accept="image/*,.pdf"></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" onclick="closePaymentUploadModal()">Hủy</button><button type="button" class="btn btn-primary" onclick="saveUncMoi('${escapeHtml(orderId)}','${escapeHtml(maPhieu)}')"><i class="fa-solid fa-floppy-disk"></i> Lưu và chờ duyệt lại</button></div></div></div>`);
    } catch (error) {
      alert(`Không thể mở phiếu UNC: ${error.message}`);
    }
  };

  window.saveUncMoi = async function (orderId, maPhieu) {
    const soTien = Number(document.getElementById('editUncAmount')?.value || 0);
    const file = document.getElementById('editUncFile')?.files?.[0];
    const phanBo = [...document.querySelectorAll('.edit-unc-allocation')].map(input => ({
      maDong: input.dataset.line,
      soTien: Number(input.value || 0)
    })).filter(item => item.soTien > 0);
    if (!Number.isSafeInteger(soTien) || soTien <= 0) return alert('Vui lòng nhập số tiền UNC hợp lệ.');
    if (file && file.size > 3 * 1024 * 1024) return alert('Tệp UNC không được vượt quá 3MB.');
    if (!phanBo.length || phanBo.reduce((sum, item) => sum + item.soTien, 0) > soTien) return alert('Phân bổ UNC không hợp lệ.');
    try {
      let tep;
      if (file) {
        const duLieu = typeof window.nenTepTruocKhiTaiLen === 'function'
          ? await window.nenTepTruocKhiTaiLen(file, { maxDimension: 1280, quality: 0.72, minCompressBytes: 40 * 1024, preferWebp: true })
          : await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = reject;
              reader.readAsDataURL(file);
            });
        tep = { ten: file.name, duLieu };
      }
      const bodyObj = {
        soTien,
        ngay: document.getElementById('editUncDate')?.value || '',
        kyThanhToan: document.getElementById('editUncPeriod')?.value || '',
        tenNganHang: document.getElementById('editUncBank')?.value.trim() || '',
        maGiaoDich: document.getElementById('editUncRef')?.value.trim() || '',
        ghiChu: document.getElementById('editUncNote')?.value.trim() || '',
        phanBo,
        ...(tep ? { tep } : {})
      };
      let response = await fetch(`${API_URL}/unc-nhieu-san-pham/${encodeURIComponent(orderId)}/${encodeURIComponent(maPhieu)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyObj)
      });
      let result = await response.json();
      if (response.status === 409 && result.code === 'UNC_TRUNG_CAN_XAC_NHAN') {
        const lyDoTrungUnc = window.prompt(`${result.message}\n\nNhập lý do xác nhận lưu (tối thiểu 5 ký tự):`);
        if (lyDoTrungUnc === null) return;
        if (lyDoTrungUnc.trim().length < 5) return alert('Lý do xác nhận phải có ít nhất 5 ký tự.');
        response = await fetch(`${API_URL}/unc-nhieu-san-pham/${encodeURIComponent(orderId)}/${encodeURIComponent(maPhieu)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...bodyObj, xacNhanTrungUnc: true, lyDoTrungUnc: lyDoTrungUnc.trim() })
        });
        result = await response.json();
      }
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể cập nhật phiếu UNC.');
      closePaymentUploadModal();
      await loadUncOrders();
      paintUncManagement();
      showAppToast('Đã cập nhật phiếu UNC, khoản cũ được hoàn tác nếu đã duyệt và phiếu chờ duyệt lại.');
    } catch (error) {
      alert(`Không thể cập nhật phiếu UNC: ${error.message}`);
    }
  };

  window.deleteUncPayment = async function (orderId) {
    if (!window.confirm('Bạn có chắc muốn xóa phiếu UNC này?')) return;
    try {
      const response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || 'Không thể xóa phiếu UNC.');
      await loadUncOrders();
      paintUncManagement();
      showAppToast('Đã xóa phiếu UNC.');
    } catch (error) {
      alert(`Không thể xóa phiếu UNC: ${error.message}`);
    }
  };

  window.viewUncFile = async function (orderId) {
    const viewer = document.getElementById('invoicePdfViewer');
    const download = document.getElementById('invoicePdfDownload');
    document.getElementById('invoicePdfModal').classList.add('active');
    viewer.innerHTML = '<div class="invoice-pdf-loading">Đang tải UNC...</div>';
    let data = '', name = 'unc';
    try {
      const response = await fetch(`${API_URL}/unc/${encodeURIComponent(orderId)}/file`);
      const result = await response.json();
      data = result.data?.['Ảnh UNC'] || '';
      name = result.data?.['Tên File UNC'] || name;
    } catch (error) { console.warn(error); }
    if (!data) { viewer.innerHTML = '<div class="invoice-pdf-loading">Không tải được tệp UNC.</div>'; return; }
    download.href = data;
    download.download = name;
    if (data.startsWith('data:application/pdf')) showInvoicePdf(data);
    else if (data.startsWith('data:image/')) viewer.innerHTML = `<img src="${data}" alt="${escapeHtml(name)}" style="display:block;max-width:100%;max-height:100%;margin:auto;object-fit:contain;background:#fff;">`;
    else viewer.innerHTML = '<div class="invoice-pdf-loading">Định dạng này không hỗ trợ xem trực tiếp. Hãy bấm Tải xuống.</div>';
  };
})();