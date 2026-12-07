'use strict';
// ---------------------------------------------------------------------------
// 材质包（资源包）：搜索 → 导入 → 启用，像启动器的资源包下载页
// 包存在浏览器 IndexedDB 里，启用后下次启动把里面的方块/物品贴图替换进图集
// ---------------------------------------------------------------------------
const RPack = {
  DB: 'opusmc-packs', STORE: 'packs', _db: null, _cache: null, MAX: 60 * 1024 * 1024,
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
      q.onsuccess = () => { this._cache = null; res(rec); }; q.onerror = () => rej(q.error);
    });
  },
  async del(id) {
    const d = await this.db();
    return new Promise((res, rej) => {
      const q = d.transaction(this.STORE, 'readwrite').objectStore(this.STORE).delete(id);
      q.onsuccess = () => { this._cache = null; res(true); }; q.onerror = () => rej(q.error);
    });
  },
  async setEnabled(id, on) {
    const p = await this.get(id); if (!p) return;
    p.enabled = !!on; p.changed = Date.now();
    await this.put(p);
    return p;
  },
  // ---- Modrinth 搜索：只搜 resourcepack 类型 ----
  async search(q, opts) {
    opts = opts || {};
    const limit = opts.limit || 10, offset = opts.offset || 0;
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
      cats: (h.display_categories || h.categories || []).slice(0, 3), author: h.author || '',
    }));
  },
  async versions(slug) {
    const r = await fetch('https://api.modrinth.com/v2/project/' + encodeURIComponent(slug) + '/version', { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('取版本失败（' + r.status + '）');
    const j = await r.json();
    const out = [];
    for (const v of (j || [])) {
      const f = (v.files || []).find((x) => /\.zip$/i.test(x.filename || '') && (x.primary || (x.url || '').indexOf('.zip') >= 0));
      if (f) out.push({ name: v.name || v.version_number, url: f.url, size: f.size, file: f.filename, date: v.date_published });
      if (out.length >= 4) break;
    }
    return out;
  },
  async download(slug, name) {
    const vs = await this.versions(slug);
    if (!vs.length) throw new Error('这个材质包没有可下载的 .zip');
    const v = vs[0];
    const r = await fetch(v.url);
    if (!r.ok) throw new Error('下载失败（' + r.status + '）');
    const blob = await r.blob();
    if (blob.size > this.MAX) throw new Error('包太大（' + (blob.size / 1048576).toFixed(1) + 'MB，上限 60MB）');
    return { blob, version: v.name, file: v.file };
  },
  // ---- zip：只取贴图（方块 / 物品 / 实体），其余条目跳过 ----
  async unzipTextures(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('不是有效的 zip');
    let n = dv.getUint16(eocd + 10, true), off = dv.getUint32(eocd + 16, true);
    const files = [];
    const dec = new TextDecoder();
    for (let i = 0; i < n && off + 46 <= u8.length; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true);
      const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true), name = dec.decode(u8.subarray(off + 46, off + 46 + nlen)).replace(/\\/g, '/');
      off += 46 + nlen + elen + clen;
      if (!/\.png$/i.test(name)) continue;
      if (!/assets\/minecraft\/textures\/(block|item)\//.test(name)) continue;
      if (dv.getUint32(off - clen - elen - nlen - 46 + 24, true) > 8 * 1024 * 1024) continue;
      const lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true), start = lho + 30 + lnlen + lelen;
      const raw = u8.subarray(start, start + csize);
      let data = raw;
      if (method === 8) {
        if (typeof DecompressionStream === 'undefined') continue;
        try {
          data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
        } catch (e) { continue; }
      } else if (method !== 0) continue;
      files.push({ path: name, blob: new Blob([data], { type: 'image/png' }) });
    }
    return files;
  },
  // ---- 把材质包贴图压进图集：方块贴图按名字（stone / grass_block_top…），物品以 i_ 开头 ----
  async applyToStrip(stripURL, packs) {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('图集读取失败')); i.src = stripURL; });
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d'); cx.imageSmoothingEnabled = false; cx.drawImage(img, 0, 0);
    const cols = (window.ASSETS && ASSETS.cols) || 1, tiles = (window.ASSETS && ASSETS.tiles) || {};
    let replaced = 0;
    for (const p of packs) {
      try {
        const files = await this.unzipTextures(await p.zip.arrayBuffer());
        for (const f of files) {
          const m = f.path.match(/assets\/minecraft\/textures\/(block|item)\/(.+)\.png$/i);
          if (!m) continue;
          const base = m[2], name = m[1] === 'item' ? 'i_' + base : base, k = tiles[name];
          if (k === undefined) continue;
          const im = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = URL.createObjectURL(f.blob); });
          if (!im) continue;
          cx.drawImage(im, 0, 0, im.width, im.height, (k % cols) * 16, Math.floor(k / cols) * 16, 16, 16);
          URL.revokeObjectURL(im.src); replaced++;
        }
      } catch (e) { console.warn('材质包读取失败', p.title, e); }
    }
    // 清掉没盖到的边（图集本身就是 16 的倍数，这里只是防御）
    return replaced ? { url: cv.toDataURL('image/png'), replaced } : null;
  },
  async boot() {
    try {
      const list = (await this.all()).filter((p) => p.enabled);
      if (!list.length) return;
      const r = await this.applyToStrip(window.ASSETS.strip, list);
      if (r) { window.ASSETS.strip = r.url; window.__RPACK_N = r.replaced; console.log('[材质包] 已应用 ' + list.length + ' 个，替换 ' + r.replaced + ' 张贴图'); }
    } catch (e) { console.warn('[材质包] 启动应用失败', e); }
  },
};

