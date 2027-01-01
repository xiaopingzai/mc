'use strict';
// ---------------------------------------------------------------------------
// Local rooms (multiplayer/ROOMS_TODO.md 房间政策「本地房间」): the host plays its own single-player world and up to
// 3 friends join it over WebRTC (the room service only does the matchmaking: multiplayer/rooms/p2p.js; with a TURN
// relay configured every connection goes through it, so nobody sees another player's address).
// A guest runs the normal game on a world of the same seed - generation is deterministic - and only what is shared
// travels: the chunks the host's world changed (asked for when the guest needs them), every block change both ways,
// chests / furnaces / other block entities (both ways, the newest wins), the host's mobs, dropped items and orbs
// (snapshots, drawn as mirrors), the players (where they are, what they hold, skins and capes), time, weather, chat,
// markers. A guest keeps its own inventory, crafting, health and hunger; what it hits goes to the host's mob, what
// hits it (the host's mobs pick their target among all players) comes back as damage. Its items dropped land in the
// host's world for anyone to pick up. Guests stay in the overworld; the host doesn't leave it while guests are in.
// The host's world is saved as always; a guest's inventory and place are kept in it for the next visit.
// ---------------------------------------------------------------------------
const P2P_MAX = 4;
// HTTP 信令：本站 PHP 房间队列（替代原 WebSocket /p2p），仅交换 SDP / ICE；游戏数据走 WebRTC 直连
const p2pApi = (action, body) => fetch(Account.apiBase() + '/p2p.php?action=' + action, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(Object.assign({ _t: Account.token || undefined }, body || {})),
}).then(async (r) => {
  const j = await r.json().catch(() => ({ error: '服务器没有回应（HTTP ' + r.status + '）' }));
  if (!r.ok || j.error) { const e = new Error(j.error || 'HTTP ' + r.status); e.status = r.status; e.fromServer = true; throw e; }
  return j;
});
const p2pPollFast = 300;   // 正在握手（房客连接中 / 房主还有未进房的连接）时快轮询，进房后再放慢省请求
const p2pPollSlow = 1200;
const p2pChunkMagic = 0x4f505332; // "OPS2"：扩展区块记录（附带群系 / 草叶颜色 / 三维群系）
const p2pBlocks = { applying: 0 };
// the record of a chunk <-> bytes (the save format: RLE blocks and metas, waterlogged cells;
// OPS2 adds optional biome/tint/3D-biome bytes so a guest can load a host chunk without regenerating terrain)
function p2pPackChunk(rec, ext = true) {
  // ext=false：官方 TinyMC 的老格式（[b长度][m长度][w长度][b][m][w]）。
  // 官方房客不会解析 OPS2 扩展头；房主只对发过 {t:'hello',ext:1} 的 OpusMC 房客用扩展格式。
  if (!ext) {
    const b = new Uint8Array(rec.b.buffer, rec.b.byteOffset, rec.b.byteLength),
      m = new Uint8Array(rec.m.buffer, rec.m.byteOffset, rec.m.byteLength),
      w = rec.w ? new Uint8Array(rec.w.buffer, rec.w.byteOffset, rec.w.byteLength) : new Uint8Array(0);
    const out = new Uint8Array(12 + b.length + m.length + w.length), dv = new DataView(out.buffer);
    dv.setUint32(0, rec.b.length); dv.setUint32(4, rec.m.length); dv.setUint32(8, rec.w ? rec.w.length : 0);
    out.set(b, 12); out.set(m, 12 + b.length); out.set(w, 12 + b.length + m.length);
    return out;
  }
  const fields = [
    ['b', rec.b, Uint16Array], ['m', rec.m, Uint16Array], ['w', rec.w || null, Uint32Array],
    ['bi', rec.bi || null, Uint8Array], ['gr', rec.gr || null, Uint8Array], ['fo', rec.fo || null, Uint8Array], ['qb', rec.qb || null, Uint8Array],
  ];
  const parts = fields.map(([, a]) => (a && a.length ? new Uint8Array(a.buffer, a.byteOffset, a.byteLength) : new Uint8Array(0)));
  const head = 8 + fields.length * 4;
  let total = head; for (const p of parts) total += p.length;
  const out = new Uint8Array(total), dv = new DataView(out.buffer);
  dv.setUint32(0, p2pChunkMagic); dv.setUint32(4, fields.length);
  let o = head;
  for (let i = 0; i < fields.length; i++) { dv.setUint32(8 + i * 4, parts[i].length); out.set(parts[i], o); o += parts[i].length; }
  return out;
}
// length/format check for a complete payload (a truncated piece must not decode into shifted blocks)
function p2pChunkValid(u8) {
  if (u8.length < 12) return false;
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0) === p2pChunkMagic) {
    if (u8.length < 12) return false;
    const n = dv.getUint32(4); if (!n || n > 16 || u8.length < 8 + n * 4) return false;
    let total = 8 + n * 4; for (let i = 0; i < n; i++) total += dv.getUint32(8 + i * 4);
    return total === u8.length;
  }
  return 12 + dv.getUint32(0) * 2 + dv.getUint32(4) * 2 + dv.getUint32(8) * 4 === u8.length;
}
function p2pUnpackChunk(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0) === p2pChunkMagic) {
    const n = dv.getUint32(4), sizes = []; let o = 8 + n * 4;
    for (let i = 0; i < n; i++) { sizes.push(dv.getUint32(8 + i * 4)); }
    const ty = [Uint16Array, Uint16Array, Uint32Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    const names = ['b', 'm', 'w', 'bi', 'gr', 'fo', 'qb'], esz = [2, 2, 4, 1, 1, 1, 1], rec = {};
    for (let i = 0; i < n; i++) {
      const len = sizes[i], sz = esz[i] || 1, off = o; o += len;
      if (!len) continue;
      const a = new (ty[i] || Uint8Array)(len / sz);
      new Uint8Array(a.buffer).set(u8.subarray(off, off + len));
      rec[names[i] || ('x' + i)] = a;
    }
    return rec;
  }
  const nb = dv.getUint32(0), nm = dv.getUint32(4), nw = dv.getUint32(8);
  const copy = (o, n, T, sz) => { const a = new T(n); new Uint8Array(a.buffer).set(u8.subarray(o, o + n * sz)); return a; };
  const rec = { b: copy(12, nb, Uint16Array, 2), m: copy(12 + nb * 2, nm, Uint16Array, 2) };
  if (nw) rec.w = copy(12 + nb * 2 + nm * 2, nw, Uint32Array, 4);
  return rec;
}
// 最近玩家的方块实体才需要 2 次/秒检查并同步：远处箱子/牌子改内容不用每半秒把全世界 JSON 一遍
const p2pNearBE = (k, pts, r) => {
  const a = k.split(','); if (a.length !== 3) return false;
  const x = +a[0], z = +a[2]; if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  const r2 = r * r;
  for (const p of pts) { const dx = p[0] - x, dz = p[2] - z; if (dx * dx + dz * dz <= r2) return true; }
  return false;
};
// binary frames: [u8 kind][u32 request id][payload] (kind 1: a chunk record)
function p2pFrame(kind, id, payload) { const out = new Uint8Array(5 + payload.length); out[0] = kind; new DataView(out.buffer).setUint32(1, id); out.set(payload, 5); return out; }
// what a block entity is worth comparing (JSON without the parts that are only the client's)
const beJson = (be) => { try { return JSON.stringify(be, (k, v) => (k === 'open' || k === 'lid' || k === 'viewers' ? undefined : v)); } catch (e) { return ''; } };
const beKey = (k) => typeof k === 'string' && /^-?\d+,-?\d+,-?\d+$/.test(k);
// an item id from the other side, if this game has it: a phone still on an older (cached) or newer version sends ids
// missing here, and a held item or dropped item drawn with one threw every frame
const p2pItem = (id) => (id != null && ITEMS[id] ? id : null);
// a message's size on the wire: bytes as they are, a string as UTF-8 (at most 3 bytes a character: encoded only when
// that could matter)
const p2pBytes = (d) => (typeof d !== 'string' ? d.length : d.length * 3 <= 65536 ? d.length * 3 : new TextEncoder().encode(d).length);
// a look from the other side as skins.js takes a room's (NetClient 'look'): a skin id that isn't one, or a cape this
// version doesn't have, is left out - an older (cached) or newer game sends what this one can't draw, and a player whose
// drawing throws is skipped: not seen at all (hats, pets and prefixes are looked up safely, cosmetics.js hasKey)
const p2pWord = (v) => (typeof v === 'string' && /^[a-z]{3,16}$/.test(v) ? v : null);
// a skin id: presets (p:), a Mojang name (m:), a custom PNG id (u:, official TinyMC) or the older r: id
const p2pSkin = (v) => (typeof v === 'string' && /^(p:[a-z_]{3,20}|m:[A-Za-z0-9_]{3,16}|u:[a-z0-9]{4,16}|r:[a-z0-9]{4,16})$/.test(v) ? v : null);
const p2pWirePng = (v) => (typeof v === 'string' && v.length <= 96 * 1024 && /^data:image\//.test(v) ? v : null);
const p2pWireCapePng = (v) => (typeof v === 'string' && v.length <= 120 * 1024 && /^data:image\/png;base64,/.test(v) ? v : null);
const p2pCapeId = (v) => (typeof v === 'string' && /^(?:[a-z]{3,16}|c:r[a-z0-9]{3,24})$/.test(v) ? v : null);
function p2pCapeKnown(id) {
  if (!id) return false;
  if (!p2pCapeId(id)) return false;
  try { return typeof Capes !== 'undefined' && Capes.info && !!Capes.info(id); } catch (e) { return false; }
}
// 把「自定义披风」整理成可转发的外观：cape 用联机临时编号 c:r...（官方 TinyMC 会在 p2pLook 里丢掉这个编号，
// 收到的 capePng 它也不认识）；愿意收的 OpusMC 端会同时拿到 capePng 并缓存。
function p2pCapeWireLook(look) {
  if (!look || typeof look !== 'object') return look;
  let cid = typeof look.cape === 'string' && look.cape.startsWith('c:') ? look.cape : '';
  let png = p2pWireCapePng(look.capePng);
  if (!cid && png && typeof Capes !== 'undefined' && Capes.remoteAccept) { try { cid = Capes.remoteAccept(png) || ''; } catch (e) { } }
  if (cid && !png && typeof Capes !== 'undefined' && Capes.remotePngOf) { try { png = p2pWireCapePng(Capes.remotePngOf(cid)); } catch (e) { } }
  if (!cid && !png) return look;
  const out = Object.assign({}, look);
  if (cid) out.cape = cid;
  if (png) out.capePng = png; else delete out.capePng;
  return out;
}
// 官方 TinyMC 不认识自定义披风：cape 必须是 null 且不要带 capePng，否则它的外观校验会拒收
function p2pCapeOfficial(look) {
  if (!look || typeof look !== 'object') return look;
  if (!look.capePng && !(typeof look.cape === 'string' && look.cape.startsWith('c:'))) return look;
  const out = Object.assign({}, look);
  if (typeof out.cape === 'string' && out.cape.startsWith('c:')) out.cape = null;
  delete out.capePng;
  return out;
}
const p2pLook = (l) => {
  if (!l || typeof l !== 'object') return null;
  const rawSkin = typeof l.skin === 'string' ? l.skin : '';
  let skin = p2pSkin(rawSkin);
  // pngO 是 OpusMC 之间用的原图（保留镂空像素、高清）；png 是给官方 TinyMC 的 64×64 兼容版。
  // 只收到 png 的旧客户端/官方 TinyMC 皮肤，就把它当原图。
  const png = p2pWirePng(l.pngO) || p2pWirePng(l.png);
  // 旧版 OpusMC 发来 u:custom_xxx + PNG：按官方 hash 换成 u:xxxxxxx，两边都能认
  if (!skin && png && /^u:[a-z0-9_]+$/.test(rawSkin)) {
    try { const w = Skins.wireId && Skins.wireId(png); if (w) skin = w; } catch (e) { }
  }
  // (a custom skin travels with its PNG; Skins.accept keeps it for this page and for forwarding)
  if (skin && png) {
    try {
      const src = skin === rawSkin ? l : Object.assign({}, l, { skin });
      const acc = Object.assign({}, src, { png: p2pWirePng(l.png) || png, ...(p2pWirePng(l.pngO) ? { pngO: p2pWirePng(l.pngO) } : {}) });
      Skins.accept(acc);
    } catch (e) { }
  }
  // 自定义披风：优先收 capePng（按内容哈希缓存），没有就认已经缓存的联机披风编号；官方 TinyMC 只认内置编号
  let cape = null;
  const cpng = p2pWireCapePng(l.capePng);
  if (cpng && typeof Capes !== 'undefined' && Capes.remoteAccept) {
    try { cape = Capes.remoteAccept(cpng); } catch (e) { }
  }
  if (!cape) {
    const rawCape = typeof l.cape === 'string' ? l.cape : '';
    if (rawCape.startsWith('c:')) { if (p2pCapeKnown(rawCape)) cape = rawCape; }
    else if (p2pCapeKnown(rawCape)) cape = rawCape;
  }
  return { skin, slim: !!l.slim, cape, hat: p2pWord(l.hat), pet: p2pWord(l.pet), pre: p2pWord(l.pre), ad: l.ad ? 1 : 0 };
};
// 让一条 look 在当前连接上真的发得出去：
// - 官方 TinyMC 只收 64×64 兼容皮肤 png，不认识自定义披风（去掉 capePng、cape 置 null）；
// - OpusMC 房客优先保留镂空/高清原图 pngO 和自定义披风 capePng，实在放不下再逐级精简。
function p2pFitLookFor(link, look, wrap, preferOrig) {
  if (!look || typeof look !== 'object') return look;
  const max = (link && link.maxSize ? link.maxSize() : 48 * 1024) - 512;
  const size = (l) => { try { return p2pBytes(JSON.stringify(wrap ? wrap(l) : l)); } catch (e) { return 1e9; } };
  if (!preferOrig) {
    const o0 = p2pCapeOfficial(look);
    const out = o0 === look ? Object.assign({}, look) : o0;
    delete out.pngO; // 官方 TinyMC 不认 pngO，别浪费它的 48KB 通道
    if (size(out) <= max) return out;
    if (out.png) { const core = Object.assign({}, out); delete core.png; return core; }
    return out;
  }
  const src = p2pCapeWireLook(look);
  const variants = [];
  const noCape = (o) => { const x = Object.assign({}, o); delete x.capePng; return x; };
  if (src.pngO && src.png) {
    variants.push(src);
    variants.push(Object.assign({}, src, { png: src.pngO, pngO: undefined }));          // 只留原图 + 披风
    variants.push(Object.assign({}, src, { pngO: undefined }));                        // 只留兼容版 + 披风
    variants.push(noCape(Object.assign({}, src, { png: src.pngO, pngO: undefined }))); // 只留原图
    variants.push(noCape(Object.assign({}, src, { pngO: undefined })));                // 只留兼容版
    variants.push(noCape(src));                                                        // 皮肤两份都留，披风下一轮
  } else if (src.pngO) {
    variants.push(src, noCape(src));
  } else if (src.png) {
    variants.push(src, noCape(src));
  }
  // 皮肤图都放不下时，至少把自定义披风发出去（p2pLook 也认 cape 编号）
  if (src.capePng) { const c = Object.assign({}, src); delete c.png; delete c.pngO; variants.push(c); }
  const core = Object.assign({}, src); delete core.png; delete core.pngO; delete core.capePng;
  if (typeof core.cape === 'string' && core.cape.startsWith('c:')) core.cape = null;
  variants.push(core);
  for (const v of variants) {
    if (!v) continue;
    // p2pLook 把 undefined 当作缺省；先清掉 undefined 字段，避免 JSON 里被忽略后大小估算误判
    const o = {};
    for (const k in v) if (v[k] !== undefined) o[k] = v[k];
    if (size(o) <= max) return o;
  }
  return core;
}
const p2pAd = () => (typeof Account !== 'undefined' && Account.isAdmin ? 1 : 0);
// a list (block changes) in as many messages as the connection takes, each one standing alone: a /fill of some 13,000
// blocks is more than 256 KB, and the whole change was lost for the guests (measured with a 4 KB limit: 3,584 blocks,
// 60,946 bytes, 'message too large')
// 同一 tick 内同一坐标的多次改动只保留最后一次（红石/爆炸/连锁挖掘常重复改同一格），减少无效发包
function p2pQueueBlock(list, map, item) {
  const k = item[0] + ',' + item[1] + ',' + item[2];
  const i = map.get(k);
  if (i !== undefined) { list[i] = item; return; }
  map.set(k, list.length); list.push(item);
}
function p2pSendList(link, t, list) {
  const j = JSON.stringify({ t, list });
  if (list.length < 2 || p2pBytes(j) <= link.maxSize() - 256) return link.send(j);
  const h = list.length >> 1; p2pSendList(link, t, list.slice(0, h)); return p2pSendList(link, t, list.slice(h));
}
// a chunk reply larger than one message goes in pieces (frame kind 2: [2][u32 request id][u8 last][bytes]); an older
// guest ignores them and reads the chunk as it did when the send threw (its request times out)
function p2pFrames(id, payload, max) {
  if (payload.length + 5 <= max) return [p2pFrame(1, id, payload)];
  const out = [], n = max - 6;
  for (let o = 0; o < payload.length; o += n) { const part = payload.subarray(o, o + n), f = new Uint8Array(6 + part.length); f[0] = 2; new DataView(f.buffer).setUint32(1, id); f[5] = o + n >= payload.length ? 1 : 0; f.set(part, 6); out.push(f); }
  return out;
}

// ---- MQTT 信令 + 点对点连接 ----------------------------------------------------------------------------------------
// 旧版信令走 HTTP 轮询（api/p2p.php 或 Netlify Functions）：每人每 1.2 秒一次请求，房间开一会儿就把免费额度打满
// （usage_exceeded → 所有接口失败），而且后台标签页的定时器会被浏览器节流，轮询一慢房主就把还在线的朋友误判成掉线。
// 现在房间的“门铃”（SDP / ICE 交换）改走公共 MQTT 代理的 WebSocket：各人订阅自己的主题，消息一发布就收到，
// 不轮询、不花后端额度；长时间挂着也不会因为请求超时被踢。游戏数据（区块、实体、方块）仍然走 WebRTC 点对点直连。
// 只有 MQTT 连不上时才回退旧版 HTTP 信令。
const p2pMqttUrls = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
const P2P_GRACE = 12000; // WebRTC 短暂断开（切网络 / 后台挂起 / Wi-Fi 抖动）的宽限时间，超过才判定掉线
const p2pIceDefault = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.qq.com:3478' }, { urls: 'stun:stun.miwifi.com:3478' }, { urls: 'stun:stun.chat.bilibili.com:3478' },
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' },
  ], relayOnly: false,
};
const p2pIceNow = () => (typeof window !== 'undefined' && window.__p2pIce) || p2pIceDefault;
const p2pHash = (s) => {
  let a = 0x811c9dc5 >>> 0, b = 0x1b873593 >>> 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x85ebca6b) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
};
const p2pRoomHash = (code) => p2pHash('omc-room-' + String(code || '').toUpperCase());
const p2pTopicHost = (code) => 'omc2/r/' + p2pRoomHash(code) + '/h';
const p2pTopicGuest = (code, pid) => 'omc2/r/' + p2pRoomHash(code) + '/g/' + pid;
const p2pTopicLobby = (code) => 'omc2/lobby/' + p2pRoomHash(code);
// 公共 MQTT 代理普遍不支持 retained 消息（实测 EMQX 公共服收不到订阅前的保留公告），所以大厅用“查询-应答”：
// 找房的人往 ask 主题发一个临时 nonce，所有还开着的公开房主各自回答一条到 ans/<nonce>/<房间哈希>。
const p2pTopicLobbyAsk = () => 'omc2/lobby/ask';
const p2pTopicLobbyAns = (nonce, code) => 'omc2/lobby/ans/' + nonce + '/' + p2pRoomHash(code);
const p2pTopicLobbyAnsWild = (nonce) => 'omc2/lobby/ans/' + nonce + '/+';
const p2pRoomCard = (code, o, players) => ({ t: 'room', code, name: String(o.title || o.name || '联机房间').slice(0, 32), owner: String(o.owner || '房主').slice(0, 24), players: (players | 0) || 1, max: o.max || 4, gamemode: o.mode || 'survival', flat: !!o.flat, at: Date.now() });
let p2pLocalCD = null; // 原版 Game.prototype.changeDimension（补丁 IIFE 里赋值，客人本地切维度直接调用）
// 房间维度 id：原版三主维度 + 数据包启用的自定义维度；其余未知值回退主世界
function p2pNormDim(d) {
  d = String(d == null ? '' : d);
  if (d === 'overworld' || d === 'nether' || d === 'end') return d;
  if (typeof DataPacks !== 'undefined' && DataPacks.dimensions && DataPacks.dimensions[d]) return d;
  return 'overworld';
}
const p2pMakeCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 6; i++) s += A[(Math.random() * A.length) | 0]; return s; };
const p2pGenPid = () => 'g' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
const p2pUtf8 = (s) => new TextEncoder().encode(s);
const p2pUtf8Dec = new TextDecoder();
function p2pMqttConcat(a, b) { const out = new Uint8Array(a.length + b.length); out.set(a, 0); out.set(b, a.length); return out; }
function p2pMqttStr(s) { const b = p2pUtf8(s), out = new Uint8Array(2 + b.length); out[0] = b.length >> 8; out[1] = b.length & 255; out.set(b, 2); return out; }
function p2pMqttPacket(type, flags, body) {
  const a = []; let n = body.length;
  do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; a.push(d); } while (n > 0);
  const out = new Uint8Array(1 + a.length + body.length);
  out[0] = (type << 4) | flags; out.set(a, 1); out.set(body, 1 + a.length);
  return out;
}
function p2pMqttConnectPkt(cid) {
  return p2pMqttPacket(1, 0, p2pMqttConcat(p2pMqttConcat(p2pMqttStr('MQTT'), new Uint8Array([4, 0x02, 0, 45])), p2pMqttStr(cid)));
}
function p2pMqttSubPkt(pid, topic) {
  return p2pMqttPacket(8, 2, p2pMqttConcat(p2pMqttConcat(new Uint8Array([pid >> 8, pid & 255]), p2pMqttStr(topic)), new Uint8Array([0])));
}
function p2pMqttPubPkt(topic, payload, retain) {
  const b = typeof payload === 'string' ? p2pUtf8(payload) : (payload || new Uint8Array(0));
  return p2pMqttPacket(3, retain ? 1 : 0, p2pMqttConcat(p2pMqttStr(topic), b));
}
// 最小 MQTT 3.1.1 客户端（只做 CONNECT / SUBSCRIBE / PUBLISH QoS0 / PINGREQ）
class P2PMqttConn {
  constructor(url) {
    this.url = url; this.ws = null; this.ok = false; this.userClosed = false; this.buf = new Uint8Array(0);
    this.nextPid = 1; this.lastRx = 0; this.pingTimer = null; this.onMsg = null; this.onDown = null;
    this.cid = 'omc' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  }
  connect(timeoutMs) {
    return new Promise((res, rej) => {
      let done = false, ws;
      const fin = (err) => { if (done) return; done = true; clearTimeout(to); if (err) { try { ws && ws.close(); } catch (e) { } rej(err); } else res(); };
      const to = setTimeout(() => fin(new Error('信令连接超时')), timeoutMs || 5000);
      try { ws = new WebSocket(this.url, ['mqtt']); } catch (e) { clearTimeout(to); rej(e); return; }
      this.ws = ws; ws.binaryType = 'arraybuffer';
      ws.onopen = () => { try { ws.send(p2pMqttConnectPkt(this.cid)); } catch (e) { fin(e); } };
      ws.onerror = () => { };
      ws.onclose = () => {
        const wasOk = this.ok; this.ok = false; this.stopPing();
        if (!done) { fin(new Error('信令连接失败')); return; }
        if (!this.userClosed && wasOk && this.onDown) { try { this.onDown(); } catch (e) { } }
      };
      ws.onmessage = (ev) => {
        this.lastRx = Date.now();
        let chunk;
        try {
          if (ev.data instanceof ArrayBuffer) chunk = new Uint8Array(ev.data);
          else if (ArrayBuffer.isView(ev.data)) chunk = new Uint8Array(ev.data.buffer, ev.data.byteOffset, ev.data.byteLength);
          else if (typeof ev.data === 'string') chunk = p2pUtf8(ev.data);
          else return;
        } catch (e) { return; }
        if (!chunk.length) return;
        this.buf = this.buf.length ? p2pMqttConcat(this.buf, chunk) : chunk;
        let off = 0; const buf = this.buf;
        while (buf.length - off >= 2) {
          const first = buf[off], type = first >> 4, flags = first & 15;
          let mul = 1, len = 0, i = off + 1, byte = 0, nb = 0, more = true;
          while (more && nb < 4) {
            if (i >= buf.length) { len = -1; break; }
            byte = buf[i++]; len += (byte & 127) * mul; mul *= 128; nb++; more = (byte & 128) !== 0;
          }
          if (len < 0) break;
          if (buf.length - i < len) break;
          const body = buf.subarray(i, i + len); off = i + len;
          if (type === 2) { // CONNACK
            if (body[1] === 0) { this.ok = true; this.startPing(); fin(); } else fin(new Error('信令服务器拒绝连接'));
          } else if (type === 3 && len >= 2) { // PUBLISH
            const tl = (body[0] << 8) | body[1];
            if (2 + tl > len) continue;
            const topic = p2pUtf8Dec.decode(body.subarray(2, 2 + tl));
            const skip = ((flags >> 1) & 3) > 0 ? 2 : 0;
            const pl = body.subarray(2 + tl + skip);
            if (this.onMsg) { try { this.onMsg(topic, p2pUtf8Dec.decode(pl)); } catch (e) { } }
          }
        }
        if (off > 0) this.buf = off >= buf.length ? new Uint8Array(0) : buf.slice(off);
      };
    });
  }
  startPing() {
    this.stopPing(); this.lastRx = Date.now();
    this.pingTimer = setInterval(() => {
      if (!this.ok || !this.ws) return;
      if (Date.now() - this.lastRx > 50000) { try { this.ws.close(); } catch (e) { } return; } // 死连接：关掉触发重连
      try { this.ws.send(new Uint8Array([0xc0, 0])); } catch (e) { }
    }, 20000);
  }
  stopPing() { if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; } }
  sub(topic) { if (this.ok && this.ws && this.ws.readyState === 1) { try { this.ws.send(p2pMqttSubPkt(this.nextPid++ & 0xffff, topic)); } catch (e) { } } }
  pub(topic, payload, retain) { if (this.ok && this.ws && this.ws.readyState === 1) { try { this.ws.send(p2pMqttPubPkt(topic, payload, !!retain)); return true; } catch (e) { } } return false; }
  close() { this.userClosed = true; this.ok = false; this.stopPing(); try { this.ws && this.ws.close(); } catch (e) { } }
}
// 房间信令公共层：连接、断线重连、订阅、发布
class P2PSigBase {
  constructor() { this.conn = null; this.topics = new Set(); this.closed = false; this.urlIdx = 0; this.reconnecting = false; this.rtTO = null; this.onMsg = null; this.onReconnect = null; }
  async connect() {
    let lastErr = null;
    for (let i = 0; i < p2pMqttUrls.length; i++) {
      const idx = (this.urlIdx + i) % p2pMqttUrls.length, c = new P2PMqttConn(p2pMqttUrls[idx]);
      try { await c.connect(4500); this.urlIdx = idx; this.conn = c; this.hook(c); p2pEv('信令已连接：' + p2pMqttUrls[idx]); return; }
      catch (e) { lastErr = e; try { c.close(); } catch (x) { } }
    }
    throw lastErr || new Error('连不上联机信令服务器');
  }
  hook(c) {
    c.onMsg = (topic, text) => {
      if (this.closed) return;
      let m; try { m = JSON.parse(text); } catch (e) { return; }
      if (!m || typeof m !== 'object') return;
      if (this.handleTopic && this.handleTopic(topic, m)) return;
      if (this.onMsg) { try { this.onMsg(m); } catch (e) { console.warn('p2p sig', e); } }
    };
    c.onDown = () => { if (!this.closed) { p2pEv('信令连接断开，正在重连…'); this.reconnect(); } };
  }
  reconnect() {
    if (this.closed || this.reconnecting) return;
    this.reconnecting = true;
    const attempt = () => {
      if (this.closed) { this.reconnecting = false; return; }
      const c = new P2PMqttConn(p2pMqttUrls[this.urlIdx]);
      c.connect(5000).then(() => {
        if (this.closed) { c.close(); return; }
        this.conn = c; this.hook(c);
        for (const t of this.topics) c.sub(t);
        this.reconnecting = false;
        p2pEv('信令已重连');
        if (this.onReconnect) { try { this.onReconnect(); } catch (e) { } }
      }).catch(() => { if (!this.closed) this.rtTO = setTimeout(attempt, 1500 + Math.random() * 1500); });
    };
    this.rtTO = setTimeout(attempt, 600);
  }
  sub(t) { this.topics.add(t); if (this.conn) this.conn.sub(t); }
  pub(t, m, retain) { if (!this.conn) return false; return this.conn.pub(t, typeof m === 'string' ? m : JSON.stringify(m), retain); }
  close() { this.closed = true; clearTimeout(this.rtTO); try { this.conn && this.conn.close(); } catch (e) { } }
}
// 房主侧：订阅房间收件箱（peer 公告 / signal / bye）；公开房间时定时刷新大厅公告
class MqttHostSig extends P2PSigBase {
  constructor() { super(); this.code = ''; this.opts = {}; this.peerIds = null; this.playersFn = null; this.lobbyTimer = null; }
  async open(code, opts) {
    this.code = code; this.opts = Object.assign({}, opts || {});
    await this.connect();
    this.sub(p2pTopicHost(code));
    this.sub(p2pTopicLobbyAsk());
    this.lobbyTimer = setInterval(() => this.updateLobby(), 15000);
    this.updateLobby();
  }
  onReconnect() { this.updateLobby(); }
  roomCard() { return p2pRoomCard(this.code, Object.assign({}, this.opts, { owner: this.opts.owner || '房主' }), this.playersFn ? this.playersFn() : 1); }
  // 有人在多人列表刷新：只要这个公开房还开着（连接在线）就回一张房间卡片
  handleTopic(topic, m) {
    if (topic === p2pTopicLobbyAsk() && m.t === 'ask' && typeof m.n === 'string' && m.n.length >= 4) {
      if (this.opts.public && this.conn && this.conn.ok) {
        const card = this.roomCard(); card.t = 'room';
        this.pub(p2pTopicLobbyAns(m.n, this.code), card);
      }
      return true;
    }
    return false;
  }
  updateLobby(o) {
    if (o) this.opts = Object.assign(this.opts, o);
    const code = this.code; if (!code || !this.conn) return;
    // 兼容支持 retained 的代理：顺手留一份公告；关闭公开时清掉
    if (!this.opts.public) { this.pub(p2pTopicLobby(code), '', true); return; }
    this.pub(p2pTopicLobby(code), this.roomCard(), true);
  }
  signal(to, data) { this.pub(p2pTopicGuest(this.code, to), { t: 'signal', from: 'host', data }); }
  gone(id) { this.pub(p2pTopicGuest(this.code, id), { t: 'gone', id }); }
  close() {
    if (this.closed) return;
    const code = this.code; this.closed = true;
    clearInterval(this.lobbyTimer); clearTimeout(this.rtTO);
    try {
      if (this.opts.public && this.conn) this.conn.pub(p2pTopicLobby(code), '', true);
      if (this.peerIds && this.conn) for (const id of this.peerIds()) this.conn.pub(p2pTopicGuest(code, id), JSON.stringify({ t: 'closed' }));
    } catch (e) { }
    const c = this.conn;
    if (c) setTimeout(() => { try { c.close(); } catch (e) { } }, 250); // 留点时间把公告 / 关闭通知发出去
  }
}
// 房客侧：订阅自己的收件箱，持续向房主公告自己直到收到房主的信号
class MqttGuestSig extends P2PSigBase {
  constructor() { super(); this.code = ''; this.pid = ''; this.name = ''; this.annTimer = null; this.gotHost = false; }
  async join(code, name, pid) {
    this.code = code; this.pid = pid; this.name = name;
    await this.connect();
    this.sub(p2pTopicGuest(code, pid));
    this.announce();
    this.annTimer = setInterval(() => { if (!this.gotHost && !this.closed) this.announce(); }, 2200);
  }
  announce() { this.pub(p2pTopicHost(this.code), { t: 'peer', id: this.pid, name: this.name }); }
  onReconnect() {
    this.gotHost = false; this.announce();
    if (!this.annTimer) this.annTimer = setInterval(() => { if (!this.gotHost && !this.closed) this.announce(); }, 2200);
  }
  hostFound() { this.gotHost = true; if (this.annTimer) { clearInterval(this.annTimer); this.annTimer = null; } }
  signal(data) { this.pub(p2pTopicHost(this.code), { t: 'signal', from: this.pid, data }); }
  leave() {
    if (this.closed) return;
    this.closed = true; clearInterval(this.annTimer); clearTimeout(this.rtTO);
    try { if (this.conn) this.conn.pub(p2pTopicHost(this.code), JSON.stringify({ t: 'bye', id: this.pid })); } catch (e) { }
    const c = this.conn; if (c) setTimeout(() => { try { c.close(); } catch (e) { } }, 200);
  }
  close() { this.closed = true; clearInterval(this.annTimer); clearTimeout(this.rtTO); try { this.conn && this.conn.close(); } catch (e) { } }
}
// 公开房间列表：订阅大厅通配主题，收集各家房主定时刷新的公告（60 秒内有效）
async function p2pMqttPublicRooms(timeoutMs) {
  const conn = new P2PMqttConn(p2pMqttUrls[0]);
  try { await conn.connect(4000); } catch (e) { try { conn.close(); } catch (x) { } throw e; }
  const out = new Map();
  conn.onMsg = (topic, text) => {
    if (topic.indexOf('omc2/lobby/') !== 0) return;
    try {
      const j = JSON.parse(text);
      if (j && j.code && j.t !== 'ask' && Date.now() - (j.at || 0) < 60000) out.set(String(j.code).toUpperCase(), { code: String(j.code).toUpperCase(), name: String(j.name || ''), owner: String(j.owner || ''), players: j.players | 0 || 1, max: j.max | 0 || 4, gamemode: j.gamemode || 'survival', flat: !!j.flat });
    } catch (e) { }
  };
  const nonce = Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  conn.sub('omc2/lobby/+');
  conn.sub(p2pTopicLobbyAnsWild(nonce));
  // 等订阅生效（SUBACK）再发查询，否则应答可能早于订阅到达
  await new Promise((r) => setTimeout(r, 90));
  conn.pub(p2pTopicLobbyAsk(), JSON.stringify({ t: 'ask', n: nonce }));
  await new Promise((r) => setTimeout(r, timeoutMs || 1600));
  try { conn.close(); } catch (e) { }
  return [...out.values()].sort((a, b) => (b.players - a.players) || String(a.code).localeCompare(String(b.code))).slice(0, 40);
}

