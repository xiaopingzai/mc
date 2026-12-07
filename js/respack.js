'use strict';
// ---------------------------------------------------------------------------
// 材质包（资源包）：搜索 Modrinth → 看简介（可翻译）→ 选版本 → 导入 → 立即生效
// 包存在浏览器 IndexedDB 里；启用后把贴图“转译”进游戏的图集（方块/物品 16x16 图块）
// ---------------------------------------------------------------------------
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
// 按像素宽度折行（中文逐字，英文按词），\n 保留
function rpWrap(text, maxW) {
  const out = [];
  for (const para of String(text || '').split('\n')) {
    if (!para) { out.push(''); continue; }
    let line = '';
    for (const ch of para) {
      if (ch === ' ' && !line) continue;
      const t = line + ch;
      if (Font.width(t) > maxW && line) { out.push(line); line = ch === ' ' ? '' : ch; }
      else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}

const RPack = {
  DB: 'opusmc-packs', STORE: 'packs', _db: null, MAX: 60 * 1024 * 1024, _base: null,
  db() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const r = indexedDB.open(this.DB, 1);
      r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains(this.STORE)) d.createObjectStore(this.STORE, { keyPath: 'id' }); };
      r.onsuccess = () => { this._db = r.result; res(this._db); };
      r.onerror = () => rej(r.error || new Error('打不开本地材质包仓库'));
    });
  },
  async all() {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readonly').objectStore(this.STORE).getAll();
      q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error);
    });
  },
  async get(id) {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readonly').objectStore(this.STORE).get(id);
      q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error);
    });
  },
  async put(rec) {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readwrite').objectStore(this.STORE).put(rec);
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
  // ---- Modrinth：只搜资源包 ----
  async search(q, opts) {
    opts = opts || {};
    const limit = opts.limit || 8, offset = opts.offset || 0;
    const facets = JSON.stringify([['project_type:resourcepack']]);
    const sort = opts.sort === 'downloads' ? 'downloads' : 'relevance';
    const url = 'https://api.modrinth.com/v2/search?query=' + encodeURIComponent(q || '')
      + '&facets=' + encodeURIComponent(facets) + '&limit=' + limit + '&offset=' + offset + '&index=' + sort;
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('搜索失败（' + r.status + '）');
    const j = await r.json();
    return (j.hits || []).map((h) => ({
      id: h.project_id, slug: h.slug, title: h.title, desc: h.description || '',
      icon: h.icon_url || '', downloads: h.downloads || 0, follows: h.follows || 0,
      cats: (h.display_categories || h.categories || []).slice(0, 4), author: h.author || '',
    }));
  },
  async project(slug) {
    const r = await fetch('https://api.modrinth.com/v2/project/' + encodeURIComponent(slug), { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('取简介失败（' + r.status + '）');
    const p = await r.json();
    return {
      id: p.id, slug: p.slug, title: p.title, desc: p.description || '', body: rpMdText(p.body || ''),
      icon: p.icon_url || '', downloads: p.downloads || 0, follows: p.followers || 0,
      cats: (p.categories || []), updated: (p.updated || '').slice(0, 10),
    };
  },
  async versions(slug) {
    const r = await fetch('https://api.modrinth.com/v2/project/' + encodeURIComponent(slug) + '/version', { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('取版本失败（' + r.status + '）');
    const j = await r.json();
    const out = [];
    for (const v of (j || [])) {
      const f = (v.files || []).find((x) => /\.zip$/i.test(x.filename || '') && (x.primary || (x.url || '').indexOf('.zip') >= 0));
      if (!f) continue;
      out.push({
        id: v.id, name: v.name || v.version_number, num: v.version_number || '', game: v.game_versions || [],
        date: (v.date_published || '').slice(0, 10), url: f.url, size: f.size || 0, file: f.filename,
      });
    }
    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out;
  },
  // ---- zip：只取方块/物品贴图，做“额外转译” ----
  // 旧版目录 textures/blocks、textures/items；旧名字 grass_top / planks_oak / wool_white …
  // 动画贴图只取第一帧；高分辨率统一缩到 16x16
  alias(name) {
    const wood = 'oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped';
    const color = 'white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black';
    const legacy = {
      grass_top: 'grass_block_top', grass_side: 'grass_block_side', grass_side_overlay: 'grass_block_side_overlay',
      grass_side_snowed: 'grass_block_snow', grass_path_top: 'dirt_path_top', grass_path_side: 'dirt_path_side',
      brick_block: 'bricks', nether_brick: 'nether_bricks', stonebrick: 'stone_bricks', stone_slab: 'smooth_stone_slab',
      hard_clay: 'terracotta',
    };
    if (legacy[name]) return legacy[name];
    let m = name.match(new RegExp('^(planks|log|log_top|leaves|sapling|slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|boat|wood|stripped_log|stripped_wood)_(' + wood + ')$'));
    if (m) return m[2] + '_' + m[1];
    m = name.match(new RegExp('^(wool|concrete|concrete_powder|terracotta|stained_glass|stained_glass_pane|carpet|banner|glazed_terracotta)_(' + color + ')$'));
    if (m) return m[2] + '_' + m[1];
    return name;
  },
  // 找到贴图对应的图块编号（block：同名；item：i_ 前缀）
  tileOf(path) {
    const m = path.match(/assets\/minecraft\/textures\/(blocks?|items?)\/(.+)\.png$/i);
    if (!m) return -1;
    const kind = m[1].toLowerCase().startsWith('item') ? 'item' : 'block';
    const base = m[2].split('/').pop();
    const tiles = (window.ASSETS && ASSETS.tiles) || {};
    if (kind === 'item') { const k = tiles['i_' + base]; return k === undefined ? -1 : k; }
    let k = tiles[base];
    if (k === undefined) k = tiles[this.alias(base)];
    return k === undefined ? -1 : k;
  },
  async unzipTextures(buf, onProgress) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('不是有效的 zip');
    let n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    const files = [];
    const dec = new TextDecoder();
    let seen = 0;
    for (let i = 0; i < n && off + 46 <= u8.length; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
      const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true), name = dec.decode(u8.subarray(off + 46, off + 46 + nlen)).replace(/\\/g, '/');
      off += 46 + nlen + elen + clen;
      if (!/\.png$/i.test(name)) continue;
      if (!/assets\/minecraft\/textures\/(blocks?|items?)\//.test(name)) continue;
      const k = this.tileOf(name);
      if (k < 0) continue;
      if (usize > 8 * 1024 * 1024) continue;
      const lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true), start = lho + 30 + lnlen + lelen;
      const raw = u8.subarray(start, start + csize);
      let data = raw;
      if (method === 8) {
        if (typeof DecompressionStream === 'undefined') continue;
        try {
          data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        } catch (e) { continue; }
      } else if (method !== 0) continue;
      files.push({ path: name, tile: k, blob: new Blob([data], { type: 'image/png' }) });
      if (onProgress && (++seen % 300 === 0)) onProgress(seen);
    }
    return files;
  },
  base() {
    if (!this._base) this._base = window.ASSETS && ASSETS.strip;
    return this._base;
  },
  // 把材质包贴图压进图集
  async applyToStrip(stripURL, packs) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('图集读取失败')); i.src = stripURL; });
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(img, 0, 0);
    const cols = (window.ASSETS && ASSETS.cols) || 1;
    let replaced = 0;
    for (const p of packs) {
      try {
        const files = await this.unzipTextures(await p.zip.arrayBuffer());
        for (const f of files) {
          const im = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = URL.createObjectURL(f.blob); });
          if (!im) continue;
          const sw = im.width, sh = im.height > im.width ? im.width : im.height; // 动画贴图只取第一帧
          cx.drawImage(im, 0, 0, sw, sh, (f.tile % cols) * 16, Math.floor(f.tile / cols) * 16, 16, 16);
          URL.revokeObjectURL(im.src); replaced++;
        }
      } catch (e) { console.warn('材质包读取失败', p.title, e); }
    }
    return replaced ? { url: cv.toDataURL('image/png'), replaced } : null;
  },
  // 立即生效：换图集 + 重建物品图标 + 重新上传纹理数组
  async applyLive(live) {
    const packs = (await this.all()).filter((p) => p.enabled);
    const base = this.base();
    let url = base, replaced = 0;
    if (packs.length) {
      const r = await this.applyToStrip(base, packs);
      if (r) { url = r.url; replaced = r.replaced; }
    }
    window.ASSETS.strip = url;
    window.__RPACK_N = replaced;
    if (live && window.game && window.game.renderer && window.game.renderer.reloadTiles) {
      await window.game.renderer.reloadTiles(url);
    }
    return { packs: packs.length, replaced };
  },
  async boot() {
    try {
      const r = await this.applyLive(false);
      if (r.packs) console.log('[材质包] ' + r.packs + ' 个已启用，替换 ' + r.replaced + ' 张贴图');
    } catch (e) { console.warn('[材质包] 启动应用失败', e); }
  },
  async installVersion(hit, v, onProgress) {
    const r = await fetch(v.url);
    if (!r.ok) throw new Error('下载失败（' + r.status + '）');
    const blob = await r.blob();
    if (blob.size > this.MAX) throw new Error('包太大（' + (blob.size / 1048576).toFixed(1) + 'MB，上限 60MB）');
    const files = await this.unzipTextures(await blob.arrayBuffer(), onProgress);
    if (!files.length) throw new Error('这个版本里没有能识别的方块/物品贴图');
    const rec = {
      id: hit.id, title: hit.title, slug: hit.slug, desc: hit.desc, icon: hit.icon, author: hit.author,
      version: v.name, game: v.game, size: blob.size, zip: blob, enabled: true, changed: Date.now(), count: files.length,
    };
    await this.put(rec);
    return rec;
  },
};

