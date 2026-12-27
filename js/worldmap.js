'use strict';
// ---------------------------------------------------------------------------
// 世界地图（Xaero's World Map 风格网页实现）
//  - 游玩时把已加载区块的地表自动写进地图瓦片（按存档、维度分开存 IndexedDB），探索到哪画到哪
//  - 全屏地图：左键拖动平移、滚轮缩放、玩家箭头、生物图标 / 圆点、路标点、右键菜单、导出 PNG、洞穴模式、维度切换、坐标跳转
//  - 瓦片：每个区块 16×16 像素，存 C（原版地图配色 RGB）、H（高度，最高位=水面）、M（有效像素）
// ---------------------------------------------------------------------------
const XW_DIMS = ['overworld', 'nether', 'end'];
const XW_DIM_CN = { overworld: '主世界', nether: '下界', end: '末地' };
// 缩放级别：每方块占多少屏幕像素（GUI 像素）
const XW_ZOOMS = [0.1875, 0.25, 0.375, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8];
const XW_DEF_ZOOM = 5; // 默认 1 像素 = 1 方块
const XW_MENU_LABEL = { wp: '在这里创建路标', twp: '创建临时路标', copy: '复制坐标', tp: '传送至此', settings: '世界地图设置…', export: '导出为 PNG 图片',
  'wp:goto': '居中查看', 'wp:copy': '复制坐标', 'wp:tp': '传送至此', 'wp:rename': '重命名路标…', 'wp:del': '删除路标' };
const XW_OPT_CN = { wmShowWaypoints: '显示路标点', wmShowPlayers: '显示其他玩家', wmShowMobs: '生物雷达', wmShowAuto: '显示出生点与死亡点', wmCaveFollow: '洞穴层高跟随玩家' };

function xwOpt(g, key, def) {
  const s = g && g.settings;
  if (!s) return def;
  const v = s[key];
  return v === undefined || v === null ? def : v;
}
// 某个维度的世界最低层（瓦片里的高度是内部坐标，换算成世界 Y 要加它）
function xwDimMinY(dim, g) {
  if (dim === 'overworld') return typeof MIN_Y === 'number' ? MIN_Y : 0;
  if (g && g.state === 'play' && g.world && (g.dim || 'overworld') === dim) return g.world.minY || 0;
  return 0;
}
// 存档标识（和小地图的 worldId 同一套：存档 id + 种子 + 生成器代次）
function xwWorldKey(g) {
  const wm = g.worldMeta || {};
  const w = g.world || {};
  return String(wm.id || '') + '|' + String(w.seed || '') + '|' + (w.gen2 ? 'g2' : 'g1');
}

// 多张世界地图（Xaero 风格「地图选择」）：每个维度可有多张地图，各自记录探索内容
// 老存档里已经记录过的瓦片都属于 m0「默认地图」，键里不写 @m0，和老数据完全兼容
function xwMapsState(g, dim) {
  const m = g && g.worldMeta;
  if (!m) return { cur: 'm0', list: [{ id: 'm0', name: '默认地图' }] };
  const all = m.xwMaps || (m.xwMaps = {});
  let d = all[dim];
  if (!d || !Array.isArray(d.list) || !d.list.length) d = all[dim] = { cur: 'm0', list: [{ id: 'm0', name: '默认地图' }] };
  if (!d.list.some((x) => x.id === d.cur)) d.cur = d.list[0].id;
  return d;
}
function xwCurMapId(g, dim) { return xwMapsState(g, dim).cur || 'm0'; }
function xwCurMap(g, dim) { const d = xwMapsState(g, dim); return d.list.find((x) => x.id === d.cur) || d.list[0]; }
function xwMapDimKey(mid, dim) { return (!mid || mid === 'm0') ? dim : dim + '@' + mid; }
function xwSaveMaps(g) { try { if (typeof DB !== 'undefined' && DB && DB.putWorld && g && g.worldMeta) Promise.resolve(DB.putWorld(g.worldMeta)).catch(() => { }); } catch (e) { } }

// ============================== 地图瓦片数据库 ==============================
// 单独一个小库，不动存档库的版本；打不开时退化成内存缓存（本次游戏里仍可用，只是不持久化）
const XWDB = {
  NAME: 'opusmc-worldmap', STORE: 'tiles', db: null, tried: false, broken: false,
  open() {
    if (this.db) return Promise.resolve(this.db);
    if (this.tried) return Promise.resolve(this.broken ? null : this.db);
    this.tried = true;
    return new Promise((res) => {
      try {
        if (typeof indexedDB === 'undefined') { this.broken = true; res(null); return; }
        const r = indexedDB.open(this.NAME, 1);
        r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(this.STORE)) db.createObjectStore(this.STORE); };
        r.onsuccess = () => { const db = r.result; db.onclose = () => { if (this.db === db) { this.db = null; this.tried = false; } }; this.db = db; this.broken = false; res(db); };
        r.onerror = () => { this.broken = true; res(null); };
      } catch (e) { this.broken = true; res(null); }
    });
  },
  loadPrefix(prefix) {
    return this.open().then((db) => new Promise((res) => {
      if (!db) { res(null); return; }
      const out = new Map();
      try {
        const t = db.transaction(this.STORE, 'readonly'), s = t.objectStore(this.STORE);
        const rq = s.openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
        rq.onsuccess = () => { const c = rq.result; if (c) { out.set(c.key, c.value); c.continue(); } else res(out); };
        rq.onerror = () => res(out);
      } catch (e) { res(null); }
    }));
  },
  putMany(list) {
    return this.open().then((db) => new Promise((res) => {
      if (!db) { res(); return; }
      try {
        const t = db.transaction(this.STORE, 'readwrite'), s = t.objectStore(this.STORE);
        for (const [k, v] of list) s.put(v, k);
        t.oncomplete = () => res(); t.onerror = () => res(); t.onabort = () => res();
      } catch (e) { res(); }
    }));
  },
  delPrefix(prefix) {
    return this.open().then((db) => new Promise((res) => {
      if (!db) { res(); return; }
      try {
        const t = db.transaction(this.STORE, 'readwrite'), s = t.objectStore(this.STORE);
        const rq = s.openCursor(IDBKeyRange.bound(prefix, prefix + '\uffff'));
        rq.onsuccess = () => { const c = rq.result; if (c) { c.delete(); c.continue(); } };
        t.oncomplete = () => res(); t.onerror = () => res(); t.onabort = () => res();
      } catch (e) { res(); }
    }));
  },
};

// ============================== 地图数据管理 ==============================
const XW = {
  tiles: new Map(),      // key -> { C, H, M, cv, cvMode }
  vers: new Map(),       // key -> 捕获时的区块版本号（ch.__mmVer）
  dirty: new Map(),      // 待写入 IndexedDB 的瓦片
  loaded: new Set(),     // 已从 IndexedDB 读进来的前缀 worldKey|dim|
  loading: new Set(),
  caveCache: new Map(),  // 洞穴模式切面（只在内存里）
  tempWps: [],           // 临时路标（只在本次游戏里显示）
  flushT: null, flushing: false,
  key(wk, dim, cx, cz) { return wk + '|' + dim + '|' + cx + ',' + cz; },

  // 每个方块柱的地表颜色（与 HUD 小地图同一套原版地图配色 + 水面高亮）
  colOf(w, dim, wx, wz) {
    if (!w.isLoaded(wx, wz)) return null;
    const nether = dim === 'nether';
    let y = w.surfaceY(wx, wz), id = 0, meta = 0, guard = 0;
    do {
      id = w.getBlock(wx, y, wz); meta = w.getMeta(wx, y, wz);
      if (nether && id && typeof BLOCKS !== 'undefined' && BLOCKS[id] && BLOCKS[id].key === 'bedrock') { id = 0; y--; guard++; continue; }
      if (!id || mapColorOf(id, 0) === 0) { y--; guard++; continue; }
      break;
    } while (y > 0 && guard < 160);
    if (y <= 0 || !id) return null;
    const col = mapColorOf(id, meta);
    if (!col) return null;
    const water = typeof WATER !== 'undefined' && id === WATER;
    const src = MAP_PAL && MAP_PAL[col * 4 + (water ? 2 : 1)];
    if (!src) return { y, water, r: 110, g: 110, b: 110 };
    return { y, water, r: src[0], g: src[1], b: src[2] };
  },

  // 刚加载出来的区块 → 16×16 瓦片（已记录过就不重复算）
  captureOnce(w, dim, ch) {
    const C = new Uint8Array(768), H = new Uint16Array(256), M = new Uint8Array(256);
    let any = 0;
    for (let pz = 0; pz < 16; pz++) for (let px = 0; px < 16; px++) {
      const wx = ch.cx * 16 + px, wz = ch.cz * 16 + pz, i = pz * 16 + px;
      const c = this.colOf(w, dim, wx, wz);
      if (!c) continue;
      M[i] = 1; H[i] = (c.y & 0x7FFF) | (c.water ? 0x8000 : 0);
      C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; any++;
    }
    return any ? { C, H, M, cv: null, cvMode: '' } : null;
  },

  // 从 IndexedDB 读入某存档某维度已探索的瓦片（每个前缀只读一次）
  ensure(wk, dim) {
    if (!wk) return;
    const p = wk + '|' + dim + '|';
    if (this.loaded.has(p) || this.loading.has(p)) return;
    this.loading.add(p);
    const to = new Promise((res) => setTimeout(() => res(null), 3000));
    Promise.race([XWDB.loadPrefix(p), to]).then((m) => {
      if (m) for (const [k, v] of m) if (!this.tiles.has(k) && v && v.C && v.H && v.M) this.tiles.set(k, { C: v.C, H: v.H, M: v.M, cv: null, cvMode: '' });
      this.loaded.add(p); this.loading.delete(p);
    }, () => { this.loaded.add(p); this.loading.delete(p); });
  },

  // 每帧（HUD 绘制时）把附近已加载、还没记录 / 刚被改过的区块记进地图
  tick(g, budget) {
    if (!g || g.state !== 'play' || !g.world || !g.player || !g.player.pos) return;
    const w = g.world, dim = g.dim || 'overworld', wk = xwWorldKey(g);
    const dk = xwMapDimKey(xwCurMapId(g, dim), dim);
    this.ensure(wk, dk);
    if (!this.loaded.has(wk + '|' + dk + '|')) return;
    const now = performance.now(), lim = budget || 2.5;
    for (const ch of w.chunks.values()) {
      if (!ch || ch.cx === undefined) continue;
      const key = this.key(wk, dk, ch.cx, ch.cz), ver = ch.__mmVer | 0;
      if (this.vers.get(key) === ver) continue;
      let tile = null;
      try { tile = this.captureOnce(w, dim, ch); } catch (e) { tile = null; }
      if (tile) { this.tiles.set(key, tile); this.dirty.set(key, tile); this.scheduleFlush(); }
      this.vers.set(key, ver);
      if (performance.now() - now >= lim) break;
    }
  },

  scheduleFlush() {
    if (this.flushT) return;
    this.flushT = setTimeout(() => { this.flushT = null; this.flush(); }, 1200);
  },
  flush() {
    if (this.flushing || !this.dirty.size) return;
    const list = [...this.dirty]; this.dirty.clear();
    this.flushing = true;
    XWDB.putMany(list.map(([k, t]) => [k, { C: t.C, H: t.H, M: t.M }])).then(() => { this.flushing = false; }, () => { this.flushing = false; });
  },

  tileCount(wk, dim) {
    if (!wk) return 0;
    const p = wk + '|' + dim + '|'; let n = 0;
    for (const k of this.tiles.keys()) if (k.startsWith(p)) n++;
    return n;
  },

  // 把原始瓦片画成 16×16 的 canvas（按明暗模式缓存，切换设置时自动重建）
  buildCanvas(tile, mode) {
    const mk = mode === 'vanilla' ? 'v' : 's';
    if (tile.cv && tile.cvMode === mk) return tile.cv;
    if (!tile.cv) {
      tile.cv = document.createElement('canvas'); tile.cv.width = tile.cv.height = 16;
      tile.cvCtx = tile.cv.getContext('2d'); tile.cvImg = tile.cvCtx.createImageData(16, 16);
    }
    const d = tile.cvImg.data, C = tile.C, H = tile.H, M = tile.M;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const i = z * 16 + x, k = i * 4;
      if (!M[i]) { d[k + 3] = 0; continue; }
      const hv = H[i], water = (hv & 0x8000) !== 0, h = hv & 0x7FFF;
      let f = 1;
      if (mk === 's' && !water) {
        let dh = 0, cnt = 0;
        if (x > 0 && M[i - 1]) { dh += h - (H[i - 1] & 0x7FFF); cnt++; }
        if (z > 0 && M[i - 16]) { dh += h - (H[i - 16] & 0x7FFF); cnt++; }
        if (cnt) f = 1 + Math.max(-0.28, Math.min(0.28, (dh / cnt) * 0.07));
      }
      d[k] = Math.round(Math.min(255, C[i * 3] * f));
      d[k + 1] = Math.round(Math.min(255, C[i * 3 + 1] * f));
      d[k + 2] = Math.round(Math.min(255, C[i * 3 + 2] * f));
      d[k + 3] = 255;
    }
    tile.cvCtx.putImageData(tile.cvImg, 0, 0); tile.cvMode = mk;
    return tile.cv;
  },

  // ---- 洞穴模式（只对当前维度里已加载的区块实时算 Y 层切面）----
  caveKey(w, dim, ch, caveY) { return (w.seed | 0) + '|' + dim + '|' + ch.cx + ',' + ch.cz + '@' + caveY; },
  cavePeek(w, dim, ch, caveY) {
    const hit = this.caveCache.get(this.caveKey(w, dim, ch, caveY));
    return hit && hit.ver === (ch.__mmVer | 0) ? hit.tile : null;
  },
  buildCaveTile(w, dim, ch, caveY) {
    const C = new Uint8Array(768), H = new Uint16Array(256), M = new Uint8Array(256);
    const minY = w.minY || 0, hi = (typeof HEIGHT === 'number' ? HEIGHT : 384) - 1;
    const iy = Math.max(0, Math.min(hi, Math.floor(caveY - minY)));
    const nether = dim === 'nether';
    let any = 0;
    for (let pz = 0; pz < 16; pz++) for (let px = 0; px < 16; px++) {
      const wx = ch.cx * 16 + px, wz = ch.cz * 16 + pz, i = pz * 16 + px;
      for (let y = iy; y >= 0; y--) {
        const id = w.getBlock(wx, y, wz); if (!id) continue;
        if (nether && typeof BLOCKS !== 'undefined' && BLOCKS[id] && BLOCKS[id].key === 'bedrock') continue;
        const col = mapColorOf(id, w.getMeta(wx, y, wz)); if (!col) continue;
        const water = typeof WATER !== 'undefined' && id === WATER;
        const src = MAP_PAL && MAP_PAL[col * 4 + (water ? 2 : 1)]; if (!src) continue;
        M[i] = 1; H[i] = (y & 0x7FFF) | (water ? 0x8000 : 0);
        C[i * 3] = src[0]; C[i * 3 + 1] = src[1]; C[i * 3 + 2] = src[2]; any++;
        break;
      }
    }
    return any ? { C, H, M, cv: null, cvMode: '' } : null;
  },
  // 在时间预算内把视野里缺失的洞穴瓦片逐个算出来（算好一块显示一块，不会卡住）
  caveTick(g, caveY, cx0, cx1, cz0, cz1, budget) {
    const w = g.world, dim = g.dim || 'overworld', now = performance.now();
    let cells = 0;
    if (this.caveCache.size > 6000) this.caveCache.clear();
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      if (++cells > 6000) return;
      const ch = w.getChunk(cx, cz); if (!ch) continue;
      const key = this.caveKey(w, dim, ch, caveY), ver = ch.__mmVer | 0;
      const hit = this.caveCache.get(key);
      if (hit && hit.ver === ver) continue;
      const tile = this.buildCaveTile(w, dim, ch, caveY);
      this.caveCache.set(key, { ver, tile });
      if (performance.now() - now >= budget) return;
    }
  },
};