// ---- TinyMC 联机信令（WebSocket /p2p）与同连接中转 -------------------------------------------------------------
// 与 TinyMC 的 server.js 协议一致：房主/房客各开一条 WebSocket，服务器撮合房间并转发 SDP/ICE；
// WebRTC 打洞不上（对称 NAT / 封 UDP）时，客人发 relay_req，双方改用同一连接上的 rly 帧中转。
// 地址取 NET_CONFIG.p2p（默认 TinyMC 服务器）或页面参数 ?p2p=wss://...；留空则不启用。
const p2pTinyBase = () => {
  try {
    const q = new URLSearchParams(location.search), own = q.get('p2p') || q.get('rooms');
    const c = own || (window.NET_CONFIG && (NET_CONFIG.p2p || NET_CONFIG.roomsP2P)) || '';
    return typeof c === 'string' ? c.trim().replace(/\/+$/, '') : '';
  } catch (e) { return ''; }
};
const p2pTinyWsUrl = () => {
  const b = p2pTinyBase(); if (!b) return '';
  const u = b.replace(/^http/i, 'ws');
  return /\/p2p$/i.test(u) ? u : u + '/p2p';
};
const p2pTinyHttpBase = () => {
  const b = p2pTinyBase(); if (!b) return '';
  return b.replace(/^ws/i, 'http').replace(/\/p2p$/i, '');
};
// 联机方式：auto = TinyMC 优先、不在 TinyMC 时回退经典信令；tinymc = 仅 TinyMC；classic = 仅公共 MQTT/HTTP。
// 选择记在本机 localStorage，页面参数 ?p2pMode=auto|tinymc|classic 可临时覆盖。
const P2P_MODE_KEY = 'opusmc-p2p-mode-v2'; // 20261223h：旧默认自动不再沿用，改版后默认「经典」
const p2pMode = () => {
  try {
    const q = new URLSearchParams(location.search);
    const qv = q.get('p2pMode') || q.get('p2pmode');
    if (qv === 'tinymc' || qv === 'classic' || qv === 'auto') return qv;
    const v = localStorage.getItem(P2P_MODE_KEY);
    if (v === 'tinymc' || v === 'classic' || v === 'auto') return v;
  } catch (e) { }
  try { const c = window.NET_CONFIG && NET_CONFIG.p2pMode; if (c === 'tinymc' || c === 'classic' || c === 'auto') return c; } catch (e) { }
  return 'classic';
};
const p2pSetMode = (m) => {
  m = (m === 'tinymc' || m === 'classic') ? m : 'auto';
  try { localStorage.setItem(P2P_MODE_KEY, m); } catch (e) { }
  return m;
};
const p2pCycleMode = () => {
  const seq = ['classic', 'auto', 'tinymc'];
  return p2pSetMode(seq[(seq.indexOf(p2pMode()) + 1) % seq.length]);
};
const p2pModeLabel = (m) => { m = m || p2pMode(); return m === 'classic' ? '经典' : m === 'tinymc' ? 'TinyMC' : '自动'; };
const p2pModeShort = (m) => { m = m || p2pMode(); return m === 'classic' ? '经典' : m === 'tinymc' ? 'Tiny' : '自动'; };
const p2pModeTip = (m) => {
  m = m || p2pMode();
  return m === 'auto'
    ? ['自动：优先用 TinyMC 服务器（和 B站官方 TinyMC 页互通，打洞失败自动中转）', 'TinyMC 官方服务器连不上时自动回退公共 MQTT / HTTP 备用通道（OpusMC 之间照常联机）', '点一下切换：仅 TinyMC / 仅经典']
    : m === 'tinymc'
      ? ['TinyMC：优先用 TinyMC 服务器（和 B站官方 TinyMC 页互通）', '官方服务器抽风 / 连不上时自动改用备用联机通道，OpusMC 玩家之间照常联机（邀请码不变）', '点一下切换：仅经典']
      : ['仅经典：只用公共 MQTT + 旧版 HTTP 信令', '不连接 TinyMC 服务器；B站官方 TinyMC 页面无法加入经典房间', '要邀请官方 TinyMC 玩家，请切成 自动 或 TinyMC', '点一下切换：自动（TinyMC 优先）'];
};
const p2pTinyEnabled = () => p2pMode() !== 'classic' && !!p2pTinyWsUrl();
// TinyMC 信令服务器在部分网络下握手会慢、偶尔断开：短暂重试后再决定是否回退，避免把 TinyMC 房间误开成经典房间。
const p2pTinyRetryable = (e) => !(e && e.permanent);
const P2PTINY_OPEN_TO = 7000; // 官方 TinyMC 信令握手超时（崩溃循环的服务器冷启动要 2~5 秒，7 秒等不到就换路）
async function p2pTinyRetry(fn, tries, onRetry) {
  let last = null;
  for (let i = 1; i <= tries; i++) {
    try { return await fn(i); }
    catch (e) {
      last = e;
      if (!p2pTinyRetryable(e) || i >= tries) throw e;
      try { if (onRetry) onRetry(e, i, tries); } catch (_) { }
      await new Promise((r) => setTimeout(r, 500 * i));
    }
  }
  throw last;
}
const p2pTinyIce = (ice) => {
  if (!ice) return p2pIceNow();
  const out = [], seen = new Set();
  const add = (s) => {
    if (!s) return;
    const raw = Array.isArray(s.urls) ? s.urls : [s.urls];
    const urls = raw.filter((u) => typeof u === 'string' && u);
    if (!urls.length) return;
    const key = urls.slice().sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    out.push(Object.assign({}, s, { urls: Array.isArray(s.urls) ? urls : urls[0] }));
  };
  for (const s of (ice.iceServers || [])) add(s);
  // TinyMC 默认只给 Google STUN；国内网络补上 QQ / 小米 / B站 STUN，更容易打洞直连（不塞旧 TURN）。
  if (!ice.relayOnly) for (const s of p2pIceDefault.iceServers) {
    const u = Array.isArray(s.urls) ? s.urls.join(' ') : String(s.urls || '');
    if (/^stun:/i.test(u)) add(s);
  }
  return { iceServers: out, relayOnly: !!ice.relayOnly };
};
function p2pTinyB64Enc(u8) {
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
  return btoa(s);
}
function p2pTinyB64Dec(str) {
  const bin = atob(str), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
class P2PTinyRelayLink {
  constructor(ws, to, onMsg) { this.ws = ws; this.to = to || null; this.onMsg = onMsg; this.isRelay = true; this.closed = false; }
  maxSize() { return 48 * 1024; } // 与 TinyMC 客户端一致；base64 后约 64KB，避免大帧卡主线程
  bulkOpen() { return false; }
  // 返回 WebSocket 线上实际排队字节数（base64 已膨胀 4/3，不能除以 4）
  backlog() { return this.ws && this.ws.bufferedAmount ? this.ws.bufferedAmount : 0; }
  checkAlive() { }
  send(o) {
    const ws = this.ws;
    if (this.closed || !ws || ws.readyState !== 1) return false;
    // 硬上限防止长时间断网时把内存撑爆；正常方块/控制消息优先于大块快照放行
    if ((ws.bufferedAmount || 0) > (4 << 20)) return false;
    const data = o instanceof Uint8Array || typeof o === 'string' ? o : JSON.stringify(o);
    if (p2pBytes(data) > this.maxSize()) { console.warn('p2p relay: message too large', o && o.t, p2pBytes(data)); return false; }
    let k = 'b', bytes;
    if (data instanceof Uint8Array) bytes = data;
    else { k = 's'; bytes = new TextEncoder().encode(data); }
    const m = { t: 'rly', k, d: p2pTinyB64Enc(bytes) };
    if (this.to) m.to = this.to;
    try { ws.send(JSON.stringify(m)); return true; } catch (e) { return false; }
  }
  sendBulk(o) {
    const ws = this.ws;
    if (this.closed || !ws || ws.readyState !== 1) return false;
    // 中转就一条 WebSocket：给大块数据单独限流，避免区块/快照把控制消息和操作卡在后面
    if ((ws.bufferedAmount || 0) > (1 << 20)) return false;
    return this.send(o);
  }
  deliver(m) {
    if (this.closed || !m || typeof m.d !== 'string') return;
    let bytes; try { bytes = p2pTinyB64Dec(m.d); } catch (e) { return; }
    if (m.k === 'b') { try { this.onMsg(bytes); } catch (e) { } return; }
    try { this.onMsg(JSON.parse(new TextDecoder().decode(bytes))); } catch (e) { }
  }
  close() { this.closed = true; }
}
class P2PTinyHostSig {
  constructor() {
    this.ws = null; this.code = ''; this.ice = null; this.closed = false;
    this.onPeer = null; this.onSignal = null; this.onRelayReq = null; this.onRelayData = null; this.onGone = null; this.onClosed = null;
  }
  open(code, name) {
    return new Promise((res, rej) => {
      const url = p2pTinyWsUrl(); if (!url) { rej(new Error('没有配置 TinyMC 联机地址')); return; }
      let done = false;
      const ws = this.ws = new WebSocket(url);
      const fail = (why, permanent) => { if (done) return; done = true; clearTimeout(timer); try { ws.close(); } catch (e) { } const err = new Error(why || '连不上 TinyMC 联机服务器'); if (permanent) err.permanent = true; rej(err); };
      const timer = setTimeout(() => fail('TinyMC 联机服务器连接超时'), P2PTINY_OPEN_TO);
      ws.onopen = () => {
        try {
          ws.send(JSON.stringify({ t: 'host', code: code || '', token: (typeof Account !== 'undefined' && Account.loggedIn && !Account.isLocal && Account.token) || undefined, name: name || 'Host' }));
        } catch (e) { fail(e && e.message); }
      };
      ws.onerror = () => { if (!done) fail('连不上 TinyMC 联机服务器'); };
      ws.onclose = () => {
        this.dead = true;
        if (!done) { fail('TinyMC 联机服务器关闭了连接'); return; }
        if (!this.closed && this.onClosed) this.onClosed('联机信令连接断开');
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === 'hosted') { done = true; clearTimeout(timer); this.code = m.code || code; this.ice = m.ice || null; res(m); }
        else if (m.t === 'error') { if (!done) fail(m.reason || m.error || '房间服务出错', true); }
        else if (m.t === 'peer') { this.onPeer && this.onPeer(String(m.id), String(m.name || 'Guest'), !!m.admin); }
        else if (m.t === 'signal') { this.onSignal && this.onSignal(String(m.from), m.data); }
        else if (m.t === 'relay_req') { this.onRelayReq && this.onRelayReq(String(m.from)); }
        else if (m.t === 'rly') { this.onRelayData && this.onRelayData(String(m.from), m); }
        else if (m.t === 'gone') { this.onGone && this.onGone(String(m.id)); }
        else if (m.t === 'closed') { this.onClosed && this.onClosed(m.reason || '房间已关闭'); }
      };
    });
  }
  signal(to, data) { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'signal', to, data })); } catch (e) { } }
  leave(id) { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'leave', id })); } catch (e) { } }
  close() { this.closed = true; try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'leave' })); } catch (e) { } try { this.ws && this.ws.close(); } catch (e) { } }
}
class P2PTinyGuestSig {
  constructor() {
    this.ws = null; this.code = ''; this.host = ''; this.admin = false; this.ice = null; this.closed = false;
    this.onSignal = null; this.onRelayData = null; this.onClosed = null;
  }
  join(code, name) {
    return new Promise((res, rej) => {
      const url = p2pTinyWsUrl(); if (!url) { rej(new Error('没有配置 TinyMC 联机地址')); return; }
      let done = false;
      const ws = this.ws = new WebSocket(url);
      const fail = (why, permanent) => { if (done) return; done = true; clearTimeout(timer); try { ws.close(); } catch (e) { } const err = new Error(why || '连不上 TinyMC 联机服务器'); if (permanent) err.permanent = true; rej(err); };
      const timer = setTimeout(() => fail('TinyMC 联机服务器连接超时'), P2PTINY_OPEN_TO);
      ws.onopen = () => {
        try { ws.send(JSON.stringify({ t: 'join', code, token: (typeof Account !== 'undefined' && Account.loggedIn && !Account.isLocal && Account.token) || undefined, name })); }
        catch (e) { fail(e && e.message); }
      };
      ws.onerror = () => { if (!done) fail('连不上 TinyMC 联机服务器'); };
      ws.onclose = () => {
        this.dead = true;
        if (!done) { fail('TinyMC 联机服务器关闭了连接'); return; }
        if (!this.closed && this.onClosed) this.onClosed('联机信令连接断开', true);
      };
      ws.onmessage = (ev) => {
        let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
        if (!m || typeof m !== 'object') return;
        if (m.t === 'joined') { done = true; clearTimeout(timer); this.host = m.host || 'Host'; this.admin = !!m.admin; this.ice = m.ice || null; res(m); }
        else if (m.t === 'error') { if (!done) fail(m.reason || m.error || '进房失败', true); else this.onClosed && this.onClosed(m.reason || m.error || '房间出错'); }
        else if (m.t === 'signal') { this.onSignal && this.onSignal(m.data); }
        else if (m.t === 'rly') { this.onRelayData && this.onRelayData(m); }
        else if (m.t === 'closed') { this.onClosed && this.onClosed(m.reason || '房主关闭了房间', false); }
        else if (m.t === 'gone') { this.onClosed && this.onClosed('房主把你移出了房间', false); }
      };
    });
  }
  signal(data) { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'signal', data })); } catch (e) { } }
  relayReq() { try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'relay_req' })); } catch (e) { } }
  leave() { this.closed = true; try { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ t: 'leave' })); } catch (e) { } try { this.ws && this.ws.close(); } catch (e) { } }
  close() { this.closed = true; try { this.ws && this.ws.close(); } catch (e) { } }
}

// ---- 联机事件日志（联机调试面板显示最近事件：连接/掉线/ICE 重启/维度切换/重连）----
const P2P_LOG = [];
function p2pEv(text) {
  try {
    P2P_LOG.push({ t: Date.now(), s: String(text) });
    if (P2P_LOG.length > 200) P2P_LOG.splice(0, P2P_LOG.length - 200);
    if (typeof window !== 'undefined') window.__p2pLog = P2P_LOG;
  } catch (e) { }
}