// ---------------------------------------------------------------------------
// 界面
// ---------------------------------------------------------------------------
class PacksScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '材质包');
    this.parent = parent; this.titleY = 9;
    this.tab = 'search'; this.q = ''; this.sort = 'relevance'; this.hits = []; this.page = 0;
    this.installed = []; this.sel = -1; this.isel = -1; this.busy = ''; this.note = ''; this.icons = {};
    setTimeout(() => { this.refreshInstalled().catch(() => { }); }, 0);
  }
  onOpen() { this.refreshInstalled().catch(() => { }); }
  async refreshInstalled() { this.installed = (await RPack.all()).sort((a, b) => (b.changed || 0) - (a.changed || 0)); this.layout(); }
  async doSearch(q) {
    this.q = q == null ? this.q : q;
    if (!this.q.trim()) { this.hits = []; this.note = ''; this.layout(); return; }
    this.busy = '搜索中…'; this.note = ''; this.sel = -1; this.layout();
    try {
      this.hits = await RPack.search(this.q.trim(), { sort: this.sort, limit: 8, offset: this.page * 8 });
      if (!this.hits.length) this.note = '没搜到材质包，换个关键词试试';
    } catch (e) { this.hits = []; this.note = e.message || '搜索失败（检查网络）'; }
    this.busy = ''; this.layout();
  }
  layout() {
    const u = this.game.ui;
    this.widgets = [];
    this.rowRects = [];
    this.widgets.push({ x: 4, y: 5, w: 52, h: 15, label: '搜索', gold: this.tab === 'search', onClick: () => { this.tab = 'search'; this.layout(); } });
    this.widgets.push({ x: 60, y: 5, w: 52, h: 15, label: '已安装', gold: this.tab === 'installed', onClick: () => { this.tab = 'installed'; this.sel = -1; this.refreshInstalled(); this.layout(); } });
    if (this.tab === 'search') {
      this.searchBox = { x: 4, y: 23, w: u.w - 92, h: 15 };
      this.widgets.push({ x: u.w - 84, y: 23, w: 38, h: 15, label: '相关', gold: this.sort === 'relevance', onClick: () => { this.sort = 'relevance'; this.page = 0; this.doSearch(); } });
      this.widgets.push({ x: u.w - 44, y: 23, w: 40, h: 15, label: '下载量', gold: this.sort === 'downloads', onClick: () => { this.sort = 'downloads'; this.page = 0; this.doSearch(); } });
      if (!this.hits.length && !this.busy && !this.q) {
        ['原版风', '卡通', '16x', '写实'].forEach((t, i) => this.widgets.push({ x: 4 + i * 54, y: 66, w: 50, h: 15, label: t, onClick: () => { this.q = t; this.page = 0; this.doSearch(t); } }));
      }
      for (let i = 0; i < this.hits.length; i++) this.rowRects.push({ x: 4, y: 44 + i * 19, w: u.w - 8, h: 18, i });
      const h = this.hits[this.sel];
      this.widgets.push({ x: 4, y: u.h - 20, w: 16, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.doSearch(); } });
      this.widgets.push({ x: 22, y: u.h - 20, w: 16, h: 16, label: '›', enabled: this.hits.length === 8 && !this.busy, onClick: () => { this.page++; this.doSearch(); } });
      this.widgets.push({ x: 42, y: u.h - 20, w: 62, h: 16, label: '简介', enabled: !!h, onClick: () => this.game.ui.open(new PackInfoScreen(this.game, this, h)) });
      this.widgets.push({ x: 108, y: u.h - 20, w: 86, h: 16, label: '版本与导入', gold: true, enabled: !!h && !this.busy, onClick: () => this.game.ui.open(new PackVersionsScreen(this.game, this, h)) });
      this.widgets.push({ x: 198, y: u.h - 20, w: 70, h: 16, label: '打开网页', enabled: !!h, onClick: () => h && h.slug && window.open('https://modrinth.com/resourcepack/' + h.slug, '_blank') });
      this.widgets.push({ x: 272, y: u.h - 20, w: 60, h: 16, label: '从文件', onClick: () => this.pickFile() });
      this.widgets.push({ x: 336, y: u.h - 20, w: 60, h: 16, label: '返回', onClick: () => this.back() });
    } else {
      for (let i = 0; i < Math.min(this.installed.length, 7); i++) this.rowRects.push({ x: 4, y: 44 + i * 19, w: u.w - 8, h: 18, i });
      const p = this.installed[this.isel];
      this.widgets.push({ x: 4, y: u.h - 20, w: 62, h: 16, label: () => (p && p.enabled ? '停用' : '启用'), gold: !!p && !p.enabled, enabled: !!p, onClick: () => this.toggle(p) });
      this.widgets.push({ x: 70, y: u.h - 20, w: 52, h: 16, label: '删除', enabled: !!p, onClick: () => this.remove(p) });
      this.widgets.push({ x: 126, y: u.h - 20, w: 70, h: 16, label: '从文件导入', onClick: () => this.pickFile() });
      this.widgets.push({ x: 200, y: u.h - 20, w: 62, h: 16, label: '重启游戏', enabled: !!p, onClick: () => { if (confirm('重新加载页面，让材质包完整生效？')) location.reload(); } });
      this.widgets.push({ x: 266, y: u.h - 20, w: 60, h: 16, label: '返回', onClick: () => this.back() });
    }
  }
  async toggle(p) {
    if (!p) return;
    p.enabled = !p.enabled; p.changed = Date.now();
    await RPack.put(p);
    await this.refreshInstalled();
    this.busy = '正在应用…'; this.layout();
    try { const r = await RPack.applyLive(true); this.note = r.packs ? '已应用 ' + r.packs + ' 个包（' + r.replaced + ' 张贴图）' : '材质包已全部停用，恢复原版贴图'; }
    catch (e) { this.note = '应用失败：' + (e.message || e) + '（重启游戏后生效）'; }
    this.busy = ''; this.layout();
    this.game.ui.message(this.note, '#55FF55');
  }
  async remove(p) {
    if (!p) return;
    await RPack.del(p.id); this.isel = -1; await this.refreshInstalled();
    try { await RPack.applyLive(true); } catch (e) { }
    this.note = '已删除材质包'; this.layout();
  }
  pickFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.style.display = 'none';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; this.importFile(f); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  }
  async importFile(file) {
    this.busy = '正在读取…'; this.note = ''; this.layout();
    try {
      if (file.size > RPack.MAX) throw new Error('文件太大（上限 60MB）');
      const files = await RPack.unzipTextures(await file.arrayBuffer());
      if (!files.length) throw new Error('里面没有能识别的方块/物品贴图');
      const rec = { id: 'local_' + Date.now(), title: file.name.replace(/\.zip$/i, ''), slug: '', desc: '本地导入', icon: '', author: '', size: file.size, zip: file, enabled: true, changed: Date.now(), count: files.length, game: [] };
      await RPack.put(rec);
      const r = await RPack.applyLive(true);
      this.note = '已导入「' + rec.title + '」（识别 ' + files.length + ' 张，应用 ' + r.replaced + ' 张）';
      this.busy = ''; await this.refreshInstalled(); this.tab = 'installed'; this.isel = 0; this.layout();
      this.game.ui.message(this.note, '#55FF55');
    } catch (e) { this.busy = ''; this.note = '导入失败：' + (e.message || e); this.layout(); }
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  key(ui, ev) { if (ev.key === 'Escape') { this.back(); return true; } return false; }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    if (this.tab === 'search' && this.searchBox && ui.hit(this.searchBox, mx, my) && !this.busy) {
      Sound.click();
      const b = this.searchBox;
      ui.showInput(b.x + 3, b.y + 3, b.w - 6, b.h - 4, this.q, () => { ui.hideInput(); this.page = 0; this.doSearch(this.q); },
        { onInput: (v) => { this.q = v; }, onEsc: () => { ui.hideInput(); this.doSearch(this.q); }, max: 40 });
      return;
    }
    for (const r of this.rowRects || []) {
      if (mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h) {
        Sound.click();
        if (this.tab === 'search') this.sel = r.i; else this.isel = r.i;
        this.layout(); return;
      }
    }
    super.mouseDown(ui, mx, my, button);
  }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h;
    if (this.tab === 'search') {
      const b = this.searchBox || (this.searchBox = { x: 4, y: 23, w: w - 92, h: 15 });
      c.fillStyle = '#000'; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, b.w, 1); c.fillRect(b.x, b.y + b.h - 1, b.w, 1);
      c.fillRect(b.x, b.y, 1, b.h); c.fillRect(b.x + b.w - 1, b.y, 1, b.h);
      const editing = document.activeElement === ui.input;
      if (!editing) {
        if (this.q) Font.draw(c, this.q, b.x + 4, b.y + 4, '#E0E0E0');
        else Font.draw(c, '搜材质包（回车搜索）', b.x + 4, b.y + 4, '#707070');
      }
      for (let i = 0; i < this.hits.length; i++) {
        const y = 44 + i * 19, it = this.hits[i];
        c.fillStyle = this.sel === i ? 'rgba(255,255,255,0.18)' : (i % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.24)');
        c.fillRect(4, y, w - 8, 18);
        this.icon(c, it, 6, y + 1, 16);
        Font.draw(c, fitText(it.title, 140), 26, y + 5, this.sel === i ? '#FFFF7F' : '#FFFFFF');
        const dn = it.downloads >= 1000000 ? (it.downloads / 1000000).toFixed(1) + 'M' : it.downloads >= 1000 ? (it.downloads / 1000).toFixed(0) + 'k' : String(it.downloads);
        const dt = '↓ ' + dn;
        Font.draw(c, dt, w - 8 - Font.width(dt), y + 5, '#7FB7FF');
      }
      if (!this.hits.length && !this.busy) {
        if (this.note) Font.center(c, this.note, w / 2, 82, '#FFAA55');
        else if (!this.q) {
          Font.center(c, '输入关键词，回车或点右上「相关」搜索', w / 2, 44, '#A0A0A0');
          Font.center(c, '也可以点下面的常用词', w / 2, 56, '#808080');
        }
      }
      if (this.busy) Font.center(c, this.busy, w / 2, 90, '#FFFF55');
      const hh = this.hits[this.sel];
      if (hh) Font.draw(c, '选中：' + fitText(hh.title + ' · ' + hh.desc, 250), 4, h - 33, '#A0A0A0');
      if (this.installed.length) Font.draw(c, '已装 ' + this.installed.length, w - 46, 9, '#808080');
    } else {
      Font.center(c, this.installed.length ? '已安装 ' + this.installed.length + ' 个（存本机浏览器，换浏览器要重导）' : '还没有材质包：去「搜索」找，或点「从文件导入」', w / 2, 27, '#A0A0A0');
      for (let i = 0; i < this.installed.length && i < 7; i++) {
        const y = 44 + i * 19, p = this.installed[i];
        c.fillStyle = this.isel === i ? 'rgba(255,255,255,0.18)' : (i % 2 ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.24)');
        c.fillRect(4, y, w - 8, 18);
        this.icon(c, p, 6, y + 1, 16);
        Font.draw(c, fitText(p.title, 118), 26, y + 5, this.isel === i ? '#FFFF7F' : '#FFFFFF');
        Font.draw(c, p.enabled ? '已启用' : '已停用', 150, y + 5, p.enabled ? '#80FF80' : '#909090');
        if (p.version) Font.draw(c, fitText(p.version, 54), 190, y + 5, '#909090');
        const sz = (p.size ? (p.size / 1048576).toFixed(1) + 'MB' : '');
        Font.draw(c, sz, w - 8 - Font.width(sz), y + 5, '#7FB7FF');
      }
      if (this.note) Font.center(c, this.note, w / 2, 176, '#FFFF55');
      const p = this.installed[this.isel];
      if (p) Font.draw(c, '选中：' + fitText(p.title + '   ' + (p.desc || ''), 280), 4, h - 33, '#A0A0A0');
    }
  }
  icon(c, p, x, y, s) {
    if (!p.icon) { c.fillStyle = '#555'; c.fillRect(x, y, s, s); Font.center(c, '?', x + s / 2, y + s / 2 - 4, '#AAA'); return; }
    let im = this.icons[p.id];
    if (im === undefined) {
      im = this.icons[p.id] = null;
      const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { this.icons[p.id] = i; }; i.onerror = () => { }; i.src = p.icon;
    }
    if (im) { c.imageSmoothingEnabled = false; c.drawImage(im, x, y, s, s); c.imageSmoothingEnabled = true; }
    else { c.fillStyle = '#333'; c.fillRect(x, y, s, s); }
  }
}