// ---------------------------------------------------------------------------
// 界面：搜索 / 已安装
// ---------------------------------------------------------------------------
class PacksScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '材质包');
    this.parent = parent; this.titleY = 9;
    this.tab = 'search'; this.q = ''; this.sort = 'relevance'; this.hits = []; this.page = 0;
    this.installed = []; this.sel = -1; this.busy = ''; this.note = ''; this.icons = {};
  }
  async init() {
    if (this.tab === 'search' && !this.hits.length && !this.q && !this.busy) this.doSearch('').catch(() => { });
    this.refreshInstalled().catch(() => { });
  }
  onOpen() { this.init(); }
  async refreshInstalled() { this.installed = await RPack.all(); this.installed.sort((a, b) => (b.changed || 0) - (a.changed || 0)); this.layout(); }
  async doSearch(q) {
    this.q = q == null ? this.q : q; this.busy = '搜索中…'; this.note = ''; this.sel = -1; this.layout();
    try {
      this.hits = await RPack.search(this.q, { sort: this.sort, limit: 7, offset: this.page * 7 });
      if (!this.hits.length) this.note = '没搜到材质包，换个关键词试试';
    } catch (e) { this.note = e.message || '搜索失败'; }
    this.busy = ''; this.layout();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    this.widgets = [];
    const tabs = [
      { x: 6, y: 6, w: 54, h: 15, label: '搜索', gold: this.tab === 'search', onClick: () => { this.tab = 'search'; this.sel = -1; this.layout(); } },
      { x: 64, y: 6, w: 54, h: 15, label: '已安装', gold: this.tab === 'installed', onClick: () => { this.tab = 'installed'; this.sel = -1; this.refreshInstalled(); this.layout(); } },
    ];
    this.widgets.push(...tabs);
    if (this.tab === 'search') {
      this.searchBox = { x: 6, y: 24, w: u.w - 96, h: 15 };
      this.widgets.push({ x: u.w - 94, y: 24, w: 40, h: 15, label: '相关', gold: this.sort === 'relevance', onClick: () => { this.sort = 'relevance'; this.page = 0; this.doSearch(); } });
      this.widgets.push({ x: u.w - 51, y: 24, w: 47, h: 15, label: '下载量', gold: this.sort === 'downloads', onClick: () => { this.sort = 'downloads'; this.page = 0; this.doSearch(); } });
      this.rowRects = [];
      for (let i = 0; i < this.hits.length; i++) this.rowRects.push({ x: 6, y: 44 + i * 19, w: u.w - 12, h: 18, i });
      const h = this.hits[this.sel];
      this.widgets.push({ x: 4, y: u.h - 21, w: 16, h: 16, label: '‹', enabled: this.page > 0 && !this.busy, onClick: () => { this.page--; this.doSearch(); } });
      this.widgets.push({ x: 22, y: u.h - 21, w: 16, h: 16, label: '›', enabled: this.hits.length === 7 && !this.busy, onClick: () => { this.page++; this.doSearch(); } });
      this.widgets.push({ x: 42, y: u.h - 21, w: 86, h: 16, label: () => this.busy ? '请稍候' : '导入所选', gold: true, enabled: !!h && !this.busy, onClick: () => this.doImport(h) });
      this.widgets.push({ x: 132, y: u.h - 21, w: 80, h: 16, label: '从文件导入', enabled: !this.busy, onClick: () => this.pickFile() });
      this.widgets.push({ x: 216, y: u.h - 21, w: 80, h: 16, label: '返回', onClick: () => this.back() });
    } else {
      this.rowRects = [];
      for (let i = 0; i < Math.min(this.installed.length, 7); i++) this.rowRects.push({ x: 6, y: 44 + i * 19, w: u.w - 12, h: 18, i });
      const p = this.installed[this.sel];
      this.widgets.push({ x: 4, y: u.h - 21, w: 68, h: 16, label: () => (p && p.enabled ? '停用' : '启用'), gold: !!p && !p.enabled, enabled: !!p, onClick: () => this.toggle(p) });
      this.widgets.push({ x: 76, y: u.h - 21, w: 68, h: 16, label: '删除', enabled: !!p, onClick: () => this.remove(p) });
      this.widgets.push({ x: 152, y: u.h - 21, w: 76, h: 16, label: '从文件导入', enabled: !this.busy, onClick: () => this.pickFile() });
      this.widgets.push({ x: 232, y: u.h - 21, w: 84, h: 16, label: '返回', onClick: () => this.back() });
    }
  }
  async toggle(p) {
    if (!p) return;
    await RPack.setEnabled(p.id, !p.enabled);
    await this.refreshInstalled();
    this.note = p.enabled ? '已停用，下次启动恢复原版贴图' : '已启用，重新打开游戏后生效（和启动器一样）';
    this.game.ui.message(this.note, '#FFFF55');
    this.layout();
  }
  async remove(p) {
    if (!p) return;
    await RPack.del(p.id); this.sel = -1; await this.refreshInstalled();
    this.note = '已删除材质包'; this.layout();
  }
  async doImport(h) {
    if (!h) return;
    this.busy = '正在下载…'; this.note = ''; this.layout();
    try {
      const d = await RPack.download(h.slug);
      const rec = { id: h.id, title: h.title, slug: h.slug, desc: h.desc, icon: h.icon, downloads: h.downloads, cats: h.cats, author: h.author, version: d.version, file: d.file, size: d.blob.size, zip: d.blob, enabled: true, changed: Date.now() };
      await RPack.put(rec);
      this.note = '已导入「' + h.title + '」，重新打开游戏后生效';
      this.game.ui.message(this.note, '#55FF55');
      this.busy = ''; await this.refreshInstalled(); this.tab = 'installed'; this.sel = 0; this.layout();
    } catch (e) {
      this.busy = ''; this.note = '导入失败：' + (e.message || e); this.layout();
    }
  }
  pickFile() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.style.display = 'none';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (!f) return; this.doImportFile(f); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  }
  async doImportFile(file) {
    this.busy = '正在读取…'; this.layout();
    try {
      if (file.size > RPack.MAX) throw new Error('文件太大（上限 60MB）');
      const files = await RPack.unzipTextures(await file.arrayBuffer());
      if (!files.length) throw new Error('里面没有方块/物品贴图（assets/minecraft/textures/block、item）');
      const rec = { id: 'local_' + Date.now(), title: file.name.replace(/\.zip$/i, ''), slug: '', desc: '本地导入', icon: '', size: file.size, zip: file, enabled: true, changed: Date.now(), count: files.length };
      await RPack.put(rec); this.note = '已导入「' + rec.title + '」（' + files.length + ' 张贴图），重新打开游戏后生效';
      this.game.ui.message(this.note, '#55FF55');
      this.busy = ''; await this.refreshInstalled(); this.tab = 'installed'; this.sel = 0; this.layout();
    } catch (e) { this.busy = ''; this.note = '导入失败：' + (e.message || e); this.layout(); }
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  key(ui, ev) { if (ev.key === 'Escape') { this.back(); return true; } return false; }
  clickSearch() {
    const u = this.game.ui, b = this.searchBox;
    u.showInput(b.x + 3, b.y + 3, b.w - 6, b.h - 4, this.q, () => { u.hideInput(); this.page = 0; this.doSearch(this.q); },
      { onInput: (v) => { this.q = v; }, onEsc: () => { u.hideInput(); this.doSearch(this.q); }, max: 40 });
  }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    if (this.tab === 'search' && ui.hit(this.searchBox, mx, my) && !this.busy) { Sound.click(); this.clickSearch(); return; }
    for (const r of this.rowRects || []) {
      if (mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h) { Sound.click(); this.sel = r.i; this.layout(); return; }
    }
    super.mouseDown(ui, mx, my, button);
  }
  searchBoxInv(ui, mx, my) { return this.searchBox ? ui.hit(this.searchBox, mx, my) : false; }
  drawExtra(ui) {
    const c = ui.ctx, w = ui.w, h = ui.h, hov = ui.mouse.x, hovy = ui.mouse.y;
    if (this.tab === 'search') {
      if (!this.searchBox) this.searchBox = { x: 6, y: 24, w: w - 96, h: 15 };
      const b = this.searchBox;
      c.fillStyle = '#000'; c.fillRect(b.x, b.y, b.w, b.h);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, b.w, 1); c.fillRect(b.x, b.y + b.h - 1, b.w, 1);
      c.fillStyle = '#A0A0A0'; c.fillRect(b.x, b.y, 1, b.h); c.fillRect(b.x + b.w - 1, b.y, 1, b.h);
      if (!this.q || this.busy) {
        const ph = this.busy ? this.busy : '搜索材质包（例如 原版风、16x、卡通）';
        if (document.activeElement !== ui.input) Font.draw(c, ph, b.x + 4, b.y + 4, '#707070');
      } else if (document.activeElement !== ui.input) Font.draw(c, this.q, b.x + 4, b.y + 4, '#E0E0E0');
    }
    for (let i = 0; i < this.hits.length; i++) {
      if (this.tab !== 'search') break;
      const y = 44 + i * 19, it = this.hits[i];
      c.fillStyle = this.sel === i ? 'rgba(255,255,255,0.18)' : (i % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.26)');
      c.fillRect(6, y, w - 12, 18);
      this.icon(c, it, 8, y + 1, 16);
      Font.draw(c, fitText(it.title, 146), 28, y + 5, this.sel === i ? '#FFFF7F' : '#FFFFFF');
      const dn = it.downloads >= 1000000 ? (it.downloads / 1000000).toFixed(1) + 'M' : it.downloads >= 1000 ? (it.downloads / 1000).toFixed(0) + 'k' : String(it.downloads);
      const dt = '↓ ' + dn; Font.draw(c, dt, w - 10 - Font.width(dt), y + 5, '#7FB7FF');
    }
    if (this.tab === 'search' && !this.hits.length && !this.busy && this.note) Font.center(c, this.note, w / 2, 90, '#FFAA55');
    if (this.busy) Font.center(c, this.busy, w / 2, 176, '#FFFF55');
    if (this.note && this.tab === 'search') Font.center(c, this.note, w / 2, 176, '#FFAA55');
    const hh = this.hits[this.sel];
    if (this.tab === 'search' && hh) {
      Font.draw(c, '选中：' + fitText(hh.title, 120) + ' · ' + fitText(hh.desc, 150), 8, h - 35, '#A0A0A0');
    }
    if (this.tab === 'installed') {
      Font.center(c, this.installed.length ? '已安装 ' + this.installed.length + ' 个材质包（存本机浏览器里）' : '还没有材质包，去「搜索」里找一个，或者从文件导入', w / 2, 26, '#A0A0A0');
      for (let i = 0; i < this.installed.length && i < 6; i++) {
        const y = 44 + i * 19, p = this.installed[i];
        c.fillStyle = this.sel === i ? 'rgba(255,255,255,0.18)' : (i % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(0,0,0,0.26)');
        c.fillRect(6, y, w - 12, 18);
        this.icon(c, p, 8, y + 1, 16);
        Font.draw(c, fitText(p.title, 124), 28, y + 5, this.sel === i ? '#FFFF7F' : '#FFFFFF');
        Font.draw(c, p.enabled ? '已启用' : '已停用', w - 96, y + 5, p.enabled ? '#80FF80' : '#909090');
        const sz = p.size ? (p.size / 1048576).toFixed(1) + 'MB' : ''; Font.draw(c, sz, w - 10 - Font.width(sz), y + 5, '#7FB7FF');
      }
      if (this.note) Font.center(c, this.note, w / 2, 174, '#FFFF55');
      const p = this.installed[this.sel];
      if (p) Font.draw(c, '选中：' + fitText(p.title + '   ' + (p.desc || ''), 280), 8, h - 35, '#A0A0A0');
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