// ---- the matchmaking socket and one peer connection ----
class P2PLink {
  constructor(ice, onMsg, onState) {
    this.ice = ice || p2pIceDefault; this.onMsg = onMsg; this.onState = onState; this.pending = [];
    this.dc = null; this.bulk = null; this.closedByUs = false; this.dropSince = 0; this.restartTries = 0; this.lastRestartAt = 0; this.stateTO = null; this.canRestart = false; this.sendSignal = null;
    // 联机调试用统计：收发消息数/字节（分主通道和 bulk 通道）、最近收包时间、候选地址类型
    this.stat = { txN: 0, rxN: 0, txB: 0, rxB: 0, txBN: 0, rxBN: 0, txBB: 0, rxBB: 0, lastRx: 0, lastTx: 0, start: performance.now() };
    this.candTypes = {}; this.remoteCandTypes = {}; this.lastState = ''; this.lastReviveAt = 0; this.revives = 0;
  }
  make(sendSignal) {
    this.sendSignal = sendSignal;
    const pc = this.pc = new RTCPeerConnection({ iceServers: this.ice.iceServers || [], iceTransportPolicy: this.ice.relayOnly ? 'relay' : 'all' });
    pc.onicecandidate = (e) => {
      if (!e.candidate) return;
      const t = e.candidate.type || '?'; this.candTypes[t] = (this.candTypes[t] || 0) + 1;
      sendSignal({ cand: e.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => this.onPcState();
    pc.oniceconnectionstatechange = () => this.onPcState();
    return pc;
  }
  // 连接状态：短暂 disconnected 不再立刻断开，宽限 P2P_GRACE 毫秒并尝试 ICE 重启（换一条候选路径），真的恢复不了才报掉线
  onPcState() {
    if (this.closedByUs || !this.pc) return;
    clearTimeout(this.stateTO); this.stateTO = null;
    const pc = this.pc, cs = pc.connectionState || '', is = pc.iceConnectionState || '';
    const st = cs + '/' + is;
    if (st !== this.lastState) {
      if (st.includes('failed') || st.includes('disconnected')) p2pEv('连接状态：' + st);
      this.lastState = st;
    }
    if (cs === 'connected' || is === 'connected' || is === 'completed') { this.dropSince = 0; this.restartTries = 0; return; }
    if (cs === 'closed') { this.onState('closed'); return; }
    const bad = cs === 'failed' || cs === 'disconnected' || is === 'failed' || is === 'disconnected';
    if (!bad) return;
    if (!this.dropSince) this.dropSince = performance.now();
    const elapsed = performance.now() - this.dropSince;
    if (this.canRestart && elapsed > 1500 && (this.restartTries || 0) < 3 && performance.now() - this.lastRestartAt > 4000) this.restartIce();
    if (elapsed >= P2P_GRACE) { this.onState((cs === 'failed' || is === 'failed') ? 'failed' : 'disconnected'); return; }
    this.stateTO = setTimeout(() => this.onPcState(), Math.min(1000, Math.max(100, P2P_GRACE - elapsed + 50)));
  }
  restartIce() {
    const pc = this.pc; if (!pc || !this.sendSignal || this.closedByUs) return;
    p2pEv('尝试 ICE 重启（第 ' + ((this.restartTries || 0) + 1) + ' 次）');
    this.lastRestartAt = performance.now(); this.restartTries = (this.restartTries || 0) + 1;
    try { if (pc.restartIce) pc.restartIce(); } catch (e) { }
    pc.createOffer({ iceRestart: true }).then((o) => pc.setLocalDescription(o)).then(() => { if (this.sendSignal && pc.localDescription) this.sendSignal({ sdp: pc.localDescription.toJSON() }); }).catch(() => { });
  }
  _rx(e) {
    const d = e.data, n = typeof d === 'string' ? d.length : (d && d.byteLength) || 0, t = performance.now();
    this.stat.rxN++; this.stat.rxB += n; this.stat.lastRx = t;
    try { this.onMsg(typeof d === 'string' ? JSON.parse(d) : new Uint8Array(d)); } catch (err) { console.warn('p2p message', err); }
  }
  wire(dc) {
    this.dc = dc; dc.binaryType = 'arraybuffer';
    dc.onopen = () => { this.dropSince = 0; this.restartTries = 0; this.stat.lastRx = performance.now(); p2pEv('主数据通道已打开'); this.onState('open'); };
    dc.onclose = () => { if (this.dc === dc && !this.closedByUs) { p2pEv('主数据通道关闭'); this.onState('closed'); } };
    dc.onmessage = (e) => this._rx(e);
  }
  // 第二条数据通道（bulk）：区块下载和大块补发走这里，不堵主通道上的状态、实体快照和方块改动
  wireBulk(dc) {
    this.bulk = dc; dc.binaryType = 'arraybuffer';
    dc.onopen = () => { p2pEv('bulk 数据通道已打开'); };
    dc.onclose = () => { /* 主通道负责报告断开；bulk 自己断开时 sendBulk 会回退主通道 */ };
    dc.onmessage = (e) => { const d = e.data, n = typeof d === 'string' ? d.length : (d && d.byteLength) || 0; this.stat.rxBN++; this.stat.rxBB += n; this.stat.lastRx = performance.now(); this._rx(e); };
  }
  async signal(d, sendSignal) {
    const pc = this.pc;
    if (!pc || !d) return;
    if (d.sdp) {
      await pc.setRemoteDescription(d.sdp);
      for (const c of this.pending) await pc.addIceCandidate(c).catch(() => { });
      this.pending = [];
      if (d.sdp.type === 'offer') { await pc.setLocalDescription(await pc.createAnswer()); sendSignal({ sdp: pc.localDescription.toJSON() }); }
    } else if (d.cand) {
      const m = / typ (\w+)/.exec(String(d.cand.candidate || '')); if (m) this.remoteCandTypes[m[1]] = (this.remoteCandTypes[m[1]] || 0) + 1;
      if (pc.remoteDescription) await pc.addIceCandidate(d.cand).catch(() => { }); else this.pending.push(d.cand);
    }
  }
  // the largest message the connection takes (256 KB between two Chromes; 64 KB assumed where the browser doesn't say).
  // A larger one threw out of dc.send ("larger than max-message-size", measured 11-03): out of welcome() the guest never
  // got in (a world whose chests and signs hold Chinese text: 150,000 characters are up to 450 KB), out of tick() no
  // guest after it got another snapshot
  maxSize() { const s = this.pc && this.pc.sctp; return Math.min(s && s.maxMessageSize > 0 ? s.maxMessageSize : 65536, 262144); }
  backlog() { return (this.dc ? this.dc.bufferedAmount : 0) + (this.bulk ? this.bulk.bufferedAmount : 0); }
  send(o) { return this.sendOn(this.dc, o); }
  bulkOpen() { return !!(this.bulk && this.bulk.readyState === 'open'); }
  sendBulk(o) { if (this.bulk && this.bulk.readyState === 'open') return this.sendOn(this.bulk, o, true); return this.sendOn(this.dc, o); }
  // o: an object (sent as JSON), its JSON already made, or bytes
  sendOn(dc, o, isBulk) {
    // 游戏主通道（移动/方块/聊天/实体）最多排 1 MB，块/元数据专用通道才允许 8 MB：否则主通道积压后操作延迟越来越久
    const bufLim = (isBulk || (this.bulk && dc === this.bulk)) ? (8 << 20) : (1 << 20);
    if (!dc || dc.readyState !== 'open') return false; if (dc.bufferedAmount > bufLim) return false;
    const data = o instanceof Uint8Array || typeof o === 'string' ? o : JSON.stringify(o);
    const n = p2pBytes(data);
    if (n > this.maxSize()) { console.warn('p2p: message too large', o && o.t, n); return false; }
    try {
      dc.send(data);
      this.stat.txN++; this.stat.txB += n; this.stat.lastTx = performance.now();
      if (isBulk || (this.bulk && dc === this.bulk)) { this.stat.txBN++; this.stat.txBB += n; }
      return true;
    } catch (e) { console.warn('p2p send', e); return false; }
  }
  // 看门狗（每 tick 调一次，很轻量）：数据通道开着但很久没收到任何包，先尝试 ICE 重启换路径；
  // 再久（45 秒）说明这条连接真的死了，报 disconnected，让上层掉线/重连逻辑处理
  checkAlive() {
    if (this.closedByUs || !this.pc) return;
    const dc = this.dc; if (!dc || dc.readyState !== 'open') return;
    const now = performance.now(), st = this.stat;
    const idle = now - (st.lastRx || st.start || now);
    if (idle > 18000 && now - this.lastReviveAt > 8000) {
      this.lastReviveAt = now; this.revives = (this.revives || 0) + 1;
      p2pEv('超过 ' + Math.round(idle / 1000) + ' 秒没收到数据，尝试恢复连接');
      if (this.canRestart && this.sendSignal) this.restartIce();
      else if (this.sendSignal) this.sendSignal({ ping: 1 });
    }
    if (idle > 45000) { p2pEv('看门狗判定连接超时'); this.onState('disconnected'); }
  }
  // 联机调试面板用的完整快照：连接状态、候选路径、RTT、收发统计
  async diag() {
    const out = {
      pc: this.pc ? (this.pc.connectionState || '') : '', ice: this.pc ? (this.pc.iceConnectionState || '') : '', gather: this.pc ? (this.pc.iceGatheringState || '') : '',
      dc: this.dc ? this.dc.readyState : '无', bulk: this.bulk ? this.bulk.readyState : '无', backlog: this.backlog(), maxSize: this.maxSize(),
      stat: Object.assign({}, this.stat), idle: this.stat.lastRx ? Math.max(0, Math.round(performance.now() - this.stat.lastRx)) : null,
      candTypes: Object.assign({}, this.candTypes), remoteCandTypes: Object.assign({}, this.remoteCandTypes),
      pair: null, selected: null, iceServers: (this.ice && this.ice.iceServers || []).length, relayOnly: !!(this.ice && this.ice.relayOnly),
    };
    try {
      if (this.pc && this.pc.getStats) {
        const rep = await this.pc.getStats(), all = new Map();
        if (rep && rep.forEach) rep.forEach((v, k) => all.set(k, v)); else if (rep) for (const k of Object.keys(rep)) all.set(k, rep[k]);
        let sel = null;
        for (const v of all.values()) if (v && v.type === 'transport' && v.selectedCandidatePairId) { sel = all.get(v.selectedCandidatePairId) || null; break; }
        if (!sel) for (const v of all.values()) if (v && v.type === 'candidate-pair' && (v.nominated || v.state === 'succeeded') && v.bytesSent !== undefined) { if (!sel || v.state === 'succeeded') sel = v; }
        if (sel) {
          const lc = all.get(sel.localCandidateId) || {}, rc = all.get(sel.remoteCandidateId) || {};
          out.pair = { state: sel.state || '', rtt: sel.currentRoundTripTime != null ? Math.round(sel.currentRoundTripTime * 1000) : null, sent: sel.bytesSent || 0, recv: sel.bytesReceived || 0, reqSent: sel.requestsSent || 0, respRecv: sel.responsesReceived || 0,
            outBitrate: sel.availableOutgoingBitrate ? Math.round(sel.availableOutgoingBitrate / 1000) : null };
          out.selected = { local: lc.candidateType || lc.type || '?', remote: rc.candidateType || rc.type || '?', proto: lc.protocol || rc.protocol || '?', relay: !!(lc.relayProtocol || rc.relayProtocol) };
        }
      }
    } catch (e) { }
    return out;
  }
  close() {
    this.closedByUs = true; clearTimeout(this.stateTO);
    try { this.dc && this.dc.close(); } catch (e) { } try { this.bulk && this.bulk.close(); } catch (e) { }
    try { this.pc && this.pc.close(); } catch (e) { }
  }
}

// ---- a guest's stand-in on the host: drawn like another player, hit by the host's mobs (the damage goes to the guest) ----
class GuestAvatar extends NetPlayer {
  constructor(game, peer, x, y, z) {
    super(game, x, y, z, peer.name);
    this.peer = peer; this.remote = true; this.alwaysTick = true; this.persistent = false; this.creative = false; this.spectator = false;
    this.netPos = [x, y, z]; this.lerpN = 0; this.tick = netEntityTick;
    // (before the guest's first state arrives: netEntityTick would turn yaw/bodyYaw by NaN if netYaw were undefined -
    //  the whole model then has a NaN matrix and was not drawn at all, only the name tag was left)
    this.netYaw = this.yaw; this.netHead = this.yaw; this.netPitch = 0;
    // (what mob code reads of "the player")
    const self = this;
    this.inv = { get held() { return self.heldId != null ? { id: self.heldId, count: 1, dmg: 0 } : null; }, get slots() { return [...new Array(36).fill(null), ...(self.armorItems || [null, null, null, null])]; }, armorPoints: () => 0, armorToughness: () => 0 };
  }
  eye() { return this.sneaking ? 1.27 : 1.62; }
  hurt(a, src) {
    if (this.creative || this.spectator || this.deadGuest) return false;
    const s = src || {}, from = s.attacker || s.entity || s.source;
    this.peer.link.send({ t: 'hurt', dmg: a, kind: s.type || 'mob', from: from && from.pos ? from.pos.map((v) => +v.toFixed(2)) : null, name: from && (from.name || from.type) });
    this.hurtTime = 10;
    return true;
  }
  isSavedEntity() { return false; }
}
(() => {
  // (avatars are never saved with the world, nor counted as mobs)
  const ise = Game.prototype.isSavedEntity;
  Game.prototype.isSavedEntity = function (e) { return e instanceof GuestAvatar || e.p2pMirror ? false : ise.call(this, e); };
})();

// ================================== the host ==================================
class LocalHost {
  constructor(g, code, opts = {}) { this.g = g; this.code = code; this.opts = opts || {}; this.max = this.opts.max || 4; this.public = this.opts.public !== false; this.title = this.opts.title || ''; this.allow3d = this.opts.allow3d !== false; this.peers = new Map(); this.nextEnt = 1; this.blocks = []; this.blockIdx = new Map(); this.snapTick = -1; this.snapRows = null; this.beSent = new Map(); this.bePending = new Map(); this.state = 'connecting'; this.chunkLists = new Map(); this.relay = null; this.pingSeq = 0; this.fastUntil = 0; this.msig = null; this.tinySig = null; this.sigMode = ''; this.dimSeq = 0; this._tinyClosing = false; this.locatorBar = true; this.radio = { on: false, st: 0 }; this._tinyReconnectTO = null; this._tinyReconnectStart = 0; }
  async open() {
    this.state = 'connecting';
    return this.openSignal();
  }
  // 中继房间：服务器替房主和客人转发所有数据，房主不需要公网 IP / 端口映射。
  openRelay() {
    return new Promise((res, rej) => {
      const ctrl = this.relay = new RelayControl();
      ctrl.onPeer = (id, name) => this.addRelayPeer(id, name);
      ctrl.onGone = (id) => this.dropPeer(id, '离开了');
      ctrl.onClosed = (why) => { if (this.state !== 'closed') { this.state = 'closed'; for (const p of this.peers.values()) p.link.close(); this.peers.clear(); this.g.ui.message('中继连接断开：' + why, '#FF8080'); } };
      ctrl.open(this.code, this.g.playerName || (Account.loggedIn && Account.name) || this.g.settings.netName || 'Host', this.opts)
        .then((j) => {
          this.code = j.code; this.pid = j.peerId; this.ice = j.ice; this.state = 'open';
          this.g.cheats = true;
          res();
        })
        .catch((e) => { this.state = 'closed'; rej(new Error(e.message || '连不上中继服务器')); });
    });
  }
  addRelayPeer(id, name) {
    if (this.peers.has(id)) return;
    const p = { id, name, avatar: null, state: null, look: null, joined: false, relay: true, latency: null, pingAt: 0, extChunk: false };
    let opened = false;
    p.link = this.relay.channel(id, (m) => this.onMsg(p, m), (st) => {
      if (st === 'open' && !opened) { opened = true; this.welcome(p); }
      if ((st === 'failed' || st === 'closed' || st === 'disconnected') && this.peers.get(id) === p) this.dropPeer(id, st === 'failed' ? '没连上（中继不通）' : '离开了');
    });
    this.peers.set(id, p);
    // (a peer that never opens its data channel: let go after 30s)
    setTimeout(() => { if (this.peers.get(id) === p && !p.joined) this.dropPeer(id, '没连上（中继不通）'); }, 30000);
  }
  bindTinyHostSig(sig) {
    sig.onPeer = (id, name, admin) => this.addPeer(id, name, admin);
    sig.onSignal = (from, data) => {
      const p = this.peers.get(from);
      if (p && p.link && p.link.signal) p.link.signal(data, (d) => this.sig(from, d)).catch((err) => console.warn('p2p signal', err));
    };
    sig.onRelayReq = (from) => { if (this.sigMode === 'ws' && this.tinySig === sig) this.switchRelay(from); };
    sig.onRelayData = (from, m) => { const p = this.peers.get(from); if (p && p.link && p.link.deliver) p.link.deliver(m); };
    sig.onGone = (id) => {
      const p = this.peers.get(id); if (!p) return;
      // TinyMC 的 gone 只说明房客的信令 WebSocket 断了；WebRTC 直连还在就保留，别把正常玩的人踢掉
      if (p.link && !p.link.isRelay && p.link.dc && p.link.dc.readyState === 'open') {
        p2pEv('房客信令连接断开，但 WebRTC 直连仍在线，保留房客');
        return;
      }
      this.dropPeer(id, '离开了', true);
    };
    sig.onClosed = (why) => {
      if (this.state === 'closed' || this._tinyClosing || this.sigMode !== 'ws' || this.tinySig !== sig) return;
      sig.closed = true;
      // 官方 TinyMC 服务器现在经常崩溃循环（刚 hosted 一两秒就被断开）：还没有房客真正连进来时，直接切备用联机通道（邀请码不变）
      const anyLive = [...this.peers.values()].some((p) => p.joined || (p.link && !p.link.isRelay && p.link.dc && p.link.dc.readyState === 'open'));
      if (!anyLive && p2pTinyEnabled()) { this.switchToClassicSignal(why || '联机信令连接断开').catch(() => { }); return; }
      if (this._tinyReconnectTO) return;
      if (!this._tinyReconnectStart) this._tinyReconnectStart = performance.now();
      p2pEv('TinyMC 信令连接断开，正在重连…');
      try { this.g.ui.message('联机信令断开，正在重连…已在房间里的直连朋友暂时不受影响', '#FFAA00'); } catch (e) { }
      this._tinyReconnectTO = setTimeout(() => { this._tinyReconnectTO = null; this.reconnectTiny(); }, 500);
    };
  }
  scheduleTinyReconnect(delay) {
    if (this.state === 'closed' || this._tinyClosing || this.sigMode !== 'ws') return;
    if (this._tinyReconnectTO) return;
    this._tinyReconnectTO = setTimeout(() => { this._tinyReconnectTO = null; this.reconnectTiny(); }, delay || 900);
  }
  async reconnectTiny() {
    if (this.state === 'closed' || this._tinyClosing || this.sigMode !== 'ws' || !p2pTinyEnabled()) return;
    if (!this._tinyReconnectStart) this._tinyReconnectStart = performance.now();
    if (performance.now() - this._tinyReconnectStart > 22000) {
      this._tinyReconnectStart = 0;
      p2pEv('TinyMC 信令重连超时');
      if (![...this.peers.values()].some((p) => p.joined) && p2pTinyEnabled()) { this.switchToClassicSignal('TinyMC 信令重连超时').catch(() => { }); return; }
      try { this.g.ui.message('联机信令断开，新玩家暂时无法加入；已在房间里的直连朋友不受影响', '#FFAA00'); } catch (e) { }
      return;
    }
    const sig = new P2PTinyHostSig(); this.bindTinyHostSig(sig);
    try {
      const m = await sig.open(this.code, this.hostName());
      if (this.state === 'closed' || this._tinyClosing) { try { sig.close(); } catch (e) { } return; }
      this.tinySig = sig; this.ice = p2pTinyIce(m.ice || this.ice);
      let rel = 0;
      // 服务器在宽限期内保留原房间和房客；把中转链路换到新 WebSocket 上即可恢复
      for (const p of this.peers.values()) if (p.link && p.link.isRelay && p.link.ws !== undefined) { p.link.ws = sig.ws; rel++; }
      this._tinyReconnectStart = 0;
      p2pEv('TinyMC 信令已重连' + (rel ? '（已恢复 ' + rel + ' 条中转）' : ''));
      try { this.g.ui.message('联机信令已重新连接', '#55FF55'); } catch (e) { }
    } catch (e) {
      if (this.state === 'closed' || this._tinyClosing) return;
      this.scheduleTinyReconnect(1000 + Math.floor(Math.random() * 600));
    }
  }
  // 房间信令：方式可选 auto（TinyMC 优先、不行回退 MQTT/HTTP）、tinymc（优先 TinyMC；官方服务器连不上或刚开好就掉线时自动改用备用联机通道）、classic（仅经典）。
  async openSignal() {
    const pmode = p2pMode(), tinyWs = p2pTinyWsUrl();
    this._tinyFallback = false;
    if (tinyWs && pmode !== 'classic') {
      const code = (String(this.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || p2pMakeCode()).slice(0, 8); // 官方 TinyMC 邀请码最多 8 位
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const sig = new P2PTinyHostSig(); this.bindTinyHostSig(sig);
        try {
          const m = await p2pTinyRetry(() => sig.open(code, this.hostName()), attempt === 0 ? 2 : 1, (e, i, n) => {
            p2pEv('TinyMC 联机服务器没响应，正在重试（' + (i + 1) + '/' + n + '）：' + (e && e.message || e));
            try { this.g.ui.message('TinyMC 联机服务器响应慢，正在重试…', '#FFD24A'); } catch (_) { }
          });
          if (sig.dead || (sig.ws && sig.ws.readyState > 1)) throw new Error('TinyMC 联机服务器刚连上就断开了');
          this.tinySig = sig; this.sigMode = 'ws'; this.code = sig.code || code;
          this.ice = p2pTinyIce(m.ice); this.state = 'open'; this.g.cheats = true;
          p2pEv('开房成功：' + this.code + '（TinyMC WebSocket 信令）');
          return;
        } catch (e) {
          lastErr = e;
          console.warn('p2p tinymc ws signaling:', e && e.message || e); this.tinySig = null; if (this.sigMode === 'ws') this.sigMode = '';
          if (this.state === 'closed') break;
          // 只有“连上了又被踢”才立刻再试一次；直接超时就别再耗时间，马上切备用通道
          if (!/刚连上就断/.test(e && e.message || '')) break;
        }
      }
      p2pEv('TinyMC 联机服务器连不上，已改用备用联机通道（公共 MQTT / HTTP 信令）：' + (lastErr && lastErr.message || lastErr));
      this._tinyFallback = true;
      try { this.g.ui.message('TinyMC 官方服务器暂时不可用，已自动改用备用联机通道（邀请码不变，OpusMC 玩家照常加入）', '#FFD24A'); } catch (_) { }
    }
    this.state = 'connecting';
    await this.startClassicSignal(this.code);
  }
  // 备用联机通道 / 经典模式：公共 MQTT 信令，不行再旧版 HTTP 信令。邀请码不变，房客自动切过来也能用同一个码
  async startClassicSignal(codeIn) {
    const code = (String(codeIn || this.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || p2pMakeCode()).slice(0, 8);
    try {
      const sig = new MqttHostSig();
      sig.playersFn = () => 1 + [...this.peers.values()].filter((p) => p.joined).length;
      sig.peerIds = () => [...this.peers.keys()];
      sig.onMsg = (m) => this.onSignal(m);
      await sig.open(code, Object.assign({}, this.opts || {}, { owner: this.hostName() }));
      this.msig = sig; this.sigMode = 'mqtt'; this.code = code; this.pid = 'host';
      this.ice = p2pIceNow(); this.state = 'open'; this.g.cheats = true;
      p2pEv('开房成功：' + code + '（公共 MQTT 信令）');
      return 'mqtt';
    } catch (e) { console.warn('p2p mqtt signaling:', e && e.message || e); this.msig = null; this.sigMode = ''; }
    return new Promise((res, rej) => {
      p2pApi('host', Object.assign({ code: codeIn || this.code || '', name: this.hostName() }, this.opts || {}))
        .then((j) => {
          this.code = j.code; this.pid = j.peerId; this.ice = j.ice; this.state = 'open'; this.sigMode = 'http';
          this.g.cheats = true;
          p2pEv('开房成功：' + this.code + '（HTTP 信令，公共 MQTT 不可用）');
          this.startPoll(); res('http');
        })
        .catch((e) => { this.state = 'closed'; rej(new Error(e.message || '连不上游戏服务器')); });
    });
  }
  // TinyMC 信令刚连上就断（官方服务器重启 / 崩溃循环）且还没房客连上：把房间原地迁到备用通道，邀请码不变
  async switchToClassicSignal(reason) {
    if (this.state === 'closed' || this._tinyClosing || this._swClassic || this.sigMode !== 'ws') return;
    this._swClassic = true; this._tinyClosing = true;
    clearTimeout(this._tinyReconnectTO); this._tinyReconnectTO = null; this._tinyReconnectStart = 0;
    const old = this.tinySig; this.tinySig = null;
    if (old) { old.onClosed = null; old.onPeer = null; old.onSignal = null; old.onGone = null; old.onRelayReq = null; old.onRelayData = null; try { old.close(); } catch (e) { } }
    for (const [id, p] of [...this.peers]) if (!(p.joined && p.link && !p.link.isRelay && p.link.dc && p.link.dc.readyState === 'open')) this.dropPeer(id, '重新连接中', true);
    this.sigMode = ''; this.ice = p2pIceNow(); this._tinyFallback = true;
    p2pEv('TinyMC 信令中断（' + (reason || '连接断开') + '），自动切换到备用联机通道（邀请码不变：' + this.code + '）');
    try { this.g.ui.message('TinyMC 官方服务器暂时不可用，已自动改用备用联机通道（邀请码不变，OpusMC 玩家照常加入）', '#FFD24A'); } catch (_) { }
    try {
      await this.startClassicSignal(this.code);
      p2pEv('备用联机通道已开启：' + this.code + '（' + this.sigMode + ' 信令）');
    } catch (e) {
      p2pEv('备用联机通道也连不上：' + (e && e.message || e));
      try { this.g.ui.message('TinyMC 官方服务器和备用联机通道都连不上，请稍后重开房间', '#FF8080'); } catch (_) { }
    }
    this._swClassic = false; this._tinyClosing = false;
  }
  startPoll() {
    clearInterval(this.pollTimer); clearTimeout(this.pollTO);
    this.fastUntil = Math.max(this.fastUntil || 0, performance.now() + 15000);
    const tick = async () => {
      if (this.state !== 'open') return;
      let ok = true;
      try { const j = await p2pApi('poll', { code: this.code, peerId: this.pid }); (j.messages || []).forEach((m) => this.onSignal(m)); } catch (e) { ok = false; }
      if (this.state !== 'open') return;
      const waiting = [...this.peers.values()].some((p) => !p.joined);
      const fast = ok && (waiting || performance.now() < (this.fastUntil || 0));
      this.pollTO = setTimeout(tick, fast ? p2pPollFast : p2pPollSlow);
    };
    tick();
  }
  onSignal(m) {
    if (m.t === 'peer') { this.fastUntil = Math.max(this.fastUntil || 0, performance.now() + 30000); this.addPeer(m.id, m.name); }
    else if (m.t === 'signal') { const p = this.peers.get(m.from); if (p) p.link.signal(m.data, (d) => this.sig(p.id, d)).catch((err) => console.warn('p2p signal', err)); }
    else if (m.t === 'gone') this.dropPeer(m.id, '离开了');
    else if (m.t === 'bye') this.dropPeer(m.id, '离开了', true);
  }
  sig(id, data) {
    if (this.tinySig && this.sigMode === 'ws') { this.tinySig.signal(id, data); return; }
    if (this.msig && this.sigMode === 'mqtt') { this.msig.signal(id, data); return; }
    p2pApi('signal', { code: this.code, from: this.pid, to: id, data }).catch(() => { });
  }
  async addPeer(id, name, admin) {
    if (this.relay) return this.addRelayPeer(id, name);
    if (this.peers.has(id)) {
      // 房客每隔 2 秒重发一次 join 公告直到连上：连接还没建好就补发一次 offer（防止第一个 offer 撞上对方订阅生效前丢失）
      const q = this.peers.get(id);
      if (q && !q.joined && q.lastOffer) this.sig(id, q.lastOffer);
      return;
    }
    this.fastUntil = Math.max(this.fastUntil || 0, performance.now() + 30000);
    const p = { id, name, ad: admin ? 1 : 0, avatar: null, state: null, look: null, joined: false, latency: null, pingAt: 0, dimWait: false, dimSeq: 0, discTimer: null, failTimer: null, extChunk: false };
    const clearTimers = () => { clearTimeout(p.discTimer); clearTimeout(p.failTimer); p.discTimer = p.failTimer = null; };
    const pcLink = p.link = new P2PLink(this.ice, (m) => this.onMsg(p, m), (st) => {
      if (p.link !== pcLink) return;
      if (st === 'open') { clearTimers(); this.welcome(p); return; }
      if (st === 'connected') { clearTimers(); return; }
      if (this.sigMode === 'ws' && this.tinySig) {
        // TinyMC：先等几秒，客人可能正在发 relay_req 改用信令连接中转；没等到才放弃
        if (st === 'disconnected') {
          if (!p.discTimer) p.discTimer = setTimeout(() => { p.discTimer = null; if (p.link === pcLink && this.peers.get(id) === p) this.dropPeer(id, '连接中断'); }, 5000);
          return;
        }
        if (st === 'failed' || st === 'closed') {
          if (this.peers.get(id) !== p) return;
          if (!p.failTimer) p.failTimer = setTimeout(() => {
            p.failTimer = null;
            if (p.link === pcLink && this.peers.get(id) === p) this.dropPeer(id, st === 'failed' ? '没连上（网络不通）' : '离开了');
          }, 6500);
        }
        return;
      }
      if ((st === 'failed' || st === 'closed' || st === 'disconnected') && this.peers.get(id) === p) this.dropPeer(id, st === 'failed' ? '没连上（网络不通）' : '离开了');
    });
    const pc = pcLink.make((d) => this.sig(id, d));
    pcLink.canRestart = true;
    pcLink.wire(pc.createDataChannel('game', { ordered: true }));
    try { pcLink.wireBulk(pc.createDataChannel('bulk', { ordered: true })); } catch (e) { }
    this.peers.set(id, p);
    p2pEv('房客请求加入：' + (p.name || id) + '（' + this.sigMode + ' 信令）');
    await pc.setLocalDescription(await pc.createOffer());
    p.lastOffer = { sdp: pc.localDescription.toJSON() };
    this.sig(id, p.lastOffer);
    // (no answer within 30 s: let go)
    setTimeout(() => { if (this.peers.get(id) === p && !p.joined && p.link === pcLink) this.dropPeer(id, '没连上（网络不通）'); }, 30000);
  }
  // 客人的 WebRTC 打洞失败，改走 TinyMC 信令 WebSocket 中转
  switchRelay(id) {
    const p = this.peers.get(id); if (!p || !this.tinySig || this.sigMode !== 'ws' || !this.tinySig.ws || this.tinySig.ws.readyState !== 1 || (p.link && p.link.isRelay)) return;
    const old = p.link;
    const relay = p.link = new P2PTinyRelayLink(this.tinySig.ws, id, (m) => this.onMsg(p, m));
    clearTimeout(p.discTimer); clearTimeout(p.failTimer); p.discTimer = p.failTimer = null;
    try { old && old.close(); } catch (e) { }
    p2pEv(`${p.name || p.id} 已通过 TinyMC 信令连接中转`);
    try { this.g.ui.message(`${p.name} 已通过服务器中转连接`, '#FFFF55'); } catch (e) { }
    if (!p.joined) this.welcome(p);
  }
  dropPeer(id, why, silent) {
    const p = this.peers.get(id); if (!p) return;
    p2pEv('房客离开/掉线：' + (p.name || id) + '（' + why + '）');
    this.peers.delete(id);
    clearTimeout(p.discTimer); clearTimeout(p.failTimer); p.discTimer = p.failTimer = null;
    if (p.farBEQ) for (let i = p.farBEI || 0; i < p.farBEQ.length; i++) this.bePendingDone(p.farBEQ[i][0]);
    p.farBEQ = null; p.metaQ = null; clearTimeout(p.metaTO);
    p.link.close();
    if (p.avatar) p.avatar.dead = true;
    if (p.joined) { this.g.ui.message(`${p.name} ${why}`, '#FFFF55'); this.toAll({ t: 'chat', sys: true, text: `${p.name} ${why}` }); }
    if (this.sigMode === 'ws' && this.tinySig) { if (!silent) this.tinySig.leave(id); }
    else if (this.msig && this.sigMode === 'mqtt') { if (!silent) this.msig.gone(id); if (this.msig.updateLobby) this.msig.updateLobby(); }
    else if (!this.relay) p2pApi('leave', { code: this.code, peerId: id }).catch(() => { });
  }
  toAll(o, except) { for (const p of this.peers.values()) if (p.joined && p !== except) p.link.send(o); }
  // the first message: the world (seed, settings, the host's changed chunks and its block entities), the guest's own
  // last visit, where to appear
  welcome(p) {
    const g = this.g, w = g.world, m = g.worldMeta;
    if (!p.joined) p2pEv('房客已连上：' + (p.name || p.id));
    // 房主在任意维度都能开房 / 留房：世界按房主当前所在维度发给客人（以前只允许主世界）
    const curDim = g.dim || 'overworld';
    const keys = new Set(w.savedIndex || []);
    for (const ch of w.chunks.values()) if (ch.modified) keys.add(ckey(ch.cx, ch.cz));
    let saved = (m.guests || {})[p.name.toLowerCase()] || null;
    // (left while dead: back at the spawn point, alive)
    if (saved && !(saved.health > 0)) saved = { ...saved, health: 20, food: 20, sat: 5, pos: [...(g.player.spawn || m.spawn || g.player.pos)] };
    // 上次是在别的维度离开的：位置改成房主现在的位置（背包等照旧保留）
    if (saved && saved.dim && saved.dim !== curDim) saved = { ...saved, pos: [...g.player.pos] };
    const sp = g.player.pos;
    const arrival = saved && Array.isArray(saved.pos) && saved.pos.length >= 3 && saved.pos.slice(0, 3).every(Number.isFinite) ? saved.pos : sp;
    const acx = Math.floor(arrival[0] / 16), acz = Math.floor(arrival[2] / 16);
    const isNear = (k, r) => { let x, z; if ((typeof k === 'number' || /^-?\d+$/.test(String(k))) && Number.isFinite(+k)) { const n = +k; x = (Math.floor(n / 65536) - 32768) * 16; z = ((n % 65536) - 32768) * 16; } else { const a = String(k).split(','); if (a.length < 2) return false; x = +a[0]; z = +a[a.length - 1]; } return Number.isFinite(x) && Number.isFinite(z) && Math.abs((x >> 4) - acx) <= r && Math.abs((z >> 4) - acz) <= r; };
    // 客人出生点周围房主已加载的 5×5 区块直接发给客人（不需要重新生成地形，手机进房更快）
    const preKeys = [];
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      const pk = ckey(acx + dx, acz + dz), pch = w.chunks.get(pk);
      if (pch && pch.final !== false) preKeys.push(pk);
    }
    // 初始只先发客人出生点附近的区块键 / 方块实体；远处数据在进入世界后按低速队列补发。
    // 原先先发全世界 wbes 再发 welcome，方块实体多时会把 8 MB 背压写满，welcome 本身发不出去，
    // 客人就会一直停在“正在连接 / 正在下载世界”。这是 2026-12-04 的反馈复现。
    const nearKeys = [], farKeys = [];
    for (const k of keys) (isNear(k, 12) ? nearKeys : farKeys).push(k);
    const nearBesRaw = [], farBes = [];
    for (const [k, be] of g.blockEntities) {
      if (!beKey(k)) continue;
      (isNear(k, 12) ? nearBesRaw : farBes).push([k, be]);
    }
    const parts = [];
    for (let i = 0; i < nearKeys.length; i += 2000) parts.push({ t: 'wkeys', dim: curDim, list: nearKeys.slice(i, i + 2000) });
    let nearBudget = Math.min(p.link.maxSize(), 48 << 10) - 2048; // 留出 {t:'wbes',dim,list} 包装余量，官方 TinyMC 中转单条上限 48KB
    let cur = [], n = 0;
    for (const [k, be] of nearBesRaw) {
      const j = beJson(be);
      if (!j) continue;
      const b = [k, JSON.parse(j)], size = p2pBytes(JSON.stringify(b)) + 1;
      if (size > nearBudget) { farBes.push([k, be]); continue; }
      if (cur.length && n + size > nearBudget) { parts.push({ t: 'wbes', dim: curDim, list: cur }); cur = []; n = 0; }
      cur.push(b); n += size; this.beSent.set(k, j);
    }
    if (cur.length) parts.push({ t: 'wbes', dim: curDim, list: cur });
    const metaQ = [];
    // （大块元数据走 bulk 通道，不堵主通道上的 welcome）
    for (let i = 0; i < parts.length; i++) if (!p.link.sendBulk(parts[i])) { metaQ.push(...parts.slice(i)); break; }
    // (flat and structures: what the guest's world generates from the seed - without them a superflat host's guests
    // walked on normal terrain, feedback 11-01 20:36 / 20:38)
    const hostLook = p2pCapeWireLook(Object.assign({}, Skins.share(g), { ad: p2pAd() }));
    const fitHost = p2pFitLookFor(p.link, hostLook, (l) => ({ t: 'look', name: this.hostName(), look: l }), !!p.extChunk);
    const looks = [{ name: this.hostName(), look: fitHost }];
    for (const q of this.peers.values()) if (q.joined) {
      const ql = q.skinWire || (q.look ? { ...q.look, ad: q.ad ? 1 : 0 } : null);
      const wl = ql ? p2pCapeWireLook(Skins.wireLook(ql)) : null;
      looks.push({ name: q.name, look: wl ? p2pFitLookFor(p.link, wl, (l) => ({ t: 'look', name: q.name, look: l }), !!p.extChunk) : null });
    }
    this.hostLook = hostLook; this.hostLookKey = Skins.key(g);
    const wm = {
      t: 'welcome', name: m.name, seed: m.seed, gen: m.gen, flat: !!m.flat, flatLayers: m.flatLayers, flatBiome: m.flatBiome, flatOpts: m.flatOpts, biome: m.biome, worldType: m.worldType, experiments: m.experiments, gameRules: g.gameRules || m.gameRules || {},
      structures: m.structures !== false, mode: g.mode === 'spectator' ? 'survival' : g.mode, difficulty: g.difficulty, hardcore: !!g.hardcore,
      dim: curDim, time: g.worldTime, weather: g.weather, rain: g.rainTarget, spawn: g.player.spawn || m.spawn, near: [sp[0], sp[1], sp[2]], host: this.hostName(),
      saved, sponsor: this.sponsor, players: [...this.peers.values()].filter((q) => q.joined).map((q) => q.name), roster: this.roster(),
      modPerms: this.modPerm(p.name), allow3d: this.allow3d !== false, locatorBar: this.locatorBar !== false, radio: this.radio ? { on: !!this.radio.on, st: this.radio.st | 0 } : { on: false, st: 0 }, preKeys,
      hostLook: fitHost, looks,
    };
    // welcome 是进房的必需包：自定义皮肤 PNG 等可选字段太大时逐级去掉，绝不让它被背压/大小挡掉。
    let sent = p.link.send(wm), looksDropped = false;
    if (!sent) { delete wm.looks; delete wm.hostLook; looksDropped = true; sent = p.link.send(wm); }
    if (!sent) { delete wm.saved; sent = p.link.send(wm); }
    if (!sent) { delete wm.roster; sent = p.link.send(wm); }
    if (!sent) setTimeout(() => { if (this.peers.get(p.id) === p) p.link.send(wm); }, 500);
    p.welcomeMsg = wm;
    p.joined = true; p.dimWait = false; p.dimSeq = 0;
    // welcome 太大时皮肤列表会先被去掉（保进房优先）：进房后再逐条补发 look，晚来的玩家就不会一直显示史蒂夫。
    if (looksDropped) setTimeout(() => {
      const sendOne = (i) => {
        if (this.peers.get(p.id) !== p || !p.joined) return;
        const it = looks[i]; if (!it) return;
        if (it.look) {
          let fit = p2pFitLookFor(p.link, it.look, (l) => ({ t: 'look', name: it.name, look: l }), !!p.extChunk);
          let msg = { t: 'look', name: it.name, look: fit };
          if (!p.link.send(msg)) {
            const slim = Object.assign({}, fit); delete slim.pngO;
            if (!p.link.send({ t: 'look', name: it.name, look: slim })) {
              const tiny = Object.assign({}, fit); delete tiny.pngO; delete tiny.png;
              if (!p.link.send({ t: 'look', name: it.name, look: tiny })) p.link.send({ t: 'look', name: it.name, look: { skin: null, slim: false, ad: it.look.ad ? 1 : 0 } });
            }
          }
        }
        setTimeout(() => sendOne(i + 1), 70);
      };
      sendOne(0);
    }, 350);
    p.avatar = new GuestAvatar(g, p, sp[0], sp[1], sp[2]);
    g.entities.push(p.avatar);
    g.ui.message(`${p.name} 加入了游戏`, '#FFFF55');
    this.toAll({ t: 'chat', sys: true, text: `${p.name} 加入了游戏` }, p);
    // 远处的区块键和方块实体在 welcome 之后按低速队列补发；方块实体在发送时才序列化，
    // 不在进房这一刻把全世界的箱子/牌子都 JSON 一遍（否则房主会卡一下，客人的区块请求也跟着等）。
    for (let i = 0; i < farKeys.length; i += 2000) metaQ.push({ t: 'wkeys', dim: curDim, list: farKeys.slice(i, i + 2000) });
    p.metaQ = metaQ; p.farBEDim = curDim;
    if (farBes.length) {
      for (const [k] of farBes) this.bePending.set(k, (this.bePending.get(k) || 0) + 1);
      p.farBEQ = farBes; p.farBEI = 0;
    }
    this.pumpMeta(p);
    Telemetry.count && Telemetry.count('p2p_guest');
  }
  bePendingDone(k) {
    const n = (this.bePending.get(k) || 0) - 1;
    if (n > 0) this.bePending.set(k, n); else this.bePending.delete(k);
  }
  // 低速补发 welcome 之后的远处元数据：连接忙（区块/实体快照优先）就等，不把 8MB 背压写满。
  pumpMeta(p) {
    if (!p || this.peers.get(p.id) !== p) return;
    const hasBE = p.farBEQ && p.farBEI < p.farBEQ.length, hasQ = p.metaQ && p.metaQ.length;
    if (!hasBE && !hasQ) return;
    if (!p.link || p.link.backlog() > (64 << 10)) { clearTimeout(p.metaTO); p.metaTO = setTimeout(() => this.pumpMeta(p), 100); return; }
    let did = false;
    p.pumpAlt = !p.pumpAlt;
    if (hasBE && (p.pumpAlt || !hasQ)) {
      const lim = Math.min(p.link.maxSize(), 65536) - 4096;
      const batch = []; let n = 0, batchStart = -1;
      while (p.farBEI < p.farBEQ.length && batch.length < 24) {
        const idx = p.farBEI, [k, be] = p.farBEQ[idx];
        const j = beJson(be);
        if (!j) { this.bePendingDone(k); p.farBEI++; continue; }
        const item = [k, JSON.parse(j)], size = p2pBytes(JSON.stringify(item)) + 1;
        if (size > lim && !batch.length) { this.bePendingDone(k); p.farBEI++; continue; }
        if (batch.length && n + size > lim) break;
        if (batchStart < 0) batchStart = idx;
        batch.push([k, item, j]); n += size; p.farBEI++;
      }
      if (batch.length) {
        if (p.link.sendBulk({ t: 'wbes', dim: p.farBEDim || this.g.dim, list: batch.map((b) => b[1]) })) {
          for (const [k, , j] of batch) { this.beSent.set(k, j); this.bePendingDone(k); }
          did = true;
        } else p.farBEI = batchStart; // 从这一批重新发（前面已跳过的不会再退回去）
      }
    } else if (hasQ) {
      if (p.link.sendBulk(p.metaQ[0])) { p.metaQ.shift(); did = true; }
    }
    if (p.farBEQ && p.farBEI >= p.farBEQ.length) p.farBEQ = null;
    if (did) { clearTimeout(p.metaTO); p.metaTO = setTimeout(() => this.pumpMeta(p), 16); }
    else { clearTimeout(p.metaTO); p.metaTO = setTimeout(() => this.pumpMeta(p), p.link && p.link.backlog() > (64 << 10) ? 100 : 220); }
  }
  avatarOf(p) {
    const g = this.g, a = p.avatar;
    if (a && !a.dead && g.entities.includes(a)) return a;
    const at = a ? a.netPos || a.pos : g.player.pos, n = p.avatar = new GuestAvatar(g, p, at[0], at[1], at[2]);
    if (a) n.look = a.look;
    g.entities.push(n);
    return n;
  }
  // 区块分片：某一片被 SCTP 背压挡住时从这一片重试，不从头发送（重发已成功的片会让客人拼出重复数据）。
  sendChunkFrames(p, frames, i = 0) {
    if (!p || !p.link || this.peers.get(p.id) !== p) return;
    for (; i < frames.length; i++) {
      if (!p.link.sendBulk(frames[i])) { setTimeout(() => this.sendChunkFrames(p, frames, i), 120); return; }
    }
  }
  onMsg(p, m) {
    const g = this.g;
    if (m instanceof Uint8Array || this.peers.get(p.id) !== p) return; // (a message still on its way from a guest that was let go)
    switch (m.t) {
      case 'hello': {
        // 协议能力：OpusMC 客户端会带 ext:1；官方 TinyMC 客户端不发 hello，按老格式回区块
        if (m.ext || m.v >= 2 || (m.caps && m.caps.ext)) p.extChunk = true;
        if (!p.joined) this.welcome(p);
        else if (p.welcomeMsg) {
          p.link.send(p.welcomeMsg);
          // 先到的 welcome 还不知道对方是 OpusMC，用的是官方 TinyMC 兼容版；hello 之后补发一次原图（发得下的话）
          if (p.extChunk) {
            const sendLook = (name, look) => {
              if (!look) return;
              const lk = p2pFitLookFor(p.link, look, (l) => ({ t: 'look', name, look: l }), true);
              p.link.send({ t: 'look', name, look: lk });
            };
            sendLook(this.hostName(), this.hostLook);
            for (const q of this.peers.values()) if (q.joined && q !== p) {
              const wl = q.skinWire || (q.look ? { ...q.look, ad: q.ad ? 1 : 0 } : null);
              if (wl) sendLook(q.name, p2pCapeWireLook(Skins.wireLook(wl)));
            }
          }
        }
        break;
      }
      case 'state': {
        if (!p.joined || !Array.isArray(m.pos) || !m.pos.slice(0, 3).every(Number.isFinite)) return;
        if (p.dimWait) return; // 正在切换维度：旧维度的位置状态不采用
        if (p.tpGuard && p.tpGuard.until > performance.now()) {
          const gp = p.tpGuard.pos;
          const d = Math.hypot(m.pos[0] - gp[0], m.pos[1] - gp[1], m.pos[2] - gp[2]);
          if (d > 2.5) return; // a state sent before the guest received its tp: don't pull the avatar back
          p.tpGuard = null;
        }
        p.state = m; p.ad = m.ad ? 1 : 0;
        const a = this.avatarOf(p);
        a.netPos = m.pos.slice(0, 3); a.lerpN = 2; a.netYaw = m.yaw; a.netHead = m.yaw; a.netPitch = m.pitch; a.sneaking = !!m.sneak;
        if (m.swing) a.swingT = 6; a.heldId = p2pItem(m.held); a.armorItems = (Array.isArray(m.armor) ? m.armor : []).map((id) => (p2pItem(id) == null ? null : { id, count: 1 }));
        a.creative = m.mode === 'creative'; a.spectator = m.mode === 'spectator'; a.deadGuest = !!m.dead; a.flying = !!m.flying; a.netSwim = !!m.swim;
        if (m.look) {
          const safePng = p2pWirePng(m.look.png), origPng = p2pWirePng(m.look.pngO) || safePng;
          const look = p2pLook(m.look);
          if (look) {
            look.ad = p.ad;
            a.look = look;
            const key = [look.skin || '', look.slim ? 1 : 0, look.cape || '', look.hat || '', look.pet || '', look.pre || ''].join('|');
            const wirePng = safePng && look.skin && /^(u|r):/.test(look.skin) ? safePng : null;
            const wireOrig = origPng && look.skin && /^(u|r):/.test(look.skin) ? origPng : null;
            const hasNewPng = !!((wirePng || wireOrig) && !(p.skinWire && p.skinWire.png === wirePng && p.skinWire.pngO === (wireOrig !== wirePng ? wireOrig : undefined)));
            const inCapePng = p2pWireCapePng(m.look.capePng);
            const hasNewCape = !!(inCapePng && p.capePng !== inCapePng);
            if (p.skinKey !== key || p.adKey !== p.ad || hasNewPng || hasNewCape) {
              p.skinKey = key; p.adKey = p.ad; p.capePng = inCapePng;
              let wire = Object.assign({}, look, { ad: p.ad });
              if (wirePng) wire.png = wirePng;
              if (wireOrig && wireOrig !== wirePng) wire.pngO = wireOrig; else delete wire.pngO;
              // 自定义披风：转发时带上 capePng，官方 TinyMC 由 p2pFitLookFor 自动清掉
              wire = p2pCapeWireLook(wire);
              // 统一整理：本机有安全版就补一份给官方 TinyMC，有原图就留 pngO 给 OpusMC 房客
              if (look.skin && /^(u|r):/.test(look.skin) && Skins.wireLook) wire = Skins.wireLook(wire);
              p.skinWire = wire;
              const nm = p.name;
              for (const q of this.peers.values()) if (q.joined && q !== p) {
                const lk = p2pFitLookFor(q.link, wire, (l) => ({ t: 'look', name: nm, look: l }), !!q.extChunk);
                q.link.send({ t: 'look', name: nm, look: lk });
              }
            }
          }
        } else if (a.look && a.look.ad !== p.ad) { a.look = { ...a.look, ad: p.ad }; }
        break;
      }
      // 房客打方块 / 受伤 / 吃东西的声音：房主播放，并转给其他房客（不再回传给说话的人）
      case 'snd': if (p.joined && window.p2pPlaySound) { window.p2pPlaySound(m); this.toAll(m, p); } break;
      // RTT：房主每 5 秒发一次，客人回 pong；房主自己不需要显示（它就是世界的时间线）
      case 'ping': p.link.send({ t: 'pong', i: m.i }); break;
      case 'bye': setTimeout(() => { if (this.peers.get(p.id) === p) this.dropPeer(p.id, '离开了', true); }, 100); break;
      case 'pong': if (typeof m.i === 'string' && m.i[0] === 'h' && p.pingAt) {
        p.latency = Math.max(0, Math.round(performance.now() - p.pingAt)); p.pingAt = 0;
      } break;
      case 'chunk': {
        // a chunk the host's world changed: from memory (loaded) or the save
        const w = g.world, k = ckey(m.cx, m.cz), ch = w.chunks.get(k);
        // (a piece that didn't go: not the rest either - the guest's request times out, as for a reply that didn't go)
        const reply = (rec) => this.sendChunkFrames(p, p2pFrames(m.id, rec ? p2pPackChunk(rec, !!p.extChunk) : new Uint8Array(0), p.link.maxSize()));
        if (m.dim && m.dim !== g.dim) { reply(null); break; }
        if (ch) reply(encodeChunk(ch, true));
        else if (w.savedChunks && w.savedChunks.has(k)) reply(w.savedChunks.get(k));
        else DB.getChunk(w.savedStore, m.cx, m.cz).then((r) => reply(r || null), () => reply(null));
        break;
      }
      case 'b': {
        if (p.dimWait) break;
        // 1: 和原来一样通知邻居，但同时重算光照（原来的 3 只通知、跳过了光照）
        for (const [x, y, z, id, meta, wl] of m.list || []) {
          if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) || !BLOCKS[id]) continue;
          p2pBlocks.from = p; g.world.setBlock(x, y, z, id, meta | 0, 1);
          if (wl !== undefined) g.world.setWaterlogged(x, y, z, !!wl); p2pBlocks.from = null;
        }
        g.flushMesh();
        break;
      }
      case 'be': if (p.dimWait) break; if (beKey(m.k) && m.data && typeof m.data === 'object') { const be = g.blockEntities.get(m.k); if (be) Object.assign(be, m.data); else g.blockEntities.set(m.k, m.data); this.beSent.set(m.k, beJson(g.blockEntities.get(m.k))); this.toAll({ t: 'be', k: m.k, data: m.data }, p); } break;
      case 'drop': if (p.dimWait) break; if (m.stack && ITEMS[m.stack.id] && Array.isArray(m.pos)) { const e = g.dropItem(m.pos[0], m.pos[1], m.pos[2], fixSavedStack({ ...m.stack }), m.vel); if (e) e.pickup = 40; } break;
      case 'pickup': {
        if (p.dimWait) break;
        const e = g.entities.find((q) => q.p2pId === m.id && !q.dead), a = p.avatar;
        // (an item just dropped waits its pickup delay, as for the host)
        if (!e || !a || (e.pickup > 0) || Math.hypot(e.pos[0] - a.pos[0], e.pos[1] - a.pos[1], e.pos[2] - a.pos[2]) > 4) break;
        // (taken only once the give went: send no longer throws, and a stack too large for the connection, or behind
        // 8 MB still to go, was taken off the ground and lost - it stays there now)
        if (e instanceof ItemEntity && e.stack) { if (p.link.send({ t: 'give', stack: e.stack })) { e.dead = true; Sound.ev && Sound.ev('entity.item.pickup', e.pos, 0.2, 1.5); } }
        else if (e instanceof ExperienceOrb) { if (p.link.send({ t: 'xp', n: e.value || e.v || 1 })) e.dead = true; }
        break;
      }
      case 'hit': {
        if (p.dimWait) break;
        const e = g.entities.find((q) => q.p2pId === m.id && !q.dead);
        if (e && e.hurt && typeof m.dmg === 'number' && m.dmg > 0 && m.dmg < 100) e.hurt(m.dmg, { type: 'player', attacker: p.avatar, player: true, kb: m.kb });
        break;
      }
      case 'chat': { const t = String(m.text || '').slice(0, 256); if (!t) break; const ad = p.ad || (m.ad ? 1 : 0); const nm = (ad ? '[管理员] ' : '') + p.name; g.ui.message(`<${nm}> ${t}`); this.toAll({ t: 'chat', name: p.name, text: t, ad }, p); break; }
      // 房客拿到了进度/挑战：原版联机的成就播报，房主和房间里其他人都要在聊天栏看到
      case 'adv': { const a = advFromMsg(m.title, m.frame); if (!a || !p.joined) break; g.ui.message(advAnnounceText(p.name, a), advColor(a)); this.toAll({ t: 'adv', name: p.name, title: a.title, frame: a.frame }, p); break; }
      // 房客在开发者菜单改名字：只改显示名，不动它的存档（存档按原名字保存）
      case 'rename': {
        const n = String(m.name || '').trim().slice(0, 16); if (!n || !p.joined) break;
        const old = p.name; p.name = n;
        if (p.avatar) p.avatar.name = n;
        this.toAll({ t: 'chat', sys: true, text: `${old} 改名为 ${n}` });
        g.ui.message(`${old} 改名为 ${n}`, '#FFFF55');
        this.sendRoster();
        break;
      }
      case 'modperm': break; // 房客不能改权限：这条消息只由房主发出
      case 'mark': if (Array.isArray(m.pos)) { Marks.add(p.name, m.pos.map((v) => v | 0)); g.ui.message(`${p.name} 标记了一个位置`, '#FFD24A'); this.toAll({ t: 'mark', name: p.name, pos: m.pos }, p); } break;
      case 'pstate': { const M = g.worldMeta; if (M && m.data) { (M.guests || (M.guests = {}))[p.name.toLowerCase()] = m.data; } break; }
      case 'tpreq': {
        if (!p.joined || !Array.isArray(m.targets) || !m.dest) break;
        if (p.dimWait) { try { p.link.send({ t: 'tpmsg', text: '正在切换维度，请稍候…', color: '#FFD24A' }); } catch (e) { } break; }
        const bad = (text) => { try { p.link.send({ t: 'tpmsg', text, color: '#FF5555' }); } catch (e) { } };
        const ts = [];
        for (const ref of m.targets) { const e = p2pTpHostResolve(this, ref, p); if (e && !ts.includes(e)) ts.push(e); }
        if (!ts.length) { bad('未找到目标玩家或实体'); break; }
        let dest;
        if (m.dest.k === 'player') {
          const e = p2pTpHostResolve(this, m.dest.ref, p);
          if (!e) { bad('未找到传送目的地'); break; }
          dest = { pos: e.pos.slice(0, 3), yaw: e.yaw, pitch: e.pitch };
        } else if (m.dest.k === 'pos') {
          const pos = Array.isArray(m.dest.pos) ? m.dest.pos.slice(0, 3).map(Number) : null;
          if (!pos || !pos.every(Number.isFinite)) { bad('传送坐标无效'); break; }
          dest = { pos };
          if (Array.isArray(m.dest.rot) && m.dest.rot.some((v) => v !== undefined && v !== null)) {
            if (m.dest.rot.length < 2 || !m.dest.rot.slice(0, 2).every((v) => typeof v === 'string')) { bad('传送朝向无效'); break; }
            dest.rot = [m.dest.rot[0], m.dest.rot[1]];
          } else if (Number.isFinite(m.dest.yaw) && Number.isFinite(m.dest.pitch)) { dest.yaw = m.dest.yaw; dest.pitch = m.dest.pitch; }
        } else { bad('无效的传送请求'); break; }
        try { p2pTpHostApplyTargets(g, ts, dest); } catch (e) { bad(e && e.message ? e.message : '传送失败'); }
        break;
      }
      // 客人已切到新维度
      case 'dimok': if (p.joined && m.seq === p.dimSeq) p.dimWait = false; break;
      // 客人想进某个维度（站在传送门里 / 输入 /tpdim）：由房主统一带全房间切过去
      case 'dimreq': {
        if (!p.joined || p.dimWait) break;
        const now = performance.now(); if (now - (p.dimReqAt || 0) < 2500) break; p.dimReqAt = now;
        const say = (text, color) => { try { p.link.send({ t: 'tpmsg', text, color: color || '#FFD24A' }); } catch (e) { } };
        if (g.state !== 'play') { say('房主正在切换维度，请稍候…'); break; }
        const t = p2pNormDim(m.target);
        try {
          if (t === 'overworld') { if (g.dim === 'nether') g.useNetherPortal(); else if (g.dim === 'end') g.leaveEnd(); else if (g.dim !== 'overworld') { const p = g.player, place = () => { const w = g.world && g.world.flat ? g.world.flatTopY() + (g.world.minY || 0) + 1 : null; if (w != null && p) { p.pos[1] = w; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0; } }; g.changeDimension('overworld', [p.pos[0], p.pos[1], p.pos[2]], place); } else say('已经在大世界了', '#AAAAAA'); }
          else if (t === 'nether') { if (g.dim === 'overworld') g.useNetherPortal(); else if (g.dim === 'nether') say('已经在下界了', '#AAAAAA'); else say('房主正在末地/自定义维度，先回主世界再去下界', '#FFAA00'); }
          else if (t === 'end') { if (g.dim === 'overworld') g.enterEndPortal(); else if (g.dim === 'end') say('已经在末地了', '#AAAAAA'); else say('房主正在下界/自定义维度，先回主世界再去末地', '#FFAA00'); }
          else if (typeof DataPacks !== 'undefined' && DataPacks.dimensions && DataPacks.dimensions[t]) {
            if (g.dim === t) { say('已经在这个维度了', '#AAAAAA'); break; }
            say('房主正在进入' + ((typeof DIM_CN !== 'undefined' && DIM_CN[t]) || t) + '…', '#AAAAAA');
            const p = g.player;
            const place = () => {
              const w = g.world; if (!w || !p) return;
              if (w.flat) { p.pos[1] = w.flatTopY() + (w.minY || 0) + 1; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0; }
              else { const sy = w.surfaceY(Math.floor(p.pos[0]), Math.floor(p.pos[2])); if (sy > 0) { p.pos[1] = sy + 1; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0; } }
            };
            g.changeDimension(t, [p.pos[0], p.pos[1], p.pos[2]], place);
          } else say('未知维度：' + t, '#FF5555');
        } catch (e) { console.warn('p2p dimreq', e); }
        break;
      }
    }
  }
  // 房主切换维度完成（place 回调之后）：通知所有客人一起切到新维度，并补发新维度的区块键/方块实体
  onDimLanded(target) {
    const g = this.g; if (g.dim !== target) return;
    const seq = this.dimSeq = (this.dimSeq || 0) + 1, dim = g.dim;
    const w = g.world, pos = g.player.pos.map((v) => +v.toFixed(3)), yaw = g.player.yaw, pitch = g.player.pitch;
    const keyList = [...new Set(w.savedIndex || [])];
    for (const ch of w.chunks.values()) if (ch.modified) { const k = ckey(ch.cx, ch.cz); if (!keyList.includes(k)) keyList.push(k); }
    for (const p of this.peers.values()) {
      if (!p.joined) continue;
      const lim = Math.min(65536, p.link.maxSize ? p.link.maxSize() : 65536) - 4096;
      if (p.farBEQ) { for (let i = p.farBEI || 0; i < p.farBEQ.length; i++) this.bePendingDone(p.farBEQ[i][0]); p.farBEQ = null; }
      clearTimeout(p.metaTO); p.metaTO = null;
      const q = p.metaQ = [];
      for (let i = 0; i < keyList.length; i += 2000) q.push({ t: 'wkeys', dim, list: keyList.slice(i, i + 2000) });
      let cur = [], n = 0;
      for (const [k, be] of g.blockEntities) {
        if (!beKey(k)) continue;
        const j = beJson(be); if (!j) continue;
        const item = [k, JSON.parse(j)], size = p2pBytes(JSON.stringify(item)) + 1;
        if (size > lim) { if (!cur.length) continue; if (n + size > lim) { q.push({ t: 'wbes', dim, list: cur }); cur = []; n = 0; } }
        if (cur.length && n + size > lim) { q.push({ t: 'wbes', dim, list: cur }); cur = []; n = 0; }
        cur.push(item); n += size; this.beSent.set(k, j);
      }
      if (cur.length) q.push({ t: 'wbes', dim, list: cur });
      q.push({ t: 'dim', seq, dim, pos, yaw, pitch });
      p.dimWait = true; p.dimSeq = seq;
      if (p.avatar) { p.avatar.dead = true; p.avatar = null; }
      p.state = null;
      this.pumpMeta(p);
    }
    // 客人还在加载 / 消息丢了：4 秒没确认就重发 dim
    clearTimeout(this.dimRetryTO);
    const retry = () => {
      if (this.state !== 'open' || this.g.dim !== target) return;
      let waiting = false;
      const cur = this.g.player.pos.map((v) => +v.toFixed(3));
      for (const p of this.peers.values()) if (p.joined && p.dimWait && p.dimSeq === seq) { waiting = true; try { p.link.sendBulk({ t: 'dim', seq, dim, pos: cur, yaw: this.g.player.yaw, pitch: this.g.player.pitch }); } catch (e) { } }
      if (waiting) this.dimRetryTO = setTimeout(retry, 5000);
    };
    this.dimRetryTO = setTimeout(retry, 5000);
  }
  // every tick: block changes out; every other tick: what each guest sees; every half second: block entities that changed
  tick() {
    const g = this.g;
    // game rules are part of the room: a host change reaches every guest (welcome carries the initial set)
    const rj = JSON.stringify(g.gameRules || {});
    if (rj !== this.rulesJson) { this.rulesJson = rj; if (this.peers.size) this.toAll({ t: 'rules', rules: g.gameRules || {} }); }
    if (!this.peers.size) { this.blocks.length = 0; this.blockIdx.clear(); return; }
    for (const p of this.peers.values()) if (p.link) { try { p.link.checkAlive(); } catch (e) { } }
    if (g.tickCount % 100 === 0) this.pingPeers();
    if (this.blocks.length) {
      const list = this.blocks.splice(0); this.blockIdx.clear();
      // （正在切换维度的客人先不收旧维度的方块改动：新维度会整份重发区块键和方块实体）
      for (const p of this.peers.values()) if (p.joined && !p.dimWait) p2pSendList(p.link, 'B', list);
    }
    // (a snapshot is the latest state: none while the guest's connection is still sending older data. They went into
    // the queue regardless, up to 8 MB - over a slow or relayed connection minutes of them, so every player and mob was
    // seen where it had been long ago, or not at all. One a second still goes: a browser whose count of what waits never
    // came down would otherwise have shown that guest nobody at all)
    if (g.tickCount % 2 === 0) for (const p of this.peers.values()) if (p.joined && !p.dimWait && p.avatar && (p.link.backlog() < 128 << 10 || g.tickCount % 20 === 0)) g.guard('p2p snapshot', () => this.sendSnapshot(p));
    if (g.tickCount % 10 === 0) {
      const pts = [g.player.pos];
      for (const p of this.peers.values()) if (p.joined && p.avatar) pts.push(p.avatar.pos);
      for (const [k, be] of g.blockEntities) {
        if (!beKey(k) || this.bePending.has(k) || !p2pNearBE(k, pts, 128)) continue;
        const j = beJson(be);
        if (this.beSent.get(k) !== j) { this.beSent.set(k, j); for (const q of this.peers.values()) if (q.joined && !q.dimWait) q.link.send({ t: 'be', k, data: JSON.parse(j) }); }
      }
    }
    if (g.tickCount % 40 === 0) { this.toAll({ t: 'env', time: g.worldTime, weather: g.weather, rain: g.rainTarget, difficulty: g.difficulty }); this.sendRoster(); }
    // (the host changed its skin while friends are in: tell them once, with the PNG if it is a custom skin)
    if (g.tickCount % 40 === 0) {
      const key = Skins.key(g);
      if (this.hostLookKey !== key) {
        this.hostLookKey = key; this.hostLook = Object.assign({}, Skins.share(g), { ad: p2pAd() });
        const nm = this.hostName();
        for (const q of this.peers.values()) if (q.joined) {
          const lk = p2pFitLookFor(q.link, this.hostLook, (l) => ({ t: 'look', name: nm, look: l }), !!q.extChunk);
          q.link.send({ t: 'look', name: nm, look: lk });
        }
      }
    }
  }
  // a snapshot in as many messages as the connection's message size needs (all but the last say more: 1; the guest
  // puts them together). One too large for it threw, and that guest got none
  sendSnapshot(p) {
    const s = this.snapshot(p), j = JSON.stringify(s), lim = p.link.maxSize() - 256, pending = p._snapPng || [], capePending = p._snapCape || [];
    const clear = () => { p._snapPng = null; p._snapCape = null; };
    const commit = () => {
      if (pending.length) {
        if (!p.skinPngSent) p.skinPngSent = new Set();
        if (!p.skinSafeSent) p.skinSafeSent = new Set();
        for (const x of pending) { const id = Array.isArray(x) ? x[0] : x, safe = Array.isArray(x) && x[1]; p.skinPngSent.add(id); if (safe) p.skinSafeSent.add(id); }
      }
      if (capePending.length) {
        if (!p.capeSent) p.capeSent = new Set();
        for (const k of capePending) p.capeSent.add(k);
      }
      clear();
    };
    // 没变化（玩家和附近实体都静止）时不必 10 次/秒发一模一样的数据，留 1 秒一次心跳；房主走动时自然每次都变
    if (p.lastSnapJ === j && this.g.tickCount % 20 !== 0) { clear(); return; }
    const n = p2pBytes(j);
    if (n <= lim) {
      if (p.link.send(j)) { p.lastSnapJ = j; commit(); } else clear();
      return;
    }
    const parts = [], cut = (l) => { if (l.length < 2 || p2pBytes(JSON.stringify(l)) <= lim) parts.push(l); else { const h = l.length >> 1; cut(l.slice(0, h)); cut(l.slice(h)); } };
    cut(s.list);
    // 分片的整份快照走 bulk 通道（同一条通道内保持顺序），不再和移动/方块/聊天抢主通道
    const bulk = !!(p.link.bulkOpen && p.link.bulkOpen());
    let ok = true;
    parts.forEach((l, i) => {
      const msg = i < parts.length - 1 ? { t: 'E', list: l, more: 1 } : { t: 'E', list: l };
      const sent = bulk ? p.link.sendBulk(msg) : p.link.send(msg);
      if (!sent) ok = false;
    });
    if (ok) { p.lastSnapJ = j; commit(); } else clear();
  }
  // 同一 tick 内所有房客共用的实体行（每个实体只构造一次，不再为每个房客重复 toFixed / 对象拼装）
  snapshotRows() {
    const g = this.g;
    if (this.snapTick === g.tickCount && this.snapRows) return this.snapRows;
    const rows = [];
    for (const e of g.entities) {
      if (e.dead) continue;
      if (!e.p2pId) e.p2pId = this.nextEnt++;
      const r = [e.p2pId, 0, +e.pos[0].toFixed(2), +e.pos[1].toFixed(2), +e.pos[2].toFixed(2), +(e.yaw || 0).toFixed(2)];
      if (e instanceof GuestAvatar) { r[1] = 'player'; r.push({ pid: e.peer && e.peer.id != null ? String(e.peer.id) : null, name: e.name, look: e.look || null, held: e.heldId ?? null, armor: (e.armorItems || []).map((s) => s && s.id), sneak: !!e.sneaking, swing: e.swingT > 0, pitch: e.netPitch || 0, swim: !!e.netSwim }); }
      else if (e instanceof ItemEntity) { if (!e.stack) continue; r[1] = 'item'; r.push({ id: e.stack.id, n: e.stack.count }); }
      else if (e instanceof ExperienceOrb) { r[1] = 'xp'; r.push({ v: e.value || e.v || 1 }); }
      else if (e instanceof Mob && e.type) {
        r[1] = e.type;
        r.push({ b: +(e.bodyYaw ?? e.yaw ?? 0).toFixed(2), h: +(e.headYaw || 0).toFixed(2), p: +(e.pitch || 0).toFixed(2), ls: +(e.limbSwing || 0).toFixed(2), la: +(e.limbAmt || 0).toFixed(2),
          baby: e.baby ? 1 : 0, sh: e.sheared ? 1 : 0, wc: e.woolColor || 0, sz: typeof e.size === 'number' ? e.size : undefined, fuse: e.fuse, ig: e.ignited ? 1 : 0, ht: e.hurtTime || 0, dt: e.deathTime || 0, sw: e.swingT || 0, held: e.heldId ?? (e.hand && e.hand.id), name: e.customName });
      } else continue;
      rows.push({ e, x: e.pos[0], z: e.pos[2], r });
    }
    // the host itself, as a player
    const hp = g.player;
    rows.push({ e: null, host: true, x: hp.pos[0], z: hp.pos[2], r: [-1, 'player', +hp.pos[0].toFixed(2), +hp.pos[1].toFixed(2), +hp.pos[2].toFixed(2), +hp.yaw.toFixed(2), { pid: 'host', name: this.hostName(), look: Object.assign({}, this.portableLook(), { ad: p2pAd() }), held: hp.inv.held ? hp.inv.held.id : null, armor: hp.inv.slots.slice(36, 40).map((s) => s && s.id), sneak: !!hp.sneaking, swing: hp.swingT > 0, pitch: hp.pitch, swim: !!hp.swimming }] });
    this.snapTick = g.tickCount; this.snapRows = rows;
    return rows;
  }
  // the entities near a guest: mobs, items, orbs (within 64 blocks), and the other players wherever they are (vanilla
  // tracks players out to the view distance; at 64 blocks two guests apart lost sight of each other)
  snapshot(p) {
    const a = p.avatar, R2 = 64 * 64, ents = [];
    if (!p.skinPngSent) p.skinPngSent = new Set();
    if (!p.skinSafeSent) p.skinSafeSent = new Set();
    if (!p.capeSent) p.capeSent = new Set();
    const sent = p.skinPngSent, sentSafe = p.skinSafeSent, sentCape = p.capeSent, pending = [], capePending = [];
    const maxRow = p.link.maxSize() - 512;
    const rowFits = (rr) => p2pBytes(JSON.stringify({ t: 'E', list: [rr] })) <= maxRow;
    for (const row of this.snapshotRows()) {
      const e = row.e;
      if (e === a) continue;
      const dx = row.x - a.pos[0], dz = row.z - a.pos[2];
      if (!row.host && dx * dx + dz * dz > R2 && !(e instanceof GuestAvatar)) continue;
      let r = row.r;
      // 官方 TinyMC 只能通过玩家实体行的 look.png 记住别人的自定义皮肤（它不处理单独的 look 消息）；
      // 自定义披风只给 OpusMC 房客，官方 TinyMC 收到的是 cape:null 且不带 capePng
      if (row.host || e instanceof GuestAvatar) {
        const d = r[6], rawLook = d && d.look;
        if (rawLook) {
          let look = p.extChunk ? p2pCapeWireLook(rawLook) : p2pCapeOfficial(rawLook);
          let cid = typeof look.cape === 'string' && look.cape.startsWith('c:') ? look.cape : '';
          let capePng = p.extChunk ? p2pWireCapePng(look.capePng) : null;
          let capeKey = '';
          if (capePng) {
            capeKey = (row.host ? 'host' : (d.pid || d.name || '')) + '|' + (cid || '') + '|' + capePng.length + '|' + capePng.slice(-24);
            // 同一个房客已经收过这份披风：记录行里只留联机编号，不再每次快照重复带图片
            if (sentCape.has(capeKey)) { look = Object.assign({}, look); delete look.capePng; capePng = null; }
          }
          if (look !== rawLook) { r = r.slice(); r[6] = Object.assign({}, d, { look }); }
          const sid = look.skin;
          let wp = null;
          if (sid && /^(u|r):/.test(sid)) {
            if (row.host && this.hostLook && this.hostLook.skin === sid) {
              const safe = p2pWirePng(this.hostLook.png), orig = p2pWirePng(this.hostLook.pngO);
              if (safe) wp = { png: safe, pngO: orig && orig !== safe ? orig : null };
            }
            if (!wp && typeof Skins !== 'undefined' && Skins.wireOf) wp = Skins.wireOf(sid);
            if (!wp && typeof Skins !== 'undefined' && Skins.remotePng) {
              const orig = Skins.remotePng(sid); if (orig) wp = { png: orig, pngO: null };
            }
          }
          const pick = (base) => {
            let lk = null, hasSafe = false;
            const fits = (x) => { const probe = r.slice(); probe[6] = Object.assign({}, d, { look: x }); return rowFits(probe); };
            if (wp && (wp.png || wp.pngO)) {
              if (wp.png) lk = Object.assign({}, base, { png: wp.png });
              if (wp.pngO) {
                if (lk) {
                  const withO = Object.assign({}, lk, { pngO: wp.pngO });
                  if (fits(withO)) { lk = withO; hasSafe = true; }
                  else if (p.extChunk) {
                    const onlyO = Object.assign({}, base, { png: wp.pngO }); // OpusMC 房客：中转太小时只发镂空/高清原图
                    if (fits(onlyO)) { lk = onlyO; hasSafe = true; }
                  }
                } else if (p.extChunk) {
                  const onlyO = Object.assign({}, base, { png: wp.pngO });
                  if (fits(onlyO)) { lk = onlyO; hasSafe = true; }
                }
              }
              if (lk && !fits(lk)) lk = null;
            }
            return { lk, hasSafe };
          };
          let cand = pick(look);
          // 皮肤图 + 披风图合起来放不下：优先保皮肤、去掉这次要补的 capePng（行里仍保留联机披风编号）
          if (!cand.lk && capePng) {
            const noCape = Object.assign({}, look); delete noCape.capePng;
            const c2 = pick(noCape);
            if (c2.lk) {
              look = noCape; capePng = null;
              r = r.slice(); r[6] = Object.assign({}, d, { look });
              cand = c2;
            }
          }
          if (cand.lk) {
            const need = !!sid && (!sent.has(sid) || (cand.hasSafe && !sentSafe.has(sid)));
            if (need && !pending.some((x) => x[0] === sid && (x[1] || !cand.hasSafe))) {
              const r2 = r.slice();
              r2[6] = Object.assign({}, d, { look: cand.lk });
              r = r2; pending.push([sid, cand.hasSafe]);
            }
          }
          // 没有皮肤图要补时，这一行带着披风图也必须能在当前连接一条消息里发出去
          if (capePng && !rowFits(r)) {
            const dd = Object.assign({}, d, { look: Object.assign({}, look) }); delete dd.look.capePng;
            const r2 = r.slice(); r2[6] = dd; r = r2; capePng = null;
          }
          if (capePng && capeKey) capePending.push(capeKey);
        }
      }
      ents.push(r);
    }
    p._snapPng = pending; p._snapCape = capePending;
    return { t: 'E', list: ents };
  }
  // 房主的皮肤外观：按指纹缓存，避免每个快照都给自定义皮肤重新算哈希
  portableLook() {
    const g = this.g, key = Skins.key(g);
    if (this.portableKey !== key || !this.portableVal) { this.portableKey = key; this.portableVal = Skins.portable(g); }
    return this.portableVal;
  }
  // a block changed in the host's world (game play, not generation): to the guests, and the chunk marked changed
  onBlock(x, y, z, id, meta, wl) { if (this.peers.size) p2pQueueBlock(this.blocks, this.blockIdx, [x, y, z, id, meta, wl]); }
  // a light roster with measured RTTs: the Tab list and the room panel use it on host and guests
  hostName() { return this.g.playerName || (Account.loggedIn && Account.name) || this.g.settings.netName || '房主'; }
  // 房主开关：是否允许房客打开 3D 地图 / 种子地图（默认允许，改完立即通知所有房客）
  setAllow3d(v) {
    v = !!v; const changed = this.allow3d !== v; this.allow3d = v;
    for (const p of this.peers.values()) if (p.joined && p.link && p.link.send) p.link.send({ t: 'allow3d', v });
    if (changed) { try { this.g.ui.message('房客打开 3D 地图：' + (v ? '允许' : '已禁止'), v ? '#55FF55' : '#FFAA00'); } catch (e) { } }
  }
  // 逐个房客的模组权限：默认都关；房主在 房间 → 模组 里打开后立即发过去
  modPerm(name) {
    if (!this.modPerms) this.modPerms = new Map();
    return Object.assign({ chain: false, ore: false, vslab: false }, this.modPerms.get(String(name).toLowerCase()) || {});
  }
  setModPerm(name, key, on) {
    if (!this.modPerms) this.modPerms = new Map();
    const n = String(name).toLowerCase(), cur = this.modPerm(name);
    cur[key] = !!on; this.modPerms.set(n, cur);
    for (const p of this.peers.values()) if (p.joined && String(p.name).toLowerCase() === n && p.link && p.link.send) p.link.send({ t: 'modperm', perms: cur });
  }
  roster() {
    const out = [{ name: this.hostName(), ping: 0, host: true, ad: p2pAd() }];
    for (const p of this.peers.values()) if (p.joined) out.push({ name: p.name, ping: typeof p.latency === 'number' ? p.latency : null, ad: p.ad ? 1 : 0 });
    return out;
  }
  sendRoster() { this.toAll({ t: 'roster', players: this.roster() }); }
  pingPeers() {
    for (const p of this.peers.values()) if (p.joined && p.link && p.link.send) {
      p.pingAt = performance.now();
      p.link.send({ t: 'ping', i: 'hp' + (this.pingSeq++) });
    }
  }
  kick(id) { const p = this.peers.get(id); if (!p) return; if (this.relay && this.relay.ws && this.relay.ws.readyState === 1) this.relay.ws.send(JSON.stringify({ t: 'kick', id })); else p.link.send({ t: 'kicked', reason: '房主请你离开了房间' }); setTimeout(() => this.dropPeer(id, '被房主请出了房间'), 300); }
  close() {
    this.state = 'closed';
    this._tinyClosing = true; clearTimeout(this._tinyReconnectTO); this._tinyReconnectTO = null; this._tinyReconnectStart = 0;
    clearInterval(this.pollTimer); clearTimeout(this.pollTO); clearTimeout(this.dimRetryTO);
    if (this.msig && this.msig.close) { try { this.msig.close(); } catch (e) { } }
    for (const p of this.peers.values()) {
      try { p.link.send({ t: 'closed' }); } catch (e) { }
      p.link.close(); clearTimeout(p.discTimer); clearTimeout(p.failTimer);
      if (p.avatar) p.avatar.dead = true;
    }
    this.peers.clear();
    if (this.tinySig) { try { this.tinySig.close(); } catch (e) { } this.tinySig = null; }
    if (this.relay) this.relay.close();
    else if (this.sigMode === 'http' && this.code && this.pid) p2pApi('leave', { code: this.code, peerId: this.pid }).catch(() => { });
    if (this.g.p2pHost === this) this.g.p2pHost = null;
  }
}

// ================================== the guest ==================================
class LocalGuest {
  constructor(g, code, name) { this.g = g; this.code = code; this.name = name; this.reqs = new Map(); this.nextReq = 1; this.mirrors = new Map(); this.picks = new Map(); this.beSnap = new Map(); this.outBlocks = []; this.outBlockIdx = new Map(); this.stateKey = null; this.state = 'connecting'; this.joined = false; this.ready = false; this.latency = null; this.pingSeq = 0; this.pingAt = 0; this.roster = null; this.looks = new Map(); this.lookKey = null; this.msig = null; this.tinySig = null; this.sigMode = ''; this.switching = false; this.dimSeq = 0; this.dimKeys = null;
    this.allow3d = true; this.connOK = false; this.relayTimer = null; this.discTimer = null; this.relayFailTimer = null;
    this.rcTries = 0; this.rcTimer = null; this.userLeft = false; this.pingHist = []; }
  async join() {
    this.state = 'connecting';
    return this.joinSignal();
  }
  // 中继房间：一条 WebSocket 走服务器，不受 NAT / 公网 IP 影响
  joinRelay() {
    return new Promise((res, rej) => {
      this.res = res; this.rej = rej; this.state = 'connecting';
      const G = this.relayGuest = new RelayGuest(this.code, this.name);
      G.join()
        .then((j) => {
          this.pid = j.peerId; this.hostName = j.host;
          this.link = G.attach((x) => this.onMsg(x), (st) => {
            if (st === 'open') this.hello();
            if ((st === 'failed' || st === 'closed' || st === 'disconnected') && this.state !== 'left') this.lost(st === 'failed' ? '中继连接失败' : '和房主的中继连接断开了', true);
          });
          setTimeout(() => { if (this.state === 'connecting') this.lost('连接超时：房主可能不在，或中继服务器繁忙'); }, 30000);
          res();
        })
        .catch((e) => { this.state = 'left'; rej(new Error(e.message || '连不上中继服务器')); });
    });
  }
  // 信令：优先 TinyMC WebSocket /p2p（可中转）；官方服务器连不上 / 刚连上就断时，自动改用备用通道（公共 MQTT → 旧版 HTTP 信令），邀请码不变
  async joinSignal() {
    this.state = 'connecting';
    const pmode = p2pMode(), tinyWs = p2pTinyWsUrl();
    this._tinyTried = false; this._tinyFallback = false; this._swClassic = false;
    if (tinyWs && pmode !== 'classic') {
      this._tinyTried = true;
      try {
        const sig = new P2PTinyGuestSig();
        let tinyJoined = false;
        sig.onSignal = (data) => { if (this.link && this.link.signal) this.link.signal(data, (d) => this.sig(d)).catch((err) => console.warn('p2p', err)); };
        sig.onRelayData = (m) => { if (this.link && this.link.deliver) this.link.deliver(m); };
        sig.onClosed = (why, netDrop) => {
          if (!tinyJoined || this.tinySig !== sig || this.state === 'left' || this._swClassic) return;
          // 直连已经通了就不因为信令服务器断线踢人：WebRTC 数据仍在点对点走
          if (this.link && !this.link.isRelay && this.connOK) {
            p2pEv('TinyMC 信令连接断开，现有 WebRTC 直连不受影响');
            return;
          }
          // 还没连上房主就断了（官方服务器崩溃循环）：自动改用备用联机通道加入同一个邀请码
          if (this.state === 'connecting') { this.switchToClassicJoin(sig, why || '联机信令连接断开'); return; }
          this.lost(why || '房主关闭了房间', !!netDrop);
        };
        const j = await p2pTinyRetry(() => sig.join(this.code, this.name), 2, (e, i, n) => {
          p2pEv('TinyMC 联机服务器没响应，正在重试（' + (i + 1) + '/' + n + '）：' + (e && e.message || e));
          try { this.g.ui.message('TinyMC 联机服务器响应慢，正在重试…', '#FFD24A'); } catch (_) { }
        });
        if (sig.dead) throw new Error('TinyMC 联机服务器刚连上就断开了');
        this.pid = 'ws-' + p2pGenPid(); this.hostName = j.host || 'Host';
        this.tinySig = sig; this.sigMode = 'ws'; this.ice = p2pTinyIce(j.ice); tinyJoined = true;
        p2pEv('已通过 TinyMC WebSocket 信令找到房间，等待房主握手');
        return await new Promise((res, rej) => { this.res = res; this.rej = rej; this.setupLink(this.ice, 'ws'); res(); });
      } catch (e) {
        console.warn('p2p tinymc ws guest:', e && e.message || e);
        if (this.tinySig) { try { this.tinySig.onClosed = null; this.tinySig.close(); } catch (_) { } }
        this.tinySig = null; if (this.sigMode === 'ws') this.sigMode = '';
        if (this.state === 'left') throw new Error('TinyMC 联机失败：' + (e && e.message || e));
        p2pEv('TinyMC 联机服务器连不上（' + (e && e.message || e) + '），改用备用联机通道加入同一邀请码');
        this._tinyFallback = true;
        try { this.g.ui.message('TinyMC 官方服务器暂时不可用，已自动改用备用联机通道…', '#FFD24A'); } catch (_) { }
      }
    }
    return await this.joinClassicSignal();
  }
  // 备用联机通道 / 经典模式：公共 MQTT 信令，不行再旧版 HTTP 信令（邀请码不变）
  async joinClassicSignal() {
    this.state = 'connecting';
    try {
      const pid = p2pGenPid(), sig = new MqttGuestSig();
      sig.onMsg = (m) => this.onSignal(m);
      await sig.join(this.code, this.name, pid);
      if (this.state === 'left') { try { sig.leave(); } catch (e) { } return; }
      this.pid = pid; this.msig = sig; this.sigMode = 'mqtt'; this.ice = p2pIceNow();
      p2pEv('已通过公共 MQTT 信令找到房间层，等待房主握手');
      return await new Promise((res, rej) => { this.res = res; this.rej = rej; this.setupLink(this.ice, 'mqtt'); res(); });
    } catch (e) { console.warn('p2p mqtt guest:', e && e.message || e); this.msig = null; if (this.sigMode === 'mqtt') this.sigMode = ''; }
    return new Promise((res, rej) => {
      this.res = res; this.rej = rej;
      p2pApi('join', { code: this.code, name: this.name })
        .then((j) => {
          this.pid = j.peerId; this.hostName = j.host; this.ice = j.ice; this.sigMode = 'http';
          this.startPoll();
          this.setupLink(j.ice, 'http'); res();
        })
        .catch((e) => { this.state = 'left'; rej(new Error(e.message || '连不上游戏服务器')); });
    });
  }
  // TinyMC 信令在还没连上房主前断了（官方服务器崩溃循环）：关掉旧的，改用备用通道加入同一个邀请码
  switchToClassicJoin(sig, why) {
    if (this.state !== 'connecting' || this._swClassic) return;
    this._swClassic = true;
    p2pEv('TinyMC 信令中断（' + (why || '连接断开') + '），改用备用联机通道加入同一邀请码：' + this.code);
    if (sig) { sig.onClosed = null; sig.onSignal = null; sig.onRelayData = null; sig.closed = true; try { sig.close(); } catch (e) { } }
    if (this.tinySig === sig) this.tinySig = null;
    if (this.sigMode === 'ws') this.sigMode = '';
    clearTimeout(this.conTimer); clearTimeout(this.relayTimer); this.relayTimer = null; clearTimeout(this.discTimer); this.discTimer = null;
    const old = this.link; this.link = null; try { old && old.close(); } catch (e) { }
    this._tinyFallback = true;
    try { this.g.ui.message('TinyMC 官方服务器暂时不可用，已自动改用备用联机通道…', '#FFD24A'); } catch (_) { }
    this.joinClassicSignal().catch((e) => { if (this.state === 'connecting') this.lost('TinyMC 官方服务器和备用联机通道都连不上：' + (e && e.message || e), false); });
  }
  setupLink(ice, mode) {
    this.connOK = false;
    const pcLink = this.link = new P2PLink(ice, (x) => this.onMsg(x), (st) => {
      if (this.link !== pcLink || this.state === 'left') return;
      if (st === 'open') { this.connOK = true; clearTimeout(this.relayTimer); this.relayTimer = null; clearTimeout(this.discTimer); this.discTimer = null; this.hello(); return; }
      if (st === 'connected') { this.connOK = true; clearTimeout(this.discTimer); this.discTimer = null; return; }
      if (mode === 'ws' && this.tinySig) {
        // TinyMC：ICE 短暂断开先等 4 秒；超过/连接失败就自动改走同一信令连接中转，不断开世界
        if (st === 'disconnected') {
          if (!this.discTimer) this.discTimer = setTimeout(() => { this.discTimer = null; if (this.link === pcLink && this.state !== 'left') this.useTinyRelay('连接中断'); }, 4000);
          return;
        }
        if (st === 'failed' || st === 'closed') { this.useTinyRelay(st === 'failed' ? '连接失败' : '连接关闭'); return; }
        return;
      }
      if ((st === 'failed' || st === 'closed' || st === 'disconnected') && this.state !== 'left') this.lost(st === 'failed' ? '没连上房主（网络不通：可以换个网络再试，或者让房主开服务器上的公开房间）' : '和房主的连接断开了', true);
    });
    const pc = this.link.make((d) => this.sig(d));
    this.link.canRestart = true;
    pc.ondatachannel = (ev) => { if (ev.channel && ev.channel.label === 'bulk') this.link.wireBulk(ev.channel); else this.link.wire(ev.channel); };
    clearTimeout(this.conTimer);
    this.conTimer = setTimeout(() => { if (this.state === 'connecting') this.lost('连接超时：房主的网络可能不通'); }, 30000);
    if (mode === 'ws') {
      clearTimeout(this.relayTimer);
      this.relayTimer = setTimeout(() => {
        this.relayTimer = null;
        if (!this.connOK && this.link === pcLink && this.state !== 'left') this.useTinyRelay('连接超时');
      }, 8000);
    }
    if (mode === 'mqtt') {
      clearTimeout(this.noHostTimer);
      this.noHostTimer = setTimeout(() => {
        if (this.state === 'connecting' && !(this.msig && this.msig.gotHost)) this.lost('没有找到这个房间：检查邀请码，或房主还没开好房间' + (this._tinyFallback ? '（TinyMC 官方服务器暂时不可用，已自动走备用通道）' : ''));
      }, 9000);
    }
  }
  // WebRTC 打洞失败：改走 TinyMC 信令连接中转到房主（先发 relay_req，房主随后把该房客换成中转链路并发 welcome）
  useTinyRelay(why) {
    if (this.state === 'left' || (this.link && this.link.isRelay) || !this.tinySig || this.sigMode !== 'ws') return;
    clearTimeout(this.relayTimer); this.relayTimer = null;
    clearTimeout(this.discTimer); this.discTimer = null;
    const old = this.link, ws = this.tinySig && this.tinySig.ws;
    if (!ws || ws.readyState !== 1) {
      this.lost('联机信令连接已断开，无法切换到服务器中转', true);
      return;
    }
    const relay = this.link = new P2PTinyRelayLink(ws, null, (x) => this.onMsg(x));
    this.connOK = false;
    try { old && old.close(); } catch (e) { }
    p2pEv('WebRTC 未连通（' + why + '），改用 TinyMC 信令连接中转');
    this.tinySig.relayReq();
    // 已经加入后中途掉线：把还在等回复的区块请求用中转链路重发一遍
    if (this.reqInfo && this.reqInfo.size) {
      for (const [id, info] of this.reqInfo) {
        if (!this.reqs.has(id)) continue;
        if (this.pieces) this.pieces.delete(id);
        this.send({ t: 'chunk', id, cx: info.cx, cz: info.cz, dim: info.dim || this.g.dim });
      }
    }
    if (this.state === 'connecting') {
      this.hello();
      clearTimeout(this.relayFailTimer);
      this.relayFailTimer = setTimeout(() => {
        if (this.state === 'connecting' && this.link === relay) this.lost('连接超时：房主的网络可能不通');
      }, 15000);
    }
  }
  sig(data) {
    if (this.tinySig && this.sigMode === 'ws') { this.tinySig.signal(data); return; }
    if (this.msig && this.sigMode === 'mqtt') { this.msig.signal(data); return; }
    p2pApi('signal', { code: this.code, from: this.pid, to: 'host', data }).catch(() => { });
  }
  startPoll() {
    clearInterval(this.pollTimer); clearTimeout(this.pollTO);
    const tick = async () => {
      if (this.state === 'left') return;
      let ok = true;
      try { const j = await p2pApi('poll', { code: this.code, peerId: this.pid }); (j.messages || []).forEach((m) => this.onSignal(m)); } catch (e) { ok = false; }
      if (this.state === 'left') return;
      const fast = ok && (this.state === 'connecting' || !this.meta);
      this.pollTO = setTimeout(tick, fast ? p2pPollFast : p2pPollSlow);
    };
    tick();
  }
  gotHostMsg() {
    if (this.noHostTimer) { clearTimeout(this.noHostTimer); this.noHostTimer = null; }
    if (this.msig && this.msig.hostFound) this.msig.hostFound();
  }
  onSignal(m) {
    this.gotHostMsg();
    if (m.t === 'signal') this.link && this.link.signal(m.data, (d) => this.sig(d)).catch((err) => console.warn('p2p', err));
    else if (m.t === 'closed') this.lost('房主关闭了房间');
    else if (m.t === 'gone') this.lost(this.state === 'connecting' ? '没有找到这个房间（房主可能已经离开）' : '房主把你移出了房间');
  }
  // 网络掉线（不是房主关房/被踢/自己离开）：自动重连同一个房间，最多 3 次（间隔 0.6s / 1.6s / 3.2s）
  scheduleReconnect(why) {
    if (this.userLeft || (this.rcTries || 0) >= 3) return false;
    clearTimeout(this.rcTimer);
    this.rcTries = (this.rcTries || 0) + 1;
    this.state = 'reconnecting'; this.joined = false; this.ready = false;
    p2pEv('连接中断，准备自动重连（' + this.rcTries + '/3）：' + why);
    try { this.g.ui.message(`连接中断，正在自动重连（${this.rcTries}/3）…`, '#FFFF55'); } catch (e) { }
    const wait = [600, 1600, 3200][this.rcTries - 1] || 1600;
    this.rcTimer = setTimeout(() => { this._reconnectTry().catch((e) => { p2pEv('重连出错：' + (e && e.message || e)); }); }, wait);
    return true;
  }
  async _reconnectTry() {
    if (this.state !== 'reconnecting') return;
    this.state = 'connecting';
    p2pEv('开始自动重连（第 ' + this.rcTries + ' 次）');
    this.reqs = new Map(); this.nextReq = 1; this.mirrors = new Map(); this.picks = new Map(); this.beSnap = new Map(); this.outBlocks = []; this.outBlockIdx = new Map(); this.stateKey = null;
    this.roster = null; this.latency = null; this.pingAt = 0;
    this.wkeys = null; this.wbes = null; this.wkeysD = null; this.wbesD = null; this.lookKey = null; this.switching = false; this.dimKeys = null; this.meta = null;
    this.msig = null; this.tinySig = null; this.sigMode = ''; this.link = null; this.pieces = null;
    this.connOK = false; clearTimeout(this.relayTimer); clearTimeout(this.discTimer); clearTimeout(this.relayFailTimer); this.relayTimer = this.discTimer = this.relayFailTimer = null;
    try { await this.joinSignal(); } catch (e) {
      if (this.state === 'connecting') this.lost(String(e && e.message || '连不上房主'), true);
    }
  }
  lost(why, netDrop) {
    if (this.state === 'left') return;
    const was = this.state; this.state = 'left';
    clearInterval(this.pollTimer); clearTimeout(this.pollTO); clearTimeout(this.noHostTimer); clearTimeout(this.conTimer);
    clearTimeout(this.relayTimer); clearTimeout(this.discTimer); clearTimeout(this.relayFailTimer); this.relayTimer = this.discTimer = this.relayFailTimer = null;
    if (this.helloTimer) { clearInterval(this.helloTimer); this.helloTimer = null; }
    try { this.link && this.link.close(); } catch (e) { }
    try { this.relayGuest && this.relayGuest.close(); } catch (e) { }
    if (this.tinySig) { try { this.tinySig.close(); } catch (e) { } }
    if (this.msig && this.sigMode === 'mqtt') { try { this.msig.close(); } catch (e) { } }
    else if (!this.relayGuest && !this.tinySig && was !== 'connecting' && this.code && this.pid) p2pApi('leave', { code: this.code, peerId: this.pid }).catch(() => { });
    const g = this.g;
    p2pEv('连接断开（' + was + '）：' + why);
    // 房客的网络抖动：不断开世界，后台重连同一个房间
    const rcActive = (this.rcTries || 0) > 0;
    if (!this.userLeft && (netDrop || rcActive)) {
      if (this.scheduleReconnect(why)) {
        if (was === 'connecting' && !rcActive) { this.rej && this.rej(new Error(why)); }
        return;
      }
    }
    if (was === 'connecting' && !rcActive) { this.rej && this.rej(new Error(why)); return; }
    if (g.p2pGuest === this) { g.p2pGuest = null; g.worldMeta = null; g.startTitle(); g.ui.open(new ConfirmScreen(g, '离开了联机房间', why, '返回标题画面', () => g.ui.open(new TitleScreen(g)))); }
  }
  leave() {
    if (this.state === 'left') return;
    this.userLeft = true; clearTimeout(this.rcTimer);
    this.sendState(true);
    try { this.link && this.link.send({ t: 'bye' }); } catch (e) { }
    this.state = 'left';
    clearInterval(this.pollTimer); clearTimeout(this.pollTO); clearTimeout(this.noHostTimer); clearTimeout(this.conTimer);
    clearTimeout(this.relayTimer); clearTimeout(this.discTimer); clearTimeout(this.relayFailTimer); this.relayTimer = this.discTimer = this.relayFailTimer = null;
    if (this.helloTimer) { clearInterval(this.helloTimer); this.helloTimer = null; }
    if (this.tinySig) { try { this.tinySig.leave(); } catch (e) { } }
    else if (this.msig && this.sigMode === 'mqtt') { try { this.msig.leave(); } catch (e) { } }
    else if (this.relayGuest) this.relayGuest.close();
    else if (this.code && this.pid) p2pApi('leave', { code: this.code, peerId: this.pid }).catch(() => { });
    setTimeout(() => { try { this.link && this.link.close(); } catch (e) { } }, 300);
  }
  send(o) { return this.link && this.link.send(o); }
  // 数据通道可能比 welcome 早打开；hello 让房主重发 welcome（welcome 因背压/大小被丢时不会永久卡在连接）。
  hello() {
    this.send({ t: 'hello', ext: 1, v: 2, caps: { ext: 1 } });
    if (this.helloTimer) return;
    this.helloTimer = setInterval(() => {
      if (this.state === 'connecting') this.send({ t: 'hello' });
      else { clearInterval(this.helloTimer); this.helloTimer = null; }
    }, 1200);
  }
  // the host's world, as a world of this game: its store id makes the chunk reads go to the host
  async onWelcome(m) {
    const g = this.g, id = 'p2p~' + this.code;
    // OpusMC 房主的 welcome 带 locatorBar/allow3d/radio 等字段；官方 TinyMC 房主没有：决定房客发皮肤时优先原图还是兼容版
    this.hostOpus = ('locatorBar' in m) || ('allow3d' in m) || ('radio' in m);
    const curDim = (m.dim === 'nether' || m.dim === 'end') ? m.dim : 'overworld';
    const wbes0 = [...(this.wbes || []), ...((this.wbesD && this.wbesD[curDim]) || [])];
    const permNorm = (p) => (typeof modPermNormalize === 'function' ? modPermNormalize(p) : { chain: !!(p && p.chain), ore: !!(p && p.ore) });
    this.modPerms = permNorm(m.modPerms);
    this.allow3d = m.allow3d !== false;
    g.guestModPerms = this.modPerms; g._oreCache = null;
    this.meta = {
      id, name: m.name + '（联机）', seed: String(m.seed), gen: m.gen || 2, mode: m.mode, flat: !!m.flat, flatLayers: m.flatLayers, flatBiome: m.flatBiome, flatOpts: m.flatOpts, biome: m.biome, worldType: m.worldType, experiments: m.experiments, gameRules: m.gameRules || {},
      structures: m.structures !== false, difficulty: m.difficulty, hardcore: m.hardcore, cheats: true,
      dim: curDim, time: m.time, weather: m.weather, rainTarget: m.rain, spawn: m.spawn, near: m.near, tutorial: -1, dims: { [curDim]: { blockEntities: Object.fromEntries(wbes0.filter(([k, be]) => beKey(k) && be && typeof be === 'object')), mobs: [] } },
      player: m.saved || null, created: Date.now(), lastPlayed: Date.now(),
    };
    // 每个维度一份区块键集合（主世界 / 下界 / 末地各管各的）
    this.dimKeys = {}; this.dimKeys[curDim] = new Set([...(this.wkeys || []), ...((this.wkeysD && this.wkeysD[curDim]) || [])]);
    if (Array.isArray(m.preKeys)) for (const k of m.preKeys) this.dimKeys[curDim].add(k);
    this.wkeys = null; this.wbes = null; this.wkeysD = null; this.wbesD = null;
    for (const [k, be] of wbes0) if (beKey(k) && be && typeof be === 'object') this.beSnap.set(k, beJson(be));
    this.roster = Array.isArray(m.roster) ? m.roster.slice() : [{ name: m.host || '房主', ping: 0, host: true }];
    if (!this.roster.some((p) => p.name === this.name)) this.roster.push({ name: this.name, ping: null, ad: p2pAd() });
    // skins already known when entering: the host and the other guests, each with its PNG when custom
    if (Array.isArray(m.looks)) for (const x of m.looks) { const l = p2pLook(x && x.look); if (l && x.name) this.looks.set(String(x.name), l); }
    if (m.hostLook) { const l = p2pLook(m.hostLook); if (l) this.looks.set(m.host || '房主', l); }
    if (this.helloTimer) { clearInterval(this.helloTimer); this.helloTimer = null; }
    this.rcTries = 0;
    this.stateKey = null; this.outBlockIdx = new Map(); this.outBlocks = [];
    g.p2pGuest = this; this.joined = true; this.state = 'joined';
    p2pEv('已进入房间：' + (m.host || '房主') + '（' + (this.sigMode || '?') + ' 信令）');
    await g.loadWorld(id);
    // 房客的页面往往不是从世界里的点击开始音效上下文；进房间后必须再初始化一次，否则整套 Sound.ctx 为空、
    // 连自己的走路/挖掘都没有声音（2026-11-23 房客反馈）。
    try { if (typeof Sound !== 'undefined') { Sound.init(); if (Sound.ctx && Sound.ctx.state === 'suspended') Sound.ctx.resume(); } } catch (e) { }
    // a first visit: next to the host
    // 第一次进房：用房主所在的 XZ 柱子的真实地表高度出生，而不是房主坐标 +1/+0.5。
    // 房主刚落地、在斜坡边或站在树下时，+1/+0.5 会把房客塞进树干/山体，进世界满屏是方块内壁，
    // 看起来像“卡在地形下载”。surfaceY 是当前区块已经生成后的最高实体方块，脚站在它上面一定在空气里。
    if (!m.saved && m.near) {
      const p = g.player, wx = Math.floor(m.near[0]), wz = Math.floor(m.near[2]);
      let wy = g.world.surfaceY(wx, wz) + 1;
      if (!(wy > 1)) wy = m.near[1] + 2;
      p.pos = [wx + 0.5, wy, wz + 0.5]; p.prev = [...p.pos]; p.spawn = m.spawn;
    }
    if (m.sponsor && m.sponsor.text) g.pendingPin = { text: String(m.sponsor.text).slice(0, 80), ms: clamp(+m.sponsor.seconds || 30, 0, 300) * 1000 };
    g.ui.message(`已进入 ${m.host} 的联机房间` + (m.players && m.players.length ? `（还有 ${m.players.join('、')}）` : ''), '#55FF55');
    this.res && this.res();
  }
  onMsg(m) {
    const g = this.g;
    if (m.t === 'rules') { g.gameRules = Object.assign({}, m.rules || {}); if (g.worldMeta) g.worldMeta.gameRules = Object.assign({}, g.gameRules); return; }
    if (m instanceof Uint8Array) {
      const id = m.length >= 5 ? new DataView(m.buffer, m.byteOffset).getUint32(1) : -1, r = this.reqs.get(id);
      if (m[0] === 1) { if (r) { this.reqs.delete(id); r(m.length > 5 ? p2pUnpackChunk(m.subarray(5)) : null); } }
      // a chunk in pieces (p2pFrames): put together at the last one
      else if (m[0] === 2 && r && m.length > 6) {
        const ps = this.pieces || (this.pieces = new Map()), l = ps.get(id) || []; l.push(m.slice(6));
        if (!m[5]) { ps.set(id, l); return; }
        ps.delete(id); this.reqs.delete(id);
        const all = new Uint8Array(l.reduce((s, b) => s + b.length, 0)); let o = 0; for (const b of l) { all.set(b, o); o += b.length; }
        // (its length as its header says, or nothing: a piece lost on the way gave a chunk of shifted blocks)
        r(p2pChunkValid(all) ? p2pUnpackChunk(all) : null);
      }
      return;
    }
    switch (m.t) {
      case 'wkeys': {
        const list = Array.isArray(m.list) ? m.list : [];
        const dim = p2pNormDim(m.dim);
        if (!this.dimKeys) { const D = this.wkeysD || (this.wkeysD = {}); (D[dim] || (D[dim] = [])).push(...list); break; }
        const ks = this.dimKeys[dim] || (this.dimKeys[dim] = new Set());
        for (const k of list) ks.add(k);
        // welcome 之后补发的远处键：world.savedIndex 同步扩大，客人到远处也能命中房主的改动。
        if (g.worldMeta && g.worldMeta === this.meta && g.world && g.dim === dim && g.world.savedIndex) for (const k of list) g.world.savedIndex.add(k);
        break;
      }
      case 'wbes': {
        const list = Array.isArray(m.list) ? m.list : [];
        const dim = p2pNormDim(m.dim);
        if (!this.dimKeys || !this.meta) { const D = this.wbesD || (this.wbesD = {}); (D[dim] || (D[dim] = [])).push(...list); break; }
        // welcome 之后才到的方块实体：写进该维度的表；如果正是当前维度再同步进当前世界（否则箱子是空的）
        const md = this.meta.dims[dim] || (this.meta.dims[dim] = { blockEntities: {}, mobs: [] });
        if (!md.blockEntities) md.blockEntities = {};
        const live = g.worldMeta === this.meta && g.dim === dim && g.blockEntities;
        for (const [k, be] of list) {
          if (!beKey(k) || !be || typeof be !== 'object') continue;
          md.blockEntities[k] = be;
          if (live) { g.blockEntities.set(k, be); this.beSnap.set(k, beJson(be)); }
        }
        break;
      }
      // 房主（及其他房客经房主转来）的声音，在本机同一套音效引擎里播放
      case 'snd': if (window.p2pPlaySound) window.p2pPlaySound(m); break;
      // RTT：房主回 pong；房主广播的 roster 里有所有人的延迟（房主自己的不算）
      case 'ping': this.send({ t: 'pong', i: m.i }); break;
      case 'pong': if (typeof m.i === 'string' && m.i[0] === 'g' && this.pingAt) {
        this.latency = Math.max(0, Math.round(performance.now() - this.pingAt)); this.pingAt = 0;
      } break;
      case 'roster': if (Array.isArray(m.players)) this.roster = m.players; break;
      case 'allow3d': {
        const v = m.v !== false, changed = this.allow3d !== v;
        this.allow3d = v;
        if (typeof notifyRoom3DPermission === 'function') {
          if (changed) notifyRoom3DPermission(g, true);
          else if (!v) notifyRoom3DPermission(g, false);
        }
        break;
      }
      case 'modperm': {
        this.modPerms = (typeof modPermNormalize === 'function' ? modPermNormalize(m.perms) : { chain: !!(m.perms && m.perms.chain), ore: !!(m.perms && m.perms.ore) }); g.guestModPerms = this.modPerms; g._oreCache = null;
        const on = Object.keys(this.modPerms).filter((k) => this.modPerms[k]);
        g.ui.message(on.length ? '房主允许你使用：' + (this.modPerms.chain ? '连锁挖掘 ' : '') + (this.modPerms.ore ? '矿透视 ' : '') + (this.modPerms.vslab ? '竖直半砖' : '') : '房主关闭了你的模组权限', on.length ? '#55FF55' : '#FFAA00');
        break;
      }
      case 'look': {
        const l = p2pLook(m.look), name = String(m.name || '');
        if (!l || !name) break;
        this.looks.set(name, l);
        for (const e of g.entities) if (e.type === 'player' && e.name === name) e.look = l;
        break;
      }
      case 'welcome': if (this.state === 'connecting') this.onWelcome(m).catch((e) => this.lost('进入失败：' + e.message)); break;
      case 'B': {
        const w = g.world; if (!w || g.worldMeta !== this.meta) break;
        p2pBlocks.applying++;
        try {
          for (const [x, y, z, id, meta, wl] of m.list) {
            const k = ckey(x >> 4, z >> 4);
            if (this.dimKeys) { const ks = this.dimKeys[g.dim] || (this.dimKeys[g.dim] = new Set()); ks.add(k); }
            if (w.savedIndex) w.savedIndex.add(k);
            // 1: 和原来一样通知邻居，但同时重算光照（原来的 3 只通知、跳过了光照）
            if (w.chunks.has(k)) { w.setBlock(x, y, z, id, meta, 1); if (wl !== undefined) w.setWaterlogged(x, y, z, !!wl); }
            else if (w.savedChunks) w.savedChunks.delete(k); // (read again from the host when it loads)
          }
        } finally { p2pBlocks.applying--; }
        g.flushMesh();
        break;
      }
      case 'be': if (beKey(m.k) && m.data) { const be = g.blockEntities.get(m.k); if (be) { for (const k in m.data) be[k] = m.data[k]; } else g.blockEntities.set(m.k, m.data); this.beSnap.set(m.k, beJson(g.blockEntities.get(m.k))); const mdd = this.meta && this.meta.dims && this.meta.dims[g.dim]; if (mdd) { if (!mdd.blockEntities) mdd.blockEntities = {}; mdd.blockEntities[m.k] = g.blockEntities.get(m.k); } } break;
      case 'E': {
        if (!Array.isArray(m.list)) break;
        if (m.more) { (this.eParts || (this.eParts = [])).push(...m.list); break; }
        const list = this.eParts ? this.eParts.concat(m.list) : m.list; this.eParts = null;
        this.onEntities(list); break;
      }
      case 'env': g.worldTime = m.time; g.weather = m.weather; g.rainTarget = m.rain; g.difficulty = m.difficulty; break;
      case 'hurt': {
        const p = g.player; if (!p || p.deathTime > 0) break;
        const from = m.from ? { pos: m.from, type: 'mob', name: m.name } : null;
        try { p.hurt(m.dmg, { type: m.kind === 'player' ? 'player' : m.kind || 'mob', attacker: from, entity: from }); } catch (e) { p.hurt(m.dmg, { type: 'generic' }); }
        break;
      }
      // what didn't fit goes back to the host's world (inv.add returns the count left: the old check, left.count, was
      // never true - the rest was lost); an item this game doesn't have goes back whole
      case 'give': {
        if (!m.stack || typeof m.stack !== 'object') break;
        const st = knownStack({ ...m.stack }, g, 'p2p give'), left = st ? g.player.inv.add(st) : m.stack.count | 0;
        if (st && left < st.count) Sound.ev && Sound.ev('entity.item.pickup', null, 0.2, 1.5);
        if (left > 0) this.send({ t: 'drop', stack: { ...(st || m.stack), count: left }, pos: g.player.pos.slice(0, 3) });
        break;
      }
      case 'xp': g.addXp(m.n | 0); Sound.ev && Sound.ev('entity.experience_orb.pickup', null, 0.1, 1); break;
      case 'chat': { const adn = !m.sys && (m.ad || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(m.name))); g.ui.message(m.sys ? m.text : `<${adn ? '[管理员] ' : ''}${m.name}> ${m.text}`, m.sys ? '#FFFF55' : '#FFFFFF'); break; }
      case 'adv': { const a = advFromMsg(m.title, m.frame); if (a) g.ui.message(advAnnounceText(String(m.name || '?').slice(0, 24), a), advColor(a)); break; }
      case 'mark': Marks.add(String(m.name).slice(0, 16), (m.pos || []).map((v) => v | 0)); g.ui.message(`${m.name} 标记了一个位置`, '#FFD24A'); break;
      case 'tp': {
        const p = g.player; if (!p || !Array.isArray(m.pos) || m.pos.length < 3) break;
        const to = m.pos.slice(0, 3).map(Number); if (!to.every(Number.isFinite)) break;
        if (p.vehicle && p.dismount) p.dismount();
        p.pos = [...to]; p.prev = [...to]; if (p.vel) p.vel = [0, 0, 0]; p.fallDist = 0;
        if (Number.isFinite(m.yaw)) p.yaw = m.yaw;
        if (Number.isFinite(m.pitch)) p.pitch = m.pitch;
        this.sendState(true);
        break;
      }
      case 'tpmsg': g.ui.message(String(m.text || '传送失败'), m.color || '#FF5555'); break;
      case 'dim': this.gotHostMsg(); this.onDim(m).catch((e) => console.warn('p2p dim', e)); break;
      case 'kicked': this.lost(m.reason || '房主请你离开了房间'); break;
      case 'closed': this.lost('房主关闭了房间'); break;
    }
  }
  // the host's entities, as mirrors: made, moved, removed
  onEntities(list) {
    const g = this.g, seen = new Set(), live = new Set(g.entities);
    for (const r of list) {
      if (!Array.isArray(r)) continue;
      const [id, type, x, y, z, yaw, d] = r;
      if (![x, y, z].every(Number.isFinite) || (type === 'player' && !(d && typeof d === 'object'))) continue;
      // (a dropped item as this game has it, or not at all: the mirror's stack was taken as sent, with no check -
      // an item of a newer version threw wherever it was drawn or read)
      const st = type === 'item' ? d && knownStack({ id: d.id, count: d.n || 1, dmg: 0 }, g, 'p2p item') : null;
      if (type === 'item' && !st) continue;
      seen.add(id);
      let e = this.mirrors.get(id);
      // a mirror no longer in the world (its tick threw 5 times running - tickEntity drops those -, or it finished
      // dying): made again. It was kept and moved, never drawn - a player seen once and then never again
      if (e && (e.dead || !live.has(e) || e.mirrorType !== type)) { if (e.mirrorType === type && e.deathTime > 0 && d && d.dt) continue; e.dead = true; e = null; }
      if (!e) {
        if (type === 'player') e = new NetPlayer(g, x, y, z, d.name);
        else if (type === 'item') { e = new ItemEntity(g, x, y, z, st, [0, 0, 0]); e.tick = netItemTick; e.pickup = 1e9; }
        else if (type === 'xp') { e = new ExperienceOrb(g, x, y, z, d.v || 1); e.tick = netItemTick; }
        else { try { e = createMob(g, type, x, y, z); } catch (err) { e = null; } if (!e) continue; }
        e.p2pMirror = true; e.p2pId = id; e.mirrorType = type; e.remote = true; e.alwaysTick = true; e.persistent = false;
        if (type !== 'item' && type !== 'xp') e.tick = netEntityTick;
        e.netPos = [x, y, z]; e.lerpN = 0; e.netYaw = e.yaw = e.bodyYaw = e.prevBodyYaw = yaw;
        // hitting a mirror hits the host's mob
        if (type !== 'item' && type !== 'xp') e.hurt = (dmg, src) => { if (type === 'player') return false; const p = g.player, k = [e.pos[0] - p.pos[0], e.pos[2] - p.pos[2]]; this.send({ t: 'hit', id, dmg, kb: k }); e.hurtTime = 10; return true; };
        g.entities.push(e); this.mirrors.set(id, e);
      }
      e.netPos = [x, y, z]; e.lerpN = 3; e.netYaw = yaw;
      if (type === 'player') { e.name = String(d.name || '?').slice(0, 32); e.p2pPeer = d.pid != null ? String(d.pid) : (id === -1 ? 'host' : e.p2pPeer || null); e.look = p2pLook(d.look) || this.looks.get(e.name) || null; e.heldId = p2pItem(d.held); e.armorItems = (Array.isArray(d.armor) ? d.armor : []).map((i) => (p2pItem(i) == null ? null : { id: i, count: 1 })); e.sneaking = d.sneak; if (d.swing && !(e.swingT > 0)) e.swingT = 6; e.netPitch = d.pitch; e.netHead = yaw; e.netSwim = d.swim; }
      else if (d && type !== 'item' && type !== 'xp') {
        e.netHead = yaw + (d.h || 0); e.netPitch = d.p; e.limbSwing = d.ls; e.limbAmt = d.la; e.prevLimb = d.ls;
        if (d.baby) e.baby = true; e.sheared = !!d.sh; e.woolColor = d.wc; if (d.sz !== undefined) e.size = d.sz; if (d.fuse !== undefined) e.fuse = d.fuse; if (e.type === 'creeper') e.ignited = !!d.ig;
        if (d.ht > (e.hurtTime || 0)) e.hurtTime = d.ht; if (d.dt && !e.deathTime) e.deathTime = 1; if (d.sw) e.swingT = d.sw; e.heldId = p2pItem(d.held); if (d.name) e.customName = d.name;
      } else if (type === 'item' && (!e.stack || e.stack.id !== st.id || e.stack.count !== st.count)) e.stack = st;
    }
    for (const [id, e] of this.mirrors) if (!seen.has(id)) { if (!(e.deathTime > 0)) e.dead = true; this.mirrors.delete(id); this.picks.delete(id); }
  }
  // this player, ten times a second
  sendState(final) {
    const g = this.g, p = g.player; if (!p) return;
    const m = { t: 'state', pos: p.pos.map((v) => +v.toFixed(2)), yaw: +p.yaw.toFixed(3), pitch: +p.pitch.toFixed(3), sneak: !!p.sneaking, swing: p.swingT > 0, held: p.inv.held ? p.inv.held.id : null,
      armor: p.inv.slots.slice(36, 40).map((s) => s && s.id), mode: g.mode, dead: p.deathTime > 0, flying: !!p.flying, swim: !!p.swimming, dim: g.dim, ad: p2pAd() };
    // (the look is big with a custom skin's PNG: only the first state and after a change carry it)
    const key = Skins.key(g), lookChanged = final || key !== this.lookKey;
    // 站着不动、状态没变时不重复 10 次/秒发同样的 state；每秒补一次心跳，final 或换皮肤/切维度必发
    const sKey = m.pos[0] + ',' + m.pos[1] + ',' + m.pos[2] + ',' + m.yaw + ',' + m.pitch + ',' + (m.sneak ? 1 : 0) + (m.swing ? 1 : 0) + ',' + m.held + ',' + m.armor.join('-') + ',' + m.mode + (m.dead ? 1 : 0) + (m.flying ? 1 : 0) + (m.swim ? 1 : 0) + ',' + m.dim;
    if (!final && !lookChanged && sKey === this.stateKey && g.tickCount % 20 !== 0) return;
    if (lookChanged) {
      const base = Object.assign({}, m);
      base.look = Object.assign({}, Skins.share(g), { ad: m.ad });
      m.look = p2pFitLookFor(this.link, base.look, (l) => Object.assign({}, base, { look: l }), !!this.hostOpus);
    }
    if (this.send(m)) { this.stateKey = sKey; if (lookChanged) this.lookKey = key; }
    if (final || g.tickCount % 200 === 0) this.send({ t: 'pstate', data: { pos: [...p.pos], yaw: p.yaw, pitch: p.pitch, health: p.health, food: p.food, sat: p.saturation, xp: p.xp, inv: p.inv.slots, sel: p.inv.sel, flying: p.flying, dim: g.dim, effects: [] } });
  }
  // the guest's own tick: the player and the mirrors; the host simulates the world
  tick() {
    const g = this.g, p = g.player;
    if (this.switching || this.state === 'reconnecting') return;
    if (this.state === 'joined' && this.link) { try { this.link.checkAlive(); } catch (e) { } }
    if (this.state === 'joined' && (g.tickCount % 20 === 0) && typeof this.latency === 'number') {
      this.pingHist.push(this.latency); if (this.pingHist.length > 60) this.pingHist.shift();
    }
    // 房的传送门 / 末地传送门方块 / 折跃门：客人本地也检测，门那边由 Game.prototype.changeDimension 的拦截转给房主
    if (this.state === 'joined' && g.dimData) g.guard('portals', () => g.tickPortals());
    if (this.state === 'joined' && g.tickCount % 100 === 0) {
      this.pingAt = performance.now();
      this.send({ t: 'ping', i: 'gp' + (this.pingSeq++) });
    }
    // (each part on its own: a throw in one skipped the rest of the tick - the dead mirrors stayed in the world, as
    // game.js's tick returns before its own clean-up for a guest)
    if (g.tickCount % 2 === 0) g.guard('p2p state', () => this.sendState());
    for (const e of g.entities) if (!e.dead) g.tickEntity(e);
    g.entities = g.entities.filter((e) => !e.dead);
    g.guard('particles', () => g.particles.tick());
    if (g.dim === 'overworld' && g.weather > 0.2 && g.tickCount % 2 === 0) g.guard('rain', () => g.rainParticles());
    // items and orbs within reach: asked for (the host gives them if they are still there); an item only with room for
    // it (vanilla: a full inventory leaves it on the ground - asked for anyway it came, went back, and came again)
    const fits = (st) => { const ms = maxStack(st.id); for (let i = 0; i < 36; i++) { const s = p.inv.slots[i]; if (!s || (sameKind(s, st) && s.count < ms && !ITEMS[s.id].durability)) return true; } return false; };
    for (const [id, e] of this.mirrors) {
      if (!(e instanceof ItemEntity || e instanceof ExperienceOrb) || e.dead || p.deathTime > 0 || g.mode === 'spectator') continue;
      if (Math.hypot(e.pos[0] - p.pos[0], e.pos[1] + 0.25 - (p.pos[1] + 0.9), e.pos[2] - p.pos[2]) > 1.6) continue;
      if (e instanceof ItemEntity && !(e.stack && ITEMS[e.stack.id] && fits(e.stack))) continue;
      const t = this.picks.get(id) || 0; if (performance.now() - t < 600) continue;
      this.picks.set(id, performance.now()); this.send({ t: 'pickup', id });
    }
    if (this.outBlocks.length && this.link) { const list = this.outBlocks.splice(0); this.outBlockIdx.clear(); p2pSendList(this.link, 'b', list); }
    // block entities this player changed (a chest it put things in): to the host
    if (g.tickCount % 10 === 0) for (const [k, be] of g.blockEntities) {
      if (!beKey(k) || !p2pNearBE(k, [p.pos], 128)) continue;
      const j = beJson(be);
      if (this.beSnap.get(k) !== j) { this.beSnap.set(k, j); this.send({ t: 'be', k, data: JSON.parse(j) }); }
    }
    // 房客的世界没有走 Game.tickWorld：必须在这里更新听者位置，否则远端音效全按 (0,0,0) 计算距离
    try { if (typeof Sound !== 'undefined') Sound.listener = { x: p.pos[0], y: p.pos[1] + 1.6, z: p.pos[2], yaw: p.yaw }; } catch (e) { }
  }
  // 房主切换维度了：全房间一起切到同一维度（等新维度的区块键 / 方块实体先到齐，再切世界）
  async onDim(m) {
    const g = this.g;
    if (this.state !== 'joined' || !this.joined) return;
    if (this.switching) return;
    const dim = p2pNormDim(m.dim), seq = m.seq | 0;
    if (seq <= (this.dimSeq || 0)) { this.send({ t: 'dimok', seq }); return; }
    this.dimSeq = seq; this.switching = true;
    const ok = () => { try { this.send({ t: 'dimok', seq }); } catch (e) { } };
    try {
      for (const e of this.mirrors.values()) e.dead = true;
      this.mirrors.clear(); this.picks.clear(); this.eParts = null; this.beSnap.clear();
      for (const [, res] of this.reqs) { try { res(null); } catch (e) { } }
      this.reqs.clear(); if (this.pieces) this.pieces.clear(); this.chunkPending = new Map();
      for (let i = 0; i < 200 && g.state !== 'play' && g.state !== 'title'; i++) await new Promise((r) => setTimeout(r, 50));
      if (this.state !== 'joined') return;
      const pos = Array.isArray(m.pos) && m.pos.length >= 3 && m.pos.slice(0, 3).every(Number.isFinite) ? m.pos.slice(0, 3).map(Number) : [0.5, 80, 0.5];
      const md = this.meta.dims[dim] || (this.meta.dims[dim] = { blockEntities: {}, mobs: [] });
      if (!md.blockEntities) md.blockEntities = {};
      const cached = g.dimData && g.dimData[dim];
      if (cached && cached.world) {
        // 以前来过的维度：丢掉旧的区块与存档副本，按房主刚发来的最新键 / 方块实体重建
        cached.world.savedChunks = new Map(); cached.dirtySaved = new Set();
        if (cached.world.savedIndex) cached.world.savedIndex = new Set(this.dimKeys[dim] || []);
        cached.world.chunks.clear(); cached.world.genQueue = [];
        cached.entities = []; cached.pendingMobs = [];
      }
      this.meta.dim = dim;
      await (p2pLocalCD || cd).call(g, dim, pos, null);
      if (this.state !== 'joined') return;
      const p = g.player;
      if (p) {
        p.prev = [...pos]; if (p.vel) p.vel = [0, 0, 0];
        if (Number.isFinite(m.yaw)) p.yaw = m.yaw;
        if (Number.isFinite(m.pitch)) p.pitch = m.pitch;
        p.fallDist = 0; p.fire = 0; p.portalLock = true; p.portalT = 0;
      }
      if (g.dim === dim && g.world && g.blockEntities) {
        g.blockEntities.clear();
        for (const [k, be] of Object.entries(md.blockEntities || {})) if (beKey(k) && be && typeof be === 'object') g.blockEntities.set(k, be);
        this.beSnap.clear();
        for (const [k, be] of g.blockEntities) this.beSnap.set(k, beJson(be));
        const w = g.world;
        if (w.savedIndex) w.savedIndex = new Set(this.dimKeys[dim] || []);
        if (w.savedChunks) w.savedChunks = new Map();
        if (w.dirtySaved) w.dirtySaved = new Set();
      }
      this.switching = false;
      ok();
      this.sendState(true);
    } catch (e) {
      console.warn('p2p onDim', e);
      this.switching = false; ok();
    }
  }
  // a chunk the host's world changed: read from the host
  requestChunk(dim, cx, cz) {
    if (typeof dim !== 'string') { cz = cx; cx = dim; dim = 'overworld'; }
    dim = (dim === 'nether' || dim === 'end') ? dim : 'overworld';
    // 同一个区块被视野、存档加载和镜像同时请求时只发一次；否则一次飞行会产生几十个重复请求，
    // 每个都要等房主回一整块数据，客人这边看起来就是“卡住”。
    this.chunkPending = this.chunkPending || new Map();
    const key = dim + ':' + cx + ',' + cz, old = this.chunkPending.get(key);
    if (old) return old;
    const promise = new Promise((res) => {
      const id = this.nextReq++;
      this.reqs.set(id, res);
      if (!this.send({ t: 'chunk', id, cx, cz, dim })) { this.reqs.delete(id); this.chunkPending.delete(key); res(null); }
      // 房主后台标签页 / 手机网络慢时，一块存档区块可能几十秒才回；房客不能把整个 3×3 都押在
      // 这一块上。3 秒没回就先按本地种子生成，房主之后真回了也不会再改这块（未修改区块两边一致）。
      setTimeout(() => { if (this.reqs.has(id)) { this.reqs.delete(id); if (this.pieces) this.pieces.delete(id); this.chunkPending.delete(key); res(null); } }, 3000);
    });
    this.chunkPending.set(key, promise);
    promise.then(() => this.chunkPending.delete(key), () => this.chunkPending.delete(key));
    return promise;
  }
}

