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
    const palette = ['#fef08a', '#fffbeb', '#fcd34d', '#e0f2fe'];

    for (let i = 0; i < segments; i++) {
      const x1 = i * segW;
      const xm = x1 + segW / 2;
      const x2 = x1 + segW;
      wirePath += ` Q ${xm.toFixed(1)} 14 ${x2.toFixed(1)} 2`;
      const p1x = x1 + segW * 0.25;
      const p2x = xm;
      const p3x = x1 + segW * 0.75;
      [
        { x: p1x, y: 6.5, idx: i * 3 },
        { x: p2x, y: 8.5, idx: i * 3 + 1 },
        { x: p3x, y: 6.5, idx: i * 3 + 2 }
      ].forEach(pt => {
        const color = palette[pt.idx % palette.length];
        const delayCls = ['', ' d2', ' d3', ' d4'][pt.idx % 4];
        dots.push(
          `<g class="xmas-fairy-dot${delayCls}">` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4.8" fill="${color}" fill-opacity="0.22"/>` +
          `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="2" fill="${color}"/>` +
          `</g>`
        );
      });
    }

    lightsBar.innerHTML = `
      <svg viewBox="0 0 ${w} 22" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <path d="${wirePath}" stroke="rgba(251, 191, 36, 0.28)" stroke-width="1" fill="none"/>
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
        '<div class="xmas-sidebar-ribbon" aria-hidden="true"><i class="fa-solid fa-snowflake"></i><span>Merry Christmas</span></div>'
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
        '<div class="xmas-login-badge" aria-hidden="true"><i class="fa-solid fa-sparkles"></i><span>Holiday Edition 2026</span></div>'
      );
    }
    if (!panel.querySelector('.xmas-login-footer')) {
      panel.insertAdjacentHTML(
        'beforeend',
        '<div class="xmas-login-footer" aria-hidden="true"><span>GoldenSign · Season\'s Greetings</span></div>'
      );
    }
    const visual = document.getElementById('lgVisual');
    if (visual && !visual.querySelector('.xmas-login-hero')) {
      visual.insertAdjacentHTML(
        'beforeend',
        '<div class="lg-hero xmas-login-hero">' +
          '<div class="lg-hero-kicker xmas-hero-kicker"><i class="fa-solid fa-snowflake"></i> <span>MÙA LỄ HỘI 2026 · GOLDENSIGN</span></div>' +
          '<h2 class="lg-hero-title xmas-hero-title">Giáng Sinh An Lành<br>&amp; Ấm Áp</h2>' +
          '<p class="lg-hero-intro xmas-hero-intro">Chúc đội ngũ GoldenSign một mùa Giáng Sinh rực rỡ, tràn đầy năng lượng, gắn kết và bứt phá thành công trong năm mới.</p>' +
          '<div class="xmas-hero-sign">Merry Christmas &amp; Happy New Year</div>' +
        '</div>'
      );
    }
  }

  /* Canvas bokeh & tuyết mịn CHỈ chạy trên màn hình Đăng nhập */
  function initLoginParticles() {
    loginParticles = Array.from({ length: 34 }, (_, i) => {
      const isBokeh = i < 10;
      return {
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: isBokeh ? (8 + Math.random() * 18) : (1.1 + Math.random() * 2.1),
        vy: isBokeh ? (0.12 + Math.random() * 0.22) : (0.32 + Math.random() * 0.55),
        vx: (Math.random() - 0.5) * 0.28,
        phase: Math.random() * Math.PI * 2,
        alpha: isBokeh ? (0.06 + Math.random() * 0.1) : (0.35 + Math.random() * 0.45),
        isBokeh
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

      if (p.isBokeh) {
        const g = loginCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r);
        g.addColorStop(0, `rgba(254, 240, 138, ${p.alpha})`);
        g.addColorStop(1, 'rgba(254, 240, 138, 0)');
        loginCtx.fillStyle = g;
        loginCtx.beginPath();
        loginCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        loginCtx.fill();
      } else {
        loginCtx.fillStyle = `rgba(240, 249, 255, ${p.alpha})`;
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
      btn.innerHTML = `<span aria-hidden="true">✨</span><span>${enabled ? 'Noel: Bật' : 'Noel: Tắt'}</span>`;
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