// ============================== 世界地图界面 ==============================
class WorldMapScreen extends MenuScreen {
  constructor(game, parent, opts) {
    super(game, '');
    opts = opts || {};
    this.parent = parent || null;
    this.pauses = game.state === 'play';
    this.blurBg = false; this.bgDim = 0; this.bgDirt = false;
    this.dim = XW_DIMS.includes(opts.dim) ? opts.dim : ((game.dim && XW_DIMS.includes(game.dim)) ? game.dim : 'overworld');
    const p = game.player, wm = game.worldMeta || {};
    if (opts.pos) { this.cx = opts.pos[0]; this.cz = opts.pos[1]; }
    else if (game.state === 'play' && p && p.pos) { this.cx = p.pos[0]; this.cz = p.pos[2]; }
    else if (wm.spawn) { this.cx = wm.spawn[0] || 0; this.cz = wm.spawn[2] || 0; }
    else { this.cx = 0; this.cz = 0; }
    let zi = opts.zoom === undefined ? XW_DEF_ZOOM : Math.round(opts.zoom);
    this.ppb = XW_ZOOMS[clamp(zi, 0, XW_ZOOMS.length - 1)];
    this.cave = !!opts.cave; this.caveY = Number.isFinite(+opts.caveY) ? Math.round(+opts.caveY) : 30;
    this.hiddenUI = false;
    this.wk = '';
    this.mapId = game.worldMeta ? xwCurMapId(game, this.dim) : 'm0';
    this.mapRenOpen = false; this.mapRenDraft = ''; this.mapRenRect = null; this.mapDelAsk = null;
    this.buttons = []; this.panel = null; this.panelRects = []; this.panelBox = null;
    this.menu = null; this.menuRects = [];
    this.drag = null;
    this.hopOpen = false; this.hopDraft = ''; this.hopRect = null;
    this.caveFollow = xwOpt(game, 'wmCaveFollow', true);
    this.renOpen = false; this.renDraft = ''; this.renRect = null; this.renTarget = null;
    this.toast = ''; this.toastAt = 0;
    this._sw = 0; this._sh = 0; this._view = null;
    this._wpsDrawn = []; this._tilesDrawn = 0; this._biomeCk = ''; this._biomeName = '';
    this.touchDrag = true;
    this.closed = false;
  }

  // ---- 基础 ----
  say(msg) { this.toast = String(msg || ''); this.toastAt = performance.now(); }
  clampCenter() { this.cx = clamp(this.cx, -30000000, 30000000); this.cz = clamp(this.cz, -30000000, 30000000); }
  dimMinY() { return xwDimMinY(this.dim, this.game); }
  dkey() { return xwMapDimKey(this.mapId, this.dim); }
  inMap(mx, my) { return this._sw > 0 && mx >= 0 && my >= 0 && mx < this._sw && my < this._sh; }
  screenToWorld(mx, my) { return { x: this.cx + (mx - this._sw / 2) / this.ppb, z: this.cz + (my - this._sh / 2) / this.ppb }; }
  worldToScreen(wx, wz) { return { x: (wx - this.cx) * this.ppb + this._sw / 2, y: (wz - this.cz) * this.ppb + this._sh / 2 }; }

  zoomStep(dir, ax, ay) {
    const w = this._sw || (this.game.ui ? this.game.ui.w : 427), h = this._sh || (this.game.ui ? this.game.ui.h : 240);
    if (ax === undefined) { ax = w / 2; ay = h / 2; }
    let idx = 0, best = 1e9;
    for (let i = 0; i < XW_ZOOMS.length; i++) { const d = Math.abs(Math.log(XW_ZOOMS[i] / this.ppb)); if (d < best) { best = d; idx = i; } }
    const ni = clamp(idx + dir, 0, XW_ZOOMS.length - 1);
    if (ni === idx) { this.say(dir > 0 ? '已经放到最大' : '已经缩到最小'); return; }
    const wx = this.cx + (ax - w / 2) / this.ppb, wz = this.cz + (ay - h / 2) / this.ppb;
    this.ppb = XW_ZOOMS[ni];
    this.cx = wx - (ax - w / 2) / this.ppb; this.cz = wz - (ay - h / 2) / this.ppb;
    this.clampCenter();
  }
  recenter() {
    const g = this.game, p = g.player;
    if (g.state === 'play' && p && p.pos && (g.dim || 'overworld') === this.dim) { this.cx = p.pos[0]; this.cz = p.pos[2]; this.say('已回到玩家位置'); }
    else if (g.worldMeta && g.worldMeta.spawn) { this.cx = g.worldMeta.spawn[0] || 0; this.cz = g.worldMeta.spawn[2] || 0; this.say('已回到世界出生点'); }
    else this.say('不在这个维度，没有可回到的位置');
  }
  cycleDim() {
    const i = XW_DIMS.indexOf(this.dim);
    this.dim = XW_DIMS[(i + 1) % XW_DIMS.length];
    const g = this.game;
    this.mapId = g.worldMeta ? xwCurMapId(g, this.dim) : 'm0';
    this.mapDelAsk = null;
    if (this.wk) XW.ensure(this.wk, this.dkey());
    this.menu = null; this.panel = null;
    this.say('正在查看：' + XW_DIM_CN[this.dim] + ((g.dim || 'overworld') === this.dim ? '' : '（当前不在这个维度，显示已记录的地图）'));
  }
  caveBounds() {
    const lo = this.dim === 'overworld' ? (typeof MIN_Y === 'number' ? MIN_Y : -64) : 0;
    const hi = lo + (typeof HEIGHT === 'number' ? HEIGHT : 256) - 1;
    return { lo, hi };
  }
  setCaveY(y) {
    const b = this.caveBounds(); this.caveY = clamp(Math.round(y), b.lo, b.hi);
    if (this.caveFollow) { this.caveFollow = false; this.say('洞穴层高 Y=' + this.caveY + '（已改用手动层高）'); }
    else this.say('洞穴层高 Y=' + this.caveY);
  }
  playerWorldY() {
    const g = this.game, p = g.player;
    if (!p || !p.pos) return null;
    if (g.state === 'play' && (g.dim || 'overworld') === this.dim) return p.pos[1] + xwDimMinY(this.dim, g);
    return null;
  }
  toggleCave() {
    this.cave = !this.cave; this.menu = null;
    if (this.cave) {
      this.caveFollow = !!xwOpt(this.game, 'wmCaveFollow', true);
      if (this.caveFollow) { const y = this.playerWorldY(); if (y !== null) this.caveY = clamp(Math.round(y), this.caveBounds().lo, this.caveBounds().hi); }
      this.say('洞穴模式：开（Y=' + this.caveY + (this.caveFollow ? '，跟随玩家层高' : '') + '）· 只显示已加载区块');
    } else this.say('洞穴模式：关');
  }
  toggleCaveFollow() {
    const g = this.game, s = g.settings || (g.settings = {});
    this.caveFollow = !this.caveFollow; s.wmCaveFollow = this.caveFollow;
    try { g.saveSettings(); } catch (e) { }
    if (this.caveFollow) { const y = this.playerWorldY(); if (y !== null) this.caveY = clamp(Math.round(y), this.caveBounds().lo, this.caveBounds().hi); }
    this.say('洞穴层高跟随玩家：' + (this.caveFollow ? '开' : '关'));
  }
  toggleOpt(key, def) {
    const g = this.game, s = g.settings || (g.settings = {});
    s[key] = !xwOpt(g, key, def); try { g.saveSettings(); } catch (e) { }
    this.say((XW_OPT_CN[key] || key) + '：' + (s[key] ? '开' : '关'));
  }
  openSettings() { this.game.ui.open(new WorldMapSettingsScreen(this.game, this)); }
  closeScreen() {
    const g = this.game;
    if (this.hopOpen || this.renOpen || this.mapRenOpen) { try { g.ui.hideInput(); } catch (e) { } this.hopOpen = false; this.renOpen = false; this.mapRenOpen = false; }
    try { XW.flush(); } catch (e) { }
    if (this.parent) g.ui.open(this.parent); else g.ui.close();
  }
  onEsc() { this.closeScreen(); }

