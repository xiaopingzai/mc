'use strict';
// ---------------------------------------------------------------------------
// 数据包结构（data/<ns>/structure/*.nbt）
//  - .nbt 是二进制，localStorage 放不下：按包存进 IndexedDB（mcjs-dp-data / struct）
//  - /place structure <ns:路径> [x y z] [旋转]，旋转接受 0/90/180/270
//  - 结构里带 LootTable 的箱子：数据包的战利品表直接结算，原版的表交给内置 Loot.fill
// ---------------------------------------------------------------------------
const DPS_DB = 'mcjs-dp-data';
const DPS_STORE = 'struct';

function dpsIdb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('这个浏览器不支持 IndexedDB'));
    const r = indexedDB.open(DPS_DB, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(DPS_STORE)) {
        const os = db.createObjectStore(DPS_STORE, { keyPath: 'key' });
        os.createIndex('pack', 'pack');
      }
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('无法打开数据包结构库'));
  });
}
function dpsTx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DPS_STORE, mode), os = tx.objectStore(DPS_STORE);
    let out;
    try { out = fn(os); } catch (e) { reject(e); return; }
    tx.oncomplete = () => resolve(out && out._req ? out._req.result : out);
    tx.onerror = () => reject(tx.error || new Error('结构库读写失败'));
    tx.onabort = () => reject(tx.error || new Error('结构库读写取消'));
  });
}

const DPStruct = {
  cache: new Map(),
  // 覆盖一个包的全部结构（导入同名包时会先清掉旧的）
  async putPack(pack, bins) {
    const db = await dpsIdb();
    try {
      await dpsTx(db, 'readwrite', (os) => {
        const idx = os.index('pack'), q = idx.openCursor(IDBKeyRange.only(pack));
        q.onsuccess = () => { const c = q.result; if (c) { c.delete(); c.continue(); } };
      });
      for (const b of bins) {
        const n = b.w * b.h * b.d, ids = new Int16Array(n), metas = new Int16Array(n);
        for (let i = 0; i < n; i++) { const c = b.cells[i] || [0, 0]; ids[i] = c[0] | 0; metas[i] = c[1] | 0; }
        const rec = { key: b.id, pack, w: b.w, h: b.h, d: b.d, ids, metas, loot: b.loot || [] };
        await dpsTx(db, 'readwrite', (os) => { os.put(rec); });
        this.cache.set(b.id, rec);
      }
    } finally { try { db.close(); } catch (e) { } }
  },
  async delPack(pack) {
    const db = await dpsIdb();
    try {
      await dpsTx(db, 'readwrite', (os) => {
        const idx = os.index('pack'), q = idx.openCursor(IDBKeyRange.only(pack));
        q.onsuccess = () => { const c = q.result; if (c) { this.cache.delete(c.value.key); c.delete(); c.continue(); } };
      });
    } finally { try { db.close(); } catch (e) { } }
  },
  async get(id) {
    if (this.cache.has(id)) return this.cache.get(id);
    const db = await dpsIdb();
    try {
      const rec = await dpsTx(db, 'readonly', (os) => ({ _req: os.get(id) }));
      if (rec) this.cache.set(id, rec);
      return rec || null;
    } finally { try { db.close(); } catch (e) { } }
  },
  async keys() {
    try {
      const db = await dpsIdb();
      try { return (await dpsTx(db, 'readonly', (os) => ({ _req: os.getAllKeys() }))) || []; }
      finally { try { db.close(); } catch (e) { } }
    } catch (e) { return []; }
  },
  has(id) { return this.cache.has(id); },
  // 启动时把启用包的结构读进内存（重启浏览器后 /place 仍然可用）
  async warm(dpm) {
    try {
      const db = await dpsIdb();
      let all = [];
      try { all = (await dpsTx(db, 'readonly', (os) => ({ _req: os.getAll() }))) || []; }
      finally { try { db.close(); } catch (e) { } }
      this.cache.clear();
      const on = new Set(dpm.enabled().map((p) => p.name));
      for (const rec of all) if (on.has(rec.pack)) this.cache.set(rec.key, rec);
    } catch (e) { }
  },
  // 把结构贴到世界：pos 是结构的最小角（西北下角），rot 0..3 对应 0/90/180/270
  async place(g, id, x, y, z, rot) {
    const st = await this.get(id);
    if (!st) throw new Error('没有结构「' + id + '」');
    const w = g.world, ow = st.w | 0, od = st.d | 0, oh = st.h | 0;
    const r = (((rot | 0) % 4) + 4) % 4;
    const tw = (r === 1 || r === 3) ? od : ow, td = (r === 1 || r === 3) ? ow : od;
    const toLocal = (i, k) => {
      if (r === 1) return [k, ow - 1 - i];
      if (r === 2) return [ow - 1 - i, od - 1 - k];
      if (r === 3) return [od - 1 - k, i];
      return [i, k];
    };
    let placed = 0, skipped = 0;
    for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) for (let k = 0; k < od; k++) {
      const idx = (j * od + k) * ow + i;
      const bid = st.ids[idx];
      if (!bid) continue;
      const [tx, tz] = toLocal(i, k);
      const X = x + tx, Y = y + j, Z = z + tz;
      if (!w.getChunk(X >> 4, Z >> 4)) { skipped++; continue; }
      if (w.setBlock(X, Y, Z, bid, st.metas[idx], 2)) placed++;
    }
    if (g.flushMesh) g.flushMesh();
    // 结构里记了 LootTable 的箱子
    let looted = 0;
    for (const e of (st.loot || [])) {
      const lx = e[0] | 0, ly = e[1] | 0, lz = e[2] | 0, lt = String(e[3] || '');
      const [tx, tz] = toLocal(lx, lz);
      const X = x + tx, Y = y + ly, Z = z + tz;
      const key = lt.replace(/^minecraft:/, '');
      if (!key || !g.getBlockEntity) continue;
      const be = g.getBlockEntity(X, Y, Z, 'chest');
      if (!be) continue;
      if (typeof DPLoot !== 'undefined' && DPLoot.has(key)) DPLoot.fillChest(g, be, X, Y, Z, key);
      else if (be.type === 'chest') be.loot = key;
      looted++;
    }
    return { placed, skipped, looted, w: tw, h: oh, d: td };
  },
};

