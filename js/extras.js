'use strict';
// ---------------------------------------------------------------------------
// Helpers vanilla doesn't have (game/UX_IDEAS.md「体验优化」), each can be switched off:
//   the death point (an arrow and the distance on screen after respawning), a minimap with waypoints (B adds one,
//   N lists them; long press the map on a phone), markers in a room ("look here", G), sorting an inventory, a
//   warning when a tool is about to break, the item encyclopedia (J: every item, how it is made, what it makes),
//   the player list (hold Tab), quick toggles for a room's owner, a photo with a share card (F2), the automatic
//   quality step (down when the frame rate can't keep up, back up later), play time in the world list, and
//   reconnecting by itself when a room's connection drops.
// ---------------------------------------------------------------------------
const Extras = {};

// ---- a direction marker on the HUD: a point in the world, shown where it is on screen (or at the edge) ----
function hudMarker(ui, pos, label, color, small) {
  const g = ui.game, r = g.renderer, vp = r.vp, p = g.player;
  if (!vp || !p) return;
  const x = pos[0] + 0.5, y = pos[1] + 1, z = pos[2] + 0.5;
  const cx = vp[0] * x + vp[4] * y + vp[8] * z + vp[12], cy = vp[1] * x + vp[5] * y + vp[9] * z + vp[13], cw = vp[3] * x + vp[7] * y + vp[11] * z + vp[15];
  const d = Math.hypot(x - p.pos[0], z - p.pos[2]);
  let sx, sy, edge = false;
  if (cw > 0.1) { sx = (cx / cw * 0.5 + 0.5) * ui.w; sy = (1 - (cy / cw * 0.5 + 0.5)) * ui.h; }
  if (cw <= 0.1 || sx < 8 || sx > ui.w - 8 || sy < 20 || sy > ui.h - 40) {
    // behind or off screen: on the edge, toward it
    const a = Math.atan2(cx / Math.max(Math.abs(cw), 0.1) * Math.sign(cw || 1), cy / Math.max(Math.abs(cw), 0.1) * Math.sign(cw || 1));
    const R = Math.min(ui.w, ui.h) * 0.42;
    sx = ui.w / 2 + Math.sin(a) * R * (cw > 0 ? 1 : -1); sy = ui.h / 2 - Math.cos(a) * R * (cw > 0 ? 1 : -1); edge = true;
  }
  sx = clamp(sx, 10, ui.w - 10); sy = clamp(sy, 22, ui.h - 44);
  const c = ui.ctx, t = `${label} ${Math.round(d)}m`;
  c.fillStyle = color; c.beginPath(); c.moveTo(sx, sy - 5); c.lineTo(sx + 4, sy); c.lineTo(sx, sy + 5); c.lineTo(sx - 4, sy); c.fill();
  if (!small || !edge) { const w = Font.width(t) + 4; c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(Math.round(sx - w / 2), Math.round(sy + 7), w, 10); Font.center(c, t, sx, sy + 8, color); }
}

// ---- the death point ----
(() => {
  const dd = Game.prototype.onPlayerDeath;
  Game.prototype.onPlayerDeath = function (src) { const r = dd.call(this, src); if (this.lastDeath) this.lastDeath.at = Date.now(); return r; };
})();
Extras.drawDeath = function (ui) {
  const g = ui.game, L = g.lastDeath, s = g.settings;
  if (!L || !L.at || L.dim !== g.dim || (s.deathMarker === false) || (s.deathMarker === undefined && s.playerKind !== 'new') || g.player.deathTime > 0) return;
  const d = Math.hypot(L.pos[0] - g.player.pos[0], L.pos[2] - g.player.pos[2]);
  if (Date.now() - L.at > 300e3 || d < 3) { if (d < 3) L.at = 0; return; }
  hudMarker(ui, L.pos, '死亡点', '#FF6060');
};

