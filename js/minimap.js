'use strict';
// ---------------------------------------------------------------------------
// 小地图（HUD，参考 Xaero's Minimap 的网页实现）+ 种子地图查看器（2D / 3D）
//  - 小地图只读取本机已加载的区块：表面方块 → 原版地图配色（mapColorOf / MAP_PAL）+ 高度坡面明暗
//  - 种子地图查看器用世界生成器（GenPool 的 seedmap 任务）按种子直接算群系和地表高度：
//    可输种子、拖动平移、滚轮缩放、切换主世界/下界/末地、切 2D/3D、定位结构
// ---------------------------------------------------------------------------

// 群系配色（按群系名）
const MM_BIOME_COLORS = {
  ocean: '#2f55a3', deep_ocean: '#213f80', cold_ocean: '#3a4f8e', deep_cold_ocean: '#283a6e', frozen_ocean: '#4b6bb0', deep_frozen_ocean: '#2b3d70',
  lukewarm_ocean: '#2f5fae', deep_lukewarm_ocean: '#2b4a96', warm_ocean: '#3378c2', river: '#3a66b6', frozen_river: '#5c7cbf',
  beach: '#e2d8a4', snowy_beach: '#e1e9e1', stony_shore: '#9b9a92',
  plains: '#7aad49', sunflower_plains: '#92b84c', forest: '#4f923b', flower_forest: '#70b248', birch_forest: '#88b25e', old_growth_birch_forest: '#7ca750',
  dark_forest: '#2f6d2b', taiga: '#507c5c', snowy_taiga: '#829c8d', old_growth_pine_taiga: '#4f6f49', old_growth_spruce_taiga: '#405e3c',
  jungle: '#318c2d', sparse_jungle: '#4f9136', bamboo_jungle: '#519f3c',
  savanna: '#aaa250', savanna_plateau: '#9e9648', windswept_savanna: '#8d8b50', windswept_hills: '#69845f', windswept_forest: '#58885c',
  windswept_gravelly_hills: '#908f87', stony_peaks: '#a4a39e', jagged_peaks: '#cbd6df', frozen_peaks: '#d9e5f0', snowy_slopes: '#d7e4eb',
  meadow: '#80b24d', cherry_grove: '#e8a9c6', grove: '#9cb5a7', snowy_plains: '#eaf2f4', ice_spikes: '#d0e7f6', pale_garden: '#8f9c8c', dappled_forest: '#5c9646',
  desert: '#ddb45d', badlands: '#c87c46', wooded_badlands: '#a6693d', eroded_badlands: '#b6683e',
  swamp: '#3f5b35', mangrove_swamp: '#507c4d', mushroom_fields: '#8b708f',
  nether_wastes: '#7b2c20', soul_sand_valley: '#5b3b35', crimson_forest: '#8d2f4b', warped_forest: '#2d817a', basalt_deltas: '#4b4349',
  the_end: '#dedba8', end_barrens: '#d9d6a4', end_highlands: '#e3e0af', end_midlands: '#d8d59e', small_end_islands: '#dcd9a6', the_void: '#101018',
  deep_dark: '#17464c', dripstone_caves: '#8b6b5b', lush_caves: '#3d8c47', sulfur_caves: '#9c8c3e', ice_caves: '#a0c1d7',
};
const MM_COL_CACHE = new Map();
function mmBiomeRGB(name) {
  let v = MM_COL_CACHE.get(name);
  if (v) return v;
  const hex = MM_BIOME_COLORS[name];
  if (hex) { const n = parseInt(hex.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  else {
    // 未知群系：用名字哈希出一个稳定但偏自然的颜色（偏绿/土色）
    let h = 0; for (let i = 0; i < String(name).length; i++) h = (Math.imul(h, 31) + String(name).charCodeAt(i)) | 0;
    v = [90 + ((h >> 8) & 63), 110 + ((h >> 16) & 63), 70 + ((h >> 4) & 47)];
  }
  MM_COL_CACHE.set(name, v);
  return v;
}
function mmShadeStr(rgb, shade) {
  // shade: -1..1 → 明暗倍率 0.62..1.38
  const f = 1 + shade * 0.38;
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * f))), g = Math.max(0, Math.min(255, Math.round(rgb[1] * f))), b = Math.max(0, Math.min(255, Math.round(rgb[2] * f)));
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// ============================== HUD 小地图 =================================
const MM_N = 128;
const Minimap = {
  cv: null, ctx: null, img: null, data: null, order: null,
  on(g) { if (!g || !g.settings) return false; return g.settings.minimap !== false; },
  rect(ui) { return mmRect(ui); },
  rowsDone: 0, ready: false, dirty: true, pendingPut: false,
  anchorX: 0, anchorZ: 0, step: 1, zoom: 0, dim: '', worldId: '', rev: -1, lastBuildAt: 0, lastPut: 0, putDirty: false,
  init() {
    if (this.cv) return;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = MM_N;
    this.ctx = this.cv.getContext('2d');
    this.img = this.ctx.createImageData(MM_N, MM_N);
    this.data = this.img.data;
    this.order = [];
    for (let d = 0; d < MM_N / 2; d++) { this.order.push(MM_N / 2 + d); this.order.push(MM_N / 2 - 1 - d); }
  },
  begin(g, ax, az, zoom, step, worldId) {
    this.init();
    this.anchorX = ax; this.anchorZ = az; this.zoom = zoom; this.step = step; this.dim = g.dim || 'overworld'; this.worldId = worldId;
    this.rowsDone = 0; this.ready = false; this.dirty = false; this.lastBuildAt = performance.now();
    this.rev = g.world.__mmRev | 0;
    const d = this.data; for (let i = 3; i < d.length; i += 4) d[i] = 0; // 透明（未加载/未探索）
  },
  // 单个方块柱的颜色（原版地图配色 + 坡面明暗），返回 [r,g,b,a] 写入
  colOf(g, wx, wz, prevH) {
    const w = g.world;
    if (!w.isLoaded(wx, wz)) return null;
    let y = w.surfaceY(wx, wz), id = 0, meta = 0;
    const nether = this.dim === 'nether';
    let guard = 0;
    do {
      id = w.getBlock(wx, y, wz); meta = w.getMeta(wx, y, wz);
      if (nether && id && BLOCKS[id] && BLOCKS[id].key === 'bedrock') { id = 0; y--; guard++; continue; }
      if (!id || mapColorOf(id, 0) === 0) { y--; guard++; continue; }
      break;
    } while (y > 0 && guard < 160);
    if (y <= 0 || !id) return null;
    const col = mapColorOf(id, meta);
    if (!col) return null;
    const isWater = typeof WATER !== 'undefined' && id === WATER;
    let br;
    if (isWater) br = 2;
    else { const dd = (y - prevH) * 4 / (this.step + 4); br = dd > 0.6 ? 2 : dd < -0.6 ? 0 : 1; }
    const src = MAP_PAL && MAP_PAL[col * 4 + br];
    if (!src) return { c: [110, 110, 110, 255], y };
    return { c: [src[0], src[1], src[2], 255], y };
  },
  buildStep(g, budgetMs) {
    if (this.rowsDone >= MM_N || !g.world) return;
    const t0 = performance.now(), d = this.data, N = MM_N, step = this.step;
    const wx0 = Math.round(this.anchorX) - (N >> 1) * step, wz0 = Math.round(this.anchorZ) - (N >> 1) * step;
    let changed = false;
    while (this.rowsDone < N && performance.now() - t0 < budgetMs) {
      const py = this.order[this.rowsDone++], wz = wz0 + py * step;
      let prevH = 0;
      for (let px = 0; px < N; px++) {
        const wx = wx0 + px * step;
        const r = this.colOf(g, wx, wz, prevH);
        const k = (py * N + px) * 4;
        if (!r) { d[k + 3] = 0; }
        else { prevH = r.y; const c = r.c; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; }
        changed = true;
      }
    }
    if (changed) this.putDirty = true;
    if (this.rowsDone >= N) this.ready = true;
    const now = performance.now();
    if (this.putDirty && (now - this.lastPut > 40 || this.rowsDone >= N)) { this.ctx.putImageData(this.img, 0, 0); this.lastPut = now; this.putDirty = false; }
  },
};

