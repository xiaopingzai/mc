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
  // 记录被改动的区块版本号：3D 实景查看器只重建发生变化的区块
  World.prototype.__mmMarkChunk = function (x, y, z) {
    if (!this.chunks || !this.chunks.get) return;
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    const mark = (a, b) => { const c = this.chunks.get(ckey(a, b)); if (c) c.__mmVer = (c.__mmVer | 0) + 1; };
    mark(cx, cz);
    const lx = ((x % 16) + 16) % 16, lz = ((z % 16) + 16) % 16;
    if (lx === 0) mark(cx - 1, cz); else if (lx === 15) mark(cx + 1, cz);
    if (lz === 0) mark(cx, cz - 1); else if (lz === 15) mark(cx, cz + 1);
    if (lx === 0 && lz === 0) mark(cx - 1, cz - 1);
    if (lx === 15 && lz === 0) mark(cx + 1, cz - 1);
    if (lx === 0 && lz === 15) mark(cx - 1, cz + 1);
    if (lx === 15 && lz === 15) mark(cx + 1, cz + 1);
  };
  const sb = World.prototype.setBlock;
  World.prototype.setBlock = function () {
    this.__mmRev = (this.__mmRev | 0) + 1;
    const r = sb.apply(this, arguments);
    try { this.__mmMarkChunk(arguments[0], arguments[1], arguments[2]); } catch (e) { }
    return r;
  };
  for (const fn of ['setMeta', 'setWaterlogged']) {
    const orig = World.prototype[fn];
    if (typeof orig !== 'function') continue;
    World.prototype[fn] = function () {
      const r = orig.apply(this, arguments);
      try { this.__mmRev = (this.__mmRev | 0) + 1; this.__mmMarkChunk(arguments[0], arguments[1], arguments[2]); } catch (e) { }
      return r;
    };
  }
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

// ============================== 3D 实景世界渲染器 ==============================
// 直接读取当前世界已加载区块的真实方块，用原版贴图集做 WebGL 渲染；支持完整方块、台阶/楼梯、
// 栅栏、植物、水/岩浆、树叶染色，随缩放自动切换 1/2/4/8/16 倍 LOD，并按区块版本增量重建。
const L3_FACES = [
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], uv: (x, y, z) => [z, 1 - y] },
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], uv: (x, y, z) => [1 - z, 1 - y] },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], uv: (x, y, z) => [x, 1 - z] },
  { n: [0, 1, 0], c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]], uv: (x, y, z) => [x, z] },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], uv: (x, y, z) => [1 - x, 1 - y] },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], uv: (x, y, z) => [x, 1 - y] },
];
const L3_FACE_SHADE = [0.72, 0.72, 0.55, 1.0, 0.86, 0.86];
const L3_WATER_ID = (typeof BID !== 'undefined' && BID.water) || 7;
const L3_LAVA_ID = (typeof BID !== 'undefined' && BID.lava) || 8;
function l3c(v) { v = Math.round(v); return v < 0 ? 0 : v > 255 ? 255 : v; }
function l3TileOf(b, face, meta) {
  let t;
  try { t = b.texFn ? b.texFn.call(b, face, meta) : b.tex[face]; } catch (e) { t = b.tex[face]; }
  if (t === undefined || t === null) t = b.tex[face];
  if (t === undefined || t === null) t = b.tex[0] || 0;
  return t & 65535;
}

const L3_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in float aTile;
layout(location=3) in float aOverlay;
layout(location=4) in float aShade;
layout(location=5) in float aAlpha;
layout(location=6) in vec4 aColor;
uniform vec3 uChunkOff, uCam, uRight, uUp, uFwd;
uniform float uFocal, uHalfW, uHalfH, uNear, uFar;
out vec2 vUv; out float vTile; out float vOverlay; out float vShade; out float vAlpha; out vec4 vColor; out float vDep;
void main() {
  vec3 rel = aPos + uChunkOff - uCam;
  float dep = dot(rel, uFwd);
  float xc = dot(rel, uRight) * uFocal / uHalfW;
  float yc = dot(rel, uUp) * uFocal / uHalfH;
  float A = (uFar + uNear) / (uFar - uNear);
  float B = 2.0 * uFar * uNear / (uFar - uNear);
  gl_Position = vec4(xc, yc, A * dep - B, dep);
  vUv = aUv; vTile = aTile; vOverlay = aOverlay; vShade = aShade; vAlpha = aAlpha; vColor = aColor; vDep = dep;
}`;

const L3_FS = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uAtlas;
uniform float uCols, uCut, uMode, uFogStart, uFogEnd;
uniform vec3 uFog;
in vec2 vUv; in float vTile; in float vOverlay; in float vShade; in float vAlpha; in vec4 vColor; in float vDep;
out vec4 outColor;
vec4 l3tex(float tile, vec2 uv) {
  float col = mod(tile, uCols);
  float row = floor(tile / uCols);
  vec2 q = clamp(uv, 0.0, 1.0) * 15.96 + 0.02;
  vec2 p = (vec2(col * 16.0, row * 16.0) + q) / uAtlas;
  return texture(uTex, p);
}
void main() {
  vec4 base = l3tex(vTile, vUv);
  vec3 rgb = base.rgb;
  float alpha = base.a;
  if (vOverlay < 65000.0) {
    vec4 ov = l3tex(vOverlay, vUv);
    if (ov.a > 0.02) rgb = mix(rgb, ov.rgb * vColor.rgb, ov.a);
  } else {
    rgb = rgb * vColor.rgb;
  }
  rgb = rgb * vShade;
  float fog = clamp((vDep - uFogStart) / max(1.0, uFogEnd - uFogStart), 0.0, 1.0);
  rgb = mix(rgb, uFog, fog * 0.82);
  float a = alpha * vAlpha;
  if (a < uCut) discard;
  if (uMode < 0.5) outColor = vec4(rgb, 1.0);
  else outColor = vec4(rgb * a, a);
}`;