  // ---- 坐标 / 群系 ----
  storedWorldY(bx, bz) {
    if (!this.wk) return null;
    const cx = Math.floor(bx / 16), cz = Math.floor(bz / 16);
    const tile = this.cave ? null : XW.tiles.get(XW.key(this.wk, this.dkey(), cx, cz));
    if (!tile) return null;
    const i = (bz & 15) * 16 + (bx & 15);
    if (!tile.M[i]) return null;
    return (tile.H[i] & 0x7FFF) + this.dimMinY();
  }
  surfaceWorldY(bx, bz) {
    const g = this.game;
    if (g.state === 'play' && g.world && (g.dim || 'overworld') === this.dim && g.world.isLoaded(bx, bz)) return g.world.surfaceY(bx, bz) + (g.world.minY || 0);
    return this.storedWorldY(bx, bz);
  }
  canTeleport() {
    const g = this.game;
    if (g.state !== 'play' || !g.player || g.net || g.p2pGuest) return false;
    if ((g.dim || 'overworld') !== this.dim) return false;
    return !!(g.cheats || g.mode === 'creative');
  }

  // ---- 路标 / 临时路标 ----
  createWaypoint(bx, bz, temp) {
    const g = this.game, minY = this.dimMinY();
    const yw = this.surfaceWorldY(bx, bz);
    const yInt = yw !== null ? yw - minY : Math.floor((g.player && g.player.pos ? g.player.pos[1] : 64));
    if (temp) {
      XW.tempWps.push({ name: '临时路标 ' + (XW.tempWps.length + 1), pos: [bx, yInt, bz], dim: this.dim, color: '#FF55FF', wk: this.wk, mk: this.dkey(), temp: true });
      this.say('已创建临时路标（只在这次游戏里显示）');
      return;
    }
    if (typeof Waypoints === 'undefined' || !Waypoints.all) { this.say('路标功能不可用'); return; }
    const A = Waypoints.all(g);
    const wp = { name: A.length ? '路标 ' + (A.length + 1) : '家', pos: [bx, yInt, bz], dim: this.dim, color: (typeof WP_COLORS !== 'undefined' ? WP_COLORS[A.length % WP_COLORS.length] : '#FFD24A') };
    A.push(wp);
    this.say('已创建路标「' + wp.name + '」（' + bx + ', ' + (yInt + minY) + ', ' + bz + '）：N 键管理');
  }
  createWaypointAtCursor() {
    const u = this.game.ui;
    let bx, bz;
    if (this._view && this.inMap(u.mouse.x, u.mouse.y)) { const p = this.screenToWorld(u.mouse.x, u.mouse.y); bx = Math.floor(p.x); bz = Math.floor(p.z); }
    else { bx = Math.floor(this.cx); bz = Math.floor(this.cz); }
    this.createWaypoint(bx, bz, false);
  }

  // ---- 多张地图（地图选择）----
  openMapRename() {
    const g = this.game, u = g.ui, w = this._sw || u.w, h = this._sh || u.h;
    const d = xwMapsState(g, this.dim), cur = d.list.find((x) => x.id === d.cur) || d.list[0];
    const rw = Math.min(180, Math.max(90, w - 80)), rh = 14;
    const x = Math.round((w - rw) / 2), y = Math.round(h / 2 - 16);
    this.mapRenOpen = true; this.mapRenDraft = String(cur.name || ''); this.mapRenRect = { x, y, w: rw, h: rh };
    u.showInput(x, y, rw, rh, this.mapRenDraft, (v) => {
      u.hideInput(); this.mapRenOpen = false;
      const t = String(v || '').trim().slice(0, 16);
      if (!t) { this.say('地图名不能为空，未修改'); return; }
      cur.name = t; xwSaveMaps(g);
      this.say('地图已改名为「' + t + '」');
    }, { onInput: (v) => { this.mapRenDraft = v; }, onEsc: () => { u.hideInput(); this.mapRenOpen = false; }, max: 16 });
    try { u.input.focus(); u.input.select(); } catch (e) { }
  }
  newMap() {
    const g = this.game, d = xwMapsState(g, this.dim);
    let n = d.list.length + 1, id;
    do { id = 'm' + Date.now().toString(36) + (n++); } while (d.list.some((x) => x.id === id));
    let nn = d.list.length + 1, nm = '地图 ' + nn;
    while (d.list.some((x) => x.name === nm)) { nn++; nm = '地图 ' + nn; }
    const mp = { id, name: nm };
    d.list.push(mp); d.cur = id; this.mapId = id; this.mapDelAsk = null;
    if (this.wk) XW.ensure(this.wk, this.dkey());
    xwSaveMaps(g);
    this.say('已新建并切换到「' + mp.name + '」（新地图会从你现在的位置和之后去过的地方开始记录）');
  }
  switchMap(id) {
    const g = this.game, d = xwMapsState(g, this.dim);
    if (!d.list.some((x) => x.id === id)) return;
    d.cur = id; this.mapId = id; this.mapDelAsk = null;
    if (this.wk) XW.ensure(this.wk, this.dkey());
    xwSaveMaps(g);
    const mp = d.list.find((x) => x.id === id);
    this.say('已切换到地图「' + (mp ? mp.name : id) + '」');
  }
  deleteCurrentMap() {
    const g = this.game, d = xwMapsState(g, this.dim);
    if (d.list.length <= 1) { this.say('至少要保留一张地图'); return; }
    if (this.mapDelAsk !== d.cur) { this.mapDelAsk = d.cur; this.say('再点一次「删除当前地图」确认（这张地图的探索记录会一起删掉）'); return; }
    const del = d.cur, mp = d.list.find((x) => x.id === del);
    const pfx = this.wk ? (this.wk + '|' + xwMapDimKey(del, this.dim) + '|') : '';
    if (pfx) {
      for (const k of [...XW.tiles.keys()]) if (k.startsWith(pfx)) XW.tiles.delete(k);
      for (const k of [...XW.vers.keys()]) if (k.startsWith(pfx)) XW.vers.delete(k);
      try { XWDB.delPrefix(pfx); } catch (e) { }
    }
    d.list = d.list.filter((x) => x.id !== del);
    const next = d.list[0]; d.cur = next.id; this.mapId = next.id;
    this.mapDelAsk = null; xwSaveMaps(g);
    if (this.wk) XW.ensure(this.wk, this.dkey());
    this.say('已删除地图「' + (mp ? mp.name : del) + '」，现在使用「' + next.name + '」');
  }

  // ---- 坐标跳转 ----
  openHop() {
    const g = this.game, u = g.ui, w = this._sw || u.w, h = this._sh || u.h;
    const x = 4 + 2 * 22 + 6, hw = Math.min(140, Math.max(60, w - x - 30)), hh = 14, y = h - 4 - 20;
    this.hopOpen = true; this.hopRect = { x, y, w: hw, h: hh };
    u.showInput(x, y, hw, hh, this.hopDraft || '', (v) => {
      this.hopDraft = v || '';
      u.hideInput(); this.hopOpen = false;
      this.applyHop(v);
    }, { onInput: (v) => { this.hopDraft = v; }, onEsc: () => { u.hideInput(); this.hopOpen = false; }, max: 40 });
  }
  applyHop(raw) {
    const m = String(raw || '').replace(/[，,;；]/g, ' ').replace(/[（）()]/g, ' ').match(/[+-]?\d+(?:\.\d+)?/g);
    if (!m || m.length < 2) { this.say('输入格式：X Z（例如 120 -340），三个数也行：X Y Z'); return false; }
    const x = parseFloat(m[0]), z = parseFloat(m[m.length >= 3 ? 2 : 1]);
    if (!isFinite(x) || !isFinite(z)) return false;
    this.cx = clamp(Math.round(x), -30000000, 30000000); this.cz = clamp(Math.round(z), -30000000, 30000000);
    this.say('已跳到 X=' + Math.round(x) + ' Z=' + Math.round(z));
    return true;
  }

  // ---- 右键菜单 ----
  openMenu(mx, my) {
    const pos = this.screenToWorld(mx, my), bx = Math.floor(pos.x), bz = Math.floor(pos.z);
    const items = ['wp', 'twp', 'copy'];
    if (this.canTeleport()) items.push('tp');
    items.push('settings', 'export');
    this.menu = { mx, my, bx, bz, items };
    this.menuRects = [];
  }
  openWpMenu(wp, mx, my) {
    if (!wp || !wp.pos) return;
    const items = ['wp:goto', 'wp:copy'];
    if (!wp.auto && this.canTeleport()) items.push('wp:tp');
    if (!wp.auto) items.push('wp:rename', 'wp:del');
    this.menu = { mx, my, items, wp };
    this.menuRects = [];
  }
  openRename(wp) {
    const g = this.game, u = g.ui, w = this._sw || u.w, h = this._sh || u.h;
    const rw = Math.min(180, Math.max(90, w - 80)), rh = 14;
    const x = Math.round((w - rw) / 2), y = Math.round(h / 2 - 16);
    this.renOpen = true; this.renTarget = wp; this.renDraft = String(wp.name || ''); this.renRect = { x, y, w: rw, h: rh };
    u.showInput(x, y, rw, rh, this.renDraft, (v) => {
      u.hideInput(); this.renOpen = false;
      const t = String(v || '').trim().slice(0, 24);
      if (!t) { this.say('名字不能为空，未修改'); return; }
      wp.name = t; XW.flush();
      this.say('路标已改名为「' + t + '」');
    }, { onInput: (v) => { this.renDraft = v; }, onEsc: () => { u.hideInput(); this.renOpen = false; }, max: 24 });
    try { u.input.focus(); u.input.select(); } catch (e) { }
  }
  wpAction(action, wp) {
    if (!wp || !wp.pos) return;
    const g = this.game, nm = wp.name || '路标';
    if (action === 'goto') { this.cx = wp.pos[0] + 0.5; this.cz = wp.pos[2] + 0.5; this.panel = null; this.clampCenter(); this.say('已跳到「' + nm + '」'); }
    else if (action === 'copy') {
      const txt = Math.floor(wp.pos[0]) + ', ' + Math.round(wp.pos[1] + this.dimMinY()) + ', ' + Math.floor(wp.pos[2]);
      try { copyText(txt).then((ok) => this.say(ok ? '已复制「' + nm + '」坐标：' + txt : '坐标：' + txt), () => this.say('坐标：' + txt)); } catch (e) { this.say('坐标：' + txt); }
    } else if (action === 'tp') this.teleportTo(Math.floor(wp.pos[0]), Math.floor(wp.pos[2]));
    else if (action === 'rename') { if (!wp.auto) this.openRename(wp); }
    else if (action === 'del') {
      if (wp.auto) { this.say('出生点 / 死亡点是自动标记，不能删除'); return; }
      if (wp.temp) {
        const i = XW.tempWps.indexOf(wp); if (i >= 0) XW.tempWps.splice(i, 1);
        this.say('已删除临时路标「' + nm + '」');
      } else {
        const A = (typeof Waypoints !== 'undefined' && Waypoints.all) ? Waypoints.all(g) : [];
        const i = A.indexOf(wp); if (i >= 0) A.splice(i, 1);
        XW.flush();
        this.say('已删除路标「' + nm + '」');
      }
    }
  }
  menuAction(id) {
    const m = this.menu; this.menu = null;
    if (!m) return;
    if (typeof id === 'string' && id.indexOf('wp:') === 0) { this.wpAction(id.slice(3), m.wp); return; }
    if (id === 'wp') this.createWaypoint(m.bx, m.bz, false);
    else if (id === 'twp') this.createWaypoint(m.bx, m.bz, true);
    else if (id === 'copy') {
      const yw = this.surfaceWorldY(m.bx, m.bz);
      const txt = m.bx + ', ' + (yw !== null ? Math.round(yw) : '~') + ', ' + m.bz;
      try { copyText(txt).then((ok) => this.say(ok ? '已复制坐标：' + txt : '复制失败：' + txt), () => this.say('坐标：' + txt)); } catch (e) { this.say('坐标：' + txt); }
    } else if (id === 'tp') this.teleportTo(m.bx, m.bz);
    else if (id === 'settings') this.openSettings();
    else if (id === 'export') this.exportPNG();
  }
  teleportTo(bx, bz) {
    const g = this.game, p = g.player, w = g.world;
    if (!this.canTeleport() || !p || !w) { this.say('现在不能传送（需要单人存档并开启作弊或创造模式）'); return; }
    const minY = w.minY || 0, yw = this.surfaceWorldY(bx, bz);
    const iy = yw !== null ? (yw + 1 - minY) : p.pos[1];
    p.pos = [bx + 0.5, iy, bz + 0.5]; p.prev = p.pos.slice(); p.vel = [0, 0, 0]; p.needsGround = false; p.fallDist = 0;
    this.closeScreen();
    try { g.ui.message('已传送到 ' + bx + ' / ' + Math.round(iy + minY) + ' / ' + bz, '#55FF55'); } catch (e) { }
  }

