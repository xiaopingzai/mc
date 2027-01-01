'use strict';
// ---------------------------------------------------------------------------
// Chunk worker: terrain decoration, lighting and section meshing off the page.
// Mirrors the TinyMC official chunk_worker.js protocol used by terrain2.js:
//   reset / opts / have / skip / center / proto / unloaded / ping
// answers:
//   final  (wire sections, already lit; biomes, 3x3 neighbour biomes, sx)
//   held / dropped (unloaded bookkeeping) / mesh / stats / pong / work / error
// The worker keeps its own proto ring so features can write across chunk
// borders, decorates a chunk once its 8 neighbours exist (proto or finished),
// finalises once those neighbours are decorated, lights the chunk, and sends
// it back. Finished chunks stay here (read-only) until the page unloads them.
// ---------------------------------------------------------------------------
self.window = self; // assets.js assigns window.ASSETS
importScripts('util.js', 'assets.js', 'worldgen_data.js', 'worldgen.js', 'blockdata.js', 'itemdata.js', 'blocks.js',
  'experimental263.js', 'experimental264.js', 'endterrain.js', 'world.js', 'stronghold.js',
  'models.js', 'mesher.js', 'vmodels.js', 'features.js', 'trees.js');

// all streamed worlds are 1.18+ format: 384-block height, 24 sections, minY -64 (overworld)
setWorldFormat(2);
initAnimTable();

const VB_BASE = 32;
const cwKey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
const seed32 = (s) => typeof s === 'number' ? s | 0 : Number(BigInt.asIntN(32, BigInt(s || '0')));

let epoch = 0, seedStr = '0', dim = 'overworld', minY = 0, structures = true;
let world = null;
let proto = new Map();       // key -> stage 1/2 chunk being built
let finished = new Map();    // key -> final chunk kept for neighbour reads (also 'have' stubs)
let skip = new Map();        // key -> poisoned stage from the page
let center = null;           // { cx, cz, R }
let workTO = 0, busy = false;
let dp = null;              // data pack custom biome features (from the page's DataPacks tables)

const gameStub = {
  _zoom: null, _zoomSeed: '',
  structureFeatures(ch, ctx, rand, place) {
    if (!ch.sx || !ch.sx.feat) return;
    for (const [x, y, z, f] of ch.sx.feat) place(ctx, f, rand, [x, y, z], f);
  },
};

function makeWorld() {
  const w = new World(seed32(seedStr), dim);
  w.seedStr = seedStr; w.minY = minY; w.gen2 = true; w.structures = structures;
  w.dim = dim; w.hasSky = dim === 'overworld';
  w.chunks = finished; w.proto = proto;
  w.structCache = new Map();
  return w;
}

function clearWorld() {
  proto.clear(); finished.clear(); skip.clear(); center = null;
  world = null;
}

function makeStub(cx, cz, biome) {
  const ch = new Chunk(cx, cz);
  if (biome) ch.biome.set(biome);
  ch.final = true; ch.lit = false;
  return ch;
}

function postWork(stage, cx, cz) {
  try { postMessage({ type: 'work', s: stage, k: cwKey(cx, cz) }); } catch (e) { }
}

function aroundReady(ch, needDecorated) {
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    if (!a && !b) continue;
    const k = cwKey(ch.cx + a, ch.cz + b);
    const p = proto.get(k);
    if (p) {
      if (needDecorated && p.stage !== 2) return false;
      continue;
    }
    if (finished.has(k)) continue;
    return false;
  }
  return true;
}

function neighbourBiomes(ch) {
  const nb = new Uint8Array(9 * 256);
  let o = 0;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const k = cwKey(ch.cx + dx, ch.cz + dz);
    const c = (dx === 0 && dz === 0) ? ch : (proto.get(k) || finished.get(k));
    if (c && c.biome) nb.set(c.biome, o);
    else nb.set(ch.biome, o);
    o += 256;
  }
  return nb;
}

function decorateChunk(ch) {
  postWork(1, ch.cx, ch.cz);
  try {
    if (structures !== false) {
      for (const sb of world.structuresFor(ch.cx, ch.cz)) {
        try { sb.apply(ch); } catch (e) { console.warn('structure apply', e); }
      }
    }
    if (typeof Features !== 'undefined') Features.decorate(gameStub, world, ch);
    if (dp) {
      try {
        if (typeof Features !== 'undefined' && Features.decorateCustom) Features.decorateCustom(world, ch, seedStr, dp);
        else if (typeof runCustomBiomeFeatures === 'function') runCustomBiomeFeatures(ch, seedStr, minY, dp);
      } catch (e) { try { postMessage({ type: 'error', where: 'dp-features ' + ch.cx + ',' + ch.cz, msg: String(e && e.message || e), stack: String(e && e.stack || '') }); } catch (e2) { } }
    }
  } catch (e) {
    try { postMessage({ type: 'error', where: 'decorate ' + ch.cx + ',' + ch.cz, msg: String(e && e.message || e), stack: String(e && e.stack || '') }); } catch (e2) { }
  }
  ch.stage = 2;
}