class L3Buf {
  constructor(capV) {
    this.capV = capV || 256; this.capI = this.capV * 2; this.nv = 0; this.ni = 0;
    this.buf = new ArrayBuffer(this.capV * 28); this.u8 = new Uint8Array(this.buf); this.u16 = new Uint16Array(this.buf); this.f32 = new Float32Array(this.buf);
    this.idx = new Uint32Array(this.capI);
  }
  growV() {
    const cap = this.capV * 2, nb = new ArrayBuffer(cap * 28);
    new Uint8Array(nb).set(this.u8.subarray(0, this.nv * 28));
    this.capV = cap; this.buf = nb; this.u8 = new Uint8Array(nb); this.u16 = new Uint16Array(nb); this.f32 = new Float32Array(nb);
  }
  growI() {
    const cap = this.capI * 2, ni = new Uint32Array(cap); ni.set(this.idx.subarray(0, this.ni)); this.capI = cap; this.idx = ni;
  }
  vert(x, y, z, u, v, tile, overlay, shade, alpha, r, g, b) {
    if (this.nv >= this.capV) this.growV();
    const o = this.nv * 28, o16 = o >> 1, o32 = o >> 2;
    this.f32[o32] = x; this.f32[o32 + 1] = y; this.f32[o32 + 2] = z;
    this.u16[o16 + 6] = u <= 0 ? 0 : u >= 1 ? 65535 : Math.round(u * 65535); this.u16[o16 + 7] = v <= 0 ? 0 : v >= 1 ? 65535 : Math.round(v * 65535);
    this.u16[o16 + 8] = tile & 65535; this.u16[o16 + 9] = overlay === undefined || overlay <= 0 ? 65535 : (overlay & 65535);
    this.u8[o + 20] = shade; this.u8[o + 21] = alpha;
    this.u8[o + 22] = r; this.u8[o + 23] = g; this.u8[o + 24] = b; this.u8[o + 25] = 255;
    this.nv++;
  }
  quad(pts, uvs, tile, overlay, shade, alpha, r, g, b) {
    if (this.nv + 4 > this.capV) this.growV();
    const base = this.nv;
    for (let k = 0; k < 4; k++) this.vert(pts[k][0], pts[k][1], pts[k][2], uvs[k][0], uvs[k][1], tile, overlay, shade, alpha, r, g, b);
    if (this.ni + 6 > this.capI) this.growI();
    const idx = this.idx; let n = this.ni;
    idx[n++] = base; idx[n++] = base + 1; idx[n++] = base + 2; idx[n++] = base; idx[n++] = base + 2; idx[n++] = base + 3;
    this.ni = n;
  }
}