  // ---- 导出 PNG ----
  exportPNG() {
    const g = this.game, wk = this.wk, dim = this.dim;
    if (!wk) { this.say('还没有可导出的地图'); return; }
    const prefix = wk + '|' + this.dkey() + '|';
    let minCx = 1e9, maxCx = -1e9, minCz = 1e9, maxCz = -1e9, n = 0;
    const parts = [];
    for (const [k, tile] of XW.tiles) {
      if (!k.startsWith(prefix)) continue;
      const xy = k.slice(prefix.length).split(','), cx = +xy[0], cz = +xy[1];
      if (!isFinite(cx) || !isFinite(cz)) continue;
      parts.push([cx, cz, tile]);
      if (cx < minCx) minCx = cx; if (cx > maxCx) maxCx = cx; if (cz < minCz) minCz = cz; if (cz > maxCz) maxCz = cz;
      n++;
    }
    if (!n) { this.say('还没有可导出的地图：先在游戏里探索一下'); return; }
    const cw = (maxCx - minCx + 1) * 16, chh = (maxCz - minCz + 1) * 16;
    const sc = Math.min(1, 4096 / Math.max(cw, chh));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(cw * sc)); cv.height = Math.max(1, Math.round(chh * sc));
    const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
    c.fillStyle = '#0b1016'; c.fillRect(0, 0, cv.width, cv.height);
    const mode = xwOpt(g, 'wmLighting', 'slopes');
    for (const [cx, cz, tile] of parts) {
      const x0 = Math.round((cx - minCx) * 16 * sc), y0 = Math.round((cz - minCz) * 16 * sc);
      const x1 = Math.round((cx - minCx + 1) * 16 * sc), y1 = Math.round((cz - minCz + 1) * 16 * sc);
      c.drawImage(XW.buildCanvas(tile, mode), x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0));
    }
    // 路标点也画上
    try {
      const show = xwOpt(g, 'wmShowWaypoints', true);
      if (show && typeof Waypoints !== 'undefined' && Waypoints.all) {
        for (const wp of (Waypoints.all(g) || [])) {
          if (!wp || !wp.pos || (wp.dim || 'overworld') !== dim || wp.show === false) continue;
          const x = (wp.pos[0] + 0.5 - minCx * 16) * sc, y = (wp.pos[2] + 0.5 - minCz * 16) * sc, r = Math.max(3, 5 * sc);
          c.fillStyle = 'rgba(0,0,0,0.8)'; c.beginPath(); c.arc(x, y, r + 1.5, 0, 6.3); c.fill();
          c.fillStyle = wp.color || '#FFD24A'; c.beginPath(); c.arc(x, y, r, 0, 6.3); c.fill();
        }
      }
    } catch (e) { }
    const name = 'worldmap-' + dim + '-' + Date.now() + '.png';
    const done = (url) => {
      const a = document.createElement('a'); a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) { } }, 5000);
    };
    if (cv.toBlob) cv.toBlob((b) => { if (b) done(URL.createObjectURL(b)); else done(cv.toDataURL('image/png')); }, 'image/png');
    else done(cv.toDataURL('image/png'));
    this.say('已导出地图 PNG：' + name + '（' + cv.width + '×' + cv.height + '）');
  }

  // ---- 输入 ----
  mouseDown(ui, mx, my, button, shift) {
    if (this.hopOpen && ui.inputBox) {
      const R = this.hopRect;
      if (!R || mx < R.x || mx > R.x + R.w || my < R.y || my > R.y + R.h) { ui.hideInput(); this.hopOpen = false; }
    }
    if (this.renOpen && ui.inputBox) {
      const R = this.renRect;
      if (!R || mx < R.x || mx > R.x + R.w || my < R.y || my > R.y + R.h) { ui.hideInput(); this.renOpen = false; }
    }
    if (this.mapRenOpen && ui.inputBox) {
      const R = this.mapRenRect;
      if (!R || mx < R.x || mx > R.x + R.w || my < R.y || my > R.y + R.h) { ui.hideInput(); this.mapRenOpen = false; }
    }
    if (button === 2) {
      if (this.menu) { this.menu = null; return; }
      if (this.inMap(mx, my)) { this.openMenu(mx, my); return; }
      return;
    }
    if (button !== 0) return;
    if (this.menu) {
      const hit = (this.menuRects || []).find((r) => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h);
      const id = hit && hit.id;
      if (id) { if (typeof Sound !== 'undefined' && Sound.click) Sound.click(); this.menuAction(id); } else this.menu = null;
      return;
    }
    if (!this.hiddenUI) {
      if (this.panel) {
        const r = (this.panelRects || []).find((r) => mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h);
        if (r && r.act) { if (typeof Sound !== 'undefined' && Sound.click) Sound.click(); r.act(); return; }
        const pr = this.panelBox;
        if (!pr || mx < pr.x || mx > pr.x + pr.w || my < pr.y || my > pr.y + pr.h) this.panel = null;
      }
      const b = this.buttons.find((b) => mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h);
      if (b) { if (typeof Sound !== 'undefined' && Sound.click) Sound.click(); b.onClick(); return; }
    }
    if (this.inMap(mx, my)) this.drag = { mx, my, cx: this.cx, cz: this.cz, moved: false };
  }
  mouseMove(ui, mx, my) {
    const d = this.drag;
    if (!d) return;
    const dx = mx - d.mx, dy = my - d.my;
    if (Math.hypot(dx, dy) > 3) d.moved = true;
    if (d.moved) {
      this.cx = d.cx - dx / this.ppb; this.cz = d.cz - dy / this.ppb;
      this.clampCenter();
    }
  }
  mouseUp(ui, mx, my, button) {
    const d = this.drag; this.drag = null;
    if (d && !d.moved && button === 0 && this.inMap(mx, my)) {
      const hit = (this._wpsDrawn || []).find((k) => Math.hypot(mx - k.x, my - k.y) < 9);
      if (hit && hit.wp) { if (typeof Sound !== 'undefined' && Sound.click) Sound.click(); this.openWpMenu(hit.wp, mx, my); }
    }
  }
  wheel(ui, dy) {
    if (!dy) return;
    const mx = ui.mouse.x, my = ui.mouse.y;
    this.zoomStep(dy < 0 ? 1 : -1, mx, my);
  }
  key(ui, ev) {
    if (ui.inputBox) return false;
    const k = ev.key, g = this.game;
    if (k === 'Escape') {
      if (this.menu) { this.menu = null; return true; }
      if (this.panel) { this.panel = null; return true; }
      if (this.hopOpen) { ui.hideInput(); this.hopOpen = false; return true; }
      if (this.renOpen) { ui.hideInput(); this.renOpen = false; return true; }
      if (this.mapRenOpen) { ui.hideInput(); this.mapRenOpen = false; return true; }
      this.closeScreen(); return true;
    }
    const step = 60 / this.ppb;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') { this.cx -= step; this.clampCenter(); return true; }
    if (k === 'ArrowRight' || k === 'd' || k === 'D') { this.cx += step; this.clampCenter(); return true; }
    if (k === 'ArrowUp' || k === 'w' || k === 'W') { this.cz -= step; this.clampCenter(); return true; }
    if (k === 'ArrowDown' || k === 's' || k === 'S') { this.cz += step; this.clampCenter(); return true; }
    if (k === '+' || k === '=') { this.zoomStep(1); return true; }
    if (k === '-' || k === '_') { this.zoomStep(-1); return true; }
    if (k === 'c' || k === 'C' || k === 'Home') { this.recenter(); return true; }
    if (k === 'v' || k === 'V') { this.cycleDim(); return true; }
    if (k === 'g' || k === 'G') { this.openHop(); return true; }
    if (k === 'h' || k === 'H') { this.hiddenUI = !this.hiddenUI; return true; }
    if (k === 'e' || k === 'E') { this.exportPNG(); return true; }
    if (k === 'b' || k === 'B') { this.createWaypointAtCursor(); return true; }
    if (k === 'n' || k === 'N') { if (!openMapWaypoints(g, this)) this.say('路标管理不可用'); return true; }
    if (k === 'm' || k === 'M') { this.mapDelAsk = null; this.panel = this.panel === 'maps' ? null : 'maps'; return true; }
    if (k === 'o' || k === 'O') { this.toggleCave(); return true; }
    if (k === '[' || k === '【') { if (this.cave) { this.setCaveY(this.caveY - 8); return true; } }
    if (k === ']' || k === '】') { if (this.cave) { this.setCaveY(this.caveY + 8); return true; } }
    return super.key ? super.key(ui, ev) : false;
  }

  // ---- 按钮 ----
  buildButtons(ui) {
    const w = ui.w, h = ui.h, S = 20, G = 2, g = this.game;
    const B = [];
    const mkc = (id, col, row, tip, fn, active) => B.push({ id, x: 4 + col * (S + G), y: h - 4 - S - row * (S + G), w: S, h: S, tip: typeof tip === 'function' ? tip() : tip, onClick: fn, active: !!active });
    mkc('zoomIn', 0, 0, '放大（滚轮上滚 / +）', () => this.zoomStep(1));
    mkc('zoomOut', 0, 1, '缩小（滚轮下滚 / -）', () => this.zoomStep(-1));
    mkc('help', 0, 2, '操作说明（怎么拖动、缩放、加路标）', () => { this.panel = this.panel === 'help' ? null : 'help'; });
    mkc('export', 0, 3, '把整张已探索地图导出为 PNG 图片（E）', () => this.exportPNG());
    mkc('hop', 0, 4, '跳到坐标：点这里输入 X Z 回车（G）', () => this.openHop());
    mkc('cave', 1, 0, () => '洞穴模式：' + (this.cave ? '开（Y=' + this.caveY + '）' : '关') + '，点击开关（O）', () => this.toggleCave(), this.cave);
    mkc('dim', 1, 1, () => '切换维度：现在是 ' + XW_DIM_CN[this.dim] + '（V）', () => this.cycleDim());
    mkc('wps', 1, 2, '路标点：查看 / 跳转 / 开关显示', () => { this.panel = this.panel === 'wps' ? null : 'wps'; }, xwOpt(g, 'wmShowWaypoints', true));
    mkc('players', 1, 3, () => '显示其他玩家：' + (xwOpt(g, 'wmShowPlayers', true) ? '开' : '关') + '（点击切换）', () => this.toggleOpt('wmShowPlayers', true), xwOpt(g, 'wmShowPlayers', true));
    mkc('mobs', 1, 4, () => '生物雷达：' + (xwOpt(g, 'wmShowMobs', true) ? '开' : '关') + '（点击切换）', () => this.toggleOpt('wmShowMobs', true), xwOpt(g, 'wmShowMobs', true));
    mkc('center', 1, 5, '回到玩家位置（C）', () => this.recenter());
    mkc('maps', 0, 5, () => '地图选择：当前「' + xwCurMap(g, this.dim).name + '」，切换 / 新建 / 重命名 / 删除（M）', () => { this.mapDelAsk = null; this.panel = this.panel === 'maps' ? null : 'maps'; }, this.panel === 'maps');
    B.push({ id: 'gear', x: 4, y: 4, w: 22, h: 22, tip: '世界地图设置：地形明暗 / 路标 / 生物 / 坐标…', onClick: () => this.openSettings() });
    B.push({ id: 'close', x: w - 26, y: 4, w: 22, h: 22, tip: '关闭世界地图（Esc）', onClick: () => this.closeScreen() });
    return B;
  }
  drawBtn(c, b, hov) {
    c.fillStyle = b.active ? (hov ? 'rgba(72,112,152,0.96)' : 'rgba(34,62,92,0.92)') : (hov ? 'rgba(64,92,128,0.96)' : 'rgba(12,18,26,0.86)');
    c.fillRect(b.x, b.y, b.w, b.h);
    c.lineWidth = 1;
    c.strokeStyle = hov ? '#FFE27A' : (b.active ? 'rgba(255,226,122,0.78)' : 'rgba(140,165,200,0.58)');
    c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    this.drawIcon(c, b.id, b.x, b.y, b.w, b.h, b.active ? '#FFE27A' : (hov ? '#FFFFFF' : '#DCE8F8'));
  }
  drawIcon(c, id, x, y, w, h, col) {
    c.save();
    const kk = w / 20;
    c.translate(x + w / 2, y + h / 2); c.scale(kk, kk); c.translate(-10, -10);
    c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 1.6; c.lineCap = 'round';
    switch (id) {
      case 'zoomIn': c.fillRect(4, 9, 12, 2); c.fillRect(9, 4, 2, 12); break;
      case 'zoomOut': c.fillRect(4, 9, 12, 2); break;
      case 'help': Font.center(c, '?', 10, 6, col, false); break;
      case 'export':
        c.beginPath(); c.moveTo(10, 3.5); c.lineTo(10, 10.5); c.stroke();
        c.beginPath(); c.moveTo(6, 8); c.lineTo(10, 12.5); c.lineTo(14, 8); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(4.5, 12.5); c.lineTo(4.5, 16); c.lineTo(15.5, 16); c.lineTo(15.5, 12.5); c.stroke();
        break;
      case 'hop':
        c.beginPath(); c.moveTo(3.5, 10); c.lineTo(13, 10); c.stroke();
        c.beginPath(); c.moveTo(11.5, 6); c.lineTo(16.5, 10); c.lineTo(11.5, 14); c.closePath(); c.fill();
        break;
      case 'cave':
        c.beginPath(); c.moveTo(2, 15); c.lineTo(7, 6); c.lineTo(9.5, 10); c.lineTo(13, 4.5); c.lineTo(18, 15); c.closePath(); c.fill();
        c.fillStyle = '#0b1016'; c.beginPath(); c.arc(10, 15.5, 3.1, Math.PI, 0); c.fill();
        break;
      case 'dim': Font.center(c, (XW_DIM_CN[this.dim] || '主')[0], 10, 6, col, false); break;
      case 'wps':
        c.beginPath(); c.arc(10, 8, 3.6, 0, 6.3); c.fill();
        c.beginPath(); c.moveTo(7.4, 10.6); c.lineTo(10, 16.5); c.lineTo(12.6, 10.6); c.closePath(); c.fill();
        c.fillStyle = '#0b1016'; c.beginPath(); c.arc(10, 8, 1.4, 0, 6.3); c.fill();
        break;
      case 'players':
        c.beginPath(); c.arc(10, 7, 2.7, 0, 6.3); c.fill();
        c.beginPath(); c.moveTo(4.5, 16.5); c.quadraticCurveTo(4.5, 11, 10, 11); c.quadraticCurveTo(15.5, 11, 15.5, 16.5); c.closePath(); c.fill();
        break;
      case 'mobs':
        c.fillRect(5, 5, 10, 10);
        c.fillStyle = '#0b1016'; c.fillRect(7, 8, 2, 2); c.fillRect(11, 8, 2, 2); c.fillRect(8, 11, 1.5, 2); c.fillRect(10.5, 11, 1.5, 2);
        break;
      case 'center':
        c.beginPath(); c.arc(10, 10, 5.5, 0, 6.3); c.stroke();
        c.beginPath(); c.arc(10, 10, 2, 0, 6.3); c.fill();
        break;
      case 'maps':
        c.strokeRect(3.5, 6.5, 10, 10);
        c.beginPath(); c.moveTo(6.5, 6.5); c.lineTo(6.5, 3.5); c.lineTo(16.5, 3.5); c.lineTo(16.5, 13.5); c.lineTo(13.5, 13.5); c.stroke();
        c.fillRect(5.5, 9, 6, 1.3); c.fillRect(5.5, 11.8, 4, 1.3);
        break;
      case 'gear':
        for (let i = 0; i < 8; i++) { c.save(); c.translate(10, 10); c.rotate(i * Math.PI / 4); c.fillRect(-1.6, -8.4, 3.2, 3.4); c.restore(); }
        c.beginPath(); c.arc(10, 10, 5.4, 0, 6.3); c.fill();
        c.fillStyle = '#0b1016'; c.beginPath(); c.arc(10, 10, 2.3, 0, 6.3); c.fill();
        break;
      case 'close':
        c.lineWidth = 2; c.beginPath(); c.moveTo(5, 5); c.lineTo(15, 15); c.moveTo(15, 5); c.lineTo(5, 15); c.stroke();
        break;
    }
    c.restore();
  }

  // ---- 绘制：瓦片 / 路标 / 实体 ----
  drawWaypoints(c, g, view) {
    const show = xwOpt(g, 'wmShowWaypoints', true);
    const k = clamp(Number(xwOpt(g, 'wmWaypointScale', 1)) || 1, 0.5, 2);
    const list = [];
    if (show && typeof Waypoints !== 'undefined' && g) {
      let arr = [];
      try { arr = Waypoints.all(g) || []; } catch (e) { arr = []; }
      for (const wp of arr) if (wp && wp.pos && (wp.dim || 'overworld') === this.dim && wp.show !== false) list.push(wp);
    }
    for (const t of XW.tempWps) if (t.wk === this.wk && (t.mk ? t.mk === this.dkey() : t.dim === this.dim)) list.push(t);
    if (g && xwOpt(g, 'wmShowAuto', true)) {
      if (this.dim === 'overworld') {
        const sp = (g.worldMeta && g.worldMeta.spawn) || g.worldSpawn || (g.player && g.player.spawn);
        if (sp && sp.length >= 3) list.push({ name: '世界出生点', pos: [sp[0], sp[1], sp[2]], dim: 'overworld', color: '#FFD24A', auto: 'spawn' });
      }
      const L = g.lastDeath;
      if (L && L.pos && (L.dim || 'overworld') === this.dim) list.push({ name: '上次死亡点', pos: [L.pos[0], L.pos[1], L.pos[2]], dim: L.dim || 'overworld', color: '#FF6060', auto: 'death' });
    }
    this._wpsDrawn = [];
    for (const wp of list) {
      const sx = (wp.pos[0] + 0.5 - view.left) * this.ppb, sy = (wp.pos[2] + 0.5 - view.top) * this.ppb;
      if (sx < -50 || sy < -50 || sx > this._sw + 50 || sy > this._sh + 50) continue;
      const px = Math.round(sx), py = Math.round(sy);
      c.save(); c.translate(px, py); c.scale(k, k);
      if (wp.auto === 'spawn') {
        c.fillStyle = 'rgba(0,0,0,0.8)'; c.beginPath(); c.arc(0, 0, 5.6, 0, 6.3); c.fill();
        c.fillStyle = wp.color || '#FFD24A'; c.beginPath(); c.moveTo(0, -4.8); c.lineTo(4.4, 0); c.lineTo(0, 4.8); c.lineTo(-4.4, 0); c.closePath(); c.fill();
        c.fillStyle = 'rgba(0,0,0,0.85)'; c.beginPath(); c.arc(0, 0, 1.5, 0, 6.3); c.fill();
      } else if (wp.auto === 'death') {
        c.fillStyle = 'rgba(0,0,0,0.8)'; c.beginPath(); c.arc(0, 0, 5.6, 0, 6.3); c.fill();
        c.fillStyle = wp.color || '#FF6060'; c.beginPath(); c.arc(0, 0, 4.2, 0, 6.3); c.fill();
        c.strokeStyle = '#2a0a0a'; c.lineWidth = 1.6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(-2.1, -2.1); c.lineTo(2.1, 2.1); c.moveTo(2.1, -2.1); c.lineTo(-2.1, 2.1); c.stroke();
      } else {
        drawWpSymbol(c, wp.icon, 0, 0, 3.6, wp.color || '#FFD24A');
      }
      const nm = String(wp.name || '路标'), tw = Font.width(nm) + 6;
      c.fillStyle = 'rgba(0,0,0,0.62)'; c.fillRect(7, -5, tw, 11);
      Font.draw(c, nm, 10, -3, wp.color || '#FFD24A', false);
      c.restore();
      this._wpsDrawn.push({ x: px, y: py, wp });
    }
  }
  drawEntities(c, g, view) {
    if (!g.entities || !g.entities.length) return;
    const showP = xwOpt(g, 'wmShowPlayers', true), showM = xwOpt(g, 'wmShowMobs', true);
    if (!showP && !showM) return;
    const w = this._sw, h = this._sh;
    const useIcon = xwOpt(g, 'wmMobStyle', 'icon') !== 'dot';
    const mobK = clamp(Number(xwOpt(g, 'wmMobSize', 0.8)) || 0.8, 0.4, 2);
    const isz = Math.round(14 * mobK);
    for (const e of g.entities) {
      if (!e || e.dead || !e.pos || e === g.player) continue;
      if (typeof ItemEntity !== 'undefined' && (e instanceof ItemEntity || (typeof ExperienceOrb !== 'undefined' && e instanceof ExperienceOrb))) continue;
      const isP = (typeof NetPlayer !== 'undefined' && e instanceof NetPlayer) || (typeof GuestAvatar !== 'undefined' && e instanceof GuestAvatar) || (e.remote && e.name) || e.type === 'player';
      if (isP && !showP) continue;
      if (!isP && !showM) continue;
      const sx = (e.pos[0] - view.left) * this.ppb, sy = (e.pos[2] - view.top) * this.ppb;
      if (sx < -isz || sy < -isz || sx > w + isz || sy > h + isz) continue;
      if (useIcon) {
        let ic = null; try { ic = mmEntityIcon(g, e); } catch (err) { ic = null; }
        if (ic) {
          const ix = Math.round(sx - isz / 2), iy = Math.round(sy - isz / 2);
          c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(ix - 1, iy - 1, isz + 2, isz + 2);
          c.drawImage(ic, ix, iy, isz, isz);
          if (isP && e.name) {
            const nw = Font.width(e.name);
            c.fillStyle = 'rgba(0,0,0,0.6)'; c.fillRect(Math.round(sx - nw / 2 - 2), Math.round(sy + isz / 2 + 1), nw + 4, 10);
            Font.center(c, e.name, sx, sy + isz / 2 + 2, '#9FE0FF', false);
          }
          continue;
        }
      }
      let col = '#7CFC5A', r = 1.8;
      if (isP) { col = '#6FE6FF'; r = 2.4; }
      else {
        const t = (typeof MOB_TYPES !== 'undefined' && e.type && MOB_TYPES[e.type]) || e.T;
        if (t && t.hostile) { col = '#FF5A4A'; r = 2.2; }
        else if (e.type === 'ender_dragon' || e.type === 'wither' || e.type === 'elder_guardian') { col = '#FF35C8'; r = 3; }
      }
      c.fillStyle = '#000'; c.beginPath(); c.arc(sx, sy, r + 0.8, 0, 6.3); c.fill();
      c.fillStyle = col; c.beginPath(); c.arc(sx, sy, r, 0, 6.3); c.fill();
    }
  }
  drawPlayerArrow(c, g, view) {
    const p = g.player; if (!p || !p.pos) return;
    const w = this._sw, h = this._sh;
    const sx = (p.pos[0] - view.left) * this.ppb, sy = (p.pos[2] - view.top) * this.ppb;
    if (sx >= 2 && sy >= 2 && sx <= w - 2 && sy <= h - 2) {
      c.save(); c.translate(sx, sy); c.rotate(-(p.yaw || 0));
      c.beginPath(); c.moveTo(0, -6); c.lineTo(4.2, 4.6); c.lineTo(0, 2.3); c.lineTo(-4.2, 4.6); c.closePath();
      c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(0,0,0,0.9)'; c.stroke();
      c.restore();
    } else {
      // 玩家不在画面里：在屏幕边缘画一个小箭头指向他在哪边
      const dx = sx - w / 2, dy = sy - h / 2;
      const k = Math.min((w / 2 - 12) / Math.max(1, Math.abs(dx)), (h / 2 - 12) / Math.max(1, Math.abs(dy)));
      const px = w / 2 + dx * k, py = h / 2 + dy * k;
      c.save(); c.translate(px, py); c.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      c.beginPath(); c.moveTo(0, -5); c.lineTo(4, 4); c.lineTo(-4, 4); c.closePath();
      c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,0.9)'; c.stroke();
      c.restore();
    }
  }

  // ---- 绘制：面板 / 菜单 / 界面 ----
  drawPanel(c, ui) {
    this.panelRects = []; this.panelBox = null;
    const p = this.panel; if (!p) return;
    const g = this.game, w = this._sw, h = this._sh, mx = ui.mouse.x, my = ui.mouse.y;
    let rows = [], title = '', pw = 160, minW = 0;
    if (p === 'help') {
      title = '世界地图 · 操作说明'; minW = 184;
      rows = [
        ['左键拖动 / WASD / 方向键：平移地图', null],
        ['滚轮 / + - / 左下角 +- 按钮：缩放', null],
        ['C 或 ◎ 按钮：回到玩家位置', null],
        ['V：切换 主世界 / 下界 / 末地；M：多张地图（切换 / 新建 / 改名 / 删除）', null],
        ['G：跳到坐标（输入 X Z 回车）', null],
        ['右键（手机长按）：创建路标 / 复制坐标 / 传送 / 导出', null],
        ['B：在光标处加路标；N：管理路标（筛选 / 改名 / 颜色 / 图标 / 隐藏 / 删除，点名字跳到该路标）', null],
        ['点击路标：居中 / 复制坐标 / 传送 / 改名 / 删除', null],
        ['金色菱形 = 世界出生点；红色叉 = 上次死亡点（设置里可关）', null],
        ['E：导出整张已探索地图为 PNG', null],
        ['O 或洞穴按钮：洞穴模式（Y 层切面，默认跟随玩家层高，[ ] 手动调层）', null],
        ['H：隐藏 / 显示界面；Esc：关闭地图', null],
      ];
      pw = Math.min(w - 8, Math.max(minW, 190));
    } else if (p === 'cave') {
      title = '洞穴模式'; pw = 172;
      rows = [
        ['洞穴模式：' + (this.cave ? '已开启' : '已关闭') + '（点击切换）', () => this.toggleCave()],
        ['跟随玩家层高：' + (this.caveFollow ? '开（Y 跟着你走）' : '关（手动层高）') + '（点击切换）', () => this.toggleCaveFollow()],
        ['▼ 层高降 8 层（当前 Y=' + this.caveY + '）', () => this.setCaveY(this.caveY - 8)],
        ['▲ 层高升 8 层（当前 Y=' + this.caveY + '）', () => this.setCaveY(this.caveY + 8)],
        ['只显示当前维度已加载区块的地下切面', null],
      ];
    } else if (p === 'maps') {
      title = '地图选择 · ' + XW_DIM_CN[this.dim]; pw = 204;
      const d = xwMapsState(g, this.dim), cur = d.list.find((x) => x.id === d.cur) || d.list[0];
      rows.push(['当前地图：' + cur.name + '（点击重命名）', () => this.openMapRename()]);
      rows.push(['＋ 新建一张空地图（这个维度）', () => this.newMap()]);
      for (const mp of d.list) {
        const n = this.wk ? XW.tileCount(this.wk, xwMapDimKey(mp.id, this.dim)) : 0;
        const on = mp.id === cur.id;
        rows.push([(on ? '● ' : '○ ') + mp.name + '（' + n + ' 个区块）', on ? null : () => this.switchMap(mp.id), on ? '#FFE27A' : '#DCE8F8']);
      }
      if (d.list.length > 1) {
        const ask = this.mapDelAsk === cur.id;
        rows.push([ask ? '⚠ 再点一次确认删除「' + cur.name + '」（探索记录一起删掉）' : '删除当前地图「' + cur.name + '」…', () => this.deleteCurrentMap(), ask ? '#FF9090' : '#D8A0A0']);
      }
      rows.push(['每张地图分开记录探索内容，互不影响', null]);
    } else if (p === 'wps') {
      title = '路标点 · ' + XW_DIM_CN[this.dim]; pw = 178;
      rows.push(['显示路标点：' + (xwOpt(g, 'wmShowWaypoints', true) ? '开' : '关') + '（点击切换）', () => this.toggleOpt('wmShowWaypoints', true)]);
      const arr = [];
      try { for (const wp of (Waypoints.all(g) || [])) if (wp && wp.pos && (wp.dim || 'overworld') === this.dim && wp.show !== false) arr.push(wp); } catch (e) { }
      for (const wp of arr.slice(0, 8)) rows.push(['● ' + (wp.name || '路标') + '  (' + Math.floor(wp.pos[0]) + ', ' + Math.floor(wp.pos[2]) + ')', () => { this.cx = wp.pos[0] + 0.5; this.cz = wp.pos[2] + 0.5; this.panel = null; this.say('已跳到路标「' + (wp.name || '路标') + '」'); }, wp.color || '#FFD24A']);
      const isMine = (t) => t.wk === this.wk && (t.mk ? t.mk === this.dkey() : t.dim === this.dim);
      const temps = XW.tempWps.filter(isMine);
      if (temps.length) rows.push(['清除临时路标（' + temps.length + ' 个）', () => { XW.tempWps = XW.tempWps.filter((t) => !isMine(t)); this.say('已清除临时路标'); }]);
      if (typeof WaypointScreen !== 'undefined') rows.push(['管理全部路标（改名 / 颜色 / 隐藏 / 删除，可翻页）…', () => { if (!openMapWaypoints(g, this)) { const ws = new WaypointScreen(g); ws.parent = this; g.ui.open(ws); } }]);
      if (!arr.length) rows.push(['（这个维度还没有路标，右键地图可以创建）', null]);
    }
    for (const r of rows) pw = Math.max(pw, Font.width(r[0]) + 18);
    pw = Math.min(w - 8, Math.max(100, pw));
    const rowH = 12, ph = 16 + rows.length * rowH + 6;
    let x = 52, y = Math.max(28, h - 46 - ph); // 底部留出提示条的位置，避免互相压住
    if (x + pw > w - 4) x = 4;
    c.fillStyle = 'rgba(8,13,22,0.93)'; c.fillRect(x, y, pw, ph);
    c.strokeStyle = 'rgba(150,175,210,0.62)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, pw - 1, ph - 1);
    Font.draw(c, fitText(title, pw - 10), x + 6, y + 4, '#FFE27A', false);
    let ry = y + 16;
    for (const r of rows) {
      const act = r[1], col = r[2], rw = pw - 8, rx = x + 4;
      const hov = act && mx >= rx && mx < rx + rw && my >= ry - 1 && my < ry + rowH - 1;
      if (act) { c.fillStyle = hov ? 'rgba(62,88,122,0.92)' : 'rgba(24,34,48,0.6)'; c.fillRect(rx, ry - 1, rw, rowH); this.panelRects.push({ x: rx, y: ry - 1, w: rw, h: rowH, act }); }
      Font.draw(c, fitText(r[0], rw - 4), rx + 2, ry, act ? (hov ? '#FFFFFF' : (col || '#DCE8F8')) : '#98A6B8', false);
      ry += rowH;
    }
    this.panelBox = { x, y, w: pw, h: ph };
  }
  drawMenu(c, ui) {
    this.menuRects = [];
    const m = this.menu; if (!m) return;
    const labels = m.items.map((id) => XW_MENU_LABEL[id] || id);
    let mw = 0; for (const l of labels) mw = Math.max(mw, Font.width(l)); mw += 16;
    const ih = 13, mh = m.items.length * ih + 4;
    const x = clamp(Math.round(m.mx), 2, Math.max(2, this._sw - mw - 2)), y = clamp(Math.round(m.my), 2, Math.max(2, this._sh - mh - 2));
    c.fillStyle = 'rgba(8,12,20,0.95)'; c.fillRect(x, y, mw, mh);
    c.strokeStyle = 'rgba(170,190,220,0.72)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, mw - 1, mh - 1);
    m.items.forEach((id, i) => {
      const iy = y + 2 + i * ih, mx = ui.mouse.x, my = ui.mouse.y;
      const hov = mx >= x && mx < x + mw && my >= iy && my < iy + ih;
      if (hov) { c.fillStyle = 'rgba(64,96,136,0.95)'; c.fillRect(x + 1, iy, mw - 2, ih); }
      Font.draw(c, labels[i], x + 8, iy + 2, hov ? '#FFFFFF' : (id === 'tp' ? '#9FE0FF' : '#E0E8F4'), false);
      this.menuRects.push({ x, y: iy, w: mw, h: ih, id });
    });
  }

  // ---- 主绘制 ----
  draw(ui) {
    const g = this.game, c = ui.ctx, w = ui.w, h = ui.h;
    c.save();
    c.imageSmoothingEnabled = false;
    c.fillStyle = '#0b1016'; c.fillRect(0, 0, w, h);
    const inPlay = !!(g && g.state === 'play' && g.world);
    if (inPlay) this.wk = xwWorldKey(g);
    if (inPlay && g.worldMeta) { const dm = xwMapsState(g, this.dim); if (!dm.list.some((x) => x.id === this.mapId)) this.mapId = dm.cur; }
    if (inPlay && this.wk) XW.ensure(this.wk, this.dkey());
    this._sw = w; this._sh = h;
    const view = { left: this.cx - (w / 2) / this.ppb, top: this.cz - (h / 2) / this.ppb };
    view.right = view.left + w / this.ppb; view.bottom = view.top + h / this.ppb;
    this._view = view;
    const live = inPlay && (g.dim || 'overworld') === this.dim;
    if (this.cave && live && this.caveFollow && g.player && g.player.pos) {
      const b = this.caveBounds();
      const cy = clamp(Math.round(g.player.pos[1] + xwDimMinY(this.dim, g)), b.lo, b.hi);
      if (cy !== this.caveY) this.caveY = cy;
    }
    const mode = xwOpt(g, 'wmLighting', 'slopes');
    const cx0 = Math.floor(view.left / 16), cx1 = Math.floor((view.right - 1e-6) / 16);
    const cz0 = Math.floor(view.top / 16), cz1 = Math.floor((view.bottom - 1e-6) / 16);
    if (this.cave && live) XW.caveTick(g, this.caveY, cx0, cx1, cz0, cz1, 3.5);
    let drawn = 0;
    if (cx1 - cx0 < 400 && cz1 - cz0 < 400) {
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
        let tile = null;
        if (this.cave) { if (live) { const ch = g.world.getChunk(cx, cz); if (ch) tile = XW.cavePeek(g.world, this.dim, ch, this.caveY); } }
        else if (this.wk) tile = XW.tiles.get(XW.key(this.wk, this.dkey(), cx, cz));
        if (!tile) continue;
        const cv = XW.buildCanvas(tile, mode);
        const sx = Math.round((cx * 16 - view.left) * this.ppb), ex = Math.round(((cx + 1) * 16 - view.left) * this.ppb);
        const sy = Math.round((cz * 16 - view.top) * this.ppb), ey = Math.round(((cz + 1) * 16 - view.top) * this.ppb);
        c.drawImage(cv, sx, sy, Math.max(1, ex - sx), Math.max(1, ey - sy)); drawn++;
      }
    }
    this._tilesDrawn = drawn;
    // 区块网格
    if (xwOpt(g, 'wmGrid', false) && !this.cave && this.ppb >= 0.5) {
      c.strokeStyle = 'rgba(255,255,255,0.10)'; c.lineWidth = 1; c.beginPath();
      for (let cx = cx0; cx <= cx1 + 1; cx++) { const sx = Math.round((cx * 16 - view.left) * this.ppb) + 0.5; c.moveTo(sx, 0); c.lineTo(sx, h); }
      for (let cz = cz0; cz <= cz1 + 1; cz++) { const sy = Math.round((cz * 16 - view.top) * this.ppb) + 0.5; c.moveTo(0, sy); c.lineTo(w, sy); }
      c.stroke();
    }
    // 路标点 / 实体 / 玩家箭头
    this.drawWaypoints(c, g, view);
    if (live) { this.drawEntities(c, g, view); this.drawPlayerArrow(c, g, view); }
    // 空地图提示
    if (!this.cave && drawn === 0 && this.wk && XW.tileCount(this.wk, this.dkey()) === 0) {
      Font.center(c, '这里还没有探索过的地图', w / 2, h / 2 - 22, '#E8F0FF');
      Font.center(c, '在游戏里走动、飞行、坐船时，地图会自动把去过的地方画下来', w / 2, h / 2 - 8, '#A8B8CC');
      Font.center(c, '记录会自动保存，下次打开还在（F7 随时打开）', w / 2, h / 2 + 6, '#A8B8CC');
    } else if (this.cave && drawn === 0) {
      Font.center(c, '洞穴模式：附近还没有已加载的区块', w / 2, h - 46, '#FFB060');
      Font.center(c, '回到游戏靠近那里，或再点一次洞穴按钮关闭', w / 2, h - 32, '#A8B8CC');
    }
    // 界面
    this.buttons = this.buildButtons(ui);
    const mx = ui.mouse.x, my = ui.mouse.y;
    let hoverId = null;
    if (!this.hiddenUI) {
      // 顶部标题
      const mapName = xwCurMap(g, this.dim).name || '';
      const mapSuf = (this.mapId !== 'm0' && mapName) ? ' · ' + mapName : '';
      const title = fitText('世界地图 · ' + XW_DIM_CN[this.dim] + mapSuf + (this.cave ? ' · 洞穴 Y=' + this.caveY : ''), w - 70);
      const tw = Font.width(title);
      c.fillStyle = 'rgba(8,12,18,0.68)'; c.fillRect(Math.round(w / 2 - tw / 2 - 8), 1, tw + 16, 14);
      Font.center(c, title, w / 2, 4, '#FFE27A');
      if (!live && inPlay) Font.center(c, '当前角色在 ' + XW_DIM_CN[g.dim || 'overworld'] + '，这里显示的是 ' + XW_DIM_CN[this.dim] + ' 已记录的地图', w / 2, 17, '#FFB060');
      if (this.cave) Font.center(c, '洞穴模式只显示已加载区块的地下切面（Y=' + this.caveY + (this.caveFollow ? '，跟随玩家层高' : '，手动层高') + '）', w / 2, live ? 17 : 28, '#FFB060');
      for (const b of this.buttons) {
        const hov = mx >= b.x && mx < b.x + b.w && my >= b.y && my < b.y + b.h;
        if (hov) hoverId = b.id;
        this.drawBtn(c, b, hov);
      }
      // 右下角：光标坐标 + 缩放
      const lines = [];
      if (this.inMap(mx, my)) {
        const wp = this.screenToWorld(mx, my), bx = Math.floor(wp.x), bz = Math.floor(wp.z);
        let yw = null, biome = '';
        if (live && g.world && g.world.isLoaded(bx, bz)) {
          yw = g.world.surfaceY(bx, bz) + (g.world.minY || 0);
          if (this.dim === 'overworld' && g.world.column && g.world.biomeOf) {
            const ck = bx + ',' + bz;
            if (this._biomeCk !== ck) {
              this._biomeCk = ck;
              try { const nm = g.world.biomeOf(g.world.column(bx, bz)); this._biomeName = nm ? ((typeof SM_BIOME_CN !== 'undefined' && SM_BIOME_CN[nm]) || nm) : ''; } catch (e) { this._biomeName = ''; }
            }
            biome = this._biomeName || '';
          }
        }
        if (yw === null) { const sy = this.storedWorldY(bx, bz); if (sy !== null) yw = sy; }
        if (xwOpt(g, 'wmShowCoords', true)) {
          lines.push(yw !== null ? ('X: ' + bx + '   Y: ' + Math.round(yw) + '   Z: ' + bz + (biome ? '  ·  ' + biome : '')) : ('X: ' + bx + '   Z: ' + bz + '  ·  未探索'));
        }
      }
      const zoomTxt = this.ppb >= 1 ? ('缩放 ' + this.ppb + ' 像素/格') : ('缩放 1 像素=' + (1 / this.ppb).toFixed(1) + ' 格');
      lines.push(zoomTxt);
      let ly = h - 12 - lines.length * 11 + 1;
      for (const t of lines) {
        const lw = Font.width(t), lx = w - 4 - lw;
        c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(lx - 3, ly - 1, lw + 6, 11);
        Font.draw(c, t, lx, ly, '#E8F0FF', false);
        ly += 11;
      }
    } else {
      Font.center(c, '按 H 显示界面', w - 50, h - 12, 'rgba(200,210,225,0.55)', false);
    }
    // 面板 / 菜单 / 输入框 / 提示
    this.drawPanel(c, ui);
    this.drawMenu(c, ui);
    if (this.hopOpen && this.hopRect) {
      const R = this.hopRect;
      c.strokeStyle = '#FFE27A'; c.lineWidth = 1; c.strokeRect(R.x - 1.5, R.y - 1.5, R.w + 3, R.h + 3);
    }
    if (this.renOpen && this.renRect) {
      const R = this.renRect;
      c.fillStyle = 'rgba(8,12,20,0.9)'; c.fillRect(R.x - 2, R.y - 2, R.w + 4, R.h + 4);
      c.strokeStyle = '#FFE27A'; c.lineWidth = 1; c.strokeRect(R.x - 1.5, R.y - 1.5, R.w + 3, R.h + 3);
      const rh2 = '重命名路标（回车确认）', rhtw = Font.width(rh2) + 10;
      c.fillStyle = 'rgba(8,12,20,0.9)'; c.fillRect(w / 2 - rhtw / 2, R.y - 15, rhtw, 12);
      Font.center(c, rh2, w / 2, R.y - 13, '#FFE27A', false);
    }
    const dt = performance.now() - this.toastAt;
    if (this.toast && dt < 2800) {
      const a = dt < 2200 ? 1 : 1 - (dt - 2200) / 600;
      const tw = Font.width(this.toast) + 12, tx = Math.round(w / 2 - tw / 2), ty = h - 30;
      c.save(); c.globalAlpha = Math.max(0, a);
      c.fillStyle = 'rgba(8,12,20,0.86)'; c.fillRect(tx, ty, tw, 14);
      Font.center(c, this.toast, w / 2, ty + 3, '#FFFF88', false);
      c.restore();
    }
    // 悬停提示
    if (!this.hiddenUI && !this.panel && !this.menu && !this.hopOpen && !this.renOpen) {
      if (hoverId) {
        const b = this.buttons.find((x) => x.id === hoverId);
        if (b && b.tip) ui.tooltip([{ text: b.tip }], mx, my);
      } else {
        const hit = (this._wpsDrawn || []).find((k) => Math.hypot(mx - k.x, my - k.y) < 9);
        if (hit) {
          const wp = hit.wp, yw = wp.pos[1] + this.dimMinY();
          const ls = [{ text: wp.name || '路标', color: wp.color || '#FFD24A' }, { text: 'X: ' + Math.floor(wp.pos[0]) + '   Y: ' + Math.round(yw) + '   Z: ' + Math.floor(wp.pos[2]) }];
          if (!wp.auto && wp.icon && typeof WP_ICON_CN !== 'undefined' && WP_ICON_CN[wp.icon]) ls.push({ text: '图标：' + WP_ICON_CN[wp.icon], color: '#A8B8CC' });
          if (wp.auto === 'spawn') ls.push({ text: '世界出生点：重生后回到这里', color: '#A8B8CC' });
          else if (wp.auto === 'death') ls.push({ text: '上次死亡的位置（5 分钟内回到那里可捡回掉落物）', color: '#A8B8CC' });
          else if (wp.temp) ls.push({ text: '临时路标：只在这次游戏里显示', color: '#FF99FF' });
          ls.push({ text: '点击打开操作菜单（居中 / 复制 / 传送 / 改名 / 删除）', color: '#A8B8CC' });
          ui.tooltip(ls, mx, my);
        }
      }
    }
    c.restore();
  }
}