// 简介：完整正文 + 翻译 + 打开 Modrinth
class PackInfoScreen extends MenuScreen {
  constructor(game, parent, pack) {
    super(game, '材质包简介');
    this.parent = parent; this.pack = pack; this.titleY = 9;
    this.full = null; this.err = ''; this.scroll = 0; this.zh = null; this.showZh = false; this.trBusy = false; this.busy = '正在取简介…';
    setTimeout(() => this.load(), 0);
  }
  onOpen() { this.load(); }
  async load() {
    try { this.full = await RPack.project(this.pack.slug); this.busy = ''; }
    catch (e) { this.busy = ''; this.err = e.message || '取简介失败'; this.full = { body: this.pack.desc, desc: this.pack.desc }; }
    this.layout();
  }
  text() { const f = this.full || {}; return (this.showZh && this.zh) ? this.zh : (f.body || f.desc || this.pack.desc || ''); }
  lines() { return rpWrap(this.text(), this.game.ui.w - 16); }
  layout() {
    const u = this.game.ui;
    this.widgets = [
      { x: 4, y: u.h - 20, w: 60, h: 16, label: () => this.trBusy ? '翻译中…' : (this.showZh ? '看原文' : '翻译'), gold: !this.showZh, enabled: !this.trBusy, onClick: () => this.toggleTr() },
      { x: 68, y: u.h - 20, w: 72, h: 16, label: '打开网页', enabled: !!this.pack.slug, onClick: () => window.open('https://modrinth.com/resourcepack/' + this.pack.slug, '_blank') },
      { x: 144, y: u.h - 20, w: 82, h: 16, label: '版本与导入', gold: true, onClick: () => this.game.ui.open(new PackVersionsScreen(this.game, this.parent, this.pack)) },
      { x: 230, y: u.h - 20, w: 60, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
    ];
    this.pages = Math.max(1, Math.ceil(this.lines().length / 14));
  }
  async toggleTr() {
    if (this.showZh) { this.showZh = false; this.layout(); return; }
    if (this.zh) { this.showZh = true; this.scroll = 0; this.layout(); return; }
    this.trBusy = true; this.layout();
    try {
      const src = (this.full && this.full.body) || this.pack.desc || '';
      this.zh = await Tr.toZh(src);
      this.showZh = true; this.scroll = 0;
    } catch (e) { this.game.ui.message('翻译失败：' + (e.message || e), '#FF5555'); }
    this.trBusy = false; this.layout();
  }
  wheel(ui, dy) { this.scroll = clamp(this.scroll + Math.sign(dy), 0, Math.max(0, this.pages - 1)); }
  key(ui, ev) { if (ev.key === 'Escape') { this.game.ui.open(this.parent); return true; } return false; }
  onEsc() { this.game.ui.open(this.parent); }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h, p = this.pack, f = this.full || {};
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(4, 20, w - 8, 36);
    if (p.icon) {
      let im = this._im;
      if (im === undefined) { im = this._im = null; const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { this._im = i; }; i.src = p.icon; }
      if (im) c.drawImage(im, 6, 22, 32, 32); else { c.fillStyle = '#333'; c.fillRect(6, 22, 32, 32); }
    }
    Font.draw(c, fitText(f.title || p.title, w - 60), 44, 24, '#FFFFFF');
    const dl = f.downloads || p.downloads || 0;
    Font.draw(c, fitText((p.author ? p.author + ' · ' : '') + '↓' + (dl >= 1000 ? (dl / 1000).toFixed(0) + 'k' : dl) + ' · ' + ((f.cats || p.cats || []).join('/')), w - 60), 44, 34, '#A0A0A0');
    Font.draw(c, fitText(p.desc || f.desc || '', w - 60), 44, 44, '#808080');
    const L = this.lines(), per = 14, start = this.scroll * per;
    let y = 60;
    for (let i = start; i < Math.min(L.length, start + per); i++) { Font.draw(c, L[i], 6, y, '#D0D0D0'); y += 9; }
    if (this.pages > 1) Font.draw(c, (this.scroll + 1) + '/' + this.pages + ' 滚轮翻页', w - 92, 20, '#808080');
    if (this.busy) Font.center(c, this.busy, w / 2, 62, '#FFFF55');
    if (this.err) Font.draw(c, this.err, 6, h - 29, '#FFAA55');
    if (this.showZh) Font.draw(c, '已翻译', 4, 9, '#80FF80');
  }
}

