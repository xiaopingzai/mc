// 界面风格（Java 原版 / OreUI Recreation / CozyUI+）运行库 —— 对齐官方 TinyMC
// 主题贴图数据在 js/uitheme-data.js（约 1.1MB），只在玩家选择非原版风格时才按需下载，不影响默认进站速度。
(function () {
  const DATA_FILE = 'js/uitheme-data.js';
  let dataPromise = null;
  function ensureData() {
    if (window.COZYUI_IMG && window.OREUI_IMG) return Promise.resolve(true);
    if (dataPromise) return dataPromise;
    dataPromise = new Promise((resolve) => {
      const ver = (window.__scriptLoader && window.__scriptLoader.version) || (typeof VERSION === 'string' ? VERSION : '') || String(Date.now());
      const sc = document.createElement('script');
      sc.src = DATA_FILE + '?v=' + encodeURIComponent(ver);
      sc.async = true;
      sc.onload = () => { if (!(window.COZYUI_IMG && window.OREUI_IMG)) dataPromise = null; resolve(!!(window.COZYUI_IMG && window.OREUI_IMG)); };
      sc.onerror = () => { dataPromise = null; resolve(false); };
      document.head.appendChild(sc);
    });
    return dataPromise;
  }
  window.UITheme = {
    _cache: {}, _loading: {}, _dataPromise: null,
    styles: ['classic', 'ore', 'cozy'],
    names: { classic: 'Java 原版', ore: 'OreUI Recreation', cozy: 'CozyUI+' },
    ensureData,
    data(style) {
      if (style === 'cozy') return window.COZYUI_IMG || null;
      if (style === 'ore') return window.OREUI_IMG || null;
      return null;
    },
    preload(style) {
      if (!style || style === 'classic') return Promise.resolve(null);
      if (this._cache[style]) return Promise.resolve(this._cache[style]);
      if (this._loading[style]) return this._loading[style];
      const p = ensureData().then((ok) => {
        if (!ok) return null;
        const src = this.data(style);
        if (!src) return null;
        const table = {}, keys = Object.keys(src);
        return new Promise((resolve) => {
          if (!keys.length) { resolve(table); return; }
          let left = keys.length, done = false;
          const finish = () => { if (!done) { done = true; resolve(table); } };
          for (const k of keys) {
            const im = new Image();
            const ok2 = () => { table[k] = im; if (--left === 0) finish(); };
            const bad = () => { if (--left === 0) finish(); };
            im.onload = ok2;
            im.onerror = bad;
            im.src = src[k];
          }
        }).then((t) => {
          this._cache[style] = t;
          try { if (typeof this.onload === 'function') this.onload(style); } catch (e) { }
          return t;
        });
      }).then((t) => {
        if (!t) this._loading[style] = null;
        return t;
      });
      this._loading[style] = p;
      return p;
    },
    table(style) { return style === 'cozy' || style === 'ore' ? this._cache[style] || null : null; },
    ready(style) { return style === 'classic' || !!this._cache[style]; },
    scale(style, name) {
      if (style === 'cozy' && window.COZYUI_HR) {
        if (name === 'rb_button' || name === 'rb_button_hl') return 1;
        return window.COZYUI_HR[name] || 1;
      }
      return 1;
    },
    border(style, name, fallback) {
      if (style === 'ore' && window.OREUI_BORDER && window.OREUI_BORDER[name]) return window.OREUI_BORDER[name];
      if (style === 'cozy' && window.COZYUI_BORDER && window.COZYUI_BORDER[name]) {
        const b = window.COZYUI_BORDER[name];
        return { l: b, t: b, r: b, b: b };
      }
      if (typeof fallback === 'number') return { l: fallback, t: fallback, r: fallback, b: fallback };
      return null;
    }
  };
  Object.defineProperty(window, 'CozyUI', {
    configurable: true,
    value: { get on() { const s = window.game && window.game.settings && window.game.settings.uiStyle; return s === 'cozy'; } }
  });
})();