// ---- /tp in a local room: the host is the authority for every player's position -------------------------------
// A guest's world only has mirrors of the host and the other guests; changing a mirror there did nothing (the next
// snapshot put it back) and teleporting a guest on the host changed its avatar without moving the guest itself.
// Parse the command where it was typed (relative ~ / local ^ coordinates and selectors use the issuer's position),
// turn the selected entities into stable room references, and let the host move the real entities:
//  - the host player moves immediately; guest avatars are moved on the host and the guest is sent {t:'tp'};
//  - a guest sends {t:'tpreq'} to the host, which resolves the references (self/host/guest/mirror), applies the
//    teleport and sends {t:'tp'} back to every guest that was moved.
function p2pTpParse(g, ctx, a) {
  let ts, dest;
  const isPos = (w) => w !== undefined && /^[~^]?-?[\d.]*$/.test(w);
  if (a.length === 1) { ts = [ctx.entity || g.player]; dest = { ent: needTargets(cmdTargets(ctx, a[0]))[0] }; }
  else if (a.length >= 3 && isPos(a[0]) && isPos(a[1]) && isPos(a[2])) { ts = [ctx.entity || g.player]; dest = { pos: cmdPos(ctx, a[0], a[1], a[2], true), rot: a[3] !== undefined ? [a[3], a[4]] : null }; }
  else if (a.length === 2) { ts = needTargets(cmdTargets(ctx, a[0])); dest = { ent: needTargets(cmdTargets(ctx, a[1]))[0] }; }
  else if (a.length >= 4) { ts = needTargets(cmdTargets(ctx, a[0])); dest = { pos: cmdPos(ctx, a[1], a[2], a[3], true), rot: a[4] !== undefined ? [a[4], a[5]] : null }; }
  else cmdFail('用法：/tp <目标> | <x> <y> <z>');
  return { ts, dest };
}
// apply yaw/pitch arguments to a target's current rotation (same convention as the single-player tp)
function p2pTpRot(curYaw, curPitch, r) {
  let yaw = curYaw, pitch = curPitch;
  if (r && r[0] !== undefined) {
    const y = r[0][0] === '~' ? curYaw - (parseFloat(r[0].slice(1)) || 0) * Math.PI / 180 : Math.PI - (parseFloat(r[0]) || 0) * Math.PI / 180;
    if (Number.isFinite(y)) yaw = y;
  }
  if (r && r[1] !== undefined) {
    const q = r[1][0] === '~' ? (-curPitch * 180 / Math.PI) + (parseFloat(r[1].slice(1)) || 0) : parseFloat(r[1]);
    if (Number.isFinite(q)) pitch = -q * Math.PI / 180;
  }
  return [yaw, pitch];
}
// move one authoritative host-side entity. A teleported guest also receives its new place immediately.
function p2pTpMoveEntity(g, e, to, yaw, pitch) {
  if (!e || e.dead) return false;
  if (e.vehicle && e.dismount) e.dismount();
  const pos = [to[0], to[1], to[2]];
  if (!pos.every(Number.isFinite)) return false;
  if (e === g.player) {
    e.pos = pos.slice(); e.prev = pos.slice(); if (e.vel) e.vel = [0, 0, 0]; e.fallDist = 0;
    if (Number.isFinite(yaw)) e.yaw = yaw;
    if (Number.isFinite(pitch)) e.pitch = pitch;
    return true;
  }
  if (typeof GuestAvatar !== 'undefined' && e instanceof GuestAvatar) {
    e.pos = pos.slice(); e.prev = pos.slice(); e.netPos = pos.slice(); e.lerpN = 0;
    if (e.vel) e.vel = [0, 0, 0]; e.fallDist = 0;
    if (Number.isFinite(yaw)) { e.yaw = yaw; e.netYaw = yaw; e.bodyYaw = yaw; e.prevBodyYaw = yaw; e.netHead = yaw; }
    if (Number.isFinite(pitch)) { e.pitch = pitch; e.netPitch = pitch; }
    if (e.peer) {
      // ignore the guest's still-in-flight old state for the next few snapshots (it would pull the avatar back)
      e.peer.tpGuard = { pos: pos.slice(), until: performance.now() + 3000 };
      if (e.peer.link && e.peer.joined) e.peer.link.send({ t: 'tp', pos: pos.slice(), yaw: e.netYaw, pitch: e.netPitch });
    }
    return true;
  }
  e.pos = pos.slice(); e.prev = pos.slice(); if (e.vel) e.vel = [0, 0, 0]; e.fallDist = 0;
  if (Number.isFinite(yaw) && e.yaw !== undefined) e.yaw = yaw;
  if (Number.isFinite(pitch) && e.pitch !== undefined) e.pitch = pitch;
  return true;
}
// dest: { pos:[x,y,z], rot:[yawWord,pitchWord]|null, yaw?, pitch? } - a fixed yaw/pitch (destination entity) wins
function p2pTpHostApplyTargets(g, targets, dest) {
  if (!dest || !Array.isArray(dest.pos) || !dest.pos.slice(0, 3).every(Number.isFinite)) cmdFail('传送目标坐标无效');
  const to = dest.pos.slice(0, 3).map(Number);
  const fixed = Number.isFinite(dest.yaw) && Number.isFinite(dest.pitch), rot = dest.rot || null;
  let n = 0;
  for (const e of targets) {
    if (!e || e.dead) continue;
    let yaw = e.yaw, pitch = e.pitch;
    if (fixed) { yaw = dest.yaw; pitch = dest.pitch; }
    else if (rot) { const r = p2pTpRot(e.yaw || 0, e.pitch || 0, rot); yaw = r[0]; pitch = r[1]; }
    if (p2pTpMoveEntity(g, e, to, yaw, pitch)) n++;
  }
  return n;
}
function p2pTpFeedback(g, ctx, ts, dest) {
  const to = dest.ent ? dest.ent.pos : dest.pos;
  const shown = to.map((v, i) => (v + (i === 1 ? vanillaY(g) : 0)).toFixed(2)).join(', ');
  const targetText = dest.ent ? cmdName(g, dest.ent) : shown;
  ctx.say(ts.length === 1 ? `已将 ${cmdName(g, ts[0])} 传送至 ${targetText}` : `已将 ${ts.length} 个实体传送至 ${targetText}`);
}
// a player as the room knows it: self = the player issuing the command on this page; host; guest id; or a name
function p2pTpPlayerRef(g, e) {
  if (e === g.player) return { k: 'self' };
  if (e.type === 'player') {
    if (g.p2pGuest && (e.p2pId === -1 || e.p2pPeer === 'host' || (!e.p2pPeer && e.name && e.name === g.p2pGuest.hostName))) return { k: 'host' };
    if (e.p2pPeer) return { k: 'guest', id: String(e.p2pPeer), name: e.name || '' };
    if (e.peer && e.peer.id != null) return { k: 'guest', id: String(e.peer.id), name: e.name || '' };
    return { k: 'name', name: e.name || '' };
  }
  return null;
}
function p2pTpTargetRef(g, e) {
  if (!e) return null;
  if (e === g.player || e.type === 'player') return p2pTpPlayerRef(g, e);
  // a guest's non-player entities are the host's mirrors: use the host's entity id
  if (g.p2pGuest && e.p2pId != null) return { k: 'mirror', id: e.p2pId };
  return null;
}
function p2pTpHostResolve(H, ref, sender) {
  const g = H.g;
  if (!ref || typeof ref !== 'object') return null;
  if (ref.k === 'self') return sender ? (sender.avatar || H.avatarOf(sender)) : g.player;
  if (ref.k === 'host') return g.player;
  if (ref.k === 'guest') {
    const q = H.peers.get(String(ref.id));
    return q && q.joined ? (q.avatar || H.avatarOf(q)) : null;
  }
  if (ref.k === 'name') {
    const n = String(ref.name || '').toLowerCase(); if (!n) return null;
    if (n === H.hostName().toLowerCase()) return g.player;
    for (const q of H.peers.values()) if (q.joined && String(q.name).toLowerCase() === n) return q.avatar || H.avatarOf(q);
    return null;
  }
  if (ref.k === 'mirror') return g.entities.find((e) => !e.dead && e.p2pId === ref.id) || null;
  return null;
}
// entry from CMD_RUN.tp (cmdrun.js) when this game is a local room's host or guest
function p2pTpExec(g, ctx, a) {
  const { ts, dest } = p2pTpParse(g, ctx, a);
  if (g.p2pHost) {
    let d;
    if (dest.ent) {
      if (!Array.isArray(dest.ent.pos)) cmdFail('传送目的地无效');
      d = { pos: dest.ent.pos.slice(0, 3), yaw: dest.ent.yaw, pitch: dest.ent.pitch };
    } else d = { pos: dest.pos, rot: dest.rot || null };
    const n = p2pTpHostApplyTargets(g, ts, d);
    if (!n) cmdFail('未找到可传送的实体');
    p2pTpFeedback(g, ctx, ts, dest);
    return;
  }
  const G = g.p2pGuest;
  if (!G || G.state !== 'joined' || !G.link) cmdFail('尚未进入联机房间，无法传送');
  const targets = [];
  for (const e of ts) { const r = p2pTpTargetRef(g, e); if (r) targets.push(r); }
  if (!targets.length) cmdFail('未找到可传送的玩家或实体');
  let d;
  if (dest.ent) {
    const de = dest.ent;
    if (de === g.player || de.type === 'player') {
      d = { k: 'player', ref: p2pTpPlayerRef(g, de) };
    } else {
      if (!Array.isArray(de.pos) || !de.pos.slice(0, 3).every(Number.isFinite)) cmdFail('传送目的地无效');
      // a mirrored mob: the host moves the real mob from the place the guest sees (and its facing)
      d = { k: 'pos', pos: de.pos.slice(0, 3).map(Number), rot: null, yaw: de.yaw, pitch: de.pitch };
    }
  } else {
    if (!Array.isArray(dest.pos) || !dest.pos.slice(0, 3).every(Number.isFinite)) cmdFail('传送目标坐标无效');
    d = { k: 'pos', pos: dest.pos.slice(0, 3).map(Number), rot: dest.rot ? [dest.rot[0], dest.rot[1]] : null };
  }
  if (!G.send({ t: 'tpreq', targets, dest: d })) cmdFail('联机连接正忙，无法发送传送请求');
  p2pTpFeedback(g, ctx, ts, dest);
}