// 版本列表：选一个版本导入
class PackVersionsScreen extends MenuScreen {
  constructor(game, parent, pack) {
    super(game, '选择版本');
    this.parent = parent; this.pack = pack; this.titleY = 9;
    this.list = []; this.sel = 0; this.page = 0; this.busy = '正在取版本…'; this.note = '';
    setTimeout(() => this.load(), 0);
  }
  onOpen() { this.load(); }
  async load() {
    try { this.list = await RPack.versions(this.pack.slug); if (!this.list.length) this.note = '这个包没有 .zip 版本'; }
    catch (e) { this.note = e.message || '取版本失败'; }
    this.busy = ''; this.layout();
  }
  layout() {
    const u = this.game.ui;
    this.rowRects = [];
    for (let i = 0; i < Math.min(8, this.list.length - this.page * 8); i++) this.rowRects.push({ x: 4, y: 26 + i * 19, w: u.w - 8, h: 18, i: this.page * 8 + i });
    this.widgets = [
      { x: 4, y: u.h - 20, w: 16, h: 16, label: '‹', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
      { x: 22, y: u.h - 20, w: 16, h: 16, label: '›', enabled: (this.page + 1) * 8 < this.list.length, onClick: () => { this.page++; this.layout(); } },
      { x: 44, y: u.h - 20, w: 96, h: 16, label: () => this.busy ? '请稍候' : '导入所选版本', gold: true, enabled: !!this.list[this.sel] && !this.busy, onClick: () => this.install() },
      { x: 144, y: u.h - 20, w: 60, h: 16, label: '返回', onClick: () => this.game.ui.open(this.parent) },
    ];
  }
  async install() {
    const v = this.list[this.sel]; if (!v) return;
    this.busy = '正在下载…'; this.note = ''; this.layout();
    try {
      const rec = await RPack.installVersion(this.pack, v, (n) => { this.busy = '正在读取 ' + n + '…'; this.layout(); });
      this.busy = '正在应用…'; this.layout();
      const r = await RPack.applyLive(true);
      this.note = '已导入「' + rec.title + ' ' + rec.version + '」，应用 ' + r.replaced + ' 张贴图';
      this.game.ui.message(this.note, '#55FF55');
      this.busy = ''; this.layout();
    } catch (e) { this.busy = ''; this.note = '导入失败：' + (e.message || e); this.layout(); }
  }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    for (const r of this.rowRects || []) if (mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h) { Sound.click(); this.sel = r.i; this.layout(); return; }
    super.mouseDown(ui, mx, my, button);
  }
  key(ui, ev) { if (ev.key === 'Escape') { this.game.ui.open(this.parent); return true; } return false; }
  onEsc() { this.game.ui.open(this.parent); }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h;
    Font.center(c, fitText(this.pack.title + ' · ' + this.list.length + ' 个版本', 200), w / 2, 9, '#FFFFFF');
    for (let i = this.page * 8; i < Math.min(this.list.length, this.page * 8 + 8); i++) {
      const v = this.list[i], y = 26 + (i - this.page * 8) * 19;
      c.fillStyle = this.sel === i ? 'rgba(255,255,255,0.18)' : ((i & 1) ? 'rgba(0,0,0,0.16)' : 'rgba(0,0,0,0.24)');
      c.fillRect(4, y, w - 8, 18);
      Font.draw(c, fitText(v.name, 150), 8, y + 5, this.sel === i ? '#FFFF7F' : '#FFFFFF');
      Font.draw(c, fitText((v.game || []).slice(0, 3).join(' '), 86), 166, y + 5, '#7FB7FF');
      const right = v.date + (v.size ? ' ' + (v.size / 1048576).toFixed(1) + 'MB' : '');
      Font.draw(c, right, w - 8 - Font.width(right), y + 5, '#909090');
    }
    if (this.busy) Font.center(c, this.busy, w / 2, 60, '#FFFF55');
    if (this.note) Font.center(c, this.note, w / 2, h - 30, '#FFAA55');
    const v = this.list[this.sel];
    if (v) Font.draw(c, '选中：' + fitText(v.name + ' · 游戏 ' + (v.game || []).join('/'), 300), 4, h - 33, '#A0A0A0');
  }
}