// ---- /place feature -----------------------------------------------------------------------------
// A live world wrapper for Features.placeCF / placePF. The worldgen Region works on chunks that are still
// in the feature stage; here the chunk is already final and only exists as World, so adapt the same small
// Region interface (vanilla y coordinates; internal World y = y - world.minY) to the real world.
const DP_BIOME_EN = {
  '海洋': 'ocean', '沙滩': 'beach', '平原': 'plains', '森林': 'forest', '桦木森林': 'birch_forest',
  '针叶林': 'taiga', '雪原': 'snowy_plains', '沙漠': 'desert', '山地': 'windswept_hills', '河流': 'river',
  '雪山': 'snowy_peaks', '冻洋': 'frozen_ocean', '下界荒地': 'nether_wastes', '末地': 'the_end', '虚空': 'the_void',
};
function dpLiveRegion(g, world) {
  const off = world.minY || 0, minY = off, maxY = off + HEIGHT;
  let leaves = null;
  try { leaves = Features.tagSet('leaves'); } catch (e) { leaves = new Set(); }
  const matches = (type, id) => {
    if (!id) return false;
    const b = BLOCKS[id];
    switch (type) {
      case 'WORLD_SURFACE_WG': case 'WORLD_SURFACE': return true;
      case 'OCEAN_FLOOR_WG': case 'OCEAN_FLOOR': return !!b && b.solid && !IS_FLUID[id];
      case 'MOTION_BLOCKING': return !!b && (b.solid || IS_FLUID[id]);
      case 'MOTION_BLOCKING_NO_LEAVES': return !!b && (b.solid || IS_FLUID[id]) && !leaves.has(id);
    }
    return true;
  };
  const R = {
    w: world, minY, maxY, changed: 0,
    id(x, y, z) { const iy = y - off; return iy < 0 || iy >= HEIGHT ? 0 : world.getBlock(x, iy, z); },
    meta(x, y, z) { const iy = y - off; return iy < 0 || iy >= HEIGHT ? 0 : world.getMeta(x, iy, z); },
    isAir(x, y, z) { return R.id(x, y, z) === 0; },
    canWrite(x, y, z) { const iy = y - off; return iy >= 0 && iy < HEIGHT && !!world.getChunk(x >> 4, z >> 4); },
    set(x, y, z, id, meta = 0) {
      const iy = y - off;
      if (iy < 0 || iy >= HEIGHT || !world.getChunk(x >> 4, z >> 4)) return false;
      const ok = world.setBlock(x, iy, z, id, meta, 2);
      if (ok) R.changed++;
      return ok;
    },
    setState(x, y, z, s) { return s ? R.set(x, y, z, s[0], s[1]) : false; },
    height(type, x, z) {
      if (!world.getChunk(x >> 4, z >> 4)) return minY;
      for (let iy = HEIGHT - 1; iy >= 0; iy--) if (matches(type, world.getBlock(x, iy, z))) return iy + off + 1;
      return minY;
    },
  };
  return R;
}
// 在真实世界里放一个世界生成地物（/place feature 与拼图结构里的 feature_pool_element 共用）。
// pos 用世界 y；成功返回 { ok, changed, mode }，找不到或地物系统未加载时返回 { ok:false, error }。
function dpPlaceFeatureAt(g, w, id, pos) {
  if (typeof Features === 'undefined' || !self.WG_DATA) return { ok: false, error: '地物系统尚未加载，无法放置 feature' };
  const D = self.WG_DATA;
  const isCF = D.configured_feature && D.configured_feature[id] !== undefined;
  const isPF = D.placed_feature && D.placed_feature[id] !== undefined;
  if (!isCF && !isPF) return { ok: false, error: '找不到地物「' + id + '」' };
  const p = [Math.floor(pos[0]), Math.floor(pos[1]), Math.floor(pos[2])];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
    try { cmdEnsureChunk(g, p[0] + dx * 16, p[2] + dz * 16); } catch (e) { }
  }
  const R = dpLiveRegion(g, w);
  const seedStr = String(w.seedStr !== undefined ? w.seedStr : (w.seed !== undefined ? w.seed : '0'));
  let seedBig = 0n; try { seedBig = BigInt(seedStr); } catch (e) { seedBig = 0n; }
  const cctx = {
    R, top: null, seed: seedStr,
    biomeAt: (x, y, z) => {
      try {
        const c = w.getChunk(x >> 4, z >> 4);
        if (c && c.biome) { const nm = BIOMES[c.biome[((z & 15) << 4) | (x & 15)]]; if (nm && DP_BIOME_EN[nm]) return DP_BIOME_EN[nm]; }
      } catch (e) { }
      return 'plains';
    },
    biomeHas: (p2, top) => !!top,
  };
  const rand = new Features.WRand();
  try {
    rand.decorationSeed(seedBig, p[0], p[2]);
    let placed = false, mode = '';
    if (isCF) { placed = Features.placeCF(cctx, id, rand, p); mode = 'configured_feature'; }
    else { placed = Features.placePF(cctx, id, rand, p, id); mode = 'placed_feature'; }
    return { ok: true, placed: !!placed, changed: R.changed, mode, pos: p };
  } catch (e) {
    return { ok: false, error: '放置地物失败：' + ((e && e.message) || e), pos: p };
  }
}