function finaliseChunk(ch) {
  const k = cwKey(ch.cx, ch.cz);
  proto.delete(k);
  ch.final = true;
  postWork(2, ch.cx, ch.cz);
  const sk = skip.get(k);
  if (sk !== undefined && sk >= 2) {
    try { postMessage({ type: 'final', epoch, cx: ch.cx, cz: ch.cz, broken: 'skipped after a worker hang' }); } catch (e) { }
    return;
  }
  try {
    ch.recount();
    lightChunk(ch, dim === 'overworld');
    const sx = ch.sx ? Object.assign({}, ch.sx) : null;
    if (sx) {
      sx.worldY = true;
      if (ch.wl && ch.wl.size) sx.wl = [...ch.wl];
      else if (ch.wl && !ch.wl.size) delete sx.wl;
    }
    const nb = neighbourBiomes(ch);
    const wire = ch.wire(true);
    const sec = wire[0];
    // No transfer list on purpose: the finished chunk stays here (read-only)
    // so neighbour decoration/finalisation can still read its real blocks.
    postMessage({ type: 'final', epoch, cx: ch.cx, cz: ch.cz, sec, biome: ch.biome.slice(), nb, sx });
    finished.set(k, ch);
  } catch (e) {
    try { postMessage({ type: 'error', where: 'finalise ' + ch.cx + ',' + ch.cz, msg: String(e && e.message || e), stack: String(e && e.stack || '') }); } catch (e2) { }
    try { postMessage({ type: 'final', epoch, cx: ch.cx, cz: ch.cz, broken: String(e && e.message || e) }); } catch (e2) { }
  }
}

function step() {
  workTO = 0;
  if (busy || !world || !center) return;
  busy = true;
  const t0 = performance.now();
  let more = false, did = false;
  try {
    const { cx: pcx, cz: pcz, R } = center;
    const near = [], fin = [];
    for (const ch of proto.values()) {
      const dx = ch.cx - pcx, dz = ch.cz - pcz, d2 = dx * dx + dz * dz;
      if (d2 > (R + 3) * (R + 3)) continue;
      if (ch.stage === 1) near.push([ch, d2]);
      else fin.push([ch, d2]);
    }
    fin.sort((a, b) => a[1] - b[1]);
    for (const [ch, d2] of fin) {
      if (d2 > (R + 1.5) * (R + 1.5)) continue;
      if (!aroundReady(ch, true)) continue;
      finaliseChunk(ch); did = true;
      if (performance.now() - t0 > 10) { more = true; break; }
    }
    if (!more) {
      near.sort((a, b) => a[1] - b[1]);
      for (const [ch] of near) {
        if (ch.stage !== 1) continue;
        if (!aroundReady(ch, false)) continue;
        const sk = skip.get(cwKey(ch.cx, ch.cz));
        if (sk === 1) ch.stage = 2;
        else decorateChunk(ch);
        did = true;
        if (performance.now() - t0 > 10) { more = true; break; }
      }
    }
    if (!more) {
      const gone = [];
      for (const [k, ch] of proto) {
        const dx = ch.cx - pcx, dz = ch.cz - pcz;
        if (dx * dx + dz * dz > (R + 5.5) * (R + 5.5)) { proto.delete(k); gone.push(k); }
      }
      if (gone.length) postMessage({ type: 'dropped', epoch, keys: gone });
      for (const ch of proto.values()) {
        const dx = ch.cx - pcx, dz = ch.cz - pcz;
        if (dx * dx + dz * dz > (R + 3) * (R + 3)) continue;
        if (ch.stage === 2 ? aroundReady(ch, true) : aroundReady(ch, false)) { more = true; break; }
      }
    }
  } catch (e) {
    try { postMessage({ type: 'error', where: 'step', msg: String(e && e.message || e), stack: String(e && e.stack || '') }); } catch (e2) { }
  } finally {
    busy = false;
    if (more || (did && proto.size)) scheduleStep(0);
  }
}

function scheduleStep(delay = 0) {
  if (workTO || busy) return;
  workTO = setTimeout(step, delay);
}

