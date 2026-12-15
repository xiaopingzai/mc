'use strict';
// ---------------------------------------------------------------------------
// 开发者调试菜单 + 两个内置模组（连锁挖掘 / 矿透视）+ 联机房间的逐人模组权限
// 这些开关只影响本机手感和显示：不写进世界存档，也不会改变服务端的玩法。
// ---------------------------------------------------------------------------
const MODPERM_CHAT = '[MODP]';
const MODPERM_KEYS = ['chain', 'ore'];

function modPermNormalize(p) {
  return { chain: !!(p && p.chain), ore: !!(p && p.ore) };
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

(() => {
  // ---- 模组总开关：单机/房主看本地设置，房客看房主给的权限 ----
  Game.prototype.modUse = function (key) {
    if (this.p2pGuest) return !!(this.guestModPerms && this.guestModPerms[key]);
    if (this.net && this.net.room && !this.net.room.isOwner) {
      const p = this.netModPerms && this.netModPerms[String(this.net.name || '').toLowerCase()];
      return !!(p && p[key]);
    }
    return !!(key === 'chain' ? this.settings.modChain : this.settings.modOre);
  };
  Game.prototype.modSet = function (key, on) {
    if (this.p2pGuest) { this.ui.message('联机房间里模组由房主控制：请房主在 房间 → 模组权限 里打开', '#FFAA00'); return; }
    if (this.net && this.net.room && !this.net.room.isOwner) { this.ui.message('服务器房间里模组由房主控制', '#FFAA00'); return; }
    if (key === 'chain') this.settings.modChain = !!on;
    else this.settings.modOre = !!on;
    this.saveSettings();
    if (on) this.ui.message(key === 'chain' ? '连锁挖掘已开启：挖矿或砍树会带掉附近同类方块' : '矿透视已开启：附近的矿石会隔墙显示轮廓', '#55FF55');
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
      const u = this.game.ui, cx = u.w / 2;
      this.fields = {};
      this.addField('name', cx - 150, 54, 300, '显示名字（最多 16 个字）', 16);
      this.widgets = [
        { x: cx - 100, y: u.h - 52, w: 200, h: 20, gold: true, label: '保存名字', onClick: () => this.submit() },
        { x: cx - 100, y: u.h - 30, w: 200, h: 20, label: '返回', onClick: () => this.back() },
      ];
      this.focus('name');
    }
    drawExtra(ui) { this.drawFields(ui); Font.center(ui.ctx, '只改显示名字：聊天、命令和玩家名牌会跟着变', ui.w / 2, 98, '#A0A0A0'); }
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
      const u = this.game.ui, cx = u.w / 2;
      this.fields = {};
      this.addField('x', cx - 150, 50, 94, 'X', 10);
      this.addField('y', cx - 48, 50, 94, 'Y（世界高度）', 12);
      this.addField('z', cx + 54, 50, 94, 'Z', 10);
      this.widgets = [
        { x: cx - 100, y: u.h - 52, w: 200, h: 20, gold: true, label: '传送', onClick: () => this.go() },
        { x: cx - 100, y: u.h - 30, w: 200, h: 20, label: '返回', onClick: () => this.back() },
      ];
      this.focus('x');
    }
    drawExtra(ui) {
      this.drawFields(ui);
      Font.center(ui.ctx, this.note || 'Y 是世界高度（超平坦从 -60 起）；Y 留空就放到地表', ui.w / 2, 92, this.note ? '#FF8888' : '#A0A0A0');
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

  class DeveloperScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '开发者调试', 'dev'); this.titleY = 12; }
    // 调试菜单只给管理员（账号网的 xpz）打开；普通玩家的选项里不显示入口
    static allowed() { return typeof Account !== 'undefined' && !!Account.isAdmin; }
    options() {
      if (!DeveloperScreen.allowed()) return [];
      const g = this.game, s = g.settings, onoff = (v) => v ? '开' : '关';
      const sl = (label, val, set, tip) => ({ slider: true, wide: true, value: val, label, onChange: (v) => { set(v); g.saveSettings(); }, tip });
      const bt = (label, fn, extra) => ({ label, onClick: () => { fn(); g.saveSettings(); }, ...extra });
      const guest = !!(g.p2pGuest || (g.net && g.net.room && !g.net.room.isOwner));
      const canMod = !guest;
      const modLabel = (key, name) => {
        if (!canMod) {
          const p = g.p2pGuest ? g.guestModPerms : (g.netModPerms && g.netModPerms[String(g.net.name || '').toLowerCase()]);
          return name + '：' + ((p && p[key]) ? '已允许（房主）' : '房主未允许');
        }
        return name + '：' + onoff(key === 'chain' ? s.modChain : s.modOre);
      };
      return [
        bt('客户端功能…', () => g.ui.open(new ClientFeaturesScreen(g, this)), { wide: true, tip: ['全亮、缩放、精简 HUD、按键显示等本地手感和显示开关', '下面还有实时客户端调试信息和调试动作'] }),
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
          const p = g.player, box = 64 * 64;
          let n = 0;
          g.entities = g.entities.filter((e) => {
            if (!e || e === p) return true;
            const t = e.T || (typeof MOB_TYPES !== 'undefined' && MOB_TYPES[e.type]);
            if (!t || !t.hostile) return true;
            const dx = e.pos[0] - p.pos[0], dz = e.pos[2] - p.pos[2];
            if (dx * dx + dz * dz > box) return true;
            n++; return false;
          });
          g.ui.message(n ? ('已清除 ' + n + ' 只怪物') : '附近 64 格没有敌对生物', '#55FF55');
        }, { wide: true, tip: ['只删敌对生物，附近的动物和掉落物都不动'] }),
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
      Font.center(ui.ctx, '仅本机生效 · 不改存档世界', ui.w / 2, 21, '#FFFF80');
    }
    // OptionsListScreen.place() 会在滚动后重建按钮；上下箭头必须在重建之后补回，否则点一次就消失
    place() {
      super.place();
      const u = this.game.ui, cx = u.w / 2;
      this.widgets.push({ x: cx - 135, y: u.h - 27, w: 24, h: 20, label: '↑', onClick: () => { this.scroll -= 75; this.place(); } });
      this.widgets.push({ x: cx + 111, y: u.h - 27, w: 24, h: 20, label: '↓', onClick: () => { this.scroll += 75; this.place(); } });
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
      const giveSet = () => {
        const set = ['diamond_pickaxe', 'diamond_axe', 'diamond_shovel', 'diamond_sword', 'torch', 'cobblestone', 'oak_planks', 'water_bucket', 'bread', 'crafting_table'];
        let n = 0;
        for (const k of set) { const id = ITEM_KEY[k]; if (id === undefined) continue; try { const p = g.player, before = p.inv.count(id); p.inv.add({ id, count: Math.min(64, maxStack(id)), dmg: 0 }); if (p.inv.count(id) > before) n++; } catch (e) { } }
        g.ui.message(n ? ('已放入 ' + n + ' 样调试物品') : '这个版本放不下这些调试物品', n ? '#55FF55' : '#FF5555');
      };
      const clearMobs = () => {
        const p = g.player, box = 64 * 64; let n = 0;
        g.entities = g.entities.filter((e) => {
          if (!e || e === p) return true;
          const t = e.T || (typeof MOB_TYPES !== 'undefined' && MOB_TYPES[e.type]);
          if (!t || !t.hostile) return true;
          const dx = e.pos[0] - p.pos[0], dz = e.pos[2] - p.pos[2];
          if (dx * dx + dz * dz > box) return true;
          n++; return false;
        });
        g.ui.message(n ? ('已清除 ' + n + ' 只怪物') : '附近 64 格没有敌对生物', '#55FF55');
      };
      return [
        bt(() => '全亮：' + onoff(!!s.clientFullbright), () => { s.clientFullbright = !s.clientFullbright; g.applySettings(); }, { tip: ['夜里和矿洞按最亮显示，只改本机亮度，不改世界光照'] }),
        bt(() => '缩放：' + onoff(!!s.clientZoom), () => { s.clientZoom = !s.clientZoom; }, { tip: ['开启后按住缩放键（默认 C，可在 按键绑定 里改）拉近视角', '倍率在下面滑杆调整'] }),
        sl(() => '缩放倍率：' + Math.round((s.clientZoomFactor ?? 0.5) * 100) + '%', ((s.clientZoomFactor ?? 0.5) - 0.35) / 0.4, (v) => s.clientZoomFactor = Math.round((0.35 + v * 0.4) * 100) / 100, ['倍率越小拉得越近：35%～75%']),
        bt(() => '精简 HUD：' + onoff(!!s.clientHud), () => { s.clientHud = !s.clientHud; }, { tip: ['左上角显示 FPS、TPS、坐标、朝向和群系，独立于 F3'] }),
        bt(() => '按键显示：' + onoff(!!s.clientKeysHud), () => { s.clientKeysHud = !s.clientKeysHud; }, { tip: ['左下显示 W A S D 和空格的按下状态'] }),
        bt(() => '疾跑：' + (s.toggleSprint ? '切换' : '按住'), () => { s.toggleSprint = !s.toggleSprint; g.sprintToggled = false; }, { tip: ['切换：点一下疾跑键保持疾跑；按住：一直按着才疾跑'] }),
        bt(() => '潜行：' + (s.toggleSneak ? '切换' : '按住'), () => { s.toggleSneak = !s.toggleSneak; g.sneakToggled = false; }, { tip: ['切换：点一下潜行键保持潜行；按住：一直按着才潜行'] }),
        bt(() => 'F3 调试信息：' + (g.ui.debug ? '开' : '关'), () => { g.ui.debug = !g.ui.debug; }, { wide: true, tip: ['完整帧率、区块、光照、种子和性能曲线'] }),
        bt('给一套调试物品', giveSet, { wide: true, tip: ['工具、火把、方块、水和食物各一组，方便搭测试场地'] }),
        bt('清除附近怪物', clearMobs, { wide: true, tip: ['只删 64 格内敌对生物，动物和掉落物不动'] }),
        bt('回满生命和饱食', () => { const p = g.player; p.health = p.maxHealth; p.food = 20; p.saturation = 5; p.exhaustion = 0; g.ui.message('生命和饱食已回满', '#55FF55'); }, { wide: true }),
        bt('打开开发者调试…', () => g.ui.open(new DeveloperScreen(g, this)), { wide: true, tip: ['速度、飞行、穿墙、无敌、传送、召唤生物等更多调试项'] }),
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
          ['OpusBridge 1.4.0 负责网页端进 Java 服，Java 客户端本身不用装。'],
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
      const u = this.game.ui;
      this.widgets = [
        { x: 18, y: u.h - 28, w: 62, h: 18, label: '< 上一页', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: 84, y: u.h - 28, w: 62, h: 18, label: '下一页 >', enabled: this.page < 2, onClick: () => { this.page++; this.layout(); } },
        { x: u.w - 78, y: u.h - 28, w: 62, h: 18, label: '返回', onClick: () => this.back() },
      ];
      this.detectBtn = null;
      if (u.w >= 360) {
        this.detectBtn = { x: Math.min(u.w - 150, 246), y: u.h - 28, w: 64, h: 18, label: '检测本机', onClick: () => { Sound.click(); this.game.ui.open(new ClientCheckScreen(this.game, this)); } };
        this.widgets.push(this.detectBtn);
      }
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, pages = this.pages();
      c.fillStyle = 'rgba(8, 14, 22, 0.42)'; c.fillRect(6, 22, u.w - 12, u.h - 56);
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
      Font.center(c, `第 ${this.page + 1} / ${pages.length} 页`, u.w / 2, u.h - 23, '#A0A0A0');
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
        ['Java 服：服务端装 OpusBridge 1.4.0 后网页端可直接进；Java 客户端本身不用装。'],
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
    constructor(game, parent) { super(game, parent, '模组 · 高级', 'mods'); this.titleY = 12; this.pauses = game.state === 'play'; }
    solo() { const g = this.game; return !(g.net || g.p2pHost || g.p2pGuest); }
    options() {
      const g = this.game, s = g.settings, solo = this.solo(), onoff = (v) => v ? '开' : '关';
      const tip = (text) => solo ? text : ['联机房间里模组由房主控制', '请房主在 暂停 → 房间 → 模组权限 里打开'];
      return [
        { label: () => '连锁挖掘：' + onoff(g.modUse('chain')), onClick: () => g.modSet('chain', !g.modUse('chain')), wide: true, enabled: solo,
          tip: tip(['挖矿石或原木时，把附近相连的同类方块一起挖掉', '模式、范围、上限在下面几行调整']) },
        { label: () => '连锁模式：' + g.modChainModeName(), onClick: () => { s.modChainMode = (clamp(Math.round(Number(s.modChainMode) || 0), 0, 3) + 1) % 4; g.saveSettings(); }, wide: true, enabled: solo,
          tip: tip(['矿石与原木：只连锁矿物和原木', '同族：深板岩矿、去皮木头、各色羊毛陶瓦算同一族', '同标签：原版方块标签 + 数据包 tags/block', '全部相连：碰到什么挖什么，清场地用']) },
        { label: () => '矿透视：' + onoff(g.modUse('ore')), onClick: () => g.modSet('ore', !g.modUse('ore')), wide: true, enabled: solo,
          tip: tip(['附近已加载区块里的矿石会隔墙显示彩色轮廓', '不改变方块本身，也不会自动挖矿']) },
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
          s.modChain = false; s.modOre = false; s.modChainR = 4; s.modOreR = 4; s.modAppleSkin = true;
          s.modChainMode = 0; s.modChainMax = 0; s.modChainSneak = true;
          g.saveSettings(); g._oreCache = null; this.layout();
          g.ui.message('模组已恢复默认：连锁挖掘/矿透视关闭，苹果皮开启', '#FFFF55');
        }, wide: true, enabled: solo, tip: ['只恢复模组设置，不影响开发者调试里的其他选项'] },
      ];
    }
    drawExtra(ui) {
      ui.listBackground(this.top, this.bottom);
      const c = ui.ctx, w = ui.w, solo = this.solo();
      Font.center(c, solo ? '仅单机生效 · 设置只保存在本机' : '联机中已锁定 · 模组由房主控制', w / 2, 23, solo ? '#80FF80' : '#FFAA00');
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
    rows() { return Math.max(1, Math.floor((this.game.ui.h - (TouchDevice.kind === 'phone' ? 86 : 94)) / 24)); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, ps = this.players, n = this.rows(), pages = Math.max(1, Math.ceil(ps.length / n));
      this.page = clamp(this.page, 0, pages - 1);
      this.widgets = [];
      ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
        const y = 38 + i * 24, p = this.perm(name), w = u.w < 360 ? 62 : 70;
        this.widgets.push(
          { x: cx + 6, y, w, h: 18, label: () => '连锁：' + (p.chain ? '开' : '关'), onClick: () => this.set(name, 'chain') },
          { x: cx + 6 + w + 4, y, w, h: 18, label: () => '矿透：' + (p.ore ? '开' : '关'), onClick: () => this.set(name, 'ore') },
        );
      });
      if (pages > 1) this.widgets.push(
        { x: cx + 6, y: 22, w: 26, h: 14, label: '<', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: cx + 38, y: 22, w: 26, h: 14, label: '>', enabled: this.page < pages - 1, onClick: () => { this.page++; this.layout(); } },
      );
      this.widgets.push(
        { x: cx - 155, y: u.h - 52, w: 150, h: 20, label: '全部允许', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (!p.chain) this.set(name, 'chain'); if (!p.ore) this.set(name, 'ore'); } this.note = '已允许所有人的连锁和矿透'; this.layout(); } },
        { x: cx + 5, y: u.h - 52, w: 150, h: 20, label: '全部禁止', enabled: ps.length > 0, onClick: () => { for (const name of ps) { const p = this.perm(name); if (p.chain) this.set(name, 'chain'); if (p.ore) this.set(name, 'ore'); } this.note = '已禁止所有人的连锁和矿透'; this.layout(); } },
        { x: cx - 100, y: u.h - 28, w: 200, h: 20, label: '完成', onClick: () => this.game.ui.open(this.parent) },
      );
    }
    drawExtra(ui) {
      const c = ui.ctx, cx = ui.w / 2, ps = this.players, n = this.rows();
      Font.draw(c, '房主逐人控制：', cx - 155, 25, '#FFFF55');
      Font.draw(c, this.H ? '本地联机房间' : '服务器房间', cx - 72, 25, '#A0A0A0');
      if (!ps.length) Font.center(c, '现在还没有房客；有人进来后会出现在这里', cx, 60, '#A0A0A0');
      ps.slice(this.page * n, this.page * n + n).forEach((name, i) => {
        const y = 38 + i * 24;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(cx - 155, y, 320, 18);
        Font.draw(c, fitText(name, 140), cx - 151, y + 5, '#FFFFFF');
      });
      const pages = Math.max(1, Math.ceil(ps.length / n));
      if (pages > 1) Font.draw(c, `第 ${this.page + 1}/${pages} 页`, cx + 70, 26, '#A0A0A0');
      Font.center(c, '关闭后，房客的模组按钮会立即失效；房主自己的开关在 选项 → 开发者调试 里', cx, ui.h - 72, '#909090');
      if (this.note) Font.center(c, this.note, cx, ui.h - 38, '#80FF80');
    }
    onEsc() { this.game.ui.open(this.parent); }
  }

  // 选项菜单：保留原来的“聊天设置…”，另加一个“开发者调试…”入口；不再覆盖聊天设置
  const optLayout = OptionsScreen.prototype.layout;
  OptionsScreen.prototype.layout = function () {
    optLayout.call(this);
    // 只有管理员账号能看到开发者调试入口；普通玩家原样保留所有选项
    if (!DeveloperScreen.allowed()) return;
    const g = this.game, u = g.ui, cx = u.w / 2, short = u.h < 210, rowH = short ? 12 : 20, rowStep = short ? 16 : 22;
    const top = short ? 40 : 61 + Math.floor((u.h - 33 - 61 - 116) / 2);
    this.widgets.push({ x: cx - 155, y: top + 6 * rowStep, w: 150, h: rowH, label: '开发者调试…',
      tip: ['移动速度、飞行、穿墙、改名，以及连锁挖掘 / 矿透视', '与“聊天设置…”并列，不会互相替换'],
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

  window.MODPERM_CHAT = MODPERM_CHAT;
  window.DeveloperScreen = DeveloperScreen;
  window.ClientFeaturesScreen = ClientFeaturesScreen;
  window.ClientGuideScreen = ClientGuideScreen;
  window.ClientCheckScreen = ClientCheckScreen;
  window.ModsScreen = ModsScreen;
  window.ModPermScreen = ModPermScreen;
  window.DevNameScreen = DevNameScreen;
  window.DevTpScreen = DevTpScreen;
})();
