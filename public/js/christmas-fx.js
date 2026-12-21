(function () {
  const STORAGE_KEY = 'gs_xmas_fx';

  let lightsBar = null;
  let santaFlyer = null;
  let loginCanvas = null;
  let loginCtx = null;
  let loginParticles = [];
  let loginRafId = 0;
  let enabled = true;
  let onLogin = false;

  function loadEnabled() {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch (_) {
      return true;
    }
  }

  function saveEnabled(val) {
    try {
      localStorage.setItem(STORAGE_KEY, val ? 'on' : 'off');
    } catch (_) {}
  }

  function isLoginVisible() {
    const el = document.getElementById('loginScreen');
    return Boolean(el && !el.classList.contains('hidden') && window.getComputedStyle(el).display !== 'none');
  }

  function createLights() {
    if (!lightsBar) {
      lightsBar = document.createElement('div');
      lightsBar.id = 'xmasLightsBar';
      lightsBar.setAttribute('aria-hidden', 'true');
      document.body.appendChild(lightsBar);
    }
    const w = Math.max(window.innerWidth, 640);
    const segments = Math.max(6, Math.min(18, Math.round(w / 120)));
    const segW = w / segments;
    let wirePath = 'M0 2';
    const dots = [];
    const palette = ['#fde047', '#fca5a5', '#86efac', '#fef3c7', '#fdba74'];

    for (let i = 0; i < segments; i++) {
      const x1 = i * segW;
      const xm = x1 + segW / 2;
      const x2 = x1 + segW;
      wirePath += ` Q ${xm.toFixed(1)} 16 ${x2.toFixed(1)} 2`;
      const p1x = x1 + segW * 0.25;
      const p2x = xm;
      const p3x = x1 + segW * 0.75;
      [
        { x: p1x, y: 7.5, idx: i * 3 },
        { x: p2x, y: 10, idx: i * 3 + 1 },
        { x: p3x, y: 7.5, idx: i * 3 + 2 }
      ].forEach(pt => {
        const color = palette[pt.idx % palette.length];
        const delayCls = ['', ' d2', ' d3', ' d4'][pt.idx % 4];
        dots.push(
          `<g class="xmas-fairy-dot${delayCls}">` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5.2" fill="${color}" fill-opacity="0.24"/>` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2.2" fill="${color}"/>` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="0.8" fill="#fffbeb" fill-opacity="0.88"/>` +
          `</g>`
        );
      });
    }

    lightsBar.innerHTML = `
      <svg viewBox="0 0 ${w} 24" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path d="${wirePath}" stroke="rgba(217, 119, 6, 0.35)" stroke-width="1.2" fill="none"/>
        ${dots.join('')}
      </svg>
    `;
  }

  function createSantaFlyer() {
    if (santaFlyer) return;
    santaFlyer = document.createElement('div');
    santaFlyer.id = 'xmasSantaFlyer';
    santaFlyer.setAttribute('aria-hidden', 'true');
    santaFlyer.innerHTML = '<img src="public/img/xmas-santa-gold.png" alt="" loading="lazy">';
    document.body.appendChild(santaFlyer);
  }

  function decorateSidebar() {
    const footer = document.querySelector('.sidebar-footer');
    if (footer && !footer.querySelector('.xmas-sidebar-ribbon')) {
      footer.insertAdjacentHTML(
        'beforeend',
        '<div class="xmas-sidebar-ribbon" aria-hidden="true"><span aria-hidden="true">🎄</span><span>Merry Christmas</span></div>'
      );
    }
  }

  function decorateLoginCard() {
    const panel = document.querySelector('#loginScreen .lg-form-panel');
    if (!panel) return;
    if (!panel.querySelector('.xmas-login-shimmer')) {
      panel.insertAdjacentHTML('afterbegin', '<div class="xmas-login-shimmer" aria-hidden="true"></div>');
    }
    const brand = panel.querySelector('.lg-brand');
    if (brand && !panel.querySelector('.xmas-login-badge')) {
      brand.insertAdjacentHTML(
        'afterend',
        '<div class="xmas-login-badge" aria-hidden="true"><span aria-hidden="true">🎄</span><span>Merry Christmas 2026</span></div>'
      );
    }
    if (!panel.querySelector('.xmas-login-footer')) {
      panel.insertAdjacentHTML(
        'beforeend',
        '<div class="xmas-login-footer" aria-hidden="true"><span>✨ GoldenSign · Chúc Mùa Giáng Sinh An Lành &amp; Hạnh Phúc ✨</span></div>'
      );
    }
    const visual = document.getElementById('lgVisual');
    if (visual && !visual.querySelector('.xmas-login-hero')) {
      visual.insertAdjacentHTML(
        'beforeend',
        '<div class="lg-hero xmas-login-hero">' +
          '<div class="lg-hero-kicker xmas-hero-kicker"><span aria-hidden="true">🎄</span> <span>MÙA GIÁNG SINH 2026 · GOLDENSIGN</span></div>' +
          '<h2 class="lg-hero-title xmas-hero-title">Giáng Sinh Ấm Áp<br><span>&amp; Rộn Ràng Niềm Vui</span></h2>' +
          '<p class="lg-hero-intro xmas-hero-intro">Chúc đại gia đình GoldenSign một mùa Giáng Sinh tràn ngập tiếng cười, ấm áp yêu thương và bứt phá rực rỡ trong năm mới.</p>' +
          '<div class="xmas-hero-sign">🎄 Merry Christmas &amp; Happy New Year 2027 ✨</div>' +
        '</div>'
      );
    }
  }

  /* Canvas bokeh vàng champagne dịu, tuyết kem & sao vàng nhỏ CHỈ chạy trên màn hình Đăng nhập */
  function initLoginParticles() {
    const bokehColors = [
      '254, 243, 199',
      '253, 230, 138'
    ];
    loginParticles = Array.from({ length: 40 }, (_, i) => {
      const kind = i < 10 ? 'bokeh' : (i < 34 ? 'snow' : 'star');
      return {
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: kind === 'bokeh'
          ? (12 + Math.random() * 20)
          : (kind === 'snow' ? (1.1 + Math.random() * 2.1) : (1.8 + Math.random() * 2)),
        vy: kind === 'bokeh'
          ? (0.08 + Math.random() * 0.16)
          : (kind === 'snow' ? (0.24 + Math.random() * 0.44) : (0.03 + Math.random() * 0.1)),
        vx: (Math.random() - 0.5) * 0.24,
        phase: Math.random() * Math.PI * 2,
        alpha: kind === 'bokeh'
          ? (0.06 + Math.random() * 0.08)
          : (kind === 'snow' ? (0.34 + Math.random() * 0.4) : (0.38 + Math.random() * 0.36)),
        color: bokehColors[i % bokehColors.length],
        kind
      };
    });
  }

  function resizeLoginCanvas() {
    if (!loginCanvas) return;
    loginCanvas.width = window.innerWidth;
    loginCanvas.height = window.innerHeight;
  }

  function tickLoginCanvas() {
    if (!enabled || !onLogin || document.hidden || !loginCtx || !loginCanvas) {
      loginRafId = 0;
      return;
    }
    loginCtx.clearRect(0, 0, loginCanvas.width, loginCanvas.height);
    for (let i = 0; i < loginParticles.length; i++) {
      const p = loginParticles[i];
      p.phase += 0.012;
      p.x += p.vx + Math.sin(p.phase) * 0.22;
      p.y += p.vy;
      if (p.y > loginCanvas.height + 24) {
        p.y = -20;
        p.x = Math.random() * loginCanvas.width;
      }
      if (p.x < -24) p.x = loginCanvas.width + 24;
      if (p.x > loginCanvas.width + 24) p.x = -24;

      if (p.kind === 'bokeh') {
        const g = loginCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(${p.color}, ${p.alpha})`);
        g.addColorStop(1, `rgba(${p.color}, 0)`);
        loginCtx.fillStyle = g;
        loginCtx.beginPath();
        loginCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        loginCtx.fill();
      } else if (p.kind === 'star') {
        const pulse = 0.45 + 0.55 * Math.abs(Math.sin(p.phase * 1.8));
        const len = p.r * (0.9 + pulse * 0.6);
        loginCtx.save();
        loginCtx.translate(p.x, p.y);
        loginCtx.strokeStyle = `rgba(254, 243, 199, ${p.alpha * pulse})`;
        loginCtx.lineWidth = 1.25;
        loginCtx.lineCap = 'round';
        loginCtx.beginPath();
        loginCtx.moveTo(-len, 0);
        loginCtx.lineTo(len, 0);
        loginCtx.moveTo(0, -len);
        loginCtx.lineTo(0, len);
        loginCtx.stroke();
        loginCtx.fillStyle = `rgba(254, 240, 138, ${p.alpha * pulse})`;
        loginCtx.beginPath();
        loginCtx.arc(0, 0, 1.3, 0, Math.PI * 2);
        loginCtx.fill();
        loginCtx.restore();
      } else {
        loginCtx.fillStyle = `rgba(255, 251, 235, ${p.alpha})`;
        loginCtx.beginPath();
        loginCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        loginCtx.fill();
      }
    }
    loginRafId = window.requestAnimationFrame(tickLoginCanvas);
  }

  function syncLoginCanvas() {
    const shouldRun = enabled && onLogin && !document.hidden && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!shouldRun) {
      if (loginRafId) {
        window.cancelAnimationFrame(loginRafId);
        loginRafId = 0;
      }
      if (loginCtx && loginCanvas) loginCtx.clearRect(0, 0, loginCanvas.width, loginCanvas.height);
      return;
    }
    if (!loginCanvas) {
      loginCanvas = document.createElement('canvas');
      loginCanvas.id = 'xmasLoginCanvas';
      loginCanvas.setAttribute('aria-hidden', 'true');
      document.body.appendChild(loginCanvas);
      loginCtx = loginCanvas.getContext('2d');
      resizeLoginCanvas();
      initLoginParticles();
    }
    if (!loginRafId) loginRafId = window.requestAnimationFrame(tickLoginCanvas);
  }

  function syncLoginVisibility() {
    onLogin = isLoginVisible();
    document.body.classList.toggle('xmas-on-login', onLogin);
    syncLoginCanvas();
  }

  function syncToggleButtons() {
    document.querySelectorAll('.xmas-toggle-btn').forEach(btn => {
      btn.setAttribute('aria-pressed', String(enabled));
      btn.title = enabled ? 'Tắt hiệu ứng Giáng Sinh' : 'Bật hiệu ứng Giáng Sinh';
      btn.innerHTML = `<span aria-hidden="true">🎄</span><span>${enabled ? 'Noel: Bật' : 'Noel: Tắt'}</span>`;
    });
  }

  function applyState() {
    document.body.classList.toggle('xmas-fx-off', !enabled);
    syncToggleButtons();
    syncLoginCanvas();
  }

  function toggleFx() {
    enabled = !enabled;
    saveEnabled(enabled);
    applyState();
  }

  function createToggleButtons() {
    const topNav = document.querySelector('.top-sidebar-nav');
    if (topNav && !document.getElementById('xmasToggleBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'xmasToggleBtn';
      btn.className = 'xmas-toggle-btn';
      btn.addEventListener('click', toggleFx);
      topNav.appendChild(btn);
    }
    if (!document.getElementById('xmasLoginToggleBtn')) {
      const loginBtn = document.createElement('button');
      loginBtn.type = 'button';
      loginBtn.id = 'xmasLoginToggleBtn';
      loginBtn.className = 'xmas-toggle-btn xmas-login-toggle';
      loginBtn.addEventListener('click', toggleFx);
      document.body.appendChild(loginBtn);
    }
    syncToggleButtons();
  }

  function init() {
    enabled = loadEnabled();
    createLights();
    createSantaFlyer();
    decorateSidebar();
    decorateLoginCard();
    createToggleButtons();
    syncLoginVisibility();
    applyState();

    const loginScreen = document.getElementById('loginScreen');
    if (loginScreen && typeof MutationObserver !== 'undefined') {
      const observer = new MutationObserver(syncLoginVisibility);
      observer.observe(loginScreen, { attributes: true, attributeFilter: ['class', 'style'] });
    }

    window.addEventListener('resize', () => {
      createLights();
      resizeLoginCanvas();
    });
    document.addEventListener('visibilitychange', syncLoginCanvas);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
