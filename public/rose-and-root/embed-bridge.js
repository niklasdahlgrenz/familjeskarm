'use strict';
(function () {
  const isFramed = (() => { try { return window.self !== window.top; } catch { return true; } })();
  if (isFramed) document.documentElement.classList.add('embedded');

  function applyTheme(theme) {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#101714' : '#f8f5ed');
  }

  function detectInitialTheme() {
    try {
      if (isFramed && window.parent?.document?.documentElement?.dataset?.theme) {
        return window.parent.document.documentElement.dataset.theme;
      }
    } catch {}
    try {
      const pref = localStorage.getItem('fs-theme') || 'auto';
      if (pref === 'dark' || pref === 'light') return pref;
      const h = +new Date().toLocaleString('sv-SE', { hour: '2-digit', hour12: false, timeZone: 'Europe/Stockholm' });
      return h >= 21 || h < 6 ? 'dark' : 'light';
    } catch { return 'light'; }
  }

  applyTheme(detectInitialTheme());

  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'fs-theme') applyTheme(e.data.theme);
  });

  if (isFramed) {
    let lastPing = 0;
    const ping = () => {
      const now = Date.now();
      if (now - lastPing < 2000) return;
      lastPing = now;
      try { window.parent.postMessage({ type: 'rr-activity' }, location.origin); } catch {}
    };
    ['pointerdown', 'keydown', 'wheel'].forEach((ev) => {
      window.addEventListener(ev, ping, { passive: true, capture: true });
    });
  }
})();