// ---- 小地图已改由 js/minimap.js 提供（HUD 小地图 + 种子地图查看器）；这里保留路标与其它 HUD 组件 ----
// ---- waypoints: per world and dimension ----
const WP_COLORS = ['#55FFFF', '#FFFF55', '#FF55FF', '#55FF55', '#FFAA00', '#FFFFFF'];
// 路标图标（Xaero 风格：彩色圆底 + 深色符号），在地图 / 小地图 / 路标列表里统一画法
const WP_ICONS = ['dot', 'star', 'flag', 'home', 'pick', 'sword', 'cross', 'heart', 'portal', 'diamond'];
const WP_ICON_CN = { dot: '圆点', star: '星星', flag: '旗子', home: '家', pick: '镐子', sword: '剑', cross: '叉', heart: '爱心', portal: '传送门', diamond: '菱形' };
function drawWpSymbol(c, icon, x, y, r, color) {
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,0.86)'; c.beginPath(); c.arc(0, 0, r + 1.3, 0, 6.3); c.fill();
  c.fillStyle = color || '#FFD24A'; c.beginPath(); c.arc(0, 0, r, 0, 6.3); c.fill();
  const q = Math.max(1, r * 0.62);
  c.strokeStyle = '#141A24'; c.fillStyle = '#141A24'; c.lineWidth = Math.max(1, r * 0.26); c.lineCap = 'round'; c.lineJoin = 'round';
  switch (icon) {
    case 'star': {
      const R = q * 1.2, r2 = R * 0.45;
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r2 : R; if (i) c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); else c.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      c.closePath(); c.fill(); break;
    }
    case 'flag': c.beginPath(); c.moveTo(-q * 0.6, q); c.lineTo(-q * 0.6, -q); c.moveTo(-q * 0.6, -q); c.lineTo(q * 0.85, -q * 0.45); c.lineTo(-q * 0.6, 0); c.stroke(); break;
    case 'home': c.beginPath(); c.moveTo(-q, -q * 0.05); c.lineTo(0, -q); c.lineTo(q, -q * 0.05); c.lineTo(q * 0.62, -q * 0.05); c.lineTo(q * 0.62, q * 0.85); c.lineTo(-q * 0.62, q * 0.85); c.lineTo(-q * 0.62, -q * 0.05); c.closePath(); c.fill(); break;
    case 'pick': c.beginPath(); c.moveTo(-q * 0.85, q * 0.85); c.lineTo(q * 0.3, -q * 0.3); c.moveTo(-q * 0.35, -q * 0.05); c.quadraticCurveTo(q * 0.15, -q * 0.95, q * 0.9, -q * 0.75); c.stroke(); break;
    case 'sword': c.beginPath(); c.moveTo(-q * 0.8, q * 0.8); c.lineTo(q * 0.8, -q * 0.8); c.moveTo(-q * 0.75, q * 0.05); c.lineTo(-q * 0.05, q * 0.75); c.stroke(); break;
    case 'cross': c.beginPath(); c.moveTo(-q * 0.8, -q * 0.8); c.lineTo(q * 0.8, q * 0.8); c.moveTo(q * 0.8, -q * 0.8); c.lineTo(-q * 0.8, q * 0.8); c.stroke(); break;
    case 'heart': c.beginPath(); c.moveTo(0, q * 0.85); c.bezierCurveTo(-q * 1.5, -q * 0.2, -q * 0.6, -q * 1.35, 0, -q * 0.4); c.bezierCurveTo(q * 0.6, -q * 1.35, q * 1.5, -q * 0.2, 0, q * 0.85); c.fill(); break;
    case 'portal': c.beginPath(); c.arc(0, 0, q * 0.82, 0, 6.3); c.stroke(); c.beginPath(); c.arc(0, 0, q * 0.28, 0, 6.3); c.fill(); break;
    case 'diamond': c.beginPath(); c.moveTo(0, -q); c.lineTo(q * 0.85, 0); c.lineTo(0, q); c.lineTo(-q * 0.85, 0); c.closePath(); c.fill(); break;
    default: c.beginPath(); c.arc(0, 0, Math.max(1.1, r * 0.3), 0, 6.3); c.fill();
  }
  c.restore();
}
const Waypoints = {
  all(g) { const m = g.worldMeta; return m ? (m.waypoints || (m.waypoints = [])) : (g.netWaypoints || (g.netWaypoints = [])); },
  list(g) { return this.all(g).filter((w) => (w.dim || 'overworld') === (g.dim || 'overworld') && w.show !== false); },
  add(g) {
    const A = this.all(g), p = g.player;
    const wp = { name: A.length ? '路标 ' + (A.length + 1) : '家', pos: p.pos.map(Math.floor), dim: g.dim || 'overworld', color: WP_COLORS[A.length % WP_COLORS.length] };
    A.push(wp);
    g.ui.message(`已添加路标“${wp.name}”（${wp.pos[0]}, ${wp.pos[1] + (typeof MIN_Y === 'number' ? MIN_Y : 0)}, ${wp.pos[2]}）：N 键管理`, wp.color);
  },
};
class WaypointScreen extends FormScreen {
  constructor(game) { super(game, '路标', null); this.pauses = false; this.edit = -1; this.name = ''; this.page = 0; this.pages = 1; this.per = 7; this.filter = ''; this.filterOpen = false; this.nameRects = []; }
  // 筛选后的路标列表（按名字包含关键词，不分大小写）
  list() {
    const A = Waypoints.all(this.game), q = String(this.filter || '').trim().toLowerCase();
    return q ? A.filter((wp) => String(wp.name || '').toLowerCase().includes(q)) : A;
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, g = this.game, ALL = Waypoints.all(g), A = this.list(), nar = u.w < 320;
    this.per = nar ? Math.max(2, Math.floor((u.h - 36 - 58) / 36)) : 7;
    const PER = this.per;
    const pages = Math.max(1, Math.ceil(A.length / PER));
    this.page = Math.max(0, Math.min(pages - 1, this.page)); this.pages = pages;
    if (this.edit >= A.length) this.edit = -1;
    const start = this.page * PER;
    this.fields = {}; this.widgets = [];
    if (nar) {
      const W = u.w - 8, x0 = 4;
      A.slice(start, start + PER).forEach((wp, j) => {
        const i = start + j, y = 36 + j * 36;
        if (this.edit === i) {
          this.addField('name', x0, y, W - 46, '', 16);
          this.widgets.push({ x: u.w - 4 - 42, y, w: 42, h: 20, label: '确定', onClick: () => { const t = this.name.trim(); if (t) wp.name = t; this.edit = -1; g.ui.hideInput(); this.layout(); } });
          return;
        }
        const bw = 35, gap = 2, by = y + 18, bx = (k) => x0 + k * (bw + gap);
        this.widgets.push(
          { x: bx(0), y: by, w: bw, h: 16, label: '改名', onClick: () => { this.edit = i; this.name = wp.name; this.layout(); } },
          { x: bx(1), y: by, w: bw, h: 16, label: '颜色', onClick: () => { const P = (typeof WP_COLORS !== 'undefined' && WP_COLORS.length) ? WP_COLORS : ['#FFD24A']; const k = P.indexOf(wp.color); wp.color = P[(k + 1) % P.length]; this.layout(); } },
          { x: bx(2), y: by, w: bw, h: 16, label: '图标', onClick: () => { const P = WP_ICONS; const k = P.indexOf(wp.icon || 'dot'); wp.icon = P[(k + 1) % P.length]; this.layout(); } },
          { x: bx(3), y: by, w: bw, h: 16, label: wp.show === false ? '显示' : '隐藏', onClick: () => { wp.show = wp.show === false; this.layout(); } },
          { x: bx(4), y: by, w: bw, h: 16, label: '删除', onClick: () => { const ai = ALL.indexOf(wp); if (ai >= 0) ALL.splice(ai, 1); if (this.edit >= A.length - 1) this.edit = -1; this.layout(); } },
        );
      });
      if (pages > 1) {
        this.widgets.push(
          { x: 4, y: 19, w: 24, h: 15, label: '◀', onClick: () => { this.page = (this.page + pages - 1) % pages; this.edit = -1; g.ui.hideInput(); this.layout(); } },
          { x: u.w - 28, y: 19, w: 24, h: 15, label: '▶', onClick: () => { this.page = (this.page + 1) % pages; this.edit = -1; g.ui.hideInput(); this.layout(); } },
        );
      }
      const hw = Math.floor((u.w - 12) / 2), x2 = 8 + hw, by1 = u.h - 50, by2 = u.h - 26;
      this.widgets.push(
        { x: 4, y: by1, w: hw, h: 20, label: '加一个路标', onClick: () => { this.filter = ''; Waypoints.add(g); this.page = Math.floor((Waypoints.all(g).length - 1) / PER); this.layout(); } },
        { x: x2, y: by1, w: hw, h: 20, label: () => this.filter ? '筛选●' : '筛选', onClick: () => this.openFilter() },
        { x: 4, y: by2, w: hw, h: 20, label: () => '小地图：' + (Minimap.on(g) ? '开' : '关'), onClick: () => { g.settings.minimap = !Minimap.on(g); g.saveSettings(); } },
        { x: x2, y: by2, w: hw, h: 20, label: '完成', onClick: () => { g.ui.hideInput(); g.ui.close(); } },
      );
      if (this.edit >= 0) this.focus('name');
      return;
    }
    A.slice(start, start + PER).forEach((wp, j) => {
      const i = start + j, y = 36 + j * 22;
      if (this.edit === i) { this.addField('name', cx - 150, y, 150, '', 16); this.widgets.push({ x: cx + 2, y, w: 50, h: 20, label: '确定', onClick: () => { const t = this.name.trim(); if (t) wp.name = t; this.edit = -1; g.ui.hideInput(); this.layout(); } }); }
      else this.widgets.push(
        { x: cx + 2, y, w: 34, h: 20, label: '改名', onClick: () => { this.edit = i; this.name = wp.name; this.layout(); } },
        { x: cx + 40, y, w: 34, h: 20, label: '颜色', onClick: () => { const P = (typeof WP_COLORS !== 'undefined' && WP_COLORS.length) ? WP_COLORS : ['#FFD24A']; const k = P.indexOf(wp.color); wp.color = P[(k + 1) % P.length]; this.layout(); } },
        { x: cx + 78, y, w: 34, h: 20, label: '图标', onClick: () => { const P = WP_ICONS; const k = P.indexOf(wp.icon || 'dot'); wp.icon = P[(k + 1) % P.length]; this.layout(); } },
        { x: cx + 116, y, w: 40, h: 20, label: wp.show === false ? '显示' : '隐藏', onClick: () => { wp.show = wp.show === false; this.layout(); } },
        { x: cx + 160, y, w: 34, h: 20, label: '删除', onClick: () => { const ai = ALL.indexOf(wp); if (ai >= 0) ALL.splice(ai, 1); if (this.edit >= A.length - 1) this.edit = -1; this.layout(); } },
      );
    });
    if (pages > 1) {
      this.widgets.push({ x: cx - 172, y: 20, w: 20, h: 15, label: '◀', onClick: () => { this.page = (this.page + pages - 1) % pages; this.edit = -1; g.ui.hideInput(); this.layout(); } });
      this.widgets.push({ x: cx + 152, y: 20, w: 20, h: 15, label: '▶', onClick: () => { this.page = (this.page + 1) % pages; this.edit = -1; g.ui.hideInput(); this.layout(); } });
    }
    this.widgets.push(
      { x: cx - 150, y: u.h - 52, w: 96, h: 20, label: '加一个路标', onClick: () => { this.filter = ''; Waypoints.add(g); this.page = Math.floor((Waypoints.all(g).length - 1) / PER); this.layout(); } },
      { x: cx - 50, y: u.h - 52, w: 46, h: 20, label: () => this.filter ? '筛选●' : '筛选', onClick: () => this.openFilter() },
      { x: cx + 2, y: u.h - 52, w: 148, h: 20, label: () => '小地图：' + (Minimap.on(g) ? '开' : '关'), onClick: () => { g.settings.minimap = !Minimap.on(g); g.saveSettings(); } },
      { x: cx - 100, y: u.h - 28, w: 200, h: 20, label: '完成', onClick: () => { g.ui.hideInput(); g.ui.close(); } },
    );
    if (this.edit >= 0) this.focus('name');
  }
  // 按名字筛选（边打边筛；回车收起输入框，Esc 也收起但保留当前筛选）
  openFilter() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
    this.filterOpen = true;
    u.showInput(nar ? 4 : cx - 100, 22, nar ? u.w - 8 : 200, 12, this.filter, (v) => { this.filter = String(v || '').trim(); this.page = 0; this.edit = -1; this.filterOpen = false; u.hideInput(); this.layout(); }, {
      onInput: (v) => { this.filter = String(v || '').trim(); this.page = 0; this.edit = -1; this.layout(); },
      onEsc: () => { this.filterOpen = false; u.hideInput(); this.layout(); }, max: 20,
    });
    try { u.input.focus(); u.input.select(); } catch (e) { }
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, g = this.game, ALL = Waypoints.all(g), A = this.list(), p = g.player, start = this.page * this.per, nar = ui.w < 320;
    this.nameRects = [];
    if (nar) {
      if (this.filter) Font.draw(c, fitText('筛选：「' + this.filter + '」' + A.length + '/' + ALL.length, ui.w - 8), 4, 8, '#FFD24A');
      if (this.pages > 1) { const pn = (this.page + 1) + '/' + this.pages; Font.draw(c, pn, ui.w - 4 - Font.width(pn), 8, '#A8B8CC'); }
      if (!ALL.length) {
        Font.center(c, '还没有路标：按 B 在脚下添加', cx, 50, '#A0A0A0');
        Font.center(c, '或点下面「加一个路标」', cx, 62, '#808080');
      } else if (!A.length) {
        Font.center(c, fitText('没有名字包含「' + this.filter + '」的路标', ui.w - 8), cx, 50, '#A0A0A0');
        Font.center(c, '点「筛选」可以修改或清空', cx, 62, '#808080');
      }
      A.slice(start, start + this.per).forEach((wp, j) => {
        const i = start + j, y = 36 + j * 36, x0 = 4, W = ui.w - 8;
        this.nameRects.push({ x: x0, y, w: W, h: 16, i, wp });
        if (this.edit === i) return;
        const same = (wp.dim || 'overworld') === (g.dim || 'overworld');
        const d = Math.round(Math.hypot(wp.pos[0] - p.pos[0], wp.pos[2] - p.pos[2]));
        const distTxt = same ? d + 'm' : ({ nether: '下界', end: '末地', overworld: '主世界' }[wp.dim] || '');
        const distW = Font.width(distTxt), hidden = wp.show === false, hiddenW = hidden ? Font.width('隐藏') + 6 : 0;
        drawWpSymbol(c, wp.icon, x0 + 6, y + 8, 4.2, wp.color || '#FFD24A');
        Font.draw(c, fitText(wp.name, Math.max(24, W - 14 - 8 - distW - hiddenW)), x0 + 14, y + 4, hidden ? '#909090' : '#FFFFFF');
        if (hidden) Font.draw(c, '隐藏', ui.w - 4 - distW - hiddenW, y + 4, '#808080');
        Font.draw(c, distTxt, ui.w - 4 - distW, y + 4, '#A0A0A0');
      });
      this.drawFields(ui);
      return;
    }
    if (!ALL.length) Font.center(c, '还没有路标：按 B 在脚下添加，或点下面的按钮', cx, 50, '#A0A0A0');
    else if (!A.length) Font.center(c, '没有名字包含「' + this.filter + '」的路标，点「筛选」可以修改或清空', cx, 50, '#A0A0A0');
    if (this.pages > 1) Font.center(c, (this.page + 1) + '/' + this.pages + ' 页 · 共 ' + A.length + ' 个', cx + 92, 24, '#A8B8CC');
    if (this.filter) Font.draw(c, fitText('筛选：「' + this.filter + '」' + A.length + '/' + ALL.length + ' 个', 150), cx - 150, 8, '#FFD24A');
    A.slice(start, start + this.per).forEach((wp, j) => {
      const i = start + j, y = 36 + j * 22;
      this.nameRects.push({ x: cx - 150, y, w: 150, h: 20, i, wp });
      if (this.edit === i) return;
      const d = Math.round(Math.hypot(wp.pos[0] - p.pos[0], wp.pos[2] - p.pos[2]));
      drawWpSymbol(c, wp.icon, cx - 145, y + 10, 4.2, wp.color || '#FFD24A');
      Font.draw(c, fitText(wp.name, 78), cx - 138, y + 6, wp.show === false ? '#909090' : '#FFFFFF');
      Font.draw(c, (wp.dim || 'overworld') === (g.dim || 'overworld') ? d + 'm' : { nether: '下界', end: '末地', overworld: '主世界' }[wp.dim], cx - 52, y + 6, '#A0A0A0');
      if (wp.show === false) Font.draw(c, '隐藏', cx - 110, y + 6, '#808080');
    });
    this.drawFields(ui);
  }
  mouseDown(ui, mx, my, b) {
    if (b === 0 && !this.filterOpen && this.edit < 0) {
      for (const r of this.nameRects || []) if (ui.hit(r, mx, my)) { this.goto(r.wp); return; }
    }
    super.mouseDown(ui, mx, my, b);
  }
  // 点路标名字：打开世界地图并居中到这个路标（在世界地图里按 N 打开的版本会在子类里覆盖，保留地图状态）
  goto(wp) {
    const g = this.game;
    if (!wp || !g.world || typeof WorldMapScreen === 'undefined') return;
    const dim = (typeof XW_DIMS !== 'undefined' && XW_DIMS.includes(wp.dim)) ? wp.dim : (g.dim || 'overworld');
    const py = Math.floor((g.player && g.player.pos && g.player.pos[1]) || 64);
    g.ui.hideInput(); g.ui.close();
    setTimeout(() => {
      try {
        if (g.state === 'play' && g.world && g.ui && !g.ui.screen) g.ui.open(new WorldMapScreen(g, null, { dim, pos: [wp.pos[0], wp.pos[2]], zoom: (typeof XW_DEF_ZOOM !== 'undefined' ? XW_DEF_ZOOM : undefined), cave: false, caveY: py }));
      } catch (e) { }
    }, 0);
  }
  submit() {
    if (this.edit >= 0) {
      const wp = this.list()[this.edit];
      if (wp) { const t = String(this.name || '').trim(); if (t) wp.name = t; }
      this.edit = -1; this.game.ui.hideInput(); this.layout();
    }
  }
  onEsc() { if (this.filterOpen) { this.filterOpen = false; this.game.ui.hideInput(); this.layout(); return; } this.game.ui.hideInput(); this.game.ui.close(); }
}

