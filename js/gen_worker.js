'use strict';
// World generation core: the vanilla stage-1 generator (noise, aquifers, surface, carvers) and the
// structures. Runs as a Web Worker; when the page cannot start workers (opened from file://, where
// Chrome / Edge refuse them) the same core runs inside the page (see GenPool in terrain2.js).
// Messages:
//   {type:'init', seed, palette, smap, fixedBiome} -> builds the generator
//   {type:'gen', cx, cz, dim, height, id}     -> {type:'chunk', cx, cz, id, blocks, qb, hm, sb, [meta, sx]}
//   {type:'locate', name, cx, cz, dim, id}    -> {type:'locate', id, r}
//   {type:'spawn', id}                        -> {type:'spawn', id, x, z}
//   {type:'biomes', list: [[cx, cz]...], dim, id} -> {type:'biomes', id, qy, data} (3D biomes, 16 * qy a chunk)
(function () {
  const inWorker = typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope;
  if (inWorker) importScripts('worldgen_data.js', 'blockdata.js', 'worldgen.js', 'structures_data.js', 'camp263data.js', 'camp263loot.js', 'structgen.js', 'structtypes.js', 'camp263.js', 'monument.js', 'mansion.js');

  function makeGenCore() {
    let gen = null, seed = null, palette = null, initErr = null;
    const gens = {};
    // one generator per dimension; chunks are padded to the world's full height. (A generator that could not be built
    // says why in every answer: the jobs used to fail with "G is null", and the page's error log never showed the cause)
    const genFor = (dim) => {
      if (!gen) throw new Error('generator not built' + (initErr ? ': ' + initErr : ''));
      return gens[dim] || (gens[dim] = dim === 'overworld' ? gen : new WG.Generator(BigInt(seed), self.WG_DATA, palette, dim));
    };
    return async function handle(m, post) {
      try {
        if (m.type === 'init') {
          seed = m.seed; palette = m.palette;
          if (m.smap && self.SG) { SG.setStateMap(m.smap, m.swl); SG.setPalette(m.palette); }
          gen = new WG.Generator(BigInt(m.seed), self.WG_DATA, m.palette, 'overworld', m.fixedBiome ? { fixedBiome: m.fixedBiome } : null);
          gens.overworld = gen;
          post({ type: 'ready' });
        } else if (m.type === 'gen') {
          const G = genFor(m.dim || 'overworld'), t0 = performance.now();
          // structures reaching this chunk: their terrain adaptation goes into the noise, their pieces
          // are placed right after the carvers (vanilla places them in the feature steps)
          // (structures that fail - their templates not unpacked, a browser without DecompressionStream - leave the chunk
          // without them and say so in msg.warn, instead of failing the chunk. Firefox before 113 runs the game but has no
          // DecompressionStream: SG.ready was rejected once and for all, every chunk of the session came back as an error,
          // and the page took the errors for chunks - telemetry 11-02/03, all Firefox devices, the world never loaded)
          let sc = null, warn = null;
          const noStructs = (e) => { sc = null; G.beard = null; warn = 'structures: ' + String(e && e.stack || e); };
          if (m.structures !== false && self.SG && G.dim !== 'end') {
            try { await SG.ready; sc = SG.forChunk(G, m.cx, m.cz); G.beard = sc.beard; }
            catch (e) { noStructs(e); }
          }
          const t1 = performance.now();
          let c;
          // (terrain that fails with a structure's adaptation in it is made again without)
          try { c = G.generate(m.cx, m.cz); }
          catch (e) { if (!G.beard) throw e; noStructs(e); c = G.generate(m.cx, m.cz); }
          finally { G.beard = null; }
          const t2 = performance.now();
          let sx = null;
          if (sc && sc.starts.length) {
            // (pieces that fail half placed: the terrain once more, without them)
            try { sx = SG.place(G, m.cx, m.cz, c.blocks, c.meta, c.heightmap, sc.starts); }
            catch (e) { noStructs(e); sx = null; c = G.generate(m.cx, m.cz); }
          }
          // 末地等不走结构 SG 的维度：生成器自身写入的区块 sx（战利品箱 / 驻守怪）一并上报
          if (!sx && c.sx) sx = c.sx;
          // surface biome per column (zoomed at the top block), for tints, weather and spawning; in the Nether
          // there is no "surface", so use the floor below y 64
          const sb = new Uint8Array(256);
          for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
            const wx = m.cx * 16 + x, wz = m.cz * 16 + z;
            const y = G.dim === 'nether' ? 40 : c.heightmap[z * 16 + x] + 1;
            sb[z * 16 + x] = G.biomeIdx.get(G.biomeAt(wx, y, wz));
          }
          if (m.height && m.height > G.height) {
            const b = new Uint16Array(256 * m.height); b.set(c.blocks); c.blocks = b;
            const mt = new Uint8Array(256 * m.height); mt.set(c.meta); c.meta = mt;
            const q = new Uint8Array(16 * (m.height >> 2)); q.set(c.quartBiomes);
            for (let i = c.quartBiomes.length; i < q.length; i++) q[i] = q[i - 16];
            c.quartBiomes = q;
          }
          const msg = { type: 'chunk', cx: m.cx, cz: m.cz, id: m.id, blocks: c.blocks, qb: c.quartBiomes, hm: c.heightmap, sb, ms: [t1 - t0, t2 - t1, performance.now() - t2] };
          if (warn) msg.warn = warn;
          const tr = [c.blocks.buffer, c.quartBiomes.buffer, c.heightmap.buffer, sb.buffer];
          if (sx) { msg.meta = c.meta; msg.sx = sx; tr.push(c.meta.buffer); }
          post(msg, tr);
        } else if (m.type === 'locate') {
          await SG.ready;
          post({ type: 'locate', id: m.id, r: SG.locate(genFor(m.dim || 'overworld'), m.name, m.cx, m.cz) });
        } else if (m.type === 'biomes') {
          // vanilla's 3D biomes (one per 4 x 4 x 4 cell, indices into biome_order) of some chunks, for turning a save
          // into a vanilla world (export.js)
          const G = genFor(m.dim || 'overworld'), QY = G.height >> 2, n = 16 * QY, out = new Uint8Array(m.list.length * n);
          G.rs.endChunk();
          m.list.forEach(([cx, cz], k) => {
            for (let qy = 0; qy < QY; qy++) for (let qz = 0; qz < 4; qz++) for (let qx = 0; qx < 4; qx++)
              out[k * n + (qy * 4 + qz) * 4 + qx] = G.biomeIdx.get(G.biomes.at(cx * 4 + qx, (G.minY >> 2) + qy, cz * 4 + qz));
          });
          post({ type: 'biomes', id: m.id, qy: QY, data: out }, [out.buffer]);
        } else if (m.type === 'seedmap') {
          // 种子地图：一块 cols × rows 的区域，每个格子取一个方块坐标（步长 step），返回群系索引和地表高度
          const wantDim = m.dim || 'overworld', cols = Math.max(1, m.cols | 0), rows = Math.max(1, m.rows | 0), step = Math.max(1, +m.step || 1);
          const x0 = Math.round(+m.x0 || 0), z0 = Math.round(+m.z0 || 0);
          // 末地没有原版噪声设置（地形由 endterrain.js 的外岛密度 + 主岛生成，不是 WorldGen 的噪声区块），
          // 这里直接给群系占位与固定高度；3D 末地浮岛由种子地图根据同一套岛屿公式绘制
          if (wantDim === 'end') {
            const ei = (gen && gen.biomeIdx && gen.biomeIdx.get('end_highlands')) || 0;
            const bio = new Uint8Array(cols * rows); bio.fill(ei);
            const hgt = m.heights ? new Int16Array(cols * rows) : null; if (hgt) hgt.fill(64);
            post({ type: 'seedmap', id: m.id, cols, rows, step, x0, z0, dim: 'end', biomes: bio, heights: hgt, query: m.query || null, key: m.key || null }, hgt ? [bio.buffer, hgt.buffer] : [bio.buffer]);
            return;
          }
          const G = genFor(wantDim), dim = G.dim;
          const bio = new Uint8Array(cols * rows), hgt = m.heights ? new Int16Array(cols * rows) : null;
          const isNether = dim === 'nether', isEnd = dim === 'end';
          G.rs.endChunk();
          for (let j = 0; j < rows; j++) {
            const z = z0 + Math.round(j * step);
            for (let i = 0; i < cols; i++) {
              const x = x0 + Math.round(i * step), k = j * cols + i;
              let h;
              // 预览用初步地表高度（preliminary surface level：一次噪声采样，比逐方块密度快几百倍，足够画出地形起伏）
              if (isNether || isEnd) h = 64; else h = G.prelim(x, z);
              if (hgt) hgt[k] = Math.max(-32768, Math.min(32767, h));
              const sy = isNether ? 40 : (isEnd ? 64 : Math.max(G.minY + 1, h));
              bio[k] = G.biomeIdx.get(G.biomeAt(x, sy, z)) ?? 0;
            }
          }
          const msg = { type: 'seedmap', id: m.id, cols, rows, step, x0, z0, dim, biomes: bio, heights: hgt, query: m.query || null, key: m.key || null };
          const tr = hgt ? [bio.buffer, hgt.buffer] : [bio.buffer];
          post(msg, tr);
        } else if (m.type === 'spawn') {
          const r = WG.findSpawn(genFor('overworld'));
          post({ type: 'spawn', id: m.id, x: r[0], z: r[1] });
        }
      } catch (err) {
        if (m.type === 'init' && !initErr) initErr = String(err && err.message || err);
        post({ type: 'error', id: m.id, message: String(err && err.stack || err) });
      }
    };
  }

  if (inWorker) {
    const handle = makeGenCore();
    self.onmessage = (e) => handle(e.data, (msg, tr) => self.postMessage(msg, tr || []));
  } else self.makeGenCore = makeGenCore;
})();
