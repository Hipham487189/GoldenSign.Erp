(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[c]);

  const apiBase = () => `${window.API_BASE_URL || ''}/api/unc-gop-khach`;
  const isAdmin = () => Boolean(currentUser?.role?.name === 'Admin' || currentUser?.isSuperAdmin);
  const money = n => `${Math.round(Number(n) || 0).toLocaleString('vi-VN')} đ`;
  const formatMoneyInput = value => {
    const raw = String(value ?? '').replace(/[^\d]/g, '');
    return raw ? Number(raw).toLocaleString('vi-VN') : '';
  };
  const parseMoneyInput = value => {
    const raw = String(value ?? '').replace(/[^\d]/g, '');
    return raw ? Number(raw) : 0;
  };

  const tabState = {
    items: [],
    page: 1,
    total: 0,
    choDuyet: 0,
    totalPages: 1,
    status: 'ALL',
    q: '',
    ktItems: [],
    ktPage: 1,
    ktTotal: 0,
    ktChoDuyet: 0,
    ktTotalPages: 1,
    ktStatus: 'ALL',
    reqId: 0
  };

  function thongBao(msg, title = 'UNC Gộp Khách Hàng') {
    if (typeof window.showAppToast === 'function') window.showAppToast(msg, title);
    else window.alert(`${title}: ${msg}`);
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function chuanBiTepUpload(file) {
    if (!file) return null;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    let dataUrl = '';
    if (!isPdf && typeof window.compressImageFile === 'function') {
      try {
        dataUrl = await window.compressImageFile(file, { maxSize: 1600, quality: 0.82 });
      } catch (_) {
        dataUrl = await readFileAsDataUrl(file);
      }
    } else {
      dataUrl = await readFileAsDataUrl(file);
    }
    return { ten: file.name, duLieu: dataUrl };
  }

  function damBaoStyleModal() {
    if (document.getElementById('ugkModalStyles')) return;
    const style = document.createElement('style');
    style.id = 'ugkModalStyles';
    style.textContent = `
      .ugk-close-circle {
        width: 34px;
        height: 34px;
        border-radius: 50%;
        border: 1px solid var(--border, #cbd5e1);
        background: var(--surface-2, #f1f5f9);
        color: var(--text-secondary, #475569);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        font-size: 15px;
        cursor: pointer;
        transition: all .18s ease;
        flex-shrink: 0;
      }
      .ugk-close-circle:hover {
        background: #fee2e2;
        border-color: #fca5a5;
        color: #dc2626;
        transform: scale(1.06);
      }
      .ugk-dropzone {
        border: 1.5px dashed #94a3b8;
        border-radius: 10px;
        background: var(--surface-2, #f8fafc);
        color: var(--text, #0f172a);
        padding: 12px 14px;
        text-align: center;
        cursor: pointer;
        transition: all .18s ease;
      }
      .ugk-dropzone:hover,
      .ugk-dropzone.is-dragover {
        border-color: #0f766e;
        background: #f0fdfa;
      }
      .ugk-dropzone-preview {
        display: flex;
        align-items: center;
        gap: 10px;
        text-align: left;
      }
      .ugk-dropzone-preview img {
        width: 52px;
        height: 52px;
        object-fit: cover;
        border-radius: 6px;
        border: 1px solid var(--border, #cbd5e1);
      }
      .ugk-drop-filename {
        font-size: 13px;
        font-weight: 600;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        color: var(--text, #0f172a);
      }
      .ugk-top-grid {
        display: grid;
        grid-template-columns: 300px 1fr;
        gap: 14px;
        align-items: stretch;
        margin-bottom: 10px;
      }
      .ugk-upload-col {
        display: flex;
        flex-direction: column;
      }
      .ugk-upload-col .ugk-dropzone {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        min-height: 112px;
      }
      .ugk-fields-col {
        display: flex;
        flex-direction: column;
        gap: 10px;
        justify-content: space-between;
      }
      .ugk-fields-row {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
      .ugk-meta-row {
        display: grid;
        grid-template-columns: 240px 1fr;
        gap: 10px;
        margin-bottom: 10px;
      }
      .ugk-top-grid .form-group,
      .ugk-meta-row .form-group {
        margin-bottom: 0;
      }
      #ugkAmountInput {
        font-weight: 600;
      }
      #ugkBatchModal .ugk-modal-box {
        max-width: 1220px;
        width: 96vw;
        max-height: 92vh;
        display: flex;
        flex-direction: column;
        padding: 0;
        overflow: hidden;
        background: var(--surface, #ffffff);
        color: var(--text, #0f172a);
        border: 1px solid var(--border, #e2e8f0);
      }
      #ugkBatchModal .modal-header {
        flex-shrink: 0;
        padding: 14px 20px;
        margin: 0;
        background: var(--surface-2, #f8fafc);
        border-bottom: 1px solid var(--border, #e2e8f0);
      }
      #ugkBatchModal .modal-header h3,
      #ugkDedModal .modal-header h3,
      #ugkPreviewModal .modal-header h3 {
        color: var(--text, #0f172a);
      }
      #ugkBatchModal .modal-header h3 i,
      #ugkDedModal .modal-header h3 i,
      #ugkPreviewModal .modal-header h3 i {
        color: var(--primary, #059669);
      }
      .ugk-workspace {
        flex: 1 1 auto;
        min-height: 0;
        display: grid;
        grid-template-columns: 370px minmax(0, 1fr);
        gap: 16px;
        padding: 14px 20px;
        overflow: hidden;
      }
      .ugk-left-pane {
        min-height: 0;
        overflow-y: auto;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding-right: 4px;
      }
      .ugk-left-pane .form-group {
        margin-bottom: 0;
      }
      .ugk-right-pane {
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: 10px;
        overflow: hidden;
      }
      .ugk-orders-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        flex-shrink: 0;
      }
      .ugk-orders-title {
        font-size: 14px;
        color: var(--text, #0f172a);
      }
      .ugk-orders-toolbar {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        flex-shrink: 0;
      }
      #ugkOrdersBox {
        flex: 1 1 auto;
        min-height: 280px;
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 10px;
        overflow: auto;
        background: var(--surface, #ffffff);
        color: var(--text, #0f172a);
      }
      #ugkOrdersBox table.ugk-orders-table {
        width: 100%;
        border-collapse: separate;
        border-spacing: 0;
        margin: 0;
        font-size: 13px;
      }
      #ugkOrdersBox table.ugk-orders-table th,
      #ugkOrdersBox table.ugk-orders-table td {
        padding: 9px 10px;
        vertical-align: middle;
        border-bottom: 1px solid var(--border, #e2e8f0);
        color: var(--text, #0f172a);
      }
      #ugkOrdersBox table.ugk-orders-table thead th {
        position: sticky;
        top: 0;
        z-index: 2;
        background: var(--table-header, #f1f5f9);
        color: var(--text-secondary, #475569);
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        box-shadow: inset 0 -1px 0 var(--border, #e2e8f0);
        white-space: nowrap;
      }
      #ugkOrdersBox table.ugk-orders-table .ugk-col-check {
        width: 44px;
        text-align: center;
      }
      #ugkOrdersBox table.ugk-orders-table .ugk-col-order {
        text-align: left;
        white-space: nowrap;
      }
      #ugkOrdersBox table.ugk-orders-table .ugk-col-product {
        text-align: left;
        white-space: normal;
        word-break: break-word;
        min-width: 190px;
        line-height: 1.35;
      }
      #ugkOrdersBox table.ugk-orders-table .ugk-col-num {
        text-align: right;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      #ugkOrdersBox table.ugk-orders-table .ugk-col-alloc {
        width: 158px;
        text-align: right;
        white-space: nowrap;
      }
      #ugkOrdersBox table.ugk-orders-table tbody tr:last-child td {
        border-bottom: 0;
      }
      #ugkOrdersBox table.ugk-orders-table tbody tr:nth-child(even) td {
        background: var(--table-zebra, #fafcfd);
      }
      #ugkOrdersBox table.ugk-orders-table tbody tr:hover td {
        background: var(--table-row-hover, #ecfdf5);
      }
      #ugkOrdersBox table.ugk-orders-table tbody tr.is-selected td {
        background: #ecfdf5;
      }
      #ugkOrdersBox .ugk-order-check,
      #ugkConfirmDupCheck {
        width: 16px;
        height: 16px;
        accent-color: #059669;
        cursor: pointer;
        vertical-align: middle;
      }
      #ugkOrdersBox .ugk-order-amount {
        width: 100%;
        min-width: 110px;
        padding: 5px 8px;
        text-align: right;
        font-variant-numeric: tabular-nums;
        font-weight: 600;
      }
      #ugkOrdersBox .ugk-order-amount:disabled {
        background: #f1f5f9;
        color: #94a3b8;
        border-color: #e2e8f0;
        opacity: 0.7;
        cursor: not-allowed;
      }
      .ugk-ded-card {
        padding: 10px 12px;
        background: var(--surface-2, #f8fafc);
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 10px;
        flex-shrink: 0;
        color: var(--text, #0f172a);
      }
      .ugk-ded-title {
        font-size: 12.5px;
        color: var(--text, #0f172a);
      }
      .ugk-ded-title i {
        color: var(--primary, #059669);
      }
      .ugk-ded-item {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 8px;
        background: var(--surface, #ffffff);
        border: 1px solid var(--border, #e2e8f0);
        border-radius: 8px;
      }
      .ugk-ded-item-top {
        display: grid;
        grid-template-columns: 1fr 115px 32px;
        gap: 6px;
        align-items: center;
      }
      .ugk-footer-wrap {
        flex-shrink: 0;
        padding: 12px 20px;
        border-top: 1px solid var(--border, #e2e8f0);
        background: var(--surface-2, #f8fafc);
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      .ugk-footer-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 12px;
      }
      .ugk-summary-inline {
        padding: 8px 14px;
        background: #f0fdf4;
        border: 1px solid #bbf7d0;
        border-radius: 10px;
        display: flex;
        flex-wrap: wrap;
        gap: 14px;
        align-items: center;
        font-size: 13px;
        color: var(--text, #0f172a);
      }
      .ugk-footer-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
      }
      .ugk-muted { color: var(--text-secondary, #64748b); }
      .ugk-date-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: var(--text-secondary, #475569);
        margin: 0;
      }
      .ugk-drop-icon { font-size: 20px; color: #0f766e; }
      .ugk-drop-title { font-size: 13px; font-weight: 600; margin-top: 4px; color: var(--text, #334155); }
      .ugk-drop-sub { color: var(--text-secondary, #64748b); }
      .ugk-drop-change-hint { color: #0f766e; }
      .ugk-pdf-badge {
        width: 52px;
        height: 52px;
        border-radius: 6px;
        background: #fee2e2;
        color: #dc2626;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 22px;
      }
      .ugk-dup-box {
        display: none;
        padding: 10px 12px;
        background: #fff7ed;
        border: 1px solid #fdba74;
        border-radius: 10px;
        color: #7c2d12;
      }
      .ugk-dup-title { color: #c2410c; }
      .ugk-dup-text { font-size: 12px; margin: 4px 0 8px; color: #7c2d12; }
      .ugk-sum-label { color: var(--text-secondary, #475569); }
      .ugk-sum-total { color: var(--text, #0f172a); }
      .ugk-num-ok { color: #15803d; }
      .ugk-num-info { color: #0369a1; }
      .ugk-num-warn { color: #d97706; }
      .ugk-num-danger { color: #dc2626; }
      .ugk-error-msg { color: #dc2626; font-size: 13px; }
      .ugk-summary-inline.is-over {
        background: #fef2f2;
        border-color: #fecaca;
      }
      .ugk-sp-cell { background: var(--surface-2, #f8fafc); padding: 8px 14px; }
      .ugk-sp-title { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: var(--text, #334155); }
      .ugk-order-chip {
        display: inline-block;
        background: #f1f5f9;
        color: #0f172a;
        padding: 2px 6px;
        border-radius: 4px;
        margin: 1px 2px;
        font-size: 11px;
      }
      @media (max-width: 960px) {
        .ugk-workspace {
          grid-template-columns: 1fr;
          overflow-y: auto;
        }
        .ugk-left-pane,
        .ugk-right-pane {
          overflow: visible;
          flex-shrink: 0;
        }
        #ugkOrdersBox {
          flex: 0 0 auto;
          min-height: 260px;
          max-height: 360px;
        }
      }
      @media (max-width: 720px) {
        .ugk-top-grid,
        .ugk-fields-row,
        .ugk-meta-row {
          grid-template-columns: 1fr;
        }
      }
      html[data-theme="dark"] #ugkBatchModal,
      html[data-theme="dark"] #ugkDedModal,
      html[data-theme="dark"] #ugkPreviewModal,
      body:not(.light-mode) #ugkBatchModal,
      body:not(.light-mode) #ugkDedModal,
      body:not(.light-mode) #ugkPreviewModal {
        color-scheme: dark;
      }
      html[data-theme="dark"] body #ugkBatchModal .ugk-modal-box,
      body:not(.light-mode) #ugkBatchModal .ugk-modal-box {
        background: #0f172a;
        color: #f8fafc;
        border-color: rgba(148, 163, 184, 0.22);
      }
      html[data-theme="dark"] body #ugkBatchModal .modal-header,
      body:not(.light-mode) #ugkBatchModal .modal-header {
        background: #121a2d;
        border-bottom-color: rgba(148, 163, 184, 0.18);
      }
      html[data-theme="dark"] body #ugkBatchModal .modal-header h3,
      html[data-theme="dark"] body #ugkDedModal .modal-header h3,
      html[data-theme="dark"] body #ugkPreviewModal .modal-header h3,
      body:not(.light-mode) #ugkBatchModal .modal-header h3,
      body:not(.light-mode) #ugkDedModal .modal-header h3,
      body:not(.light-mode) #ugkPreviewModal .modal-header h3 {
        color: #f8fafc;
      }
      html[data-theme="dark"] body #ugkBatchModal .modal-header h3 i,
      html[data-theme="dark"] body #ugkDedModal .modal-header h3 i,
      html[data-theme="dark"] body #ugkPreviewModal .modal-header h3 i,
      body:not(.light-mode) #ugkBatchModal .modal-header h3 i,
      body:not(.light-mode) #ugkDedModal .modal-header h3 i,
      body:not(.light-mode) #ugkPreviewModal .modal-header h3 i {
        color: #34d399;
      }
      html[data-theme="dark"] body .ugk-close-circle,
      body:not(.light-mode) .ugk-close-circle {
        background: rgba(148, 163, 184, 0.14);
        border-color: rgba(148, 163, 184, 0.28);
        color: #e2e8f0;
      }
      html[data-theme="dark"] body .ugk-close-circle:hover,
      body:not(.light-mode) .ugk-close-circle:hover {
        background: rgba(239, 68, 68, 0.22);
        border-color: rgba(248, 113, 113, 0.5);
        color: #fca5a5;
      }
      html[data-theme="dark"] body .ugk-dropzone,
      body:not(.light-mode) .ugk-dropzone {
        background: #0b1324;
        border-color: rgba(148, 163, 184, 0.35);
        color: #f1f5f9;
      }
      html[data-theme="dark"] body .ugk-dropzone:hover,
      html[data-theme="dark"] body .ugk-dropzone.is-dragover,
      body:not(.light-mode) .ugk-dropzone:hover,
      body:not(.light-mode) .ugk-dropzone.is-dragover {
        border-color: #34d399;
        background: rgba(16, 185, 129, 0.12);
      }
      html[data-theme="dark"] body .ugk-dropzone-preview img,
      body:not(.light-mode) .ugk-dropzone-preview img {
        border-color: rgba(148, 163, 184, 0.3);
      }
      html[data-theme="dark"] body .ugk-drop-filename,
      body:not(.light-mode) .ugk-drop-filename {
        color: #f1f5f9;
      }
      html[data-theme="dark"] body .ugk-orders-title,
      body:not(.light-mode) .ugk-orders-title {
        color: #f8fafc;
      }
      html[data-theme="dark"] body #ugkOrdersBox,
      body:not(.light-mode) #ugkOrdersBox {
        background: #0b1324;
        border-color: rgba(148, 163, 184, 0.2);
        color: #f1f5f9;
      }
      html[data-theme="dark"] body #ugkOrdersBox .empty-state,
      body:not(.light-mode) #ugkOrdersBox .empty-state {
        border: 0;
        background: transparent;
        color: #94a3b8;
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table thead th,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table thead th {
        background: #0d1628;
        color: #cbd5e1;
        border-bottom-color: rgba(148, 163, 184, 0.2);
        box-shadow: inset 0 -1px 0 rgba(148, 163, 184, 0.2);
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table tbody td,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table tbody td {
        background: transparent;
        color: #f1f5f9;
        border-bottom-color: rgba(148, 163, 184, 0.14);
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table tbody td strong,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table tbody td strong {
        color: #f8fafc;
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table tbody tr:nth-child(even) td,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table tbody tr:nth-child(even) td {
        background: rgba(148, 163, 184, 0.035);
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table tbody tr:hover td,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table tbody tr:hover td {
        background: rgba(16, 185, 129, 0.10);
      }
      html[data-theme="dark"] body #ugkOrdersBox table.ugk-orders-table tbody tr.is-selected td,
      body:not(.light-mode) #ugkOrdersBox table.ugk-orders-table tbody tr.is-selected td {
        background: rgba(16, 185, 129, 0.14);
      }
      html[data-theme="dark"] body #ugkOrdersBox .ugk-order-check,
      html[data-theme="dark"] body #ugkConfirmDupCheck,
      body:not(.light-mode) #ugkOrdersBox .ugk-order-check,
      body:not(.light-mode) #ugkConfirmDupCheck {
        accent-color: #10b981;
      }
      html[data-theme="dark"] body #ugkOrdersBox .ugk-order-amount,
      body:not(.light-mode) #ugkOrdersBox .ugk-order-amount {
        background: #0f172a;
        color: #f8fafc;
        border-color: rgba(52, 211, 153, 0.45);
      }
      html[data-theme="dark"] body #ugkOrdersBox .ugk-order-amount:disabled,
      body:not(.light-mode) #ugkOrdersBox .ugk-order-amount:disabled {
        background: rgba(15, 23, 42, 0.55);
        color: #64748b;
        border-color: rgba(148, 163, 184, 0.16);
        opacity: 0.72;
      }
      html[data-theme="dark"] body .ugk-ded-card,
      body:not(.light-mode) .ugk-ded-card {
        background: #121a2d;
        border-color: rgba(148, 163, 184, 0.2);
        color: #f8fafc;
      }
      html[data-theme="dark"] body .ugk-ded-title,
      body:not(.light-mode) .ugk-ded-title {
        color: #f1f5f9;
      }
      html[data-theme="dark"] body .ugk-ded-title i,
      body:not(.light-mode) .ugk-ded-title i {
        color: #34d399;
      }
      html[data-theme="dark"] body .ugk-ded-item,
      body:not(.light-mode) .ugk-ded-item {
        background: #0b1324;
        border-color: rgba(148, 163, 184, 0.2);
      }
      html[data-theme="dark"] body .ugk-footer-wrap,
      body:not(.light-mode) .ugk-footer-wrap {
        background: #0d1628;
        border-top-color: rgba(148, 163, 184, 0.18);
      }
      html[data-theme="dark"] body .ugk-summary-inline,
      body:not(.light-mode) .ugk-summary-inline {
        background: rgba(16, 185, 129, 0.12);
        border-color: rgba(52, 211, 153, 0.32);
        color: #f8fafc;
      }
      html[data-theme="dark"] body .ugk-summary-inline.is-over,
      body:not(.light-mode) .ugk-summary-inline.is-over {
        background: rgba(239, 68, 68, 0.16);
        border-color: rgba(248, 113, 113, 0.45);
      }
      html[data-theme="dark"] body .ugk-sum-total,
      body:not(.light-mode) .ugk-sum-total {
        color: #f8fafc;
      }
      html[data-theme="dark"] body .ugk-muted,
      html[data-theme="dark"] body .ugk-drop-sub,
      html[data-theme="dark"] body .ugk-sum-label,
      body:not(.light-mode) .ugk-muted,
      body:not(.light-mode) .ugk-drop-sub,
      body:not(.light-mode) .ugk-sum-label { color: #94a3b8; }
      html[data-theme="dark"] body .ugk-date-label,
      body:not(.light-mode) .ugk-date-label { color: #cbd5e1; }
      html[data-theme="dark"] body .ugk-drop-icon,
      html[data-theme="dark"] body .ugk-drop-change-hint,
      body:not(.light-mode) .ugk-drop-icon,
      body:not(.light-mode) .ugk-drop-change-hint { color: #34d399; }
      html[data-theme="dark"] body .ugk-drop-title,
      body:not(.light-mode) .ugk-drop-title { color: #f1f5f9; }
      html[data-theme="dark"] body .ugk-pdf-badge,
      body:not(.light-mode) .ugk-pdf-badge {
        background: rgba(239, 68, 68, 0.2);
        color: #f87171;
      }
      html[data-theme="dark"] body .ugk-dup-box,
      body:not(.light-mode) .ugk-dup-box {
        background: rgba(249, 115, 22, 0.14);
        border-color: rgba(251, 146, 60, 0.45);
        color: #fed7aa;
      }
      html[data-theme="dark"] body .ugk-dup-title,
      body:not(.light-mode) .ugk-dup-title { color: #fdba74; }
      html[data-theme="dark"] body .ugk-dup-text,
      html[data-theme="dark"] body .ugk-dup-box label,
      body:not(.light-mode) .ugk-dup-text,
      body:not(.light-mode) .ugk-dup-box label { color: #fed7aa; }
      html[data-theme="dark"] body .ugk-num-ok,
      body:not(.light-mode) .ugk-num-ok { color: #34d399; }
      html[data-theme="dark"] body .ugk-num-info,
      body:not(.light-mode) .ugk-num-info { color: #38bdf8; }
      html[data-theme="dark"] body .ugk-num-warn,
      body:not(.light-mode) .ugk-num-warn { color: #fbbf24; }
      html[data-theme="dark"] body .ugk-num-danger,
      html[data-theme="dark"] body .ugk-error-msg,
      body:not(.light-mode) .ugk-num-danger,
      body:not(.light-mode) .ugk-error-msg { color: #fb7185; }
      html[data-theme="dark"] body #ugkOrdersBox .ugk-sp-cell,
      html[data-theme="dark"] body .ugk-sp-cell,
      body:not(.light-mode) #ugkOrdersBox .ugk-sp-cell,
      body:not(.light-mode) .ugk-sp-cell {
        background: #111c32;
        color: #e2e8f0;
        border-top: 1px solid rgba(148, 163, 184, 0.16);
      }
      html[data-theme="dark"] body #ugkOrdersBox .ugk-sp-title,
      html[data-theme="dark"] body .ugk-sp-title,
      body:not(.light-mode) #ugkOrdersBox .ugk-sp-title,
      body:not(.light-mode) .ugk-sp-title { color: #e2e8f0; }
      html[data-theme="dark"] body .ugk-order-chip,
      body:not(.light-mode) .ugk-order-chip {
        background: rgba(148, 163, 184, 0.16);
        color: #e2e8f0;
        border: 1px solid rgba(148, 163, 184, 0.25);
      }
    `;
    document.head.appendChild(style);
  }

  function xemTepModal(ten, duLieu) {
    damBaoStyleModal();
    document.getElementById('ugkPreviewModal')?.remove();
    const isPdf = /^data:application\/pdf/i.test(String(duLieu || ''));
    const body = isPdf
      ? `<iframe src="${esc(duLieu)}" style="width:100%;height:70vh;border:none;border-radius:8px;"></iframe>`
      : `<img src="${esc(duLieu)}" alt="${esc(ten)}" style="max-width:100%;max-height:70vh;border-radius:8px;display:block;margin:0 auto;">`;
    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="ugkPreviewModal" onclick="if(event.target===this)this.remove()">
        <div class="modal-content" style="max-width:820px;">
          <div class="modal-header">
            <h3><i class="fa-solid fa-file-invoice"></i> ${esc(ten || 'Chứng từ UNC')}</h3>
            <button type="button" class="ugk-close-circle" aria-label="Đóng" onclick="document.getElementById('ugkPreviewModal')?.remove()"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div style="padding:12px 0;">${body}</div>
          <div class="modal-footer">
            <a class="btn btn-secondary" href="${esc(duLieu)}" download="${esc(ten || 'unc')}">Tải xuống</a>
            <button type="button" class="btn btn-primary" onclick="document.getElementById('ugkPreviewModal')?.remove()">Đóng</button>
          </div>
        </div>
      </div>`);
  }

  async function taiSoChoDuyet() {
    try {
      const [r1, r2] = await Promise.all([
        fetch(`${apiBase()}?page=1&limit=1&status=Ch%E1%BB%9D%20Duy%E1%BB%87t`),
        fetch(`${apiBase()}/khau-tru?page=1&limit=1&status=Ch%E1%BB%9D%20Duy%E1%BB%87t`)
      ]);
      const j1 = await r1.json().catch(() => ({}));
      const j2 = await r2.json().catch(() => ({}));
      if (r1.ok && j1.success) tabState.choDuyet = Number(j1.data?.choDuyet) || 0;
      if (r2.ok && j2.success) tabState.ktChoDuyet = Number(j2.data?.choDuyet) || 0;
      return tabState.choDuyet + tabState.ktChoDuyet;
    } catch (_) {
      return 0;
    }
  }

  function laySoChoDuyetHienTai() {
    return (Number(tabState.choDuyet) || 0) + (Number(tabState.ktChoDuyet) || 0);
  }

  function tuDongChiaSanPham(dongConNo, soTienDon) {
    let conLai = Math.max(0, Math.round(Number(soTienDon) || 0));
    const map = {};
    for (const d of dongConNo || []) {
      if (conLai <= 0) break;
      const take = Math.min(Number(d.conNo) || 0, conLai);
      if (take > 0) {
        map[d.maDong] = take;
        conLai -= take;
      }
    }
    return map;
  }

  async function openBatchUncModal({ customerName, employeeName = '', year, onSuccess } = {}) {
    if (!customerName) return thongBao('Vui lòng chọn khách hàng trước.');
    damBaoStyleModal();
    document.getElementById('ugkBatchModal')?.remove();

    const namLoc = Number.parseInt(year, 10) || new Date().getFullYear();
    const defaultFromDate = `${namLoc}-01-01`;
    const formatNgayVn = iso => {
      const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
      return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso || '');
    };
    const today = new Date().toISOString().slice(0, 10);
    const currentPeriod = today.slice(0, 7);
    let orderLoadReqId = 0;
    const modalState = {
      customerName,
      employeeName,
      fromDate: defaultFromDate,
      toDate: today,
      tep: null,
      orders: [],
      selected: {}, // orderId -> { checked, soTien, expandSp, spMap: { maDong: soTien } }
      deductions: [], // { loai, soTien, ghiChu }
      submitting: false,
      canhBaoTrung: null
    };

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="ugkBatchModal">
        <div class="modal-content ugk-modal-box" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3><i class="fa-solid fa-layer-group"></i> Up UNC gộp nhiều đơn • ${esc(customerName)}</h3>
            <button type="button" class="ugk-close-circle" id="ugkBatchCloseBtn" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="ugk-workspace">
            <div class="ugk-left-pane">
              <div class="form-group">
                <label class="form-label">Tệp ảnh / PDF UNC (tối đa 3MB)</label>
                <div id="ugkDropzone" class="ugk-dropzone" tabindex="0">
                  <div id="ugkDropPlaceholder">
                    <i class="fa-solid fa-cloud-arrow-up ugk-drop-icon"></i>
                    <div class="ugk-drop-title">Kéo thả, dán ảnh (Ctrl+V) hoặc bấm chọn</div>
                    <small class="ugk-drop-sub">PNG, JPG, PDF ≤ 3MB • AI tự đọc thông tin</small>
                  </div>
                  <div id="ugkDropPreview" class="ugk-dropzone-preview" style="display:none;"></div>
                  <input id="ugkFileInput" type="file" accept="image/*,.pdf" hidden>
                </div>
                <small id="ugkAiStatus" class="ugk-muted" style="display:block;margin-top:4px;"></small>
              </div>

              <div class="form-group">
                <label class="form-label" for="ugkAmountInput">Tổng số tiền trên UNC (VNĐ) *</label>
                <input id="ugkAmountInput" class="form-input" type="text" inputmode="numeric" placeholder="Ví dụ: 10.000.000">
              </div>

              <div class="ugk-fields-row">
                <div class="form-group">
                  <label class="form-label" for="ugkDateInput">Ngày thanh toán *</label>
                  <input id="ugkDateInput" class="form-input" type="date" value="${today}">
                </div>
                <div class="form-group">
                  <label class="form-label" for="ugkPeriodInput">Kỳ thanh toán *</label>
                  <input id="ugkPeriodInput" class="form-input" type="month" value="${currentPeriod}">
                </div>
              </div>

              <div class="ugk-fields-row">
                <div class="form-group">
                  <label class="form-label" for="ugkBankInput">Ngân hàng</label>
                  <input id="ugkBankInput" class="form-input" type="text" placeholder="ACB, VCB...">
                </div>
                <div class="form-group">
                  <label class="form-label" for="ugkTxInput">Mã giao dịch</label>
                  <input id="ugkTxInput" class="form-input" type="text" placeholder="FT26...">
                </div>
              </div>

              <div class="form-group">
                <label class="form-label" for="ugkNoteInput">Nội dung / Ghi chú UNC</label>
                <input id="ugkNoteInput" class="form-input" type="text" placeholder="Nội dung chuyển khoản hoặc ghi chú đối soát">
              </div>

              <div class="ugk-ded-card">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
                  <strong class="ugk-ded-title"><i class="fa-solid fa-tags"></i> Khấu trừ / Phí khác (tùy chọn)</strong>
                  <button type="button" class="btn btn-secondary" id="ugkAddDedBtn" style="padding:4px 9px;font-size:12px;"><i class="fa-solid fa-plus"></i> Thêm</button>
                </div>
                <div id="ugkDedList" style="margin-top:8px;display:flex;flex-direction:column;gap:8px;"></div>
              </div>

              <div id="ugkDuplicateBox" class="ugk-dup-box">
                <strong class="ugk-dup-title"><i class="fa-solid fa-triangle-exclamation"></i> Cảnh báo nghi ngờ trùng UNC</strong>
                <div id="ugkDuplicateText" class="ugk-dup-text"></div>
                <label style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;margin-bottom:6px;">
                  <input type="checkbox" id="ugkConfirmDupCheck"> Xác nhận vẫn gửi phiếu UNC gộp này lên Admin duyệt
                </label>
                <input id="ugkConfirmDupReason" class="form-input" type="text" placeholder="Nhập lý do xác nhận (5–300 ký tự)...">
              </div>
            </div>

            <div class="ugk-right-pane">
              <div class="ugk-orders-head">
                <div>
                  <strong class="ugk-orders-title">Danh sách đơn còn nợ của khách</strong>
                  <span id="ugkOrderCountHint" class="ugk-muted" style="margin-left:8px;font-size:12px;">Đang tải...</span>
                </div>
              </div>
              <div class="ugk-orders-toolbar">
                <label class="ugk-date-label">
                  <span>Từ ngày:</span>
                  <input id="ugkFromDateInput" class="form-input" type="date" value="${defaultFromDate}" style="width:138px;padding:4px 8px;font-size:12px;">
                </label>
                <label class="ugk-date-label">
                  <span>Đến ngày:</span>
                  <input id="ugkToDateInput" class="form-input" type="date" value="${today}" style="width:138px;padding:4px 8px;font-size:12px;">
                </label>
                <button type="button" class="btn btn-secondary" id="ugkAutoFifoBtn" style="padding:5px 10px;font-size:12.5px;"><i class="fa-solid fa-wand-magic-sparkles"></i> Tự phân bổ (đơn cũ trước)</button>
                <button type="button" class="btn btn-secondary" id="ugkClearAllocBtn" style="padding:5px 10px;font-size:12.5px;">Bỏ chọn hết</button>
              </div>
              <div id="ugkOrdersBox">
                <div class="empty-state" style="padding:18px;">Đang tải các đơn còn nợ...</div>
              </div>
            </div>
          </div>

          <div class="ugk-footer-wrap">
            <div id="ugkErrorMsg" class="ugk-error-msg" style="display:none;"></div>
            <div class="ugk-footer-bar">
              <div id="ugkSummaryBar" class="ugk-summary-inline">
                <div><small class="ugk-sum-label">Tổng UNC:</small> <strong id="ugkSumTotal" class="ugk-sum-total">0 đ</strong></div>
                <div><small class="ugk-sum-label">Đã phân bổ:</small> <strong id="ugkSumAlloc" class="ugk-num-ok">0 đ</strong></div>
                <div><small class="ugk-sum-label">Khấu trừ kèm:</small> <strong id="ugkSumDed" class="ugk-num-info">0 đ</strong></div>
                <div><small class="ugk-sum-label">Chưa phân bổ:</small> <strong id="ugkSumRemain">0 đ</strong></div>
              </div>
              <div class="ugk-footer-actions">
                <button type="button" class="btn btn-secondary" id="ugkCancelBtn">Hủy</button>
                <button type="button" class="btn btn-primary" id="ugkSubmitBtn"><i class="fa-solid fa-paper-plane"></i> Gửi duyệt UNC gộp</button>
              </div>
            </div>
          </div>
        </div>
      </div>`);

    const modal = document.getElementById('ugkBatchModal');
    let pasteHandler = null;
    const closeModal = () => {
      if (pasteHandler) {
        document.removeEventListener('paste', pasteHandler);
        pasteHandler = null;
      }
      modal?.remove();
    };
    modal.addEventListener('click', e => {
      if (e.target === modal) closeModal();
    });
    modal.querySelector('#ugkBatchCloseBtn').addEventListener('click', closeModal);
    modal.querySelector('#ugkCancelBtn').addEventListener('click', closeModal);

    function capNhatTongKet() {
      const tongUnc = parseMoneyInput(modal.querySelector('#ugkAmountInput').value);
      let tongPhanBo = 0;
      for (const ord of modalState.orders) {
        const sel = modalState.selected[ord.orderId];
        if (sel?.checked) tongPhanBo += Math.max(0, Math.round(Number(sel.soTien) || 0));
      }
      const tongKhauTru = modalState.deductions.reduce((s, d) => s + Math.max(0, Math.round(Number(d.soTien) || 0)), 0);
      const chuaPhanBo = tongUnc - tongPhanBo;

      modal.querySelector('#ugkSumTotal').textContent = money(tongUnc);
      modal.querySelector('#ugkSumAlloc').textContent = money(tongPhanBo);
      modal.querySelector('#ugkSumDed').textContent = money(tongKhauTru);
      const remainEl = modal.querySelector('#ugkSumRemain');
      remainEl.textContent = money(chuaPhanBo);
      remainEl.className = chuaPhanBo < 0 ? 'ugk-num-danger' : (chuaPhanBo > 0 ? 'ugk-num-warn' : 'ugk-num-ok');

      const bar = modal.querySelector('#ugkSummaryBar');
      bar.classList.toggle('is-over', chuaPhanBo < 0);
    }

    function veBangDon() {
      const box = modal.querySelector('#ugkOrdersBox');
      const hint = modal.querySelector('#ugkOrderCountHint');
      const phamViText = modalState.fromDate && modalState.toDate
        ? `từ ${formatNgayVn(modalState.fromDate)} đến ${formatNgayVn(modalState.toDate)}`
        : modalState.fromDate
          ? `từ ${formatNgayVn(modalState.fromDate)}`
          : modalState.toDate
            ? `đến ${formatNgayVn(modalState.toDate)}`
            : `năm ${namLoc}`;
      hint.textContent = `${modalState.orders.length} đơn còn nợ (${phamViText})`;
      if (!modalState.orders.length) {
        box.innerHTML = `<div class="empty-state" style="padding:18px;">Khách hàng này hiện không còn đơn nào đang nợ (${phamViText}).</div>`;
        capNhatTongKet();
        return;
      }
      const rows = modalState.orders.map(ord => {
        const sel = modalState.selected[ord.orderId] || { checked: false, soTien: 0, expandSp: false, spMap: {} };
        const spRows = ord.laDonNhieuSanPham && sel.checked && sel.expandSp
          ? `<tr class="ugk-sp-row"><td colspan="6" class="ugk-sp-cell">
              <div class="ugk-sp-title">Phân bổ chi tiết từng sản phẩm (để trống hoặc tự chia):</div>
              <div style="display:grid;grid-template-columns:1fr 110px 140px;gap:6px;align-items:center;font-size:12px;">
                ${ord.dongConNo.map(d => `
                  <div>${esc(d.tenSanPham || d.maDong)}</div>
                  <div class="ugk-muted">Nợ: ${money(d.conNo)}</div>
                  <div><input type="text" inputmode="numeric" class="form-input ugk-sp-input" data-order-id="${esc(ord.orderId)}" data-ma-dong="${esc(d.maDong)}" value="${formatMoneyInput(Number(sel.spMap?.[d.maDong]) || 0) || '0'}" style="padding:4px 6px;font-size:12px;text-align:right;"></div>
                `).join('')}
              </div>
            </td></tr>`
          : '';
        return `
          <tr data-ugk-order="${esc(ord.orderId)}" class="${sel.checked ? 'is-selected' : ''}">
            <td class="ugk-col-check"><input type="checkbox" class="ugk-order-check" data-order-id="${esc(ord.orderId)}" ${sel.checked ? 'checked' : ''}></td>
            <td class="ugk-col-order"><strong>${esc(ord.maDon || '—')}</strong><br><small class="ugk-muted">${esc(ord.ngayDangKy || '')}</small></td>
            <td class="ugk-col-product"><div style="font-size:12px;">${esc(ord.sanPham || '—')}</div><small class="ugk-muted">${esc(ord.tenCongTy || '')}</small></td>
            <td class="ugk-col-num">${money(ord.phaiThu)}</td>
            <td class="ugk-col-num ugk-num-danger" style="font-weight:600;">${money(ord.conNo)}</td>
            <td class="ugk-col-alloc">
              <div style="display:flex;gap:4px;align-items:center;">
                <input type="text" inputmode="numeric" class="form-input ugk-order-amount" data-order-id="${esc(ord.orderId)}" value="${sel.checked ? (formatMoneyInput(Number(sel.soTien) || 0) || '0') : ''}" placeholder="0" ${sel.checked ? '' : 'disabled'}>
                ${ord.laDonNhieuSanPham && sel.checked ? `<button type="button" class="btn btn-secondary ugk-expand-sp" data-order-id="${esc(ord.orderId)}" title="Chi tiết sản phẩm" style="padding:4px 7px;font-size:11px;flex-shrink:0;"><i class="fa-solid fa-sliders"></i></button>` : ''}
              </div>
            </td>
          </tr>${spRows}`;
      }).join('');
      box.innerHTML = `<table class="ugk-orders-table">
        <thead><tr><th class="ugk-col-check">Chọn</th><th class="ugk-col-order">Mã đơn / Ngày</th><th class="ugk-col-product">Sản phẩm / Công ty</th><th class="ugk-col-num">Phải thu</th><th class="ugk-col-num">Còn nợ</th><th class="ugk-col-alloc">Số tiền phân bổ</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`;

      box.querySelectorAll('.ugk-order-check').forEach(chk => {
        chk.addEventListener('change', () => {
          const orderId = chk.dataset.orderId;
          const ord = modalState.orders.find(o => o.orderId === orderId);
          if (!ord) return;
          if (chk.checked) {
            const tongUnc = parseMoneyInput(modal.querySelector('#ugkAmountInput').value);
            const daDung = Object.entries(modalState.selected)
              .filter(([k, v]) => k !== orderId && v.checked)
              .reduce((s, [, v]) => s + (Number(v.soTien) || 0), 0);
            const goiY = tongUnc > 0 ? Math.min(ord.conNo, Math.max(0, tongUnc - daDung)) : ord.conNo;
            const soTien = goiY > 0 ? goiY : ord.conNo;
            modalState.selected[orderId] = {
              checked: true,
              soTien,
              expandSp: false,
              spMap: ord.laDonNhieuSanPham ? tuDongChiaSanPham(ord.dongConNo, soTien) : {}
            };
          } else {
            modalState.selected[orderId] = { checked: false, soTien: 0, expandSp: false, spMap: {} };
          }
          veBangDon();
        });
      });

      box.querySelectorAll('.ugk-order-amount').forEach(inp => {
        inp.addEventListener('input', () => {
          const orderId = inp.dataset.orderId;
          const ord = modalState.orders.find(o => o.orderId === orderId);
          if (!ord) return;
          const val = Math.max(0, Math.min(ord.conNo, parseMoneyInput(inp.value)));
          inp.value = val ? formatMoneyInput(val) : (inp.value.trim() ? '0' : '');
          const prev = modalState.selected[orderId] || { checked: true, expandSp: false, spMap: {} };
          prev.soTien = val;
          if (ord.laDonNhieuSanPham) prev.spMap = tuDongChiaSanPham(ord.dongConNo, val);
          modalState.selected[orderId] = prev;
          capNhatTongKet();
        });
      });

      box.querySelectorAll('.ugk-expand-sp').forEach(btn => {
        btn.addEventListener('click', () => {
          const sel = modalState.selected[btn.dataset.orderId];
          if (sel) {
            sel.expandSp = !sel.expandSp;
            veBangDon();
          }
        });
      });

      box.querySelectorAll('.ugk-sp-input').forEach(inp => {
        inp.addEventListener('input', () => {
          const orderId = inp.dataset.orderId;
          const maDong = inp.dataset.maDong;
          const ord = modalState.orders.find(o => o.orderId === orderId);
          const sel = modalState.selected[orderId];
          if (!ord || !sel) return;
          const dong = ord.dongConNo.find(d => d.maDong === maDong);
          const maxDong = dong ? dong.conNo : ord.conNo;
          sel.spMap = sel.spMap || {};
          sel.spMap[maDong] = Math.max(0, Math.min(maxDong, parseMoneyInput(inp.value)));
          inp.value = sel.spMap[maDong] ? formatMoneyInput(sel.spMap[maDong]) : '0';
          sel.soTien = Object.values(sel.spMap).reduce((s, x) => s + (Number(x) || 0), 0);
          const parentInp = box.querySelector(`.ugk-order-amount[data-order-id="${CSS.escape(orderId)}"]`);
          if (parentInp) parentInp.value = formatMoneyInput(sel.soTien) || '0';
          capNhatTongKet();
        });
      });

      capNhatTongKet();
    }

    function veDanhSachKhauTru() {
      const wrap = modal.querySelector('#ugkDedList');
      if (!modalState.deductions.length) {
        wrap.innerHTML = '<small class="ugk-muted">Chưa có khoản khấu trừ nào kèm đợt này.</small>';
        capNhatTongKet();
        return;
      }
      wrap.innerHTML = modalState.deductions.map((d, idx) => `
        <div class="ugk-ded-item">
          <div class="ugk-ded-item-top">
            <select class="form-select ugk-ded-loai" data-idx="${idx}" style="font-size:12.5px;padding:4px 8px;">
              ${['Trả tiền hồ sơ', 'Trả phí khác', 'Chiết khấu / Hỗ trợ', 'Điều chỉnh công nợ'].map(op => `<option value="${op}" ${d.loai === op ? 'selected' : ''}>${op}</option>`).join('')}
            </select>
            <input type="text" inputmode="numeric" class="form-input ugk-ded-amount" data-idx="${idx}" value="${d.soTien ? formatMoneyInput(d.soTien) : ''}" placeholder="Số tiền" style="font-size:12.5px;padding:4px 8px;text-align:right;">
            <button type="button" class="btn btn-danger ugk-ded-del" data-idx="${idx}" style="padding:5px 7px;" title="Xóa khoản khấu trừ"><i class="fa-solid fa-trash"></i></button>
          </div>
          <input type="text" class="form-input ugk-ded-note" data-idx="${idx}" value="${esc(d.ghiChu || '')}" placeholder="Ghi chú (VD: Trả phí hồ sơ T12)" style="font-size:12.5px;padding:4px 8px;">
        </div>
      `).join('');
      wrap.querySelectorAll('.ugk-ded-loai').forEach(el => el.addEventListener('change', () => {
        modalState.deductions[Number(el.dataset.idx)].loai = el.value;
      }));
      wrap.querySelectorAll('.ugk-ded-amount').forEach(el => el.addEventListener('input', () => {
        const val = parseMoneyInput(el.value);
        el.value = val ? formatMoneyInput(val) : '';
        modalState.deductions[Number(el.dataset.idx)].soTien = val;
        capNhatTongKet();
      }));
      wrap.querySelectorAll('.ugk-ded-note').forEach(el => el.addEventListener('input', () => {
        modalState.deductions[Number(el.dataset.idx)].ghiChu = el.value;
      }));
      wrap.querySelectorAll('.ugk-ded-del').forEach(el => el.addEventListener('click', () => {
        modalState.deductions.splice(Number(el.dataset.idx), 1);
        veDanhSachKhauTru();
      }));
      capNhatTongKet();
    }

    modal.querySelector('#ugkAmountInput').addEventListener('input', e => {
      e.target.value = formatMoneyInput(e.target.value);
      capNhatTongKet();
    });
    modal.querySelector('#ugkDateInput').addEventListener('change', e => {
      if (e.target.value) modal.querySelector('#ugkPeriodInput').value = e.target.value.slice(0, 7);
    });
    modal.querySelector('#ugkAddDedBtn').addEventListener('click', () => {
      modalState.deductions.push({ loai: 'Trả tiền hồ sơ', soTien: 0, ghiChu: '' });
      veDanhSachKhauTru();
    });
    modal.querySelector('#ugkClearAllocBtn').addEventListener('click', () => {
      modalState.selected = {};
      veBangDon();
    });
    modal.querySelector('#ugkAutoFifoBtn').addEventListener('click', () => {
      const tongUnc = parseMoneyInput(modal.querySelector('#ugkAmountInput').value);
      if (!tongUnc) return thongBao('Vui lòng nhập Tổng số tiền trên UNC trước khi tự phân bổ.');
      let conLai = tongUnc;
      modalState.selected = {};
      for (const ord of modalState.orders) {
        if (conLai <= 0) break;
        const take = Math.min(ord.conNo, conLai);
        if (take > 0) {
          modalState.selected[ord.orderId] = {
            checked: true,
            soTien: take,
            expandSp: false,
            spMap: ord.laDonNhieuSanPham ? tuDongChiaSanPham(ord.dongConNo, take) : {}
          };
          conLai -= take;
        }
      }
      veBangDon();
    });

    async function xuLyTepUnc(file) {
      if (!file) return;
      const aiStatus = modal.querySelector('#ugkAiStatus');
      const placeholder = modal.querySelector('#ugkDropPlaceholder');
      const preview = modal.querySelector('#ugkDropPreview');
      try {
        aiStatus.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang nén và đọc thông tin UNC bằng AI...';
        const tep = await chuanBiTepUpload(file);
        modalState.tep = tep;
        const isPdf = /^data:application\/pdf/i.test(tep.duLieu);
        placeholder.style.display = 'none';
        preview.style.display = 'flex';
        preview.innerHTML = `
          ${isPdf
            ? '<div class="ugk-pdf-badge"><i class="fa-solid fa-file-pdf"></i></div>'
            : `<img src="${esc(tep.duLieu)}" alt="${esc(tep.ten)}">`}
          <div style="flex:1;min-width:0;">
            <div class="ugk-drop-filename">${esc(tep.ten)}</div>
            <small class="ugk-drop-change-hint">Bấm vào khung để đổi tệp khác</small>
          </div>
          <button type="button" class="btn btn-secondary" id="ugkClearFileBtn" style="padding:4px 8px;font-size:12px;">Bỏ tệp</button>
        `;
        preview.querySelector('#ugkClearFileBtn')?.addEventListener('click', ev => {
          ev.stopPropagation();
          modalState.tep = null;
          modal.querySelector('#ugkFileInput').value = '';
          preview.style.display = 'none';
          preview.innerHTML = '';
          placeholder.style.display = '';
          aiStatus.textContent = '';
        });

        const res = await fetch(`${window.API_URL || `${window.API_BASE_URL || ''}/api/orders`}/unc/doc-ai`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ duLieuTep: tep.duLieu })
        });
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.success && json.data) {
          const d = json.data;
          if (Number(d.soTien) > 0) modal.querySelector('#ugkAmountInput').value = formatMoneyInput(Math.round(Number(d.soTien)));
          if (d.ngayThanhToan) {
            modal.querySelector('#ugkDateInput').value = d.ngayThanhToan;
            modal.querySelector('#ugkPeriodInput').value = String(d.ngayThanhToan).slice(0, 7);
          }
          if (d.tenNganHang) modal.querySelector('#ugkBankInput').value = d.tenNganHang;
          if (d.maGiaoDich) modal.querySelector('#ugkTxInput').value = d.maGiaoDich;
          if (d.noiDung) modal.querySelector('#ugkNoteInput').value = d.noiDung;
          aiStatus.innerHTML = '<span class="ugk-num-ok"><i class="fa-solid fa-check"></i> Đã đọc xong thông tin UNC. Anh kiểm tra lại rồi bấm "Tự phân bổ".</span>';
          capNhatTongKet();
        } else {
          aiStatus.innerHTML = '<span class="ugk-num-warn">Đã đính kèm tệp. AI chưa đọc được tự động, vui lòng nhập tay số tiền.</span>';
        }
      } catch (err) {
        aiStatus.innerHTML = `<span class="ugk-num-danger">Lỗi đọc tệp: ${esc(err.message)}</span>`;
      }
    }

    const dropzone = modal.querySelector('#ugkDropzone');
    const fileInput = modal.querySelector('#ugkFileInput');
    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('is-dragover'); });
    dropzone.addEventListener('dragleave', e => { e.preventDefault(); dropzone.classList.remove('is-dragover'); });
    dropzone.addEventListener('drop', e => {
      e.preventDefault();
      dropzone.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) xuLyTepUnc(file);
    });
    fileInput.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (file) xuLyTepUnc(file);
    });
    pasteHandler = e => {
      if (!document.body.contains(modal)) return;
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find(it => it.type && it.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        xuLyTepUnc(file);
      }
    };
    document.addEventListener('paste', pasteHandler);

    modal.querySelector('#ugkSubmitBtn').addEventListener('click', async () => {
      if (modalState.submitting) return;
      const errEl = modal.querySelector('#ugkErrorMsg');
      errEl.style.display = 'none';
      const showErr = msg => { errEl.textContent = msg; errEl.style.display = 'block'; };

      const tongSoTien = parseMoneyInput(modal.querySelector('#ugkAmountInput').value);
      const ngayThanhToan = modal.querySelector('#ugkDateInput').value;
      const kyThanhToan = modal.querySelector('#ugkPeriodInput').value;
      const tenNganHang = modal.querySelector('#ugkBankInput').value.trim();
      const maGiaoDich = modal.querySelector('#ugkTxInput').value.trim();
      const ghiChu = modal.querySelector('#ugkNoteInput').value.trim();

      if (tongSoTien <= 0) return showErr('Vui lòng nhập Tổng số tiền UNC lớn hơn 0.');
      if (!ngayThanhToan) return showErr('Vui lòng chọn Ngày thanh toán.');
      if (!kyThanhToan) return showErr('Vui lòng chọn Kỳ thanh toán.');

      const danhSachPhanBo = [];
      let tongPhanBo = 0;
      for (const ord of modalState.orders) {
        const sel = modalState.selected[ord.orderId];
        if (!sel?.checked || !(Number(sel.soTien) > 0)) continue;
        const soTien = Math.round(Number(sel.soTien));
        tongPhanBo += soTien;
        const item = { orderId: ord.orderId, soTien };
        if (ord.laDonNhieuSanPham && sel.spMap) {
          const spList = Object.entries(sel.spMap)
            .filter(([, v]) => Number(v) > 0)
            .map(([maDong, v]) => ({ maDong, soTien: Math.round(Number(v)) }));
          if (spList.length) item.phanBoSanPham = spList;
        }
        danhSachPhanBo.push(item);
      }

      if (!danhSachPhanBo.length) return showErr('Vui lòng chọn ít nhất một đơn hàng và nhập số tiền phân bổ.');
      if (tongPhanBo > tongSoTien) return showErr('Tổng tiền phân bổ cho các đơn không được vượt quá Tổng số tiền UNC.');

      const khauTruKemTheo = modalState.deductions
        .filter(d => Number(d.soTien) > 0)
        .map(d => ({ loai: d.loai, soTien: Math.round(Number(d.soTien)), ghiChu: d.ghiChu || '' }));

      const payload = {
        tenKhachHang: customerName,
        tongSoTien,
        ngayThanhToan,
        kyThanhToan,
        tenNganHang,
        maGiaoDich,
        ghiChu,
        tep: modalState.tep,
        danhSachPhanBo,
        khauTruKemTheo
      };

      if (modalState.canhBaoTrung) {
        payload.xacNhanTrungUnc = modal.querySelector('#ugkConfirmDupCheck').checked;
        payload.lyDoTrungUnc = modal.querySelector('#ugkConfirmDupReason').value.trim();
      }

      const btn = modal.querySelector('#ugkSubmitBtn');
      modalState.submitting = true;
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Đang gửi...';

      try {
        const res = await fetch(`${apiBase()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          if (json.code === 'UNC_TRUNG_CAN_XAC_NHAN') {
            modalState.canhBaoTrung = json.data || {};
            const dupBox = modal.querySelector('#ugkDuplicateBox');
            dupBox.style.display = 'block';
            modal.querySelector('#ugkDuplicateText').textContent = json.data?.thongBao || json.message;
          }
          showErr(json.message || 'Không thể gửi phiếu UNC gộp.');
          return;
        }
        closeModal();
        thongBao('Đã gửi phiếu UNC gộp lên Admin chờ duyệt.');
        if (typeof onSuccess === 'function') await onSuccess(json.data);
      } catch (err) {
        showErr(err.message || 'Lỗi kết nối máy chủ.');
      } finally {
        modalState.submitting = false;
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-paper-plane"></i> Gửi duyệt UNC gộp';
      }
    });

    async function taiDanhSachDonNo() {
      const reqId = ++orderLoadReqId;
      modalState.fromDate = modal.querySelector('#ugkFromDateInput')?.value || '';
      modalState.toDate = modal.querySelector('#ugkToDateInput')?.value || '';
      const hint = modal.querySelector('#ugkOrderCountHint');
      const box = modal.querySelector('#ugkOrdersBox');
      if (modalState.fromDate && modalState.toDate && modalState.fromDate > modalState.toDate) {
        if (hint) hint.textContent = 'Khoảng ngày không hợp lệ';
        if (box) box.innerHTML = '<div class="cd-error" style="padding:14px;">Từ ngày không được lớn hơn Đến ngày.</div>';
        return;
      }
      if (hint) hint.textContent = 'Đang tải...';
      if (box) box.innerHTML = '<div class="empty-state" style="padding:18px;">Đang tải các đơn còn nợ...</div>';
      const params = new URLSearchParams({ customerName });
      if (modalState.fromDate) params.set('fromDate', modalState.fromDate);
      if (modalState.toDate) params.set('toDate', modalState.toDate);
      if (!modalState.fromDate && !modalState.toDate) params.set('year', String(namLoc));
      try {
        const res = await fetch(`${apiBase()}/unpaid-orders?${params.toString()}`);
        const json = await res.json().catch(() => ({}));
        if (reqId !== orderLoadReqId) return;
        if (!res.ok || !json.success) throw new Error(json.message || 'Không thể tải danh sách đơn nợ.');
        modalState.orders = json.data?.items || [];
        const validIds = new Set(modalState.orders.map(o => o.orderId));
        const nextSelected = {};
        for (const [id, sel] of Object.entries(modalState.selected)) {
          if (validIds.has(id)) nextSelected[id] = sel;
        }
        modalState.selected = nextSelected;
        veBangDon();
      } catch (err) {
        if (reqId !== orderLoadReqId) return;
        if (hint) hint.textContent = 'Lỗi tải dữ liệu';
        if (box) box.innerHTML = `<div class="cd-error" style="padding:14px;">${esc(err.message)}</div>`;
      }
    }

    modal.querySelector('#ugkFromDateInput')?.addEventListener('change', () => {
      taiDanhSachDonNo();
    });
    modal.querySelector('#ugkToDateInput')?.addEventListener('change', () => {
      taiDanhSachDonNo();
    });

    veDanhSachKhauTru();
    await taiDanhSachDonNo();
  }

  function openDeductionModal({
    customerName,
    employeeName = '',
    deduction = null,
    defaultDirection = 'giam_no',
    suggestedRefund = 0,
    onSuccess
  } = {}) {
    if (!customerName) return thongBao('Vui lòng chọn khách hàng trước.');
    damBaoStyleModal();
    document.getElementById('ugkDedModal')?.remove();
    const isEdit = Boolean(deduction && deduction._id);
    const today = new Date().toISOString().slice(0, 10);
    const defaultDate = isEdit ? (deduction.ngayPhatSinh || today) : today;
    const defaultPeriod = isEdit ? (deduction.kyApDung || defaultDate.slice(0, 7)) : today.slice(0, 7);
    const defaultAmount = isEdit && deduction.soTien ? formatMoneyInput(String(deduction.soTien)) : '';
    const defaultNote = isEdit ? (deduction.ghiChu || '') : '';
    const initialDirection = isEdit
      ? (deduction.chieuDieuChinh === 'chi_tra_khach' ? 'chi_tra_khach' : 'giam_no')
      : (defaultDirection === 'chi_tra_khach' ? 'chi_tra_khach' : 'giam_no');
    const typesByDirection = {
      giam_no: ['Trả tiền hồ sơ', 'Trả phí khác', 'Chiết khấu / Hỗ trợ', 'Điều chỉnh công nợ'],
      chi_tra_khach: ['Trả hoa hồng (HH)', 'Hoàn tiền chuyển dư', 'Chi trả khác cho khách']
    };
    const defaultType = isEdit ? String(deduction.loai || '').trim() : typesByDirection[initialDirection][0];
    const renderTypeOptions = (direction, selectedType = '') => {
      const baseList = typesByDirection[direction] || typesByDirection.giam_no;
      const list = selectedType && !baseList.includes(selectedType) ? [...baseList, selectedType] : baseList;
      return list.map(opt => `<option value="${esc(opt)}"${opt === selectedType ? ' selected' : ''}>${esc(opt)}</option>`).join('');
    };
    const titlePrefix = direction => (direction === 'chi_tra_khach'
      ? `${isEdit ? 'Chỉnh sửa' : 'Thêm'} chi trả HH / Hoàn tiền`
      : `${isEdit ? 'Chỉnh sửa' : 'Thêm'} khấu trừ / Phí khác`);
    const refundSuggestAmount = !isEdit && Number(suggestedRefund) > 0 ? Math.round(Number(suggestedRefund)) : 0;
    let tep = null;
    let submitting = false;

    document.body.insertAdjacentHTML('beforeend', `
      <div class="modal payment-upload-modal active" id="ugkDedModal" onclick="if(event.target===this)this.remove()">
        <div class="modal-content" role="dialog" aria-modal="true" style="max-width:560px;">
          <div class="modal-header">
            <h3 id="ugkDedModalTitle"><i class="fa-solid fa-tags"></i> ${titlePrefix(initialDirection)} • ${esc(customerName)}</h3>
            <button type="button" class="ugk-close-circle" id="ugkDedCloseBtn" aria-label="Đóng"><i class="fa-solid fa-xmark"></i></button>
          </div>
          <div class="payment-upload-form">
            <div class="form-group">
              <label class="form-label" for="ugkDedDirection">Chiều điều chỉnh công nợ *</label>
              <select id="ugkDedDirection" class="form-select">
                <option value="giam_no"${initialDirection === 'giam_no' ? ' selected' : ''}>Khấu trừ / Giảm nợ cho khách (-)</option>
                <option value="chi_tra_khach"${initialDirection === 'chi_tra_khach' ? ' selected' : ''}>Công ty chi trả HH / Hoàn tiền dư (+)</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="ugkDedType">Loại điều chỉnh *</label>
              <select id="ugkDedType" class="form-select">
                ${renderTypeOptions(initialDirection, defaultType)}
              </select>
            </div>
            ${refundSuggestAmount > 0 ? `
              <div id="ugkRefundSuggestBox" style="display:${initialDirection === 'chi_tra_khach' ? 'flex' : 'none'};align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;margin-bottom:10px;border-radius:8px;background:rgba(217,119,6,0.1);border:1px solid rgba(217,119,6,0.28);font-size:12.5px;">
                <span>Khách đang chuyển dư <strong>${money(refundSuggestAmount)}</strong></span>
                <button type="button" class="btn btn-secondary" id="ugkFillRefundBtn" style="padding:4px 10px;font-size:12px;">Điền nhanh</button>
              </div>
            ` : ''}
            <div class="payment-upload-row" style="grid-template-columns:1fr 1fr;gap:10px;">
              <div class="form-group">
                <label class="form-label" for="ugkDedAmount">Số tiền (VNĐ) *</label>
                <input id="ugkDedAmount" class="form-input" type="text" inputmode="numeric" placeholder="Ví dụ: 500.000" value="${esc(defaultAmount)}">
              </div>
              <div class="form-group">
                <label class="form-label" for="ugkDedDate">Ngày phát sinh / chi *</label>
                <input id="ugkDedDate" class="form-input" type="date" value="${esc(defaultDate)}">
              </div>
            </div>
            <div class="payment-upload-row" style="grid-template-columns:1fr 1fr;gap:10px;">
              <div class="form-group">
                <label class="form-label" for="ugkDedPeriod">Kỳ áp dụng *</label>
                <input id="ugkDedPeriod" class="form-input" type="month" value="${esc(defaultPeriod)}">
              </div>
              <div class="form-group">
                <label class="form-label" for="ugkDedFile">Chứng từ UNC (nếu có)</label>
                <input id="ugkDedFile" class="form-input" type="file" accept="image/*,.pdf">
                ${isEdit && deduction.tep?.ten ? `<small class="ugk-muted" style="display:block;margin-top:4px;">Chứng từ hiện tại: ${esc(deduction.tep.ten)} (chọn tệp mới nếu muốn thay)</small>` : ''}
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="ugkDedNote">Ghi chú</label>
              <input id="ugkDedNote" class="form-input" type="text" placeholder="Ví dụ: Chuyển trả hoa hồng / Trừ tiền hồ sơ" value="${esc(defaultNote)}">
            </div>
            <div id="ugkDedError" class="ugk-error-msg" style="display:none;"></div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-secondary" id="ugkDedCancelBtn">Hủy</button>
            <button type="button" class="btn btn-primary" id="ugkDedSubmitBtn"><i class="fa-solid fa-check"></i> ${isEdit ? 'Lưu thay đổi' : 'Lưu khoản điều chỉnh'}</button>
          </div>
        </div>
      </div>`);

    const modal = document.getElementById('ugkDedModal');
    const closeModal = () => modal?.remove();
    modal.querySelector('#ugkDedCloseBtn').addEventListener('click', closeModal);
    modal.querySelector('#ugkDedCancelBtn').addEventListener('click', closeModal);
    modal.querySelector('#ugkDedDirection').addEventListener('change', e => {
      const dir = e.target.value === 'chi_tra_khach' ? 'chi_tra_khach' : 'giam_no';
      modal.querySelector('#ugkDedModalTitle').innerHTML = `<i class="fa-solid fa-tags"></i> ${titlePrefix(dir)} • ${esc(customerName)}`;
      const typeSelect = modal.querySelector('#ugkDedType');
      const currentVal = typeSelect.value;
      const keepVal = (typesByDirection[dir] || []).includes(currentVal) ? currentVal : typesByDirection[dir][0];
      typeSelect.innerHTML = renderTypeOptions(dir, keepVal);
      const suggestBox = modal.querySelector('#ugkRefundSuggestBox');
      if (suggestBox) suggestBox.style.display = dir === 'chi_tra_khach' ? 'flex' : 'none';
    });
    modal.querySelector('#ugkFillRefundBtn')?.addEventListener('click', () => {
      if (refundSuggestAmount > 0) {
        modal.querySelector('#ugkDedAmount').value = formatMoneyInput(String(refundSuggestAmount));
      }
    });
    modal.querySelector('#ugkDedAmount').addEventListener('input', e => {
      e.target.value = formatMoneyInput(e.target.value);
    });
    modal.querySelector('#ugkDedDate').addEventListener('change', e => {
      if (e.target.value) modal.querySelector('#ugkDedPeriod').value = e.target.value.slice(0, 7);
    });
    modal.querySelector('#ugkDedFile').addEventListener('change', async e => {
      const f = e.target.files?.[0];
      tep = f ? await chuanBiTepUpload(f) : null;
    });
    modal.querySelector('#ugkDedSubmitBtn').addEventListener('click', async () => {
      if (submitting) return;
      const errEl = modal.querySelector('#ugkDedError');
      errEl.style.display = 'none';
      const chieuDieuChinh = modal.querySelector('#ugkDedDirection').value === 'chi_tra_khach' ? 'chi_tra_khach' : 'giam_no';
      const soTien = parseMoneyInput(modal.querySelector('#ugkDedAmount').value);
      const ngayPhatSinh = modal.querySelector('#ugkDedDate').value;
      const kyApDung = modal.querySelector('#ugkDedPeriod').value;
      const loai = modal.querySelector('#ugkDedType').value;
      const ghiChu = modal.querySelector('#ugkDedNote').value.trim();

      if (soTien <= 0) {
        errEl.textContent = 'Vui lòng nhập số tiền lớn hơn 0.';
        errEl.style.display = 'block';
        return;
      }

      const btn = modal.querySelector('#ugkDedSubmitBtn');
      submitting = true;
      btn.disabled = true;
      try {
        const url = isEdit
          ? `${apiBase()}/khau-tru/${encodeURIComponent(deduction._id)}`
          : `${apiBase()}/khau-tru`;
        const payload = isEdit
          ? { chieuDieuChinh, loai, soTien, ngayPhatSinh, kyApDung, ghiChu, ...(tep ? { tep } : {}) }
          : { tenKhachHang: customerName, nhanVienPhuTrach: employeeName, chieuDieuChinh, loai, soTien, ngayPhatSinh, kyApDung, ghiChu, tep };
        const res = await fetch(url, {
          method: isEdit ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          errEl.textContent = json.message || (isEdit ? 'Không thể cập nhật khoản điều chỉnh.' : 'Không thể lưu khoản điều chỉnh.');
          errEl.style.display = 'block';
          return;
        }
        closeModal();
        const isRefund = chieuDieuChinh === 'chi_tra_khach';
        thongBao(
          isEdit
            ? (isRefund ? 'Đã cập nhật khoản chi trả HH / hoàn tiền.' : 'Đã cập nhật khoản khấu trừ.')
            : (isAdmin()
              ? (isRefund ? 'Đã thêm và duyệt khoản chi trả HH / hoàn tiền.' : 'Đã thêm và duyệt khoản khấu trừ.')
              : (isRefund ? 'Đã gửi khoản chi trả HH / hoàn tiền chờ Admin duyệt.' : 'Đã gửi khoản khấu trừ chờ Admin duyệt.'))
        );
        if (typeof onSuccess === 'function') await onSuccess(json.data);
      } catch (err) {
        errEl.textContent = err.message || 'Lỗi kết nối máy chủ.';
        errEl.style.display = 'block';
      } finally {
        submitting = false;
        btn.disabled = false;
      }
    });
  }

  async function taiDanhSachTab(page = 1, ktPage = 1) {
    const reqId = ++tabState.reqId;
    const p1 = new URLSearchParams({ page, limit: 25, status: tabState.status, q: tabState.q });
    const p2 = new URLSearchParams({ page: ktPage, limit: 25, status: tabState.ktStatus });
    const [r1, r2] = await Promise.all([
      fetch(`${apiBase()}?${p1.toString()}`),
      fetch(`${apiBase()}/khau-tru?${p2.toString()}`)
    ]);
    const j1 = await r1.json().catch(() => ({}));
    const j2 = await r2.json().catch(() => ({}));
    if (reqId !== tabState.reqId) return false;
    if (!r1.ok || !j1.success) throw new Error(j1.message || 'Không thể tải danh sách UNC gộp.');
    tabState.items = j1.data?.items || [];
    tabState.page = j1.data?.page || 1;
    tabState.total = j1.data?.total || 0;
    tabState.choDuyet = j1.data?.choDuyet || 0;
    tabState.totalPages = j1.data?.totalPages || 1;

    if (r2.ok && j2.success) {
      tabState.ktItems = j2.data?.items || [];
      tabState.ktPage = j2.data?.page || 1;
      tabState.ktTotal = j2.data?.total || 0;
      tabState.ktChoDuyet = j2.data?.choDuyet || 0;
      tabState.ktTotalPages = j2.data?.totalPages || 1;
    }
    return true;
  }

  function veBangTab(container, onSwitchOrderUnc) {
    damBaoStyleModal();
    const subTabsHtml = window.UncNccTraPhi?.renderSubTabs ? window.UncNccTraPhi.renderSubTabs('unc-gop-khach') : '';
    const revEl = document.getElementById('currentMonthRevenue');
    const cntEl = document.getElementById('totalOrdersCount');
    if (revEl) revEl.innerText = `${tabState.total} UNC gộp`;
    if (cntEl) cntEl.innerText = `${laySoChoDuyetHienTai()} chờ duyệt`;

    const rowsHtml = tabState.items.length
      ? tabState.items.map(item => {
        const cls = item.trangThai === 'Đã Duyệt' ? 'status-yes' : item.trangThai === 'Từ Chối' ? 'status-no' : 'status-pending';
        const donSummary = (item.danhSachPhanBo || [])
          .map(d => `<span class="ugk-order-chip">${esc(d.maDon || d.orderId)}: ${money(d.soTien)}</span>`)
          .join('');
        const ktSummary = (item.khauTruKemTheo || []).length
          ? `<div class="ugk-num-info" style="margin-top:4px;font-size:11px;">Khấu trừ kèm: ${item.khauTruKemTheo.map(k => `${esc(k.loai)} (${money(k.soTien)})`).join(', ')}</div>`
          : '';
        const viewBtn = item.coTep
          ? `<button type="button" class="btn btn-secondary unc-action-btn ugk-view-file" data-id="${esc(item._id)}" title="Xem ảnh UNC"><i class="fa-solid fa-eye"></i></button>`
          : '';
        const approveBtns = isAdmin() && item.trangThai === 'Chờ Duyệt'
          ? `<button type="button" class="btn btn-success unc-action-btn ugk-approve" data-id="${esc(item._id)}" title="Duyệt cả đợt"><i class="fa-solid fa-check"></i></button>
             <button type="button" class="btn btn-danger unc-action-btn ugk-reject" data-id="${esc(item._id)}" title="Từ chối cả đợt"><i class="fa-solid fa-xmark"></i></button>`
          : '';
        return `<tr>
          <td><strong>${esc(item.maPhieuGop)}</strong><br><small class="ugk-muted">${esc(item.ngayThanhToan || '')}</small></td>
          <td><strong>${esc(item.tenKhachHang)}</strong><br><small class="ugk-muted">NV: ${esc(item.nhanVienPhuTrach || '—')}</small></td>
          <td>${donSummary}${ktSummary}</td>
          <td style="text-align:right;"><strong>${money(item.tongSoTien)}</strong><br><small class="ugk-muted">Phân bổ: ${money(item.tongPhanBo)}</small></td>
          <td>${esc(item.tenNganHang || '—')}<br><small>${esc(item.maGiaoDich || '')}</small></td>
          <td>${esc(item.nguoiGui || '—')}<br><small>${item.ngayGui ? new Date(item.ngayGui).toLocaleDateString('vi-VN') : ''}</small></td>
          <td><span class="status-badge ${cls}">${esc(item.trangThai)}</span>${item.lyDoTuChoi ? `<div class="ugk-num-danger" style="font-size:11px;">${esc(item.lyDoTuChoi)}</div>` : ''}</td>
          <td style="white-space:nowrap;">${viewBtn} ${approveBtns}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="8" class="empty-state">Chưa có phiếu UNC gộp khách hàng.</td></tr>';

    const ktRowsHtml = tabState.ktItems.length
      ? tabState.ktItems.map(kt => {
        const cls = kt.trangThai === 'Đã Duyệt' ? 'status-yes' : kt.trangThai === 'Từ Chối' ? 'status-no' : 'status-pending';
        const ktView = kt.coTep ? `<button type="button" class="btn btn-secondary unc-action-btn ugk-kt-file" data-id="${esc(kt._id)}" title="Xem chứng từ"><i class="fa-solid fa-eye"></i></button>` : '';
        const ktReview = isAdmin() && kt.trangThai === 'Chờ Duyệt'
          ? `<button type="button" class="btn btn-success unc-action-btn ugk-kt-approve" data-id="${esc(kt._id)}" title="Duyệt"><i class="fa-solid fa-check"></i></button>
             <button type="button" class="btn btn-danger unc-action-btn ugk-kt-reject" data-id="${esc(kt._id)}" title="Từ chối"><i class="fa-solid fa-xmark"></i></button>`
          : '';
        const ktDel = isAdmin()
          ? `<button type="button" class="btn btn-secondary unc-action-btn ugk-kt-del" data-id="${esc(kt._id)}" title="Xóa"><i class="fa-solid fa-trash"></i></button>`
          : '';
        const isRefund = kt.chieuDieuChinh === 'chi_tra_khach';
        const dirBadge = isRefund
          ? '<span style="display:inline-block;margin-top:3px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(217,119,6,0.14);color:#b45309;">Chi trả HH / Hoàn tiền (+)</span>'
          : '<span style="display:inline-block;margin-top:3px;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:700;background:rgba(15,118,110,0.12);color:#0f766e;">Giảm nợ (-)</span>';
        return `<tr>
          <td>${esc(kt.ngayPhatSinh || '')}</td>
          <td><strong>${esc(kt.tenKhachHang)}</strong></td>
          <td><div>${esc(kt.loai)}</div>${dirBadge}</td>
          <td style="text-align:right;"><strong>${money(kt.soTien)}</strong></td>
          <td>${esc(kt.ghiChu || '—')}${kt.maPhieuGop ? ` <small class="ugk-num-info">(${esc(kt.maPhieuGop)})</small>` : ''}</td>
          <td><span class="status-badge ${cls}">${esc(kt.trangThai)}</span></td>
          <td style="white-space:nowrap;">${ktView} ${ktReview} ${ktDel}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="7" class="empty-state">Chưa có khoản khấu trừ / phí khác nào.</td></tr>';

    container.innerHTML = `
      ${subTabsHtml}
      <div class="overview-card" style="width:100%;margin-bottom:16px;">
        <div class="overview-card-title"><i class="fa-solid fa-layer-group"></i> Danh Sách Phiếu UNC Gộp Khách Hàng</div>
        <div class="unc-filter-bar">
          <div class="form-group">
            <label class="form-label" for="ugkFilterStatus">Trạng thái</label>
            <select id="ugkFilterStatus" class="form-select">
              <option value="ALL">Tất cả</option>
              ${['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'].map(s => `<option value="${s}" ${tabState.status === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="ugkFilterSearch">Tìm kiếm</label>
            <input id="ugkFilterSearch" class="form-input" type="search" value="${esc(tabState.q)}" placeholder="Mã phiếu, khách hàng, mã đơn...">
          </div>
          <span class="unc-filter-count">${tabState.total.toLocaleString('vi-VN')} phiếu gộp</span>
        </div>
        <div style="overflow-x:auto;"><table class="unc-management-table">
          <thead><tr><th>Mã Phiếu / Ngày</th><th>Khách Hàng</th><th>Phân Bổ Đơn Hàng</th><th style="text-align:right;">Tổng Tiền</th><th>Ngân Hàng / Mã GD</th><th>Người Gửi</th><th>Trạng Thái</th><th>Thao Tác</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table></div>
        <div style="margin-top:10px;">Trang ${tabState.page}/${tabState.totalPages}
          <button type="button" class="btn btn-secondary" id="ugkPrevPage" ${tabState.page <= 1 ? 'disabled' : ''}>Trước</button>
          <button type="button" class="btn btn-secondary" id="ugkNextPage" ${tabState.page >= tabState.totalPages ? 'disabled' : ''}>Tiếp</button>
        </div>
      </div>

      <div class="overview-card" style="width:100%;">
        <div class="overview-card-title"><i class="fa-solid fa-tags"></i> Khoản Khấu Trừ / Phí Khác Công Nợ Khách Hàng</div>
        <div class="unc-filter-bar">
          <div class="form-group">
            <label class="form-label" for="ugkKtFilterStatus">Trạng thái</label>
            <select id="ugkKtFilterStatus" class="form-select">
              <option value="ALL">Tất cả</option>
              ${['Chờ Duyệt', 'Đã Duyệt', 'Từ Chối'].map(s => `<option value="${s}" ${tabState.ktStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
          </div>
          <span class="unc-filter-count">${tabState.ktTotal.toLocaleString('vi-VN')} khoản</span>
        </div>
        <div style="overflow-x:auto;"><table class="unc-management-table">
          <thead><tr><th>Ngày</th><th>Khách Hàng</th><th>Loại Khấu Trừ</th><th style="text-align:right;">Số Tiền</th><th>Ghi Chú</th><th>Trạng Thái</th><th>Thao Tác</th></tr></thead>
          <tbody>${ktRowsHtml}</tbody>
        </table></div>
      </div>`;

    container.querySelector('[data-unc-subtab="orders"]')?.addEventListener('click', () => onSwitchOrderUnc?.());
    container.querySelector('[data-unc-subtab="ncc-tra-phi"]')?.addEventListener('click', () => {
      window.UncNccTraPhi?.renderTab(container, onSwitchOrderUnc);
    });
    container.querySelector('[data-unc-subtab="tam-ung-nv"]')?.addEventListener('click', () => {
      window.UncTamUngNhanVien?.renderTab(container, onSwitchOrderUnc);
    });

    container.querySelector('#ugkFilterStatus')?.addEventListener('change', async e => {
      tabState.status = e.target.value;
      await taiDanhSachTab(1, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    });
    let searchTimer;
    container.querySelector('#ugkFilterSearch')?.addEventListener('input', e => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(async () => {
        tabState.q = e.target.value.trim();
        await taiDanhSachTab(1, tabState.ktPage);
        veBangTab(container, onSwitchOrderUnc);
      }, 350);
    });
    container.querySelector('#ugkKtFilterStatus')?.addEventListener('change', async e => {
      tabState.ktStatus = e.target.value;
      await taiDanhSachTab(tabState.page, 1);
      veBangTab(container, onSwitchOrderUnc);
    });
    container.querySelector('#ugkPrevPage')?.addEventListener('click', async () => {
      if (tabState.page > 1 && await taiDanhSachTab(tabState.page - 1, tabState.ktPage)) veBangTab(container, onSwitchOrderUnc);
    });
    container.querySelector('#ugkNextPage')?.addEventListener('click', async () => {
      if (tabState.page < tabState.totalPages && await taiDanhSachTab(tabState.page + 1, tabState.ktPage)) veBangTab(container, onSwitchOrderUnc);
    });

    container.querySelectorAll('.ugk-view-file').forEach(btn => btn.addEventListener('click', async () => {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(btn.dataset.id)}/file`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể tải tệp UNC.');
      xemTepModal(json.data.ten, json.data.duLieu);
    }));

    container.querySelectorAll('.ugk-approve').forEach(btn => btn.addEventListener('click', async () => {
      const res = await fetch(`${apiBase()}/${encodeURIComponent(btn.dataset.id)}/duyet`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai: 'Đã Duyệt' })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể duyệt phiếu UNC gộp.');
      thongBao('Đã duyệt phiếu UNC gộp và cập nhật công nợ các đơn.');
      await taiDanhSachTab(tabState.page, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    }));

    container.querySelectorAll('.ugk-reject').forEach(btn => btn.addEventListener('click', async () => {
      const lyDoTuChoi = window.prompt('Nhập lý do từ chối phiếu UNC gộp:');
      if (!lyDoTuChoi || !lyDoTuChoi.trim()) return;
      const res = await fetch(`${apiBase()}/${encodeURIComponent(btn.dataset.id)}/duyet`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai: 'Từ Chối', lyDoTuChoi: lyDoTuChoi.trim() })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể từ chối phiếu.');
      thongBao('Đã từ chối phiếu UNC gộp.');
      await taiDanhSachTab(tabState.page, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    }));

    container.querySelectorAll('.ugk-kt-file').forEach(btn => btn.addEventListener('click', async () => {
      const res = await fetch(`${apiBase()}/khau-tru/${encodeURIComponent(btn.dataset.id)}/file`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể tải tệp.');
      xemTepModal(json.data.ten, json.data.duLieu);
    }));

    container.querySelectorAll('.ugk-kt-approve').forEach(btn => btn.addEventListener('click', async () => {
      const res = await fetch(`${apiBase()}/khau-tru/${encodeURIComponent(btn.dataset.id)}/duyet`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai: 'Đã Duyệt' })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể duyệt.');
      thongBao('Đã duyệt khoản khấu trừ.');
      await taiDanhSachTab(tabState.page, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    }));

    container.querySelectorAll('.ugk-kt-reject').forEach(btn => btn.addEventListener('click', async () => {
      const lyDoTuChoi = window.prompt('Nhập lý do từ chối khoản khấu trừ:');
      if (!lyDoTuChoi || !lyDoTuChoi.trim()) return;
      const res = await fetch(`${apiBase()}/khau-tru/${encodeURIComponent(btn.dataset.id)}/duyet`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trangThai: 'Từ Chối', lyDoTuChoi: lyDoTuChoi.trim() })
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể từ chối.');
      thongBao('Đã từ chối khoản khấu trừ.');
      await taiDanhSachTab(tabState.page, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    }));

    container.querySelectorAll('.ugk-kt-del').forEach(btn => btn.addEventListener('click', async () => {
      if (!window.confirm('Xác nhận xóa khoản khấu trừ này?')) return;
      const res = await fetch(`${apiBase()}/khau-tru/${encodeURIComponent(btn.dataset.id)}`, { method: 'DELETE' });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) return thongBao(json.message || 'Không thể xóa.');
      thongBao('Đã xóa khoản khấu trừ.');
      await taiDanhSachTab(tabState.page, tabState.ktPage);
      veBangTab(container, onSwitchOrderUnc);
    }));
  }

  async function renderTab(container, onSwitchOrderUnc) {
    if (!container) return;
    container.innerHTML = '<div class="empty-state">Đang tải danh sách UNC gộp khách hàng...</div>';
    try {
      const ok = await taiDanhSachTab(1, 1);
      if (ok) veBangTab(container, onSwitchOrderUnc);
    } catch (err) {
      container.innerHTML = `<div class="empty-state">Không thể tải UNC gộp: ${esc(err.message)}</div>`;
    }
  }

  async function xemTepKhauTru(id) {
    if (!id) return;
    const res = await fetch(`${apiBase()}/khau-tru/${encodeURIComponent(id)}/file`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json.success) return thongBao(json.message || 'Không thể tải tệp.');
    xemTepModal(json.data.ten, json.data.duLieu);
  }

  window.UncGopKhach = {
    openBatchUncModal,
    openDeductionModal,
    xemTepKhauTru,
    renderTab,
    laySoChoDuyet: taiSoChoDuyet,
    laySoChoDuyetHienTai
  };
})();
