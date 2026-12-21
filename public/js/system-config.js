(function () {
  const esc = value => (typeof escapeHtml === 'function' ? escapeHtml(value) : String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]));
  const apiBase = () => `${window.API_BASE_URL || ''}/api/cau-hinh`;
  const GROUP_ICONS = {
    tich_hop: 'fa-plug-circle-bolt',
    don_hang: 'fa-clipboard-list',
    cong_no: 'fa-scale-balanced',
    giao_dien: 'fa-palette',
    chung: 'fa-sliders'
  };
  const state = {
    container: null,
    items: [],
    groups: [],
    summary: { total: 0, enabled: 0, disabled: 0 },
    nhom: '',
    q: '',
    searchTimer: null,
    reqSeq: 0
  };

  function slugifyCode(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60);
  }

  async function apiJson(path = '', options = {}) {
    const response = await fetch(`${apiBase()}${path}`, {
      credentials: 'same-origin',
      ...options
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Không thể xử lý yêu cầu cấu hình.');
    }
    return result;
  }

  function toast(message, title = 'Cấu hình') {
    if (typeof showAppToast === 'function') showAppToast(message, title);
  }

  function groupLabel(ma) {
    return state.groups.find(g => g.ma === ma)?.ten || 'Cấu hình chung';
  }

  function renderCards() {
    const kpiBox = state.container?.querySelector('#scKpis');
    if (kpiBox) {
      kpiBox.innerHTML = `
        <div class="sc-kpi"><span>Tổng cấu hình</span><strong>${state.summary.total}</strong></div>
        <div class="sc-kpi is-on"><span>Đang bật</span><strong>${state.summary.enabled}</strong></div>
        <div class="sc-kpi is-off"><span>Đang tắt</span><strong>${state.summary.disabled}</strong></div>`;
    }

    const body = state.container?.querySelector('#scGroups');
    if (!body) return;
    if (!state.items.length) {
      body.innerHTML = '<div class="sc-empty"><i class="fa-solid fa-sliders"></i><p>Không có cấu hình nào phù hợp với bộ lọc hiện tại.</p></div>';
      return;
    }

    const grouped = new Map();
    state.items.forEach(item => {
      const key = item.nhom || 'chung';
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(item);
    });

    const orderedKeys = state.groups.map(g => g.ma).filter(k => grouped.has(k));
    grouped.forEach((_, k) => { if (!orderedKeys.includes(k)) orderedKeys.push(k); });

    body.innerHTML = orderedKeys.map(key => {
      const list = grouped.get(key) || [];
      const onCount = list.filter(i => i.dangBat).length;
      const icon = GROUP_ICONS[key] || 'fa-sliders';
      return `
        <section class="sc-group">
          <div class="sc-group-head">
            <h3><i class="fa-solid ${icon}"></i> ${esc(groupLabel(key))}</h3>
            <span class="sc-group-count">${onCount}/${list.length} đang bật</span>
          </div>
          <div class="sc-grid">
            ${list.map(item => `
              <article class="sc-card ${item.dangBat ? 'is-on' : 'is-off'}" data-ma="${esc(item.ma)}">
                <div class="sc-card-top">
                  <div>
                    <div class="sc-card-title">${esc(item.ten)}</div>
                    <code class="sc-card-code">${esc(item.ma)}</code>
                  </div>
                  <label class="sc-switch" title="${item.dangBat ? 'Đang bật — bấm để tắt' : 'Đang tắt — bấm để bật'}">
                    <input type="checkbox" class="sc-toggle" ${item.dangBat ? 'checked' : ''} aria-label="Bật tắt ${esc(item.ten)}">
                    <span class="sc-switch-track"></span>
                  </label>
                </div>
                <p class="sc-card-desc">${esc(item.moTa || 'Chưa có mô tả cho cấu hình này.')}</p>
                ${item.kieuDuLieu === 'text' ? `<div style="margin-bottom:.65rem;padding:.35rem .6rem;border-radius:8px;background:rgba(14,165,233,.12);color:var(--primary,#0ea5e9);font-size:.82rem;font-weight:700;display:inline-flex;align-items:center;gap:.35rem;"><i class="fa-solid fa-pen-to-square"></i> Giá trị: ${esc(item.giaTri || '--')}</div>` : ''}
                <div class="sc-card-foot">
                  <span>${item.nguoiCapNhat ? `Cập nhật: ${esc(item.nguoiCapNhat)}` : 'Mặc định hệ thống'}</span>
                  <div class="sc-card-btns">
                    <button type="button" class="sc-icon-btn sc-edit" title="Chỉnh sửa"><i class="fa-solid fa-pen"></i></button>
                    ${item.laMacDinh ? '' : '<button type="button" class="sc-icon-btn is-danger sc-delete" title="Xóa cấu hình"><i class="fa-solid fa-trash"></i></button>'}
                  </div>
                </div>
              </article>
            `).join('')}
          </div>
        </section>`;
    }).join('');
  }

  async function loadList() {
    const seq = ++state.reqSeq;
    const params = new URLSearchParams();
    if (state.nhom) params.set('nhom', state.nhom);
    if (state.q) params.set('q', state.q);
    const qs = params.toString();
    const result = await apiJson(qs ? `?${qs}` : '');
    if (seq !== state.reqSeq) return;
    state.items = result.data?.items || [];
    state.groups = result.data?.groups || [];
    state.summary = result.data?.summary || { total: state.items.length, enabled: 0, disabled: 0 };
    renderChips();
    renderCards();
  }

  function renderChips() {
    const chips = state.container?.querySelector('#scChips');
    if (!chips) return;
    const all = [{ ma: '', ten: 'Tất cả' }, ...state.groups];
    chips.innerHTML = all.map(g => `<button type="button" class="sc-chip ${state.nhom === g.ma ? 'is-active' : ''}" data-nhom="${esc(g.ma)}">${esc(g.ten)}</button>`).join('');
  }

  function openModal(item = null) {
    document.getElementById('scModalBackdrop')?.remove();
    const isEdit = Boolean(item);
    const groupOptions = (state.groups.length ? state.groups : [{ ma: 'chung', ten: 'Cấu hình chung' }])
      .map(g => `<option value="${esc(g.ma)}" ${item?.nhom === g.ma ? 'selected' : ''}>${esc(g.ten)}</option>`).join('');
    document.body.insertAdjacentHTML('beforeend', `
      <div class="sc-modal-backdrop" id="scModalBackdrop">
        <div class="sc-modal-card" role="dialog" aria-modal="true" aria-labelledby="scModalTitle">
          <div class="sc-modal-head">
            <h3 id="scModalTitle">${isEdit ? 'Chỉnh sửa cấu hình' : 'Thêm cấu hình mới'}</h3>
            <button type="button" class="sc-icon-btn sc-modal-close" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <form class="sc-modal-form" id="scModalForm">
            <label>Tên cấu hình
              <input class="form-input" name="ten" maxlength="120" required value="${esc(item?.ten || '')}" placeholder="Ví dụ: Tự động nhắc gia hạn CKS">
            </label>
            <label>Mã cấu hình (a-z, 0-9, _)
              <input class="form-input" name="ma" maxlength="60" required value="${esc(item?.ma || '')}" ${isEdit ? 'readonly' : ''} placeholder="tu_dong_nhac_gia_han">
            </label>
            <label>Nhóm cấu hình
              <select class="form-select" name="nhom">${groupOptions}</select>
            </label>
            <label>Mô tả chức năng
              <textarea class="form-input" name="moTa" rows="3" maxlength="400" placeholder="Mô tả tác dụng khi bật hoặc tắt cấu hình này...">${esc(item?.moTa || '')}</textarea>
            </label>
            ${item?.kieuDuLieu === 'text' ? `<label>Giá trị cấu hình
              <input class="form-input" name="giaTri" maxlength="120" value="${esc(item?.giaTri || '')}" placeholder="Nhập giá trị cấu hình...">
            </label>` : ''}
            <label class="sc-modal-check">
              <input type="checkbox" name="dangBat" ${item ? (item.dangBat ? 'checked' : '') : 'checked'}> Bật cấu hình ngay
            </label>
            <div class="sc-modal-error" id="scModalError" hidden></div>
            <div class="sc-modal-actions">
              <button type="button" class="btn btn-secondary sc-modal-close">Hủy</button>
              <button type="submit" class="btn btn-primary">${isEdit ? 'Lưu thay đổi' : 'Tạo cấu hình'}</button>
            </div>
          </form>
        </div>
      </div>`);

    const backdrop = document.getElementById('scModalBackdrop');
    const form = document.getElementById('scModalForm');
    let maEdited = isEdit;
    if (!isEdit) {
      form.elements.ma.addEventListener('input', () => { maEdited = true; });
      form.elements.ten.addEventListener('input', () => {
        if (!maEdited) form.elements.ma.value = slugifyCode(form.elements.ten.value);
      });
    }
    backdrop.addEventListener('click', event => {
      if (event.target === backdrop || event.target.closest('.sc-modal-close')) backdrop.remove();
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const errBox = document.getElementById('scModalError');
      errBox.hidden = true;
      const payload = {
        ma: form.elements.ma.value.trim().toLowerCase(),
        ten: form.elements.ten.value.trim(),
        nhom: form.elements.nhom.value,
        moTa: form.elements.moTa.value.trim(),
        dangBat: form.elements.dangBat.checked,
        ...(form.elements.giaTri ? { giaTri: form.elements.giaTri.value.trim() } : {})
      };
      try {
        if (isEdit) {
          await apiJson(`/${encodeURIComponent(item.ma)}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          toast(`Đã cập nhật cấu hình "${payload.ten}".`);
        } else {
          await apiJson('', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          toast(`Đã thêm cấu hình "${payload.ten}".`);
        }
        backdrop.remove();
        await loadList();
      } catch (error) {
        errBox.textContent = error.message;
        errBox.hidden = false;
      }
    });
  }

  function bindEvents(container) {
    container.addEventListener('click', async event => {
      const chip = event.target.closest('.sc-chip');
      if (chip) {
        state.nhom = chip.dataset.nhom || '';
        loadList().catch(err => toast(err.message, 'Lỗi'));
        return;
      }
      if (event.target.closest('#scAddBtn')) {
        openModal(null);
        return;
      }
      const card = event.target.closest('.sc-card');
      if (!card) return;
      const ma = card.dataset.ma;
      const item = state.items.find(i => i.ma === ma);
      if (!item) return;

      if (event.target.closest('.sc-edit')) {
        openModal(item);
        return;
      }
      if (event.target.closest('.sc-delete')) {
        if (!window.confirm(`Xóa cấu hình "${item.ten}" (${item.ma})?`)) return;
        try {
          await apiJson(`/${encodeURIComponent(ma)}`, { method: 'DELETE' });
          toast(`Đã xóa cấu hình "${item.ten}".`);
          await loadList();
        } catch (error) {
          toast(error.message, 'Lỗi');
        }
      }
    });

    container.addEventListener('change', async event => {
      const toggle = event.target.closest('.sc-toggle');
      if (!toggle) return;
      const card = toggle.closest('.sc-card');
      const ma = card?.dataset.ma;
      if (!ma) return;
      const nextState = toggle.checked;
      toggle.disabled = true;
      try {
        const res = await apiJson(`/${encodeURIComponent(ma)}/trang-thai`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dangBat: nextState })
        });
        const updated = res.data;
        const idx = state.items.findIndex(i => i.ma === ma);
        if (idx >= 0 && updated) state.items[idx] = updated;
        state.summary.enabled = state.items.filter(i => i.dangBat).length;
        state.summary.disabled = state.items.length - state.summary.enabled;
        renderCards();
        toast(`Đã ${nextState ? 'bật' : 'tắt'} "${updated?.ten || ma}".`);
      } catch (error) {
        toggle.checked = !nextState;
        toast(error.message, 'Lỗi');
      } finally {
        toggle.disabled = false;
      }
    });

    const searchInput = container.querySelector('#scSearch');
    searchInput?.addEventListener('input', () => {
      if (state.searchTimer) clearTimeout(state.searchTimer);
      state.searchTimer = setTimeout(() => {
        state.q = searchInput.value.trim();
        loadList().catch(err => toast(err.message, 'Lỗi'));
      }, 300);
    });
  }

  async function render(container) {
    state.container = container;
    state.nhom = '';
    state.q = '';
    container.innerHTML = `
      <div class="sc-page">
        <div class="sc-kpis" id="scKpis"></div>
        <div class="sc-toolbar">
          <div class="sc-chips" id="scChips"></div>
          <div class="sc-actions-right">
            <div class="sc-search-wrap">
              <i class="fa-solid fa-magnifying-glass"></i>
              <input id="scSearch" class="form-input" type="search" maxlength="80" placeholder="Tìm tên hoặc mã cấu hình...">
            </div>
            <button type="button" class="btn btn-primary" id="scAddBtn"><i class="fa-solid fa-plus"></i> Thêm cấu hình</button>
          </div>
        </div>
        <div class="sc-groups" id="scGroups">
          <div class="loading-state"><i class="fa-solid fa-spinner fa-spin"></i><span>Đang tải cấu hình hệ thống...</span></div>
        </div>
      </div>`;
    bindEvents(container);
    try {
      await loadList();
    } catch (error) {
      const box = container.querySelector('#scGroups');
      if (box) box.innerHTML = `<div class="sc-empty" style="color:#ef4444;">${esc(error.message)}</div>`;
    }
  }

  window.SystemConfig = { render };
})();
