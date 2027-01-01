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
  // 数据包自定义群系：优先用群系 JSON 里写的草/水颜色
  try {
    if (typeof DataPacks !== 'undefined' && DataPacks.customBiomes) {
      const cb = DataPacks.customBiomes[name] || DataPacks.customBiomes['minecraft:' + name];
      if (cb) {
        let g = cb.grass;
        if (!g && cb.water) g = cb.water;
        if (!g) { g = [124, 189, 107]; }
        MM_COL_CACHE.set(name, g); return g;
      }
    }
  } catch (e) { }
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
  rowsDone: 0, ready: false, dirty: true, pendingPut: false, building: false, hasImage: false,
  bImg: null, bData: null, dispAX: 0, dispAZ: 0, dispStep: 1, dispDim: '', dispWorldId: '',
  anchorX: 0, anchorZ: 0, step: 1, zoom: 0, dim: '', worldId: '', rev: -1, lastBuildAt: 0, lastPut: 0, putDirty: false,
  init() {
    if (this.cv) return;
    this.cv = document.createElement('canvas'); this.cv.width = this.cv.height = MM_N;
    this.ctx = this.cv.getContext('2d');
    this.img = this.ctx.createImageData(MM_N, MM_N);
    this.data = this.img.data; // 兼容别名：构建缓冲使用
    this.bImg = this.ctx.createImageData(MM_N, MM_N);
    this.bData = this.bImg.data;
    this.order = [];
    for (let d = 0; d < MM_N / 2; d++) { this.order.push(MM_N / 2 + d); this.order.push(MM_N / 2 - 1 - d); }
  },
  // 双缓冲：先画到 bData，整张完成后一次性 putImageData 交换；旧的完整地图在重建期间一直显示，避免黑闪
  begin(g, ax, az, zoom, step, worldId) {
    this.init();
    const gdim = g.dim || 'overworld';
    const hard = !this.hasImage || gdim !== this.dispDim || worldId !== this.dispWorldId || (this.building && (gdim !== this.dim || worldId !== this.worldId));
    if (hard) {
      this.ctx.clearRect(0, 0, MM_N, MM_N);
      this.hasImage = false;
      this.dispAX = ax; this.dispAZ = az; this.dispStep = step; this.dispDim = gdim; this.dispWorldId = worldId;
    }
    this.anchorX = ax; this.anchorZ = az; this.zoom = zoom; this.step = step; this.dim = gdim; this.worldId = worldId;
    this.rowsDone = 0; this.ready = false; this.building = true; this.dirty = false; this.lastBuildAt = performance.now();
    this.rev = g.world.__mmRev | 0;
    const d = this.bData; for (let i = 3; i < d.length; i += 4) d[i] = 0; // 构建缓冲透明（界面继续显示旧图）
  },
  // 单个方块柱的颜色（原版地图配色 + 坡面明暗），返回 [r,g,b,a] 写入
  colOf(g, wx, wz, prevH) {
    const w = g.world;
    if (!w.isLoaded(wx, wz)) return null;
    let y = (w.mapSurfaceY ? w.mapSurfaceY(wx, wz) : w.surfaceY(wx, wz)), id = 0, meta = 0;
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
    if (!this.building || this.rowsDone >= MM_N || !g.world) return;
    const t0 = performance.now(), d = this.bData, N = MM_N, step = this.step;
    const wx0 = Math.round(this.anchorX) - (N >> 1) * step, wz0 = Math.round(this.anchorZ) - (N >> 1) * step;
    while (this.rowsDone < N && performance.now() - t0 < budgetMs) {
      const py = this.order[this.rowsDone++], wz = wz0 + py * step;
      let prevH = 0;
      for (let px = 0; px < N; px++) {
        const wx = wx0 + px * step;
        const r = this.colOf(g, wx, wz, prevH);
        const k = (py * N + px) * 4;
        if (!r) { d[k + 3] = 0; }
        else { prevH = r.y; const c = r.c; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; }
      }
    }
    if (this.rowsDone >= N) {
      // 整张完成才原子替换到显示画布，并记录与这张图对应的锚点/步长
      this.ctx.putImageData(this.bImg, 0, 0);
      this.dispAX = this.anchorX; this.dispAZ = this.anchorZ; this.dispStep = this.step;
      this.dispDim = this.dim; this.dispWorldId = this.worldId;
      this.hasImage = true; this.ready = true; this.building = false; this.dirty = true;
      this.lastBuildAt = performance.now(); this.lastPut = performance.now();
    }
  },
};

// ---- 联机房间：房主开关房客能否打开 3D 地图 / 种子地图 ----
const ROOM3D_CHAT = '[ROOM3D]';
function room3DAllowed(g) {
  if (!g) return true;
  if (g.p2pGuest) return g.p2pGuest.allow3d !== false;
  if (g.p2pHost) return true;
  if (g.net && g.net.room) {
    if (g.net.room.isOwner) return true;
    return g.netRoomAllow3d !== false;
  }
  return true;
}
function openSeedMap(g, parent) {
  if (!room3DAllowed(g)) {
    try { g.ui.message('房主已关闭 3D 地图，房客暂时不能打开', '#FFAA00'); } catch (e) { }
    return false;
  }
  // 从种子地图里点「设置」进地图模组设置再回来时，接着上次的种子 / 维度 / 视图位置，不跳回玩家身边
  const r = g._smResume; g._smResume = null;
  const scr = new SeedMapScreen(g, parent || null, r ? { seed: r.seed, dim: r.dim, mode: r.mode } : undefined);
  if (r) {
    scr.view.cx = r.cx; scr.view.cz = r.cz;
    if (r.bpp2) scr.bpp2 = r.bpp2;
    if (r.mode === '3d') { scr.yaw3 = r.yaw3; scr.tilt3 = r.tilt3; scr.cutY = r.cutY; }
    scr.userMoved = true;
  }
  g.ui.open(scr);
  return true;
}
function notifyRoom3DPermission(g, announce) {
  let ok = true;
  try { ok = room3DAllowed(g); } catch (e) { }
  if (ok) {
    if (announce) { try { g.ui.message('房主允许打开 3D 地图了', '#55FF55'); } catch (e) { } }
    return;
  }
  try {
    const scr = g && g.ui && g.ui.screen;
    if (typeof SeedMapScreen !== 'undefined' && scr instanceof SeedMapScreen) scr.closeScreen();
  } catch (e) { }
  if (announce) { try { g.ui.message('房主已关闭 3D 地图，房客暂时不能打开', '#FFAA00'); } catch (e) { } }
}
// 服务器房间没有自定义房间设置协议：房主用一条隐藏聊天消息同步 3D 地图开关，只有房主发的才生效
function applyRoom3DChat(g, text, from) {
  text = String(text || '');
  if (!text.startsWith(ROOM3D_CHAT)) return false;
  try {
    const owner = g && g.net && g.net.room && g.net.room.owner;
    if (owner && from && String(from).toLowerCase() !== String(owner).toLowerCase()) return true;
    const v = text.slice(ROOM3D_CHAT.length).trim() !== '0';
    const changed = (g.netRoomAllow3d !== false) !== v;
    g.netRoomAllow3d = v;
    notifyRoom3DPermission(g, changed);
  } catch (e) { }
  return true;
}
function sendNetRoom3D(g, v) {
  if (!(g && g.net && g.net.room && g.net.room.isOwner)) return;
  g.netRoomAllow3d = !!v;
  try { g.net.send({ t: 'chat', text: ROOM3D_CHAT + (v ? '1' : '0') }); } catch (e) { }
}