// ---------------------------------------------------------------------------
// 翻译：谷歌免费接口，失败退回 MyMemory；结果缓存在本机
// ---------------------------------------------------------------------------
const Tr = {
  cache: null,
  load() { if (!this.cache) { try { this.cache = JSON.parse(localStorage.getItem('opusmc.tr.cache') || '{}') || {}; } catch (e) { this.cache = {}; } } return this.cache; },
  save() { try { const k = Object.keys(this.cache); if (k.length > 120) for (const x of k.slice(0, k.length - 120)) delete this.cache[x]; localStorage.setItem('opusmc.tr.cache', JSON.stringify(this.cache)); } catch (e) { } },
  async toZh(s) {
    s = String(s || '').trim();
    if (!s) return '';
    const c = this.load();
    const key = s.slice(0, 240);
    if (c[key]) return c[key];
    const q = encodeURIComponent(s.slice(0, 1500));
    // 依次尝试：本站 PHP 代理 → 谷歌 → 公共 CORS 代理 → MyMemory（国内可直连，按天配额）
    const tries = [
      async () => {
        const r = await fetch('api/translate.php?q=' + q, { cache: 'no-store' });
        if (!r.ok) throw 0;
        const j = await r.json();
        if (j && j.text) return j.text;
        throw 0;
      },
      async () => {
        const r = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' + q);
        if (!r.ok) throw 0;
        const j = await r.json();
        const out = (j[0] || []).map((x) => x[0]).filter(Boolean).join('');
        if (out) return out;
        throw 0;
      },
      async () => {
        const r = await fetch('https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=zh-CN&dt=t&q=' + s.slice(0, 1500)));
        if (!r.ok) throw 0;
        const j = await r.json();
        const out = (j[0] || []).map((x) => x[0]).filter(Boolean).join('');
        if (out) return out;
        throw 0;
      },
      async () => {
        const r = await fetch('https://api.mymemory.translated.net/get?q=' + q + '&langpair=en%7Czh-CN');
        if (!r.ok) throw 0;
        const j = await r.json();
        const out = j && j.responseData && j.responseData.translatedText;
        if (out && !/MYMEMORY WARNING|QUERY LENGTH LIMIT/i.test(out)) return out;
        throw 0;
      },
    ];
    for (const f of tries) {
      try {
        const out = await Promise.race([f(), new Promise((_, rej) => setTimeout(() => rej(0), 9000))]);
        if (out) { c[key] = out; this.save(); return out; }
      } catch (e) { }
    }
    throw new Error('翻译服务暂时连不上，稍后再试');
  },
};