// ---- 内置原版结构（/place structure village_plains 等，不需要数据包） ------------------------------
// 结构定义和拼图/模板引擎都在前端（structures_data.js / structgen.js / structtypes.js / stronghold.js /
// nether_fortress.js），以前 /place structure 只查 IndexedDB 里的数据包结构，输入原版 ID 会直接报
// “没有结构”。这里把内置引擎接进命令：优先使用已导入的数据包结构，找不到时按原版结构生成并叠加到当前世界。
function dpBuiltinBiome(def) {
  try {
    const arr = SG.helpers && SG.helpers.biomeSet ? SG.helpers.biomeSet(def.biomes) : null;
    if (arr && arr.length) return arr[0];
  } catch (e) { }
  return 'plains';
}
async function dpPrepareSGStruct() {
  if (typeof SG === 'undefined' || typeof STRUCT_BLOB === 'undefined' || typeof structStateMap !== 'function') return false;
  await SG.ready;
  if (!SG.smap) {
    const sm = structStateMap();
    if (!sm) return false;
    SG.setStateMap(sm, sm.wl);
  }
  if (!SG.PAL || !SG.PAL.grass_block) {
    const pal = { air: 0 };
    for (const k in BID) pal[k] = BID[k];
    SG.setPalette(pal);
  }
  return true;
}
// 非拼图内置结构旋转：把结构生成结果里的 (方块 id, meta) 反查成 STRUCT_DATA 状态序号，
// 用和模板一致的 rotState 旋转楼梯/门/箱子/轨道等朝向，再写回世界。
// start.box 的最西北角保持不动，和 DPStruct.place 的旋转规则一致。
function dpSgStateRev() {
  const sm = SG && SG.smap;
  if (!sm) return null;
  let rev = SG._rotStateRev;
  if (!rev || rev._sm !== sm) {
    rev = new Map(); rev._sm = sm;
    const n = sm.length >> 1;
    for (let g = 0; g < n; g++) {
      const id = sm[g * 2], m = sm[g * 2 + 1] | 0;
      if (id > 0) {
        const k = (id << 8) | (m & 255);
        if (!rev.has(k)) rev.set(k, g);
      }
    }
    SG._rotStateRev = rev;
  }
  return rev;
}
function dpRotateStateIdMeta(id, meta, rot) {
  if (!rot || !SG || !SG.smap || typeof SG.rotState !== 'function') return [id, meta];
  const sm = SG.smap, rev = dpSgStateRev();
  if (!rev) return [id, meta];
  const g = rev.get((id << 8) | (meta & 255));
  if (g === undefined) return [id, meta];
  const rg = SG.rotState(g, rot);
  const rid = sm[rg * 2], rmeta = sm[rg * 2 + 1];
  return rid > 0 ? [rid, rmeta] : [id, meta];
}
function dpRotFace(face, rot) {
  if (face === undefined || face < 2 || face > 5) return face;
  // 0=down 1=up 2=north 3=south 4=west 5=east（Minecraft Direction 枚举顺序）
  const CW = [0, 1, 5, 4, 2, 3]; // north->east, east->south, south->west, west->north
  let f = face | 0;
  for (let i = 0; i < rot; i++) f = CW[f];
  return f;
}
// ---- 用旧版 (id, meta) 表示的结构（要塞、下界要塞）的旋转 --------------------------------
// 这些生成器不经过 SG.smap 状态表：方块朝向往 meta 里按本引擎的紧凑格式存（楼梯/门/告示牌等），
// 带属性表的方块（b.states）则把属性字典整体旋转后再反查 meta。
function dpRotH(dir, rot) {
  const CW = { north: 'east', east: 'south', south: 'west', west: 'north' };
  let d = dir;
  for (let i = 0; i < rot; i++) d = CW[d] || d;
  return d;
}
function dpRotRailShape(shape, rot) {
  if (!shape || !rot) return shape;
  if (shape === 'north_south' || shape === 'east_west') return rot === 2 ? shape : (shape === 'north_south' ? 'east_west' : 'north_south');
  if (shape.startsWith('ascending_')) return 'ascending_' + dpRotH(shape.slice(10), rot);
  const parts = shape.split('_');
  if (parts.length !== 2) return shape;
  const a = dpRotH(parts[0], rot), b = dpRotH(parts[1], rot);
  const key = [a, b].sort((x, y) => ['north', 'east', 'south', 'west'].indexOf(x) - ['north', 'east', 'south', 'west'].indexOf(y)).join(',');
  return { 'north,east': 'north_east', 'east,south': 'south_east', 'south,west': 'south_west', 'north,west': 'north_west', 'north,south': 'north_south', 'east,west': 'east_west' }[key] || shape;
}
function dpRotateStateProps(key, st, rot, b) {
  let ch = false; const out = Object.assign({}, st);
  if (out.facing !== undefined && /^(north|east|south|west)$/.test(out.facing)) { out.facing = dpRotH(out.facing, rot); ch = true; }
  if (out.axis === 'x' || out.axis === 'z') { out.axis = (rot & 1) ? (out.axis === 'x' ? 'z' : 'x') : out.axis; ch = true; }
  if (out.rotation !== undefined && /^\d+$/.test(out.rotation)) { out.rotation = String((+out.rotation + 4 * rot) & 15); ch = true; }
  if (out.shape !== undefined && /rail$/i.test(key)) { out.shape = dpRotRailShape(out.shape, rot); ch = true; }
  // 栅栏/墙/玻璃板等把四向连接存在属性表里：north/east/south/west 的值跟着整体转
  if (out.north !== undefined && out.east !== undefined && out.south !== undefined && out.west !== undefined) {
    const v = { north: out.north, east: out.east, south: out.south, west: out.west };
    out.north = v[dpRotH('north', (4 - rot) & 3)]; out.east = v[dpRotH('east', (4 - rot) & 3)];
    out.south = v[dpRotH('south', (4 - rot) & 3)]; out.west = v[dpRotH('west', (4 - rot) & 3)]; ch = true;
  }
  return ch ? out : st;
}
function dpRotLegacyIdMeta(id, meta, rot) {
  if (!rot || !id) return [id, meta];
  const b = BLOCKS[id];
  if (!b) return [id, meta];
  if (b.states && b.states.length) {
    const st = b.states[meta] || b.states[0];
    const np = dpRotateStateProps(b.key, st, rot, b);
    if (np === st) return [id, meta];
    const nm = b.states.findIndex((s) => { for (const k in np) if (s[k] !== np[k]) return false; return true; });
    return [id, nm < 0 ? meta : nm];
  }
  if (b.stairs) {
    const F4 = ['east', 'west', 'south', 'north'];
    return [id, stairMeta(dpRotH(F4[meta & 3], rot), (meta & 4) ? 'top' : 'bottom', stairShapeOf(meta))];
  }
  if (b.door) {
    const F4 = ['east', 'west', 'south', 'north'], i = F4.indexOf(dpRotH(F4[meta & 3], rot));
    return [id, (meta & ~3) | (i < 0 ? meta & 3 : i)];
  }
  if (b.trapdoor) {
    const A = ['north', 'south', 'west', 'east'], i = A.indexOf(dpRotH(A[meta & 3], rot));
    return [id, (meta & ~3) | (i < 0 ? meta & 3 : i)];
  }
  if (b.bed) {
    const A = ['north', 'east', 'south', 'west'], i = A.indexOf(dpRotH(A[meta & 3], rot));
    return [id, (meta & ~3) | (i < 0 ? meta & 3 : i)];
  }
  if (b.ladder) {
    const M = { east: 0, west: 1, south: 4, north: 5 }, N = { 0: 'east', 1: 'west', 4: 'south', 5: 'north' };
    const d = N[meta]; return d ? [id, M[dpRotH(d, rot)]] : [id, meta];
  }
  if (b.key === 'torch') {
    const M = { east: 0, west: 1, south: 4, north: 5 }, N = { 0: 'east', 1: 'west', 4: 'south', 5: 'north' };
    if (!meta) return [id, meta];
    const d = N[meta]; return d ? [id, M[dpRotH(d, rot)]] : [id, meta];
  }
  if (b.axis) {
    if (rot & 1) { if (meta === 1) return [id, 2]; if (meta === 2) return [id, 1]; }
    return [id, meta];
  }
  if (b.fence) {
    // 连接位：1 西、2 东、4 北、8 南；旋转后旧西->北、旧北->东、旧东->南、旧南->西
    let m = meta & 15, o = 0;
    for (let i = 0; i < rot; i++) o = ((m & 1) ? 4 : 0) | ((m & 4) ? 2 : 0) | ((m & 2) ? 8 : 0) | ((m & 8) ? 1 : 0), m = o;
    return [id, (meta & ~15) | m];
  }
  if (b.facing) {
    // 紧凑 meta：0 西、1 东、4 北、5 南，高位保留箱子左右连接等标志
    const M = { west: 0, east: 1, north: 4, south: 5 }, N = { 0: 'west', 1: 'east', 4: 'north', 5: 'south' };
    const low = meta & 7, d = N[low];
    if (d) return [id, (meta & ~7) | M[dpRotH(d, rot)]];
  }
  return [id, meta];
}
// 把 StructBuilder（要塞 / 下界要塞的生成结果）绕 (px,pz) 整体旋转后写入世界。
async function dpApplyStructBuilderRot(g, S, px, pz, rot) {
  const w = g.world, minY = w.minY || 0;
  let placed = 0, skipped = 0, touchedChunks = 0;
  const rotXZ = (x, z) => {
    const dx = x - px, dz = z - pz;
    if (rot === 1) return [px - dz, pz + dx];
    if (rot === 2) return [px - dx, pz - dz];
    if (rot === 3) return [px + dz, pz - dx];
    return [x, z];
  };
  const out = new Map();
  for (const [ck, arr] of S.buckets) {
    const cx = Math.floor(ck / 65536) - 32768, cz = (ck % 65536) - 32768;
    for (let i = 0; i < arr.length; i += 3) {
      const idx = arr[i], id = arr[i + 1], m = arr[i + 2] | 0;
      const [tx, tz] = rotXZ(cx * 16 + (idx & 15), cz * 16 + ((idx >> 4) & 15));
      const ly = idx >> 8, tck = ckey(tx >> 4, tz >> 4);
      let a = out.get(tck); if (!a) out.set(tck, a = []);
      a.push(tx, tz, ly, id, m);
    }
  }
  const hm = new Int16Array(256);
  let done = 0;
  for (const [tck, arr] of out) {
    const cx = Math.floor(tck / 65536) - 32768, cz = (tck % 65536) - 32768;
    // 每块区块“加载完立刻写入”，中间只分帧让出；不能先把所有区块加载完再写，
    // 否则离玩家较远的区块会在分帧期间被卸载，导致角落整块缺失。
    if (!cmdEnsureChunk(g, cx * 16 + 8, cz * 16 + 8)) { skipped++; continue; }
    const ch = w.getChunk(cx, cz); if (!ch) { skipped++; continue; }
    if (g.world !== w) throw new Error('世界已切换，放置已取消');
    const bx = cx * 16, bz = cz * 16;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = bx + x, wz = bz + z;
      hm[(z << 4) | x] = w.isLoaded(wx, wz) ? (w.surfaceY(wx, wz) + minY) : (minY + 64);
    }
    let touched = false;
    for (let i = 0; i < arr.length; i += 5) {
      const tx = arr[i], tz = arr[i + 1], ly = arr[i + 2], id = arr[i + 3], m = arr[i + 4];
      if (id === 0 && (ly + minY) <= hm[((tz & 15) << 4) | (tx & 15)]) continue;
      let rid = id, rm = m;
      if (id) { const q = dpRotLegacyIdMeta(id, m, rot); rid = q[0]; rm = q[1]; }
      if (w.setBlock(tx, ly, tz, rid, rm, 2)) { placed++; touched = true; }
    }
    if (touched) {
      ch.modified = true; ch.lit = false; w.initLight(ch); ch.dirty = ALL_SECTIONS; touchedChunks++;
    }
    if ((++done % 8) === 0) await new Promise((r) => setTimeout(r, 0));
  }
  if (g.flushMesh) g.flushMesh();
  return { builtin: true, name: '', pieces: 0, placed, cleared: 0, skipped, looted: 0, w: 0, h: 0, d: 0, touchedChunks };
}