// ---- the game around them ----
(() => {
  // the guest's world lives in the host: its store reads go there, nothing of it is saved here
  const isP2P = (id) => typeof id === 'string' && id.startsWith('p2p~');
  const gw = DB.getWorld.bind(DB), pw = DB.putWorld.bind(DB), pc = DB.putChunks.bind(DB), gc = DB.getChunk.bind(DB), ck = DB.chunkKeys.bind(DB);
  DB.getWorld = (id) => (isP2P(id) ? Promise.resolve(game.p2pGuest && game.p2pGuest.meta) : gw(id));
  DB.putWorld = (w) => (isP2P(w && w.id) ? Promise.resolve() : pw(w));
  DB.putChunks = (id, list) => (isP2P(id) ? Promise.resolve() : pc(id, list));
  // 客人的每个维度（p2p~CODE / p2p~CODE~nether / p2p~CODE~end）各有各的区块键集合，区块都向房主要
  const p2pDimOfStore = (id) => (/~nether$/.test(id) ? 'nether' : /~end$/.test(id) ? 'end' : 'overworld');
  DB.chunkKeys = (id) => { if (!isP2P(id)) return ck(id); const G = game.p2pGuest, out = new Set(), dim = p2pDimOfStore(id); if (G && G.dimKeys && G.dimKeys[dim]) for (const k of G.dimKeys[dim]) out.add(k); return Promise.resolve(out); };
  DB.getChunk = (id, cx, cz) => (isP2P(id) ? (game.p2pGuest ? game.p2pGuest.requestChunk(p2pDimOfStore(id), cx, cz) : Promise.resolve(undefined)) : gc(id, cx, cz));
  // block changes: the host's go to the guests; the guest's to the host (unless they came from there)
  const sb = World.prototype.setBlock, sm = World.prototype.setMeta, swl = World.prototype.setWaterlogged;
  const relay = (w, x, y, z) => {
    const g = typeof game !== 'undefined' && game; if (!g || g.world !== w) return;
    const id = w.getBlock(x, y, z), meta = w.getMeta(x, y, z), wl = w.isWaterlogged(x, y, z) ? 1 : 0;
    if (g.p2pHost) g.p2pHost.onBlock(x, y, z, id, meta, wl);
    else if (g.p2pGuest && !p2pBlocks.applying && g.p2pGuest.state === 'joined') p2pQueueBlock(g.p2pGuest.outBlocks, g.p2pGuest.outBlockIdx, [x, y, z, id, meta, wl]);
  };
  World.prototype.setBlock = function (x, y, z, ...a) { const r = sb.call(this, x, y, z, ...a); if (r !== false) relay(this, x, y, z); return r; };
  World.prototype.setMeta = function (x, y, z, meta) { const before = this.getMeta(x, y, z); const r = sm.call(this, x, y, z, meta); if (before !== meta) relay(this, x, y, z); return r; };
  World.prototype.setWaterlogged = function (x, y, z, v) { const r = swl.call(this, x, y, z, v); relay(this, x, y, z); return r; };
  // 客人离开维度时只留空实体表：镜像和其他维度的实体都属于房主世界，下次回来由快照重新生成
  const sdim = Game.prototype.stashDim;
  Game.prototype.stashDim = function () {
    const r = sdim.call(this);
    if (this.p2pGuest) { const d = this.dimData && this.dimData[this.dim]; if (d) { d.entities = []; d.pendingMobs = []; } }
    return r;
  };
  // a guest's dropped items land in the host's world (anyone may pick them up)
  const di = Game.prototype.dropItem;
  Game.prototype.dropItem = function (x, y, z, stack, vel) {
    if (this.p2pGuest && this.p2pGuest.state === 'joined' && stack && stack.count > 0) { this.p2pGuest.send({ t: 'drop', stack: { ...stack }, pos: [x, y, z], vel }); return null; }
    return di.call(this, x, y, z, stack, vel);
  };
  // the host's hostile mobs: each one's tick sees its nearest player as "the player" (who it chases, hits, and whose
  // distance keeps it from despawning)
  const te = Game.prototype.tickEntity;
  Game.prototype.tickEntity = function (e) {
    const H = this.p2pHost;
    if (!H || !H.peers.size || !(e instanceof Mob) || e instanceof GuestAvatar || !(e.T && e.T.hostile)) return te.call(this, e);
    let best = this.player, bd = e.distTo(this.player);
    for (const p of H.peers.values()) { const a = p.avatar; if (a && !a.dead && !a.deadGuest && !a.creative && !a.spectator) { const d = e.distTo(a); if (d < bd) { bd = d; best = a; } } }
    if (best === this.player) return te.call(this, e);
    const hp = this.player; this.player = best;
    try { return te.call(this, e); } finally { this.player = hp; }
  };
  // while a room is open nothing pauses the world (the others go on playing). For the tick the screen's pauses is an
  // own property false, put back as it was after: a screen whose pauses is a getter only (物品图鉴) can't be assigned -
  // the throw skipped the whole tick, so the host's world stood still for everyone while it was open (telemetry
  // 11-02/03: 94 devices, 21,464 times; iOS 'Attempted to assign to readonly property', 18)
  const tick = Game.prototype.tick;
  Game.prototype.tick = function () {
    const sc = this.ui && this.ui.screen, hold = sc && sc.pauses && (this.p2pHost || this.p2pGuest);
    const own = hold ? Object.getOwnPropertyDescriptor(sc, 'pauses') : null;
    if (hold) try { Object.defineProperty(sc, 'pauses', { value: false, writable: true, configurable: true }); } catch (e) { }
    try { tick.call(this); } finally { if (hold) try { if (own) Object.defineProperty(sc, 'pauses', own); else delete sc.pauses; } catch (e) { } }
    if (this.p2pHost && this.state === 'play') this.guard('p2p host', () => this.p2pHost.tick());
  };
  // chat: a guest's goes to the host; the host's (not commands) to the guests
  const rc = runCommand;
  runCommand = function (g, text) {
    // 本地房间的客人也允许执行命令：命令在客人本地执行，setblock/fill 等改动仍经 World.setBlock
    // 回到房主；这样 /gamemode、/tp、/give、计分板等不会因为“在房间里”而完全失效。
    const pAdm = typeof Account !== 'undefined' && (Account.isAdmin || (Account.isAdminName && Account.isAdminName(g.playerName || '')));
    const pTag = (n) => (pAdm || (Account.isAdminName && Account.isAdminName(n)) ? '[管理员] ' : '') + n;
    if (g.p2pGuest) { if (text.startsWith('/')) return rc(g, text); g.ui.message(`<${pTag(g.p2pGuest.name)}> ${text}`); g.p2pGuest.send({ t: 'chat', text, ad: p2pAd() }); return; }
    if (g.p2pHost && !text.startsWith('/')) { const n = g.playerName || (Account.loggedIn && Account.name) || '房主'; g.ui.message(`<${pTag(n)}> ${text}`); g.p2pHost.toAll({ t: 'chat', name: n, text, ad: p2pAd() }); return; }
    return rc(g, text);
  };
  // markers in a local room go through the host
  const mp = Marks.place;
  Marks.place = function (g) {
    if (g.p2pGuest || g.p2pHost) {
      const t = g.target, pos = t ? [...t.pos] : g.player.pos.map(Math.floor), me = g.p2pGuest ? g.p2pGuest.name : (Account.loggedIn && Account.name) || '房主';
      if (g.p2pGuest) g.p2pGuest.send({ t: 'mark', pos }); else g.p2pHost.toAll({ t: 'mark', name: me, pos });
      Marks.add(me, pos, '#55FF55'); return;
    }
    return mp.call(this, g);
  };
  // 维度切换：房间里全员同行 —— 房主进传送门 / 用 /tpdim 切维度时带着所有客人一起过去；
  // 客人站在传送门里或输入 /tpdim 时向房主发 dimreq，由房主统一开传送门带大家切（同一个房间始终在同一个维度）。
  const cd = Game.prototype.changeDimension;
  p2pLocalCD = cd;
  Game.prototype.changeDimension = function (target, pos, place) {
    const g = this, t = p2pNormDim(target);
    if (g.p2pGuest) {
      const G = g.p2pGuest;
      if (G.state === 'joined' && !G.switching) {
        const now = performance.now();
        if (now - (G.lastDimReq || 0) > 2600) {
          G.lastDimReq = now;
          G.send({ t: 'dimreq', target: t });
          g.ui.pinMessage('已请房主切换维度…', 1800, '#AAAAAA');
        }
        // 解锁：房主切好后会重新加锁；期间重复触发由冷却挡住
        const p = g.player; if (p) { p.portalLock = false; p.portalT = 0; }
      }
      return Promise.resolve();
    }
    const H = g.p2pHost;
    if (H && H.peers && H.peers.size) {
      if (g.state !== 'play') return Promise.resolve();
      // 先让客人停收旧维度的状态 / 方块消息，并清掉旧维度的玩家模特（否则会被存进旧维度的实体列表）
      for (const p of H.peers.values()) if (p.joined) { p.dimWait = true; if (p.avatar) { p.avatar.dead = true; p.avatar = null; } p.state = null; }
      return cd.call(g, target, pos, (...args) => {
        const r = place ? place.apply(g, args) : undefined;
        try { H.onDimLanded(t); } catch (e) { console.warn('p2p onDimLanded', e); }
        return r;
      });
    }
    return cd.call(g, target, pos, place);
  };
  // leaving: the host closes the room, a guest leaves it (its inventory stays with the host's world)
  const q = Game.prototype.quitToTitle;
  Game.prototype.quitToTitle = async function () {
    if (this.p2pGuest) { const G = this.p2pGuest; G.leave(); this.p2pGuest = null; this.worldMeta = null; this.startTitle(); return; }
    if (this.p2pHost) this.p2pHost.close();
    return q.call(this);
  };
  // the other players' names over their heads, as on a server (vanilla's name tags: a fixed size, faint through walls,
  // dimmed while sneaking - net.js drawNames). A local room drew none: a friend behind a hill or a wall was nowhere to
  // be found ("玩家进入不会显示模型看不到名字", "房主看不到房间成员名字和实体", feedback 11-01 / 11-02)
  const den = Game.prototype.drawEntities;
  Game.prototype.drawEntities = function (a, env) {
    const r = den.call(this, a, env);
    if ((this.p2pHost || this.p2pGuest) && !this.net && !this.ui.hideHud && this.state === 'play') try { NetClient.prototype.drawNames.call({ g: this }, a); } catch (err) { this.reportError('name tags', err, true); }
    return r;
  };
  // a guest's own tick (the world is the host's): in game.js tick, where the server branch is
  // saving a guest's world does nothing here (the host keeps it)
  const sw = Game.prototype.saveWorld;
  Game.prototype.saveWorld = async function (quiet) { if (this.p2pGuest) { this.p2pGuest.sendState(true); return; } return sw.call(this, quiet); };
})();

