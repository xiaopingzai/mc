'use strict';
// ---------------------------------------------------------------------------
// 开发者调试菜单 + 两个内置模组（连锁挖掘 / 矿透视）+ 联机房间的逐人模组权限
// 这些开关只影响本机手感和显示：不写进世界存档，也不会改变服务端的玩法。
// ---------------------------------------------------------------------------
const MODPERM_CHAT = '[MODP]';
const MODPERM_KEYS = ['chain', 'ore', 'vslab'];

function modPermNormalize(p) {
  return { chain: !!(p && p.chain), ore: !!(p && p.ore), vslab: !!(p && p.vslab) };
}
// 服务器房间没有自定义消息协议：房主用一条看不见的聊天消息把权限广播给同一房间的人。
// 只有房间房主发的消息会被采纳，普通玩家的聊天不会改变权限。
function applyModPermChat(g, text, from) {
  text = String(text || '');
  if (!text.startsWith(MODPERM_CHAT)) return false;
  try {
    const owner = g && g.net && g.net.room && g.net.room.owner;
    if (owner && from && String(from).toLowerCase() !== String(owner).toLowerCase()) return true; // 吃掉，但不采纳
    const p = JSON.parse(text.slice(MODPERM_CHAT.length));
    if (p && typeof p.n === 'string' && MODPERM_KEYS.includes(p.k)) {
      g.netModPerms = g.netModPerms || {};
      const cur = modPermNormalize(g.netModPerms[p.n.toLowerCase()]);
      cur[p.k] = !!p.v;
      g.netModPerms[p.n.toLowerCase()] = cur;
    }
  } catch (e) { }
  return true;
}
function sendNetModPerm(g, name, key, on) {
  if (!(g.net && g.net.room && g.net.room.isOwner)) return;
  g.netModPerms = g.netModPerms || {};
  const cur = modPermNormalize(g.netModPerms[String(name).toLowerCase()]);
  cur[key] = !!on;
  g.netModPerms[String(name).toLowerCase()] = cur;
  try { g.net.send({ t: 'chat', text: MODPERM_CHAT + JSON.stringify({ n: name, k: key, v: !!on }) }); } catch (e) { }
}