// ---- markers in a room: "look here" for everyone, 30 seconds (the room service passes them on) ----
const Marks = {
  list: [],
  add(name, pos, color) { this.list = this.list.filter((m) => m.name !== name); this.list.push({ name, pos, color: color || '#FFD24A', at: performance.now() }); },
  place(g) {
    if (!g.net) { Waypoints.add(g); return; }
    const t = g.target, pos = t ? [...t.pos] : g.player.pos.map(Math.floor);
    g.net.send({ t: 'mark', pos });
    this.add(g.net.name || '我', pos, '#55FF55');
    Sound.click && Sound.click();
  },
  draw(ui) {
    const now = performance.now();
    this.list = this.list.filter((m) => now - m.at < 30000);
    for (const m of this.list) hudMarker(ui, m.pos, m.name, m.color, true);
  },
};

// ---- the HUD additions ----
(() => {
  const hud = UI.prototype.drawHUD;
  UI.prototype.drawHUD = function () {
    hud.call(this);
    const g = this.game;
    if (g.state !== 'play' || this.hideHud) return;
    try {
      Extras.drawDeath(this);
      for (const wp of Waypoints.list(g)) if (Math.hypot(wp.pos[0] - g.player.pos[0], wp.pos[2] - g.player.pos[2]) > 4) hudMarker(this, wp.pos, wp.name, wp.color, true);
      Marks.draw(this); Extras.drawNet(this); Extras.drawPlayerList(this);
    } catch (e) { }
  };
  // keys: B waypoint, N waypoints, G mark, J encyclopedia, Tab players (held), F2 photo
  addEventListener('keydown', (e) => {
    const g = typeof game !== 'undefined' && game;
    if (!g || g.state !== 'play' || g.ui.screen || document.activeElement === g.ui.input) return;
    // 按住 F3 时只走调试组合键，绝不能再触发 B/N/G/J/Tab 等固定快捷键（否则 F3+G 会同时落路标、F3+B 会同时加路标）
    if (g.keys && g.keys.F3) return;
    // 已被「选项 → 控制 → 按键绑定」占用的键优先交给主输入处理：避免把小地图/种子地图等改到 N 等键时又触发这里的固定快捷键
    // 玩家列表（默认 Tab）和 TinyMC 新版一样走按键绑定，可以在「选项 → 控制 → 按键绑定」里改键
    const hitList = typeof keyOf === 'function' && keyOf(g, 'playerlist') === e.code;
    if (typeof bindingsFor === 'function') {
      const acts = bindingsFor(g, e.code);
      const own = (e.code === 'F2' && acts.includes('screenshot')) || (e.code === 'KeyJ' && acts.includes('jei')) || (hitList && acts.includes('playerlist'));
      if (acts.length && !own) return;
    }
    if (hitList) { Extras.tabHeld = true; Extras.tabCode = e.code; e.preventDefault(); }
    else if (e.code === 'KeyB') Waypoints.add(g);
    else if (e.code === 'KeyN') g.ui.open(new WaypointScreen(g));
    else if (e.code === 'KeyG') Marks.place(g);
    else if (e.code === 'KeyJ') g.ui.open(new ItemDexScreen(g, null));
    else if (e.code === 'F2') { e.preventDefault(); Photo.take(g); }
  });
  addEventListener('keyup', (e) => {
    if (!Extras.tabHeld) return;
    const k = Extras.tabCode || (typeof keyOf === 'function' && typeof game !== 'undefined' && keyOf(game, 'playerlist'));
    if (e.code === k) { Extras.tabHeld = false; Extras.tabCode = null; }
  });
  addEventListener('blur', () => { Extras.tabHeld = false; Extras.tabCode = null; });
  // a phone: long press the minimap for the waypoints
  const sp = TouchControls.prototype.startPlay;
  TouchControls.prototype.startPlay = function (s) {
    const g = this.g, R = Minimap.rect(this.ui);
    if (Minimap.on(g) && s.x >= R.x && s.x < R.x + R.w && s.y >= R.y && s.y < R.y + R.h) { s.kind = 'button'; s.btn = 'minimap'; return; }
    return sp.call(this, s);
  };
  const bt = TouchControls.prototype.button;
  TouchControls.prototype.button = function (id) { if (id === 'minimap') this.g.ui.open(new WaypointScreen(this.g)); else bt.call(this, id); };
  // the room service passes marks on
  const om = NetClient.prototype.onMessage;
  NetClient.prototype.onMessage = function (m) {
    if (m && m.t === 'mark' && Array.isArray(m.pos) && m.pos.length === 3) { Marks.add(String(m.name || '?').slice(0, 16), m.pos.map((v) => v | 0)); Sound.ev && Sound.ev('block.note_block.pling', null, 0.6, 1.5); this.g.ui.message(`${m.name} 标记了一个位置`, '#FFD24A'); return; }
    if (m && m.t === 'pong' && typeof m.i === 'string' && m.i[0] === 'x') { const t = this.myPings && this.myPings.get(m.i); if (t) { this.myPings.delete(m.i); this.ping = Math.round(performance.now() - t); } return; }
    return om.call(this, m);
  };
})();