function handleHave(keys, biomes) {
  if (!Array.isArray(keys)) return;
  const per = biomes && biomes.length === keys.length * 256;
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i], cx = Math.floor(k / 65536) - 32768, cz = (k % 65536) - 32768;
    let b = null;
    if (biomes && (per || biomes.length === keys.length * 256 || biomes.length >= (i + 1) * 256)) b = biomes.subarray(i * 256, (i + 1) * 256);
    if (proto.has(k)) continue;
    if (finished.has(k)) { if (b && finished.get(k).biome.every && !finished.get(k).biome.some((v) => v)) finished.get(k).biome.set(b); continue; }
    if (!b) continue;
    finished.set(k, makeStub(cx, cz, b));
  }
}

self.onmessage = (e) => {
  const m = e.data;
  if (!m) return;
  try {
    switch (m.type) {
      case 'opts': if (typeof setFastLeaves === 'function') setFastLeaves(!!m.fastLeaves); return;
      case 'ping': postMessage({ type: 'pong' }); return;
      case 'dp': if (m.epoch !== undefined && m.epoch !== epoch) return; dp = m.dp || null; return;
      case 'reset': {
        epoch = m.epoch | 0; seedStr = String(m.seed == null ? '0' : m.seed);
        dim = (m.dim === 'nether' || m.dim === 'end') ? m.dim : 'overworld';
        minY = m.minY === undefined || m.minY === null ? (dim === 'overworld' ? -64 : 0) : (m.minY | 0);
        structures = m.structures !== false;
        dp = m.dp || null;
        clearWorld();
        world = makeWorld();
        return;
      }
      case 'have': {
        if (m.epoch !== epoch) return;
        handleHave(m.keys || [], m.biomes || null);
        return;
      }
      case 'skip': {
        if (m.epoch !== epoch && m.epoch !== undefined) return;
        const ks = m.keys || [];
        for (let i = 0; i < ks.length; i++) skip.set(ks[i], (m.stages && m.stages[i]) | 0);
        return;
      }
      case 'center': {
        if (m.epoch !== epoch) return;
        center = { cx: m.cx | 0, cz: m.cz | 0, R: m.R | 0 };
        scheduleStep();
        return;
      }
      case 'proto': {
        if (m.epoch !== epoch || !world) return;
        const cx = m.cx | 0, cz = m.cz | 0, k = cwKey(cx, cz);
        if (finished.has(k) || proto.has(k)) return;
        if (!m.blocks || !m.sb || !m.qb || !m.hm) return;
        let ch;
        try { ch = Chunk.from(cx, cz, m.blocks, m.sx ? m.meta : null); }
        catch (err) {
          postMessage({ type: 'error', where: 'proto ' + cx + ',' + cz, msg: String(err && err.message || err), stack: String(err && err.stack || '') });
          postMessage({ type: 'final', epoch, cx, cz, broken: String(err && err.message || err) });
          return;
        }
        ch.qb = m.qb; ch.hm = m.hm;
        if (m.sx) {
          ch.sx = m.sx; ch.sx.worldY = true;
          if (m.sx.wl && m.sx.wl.length) ch.wl = new Set(m.sx.wl);
        }
        for (let i = 0; i < 256; i++) ch.biome[i] = VB_BASE + m.sb[i];
        ch.stage = 1;
        proto.set(k, ch);
        scheduleStep();
        return;
      }
      case 'unloaded': {
        if (m.epoch !== epoch) return;
        // 'held' only means still in proto (the page forgot one it is still building: put it back on its list).
        // Finished chunks are forgotten here; if the page still lacks one it asks for it again.
        const held = [], dropped = [];
        for (const k of (m.keys || [])) {
          if (finished.has(k)) finished.delete(k);
          if (proto.has(k)) held.push(k); else dropped.push(k);
        }
        if (held.length) postMessage({ type: 'held', epoch, ask: m.ask, keys: held });
        else postMessage({ type: 'held', epoch, ask: m.ask, keys: [] });
        if (dropped.length) postMessage({ type: 'dropped', epoch, keys: dropped });
        return;
      }
      case 'mesh': {
        const M = self.Mesher || Mesher;
        M.load(m);
        const r = M.buildGathered(m.cx, m.sy, m.cz);
        const tr = [];
        if (r.opaque) tr.push(r.opaque.buffer);
        if (r.trans) tr.push(r.trans.buffer);
        postMessage({ type: 'mesh', id: m.id, opaque: r.opaque, trans: r.trans, nOpaque: r.nOpaque, nTrans: r.nTrans, vis: r.vis }, tr);
        return;
      }
    }
  } catch (err) {
    try { postMessage({ type: 'error', where: String(m && m.type || '?'), msg: String(err && err.message || err), stack: String(err && err.stack || '') }); } catch (e2) { }
    if (m && m.type === 'mesh') {
      try { postMessage({ type: 'mesh', id: m.id, error: String(err && err.stack || err) }); } catch (e2) { }
    }
  }
};

postMessage({ type: 'ready', meshOnly: false });