// 小地图在 HUD 上的位置与尺寸（右上角；F3 调试开启时右下角）——手机端点击判定、其它 HUD 避让也用这个
function mmRect(ui) {
  const s = ui.game.settings || {};
  const sw = ui.w, sh = ui.h;
  const size = Math.round(Math.max(36, Math.min(72, Math.min(sw, sh) * 0.30)) * Math.max(0.7, Math.min(1.6, Number(s.minimapSize) || 1)));
  const margin = 4;
  let x = sw - size - margin, y = margin;
  if (ui.debug) { x = sw - size - margin; y = sh - size - margin - 2; }
  if (x < 2) x = 2; if (y < 2) y = 2;
  const sf = ui.safe ? ui.safe() : null;
  if (sf) { if (sf.r) x = Math.min(x, sw - size - (sf.r || 0) - 2); if (sf.t) y = Math.max(y, (sf.t || 0) + 2); if (sf.b) y = Math.min(y, sh - size - (sf.b || 0) - 2); }
  return { x: Math.round(x), y: Math.round(y), w: size, h: size };
}

function mmShape(c, x, y, s, round) {
  c.beginPath();
  if (round) c.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2);
  else {
    const r = Math.min(4, s / 8);
    c.moveTo(x + r, y); c.lineTo(x + s - r, y); c.quadraticCurveTo(x + s, y, x + s, y + r);
    c.lineTo(x + s, y + s - r); c.quadraticCurveTo(x + s, y + s, x + s - r, y + s);
    c.lineTo(x + r, y + s); c.quadraticCurveTo(x, y + s, x, y + s - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y); c.closePath();
  }
}