// ---- the connection: ping every 5 s; a dropped room is joined again by itself (5 tries) ----
setInterval(() => {
  const g = typeof game !== 'undefined' && game, n = g && g.net;
  if (!n || n.closed) return;
  const id = 'x' + ((n.pingN = (n.pingN || 0) + 1));
  (n.myPings || (n.myPings = new Map())).set(id, performance.now());
  if (n.myPings.size > 5) n.myPings.delete(n.myPings.keys().next().value);
  n.send({ t: 'ping', i: id });
}, 5000);
Extras.drawNet = function (ui) {
  const g = ui.game, n = g.net, G = g.p2pGuest;
  const p = n ? n.ping : G ? G.latency : undefined;
  if (!n && !G) return;
  if (p === undefined && !Extras.tabHeld && !(Extras.tapListUntil > performance.now())) return;
  const bad = p === undefined ? false : p > 300, x = ui.w - 30, y = (ui.touch && ui.touch.on() ? ui.touch.topInset() : 0) + 4;
  if (!bad && !Extras.tabHeld && !(Extras.tapListUntil > performance.now())) return;
  const bars = p === undefined ? 0 : p < 150 ? 4 : p < 300 ? 3 : p < 600 ? 2 : 1, c = ui.ctx;
  for (let i = 0; i < 4; i++) { c.fillStyle = i < bars ? (bars <= 2 ? '#FF5555' : '#55FF55') : '#404040'; c.fillRect(x + i * 4, y + 8 - i * 2, 3, 2 + i * 2); }
  Font.draw(c, p === undefined ? '…' : p + 'ms', x - Font.width(String(p) + 'ms') - 3, y + 1, bad ? '#FF8080' : '#E0E0E0');
};
class ReconnectScreen extends MenuScreen {
  constructor(game, n, go) { super(game, '连接断开了'); this.n = n; this.go = go; this.pauses = false; this.t0 = performance.now(); this.wait = Math.min(15, 2 * n); this.timer = setTimeout(() => { if (this.game.ui.screen === this) go(); }, this.wait * 1000); }
  layout() { const u = this.game.ui, nar = u.w < 320; this.widgets = [{ x: nar ? 4 : u.w / 2 - 100, y: Math.min(u.h - 24, u.h / 2 + 20), w: nar ? u.w - 8 : 200, h: 20, label: '不等了，回标题画面', onClick: () => { clearTimeout(this.timer); this.game.reconnect = null; this.game.ui.open(new TitleScreen(this.game)); } }]; }
  drawExtra(ui) {
    const s = Math.max(0, Math.ceil(this.wait - (performance.now() - this.t0) / 1000)), cx = ui.w / 2, y = ui.h / 2 - 10;
    if (ui.w < 320) {
      Font.center(ui.ctx, fitText(`网络断了一下，${s > 0 ? s + ' 秒后' : '正在'}重新连接…`, ui.w - 8), cx, y - 6, '#FFFFFF');
      Font.center(ui.ctx, `第 ${this.n} 次，最多 5 次`, cx, y + 8, '#A0A0A0');
    } else Font.center(ui.ctx, fitText(`网络断了一下，${s > 0 ? s + ' 秒后' : '正在'}重新连接（第 ${this.n} 次，最多 5 次）…`, ui.w - 8), cx, y, '#FFFFFF');
  }
  onEsc() { }
}
(() => {
  const fail = NetClient.prototype.fail;
  NetClient.prototype.fail = function (reason) {
    const g = this.g, room = this.opts && this.opts.room;
    if (!this.closed && room && reason === '与服务器的连接已断开' && (this.joined || g.reconnect) && ((g.reconnect && g.reconnect.n) || 0) < 5) {
      this.closed = true;
      const n = ((g.reconnect && g.reconnect.n) || 0) + 1, name = this.name;
      g.reconnect = { room, n };
      g.leaveServer();
      Telemetry.count && Telemetry.count('net:reconnect');
      g.ui.open(new ReconnectScreen(g, n, () => g.joinRoom(room, name)));
      return;
    }
    g.reconnect = null;
    return fail.call(this, reason);
  };
  const om = NetClient.prototype.onMessage;
  NetClient.prototype.onMessage = function (m) { if (m && m.t === 'room') { this.joined = true; if (this.g.reconnect) { this.g.ui.message('已重新连接', '#55FF55'); this.g.reconnect = null; } } return om.call(this, m); };
})();

 // ---- the player list (hold Tab; tap 玩家 on a phone): who is in the room, room owner, and their RTT ----
Extras.drawPlayerList = function (ui) {
  const g = ui.game, n = g.net, H = g.p2pHost, G = g.p2pGuest;
  const single = !n && !H && !G && g.state === 'play' && !!g.player;
  if (ui.screen || !(Extras.tabHeld || Extras.tapListUntil > performance.now()) || (!n && !H && !G && !single)) return;
  let title = '在线玩家', rows = [], listObj = null, listName = '';
  if (single) {
    const S = g.scoreboard || {};
    rows = [{ name: g.playerName || '玩家', self: true, local: true, ping: null }];
    title = '在线玩家（1）';
    if (S.display && S.display.list && S.objectives && S.objectives[S.display.list]) { listObj = S.display.list; listName = S.objectives[listObj].displayName || listObj; }
  } else if (H) {
    rows = H.roster().map((p) => ({ ...p, self: !!p.host }));
    title = `${H.title || '中继房间'}（${rows.length}/${H.max}）`;
  } else if (G) {
    rows = (G.roster && G.roster.length) ? G.roster.map((p) => ({ ...p })) : [{ name: G.hostName || '房主', ping: 0, host: true, self: false }, { name: G.name, ping: G.latency, self: true }];
    if (!rows.some((p) => p.name === G.name)) rows.push({ name: G.name, ping: G.latency, self: true });
    rows.forEach((p) => { if (p.name === G.name) { p.self = true; p.ping = G.latency; } });
    title = `${G.meta && G.meta.name ? G.meta.name : '中继房间'}（${rows.length}）`;
  } else if (n) {
    // Java 服务器：名单和显示名（前缀/队伍颜色）由插件的 hud 消息给
    if (n.hud && n.hud.tab && n.hud.tab.length) {
      rows = n.hud.tab.map((t) => ({ name: t.n, disp: t.d, gm: t.gm, self: t.n === n.name, ping: t.n === n.name ? n.ping : null }));
      title = '在线玩家（' + rows.length + '）';
    } else {
      const R = n.room, names = (R && R.players) || [...new Set(g.entities.filter((e) => e.type === 'player').map((e) => e.name))].concat([n.name]);
      rows = names.map((name) => ({ name, host: !!(R && name === R.owner), self: name === n.name, ping: name === n.name ? n.ping : null }));
      title = R ? `${R.name}（${names.length}/${R.max}）` : '在线玩家';
    }
  }
  const c = ui.ctx, w = Math.min(230, ui.w - 12), rh = 12;
  const hl = (n && n.hud && n.hud.th ? String(n.hud.th).split('\n') : []).filter((l) => l.trim()).slice(0, 4);
  const fl = (n && n.hud && n.hud.tf ? String(n.hud.tf).split('\n') : []).filter((l) => l.trim()).slice(0, 4);
  const lh = listName ? 9 : 0, hh = hl.length * 9, fh = fl.length * 9, h = rows.length * rh + 17 + hh + fh + lh;
  const extra = ui.touch && ui.touch.L && ui.touch.L.players ? 76 : 0;
  const x = Math.floor(ui.w / 2 - w / 2), y = (ui.touch && ui.touch.on() ? ui.touch.topInset() + extra : 0) + 18 + (n && n.hud && n.hud.b ? n.hud.b.length * 14 : 0);
  c.fillStyle = 'rgba(0,0,0,0.68)'; c.fillRect(x, y, w, h);
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.strokeRect(x + .5, y + .5, w - 1, h - 1);
  hl.forEach((l, i) => { const t = Font.fmtFit(l, w - 4); Font.fmtDraw(c, t, x + Math.floor((w - Font.fmtWidth(t)) / 2), y + 3 + i * 9, '#FFFFFF'); });
  Font.center(c, title, ui.w / 2, y + 3 + hh, '#FFFF55');
  if (listName) Font.center(c, Font.fmtFit(listName, w - 4), ui.w / 2, y + 12 + hh, '#FFFF55');
  rows.slice(0, 12).forEach((p, i) => {
    const adn = !!(p.ad || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(p.name)));
    const yy = y + 15 + hh + lh + i * rh, tag = (adn ? '（管理员）' : '（普通玩家）') + (p.host ? '（房主）' : '') + (p.self ? '（你）' : ''), tcol = adn ? '#FFD24A' : '#FFFFFF';
    const listScore = listObj && g.scoreboard && g.scoreboard.players && g.scoreboard.players[p.name] ? g.scoreboard.players[p.name][listObj] : undefined;
    const rightW = listScore !== undefined ? 34 : 42;
    if (p.disp) Font.fmtDraw(c, Font.fmtFit(p.disp + tag, w - 4 - rightW), x + 4, yy, tcol);
    else Font.draw(c, fitText((adn ? '★ ' : '') + p.name + tag, w - 4 - rightW), x + 4, yy, tcol);
    if (listScore !== undefined) { const st = String(listScore); Font.draw(c, st, x + w - 4 - Font.width(st), yy, '#FF5555'); }
    else { const txt = p.local ? '本地' : (p.host && p.ping === 0 ? '房主' : typeof p.ping === 'number' ? p.ping + 'ms' : '…'); Font.draw(c, txt, x + w - 4 - Font.width(txt), yy, p.local ? '#A0C8FF' : (typeof p.ping === 'number' && p.ping > 300 ? '#FF8080' : '#80FF80')); }
  });
  fl.forEach((l, i) => { const t = Font.fmtFit(l, w - 4); Font.fmtDraw(c, t, x + Math.floor((w - Font.fmtWidth(t)) / 2), y + 15 + hh + lh + rows.slice(0, 12).length * rh + i * 9, '#FFFFFF'); });
};