async function dpApplyStructBuilder(g, S) {
  const w = g.world, minY = w.minY || 0;
  let placed = 0, skipped = 0, touchedChunks = 0;
  const hm = new Int16Array(256);
  for (const [ck, arr] of S.buckets) {
    const cx = Math.floor(ck / 65536) - 32768, cz = (ck % 65536) - 32768;
    if (!cmdEnsureChunk(g, cx * 16 + 8, cz * 16 + 8)) { skipped++; continue; }
    const ch = w.getChunk(cx, cz);
    if (!ch) { skipped++; continue; }
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = cx * 16 + x, wz = cz * 16 + z;
      hm[(z << 4) | x] = w.isLoaded(wx, wz) ? (w.surfaceY(wx, wz) + minY) : (minY + 64);
    }
    let touched = false;
    for (let i = 0; i < arr.length; i += 3) {
      const idx = arr[i], id = arr[i + 1], m = arr[i + 2] | 0;
      const lx = idx & 15, lz = (idx >> 4) & 15, ly = idx >> 8;
      if (id === 0 && (ly + minY) <= hm[(lz << 4) | lx]) continue;
      if (w.setBlock(cx * 16 + lx, ly, cz * 16 + lz, id, m, 2)) { placed++; touched = true; }
    }
    if (touched) {
      ch.modified = true; ch.lit = false; w.initLight(ch); ch.dirty = ALL_SECTIONS; touchedChunks++;
    }
  }
  if (g.flushMesh) g.flushMesh();
  return { builtin: true, name: '', pieces: 0, placed, cleared: 0, skipped, looted: 0, w: 0, h: 0, d: 0, touchedChunks };
}
async function dpPlaceBuiltin(g, name, def, pos, rot, opts) {
  const w = g.world, dim = w.dim || g.dim || 'overworld';
  const minY = w.minY || 0;
  const px = Math.floor(pos[0]), py = Math.floor(pos[1]), pz = Math.floor(pos[2]);
  const targetWorldY = py + minY;
  const cx = Math.floor(px / 16), cz = Math.floor(pz / 16);
  try { cmdEnsureChunk(g, px, pz); } catch (e) { }
  const type = String(def.type || '').replace(/^minecraft:/, '');
  if (type === 'stronghold') {
    const S = w.buildStronghold ? w.buildStronghold({ x: px, y: targetWorldY - 1, z: pz, key: 'cmd-sh:' + px + ',' + pz }) : null;
    if (!S) throw new Error('原版要塞生成失败');
    const r = await dpApplyStructBuilderRot(g, S, px, pz, rot);
    r.name = name;
    return r;
  }
  if (type === 'fortress') {
    // StructBuilder 的桶层号就是内部 y：主世界 minY=-64，要把世界 y 换成内部层号再交给生成器
    const S = w.buildFortress ? w.buildFortress({ x: px, y: targetWorldY - minY, z: pz, key: 'cmd-f:' + px + ',' + pz }) : null;
    if (!S) throw new Error('原版下界要塞生成失败');
    const r = await dpApplyStructBuilderRot(g, S, px, pz, rot);
    r.name = name;
    return r;
  }
  if (type === 'end_city') {
    // 复用自然生成时的完整末地城递归布局（基地→楼层→塔→桥→末地船），
    // 把这座城铺进当前坐标周围已加载的区块；每个区块用独立的临时缓冲区跑 endCityPlace + structureExtras，
    // 这样箱子战利品、潜影贝、鞘翅展示框、酿造台都按自然生成同一套逻辑还原。
    if (!w.endCityPlan || !w.endCityPlace || !w.endCityTpl) throw new Error('末地城生成器尚未加载');
    try { if (w._ecPlans) w._ecPlans.delete(ckey(cx, cz)); } catch (e) { }
    const pieces0 = w.endCityPlan(cx, cz, { x: px, y: py, z: pz });
    if (!pieces0 || !pieces0.length) throw new Error('末地城布局生成失败');
    // /place structure ... 90/180/270：整座城绕目标点 (px,pz) 旋转；每个结构件的朝向 r 加上
    // 旋转角，再把它的原点绕目标点旋转、重新计算旋转后的包围盒，endCityPlace 会按新的 r 放置模板。
    let pieces = pieces0;
    if (rot) {
      const deg = [0, 90, 180, 270][rot];
      pieces = pieces0.map((p) => {
        const dx = p.x - px, dz = p.z - pz;
        let nx = px, nz = pz;
        if (rot === 1) { nx = px - dz; nz = pz + dx; }
        else if (rot === 2) { nx = px - dx; nz = pz - dz; }
        else if (rot === 3) { nx = px + dz; nz = pz - dx; }
        const nr = ((p.r + deg) % 360 + 360) % 360;
        return Object.assign({}, p, { x: nx, z: nz, r: nr, bx: w.endCityBoxOf(p.n, nx, p.y, nz, nr) });
      });
    }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const p of pieces) {
      const b = p.bx; if (!b) continue;
      if (b[0] < x0) x0 = b[0]; if (b[2] < z0) z0 = b[2];
      if (b[3] > x1) x1 = b[3]; if (b[5] > z1) z1 = b[5];
    }
    const minCX = Math.floor(x0 / 16), maxCX = Math.floor(x1 / 16), minCZ = Math.floor(z0 / 16), maxCZ = Math.floor(z1 / 16);
    const totalChunks = (maxCX - minCX + 1) * (maxCZ - minCZ + 1);
    if (totalChunks > 600) throw new Error('末地城覆盖范围过大（' + totalChunks + ' 个区块），无法一次放置');
    for (let ccx = minCX; ccx <= maxCX; ccx++) for (let ccz = minCZ; ccz <= maxCZ; ccz++) {
      try { cmdEnsureChunk(g, ccx * 16 + 8, ccz * 16 + 8); } catch (e) { }
      if (g.world !== w) throw new Error('世界已切换，放置已取消');
    }
    const size = 16 * 16 * HEIGHT;
    const blocks = new Int32Array(size), meta = new Uint8Array(size);
    let placed = 0, cleared = 0, skipped = 0, looted = 0;
    const touchChunks = new Set();
    for (let ccx = minCX; ccx <= maxCX; ccx++) for (let ccz = minCZ; ccz <= maxCZ; ccz++) {
      const ch = w.getChunk(ccx, ccz);
      if (!ch) { skipped++; continue; }
      const bx = ccx * 16, bz = ccz * 16;
      // -1 表示本区块这块没被结构模板触碰；0 表示模板显式写入的空气（overwrite 结构件才会写空气）
      blocks.fill(-1); meta.fill(0);
      const tmp = {
        cx: ccx, cz: ccz, blocks, meta, sx: { loot: [], ent: [], be: [] },
        setM(i, v) { meta[i] = v; },
      };
      let hit = false;
      for (const p of pieces) {
        const b = p.bx; if (!b) continue;
        if (b[3] < bx || b[0] > bx + 15 || b[5] < bz || b[2] > bz + 15) continue;
        hit = true;
        try { w.endCityPlace(tmp, p); } catch (e) { }
      }
      if (!hit) continue;
      const tmpSx = tmp.sx;
      try { g.structureExtras(tmp, false); } catch (e) { }
      let changed = false;
      for (let y = 1; y < HEIGHT; y++) {
        for (let lz = 0; lz < 16; lz++) for (let lx = 0; lx < 16; lx++) {
          const i = (y << 8) | (lz << 4) | lx, id = blocks[i];
          if (id === -1) continue;
          if (w.setBlock(bx + lx, y, bz + lz, id, meta[i], 2)) {
            if (id) placed++; else cleared++;
            changed = true;
          }
        }
      }
      for (const l of tmpSx.loot) if (l[3] === 'loot') looted++;
      if (changed) {
        ch.modified = true; ch.lit = false;
        try { w.initLight(ch); } catch (e) { }
        ch.dirty = ALL_SECTIONS; touchChunks.add(ccx + ',' + ccz);
      }
    }
    for (const key of touchChunks) {
      const [ccx, ccz] = key.split(',').map(Number);
      const ch = w.getChunk(ccx, ccz);
      if (ch) { ch.dirty = ALL_SECTIONS; ch.modified = true; }
    }
    if (g.flushMesh) g.flushMesh();
    return {
      builtin: true, name, pieces: pieces.length, placed, cleared, skipped, looted, feats: 0,
      w: maxCX - minCX + 1, h: 1, d: maxCZ - minCZ + 1,
    };
  }
  if (!(await dpPrepareSGStruct())) throw new Error('结构生成引擎尚未加载，无法放置原版结构');
  const seedStr = String(w.seedStr !== undefined ? w.seedStr : (w.seed !== undefined ? w.seed : '0'));
  let seed = 0n;
  try { seed = BigInt(seedStr); } catch (e) { seed = BigInt(w.seed || 0); }
  const forcedBiome = dpBuiltinBiome(def);
  const anchorSurf = w.isLoaded(px, pz) ? (w.surfaceY(px, pz) + minY) : (minY + 64);
  const anchorBase = anchorSurf + 1;
  const SYNTH_BASE = 96;
  const makeGen = (baseFn, synth) => ({
    seed, minY, height: HEIGHT, dim, rs: { seed },
    sea: dim === 'nether' ? 32 : 63,
    biomeAtQuart: () => forcedBiome,
    biomeAt: () => forcedBiome,
    baseHeight: baseFn,
    densityAt: (x, y, z) => (y <= (synth ? SYNTH_BASE - 1 : anchorSurf) ? 1 : -1),
  });
  const build = (gen) => {
    if (type === 'jigsaw') return SG.makeStart(gen, name, cx, cz);
    if (SG.TYPES && SG.TYPES[type]) {
      const r = new WG.JRand(123456789n);
      r.largeFeatureSeed(seed, cx, cz);
      // 下界化石按高度区间随机取 y，合成高度下把生成高度固定在合成地表上方，避免随机到实心层直接失败
      const useDef = synthetic && type === 'nether_fossil'
        ? Object.assign({}, def, { height: { type: 'minecraft:constant', value: { absolute: SYNTH_BASE + 8 } } })
        : def;
      return SG.TYPES[type](gen, name, useDef, cx, cz, r, SG.helpers);
    }
    return null;
  };
  const dynBase = (x, z) => (w.isLoaded(x, z) ? (w.surfaceY(x, z) + minY + 1) : anchorBase);
  let gen = makeGen(dynBase, false), synthetic = false;
  let start = null, lastErr = null;
  if (opts && opts.start) { start = opts.start; if (opts.gen) gen = opts.gen; }
  else {
    try { start = build(gen); } catch (e) { lastErr = e; }
    if (!start) {
      synthetic = true;
      gen = makeGen(() => SYNTH_BASE, true);
      try { start = build(gen); } catch (e) { lastErr = e; }
    }
  }
  if (!start || !start.box) {
    throw new Error('原版结构「' + name + '」生成失败' + (lastErr ? '：' + ((lastErr && lastErr.message) || lastErr) : (type === 'jigsaw' || (SG.TYPES && SG.TYPES[type]) ? '' : '（这个结构类型暂不支持命令放置）')));
  }
  // 垂直对齐：拼图结构带 project_start_to_heightmap 的已经贴地；古代城市/试炼密室/堡垒遗迹这类
  // 固定 start_height 的结构移到玩家脚下；在超平坦/海平面以下原本生成不出来的沙漠神殿等用合成高度生成后平移回地表。
  const pieces = start.pieces || [];
  const targetGround = targetWorldY - 1;
  const absolute = (type === 'jigsaw' && !def.project_start_to_heightmap) || type === 'nether_fossil';
  let dy = 0;
  if (!(opts && opts.skipAlign)) {
    if (absolute) dy = targetGround - start.box[1];
    else if (synthetic) dy = anchorBase - SYNTH_BASE;
    else if (start.box[1] > targetGround + 4) dy = targetGround - start.box[1];
  }
  if (dy) {
    const shiftedBoxes = new Set();
    for (const p of pieces) {
      if (p.pos) p.pos[1] += dy;
      if (p.box && !shiftedBoxes.has(p.box)) { shiftedBoxes.add(p.box); p.box[1] += dy; p.box[4] += dy; }
    }
    if (!shiftedBoxes.has(start.box)) { start.box[1] += dy; start.box[4] += dy; }
    if (start.fortress) start.fortress[1] += dy;
  }
  // /place structure ... 90/180/270 对拼图结构绕起始包围盒中心整体旋转：
  // 所有结构件 pos、rot（模板朝向）和 box 一起转，保证街道朝向、楼梯、箱子等都跟着旋转。
  if (rot && type === 'jigsaw' && !(opts && opts.skipAlign) && pieces.length) {
    const cx2 = start.box[0] + start.box[3], cz2 = start.box[2] + start.box[5];
    const rp = (x, z) => {
      let dx = 2 * x - cx2, dz = 2 * z - cz2;
      if (rot === 1) { const t = dx; dx = -dz; dz = t; }
      else if (rot === 2) { dx = -dx; dz = -dz; }
      else if (rot === 3) { const t = dx; dx = dz; dz = -t; }
      return [(cx2 + dx) >> 1, (cz2 + dz) >> 1];
    };
    const seenBox = new Set();
    const rotBox = (b) => {
      if (!b || seenBox.has(b)) return; seenBox.add(b);
      const a = rp(b[0], b[2]), c = rp(b[0], b[5]), d = rp(b[3], b[2]), e = rp(b[3], b[5]);
      b[0] = Math.min(a[0], c[0], d[0], e[0]); b[3] = Math.max(a[0], c[0], d[0], e[0]);
      b[2] = Math.min(a[1], c[1], d[1], e[1]); b[5] = Math.max(a[1], c[1], d[1], e[1]);
    };
    for (const p of pieces) {
      if (p.pos) { const q = rp(p.pos[0], p.pos[2]); p.pos[0] = q[0]; p.pos[2] = q[1]; }
      p.rot = ((p.rot || 0) + rot) & 3;
      rotBox(p.box);
    }
    rotBox(start.box);
  }
  // 非拼图内置结构（沙漠神殿、丛林神庙、女巫小屋、雪屋、沉船、海底废墟、废弃传送门、
  // 埋藏的宝藏、下界化石、废弃矿井、林地府邸、海底神殿等）的 /place structure 旋转：
  // 生成阶段仍按原朝向跑 SG.place，写方块前把坐标和方块状态绕包围盒最西北角整体旋转。
  const rotSG = !!(rot && type !== 'jigsaw' && start.box);
  const sb = start.box;
  const sW = sb[3] - sb[0] + 1, sD = sb[5] - sb[2] + 1;
  const rX0 = sb[0], rZ0 = sb[2];
  const toRotXZ = (x, z) => {
    if (!rotSG) return [x, z];
    const lx = x - rX0, lz = z - rZ0;
    if (rot === 1) return [rX0 + lz, rZ0 + sW - 1 - lx];
    if (rot === 2) return [rX0 + sW - 1 - lx, rZ0 + sD - 1 - lz];
    if (rot === 3) return [rX0 + sD - 1 - lz, rZ0 + lx];
    return [x, z];
  };
  const rotBox2 = (b) => {
    if (!b) return b;
    const a = toRotXZ(b[0], b[2]), c = toRotXZ(b[0], b[5]), d = toRotXZ(b[3], b[2]), e = toRotXZ(b[3], b[5]);
    return [Math.min(a[0], c[0], d[0], e[0]), b[1], Math.min(a[1], c[1], d[1], e[1]),
      Math.max(a[0], c[0], d[0], e[0]), b[4], Math.max(a[1], c[1], d[1], e[1])];
  };
  const minCX = Math.floor(start.box[0] / 16), maxCX = Math.floor(start.box[3] / 16);
  const minCZ = Math.floor(start.box[2] / 16), maxCZ = Math.floor(start.box[5] / 16);
  const tBox = rotSG ? rotBox2(start.box) : start.box;
  const minTCX = Math.floor(tBox[0] / 16), maxTCX = Math.floor(tBox[3] / 16);
  const minTCZ = Math.floor(tBox[2] / 16), maxTCZ = Math.floor(tBox[5] / 16);
  const totalChunks = (maxCX - minCX + 1) * (maxCZ - minCZ + 1) +
    (rotSG ? (maxTCX - minTCX + 1) * (maxTCZ - minTCZ + 1) : 0);
  if (totalChunks > 600) throw new Error('原版结构「' + name + '」覆盖范围过大（' + totalChunks + ' 个区块），无法一次放置');
  let loaded = 0;
  for (let ccx = minCX; ccx <= maxCX; ccx++) for (let ccz = minCZ; ccz <= maxCZ; ccz++) {
    try { cmdEnsureChunk(g, ccx * 16 + 8, ccz * 16 + 8); } catch (e) { }
    if ((++loaded % 8) === 0) await new Promise((r) => setTimeout(r, 0));
    if (g.world !== w) throw new Error('世界已切换，放置已取消');
  }
  if (rotSG) for (let ccx = minTCX; ccx <= maxTCX; ccx++) for (let ccz = minTCZ; ccz <= maxTCZ; ccz++) {
    try { cmdEnsureChunk(g, ccx * 16 + 8, ccz * 16 + 8); } catch (e) { }
    if ((++loaded % 8) === 0) await new Promise((r) => setTimeout(r, 0));
    if (g.world !== w) throw new Error('世界已切换，放置已取消');
  }
  const blocks = new Int32Array(16 * 16 * HEIGHT), meta = new Uint8Array(16 * 16 * HEIGHT), hm = new Int16Array(256);
  const sxMap = new Map(), refMap = new Map(), touchChunks = new Set();
  let placed = 0, cleared = 0, skipped = 0, featCount = 0;
  const featList = [];
  const getSx = (ccx, ccz) => {
    const k = ccx + ',' + ccz;
    let sx = sxMap.get(k);
    if (!sx) sxMap.set(k, sx = { worldY: true, loot: [], be: [], ent: [] });
    return sx;
  };
  for (let ccx = minCX; ccx <= maxCX; ccx++) for (let ccz = minCZ; ccz <= maxCZ; ccz++) {
    const ch = w.getChunk(ccx, ccz);
    if (!ch) { skipped++; continue; }
    blocks.fill(0); meta.fill(0);
    const bx = ccx * 16, bz = ccz * 16;
    for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
      const wx = bx + x, wz = bz + z;
      hm[(z << 4) | x] = w.isLoaded(wx, wz) ? (w.surfaceY(wx, wz) + minY) : anchorSurf;
    }
    let out = {};
    try { out = SG.place(gen, ccx, ccz, blocks, meta, hm, [start], { noWater: (type === 'monument' || type === 'ocean_monument') && dy !== 0 }) || {}; } catch (e) { skipped++; continue; }
    const touch = out.touch;
    let changed = false;
    for (let y = 0; y < HEIGHT; y++) {
      const yw = y + minY;
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const i = (y << 8) | (z << 4) | x, id = blocks[i];
        if (!id && !(touch && touch[i])) continue;
        const wx = bx + x, wz = bz + z;
        const q = rotSG ? toRotXZ(wx, wz) : [wx, wz];
        const tx = q[0], tz = q[1];
        // 和超平坦结构一致：模板空气不挖掉地表及以下的草皮/泥土，只清理地表以上的旧方块
        const surfY = rotSG ? (w.isLoaded(tx, tz) ? (w.surfaceY(tx, tz) + minY) : anchorSurf) : hm[(z << 4) | x];
        if (!id && yw <= surfY) continue;
        let rid = id, rmeta = meta[i];
        if (id && rotSG) { const rs = dpRotateStateIdMeta(id, rmeta, rot); rid = rs[0]; rmeta = rs[1]; }
        const tch = w.getChunk(tx >> 4, tz >> 4);
        if (!tch) { skipped++; continue; }
        // blocks 数组的 y 是内部层号（0..HEIGHT），World.setBlock 也要内部 y（之前误传 yw=世界 y，在 minY=-64 的世界会全部写失败）
        if (w.setBlock(tx, y, tz, rid, rmeta, 2)) {
          if (id) placed++; else cleared++;
          changed = true;
          touchChunks.add((tx >> 4) + ',' + (tz >> 4));
        }
      }
    }
    if (changed) { ch.modified = true; }
    for (const l of (out.loot || [])) {
      let nx = l;
      if (rotSG) { const q = toRotXZ(l[0], l[2]); nx = [q[0], l[1], q[1], l[3], l[4]]; }
      const sx = getSx(nx[0] >> 4, nx[2] >> 4);
      if (nx[3] === 'loot') sx.loot.push(nx); else sx.be.push(nx);
    }
    for (const e of (out.ent || [])) {
      let nx = e;
      if (rotSG) {
        const bx0 = Math.floor(e[0]), bz0 = Math.floor(e[2]);
        const q = toRotXZ(bx0, bz0);
        let data = e[4];
        if (data && data.face !== undefined) data = Object.assign({}, data, { face: dpRotFace(data.face, rot) });
        nx = [q[0] + (e[0] - bx0), e[1], q[1] + (e[2] - bz0), e[3], data];
      }
      getSx(nx[0] >> 4, nx[2] >> 4).ent.push(nx);
    }
    for (const r of (out.refs || [])) {
      const rb = rotSG ? rotBox2(r[1]) : r[1];
      const key = r[0] + ':' + rb[0] + ',' + rb[2];
      if (!refMap.has(key)) refMap.set(key, [r[0], rb, r[2]]);
    }
    if (out.feat && out.feat.length) for (const f of out.feat) {
      if (rotSG) { const q = toRotXZ(f[0], f[2]); featList.push([q[0], f[1], q[1], f[3]]); }
      else featList.push(f);
    }
  }
  if (refMap.size) {
    const refs = w.structRefs || (w.structRefs = new Map());
    for (const [key, r] of refMap) refs.set(key, { name: r[0], box: r[1], f: r[2] });
  }
  let looted = 0;
  for (const [k, sx] of sxMap) {
    const [ccx, ccz] = k.split(',').map(Number);
    const ch = w.getChunk(ccx, ccz);
    if (!ch) continue;
    ch.sx = sx;
    try { g.structureExtras(ch, false); } catch (e) { }
    for (const l of sx.loot) if (l[3] === 'loot') looted++;
  }
  // 拼图结构里 feature_pool_element 指定的地物（如远古城市的幽匿斑块、村庄的干草堆）现在真的生成
  for (const f of featList) {
    const fr = dpPlaceFeatureAt(g, w, f[3], f);
    if (fr.ok && fr.changed > 0) featCount++;
  }
  for (const key of touchChunks) {
    const [ccx, ccz] = key.split(',').map(Number);
    const ch = w.getChunk(ccx, ccz);
    if (!ch) continue;
    ch.lit = false; w.initLight(ch); ch.dirty = ALL_SECTIONS; ch.modified = true;
  }
  if (g.flushMesh) g.flushMesh();
  return {
    builtin: true, name, pieces: pieces.length, placed, cleared, skipped, looted, feats: featCount,
    w: maxCX - minCX + 1, h: Math.max(0, start.box[4] - start.box[1] + 1), d: maxCZ - minCZ + 1,
  };
}
async function dpPlaceStructureCommand(g, id, pos, rot) {
  const rec = await DPStruct.get(id).catch(() => null);
  if (rec) return DPStruct.place(g, id, pos[0], pos[1], pos[2], rot);
  const name = dpStrip(id);
  const def = self.STRUCT_DATA && self.STRUCT_DATA.structure && self.STRUCT_DATA.structure[name];
  if (!def) throw new Error('没有结构「' + id + '」：既不是已导入的数据包结构，也不是支持的原版结构');
  return dpPlaceBuiltin(g, name, def, pos, rot);
}