function mmDrawHud(ui) {
  const g = ui.game, p = g.player, s = g.settings, c = ui.ctx;
  if (!p || !g.world || !p.pos) return;
  if (s.minimap === false) return;
  if (ui.hideHud || (ui.screen && !ui.screen.isChat)) return;
  try {
    Minimap.init();
    const zoom = Math.max(1, Math.min(4, Math.round(Number(s.minimapZoom) || 2))), step = 1 << (zoom - 1);
    const wmeta = g.worldMeta || {};
    const worldId = String(wmeta.id || '') + '|' + String((g.world && g.world.seed) || '') + '|' + (g.world.gen2 ? 'g2' : 'g1');
    const ax = Math.floor(p.pos[0]), az = Math.floor(p.pos[2]);
    const now = performance.now();
    const far = Math.abs(ax - Minimap.anchorX) > step * 2 || Math.abs(az - Minimap.anchorZ) > step * 2;
    const changed = !Minimap.cv || Minimap.dim !== (g.dim || 'overworld') || Minimap.zoom !== zoom || Minimap.worldId !== worldId || far
      || Minimap.rev !== (g.world.__mmRev | 0) || (Minimap.ready && now - Minimap.lastBuildAt > 1500);
    if (changed) Minimap.begin(g, ax, az, zoom, step, worldId);
    Minimap.buildStep(g, 2.2);

    const sw = ui.w, sh = ui.h;
    const round = !!s.minimapRound;
    const R0 = mmRect(ui), size = R0.w, x = R0.x, y = R0.y;

    c.save();
    mmShape(c, x, y, size, round);
    c.save(); c.clip();
    c.fillStyle = 'rgba(14,18,26,0.72)'; c.fillRect(x, y, size, size);
    const cxS = x + size / 2, cyS = y + size / 2, pscale = size / MM_N, rot = !!s.minimapRotate;
    const ox = ((p.pos[0] - (Minimap.anchorX + 0.5)) / step) * pscale;
    const oz = ((p.pos[2] - (Minimap.anchorZ + 0.5)) / step) * pscale;
    c.save();
    c.translate(cxS, cyS); if (rot) c.rotate(p.yaw || 0);
    c.imageSmoothingEnabled = false;
    c.drawImage(Minimap.cv, -size / 2 - ox, -size / 2 - oz, size, size);
    // 实体雷达：敌对红、被动绿、其他玩家青白
    if (s.minimapEntities !== false && g.entities && g.entities.length) {
      const lim = size / 2 + 4;
      for (const e of g.entities) {
        if (!e || e.dead || e === p || !e.pos) continue;
        if (typeof ItemEntity !== 'undefined' && (e instanceof ItemEntity || (typeof ExperienceOrb !== 'undefined' && e instanceof ExperienceOrb))) continue;
        const dx = ((e.pos[0] - p.pos[0]) / step) * pscale, dz = ((e.pos[2] - p.pos[2]) / step) * pscale;
        if (Math.abs(dx) > lim || Math.abs(dz) > lim) continue;
        let col = '#7CFC5A', r = 1.2;
        const isPlayer = (typeof NetPlayer !== 'undefined' && e instanceof NetPlayer) || (typeof GuestAvatar !== 'undefined' && e instanceof GuestAvatar) || (e.remote && e.name);
        if (isPlayer) { col = '#6FE6FF'; r = 1.8; }
        else {
          const t = (typeof MOB_TYPES !== 'undefined' && e.type && MOB_TYPES[e.type]) || e.T;
          if (t && t.hostile) { col = '#FF5A4A'; r = 1.4; }
          else if (e.type === 'ender_dragon' || e.type === 'wither' || e.type === 'elder_guardian') { col = '#FF35C8'; r = 2; }
        }
        c.fillStyle = '#000'; c.beginPath(); c.arc(dx, dz, r + 0.6, 0, 6.3); c.fill();
        c.fillStyle = col; c.beginPath(); c.arc(dx, dz, r, 0, 6.3); c.fill();
      }
    }
    c.restore();
    // 玩家箭头（始终在中心，指向前方）
    c.save(); c.translate(cxS, cyS); c.rotate(rot ? 0 : -(p.yaw || 0));
    c.beginPath(); c.moveTo(0, -3.8); c.lineTo(2.7, 2.9); c.lineTo(0, 1.5); c.lineTo(-2.7, 2.9); c.closePath();
    c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.85)'; c.stroke();
    c.restore();
    // 方位 N（旋转小地图时跟着转）
    const yaw = p.yaw || 0, nx = rot ? Math.sin(yaw) : 0, ny = rot ? -Math.cos(yaw) : -1;
    const nxp = cxS + nx * (size / 2 - 6), nyp = cyS + ny * (size / 2 - 6);
    Font.center(c, 'N', nxp + 1, nyp + 1, '#000000', false);
    Font.center(c, 'N', nxp, nyp, '#FF6B6B', false);
    c.restore(); // clip
    // 边框
    mmShape(c, x + 0.5, y + 0.5, size - 1, round);
    c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.9)'; c.stroke();
    mmShape(c, x + 1.5, y + 1.5, size - 3, round);
    c.strokeStyle = 'rgba(200,210,225,0.35)'; c.stroke();
    c.restore();
    // 坐标
    if (s.minimapCoords !== false) {
      const yy = Math.floor(p.pos[1] + (g.world.minY || 0));
      const txt = Math.floor(p.pos[0]) + ' / ' + yy + ' / ' + Math.floor(p.pos[2]);
      const ty = (y + size + 2 + 9 <= sh) ? y + size + 2 : Math.max(2, y - 11);
      const tw = Font.width(txt) + 4, tx = Math.max(1, Math.min(sw - tw - 1, x + size / 2 - tw / 2));
      c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(tx, ty - 1, tw, 10);
      Font.center(c, txt, x + size / 2, ty, '#E8ECF2', false);
    }
  } catch (err) {
    // 小地图出错不能影响游戏主画面
    try { if (!mmDrawHud.warned) { mmDrawHud.warned = true; console.warn('minimap:', err); } } catch (e) { }
  }
}

// 接入 HUD 绘制（放在原 drawHUD 之后）
(() => {
  if (typeof UI === 'undefined' || UI.__mmHud) return;
  UI.__mmHud = true;
  const hud = UI.prototype.drawHUD;
  UI.prototype.drawHUD = function () {
    const r = hud.apply(this, arguments);
    try { if (this.game && this.game.state === 'play' && this.game.player && !this.hideHud) mmDrawHud(this); } catch (e) { }
    return r;
  };
})();
// 方块改动后让小地图尽快重画
(() => {
  if (typeof World === 'undefined' || World.__mmRevHook) return;
  World.__mmRevHook = true;
  const sb = World.prototype.setBlock;
  World.prototype.setBlock = function () {
    this.__mmRev = (this.__mmRev | 0) + 1;
    return sb.apply(this, arguments);
  };
})();

// ============================== 种子地图查看器 ==============================
const SM_DIMS = ['overworld', 'nether', 'end'];
const SM_DIM_CN = { overworld: '主世界', nether: '下界', end: '末地' };
const SM_LOCATE = {
  overworld: [['village', '村庄'], ['pillager_outpost', '前哨站'], ['ancient_city', '远古城市'], ['trial_chambers', '试炼密室'], ['monument', '海底神殿'], ['mansion', '林地府邸'], ['ruined_portal', '废弃传送门'], ['desert_pyramid', '沙漠神殿'], ['jungle_pyramid', '丛林神庙'], ['swamp_hut', '女巫小屋'], ['igloo', '雪屋']],
  nether: [['fortress', '下界要塞'], ['bastion_remnant', '堡垒遗迹'], ['ruined_portal', '废弃传送门']],
  end: [['end_city', '末地城']],
};
const SM_MARK_COLORS = ['#FFD24A', '#FF6B4A', '#6FD3FF', '#9CFF5A', '#FF7AD9', '#FFE97A', '#B98CFF', '#FFA24A'];

