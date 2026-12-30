'use strict';
// ---------------------------------------------------------------------------
// 材质包（资源包）：像启动器那样打开就列资源 → 简介（可翻译）→ 版本列表 → 下载导入
// 数据来源：Modrinth（主站 + MCIM 国内镜像备份）
// 导入后把贴图“转译”进游戏图集，并在手机上直接生效（不用重启）
// ---------------------------------------------------------------------------

// 老浏览器兜底：Promise.any / AbortSignal.timeout
if (!Promise.any) {
  Promise.any = function (ps) {
    return new Promise(function (res, rej) {
      var n = 0, errs = [];
      if (!ps.length) rej(new Error('empty'));
      ps.forEach(function (pr, i) {
        Promise.resolve(pr).then(res, function (e) { errs[i] = e; if (++n === ps.length) rej(errs[0]); });
      });
    });
  };
}
function rpTmo(ms) {
  try { if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) return AbortSignal.timeout(ms); } catch (e) { }
  return undefined;
}


// 纯 JS 的 raw-deflate 解压（老手机浏览器没有 DecompressionStream 时兜底）
function rpInflateRaw(src) {
  var pos = 0, bitbuf = 0, bitcnt = 0, outLen = 0, buf = new Uint8Array(1 << 16);
  function ensure(n) {
    if (outLen + n <= buf.length) return;
    var nb = new Uint8Array(Math.max(buf.length * 2, outLen + n));
    nb.set(buf.subarray(0, outLen)); buf = nb;
  }
  function bits(n) {
    while (bitcnt < n) { bitbuf |= (src[pos++] << bitcnt); bitcnt += 8; }
    var v = bitbuf & ((1 << n) - 1); bitbuf >>>= n; bitcnt -= n; return v;
  }
  var LBASE = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  var LEXT = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  var DBASE = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  var DEXT = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  function tree(lens) {
    var counts = new Uint16Array(16), offs = new Uint16Array(16), syms = [], i;
    for (i = 0; i < lens.length; i++) counts[lens[i]]++;
    counts[0] = 0;
    for (i = 1; i < 16; i++) offs[i] = offs[i - 1] + counts[i - 1];
    for (i = 0; i < lens.length; i++) if (lens[i]) syms[offs[lens[i]]++] = i;
    return { counts: counts, syms: syms };
  }
  var FIXL = new Uint8Array(288), FIXD = new Uint8Array(30), i;
  for (i = 0; i < 144; i++) FIXL[i] = 8;
  for (; i < 256; i++) FIXL[i] = 9;
  for (; i < 280; i++) FIXL[i] = 7;
  for (; i < 288; i++) FIXL[i] = 8;
  for (i = 0; i < 30; i++) FIXD[i] = 5;
  var FT = tree(FIXL), FD = tree(FIXD);
  function sym(t) {
    var code = 0, first = 0, index = 0, len;
    for (len = 1; len < 16; len++) {
      code |= bits(1);
      var c = t.counts[len];
      if (code - first < c) return t.syms[index + (code - first)];
      index += c; first = (first + c) << 1; code <<= 1;
    }
    throw new Error('huffman');
  }
  var last = 0;
  while (!last) {
    last = bits(1); var type = bits(2);
    if (type === 0) {
      bitcnt = 0; bitbuf = 0;
      var len = src[pos] | (src[pos + 1] << 8); pos += 4;
      ensure(len);
      for (var k = 0; k < len; k++) buf[outLen++] = src[pos++];
      continue;
    }
    var lt, dt;
    if (type === 1) { lt = FT; dt = FD; }
    else if (type === 2) {
      var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4;
      var order = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
      var cl = new Uint8Array(19);
      for (i = 0; i < hclen; i++) cl[order[i]] = bits(3);
      var ct = tree(cl), lens = new Uint8Array(hlit + hdist), n = 0;
      while (n < hlit + hdist) {
        var s2 = sym(ct);
        if (s2 < 16) lens[n++] = s2;
        else {
          var rep, val = 0;
          if (s2 === 16) { val = lens[n - 1]; rep = 3 + bits(2); }
          else if (s2 === 17) rep = 3 + bits(3);
          else rep = 11 + bits(7);
          while (rep--) lens[n++] = val;
        }
      }
      lt = tree(lens.subarray(0, hlit)); dt = tree(lens.subarray(hlit));
    } else throw new Error('bad block');
    for (;;) {
      var s3 = sym(lt);
      if (s3 < 256) { ensure(1); buf[outLen++] = s3; }
      else if (s3 === 256) break;
      else {
        s3 -= 257;
        var len2 = LBASE[s3] + bits(LEXT[s3]);
        var ds = sym(dt), dist = DBASE[ds] + bits(DEXT[ds]);
        ensure(len2);
        for (var j = 0; j < len2; j++) { buf[outLen] = buf[outLen - dist]; outLen++; }
      }
    }
  }
  return buf.subarray(0, outLen);
}

