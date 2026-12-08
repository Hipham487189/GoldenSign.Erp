(function () {
  const NHAN_BUOC_HO_SO = {
    khach_hang: 'Khách hàng',
    hi_nhan: 'Hi nhận',
    xu_ly_noi_bo: 'Xử lý nội bộ',
    nop_ncc: 'Đã nộp NCC'
  };

  const trangThaiHs = {
    trang: 1,
    tongTrang: 1,
    tuKhoa: '',
    stage: '',
    boDieuKhien: null,
    timerTim: null,
    hoSoDangMo: null
  };

  const $ = id => document.getElementById(id);

  function thoatHtml(giaTri) {
    return String(giaTri ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function layCauNoi() {
    return window.MobileAppBridge || null;
  }

  function laAdmin() {
    const u = layCauNoi()?.layNguoiDung?.();
    return Boolean(u && (u.role?.name === 'Admin' || u.isSuperAdmin));
  }

  function coQuyenXemHoSo() {
    const u = layCauNoi()?.layNguoiDung?.();
    if (!u) return false;
    if (u.role?.name === 'Admin' || u.isSuperAdmin) return true;
    const perms = u.role?.permissions || [];
    return perms.includes('view_customers');
  }

  function chuyenNgayVnSangIso(giaTri) {
    const chuoi = String(giaTri || '').trim();
    const khopVn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(chuoi);
    if (khopVn) {
      return `${khopVn[3]}-${khopVn[2].padStart(2, '0')}-${khopVn[1].padStart(2, '0')}`;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(chuoi)) return chuoi.slice(0, 10);
    return '';
  }

  function chuyenNgayIsoSangVn(giaTri) {
    const chuoi = String(giaTri || '').trim();
    const khopIso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(chuoi);
    if (khopIso) return `${khopIso[3]}/${khopIso[2]}/${khopIso[1]}`;
    return chuoi;
  }

  function layClassBadgeBuoc(buoc) {
    if (buoc === 'nop_ncc') return 'xanh-la';
    if (buoc === 'xu_ly_noi_bo') return 'xanh-duong';
    if (buoc === 'hi_nhan') return 'vang';
    return 'xam';
  }

  function dongBoQuyen() {
    const btnTao = $('btnMoTaoHoSoMoi');
    if (btnTao) btnTao.hidden = !laAdmin();
  }

  function capNhatNhanChipChang(stages, total) {
    const wrap = $('chipChangHoSo');
    if (!wrap || !stages) return;
    const banDoTen = {
      '': `Tất cả (${total || 0})`,
      khach_hang: `Khách hàng (${stages.khach_hang || 0})`,
      hi_nhan: `Hi nhận (${stages.hi_nhan || 0})`,
      xu_ly_noi_bo: `Xử lý nội bộ (${stages.xu_ly_noi_bo || 0})`,
      nop_ncc: `Đã nộp NCC (${stages.nop_ncc || 0})`
    };
    wrap.querySelectorAll('[data-stage]').forEach(btn => {
      const st = btn.dataset.stage || '';
      if (banDoTen[st]) btn.textContent = banDoTen[st];
    });
  }

  async function taiDanhSachHoSo() {
    const bridge = layCauNoi();
    const container = $('danhSachHoSo');
    const thongTin = $('thongTinDanhSachHoSo');
    const phanTrang = $('phanTrangHoSo');
    if (!bridge?.goiApi || !container) return;

    if (trangThaiHs.boDieuKhien) trangThaiHs.boDieuKhien.abort();
    const controller = new AbortController();
    trangThaiHs.boDieuKhien = controller;

    container.innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    if (phanTrang) phanTrang.hidden = true;

    try {
      const params = new URLSearchParams({
        page: String(trangThaiHs.trang),
        limit: '20'
      });
      if (trangThaiHs.tuKhoa) params.set('q', trangThaiHs.tuKhoa);
      if (trangThaiHs.stage) params.set('stage', trangThaiHs.stage);

      const res = await bridge.goiApi(`/api/hoso?${params.toString()}`, { signal: controller.signal });
      const items = Array.isArray(res?.data) ? res.data : [];
      const meta = res?.meta || {};
      trangThaiHs.tongTrang = Math.max(1, Number(meta.totalPages || 1));

      if (res?.summary?.stages) {
        capNhatNhanChipChang(res.summary.stages, res.summary.total);
      }
      if (thongTin) {
        thongTin.textContent = `Tổng ${meta.total || items.length} hồ sơ • Trang ${meta.page || trangThaiHs.trang}/${trangThaiHs.tongTrang}`;
      }

      if (!items.length) {
        container.innerHTML = '<div class="trang-thai-rong">Không có hồ sơ phù hợp.</div>';
        return;
      }

      container.innerHTML = items.map((hs, idx) => {
        const buoc = hs.quyTrinhHoSo?.buocHienTai || 'khach_hang';
        const nhanBuoc = NHAN_BUOC_HO_SO[buoc] || 'Khách hàng';
        const nguoiGiu = hs.quyTrinhHoSo?.nguoiGiu || 'Khách Hàng';
        const congTy = hs['TÊN CÔNG TY'] || 'Chưa có tên công ty';
        const mst = hs.MST || 'Chưa có MST';
        const loai = hs['LOẠI'] || '';
        const ncc = hs.NCC || '';
        const tinhTrang = hs['TÌNH TRẠNG HỒ SƠ'] || '';
        return `
          <article class="the-don" data-hoso-idx="${idx}">
            <div class="the-dau">
              <span class="ma-don">${thoatHtml(hs.ID || '')}</span>
              <span class="nhan-tt ${layClassBadgeBuoc(buoc)}">${thoatHtml(nhanBuoc)}</span>
            </div>
            <div class="ten-khach">${thoatHtml(congTy)}</div>
            <div class="phu-de">MST: ${thoatHtml(mst)}${loai ? ` • ${thoatHtml(loai)}` : ''}${ncc ? ` • ${thoatHtml(ncc)}` : ''}</div>
            <div class="phu-de">Đang giữ: <strong>${thoatHtml(nguoiGiu)}</strong>${hs['NGÀY NHẬN'] ? ` • Nhận: ${thoatHtml(hs['NGÀY NHẬN'])}` : ''}</div>
            <div class="the-chan">
              <span class="phu-de">${thoatHtml(tinhTrang || 'Chưa phân loại')}</span>
              ${hs.coTepDinhKem ? '<span class="nhan-tt vang">Có tệp</span>' : ''}
            </div>
          </article>
        `;
      }).join('');
      container._items = items;

      if (phanTrang) {
        phanTrang.hidden = trangThaiHs.tongTrang <= 1;
        $('nhanTrangHoSo').textContent = `Trang ${meta.page || trangThaiHs.trang} / ${trangThaiHs.tongTrang}`;
        $('btnHsTruoc').disabled = trangThaiHs.trang <= 1;
        $('btnHsSau').disabled = trangThaiHs.trang >= trangThaiHs.tongTrang;
      }
    } catch (loi) {
      if (loi.name === 'AbortError') return;
      container.innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  function moHoSo() {
    if (!coQuyenXemHoSo()) {
      layCauNoi()?.hienThongBao?.('Bạn không có quyền xem hồ sơ', 'loi');
      return;
    }
    dongBoQuyen();
    layCauNoi()?.moSheet?.('sheetHoSo');
    taiDanhSachHoSo();
  }

  function lamMoiNeuDangMo() {
    const sheet = $('sheetHoSo');
    if (sheet && !sheet.hidden) {
      taiDanhSachHoSo();
    }
  }

  function taoHtmlNutChuyenBuoc(hs) {
    const buoc = hs.quyTrinhHoSo?.buocHienTai || 'khach_hang';
    const nguoiGiu = hs.quyTrinhHoSo?.nguoiGiu || '';
    const admin = laAdmin();
    const goiYNcc = hs.NCC || '';
    const nutBuoc = [];

    if (buoc === 'khach_hang') {
      nutBuoc.push(
        '<button type="button" class="nut nut-chinh nut-nho" data-hs-step-person="Hi">Chuyển Hi nhận</button>',
        '<button type="button" class="nut nut-phu nut-nho" data-hs-step-person="Thắng">Chuyển Thắng</button>',
        '<button type="button" class="nut nut-phu nut-nho" data-hs-step-person="Nguyên">Chuyển Nguyên</button>'
      );
    } else if (buoc === 'hi_nhan') {
      nutBuoc.push(
        '<button type="button" class="nut nut-chinh nut-nho" data-hs-step-person="Thắng">Giao Thắng</button>',
        '<button type="button" class="nut nut-chinh nut-nho" data-hs-step-person="Nguyên">Giao Nguyên</button>'
      );
    } else if (buoc === 'xu_ly_noi_bo') {
      const nguoiConLai = nguoiGiu === 'Thắng' ? 'Nguyên' : 'Thắng';
      nutBuoc.push(
        `<button type="button" class="nut nut-phu nut-nho" data-hs-step-person="${nguoiConLai}">Chuyển ${nguoiConLai}</button>`
      );
    }

    const choNopNcc = buoc === 'hi_nhan' || buoc === 'xu_ly_noi_bo';
    const htmlNopNcc = choNopNcc
      ? `<div class="hs-nop-ncc-row">
          <input id="hsStepNccInput" type="text" placeholder="Nhập NCC nộp (VD: VIETTEL, VINA...)" value="${thoatHtml(goiYNcc)}">
          <button type="button" class="nut nut-vang nut-nho" id="btnHsNopNcc">Nộp NCC</button>
        </div>`
      : '';

    const htmlLui = admin && buoc !== 'khach_hang'
      ? '<button type="button" class="nut nut-do nut-nho" id="btnHsLuiBuoc">Lùi bước (Admin)</button>'
      : '';

    if (!nutBuoc.length && !htmlNopNcc && !htmlLui) {
      return '<div class="phu-de">Hồ sơ đã hoàn tất nộp sang NCC.</div>';
    }

    return `
      <label class="truong-nhap" style="margin-top:8px;">
        <span>Ghi chú chuyển bước</span>
        <input id="hsStepGhiChu" type="text" maxlength="300" placeholder="Ghi chú (tuỳ chọn)...">
      </label>
      ${nutBuoc.length ? `<div class="hs-buoc-actions">${nutBuoc.join('')}</div>` : ''}
      ${htmlNopNcc}
      ${htmlLui ? `<div style="margin-top:8px;">${htmlLui}</div>` : ''}
    `;
  }

  function renderChiTietHoSo(hs) {
    trangThaiHs.hoSoDangMo = hs;
    $('ctHsTieuDe').textContent = hs.ID || 'Chi tiết hồ sơ';

    const dong = (nhan, giaTri) => giaTri
      ? `<div class="dong-chi-tiet"><span>${thoatHtml(nhan)}</span><strong>${thoatHtml(giaTri)}</strong></div>`
      : '';

    const sdt = String(hs['SDT NGƯỜI GỪI'] || '').trim();
    const sdtHtml = sdt
      ? `<div class="dong-chi-tiet"><span>SĐT người gửi</span><strong><a class="lien-ket-hanh-dong" href="tel:${thoatHtml(sdt)}">${thoatHtml(sdt)}</a></strong></div>`
      : '';

    const giayTo = ['HĐ/ Phiếu ĐK', 'Giấy XN/ BBBG', 'ĐKKD', 'CMND']
      .filter(k => String(hs[k] || '').trim())
      .join(', ');

    const buoc = hs.quyTrinhHoSo?.buocHienTai || 'khach_hang';
    const nhanBuoc = NHAN_BUOC_HO_SO[buoc] || 'Khách hàng';
    const lichSu = Array.isArray(hs.quyTrinhHoSo?.lichSu) ? hs.quyTrinhHoSo.lichSu : [];
    const htmlLichSu = lichSu.length
      ? `<div class="hs-lich-su-list">${[...lichSu].reverse().slice(0, 10).map(item => {
          const tg = item.thoiGian ? new Date(item.thoiGian).toLocaleString('vi-VN', { hour12: false }) : '';
          return `<div class="hs-lich-su-item">
            <div><strong>${thoatHtml(item.nguoiNhan || '')}</strong> <span class="phu-de">(${thoatHtml(NHAN_BUOC_HO_SO[item.denBuoc] || item.denBuoc || '')})</span></div>
            <div class="phu-de">${thoatHtml(item.nguoiThaoTac || '')}${tg ? ` • ${thoatHtml(tg)}` : ''}</div>
            ${item.ghiChu ? `<div class="phu-de">${thoatHtml(item.ghiChu)}</div>` : ''}
          </div>`;
        }).join('')}</div>`
      : '<div class="phu-de">Chưa có lịch sử chuyển bước.</div>';

    $('ctHsNoiDung').innerHTML = `
      <div class="nhom-chi-tiet">
        <h4>Thông tin hồ sơ</h4>
        ${dong('Mã hồ sơ', hs.ID)}
        ${dong('Tên công ty', hs['TÊN CÔNG TY'])}
        ${dong('MST', hs.MST)}
        ${dong('Loại sản phẩm', hs['LOẠI'])}
        ${dong('NCC', hs.NCC)}
        ${dong('Tình trạng HS', hs['TÌNH TRẠNG HỒ SƠ'])}
        ${dong('Ngày nhận', hs['NGÀY NHẬN'])}
        ${dong('NV nhận', hs['TÊN NHÂN VIÊN NHẬN'])}
        ${dong('Giấy tờ kèm', giayTo)}
      </div>

      <div class="nhom-chi-tiet">
        <h4>Người gửi &amp; Nơi nộp</h4>
        ${dong('Người gửi', hs['NGƯỜI GỬI'])}
        ${sdtHtml}
        ${dong('Địa chỉ', hs['ĐỊA CHỈ'])}
        ${dong('Nơi nộp', hs['Nơi Nộp'])}
        ${dong('Ngày nộp', hs['Ngày Nộp'])}
        ${dong('Ghi chú', hs['GHI CHÚ'])}
      </div>

      <div class="hang-2-nut khoang-duoi">
        ${hs.coTepDinhKem ? '<button type="button" class="nut nut-vang" id="btnHsXemTep">Xem tệp đính kèm</button>' : ''}
        ${laAdmin() ? '<button type="button" class="nut nut-chinh" id="btnHsMoSua">Sửa hồ sơ</button>' : ''}
      </div>

      <div class="khung-quy-trinh-hs">
        <div class="hang-giua">
          <strong>Quy trình xử lý</strong>
          <span class="nhan-tt ${layClassBadgeBuoc(buoc)}">${thoatHtml(nhanBuoc)} • ${thoatHtml(hs.quyTrinhHoSo?.nguoiGiu || 'Khách Hàng')}</span>
        </div>
        ${taoHtmlNutChuyenBuoc(hs)}
        <div style="margin-top:12px;">
          <strong style="font-size:13px;color:var(--mau-chinh);">Lịch sử quy trình</strong>
          ${htmlLichSu}
        </div>
      </div>
    `;

    $('btnHsXemTep')?.addEventListener('click', () => xemTepHoSo(hs.ID));
    $('btnHsMoSua')?.addEventListener('click', () => moSuaHoSo(hs));
    $('btnHsNopNcc')?.addEventListener('click', () => {
      const nccNop = $('hsStepNccInput')?.value?.trim() || '';
      if (!nccNop) return layCauNoi()?.hienThongBao?.('Vui lòng nhập tên NCC nộp', 'loi');
      chuyenBuocHoSo(hs.ID, { nccNop });
    });
    $('btnHsLuiBuoc')?.addEventListener('click', () => {
      chuyenBuocHoSo(hs.ID, { hanhDong: 'lui' });
    });
    $('ctHsNoiDung').querySelectorAll('[data-hs-step-person]').forEach(btn => {
      btn.addEventListener('click', () => {
        chuyenBuocHoSo(hs.ID, { nguoiNhan: btn.dataset.hsStepPerson });
      });
    });
  }

  async function moChiTietHoSo(maHoSo) {
    const bridge = layCauNoi();
    if (!bridge?.goiApi || !maHoSo) return;
    $('ctHsTieuDe').textContent = maHoSo;
    $('ctHsNoiDung').innerHTML = '<div class="khung-cho"></div><div class="khung-cho"></div>';
    bridge.moSheet('sheetChiTietHoSo');
    try {
      const res = await bridge.goiApi(`/api/hoso/${encodeURIComponent(maHoSo)}`);
      if (!res?.data) throw new Error('Không tải được chi tiết hồ sơ.');
      renderChiTietHoSo(res.data);
    } catch (loi) {
      $('ctHsNoiDung').innerHTML = `<div class="hop-loi">${thoatHtml(loi.message)}</div>`;
    }
  }

  async function xemTepHoSo(maHoSo) {
    const bridge = layCauNoi();
    if (!bridge?.goiApi) return;
    try {
      bridge.hienThongBao('Đang tải tệp đính kèm...');
      const res = await bridge.goiApi(`/api/hoso/${encodeURIComponent(maHoSo)}/file`);
      if (!res?.data?.duLieu) throw new Error('Hồ sơ chưa có tệp đính kèm.');
      bridge.moLightbox(res.data.ten || `Tệp ${maHoSo}`, res.data.duLieu);
    } catch (loi) {
      bridge.hienThongBao(loi.message, 'loi');
    }
  }

  async function chuyenBuocHoSo(maHoSo, tuyChon = {}) {
    const bridge = layCauNoi();
    if (!bridge?.goiApi) return;
    const ghiChu = $('hsStepGhiChu')?.value?.trim() || '';
    try {
      const res = await bridge.goiApi(`/api/hoso/${encodeURIComponent(maHoSo)}/quy-trinh`, {
        method: 'PATCH',
        body: { ...tuyChon, ghiChu }
      });
      bridge.hienThongBao(res.message || 'Đã cập nhật quy trình hồ sơ', 'thanh-cong');
      if (res.data) renderChiTietHoSo(res.data);
      taiDanhSachHoSo();
    } catch (loi) {
      bridge.hienThongBao(loi.message, 'loi');
    }
  }

  function moSuaHoSo(hs) {
    if (!laAdmin() || !hs) return layCauNoi()?.hienThongBao?.('Chỉ Admin mới được sửa hồ sơ', 'loi');
    trangThaiHs.hoSoDangMo = hs;
    $('hsSuaTieuDe').textContent = `Sửa ${hs.ID || 'hồ sơ'}`;
    $('hsSuaNgayNhan').value = chuyenNgayVnSangIso(hs['NGÀY NHẬN']);
    $('hsSuaNvNhan').value = hs['TÊN NHÂN VIÊN NHẬN'] || '';
    $('hsSuaMst').value = hs.MST || '';
    $('hsSuaTenCongTy').value = hs['TÊN CÔNG TY'] || '';
    $('hsSuaLoai').value = hs['LOẠI'] || '';
    $('hsSuaNcc').value = hs.NCC || '';
    $('hsSuaTinhTrang').value = hs['TÌNH TRẠNG HỒ SƠ'] || '';
    $('hsSuaGiayHd').checked = Boolean(String(hs['HĐ/ Phiếu ĐK'] || '').trim());
    $('hsSuaGiayXn').checked = Boolean(String(hs['Giấy XN/ BBBG'] || '').trim());
    $('hsSuaGiayDkkd').checked = Boolean(String(hs['ĐKKD'] || '').trim());
    $('hsSuaGiayCmnd').checked = Boolean(String(hs['CMND'] || '').trim());
    $('hsSuaNguoiGui').value = hs['NGƯỜI GỬI'] || '';
    $('hsSuaSdtNguoiGui').value = hs['SDT NGƯỜI GỪI'] || '';
    $('hsSuaDiaChi').value = hs['ĐỊA CHỈ'] || '';
    $('hsSuaNoiNop').value = hs['Nơi Nộp'] || '';
    $('hsSuaNgayNop').value = chuyenNgayVnSangIso(hs['Ngày Nộp']);
    $('hsSuaGhiChu').value = hs['GHI CHÚ'] || '';
    layCauNoi()?.moSheet?.('sheetSuaHoSo');
  }

  async function luuSuaHoSo() {
    const bridge = layCauNoi();
    const hs = trangThaiHs.hoSoDangMo;
    if (!bridge?.goiApi || !hs?.ID) return;

    const tenCongTy = $('hsSuaTenCongTy').value.trim();
    const ngayNhan = chuyenNgayIsoSangVn($('hsSuaNgayNhan').value);
    const ngayNop = chuyenNgayIsoSangVn($('hsSuaNgayNop').value);
    if (!ngayNhan) return bridge.hienThongBao('Vui lòng chọn ngày nhận', 'loi');
    if (!tenCongTy) return bridge.hienThongBao('Vui lòng nhập tên công ty', 'loi');

    const btn = $('btnLuuSuaHoSo');
    btn.disabled = true;
    btn.textContent = 'Đang lưu...';
    try {
      await bridge.goiApi(`/api/hoso/${encodeURIComponent(hs.ID)}`, {
        method: 'PUT',
        body: {
          data: {
            'NGÀY NHẬN': ngayNhan,
            'TÊN NHÂN VIÊN NHẬN': $('hsSuaNvNhan').value.trim(),
            MST: $('hsSuaMst').value.trim(),
            'TÊN CÔNG TY': tenCongTy,
            'LOẠI': $('hsSuaLoai').value.trim(),
            NCC: $('hsSuaNcc').value.trim(),
            'TÌNH TRẠNG HỒ SƠ': $('hsSuaTinhTrang').value,
            'HĐ/ Phiếu ĐK': $('hsSuaGiayHd').checked ? 'Có' : '',
            'Giấy XN/ BBBG': $('hsSuaGiayXn').checked ? 'Có' : '',
            'ĐKKD': $('hsSuaGiayDkkd').checked ? 'Có' : '',
            'CMND': $('hsSuaGiayCmnd').checked ? 'Có' : '',
            'NGƯỜI GỬI': $('hsSuaNguoiGui').value.trim(),
            'SDT NGƯỜI GỪI': $('hsSuaSdtNguoiGui').value.trim(),
            'ĐỊA CHỈ': $('hsSuaDiaChi').value.trim(),
            'Nơi Nộp': $('hsSuaNoiNop').value.trim(),
            'Ngày Nộp': ngayNop,
            'GHI CHÚ': $('hsSuaGhiChu').value.trim()
          }
        }
      });
      bridge.dongSheet('sheetSuaHoSo');
      bridge.hienThongBao('Đã lưu hồ sơ', 'thanh-cong');
      await moChiTietHoSo(hs.ID);
      taiDanhSachHoSo();
    } catch (loi) {
      bridge.hienThongBao(loi.message, 'loi');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Lưu thay đổi';
    }
  }

  function ganSuKienHoSo() {
    $('inpTimHoSo')?.addEventListener('input', e => {
      clearTimeout(trangThaiHs.timerTim);
      const val = e.target.value.trim();
      trangThaiHs.timerTim = setTimeout(() => {
        trangThaiHs.tuKhoa = val;
        trangThaiHs.trang = 1;
        taiDanhSachHoSo();
      }, 350);
    });

    $('chipChangHoSo')?.addEventListener('click', e => {
      const chip = e.target.closest('[data-stage]');
      if (!chip) return;
      $('chipChangHoSo').querySelectorAll('[data-stage]').forEach(b => b.classList.remove('dang-chon'));
      chip.classList.add('dang-chon');
      trangThaiHs.stage = chip.dataset.stage || '';
      trangThaiHs.trang = 1;
      taiDanhSachHoSo();
    });

    $('danhSachHoSo')?.addEventListener('click', e => {
      const card = e.target.closest('[data-hoso-idx]');
      if (!card) return;
      const hs = $('danhSachHoSo')._items?.[Number(card.dataset.hosoIdx)];
      if (hs?.ID) moChiTietHoSo(hs.ID);
    });

    $('btnHsTruoc')?.addEventListener('click', () => {
      if (trangThaiHs.trang > 1) {
        trangThaiHs.trang -= 1;
        taiDanhSachHoSo();
      }
    });

    $('btnHsSau')?.addEventListener('click', () => {
      if (trangThaiHs.trang < trangThaiHs.tongTrang) {
        trangThaiHs.trang += 1;
        taiDanhSachHoSo();
      }
    });

    $('btnMoTaoHoSoMoi')?.addEventListener('click', () => {
      layCauNoi()?.moNopHoSoTuDon?.({});
    });

    $('btnLuuSuaHoSo')?.addEventListener('click', luuSuaHoSo);
  }

  ganSuKienHoSo();

  window.MobileHoSo = {
    moHoSo,
    lamMoiNeuDangMo,
    dongBoQuyen
  };
})();
