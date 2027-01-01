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
  if (inWorker) importScripts('worldgen_data.js', 'blockdata.js', 'worldgen.js', 'structures_data.js', 'camp263data.js', 'camp263loot.js', 'structgen.js', 'structtypes.js', 'camp263.js', 'monument.js', 'mansion.js', 'endterrain.js');

  // 末地城：与 world.js 的 endCityAnchorRaw 同源（spacing 16 / separation 9 / 外岛 r>=1024）
  // 高度检查（5×5 列地表 >= 60）留给区块生成，这里按同一随机锚点列出外岛候选城。
  function endCityRng(seedI) {
    let a = seedI | 0;
    const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    f.int = (n) => Math.floor(f() * n);
    return f;
  }
  function endColTopOk(EN, x, z) {
    // 等价于原版 EndCityStructure 的 5×5 列最低地表 >=60 检查；先用稀疏密度探测，省掉完整 column 扫描
    for (let y = 124; y >= 60; y -= 8) if (EN.density(x, y, z) > 0) return true;
    return false;
  }
  function endCityAnchorAt(seedI, gx, gz) {
    const SP = 16, SEP = 9;
    let h = (seedI | 0) ^ (gx * 374761393) ^ (gz * 668265263);
    h = (h ^ (h >>> 13)) * 1274126177; h = (h ^ (h >>> 16)) | 0;
    const gr = endCityRng(h);
    const px = gx * SP + gr.int(SP - SEP), pz = gz * SP + gr.int(SP - SEP);
    const bx = px * 16 + 7, bz = pz * 16 + 7;
    if (Math.hypot(bx, bz) < 1024) return null;
    // 与 world.js endCityAnchorRaw 对齐：城市必须落在外岛实地上，虚空中的候选锚点不显示
    const EN = (typeof ENDNOISE !== 'undefined') ? ENDNOISE : (self.ENDNOISE || null);
    if (EN) {
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const x = bx + dx, z = bz + dz;
        if (x * x + z * z < 1024 * 1024 || !endColTopOk(EN, x, z)) return null;
      }
    }
    return { cx: px, cz: pz, x: bx, z: bz };
  }
  function endFeaturesIn(seedStr, x0, z0, x1, z1) {
    const seedI = Number(BigInt.asIntN(32, BigInt(seedStr)));
    const minCx = Math.floor(x0 / 16), maxCx = Math.floor(x1 / 16), minCz = Math.floor(z0 / 16), maxCz = Math.floor(z1 / 16), SP = 16;
    const out = [];
    for (let gz = Math.floor(minCz / SP); gz <= Math.floor(maxCz / SP); gz++)
      for (let gx = Math.floor(minCx / SP); gx <= Math.floor(maxCx / SP); gx++) {
        const a = endCityAnchorAt(seedI, gx, gz); if (!a) continue;
        if (a.x < x0 || a.x >= x1 || a.z < z0 || a.z >= z1) continue;
        out.push({ name: 'end_city', x: a.x, y: 64, z: a.z, bx: [a.x - 40, a.z - 40, a.x + 40, a.z + 40] });
      }
    return out;
  }
  function endCityNearest(seedStr, cx, cz) {
    const seedI = Number(BigInt.asIntN(32, BigInt(seedStr)));
    const gx0 = Math.floor(cx / 16), gz0 = Math.floor(cz / 16), SP = 16;
    let best = null, bd = Infinity, bestRing = -1;
    for (let r = 0; r <= 80; r++) {
      for (let gz = gz0 - r; gz <= gz0 + r; gz++) for (let gx = gx0 - r; gx <= gx0 + r; gx++) {
        if (r && Math.abs(gx - gx0) !== r && Math.abs(gz - gz0) !== r) continue;
        const a = endCityAnchorAt(seedI, gx, gz); if (!a) continue;
        const d = Math.hypot(a.x - cx * 16, a.z - cz * 16);
        if (d < bd) { bd = d; best = a; bestRing = r; }
      }
      if (bestRing >= 0 && r >= bestRing + 1) break; // 多搜一圈后收手
    }
    return best ? { x: best.x, y: 64, z: best.z, d: Math.round(bd) } : null;
  }
  function makeGenCore() {
    let gen = null, seed = null, palette = null, initErr = null;
    const gens = {};
    let baseOpts = { customBiomes: null, fixedBiome: '', customDims: null };
    // 自定义噪声设置：克隆一份主世界 noise_settings（避免修改共享 WG_DATA），保留自定义 sea_level、含水层、噪声路由等
    const buildCustomData = (raw, base) => {
      if (!raw) return base;
      const w0 = base.noise_settings.overworld;
      const ns = Object.assign({}, w0, raw);
      ns.noise = Object.assign({}, w0.noise || {}, raw.noise || {});
      ns.noise_router = raw.noise_router || w0.noise_router;
      ns.surface_rule = raw.surface_rule || w0.surface_rule;
      return Object.assign({}, base, { noise_settings: Object.assign({}, base.noise_settings, { overworld: ns }), biome: Object.assign({}, base.biome) });
    };
    // one generator per dimension; chunks are padded to the world's full height. (A generator that could not be built
    // says why in every answer: the jobs used to fail with "G is null", and the page's error log never showed the cause)
    // 数据包自定义维度（dim 不是 overworld / nether / end）：使用主世界类噪声生成器，并可带该维度自己的固定群系。
    const genFor = (dim, fixedBiome) => {
      if (!gen) throw new Error('generator not built' + (initErr ? ': ' + initErr : ''));
      const custom = dim !== 'overworld' && dim !== 'nether' && dim !== 'end';
      const fb = String(fixedBiome || '');
      if (dim === 'overworld' && !fb) return gen;
      const key = dim + '|' + fb;
      if (gens[key]) return gens[key];
      const o = {};
      if (baseOpts.customBiomes) o.customBiomes = baseOpts.customBiomes;
      if (custom) { if (fb) o.fixedBiome = fb; }
      else if (baseOpts.fixedBiome || fb) o.fixedBiome = fb || baseOpts.fixedBiome;
      const cdim = custom && baseOpts.customDims ? baseOpts.customDims[dim] : null;
      const wdim = custom ? 'overworld' : dim;
      const opts = Object.keys(o).length ? o : null;
      if (cdim && cdim.noiseSettings) {
        try {
          return (gens[key] = new WG.Generator(BigInt(seed), buildCustomData(cdim.noiseSettings, self.WG_DATA), palette, wdim, opts));
        } catch (e) {
          // 自定义噪声路由用了网页版不支持的密度函数：退回主世界噪声路由，海平面等参数仍按自定义设置生效
          try { console.warn('custom noise_settings router fallback:', e && e.message || e); } catch (e2) { }
          const raw = Object.assign({}, cdim.noiseSettings, { noise_router: self.WG_DATA.noise_settings.overworld.noise_router });
          return (gens[key] = new WG.Generator(BigInt(seed), buildCustomData(raw, self.WG_DATA), palette, wdim, opts));
        }
      }
      return (gens[key] = new WG.Generator(BigInt(seed), self.WG_DATA, palette, wdim, opts));
    };
    return async function handle(m, post) {
      try {
        if (m.type === 'init') {
          // another world reuses these workers (GenPool.reseed): drop the previous world's generators
          for (const k in gens) delete gens[k];
          gen = null; initErr = null;
          seed = m.seed; palette = m.palette;
          if (m.smap && self.SG) { SG.setStateMap(m.smap, m.swl); SG.setPalette(m.palette); }
          const gopts = {};
          if (m.fixedBiome) gopts.fixedBiome = m.fixedBiome;
          if (Array.isArray(m.customBiomes) && m.customBiomes.length) gopts.customBiomes = m.customBiomes;
          baseOpts = { customBiomes: gopts.customBiomes || null, fixedBiome: gopts.fixedBiome || '', customDims: m.customDims || null };
          gen = new WG.Generator(BigInt(m.seed), self.WG_DATA, m.palette, 'overworld', Object.keys(gopts).length ? gopts : null);
          gens.overworld = gen;
          post({ type: 'ready' });
        } else if (m.type === 'gen') {
          const G = genFor(m.dim || 'overworld', m.fixedBiome), t0 = performance.now();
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
          const dim = m.dim || 'overworld';
          let lr = null;
          if (dim === 'end' && m.name === 'end_city') lr = endCityNearest(seed, m.cx, m.cz);
          else lr = SG.locate(genFor(dim, m.fixedBiome), m.name, m.cx, m.cz);
          post({ type: 'locate', id: m.id, r: lr });
        } else if (m.type === 'seedfeatures') {
          await SG.ready;
          const dim = m.dim || 'overworld';
          const ff = dim === 'end'
            ? endFeaturesIn(seed, Math.round(+m.x0 || 0), Math.round(+m.z0 || 0), Math.round(+m.x1 || 0), Math.round(+m.z1 || 0))
            : (SG.featuresIn ? SG.featuresIn(genFor(dim, m.fixedBiome), Math.round(+m.x0 || 0), Math.round(+m.z0 || 0), Math.round(+m.x1 || 0), Math.round(+m.z1 || 0), Array.isArray(m.prefixes) ? m.prefixes : null) : []);
          post({ type: 'seedfeatures', id: m.id, r: ff, key: m.key || null });
        } else if (m.type === 'biomes') {
          // vanilla's 3D biomes (one per 4 x 4 x 4 cell, indices into biome_order) of some chunks, for turning a save
          // into a vanilla world (export.js)
          const G = genFor(m.dim || 'overworld', m.fixedBiome), QY = G.height >> 2, n = 16 * QY, out = new Uint8Array(m.list.length * n);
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
            const iv = (gen && gen.biomeIdx && gen.biomeIdx.get('the_void'));
            const bio = new Uint8Array(cols * rows);
            const hgt = m.heights ? new Int16Array(cols * rows) : null; if (hgt) hgt.fill(64);
            const dens = new Float32Array(cols * rows);
            const EN = (typeof ENDNOISE !== 'undefined') ? ENDNOISE : (self.ENDNOISE || null);
            if (EN && iv !== undefined) {
              // 与原版末地外岛同一套密度函数：y=56/64 附近有实心末地石即岛屿，其余是虚空；
              // dens 保留有符号密度供 2D 种子地图做平滑海岸线和地形明暗
              for (let j = 0; j < rows; j++) for (let c = 0; c < cols; c++) {
                const x = x0 + c * step, z = z0 + j * step, k = j * cols + c;
                const d1 = EN.density(x, 56, z), d2 = EN.density(x, 64, z), d = d1 > d2 ? d1 : d2;
                dens[k] = d;
                bio[k] = d > 0 ? ei : iv;
              }
            } else { bio.fill(ei); dens.fill(1); }
            const tr = [bio.buffer, dens.buffer]; if (hgt) tr.push(hgt.buffer);
            post({ type: 'seedmap', id: m.id, cols, rows, step, x0, z0, dim: 'end', biomes: bio, dens, heights: hgt, query: m.query || null, key: m.key || null }, tr);
            return;
          }
          const G = genFor(wantDim, m.fixedBiome), dim = G.dim;
          const bio = new Uint8Array(cols * rows), hgt = m.heights ? new Int16Array(cols * rows) : null;
          const isNether = dim === 'nether', isEnd = dim === 'end';
          const raw = !!m.raw;
          const qyMin = G.minY >> 2, qyMax = ((G.minY + G.height) >> 2) - 1;
          let yRaw = 64;
          if (isNether) yRaw = 40; else if (isEnd) yRaw = 64; else if (m.y !== undefined && m.y !== null) yRaw = +m.y || 0;
          const qyRaw = Math.max(qyMin, Math.min(qyMax, yRaw >> 2));
          G.rs.endChunk();
          for (let j = 0; j < rows; j++) {
            const z = z0 + Math.round(j * step);
            let lastQx = NaN, lastQz = NaN, lastB = 0;
            for (let i = 0; i < cols; i++) {
              const x = x0 + Math.round(i * step), k = j * cols + i;
              let h;
              // 预览用初步地表高度（preliminary surface level：一次噪声采样，比逐方块密度快几百倍，足够画出地形起伏）
              if (isNether || isEnd) h = 64; else if (hgt) h = G.prelim(x, z);
              if (hgt) hgt[k] = Math.max(-32768, Math.min(32767, h));
              if (raw) {
                // 2D 群系瓦片：直接查 4×4×4 群系单元（不用 3D 群系缩放抖动），速度更快，同一 quart 列复用结果
                const qx = x >> 2, qz = z >> 2;
                if (qx === lastQx && qz === lastQz) bio[k] = lastB;
                else { lastQx = qx; lastQz = qz; lastB = G.biomeIdx.get(G.biomeAtQuart(qx, qyRaw, qz)) ?? 0; bio[k] = lastB; }
              } else {
                const sy = isNether ? 40 : (isEnd ? 64 : Math.max(G.minY + 1, h));
                bio[k] = G.biomeIdx.get(G.biomeAt(x, sy, z)) ?? 0;
              }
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