// ================================== the screens ==================================
// 开本地房间: the warning, the device check, the invite code
class LocalRoomScreen extends FormScreen {
  constructor(game, parent, code = '') {
    super(game, '开联机房间', parent); this.pauses = false; this.titleY = 8; this.code = code || ''; this.busy = false;
    const fps = game.fps || 0, mem = navigator.deviceMemory || 8;
    this.weak = (fps && fps < 30) || mem <= 2 || TouchDevice.kind === 'phone';
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
    const bx = nar ? 4 : cx - 100, bw = nar ? u.w - 8 : 200, hw = nar ? Math.floor((bw - 4) / 2) : 98;
    this.fields = {};
    this.addField('code', bx, u.h - 82, bw, nar ? '邀请码（6–8 位字母数字）' : '邀请码（6–8 位英文字母或数字，朋友输入它来加入）', 8, (v) => v.replace(/[^A-Za-z0-9]/g, '').slice(0, 8));
    this.widgets = [
      { x: bx, y: u.h - 54, w: hw, h: 20, gold: true, label: () => (this.busy ? '正在开房间…' : nar ? '开房间' : '我知道了，开房间'), enabled: !this.busy, onClick: () => this.submit() },
      { x: bx + hw + 4, y: u.h - 54, w: hw, h: 20, label: '随机邀请码', onClick: () => { const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 8; i++) s += A[(Math.random() * A.length) | 0]; this.code = s; this.layout(); } },
      { x: bx, y: u.h - 28, w: bw, h: 20, label: '返回', onClick: () => this.back() },
    ];
    const card = this.cardInfo();
    const modeY = card.y + card.h + 6;
    if (u.h >= 230 && modeY + 18 + 13 <= u.h - 82) this.widgets.push({ x: bx, y: modeY, w: bw, h: 18, label: () => '联机方式：' + p2pModeLabel(), tip: p2pModeTip(), onClick: () => { p2pCycleMode(); this.layout(); } });
    // 手机上打开开房页不再自动聚焦邀请码：旧版会立刻弹输入法，底部按钮被键盘顶住，看起来像退不出去。
    if (!(typeof TouchDevice !== 'undefined' && (TouchDevice.kind === 'phone' || TouchDevice.kind === 'tablet'))) this.focus('code');
  }
  async submit() {
    const g = this.game;
    if (!/^[A-Za-z0-9]{6,8}$/.test(this.code)) { this.say('邀请码要 6–8 位英文字母或数字', true); return; }
    this.busy = true; this.say('正在开房间…'); this.layout();
    const meta = g.worldMeta || {}, roomTitle = (meta.name || (Account.loggedIn && Account.name) || g.settings.netName || '玩家') + '的房间';
    const h = new LocalHost(g, this.code, { public: true, title: roomTitle, max: 4, mode: meta.mode || 'survival', difficulty: meta.difficulty != null ? ['peaceful','easy','normal','hard'][meta.difficulty] || 'normal' : 'normal', flat: !!meta.flat });
    try { await h.open(); g.p2pHost = h; this.code = h.code; g.ui.hideInput(); g.ui.close(); g.ui.message(`联机房间已经开好：邀请码 ${this.code}（暂停 → 房间 可以复制邀请、查看在场的人）`, '#55FF55'); Telemetry.count && Telemetry.count('p2p_host'); }
    catch (e) {
      // 手机端点“开房间”后如果服务端不可用，原来只在输入框下面闪一行红字，键盘还开着，
      // 底部的“返回”被键盘/安全区挡住，看起来像进了一个退不出去的错误页。
      // 现在收起键盘并打开独立的错误页，按钮放在屏幕中部，返回永远可点。
      this.busy = false; g.ui.hideInput();
      g.ui.open(new LocalRoomErrorScreen(g, this.parent, e && e.message ? e.message : '连不上游戏服务器', this.code));
    }
  }
  cardInfo() {
    const u = this.game.ui, short = u.h < 260;
    const w = short ? Math.max(40, u.w - 12) : Math.min(340, u.w - 12);
    const x = Math.floor((u.w - w) / 2);
    const raw = short
      ? [['联机房间由房主浏览器运行世界，朋友用邀请码加入。', '#FFD24A'],
         ['手机开房更耗电、发热；切后台、关游戏或断网会让全房断开。', '#FF8080'],
         ['建议电脑 + 稳定 Wi-Fi，最多 4 人，同一 Wi-Fi 也可局域网直连。', '#A0A0A0'],
         ['下界 / 末地可一起去（有人进传送门全房跟随），朋友背包存进你的存档。', '#A0A0A0']]
      : [['联机房间由房主浏览器运行整个世界，朋友通过邀请码加入：', '#FFD24A'],
         ['手机 / 电脑会更耗电、发热，人多时可能卡顿；你的网络不好时，其他人也会卡；', '#FFFFFF'],
         ['你关掉游戏、切到后台或者断网，房间里所有人都会被断开。', '#FF8080'],
         ['建议：用电脑 + 有线或稳定的 Wi-Fi。联机房间最多 4 人（含你），同一 Wi-Fi 也可局域网直连。', '#A0A0A0'],
         ['下界 / 末地也能一起去：房里任何一个人进传送门（或输入 /tpdim），全房间会一起切到那个维度；朋友的背包会保存在你的存档里。', '#A0A0A0']];
    const lines = [], maxW = w - 12;
    for (const [t, col] of raw) {
      let s = t;
      while (s.length) {
        let n = s.length;
        while (n > 1 && Font.width(s.slice(0, n)) > maxW) n--;
        lines.push({ t: s.slice(0, n), col }); s = s.slice(n);
      }
    }
    const weakTxt = this.weak ? (TouchDevice.kind === 'phone' ? '手机上开房容易发热，切后台或锁屏都可能让全房断开' : '当前设备帧率偏低，不太推荐开本地房间') : '';
    let h = 12 + lines.length * 10 + (weakTxt ? 12 : 0);
    const maxH = Math.max(40, u.h - 119);
    if (h > maxH) h = maxH;
    return { x, y: 20, w, h, lines, weakTxt };
  }
  drawExtra(ui) {
    const c = ui.ctx, C = this.cardInfo();
    drawCard(c, C.x, C.y, C.w, C.h, true);
    let y = C.y + 6;
    const maxY = C.y + C.h - 4;
    for (const ln of C.lines) {
      if (y + 8 > maxY) break;
      Font.draw(c, ln.t, C.x + 6, y, ln.col); y += 10;
    }
    if (C.weakTxt && y + 8 <= maxY + 1) Font.draw(c, fitText(C.weakTxt, C.w - 12), C.x + 6, Math.min(y + 1, maxY - 8), '#FF8080');
    this.drawFields(ui);
  }
}
// 开房失败：独立错误页，重试 / 返回；手机上不再把按钮压在输入法或屏幕圆角下面
class LocalRoomErrorScreen extends MenuScreen {
  constructor(game, parent, message, code) {
    super(game, '没能开联机房间'); this.parent = parent; this.message = String(message || '连不上游戏服务器'); this.code = code || ''; this.pauses = false; this.titleY = 10;
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, phone = TouchDevice.kind === 'phone';
    const w = Math.min(phone ? 300 : 330, u.w - 20), sh = u.h < 260;
    const by = sh ? Math.max(96, Math.min(u.h - 62, Math.floor(u.h / 2) + 22)) : Math.max(150, Math.min(u.h - (phone ? 104 : 82), Math.floor(u.h / 2) + 22));
    this.widgets = [
      { x: cx - w / 2, y: by, w, h: 26, gold: true, label: '重试', onClick: () => { this.game.ui.hideInput(); this.game.ui.open(new LocalRoomScreen(this.game, this.parent, this.code)); } },
      { x: cx - w / 2, y: by + 32, w, h: 26, label: '返回', onClick: () => this.back() },
    ];
    this.card = sh ? { x: cx - w / 2, y: Math.max(4, by - 84), w, h: 80 } : { x: cx - w / 2, y: Math.max(24, by - 116), w, h: 104 };
  }
  drawExtra(ui) {
    const c = ui.ctx, C = this.card;
    c.fillStyle = 'rgba(16,16,16,.90)'; c.fillRect(C.x, C.y, C.w, C.h);
    c.strokeStyle = '#7a2020'; c.lineWidth = 2; c.strokeRect(C.x + 1, C.y + 1, C.w - 2, C.h - 2);
    Font.center(c, '开房失败', ui.w / 2, C.y + 8, '#FF8080');
    const hint = this.message;
    let line = '', y = C.y + 24;
    for (const ch of hint) {
      if (ch === '\n' || Font.width(line + ch) > C.w - 16) { Font.center(c, line, ui.w / 2, y, '#FFFFFF'); line = ''; y += 11; if (y > C.y + C.h - 20) break; }
      if (ch !== '\n') line += ch;
    }
    if (line && y <= C.y + C.h - 20) Font.center(c, line, ui.w / 2, y, '#FFFFFF');
    Font.center(c, fitText('请稍后重试；也可以返回多人游戏，用邀请码加入', C.w - 12), ui.w / 2, C.y + C.h - 12, '#A0A0A0');
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent || new TitleScreen(this.game)); }
  onEsc() { this.back(); }
}