// ---- sorting an inventory (a button on the window; not on a server's windows) ----
const sortKey = (st) => { const d = ITEMS[st.id]; const cat = d.armor ? 2 : d.durability ? 1 : d.food ? 4 : BLOCKS[d.block] ? 5 : 3; return cat * 100000 + st.id; };
function sortSlots(slots) {
  // merge stacks of the same item (same data), then order by kind and item
  const items = slots.map((s) => s.get()).filter(Boolean), merged = [];
  for (const st of items) {
    const same = merged.find((m) => m.id === st.id && m.count < maxStack(m.id) && JSON.stringify({ ...m, count: 0 }) === JSON.stringify({ ...st, count: 0 }));
    if (same) { const t = Math.min(maxStack(same.id) - same.count, st.count); same.count += t; st.count -= t; if (st.count) merged.push(st); }
    else merged.push(st);
  }
  merged.sort((a, b) => sortKey(a) - sortKey(b));
  slots.forEach((s, i) => s.set(merged[i] || null));
}
(() => {
  // (after the slots - every window draws them; subclasses have their own draw)
  const draw = ContainerScreen.prototype.drawSlots;
  ContainerScreen.prototype.drawSlots = function (ui) {
    draw.call(this, ui);
    if (this.net || this.game.net || this instanceof CreativeScreen) return;
    // (贴在窗口上边沿，像一个挂在窗口上的小页签：原来悬在窗口上方 2px 的空里，看着是两片浮在外面的黑块)
    const tab = (rr, label) => {
      const c2 = ui.ctx, hov2 = ui.hit(rr);
      c2.fillStyle = hov2 ? 'rgba(255,255,255,0.30)' : 'rgba(0,0,0,0.62)'; c2.fillRect(rr.x, rr.y, rr.w, rr.h);
      c2.fillStyle = 'rgba(255,255,255,0.55)'; c2.fillRect(rr.x, rr.y, rr.w, 1);
      Font.center(c2, label, rr.x + rr.w / 2, rr.y + 2, '#FFFFFF');
    };
    let sx = this.x + this.gw - 21, dx = this.x + this.gw - 45;
    const ty = this.y - 13;
    // 手机横屏配方书和合成窗并排时整块窗口贴右，右上角是触屏关闭按钮：页签挪到窗口左上角，避免互相压住
    const cr = ui.touch && ui.touch.closeRect ? ui.touch.closeRect() : null;
    if (cr && dx < cr.x + cr.w && dx + 45 > cr.x && ty < cr.y + cr.h && ty + 14 > cr.y) { dx = this.x + 2; sx = this.x + 24; }
    const r = this.sortRect = { x: sx, y: ty, w: 21, h: 14 };
    const hov = ui.hit(r);
    tab(r, '整理');
    const d = this.dexRect = { x: dx, y: ty, w: 22, h: 14 };
    tab(d, '图鉴');
    if (hov) ui.tooltip([{ text: '整理：合并同样的物品，按种类排好' }, { text: '（只整理背包里的格子；箱子里点箱子那半边）', color: '#A0A0A0' }], ui.mouse.x, ui.mouse.y);
  };
  // (clicks taken before the window's own handling: subclasses have their own mouseDown)
  const md = UI.prototype.mouseDown;
  UI.prototype.mouseDown = function (ev) {
    const sc = this.screen;
    if (!(sc instanceof ContainerScreen) || this.game.net || sc instanceof CreativeScreen) return md.call(this, ev);
    const [mx, my] = this.toGui(ev), hit = (r) => r && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h;
    if (hit(sc.dexRect)) { this.open(new ItemDexScreen(this.game, sc)); return; }
    if (hit(sc.sortRect)) { sc.sortNow(); return; }
    return md.call(this, ev);
  };
  ContainerScreen.prototype.sortNow = function () {
    {
      // the player's main inventory, or (a chest open) the chest's slots
      const own = this.slots.filter((s) => s.group === 'main'), other = this.slots.filter((s) => !s.group && !s.output && s.get !== undefined && !s.accept);
      sortSlots(other.length >= 9 ? other : own);
      if (this.changed) this.changed();
      Sound.click && Sound.click();
    }
  };
})();

// ---- a tool about to break: once, while it is held ----
(() => {
  const tick = Game.prototype.tick;
  Game.prototype.tick = function (...a) {
    const r = tick.apply(this, a);
    if (this.state === 'play' && this.tickCount % 10 === 0 && this.settings.durabilityWarn !== false) {
      const st = this.player && this.player.inv.held, d = st && ITEMS[st.id];
      if (d && d.durability && d.durability >= 32) {
        const left = d.durability - (st.dmg || 0);
        if (left <= Math.max(5, d.durability * 0.05) && st.warned !== left) { st.warned = left; this.ui.pinMessage(`${d.cn || d.key}快坏了：只剩 ${left} 点耐久`, 3000, '#FF8040'); }
      }
    }
    return r;
  };
})();