// /place structure <ns:路径> [x y z] [0|90|180|270]
// /place feature <ns:路径> [x y z]（Iris 之外的原版 /place feature：调用内置地物系统）
CMD_RUN.place = function (ctx, a) {
  const g = this, sub = String(a[0] || '').toLowerCase();
  if (sub === 'jigsaw') {
    const pool = a[1] || '', target = a[2] || 'empty';
    const maxDepth = Number(a[3]);
    if (!pool || !a[3] || !isFinite(maxDepth)) cmdFail('用法：/place jigsaw <模板池> <目标拼图名> <最大深度> <x y z>，例如 /place jigsaw village/plains/town_centers bottom 6');
    if (typeof SG === 'undefined' || typeof SG.makeJigsawAt !== 'function') cmdFail('拼图结构生成器尚未加载，无法放置 /place jigsaw');
    const rest = a.slice(4), w = g.world, off = w.minY || 0;
    const p0 = rest.length >= 3 ? cmdBlockPos(ctx, rest[0], rest[1], rest[2]) : [Math.floor(ctx.pos[0]), Math.floor(ctx.pos[1]), Math.floor(ctx.pos[2])];
    const px = Math.floor(p0[0]), py = Math.floor(p0[1]), pz = Math.floor(p0[2]);
    (async () => {
      if (!(await dpPrepareSGStruct())) throw new Error('拼图结构生成器尚未加载，无法放置 /place jigsaw');
      const pid = dpStrip(pool);
      if (!SG.helpers || !SG.helpers.D || !SG.helpers.D.template_pool || !SG.helpers.D.template_pool[pid]) {
        const keys = SG.helpers && SG.helpers.D && SG.helpers.D.template_pool ? Object.keys(SG.helpers.D.template_pool) : [];
        const ex = keys.filter((k) => /village|ancient_city|trial_chambers|bastion|trail_ruins/.test(k)).slice(0, 8);
        throw new Error('没有模板池「' + pool + '」' + (ex.length ? '；例如：' + ex.join('、') : ''));
      }
      const seedStr = String(w.seedStr !== undefined ? w.seedStr : (w.seed !== undefined ? w.seed : '0'));
      let seed = 0n; try { seed = BigInt(seedStr); } catch (e) { seed = BigInt(w.seed || 0); }
      const forcedBiome = dpBuiltinBiome({ biomes: [] });
      const dim = w.dim || g.dim || 'overworld';
      const anchorSurf = w.isLoaded(px, pz) ? (w.surfaceY(px, pz) + off) : (off + 64);
      const dynBase = (x, z) => (w.isLoaded(x, z) ? (w.surfaceY(x, z) + off + 1) : anchorSurf + 1);
      const gen = {
        seed, minY: off, height: HEIGHT, dim, rs: { seed }, sea: dim === 'nether' ? 32 : 63,
        biomeAtQuart: () => forcedBiome, biomeAt: () => forcedBiome, baseHeight: dynBase,
        densityAt: (x, y, z) => (y <= anchorSurf ? 1 : -1),
      };
      // pos 的 y 是内部层号，拼图生成器用世界 y
      const st = SG.makeJigsawAt(gen, pool, target, maxDepth, [px, py + off, pz]);
      if (!st || !st.box) throw new Error('拼图生成失败：模板池「' + pool + '」里没有名为「' + target + '」的起始拼图块，或该模板池为空');
      const r = await dpPlaceBuiltin(g, pid, { type: 'minecraft:jigsaw' }, [px, py, pz], 0, { start: st, gen, skipAlign: true });
      ctx.say('已放置拼图结构 ' + pid + '（' + (r.pieces || st.pieces.length) + ' 个结构件，' + r.placed + ' 格方块' +
        (r.cleared ? '，清理 ' + r.cleared + ' 格' : '') + (r.skipped ? '，' + r.skipped + ' 格区块未加载' : '') +
        (r.looted ? '，' + r.looted + ' 个箱子' : '') + (r.feats ? '，' + r.feats + ' 处地物' : '') + '）', '#FFFFFF', true);
    })().catch((e) => {
      ctx.say((e && e.message) || String(e), '#FF5555', true);
    });
    return;
  }
  if (sub === 'feature') {
    if (typeof Features === 'undefined' || !self.WG_DATA) cmdFail('地物系统尚未加载，无法放置 feature');
    const id = dpStrip(a[1] || '');
    if (!id) cmdFail('缺少地物名，例如 /place feature oak 或 /place feature minecraft:amethyst_geode');
    const rest = a.slice(2), w = g.world, off = w.minY || 0;
    const p0 = rest.length >= 3 ? cmdBlockPos(ctx, rest[0], rest[1], rest[2]) : [Math.floor(ctx.pos[0]), Math.floor(ctx.pos[1]), Math.floor(ctx.pos[2])];
    const pos = [Math.floor(p0[0]), Math.floor(p0[1]) + off, Math.floor(p0[2])];
    const fr = dpPlaceFeatureAt(g, w, id, pos);
    if (!fr.ok) {
      if (fr.error && fr.error.indexOf('找不到') === 0) {
        const keys = Object.keys(self.WG_DATA.configured_feature || {}).slice(0, 12);
        ctx.say(fr.error + '。可用的 configured_feature 示例：' + keys.join('、') + ' …', '#FF5555', true);
      } else ctx.say(fr.error || '放置地物失败', '#FF5555', true);
      return;
    }
    if (g.flushMesh) g.flushMesh();
    if (fr.changed > 0) ctx.say('已放置地物 ' + id + '（' + fr.mode + '，于 ' + fr.pos.join(', ') + '，变更 ' + fr.changed + ' 格方块）', '#FFFFFF', true);
    else ctx.say('地物 ' + id + ' 没有生成方块（位置不合适，或这个地物需要特定群系/高度/地面）', '#FFAA55', true);
    return;
  }
  if (sub !== 'structure' && sub !== 'template') cmdFail('用法：/place structure <结构> [x y z] [旋转 0/90/180/270] 或 /place feature <地物> [x y z]');
  const id = dpStrip(a[1] || '');
  if (!id) cmdFail('缺少结构名，例如 /place structure test:小房子');
  const rest = a.slice(2);
  const ROT = { 0: 0, '90': 1, '180': 2, '270': 3, none: 0, clockwise_90: 1, '180_': 2, counterclockwise_90: 3 };
  let rot = 0;
  if (rest.length >= 4 && ROT[String(rest[3]).toLowerCase()] !== undefined) rot = ROT[String(rest[3]).toLowerCase()];
  const pos = rest.length >= 3 ? cmdBlockPos(ctx, rest[0], rest[1], rest[2])
    : [Math.floor(ctx.pos[0]), Math.floor(ctx.pos[1]), Math.floor(ctx.pos[2])];
  dpPlaceStructureCommand(g, id, pos, rot).then((r) => {
    if (r.builtin) {
      ctx.say('已放置原版结构 ' + id + '（' + (r.pieces ? r.pieces + ' 个结构件，' : '') + r.placed + ' 格方块' +
        (r.cleared ? '，清理 ' + r.cleared + ' 格' : '') + (r.skipped ? '，' + r.skipped + ' 格区块未加载' : '') +
        (r.looted ? '，' + r.looted + ' 个箱子' : '') + (r.feats ? '，' + r.feats + ' 处地物' : '') + '）', '#FFFFFF', true);
    } else {
      ctx.say('已放置结构 ' + id + '（' + r.w + '×' + r.h + '×' + r.d + '，' + r.placed + ' 格' +
        (r.skipped ? '，' + r.skipped + ' 格区块未加载' : '') + (r.looted ? '，' + r.looted + ' 个箱子' : '') + '）', '#FFFFFF', true);
    }
  }).catch((e) => {
    const keys = DPStruct.cache.size ? [...DPStruct.cache.keys()] : [];
    ctx.say((e && e.message) || String(e), '#FF5555', true);
    if (keys.length) ctx.say('可用的数据包结构：' + keys.slice(0, 8).join('、') + (keys.length > 8 ? ' …' : ''), '#AAAAAA', true);
    else ctx.say('内置原版结构可用，例如：village_plains、village_desert、pillager_outpost、desert_pyramid、ancient_city、trial_chambers、stronghold、fortress', '#AAAAAA', true);
  });
};
