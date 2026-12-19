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
// 种子地图 3D 视图用：稳定的二维哈希 / 值噪声（下界、末地的预览高度只有常数，用它们补出起伏）
function smHash2(x, z, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul((s | 0) + 12345, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smNoise2(x, z, s) {
  const xi = Math.floor(x), zi = Math.floor(z), tx = x - xi, tz = z - zi;
  const u = tx * tx * (3 - 2 * tx), v = tz * tz * (3 - 2 * tz);
  const a = smHash2(xi, zi, s), b = smHash2(xi + 1, zi, s), c = smHash2(xi, zi + 1, s), d = smHash2(xi + 1, zi + 1, s);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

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
    this.touchDrag = true; // 手机上单指按住地图直接拖动（2D 平移 / 3D 旋转），不当作滚轮
    this.t0 = performance.now();
    this.closed = false;
  }
  touchUI() { return typeof touchOn === 'function' && touchOn(this.game); }
  panPadRects() {
    const R = this.R, bs = Math.round(Math.max(18, Math.min(28, Math.min(R.w, R.h) * 0.09))), gp = 2;
    const total = 3 * bs + 2 * gp, x0 = R.x + 6, y0 = R.y + R.h - 6 - total;
    return {
      up: { x: x0 + bs + gp, y: y0, w: bs, h: bs },
      left: { x: x0, y: y0 + bs + gp, w: bs, h: bs },
      right: { x: x0 + 2 * (bs + gp), y: y0 + bs + gp, w: bs, h: bs },
      down: { x: x0 + bs + gp, y: y0 + 2 * (bs + gp), w: bs, h: bs },
    };
  }
  panPadAt(mx, my) {
    if (this.mode !== '3d' || !this.touchUI()) return null;
    const P = this.panPadRects();
    for (const d in P) { const r = P[d]; if (mx >= r.x - 2 && my >= r.y - 2 && mx < r.x + r.w + 2 && my < r.y + r.h + 2) return d; }
    return null;
  }
  panBy(dir, amt) {
    const y = this.yaw3, cs = Math.cos(y), sn = Math.sin(y);
    const k = amt === undefined ? 34 : amt;
    let dx = 0, dz = 0;
    if (dir === 'right') { dx = cs; dz = -sn; }
    else if (dir === 'left') { dx = -cs; dz = sn; }
    else if (dir === 'up') { dx = -sn; dz = -cs; }
    else if (dir === 'down') { dx = sn; dz = cs; }
    this.view.cx += dx * k; this.view.cz += dz * k;
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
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
      b(2, 1, () => this.mode === '3d' ? '切到2D平面' : '切到3D立体', () => this.toggleMode(), ['2D 平面群系图 ⇄ 3D 立体地形（像游戏内一样的透视视角）', '3D 里左键/单指拖动旋转，右键/左下方向键平移，滚轮/按钮缩放']),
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
    this.say(this.mode === '3d' ? '已切到 3D 立体视角：拖动旋转，左下方向键平移' : '已切回 2D 平面群系图');
  }
  zoomBy(f) {
    const min = this.mode === '3d' ? 0.42 : 0.25, max = this.mode === '3d' ? 4.2 : 16;
    this.ppb = Math.max(min, Math.min(max, this.ppb * f));
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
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
    const R = this.R, is3d = this.mode === '3d';
    // 3D 透视要看到地平线附近，采样范围比屏幕大一圈；格子步长取 1/2/3/4/6/8/12/16... 里能装下的最小值
    const cover = is3d ? 1.7 : 1;
    const blocksW = R.w / this.ppb * cover, blocksH = R.h / this.ppb * cover;
    const maxCells = is3d ? (this.touchUI() ? 42 : 56) : 72;
    let step;
    if (is3d) {
      step = 64;
      for (const c of [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64]) { if (blocksW / c <= maxCells && blocksH / c <= maxCells) { step = c; break; } }
    } else { step = 1; while (blocksW / step > maxCells || blocksH / step > maxCells) step <<= 1; }
    const lim = is3d ? 72 : 90;
    const cols = Math.max(2, Math.min(lim, Math.ceil(blocksW / step) + 2)), rows = Math.max(2, Math.min(lim, Math.ceil(blocksH / step) + 2));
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
    // 3D 左下角的触屏方向键（手机上平移视野；电脑上隐藏，用右键或 Shift 拖动平移）
    const pad = this.panPadAt(mx, my);
    if (pad) { this.panBy(pad); Sound.init && Sound.click && Sound.click(); return; }
    if (this.inMap(mx, my) && !ui.inputBox) {
      const pan = button === 2 || shift;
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
      const dx0 = mx - d.mx, dy0 = my - d.my;
      if (this.mode === '3d' && !d.pan) {
        // 3D 自由环绕：左右拖动转视角，上下拖动改俯仰
        this.yaw3 = d.yaw + dx0 * 0.008;
        this.tilt3 = Math.max(0.18, Math.min(1.3, d.tilt + dy0 * 0.004));
      } else if (this.mode === '3d') {
        // 3D 平移：右键（或 Shift+左键）拖动，沿当前镜头朝向移动地面中心
        const y = this.yaw3, cs = Math.cos(y), sn = Math.sin(y), k = 0.55 / this.ppb;
        this.view.cx = d.cx + (-dx0 * cs - dy0 * sn) * k;
        this.view.cz = d.cz + (dx0 * sn - dy0 * cs) * k;
        this.lastKey = '';
      } else {
        // 2D：拖动画布平移
        this.view.cx = d.cx - dx0 / this.ppb; this.view.cz = d.cz - dy0 / this.ppb;
        this.lastKey = '';
      }
      this.s3dDirty = true; this.s3dKey = '';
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
    if (this.mode === '3d') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.panBy('left'); return true; }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.panBy('right'); return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.panBy('up'); return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { this.panBy('down'); return true; }
      if (k === 'q' || k === 'Q') { this.yaw3 -= 0.18; this.s3dDirty = true; return true; }
      if (k === 'e' || k === 'E') { this.yaw3 += 0.18; this.s3dDirty = true; return true; }
    } else {
      const pan = 60 / this.ppb;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.view.cx -= pan; this.lastKey = ''; return true; }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.view.cx += pan; this.lastKey = ''; return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.view.cz -= pan; this.lastKey = ''; return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { this.view.cz += pan; this.lastKey = ''; return true; }
    }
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
    Font.draw(c, fitText('种子地图  ' + this.seed + (this.mode === '3d' ? '  [3D 立体]' : '  [2D 平面]'), ui.w - 8), 4, 5, '#FFFF80', false);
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
  // ---- 3D 视图：像游戏内一样的透视方块地形（天空、雾、水面、森林、下界熔岩海、末地浮岛）----
  s3dSig(grid) { return [this.ppb, this.yaw3.toFixed(4), this.tilt3.toFixed(4), grid.key || '', this.view.cx.toFixed(0), this.view.cz.toFixed(0), this.markers.length, this.dim, this.touchUI() ? 1 : 0, this.R.w, this.R.h].join('|'); }
  render3D(grid) {
    const R = this.R, cw = Math.max(1, Math.floor(R.w)), ch = Math.max(1, Math.floor(R.h));
    if (!this.s3d) this.s3d = document.createElement('canvas');
    const cv = this.s3d; if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const c = cv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    const cols = grid.cols, rows = grid.rows, step = grid.step, n = cols * rows;
    const names = (typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || [];
    const dim = this.dim || 'overworld', seed = this.seedNum;
    const clamp01 = (v) => v < 0 ? 0 : v > 1 ? 1 : v;
    // ---- 天空 / 雾配色 ----
    let skyTop, skyHor, fogC, sea = 63;
    if (dim === 'nether') { skyTop = [42, 10, 10]; skyHor = [142, 48, 26]; fogC = [116, 36, 22]; }
    else if (dim === 'end') { skyTop = [6, 5, 16]; skyHor = [44, 32, 76]; fogC = [36, 26, 62]; }
    else { skyTop = [48, 104, 210]; skyHor = [188, 224, 250]; fogC = [176, 214, 244]; }
    const fogR = fogC[0], fogG = fogC[1], fogB = fogC[2];
    const grad = c.createLinearGradient(0, 0, 0, ch);
    grad.addColorStop(0, 'rgb(' + skyTop.join(',') + ')'); grad.addColorStop(0.6, 'rgb(' + skyHor.join(',') + ')'); grad.addColorStop(1, 'rgb(' + fogC.join(',') + ')');
    c.fillStyle = grad; c.fillRect(0, 0, cw, ch);
    if (dim === 'end') {
      for (let i = 0; i < 90; i++) {
        const sx = Math.floor(smHash2(i, 1, seed + 7) * cw), sy = Math.floor(smHash2(i, 2, seed + 7) * ch * 0.66), hsh = smHash2(i, 4, seed + 7);
        c.fillStyle = 'rgba(228,222,255,' + (0.22 + smHash2(i, 3, seed + 7) * 0.68).toFixed(2) + ')';
        c.fillRect(sx, sy, hsh > 0.82 ? 2 : 1, hsh > 0.82 ? 2 : 1);
      }
    }
    // ---- 每格高度 / 类型（0 陆地 1 水 2 熔岩 3 虚空无方块）----
    const Hd = new Float32Array(n), kind = new Uint8Array(n);
    let minH = 1e9, maxH = -1e9, sumH = 0, cntH = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i, wx = grid.x0 + i * step, wz = grid.z0 + j * step;
      let h, kd = 0;
      if (dim === 'overworld') {
        h = grid.heights ? grid.heights[k] : 64;
        const nm = names[grid.biomes[k]] || '';
        const water = /ocean|river/.test(nm) || h < 61;
        if (water) { h = sea - 0.02; kd = 1; } else { if (h < 1) h = 1; kd = 0; }
      } else if (dim === 'nether') {
        h = 33 + smNoise2(wx * 0.018, wz * 0.018, seed) * 16 + smNoise2(wx * 0.06, wz * 0.06, seed + 3) * 7;
        if (h < 32.2) { h = 32.2; kd = 2; } else kd = 0;
      } else {
        const r = Math.hypot(wx, wz), n1 = smNoise2(wx * 0.022, wz * 0.022, seed + 11), n2 = smNoise2(wx * 0.065, wz * 0.065, seed + 17);
        const main = r < 92 + 34 * (n1 - 0.5) * 2;
        const outer = r > 128 && n1 > 0.54 && n2 > 0.28;
        if (!main && !outer) { kind[k] = 3; Hd[k] = -999; continue; }
        h = main ? 58 + 15 * n1 + 5 * n2 - Math.max(0, r - 98) * 0.035 : 54 + 11 * n2;
        h = Math.max(40, h); kd = 0;
      }
      Hd[k] = h; kind[k] = kd;
      if (h < minH) minH = h; if (h > maxH) maxH = h; sumH += h; cntH++;
    }
    const hBase = cntH ? sumH / cntH : 64;
    const baseY = Math.max(-64, minH - Math.max(10, step * 1.4));
    // ---- 透视相机：围绕地面中心 (view.cx, hBase, view.cz) 的轨道相机 ----
    const span = Math.max(cols, rows) * step;
    const focal = Math.max(80, Math.min(cw * 0.92, ch * 1.35) * 0.82);
    const dist = Math.max(40, focal / (Math.max(0.3, this.ppb) * 1.12));
    const tx = this.view.cx, tz = this.view.cz, ty = hBase + 4;
    let pitch = Math.max(0.18, Math.min(1.3, this.tilt3));
    const altNeed = (maxH + 12 - ty) / Math.max(1, dist);
    if (altNeed > Math.sin(pitch)) pitch = Math.min(1.42, Math.asin(Math.min(0.985, altNeed)));
    const yaw = this.yaw3, cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const camX = tx + sn * cp * dist, camY = ty + sp * dist, camZ = tz + cs * cp * dist;
    const Fx = -sn * cp, Fy = -sp, Fz = -cs * cp;         // 前
    const Rx = cs, Ry = 0, Rz = -sn;                       // 右
    const Ux = -sn * sp, Uy = cp, Uz = -cs * sp;           // 上
    const hw = cw / 2, hh = ch / 2;
    const proj = (wx, wy, wz) => {
      const vx = wx - camX, vy = wy - camY, vz = wz - camZ;
      const dep = vx * Fx + vy * Fy + vz * Fz;
      if (dep <= 0.6) return null;
      return [hw + (vx * Rx + vy * Ry + vz * Rz) * focal / dep, hh - (vx * Ux + vy * Uy + vz * Uz) * focal / dep, dep];
    };
    this._cam3 = { camX, camY, camZ, Fx, Fy, Fz, Rx, Ry, Rz, Ux, Uy, Uz, focal, hw, hh, hBase, step, cols, rows, x0: grid.x0, z0: grid.z0, Hd, kind };
    // 太阳（固定世界方向，转动视角时在天上移动）
    if (dim === 'overworld') {
      const sl = Math.hypot(0.45, 0.52, 0.72), sx = -0.45 / sl, sy = 0.52 / sl, sz = -0.72 / sl;
      const fw = sx * Fx + sy * Fy + sz * Fz;
      if (fw > 0.12) {
        const px = hw + (sx * Rx + sy * Ry + sz * Rz) / fw * focal * 0.6, py = hh - (sx * Ux + sy * Uy + sz * Uz) / fw * focal * 0.6;
        if (py < ch * 0.62 && py > -120 && px > -120 && px < cw + 120) {
          const sg = c.createRadialGradient(px, py, 2, px, py, 36);
          sg.addColorStop(0, 'rgba(255,250,215,0.95)'); sg.addColorStop(0.35, 'rgba(255,244,190,0.42)'); sg.addColorStop(1, 'rgba(255,240,180,0)');
          c.fillStyle = sg; c.beginPath(); c.arc(px, py, 36, 0, 6.3); c.fill();
          c.fillStyle = '#FFF8D8'; c.beginPath(); c.arc(px, py, 6, 0, 6.3); c.fill();
        }
      }
      // 云层（在高空，透视投到天空里；画在地形前，被山挡住）
      const cloudY = Math.max(maxH + 48, hBase + 72);
      for (let q = 0; q < 14; q++) {
        const wx = tx + (smHash2(q, 21, seed + 41) - 0.5) * span * 1.5, wz = tz + (smHash2(q, 22, seed + 42) - 0.5) * span * 1.5;
        const wy = cloudY + smHash2(q, 23, seed + 43) * 26, ww = 22 + smHash2(q, 24, seed + 44) * 36, dd = 10 + smHash2(q, 25, seed + 45) * 18;
        const pa = proj(wx - ww / 2, wy, wz - dd / 2), pb = proj(wx + ww / 2, wy, wz - dd / 2), pd = proj(wx + ww / 2, wy, wz + dd / 2), pe = proj(wx - ww / 2, wy, wz + dd / 2);
        if (!pa || !pb || !pd || !pe) continue;
        if ((pa[1] + pb[1] + pd[1] + pe[1]) / 4 > ch * 0.58) continue;
        c.fillStyle = 'rgba(255,255,255,0.42)'; c.beginPath(); c.moveTo(pa[0], pa[1]); c.lineTo(pb[0], pb[1]); c.lineTo(pd[0], pd[1]); c.lineTo(pe[0], pe[1]); c.closePath(); c.fill();
      }
    }
    // ---- 每格配色：顶面 = 群系色（水面偏蓝），侧面 = 泥土/岩石色；带雾与方块明暗变化 ----
    const earth = dim === 'nether' ? [78, 42, 34] : (dim === 'end' ? [122, 114, 88] : [108, 84, 58]);
    const baseR = new Uint8Array(n), baseG = new Uint8Array(n), baseB = new Uint8Array(n);
    const sideR = new Uint8Array(n), sideG = new Uint8Array(n), sideB = new Uint8Array(n);
    for (let k = 0; k < n; k++) {
      if (kind[k] === 3) continue;
      let rgb;
      if (kind[k] === 2) rgb = [236, 104, 26];
      else rgb = mmBiomeRGB(names[grid.biomes[k]] || '');
      let r = rgb[0], g = rgb[1], b = rgb[2];
      if (kind[k] === 1) {
        r = Math.max(20, Math.min(255, Math.round(r * 0.92 + 6))); g = Math.max(30, Math.min(255, Math.round(g * 0.95 + 8))); b = Math.max(60, Math.min(255, Math.round(b + 16)));
      }
      baseR[k] = r; baseG[k] = g; baseB[k] = b;
      if (kind[k] === 1) { sideR[k] = Math.round(r * 0.55); sideG[k] = Math.round(g * 0.66); sideB[k] = Math.round(b * 0.86); }
      else if (kind[k] === 2) { sideR[k] = Math.round(r * 0.72); sideG[k] = Math.round(g * 0.62); sideB[k] = Math.round(b * 0.56); }
      else { sideR[k] = Math.round(r * 0.42 + earth[0] * 0.58); sideG[k] = Math.round(g * 0.42 + earth[1] * 0.58); sideB[k] = Math.round(b * 0.42 + earth[2] * 0.58); }
    }
    const styles = new Map(), FSH = [1.0, 0.80, 0.64, 0.86, 0.69]; // 顶 / +X / -X / +Z / -Z
    const styleOf = (k, face, varq, fq) => {
      const key = ((baseR[k] << 16) | (baseG[k] << 8) | baseB[k]) + '|' + kind[k] + '|' + face + '|' + varq + '|' + fq;
      let st = styles.get(key); if (st) return st;
      let r = face === 0 ? baseR[k] : sideR[k], g = face === 0 ? baseG[k] : sideG[k], b = face === 0 ? baseB[k] : sideB[k];
      const mult = FSH[face] * (0.92 + varq * 0.022);
      r = Math.max(0, Math.min(255, Math.round(r * mult))); g = Math.max(0, Math.min(255, Math.round(g * mult))); b = Math.max(0, Math.min(255, Math.round(b * mult)));
      const f = fq / 12;
      r = Math.round(r + (fogR - r) * f); g = Math.round(g + (fogG - g) * f); b = Math.round(b + (fogB - b) * f);
      st = 'rgb(' + r + ',' + g + ',' + b + ')'; styles.set(key, st); return st;
    };
    const rawMStyle = (r, g, b, mult, f) => {
      r = Math.max(0, Math.min(255, Math.round(r * mult))); g = Math.max(0, Math.min(255, Math.round(g * mult))); b = Math.max(0, Math.min(255, Math.round(b * mult)));
      r = Math.round(r + (fogR - r) * f); g = Math.round(g + (fogG - g) * f); b = Math.round(b + (fogB - b) * f);
      return 'rgb(' + r + ',' + g + ',' + b + ')';
    };
    const fgStart = dist * 1.02, fgEnd = dist * 2.35 + span * 0.30;
    const D = new Float32Array(n), order = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i; if (kind[k] === 3) continue;
      const wx = grid.x0 + i * step, wz = grid.z0 + j * step, h = Hd[k];
      const vx = wx - camX, vy = h - camY, vz = wz - camZ;
      D[k] = vx * Fx + vy * Fy + vz * Fz;
      if (D[k] >= 1) order.push(k);
    }
    order.sort((a, b) => D[b] - D[a]);
    const hAt = (i, j) => { if (i < 0 || i >= cols || j < 0 || j >= rows) return -1e9; const k2 = j * cols + i; return kind[k2] === 3 ? -1e9 : Hd[k2]; };
    const quad = (p1, p2, p3, p4, style, stroke) => {
      if (!p1 || !p2 || !p3 || !p4) return;
      c.fillStyle = style; c.beginPath(); c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]); c.lineTo(p3[0], p3[1]); c.lineTo(p4[0], p4[1]); c.closePath(); c.fill();
      if (stroke) { c.strokeStyle = style; c.lineWidth = stroke; c.stroke(); }
    };
    const hs = step / 2;
    for (const k of order) {
      const j = (k / cols) | 0, i = k - j * cols;
      const wx = grid.x0 + i * step, wz = grid.z0 + j * step, h = Hd[k], kd = kind[k];
      const x0 = wx - hs, x1 = wx + hs, z0 = wz - hs, z1 = wz + hs;
      const pa = proj(x0, h, z0), pb = proj(x1, h, z0), pc = proj(x1, h, z1), pd = proj(x0, h, z1);
      if (!pa || !pb || !pc || !pd) continue;
      // 视口外整格跳过
      const minx = Math.min(pa[0], pb[0], pc[0], pd[0]), maxx = Math.max(pa[0], pb[0], pc[0], pd[0]);
      const miny = Math.min(pa[1], pb[1], pc[1], pd[1]), maxy = Math.max(pa[1], pb[1], pc[1], pd[1]);
      if (maxx < -8 || minx > cw + 8 || maxy < -8 || miny > ch + 8) continue;
      const varq = kd === 1 ? (2 + ((i + j) & 1)) : Math.floor(smHash2(i * 3 + 1, j * 5 + 7, seed + 3) * 7);
      const fq = Math.max(0, Math.min(10, Math.round(clamp01((D[k] - fgStart) / (fgEnd - fgStart)) * 0.86 * 12)));
      // 只画朝向镜头的那一侧（+X / -X 二选一，+Z / -Z 二选一），高度差形成悬崖/海岸侧面
      if (camX < x0) {
        const hn = hAt(i - 1, j), yb = hn < -1e8 ? baseY : hn;
        if (yb < h - 0.02) quad(pa, pd, proj(x0, yb, z1), proj(x0, yb, z0), styleOf(k, 2, varq, fq), 0.6);
      } else if (camX > x1) {
        const hn = hAt(i + 1, j), yb = hn < -1e8 ? baseY : hn;
        if (yb < h - 0.02) quad(pc, pb, proj(x1, yb, z0), proj(x1, yb, z1), styleOf(k, 1, varq, fq), 0.6);
      }
      if (camZ < z0) {
        const hn = hAt(i, j - 1), yb = hn < -1e8 ? baseY : hn;
        if (yb < h - 0.02) quad(pb, pa, proj(x0, yb, z0), proj(x1, yb, z0), styleOf(k, 4, varq, fq), 0.6);
      } else if (camZ > z1) {
        const hn = hAt(i, j + 1), yb = hn < -1e8 ? baseY : hn;
        if (yb < h - 0.02) quad(pd, pc, proj(x1, yb, z1), proj(x0, yb, z1), styleOf(k, 3, varq, fq), 0.6);
      }
      // 顶面
      quad(pa, pb, pc, pd, styleOf(k, 0, varq, fq), 0.6);
      // 水面高光小闪光
      if (kd === 1 && smHash2(i * 9 + 2, j * 7 + 5, seed + 13) > 0.86) {
        const mx = (pa[0] + pc[0]) / 2, my = (pa[1] + pc[1]) / 2; c.fillStyle = 'rgba(220,240,255,0.35)'; c.fillRect(mx - 1.5, my - 1, 3, 2);
      }
      // 森林：在格子里加一棵小方块树（像游戏里的树冠），让远景更像游戏内地形
      const nm = names[grid.biomes[k]] || '';
      if (kd === 0 && dim === 'overworld' && h > 62 && !/ocean|river|beach|desert|badlands|ice|peaks|snowy_plains|stony|mushroom|lava/.test(nm)) {
        let td = 0;
        if (/(^|_)(forest|birch_forest|dark_forest|flower_forest|taiga|jungle|bamboo_jungle|pale_garden|cherry_grove|mangrove_swamp|meadow|savanna|windswept_forest|grove|old_growth)/.test(nm)) td = 0.27;
        else if (/forest|jungle|taiga|woods/.test(nm)) td = 0.22;
        if (td && smHash2(i * 131 + 7, j * 71 + 3, seed + 9) < td) {
          const ox = (smHash2(i * 13 + 1, j * 7 + 2, seed + 1) - 0.5) * step * 0.40, oz = (smHash2(i * 5 + 3, j * 11 + 4, seed + 2) - 0.5) * step * 0.40;
          const tw = Math.max(1.8, step * 0.13), thT = Math.max(6, step * 0.42), mx = wx + ox, mz = wz + oz, yb = h, yt = h + thT;
          let tc = nm === 'cherry_grove' ? [235, 174, 205] : (nm === 'pale_garden' ? [122, 138, 122] : (/snow|taiga|grove/.test(nm) ? [82, 112, 96] : [44, 104, 46]));
          const bri = mmBiomeRGB(nm); tc = [tc[0] * 0.72 + bri[0] * 0.28, tc[1] * 0.72 + bri[1] * 0.28, tc[2] * 0.72 + bri[2] * 0.28];
          const tf = fq / 12;
          const tA = proj(mx - tw, yt, mz - tw), tB = proj(mx + tw, yt, mz - tw), tC = proj(mx + tw, yt, mz + tw), tD = proj(mx - tw, yt, mz + tw);
          if (tA && tB && tC && tD) {
            if (camX < mx) quad(tA, tD, proj(mx - tw, yb, mz + tw), proj(mx - tw, yb, mz - tw), rawMStyle(tc[0], tc[1], tc[2], 0.62, tf), 0.5);
            else quad(tC, tB, proj(mx + tw, yb, mz - tw), proj(mx + tw, yb, mz + tw), rawMStyle(tc[0], tc[1], tc[2], 0.74, tf), 0.5);
            if (camZ < mz) quad(tB, tA, proj(mx - tw, yb, mz - tw), proj(mx + tw, yb, mz - tw), rawMStyle(tc[0], tc[1], tc[2], 0.68, tf), 0.5);
            else quad(tD, tC, proj(mx + tw, yb, mz + tw), proj(mx - tw, yb, mz + tw), rawMStyle(tc[0], tc[1], tc[2], 0.84, tf), 0.5);
            quad(tA, tB, tC, tD, rawMStyle(tc[0], tc[1], tc[2], 1.04, tf), 0.5);
          }
        }
      }
    }
    // ---- 结构标记与玩家（画在 3D 地形上）----
    const hNear = (wx, wz) => {
      const fi = (wx - grid.x0) / step, fj = (wz - grid.z0) / step;
      if (fi < -0.5 || fj < -0.5 || fi > cols - 0.5 || fj > rows - 0.5) return null;
      const i = Math.max(0, Math.min(cols - 1, Math.round(fi))), j = Math.max(0, Math.min(rows - 1, Math.round(fj))), k2 = j * cols + i;
      return kind[k2] === 3 ? null : Hd[k2];
    };
    for (const m of this.markers) {
      const hm = hNear(m.x, m.z); if (hm === null) continue;
      const q = proj(m.x, hm + 4, m.z); if (!q) continue;
      const mx = q[0], my = q[1]; if (mx < -20 || mx > cw + 20 || my < -20 || my > ch + 20) continue;
      c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my + 8); c.lineTo(mx, my + 1); c.stroke();
      c.beginPath(); c.moveTo(mx, my - 5); c.lineTo(mx + 4, my); c.lineTo(mx, my + 5); c.lineTo(mx - 4, my); c.closePath();
      c.fillStyle = m.col || '#FFD24A'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke();
      if (m.name) {
        const lx = Math.max(2, Math.min(cw - Font.width(m.name) - 6, mx + 6)), ly = Math.max(2, Math.min(ch - 12, my - 6));
        c.fillStyle = 'rgba(0,0,0,0.62)'; c.fillRect(lx - 2, ly - 1, Font.width(m.name) + 4, 10);
        Font.draw(c, m.name, lx, ly, '#FFFFFF', false);
      }
    }
    const g = this.game, pl = g.player;
    if (g.state === 'play' && pl && pl.pos && (g.dim || 'overworld') === this.dim) {
      const hp = hNear(pl.pos[0], pl.pos[2]);
      if (hp !== null) {
        const q = proj(pl.pos[0], hp + 2.5, pl.pos[2]);
        const pyaw = pl.yaw || 0, fwx = -Math.sin(pyaw), fwz = -Math.cos(pyaw);
        const q2 = proj(pl.pos[0] + fwx * 10, hp + 2.5, pl.pos[2] + fwz * 10);
        if (q && q2) {
          let dx = q2[0] - q[0], dy = q2[1] - q[1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const bx = -dy, by = dx;
          c.beginPath(); c.moveTo(q[0] + dx * 7, q[1] + dy * 7); c.lineTo(q[0] - dx * 4 + bx * 4, q[1] - dy * 4 + by * 4); c.lineTo(q[0] - dx * 2, q[1] - dy * 2); c.lineTo(q[0] - dx * 4 - bx * 4, q[1] - dy * 4 - by * 4); c.closePath();
          c.fillStyle = '#FFFFFF'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.2; c.stroke();
        }
      }
    }
    // ---- 指北针（随镜头旋转）----
    const nx = -Rz, ny = Uz, nl = Math.hypot(nx, ny) || 1, ndx = nx / nl, ndy = ny / nl, ccx = cw - 19, ccy = 19;
    c.fillStyle = 'rgba(8,12,20,0.62)'; c.beginPath(); c.arc(ccx, ccy, 13, 0, 6.3); c.fill();
    c.strokeStyle = 'rgba(200,210,230,0.45)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#FF6B6B'; c.beginPath(); c.moveTo(ccx + ndx * 10, ccy + ndy * 10); c.lineTo(ccx - ndy * 3.2 - ndx * 3, ccy + ndx * 3.2 - ndy * 3); c.lineTo(ccx + ndy * 3.2 - ndx * 3, ccy - ndx * 3.2 - ndy * 3); c.closePath(); c.fill();
    Font.center(c, 'N', ccx, ccy - 4, '#FFFFFF', false);
    // ---- 操作提示 ----
    const hint = this.touchUI() ? '单指拖动旋转 · 左下方向键平移 · 底部按钮缩放' : '左键拖动旋转 · 右键平移 · 滚轮缩放';
    const hwd = Math.min(cw - 8, Font.width(hint) + 8);
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(cw - hwd - 4, ch - 14, hwd, 12);
    Font.draw(c, hint, cw - hwd, ch - 13, '#B8C8D8', false);
    this.s3dDirty = false; this.s3dKey = this.s3dSig(grid);
  }
  projectOnGrid(grid, wx, wz, yOverride) {
    const cam = this._cam3; if (!cam) return null;
    let h = yOverride;
    if (h === undefined || h === null || h === 0) {
      const fi = (wx - grid.x0) / grid.step, fj = (wz - grid.z0) / grid.step;
      const i = Math.max(0, Math.min(grid.cols - 1, Math.round(fi))), j = Math.max(0, Math.min(grid.rows - 1, Math.round(fj)));
      const k = j * grid.cols + i, hd = cam.Hd && cam.Hd[k];
      h = (hd !== undefined && hd > -900) ? hd : cam.hBase;
    }
    const vx = wx - cam.camX, vy = h - cam.camY, vz = wz - cam.camZ;
    const dep = vx * cam.Fx + vy * cam.Fy + vz * cam.Fz; if (dep <= 0.6) return null;
    return { x: cam.hw + (vx * cam.Rx + vy * cam.Ry + vz * cam.Rz) * cam.focal / dep, y: cam.hh - (vx * cam.Ux + vy * cam.Uy + vz * cam.Uz) * cam.focal / dep, d: dep };
  }
  draw3D(ui, R) {
    const c = ui.ctx, grid = this.grid;
    c.fillStyle = '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
    if (!grid || grid.dim !== this.dim) return;
    const sig = this.s3dSig(grid);
    if (this.s3dDirty || this.s3dKey !== sig || !this.s3d) this.render3D(grid);
    if (this.s3d) c.drawImage(this.s3d, R.x, R.y);
    // 触屏 3D 平移方向键（左下角；电脑上隐藏，用右键拖动 / WASD 平移）
    if (this.touchUI()) {
      const P = this.panPadRects();
      for (const d in P) {
        const r = P[d];
        c.fillStyle = 'rgba(10,16,26,0.62)'; c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = 'rgba(210,222,238,0.5)'; c.lineWidth = 1; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2, s = r.w * 0.22;
        c.fillStyle = '#E8F0FF'; c.beginPath();
        if (d === 'up') { c.moveTo(cx, cy - s); c.lineTo(cx + s * 0.85, cy + s * 0.55); c.lineTo(cx - s * 0.85, cy + s * 0.55); }
        else if (d === 'down') { c.moveTo(cx, cy + s); c.lineTo(cx + s * 0.85, cy - s * 0.55); c.lineTo(cx - s * 0.85, cy - s * 0.55); }
        else if (d === 'left') { c.moveTo(cx - s, cy); c.lineTo(cx + s * 0.55, cy + s * 0.85); c.lineTo(cx + s * 0.55, cy - s * 0.85); }
        else { c.moveTo(cx + s, cy); c.lineTo(cx - s * 0.55, cy + s * 0.85); c.lineTo(cx - s * 0.55, cy - s * 0.85); }
        c.closePath(); c.fill();
      }
    }
  }
}
if (typeof window !== 'undefined') { window.Minimap = Minimap; window.SeedMapScreen = SeedMapScreen; window.mmDrawHud = mmDrawHud; }