// ---- 物品图鉴: every item, searchable; how it is made (crafting, smelting) and what it is used in ----
class ItemDexScreen extends FormScreen {
  constructor(game, parent) {
    super(game, '物品图鉴', parent); this.titleY = 6; this.q = ''; this.page = 0; this.sel = null; this.rpage = 0;
    this.all = ITEMS.map((d, i) => d && i).filter((i) => i !== null && i !== undefined && ITEMS[i].key && !/^(air|.*_wall_.*|potted_.*)$/.test(ITEMS[i].key) && (ITEMS[i].creative !== false));
  }
  get pauses() { return this.game.state === 'play' && !this.game.net; }
  shown() {
    const q = this.q.trim().toLowerCase();
    return q ? this.all.filter((i) => { const d = ITEMS[i]; return d.key.includes(q) || (d.cn || '').includes(q); }) : this.all;
  }
  grid() {
    const u = this.game.ui;
    if (u.w < 320) {
      // 窄屏：上面全宽物品格子，下面留出详情/合成配方区，不再把详情挤在右边一条 78px 的缝里
      const cols = Math.max(4, Math.floor((u.w - 8) / 18)), x = Math.floor((u.w - cols * 18) / 2), y = 46;
      const rows = Math.max(3, Math.floor((u.h - 200) / 18));
      return { cols, rows, x, y, narrow: true, detailY: y + rows * 18 + 6 };
    }
    const cols = Math.max(4, Math.floor((u.w / 2 - 20) / 18)), rows = Math.max(3, Math.floor((u.h - 70) / 18));
    return { cols, rows, x: 10, y: 44, narrow: false };
  }
  layout() {
    const u = this.game.ui, G = this.grid(), n = G.cols * G.rows, pages = Math.max(1, Math.ceil(this.shown().length / n));
    this.page = clamp(this.page, 0, pages - 1);
    this.fields = {};
    this.addField('q', G.narrow ? 6 : 10, 20, G.narrow ? u.w - 12 : G.cols * 18, '', 24, (v) => { this.page = 0; return v; });
    if (G.narrow) {
      this.widgets = [
        { x: 6, y: u.h - 24, w: 26, h: 18, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: 36, y: u.h - 24, w: 26, h: 18, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
        { x: u.w - 66, y: u.h - 24, w: 60, h: 18, label: '完成', onClick: () => this.back() },
      ];
    } else {
      this.widgets = [
        { x: 10, y: u.h - 24, w: 30, h: 18, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: 44, y: u.h - 24, w: 30, h: 18, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
        { x: u.w - 70, y: u.h - 24, w: 60, h: 18, label: '完成', onClick: () => this.back() },
      ];
    }
    const R = this.recipes();
    if (R.length > 1) {
      if (G.narrow) {
        const ay = G.detailY, x2 = u.w - 6 - 24, x1 = x2 - 26;
        this.widgets.push(
          { x: x1, y: ay, w: 24, h: 18, label: '<', enabled: this.rpage > 0, onClick: () => { this.rpage--; } },
          { x: x2, y: ay, w: 24, h: 18, label: '>', enabled: this.rpage < R.length - 1, onClick: () => { this.rpage++; } },
        );
      } else this.widgets.push(
        { x: u.w / 2 + 10, y: u.h - 24, w: 30, h: 18, label: '<', enabled: this.rpage > 0, onClick: () => { this.rpage--; } },
        { x: u.w / 2 + 44, y: u.h - 24, w: 30, h: 18, label: '>', enabled: this.rpage < R.length - 1, onClick: () => { this.rpage++; } },
      );
    }
    this.focus('q');
  }
  back() { this.game.ui.hideInput(); if (this.parent) this.game.ui.open(this.parent); else this.game.ui.close(); }
  onEsc() { this.back(); }
  // the ways the selected item is made, then the recipes it goes into
  recipes() {
    const id = this.sel; if (id === null) return [];
    const out = [];
    for (const r of RECIPES) if (r.result === id) out.push({ kind: 'craft', r });
    for (const k in SMELTING) if (SMELTING[k].result === id) out.push({ kind: 'smelt', from: +k });
    if (SMELTING[id]) out.push({ kind: 'smeltInto', to: SMELTING[id].result });
    for (const r of RECIPES) if (r.result !== id && (r.type === 'shaped' ? Object.values(r.keys).some((a) => a.includes(id)) : r.ing.some((a) => a.includes(id)))) { out.push({ kind: 'use', r }); if (out.length > 60) break; }
    return out;
  }
  mouseDown(ui, mx, my, b) {
    const G = this.grid(), list = this.shown(), n = G.cols * G.rows;
    const i = Math.floor((mx - G.x) / 18), j = Math.floor((my - G.y) / 18);
    if (i >= 0 && i < G.cols && j >= 0 && j < G.rows && mx >= G.x) { const id = list[this.page * n + j * G.cols + i]; if (id !== undefined) { this.sel = id; this.rpage = 0; this.layout(); Sound.click && Sound.click(); return; } }
    // a slot of the recipe shown: that item
    if (this.slotHits) for (const h of this.slotHits) if (mx >= h.x && mx < h.x + 16 && my >= h.y && my < h.y + 16 && h.id !== undefined) { this.sel = h.id; this.rpage = 0; this.layout(); return; }
    super.mouseDown(ui, mx, my, b);
  }
  wheel(d) { const G = this.grid(), n = G.cols * G.rows, pages = Math.ceil(this.shown().length / n); this.page = clamp(this.page - d, 0, pages - 1); this.layout(); }
  drawExtra(ui) {
    const c = ui.ctx, G = this.grid(), list = this.shown(), n = G.cols * G.rows, nar = G.narrow;
    this.drawFields(ui);
    if (!this.q && this.field !== 'q') Font.draw(c, fitText('搜索物品（中文名或英文 id）', (nar ? ui.w - 12 : G.cols * 18) - 8), nar ? 10 : 14, 26, '#707070');
    c.fillStyle = 'rgba(0,0,0,0.4)'; c.fillRect(G.x - 1, G.y - 1, G.cols * 18 + 2, G.rows * 18 + 2);
    list.slice(this.page * n, this.page * n + n).forEach((id, k) => {
      const x = G.x + (k % G.cols) * 18, y = G.y + Math.floor(k / G.cols) * 18;
      if (id === this.sel) { c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x, y, 18, 18); }
      ui.drawItem({ id, count: 1 }, x + 1, y + 1);
    });
    Font.draw(c, fitText(`${list.length} 个物品`, nar ? 58 : 90), nar ? 66 : 80, ui.h - 19, '#A0A0A0');
    // the right half (or, on a narrow phone, the strip below the grid): the selected item
    const X = nar ? 6 : Math.floor(ui.w / 2) + 10, W = nar ? ui.w - 12 : ui.w - X - 10, dy = G.detailY || 58;
    this.slotHits = [];
    if (this.sel === null) { Font.draw(c, fitText('点左边的物品，看它怎么合成、能做什么', W), X, nar ? dy + 6 : 50, '#A0A0A0'); return; }
    const d = ITEMS[this.sel], R = this.recipes();
    const nameW = W - 20 - (nar && R.length > 1 ? 48 : 0);
    ui.drawItem({ id: this.sel, count: 1 }, X, nar ? dy : 24);
    Font.draw(c, fitText(d.cn || d.key, nameW), X + 20, nar ? dy + 1 : 24, '#FFFFFF');
    Font.draw(c, fitText('minecraft:' + d.key, nameW), X + 20, nar ? dy + 10 : 34, '#707070');
    if (!R.length) { Font.draw(c, fitText('不能合成：在世界里找到或者从生物身上获得', W), X, nar ? dy + 28 : 56, '#A0A0A0'); return; }
    this.rpage = clamp(this.rpage, 0, R.length - 1);
    const r = R[this.rpage], y0 = nar ? dy + 34 : 62, slot = (id, x, y) => { c.fillStyle = '#8B8B8B'; c.fillRect(x - 1, y - 1, 18, 18); if (id !== undefined && id !== null) { ui.drawItem({ id, count: 1 }, x, y); this.slotHits.push({ x, y, id }); } };
    const cyc = (arr) => arr && arr.length ? arr[Math.floor(performance.now() / 1000) % arr.length] : undefined; // (a tag: its items in turn)
    Font.draw(c, fitText({ craft: '合成（工作台）', smelt: '烧炼（熔炉）', smeltInto: '烧炼成', use: '可以用来做' }[r.kind] + `　${this.rpage + 1}/${R.length}`, W), X, nar ? dy + 22 : 50, '#FFD24A');
    if (r.kind === 'craft' || r.kind === 'use') {
      const rc = r.r;
      for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
        let id;
        if (rc.type === 'shaped') { const ch = rc.pattern[j] && rc.pattern[j][i]; id = ch && ch !== ' ' ? cyc(rc.keys[ch]) : undefined; }
        else { const k = j * 3 + i; id = rc.ing[k] ? cyc(rc.ing[k]) : undefined; }
        slot(id, X + i * 18, y0 + j * 18);
      }
      Font.draw(c, '→', X + 58, y0 + 22, '#FFFFFF');
      slot(rc.result, X + 72, y0 + 18); if (rc.count > 1) Font.draw(c, '×' + rc.count, X + 92, y0 + 22, '#FFFFFF');
    } else {
      slot(r.kind === 'smelt' ? r.from : this.sel, X, y0 + 18); Font.draw(c, '→ 熔炉 →', X + 22, y0 + 22, '#FFFFFF'); slot(r.kind === 'smelt' ? this.sel : r.to, X + 70, y0 + 18);
    }
    Font.draw(c, fitText('点格子里的物品可以查看它；带标签的格子会轮流显示能用的物品', W), X, y0 + 62, '#707070');
  }
}

