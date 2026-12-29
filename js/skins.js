'use strict';
// ---------------------------------------------------------------------------
// Skins (game/ACCOUNT_PLAN.md「皮肤系统」): preset skins (skins_data.js, loaded when needed) and a premium player's
// skin looked up by name (the room service asks Mojang: skin and arm model, never their cape). Classic (4 px) or slim
// (3 px) arms, the second layer, old 64 x 32 skins turned into 64 x 64 like vanilla; the first-person arm uses the
// skin too. In a room the web players tell each other what they wear (a 'look' message the room service passes on).
// Presets are free; a premium player's skin needs 三连 (Account.has('skin')); keeping a choice needs an account.
// ---------------------------------------------------------------------------
const Skins = (() => {
  const canv = new Map();   // id -> 64 x 64 canvas
  const loading = new Map();
  let presetsP = null;
  // ---- 本地导入的自定义皮肤（存 localStorage，不依赖上游）----
  const CUSTOM_KEY = 'mcjs-custom-skins';
  function customList() { try { return JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]'); } catch (e) { return []; } }
  function saveCustomList(l) { try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(l)); } catch (e) { } }
  function skinDimsOk(w, h) { return w >= 32 && h >= 16 && w % 2 === 0 && h % 2 === 0 && (w === h || w === h * 2); }
  const MAX_SYNC_CUSTOMS = 24, MAX_SYNC_CHARS = 700000;
  function cleanName(v, fallback) {
    return String(v || '').replace(/[\\/:*?"<>|\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20) || fallback;
  }
  // 把账号云端保存的自定义皮肤并回本机列表：换设备登录后，皮肤库里所有已保存的皮肤都能选。
  function absorbAccount() {
    try { if (typeof Capes !== 'undefined' && Capes.absorbAccount) Capes.absorbAccount(); } catch (e) { }
    const s = typeof Account !== 'undefined' && Account.data && Account.data.skin;
    if (!s || typeof s !== 'object') return false;
    const list = customList();
    let changed = false;
    const put = (raw) => {
      if (!raw || typeof raw !== 'object') return;
      const id = String(raw.id || '').replace(/^u:/, '');
      if (!/^[a-z0-9_]{1,40}$/.test(id) || !isPng(raw.png)) return;
      const name = cleanName(raw.name, '云端皮肤 ' + (list.length + 1));
      const slim = !!raw.slim;
      const old = list.find((q) => q && q.id === id);
      const cape = typeof raw.cape === 'string' && raw.cape ? raw.cape : (old && old.cape) || null;
      if (!old) { list.push({ id, name, png: raw.png, slim, ...(cape ? { cape } : {}) }); changed = true; }
      else {
        if (old.png !== raw.png) { old.png = raw.png; canv.delete('u:' + id); loading.delete('u:' + id); safeCache.delete('u:' + id); changed = true; }
        if (raw.name && old.name !== name) { old.name = name; changed = true; }
        if (cape && old.cape !== cape) { old.cape = cape; changed = true; }
        if (raw.slim !== undefined && !!old.slim !== slim) { old.slim = slim; changed = true; }
      }
    };
    // 旧版账号只在 skin 里带当前选中那一张 PNG；新版还带整个 customs 列表
    if (Array.isArray(s.customs)) for (const c of s.customs) put(c);
    if (s.skin && typeof s.skin === 'string' && s.skin.startsWith('u:') && isPng(s.png)) {
      put({ id: s.skin.slice(2), name: s.pngName || '已保存的自定义皮肤', png: s.png, slim: !!s.slim });
    }
    if (changed) saveCustomList(list);
    return changed;
  }
  // 保存账号外观时附上整个自定义皮肤库（选中皮肤排在最前；控制总大小，避免超过服务器请求限制）
  function accountLook(look) {
    const out = Object.assign({}, look);
    const local = customList().filter((q) => q && typeof q.id === 'string' && /^[a-z0-9_]{1,40}$/.test(q.id) && isPng(q.png));
    const a = (typeof Account !== 'undefined' && Account.data && Account.data.skin) || null;
    let selected = null;
    if (out.skin && out.skin.startsWith('u:')) {
      selected = local.find((q) => 'u:' + q.id === out.skin) || null;
      if (!selected && a && a.skin === out.skin && isPng(a.png)) selected = { id: out.skin.slice(2), name: a.pngName || '已保存的自定义皮肤', png: a.png, slim: !!out.slim };
      if (selected) out.png = selected.png;
    }
    const seen = new Set(), arr = [];
    let total = 0;
    const add = (q) => {
      if (!q || seen.has(q.id) || arr.length >= MAX_SYNC_CUSTOMS) return;
      if (total + q.png.length > MAX_SYNC_CHARS) return;
      seen.add(q.id); total += q.png.length;
      const item = { id: q.id, name: cleanName(q.name, '自定义皮肤'), png: q.png, slim: !!q.slim };
      if (typeof q.cape === 'string' && q.cape) item.cape = q.cape;
      arr.push(item);
    };
    if (selected) add(selected);
    for (const q of local) add(q);
    if (arr.length) out.customs = arr; else delete out.customs;
    // 自定义披风（选中项带一份 PNG，另附整个自定义披风库），换设备登录后同样能恢复
    if (typeof Capes !== 'undefined') {
      try {
        if (out.cape && String(out.cape).startsWith('c:') && Capes.customPng) {
          const cp = Capes.customPng(out.cape), ci = Capes.customInfo(out.cape);
          if (cp && isPng(cp)) { out.capePng = cp; if (ci) out.capeName = ci.name; }
        }
        const cc = Capes.accountList ? Capes.accountList() : [];
        if (cc.length) out.capeCustoms = cc; else delete out.capeCustoms;
      } catch (e) { }
    }
    return out;
  }
  function importCustom(img, slim, name, cape) {
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    if (!skinDimsOk(sw, sh)) throw new Error('不是标准皮肤展开图（支持 64×64、64×32 或对应高清尺寸）');
    const cv = normalize(img);
    const png = cv.toDataURL('image/png');
    const list = customList();
    const old = list.find((q) => q && q.png === png && !!q.slim === !!slim);
    const cp = typeof cape === 'string' && cape ? cape : null;
    if (old) {
      if (cp && old.cape !== cp) { old.cape = cp; saveCustomList(list); }
      cv.slim = !!slim; canv.set('u:' + old.id, cv);
      rememberSafe('u:' + old.id, old.png, cv);
      return 'u:' + old.id;
    }
    let id = 'custom_' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    while (list.some((q) => q && q.id === id)) id += Math.floor(Math.random() * 10);
    const nm = String(name || '').replace(/[\\/:*?"<>|\r\n]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 20) || ('自定义 ' + (list.length + 1));
    list.push({ id, name: nm, png, slim: !!slim, ...(cp ? { cape: cp } : {}) });
    saveCustomList(list);
    cv.slim = !!slim;
    canv.set('u:' + id, cv);
    rememberSafe('u:' + id, png, cv);
    return 'u:' + id;
  }
  function removeCustom(id) {
    const key = id.startsWith('u:') ? id.slice(2) : id;
    saveCustomList(customList().filter((q) => q.id !== key));
    canv.delete('u:' + key);
    safeCache.delete('u:' + key);
  }
  // ---- 联机时对方发来的皮肤：只放在内存里，不写进本地皮肤列表 ----
  // (自定义皮肤原先只有一个本机编号 u:..., 对方没有同一份文件，只能画成史蒂夫；发送时改成 r:... 并带上 PNG)
  const remote = new Map();   // 'r:...' -> { png, slim }
  const REMOTE_KEY = 'mcjs-remote-skins';
  let remoteSaveTO = 0;
  const MAX_PNG = 700000;
  // 联机皮肤协议跟 B 站官方 TinyMC 对齐：自定义皮肤编号只能是 u:<4-16 位小写字母数字>，图不超过 96KB
  const WIRE_PNG = 96 * 1024;
  const isPng = (v) => typeof v === 'string' && v.length <= MAX_PNG && /^data:image\/png;base64,/.test(v);
  const isWireId = (v) => /^(u|r):[a-z0-9]{4,16}$/.test(v || '');
  const isWirePng = (v) => typeof v === 'string' && v.length <= WIRE_PNG && /^data:image\//.test(v);
  // 联机收到的自定义皮肤做一个很小的本机缓存（最多 8 张、300KB），重连/刷新后不用再等对方重发和解码
  function loadRemoteCache() {
    try {
      const a = JSON.parse(localStorage.getItem(REMOTE_KEY) || '[]');
      if (!Array.isArray(a)) return;
      for (const it of a) if (it && typeof it.id === 'string' && /^(u|r):[a-z0-9]{4,16}$/.test(it.id) && isPng(it.png)) remote.set(it.id, { png: it.png, slim: !!it.slim });
    } catch (e) { }
  }
  function saveRemoteCache() {
    if (remoteSaveTO) return;
    remoteSaveTO = setTimeout(() => {
      remoteSaveTO = 0;
      try {
        const list = [], all = [...remote.entries()];
        let total = 0;
        for (let i = all.length - 1; i >= 0 && list.length < 8; i--) {
          const [id, v] = all[i]; if (!v || !isPng(v.png) || total + v.png.length > 300000) continue;
          list.push({ id, png: v.png, slim: !!v.slim }); total += v.png.length;
        }
        if (list.length) localStorage.setItem(REMOTE_KEY, JSON.stringify(list));
      } catch (e) { }
    }, 150);
  }
  // The PNG of a custom skin: the local list first; if this browser has no list (another device /
  // cleared site data), the copy saved with the account still lets the player look right.
  function customSkin(id) {
    if (!id || !id.startsWith('u:')) return null;
    const key = id.slice(2), c = customList().find((q) => q.id === key);
    if (c && isPng(c.png)) return c;
    const a = (typeof Account !== 'undefined' && Account.data && Account.data.skin) || null;
    if (a && a.skin === id && isPng(a.png)) return { png: a.png, slim: !!a.slim };
    return null;
  }
  // 和官方 TinyMC 的 hashOf 完全一致：同一张 PNG 在两个网站得到同一个 u: 编号
  function hashSkin(png) {
    let h = 0x811c9dc5;
    for (let i = 0; i < png.length; i += 4) {
      h ^= png.charCodeAt(i) | ((png.charCodeAt(i + 1) || 0) << 8) | ((png.charCodeAt(i + 2) || 0) << 16);
      h = h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24)) >>> 0;
    }
    return 'u:' + (h >>> 0).toString(36).padStart(7, '0').slice(-7);
  }
  function presets() {
    if (self.SKIN_PRESETS) return Promise.resolve(self.SKIN_PRESETS);
    if (!presetsP) presetsP = new Promise((res) => { const s = document.createElement('script'); s.src = 'js/skins_data.js'; s.onload = () => res(self.SKIN_PRESETS || []); s.onerror = () => res([]); document.head.appendChild(s); });
    return presetsP;
  }
  // an image -> a skin canvas. 64 x 64 skins stay 64 x 64; 64 x 32 legacy skins are expanded like vanilla
  // SkinTextureDownloader.processLegacySkin. 128 x 128 and 256 x 256 HD skins keep their original pixels (no
  // down-scaling: the player model has matching 128/256 UV sets, so HD detail stays sharp).
  function normalize(img) {
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const legacy = sh * 2 === sw && sw >= 64 && sw % 2 === 0;
    // square HD skins: keep 128 or 256 (larger ones scaled down to 256), other sizes go to 64
    const square = sw === sh && sw >= 128 && sw <= 512 && sw % 2 === 0;
    const hd = square ? (sw >= 256 ? 256 : 128) : 0;
    const size = hd || 64;
    const cv = document.createElement('canvas'); cv.width = size; cv.height = size;
    const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
    // 64 x 32 legacy images are laid out for a 64 x 32 canvas and expanded below; everything else fills its canvas
    const dw = legacy ? 64 : size, dh = legacy ? 32 : size; // 128/256 HD: fill the whole square (not squeezed into 64 wide)
    if (legacy) { cv.width = 64; cv.height = 64; }
    x.drawImage(img, 0, 0, sw, sh, 0, 0, dw, dh);
    if (legacy) {
      const copy = (sx, sy, dx, dy, w, h) => { const d = x.getImageData(sx, sy, w, h), o = x.createImageData(w, h); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) for (let k = 0; k < 4; k++) o.data[(j * w + i) * 4 + k] = d.data[(j * w + (w - 1 - i)) * 4 + k]; x.putImageData(o, sx + dx, sy + dy); };
      copy(4, 16, 16, 32, 4, 4); copy(8, 16, 16, 32, 4, 4); copy(0, 20, 24, 32, 4, 12); copy(4, 20, 16, 32, 4, 12); copy(8, 20, 8, 32, 4, 12); copy(12, 20, 16, 32, 4, 12);
      copy(44, 16, -8, 32, 4, 4); copy(48, 16, -8, 32, 4, 4); copy(40, 20, 0, 32, 4, 12); copy(44, 20, -8, 32, 4, 12); copy(48, 20, -16, 32, 4, 12); copy(52, 20, -8, 32, 4, 12);
    }
    if (hd) cv.hd = hd;
    // 保留皮肤原本的透明度：没画/透明的像素（例如缺了一条腿、只剩几十个像素的皮肤、镂空皮肤）
    // 保持透明，不再强行补成不透明（以前会把透明像素补成黑块，和 Java 版看到的不一样）。
    // 也不改动完全画满的第二层（帽子/外套）——它属于皮肤本身，要和 Java 版一样显示出来。
    return cv;
  }
  // ---- 给官方 TinyMC 的兼容版皮肤 ----
  // 官方 TinyMC 的 normalize() 会把基础层（头、身体、四肢）的透明像素强制补成不透明（alpha=255），
  // 镂空像素在它那边会变成黑块/色块；第二层（帽子、外套）的透明像素则保留。
  // 这里另做一份 64×64 的「官方 TinyMC 安全版」：基础层透明处用相邻像素/镜像对侧肢体补好颜色，
  // 外层的透明像素原样保留；原图仍留给 OpusMC 客户端（能显示真正的镂空）。
  const safeCache = new Map();   // id -> { src: 原图 dataURL, png: 安全版 dataURL }
  function tinySafeCanvas(src) {
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    const x = cv.getContext('2d', { willReadFrequently: true }); x.imageSmoothingEnabled = false;
    x.drawImage(src, 0, 0, src.width || 64, src.height || 64, 0, 0, 64, 64);
    const im = x.getImageData(0, 0, 64, 64), d = im.data;
    const I = (u, v) => (v * 64 + u) * 4, A = (u, v) => d[I(u, v) + 3];
    // 官方 TinyMC 认为整片第二层都不透明的是旧皮肤「糊上去的帽子」，会清掉；这里照做，保证两边画面一致
    let full = true;
    for (let v = 0; v < 16 && full; v++) for (let u = 32; u < 64; u++) if (A(u, v) < 128) { full = false; break; }
    if (full) for (let v = 0; v < 16; v++) for (let u = 32; u < 64; u++) d[I(u, v) + 3] = 0;
    // [x0, y0, x1, y1, 对侧肢体 x0, y0]；对侧用于整条腿/手臂都镂空时镜像补齐
    const rects = [
      [0, 0, 32, 16, -1, -1], [16, 16, 40, 32, -1, -1],
      [40, 16, 56, 32, 32, 48], [0, 16, 16, 32, 16, 48],
      [32, 48, 48, 64, 40, 16], [16, 48, 32, 64, 0, 16],
    ];
    let sumR = 0, sumG = 0, sumB = 0, sumN = 0;
    for (let v = 0; v < 64; v++) for (let u = 0; u < 64; u++) if (A(u, v) >= 128) {
      const k = I(u, v); sumR += d[k]; sumG += d[k + 1]; sumB += d[k + 2]; sumN++;
    }
    const avg = sumN ? [sumR / sumN, sumG / sumN, sumB / sumN] : [160, 120, 100];
    for (const R of rects) {
      const [x0, y0, x1, y1, mx, my] = R, w = x1 - x0, h = y1 - y0;
      let any = false;
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) if (A(u, v) >= 128) { any = true; break; }
      if (!any && mx >= 0) {
        // 整块都透明：把对侧肢体左右镜像抄过来（像原版 64×32 老皮肤扩展那样）
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const s = I(mx + (w - 1 - i), my + j), t = I(x0 + i, y0 + j);
          d[t] = d[s]; d[t + 1] = d[s + 1]; d[t + 2] = d[s + 2]; d[t + 3] = d[s + 3];
        }
      }
      // 把该区域内每个透明像素填成最近的实心像素颜色（多源 BFS）
      const dist = new Int16Array(w * h).fill(-1), q = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (A(x0 + i, y0 + j) >= 128) { dist[j * w + i] = 0; q.push(j * w + i); }
      if (!q.length) {
        for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
          const t = I(x0 + i, y0 + j); d[t] = avg[0]; d[t + 1] = avg[1]; d[t + 2] = avg[2]; d[t + 3] = 255;
        }
        continue;
      }
      for (let qi = 0; qi < q.length; qi++) {
        const cur = q[qi], ci = cur % w, cj = (cur - ci) / w;
        const nbs = [[ci - 1, cj], [ci + 1, cj], [ci, cj - 1], [ci, cj + 1]];
        for (const [ni, nj] of nbs) {
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const niKey = nj * w + ni; if (dist[niKey] >= 0) continue;
          dist[niKey] = dist[cur] + 1;
          const s = I(x0 + ci, y0 + cj), t = I(x0 + ni, y0 + nj);
          d[t] = d[s]; d[t + 1] = d[s + 1]; d[t + 2] = d[s + 2];
          q.push(niKey);
        }
      }
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) d[I(x0 + i, y0 + j) + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  }
  function rememberSafe(id, origPng, cv) {
    if (!id || !origPng) return null;
    const old = safeCache.get(id);
    if (old && old.src === origPng) return old.png;
    try {
      const c = cv || canv.get(id);
      if (!c) return null;
      const png = tinySafeCanvas(c);
      safeCache.set(id, { src: origPng, png });
      return png;
    } catch (e) { return null; }
  }
  function safePngOf(id, origPng) {
    if (!id || !origPng) return null;
    const old = safeCache.get(id);
    if (old && old.src === origPng && isWirePng(old.png)) return old.png;
    return rememberSafe(id, origPng);
  }
  // ---- Java 服务器里的玩家：按名字去 Mojang 查皮肤（正版账号才有）----
  // playerdb.co 给出皮肤贴图地址和 textures 属性（里面带 slim 标记），图从 textures.minecraft.net 取，
  // 两个域名都允许跨域。查过一次记一天，失败就当史蒂夫，不会卡住联机。
  const JS_TTL = 86400e3;
  function jskinCached(name) {
    try { const v = JSON.parse(localStorage.getItem('mcjs-jskin-' + name) || 'null'); if (v && v.png && Date.now() - (v.at || 0) < JS_TTL) return v; } catch (e) { }
    return null;
  }
  async function jskin(name) {
    const key = String(name || '').trim().toLowerCase();
    if (!key) throw new Error('没有玩家名');
    const hit = jskinCached(key);
    if (hit) return hit;
    let url = '', slim = false;
    try {
      const r = await fetch('https://playerdb.co/api/player/minecraft/' + encodeURIComponent(name), { cache: 'force-cache' });
      const j = await r.json();
      const pl = j && j.data && j.data.player;
      if (pl) {
        url = pl.skin_texture || '';
        const prop = (pl.properties || []).find((q) => q && q.name === 'textures');
        if (prop && prop.value) {
          let tex = null;
          try { tex = JSON.parse(decodeURIComponent(escape(atob(prop.value)))); } catch (e) { try { tex = JSON.parse(atob(prop.value)); } catch (e2) { } }
          const S = tex && tex.textures && (tex.textures.SKIN || tex.textures.skin);
          if (S && S.url) url = S.url;
          if (S && S.metadata && String(S.metadata.model || '').toLowerCase() === 'slim') slim = true;
        }
      }
    } catch (e) { }
    if (!url) url = 'https://mc-heads.net/skin/' + encodeURIComponent(name);
    const cv = normalize(await loadImg(url));
    const out = { png: cv.toDataURL('image/png'), slim, at: Date.now() };
    try { localStorage.setItem('mcjs-jskin-' + key, JSON.stringify(out)); } catch (e) { }
    return out;
  }

  const loadImg = (src) => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.referrerPolicy = 'no-referrer'; im.onload = () => res(im); im.onerror = () => rej(new Error('皮肤图片读不出来')); im.src = src; });
  const imgFromBlob = (blob) => new Promise((res, rej) => { const u = URL.createObjectURL(blob); const im = new Image(); im.onload = () => { URL.revokeObjectURL(u); res(im); }; im.onerror = () => { URL.revokeObjectURL(u); rej(new Error('链接不是有效的图片')); }; im.src = u; });
  function withTimeout(p, ms) { return new Promise((res, rej) => { const t = setTimeout(() => rej(new Error('读取超时')), ms); p.then((v) => { clearTimeout(t); res(v); }, (e) => { clearTimeout(t); rej(e); }); }); }
  function urlSkinName(raw) {
    try {
      const url = String(raw || '').trim(); if (/^data:/i.test(url)) return '';
      const u = new URL(url), seg = (u.pathname.split('/').pop() || '').replace(/\.(png|jpe?g|webp)$/i, '');
      return decodeURIComponent(seg).replace(/[_\-]+/g, ' ').trim().slice(0, 20);
    } catch (e) { return ''; }
  }
  // 从网上的 PNG 直链 / 皮肤展开图链接导入：依次尝试直接跨域读取、img 跨域、本站后端代取和公共图片代理
  async function loadUrlSkin(raw) {
    let url = String(raw || '').trim().replace(/^[<"'\s]+|[>"'\s]+$/g, '');
    if (!url) throw new Error('粘贴皮肤 PNG 或展开图链接');
    let im = null, lastErr = null;
    if (/^data:image\//i.test(url)) {
      try { im = await withTimeout(loadImg(url), 12000); } catch (e) { lastErr = e; }
    } else {
      if (!/^https?:\/\//i.test(url)) throw new Error('链接要以 http:// 或 https:// 开头');
      // 1) 直接 fetch（允许跨域的图站最快）
      try {
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 8000);
        try {
          const r = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache', referrerPolicy: 'no-referrer', signal: ctrl.signal });
          if (r.ok) { const b = await r.blob(); if (b.size > 0 && b.size <= 2600000) im = await imgFromBlob(b); }
        } finally { clearTimeout(timer); }
      } catch (e) { lastErr = e; }
      // 2) img 标签跨域加载（有些图站只允许 img 跨域）
      if (!im) { try { im = await withTimeout(loadImg(url), 10000); } catch (e) { lastErr = e; } }
      // 3) 本站后端代取（图站禁止跨域时）
      if (!im) {
        try {
          if (typeof Account !== 'undefined' && Account.api) {
            const j = await withTimeout(Account.api('/api/skinimage?url=' + encodeURIComponent(url)), 14000);
            if (j && typeof j.dataUrl === 'string' && /^data:image\//i.test(j.dataUrl)) im = await withTimeout(loadImg(j.dataUrl), 10000);
          }
        } catch (e) { lastErr = e; }
      }
      // 4) 公共图片代理兜底（后端暂未部署时也能导入）
      if (!im) {
        try { im = await withTimeout(loadImg('https://images.weserv.nl/?url=' + encodeURIComponent(url.replace(/^https?:\/\//i, ''))), 14000); } catch (e) { lastErr = e; }
      }
    }
    if (!im) throw new Error('皮肤链接读取失败：请确认是图片直链（' + ((lastErr && lastErr.message) || '网络不通') + '）');
    const w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    if (!skinDimsOk(w, h)) throw new Error('这张图不是皮肤展开图：需要 64×64、64×32 或对应高清尺寸');
    return im;
  }
  // a skin's canvas: 'p:<preset id>' or 'm:<premium name>' (loaded once, then from memory)
  function load(id) {
    if (canv.has(id)) return Promise.resolve(canv.get(id));
    if (loading.has(id)) return loading.get(id);
    const p = (async () => {
      let src, slim = false;
      if (id.startsWith('p:')) { const s = (await presets()).find((q) => q.id === id.slice(2)); if (!s) throw new Error('没有这个皮肤'); src = s.png; slim = s.slim; }
      else if (id.startsWith('m:')) {
        let v = null; try { v = JSON.parse(localStorage.getItem('mcjs-skin-' + id.slice(2).toLowerCase()) || 'null'); } catch (e) { }
        if (!v || Date.now() - v.at > 86400e3) { v = await Account.api('/api/skin?name=' + encodeURIComponent(id.slice(2))); v.at = Date.now(); try { localStorage.setItem('mcjs-skin-' + id.slice(2).toLowerCase(), JSON.stringify(v)); } catch (e) { } }
        src = 'data:image/png;base64,' + v.png; slim = v.slim;
      }
      else if (id.startsWith('r:')) {
        const v = remote.get(id);
        if (!v) throw new Error('对方的皮肤还没收到');
        src = v.png; slim = !!v.slim;
      }
      else if (id.startsWith('j:')) {
        const v = await jskin(id.slice(2));
        src = v.png; slim = !!v.slim;
      }
      else if (id.startsWith('u:')) {
        const c = customSkin(id), v = c ? null : remote.get(id);
        if (!c && !v) throw new Error('这张皮肤图还没收到');
        src = c ? c.png : v.png; slim = !!(c ? c.slim : v.slim);
      } else throw new Error('皮肤编号不对');
      const cv = normalize(await loadImg(src)); cv.slim = slim;
      canv.set(id, cv);
      if (id.startsWith('u:') || id.startsWith('r:')) {
        const c = id.startsWith('u:') ? customSkin(id) : null, r = remote.get(id);
        const orig = c ? c.png : (r ? r.png : null);
        if (orig) rememberSafe(id, orig, cv);
      }
      return cv;
    })();
    loading.set(id, p);
    p.catch(() => loading.delete(id));
    return p;
  }
  // a look ({skin: id, slim, cape}) -> what to draw; skins still loading show Steve meanwhile
  const keyOf = (id) => 'skin_' + id.replace(/[^A-Za-z0-9_:]/g, '_');
  function tex(r, id) {
    if (!id) return 'steve';
    const k = keyOf(id);
    if (r.entityTex[k]) return k;
    const cv = canv.get(id);
    if (cv) { r.entityTex[k] = r.tex2D(cv, false); return k; }
    load(id).catch(() => { });
    return 'steve';
  }
  // this player's look: the preview being chosen, else the account's (a premium skin only once 三连 is done)
  let preview = null;
  function lookOf(g, e) {
    if (e === g.player) {
      if (preview) return preview;
      const s = Account.data && Account.data.skin;
      if (!s) return null;
      if (s.skin && s.skin.startsWith('m:') && !Account.has('skin')) return { skin: null, slim: false, cape: s.cape };
      return s;
    }
    return e.look || null;
  }
  function initModels(r) {
    if (r._skinModelsBuilt) return;
    // The player models exist for 64 x 64 skins (render.js), plus 128 x 128 and 256 x 256 HD variants. HD skins are
    // the standard 64-layout scaled 2x / 4x, so the same 64-grid UVs map onto the full-resolution texture
    // (normalised 8/64 = 16/128) - no re-scaling of UV numbers. A 128 skin is kept at full resolution instead of
    // being down-sampled to 64 (which blurred / lost its detail).
    const base = r.models.steve.parts;
    const slimOf = (parts) => parts.map((p) => {
      if (p.name === 'rarm') return { name: 'rarm', pivot: [5.5, 22, 0], boxes: [[40, 16, -1.5, -10, -2, 3, 12, 4], [40, 32, -1.5, -10, -2, 3, 12, 4, 0.25]] };
      if (p.name === 'larm') return { name: 'larm', pivot: [-5.5, 22, 0], boxes: [[32, 48, -1.5, -10, -2, 3, 12, 4], [48, 48, -1.5, -10, -2, 3, 12, 4, 0.25]] };
      return { name: p.name, pivot: p.pivot, boxes: p.boxes, rotX: p.rotX, rotY: p.rotY, parent: p.parent };
    });
    const armWide = [{ name: 'arm', pivot: [0, 0, 0], boxes: [[40, 16, -2, -10, -2, 4, 12, 4], [40, 32, -2, -10, -2, 4, 12, 4, 0.25]] }];
    const armLeftWide = [{ name: 'arm', pivot: [0, 0, 0], boxes: [[32, 48, -2, -10, -2, 4, 12, 4], [48, 48, -2, -10, -2, 4, 12, 4, 0.25]] }];
    const armSlim = [{ name: 'arm', pivot: [0, 0, 0], boxes: [[40, 16, -1.5, -10, -2, 3, 12, 4], [40, 32, -1.5, -10, -2, 3, 12, 4, 0.25]] }];
    const armLeftSlim = [{ name: 'arm', pivot: [0, 0, 0], boxes: [[32, 48, -1.5, -10, -2, 3, 12, 4], [48, 48, -1.5, -10, -2, 3, 12, 4, 0.25]] }];
    const mk = (name, size, parts) => {
      const ps = parts.map((p) => ({ name: p.name, pivot: p.pivot, boxes: p.boxes, rotX: p.rotX, rotY: p.rotY, parent: p.parent }));
      for (const p of ps) p.mesh = r.makeModelPart(p.boxes, 64, 64);
      r.models[name] = { parts: ps };
    };
    for (const size of [64, 128, 256]) {
      const suf = size === 64 ? '' : '_' + size;
      const wide = slimOf(base).map((p) => {
        // slimOf returns slim arms; wide uses the original arm boxes
        if (p.name === 'rarm') return { name: 'rarm', pivot: base.find((q) => q.name === 'rarm').pivot, boxes: base.find((q) => q.name === 'rarm').boxes };
        if (p.name === 'larm') return { name: 'larm', pivot: base.find((q) => q.name === 'larm').pivot, boxes: base.find((q) => q.name === 'larm').boxes };
        return p;
      });
      if (!r.models['steve' + suf]) mk('steve' + suf, size, wide);
      mk('steve' + suf + '_slim', size, slimOf(base));
      mk('arm' + suf, size, armWide);
      mk('arm_left' + suf, size, armLeftWide);
      mk('arm' + suf + '_slim', size, armSlim);
      mk('arm_left' + suf + '_slim', size, armLeftSlim);
    }
    r._skinModelsBuilt = true;
  }
  // how a skin is drawn: HD size (0 for 64) and arm model
  function modelInfo(l) {
    const cv = l && l.skin ? canv.get(l.skin) : null;
    return { hd: (cv && cv.hd && cv.hd > 64) ? cv.hd : 0, slim: !!(l && l.slim) || !!(cv && cv.slim) };
  }
  // ---- 基岩版皮肤包导入（.mcpack / .mcaddon / .zip：skins.json + *.png + 可选 cape 与 .lang 名称）----
  const u16 = (d, o) => d[o] | (d[o + 1] << 8);
  const u32 = (d, o) => (d[o] | (d[o + 1] << 8) | (d[o + 2] << 16) | (d[o + 3] << 24)) >>> 0;
  const u64 = (d, o) => { const hi = u32(d, o + 4), lo = u32(d, o); if (hi > 0x1fffff) throw new Error('ZIP64 皮肤包过大'); return hi * 4294967296 + lo; };
  // pure-JS inflate fallback for browsers without DecompressionStream('deflate-raw')
  function inflateRawJS(data) {
    let pos = 0, bitbuf = 0, bitcnt = 0, outBuf = new Uint8Array(65536), outLen = 0;
    const ensure = (extra) => {
      if (outLen + extra <= outBuf.length) return;
      let cap = outBuf.length * 2; while (cap < outLen + extra) cap *= 2;
      const nb = new Uint8Array(cap); nb.set(outBuf.subarray(0, outLen)); outBuf = nb;
    };
    const getBit = () => {
      if (!bitcnt) { if (pos >= data.length) throw new Error('压缩数据不完整'); bitbuf = data[pos++]; bitcnt = 8; }
      const b = bitbuf & 1; bitbuf >>= 1; bitcnt--; return b;
    };
    const getBits = (n) => { let v = 0; for (let i = 0; i < n; i++) v |= getBit() << i; return v; };
    const huff = (lengths) => {
      const count = new Array(16).fill(0);
      for (const l of lengths) if (l > 0 && l <= 15) count[l]++;
      const next = new Array(16).fill(0); count[0] = 0; let code = 0;
      for (let bits = 1; bits <= 15; bits++) { code = (code + count[bits - 1]) << 1; next[bits] = code; }
      const map = new Map();
      for (let i = 0; i < lengths.length; i++) {
        const l = lengths[i]; if (!l) continue;
        map.set(l + ',' + next[l], i); next[l]++;
      }
      return map;
    };
    const decode = (map) => {
      let code = 0;
      for (let len = 1; len <= 15; len++) {
        code = (code << 1) | getBit();
        const v = map.get(len + ',' + code);
        if (v !== undefined) return v;
      }
      throw new Error('压缩数据损坏');
    };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
    const outByte = (b) => { ensure(1); outBuf[outLen++] = b; };
    let final = 0;
    while (!final) {
      final = getBit();
      const type = getBits(2);
      if (type === 0) {
        bitcnt = 0;
        if (pos + 4 > data.length) throw new Error('压缩数据损坏');
        const len = data[pos] | (data[pos + 1] << 8), nlen = data[pos + 2] | (data[pos + 3] << 8); pos += 4;
        if (((len ^ 0xffff) & 0xffff) !== nlen) throw new Error('压缩数据损坏');
        ensure(len);
        for (let i = 0; i < len; i++) { if (pos >= data.length) throw new Error('压缩数据损坏'); outBuf[outLen++] = data[pos++]; }
      } else if (type === 1 || type === 2) {
        let lit, dist;
        if (type === 1) {
          const ll = new Array(288);
          for (let i = 0; i < 144; i++) ll[i] = 8; for (let i = 144; i < 256; i++) ll[i] = 9;
          for (let i = 256; i < 280; i++) ll[i] = 7; for (let i = 280; i < 288; i++) ll[i] = 8;
          lit = huff(ll); dist = huff(new Array(32).fill(5));
        } else {
          const hlit = getBits(5) + 257, hdist = getBits(5) + 1, hclen = getBits(4) + 4;
          const order = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
          const clen = new Array(19).fill(0); for (let i = 0; i < hclen; i++) clen[order[i]] = getBits(3);
          const ch = huff(clen), lens = [];
          while (lens.length < hlit + hdist) {
            const sym = decode(ch);
            if (sym < 16) lens.push(sym);
            else if (sym === 16) { const prev = lens.length ? lens[lens.length - 1] : 0, rep = getBits(2) + 3; for (let k = 0; k < rep; k++) lens.push(prev); }
            else if (sym === 17) { const rep = getBits(3) + 3; for (let k = 0; k < rep; k++) lens.push(0); }
            else { const rep = getBits(7) + 11; for (let k = 0; k < rep; k++) lens.push(0); }
          }
          lit = huff(lens.slice(0, hlit)); dist = huff(lens.slice(hlit));
        }
        for (;;) {
          const sym = decode(lit);
          if (sym < 256) outByte(sym);
          else if (sym === 256) break;
          else {
            const li = sym - 257; if (li < 0 || li >= LB.length) throw new Error('压缩数据损坏');
            const len = LB[li] + getBits(LE[li]), di = decode(dist);
            if (di >= DB.length) throw new Error('压缩数据损坏');
            const ds = DB[di] + getBits(DE[di]);
            if (!ds || ds > outLen) throw new Error('压缩数据损坏');
            ensure(len);
            for (let k = 0; k < len; k++) { outBuf[outLen] = outBuf[outLen - ds]; outLen++; }
          }
        }
      } else throw new Error('皮肤包使用了不支持的压缩方式');
    }
    return outBuf.subarray(0, outLen);
  }
  async function inflateRaw(data) {
    if (typeof DecompressionStream === 'function') {
      try {
        const ds = new DecompressionStream('deflate-raw');
        const ab = await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer();
        return new Uint8Array(ab);
      } catch (e) { }
    }
    return inflateRawJS(data);
  }
  async function unzipEntries(ab) {
    const d = new Uint8Array(ab);
    let e = -1;
    for (let i = d.length - 22; i >= Math.max(0, d.length - 65557); i--) {
      if (d[i] === 0x50 && d[i + 1] === 0x4b && d[i + 2] === 0x05 && d[i + 3] === 0x06) { e = i; break; }
    }
    if (e < 0) throw new Error('不是有效的 ZIP / 基岩版皮肤包（需要 .mcpack、.mcaddon 或 .zip）');
    let count = u16(d, e + 10), cdOff = u32(d, e + 16);
    // ZIP64：EOCD 前 20 字节是 ZIP64 locator，指向 ZIP64 EOCD 记录
    if (e >= 20 && u32(d, e - 20) === 0x07064b50) {
      const e64 = u64(d, e - 12);
      if (e64 + 56 <= d.length && u32(d, e64) === 0x06064b50) { count = u64(d, e64 + 32); cdOff = u64(d, e64 + 48); }
    }
    const td = new TextDecoder('utf-8');
    const files = new Map(); let p = cdOff;
    for (let n = 0; n < count; n++) {
      if (p + 46 > d.length || u32(d, p) !== 0x02014b50) throw new Error('ZIP 目录损坏');
      const method = u16(d, p + 10);
      let csize = u32(d, p + 20), usize = u32(d, p + 24);
      const nl = u16(d, p + 28), el = u16(d, p + 30), cl = u16(d, p + 32);
      let lho = u32(d, p + 42);
      let name = td.decode(d.subarray(p + 46, p + 46 + nl)).replace(/\\/g, '/').replace(/^\/+/, '');
      // ZIP64 扩展字段：0xffffffff 的真实大小/偏移按顺序存放在 0x0001 扩展块里
      if (csize === 0xffffffff || usize === 0xffffffff || lho === 0xffffffff) {
        let ep = p + 46 + nl; const ee = ep + el;
        while (ep + 4 <= ee) {
          const id = u16(d, ep), sz = u16(d, ep + 2); ep += 4;
          if (id === 0x0001) {
            let q = ep;
            if (usize === 0xffffffff && q + 8 <= ep + sz) { usize = u64(d, q); q += 8; }
            if (csize === 0xffffffff && q + 8 <= ep + sz) { csize = u64(d, q); q += 8; }
            if (lho === 0xffffffff && q + 8 <= ep + sz) { lho = u64(d, q); q += 8; }
            break;
          }
          ep += sz;
        }
      }
      p += 46 + nl + el + cl;
      if (!name || name.endsWith('/')) continue;
      if (csize === 0xffffffff || usize === 0xffffffff || lho === 0xffffffff) throw new Error('ZIP64 皮肤包的文件大小信息损坏');
      if (lho + 30 > d.length || u32(d, lho) !== 0x04034b50) throw new Error('ZIP 文件头损坏');
      const lnl = u16(d, lho + 26), lel = u16(d, lho + 28), start = lho + 30 + lnl + lel;
      if (start + csize > d.length) throw new Error('ZIP 文件数据截断');
      const raw = d.subarray(start, start + csize);
      if (method === 0) files.set(name, raw.slice());
      else if (method === 8) files.set(name, await inflateRaw(raw));
      else throw new Error('皮肤包使用了不支持的压缩方式');
    }
    return files;
  }
  async function collectPackFiles(ab, depth) {
    const files = await unzipEntries(ab);
    if (depth > 1) return files;
    const hasSkin = [...files.keys()].some((n) => /(^|\/)skins\.json$/i.test(n));
    if (hasSkin) return files;
    const merged = new Map(files);
    for (const [name, data] of files) {
      if (/\.(mcpack|zip)$/i.test(name) && data.length > 4 && data[0] === 0x50 && data[1] === 0x4b) {
        try {
          const sub = await collectPackFiles(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), (depth || 0) + 1);
          const pre = name.includes('/') ? name.slice(0, name.lastIndexOf('/') + 1) : '';
          for (const [n, b] of sub) merged.set(pre + n, b);
        } catch (e) { }
      }
    }
    return merged;
  }
  function bytesImage(bytes) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
      const im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('皮肤包里的图片读不出来')); };
      im.src = url;
    });
  }
  function blobImage(file) {
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file);
      const im = new Image();
      im.onload = () => { URL.revokeObjectURL(url); res(im); };
      im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('图片读不出来，请换一张 PNG 图片')); };
      im.src = url;
    });
  }
  function findAsset(files, base, ref) {
    const r = String(ref || '').replace(/\\/g, '/').replace(/^\.?\//, '');
    if (!r) return null;
    const tryNames = [base + r, r, base + 'textures/' + r, 'textures/' + r];
    for (const n of tryNames) { const k = n.replace(/\/+/g, '/'); if (files.has(k)) return files.get(k); }
    const baseName = r.split('/').pop().toLowerCase();
    for (const [n, b] of files) if (n.toLowerCase().startsWith(base.toLowerCase()) && n.toLowerCase().endsWith('/' + baseName)) return b;
    for (const [n, b] of files) if (n.toLowerCase().endsWith('/' + baseName) || n.toLowerCase() === baseName) return b;
    return null;
  }
  function parseLang(txt) {
    const m = {};
    for (const line of String(txt || '').split(/\r?\n/)) {
      const i = line.indexOf('='); if (i < 1 || /^\s*#/.test(line)) continue;
      m[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return m;
  }
  async function parseBedrockPack(files, sjPath, fileName) {
    const src = files.get(sjPath);
    let meta; try { meta = JSON.parse(new TextDecoder('utf-8').decode(src)); } catch (e) { throw new Error('皮肤包的 skins.json 格式有误'); }
    const entries = meta && Array.isArray(meta.skins) ? meta.skins : [];
    if (!entries.length) throw new Error('皮肤包里没有皮肤（skins.json 是空的）');
    const base = sjPath.includes('/') ? sjPath.slice(0, sjPath.lastIndexOf('/') + 1) : '';
    const paths = [...files.keys()];
    const rank = (n) => /zh_cn\.lang$/i.test(n) ? 0 : /en_us\.lang$/i.test(n) ? 1 : 2;
    const langMaps = paths.filter((n) => n.startsWith(base) && /(^|\/)texts\/[^/]+\.lang$/i.test(n))
      .sort((a, b) => rank(a) - rank(b)).map((n) => parseLang(new TextDecoder('utf-8').decode(files.get(n))));
    const langVal = (...keys) => { for (const m of langMaps) for (const k of keys) if (k && m[k]) return m[k]; return null; };
    const packKeys = [meta.serialize_name, meta.localization_name].filter(Boolean);
    const packName = (packKeys.length && langVal(...packKeys.map((k) => 'skinpack.' + k))) || meta.serialize_name || fileName.replace(/\.[^.]+$/, '') || '基岩版皮肤包';
    const out = { packName, skins: [], capes: [], errors: [] };
    for (const entry of entries.slice(0, 64)) {
      if (!entry || typeof entry !== 'object' || !entry.texture) continue;
      const texBytes = findAsset(files, base, entry.texture);
      if (!texBytes) { out.errors.push('缺少皮肤图片：' + entry.texture); continue; }
      const slim = /slim/i.test(String(entry.geometry || ''));
      const locKey = entry.localization_name ? String(entry.localization_name) : '';
      let nm = (locKey && langVal(...packKeys.map((k) => 'skin.' + k + '.' + locKey), 'skin.' + locKey)) || locKey || String(entry.texture).split('/').pop().replace(/\.[^.]+$/, '') || '基岩皮肤';
      let capeId = null;
      if (entry.cape) {
        const cbytes = findAsset(files, base, entry.cape);
        if (cbytes && typeof Capes !== 'undefined' && Capes.importCustom) {
          try { const cim = await bytesImage(cbytes); capeId = Capes.importCustom(cim, nm + ' 披风'); if (!out.capes.some((c) => c.id === capeId)) out.capes.push({ id: capeId, name: nm + ' 披风' }); }
          catch (e) { out.errors.push(String(e.message || e)); }
        } else if (!cbytes) out.errors.push('缺少披风图片：' + entry.cape);
      }
      try {
        const im = await bytesImage(texBytes);
        const id = importCustom(im, slim, String(nm), capeId);
        out.skins.push({ id, name: String(nm), slim, cape: capeId });
      } catch (e) { out.errors.push(String(e.message || e)); }
    }
    return out;
  }
  async function importPackBuffer(ab, fileName) {
    const files = await collectPackFiles(ab, 0);
    const jsons = [...files.keys()].filter((n) => /(^|\/)skins\.json$/i.test(n)).sort((a, b) => a.length - b.length);
    if (!jsons.length) throw new Error('压缩包里没有 skins.json，不是基岩版皮肤包（需要 .mcpack / .mcaddon）');
    // 一个 .mcaddon 可以放多个皮肤包（各有一个 skins.json）：逐个导入
    const skins = [], capes = [], errors = [], packNames = [];
    let lastErr = null;
    for (const sj of jsons) {
      try { const r = await parseBedrockPack(files, sj, fileName); packNames.push(r.packName); skins.push(...r.skins); capes.push(...r.capes); errors.push(...r.errors); }
      catch (e) { lastErr = e; }
    }
    if (!skins.length) throw new Error((lastErr && lastErr.message) || '皮肤包里没有可用的皮肤');
    return { packName: [...new Set(packNames)].join(' + '), skins, capes, errors };
  }
  // 导入任意皮肤文件：PNG 皮肤，或基岩版皮肤包（.mcpack / .mcaddon / .zip，含披风）
  async function importSkinFile(file, defaultSlim) {
    const name = String((file && file.name) || '皮肤');
    let head = new Uint8Array(0);
    try { head = new Uint8Array(await file.slice(0, 4).arrayBuffer()); } catch (e) { }
    const zip = (head[0] === 0x50 && head[1] === 0x4b) || /\.(mcpack|mcaddon|zip)$/i.test(name);
    if (zip) {
      const res = await importPackBuffer(await file.arrayBuffer(), name);
      return res;
    }
    const im = await blobImage(file);
    const id = importCustom(im, !!defaultSlim, name.replace(/\.[^.]+$/, ''));
    const q = customList().find((c) => 'u:' + c.id === id);
    // 相册选图在 iPhone 上可能被转成 JPG：没有透明通道，镂空处会变成实心底色，提示换 PNG/粘贴
    let notice = '';
    if (!( /^image\/png$/i.test(file.type || '') || /\.png$/i.test(name) )) {
      try {
        const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 64, 64);
        const d = x.getImageData(0, 0, 64, 64).data; let transparent = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] < 128) transparent++;
        if (!transparent) notice = '图片不是 PNG，透明背景可能已丢失（建议用 PNG 或直接粘贴）';
      } catch (e) { }
    }
    return { packName: '', skins: [{ id, name: (q && q.name) || name, slim: !!defaultSlim, cape: null }], capes: [], errors: [], notice };
  }
  // 在「披风」页导入：PNG 当作独立披风；基岩包导入全部内容并返回其中的披风
  async function importCapeFile(file) {
    const name = String((file && file.name) || '披风');
    let head = new Uint8Array(0);
    try { head = new Uint8Array(await file.slice(0, 4).arrayBuffer()); } catch (e) { }
    const zip = (head[0] === 0x50 && head[1] === 0x4b) || /\.(mcpack|mcaddon|zip)$/i.test(name);
    if (zip) {
      const res = await importPackBuffer(await file.arrayBuffer(), name);
      if (!res.capes.length) throw new Error('这个皮肤包里没有披风（skins.json 里没有 cape 字段）');
      return res;
    }
    if (typeof Capes === 'undefined' || !Capes.importCustom) throw new Error('披风功能没有加载');
    const im = await blobImage(file);
    const id = Capes.importCustom(im, name.replace(/\.[^.]+$/, ''));
    const ci = Capes.customInfo(id);
    return { packName: '', skins: [], capes: [{ id, name: (ci && ci.name) || name }], errors: [] };
  }

  const api = {
    presets, load, normalize, customList, importCustom, removeCustom, javaSkin: jskin, loadUrlSkin, urlSkinName,
    absorbAccount, accountLook, importSkinFile, importCapeFile,
    javaId(name) { const k = String(name || '').trim().toLowerCase(); return k ? 'j:' + k : null; },
    modelOf(g, e) { const l = lookOf(g, e), m = modelInfo(l); if (m.hd || m.slim) initModels(g.renderer); return 'steve' + (m.hd ? '_' + m.hd : '') + (m.slim ? '_slim' : ''); },
    texOf(g, e) { const l = lookOf(g, e); return tex(g.renderer, l && l.skin); },
    armOf(g, left) { const l = lookOf(g, g.player), m = modelInfo(l); if (m.hd || m.slim) initModels(g.renderer); return 'arm' + (left ? '_left' : '') + (m.hd ? '_' + m.hd : '') + (m.slim ? '_slim' : ''); },
    setPreview(l) { preview = l; },
    preview() { return preview; },
    // Java 服务器（OpusBridge）用的真实皮肤：当前选择的皮肤画成 64×64 PNG，附带纤细手臂标记
    async netSkin(g) {
      const l = lookOf(g, g.player) || {};
      let cv = null;
      if (l.skin) {
        try { await load(l.skin); cv = canv.get(l.skin) || null; } catch (e) { }
      }
      if (!cv && g.renderer && g.renderer.images && g.renderer.images.steve && g.renderer.images.steve.width) {
        try {
          const img = g.renderer.images.steve;
          cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
          cv.getContext('2d').drawImage(img, 0, 0, 64, 64);
        } catch (e) { cv = null; }
      }
      if (!cv) return null;
      try {
        const out = document.createElement('canvas'); out.width = 64; out.height = 64;
        const c = out.getContext('2d'); c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, 64, 64);
        return { png: out.toDataURL('image/png'), slim: !!(l.slim || cv.slim) };
      } catch (e) { return null; }
    },
    // what this player wears, for the others in a room (and the decorations it owns: cosmetics.js)
    mine(g) {
      const l = lookOf(g, g.player) || {}, cp0 = Capes.of(g, g.player);
      // 自定义披风是本地导入的，联机协议只认识内置披风编号；发 null 防止对方的皮肤校验拒收整份外观
      const cp = cp0 && !String(cp0).startsWith('c:') ? cp0 : null;
      return { skin: l.skin || null, slim: !!l.slim, cape: cp, ...(typeof Cosmetics !== 'undefined' ? Cosmetics.mine(g) : {}) };
    },
    // a look another game can draw without this machine's custom-skin list: a custom skin becomes u:<hash> (official TinyMC)
    portable(g) {
      const l = lookOf(g, g.player) || {};
      let cp0 = Capes.of(g, g.player);
      if (!cp0 && l.cape && String(l.cape).startsWith('c:') && Capes.info && Capes.info(l.cape)) cp0 = l.cape;
      const cp = cp0 && !String(cp0).startsWith('c:') ? cp0 : null;
      const base = { skin: l.skin || null, slim: !!l.slim, cape: cp, ...(typeof Cosmetics !== 'undefined' ? Cosmetics.mine(g) : {}) };
      // 自定义披风：cape 仍留 null 让官方 TinyMC 能收下，另带 capePng 给 OpusMC 玩家（官方客户端会忽略这个字段）
      if (cp0 && String(cp0).startsWith('c:') && typeof Capes !== 'undefined' && Capes.customPng) {
        const png = Capes.customPng(cp0);
        if (png) base.capePng = png;
      }
      if (base.skin && base.skin.startsWith('u:')) {
        const c = customSkin(base.skin);
        base.skin = c ? hashSkin(c.png) : null;
      }
      return base;
    },
    // the same, with the PNG so the other side can draw it; send this only when the look changes
    share(g) {
      const l = lookOf(g, g.player) || {}, out = api.portable(g);
      if (l.skin && l.skin.startsWith('u:')) {
        const c = customSkin(l.skin);
        if (c && out.skin) {
          const orig = isWirePng(c.png) ? c.png : null;
          const safe = safePngOf(l.skin, c.png);
          // png = 官方 TinyMC 能正常显示的 64×64 兼容版（基础层补好颜色、外层保留透明）
          // pngO = OpusMC 之间用的原图（保留真正的镂空像素、高清像素）；对方认 pngO 优先
          if (safe) { out.png = safe; if (orig && orig !== safe) out.pngO = orig; }
          else if (orig) out.png = orig;
          if (!canv.has(l.skin)) load(l.skin).catch(() => { });
        }
      }
      return out;
    },
    // take a peer's look: remember its PNG (once) and give back the compact look kept on the entity
    accept(l) {
      if (!l || typeof l !== 'object' || typeof l.skin !== 'string' || !isWireId(l.skin)) return false;
      // 原图（保留镂空/高清）优先取 pngO；png 是给官方 TinyMC 的兼容版
      const orig = isWirePng(l.pngO) ? l.pngO : (isWirePng(l.png) ? l.png : null);
      if (!orig) return false;
      const safe = isWirePng(l.png) && l.png !== orig ? l.png : null;
      const old = remote.get(l.skin);
      if (!old || old.png !== orig) {
        remote.set(l.skin, { png: orig, slim: !!l.slim });
        canv.delete(l.skin); loading.delete(l.skin); safeCache.delete(l.skin);
        saveRemoteCache();
      }
      if (safe) safeCache.set(l.skin, { src: orig, png: safe });
      if (!canv.has(l.skin) && !loading.has(l.skin)) load(l.skin).catch(() => { });
      return true;
    },
    // attach the remembered PNG when forwarding a peer's look to another client (official TinyMC only accepts u: + png)
    wireLook(l) {
      if (!l || typeof l !== 'object') return l;
      let safe = isWirePng(l.png) ? l.png : null;
      let orig = isWirePng(l.pngO) ? l.pngO : null;
      if (l.skin && isWireId(l.skin)) {
        const v = remote.get(l.skin);
        if (!orig && v && isWirePng(v.png)) orig = v.png;
        if (orig && !safe) safe = safePngOf(l.skin, orig);
      }
      if (!orig && safe) orig = safe;
      if (!safe && !orig) return l;
      const out = Object.assign({}, l);
      if (safe) out.png = safe; else delete out.png;
      if (orig && safe && orig !== safe) out.pngO = orig; else delete out.pngO;
      return out;
    },
    // 给联机转发用：{ png: 官方 TinyMC 兼容版, pngO: 原图（不同时） }
    wireOf(id) {
      if (!id || !isWireId(id)) return null;
      const v = remote.get(id), orig = v && isWirePng(v.png) ? v.png : null;
      if (!orig) return null;
      let safe = safePngOf(id, orig);
      if (!safe && !canv.has(id) && !loading.has(id)) load(id).catch(() => { });
      // png 只返回真正算好的官方 TinyMC 64×64 兼容版；没算好时不要拿原图冒充（官方 TinyMC 会把透明基础层画成黑块）
      if (!safe) return { png: null, pngO: orig };
      return { png: safe, pngO: safe !== orig ? orig : null };
    },
    tinySafe(png) {
      if (!isWirePng(png)) return null;
      try { return tinySafeCanvas(png); } catch (e) { return null; }
    },
    wireId(png) { return isWirePng(png) ? hashSkin(png) : null; },
    remotePng(id) { const v = remote.get(id); return v && isWirePng(v.png) ? v.png : null; },
    // a cheap fingerprint of the look (no PNG): state messages only carry the look when this changes
    key(g) {
      const l = api.mine(g);
      let cpLocal = typeof Capes !== 'undefined' && Capes.of ? Capes.of(g, g.player) : null;
      const lv = lookOf(g, g.player) || {};
      if (!cpLocal && lv.cape && String(lv.cape).startsWith('c:') && typeof Capes !== 'undefined' && Capes.info && Capes.info(lv.cape)) cpLocal = lv.cape;
      let k = [l.skin || '', l.slim ? 1 : 0, l.cape || cpLocal || '', l.hat || '', l.pet || '', l.pre || ''].join('|');
      // 自定义皮肤的安全版还没算好时先用 o；算好后变 s，联机时会把更合适的版本补发给对方
      if (l.skin && l.skin.startsWith('u:')) {
        const c = customSkin(l.skin);
        if (c) { const s = safeCache.get(l.skin); k += '|' + (s && s.src === c.png ? 's' : 'o'); }
      }
      return k;
    },
  };
  try { absorbAccount(); } catch (e) { }
  try { loadRemoteCache(); } catch (e) { }
  // 提前把本机自定义皮肤加载一遍，联机时官方 TinyMC 兼容版已经就绪（不用等第一次换皮肤/重进）
  try { setTimeout(() => { for (const c of customList()) if (c && c.id && c.png) api.load('u:' + c.id).catch(() => { }); }, 0); } catch (e) { }
  return api;
})();

