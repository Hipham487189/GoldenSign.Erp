(function (rootScope) {
  'use strict';

  const banDoBieuDo = new Map();
  let yeuCauDashboardNoiBo = 0;
  let duLieuDashboardGanNhat = null;
  let tabPhuDangMo = 'hoatdong';
  let cheDoBieuDoNgay = 'tatca';
  let cheDoBieuDoThang12 = 'taichinh';
  let cheDoBieuDoDongTien = 'loinhuan';
  let themeObserverDaKhoiTao = false;

  function layEscapeHtml() {
    if (typeof escapeHtml === 'function') return escapeHtml;
    return value => String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function dinhDangSo(value) {
    return Math.round(Number(value || 0)).toLocaleString('vi-VN');
  }

  function dinhDangTienVnd(value) {
    return `${Math.round(Number(value || 0)).toLocaleString('vi-VN')} đ`;
  }

  function dinhDangTrucTien(value) {
    const so = Number(value || 0);
    if (!Number.isFinite(so) || so === 0) return '0';
    const dau = so < 0 ? '-' : '';
    const tuyetDoi = Math.abs(so);
    const lamTronGon = (chia, donVi) => {
      const giaTri = tuyetDoi / chia;
      const coLe = giaTri < 10 && Math.round(giaTri * 10) % 10 !== 0;
      const chuoi = giaTri.toLocaleString('vi-VN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: coLe ? 1 : 0
      });
      return `${dau}${chuoi} ${donVi}`;
    };
    if (tuyetDoi >= 1e9) return lamTronGon(1e9, 'tỷ');
    if (tuyetDoi >= 1e6) return lamTronGon(1e6, 'tr');
    if (tuyetDoi >= 1e3) return lamTronGon(1e3, 'k');
    return `${dau}${Math.round(tuyetDoi).toLocaleString('vi-VN')}`;
  }

  function tinhTyLe(tuSo, mauSo) {
    const tu = Number(tuSo || 0);
    const mau = Number(mauSo || 0);
    if (!Number.isFinite(tu) || !Number.isFinite(mau) || mau <= 0) return 0;
    return (tu / mau) * 100;
  }

  function dinhDangPhanTram(giaTri, soLe = 1) {
    const so = Number(giaTri || 0);
    if (!Number.isFinite(so)) return '0%';
    return `${so.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: soLe })}%`;
  }

  function tinhPhanTramThayDoi(hienTai, truoc, nghich = false) {
    const nay = Number(hienTai || 0);
    const kyTruoc = Number(truoc || 0);
    const chenhLech = nay - kyTruoc;
    if (chenhLech === 0) {
      return { chenhLech: 0, phanTram: 0, nhan: '0%', lop: 'is-flat', bieuTuong: 'fa-minus' };
    }
    const tang = chenhLech > 0;
    const lop = tang !== nghich ? 'is-up' : 'is-down';
    const bieuTuong = tang ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down';
    if (kyTruoc === 0) {
      return {
        chenhLech,
        phanTram: null,
        nhan: tang ? 'Mới' : '-100%',
        lop,
        bieuTuong
      };
    }
    const phanTram = (chenhLech / Math.abs(kyTruoc)) * 100;
    const chuoi = Math.abs(phanTram).toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
    return {
      chenhLech,
      phanTram,
      nhan: `${tang ? '+' : '-'}${chuoi}%`,
      lop,
      bieuTuong
    };
  }

  function huyBieuDoTheoId(idCanvas) {
    const bieuDoCu = banDoBieuDo.get(idCanvas);
    if (bieuDoCu && typeof bieuDoCu.destroy === 'function') {
      bieuDoCu.destroy();
    }
    banDoBieuDo.delete(idCanvas);
    if (typeof window !== 'undefined' && window.Chart && typeof window.Chart.getChart === 'function') {
      const canvas = document.getElementById(idCanvas);
      const instance = canvas ? window.Chart.getChart(canvas) : null;
      if (instance) instance.destroy();
    }
  }

  function huyBieuDoDashboard() {
    Array.from(banDoBieuDo.keys()).forEach(id => huyBieuDoTheoId(id));
    if (typeof dashboardCharts !== 'undefined' && Array.isArray(dashboardCharts) && dashboardCharts.length) {
      dashboardCharts.forEach(chart => { try { chart?.destroy?.(); } catch (_) {} });
      dashboardCharts.length = 0;
    }
  }

  function layBangMauTheme() {
    const laDark = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
    const style = typeof document !== 'undefined' ? getComputedStyle(document.body) : null;
    const docVar = (ten, macDinh) => (style?.getPropertyValue(ten)?.trim() || macDinh);
    return {
      laDark,
      text: docVar('--text', laDark ? '#f8fafc' : '#0f172a'),
      textSecondary: docVar('--text-secondary', laDark ? '#94a3b8' : '#64748b'),
      surface: docVar('--surface', laDark ? '#0f172a' : '#ffffff'),
      surface2: docVar('--surface-2', laDark ? '#121a2d' : '#f8fafc'),
      border: docVar('--border', laDark ? 'rgba(148,163,184,0.18)' : '#e2e8f0'),
      grid: laDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.07)',
      tooltipBg: laDark ? 'rgba(15, 23, 42, 0.96)' : 'rgba(15, 23, 42, 0.92)',
      tooltipText: '#f8fafc',
      revenue: laDark ? '#34d399' : '#059669',
      revenueBg: laDark ? 'rgba(52, 211, 153, 0.28)' : 'rgba(5, 150, 105, 0.20)',
      profit: laDark ? '#a78bfa' : '#7c3aed',
      profitBg: laDark ? 'rgba(167, 139, 250, 0.25)' : 'rgba(124, 58, 237, 0.18)',
      orders: laDark ? '#38bdf8' : '#0284c7',
      ordersBg: laDark ? 'rgba(56, 189, 248, 0.34)' : 'rgba(2, 132, 199, 0.24)',
      cost: laDark ? '#fbbf24' : '#d97706',
      costBg: laDark ? 'rgba(251, 191, 36, 0.30)' : 'rgba(217, 119, 6, 0.22)',
      collected: laDark ? '#22d3ee' : '#0891b2',
      debt: laDark ? '#fb7185' : '#e11d48',
      previous: laDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(100, 116, 139, 0.34)',
      nccPalette: laDark
        ? ['#34d399', '#38bdf8', '#a78bfa', '#fbbf24', '#22d3ee', '#fb7185', '#94a3b8']
        : ['#059669', '#0284c7', '#7c3aed', '#d97706', '#0891b2', '#e11d48', '#64748b']
    };
  }

  function taoGradientDoc(ctx, mauHex, alphaTop = 0.32, alphaBottom = 0.02) {
    const canvasHeight = ctx?.canvas?.clientHeight || 260;
    const gradient = ctx.createLinearGradient(0, 0, 0, canvasHeight);
    const hex = String(mauHex || '#10b981').replace('#', '');
    if (hex.length === 6) {
      const r = Number.parseInt(hex.slice(0, 2), 16);
      const g = Number.parseInt(hex.slice(2, 4), 16);
      const b = Number.parseInt(hex.slice(4, 6), 16);
      gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alphaTop})`);
      gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${alphaBottom})`);
      return gradient;
    }
    return mauHex;
  }

  function taoTheHero({ tone, icon, tieuDe, giaTriChinh, am = false, badgePhu = '', hienTai, truoc, nhanTruoc, laTien = true, nghich = false, chanTrai = '', chanPhai = '', tienDo = null }) {
    const esc = layEscapeHtml();
    const dinhDang = laTien ? dinhDangTienVnd : dinhDangSo;
    const bienDong = tinhPhanTramThayDoi(hienTai, truoc, nghich);
    const dauChenh = bienDong.chenhLech > 0 ? '+' : '';
    const thanhTienDo = tienDo !== null
      ? `<div class="db-progress" aria-hidden="true"><div class="db-progress-fill ${nghich && bienDong.chenhLech > 0 ? 'is-danger' : ''}" style="width:${Math.max(0, Math.min(100, Number(tienDo || 0))).toFixed(1)}%"></div></div>`
      : '';
    return `
      <article class="db-hero-card db-tone-${tone}">
        <div class="db-hero-top">
          <div class="db-hero-label-wrap">
            <span class="db-hero-icon"><i class="fa-solid ${icon}"></i></span>
            <span class="db-hero-label">${esc(tieuDe)}</span>
          </div>
          ${badgePhu ? `<span class="db-ratio-badge">${esc(badgePhu)}</span>` : ''}
        </div>
        <div class="db-hero-value ${am ? 'is-negative' : ''}">${esc(giaTriChinh)}</div>
        <div class="db-delta-row">
          <span class="db-delta-pill ${bienDong.lop}"><i class="fa-solid ${bienDong.bieuTuong}"></i> ${esc(bienDong.nhan)}</span>
          <span class="db-delta-text">So với ${esc(nhanTruoc)}: ${esc(`${dauChenh}${dinhDang(bienDong.chenhLech)}`)}</span>
        </div>
        <div class="db-hero-foot">
          ${thanhTienDo}
          <div class="db-hero-foot-row">
            <span>${chanTrai}</span>
            <span>${chanPhai}</span>
          </div>
        </div>
      </article>
    `;
  }

  function taoTheMini({ tone, icon, tieuDe, hienTai, truoc, nhanTruoc, laTien = true, nghich = false, phuDe = '' }) {
    const esc = layEscapeHtml();
    const dinhDang = laTien ? dinhDangTienVnd : dinhDangSo;
    const bienDong = tinhPhanTramThayDoi(hienTai, truoc, nghich);
    const dauChenh = bienDong.chenhLech > 0 ? '+' : '';
    return `
      <article class="db-mini-card db-tone-${tone}">
        <div class="db-mini-head">
          <span class="db-mini-title"><i class="fa-solid ${icon}"></i> ${esc(tieuDe)}</span>
          <span class="db-delta-pill ${bienDong.lop}">${esc(bienDong.nhan)}</span>
        </div>
        <div class="db-mini-value">${esc(dinhDang(hienTai))}</div>
        <div class="db-mini-sub">${phuDe ? `${esc(phuDe)} · ` : ''}vs ${esc(nhanTruoc)}: ${esc(`${dauChenh}${dinhDang(bienDong.chenhLech)}`)}</div>
      </article>
    `;
  }

  function taoHtmlDonutLegend(mucList, tong, dinhDangGiaTri) {
    const esc = layEscapeHtml();
    if (!tong || mucList.every(m => Number(m.giaTri || 0) <= 0)) {
      return '';
    }
    return mucList.map(muc => {
      const giaTri = Math.max(0, Number(muc.giaTri || 0));
      const tyLe = tinhTyLe(giaTri, tong);
      const hienThi = muc.hienThiRieng !== undefined ? muc.hienThiRieng : dinhDangGiaTri(giaTri);
      return `
        <div class="db-legend-item">
          <div class="db-legend-row">
            <span class="db-legend-name"><span class="db-legend-dot" style="background:${muc.mau};"></span>${esc(muc.nhan)}</span>
            <span class="db-legend-val">${esc(hienThi)}<span>(${esc(dinhDangPhanTram(tyLe, 1))})</span></span>
          </div>
          <div class="db-legend-bar"><span style="width:${Math.min(100, Math.max(0, tyLe)).toFixed(1)}%;background:${muc.mau};"></span></div>
        </div>
      `;
    }).join('');
  }

  function taoHtmlSkeleton() {
    return `
      <div class="db-page" aria-busy="true">
        <div class="db-skeleton-hero"></div>
        <div class="db-skeleton-grid">
          <div class="db-skeleton-card"></div>
          <div class="db-skeleton-card"></div>
          <div class="db-skeleton-card"></div>
        </div>
        <div class="db-skeleton-chart"></div>
      </div>
    `;
  }

  async function veBieuDoAnToan(idCanvas, taoCauHinhFn, yeuCauId) {
    const canvas = document.getElementById(idCanvas);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    try {
      if (typeof ensureChartJs === 'function') await ensureChartJs();
    } catch (error) {
      if (yeuCauId === yeuCauDashboardNoiBo && (typeof currentTab === 'undefined' || currentTab === 'dashboard')) {
        if (typeof showAppToast === 'function') showAppToast(error.message, 'Lỗi biểu đồ Dashboard');
      }
      return;
    }
    if (yeuCauId !== yeuCauDashboardNoiBo || (typeof currentTab !== 'undefined' && currentTab !== 'dashboard')) return;
    huyBieuDoTheoId(idCanvas);
    const mau = layBangMauTheme();
    const cauHinh = taoCauHinhFn(ctx, mau);
    if (!cauHinh) return;
    const chart = new window.Chart(ctx, cauHinh);
    banDoBieuDo.set(idCanvas, chart);
  }

  function layCauHinhTooltipChung(mau) {
    return {
      backgroundColor: mau.tooltipBg,
      titleColor: mau.tooltipText,
      bodyColor: mau.tooltipText,
      borderColor: mau.laDark ? 'rgba(148,163,184,0.22)' : 'rgba(255,255,255,0.14)',
      borderWidth: 1,
      padding: 10,
      cornerRadius: 8,
      displayColors: true,
      boxPadding: 4
    };
  }

  function dungCauHinhTheoNgay(ctx, mau, theoNgay, coTaiChinh) {
    const nhan = theoNgay.map(item => String(item.ngay || '').slice(8, 10));
    const datasets = [];
    const hienTaiChinh = cheDoBieuDoNgay !== 'donhang';
    const hienDonHang = cheDoBieuDoNgay !== 'taichinh';

    if (hienTaiChinh) {
      datasets.push({
        type: 'line',
        label: 'Doanh thu',
        data: theoNgay.map(item => Number(item.doanhThu || 0)),
        borderColor: mau.revenue,
        backgroundColor: taoGradientDoc(ctx, mau.revenue, 0.28, 0.01),
        fill: true,
        tension: 0.34,
        borderWidth: 2.6,
        pointRadius: 2.2,
        pointHoverRadius: 5.5,
        pointBackgroundColor: mau.revenue,
        yAxisID: 'y',
        order: 1
      });
      if (coTaiChinh) {
        datasets.push({
          type: 'line',
          label: 'Lợi nhuận',
          data: theoNgay.map(item => Number(item.loiNhuan || 0)),
          borderColor: mau.profit,
          backgroundColor: taoGradientDoc(ctx, mau.profit, 0.18, 0.0),
          fill: true,
          tension: 0.34,
          borderWidth: 2.2,
          pointRadius: 2,
          pointHoverRadius: 5,
          pointBackgroundColor: mau.profit,
          yAxisID: 'y',
          order: 0
        });
      }
    }
    if (hienDonHang) {
      datasets.push({
        type: 'bar',
        label: 'Số đơn hàng',
        data: theoNgay.map(item => Number(item.soDon || 0)),
        backgroundColor: mau.ordersBg,
        borderColor: mau.orders,
        borderWidth: 1,
        borderRadius: 5,
        maxBarThickness: 20,
        yAxisID: hienTaiChinh ? 'y1' : 'y',
        order: 2
      });
    }

    const scales = {
      x: {
        ticks: { color: mau.textSecondary, maxRotation: 0, autoSkipPadding: 8, font: { size: 11 } },
        grid: { display: false }
      }
    };

    if (hienTaiChinh) {
      scales.y = {
        position: 'left',
        ticks: { color: mau.textSecondary, callback: val => dinhDangTrucTien(val), font: { size: 11 } },
        grid: { color: mau.grid }
      };
      if (hienDonHang) {
        scales.y1 = {
          position: 'right',
          beginAtZero: true,
          ticks: { color: mau.orders, precision: 0, callback: val => `${dinhDangSo(val)} đơn`, font: { size: 11 } },
          grid: { drawOnChartArea: false }
        };
      }
    } else {
      scales.y = {
        beginAtZero: true,
        ticks: { color: mau.textSecondary, precision: 0, callback: val => `${dinhDangSo(val)} đơn`, font: { size: 11 } },
        grid: { color: mau.grid }
      };
    }

    return {
      type: 'bar',
      data: { labels: nhan, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: mau.text, usePointStyle: true, boxWidth: 8, font: { size: 12, weight: '600' } } },
          tooltip: {
            ...layCauHinhTooltipChung(mau),
            callbacks: {
              title: items => {
                const idx = items?.[0]?.dataIndex ?? 0;
                const ngayStr = theoNgay[idx]?.ngay;
                return ngayStr ? `Ngày ${ngayStr.split('-').reverse().join('/')}` : '';
              },
              label: item => {
                const laDon = item.dataset.label === 'Số đơn hàng';
                return ` ${item.dataset.label}: ${laDon ? `${dinhDangSo(item.parsed.y)} đơn` : dinhDangTienVnd(item.parsed.y)}`;
              }
            }
          }
        },
        scales
      }
    };
  }

  function dungCauHinhSoSanhKy(mau, nhanTruoc, nhanNay, kyTruoc, kyNay, cacChiSo) {
    return {
      type: 'bar',
      data: {
        labels: cacChiSo.map(c => c.nhan),
        datasets: [
          {
            label: nhanTruoc,
            data: cacChiSo.map(c => Number(kyTruoc?.[c.khoa] || 0)),
            backgroundColor: mau.previous,
            borderRadius: 6,
            maxBarThickness: 32
          },
          {
            label: nhanNay,
            data: cacChiSo.map(c => Number(kyNay?.[c.khoa] || 0)),
            backgroundColor: cacChiSo.map(c => mau[c.mauKey]),
            borderRadius: 6,
            maxBarThickness: 32
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: mau.text, usePointStyle: true, boxWidth: 8, font: { size: 12, weight: '600' } } },
          tooltip: {
            ...layCauHinhTooltipChung(mau),
            callbacks: {
              label: item => {
                const chiSo = cacChiSo[item.dataIndex];
                const giaTri = chiSo?.laSo ? dinhDangSo(item.parsed.y) : dinhDangTienVnd(item.parsed.y);
                return ` ${item.dataset.label}: ${giaTri}`;
              },
              afterBody: items => {
                const idx = items?.[0]?.dataIndex;
                const chiSo = cacChiSo[idx];
                if (!chiSo) return '';
                const delta = tinhPhanTramThayDoi(kyNay?.[chiSo.khoa], kyTruoc?.[chiSo.khoa], Boolean(chiSo.nghich));
                return `Biến động: ${delta.nhan}`;
              }
            }
          }
        },
        scales: {
          x: { ticks: { color: mau.textSecondary, font: { size: 11, weight: '600' } }, grid: { display: false } },
          y: {
            ticks: {
              color: mau.textSecondary,
              callback: val => (cacChiSo.every(c => c.laSo) ? dinhDangSo(val) : dinhDangTrucTien(val)),
              font: { size: 11 }
            },
            grid: { color: mau.grid }
          }
        }
      }
    };
  }

  function dungCauHinhDonut(mau, mucList, dinhDangGiaTri) {
    return {
      type: 'doughnut',
      data: {
        labels: mucList.map(m => m.nhan),
        datasets: [{
          data: mucList.map(m => Math.max(0, Number(m.giaTri || 0))),
          backgroundColor: mucList.map(m => m.mau),
          borderColor: mau.surface,
          borderWidth: 2,
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            ...layCauHinhTooltipChung(mau),
            callbacks: {
              label: item => {
                const tong = item.dataset.data.reduce((sum, val) => sum + Number(val || 0), 0);
                const tyLe = tinhTyLe(item.parsed, tong);
                return ` ${item.label}: ${dinhDangGiaTri(item.parsed)} (${dinhDangPhanTram(tyLe, 1)})`;
              }
            }
          }
        }
      }
    };
  }

  function dungCauHinhTopNcc(mau, danhSachNcc) {
    const tongDoanhThu = danhSachNcc.reduce((sum, item) => sum + Number(item.doanhThu || 0), 0);
    return {
      type: 'bar',
      data: {
        labels: danhSachNcc.map(item => item.ncc),
        datasets: [{
          label: 'Doanh thu NCC',
          data: danhSachNcc.map(item => Number(item.doanhThu || 0)),
          backgroundColor: danhSachNcc.map((_, idx) => mau.nccPalette[idx % mau.nccPalette.length]),
          borderRadius: 6,
          maxBarThickness: 26
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            ...layCauHinhTooltipChung(mau),
            callbacks: {
              label: item => {
                const dong = danhSachNcc[item.dataIndex] || {};
                const tyTrong = tinhTyLe(dong.doanhThu, tongDoanhThu);
                return ` Doanh thu: ${dinhDangTienVnd(dong.doanhThu)} (${dinhDangPhanTram(tyTrong, 1)}) · ${dinhDangSo(dong.soLuong)} dòng SP`;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: { color: mau.textSecondary, callback: val => dinhDangTrucTien(val), font: { size: 11 } },
            grid: { color: mau.grid }
          },
          y: {
            ticks: { color: mau.text, font: { size: 11, weight: '600' } },
            grid: { display: false }
          }
        }
      }
    };
  }

  function dungCauHinh12Thang(ctx, mau, theoThang) {
    const nhan = theoThang.map(item => String(item.thang || '').split('-').reverse().join('/'));
    if (cheDoBieuDoThang12 === 'hieusuat') {
      const bienLoiNhuan = theoThang.map(item => Number(tinhTyLe(item.loiNhuan, item.doanhThu).toFixed(1)));
      return {
        type: 'bar',
        data: {
          labels: nhan,
          datasets: [
            {
              type: 'bar',
              label: 'Số đơn hàng',
              data: theoThang.map(item => Number(item.soDon || 0)),
              backgroundColor: mau.ordersBg,
              borderColor: mau.orders,
              borderWidth: 1,
              borderRadius: 6,
              maxBarThickness: 28,
              yAxisID: 'y',
              order: 2
            },
            {
              type: 'line',
              label: 'Biên lợi nhuận (%)',
              data: bienLoiNhuan,
              borderColor: mau.profit,
              backgroundColor: taoGradientDoc(ctx, mau.profit, 0.22, 0.01),
              fill: true,
              tension: 0.34,
              borderWidth: 2.6,
              pointRadius: 3.5,
              pointHoverRadius: 6,
              pointBackgroundColor: mau.profit,
              yAxisID: 'y1',
              order: 1
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { labels: { color: mau.text, usePointStyle: true, boxWidth: 8, font: { size: 12, weight: '600' } } },
            tooltip: {
              ...layCauHinhTooltipChung(mau),
              callbacks: {
                label: item => item.dataset.yAxisID === 'y1'
                  ? ` ${item.dataset.label}: ${dinhDangPhanTram(item.parsed.y, 1)}`
                  : ` ${item.dataset.label}: ${dinhDangSo(item.parsed.y)} đơn`
              }
            }
          },
          scales: {
            x: { ticks: { color: mau.textSecondary, font: { size: 11 } }, grid: { display: false } },
            y: {
              beginAtZero: true,
              ticks: { color: mau.orders, precision: 0, callback: val => `${dinhDangSo(val)} đơn`, font: { size: 11 } },
              grid: { color: mau.grid }
            },
            y1: {
              position: 'right',
              ticks: { color: mau.profit, callback: val => `${val}%`, font: { size: 11 } },
              grid: { drawOnChartArea: false }
            }
          }
        }
      };
    }

    return {
      type: 'bar',
      data: {
        labels: nhan,
        datasets: [
          {
            type: 'line',
            label: 'Lợi nhuận tạm tính',
            data: theoThang.map(item => Number(item.loiNhuan || 0)),
            borderColor: mau.profit,
            backgroundColor: taoGradientDoc(ctx, mau.profit, 0.24, 0.01),
            fill: true,
            tension: 0.34,
            borderWidth: 2.8,
            pointRadius: 3.5,
            pointHoverRadius: 6,
            pointBackgroundColor: mau.profit,
            order: 0
          },
          {
            type: 'bar',
            label: 'Doanh thu',
            data: theoThang.map(item => Number(item.doanhThu || 0)),
            backgroundColor: mau.revenueBg,
            borderColor: mau.revenue,
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 26,
            order: 1
          },
          {
            type: 'bar',
            label: 'Chi phí NCC',
            data: theoThang.map(item => Number(item.chiPhi || 0)),
            backgroundColor: mau.costBg,
            borderColor: mau.cost,
            borderWidth: 1,
            borderRadius: 6,
            maxBarThickness: 26,
            order: 2
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { labels: { color: mau.text, usePointStyle: true, boxWidth: 8, font: { size: 12, weight: '600' } } },
          tooltip: {
            ...layCauHinhTooltipChung(mau),
            callbacks: {
              label: item => ` ${item.dataset.label}: ${dinhDangTienVnd(item.parsed.y)}`
            }
          }
        },
        scales: {
          x: { ticks: { color: mau.textSecondary, font: { size: 11 } }, grid: { display: false } },
          y: {
            ticks: { color: mau.textSecondary, callback: val => dinhDangTrucTien(val), font: { size: 11 } },
            grid: { color: mau.grid }
          }
        }
      }
    };
  }

  function layDuLieuDonutDongTien(thangNay, mau) {
    const doanhThu = Number(thangNay.doanhThu || 0);
    const chiPhi = Math.max(0, Number(thangNay.chiPhi || 0));
    const loiNhuan = Number(thangNay.loiNhuan || 0);
    const daThu = Math.max(0, Number(thangNay.daThu || 0));
    const congNo = Math.max(0, Number(thangNay.congNo || 0));

    if (cheDoBieuDoDongTien === 'dongtien') {
      const tong = daThu + congNo;
      const tyLeThu = tinhTyLe(daThu, tong);
      return {
        tong,
        nhanTam: 'Tỷ lệ đã thu',
        giaTriTam: dinhDangPhanTram(tyLeThu, 1),
        mucList: [
          { nhan: 'Tiền đã thu', giaTri: daThu, mau: mau.collected },
          { nhan: 'Công nợ còn lại', giaTri: congNo, mau: mau.debt }
        ]
      };
    }

    const bienLoiNhuan = tinhTyLe(loiNhuan, doanhThu);
    if (loiNhuan < 0) {
      const loTuyetDoi = Math.abs(loiNhuan);
      const tong = Math.max(0, doanhThu) + loTuyetDoi;
      return {
        tong,
        nhanTam: 'Biên lợi nhuận',
        giaTriTam: dinhDangPhanTram(bienLoiNhuan, 1),
        mucList: [
          { nhan: 'Doanh thu ghi nhận', giaTri: Math.max(0, doanhThu), mau: mau.revenue },
          { nhan: 'Chi vượt thu (Lỗ tạm tính)', giaTri: loTuyetDoi, mau: mau.debt, hienThiRieng: dinhDangTienVnd(loiNhuan) }
        ]
      };
    }

    const tong = chiPhi + loiNhuan;
    return {
      tong,
      nhanTam: 'Biên lợi nhuận',
      giaTriTam: dinhDangPhanTram(bienLoiNhuan, 1),
      mucList: [
        { nhan: 'Lợi nhuận tạm tính', giaTri: loiNhuan, mau: mau.profit },
        { nhan: 'Chi phí NCC', giaTri: chiPhi, mau: mau.cost }
      ]
    };
  }

  function dangKyThemeObserver() {
    if (themeObserverDaKhoiTao || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    themeObserverDaKhoiTao = true;
    let dangCho = false;
    const observer = new MutationObserver(mutations => {
      if (!mutations.some(m => m.attributeName === 'data-theme')) return;
      if (typeof currentTab !== 'undefined' && currentTab !== 'dashboard') return;
      if (!duLieuDashboardGanNhat || dangCho) return;
      dangCho = true;
      requestAnimationFrame(() => {
        dangCho = false;
        veBieuDoTheoTabHienTai(yeuCauDashboardNoiBo);
      });
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  async function veBieuDoHoatDong(yeuCauId) {
    if (!duLieuDashboardGanNhat) return;
    const data = duLieuDashboardGanNhat;
    const hoatDong = data.hoatDongNgay || {};
    const homNay = hoatDong.homNay || {};
    const homQua = hoatDong.homQua || {};
    const theoNgay = Array.isArray(data.theoNgay) ? data.theoNgay : [];
    const coTaiChinh = homNay.loiNhuan !== undefined;
    const trangThai = data.coCauTrangThaiThang || {};
    const nccList = Array.isArray(data.coCauNccThang) ? data.coCauNccThang : [];
    const mau = layBangMauTheme();

    const cacChiSoNgay = coTaiChinh
      ? [
          { khoa: 'doanhThu', nhan: 'Doanh thu', mauKey: 'revenue' },
          { khoa: 'chiPhi', nhan: 'Chi phí NCC', mauKey: 'cost', nghich: true },
          { khoa: 'loiNhuan', nhan: 'Lợi nhuận', mauKey: 'profit' },
          { khoa: 'daThu', nhan: 'Đã thu', mauKey: 'collected' }
        ]
      : [
          { khoa: 'soDon', nhan: 'Tổng đơn', mauKey: 'orders', laSo: true },
          { khoa: 'soDonKichHoat', nhan: 'Đã kích hoạt', mauKey: 'collected', laSo: true },
          { khoa: 'soDonHoanThanh', nhan: 'Hoàn thành', mauKey: 'revenue', laSo: true }
        ];

    const danhSachVe = [
      veBieuDoAnToan('dashboardChartTheoNgay', (ctx, m) => dungCauHinhTheoNgay(ctx, m, theoNgay, coTaiChinh), yeuCauId),
      veBieuDoAnToan('dashboardChartHomNay', (_, m) => dungCauHinhSoSanhKy(m, 'Hôm qua', 'Hôm nay', homQua, homNay, cacChiSoNgay), yeuCauId)
    ];

    const mucTrangThai = [
      { nhan: 'Hoàn thành', giaTri: Number(trangThai.hoanThanh || 0), mau: mau.revenue },
      { nhan: 'Đã kích hoạt', giaTri: Number(trangThai.daKichHoat || 0), mau: mau.orders },
      { nhan: 'Đang xử lý', giaTri: Number(trangThai.dangXuLy || 0), mau: mau.cost },
      { nhan: 'Đã hủy', giaTri: Number(trangThai.daHuy || 0), mau: mau.debt }
    ];
    const tongTrangThai = mucTrangThai.reduce((s, i) => s + i.giaTri, 0);
    if (tongTrangThai > 0) {
      danhSachVe.push(veBieuDoAnToan('dashboardChartTrangThai', (_, m) => dungCauHinhDonut(m, mucTrangThai, v => `${dinhDangSo(v)} đơn`), yeuCauId));
    }
    if (nccList.length > 0) {
      danhSachVe.push(veBieuDoAnToan('dashboardChartNcc', (_, m) => dungCauHinhTopNcc(m, nccList), yeuCauId));
    }

    await Promise.all(danhSachVe);
  }

  async function veBieuDoLoiNhuan(yeuCauId) {
    if (!duLieuDashboardGanNhat?.loiNhuanThang) return;
    const loiNhuan = duLieuDashboardGanNhat.loiNhuanThang;
    const thangNay = loiNhuan.thangNay || {};
    const thangTruoc = loiNhuan.thangTruoc || {};
    const theoThang = Array.isArray(loiNhuan.theoThang) ? loiNhuan.theoThang : [];
    const mau = layBangMauTheme();

    const cacChiSoThang = [
      { khoa: 'doanhThu', nhan: 'Doanh thu', mauKey: 'revenue' },
      { khoa: 'chiPhi', nhan: 'Chi phí NCC', mauKey: 'cost', nghich: true },
      { khoa: 'loiNhuan', nhan: 'Lợi nhuận', mauKey: 'profit' },
      { khoa: 'daThu', nhan: 'Đã thu', mauKey: 'collected' },
      { khoa: 'congNo', nhan: 'Công nợ', mauKey: 'debt', nghich: true }
    ];

    const danhSachVe = [
      veBieuDoAnToan('dashboardChartThang12', (ctx, m) => dungCauHinh12Thang(ctx, m, theoThang), yeuCauId),
      veBieuDoAnToan('dashboardChartThang', (_, m) => dungCauHinhSoSanhKy(m, 'Tháng trước', 'Tháng này', thangTruoc, thangNay, cacChiSoThang), yeuCauId)
    ];

    const dongTien = layDuLieuDonutDongTien(thangNay, mau);
    const legendEl = document.getElementById('dashboardDongTienLegend');
    const centerValEl = document.getElementById('dashboardDongTienCenterVal');
    const centerLblEl = document.getElementById('dashboardDongTienCenterLbl');
    if (centerValEl) centerValEl.textContent = dongTien.giaTriTam;
    if (centerLblEl) centerLblEl.textContent = dongTien.nhanTam;
    if (legendEl) legendEl.innerHTML = taoHtmlDonutLegend(dongTien.mucList, dongTien.tong, dinhDangTienVnd);

    if (dongTien.tong > 0) {
      danhSachVe.push(veBieuDoAnToan('dashboardChartDongTien', (_, m) => dungCauHinhDonut(m, dongTien.mucList, dinhDangTienVnd), yeuCauId));
    }

    await Promise.all(danhSachVe);
  }

  async function veBieuDoTheoTabHienTai(yeuCauId) {
    if (tabPhuDangMo === 'loinhuan' && duLieuDashboardGanNhat?.loiNhuanThang) {
      await veBieuDoLoiNhuan(yeuCauId);
    } else {
      await veBieuDoHoatDong(yeuCauId);
    }
  }

  function taoGiaoDienDashboard(data) {
    const esc = layEscapeHtml();
    const mau = layBangMauTheme();
    const hoatDong = data.hoatDongNgay || {};
    const homNay = hoatDong.homNay || {};
    const homQua = hoatDong.homQua || {};
    const theoNgay = Array.isArray(data.theoNgay) ? data.theoNgay : [];
    const tongQuanThang = data.tongQuanThang || {};
    const thangNay = tongQuanThang.thangNay || {};
    const thangTruoc = tongQuanThang.thangTruoc || {};
    const loiNhuan = data.loiNhuanThang || null;
    const coTaiChinh = homNay.loiNhuan !== undefined;
    const trangThai = data.coCauTrangThaiThang || {};
    const nccList = Array.isArray(data.coCauNccThang) ? data.coCauNccThang : [];

    if (!loiNhuan && tabPhuDangMo === 'loinhuan') {
      tabPhuDangMo = 'hoatdong';
    }

    const ngayHienTai = new Date();
    const soNgayDaQua = Math.max(1, theoNgay.filter(item => Number(item.doanhThu || 0) !== 0 || Number(item.soDon || 0) !== 0).length || ngayHienTai.getDate());
    const tongDtThang = theoNgay.reduce((s, item) => s + Number(item.doanhThu || 0), 0);
    const ngayCaoNhat = theoNgay.reduce((max, item) => (Number(item.doanhThu || 0) > Number(max.doanhThu || 0) ? item : max), { ngay: '', doanhThu: 0 });
    const tbNgay = tongDtThang / soNgayDaQua;
    const bienDongDtThang = tinhPhanTramThayDoi(thangNay.doanhThu, thangTruoc.doanhThu);
    const bienDongDonThang = tinhPhanTramThayDoi(thangNay.soDon, thangTruoc.soDon);
    const nhanNgayCaoNhat = ngayCaoNhat.ngay ? `Ngày ${ngayCaoNhat.ngay.slice(8, 10)}/${ngayCaoNhat.ngay.slice(5, 7)}` : '--';
    let pulseLoiNhuanData = null;

    const tbDonHomNay = Number(homNay.soDon || 0) > 0 ? Number(homNay.doanhThu || 0) / Number(homNay.soDon || 1) : 0;
    const bienLnHomNay = tinhTyLe(homNay.loiNhuan, homNay.doanhThu);
    const tyLeKichHoatHomNay = tinhTyLe(homNay.soDonKichHoat, homNay.soDon);
    const tyLeHoanThanhHomNay = tinhTyLe(homNay.soDonHoanThanh, homNay.soDon);
    const tyLeThuHomNay = tinhTyLe(homNay.daThu, homNay.doanhThu);

    const heroHoatDong = coTaiChinh
      ? [
          taoTheHero({
            tone: 'revenue',
            icon: 'fa-sack-dollar',
            tieuDe: 'Doanh thu hôm nay',
            giaTriChinh: dinhDangTienVnd(homNay.doanhThu),
            badgePhu: `TB ${dinhDangTrucTien(tbDonHomNay)}/đơn`,
            hienTai: homNay.doanhThu,
            truoc: homQua.doanhThu,
            nhanTruoc: 'hôm qua',
            chanTrai: `Lũy kế tháng: <strong>${esc(dinhDangTienVnd(thangNay.doanhThu))}</strong>`,
            chanPhai: `Đã thu hôm nay: <strong>${esc(dinhDangPhanTram(tyLeThuHomNay, 0))}</strong>`
          }),
          taoTheHero({
            tone: 'profit',
            icon: 'fa-chart-line',
            tieuDe: 'Lợi nhuận tạm tính hôm nay',
            giaTriChinh: dinhDangTienVnd(homNay.loiNhuan),
            am: Number(homNay.loiNhuan || 0) < 0,
            badgePhu: `Biên LN ${dinhDangPhanTram(bienLnHomNay, 1)}`,
            hienTai: homNay.loiNhuan,
            truoc: homQua.loiNhuan,
            nhanTruoc: 'hôm qua',
            chanTrai: `Lũy kế LN tháng: <strong>${esc(dinhDangTienVnd(thangNay.loiNhuan))}</strong>`,
            chanPhai: `Chi phí NCC: <strong>${esc(dinhDangTienVnd(homNay.chiPhi))}</strong>`,
            tienDo: Math.max(0, bienLnHomNay)
          }),
          taoTheHero({
            tone: 'orders',
            icon: 'fa-file-invoice',
            tieuDe: 'Đơn hàng hôm nay',
            giaTriChinh: `${dinhDangSo(homNay.soDon)} đơn`,
            badgePhu: `Hoàn thành ${dinhDangPhanTram(tyLeHoanThanhHomNay, 0)}`,
            hienTai: homNay.soDon,
            truoc: homQua.soDon,
            nhanTruoc: 'hôm qua',
            laTien: false,
            chanTrai: `Kích hoạt: <strong>${esc(dinhDangSo(homNay.soDonKichHoat))}/${esc(dinhDangSo(homNay.soDon))}</strong>`,
            chanPhai: `Lũy kế tháng: <strong>${esc(dinhDangSo(thangNay.soDon))} đơn</strong>`,
            tienDo: tyLeHoanThanhHomNay
          })
        ].join('')
      : [
          taoTheHero({
            tone: 'revenue',
            icon: 'fa-sack-dollar',
            tieuDe: 'Doanh thu hôm nay',
            giaTriChinh: dinhDangTienVnd(homNay.doanhThu),
            badgePhu: `TB ${dinhDangTrucTien(tbDonHomNay)}/đơn`,
            hienTai: homNay.doanhThu,
            truoc: homQua.doanhThu,
            nhanTruoc: 'hôm qua',
            chanTrai: `Lũy kế tháng: <strong>${esc(dinhDangTienVnd(thangNay.doanhThu))}</strong>`,
            chanPhai: `Tháng trước: <strong>${esc(dinhDangTienVnd(thangTruoc.doanhThu))}</strong>`
          }),
          taoTheHero({
            tone: 'orders',
            icon: 'fa-file-invoice',
            tieuDe: 'Đơn hàng hôm nay',
            giaTriChinh: `${dinhDangSo(homNay.soDon)} đơn`,
            badgePhu: `Kích hoạt ${dinhDangPhanTram(tyLeKichHoatHomNay, 0)}`,
            hienTai: homNay.soDon,
            truoc: homQua.soDon,
            nhanTruoc: 'hôm qua',
            laTien: false,
            chanTrai: `Hoàn thành: <strong>${esc(dinhDangSo(homNay.soDonHoanThanh))}/${esc(dinhDangSo(homNay.soDon))}</strong>`,
            chanPhai: `Lũy kế tháng: <strong>${esc(dinhDangSo(thangNay.soDon))} đơn</strong>`,
            tienDo: tyLeHoanThanhHomNay
          })
        ].join('');

    const miniHoatDong = coTaiChinh
      ? [
          taoTheMini({ tone: 'cost', icon: 'fa-building-columns', tieuDe: 'Thực đóng công ty (NCC)', hienTai: homNay.chiPhi, truoc: homQua.chiPhi, nhanTruoc: 'hôm qua', nghich: true, phuDe: `Chiếm ${dinhDangPhanTram(tinhTyLe(homNay.chiPhi, homNay.doanhThu), 1)} DT` }),
          taoTheMini({ tone: 'collected', icon: 'fa-wallet', tieuDe: 'Tiền đã thu hôm nay', hienTai: homNay.daThu, truoc: homQua.daThu, nhanTruoc: 'hôm qua', phuDe: `Thu ${dinhDangPhanTram(tyLeThuHomNay, 1)} DT` }),
          taoTheMini({ tone: 'debt', icon: 'fa-clock-rotate-left', tieuDe: 'Công nợ còn lại hôm nay', hienTai: homNay.congNo, truoc: homQua.congNo, nhanTruoc: 'hôm qua', nghich: true }),
          taoTheMini({ tone: 'completed', icon: 'fa-circle-check', tieuDe: 'Đơn hoàn thành hôm nay', hienTai: homNay.soDonHoanThanh, truoc: homQua.soDonHoanThanh, nhanTruoc: 'hôm qua', laTien: false, phuDe: `Kích hoạt ${dinhDangSo(homNay.soDonKichHoat)} đơn` })
        ].join('')
      : [
          taoTheMini({ tone: 'completed', icon: 'fa-circle-check', tieuDe: 'Đơn hoàn thành hôm nay', hienTai: homNay.soDonHoanThanh, truoc: homQua.soDonHoanThanh, nhanTruoc: 'hôm qua', laTien: false, phuDe: `Kích hoạt ${dinhDangSo(homNay.soDonKichHoat)} đơn` }),
          taoTheMini({ tone: 'orders', icon: 'fa-layer-group', tieuDe: 'Lũy kế đơn tháng này', hienTai: thangNay.soDon, truoc: thangTruoc.soDon, nhanTruoc: 'tháng trước', laTien: false }),
          taoTheMini({ tone: 'revenue', icon: 'fa-coins', tieuDe: 'Lũy kế doanh thu tháng này', hienTai: thangNay.doanhThu, truoc: thangTruoc.doanhThu, nhanTruoc: 'tháng trước' })
        ].join('');

    const mucTrangThai = [
      { nhan: 'Hoàn thành', giaTri: Number(trangThai.hoanThanh || 0), mau: mau.revenue },
      { nhan: 'Đã kích hoạt', giaTri: Number(trangThai.daKichHoat || 0), mau: mau.orders },
      { nhan: 'Đang xử lý', giaTri: Number(trangThai.dangXuLy || 0), mau: mau.cost },
      { nhan: 'Đã hủy', giaTri: Number(trangThai.daHuy || 0), mau: mau.debt }
    ];
    const tongTrangThai = mucTrangThai.reduce((s, i) => s + i.giaTri, 0);

    let htmlLoiNhuan = '<div class="db-lock-card"><i class="fa-solid fa-lock"></i><strong>Tài khoản chưa có quyền xem số liệu lợi nhuận.</strong><span>Vui lòng liên hệ quản trị viên nếu bạn cần được cấp quyền xem báo cáo tài chính.</span></div>';
    if (loiNhuan) {
      const lThangNay = loiNhuan.thangNay || {};
      const lThangTruoc = loiNhuan.thangTruoc || {};
      const theoThang = Array.isArray(loiNhuan.theoThang) ? loiNhuan.theoThang : [];
      const tbDonThang = Number(lThangNay.soDon || 0) > 0 ? Number(lThangNay.doanhThu || 0) / Number(lThangNay.soDon || 1) : 0;
      const bienLnThang = tinhTyLe(lThangNay.loiNhuan, lThangNay.doanhThu);
      const tyLeThuThang = tinhTyLe(lThangNay.daThu, Number(lThangNay.daThu || 0) + Math.max(0, Number(lThangNay.congNo || 0)));
      const tongDt12 = theoThang.reduce((s, i) => s + Number(i.doanhThu || 0), 0);
      const tongLn12 = theoThang.reduce((s, i) => s + Number(i.loiNhuan || 0), 0);
      const bienLn12 = tinhTyLe(tongLn12, tongDt12);
      const dongTienMacDinh = layDuLieuDonutDongTien(lThangNay, mau);
      pulseLoiNhuanData = { tongDt12, tongLn12, bienLn12, tyLeThuThang, soThang: theoThang.length };

      const heroLoiNhuan = [
        taoTheHero({
          tone: 'revenue',
          icon: 'fa-sack-dollar',
          tieuDe: 'Doanh thu tháng này',
          giaTriChinh: dinhDangTienVnd(lThangNay.doanhThu),
          badgePhu: `TB ${dinhDangTrucTien(tbDonThang)}/đơn`,
          hienTai: lThangNay.doanhThu,
          truoc: lThangTruoc.doanhThu,
          nhanTruoc: 'tháng trước',
          chanTrai: `Tổng đơn tháng: <strong>${esc(dinhDangSo(lThangNay.soDon))}</strong>`,
          chanPhai: `Tháng trước: <strong>${esc(dinhDangTienVnd(lThangTruoc.doanhThu))}</strong>`
        }),
        taoTheHero({
          tone: 'profit',
          icon: 'fa-chart-line',
          tieuDe: 'Lợi nhuận tạm tính tháng này',
          giaTriChinh: dinhDangTienVnd(lThangNay.loiNhuan),
          am: Number(lThangNay.loiNhuan || 0) < 0,
          badgePhu: `Biên LN ${dinhDangPhanTram(bienLnThang, 1)}`,
          hienTai: lThangNay.loiNhuan,
          truoc: lThangTruoc.loiNhuan,
          nhanTruoc: 'tháng trước',
          chanTrai: `Thực đóng NCC: <strong>${esc(dinhDangTienVnd(lThangNay.chiPhi))}</strong>`,
          chanPhai: `Biên kỳ trước: <strong>${esc(dinhDangPhanTram(tinhTyLe(lThangTruoc.loiNhuan, lThangTruoc.doanhThu), 1))}</strong>`,
          tienDo: Math.max(0, bienLnThang)
        }),
        taoTheHero({
          tone: 'collected',
          icon: 'fa-wallet',
          tieuDe: 'Tiền đã thu tháng này',
          giaTriChinh: dinhDangTienVnd(lThangNay.daThu),
          badgePhu: `Đạt ${dinhDangPhanTram(tyLeThuThang, 1)}`,
          hienTai: lThangNay.daThu,
          truoc: lThangTruoc.daThu,
          nhanTruoc: 'tháng trước',
          chanTrai: `Công nợ còn lại: <strong>${esc(dinhDangTienVnd(lThangNay.congNo))}</strong>`,
          chanPhai: `Tháng trước: <strong>${esc(dinhDangTienVnd(lThangTruoc.daThu))}</strong>`,
          tienDo: tyLeThuThang
        })
      ].join('');

      const miniLoiNhuan = [
        taoTheMini({ tone: 'orders', icon: 'fa-file-invoice', tieuDe: 'Tổng đơn hàng tháng này', hienTai: lThangNay.soDon, truoc: lThangTruoc.soDon, nhanTruoc: 'tháng trước', laTien: false, phuDe: `Kích hoạt ${dinhDangSo(lThangNay.soDonKichHoat)}` }),
        taoTheMini({ tone: 'cost', icon: 'fa-building-columns', tieuDe: 'Thực đóng công ty (NCC)', hienTai: lThangNay.chiPhi, truoc: lThangTruoc.chiPhi, nhanTruoc: 'tháng trước', nghich: true, phuDe: `Chiếm ${dinhDangPhanTram(tinhTyLe(lThangNay.chiPhi, lThangNay.doanhThu), 1)} DT` }),
        taoTheMini({ tone: 'debt', icon: 'fa-clock-rotate-left', tieuDe: 'Công nợ còn lại tháng này', hienTai: lThangNay.congNo, truoc: lThangTruoc.congNo, nhanTruoc: 'tháng trước', nghich: true }),
        taoTheMini({ tone: 'completed', icon: 'fa-circle-check', tieuDe: 'Đơn hoàn thành tháng này', hienTai: lThangNay.soDonHoanThanh, truoc: lThangTruoc.soDonHoanThanh, nhanTruoc: 'tháng trước', laTien: false, phuDe: `Đạt ${dinhDangPhanTram(tinhTyLe(lThangNay.soDonHoanThanh, lThangNay.soDon), 1)}` })
      ].join('');

      htmlLoiNhuan = `
        <div class="db-hero-grid">${heroLoiNhuan}</div>
        <div class="db-mini-grid">${miniLoiNhuan}</div>
        <div class="db-charts-grid">
          <article class="db-chart-card is-wide">
            <div class="db-chart-head">
              <div>
                <h3 class="db-chart-title"><i class="fa-solid fa-chart-area"></i> Hiệu quả kinh doanh 12 tháng gần nhất</h3>
                <p class="db-chart-sub">Theo dõi tăng trưởng doanh thu, chi phí NCC và lợi nhuận theo từng tháng.</p>
              </div>
              <div class="db-chart-tools">
                <div class="db-chart-pills">
                  <span class="db-summary-chip">Tổng DT 12T: <strong>${esc(dinhDangTrucTien(tongDt12))}</strong></span>
                  <span class="db-summary-chip">Tổng LN 12T: <strong>${esc(dinhDangTrucTien(tongLn12))}</strong></span>
                  <span class="db-summary-chip">Biên LN TB: <strong>${esc(dinhDangPhanTram(bienLn12, 1))}</strong></span>
                </div>
                <div class="db-seg-switch" role="group" aria-label="Chế độ biểu đồ 12 tháng">
                  <button type="button" class="db-seg-btn ${cheDoBieuDoThang12 === 'taichinh' ? 'is-active' : ''}" data-db-mode-12m="taichinh">Tài chính</button>
                  <button type="button" class="db-seg-btn ${cheDoBieuDoThang12 === 'hieusuat' ? 'is-active' : ''}" data-db-mode-12m="hieusuat">Đơn &amp; Biên LN</button>
                </div>
              </div>
            </div>
            <div class="db-chart-body db-chart-body--tall"><canvas id="dashboardChartThang12"></canvas></div>
          </article>

          <article class="db-chart-card">
            <div class="db-chart-head">
              <div>
                <h3 class="db-chart-title"><i class="fa-solid fa-scale-balanced"></i> So sánh tháng này với tháng trước</h3>
                <p class="db-chart-sub">Đối chiếu toàn diện các chỉ số tài chính trọng yếu giữa hai kỳ.</p>
              </div>
            </div>
            <div class="db-chart-body"><canvas id="dashboardChartThang"></canvas></div>
          </article>

          <article class="db-chart-card">
            <div class="db-chart-head">
              <div>
                <h3 class="db-chart-title"><i class="fa-solid fa-chart-pie"></i> Cơ cấu tài chính &amp; dòng tiền</h3>
                <p class="db-chart-sub">Phân bổ chi phí/lợi nhuận và tỷ lệ thu hồi công nợ tháng này.</p>
              </div>
              <div class="db-seg-switch" role="group" aria-label="Chế độ biểu đồ cơ cấu">
                <button type="button" class="db-seg-btn ${cheDoBieuDoDongTien === 'loinhuan' ? 'is-active' : ''}" data-db-mode-flow="loinhuan">LN / Chi phí</button>
                <button type="button" class="db-seg-btn ${cheDoBieuDoDongTien === 'dongtien' ? 'is-active' : ''}" data-db-mode-flow="dongtien">Thu / Công nợ</button>
              </div>
            </div>
            ${dongTienMacDinh.tong > 0 ? `
              <div class="db-donut-layout">
                <div class="db-donut-stage">
                  <canvas id="dashboardChartDongTien"></canvas>
                  <div class="db-donut-center">
                    <strong id="dashboardDongTienCenterVal">${esc(dongTienMacDinh.giaTriTam)}</strong>
                    <span id="dashboardDongTienCenterLbl">${esc(dongTienMacDinh.nhanTam)}</span>
                  </div>
                </div>
                <div class="db-donut-legend" id="dashboardDongTienLegend">
                  ${taoHtmlDonutLegend(dongTienMacDinh.mucList, dongTienMacDinh.tong, dinhDangTienVnd)}
                </div>
              </div>
            ` : '<div class="db-empty"><i class="fa-regular fa-chart-bar"></i><span>Chưa có số liệu tài chính trong tháng này.</span></div>'}
          </article>
        </div>
      `;
    }

    const thoiGianCapNhat = data.capNhatLuc
      ? new Date(data.capNhatLuc).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
      : new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    const laTabLoiNhuan = tabPhuDangMo === 'loinhuan';
    const tieuDeThang = `${ngayHienTai.getMonth() + 1}/${ngayHienTai.getFullYear()}`;
    const metaTabs = {
      hoatdong: {
        title: `Toàn cảnh hoạt động hôm nay & tháng ${tieuDeThang}`,
        sub: 'Số liệu nổi bật trong ngày đối chiếu với hôm qua và nhịp độ lũy kế toàn tháng.',
        scopeIcon: 'fa-shield-halved',
        scopeText: 'Theo phạm vi quyền xem đơn hàng'
      },
      loinhuan: {
        title: `Phân tích lợi nhuận & dòng tiền tháng ${tieuDeThang}`,
        sub: 'Lợi nhuận tạm tính = Doanh thu - Thực đóng công ty (chi phí NCC); đối chiếu theo tháng & chuỗi 12 tháng.',
        scopeIcon: 'fa-lock-open',
        scopeText: 'Dữ liệu tài chính quản trị'
      }
    };
    const metaHienTai = laTabLoiNhuan ? metaTabs.loinhuan : metaTabs.hoatdong;

    return `
      <div class="db-page">
        <header class="db-hero-header ${laTabLoiNhuan ? 'is-profit-mode' : ''}" id="dbHeroHeader">
          <div class="db-hero-header-main">
            <div class="db-hero-brand">
              <div class="db-hero-kicker-row">
                <span class="db-hero-kicker"><span class="db-live-dot" aria-hidden="true"></span> Trung tâm điều hành · DATAGS</span>
                <span class="db-hero-scope" id="dbHeroScope"><i class="fa-solid ${metaHienTai.scopeIcon}"></i><span>${esc(metaHienTai.scopeText)}</span></span>
              </div>
              <h2 class="db-hero-title" id="dbHeroTitle">${esc(metaHienTai.title)}</h2>
              <p class="db-hero-sub" id="dbHeroSub">${esc(metaHienTai.sub)}</p>
            </div>

            <div class="db-hero-controls">
              <div class="db-tabs" role="tablist" aria-label="Dashboard">
                <button type="button" role="tab" id="dashboardTabHoatDong" class="db-tab-btn" aria-selected="${!laTabLoiNhuan}" data-dashboard-tab="hoatdong">
                  <i class="fa-solid fa-calendar-day"></i><span>Hoạt động hàng ngày</span>
                </button>
                <button type="button" role="tab" id="dashboardTabLoiNhuan" class="db-tab-btn" aria-selected="${laTabLoiNhuan}" data-dashboard-tab="loinhuan">
                  <i class="fa-solid fa-chart-line"></i><span>Lợi nhuận hàng tháng</span>
                </button>
              </div>
              <div class="db-meta-actions">
                <span class="db-meta-pill"><i class="fa-regular fa-calendar"></i> Hôm nay: <strong>${esc(ngayHienTai.toLocaleDateString('vi-VN'))}</strong></span>
                <span class="db-meta-pill"><i class="fa-regular fa-clock"></i> Cập nhật: <strong>${esc(thoiGianCapNhat)}</strong></span>
                <button type="button" class="db-refresh-btn" id="btnDashboardRefresh" title="Làm mới số liệu Dashboard">
                  <i class="fa-solid fa-arrows-rotate"></i><span>Làm mới</span>
                </button>
              </div>
            </div>
          </div>

          <div class="db-hero-pulse" id="dbPulseHoatDong" ${laTabLoiNhuan ? 'hidden' : ''}>
            <div class="db-pulse-item">
              <span class="db-pulse-label">Lũy kế DT tháng</span>
              <div class="db-pulse-row">
                <strong>${esc(dinhDangTienVnd(thangNay.doanhThu))}</strong>
                <span class="db-pulse-delta ${bienDongDtThang.lop}">${esc(bienDongDtThang.nhan)}</span>
              </div>
              <span class="db-pulse-sub">Tháng trước: ${esc(dinhDangTrucTien(thangTruoc.doanhThu))}</span>
            </div>
            <div class="db-pulse-item">
              <span class="db-pulse-label">Tổng đơn tháng</span>
              <div class="db-pulse-row">
                <strong>${esc(dinhDangSo(thangNay.soDon))} đơn</strong>
                <span class="db-pulse-delta ${bienDongDonThang.lop}">${esc(bienDongDonThang.nhan)}</span>
              </div>
              <span class="db-pulse-sub">Tháng trước: ${esc(dinhDangSo(thangTruoc.soDon))} đơn</span>
            </div>
            <div class="db-pulse-item">
              <span class="db-pulse-label">TB doanh thu / ngày</span>
              <div class="db-pulse-row">
                <strong>${esc(dinhDangTienVnd(tbNgay))}</strong>
              </div>
              <span class="db-pulse-sub">${esc(dinhDangSo(soNgayDaQua))} ngày phát sinh</span>
            </div>
            <div class="db-pulse-item">
              <span class="db-pulse-label">Ngày cao nhất</span>
              <div class="db-pulse-row">
                <strong>${esc(nhanNgayCaoNhat)}</strong>
              </div>
              <span class="db-pulse-sub">${ngayCaoNhat.ngay ? esc(dinhDangTrucTien(ngayCaoNhat.doanhThu)) : 'Chưa có dữ liệu'}</span>
            </div>
          </div>

          ${pulseLoiNhuanData ? `
            <div class="db-hero-pulse" id="dbPulseLoiNhuan" ${laTabLoiNhuan ? '' : 'hidden'}>
              <div class="db-pulse-item">
                <span class="db-pulse-label">Tổng DT 12 tháng</span>
                <div class="db-pulse-row">
                  <strong>${esc(dinhDangTrucTien(pulseLoiNhuanData.tongDt12))}</strong>
                </div>
                <span class="db-pulse-sub">${esc(dinhDangSo(pulseLoiNhuanData.soThang))} tháng gần nhất</span>
              </div>
              <div class="db-pulse-item">
                <span class="db-pulse-label">Tổng LN 12 tháng</span>
                <div class="db-pulse-row">
                  <strong>${esc(dinhDangTrucTien(pulseLoiNhuanData.tongLn12))}</strong>
                </div>
                <span class="db-pulse-sub">Lợi nhuận lũy kế</span>
              </div>
              <div class="db-pulse-item">
                <span class="db-pulse-label">Biên LN TB 12T</span>
                <div class="db-pulse-row">
                  <strong>${esc(dinhDangPhanTram(pulseLoiNhuanData.bienLn12, 1))}</strong>
                </div>
                <span class="db-pulse-sub">Hiệu suất biên lợi nhuận</span>
              </div>
              <div class="db-pulse-item">
                <span class="db-pulse-label">Tỷ lệ thu hồi tháng</span>
                <div class="db-pulse-row">
                  <strong>${esc(dinhDangPhanTram(pulseLoiNhuanData.tyLeThuThang, 1))}</strong>
                </div>
                <span class="db-pulse-sub">Đã thu / Tổng phải thu</span>
              </div>
            </div>
          ` : ''}
        </header>

        <section class="db-panel" id="dashboardPanelHoatDong" role="tabpanel" aria-labelledby="dashboardTabHoatDong" ${laTabLoiNhuan ? 'hidden' : ''}>
          <div class="db-hero-grid ${coTaiChinh ? '' : 'db-hero-grid--2'}">${heroHoatDong}</div>
          <div class="db-mini-grid">${miniHoatDong}</div>

          <div class="db-charts-grid">
            <article class="db-chart-card is-wide">
              <div class="db-chart-head">
                <div>
                  <h3 class="db-chart-title"><i class="fa-solid fa-chart-column"></i> Diễn biến theo ngày trong tháng ${ngayHienTai.getMonth() + 1}/${ngayHienTai.getFullYear()}</h3>
                  <p class="db-chart-sub">Kết hợp sản lượng đơn hàng và doanh thu${coTaiChinh ? ' / lợi nhuận' : ''} từng ngày.</p>
                </div>
                <div class="db-chart-tools">
                  <div class="db-chart-pills">
                    <span class="db-summary-chip">Tổng tháng: <strong>${esc(dinhDangTrucTien(tongDtThang))}</strong></span>
                    <span class="db-summary-chip">TB/ngày: <strong>${esc(dinhDangTrucTien(tbNgay))}</strong></span>
                    <span class="db-summary-chip">Cao nhất: <strong>${ngayCaoNhat.ngay ? `Ngày ${esc(ngayCaoNhat.ngay.slice(8, 10))} (${esc(dinhDangTrucTien(ngayCaoNhat.doanhThu))})` : '--'}</strong></span>
                  </div>
                  <div class="db-seg-switch" role="group" aria-label="Chế độ biểu đồ theo ngày">
                    <button type="button" class="db-seg-btn ${cheDoBieuDoNgay === 'tatca' ? 'is-active' : ''}" data-db-mode-daily="tatca">Tất cả</button>
                    <button type="button" class="db-seg-btn ${cheDoBieuDoNgay === 'taichinh' ? 'is-active' : ''}" data-db-mode-daily="taichinh">${coTaiChinh ? 'DT &amp; LN' : 'Doanh thu'}</button>
                    <button type="button" class="db-seg-btn ${cheDoBieuDoNgay === 'donhang' ? 'is-active' : ''}" data-db-mode-daily="donhang">Số đơn</button>
                  </div>
                </div>
              </div>
              <div class="db-chart-body db-chart-body--tall"><canvas id="dashboardChartTheoNgay"></canvas></div>
            </article>

            <article class="db-chart-card">
              <div class="db-chart-head">
                <div>
                  <h3 class="db-chart-title"><i class="fa-solid fa-code-compare"></i> So sánh hôm nay với hôm qua</h3>
                  <p class="db-chart-sub">Đánh giá nhanh độ lệch hiệu suất trong ngày.</p>
                </div>
              </div>
              <div class="db-chart-body"><canvas id="dashboardChartHomNay"></canvas></div>
            </article>

            <article class="db-chart-card">
              <div class="db-chart-head">
                <div>
                  <h3 class="db-chart-title"><i class="fa-solid fa-circle-half-stroke"></i> Cơ cấu trạng thái đơn hàng tháng này</h3>
                  <p class="db-chart-sub">Phân bổ tiến độ xử lý trên toàn bộ đơn phát sinh trong tháng.</p>
                </div>
              </div>
              ${tongTrangThai > 0 ? `
                <div class="db-donut-layout">
                  <div class="db-donut-stage">
                    <canvas id="dashboardChartTrangThai"></canvas>
                    <div class="db-donut-center">
                      <strong>${esc(dinhDangSo(tongTrangThai))}</strong>
                      <span>Tổng đơn tháng</span>
                    </div>
                  </div>
                  <div class="db-donut-legend">${taoHtmlDonutLegend(mucTrangThai, tongTrangThai, v => `${dinhDangSo(v)} đơn`)}</div>
                </div>
              ` : '<div class="db-empty"><i class="fa-regular fa-folder-open"></i><span>Chưa có đơn hàng phát sinh trong tháng này.</span></div>'}
            </article>

            <article class="db-chart-card is-wide">
              <div class="db-chart-head">
                <div>
                  <h3 class="db-chart-title"><i class="fa-solid fa-ranking-star"></i> Top Nhà cung cấp theo doanh thu tháng này</h3>
                  <p class="db-chart-sub">Tỷ trọng doanh thu từng nhà cung cấp (tính đầy đủ cả đơn nhiều sản phẩm).</p>
                </div>
                <div class="db-chart-pills">
                  <span class="db-summary-chip">Tổng NCC: <strong>${esc(dinhDangSo(nccList.length))}</strong></span>
                </div>
              </div>
              ${nccList.length > 0
                ? '<div class="db-chart-body"><canvas id="dashboardChartNcc"></canvas></div>'
                : '<div class="db-empty"><i class="fa-regular fa-building"></i><span>Chưa ghi nhận doanh thu theo nhà cung cấp trong tháng này.</span></div>'}
            </article>
          </div>
        </section>

        <section class="db-panel" id="dashboardPanelLoiNhuan" role="tabpanel" aria-labelledby="dashboardTabLoiNhuan" ${laTabLoiNhuan ? '' : 'hidden'}>
          ${htmlLoiNhuan}
        </section>
      </div>
    `;
  }

  function ganSuKienDashboard(container, yeuCauId) {
    container.querySelectorAll('[data-dashboard-tab]').forEach(nut => {
      nut.addEventListener('click', async () => {
        const chonTab = nut.dataset.dashboardTab === 'loinhuan' ? 'loinhuan' : 'hoatdong';
        if (tabPhuDangMo === chonTab) return;
        tabPhuDangMo = chonTab;
        const laLoiNhuan = chonTab === 'loinhuan';
        const panelHoatDong = document.getElementById('dashboardPanelHoatDong');
        const panelLoiNhuan = document.getElementById('dashboardPanelLoiNhuan');
        if (panelHoatDong) panelHoatDong.hidden = laLoiNhuan;
        if (panelLoiNhuan) panelLoiNhuan.hidden = !laLoiNhuan;

        const heroHeader = document.getElementById('dbHeroHeader');
        const heroTitle = document.getElementById('dbHeroTitle');
        const heroSub = document.getElementById('dbHeroSub');
        const heroScope = document.getElementById('dbHeroScope');
        const pulseHoatDong = document.getElementById('dbPulseHoatDong');
        const pulseLoiNhuan = document.getElementById('dbPulseLoiNhuan');
        const now = new Date();
        const tieuDeThang = `${now.getMonth() + 1}/${now.getFullYear()}`;
        if (heroHeader) heroHeader.classList.toggle('is-profit-mode', laLoiNhuan);
        if (heroTitle) {
          heroTitle.textContent = laLoiNhuan
            ? `Phân tích lợi nhuận & dòng tiền tháng ${tieuDeThang}`
            : `Toàn cảnh hoạt động hôm nay & tháng ${tieuDeThang}`;
        }
        if (heroSub) {
          heroSub.textContent = laLoiNhuan
            ? 'Lợi nhuận tạm tính = Doanh thu - Thực đóng công ty (chi phí NCC); đối chiếu theo tháng & chuỗi 12 tháng.'
            : 'Số liệu nổi bật trong ngày đối chiếu với hôm qua và nhịp độ lũy kế toàn tháng.';
        }
        if (heroScope) {
          heroScope.innerHTML = laLoiNhuan
            ? '<i class="fa-solid fa-lock-open"></i><span>Dữ liệu tài chính quản trị</span>'
            : '<i class="fa-solid fa-shield-halved"></i><span>Theo phạm vi quyền xem đơn hàng</span>';
        }
        if (pulseHoatDong) pulseHoatDong.hidden = laLoiNhuan;
        if (pulseLoiNhuan) pulseLoiNhuan.hidden = !laLoiNhuan;

        container.querySelectorAll('[data-dashboard-tab]').forEach(n => {
          n.setAttribute('aria-selected', String(n === nut));
        });
        await veBieuDoTheoTabHienTai(yeuCauId);
      });
    });

    const btnRefresh = document.getElementById('btnDashboardRefresh');
    if (btnRefresh) {
      btnRefresh.addEventListener('click', () => {
        const navId = typeof tabNavigationId !== 'undefined' ? tabNavigationId : 0;
        renderDashboard(navId, { forceRefresh: true });
      });
    }

    container.querySelectorAll('[data-db-mode-daily]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cheDo = btn.dataset.dbModeDaily || 'tatca';
        if (cheDoBieuDoNgay === cheDo) return;
        cheDoBieuDoNgay = cheDo;
        container.querySelectorAll('[data-db-mode-daily]').forEach(b => b.classList.toggle('is-active', b === btn));
        const theoNgay = Array.isArray(duLieuDashboardGanNhat?.theoNgay) ? duLieuDashboardGanNhat.theoNgay : [];
        const coTaiChinh = duLieuDashboardGanNhat?.hoatDongNgay?.homNay?.loiNhuan !== undefined;
        await veBieuDoAnToan('dashboardChartTheoNgay', (ctx, m) => dungCauHinhTheoNgay(ctx, m, theoNgay, coTaiChinh), yeuCauId);
      });
    });

    container.querySelectorAll('[data-db-mode-12m]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cheDo = btn.dataset.dbMode12m || 'taichinh';
        if (cheDoBieuDoThang12 === cheDo) return;
        cheDoBieuDoThang12 = cheDo;
        container.querySelectorAll('[data-db-mode-12m]').forEach(b => b.classList.toggle('is-active', b === btn));
        const theoThang = Array.isArray(duLieuDashboardGanNhat?.loiNhuanThang?.theoThang) ? duLieuDashboardGanNhat.loiNhuanThang.theoThang : [];
        await veBieuDoAnToan('dashboardChartThang12', (ctx, m) => dungCauHinh12Thang(ctx, m, theoThang), yeuCauId);
      });
    });

    container.querySelectorAll('[data-db-mode-flow]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const cheDo = btn.dataset.dbModeFlow || 'loinhuan';
        if (cheDoBieuDoDongTien === cheDo) return;
        cheDoBieuDoDongTien = cheDo;
        container.querySelectorAll('[data-db-mode-flow]').forEach(b => b.classList.toggle('is-active', b === btn));
        const thangNay = duLieuDashboardGanNhat?.loiNhuanThang?.thangNay || {};
        const mau = layBangMauTheme();
        const dongTien = layDuLieuDonutDongTien(thangNay, mau);
        const legendEl = document.getElementById('dashboardDongTienLegend');
        const centerValEl = document.getElementById('dashboardDongTienCenterVal');
        const centerLblEl = document.getElementById('dashboardDongTienCenterLbl');
        if (centerValEl) centerValEl.textContent = dongTien.giaTriTam;
        if (centerLblEl) centerLblEl.textContent = dongTien.nhanTam;
        if (legendEl) legendEl.innerHTML = taoHtmlDonutLegend(dongTien.mucList, dongTien.tong, dinhDangTienVnd);
        if (dongTien.tong > 0) {
          await veBieuDoAnToan('dashboardChartDongTien', (_, m) => dungCauHinhDonut(m, dongTien.mucList, dinhDangTienVnd), yeuCauId);
        } else {
          huyBieuDoTheoId('dashboardChartDongTien');
        }
      });
    });
  }

  async function renderDashboard(navigationId, options = {}) {
    const requestId = ++yeuCauDashboardNoiBo;
    const container = document.getElementById('mainContainerBox');
    if (!container) return;
    container.classList.add('dashboard-page-active');
    dangKyThemeObserver();

    const btnRefresh = document.getElementById('btnDashboardRefresh');
    if (options.forceRefresh && btnRefresh) {
      btnRefresh.disabled = true;
      btnRefresh.classList.add('is-loading');
    } else if (!duLieuDashboardGanNhat) {
      huyBieuDoDashboard();
      container.innerHTML = taoHtmlSkeleton();
    }

    try {
      const apiBase = typeof API_URL !== 'undefined' ? API_URL : '/api/orders';
      const response = await fetch(`${apiBase}/dashboard`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Không thể tải Dashboard');
      }
      const navHienTai = typeof tabNavigationId !== 'undefined' ? tabNavigationId : navigationId;
      const tabHienTai = typeof currentTab !== 'undefined' ? currentTab : 'dashboard';
      if (requestId !== yeuCauDashboardNoiBo || navigationId !== navHienTai || tabHienTai !== 'dashboard') {
        return;
      }

      duLieuDashboardGanNhat = result.data || {};
      huyBieuDoDashboard();
      container.innerHTML = taoGiaoDienDashboard(duLieuDashboardGanNhat);
      ganSuKienDashboard(container, requestId);
      await veBieuDoTheoTabHienTai(requestId);
    } catch (error) {
      const navHienTai = typeof tabNavigationId !== 'undefined' ? tabNavigationId : navigationId;
      const tabHienTai = typeof currentTab !== 'undefined' ? currentTab : 'dashboard';
      if (requestId !== yeuCauDashboardNoiBo || navigationId !== navHienTai || tabHienTai !== 'dashboard') {
        return;
      }
      console.error('Lỗi tải Dashboard:', error);
      const esc = layEscapeHtml();
      if (!duLieuDashboardGanNhat || !options.forceRefresh) {
        container.innerHTML = `<div class="loading-state error-state">${esc(error.message || 'Không thể tải Dashboard')}</div>`;
      } else {
        const btn = document.getElementById('btnDashboardRefresh');
        if (btn) {
          btn.disabled = false;
          btn.classList.remove('is-loading');
        }
      }
      if (typeof showAppToast === 'function') {
        showAppToast(error.message || 'Không thể tải Dashboard', 'Lỗi Dashboard');
      }
    }
  }

  const DashboardHelpers = {
    dinhDangSo,
    dinhDangTienVnd,
    dinhDangTrucTien,
    tinhTyLe,
    dinhDangPhanTram,
    tinhPhanTramThayDoi
  };

  if (rootScope) {
    rootScope.renderDashboard = renderDashboard;
    rootScope.huyBieuDoDashboard = huyBieuDoDashboard;
    rootScope.DashboardHelpers = DashboardHelpers;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { DashboardHelpers };
  }
})(typeof window !== 'undefined' ? window : globalThis);