// 从世界地图进来管理路标：关闭 / 完成 / 返回时重新打开刚才的世界地图（保留维度、中心、缩放、洞穴）
class MapWaypointScreen extends WaypointScreen {
  constructor(game, map) { super(game); this.map = map; this.jump = null; this.title = '路标 · 点名字跳到路标'; }
  // 点名字：关掉路标管理后回到世界地图并居中到这个路标（如果路标在别的维度，顺便切过去）
  goto(wp) {
    if (!wp || !this.map) return;
    this.jump = { dim: (typeof XW_DIMS !== 'undefined' && XW_DIMS.includes(wp.dim)) ? wp.dim : this.map.dim, x: wp.pos[0], z: wp.pos[2] };
    this.game.ui.hideInput();
    this.game.ui.close();
  }
  close() {
    const m = this.map, jp = this.jump; this.map = null; this.jump = null;
    if (!m || m.closed) return;
    const g = this.game;
    setTimeout(() => {
      try {
        if (g.state !== 'play' || !g.world || !g.ui || g.ui.screen) return;
        if (jp) g.ui.open(new WorldMapScreen(g, m.parent, { dim: jp.dim, pos: [jp.x, jp.z], zoom: XW_DEF_ZOOM, cave: false, caveY: m.caveY }));
        else {
          const zi = XW_ZOOMS.indexOf(m.ppb);
          g.ui.open(new WorldMapScreen(g, m.parent, { dim: m.dim, pos: [m.cx, m.cz], zoom: zi < 0 ? XW_DEF_ZOOM : zi, cave: m.cave, caveY: m.caveY }));
        }
      } catch (e) { }
    }, 0);
  }
}
function openMapWaypoints(g, map) {
  if (typeof MapWaypointScreen === 'undefined') return false;
  g.ui.open(new MapWaypointScreen(g, map));
  return true;
}