// ---- in a room: tell the others what this player wears, and take theirs ----
(() => {
  // (hat, pet, pre: the decorations' names, cosmetics.js - the room service checked they are owned)
  const word = (v) => !v || /^[a-z]{3,16}$/.test(String(v));
  const skinOk = (v) => v === null || /^(p:[a-z_]{3,20}|m:[A-Za-z0-9_]{3,16}|u:[a-z0-9_]+|r:[a-z0-9]{4,16})$/.test(v || '');
  const pngOk = (l) => !l.png || (!!l.skin && /^(u|r):[a-z0-9]{4,16}$/.test(l.skin) && typeof l.png === 'string' && l.png.length <= 96 * 1024 && /^data:image\//.test(l.png));
  const capePngOk = (v) => v === undefined || (typeof v === 'string' && v.length <= 120 * 1024 && /^data:image\/png;base64,/.test(v));
  const ok = (l) => l && typeof l === 'object' && skinOk(l.skin) && pngOk(l) && capePngOk(l.capePng) && (!l.cape || (typeof Capes !== 'undefined' && Capes.info && Capes.info(l.cape))) && word(l.hat) && word(l.pet) && word(l.pre);
  const om = NetClient.prototype.onMessage;
  function kickLook(n) {
    if (!n || !n.room) return;
    if (n._lookKick) clearTimeout(n._lookKick);
    n._lookKick = setTimeout(() => { n._lookKick = 0; if (n.room && n.ws && n.ws.readyState === 1) n.sendLook(); }, 350);
  }
  NetClient.prototype.onMessage = function (m) {
    if (m && m.t === 'look') {
      let lk = m.look;
      if (lk && typeof lk === 'object' && typeof lk.capePng === 'string' && typeof Capes !== 'undefined' && Capes.remoteAccept) {
        const cid = Capes.remoteAccept(lk.capePng);
        if (cid) lk = Object.assign({}, lk, { cape: cid });
      }
      if (!ok(lk)) return;
      if (lk.png) Skins.accept(lk);
      (this.looks || (this.looks = new Map())).set(String(m.name), { skin: lk.skin || null, slim: !!lk.slim, cape: lk.cape || null, hat: lk.hat || null, pet: lk.pet || null, pre: lk.pre || null });
      for (const e of this.g.entities) if (e.type === 'player' && e.name === m.name) e.look = this.looks.get(m.name);
      return;
    }
    const r = om.call(this, m);
    // 新玩家进房/名单变化时补发自己的外观：房间服务不会替新来的玩家缓存别人之前的 look，
    // 以前晚进的人常常只能看到史蒂夫。这里在所有客户端都补发一次（单发很小，自定义皮肤才带 PNG）。
    if (m && (m.t === 'room' || m.t === 'players' || (m.t === 'spawn' && m.type === 'player'))) kickLook(this);
    if (m && m.t === 'room') { try { this._lookKey = Skins.key(this.g); } catch (e) { } this.sendLook(); }
    return r;
  };
  NetClient.prototype.sendLook = function () { try { if (this.room) this.send({ t: 'look', look: Skins.share(this.g) }); } catch (e) { } };
  // 每 10 秒补一次 look，并在换皮肤/披风/前缀后立刻发；单发重复的很小，可靠优先。
  const nt = NetClient.prototype.tick;
  NetClient.prototype.tick = function () {
    const r = nt.call(this);
    try {
      // Java 服（OpusBridge）：换了皮肤后同步给服务器，Java 端的 Mannequin 也会换
      if (this.bridge && this.ws && this.ws.readyState === 1 && this.g && this.g.player) {
        const tc = this.g.tickCount | 0;
        if (tc % 20 === 0) {
          const k = Skins.key(this.g);
          if (this._skinKey === undefined) this._skinKey = k;
          else if (k !== this._skinKey) { this._skinKey = k; this.sendBridgeSkin(); }
        }
        this.sendBridgeState(false);
      }
      if (this.room && this.ws && this.ws.readyState === 1 && this.g && this.g.player) {
        const tc = this.g.tickCount | 0;
        if (tc % 10 === 0) {
          const k = Skins.key(this.g);
          if (k !== this._lookKey) { this._lookKey = k; this.sendLook(); }
          else if (tc % 200 === 0) this.sendLook();
        }
      }
    } catch (e) { }
    return r;
  };
  // a player who appears gets the look already known for its name
  const dm = Game.prototype.drawMob;
  Game.prototype.drawMob = function (e, ip, a, env, l) {
    if (e.type === 'player' && e !== this.player && !e.look && this.net && this.net.looks) e.look = this.net.looks.get(e.name) || null;
    return dm.call(this, e, ip, a, env, l);
  };
})();

// ---- 皮肤和装饰: a turning 3D preview, the skins, the capes, the hats, pets and name prefixes (cosmetics.js);
// locked ones say how to get them ----
class WardrobeScreen extends FormScreen {
  constructor(game, parent) {
    super(game, '皮肤和装饰', parent); this.titleY = 8;
    try { Skins.absorbAccount(); } catch (e) { }
    const s = (Account.data && Account.data.skin) || {};
    this.look = { skin: s.skin || null, slim: !!s.slim, cape: s.cape || null, hat: s.hat || null, pet: s.pet || null, pre: s.pre || null };
    this.tab = 'skin'; this.page = 0; this.mojang = s.skin && s.skin.startsWith('m:') ? s.skin.slice(2) : ''; this.skinUrl = ''; this.list = [];
    this.customs = Skins.customList();
    // a custom skin saved with the account on another device is not in this browser's list; show it too
    if (s.skin && s.skin.startsWith('u:') && s.png && !this.customs.some((c) => 'u:' + c.id === s.skin)) {
      this.customs.push({ id: s.skin.slice(2), name: '已保存的自定义皮肤', png: s.png, slim: !!s.slim });
    }
    this.fileInput = null; this.capeInput = null;
    this.yaw = Math.PI; this.drag = null; this.busy = false; // start facing the camera (front), not the back
    Skins.presets().then((l) => { this.list = l; for (const p of l) Skins.load('p:' + p.id).catch(() => { }); if (this.game.ui.screen === this) this.layout(); });
    Account.loadGate();
    if (!WardrobeScreen._clip) {
      WardrobeScreen._clip = true;
      // 粘贴 / 拖入皮肤图片（手机相册选图可能转成 JPG 丢掉透明，粘贴原图更稳）
      document.addEventListener('paste', (e) => {
        const sc = this.game.ui.screen; if (!(sc instanceof WardrobeScreen) || sc.tab !== 'skin' || sc.busy) return;
        const t = e.target; if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName || '')) return;
        const items = (e.clipboardData && e.clipboardData.items) || [];
        for (const it of items) if (it.type && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) { e.preventDefault(); sc.onLocalSkin(f); return; } }
      });
      document.addEventListener('dragover', (e) => { const sc = this.game.ui.screen; if (sc instanceof WardrobeScreen && e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault(); });
      document.addEventListener('drop', (e) => {
        const sc = this.game.ui.screen; if (!(sc instanceof WardrobeScreen) || sc.busy) return;
        const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (!f) return;
        e.preventDefault(); if (sc.tab === 'cape' && /\.(png|jpe?g|webp)$/i.test(f.name || '')) sc.onCapeFile(f); else sc.onLocalSkin(f);
      });
    }
  }
  get dirty() {
    const s = (Account.data && Account.data.skin) || {};
    return (s.skin || null) !== this.look.skin || !!s.slim !== this.look.slim || ['cape', 'hat', 'pet', 'pre'].some((k) => (s[k] || null) !== (this.look[k] || null));
  }
  // a sign-in reward not owned yet: to the sign-in card (checkin.js), else a line saying how
  toCheckin(id) {
    if (this.giftOf(id) && typeof NewsBoard !== 'undefined') { NewsBoard.open(this.game, this, false); return; }
    if (typeof CheckinScreen !== 'undefined' && typeof Checkin !== 'undefined' && Checkin.shown()) this.game.ui.open(new CheckinScreen(this.game, this));
    else this.say('签到活动奖励：活动期间每天登录签到，累计签到就能领');
  }
  // how a locked sign-in reward is got: its day in the event's rewards as last read (checkin.js keeps it, also
  // across reloads; the server may change the order, so never hardcoded), else just that it's a reward
  // an announcement's gift (news.js): the published announcement that gives it
  giftOf(id) { return !!id && typeof NewsBoard !== 'undefined' && (NewsBoard.list || []).some((x) => x.gift === id && !x.draft); }
  evHow(id) {
    if (this.giftOf(id)) return ['公告里的礼物', '点一下去领取'];
    const st = typeof Checkin !== 'undefined' && Checkin.st, R = st && st.event && Array.isArray(st.event.rewards) ? st.event.rewards : [];
    const i = R.indexOf(id);
    return [i >= 0 ? '签到第 ' + (i + 1) + ' 天' : '签到活动奖励', ...(typeof Checkin !== 'undefined' && Checkin.shown() ? ['点一下去签到'] : [])];
  }
  pv() {
    const u = this.game.ui;
    if (u.w < 320) return { x: 6, y: 26, w: 60, h: 96 };
    if (u.w < 620 && u.h < 240) return u.h < 190 ? { x: 6, y: 28, w: 60, h: 82 } : { x: 6, y: 30, w: 64, h: 100 }; // 手机横屏：小预览，右侧放详细皮肤设置
    return { x: Math.max(8, Math.floor(u.w / 2 - 190)), y: 26, w: 110, h: 170 };
  }
  layout() {
    const u = this.game.ui, g = this.game, P = this.pv(), narrow = u.w < 320, short = u.h < 210;
    const mobile = u.w >= 320 && u.w < 620 && u.h < 240; // 手机横屏：完整显示预设皮肤、手臂、本地 PNG、链接、正版名
    const tiny = mobile && u.h < 190; // 界面大小调到最大 / 小屏手机：进一步压缩高度，设置一个不少
    this.mobile = mobile;
    const x0 = mobile ? (tiny ? 72 : 76) : narrow ? 6 : P.x + P.w + 10;
    const W = mobile ? Math.min(338, u.w - x0 - 8) : narrow ? u.w - 12 : Math.min(270, u.w - x0 - 8);
    this.fields = {}; this.widgets = []; this.noteY = mobile ? (tiny ? 126 : 157) : null; this.noteX = mobile ? Math.round(x0 + W / 2) : null;
    const TABS = [['skin', '皮肤'], ['cape', '披风'], ['hat', '帽子'], ['pet', '宠物'], ['pre', '前缀']], tw = W / TABS.length;
    const tabY = mobile ? (tiny ? 20 : 22) : narrow ? 126 : 24, tabH = tiny ? 16 : 18;
    TABS.forEach(([k, cn], i) => this.widgets.push({ x: Math.round(x0 + i * tw), y: tabY, w: Math.round(x0 + (i + 1) * tw) - Math.round(x0 + i * tw) - 2, h: tabH, label: cn,
      color: this.tab === k ? (u.cozy() ? '#E8E2FF' : u.ore() ? '#FFFFFF' : '#FFFF55') : undefined,
      onClick: () => { this.tab = k; this.page = 0; if (k === 'cape') this.yaw = 0; else if (k === 'skin') this.yaw = Math.PI; this.layout(); } }));
    const cell = mobile ? (tiny ? 20 : 22) : short ? 26 : 30, cols = Math.max(3, Math.floor(W / cell));
    const y0 = mobile ? (tiny ? 39 : 43) : narrow ? 148 : short ? 44 : 48;
    const controlH = this.tab === 'skin' && !short && !mobile ? 108 : 0;
    const maxRows = mobile ? (this.tab === 'skin' ? (tiny ? 1 : 2) : this.tab === 'cape' ? (tiny ? 2 : 3) : (tiny ? 3 : 4))
      : (short || narrow || this.tab === 'skin' ? Math.max(1, Math.floor((u.h - 34 - y0 - controlH) / (cell + (this.tab === 'cape' ? 12 : 2)))) : 99);
    if (this.tab === 'skin') {
      const cs = this.customs.slice().reverse();
      const ciSel = cs.findIndex((c) => 'u:' + c.id === this.look.skin);
      if (ciSel > 0) cs.unshift(cs.splice(ciSel, 1)[0]);
      const items = [
        { id: null, name: '默认（史蒂夫）', slim: false },
        ...cs.map((c) => ({ id: 'u:' + c.id, name: c.name, slim: !!c.slim, custom: true, cape: c.cape || null })),
        ...this.list.filter((p) => p.own).map((p) => ({ id: 'p:' + p.id, name: p.name, slim: !!p.slim })),
      ];
      const shown = items.slice(0, cols * maxRows);
      shown.forEach((p, i) => {
        const cx = x0 + (i % cols) * cell, cy = y0 + Math.floor(i / cols) * (cell + 2);
        this.widgets.push({ x: cx, y: cy, w: cell - 2, h: cell - 2, label: '', skinIcon: p.id, sel: p.id === this.look.skin, tip: [p.name + (p.slim ? '（纤细）' : '（经典）')],
          onClick: () => { this.look.skin = p.id; this.look.slim = !!p.slim; if (p.cape && (typeof Capes === 'undefined' || Capes.info(p.cape))) this.look.cape = p.cape; this.layout(); } });
      });
      if (mobile) {
        const yy = tiny ? 61 : 90, gap = tiny ? 2 : 3, armH = tiny ? 16 : 18;
        const r2 = yy + armH + 3, r3 = r2 + (tiny ? 22 : 23);
        this.widgets.push({ x: x0, y: yy, w: W, h: armH, label: () => '手臂：' + (this.look.slim ? '纤细（3 像素，Alex）' : '经典（4 像素，Steve）'), onClick: () => { this.look.slim = !this.look.slim; } });
        const pngW = tiny ? (W >= 260 ? 116 : 100) : (W >= 270 ? 132 : 124), linkW = tiny ? (W >= 260 ? 54 : 48) : (W >= 270 ? 60 : 50), urlW = Math.max(44, W - pngW - linkW - gap * 2);
        this.widgets.push({ x: x0, y: r2, w: pngW, h: 20, gold: true, label: () => (this.busy ? '正在导入…' : '导入皮肤/基岩包'), enabled: !this.busy, onClick: () => this.pickLocalSkin() });
        this.addField('skinUrl', x0 + pngW + gap, r2, urlW, '', 600, (v) => String(v || '').slice(0, 600));
        this.widgets.push({ x: x0 + W - linkW, y: r2, w: linkW, h: 20, label: () => (this.busy ? '导入中…' : '导入链接'), enabled: !this.busy, onClick: () => this.useSkinUrl() });
        const mBtnW = tiny ? 92 : 104, mojW = Math.max(56, W - mBtnW - gap);
        this.addField('mojang', x0, r3, mojW, '', 16, (v) => v.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16));
        this.widgets.push({ x: x0 + W - mBtnW, y: r3, w: mBtnW, h: 20, label: () => (this.busy ? '正在查找…' : '按正版名加载皮肤'), enabled: !this.busy, onClick: () => this.useMojang() });
      } else if (!short) {
        const yy = y0 + Math.ceil(shown.length / cols) * (cell + 2) + 6;
        this.widgets.push({ x: x0, y: yy, w: W, h: 18, label: () => '手臂：' + (this.look.slim ? '纤细（3 像素，Alex）' : '经典（4 像素，Steve）'), onClick: () => { this.look.slim = !this.look.slim; } });
        this.widgets.push({ x: x0, y: yy + 24, w: W, h: 18, gold: true, label: () => (this.busy ? '正在导入…' : '导入皮肤/基岩包'), enabled: !this.busy, onClick: () => this.pickLocalSkin() });
        this.addField('skinUrl', x0, yy + 50, Math.max(64, W - 68), '', 600, (v) => String(v || '').slice(0, 600));
        this.widgets.push({ x: x0 + W - 64, y: yy + 50, w: 64, h: 20, label: () => (this.busy ? '导入中…' : '导入链接'), enabled: !this.busy, onClick: () => this.useSkinUrl() });
        this.addField('mojang', x0, yy + 82, W - 96, '', 16, (v) => v.replace(/[^A-Za-z0-9_]/g, '').slice(0, 16));
        this.widgets.push({ x: x0 + W - 92, y: yy + 82, w: 92, h: 20, label: () => (this.busy ? '正在查找…' : '按正版名加载皮肤'), enabled: !this.busy, onClick: () => this.useMojang() });
      }
    } else if (this.tab === 'cape') {
      const items = [{ id: null, name: '不穿披风' }, ...Capes.all().filter((c) => !c.admin || Capes.unlocked(c.id))];
      items.slice(0, cols * maxRows).forEach((c, i) => {
        const cx = x0 + (i % cols) * cell, cy = y0 + Math.floor(i / cols) * (cell + 12);
        const locked = c.id && !Capes.unlocked(c.id);
        // (the sign-in event's capes: owned once signed for, not unlocked by 三连 / following)
        const how = c.ev ? this.evHow('cape:' + c.id) : [c.anim ? '关注 UP 主解锁' : '给视频三连解锁', '点一下去解锁'];
        this.widgets.push({ x: cx, y: cy, w: cell - 2, h: cell + 8, label: '', capeIcon: c.id, locked, sel: c.id === this.look.cape,
          tip: [c.name + (c.custom ? '（自定义）' : c.anim ? '（动态）' : ''), ...(locked ? how : [])],
          onClick: () => { if (locked && c.ev) this.toCheckin('cape:' + c.id); else if (locked) g.ui.open(new UnlockScreen(g, this, c.anim ? '关注 UP 主就能穿上动态披风' : '给视频三连就能穿上静态披风')); else { this.look.cape = c.id; if (c.id && Math.cos(this.yaw) < -0.25) this.yaw = 0; this.layout(); } } });
      });
    } else {
      // hats, pets, name prefixes (cosmetics.js): 'none' first, then each with its icon; all sign-in rewards for now
      const k = this.tab, C = typeof Cosmetics !== 'undefined' ? Cosmetics : null;
      const items = [{ id: null, name: { hat: '不戴帽子', pet: '不带宠物', pre: '不用前缀' }[k] }, ...(C ? C.LIST.filter((d) => d.kind === k) : [])];
      items.slice(0, cols * maxRows).forEach((d, i) => {
        const cx = x0 + (i % cols) * cell, cy = y0 + Math.floor(i / cols) * (cell + 2);
        const v = d.id ? d.id.split(':')[1] : null, locked = !!d.id && !C.has(d.id);
        this.widgets.push({ x: cx, y: cy, w: cell - 2, h: cell - 2, label: '', cosIcon: d.id, locked, sel: v === (this.look[k] || null),
          tip: [d.name, ...(locked ? this.evHow(d.id) : [])],
          onClick: () => { if (locked) this.toCheckin(d.id); else { this.look[k] = v; this.layout(); } } });
      });
    }
    const three = this.tab === 'cape', gapB = 4;
    let bw, bx1, bx2, bx3;
    if (mobile || narrow) {
      bw = Math.floor((u.w - 12 - gapB * (three ? 2 : 1)) / (three ? 3 : 2));
      bx1 = 6; bx2 = bx1 + bw + gapB; bx3 = bx2 + bw + gapB;
    } else if (three) {
      bw = 92; bx1 = P.x; bx2 = bx1 + bw + gapB; bx3 = bx2 + bw + gapB;
    } else {
      bw = 110; bx1 = P.x; bx2 = P.x + 116; bx3 = 0;
    }
    const by = u.h - (tiny ? 26 : 28);
    this.widgets.push(
      { x: bx1, y: by, w: bw, h: 20, label: () => (this.busy ? '正在保存…' : this.dirty ? '保存' : '已保存'), gold: this.dirty, enabled: !this.busy && this.dirty, onClick: () => this.saveLook() },
      { x: bx2, y: by, w: bw, h: 20, label: '返回', onClick: () => this.back() },
    );
    if (three) this.widgets.push({ x: bx3, y: by, w: bw, h: 20, gold: true, label: () => (this.busy ? '正在导入…' : '导入披风'), enabled: !this.busy, onClick: () => this.pickCapeFile() });
  }
  submit() { if (this.field === 'skinUrl') this.useSkinUrl(); else if (this.field === 'mojang') this.useMojang(); }
  async useSkinUrl() {
    const url = String(this.skinUrl || '').trim();
    if (!url) { this.say('粘贴皮肤 PNG 或展开图链接', true); return; }
    if (this.busy) return;
    this.busy = true; this.say('正在读取皮肤链接…'); this.layout();
    try {
      const im = await Skins.loadUrlSkin(url);
      const id = Skins.importCustom(im, this.look.slim, Skins.urlSkinName(url));
      this.customs = Skins.customList(); this.look.skin = id; this.yaw = Math.PI;
      await this.saveImported('已从链接导入皮肤并应用' + ((im.naturalWidth || im.width) >= 128 ? '（高清）' : ''));
    } catch (e) { this.say((e && e.message) || '皮肤链接读取失败', true); }
    this.busy = false; this.layout();
  }
  async useMojang() {
    const n = nameOnly(this.mojang || '');
    if (n.length < 3) { this.say('输入正版玩家名（3–16 个英文字母、数字或下划线）', true); return; }
    this.busy = true; this.say('正在查找 ' + n + ' 的皮肤…'); this.layout();
    try { const cv = await Skins.load('m:' + n); this.look.skin = 'm:' + n; this.look.slim = !!cv.slim; this.yaw = Math.PI; await this.saveImported('已找到并应用：' + n + (cv.slim ? '（纤细手臂）' : '（经典手臂）')); }
    catch (e) { this.say(e.message, true); }
    this.busy = false; this.layout();
  }
  // 导入/换肤后立即应用并保存：游客存到本机账号，登入的账号同步到云端（不必再手动点“保存”，
  // 之前导入完直接返回时皮肤会没被选中/刷新后丢失）
  async saveImported(msg) {
    try {
      const look = Skins.accountLook(this.look);
      await Account.update({ skin: look }, { strict: !Account.isLocal });
      this.say(msg + (Account.isLocal ? '，已保存到本机' : '，已保存到账号'));
    } catch (e) {
      this.say(msg + '；但账号同步失败，只保存在这台设备：' + ((e && e.message) || '网络错误'), true);
    }
    if (this.game.net && typeof this.game.net.sendLook === 'function') this.game.net.sendLook();
  }
  pickLocalSkin() {
    if (!this.fileInput) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.png,image/png,image/x-png,.mcpack,.mcaddon,.zip'; inp.style.display = 'none';
      inp.onchange = () => this.onLocalSkin(inp.files && inp.files[0]);
      document.body.appendChild(inp); this.fileInput = inp;
    }
    this.fileInput.value = ''; this.fileInput.click();
  }
  async onLocalSkin(file) {
    if (!file || this.busy) return;
    this.busy = true; this.layout();
    try {
      const res = await Skins.importSkinFile(file, this.look.slim);
      this.customs = Skins.customList();
      if (res.skins && res.skins.length) {
        const sk = res.skins[0];
        this.look.skin = sk.id; this.look.slim = !!sk.slim; this.yaw = Math.PI;
        if (sk.cape) this.look.cape = sk.cape;
        const ns = res.skins.length, nc = res.capes ? res.capes.length : 0, err = res.errors ? res.errors.length : 0;
        let hd = 0; try { const cv = await Skins.load(sk.id); hd = (cv && cv.hd) || 0; } catch (e) { }
        let msg = ns > 1 ? `已导入 ${ns} 个皮肤` : (hd ? `已导入 ${hd}×${hd} 高清皮肤` : '已导入皮肤');
        if (nc) msg += `和 ${nc} 个披风`;
        if (err) msg += `（${err} 项跳过）`;
        if (res.notice) msg += '；' + res.notice;
        await this.saveImported(msg);
      } else {
        let msg = res.capes && res.capes.length ? `已导入披风：${res.capes[0].name}` : '已导入';
        if (res.notice) msg += '；' + res.notice;
        await this.saveImported(msg);
      }
    } catch (e) { this.say((e && e.message) || '导入失败', true); }
    this.busy = false; this.layout();
  }
  pickCapeFile() {
    if (!this.capeInput) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.png,image/png,.mcpack,.mcaddon,.zip'; inp.style.display = 'none';
      inp.onchange = () => this.onCapeFile(inp.files && inp.files[0]);
      document.body.appendChild(inp); this.capeInput = inp;
    }
    this.capeInput.value = ''; this.capeInput.click();
  }
  async onCapeFile(file) {
    if (!file || this.busy) return;
    this.busy = true; this.layout();
    try {
      const res = await Skins.importCapeFile(file);
      this.customs = Skins.customList();
      if (res.skins && res.skins.length) {
        const sk = res.skins[0]; this.look.skin = sk.id; this.look.slim = !!sk.slim;
        if (sk.cape) this.look.cape = sk.cape;
      }
      if (res.capes && res.capes.length) {
        this.look.cape = res.capes[0].id;
        let msg = '已导入披风：' + res.capes[0].name;
        if (res.skins && res.skins.length) msg += `（同时导入 ${res.skins.length} 个皮肤）`;
        if (res.notice) msg += '；' + res.notice;
        await this.saveImported(msg);
      }
    } catch (e) { this.say((e && e.message) || '披风导入失败', true); }
    this.busy = false; this.layout();
  }
  async saveLook() {
    if (!Account.loggedIn) { this.game.ui.open(new LoginScreen(this.game, () => this.game.ui.open(this))); return; }
    this.busy = true; this.layout();
    try {
      const look = Skins.accountLook(this.look);
      await Account.update({ skin: look }, { strict: true });
      this.say(Account.isLocal ? '已保存到本机' : '已保存到网站，换设备登录后也能看到');
      if (this.game.net && typeof this.game.net.sendLook === 'function') this.game.net.sendLook();
    }
    catch (e) {
      // 本地已经保留这份皮肤，只是网站没写进去：不要再说“已保存”
      this.say('网站同步失败，皮肤只保存在这台设备：' + e.message, true);
    }
    this.busy = false; this.layout();
  }
  back() { Skins.setPreview(null); super.back(); }
  // 手机触摸：按住预览框任意位置就能转动皮肤 / 看披风（由 touch.js 调，其它地方照常点按钮）
  touchGrabAt(mx, my) { const P = this.pv(); return mx >= P.x && mx < P.x + P.w && my >= P.y && my < P.y + P.h; }
  mouseDown(ui, mx, my, b) { const P = this.pv(); if (mx >= P.x && mx < P.x + P.w && my >= P.y && my < P.y + P.h) { this.drag = { x: mx, yaw: this.yaw }; return; } super.mouseDown(ui, mx, my, b); }
  mouseMove(ui, mx, my) { if (this.drag && ui.mouse.down) this.yaw = this.drag.yaw + (mx - this.drag.x) * 0.03; else super.mouseMove(ui, mx, my); }
  mouseUp(ui) { this.drag = null; super.mouseUp(ui); }
  draw(ui) {
    // the widgets with pictures (skins' faces, capes) are drawn here; the rest as usual
    // (the tooltips last, over the pictures: FormScreen.draw puts them right after the buttons)
    const pics = this.widgets.filter((w) => w.skinIcon !== undefined || w.capeIcon !== undefined || w.cosIcon !== undefined);
    const tips = this.widgets.filter((w) => w.tip);
    for (const w of tips) { w.tip0 = w.tip; w.tip = null; }
    try { super.draw(ui); } finally { for (const w of tips) { w.tip = w.tip0; delete w.tip0; } }
    const c = ui.ctx;
    for (const w of pics) {
      c.strokeStyle = w.sel ? '#FFFFFF' : '#555555'; c.lineWidth = 1; c.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
      if (w.skinIcon !== undefined) {
        const img = w.skinIcon ? this.faceOf(w.skinIcon) : this.game.renderer.images.steve;
        if (img) { const u = (img.width || 64) / 64; c.drawImage(img, 8 * u, 8 * u, 8 * u, 8 * u, w.x + 4, w.y + 4, w.w - 8, w.h - 8); c.drawImage(img, 40 * u, 8 * u, 8 * u, 8 * u, w.x + 3, w.y + 3, w.w - 6, w.h - 6); }
      } else if (w.capeIcon) {
        // 手机小格子放不下原来的 20×32：按格子大小居中缩放，桌面还是原来的 2 倍
        const s = Math.max(1, Math.min(2, Math.min((w.w - 4) / 10, (w.h - 4) / 16)));
        const cw = 10 * s, ch = 16 * s;
        Capes.drawFlat(c, w.capeIcon, w.x + (w.w - cw) / 2, w.y + (w.h - ch) / 2, s, w.locked);
        if (w.locked) drawIcon(c, 'lock', w.x + w.w - 11, w.y + w.h - 11, 1, '#FFD24A');
      }
      else if (w.cosIcon) { Cosmetics.drawIcon(c, w.cosIcon, w.x + 2, w.y + 2, w.w - 4, w.locked); if (w.locked) drawIcon(c, 'lock', w.x + w.w - 11, w.y + w.h - 11, 1, '#FFD24A'); }
      else Font.center(c, '无', w.x + w.w / 2, w.y + w.h / 2 - 4, '#A0A0A0');
    }
    for (const w of tips) if (ui.hit(w)) ui.tooltip(w.tip.map((t) => ({ text: t })), ui.mouse.x, ui.mouse.y);
  }
  faceOf(id) { const s = this.faceCache || (this.faceCache = new Map()); if (s.has(id)) return s.get(id); Skins.load(id).then((cv) => s.set(id, cv)).catch(() => { }); return null; }
  drawExtra(ui) {
    const c = ui.ctx, P = this.pv(), g = this.game;
    drawCard(c, P.x - 2, P.y - 2, P.w + 4, P.h + 4, false);
    // the preview starts facing the camera; drag to turn it (no auto-spin, so the imported face is always visible first)
    Skins.setPreview(this.look);
    const cv = g.renderer.playerPreview(g, ui, P.x, P.y, P.w, P.h, { yaw: this.yaw });
    Skins.setPreview(null);
    if (cv) { c.imageSmoothingEnabled = false; c.drawImage(cv, P.x, P.y, P.w, P.h); }
    // (on the prefix page: the name as others will see it)
    if (this.tab === 'pre' && typeof Cosmetics !== 'undefined') Font.center(c, fitText(Cosmetics.preChar(this.look.pre) + ((Account.loggedIn && Account.name) || '玩家'), P.w - 4), P.x + P.w / 2, P.y + 4, '#FFFFFF');
    Font.center(c, '拖动可以转动', P.x + P.w / 2, P.y + P.h + 4, '#808080');
    this.drawFields(ui);
    {
      const r = this.fields && this.fields.skinUrl;
      if (r && !this.skinUrl && this.field !== 'skinUrl') Font.draw(c, fitText(r.w < 120 ? '皮肤图片链接' : '皮肤 PNG / 展开图链接', r.w - 10), r.x + 4, r.y + 6, '#7A7A7A');
    }
    {
      const r = this.fields && this.fields.mojang;
      if (r && !this.mojang && this.field !== 'mojang') Font.draw(c, fitText(r.w < 120 ? '正版玩家名' : '正版玩家名（3–16 位）', r.w - 10), r.x + 4, r.y + 6, '#7A7A7A');
    }
    if (!Account.loggedIn || Account.isLocal) {
      if (this.mobile) Font.center(c, fitText('登录可同步', P.w + 6), P.x + P.w / 2, P.y + P.h + 18, '#FFD24A');
      else Font.center(c, fitText('登录账号后皮肤可同步到其他设备', ui.w - 8), ui.w / 2, ui.h - 42, '#FFD24A');
    }
  }
}
