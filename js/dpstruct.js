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

// /place structure <ns:路径> [x y z] [0|90|180|270]
// /place feature <ns:路径> [x y z]（Iris 之外的原版 /place feature：调用内置地物系统）
CMD_RUN.place = function (ctx, a) {
  const g = this, sub = String(a[0] || '').toLowerCase();
  if (sub === 'jigsaw') cmdFail('网页版暂不支持 /place jigsaw（模板池拼图结构）；可用 /place feature <地物> 或 /place structure <结构>');
  if (sub === 'feature') {
    if (typeof Features === 'undefined' || !self.WG_DATA) cmdFail('地物系统尚未加载，无法放置 feature');
    const id = dpStrip(a[1] || '');
    if (!id) cmdFail('缺少地物名，例如 /place feature oak 或 /place feature minecraft:amethyst_geode');
    const rest = a.slice(2), w = g.world, off = w.minY || 0;
    const p0 = rest.length >= 3 ? cmdBlockPos(ctx, rest[0], rest[1], rest[2]) : [Math.floor(ctx.pos[0]), Math.floor(ctx.pos[1]), Math.floor(ctx.pos[2])];
    const pos = [Math.floor(p0[0]), Math.floor(p0[1]) + off, Math.floor(p0[2])];
    const D = self.WG_DATA;
    const isCF = D.configured_feature && D.configured_feature[id] !== undefined;
    const isPF = D.placed_feature && D.placed_feature[id] !== undefined;
    if (!isCF && !isPF) {
      const keys = Object.keys(D.configured_feature || {}).slice(0, 12);
      ctx.say('找不到地物「' + id + '」。可用的 configured_feature 示例：' + keys.join('、') + ' …', '#FF5555', true);
      return;
    }
    // Features may reach into the 3x3 chunk neighbourhood (trees, lakes, ore veins); load it like block commands do.
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      try { cmdEnsureChunk(g, pos[0] + dx * 16, pos[2] + dz * 16); } catch (e) { }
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
      biomeHas: (p, top) => !!top,
    };
    const rand = new Features.WRand();
    let placed = false, mode = '';
    try {
      rand.decorationSeed(seedBig, Math.floor(pos[0]), Math.floor(pos[2]));
      if (isCF) { placed = Features.placeCF(cctx, id, rand, pos); mode = 'configured_feature'; }
      else { placed = Features.placePF(cctx, id, rand, pos, id); mode = 'placed_feature'; }
    } catch (e) {
      ctx.say('放置地物失败：' + ((e && e.message) || e), '#FF5555', true);
      return;
    }
    if (g.flushMesh) g.flushMesh();
    if (R.changed > 0) ctx.say('已放置地物 ' + id + '（' + mode + '，于 ' + pos.join(', ') + '，变更 ' + R.changed + ' 格方块）', '#FFFFFF', true);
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
  DPStruct.place(g, id, pos[0], pos[1], pos[2], rot).then((r) => {
    ctx.say('已放置结构 ' + id + '（' + r.w + '×' + r.h + '×' + r.d + '，' + r.placed + ' 格' +
      (r.skipped ? '，' + r.skipped + ' 格区块未加载' : '') + (r.looted ? '，' + r.looted + ' 个箱子' : '') + '）', '#FFFFFF', true);
  }).catch((e) => {
    const keys = DPStruct.cache.size ? [...DPStruct.cache.keys()] : [];
    ctx.say((e && e.message) || String(e), '#FF5555', true);
    if (!keys.length) ctx.say('这个数据包里没有结构（data/<ns>/structure/*.nbt）', '#AAAAAA', true);
    else ctx.say('可用的结构：' + keys.slice(0, 8).join('、') + (keys.length > 8 ? ' …' : ''), '#AAAAAA', true);
  });
};