class LiveWorld3D {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.gl = null; this.ok = false; this.err = '';
    try {
      this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    } catch (e) { this.err = String(e && e.message || e); }
    this.prog = null; this.uni = {}; this.atlasTex = null; this.atlasRef = null; this.atlasW = 0; this.atlasH = 0;
    this.cols = (typeof ASSETS !== 'undefined' && ASSETS.cols) || 64;
    this.cache = new Map(); this.lastLod = 0; this.frameId = 0;
    this.lastCam = null; this.lastStats = { total: 0, built: 0, loading: false, unloaded: false, chunks: 0 };
    this.q = 2;
    if (this.gl) this.initGL();
  }
  initGL() {
    const gl = this.gl;
    const mk = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { this.err = 'shader: ' + gl.getShaderInfoLog(sh); return null; }
      return sh;
    };
    const vs = mk(gl.VERTEX_SHADER, L3_VS), fs = mk(gl.FRAGMENT_SHADER, L3_FS);
    if (!vs || !fs) { this.ok = false; return; }
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { this.err = 'link: ' + gl.getProgramInfoLog(p); this.ok = false; return; }
    this.prog = p;
    for (const n of ['uChunkOff', 'uCam', 'uRight', 'uUp', 'uFwd', 'uFocal', 'uHalfW', 'uHalfH', 'uNear', 'uFar', 'uTex', 'uAtlas', 'uCols', 'uFog', 'uFogStart', 'uFogEnd', 'uCut', 'uMode'])
      this.uni[n] = gl.getUniformLocation(p, n);
    this.atlasTex = gl.createTexture();
    this.ok = true;
  }
  dispose() {
    const gl = this.gl; if (!gl) return;
    try {
      this.clearCache();
      if (this.atlasTex) gl.deleteTexture(this.atlasTex);
      if (this.prog) gl.deleteProgram(this.prog);
      const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    } catch (e) { }
    this.ok = false; this.gl = null;
  }
  delMesh(m) { if (!m) return; const gl = this.gl; if (!gl) return; try { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo); } catch (e) { } }
  clearCache() { if(this.cache) for (const e of this.cache.values()) { this.delMesh(e.op); this.delMesh(e.tr); } if(this.cache) this.cache.clear(); }
  upload(w) {
    if (!w || !w.nv || !w.ni) return null;
    const gl = this.gl;
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(w.buf, 0, w.nv * 28), gl.STATIC_DRAW);
    const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, w.idx.subarray(0, w.ni), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.UNSIGNED_SHORT, true, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 28, 16);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.UNSIGNED_SHORT, false, 28, 18);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, true, 28, 20);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, true, 28, 21);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, 28, 22);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: w.ni };
  }
  ensureAtlas(src) {
    const gl = this.gl; if (!src) return false;
    if (this.atlasRef !== src || this.atlasW !== src.width || this.atlasH !== src.height) {
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      try { gl.generateMipmap(gl.TEXTURE_2D); } catch (e) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); }
      this.atlasRef = src; this.atlasW = src.width; this.atlasH = src.height; this.cols = (typeof ASSETS !== 'undefined' && ASSETS.cols) || 64;
    }
    return true;
  }
  // 读取一列最上面的实心方块 / 液体（返回内部 y 坐标、顶面高度、方块 id/meta/光照）
  columnTop(world, wx, wz, topY) {
    const ch = world.chunks.get(ckey(wx >> 4, wz >> 4)); if (!ch || !ch.bs) return null;
    const col = ((wz & 15) << 4) | (wx & 15);
    const sections = ch.bs.length, height = sections * 16;
    for (let si = sections - 1; si >= 0; si--) {
      const sec = ch.bs[si]; if (!sec) continue;
      if (ch.sectionCount && ch.sectionCount[si] === 0) continue;
      const yTop = Math.min(height - 1, si * 16 + 15, topY === undefined ? height - 1 : topY);
      if (yTop < si * 16) continue;
      const plain = sec.n < 0, d = sec.d, p = sec.p;
      const ms = ch.ms[si];
      for (let y = yTop; y >= si * 16; y--) {
        const off = ((y & 15) << 8) | col, raw = d[off];
        const id = plain ? raw : (p ? p[raw] : 0);
        if (!id) continue;
        const b = BLOCKS[id]; if (!b) continue;
        const isLiq = b.shape === SH_LIQUID || id === L3_WATER_ID || id === L3_LAVA_ID;
        if (isLiq) {
          const meta = ms ? ms[off] : 0;
          let top = 0.88;
          if (meta & 8) top = 1; else { const lv = meta & 7; if (lv) top = Math.max(0.14, 1 - lv / 8); }
          const ya = Math.min(height - 1, y + 1);
          const lg = Math.max(ch.getL((y << 8) | col), ch.getL((ya << 8) | col));
          return { y, top: y + top, id, meta, liq: true, ch, col, lg };
        }
        if (b.solid) {
          const meta = ms ? ms[off] : 0;
          // 用方块上方空气格的光照（方块自身格通常是 0，直接用会让拉远后的地形发暗）
          const ya = Math.min(height - 1, y + 1);
          const lg = ch.getL((ya << 8) | col);
          return { y, top: y + 1, id, meta, liq: false, ch, col, lg };
        }
      }
    }
    return null;
  }
  tintFor(ch, lx, lz, b) {
    if (b.tintRGB) return b.tintRGB;
    if (!b.tint) return null;
    const col = (lz << 4) | lx;
    if (b.tint === 'grass') { const o = col * 3; return [ch.grass[o], ch.grass[o + 1], ch.grass[o + 2]]; }
    if (b.tint === 'foliage') { const o = col * 3; return [ch.foliage[o], ch.foliage[o + 1], ch.foliage[o + 2]]; }
    if (b.tint === 'birch') return [128, 167, 85];
    if (b.tint === 'spruce') return [97, 153, 97];
    if (b.tint === 'water') return (typeof BIOME_WATER !== 'undefined' && BIOME_WATER[ch.biome[col]]) || (typeof BIOME_WATER_DEFAULT !== 'undefined' ? BIOME_WATER_DEFAULT : [63, 118, 228]);
    return [255, 255, 255];
  }
  litOf(lg, dim) {
    const sky = (lg >> 4) / 15, blk = (lg & 15) / 15;
    let lum;
    if (dim === 'nether') lum = Math.max(0.56, blk * 0.9);
    else if (dim === 'end') lum = Math.max(0.68, Math.max(sky * 0.78, blk * 0.9));
    else lum = Math.max(sky, blk * 0.9);
    lum = Math.max(0, Math.min(1, lum));
    return 0.48 + 0.52 * lum;
  }
  emitBoxFace(w, f, lx, ly, lz, ax, ay, az, bx, by, bz, layer, overlay, cr, cg, cb, lit, alpha, fshade) {
    const F = L3_FACES[f], sh = l3c(Math.min(1, fshade * lit) * 255);
    const pts = [], uvs = [];
    for (let k = 0; k < 4; k++) {
      const c = F.c[k], fx = ax + c[0] * (bx - ax), fy = ay + c[1] * (by - ay), fz = az + c[2] * (bz - az);
      pts.push([lx + fx, ly + fy, lz + fz]); uvs.push(F.uv(fx, fy, fz));
    }
    w.quad(pts, uvs, layer, overlay, sh, alpha, cr, cg, cb);
  }
  emitQuad(w, pts, uvs, layer, overlay, cr, cg, cb, lit, alpha, fshade) {
    const sh = l3c(Math.min(1, fshade * lit) * 255);
    w.quad(pts, uvs, layer, overlay, sh, alpha, cr, cg, cb);
  }
  buildVoxel(world, ch, opW, trW, dim) {
    const sections = ch.bs.length, height = sections * 16;
    const cx0 = ch.cx << 4, cz0 = ch.cz << 4;
    const ckey2 = (a, b) => ckey(a, b);
    const nbId = (x, y, z) => {
      if (y < 0 || y >= height) return 0;
      if (dim === 'nether' && y >= 121) return 0; // 下界顶部岩层/基岩盖在 3D 实景里按空气处理，露出洞穴地形
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      const c = (cx === ch.cx && cz === ch.cz) ? ch : world.chunks.get(ckey2(cx, cz));
      if (!c) return -1; // 相邻区块还没加载：不画边界剖面，避免露出地下整面石墙
      const s = c.bs[y >> 4]; if (!s) return 0;
      const d = s.d[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)];
      return s.n < 0 ? d : (s.p ? s.p[d] : 0);
    };
    const nbLight = (x, y, z) => {
      if (y < 0 || y >= height) return dim === 'nether' ? 0 : 0xF0;
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      if (cx === ch.cx && cz === ch.cz) {
        const s = ch.ls[y >> 4];
        return s ? s[((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] : (ch.lu ? ch.lu[y >> 4] : 0xF0);
      }
      return world.getLight(x, y, z);
    };
    const litOf = (lg) => this.litOf(lg, dim);
    for (let si = 0; si < sections; si++) {
      const sec = ch.bs[si]; if (!sec) continue;
      if (ch.sectionCount && ch.sectionCount[si] === 0) continue;
      const plain = sec.n < 0, p = sec.p, d = sec.d;
      const ms = ch.ms[si], ls = ch.ls[si], lu = ch.lu ? ch.lu[si] : 0xF0;
      for (let j = 0; j < 4096; j++) {
        const raw = d[j], id = plain ? raw : (p ? p[raw] : 0);
        if (!id) continue;
        const b = BLOCKS[id]; if (!b) continue;
        if (b.be === 'invisible') continue;
        const lx = j & 15, lz = (j >> 4) & 15, wy = (si << 4) + (j >> 8);
        const wx = cx0 + lx, wz = cz0 + lz, meta = ms ? ms[j] : 0;
        if (dim === 'nether' && wy >= 121) continue;
        const ownLg = ls ? ls[j] : lu;
        const shape = b.shape;
        if (shape === SH_NONE) continue;
        if (shape === SH_LIQUID) {
          const isWater = id === L3_WATER_ID || b.key === 'water';
          const above = nbId(wx, wy + 1, wz);
          let top = 0.88;
          if (above === id) top = 1;
          else if (meta & 8) top = 1;
          else { const lv = meta & 7; if (lv) top = Math.max(0.14, 1 - lv / 8); }
          const tint = isWater ? this.tintFor(ch, lx, lz, b) : null;
          const cr = tint ? l3c(tint[0]) : 255, cg = tint ? l3c(tint[1]) : 255, cb = tint ? l3c(tint[2]) : 255;
          const alpha = isWater ? 200 : 255;
          const w = b.render === 'translucent' ? trW : opW;
          const layer = l3TileOf(b, 3, meta), topLayer = l3TileOf(b, 3, meta) || layer;
          if (above !== id && !SOLIDCUBE[above]) {
            this.emitBoxFace(w, 3, lx, wy, lz, 0, 0, 0, 1, top, 1, l3TileOf(b, 3, meta), 65535, cr, cg, cb, litOf(nbLight(wx, wy + 1, wz)), alpha, 1.0);
          }
          for (let fi = 0; fi < 4; fi++) {
            const f = [0, 1, 4, 5][fi], n = L3_FACES[f].n;
            const nid = nbId(wx + n[0], wy + n[1], wz + n[2]);
            if (nid < 0) continue;
            if (nid === id) continue;
            if (SOLIDCUBE[nid]) continue;
            const nb = BLOCKS[nid];
            if (nb && (nb.key === 'water' || nb.key === 'lava')) continue;
            this.emitBoxFace(w, f, lx, wy, lz, 0, 0, 0, 1, top, 1, l3TileOf(b, f, meta), 65535, cr, cg, cb, litOf(nbLight(wx + n[0], wy + n[1], wz + n[2])), alpha, L3_FACE_SHADE[f]);
          }
          continue;
        }
        if (shape === SH_CROSS || shape === SH_CROP || shape === SH_TORCH || shape === SH_FIRE) {
          const tint = this.tintFor(ch, lx, lz, b);
          const cr = tint ? l3c(tint[0]) : 255, cg = tint ? l3c(tint[1]) : 255, cb = tint ? l3c(tint[2]) : 255;
          const li = litOf(ownLg), tile = l3TileOf(b, 0, meta);
          const w = (b.render === 'translucent' && shape === SH_FIRE) ? trW : opW;
          const alpha = 255, sh = Math.min(1, 0.94 * li), a0 = 0.1, a1 = 0.9;
          const p1 = [[lx + a0, wy, lz + a0], [lx + a1, wy, lz + a1], [lx + a1, wy + 1, lz + a1], [lx + a0, wy + 1, lz + a0]];
          const p2 = [[lx + a0, wy, lz + a1], [lx + a1, wy, lz + a0], [lx + a1, wy + 1, lz + a0], [lx + a0, wy + 1, lz + a1]];
          const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
          this.emitQuad(w, p1, uvs, tile, 65535, cr, cg, cb, li, alpha, 0.94);
          this.emitQuad(w, p2, uvs, tile, 65535, cr, cg, cb, li, alpha, 0.94);
          continue;
        }
        if (shape === SH_BOXES || shape === SH_CACTUS || (shape === SH_MODEL && b.solid)) {
          let boxes;
          if (shape === SH_CACTUS) boxes = [[1, 0, 1, 15, 16, 15]];
          else if (shape === SH_MODEL) boxes = [[0, 0, 0, 16, 16, 16]];
          else { try { boxes = b.boxes ? b.boxes(meta) : null; } catch (e) { boxes = null; } }
          if (!boxes || !boxes.length) continue;
          const tint = this.tintFor(ch, lx, lz, b);
          const cr0 = tint ? l3c(tint[0]) : 255, cg0 = tint ? l3c(tint[1]) : 255, cb0 = tint ? l3c(tint[2]) : 255;
          const w = b.render === 'translucent' ? trW : opW;
          for (const bx of boxes) {
            const ax = bx[0] / 16, ay = bx[1] / 16, az = bx[2] / 16, bxx = bx[3] / 16, byy = bx[4] / 16, bzz = bx[5] / 16;
            for (let f = 0; f < 6; f++) {
              const n = L3_FACES[f].n;
              let flush = false;
              if (f === 0) flush = ax <= 0.001; else if (f === 1) flush = bxx >= 0.999;
              else if (f === 2) flush = ay <= 0.001; else if (f === 3) flush = byy >= 0.999;
              else if (f === 4) flush = az <= 0.001; else flush = bzz >= 0.999;
              const nid = nbId(wx + n[0], wy + n[1], wz + n[2]);
              if (nid < 0) continue;
              if (flush && SOLIDCUBE[nid]) continue;
              const layer = shape === SH_MODEL ? l3TileOf(b, 0, meta) : l3TileOf(b, f, meta);
              const overlay = shape === SH_MODEL ? 0 : (b.overlay ? b.overlay[f] : 0);
              let cr = cr0, cg = cg0, cb = cb0;
              if (shape !== SH_MODEL && !tint) { cr = 255; cg = 255; cb = 255; }
              this.emitBoxFace(w, f, lx, wy, lz, ax, ay, az, bxx, byy, bzz, layer, overlay || 0, cr, cg, cb, litOf(nbLight(wx + n[0], wy + n[1], wz + n[2])), 255, L3_FACE_SHADE[f]);
            }
          }
          continue;
        }
        if (shape === SH_CUBE) {
          const tint = this.tintFor(ch, lx, lz, b);
          const tr = b.render === 'translucent', w = tr ? trW : opW;
          const isLeaf = b.key && /leaves$/.test(b.key);
          for (let f = 0; f < 6; f++) {
            const n = L3_FACES[f].n;
            const nid = nbId(wx + n[0], wy + n[1], wz + n[2]);
            if (nid < 0) continue;
            if (SOLIDCUBE[nid]) continue;
            if (b.cullSame && nid === id) continue;
            if (isLeaf && nid && BLOCKS[nid] && BLOCKS[nid].key && /leaves$/.test(BLOCKS[nid].key)) continue;
            if (tr && nid === id) continue;
            if (tr && BLOCKS[nid] && BLOCKS[nid].render === 'translucent' && nid !== id && BLOCKS[nid].shape === SH_CUBE) continue;
            const layer = l3TileOf(b, f, meta);
            let overlay = b.overlay ? (b.overlay[f] || 0) : 0;
            let cr = 255, cg = 255, cb = 255;
            if (id === 2) {
              if ((meta & 1) && f !== 2 && f !== 3) overlay = 0;
              else if (f === 3) { if (tint) { cr = l3c(tint[0]); cg = l3c(tint[1]); cb = l3c(tint[2]); } }
              if (overlay && tint) { cr = l3c(tint[0]); cg = l3c(tint[1]); cb = l3c(tint[2]); }
              if (f === 2) overlay = 0;
            } else if (tint) { cr = l3c(tint[0]); cg = l3c(tint[1]); cb = l3c(tint[2]); }
            const lg = nbLight(wx + n[0], wy + n[1], wz + n[2]);
            this.emitBoxFace(w, f, lx, wy, lz, 0, 0, 0, 1, 1, 1, layer, overlay, cr, cg, cb, litOf(lg), 255, L3_FACE_SHADE[f]);
          }
          continue;
        }
      }
    }
  }
  buildLod(world, ch, lod, opW, trW, dim) {
    const N = Math.floor(16 / lod), cols = N + 2;
    const cells = new Array(cols * cols);
    const bx0 = ch.cx << 4, bz0 = ch.cz << 4;
    const half = Math.floor(lod / 2);
    for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) {
      const wx = bx0 + i * lod + half, wz = bz0 + j * lod + half;
      cells[(j + 1) * cols + i + 1] = this.columnTop(world, wx, wz, dim === 'nether' ? 120 : undefined);
    }
    const litOf = (lg) => this.litOf(lg, dim);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = cells[(j + 1) * cols + i + 1]; if (!c) continue;
      const b = BLOCKS[c.id]; if (!b) continue;
      const x0 = i * lod, z0 = j * lod, x1 = x0 + lod, z1 = z0 + lod, h = c.top;
      const tint = this.tintFor(c.ch, (c.col & 15), (c.col >> 4), b);
      const crT = tint ? l3c(tint[0]) : 255, cgT = tint ? l3c(tint[1]) : 255, cbT = tint ? l3c(tint[2]) : 255;
      const w = b.render === 'translucent' ? trW : opW;
      const isWater = c.id === L3_WATER_ID || b.key === 'water';
      const alpha = isWater ? 190 : 255;
      const li = litOf(c.lg);
      let topOverlay = 0, topCr = 255, topCg = 255, topCb = 255;
      if (c.id === 2) { topCr = crT; topCg = cgT; topCb = cbT; }
      else if (tint) { topCr = crT; topCg = cgT; topCb = cbT; }
      const topLayer = l3TileOf(b, 3, c.meta);
      this.emitQuad(w, [[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]], topLayer, topOverlay, topCr, topCg, topCb, li, alpha, 1.0);
      for (let fi = 0; fi < 4; fi++) {
        const f = [0, 1, 4, 5][fi], n = L3_FACES[f].n;
        const ni = i + n[0], nj = j + n[2];
        const nb = cells[(nj + 1) * cols + ni + 1];
        const baseY = nb ? Math.min(nb.top, h) : (h - Math.max(1.2, lod * 1.2));
        if (!(h > baseY + 0.02)) continue;
        const sideLayer = l3TileOf(b, f, c.meta);
        let sideOverlay = b.overlay ? (b.overlay[f] || 0) : 0;
        let cr = 255, cg = 255, cb = 255;
        if (c.id === 2) {
          if (c.meta & 1) sideOverlay = 0;
          if (sideOverlay && tint) { cr = crT; cg = cgT; cb = cbT; }
        } else if (tint) { cr = crT; cg = cgT; cb = cbT; }
        if (sideOverlay < 0) sideOverlay = 0;
        const sh = L3_FACE_SHADE[f];
        if (f === 0) this.emitQuad(w, [[x0, h, z1], [x0, h, z0], [x0, baseY, z0], [x0, baseY, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]], sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else if (f === 1) this.emitQuad(w, [[x1, h, z0], [x1, h, z1], [x1, baseY, z1], [x1, baseY, z0]], [[0, 0], [1, 0], [1, 1], [0, 1]], sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else if (f === 4) this.emitQuad(w, [[x1, h, z0], [x0, h, z0], [x0, baseY, z0], [x1, baseY, z0]], [[0, 0], [1, 0], [1, 1], [0, 1]], sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else this.emitQuad(w, [[x0, h, z1], [x1, h, z1], [x1, baseY, z1], [x0, baseY, z1]], [[0, 0], [1, 0], [1, 1], [0, 1]], sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
      }
    }
  }
  buildChunk(world, ch, lod, dim) {
    const opW = new L3Buf(512), trW = new L3Buf(128);
    if (lod === 1) this.buildVoxel(world, ch, opW, trW, dim); else this.buildLod(world, ch, lod, opW, trW, dim);
    return { ch, ver: ch.__mmVer | 0, lod, op: this.upload(opW), tr: this.upload(trW), last: this.frameId };
  }
  render(ctx, R, world, view, o, g) {
    const cw = Math.max(1, Math.floor(R.w)), chh = Math.max(1, Math.floor(R.h));
    const dim = o.dim || 'overworld';
    let skyTop, skyHor, fogC;
    if (dim === 'nether') { skyTop = [42, 10, 10]; skyHor = [142, 48, 26]; fogC = [116, 36, 22]; }
    else if (dim === 'end') { skyTop = [6, 5, 16]; skyHor = [44, 32, 76]; fogC = [36, 26, 62]; }
    else { skyTop = [48, 104, 210]; skyHor = [188, 224, 250]; fogC = [176, 214, 244]; }
    // 天空底色
    const grad = ctx.createLinearGradient(0, R.y, 0, R.y + chh);
    grad.addColorStop(0, 'rgb(' + skyTop.join(',') + ')'); grad.addColorStop(0.55, 'rgb(' + skyHor.join(',') + ')'); grad.addColorStop(1, 'rgb(' + fogC.join(',') + ')');
    ctx.fillStyle = grad; ctx.fillRect(R.x, R.y, cw, chh);
    if (dim === 'end') {
      const sd = (world && world.seed) || 7;
      for (let i = 0; i < 80; i++) {
        const sx = R.x + Math.floor(smHash2(i, 1, sd + 7) * cw), sy = R.y + Math.floor(smHash2(i, 2, sd + 7) * chh * 0.66);
        ctx.fillStyle = 'rgba(228,222,255,' + (0.22 + smHash2(i, 3, sd + 7) * 0.65).toFixed(2) + ')';
        ctx.fillRect(sx, sy, 1, 1);
      }
      if (this.lastStats) { this.lastStats.unloaded = false; }
    }
    const gl = this.gl, src = g && g.renderer && g.renderer.stripCanvas;
    if (!this.ok || !gl) { Font.center(ctx, '3D 实景需要 WebGL2 支持', R.x + cw / 2, R.y + chh / 2, '#FFD080'); return; }
    if (!this.ensureAtlas(src)) { Font.center(ctx, '正在加载原版方块贴图…', R.x + cw / 2, R.y + chh / 2, '#C8D4E4'); return; }

    const tx = view.cx, tz = view.cz;
    const baseY0 = ((g.player && g.player.pos) ? g.player.pos[1] : 64);
    const ct = this.columnTop(world, Math.floor(tx), Math.floor(tz), dim === 'nether' ? 120 : undefined);
    let ty = ct ? ct.top + 2.4 : baseY0 + 1.5;
    const ppb = Math.max(0.04, o.ppb || 1.5);
    const fov = 55 * Math.PI / 180, focalLy = (chh / 2) / Math.tan(fov / 2);
    const dist = Math.max(3.2, focalLy / ppb);
    const pitch = Math.max(0.12, Math.min(1.35, o.tilt || 0.62));
    const yaw = o.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const camX = tx + sn * cp * dist, camY = ty + sp * dist, camZ = tz + cs * cp * dist;
    const Fx = -sn * cp, Fy = -sp, Fz = -cs * cp, Rx = cs, Ry = 0, Rz = -sn, Ux = -sn * sp, Uy = cp, Uz = -cs * sp;
    const hw = cw / 2, hh = chh / 2;
    const range = Math.max(120, Math.min(9000, dist * 3.0 + 64));
    const fgStart = Math.max(8, dist * 1.05), fgEnd = dist * 2.35 + Math.max(48, range * 0.35);
    const near = Math.max(0.12, dist * 0.02), far = Math.max(near + 80, dist + range * 1.5 + 96);
    this.lastCam = { tx, ty, tz, camX, camY, camZ, Fx, Fy, Fz, Rx, Ry, Rz, Ux, Uy, Uz, focalLy, hw, hh, R: { x: R.x, y: R.y, w: cw, h: chh } };
    const proj = (wx, wy, wz) => {
      const vx = wx - camX, vy = wy - camY, vz = wz - camZ;
      const dep = vx * Fx + vy * Fy + vz * Fz; if (dep <= 0.25) return null;
      return { x: R.x + hw + (vx * Rx + vy * Ry + vz * Rz) * focalLy / dep, y: R.y + hh - (vx * Ux + vy * Uy + vz * Uz) * focalLy / dep, d: dep };
    };
    this.project = proj;
    // 太阳与云（画在 3D 地形后面，被 GL 实景遮挡）
    if (dim === 'overworld') {
      const sl = Math.hypot(0.45, 0.52, 0.72), dsx = -0.45 / sl, dsy = 0.52 / sl, dsz = -0.72 / sl;
      const fw = dsx * Fx + dsy * Fy + dsz * Fz;
      if (fw > 0.12) {
        const px = R.x + hw + (dsx * Rx + dsy * Ry + dsz * Rz) / fw * focalLy * 0.72;
        const py = R.y + hh - (dsx * Ux + dsy * Uy + dsz * Uz) / fw * focalLy * 0.72;
        if (py < R.y + chh * 0.62 && py > R.y - 120 && px > R.x - 120 && px < R.x + cw + 120) {
          const rr = Math.max(20, chh * 0.14), sg = ctx.createRadialGradient(px, py, 2, px, py, rr);
          sg.addColorStop(0, 'rgba(255,250,215,0.95)'); sg.addColorStop(0.35, 'rgba(255,244,190,0.42)'); sg.addColorStop(1, 'rgba(255,240,180,0)');
          ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(px, py, rr, 0, 6.3); ctx.fill();
          ctx.fillStyle = '#FFF8D8'; ctx.beginPath(); ctx.arc(px, py, Math.max(3, rr * 0.17), 0, 6.3); ctx.fill();
        }
      }
      const cloudY = Math.max(ty + 70, 130), span = Math.max(240, Math.min(2200, cw / ppb * 1.7));
      for (let q = 0; q < 14; q++) {
        const wx = tx + (smHash2(q, 21, 41) - 0.5) * span * 1.5, wz = tz + (smHash2(q, 22, 42) - 0.5) * span * 1.5;
        const wy = cloudY + smHash2(q, 23, 43) * 26, ww = Math.max(14, span * (0.05 + smHash2(q, 24, 44) * 0.08)), dd = ww * 0.45;
        const pa = proj(wx - ww / 2, wy, wz - dd / 2), pb = proj(wx + ww / 2, wy, wz - dd / 2), pd = proj(wx + ww / 2, wy, wz + dd / 2), pe = proj(wx - ww / 2, wy, wz + dd / 2);
        if (!pa || !pb || !pd || !pe) continue;
        if ((pa.y + pb.y + pd.y + pe.y) / 4 > R.y + chh * 0.6) continue;
        ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.lineTo(pd.x, pd.y); ctx.lineTo(pe.x, pe.y); ctx.closePath(); ctx.fill();
      }
    }
    // LOD 与可见区块
    let lod = 1;
    if (ppb < 1.2) lod = 2;
    if (ppb < 0.6) lod = 4;
    if (ppb < 0.3) lod = 8;
    if (ppb < 0.15) lod = 16;
    if (this.lastLod !== lod) { this.clearCache(); this.lastLod = lod; }
    this.frameId++;
    const candidates = [];
    if (world && world.chunks) {
      world.chunks.forEach((c) => {
        if (!c || !c.bs) return;
        const ccx = (c.cx << 4) + 8, ccz = (c.cz << 4) + 8;
        const dx = ccx - tx, dz = ccz - tz;
        if (Math.abs(dx) > range || Math.abs(dz) > range) return;
        const vx = ccx - camX, vy = (ty - camY), vz = ccz - camZ;
        const front = vx * Fx + vy * Fy + vz * Fz;
        candidates.push({ ch: c, dc: Math.hypot(dx, dz), front });
      });
    }
    candidates.sort((a, b) => a.dc - b.dc);
    const budget = (g && g.ui && typeof touchOn === 'function' && touchOn(g)) ? 6 : 9;
    const t0 = performance.now();
    let builtNow = 0, remaining = 0;
    const entries = [];
    for (const it of candidates) {
      const c = it.ch, key = c.cx + ',' + c.cz, ver = c.__mmVer | 0;
      let e = this.cache.get(key);
      if (e && (e.ch !== c || e.ver !== ver || e.lod !== lod)) { this.delMesh(e.op); this.delMesh(e.tr); this.cache.delete(key); e = null; }
      if (!e) {
        if (it.front < -90) { remaining++; continue; }
        if (builtNow >= 1 && performance.now() - t0 > budget) { remaining++; continue; }
        e = this.buildChunk(world, c, lod, dim); this.cache.set(key, e); builtNow++;
      }
      e.last = this.frameId;
      entries.push(e);
    }
    if (this.frameId % 180 === 0 && this.cache.size > 360) {
      for (const [key, e] of this.cache) {
        if (this.frameId - e.last > 200) { this.delMesh(e.op); this.delMesh(e.tr); this.cache.delete(key); }
      }
    }
    // GL 绘制
    const q = this.q = 2, pw = Math.max(1, Math.round(cw * q)), ph = Math.max(1, Math.round(chh * q));
    if (this.canvas.width !== pw || this.canvas.height !== ph) { this.canvas.width = pw; this.canvas.height = ph; }
    gl.viewport(0, 0, pw, ph);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);
    const U = this.uni;
    gl.uniform3f(U.uCam, camX - tx, camY - ty, camZ - tz);
    gl.uniform3f(U.uRight, Rx, Ry, Rz); gl.uniform3f(U.uUp, Ux, Uy, Uz); gl.uniform3f(U.uFwd, Fx, Fy, Fz);
    gl.uniform1f(U.uFocal, focalLy * q); gl.uniform1f(U.uHalfW, pw / 2); gl.uniform1f(U.uHalfH, ph / 2);
    gl.uniform1f(U.uNear, near); gl.uniform1f(U.uFar, far);
    gl.uniform2f(U.uAtlas, this.atlasW, this.atlasH); gl.uniform1f(U.uCols, this.cols);
    gl.uniform3f(U.uFog, fogC[0] / 255, fogC[1] / 255, fogC[2] / 255);
    gl.uniform1f(U.uFogStart, fgStart); gl.uniform1f(U.uFogEnd, fgEnd);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.atlasTex); gl.uniform1i(U.uTex, 0);
    // 不透明
    gl.uniform1f(U.uMode, 0); gl.uniform1f(U.uCut, 0.5);
    for (const e of entries) {
      if (!e.op) continue;
      gl.uniform3f(U.uChunkOff, (e.ch.cx << 4) - tx, -ty, (e.ch.cz << 4) - tz);
      gl.bindVertexArray(e.op.vao); gl.drawElements(gl.TRIANGLES, e.op.count, gl.UNSIGNED_INT, 0);
    }
    // 半透明（水、冰、染色玻璃）
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniform1f(U.uMode, 1); gl.uniform1f(U.uCut, 0.01);
    for (const e of entries) {
      if (!e.tr) continue;
      gl.uniform3f(U.uChunkOff, (e.ch.cx << 4) - tx, -ty, (e.ch.cz << 4) - tz);
      gl.bindVertexArray(e.tr.vao); gl.drawElements(gl.TRIANGLES, e.tr.count, gl.UNSIGNED_INT, 0);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    ctx.drawImage(this.canvas, R.x, R.y, cw, chh);
    const total = (world && world.chunks) ? world.chunks.size : 0;
    let visible = 0; for (const e of entries) if ((e.op && e.op.count) || (e.tr && e.tr.count)) visible++;
    this.lastStats = { total, built: entries.length, visible, loading: remaining > 0, unloaded: candidates.length === 0 && total > 0, near: entries.length };
  }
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
    // 游玩中打开 3D：直接显示当前所在维度、当前世界的真实方块
    if (this.mode === '3d' && game.state === 'play' && game.world) this.dim = game.dim || 'overworld';
    const p = game.player;
    this.view = { cx: 0, cz: 0 };
    if (game.state === 'play' && p && p.pos) { this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]); }
    else if (wm && wm.spawn) { this.view.cx = Math.floor(wm.spawn[0] || 0); this.view.cz = Math.floor(wm.spawn[2] || 0); }
    this.ppb = this.mode === '3d' ? 1.8 : 1.8; // 每方块占多少逻辑像素
    this.yaw3 = -0.65; this.tilt3 = 0.62;
    this.grid = null; this.gkey = ''; this.inflight = false; this.lastKey = ''; this.lastReq = 0;
    this.pool = null; this.poolSeed = '';
    this.markers = []; this.locIdx = 0; this.locBusy = false;
    this.note = ''; this.noteAt = 0; this.drag = null;
    this.s3d = null; this.s3dDirty = true; this.s3dKey = '';
    this.live3d = null;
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
    const k = amt === undefined ? Math.max(4, 48 / Math.max(0.05, this.ppb)) : amt;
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
      b(0, 1, () => this.live3D() ? '世界:实景' : '种子:' + this.seed, () => this.promptSeed(), ['3D 实景直接读取当前世界方块；切到 2D 可按种子预览', '2D 下点击可输入世界种子（数字或文字，文字按原版规则哈希）']),
      b(1, 1, () => '维度:' + SM_DIM_CN[this.dim], () => this.cycleDim(), ['主世界 / 下界 / 末地 循环切换（3D 实景跟随当前所在维度）']),
      b(2, 1, () => this.mode === '3d' ? '切到2D平面' : '切到3D实景', () => this.toggleMode(), ['2D 平面群系图 ⇄ 3D 实景世界（直接显示当前世界的真实方块和原版贴图）', '3D 里左键/单指拖动旋转，右键/左下方向键平移，滚轮/按钮缩放', '缩放范围 0.05x ~ 16x，拉近看单个方块，拉远看全局']),
      b(3, 1, () => '找:' + (this.live3D() ? '实景' : this.locLabel()), () => this.locateNext(), ['3D 实景直接显示当前世界；结构定位在 2D 平面图下使用']),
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
    if (this.live3d) { try { this.live3d.dispose(); } catch (e) { } this.live3d = null; }
    if (this.game && this.game.mapStream && this.game.mapStream.screen === this) this.game.mapStream = null;
  }
  say(text) { this.note = String(text || ''); this.noteAt = performance.now(); }
  // 3D 实景：游玩中直接读取当前世界的方块（超平坦 / 单一生物群系 / 虚空 / 默认世界通用）
  live3D() {
    const g = this.game;
    return this.mode === '3d' && g && g.state === 'play' && !!g.world && (g.dim || 'overworld') === this.dim;
  }
  // ---- 状态切换 ----
  promptSeed() {
    if (this.live3D()) { this.say('3D 实景直接显示当前世界的真实方块；要按种子预览请切到 2D 平面图'); return; }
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
    if (this.live3D()) { this.say('3D 实景跟随你当前所在的维度；要切换预览维度请先切回 2D'); return; }
    this.dim = SM_DIMS[(SM_DIMS.indexOf(this.dim) + 1) % SM_DIMS.length];
    const s = this.game.settings || (this.game.settings = {}); s.seedMapDim = this.dim; try { this.game.saveSettings(); } catch (e) { }
    this.markers = []; this.locIdx = 0; this.lastKey = ''; this.s3dDirty = true;
    this.say('已切换到' + SM_DIM_CN[this.dim]);
  }
  toggleMode() {
    this.mode = this.mode === '3d' ? '2d' : '3d';
    const s = this.game.settings || (this.game.settings = {}); s.seedMap3d = this.mode === '3d'; try { this.game.saveSettings(); } catch (e) { }
    const g = this.game;
    if (this.mode === '3d' && g.state === 'play' && g.world) {
      this.dim = g.dim || 'overworld';
      const p = g.player; if (p && p.pos) { this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]); }
      this.ppb = 1.8;
      this.say('3D 实景：实时显示当前世界已加载的真实方块与原版贴图（滚轮/按钮缩放 0.05x~16x）');
    } else {
      this.ppb = this.mode === '3d' ? 1.5 : 1.8;
      this.say(this.mode === '3d' ? '已切到 3D 立体视角：拖动旋转，左下方向键平移' : '已切回 2D 平面群系图');
    }
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  zoomBy(f) {
    const live = this.live3D();
    const min = this.mode === '3d' ? (live ? 0.05 : 0.42) : 0.25;
    const max = this.mode === '3d' ? (live ? 16 : 4.2) : 16;
    this.ppb = Math.max(min, Math.min(max, this.ppb * f));
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  recenter() {
    const g = this.game, p = g.player;
    if (this.live3D() && g.state === 'play' && p && p.pos) {
      this.dim = g.dim || 'overworld';
      this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]);
      this.say('已回到玩家位置');
    } else if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) {
      this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]);
      this.say('已回到玩家位置');
    } else {
      const wm = g.worldMeta; this.view.cx = wm && wm.spawn ? Math.floor(wm.spawn[0] || 0) : 0; this.view.cz = wm && wm.spawn ? Math.floor(wm.spawn[2] || 0) : 0;
      this.say('已回到出生点');
    }
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  locList() { return SM_LOCATE[this.dim] || []; }
  locLabel() { const l = this.locList(), e = l[this.locIdx % l.length]; return e ? e[1] : '结构'; }
  locateNext() {
    if (this.live3D()) { this.say('3D 实景只显示当前已加载区块的真实方块；要按种子找结构请切到 2D 平面图'); return; }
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
    // 游玩中 3D 永远跟随当前所在维度
    if (this.mode === '3d' && g.state === 'play' && g.world && g.dim && g.dim !== this.dim) { this.dim = g.dim; this.markers = []; this.s3dDirty = true; this.s3dKey = ''; }
    const isLive = this.live3D();
    if (!isLive && g.mapStream && g.mapStream.screen === this) g.mapStream = null;
    if (!isLive) this.tickRequest(ui);
    // 顶栏文字
    const title = isLive ? ('世界实景  ' + SM_DIM_CN[this.dim] + '  [3D 真实方块·实时]') : ('种子地图  ' + this.seed + (this.mode === '3d' ? '  [3D 立体]' : '  [2D 平面]'));
    Font.draw(c, fitText(title, ui.w - 8), 4, 5, '#FFFF80', false);
    if (this.note) Font.draw(c, fitText(this.note, ui.w - 8), 4, 14, (performance.now() - this.noteAt < 5000) ? '#A8D8FF' : '#78889A', false);
    else if (isLive) {
      const nch = g.world && g.world.chunks ? g.world.chunks.size : 0;
      const wt = g.world ? (g.world.voidWorld ? '虚空' : (g.world.flatAll || g.world.flat ? '超平坦' : (g.world.fixedBiome != null ? '单一生物群系' : '默认'))) : '';
      Font.draw(c, fitText(`${SM_DIM_CN[this.dim]}${wt ? '·' + wt : ''} · 已加载 ${nch} 区块 · ${this.ppb.toFixed(2)} px/格 · 原版贴图${this.dim === 'nether' ? ' · 已隐去顶部岩层' : ''}`, ui.w - 8), 4, 14, '#9AA8B8', false);
    }
    else Font.draw(c, fitText(`${SM_DIM_CN[this.dim]} · 中心 ${Math.round(this.view.cx)}, ${Math.round(this.view.cz)} · ${this.ppb.toFixed(2)} px/格`, ui.w - 8), 4, 14, '#9AA8B8', false);
    // 地图区域
    c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    if (this.mode === '3d') this.draw3D(ui, R); else this.draw2D(ui, R);
    c.restore();
    c.strokeStyle = 'rgba(150,170,200,0.5)'; c.lineWidth = 1; c.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
    // 加载提示（种子 2D 生成用；3D 实景在 draw3DLive 里自带提示）
    if (!isLive) {
      if (!this.grid || this.grid.dim !== this.dim) Font.center(c, '正在生成地形…', R.x + R.w / 2, R.y + R.h / 2, '#C8D4E4');
      else if (this.inflight) Font.draw(c, '更新中…', R.x + R.w - Font.width('更新中…') - 4, R.y + R.h - 11, '#8FA8C0', false);
    }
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
  // ---- 3D 实景：当前世界真实方块（WebGL + 原版贴图）+ 标记 / 玩家 / 指北针 ----
  draw3DLive(ui, R) {
    const g = this.game, world = g.world, c = ui.ctx;
    if (!world) return;
    if (!this.live3d) this.live3d = new LiveWorld3D();
    const live = this.live3d;
    // 按地图视野范围请求流式加载区块（围绕当前视图中心，桌面最多 21×21 区块，手机 13×13；玩家周围始终保留）
    const halfDiag = Math.hypot(R.w, R.h) / 2 / Math.max(0.05, this.ppb || 1.8);
    const touch = this.touchUI();
    const capR = touch ? 6 : 9;
    const need = Math.ceil(halfDiag / 16) + 1;
    const rd = (g.settings && g.settings.renderDist | 0) || 8;
    const mr = Math.max(2, Math.min(capR, Math.max(need, Math.min(rd, capR))));
    g.mapStream = { cx: Math.floor(this.view.cx) >> 4, cz: Math.floor(this.view.cz) >> 4, r: mr, world, screen: this };
    live.render(c, R, world, this.view, { ppb: this.ppb, yaw: this.yaw3, tilt: this.tilt3, dim: this.dim }, g);
    const cw = R.w, ch = R.h;
    const ls = live.lastStats || {};
    if (ls.unloaded) {
      Font.center(c, '正在加载这片区域的区块…', R.x + R.w / 2, R.y + R.h / 2 - 6, '#DCE8F8');
      Font.center(c, '按当前视野流式读取世界，可继续拖动浏览，或点「回中」返回玩家', R.x + R.w / 2, R.y + R.h / 2 + 6, '#9FB4CC');
    } else if (ls.total > 0 && ls.built === 0) {
      Font.center(c, '正在构建实景地形…', R.x + R.w / 2, R.y + R.h / 2, '#C8D4E4');
    } else if (ls.loading) {
      const txt = '实景加载中 ' + ls.built + '/' + ls.total;
      const tw = Font.width(txt) + 8;
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(R.x + 4, R.y + 4, tw, 12);
      Font.draw(c, txt, R.x + 8, R.y + 5, '#CFE0F4', false);
    } else if (ls.total > 0 && ls.visible === 0 && !ls.unloaded) {
      Font.center(c, '当前区域没有可显示的方块（虚空 / 未生成地形）', R.x + R.w / 2, R.y + R.h / 2, '#C8D4E4');
    }
    const proj = (x, y, z) => (live.project ? live.project(x, y, z) : null);
    // 结构标记
    for (const m of this.markers) {
      let top = null;
      try { top = live.columnTop(world, Math.floor(m.x), Math.floor(m.z), this.dim === 'nether' ? 120 : undefined); } catch (e) { top = null; }
      if (!top) continue;
      const q = proj(m.x, top.top + 2.5, m.z); if (!q) continue;
      const mx = q.x, my = q.y; if (mx < R.x - 20 || mx > R.x + cw + 20 || my < R.y - 20 || my > R.y + ch + 20) continue;
      c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my + 8); c.lineTo(mx, my + 1); c.stroke();
      c.beginPath(); c.moveTo(mx, my - 5); c.lineTo(mx + 4, my); c.lineTo(mx, my + 5); c.lineTo(mx - 4, my); c.closePath();
      c.fillStyle = m.col || '#FFD24A'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke();
      if (m.name) {
        const lx = Math.max(R.x + 2, Math.min(R.x + cw - Font.width(m.name) - 6, mx + 6)), ly = Math.max(R.y + 2, Math.min(R.y + ch - 12, my - 6));
        c.fillStyle = 'rgba(0,0,0,0.62)'; c.fillRect(lx - 2, ly - 1, Font.width(m.name) + 4, 10);
        Font.draw(c, m.name, lx, ly, '#FFFFFF', false);
      }
    }
    // 玩家位置
    const pl = g.player;
    if (g.state === 'play' && pl && pl.pos) {
      const q = proj(pl.pos[0], pl.pos[1] + 1.6, pl.pos[2]);
      if (q) {
        const pyaw = pl.yaw || 0, fwx = -Math.sin(pyaw), fwz = -Math.cos(pyaw);
        const q2 = proj(pl.pos[0] + fwx * 4, pl.pos[1] + 1.6, pl.pos[2] + fwz * 4);
        let dx = 0, dy = -1;
        if (q2) { dx = q2.x - q.x; dy = q2.y - q.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; }
        const bx = -dy, by = dx;
        c.beginPath(); c.moveTo(q.x + dx * 7, q.y + dy * 7); c.lineTo(q.x - dx * 4 + bx * 4, q.y - dy * 4 + by * 4); c.lineTo(q.x - dx * 2, q.y - dy * 2); c.lineTo(q.x - dx * 4 - bx * 4, q.y - dy * 4 - by * 4); c.closePath();
        c.fillStyle = '#FFFFFF'; c.fill(); c.strokeStyle = '#000'; c.lineWidth = 1.2; c.stroke();
      }
    }
    // 指北针（随镜头旋转）
    const cam = live.lastCam;
    if (cam) {
      const nx = -cam.Rz, ny = cam.Uz, nl = Math.hypot(nx, ny) || 1, ndx = nx / nl, ndy = ny / nl, ccx = R.x + cw - 19, ccy = R.y + 19;
      c.fillStyle = 'rgba(8,12,20,0.62)'; c.beginPath(); c.arc(ccx, ccy, 13, 0, 6.3); c.fill();
      c.strokeStyle = 'rgba(200,210,230,0.45)'; c.lineWidth = 1; c.stroke();
      c.fillStyle = '#FF6B6B'; c.beginPath(); c.moveTo(ccx + ndx * 10, ccy + ndy * 10); c.lineTo(ccx - ndy * 3.2 - ndx * 3, ccy + ndx * 3.2 - ndy * 3); c.lineTo(ccx + ndy * 3.2 - ndx * 3, ccy - ndx * 3.2 - ndy * 3); c.closePath(); c.fill();
      Font.center(c, 'N', ccx, ccy - 4, '#FFFFFF', false);
    }
    this.drawPanPad(c, R);
    // 操作提示
    const hint = this.touchUI() ? '单指拖动旋转 · 左下方向键平移 · 底部按钮缩放' : '左键拖动旋转 · 右键平移 · 滚轮缩放 0.05x~16x';
    const hwd = Math.min(cw - 8, Font.width(hint) + 8);
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(R.x + cw - hwd - 4, R.y + ch - 14, hwd, 12);
    Font.draw(c, hint, R.x + cw - hwd, R.y + ch - 13, '#B8C8D8', false);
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
    if (this.live3D()) return this.draw3DLive(ui, R);
    const c = ui.ctx, grid = this.grid;
    c.fillStyle = '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
    if (!grid || grid.dim !== this.dim) return;
    const sig = this.s3dSig(grid);
    if (this.s3dDirty || this.s3dKey !== sig || !this.s3d) this.render3D(grid);
    if (this.s3d) c.drawImage(this.s3d, R.x, R.y);
    this.drawPanPad(c, R);
  }
  // 触屏 3D 平移方向键（左下角；电脑上隐藏，用右键拖动 / WASD 平移）
  drawPanPad(c, R) {
    if (!this.touchUI()) return;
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
if (typeof window !== 'undefined') { window.Minimap = Minimap; window.SeedMapScreen = SeedMapScreen; window.mmDrawHud = mmDrawHud; }