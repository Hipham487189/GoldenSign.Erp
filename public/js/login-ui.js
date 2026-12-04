/* Trang đăng nhập: ảnh phong cảnh đổi mỗi 2 tiếng, không lặp liên tục. Không đụng tới logic đăng nhập. */
(function () {
  'use strict';

  var DIR = 'public/img/login/';
  var PHOTOS = [
    {
      file: 'hai-van.webp',
      label: 'Đèo Hải Vân',
      headline: 'Đệ nhất hùng quan giữa biển trời miền Trung',
      intro: 'Cung đường đèo uốn lượn quanh sườn núi Trường Sơn, nối liền Thừa Thiên Huế và Đà Nẵng với tầm nhìn hướng ra vịnh Lăng Cô.'
    },
    {
      file: 'ha-giang.webp',
      label: 'Hà Giang',
      headline: 'Cung đèo hùng vĩ giữa núi đá chạm mây',
      intro: 'Miền đá nở hoa nơi địa đầu Tổ quốc với những thửa ruộng bậc thang xanh mướt và dãy núi trùng điệp.'
    },
    {
      file: 'dien-bien.webp',
      label: 'Mường Thanh, Điện Biên',
      headline: 'Cánh đồng lịch sử giữa lòng chảo Tây Bắc',
      intro: 'Thung lũng Mường Thanh rộng lớn và trù phú, bao quanh bởi núi rừng Tây Bắc hùng vĩ.'
    },
    {
      file: 'cat-ba.webp',
      label: 'Cát Bà, Hải Phòng',
      headline: 'Đảo ngọc xanh mát giữa vịnh Lan Hạ',
      intro: 'Quần đảo Cát Bà nổi bật với những dãy núi đá vôi phủ rừng xanh, bãi biển yên bình và làn nước trong vắt.'
    },
    {
      file: 'bai-chay.webp',
      label: 'Bãi Cháy, Hạ Long',
      headline: 'Bờ biển sôi động bên vịnh di sản',
      intro: 'Bãi biển trải dài bên vịnh Hạ Long, nơi giao hòa giữa không gian nghỉ dưỡng hiện đại và cảnh sắc thiên nhiên kỳ vĩ.'
    },
    {
      file: 'ha-long.webp',
      label: 'Vịnh Hạ Long',
      headline: 'Kỳ quan thiên nhiên giữa làn nước xanh ngọc',
      intro: 'Hàng nghìn đảo đá vôi muôn hình vạn trạng nhô lên giữa làn nước xanh biếc tạo nên bức tranh thủy mặc trác tuyệt.'
    }
  ];
  var HISTORY_KEY = 'gs_login_img_history';
  var SLOT_KEY = 'gs_login_img_slot';
  var SLOT_DURATION_MS = 2 * 60 * 60 * 1000;
  var VN_OFFSET_MS = 7 * 3600 * 1000;
  var REQUEST_TIMEOUT_MS = 8000;
  var refreshTimer = null;
  var renderToken = 0;

  function urlOf(i) { return DIR + PHOTOS[i].file; }

  function readJson(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  }

  function currentSlot() {
    return Math.floor((Date.now() + VN_OFFSET_MS) / SLOT_DURATION_MS);
  }

  function msUntilNextSlot() {
    var vnNow = Date.now() + VN_OFFSET_MS;
    var nextSlot = (Math.floor(vnNow / SLOT_DURATION_MS) + 1) * SLOT_DURATION_MS;
    return Math.max(5000, nextSlot - vnNow + 1500);
  }

  // Mỗi 2 tiếng chọn 1 ảnh chưa dùng trong vòng này; hết vòng thì bắt đầu vòng mới (không lặp ảnh vừa dùng).
  function pickIndex() {
    var slot = currentSlot();
    var saved = readJson(SLOT_KEY, null);
    if (saved && saved.slot === slot && PHOTOS[saved.index]) return saved.index;

    var history = readJson(HISTORY_KEY, []);
    var last = history.length ? history[history.length - 1] : -1;
    var unused = [];
    for (var i = 0; i < PHOTOS.length; i++) if (history.indexOf(i) === -1) unused.push(i);
    if (!unused.length) {
      history = [];
      for (var j = 0; j < PHOTOS.length; j++) if (j !== last) unused.push(j);
    }
    var index = unused[slot % unused.length];
    history.push(index);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      localStorage.setItem(SLOT_KEY, JSON.stringify({ slot: slot, index: index }));
    } catch (e) { /* bỏ qua nếu localStorage bị chặn */ }
    return index;
  }

  function showLocal(visual, index) {
    var item = PHOTOS[index] || PHOTOS[0];
    return show(visual, {
      url: urlOf(index),
      label: item.label,
      headline: item.headline,
      intro: item.intro
    });
  }

  function applyCaption(photo) {
    var caption = document.getElementById('lgVisualCaption');
    if (caption) caption.textContent = photo.label || '';
    var intro = document.getElementById('lgVisualIntro');
    if (intro) intro.textContent = photo.intro || '';
    var head = document.getElementById('lgVisualHeadline');
    if (head) head.textContent = photo.headline || '';
    var credit = document.getElementById('lgVisualCredit');
    if (credit) {
      credit.hidden = !photo.author || !photo.authorUrl;
      credit.textContent = photo.author ? 'Ảnh: ' + photo.author + ' / Unsplash' : '';
      if (photo.authorUrl) credit.href = photo.authorUrl;
    }
  }

  function show(visual, photo) {
    var token = ++renderToken;
    return new Promise(function (resolve, reject) {
      var image = new Image();
      image.onload = function () {
        if (token !== renderToken) return resolve();
        visual.style.backgroundImage = 'linear-gradient(180deg, rgba(4,20,30,.35) 0%, rgba(4,20,30,.55) 100%), url("' + photo.url.replace(/"/g, '\\"') + '")';
        visual.classList.add('is-loaded');
        applyCaption(photo);
        resolve();
      };
      image.onerror = reject;
      image.src = photo.url;
    });
  }

  async function loadUnsplash() {
    if (!/^https?:$/.test(window.location.protocol)) return null;
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, REQUEST_TIMEOUT_MS) : null;
    try {
      var response = await fetch(window.location.origin + '/api/login-image?slot=' + currentSlot(), {
        credentials: 'same-origin',
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) return null;
      var result = await response.json();
      return result.success && result.url ? result : null;
    } catch (error) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function scheduleNextRefresh() {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(function () {
      var screen = document.getElementById('loginScreen');
      if (screen && screen.style.display !== 'none') {
        init();
      }
    }, msUntilNextSlot());
  }

  async function init() {
    var visual = document.getElementById('lgVisual');
    if (!visual) return;
    scheduleNextRefresh();
    var photo = await loadUnsplash();
    if (photo) {
      try {
        await show(visual, photo);
        return;
      } catch (error) {
        // Giữ ảnh cục bộ khi ảnh Unsplash không tải được.
      }
    }
    await showLocal(visual, pickIndex()).catch(function () {});
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