// ============================== 世界地图设置页 ==============================
class WorldMapSettingsScreen extends OptionsListScreen {
  constructor(game, parent) { super(game, parent, '世界地图设置', 'worldmap'); this.titleY = 12; }
  options() {
    const g = this.game, s = g.settings || (g.settings = {}), onoff = (v) => v ? '开' : '关';
    const bt = (label, fn, extra) => ({ label, onClick: () => { fn(); g.saveSettings(); }, ...extra });
    const sl = (label, val, set, tip) => ({ slider: true, wide: true, value: val, label, onChange: (v) => { set(v); g.saveSettings(); }, tip });
    const lighting = () => xwOpt(g, 'wmLighting', 'slopes') === 'vanilla' ? '原版平面（无明暗）' : '立体坡面明暗';
    const wpScale = () => clamp(Number(xwOpt(g, 'wmWaypointScale', 1)) || 1, 0.5, 2);
    const mobSize = () => clamp(Number(xwOpt(g, 'wmMobSize', 0.8)) || 0.8, 0.4, 2);
    return [
      bt(() => '地形明暗：' + lighting(), () => { s.wmLighting = xwOpt(g, 'wmLighting', 'slopes') === 'vanilla' ? 'slopes' : 'vanilla'; }, { wide: true, tip: ['立体坡面明暗（默认）：像 Xaero 世界地图那样的山坡阴影，山地起伏更立体', '原版平面（无明暗）：和游戏里手持地图一样的纯色'] }),
      bt(() => '区块网格：' + onoff(xwOpt(g, 'wmGrid', false)), () => { s.wmGrid = !xwOpt(g, 'wmGrid', false); }, { wide: true, tip: ['每 16×16 方块画一条淡线，方便数区块（缩得太小不画）'] }),
      bt(() => '显示路标点：' + onoff(xwOpt(g, 'wmShowWaypoints', true)), () => { s.wmShowWaypoints = !xwOpt(g, 'wmShowWaypoints', true); }, { wide: true, tip: ['在地图上显示路标点（B 添加 / N 管理；点击路标可居中 / 复制 / 传送 / 改名 / 删除）'] }),
      bt(() => '显示出生点与死亡点：' + onoff(xwOpt(g, 'wmShowAuto', true)), () => { s.wmShowAuto = !xwOpt(g, 'wmShowAuto', true); }, { wide: true, tip: ['自动标出世界出生点（金色菱形）和上次死亡点（红色叉）', '关掉后只显示你手动加的路标'] }),
      bt(() => '洞穴模式层高跟随玩家：' + onoff(xwOpt(g, 'wmCaveFollow', true)), () => {
        s.wmCaveFollow = !xwOpt(g, 'wmCaveFollow', true);
        if (this.parent && typeof WorldMapScreen !== 'undefined' && this.parent instanceof WorldMapScreen) this.parent.caveFollow = s.wmCaveFollow;
      }, { wide: true, tip: ['打开洞穴模式时，Y 层切面自动跟着你当前所在高度走（往下挖就跟着往下）', '关掉后固定用上次的层高，[ ] 键可手动调（按 [ ] 会自动切到手动）'] }),
      sl(() => '路标文字大小：' + Math.round(wpScale() * 100) + '%', (wpScale() - 0.5) / 1.5, (v) => { s.wmWaypointScale = Math.round((0.5 + v * 1.5) * 20) / 20; }, ['50% ～ 200%，默认 100%']),
      bt(() => '显示其他玩家：' + onoff(xwOpt(g, 'wmShowPlayers', true)), () => { s.wmShowPlayers = !xwOpt(g, 'wmShowPlayers', true); }, { wide: true, tip: ['联机时在地图上标出其他玩家（头像 + 名字）'] }),
      bt(() => '生物雷达：' + onoff(xwOpt(g, 'wmShowMobs', true)), () => { s.wmShowMobs = !xwOpt(g, 'wmShowMobs', true); }, { wide: true, tip: ['显示附近生物（生物图标或红绿圆点）', '末影龙 / 凋灵 / 远古守卫者等 Boss 用粉紫色标出'] }),
      bt(() => '生物显示方式：' + (xwOpt(g, 'wmMobStyle', 'icon') === 'dot' ? '圆点（红绿）' : '生物图标'), () => { s.wmMobStyle = xwOpt(g, 'wmMobStyle', 'icon') === 'dot' ? 'icon' : 'dot'; }, { wide: true, tip: ['生物图标（默认）：把每种生物的头像画在地图上', '圆点（红绿）：敌对红色、动物绿色、其他玩家青色的小圆点'] }),
      sl(() => '生物图标大小：' + Math.round(mobSize() * 100) + '%', (mobSize() - 0.4) / 1.6, (v) => { s.wmMobSize = Math.round((0.4 + v * 1.6) * 20) / 20; }, ['世界地图上生物头像的大小：40% ～ 200%，默认 80%']),
      bt(() => '显示光标坐标：' + onoff(xwOpt(g, 'wmShowCoords', true)), () => { s.wmShowCoords = !xwOpt(g, 'wmShowCoords', true); }, { wide: true, tip: ['右下角显示鼠标指着的位置的 X / Y / Z 坐标和群系'] }),
      bt('打开种子地图（按种子看群系 / 3D 实景）…', () => { if (typeof openSeedMap === 'function') openSeedMap(g, this.parent); else g.ui.open(new SeedMapScreen(g, this.parent)); }, { wide: true, tip: ['种子地图：输入种子直接查看群系与地形（2D 群系图 ⇄ 3D 实景、定位结构）', '和按探索记录的世界地图不是同一个，两样都能在「地图模组」里打开'] }),
      bt('选择地图（切换 / 新建 / 重命名 / 删除）…', () => {
        const pm = this.parent;
        if (typeof WorldMapScreen !== 'undefined' && pm instanceof WorldMapScreen) { pm.panel = 'maps'; pm.mapDelAsk = null; g.ui.open(pm); }
        else g.ui.message('按 M 也能打开地图选择', '#FFFF80');
      }, { wide: true, tip: ['同一维度可以有多张地图：比如主世界用默认地图，再新建一张专门记矿洞/基地的地图，各自记录探索内容', '在世界地图里按 M 或点左下角地图按钮也能打开'] }),
      bt('打开地图模组设置（小地图 + 世界地图）…', () => { g.ui.open(new DevMinimapScreen(g, this.parent)); }, { wide: true, tip: ['小地图：开关、位置、大小、缩放、生物显示方式与图标大小等'] }),
      bt('恢复世界地图默认设置', () => {
        s.wmLighting = 'slopes'; s.wmGrid = false; s.wmShowWaypoints = true; s.wmShowAuto = true; s.wmCaveFollow = true; s.wmWaypointScale = 1; s.wmShowPlayers = true; s.wmShowMobs = true; s.wmMobStyle = 'icon'; s.wmMobSize = 0.8; s.wmShowCoords = true;
        if (this.parent && typeof WorldMapScreen !== 'undefined' && this.parent instanceof WorldMapScreen) this.parent.caveFollow = true;
        g.ui.message('世界地图设置已恢复默认', '#FFFF55');
        this.layout();
      }, { wide: true }),
    ];
  }
  place() {
    super.place();
    const u = this.game.ui, cx = u.w / 2;
    this.widgets.push({ x: cx - 135, y: u.h - 27, w: 24, h: 20, label: '↑', onClick: () => { this.scroll -= 75; this.place(); } });
    this.widgets.push({ x: cx + 111, y: u.h - 27, w: 24, h: 20, label: '↓', onClick: () => { this.scroll += 75; this.place(); } });
  }
  drawExtra(ui) {
    OptionsListScreen.prototype.drawExtra.call(this, ui);
    Font.center(ui.ctx, fitText('改完立刻在世界地图里生效 · 上下箭头按钮翻页', ui.w - 10), ui.w / 2, 22, '#FFFF80');
  }
}