// ---- the owner's quick switches in the room screen: keep inventory, day, clear weather, difficulty, PvP ----
(() => {
  // 房间规则快捷页：手机横屏高度放不下快捷按钮时，通过“房间规则…”进入
  class RoomRulesScreen extends MenuScreen {
    constructor(game, parent, roomScreen) { super(game, '房间规则'); this.parent = parent; this.room = roomScreen; this.pauses = false; this.titleY = 8; }
    layout() {
      const u = this.game.ui, cx = u.w / 2, bw = Math.min(220, u.w - 12), gap = u.h < 196 ? 2 : 4, rh = 20;
      const y0 = Math.max(24, Math.floor((u.h - 30 - (5 * rh + 4 * gap)) / 2));
      const g = this.game, S = this.room.quick || (this.room.quick = { keep: true, pvp: true, diff: 2 });
      const DF = ['peaceful', 'easy', 'normal', 'hard'], DN = ['和平', '简单', '普通', '困难'];
      const msg = (t) => { try { g.ui.message(t, '#55FF55'); } catch (e) { } };
      const cmd = (c, t) => { g.net.chat(c); msg(t); };
      const rule = (r, t) => { for (const d of ['overworld', 'the_nether', 'the_end']) g.net.chat('/execute in minecraft:' + d + ' run gamerule ' + r); msg(t); };
      const B = (i, label, onClick) => ({ x: cx - bw / 2, y: y0 + i * (rh + gap), w: bw, h: rh, label, onClick });
      const bbw = Math.min(200, u.w - 8);
      this.widgets = [
        B(0, () => '死亡不掉落：' + (S.keep ? '开' : '关'), () => { S.keep = !S.keep; rule('keep_inventory ' + S.keep, S.keep ? '死亡不掉落：开' : '死亡不掉落：关'); }),
        B(1, '设为白天', () => cmd('/time set day', '已经设成白天')),
        B(2, '设为晴天', () => cmd('/weather clear', '已经放晴')),
        B(3, () => '难度：' + DN[S.diff], () => { S.diff = (S.diff + 1) % 4; cmd('/difficulty ' + DF[S.diff], '难度：' + DN[S.diff]); }),
        B(4, () => '玩家互相伤害（PVP）：' + (S.pvp ? '开' : '关'), () => { S.pvp = !S.pvp; rule('pvp ' + S.pvp, S.pvp ? '玩家可以互相伤害' : '玩家不能互相伤害'); }),
        { x: Math.round((u.w - bbw) / 2), y: u.h - 28, w: bbw, h: 20, label: '返回房间', onClick: () => g.ui.open(this.parent) },
      ];
    }
    drawExtra(ui) {
      const S = this.room.quick || (this.room.quick = { keep: true, pvp: true, diff: 2 });
      Font.center(ui.ctx, fitText('死亡不掉落 / PVP 对三个维度一起生效', ui.w - 8), ui.w / 2, ui.h - 42, '#A0A0A0');
    }
    onEsc() { this.game.ui.open(this.parent); }
  }

  // (one row of the player list gives way to the switches; on very short landscape phones they move to a sub-page)
  RoomScreen.prototype.rows = function () {
    const own = !!(this.R && this.R.isOwner), h = this.game.ui.h;
    const reserve = own && h >= 204 ? 22 : 0;
    return Math.max(1, Math.floor((h - 52 - 96 - reserve) / 22));
  };
  const lay = RoomScreen.prototype.layout;
  RoomScreen.prototype.layout = function () {
    lay.call(this);
    const R = this.R, g = this.game;
    if (!R || !R.isOwner) return;
    const u = g.ui, cx = u.w / 2, cmd = (c, msg) => { g.net.chat(c); this.say(msg); };
    // (a game rule in all three dimensions: each has its own on the server - keep inventory was off in the Nether)
    const rule = (r, msg) => { for (const d of ['overworld', 'the_nether', 'the_end']) g.net.chat('/execute in minecraft:' + d + ' run gamerule ' + r); this.say(msg); };
    const S = this.quick || (this.quick = { keep: true, pvp: true, diff: 2 });
    const DF = ['peaceful', 'easy', 'normal', 'hard'], DN = ['和平', '简单', '普通', '困难'];
    if (u.w >= 320 && u.h >= 204) {
      const y = u.h - 76;
      this.widgets.push(
        { x: cx - 160, y, w: 62, h: 18, label: () => '死亡不掉落：' + (S.keep ? '开' : '关'), onClick: () => { S.keep = !S.keep; rule('keep_inventory ' + S.keep, S.keep ? '死亡不掉落：开' : '死亡不掉落：关'); } },
        { x: cx - 96, y, w: 40, h: 18, label: '白天', onClick: () => cmd('/time set day', '已经设成白天') },
        { x: cx - 54, y, w: 40, h: 18, label: '晴天', onClick: () => cmd('/weather clear', '已经放晴') },
        { x: cx - 12, y, w: 70, h: 18, label: () => '难度：' + DN[S.diff], onClick: () => { S.diff = (S.diff + 1) % 4; cmd('/difficulty ' + DF[S.diff], '难度：' + DN[S.diff]); } },
        { x: cx + 60, y, w: 50, h: 18, label: () => 'PVP：' + (S.pvp ? '开' : '关'), onClick: () => { S.pvp = !S.pvp; rule('pvp ' + S.pvp, S.pvp ? '玩家可以互相伤害' : '玩家不能互相伤害'); } },
      );
      return;
    }
    if (u.w < 320) {
      // 手机竖屏窄屏：单独一整行放在封禁/模组权限按钮上面
      this.widgets.push({ x: 4, y: u.h - 74, w: u.w - 8, h: 20, label: '房间规则…', tip: ['死亡不掉落、时间、天气、难度、PVP 快捷开关'], onClick: () => g.ui.open(new RoomRulesScreen(g, this, this)) });
      return;
    }
    // 短屏：左下放“房间规则…”，有封禁名单时把左下分成两格
    const open = () => g.ui.open(new RoomRulesScreen(g, this, this));
    const ban = this.widgets.find((w) => typeof w.label === 'string' && w.label.startsWith('封禁名单'));
    if (ban) {
      const I = this.info, n = (I && I.bans && I.bans.length) || 0;
      ban.x = cx - 160; ban.y = u.h - 52; ban.w = 72; ban.h = 20; ban.label = '封禁(' + n + ')…';
      this.widgets.push({ x: cx - 84, y: u.h - 52, w: 74, h: 20, label: '房间规则…', onClick: open });
    } else {
      this.widgets.push({ x: cx - 160, y: u.h - 52, w: 150, h: 20, label: '房间规则…', tip: ['死亡不掉落、时间、天气、难度、PVP 快捷开关'], onClick: open });
    }
  };
})();

// ---- a photo: the picture without the HUD, with the game's name and a QR code, to share or keep ----
const Photo = {
  async take(g) {
    const ui = g.ui, hide = ui.hideHud;
    ui.hideHud = true; ui.screen = null;
    g.render(1, performance.now());
    const src = g.canvas, W = 960, H = Math.round(W * src.height / src.width);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H + 64;
    const x = cv.getContext('2d');
    x.drawImage(src, 0, 0, W, H);
    ui.hideHud = hide;
    // the card's strip: the game's name, who took it, the QR code to play
    x.fillStyle = '#1B1B1B'; x.fillRect(0, H, W, 64);
    x.fillStyle = '#FFFFFF'; x.font = 'bold 22px sans-serif'; x.fillText(Lang.tr('OpusMC · 网页里的 Minecraft'), 16, H + 30);
    x.fillStyle = '#A0A0A0'; x.font = '15px sans-serif'; x.fillText(((typeof Account !== 'undefined' && Account.name) || '') + Lang.tr(' 拍摄 · 在 B站 搜索 OpusMC 就能玩'), 16, H + 52);
    try { const q = await Toy.qrCode('index.php', 120); if (q && q.base64) { const im = new Image(); await new Promise((r) => { im.onload = r; im.onerror = r; im.src = q.base64.startsWith('data:') ? q.base64 : 'data:image/png;base64,' + q.base64; }); x.fillStyle = '#FFFFFF'; x.fillRect(W - 62, H + 4, 56, 56); x.drawImage(im, W - 60, H + 6, 52, 52); } } catch (e) { }
    g.ui.open(new PhotoScreen(g, cv));
    Sound.ev && Sound.ev('ui.button.click', null, 1, 2);
  },
};
class PhotoScreen extends MenuScreen {
  constructor(game, cv) { super(game, null); this.cv = cv; this.pauses = !game.net; this.blurBg = false; this.bgDim = 0.6; this.note = ''; this.inToy = null; Toy.ready().then((v) => { this.inToy = v; if (this.game.ui.screen === this) this.layout(); }); }
  layout() {
    const u = this.game.ui, cx = u.w / 2, y = u.h - 26;
    if (u.w < 320) {
      const gap = 4, bw = Math.floor((u.w - 8 - gap * 2) / 3), x0 = 4;
      this.widgets = [
        { x: x0, y, w: bw, h: 20, gold: true, label: '分享', enabled: this.inToy === true, tip: this.inToy ? ['分享到 B站'] : ['在 B站 App 或网页里才能分享'], onClick: () => this.share() },
        { x: x0 + bw + gap, y, w: bw, h: 20, label: '保存图片', onClick: () => this.save() },
        { x: x0 + 2 * (bw + gap), y, w: u.w - 4 - (x0 + 2 * (bw + gap)), h: 20, label: '关闭', onClick: () => this.game.ui.close() },
      ];
      return;
    }
    this.widgets = [
      { x: cx - 152, y, w: 98, h: 20, gold: true, label: '分享', enabled: this.inToy === true, tip: this.inToy ? ['分享到 B站'] : ['在 B站 App 或网页里才能分享'], onClick: () => this.share() },
      { x: cx - 50, y, w: 98, h: 20, label: '保存图片', onClick: () => this.save() },
      { x: cx + 52, y, w: 100, h: 20, label: '关闭', onClick: () => this.game.ui.close() },
    ];
  }
  data() { return this.cv.toDataURL('image/jpeg', 0.88); }
  async share() { try { await Toy.sharePicture({ base64Data: this.data(), title: 'OpusMC 截图' }); this.note = '已打开分享'; Telemetry.count && Telemetry.count('photo_share'); } catch (e) { this.note = Toy.explain(e); } }
  async save() {
    if (this.inToy) { try { await Toy.saveImage({ base64Data: this.data() }); this.note = '已保存到相册'; return; } catch (e) { } }
    const a = document.createElement('a'); a.href = this.data(); a.download = 'OpusMC-' + Date.now() + '.jpg'; a.click(); this.note = '已下载';
  }
  drawExtra(ui) {
    const c = ui.ctx, W = ui.w - 40, H = Math.min(ui.h - 50, W * this.cv.height / this.cv.width), w = H * this.cv.width / this.cv.height;
    c.imageSmoothingEnabled = true; c.drawImage(this.cv, Math.round(ui.w / 2 - w / 2), 10, Math.round(w), Math.round(H)); c.imageSmoothingEnabled = false;
    if (this.note) Font.center(c, fitText(this.note, ui.w - 8), ui.w / 2, ui.h - 38, '#80FF80');
  }
  onEsc() { this.game.ui.close(); }
}