// 本地房间 (pause menu, hosting): the code, who is in, sending someone away, closing the room
class LocalRoomStatusScreen extends MenuScreen {
  constructor(game, parent) { super(game, '联机房间'); this.parent = parent; this.pauses = false; this.titleY = 10; this.note = ''; this.lan = null; this.lanTried = false; }
  get H() { return this.game.p2pHost; }
  fetchLan() {
    if (this.lanTried) return; this.lanTried = true;
    fetch('/api/lan').then((r) => r.json()).then((j) => { this.lan = (j.urls || []).filter((x) => !x.ip.startsWith('169.254.')); this.layout(); }).catch(() => { });
  }
  layoutNarrowLRS() {
    const u = this.game.ui, w = u.w, h = u.h, H = this.H, W = w - 8, hw = Math.floor((W - 4) / 2);
    if (H && H.sigMode !== 'ws' && !this.note) this.note = H._tinyFallback ? 'TinyMC 官方服务器暂时不可用，已自动改用备用联机通道（邀请码不变，OpusMC 之间照常联机）' : '经典房间：B站官方 TinyMC 页面进不来；请把联机方式切到 自动/TinyMC 重开';
    this.widgets = [];
    const compact = h < 260;
    if (H) {
      this.widgets.push(
        { x: 4, y: 22, w: hw, h: 18, gold: true, label: '复制邀请', onClick: async () => { this.note = (await copyText((H.sigMode === 'ws' ? `来我的 OpusMC / B站 TinyMC 房间玩：多人游戏 → 输入邀请码 ${H.code}` : `来我的 OpusMC 联机房间玩：多人游戏 → 输入邀请码 ${H.code}`))) ? '已复制，发给朋友吧' : '复制失败：邀请码 ' + H.code; } },
        { x: 8 + hw, y: 22, w: hw, h: 18, label: '邀请码', onClick: async () => { this.note = (await copyText(H.code)) ? '邀请码已复制' : '复制失败'; } },
        { x: 4, y: 44, w: hw, h: 18, label: '设置', onClick: () => this.game.ui.open(new RoomSettingsScreen(this.game, this, H)) },
        { x: 8 + hw, y: 44, w: hw, h: 18, label: '关闭', onClick: () => { H.close(); this.game.ui.message('联机房间已关闭', '#AAAAAA'); this.game.ui.open(this.parent); } },
      );
      [...H.peers.values()].filter((p) => p.joined).forEach((p, i) => this.widgets.push({ x: w - 58, y: 96 + i * 18, w: 54, h: 16, label: '请离开', onClick: () => { H.kick(p.id); setTimeout(() => this.layout(), 400); } }));
      if (H.sigMode === 'ws') this.widgets.push({ x: 4, y: h - 44, w: W, h: 16, gold: true, label: '世界大厅 / 收音机 / 语音…', onClick: () => this.game.ui.open(new TinyRoomScreen(this.game, this)) });
      else if (this.lan && this.lan.length) this.widgets.push({ x: 4, y: h - 44, w: W, h: 16, label: '复制局域网地址', onClick: async () => { this.note = (await copyText(this.lan[0].url)) ? '局域网地址已复制' : '复制失败：' + this.lan[0].url; } });
    }
    this.widgets.push({ x: 4, y: h - 22, w: W, h: 18, label: '完成', onClick: () => this.game.ui.open(this.parent) });
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, H = this.H;
    this.fetchLan();
    if (H && H.sigMode !== 'ws' && !this.note) this.note = H._tinyFallback ? 'TinyMC 官方服务器暂时不可用，已自动改用备用联机通道（邀请码不变，OpusMC 之间照常联机）' : '经典房间：B站官方 TinyMC 页面进不来；请把联机方式切到 自动/TinyMC 重开';
    if (u.w < 320) { this.layoutNarrowLRS(); return; }
    this.widgets = [];
    const compact = u.h < 220;
    if (H) {
      // 四个按钮横排：邀请、邀请码、设置、关闭；手机上不再把“完成”和邀请码挤在底部
      const bw = compact ? 72 : 72, gap = 4, x0 = Math.floor(cx - (bw * 4 + gap * 3) / 2);
      this.widgets.push(
        { x: x0, y: compact ? 22 : 30, w: bw, h: 18, gold: true, label: '复制邀请', onClick: async () => { this.note = (await copyText((H.sigMode === 'ws' ? `来我的 OpusMC / B站 TinyMC 房间玩：多人游戏 → 输入邀请码 ${H.code}` : `来我的 OpusMC 联机房间玩：多人游戏 → 输入邀请码 ${H.code}`))) ? '已复制，发给朋友吧' : '复制失败：邀请码 ' + H.code; } },
        { x: x0 + bw + gap, y: compact ? 22 : 30, w: bw, h: 18, label: '邀请码', onClick: async () => { this.note = (await copyText(H.code)) ? '邀请码已复制' : '复制失败'; } },
        { x: x0 + (bw + gap) * 2, y: compact ? 22 : 30, w: bw, h: 18, label: '设置', onClick: () => this.game.ui.open(new RoomSettingsScreen(this.game, this, H)) },
        { x: x0 + (bw + gap) * 3, y: compact ? 22 : 30, w: bw, h: 18, label: '关闭', onClick: () => { H.close(); this.game.ui.message('联机房间已关闭', '#AAAAAA'); this.game.ui.open(this.parent); } },
      );
      [...H.peers.values()].filter((p) => p.joined).forEach((p, i) => this.widgets.push({ x: cx + 82, y: (compact ? 76 : 80) + i * (compact ? 16 : 18), w: 56, h: compact ? 14 : 16, label: '请离开', onClick: () => { H.kick(p.id); setTimeout(() => this.layout(), 400); } }));
      if (H.sigMode === 'ws') this.widgets.push({ x: cx - 100, y: u.h - (compact ? 44 : 52), w: 200, h: 16, gold: true, label: '世界大厅 / 收音机 / 语音…', onClick: () => this.game.ui.open(new TinyRoomScreen(this.game, this)) });
      else if (this.lan && this.lan.length) this.widgets.push({ x: cx - 100, y: u.h - (compact ? 44 : 52), w: 200, h: 16, label: '复制局域网地址', onClick: async () => { this.note = (await copyText(this.lan[0].url)) ? '局域网地址已复制' : '复制失败：' + this.lan[0].url; } });
    }
    this.widgets.push({ x: cx - 100, y: u.h - 22, w: 200, h: 18, label: '完成', onClick: () => this.game.ui.open(this.parent) });
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, H = this.H;
    if (!H) { Font.center(c, '没有开联机房间', cx, 50, '#A0A0A0'); return; }
    if (ui.w < 320) {
      const w = ui.w, ps0 = [...H.peers.values()].filter((p) => p.joined);
      Font.draw(c, fitText(`邀请码 ${H.code}　${ps0.length + 1}/${H.max} 人　${H.public ? '公开' : '不公开'}　${H.sigMode === 'ws' ? 'TinyMC' : (H._tinyFallback ? '备用通道' : '经典')}`, w - 8), 4, 68, '#FFFF55');
      if (H.sigMode === 'ws') Font.draw(c, fitText('TinyMC 专属：世界大厅 / 房间收音机 / 房间语音 · 定位栏：' + (H.locatorBar !== false ? '开' : '关'), w - 8), 4, 81, '#80FF80');
      else Font.draw(c, fitText(this.lan && this.lan.length ? '同一 Wi-Fi：' + this.lan[0].url : '同一 Wi-Fi：正在读取本机地址…', w - 8), 4, 81, '#80FF80');
      const rw = [{ name: ((Account.loggedIn && Account.name) || '你'), host: true }, ...ps0];
      rw.forEach((p, i) => {
        const y = 96 + i * 18;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(4, y, w - 8, 16);
        const adn = i === 0 ? (typeof Account !== 'undefined' && Account.isAdmin) : !!(p.ad || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(p.name)));
        const role = adn ? '管理员' : '普通玩家', tag = '（' + role + (p.host ? '·房主' : '') + '）';
        Font.draw(c, fitText((adn ? '★ ' : '') + p.name + tag, w - 78), 6, y + 4, adn ? '#FFD24A' : '#FFFFFF');
        const txt = i === 0 ? '房主' : typeof p.latency === 'number' ? p.latency + 'ms' : '…';
        Font.draw(c, txt, w - 58 - Font.width(txt) - 2, y + 4, typeof p.latency === 'number' && p.latency > 300 ? '#FF8080' : '#80FF80');
      });
      if (!ps0.length) Font.draw(c, fitText('把邀请码发给朋友；同一 Wi-Fi 可直接打开上面的局域网地址', w - 8), 4, 116, '#A0A0A0');
      if (this.note) Font.center(c, fitText(this.note, w - 8), cx, ui.h - 56, H.sigMode !== 'ws' && /经典房间|备用联机通道/.test(this.note) ? '#FFD24A' : '#80FF80');
      return;
    }
    const compact = ui.h < 220;
    const ps = [...H.peers.values()].filter((p) => p.joined);
    Font.draw(c, `邀请码 ${H.code}　${ps.length + 1}/${H.max} 人　${H.public ? '公开' : '不公开'}　${H.sigMode === 'ws' ? 'TinyMC' : (H._tinyFallback ? '备用通道' : '经典')}`, cx - 152, compact ? 46 : 54, '#FFFF55');
    if (H.sigMode === 'ws') Font.draw(c, fitText('TinyMC 专属：世界大厅 / 房间收音机 / 房间语音 · 定位栏：' + (H.locatorBar !== false ? '开' : '关'), 290), cx - 152, compact ? 60 : 66, '#80FF80');
    else Font.draw(c, this.lan && this.lan.length ? '同一 Wi-Fi：' + this.lan[0].url : '同一 Wi-Fi：正在读取本机地址…', cx - 152, compact ? 60 : 66, '#80FF80');
    const rows = [{ name: ((Account.loggedIn && Account.name) || '你'), host: true }, ...ps];
    rows.forEach((p, i) => {
      const y = (compact ? 76 : 80) + i * (compact ? 16 : 18), h = compact ? 14 : 16;
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(cx - 152, y, 290, h);
      const adn = i === 0 ? (typeof Account !== 'undefined' && Account.isAdmin) : !!(p.ad || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(p.name)));
      const role = adn ? '管理员' : '普通玩家', tag = '（' + role + (p.host ? '·房主' : '') + '）';
      Font.draw(c, fitText((adn ? '★ ' : '') + p.name + tag, 180), cx - 148, y + (compact ? 3 : 4), adn ? '#FFD24A' : '#FFFFFF');
      const txt = i === 0 ? '房主' : typeof p.latency === 'number' ? p.latency + 'ms' : '…';
      Font.draw(c, txt, cx + 50, y + (compact ? 3 : 4), typeof p.latency === 'number' && p.latency > 300 ? '#FF8080' : '#80FF80');
    });
    if (!ps.length) Font.draw(c, '把邀请码发给朋友；同一 Wi-Fi 可直接打开上面的局域网地址', cx - 152, (compact ? 76 : 80) + (compact ? 20 : 24), '#A0A0A0');
    if (this.note) Font.center(c, this.note, cx, ui.h - (compact ? 32 : 38), H.sigMode !== 'ws' && /经典房间|备用联机通道/.test(this.note) ? '#FFD24A' : '#80FF80');
  }
  onEsc() { this.game.ui.open(this.parent); }
}