// 小地图在 HUD 上的位置与尺寸（默认右上角，F3 调试时自动右下角；可自定义四角或任意位置）
function mmRect(ui) {
  const s = ui.game.settings || {};
  const sw = ui.w, sh = ui.h;
  const size = Math.round(Math.max(36, Math.min(72, Math.min(sw, sh) * 0.30)) * Math.max(0.7, Math.min(1.6, Number(s.minimapSize) || 1)));
  const sf = ui.safe ? ui.safe() : null;
  const l = (sf && sf.l) || 0, r = (sf && sf.r) || 0, t = (sf && sf.t) || 0, b = (sf && sf.b) || 0;
  const padL = l + 4, padT = t + 4, padR = r + 4, padB = b + 6;
  const minX = padL, maxX = Math.max(minX, sw - size - padR);
  const minY = padT, maxY = Math.max(minY, sh - size - padB);
  const pos = s.minimapPos || 'auto';
  let x, y;
  if (pos === 'custom') {
    const fx = Math.max(0, Math.min(1, Number.isFinite(+s.minimapX) ? +s.minimapX : 0.5));
    const fy = Math.max(0, Math.min(1, Number.isFinite(+s.minimapY) ? +s.minimapY : 0.5));
    x = minX + (maxX - minX) * fx; y = minY + (maxY - minY) * fy;
  } else {
    const p = pos === 'auto' ? (ui.debug ? 'br' : 'tr') : pos;
    const left = p === 'tl' || p === 'bl', bottom = p === 'bl' || p === 'br';
    x = left ? minX : maxX; y = bottom ? maxY : minY;
  }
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

// ============================== 小地图生物图标（Xaero 风格）=================================
// 小地图设置「生物显示方式」＝生物图标（默认）时，把每个生物的头像直接画在小地图上（取模型头部的
// 正面贴图）；选「圆点」时是原来的红绿小圆点。头像按「模型层 + 贴图」缓存成 16×16 的 canvas。
const MM_ICON = { uv: new Map(), cache: new Map() };

// 模型层（ENTITY_DATA.layers 的 key）头部的「正面」在贴图里占的矩形，归一化 0..1：[u0, v0, u1, v1]
// 有 head 节点用 head（同一头部的多个正面面取最大的一块：头部主方块，鼻/角这些小方块自然落选）；
// 没有 head 的（史莱姆、恶魂、鱿鱼…）退而取整个模型正面里最大的一块（史莱姆的方块 / 恶魂的脸）
function mmHeadFaceUV(key) {
  if (MM_ICON.uv.has(key)) return MM_ICON.uv.get(key);
  let out = null;
  const L = typeof ENTITY_DATA !== 'undefined' && ENTITY_DATA.layers && ENTITY_DATA.layers[key];
  if (L) {
    const front = (node) => {
      let best = null, bestA = 0;
      for (const f of node[7] || []) {
        if (!(f[2] <= -0.5)) continue;                       // 只要朝 -Z 的正面
        let u0 = 9, u1 = -1, v0 = 9, v1 = -1;
        for (let i = 0; i < 4; i++) { const u = f[3 + i * 5 + 3], v = f[3 + i * 5 + 4]; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
        const a = (u1 - u0) * (v1 - v0);
        if (a > bestA) { bestA = a; best = [u0, v0, u1, v1]; }
      }
      return best;
    };
    let headUV = null, looseUV = null, anyUV = null;
    const walk = (a) => {
      const kids = a[8]; if (!kids) return;
      for (const k in kids) {
        const n = kids[k], f = n[7] && n[7].length ? front(n) : null;
        if (f) {
          if (k === 'head' && !headUV) headUV = f;
          else if (/(^|_)head$/.test(k) && !looseUV) looseUV = f;
          if (!anyUV || (f[2] - f[0]) * (f[3] - f[1]) > (anyUV[2] - anyUV[0]) * (anyUV[3] - anyUV[1])) anyUV = f;
        }
        walk(n);
      }
    };
    walk(L.root);
    out = headUV || looseUV || anyUV;
  }
  MM_ICON.uv.set(key, out);
  return out;
}

// 把一块贴图区域做成 16×16 的头像：保持长宽比（鸡的脸是 4×6），按比例居中
function mmIconCanvas(key, img, sx, sy, sw, sh) {
  const S = 16, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const k = Math.min(S / sw, S / sh), w = sw * k, h = sh * k;
  x.drawImage(img, sx, sy, sw, sh, (S - w) / 2, (S - h) / 2, w, h);
  MM_ICON.cache.set(key, cv);
  return cv;
}

// 其他玩家的头像：皮肤的脸（8,8 起 8×8）+ 帽子层（40,8 起 8×8），和皮肤列表里的头像一样
function mmPlayerIcon(g, e) {
  const r = g.renderer, look = e.look || null;
  let img = null;
  if (look && look.skin && typeof Skins !== 'undefined' && Skins.faceOf) img = Skins.faceOf(look.skin);
  if (!img) img = r.images.steve;
  if (!img || !img.width) return null;
  const key = 'p|' + ((look && look.skin) || 'steve');
  if (MM_ICON.cache.has(key)) return MM_ICON.cache.get(key);
  const S = 16, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
  const u = img.width / 64;
  x.drawImage(img, 8 * u, 8 * u, 8 * u, 8 * u, 0, 0, S, S);
  try { x.drawImage(img, 40 * u, 8 * u, 8 * u, 8 * u, -1, -1, S + 2, S + 2); } catch (err) { }
  MM_ICON.cache.set(key, cv);
  return cv;
}

// 某个实体的小地图头像 canvas；给不出（贴图还没加载好、模型没有头和正面）返回 null → 那一只那一帧用圆点
function mmEntityIcon(g, e) {
  const r = g.renderer;
  const isPlayer = (typeof NetPlayer !== 'undefined' && e instanceof NetPlayer) || (typeof GuestAvatar !== 'undefined' && e instanceof GuestAvatar) || (e.remote && e.name) || e.type === 'player';
  if (isPlayer) return mmPlayerIcon(g, e);
  let key = null, img = null, sx = 0, sy = 0, sw = 0, sh = 0;
  if (typeof e.texKey === 'function' && typeof e.layerKey === 'function') {
    // 原版模型层（VMob）：头部正面的 uv 直接在 ENTITY_DATA 里
    const lk = e.layerKey(); if (!lk) return null;
    const tk = e.texKey(r); if (!tk) return null;
    key = 'v|' + lk + '|' + tk;
    if (MM_ICON.cache.has(key)) return MM_ICON.cache.get(key);
    const uv = mmHeadFaceUV(lk); if (!uv) { MM_ICON.cache.set(key, null); return null; }
    img = r.images[tk];
    if (!img && tk.indexOf('@mix:') === 0) img = r.images['@' + tk.slice(5).split('|')[0].split('*')[0]];
    if (!img || !img.width) return null;    // 贴图还在加载：下一帧再试
    sx = uv[0] * img.width; sy = uv[1] * img.height; sw = (uv[2] - uv[0]) * img.width; sh = (uv[3] - uv[1]) * img.height;
  } else if (e.T && e.T.model && !e.T.vm) {
    // 旧式方块模型（猪、牛、羊、僵尸、苦力怕、末影人…）：head 方块 [u,v,…,w,h,d]，正面 = (u+d, v+d, w, h)
    const tex = e.T.tex || e.T.model, mdl = r.models && r.models[e.T.model];
    img = r.images[tex]; if (!img || !img.width) return null;
    key = 'b|' + e.T.model + '|' + tex;
    if (MM_ICON.cache.has(key)) return MM_ICON.cache.get(key);
    const hp = mdl && mdl.parts && mdl.parts.find((p) => p.name === 'head');
    let bx = hp && hp.boxes && hp.boxes[0];
    if (!bx) {
      // 没有 head 部件的（恶魂、岩浆怪、炽足兽）：取整个模型里正面最大的一块方块，那一面就是它的脸
      let bestA = 0;
      for (const pt of (mdl && mdl.parts) || []) for (const q of pt.boxes || []) { const a = q[5] * q[6]; if (a > bestA) { bestA = a; bx = q; } }
    }
    if (!bx) { MM_ICON.cache.set(key, null); return null; }
    sx = bx[0] + bx[7]; sy = bx[1] + bx[7]; sw = bx[5]; sh = bx[6];
  } else return null;
  if (!(sw > 0 && sh > 0)) { MM_ICON.cache.set(key, null); return null; }
  return mmIconCanvas(key, img, sx, sy, sw, sh);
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
    const gdim = g.dim || 'overworld';
    const far = Math.abs(ax - Minimap.anchorX) > step * 3 || Math.abs(az - Minimap.anchorZ) > step * 3;
    const targetDiff = Minimap.dim !== gdim || Minimap.worldId !== worldId;
    const dispDiff = !Minimap.hasImage || Minimap.dispDim !== gdim || Minimap.dispWorldId !== worldId;
    const restart = Minimap.building ? targetDiff : (dispDiff || targetDiff || Minimap.zoom !== zoom || far || Minimap.rev !== (g.world.__mmRev | 0) || (Minimap.ready && now - Minimap.lastBuildAt > 1500));
    // 构建进行中时，软变化（移动/缩放/版本）等这张画完再开始，不清掉正在显示的上一张完整图
    if (restart) Minimap.begin(g, ax, az, zoom, step, worldId);
    Minimap.buildStep(g, 2.2);

    const sw = ui.w, sh = ui.h;
    const round = !!s.minimapRound;
    const R0 = mmRect(ui), size = R0.w, x = R0.x, y = R0.y;

    c.save();
    mmShape(c, x, y, size, round);
    c.save(); c.clip();
    const bgA = Math.max(0, Math.min(1, Number.isFinite(+s.minimapBg) ? +s.minimapBg : 0.72));
    c.fillStyle = 'rgba(14,18,26,' + bgA.toFixed(2) + ')'; c.fillRect(x, y, size, size);
    const cxS = x + size / 2, cyS = y + size / 2, pscale = size / MM_N, rot = !!s.minimapRotate;
    // 用“显示中这张图”的锚点/步长定位，重建期间旧图仍然严格对齐玩家位置（缩放切换也不闪）
    const dAx = Minimap.hasImage ? Minimap.dispAX : Minimap.anchorX;
    const dAz = Minimap.hasImage ? Minimap.dispAZ : Minimap.anchorZ;
    const dStep = Minimap.hasImage ? Minimap.dispStep : step;
    const ox = ((p.pos[0] - (dAx + 0.5)) / dStep) * pscale;
    const oz = ((p.pos[2] - (dAz + 0.5)) / dStep) * pscale;
    c.save();
    c.translate(cxS, cyS); if (rot) c.rotate(p.yaw || 0);
    c.imageSmoothingEnabled = false;
    if (Minimap.hasImage) c.drawImage(Minimap.cv, -size / 2 - ox, -size / 2 - oz, size, size);
    // 实体雷达：生物图标（默认，和 Xaero 等小地图模组一样）/ 圆点（敌对红、被动绿、其他玩家青白）
    if (s.minimapEntities !== false && g.entities && g.entities.length) {
      const useIcon = s.minimapMobStyle !== 'dot';
      // 生物图标大小：默认 60%（原版 100% 太大会挡住地形），可在 模组 → 地图模组 → 生物图标大小 里 40%～150% 调节
      const mobK = Math.max(0.4, Math.min(1.5, Number.isFinite(+s.minimapMobSize) ? +s.minimapMobSize : 0.6));
      const isz = Math.max(4, Math.min(24, Math.round(Math.max(8, Math.min(16, size * 0.17)) * mobK)));
      const lim = size / 2 + (useIcon ? isz / 2 + 1 : 4);
      for (const e of g.entities) {
        if (!e || e.dead || e === p || !e.pos) continue;
        if (typeof ItemEntity !== 'undefined' && (e instanceof ItemEntity || (typeof ExperienceOrb !== 'undefined' && e instanceof ExperienceOrb))) continue;
        const dx = ((e.pos[0] - p.pos[0]) / step) * pscale, dz = ((e.pos[2] - p.pos[2]) / step) * pscale;
        if (Math.abs(dx) > lim || Math.abs(dz) > lim) continue;
        if (useIcon) {
          let ic = null; try { ic = mmEntityIcon(g, e); } catch (err) { ic = null; }
          if (ic) {
            const ix = Math.round(dx - isz / 2), iz = Math.round(dz - isz / 2);
            c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(ix - 1, iz - 1, isz + 2, isz + 2);
            c.drawImage(ic, ix, iz, isz, isz);
            continue;
          }
        }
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
    // 路标点（小地图上显示当前位置附近的路标，超出地图范围时贴边显示方向）
    if (s.minimapWaypoints !== false && typeof Waypoints !== 'undefined') {
      try {
        const wl = Waypoints.list(g) || [];
        const lim = size / 2 - 4;
        for (const wp of wl) {
          if (!wp || !wp.pos) continue;
          let dx = ((wp.pos[0] + 0.5 - p.pos[0]) / step) * pscale, dz = ((wp.pos[2] + 0.5 - p.pos[2]) / step) * pscale;
          const dd = Math.hypot(dx, dz);
          if (dd > lim) { dx = dx / dd * lim; dz = dz / dd * lim; }
          if (typeof drawWpSymbol === 'function') drawWpSymbol(c, wp.icon, dx, dz, 2.4, wp.color || '#FFFF55');
          else {
            c.fillStyle = 'rgba(0,0,0,0.85)'; c.beginPath(); c.arc(dx, dz, 3.4, 0, 6.3); c.fill();
            c.fillStyle = wp.color || '#FFFF55'; c.beginPath(); c.arc(dx, dz, 2.2, 0, 6.3); c.fill();
          }
        }
      } catch (e) { }
    }
    c.restore();
    // 玩家箭头（始终在中心，指向前方）
    if (s.minimapArrow !== false) {
      c.save(); c.translate(cxS, cyS); c.rotate(rot ? 0 : -(p.yaw || 0));
      c.beginPath(); c.moveTo(0, -3.8); c.lineTo(2.7, 2.9); c.lineTo(0, 1.5); c.lineTo(-2.7, 2.9); c.closePath();
      c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.85)'; c.stroke();
      c.restore();
    }
    // 方位 N（旋转小地图时跟着转）
    if (s.minimapCompass !== false) {
      const yaw = p.yaw || 0, nx = rot ? Math.sin(yaw) : 0, ny = rot ? -Math.cos(yaw) : -1;
      const nxp = cxS + nx * (size / 2 - 6), nyp = cyS + ny * (size / 2 - 6);
      Font.center(c, 'N', nxp + 1, nyp + 1, '#000000', false);
      Font.center(c, 'N', nxp, nyp, '#FF6B6B', false);
    }
    c.restore(); // clip
    // 边框
    if (s.minimapBorder !== false) {
      mmShape(c, x + 0.5, y + 0.5, size - 1, round);
      c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.9)'; c.stroke();
      mmShape(c, x + 1.5, y + 1.5, size - 3, round);
      c.strokeStyle = 'rgba(200,210,225,0.35)'; c.stroke();
    }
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
  overworld: [['village', '村庄'], ['pillager_outpost', '掠夺者前哨站'], ['stronghold', '要塞'], ['ancient_city', '远古城市'], ['trial_chambers', '试炼密室'], ['monument', '海底神殿'], ['mansion', '林地府邸'], ['ruined_portal', '废弃传送门'], ['desert_pyramid', '沙漠神殿'], ['jungle_pyramid', '丛林神庙'], ['swamp_hut', '女巫小屋'], ['igloo', '雪屋'], ['shipwreck', '沉船'], ['ocean_ruin', '海底废墟'], ['buried_treasure', '埋藏的宝藏'], ['mineshaft', '废弃矿井'], ['trail_ruins', '古迹废墟'], ['abandoned_camp', '废弃营地'], ['slime_chunk', '史莱姆区块'], ['spawn', '世界出生点']],
  nether: [['fortress', '下界要塞'], ['bastion_remnant', '堡垒遗迹'], ['ruined_portal', '废弃传送门'], ['nether_fossil', '下界化石']],
  end: [['end_city', '末地城'], ['end_ship', '末地船']],
};
function smLocIcon(k) { return k === 'pillager_outpost' ? 'outpost' : k === 'bastion_remnant' ? 'bastion' : k; }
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
  // 数据包/原版模型方块（堆肥桶、楼梯、栅栏……）没有传统六面贴图，tex 全是 0；
  // 以前会落到图集 0 号（石头），远景 LOD 就变成石头。用方块的粒子贴图兜底。
  const modelNoTex = b.shape === SH_MODEL && !(b.tex && b.tex.some((v) => v));
  if (modelNoTex && !b.texFn && !t) t = b.particle || 0;
  if (t === undefined || t === null) t = b.tex[face];
  if (t === undefined || t === null) t = b.tex[0] || b.particle || 0;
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
precision highp sampler2DArray;
uniform sampler2DArray uTex;
uniform float uStack, uCut, uMode, uFogStart, uFogEnd;
uniform vec3 uFog;
in vec2 vUv; in float vTile; in float vOverlay; in float vShade; in float vAlpha; in vec4 vColor; in float vDep;
out vec4 outColor;
vec4 l3tex(float tile, vec2 uv) {
  float l = floor(tile + 0.5);
  float s = max(1.0, floor(uStack + 0.5));
  float layer = floor((l + 0.5) / s);
  float sub = l - layer * s;
  // 支持 uv 超过 0..1：每个方块重复一整张贴图（远处 LOD 不再把一张 16px 贴图拉成一整片糊色）。
  // 0..1 的面保留原样（含最右/最下边缘像素）。
  vec2 f = fract(uv);
  if (uv.x >= 0.0 && uv.x <= 1.0) f.x = clamp(uv.x, 0.0, 1.0);
  if (uv.y >= 0.0 && uv.y <= 1.0) f.y = clamp(uv.y, 0.0, 1.0);
  vec2 gx = dFdx(uv) * vec2(1.0, 1.0 / s);
  vec2 gy = dFdy(uv) * vec2(1.0, 1.0 / s);
  if (s > 1.5) f.y = (clamp(f.y, 0.015625, 0.984375) + sub) / s;
  return textureGrad(uTex, vec3(f, layer), gx, gy);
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
  rgb = mix(rgb, uFog, fog * 0.72);
  float a = alpha * vAlpha;
  if (a < uCut) discard;
  if (uMode < 0.5) outColor = vec4(rgb, 1.0);
  else outColor = vec4(rgb * a, a);
}`;

class L3Buf {
  constructor(capV) {
    this.capV = capV || 256; this.capI = this.capV * 2; this.nv = 0; this.ni = 0;
    // 32 bytes / vertex: pos f32x3 (0..11), uv f32x2 (12..19), tile u16 (20), overlay u16 (22),
    // shade u8 (24), alpha u8 (25), colour RGBA u8 (26..29), 2 pad. UV float lets far LOD repeat tiles per block.
    this.buf = new ArrayBuffer(this.capV * 32); this.u8 = new Uint8Array(this.buf); this.u16 = new Uint16Array(this.buf); this.f32 = new Float32Array(this.buf);
    this.idx = new Uint32Array(this.capI);
  }
  growV() {
    const cap = this.capV * 2, nb = new ArrayBuffer(cap * 32);
    new Uint8Array(nb).set(this.u8.subarray(0, this.nv * 32));
    this.capV = cap; this.buf = nb; this.u8 = new Uint8Array(nb); this.u16 = new Uint16Array(nb); this.f32 = new Float32Array(nb);
  }
  growI() {
    const cap = this.capI * 2, ni = new Uint32Array(cap); ni.set(this.idx.subarray(0, this.ni)); this.capI = cap; this.idx = ni;
  }
  vert(x, y, z, u, v, tile, overlay, shade, alpha, r, g, b) {
    if (this.nv >= this.capV) this.growV();
    const o = this.nv * 32, o16 = o >> 1, o32 = o >> 2;
    this.f32[o32] = x; this.f32[o32 + 1] = y; this.f32[o32 + 2] = z;
    this.f32[o32 + 3] = u; this.f32[o32 + 4] = v;
    this.u16[o16 + 10] = tile & 65535; this.u16[o16 + 11] = overlay === undefined || overlay <= 0 ? 65535 : (overlay & 65535);
    this.u8[o + 24] = shade; this.u8[o + 25] = alpha;
    this.u8[o + 26] = r; this.u8[o + 27] = g; this.u8[o + 28] = b; this.u8[o + 29] = 255;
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
    this.prog = null; this.uni = {}; this.texArr = null; this.texSrc = null; this.texStack = 1; this.texLayers = 0;
    this.cols = (typeof ASSETS !== 'undefined' && ASSETS.cols) || 64;
    this.cache = new Map(); this.lastLod = 0; this.lastCut = -999; this.lastWorld = null; this.frameId = 0;
    this.far = null; this.farOn = false; this.farDirty = false; this.farMeta = null;
    this.smoothTy = null;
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
    for (const n of ['uChunkOff', 'uCam', 'uRight', 'uUp', 'uFwd', 'uFocal', 'uHalfW', 'uHalfH', 'uNear', 'uFar', 'uTex', 'uStack', 'uFog', 'uFogStart', 'uFogEnd', 'uCut', 'uMode'])
      this.uni[n] = gl.getUniformLocation(p, n);
    this.ok = true;
  }
  dispose() {
    const gl = this.gl; if (!gl) return;
    try {
      this.clearCache(); this.clearFar();
      if (this.texArr) gl.deleteTexture(this.texArr);
      if (this.prog) gl.deleteProgram(this.prog);
      const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext();
    } catch (e) { }
    this.ok = false; this.gl = null;
  }
  delMesh(m) { if (!m) return; const gl = this.gl; if (!gl) return; try { gl.deleteVertexArray(m.vao); gl.deleteBuffer(m.vbo); gl.deleteBuffer(m.ibo); } catch (e) { } }
  clearCache() { if(this.cache) for (const e of this.cache.values()) { this.delMesh(e.op); this.delMesh(e.tr); } if(this.cache) this.cache.clear(); }
  clearFar() {
    if (this.far) { this.delMesh(this.far.op); this.delMesh(this.far.tr); }
    this.far = null; this.farOn = false; this.farDirty = false; this.farMeta = null;
  }
  setFar(meta) {
    if (!meta) { this.clearFar(); return; }
    this.farMeta = meta;
    if (this.gl && this.ok) this.buildFar(meta); else this.farDirty = true;
  }
  // 远景粗粒度 LOD 地形：以种子生成器的 prelim 高度 + 群系，按原版顶面/侧面贴图拼成一块大网格。
  // 近处仍由真实区块（1 格精度）绘制，远景只用于放大视野范围（缩放很远时不至于露空）。
  buildFar(meta) {
    const gl = this.gl; if (!gl || !this.ok) { this.farDirty = true; return; }
    const cols = meta.cols | 0, rows = meta.rows | 0, step = +meta.step || 16;
    if (cols < 1 || rows < 1) { this.clearFar(); return; }
    const hs = step * 0.5, x0c = +meta.x0, z0c = +meta.z0, minY = +meta.minY || 0;
    const order = (typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || [];
    const bid = (typeof BID !== 'undefined') ? BID : {};
    const grassId = bid.grass_block || 2, sandId = bid.sand || 9, stoneId = bid.stone || 1;
    const snowBlockId = bid.snow_block || 33, myceliumId = bid.mycelium || 1047, endStoneId = bid.end_stone || 172;
    const waterId = bid.water || L3_WATER_ID;
    const dim = meta.dim || 'overworld';
    const heights = meta.heights || null, biomes = meta.biomes || null;
    const skipR = +meta.skipR || 0, skipX = +meta.skipX || 0, skipZ = +meta.skipZ || 0;
    const cells = new Array(cols * rows), cc = this;
    const endVoidTop = 52 - minY;
    let maxTop = 0;
    const nameOf = (k) => (biomes && k < biomes.length) ? (order[biomes[k]] || '') : '';
    const seedI = (Number(meta.seed) | 0) || 0;
    const vlist = (typeof VBIOME !== 'undefined' && VBIOME && VBIOME.length) ? VBIOME : null;
    const vbBase = (typeof VB_BASE === 'number') ? VB_BASE : 0;
    const leafOf = (keys) => { for (const k2 of keys) if (bid[k2] !== undefined) return bid[k2]; return 0; };
    const logOf = (keys) => { for (const k2 of keys) if (bid[k2] !== undefined) return bid[k2]; return 0; };
    const treeSpec = (nm) => {
      if (/^(jungle|sparse_jungle|bamboo_jungle)$/.test(nm)) {
        const sparse = nm === 'sparse_jungle', bamboo = nm === 'bamboo_jungle';
        return { p: sparse ? 0.16 : (bamboo ? 0.42 : 0.74), base: sparse ? 5 : 7, jit: sparse ? 3 : 6, sc: sparse ? 0.66 : 0.90,
          leaves: leafOf(['jungle_leaves', 'oak_leaves']), log: logOf(['jungle_log', 'oak_log']) };
      }
      if (nm === 'dark_forest') return { p: 0.72, base: 4, jit: 3, sc: 0.88, leaves: leafOf(['dark_oak_leaves', 'oak_leaves']), log: logOf(['dark_oak_log', 'oak_log']) };
      if (/^(forest|flower_forest|birch_forest|old_growth_birch_forest|windswept_forest)$/.test(nm)) {
        const birch = /birch/.test(nm);
        return { p: 0.42, base: 4, jit: 3, sc: 0.82, leaves: leafOf([birch ? 'birch_leaves' : 'oak_leaves', 'oak_leaves']), log: logOf([birch ? 'birch_log' : 'oak_log', 'oak_log']) };
      }
      if (nm === 'cherry_grove') return { p: 0.34, base: 4, jit: 3, sc: 0.82, leaves: leafOf(['cherry_leaves', 'oak_leaves']), log: logOf(['cherry_log', 'oak_log']) };
      if (/^(taiga|old_growth_pine_taiga|old_growth_spruce_taiga)$/.test(nm)) return { p: 0.42, base: 5, jit: 4, sc: 0.80, leaves: leafOf(['spruce_leaves', 'oak_leaves']), log: logOf(['spruce_log', 'oak_log']) };
      if (nm === 'snowy_taiga') return { p: 0.16, base: 4, jit: 3, sc: 0.74, leaves: leafOf(['spruce_leaves', 'oak_leaves']), log: logOf(['spruce_log', 'oak_log']) };
      if (/^(swamp|mangrove_swamp)$/.test(nm)) return { p: 0.18, base: 3, jit: 2, sc: 0.82, leaves: leafOf(['oak_leaves', 'mangrove_leaves']), log: logOf(['oak_log', 'mangrove_log']) };
      if (/savanna/.test(nm)) return { p: 0.07, base: 4, jit: 2, sc: 0.78, leaves: leafOf(['acacia_leaves', 'oak_leaves']), log: logOf(['acacia_log', 'oak_log']) };
      if (/^(plains|sunflower_plains|meadow)$/.test(nm)) return { p: 0.012, base: 3, jit: 2, sc: 0.70, leaves: leafOf(['oak_leaves']), log: logOf(['oak_log']) };
      if (nm === 'pale_garden') return { p: 0.30, base: 5, jit: 4, sc: 0.84, leaves: leafOf(['pale_oak_leaves', 'oak_leaves']), log: logOf(['pale_oak_log', 'oak_log']) };
      if (nm === 'wooded_badlands') return { p: 0.08, base: 4, jit: 2, sc: 0.76, leaves: leafOf(['oak_leaves']), log: logOf(['oak_log']) };
      if (nm === 'grove') return { p: 0.07, base: 4, jit: 3, sc: 0.74, leaves: leafOf(['spruce_leaves', 'oak_leaves']), log: logOf(['spruce_log', 'oak_log']) };
      return null;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const k = j * cols + i, wx = x0c + i * step, wz = z0c + j * step;
      const skip = skipR > 0 && Math.hypot(wx - skipX, wz - skipZ) < skipR;
      const name = nameOf(k);
      const bidx = (biomes && k < biomes.length) ? (biomes[k] | 0) : -1;
      const vi = (vlist && bidx >= 0) ? vlist[vbBase + bidx] : null;
      let c = { skip, void: true, top: 0 };
      if (!skip) {
        if (dim === 'end') {
          if (name === 'the_void') { c = { skip, void: true, top: endVoidTop }; }
          else {
            const b = BLOCKS[endStoneId] || null;
            const top = 62 - minY + 1;
            c = { skip, id: endStoneId, top, tinted: false, cr: 255, cg: 255, cb: 255, tr: false, alpha: 255, water: false };
          }
        } else {
          const h = heights ? (heights[k] | 0) : 64;
          const isOcean = /ocean|river/.test(name);
          if (isOcean && h + 6 < 62) {
            const frozen = /frozen/.test(name);
            const wc2 = (vi && vi.water) ? vi.water : (frozen ? [84, 126, 222] : [58, 112, 226]);
            const wd = frozen ? 0.68 : 1.0;
            c = { skip, id: waterId, top: 62 - minY + 0.88, tinted: true, cr: l3c(wc2[0] * wd), cg: l3c(wc2[1] * wd), cb: l3c(wc2[2] * wd), tr: true, alpha: 200, water: true };
          } else {
            const surf = Math.max(h + 6, 63); // prelim 偏低于最终地表：+6 且不低于海平面，主世界低地贴合原版高度
            let id = grassId, tinted = true, cr = 255, cg = 255, cb = 255;
            if (/desert|badlands|beach/.test(name)) { id = sandId; tinted = false; }
            else if (/snowy|frozen|grove|ice_spikes|jagged_peaks|frozen_peaks/.test(name)) { id = snowBlockId; tinted = false; }
            else if (/stony_shore|windswept_gravelly|stony_peaks/.test(name) || ((/peaks|mountains/.test(name)) && surf > 112)) { id = stoneId; tinted = false; }
            else if (/mushroom_fields/.test(name)) { id = myceliumId; tinted = false; }
            if (tinted) {
              // 真实群系草色（原版 GrassColor 色图）而不是 2D 小地图的手绘近似色，和近处真实区块无缝衔接
              let rgb = (vi && vi.grass) ? vi.grass : null;
              if (!rgb) { try { rgb = (typeof mmBiomeRGB === 'function') ? mmBiomeRGB(name) : null; } catch (e) { rgb = null; } }
              if (!rgb) rgb = [116, 162, 84];
              const dark = /swamp|mangrove_swamp/.test(name) ? 0.76 : 1.0;
              cr = l3c(rgb[0] * dark); cg = l3c(rgb[1] * dark); cb = l3c(rgb[2] * dark);
            }
            c = { skip, id, top: surf - minY + 1, tinted, cr, cg, cb, tr: false, alpha: 255, water: false };
            if (id === grassId) {
              const ts = treeSpec(name);
              if (ts && ts.leaves) {
                const gx = Math.round(wx / Math.max(4, step)), gz = Math.round(wz / Math.max(4, step));
                const hv = smHash2(gx, gz, seedI || 1), hv2 = smHash2(gx + 17, gz - 31, (seedI | 0) + 911);
                if (hv < ts.p) c.tree = { leaves: ts.leaves, log: ts.log, h: ts.base + hv2 * ts.jit + Math.max(0, step - 4) * 0.30, sc: ts.sc * (0.84 + 0.24 * hv2),
                  fol: (vi && vi.foliage) ? vi.foliage : [96, 156, 72] };
              }
            }
          }
        }
      }
      cells[k] = c;
      if (c.top > maxTop) maxTop = c.top;
    }
    const opW = new L3Buf(4096), trW = new L3Buf(1024);
    const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const UVr = (ru, rv) => [[0, 0], [ru, 0], [ru, rv], [0, rv]];
    const cellTop = (i, j) => (i < 0 || j < 0 || i >= cols || j >= rows) ? null : cells[j * cols + i];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const c = cells[j * cols + i];
      if (!c || c.skip || c.void || !c.id) continue;
      const b = BLOCKS[c.id]; if (!b) continue;
      const wx = x0c + i * step, wz = z0c + j * step;
      const xa = wx - hs, xb = wx + hs, za = wz - hs, zb = wz + hs, h = c.top;
      const w = c.tr ? trW : opW;
      const topLayer = l3TileOf(b, 3, 0);
      const topOverlay = 0;
      const topCr = c.id === grassId ? c.cr : (c.tinted ? c.cr : 255);
      const topCg = c.id === grassId ? c.cg : (c.tinted ? c.cg : 255);
      const topCb = c.id === grassId ? c.cb : (c.tinted ? c.cb : 255);
      // 顶面按真实方块数重复贴图：以前一格/一组格共用一张 16px 贴图，拉大后远景糊成一片平色。
      cc.emitQuad(w, [[xa, h, za], [xb, h, za], [xb, h, zb], [xa, h, zb]], UVr(step, step), topLayer, topOverlay, topCr, topCg, topCb, 1.0, c.alpha, 1.0);
      if (c.water) continue; // 水面不画侧壁；相邻高地自己会落下来
      for (let fi = 0; fi < 4; fi++) {
        const f = [0, 1, 4, 5][fi], n = L3_FACES[f].n;
        const ni = i + n[0], nj = j + n[2];
        const nb = cellTop(ni, nj);
        if (!nb) continue;
        if (nb.skip) continue; // 中间空洞留给真实区块，不画竖壁
        const baseY = Math.min(nb.top, h);
        if (!(h > baseY + 0.02)) continue;
        const sideLayer = l3TileOf(b, f, 0);
        let sideOverlay = b.overlay ? (b.overlay[f] || 0) : 0;
        let sCr = 255, sCg = 255, sCb = 255;
        if (c.id === grassId) {
          if (sideOverlay && c.tinted) { sCr = c.cr; sCg = c.cg; sCb = c.cb; }
        } else if (c.tinted) { sCr = c.cr; sCg = c.cg; sCb = c.cb; }
        if (sideOverlay < 0) sideOverlay = 0;
        const sh = L3_FACE_SHADE[f];
        const sideUV = UVr(step, Math.max(1, h - baseY));
        if (f === 0) cc.emitQuad(w, [[xa, h, zb], [xa, h, za], [xa, baseY, za], [xa, baseY, zb]], sideUV, sideLayer, sideOverlay, sCr, sCg, sCb, 1.0, c.alpha, sh);
        else if (f === 1) cc.emitQuad(w, [[xb, h, za], [xb, h, zb], [xb, baseY, zb], [xb, baseY, za]], sideUV, sideLayer, sideOverlay, sCr, sCg, sCb, 1.0, c.alpha, sh);
        else if (f === 4) cc.emitQuad(w, [[xb, h, za], [xa, h, za], [xa, baseY, za], [xb, baseY, za]], sideUV, sideLayer, sideOverlay, sCr, sCg, sCb, 1.0, c.alpha, sh);
        else cc.emitQuad(w, [[xa, h, zb], [xb, h, zb], [xb, baseY, zb], [xa, baseY, zb]], sideUV, sideLayer, sideOverlay, sCr, sCg, sCb, 1.0, c.alpha, sh);
      }
      // 远景树冠（按群系植被密度近似）：树冠用真实树叶贴图 + 原版树叶群系色，撑起高度让远景不再是光滑平草地
      if (c.tree) {
        const t = c.tree, leafB = BLOCKS[t.leaves], logB = BLOCKS[t.log];
        const leafL = leafB ? l3TileOf(leafB, 3, 0) : topLayer;
        const logL = logB ? l3TileOf(logB, 1, 0) : leafL;
        const yb = h + Math.max(1.2, t.h * 0.60), bh = Math.max(1.6, Math.min(step * 0.55, t.h * 0.5));
        const yt = yb + bh, cw = Math.max(1.1, step * 0.5 * t.sc), tw = Math.max(0.35, Math.min(1.1, step * 0.11));
        const fr = l3c(t.fol[0]), fg = l3c(t.fol[1]), fb = l3c(t.fol[2]);
        // 树干（按方块高度重复原木贴图）
        const logUV = UVr(1, Math.max(1, Math.round(yb + 0.2 - h)));
        cc.emitQuad(opW, [[wx - tw, yb + 0.2, wz + tw], [wx - tw, yb + 0.2, wz - tw], [wx - tw, h, wz - tw], [wx - tw, h, wz + tw]], logUV, logL, 0, 255, 255, 255, 1.0, 255, 0.72);
        cc.emitQuad(opW, [[wx + tw, yb + 0.2, wz - tw], [wx + tw, yb + 0.2, wz + tw], [wx + tw, h, wz + tw], [wx + tw, h, wz - tw]], logUV, logL, 0, 255, 255, 255, 1.0, 255, 0.72);
        // 树冠顶面 + 四侧（树叶贴图按冠幅重复，避免整片树冠是一张拉大的叶子）
        const lr = Math.max(1, Math.min(24, Math.round(cw * 2))), lv = Math.max(1, Math.round(bh));
        const leafTopUV = UVr(lr, lr), leafUV = UVr(lr, lv);
        cc.emitQuad(opW, [[wx - cw, yt, wz - cw], [wx + cw, yt, wz - cw], [wx + cw, yt, wz + cw], [wx - cw, yt, wz + cw]], leafTopUV, leafL, 0, fr, fg, fb, 1.0, 255, 1.0);
        for (let fi = 0; fi < 4; fi++) {
          const f = [0, 1, 4, 5][fi], sh = L3_FACE_SHADE[f], s2 = l3c(Math.round((0.86 + 0.14 * sh) * 255));
          if (f === 0) cc.emitQuad(opW, [[wx - cw, yt, wz + cw], [wx - cw, yt, wz - cw], [wx - cw, yb, wz - cw], [wx - cw, yb, wz + cw]], leafUV, leafL, 0, fr, fg, fb, s2 / 255, 255, sh);
          else if (f === 1) cc.emitQuad(opW, [[wx + cw, yt, wz - cw], [wx + cw, yt, wz + cw], [wx + cw, yb, wz + cw], [wx + cw, yb, wz - cw]], leafUV, leafL, 0, fr, fg, fb, s2 / 255, 255, sh);
          else if (f === 4) cc.emitQuad(opW, [[wx + cw, yt, wz - cw], [wx - cw, yt, wz - cw], [wx - cw, yb, wz - cw], [wx + cw, yb, wz - cw]], leafUV, leafL, 0, fr, fg, fb, s2 / 255, 255, sh);
          else cc.emitQuad(opW, [[wx - cw, yt, wz + cw], [wx + cw, yt, wz + cw], [wx + cw, yb, wz + cw], [wx - cw, yb, wz + cw]], leafUV, leafL, 0, fr, fg, fb, s2 / 255, 255, sh);
        }
      }
    }
    const far = {
      key: meta.key || '', op: this.upload(opW), tr: this.upload(trW), maxTop,
      x0: x0c - hs, x1: x0c + (cols - 1) * step + hs, z0: z0c - hs, z1: z0c + (rows - 1) * step + hs,
      verts: opW.nv + trW.nv
    };
    const old = this.far; this.far = far; this.farOn = true; this.farDirty = false;
    if (old) { this.delMesh(old.op); this.delMesh(old.tr); }
  }
  upload(w) {
    if (!w || !w.nv || !w.ni) return null;
    const gl = this.gl;
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(w.buf, 0, w.nv * 32), gl.STATIC_DRAW);
    const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, w.idx.subarray(0, w.ni), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.UNSIGNED_SHORT, false, 32, 20);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.UNSIGNED_SHORT, false, 32, 22);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_BYTE, true, 32, 24);
    gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 1, gl.UNSIGNED_BYTE, true, 32, 25);
    gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.UNSIGNED_BYTE, true, 32, 26);
    gl.bindVertexArray(null);
    return { vao, vbo, ibo, count: w.ni };
  }
  // 3D 种子地图专用的纹理数组（独立 WebGL 上下文不能共享主渲染器的纹理对象）：
  // 每张贴图独占一层，带 5 级 mipmap（和主渲染器同款：树叶/实心纹理平均，镂空植物点采样），
  // 远处方块用 mipmap 缩小而不再糊成色块；近处仍是 NEAREST 像素锐利。
  // 贴图太多时按 TEX_STACK 同样思路纵向堆叠进一层，采样用 textureGrad 避免上下层串色。
  ensureArray(ren) {
    const gl = this.gl; if (!ren || !ren.tileData || !ren.tileData.length) return false;
    if (this.texArr && this.texSrc === ren.tileData) return true;
    const data = ren.tileData, n = Math.floor(data.length / 1024);
    if (n < 1) return false;
    const maxLayers = Math.min(gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS) || 256, 2048);
    const F = Math.max(1, Math.ceil(n / maxLayers)), layers = Math.ceil(n / F), levels = 5;
    try {
      if (this.texArr) { try { gl.deleteTexture(this.texArr); } catch (e) { } this.texArr = null; }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levels, gl.RGBA8, 16, 16 * F, layers);
      const upload = (level, size, px) => {
        const want = layers * F * size * size * 4;
        if (px.length < want) { const p = new Uint8Array(want); p.set(px); px = p; }
        gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, level, 0, 0, 0, size, size * F, layers, gl.RGBA, gl.UNSIGNED_BYTE, px);
      };
      const fillTransparent = (d, size, count) => {
        for (let k = 0; k < count; k++) {
          for (let pass = 0; pass < 2; pass++) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const i = ((k * size + y) * size + x) * 4;
            if (d[i + 3] !== 0) continue;
            let r = 0, g = 0, b = 0, c = 0;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const xx = x + dx, yy = y + dy;
              if (xx < 0 || yy < 0 || xx >= size || yy >= size) continue;
              const j = ((k * size + yy) * size + xx) * 4;
              if (d[j + 3] || d[j] || d[j + 1] || d[j + 2]) { r += d[j]; g += d[j + 1]; b += d[j + 2]; c++; }
            }
            if (c) { d[i] = r / c; d[i + 1] = g / c; d[i + 2] = b / c; }
          }
        }
      };
      let cur = new Uint8Array(n * 1024); cur.set(data);
      for (let i = 0; i < n * 256; i++) if (cur[i * 4 + 3] === 0) { cur[i * 4] = cur[i * 4 + 1] = cur[i * 4 + 2] = 0; }
      fillTransparent(cur, 16, n);
      upload(0, 16, cur);
      const pointMip = new Uint8Array(n), leafLayers = new Set();
      if (typeof BLOCKS !== 'undefined') for (const b of BLOCKS) if (b && b.key && /leaves$/.test(b.key)) for (const l of (Array.isArray(b.tex) ? b.tex : [b.tex])) leafLayers.add(l);
      for (let k = 0; k < n; k++) {
        if (leafLayers.has(k)) continue;
        let cut = true, some = false;
        for (let i = k * 256; i < (k + 1) * 256; i++) { const al = cur[i * 4 + 3]; if (al !== 0 && al !== 255) { cut = false; break; } if (al === 0) some = true; }
        pointMip[k] = cut && some ? 1 : 0;
      }
      let size = 16;
      for (let l = 1; l < levels; l++) {
        const ns = size >> 1, nx = new Uint8Array(ns * ns * n * 4);
        for (let k = 0; k < n; k++) for (let y = 0; y < ns; y++) for (let x = 0; x < ns; x++) {
          let r = 0, g = 0, b = 0, a = 0, w = 0;
          const o = ((k * ns + y) * ns + x) * 4;
          if (pointMip[k]) {
            const i = ((k * size + y * 2) * size + x * 2) * 4;
            nx[o] = cur[i]; nx[o + 1] = cur[i + 1]; nx[o + 2] = cur[i + 2]; nx[o + 3] = cur[i + 3];
            continue;
          }
          for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
            const i = ((k * size + y * 2 + dy) * size + x * 2 + dx) * 4;
            const al = cur[i + 3]; a += al;
            const ww = al + 1;
            r += cur[i] * ww; g += cur[i + 1] * ww; b += cur[i + 2] * ww; w += ww;
          }
          nx[o] = r / w; nx[o + 1] = g / w; nx[o + 2] = b / w; nx[o + 3] = a / 4;
        }
        upload(l, ns, nx);
        cur = nx; size = ns;
      }
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAX_LEVEL, levels - 1);
      this.texArr = tex; this.texSrc = ren.tileData; this.texStack = F; this.texLayers = layers;
      return true;
    } catch (e) { this.err = String(e && e.message || e); return false; }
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
  // 用原版方块模型（models.js / VM）绘制堆肥桶、楼梯、栅栏、门等数据方块；
  // 以前这里把它们当成整块石头立方体，堆肥桶就变成了一块石头。
  emitVModel(wOp, wTr, ch, b, meta, lx, wy, lz, wx, wz, nbState, nbId, nbLight, litOf) {
    if (typeof VM === 'undefined' || !VM.ready) return false;
    let st;
    try { st = vanillaState(b, meta, (dx, dy, dz) => nbState(wx + dx, wy + dy, wz + dz)); } catch (e) { return false; }
    if (!st || !VM.has(st.key)) return false;
    let parts;
    try { parts = VM.select(st.key, st.p, typeof hash3 === 'function' ? hash3(wx, wy, wz, 1234) : 0.5); } catch (e) { return false; }
    if (!parts || !parts.length) return false;
    const tint = b.tint ? this.tintFor(ch, lx, lz, b) : null;
    const w = b.render === 'translucent' ? wTr : wOp;
    let any = false;
    for (const quads of parts) for (const q of quads) {
      if (!q || !q.p || !q.uv) continue;
      if (q.cull >= 0) {
        const n = L3_FACES[q.cull].n, nid = nbId(wx + n[0], wy + n[1], wz + n[2]);
        if (nid < 0) continue;
        if (SOLIDCUBE[nid]) continue;
        if (b.cullSame && nid === b.id) continue;
      }
      let litVal;
      if (q.cull >= 0) { const n = L3_FACES[q.cull].n; litVal = litOf(nbLight(wx + n[0], wy + n[1], wz + n[2])); }
      else litVal = litOf(nbLight(wx, wy, wz));
      let cr = 255, cg = 255, cb = 255;
      if (q.tint >= 0) { const tc = tint || [124, 189, 107]; cr = l3c(tc[0]); cg = l3c(tc[1]); cb = l3c(tc[2]); }
      const fshade = q.shade ? (q.dir >= 0 ? L3_FACE_SHADE[q.dir] : (0.8 + 0.2 * Math.max(0, q.n ? q.n[1] : 0))) : 1.0;
      const pts = [], uvs = [];
      for (let k = 0; k < 4; k++) { pts.push([lx + q.p[k][0], wy + q.p[k][1], lz + q.p[k][2]]); uvs.push(q.uv[k]); }
      this.emitQuad(w, pts, uvs, q.layer & 65535, 65535, cr, cg, cb, litVal, 255, fshade);
      any = true;
    }
    return any;
  }
  buildVoxel(world, ch, opW, trW, dim, cutY) {
    const sections = ch.bs.length, height = sections * 16;
    const cut = cutY === undefined || cutY === null ? height - 1 : Math.max(-1, Math.min(height - 1, cutY | 0));
    const cx0 = ch.cx << 4, cz0 = ch.cz << 4;
    const ckey2 = (a, b) => ckey(a, b);
    const nbStateAt = (x, y, z) => {
      if (y < 0 || y >= height) return [0, 0];
      if (y > cut) return [0, 0]; // 高于切层的方块按空气处理：露出洞穴与埋藏结构
      if (dim === 'nether' && y >= 121) return [0, 0]; // 下界顶部岩层/基岩盖在 3D 实景里按空气处理，露出洞穴地形
      const cx = Math.floor(x / 16), cz = Math.floor(z / 16);
      const c = (cx === ch.cx && cz === ch.cz) ? ch : world.chunks.get(ckey2(cx, cz));
      if (!c) return [-1, 0]; // 相邻区块还没加载：不画边界剖面，避免露出地下整面石墙
      const s = c.bs[y >> 4]; if (!s) return [0, 0];
      const off = ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
      const raw = s.d[off], id = s.n < 0 ? raw : (s.p ? s.p[raw] : 0);
      if (!id) return [0, 0];
      const sm = c.ms && c.ms[y >> 4];
      return [id, sm ? sm[off] : 0];
    };
    const nbId = (x, y, z) => nbStateAt(x, y, z)[0];
    const nbLight = (x, y, z) => {
      if (y < 0 || y >= height || y > cut) return dim === 'nether' ? 0 : 0xF0;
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
        if (wy > cut) continue;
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
        if (shape === SH_MODEL && b.solid && this.emitVModel(opW, trW, ch, b, meta, lx, wy, lz, wx, wz, nbStateAt, nbId, nbLight, litOf)) continue;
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
              const layer = shape === SH_MODEL ? (b.particle || l3TileOf(b, f, meta)) : l3TileOf(b, f, meta);
              const overlay = shape === SH_MODEL ? 0 : (b.overlay ? b.overlay[f] : 0);
              let cr = cr0, cg = cg0, cb = cb0;
              if (!tint) { cr = 255; cg = 255; cb = 255; }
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
  buildLod(world, ch, lod, opW, trW, dim, cutY) {
    const N = Math.floor(16 / lod), cols = N + 2;
    const topLim = cutY === undefined || cutY === null ? (dim === 'nether' ? 120 : undefined) : Math.min(cutY | 0, dim === 'nether' ? 120 : 100000);
    const cells = new Array(cols * cols);
    const bx0 = ch.cx << 4, bz0 = ch.cz << 4;
    const half = Math.floor(lod / 2);
    const subPts = lod === 1 ? [[0, 0]] : [[0, 0], [-half + 1, -half + 1], [half - 1, -half + 1], [-half + 1, half - 1], [half - 1, half - 1]];
    for (let j = -1; j <= N; j++) for (let i = -1; i <= N; i++) {
      const wx = bx0 + i * lod + half, wz = bz0 + j * lod + half;
      let best = null;
      for (const [ox, oz] of subPts) {
        const c2 = this.columnTop(world, wx + ox, wz + oz, topLim);
        if (c2 && (!best || c2.top > best.top + 0.02)) best = c2;
      }
      cells[(j + 1) * cols + i + 1] = best;
    }
    const litOf = (lg) => this.litOf(lg, dim);
    const topUV = [[0, 0], [lod, 0], [lod, lod], [0, lod]];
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
      this.emitQuad(w, [[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]], topUV, topLayer, topOverlay, topCr, topCg, topCb, li, alpha, 1.0);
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
        const sideV = Math.max(1, h - baseY), sideUV = [[0, 0], [lod, 0], [lod, sideV], [0, sideV]];
        if (f === 0) this.emitQuad(w, [[x0, h, z1], [x0, h, z0], [x0, baseY, z0], [x0, baseY, z1]], sideUV, sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else if (f === 1) this.emitQuad(w, [[x1, h, z0], [x1, h, z1], [x1, baseY, z1], [x1, baseY, z0]], sideUV, sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else if (f === 4) this.emitQuad(w, [[x1, h, z0], [x0, h, z0], [x0, baseY, z0], [x1, baseY, z0]], sideUV, sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
        else this.emitQuad(w, [[x0, h, z1], [x1, h, z1], [x1, baseY, z1], [x0, baseY, z1]], sideUV, sideLayer, sideOverlay, cr, cg, cb, li, alpha, sh);
      }
    }
  }
  buildChunk(world, ch, lod, dim, cutY) {
    const opW = new L3Buf(512), trW = new L3Buf(128);
    if (lod === 1) this.buildVoxel(world, ch, opW, trW, dim, cutY); else this.buildLod(world, ch, lod, opW, trW, dim, cutY);
    return { ch, ver: ch.__mmVer | 0, lod, op: this.upload(opW), tr: this.upload(trW), last: this.frameId };
  }
  dropChunk(cx, cz) {
    const key = cx + ',' + cz, e = this.cache && this.cache.get(key);
    if (e) { this.delMesh(e.op); this.delMesh(e.tr); this.cache.delete(key); }
  }
  invalidateCut() { this.lastCut = -999; }
  // 在 3D 画面里用射线拾取方块（返回内部坐标与方块 id/meta）
  pickBlock(world, mx, my, cutY) {
    const c = this.lastCam; if (!c || !world) return null;
    const sx = (mx - c.R.x - c.hw) / c.focalLy, sy = (c.R.y + c.hh - my) / c.focalLy;
    let dx = c.Fx + c.Rx * sx + c.Ux * sy, dy = c.Fy + c.Ry * sx + c.Uy * sy, dz = c.Fz + c.Rz * sx + c.Uz * sy;
    const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const ox = c.camX, oy = c.camY, oz = c.camZ;
    const maxD = Math.min(3500, Math.hypot(c.tx - ox, c.ty - oy, c.tz - oz) * 2.5 + 260);
    const cut = (cutY === undefined || cutY === null) ? 4095 : (cutY | 0);
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) < 1e-9 ? 1e9 : Math.abs(1 / dx), tdy = Math.abs(dy) < 1e-9 ? 1e9 : Math.abs(1 / dy), tdz = Math.abs(dz) < 1e-9 ? 1e9 : Math.abs(1 / dz);
    let tmx = Math.abs(dx) < 1e-9 ? 1e9 : ((stepX > 0 ? x + 1 - ox : ox - x) * tdx);
    let tmy = Math.abs(dy) < 1e-9 ? 1e9 : ((stepY > 0 ? y + 1 - oy : oy - y) * tdy);
    let tmz = Math.abs(dz) < 1e-9 ? 1e9 : ((stepZ > 0 ? z + 1 - oz : oz - z) * tdz);
    let t = 0, guard = 0;
    const test = () => {
      if (y < 0 || y > cut || y >= HEIGHT) return null;
      const id = world.getBlock(x, y, z); if (!id) return null;
      const b = BLOCKS[id]; if (!b || b.shape === SH_NONE || b.be === 'invisible') return null;
      return { x, y, z, id, meta: world.getMeta ? world.getMeta(x, y, z) : 0, name: b.cn || b.key || ('#' + id), key: b.key || '' };
    };
    let hit = test();
    while (!hit && guard++ < 6000 && t <= maxD) {
      if (tmx < tmy) {
        if (tmx < tmz) { t = tmx; x += stepX; tmx += tdx; } else { t = tmz; z += stepZ; tmz += tdz; }
      } else {
        if (tmy < tmz) { t = tmy; y += stepY; tmy += tdy; } else { t = tmz; z += stepZ; tmz += tdz; }
      }
      hit = test();
    }
    return hit;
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
    const gl = this.gl, ren = g && g.renderer;
    if (!this.ok || !gl) { Font.center(ctx, '3D 实景需要 WebGL2 支持', R.x + cw / 2, R.y + chh / 2, '#FFD080'); return; }
    if (!this.ensureArray(ren)) { Font.center(ctx, '正在加载原版方块贴图…', R.x + cw / 2, R.y + chh / 2, '#C8D4E4'); return; }

    const tx = view.cx, tz = view.cz;
    const baseY0 = ((g.player && g.player.pos) ? g.player.pos[1] : (dim === 'overworld' ? 130 : 64));
    const hasCut = o.cutY !== undefined && o.cutY !== null;
    const cut = hasCut ? Math.max(-1, Math.min(4095, o.cutY | 0)) : 4095;
    const topLim = hasCut ? cut : (dim === 'nether' ? 120 : undefined);
    const ct = this.columnTop(world, Math.floor(tx), Math.floor(tz), topLim);
    const tyT = ct ? ct.top + 2.4 : baseY0 + 1.5;
    if (o.snapY || this.smoothTy == null || Math.abs(tyT - this.smoothTy) > 110) this.smoothTy = tyT;
    else this.smoothTy += (tyT - this.smoothTy) * 0.22;
    let ty = this.smoothTy;
    const ppb = Math.max(0.04, o.ppb || 1.5);
    const fov = 55 * Math.PI / 180, focalLy = (chh / 2) / Math.tan(fov / 2);
    const dist = Math.max(3.2, focalLy / ppb);
    const pitch = Math.max(0.12, Math.min(1.35, o.tilt || 0.62));
    const yaw = o.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const camX = tx + sn * cp * dist, camY = ty + sp * dist, camZ = tz + cs * cp * dist;
    const Fx = -sn * cp, Fy = -sp, Fz = -cs * cp, Rx = cs, Ry = 0, Rz = -sn, Ux = -sn * sp, Uy = cp, Uz = -cs * sp;
    const hw = cw / 2, hh = chh / 2;
    const range = Math.max(120, Math.min(9000, dist * 3.0 + 64));
    const fgStart = Math.max(64, dist * 3.4 + 96), fgEnd = dist * 6.2 + Math.max(400, range * 1.4);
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
    if (ppb < 1.0) lod = 2;
    if (ppb < 0.5) lod = 4;
    if (ppb < 0.25) lod = 8;
    if (ppb < 0.12) lod = 16;
    if (this.lastWorld !== world) { this.clearFar(); this.farMeta = null; }
    if (this.lastLod !== lod || this.lastCut !== cut || this.lastWorld !== world) {
      this.clearCache(); this.lastLod = lod; this.lastCut = cut; this.lastWorld = world;
    }
    if (this.farDirty && this.farMeta) this.buildFar(this.farMeta);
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
        e = this.buildChunk(world, c, lod, dim, cut); this.cache.set(key, e); builtNow++;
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
    gl.uniform3f(U.uFog, fogC[0] / 255, fogC[1] / 255, fogC[2] / 255);
    gl.uniform1f(U.uFogStart, fgStart); gl.uniform1f(U.uFogEnd, fgEnd);
    gl.uniform1f(U.uStack, this.texStack);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.texArr); gl.uniform1i(U.uTex, 0);
    // 远景粗粒度 LOD（在真实区块下面打底；切层低于远景最高点时自动隐藏）
    const farE = this.far;
    const farVis = !!(farE && this.farOn && cut >= farE.maxTop - 0.01
      && !(tx + range < farE.x0 || tx - range > farE.x1 || tz + range < farE.z0 || tz - range > farE.z1));
    // 不透明
    gl.uniform1f(U.uMode, 0); gl.uniform1f(U.uCut, 0.5);
    if (farVis && farE.op) {
      gl.uniform3f(U.uChunkOff, -tx, -ty, -tz);
      gl.bindVertexArray(farE.op.vao); gl.drawElements(gl.TRIANGLES, farE.op.count, gl.UNSIGNED_INT, 0);
    }
    for (const e of entries) {
      if (!e.op) continue;
      gl.uniform3f(U.uChunkOff, (e.ch.cx << 4) - tx, -ty, (e.ch.cz << 4) - tz);
      gl.bindVertexArray(e.op.vao); gl.drawElements(gl.TRIANGLES, e.op.count, gl.UNSIGNED_INT, 0);
    }
    // 半透明（水、冰、染色玻璃）
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.uniform1f(U.uMode, 1); gl.uniform1f(U.uCut, 0.01);
    if (farVis && farE.tr) {
      gl.uniform3f(U.uChunkOff, -tx, -ty, -tz);
      gl.bindVertexArray(farE.tr.vao); gl.drawElements(gl.TRIANGLES, farE.tr.count, gl.UNSIGNED_INT, 0);
    }
    for (const e of entries) {
      if (!e.tr) continue;
      gl.uniform3f(U.uChunkOff, (e.ch.cx << 4) - tx, -ty, (e.ch.cz << 4) - tz);
      gl.bindVertexArray(e.tr.vao); gl.drawElements(gl.TRIANGLES, e.tr.count, gl.UNSIGNED_INT, 0);
    }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.bindVertexArray(null);
    // 内部画布是 2× 超采样，贴回界面时用高质量平滑缩放，减少远处像素抖动和锯齿
    const sePrev = ctx.imageSmoothingEnabled, sqPrev = ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.canvas, R.x, R.y, cw, chh);
    ctx.imageSmoothingEnabled = sePrev; if (sqPrev) ctx.imageSmoothingQuality = sqPrev;
    const total = (world && world.chunks) ? world.chunks.size : 0;
    let visible = 0; for (const e of entries) if ((e.op && e.op.count) || (e.tr && e.tr.count)) visible++;
    this.lastStats = { total, built: entries.length, visible, loading: remaining > 0, unloaded: candidates.length === 0 && total > 0, near: entries.length };
  }
}



// ============================== SeedMapper 风格 2D 种子图辅助 ==============================
const SM_TS = 128;                 // 瓦片在屏幕上的逻辑像素
const SM_MIN_BPP = 0.5;            // 最近：0.5 格/像素（1 格 = 2px）
const SM_MAX_BPP = 256;            // 最远：256 格/像素（视野横跨十几万格）
const SM_DEFAULT_BPP = 4;
const SM_FCELL = 512;              // 结构标记按 512×512 格分块缓存
const SM_FEATS = {
  village: { cn: '村庄' }, outpost: { cn: '掠夺者前哨站' }, ancient_city: { cn: '远古城市' },
  trial_chambers: { cn: '试炼密室' }, monument: { cn: '海底神殿' }, mansion: { cn: '林地府邸' },
  ruined_portal: { cn: '废弃传送门' }, desert_pyramid: { cn: '沙漠神殿' }, jungle_pyramid: { cn: '丛林神庙' },
  swamp_hut: { cn: '女巫小屋' }, igloo: { cn: '雪屋' }, shipwreck: { cn: '沉船' },
  ocean_ruin: { cn: '海底废墟' }, buried_treasure: { cn: '埋藏的宝藏' }, mineshaft: { cn: '废弃矿井' },
  trail_ruins: { cn: '古迹废墟' }, abandoned_camp: { cn: '废弃营地' }, fortress: { cn: '下界要塞' },
  bastion: { cn: '堡垒遗迹' }, nether_fossil: { cn: '下界化石' }, end_city: { cn: '末地城' },
  stronghold: { cn: '要塞' }, slime_chunk: { cn: '史莱姆区块' }, spawn: { cn: '世界出生点' },
  end_ship: { cn: '末地船' }, pos: { cn: '定位点' },
};
const SM_DIM_FEATS = {
  overworld: ['village', 'outpost', 'ancient_city', 'trial_chambers', 'monument', 'mansion', 'stronghold', 'ruined_portal', 'desert_pyramid', 'jungle_pyramid', 'swamp_hut', 'igloo', 'shipwreck', 'ocean_ruin', 'buried_treasure', 'mineshaft', 'trail_ruins', 'abandoned_camp', 'slime_chunk', 'spawn'],
  nether: ['fortress', 'bastion', 'ruined_portal', 'nether_fossil', 'spawn'],
  end: ['end_city', 'end_ship', 'spawn'],
};
const SM_PREFIX_KIND = [
  ['village', 'village'], ['pillager_outpost', 'outpost'], ['ancient_city', 'ancient_city'], ['trial_chambers', 'trial_chambers'],
  ['monument', 'monument'], ['mansion', 'mansion'], ['ruined_portal', 'ruined_portal'], ['desert_pyramid', 'desert_pyramid'],
  ['jungle_pyramid', 'jungle_pyramid'], ['swamp_hut', 'swamp_hut'], ['igloo', 'igloo'], ['shipwreck', 'shipwreck'],
  ['ocean_ruin', 'ocean_ruin'], ['buried_treasure', 'buried_treasure'], ['mineshaft', 'mineshaft'], ['trail_ruins', 'trail_ruins'],
  ['abandoned_camp', 'abandoned_camp'], ['fortress', 'fortress'], ['bastion_remnant', 'bastion'], ['nether_fossil', 'nether_fossil'],
  ['end_city', 'end_city'], ['stronghold', 'stronghold'],
];
const SM_BIOME_CN = {
  plains: '平原', sunflower_plains: '向日葵平原', forest: '森林', flower_forest: '繁花森林', birch_forest: '桦木森林',
  old_growth_birch_forest: '原始桦木森林', dark_forest: '黑森林', taiga: '针叶林', old_growth_pine_taiga: '原始松木针叶林',
  old_growth_spruce_taiga: '原始云杉针叶林', snowy_taiga: '积雪针叶林', desert: '沙漠', savanna: '热带草原',
  savanna_plateau: '热带高原', windswept_savanna: '风袭热带草原', jungle: '丛林', sparse_jungle: '稀疏丛林',
  bamboo_jungle: '竹林', swamp: '沼泽', mangrove_swamp: '红树林沼泽', cherry_grove: '樱花树林',
  badlands: '恶地', eroded_badlands: '风蚀恶地', wooded_badlands: '疏林恶地', beach: '沙滩', snowy_beach: '积雪沙滩',
  stony_shore: '石岸', river: '河流', frozen_river: '冻河', ocean: '海洋', deep_ocean: '深海', warm_ocean: '暖水海洋',
  lukewarm_ocean: '温水海洋', cold_ocean: '冷水海洋', deep_cold_ocean: '冷水深海', deep_frozen_ocean: '冻洋深海',
  deep_lukewarm_ocean: '温水深海', frozen_ocean: '冻洋', ice_spikes: '冰刺之地', snowy_plains: '雪原', meadow: '草甸',
  grove: '树林', snowy_slopes: '积雪山坡', jagged_peaks: '尖峭山峰', frozen_peaks: '冰封山峰', stony_peaks: '裸岩山峰',
  dripstone_caves: '溶洞', lush_caves: '繁茂洞穴', deep_dark: '深暗之域', mushroom_fields: '蘑菇岛', pale_garden: '苍白之园',
  nether_wastes: '下界荒地', crimson_forest: '绯红森林', warped_forest: '诡异森林', soul_sand_valley: '灵魂沙峡谷',
  basalt_deltas: '玄武岩三角洲', the_end: '末地', end_highlands: '末地高地', end_midlands: '末地内陆',
  small_end_islands: '末地小岛', end_barrens: '末地荒地', the_void: '虚空',
};
function smClamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smScaleFor(bpp) { if (bpp <= 1) return 1; if (bpp <= 4) return 4; if (bpp <= 16) return 16; if (bpp <= 64) return 64; return 256; }
function smTileSn(scale, bpp) { if (scale === 1) return 64; if (scale === 4) return bpp <= 2.4 ? 128 : 64; if (scale === 16) return bpp <= 9 ? 128 : 64; return 64; }
function smFeatKindOf(name) { for (const [pf, k] of SM_PREFIX_KIND) if (name.indexOf(pf) === 0) return k; return ''; }
// 图标叠放顺序：小型/地下结构先画，主要结构盖在上面，避免废弃矿井 / 传送门把村庄、府邸整个遮住
function smFeatRank(kind) {
  switch (kind) {
    case 'mineshaft': case 'ruined_portal': case 'buried_treasure': case 'ocean_ruin': case 'nether_fossil': case 'trail_ruins': case 'slime_chunk': case 'shipwreck': case 'igloo': case 'swamp_hut': return 1;
    case 'village': case 'outpost': case 'ancient_city': case 'trial_chambers': case 'monument': case 'mansion': case 'stronghold': case 'end_city': case 'end_ship': case 'fortress': case 'bastion': case 'desert_pyramid': case 'jungle_pyramid': case 'spawn': return 3;
    default: return 2;
  }
}
// 缩放分级：越缩小（bpp 越大）越只保留重要结构，和 Chunkbase 等种子地图一样。
// 最大缩放只留林地府邸 + 要塞（下界留要塞/堡垒，末地留末地城），逐级放大再显示其余结构。
const SM_FEAT_MAX_BPP = {
  mansion: 1e9, stronghold: 1e9, end_city: 1e9,
  fortress: 64, bastion: 64,
  village: 10, outpost: 10, ancient_city: 10, trial_chambers: 10, monument: 10,
  desert_pyramid: 10, jungle_pyramid: 10, swamp_hut: 10, igloo: 10, abandoned_camp: 10,
  trail_ruins: 10, end_ship: 10, nether_fossil: 10,
  shipwreck: 6, ocean_ruin: 6, buried_treasure: 6, mineshaft: 6, ruined_portal: 6,
};
function smFeatVisibleAt(kind, bpp) { return bpp <= (SM_FEAT_MAX_BPP[kind] || 6); }
function smFeatCellSize(bpp) { return bpp <= 4 ? 512 : bpp <= 16 ? 2048 : bpp <= 64 ? 8192 : 32768; }
function smFeatPrefixes(dim, bpp) {
  const kinds = SM_DIM_FEATS[dim] || [];
  const out = [];
  for (const kind of kinds) {
    if (!SM_FEAT_MAX_BPP[kind] || kind === 'slime_chunk' || kind === 'spawn' || kind === 'stronghold') continue;
    if (!smFeatVisibleAt(kind, bpp)) continue;
    for (const [pf, k] of SM_PREFIX_KIND) if (k === kind && out.indexOf(pf) < 0) out.push(pf);
  }
  return out;
}
let _smPalCache = null;
function smBiomeNames() {
  const a = ((typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || []).slice();
  while (a.length < 224) a.push('');
  try {
    if (typeof DataPacks !== 'undefined' && DataPacks.customBiomes) {
      for (const k in DataPacks.customBiomes) {
        const b = DataPacks.customBiomes[k];
        if (b && b.id != null) {
          const idx = b.id - (typeof VB_BASE === 'number' ? VB_BASE : 32);
          if (idx >= 0 && idx < a.length) a[idx] = b.key || k;
        }
      }
    }
  } catch (e) { }
  return a;
}
function smPalette(names) {
  let sig = names.length + '';
  try {
    if (typeof DataPacks !== 'undefined' && DataPacks.customBiomes) {
      const a = []; for (const k in DataPacks.customBiomes) { const b = DataPacks.customBiomes[k]; if (b && b.id != null) a.push(k + '@' + b.id); }
      a.sort(); sig += '|' + a.join(',');
    }
  } catch (e) { }
  if (_smPalCache && _smPalCache.k === sig) return _smPalCache.lut;
  const lut = new Uint32Array(Math.max(256, names.length));
  for (let i = 0; i < names.length; i++) {
    if (!names[i]) continue;
    let rgb; try { rgb = (typeof mmBiomeRGB === 'function' && mmBiomeRGB(names[i] || '')) || [60, 60, 60]; } catch (e) { rgb = [60, 60, 60]; }
    lut[i] = (255 << 24 | ((rgb[2] | 0) << 16) | ((rgb[1] | 0) << 8) | (rgb[0] | 0)) >>> 0;
  }
  _smPalCache = { k: sig, lut }; return lut;
}
// 末地2D瓦片：用有符号密度场在 4 倍超采样画布上重建平滑海岸线 + 原版末地石质感/地形明暗；
// 主岛轮廓与 world.js generateEnd 完全同源（nEnd.fbm2），不再是粗糙的方块马赛克。
function smEndTileCanvas(bio, dens, cols, rows, sn, step, tileLeft, tileTop, mainW) {
  try {
    const OUT = Math.min(256, Math.max(sn * 2, sn * 4));
    let voidIdx = -2;
    try { if (typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) voidIdx = WG_DATA.biome_order.indexOf('the_void'); } catch (e) { }
    let landField = null;
    if (!dens && bio) {
      landField = new Float32Array(cols * rows);
      for (let i = 0; i < cols * rows; i++) landField[i] = (bio[i] | 0) === voidIdx ? 0 : 1;
    }
    const field = new Float32Array(OUT * OUT);
    const nEnd = mainW && mainW.nEnd ? mainW.nEnd : null;
    const sx = OUT / sn; // 每格采样像素数（4 或 2）
    for (let j = 0; j < OUT; j++) {
      const fj = (j + 0.5) * sn / OUT + 0.5;
      const wz = tileTop + (j + 0.5) * step / sx;
      for (let i = 0; i < OUT; i++) {
        const wx = tileLeft + (i + 0.5) * step / sx;
        const r2 = Math.hypot(wx, wz);
        let f;
        if (r2 < 1024) {
          // 主岛：与世界生成保持同一半径公式
          const R = 100 + (nEnd ? nEnd.fbm2(wx / 40, wz / 40, 3) * 12 : 0);
          f = (R - r2) / 12;
        } else {
          let v = 0;
          if (dens) {
            const fi = (i + 0.5) * sn / OUT + 0.5, fjj = fj;
            const x0 = Math.max(0, Math.min(cols - 2, Math.floor(fi))), z0 = Math.max(0, Math.min(rows - 2, Math.floor(fjj)));
            const tx = fi - x0, tz = fjj - z0;
            const a = dens[z0 * cols + x0] + tx * (dens[z0 * cols + x0 + 1] - dens[z0 * cols + x0]);
            const b = dens[(z0 + 1) * cols + x0] + tx * (dens[(z0 + 1) * cols + x0 + 1] - dens[(z0 + 1) * cols + x0]);
            v = a + tz * (b - a);
          } else if (landField) {
            const fi = (i + 0.5) * sn / OUT + 0.5, fjj = fj;
            const x0 = Math.max(0, Math.min(cols - 2, Math.floor(fi))), z0 = Math.max(0, Math.min(rows - 2, Math.floor(fjj)));
            const tx = fi - x0, tz = fjj - z0;
            const a = landField[z0 * cols + x0] + tx * (landField[z0 * cols + x0 + 1] - landField[z0 * cols + x0]);
            const b = landField[(z0 + 1) * cols + x0] + tx * (landField[(z0 + 1) * cols + x0 + 1] - landField[(z0 + 1) * cols + x0]);
            v = (a + tz * (b - a) - 0.5) * 2;
          }
          f = dens ? v / 0.11 : v;
          if (f > 1) f = 1; else if (f < -1) f = -1;
        }
        field[j * OUT + i] = f;
      }
    }
    const cv = document.createElement('canvas'); cv.width = OUT; cv.height = OUT;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(OUT, OUT), data = img.data;
    const spx = step / sx;
    for (let j = 0; j < OUT; j++) {
      const wzc = tileTop + (j + 0.5) * spx;
      for (let i = 0; i < OUT; i++) {
        const k = j * OUT + i, f = field[k];
        if (f <= -0.06) continue;
        const wx = tileLeft + (i + 0.5) * spx;
        const fx = i > 0 && i < OUT - 1 ? field[k + 1] - field[k - 1] : 0;
        const fz = j > 0 && j < OUT - 1 ? field[k + OUT] - field[k - OUT] : 0;
        // 左上暖光 + 右下暗部；海岸一圈压暗形成轮廓，内部用像素噪声还原末地石颗粒
        const lit = Math.max(0.84, Math.min(1.12, 1 - (fx + fz) * 0.9));
        const rim = Math.max(0, Math.min(1, f / 0.28));
        const bx = Math.floor(wx), bz = Math.floor(wzc);
        let h = Math.imul(bx, 374761393) ^ Math.imul(bz, 668265263);
        h = Math.imul(h ^ (h >>> 13), 1274126177); h = (h ^ (h >>> 16)) >>> 0;
        const grain = ((h & 1023) / 1023 - 0.5);
        const px4 = bx >> 2, pz4 = bz >> 2;
        let h2 = Math.imul(px4, 668265263) ^ Math.imul(pz4, 374761393);
        h2 = Math.imul(h2 ^ (h2 >>> 13), 1274126177); h2 = (h2 ^ (h2 >>> 16)) >>> 0;
        const blotch = ((h2 & 1023) / 1023 - 0.5);
        const mul = lit * (0.88 + 0.12 * rim) * (1 + grain * 0.075 + blotch * 0.055);
        const r = Math.max(0, Math.min(255, Math.round(222 * mul)));
        const g = Math.max(0, Math.min(255, Math.round(216 * mul)));
        const b = Math.max(0, Math.min(255, Math.round(157 * mul)));
        const a = Math.max(0, Math.min(1, (f + 0.04) / 0.085));
        const o = k * 4;
        data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = Math.round(a * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    return cv;
  } catch (e) { return null; }
}
function smIsSlimeChunk(seedNum, cx, cz) {
  try {
    const x = BigInt(cx), z = BigInt(cz);
    const v = (BigInt(seedNum) + x * x * 4987142n + x * 5947611n + z * z * 4392871n + z * 389711n) ^ 987234911n;
    let r = (v ^ 0x5DEECE66Dn) & ((1n << 48n) - 1n);
    r = (r * 0x5DEECE66Dn + 0xBn) & ((1n << 48n) - 1n);
    return (Number(r >> 17n) % 10) === 0;
  } catch (e) { return false; }
}
const SM_ICONS = new Map();
// 种子地图结构图标：和主流种子地图（Chunkbase 等）一样直接用原版物品/方块图标，而不是手绘像素块
const SM_FEAT_ITEM = {
  village: 'bell', outpost: 'crossbow', ancient_city: 'sculk_shrieker', trial_chambers: 'trial_spawner',
  monument: 'sea_lantern', mansion: 'dark_oak_door', ruined_portal: 'crying_obsidian', desert_pyramid: 'sandstone',
  jungle_pyramid: 'mossy_cobblestone', swamp_hut: 'cauldron', igloo: 'snow_block', shipwreck: 'oak_boat',
  ocean_ruin: 'prismarine_shard', buried_treasure: 'chest', mineshaft: 'rail', trail_ruins: 'brush',
  abandoned_camp: 'campfire', fortress: 'nether_bricks', bastion: 'gilded_blackstone', nether_fossil: 'bone',
  end_city: 'purpur_block', end_ship: 'elytra', stronghold: 'ender_eye', slime_chunk: 'slime_block',
  spawn: 'compass', pos: 'target',
};
function smItemFeatIcon(name) {
  try {
    if (typeof item !== 'function' || typeof ITEMS === 'undefined') return null;
    const id = item(name);
    const gm = (typeof game !== 'undefined') ? game : null;
    if (!(id >= 0) || !ITEMS[id] || !gm || !gm.ui || !gm.ui.itemIcon) return null;
    const src = gm.ui.itemIcon(id);
    if (!src) return null;
    const cv = document.createElement('canvas'); cv.width = 20; cv.height = 20;
    const k = cv.getContext('2d');
    k.imageSmoothingEnabled = true; k.imageSmoothingQuality = 'high';
    k.drawImage(src, 1, 1, 18, 18);
    return cv;
  } catch (e) { return null; }
}
function smFeatIcon(key) {
  let cv = SM_ICONS.get(key); if (cv) return cv;
  const itemName = SM_FEAT_ITEM[key];
  if (itemName) {
    cv = smItemFeatIcon(itemName);
    if (cv) { SM_ICONS.set(key, cv); return cv; }
  }
  cv = document.createElement('canvas'); cv.width = 20; cv.height = 20;
  const g = cv.getContext('2d'); g.imageSmoothingEnabled = false;
  const q = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  switch (key) {
    case 'village': q(8, 2, 4, 2, '#6b4423'); q(5, 4, 10, 2, '#8b5a2b'); q(3, 6, 14, 2, '#a36a37'); q(4, 8, 12, 8, '#d9c79b'); q(8, 12, 4, 4, '#5a3518'); q(5, 10, 2, 2, '#9fd3ff'); q(13, 10, 2, 2, '#9fd3ff'); q(3, 16, 14, 2, '#5da348'); break;
    case 'outpost': q(7, 3, 6, 2, '#3b3f46'); q(6, 5, 8, 2, '#555b63'); q(7, 7, 6, 10, '#6e737a'); q(8, 9, 4, 3, '#1c1f24'); q(15, 6, 2, 6, '#d06b28'); q(5, 17, 10, 2, '#4f554d'); break;
    case 'ancient_city': q(3, 4, 14, 12, '#1b2a30'); q(5, 6, 10, 8, '#12333c'); q(7, 8, 6, 4, '#39b8b0'); q(8, 9, 4, 2, '#9bf2e6'); q(3, 4, 2, 12, '#2d4a43'); q(15, 4, 2, 12, '#2d4a43'); q(2, 15, 16, 3, '#0e181c'); break;
    case 'trial_chambers': q(4, 3, 12, 2, '#b56a3c'); q(3, 5, 14, 10, '#7f8891'); q(5, 7, 10, 6, '#43342a'); q(8, 8, 4, 4, '#e08d45'); q(9, 9, 2, 2, '#ffd48b'); q(3, 15, 14, 2, '#5d666e'); break;
    case 'monument': q(4, 3, 12, 2, '#63c9bf'); q(3, 5, 14, 3, '#45a89e'); q(5, 8, 10, 3, '#7ad9cd'); q(6, 11, 8, 4, '#3b8e86'); q(8, 12, 4, 5, '#1d4f4c'); q(9, 4, 2, 2, '#f0d060'); q(4, 16, 12, 2, '#2d6f7a'); break;
    case 'mansion': q(4, 2, 12, 2, '#3a2b24'); q(3, 4, 14, 3, '#4b382d'); q(4, 7, 12, 8, '#d8c8a0'); q(8, 11, 4, 4, '#4a2f1c'); q(5, 9, 2, 2, '#8d6b4a'); q(13, 9, 2, 2, '#8d6b4a'); q(3, 15, 14, 2, '#3d6b3d'); break;
    case 'ruined_portal': q(4, 3, 12, 2, '#2a1d36'); q(4, 5, 2, 11, '#2a1d36'); q(14, 5, 2, 11, '#2a1d36'); q(6, 5, 8, 9, '#8c3cd6'); q(8, 7, 4, 5, '#d07bff'); q(2, 16, 16, 2, '#4b3b2c'); break;
    case 'desert_pyramid': q(9, 3, 2, 2, '#e0b24a'); q(7, 5, 6, 2, '#dba63e'); q(5, 7, 10, 2, '#d59c36'); q(3, 9, 14, 2, '#cc912d'); q(5, 11, 10, 6, '#d9a640'); q(8, 12, 4, 5, '#5c3f1e'); q(2, 17, 16, 2, '#e6c56a'); break;
    case 'jungle_pyramid': q(9, 3, 2, 2, '#5d9b46'); q(7, 5, 6, 2, '#6b8c52'); q(5, 7, 10, 2, '#7a9a5b'); q(3, 9, 14, 2, '#5f7d4c'); q(5, 11, 10, 6, '#9a9a7a'); q(8, 12, 4, 5, '#33402b'); q(4, 15, 12, 2, '#4c7a3a'); break;
    case 'swamp_hut': q(9, 3, 2, 2, '#3f4d2d'); q(6, 5, 8, 2, '#4e5d35'); q(4, 7, 12, 2, '#5d6b3e'); q(5, 9, 10, 7, '#6f5a3c'); q(8, 12, 4, 4, '#2f2418'); q(13, 10, 2, 2, '#b06bd6'); q(4, 16, 12, 2, '#3f5a2d'); break;
    case 'igloo': q(7, 4, 6, 2, '#eef3f8'); q(5, 6, 10, 2, '#dfe9f2'); q(3, 8, 14, 8, '#cfdce8'); q(8, 11, 4, 5, '#5b7d9c'); q(9, 8, 2, 1, '#b8c6d4'); q(11, 12, 2, 1, '#b8c6d4'); q(3, 16, 14, 2, '#8fa9c0'); break;
    case 'shipwreck': q(3, 12, 14, 4, '#6e4a2a'); q(5, 10, 10, 2, '#855a32'); q(9, 2, 2, 9, '#5d3d22'); q(11, 4, 5, 6, '#e8dfc8'); q(11, 6, 5, 1, '#cdbfa0'); q(4, 16, 12, 2, '#2e5f8a'); break;
    case 'ocean_ruin': q(5, 6, 3, 10, '#5f9aa3'); q(10, 4, 3, 12, '#72b0b8'); q(14, 8, 2, 8, '#548a93'); q(3, 4, 4, 3, '#8fc7cc'); q(9, 2, 4, 2, '#a5d8dc'); q(3, 15, 14, 3, '#2d6e9a'); break;
    case 'buried_treasure': q(4, 10, 12, 6, '#c9993f'); q(4, 8, 12, 3, '#e0b450'); q(9, 8, 2, 8, '#7a5520'); q(9, 11, 2, 2, '#ffe680'); q(6, 13, 8, 1, '#8a6228'); break;
    case 'mineshaft': q(4, 3, 2, 14, '#7a5230'); q(14, 3, 2, 14, '#7a5230'); q(6, 3, 8, 2, '#8d5f38'); q(8, 7, 2, 10, '#9b6b3f'); q(7, 17, 4, 1, '#aab4bd'); q(9, 14, 2, 1, '#aab4bd'); q(7, 11, 4, 1, '#aab4bd'); break;
    case 'trail_ruins': q(6, 4, 8, 2, '#b07a4a'); q(5, 6, 10, 3, '#8d8a7a'); q(6, 9, 8, 4, '#bb8a55'); q(8, 13, 4, 4, '#6f6a5e'); q(4, 16, 12, 2, '#7d6a4e'); q(13, 5, 2, 4, '#c7a46a'); break;
    case 'abandoned_camp': q(9, 3, 2, 2, '#d9c8a0'); q(7, 5, 6, 2, '#cdbb90'); q(4, 8, 12, 2, '#bfa87c'); q(5, 10, 10, 5, '#a88f67'); q(8, 12, 4, 4, '#3a2e22'); q(9, 16, 2, 2, '#ff8a2a'); q(6, 16, 3, 1, '#8a5a2a'); q(11, 16, 3, 1, '#8a5a2a'); break;
    case 'fortress': q(3, 5, 14, 2, '#5a1f1f'); q(4, 7, 12, 2, '#7a2a2a'); q(5, 9, 10, 2, '#6a2424'); q(6, 11, 8, 4, '#4a1818'); q(8, 7, 4, 10, '#3a1212'); q(9, 12, 2, 4, '#ffb03a'); q(9, 15, 2, 1, '#ff7020'); break;
    case 'bastion': q(4, 4, 12, 3, '#3b363b'); q(3, 7, 14, 8, '#555057'); q(5, 8, 3, 6, '#2b272c'); q(12, 8, 3, 6, '#2b272c'); q(8, 8, 4, 4, '#d9aa3a'); q(9, 9, 2, 2, '#ffe07a'); q(4, 15, 12, 2, '#2d282e'); break;
    case 'nether_fossil': q(4, 9, 12, 2, '#e8e0cf'); q(8, 4, 2, 12, '#e8e0cf'); q(5, 5, 2, 3, '#e8e0cf'); q(13, 12, 2, 3, '#e8e0cf'); q(6, 15, 3, 2, '#e8e0cf'); q(12, 4, 3, 2, '#e8e0cf'); q(3, 8, 2, 4, '#b9b1a0'); break;
    case 'end_city': q(8, 3, 4, 2, '#d07bff'); q(7, 5, 6, 3, '#8d5aa6'); q(6, 8, 8, 9, '#a879c2'); q(8, 11, 4, 4, '#2a1836'); q(7, 9, 2, 2, '#f2d3ff'); q(7, 16, 6, 2, '#5f3d73'); q(4, 7, 2, 6, '#6f4d84'); q(14, 7, 2, 6, '#6f4d84'); break;
    case 'stronghold': q(4, 4, 12, 11, '#5b6b5a'); q(6, 6, 8, 7, '#1d3a2a'); q(8, 7, 4, 5, '#56c08a'); q(9, 8, 2, 3, '#c8ffd9'); q(8, 15, 4, 3, '#3d4a3c'); break;
    case 'end_ship': q(3, 11, 14, 5, '#7b5aa6'); q(4, 9, 12, 2, '#9a76c4'); q(6, 12, 8, 2, '#c9a8ea'); q(9, 3, 2, 9, '#e8dcff'); q(10, 4, 6, 5, '#d7b8f2'); q(10, 4, 6, 1, '#f4e6ff'); q(18, 9, 1, 2, '#ffe27a'); break;
    case 'slime_chunk': q(3, 4, 14, 12, '#58c94c'); q(4, 3, 12, 2, '#6fe060'); q(6, 8, 2, 2, '#1e3a1a'); q(12, 8, 2, 2, '#1e3a1a'); q(8, 12, 4, 2, '#1e3a1a'); q(5, 14, 2, 2, '#3fa136'); q(13, 14, 2, 2, '#3fa136'); break;
    case 'spawn': q(9, 2, 2, 3, '#c8392b'); q(8, 5, 4, 2, '#e0e6ee'); q(4, 7, 12, 10, '#394d66'); q(6, 9, 8, 6, '#e8b84a'); q(9, 10, 2, 4, '#394d66'); q(8, 11, 4, 2, '#394d66'); break;
    case 'waypoint': q(8, 2, 4, 4, '#ff5a4a'); q(6, 4, 8, 6, '#e0463a'); q(8, 10, 4, 2, '#b83228'); q(9, 12, 2, 4, '#b83228'); q(9, 16, 2, 2, '#7a211a'); q(8, 3, 1, 2, '#ffb0a8'); break;
    default: q(4, 4, 12, 12, '#b0b8c4'); q(6, 6, 8, 8, '#505a68'); break;
  }
  g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, 19, 19);
  SM_ICONS.set(key, cv); return cv;
}

// ============================== 种子 3D 实景流（按种子真实生成） ==============================
// 像 WKD World Explorer 一样：不用进入世界，直接按种子在浏览器里生成真实区块（原版原版生成器 + 结构 +
// 树木装饰 + 光照），交给 LiveWorld3D 用原版贴图做 WebGL 3D 渲染；游玩中若种子/维度一致，已加载的区
// 块（含玩家改动）直接复用。方块逐块真实，支持 Y 切层、点击查看方块、结构与路径点在 3D 中显示。
function l3LodForPpb(ppb) {
  if (ppb >= 1.0) return 1;
  if (ppb >= 0.5) return 2;
  if (ppb >= 0.25) return 4;
  if (ppb >= 0.12) return 8;
  return 16;
}
class Seed3DStream {
  constructor(screen) {
    this.screen = screen; this.game = screen.game;
    this.seedStr = String(screen.seedNum);
    this.dim = screen.dim;
    this.fixedBiome = screen.seedFixedBiome ? screen.seedFixedBiome() : '';
    if (typeof VBIOME !== 'undefined' && (!VBIOME.length) && typeof initVanillaBiomes === 'function' && this.game.renderer) {
      try { initVanillaBiomes(this.game.renderer.grassMap, this.game.renderer.foliageMap); } catch (e) { }
    }
    const gw0 = this.game.world;
    this.legacyGen = !!(this.game.state === 'play' && gw0 && !gw0.gen2 && !gw0.flat && !gw0.voidWorld && !gw0.flatAll);
    const w = new World(seed32(this.seedStr), this.dim);
    w.seedStr = this.seedStr;
    // 旧版 256 高度世界走本地旧生成器（World.generate，每维高度 0..255/127）；1.18+ 仍走 worker 生成器
    w.gen2 = !this.legacyGen && this.dim !== 'end'; // 末地不走原版噪声生成器（与游戏本体一致，用 World.generateEnd）
    w.dim = this.dim; w.hasSky = this.dim === 'overworld';
    w.minY = (!this.legacyGen && this.dim === 'overworld') ? -64 : 0;
    w.structures = true; w.flat = false; w.voidWorld = false;
    w.proto = new Map(); w.chunks = new Map();
    w.grassMap = this.game.renderer && this.game.renderer.grassMap;
    w.foliageMap = this.game.renderer && this.game.renderer.foliageMap;
    this.world = w;
    this.fakeGame = { world: w, _zoom: null, _zoomSeed: '', structureFeatures: (typeof Game !== 'undefined' && Game.prototype.structureFeatures) || null };
    this.gameWorld = null;
    const g = this.game, gw = g.world;
    if (g.state === 'play' && gw && gw.gen2 && (g.dim || 'overworld') === this.dim &&
        String(gw.seedStr || '') === this.seedStr && !gw.flat && !gw.voidWorld && !gw.flatAll) this.gameWorld = gw;
    if (this.gameWorld) this.fakeGame.world = w;
    this.pending = new Map(); this.failed = new Map(); this.gameKeys = new Set();
    this.endSched = new Set(); this.endBusy = false; this.endFail = new Map(); this.endTimer = 0;
    this.lastKey = ''; this.lastStats = { core: 0, ready: 0, pending: 0, lod: 1, gen: 0, evictT: 0 };
    this.dead = false;
    this.yMax = screen.cutBounds().hi;
  }
  dispose() {
    this.dead = true; this.pending.clear(); this.gameKeys.clear(); this.endSched.clear();
    if (this.endTimer) { try { clearTimeout(this.endTimer); } catch (e) { } this.endTimer = 0; }
    this.world = null; this.gameWorld = null;
  }
  // 末地：主线程按 World.generateEnd 逐块生成（每块约 5~25ms），setTimeout 串行调度，界面绘制不卡
  updateEnd() {
    const scr = this.screen, R = scr.R, touch = scr.touchUI(), w = this.world;
    if (!w) return;
    const ppb = scr.ppb, pcx = Math.floor(scr.view.cx) >> 4, pcz = Math.floor(scr.view.cz) >> 4;
    const half = Math.max(R.w, R.h * 1.45) / (2 * Math.max(0.2, ppb));
    const maxR = touch ? 4 : 5, minR = touch ? 3 : 4;
    const rad = Math.max(minR, Math.min(maxR, Math.ceil(half / 16) + 1));
    const radP = rad + 1;
    const core = [], proto = [];
    for (let dz = -Math.ceil(radP); dz <= Math.ceil(radP); dz++) for (let dx = -Math.ceil(radP); dx <= Math.ceil(radP); dx++) {
      const d2 = dx * dx + dz * dz, cx = pcx + dx, cz = pcz + dz, k = ckey(cx, cz);
      if (d2 <= rad * rad + 0.3) core.push({ cx, cz, k, d2 });
      if (d2 <= radP * radP) proto.push({ cx, cz, k, d2 });
    }
    core.sort((a, b) => a.d2 - b.d2);
    const seen = new Set(proto.map(p => p.k));
    const now = performance.now();
    // 串行调度最近的缺失区块（一次只生成一块，避免阻塞输入与绘制）
    if (!this.endBusy) {
      for (const p of core) {
        if (w.chunks.has(p.k) || this.endSched.has(p.k)) continue;
        const until = this.endFail.get(p.k); if (until && now < until) continue;
        const cx = p.cx, cz = p.cz, k = p.k;
        this.endSched.add(k); this.endBusy = true;
        this.endTimer = setTimeout(() => {
          this.endTimer = 0; this.endSched.delete(k); this.endBusy = false;
          if (this.dead || !this.world || this.world !== w || w.chunks.has(k)) return;
          try {
            const t0 = performance.now();
            const ch = w.generate(cx, cz);
            ch.final = true; ch.stage = 2; ch.__mmVer = (ch.__mmVer | 0) + 1;
            w.chunks.set(k, ch);
            try { w.initLight(ch); } catch (e) { }
            if (this.lastStats.genMs === undefined) this.lastStats.genMs = 0;
            this.lastStats.genMs = Math.round(performance.now() - t0);
          } catch (e) { this.endFail.set(k, performance.now() + 4000); }
        }, 0);
        break;
      }
    }
    // 清理远处
    if (now - (this.lastStats.evictT || 0) > 2500) {
      const keepR = rad + 2.5; this.lastStats.evictT = now;
      for (const k of [...w.chunks.keys()]) {
        if (seen.has(k)) continue;
        const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
        if (Math.hypot(cx - pcx, cz - pcz) > keepR) {
          w.chunks.delete(k);
          if (scr.live3d && scr.live3d.dropChunk) scr.live3d.dropChunk(cx, cz);
        }
      }
    }
    let ready = 0, pend = 0;
    for (const p of core) { if (w.chunks.has(p.k)) ready++; else pend++; }
    this.lastStats = { core: core.length, ready, pending: pend, lod: 1, gen: w.chunks.size, evictT: this.lastStats.evictT || 0 };
  }
  resetFor(view, ppb, R, touch) {
    const g = this.game, gw = g.world;
    this.gameWorld = null;
    if (g.state === 'play' && gw && gw.gen2 && (g.dim || 'overworld') === this.dim &&
        String(gw.seedStr || '') === this.seedStr && !gw.flat && !gw.voidWorld && !gw.flatAll) this.gameWorld = gw;
  }
  pool() { const scr = this.screen; scr.ensurePool(); return scr.pool; }
  keyOf(cx, cz) { return ckey(cx, cz); }
  gameChunk(cx, cz) {
    if (!this.gameWorld) return null;
    const ch = this.gameWorld.chunks.get(ckey(cx, cz));
    return (ch && ch.final && ch.bs && ch.getB) ? ch : null;
  }
  get(k) { return this.world.chunks.get(k) || this.world.proto.get(k); }
  ensureGameNeighbors(keys) {
    const gw = this.gameWorld; if (!gw) return;
    for (const k of keys) {
      if (this.world.chunks.has(k) || this.world.proto.has(k)) continue;
      const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
      const ch = this.gameChunk(cx, cz);
      if (ch) { this.world.chunks.set(k, ch); this.gameKeys.add(k); }
    }
  }
  receive(m) {
    if (this.dead || !this.world || !m) return;
    const k = ckey(m.cx, m.cz);
    this.pending.delete(k);
    if (m.type === 'error' || !m.blocks) { this.failed.set(k, performance.now() + 4000); return; }
    if (this.world.chunks.has(k) || this.world.proto.has(k)) return;
    try {
      const ch = Chunk.from(m.cx, m.cz, m.blocks, m.sx ? m.meta : null);
      ch.qb = m.qb; ch.hm = m.hm; ch.stage = 1; ch.final = false;
      if (m.sx) {
        ch.sx = m.sx; ch.sx.worldY = true;
        if (m.sx.wl && m.sx.wl.length) ch.wl = new Set(m.sx.wl);
      }
      for (let i = 0; i < 256; i++) ch.biome[i] = VB_BASE + m.sb[i];
      this.world.proto.set(k, ch);
    } catch (e) { this.failed.set(k, performance.now() + 4000); }
  }
  decorate(ch) {
    if (this.fakeGame.structureFeatures && ch.sx) { /* Features.decorate 会处理结构作物 */ }
    try {
      if (typeof Features !== 'undefined' && Features.decorate) Features.decorate(this.fakeGame, this.world, ch);
    } catch (e) { ch.__decErr = String(e && e.message || e); }
    ch.stage = 2;
  }
  finishSx(ch) {
    const sx = ch.sx; ch.sx = null; if (!sx) return;
    const w = this.world, minY = w.minY || 0;
    const toI = (vy) => sx.worldY ? vy - minY : vy;
    for (const [x, vy, z] of (sx.loot || [])) {
      const y = toI(vy); if (y < 0 || y >= HEIGHT) continue;
      const ci = (y << 8) | ((z & 15) << 4) | (x & 15);
      const id = ch.getB(ci), b = BLOCKS[id];
      if (b && b.key === 'chest') ch.setM(ci, ch.getM(ci) | 8);
    }
  }
  finalize(k, ch, lod) {
    const w = this.world, cx = ch.cx, cz = ch.cz;
    w.proto.delete(k);
    if (!ch.final) {
      this.finishSx(ch);
      ch.final = true; ch.stage = 2;
      try { Game.prototype.chunkTints.call(this.fakeGame, ch); } catch (e) { }
      ch.nb = null;
      ch.__mmVer = (ch.__mmVer | 0) + 1;
      w.chunks.set(k, ch);
      try { w.initLight(ch); } catch (e) { }
    }
  }
  update(ui) {
    if (this.legacyGen || this.dim === 'end') { this.updateEnd(); return; }
    const scr = this.screen, R = scr.R, pool = this.pool();
    if (!pool || !this.world) return;
    const ppb = scr.ppb, lod = l3LodForPpb(ppb), touch = scr.touchUI();
    const pcx = Math.floor(scr.view.cx) >> 4, pcz = Math.floor(scr.view.cz) >> 4;
    const half = Math.max(R.w, R.h * 1.45) / (2 * Math.max(0.2, ppb));
    let rad = Math.ceil(half / 16) + 1;
    const maxR = touch ? 5 : 6;
    rad = Math.max(3, Math.min(maxR, rad));
    const radP = rad + 1.5;
    const core = [], proto = [];
    for (let dz = -Math.ceil(radP); dz <= Math.ceil(radP); dz++) for (let dx = -Math.ceil(radP); dx <= Math.ceil(radP); dx++) {
      const d2 = dx * dx + dz * dz;
      const cx = pcx + dx, cz = pcz + dz, k = ckey(cx, cz);
      const isCore = d2 <= rad * rad + 0.3;
      if (isCore) core.push({ cx, cz, k, d2, dx, dz });
      if (d2 <= radP * radP) proto.push({ cx, cz, k, d2, dx, dz });
    }
    core.sort((a, b) => a.d2 - b.d2);
    proto.sort((a, b) => a.d2 - b.d2);
    this.ensureGameNeighbors(proto.map(p => p.k));
    // 1) 请求缺失区块（Workers 并行生成，优先最近）
    const now = performance.now();
    const inflightMax = Math.max(4, pool.workers.length * 7);
    let reqN = 0;
    for (const p of proto) {
      if (pool.inflight() >= inflightMax || reqN >= 8) break;
      if (this.get(p.k) || this.pending.has(p.k)) continue;
      const until = this.failed.get(p.k); if (until && now < until) continue;
      this.pending.set(p.k, now); reqN++;
      const cx = p.cx, cz = p.cz, k = p.k;
      try {
        pool.request({ type: 'gen', cx, cz, dim: this.dim, height: HEIGHT, structures: true, fixedBiome: this.fixedBiome || undefined }, (m) => {
          if (this.dead) return;
          if (m && m.type === 'chunk') this.receive(m);
          else { this.pending.delete(k); this.failed.set(k, performance.now() + 4000); }
        });
      } catch (e) { this.pending.delete(k); this.failed.set(k, now + 4000); }
    }
    // 2) 装饰 / 完成最靠近视野中心的区块（每帧给一个时间预算，避免卡界面）
    const t0 = performance.now();
    const budget = touch ? 4.0 : 7.0;
    let doneN = 0;
    for (const p of core) {
      if (this.world.chunks.has(p.k)) { doneN++; continue; }
      const ch = this.world.proto.get(p.k); if (!ch) continue;
      if (performance.now() - t0 > budget) break;
      // 所有 LOD 都要真实装饰（树木、岩浆湖、植被等都在 Features.decorate 里）；以前 lod>=2 直接 finalize
      // 原始地形，缩远后/缩远再缩回看到的区块没有树也没有岩浆池，且 final 标记后永不补装饰。
      if (ch.stage === 1) {
        let okN = true;
        for (let a = -1; a <= 1 && okN; a++) for (let b = -1; b <= 1; b++) {
          const nk = ckey(ch.cx + a, ch.cz + b);
          if (!this.world.proto.has(nk) && !this.world.chunks.has(nk)) { okN = false; break; }
        }
        if (!okN) continue;
        this.decorate(ch);
      }
      this.finalize(p.k, ch, lod);
      doneN++;
    }
    // 3) 清理远处区块（保留中心附近，释放内存）
    if (now - (this.lastStats.evictT || 0) > 2500) {
      const keepR = rad + 3.2, seen = new Set(proto.map(p => p.k));
      this.lastStats.evictT = now;
      for (const k of [...this.world.chunks.keys()]) {
        const cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
        if (seen.has(k)) continue;
        const d = Math.hypot(cx - pcx, cz - pcz);
        if (d > keepR) {
          this.world.chunks.delete(k); this.gameKeys.delete(k);
          if (scr.live3d && scr.live3d.dropChunk) scr.live3d.dropChunk(cx, cz);
        }
      }
      for (const [k, ch] of [...this.world.proto]) {
        if (seen.has(k)) continue;
        const d = Math.hypot(ch.cx - pcx, ch.cz - pcz);
        if (d > keepR) this.world.proto.delete(k);
      }
    }
    const ready = doneN;
    this.lastStats = { core: core.length, ready, pending: this.pending.size, lod, gen: this.world.chunks.size, evictT: this.lastStats.evictT || 0 };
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
    const dimOk = (d) => SM_DIMS.includes(d) || !!(typeof DataPacks !== 'undefined' && DataPacks.dimensions && DataPacks.dimensions[d]);
    this.dim = (opts.dim && dimOk(opts.dim)) ? opts.dim : (dimOk(s.seedMapDim) ? s.seedMapDim : 'overworld');
    this.mode = (opts.mode === '3d' || opts.mode === '2d') ? opts.mode : '2d';
    if (this.mode === '3d' && !room3DAllowed(game)) this.mode = '2d';
    // 游玩中打开 3D：直接显示当前所在维度、当前世界的真实方块
    if (this.mode === '3d' && game.state === 'play' && game.world) this.dim = game.dim || 'overworld';
    const p = game.player;
    this.view = { cx: 0, cz: 0 };
    if (game.state === 'play' && p && p.pos) { this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]); }
    else if (wm && wm.spawn) { this.view.cx = Math.floor(wm.spawn[0] || 0); this.view.cz = Math.floor(wm.spawn[2] || 0); }
    this.ppb = (typeof touchOn === 'function' && touchOn(game)) ? 2.95 : 2.85; // 3D 每方块占多少逻辑像素（让 6 区块半径的真实地形铺满视野）
    this.bpp2 = SM_DEFAULT_BPP;      // 2D 每像素代表多少方块
    this.biomeY = 64;                // 主世界群系采样高度层（-64..320）
    this.yaw3 = -0.65; this.tilt3 = 0.62;
    this.auto3d = s.seedMapAuto3d !== false && room3DAllowed(game); this.auto3dPaused = false;
    this.cutY = null; this.cutDrag = null; this.blockSel = null; this.hoverBlock = null; this.blockBtn = null; this.blockCpyBtn = null;
    this.seedStream = null; this.stage3 = null; this.userMoved = false;
    this.grid = null; this.gkey = ''; this.inflight = false; this.lastKey = ''; this.lastReq = 0;
    this.pool = null; this.poolSeed = '';
    this.markers = []; this.locIdx = 0; this.locBusy = false;
    this.locPanel = null; this.locResult = null; this.endLoc = null; this.endCellCache = new Map();
    this.note = ''; this.noteAt = 0; this.drag = null;
    this.s3d = null; this.s3dDirty = true; this.s3dKey = '';
    this.live3d = null;
    this.farReq = null; this.farBuiltKey = ''; this.farWantedKey = ''; this.lastFarReqAt = 0; this.farNote = '';
    // 2D 瓦片 / 结构格缓存
    this.tiles = new Map(); this.tileNeed = []; this.tileMeta = new Map(); this.tileBusy = 0;
    this.featCells = new Map(); this.featNeed = []; this.featBusy = 0;
    this.spawnPos = null; this.spawnAsked = false;
    this.featOff = new Set(Array.isArray(s.smFeatOff) ? s.smFeatOff : ['nether_fossil']); // 下界化石极密，默认收起可在顶部图标打开
    this.slimeCache = new Map();
    this.toggles = []; this.chips = [];
    this._drawnFeats = []; this._drawnMarks = [];
    this.hoverMark = null; this.hoverToggle = null; this.hoverChip = null; this.hover2 = null;
    this.selMark = null; this.tileLoaded = 0; this.tileTotal = 0;
    this.R = { x: 4, y: 26, w: 300, h: 150 };
    this.cutY = this.defaultCutY();
    this.touchDrag = true;
    this.t0 = performance.now();
    this.closed = false;
  }
  touchUI() { return typeof touchOn === 'function' && touchOn(this.game); }
  cutBounds() {
    const hi = this.dim === 'overworld' ? (HEIGHT >= 384 ? 320 : 255) : 127;
    const lo = (HEIGHT >= 384 && this.dim === 'overworld') ? -64 : 0;
    return { lo, hi };
  }
  defaultCutY() { const b = this.cutBounds(); return this.dim === 'nether' ? Math.min(100, b.hi) : b.hi; }
  seedFixedBiome() {
    const strip = (v) => { const t = String(v || ''); return t.indexOf('minecraft:') === 0 ? t.slice(10) : t; };
    const g = this.game, wm = g.worldMeta, w = g.world;
    // 正在看的维度是数据包自定义噪声维度：按该维度 biome_source 的固定群系取（与游戏里世界生成一致）
    let cd = null;
    try { cd = (typeof DataPacks !== 'undefined' && DataPacks.dimensions && DataPacks.dimensions[this.dim]) || null; } catch (e) { }
    if (cd) {
      if (cd.biome) return strip(cd.biome);
      if (g.state === 'play' && w && w.dim === this.dim && w.genFixedBiome) return strip(w.genFixedBiome);
      return '';
    }
    if (this.dim !== 'overworld' && this.dim !== 'nether' && this.dim !== 'end') return '';
    if (g.state !== 'play') return '';
    if (wm && wm.worldType === 'single_biome') return strip(wm.biome || 'plains');
    if (w && typeof w.fixedBiome === 'string' && w.fixedBiome) return strip(w.fixedBiome);
    return '';
  }
  // 旧版 gen1（256 高度）普通世界也允许按种子 3D：用本地旧生成器（每维 0..255/127），不再只支持 1.18+ 的 384 高度
  legacyWorldMode() {
    const g = this.game, gw = g && g.world;
    return !!(g && g.state === 'play' && gw && !gw.gen2 && !gw.flat && !gw.voidWorld && !gw.flatAll);
  }
  seed3DAllowed() {
    if (this.legacyWorldMode()) return true;
    const g = this.game, gw = g && g.world;
    if (g && g.state === 'play' && gw && !gw.gen2) return false; // 超平坦 / 虚空 / 全维度超平坦旧格式仍只展示当前世界
    return HEIGHT >= 384;
  }
  // 游玩中当前世界是超平坦 / 虚空 / 全维度超平坦，或旧版同种子同维度时，3D 直接展示当前世界真实区块
  directGame3D() {
    const g = this.game;
    if (!(g && g.state === 'play' && g.world && (g.dim || 'overworld') === this.dim)) return false;
    const gw = g.world;
    if (gw.flat || gw.voidWorld || gw.flatAll) return true;
    if (!gw.gen2) return !!gw.seedStr && String(gw.seedStr) === String(this.seedNum);
    return !this.seed3DAllowed();
  }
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
    const nar = w < 320; this.narrow = nar;
    const bh = 18, gap = 2, y2 = h - bh - 3, y1 = y2 - bh - gap;
    const bw = Math.floor((w - 8 - 3 * gap) / 4);
    const bx = (i) => 4 + i * (bw + gap);
    const fit = (t, n) => (typeof fitText === 'function' ? fitText(t, n) : t);
    const b = (i, row, label, fn, tip) => ({ x: bx(i), y: row === 1 ? y1 : y2, w: bw, h: bh, label: typeof label === 'function' ? () => fit(label(), bw - 4) : fit(label, bw - 4), onClick: fn, tip });
    this.widgets = [
      b(0, 1, () => nar ? '种子…' : '种子:' + this.seed, () => this.promptSeed(), ['点击输入世界种子（数字或文字，文字按原版规则哈希）', '2D / 3D 都可直接换种子预览']),
      b(1, 1, () => nar ? SM_DIM_CN[this.dim] : '维度:' + SM_DIM_CN[this.dim], () => this.cycleDim(), ['主世界 / 下界 / 末地 循环切换（2D 群系图与 3D 实景同步）']),
      b(2, 1, () => nar ? (this.mode === '3d' ? '2D图' : '3D实景') : (this.mode === '3d' ? '切到2D图' : '切到3D实景'), () => this.toggleMode(), ['SeedMapper 风格 2D 种子图 ⇄ 3D 实景世界', '2D 放大到约 400 格宽会自动切到 3D 真实地形；3D 可缩到约 1600 格宽，远景自动用原版贴图粗粒度 LOD 补全（下界仍自动回 2D）', '3D：按种子真实生成方块（同存档复用已加载区块/玩家改动），原版贴图']),
      b(3, 1, '定位…', () => this.openLocPanel(), ['打开定位菜单：村庄 / 前哨站 / 要塞 / 古城 / 末地城 / 末地船 等全部结构', '点选直接查找最近的一个并飞过去（3D 同步生成那片真实地形）', '还支持输入坐标直接定位：X,Y,Z 或 X,Z']),
      b(0, 2, '缩小 -', () => this.zoomBy(1 / 1.35), ['缩小地图（滚轮向下；2D 最远 256 格/像素，3D 可缩到约 1600 格宽）']),
      b(1, 2, '放大 +', () => this.zoomBy(1.35), ['放大地图（滚轮向上；2D 近景自动进 3D 实景）']),
      b(2, 2, '回中', () => this.recenter(), ['回到玩家位置（标题画面下回到世界出生点）']),
      b(3, 2, '关闭', () => this.closeScreen(), ['关闭种子地图（Esc）', '这是地图模组里的种子地图（按种子看群系 / 3D 实景）：左上角「设置」可调小地图 / 世界地图 / 种子地图的全部选项']),
    ];
    // 结构开关图标栏（仅 2D）
    this.toggles = [];
    let mapTop = 26;
    if (this.mode === '2d') {
      const keys = SM_DIM_FEATS[this.dim] || [];
      const sz = 20, gapI = 1, rowH = 22, maxW = w - 8;
      let x = 4, y = 26, rows = 1;
      for (const key of keys) {
        if (x + sz > 4 + maxW) { x = 4; y += rowH; rows++; }
        this.toggles.push({ key, x, y, w: sz, h: sz });
        x += sz + gapI;
      }
      mapTop = 26 + rows * rowH + 1;
    }
    this.R = { x: 4, y: mapTop, w: Math.max(40, w - 8), h: Math.max(40, y1 - 3 - mapTop) };
    // 地图内左上角小按钮（窄屏压缩宽度 / 3D 分两行，避免压到右上角指北针）
    this.chips = [];
    {
      let cx = this.R.x + 4, cy = this.R.y + 4, lastRow = 0;
      const cgap = nar ? 1 : 2;
      const list = this.mode === '2d'
        ? (nar
          ? [['coord', '坐标', 26], ['copy', '复制', 24], ['mark', '标记', 24], ['ym', 'Y-', 18], ['yp', 'Y+', 18], ['setup', '设置', 24]]
          : [['coord', '坐标…', 32], ['copy', '复制', 26], ['mark', '＋标记', 32], ['ym', 'Y-', 18], ['yp', 'Y+', 18], ['setup', '设置', 26]])
        : (nar
          ? [['rotl', '⟲', 16, 0], ['rotr', '⟳', 16, 0], ['cut', () => 'Y=' + this.cutY, 40, 0], ['tilt', () => this.tilt3 > 1.05 ? '斜视' : '俯视', 24, 0], ['coord', '坐标', 24, 1], ['copy', '复制', 24, 1], ['setup', '设置', 24, 1]]
          : [['rotl', '⟲', 18], ['rotr', '⟳', 18], ['cut', () => 'Y=' + this.cutY, 46], ['tilt', () => this.tilt3 > 1.05 ? '斜视' : '俯视', 26], ['coord', '坐标…', 34], ['copy', '复制', 26], ['setup', '设置', 26]]);
      for (const [id, label, cw, row] of list) {
        const r = row || 0;
        if (r !== lastRow) { cx = this.R.x + 4; cy += 16; lastRow = r; }
        this.chips.push({ id, label, x: cx, y: cy, w: cw, h: 14 });
        cx += cw + cgap;
      }
    }
  }
  closeScreen() { const g = this.game; if (this.parent) g.ui.open(this.parent); else g.ui.close(); }
  onEsc() {
    if (this.game.ui.inputBox) { this.game.ui.hideInput(); return; }
    if (this.locPanel) { this.locPanel = null; this.say('已关闭定位菜单'); return; }
    this.closeScreen();
  }
  close() {
    this.closed = true;
    try { this.game.ui.hideInput(); } catch (e) { }
    if (this.seedStream) { try { this.seedStream.dispose(); } catch (e) { } this.seedStream = null; }
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } this.pool = null; }
    if (this.live3d) { try { this.live3d.dispose(); } catch (e) { } this.live3d = null; }
    if (this.game && this.game.mapStream && this.game.mapStream.screen === this) this.game.mapStream = null;
  }
  say(text) { this.note = String(text || ''); this.noteAt = performance.now(); }
  // 3D 视图（真实方块）：默认按种子生成；游玩中当前世界同种子/维度时复用已加载区块（含玩家改动）
  live3D() { return this.mode === '3d'; }
  saveSettings() { try { this.game.saveSettings && this.game.saveSettings(); } catch (e) { } }
  reset3D(keepView) {
    if (this.seedStream) { try { this.seedStream.dispose(); } catch (e) { } this.seedStream = null; }
    this.farReq = null; this.farBuiltKey = ''; this.farWantedKey = ''; this.lastFarReqAt = 0; this.farNote = '';
    if (this.live3d) { this.live3d.lastWorld = null; this.live3d.smoothTy = null; try { this.live3d.clearCache(); this.live3d.clearFar(); } catch (e) { } }
    this.blockSel = null; this.hoverBlock = null; this.blockBtn = null; this.blockCpyBtn = null;
    if (!keepView) this.s3dDirty = true;
    this.s3dKey = '';
  }
  ensureSeedStream() {
    if (this.seedStream && !this.seedStream.dead && this.seedStream.seedStr === String(this.seedNum) &&
        this.seedStream.dim === this.dim && this.seedStream.fixedBiome === this.seedFixedBiome()) return this.seedStream;
    if (this.seedStream) { try { this.seedStream.dispose(); } catch (e) { } }
    this.seedStream = new Seed3DStream(this);
    return this.seedStream;
  }
  // 3D 缩放范围：主世界/末地可缩到约 1600 格宽（远景用原版贴图粗粒度 LOD 补全）；下界 / 超平坦等仍由真实区块直接铺，缩到底回 2D
  min3dPpb() {
    if (this.dim === 'nether' || this.directGame3D() || !this.seed3DAllowed() || this.legacyWorldMode() || (this.seedStream && this.seedStream.legacyGen)) return Math.max(0.6, this.R.w / 320);
    return Math.max(0.06, this.R.w / 1600);
  }
  enter3DFrom2D(auto) {
    if (!room3DAllowed(this.game)) { this.mode = '2d'; this.say('房主已关闭 3D 地图'); return; }
    this.mode = '3d';
    if (!auto) { const s = this.game.settings || (this.game.settings = {}); s.seedMap3d = true; this.saveSettings(); }
    this.auto3dPaused = false;
    this.ppb = this.touchUI() ? 2.95 : 2.85;
    this.cutY = smClamp(this.cutY == null ? this.defaultCutY() : this.cutY, this.cutBounds().lo, this.cutBounds().hi);
    this.reset3D(true);
    this.hoverMark = null; this.selMark = null; this._drawnFeats = []; this._drawnMarks = [];
    this.layout();
    this.say('已切到 3D 实景：按种子真实生成方块与原版贴图，可点击方块 / 拖动 Y 切层看洞穴');
  }
  enter2DFrom3D(auto) {
    this.mode = '2d';
    if (!auto) { const s = this.game.settings || (this.game.settings = {}); s.seedMap3d = false; this.saveSettings(); }
    this.bpp2 = smClamp(this.R.w / 420, SM_MIN_BPP, SM_MAX_BPP);
    this.auto3dPaused = !auto; // 缩远自动回 2D 时保留自动 3D；手动切回 2D 则等缩远后再恢复
    this.reset3D(true);
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
    this.layout();
    this.say('已缩远到 2D 种子图（继续放大到约 260 格宽会回到 3D 实景）');
  }
  maybeAuto3D() {
    if (this.mode !== '2d' || !room3DAllowed(this.game)) return;
    if (this.bpp2 > 1.4) { this.auto3dPaused = false; return; }
    if (!this.auto3d || this.auto3dPaused) return;
    if (this.R.w * this.bpp2 <= 260) this.enter3DFrom2D(true);
  }
  // ---- 状态切换 ----
  promptSeed() {
    const u = this.game.ui, w = u.w;
    const bw = Math.min(170, w - 8), x = Math.max(4, Math.floor(w / 2 - bw / 2));
    this.seedDraft = this.seed;
    u.showInput(x, 5, bw, 12, this.seed, (v) => this.applySeed(v != null ? v : this.seedDraft), { onInput: (v) => { this.seedDraft = v; }, onEsc: () => { u.hideInput(); }, max: 32 });
  }
  applySeed(v) {
    this.game.ui.hideInput();
    const raw = String(v == null ? '' : v).trim();
    this.seed = raw || '0';
    const s = this.game.settings || (this.game.settings = {});
    s.seedMapSeed = this.seed; this.saveSettings();
    this.seedNum = parseSeed(this.seed);
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } this.pool = null; this.poolSeed = ''; }
    this.grid = null; this.gkey = ''; this.lastKey = ''; this.inflight = false;
    this.tiles = new Map(); this.tileNeed = []; this.tileBusy = 0;
    this.featCells = new Map(); this.featNeed = []; this.featBusy = 0;
    this.slimeCache = new Map(); this.spawnPos = null; this.spawnAsked = false;
    this.markers = []; this.selMark = null; this.hoverMark = null; this._drawnFeats = []; this._drawnMarks = [];
    this.locPanel = null; this.locResult = null; this.endLoc = null; this.endCellCache = new Map();
    this.reset3D();
    this.say('种子已设为 ' + this.seed + '（' + this.seedNum + '）');
  }
  cycleDim() {
    const list = SM_DIMS.slice();
    try { if (typeof DataPacks !== 'undefined' && DataPacks.dimensions) for (const k in DataPacks.dimensions) if (!list.includes(k)) list.push(k); } catch (e) { }
    this.dim = list[(list.indexOf(this.dim) + 1) % list.length];
    const s = this.game.settings || (this.game.settings = {}); s.seedMapDim = this.dim; this.saveSettings();
    this.markers = []; this.locIdx = 0; this.locPanel = null; this.locResult = null; this.endLoc = null; this.endCellCache = new Map();
    this.lastKey = ''; this.tiles = new Map(); this.tileNeed = []; this.tileBusy = 0;
    this.featCells = new Map(); this.featNeed = []; this.featBusy = 0; this.slimeCache = new Map();
    this.spawnPos = null; this.spawnAsked = false;
    this.cutY = this.defaultCutY();
    this.reset3D(true);
    this.featNeed = []; this.hoverMark = null; this.selMark = null; this._drawnFeats = []; this._drawnMarks = [];
    this.layout();
    this.say('已切换到' + SM_DIM_CN[this.dim] + (this.dim === 'overworld' ? ' · 群系层 Y=' + this.biomeY : ''));
  }
  toggleMode() {
    if (this.mode === '2d') {
      if (!room3DAllowed(this.game)) { this.say('房主已关闭 3D 地图'); return; }
      this.enter3DFrom2D(false); return;
    }
    this.enter2DFrom3D(false);
  }
  zoomBy(f) {
    if (this.mode === '2d') {
      const bpp0 = this.bpp2;
      this.bpp2 = smClamp(bpp0 / f, SM_MIN_BPP, SM_MAX_BPP);
      this.maybeAuto3D();
      return;
    }
    const min = this.min3dPpb(), max = 16;
    let np = this.ppb * f;
    if (np < min && f < 1 && min >= Math.max(0.6, this.R.w / 320) - 1e-6) { this.enter2DFrom3D(true); return; }
    this.ppb = Math.max(min, Math.min(max, np));
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  zoomAt(mx, my, f) {
    const R = this.R, v = this._view2;
    if (!v) { this.zoomBy(f); return; }
    const wx = v.left + (mx - R.x) * v.bpp, wz = v.top + (my - R.y) * v.bpp;
    const bpp = smClamp(v.bpp / f, SM_MIN_BPP, SM_MAX_BPP);
    const nleft = wx - (mx - R.x) * bpp, ntop = wz - (my - R.y) * bpp;
    this.bpp2 = bpp;
    this.view.cx = nleft + (R.w / 2) * bpp; this.view.cz = ntop + (R.h / 2) * bpp;
    this.maybeAuto3D();
  }
  recenter() {
    const g = this.game, p = g.player;
    if (g.state === 'play' && p && p.pos) {
      if (this.mode === '3d') this.dim = g.dim || 'overworld';
      this.view.cx = Math.floor(p.pos[0]); this.view.cz = Math.floor(p.pos[2]);
      this.reset3D(true);
      this.say('已回到玩家位置');
    } else if (this.spawnPos) {
      this.view.cx = Math.round(this.spawnPos.x); this.view.cz = Math.round(this.spawnPos.z);
      this.say('已回到世界出生点');
    } else {
      const wm = g.worldMeta; this.view.cx = wm && wm.spawn ? Math.floor(wm.spawn[0] || 0) : 0; this.view.cz = wm && wm.spawn ? Math.floor(wm.spawn[2] || 0) : 0;
      this.say('已回到出生点');
    }
    this.userMoved = false;
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  locList() { return SM_LOCATE[this.dim] || []; }
  locLabel() { const l = this.locList(), e = l[this.locIdx % Math.max(1, l.length)]; return e ? e[1] : '结构'; }
  openLocPanel() {
    this.ensurePool();
    this.locPanel = { scroll: 0, drag: null };
    this.say('选择要定位的结构（也可点“坐标…”直接输入 X Y Z 或 X,Z）');
    this.lastKey = '';
  }
  locPanelLayout(ui) {
    const w = ui.w, h = ui.h;
    const P = { x: 3, y: 3, w: Math.max(60, w - 6), h: Math.max(40, h - 6) };
    const headH = 17, footH = 12;
    const cols = P.w >= 300 ? 3 : (P.w >= 190 ? 2 : 1);
    const gap = 2;
    const iw = Math.floor((P.w - 4 - (cols - 1) * gap) / cols), ih = 20;
    const items = this.locList(), rows = Math.ceil(items.length / cols);
    const listTop = P.y + headH + 1, listBottom = P.y + P.h - footH - 1;
    const contentH = rows * (ih + 1);
    const maxScroll = Math.max(0, contentH - (listBottom - listTop));
    const sc = smClamp(this.locPanel ? this.locPanel.scroll || 0 : 0, 0, maxScroll);
    if (this.locPanel) this.locPanel.scroll = sc;
    const rects = [];
    for (let i = 0; i < items.length; i++) {
      const r = Math.floor(i / cols), col = i % cols;
      const x = P.x + 2 + col * (iw + gap), y = listTop + r * (ih + 1) - sc;
      if (y + ih < listTop || y > listBottom) continue;
      rects.push({ i, key: items[i][0], cn: items[i][1], x, y, w: iw, h: ih });
    }
    const btnClose = { x: P.x + P.w - 19, y: P.y + 2, w: 17, h: 13 };
    const btnCoord = { x: btnClose.x - 2 - 48, y: P.y + 2, w: 48, h: 13 };
    return { P, listTop, listBottom, cols, iw, ih, rects, btnCoord, btnClose, maxScroll, sc, headH, footY: P.y + P.h - footH + 2 };
  }
  drawLocPanel(ui) {
    const c = ui.ctx, L = this.locPanelLayout(ui), P = L.P, mx = ui.mouse.x, my = ui.mouse.y;
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, 0, ui.w, ui.h);
    c.fillStyle = '#0a111d'; c.fillRect(P.x, P.y, P.w, P.h);
    c.fillStyle = '#111d2e'; c.fillRect(P.x + 1, P.y + 1, P.w - 2, 16);
    c.strokeStyle = '#7FA2C8'; c.lineWidth = 1; c.strokeRect(P.x + 0.5, P.y + 0.5, P.w - 1, P.h - 1);
    Font.draw(c, fitText('定位 · ' + SM_DIM_CN[this.dim] + ' · 种子 ' + this.seed, L.btnCoord.x - P.x - 10), P.x + 5, P.y + 4, '#FFFF80', false);
    const btn = (r, label, hot) => {
      c.fillStyle = hot ? '#395a80' : '#142033'; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = hot ? '#FFE27A' : 'rgba(150,175,210,0.65)'; c.lineWidth = 1; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      Font.center(c, label, r.x + r.w / 2, r.y + 3, '#E8F0FF', false);
    };
    btn(L.btnCoord, '坐标…', mx >= L.btnCoord.x && mx < L.btnCoord.x + L.btnCoord.w && my >= L.btnCoord.y && my < L.btnCoord.y + L.btnCoord.h);
    btn(L.btnClose, '×', mx >= L.btnClose.x && mx < L.btnClose.x + L.btnClose.w && my >= L.btnClose.y && my < L.btnClose.y + L.btnClose.h);
    c.save(); c.beginPath(); c.rect(P.x + 1, L.listTop - 1, P.w - 2, L.listBottom - L.listTop + 2); c.clip();
    for (const r of L.rects) {
      const hot = mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h && my >= L.listTop && my < L.listBottom;
      c.fillStyle = hot ? 'rgba(58,88,124,0.96)' : 'rgba(20,31,47,0.9)'; c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = hot ? '#FFE27A' : 'rgba(120,145,180,0.4)'; c.lineWidth = 1; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      c.imageSmoothingEnabled = false;
      try { c.drawImage(smFeatIcon(smLocIcon(r.key)), r.x + 1, r.y + 1); } catch (e) { }
      Font.draw(c, fitText(r.cn, r.w - 24), r.x + 23, r.y + 6, '#E8F0FF', false);
    }
    c.restore();
    if (L.maxScroll > 0) {
      const span = L.listBottom - L.listTop;
      const sh = Math.max(8, span * (span / (span + L.maxScroll)));
      const sy = L.listTop + (L.sc / L.maxScroll) * (span - sh);
      c.fillStyle = 'rgba(140,170,210,0.55)'; c.fillRect(P.x + P.w - 3, sy, 2, sh);
    }
    Font.draw(c, fitText('点结构→查找最近并飞过去；坐标… 支持粘贴 X Y Z / X,Z', P.w - 8), P.x + 4, L.footY, '#9FB4CC', false);
  }
  locPanelDown(ui, mx, my, button) {
    if (!this.locPanel) return;
    const L = this.locPanelLayout(ui), P = L.P;
    if (mx >= L.btnClose.x && mx < L.btnClose.x + L.btnClose.w && my >= L.btnClose.y && my < L.btnClose.y + L.btnClose.h) { this.locPanel = null; return; }
    if (mx >= L.btnCoord.x && mx < L.btnCoord.x + L.btnCoord.w && my >= L.btnCoord.y && my < L.btnCoord.y + L.btnCoord.h) { this.locPanel = null; this.promptCoord(); return; }
    for (const r of L.rects) {
      if (my >= L.listTop && my < L.listBottom && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) {
        Sound.init && Sound.click && Sound.click();
        this.locPanel = null; this.locateNearest(r.key, r.cn); return;
      }
    }
    if (mx < P.x || mx >= P.x + P.w || my < P.y || my >= P.y + P.h) { this.locPanel = null; return; }
    if (L.maxScroll > 0) this.locPanel.drag = { y: my, scroll: L.sc };
  }
  locPanelMove(ui, mx, my) {
    const lp = this.locPanel; if (!lp || !lp.drag) return;
    const L = this.locPanelLayout(ui);
    lp.scroll = smClamp(lp.drag.scroll - (my - lp.drag.y), 0, L.maxScroll);
  }
  locateSlime(cx, cz) {
    const pcx = Math.floor(cx / 16), pcz = Math.floor(cz / 16);
    let best = null, bd = Infinity, bestRing = -1;
    for (let r = 0; r <= 48; r++) {
      for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
        if (r && Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        if (smIsSlimeChunk(this.seedNum, pcx + dx, pcz + dz)) {
          const x = (pcx + dx) * 16 + 8, z = (pcz + dz) * 16 + 8, d = Math.hypot(x - cx, z - cz);
          if (d < bd) { bd = d; best = { x, z }; bestRing = r; }
        }
      }
      if (best && r >= bestRing + 2) break;
    }
    return best ? { x: best.x, z: best.z, d: bd, detail: '史莱姆区块（区块中心）' } : null;
  }
  strongholdList() {
    const out = [];
    try {
      const r = RNG(hashStr('strongholds' + seed32(String(this.seedNum)))), a0 = r() * Math.PI * 2;
      for (let i = 0; i < 3; i++) {
        const a = a0 + i * Math.PI * 2 / 3 + (r() - 0.5) * 0.5, d = 640 + r() * 420;
        r.int(10);
        out.push({ x: Math.floor(Math.cos(a) * d / 16) * 16 + 8, z: Math.floor(Math.sin(a) * d / 16) * 16 + 8 });
      }
    } catch (e) { }
    return out;
  }
  locateStronghold(cx, cz) {
    let best = null, bd = Infinity;
    for (const s of this.strongholdList()) {
      const dd = Math.hypot(s.x - cx, s.z - cz);
      if (dd < bd) { bd = dd; best = { x: s.x, z: s.z, d: dd, detail: '要塞（该世界 3 座环形要塞之一）' }; }
    }
    return best;
  }
  locateSpawn(cx, cz) {
    const go = (x, z) => { this.finishLocate('spawn', '世界出生点', { x: Math.round(x), z: Math.round(z), d: Math.hypot(x - cx, z - cz) }, cx, cz); };
    if (this.spawnPos) { go(this.spawnPos.x, this.spawnPos.z); return; }
    this.ensurePool();
    if (!this.pool) { this.say('生成器不可用，无法获取出生点'); return; }
    if (this.locBusy) return;
    this.locBusy = true; this.say('正在获取世界出生点…');
    try {
      this.pool.request({ type: 'spawn' }, (m) => {
        this.locBusy = false;
        if (this.closed) return;
        if (m && m.type === 'spawn' && Number.isFinite(+m.x) && Number.isFinite(+m.z)) {
          const p = { x: Math.round(+m.x), z: Math.round(+m.z) }; this.spawnPos = p; go(p.x, p.z);
        } else this.say('获取世界出生点失败');
      });
    } catch (e) { this.locBusy = false; this.say('定位失败：' + (e && e.message || e)); }
  }
  endLocWorld() {
    if (this.endLoc && this.endLoc.seed === this.seedNum) return this.endLoc.w;
    try {
      const w = new World(seed32(String(this.seedNum)), 'end');
      w.minY = 0; w.hasSky = false;
      this.endLoc = { seed: this.seedNum, w }; this.endCellCache = new Map();
      return w;
    } catch (e) { this.say('末地定位初始化失败：' + (e && e.message || e)); return null; }
  }
  endCityCell(gx, gz) {
    const key = gx + ',' + gz;
    if (this.endCellCache.has(key)) return this.endCellCache.get(key);
    const w = this.endLocWorld(); let out = null;
    if (w) {
      const SP = 16, SEP = 9;
      let h = (w.seed | 0) ^ (gx * 374761393) ^ (gz * 668265263);
      h = (h ^ (h >>> 13)) * 1274126177; h = (h ^ (h >>> 16)) | 0;
      let a = h | 0;
      const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      const px = gx * SP + Math.floor(f() * (SP - SEP)), pz = gz * SP + Math.floor(f() * (SP - SEP));
      const bx = px * 16 + 7, bz = pz * 16 + 7;
      if (Math.hypot(bx, bz) >= 1024) {
        const an = w.endCityAnchor(px, pz);
        if (an) {
          out = { anchor: { x: an.x, y: an.y, z: an.z }, ship: null, pieces: 0 };
          try {
            const plan = w.endCityPlan(px, pz, an);
            out.pieces = plan.length;
            const sp = plan.find((p) => p.n === 'ship');
            if (sp && sp.bx) {
              const bb = sp.bx;
              out.ship = { x: Math.round((bb[0] + bb[3]) / 2), y: Math.round((bb[1] + bb[4]) / 2), z: Math.round((bb[2] + bb[5]) / 2), baseY: sp.y, bx: bb };
            }
          } catch (e) { }
        }
      }
    }
    this.endCellCache.set(key, out);
    return out;
  }
  findEndNearest(cx, cz, wantShip) {
    const w = this.endLocWorld(); if (!w) return null;
    const gx0 = Math.floor(Math.floor(cx / 16) / 16), gz0 = Math.floor(Math.floor(cz / 16) / 16);
    let best = null, bd = Infinity, bestRing = -1;
    for (let r = 0; r <= 18; r++) {
      for (let gz = gz0 - r; gz <= gz0 + r; gz++) for (let gx = gx0 - r; gx <= gx0 + r; gx++) {
        if (r && Math.abs(gx - gx0) !== r && Math.abs(gz - gz0) !== r) continue;
        const c = this.endCityCell(gx, gz); if (!c) continue;
        if (wantShip && !c.ship) continue;
        const tx = wantShip ? c.ship.x : c.anchor.x, tz = wantShip ? c.ship.z : c.anchor.z;
        const d = Math.hypot(tx - cx, tz - cz);
        if (d < bd) { bd = d; best = c; bestRing = r; }
      }
      if (best && r >= bestRing + 2) break;
    }
    return best ? { city: best, d: bd } : null;
  }
  locateEndCity(cx, cz) {
    const res = this.findEndNearest(cx, cz, false); if (!res) return null;
    const c = res.city, a = c.anchor;
    let detail = '该末地城没有生成末地船', extraMarkers = null;
    if (c.ship) {
      detail = '含末地船：X=' + c.ship.x + ' Y=' + c.ship.y + ' Z=' + c.ship.z;
      extraMarkers = [{ x: c.ship.x, z: c.ship.z, y: c.ship.y, name: '末地船', key: 'end_ship', col: '#D7A8FF', detail: '所属末地城 X=' + a.x + ' Z=' + a.z }];
    }
    return { x: a.x, y: a.y, z: a.z, d: res.d, detail, extraMarkers };
  }
  locateEndShip(cx, cz) {
    const res = this.findEndNearest(cx, cz, true); if (!res) return null;
    const c = res.city, s = c.ship, a = c.anchor;
    return { x: s.x, y: s.y, z: s.z, d: res.d, detail: '所属末地城：X=' + a.x + ' Y=' + a.y + ' Z=' + a.z };
  }
  finishLocate(key, cn, r, fromX, fromZ) {
    const col = SM_MARK_COLORS[this.markers.length % SM_MARK_COLORS.length];
    const showY = (key === 'end_city' || key === 'end_ship' || key === 'pos') && r.y != null && Number.isFinite(+r.y);
    const mk = { x: Math.round(r.x), z: Math.round(r.z), y: showY ? Math.round(r.y) : null, name: cn, key, col, detail: r.detail || '' };
    this.markers.push(mk);
    if (r.extraMarkers && r.extraMarkers.length) for (const em of r.extraMarkers) {
      const ec = SM_MARK_COLORS[this.markers.length % SM_MARK_COLORS.length];
      this.markers.push({ x: Math.round(em.x), z: Math.round(em.z), y: em.y != null ? Math.round(em.y) : null, name: em.name, key: em.key, col: em.col || ec, detail: em.detail || '' });
    }
    if (this.markers.length > 36) this.markers.splice(0, this.markers.length - 36);
    this.jumpTo(mk.x, mk.z);
    this.selMark = { kind: 'loc', label: cn, x: mk.x, z: mk.z };
    this.locResult = { key, cn, x: mk.x, y: mk.y, z: mk.z, detail: mk.detail, at: performance.now() };
    const dist = r.d != null ? r.d : Math.hypot(mk.x - fromX, mk.z - fromZ);
    let msg = '已定位' + cn + '：X=' + mk.x + (mk.y != null ? ' Y=' + mk.y : '') + ' Z=' + mk.z + (isFinite(dist) ? '（距离 ' + Math.round(dist) + ' 格）' : '');
    if (mk.detail) msg += ' · ' + mk.detail;
    this.say(msg);
  }
  locateNearest(key, cn) {
    if (!key) return;
    const cx = Math.round(this.view.cx), cz = Math.round(this.view.cz);
    if (key === 'spawn') { this.locateSpawn(cx, cz); return; }
    if (key === 'stronghold') {
      const r = this.locateStronghold(cx, cz);
      if (r) this.finishLocate(key, cn, r, cx, cz); else this.say('找不到要塞');
      return;
    }
    if (key === 'slime_chunk') {
      const r = this.locateSlime(cx, cz);
      if (r) this.finishLocate(key, cn, r, cx, cz); else this.say('附近找不到史莱姆区块');
      return;
    }
    if (this.dim === 'end') {
      if (this.locBusy) return;
      this.locBusy = true; this.say('正在找最近的' + cn + '…');
      let r = null, err = '';
      try { r = key === 'end_ship' ? this.locateEndShip(cx, cz) : this.locateEndCity(cx, cz); }
      catch (e) { err = String(e && e.message || e); }
      this.locBusy = false;
      if (this.closed) return;
      if (r) this.finishLocate(key, cn, r, cx, cz);
      else this.say(err ? '定位失败：' + err : '附近找不到' + cn + '（可以把地图移到外岛再试）');
      return;
    }
    if (this.locBusy) return;
    this.ensurePool(); if (!this.pool) return;
    this.locBusy = true; this.say('正在找最近的' + cn + '…');
    const done = (m) => {
      this.locBusy = false;
      if (this.closed) return;
      if (m && m.type === 'locate' && m.r) this.finishLocate(key, cn, m.r, cx, cz);
      else if (m && m.type === 'error') this.say('定位失败：' + String(m.message || '').split('\n')[0]);
      else this.say('附近找不到' + cn);
    };
    try { this.pool.request({ type: 'locate', name: key, cx: Math.floor(cx) >> 4, cz: Math.floor(cz) >> 4, dim: this.dim, fixedBiome: this.seedFixedBiome() || undefined }, done); }
    catch (e) { this.locBusy = false; this.say('定位失败：' + (e && e.message || e)); }
  }
  ensurePool() {
    const seed = String(this.seedNum), biome = this.seedFixedBiome();
    const pk = seed + '|' + biome;
    if (this.pool && this.poolSeed === pk) return;
    if (this.pool) { try { this.pool.terminate(); } catch (e) { } }
    this.poolSeed = pk;
    try { this.pool = new GenPool(seed, biome); }
    catch (e) { this.pool = null; this.say('生成器不可用：' + (e && e.message || e)); return; }
    // 取世界出生点（只主世界）
    try {
      if (this.dim === 'overworld') this.pool.request({ type: 'spawn' }, (m) => {
        if (this.closed || !m || m.type !== 'spawn') return;
        if (Number.isFinite(+m.x) && Number.isFinite(+m.z)) {
          this.spawnPos = { x: Math.round(+m.x), z: Math.round(+m.z) };
          if (this.game.state !== 'play' && !this.userMoved && !this.markers.length) {
            this.view.cx = this.spawnPos.x; this.view.cz = this.spawnPos.z;
          }
        }
      });
    } catch (e) { }
  }
  // ---- Y 切层 / 回正北 / 选方块存路径点 ----
  setCutY(v) {
    const b = this.cutBounds();
    v = Math.round(smClamp(+v || 0, b.lo, b.hi));
    if (v === this.cutY) return;
    this.cutY = v;
    if (this.live3d && this.live3d.invalidateCut) this.live3d.invalidateCut();
    this.lastKey = '';
    this.say('3D 切层 Y=' + v + '（只显示该高度及以下方块' + (v < b.hi ? '，正在切开地形露出洞穴' : '') + '）');
  }
  promptCutY() {
    const u = this.game.ui, w = u.w, bw = Math.min(150, w - 8), x = Math.max(4, Math.floor(w / 2 - bw / 2));
    const b = this.cutBounds();
    this.cutDraft = String(this.cutY);
    u.showInput(x, 5, bw, 12, this.cutDraft, () => {
      u.hideInput();
      const v = parseFloat(String(this.cutDraft || '').replace(/[^\d.+-]/g, ''));
      if (isFinite(v)) this.setCutY(v); else this.say('请输入 Y 高度（' + b.lo + ' ~ ' + b.hi + '）');
    }, { onInput: (v) => { this.cutDraft = v; }, onEsc: () => u.hideInput(), max: 8 });
  }
  north() {
    this.yaw3 = 0; this.s3dDirty = true; this.s3dKey = '';
    this.say('已回正北（罗盘朝上）');
  }
  setCutFromMouse(R, my) {
    const S = this.cutSliderRect(R), b = this.cutBounds();
    const t = smClamp((my - S.y) / Math.max(1, S.h), 0, 1);
    this.setCutY(Math.round(b.hi - t * (b.hi - b.lo)));
  }
  cutSliderRect(R) {
    const top = R.y + 36, bot = R.y + R.h - 30;
    return { x: R.x + R.w - 17, y: top, w: 12, h: Math.max(30, bot - top) };
  }
  cutLabelRect(R) {
    const S = this.cutSliderRect(R);
    return { x: Math.round(R.x + R.w - 38), y: R.y + R.h - 26, w: 34, h: 12 };
  }
  compassAt(mx, my, R) {
    const cx = R.x + R.w - 19, cy = R.y + 19;
    return Math.hypot(mx - cx, my - cy) <= 15;
  }
  blockBtnAt(mx, my) { const b = this.blockBtn; return !!(b && mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h); }
  blockCpyBtnAt(mx, my) { const b = this.blockCpyBtn; return !!(b && mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h); }
  copyBlockSel() {
    const b = this.blockSel; if (!b) return;
    const w = this.currentWorld3D ? this.currentWorld3D() : null;
    const wy = b.iy !== undefined ? b.iy + ((w && w.minY) || 0) : b.y;
    this.copyTextSay(Math.round(b.x) + ' ' + Math.round(wy) + ' ' + Math.round(b.z), '[' + (b.name || '方块') + ']');
  }
  saveBlockSelWaypoint() {
    const b = this.blockSel; if (!b) return;
    const w = this.currentWorld3D ? this.currentWorld3D() : null;
    const wy = b.iy !== undefined ? b.iy + ((w && w.minY) || 0) : b.y;
    this.addWaypoint(b.x, b.z, (b.name || '方块') + ' Y' + wy);
  }
  currentWorld3D() {
    if (this.seedStream && this.seedStream.world) return this.seedStream.world;
    return this.game && this.game.world;
  }
  // ---- 3D 远景 LOD：按种子批量取 prelim 高度 + 群系，拼一块覆盖大视野的粗粒度真实贴图地形 ----
  farDesired(R, stream) {
    if (!stream || stream.dead) return null;
    if (this.dim !== 'overworld' && this.dim !== 'end') return null;
    const ppb = Math.max(0.04, this.ppb), touch = this.touchUI();
    const rad = this.dim === 'end' ? (touch ? 4 : 5) : (touch ? 5 : 6);
    const exactR = rad * 16;
    const halfDiag = Math.hypot(R.w / 2, R.h / 2) / Math.max(0.05, ppb);
    if (halfDiag <= exactR * 1.02) return null;
    const viewW = R.w / ppb, viewH = R.h / ppb, pad = 1.16;
    const maxCols = touch ? 76 : 104;
    let step = 64;
    for (const st of [4, 6, 8, 12, 16, 24, 32, 48, 64]) {
      if (viewW * pad / st <= maxCols && viewH * pad / st <= maxCols * 0.72) { step = st; break; }
    }
    const cols = Math.max(3, Math.min(120, Math.ceil(viewW * pad / step) + 1));
    const rows = Math.max(3, Math.min(90, Math.ceil(viewH * pad / step) + 1));
    const x0 = Math.round((this.view.cx - (cols - 1) * step / 2) / step) * step;
    const z0 = Math.round((this.view.cz - (rows - 1) * step / 2) / step) * step;
    const pcx = Math.floor(this.view.cx) >> 4, pcz = Math.floor(this.view.cz) >> 4;
    const ex = pcx * 16 + 8, ez = pcz * 16 + 8;
    const skipR = Math.max(32, exactR - 16);
    const w = this.currentWorld3D();
    const minY = (w && w.minY != null) ? w.minY : (this.dim === 'overworld' ? -64 : 0);
    return {
      key: [this.seedNum, this.dim, step, x0, z0, cols, rows, ex, ez, skipR].join('|'),
      dim: this.dim, step, cols, rows, x0, z0, skipX: ex, skipZ: ez, skipR, minY, seed: this.seedNum
    };
  }
  startFarRequest(d) {
    this.ensurePool(); if (!this.pool) return;
    const cols = d.cols, rows = d.rows;
    const nw = Math.max(1, (this.pool.workers && this.pool.workers.length) || 1);
    const sxN = nw >= 2 ? 2 : 1, szN = (nw >= 4 || (nw >= 2 && cols < 60)) ? 2 : 1;
    const parts = [];
    for (let sz = 0; sz < szN; sz++) for (let sx = 0; sx < sxN; sx++) {
      const c0 = Math.floor(sx * cols / sxN), c1 = Math.floor((sx + 1) * cols / sxN);
      const r0 = Math.floor(sz * rows / szN), r1 = Math.floor((sz + 1) * rows / szN);
      if (c1 > c0 && r1 > r0) parts.push({ c0, r0, cc: c1 - c0, rr: r1 - r0 });
    }
    const req = { key: d.key, meta: d, cols, rows, parts, done: 0, all: parts.length, H: new Int16Array(cols * rows), B: new Uint8Array(cols * rows), dead: false };
    this.farReq = req; this.lastFarReqAt = performance.now();
    parts.forEach((p, pi) => {
      const q = { type: 'seedmap', cols: p.cc, rows: p.rr, step: d.step, x0: d.x0 + p.c0 * d.step, z0: d.z0 + p.r0 * d.step, dim: d.dim, heights: true, raw: true, fixedBiome: this.seedFixedBiome() || undefined };
      try { this.pool.request(q, (m) => this.onFarPart(req, pi, p, m)); }
      catch (e) { this.onFarPart(req, pi, p, null); }
    });
  }
  onFarPart(req, pi, p, m) {
    if (!req || req.dead || this.farReq !== req) return;
    if (!m || m.type !== 'seedmap' || !m.biomes || m.cols !== p.cc || m.rows !== p.rr) {
      req.dead = true; this.farReq = null; this.lastFarReqAt = performance.now() + 1200;
      return;
    }
    if (req.done & (1 << pi)) return;
    req.done |= (1 << pi);
    const cols = req.cols, rows = req.rows, mb = m.biomes, mh = m.heights;
    for (let r = 0; r < p.rr; r++) {
      const gr = p.r0 + r; if (gr >= rows) break;
      const ro = gr * cols + p.c0, mo = r * p.cc;
      for (let c = 0; c < p.cc; c++) {
        const gc = p.c0 + c; if (gc >= cols) break;
        req.B[ro + c] = mb[mo + c];
        if (mh) req.H[ro + c] = mh[mo + c];
      }
    }
    let got = 0; for (let i = 0; i < req.all; i++) if (req.done & (1 << i)) got++;
    if (got < req.all) return;
    req.dead = true; this.farReq = null;
    if (this.closed) return;
    if (this.farWantedKey === req.key && this.live3d) {
      const meta = Object.assign({}, req.meta, { heights: req.H, biomes: req.B });
      try { this.live3d.setFar(meta); this.farBuiltKey = req.key; } catch (e) { }
    }
  }
  tickFar3D(ui, stream) {
    const live = this.live3d; if (!live) return;
    if (this.directGame3D() || !this.seed3DAllowed() || this.legacyWorldMode() || (stream && stream.legacyGen) || (this.dim !== 'overworld' && this.dim !== 'end')) { live.farOn = false; return; }
    const d = this.farDesired(this.R, stream);
    this.farWantedKey = d ? d.key : '';
    if (!d) { if (live.far) live.farOn = false; return; }
    if (live.far && live.far.key === d.key) { live.farOn = true; this.farBuiltKey = d.key; return; }
    if (this.farReq) return;
    const now = performance.now();
    if (now - this.lastFarReqAt < 180) return;
    this.startFarRequest(d);
  }
  // ---- 3D 预览用的粗网格请求（仅未进入世界时的 3D 预览） ----
  desired(ui) {
    const R = this.R, is3d = true;
    const cover = 1.7;
    const blocksW = R.w / this.ppb * cover, blocksH = R.h / this.ppb * cover;
    const maxCells = this.touchUI() ? 42 : 56;
    let step = 64;
    for (const c of [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64]) { if (blocksW / c <= maxCells && blocksH / c <= maxCells) { step = c; break; } }
    const lim = 72;
    const cols = Math.max(2, Math.min(lim, Math.ceil(blocksW / step) + 2)), rows = Math.max(2, Math.min(lim, Math.ceil(blocksH / step) + 2));
    const x0 = Math.floor((this.view.cx - blocksW / 2) / step) * step, z0 = Math.floor((this.view.cz - blocksH / 2) / step) * step;
    return { type: 'seedmap', x0, z0, step, cols, rows, dim: this.dim, heights: true, fixedBiome: this.seedFixedBiome() || undefined, key: [this.seedNum, this.dim, this.seedFixedBiome(), step, x0, z0, cols, rows].join('|') };
  }
  tickRequest(ui) {
    if (this.mode === '2d') { this.pump2D(); return; }
    if (this.live3D()) return;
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
          if (key === this.lastKey) { this.grid = m; this.gkey = key; this.s3dDirty = true; }
        } else if (m && m.type === 'error') this.say('地图生成失败：' + String(m.message || '').split('\n')[0]);
      });
    } catch (e) { this.inflight = false; this.say('地图请求失败：' + (e && e.message || e)); }
  }
  // ---- SeedMapper 风格 2D：群系瓦片 + 结构格异步流水线 ----
  pump2D() {
    this.ensurePool(); if (!this.pool) return;
    const nw = (this.pool.workers && this.pool.workers.length) || 1;
    const maxT = Math.max(1, Math.min(3, nw));
    while (this.tileBusy < maxT && this.tileNeed.length) {
      const key = this.tileNeed.shift();
      const ex = this.tiles.get(key); if (ex && ex.cv) continue;
      const meta = this.tileMeta.get(key); if (!meta) continue;
      const scale = meta.scale, tx = meta.tx, tz = meta.tz, step = meta.step, sn = meta.sn, tileBlocks = SM_TS * scale;
      const x0 = Math.round(tx * tileBlocks + step / 2), z0 = Math.round(tz * tileBlocks + step / 2);
      const dim = this.dim, yy = dim === 'overworld' ? this.biomeY : 0;
      const pad = dim === 'end' ? 1 : 0;
      this.tileBusy++;
      try {
        this.pool.request({ type: 'seedmap', cols: sn + pad * 2, rows: sn + pad * 2, step, x0: x0 - pad * step, z0: z0 - pad * step, dim, y: yy, heights: false, raw: true, fixedBiome: this.seedFixedBiome() || undefined }, (m) => {
          this.tileBusy = Math.max(0, this.tileBusy - 1);
          if (this.closed) return;
          if (m && m.type === 'seedmap' && m.biomes) {
            try {
              let cv = null;
              if (dim === 'end') {
                let mw = null;
                try { if (!this._endMainW) this._endMainW = new World(this.seedNum, 'end'); mw = this._endMainW; } catch (e) { }
                cv = smEndTileCanvas(m.biomes, m.dens, m.cols, m.rows, sn, step, tx * tileBlocks, tz * tileBlocks, mw);
              }
              if (!cv) {
                cv = document.createElement('canvas'); cv.width = sn; cv.height = sn;
                const c2 = cv.getContext('2d'), img = c2.createImageData(sn, sn), u32 = new Uint32Array(img.data.buffer);
                const pal = smPalette(smBiomeNames());
                const n = sn * sn, nb = pal.length;
                for (let i = 0; i < n; i++) { let b = m.biomes[i] | 0; if (b >= nb) b = 0; u32[i] = pal[b]; }
                c2.putImageData(img, 0, 0);
              }
              this.tiles.set(key, { cv, data: m.biomes, sn, step, x0, z0, scale });
              if (this.tiles.size > 420) {
                for (const old of this.tiles.keys()) { if (old === key) continue; this.tiles.delete(old); if (this.tiles.size <= 360) break; }
              }
            } catch (e) { }
          } else if (m && m.type === 'error') this.say('群系生成失败：' + String(m.message || '').split('\n')[0]);
        });
      } catch (e) { this.tileBusy = Math.max(0, this.tileBusy - 1); this.say('地图请求失败：' + (e && e.message || e)); break; }
    }
    const scale = smScaleFor(this.bpp2);
    const maxFeat = Math.max(1, Math.min(3, nw));
    while (this.featBusy < maxFeat && this.featNeed.length) {
      const cell = this.featNeed.shift();
      if (this.featCells.has(cell.key)) continue;
      this.featBusy++;
      const key = cell.key, prefs = cell.prefixes || null;
      try {
        this.pool.request({ type: 'seedfeatures', x0: cell.x0, z0: cell.z0, x1: cell.x1, z1: cell.z1, dim: this.dim, prefixes: prefs, fixedBiome: this.seedFixedBiome() || undefined }, (m) => {
          this.featBusy = Math.max(0, this.featBusy - 1);
          if (this.closed) return;
          if (m && m.type === 'seedfeatures') {
            this.featCells.set(key, m.r || []);
            if (this.featCells.size > 260) {
              for (const k of this.featCells.keys()) { if (k === key) continue; this.featCells.delete(k); if (this.featCells.size <= 200) break; }
            }
          }
        });
      } catch (e) { this.featBusy = Math.max(0, this.featBusy - 1); }
    }
  }
  // ---- 2D 交互辅助 ----
  featOn(k) { return !this.featOff.has(k); }
  toggleFeat(k) {
    if (this.featOff.has(k)) this.featOff.delete(k); else this.featOff.add(k);
    const s = this.game.settings || (this.game.settings = {}); s.smFeatOff = [...this.featOff]; this.saveSettings();
    this.say((SM_FEATS[k] && SM_FEATS[k].cn || k) + (this.featOn(k) ? '：显示' : '：隐藏'));
  }
  addBiomeY(d) {
    this.biomeY = smClamp(this.biomeY + d, -64, 320);
    if (this.dim === 'overworld') { this.tiles = new Map(); this.tileNeed = []; this.tileBusy = 0; }
    this.say((this.dim === 'overworld' ? '群系采样高度层' : '当前 Y 层') + ' Y=' + this.biomeY + '（复制坐标会使用这个 Y，范围 -64 ~ 320）');
  }
  copyY() { const y = Math.round(Number(this.biomeY)); return isFinite(y) ? y : 64; }
  waypoints() {
    const s = this.game.settings || (this.game.settings = {});
    const all = s.smWaypoints || (s.smWaypoints = {});
    const sk = String(this.seedNum);
    const per = all[sk] || (all[sk] = {});
    return per[this.dim] || (per[this.dim] = []);
  }
  addWaypoint(x, z, name) {
    const list = this.waypoints();
    const nm = (name || '').trim().slice(0, 18) || ('路径点 ' + (list.length + 1));
    list.push({ x: Math.round(x), z: Math.round(z), name: nm });
    this.saveSettings();
    this.say('已添加路径点「' + nm + '」[' + Math.round(x) + ', ' + Math.round(z) + ']');
  }
  promptWaypoint(x, z) {
    if (x === undefined || x === null || !this._view2) { x = this.view.cx; z = this.view.cz; }
    const u = this.game.ui, w = u.w, bw = Math.min(170, w - 8), ix = Math.max(4, Math.floor(w / 2 - bw / 2));
    const list = this.waypoints(); this.wpDraft = '路径点 ' + (list.length + 1);
    this.wpPos = { x: Math.round(x), z: Math.round(z) };
    u.showInput(ix, 5, bw, 12, this.wpDraft, (v) => {
      u.hideInput();
      const p = this.wpPos || { x: this.view.cx, z: this.view.cz };
      this.addWaypoint(p.x, p.z, v != null ? v : this.wpDraft);
    }, { onInput: (v) => { this.wpDraft = v; }, onEsc: () => u.hideInput(), max: 20 });
  }
  jumpTo(x, z, opt) {
    opt = opt || {};
    this.view.cx = smClamp(+x || 0, -30000000, 30000000);
    this.view.cz = smClamp(+z || 0, -30000000, 30000000);
    this.userMoved = true; this.selMark = null; this.drag = null;
    if (this.mode === '3d') this.reset3D(true);
    this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
  }
  applyCoord(raw) {
    const txt = String(raw == null ? this.coordDraft || '' : raw).replace(/[，,;；]/g, ' ').replace(/[（）()]/g, ' ');
    const m = txt.match(/[+-]?\d+(?:\.\d+)?/g);
    if (!m || m.length < 2) return false;
    let x, y = null, z;
    if (m.length >= 3) { x = parseFloat(m[0]); y = parseFloat(m[1]); z = parseFloat(m[2]); }
    else { x = parseFloat(m[0]); z = parseFloat(m[1]); }
    if (!isFinite(x) || !isFinite(z)) return false;
    const mx = smClamp(Math.round(x), -30000000, 30000000), mz = smClamp(Math.round(z), -30000000, 30000000);
    const my = (y != null && isFinite(y)) ? Math.round(y) : null;
    this.markers = this.markers.filter((k) => k.key !== 'pos');
    this.markers.push({ x: mx, z: mz, y: my, name: '定位点', key: 'pos', col: '#6FD3FF', detail: my != null ? '指定高度 Y=' + my : '坐标定位' });
    this.jumpTo(mx, mz, { y: my });
    if (this.mode === '3d' && my != null) {
      try {
        const b = this.cutBounds();
        this.cutY = smClamp(my + 2, b.lo, b.hi);
        this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
      } catch (e) { }
    }
    this.selMark = { kind: 'loc', label: '定位点', x: mx, z: mz };
    this.say('已跳转到 X=' + mx + (my != null ? ' Y=' + my : '') + ' Z=' + mz + (this.mode === '3d' && my != null ? '（Y 切层已调到 ' + this.cutY + '）' : ''));
    return true;
  }
  promptCoord() {
    const u = this.game.ui, w = u.w, bw = Math.min(230, w - 8), ix = Math.max(4, Math.floor(w / 2 - bw / 2));
    this.coordDraft = this.mode === '2d'
      ? (Math.round(this.view.cx) + ' ' + this.copyY() + ' ' + Math.round(this.view.cz))
      : (Math.round(this.view.cx) + ',' + Math.round(this.view.cz));
    u.showInput(ix, 5, bw, 13, this.coordDraft, (v) => {
      u.hideInput();
      if (!this.applyCoord(v != null ? v : this.coordDraft)) this.say('坐标格式：X Y Z（原版坐标可直接粘贴，如 -17 68 25），或 X,Z（如 120,-340）');
    }, { onInput: (v) => { this.coordDraft = v; }, onEsc: () => u.hideInput(), max: 56, enter: 'go' });
  }
  chipLabel(ch) { return typeof ch.label === 'function' ? ch.label() : ch.label; }
  chipAt(mx, my) {
    for (const ch of this.chips) if (mx >= ch.x && mx < ch.x + ch.w && my >= ch.y && my < ch.y + ch.h) return ch;
    return null;
  }
  async copyTextSay(text, label) {
    let ok = false;
    try { if (typeof copyText === 'function') ok = await copyText(text); } catch (e) { ok = false; }
    const msg = (label ? '已复制' + label + '坐标：' : '已复制坐标：') + text;
    if (ok) {
      if (typeof closeCopySheet === 'function') closeCopySheet();
      this.say(msg);
    } else {
      this.say('自动复制被拦截，已显示坐标供长按复制：' + text);
      if (typeof showCopySheet === 'function') showCopySheet(text, label || '');
    }
    return ok;
  }
  copyViewCoord() {
    if (this.mode === '3d') {
      const x = Math.round(this.view.cx), y = Math.round(this.cutY), z = Math.round(this.view.cz);
      this.copyTextSay(x + ' ' + y + ' ' + z, '视野中心');
    } else {
      const x = Math.round(this.view.cx), z = Math.round(this.view.cz);
      this.copyTextSay(x + ' ' + this.copyY() + ' ' + z, '视野中心');
    }
  }
  markCoordText(m, fallbackY) {
    if (!m) return '';
    let y = (m.y != null && isFinite(+m.y)) ? Math.round(+m.y) : null;
    if (y == null && fallbackY != null && isFinite(+fallbackY)) y = Math.round(+fallbackY);
    return y != null ? (Math.round(m.x) + ' ' + y + ' ' + Math.round(m.z)) : (Math.round(m.x) + ', ' + Math.round(m.z));
  }
  copyHoverOrView() {
    if (this.mode === '2d' && this.hoverMark) {
      const m = this.hoverMark;
      this.copyTextSay(this.markCoordText(m, this.copyY()), m.label ? '[' + m.label + ']' : '');
      return;
    }
    if (this.mode === '2d' && this.hover2) {
      const x = Math.floor(this.hover2.wx), z = Math.floor(this.hover2.wz);
      this.copyTextSay(x + ' ' + this.copyY() + ' ' + z, '光标处');
      return;
    }
    if (this.mode === '3d' && this.hoverBlock) {
      const w = this.currentWorld3D(), oy = (w && w.minY) || 0;
      const x = Math.round(this.hoverBlock.x), y = Math.round(this.hoverBlock.y + oy), z = Math.round(this.hoverBlock.z);
      this.copyTextSay(x + ' ' + y + ' ' + z, '光标方块');
      return;
    }
    this.copyViewCoord();
  }
  onChip(id) {
    if (id === 'coord') this.promptCoord();
    else if (id === 'copy') this.copyHoverOrView();
    else if (id === 'mark') this.promptWaypoint(this.view.cx, this.view.cz);
    else if (id === 'ym') this.addBiomeY(-16);
    else if (id === 'yp') this.addBiomeY(16);
    else if (id === 'rotl') { this.yaw3 -= 0.32; this.s3dDirty = true; this.s3dKey = ''; }
    else if (id === 'rotr') { this.yaw3 += 0.32; this.s3dDirty = true; this.s3dKey = ''; }
    else if (id === 'cut') this.promptCutY();
    else if (id === 'tilt') { this.tilt3 = this.tilt3 > 1.05 ? 0.62 : 1.22; this.s3dDirty = true; this.s3dKey = ''; }
    else if (id === 'setup') {
      // 融合进「地图模组」：在种子地图里直接进小地图 / 世界地图 / 种子地图的统一设置，回来时接着现在的种子和视野
      const g = this.game;
      g._smResume = { seed: this.seed, dim: this.dim, mode: this.mode, cx: this.view.cx, cz: this.view.cz, bpp2: this.bpp2, yaw3: this.yaw3, tilt3: this.tilt3, cutY: this.cutY };
      if (typeof DevMinimapScreen !== 'undefined') g.ui.open(new DevMinimapScreen(g, null));
    }
  }
  toggleAt(mx, my) {
    if (this.mode !== '2d') return null;
    for (const t of this.toggles) if (mx >= t.x && mx < t.x + t.w && my >= t.y && my < t.y + t.h) return t;
    return null;
  }
  findMarkAt(mx, my) {
    if (this.mode !== '2d') return null;
    let best = null, bd = 13;
    const scan = (arr, kind0) => { for (const m of arr) { const d = Math.hypot(mx - m.sx, my - m.sy); if (d < bd) { bd = d; best = { kind: m.kind || kind0, label: m.label, x: m.x, z: m.z, y: m.y, sx: m.sx, sy: m.sy }; } } };
    scan(this._drawnFeats || [], ''); scan(this._drawnMarks || [], '');
    return best;
  }
  // ---- 输入 ----
  inMap(mx, my) { const R = this.R; return mx >= R.x && mx < R.x + R.w && my >= R.y && my < R.y + R.h; }
  inSlider(R, mx, my) { const S = this.cutSliderRect(R); return mx >= S.x - 7 && mx <= S.x + S.w + 5 && my >= S.y - 4 && my <= S.y + S.h + 4; }
  mouseDown(ui, mx, my, button, shift) {
    if (this.locPanel && !ui.inputBox) { this.locPanelDown(ui, mx, my, button); return; }
    const R = this.R;
    const pad = this.panPadAt(mx, my);
    if (pad) { this.panBy(pad); this.userMoved = true; Sound.init && Sound.click && Sound.click(); return; }
    if (!ui.inputBox) {
      const ch = this.chipAt(mx, my);
      if (ch) { Sound.init && Sound.click && Sound.click(); this.onChip(ch.id); return; }
      if (this.mode === '3d') {
        if (this.dim === 'overworld' && this.compassAt(mx, my, R)) { Sound.init && Sound.click && Sound.click(); this.north(); return; }
        if (this.inMap(mx, my) && this.inSlider(R, mx, my)) {
          const lb = this.cutLabelRect(R);
          if (mx >= lb.x && mx <= lb.x + lb.w && my >= lb.y && my <= lb.y + lb.h) { this.promptCutY(); return; }
          if (mx >= R.x + R.w - 30) { this.cutDrag = true; this.setCutFromMouse(R, my); return; }
        }
        if (this.blockCpyBtnAt(mx, my)) { Sound.init && Sound.click && Sound.click(); this.copyBlockSel(); return; }
        if (this.blockBtnAt(mx, my)) { Sound.init && Sound.click && Sound.click(); this.saveBlockSelWaypoint(); return; }
      }
      if (this.mode === '2d') {
        const tg = this.toggleAt(mx, my);
        if (tg) { Sound.init && Sound.click && Sound.click(); this.toggleFeat(tg.key); return; }
        if (this.inMap(mx, my)) {
          if (button === 2) {
            const v = this._view2;
            if (v) { const wx = v.left + (mx - R.x) * v.bpp, wz = v.top + (my - R.y) * v.bpp; this.promptWaypoint(wx, wz); }
            return;
          }
          if (button === 0) { this.drag = { mx, my, cx: this.view.cx, cz: this.view.cz, moved: false, mode: '2d' }; return; }
        }
        super.mouseDown(ui, mx, my, button, shift);
        return;
      }
      if (this.inMap(mx, my)) {
        if (button === 0 || button === 2) {
          const pan = button === 0 && !shift;
          this.drag = { mx, my, cx: this.view.cx, cz: this.view.cz, yaw: this.yaw3, tilt: this.tilt3, pan, moved: false, mode: '3d', button };
          return;
        }
      }
    }
    super.mouseDown(ui, mx, my, button, shift);
  }
  mouseMove(ui, mx, my) {
    if (this.locPanel) { this.locPanelMove(ui, mx, my); return; }
    const d = this.drag, R = this.R;
    if (d) {
      const dx0 = mx - d.mx, dy0 = my - d.my;
      if (Math.hypot(dx0, dy0) > 3) d.moved = true;
      if (d.mode === '2d') {
        if (d.moved) { this.view.cx = d.cx - dx0 * this.bpp2; this.view.cz = d.cz - dy0 * this.bpp2; this.userMoved = true; }
      } else if (!d.pan) {
        this.yaw3 = d.yaw + dx0 * 0.008;
        this.tilt3 = Math.max(0.18, Math.min(1.3, d.tilt + dy0 * 0.004));
        this.s3dDirty = true; this.s3dKey = '';
        if (d.moved) this.userMoved = true;
      } else {
        const y = this.yaw3, cs = Math.cos(y), sn = Math.sin(y), k = 0.55 / this.ppb;
        this.view.cx = d.cx + (-dx0 * cs - dy0 * sn) * k;
        this.view.cz = d.cz + (dx0 * sn - dy0 * cs) * k;
        if (d.moved) this.userMoved = true;
        this.lastKey = ''; this.s3dDirty = true; this.s3dKey = '';
      }
      return;
    }
    super.mouseMove(ui, mx, my);
  }
  mouseUp(ui, mx, my, button) {
    if (this.locPanel) { if (this.locPanel.drag) this.locPanel.drag = null; return; }
    const d = this.drag; this.drag = null;
    const R = this.R;
    if (d && d.mode === '2d' && !d.moved && button === 0 && this.mode === '2d') {
      const hit = this.findMarkAt(mx, my);
      this.selMark = hit ? { kind: hit.kind, label: hit.label, x: hit.x, z: hit.z } : null;
      if (hit) this.copyTextSay(this.markCoordText(hit, this.copyY()), hit.label ? '[' + hit.label + ']' : '');
    } else if (d && d.mode === '3d' && !d.moved && button === 0 && this.mode === '3d' && this.inMap(mx, my) && !this.hitHud3D(mx, my)) {
      // 点击方块：返回名称/坐标，可存为路径点
      const g = this.game;
      if (this.live3d && this.live3d.lastCam && this.currentWorld3D()) {
        const w0 = this.currentWorld3D(), oy0 = (w0 && w0.minY) || 0;
        const hit = this.live3d.pickBlock(w0, mx, my, this.cutY - oy0);
        if (hit) {
          const wi = this.currentWorld3D(), oy = (wi && wi.minY) || 0;
          const wy = hit.y + oy;
          const label = (hit.name || ('方块#' + hit.id)) + ' Y' + wy;
          this.blockSel = { x: Math.round(hit.x), z: Math.round(hit.z), iy: hit.y, y: Math.round(wy), name: hit.name || '方块', key: hit.key, sx: mx, sy: my, label };
          this.hoverBlock = null;
          Sound.init && Sound.click && Sound.click();
          this.say('选中 ' + label + '  (' + Math.round(hit.x) + ', ' + wy + ', ' + Math.round(hit.z) + ')');
        } else {
          this.blockSel = null;
          this.say('这里没有可点击的方块（可能是天空或已被 Y 切层切掉）');
        }
      }
    }
    super.mouseUp && super.mouseUp(ui, mx, my, button);
  }
  hitHud3D(mx, my) {
    const R = this.R;
    if (this.chipAt(mx, my)) return true;
    if (this.dim === 'overworld' && this.compassAt(mx, my, R)) return true;
    if (this.inSlider(R, mx, my)) return true;
    { const L = this.cutLabelRect(R); if (mx >= L.x && mx <= L.x + L.w && my >= L.y && my <= L.y + L.h) return true; }
    if (this.blockBtnAt(mx, my)) return true;
    { const P = this.blockPanel; if (P && mx >= P.x && mx <= P.x + P.w && my >= P.y && my <= P.y + P.h) return true; }
    return false;
  }
  wheel(ui, dy) {
    if (!dy) return;
    if (this.locPanel) {
      const L = this.locPanelLayout(ui);
      this.locPanel.scroll = smClamp((this.locPanel.scroll || 0) + (dy < 0 ? 32 : -32), 0, L.maxScroll);
      return;
    }
    const mx = ui.mouse.x, my = ui.mouse.y;
    if (!this.inMap(mx, my)) return;
    if (this.mode === '2d') this.zoomAt(mx, my, dy < 0 ? 1.22 : 1 / 1.22);
    else this.zoomBy(dy < 0 ? 1.22 : 1 / 1.22);
  }
  key(ui, ev) {
    if (ui.inputBox) return false;
    const k = ev.key;
    if (this.locPanel) {
      if (k === 'Escape' || k === 'r' || k === 'R') { this.locPanel = null; return true; }
      if (k === 'g' || k === 'G') { this.locPanel = null; this.promptCoord(); return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { const L = this.locPanelLayout(ui); this.locPanel.scroll = smClamp((this.locPanel.scroll || 0) + 24, 0, L.maxScroll); return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { const L = this.locPanelLayout(ui); this.locPanel.scroll = smClamp((this.locPanel.scroll || 0) - 24, 0, L.maxScroll); return true; }
      return true;
    }
    if (this.mode === '3d') {
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.panBy('left'); this.userMoved = true; return true; }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.panBy('right'); this.userMoved = true; return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.panBy('up'); this.userMoved = true; return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { this.panBy('down'); this.userMoved = true; return true; }
      if (k === 'q' || k === 'Q') { this.yaw3 -= 0.18; this.s3dDirty = true; this.s3dKey = ''; return true; }
      if (k === 'e' || k === 'E') { this.yaw3 += 0.18; this.s3dDirty = true; this.s3dKey = ''; return true; }
      if (k === 'n' || k === 'N') { this.north(); return true; }
      if (k === 't' || k === 'T') { this.onChip('tilt'); return true; }
      if (k === 'g' || k === 'G') { this.promptCoord(); return true; }
      if (k === 'b' || k === 'B') { this.promptWaypoint(this.view.cx, this.view.cz); return true; }
      if (k === '[' || k === '【') { this.setCutY(this.cutY - 8); return true; }
      if (k === ']' || k === '】') { this.setCutY(this.cutY + 8); return true; }
    } else {
      const pan = 60 * this.bpp2;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.view.cx -= pan; this.userMoved = true; return true; }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.view.cx += pan; this.userMoved = true; return true; }
      if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.view.cz -= pan; this.userMoved = true; return true; }
      if (k === 'ArrowDown' || k === 's' || k === 'S') { this.view.cz += pan; this.userMoved = true; return true; }
      if (k === '[' || k === '【') { this.addBiomeY(-16); return true; }
      if (k === ']' || k === '】') { this.addBiomeY(16); return true; }
      if (k === 'g' || k === 'G') { this.promptCoord(); return true; }
      if (k === 'b' || k === 'B') { this.promptWaypoint(this.view.cx, this.view.cz); return true; }
    }
    if (k === 'k' || k === 'K') { this.copyHoverOrView(); return true; }
    if (k === '+' || k === '=') { this.zoomBy(1.25); return true; }
    if (k === '-' || k === '_') { this.zoomBy(1 / 1.25); return true; }
    if (k === 'm' || k === 'M') { this.toggleMode(); return true; }
    if (k === 'c' || k === 'C') { this.recenter(); return true; }
    if (k === 'v' || k === 'V') { this.cycleDim(); return true; }
    if (k === 'r' || k === 'R') { this.openLocPanel(); return true; }
    if (k === 'Escape' && this.onEsc) { this.onEsc(); return true; }
    return super.key ? super.key(ui, ev) : false;
  }

  // ---- 绘制 ----
  draw(ui) { super.draw(ui); if (this.locPanel) this.drawLocPanel(ui); }
  drawTip(ui, lines, sx, sy) {
    const c = ui.ctx; let w = 0;
    for (const l of lines) w = Math.max(w, Font.width(l));
    w += 10; const h = lines.length * 10 + 5;
    let x = Math.round(sx + 11); if (x + w > ui.w - 2) x = Math.round(sx - w - 11);
    x = Math.max(2, Math.min(ui.w - w - 2, x));
    let y = Math.round(sy - 10); if (y < 2) y = Math.round(sy + 12);
    y = Math.max(2, Math.min(ui.h - h - 2, y));
    c.fillStyle = 'rgba(8,12,20,0.92)'; c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(170,190,220,0.65)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    for (let i = 0; i < lines.length; i++) Font.draw(c, lines[i], x + 5, y + 4 + i * 10, i === 0 ? '#FFFF88' : '#DCE8F8', false);
  }
  markTipLines(m) {
    const lines = [m.label];
    if (m.y != null && isFinite(m.y)) lines.push('X: ' + Math.round(m.x) + '   Y: ' + Math.round(m.y) + '   Z: ' + Math.round(m.z));
    else lines.push('X: ' + Math.round(m.x) + '   Y: ' + this.copyY() + '（当前层）   Z: ' + Math.round(m.z));
    if (m.detail) for (const ln of String(m.detail).split('\n')) if (ln) lines.push(ln);
    if (m.d > 0) lines.push('距离: ' + Math.round(m.d) + ' 格');
    else {
      const g = this.game, p = g.player;
      if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) {
        lines.push('距离: ' + Math.round(Math.hypot(p.pos[0] - m.x, p.pos[2] - m.z)) + ' 格');
      }
    }
    lines.push('点击标记可直接复制坐标（悬停按 K）');
    return lines;
  }
  drawExtra(ui) {
    const g = this.game, c = ui.ctx, R = this.R;
    const is3d = this.mode === '3d';
    if (g.mapStream && g.mapStream.screen === this && (!is3d || !this.directGame3D())) g.mapStream = null;
    if (!is3d) this.tickRequest(ui);
    // 地图
    c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    if (is3d) this.draw3D(ui, R); else this.draw2D(ui, R);
    c.restore();
    c.strokeStyle = 'rgba(150,170,200,0.5)'; c.lineWidth = 1; c.strokeRect(R.x + 0.5, R.y + 0.5, R.w - 1, R.h - 1);
    const mx = ui.mouse.x, my = ui.mouse.y;
    this.hoverMark = null; this.hoverToggle = null; this.hoverChip = null; this.hover2 = null;
    this.hoverChip = this.chipAt(mx, my);
    if (!is3d) {
      this.hoverToggle = this.toggleAt(mx, my);
      if (this.inMap(mx, my) && this._view2) {
        const v = this._view2, wx = v.left + (mx - R.x) * v.bpp, wz = v.top + (my - R.y) * v.bpp;
        let biome = '';
        if (this._tileKeyBase) {
          const tx = Math.floor(wx / v.tb), tz = Math.floor(wz / v.tb);
          const t = this.tiles.get(this._tileKeyBase + '|' + tx + '|' + tz);
          if (t && t.data) {
            const col = smClamp(Math.floor((wx - t.x0) / t.step), 0, t.sn - 1), row = smClamp(Math.floor((wz - t.z0) / t.step), 0, t.sn - 1);
            const nm = ((typeof WG_DATA !== 'undefined' && WG_DATA.biome_order) || [])[t.data[row * t.sn + col]] || '';
            biome = SM_BIOME_CN[nm] || nm;
          }
        }
        this.hover2 = { wx, wz, biome };
      }
      if (!this.hoverToggle && !this.hoverChip) {
        let best = null, bd = 12;
        const scan = (arr, rev) => { for (let i = 0; i < (arr || []).length; i++) { const m = rev ? arr[arr.length - 1 - i] : arr[i]; const d = Math.hypot(mx - m.sx, my - m.sy); if (d < bd) { bd = d; best = m; } } };
        scan(this._drawnFeats, true); scan(this._drawnMarks, false);
        if (best) this.hoverMark = best;
      }
    } else if (this.hoverChip) {
      this.hoverMark = null;
    }
    // 结构开关栏（2D）
    if (!is3d && this.toggles.length) {
      for (const t of this.toggles) {
        const on = this.featOn(t.key), hot = this.hoverToggle === t;
        c.fillStyle = hot ? 'rgba(72,98,134,0.96)' : (on ? 'rgba(24,34,48,0.94)' : 'rgba(12,16,22,0.8)');
        c.fillRect(t.x, t.y, t.w, t.h);
        c.strokeStyle = hot ? '#FFE27A' : (on ? 'rgba(150,175,210,0.65)' : 'rgba(90,100,115,0.45)');
        c.lineWidth = 1; c.strokeRect(t.x + 0.5, t.y + 0.5, t.w - 1, t.h - 1);
        c.globalAlpha = on ? 1 : 0.28; c.imageSmoothingEnabled = false;
        c.drawImage(smFeatIcon(t.key), t.x, t.y);
        c.globalAlpha = 1;
      }
    }
    // 地图内左上角小按钮（2D 和 3D 都有）
    if (this.chips.length) {
      for (const ch of this.chips) {
        const hot = this.hoverChip === ch;
        c.fillStyle = hot ? 'rgba(62,88,122,0.95)' : 'rgba(8,13,22,0.80)'; c.fillRect(ch.x, ch.y, ch.w, ch.h);
        c.strokeStyle = hot ? '#FFE27A' : 'rgba(150,175,210,0.6)'; c.lineWidth = 1; c.strokeRect(ch.x + 0.5, ch.y + 0.5, ch.w - 1, ch.h - 1);
        Font.center(c, this.chipLabel(ch), ch.x + ch.w / 2, ch.y + 3, '#E8F0FF', false);
      }
    }
    // 顶栏文字
    const usingGame = is3d && (this.directGame3D() || !!(this.seedStream && this.seedStream.gameWorld));
    const title = is3d
      ? ('种子地图 · 3D 实景  ' + SM_DIM_CN[this.dim] + '  种子 ' + this.seed + (usingGame ? '  [存档实时]' : '  [种子生成]'))
      : ('种子地图  ' + this.seed + '  [2D 群系图]');
    Font.draw(c, fitText(title, ui.w - 8), 4, 4, '#FFFF80', false);
    let status = '';
    const freshNote = this.note && performance.now() - this.noteAt < 5000;
    if (freshNote) status = this.note;
    else if (is3d) {
      if (this.hoverChip) {
        const id = this.hoverChip.id;
        status = id === 'rotl' ? '向左旋转视角（Q）' : id === 'rotr' ? '向右旋转视角（E）' : id === 'cut' ? '点击输入切层高度 Y（也可拖动右侧滑条 / 按 [ ]，只显示该高度及以下方块）' : id === 'copy' ? '复制坐标（K）：复制视野中心 X Y Z；点选方块后可用面板“复制”' : '切换俯视 / 斜视视角（T）';
      } else if (this.hoverBlock) {
        const w = this.currentWorld3D(), oy = (w && w.minY) || 0;
        status = `方块: ${this.hoverBlock.name}  X ${Math.round(this.hoverBlock.x)}  Y ${this.hoverBlock.y + oy}  Z ${Math.round(this.hoverBlock.z)}  · 点击选中（复制/路径点）· K 复制`;
      } else {
        const st = !this.directGame3D() && this.seedStream && this.seedStream.lastStats;
        const prog = st && st.core > 0 && st.ready < st.core ? ` · 地形生成 ${Math.min(st.ready, st.core)}/${st.core}` : '';
        status = `${SM_DIM_CN[this.dim]} · 原版贴图真实方块 · Y 切层 ${this.cutY} · ${this.ppb.toFixed(2)} px/格${prog}`;
        if (this.dim === 'overworld') status += ' · N 回正北';
      }
    } else if (this.hoverToggle) {
      const k = this.hoverToggle.key;
      status = (SM_FEATS[k] && SM_FEATS[k].cn || k) + (this.featOn(k) ? '：显示中（点击隐藏）' : '：已隐藏（点击显示）');
    } else if (this.hoverChip) {
      const id = this.hoverChip.id;
      status = id === 'coord' ? '跳转坐标：输入 X Y Z 或 X,Z（快捷键 G）' : id === 'copy' ? '复制坐标（K）：复制鼠标所指的标记/位置坐标，无悬停时复制视野中心 X Y Z（Y 用当前层）' : id === 'mark' ? '在视野中心添加路径点；右键地图可直接标记（B）' : '当前 Y 层（-64 ~ 320，也可按 [ ]）；复制坐标会使用这个 Y';
    } else if (this.hover2) {
      const h = this.hover2;
      status = `X: ${Math.floor(h.wx)}  Y: ${this.copyY()}  Z: ${Math.floor(h.wz)}${h.biome ? '  [' + h.biome + ']' : ''}${this.hoverMark ? '  · ' + this.hoverMark.label : ''}`;
    } else {
      const bppTxt = this.bpp2 >= 10 ? this.bpp2.toFixed(0) : (this.bpp2 >= 1 ? this.bpp2.toFixed(1) : this.bpp2.toFixed(2));
      status = `${SM_DIM_CN[this.dim]} · ${bppTxt} 格/像素 · 中心 ${Math.round(this.view.cx)}, ${this.copyY()}, ${Math.round(this.view.cz)}`;
      if (this.dim === 'overworld') status += ' · 群系层 Y=' + this.biomeY;
      if (this.tileLoaded < this.tileTotal) status += ` · 群系生成中 ${this.tileLoaded}/${this.tileTotal}`;
      else if (this.featNeed && this.featNeed.length) status += ' · 结构加载中…';
    }
    Font.draw(c, fitText(status, ui.w - 8), 4, 14, freshNote ? '#A8D8FF' : ((this.hover2 || this.hoverMark || this.hoverBlock) ? '#DCE8FF' : '#9AA8B8'), false);
    // 提示框
    if (this.hoverChip) {
      const ch = this.hoverChip, id = ch.id, lines = [];
      if (!is3d) {
        if (id === 'coord') lines.push('跳转到坐标', '支持粘贴原版坐标 X Y Z（如 -17 68 25）', '也可只输 X,Z 直接跳到地图中心（G）', '3D 下填了 Y 会同步调整 Y 切层');
        else if (id === 'copy') lines.push('复制坐标（快捷键 K）', '复制鼠标所指标记/位置的 X Y Z（标记有 Y 用标记 Y，否则用当前层 Y=' + this.copyY() + '）', '没有悬停时复制视野中心 X Y Z', '点击地图上的标记同样复制带 Y 的坐标');
        else if (id === 'mark') lines.push('添加路径点', '在视野中心打点；右键地图可标记任意位置（B）');
        else lines.push('当前 Y 层 Y=' + this.biomeY, '主世界群系按该高度层采样；复制坐标使用这个 Y', '点击上/下切换 16 格，也可按 [ ]');
      } else if (id === 'coord') {
        lines.push('跳转到坐标', '支持直接粘贴原版 X Y Z 三坐标（如 -17 68 25）', '也可输 X,Z 两坐标（如 120,-340）', '3D 下填了 Y 会同步调整 Y 切层到该高度附近（G）');
      } else if (id === 'copy') {
        lines.push('复制坐标（快捷键 K）', '复制当前视野中心 X Y Z（Y 为当前切层高度）', '鼠标悬停方块时按 K 复制该方块坐标', '点击方块后，左上方块面板里也有“复制”按钮');
      } else if (id === 'cut') {
        lines.push('Y 切层 Y=' + this.cutY, '只渲染该高度及以下的方块', '降低 Y 可切开地面看到洞穴和埋藏结构', '点击输入，拖动右侧滑条，或按 [ ] 调 8 格');
      } else if (id === 'tilt') {
        lines.push('切换视角', this.tilt3 > 1.05 ? '当前俯视（点一下切斜视，T）' : '当前斜视（点一下切俯视，T）');
      } else {
        lines.push(id === 'rotl' ? '向左旋转' : '向右旋转', '每点一次转 18°（Q / E）');
      }
      if (lines.length) this.drawTip(ui, lines, ch.x + ch.w / 2, ch.y + ch.h + 6);
    }
    if (!is3d) {
      if (!this.hoverChip && this.hoverToggle) {
        const k = this.hoverToggle.key, t = this.hoverToggle;
        this.drawTip(ui, [(SM_FEATS[k] && SM_FEATS[k].cn || k), this.featOn(k) ? '点击隐藏这类标记' : '点击显示这类标记'], t.x + t.w / 2, t.y + t.h + 6);
      }
      let tip = this.hoverMark || null;
      if (!tip && this.selMark) {
        for (const m of this._drawnFeats) if (m.x === this.selMark.x && m.z === this.selMark.z && m.kind === this.selMark.kind) { tip = m; break; }
        if (!tip) for (const m of this._drawnMarks) if (m.x === this.selMark.x && m.z === this.selMark.z && m.label === this.selMark.label) { tip = m; break; }
      }
      if (tip && !this.hoverChip && !this.hoverToggle) this.drawTip(ui, this.markTipLines(tip), tip.sx, tip.sy - 4);
    } else if (this.hoverBlock && !this.hoverChip && this.inMap(mx, my) && !this.drag) {
      const w = this.currentWorld3D(), oy = (w && w.minY) || 0;
      this.drawTip(ui, [this.hoverBlock.name, `X ${Math.round(this.hoverBlock.x)}  Y ${this.hoverBlock.y + oy}  Z ${Math.round(this.hoverBlock.z)}`, '点击：选中（可复制坐标/存路径点）· K 快速复制'], mx, my - 6);
    }
  }
  draw2D(ui, R) {
    const c = ui.ctx, bpp = this.bpp2, ppb = 1 / bpp, scale = smScaleFor(bpp), tb = SM_TS * scale;
    const left = this.view.cx - (R.w / 2) * bpp, top = this.view.cz - (R.h / 2) * bpp;
    const v = { left, top, bpp, ppb, scale, tb }; this._view2 = v; this.scale = scale;
    c.fillStyle = this.dim === 'end' ? '#07050f' : '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
    const tx0 = Math.floor(left / tb), tx1 = Math.floor((left + R.w * bpp) / tb), tz0 = Math.floor(top / tb), tz1 = Math.floor((top + R.h * bpp) / tb);
    const yy = this.dim === 'overworld' ? this.biomeY : 0;
    const sn = smTileSn(scale, bpp), step = tb / sn;
    const keyBase = String(this.seedNum) + '|' + this.dim + '|' + scale + '|' + sn + '|' + yy;
    this._tileKeyBase = keyBase;
    const cTx = Math.floor(this.view.cx / tb), cTz = Math.floor(this.view.cz / tb);
    const vis = [], need = [], meta = new Map();
    for (let tz = tz0; tz <= tz1; tz++) for (let tx = tx0; tx <= tx1; tx++) {
      const key = keyBase + '|' + tx + '|' + tz;
      const x = R.x + (tx * tb - left) * ppb, y = R.y + (tz * tb - top) * ppb, size = tb * ppb;
      vis.push({ key, tx, tz, x, y, size });
      const t = this.tiles.get(key);
      if (!t || !t.cv) { need.push({ key, d: Math.abs(tx - cTx) + Math.abs(tz - cTz) }); meta.set(key, { tx, tz, scale, sn, step }); }
    }
    this.tileMeta = meta; need.sort((a, b) => a.d - b.d); this.tileNeed = need.map((n) => n.key);
    let loaded = 0; c.imageSmoothingEnabled = this.dim === 'end'; c.imageSmoothingQuality = 'high';
    for (const vt of vis) {
      const t = this.tiles.get(vt.key);
      if (t && t.cv) { c.drawImage(t.cv, Math.floor(vt.x), Math.floor(vt.y), Math.ceil(vt.size) + 1, Math.ceil(vt.size) + 1); loaded++; }
      else { c.fillStyle = this.dim === 'end' ? (((vt.tx + vt.tz) & 1) ? '#0b0817' : '#0d0a1b') : (((vt.tx + vt.tz) & 1) ? '#0e1622' : '#101a28'); c.fillRect(Math.floor(vt.x), Math.floor(vt.y), Math.ceil(vt.size) + 1, Math.ceil(vt.size) + 1); }
    }
    this.tileLoaded = loaded; this.tileTotal = vis.length;
    // 末地主岛地标：10 根黑曜石柱 + 中央返回传送门（和原版世界生成同一套柱子坐标/高度顺序）
    if (this.dim === 'end' && scale <= 4) {
      try {
        if (!this._endPillars) {
          const pr = RNG(hashStr('pillars' + this.seedNum)), hs = [];
          for (let i = 0; i < 10; i++) hs.push(76 + 3 * i);
          for (let i = 9; i > 0; i--) { const j = pr.int(i + 1); const t = hs[i]; hs[i] = hs[j]; hs[j] = t; }
          const out = [];
          for (let i = 0; i < 10; i++) { const a = 2 * Math.PI * i / 10; out.push({ x: Math.round(Math.cos(a) * 42), z: Math.round(Math.sin(a) * 42), r: 2 + (((hs[i] - 76) / 3) / 3 | 0), h: hs[i], g: ((hs[i] - 76) / 3) === 1 || ((hs[i] - 76) / 3) === 2 }); }
          this._endPillars = out;
        }
        const cx0 = R.x + (0 - left) * ppb, cy0 = R.y + (0 - top) * ppb;
        if (cx0 > R.x - 80 && cx0 < R.x + R.w + 80 && cy0 > R.y - 80 && cy0 < R.y + R.h + 80) {
          c.save();
          // 返回传送门基座
          const prx = Math.max(3.2, 4.5 * ppb * 2);
          if (prx > 1.5 && prx < 400) {
            c.fillStyle = '#cfcbb9'; c.beginPath(); c.ellipse(cx0, cy0, prx, prx * 0.86, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#17131f'; c.beginPath(); c.ellipse(cx0, cy0, prx * 0.52, prx * 0.45, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = '#9e9a8a'; c.beginPath(); c.ellipse(cx0, cy0, Math.max(1.1, prx * 0.18), Math.max(1.1, prx * 0.16), 0, 0, Math.PI * 2); c.fill();
          }
          for (const p of this._endPillars) {
            const px = R.x + (p.x - left) * ppb, py = R.y + (p.z - top) * ppb;
            if (px < R.x - 20 || px > R.x + R.w + 20 || py < R.y - 20 || py > R.y + R.h + 20) continue;
            const rr = Math.max(1.6, (p.r + 0.6) * ppb * 1.35);
            if (rr > 80) continue;
            c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(px + rr * 0.35, py + rr * 0.45, rr, rr * 0.9, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = p.g ? '#2d1838' : '#1d1328'; c.beginPath(); c.ellipse(px, py, rr, rr * 0.9, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = p.g ? '#59306f' : '#3b2450'; c.beginPath(); c.ellipse(px, py, rr * 0.68, rr * 0.6, 0, 0, Math.PI * 2); c.fill();
            c.fillStyle = p.g ? '#f2a6ff' : '#b06ad0'; c.beginPath(); c.ellipse(px - rr * 0.18, py - rr * 0.18, Math.max(1, rr * 0.28), Math.max(1, rr * 0.24), 0, 0, Math.PI * 2); c.fill();
          }
          c.restore();
        }
      } catch (e) { }
    }
    // 史莱姆区块（绿色半透明覆盖）
    if (this.dim === 'overworld' && scale <= 4 && this.featOn('slime_chunk')) {
      const cx0 = Math.floor(left / 16), cx1 = Math.floor((left + R.w * bpp) / 16), cz0 = Math.floor(top / 16), cz1 = Math.floor((top + R.h * bpp) / 16);
      if ((cx1 - cx0 + 1) * (cz1 - cz0 + 1) <= 26000) {
        c.fillStyle = 'rgba(86,226,96,0.24)';
        for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
          const k = cx + ',' + cz; let sl = this.slimeCache.get(k);
          if (sl === undefined) { sl = smIsSlimeChunk(this.seedNum, cx, cz); if (this.slimeCache.size > 40000) this.slimeCache.clear(); this.slimeCache.set(k, sl); }
          if (sl) c.fillRect(R.x + (cx * 16 - left) * ppb, R.y + (cz * 16 - top) * ppb, 16 * ppb + 0.6, 16 * ppb + 0.6);
        }
      }
    }
    this._drawnFeats = []; this._drawnMarks = [];
    // 结构图标（512×512 格分块缓存）
    this.featNeed = [];
    const fcell = smFeatCellSize(bpp);
    const prefs = smFeatPrefixes(this.dim, bpp);
    const tier = prefs.join(',');
    const fix0 = Math.floor(left / fcell), fix1 = Math.floor((left + R.w * bpp) / fcell), fiz0 = Math.floor(top / fcell), fiz1 = Math.floor((top + R.h * bpp) / fcell);
    {
      const fcNeed = [], fCx = this.view.cx / fcell, fCz = this.view.cz / fcell;
      const cellCap = bpp > 64 ? 90 : 220;
      for (let iz = fiz0; iz <= fiz1; iz++) for (let ix = fix0; ix <= fix1; ix++) {
        const key = this.seedNum + '|' + this.dim + '|' + fcell + '|' + tier + '|' + ix + '|' + iz;
        const list = this.featCells.get(key);
        if (!list) {
          if (fcNeed.length < cellCap) fcNeed.push({ key, d: Math.abs(ix + .5 - fCx) + Math.abs(iz + .5 - fCz), x0: ix * fcell, z0: iz * fcell, x1: (ix + 1) * fcell, z1: (iz + 1) * fcell, prefixes: prefs });
          continue;
        }
        for (const s of list) {
          const kind = smFeatKindOf(s.name); if (!kind) continue;
          // 末地船：worker 只列末地城，船的坐标由末地城布局在主线程按同一种子算（按格子缓存）
          // 独立于末地城开关：关掉末地城时只要开着末地船仍单独显示船的位置
          if (kind === 'end_city' && this.featOn('end_ship') && smFeatVisibleAt('end_ship', bpp)) {
            try {
              const cell = this.endCityCell(Math.floor(Math.floor(s.x / 16) / 16), Math.floor(Math.floor(s.z / 16) / 16));
              if (cell && cell.ship && s.name.indexOf('ship') < 0) {
                const sh = cell.ship, shx = R.x + (sh.x - left) * ppb, shy = R.y + (sh.z - top) * ppb;
                if (shx >= R.x - 14 && shx <= R.x + R.w + 14 && shy >= R.y - 14 && shy <= R.y + R.h + 14) this._drawnFeats.push({ kind: 'end_ship', label: '末地船', x: sh.x, z: sh.z, sx: shx, sy: shy });
              }
            } catch (e) { }
          }
          if (!this.featOn(kind) || !smFeatVisibleAt(kind, bpp)) continue;
          const sx = R.x + (s.x - left) * ppb, sy = R.y + (s.z - top) * ppb;
          if (sx < R.x - 14 || sx > R.x + R.w + 14 || sy < R.y - 14 || sy > R.y + R.h + 14) continue;
          const label = (SM_FEATS[kind] && SM_FEATS[kind].cn) || s.name;
          this._drawnFeats.push({ kind, label, x: s.x, z: s.z, sx, sy });
        }
      }
      fcNeed.sort((a, b) => a.d - b.d); this.featNeed = fcNeed;
      // 要塞走原版同心环放置（不在随机散布结构集里），由种子直接算出 3 座的位置，所有缩放层级都显示
      if (this.dim === 'overworld' && this.featOn('stronghold') && smFeatVisibleAt('stronghold', bpp)) {
        for (const sh of this.strongholdList()) {
          const sx = R.x + (sh.x - left) * ppb, sy = R.y + (sh.z - top) * ppb;
          if (sx < R.x - 14 || sx > R.x + R.w + 14 || sy < R.y - 14 || sy > R.y + R.h + 14) continue;
          this._drawnFeats.push({ kind: 'stronghold', label: '要塞', x: sh.x, z: sh.z, sx, sy });
        }
      }
      // 同一格/边缘的图标较多时按结构重要度叠放；全部原生 20×20 绘制，避免 18/16 非整数缩放丢像素
      this._drawnFeats.sort((a, b) => smFeatRank(a.kind) - smFeatRank(b.kind));
      // 缩小时的图标避让：同屏位置挨得太近只保留重要度更高的一枚，避免缩到很远时糊成一片
      if (bpp >= 6 && this._drawnFeats.length > 1) {
        const occ = new Set(), kept = [], step = bpp > 32 ? 22 : bpp > 12 ? 17 : 13;
        for (let i = this._drawnFeats.length - 1; i >= 0; i--) {
          const f = this._drawnFeats[i];
          const ck = Math.round((f.sx - R.x) / step) + ',' + Math.round((f.sy - R.y) / step);
          if (occ.has(ck)) continue;
          occ.add(ck); kept.push(f);
        }
        this._drawnFeats = kept.sort((a, b) => smFeatRank(a.kind) - smFeatRank(b.kind));
      }
    }
    // 地图内容统一裁剪在 R 以内，图标不会越过地图压到顶部开关/按钮
    c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip();
    for (const f of this._drawnFeats) c.drawImage(smFeatIcon(f.kind), Math.round(f.sx - 10), Math.round(f.sy - 10));
    // 路径点
    for (const wp of this.waypoints()) {
      const sx = R.x + (wp.x - left) * ppb, sy = R.y + (wp.z - top) * ppb;
      if (sx < R.x - 70 || sx > R.x + R.w + 70 || sy < R.y - 30 || sy > R.y + R.h + 30) continue;
      c.drawImage(smFeatIcon('waypoint'), Math.round(sx - 10), Math.round(sy - 18));
      const nm = wp.name || '路径点'; const tw = Font.width(nm) + 4;
      const lx = Math.max(R.x + 1, Math.min(R.x + R.w - tw - 1, sx + 9)), ly = Math.max(R.y + 1, Math.min(R.y + R.h - 10, sy - 16));
      c.fillStyle = 'rgba(0,0,0,0.58)'; c.fillRect(lx, ly, tw, 10); Font.draw(c, nm, lx + 2, ly + 1, '#FFE8D8', false);
      this._drawnMarks.push({ kind: 'waypoint', label: nm, x: wp.x, z: wp.z, sx, sy: sy - 8 });
    }
    // 世界出生点
    if (this.dim === 'overworld' && this.spawnPos && this.featOn('spawn')) {
      const sx = R.x + (this.spawnPos.x - left) * ppb, sy = R.y + (this.spawnPos.z - top) * ppb;
      if (sx > R.x - 14 && sx < R.x + R.w + 14 && sy > R.y - 14 && sy < R.y + R.h + 14) {
        c.drawImage(smFeatIcon('spawn'), Math.round(sx - 10), Math.round(sy - 10));
        this._drawnMarks.push({ kind: 'spawn', label: '世界出生点', x: this.spawnPos.x, z: this.spawnPos.z, sx, sy });
      }
    }
    // 定位结果标记
    for (const m of this.markers) {
      const sx = R.x + (m.x - left) * ppb, sy = R.y + (m.z - top) * ppb;
      if (sx < R.x - 8 || sx > R.x + R.w + 8 || sy < R.y - 8 || sy > R.y + R.h + 8) continue;
      c.beginPath(); c.moveTo(sx, sy - 4.5); c.lineTo(sx + 4.5, sy); c.lineTo(sx, sy + 4.5); c.lineTo(sx - 4.5, sy); c.closePath();
      c.fillStyle = m.col || '#FFD24A'; c.fill(); c.lineWidth = 1; c.strokeStyle = '#000'; c.stroke();
      const label = m.name + ' ' + m.x + ',' + m.z;
      const lx = Math.max(R.x + 2, Math.min(R.x + R.w - Font.width(label) - 4, sx + 6)), ly = Math.max(R.y + 1, Math.min(R.y + R.h - 10, sy - 5));
      c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(lx - 2, ly - 1, Font.width(label) + 4, 10); Font.draw(c, label, lx, ly, '#FFFFFF', false);
      this._drawnMarks.push({ kind: 'loc', label: m.name, x: m.x, z: m.z, sx, sy, y: m.y, detail: m.detail, key: m.key });
    }
    // 玩家位置
    const g = this.game, p = g.player;
    if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) {
      const px = R.x + (p.pos[0] - left) * ppb, py = R.y + (p.pos[2] - top) * ppb;
      if (px > R.x - 6 && px < R.x + R.w + 6 && py > R.y - 6 && py < R.y + R.h + 6) {
        c.save(); c.translate(px, py); c.rotate(-(p.yaw || 0));
        c.beginPath(); c.moveTo(0, -5); c.lineTo(3.4, 3.6); c.lineTo(0, 1.7); c.lineTo(-3.4, 3.6); c.closePath();
        c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = '#000'; c.stroke(); c.restore();
      }
    }
    c.restore();
    // 指北针（2D 始终北朝上）
    const ccx = R.x + R.w - 15, ccy = R.y + 15;
    c.fillStyle = 'rgba(8,12,20,0.62)'; c.beginPath(); c.arc(ccx, ccy, 10.5, 0, 6.3); c.fill();
    c.strokeStyle = 'rgba(200,210,230,0.45)'; c.lineWidth = 1; c.stroke();
    c.fillStyle = '#FF6B6B'; c.beginPath(); c.moveTo(ccx, ccy - 8); c.lineTo(ccx + 2.6, ccy + 1); c.lineTo(ccx, ccy - 1); c.lineTo(ccx - 2.6, ccy + 1); c.closePath(); c.fill();
    Font.center(c, 'N', ccx, ccy + 1, '#FFFFFF', false);
    // 加载提示 / 操作提示
    if (loaded === 0) {
      const msg = '正在生成群系图…'; const tw = Font.width(msg) + 12;
      c.fillStyle = 'rgba(8,12,20,0.72)'; c.fillRect(R.x + R.w / 2 - tw / 2, R.y + R.h / 2 - 9, tw, 17);
      Font.center(c, msg, R.x + R.w / 2, R.y + R.h / 2 - 4, '#DCE8F8', false);
    }
    const hint = this.touchUI() ? '单指拖动平移 · 「放大/缩小」 · 点标记查看' : '拖动平移 · 滚轮缩放 · 右键/＋标记 路径点';
    if (R.w > 300) {
      const hwd = Math.min(R.w - 8, Font.width(hint) + 8);
      c.fillStyle = 'rgba(0,0,0,0.48)'; c.fillRect(R.x + R.w - hwd - 4, R.y + R.h - 14, hwd, 12);
      Font.draw(c, hint, R.x + R.w - hwd, R.y + R.h - 13, '#B8C8D8', false);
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

  // ---- 3D 实景（WKD 风格）：按种子真实生成 3D 世界 + 原版贴图；切层 / 拾取 / 存路径点 / 罗盘 ----
  draw3DLive(ui, R) {
    const g = this.game, c = ui.ctx, touch = this.touchUI();
    const cw = R.w, chh = R.h;
    let world = null, stream = null, usingGame = false;
    const isPlaySame = g.state === 'play' && g.world && (g.dim || 'overworld') === this.dim;
    if (this.directGame3D()) {
      // 超平坦 / 虚空 / 全维度超平坦 / 旧版 / 游玩中的末地：直接展示当前存档的真实区块（含玩家改动），并按视野流式加载
      world = g.world; usingGame = true;
      const halfDiag = Math.hypot(R.w, R.h) / 2 / Math.max(0.05, this.ppb || 1.8);
      const capR = touch ? 5 : 8, need = Math.ceil(halfDiag / 16) + 1;
      const rd = (g.settings && g.settings.renderDist | 0) || 8;
      const mr = Math.max(2, Math.min(capR, Math.max(need, Math.min(rd, capR))));
      g.mapStream = { cx: Math.floor(this.view.cx) >> 4, cz: Math.floor(this.view.cz) >> 4, r: mr, world, screen: this };
    } else if (this.seed3DAllowed()) {
      if (this.dim !== 'end') this.ensurePool();
      stream = this.ensureSeedStream();
      stream.update(ui);
      world = stream.world; usingGame = !!stream.gameWorld;
      if (g.mapStream && g.mapStream.screen === this) g.mapStream = null;
    } else if (isPlaySame) {
      world = g.world; usingGame = true;
      g.mapStream = { cx: Math.floor(this.view.cx) >> 4, cz: Math.floor(this.view.cz) >> 4, r: 6, world, screen: this };
    } else {
      c.fillStyle = '#0b1018'; c.fillRect(R.x, R.y, R.w, R.h);
      Font.center(c, '该世界类型暂不支持种子 3D 实景', R.x + R.w / 2, R.y + R.h / 2 - 6, '#DCE8F8');
      Font.center(c, '进入超平坦 / 虚空存档可直接查看当前世界 3D 实景', R.x + R.w / 2, R.y + R.h / 2 + 6, '#9FB4CC');
      return;
    }
    if (!this.live3d) this.live3d = new LiveWorld3D();
    const live = this.live3d;
    this.tickFar3D(ui, stream);
    const minY = (world && world.minY) || 0;
    const cutI = this.cutY === null || this.cutY === undefined ? 4095 : (this.cutY - minY);
    live.render(c, R, world, this.view, { ppb: this.ppb, yaw: this.yaw3, tilt: this.tilt3, dim: this.dim, cutY: cutI }, g);
    const proj = live.project;
    const st = stream ? stream.lastStats : null;
    if (st && st.core > 0 && st.ready === 0) {
      const tw = 150;
      c.fillStyle = 'rgba(6,10,18,0.78)'; c.fillRect(R.x + cw / 2 - tw / 2, R.y + chh / 2 - 9, tw, 20);
      Font.center(c, '正在按种子生成真实地形…', R.x + cw / 2, R.y + chh / 2 - 4, '#E8F0FF', false);
    }
    // 生成进度条（3D 放在 chips 下方一排，避免手机窄屏与“坐标…/复制”按钮重叠）
    if (st && st.core > 0 && st.ready < st.core) {
      const bw = 86, bx = R.x + cw / 2 - bw / 2, by = R.y + 21;
      c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(bx, by, bw, 5);
      c.fillStyle = '#7BD88F'; c.fillRect(bx, by, Math.round(bw * Math.min(1, st.ready / st.core)), 5);
      c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineWidth = 1; c.strokeRect(bx + 0.5, by + 0.5, bw - 1, 4);
    }
    this._drawnFeats = []; this._drawnMarks = [];
    // 结构标记（2D 定位结果）投影到 3D
    const pinAt = (m, col, isWp) => {
      if (!proj) return;
      let q = null;
      if ((m.key === 'end_ship' || m.key === 'pos') && Number.isFinite(m.y)) q = proj(m.x, m.y - minY, m.z);
      else {
        const top = live.columnTop(world, Math.floor(m.x), Math.floor(m.z), cutI >= 4095 ? undefined : cutI);
        if (!top) return;
        q = proj(m.x, top.top + 2.2, m.z);
      }
      if (!q) return;
      const sx = q.x, sy = q.y;
      if (sx < R.x - 30 || sx > R.x + cw + 30 || sy < R.y - 30 || sy > R.y + chh + 30) return;
      c.strokeStyle = 'rgba(0,0,0,0.85)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx, sy + (isWp ? 9 : 7)); c.stroke();
      if (isWp) {
        c.fillStyle = col || '#FF5A4A'; c.beginPath(); c.arc(sx, sy - 1, 4.2, 0, 6.3); c.fill();
        c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke();
        c.fillStyle = '#FFF'; c.beginPath(); c.arc(sx - 1.2, sy - 2.4, 1.2, 0, 6.3); c.fill();
      } else {
        c.fillStyle = col || '#FFD24A'; c.beginPath(); c.moveTo(sx, sy - 5); c.lineTo(sx + 4, sy); c.lineTo(sx, sy + 5); c.lineTo(sx - 4, sy); c.closePath(); c.fill();
        c.strokeStyle = '#000'; c.lineWidth = 1; c.stroke();
      }
      const nm = String(m.name || m.label || '');
      if (nm) {
        const tw = Font.width(nm) + 4;
        const lx = Math.max(R.x + 2, Math.min(R.x + cw - tw - 2, sx + 6)), ly = Math.max(R.y + 2, Math.min(R.y + chh - 12, sy - 12));
        c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(lx - 2, ly - 1, tw, 10);
        Font.draw(c, nm, lx, ly, '#FFFFFF', false);
      }
    };
    for (const m of this.markers) { pinAt(m, m.col || '#FFD24A', false); }
    for (const wp of this.waypoints()) { pinAt(wp, '#FF5A4A', true); }
    // 玩家位置（仅当前维度）
    if (isPlaySame) {
      const pl = g.player;
      if (pl && pl.pos && proj) {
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
    }
    // 方块描边框（8 个角投影）
    const drawBox = (bx, iy, bz, stroke, lw) => {
      if (!proj) return;
      const P = [];
      for (let a = 0; a < 8; a++) {
        const q = proj(bx + (a & 1), iy + ((a >> 1) & 1), bz + ((a >> 2) & 1));
        if (!q) return; P.push(q);
      }
      const E = [[0,1],[1,3],[3,2],[2,0],[4,5],[5,7],[7,6],[6,4],[0,4],[1,5],[2,6],[3,7]];
      c.strokeStyle = stroke; c.lineWidth = lw; c.beginPath();
      for (const [a, b] of E) { c.moveTo(P[a].x, P[a].y); c.lineTo(P[b].x, P[b].y); }
      c.stroke();
    };
    // 悬停方块（每 ~70ms 射线拾取一次）
    this.hoverBlock = null;
    this.blockPanel = null;
    this.blockCpyBtn = null;
    const mxm = ui.mouse ? ui.mouse.x : -1, mym = ui.mouse ? ui.mouse.y : -1;
    const canHover = !this.drag && this.inMap(mxm, mym) && !this.hitHud3D(mxm, mym);
    if (canHover) {
      const now = performance.now();
      if (!this._hp || now - this._hpT > 70 || Math.abs(mxm - this._hpX) + Math.abs(mym - this._hpY) > 1) {
        this._hp = live.pickBlock ? live.pickBlock(world, mxm, mym, cutI) : null;
        this._hpT = now; this._hpX = mxm; this._hpY = mym;
      }
      const hp = this._hp;
      if (hp) {
        this.hoverBlock = hp;
        if (!this.blockSel || hp.x !== this.blockSel.x || hp.iy !== this.blockSel.iy || hp.z !== this.blockSel.z) drawBox(hp.x, hp.y, hp.z, 'rgba(255,255,255,0.78)', 1.1);
      }
    }
    // 选中的方块
    const bs = this.blockSel;
    if (bs && bs.iy !== undefined) {
      if (bs.iy <= cutI) drawBox(bs.x, bs.iy, bs.z, '#FFE14A', 1.8);
      // 信息面板 + 复制坐标按钮 + 存为路径点按钮
      const pw = Math.min(cw - 34, touch ? 172 : 190), ph = 25;
      const px = R.x + 4, py = R.y + 22;
      c.fillStyle = 'rgba(6,10,18,0.86)'; c.fillRect(px, py, pw, ph);
      c.strokeStyle = 'rgba(190,205,230,0.65)'; c.lineWidth = 1; c.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
      const bw2 = 40, bwC = 26, bgap = 2, by2 = py + 7, bh2 = 12;
      const bx2 = px + pw - bw2 - 3, bxC = bx2 - bgap - bwC;
      const tw2 = Math.max(30, bxC - px - 7);
      Font.draw(c, fitText('选中: ' + (bs.name || '方块'), tw2), px + 4, py + 3, '#FFFF88', false);
      Font.draw(c, fitText('X ' + bs.x + '  Y ' + bs.y + '  Z ' + bs.z, tw2), px + 4, py + 13, '#DCE8F8', false);
      const chot = this.blockCpyBtnAt(mxm, mym);
      c.fillStyle = chot ? 'rgba(72,104,142,0.98)' : 'rgba(32,54,82,0.92)'; c.fillRect(bxC, by2, bwC, bh2);
      c.strokeStyle = chot ? '#FFE27A' : 'rgba(160,185,220,0.7)'; c.lineWidth = 1; c.strokeRect(bxC + 0.5, by2 + 0.5, bwC - 1, bh2 - 1);
      Font.center(c, '复制', bxC + bwC / 2, by2 + 2, '#E8F0FF', false);
      this.blockCpyBtn = { x: bxC, y: by2, w: bwC, h: bh2 };
      const bhot = this.blockBtnAt(mxm, mym);
      c.fillStyle = bhot ? 'rgba(72,104,142,0.98)' : 'rgba(32,54,82,0.92)'; c.fillRect(bx2, by2, bw2, bh2);
      c.strokeStyle = bhot ? '#FFE27A' : 'rgba(160,185,220,0.7)'; c.lineWidth = 1; c.strokeRect(bx2 + 0.5, by2 + 0.5, bw2 - 1, bh2 - 1);
      Font.center(c, '＋路径点', bx2 + bw2 / 2, by2 + 2, '#E8F0FF', false);
      this.blockBtn = { x: bx2, y: by2, w: bw2, h: bh2 };
      this.blockPanel = { x: px, y: py, w: pw, h: ph };
    } else { this.blockBtn = null; this.blockCpyBtn = null; this.blockPanel = null; }
    // 指北针（随镜头旋转，点击或 N 回正北）
    const cam = live.lastCam;
    if (cam) {
      const nx = -cam.Rz, ny = cam.Uz, nl = Math.hypot(nx, ny) || 1, ndx = nx / nl, ndy = ny / nl;
      const ccx = R.x + cw - 19, ccy = R.y + 19;
      const chot = this.dim === 'overworld' && this.compassAt(mxm, mym, R);
      c.fillStyle = chot ? 'rgba(38,58,88,0.88)' : 'rgba(8,12,20,0.62)'; c.beginPath(); c.arc(ccx, ccy, 13, 0, 6.3); c.fill();
      c.strokeStyle = chot ? '#FFE27A' : 'rgba(200,210,230,0.5)'; c.lineWidth = 1; c.stroke();
      c.save(); c.beginPath(); c.arc(ccx, ccy, 12, 0, 6.3); c.clip();
      c.fillStyle = '#FF6B6B'; c.beginPath(); c.moveTo(ccx + ndx * 11, ccy + ndy * 11); c.lineTo(ccx - ndy * 3.2 - ndx * 3, ccy + ndx * 3.2 - ndy * 3); c.lineTo(ccx + ndy * 3.2 - ndx * 3, ccy - ndx * 3.2 - ndy * 3); c.closePath(); c.fill();
      c.fillStyle = '#E6ECF4'; c.beginPath(); c.moveTo(ccx - ndx * 9, ccy - ndy * 9); c.lineTo(ccx - ndy * 3.2 + ndx * 3, ccy + ndx * 3.2 + ndy * 3); c.lineTo(ccx + ndy * 3.2 + ndx * 3, ccy - ndx * 3.2 + ndy * 3); c.closePath(); c.fill();
      c.restore();
      Font.center(c, 'N', ccx, ccy - 4, '#FFFFFF', false);
    }
    // Y 切层滑条（右侧）
    {
      const b = this.cutBounds(), S = this.cutSliderRect(R), L = this.cutLabelRect(R);
      const t = (b.hi - this.cutY) / Math.max(1, b.hi - b.lo);
      c.fillStyle = 'rgba(6,10,18,0.66)'; c.fillRect(S.x, S.y, S.w, S.h);
      c.strokeStyle = 'rgba(160,180,210,0.55)'; c.lineWidth = 1; c.strokeRect(S.x + 0.5, S.y + 0.5, S.w - 1, S.h - 1);
      const ky = Math.round(S.y + 3 + (S.h - 6) * t);
      c.fillStyle = 'rgba(123,200,255,0.55)'; c.fillRect(S.x + 3, ky, S.w - 6, S.y + S.h - ky - 2);
      c.fillStyle = '#FFE14A'; c.fillRect(S.x + 1, ky - 2, S.w - 2, 4);
      c.strokeStyle = 'rgba(0,0,0,0.8)'; c.strokeRect(S.x + 1.5, ky - 1.5, S.w - 3, 3);
      // 刻度短线
      c.fillStyle = 'rgba(200,215,235,0.45)';
      for (let i = 1; i < 4; i++) c.fillRect(S.x + 1, Math.round(S.y + S.h * i / 4), 3, 1);
      const lhot = mxm >= L.x && mxm <= L.x + L.w && mym >= L.y && mym <= L.y + L.h;
      c.fillStyle = lhot ? 'rgba(48,72,104,0.95)' : 'rgba(6,10,18,0.86)'; c.fillRect(L.x, L.y, L.w, L.h);
      c.strokeStyle = lhot ? '#FFE27A' : 'rgba(160,180,210,0.6)'; c.lineWidth = 1; c.strokeRect(L.x + 0.5, L.y + 0.5, L.w - 1, L.h - 1);
      Font.center(c, 'Y=' + this.cutY, L.x + L.w / 2, L.y + 2, '#FFF2A0', false);
    }
    this.drawPanPad(c, R);
    // 底部操作提示
    const hint = touch
      ? '单指拖动平移 · 左下方向键 · 点方块看信息'
      : '左键拖动平移 · 右键/Shift 转向 · 滚轮缩放 · 点击方块 · [ ] 切层 · N 回正北';
    const hwd = Math.min(cw - 8, Font.width(hint) + 8);
    c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(R.x + cw - hwd - 4, R.y + chh - 14, hwd, 12);
    c.save(); c.beginPath(); c.rect(R.x + cw - hwd - 4, R.y + chh - 14, hwd, 12); c.clip();
    Font.draw(c, hint, R.x + cw - hwd, R.y + chh - 13, '#B8C8D8', false);
    c.restore();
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