// ---- automatic quality: when even the lowest resolution can't keep up, see less far; back up when it can again ----
// (fewer pixels can't help a device held up by its CPU - DynRes.cpuBound: a phone like that never got to the lowest
// resolution and kept its render distance. The limit in effect - FramePacer.playLimit, 0 = the screen's rate. Not
// while AFK or under a pausing screen - those frames are held to 30 / 10 - nor for 2.5 s after: g.fps counts whole
// seconds)
(() => {
  let low = 0, good = 0, last = performance.now();
  setInterval(() => {
    const g = typeof game !== 'undefined' && game, s = g && g.settings, P = g && g.pacer;
    if (!g || !P || g.state !== 'play' || !s || s.autoQuality === false || !g.fps) { last = performance.now(); return; }
    const now = performance.now(), dt = now - last; last = now;
    if (P.afk || now - P.cappedT < 2500 || document.hidden) return;
    const target = Math.min(P.playLimit || 1000, P.hz, 60);
    const atMinRes = !s.dynRes || (typeof DynRes !== 'undefined' && (DynRes.scale <= 0.55 || DynRes.cpuBound));
    if (g.fps < target * 0.6 && atMinRes) { low += dt; good = 0; } else if (g.fps > target * 0.95) { good += dt; low = Math.max(0, low - dt); } else { low = Math.max(0, low - dt / 2); good = 0; }
    const base = s.autoDistBase || s.renderDist;
    if (low > 20000 && s.renderDist > 4) {
      s.autoDistBase = base; s.renderDist = Math.max(4, s.renderDist - 2); g.applySettings(); low = 0;
      g.ui.message(`画面有点卡：渲染距离自动降到 ${s.renderDist} 个区块（视频设置里可以关掉自动画质）`, '#FFAA00');
    } else if (good > 60000 && s.autoDistBase && s.renderDist < s.autoDistBase) {
      s.renderDist = Math.min(s.autoDistBase, s.renderDist + 2); g.applySettings(); good = 0;
      if (s.renderDist >= s.autoDistBase) delete s.autoDistBase;
      g.ui.message(`又流畅了：渲染距离回到 ${s.renderDist} 个区块`, '#AAAAAA');
    }
  }, 2000);
  // the switch, in the video settings
  const opts = OptionsListScreen.prototype.options;
  OptionsListScreen.prototype.options = function () {
    const list = opts.call(this);
    if (this.page !== 'video') return list;
    const s = this.game.settings, g = this.game;
    list.splice(1, 0, { label: () => '自动画质：' + (s.autoQuality === false ? '关' : '开'), tip: ['帧率长时间太低时自动降低渲染距离，流畅后再调回来'], onClick: () => { s.autoQuality = s.autoQuality === false; if (s.autoQuality === false && s.autoDistBase) { s.renderDist = s.autoDistBase; delete s.autoDistBase; g.applySettings(); } g.saveSettings(); } });
    return list;
  };
})();

// ---- play time, kept with the world and shown in the world list ----
(() => {
  const sw = Game.prototype.saveWorld;
  Game.prototype.saveWorld = async function (quiet) {
    if (this.worldMeta && this.state === 'play') { const now = performance.now(); this.worldMeta.playMs = (this.worldMeta.playMs || 0) + (now - (this.playFrom || now)); this.playFrom = now; }
    return sw.call(this, quiet);
  };
  const lw = Game.prototype.loadWorld;
  Game.prototype.loadWorld = function (...a) { this.playFrom = performance.now(); return lw.apply(this, a); };
  const de = WorldListScreen.prototype.drawExtra;
  WorldListScreen.prototype.drawExtra = function (ui) {
    de.call(this, ui);
    if (!this.worlds) return;
    const c = ui.ctx, cx = ui.w / 2, rowH = 36, x0 = Math.floor(cx - this.rowW / 2) + 2, top = this.listTop, bottom = this.listBottom, vis = Math.floor((bottom - top - 4) / rowH);
    c.save(); c.beginPath(); c.rect(0, top, ui.w, bottom - top); c.clip();
    this.shown().slice(this.scroll, this.scroll + vis + 1).forEach((w, i) => {
      if (!w.playMs) return;
      const m = Math.round(w.playMs / 60000), t = m < 60 ? `玩了 ${m} 分钟` : `玩了 ${Math.floor(m / 60)} 小时 ${m % 60} 分`;
      Font.draw(c, t, x0 + this.rowW - 8 - Font.width(t), top + 4 + i * rowH + 23, '#707070');
    });
    c.restore();
  };
})();

// ---- the title screen's scenes (UX_IDEAS.md 标题界面背景): chosen places, each with a time and weather; a small
// blurred picture of each, taken the first time it is shown, covers the moment before the world is built ----
const TITLE_SCENES = [
  { id: 'cherry', seed: '23', x: -312, z: -56, time: 1500 }, { id: 'birch', seed: '42', x: -312, z: -312, time: 3000 },
  { id: 'desert', seed: '11', x: -184, z: 136, time: 6000 }, { id: 'badlands', seed: '11', x: -312, z: -184, time: 11800 },
  { id: 'jungle', seed: '11', x: -120, z: 328, time: 4000, rain: true }, { id: 'flowers', seed: '100', x: 200, z: -184, time: 2500 },
  { id: 'meadow', seed: '77', x: 8, z: -312, time: 12300 }, { id: 'savanna', seed: '11', x: -312, z: 264, time: 11900 },
  { id: 'darkforest', seed: '42', x: -248, z: -248, time: 13200 }, { id: 'ocean', seed: '11', x: -184, z: -120, time: 5000 },
  { id: 'peaks', seed: '23', x: -120, z: 328, time: 23300 }, { id: 'slopes', seed: '23', x: -376, z: -120, time: 4500, rain: true },
  { id: 'stony', seed: '100', x: -120, z: -248, time: 18500 },
];
(() => {
  const SCENE_DEADLINE = 10000; // 垫场缩略图最多盖住 10 秒；超时强制淡出，慢设备也不会一直停在模糊图上
  const thumbs = new Map();
  const thumbOf = (id) => { if (!thumbs.has(id)) { let im = null; try { const d = localStorage.getItem('mcjs-scene2-' + id); if (d) { im = new Image(); im.src = d; } } catch (e) { } thumbs.set(id, im); } return thumbs.get(id); };
  const de = TitleScreen.prototype.drawExtra;
  TitleScreen.prototype.drawExtra = function (ui) {
    const g = this.game, S = g.titleScene;
    if (S) {
      if (!this.sceneT) this.sceneT = performance.now();
      const ready = !g.titleGround && g.world && g.world.chunks.size > 60, t = performance.now();
      const timedOut = t - this.sceneT > SCENE_DEADLINE; // 慢设备区块迟迟没加载完：超时也强制淡出垫场图，不一直糊着
      if ((ready || timedOut) && !this.readyT) { this.readyT = t; this.timedOut = timedOut; }
      const im = thumbOf(S.id), a = this.readyT ? Math.max(0, 1 - (t - this.readyT) / 1200) : 1;
      if (a > 0) {
        const c = ui.ctx; c.save(); c.globalAlpha = a;
        if (im && im.complete && im.naturalWidth) { c.imageSmoothingEnabled = true; c.drawImage(im, 0, 0, ui.w, ui.h); }
        else { c.fillStyle = '#0B0B12'; c.fillRect(0, 0, ui.w, ui.h); }
        c.restore();
      }
      // the picture for next time, a few seconds after the scene is up
      if (this.readyT && !this.timedOut && t - this.readyT > 5000 && !this.shot && !thumbOf(S.id)) {
        this.shot = true;
        try {
          g.ui.healGuard++; g.ui.screen = null; g.render(1, t);
          const cv = document.createElement('canvas'); cv.width = 384; cv.height = Math.round(384 * g.canvas.height / g.canvas.width);
          const x = cv.getContext('2d'); x.filter = 'blur(1px)'; x.drawImage(g.canvas, 0, 0, cv.width, cv.height);
          localStorage.setItem('mcjs-scene2-' + S.id, cv.toDataURL('image/jpeg', 0.8));
        } catch (e) { } finally {
          g.ui.healGuard--;
          // render 或截图中途抛错时也要把标题界面恢复；仅当界面仍被清空时复位，避免覆盖这期间刚打开的子界面
          if (g.ui.screen === null) g.ui.screen = this;
        }
      }
    }
    return de.call(this, ui);
  };
})();

// ---- phones have no B / G / J / F2: the quick chat panel carries them ----
(() => {
  const lay = QuickChatScreen.prototype.layout;
  QuickChatScreen.prototype.layout = function () {
    lay.call(this);
    const u = this.game.ui, cx = u.w / 2, g = this.game, y = u.h - 52;
    const w = u.w < 320 ? Math.floor((u.w - 8 - 9) / 4) : 70;
    const tools = [
      [g.net ? '标记这里' : '加路标', () => { g.ui.close(); Marks.place(g); }],
      ['路标…', () => g.ui.open(new WaypointScreen(g))],
      ['物品图鉴', () => g.ui.open(new ItemDexScreen(g, null))],
      ['拍照', () => { g.ui.close(); setTimeout(() => Photo.take(g), 50); }],
    ];
    tools.forEach(([label, fn], i) => this.widgets.push({ x: u.w < 320 ? 4 + i * (w + 3) : cx - (tools.length * (w + 4)) / 2 + i * (w + 4), y: u.w < 320 ? u.h - 50 : y, w, h: 20, label, onClick: fn }));
  };
})();