// 房间设置：公开 / 人数 / 房间名。房主可以随时改，公开房间列表会跟着更新。
class RoomSettingsScreen extends FormScreen {
  constructor(game, parent, host) { super(game, '房间设置', parent); this.host = host; this.title = host.title || '我的世界'; this.max = host.max || 4; this.public = host.public !== false; this.allow3d = host.allow3d !== false; this.locatorBar = host.locatorBar !== false; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
    const bx = nar ? 4 : cx - 100, bw = nar ? u.w - 8 : 200, hw = nar ? Math.floor((bw - 4) / 2) : 98;
    this.fields = {};
    this.addField('title', bx, 54, bw, nar ? '房间名' : '房间名（公开列表里显示）', 32, (v) => v.slice(0, 32));
    const sizes = [2, 4, 6, 8, 10];
    const compact = u.h < 220;
    const y3 = compact ? 104 : 112;
    const gap = compact ? 18 : 19;
    this.widgets = [
      { x: bx, y: 86, w: hw, h: 18, label: () => '公开房间：' + (this.public ? '开' : '关'), onClick: () => { this.public = !this.public; } },
      { x: bx + hw + 4, y: 86, w: hw, h: 18, label: () => '人数：' + this.max, tip: ['包括房主；人数越多，房主浏览器负担越大'], onClick: () => { this.max = sizes[(sizes.indexOf(this.max) + 1) % sizes.length]; } },
      { x: bx, y: y3, w: bw, h: 18, label: () => '房客可打开 3D 地图：' + (this.allow3d ? '开' : '关'), tip: ['关：房客不能打开种子 / 3D 地图查看器，正在看的会被关闭并提示', '开：房客可以打开 2D / 3D 种子地图（房主自己始终可以打开）'], onClick: () => { this.allow3d = !this.allow3d; } },
      { x: bx, y: y3 + gap, w: bw, h: 18, label: () => '定位栏：' + (this.locatorBar ? '开' : '关'), tip: ['原版定位栏：快捷栏正上方（和经验条同一个位置）显示房间里其他玩家的方向与距离', '关：所有房客的定位栏隐藏；开启后房客重新显示'], onClick: () => { this.locatorBar = !this.locatorBar; } },
      { x: bx, y: u.h - 52, w: bw, h: 18, gold: true, label: '应用设置', onClick: () => this.apply() },
      { x: bx, y: u.h - 30, w: bw, h: 18, label: '返回', onClick: () => this.game.ui.open(this.parent) },
    ];
    if (this.fields.title) this.game.ui.showInput(bx + 4, 60, bw - 8, 10, this.title, () => this.apply(), { onInput: (v) => { this.title = v; }, onEsc: () => this.game.ui.open(this.parent), max: 32 });
  }
  drawExtra(ui) { this.drawFields(ui); if (this.note) Font.center(ui.ctx, fitText(this.note, ui.w - 8), ui.w / 2, 77, this.noteColor); }
  apply() {
    const H = this.host, t = (this.title || '我的世界').slice(0, 32);
    H.title = t; H.public = this.public; H.max = this.max; H.allow3d = this.allow3d;
    if (typeof H.setLocatorBar === 'function') H.setLocatorBar(this.locatorBar); else H.locatorBar = this.locatorBar !== false;
    if (H.relay && H.relay.update) H.relay.update({ public: this.public, title: t, max: this.max });
    if (H.msig && H.msig.updateLobby) H.msig.updateLobby({ public: this.public, title: t, max: this.max });
    if (typeof H.setAllow3d === 'function') H.setAllow3d(this.allow3d);
    this.game.ui.hideInput();
    this.game.ui.message(`房间设置：${this.public ? '公开' : '不公开'} · 最多 ${this.max} 人 · 房客 3D 地图：${this.allow3d ? '开' : '关'}`, '#55FF55');
    this.game.ui.open(this.parent);
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
}
(() => {
  // the pause menu: open a local room (single player), or see it (hosting)
  const lay = PauseScreen.prototype.layout;
  PauseScreen.prototype.layout = function () {
    lay.call(this);
    const g = this.game;
    if (g.net || g.p2pGuest) return;
    const b = this.widgets.find((w) => typeof w.label === 'function' && String(w.label()).startsWith('模式：'));
    if (!b) return;
    // 手机窄屏（竖屏 195 宽）：模式和开房间各占半行，接在“选项…”下面；
    // 横屏 422×195 / 桌面：和“选项…”并排三列，避免“模式：生存”和“开房间”重叠
    const u = this.game.ui, cx = u.w / 2, opt = this.widgets.find((w) => w.label === '选项…');
    let rb;
    if (u.w < 320) {
      const W = u.w - 12, hw = Math.floor((W - 4) / 2);
      b.x = 6; b.w = hw;
      rb = { x: 10 + hw, y: b.y, w: hw, h: b.h };
    } else {
      const left = cx - 102, ow = 66, mw = 68, rw = 66, gap = 2;
      if (opt && opt.y === b.y) {
        opt.x = left; opt.w = ow;
        b.x = left + ow + gap; b.w = mw;
        rb = { x: left + ow + gap + mw + gap, y: b.y, w: rw, h: b.h };
      } else {
        b.w = 98;
        rb = { x: b.x + 100, y: b.y, w: 98, h: b.h };
      }
    }
    this.widgets.push(Object.assign(rb, { gold: !g.p2pHost, label: g.p2pHost ? '房间…' : '开房间', tip: g.p2pHost ? ['联机房间：邀请码、局域网地址、在场的人'] : ['开一个联机房间，朋友用邀请码加入你的世界（最多 4 人）'],
      onClick: () => onlineGate(g, () => g.ui.open(g.p2pHost ? new LocalRoomStatusScreen(g, this) : new LocalRoomScreen(g, this)), this) }));
  };
  // 公开房间：server.js 的 /api/public、PHP 的 p2p.php?action=public，再并上大厅 MQTT 公告（房主每 15 秒刷新）。
  const p2pWithTO = (p, ms, fb) => Promise.race([Promise.resolve(p).catch((e) => ({ err: e })), new Promise((r) => setTimeout(() => r(fb), ms))]);
  // TinyMC 官方服务器（api.catmeowgo.top/tinymc，B 站官方 TinyMC 页面也用这台）的公网隧道会间歇性 502 / 超时，
  // 单次请求常常正好撞上失败：并排发 2 个、失败就再来一轮，总时限内拿到一次成功即可；拿到了就记到 localStorage，
  // 之后哪怕服务器暂时又断了，也先把上次的房间列出来，而不是整页红字。
  const TINY_PUB_CACHE = 'opusmc-tinymc-public-v1';
  const tinyPubCacheGet = () => { try { const j = JSON.parse(localStorage.getItem(TINY_PUB_CACHE) || 'null'); if (j && Array.isArray(j.rooms) && j.at) return j; } catch (e) { } return null; };
  const tinyPubCacheSet = (rooms) => { try { localStorage.setItem(TINY_PUB_CACHE, JSON.stringify({ at: Date.now(), rooms: rooms || [] })); } catch (e) { } };
  const tinyPubOnce = (b, ms) => new Promise((res) => {
    let done = false, ctl = null;
    const fin = (v) => { if (done) return; done = true; clearTimeout(timer); res(v); };
    const timer = setTimeout(() => { try { ctl && ctl.abort(); } catch (e) { } fin({ err: true, to: true }); }, ms || 3200);
    try { ctl = typeof AbortController !== 'undefined' ? new AbortController() : null; } catch (e) { ctl = null; }
    try {
      fetch(b + '/api/public', ctl ? { cache: 'no-store', signal: ctl.signal } : { cache: 'no-store' }).then((r) => {
        if (done) return;
        if (!r.ok) return fin({ err: true, status: r.status });
        r.json().then((j) => {
          if (!j || !Array.isArray(j.rooms)) return fin({ err: true });
          fin({ rooms: j.rooms.map((x) => Object.assign({}, x, { src: 'tinymc' })) });
        }).catch(() => fin({ err: true }));
      }).catch(() => fin({ err: true }));
    } catch (e) { fin({ err: true }); }
  });
  const tinyPubPair = (b, ms) => new Promise((res) => {
    let left = 2, best = { err: true };
    const one = () => tinyPubOnce(b, ms).then((r) => {
      if (r && r.rooms) return res(r);
      best = r || best;
      if (--left <= 0) res(best);
    });
    one(); one();
  });
  async function tinyPublicRooms(b) {
    const deadline = performance.now() + 7000;
    let last = { err: true };
    for (let round = 0; round < 4; round++) {
      if (round) await new Promise((r) => setTimeout(r, 250));
      const left = deadline - performance.now();
      if (left < 900) break;
      const r = await tinyPubPair(b, Math.min(3800, left));
      if (r && r.rooms) { tinyPubCacheSet(r.rooms); return r; }
      last = r || last;
    }
    return last;
  }
  const tinyStaleResult = () => {
    const c = tinyPubCacheGet();
    if (!c) return { err: true };
    return { rooms: c.rooms, stale: 'cache', ageMin: Math.max(0, Math.round((Date.now() - c.at) / 60000)) };
  };
  const tinyStaleNote = (tr) => (tr && tr.stale === 'cache')
    ? `TinyMC 服务器暂时连不上，显示的是${tr.ageMin >= 1 ? ' ' + tr.ageMin + ' 分钟前' : '上次'}的房间；点“刷新列表”重试` : '';
  const PublicRooms = {
    async list() {
      const pmode = p2pMode();
      const dedupe = (lists) => {
        const out = [], seen = new Set();
        for (const list of lists) for (const r of list || []) {
          if (!r || !r.code) continue;
          const c = String(r.code).toUpperCase(); if (seen.has(c)) continue; seen.add(c); out.push(Object.assign({}, r, { code: c }));
        }
        return out;
      };
      // TinyMC 信令服务器的本地房间（/api/public）；经典模式下完全不请求。
      const tinyP = (pmode === 'classic') ? Promise.resolve({ rooms: [] }) : (async () => {
        const b = p2pTinyHttpBase(); if (!b) return { rooms: [] };
        const r = await tinyPublicRooms(b);
        if (r && r.rooms) return r;
        return tinyStaleResult();
      })();
      if (pmode === 'tinymc') {
        if (!p2pTinyHttpBase()) throw new Error('没有配置 TinyMC 联机地址');
        // 备用联机通道（公共 MQTT 大厅）的公开房间也一起列出来：官方 TinyMC 服务器崩溃循环时，备用通道开的房间照样能看到 / 进入
        let mq = [], mqOk = false;
        const mqP = (async () => { if (typeof p2pMqttPublicRooms === 'function') { try { mq = ((await p2pMqttPublicRooms(1500)) || []).map((r) => Object.assign({}, r, { src: 'classic' })); mqOk = true; } catch (e) { mqOk = false; } } })();
        const tr = await p2pWithTO(Promise.all([tinyP, mqP]).then((a) => a[0]), 8000, { err: true });
        const trRooms = (tr && !tr.err && tr.rooms) || [];
        if (tr && tr.err && !trRooms.length) {
          if (mq.length) return { rooms: dedupe([mq]), capacity: null, staleNote: 'TinyMC 官方服务器暂时连不上，下面是备用通道的公开房间（OpusMC 之间照常联机）' };
          if (mqOk) return { rooms: [], capacity: null, staleNote: 'TinyMC 官方服务器暂时连不上，备用通道现在没有公开房间，可以自己创建一个' };
          throw new Error('TinyMC 房间列表服务器暂时连不上（服务器没响应，稍后再试）');
        }
        const note = tinyStaleNote(tr) || (mq.length && !trRooms.length ? 'TinyMC 官方服务器暂时不可用，下面是备用通道的公开房间（OpusMC 之间照常联机）' : '');
        return { rooms: dedupe([trRooms, mq]), capacity: null, staleNote: note };
      }
      // MQTT 大厅（retained 公告）优先：不用碰后端配额、1.5 秒内出结果；大厅没有房间时再问旧版 HTTP 接口
      let mq = [], mqOk = false;
      if (typeof p2pMqttPublicRooms === 'function') { try { mq = ((await p2pMqttPublicRooms(1500)) || []).map((r) => Object.assign({}, r, { src: 'classic' })); mqOk = true; } catch (e) { mqOk = false; } }
      let tr = await p2pWithTO(tinyP, 1800, { to: true });
      let tiny = (tr && tr.rooms) || [];
      if (mq.length) return { rooms: dedupe([tiny, mq]), capacity: null, staleNote: tinyStaleNote(tr) };
      const httpP = (async () => {
        try {
          if (location.protocol === 'http:' || location.protocol === 'https:') {
            const r = await fetch('/api/public', { cache: 'no-store' });
            if (r.ok) { const j = await r.json(); return { rooms: (j.rooms || []).map((x) => Object.assign({}, x, { src: 'classic' })), capacity: j.capacity || null }; }
          }
        } catch (e) { }
        try { const j = await p2pApi('public', {}); return { rooms: (j.rooms || []).map((x) => Object.assign({}, x, { src: 'classic' })), capacity: j.capacity || null }; }
        catch (e) { return { err: e }; }
      })();
      const hr = await p2pWithTO(httpP, 3500, { to: true });
      if (hr && !hr.err && !hr.to) return { rooms: dedupe([tiny, hr.rooms, mq]), capacity: hr.capacity, staleNote: tinyStaleNote(tr) };
      // 经典这边暂时没结果：还在路上的 TinyMC 列表再等一会儿（TinyMC 服务器忙时经常 2~4 秒才回）
      if (tr && tr.to) { tr = await p2pWithTO(tinyP, 4200, tr); tiny = (tr && tr.rooms) || []; }
      if (tiny.length) return { rooms: dedupe([tiny]), capacity: null, staleNote: tinyStaleNote(tr) };
      if (mqOk) return { rooms: [], capacity: null, staleNote: tinyStaleNote(tr) }; // 大厅查询成功、只是现在没人在开公开房：这是空列表，不是错误
      if (hr && hr.err && hr.err.fromServer) return { rooms: [], capacity: null, noList: true };
      throw new Error('公开房间列表暂时连不上');
    },
  };
  // 从“新建世界”直接进入：世界已经加载好，再开一个公开房间；返回时打开暂停菜单而不是退回多人列表。
  async function hostCreatedWorld(g, meta) {
    const wm = meta || g.worldMeta || {};
    const diff = ['peaceful','easy','normal','hard'][g.difficulty == null ? (wm.difficulty || 2) : g.difficulty] || 'normal';
    const h = new LocalHost(g, '', { public: true, title: (wm.name || '我的世界') + '的房间', max: 4, mode: g.mode || wm.mode || 'survival', difficulty: diff, flat: !!wm.flat });
    try {
      await h.open(); g.p2pHost = h;
      g.ui.open(new LocalRoomStatusScreen(g, new PauseScreen(g)));
      g.ui.message('世界已创建，公开房间已开好：邀请码 ' + h.code, '#55FF55');
    } catch (e) { g.ui.open(new LocalRoomErrorScreen(g, new PauseScreen(g), e.message || '开房失败', h.code)); }
  }
  MultiplayerScreen.prototype.load = async function () {
    this.loading = true;
    const setStaleNote = (sn) => {
      if (this._noteStale && this.note === this._noteStale) { this.note = ''; this._noteStale = ''; }
      if (sn) { this.note = sn; this.noteColor = '#FFD24A'; this._noteStale = sn; }
    };
    try {
      const r = await PublicRooms.list(); this.list = r.rooms; this.cap = r.capacity; this.noList = !!r.noList; this.loadErr = null;
      setStaleNote(r.staleNote || '');
    }
    catch (e) {
      this.list = [];
      this.noList = false;
      setStaleNote('');
      const msg = String(e && e.message || '');
      this.loadErr = location.protocol === 'file:'
        ? '公开房间列表暂时连不上；请从网站地址打开，或用邀请码加入'
        : (msg && msg !== '公开房间列表暂时连不上' ? msg : '公开房间列表暂时连不上') + '；点“刷新列表”再试，或用邀请码加入';
    }
    this.loading = false;
    if (this.game.ui.screen === this) this.layout();
  };
  MultiplayerScreen.prototype.rows = function () {
    const u = this.game.ui;
    if (u.w < 320) return Math.max(1, Math.floor((u.h - 104 - (this.listTop || 100)) / 24));
    return Math.max(1, Math.floor((u.h - 148) / 24));
  };
  MultiplayerScreen.prototype.layoutNarrowMP = function () {
    const u = this.game.ui, w = u.w, h = u.h, list = this.list || [];
    if (this.note && /没有配置房间服务|联机服务器地址/.test(this.note)) this.note = '';
    this.fields = {};
    const logged = typeof Account !== 'undefined' && Account.loggedIn;
    if (!logged) this.addField('name', 4, 42, w - 8, '你的名字（英文、数字、下划线）', 16, nameOnly);
    else this.name = Account.name;
    const cy = logged ? 58 : 76;
    this.addField('code', 4, cy, w - 8 - 48, '邀请码', 12, codeOnly);
    this.listTop = cy + 62;
    const n = this.rows(), pages = Math.max(1, Math.ceil(list.length / n));
    this.page = Math.min(Math.max(0, this.page || 0), pages - 1);
    const W = w - 8, hw = Math.floor((W - 4) / 2);
    this.widgets = [
      { x: 4, y: this.listTop - 22, w: 58, h: 16, label: () => '方式：' + p2pModeShort(), tip: p2pModeTip(), onClick: () => this.cycleP2PMode() },
      { x: w - 46, y: cy, w: 42, h: 20, label: '加入', onClick: () => this.submit() },
      { x: w - 50, y: this.listTop - 19, w: 22, h: 14, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
      { x: w - 26, y: this.listTop - 19, w: 22, h: 14, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
    ];
    list.slice(this.page * n, this.page * n + n).forEach((r, i) => {
      const full = r.players >= r.max;
      this.widgets.push({ x: w - 42, y: this.listTop + i * 24, w: 38, h: 20, label: full ? '已满' : '进入', enabled: !full,
        tip: [r.name, `房主 ${r.owner}，${r.players}/${r.max} 人，${this.modeCn(r.gamemode)}`, r.src === 'tinymc' ? '联机方式：TinyMC' : '联机方式：经典（MQTT / HTTP）'], onClick: () => joinLocalRoom(this.game, r.code, this) });
    });
    this.widgets.push(
      { x: 4, y: h - 96, w: hw, h: 18, gold: true, label: '创建房间', onClick: () => { const m = this.okName(); if (m) this.game.ui.open(new PublicRoomCreateScreen(this.game, this)); } },
      { x: 8 + hw, y: h - 96, w: hw, h: 18, label: '新建世界', tip: ['进入创建世界界面：类型、种子、模式、结构都能选', '创建好后会直接进入世界，并开一个公开房间'], onClick: () => {
        const m = this.okName(); if (!m) return;
        this.game.ui.hideInput();
        this.game.ui.open(new CreateWorldScreen(this.game, this, null, (meta) => hostCreatedWorld(this.game, meta)));
      } },
      { x: 4, y: h - 74, w: hw, h: 18, label: this.loading ? '刷新中…' : '刷新列表', onClick: () => { this.list = null; this.loadErr = null; this.layout(); this.load(); } },
      { x: 8 + hw, y: h - 74, w: hw, h: 18, label: '开邀请房', onClick: () => { const m = this.okName(); if (m) this.game.ui.open(new LocalRoomScreen(this.game, this)); } },
      { x: 4, y: h - 52, w: hw, h: 18, label: '返回', onClick: () => this.back() },
      { x: 8 + hw, y: h - 52, w: hw, h: 18, label: '联机服务', tip: ['房间列表/账号/云存档的服务器地址', '填 http://服务器IP:25565/api（OpusBridge 插件自带）', '留空 = 用云端后端'],
        onClick: () => { this.game.ui.hideInput(); this.game.ui.open(new ApiServerScreen(this.game, this)); } },
      { x: 4, y: h - 30, w: W, h: 18, gold: true, label: 'Java 服务器', tip: ['连装了 OpusBridge 插件的 Paper / Spigot 服务器', '单端口：和玩家共用一个端口，填 服务器IP:25565'],
        onClick: () => { this.game.ui.hideInput(); this.game.ui.open(new DirectConnectScreen(this.game, this)); } },
    );
    if (this.field) this.focus(this.field);
  };
  MultiplayerScreen.prototype.layout = function () {
    const u = this.game.ui, cx = u.w / 2, list = this.list || [], n = this.rows();
    if (u.w < 320) return this.layoutNarrowMP();
    // constructor 的旧提示（RoomService 未配置）在这里没有意义：公开列表由本地 server.js 提供
    if (this.note && /没有配置房间服务|联机服务器地址/.test(this.note)) this.note = '';
    this.fields = {};
    if (!(typeof Account !== 'undefined' && Account.loggedIn)) this.addField('name', cx - 152, 42, 148, '你的名字（英文、数字、下划线）', 16, nameOnly);
    else this.name = Account.name;
    this.addField('code', cx + 4, 42, 98, '邀请码', 12, codeOnly);
    const pages = Math.max(1, Math.ceil(list.length / n));
    this.page = Math.min(Math.max(0, this.page || 0), pages - 1);
    this.widgets = [
      { x: cx + 106, y: 42, w: 46, h: 20, label: '加入', onClick: () => this.submit() },
      { x: cx + 106, y: 66, w: 22, h: 14, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
      { x: cx + 132, y: 66, w: 22, h: 14, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
      { x: cx + 36, y: 63, w: 66, h: 15, label: () => '方式：' + p2pModeShort(), tip: p2pModeTip(), onClick: () => this.cycleP2PMode() },
    ];
    list.slice(this.page * n, this.page * n + n).forEach((r, i) => {
      const full = r.players >= r.max;
      this.widgets.push({ x: cx + 106, y: 84 + i * 24, w: 46, h: 20, label: full ? '已满' : '进入', enabled: !full,
        tip: [r.name, `房主 ${r.owner}，${r.players}/${r.max} 人，${this.modeCn(r.gamemode)}`, r.src === 'tinymc' ? '联机方式：TinyMC' : '联机方式：经典（MQTT / HTTP）'], onClick: () => joinLocalRoom(this.game, r.code, this) });
    });
    // 手机上四个按钮不能还按桌面的 98 宽排：按屏宽算，最小 68 宽，仍然一行放得下。
    const bw = Math.max(68, Math.min(98, Math.floor((u.w - 24 - 12) / 4)));
    const bx = Math.floor(cx - (bw * 4 + 12) / 2);
    this.widgets.push(
      { x: bx, y: u.h - 52, w: bw, h: 18, gold: true, label: '创建房间', onClick: () => { const n = this.okName(); if (n) this.game.ui.open(new PublicRoomCreateScreen(this.game, this)); } },
      { x: bx + bw + 4, y: u.h - 52, w: bw, h: 18, label: '新建世界', tip: ['进入创建世界界面：类型、种子、模式、结构都能选', '创建好后会直接进入世界，并开一个公开房间'], onClick: () => {
        const n = this.okName(); if (!n) return;
        this.game.ui.hideInput();
        this.game.ui.open(new CreateWorldScreen(this.game, this, null, (meta) => hostCreatedWorld(this.game, meta)));
      } },
      { x: bx + (bw + 4) * 2, y: u.h - 52, w: bw, h: 18, label: this.loading ? '刷新中…' : '刷新列表', onClick: () => { this.list = null; this.loadErr = null; this.layout(); this.load(); } },
      { x: bx + (bw + 4) * 3, y: u.h - 52, w: bw, h: 18, label: '开邀请房', onClick: () => { const n = this.okName(); if (n) this.game.ui.open(new LocalRoomScreen(this.game, this)); } },
      { x: cx - 148, y: u.h - 28, w: 96, h: 18, label: '返回', onClick: () => this.back() },
      { x: cx - 48, y: u.h - 28, w: 96, h: 18, label: '联机服务',
        tip: ['房间列表/账号/云存档的服务器地址', '填 http://服务器IP:25565/api（OpusBridge 插件自带）', '留空 = 用云端后端'],
        onClick: () => { this.game.ui.hideInput(); this.game.ui.open(new ApiServerScreen(this.game, this)); } },
      { x: cx + 52, y: u.h - 28, w: 96, h: 18, gold: true, label: 'Java 服务器',
        tip: ['连装了 OpusBridge 插件的 Paper / Spigot 服务器', '单端口：和玩家共用一个端口，填 服务器IP:25565'],
        onClick: () => { this.game.ui.hideInput(); this.game.ui.open(new DirectConnectScreen(this.game, this)); } },
    );
    // 桌面端自动把光标放到名字/邀请码，手机端由 showInput 统一挡住自动键盘
    if (this.field) this.focus(this.field);
  };
  MultiplayerScreen.prototype.modeCn = (m) => ({ survival: '生存', creative: '创造', adventure: '冒险', spectator: '旁观' }[m] || '生存');
  MultiplayerScreen.prototype.cycleP2PMode = function () {
    const m = p2pCycleMode();
    this.noteColor = '#A0A0A0';
    this.note = '联机方式：' + p2pModeLabel(m) + (m === 'auto' ? '（TinyMC 优先，不行回退经典）' : m === 'tinymc' ? '（TinyMC 优先；官方服务器连不上时自动走备用通道）' : '（仅公共 MQTT / HTTP 信令）');
    this.list = null; this.loadErr = null; this.page = 0;
    this.layout(); this.load();
  };
  MultiplayerScreen.prototype.submit = async function () {
    const code = String(this.code || '').replace(/[^A-Za-z0-9]/g, '');
    if (code.length < 4) { this.say('输入邀请码，或从下面的公开房间里选一个', true); return; }
    const n = this.okName(); if (!n) return;
    return joinLocalRoom(this.game, code, this);
  };
  MultiplayerScreen.prototype.drawExtra = function (ui) {
    const c = ui.ctx, cx = ui.w / 2, list = this.list || [], n = this.rows();
    if (ui.w < 320) {
      const w = ui.w, logged = typeof Account !== 'undefined' && Account.loggedIn, top = this.listTop || 100;
      this.drawFields(ui);
      if (logged) Font.draw(c, fitText('你的名字：' + Account.name, w - 8), 4, 47, '#FFFFFF');
      Font.draw(c, fitText('公开房间' + (list.length ? `（${list.length}）` : ''), Math.max(24, w - 50 - 64 - 2)), 64, top - 16, '#FFFFFF');
      if (this.loading) Font.center(c, '正在读取公开房间…', cx, top + 16, '#A0A0A0');
      else if (this.loadErr) Font.center(c, fitText(this.loadErr, w - 8), cx, top + 16, '#FF8080');
      else if (this.noList) Font.center(c, fitText('这个站点没有公开房间列表：用邀请码加入，或在下面自己开一间', w - 8), cx, top + 16, '#A0A0A0');
      else if (!list.length) Font.center(c, '现在还没有公开房间，创建一个吧', cx, top + 16, '#A0A0A0');
      const bw2 = w - 8 - 42;
      list.slice(this.page * n, this.page * n + n).forEach((r, i) => {
        const y = top + i * 24, full = r.players >= r.max;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(4, y, bw2, 20);
        Font.draw(c, fitText(r.name, bw2 - 6), 6, y + 2, '#FFFFFF');
        const srcTag = r.src === 'tinymc' ? 'TinyMC · ' : '';
        Font.draw(c, fitText(`${srcTag}房主 ${r.owner} · ${r.players}/${r.max} 人 · ${this.modeCn(r.gamemode)}`, bw2 - 6), 6, y + 11, full ? '#FF9090' : '#90C890');
      });
      if (this.note) Font.center(c, fitText(this.note, w - 8), cx, ui.h - 104, this.noteColor);
      return;
    }
    this.drawFields(ui);
    if (typeof Account !== 'undefined' && Account.loggedIn) { Font.draw(c, '你的名字', cx - 152, 31, '#A0A0A0'); Font.draw(c, fitText(Account.name, 146), cx - 150, 48, '#FFFFFF'); }
    Font.draw(c, '公开房间' + (list.length ? `（${list.length}）` : ''), cx - 152, 70, '#FFFFFF');
    if (this.loading) Font.center(c, '正在读取公开房间…', cx, 100, '#A0A0A0');
    else if (this.loadErr) Font.center(c, fitText(this.loadErr, ui.w - 8), cx, 100, '#FF8080');
    else if (this.noList) Font.center(c, '这个站点没有公开房间列表：用邀请码加入，或在下面自己开一间', cx, 100, '#A0A0A0');
    else if (!list.length) Font.center(c, '现在还没有公开房间，创建一个吧', cx, 100, '#A0A0A0');
    list.slice(this.page * n, this.page * n + n).forEach((r, i) => {
      const y = 84 + i * 24, full = r.players >= r.max;
      c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(cx - 152, y, 254, 20);
      Font.draw(c, fitText(r.name, 248), cx - 149, y + 2, '#FFFFFF');
      Font.draw(c, fitText(`${r.src === 'tinymc' ? 'TinyMC · ' : ''}房主 ${r.owner} · ${r.players}/${r.max} 人 · ${this.modeCn(r.gamemode)}${r.flat ? ' · 超平坦' : ''}`, 248), cx - 149, y + 11, full ? '#FF9090' : '#90C890');
    });
    if (this.note) {
      // 提示画在房间列表正下方（居中最多两行），别压到底部按钮上
      const shown = list.length ? Math.min(list.length - this.page * n, n) : 0;
      const mw = ui.w - 16, maxL = 2, lines = []; let cur = '';
      for (const ch of String(this.note)) {
        if (Font.width(cur + ch) > mw) {
          lines.push(cur); cur = '';
          if (lines.length === maxL) { lines[maxL - 1] = lines[maxL - 1].slice(0, -1) + '…'; break; }
        }
        cur += ch;
      }
      if (lines.length < maxL && cur) lines.push(cur);
      const ny = 84 + shown * 24 + 8;
      lines.forEach((l, i) => Font.center(c, l, cx, ny + i * 12, this.noteColor));
    }
  };
  // 联机服务地址（房间列表 / 账号 / 云存档）：自己的 Paper 服务器装了 OpusBridge 就有 http://IP:25565/api
  class ApiServerScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '联机服务器'); this.parent = parent; this.titleY = 20;
      let saved = ''; try { saved = localStorage.getItem('mcjs-api') || ''; } catch (e) { }
      this.url = saved; this.field = 'url'; this.state = ''; this.stateColor = '#A0A0A0';
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
      const bx = nar ? 4 : cx - 150, bw = nar ? u.w - 8 : 300, hw = nar ? Math.floor((bw - 4) / 2) : 146;
      this.boxes = { url: { x: bx, y: 66, w: bw, h: 20 } };
      this.widgets = [
        { x: bx, y: 100, w: hw, h: 20, gold: true, label: '保存并测试', onClick: () => this.test() },
        { x: bx + hw + 4, y: 100, w: hw, h: 20, label: '恢复默认', onClick: () => this.reset() },
        { x: 4, y: u.h - 30, w: u.w - 8, h: 20, label: '返回', onClick: () => this.onEsc() },
      ];
      this.focus('url');
    }
    focus(f, tap) {
      const u = this.game.ui, b = this.boxes[f];
      this.field = f;
      u.showInput(b.x + 4, b.y + 6, b.w - 8, 10, this[f], () => this.test(), { onInput: (v) => { this[f] = v; }, onEsc: () => this.onEsc(), max: 120, autofocus: !!tap });
    }
    async test() {
      let v = String(this.url || '').trim().replace(/\/+$/, '');
      if (v && !/^https?:\/\//.test(v)) v = 'http://' + v;
      if (v && !/\/api$/.test(v)) v += '/api';
      this.url = v;
      if (!v) { this.reset(); return; }
      this.state = '正在连接 ' + v + ' …'; this.stateColor = '#A0A0A0'; this.layout();
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
        const r = await fetch(v + '/health', { signal: ctl.signal, cache: 'no-store' }); clearTimeout(t);
        const j = await r.json();
        if (!j || !j.ok) throw new Error('不是联机服务');
        try { localStorage.setItem('mcjs-api', v); } catch (e) { }
        if (window.NET_CONFIG) NET_CONFIG.api = v;
        this.state = '已保存：房间列表、账号、云存档都走这台服务器';
        this.stateColor = '#80FF80';
      } catch (e) {
        this.state = '连不上 ' + v + '（服务器要开着，25565 端口要放行）';
        this.stateColor = '#FF7070';
      }
      this.layout();
    }
    reset() {
      try { localStorage.removeItem('mcjs-api'); } catch (e) { }
      this.url = '';
      if (window.NET_CONFIG) NET_CONFIG.api = 'https://mc-xiaopingzai-backend.netlify.app/api';
      this.state = '已恢复默认（云端后端）'; this.stateColor = '#A0A0A0';
      this.layout();
    }
    mouseDown(ui, mx, my, b) {
      const r = this.boxes.url;
      if (mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { this.focus('url', true); return; }
      super.mouseDown(ui, mx, my, b);
    }
    drawExtra(ui) {
      const c = ui.ctx, cx = ui.w / 2, r = this.boxes.url;
      Font.draw(c, '联机服务地址（房间列表 / 账号 / 云存档）', r.x, r.y - 11, '#A0A0A0');
      ui.nine(this.field === 'url' ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
      Font.draw(c, fitText(this.url || 'http://服务器IP:25565/api', r.w - 8), r.x + 4, r.y + 6, this.url ? '#E0E0E0' : '#707070');
      Font.center(c, fitText('自己的 Paper 服务器装 OpusBridge 插件后，同一个端口就带这个接口', ui.w - 8), cx, 132, '#808080');
      Font.center(c, fitText('填 http://127.0.0.1:25565/api 本机就是服务器；恢复默认 = 云端', ui.w - 8), cx, 144, '#808080');
      Font.center(c, fitText('页面是 https 时连 http:// 会被浏览器拦：用 http 打开站点，或前面加 https 反代', ui.w - 8), cx, 156, '#707070');
      if (this.state) Font.center(c, fitText(this.state, ui.w - 8), cx, ui.h < 260 ? 178 : 180, this.stateColor);
    }
    onEsc() { this.game.ui.hideInput(); this.game.ui.open(this.parent || new TitleScreen(this.game)); }
  }
  // 创建公开房间：世界来源 = 新世界 / 当前世界 / 现有存档；公开房间会出现在上面的列表里
  class PublicRoomCreateScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '创建公开房间', parent);
      const s = game.settings, nm = (Account.loggedIn && Account.name) || s.netName || '玩家';
      this.roomName = nm + ' 的世界'; this.owner = nm; this.publicRoom = true; this.max = 4;
      this.mode = 'survival'; this.difficulty = 'normal'; this.world = { type: game.state === 'play' && game.worldMeta ? 'current' : 'new', name: game.worldMeta ? game.worldMeta.name : '' }; this.worldIcon = game.state === 'play' && game.worldMeta ? game.worldMeta.icon || null : null; this.busy = false;
    }
    size() { this.addField('name', this.game.ui.w / 2 - 100, 44, 200, '房间名', 32, (v) => v.slice(0, 32)); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
      const bx = nar ? 4 : cx - 100, bw = nar ? u.w - 8 : 200, hw = nar ? Math.floor((bw - 4) / 2) : 98;
      this.fields = {}; this.addField('name', bx, 44, bw, '房间名', 32, (v) => v.slice(0, 32));
      const sizes = [2, 4, 6, 8, 10];
      const wname = this.world.type === 'current' ? ('当前世界' + (this.world.name ? '：' + this.world.name : '')) : this.world.type === 'save' ? '存档：' + (this.world.name || '') : '新世界（可自定义）';
      this.widgets = [
        { x: bx, y: 74, w: hw, h: 18, label: () => '公开：' + (this.publicRoom ? '开' : '关'), onClick: () => { this.publicRoom = !this.publicRoom; } },
        { x: bx + hw + 4, y: 74, w: hw, h: 18, label: () => '人数：' + this.max, onClick: () => { this.max = sizes[(sizes.indexOf(this.max) + 1) % sizes.length]; } },
        { x: bx, y: 98, w: bw, h: 18, label: () => fitText('世界：' + wname, bw - 8), onClick: () => this.game.ui.open(new PublicWorldPickScreen(this.game, this)) },
        { x: bx, y: u.h - 52, w: bw, h: 18, gold: true, label: () => this.busy ? '正在准备…' : '创建并进入', enabled: !this.busy, onClick: () => this.submit() },
        { x: bx, y: u.h - 30, w: bw, h: 18, label: '返回', onClick: () => this.back() },
      ];
      this.game.ui.showInput(bx + 4, 50, bw - 8, 10, this.roomName, () => this.submit(), { onInput: (v) => { this.roomName = v; }, onEsc: () => this.back(), max: 32 });
    }
    drawExtra(ui) {
      this.drawFields(ui);
      if (this.worldIcon) {
        if (!this.iconImg || this.iconSrc !== this.worldIcon) { this.iconSrc = this.worldIcon; this.iconImg = new Image(); this.iconImg.src = this.worldIcon; }
        if (this.iconImg.complete && this.iconImg.naturalWidth && ui.w >= 320) { ui.ctx.imageSmoothingEnabled = true; ui.ctx.drawImage(this.iconImg, ui.w / 2 - 132, 96, 24, 24); ui.ctx.imageSmoothingEnabled = false; }
      }
      if (this.note) Font.center(ui.ctx, fitText(this.note, ui.w - 8), ui.w / 2, ui.h - 62, this.noteColor);
    }
    async submit() {
      if (this.busy) return;
      const g = this.game;
      // 新世界必须先走完整的“创建新的世界”界面，不能用一个默认种子偷偷建好。
      if (this.world.type === 'new') {
        g.ui.hideInput();
        g.ui.open(new CreateWorldScreen(g, this, null, (meta) => {
          this.world = { type: 'current', name: meta.name };
          this.worldIcon = meta.icon || null;
          g.ui.open(this);
          setTimeout(() => { if (g.ui.screen === this) this.submit(); }, 350);
        }));
        return;
      }
      this.busy = true; this.say('正在准备世界…'); this.layout();
      const name = this.roomName.trim() || (this.owner + ' 的世界');
      try {
        if (this.world.type === 'save' && this.world.id) {
          g.ui.open(new LoadingScreen(g, '正在打开存档…')); await g.loadWorld(this.world.id);
        } else if (!(g.state === 'play' && g.worldMeta)) {
          await g.createWorld(name, '', this.mode, false, { cheats: true, difficulty: this.difficulty === 'hard' ? 3 : this.difficulty === 'easy' ? 1 : this.difficulty === 'peaceful' ? 0 : 2 });
        }
        this.waitPlay(g, () => this.openRoom(name));
      } catch (e) { this.busy = false; this.say(e.message || '创建世界失败', true); this.game.ui.open(this); }
    }
    waitPlay(g, cb) {
      let n = 0;
      const t = setInterval(() => {
        if (g.state === 'play' && g.worldMeta) { clearInterval(t); this.busy = false; setTimeout(cb, 250); }
        else if (++n > 180) { clearInterval(t); this.busy = false; g.ui.open(new ConfirmScreen(g, '世界没有加载完成', '请稍后再试', '返回', () => g.ui.open(this.parent))); }
      }, 300);
    }
    async openRoom(name) {
      const g = this.game, wm = g.worldMeta || {};
      const dmode = ['peaceful','easy','normal','hard'][g.difficulty == null ? (wm.difficulty || 2) : g.difficulty] || 'normal';
      const h = new LocalHost(g, '', { public: this.publicRoom, title: name, max: this.max, mode: g.mode || wm.mode || this.mode, difficulty: dmode, flat: !!wm.flat });
      try { await h.open(); g.p2pHost = h; g.ui.open(new LocalRoomStatusScreen(g, new PauseScreen(g))); g.ui.message('公开房间已开好，邀请码 ' + h.code, '#55FF55'); }
      catch (e) { g.ui.open(new LocalRoomErrorScreen(g, new PauseScreen(g), e.message || '开房失败', h.code)); }
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }
  // 选世界：新建世界（完整自定义界面）/ 当前世界 / 已有存档（带封面图标）
  class PublicWorldPickScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '房间的世界'); this.parent = parent; this.worlds = null; this.icons = {}; this.scroll = 0; this.loadErr = null;
      this.rowH = 40; this.load();
    }
    async load() {
      try { this.worlds = await DB.listWorlds(); }
      catch (e) { this.worlds = []; this.loadErr = '读取存档失败：' + String(e && e.message || e); }
      if (this.game.ui.screen === this) this.layout();
    }
    rows() {
      const g = this.game, W = this.worlds || [], out = [{ type: 'new', name: '新建世界', desc: '选择世界类型、种子、模式，再开房间' }];
      if (g.state === 'play' && g.worldMeta) out.push({ type: 'current', name: '当前世界', desc: g.worldMeta.name || '', icon: g.worldMeta.icon });
      W.forEach((w) => out.push({ type: 'save', name: w.name, desc: (w.mode === 'creative' ? '创造' : w.mode === 'spectator' ? '旁观' : w.mode === 'adventure' ? '冒险' : '生存') + (w.flat ? ' · 超平坦' : '') + ' · ' + new Date(w.lastPlayed || w.created || Date.now()).toLocaleDateString(), id: w.id, icon: w.icon, world: w }));
      return out;
    }
    layout() {
      const u = this.game.ui;
      this.listTop = 42; this.listBottom = u.h - 34;
      const nar = u.w < 320;
      this.widgets = [{ x: nar ? 4 : u.w / 2 - 100, y: u.h - 28, w: nar ? u.w - 8 : 200, h: 20, label: '返回', onClick: () => this.back() }];
    }
    iconFor(row) {
      if (row.icon) {
        let im = this.icons[row.id || 'current'];
        if (!im) { im = this.icons[row.id || 'current'] = new Image(); im.src = row.icon; }
        if (im.complete && im.naturalWidth) return im;
      }
      return this.game.ui.img.unknown_server;
    }
    pick(row) {
      if (row.type === 'new') {
        this.game.ui.hideInput();
        // 进入真正的“创建新的世界”界面：世界类型、种子、结构、奖励箱、实验性玩法、超平坦自定义都在这里。
        this.game.ui.open(new CreateWorldScreen(this.game, this, null, (meta) => {
          const room = this.parent;
          room.world = { type: 'current', name: meta.name };
          room.worldIcon = meta.icon || null;
          this.game.ui.open(room);
          setTimeout(() => { if (this.game.ui.screen === room) room.submit(); }, 350);
        }));
        return;
      }
      if (row.type === 'current' && this.game.worldMeta) {
        this.parent.world = { type: 'current', name: this.game.worldMeta.name };
        this.parent.worldIcon = this.game.worldMeta.icon || null;
      } else if (row.type === 'save' && row.world) {
        this.parent.world = { type: 'save', id: row.world.id, name: row.world.name };
        this.parent.worldIcon = row.world.icon || null;
      }
      this.game.ui.open(this.parent);
    }
    drawExtra(ui) {
      const c = ui.ctx, cx = ui.w / 2, R = this.rows(), top = this.listTop, bottom = this.listBottom, rowH = this.rowH;
      ui.listBackground(top, bottom);
      if (this.loadErr) { Font.center(c, fitText(this.loadErr, ui.w - 8), cx, top + 20, '#FF8080'); return; }
      const vis = Math.max(1, Math.floor((bottom - top) / rowH));
      this.scroll = clamp(this.scroll, 0, Math.max(0, R.length - vis));
      const nar = ui.w < 320, x0 = nar ? 4 : Math.floor(cx - 154), w = nar ? ui.w - 8 : 308;
      c.save(); c.beginPath(); c.rect(0, top, ui.w, bottom - top); c.clip();
      R.slice(this.scroll, this.scroll + vis + 1).forEach((r, i) => {
        const y = top + 4 + i * rowH, ix = x0 + 4;
        const hov = ui.mouse.y >= y && ui.mouse.y < y + rowH - 4 && ui.mouse.x >= x0 && ui.mouse.x < x0 + w;
        c.fillStyle = hov ? 'rgba(144,144,144,0.35)' : 'rgba(0,0,0,0.28)';
        c.fillRect(x0, y, w, rowH - 4);
        const im = this.iconFor(r);
        c.imageSmoothingEnabled = true;
        c.drawImage(im, ix, y + 4, 28, 28);
        // 新建世界用一个小小的“+”叠在图标上，和已有存档一眼区分
        if (r.type === 'new' || r.type === 'current') {
          c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(ix, y + 4, 28, 28);
          Font.center(c, r.type === 'new' ? '+' : '当前', ix + 14, y + 13, '#FFFF55');
        }
        c.imageSmoothingEnabled = false;
        Font.draw(c, fitText(r.name || '未命名', w - 64), ix + 36, y + 5, r.type === 'new' ? '#FFFF55' : '#FFFFFF');
        Font.draw(c, fitText(r.desc || '', w - 64), ix + 36, y + 17, '#A0A0A0');
      });
      c.restore();
      if (!this.worlds) Font.center(c, '正在读取存档…', cx, top + 20, '#A0A0A0');
      else if (!R.length) Font.center(c, '还没有存档，可以新建世界', cx, top + 20, '#A0A0A0');
      if (R.length > vis) {
        const sx = x0 + w + 3, h = bottom - top, bh = Math.max(24, Math.floor(h * h / (R.length * rowH + 4)));
        ui.nine('wscroller_bg', sx, top, 5, h, 1); ui.nine('wscroller', sx, top + Math.floor((h - bh) * this.scroll / Math.max(1, R.length - vis)), 5, bh, 1);
      }
    }
    mouseDown(ui, mx, my, b) {
      const narS = ui.w < 320, lx0 = narS ? 4 : Math.floor(ui.w / 2 - 154), lw = narS ? ui.w - 8 : 308;
      if (my >= this.listTop && my < this.listBottom && mx >= lx0 && mx < lx0 + lw) {
        const i = Math.floor((my - this.listTop - 4) / this.rowH) + this.scroll, R = this.rows();
        if (i >= 0 && i < R.length) { Sound.init(); Sound.click(); this.pick(R[i]); return; }
        return;
      }
      super.mouseDown(ui, mx, my, b);
    }
    wheel(ui, dy) { this.scroll += Math.sign(dy); this.layout(); }
    back() { this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }
  window.PublicRoomCreateScreen = PublicRoomCreateScreen;
  window.PublicWorldPickScreen = PublicWorldPickScreen;
})();
async function joinLocalRoom(g, code, parent) {
  const name = (Account.loggedIn && Account.name) || nameOnly(g.settings.netName || '') || ('Steve' + Math.floor(Math.random() * 900 + 100));
  // 点击“加入/进入”属于用户手势：在这里同步创建音频上下文，后面异步 welcome 时就不会丢手势。
  try { if (typeof Sound !== 'undefined') Sound.init(); } catch (e) { }
  g.ui.hideInput();
  g.ui.open(new LoadingScreen(g, '正在连接联机房间 ' + code + '…'));
  const G = new LocalGuest(g, code, name);
  try { await G.join(); }
  catch (e) { g.ui.open(new ConfirmScreen(g, '没能进入联机房间', e.message, '返回', () => g.ui.open(parent || new TitleScreen(g)))); }
}

// ---- 客人的房间面板 + 暂停菜单入口：本版原来只有房主能打开房间信息，客人不知道自己在哪个房间、怎么退出 ----
class LocalGuestRoomScreen extends MenuScreen {
  constructor(game, parent) { super(game, '联机房间'); this.parent = parent; this.pauses = false; this.titleY = 10; this.note = ''; }
  get G() { return this.game.p2pGuest; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, G = this.G, nar = u.w < 320;
    const bx = nar ? 4 : cx - 100, bw = nar ? u.w - 8 : 200, hw = nar ? Math.floor((bw - 4) / 2) : 98;
    if (nar) {
      // 手机竖屏：顶部两个按钮等宽，底部“离开房间 / 完成”并排，不再一边空着
      this.widgets = [
        { x: bx, y: u.h - 28, w: hw, h: 20, label: '离开房间', onClick: () => this.leave() },
        { x: bx + hw + 4, y: u.h - 28, w: hw, h: 20, gold: true, label: '完成', onClick: () => this.game.ui.open(this.parent) },
        { x: bx, y: 30, w: hw, h: 20, label: '复制邀请码', onClick: async () => { this.note = (await copyText(G.code)) ? '邀请码已复制' : '复制失败'; } },
      ];
      if (G.sigMode === 'ws') this.widgets.push({ x: bx + hw + 4, y: 30, w: hw, h: 20, gold: true, label: '大厅 / 收音机', tip: ['TinyMC 非经典房间专属：世界大厅、房间收音机、房间语音'], onClick: () => this.game.ui.open(new TinyRoomScreen(this.game, this)) });
      return;
    }
    this.widgets = [
      { x: bx, y: u.h - 28, w: bw, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) },
      { x: nar ? bx : cx + 4, y: 30, w: hw, h: 20, label: '复制邀请码', onClick: async () => { this.note = (await copyText(G.code)) ? '邀请码已复制' : '复制失败'; } },
      { x: nar ? bx : cx - 102, y: u.h - 52, w: hw, h: 20, label: '离开房间', onClick: () => this.leave() },
    ];
    if (G.sigMode === 'ws') this.widgets.push({ x: nar ? bx + hw + 4 : cx - 102, y: 30, w: hw, h: 20, gold: true, label: '世界大厅/收音机…', tip: ['TinyMC 非经典房间专属：世界大厅、房间收音机、房间语音'], onClick: () => this.game.ui.open(new TinyRoomScreen(this.game, this)) });
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, G = this.G;
    if (!G) { Font.center(c, '不在联机房间', cx, 50, '#A0A0A0'); return; }
    const nar = ui.w < 320, tx = nar ? 4 : cx - 102, tw = nar ? ui.w - 8 - 46 : 100, px = nar ? ui.w - 8 : cx + 4;
    Font.draw(c, fitText('房间邀请码 ' + G.code + (G.sigMode === 'ws' ? '（TinyMC）' : ''), nar ? ui.w - 8 : 240), tx, 52, '#FFFF55');
    { const hr = (G.roster || []).find((p) => p.host), ha = !!(hr && hr.ad) || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(G.hostName)); Font.draw(c, fitText((ha ? '★ 管理员 · 房主：' : '普通玩家 · 房主：') + (G.hostName || '房主'), nar ? ui.w - 8 : 240), tx, 65, ha ? '#FFD24A' : '#FFFFFF'); }
    Font.draw(c, fitText('定位栏：' + (G.locatorBar === false ? '关' : '开') + '（房主控制）', nar ? ui.w - 8 : 240), tx, 78, G.locatorBar === false ? '#A0A0A0' : '#80FF80');
    const roster = (G.roster && G.roster.length) ? G.roster : [{ name: G.hostName || '房主', host: true, ping: 0 }, { name: G.name, self: true, ping: G.latency }];
    const top = 92, maxRows = Math.max(1, Math.floor((ui.h - top - 58) / 14));
    Font.draw(c, '房间成员', tx, top, '#A0A0A0');
    roster.slice(0, maxRows).forEach((p, i) => {
      const y = top + 11 + i * 14;
      const adn = !!(p.ad || (typeof Account !== 'undefined' && Account.isAdminName && Account.isAdminName(p.name)));
      const who = nar ? ((adn ? '★ ' : '') + (p.name || '玩家') + (p.host ? '·房主' : '') + (p.self ? '(你)' : '') + (adn ? '·管理员' : ''))
        : ((adn ? '★ ' : '') + (p.name || '玩家') + '（' + (adn ? '管理员' : '普通玩家') + '）' + (p.host ? '（房主）' : '') + (p.self ? '（你）' : ''));
      Font.draw(c, fitText(who, tw), tx, y, adn ? '#FFD24A' : '#FFFFFF');
      const txt = p.host && p.ping === 0 ? '房主' : typeof p.ping === 'number' ? p.ping + 'ms' : '…';
      Font.draw(c, txt, px - (nar ? Font.width(txt) : 0), y, typeof p.ping === 'number' && p.ping > 300 ? '#FF8080' : '#80FF80');
    });
    if (this.note) Font.center(c, this.note, cx, ui.h - 60, '#80FF80');
  }
  leave() {
    const g = this.game, G = this.G;
    if (G) G.leave();
    g.p2pGuest = null; g.worldMeta = null; g.startTitle();
    g.ui.message('已离开联机房间', '#AAAAAA');
    g.ui.open(new TitleScreen(g));
  }
  onEsc() { this.game.ui.open(this.parent); }
}
(() => {
  const lay = PauseScreen.prototype.layout;
  PauseScreen.prototype.layout = function () {
    lay.call(this);
    const g = this.game, u = this.game.ui;
    if (!g.p2pGuest) return;
    this.widgets.push({ x: u.w / 2 + 4, y: u.h / 2 + 67, w: 98, h: 20, label: '房间…', tip: ['联机房间：邀请码、房主、离开'],
      onClick: () => g.ui.open(new LocalGuestRoomScreen(g, this)) });
  };
})();

// ---- 中继房间的声音同步 ----------------------------------------------------
// 房间里的世界由房主时间线驱动，但每个客户端都有独立的 Sound 引擎：之前只有各自的动作有声音，
// 房主 / 其他房客的挖掘、放置、受伤、怪物叫声、爆炸等不会传过来（房客听起来就是“没有声音”）。
// 这里在 Sound.ev / Sound.block 的出口处挂一层：本机事件带位置就发给房间；收到远端事件用原来的
// 函数播放，并用 remote 标志阻止再次广播，避免无限回声。
(() => {
  if (typeof Sound === 'undefined' || !Sound.ev || !Sound.block || Sound.__p2pSound) return;
  Sound.__p2pSound = true;
  let remote = false, inBlock = false;
  const posOk = (p) => Array.isArray(p) && p.length >= 3 && p[0] != null && p[1] != null && p[2] != null
    && Number.isFinite(+p[0]) && Number.isFinite(+p[1]) && Number.isFinite(+p[2]);
  const cleanPos = (p) => [+p[0].toFixed(2), +p[1].toFixed(2), +p[2].toFixed(2)];
  const send = (o) => {
    if (remote) return;
    const g = window.game; if (!g) return;
    try {
      if (g.p2pHost) g.p2pHost.toAll(o);
      else if (g.p2pGuest && g.p2pGuest.state === 'joined') g.p2pGuest.send(o);
    } catch (e) { }
  };
  const ev0 = Sound.ev.bind(Sound), block0 = Sound.block.bind(Sound);
  Sound.ev = function (event, pos, vol = 1, pitch = 1) {
    const r = ev0(event, pos, vol, pitch);
    if (!inBlock && !remote && posOk(pos)) send({ t: 'snd', k: 'ev', n: String(event).slice(0, 80), p: cleanPos(pos), v: +vol || 1, q: +pitch || 1 });
    return r;
  };
  Sound.block = function (kind, mat, pos) {
    inBlock = true; let r;
    try { r = block0(kind, mat, pos); } finally { inBlock = false; }
    if (!remote && posOk(pos)) send({ t: 'snd', k: 'bl', b: String(kind).slice(0, 12), m: String(mat).slice(0, 24), p: cleanPos(pos) });
    return r;
  };
  // 收到房间的声音：只读、限幅、用原来的播放函数，不触发本机广播
  window.p2pPlaySound = (m) => {
    if (!m || remote) return;
    let pos = posOk(m.p) ? cleanPos(m.p) : null;
    remote = true;
    try {
      if (m.k === 'bl' && pos) block0(String(m.b || 'break').slice(0, 12), String(m.m || 'stone').slice(0, 24), pos);
      else if (m.k === 'ev' && pos) ev0(String(m.n || '').slice(0, 80), pos, clamp(+m.v || 1, 0.05, 8), clamp(+m.q || 1, 0.5, 2));
    } catch (e) { }
    remote = false;
  };
})();