// 去掉 Markdown 标记，留纯文字
function rpMdText(s) {
  return String(s || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`]/g, '')
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
// 把 fetch 的英文网络错误换成用户看得懂的话
function rpNetMsg(e, fallback) { const m = String((e && e.message) || e || ''); if (/failed to fetch|networkerror|load failed|network request failed|aborted/i.test(m)) return fallback || '连不上资源站，请检查网络后再试'; return m || fallback || '请求失败'; }
function rpSite(p) {
  if (!p) return 'https://modrinth.com/resourcepacks';
  if (p.site) return p.site;
  if (p.src === 'cf' || p.cfId) return 'https://www.curseforge.com/minecraft';
  const type = p.type === 'shader' ? 'shader' : (p.type === 'datapack' ? 'datapack' : 'resourcepack');
  return 'https://modrinth.com/' + type + '/' + (p.slug || '');
}
// 按像素宽度折行（中文逐字，英文按词），\n 保留
function rpWrap(text, maxW) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const word of para.split(' ')) {
      const add = line ? ' ' + word : word;
      if (Font.width(line + add) > maxW && line) {
        out.push(line); line = '';
        for (const ch of word) {
          if (Font.width(line + ch) > maxW && line) { out.push(line); line = ch; }
          else line += ch;
        }
      } else line += add;
    }
    if (line) out.push(line);
  }
  return out;
}

const RPack = {
  DB: 'opusmc-packs', STORE: 'packs', _db: null, MAX: 60 * 1024 * 1024, _base: null,
  API: ['https://api.modrinth.com/v2', 'https://mod.mcimirror.top/modrinth/v2'],
  db() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.DB, 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(this.STORE)) d.createObjectStore(this.STORE, { keyPath: 'id' }); };
      r.onsuccess = () => { this._db = r.result; res(this._db); };
      r.onerror = () => rej(r.error || new Error('打不开本地材质包仓库'));
    });
  },
  // 原版内置材质包（Programmer Art / High Contrast）：代码常量常驻，本地库只记启用状态与排序
  builtinDefs() { return (window.VANILLA_PACKS || []).map((d) => Object.assign({}, d)); },
  async all() {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readonly').objectStore(this.STORE).getAll();
      q.onsuccess = () => {
        const list = (q.result || []).slice();
        const defs = this.builtinDefs();
        for (let i = 0; i < defs.length; i++) {
          const def = defs[i], cur = list.find((p) => p.id === def.id);
          if (cur) {
            cur.builtin = true; cur.title = def.title; cur.desc = def.desc; cur.version = def.version;
            cur.count = def.count; cur.size = def.size; cur.iconData = def.iconData;
            cur.overlay = def.overlay; cur.images = def.images;
            if (cur.ord === undefined) cur.ord = -100000 + i;
          } else {
            def.builtin = true; def.enabled = false; def.ord = -100000 + i; def.changed = 0;
            list.push(def);
          }
        }
        list.sort((a, b) => {
          const ao = a.ord === undefined ? (a.changed || 0) : a.ord;
          const bo = b.ord === undefined ? (b.changed || 0) : b.ord;
          return ao - bo;
        });
        res(list);
      };
      q.onerror = () => rej(q.error);
    });
  },
  async put(rec) {
    const d = await this.db();
    let out = rec;
    if (rec && rec.builtin) out = { id: rec.id, builtin: true, enabled: !!rec.enabled, ord: rec.ord, changed: rec.changed || 0 };
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readwrite').objectStore(this.STORE).put(out);
      q.onsuccess = () => res(rec); q.onerror = () => rej(q.error);
    });
  },
  async del(id) {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readwrite').objectStore(this.STORE).delete(id);
      q.onsuccess = () => res(true); q.onerror = () => rej(q.error);
    });
  },
  // 依次试主站和国内镜像（MCIM 只镜像接口，文件仍走 Modrinth CDN）
  async apiGet(path, timeout) {
    let err = null;
    for (const base of this.API) {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), timeout || 12000);
        const r = await fetch(base + path, { headers: { Accept: 'application/json' }, signal: ctl.signal });
        clearTimeout(t);
        if (!r.ok) { err = new Error('接口 ' + r.status); continue; }
        return await r.json();
      } catch (e) { err = e; }
    }
    throw err || new Error('接口连不上');
  },
  async search(q, opts) {
    opts = opts || {};
    const limit = opts.limit || 8, offset = opts.offset || 0;
    const idx = opts.sort || 'downloads';
    const ptype = opts.type === 'shader' ? 'shader' : (opts.type === 'datapack' ? 'datapack' : 'resourcepack');
    const facets = JSON.stringify([['project_type:' + ptype]]);
    const j = await this.apiGet('/search?query=' + encodeURIComponent(q || '')
      + '&facets=' + encodeURIComponent(facets) + '&limit=' + limit + '&offset=' + offset + '&index=' + idx, 15000);
    return {
      total: j.total_hits || 0,
      hits: (j.hits || []).map((h) => ({
        id: h.project_id, slug: h.slug, title: h.title, desc: h.description || '',
        icon: h.icon_url || '', downloads: h.downloads || 0, follows: h.follows || 0,
        updated: (h.date_modified || '').slice(0, 10), cats: (h.display_categories || h.categories || []).slice(0, 3),
        author: h.author || '',
      })),
    };
  },

  CFAPI: 'https://mod.mcimirror.top/curseforge/v1',
  async cfGet(path, timeout) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout || 15000);
    try {
      const r = await fetch(this.CFAPI + path, { headers: { Accept: 'application/json' }, signal: ctl.signal });
      if (!r.ok) throw new Error('CurseForge 接口 ' + r.status);
      return await r.json();
    } finally { clearTimeout(t); }
  },
  async searchCF(q, opts) {
    opts = opts || {};
    const limit = opts.limit || 8, offset = opts.offset || 0;
    const fields = { downloads: 6, follows: 2, newest: 3, updated: 3 };
    const cid = ({ resourcepack: 12, shader: 6552, datapack: 6945 })[opts.type] || 12;
    const j = await this.cfGet('/mods/search?gameId=432&classId=' + cid + '&searchFilter=' + encodeURIComponent(q || '')
      + '&pageSize=' + limit + '&index=' + offset + '&sortField=' + (fields[opts.sort] || 6) + '&sortOrder=desc', 15000);
    return {
      total: (j.pagination && j.pagination.totalCount) || 0,
      hits: (j.data || []).map((m) => ({
        cfId: m.id, id: 'cf' + m.id, title: m.name, desc: m.summary || '',
        icon: (m.logo && m.logo.thumbnailUrl) || '', downloads: m.downloadCount || 0, follows: 0,
        updated: (m.dateModified || '').slice(0, 10), cats: [],
        author: (m.authors && m.authors[0] && m.authors[0].name) || '', slug: m.slug || '',
        site: (m.links && m.links.websiteUrl) || '', src: 'cf',
      })),
    };
  },
  async projectCF(id) {
    const j = await this.cfGet('/mods/' + id, 15000), m = j.data || {};
    let body = '';
    try { const d = await this.cfGet('/mods/' + id + '/description', 15000); body = typeof d.data === 'string' ? d.data : ''; } catch (e) { }
    return {
      title: m.name, desc: m.summary || '', body: rpMdText(body), icon: (m.logo && m.logo.thumbnailUrl) || '',
      downloads: m.downloadCount || 0, follows: (m.followers || 0), cats: [], updated: (m.dateModified || '').slice(0, 10), published: '',
    };
  },
  cfFileUrl(f) {
    let u = f.downloadUrl || '';
    if (!u && f.id) u = 'https://edge.forgecdn.net/files/' + Math.floor(f.id / 1000) + '/' + (f.id % 1000) + '/' + encodeURIComponent(f.fileName || 'file.zip');
    return u.replace('https://edge.forgecdn.net/', 'https://mod.mcimirror.top/');
  },
  async versionsCF(id) {
    // CurseForge 一页最多 50 条，这里一直翻到没有下一页为止，版本列表才是“全部版本”。
    const all = [];
    for (let page = 0; page < 8; page++) {
      let j;
      try { j = await this.cfGet('/mods/' + id + '/files?pageSize=50&index=' + page, 18000); }
      catch (e) { if (page === 0) throw e; break; }
      const data = j.data || [];
      all.push(...data);
      if (data.length < 50) break;
    }
    return all.filter((f) => /\.zip$/i.test(f.fileName || '')).map((f) => ({
      id: f.id, name: f.displayName || f.fileName, num: String(f.id), game: f.gameVersions || [],
      date: (f.fileDate || '').slice(0, 10), type: f.releaseType === 1 ? 'release' : (f.releaseType === 2 ? 'beta' : 'alpha'),
      url: this.cfFileUrl(f), size: f.fileLength || 0, file: f.fileName, cf: true,
    })).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  },
  async project(slug) {
    const p = await this.apiGet('/project/' + encodeURIComponent(slug), 15000);
    return {
      id: p.id, slug: p.slug, title: p.title, desc: p.description || '', body: rpMdText(p.body || ''),
      icon: p.icon_url || '', downloads: p.downloads || 0, follows: p.followers || 0,
      cats: (p.categories || []), updated: (p.updated || '').slice(0, 10), published: (p.published || '').slice(0, 10),
    };
  },
  async versions(slug) {
    const j = await this.apiGet('/project/' + encodeURIComponent(slug) + '/version', 18000);
    const out = [];
    for (const v of (j || [])) {
      const f = (v.files || []).find((x) => /\.zip$/i.test(x.filename || '') && (x.primary || (x.url || '').indexOf('.zip') >= 0));
      if (!f) continue;
      out.push({
        id: v.id, name: v.name || v.version_number, num: v.version_number || '',
        game: v.game_versions || [], date: (v.date_published || '').slice(0, 10),
        type: v.version_type || 'release', url: f.url, size: f.size || 0, file: f.filename,
      });
    }
    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out;
  },
  // ---- zip：只取方块/物品贴图，做“额外转译” ----
  alias(name) {
    const wood = 'oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|pale_oak';
    const color = 'white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black';
    const legacy = {
      grass_top: 'grass_block_top', grass_side: 'grass_block_side', grass_side_overlay: 'grass_block_side_overlay',
      grass_side_snowed: 'grass_block_snow', grass_path_top: 'dirt_path_top', grass_path_side: 'dirt_path_side',
      brick_block: 'bricks', nether_brick: 'nether_bricks', stonebrick: 'stone_bricks', stone_slab: 'smooth_stone_slab',
      hard_clay: 'terracotta', log: 'oak_log', log_top: 'oak_log_top', planks: 'oak_planks', sapling: 'oak_sapling',
      wool: 'white_wool', water: 'water_still', lava: 'lava_still', fire: 'fire_0',
    };
    if (legacy[name]) return legacy[name];
    let m = name.match(new RegExp('^(planks|log|log_top|leaves|sapling|slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|boat|wood|stripped_log|stripped_wood|stem|stem_top|hyphae|hyphae_top)_(' + wood + ')$'));
    if (m) return m[2] + '_' + m[1];
    m = name.match(new RegExp('^(wool|concrete|concrete_powder|terracotta|stained_glass|stained_glass_pane|carpet|banner|glazed_terracotta|shulker_box)_(' + color + ')$'));
    if (m) return m[2] + '_' + m[1];
    return name;
  },
  tileOf(path) {
    const m = path.match(/assets\/minecraft\/textures\/(blocks?|items?)\/(.+)\.png$/i);
    if (!m) return -1;
    const kind = m[1].toLowerCase().startsWith('item') ? 'item' : 'block';
    const base = m[2].split('/').pop();
    const tiles = (window.ASSETS && ASSETS.tiles) || {};
    if (kind === 'item') { const k = tiles['i_' + base]; return k === undefined ? -1 : k; }
    let k = tiles[base];
    if (k === undefined) k = tiles[this.alias(base)];
    if (k === undefined) {
      const pre = base.replace(/_(top|side|bottom|front|end|inner|outer|overlay)$/i, '');
      if (pre !== base) k = tiles[pre];
    }
    return k === undefined ? -1 : k;
  },
  // ============ 统一 zip 读取与资源包解析 ============
  zipOpen(buf) {
    const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('不是有效的 zip');
    const n = dv.getUint16(eocd + 10, true); let off = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder(), entries = [], byName = {};
    for (let i = 0; i < n && off + 46 <= u8.length; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
      const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.subarray(off + 46, off + 46 + nlen)).replace(/\\/g, '/');
      off += 46 + nlen + elen + clen;
      if (!name || name.endsWith('/')) continue;
      const en = { name, method, csize, usize, lho };
      entries.push(en); byName[name] = en;
    }
    return { u8, dv, entries, byName };
  },
  zipRaw(z, en) {
    if (!en || en.lho === undefined || en.lho + 30 > z.u8.length) return null;
    const dv = z.dv;
    if (dv.getUint32(en.lho, true) !== 0x04034b50) return null;
    const lnlen = dv.getUint16(en.lho + 26, true), lelen = dv.getUint16(en.lho + 28, true);
    const start = en.lho + 30 + lnlen + lelen;
    if (start + en.csize > z.u8.length) return null;
    return z.u8.subarray(start, start + en.csize);
  },
  async zipBytes(z, en) {
    if (!en) return null;
    const raw = this.zipRaw(z, en); if (!raw) return null;
    if (en.method === 0) return raw.slice();
    if (en.method !== 8) return null;
    let data = null;
    if (typeof DecompressionStream !== 'undefined') {
      try { data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { data = null; }
    }
    if (!data) { try { data = rpInflateRaw(raw); } catch (e) { data = null; } }
    return data ? data.slice() : null;
  },
  async zipJson(z, en) {
    const b = await this.zipBytes(z, en); if (!b) return null;
    try { return JSON.parse(new TextDecoder().decode(b)); } catch (e) { return null; }
  },
  pngSize(u8) {
    if (!u8 || u8.length < 24 || u8[0] !== 0x89 || u8[1] !== 0x50) return null;
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    return [dv.getUint32(16), dv.getUint32(20)];
  },
  // 只扫描 zip 目录，把所有原版能识别的文件分类；真正的 JSON/PNG 在 buildPackData 里按需解压
  async parsePackZip(buf, onProgress) {
    const z = this.zipOpen(buf);
    const P = { z, entries: z.entries, metaEn: null, iconEn: null, soundsJsonEn: null, texMap: {}, texLookup: {}, mcmeta: {}, bs: {}, models: {}, sndFiles: {}, langFiles: {}, fontFiles: {}, fontBins: {}, particleFiles: {},
      counts: { png: 0, models: 0, bs: 0, sound: 0, lang: 0, font: 0, particle: 0, shader: 0, other: 0 } };
    for (const en of z.entries) {
      const n = en.name;
      if (n === 'pack.mcmeta') { P.metaEn = en; continue; }
      if (n === 'pack.png') { P.iconEn = en; continue; }
      if (n === 'assets/minecraft/sounds.json') { P.soundsJsonEn = en; continue; }
      let m = n.match(/^assets\/[^/]+\/textures\/.+\.png$/i);
      if (m) {
        P.texMap[n] = en; P.counts.png++;
        const t = n.match(/^assets\/([^/]+)\/textures\/(.+)\.png$/i);
        if (t) {
          const ns = t[1].toLowerCase(), rel = t[2].replace(/^blocks\//, 'block/').replace(/^items\//, 'item/');
          P.texLookup[ns + ':' + rel.toLowerCase()] = en;
        }
        continue;
      }
      if (/^assets\/minecraft\/textures\/.+\.png\.mcmeta$/i.test(n)) { P.mcmeta[n.slice(0, -7)] = en; continue; }
      m = n.match(/^assets\/minecraft\/blockstates\/([^/]+)\.json$/);
      if (m) { P.bs[m[1]] = en; P.counts.bs++; continue; }
      m = n.match(/^assets\/minecraft\/models\/(block|item)\/(.+)\.json$/);
      if (m) { P.models[m[1] + '/' + m[2]] = en; P.counts.models++; continue; }
      m = n.match(/^assets\/minecraft\/sounds\/(.+)\.(ogg|oga|wav)$/i);
      if (m) { P.sndFiles[m[1]] = en; P.counts.sound++; continue; }
      m = n.match(/^assets\/minecraft\/lang\/([a-z]{2,3}_[a-z]{2,4})\.json$/i);
      if (m) { P.langFiles[m[1].toLowerCase()] = en; P.counts.lang++; continue; }
      m = n.match(/^assets\/minecraft\/font\/(.+)\.json$/i);
      if (m) { P.fontFiles[m[1]] = en; P.counts.font++; continue; }
      m = n.match(/^assets\/minecraft\/font\/(.+)\.(ttf|otf)$/i);
      if (m) { P.fontBins[m[1] + '.' + m[2].toLowerCase()] = en; P.counts.font++; continue; }
      m = n.match(/^assets\/minecraft\/particles\/(.+)\.json$/i);
      if (m) { P.particleFiles[m[1]] = en; P.counts.particle++; continue; }
      if (/^assets\/minecraft\/font\//.test(n) || /(^|\/)textures\/font\//.test(n)) { P.counts.font++; continue; }
      if (/^assets\/minecraft\/particles\//.test(n)) { P.counts.particle++; continue; }
      if (/^assets\/minecraft\/shaders\//.test(n)) { P.counts.shader++; continue; }
    }
    if (onProgress) onProgress('scan', z.entries.length, z.entries.length);
    return P;
  },
  texEntry(P, ns, path) {
    const key = ns + ':' + String(path || '').toLowerCase();
    return P.texLookup[key] || null;
  },
  pkModelKey(r) {
    let n = String(r || '').replace(/^minecraft:/, '').replace(/^models\//, '');
    if (n.indexOf('block/') !== 0 && n.indexOf('item/') !== 0) n = 'block/' + n;
    return n;
  },
  async unzipTextures(buf, onProgress) {
    // 兼容旧记录/旧调用：只抽方块物品贴图，新导入统一走 parsePackZip + buildPackData
    this._iconBlob = null;
    const P = await this.parsePackZip(buf), z = P.z;
    let icon = null;
    if (P.iconEn && P.iconEn.usize <= 512 * 1024) { const b = await this.zipBytes(z, P.iconEn); if (b) icon = new Blob([b], { type: 'image/png' }); }
    this._iconBlob = icon;
    this._modelEntries = P.counts.models + P.counts.bs;
    const files = [];
    for (const en of z.entries) {
      if (!/assets\/minecraft\/textures\/(blocks?|items?)\/.*\.png$/i.test(en.name)) continue;
      const k = this.tileOf(en.name); if (k < 0 || en.usize > 8 * 1024 * 1024) continue;
      const data = await this.zipBytes(z, en); if (!data) continue;
      files.push({ path: en.name, tile: k, blob: new Blob([data], { type: 'image/png' }) });
      if (onProgress && files.length % 40 === 0) onProgress(files.length, P.counts.png);
    }
    return files;
  },
  base() {
    if (!this._base) this._base = window.ASSETS && ASSETS.strip;
    return this._base;
  },
  async decode(blob) {
    if (typeof blob === 'string') return await this.loadImg(blob);
    if (typeof createImageBitmap === 'function') {
      try { return await createImageBitmap(blob); } catch (e) { }
    }
    return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('贴图解码失败')); i.src = URL.createObjectURL(blob); });
  },
  // 界面贴图覆盖：先恢复原版图，再按已启用材质包叠加（Programmer Art 旧界面 / High Contrast 高对比度 / 本地包）
  async applyUiImages(images, base) {
    if (!images) return 0;
    if (base) this._uiBase = Object.assign({}, base);
    const src = this._uiBase;
    if (!src) return 0;
    for (const k in src) if (images[k] !== src[k]) images[k] = src[k];
    const want = this._uiImages || {};
    let n = 0;
    for (const k in want) {
      if (!(k in src)) continue;
      try { images[k] = await this.loadImg(want[k]); n++; } catch (e) { }
    }
    return n;
  },
  loadImg(url) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('图集读取失败')); i.src = url; });
  },
  // 把一批贴图画成“透明底覆盖图”，支持纵向动画帧
  async buildOverlay(files, baseURL, onProgress) {
    const base = await this.loadImg(baseURL);
    const cv = document.createElement('canvas'); cv.width = base.width; cv.height = base.height;
    const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false;
    const cols = (window.ASSETS && ASSETS.cols) || 1;
    let n = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      let im;
      try { im = await this.decode(f.blob); } catch (e) { continue; }
      const sw = 16, frames = Math.max(1, f.frames || 1);
      const srcFrames = f.srcFrames && f.srcFrames.length ? f.srcFrames : null;
      for (let k = 0; k < frames; k++) {
        const fidx = srcFrames ? (srcFrames[k] >>> 0) : k;
        const sy = fidx * sw;
        if (sy + sw > im.height) break;
        const slot = f.tile + k;
        if (slot < 0 || slot >= ASSETS.count) break;
        cx.drawImage(im, 0, sy, sw, sw, (slot % cols) * 16, Math.floor(slot / cols) * 16, 16, 16);
      }
      if (im.close) im.close(); else URL.revokeObjectURL(im.src);
      n++;
      if (onProgress && n % 60 === 0) onProgress(n, files.length);
      if (n % 50 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return await new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
  },
  async haveRoom(bytes) {
    try {
      if (!navigator.storage || !navigator.storage.estimate) return true;
      const e = await navigator.storage.estimate();
      const free = (e.quota || 0) - (e.usage || 0);
      return free > bytes * 2 + 16 * 1048576;
    } catch (e) { return true; }
  },
  async makeOverlayFor(p) {
    if (p.overlay) return p.overlay;
    if (p.overlay === null) return null;
    if (!p.zip) return null;
    const files = await this.unzipTextures(await p.zip.arrayBuffer());
    if (!files.length) { p.overlay = null; await this.put(p); return null; }
    const ov = await this.buildOverlay(files, this.base());
    if (!ov) return null;
    p.overlay = ov; p.count = files.length;
    await this.put(p);
    return ov;
  },
  async slim() {
    let freed = 0;
    for (const p of await this.all()) {
      if (!p.zip) continue;
      try {
        if (!p.overlay && p.overlay !== null) await this.makeOverlayFor(p);
        // 新管线：模型/界面/音效/贴图/动画信息已经从 zip 解出来单独存了，原 zip 不是必需
        if (!p.overlay && !p.stats && !p.vm && !p.images && !p.ctiles && !p.anims && !p.snd && !p.lang) continue;
        freed += p.zip.size || 0;
        p.zip = null; p.slim = true; p.changed = Date.now();
        await this.put(p);
      } catch (e) { console.warn('精简失败', p.title, e); }
    }
    return freed;
  },
  countLabel(p) {
    const s = p && p.stats;
    if (s) {
      const parts = [];
      const tex = (s.tex || 0) + (s.custom || 0);
      if (tex) parts.push(tex + '贴图');
      if (s.models) parts.push(s.models + '模型');
      if (s.font) parts.push(s.font + '字体');
      if (s.particle) parts.push(s.particle + '粒子');
      if (s.ui) parts.push(s.ui + '界面');
      if (s.etex) parts.push(s.etex + '实体贴图');
      if (s.sounds) parts.push(s.sounds + '音效');
      if (parts.length) return parts.join(' ');
      return (p.count || 0) + ' 项';
    }
    return p.model ? (p.count || 0) + ' 个模型' : (p.count || 0) + ' 张';
  },
  statsText(p) {
    const s = p && p.stats; if (!s) return p.desc || '';
    const a = [];
    const tex = (s.tex || 0) + (s.custom || 0);
    if (tex) a.push('贴图 ' + tex + (s.anim ? '（动画 ' + s.anim + '）' : ''));
    if (s.models) a.push('模型 ' + s.models + '（方块 ' + (s.blocks || 0) + ' / 物品 ' + (s.items || 0) + '）');
    if (s.font || s.fontTtf) { const fb = []; if (s.font) fb.push(s.font + ' 字'); if (s.fontTtf) fb.push(s.fontTtf + ' 个 TTF'); a.push('字体 ' + fb.join(' + ')); }
    if (s.particle || s.particleDefs) { const pb = []; if (s.particle) pb.push(s.particle + ' 张贴图'); if (s.particleDefs) pb.push(s.particleDefs + ' 个定义'); a.push('粒子 ' + pb.join(' / ')); }
    if (s.ui) a.push('界面/实体图 ' + s.ui);
    if (s.etex) a.push('实体贴图 ' + s.etex);
    if (s.sounds) a.push('音效 ' + s.sounds);
    if (s.lang) a.push('语言 ' + s.lang);
    if (s.format) a.push('原版格式 ' + s.format);
    return a.join('，') || '未识别到可渲染内容';
  },
  async applyLive(live, onProgress) {
    const packs = (await this.all()).filter((p) => p.enabled);
    const base = this.base();
    if (window.ASSETS) {
      if (!window.ASSETS.animMeta) window.ASSETS.animMeta = {};
      if (!this._tilesBase) { this._tilesBase = Object.assign({}, ASSETS.tiles); this._animsBase = Object.assign({}, ASSETS.anims || {}); this._animMetaBase = Object.assign({}, ASSETS.animMeta); }
      for (const k in ASSETS.tiles) if (!(k in this._tilesBase)) delete ASSETS.tiles[k];
      Object.assign(ASSETS.tiles, this._tilesBase);
      for (const k in ASSETS.anims) if (!(k in this._animsBase)) delete ASSETS.anims[k];
      Object.assign(ASSETS.anims, this._animsBase);
      for (const k in ASSETS.animMeta) if (!(k in this._animMetaBase)) delete ASSETS.animMeta[k];
      Object.assign(ASSETS.animMeta, this._animMetaBase);
    }
    const uiImages = {}, etexOverrides = {};
    const allLang = {}, sndFiles = {}, sndEvents = {}, fontGlyphs = {}, fontImages = {}, fontTtfs = [];
    const atlasCols = (window.ASSETS && ASSETS.cols) || 1;
    if (window.ASSETS) {
      if (!this._atlasBaseCount) this._atlasBaseCount = ASSETS.count || 0;
      if (!this._atlasCap) this._atlasCap = (Math.ceil(this._atlasBaseCount / Math.max(1, atlasCols)) + 3) * Math.max(1, atlasCols);
      ASSETS.count = this._atlasCap;
    }
    for (const p of packs) {
      if (p.images) Object.assign(uiImages, p.images);
      if (p.etex) Object.assign(etexOverrides, p.etex);
      if (p.lang && p.lang.zh_cn) Object.assign(allLang, p.lang.zh_cn);
      if (p.snd && p.snd.length) for (const r of p.snd) if (r && r.name && r.blob) sndFiles[r.name] = r.blob;
      if (p.sndEvents) for (const ev in p.sndEvents) sndEvents[ev] = p.sndEvents[ev];
      if (p.font) {
        const pre = String(p.id || p.title || 'pack') + '#';
        if (p.font.glyphs) {
          for (const ch in p.font.glyphs) { const g = Object.assign({}, p.font.glyphs[ch]); g.i = pre + g.i; fontGlyphs[ch] = g; }
          if (p.font.images) for (let i = 0; i < p.font.images.length; i++) fontImages[pre + i] = p.font.images[i];
        }
        if (p.font.ttfs && p.font.ttfs.length) {
          for (const t of p.font.ttfs) if (t && t.data) fontTtfs.push(Object.assign({}, t, { family: 'opus_rp_ttf_' + (pre + fontTtfs.length).replace(/[^a-zA-Z0-9_]/g, '_') }));
        }
      }
    }
    let fontApplied = 0;
    if (typeof Font !== 'undefined' && Font.setCustom) {
      const fk = Object.keys(fontGlyphs);
      if (fk.length || fontTtfs.length) {
        const imgs = {};
        await Promise.all(Object.keys(fontImages).map(async (k) => { try { imgs[k] = await this.loadImg(fontImages[k]); } catch (e) { } }));
        Font.setCustom({ glyphs: fontGlyphs, imgs, ttfs: fontTtfs });
        if (Font.loadTtfs) await Font.loadTtfs(fontTtfs); else if (typeof Font.loadTtfs !== 'function') { }
        fontApplied = fk.length + fontTtfs.length;
      } else { Font.setCustom(null); if (Font.loadTtfs) await Font.loadTtfs([]); }
    }
    const prevUiKeys = this._lastUiKeys || [];
    this._uiImages = uiImages; this._lastUiKeys = Object.keys(uiImages);
    const changedUiKeys = Array.from(new Set(prevUiKeys.concat(this._lastUiKeys)));
    // 图块：按启用顺序叠加覆盖图 + 把新贴图/动画分配到空闲的图集槽位
    let url = base, replaced = 0, skipped = 0, drawn = false, cv = null, cx = null;
    const cols = atlasCols, count = (window.ASSETS && ASSETS.count) || 0;
    const ensureCv = async () => {
      if (cv) return true;
      try {
        const img = await this.loadImg(base);
        const rows = Math.ceil(count / cols);
        cv = document.createElement('canvas');
        cv.width = Math.max(img.width, cols * 16); cv.height = Math.max(img.height, rows * 16);
        cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(img, 0, 0);
        return true;
      } catch (e) { skipped++; return false; }
    };
    const usedSlots = new Set();
    if (window.ASSETS) {
      for (const k in ASSETS.tiles) usedSlots.add(ASSETS.tiles[k]);
      // 原版动画占用的后续帧层没有单独的 tiles 键，也必须保留，否则会把水/火/岩浆动画的帧层覆盖掉
      for (const k in ASSETS.anims) {
        const c = ASSETS.anims[k] || 0, s0 = ASSETS.tiles[k];
        if (s0 !== undefined && c > 1) for (let j = 0; j < c; j++) usedSlots.add(s0 + j);
      }
    }
    const freeSlots = [];
    for (let i = 0; i < count; i++) if (!usedSlots.has(i)) freeSlots.push(i);
    const takeRun = (n) => {
      for (let i = 0; i + n <= freeSlots.length; i++) {
        let ok = true;
        for (let j = 1; j < n; j++) if (freeSlots[i + j] !== freeSlots[i] + j) { ok = false; break; }
        if (ok) { const s = freeSlots[i]; freeSlots.splice(i, n); return s; }
      }
      return -1;
    };
    for (const p of packs) {
      if (p.ctiles && p.ctiles.length && window.ASSETS) {
        for (const ct of p.ctiles) {
          if (!ct || !ct.key || !ct.blob) continue;
          const frames = Math.max(1, ct.frames || 1);
          let slot, cap = frames;
          if (ct.key.indexOf('rp:') === 0) {
            if (ASSETS.tiles[ct.key] === undefined) {
              slot = takeRun(frames);
              if (slot < 0) { skipped++; continue; }
              ASSETS.tiles[ct.key] = slot;
            } else slot = ASSETS.tiles[ct.key];
          } else {
            if (ASSETS.tiles[ct.key] === undefined) { skipped++; continue; }
            slot = ASSETS.tiles[ct.key];
            const maxF = (this._animsBase && this._animsBase[ct.key]) || 1;
            cap = Math.min(frames, maxF);
          }
          ASSETS.anims[ct.key] = cap > 1 ? cap : 0;
          if (cap > 1) ASSETS.animMeta[ct.key] = { ft: ct.frametime == null ? (ct.key.indexOf('rp:') === 0 ? 1 : 2) : ct.frametime, interp: !!ct.interpolate };
          else delete ASSETS.animMeta[ct.key];
          if (!(await ensureCv())) continue;
          let im; try { im = await this.decode(ct.blob); } catch (e) { skipped++; continue; }
          const srcFrames = ct.srcFrames || null;
          for (let k = 0; k < cap; k++) {
            const fidx = srcFrames ? (srcFrames[k] >>> 0) : k, sy = fidx * 16;
            if (sy + 16 > im.height) break;
            const s2 = slot + k; if (s2 < 0 || s2 >= count) break;
            cx.drawImage(im, 0, sy, 16, 16, (s2 % cols) * 16, Math.floor(s2 / cols) * 16, 16, 16);
          }
          if (im.close) im.close(); else if (im.src) URL.revokeObjectURL(im.src);
          drawn = true; replaced++;
        }
      }
      if (p.anims && window.ASSETS) for (const k in p.anims) if (ASSETS.tiles[k] !== undefined && !(p.ctiles && p.ctiles.some((c) => c.key === k))) {
        const v = p.anims[k] || 0; ASSETS.anims[k] = v; if (!v) delete ASSETS.animMeta[k];
      }
      if (p.animMeta && window.ASSETS) for (const k in p.animMeta) if (ASSETS.tiles[k] !== undefined && ASSETS.anims[k]) {
        const m = p.animMeta[k];
        ASSETS.animMeta[k] = { ft: Math.max(1, Math.min(127, (m && m.ft) || 2)), interp: !!(m && m.interp) };
      }
      if (p.overlay && p.overlay !== null) {
        if (!(await ensureCv())) continue;
        try { const o = await this.decode(p.overlay); cx.drawImage(o, 0, 0); drawn = true; replaced += (p.stats ? (p.stats.tex || 0) : (p.count || 0)); } catch (e) { skipped++; }
        continue;
      }
      if (p.overlay === undefined && p.zip) {
        // 旧记录兼容：现场解 zip 贴图
        try {
          const files = await this.unzipTextures(await p.zip.arrayBuffer());
          if (!files.length) continue;
          if (!(await ensureCv())) continue;
          for (let i = 0; i < files.length; i++) {
            const f = files[i]; let im;
            try { im = await this.decode(f.blob); } catch (e) { skipped++; continue; }
            const sw = 16, sy = 0;
            cx.drawImage(im, 0, sy, sw, sw, (f.tile % cols) * 16, Math.floor(f.tile / cols) * 16, 16, 16);
            if (im.close) im.close(); else URL.revokeObjectURL(im.src);
            replaced++; drawn = true;
            if (replaced % 40 === 0) await new Promise((r) => setTimeout(r, 0));
          }
        } catch (e) { console.warn('材质包读取失败', p.title, e); skipped++; }
      }
    }
    // 粒子定义：解析 textures → 图集槽位层（已有 p_<名> 或新开的 rp:p_<名>）
    if (window.ASSETS) {
      const pdefs = {};
      for (const p of packs) {
        if (!p.particleDefs) continue;
        for (const pname in p.particleDefs) {
          const list = [];
          for (const tn of p.particleDefs[pname]) {
            const key = 'p_' + String(tn).replace(/^minecraft:/i, '').replace(/^\/+/, '').toLowerCase().split('/').pop();
            const slot = ASSETS.tiles[key] !== undefined ? ASSETS.tiles[key] : ASSETS.tiles['rp:' + key];
            if (slot !== undefined) list.push(slot);
          }
          if (list.length) pdefs[pname] = list;
        }
      }
      ASSETS.particleDefs = pdefs;
    }
    if (cv && drawn) url = cv.toDataURL('image/png');
    if (window.ASSETS) ASSETS.strip = url;
    window.__RPACK_N = replaced;
    if (typeof initAnimTable === 'function') { try { initAnimTable(); } catch (e) { } }
    const modelCount = await this.applyModels(packs);
    // 语言包键（给 zhT / 动态文本用）
    if (typeof EXTRA !== 'undefined') {
      if (!this._langBase) this._langBase = Object.assign({}, EXTRA.lang || {});
      EXTRA.lang = Object.assign({}, this._langBase, allLang);
      if (typeof window.__opusLangLoadedHook === 'function') { try { window.__opusLangLoadedHook(); } catch (e) { } }
    }
    // 音效事件与音频文件索引
    this.soundEvents = sndEvents;
    this.soundBlobs = sndFiles;
    // 实体贴图覆盖（3D 实体模型）：由 Renderer.etex 优先读取；切包时清掉 @ 缓存以便重新上传 GL 纹理
    const prevEtex = this._etexOverrides || {};
    this._etexOverrides = etexOverrides;
    this._lastEtexKeys = Object.keys(etexOverrides);
    const etexChanged = this._lastEtexKeys.length !== Object.keys(prevEtex).length || this._lastEtexKeys.some((k) => prevEtex[k] !== etexOverrides[k]);
    if (etexChanged && window.game && window.game.renderer) {
      const r = window.game.renderer, gl = r.gl;
      if (r.entityTex) for (const k of Object.keys(r.entityTex)) if (k.indexOf('@') === 0) { try { gl.deleteTexture(r.entityTex[k]); } catch (e) { } delete r.entityTex[k]; }
      if (r.images) for (const k of Object.keys(r.images)) if (k.indexOf('@') === 0) delete r.images[k];
      if (r._etexWait) r._etexWait.clear();
    }
    if (window.Sound) { try { if (Sound.buffers && Sound.buffers.clear) { Sound.buffers.clear(); Sound.cacheBytes = 0; } if (Sound.pending && Sound.pending.clear) Sound.pending.clear(); } catch (e) { } }
    if (window.game && window.game.renderer && window.game.renderer.images && this._uiBase) {
      try {
        await this.applyUiImages(window.game.renderer.images, this._uiBase);
        if (window.game.renderer.refreshEntityTextures) window.game.renderer.refreshEntityTextures(changedUiKeys);
        if (window.game.ui) {
          if (window.game.ui.tileCache) window.game.ui.tileCache.clear();
          if (window.game.ui.tilePatterns) window.game.ui.tilePatterns.clear();
        }
      } catch (e) { console.warn('界面材质包应用失败', e); }
    }
    if (live && window.game && window.game.state === 'play' && window.game.renderer && window.game.renderer.reloadTiles) {
      await window.game.renderer.reloadTiles(url);
      await this.rebuildForModels();
    }
    return { packs: packs.length, replaced, skipped, models: modelCount, images: this._lastUiKeys.length, sounds: Object.keys(sndFiles).length,
      events: Object.keys(sndEvents).length, lang: Object.keys(allLang).length, font: fontApplied };
  },
  async boot() {
    try {
      try {
        if (navigator.storage && navigator.storage.estimate) {
          const e = await navigator.storage.estimate();
          if ((e.quota || 0) - (e.usage || 0) < 12 * 1048576) await this.slim();
        }
      } catch (e) { }
      const r = await this.applyLive(false);
      if (r.packs) console.log('[材质包] ' + r.packs + ' 个已启用，替换 ' + r.replaced + ' 张贴图');
    } catch (e) { console.warn('[材质包] 启动应用失败', e); }
  },
  // 兼容旧调用：读取 zip 里的 blockstates 与所有模型 JSON
  async scanModelZip(buf, onProgress) {
    const P = await this.parsePackZip(buf), bs = {}, models = {};
    let done = 0;
    for (const path in P.bs) {
      if (P.bs[path].usize > 2 * 1024 * 1024) continue;
      const obj = await this.zipJson(P.z, P.bs[path]); if (obj) bs[path] = obj;
      if (onProgress && (++done % 30 === 0)) onProgress(done, P.counts.models + P.counts.bs);
    }
    for (const key in P.models) {
      if (P.models[key].usize > 2 * 1024 * 1024) continue;
      const obj = await this.zipJson(P.z, P.models[key]); if (obj) models[key] = obj;
      if (onProgress && (++done % 30 === 0)) onProgress(done, P.counts.models + P.counts.bs);
      if (done % 30 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    return { bs, models };
  },
  buildVMData(raw, P) {
    if (!raw || !raw.bs || !raw.models) return null;
    const models = raw.models, TPL = window.RPACK_MODELS || {};
    const baseModels = (typeof VM !== 'undefined' && VM.data && VM.data.models) || [];
    const baseIn = {}; for (const m of baseModels) baseIn[m.name] = m;
    const baseItems = (typeof VM !== 'undefined' && VM.data && VM.data.items) || {};
    const norm = (r) => String(r || '').replace(/^minecraft:/, '');
    const mkey = (r) => this.pkModelKey(r);
    const lookup = (ns, path) => {
      if (!P || !P.texLookup) return null;
      let n = String(path || '').toLowerCase();
      const tries = [n];
      if (n.indexOf('block/') === 0) tries.push('blocks/' + n.slice(6)); else if (n.indexOf('blocks/') === 0) tries.push('block/' + n.slice(7));
      if (n.indexOf('item/') === 0) tries.push('items/' + n.slice(5)); else if (n.indexOf('items/') === 0) tries.push('item/' + n.slice(6));
      if (n.indexOf('/') < 0) tries.push('block/' + n, 'item/' + n);
      for (const t of tries) { const e = P.texLookup[ns + ':' + t]; if (e) return e; }
      return null;
    };
    const ctx = { refs: {}, texLookup: P && P.texLookup };
    const tileFor = (fullRef, texs) => {
      let t = fullRef, d = 0;
      if (typeof t !== 'string') return null;
      while (t && t[0] === '#' && d < 10) {
        const nxt = texs && texs[t.slice(1)];
        if (!nxt || nxt === t) return null;
        t = nxt; d++;
      }
      if (!t || typeof t !== 'string' || t[0] === '#') return null;
      let ns = 'minecraft', path = norm(t).replace(/^textures\//, '');
      if (/^[a-z0-9_.-]+:/.test(path)) { const q = path.split(':'); ns = q[0].toLowerCase(); path = q[1]; }
      path = path.replace(/^blocks\//, 'block/').replace(/^items\//, 'item/');
      const parts = path.split('/'), base = parts[parts.length - 1], tiles = (window.ASSETS && ASSETS.tiles) || {};
      let key = null;
      if (ns === 'minecraft') {
        const dir = parts.length === 2 ? parts[0] : null;
        if (dir === 'block' || !dir) {
          const cands = [base, this.alias(base)];
          if (parts.length > 2) { const pre = base.replace(/_(top|side|bottom|front|end|inner|outer|overlay)$/i, ''); cands.push(pre); }
          for (const c of cands) if (tiles[c] !== undefined) { key = c; break; }
        } else if (dir === 'item') {
          if (tiles['i_' + base] !== undefined) key = 'i_' + base;
          else if (tiles[base] !== undefined) key = base;
        }
      }
      if (key) { ctx.refs[key] = { ns, path }; return key; }
      // 没有现成图块：只有 zip 里真的有这张贴图才建自定义图块
      if (lookup(ns, path)) { const k = 'rp:' + ns + ':' + path; ctx.refs[k] = { ns, path }; return k; }
      // 非方块/物品贴图但名字正好命中已有图块（少数旧包）
      if (ns === 'minecraft' && tiles[base] !== undefined) return base;
      return null;
    };
    const memo = new Map();
    const resolve = (key, stack) => {
      key = mkey(key);
      if (memo.has(key)) return memo.get(key);
      const chain = stack || [];
      if (chain.indexOf(key) >= 0 || chain.length > 12) return { elements: [], textures: {}, display: {}, ao: true };
      const m = models[key] || TPL[key];
      if (!m) {
        const bm = baseIn[key];
        if (bm) {
          const o = { elements: bm.elements || [], textures: {}, display: bm.display || {}, ao: bm.ao !== false, compiledElements: true, gen: !!bm.gen, layers: bm.layers || null, name: key };
          memo.set(key, o); return o;
        }
        return { elements: [], textures: {}, display: {}, ao: true };
      }
      let base = { elements: [], textures: {}, display: {}, ao: true, gen: false, entity: false, compiledElements: false, tints: null, light: 'side' };
      const par = m.parent ? norm(m.parent) : null;
      if (par) {
        if (par === 'builtin/generated') base.gen = true;
        else if (par === 'builtin/entity') base.entity = true;
        else {
          const p = resolve(par, chain.concat(key));
          if (p) {
            base = Object.assign({}, p, { textures: Object.assign({}, p.textures), display: Object.assign({}, p.display), tints: p.tints || null });
          }
        }
      }
      if (Array.isArray(m.elements)) { base.elements = m.elements; base.compiledElements = false; }
      if (m.ambientocclusion !== undefined) base.ao = !!m.ambientocclusion;
      if (m.textures) for (const k in m.textures) base.textures[k] = m.textures[k];
      if (m.display) for (const k in m.display) base.display[k] = m.display[k];
      if (m.tints) base.tints = m.tints;
      if (m.gui_light === 'front') base.light = 'front';
      if (!m.elements && base.compiledElements) { /* 父级是原版烘焙模型：图形保留，只继承显示变换与子贴图覆盖 */ }
      memo.set(key, base); return base;
    };
    const convDisplay = (disp, fallback, defDisp) => {
      if (!disp || !Object.keys(disp).length) disp = defDisp || (TPL[fallback] && TPL[fallback].display) || {};
      const out = {};
      for (const k in disp) {
        const d = disp[k] || {};
        out[k] = { r: d.rotation || d.r || [0, 0, 0], t: d.translation || d.t || [0, 0, 0], s: d.scale || d.s || [1, 1, 1] };
      }
      return out;
    };
    const normTints = (tints) => {
      if (!Array.isArray(tints)) return null;
      return tints.map((t) => {
        if (typeof t === 'number') return { type: 'minecraft:constant', value: t };
        if (t && typeof t === 'object') { const o = Object.assign({}, t); if (!o.type && o.value !== undefined) o.type = 'minecraft:constant'; return o; }
        return null;
      });
    };
    const conv = (key) => {
      const r = resolve(key);
      if (r.entity) return null;
      const isGen = !!(r.gen && r.layers !== null) || !!r.gen;
      if (isGen) {
        const rawLayers = [], rawTints = [];
        for (let i = 0; i < 5; i++) {
          const v = r.textures['layer' + i]; if (!v) continue;
          const tk = tileFor(v, r.textures); if (!tk) continue;
          rawLayers.push(tk); rawTints.push(r.tints && r.tints[i] ? r.tints[i] : null);
        }
        if (!rawLayers.length) return null;
        const tints = rawTints.some((x) => x) ? normTints(rawTints.map((x) => x || { type: 'minecraft:constant', value: 0xFFFFFF })) : (r.tints ? normTints(r.tints) : null);
        return { name: key, ao: false, gen: true, light: 'front', layers: rawLayers, tints, display: convDisplay(r.display, 'item/generated') };
      }
      let els = [];
      if (r.compiledElements) {
        els = (r.elements || []).map((e) => JSON.parse(JSON.stringify(e)));
      } else {
        for (const el of (r.elements || [])) {
          const e = { from: el.from, to: el.to };
          if (el.rotation) e.rot = el.rotation;
          if (el.shade === false) e.shade = false;
          const fs = {};
          for (const dn in (el.faces || {})) {
            const f = el.faces[dn]; if (!f) continue;
            const tex = tileFor(f.texture, r.textures); if (!tex) continue;
            fs[dn] = { uv: f.uv || [0, 0, 16, 16], tex, cull: f.cullface || null, tint: f.tintindex !== undefined ? f.tintindex : -1, rot: f.rotation || 0 };
          }
          e.faces = fs;
          if (Object.keys(fs).length) els.push(e);
        }
        // Xray 的方块模型是一层贴着方块边界的 0.5 像素薄壳：清空后地块完全不可见，矿石/实体保持原样
        const thin = els.length > 0 && els.every((e) => {
          const d = [e.to[0] - e.from[0], e.to[1] - e.from[1], e.to[2] - e.from[2]];
          return Math.min(d[0], d[1], d[2]) <= 1.01 && Math.max(d[0], d[1], d[2]) >= 15;
        });
        if (thin) { els = []; r.thin = true; }
      }
      return { name: key, ao: r.ao !== false, gen: false, light: r.light || 'side', elements: els, display: convDisplay(r.display, 'block/block'), tints: r.tints ? normTints(r.tints) : null };
    };
    // builtin/entity：宝箱、潜影盒、盾牌、旗帜、头颅、三叉戟等原版特殊渲染物品。
    // 保留并合并资源包给的 display 变换（GUI/手持/展示框朝向与大小），特殊渲染器按它画图标；
    // 方块状态引用 builtin/entity 不进入方块列表（避免空模型覆盖方块几何）。
    const entityModel = (key) => {
      const r = resolve(key);
      if (!r || !r.entity || (r.elements && r.elements.length)) return null;
      const bi = baseIn[key] || {};
      const bd = bi.display || {}, md = Object.assign({}, bd);
      for (const k in (r.display || {})) md[k] = r.display[k];
      return { name: key, ao: false, gen: false, light: r.light || 'side', elements: [], entity: true,
        display: convDisplay(md, 'item/generated', bd), baseGui: (bd.gui || null),
        tints: r.tints ? normTints(r.tints) : null };
    };
    const idx = new Map(), list = [], entIdx = new Map();
    const getEntityModel = (name) => {
      name = mkey(name);
      if (entIdx.has(name)) return entIdx.get(name);
      const em = entityModel(name); if (!em) return -1;
      const i = list.length; entIdx.set(name, i); list.push(em); return i;
    };
    const get = (name) => {
      name = mkey(name);
      if (idx.has(name)) return idx.get(name);
      const c = conv(name);
      if (!c) return -1;
      const i = list.length; idx.set(name, i); list.push(c); return i;
    };
    const blocks = {};
    let matched = 0;
    for (const id in raw.bs) {
      if (typeof BID !== 'undefined' && BID[id] === undefined) continue;
      const item = raw.bs[id], out = {};
      if (!item) continue;
      if (item.variants) {
        const vars = [];
        for (const cond in item.variants) {
          const arr0 = Array.isArray(item.variants[cond]) ? item.variants[cond] : [item.variants[cond]];
          const props = {};
          String(cond).split(',').forEach((kv) => { if (!kv) return; const q = kv.split('='); props[q[0]] = q[1]; });
          const arr = [];
          for (const v of arr0) {
            if (!v || !v.model) continue;
            const mi = get(v.model); if (mi < 0) continue;
            arr.push({ m: mi, x: v.x || 0, y: v.y || 0, uvlock: !!v.uvlock, w: v.weight || 1 });
          }
          if (arr.length) vars.push([props, arr]);
        }
        if (vars.length) out.variants = vars;
      } else if (item.multipart) {
        const mp = [];
        for (const part of item.multipart) {
          const arr0 = Array.isArray(part.apply) ? part.apply : [part.apply];
          const arr = [];
          for (const v of arr0) {
            if (!v || !v.model) continue;
            const mi = get(v.model); if (mi < 0) continue;
            arr.push({ m: mi, x: v.x || 0, y: v.y || 0, uvlock: !!v.uvlock, w: v.weight || 1 });
          }
          if (arr.length) mp.push([part.when || {}, arr]);
        }
        if (mp.length) out.multipart = mp;
      }
      if (out.variants || out.multipart) { blocks[id] = out; matched++; }
    }
    // 物品模型：models/item/*.json；方块物品（内置 item.m 指向 block/xxx）也跟随包内 block 模型更新
    const items = {}; let itemCount = 0;
    const overrideItem = (ik, baseEnt, modelName) => {
      const r = resolve(modelName);
      if (r && r.entity && !(r.elements && r.elements.length)) {
        if (!(baseEnt && baseEnt.special)) return false;
        const emi = getEntityModel(modelName); if (emi < 0) return false;
        const em = list[emi], ent = { m: emi, entity: true, special: baseEnt.special };
        if (em.tints || (baseEnt && baseEnt.tints)) ent.tints = em.tints || baseEnt.tints;
        items[ik] = ent; itemCount++;
        return true;
      }
      const mi = get(modelName); if (mi < 0) return false;
      const m = list[mi];
      if (!(m && (m.gen ? (m.layers && m.layers.length) : (m.elements && m.elements.length)))) return false;
      const ent = { m: mi };
      const tints = m.tints || (baseEnt && baseEnt.tints) || null;
      if (tints) ent.tints = tints;
      if (baseEnt && baseEnt.special) ent.special = baseEnt.special;
      items[ik] = ent; itemCount++;
      return true;
    };
    for (const key in models) {
      if (key.indexOf('item/') !== 0) continue;
      const ik = key.slice(5);
      if (!(ik in baseItems)) continue;
      overrideItem(ik, baseItems[ik], key);
    }
    for (const ik in baseItems) {
      if (items[ik]) continue;
      const bm = baseModels[baseItems[ik].m];
      if (!bm || !bm.name || bm.name.indexOf('block/') !== 0) continue;
      if (models[bm.name]) overrideItem(ik, baseItems[ik], bm.name);
    }
    if (!matched && !itemCount) return null;
    const vm = { models: list, blocks, items, count: matched + itemCount, blockCount: matched, itemCount, refs: ctx.refs, baseN: baseModels.length };
    vm._refs = ctx.refs;
    return vm;
  },
  // 把 parsePackZip 扫到的目录真正解成可存档、可渲染的数据（贴图覆盖图、模型、自定义图块、动画、界面、音效、语言）
  // 自定义字体：解析 assets/minecraft/font/default.json 里的 bitmap / space / reference 提供器
  async buildFontData(P) {
    const files = P.fontFiles || {}, bins = P.fontBins || {};
    if (!Object.keys(files).length && !Object.keys(bins).length) return null;
    const z = P.z, glyphs = {}, images = [], imgIndex = {}, seen = {}, ttfs = [], seenTtf = new Set();
    const normId = (id) => String(id || '').replace(/^minecraft:/, '').replace(/^fonts?\//, '');
    const normTtf = (f) => String(f || '').replace(/^minecraft:/, '').replace(/^\/+/, '').replace(/^fonts?\//, '');
    const findTtf = (file) => {
      const raw = normTtf(file); if (!raw) return null;
      const cands = [raw];
      if (raw.indexOf('font/') === 0) cands.push(raw.slice(5));
      cands.push(raw.split('/').pop());
      for (const c of cands) { if (bins[c] !== undefined) return { en: bins[c], name: c }; }
      const low = raw.toLowerCase();
      for (const k in bins) { const kl = k.toLowerCase(); if (kl === low || kl.split('/').pop() === low.split('/').pop()) return { en: bins[k], name: k }; }
      return null;
    };
    const bytesToDataUrl = (b, mime) => {
      const u8 = b instanceof Uint8Array ? b : new Uint8Array(b); let s = '';
      for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      return 'data:' + mime + ';base64,' + btoa(s);
    };
    const loadJson = async (id) => {
      id = normId(id); const en = files[id]; if (!en) return null;
      if (!(id in seen)) seen[id] = await this.zipJson(z, en);
      return seen[id];
    };
    const addBitmap = async (pr) => {
      let fp = String(pr.file || '').replace(/^minecraft:/, '').replace(/^textures\//, '');
      const en = P.texLookup['minecraft:' + fp.toLowerCase()] || P.texMap['assets/minecraft/textures/' + fp];
      if (!en) return 0;
      const b = await this.zipBytes(z, en); if (!b) return 0;
      const dim = this.pngSize(b); if (!dim || !dim[0] || !dim[1] || dim[0] > 4096 || dim[1] > 4096) return 0;
      let im; try { im = await this.decode(new Blob([b], { type: 'image/png' })); } catch (e) { return 0; }
      const cv = document.createElement('canvas'); cv.width = dim[0]; cv.height = dim[1];
      const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(im, 0, 0);
      if (im.close) im.close(); else if (im.src) URL.revokeObjectURL(im.src);
      const data = cx.getImageData(0, 0, dim[0], dim[1]).data;
      let ii = imgIndex[fp];
      if (ii === undefined) { ii = imgIndex[fp] = images.length; images.push(cv.toDataURL('image/png')); }
      const rows = Array.isArray(pr.chars) ? pr.chars : (typeof pr.chars === 'string' ? [pr.chars] : []);
      const cellH = Math.max(1, (pr.height | 0) || 8);
      let cols = 0; for (const row of rows) cols = Math.max(cols, Array.from(String(row)).length);
      if (!rows.length || !cols) return 0;
      const cellW = Math.floor(dim[0] / cols); if (cellW < 1) return 0;
      const ascentSrc = pr.ascent != null ? +pr.ascent : (7 * cellH / 8);
      const scale = 8 / cellH;                    // 原版行高 8 GUI 像素
      const topGui = 7 - ascentSrc * scale;
      let n = 0;
      for (let r = 0; r < rows.length; r++) {
        const cps = Array.from(String(rows[r]));
        for (let c = 0; c < cps.length; c++) {
          const ch = cps[c]; if (!ch || glyphs[ch]) continue;
          const x0 = c * cellW, y0 = r * cellH;
          if (y0 + cellH > dim[1]) continue;
          let right = -1;
          for (let xx = cellW - 1; xx >= 0 && right < 0; xx--) {
            for (let yy = 0; yy < cellH; yy++) {
              if (data[((y0 + yy) * dim[0] + (x0 + xx)) * 4 + 3] > 0) { right = xx; break; }
            }
          }
          const gw = right + 1, dispW = gw * scale;
          const adv = gw > 0 ? (dispW + 1) : (ch === ' ' ? 4 : 1);
          glyphs[ch] = { i: ii, x: x0, y: y0, w: gw, h: cellH, dw: Math.max(1, Math.round(dispW * 2)), dh: 16,
            t: Math.round(topGui * 2), a: Math.round(adv * 100) / 100 };
          n++;
        }
      }
      return n;
    };
    const visit = async (id, depth, active) => {
      if (depth > 10) return 0;
      id = normId(id);
      if (active.has(id)) return 0;
      active.add(id);
      const obj = await loadJson(id);
      if (!obj || !Array.isArray(obj.providers)) { active.delete(id); return 0; }
      let n = 0;
      for (const pr of obj.providers) {
        if (!pr || typeof pr !== 'object') continue;
        const ty = String(pr.type || '').replace(/^minecraft:/, '');
        if (ty === 'reference' && pr.id) n += await visit(pr.id, depth + 1, active);
        else if (ty === 'bitmap') { try { n += await addBitmap(pr); } catch (e) { } }
        else if (ty === 'ttf' || ty === 'otf') {
          const hit = findTtf(pr.file);
          if (hit && !seenTtf.has(hit.name)) {
            seenTtf.add(hit.name);
            try {
              const b = await this.zipBytes(z, hit.en);
              if (b && b.length && b.length <= 24 * 1024 * 1024) {
                ttfs.push({ name: hit.name, data: bytesToDataUrl(b, ty === 'otf' ? 'font/otf' : 'font/ttf'),
                  size: +pr.size || 11, oversample: +pr.oversample || 2,
                  shift: Array.isArray(pr.shift) ? pr.shift.map(Number) : [0, 0.5], skip: typeof pr.skip === 'string' ? pr.skip : '' });
                n++;
              }
            } catch (e) { }
          }
        }
        else if (ty === 'space' && pr.advances) {
          for (const k in pr.advances) {
            if (glyphs[k]) continue;
            glyphs[k] = { i: -1, x: 0, y: 0, w: 0, h: 0, dw: 0, dh: 0, t: 0, a: +pr.advances[k] || 0 }; n++;
          }
        }
      }
      active.delete(id);
      return n;
    };
    let ng = 0;
    if (files['default']) ng += await visit('default', 0, new Set());
    if (!ng) for (const id in files) { if (id.indexOf('include/') === 0) continue; ng += await visit(id, 0, new Set()); }
    if (!ng && !ttfs.length) return null;
    return ttfs.length ? { glyphs, images, ttfs } : { glyphs, images };
  },
  async buildPackData(P, baseURL, onProgress) {
    const z = P.z, prog = (phase, a, b) => { if (onProgress) try { onProgress(phase, a, b); } catch (e) { } };
    let meta = null;
    // 粒子定义 JSON（assets/minecraft/particles/<名>.json）：textures → 图块名/纹理名列表
    let particleDefs = null;
    if (P.particleFiles && Object.keys(P.particleFiles).length) {
      const pd = {};
      for (const pname in P.particleFiles) {
        try {
          const obj = await this.zipJson(z, P.particleFiles[pname]);
          if (!obj || !Array.isArray(obj.textures) || !obj.textures.length) continue;
          const list = obj.textures.map((x) => String(x == null ? '' : x).replace(/^minecraft:/i, '').replace(/^\/+/, '').toLowerCase()).filter(Boolean);
          if (list.length) pd[pname.toLowerCase()] = list;
        } catch (e) { }
      }
      if (Object.keys(pd).length) particleDefs = pd;
    }
    if (P.metaEn) meta = await this.zipJson(z, P.metaEn);
    // 1) 模型 JSON
    const raw = { bs: {}, models: {} };
    let done = 0, tot = P.counts.models + P.counts.bs;
    for (const key in P.models) {
      const en = P.models[key]; if (en.usize > 2 * 1024 * 1024) continue;
      const o = await this.zipJson(z, en); if (o) raw.models[key] = o;
      if (++done % 20 === 0) { prog('models', done, tot); await new Promise((r) => setTimeout(r, 0)); }
    }
    for (const id in P.bs) {
      const en = P.bs[id]; if (en.usize > 2 * 1024 * 1024) continue;
      const o = await this.zipJson(z, en); if (o && (o.variants || o.multipart)) raw.bs[id] = o;
      if (++done % 20 === 0) { prog('models', done, tot); await new Promise((r) => setTimeout(r, 0)); }
    }
    let vm = null, modelErr = null;
    try { vm = (typeof VM !== 'undefined' && VM.ready) ? this.buildVMData(raw, P) : null; } catch (e) { modelErr = e; console.warn('模型解析失败', e); }
    if (vm) { delete vm._refs; }
    const refs = vm && vm.refs ? vm.refs : {};
    // 2) 把模型引用到的贴图路径变成实际 zip 条目
    const refByPath = {};
    for (const key in refs) { const r = refs[key]; if (r) refByPath[r.ns + ':' + r.path.toLowerCase()] = key; }
    const findRefKey = (ns, path) => {
      if (refByPath[ns + ':' + path.toLowerCase()] !== undefined) return refByPath[ns + ':' + path.toLowerCase()];
      const parts = path.split('/');
      if (parts.length === 2) {
        const alt = parts[0] === 'block' ? ['block', 'blocks'] : parts[0] === 'item' ? ['item', 'items'] : null;
        if (alt) for (const d of alt) { const k = refByPath[ns + ':' + (d + '/' + parts[1]).toLowerCase()]; if (k !== undefined) return k; }
      }
      return undefined;
    };
    const IMG = window.RPACK_IMG_MAP || {};
    const tileFiles = [], ctilesMeta = [], uiFiles = {}, etexFiles = {};
    const seenTile = {}; let particleTiles = 0;
    const parseMeta = async (pngPath) => {
      const en = P.mcmeta[pngPath]; if (!en) return null;
      const m = await this.zipJson(z, en); if (!m || !m.animation) return null;
      const a = m.animation;
      const ft = Number(a.frametime);
      return { frametime: Number.isFinite(ft) && ft >= 1 ? Math.min(127, Math.round(ft)) : 1, interpolate: !!a.interpolate, frames: Array.isArray(a.frames) ? a.frames : null };
    };
    const pngInfo = async (en) => {
      const b = await this.zipBytes(z, en); if (!b) return null;
      const dim = this.pngSize(b);
      return { bytes: b, w: dim ? dim[0] : 0, h: dim ? dim[1] : 0 };
    };
    const texFiles = Object.keys(P.texMap);
    let ti = 0;
    for (const full of texFiles) {
      const en = P.texMap[full], m = full.match(/^assets\/([^/]+)\/textures\/(.+)\.png$/i); if (!m) continue;
      const ns = m[1].toLowerCase(), relNo = m[2], rel = relNo + '.png', relNoKey = relNo.replace(/^blocks\//, 'block/').replace(/^items\//, 'item/'), relKey = relNoKey + '.png';
      if (++ti % 50 === 0) { prog('textures', ti, texFiles.length); await new Promise((r) => setTimeout(r, 0)); }
      // 2a) 模型引用的图块（含自定义新贴图）
      const refKey0 = findRefKey(ns, relNo); const refKey = refKey0 !== undefined ? refKey0 : findRefKey(ns, relNoKey);
      if (refKey !== undefined) {
        const info = await pngInfo(en); if (!info) continue;
        if (refKey.indexOf('rp:') === 0) {
          const am = await parseMeta(full);
          const srcFrames = am && am.frames ? am.frames.map((x) => (typeof x === 'object' && x) ? (x.index >>> 0) : (x >>> 0)) : null;
          const w = info.w || 16, h = info.h || 16;
          let frames = w > 0 ? Math.max(1, Math.floor(h / w)) : 1;
          if (srcFrames && srcFrames.length) frames = srcFrames.length;
          ctilesMeta.push({ key: refKey, path: full, blob: new Blob([info.bytes], { type: 'image/png' }), frames, srcFrames: frames > 1 ? srcFrames : null, frametime: am ? am.frametime : 1, interpolate: !!(am && am.interpolate) });
        } else {
          const tiles = window.ASSETS.tiles;
          if (tiles[refKey] === undefined || seenTile[refKey]) continue;
          seenTile[refKey] = true;
          const am = await parseMeta(full);
          const w = info.w || 16, h = info.h || 16;
          let total = w > 0 ? Math.max(1, Math.floor(h / w)) : 1;
          let srcFrames = null, frames = total;
          if (am && am.frames && am.frames.length) {
            srcFrames = am.frames.map((x) => (typeof x === 'object' && x) ? (x.index >>> 0) : (x >>> 0));
            frames = srcFrames.length;
          }
          const maxF = (this._animsBase && this._animsBase[refKey]) || (((window.ASSETS.anims || {})[refKey]) || 1);
          const framesCap = Math.min(frames, Math.max(1, maxF));
          tileFiles.push({ path: full, tile: tiles[refKey], tileKey: refKey, blob: new Blob([info.bytes], { type: 'image/png' }), frames: framesCap, srcFrames: framesCap > 1 && srcFrames ? srcFrames.slice(0, framesCap) : null, frametime: am ? am.frametime : null, interpolate: !!(am && am.interpolate) });
        }
      }
      // 2a-p) 粒子贴图：textures/particle/<名>.png（旧版 particles/）→ 已有 p_<名> 图块覆盖；原版没有的新贴图用 rp:p_<名> 新开图集槽位
      if (ns === 'minecraft' && !refKey && /^particles?\//.test(relNo)) {
        const pbase = relNo.split('/').pop(), pkey = 'p_' + pbase, ptiles = window.ASSETS.tiles;
        if (!seenTile[pkey]) {
          const info = await pngInfo(en);
          if (info) {
            const am = await parseMeta(full);
            const w = info.w || 16, h = info.h || 16;
            let total = w > 0 ? Math.max(1, Math.floor(h / w)) : 1;
            let srcFrames = null, frames = total;
            if (am && am.frames && am.frames.length) { srcFrames = am.frames.map((x) => (typeof x === 'object' && x) ? (x.index >>> 0) : (x >>> 0)); frames = srcFrames.length; }
            seenTile[pkey] = true; particleTiles++;
            if (ptiles[pkey] !== undefined) {
              const maxF = (this._animsBase && this._animsBase[pkey]) || (((window.ASSETS.anims || {})[pkey]) || 1);
              const framesCap = Math.min(frames, Math.max(1, maxF));
              tileFiles.push({ path: full, tile: ptiles[pkey], tileKey: pkey, blob: new Blob([info.bytes], { type: 'image/png' }), frames: framesCap, srcFrames: framesCap > 1 && srcFrames ? srcFrames.slice(0, framesCap) : null, frametime: am ? am.frametime : null, interpolate: !!(am && am.interpolate) });
            } else {
              ctilesMeta.push({ key: 'rp:' + pkey, path: full, blob: new Blob([info.bytes], { type: 'image/png' }), frames, srcFrames: frames > 1 ? srcFrames : null, frametime: am ? am.frametime : 1, interpolate: !!(am && am.interpolate) });
            }
          }
        }
      }
      // 2b) 没被模型显式引用、但路径恰好撞上已有方块/物品图块名的贴图（普通材质包）
      if (ns === 'minecraft' && !refKey) {
        const k = this.tileOf(full);
        if (k >= 0) {
          const dir = relNo.split('/')[0], parts = relNo.split('/');
          const tileKey = Object.keys(window.ASSETS.tiles).find((x) => window.ASSETS.tiles[x] === k) || null;
          if (tileKey && seenTile[tileKey]) { /* 已被模型引用过 */ }
          else if (parts.length === 2 && (dir === 'block' || dir === 'blocks' || dir === 'item' || dir === 'items')) {
            const info = await pngInfo(en);
            if (info) {
              const am = await parseMeta(full);
              const w = info.w || 16, h = info.h || 16;
              let total = w > 0 ? Math.max(1, Math.floor(h / w)) : 1;
              let srcFrames = null, frames = total;
              if (am && am.frames && am.frames.length) { srcFrames = am.frames.map((x) => (typeof x === 'object' && x) ? (x.index >>> 0) : (x >>> 0)); frames = srcFrames.length; }
              const maxF = (this._animsBase && this._animsBase[tileKey]) || (((window.ASSETS.anims || {})[tileKey]) || 1);
              const framesCap = Math.min(frames, Math.max(1, maxF));
              // 避免同一图块被多张路径重复覆盖：保持 zip 中靠前/靠后一致，这里按出现顺序后到的忽略
              if (!seenTile[tileKey]) { seenTile[tileKey] = true; tileFiles.push({ path: full, tile: k, tileKey, blob: new Blob([info.bytes], { type: 'image/png' }), frames: framesCap, srcFrames: framesCap > 1 && srcFrames ? srcFrames.slice(0, framesCap) : null, frametime: am ? am.frametime : null, interpolate: !!(am && am.interpolate) }); }
            }
          }
        }
      }
      // 2c-e) 实体贴图（assets/minecraft/textures/entity/**.png）：完整分辨率单独保存，不进 16×16 界面图标管线
      if (ns === 'minecraft' && /^entity\//.test(relNo) && window.ETEX && ETEX[relNo] && !etexFiles[relNo]) etexFiles[relNo] = en;
      // 2c) 界面/实体/环境/字体外贴图（通过 RPACK_IMG_MAP 映射）
      if (ns === 'minecraft') {
        const keys = IMG[rel] || IMG[relKey] || (rel.indexOf('block/') === 0 ? IMG['blocks/' + rel.slice(6)] : rel.indexOf('blocks/') === 0 ? IMG['block/' + rel.slice(7)] : null) || IMG[relNo] || IMG[relNo.replace(/^blocks\//, 'block/').replace(/^items\//, 'item/')];
        if (keys && keys.length) uiFiles[full] = { keys, en, fullRes: /^assets\/minecraft\/textures\/entity\//i.test(full) };
      }
    }
    if (tileFiles.length || ctilesMeta.length) prog('textures', texFiles.length, texFiles.length);
    // 3) 动画表（已有图块）
    const anims = {}, animMeta = {}; let animCount = 0;
    for (const f of tileFiles) {
      const baseAnim = this._animsBase && this._animsBase[f.tileKey] ? this._animsBase[f.tileKey] : 0;
      if (f.frames > 1) {
        anims[f.tileKey] = f.frames; animCount++;
        animMeta[f.tileKey] = { ft: f.frametime == null ? 2 : f.frametime, interp: !!f.interpolate };
      } else if (baseAnim) { anims[f.tileKey] = 0; }
    }
    for (const ct of ctilesMeta) {
      if (!ct || !ct.key || !(ct.frames > 1)) continue;
      animMeta[ct.key] = { ft: ct.frametime == null ? (ct.key.indexOf('rp:') === 0 ? 1 : 2) : ct.frametime, interp: !!ct.interpolate };
    }
    // 4) 覆盖图
    let overlay = null;
    if (tileFiles.length) {
      prog('overlay', 0, tileFiles.length);
      const base = this.base();
      if (base) {
        try { overlay = await this.buildOverlay(tileFiles.map((f) => ({ tile: f.tile, blob: f.blob, frames: f.frames, srcFrames: f.srcFrames })), base, (n, t) => prog('overlay', n, t)); } catch (e) { console.warn('覆盖图生成失败', e); }
      }
    }
    // 5) 界面/实体/环境贴图 → data URL
    const images = {}; let uiCount = 0;
    let uiDone = 0; const uiTot = Object.keys(uiFiles).length;
    for (const full in uiFiles) {
      const u = uiFiles[full];
      if (++uiDone % 20 === 0) { prog('ui', uiDone, uiTot); await new Promise((r) => setTimeout(r, 0)); }
      const b = await this.zipBytes(z, u.en); if (!b) continue;
      let im; try { im = await this.decode(new Blob([b], { type: 'image/png' })); } catch (e) { continue; }
      let dataUrl = null;
      try {
        // 实体贴图保留原分辨率（旧版箱式模型按原版 64×64 等 UV 采样；16×16 会把自定义实体贴图糊成色块）
        const fullRes = !!u.fullRes, cw = fullRes ? Math.min(im.width || 64, 1024) : 16, ch = fullRes ? Math.min(im.height || 64, 1024) : 16;
        const c = document.createElement('canvas'); c.width = cw; c.height = ch;
        const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
        // 动画/多帧图只取第一帧（第一帧通常按原尺寸，动态界面这里不做逐帧动画）
        if (fullRes) x.drawImage(im, 0, 0, im.width, im.height, 0, 0, cw, ch);
        else x.drawImage(im, 0, 0, Math.min(16, im.width), Math.min(16, im.height), 0, 0, 16, 16);
        dataUrl = c.toDataURL('image/png');
      } catch (e) { dataUrl = null; }
      if (im.close) im.close(); else if (im.src) URL.revokeObjectURL(im.src);
      if (!dataUrl) continue;
      for (const key of u.keys) { if (key in (window.ASSETS.images || {})) { images[key] = dataUrl; uiCount++; } }
    }
    // 5b) 实体贴图（3D 模型用，保持原分辨率）
    const etex = {}; let etexCount = 0;
    for (const ep in etexFiles) {
      const en = etexFiles[ep]; if (!en || en.usize > 4 * 1024 * 1024) continue;
      const b = await this.zipBytes(z, en); if (!b) continue;
      const u8 = b instanceof Uint8Array ? b : new Uint8Array(b); let bin = '';
      for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      etex[ep] = 'data:image/png;base64,' + btoa(bin); etexCount++;
      if (etexCount % 16 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    // 6) 音效
    const snd = [], sndEvents = {};
    if (P.sndFiles && (P.counts.sound || P.soundsJsonEn)) {
      let sj = null;
      if (P.soundsJsonEn) sj = await this.zipJson(z, P.soundsJsonEn);
      const fileIndex = {};
      for (const nm in P.sndFiles) {
        const en = P.sndFiles[nm]; if (en.usize > 6 * 1024 * 1024) continue;
        if (onProgress) prog('sounds', snd.length, Object.keys(P.sndFiles).length);
        const b = await this.zipBytes(z, en); if (!b) continue;
        const low = nm.toLowerCase();
        snd.push({ name: low, blob: new Blob([b], { type: 'audio/ogg' }) });
        fileIndex[low] = low;
      }
      const eventNames = sj && typeof sj === 'object' ? Object.keys(sj) : [];
      for (const ev of eventNames) {
        const def = sj[ev]; if (!def || !Array.isArray(def.sounds)) continue;
        const arr = [];
        for (const s of def.sounds) {
          const nm = typeof s === 'string' ? s : (s && s.name); if (!nm) continue;
          const low = nm.toLowerCase(); if (!fileIndex[low]) continue;
          arr.push({ name: low, volume: (s && s.volume !== undefined) ? s.volume : 1, pitch: (s && typeof s.pitch === 'number') ? s.pitch : 1, weight: (s && s.weight) || 1, type: s && s.type || null });
        }
        if (arr.length) sndEvents[ev] = arr;
      }
      // 没写 sounds.json 的资源包：给 event=文件名 兜底，方便 /playsound 或按路径播
      if (!eventNames.length) for (const r of snd) sndEvents[r.name] = [{ name: r.name, volume: 1, pitch: 1, weight: 1 }];
    }
    // 7) 语言
    let langs = null;
    if (P.counts.lang) {
      for (const code in P.langFiles) {
        if (code !== 'zh_cn' && code !== 'en_us') continue;
        const obj = await this.zipJson(z, P.langFiles[code]); if (!obj || typeof obj !== 'object') continue;
        langs = langs || {}; langs[code] = obj;
      }
    }
    // 7b) 自定义字体（bitmap / space 提供器）
    let fontData = null, fontGlyphs = 0, fontTtf = 0;
    try { fontData = await this.buildFontData(P); if (fontData) { fontGlyphs = Object.keys(fontData.glyphs).length; fontTtf = (fontData.ttfs || []).length; } } catch (e) { console.warn('字体解析失败', e); }
    // 8) pack.mcmeta / pack.png
    let iconData = null;
    if (P.iconEn && P.iconEn.usize <= 512 * 1024) {
      const b = await this.zipBytes(z, P.iconEn);
      if (b) { try { const im = await this.decode(new Blob([b], { type: 'image/png' })); const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d').drawImage(im, 0, 0, 64, 64); iconData = c.toDataURL('image/png'); if (im.close) im.close(); } catch (e) { } }
    }
    let packDesc = '', packFormat = 0;
    if (meta && meta.pack) {
      packFormat = typeof meta.pack.pack_format === 'number' ? meta.pack.pack_format : (Array.isArray(meta.pack.supported_formats) ? (meta.pack.supported_formats[0] | 0) : (typeof meta.pack.min_format === 'number' ? meta.pack.min_format : 0));
      const d = meta.pack.description;
      if (typeof d === 'string') packDesc = d;
      else if (d && typeof d.text === 'string') packDesc = d.text;
      else if (d) packDesc = JSON.stringify(d).replace(/[{}"]/g, '').slice(0, 80);
    }
    const unsupported = {};
    if (P.counts.font && !fontData) unsupported.font = P.counts.font;
    if (P.counts.particle && !particleTiles && !particleDefs) unsupported.particle = P.counts.particle;
    if (P.counts.shader) unsupported.shader = P.counts.shader;
    const stats = { tex: tileFiles.length, custom: ctilesMeta.length, anim: animCount + ctilesMeta.filter((c) => c.frames > 1).length,
      models: vm ? (vm.count || 0) : 0, blocks: vm ? (vm.blockCount || 0) : 0, items: vm ? (vm.itemCount || 0) : 0,
      ui: uiCount, etex: etexCount, sounds: snd.length, events: Object.keys(sndEvents).length, lang: langs ? Object.keys(langs.zh_cn || {}).length : 0,
      font: fontGlyphs, fontTtf, particle: particleTiles, particleDefs: particleDefs ? Object.keys(particleDefs).length : 0, format: packFormat, unsupported };
    const langKeys = langs && langs.zh_cn ? Object.keys(langs.zh_cn).length : 0;
    const total = tileFiles.length + ctilesMeta.length + uiCount + etexCount + snd.length + (vm ? (vm.count || 0) : 0) + langKeys + ((fontGlyphs || fontTtf) ? 1 : 0) + (particleDefs ? 1 : 0);
    return { vm, overlay, tileFiles, ctiles: ctilesMeta, particleDefs, anims: Object.keys(anims).length ? anims : null, animMeta: Object.keys(animMeta).length ? animMeta : null, images: uiCount ? images : null,
      etex: etexCount ? etex : null,
      snd: snd.length ? snd : null, sndEvents: Object.keys(sndEvents).length ? sndEvents : null, langs, fonts: fontData, iconData, packDesc, packFormat,
      meta, stats, total, modelErr, hadContent: !!(P.counts.png || P.counts.models || P.counts.bs || P.counts.sound || P.counts.lang || fontData || particleTiles || particleDefs) };
  },
  async makeVMBlob(vm) {
    const json = JSON.stringify(vm);
    if (typeof CompressionStream !== 'undefined') {
      try {
        const blob = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
        return { blob, gz: true };
      } catch (e) { }
    }
    return { blob: new Blob([json], { type: 'application/json' }), gz: false };
  },
  async readVM(p) {
    if (!p || !p.vm) return null;
    let text;
    if (p.vmGz && typeof DecompressionStream !== 'undefined') {
      try { text = await new Response(p.vm.stream().pipeThrough(new DecompressionStream('gzip'))).text(); } catch (e) { return null; }
    } else text = await p.vm.text();
    try { return JSON.parse(text); } catch (e) { return null; }
  },
  modelActive() { return !!this._vmOn; },
  async rebuildForModels() {
    const g = window.game;
    if (!g || g.state !== 'play' || !g.renderer || !g.world) return;
    g.renderer.clearSections();
    for (const ch of g.world.chunks.values()) { ch.dirty = (typeof ALL_SECTIONS !== 'undefined' ? ALL_SECTIONS : 0xFFFF); ch.syncMesh = true; }
  },
  async applyModels(packs) {
    if (typeof VM === 'undefined' || !VM.ready) return 0;
    if (!VM._rpBase) VM._rpBase = { n: VM.data.models.length, blocks: VM.data.blocks, items: Object.assign({}, VM.data.items || {}) };
    const baseItems = VM._rpBase.items || {};
    const baseN = VM._rpBase.n;
    let list = [], outBlocks = null, outItems = null, total = 0;
    for (const p of (packs || [])) {
      if (!p.vm) continue;
      const d = await this.readVM(p);
      if (!d || (!d.blocks && !d.items)) continue;
      const ms = d.models || [];
      const off = baseN + list.length;
      for (const m of ms) list.push(m);
      if (d.blocks && Object.keys(d.blocks).length) {
        if (!outBlocks) outBlocks = Object.assign({}, VM._rpBase.blocks || {});
        for (const k in d.blocks) {
          const src = d.blocks[k], o = {};
          if (src.variants) o.variants = src.variants.map(([c, arr]) => [c, arr.map((v) => Object.assign({}, v, { m: v.m + off }))]);
          if (src.multipart) o.multipart = src.multipart.map(([w, arr]) => [w, arr.map((v) => Object.assign({}, v, { m: v.m + off }))]);
          outBlocks[k] = o;
        }
        total += Object.keys(d.blocks).length;
      }
      if (d.items && Object.keys(d.items).length) {
        if (!outItems) outItems = Object.assign({}, baseItems);
        for (const ik in d.items) {
          const src = d.items[ik]; if (!src || typeof src.m !== 'number') continue;
          if (!(ik in baseItems)) continue;
          const ent = Object.assign({}, src, { m: src.m + off });
          outItems[ik] = ent;
        }
        total += Object.keys(d.items).length;
      }
    }
    VM.data.models.length = baseN;
    for (const m of list) VM.data.models.push(m);
    VM.data.blocks = outBlocks || VM._rpBase.blocks;
    VM.data.items = outItems || baseItems;
    this._vmOn = !!(outBlocks && Object.keys(outBlocks).length);
    VM.baked.clear();
    if (window.vmResetCache) window.vmResetCache();
    const g = window.game;
    if (g && typeof g.modSet === 'function') {
      if (this._vmOn && !this._oreSaved) { this._oreSaved = { on: g.modUse('ore') }; }
      if (this._vmOn) g.modSet('ore', true);
      else if (this._oreSaved) { g.modSet('ore', !!this._oreSaved.on); this._oreSaved = null; }
    }
    return total;
  },
  // 下载：带进度、超时、失败重试
  async download(v, onProgress) {
    let last = null;
    for (let i = 0; i < 2; i++) {
      try {
        const ctl = new AbortController();
        const to = setTimeout(() => ctl.abort(), 45000);
        const url = v.cf ? (i === 0 ? 'api/cfdl.php?u=' + encodeURIComponent(v.url) : v.url) : v.url;
        const r = await fetch(url, { signal: ctl.signal });
        if (!r.ok) throw new Error('服务器返回 ' + r.status);
        if (v.cf) {
          const ct = String(r.headers.get('content-type') || '');
          if (!/zip|octet-stream|binary/i.test(ct)) throw new Error('CurseForge 下载被拦');
        }
        const total = Number(r.headers.get('content-length')) || v.size || 0;
        if (!r.body || !r.body.getReader) {
          clearTimeout(to);
          const blob = await r.blob();
          if (v.cf && blob.size && !(blob.size > 2 && (await blob.slice(0, 2).text()).startsWith('PK'))) throw new Error('代理没生效');
          if (onProgress) onProgress('dl', blob.size, total || blob.size);
          return blob;
        }
        const reader = r.body.getReader();
        const chunks = []; let got = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value); got += value.length;
          if (onProgress) onProgress('dl', got, total);
        }
        clearTimeout(to);
        if (v.cf && chunks[0] && !(chunks[0][0] === 0x50 && chunks[0][1] === 0x4b)) throw new Error('代理没生效');
        return new Blob(chunks);
      } catch (e) { last = e; }
    }
    throw new Error(v.cf
      ? 'CurseForge 下载被浏览器拦住了：把 api/cfdl.php 上传到站点 api 目录，或去 curseforge 网页下载后点「从文件」导入'
      : '下载失败：' + ((last && last.message) || '网络不通') + '，可换网络或稍后再试');
  },
  blobDataUrl(b) {
    return new Promise((res) => {
      if (!b) { res(''); return; }
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result || ''));
      fr.onerror = () => res('');
      fr.readAsDataURL(b);
    });
  },
  async iconData(url) {
    if (!url) return '';
    try {
      const r = await fetch(url);
      if (!r.ok) return '';
      return await this.blobDataUrl(await r.blob());
    } catch (e) { return ''; }
  },
  async preparePack(buf, onProgress) {
    const P = await this.parsePackZip(buf, (phase, a, b) => onProgress && onProgress(phase, a, b));
    const c = P.counts;
    if (!c.png && !c.models && !c.bs && !c.sound && !c.lang && !c.font && !c.particle) {
      if (c.shader) throw new Error('这个包只含着色器（光影），网页版暂时不能渲染光影包');
      throw new Error('里面没有能识别的原版材质（贴图、模型、界面、音效、字体、粒子），确认是 Java 版资源包');
    }
    const data = await this.buildPackData(P, this.base(), onProgress);
    const s = data.stats;
    if (!data.total) {
      if (data.modelErr) throw new Error('模型解析失败：' + (data.modelErr.message || data.modelErr));
      if (c.models || c.bs) throw new Error('这是模型类材质包，但里面的方块名和游戏对不上，暂时不能转换');
      if (c.shader) throw new Error('这个包只含着色器（光影），网页版暂时不能渲染光影包');
      if (c.font || c.particle) throw new Error('包里的字体/粒子没有解析出可用的字形或贴图，确认是 Java 版资源包格式');
      throw new Error('里面没有能识别的原版材质（贴图、模型、界面、音效、字体、粒子），确认是 Java 版资源包');
    }
    return data;
  },
  async makeLocalRec(baseRec, buf, size, data) {
    const packed = data.vm ? await this.makeVMBlob(data.vm) : null;
    const keepZip = await this.haveRoom(size);
    const stats = data.stats || {};
    const pureModel = !!(stats.models && !stats.tex && !stats.custom && !stats.ui && !stats.sounds);
    const desc = this.statsText({ stats }) + (data.packDesc ? ' · ' + data.packDesc.slice(0, 48) : '');
    const rec = Object.assign({}, baseRec, {
      size, zip: keepZip ? buf : null,
      overlay: data.overlay || null,
      vm: packed ? packed.blob : null, vmGz: packed ? packed.gz : false,
      model: pureModel, enabled: true, changed: Date.now(), count: data.total, stats,
      ord: Date.now(),
      ctiles: data.ctiles && data.ctiles.length ? data.ctiles : null,
      particleDefs: data.particleDefs || null,
      anims: data.anims || null, animMeta: data.animMeta || null, images: data.images || null, etex: data.etex || null,
      snd: data.snd || null, sndEvents: data.sndEvents || null, lang: data.langs || null, font: data.fonts || null,
      packDesc: data.packDesc || '', packFormat: data.packFormat || 0, desc,
      iconData: data.iconData || baseRec.iconData || '',
    });
    if (data.iconData) rec.icon = '';
    await this.put(rec);
    return rec;
  },
  async installVersion(hit, v, onProgress) {
    const blob = await this.download(v, onProgress);
    if (blob.size > this.MAX) throw new Error('包太大（' + (blob.size / 1048576).toFixed(1) + 'MB，上限 60MB）');
    const buf = await blob.arrayBuffer();
    const data = await this.preparePack(buf, onProgress);
    let iconData = data.iconData || await this.iconData(hit.icon);
    const rec = await this.makeLocalRec({
      id: hit.id, title: hit.title, slug: hit.slug, desc: hit.desc, icon: hit.icon || '', iconData: iconData || '',
      author: hit.author, version: v.name, game: v.game,
    }, blob, blob.size, data);
    return rec;
  },
  async importFile(file, onProgress) {
    if (file.size > this.MAX) throw new Error('文件太大（上限 60MB）');
    const buf = await file.arrayBuffer();
    const data = await this.preparePack(buf, onProgress);
    let iconData = data.iconData || '';
    if (!iconData) { try { const raw = await this.zipBytes(this.zipOpen(buf), this.zipOpen(buf).byName['pack.png']); if (raw) iconData = await this.blobDataUrl(new Blob([raw], { type: 'image/png' })); } catch (e) { } }
    const rec = await this.makeLocalRec({
      id: 'local_' + Date.now(), title: file.name.replace(/\.zip$/i, ''), slug: '',
      desc: '', icon: '', iconData: iconData || '', author: '', game: [],
    }, file, file.size, data);
    return rec;
  },
  // 导出：把原 zip 存到本机（换设备/换浏览器时转移用）
  exportPack(p) {
    if (!p) return false;
    if (!p.zip) return 'slim';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(p.zip);
    a.download = (p.title || 'resourcepack').replace(/[\\/:*?"<>|]/g, '_') + '.zip';
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  },
};

// ---------------------------------------------------------------------------
// 浏览页（启动器式：打开就列榜单，左边分类，上方搜索 + 排序）
// ---------------------------------------------------------------------------
// 光影包（Iris / OptiFine 格式 ZIP）：网页版无法直接编译桌面 GLSL，这里解析包内的
// shaders 文件与 shaders.properties，识别阴影/后处理/体积光/水面等特性，映射到内置
// HDR 光影管线的档位（低/中/高/极限），作为「网页兼容」光影档位注册到 FX_NAMES/FX_CFG。
const ShaderPacks = {
  installed() {
    const out = [];
    for (let i = 5; i < FX_META.length; i++) if (FX_META[i]) out.push(Object.assign({ idx: i }, FX_META[i]));
    return out;
  },
  // Iris / OptiFine shader packs keep their settings in properties files and plain GLSL. Browsers cannot compile
  // the desktop GLSL pipeline, so the pack is analysed here (properties + GLSL feature markers) and mapped onto
  // the built-in HDR pipeline: shadows, light shafts, water SSR, bloom, tone curve, DOF, chromatic aberration, ...
  _props(text) {
    const map = Object.create(null);
    const clean = String(text || '').replace(/\\\r?\n/g, '');
    for (const raw of clean.split(/\r?\n/)) {
      const line = raw.trim(); if (!line || line[0] === '#') continue;
      let i = line.indexOf('='); if (i < 0) i = line.indexOf(':');
      if (i <= 0) continue;
      const k = line.slice(0, i).trim(); if (!k) continue;
      let v = line.slice(i + 1).trim();
      if (v.indexOf('#') > 0) v = v.slice(0, v.indexOf('#')).trim(); // inline comment in some packs
      (map[k] || (map[k] = [])).push(v);
    }
    return map;
  },
  _first(map, re) {
    for (const k of Object.keys(map)) if (re.test(k)) {
      for (const v of map[k]) if (String(v).trim() !== '') return String(v).trim();
    }
    return '';
  },
  async looksLike(buf) {
    try {
      const z = RPack.zipOpen(buf);
      for (const en of z.entries) {
        const n = en.name;
        if (/(^|\/)shaders\/.+\.(fsh|vsh)$/i.test(n) || /(^|\/)shaders\/(shaders\.properties|shader\.properties|iris\.properties)$/i.test(n)) return true;
      }
    } catch (e) { }
    return false;
  },
  async parseZip(buf, fallbackTitle) {
    const z = RPack.zipOpen(buf);
    const entries = z.entries || [];
    let prefix = '';
    for (const en of entries) {
      const m = en.name.match(/^(.*?)shaders\//);
      if (m && m[1].length < 120) { prefix = m[1]; break; }
    }
    if (!prefix && !entries.some((en) => /^shaders\//.test(en.name))) throw new Error('这个 ZIP 里没有找到 shaders 文件夹，确认是 Java 版光影包（Iris/OptiFine）');
    const inside = entries.filter((en) => en.name.indexOf(prefix + 'shaders/') === 0);
    let fsh = 0, vsh = 0, shadowFile = false, composite = false, deferred = false, final = false, waterFile = false, entities = false;
    for (const en of inside) {
      const n = en.name.toLowerCase();
      if (n.endsWith('.fsh')) { fsh++; if (/shadow|shadowcomp/.test(n)) shadowFile = true; if (/composite|deferred|final/.test(n)) composite = true; if (/deferred/.test(n)) deferred = true; if (/final\.fsh$/.test(n)) final = true; if (/water/.test(n)) waterFile = true; if (/entities/.test(n)) entities = true; }
      else if (n.endsWith('.vsh')) { vsh++; if (/shadow|shadowcomp/.test(n)) shadowFile = true; if (/water/.test(n)) waterFile = true; }
    }
    if (!fsh && !vsh) throw new Error('这个光影包里没有 .fsh / .vsh 着色器文件，无法识别');

    // ---- properties: shaders.properties / iris.properties / block.entity properties --------------------
    const propNames = [prefix + 'shaders/shaders.properties', prefix + 'shaders/shader.properties', prefix + 'shaders/iris.properties',
      prefix + 'shaders/block.properties', prefix + 'shaders/entity.properties', prefix + 'shaders.properties'];
    let propsText = '';
    let hasIrisProps = false;
    for (const pn of propNames) {
      const en = z.byName[pn]; if (!en || en.usize > 768 * 1024) continue;
      if (/\/iris\.properties$/.test(pn)) hasIrisProps = true;
      try { const b = await RPack.zipBytes(z, en); if (b) propsText += new TextDecoder().decode(b) + '\n'; } catch (e) { }
    }
    const pm = this._props(propsText);
    const numProp = (re) => { const v = this._first(pm, re); const m = v.match(/-?\d+(?:\.\d+)?/); return m ? parseFloat(m[0]) : 0; };
    const shadowRes = Math.max(0, Math.round(numProp(/^shadowMapResolution$/i) || numProp(/^shadow\.resolution$/i) || numProp(/^shadowMapResolution/i)));
    const shadowDist = Math.max(0, Math.round(numProp(/^shadowDistance$/i) || numProp(/^shadow\.distance$/i)));
    const filterSamples = Math.max(0, Math.round(numProp(/^shadowFilterSamples$/i) || numProp(/^shadowSamples$/i)));
    const shadowNearest = /^true$/i.test(this._first(pm, /^shadowFilterNearest$/i));
    const cloudsV = this._first(pm, /^clouds$/i).toLowerCase();
    const cloudsOff = /^(off|false|0)$/.test(cloudsV) || /^false$/i.test(this._first(pm, /^renderClouds$/i));
    const waveV = this._first(pm, /^(waving|wave|wind|windEffect)$/i).toLowerCase();
    const waveOff = /^(off|false|0)$/.test(waveV);
    const bloomOff = /^(off|false|0)$/.test(this._first(pm, /^(bloom|useBloom)$/i).toLowerCase());

    // ---- GLSL feature markers (bounded sample of source files) -----------------------------------------
    let glsl = '', readBytes = 0, readFiles = 0;
    for (const en of inside) {
      if (readFiles >= 120 || readBytes >= 2 * 1024 * 1024) break;
      const n = en.name.toLowerCase();
      if (!/\.(fsh|vsh|glsl|inc)$/.test(n)) continue;
      if (!en.usize || en.usize > 512 * 1024) continue;
      try {
        const b = await RPack.zipBytes(z, en); if (!b) continue;
        readBytes += b.length; readFiles++;
        glsl += '\n' + new TextDecoder().decode(b);
      } catch (e) { }
    }
    const names = inside.map((en) => en.name).join('\n');
    const all = (propsText + '\n' + glsl + '\n' + names).toLowerCase();
    const has = (re) => re.test(all);
    const shadow = shadowFile || has(/shadowmap|shadow\.fsh|shadow\.vsh|shadowMapResolution/);
    const volumetric = has(/volumetric|godray|god.?ray|light.?shaft|volumetriclight|volumetric_light/);
    const water = waterFile || has(/water.*reflect|reflect.*water|screen.?space.?reflect|ssr_ref|reflections?_water/);
    const f = {
      shadow, volumetric, water,
      bloom: !bloomOff && has(/\bbloom\b|bloomfactor|bloomstrength/),
      ssao: has(/\bssao\b|ambient.?occlusion|\bgtao\b|\bhbao\b/),
      taa: has(/\btaa\b|temporal.?aa|temporal.?anti|taau\b|reprojection/),
      fxaa: has(/\bfxaa\b|fast.?approximate.?anti/),
      dof: has(/\bdof\b|depth.?of.?field|bokeh/),
      chroma: has(/chromatic|chroma.?aberration/),
      vignette: has(/vignette/),
      sharpen: has(/sharpen|unsharp|\bcas\b/),
      aces: has(/\baces\b|aces.?tonemap|aces_fitted/),
      reinhard: has(/\breinhard\b/),
      lottes: has(/\blottes\b/),
      uncharted: has(/uncharted/),
      normalMap: has(/normal.?map|\bpbr\b|specular.?map|roughness.?map/),
      waving: !waveOff && has(/waving|wind.?effect|vertex.?wind|\bshake/),
      customSky: has(/custom.?sky|skybox|skytexture|aurora|rainbow/),
      aurora: has(/aurora/),
      rainbow: has(/rainbow/),
      clouds: has(/\bclouds?\b|cloud_/),
      coloredLight: has(/colored.?light|colored_light|light.?color/),
      emissive: has(/emissive|glow/),
      motionBlur: has(/motion.?blur|motionblur/),
    };
    const flavor = (hasIrisProps || has(/iris_|iris\.|irisproperties|#define\s+iris/)) ? 'iris'
      : (has(/optifine|sunpathrotation|oldlighting|antialiasinglevel|shaders\.properties/) ? 'optifine' : 'generic');

    // ---- profiles / option screens from shaders.properties ----------------------------------------------
    const profileVals = new Set(), options = new Set();
    for (const k of Object.keys(pm)) {
      if (/^profile(\.|$)/.test(k) && !/^profile\.[^.]+\./.test(k)) for (const v of pm[k]) if (v) profileVals.add(v);
      if (/^screen(\.|$)/.test(k)) {
        for (const raw of pm[k]) {
          const line = String(raw).replace(/\[[^\]]*\]/g, ' ');
          for (const tok of line.split(/\s+/)) {
            const t = tok.replace(/^[!*]+|[!*]+$/g, '');
            if (!t || /^(profile|profile!|sliders|sliders!|empty|screen|options|alpha|version)$/i.test(t)) continue;
            if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(t)) options.add(t.toLowerCase());
          }
        }
      }
    }
    const slidersV = this._first(pm, /^sliders$/i);
    if (slidersV) for (const tok of slidersV.split(/\s+/)) if (/^[A-Za-z_][A-Za-z0-9_.-]*$/.test(tok)) options.add(tok.toLowerCase());
    const optionCount = options.size;
    const profileCount = profileVals.size;

    // ---- map to the built-in HDR pipeline ---------------------------------------------------------------
    let level = 2;
    if (shadow && (composite || deferred || final || shadowRes > 0)) level = (shadowRes >= 1536 || deferred || final) ? 3 : 2;
    else if (shadow) level = 2;
    else if (deferred || final || composite) level = 2;
    else level = 1;
    const base = fxPackCfg(level);
    const cfg = Object.assign({}, base, { casc: base.casc ? base.casc.slice() : null });
    // WebGL shadow map capped at 2048 to protect phones / integrated GPUs
    if (cfg.shadow && shadowRes > 0) cfg.shadow = Math.max(512, Math.min(2048, Math.round(shadowRes / 512) * 512));
    if (cfg.shadow && shadowDist > 0) {
      const d = Math.max(64, Math.min(256, shadowDist));
      cfg.casc = [Math.max(12, Math.round(d * 0.14)), Math.max(28, Math.round(d * 0.38)), d];
    }
    if (cfg.shadow) {
      if (shadowNearest) cfg.taps = 1;
      else if (filterSamples > 0) cfg.taps = Math.max(1, Math.min(8, filterSamples));
    }
    if (volumetric) cfg.vl = Math.max(6, cfg.vl || 0);
    cfg.ssr = (water || f.water || cfg.ssr) ? 1 : 0;
    cfg.clouds = cloudsOff ? 0 : (base.clouds === undefined ? 1 : base.clouds);
    let bloomK = base.bloom === undefined ? 0.12 : base.bloom;
    if (bloomOff) bloomK = 0; else if (f.bloom) bloomK = Math.max(0.12, Math.min(0.20, base.bloom || 0.12) + 0.02); else bloomK = Math.min(bloomK, 0.08);
    cfg.bloom = bloomK;
    let tone = 0, toneName = 'lottes';
    if (f.aces || f.uncharted) { tone = 1; toneName = f.aces ? 'aces' : 'uncharted'; }
    else if (f.reinhard) { tone = 2; toneName = 'reinhard'; }
    else if (f.lottes) { tone = 0; toneName = 'lottes'; }
    cfg.tone = tone;
    cfg.sat = tone === 1 ? 1.03 : (tone === 2 ? 1.05 : 1.07);
    cfg.contrast = tone === 1 ? 1.03 : 1.0;
    cfg.vig = f.vignette ? 0.28 : 0.20;
    cfg.chroma = f.chroma ? 0.75 : 0;
    cfg.dof = f.dof ? 0.35 : 0;
    cfg.sharp = f.sharpen ? 0.30 : (base.sharp === undefined ? 0.25 : base.sharp);
    cfg.fxaa = f.fxaa || !f.taa ? 1 : (base.fxaa === undefined ? 1 : base.fxaa);
    cfg.wave = waveOff ? 0 : 1;

    const stats = {
      files: inside.length, fsh, vsh, shadow, composite, deferred, final, water, entities,
      bloom: f.bloom, volumetric, shadowRes, shadowDistance: shadowDist, ssr: !!cfg.ssr,
      ssao: f.ssao, taa: f.taa, fxaa: f.fxaa, dof: f.dof, chroma: f.chroma, vignette: f.vignette,
      sharpen: f.sharpen, normalMap: f.normalMap, waving: f.waving, customSky: f.customSky,
      aurora: f.aurora, rainbow: f.rainbow, clouds: f.clouds, coloredLight: f.coloredLight,
      emissive: f.emissive, motionBlur: f.motionBlur,
      tone: toneName, options: optionCount, profiles: Math.max(1, profileCount),
      flavor, kind: 'iris',
    };
    const title = String(fallbackTitle || '光影包').replace(/\.zip$/i, '').replace(/[\\/:*?"<>|]/g, '_').trim() || '光影包';
    return { title, level, cfg, stats, kind: 'iris', flavor };
  },
  async installZip(buf, fallbackTitle) {
    const parsed = await this.parseZip(buf, fallbackTitle);
    let idx = -1;
    for (let i = 5; i < FX_META.length; i++) if (FX_META[i] && String(FX_META[i].title).toLowerCase() === parsed.title.toLowerCase()) { idx = i; break; }
    const meta = { id: 'sp_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000), title: parsed.title, level: parsed.level,
      cfg: parsed.cfg, stats: parsed.stats, kind: parsed.kind || 'iris', flavor: parsed.flavor || 'iris', added: Date.now() };
    if (idx < 0) {
      idx = FX_NAMES.length;
      FX_NAMES.push(fxPackName(parsed.title)); FX_CFG.push(parsed.cfg); FX_META.push(meta);
    } else { meta.id = FX_META[idx].id || meta.id; FX_NAMES[idx] = fxPackName(parsed.title); FX_CFG[idx] = parsed.cfg; FX_META[idx] = meta; }
    fxSaveShaderPacks();
    return { idx, meta };
  },
  summary(meta) {
    const s = (meta && meta.stats) || {};
    const lv = ({ 1: '低', 2: '中', 3: '高', 4: '极限' })[meta && meta.level] || '高';
    const feat = [];
    if (s.shadow) feat.push('阴影' + (s.shadowRes ? ' ' + s.shadowRes : ''));
    if (s.volumetric) feat.push('体积光');
    if (s.ssr || s.water) feat.push('水面反射');
    if (s.bloom) feat.push('泛光');
    if (s.tone && s.tone !== 'lottes') feat.push('色调 ' + s.tone.toUpperCase());
    if (s.dof) feat.push('景深');
    if (s.chroma) feat.push('色散');
    if (s.ssao) feat.push('环境光遮蔽');
    if (s.vignette) feat.push('暗角');
    if (s.deferred || s.composite) feat.push('后处理');
    const kind = meta && meta.kind === 'iris' ? 'Iris 光影包（网页兼容渲染）' : '网页兼容';
    const extra = (s.options ? '，选项 ' + s.options + ' 项' : '') + (s.profiles > 1 ? ' / 配置 ' + s.profiles + ' 个' : '');
    return kind + '：' + lv + ' 档（' + ((s.fsh || 0) + (s.vsh || 0)) + ' 个着色器' + (feat.length ? '，识别到 ' + feat.join('、') : '') + extra + '）';
  },
  select(idx, game) {
    const g = game || window.game;
    if (!g || !g.settings) return;
    g.settings.shaders = idx;
    if (typeof g.saveSettings === 'function') g.saveSettings();
    if (g.renderer && g.renderer.fx) g.renderer.fx.level = idx;
  },
};

// ---------------------------------------------------------------------------
class PacksScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '材质包');
    this.parent = parent; this.titleY = 8; this.bgDim = 0.72;
    this.tab = 'browse'; this.cat = 'resourcepack'; this.src = 'mr';
    this.sort = 'downloads'; this.q = ''; this.hits = []; this.page = 0; this.total = 0;
    this.sel = -1; this.isel = -1; this.iview = 0; this.busy = ''; this.note = '';
    this.installed = []; this.icons = {};
    this.per = 8; this.short = false; this.rowTop = 63; this.rowBot = 160;
    this.firstLoaded = false;
    this.layout();
    setTimeout(() => {
      this.refreshInstalled().catch(() => { });
      this.load(true);
    }, 0);
  }
  onOpen() { }
  async refreshInstalled() {
    this.installed = await RPack.all();
    this.layout();
  }
  switchSrc(v) {
    if (this.src === v) return;
    this.src = v; this.page = 0; this.sel = -1; this.busy = '';
    this.load(true);
  }
  async load(first) {
    if (!first && this.busy) return;
    const tok = this._tok = (this._tok || 0) + 1;
    this.busy = '加载中…'; this.note = ''; this.layout();
    const per = Math.max(1, this.per || 8);
    try {
      const catType = this.cat || 'resourcepack';
      const r = this.src === 'cf'
        ? await RPack.searchCF(this.q.trim(), { sort: this.sort, limit: per, offset: this.page * per, type: catType })
        : await RPack.search(this.q.trim(), { sort: this.sort, limit: per, offset: this.page * per, type: catType });
      if (tok !== this._tok) return;
      this.hits = r.hits; this.total = r.total; this.sel = -1;
      for (const h of this.hits) h.type = catType;
      if (this.page > this.maxPage()) { this.page = this.maxPage(); }
      if (!r.hits.length) this.note = this.q ? '没搜到，换个关键词' : '榜单拉取失败，点「刷新」重试';
      else if (catType === 'shader') this.note = 'Iris / OptiFine 光影包（网页兼容渲染）：选版本下载，或「从文件」导入 ZIP；到 视频设置 → 光影 切换';
      else if (catType === 'datapack') this.note = '数据包下载导入后自动启用，对所有存档生效';
      this.firstLoaded = true;
    } catch (e) { if (tok !== this._tok) return; this.hits = []; this.note = rpNetMsg(e, '连不上资源站，请检查网络后再试'); }
    this.busy = ''; this.layout();
  }
  layout() {
    const u = this.game.ui, w = u.w, h = u.h;
    this.narrow = w < 326;
    this.short = h < 230;
    if (this.narrow) { this.layoutNarrow(); return; }
    if (this.short) { this.layoutCompact(); return; }
    this.widgets = []; this.rowRects = []; this.catRects = [];
    this.widgets.push({ x: 4, y: 4, w: 44, h: 15, label: '浏览', gold: this.tab === 'browse', onClick: () => { this.tab = 'browse'; this.layout(); } });
    this.widgets.push({ x: 50, y: 4, w: 50, h: 15, label: '已安装', gold: this.tab === 'installed', onClick: () => { this.tab = 'installed'; this.refreshInstalled().catch(() => { }); this.layout(); } });
    this.widgets.push({ x: 104, y: 4, w: 72, h: 15, label: 'Modrinth', gold: this.src === 'mr', onClick: () => this.switchSrc('mr') });
    this.widgets.push({ x: 180, y: 4, w: 84, h: 15, label: 'CurseForge', gold: this.src === 'cf', onClick: () => this.switchSrc('cf') });
    if (this.tab === 'browse') {
      const cats = [['resourcepack', '材质包'], ['shader', '光影包'], ['datapack', '数据包']];
      for (let i = 0; i < cats.length; i++) {
        const y = 26 + i * 21;
        this.catRects.push({ x: 4, y, w: 54, h: 18, key: cats[i][0] });
        this.widgets.push({
          x: 4, y, w: 54, h: 18, label: cats[i][1], gold: this.cat === cats[i][0],
          onClick: () => { this.cat = cats[i][0]; this.page = 0; this.sel = -1; this.load(); },
        });
      }
      this.searchBox = { x: 63, y: 26, w: w - 63 - 8 - 46, h: 16 };
      this.widgets.push({ x: w - 49, y: 26, w: 45, h: 16, label: '搜索', onClick: () => { this.page = 0; this.load(); } });
      const sorts = this.src === 'cf'
        ? [['downloads', '下载量'], ['follows', '人气'], ['newest', '最新发布'], ['updated', '最近更新']]
        : [['downloads', '下载量'], ['follows', '关注量'], ['newest', '最新发布'], ['updated', '最近更新']];
      const bw = Math.floor((w - 63 - 8 - 3 * 3) / 4);
      for (let i = 0; i < sorts.length; i++) {
        this.widgets.push({
          x: 63 + i * (bw + 3), y: 45, w: bw, h: 14, label: sorts[i][1], gold: this.sort === sorts[i][0],
          onClick: () => { this.sort = sorts[i][0]; this.page = 0; this.load(); },
        });
      }
      this.rowTop = 63; this.rowBot = h - 31;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 19));
      for (let i = 0; i < this.hits.length && i < this.per; i++) this.rowRects.push({ x: 63, y: this.rowTop + i * 19, w: w - 63 - 4, h: 18, i });
      const hit = this.hits[this.sel];
      this.widgets.push({ x: 4, y: h - 20, w: 16, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.load(); } });
      this.widgets.push({ x: 22, y: h - 20, w: 16, h: 16, label: '›', enabled: this.page < this.maxPage() && !this.busy, onClick: () => { this.page++; this.load(); } });
      this.widgets.push({ x: 42, y: h - 20, w: 46, h: 16, label: '简介', enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackInfoScreen(this.game, this, hit)) });
      this.widgets.push({ x: 90, y: h - 20, w: 62, h: 16, label: '版本列表', gold: true, enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackVersionsScreen(this.game, this, hit)) });
      this.widgets.push({ x: 154, y: h - 20, w: 52, h: 16, label: '打开网页', enabled: !!hit, onClick: () => hit && window.open(rpSite(hit), '_blank') });
      this.widgets.push({ x: 208, y: h - 20, w: 50, h: 16, label: '从文件', onClick: () => this.pickFile() });
      this.widgets.push({ x: 260, y: h - 20, w: 40, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: w - 44, y: h - 20, w: 40, h: 16, label: '刷新', onClick: () => { this.load(); } });
    } else {
      this.rowTop = 26; this.rowBot = h - 34;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 19));
      this.maxRows = this.per;
      const st = Math.max(0, Math.min(this.iview || 0, Math.max(0, this.installed.length - this.per))); this.iview = st;
      for (let j = 0; j < Math.min(this.installed.length - st, this.per); j++) this.rowRects.push({ x: 4, y: this.rowTop + j * 19, w: w - 8, h: 18, i: st + j });
      const p = this.installed[this.isel];
      this.widgets.push({ x: 4, y: h - 20, w: 50, h: 16, label: () => (p && p.enabled ? '停用' : '启用'), gold: !!p && !p.enabled, enabled: !!p, onClick: () => this.toggle(p) });
      this.widgets.push({ x: 56, y: h - 20, w: 40, h: 16, label: '上移', enabled: !!p && this.isel > 0, onClick: () => this.move(-1) });
      this.widgets.push({ x: 98, y: h - 20, w: 40, h: 16, label: '下移', enabled: !!p && this.isel < this.installed.length - 1, onClick: () => this.move(1) });
      this.widgets.push({ x: 140, y: h - 20, w: 42, h: 16, label: '导出', enabled: !!p && !p.builtin, onClick: () => this.exportIt(p) });
      this.widgets.push({ x: 184, y: h - 20, w: 40, h: 16, label: '删除', enabled: !!p && !p.builtin, onClick: () => this.remove(p) });
      this.widgets.push({ x: 226, y: h - 20, w: 52, h: 16, label: '从文件导入', onClick: () => this.pickFile() });
      this.widgets.push({ x: 280, y: h - 20, w: 40, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: w - 46, y: h - 20, w: 42, h: 16, label: '重启游戏', enabled: !!p, onClick: () => { if (confirm('重新加载页面，让材质包完整生效？')) location.reload(); } });
    }
  }
  // 手机横屏（约 422×195）：高度很紧，压缩顶栏和分类区，结果行铺满整行，底部操作排一行
  layoutCompact() {
    const u = this.game.ui, w = u.w, h = u.h;
    this.widgets = []; this.rowRects = []; this.catRects = [];
    const tw = [42, 50, 66, 72]; let tx = 4;
    [['浏览', this.tab === 'browse', () => { this.tab = 'browse'; this.layout(); }],
     ['已安装', this.tab === 'installed', () => { this.tab = 'installed'; this.refreshInstalled().catch(() => { }); this.layout(); }],
     ['Modrinth', this.src === 'mr', () => this.switchSrc('mr')],
     ['CurseForge', this.src === 'cf', () => this.switchSrc('cf')]].forEach((d, i) => {
      this.widgets.push({ x: tx, y: 3, w: tw[i], h: 15, label: d[0], gold: d[1], onClick: d[2] }); tx += tw[i] + 2;
    });
    if (this.tab === 'browse') {
      const cats = [['resourcepack', '材质包'], ['shader', '光影包'], ['datapack', '数据包']];
      for (let i = 0; i < cats.length; i++) {
        const x = 4 + i * 55, y = 21;
        this.catRects.push({ x, y, w: 52, h: 16, key: cats[i][0] });
        this.widgets.push({ x, y, w: 52, h: 16, label: cats[i][1], gold: this.cat === cats[i][0],
          onClick: () => { this.cat = cats[i][0]; this.page = 0; this.sel = -1; this.load(); } });
      }
      this.searchBox = { x: 171, y: 21, w: w - 171 - 47, h: 16 };
      this.widgets.push({ x: w - 44, y: 21, w: 40, h: 16, label: '搜索', onClick: () => { this.page = 0; this.load(); } });
      const sorts = this.src === 'cf' ? [['downloads', '下载量'], ['follows', '人气'], ['newest', '最新发布'], ['updated', '最近更新']] : [['downloads', '下载量'], ['follows', '关注量'], ['newest', '最新发布'], ['updated', '最近更新']];
      const bw = Math.floor((w - 8 - 9) / 4);
      for (let i = 0; i < sorts.length; i++) this.widgets.push({ x: 4 + i * (bw + 3), y: 39, w: bw, h: 14, label: sorts[i][1], gold: this.sort === sorts[i][0], onClick: () => { this.sort = sorts[i][0]; this.page = 0; this.load(); } });
      this.rowTop = 56; this.rowBot = h - 34;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 19));
      const hs = Math.min(this.hits.length, this.per);
      for (let i = 0; i < hs; i++) this.rowRects.push({ x: 4, y: this.rowTop + i * 19, w: w - 8, h: 18, i });
      const hit = this.hits[this.sel], fy = h - 20;
      this.widgets.push({ x: 4, y: fy, w: 20, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.load(); } });
      this.widgets.push({ x: 27, y: fy, w: 20, h: 16, label: '›', enabled: this.page < this.maxPage() && !this.busy, onClick: () => { this.page++; this.load(); } });
      this.widgets.push({ x: 50, y: fy, w: 54, h: 16, label: '简介', enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackInfoScreen(this.game, this, hit)) });
      this.widgets.push({ x: 107, y: fy, w: 64, h: 16, label: '版本列表', gold: true, enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackVersionsScreen(this.game, this, hit)) });
      this.widgets.push({ x: 174, y: fy, w: 60, h: 16, label: '打开网页', enabled: !!hit, onClick: () => hit && window.open(rpSite(hit), '_blank') });
      this.widgets.push({ x: 237, y: fy, w: 54, h: 16, label: '从文件', onClick: () => this.pickFile() });
      this.widgets.push({ x: 294, y: fy, w: 56, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: 353, y: fy, w: 58, h: 16, label: '刷新', onClick: () => { this.load(); } });
    } else {
      this.rowTop = 34; this.rowBot = h - 43;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 20));
      this.maxRows = this.per;
      const st = Math.max(0, Math.min(this.iview || 0, Math.max(0, this.installed.length - this.per))); this.iview = st;
      for (let j = 0; j < Math.min(this.installed.length - st, this.per); j++) this.rowRects.push({ x: 4, y: this.rowTop + j * 20, w: w - 8, h: 19, i: st + j });
      const p = this.installed[this.isel], rA = h - 40, rB = h - 20;
      this.widgets.push({ x: 4, y: rA, w: 100, h: 16, label: () => (p && p.enabled ? '停用' : '启用'), gold: !!p && !p.enabled, enabled: !!p, onClick: () => this.toggle(p) });
      this.widgets.push({ x: 108, y: rA, w: 96, h: 16, label: '上移', enabled: !!p && this.isel > 0, onClick: () => this.move(-1) });
      this.widgets.push({ x: 208, y: rA, w: 96, h: 16, label: '下移', enabled: !!p && this.isel < this.installed.length - 1, onClick: () => this.move(1) });
      this.widgets.push({ x: 308, y: rA, w: 110, h: 16, label: '删除', enabled: !!p && !p.builtin, onClick: () => this.remove(p) });
      this.widgets.push({ x: 4, y: rB, w: 96, h: 16, label: '导出', enabled: !!p && !p.builtin, onClick: () => this.exportIt(p) });
      this.widgets.push({ x: 104, y: rB, w: 118, h: 16, label: '从文件导入', onClick: () => this.pickFile() });
      this.widgets.push({ x: 226, y: rB, w: 90, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: 320, y: rB, w: 98, h: 16, label: '重启游戏', enabled: !!p, onClick: () => { if (confirm('重新加载页面，让材质包完整生效？')) location.reload(); } });
    }
  }
  // 窄屏（约 195 宽）：顶栏挤一挤，分类改成一行，结果列表铺满整行，底部按钮排两行
  layoutNarrow() {
    const u = this.game.ui, w = u.w, h = u.h;
    this.widgets = []; this.rowRects = []; this.catRects = [];
    // 窄屏竖屏：来源标签排成两行，保证「Modrinth」「CurseForge」完整显示且好点
    const tabW = [Math.floor((w - 11) / 2), Math.ceil((w - 11) / 2)];
    [['浏览', this.tab === 'browse', () => { this.tab = 'browse'; this.layout(); }],
     ['已安装', this.tab === 'installed', () => { this.tab = 'installed'; this.refreshInstalled().catch(() => { }); this.layout(); }],
     ['Modrinth', this.src === 'mr', () => this.switchSrc('mr')],
     ['CurseForge', this.src === 'cf', () => this.switchSrc('cf')]].forEach((d, i) => {
      const x = i % 2 ? 4 + tabW[0] + 3 : 4, y = i < 2 ? 4 : 22;
      this.widgets.push({ x, y, w: tabW[i % 2], h: 15, label: d[0], gold: d[1], onClick: d[2] });
    });
    if (this.tab === 'browse') {
      const cats = [['resourcepack', '材质包'], ['shader', '光影包'], ['datapack', '数据包']], cw3 = Math.floor((w - 8 - 4) / 3);
      for (let i = 0; i < cats.length; i++) {
        const x = 4 + i * (cw3 + 2), y = 40;
        this.catRects.push({ x, y, w: cw3, h: 16, key: cats[i][0] });
        this.widgets.push({ x, y, w: cw3, h: 16, label: cats[i][1], gold: this.cat === cats[i][0],
          onClick: () => { this.cat = cats[i][0]; this.page = 0; this.sel = -1; this.load(); } });
      }
      this.searchBox = { x: 4, y: 59, w: w - 8 - 44, h: 16 };
      this.widgets.push({ x: w - 44, y: 59, w: 40, h: 16, label: '搜索', onClick: () => { this.page = 0; this.load(); } });
      const sorts = this.src === 'cf' ? [['downloads', '下载量'], ['follows', '人气'], ['newest', '最新发布'], ['updated', '最近更新']] : [['downloads', '下载量'], ['follows', '关注量'], ['newest', '最新发布'], ['updated', '最近更新']];
      const bw = Math.floor((w - 8 - 3 * 3) / 4);
      for (let i = 0; i < sorts.length; i++) this.widgets.push({ x: 4 + i * (bw + 3), y: 77, w: bw, h: 14, label: sorts[i][1], gold: this.sort === sorts[i][0], onClick: () => { this.sort = sorts[i][0]; this.page = 0; this.load(); } });
      this.rowTop = 93; this.rowBot = h - 49;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 23));
      for (let i = 0; i < this.hits.length && i < this.per; i++) this.rowRects.push({ x: 4, y: this.rowTop + i * 23, w: w - 8, h: 22, i });
      const hit = this.hits[this.sel], rA = h - 38, rB = h - 20;
      this.widgets.push({ x: 4, y: rA, w: 16, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.load(); } });
      this.widgets.push({ x: 22, y: rA, w: 16, h: 16, label: '›', enabled: this.page < this.maxPage() && !this.busy, onClick: () => { this.page++; this.load(); } });
      this.widgets.push({ x: 42, y: rA, w: 62, h: 16, label: '简介', enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackInfoScreen(this.game, this, hit)) });
      this.widgets.push({ x: 106, y: rA, w: 79, h: 16, label: '版本列表', gold: true, enabled: !!hit, onClick: () => hit && this.game.ui.open(new PackVersionsScreen(this.game, this, hit)) });
      this.widgets.push({ x: 4, y: rB, w: 50, h: 16, label: '从文件', onClick: () => this.pickFile() });
      this.widgets.push({ x: 56, y: rB, w: 52, h: 16, label: '打开网页', enabled: !!hit, onClick: () => hit && window.open(rpSite(hit), '_blank') });
      this.widgets.push({ x: 110, y: rB, w: 40, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: 152, y: rB, w: 37, h: 16, label: '刷新', onClick: () => { this.load(); } });
    } else {
      this.rowTop = 43; this.rowBot = h - 42;
      this.per = Math.max(1, Math.floor((this.rowBot - this.rowTop) / 25));
      this.maxRows = this.per;
      const st = Math.max(0, Math.min(this.iview || 0, Math.max(0, this.installed.length - this.per))); this.iview = st;
      for (let j = 0; j < Math.min(this.installed.length - st, this.per); j++) this.rowRects.push({ x: 4, y: this.rowTop + j * 25, w: w - 8, h: 24, i: st + j });
      const p = this.installed[this.isel], rA = h - 38, rB = h - 20;
      this.widgets.push({ x: 4, y: rA, w: 70, h: 16, label: () => (p && p.enabled ? '停用' : '启用'), gold: !!p && !p.enabled, enabled: !!p, onClick: () => this.toggle(p) });
      this.widgets.push({ x: 76, y: rA, w: 38, h: 16, label: '上移', enabled: !!p && this.isel > 0, onClick: () => this.move(-1) });
      this.widgets.push({ x: 116, y: rA, w: 38, h: 16, label: '下移', enabled: !!p && this.isel < this.installed.length - 1, onClick: () => this.move(1) });
      this.widgets.push({ x: 156, y: rA, w: 35, h: 16, label: '删除', enabled: !!p && !p.builtin, onClick: () => this.remove(p) });
      this.widgets.push({ x: 4, y: rB, w: 34, h: 16, label: '导出', enabled: !!p && !p.builtin, onClick: () => this.exportIt(p) });
      this.widgets.push({ x: 40, y: rB, w: 62, h: 16, label: '从文件导入', onClick: () => this.pickFile() });
      this.widgets.push({ x: 104, y: rB, w: 36, h: 16, label: '返回', onClick: () => this.back() });
      this.widgets.push({ x: 142, y: rB, w: 45, h: 16, label: '重启游戏', enabled: !!p, onClick: () => { if (confirm('重新加载页面，让材质包完整生效？')) location.reload(); } });
    }
  }
  drawExtraCompact(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h, per = this.per || 1;
    c.fillStyle = 'rgba(18,18,22,0.62)'; c.fillRect(0, 0, w, h);
    if (this.tab === 'browse') {
      const b = this.searchBox || { x: 171, y: 21, w: w - 218, h: 16 };
      c.fillStyle = '#000'; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, b.w, 1); c.fillRect(b.x, b.y + b.h - 1, b.w, 1);
      c.fillRect(b.x, b.y, 1, b.h); c.fillRect(b.x + b.w - 1, b.y, 1, b.h);
      if (document.activeElement !== ui.input) {
        if (this.q) Font.draw(c, fitText(this.q, b.w - 8), b.x + 4, b.y + 4, '#E8E8E8');
        else Font.draw(c, '搜材质包（留空看榜单）', b.x + 4, b.y + 4, '#707070');
      }
      for (const r of this.rowRects) {
        const i = r.i, y = r.y, it = this.hits[i], on = this.sel === i;
        if (!it) continue;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(r.x, y, r.w, r.h);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
        this.iconBox(c, it, r.x + 3, y + 1, 16);
        const dn = it.downloads >= 1000000 ? (it.downloads / 1000000).toFixed(1) + 'M' : it.downloads >= 1000 ? Math.round(it.downloads / 1000) + 'k' : String(it.downloads);
        const dw = Font.width('↓' + dn);
        const tw = Math.max(20, r.w - 26 - dw - 10);
        Font.draw(c, fitText(it.title, tw), r.x + 23, y + 1, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, fitText(it.desc, r.w - 30), r.x + 23, y + 10, '#9E9E9E');
        Font.draw(c, '↓' + dn, r.x + r.w - 4 - dw, y + 1, '#7FB7FF');
        if (it.updated) { const d2 = it.updated.slice(0, 7); Font.draw(c, d2, r.x + r.w - 4 - Font.width(d2), y + 10, '#8A8A8A'); }
      }
      if (!this.hits.length && !this.busy) {
        const msg = this.note || (this.q ? '没搜到，换个关键词' : '正在准备榜单…');
        Font.center(c, fitText(msg, w - 20), w / 2, Math.min(h - 42, this.rowTop + 34), '#FFAA55');
      }
      if (this.busy) Font.center(c, this.busy, w / 2, this.rowTop + 34, '#FFFF55');
      const pg = '第 ' + (this.page + 1) + '/' + (this.maxPage() + 1) + ' 页 · 共 ' + this.total + ' 个 · 存 ' + per + ' 条';
      Font.draw(c, fitText(pg, w - 246), w - 6 - Font.width(fitText(pg, w - 246)), 6, '#9A9A9A');
      const hit = this.hits[this.sel];
      if (hit) Font.draw(c, '选中：' + fitText(hit.title + ' · ' + (hit.desc || ''), w - 20), 5, h - 29, '#B0B0B0');
    } else {
      const pSel = this.installed[this.isel];
      const top = this.note ? this.note : (pSel ? ('选中：' + pSel.title + ' · ' + (pSel.desc || '')) : ('共 ' + this.installed.length + ' 个 · 越靠上越先生效'));
      Font.draw(c, fitText(top, w - 12), 5, 23, this.note ? '#FFFF55' : '#A8A8A8');
      if (!this.installed.length) Font.center(c, '没有材质包：去「浏览」找，或「从文件导入」', w / 2, this.rowTop + 42, '#FFAA55');
      for (const r of this.rowRects) {
        const i = r.i, y = r.y, p = this.installed[i], on = this.isel === i;
        if (!p) continue;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(r.x, y, r.w, r.h);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
        this.iconBox(c, p, r.x + 3, y + 1, 16);
        const sz = p.size ? (p.size >= 1048576 ? (p.size / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(p.size / 1024)) + 'KB') : '';
        const vv = p.version ? String(p.version).replace(p.title, '').trim() : '';
        const cnt = RPack.countLabel(p);
        const right = [cnt, sz, vv].filter(Boolean).join('  ');
        const rw = Font.width(right);
        Font.draw(c, fitText(p.title, Math.max(30, r.w - 30 - rw - 48 - 6)), r.x + 23, y + 2, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, p.enabled ? '启用' : '停用', r.x + r.w - rw - 46, y + 2, p.enabled ? '#7CFF7C' : '#9A9A9A');
        Font.draw(c, right, r.x + r.w - 4 - rw, y + 2, '#8A8A8A');
        const dt = new Date(p.changed || Date.now());
        const ds = (dt.getMonth() + 1) + '-' + dt.getDate();
        Font.draw(c, ds, r.x + r.w - 4 - Font.width(ds), y + 11, '#7FB7FF');
        Font.draw(c, '第 ' + (i + 1) + '/' + this.installed.length + ' 个', r.x + 23, y + 11, '#707070');
      }
    }
  }
  drawExtraNarrow(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h;
    c.fillStyle = 'rgba(18,18,22,0.62)'; c.fillRect(0, 0, w, h);
    if (this.tab === 'browse') {
      const b = this.searchBox || { x: 4, y: 41, w: w - 52, h: 16 };
      c.fillStyle = '#000'; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, b.w, 1); c.fillRect(b.x, b.y + b.h - 1, b.w, 1);
      c.fillRect(b.x, b.y, 1, b.h); c.fillRect(b.x + b.w - 1, b.y, 1, b.h);
      if (document.activeElement !== ui.input) {
        if (this.q) Font.draw(c, fitText(this.q, b.w - 8), b.x + 4, b.y + 4, '#E8E8E8');
        else Font.draw(c, '搜材质包', b.x + 4, b.y + 4, '#707070');
      }
      for (const r of this.rowRects) {
        const i = r.i, y = r.y, it = this.hits[i], on = this.sel === i;
        if (!it) continue;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(r.x, y, r.w, r.h);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
        this.iconBox(c, it, r.x + 3, y + 3, 16);
        const dn = it.downloads >= 1000000 ? (it.downloads / 1000000).toFixed(1) + 'M' : it.downloads >= 1000 ? Math.round(it.downloads / 1000) + 'k' : String(it.downloads);
        const dw = Font.width('↓' + dn);
        Font.draw(c, fitText(it.title, r.w - 26 - dw - 10), r.x + 23, y + 3, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, fitText(it.desc, r.w - 30), r.x + 23, y + 12, '#9E9E9E');
        Font.draw(c, '↓' + dn, r.x + r.w - 4 - dw, y + 3, '#7FB7FF');
      }
      if (!this.hits.length && !this.busy) Font.center(c, this.note || (this.q ? '没搜到，换个关键词' : '正在准备榜单…'), (4 + w) / 2, this.rowTop + 24, '#FFAA55');
      if (this.busy) Font.center(c, this.busy, (4 + w) / 2, this.rowTop + 28, '#FFFF55');
      const pg = '第 ' + (this.page + 1) + '/' + (this.maxPage() + 1) + ' 页 · 共 ' + this.total + ' 个';
      Font.draw(c, pg, w - 6 - Font.width(pg), h - 47, '#9A9A9A');
      const hit = this.hits[this.sel];
      if (hit) Font.draw(c, '选中：' + fitText(hit.title, w - 16), 4, h - 57, '#B0B0B0');
    } else {
      if (!this.installed.length) Font.center(c, '还没有材质包：去「浏览」里找，或「从文件导入」', w / 2, 70, '#FFAA55');
      for (const r of this.rowRects) {
        const i = r.i, y = r.y, p = this.installed[i], on = this.isel === i;
        if (!p) continue;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(r.x, y, r.w, r.h);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
        this.iconBox(c, p, r.x + 3, y + 1, 16);
        Font.draw(c, fitText(p.title, 92), r.x + 23, y + 3, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, p.enabled ? '启用' : '停用', 122, y + 3, p.enabled ? '#7CFF7C' : '#9A9A9A');
        const cnt = RPack.countLabel(p);
        Font.draw(c, cnt, r.x + r.w - 4 - Font.width(cnt), y + 3, '#8A8A8A');
        const sz = p.size ? (p.size >= 1048576 ? (p.size / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(p.size / 1024)) + 'KB') : '';
        if (sz) Font.draw(c, sz, r.x + r.w - 4 - Font.width(sz), y + 14, '#7FB7FF');
        const dt = new Date(p.changed || Date.now());
        const sub = (dt.getMonth() + 1) + '-' + dt.getDate() + ' · 第 ' + (i + 1) + '/' + this.installed.length + ' 个';
        Font.draw(c, sub, r.x + 23, y + 14, '#707070');
      }
      if (this.note) Font.draw(c, fitText(this.note, w - 10), 5, h - 57, '#FFFF55');
      const p = this.installed[this.isel];
      if (p) Font.draw(c, '选中：' + fitText(p.title, w - 40), 4, h - 47, '#B0B0B0');
    }
  }
  maxPage() { return Math.max(0, Math.ceil(this.total / Math.max(1, this.per || 8)) - 1); }
  async toggle(p) {
    if (!p) return;
    p.enabled = !p.enabled; p.changed = Date.now();
    await RPack.put(p);
    await this.refreshInstalled();
    this.busy = p.enabled ? '正在应用…' : '正在恢复…'; this.layout();
    try {
      const r = await RPack.applyLive(true);
      this.note = r.packs ? ('已应用 ' + r.packs + ' 个（贴图 ' + r.replaced + '，模型 ' + (r.models || 0) + '，界面 ' + (r.images || 0) + '，音效 ' + (r.sounds || 0) + '）') : '已停用全部，恢复原版贴图';
    } catch (e) { this.note = '应用失败：' + (e.message || e) + '，重启后生效'; }
    this.busy = ''; this.layout();
    this.game.ui.message(this.note, '#55FF55');
  }
  async move(d) {
    const p = this.installed[this.isel]; if (!p) return;
    const j = this.isel + d; if (j < 0 || j >= this.installed.length) return;
    const arr = this.installed.slice();
    const t = arr[this.isel]; arr[this.isel] = arr[j]; arr[j] = t;
    for (let i = 0; i < arr.length; i++) { arr[i].ord = i; await RPack.put(arr[i]); }
    this.isel = j;
    await this.refreshInstalled();
    try { await RPack.applyLive(true); } catch (e) { }
  }
  async remove(p) {
    if (!p) return;
    if (p.builtin) { this.note = '原版内置材质包不能删除，停用即可'; this.layout(); return; }
    if (!confirm('删除材质包「' + p.title + '」？')) return;
    await RPack.del(p.id); this.isel = -1; await this.refreshInstalled();
    try { await RPack.applyLive(true); } catch (e) { }
    this.note = '已删除，贴图已恢复'; this.layout();
  }
  exportIt(p) {
    if (!p) return;
    if (p.builtin) { this.note = '原版内置材质包无需导出'; this.layout(); return; }
    const r = RPack.exportPack(p);
    if (r === 'slim') this.note = '这个包为省手机空间只存了贴图，重新下载一次才能导出';
    else if (!r) this.note = '这个包没有原始文件可导出';
    else this.note = '已导出「' + p.title + '.zip」';
    this.layout();
  }
  pickFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.style.display = 'none';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; this.importOne(f); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  }
  async importOne(file) {
    this.busy = '正在读取…'; this.note = ''; this.layout();
    try {
      const rawBuf = await file.arrayBuffer();
      if (await ShaderPacks.looksLike(rawBuf)) {
        this.busy = '解析光影包…'; this.layout();
        const sr = await ShaderPacks.installZip(rawBuf, file.name);
        ShaderPacks.select(sr.idx, this.game);
        this.busy = '';
        this.note = '已导入光影包「' + sr.meta.title + '」：' + ShaderPacks.summary(sr.meta) + '，已设为当前光影；可在 视频设置 → 光影 切换';
        this.layout(); this.game.ui.message('已导入并启用光影包「' + sr.meta.title + '」（网页兼容）', '#55FF55');
        return;
      }
      const PH = { scan: '扫描压缩包…', models: '解析模型…', textures: '识别贴图…', overlay: '生成贴图覆盖图…', ui: '识别界面/实体贴图…', sounds: '解析音效…' };
      let lastPh = '';
      const onProg = (phase, a, b) => {
        const txt = PH[phase] || '正在识别…';
        if (txt !== lastPh) { lastPh = txt; this.busy = txt; this.layout(); }
      };
      const rec = await RPack.importFile(file, onProg);
      this.busy = '正在应用…'; this.layout();
      const r = await RPack.applyLive(true);
      this.note = '已导入「' + rec.title + '」：' + RPack.countLabel(rec) + '，已应用 ' + r.replaced + ' 张贴图/' + (r.models || 0) + ' 个模型';
      this.busy = ''; await this.refreshInstalled(); this.tab = 'installed'; this.isel = 0; this.layout();
      this.game.ui.message(this.note, '#55FF55');
    } catch (e) {
      this.busy = ''; this.note = '导入失败：' + (e.message || e); this.layout();
      this.game.ui.message(this.note, '#FF5555');
    }
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  key(ui, ev) {
    if (ev.key === 'Escape') { this.back(); return true; }
    if (ev.key === 'Enter' && this.tab === 'browse') { this.page = 0; this.load(); return true; }
    return false;
  }
  wheel(ui, dy) {
    const n = dy > 0 ? 1 : -1;
    if (this.tab === 'browse') { this.sel = clamp((this.sel < 0 ? 0 : this.sel) + n, 0, Math.max(0, this.hits.length - 1)); this.layout(); }
    else {
      this.isel = clamp((this.isel < 0 ? 0 : this.isel) + n, 0, Math.max(0, this.installed.length - 1));
      const per = Math.max(1, this.per || 1);
      if (this.isel < (this.iview || 0)) this.iview = this.isel;
      if (this.isel >= (this.iview || 0) + per) this.iview = this.isel - per + 1;
      this.layout();
    }
  }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    if (this.tab === 'browse' && this.searchBox && ui.hit(this.searchBox, mx, my)) {
      Sound.click();
      const b = this.searchBox;
      ui.showInput(b.x + 3, b.y + 4, b.w - 6, b.h - 5, this.q, () => { ui.hideInput(); this.page = 0; this.load(); },
        { onInput: (v) => { this.q = v; }, onEsc: () => { ui.hideInput(); this.page = 0; this.load(); }, max: 40 });
      return;
    }
    for (const r of this.rowRects || []) {
      if (ui.hit(r, mx, my)) {
        Sound.click();
        if (this.tab === 'browse') this.sel = r.i; else this.isel = r.i;
        this.layout(); return;
      }
    }
    super.mouseDown(ui, mx, my, button);
  }
  iconBox(c, p, x, y, s) {
    const key = p.id || p.slug || p.title;
    let im = this.icons[key];
    if (im === undefined) {
      this.icons[key] = null;
      const url = p.iconData || p.icon;
      if (url) {
        const i = new Image();
        i.onload = () => { this.icons[key] = i; };
        i.onerror = () => { this.icons[key] = 0; };
        i.src = url;
      } else this.icons[key] = 0;
      im = null;
    }
    if (im) { c.imageSmoothingEnabled = false; c.drawImage(im, x, y, s, s); c.imageSmoothingEnabled = true; return; }
    c.fillStyle = '#3B3B3B'; c.fillRect(x, y, s, s);
    c.fillStyle = '#555'; c.fillRect(x + 1, y + 1, s - 2, s - 2);
    Font.center(c, '?', x + s / 2, y + s / 2 - 4, '#9A9A9A');
  }
  drawExtra(ui) {
    if (this.narrow) return this.drawExtraNarrow(ui);
    if (this.short) return this.drawExtraCompact(ui);
    const c = ui.ctx, w = ui.w, h = ui.h;
    c.fillStyle = 'rgba(18,18,22,0.62)'; c.fillRect(0, 0, w, h);
    if (this.tab === 'browse') {
      const b = this.searchBox || { x: 63, y: 26, w: w - 117, h: 16 };
      c.fillStyle = '#000'; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, b.w, 1); c.fillRect(b.x, b.y + b.h - 1, b.w, 1);
      c.fillRect(b.x, b.y, 1, b.h); c.fillRect(b.x + b.w - 1, b.y, 1, b.h);
      const editing = document.activeElement === ui.input;
      if (!editing) {
        if (this.q) Font.draw(c, fitText(this.q, b.w - 8), b.x + 4, b.y + 4, '#E8E8E8');
        else Font.draw(c, '搜材质包（留空显示榜单）', b.x + 4, b.y + 4, '#707070');
      }
      for (let i = 0; i < this.hits.length && i < (this.per || 8); i++) {
        const y = (this.rowTop || 63) + i * 19, it = this.hits[i], on = this.sel === i;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(63, y, w - 67, 18);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(63, y, 2, 18); }
        this.iconBox(c, it, 66, y + 1, 16);
        Font.draw(c, fitText(it.title, 132), 86, y + 2, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, fitText(it.desc, 150), 86, y + 11, '#9E9E9E');
        const dn = it.downloads >= 1000000 ? (it.downloads / 1000000).toFixed(1) + 'M' : it.downloads >= 1000 ? Math.round(it.downloads / 1000) + 'k' : String(it.downloads);
        Font.draw(c, '↓' + dn, w - 10 - Font.width('↓' + dn), y + 2, '#7FB7FF');
        if (it.updated) { const d2 = it.updated.slice(0, 7); Font.draw(c, d2, w - 10 - Font.width(d2), y + 11, '#8A8A8A'); }
      }
      if (!this.hits.length && !this.busy) {
        const msg = this.note || (this.q ? '没搜到，换个关键词' : '正在准备榜单…');
        Font.center(c, msg, (63 + w) / 2, 96, '#FFAA55');
      }
      if (this.busy) Font.center(c, this.busy, (63 + w) / 2, 100, '#FFFF55');
      const pg = '第 ' + (this.page + 1) + '/' + (this.maxPage() + 1) + ' 页 · 共 ' + this.total + ' 个';
      Font.draw(c, pg, w - 10 - Font.width(pg), 8, '#9A9A9A');
      const hit = this.hits[this.sel];
      if (hit) Font.draw(c, '选中：' + fitText(hit.title + ' · ' + hit.desc, 250), 63, h - 29, '#B0B0B0');
    } else {
      const cnt = this.installed.length ? '共 ' + this.installed.length + ' 个 · 越靠上越先生效' : '';
      if (cnt) Font.draw(c, cnt, w - 8 - Font.width(cnt), 8, '#A8A8A8');
      if (!this.installed.length) Font.center(c, '没有材质包：去「浏览」找，或「从文件导入」', w / 2, 70, '#FFAA55');
      for (const r of this.rowRects) {
        const i = r.i, y = r.y, p = this.installed[i], on = this.isel === i;
        if (!p) continue;
        c.fillStyle = on ? 'rgba(255,235,120,0.18)' : (i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
        c.fillRect(r.x, y, r.w, r.h);
        if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
        this.iconBox(c, p, r.x + 3, y + 1, 16);
        Font.draw(c, fitText(p.title, 110), r.x + 23, y + 2, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, p.enabled ? '启用' : '停用', 146, y + 2, p.enabled ? '#7CFF7C' : '#9A9A9A');
        const vv = p.version ? String(p.version).replace(p.title, '').trim() : '';
        if (vv) Font.draw(c, fitText(vv, 62), 170, y + 2, '#9A9A9A');
        Font.draw(c, fitText(RPack.countLabel(p), Math.max(20, w - 236)), 234, y + 2, '#8A8A8A');
        const sz = p.size ? (p.size >= 1048576 ? (p.size / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(p.size / 1024)) + 'KB') : '';
        Font.draw(c, sz, w - 10 - Font.width(sz), y + 11, '#7FB7FF');
        const dt = new Date(p.changed || Date.now());
        const ds = (dt.getMonth() + 1) + '-' + dt.getDate();
        Font.draw(c, ds, w - 10 - Font.width(ds), y + 2, '#8A8A8A');
      }
      if (this.note) Font.draw(c, fitText(this.note, w - 12), 5, h - 40, '#FFFF55');
      const p = this.installed[this.isel];
      if (p) Font.draw(c, '选中：' + fitText(p.title + ' · ' + (p.desc || ''), 300), 5, h - 29, '#B0B0B0');
    }
  }
}

// 简介页：完整正文 + 翻译 + 打开 Modrinth
class PackInfoScreen extends MenuScreen {
  constructor(game, parent, pack) {
    super(game, '材质包简介');
    this.parent = parent; this.pack = pack; this.titleY = 8; this.bgDim = 0.72;
    this.full = null; this.err = ''; this.scroll = 0; this.zh = null; this.showZh = false; this.trBusy = false;
    this.busy = '正在取简介…'; this.per = 12;
    this.layout();
    setTimeout(() => this.load(), 0);
  }
  async load() {
    try { this.full = this.pack.cfId ? await RPack.projectCF(this.pack.cfId) : await RPack.project(this.pack.slug); this.busy = ''; }
    catch (e) { this.busy = ''; this.err = rpNetMsg(e, '取简介失败，请检查网络后再试'); this.full = { body: this.pack.desc, desc: this.pack.desc, cats: this.pack.cats }; }
    this.layout();
  }
  text() { const f = this.full || {}; return (this.showZh && this.zh) ? this.zh : (f.body || f.desc || this.pack.desc || ''); }
  lines() { return rpWrap(this.text(), this.game.ui.w - 14); }
  layout() {
    const u = this.game.ui, w = u.w, h = u.h;
    this.narrow = w < 326 || h < 150;
    const single = w >= 326 && !this.narrow;
    const btnTop = single ? h - 20 : h - 42;
    this.bodyTop = 58; this.bodyBot = btnTop - 22; this.errY = btnTop - 11;
    this.per = Math.max(1, Math.floor((this.bodyBot - this.bodyTop) / 10));
    this.pages = Math.max(1, Math.ceil(this.lines().length / this.per));
    if (this.scroll > this.pages - 1) this.scroll = this.pages - 1;
    if (single) {
      this.widgets = [
        { x: 4, y: btnTop, w: 52, h: 16, label: () => this.trBusy ? '翻译中…' : (this.showZh ? '看原文' : '翻译中文'), gold: !this.showZh, enabled: !this.trBusy, onClick: () => this.toggleTr() },
        { x: 60, y: btnTop, w: 48, h: 16, label: '复制原文', onClick: () => this.copy() },
        { x: 112, y: btnTop, w: 62, h: 16, label: '版本列表', gold: true, onClick: () => this.game.ui.open(new PackVersionsScreen(this.game, this.parent, this.pack)) },
        { x: 178, y: btnTop, w: 52, h: 16, label: '打开网页', enabled: !!this.pack.slug, onClick: () => window.open(rpSite(this.pack), '_blank') },
        { x: 234, y: btnTop, w: 40, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
      ];
    } else {
      this.widgets = [
        { x: 4, y: btnTop, w: 62, h: 16, label: () => this.trBusy ? '翻译中…' : (this.showZh ? '看原文' : '翻译中文'), gold: !this.showZh, enabled: !this.trBusy, onClick: () => this.toggleTr() },
        { x: 70, y: btnTop, w: 58, h: 16, label: '复制原文', onClick: () => this.copy() },
        { x: 132, y: btnTop, w: 59, h: 16, label: '打开网页', enabled: !!this.pack.slug, onClick: () => window.open(rpSite(this.pack), '_blank') },
        { x: 4, y: h - 20, w: 92, h: 16, label: '版本列表', gold: true, onClick: () => this.game.ui.open(new PackVersionsScreen(this.game, this.parent, this.pack)) },
        { x: 100, y: h - 20, w: 91, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
      ];
    }
  }
  copy() {
    const t = (this.full && this.full.body) || this.pack.desc || '';
    try {
      navigator.clipboard.writeText(t).then(() => this.game.ui.message('简介已复制', '#55FF55'), () => this.game.ui.message('复制失败', '#FF5555'));
    } catch (e) { this.game.ui.message('复制失败', '#FF5555'); }
  }
  async toggleTr() {
    if (this.showZh) { this.showZh = false; this.scroll = 0; this.layout(); return; }
    if (this.zh) { this.showZh = true; this.scroll = 0; this.layout(); return; }
    this.trBusy = true; this.layout();
    try {
      const src = (this.full && this.full.body) || this.pack.desc || '';
      this.zh = await Tr.toZh(src);
      this.showZh = true; this.scroll = 0;
      this.game.ui.message('已翻译', '#55FF55');
    } catch (e) {
      this.game.ui.message('翻译失败：' + (e.message || e), '#FF5555');
    }
    this.trBusy = false; this.layout();
  }
  wheel(ui, dy) { this.scroll = clamp(this.scroll + Math.sign(dy), 0, Math.max(0, this.pages - 1)); }
  key(ui, ev) {
    if (ev.key === 'Escape') { this.game.ui.open(this.parent); return true; }
    if (ev.key === 'ArrowDown') { this.wheel(ui, 1); return true; }
    if (ev.key === 'ArrowUp') { this.wheel(ui, -1); return true; }
    return false;
  }
  onEsc() { this.game.ui.open(this.parent); }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h, p = this.pack, f = this.full || {};
    c.fillStyle = 'rgba(18,18,22,0.62)'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.07)'; c.fillRect(4, 18, w - 8, 34);
    let im = this._im;
    if (im === undefined) {
      this._im = null;
      const u2 = p.iconData || p.icon;
      if (u2) { const i = new Image(); i.onload = () => { this._im = i; }; i.src = u2; }
    }
    if (im) { c.imageSmoothingEnabled = false; c.drawImage(im, 7, 20, 28, 28); c.imageSmoothingEnabled = true; }
    else { c.fillStyle = '#3a3a3a'; c.fillRect(7, 20, 28, 28); }
    const pginfo = this.pages > 1 ? ((this.scroll + 1) + '/' + this.pages) : '';
    const reserve = pginfo ? Font.width(pginfo) + 8 : 0;
    const hw = w - 52 - reserve;
    Font.draw(c, fitText(f.title || p.title, hw), 40, 21, '#FFFFFF');
    const dl = f.downloads || p.downloads || 0;
    const meta = (p.author ? p.author + ' · ' : '') + '↓' + (dl >= 1000 ? Math.round(dl / 1000) + 'k' : dl)
      + ((f.cats || p.cats || []).length ? ' · ' + (f.cats || p.cats).join('/') : '')
      + (f.updated ? ' · 更新于 ' + f.updated : '');
    Font.draw(c, fitText(meta, hw), 40, 31, '#A8A8A8');
    Font.draw(c, fitText(p.desc || f.desc || '', hw), 40, 41, '#8C8C8C');
    const L = this.lines(), start = this.scroll * this.per;
    let y = this.bodyTop || 58;
    if (this.busy) Font.center(c, this.busy, w / 2, 70, '#FFFF55');
    else for (let i = start; i < Math.min(L.length, start + this.per); i++) { Font.draw(c, fitText(L[i], w - 14), 7, y, '#DADADA'); y += 10; }
    if (pginfo) Font.draw(c, pginfo, w - 8 - Font.width(pginfo), 27, '#9A9A9A');
    if (this.err) Font.draw(c, fitText(this.err, w - 12), 7, this.errY || (h - 30), '#FFAA55');
    if (this.showZh) Font.draw(c, '中文', 6, 10, '#7CFF7C');
  }
}

// 版本列表：选一个版本下载导入
class PackVersionsScreen extends MenuScreen {
  constructor(game, parent, pack) {
    super(game, '版本列表');
    this.parent = parent; this.pack = pack; this.packType = (pack && pack.type) || 'resourcepack';
    this.titleY = 8; this.bgDim = 0.72;
    this.list = []; this.sel = 0; this.page = 0; this.busy = ''; this.note = ''; this.prog = null; this.per = 8;
    this.layout();
    setTimeout(() => this.load(), 0);
  }
  async load() {
    this.busy = '正在取版本…'; this.note = ''; this.layout();
    try {
      this.list = this.pack.cfId ? await RPack.versionsCF(this.pack.cfId) : await RPack.versions(this.pack.slug);
      if (!this.list.length) this.note = '这个包没有 zip 版本';
      else if (this.packType === 'shader') this.note = '网页兼容模式：下载并导入后按包内配置套用内置光影管线（阴影/水面反射/体积光），再到 视频设置 → 光影 选择';
      else if (this.packType === 'datapack') this.note = '下载后自动导入数据包并启用';
    } catch (e) { this.note = rpNetMsg(e, '取版本失败，请检查网络后再试'); }
    this.busy = ''; this.layout();
  }
  layout() {
    const u = this.game.ui, w = u.w, h = u.h;
    this.rowRects = [];
    const single = w >= 326;
    this.single = single;
    this.btnTop = single ? h - 20 : h - 42;
    this.rowTop = 24; this.rowH = single ? 18 : 31;
    const rowBot = this.btnTop - (single ? 26 : 28);
    this.per = Math.max(1, Math.floor((rowBot - this.rowTop) / this.rowH));
    const pages = Math.max(1, Math.ceil(this.list.length / this.per));
    if (this.page > pages - 1) this.page = pages - 1;
    if (this.page < 0) this.page = 0;
    for (let i = 0; i < Math.min(this.per, this.list.length - this.page * this.per); i++) {
      this.rowRects.push({ x: 4, y: this.rowTop + i * this.rowH, w: w - 8, h: this.rowH - 1, i: this.page * this.per + i });
    }
    if (single) {
      const rw = 80, ow = 86, gap = 3;
      const retX = w - 4 - rw, openX = retX - gap - ow, instX = 58, instW = Math.max(86, openX - gap - instX);
      this.widgets = [
        { x: 4, y: this.btnTop, w: 24, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.layout(); } },
        { x: 31, y: this.btnTop, w: 24, h: 16, label: '›', enabled: (this.page + 1) * this.per < this.list.length && !this.busy, onClick: () => { this.page++; this.layout(); } },
        { x: instX, y: this.btnTop, w: instW, h: 16, label: () => this.busy ? '请稍候…' : (this.packType === 'shader' ? '下载并导入光影包' : (this.packType === 'datapack' ? '下载并导入数据包' : '下载并导入')), gold: true, enabled: !!this.list[this.sel] && !this.busy, onClick: () => this.install() },
        { x: openX, y: this.btnTop, w: ow, h: 16, label: '打开网页', enabled: !!this.pack.slug, onClick: () => window.open(rpSite(this.pack), '_blank') },
        { x: retX, y: this.btnTop, w: rw, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
      ];
    } else {
      const bw = w - 8, half = Math.floor((w - 12) / 2);
      this.widgets = [
        { x: 4, y: this.btnTop, w: 22, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.layout(); } },
        { x: 29, y: this.btnTop, w: 22, h: 16, label: '›', enabled: (this.page + 1) * this.per < this.list.length && !this.busy, onClick: () => { this.page++; this.layout(); } },
        { x: 54, y: this.btnTop, w: w - 58, h: 16, label: () => this.busy ? '请稍候…' : (this.packType === 'shader' ? '下载并导入光影包' : (this.packType === 'datapack' ? '下载并导入数据包' : '下载并导入')), gold: true, enabled: !!this.list[this.sel] && !this.busy, onClick: () => this.install() },
        { x: 4, y: h - 20, w: half, h: 16, label: '打开网页', enabled: !!this.pack.slug, onClick: () => window.open(rpSite(this.pack), '_blank') },
        { x: w - 4 - half, y: h - 20, w: half, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
      ];
    }
  }
  async install() {
    const v = this.list[this.sel]; if (!v) return;
    if (this.packType === 'shader') {
      this.busy = '正在下载光影包…'; this.note = ''; this.layout();
      try {
        const blob = await RPack.download(v, (phase, a, b) => { this.busy = phase === 'dl' ? ('下载中 ' + Math.round((a || 0) / 1024) + ' KB') : '解析光影包…'; this.layout(); });
        if (blob.size > RPack.MAX) throw new Error('光影包太大（' + (blob.size / 1048576).toFixed(1) + 'MB，上限 60MB）');
        const r = await ShaderPacks.installZip(await blob.arrayBuffer(), this.pack.title || v.file || '光影包');
        ShaderPacks.select(r.idx, this.game);
        this.busy = '';
        this.note = '已导入光影包「' + r.meta.title + '」：' + ShaderPacks.summary(r.meta) + '，已设为当前光影；可在 视频设置 → 光影 切换';
        this.layout(); this.game.ui.message('已导入并启用光影包「' + r.meta.title + '」（网页兼容）', '#55FF55');
      } catch (e) {
        this.busy = ''; this.note = '光影包导入失败：' + (e.message || e); this.layout();
        this.game.ui.message(this.note, '#FF5555');
      }
      return;
    }
    if (this.packType === 'datapack') {
      if (typeof DataPacks === 'undefined' || !DataPacks.addZip) { this.note = '当前版本没有数据包模块'; this.layout(); return; }
      this.busy = '正在下载数据包…'; this.note = ''; this.layout();
      try {
        const blob = await RPack.download(v, (phase, a, b) => { this.busy = phase === 'dl' ? ('下载中 ' + Math.round((a || 0) / 1024) + ' KB') : '处理中…'; this.layout(); });
        const pack = await DataPacks.addZip(await blob.arrayBuffer(), v.file || this.pack.title || '数据包');
        const st = pack.stats || {};
        this.busy = '';
        this.note = '已导入数据包「' + pack.name + '」：配方 ' + (st.recipes || 0) + '、函数 ' + (st.functions || 0) + '、进度 ' + (st.advancements || 0) + '、战利品 ' + (st.loot || 0) + '，已启用';
        this.layout(); this.game.ui.message('已导入数据包「' + pack.name + '」', '#55FF55');
      } catch (e) {
        this.busy = ''; this.note = '数据包导入失败：' + (e.message || e); this.layout();
        this.game.ui.message(this.note, '#FF5555');
      }
      return;
    }
    this.busy = '连接中…'; this.note = ''; this.prog = null; this.layout();
    try {
      const rec = await RPack.installVersion(this.pack, v, (phase, a, b) => {
        this.prog = { phase, a, b };
        this.busy = phase === 'dl' ? '下载中' : (phase === 'ov' ? '生成贴图' : '识别贴图');
        this.layout();
      });
      this.busy = '正在应用…'; this.layout();
      const r = await RPack.applyLive(true);
      this.note = '已导入「' + (String(rec.version || '').indexOf(rec.title) === 0 ? rec.version : rec.title + ' ' + rec.version) + '」：识别 ' + rec.count + ' 张，应用 ' + r.replaced + ' 张';
      this.busy = ''; this.prog = null; this.layout();
      this.game.ui.message(this.note, '#55FF55');
    } catch (e) {
      this.busy = ''; this.prog = null; this.note = '导入失败：' + (e.message || e); this.layout();
      if (v.cf && /CurseForge/.test(String(e.message || ''))) {
        try { window.open('https://www.curseforge.com' + (this.pack.slug ? '/minecraft/texture-packs/' + this.pack.slug + '/download/' + v.id : '/minecraft/texture-packs'), '_blank'); } catch (x) { }
        this.note = '浏览器不让网页直接抓 CurseForge 文件：已打开下载页，下好后回「已安装→从文件」导入';
      }
      this.game.ui.message(this.note, '#FF5555');
    }
  }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    for (const r of this.rowRects || []) if (ui.hit(r, mx, my)) { Sound.click(); this.sel = r.i; this.layout(); return; }
    super.mouseDown(ui, mx, my, button);
  }
  wheel(ui, dy) { this.sel = clamp(this.sel + (dy > 0 ? 1 : -1), 0, Math.max(0, this.list.length - 1)); this.page = Math.floor(this.sel / this.per); this.layout(); }
  key(ui, ev) { if (ev.key === 'Escape') { this.game.ui.open(this.parent); return true; } return false; }
  onEsc() { this.game.ui.open(this.parent); }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h, single = this.single;
    c.fillStyle = 'rgba(18,18,22,0.62)'; c.fillRect(0, 0, w, h);
    const pages = Math.max(1, Math.ceil(this.list.length / this.per));
    const cnt = single ? ('共 ' + this.list.length + ' 个版本') : ('共' + this.list.length + '个');
    Font.draw(c, cnt, w - 8 - Font.width(cnt), 8, '#A0A0A0');
    for (const r of this.rowRects) {
      const v = this.list[r.i], y = r.y, on = this.sel === r.i;
      if (!v) continue;
      c.fillStyle = on ? 'rgba(255,235,120,0.18)' : ((r.i & 1) ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.30)');
      c.fillRect(r.x, y, r.w, r.h);
      if (on) { c.fillStyle = '#FFE45C'; c.fillRect(r.x, y, 2, r.h); }
      const right = (v.date || '').slice(2) + (v.size ? ' ' + (v.size / 1048576).toFixed(1) + 'M' : '');
      const rw = Font.width(right);
      const typeTxt = v.type === 'release' ? '正式版' : (v.type === 'beta' ? '测试版' : '前瞻版');
      const typeCol = v.type === 'release' ? '#7CFF7C' : '#FFC46A';
      if (single) {
        const tw = Font.width(typeTxt);
        const typeX = w - 10 - rw - 8 - tw;
        const gameX = 145, gameW = Math.max(20, typeX - 4 - gameX);
        Font.draw(c, fitText(v.name, 126), 13, y + 2, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, fitText((Array.isArray(v.game) ? v.game : (v.game ? [v.game] : [])).slice(0, 3).join(' '), gameW), gameX, y + 2, '#7FB7FF');
        Font.draw(c, typeTxt, typeX, y + 2, typeCol);
        Font.draw(c, right, w - 10 - rw, y + 2, '#9A9A9A');
      } else {
        const tw = Font.width(typeTxt);
        Font.draw(c, fitText(v.name, Math.max(24, w - 12 - tw - 12)), 12, y + 2, on ? '#FFFFA0' : '#FFFFFF');
        Font.draw(c, typeTxt, w - 10 - tw, y + 2, typeCol);
        const gameW = Math.max(20, w - 20 - rw - 8);
        Font.draw(c, fitText((Array.isArray(v.game) ? v.game : (v.game ? [v.game] : [])).slice(0, 3).join(' '), gameW), 12, y + 15, '#7FB7FF');
        Font.draw(c, right, w - 10 - rw, y + 15, '#9A9A9A');
      }
    }
    const noteY = single ? this.btnTop - 11 : this.btnTop - 13;
    if (this.busy) {
      const prog = this.prog;
      if (prog && prog.phase === 'dl' && prog.b) {
        const pct = Math.max(0, Math.min(1, prog.a / prog.b));
        const t = '下载中 ' + Math.round(pct * 100) + '%  ' + (prog.a / 1048576).toFixed(1) + '/' + (prog.b / 1048576).toFixed(1) + 'MB';
        if (single) {
          Font.center(c, t, w / 2, this.btnTop - 20, '#FFFF55');
          c.fillStyle = '#000'; c.fillRect(40, this.btnTop - 10, w - 80, 6);
          c.fillStyle = '#FFE45C'; c.fillRect(40, this.btnTop - 10, (w - 80) * pct, 6);
        } else {
          Font.center(c, fitText(t, w - 12), w / 2, this.btnTop - 19, '#FFFF55');
          c.fillStyle = '#000'; c.fillRect(20, this.btnTop - 11, w - 40, 5);
          c.fillStyle = '#FFE45C'; c.fillRect(20, this.btnTop - 11, (w - 40) * pct, 5);
        }
      } else if (prog && prog.phase === 'zip') {
        Font.center(c, fitText('已识别 ' + prog.a + ' 张 / 扫描 ' + prog.b, w - 12), w / 2, noteY, '#FFFF55');
      } else if (prog && prog.phase === 'ov') {
        Font.center(c, fitText('正在生成贴图 ' + prog.a + ' / ' + prog.b, w - 12), w / 2, noteY, '#FFFF55');
      } else {
        Font.center(c, fitText(this.busy + '…', w - 12), w / 2, noteY, '#FFFF55');
      }
    } else if (this.note) {
      const lines = (typeof fbWrap === 'function' ? fbWrap(this.note, w - 12) : [this.note]).slice(0, 2);
      if (single) {
        lines.forEach((l, i) => Font.center(c, fitText(l, w - 12), w / 2, this.btnTop - (lines.length === 2 ? (i === 0 ? 21 : 11) : 11), '#FFAA55'));
      } else {
        lines.forEach((l, i) => Font.center(c, fitText(l, w - 12), w / 2, this.btnTop - (lines.length === 2 ? (i === 0 ? 23 : 13) : 13), '#FFAA55'));
      }
    } else {
      const st = '第 ' + (this.page + 1) + '/' + pages + ' 页 · 共 ' + this.list.length + ' 个版本 · 点或上下滑动选择';
      Font.center(c, fitText(st, w - 12), w / 2, noteY, '#808080');
    }
  }
}

// ---------------------------------------------------------------------------
// 翻译：本站 PHP 代理优先，再退到云端后端 / 谷歌 / MyMemory
// ---------------------------------------------------------------------------
const Tr = {
  cache: null, _bad: {},
  load() { if (!this.cache) { try { this.cache = JSON.parse(localStorage.getItem('opusmc.tr.cache') || '{}') || {}; } catch (e) { this.cache = {}; } } return this.cache; },
  save() { try { const k = Object.keys(this.cache); if (k.length > 120) for (const x of k.slice(0, k.length - 120)) delete this.cache[x]; localStorage.setItem('opusmc.tr.cache', JSON.stringify(this.cache)); } catch (e) { } },
  async api(url, q, timeout) {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeout || 12000);
    try {
      const r = await fetch(url + encodeURIComponent(q), { signal: ctl.signal, cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      const out = j.text || j.target || (j.translation && j.translation[0]) || '';
      if (out) return String(out);
      throw new Error('空结果');
    } finally { clearTimeout(t); }
  },
  async toZh(s) {
    s = String(s || '').trim();
    if (!s) return '';
    const c = this.load();
    const key = s.slice(0, 240);
    if (c[key]) return c[key];
    const q = s.slice(0, 1500), g = 'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' + encodeURIComponent(q);
    const pick = (j) => (j[0] || []).map((x) => x[0]).filter(Boolean).join('');
    const got = (out, src) => { if (out) { this._src = src; c[key] = out; this.save(); return out; } throw new Error('空'); };
    const race = [];
    // 1) 自己的 PHP 代理（有 PHP 的站点最快最稳）
    for (const h of ['api/translate.php?q=', 'https://xpz1.fwh.is/api/translate.php?q=']) {
      if (this._bad[h]) continue;
      race.push(this.api(h, q, 9000).then((o) => got(o, h), (e) => { this._bad[h] = true; throw e; }));
    }
    // 2) 谷歌直连
    race.push(fetch(g, { signal: rpTmo(10000) }).then((r) => r.ok ? r.json() : Promise.reject(new Error('http'))).then((j) => got(pick(j), 'google')));
    // 3) allorigins 中转（服务器在海外，偶尔抽风，两次）
    for (let i = 0; i < 2; i++) {
      race.push(fetch('https://api.allorigins.win/raw?url=' + encodeURIComponent(g), { cache: 'no-store', signal: rpTmo(12000) })
        .then((r) => r.ok ? r.json() : Promise.reject(new Error('http'))).then((j) => got(pick(j), 'allorigins')));
    }
    // 4) MyMemory
    race.push(fetch('https://api.mymemory.translated.net/get?q=' + encodeURIComponent(q) + '&langpair=en%7Czh-CN', { signal: rpTmo(10000) })
      .then((r) => r.ok ? r.json() : Promise.reject(new Error('http')))
      .then((j) => {
        const o = j && j.responseData && j.responseData.translatedText;
        if (o && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(o)) return got(o, 'mymemory');
        throw new Error('quota');
      }));
    try { return await Promise.any(race); }
    catch (e) { throw new Error('翻译服务都没连上：请把补丁包里的 api/translate.php 上传到站点 api 目录'); }
  },
};

// 存档写不进去（空间满）时：先把材质包的原 zip 精简成覆盖图，腾出空间再重试一次
(function () {
  if (typeof Game === 'undefined' || !Game.prototype) return;
  const quota = (e) => !!e && (e.name === 'QuotaExceededError' || /quota|存储空间/i.test(String(e.message || '')));
  const wrap = (name) => {
    const fn = Game.prototype[name];
    if (typeof fn !== 'function' || fn.__rpack) return;
    const w = async function (...a) {
      try { return await fn.apply(this, a); }
      catch (e) {
        if (!quota(e)) throw e;
        let freed = 0;
        try { freed = await RPack.slim(); } catch (e2) { }
        try { localStorage.removeItem('opusmc.tr.cache'); } catch (e2) { }
        try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e2) { }
        try { return await fn.apply(this, a); }
        catch (e2) {
          if (!quota(e2)) throw e2;
          throw new Error('存储空间真的满了：材质包缓存已自动清理，仍需删掉不玩的存档或清理手机空间 (QuotaExceededError)');
        }
      }
    };
    w.__rpack = true;
    Game.prototype[name] = w;
  };
  wrap('createWorld');
  wrap('saveWorld');
})();