// 调试菜单批量清怪会直接删实体、不走死亡流程：末影龙被这样删掉就不会触发返回传送门与通往外岛的折跃门，
// 凋灵也不会掉下界之星。Boss 一律保留，只清普通敌对生物。
function devIsProtectedBoss(e) {
  if (!e) return false;
  const t = e.T || (typeof MOB_TYPES !== 'undefined' && MOB_TYPES[e.type]) || {};
  return e.type === 'ender_dragon' || e.type === 'wither' || e.type === 'elder_guardian' || t.boss === true
    || (e.D && e.D.boss === true) || (typeof EnderDragon !== 'undefined' && e instanceof EnderDragon);
}
function devClearHostile(g, radius) {
  const p = g.player, box = radius * radius; let n = 0;
  g.entities = g.entities.filter((e) => {
    if (!e || e === p || devIsProtectedBoss(e)) return true;
    const t = e.T || (typeof MOB_TYPES !== 'undefined' && MOB_TYPES[e.type]);
    if (!t || !t.hostile) return true;
    const dx = e.pos[0] - p.pos[0], dz = e.pos[2] - p.pos[2];
    if (dx * dx + dz * dz > box) return true;
    n++; return false;
  });
  return n;
}
(() => {
  // ---- 模组总开关：单机/房主看本地设置，房客看房主给的权限 ----
  Game.prototype.modUse = function (key) {
    if (this.p2pGuest) return !!(this.guestModPerms && this.guestModPerms[key]);
    if (this.net && this.net.room && !this.net.room.isOwner) {
      const p = this.netModPerms && this.netModPerms[String(this.net.name || '').toLowerCase()];
      return !!(p && p[key]);
    }
    if (key === 'vslab') return !!this.settings.modVSlab;
    return !!(key === 'chain' ? this.settings.modChain : this.settings.modOre);
  };
  Game.prototype.modSet = function (key, on) {
    if (this.p2pGuest) { this.ui.message('联机房间里模组由房主控制：请房主在 房间 → 模组权限 里打开', '#FFAA00'); return; }
    if (this.net && this.net.room && !this.net.room.isOwner) { this.ui.message('服务器房间里模组由房主控制', '#FFAA00'); return; }
    if (key === 'chain') this.settings.modChain = !!on;
    else if (key === 'vslab') this.settings.modVSlab = !!on;
    else this.settings.modOre = !!on;
    this.saveSettings();
    if (on) this.ui.message(key === 'chain' ? '连锁挖掘已开启：挖矿或砍树会带掉附近同类方块' : key === 'vslab' ? '竖直半砖已开启：用「台阶（竖）」物品可四面放置，两块同材质可拼成完整方块' : '矿透视已开启：附近的矿石会隔墙显示轮廓', '#55FF55');
  };
  Game.prototype.applyDevState = function () {
    const p = this.player; if (!p) return;
    const s = this.settings;
    p.noClip = !!(s.devNoClip || this.mode === 'spectator');
    if (s.devFly && this.mode !== 'spectator') p.flying = true;
    else if (!s.devFly && this.mode !== 'spectator') p.flying = false;
  };
  Game.prototype.devSetSpeed = function (v) {
    this.settings.devSpeed = clamp(Number(v) || 1, 0.25, 5);
    this.saveSettings();
  };

  // 每 tick 把开发者菜单里的飞行/穿墙状态续上（死亡重生、切换维度后也保持）
  const tick = Game.prototype.tick;
  Game.prototype.tick = function () {
    if (this.state === 'play' && this.player) {
      const s = this.settings;
      if (s.devNoClip && !this.player.noClip) this.player.noClip = true;
      if (!s.devNoClip && this.mode !== 'spectator' && this.player.noClip) this.player.noClip = false;
      if (s.devFly && this.mode !== 'spectator' && !this.player.flying) this.player.flying = true;
    }
    return tick.call(this);
  };

  // ---- 连锁挖掘 ----
  // 模式：0 矿石与原木（默认，和旧版一致） 1 同族方块 2 同标签 3 全部相连
  const CHAIN_RE = /(^|_)(log|wood|stem|hyphae)$/;
  const CHAIN_MODES = ['矿石与原木', '同族方块', '同标签', '全部相连'];
  // 一个方块属于哪个"族"：矿石认 diamond / iron 这些，原木认树种（去皮也算同族）
  function chainFamily(key) {
    let m = /^(deepslate_|nether_|gilded_)?(.+?)_ore$/.exec(key);
    if (m) return 'ore:' + m[2];
    m = /^(?:stripped_)?([a-z_]+?)_(?:log|wood|stem|hyphae)$/.exec(key);
    if (m) return 'log:' + m[1];
    if (/_planks$/.test(key)) return 'planks';
    if (/_leaves$/.test(key)) return 'leaves';
    if (/_wool$/.test(key)) return 'wool';
    if (/_carpet$/.test(key)) return 'carpet';
    if (/_terracotta$/.test(key)) return 'terracotta';
    if (/_concrete(_powder)?$/.test(key)) return 'concrete' + (/concrete_powder$/.test(key) ? '_powder' : '');
    if (/_glass(_pane)?$/.test(key)) return 'glass';
    if (/_bricks?$/.test(key)) return 'brick:' + key;
    return null;
  }
  // 方块标签：原版的物品标签（logs / planks / wool …）按同名 key 直接当方块标签用，外加数据包的 tags/block
  function chainTagsOf(key) {
    const S = typeof self !== 'undefined' ? self : globalThis;
    if (!S.__chainTagCache || S.__chainTagDirty) {
      const map = new Map();
      const add = (t, k) => { let a = map.get(k); if (!a) map.set(k, (a = new Set())); a.add(t); };
      const tags = (S.RECIPE_DATA && S.RECIPE_DATA.tags) || {};
      for (const t in tags) {
        const list = tags[t];
        if (!list || !list.length) continue;
        for (let i = 0; i < list.length; i++) { const it = ITEMS[list[i]]; if (it && it.key) add(t, it.key); }
      }
      const dp = (S.DataPacks && S.DataPacks.blockTags) || {};
      for (const t in dp) for (const k of dp[t]) add('dp:' + t, k);
      S.__chainTagCache = map; S.__chainTagDirty = false;
    }
    return S.__chainTagCache.get(key) || null;
  }
  function chainCap(s) {
    const v = Math.round(Number(s.modChainMax) || 0);
    if (v >= 8) return clamp(v, 8, 512);
    return typeof TouchDevice !== 'undefined' && TouchDevice.kind === 'phone' ? 32 : 64;
  }
  Game.prototype.modChainAfter = function (x, y, z, id, b) {
    if (!this.modUse('chain') || this._chainGuard || !b) return;
    const s = this.settings, key = String(b.key || '');
    // 潜行时不连锁：默认开，想单挖一格时按住潜行就行
    if (s.modChainSneak !== false && this.player && this.player.sneaking) return;
    const mode = clamp(Math.round(Number(s.modChainMode) || 0), 0, 3);
    if (mode === 0 && !key.endsWith('_ore') && !CHAIN_RE.test(key) && key !== 'ancient_debris') return;
    const fam = chainFamily(key);
    const tags = chainTagsOf(key);
    if (mode === 2 && !tags) return;   // 这个方块不在任何标签里，没什么可连锁的
    const w = this.world, R = clamp(Math.round(Number(s.modChainR) || 4), 1, 8);
    const cap = chainCap(s), held = this.player.inv.held;
    const wild = mode === 3;
    const same = (nid, nk) => {
      if (nid === id && !wild) return true;            // 同一种方块永远算
      if (mode === 0) return nid === id;
      if (mode === 1) return fam ? chainFamily(nk) === fam : false;
      if (mode === 2) { const t = chainTagsOf(nk); if (!t) return false; for (const v of tags) if (t.has(v)) return true; return false; }
      return true;
    };
    const q = [[x, y, z]], seen = new Set([x + ',' + y + ',' + z]), out = [];
    this._chainGuard = true; this._chainFast = true;
    try {
      while (q.length && out.length < cap) {
        const [cx, cy, cz] = q.shift();
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
          if (!dx && !dy && !dz) continue;
          const nx = cx + dx, ny = cy + dy, nz = cz + dz;
          if (Math.max(Math.abs(nx - x), Math.abs(ny - y), Math.abs(nz - z)) > R) continue;
          const k = nx + ',' + ny + ',' + nz;
          if (seen.has(k)) continue; seen.add(k);
          const nid = w.getBlock(nx, ny, nz);
          if (!nid || nid !== id && !(nid in BLOCKS)) continue;
          if (!same(nid, String((BLOCKS[nid] || {}).key || ''))) continue;
          // 手里工具挖不动的方块不要带掉，免得把矿石挖没了却不掉东西
          if (nid !== id && this.mode !== 'creative' && !this.canHarvest(nid, held)) continue;
          q.push([nx, ny, nz]); out.push([nx, ny, nz]);
        }
      }
      for (const [nx, ny, nz] of out) {
        if (this.state !== 'play') break;
        this.breakBlock(nx, ny, nz, false, true, true);
      }
      if (out.length) this.ui.actionBar = { text: '连锁挖掘：+' + out.length + ' 个方块', t: performance.now(), color: '#80FF80' };
    } finally { this._chainGuard = false; this._chainFast = false; }
    if (out.length) this.flushMesh();
  };
  Game.prototype.modChainModeName = function () { return CHAIN_MODES[clamp(Math.round(Number(this.settings.modChainMode) || 0), 0, 3)]; };

  // ---- 矿透视：只扫描玩家附近已加载的区块，按矿石类型画隔墙线框 ----
  const ORE_COLORS = {
    diamond: [0.25, 1, 1, 0.85], emerald: [0.25, 1, 0.45, 0.85], gold: [1, 0.85, 0.2, 0.85],
    iron: [1, 0.65, 0.55, 0.75], coal: [0.75, 0.75, 0.75, 0.7], redstone: [1, 0.25, 0.25, 0.8],
    lapis: [0.3, 0.5, 1, 0.8], copper: [1, 0.55, 0.3, 0.75], quartz: [0.95, 0.9, 0.8, 0.7],
    ancient_debris: [0.75, 0.45, 0.3, 0.9], other: [0.55, 0.95, 1, 0.7],
  };
  let oreIds = null;
  function oreSet() {
    if (oreIds) return oreIds;
    oreIds = new Set();
    for (const k in BID) if (/_ore$/.test(k) || k === 'ancient_debris') oreIds.add(BID[k]);
    return oreIds;
  }
  function oreColor(key) {
    if (/diamond/.test(key)) return ORE_COLORS.diamond;
    if (/emerald/.test(key)) return ORE_COLORS.emerald;
    if (/gold/.test(key)) return ORE_COLORS.gold;
    if (/iron/.test(key)) return ORE_COLORS.iron;
    if (/coal/.test(key)) return ORE_COLORS.coal;
    if (/redstone/.test(key)) return ORE_COLORS.redstone;
    if (/lapis/.test(key)) return ORE_COLORS.lapis;
    if (/copper/.test(key)) return ORE_COLORS.copper;
    if (/quartz/.test(key)) return ORE_COLORS.quartz;
    if (/ancient_debris/.test(key)) return ORE_COLORS.ancient_debris;
    return ORE_COLORS.other;
  }
  Game.prototype.scanOres = function (force) {
    const now = performance.now();
    if (!force && now - (this._oreAt || 0) < (typeof TouchDevice !== 'undefined' && TouchDevice.kind === 'phone' ? 2200 : 1200)) return this._oreCache || [];
    this._oreAt = now;
    if (!this.modUse('ore') || !this.world || !this.player) { this._oreCache = []; return []; }
    const R = clamp(Math.round(Number(this.settings.modOreR) || 4), 2, 8);
    const pcx = Math.floor(this.player.pos[0] / 16), pcz = Math.floor(this.player.pos[2] / 16);
    const ids = oreSet(), found = [], cap = typeof TouchDevice !== 'undefined' && TouchDevice.kind === 'phone' ? 120 : 240;
    for (const ch of this.world.chunks.values()) {
      if (Math.abs(ch.cx - pcx) > R || Math.abs(ch.cz - pcz) > R || !ch.bs) continue;
      for (let s = 0; s < ch.bs.length && found.length < cap; s++) {
        const sec = ch.bs[s]; if (!sec) continue;
        const full = sec.n === -1;
        if (!full) {
          let has = false;
          for (let k = 0; k < sec.n; k++) if (ids.has(sec.p[k])) { has = true; break; }
          if (!has) continue;
        }
        for (let j = 0; j < 4096 && found.length < cap; j++) {
          const id = full ? sec.d[j] : sec.p[sec.d[j]];
          if (!ids.has(id)) continue;
          const y = s * 16 + (j >> 8), x = ch.cx * 16 + (j & 15), z = ch.cz * 16 + ((j >> 4) & 15);
          found.push([x, y, z, id]);
        }
      }
    }
    this._oreCache = found;
    return found;
  };
  Game.prototype.drawModOverlay = function () {
    if (!this.modUse('ore') || this.ui.hideHud || this.perspective === 2) return;
    const list = this.scanOres(false), r = this.renderer, gl = r.gl;
    if (!list || !list.length) return;
    const groups = new Map();
    for (const [x, y, z, id] of list) {
      const b = BLOCKS[id], key = b ? b.key : '';
      const col = oreColor(key).join(',');
      if (!groups.has(col)) groups.set(col, []);
      const v = groups.get(col), e = 0.004;
      const [cr, cg, cb, ca] = col.split(',').map(Number);
      const c = [[x - e, y - e, z - e], [x + 1 + e, y - e, z - e], [x + 1 + e, y - e, z + 1 + e], [x - e, y - e, z + 1 + e], [x - e, y + 1 + e, z - e], [x + 1 + e, y + 1 + e, z - e], [x + 1 + e, y + 1 + e, z + 1 + e], [x - e, y + 1 + e, z + 1 + e]];
      const L = (a, b2) => v.push(a[0], a[1], a[2], cr, cg, cb, ca, b2[0], b2[1], b2[2], cr, cg, cb, ca);
      for (let i = 0; i < 4; i++) { L(c[i], c[(i + 1) % 4]); L(c[i + 4], c[(i + 1) % 4 + 4]); L(c[i], c[i + 4]); }
    }
    gl.disable(gl.DEPTH_TEST);
    try { for (const [col, v] of groups) r.drawLines(v, [1, 1, 1, 1]); }
    finally { gl.enable(gl.DEPTH_TEST); }
  };

  // 开发者菜单的“矿透视”开关立即刷新缓存，关掉时下一帧立刻消失
  const modSet = Game.prototype.modSet;
  Game.prototype.modSet = function (key, on) { modSet.call(this, key, on); if (key === 'ore') this._oreCache = null; };

  // ---- 玩家改名（单机/房主；联机客人把新名字发给房主） ----
  class DevNameScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '玩家名字', parent);
      this.titleY = 18; this.note = '';
      this.name = game.playerName || '玩家';
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320, bw = nar ? u.w - 16 : 200, bx = nar ? 8 : cx - 100;
      this.fields = {};
      this.addField('name', nar ? 8 : cx - 150, 54, nar ? u.w - 16 : 300, '显示名字（最多 16 个字）', 16);
      this.widgets = [
        { x: bx, y: u.h - 52, w: bw, h: 20, gold: true, label: '保存名字', onClick: () => this.submit() },
        { x: bx, y: u.h - 30, w: bw, h: 20, label: '返回', onClick: () => this.back() },
      ];
      this.focus('name');
    }
    drawExtra(ui) { this.drawFields(ui); Font.center(ui.ctx, fitText('只改显示名字：聊天、命令和玩家名牌会跟着变', ui.w - 8), ui.w / 2, 98, '#A0A0A0'); }
    submit() {
      const g = this.game, n = String(this.name || '').trim().slice(0, 16) || '玩家';
      g.settings.devName = n === ((typeof Account !== 'undefined' && Account.loggedIn) ? Account.name : '') ? '' : n;
      g.playerName = n; g.saveSettings();
      if (g.p2pGuest) { g.p2pGuest.name = n; g.p2pGuest.send({ t: 'rename', name: n }); }
      if (g.p2pHost) { try { g.p2pHost.sendRoster(); } catch (e) { } }
      if (g.net) { g.net.name = n; try { g.net.send({ t: 'rename', name: n }); } catch (e) { } }
      g.ui.hideInput();
      g.ui.message('名字已改为：' + n, '#55FF55');
      g.ui.open(this.parent);
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }

  // 坐标传送（开发者菜单里那一条）
  class DevTpScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '传送坐标', parent);
      this.titleY = 18; this.note = '';
      const p = game.player;
      this.x = String(Math.floor(p.pos[0]));
      this.y = String(Math.floor(p.pos[1] + (game.world.minY || 0)));
      this.z = String(Math.floor(p.pos[2]));
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320, bw = nar ? u.w - 16 : 200, bx = nar ? 8 : cx - 100;
      this.fields = {};
      if (nar) {
        // 手机竖屏：X、Z 一行两格，Y 单独一整行，三项都能看清、能点到
        this.addField('x', 6, 56, 87, 'X（东西）', 10);
        this.addField('z', 102, 56, 87, 'Z（南北）', 10);
        this.addField('y', 6, 100, u.w - 12, 'Y（世界高度，超平坦从 -60 起）', 12);
      } else {
        this.addField('x', cx - 150, 50, 94, 'X', 10);
        this.addField('y', cx - 48, 50, 94, 'Y（世界高度）', 12);
        this.addField('z', cx + 54, 50, 94, 'Z', 10);
      }
      this.widgets = [
        { x: bx, y: u.h - 52, w: bw, h: 20, gold: true, label: '传送', onClick: () => this.go() },
        { x: bx, y: u.h - 30, w: bw, h: 20, label: '返回', onClick: () => this.back() },
      ];
      this.focus('x');
    }
    drawExtra(ui) {
      this.drawFields(ui);
      Font.center(ui.ctx, this.note || (ui.w < 320 ? 'Y 留空就放到地表' : 'Y 是世界高度（超平坦从 -60 起）；Y 留空就放到地表'), ui.w / 2, ui.w < 320 ? 134 : 92, this.note ? '#FF8888' : '#A0A0A0');
    }
    go() {
      const g = this.game, p = g.player, minY = g.world.minY || 0;
      const x = Number(this.x), z = Number(this.z);
      let y = String(this.y || '').trim() === '' ? null : Number(this.y);
      if (!Number.isFinite(x) || !Number.isFinite(z)) { this.note = 'X 和 Z 要填数字'; this.layout(); return; }
      if (y === null || !Number.isFinite(y)) y = g.world.surfaceY(Math.floor(x), Math.floor(z)) + 1;
      else y = y - minY;
      p.pos = [x + 0.5, y, z + 0.5]; p.prev = p.pos.slice(); p.vel = [0, 0, 0]; p.needsGround = false;
      g.ui.hideInput();
      g.ui.message('已传送到 ' + Math.floor(x) + ' / ' + (Math.floor(y) + minY) + ' / ' + Math.floor(z), '#55FF55');
      g.ui.open(this.parent);
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }

  // 开发者菜单的小工具：召唤轮换、结构定位轮换
  const DevTools = {
    summonKind: 'zombie',
    locateList: [['village_plains', '村庄'], ['pillager_outpost', '前哨站'], ['stronghold', '要塞'], ['ancient_city', '远古城市'], ['trial_chambers', '试炼密室']],
    locateIdx: 0,
    locateName() { return this.locateList[this.locateIdx][1]; },
    locateNext(g) {
      const [key, cn] = this.locateList[this.locateIdx];
      this.locateIdx = (this.locateIdx + 1) % this.locateList.length;
      const was = g.cheats; g.cheats = true;
      try { if (typeof cmdExec === 'function') cmdExec(g, '/locate structure ' + key); }
      catch (e) { g.ui.message('定位失败：' + (e && e.message), '#FF5555'); }
      g.cheats = was;
      g.ui.message('正在找最近的' + cn + '，坐标会出现在聊天栏', '#FFFF55');
    },
  };
  self.DevTools = DevTools;

  // 地图模组：小地图（HUD）+ 世界地图（Xaero 风格，已探索地形）+ 种子地图（群系 / 3D 实景）统一设置页
  class DevMinimapScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '地图模组', 'minimap'); this.titleY = 12; }
    options() {
      const g = this.game, s = g.settings, onoff = (v) => v ? '开' : '关';
      const bt = (label, fn, extra) => ({ label, onClick: () => { fn(); g.saveSettings(); }, ...extra });
      const sl = (label, val, set, tip) => ({ slider: true, wide: true, value: val, label, onChange: (v) => { set(v); g.saveSettings(); }, tip });
      const POS_NAMES = { auto: '自动', tl: '左上', tr: '右上', bl: '左下', br: '右下', custom: '自定义' };
      const posOrder = ['auto', 'tl', 'tr', 'bl', 'br', 'custom'];
      const pos = () => POS_NAMES[s.minimapPos || 'auto'] ? (s.minimapPos || 'auto') : 'auto';
      const nx = () => clamp(Number.isFinite(+s.minimapX) ? +s.minimapX : 0.5, 0, 1);
      const ny = () => clamp(Number.isFinite(+s.minimapY) ? +s.minimapY : 0.5, 0, 1);
      const bg = () => clamp(Number.isFinite(+s.minimapBg) ? +s.minimapBg : 0.72, 0, 1);
      return [
        bt(() => '小地图：' + onoff(s.minimap !== false), () => { s.minimap = s.minimap === false; }, { wide: true, tip: ['屏幕角落显示小地图（游戏中按 M 开关）', '只读取本机已加载的区块，不额外发包，不影响联机性能'] }),
        bt(() => '小地图位置：' + (POS_NAMES[pos()] || '自动'), () => {
          const cur = pos(); s.minimapPos = posOrder[(posOrder.indexOf(cur) + 1) % posOrder.length];
        }, { wide: true, tip: ['自动：默认右上角，F3 调试时自动右下角', '左上 / 右上 / 左下 / 右下：固定在屏幕四角', '自定义：用下面两条滑杆放到屏幕任意位置（自动避开安全区）'] }),
        sl(() => '自定义水平位置：' + Math.round(nx() * 100) + '%', nx(), (v) => { s.minimapX = Math.round(v * 100) / 100; s.minimapPos = 'custom'; }, ['0% 最左 ～ 100% 最右；拖动后小地图位置自动变成“自定义”']),
        sl(() => '自定义垂直位置：' + Math.round(ny() * 100) + '%', ny(), (v) => { s.minimapY = Math.round(v * 100) / 100; s.minimapPos = 'custom'; }, ['0% 最上 ～ 100% 最下；和水平位置一起决定小地图放在哪里']),
        sl(() => '小地图缩放：' + clamp(Math.round(Number(s.minimapZoom) || 2), 1, 4) + ' 级（' + (1 << (clamp(Math.round(Number(s.minimapZoom) || 2), 1, 4) - 1)) + ' 格/像素）', (clamp(Math.round(Number(s.minimapZoom) || 2), 1, 4) - 1) / 3, (v) => { s.minimapZoom = 1 + Math.round(v * 3); }, ['1 级最近（128 格宽）～ 4 级最远（1024 格宽）']),
        sl(() => '小地图大小：' + Math.round(clamp(Number(s.minimapSize) || 1, 0.7, 1.6) * 100) + '%', (clamp(Number(s.minimapSize) || 1, 0.7, 1.6) - 0.7) / 0.9, (v) => { s.minimapSize = Math.round((0.7 + v * 0.9) * 20) / 20; }, ['小地图在屏幕上的尺寸：70% ～ 160%']),
        sl(() => '背景不透明度：' + Math.round(bg() * 100) + '%', bg(), (v) => { s.minimapBg = Math.round(v * 100) / 100; }, ['0% 完全透明 ～ 100% 完全不透明', '觉得小地图挡住画面时调低一点']),
        bt(() => '旋转跟随视角：' + onoff(!!s.minimapRotate), () => { s.minimapRotate = !s.minimapRotate; }, { wide: true, tip: ['开：小地图跟着视角转，前方始终朝上（Xaero 的旋转小地图）', '关：北朝上，只有玩家箭头跟着转'] }),
        bt(() => '生物雷达：' + onoff(s.minimapEntities !== false), () => { s.minimapEntities = s.minimapEntities === false; }, { wide: true, tip: ['显示附近实体（生物头像图标或红绿圆点）', '末影龙 / 凋灵 / 远古守卫者等大型 Boss 用粉紫色标出'] }),
        bt(() => '生物显示方式：' + (s.minimapMobStyle === 'dot' ? '圆点（红绿）' : '生物图标'), () => { s.minimapMobStyle = s.minimapMobStyle === 'dot' ? 'icon' : 'dot'; }, { wide: true, tip: ['生物图标（默认）：把每个生物的头像画在小地图上，和 Xaero 小地图等模组一样', '圆点（红绿）：敌对生物红色、动物绿色、其他玩家青色的小圆点', '两种方式都在「生物雷达」打开时才显示'] }),
        sl(() => '生物图标大小：' + Math.round(clamp(Number.isFinite(+s.minimapMobSize) ? +s.minimapMobSize : 0.6, 0.4, 1.5) * 100) + '%', (clamp(Number.isFinite(+s.minimapMobSize) ? +s.minimapMobSize : 0.6, 0.4, 1.5) - 0.4) / 1.1, (v) => { s.minimapMobSize = Math.round((0.4 + v * 1.1) * 20) / 20; }, ['小地图上生物头像图标的大小：40% ～ 150%，默认 60%', '觉得头像挡住地形就调小，想看得更清楚就调大', '只影响「生物显示方式」为生物图标时（圆点大小不变）']),
        bt(() => '圆形小地图：' + onoff(!!s.minimapRound), () => { s.minimapRound = !s.minimapRound; }, { wide: true, tip: ['切换圆形 / 圆角方形'] }),
        bt(() => '显示坐标：' + onoff(s.minimapCoords !== false), () => { s.minimapCoords = s.minimapCoords === false; }, { wide: true, tip: ['在小地图下方显示 X / Y / Z'] }),
        bt(() => '显示方位 N：' + onoff(s.minimapCompass !== false), () => { s.minimapCompass = s.minimapCompass === false; }, { wide: true, tip: ['在小地图边缘显示红色 N 指北（旋转跟随视角时会跟着转）'] }),
        bt(() => '显示路标点：' + onoff(s.minimapWaypoints !== false), () => { s.minimapWaypoints = s.minimapWaypoints === false; }, { wide: true, tip: ['在小地图上标出附近路标（B 添加，N 管理）；超出地图范围的会贴边显示方向'] }),
        bt(() => '显示玩家箭头：' + onoff(s.minimapArrow !== false), () => { s.minimapArrow = s.minimapArrow === false; }, { wide: true, tip: ['关闭后小地图上不画中心的白色玩家箭头'] }),
        bt(() => '显示小地图边框：' + onoff(s.minimapBorder !== false), () => { s.minimapBorder = s.minimapBorder === false; }, { wide: true, tip: ['关闭后不画外圈的深色边框，更简洁'] }),
        bt(() => '打开世界地图（已探索地形 · Xaero 风格）[' + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedmap')) : 'F7') + ']…', () => { if (typeof openWorldMap === 'function') openWorldMap(g, this); else g.ui.open(new WorldMapScreen(g, this)); }, { wide: true, gold: true, tip: ['世界地图：自动记录你去过的地形（按存档、按维度保存在本机），可拖动缩放、玩家箭头、生物图标、路标点、洞穴模式、右键菜单、导出 PNG', '它和小地图、种子地图同属「地图模组」：在世界地图里点左上角齿轮也能回到这一页', '游戏中按 ' + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedmap')) : 'F7') + ' 直接打开'] }),
        bt('世界地图设置（明暗 / 路标 / 生物 / 坐标）…', () => g.ui.open(new WorldMapSettingsScreen(g, this)), { wide: true, tip: ['地形明暗（立体坡面 / 原版平面）、区块网格、路标显示与文字大小、其他玩家、生物雷达与图标大小、光标坐标'] }),
        bt(() => '打开种子地图（按种子看群系 / 3D 实景）[' + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedview')) : 'O') + ']…', () => { if (typeof openSeedMap === 'function') openSeedMap(g, this); else g.ui.open(new SeedMapScreen(g, this)); }, { wide: true, tip: ['种子地图：输入种子直接查看群系和地形（2D 群系图 ⇄ 3D 实景、定位结构），不需要探索过', '和按探索记录的世界地图是两套地图，都在「地图模组」里', '联机房间里房客能否打开由房主在 暂停 → 房间 里控制'] }),
        bt(() => '种子地图：放大自动进 3D 实景：' + onoff(s.seedMapAuto3d !== false), () => { s.seedMapAuto3d = s.seedMapAuto3d === false; }, { wide: true, tip: ['开（默认）：种子地图放大到约 260～400 格宽自动切到 3D 真实地形，缩远自动回 2D 种子图', '关：一直停留在 2D 种子图，需要 3D 时手动点「切到 3D 实景」'] }),
        bt('自定义快捷键…', () => g.ui.open(new KeyBindsScreen(g, this)), { wide: true, tip: ['修改小地图、世界地图、种子地图、联机调试、开发者调试等快捷入口按键', '也可以在 选项 → 控制 → 按键绑定 里修改'] }),
        bt('恢复小地图默认设置', () => {
          s.minimap = true; s.minimapZoom = 2; s.minimapSize = 1; s.minimapRotate = false; s.minimapEntities = true; s.minimapMobStyle = 'icon'; s.minimapRound = false; s.minimapCoords = true;
          s.minimapPos = 'auto'; s.minimapX = 0.5; s.minimapY = 0.5; s.minimapBg = 0.72; s.minimapCompass = true; s.minimapWaypoints = true; s.minimapArrow = true; s.minimapBorder = true;
          s.minimapMobSize = 0.6; s.seedMapAuto3d = true;
          s.wmLighting = 'slopes'; s.wmGrid = false; s.wmShowWaypoints = true; s.wmShowAuto = true; s.wmCaveFollow = true; s.wmWaypointScale = 1; s.wmShowPlayers = true; s.wmShowMobs = true; s.wmMobStyle = 'icon'; s.wmMobSize = 0.8; s.wmShowCoords = true;
          g.ui.message('小地图设置已恢复默认', '#FFFF55');
          this.layout();
        }, { wide: true }),
      ];
    }
    layout() { super.layout(); }
    drawExtra(ui) {
      OptionsListScreen.prototype.drawExtra.call(this, ui);
      const kk = (n) => typeof keyOf === 'function' ? keyLabel(keyOf(g, n)) : '';
      Font.center(ui.ctx, fitText('地图模组：小地图 ' + kk('minimap') + ' / 世界地图 ' + kk('seedmap') + ' / 种子地图 ' + kk('seedview') + ' / 联机调试 ' + kk('netdebug'), ui.w - 10), ui.w / 2, 21, '#FFFF80');
    }
    place() {
      super.place();
      this.addScrollArrows();
    }
  }

  class DeveloperScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '开发者调试', 'dev'); this.titleY = 12; }
    // 调试菜单只给管理员（账号网的 xpz）打开；普通玩家的选项里不显示入口
    static allowed() { return typeof Account !== 'undefined' && !!Account.isAdmin; }
    options() {
      if (!DeveloperScreen.allowed()) return [];
      const g = this.game, s = g.settings, onoff = (v) => v ? '开' : '关';
      const sl = (label, val, set, tip) => ({ slider: true, wide: true, value: val, label, onChange: (v) => { set(v); g.saveSettings(); }, tip });
      const bt = (label, fn, extra) => ({ label, onClick: () => { fn(); g.saveSettings(); }, ...extra });
      const kk = (n) => typeof keyOf === 'function' ? keyLabel(keyOf(g, n)) : '';
      const guest = !!(g.p2pGuest || (g.net && g.net.room && !g.net.room.isOwner));
      const canMod = !guest;
      const modLabel = (key, name) => {
        if (!canMod) {
          const p = g.p2pGuest ? g.guestModPerms : (g.netModPerms && g.netModPerms[String(g.net.name || '').toLowerCase()]);
          return name + '：' + ((p && p[key]) ? '已允许（房主）' : '房主未允许');
        }
        return name + '：' + onoff(key === 'chain' ? s.modChain : key === 'vslab' ? s.modVSlab : s.modOre);
      };
      return [
        bt(() => '联机调试（连接诊断）[' + kk('netdebug') + ']…', () => g.ui.open(new NetDebugScreen(g, this)), { wide: true, tip: ['实时查看连接：信令模式、ICE 路径类型与 RTT、通道状态、延迟曲线、收发包速率', '可一键重启 ICE、强制重连、复制诊断信息；游戏中按 ' + kk('netdebug') + ' 直接打开'] }),
        bt(() => '世界地图（已探索地形 · Xaero 风格）[' + kk('seedmap') + ']…', () => { if (typeof openWorldMap === 'function') openWorldMap(g, this); else g.ui.open(new WorldMapScreen(g, this)); }, { wide: true, tip: ['自动记录你去过的地形：拖动平移、滚轮缩放、玩家箭头、生物图标、路标点、洞穴模式、右键菜单、导出 PNG', '游戏中按 ' + kk('seedmap') + ' 直接打开'] }),
        bt(() => '种子地图（按种子看群系 / 3D 实景）[' + kk('seedview') + ']…', () => { if (typeof openSeedMap === 'function') openSeedMap(g, this); else g.ui.open(new SeedMapScreen(g, this)); }, { wide: true, tip: ['按种子直接查看群系和地形：2D / 3D 视图、定位结构', '联机房间里房客能否打开由房主控制', '游戏中按 ' + kk('seedview') + ' 直接打开'] }),
        bt(() => '地图模组（小地图 + 世界地图 + 种子地图）[' + kk('minimap') + ']…', () => g.ui.open(new DevMinimapScreen(g, this)), { wide: true, tip: ['小地图：开关、缩放级别、大小、旋转跟随、生物雷达 / 图标大小、圆形、坐标', '世界地图 / 种子地图：入口、世界地图设置、种子地图放大自动进 3D；游戏中按 ' + kk('minimap') + ' 开关小地图'] }),
        bt('自定义快捷键…', () => g.ui.open(new KeyBindsScreen(g, this)), { wide: true, tip: ['在设置里自定义所有快捷键：开发者调试、联机调试、小地图、种子地图', '以及移动、跳跃、物品栏、JEI、缩放等原版按键；也可以从 选项 → 控制 → 按键绑定 进入'] }),
        bt('客户端功能…', () => g.ui.open(new ClientFeaturesScreen(g, this)), { wide: true, tip: ['全亮、缩放、精简 HUD、按键显示等本地手感和显示开关', '下面还有实时客户端调试信息和调试动作'] }),
        bt('世界规则…', () => g.ui.open(new DevRulesScreen(g, this)), { wide: true, tip: ['死亡不掉落、生物生成、摔落与火焰伤害、TNT、随机刻速度等 20 项', '和 /gamerule 完全等价，改完立即生效'] }),
        bt('世界与维度…', () => g.ui.open(new DevWorldScreen(g, this)), { wide: true, tip: ['一键切换主世界 / 下界 / 末地、拖动时间、区块边界、碰撞箱、光照标记', '保存世界、复制种子、把当前位置设为出生点'] }),
        bt('生物与实体…', () => g.ui.open(new DevMobScreen(g, this)), { wide: true, tip: ['92 种生物分类列表，点名字就在面前刷一只，还能连刷 5 只', '清场、清掉落物，顶部实时显示实体统计'] }),
        bt('方块与地形…', () => g.ui.open(new DevTerrainScreen(g, this)), { wide: true, tip: ['就地搭石台、挖空、罩玻璃、挖水池、立石柱', '做测试场地不用再一块一块放'] }),
        bt('玩家与物品…', () => g.ui.open(new DevPlayerScreen(g, this)), { wide: true, tip: ['经验等级、生命、饥饿直接拖，全套钻石 / 下界合金装备', '夜视、速度、力量等药水效果一键给'] }),
        bt('命令台…', () => g.ui.open(new DevCmdScreen(g, this)), { wide: true, tip: ['输入任意命令直接执行，带 10 个常用快捷键和最近使用记录', '不需要先在存档里打开“允许命令”'] }),
        sl(() => '移动速度：' + Number((Number(s.devSpeed) || 1).toFixed(2)) + '×', ((Number(s.devSpeed) || 1) - 0.25) / 4.75, (v) => s.devSpeed = Math.round((0.25 + v * 4.75) * 100) / 100, ['0.25×～5×；1× 是原版速度；走路、疾跑和飞行都会变', '只在本机生效，联机时别人看到的速度不会变']),
        sl(() => '额外交互距离：+' + (Number(s.devReach) || 0) + ' 格', (Number(s.devReach) || 0) / 8, (v) => s.devReach = Math.round(v * 8), ['创造模式默认 5 格、其余 4.5 格；只影响本机的挖放和点击']),
        bt(() => '飞行：' + onoff(s.devFly) + (g.mode === 'spectator' ? '（旁观自动）' : ''), () => { s.devFly = !s.devFly; g.applyDevState(); }, { tip: ['生存 / 创造里也能飞；关掉后落地会恢复重力', '联机时请只在测试时用，不要影响别人的正常游戏'] }),
        bt(() => '穿墙：' + onoff(s.devNoClip), () => { s.devNoClip = !s.devNoClip; g.applyDevState(); }, { tip: ['可以直接穿过方块，用来检查地形和结构', '开启时仍然会被边界和维度逻辑限制'] }),
        bt(() => '无敌：' + onoff(s.devGod), () => s.devGod = !s.devGod, { tip: ['玩家自己不受伤害（包括掉落、岩浆和溺水）', '联机客人默认没有这个开关'] }),
        bt(() => '时间：' + ({ 1000: '白天', 6000: '正午', 13000: '傍晚', 18000: '夜晚' }[g.worldTime] || '自定义'), () => { g.worldTime = ({ 1000: 6000, 6000: 13000, 13000: 18000, 18000: 1000 }[g.worldTime] || 1000); }, { tip: ['房主改时间会同步给同一房间的客人'] }),
        bt(() => '玩家名字：' + (g.playerName || '玩家') + '…', () => g.ui.open(new DevNameScreen(g, this)), { wide: true, tip: ['聊天、命令和头顶名牌都会用这个名字'] }),
        // ---- 下面这些是后来补的：世界 / 传送 / 实体 / 快捷检查 ----
        bt(() => '游戏模式：' + ({ survival: '生存', creative: '创造', adventure: '冒险', spectator: '旁观' }[g.mode] || g.mode), () => {
          const order = ['survival', 'creative', 'adventure', 'spectator'];
          g.setMode(order[(order.indexOf(g.mode) + 1) % order.length]);
          g.saveSettings();
        }, { wide: true, tip: ['点一下切到下一个模式：生存 → 创造 → 冒险 → 旁观', '旁观会同时打开飞行和穿墙，退出旁观要手动关'] }),
        bt(() => '天气：' + (g.thunder ? '雷暴' : g.rainTarget ? '下雨' : '晴朗'), () => {
          if (g.thunder) { g.thunder = false; g.rainTarget = 0; g.weather = 0; }
          else if (g.rainTarget) { g.rainTarget = 1; g.weather = 1; g.thunder = true; }
          else { g.rainTarget = 1; g.weather = 1; g.weatherTimer = 6000; }
          g.ui.message('天气：' + (g.thunder ? '雷暴' : g.rainTarget ? '下雨' : '晴朗'), '#55AAFF');
        }, { wide: true, tip: ['晴朗 → 下雨 → 雷暴 → 晴朗 循环', '只对主世界生效，下界和末地没有天气'] }),
        bt('传送到地面', () => {
          const p = g.player, x = Math.floor(p.pos[0]), z = Math.floor(p.pos[2]);
          let y = g.world.surfaceY(x, z) + 1;
          p.pos = [x + 0.5, y, z + 0.5]; p.prev = p.pos.slice(); p.vel = [0, 0, 0]; p.needsGround = false;
          g.ui.message('已传送到地面：' + x + ' / ' + (Math.floor(y) + (g.world.minY || 0)) + ' / ' + z, '#55FF55');
        }, { wide: true, tip: ['从当前坐标垂直落到地表', '卡在方块里、掉到基岩下面时用这一条'] }),
        bt('传送坐标…', () => g.ui.open(new DevTpScreen(g, this)), { wide: true, tip: ['手动填 X Y Z 传送；Y 是世界高度，超平坦从 -60 起'] }),
        bt('回满生命和饱食', () => {
          const p = g.player;
          p.health = p.maxHealth; p.food = 20; p.saturation = 5; p.exhaustion = 0;
          g.ui.message('生命和饱食已回满', '#55FF55');
        }, { wide: true, tip: ['不掉血但饥饿格空着、跑不动时用'] }),
        bt('清除附近怪物', () => {
          const n = devClearHostile(g, 64);
          g.ui.message(n ? ('已清除 ' + n + ' 只怪物') : '附近 64 格没有普通敌对生物', '#55FF55');
        }, { wide: true, tip: ['只删普通敌对生物，附近的动物和掉落物都不动', '末影龙、凋灵、远古守卫者等Boss不会被清除'] }),
        bt(() => '召唤测试生物：' + ({ zombie: '僵尸', skeleton: '骷髅', creeper: '苦力怕', spider: '蜘蛛' }[DevTools.summonKind] || '僵尸'), () => {
          const p = g.player, k = DevTools.summonKind || 'zombie';
          const x = p.pos[0] + (Math.random() - 0.5) * 4, z = p.pos[2] + (Math.random() - 0.5) * 4;
          const y = g.world.surfaceY(Math.floor(x), Math.floor(z)) + 1;
          try { const m = createMob(g, k, x, y, z); m.persistent = true; g.entities.push(m); g.ui.message('已召唤：' + k, '#55FF55'); }
          catch (e) { g.ui.message('召唤失败：' + (e && e.message), '#FF5555'); }
          DevTools.summonKind = ({ zombie: 'skeleton', skeleton: 'creeper', creeper: 'spider', spider: 'zombie' })[k] || 'zombie';
        }, { wide: true, tip: ['在身边召唤一只测试生物，每点一次换一种', '用来测刷怪、掉落和战斗，别在正常存档里乱放'] }),
        bt(() => '结构定位：' + DevTools.locateName(), () => DevTools.locateNext(g), { wide: true, tip: ['村庄 → 前哨站 → 要塞 → 远古城市 → 试炼密室 循环', '找到后聊天栏会给出坐标，走过去就行'] }),
        bt(() => 'F3 调试信息：' + (g.ui.debug ? '开' : '关'), () => { g.ui.debug = !g.ui.debug; }, { wide: true, tip: ['屏幕左上角显示帧率、坐标、区块、光照、种子', '和键盘 F3 是同一个开关'] }),
        bt('给一套调试物品', () => {
          const set = ['diamond_pickaxe', 'diamond_axe', 'diamond_shovel', 'diamond_sword', 'torch', 'cobblestone', 'oak_planks', 'water_bucket', 'bread', 'crafting_table'];
          let n = 0;
          for (const k of set) { const id = ITEM_KEY[k]; if (id === undefined) continue; try { const p = g.player, before = p.inv.count(id); p.inv.add({ id, count: Math.min(64, maxStack(id)), dmg: 0 }); if (p.inv.count(id) > before) n++; } catch (e) { } }
          g.ui.message(n ? ('已放入 ' + n + ' 样调试物品') : '这个版本放不下这些调试物品', n ? '#55FF55' : '#FF5555');
        }, { wide: true, tip: ['工具、火把、方块、水和食物各一组，方便搭测试场地'] }),
        bt('清空物品栏', () => {
          const p = g.player; if (p.inv && p.inv.slots) p.inv.slots.fill(null);
          g.ui.message('物品栏已清空（清不回来，慎用）', '#FFAA00');
        }, { wide: true, tip: ['把背包所有格子清掉，用来重新开始测试'] }),
        bt(() => modLabel('chain', '连锁挖掘'), () => g.modSet('chain', !g.modUse('chain')), { enabled: canMod, tip: canMod ? ['挖矿石或原木时，把附近相连的同类方块一起挖掉', '模式、范围、上限和潜行开关在下面几行'] : ['房主可以在 暂停 → 房间 → 模组权限 里逐个允许'] }),
        bt(() => '连锁模式：' + g.modChainModeName(), () => { s.modChainMode = (clamp(Math.round(Number(s.modChainMode) || 0), 0, 3) + 1) % 4; g.saveSettings(); }, { enabled: canMod, tip: ['矿石与原木：只连锁矿物和原木（旧版默认）', '同族：深板岩矿、去皮木头、各色羊毛陶瓦也算同一族', '同标签：按原版方块标签和 data/<命名空间>/tags/block 里的自定义标签连锁', '全部相连：碰到什么挖什么，适合清场地，小心使用'] }),
        bt(() => modLabel('ore', '矿透视'), () => g.modSet('ore', !g.modUse('ore')), { enabled: canMod, tip: canMod ? ['附近已加载区块里的矿石会隔墙显示彩色轮廓', '不改变方块本身，也不会自动挖矿'] : ['房主可以在 暂停 → 房间 → 模组权限 里逐个允许'] }),
        bt(() => modLabel('vslab', '竖直半砖'), () => g.modSet('vslab', !g.modUse('vslab')), { enabled: canMod, tip: canMod ? ['用任意台阶合成对应的「台阶（竖）」，像普通方块一样放在地面或墙上', '同种竖半砖点一下会拼成完整方块；支持含水，每块可拆回 1 个竖直半砖'] : ['房主可以在 暂停 → 房间 → 模组权限 里逐个允许'] }),
        { slider: true, wide: true, value: (clamp(Number(s.modChainR) || 4, 1, 8) - 1) / 7, label: () => '连锁范围：' + clamp(Math.round(Number(s.modChainR) || 4), 1, 8) + ' 格', enabled: canMod, onChange: (v) => { s.modChainR = Math.round(1 + v * 7); g.saveSettings(); }, tip: ['以挖掉的方块为中心，最多向外找这么多格'] },
        { slider: true, wide: true, value: (clamp(chainCap(s), 8, 512) - 8) / 504, label: () => '连锁上限：' + chainCap(s) + ' 个', enabled: canMod, onChange: (v) => { s.modChainMax = Math.round((8 + v * 504) / 8) * 8; g.saveSettings(); }, tip: ['一次最多带掉多少个方块', '手机上建议 32～64，电脑 64～128；512 会比较卡'] },
        bt(() => '潜行时不连锁：' + onoff(s.modChainSneak !== false), () => { s.modChainSneak = s.modChainSneak === false; g.saveSettings(); }, { enabled: canMod, wide: true, tip: ['按住潜行挖一格时只掉这一格，方便在原木墙里只开一个口'] }),
        { slider: true, wide: true, value: (clamp(Number(s.modOreR) || 4, 2, 8) - 2) / 6, label: () => '矿透范围：' + clamp(Math.round(Number(s.modOreR) || 4), 2, 8) + ' 个区块', enabled: canMod, onChange: (v) => { s.modOreR = Math.round(2 + v * 6); g.saveSettings(); g._oreCache = null; }, tip: ['范围越大扫描越慢；手机上建议 3~4 个区块'] },
        bt(() => '苹果皮（食物信息）：' + onoff(s.modAppleSkin !== false), () => s.modAppleSkin = s.modAppleSkin === false, { wide: true, tip: ['食物提示里显示饥饿值、饱和度和食用效果概率', '饥饿条上用金色覆盖显示当前饱和度；纯客户端显示'] }),
        bt('恢复调试默认值', () => {
          s.devSpeed = 1; s.devReach = 0; s.devFly = false; s.devNoClip = false; s.devGod = false; s.devName = '';
          s.modAppleSkin = true;
          g.applyDevState(); if (g.playerName) g.playerName = (typeof Account !== 'undefined' && Account.loggedIn ? Account.name : '玩家');
          g.ui.message('调试选项已恢复默认', '#FFFF55');
        }, { wide: true }),
      ];
    }
    layout() {
      super.layout();
    }
    // 顶部提示改成居中画（原来那条 text 项按左边界画，超宽时左边被裁掉）
    drawExtra(ui) {
      ui.listBackground(this.top, this.bottom);
      Font.center(ui.ctx, fitText('仅本机生效 · F8 本菜单 / F9 联机调试 / M 小地图 / F7 种子地图', ui.w - 10), ui.w / 2, 21, '#FFFF80');
    }
    // OptionsListScreen.place() 会在滚动后重建按钮；上下箭头必须在重建之后补回，否则点一次就消失
    place() {
      super.place();
      this.addScrollArrows();
    }
  }

  // 客户端功能：真实可开关的本地手感 / 显示功能 + 实时客户端调试信息（不是只读说明）
  class ClientFeaturesScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '客户端功能', 'client'); this.titleY = 12; }
    layout() { super.layout(); this.top = 64; this.place(); }
    options() {
      const g = this.game, s = g.settings, onoff = (v) => v ? '开' : '关';
      const bt = (label, fn, extra) => ({ label, onClick: () => { fn(); g.saveSettings(); }, ...extra });
      const sl = (label, val, set, tip) => ({ slider: true, wide: true, value: val, label, onChange: (v) => { set(v); g.saveSettings(); }, tip });
      const kk = (n) => typeof keyOf === 'function' ? keyLabel(keyOf(g, n)) : '';
      const giveSet = () => {
        const set = ['diamond_pickaxe', 'diamond_axe', 'diamond_shovel', 'diamond_sword', 'torch', 'cobblestone', 'oak_planks', 'water_bucket', 'bread', 'crafting_table'];
        let n = 0;
        for (const k of set) { const id = ITEM_KEY[k]; if (id === undefined) continue; try { const p = g.player, before = p.inv.count(id); p.inv.add({ id, count: Math.min(64, maxStack(id)), dmg: 0 }); if (p.inv.count(id) > before) n++; } catch (e) { } }
        g.ui.message(n ? ('已放入 ' + n + ' 样调试物品') : '这个版本放不下这些调试物品', n ? '#55FF55' : '#FF5555');
      };
      const clearMobs = () => {
        const n = devClearHostile(g, 64);
        g.ui.message(n ? ('已清除 ' + n + ' 只怪物') : '附近 64 格没有普通敌对生物', '#55FF55');
      };
      return [
        bt(() => '全亮：' + onoff(!!s.clientFullbright), () => { s.clientFullbright = !s.clientFullbright; g.applySettings(); }, { tip: ['夜里和矿洞按最亮显示，只改本机亮度，不改世界光照'] }),
        bt(() => '缩放：' + onoff(!!s.clientZoom), () => { s.clientZoom = !s.clientZoom; }, { tip: ['开启后按住缩放键（默认 C，可在 按键绑定 里改）拉近视角', '倍率在下面滑杆调整'] }),
        sl(() => '缩放倍率：' + Math.round((s.clientZoomFactor ?? 0.5) * 100) + '%', ((s.clientZoomFactor ?? 0.5) - 0.35) / 0.4, (v) => s.clientZoomFactor = Math.round((0.35 + v * 0.4) * 100) / 100, ['倍率越小拉得越近：35%～75%']),
        bt(() => '精简 HUD：' + onoff(!!s.clientHud), () => { s.clientHud = !s.clientHud; }, { tip: ['左上角显示 FPS、TPS、坐标、朝向和群系，独立于 F3'] }),
        bt(() => '按键显示：' + onoff(!!s.clientKeysHud), () => { s.clientKeysHud = !s.clientKeysHud; }, { tip: ['左下显示 W A S D 和空格的按下状态'] }),
        bt(() => '疾跑：' + (s.toggleSprint ? '切换' : '按住'), () => { s.toggleSprint = !s.toggleSprint; g.sprintToggled = false; }, { tip: ['切换：点一下疾跑键保持疾跑；按住：一直按着才疾跑'] }),
        bt(() => 'F3 调试信息：' + (g.ui.debug ? '开' : '关'), () => { g.ui.debug = !g.ui.debug; }, { wide: true, tip: ['完整帧率、区块、光照、种子和性能曲线'] }),
        bt('给一套调试物品', giveSet, { wide: true, tip: ['工具、火把、方块、水和食物各一组，方便搭测试场地'] }),
        bt('清除附近怪物', clearMobs, { wide: true, tip: ['只删 64 格内普通敌对生物，动物和掉落物不动', '末影龙、凋灵、远古守卫者等Boss不会被清除'] }),
        bt('回满生命和饱食', () => { const p = g.player; p.health = p.maxHealth; p.food = 20; p.saturation = 5; p.exhaustion = 0; g.ui.message('生命和饱食已回满', '#55FF55'); }, { wide: true }),
        bt(() => '小地图：' + onoff(s.minimap !== false), () => { s.minimap = s.minimap === false; }, { tip: ['屏幕角落显示小地图（游戏中按 M 开关）'] }),
        bt(() => '小地图旋转跟随：' + onoff(!!s.minimapRotate), () => { s.minimapRotate = !s.minimapRotate; }, { tip: ['开：小地图跟着视角转，前方朝上'] }),
        bt('地图模组设置…', () => g.ui.open(new DevMinimapScreen(g, this)), { wide: true, tip: ['小地图：位置（四角/自定义 XY）、缩放、大小、背景透明度、旋转、雷达、生物图标大小、形状、坐标、方位、路标、箭头、边框', '世界地图（已探索地形）、世界地图设置、种子地图（群系 / 3D 实景）入口'] }),
        bt(() => '世界地图（已探索地形 · Xaero 风格）[' + kk('seedmap') + ']…', () => { if (typeof openWorldMap === 'function') openWorldMap(g, this); else g.ui.open(new WorldMapScreen(g, this)); }, { wide: true, tip: ['自动记录探索过的地形，可拖动缩放、查看生物和路标、导出 PNG（' + kk('seedmap') + '）'] }),
        bt(() => '种子地图（按种子看群系 / 3D 实景）[' + kk('seedview') + ']…', () => { if (typeof openSeedMap === 'function') openSeedMap(g, this); else g.ui.open(new SeedMapScreen(g, this)); }, { wide: true, tip: ['按种子看群系和地形，支持 3D 和结构定位（' + kk('seedview') + '）', '联机房间里房客能否打开由房主控制'] }),
        bt(() => '联机调试（连接诊断）[' + kk('netdebug') + ']…', () => g.ui.open(new NetDebugScreen(g, this)), { wide: true, tip: ['查看联机状态、延迟、吞吐和事件日志（' + kk('netdebug') + '）'] }),
        bt(() => '打开开发者调试[' + kk('devmenu') + ']…', () => g.ui.open(new DeveloperScreen(g, this)), { wide: true, tip: ['速度、飞行、穿墙、无敌、传送、召唤生物等更多调试项（' + kk('devmenu') + '）'] }),
        bt('自定义快捷键…', () => g.ui.open(new KeyBindsScreen(g, this)), { wide: true, tip: ['自定义快捷入口按键：开发者调试 / 联机调试 / 小地图 / 世界地图 / 种子地图', '也能在 选项 → 控制 → 按键绑定 里修改'] }),
        bt('客户端兼容说明…', () => g.ui.open(new ClientGuideScreen(g, this)), { wide: true, tip: ['网页 / Java / 彗星 / Lunar / 基岩分别能用什么的对照说明'] }),
      ];
    }
    drawExtra(ui) {
      OptionsListScreen.prototype.drawExtra.call(this, ui);
      const g = this.game, p = g.player, c = ui.ctx;
      const px = Math.floor(p.pos[0]), py = Math.floor(p.pos[1]), pz = Math.floor(p.pos[2]);
      const dirs = ['南 (+Z)', '西 (-X)', '北 (-Z)', '东 (+X)'];
      let yaw = ((-p.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180;
      const facing = dirs[Math.round(((yaw + 180) % 360) / 90) % 4];
      const ch = g.world.getChunk(px >> 4, pz >> 4);
      const bi = ch ? BIOMES[ch.biome[((pz & 15) << 4) | (px & 15)]] : '?';
      const l = g.world.getLight(px, py, pz);
      const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '—';
      const target = g.target ? ('目标方块: minecraft:' + (BLOCKS[g.world.getBlock(...g.target.pos)] ? BLOCKS[g.world.getBlock(...g.target.pos)].key : '?')) : '无目标方块';
      const lines = [
        `FPS ${g.fps} · TPS ${g.tps || 20} · 实体 ${g.entities.length} · 区块 ${g.world.chunks.size} · 内存 ${mem}`,
        `XYZ ${p.pos[0].toFixed(1)} / ${(p.pos[1] + (g.world.minY || 0)).toFixed(1)} / ${p.pos[2].toFixed(1)} · ${facing} · ${bi} · 光照 ${l >> 4}/${l & 15}`,
        target,
      ];
      lines.forEach((t, i) => Font.draw(c, fitText(t, ui.w - 24), 12, 26 + i * 13, i === 2 ? '#55FF55' : '#D0D0D0', false));
    }
  }

  // 客户端与功能：手动选择“我在用哪个客户端”，连接步骤和功能对照跟着变。
  // 不假装能自动识别外部 Java / 基岩客户端；网页端只检测当前这个浏览器。
  const CLIENT_PROFILE_NAMES = { web: '网页端', java: 'Java 原版', comet: '彗星 Comet', lunar: 'Lunar / Badlion', bedrock: '基岩版' };
  const CLIENT_PROFILE_ORDER = ['web', 'java', 'comet', 'lunar', 'bedrock'];
  class ClientGuideScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '客户端与功能');
      this.parent = parent; this.page = 0;
      this.profile = CLIENT_PROFILE_NAMES[game.settings.clientProfile] ? game.settings.clientProfile : 'web';
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
    profileName() { return CLIENT_PROFILE_NAMES[this.profile] || '网页端'; }
    cycleProfile() {
      this.profile = CLIENT_PROFILE_ORDER[(CLIENT_PROFILE_ORDER.indexOf(this.profile) + 1) % CLIENT_PROFILE_ORDER.length];
      this.game.settings.clientProfile = this.profile;
      this.game.saveSettings();
      Sound.click(); this.layout();
    }
    current() {
      const g = this.game;
      if (g.p2pHost) return '本地联机 · 房主';
      if (g.p2pGuest) return '本地联机 · 房客';
      if (g.net && g.net.room) return '服务器房间 · ' + (g.net.name || '网页端');
      return '单机 / 网页端';
    }
    conclusion() {
      return ({
        web: '网页端免安装；上面几种客户端只作对照。',
        java: 'Java 原版能连；网页入口只是管理面板，Java 要自己启动。',
        comet: '彗星能连，但它是 Java 客户端，不是网页端。',
        lunar: 'Lunar / Badlion 能连；版本要和服务端对齐。',
        bedrock: '基岩要走 Geyser；网页端不直接转基岩协议。',
      })[this.profile] || '按上面的方式连接；版本和服务端对齐。';
    }
    pages() {
      const cur = this.profileName();
      const mark = (k, t) => t + (this.profile === k ? '（当前）' : '');
      const javaMark = (this.profile === 'java' || this.profile === 'comet') ? '（当前）' : '';
      return [
        [
          ['当前连接：' + this.current(), '#FFFF80'],
          ['我的客户端：' + cur + '（点这里切换）', '#FFFF55'],
          ['网页端（本页）', '#55FF55'],
          ['免安装，手机 / 平板 / 电脑浏览器直接玩；皮肤、Tab、数据包开发器都在这里。'],
          ['连 Java 服：地址填服务器 IP，端口留空；面板服先填一次 IP:端口。'],
          ['Java 版（原版 / Fabric / Forge）', '#55FF55'],
          ['Paper 26.2 / 26.3 可直接进；老客户端要服主装 ViaVersion。'],
          ['OpusBridge 1.6.0 负责网页端进 Java 服，Java 客户端本身不用装。'],
          ['基岩版', '#55FF55'],
          ['需要服务端 Geyser + Floodgate；网页端不直接转基岩协议。'],
        ],
        [
          [mark('comet', '彗星客户端 Comet Client'), '#55FF55'],
          ['Fabric 1.20.1–1.20.4 的客户端模组包，不是服务端。'],
          ['用法：Java 启动器选 Fabric 1.20.x，装 Comet，连同一个 Java 服。'],
          ['建议关掉自带 HUD / 按键显示 / 计分板，避免和服务器 Tab 重叠。'],
          ['', ''],
          [mark('lunar', 'Lunar / Badlion / Feather'), '#55FF55'],
          ['同样走 Java 版；1.20.x 最稳，26.x 要等客户端更新。'],
          ['进服黑屏或被踢时，先用原版客户端排除服务端问题。'],
          ['', ''],
          [mark('java', 'PCL2 / HMCL / 官方启动器'), '#55FF55'],
          ['只是启动器；Java 17 / 21 按服务端版本选。'],
          ['你选的是：' + cur, '#FFFF55'],
          ['结论：' + this.conclusion(), '#FFFF55'],
        ],
        [
          ['各端功能对照', '#55FF55'],
          ['网页端全功能：数据包开发器、连锁挖掘、矿透视、自定义附魔 / 伤害类型、云存档 / 签到。' + mark('web', ''), '#D0D0D0'],
          ['Java / 彗星：皮肤、Tab、计分板、世界边界、双箱子；具体看服务端插件。' + javaMark, '#D0D0D0'],
          ['Lunar / Badlion：Java 客户端，功能同上，HUD 可能和服务器显示重叠。' + mark('lunar', ''), '#D0D0D0'],
          ['基岩：需要 Geyser；部分 Java 插件功能不可用。' + mark('bedrock', ''), '#D0D0D0'],
          ['', ''],
          ['仅网页端可用' + (this.profile === 'web' ? '（你现在可用）' : '（当前档案用不了）'), '#55FF55'],
          ['开发者调试、模组开关、客户端兼容面板、数据包开发器。'],
          ['', ''],
          ['进服前检查', '#55FF55'],
          ['1. 服务器地址和端口；2. Java 版本；3. 客户端模组是否冲突。'],
        ],
      ];
    }
    layout() {
      const u = this.game.ui, nar = u.w < 320;
      this.detectBtn = null;
      if (nar) {
        const hw = Math.floor((u.w - 12) / 2), x2 = 8 + hw;
        this.widgets = [
          { x: 4, y: u.h - 52, w: hw, h: 18, label: '< 上一页', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
          { x: x2, y: u.h - 52, w: hw, h: 18, label: '下一页 >', enabled: this.page < 2, onClick: () => { this.page++; this.layout(); } },
          { x: 4, y: u.h - 28, w: u.w - 8, h: 18, label: '返回', onClick: () => this.back() },
        ];
        return;
      }
      this.widgets = [
        { x: 18, y: u.h - 28, w: 62, h: 18, label: '< 上一页', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: 84, y: u.h - 28, w: 62, h: 18, label: '下一页 >', enabled: this.page < 2, onClick: () => { this.page++; this.layout(); } },
        { x: u.w - 78, y: u.h - 28, w: 62, h: 18, label: '返回', onClick: () => this.back() },
      ];
      if (u.w >= 360) {
        this.detectBtn = { x: Math.min(u.w - 150, 246), y: u.h - 28, w: 64, h: 18, label: '检测本机', onClick: () => { Sound.click(); this.game.ui.open(new ClientCheckScreen(this.game, this)); } };
        this.widgets.push(this.detectBtn);
      }
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, pages = this.pages(), nar = u.w < 320;
      c.fillStyle = 'rgba(8, 14, 22, 0.42)'; c.fillRect(6, 22, u.w - 12, u.h - (nar ? 80 : 56));
      if (this.page === 0) {
        c.fillStyle = 'rgba(255, 255, 85, 0.09)'; c.fillRect(8, 37, u.w - 16, 15);
        c.fillStyle = '#FFFF55'; c.fillRect(8, 37, 2, 15);
      }
      const lines = pages[this.page] || [];
      for (let i = 0; i < lines.length; i++) {
        const text = lines[i][0];
        if (!text) continue;
        Font.draw(c, fitText(text, u.w - 24), 12, 30 + i * 14, lines[i][1] || '#D0D0D0', false);
      }
      if (nar) {
        const pn = `${this.page + 1}/${pages.length}`;
        Font.draw(c, pn, u.w - 4 - Font.width(pn), 13, '#A0A0A0');
      } else Font.center(c, `第 ${this.page + 1} / ${pages.length} 页`, u.w / 2, u.h - 23, '#A0A0A0');
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (this.page === 0 && button === 0 && my >= 36 && my < 57 && mx >= 8 && mx < ui.w - 8) {
        this.cycleProfile(); return true;
      }
      return false;
    }
  }

  // 本机检测：只报当前网页端真实环境；外部 Java / 基岩客户端不在这个页面的可见范围
  class ClientCheckScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '本机检测');
      this.parent = parent; this.titleY = 10;
      this.pauses = game.state === 'play';
      this.lines = this.detectLines();
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
    browserName() {
      const ua = navigator.userAgent || '';
      const name = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : '未知浏览器';
      const m = ua.match(/(?:Edg|OPR|Chrome|Firefox|Version)\/([\d.]+)/);
      return name + (m ? ' ' + m[1].split('.')[0] : '');
    }
    platformName() {
      const ua = navigator.userAgent || '';
      if (/Android/i.test(ua)) return 'Android';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
      if (/Windows/i.test(ua)) return 'Windows';
      if (/Mac OS X/i.test(ua)) return 'macOS';
      if (/Linux/i.test(ua)) return 'Linux';
      return '未知平台';
    }
    glInfo() {
      try {
        const gl = this.game.renderer && this.game.renderer.gl;
        if (!gl) return { ver: '不可用', renderer: '不可用' };
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        const r = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        return { ver: String(gl.getParameter(gl.VERSION) || 'WebGL'), renderer: String(r || '未知') };
      } catch (e) { return { ver: '读取失败', renderer: '读取失败' }; }
    }
    detectLines() {
      const g = this.game, u = g.ui, gl = this.glInfo();
      const touch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
      const packs = (typeof DataPacks !== 'undefined' && DataPacks.packs) || [];
      const on = packs.filter((p) => p && p.on).length;
      let net = '单机 / 网页端';
      if (g.p2pHost) net = '本地联机 · 房主';
      else if (g.p2pGuest) net = '本地联机 · 房客';
      else if (g.net && g.net.room) net = '服务器房间 · ' + (g.net.name || '网页端');
      const profile = CLIENT_PROFILE_NAMES[g.settings.clientProfile] || '网页端';
      return [
        ['只检测当前这个网页客户端；外部 Java / 基岩客户端不会被网页自动识别。', '#FFFF80'],
        ['平台：' + this.platformName() + ' · 浏览器：' + this.browserName()],
        ['屏幕：' + screen.width + '×' + screen.height + ' · 界面 ' + u.w + '×' + u.h + ' · 缩放 ' + u.scale + '×'],
        ['触屏：' + (touch ? '有' : '没有') + ' · 像素比：' + (window.devicePixelRatio || 1)],
        ['WebGL：' + gl.ver],
        ['渲染器：' + gl.renderer],
        ['网络：' + net + ' · WebSocket：' + (typeof WebSocket !== 'undefined' ? '可用' : '不可用')],
        ['页面：' + location.protocol.replace(':', '') + ' · 数据包：' + packs.length + ' 个，启用 ' + on + ' 个'],
        ['Java 服：服务端装 OpusBridge 1.6.0 后网页端可直接进；Java 客户端本身不用装。'],
        ['当前档案：' + profile + ' · 网页端功能完整；外部客户端按其类型使用。', '#55FF55'],
      ];
    }
    layout() {
      const u = this.game.ui;
      this.widgets = [
        { x: 18, y: u.h - 28, w: 70, h: 18, label: '重新检测', onClick: () => { this.lines = this.detectLines(); this.layout(); } },
        { x: u.w - 78, y: u.h - 28, w: 62, h: 18, label: '返回', onClick: () => this.back() },
      ];
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui;
      c.fillStyle = 'rgba(8, 14, 22, 0.46)'; c.fillRect(6, 22, u.w - 12, u.h - 56);
      for (let i = 0; i < this.lines.length; i++) {
        const line = this.lines[i];
        Font.draw(c, fitText(line[0], u.w - 24), 12, 30 + i * 14, line[1] || '#D0D0D0', false);
      }
    }
  }

  // 独立「模组」界面：不依赖管理员账号，只要不在联机房间里就能用。
  // 它和开发者调试分开，专门放三个内置模组的开关和范围，适合在静态站上自己测试。
  class ModsScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '模组管理', 'mods'); this.titleY = 12; this.pauses = game.state === 'play'; }
    solo() { const g = this.game; return !(g.net || g.p2pHost || g.p2pGuest); }
    options() {
      const g = this.game, s = g.settings, solo = this.solo(), onoff = (v) => v ? '开' : '关';
      const nar = g.ui.w < 320;
      const tip = (text) => solo ? text : ['联机房间里模组由房主控制', '请房主在 暂停 → 房间 → 模组权限 里打开'];
      return [
        { label: () => '连锁挖掘：' + onoff(g.modUse('chain')), onClick: () => g.modSet('chain', !g.modUse('chain')), wide: true, enabled: solo,
          tip: tip(['挖矿石或原木时，把附近相连的同类方块一起挖掉', '模式、范围、上限在下面几行调整']) },
        { label: () => '连锁模式：' + g.modChainModeName(), onClick: () => { s.modChainMode = (clamp(Math.round(Number(s.modChainMode) || 0), 0, 3) + 1) % 4; g.saveSettings(); }, wide: true, enabled: solo,
          tip: tip(['矿石与原木：只连锁矿物和原木', '同族：深板岩矿、去皮木头、各色羊毛陶瓦算同一族', '同标签：原版方块标签 + 数据包 tags/block', '全部相连：碰到什么挖什么，清场地用']) },
        { label: () => '矿透视：' + onoff(g.modUse('ore')), onClick: () => g.modSet('ore', !g.modUse('ore')), wide: true, enabled: solo,
          tip: tip(['附近已加载区块里的矿石会隔墙显示彩色轮廓', '不改变方块本身，也不会自动挖矿']) },
        { label: () => '竖直半砖：' + onoff(g.modUse('vslab')), onClick: () => g.modSet('vslab', !g.modUse('vslab')), wide: true, enabled: solo,
          tip: tip(['用任意台阶在合成栏可做成「台阶（竖）」，像普通方块一样放在地面或墙上', '同种竖半砖点一下会拼成完整方块；支持含水，每块可拆回 1 个竖直半砖']) },
        { label: nar ? '地图模组设置…' : '地图模组（小地图 + 世界地图 + 种子地图）…', onClick: () => g.ui.open(new DevMinimapScreen(g, this)), wide: true, gold: true,
          tip: ['小地图：位置（四角/任意 XY）、大小、缩放、透明度、生物显示方式与图标大小、路标、方位、箭头、边框', '世界地图（Xaero 风格，已探索地形）：入口与设置（明暗 / 路标 / 生物 / 坐标）', '种子地图（按种子看群系 / 3D 实景）：入口与自动 3D'] },
        { label: () => (nar ? '世界地图 [' : '世界地图（已探索地形 · Xaero 风格）[') + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedmap')) : 'F7') + ']…', onClick: () => { if (typeof openWorldMap === 'function') openWorldMap(g, this); else g.ui.open(new WorldMapScreen(g, this)); }, wide: true,
          tip: ['世界地图：自动记录你去过的地形（按存档、按维度保存），拖动缩放、玩家箭头、生物图标、路标点、洞穴模式、右键菜单、导出 PNG', '和上面小地图设置同属「地图模组」，游戏里按 ' + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedmap')) : 'F7') + ' 也能打开'] },
        { label: () => (nar ? '种子地图 [' : '种子地图（按种子看群系 / 3D 实景）[') + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedview')) : 'O') + ']…', onClick: () => { if (typeof openSeedMap === 'function') openSeedMap(g, this); else g.ui.open(new SeedMapScreen(g, this)); }, wide: true,
          tip: ['种子地图：按种子直接生成 2D 群系图 ⇄ 3D 实景、定位结构、跳转坐标', '和按探索记录的世界地图不是同一个；游戏里按 ' + (typeof keyOf === 'function' ? keyLabel(keyOf(g, 'seedview')) : 'O') + ' 也能打开'] },
        { label: () => '苹果皮（食物信息）：' + onoff(s.modAppleSkin !== false), onClick: () => { s.modAppleSkin = s.modAppleSkin === false; g.saveSettings(); }, wide: true,
          tip: ['饥饿条上叠加金色饱和度；食物提示里显示饥饿值、饱和度和效果概率', '纯客户端显示，不改存档'] },
        { slider: true, wide: true, enabled: solo, value: (clamp(Number(s.modChainR) || 4, 1, 8) - 1) / 7,
          label: () => '连锁范围：' + clamp(Math.round(Number(s.modChainR) || 4), 1, 8) + ' 格',
          onChange: (v) => { s.modChainR = Math.round(1 + v * 7); g.saveSettings(); },
          tip: ['以挖掉的方块为中心，最多向外找这么多格；范围越大越耗性能'] },
        { slider: true, wide: true, enabled: solo, value: (clamp(chainCap(s), 8, 512) - 8) / 504,
          label: () => '连锁上限：' + chainCap(s) + ' 个',
          onChange: (v) => { s.modChainMax = Math.round((8 + v * 504) / 8) * 8; g.saveSettings(); },
          tip: ['一次最多带掉多少个方块；手机上建议 32～64，电脑 64～128'] },
        { label: () => '潜行时不连锁：' + onoff(s.modChainSneak !== false), onClick: () => { s.modChainSneak = s.modChainSneak === false; g.saveSettings(); }, wide: true, enabled: solo,
          tip: ['开启后按住潜行挖一格只掉这一格', '关闭后潜行也照样连锁'] },
        { slider: true, wide: true, enabled: solo, value: (clamp(Number(s.modOreR) || 4, 2, 8) - 2) / 6,
          label: () => '矿透范围：' + clamp(Math.round(Number(s.modOreR) || 4), 2, 8) + ' 个区块',
          onChange: (v) => { s.modOreR = Math.round(2 + v * 6); g.saveSettings(); g._oreCache = null; },
          tip: ['范围越大扫描越慢；手机上建议 3~4 个区块'] },
        { label: '恢复默认', onClick: () => {
          s.modChain = false; s.modOre = false; s.modVSlab = false; s.modChainR = 4; s.modOreR = 4; s.modAppleSkin = true;
          s.modChainMode = 0; s.modChainMax = 0; s.modChainSneak = true;
          g.saveSettings(); g._oreCache = null; this.layout();
          g.ui.message('模组已恢复默认：连锁挖掘/矿透视/竖直半砖关闭，苹果皮开启', '#FFFF55');
        }, wide: true, enabled: solo, tip: ['只恢复模组设置，不影响开发者调试里的其他选项'] },
      ];
    }
    drawExtra(ui) {
      ui.listBackground(this.top, this.bottom);
      const c = ui.ctx, w = ui.w, solo = this.solo(), nar = w < 320;
      const sub = nar ? (solo ? '含地图模组 · 设置保存在本机' : '含地图模组 · 由房主控制')
        : (solo ? '含地图模组（小地图 + 世界地图 + 种子地图）· 设置只保存在本机' : '含地图模组（小地图 + 世界地图 + 种子地图）· 连锁/矿透/竖半砖由房主控制');
      Font.center(c, fitText(sub, w - 8), w / 2, 23, solo ? '#80FF80' : '#FFAA00');
      const badge = '高级', bw = Font.width(badge) + 10;
      c.fillStyle = 'rgba(246,205,80,0.16)'; c.fillRect(w - bw - 8, 7, bw, 14);
      Font.center(c, badge, w - bw / 2 - 8, 9, '#FFE27A');
    }
    back() { this.game.saveSettings(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }

  // 房主：逐个房客开关模组。P2P 房间走 modperm 消息；服务器房间走隐藏的房间聊天广播。
  class ModPermScreen extends MenuScreen {
    constructor(game, parent, roomScreen) { super(game, '模组权限'); this.parent = parent; this.room = roomScreen || null; this.pauses = false; this.titleY = 10; this.page = 0; this.note = ''; }
    get H() { return this.game.p2pHost; }
    get players() {
      if (this.H) return [...this.H.peers.values()].filter((p) => p.joined).map((p) => p.name);
      const I = this.room && this.room.info, R = this.game.net && this.game.net.room;
      const all = (I && I.players) || (R && R.players) || [], owner = (I && I.owner) || (R && R.owner) || '';
      return all.filter((n) => String(n).toLowerCase() !== String(owner).toLowerCase());
    }
    perm(name) {
      if (this.H) return modPermNormalize(this.H.modPerm(name));
      const p = this.game.netModPerms && this.game.netModPerms[String(name).toLowerCase()];
      return modPermNormalize(p);
    }
    set(name, key) {
      const cur = this.perm(name);
      if (this.H) this.H.setModPerm(name, key, !cur[key]);
      else sendNetModPerm(this.game, name, key, !cur[key]);
      this.layout();
    }
    rows() {
      const u = this.game.ui;
      if (u.w < 320) return Math.max(1, Math.floor((u.h - 38 - 100) / 38));
      return Math.max(1, Math.floor((u.h - 38 - 78) / 24));
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, ps = this.players, n = this.rows(), pages = Math.max(1, Math.ceil(ps.length / n)), nar = u.w < 320;
      this.page = clamp(this.page, 0, pages - 1);
      this.widgets = [];
      if (nar) {
        const W = u.w - 8, bw = Math.floor((W - 4) / 3), gap = 2, bx = (k) => 4 + k * (bw + gap);
        ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
          const y = 38 + i * 38, p = this.perm(name);
          this.widgets.push(
            { x: bx(0), y: y + 19, w: bw, h: 16, label: () => '连锁：' + (p.chain ? '开' : '关'), onClick: () => this.set(name, 'chain') },
            { x: bx(1), y: y + 19, w: bw, h: 16, label: () => '矿透：' + (p.ore ? '开' : '关'), onClick: () => this.set(name, 'ore') },
            { x: bx(2), y: y + 19, w: bw, h: 16, label: () => '竖砖：' + (p.vslab ? '开' : '关'), onClick: () => this.set(name, 'vslab') },
          );
        });
        if (pages > 1) this.widgets.push(
          { x: u.w - 52, y: 8, w: 22, h: 14, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
          { x: u.w - 26, y: 8, w: 22, h: 14, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
        );
        const hw = Math.floor((W - 4) / 2);
        this.widgets.push(
          { x: 4, y: u.h - 52, w: hw, h: 20, label: '全部允许', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (!p.chain) this.set(name, 'chain'); if (!p.ore) this.set(name, 'ore'); if (!p.vslab) this.set(name, 'vslab'); } this.note = '已允许所有人的连锁、矿透和竖半砖'; this.layout(); } },
          { x: 8 + hw, y: u.h - 52, w: hw, h: 20, label: '全部禁止', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (p.chain) this.set(name, 'chain'); if (p.ore) this.set(name, 'ore'); if (p.vslab) this.set(name, 'vslab'); } this.note = '已禁止所有人的连锁、矿透和竖半砖'; this.layout(); } },
          { x: 4, y: u.h - 28, w: W, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) },
        );
        return;
      }
      ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
        const y = 38 + i * 24, p = this.perm(name), w = 50, gap = 3;
        this.widgets.push(
          { x: cx + 6, y, w, h: 18, label: () => '连锁：' + (p.chain ? '开' : '关'), onClick: () => this.set(name, 'chain') },
          { x: cx + 6 + (w + gap), y, w, h: 18, label: () => '矿透：' + (p.ore ? '开' : '关'), onClick: () => this.set(name, 'ore') },
          { x: cx + 6 + (w + gap) * 2, y, w, h: 18, label: () => '竖砖：' + (p.vslab ? '开' : '关'), onClick: () => this.set(name, 'vslab') },
        );
      });
      if (pages > 1) this.widgets.push(
        { x: cx + 6, y: 22, w: 26, h: 14, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: cx + 38, y: 22, w: 26, h: 14, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
      );
      this.widgets.push(
        { x: cx - 155, y: u.h - 52, w: 150, h: 20, label: '全部允许', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (!p.chain) this.set(name, 'chain'); if (!p.ore) this.set(name, 'ore'); if (!p.vslab) this.set(name, 'vslab'); } this.note = '已允许所有人的连锁、矿透和竖半砖'; this.layout(); } },
        { x: cx + 5, y: u.h - 52, w: 150, h: 20, label: '全部禁止', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (p.chain) this.set(name, 'chain'); if (p.ore) this.set(name, 'ore'); if (p.vslab) this.set(name, 'vslab'); } this.note = '已禁止所有人的连锁、矿透和竖半砖'; this.layout(); } },
        { x: cx - 100, y: u.h - 28, w: 200, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) },
      );
    }
    drawExtra(ui) {
      const c = ui.ctx, cx = ui.w / 2, ps = this.players, n = this.rows(), nar = ui.w < 320, pages = Math.max(1, Math.ceil(ps.length / n));
      if (nar) {
        const W = ui.w - 8;
        Font.draw(c, fitText('房主逐人控制：' + (this.H ? '本地联机房间' : '服务器房间'), ui.w - 64), 4, 25, '#FFFF55');
        Font.draw(c, `第 ${this.page + 1}/${pages} 页`, ui.w - 4 - Font.width(`第 ${this.page + 1}/${pages} 页`), 25, '#A0A0A0');
        if (!ps.length) Font.center(c, fitText('现在还没有房客；有人进来后会出现在这里', ui.w - 8), cx, 60, '#A0A0A0');
        ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
          const y = 38 + i * 38;
          c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(4, y, W, 36);
          Font.draw(c, fitText(name, W - 8), 8, y + 5, '#FFFFFF');
        });
        if (this.note) Font.center(c, fitText(this.note, ui.w - 8), cx, ui.h - 66, '#80FF80');
        else {
          Font.center(c, '关闭后房客的模组按钮立即失效', cx, ui.h - 86, '#909090');
          Font.center(c, '房主开关在 选项 → 开发者调试', cx, ui.h - 74, '#909090');
        }
        return;
      }
      Font.draw(c, '房主逐人控制：', cx - 155, 25, '#FFFF55');
      Font.draw(c, this.H ? '本地联机房间' : '服务器房间', cx - 72, 25, '#A0A0A0');
      if (!ps.length) Font.center(c, '现在还没有房客；有人进来后会出现在这里', cx, 60, '#A0A0A0');
      ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
        const y = 38 + i * 24;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(cx - 155, y, 320, 18);
        Font.draw(c, fitText(name, 140), cx - 151, y + 5, '#FFFFFF');
      });
      if (pages > 1) Font.draw(c, `第 ${this.page + 1}/${pages} 页`, cx + 70, 26, '#A0A0A0');
      if (this.note) Font.center(c, fitText(this.note, 330), cx, ui.h - 68, '#80FF80');
      else Font.center(c, fitText('关闭后，房客的模组按钮会立即失效；房主自己的开关在 选项 → 开发者调试 里', 330), cx, ui.h - 68, '#909090');
    }
    onEsc() { this.game.ui.open(this.parent); }
  }

  // 选项菜单：保留原来的“聊天设置…”，另加一个“开发者调试…”入口；不再覆盖聊天设置
  const optLayout = OptionsScreen.prototype.layout;
  OptionsScreen.prototype.layout = function () {
    optLayout.call(this);
    // 只有管理员账号能看到开发者调试入口；普通玩家原样保留所有选项
    if (!DeveloperScreen.allowed()) return;
    const g = this.game, u = g.ui, cx = u.w / 2;
    // 按钮不和别的格子抢位置：把底部的“完成”收成半宽放到左边，右边这一格给开发者调试
    const done = this.widgets.find((w) => w.label === '完成' || (w.label && typeof w.label === 'function' && w.label() === '完成'));
    const y = done ? done.y : u.h - 27;
    if (done) { done.x = cx - 155; done.w = 150; }
    this.widgets.push({ x: cx + 5, y, w: 150, h: done ? done.h : 20, label: '开发者调试…',
      tip: ['移动速度、飞行、穿墙、改名，还有世界规则 / 维度切换 / 召唤生物 / 命令台', '与“聊天设置…”并列，不会互相替换'],
      onClick: () => g.ui.open(new DeveloperScreen(g, this)) });
  };

  // P2P 房主：在“联机房间”界面加一个模组权限入口
  const lrLayout = LocalRoomStatusScreen.prototype.layout;
  LocalRoomStatusScreen.prototype.layout = function () {
    lrLayout.call(this);
    const u = this.game.ui, cx = u.w / 2, H = this.H;
    if (!H) return;
    const compact = u.h < 220, n = 5, gap = 3;
    const bw = Math.min(compact ? 56 : 64, Math.floor((u.w - 16 - gap * (n - 1)) / n));
    const x0 = Math.floor(cx - (bw * n + gap * (n - 1)) / 2);
    // 把原来的四个按钮改成五个：复制邀请 / 邀请码 / 模组 / 设置 / 关闭
    const row = this.widgets.filter((w) => w.y === (compact ? 22 : 30) && w.h === 18);
    row.slice(0, 4).forEach((w, i) => { w.x = x0 + i * (bw + gap); w.w = bw; });
    const settings = row[2], close = row[3];
    if (settings && close) {
      settings.x = x0 + 3 * (bw + gap); settings.w = bw; settings.label = '设置';
      close.x = x0 + 4 * (bw + gap); close.w = bw; close.label = '关闭';
      this.widgets.push({ x: x0 + 2 * (bw + gap), y: compact ? 22 : 30, w: bw, h: 18, label: '模组', tip: ['逐个房客开关连锁挖掘和矿透视'], onClick: () => this.game.ui.open(new ModPermScreen(this.game, this, null)) });
    }
  };

  // ===========================================================================
  // 开发者扩展：世界规则 / 世界与维度 / 生物与实体 / 方块与地形 / 玩家与物品 / 命令台
  // 全部是本机管理员可用的真实操作，不做只读说明。
  // ===========================================================================
  const ruleGet = (g, k) => (g.rule ? g.rule(k) : (g.gameRules && g.gameRules[k] !== undefined ? g.gameRules[k] : undefined));
  const ruleSet = (g, k, v) => {
    (g.gameRules || (g.gameRules = {}))[k] = v;
    if (g.worldMeta) g.worldMeta.gameRules = Object.assign({}, g.gameRules);
  };
  const DEV_RULES = [
    ['keep_inventory', '死亡不掉落'], ['spawn_mobs', '生物生成'], ['spawn_monsters', '怪物生成'],
    ['natural_health_regeneration', '自然回血'], ['fall_damage', '摔落伤害'], ['fire_damage', '火焰伤害'],
    ['drowning_damage', '溺水伤害'], ['freeze_damage', '冰冻伤害'], ['tnt_explodes', 'TNT 爆炸'],
    ['mob_griefing', '生物破坏方块'], ['block_drops', '方块掉落'], ['mob_drops', '生物掉落'],
    ['show_death_messages', '死亡消息'], ['immediate_respawn', '立即重生'], ['pvp', '玩家互相伤害'],
    ['send_command_feedback', '命令反馈'], ['advance_time', '时间流动'], ['advance_weather', '天气变化'],
  ];
  // 二级页基类：列表超出一屏时补一对上下箭头（手机没有滚轮，电脑也不一定想滚）
  class DevListScreen extends OptionsListScreen {
    place() {
      super.place();
      this.addScrollArrows();
    }
  }

  // 世界规则：直接改 gameRules，和 /gamerule 完全等价
  class DevRulesScreen extends DevListScreen {
    constructor(game, parent) { super(game, parent, '世界规则', 'devrules'); this.titleY = 12; }
    options() {
      const g = this.game;
      const out = DEV_RULES.map(([k, cn]) => ({
        label: () => cn + '：' + (ruleGet(g, k) ? '开' : '关'),
        onClick: () => { const v = !ruleGet(g, k); ruleSet(g, k, v); g.ui.message('游戏规则 ' + cn + '：' + (v ? '开' : '关'), '#55FF55'); },
        tip: ['等同于 /gamerule ' + k + ' ' + (ruleGet(g, k) ? 'false' : 'true')],
      }));
      out.push({ slider: true, wide: true, value: clamp(Number(ruleGet(g, 'random_tick_speed')) || 0, 0, 30) / 30, label: () => '随机刻速度：' + (ruleGet(g, 'random_tick_speed') | 0), onChange: (v) => ruleSet(g, 'random_tick_speed', Math.round(v * 30)), tip: ['作物生长、树叶腐烂、火焰蔓延的速度；原版是 3，0 等于全部停住'] });
      out.push({ slider: true, wide: true, value: clamp(Number(ruleGet(g, 'max_entity_cramming')) || 0, 0, 64) / 64, label: () => '实体堆积上限：' + (ruleGet(g, 'max_entity_cramming') | 0), onChange: (v) => ruleSet(g, 'max_entity_cramming', Math.round(v * 64)), tip: ['一个方块里超过这个数量会互相挤伤；原版 24，0 表示不限制'] });
      out.push({ label: '全部规则恢复默认', wide: true, onClick: () => { g.gameRules = {}; if (g.worldMeta) g.worldMeta.gameRules = {}; g.ui.message('游戏规则已全部恢复默认', '#FFFF55'); }, tip: ['回到原版默认值；已经改过的规则会一起清掉'] });
      return out;
    }
    drawExtra(ui) { OptionsListScreen.prototype.drawExtra.call(this, ui); Font.center(ui.ctx, '和 /gamerule 等价，改完立即生效', ui.w / 2, 21, '#FFFF80'); }
  }

  // 世界与维度：切维度、时间、可视化辅助、保存与出生点
  class DevWorldScreen extends DevListScreen {
    constructor(game, parent) { super(game, parent, '世界与维度', 'devworld'); this.titleY = 12; }
    options() {
      const g = this.game, s = g.settings, onoff = (v) => v ? '开' : '关';
      // 找一个“脚下是实地、头顶两格空”的落点：surfaceY 在下界会顶到基岩顶棚，不能直接用
      const safeSpot = (w, x, z, lo, hi) => {
        for (let r = 0; r <= 12; r++) {
          for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            let sy; try { sy = w.surfaceY(x + dx, z + dz); } catch (e) { continue; }
            if (sy === undefined || sy === null || sy < lo || sy > hi) continue;
            if (w.getBlock(x + dx, sy, z + dz) === 0) continue;
            if (w.getBlock(x + dx, sy + 1, z + dz) !== 0 || w.getBlock(x + dx, sy + 2, z + dz) !== 0) continue;
            return [x + dx, sy + 1, z + dz];
          }
        }
        return null;
      };
      const goDim = (d) => {
        const wm = g.worldMeta; if (!wm) return;
        if (g.dim === d) { g.ui.message('已经在这个维度里了', '#FFAA00'); return; }
        const p = g.player, x = Math.floor(p.pos[0]), y = Math.floor(p.pos[1]), z = Math.floor(p.pos[2]);
        const flatAll = wm.worldType === 'flat_all';
        if (g.dim === 'overworld') g._devOW = [x, y, z]; // 记住离开主世界时的位置，回来还站这儿
        const back = g._devOW || [x, y, z];
        let pos;
        if (d === 'end') { pos = [100.5, flatAll ? 4 : 49, 0.5]; }
        else if (d === 'nether') { pos = [Math.floor(x / 8) + 0.5, 70, Math.floor(z / 8) + 0.5]; }
        else { pos = [back[0] + 0.5, flatAll ? -59 : 80, back[2] + 0.5]; }
        g.ui.close();
        g.changeDimension(d, pos, () => {
          const p2 = g.player, w = g.world, cx = Math.floor(p2.pos[0]), cz = Math.floor(p2.pos[2]);
          if (d === 'end') {
            const by = flatAll ? 3 : 48;
            for (let ax = 98; ax <= 102; ax++) for (let az = -2; az <= 2; az++) {
              w.setBlock(ax, by, az, 28, 0, 0);
              for (let y = by + 1; y <= by + 3; y++) w.setBlock(ax, y, az, 0, 0, 0);
            }
            p2.pos = [100.5, by + 1, 0.5];
          } else {
            // 下界顶棚是 127 层基岩，落地必须压在 32~120 之间；主世界允许到 200
            const tx = d === 'overworld' ? back[0] : cx, tz = d === 'overworld' ? back[2] : cz;
            const hit = safeSpot(w, tx, tz, d === 'nether' ? 32 : 1, d === 'nether' ? 120 : 200);
            p2.pos = hit ? [hit[0] + 0.5, hit[1], hit[2] + 0.5] : [tx + 0.5, pos[1], tz + 0.5];
          }
          p2.prev = [...p2.pos]; p2.vel = [0, 0, 0]; p2.fallDist = 0; p2.fire = 0;
          g.flushMesh();
          g.ui.message('已切换到' + (DIM_CN[d] || d), '#55FF55');
        });
      };
      return [
        { label: '主世界', onClick: () => goDim('overworld'), tip: ['直接换维度，不需要搭传送门'] },
        { label: '下界', onClick: () => goDim('nether'), tip: ['坐标按原版 1:8 换算'] },
        { label: '末地', onClick: () => goDim('end'), tip: ['会一起准备好中央岛的落脚台'] },
        { label: '生存备用位：回出生点', onClick: () => {
            const p = g.player, sp = (g.worldMeta && g.worldMeta.spawn) || p.spawn || [0, 64, 0];
            if (g.dim !== (p.spawnDim || 'overworld')) { g.ui.message('出生点在其他维度，请先切维度', '#FFAA00'); }
            p.pos = [sp[0] + 0.5, sp[1], sp[2] + 0.5]; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0;
            g.ui.message('已回到出生点', '#55FF55');
          }, tip: ['卡在结构里、掉出世界时用'] },
        { slider: true, wide: true, value: (clamp(g.worldTime, 0, 23999)) / 23999, label: () => '时间：' + gameClock(g.worldTime), onChange: (v) => { g.worldTime = Math.round(v * 23999); }, tip: ['拖动直接改世界时间：0 是日出、6000 正午、18000 半夜', '想让它停住，把下面“时间流动”关掉'] },
        { label: () => '时间流动：' + (ruleGet(g, 'advance_time') ? '开' : '关（冻结）'), onClick: () => { ruleSet(g, 'advance_time', !ruleGet(g, 'advance_time')); }, tip: ['冻结后永远是同一个时刻，方便看光影和截图'] },
        { label: () => '区块边界：' + onoff(!!s.devChunkBorders), onClick: () => { s.devChunkBorders = !s.devChunkBorders; g.saveSettings(); }, tip: ['脚下画出 16×16 的区块格子和角上的立柱', '看区块加载、对齐建筑时用'] },
        { label: () => '碰撞箱：' + onoff(!!s.devHitboxes), onClick: () => { s.devHitboxes = !s.devHitboxes; g.saveSettings(); }, tip: ['把附近实体的碰撞箱用线框画出来'] },
        { label: () => '光照不足标记：' + onoff(!!s.devLightMark), onClick: () => { s.devLightMark = !s.devLightMark; g._devLightAt = 0; g.saveSettings(); }, tip: ['把附近会刷怪的地面（光照 7 以下）标红', '铺火把、做刷怪塔时对照用'] },
        { label: '保存世界', wide: true, onClick: () => { try { g.saveWorld(true).then(() => g.ui.message('世界已保存', '#55FF55'), () => g.ui.message('保存失败', '#FF5555')); } catch (e) { g.ui.message('保存失败：' + (e && e.message), '#FF5555'); } }, tip: ['把当前进度写进浏览器存档'] },
        { label: '复制世界种子', wide: true, onClick: () => {
            const seed = String((g.worldMeta && g.worldMeta.seed) || g.world.seed);
            const done = () => g.ui.message('种子已复制：' + seed, '#55FF55');
            if (typeof copyText === 'function') copyText(seed).then((ok) => ok ? done() : g.ui.message('种子：' + seed, '#FFFF55'), () => g.ui.message('种子：' + seed, '#FFFF55'));
            else g.ui.message('种子：' + seed, '#FFFF55');
          }, tip: ['同一种子在其他设备上能生成同一张地图'] },
        { label: '设为出生点', wide: true, onClick: () => {
            const p = g.player, pos = p.pos.map(Math.floor);
            p.spawn = pos; p.bedSpawn = false; p.spawnDim = g.dim;
            if (g.worldMeta && g.dim === 'overworld') g.worldMeta.spawn = pos;
            g.ui.message('出生点已设为 ' + pos.join(' / '), '#55FF55');
          }, tip: ['之后死亡复活就在这个位置'] },
        { label: '重建周围区块网格', wide: true, onClick: () => { const n = g.remeshAll ? g.remeshAll() : 0; g.ui.message(n ? ('已重建 ' + n + ' 个区块') : '没有可重建的区块', '#55FF55'); }, tip: ['改完平滑光照、材质或方块后画面没更新时用'] },
      ];
    }
    drawExtra(ui) { OptionsListScreen.prototype.drawExtra.call(this, ui); Font.center(ui.ctx, '当前维度：' + (DIM_CN[this.game.dim] || this.game.dim), ui.w / 2, 21, '#FFFF80'); }
  }
  const gameClock = (t) => {
    t = ((t % 24000) + 24000) % 24000;
    const h = Math.floor((t / 1000 + 6) % 24), m = Math.floor((t % 1000) * 0.06);
    const cn = t < 1000 ? '日出' : t < 6000 ? '上午' : t < 12000 ? '下午' : t < 13000 ? '日落' : t < 18000 ? '夜晚' : '深夜';
    return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' ' + cn;
  };

  // 生物与实体：92 种生物一键召唤、批量刷怪、清场、统计
  const DEV_MOB_CATS = [['all', '全部'], ['passive', '友好'], ['hostile', '敌对'], ['other', '其他']];
  class DevMobScreen extends DevListScreen {
    constructor(game, parent) { super(game, parent, '生物与实体', 'devmobs'); this.titleY = 12; this.cat = 'all'; this.pick = 'zombie'; }
    list() {
      const out = [];
      for (const k in MOB_TYPES) {
        const t = MOB_TYPES[k];
        const kind = t.hostile ? 'hostile' : t.passive ? 'passive' : 'other';
        if (this.cat !== 'all' && kind !== this.cat) continue;
        out.push(k);
      }
      return out;
    }
    options() {
      const g = this.game, p = g.player;
      const summon = (k, n) => {
        let ok = 0;
        for (let i = 0; i < n; i++) {
          const d = g.lookDir ? g.lookDir() : [0, 0, 1];
          const x = p.pos[0] + d[0] * (2 + i * 0.9) + (Math.random() - 0.5) * 1.2;
          const z = p.pos[2] + d[2] * (2 + i * 0.9) + (Math.random() - 0.5) * 1.2;
          const y = g.world.surfaceY(Math.floor(x), Math.floor(z)) + 1;
          try { const m = createMob(g, k, x, y, z); if (m) { m.persistent = true; g.entities.push(m); ok++; } } catch (e) { }
        }
        const cn = (MOB_TYPES[k] && MOB_TYPES[k].cn) || k;
        g.ui.message(ok ? ('已召唤 ' + ok + ' 只' + cn) : ('召唤失败：' + cn), ok ? '#55FF55' : '#FF5555');
      };
      const out = [
        { label: () => '分类：' + (DEV_MOB_CATS.find((c) => c[0] === this.cat) || DEV_MOB_CATS[0])[1] + '（' + this.list().length + ' 种）', wide: true, onClick: () => { this.cat = DEV_MOB_CATS[(DEV_MOB_CATS.findIndex((c) => c[0] === this.cat) + 1) % DEV_MOB_CATS.length][0]; this.scroll = 0; g.ui.open(this); }, tip: ['点一下换分类：全部 → 友好 → 敌对 → 其他'] },
        { label: () => '连续召唤：' + ((MOB_TYPES[this.pick] && MOB_TYPES[this.pick].cn) || this.pick) + ' ×5', wide: true, onClick: () => summon(this.pick, 5), tip: ['在视线前方一次刷 5 只刚点过的生物，测刷怪塔和战斗时用'] },
        { label: '杀死附近全部非玩家实体', wide: true, onClick: () => {
            const p2 = g.player, R = 48 * 48; let n = 0;
            g.entities = g.entities.filter((e) => {
              if (!e || e === p2 || devIsProtectedBoss(e)) return true;
              const dx = e.pos[0] - p2.pos[0], dz = e.pos[2] - p2.pos[2];
              if (dx * dx + dz * dz > R) return true;
              n++; return false;
            });
            g.ui.message(n ? ('已清除 ' + n + ' 个实体') : '附近 48 格没有其他实体', '#55FF55');
          }, tip: ['怪物、动物、掉落物、箭一起清掉，只留玩家自己', 'Boss（末影龙、凋灵、远古守卫者）保留，不会因误删丢失传送门'] },
        { label: '只清理掉落物', wide: true, onClick: () => {
            const before = g.entities.length;
            g.entities = g.entities.filter((e) => !(e instanceof ItemEntity));
            const n = before - g.entities.length;
            g.ui.message(n ? ('已清理 ' + n + ' 个掉落物') : '附近没有掉落物', '#55FF55');
          }, tip: ['刷怪塔里堆积的掉落物会拖慢帧率，定期清一次'] },
      ];
      for (const k of this.list()) {
        const t = MOB_TYPES[k];
        out.push({
          label: t.cn + '（' + k + '）',
          onClick: () => { this.pick = k; summon(k, 1); },
          tip: ['生命 ' + t.hp + (t.hostile ? ' · 敌对' : t.passive ? ' · 友好' : '') + ' · 点一下在面前刷一只'],
        });
      }
      return out;
    }
    drawExtra(ui) {
      OptionsListScreen.prototype.drawExtra.call(this, ui);
      const g = this.game, c = {};
      for (const e of g.entities) if (e && e.type) c[e.type] = (c[e.type] || 0) + 1;
      const top = Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 4)
        .map(([k, n]) => ((MOB_TYPES[k] && MOB_TYPES[k].cn) || k) + '×' + n).join('  ');
      Font.center(ui.ctx, '实体 ' + g.entities.length + ' 个' + (top ? ' · ' + top : ''), ui.w / 2, 21, '#FFFF80');
    }
  }

  // 方块与地形：快速搭台、挖空、玻璃罩、水池，就地改地形
  class DevTerrainScreen extends DevListScreen {
    constructor(game, parent) { super(game, parent, '方块与地形', 'devterrain'); this.titleY = 12; }
    options() {
      const g = this.game, p = g.player;
      const fill = (x0, y0, z0, x1, y1, z1, id, meta) => {
        const w = g.world; let n = 0;
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++)
          for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
            for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) { w.setBlock(x, y, z, id, meta || 0); n++; }
        g.flushMesh();
        return n;
      };
      const bx = () => Math.floor(p.pos[0]), by = () => Math.floor(p.pos[1]), bz = () => Math.floor(p.pos[2]);
      return [
        { label: '脚下建 9×9 石台', wide: true, onClick: () => { const n = fill(bx() - 4, by() - 1, bz() - 4, bx() + 4, by() - 1, bz() + 4, BID.stone || 1); g.ui.message('已放置 ' + n + ' 个方块', '#55FF55'); }, tip: ['在半空、水上落脚时最省事'] },
        { label: '挖空 16×16×6', wide: true, onClick: () => { const n = fill(bx() - 8, by(), bz() - 8, bx() + 8, by() + 5, bz() + 8, 0); g.ui.message('已挖掉 ' + n + ' 个方块', '#55FF55'); }, tip: ['以玩家为底边中点向上掏空一块，做测试场地'] },
        { label: '罩一层 11×11×5 玻璃', wide: true, onClick: () => {
            const id = BID.glass !== undefined ? BID.glass : 20, x = bx(), y = by(), z = bz(), n = [];
            n.push(fill(x - 5, y + 4, z - 5, x + 5, y + 4, z + 5, id));
            for (let i = -5; i <= 5; i++) { n.push(fill(x + i, y, z - 5, x + i, y + 3, z - 5, id)); n.push(fill(x + i, y, z + 5, x + i, y + 3, z + 5, id)); n.push(fill(x - 5, y, z + i, x - 5, y + 3, z + i, id)); n.push(fill(x + 5, y, z + i, x + 5, y + 3, z + i, id)); }
            g.ui.message('玻璃罩已搭好（' + n.reduce((a, b) => a + b, 0) + ' 个方块）', '#55FF55');
          }, tip: ['防怪、防掉落测试区；进去后把入口补上'] },
        { label: '挖一个 9×9 水池', wide: true, onClick: () => { const water = BID.water !== undefined ? BID.water : 9; fill(bx() - 4, by() - 1, bz() - 4, bx() + 4, by() - 2, bz() + 4, BID.stone || 1); const n = fill(bx() - 4, by() - 1, bz() - 4, bx() + 4, by() - 1, bz() + 4, water); g.ui.message('水池已挖好（' + n + ' 格水）', '#55FF55'); }, tip: ['测游泳、船和水下呼吸'] },
        { label: '搭一根 3×20 石柱', wide: true, onClick: () => { const n = fill(bx() - 1, by(), bz() - 1, bx() + 1, by() + 19, bz() + 1, BID.stone || 1); g.ui.message('石柱已搭好（' + n + ' 个方块）', '#55FF55'); }, tip: ['爬高看地形、测摔落伤害'] },
        { label: '清空玩家周围 5 格方块', wide: true, onClick: () => { const n = fill(bx() - 5, by(), bz() - 5, bx() + 5, by() + 4, bz() + 5, 0); g.ui.message('已清掉 ' + n + ' 个方块', '#55FF55'); }, tip: ['被方块卡住时先清一条空间出来'] },
        { label: () => '光照不足标记：' + (this.game.settings.devLightMark ? '开' : '关'), wide: true, onClick: () => { const s = g.settings; s.devLightMark = !s.devLightMark; g._devLightAt = 0; g.saveSettings(); }, tip: ['和“世界与维度”里的是同一个开关'] },
        { label: () => '区块边界：' + (this.game.settings.devChunkBorders ? '开' : '关'), wide: true, onClick: () => { const s = g.settings; s.devChunkBorders = !s.devChunkBorders; g.saveSettings(); }, tip: ['和“世界与维度”里的是同一个开关'] },
      ];
    }
    drawExtra(ui) { OptionsListScreen.prototype.drawExtra.call(this, ui); Font.center(ui.ctx, '就地改地形 · 只影响当前存档', ui.w / 2, 21, '#FFFF80'); }
  }

  // 玩家与物品：等级、生命、饥饿、装备、药水效果
  const DEV_KITS = {
    diamond: ['diamond_helmet', 'diamond_chestplate', 'diamond_leggings', 'diamond_boots', 'diamond_sword', 'diamond_pickaxe', 'diamond_axe', 'diamond_shovel', 'shield'],
    netherite: ['netherite_helmet', 'netherite_chestplate', 'netherite_leggings', 'netherite_boots', 'netherite_sword', 'netherite_pickaxe', 'netherite_axe', 'netherite_shovel', 'shield'],
  };
  const DEV_EFFECTS = [['night_vision', '夜视 10 分钟', 12000, 0], ['speed', '速度 II 5 分钟', 6000, 1], ['strength', '力量 II 5 分钟', 6000, 1], ['haste', '急迫 II 5 分钟', 6000, 1], ['resistance', '抗性 II 5 分钟', 6000, 1], ['water_breathing', '水下呼吸 10 分钟', 12000, 0], ['regeneration', '生命恢复 II 30 秒', 600, 1]];
  class DevPlayerScreen extends DevListScreen {
    constructor(game, parent) { super(game, parent, '玩家与物品', 'devplayer'); this.titleY = 12; }
    kit(keys, name) {
      const g = this.game, p = g.player;
      let n = 0;
      for (const k of keys) {
        const id = ITEM_KEY[k]; if (id === undefined) continue;
        const it = ITEMS[id];
        const slot = it && it.armor ? 36 + it.armor.slot : -1;
        const st = { id, count: 1, dmg: 0 };
        if (slot >= 0) { p.inv.slots[slot] = st; n++; }
        else { const r = p.inv.add(st); if (r === 0) n++; }
      }
      g.ui.message(n ? ('已装备/放入 ' + n + ' 件' + name) : '放不下这套装备', n ? '#55FF55' : '#FF5555');
    }
    options() {
      const g = this.game, p = g.player;
      const setLevel = (lv) => { p.xp = g.xpTotalFor(clamp(lv, 0, 100)); g.ui.message('等级已设为 ' + g.xpLevel() + ' 级', '#55FF55'); };
      return [
        { slider: true, wide: true, value: clamp(g.xpLevel(), 0, 50) / 50, label: () => '经验等级：' + g.xpLevel() + ' 级', onChange: (v) => setLevel(Math.round(v * 50)), tip: ['拖到哪个位置就是多少级，附魔台直接够用'] },
        { label: '+5 级', onClick: () => setLevel(g.xpLevel() + 5), tip: ['点一下加 5 级经验'] },
        { label: '清空经验', onClick: () => setLevel(0), tip: ['回到 0 级'] },
        { slider: true, wide: true, value: clamp(p.health / (p.maxHealth || 20), 0, 1), label: () => '生命：' + Math.ceil(p.health) + ' / ' + Math.round(p.maxHealth || 20), onChange: (v) => { p.health = Math.max(1, v * (p.maxHealth || 20)); }, tip: ['拖动直接改当前生命值，测伤害和血条显示'] },
        { slider: true, wide: true, value: clamp(p.food / 20, 0, 1), label: () => '饥饿值：' + Math.round(p.food) + ' / 20', onChange: (v) => { p.food = Math.round(v * 20); }, tip: ['0 会开始掉血，20 是满的'] },
        { label: '全套钻石装备', wide: true, onClick: () => this.kit(DEV_KITS.diamond, '钻石装备'), tip: ['头盔、胸甲、护腿、靴子 + 剑镐斧锹 + 盾'] },
        { label: '全套下界合金装备', wide: true, onClick: () => this.kit(DEV_KITS.netherite, '下界合金装备'), tip: ['和钻石套同样九件，材料换成下界合金'] },
        ...DEV_EFFECTS.map(([k, cn, dur, amp]) => ({ label: cn, onClick: () => { if (!p.addEffect) return; p.addEffect(k, amp, dur); g.ui.message('已获得：' + cn, '#55FF55'); }, tip: ['持续时间和等级都写在这条上'] })),
        { label: '清除全部状态效果', wide: true, onClick: () => { if (p.clearEffects) p.clearEffects(); g.ui.message('状态效果已清空', '#55FF55'); }, tip: ['中毒、缓慢之类一起清掉'] },
      ];
    }
    drawExtra(ui) {
      OptionsListScreen.prototype.drawExtra.call(this, ui);
      const g = this.game, p = g.player;
      const eff = p.effects && p.effects.size ? [...p.effects.keys()].length + ' 个效果' : '无效果';
      Font.center(ui.ctx, '模式 ' + ({ survival: '生存', creative: '创造', adventure: '冒险', spectator: '旁观' }[g.mode] || g.mode) + ' · ' + eff, ui.w / 2, 21, '#FFFF80');
    }
  }

  // 命令台：输入任意命令，带常用命令快捷按钮和最近使用记录
  class DevCmdScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '命令台', parent);
      this.titleY = 12; this.note = ''; this.cmd = '';
      this.hist = (game.devCmdHist || []).slice(0, 2);
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, W = Math.min(310, u.w - 24);
      this.fields = {}; this.widgets = [];
      this.addField('cmd', cx - W / 2, 34, W, '命令（可省略开头的 /）', 200);
      this.widgets.push({ x: cx - W / 2, y: 58, w: W, h: 18, gold: true, label: '执行命令', onClick: () => this.run(), tip: ['回车也能执行'] });
      const quick = [
        ['白天', '/time set day'], ['夜晚', '/time set night'], ['晴天', '/weather clear'],
        ['创造', '/gamemode creative'], ['清怪', '/kill @e[type=!player]'], ['64 钻石', '/give @s diamond 64'],
      ];
      const bw = Math.floor((W - 8) / 2), bh = 18;
      quick.forEach((q, i) => this.widgets.push({
        x: cx - W / 2 + (i % 2) * (bw + 8), y: 80 + Math.floor(i / 2) * 21, w: bw, h: bh, label: q[0],
        onClick: () => { this.cmd = q[1]; this.run(); }, tip: [q[1]],
      }));
      // 底部这一组跟着屏幕高度走：电脑（240 高）和手机（844 高）都不会挤在一起
      const backY = u.h - 24 - 18;
      const histY = backY - 8 - 14 * this.hist.length - 12;
      this._histY = histY;
      this.hist.slice(0, 2).forEach((t, i) => this.widgets.push({
        x: 12, y: histY + 10 + i * 14, w: u.w - 24, h: 13, label: '', onClick: () => { this.cmd = t; this.run(); }, tip: [t], raw: t,
      }));
      this.widgets.push({ x: cx - 70, y: backY, w: 140, h: 18, label: '返回', onClick: () => this.back() });
      this.focus('cmd');
    }
    run() {
      const g = this.game, raw = String(this.cmd || '').trim();
      if (!raw) { this.say('先输入一条命令', true); return; }
      const text = raw[0] === '/' ? raw : '/' + raw;
      const was = g.cheats;
      g.cheats = true;
      let ok = false;
      try { ok = cmdExec(g, text); } catch (e) { this.say('执行失败：' + (e && e.message), true); }
      g.cheats = was;
      g.devCmdHist = [text, ...(g.devCmdHist || []).filter((t) => t !== text)].slice(0, 6);
      this.hist = g.devCmdHist.slice(0, 2);
      if (ok !== false) this.say('已执行：' + text);
      this.layout();
    }
    drawExtra(ui) {
      const c = ui.ctx;
      for (const k in this.fields) {
        const r = this.fields[k];
        Font.draw(c, r.label, r.x, r.y - 11, '#A0A0A0');
        ui.nine(this.field === k ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
        if (this.field !== k) Font.draw(c, String(this[k] || ''), r.x + 4, r.y + 6, '#E0E0E0');
      }
      if (this.hist.length) Font.draw(c, '最近用过（点一下再执行）', 12, (this._histY || 148) - 2, '#A0A0A0');
      for (const w of this.widgets) {
        if (!w.raw) continue;
        const hov = ui.hit(w);
        c.fillStyle = hov ? 'rgba(130,130,130,0.55)' : 'rgba(30,30,30,0.45)';
        c.fillRect(w.x, w.y, w.w, w.h);
        Font.draw(c, fitText(w.raw, w.w - 8), w.x + 4, w.y + 4, '#D0D0D0');
      }
      if (this.note) Font.draw(c, fitText(this.note, ui.w - 24), 12, ui.h - 12, this.noteColor);
    }
    submit() { this.run(); }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }

  // ---- 调试可视化覆盖层：区块边界 / 碰撞箱 / 光照不足标记 ----
  Game.prototype.drawDevOverlay = function () {
    const s = this.settings, r = this.renderer, ui = this.ui;
    if (!s.devChunkBorders && !s.devHitboxes && !s.devLightMark) return;
    if (ui.hideHud) return;
    const p = this.player, v = [];
    const pushLine = (arr, a, b, col) => arr.push(a[0], a[1], a[2], col[0], col[1], col[2], col[3], b[0], b[1], b[2], col[0], col[1], col[2], col[3]);
    const L = (a, b, col) => pushLine(v, a, b, col);
    const box = (x, y, z, w, h, d, col, arr = v) => {
      const c = [[x, y, z], [x + w, y, z], [x + w, y, z + d], [x, y, z + d], [x, y + h, z], [x + w, y + h, z], [x + w, y + h, z + d], [x, y + h, z + d]];
      for (let i = 0; i < 4; i++) { pushLine(arr, c[i], c[(i + 1) % 4], col); pushLine(arr, c[i + 4], c[(i + 1) % 4 + 4], col); pushLine(arr, c[i], c[i + 4], col); }
    };
    // 原版 26.3 ChunkBorderRenderer（F3+G）：按玩家所在区块的原版几何与配色绘制，全高度包围、每 2 格细网格、每 16 格主环、玩家所在 16³ 子区块立方体
    const cbRed = [], cbThin = [], cbMajor = [], cbTop = [];
    if (s.devChunkBorders) {
      const bx = Math.floor(p.pos[0] / 16) * 16, bz = Math.floor(p.pos[2] / 16) * 16;
      const TEAL = [0, 155 / 255, 155 / 255, 1], YELLOW = [1, 1, 0, 1], RED = [1, 0, 0, 0.5], MAJOR = [0.25, 0.25, 1, 1];
      const line = (arr, x1, y1, z1, x2, y2, z2, col) => pushLine(arr, [x1, y1, z1], [x2, y2, z2], col);
      const yMax = HEIGHT;
      // 1) 16 格粗红柱（4x4 个区块交点），半透明、线宽 4
      for (let i = -16; i <= 32; i += 16) for (let j = -16; j <= 32; j += 16) line(cbRed, bx + i, 0, bz + j, bx + i, yMax, bz + j, RED);
      // 2) 玩家区块四面：每 2 格一根细竖线，4 的倍数为青色，其余黄色
      for (let i = 2; i < 16; i += 2) {
        const col = i % 4 === 0 ? TEAL : YELLOW;
        line(cbThin, bx + i, 0, bz, bx + i, yMax, bz, col);
        line(cbThin, bx + i, 0, bz + 16, bx + i, yMax, bz + 16, col);
        line(cbThin, bx, 0, bz + i, bx, yMax, bz + i, col);
        line(cbThin, bx + 16, 0, bz + i, bx + 16, yMax, bz + i, col);
      }
      // 3) 全高度每 2 格一圈方形细环，8 的倍数为青色，其余黄色
      for (let y = 0; y <= yMax; y += 2) {
        const col = y % 8 === 0 ? TEAL : YELLOW;
        line(cbThin, bx, y, bz, bx, y, bz + 16, col);
        line(cbThin, bx, y, bz + 16, bx + 16, y, bz + 16, col);
        line(cbThin, bx + 16, y, bz + 16, bx + 16, y, bz, col);
        line(cbThin, bx + 16, y, bz, bx, y, bz, col);
      }
      // 4) 玩家区块四角粗主线（蓝紫白，线宽 4）
      for (const i of [0, 16]) for (const j of [0, 16]) line(cbMajor, bx + i, 0, bz + j, bx + i, yMax, bz + j, MAJOR);
      // 5) 玩家所在 16×16×16 子区块立方体（永远在最上层，线宽 1）
      const sy = Math.floor(p.pos[1] / 16) * 16;
      box(bx, sy, bz, 16, 16, 16, MAJOR, cbTop);
      // 6) 每 16 格高度一圈粗主环（线宽 4）
      for (let y = 0; y <= yMax; y += 16) {
        line(cbMajor, bx, y, bz, bx, y, bz + 16, MAJOR);
        line(cbMajor, bx, y, bz + 16, bx + 16, y, bz + 16, MAJOR);
        line(cbMajor, bx + 16, y, bz + 16, bx + 16, y, bz, MAJOR);
        line(cbMajor, bx + 16, y, bz, bx, y, bz, MAJOR);
      }
    }
    if (s.devHitboxes) {
      // 原版 F3+B：白色碰撞箱、红色眼高带、纯蓝视线箭头（2 格）；第一人称不画自己，第三人称才画自己
      const col = [1, 1, 1, 1], bandCol = [1, 0, 0, 1], eyeCol = [0, 0, 1, 1];
      const eyeVal = (e, h) => { const x = e.eye; return (typeof x === 'function' ? x() : (typeof x === 'number' ? x : h * 0.85)); };
      const eyeLine = (px, py, pz, yaw, pitch) => {
        const y = yaw || 0, pt = pitch || 0, cp = Math.cos(pt);
        const d = [-Math.sin(y) * cp, Math.sin(pt), -Math.cos(y) * cp];
        L([px, py, pz], [px + d[0] * 2, py + d[1] * 2, pz + d[2] * 2], eyeCol);
      };
      const shaft = (e, dx, dz, dist2) => {
        if (!e || e.dead || e.deathTime > 0 || e.invisible) return;
        if (dx * dx + dz * dz > dist2) return;
        const w = (e.w || 0.6) / 2, h = e.h || 1.8, eh = eyeVal(e, h);
        box(e.pos[0] - w, e.pos[1], e.pos[2] - w, w * 2, h, w * 2, col);
        box(e.pos[0] - w, e.pos[1] + eh - 0.01, e.pos[2] - w, w * 2, 0.02, w * 2, bandCol);
        if (e.yaw !== undefined || e.pitch !== undefined) eyeLine(e.pos[0], e.pos[1] + eh, e.pos[2], e.yaw || 0, e.pitch || 0);
      };
      if (this.perspective > 0) {
        const pw = (p.w || 0.6) / 2, ph = p.h || 1.8, peh = eyeVal(p, ph);
        box(p.pos[0] - pw, p.pos[1], p.pos[2] - pw, pw * 2, ph, pw * 2, col);
        box(p.pos[0] - pw, p.pos[1] + peh - 0.01, p.pos[2] - pw, pw * 2, 0.02, pw * 2, bandCol);
        const dir = this.lookDir ? this.lookDir() : [0, 0, -1];
        const ex = p.pos[0], ey = p.pos[1] + peh, ez = p.pos[2];
        L([ex, ey, ez], [ex + dir[0] * 2, ey + dir[1] * 2, ez + dir[2] * 2], eyeCol);
      }
      for (const e of this.entities) shaft(e, e.pos[0] - p.pos[0], e.pos[2] - p.pos[2], 128 * 128);
    }
    if (s.devLightMark) {
      const now = performance.now();
      if (!this._devLightAt || now - this._devLightAt > 1500) {
        this._devLightAt = now;
        const w = this.world, px = Math.floor(p.pos[0]), py = Math.floor(p.pos[1]), pz = Math.floor(p.pos[2]), marks = [];
        const water = BID.water !== undefined ? BID.water : 9;
        // 一层一层扫玩家上下几格，找“脚下是实地、本身是空气、光照 7 以下”的格子，那就是会刷怪的位置
        for (let x = px - 12; x <= px + 12; x++) for (let z = pz - 12; z <= pz + 12; z++) {
          for (let y = py - 2; y <= py + 3; y++) {
            if (y < 1) continue;
            let here, below;
            try { here = w.getBlock(x, y, z); below = w.getBlock(x, y - 1, z); } catch (e) { break; }
            if (here !== 0 || !below || below === water) continue;
            if (Math.max(w.skyAt(x, y, z), w.blockLightAt(x, y, z)) >= 8) continue;
            marks.push([x, y - 1, z]);
          }
        }
        this._devLightCache = marks;
      }
      const col = [1, 0.3, 0.3, 0.9];
      for (const [x, y, z] of this._devLightCache || []) box(x + 0.08, y + 0.02, z + 0.08, 0.84, 0.12, 0.84, col);
    }
    const gl = r.gl;
    // WebGL 的线宽被固定为 1px，原版 F3+G 的线宽 4 用屏幕空间等宽四边形还原（粗红柱、粗蓝紫主柱/主环）
    const thickQuads = (src) => {
      if (!src.length) return [];
      const out = [], cam = r.camPos, f = this.lookDir ? this.lookDir() : [0, 0, -1];
      const fl = Math.hypot(f[0], f[1], f[2]) || 1, fx = f[0] / fl, fy = f[1] / fl, fz = f[2] / fl;
      const H = Math.max(1, r.canvas.height), fov = (this.curFov || s.fov || 70) * Math.PI / 180;
      const pxScale = 2 * Math.tan(fov / 2) / H; // 每像素对应的深度比例（半宽 2px，即 4px 线宽）
      for (let i = 0; i + 13 < src.length; i += 14) {
        let a = [src[i], src[i + 1], src[i + 2]], b = [src[i + 7], src[i + 8], src[i + 9]], col = [src[i + 3], src[i + 4], src[i + 5], src[i + 6]];
        const lx = b[0] - a[0], ly = b[1] - a[1], lz = b[2] - a[2], ll = Math.hypot(lx, ly, lz);
        if (ll < 1e-6) continue;
        let da = (a[0] - cam[0]) * fx + (a[1] - cam[1]) * fy + (a[2] - cam[2]) * fz;
        let db = (b[0] - cam[0]) * fx + (b[1] - cam[1]) * fy + (b[2] - cam[2]) * fz;
        const near = 0.05;
        if (da < near && db < near) continue;
        if (da < near) { const t = (near - da) / (db - da); a = [a[0] + lx * t, a[1] + ly * t, a[2] + lz * t]; da = near; }
        else if (db < near) { const t = (near - db) / (da - db); b = [b[0] - lx * t, b[1] - ly * t, b[2] - lz * t]; db = near; }
        const off = (P, depth, sgn) => {
          const vx = P[0] - cam[0], vy = P[1] - cam[1], vz = P[2] - cam[2];
          // cross(L, V) = 投影到屏幕上与线垂直的方向
          let nx = ly * vz - lz * vy, ny = lz * vx - lx * vz, nz = lx * vy - ly * vx;
          const nl = Math.hypot(nx, ny, nz);
          if (nl < 1e-5) { nx = 1; ny = 0; nz = 0; }
          const half = 2 * pxScale * Math.max(near, depth);
          const inv = half / (nl < 1e-5 ? 1 : nl);
          nx *= inv; ny *= inv; nz *= inv;
          return [P[0] + nx * sgn, P[1] + ny * sgn, P[2] + nz * sgn];
        };
        const a1 = off(a, da, 1), a2 = off(a, da, -1), b1 = off(b, db, 1), b2 = off(b, db, -1);
        const push = (P) => out.push(P[0], P[1], P[2], col[0], col[1], col[2], col[3]);
        push(a1); push(a2); push(b1); push(a1); push(b1); push(b2);
      }
      return out;
    };
    // 原版 Gizmos 线默认参与深度测试，只有玩家所在子区块立方体 alwaysOnTop
    if (cbRed.length || cbThin.length || cbMajor.length || cbTop.length) {
      gl.enable(gl.DEPTH_TEST);
      try {
        const redT = thickQuads(cbRed), majorT = thickQuads(cbMajor);
        if (redT.length) r.drawLines(redT, [1, 1, 1, 1], gl.TRIANGLES);
        if (cbThin.length) { gl.lineWidth(1); r.drawLines(cbThin, [1, 1, 1, 1]); }
        if (majorT.length) r.drawLines(majorT, [1, 1, 1, 1], gl.TRIANGLES);
        if (cbTop.length) { gl.disable(gl.DEPTH_TEST); r.drawLines(cbTop, [1, 1, 1, 1]); }
      } finally { gl.lineWidth(1); gl.enable(gl.DEPTH_TEST); }
    }
    if (!v.length) return;
    gl.disable(gl.DEPTH_TEST);
    try { r.drawLines(v, [1, 1, 1, 1]); } finally { gl.enable(gl.DEPTH_TEST); }
  };
  const _drawModOverlay = Game.prototype.drawModOverlay;
  Game.prototype.drawModOverlay = function (env) {
    _drawModOverlay.call(this, env);
    this.drawDevOverlay();
  };

  window.MODPERM_CHAT = MODPERM_CHAT;
  window.DeveloperScreen = DeveloperScreen;
  window.DevRulesScreen = DevRulesScreen;
  window.DevWorldScreen = DevWorldScreen;
  window.DevMobScreen = DevMobScreen;
  window.DevTerrainScreen = DevTerrainScreen;
  window.DevPlayerScreen = DevPlayerScreen;
  window.DevCmdScreen = DevCmdScreen;
  window.ClientFeaturesScreen = ClientFeaturesScreen;
  window.DevMinimapScreen = DevMinimapScreen;
  window.ClientGuideScreen = ClientGuideScreen;
  window.ClientCheckScreen = ClientCheckScreen;
  window.ModsScreen = ModsScreen;
  window.ModPermScreen = ModPermScreen;
  window.DevNameScreen = DevNameScreen;
  window.DevTpScreen = DevTpScreen;
})();