// ============================== 入口 ==============================
function openWorldMap(g, parent, opts) {
  if (!g || !g.ui) return false;
  if (g.state !== 'play' || !g.world) {
    try { g.ui.message('进入世界后才能打开世界地图', '#FFAA00'); } catch (e) { }
    return false;
  }
  g.ui.open(new WorldMapScreen(g, parent || null, opts));
  return true;
}

// 游玩时每帧顺手记录已加载区块（放在原 HUD 绘制之后）
(() => {
  if (typeof UI === 'undefined' || UI.__wmHud) return;
  UI.__wmHud = true;
  const hud = UI.prototype.drawHUD;
  UI.prototype.drawHUD = function () {
    const r = hud.apply(this, arguments);
    try {
      const g = this.game;
      if (g && g.state === 'play' && g.world && g.player && g.player.pos) {
        const sc = this.screen;
        XW.tick(g, (typeof WorldMapScreen !== 'undefined' && sc instanceof WorldMapScreen) ? 5 : 2.5);
      }
    } catch (e) { }
    return r;
  };
})();

// 删除世界存档时，把这个世界记录的世界地图一起删掉
(() => {
  if (typeof DB === 'undefined' || !DB || DB.__wmHook || typeof DB.deleteWorld !== 'function') return;
  DB.__wmHook = true;
  const del = DB.deleteWorld.bind(DB);
  DB.deleteWorld = async function (id) {
    const r = await del(id);
    try { await XWDB.delPrefix(String(id) + '|'); } catch (e) { }
    return r;
  };
})();

// 关页面 / 切后台时把还没写完的瓦片刷进去
try {
  addEventListener('pagehide', () => { try { XW.flush(); } catch (e) { } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { try { XW.flush(); } catch (e) { } } });
} catch (e) { }

if (typeof window !== 'undefined') {
  window.XW = XW; window.WorldMapScreen = WorldMapScreen; window.WorldMapSettingsScreen = WorldMapSettingsScreen; window.MapWaypointScreen = MapWaypointScreen; window.openWorldMap = openWorldMap; window.openMapWaypoints = openMapWaypoints;
}