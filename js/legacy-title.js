'use strict';
// ---------------------------------------------------------------
// 真正的 0.14.3 开始菜单：资源来自用户上传的 wdsj.apk
// 标题 / 六面全景 / 经典按钮 / 中文字形都按原包取，
// 不画近似版；按钮直接接到完整网页版的存档、选项和皮肤界面。
// ---------------------------------------------------------
(() => {
  const V = '20261203';
  const IMG = {};
  const load = (key, url) => {
    const im = new Image();
    im.onload = () => { IMG[key] = im; };
    im.onerror = () => { IMG[key] = null; };
    im.src = url + '?v=' + V;
  };
  load('title', 'media/legacy/title.png');
  load('pano', 'media/legacy/panorama.jpg');
  load('button', 'media/legacy/button.png');
  load('play', 'media/legacy/label_play.png');
  load('options', 'media/legacy/label_options.png');
  load('skins', 'media/legacy/label_skins.png');
  load('back', 'media/legacy/label_back.png');

  const SPLASHES = ['Made by Mojang!', 'Pocket!', 'Diamonds!', 'Now in 3D!', 'Limited edition!', 'Played by cowboys!', 'Punching wood!'];

  // 原版 classic-button 是 5x5，九宫格按 1px 源边、2px 屏幕边绘制。
  function drawNine(c, img, x, y, w, h) {
    if (!img) return;
    const e = Math.max(1, Math.min(3, Math.round(Math.min(w, h) * 0.035)));
    c.imageSmoothingEnabled = false;
    c.drawImage(img, 0, 0, 1, 1, x, y, e, e);
    c.drawImage(img, 1, 0, 1, 1, x + e, y, w - e * 2, e);
    c.drawImage(img, 4, 0, 1, 1, x + w - e, y, e, e);
    c.drawImage(img, 0, 1, 1, 3, x, y + e, e, h - e * 2);
    c.drawImage(img, 1, 1, 3, 3, x + e, y + e, w - e * 2, h - e * 2);
    c.drawImage(img, 4, 1, 1, 3, x + w - e, y + e, e, h - e * 2);
    c.drawImage(img, 0, 4, 1, 1, x, y + h - e, e, e);
    c.drawImage(img, 1, 4, 1, 1, x + e, y + h - e, w - e * 2, e);
    c.drawImage(img, 4, 4, 1, 1, x + w - e, y + h - e, e, e);
  }

  function drawLabel(c, img, x, y, maxW, maxH) {
    if (!img) return;
    const s = Math.min(maxH / img.height, maxW / img.width);
    const w = img.width * s, h = img.height * s;
    c.save();
    c.imageSmoothingEnabled = false;
    c.shadowColor = 'rgba(32,32,32,0.9)';
    c.shadowOffsetX = 1; c.shadowOffsetY = 1; c.shadowBlur = 0;
    c.drawImage(img, x + (maxW - w) / 2, y + (maxH - h) / 2, w, h);
    c.restore();
  }

  class LegacyTitleScreen extends MenuScreen {
    constructor(game) {
      super(game, null);
      this.blurBg = false; this.bgDim = 0;
      this.splash = SPLASHES[(Math.random() * SPLASHES.length) | 0];
      this._last = 0;
      if (typeof StartupMedia !== 'undefined' && StartupMedia.hideTitle) StartupMedia.hideTitle();
    }

    layout() {
      const u = this.game.ui, w = u.w, h = u.h, cx = w / 2;
      const mw = Math.min(240, w * 0.54);
      const mh = Math.max(40, Math.min(50, h * 0.058));
      const gap = Math.max(8, w * 0.025);
      const sw = (mw - gap) / 2;
      const sh = Math.max(34, mh * 0.84);
      const top = Math.round(h * 0.51);
      const bh = Math.max(24, Math.min(28, h * 0.032));
      this.buttons = [
        { id: 'play', x: cx - mw / 2, y: top, w: mw, h: mh },
        { id: 'options', x: cx - mw / 2, y: top + mh + gap, w: sw, h: sh },
        { id: 'skins', x: cx + mw / 2 - sw, y: top + mh + gap, w: sw, h: sh },
        { id: 'modern', x: cx - Math.min(190, w * 0.4) / 2, y: h - bh - 30, w: Math.min(190, w * 0.4), h: bh },
      ];
      this.widgets = [];
    }

    onClick(id) {
      const g = this.game;
      if (id === 'play') {
        g.ui.open(new WorldListScreen(g));
      } else if (id === 'options') {
        g.ui.open(new OptionsScreen(g, this));
      } else if (id === 'skins') {
        g.ui.open(new WardrobeScreen(g, this));
      } else if (id === 'modern') {
        window.__legacyTitleForceModern = true;
        g.ui.open(new TitleScreen(g));
      }
    }

    mouseDown(ui, mx, my, b) {
      if (b !== 0) return;
      for (const btn of this.buttons || []) {
        if (ui.hit(btn, mx, my)) {
          try { Sound.init(); Sound.click(); } catch (e) { }
          this.onClick(btn.id);
          return;
        }
      }
    }

    key(ui, ev) {
      if (ev.key === 'Escape') return true;
      return false;
    }

    drawPanorama(ui) {
      const c = ui.ctx, w = ui.w, h = ui.h, img = IMG.pano;
      if (!img) {
        const grad = c.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#789bd6'); grad.addColorStop(1, '#83ab72');
        c.fillStyle = grad; c.fillRect(0, 0, w, h);
        return;
      }
      const s = Math.max(w / img.width, h / img.height);
      const iw = img.width * s, ih = img.height * s;
      const x = -((performance.now() * 0.035) % iw);
      c.imageSmoothingEnabled = true;
      c.drawImage(img, x, (h - ih) / 2, iw, ih);
      c.drawImage(img, x + iw, (h - ih) / 2, iw, ih);
    }

    draw(ui) {
      const c = ui.ctx, w = ui.w, h = ui.h, cx = w / 2;
      this.drawPanorama(ui);
      // 原版 512x64 石质 Logo
      const tw = Math.min(w * 0.90, 640), th = tw * 64 / 512;
      const tx = (w - tw) / 2, ty = Math.round(h * 0.105);
      if (IMG.title) {
        c.imageSmoothingEnabled = false;
        c.drawImage(IMG.title, tx, ty, tw, th);
      }
      // 黄色 splash
      if (typeof Font !== 'undefined' && Font.render) {
        const sp = Font.render(this.splash, '#FFFF55');
        if (sp) {
          const scale = Math.min(1, (w * 0.42) / sp.width);
          const sx = w - Math.round(w * 0.07) - sp.width * scale;
          c.save();
          c.translate(sx, ty + th * 0.92);
          c.rotate(-0.17);
          c.imageSmoothingEnabled = false;
          c.drawImage(sp, 0, 0, sp.width * scale, sp.height * scale);
          c.restore();
        }
      }
      // 按钮
      this.layout();
      for (const b of this.buttons) {
        drawNine(c, IMG.button, b.x, b.y, b.w, b.h);
        const label = IMG[b.id === 'modern' ? 'back' : b.id];
        const lh = b.id === 'modern' ? 12 : Math.min(18, b.h * 0.38);
        drawLabel(c, label, b.x + 4, b.y + 1, b.w - 8, lh);
      }
      // 底部版权 / 版本
      if (typeof Font !== 'undefined') {
        Font.draw(c, '© Mojang AB', 6, h - 10, '#FFFFFF');
        Font.draw(c, 'v0.14.3', w - Font.width('v0.14.3') - 6, h - 10, '#FFFFFF');
      }
    }
  }

  // 把游戏里的“标题画面”整体接管成 0.14.3；进入世界/选项/皮肤后自动离开。
  const open = UI.prototype.open;
  UI.prototype.open = function (screen) {
    if (screen && screen.constructor && screen.constructor.name === 'TitleScreen' && !window.__legacyTitleForceModern) {
      screen = new LegacyTitleScreen(this.game);
    }
    return open.apply(this, arguments.length > 1 ? [screen, arguments[1]] : [screen]);
  };

  window.LegacyTitleScreen = LegacyTitleScreen;
})();