class SeedMapScreen extends MenuScreen {
  constructor(game, parent, opts) {
    super(game, '');
    opts = opts || {};
    this.parent = parent || null;
    this.pauses = game.state === 'play';
    this.blurBg = false; this.bgDim = 0.86; this.bgDirt = false;
    const s = game.settings || {};
    const wm = game.worldMeta;
    let seed = opts.seed;
    if (seed === undefined) {
      if (game.state === 'play' && (wm && wm.seed !== undefined)) seed = String(wm.seed);
      else if (game.world && game.world.seedStr) seed = String(game.world.seedStr);
      else seed = s.seedMapSeed || '12345';
    }
    this.seed = String(seed === '' || seed === undefined ? '12345' : seed);
    this.seedNum = parseSeed(this.seed || '0');
    this.dim = (opts.dim && SM_DIMS.includes(opts.dim)) ? opts.dim : (SM_DIMS.includes(s.seedMapDim) ? s.seedMapDim : 'overworld');
    this.mode = (opts.mode || (s.seedMap3d ? '3d' : '2d')) === '3d' ? '3d' : '2d';
    const p = game.player;
    this.view = { cx: 0, cz: 0 };
    if (game.state === 'play' && p && p.pos) { this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]); }
    else if (wm && wm.spawn) { this.view.cx = Math.floor(wm.spawn[0] || 0); this.view.cz = Math.floor(wm.spawn[2] || 0); }
    this.ppb = this.mode === '3d' ? 1.5 : 1.8; // 每方块占多少逻辑像素
    this.yaw3 = -0.65; this.tilt3 = 0.62;
    this.grid = null; this.gkey = ''; this.inflight = false; this.lastKey = ''; this.lastReq = 0;
    this.pool = null; this.poolSeed = '';
    this.markers = []; this.locIdx = 0; this.locBusy = false;
    this.note = ''; this.noteAt = 0; this.drag = null;
    this.s3d = null; this.s3dDirty = true; this.s3dKey = '';
    this.R = { x: 4, y: 26, w: 300, h: 150 };
    this.t0 = performance.now();
    this.closed = false;
  }
  layout() {
    const u = this.game.ui, w = u.w, h = u.h;
    const bh = 18, gap = 2, y2 = h - bh - 3, y1 = y2 - bh - gap;
    this.R = { x: 4, y: 26, w: Math.max(40, w - 8), h: Math.max(40, y1 - 28) };
    const bw = Math.floor((w - 8 - 3 * gap) / 4);
    const bx = (i) => 4 + i * (bw + gap);
    const fit = (t, n) => (typeof fitText === 'function' ? fitText(t, n) : t);
    const b = (i, row, label, fn, tip) => ({ x: bx(i), y: row === 1 ? y1 : y2, w: bw, h: bh, label: typeof label === 'function' ? () => fit(label(), bw - 4) : fit(label, bw - 4), onClick: fn, tip });
    this.widgets = [
      b(0, 1, () => '种子:' + this.seed, () => this.promptSeed(), ['点击输入世界种子（数字或文字都可以，文字会按原版一样哈希）']),
      b(1, 1, () => '维度:' + SM_DIM_CN[this.dim], () => this.cycleDim(), ['主世界 / 下界 / 末地 循环切换']),
      b(2, 1, () => this.mode === '3d' ? '视图:3D' : '视图:2D', () => this.toggleMode(), ['2D 平面群系图 / 3D 立体高度图', '3D 里左键拖动旋转，右键拖动平移']),
      b(3, 1, () => '找:' + this.locLabel(), () => this.locateNext(), ['定位最近的结构并在地图上标出来（点一次换一种）']),
      b(0, 2, '缩小 -', () => this.zoomBy(1 / 1.3), ['缩小地图（也可用鼠标滚轮）']),
      b(1, 2, '放大 +', () => this.zoomBy(1.3), ['放大地图（也可用鼠标滚轮）']),
      b(2, 2, '回中', () => this.recenter(), ['回到玩家位置（标题画面下回到 0, 0）']),
      b(3, 2, '关闭', () => this.closeScreen(), ['关闭种子地图（Esc）']),
    ];
  }
  closeScreen() {
    const g = this.game;
    if (this.parent) g.ui.open(this.parent); else g.ui.close();
  }
  onEsc() { if (this.game.ui.inputBox) { this.game.ui.hideInput(); return; } this.closeScreen(); }
  close() {
    this.closed = true;
    try { this.game.ui.hideInput(); } catch (e) { }
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } this.pool = null; }
  }
  say(text) { this.note = String(text || ''); this.noteAt = performance.now(); }
  // ---- 状态切换 ----
  promptSeed() {
    const u = this.game.ui, w = u.w;
    const bw = Math.min(170, w - 8), x = Math.max(4, Math.floor(w / 2 - bw / 2));
    this.seedDraft = this.seed;
    u.showInput(x, 5, bw, 12, this.seed, () => this.applySeed(this.seedDraft), { onInput: (v) => { this.seedDraft = v; }, onEsc: () => { u.hideInput(); }, max: 32 });
  }
  applySeed(v) {
    this.game.ui.hideInput();
    const raw = String(v == null ? '' : v).trim();
    this.seed = raw || '0';
    const s = this.game.settings || (this.game.settings = {});
    s.seedMapSeed = this.seed; try { this.game.saveSettings(); } catch (e) { }
    this.seedNum = parseSeed(this.seed);
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } this.pool = null; this.poolSeed = ''; }
    this.grid = null; this.gkey = ''; this.lastKey = ''; this.inflight = false;
    this.markers = []; this.s3dDirty = true; this.s3dKey = '';
    this.say('种子已设为 ' + this.seed + '（' + this.seedNum + '）');
  }
  cycleDim() {
    this.dim = SM_DIMS[(SM_DIMS.indexOf(this.dim) + 1) % SM_DIMS.length];
    const s = this.game.settings || (this.game.settings = {}); s.seedMapDim = this.dim; try { this.game.saveSettings(); } catch (e) { }
    this.markers = []; this.locIdx = 0; this.lastKey = ''; this.s3dDirty = true;
    this.say('已切换到' + SM_DIM_CN[this.dim]);
  }
  toggleMode() {
    this.mode = this.mode === '3d' ? '2d' : '3d';
    const s = this.game.settings || (this.game.settings = {}); s.seedMap3d = this.mode === '3d'; try { this.game.saveSettings(); } catch (e) { }
    this.ppb = this.mode === '3d' ? 1.5 : 1.8;
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  zoomBy(f) {
    const min = this.mode === '3d' ? 0.35 : 0.25, max = this.mode === '3d' ? 8 : 16;
    this.ppb = Math.max(min, Math.min(max, this.ppb * f));
    this.s3dDirty = true;
  }
  recenter() {
    const g = this.game, p = g.player;
    if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) { this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]); }
    else { const wm = g.worldMeta; this.view.cx = wm && wm.spawn ? Math.floor(wm.spawn[0] || 0) : 0; this.view.cz = wm && wm.spawn ? Math.floor(wm.spawn[2] || 0) : 0; }
    this.say('已回到中心 (0, 0)');
  }
  locList() { return SM_LOCATE[this.dim] || []; }
  locLabel() { const l = this.locList(), e = l[this.locIdx % l.length]; return e ? e[1] : '结构'; }
  locateNext() {
    const list = this.locList(); if (!list.length) return;
    const [key, cn] = list[this.locIdx % list.length];
    this.locIdx = (this.locIdx + 1) % list.length;
    if (this.locBusy) return;
    this.ensurePool();
    this.locBusy = true; this.say('正在找最近的' + cn + '…');
    const cx = Math.floor(this.view.cx) >> 4, cz = Math.floor(this.view.cz) >> 4;
    const done = (m) => {
      this.locBusy = false;
      if (this.closed) return;
      if (m && m.type === 'locate' && m.r) {
        const r = m.r, col = SM_MARK_COLORS[(this.markers.length % SM_MARK_COLORS.length)];
        this.markers.push({ x: r.x, z: r.z, y: r.y, name: cn, key, col });
        this.view.cx = Math.round(r.x); this.view.cz = Math.round(r.z);
        this.lastKey = ''; this.s3dDirty = true;
        this.say(`找到${cn}：[${r.x}, ~, ${r.z}]（距离 ${Math.round(r.d || 0)} 格）`);
      } else if (m && m.type === 'error') this.say('定位失败：' + String(m.message || '').split('\n')[0]);
      else this.say('附近找不到' + cn);
    };
    try { this.pool.request({ type: 'locate', name: key, cx, cz, dim: this.dim }, done); }
    catch (e) { this.locBusy = false; this.say('定位失败：' + (e && e.message || e)); }
  }
  ensurePool() {
    const seed = String(this.seedNum);
    if (this.pool && this.poolSeed === seed) return;
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } }
    this.poolSeed = seed;
    try { this.pool = new GenPool(seed, ''); }
    catch (e) { this.pool = null; this.say('生成器不可用：' + (e && e.message || e)); }
  }
  // ---- 地图数据请求 ----
  desired(ui) {
    const R = this.R;
    const blocksW = R.w / this.ppb, blocksH = R.h / this.ppb;
    const maxCells = this.mode === '3d' ? 40 : 72;
    let step = 1; while (blocksW / step > maxCells || blocksH / step > maxCells) step <<= 1;
    const cols = Math.max(2, Math.min(90, Math.ceil(blocksW / step) + 2)), rows = Math.max(2, Math.min(90, Math.ceil(blocksH / step) + 2));
    const x0 = Math.floor((this.view.cx - blocksW / 2) / step) * step, z0 = Math.floor((this.view.cz - blocksH / 2) / step) * step;
    return { type: 'seedmap', x0, z0, step, cols, rows, dim: this.dim, heights: true, key: [this.seedNum, this.dim, step, x0, z0, cols, rows].join('|') };
  }
  tickRequest(ui) {
    if (this.drag) return;
    const q = this.desired(ui), now = performance.now();
    if (q.key === this.gkey || q.key === this.lastKey) return;
    if (this.inflight) return;
    if (now - this.lastReq < 140) return;
    this.ensurePool(); if (!this.pool) return;
    this.inflight = true; this.lastKey = q.key; this.lastReq = now;
    const key = q.key;
    try {
      this.pool.request(q, (m) => {
        this.inflight = false;
        if (this.closed) return;
        if (m && m.type === 'seedmap') {
          // 只接受和当前请求同样的；不同（拖动中过时了）也留着画，但下次会立刻再请求新的
          if (key === this.lastKey) { this.grid = m; this.gkey = key; this.s3dDirty = true; }
        } else if (m && m.type === 'error') {
          this.say('地图生成失败：' + String(m.message || '').split('\n')[0]);
        }
      });
    } catch (e) { this.inflight = false; this.say('地图请求失败：' + (e && e.message || e)); }
  }
  // ---- 输入 ----
  inMap(mx, my) { const R = this.R; return mx >= R.x && mx < R.x + R.w && my >= R.y && my < R.y + R.h; }
  mouseDown(ui, mx, my, button, shift) {
    if (this.inMap(mx, my) && !ui.inputBox) {
      const pan = button === 2 || (button === 0 && (this.mode !== '3d' || shift));
      if (button === 0 || button === 2) {
        this.drag = { mx, my, cx: this.view.cx, cz: this.view.cz, yaw: this.yaw3, tilt: this.tilt3, pan };
        return;
      }
    }
    super.mouseDown(ui, mx, my, button, shift);
  }
  mouseMove(ui, mx, my) {
    const d = this.drag;
    if (d) {
      const yaw = this.mode === '3d' ? d.yaw : 0;
      if (!d.pan && this.mode === '3d') {
        this.yaw3 = d.yaw + (mx - d.mx) * 0.008;
        this.tilt3 = Math.max(0.3, Math.min(1.15, d.tilt + (my - d.my) * 0.004));
        this.s3dDirty = true;
      } else {
        const sx = -(mx - d.mx) / this.ppb, sy = -(my - d.my) / (this.ppb * (this.mode === '3d' ? Math.max(0.3, this.tilt3) : 1));
        const cos = Math.cos(yaw), sin = Math.sin(yaw);
        const dx = sx * cos + sy * sin, dz = -sx * sin + sy * cos;
        this.view.cx = d.cx + dx; this.view.cz = d.cz + dz;
        this.s3dDirty = true;
      }
      return;
    }
    super.mouseMove(ui, mx, my);
  }
  mouseUp(ui, mx, my, button) { this.drag = null; super.mouseUp && super.mouseUp(ui, mx, my, button); }
  wheel(ui, dy) {
    if (!dy) return;
    const mx = ui.mouse.x, my = ui.mouse.y;
    if (this.inMap(mx, my)) { this.zoomBy(dy < 0 ? 1.22 : 1 / 1.22); }
  }
  key(ui, ev) {
    if (ui.inputBox) return false;
    const k = ev.key;
    const pan = 60 / this.ppb;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.view.cx -= pan; this.s3dDirty = true; return true; }
    if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.view.cx += pan; this.s3dDirty = true; return true; }
    if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.view.cz -= pan; this.s3dDirty = true; return true; }
    if (k === 'ArrowDown' || k === 's' || k === 'S') { this.view.cz += pan; this.s3dDirty = true; return true; }
    if (k === '+' || k === '=') { this.zoomBy(1.25); return true; }
    if (k === '-' || k === '_') { this.zoomBy(1 / 1.25); return true; }
    if (k === 'm' || k === 'M') { this.toggleMode(); return true; }
    if (k === 'c' || k === 'C') { this.recenter(); return true; }
    if (k === 'v' || k === 'V') { this.cycleDim(); return true; }
    if (k === 'r' || k === 'R') { this.locateNext(); return true; }
    if (k === 'Escape' && this.onEsc) { this.onEsc(); return true; }
    return super.key ? super.key(ui, ev) : false;
  }
  // ---- 绘制 ----
  draw(ui) { super.draw(ui); }
  drawExtra(ui) {
    const g = this.game, c = ui.ctx, R = this.R;
    this.tickRequest(ui);
    // 顶栏文字
    Font.draw(c, fitText('种子地图  ' + this.seed, ui.w - 8), 4, 5, '#FFFF80', false);
    if (this.note) Font.draw(c, fitText(this.note, ui.w - 8), 4, 14, (performance.now() - this.noteAt < 5000) ? '#A8D8FF' : '#78889A', false);
    else Font.draw(c, fitText(`${SM_DIM_CN[this.dim]} · 中心 ${Math.round(this.view.cx)}, ${Math.round(this.view.cz)} · ${this.ppb.toFixed(2)} px/格`, ui.w - 8), 4, 14, '#9AA8B8', false);
    // 地图区域
    c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    if (this.mode === '3d') this.draw3D(ui, R); else this.draw2D(ui, R);
    c.restore();
    c.strokeStyle = 'rgba(150,170,200,0.5)'; c.lineWidth = 1; c.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
    // 加载提示
    if (!this.grid || this.grid.dim !== this.dim) Font.center(c, '正在生成地形…', R.x + R.w / 2, R.y + R.h / 2, '#C8D4E4');
    else if (this.inflight) Font.draw(c, '更新中…', R.x + R.w - Font.width('更新中…') - 4, R.y + R.h - 11, '#8FA8C0', false);
  }
  draw2D(ui, R) {
    const c = ui.ctx, grid = this.grid;
    c.fillStyle = '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
    const ppx = this.ppb, left = this.view.cx - (R.w / 2) / ppx, top = this.view.cz - (R.h / 2) / ppx;
    const names = (typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || [];
    if (grid && grid.dim === this.dim) {
      const step = grid.step, H = grid.heights, cellPx = step * ppx;
      const sx0 = R.x + (grid.x0 - left) * ppx, sy0 = R.y + (grid.z0 - top) * ppx;
      const i1 = Math.max(0, Math.floor((R.x - sx0) / cellPx) - 1), i2 = Math.min(grid.cols, Math.ceil((R.x + R.w - sx0) / cellPx) + 1);
      const j1 = Math.max(0, Math.floor((R.y - sy0) / cellPx) - 1), j2 = Math.min(grid.rows, Math.ceil((R.y + R.h - sy0) / cellPx) + 1);
      const wd = Math.ceil(cellPx) + 1;
      const cc = this._col2 || (this._col2 = new Map());
      for (let j = j1; j < j2; j++) for (let i = i1; i < i2; i++) {
        const k = j * grid.cols + i, bi = grid.biomes[k], name = names[bi] || '';
        let q = 3;
        if (H) {
          const h = H[k], hx = i > 0 ? H[k - 1] : h, hz = j > 0 ? H[k - grid.cols] : h;
          q = Math.max(0, Math.min(6, Math.round(3 + ((h - hx) + (h - hz)) * 0.035 * 3)));
        }
        const ck = bi * 8 + q;
        let col = cc.get(ck);
        if (!col) { col = mmShadeStr(mmBiomeRGB(name), (q - 3) / 3 * 0.8); cc.set(ck, col); }
        c.fillStyle = col;
        c.fillRect(Math.floor(sx0 + i * cellPx), Math.floor(sy0 + j * cellPx), wd, wd);
      }
      // 3D 缓存失效（切回 2D 时 3D 视图数据仍可用）
    }
    // 结构标记
    for (const m of this.markers) {
      const mx = R.x + (m.x - left) * ppx, my = R.y + (m.z - top) * ppx;
      if (mx < R.x - 8 || mx > R.x + R.w + 8 || my < R.y - 8 || my > R.y + R.h + 8) continue;
      c.beginPath(); c.moveTo(mx, my - 4.5); c.lineTo(mx + 4.5, my); c.lineTo(mx, my + 4.5); c.lineTo(mx - 4.5, my); c.closePath();
      c.fillStyle = m.col || '#FFD24A'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke();
      const label = m.name + ' ' + m.x + ',' + m.z;
      const lx = Math.max(R.x + 2, Math.min(R.x + R.w - Font.width(label) - 4, mx + 6)), ly = Math.max(R.y + 1, Math.min(R.y + R.h - 10, my - 5));
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(lx - 2, ly - 1, Font.width(label) + 4, 10);
      Font.draw(c, label, lx, ly, '#FFFFFF', false);
    }
    // 玩家位置
    const g = this.game, p = g.player;
    if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) {
      const px = R.x + (p.pos[0] - left) * ppx, py = R.y + (p.pos[2] - top) * ppx;
      if (px > R.x - 6 && px < R.x + R.w + 6 && py > R.y - 6 && py < R.y + R.h + 6) {
        c.save(); c.translate(px, py); c.rotate(-(p.yaw || 0));
        c.beginPath(); c.moveTo(0, -4.5); c.lineTo(3.2, 3.4); c.lineTo(0, 1.6); c.lineTo(-3.2, 3.4); c.closePath();
        c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke(); c.restore();
      }
    }
  }
  // ---- 3D 视图 ----
  s3dSig(grid) { return [this.ppb, this.yaw3, this.tilt3, grid.key || '', this.view.cx.toFixed(0), this.view.cz.toFixed(0), this.markers.length, this.game.dim].join('|'); }
  render3D(grid) {
    const cw = Math.max(1, Math.floor(this.R.w)), ch = Math.max(1, Math.floor(this.R.h));
    if (!this.s3d) this.s3d = document.createElement('canvas');
    const cv = this.s3d; if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#0b1018'; c.fillRect(0, 0, cw, ch);
    const cols = grid.cols, rows = grid.rows, H = grid.heights, names = (typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || [];
    if (!H) return;
    // 顶点高度：格点高度 = 周围格子的平均
    const VW = cols + 1, VH = rows + 1, VHt = new Float32Array(VW * VH);
    for (let vj = 0; vj < VH; vj++) for (let vi = 0; vi < VW; vi++) {
      let s = 0, n = 0;
      for (let dj = -1; dj <= 0; dj++) for (let di = -1; di <= 0; di++) {
        const i = vi + di, j = vj + dj;
        if (i >= 0 && i < cols && j >= 0 && j < rows) { s += H[j * cols + i]; n++; }
      }
      VHt[vj * VW + vi] = n ? s / n : 64;
    }
    // 平均高度作为基准
    let sum = 0, cnt = 0; for (let k = 0; k < H.length; k++) { sum += H[k]; cnt++; }
    const hBase = cnt ? sum / cnt : 64;
    const k = this.ppb, cos = Math.cos(this.yaw3), sin = Math.sin(this.yaw3), tilt = this.tilt3, hy = Math.max(0.5, k * 0.42);
    const cx = cw / 2, cy0 = ch * 0.58, step = grid.step;
    const gx0 = grid.x0, gz0 = grid.z0, vcx = this.view.cx, vcz = this.view.cz;
    const px = new Float32Array(VW * VH), py = new Float32Array(VW * VH), depth = new Float32Array(VW * VH);
    for (let vj = 0; vj < VH; vj++) for (let vi = 0; vi < VW; vi++) {
      const dx = (gx0 + vi * step - vcx) * k, dz = (gz0 + vj * step - vcz) * k;
      const rx = dx * cos - dz * sin, rz = dx * sin + dz * cos, hrel = (VHt[vj * VW + vi] - hBase) * hy;
      const idx = vj * VW + vi;
      px[idx] = cx + rx; py[idx] = cy0 + rz * tilt - hrel; depth[idx] = rz;
    }
    // 格子按深度从远到近画
    const cells = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const idx = j * cols + i, hc = H[idx];
      const dx = (gx0 + (i + 0.5) * step - vcx) * k, dz = (gz0 + (j + 0.5) * step - vcz) * k;
      cells.push([dx * sin + dz * cos, i, j]);
    }
    cells.sort((a, b) => a[0] - b[0]);
    this._p3 = { cos, sin, tilt, hy, k, cx, cy0, hBase, gx0, gz0, step, cols, rows, H, cw, ch };
    const viewH = rows * step;
    for (const cell of cells) {
      const i = cell[1], j = cell[2];
      const a = j * VW + i, b2 = a + 1, d2 = a + VW, e = d2 + 1;
      // 视口外跳过
      const minx = Math.min(px[a], px[b2], px[d2], px[e]), maxx = Math.max(px[a], px[b2], px[d2], px[e]);
      const miny = Math.min(py[a], py[b2], py[d2], py[e]), maxy = Math.max(py[a], py[b2], py[d2], py[e]);
      if (maxx < -4 || minx > cw + 4 || maxy < -4 || miny > ch + 4) continue;
      const idx = j * cols + i, bi = grid.biomes[idx], name = names[bi] || '';
      const rgb = mmBiomeRGB(name), hc = H[idx];
      // 明暗：西北高则亮（假想光从左上照）
      const hup = j > 0 ? H[idx - cols] : hc, hlf = i > 0 ? H[idx - 1] : hc;
      const sh = Math.max(-0.55, Math.min(0.55, ((hc - hup) + (hc - hlf)) * 0.018 + (hc - hBase) * 0.0015));
      c.fillStyle = mmShadeStr(rgb, sh);
      c.beginPath(); c.moveTo(px[a], py[a]); c.lineTo(px[b2], py[b2]); c.lineTo(px[e], py[e]); c.lineTo(px[d2], py[d2]); c.closePath(); c.fill();
      // 正面（离镜头最近的一条边）往下补侧壁，形成台阶感
      const edges = [[a, b2, -1, 0], [b2, e, 0, 1], [e, d2, 1, 0], [d2, a, 0, -1]];
      let front = null, fz = -1e9;
      for (const ed of edges) { const zavg = (depth[ed[0]] + depth[ed[1]]) / 2; if (zavg > fz) { fz = zavg; front = ed; } }
      if (front) {
        const ni = i + front[2], nj = j + front[3];
        const nh = (ni >= 0 && ni < cols && nj >= 0 && nj < rows) ? H[nj * cols + ni] : hc;
        const drop = Math.max(1.2, Math.min(46, (hc - nh) * hy + 1.2));
        c.fillStyle = mmShadeStr(rgb, sh - 0.5);
        c.beginPath(); c.moveTo(px[front[0]], py[front[0]]); c.lineTo(px[front[1]], py[front[1]]);
        c.lineTo(px[front[1]], py[front[1]] + drop); c.lineTo(px[front[0]], py[front[0]] + drop); c.closePath(); c.fill();
      }
    }
    // 标记与玩家（画在 3D 画布上）
    const p3 = this._p3;
    for (const m of this.markers) {
      const q = this.projectOnGrid(grid, m.x, m.z, 0);
      if (!q) continue;
      const mx = q.x, my = q.y;
      if (mx < -10 || mx > cw + 10 || my < -10 || my > ch + 10) continue;
      c.beginPath(); c.moveTo(mx, my - 7); c.lineTo(mx + 4, my - 2); c.lineTo(mx, my + 3); c.lineTo(mx - 4, my - 2); c.closePath();
      c.fillStyle = m.col || '#FFD24A'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke();
      c.lineWidth = 2; c.strokeStyle = '#000'; c.beginPath(); c.moveTo(mx, my + 2); c.lineTo(mx, my + 9); c.stroke();
    }
    const g = this.game, pl = g.player;
    if (g.state === 'play' && pl && pl.pos && (g.dim || 'overworld') === this.dim) {
      const q = this.projectOnGrid(grid, pl.pos[0], pl.pos[2], 0);
      if (q && q.x > -8 && q.x < cw + 8 && q.y > -8 && q.y < ch + 8) {
        c.beginPath(); c.moveTo(q.x, q.y - 7); c.lineTo(q.x + 4.5, q.y); c.lineTo(q.x, q.y + 7); c.lineTo(q.x - 4.5, q.y); c.closePath();
        c.fillStyle = '#FFFFFF'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke();
      }
    }
    // 方向（N）提示
    const nx = -sin * (cw / 2 - 10), ny = cy0 + (-cos) * tilt * (ch / 2) - (ch * 0.58 - ch * 0.42) * 0; // 简化：屏幕上方为正北投影
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(cw - 16, 3, 13, 12);
    Font.center(c, 'N', cw - 10, 4, '#FF6B6B', false);
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(3, ch - 13, Math.min(cw - 6, 118), 11);
    Font.draw(c, '拖动旋转 · 右键平移 · 滚轮缩放', 6, ch - 12, '#A8B8C8', false);
    this.s3dDirty = false; this.s3dKey = this.s3dSig(grid);
  }
  projectOnGrid(grid, wx, wz, yOverride) {
    const p = this._p3; if (!p) return null;
    const half = grid.step / 2;
    const dx = (wx - this.view.cx) * this.ppb, dz = (wz - this.view.cz) * this.ppb;
    const rx = dx * Math.cos(this.yaw3) - dz * Math.sin(this.yaw3), rz = dx * Math.sin(this.yaw3) + dz * Math.cos(this.yaw3);
    // 取附近格子高度
    let i = Math.round((wx - grid.x0) / grid.step), j = Math.round((wz - grid.z0) / grid.step);
    i = Math.max(0, Math.min(grid.cols - 1, i)); j = Math.max(0, Math.min(grid.rows - 1, j));
    const h = grid.heights ? grid.heights[j * grid.cols + i] : p.hBase;
    const hy = Math.max(0.5, this.ppb * 0.42);
    return { x: p.cw / 2 + rx, y: p.ch * 0.58 + rz * this.tilt3 - (h - p.hBase) * hy };
  }
  draw3D(ui, R) {
    const c = ui.ctx, grid = this.grid;
    c.fillStyle = '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
    if (!grid || grid.dim !== this.dim) return;
    const sig = this.s3dSig(grid);
    if (this.s3dDirty || this.s3dKey !== sig || !this.s3d) this.render3D(grid);
    if (this.s3d) c.drawImage(this.s3d, R.x, R.y);
  }
}
if (typeof window !== 'undefined') { window.Minimap = Minimap; window.SeedMapScreen = SeedMapScreen; window.mmDrawHud = mmDrawHud; }