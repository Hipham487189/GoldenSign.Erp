(function () {
  const DEFAULT_GROUPS = [
    {
      id: 'one',
      ten: 'Group ONE',
      khop: ten => /(^|[^A-Z0-9])ONE([^A-Z0-9]|$)/i.test(String(ten || '').trim())
    },
    {
      id: 'ttc-huong',
      ten: 'Group TTC-Hương',
      khop: ten => {
        const k = String(ten || '')
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
        return ((k.includes('easy invoice') || /easy[\s-]*ca/i.test(k)) && k.includes('huong')) || /^i[\s-]*ca\s+gs$/i.test(k);
      }
    },
    {
      id: 'khanh-linh',
      ten: 'Group Khánh Linh',
      khop: ten => {
        const k = String(ten || '').trim().toUpperCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ');
        return ['NCCA', 'FPT', 'VIETTEL', 'WIN-CA', 'CA2', 'VIN-CA', 'EASY-CA', 'CA2-NCM', 'I-CA'].includes(k);
      }
    }
  ];

  const state = {
    groupId: '',
    period: '',
    rows: [], // { supplier, remainingDebt, cost, allocated }
    loading: false,
    error: '',
    reqId: 0
  };

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);
  const money = v => `${Math.round(Number(v || 0)).toLocaleString('vi-VN')} đ`;

  function getGroups() {
    return Array.isArray(window.NHOM_NCC_CONG_NO) && window.NHOM_NCC_CONG_NO.length
      ? window.NHOM_NCC_CONG_NO
      : DEFAULT_GROUPS;
  }

  function isGroupValue(val) {
    return typeof val === 'string' && val.startsWith('GROUP:');
  }

  function getGroupByValue(val) {
    if (!isGroupValue(val)) return null;
    const id = val.slice(6);
    return getGroups().find(g => g.id === id) || null;
  }

  function buildGroupOptgroupHtml() {
    const options = getGroups()
      .map(g => `<option value="GROUP:${esc(g.id)}">${esc(g.ten)}</option>`)
      .join('');
    return `<optgroup label="Thanh toán theo Group NCC">${options}</optgroup>`;
  }

  function parsePeriod() {
    const raw = document.getElementById('supplierPaymentPeriod')?.value
      || document.getElementById('standalonePaymentDate')?.value?.slice(0, 7)
      || new Date().toISOString().slice(0, 7);
    const [y, m] = raw.split('-');
    return {
      period: raw,
      year: y || String(new Date().getFullYear()),
      month: m ? String(Number(m)) : String(new Date().getMonth() + 1)
    };
  }

  function ensurePanel() {
    const supplierEl = document.getElementById('standalonePaymentSupplier');
    if (!supplierEl) return null;

    if (!supplierEl.dataset.groupBound) {
      supplierEl.dataset.groupBound = '1';
      supplierEl.addEventListener('change', () => onSelectionChanged({ resetAmount: true }));
    }

    const periodEl = document.getElementById('supplierPaymentPeriod');
    if (periodEl && !periodEl.dataset.groupBound) {
      periodEl.dataset.groupBound = '1';
      periodEl.addEventListener('change', () => {
        if (isGroupValue(supplierEl.value)) onSelectionChanged({ resetAmount: false });
      });
    }

    const amountEl = document.getElementById('standalonePaymentAmount');
    if (amountEl && !amountEl.dataset.groupBound) {
      amountEl.dataset.groupBound = '1';
      amountEl.addEventListener('input', () => {
        if (isGroupValue(supplierEl.value)) updateSummaryBar();
      });
    }

    let box = document.getElementById('supplierGroupAllocBox');
    if (!box) {
      const formGrid = supplierEl.closest('.form-grid');
      if (!formGrid) return null;
      box = document.createElement('div');
      box.id = 'supplierGroupAllocBox';
      box.className = 'sgp-box';
      box.hidden = true;
      formGrid.insertAdjacentElement('afterend', box);
    }
    return box;
  }

  function allocateFromDebtSuggestion({ syncMainAmount = true } = {}) {
    state.rows.forEach(r => {
      r.allocated = Math.max(0, Math.round(Number(r.remainingDebt || 0)));
    });
    if (syncMainAmount) {
      const sum = state.rows.reduce((s, r) => s + r.allocated, 0);
      const amountEl = document.getElementById('standalonePaymentAmount');
      if (amountEl) amountEl.value = sum > 0 ? String(sum) : '';
    }
    renderBox();
  }

  function allocateFromTotalAmount() {
    const amountEl = document.getElementById('standalonePaymentAmount');
    let budget = Math.max(0, Math.round(Number(amountEl?.value || 0)));
    if (!state.rows.length) return;

    state.rows.forEach(r => { r.allocated = 0; });
    if (budget <= 0) {
      renderBox();
      return;
    }

    // Ưu tiên phân bổ theo thứ tự công nợ còn lại lớn đến nhỏ
    const ordered = [...state.rows].sort((a, b) => b.remainingDebt - a.remainingDebt);
    for (const r of ordered) {
      if (budget <= 0) break;
      const debt = Math.max(0, Math.round(Number(r.remainingDebt || 0)));
      if (debt <= 0) continue;
      const take = Math.min(budget, debt);
      r.allocated = take;
      budget -= take;
    }
    // Nếu tổng tiền vượt tổng nợ của các NCC trong Group, dồn phần dư vào NCC đầu tiên
    if (budget > 0 && ordered[0]) {
      ordered[0].allocated += budget;
    }
    renderBox();
  }

  async function onSelectionChanged({ resetAmount = false } = {}) {
    const box = ensurePanel();
    const supplierEl = document.getElementById('standalonePaymentSupplier');
    if (!box || !supplierEl) return;

    const group = getGroupByValue(supplierEl.value);
    if (!group) {
      state.groupId = '';
      state.rows = [];
      box.hidden = true;
      box.innerHTML = '';
      return;
    }

    const { period, year, month } = parsePeriod();
    state.groupId = group.id;
    state.period = period;
    state.loading = true;
    state.error = '';
    box.hidden = false;
    renderBox();

    const reqId = ++state.reqId;
    try {
      const params = new URLSearchParams({ year, month, employee: 'ALL', status: 'ALL' });
      const base = window.API_URL || `${window.API_BASE_URL || ''}/api/orders`;
      const res = await fetch(`${base}/ncc-debts?${params.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (reqId !== state.reqId) return;
      if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải gợi ý công nợ NCC.');

      const debtRows = Array.isArray(json.data?.rows) ? json.data.rows : [];
      const rowMap = new Map();

      debtRows.forEach(item => {
        const ncc = String(item?.ncc || '').trim();
        if (!ncc || !group.khop(ncc)) return;
        rowMap.set(ncc, {
          supplier: ncc,
          remainingDebt: Math.round(Number(item.remaining || 0)),
          cost: Math.round(Number(item.cost || 0)),
          allocated: 0
        });
      });

      const products = Array.isArray(window.allProducts) ? window.allProducts : [];
      products.forEach(p => {
        const ncc = String(p?.NCC || '').trim();
        if (!ncc || !group.khop(ncc) || rowMap.has(ncc)) return;
        rowMap.set(ncc, { supplier: ncc, remainingDebt: 0, cost: 0, allocated: 0 });
      });

      state.rows = Array.from(rowMap.values()).sort((a, b) => b.remainingDebt - a.remainingDebt || a.supplier.localeCompare(b.supplier, 'vi'));
      state.loading = false;

      const amountEl = document.getElementById('standalonePaymentAmount');
      const currentAmount = Number(amountEl?.value || 0);
      if (resetAmount || !Number.isFinite(currentAmount) || currentAmount <= 0) {
        allocateFromDebtSuggestion({ syncMainAmount: true });
      } else {
        allocateFromTotalAmount();
      }
    } catch (err) {
      if (reqId !== state.reqId) return;
      state.loading = false;
      state.error = err.message || 'Không thể tải công nợ NCC.';
      renderBox();
    }
  }

  function updateSummaryBar() {
    const summaryEl = document.getElementById('sgpSummaryBar');
    if (!summaryEl) return;
    const totalAlloc = state.rows.reduce((s, r) => s + Math.max(0, Math.round(Number(r.allocated || 0))), 0);
    const totalInput = Math.round(Number(document.getElementById('standalonePaymentAmount')?.value || 0));
    const diff = totalInput - totalAlloc;
    const diffText = totalInput <= 0
      ? ''
      : diff === 0
        ? '<span class="sgp-match"><i class="fa-solid fa-circle-check"></i> Khớp số tiền thanh toán</span>'
        : `<span class="sgp-diff"><i class="fa-solid fa-triangle-exclamation"></i> Lệch ${money(Math.abs(diff))} so với ô Số Tiền Thanh Toán</span>`;
    summaryEl.innerHTML = `<span>Tổng phân bổ: <strong>${money(totalAlloc)}</strong></span>${diffText}`;
  }

  function renderBox() {
    const box = document.getElementById('supplierGroupAllocBox');
    if (!box) return;
    const group = getGroups().find(g => g.id === state.groupId);
    if (!group) {
      box.hidden = true;
      return;
    }

    if (state.loading) {
      box.innerHTML = `<div class="sgp-loading"><i class="fa-solid fa-spinner fa-spin"></i> Đang lấy gợi ý công nợ cho ${esc(group.ten)} (kỳ ${esc(state.period)})...</div>`;
      return;
    }
    if (state.error) {
      box.innerHTML = `<div class="sgp-error">${esc(state.error)}</div>`;
      return;
    }

    const totalDebt = state.rows.reduce((s, r) => s + Math.max(0, r.remainingDebt), 0);
    const rowsHtml = state.rows.length
      ? state.rows.map((r, idx) => `
        <tr>
          <td><span class="cell-main">${esc(r.supplier)}</span></td>
          <td class="is-num">
            <span class="${r.remainingDebt > 0 ? 'sgp-debt-pos' : 'sgp-debt-zero'}">${money(r.remainingDebt)}</span>
            ${r.remainingDebt > 0 ? `<button type="button" class="sgp-fill-one" data-sgp-fill="${idx}" title="Lấy đúng số còn nợ">Lấy</button>` : ''}
          </td>
          <td class="is-num">
            <input type="number" min="0" step="1" class="form-input sgp-alloc-input" data-sgp-idx="${idx}" value="${r.allocated || ''}" placeholder="0">
          </td>
        </tr>
      `).join('')
      : '<tr><td colspan="3" style="text-align:center;color:var(--text-muted);padding:.9rem;">Không tìm thấy NCC nào trong nhóm này.</td></tr>';

    box.innerHTML = `
      <div class="sgp-head">
        <div>
          <strong><i class="fa-solid fa-layer-group"></i> Phân bổ thanh toán: ${esc(group.ten)}</strong>
          <span class="sgp-sub">Kỳ ${esc(state.period)} · Tổng còn nợ gợi ý: <b>${money(totalDebt)}</b></span>
        </div>
        <div class="sgp-tools">
          <button type="button" class="btn btn-secondary sgp-btn" id="sgpSuggestBtn"><i class="fa-solid fa-wand-magic-sparkles"></i> Gợi ý theo Công Nợ</button>
          <button type="button" class="btn btn-secondary sgp-btn" id="sgpDistributeBtn"><i class="fa-solid fa-sliders"></i> Chia theo Tổng tiền</button>
        </div>
      </div>
      <div class="sgp-table-wrap">
        <table class="sgp-table">
          <thead>
            <tr><th>NCC trong Group</th><th class="is-num">Còn nợ kỳ này</th><th class="is-num">Số tiền phân bổ</th></tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <div class="sgp-foot" id="sgpSummaryBar"></div>
    `;

    box.querySelector('#sgpSuggestBtn')?.addEventListener('click', () => allocateFromDebtSuggestion({ syncMainAmount: true }));
    box.querySelector('#sgpDistributeBtn')?.addEventListener('click', () => allocateFromTotalAmount());
    box.querySelectorAll('[data-sgp-fill]').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.sgpFill);
        const r = state.rows[idx];
        if (!r) return;
        r.allocated = Math.max(0, Math.round(r.remainingDebt));
        const input = box.querySelector(`[data-sgp-idx="${idx}"]`);
        if (input) input.value = r.allocated || '';
        const sum = state.rows.reduce((s, x) => s + Math.max(0, Math.round(Number(x.allocated || 0))), 0);
        const amountEl = document.getElementById('standalonePaymentAmount');
        if (amountEl) amountEl.value = sum > 0 ? String(sum) : '';
        updateSummaryBar();
      });
    });
    box.querySelectorAll('.sgp-alloc-input').forEach(input => {
      input.addEventListener('input', () => {
        const idx = Number(input.dataset.sgpIdx);
        if (!state.rows[idx]) return;
        state.rows[idx].allocated = Math.max(0, Math.round(Number(input.value || 0)));
        const sum = state.rows.reduce((s, x) => s + Math.max(0, Math.round(Number(x.allocated || 0))), 0);
        const amountEl = document.getElementById('standalonePaymentAmount');
        if (amountEl) amountEl.value = sum > 0 ? String(sum) : '';
        updateSummaryBar();
      });
    });

    updateSummaryBar();
  }

  async function saveGroupPayment(basePayload) {
    const group = getGroups().find(g => g.id === state.groupId);
    const allocations = state.rows
      .map(r => ({ supplier: r.supplier, amount: Math.round(Number(r.allocated || 0)) }))
      .filter(r => r.amount > 0);
    if (!allocations.length) {
      throw new Error('Vui lòng nhập số tiền phân bổ (> 0) cho ít nhất 1 NCC trong Group.');
    }

    const res = await fetch(`${window.API_BASE_URL || ''}/api/supplier-payments/group`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...basePayload,
        groupName: group?.ten || 'Group NCC',
        allocations
      })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) {
      throw new Error(json.message || 'Không thể lưu phân bổ thanh toán theo Group.');
    }
    return json.data;
  }

  window.SupplierGroupPayment = {
    isGroupValue,
    buildGroupOptgroupHtml,
    ensurePanel,
    onSelectionChanged,
    saveGroupPayment
  };
})();
