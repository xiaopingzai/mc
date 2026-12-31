'use strict';
// ---------------------------------------------------------------------------
// Commands in single player, in vanilla's syntax: target selectors (@s @p @a @r @e with type= name= distance= limit=
// sort= x= y= z= dx= dy= dz= tag=), coordinates (absolute, ~relative, ^local), block states (oak_stairs[facing=east]),
// times (10s, 1d), and the commands people use most: gamemode, difficulty, time, weather, give, clear, tp/teleport,
// summon, kill, effect, enchant, xp, setblock, fill, clone, gamerule, spawnpoint, setworldspawn, say, me, msg, tellraw,
// title, playsound, particle, damage, ride, defaultgamemode, tag, random, list, seed, locate, help. The game rules
// (26.2's names, the older camelCase ones too) are kept with the world and act on the game. On a server the server
// runs commands itself (net.js).
// ---------------------------------------------------------------------------
class CmdError extends Error { }
const cmdFail = (m) => { throw new CmdError(m); };

// ---- game rules (GameRules, 26.2 ids) -------------------------------------------------------------------------------------
const GAME_RULES = {
  advance_time: true, advance_weather: true, keep_inventory: false, spawn_mobs: true, spawn_monsters: true, spawn_patrols: true, spawn_phantoms: true,
  spawn_wandering_traders: true, spawn_wardens: true, natural_health_regeneration: true, fall_damage: true, fire_damage: true, drowning_damage: true,
  freeze_damage: true, immediate_respawn: false, show_death_messages: true, mob_griefing: true, raids: true, random_tick_speed: 3, mob_drops: true,
  block_drops: true, entity_drops: true, tnt_explodes: true, send_command_feedback: true, pvp: true, universal_anger: false, forgive_dead_players: true,
  max_entity_cramming: 24, players_sleeping_percentage: 100, spread_vines: true, water_source_conversion: true, lava_source_conversion: false,
  ender_pearls_vanish_on_death: true, projectiles_can_break_blocks: true, show_advancement_messages: true, limited_crafting: false, respawn_radius: 10,
  max_block_modifications: 32768, fire_spread_radius_around_player: 128, locator_bar: true, reduced_debug_info: false, max_snow_accumulation_height: 1,
  command_blocks_work: true, command_block_output: true, max_command_sequence_length: 65536,
  allow_entering_nether_using_portals: true, block_explosion_drop_decay: true, elytra_movement_check: true, global_sound_events: true,
  log_admin_commands: true, max_command_forks: 65536, max_minecart_speed: 8, mob_explosion_drop_decay: true, player_movement_check: true,
  players_nether_portal_creative_delay: 0, players_nether_portal_default_delay: 80, spawner_blocks_work: true,
  spectators_generate_chunks: true, tnt_explosion_drop_decay: false,
};
const RULE_ALIAS = {
  doDaylightCycle: 'advance_time', doWeatherCycle: 'advance_weather', keepInventory: 'keep_inventory', doMobSpawning: 'spawn_mobs', spawnMonsters: 'spawn_monsters',
  doPatrolSpawning: 'spawn_patrols', doInsomnia: 'spawn_phantoms', doTraderSpawning: 'spawn_wandering_traders', doWardenSpawning: 'spawn_wardens',
  naturalRegeneration: 'natural_health_regeneration', fallDamage: 'fall_damage', fireDamage: 'fire_damage', drowningDamage: 'drowning_damage',
  freezeDamage: 'freeze_damage', doImmediateRespawn: 'immediate_respawn', showDeathMessages: 'show_death_messages', mobGriefing: 'mob_griefing',
  randomTickSpeed: 'random_tick_speed', doMobLoot: 'mob_drops', doTileDrops: 'block_drops', doEntityDrops: 'entity_drops', tntExplodes: 'tnt_explodes',
  allowEnteringNetherUsingPortals: 'allow_entering_nether_using_portals', blockExplosionDropDecay: 'block_explosion_drop_decay',
  elytraMovementCheck: 'elytra_movement_check', globalSoundEvents: 'global_sound_events', logAdminCommands: 'log_admin_commands',
  maxCommandForks: 'max_command_forks', maxMinecartSpeed: 'max_minecart_speed', mobExplosionDropDecay: 'mob_explosion_drop_decay',
  playerMovementCheck: 'player_movement_check', playersNetherPortalCreativeDelay: 'players_nether_portal_creative_delay',
  playersNetherPortalDefaultDelay: 'players_nether_portal_default_delay', spawnerBlocksWork: 'spawner_blocks_work',
  spectatorsGenerateChunks: 'spectators_generate_chunks', tntExplosionDropDecay: 'tnt_explosion_drop_decay',
  sendCommandFeedback: 'send_command_feedback', universalAnger: 'universal_anger', forgiveDeadPlayers: 'forgive_dead_players', maxEntityCramming: 'max_entity_cramming',
  playersSleepingPercentage: 'players_sleeping_percentage', doVinesSpread: 'spread_vines', waterSourceConversion: 'water_source_conversion',
  lavaSourceConversion: 'lava_source_conversion', enderPearlsVanishOnDeath: 'ender_pearls_vanish_on_death', projectilesCanBreakBlocks: 'projectiles_can_break_blocks',
  announceAdvancements: 'show_advancement_messages', doLimitedCrafting: 'limited_crafting', spawnRadius: 'respawn_radius', commandModificationBlockLimit: 'max_block_modifications',
  locatorBar: 'locator_bar', reducedDebugInfo: 'reduced_debug_info', snowAccumulationHeight: 'max_snow_accumulation_height',
  commandBlocksEnabled: 'command_blocks_work', commandBlockOutput: 'command_block_output', maxCommandChainLength: 'max_command_sequence_length', minecartMaxSpeed: 'max_minecart_speed',
};
// a game rule's value in this world (the default when never set)
Game.prototype.rule = function (k) { const r = this.gameRules; return r && r[k] !== undefined ? r[k] : GAME_RULES[k]; };

// ---- reading arguments --------------------------------------------------------------------------------------------------------
// words, keeping [...] {...} and "..." together
function cmdWords(s) {
  const out = []; let cur = '', depth = 0, q = false;
  for (const c of s) {
    if (q) { cur += c; if (c === '"') q = false; continue; }
    if (c === '"') { q = true; cur += c; continue; }
    if (c === '[' || c === '{') depth++;
    if (c === ']' || c === '}') depth--;
    if (c === ' ' && depth <= 0) { if (cur) out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
const stripNs = (s) => String(s || '').replace(/^minecraft:/, '');
const vanillaY = (g) => (g.world && g.world.minY) || 0;
// a position from three words (absolute, ~relative to the source, ^local along its view): internal coordinates
function cmdPos(ctx, a, b, c, centre = false) {
  if ([a, b, c].some((w) => w === undefined)) cmdFail('坐标不完整（需要 x y z）');
  const g = ctx.g, ws = [a, b, c];
  if (ws.some((w) => w[0] === '^')) {
    if (!ws.every((w) => w[0] === '^')) cmdFail('不能混用世界坐标和局部坐标（^）');
    const [l, u, f] = ws.map((w) => parseFloat(w.slice(1)) || 0), y = ctx.rot[0], p = ctx.rot[1];
    const F = [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)], L = [-Math.cos(y), 0, Math.sin(y)];
    const U = [F[1] * L[2] - F[2] * L[1], F[2] * L[0] - F[0] * L[2], F[0] * L[1] - F[1] * L[0]];
    return [0, 1, 2].map((i) => ctx.pos[i] + L[i] * l + U[i] * u + F[i] * f);
  }
  return ws.map((w, i) => {
    if (w[0] === '~') return ctx.pos[i] + (parseFloat(w.slice(1)) || 0);
    const v = parseFloat(w);
    if (isNaN(v)) cmdFail('无效的坐标：' + w);
    // (a whole number for x or z means the middle of that block, like vanilla's Vec3Argument)
    return (i === 1 ? v - vanillaY(g) : v + (centre && i !== 1 && !w.includes('.') ? 0.5 : 0));
  });
}
const cmdBlockPos = (ctx, a, b, c) => cmdPos(ctx, a, b, c).map(Math.floor);
function cmdInt(w, name, min = -Infinity, max = Infinity) {
  const v = Number(w);
  if (!Number.isInteger(v)) cmdFail(`${name}应为整数，实际为 ${w}`);
  if (v < min) cmdFail(`${name}不能小于 ${min}，实际为 ${v}`);
  if (v > max) cmdFail(`${name}不能大于 ${max}，实际为 ${v}`);
  return v;
}
// ticks from a time argument: 100, 100t, 5s, 1d
function cmdTime(w) {
  const m = /^(\d+(?:\.\d+)?)([tsd]?)$/.exec(String(w || ''));
  if (!m) cmdFail('无效的时间：' + w);
  return Math.round(parseFloat(m[1]) * ({ '': 1, t: 1, s: 20, d: 24000 })[m[2]]);
}
// a block and its state: oak_stairs[facing=east,half=top] -> [id, meta]
function cmdBlock(w) {
  let q = String(w || '').trim();
  // 补全或手打时最后漏了 ] 也认：/setblock … end_portal_frame[eye=true
  if (q.includes('[') && !q.endsWith(']')) q += ']';
  const m = /^(?:minecraft:)?([a-z0-9_]+)(?:\[(.*)\])?$/.exec(q);
  if (!m) cmdFail('无效的方块：' + w);
  const key = m[1];
  if (key === 'air' || key === 'cave_air' || key === 'void_air') return [0, 0];
  const alias = typeof STATE_ALIAS !== 'undefined' ? STATE_ALIAS[key] : undefined, id = BID[key] ?? BID[alias];
  if (id === undefined) cmdFail('未知的方块：' + key);
  const b = BLOCKS[id];
  // blocks with vanilla's state list: each property checked; the older hand-made ones (stairs, slabs ...) and the
  // default state: the world importer's mapping (terrain2.js)
  if (m[2] && b.states) {
    let meta = (typeof mapVanillaState === 'function' && (mapVanillaState(key) || [])[1]) || 0;
    for (const kv of m[2].split(',')) {
      const [k, v] = kv.split('=').map((q) => q.trim());
      if (!k) continue;
      if (!b.states.some((st) => k in st)) cmdFail(`方块 ${key} 没有属性 ${k}`);
      const nm = Features.withProp(id, meta, k, v);
      if (!b.states[nm] || b.states[nm][k] !== v) cmdFail(`方块 ${key} 的属性 ${k} 不能为 ${v}`);
      meta = nm;
    }
    return [id, meta];
  }
  const r = typeof mapVanillaState === 'function' ? mapVanillaState(key + (m[2] ? '[' + m[2] + ']' : '')) : null;
  return r || [id, 0];
}
// an item: diamond_sword[enchantments={sharpness:5}] -> a stack of 1 (the enchantments and a custom name are read)
function cmdItem(w) {
  let q = String(w || '').trim();
  // 原版写法 /give @s diamond_sword{Enchantments:[{id:"sharpness",lvl:3}]}：把尾部 NBT 拆下来单独解析
  let nbt = null;
  const nb = q.indexOf('{');
  if (nb > 0 && q.endsWith('}')) { nbt = q.slice(nb); q = q.slice(0, nb); }
  if (q.includes('[') && !q.endsWith(']')) q += ']';
  const m = /^(?:minecraft:)?([a-z0-9_]+)(?:\[(.*)\])?$/.exec(q);
  if (!m || ITEM_KEY[m[1]] === undefined) cmdFail('未知的物品：' + stripNs(w));
  const st = { id: ITEM_KEY[m[1]], count: 1, dmg: 0 };
  if (m[2]) {
    const en = /enchantments=\{([^}]*)\}/.exec(m[2]);
    if (en) st.e = en[1].split(',').map((kv) => kv.split(':').map((s) => s.trim().replace(/"/g, ''))).filter((kv) => kv.length >= 2)
      .map((kv) => kv.length === 3 ? [kv[1], +kv[2]] : [stripNs(kv[0]), +kv[1]]).filter(([k]) => typeof ENCH === 'undefined' || ENCH[k]);
    const nm = /custom_name=(?:"([^"]*)"|'([^']*)')/.exec(m[2]);
    if (nm) st.name = nm[1] || nm[2];
  }
  if (nbt) cmdItemNbt(st, nbt);
  return st;
}
// 物品 NBT 的最小支持：Enchantments / display.Name / Damage / Unbreakable，够 /give 的常见写法用
function cmdItemNbt(st, nbt) {
  const ens = /(?:^|[{,\s])Enchantments:\s*\[(.*?)\]/s.exec(nbt);
  if (ens) {
    const list = [];
    for (const one of ens[1].match(/\{[^{}]*\}/g) || []) {
      const idm = /id:\s*"?([a-z0-9_:]+)"?/i.exec(one), lvm = /lvl:\s*(\d+)/i.exec(one);
      if (idm) list.push([stripNs(idm[1]), lvm ? +lvm[1] : 1]);
    }
    st.e = list.filter(([k]) => typeof ENCH === 'undefined' || ENCH[k]);
  }
  const en2 = /(?:^|[{,\s])ench:\s*\[(.*?)\]/s.exec(nbt); // 1.12 及更早的写法
  if (!st.e && en2) {
    st.e = (en2[1].match(/\{[^{}]*\}/g) || []).map((one) => {
      const idm = /id:\s*(\d+)/i.exec(one), lvm = /lvl:\s*(\d+)/i.exec(one);
      const KEYBY = typeof ENCH !== 'undefined' ? Object.keys(ENCH) : [];
      return idm ? [KEYBY[+idm[1] - 1] || KEYBY[0], lvm ? +lvm[1] : 1] : null;
    }).filter(Boolean);
  }
  const nm = /display:\s*\{[^}]*?Name:\s*(?:'([^']*)'|"([^"]*)"|([^,}]*))/s.exec(nbt);
  if (nm) {
    let t = (nm[1] || nm[2] || nm[3] || '').trim();
    const j = /\{"?text"?\s*:\s*"([^"]*)"/.exec(t);
    if (j) t = j[1];
    t = t.replace(/\{.*\}/g, '').replace(/^"+|"+$/g, '').replace(/§./g, '').replace(/\\"/g, '"');
    if (t && !/^\s*$/.test(t)) st.name = t;
  }
  const dm = /(?:^|[{,\s])Damage:\s*(\d+)/.exec(nbt);
  if (dm) st.dmg = +dm[1];
}
// the type name selectors use
function cmdType(e) {
  if (e instanceof Player || (e && e.type === 'player')) return 'player';
  if (typeof ItemEntity !== 'undefined' && e instanceof ItemEntity) return 'item';
  if (typeof ExperienceOrb !== 'undefined' && e instanceof ExperienceOrb) return 'experience_orb';
  if (e.type) return String(e.type);
  return e.constructor.name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase();
}
const cmdName = (g, e) => e === g.player ? (g.playerName || (g.p2pGuest && g.p2pGuest.name) || '玩家') : (e.type === 'player' && e.name ? e.name : (e.customName || (e.T && e.T.cn) || (typeof ItemEntity !== 'undefined' && e instanceof ItemEntity && e.stack ? ITEMS[e.stack.id].cn : cmdType(e))));
// a selector's arguments: split at the commas outside {} [] and quotes
function cmdSplitArgs(s) {
  const out = []; let cur = '', depth = 0, q = false;
  for (const c of s) {
    if (q) { cur += c; if (c === '"') q = false; continue; }
    if (c === '"') { q = true; cur += c; continue; }
    if (c === '[' || c === '{') depth++;
    if (c === ']' || c === '}') depth--;
    if (c === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur) out.push(cur);
  return out;
}
// a range: 5, ..5, 5.., 1..5
function cmdRange(s) {
  s = String(s);
  const num = (v) => { const n = parseFloat(v); if (isNaN(n)) cmdFail('无效的范围：' + s); return n; };
  if (!s.includes('..')) { const v = num(s); return [v, v]; }
  const [a, b] = s.split('..');
  return [a === '' ? -Infinity : num(a), b === '' ? Infinity : num(b)];
}
// entities picked by a selector or a name
function cmdTargets(ctx, w, opts = {}) {
  const g = ctx.g, p = g.player;
  if (w === undefined) cmdFail('缺少目标');
  if (w[0] !== '@') {
    // a name: the player's (the local player, a guest avatar on the host, or a player mirror on a guest),
    // or an entity with that custom name / UUID-less id
    if (w === cmdName(g, p)) return [p];
    const byName = g.entities.filter((e) => !e.dead && (e.customName === w || (e.type === 'player' && e.name === w)));
    if (byName.length) return byName;
    cmdFail('未找到实体：' + w);
  }
  const m = /^@([parse])(?:\[(.*)\])?$/.exec(w);
  if (!m) cmdFail('无效的选择器：' + w);
  const kind = m[1], args = {};
  if (m[2]) for (const kv of cmdSplitArgs(m[2])) {
    const i = kv.indexOf('='); if (i < 0) continue;
    const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
    (args[k] || (args[k] = [])).push(v);
  }
  const one = (k) => args[k] && args[k][0];
  if (kind === 's') { const s = ctx.src ? ctx.entity : ctx.entity || p; return s ? filterTargets(ctx, [s], args) : []; }
  // @a / @p / @r are all players in the world: on a guest those are the host and the other guests' mirrors;
  // on the host its guest avatars (@e already includes everything)
  const all = [p, ...g.entities.filter((e) => e !== p && !e.dead && !(e.deathTime > 0))];
  const players = all.filter((e) => e === p || e.type === 'player' || (typeof Player !== 'undefined' && e instanceof Player));
  let list = kind === 'e' ? all : players;
  list = filterTargets(ctx, list, args);
  const org = ['x', 'y', 'z'].map((k, i) => one(k) !== undefined ? (i === 1 ? parseFloat(one(k)) - vanillaY(g) : parseFloat(one(k))) : ctx.pos[i]);
  const dist = (e) => Math.hypot(e.pos[0] - org[0], e.pos[1] - org[1], e.pos[2] - org[2]);
  const sort = one('sort') || (kind === 'p' ? 'nearest' : kind === 'r' ? 'random' : 'arbitrary');
  if (sort === 'nearest') list.sort((a, b) => dist(a) - dist(b));
  else if (sort === 'furthest') list.sort((a, b) => dist(b) - dist(a));
  else if (sort === 'random') list.sort(() => Math.random() - 0.5);
  const lim = one('limit') !== undefined ? cmdInt(one('limit'), 'limit', 1) : kind === 'p' || kind === 'r' ? 1 : Infinity;
  return list.slice(0, lim);
}
function filterTargets(ctx, list, args) {
  const g = ctx.g;
  const one = (k) => args[k] && args[k][0];
  const org = ['x', 'y', 'z'].map((k, i) => one(k) !== undefined ? (i === 1 ? parseFloat(one(k)) - vanillaY(g) : parseFloat(one(k))) : ctx.pos[i]);
  for (const t of args.type || []) {
    const neg = t[0] === '!', want = stripNs(neg ? t.slice(1) : t);
    list = list.filter((e) => (cmdType(e) === want) !== neg);
  }
  for (const t of args.name || []) { const neg = t[0] === '!', want = (neg ? t.slice(1) : t).replace(/^"|"$/g, ''); list = list.filter((e) => (cmdName(g, e) === want) !== neg); }
  for (const t of args.tag || []) { const neg = t[0] === '!', want = neg ? t.slice(1) : t; list = list.filter((e) => (want === '' ? !!(e.tags && e.tags.size) : !!(e.tags && e.tags.has(want))) !== neg); }
  if (one('distance')) { const [lo, hi] = cmdRange(one('distance')); list = list.filter((e) => { const d = Math.hypot(e.pos[0] - org[0], e.pos[1] - org[1], e.pos[2] - org[2]); return d >= lo && d <= hi; }); }
  if (['dx', 'dy', 'dz'].some((k) => one(k) !== undefined)) {
    const d = ['dx', 'dy', 'dz'].map((k) => parseFloat(one(k)) || 0);
    const lo = org.map((v, i) => Math.min(v, v + d[i])), hi = org.map((v, i) => Math.max(v, v + d[i]) + 1);
    list = list.filter((e) => { const b = e.box ? e.box() : [e.pos[0], e.pos[1], e.pos[2], e.pos[0], e.pos[1], e.pos[2]]; return b[0] < hi[0] && b[3] > lo[0] && b[1] < hi[1] && b[4] > lo[1] && b[2] < hi[2] && b[5] > lo[2]; });
  }
  for (const t of args.gamemode || []) { const neg = t[0] === '!', want = neg ? t.slice(1) : t; list = list.filter((e) => (e instanceof Player && g.mode === want) !== neg); }
  if (one('level')) { const [lo, hi] = cmdRange(one('level')); list = list.filter((e) => e instanceof Player && g.xpLevel() >= lo && g.xpLevel() <= hi); }
  return list;
}
const needTargets = (list) => { if (!list.length) cmdFail('未找到实体'); return list; };
const needPlayers = (list) => { list = list.filter((e) => e instanceof Player); if (!list.length) cmdFail('未找到玩家'); return list; };

// ---- the commands -------------------------------------------------------------------------------------------------------------
const MODE_CN = { survival: '生存模式', creative: '创造模式', spectator: '旁观模式', adventure: '冒险模式' };
const DIFF_NAMES = ['peaceful', 'easy', 'normal', 'hard'], DIFF_CN = ['和平', '简单', '普通', '困难'];
function cmdMode(w) {
  const m = { survival: 'survival', s: 'survival', 0: 'survival', creative: 'creative', c: 'creative', 1: 'creative', adventure: 'adventure', a: 'adventure', 2: 'adventure', spectator: 'spectator', sp: 'spectator', 3: 'spectator' }[w];
  if (!m) cmdFail('未知的游戏模式：' + w);
  // (adventure mode isn't a mode of its own here: survival)
  return m === 'adventure' ? 'survival' : m;
}
// 原版的方块命令会把目标区块加载出来再改。这里同样按需同步生成一次，
// 否则 /tp 到新地方（或飞进新区块）之后，setblock/fill/clone 全部报“该位置尚未加载”。
function cmdEnsureChunk(g, x, z) {
  const w = g.world;
  if (w.isLoaded(x, z)) return true;
  try { g.loadChunk(x >> 4, z >> 4); } catch (e) { if (g.reportError) g.reportError('cmd chunk', e, true); }
  return w.isLoaded(x, z);
}
// removes a block entity left where a block was replaced
function cmdSetBlock(g, x, y, z, id, meta) {
  const w = g.world, k = `${x},${y},${z}`;
  if (g.blockEntities && g.blockEntities.has(k)) g.blockEntities.delete(k);
  // vanilla /setblock and /fill don't check the placed block itself (a lone door half stays, the other half can
  // follow); its neighbours still get their update, and sand still falls
  g.cmdPlaced = k;
  try { w.setBlock(x, y, z, id, meta); } finally { g.cmdPlaced = null; }
}
const CMD_RUN = {
  help() { this.ui.open(new CommandHelpScreen(this)); },
  // 数据包（datapack.js）：/datapack list|enable|disable <名字>
  datapack(ctx, a) {
    if (typeof DataPacks === 'undefined') cmdFail('这个版本没有数据包支持');
    const sub = String(a[0] || 'list').toLowerCase();
    if (sub === 'list') {
      const ps = DataPacks.packs;
      if (!ps.length) { ctx.say('没有装数据包（创建世界 -> 更多 -> 数据包 导入）', '#FFFFFF', true); return; }
      ctx.say('共 ' + ps.length + ' 个数据包，启用 ' + DataPacks.enabledCount() + ' 个', '#FFFFFF', true);
      for (const p of ps) ctx.say((p.on !== false ? '[开] ' : '[关] ') + p.name + '（配方 ' + p.stats.recipes + ' / 函数 ' + p.stats.functions + '）', p.on !== false ? '#55FF55' : '#AAAAAA', true);
      return;
    }
    if (sub === 'enable' || sub === 'disable') {
      const name = a.slice(1).join(' ').replace(/\.zip$/i, '');
      if (!name) cmdFail('用法：/datapack ' + sub + ' <数据包名字>');
      if (!DataPacks.find(name)) cmdFail('没有叫「' + name + '」的数据包');
      DataPacks.setOn(name, sub === 'enable');
      ctx.say('数据包「' + name + '」已' + (sub === 'enable' ? '启用' : '停用'), '#FFFFFF', true);
      return;
    }
    cmdFail('用法：/datapack list|enable|disable <名字>');
  },
  seed(ctx) { ctx.say('种子：[' + (this.worldMeta ? this.worldMeta.seed : this.world.seed) + ']', '#FFFFFF', true); },
  // /locate structure <结构> —— 找最近的结构（村庄、前哨站、要塞、古城、试炼密室…）
  locate(ctx, a) {
    const g = this, p = g.player;
    let what = String(a[0] || '');
    if (what === 'structure' || what === 'poi') what = String(a[1] || '');
    what = what.replace(/^minecraft:/, '');
    if (!what) { cmdFail('用法：/locate structure <结构>，例如 /locate structure pillager_outpost'); return; }
    const dist = (x, z) => Math.round(Math.hypot(x - p.pos[0], z - p.pos[2]));
    if (what.includes('stronghold')) {
      const s = g.nearestStronghold();
      if (!s) { cmdFail('该维度没有要塞'); return; }
      ctx.say(`最近的要塞位于 [${s.x}, ~, ${s.z}]（距离 ${dist(s.x, s.z)} 格）`, '#55FF55', true);
      g.lastLocate = { name: 'stronghold', x: s.x, z: s.z, d: dist(s.x, s.z) };
      return;
    }
    if (what.includes('fortress')) {
      if (g.dim !== 'nether') { cmdFail('下界要塞只存在于下界'); return; }
      const f = g.world.nearestFortress(p.pos[0], p.pos[2]);
      if (!f) { cmdFail('附近没有下界要塞'); return; }
      ctx.say(`最近的下界要塞位于 [${f.x}, ${f.y}, ${f.z}]（距离 ${dist(f.x, f.z)} 格）`, '#55FF55', true);
      g.lastLocate = { name: 'fortress', x: f.x, y: f.y, z: f.z, d: dist(f.x, f.z) };
      return;
    }
    if (!g.world.gen2 || !g.genPool) { cmdFail('这个存档使用旧生成器，只能查找要塞和下界要塞；' + what + ' 请在默认生成的世界里查找'); return; }
    ctx.say('正在查找 ' + what + ' ...', '#AAAAAA', true);
    g.genPool.request({ type: 'locate', name: what, cx: Math.floor(p.pos[0]) >> 4, cz: Math.floor(p.pos[2]) >> 4, dim: g.dim }, (m) => {
      if (!m.r) { ctx.say('附近找不到 ' + what, '#FF5555', true); return; }
      g.lastLocate = m.r;
      // 把找到的结构登记到世界（老存档的区块不会再生成，靠这条记录让前哨站守卫能补上掠夺者）
      try {
        const b = [m.r.x - 24, m.r.y, m.r.z - 24, m.r.x + 24, m.r.y + 40, m.r.z + 24];
        const refs = g.world.structRefs || (g.world.structRefs = new Map());
        refs.set(m.r.name + ':' + b[0] + ',' + b[2], { name: m.r.name, box: b });
      } catch (e) {}
      ctx.say(`最近的 ${m.r.name} 位于 [${m.r.x}, ~, ${m.r.z}]（距离 ${Math.round(m.r.d)} 格）`, '#55FF55', true);
    });
  },
  list(ctx) { ctx.say(`当前共有 1 名玩家在线（最大玩家数为 1）：${this.playerName || '玩家'}`, '#FFFFFF', true); },
  gamemode(ctx, a) {
    if (!a[0]) cmdFail('用法：/gamemode <模式> [目标]');
    const m = cmdMode(a[0]), ts = a[1] ? needPlayers(cmdTargets(ctx, a[1])) : [this.player];
    // 原版即使模式没变也算执行成功（以前报红色“游戏模式未改变”，看起来像出错）
    if (m === this.mode) { ctx.say(`已将 ${cmdName(this, ts[0] || this.player)} 的游戏模式设置为${MODE_CN[m]}`); return; }
    this.setMode(m);
  },
  defaultgamemode(ctx, a) { const m = cmdMode(a[0]); if (this.worldMeta) this.worldMeta.defaultMode = m; ctx.say(`默认游戏模式现在为${MODE_CN[m]}`); },
  difficulty(ctx, a) {
    if (!a[0]) { ctx.say(`难度为${DIFF_CN[this.difficulty]}`, '#FFFFFF', true); return; }
    const d = DIFF_NAMES.indexOf(a[0]) >= 0 ? DIFF_NAMES.indexOf(a[0]) : ['0', '1', '2', '3'].indexOf(a[0]);
    if (d < 0) cmdFail('无效的难度：' + a[0]);
    if (this.p2pGuest) cmdFail('房间的难度只有房主能改');
    if (this.hardcore) cmdFail('极限模式下不能修改难度');
    if (d === this.difficulty) { ctx.say(`难度未改变，它已被设置为${DIFF_CN[d]}`); return; }
    this.difficulty = d; ctx.say(`难度已被设置为${DIFF_CN[d]}`);
  },
  time(ctx, a) {
    const named = { day: 1000, noon: 6000, night: 13000, midnight: 18000, sunrise: 23000, sunset: 12000 };
    if (this.p2pGuest && a[0] !== 'query') cmdFail('房间里的时间由房主同步，客人不能修改');
    if (a[0] === 'set' || a[0] === 'add') {
      const tn = String(a[1] || '').replace(/^minecraft:/, '');
      const v = named[tn] ?? cmdTime(tn);
      if (a[0] === 'set') this.worldTime = Math.floor(this.worldTime / 24000) * 24000 + v; else this.worldTime += v;
      ctx.say('已将时间设为 ' + (((this.worldTime % 24000) + 24000) % 24000));
    } else if (a[0] === 'query') {
      const t = a[1] === 'gametime' ? this.tickCount : a[1] === 'day' ? Math.floor(this.worldTime / 24000) : ((this.worldTime % 24000) + 24000) % 24000;
      ctx.say('时间是 ' + t, '#FFFFFF', true);
    } else cmdFail('用法：/time set|add|query …');
  },
  weather(ctx, a) {
    if (this.p2pGuest) cmdFail('房间里的天气由房主同步，客人不能修改');
    const dur = a[1] ? cmdTime(a[1]) : null;
    if (a[0] === 'clear') { this.rainTarget = 0; this.weather = 0; this.thunder = false; this.weatherTimer = dur ?? 12000 + Math.random() * 168000; ctx.say('天气已设为晴天'); }
    else if (a[0] === 'rain') { this.rainTarget = 1; this.weather = 1; this.thunder = false; this.weatherTimer = dur ?? 12000 + Math.random() * 12000; ctx.say('天气已设为雨天'); }
    else if (a[0] === 'thunder') { this.rainTarget = 1; this.weather = 1; this.thunder = true; this.weatherTimer = dur ?? 3600 + Math.random() * 12000; ctx.say('天气已设为雷暴'); }
    else cmdFail('用法：/weather clear|rain|thunder [时长]');
  },
  give(ctx, a) {
    // (/give <item> [count] still works, as it did here before)
    let ts, iw, cw;
    if (a[0] && (a[0][0] === '@' || (ITEM_KEY[stripNs(a[0]).replace(/\[.*$/, '')] === undefined && a[1]))) { ts = needPlayers(cmdTargets(ctx, a[0])); iw = a[1]; cw = a[2]; }
    else { ts = [this.player]; iw = a[0]; cw = a[1]; }
    const st = cmdItem(iw), n = cw !== undefined ? cmdInt(cw, '数量', 1, 6400) : 1, p = this.player;
    let left = n;
    while (left > 0) { const k = Math.min(left, maxStack(st.id)); const r = p.inv.add({ ...st, count: k }); if (r) this.dropFromPlayer({ ...st, count: r }); left -= k; }
    this._cmdResult = n;
    ctx.say(`已将 ${n} 个 [${ITEMS[st.id].cn}] 给予 ${cmdName(this, p)}`);
  },
  clear(ctx, a) {
    // 原版：/clear [目标] [物品] [最大数量]，数量 0 或不写都表示“全部清掉”
    const ts = a[0] ? needPlayers(cmdTargets(ctx, a[0])) : [this.player], st = a[1] ? cmdItem(a[1]) : null;
    const cap = a[2] !== undefined ? cmdInt(a[2], '数量', 0) : 0, limit = cap === 0 ? Infinity : cap;
    const p = ts[0] || this.player; let n = 0;
    for (let i = 0; i < p.inv.slots.length && n < limit; i++) {
      const s = p.inv.slots[i]; if (!s || (st && s.id !== st.id)) continue;
      const k = Math.min(s.count, limit - n); n += k;
      s.count -= k; if (!s.count) p.inv.slots[i] = null;
    }
    this._cmdResult = n;
    if (!n) cmdFail(`未在 ${cmdName(this, p)} 身上找到物品`);
    ctx.say(cap === 0 ? `已清除 ${cmdName(this, p)} 的 ${n} 个物品` : `已从 ${cmdName(this, p)} 移除 ${n} 个物品`);
  },
  tpdim(ctx, a) {
    const d = exeDimLookup(a[0]);
    if (!d) cmdFail('用法：/tpdim <维度>（overworld / nether / end，或数据包自定义维度如 opusmc:aurora_hall）');
    if (d === this.dim) { ctx.say('已经在这个维度里了', '#AAAAAA', true); return; }
    // 联机房间：全员同行 —— 客人请房主统一切，房主带着所有朋友一起过去
    if (this.p2pGuest) {
      const G = this.p2pGuest;
      if (G.state !== 'joined') cmdFail('还没有连上房间');
      const now = performance.now();
      if (now - (G.lastDimReq || 0) > 2500) { G.lastDimReq = now; G.send({ t: 'dimreq', target: d }); ctx.say('已请房主切换到' + ((typeof DIM_CN !== 'undefined' && DIM_CN[d]) || d), '#AAAAAA'); }
      else ctx.say('正在切换维度，请稍候…', '#AAAAAA', true);
      return;
    }
    if (this.state !== 'play') cmdFail('正在切换维度，请稍候再试');
    // 数据包自定义维度：直接切换，flat 维度把玩家放到地表上
    if (d !== 'overworld' && d !== 'nether' && d !== 'end') {
      const name = (typeof DIM_CN !== 'undefined' && DIM_CN[d]) || d;
      ctx.say('正在进入' + name + '…', '#AAAAAA');
      const p = this.player;
      const place = () => {
        const w = this.world;
        if (w && w.flat) { p.pos[1] = w.flatTopY() + (w.minY || 0) + 1; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0; }
        else if (w) { const sy = w.surfaceY(Math.floor(p.pos[0]), Math.floor(p.pos[2])); if (sy > 0) { p.pos[1] = sy + 1; p.prev = [...p.pos]; p.vel = [0, 0, 0]; p.fallDist = 0; } }
      };
      this.changeDimension(d, [p.pos[0], p.pos[1], p.pos[2]], place);
      return;
    }
    if (d === 'end') { ctx.say('正在进入末地…', '#AAAAAA'); this.enterEndPortal(); return; }
    if (this.dim === 'end') { ctx.say('正在返回主世界…', '#AAAAAA'); this.leaveEnd(); return; }
    if (d === 'nether' || this.dim === 'nether') { ctx.say(d === 'nether' ? '正在进入下界…' : '正在返回主世界…', '#AAAAAA'); this.useNetherPortal(); return; }
    ctx.say('正在返回主世界…', '#AAAAAA'); this.leaveEnd();
  },
  tp(ctx, a) {
    // 联机房间：传送由房主世界权威执行（包括跨玩家目标），房客不能只改本地镜像
    if (typeof p2pTpExec === 'function' && (this.p2pHost || this.p2pGuest)) return p2pTpExec(this, ctx, a);
    // /tp <destination> | <x y z> [yaw pitch] | <targets> <destination> | <targets> <x y z> [yaw pitch]
    let ts, dest = null, rot = null;
    const isPos = (w) => w !== undefined && /^[~^]?-?[\d.]*$/.test(w);
    if (a.length === 1) { ts = [ctx.entity || this.player]; dest = needTargets(cmdTargets(ctx, a[0]))[0]; }
    else if (a.length >= 3 && isPos(a[0]) && isPos(a[1]) && isPos(a[2])) { ts = [ctx.entity || this.player]; dest = cmdPos(ctx, a[0], a[1], a[2], true); if (a[3] !== undefined) rot = [a[3], a[4]]; }
    else if (a.length === 2) { ts = needTargets(cmdTargets(ctx, a[0])); dest = needTargets(cmdTargets(ctx, a[1]))[0]; }
    else if (a.length >= 4) { ts = needTargets(cmdTargets(ctx, a[0])); dest = cmdPos(ctx, a[1], a[2], a[3], true); if (a[4] !== undefined) rot = [a[4], a[5]]; }
    else cmdFail('用法：/tp <目标> | <x> <y> <z>');
    const to = Array.isArray(dest) ? dest : [...dest.pos];
    for (const e of ts) {
      if (e.vehicle && e.dismount) e.dismount();
      e.pos = [...to]; e.prev = [...to]; if (e.vel) e.vel = [0, 0, 0]; e.fallDist = 0;
      // /execute in <别的维度> run tp @s …：切回来以后要真的把玩家送进那个维度
      if (e === this.player && this._exeDimStack && this._exeDimStack.length) { const fr = this._exeDimStack[this._exeDimStack.length - 1]; if (fr.dim !== fr.saved.dim) fr.tp = true; }
      if (!Array.isArray(dest)) { e.yaw = dest.yaw; e.pitch = dest.pitch; }
      if (rot) {
        const ry = (w, cur) => w === undefined ? cur : w[0] === '~' ? cur + (parseFloat(w.slice(1)) || 0) : parseFloat(w);
        // (vanilla yaw: 0 south, 90 west; here 0 is north, radians)
        if (rot[0] !== undefined) e.yaw = rot[0][0] === '~' ? e.yaw - (parseFloat(rot[0].slice(1)) || 0) * Math.PI / 180 : Math.PI - parseFloat(rot[0]) * Math.PI / 180;
        if (rot[1] !== undefined) e.pitch = -ry(rot[1], -e.pitch * 180 / Math.PI) * Math.PI / 180;
      }
    }
    const shown = to.map((v, i) => (v + (i === 1 ? vanillaY(this) : 0)).toFixed(2)).join(', ');
    ctx.say(ts.length === 1 ? `已将 ${cmdName(this, ts[0])} 传送至 ${Array.isArray(dest) ? shown : cmdName(this, dest)}` : `已将 ${ts.length} 个实体传送至 ${Array.isArray(dest) ? shown : cmdName(this, dest)}`);
  },
  summon(ctx, a) {
    const t = stripNs(a[0]);
    if (!t) cmdFail('用法：/summon <实体> [x y z]');
    // 原版允许省略坐标直接写 NBT：/summon sheep {NoAI:1b}
    const hasPos = a[1] !== undefined && !String(a[1]).startsWith('{');
    const pos = hasPos ? cmdPos(ctx, a[1], a[2], a[3], true) : (() => { const p = this.player, d = this.lookDir(); return [p.pos[0] + d[0] * 3, p.pos[1] + 0.5, p.pos[2] + d[2] * 3]; })();
    let e = null;
    if (t === 'tnt') e = new PrimedTNT(this, Math.floor(pos[0]), pos[1], Math.floor(pos[2]));
    else if (t === 'lightning_bolt') { this.strikeLightning(pos[0], pos[1], pos[2]); ctx.say('已召唤新的闪电'); return; }
    else if (t === 'ender_dragon') e = new EnderDragon(this, pos[0], pos[1], pos[2]);
    else if (t === 'experience_orb' && typeof ExperienceOrb !== 'undefined') { this.dropXp(pos[0], pos[1], pos[2], 1); ctx.say('已召唤新的经验球'); return; }
    else if (MOB_TYPES[t]) { e = createMob(this, t, pos[0], pos[1], pos[2]); if (e) e.persistent = true; }
    if (!e) cmdFail('无法召唤实体：' + t);
    const extra = a.slice(hasPos ? 4 : 1).join(' ');
    // 完整 SNBT 数据标签：与原版 /summon 一样支持 Health/Attributes/Age/ActiveEffects/VillagerData/装备/驯服等
    let nbtApplied = false;
    if (extra.trim().startsWith('{') && typeof globalThis.snbtParse === 'function' && typeof globalThis.dataEntityApply === 'function') {
      let nd;
      try { nd = globalThis.snbtParse(extra.trim()); } catch (err) { cmdFail('NBT 格式有误：' + (err.message || err)); }
      if (nd && typeof nd === 'object') { globalThis.dataEntityApply(this, e, nd); nbtApplied = true; }
    }
    if (!nbtApplied) {
      const nm = /CustomName:"([^"]*)"|CustomName:'([^']*)'/.exec(extra);
      if (nm) e.customName = nm[1] || nm[2];
      if (/NoAI:1b|NoAI:true/.test(extra)) e.noAI = true;
    }
    // 26.4.1 玩家模型（Mannequin）的 NBT：pose / immovable / description / hide_description（也接受原版大写写法）
    if (typeof Mannequin !== 'undefined' && e instanceof Mannequin) {
      const pm = /[Pp]ose\s*:\s*"([a-z_]+)"/.exec(extra);
      if (pm) e.mPose = pm[1];
      if (/[Ii]mmovable\s*:\s*(1b|true|1)/.test(extra)) e.immovable = true;
      const dm = /[Dd]escription\s*:\s*(?:"([^"]*)"|\{\s*"?text"?\s*:\s*"([^"]*)")/.exec(extra);
      if (dm) e.mDesc = dm[1] || dm[2];
      if (/[Hh]ide_description\s*:\s*(1b|true|1)/.test(extra)) e.descShown = false;
    }
    this.addEntity(e);
    ctx.say('已召唤新的' + cmdName(this, e));
  },
  kill(ctx, a) {
    const ts = needTargets(a[0] ? cmdTargets(ctx, a[0]) : [ctx.entity || this.player]);
    let n = 0;
    for (const e of ts) {
      if (e === this.player) { if (this.mode === 'creative' || this.mode === 'spectator') { e.health = 0; e.die({ type: 'void' }); } else e.hurt(Infinity, { type: 'void', bypass: true }); n++; continue; }
      if (typeof EnderDragon !== 'undefined' && e instanceof EnderDragon) { if (e.deathTime === 0) { e.health = 0; e.deathTime = 1; Sound.ev('entity.ender_dragon.death', e.pos, 10, 1); n++; } continue; }
      if (e instanceof Living) { if (e.deathTime === 0) { e.health = 0; e.die({ type: 'void' }); n++; } }
      else { e.dead = true; n++; }
    }
    this._cmdResult = n;
    ctx.say(n === 1 ? `已清除 ${cmdName(this, ts[0])}` : `已清除 ${n} 个实体`);
  },
  effect(ctx, a) {
    if (a[0] === 'clear') {
      const ts = needTargets(a[1] ? cmdTargets(ctx, a[1]) : [this.player]).filter((e) => e instanceof Living), k = a[2] ? stripNs(a[2]) : null;
      if (k && !EFFECTS[k]) cmdFail('未知的状态效果：' + k);
      let n = 0;
      for (const e of ts) { if (k) { if (e.hasEffect(k)) { e.removeEffect(k); n++; } } else if (e.effects && e.effects.size) { e.clearEffects(); n++; } }
      if (!n) cmdFail('目标没有可移除的效果');
      ctx.say(k ? `已移除 ${ts.length === 1 ? cmdName(this, ts[0]) : ts.length + ' 个目标'} 的 ${EFFECTS[k].cn} 效果` : `已移除 ${ts.length === 1 ? cmdName(this, ts[0]) : ts.length + ' 个目标'} 的所有效果`);
      return;
    }
    if (a[0] !== 'give') cmdFail('用法：/effect give <目标> <效果> [秒数] [等级] [隐藏粒子]  或  /effect clear [目标] [效果]');
    const ts = needTargets(cmdTargets(ctx, a[1])).filter((e) => e instanceof Living), k = stripNs(a[2]);
    if (!EFFECTS[k]) cmdFail('未知的状态效果：' + k);
    const instant = k === 'instant_health' || k === 'instant_damage';
    const secs = a[3] === 'infinite' ? -1 : a[3] !== undefined ? cmdInt(a[3], '秒数', 1, 1000000) : instant ? 1 : 30;
    const amp = a[4] !== undefined ? cmdInt(a[4], '等级', 0, 255) : 0, hide = a[5] === 'true';
    let n = 0;
    for (const e of ts) { e.addEffect(k, amp, secs < 0 ? -1 : instant ? 1 : secs * 20, false); const fx = e.effects && e.effects.get(k); if (fx && hide) fx.hidden = true; n++; }
    if (!n) cmdFail('无法应用此效果（目标对效果免疫，或已有更强的效果）');
    ctx.say(`已将 ${EFFECTS[k].cn} 效果应用于 ${ts.length === 1 ? cmdName(this, ts[0]) : ts.length + ' 个目标'}`);
  },
  enchant(ctx, a) {
    const ts = needTargets(cmdTargets(ctx, a[0])), k = stripNs(a[1]), E = ENCH[k];
    if (!E) cmdFail('未知的魔咒：' + k);
    const lvl = a[2] !== undefined ? cmdInt(a[2], '等级', 1) : 1;
    if (lvl > E.max) cmdFail(`${lvl} 级超过了该魔咒支持的最高等级 ${E.max}`);
    const p = this.player, st = p.inv.held, creative = !!p.creative;
    if (!st) cmdFail(`${cmdName(this, p)} 手上没有物品`);
    if (!creative && !E.sup.has(st.id) && ITEMS[st.id].key !== 'book') cmdFail(`${ITEMS[st.id].cn} 不支持该魔咒`);
    const cn = (q) => (typeof NET_ENCH_CN !== 'undefined' && NET_ENCH_CN[q]) || q;
    if (!creative) for (const [ek] of st.e || []) if (ek !== k && !enchCompatible(ek, k)) cmdFail(`${cn(k)} 与物品上已有的 ${cn(ek)} 冲突`);
    st.e = [...(st.e || []).filter(([ek]) => ek !== k), [k, lvl]];
    ctx.say(`已将魔咒 ${cn(k)}${E.max === 1 ? '' : ' ' + romanNum(lvl)} 施加于 ${cmdName(this, p)} 的物品上`);
  },
  xp(ctx, a) {
    // (/xp <amount> still works, as before)
    if (a[0] !== undefined && /^-?\d+L?$/i.test(a[0])) { const v = parseInt(a[0]); if (/L$/i.test(a[0])) a = ['add', '@s', String(v), 'levels']; else a = ['add', '@s', String(v)]; }
    // 原版写法里目标是必填的，但 /xp add 10 这种省略目标的写法太常见：数字在第二位时补上 @s
    else if ((a[0] === 'add' || a[0] === 'set') && a[1] !== undefined && /^-?\d+L?$/i.test(a[1]) && (a[2] === undefined || a[2] === 'points' || a[2] === 'levels')) {
      a = [a[0], '@s', a[1].replace(/L$/i, ''), (/L$/i.test(a[1]) || a[2] === 'levels') ? 'levels' : 'points'];
    }
    const op = a[0], p = this.player;
    if (!['add', 'set', 'query'].includes(op)) cmdFail('用法：/xp add|set|query <目标> [数量] [points|levels]');
    needPlayers(cmdTargets(ctx, a[1] || '@s'));
    const levels = (op === 'query' ? a[2] : a[3]) === 'levels';
    if (op === 'query') { ctx.say(levels ? `${cmdName(this, p)} 拥有 ${this.xpLevel()} 级经验` : `${cmdName(this, p)} 拥有 ${p.xp - this.xpTotalFor(this.xpLevel())} 点经验`, '#FFFFFF', true); return; }
    const n = cmdInt(a[2], '数量');
    const before = this.xpLevel();
    if (levels) {
      const target = op === 'add' ? Math.max(0, before + n) : Math.max(0, n), into = p.xp - this.xpTotalFor(before);
      p.xp = this.xpTotalFor(target) + Math.min(into, this.xpNeeded(target) - 1);
    } else if (op === 'add') p.xp = Math.max(0, p.xp + n);
    else { if (n > this.xpNeeded(before)) cmdFail('经验点数不能超过玩家当前等级所需的点数'); p.xp = this.xpTotalFor(before) + Math.max(0, n); }
    if (this.xpLevel() > before) Sound.ev('entity.player.levelup', p.pos, 0.75, 1);
    ctx.say(op === 'add' ? `已给予 ${cmdName(this, p)} ${n} ${levels ? '级' : '点'}经验` : `已将 ${cmdName(this, p)} 的经验${levels ? '等级' : '点数'}设为 ${n}`);
  },
  setblock(ctx, a) {
    const [x, y, z] = cmdBlockPos(ctx, a[0], a[1], a[2]), [id, meta] = cmdBlock(a[3]), mode = a[4] || 'replace', w = this.world;
    if (y < 0 || y >= HEIGHT || !cmdEnsureChunk(this, x, z)) cmdFail('该位置尚未加载');
    const old = w.getBlock(x, y, z);
    if (mode === 'keep' && old) cmdFail('无法放置方块');
    if (old === id && w.getMeta(x, y, z) === meta) cmdFail('无法放置方块');
    if (mode === 'destroy' && old) { this.dropBlockLoot(x, y, z, old, w.getMeta(x, y, z), null); this.particles.blockBreak(x, y, z, old, w.getMeta(x, y, z)); }
    cmdSetBlock(this, x, y, z, id, meta); this.flushMesh();
    ctx.say(`已更改位于 ${x}, ${y + vanillaY(this)}, ${z} 的方块`);
  },
  fill(ctx, a) {
    const A = cmdBlockPos(ctx, a[0], a[1], a[2]), B = cmdBlockPos(ctx, a[3], a[4], a[5]), [id, meta] = cmdBlock(a[6]);
    const mode = a[7] || 'replace', filter = mode === 'replace' && a[8] ? cmdBlock(a[8]) : null, w = this.world;
    const lo = A.map((v, i) => Math.min(v, B[i])), hi = A.map((v, i) => Math.max(v, B[i]));
    const vol = (hi[0] - lo[0] + 1) * (hi[1] - lo[1] + 1) * (hi[2] - lo[2] + 1), max = this.rule('max_block_modifications');
    if (vol > max) cmdFail(`指定区域内的方块太多（最大值为 ${max}，指定值为 ${vol}）`);
    if (lo[1] < 0 || hi[1] >= HEIGHT) cmdFail('该位置超出了世界的范围');
    for (let x = lo[0]; x <= hi[0]; x += 16) for (let z = lo[2]; z <= hi[2]; z += 16) if (!cmdEnsureChunk(this, x, z)) cmdFail('该位置尚未加载');
    if (!cmdEnsureChunk(this, hi[0], hi[2])) cmdFail('该位置尚未加载');
    let n = 0;
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) {
      const edge = x === lo[0] || x === hi[0] || y === lo[1] || y === hi[1] || z === lo[2] || z === hi[2];
      const old = w.getBlock(x, y, z), om = w.getMeta(x, y, z);
      let nid = id, nm = meta;
      if (mode === 'outline' && !edge) continue;
      if (mode === 'hollow' && !edge) { nid = 0; nm = 0; }
      if (mode === 'keep' && old) continue;
      if (filter && (old !== filter[0] || (a[8].includes('[') && om !== filter[1]))) continue;
      if (old === nid && om === nm) continue;
      if (mode === 'destroy' && old) this.dropBlockLoot(x, y, z, old, om, null);
      cmdSetBlock(this, x, y, z, nid, nm); n++;
    }
    this._cmdResult = n;
    if (!n) cmdFail('没有方块被填充');
    this.flushMesh();
    ctx.say(`成功填充了 ${n} 个方块`);
  },
  clone(ctx, a) {
    const A = cmdBlockPos(ctx, a[0], a[1], a[2]), B = cmdBlockPos(ctx, a[3], a[4], a[5]), D = cmdBlockPos(ctx, a[6], a[7], a[8]), w = this.world;
    const mask = a[9] || 'replace', flow = a[10] || 'normal';
    const lo = A.map((v, i) => Math.min(v, B[i])), hi = A.map((v, i) => Math.max(v, B[i])), size = hi.map((v, i) => v - lo[i] + 1);
    const vol = size[0] * size[1] * size[2], max = this.rule('max_block_modifications');
    if (vol > max) cmdFail(`指定区域内的方块太多（最大值为 ${max}，指定值为 ${vol}）`);
    if (lo[1] < 0 || hi[1] >= HEIGHT || D[1] < 0 || D[1] + size[1] > HEIGHT) cmdFail('该位置超出了世界的范围');
    for (const [x, z] of [[lo[0], lo[2]], [hi[0], hi[2]], [D[0], D[2]], [D[0] + size[0] - 1, D[2] + size[2] - 1]]) if (!cmdEnsureChunk(this, x, z)) cmdFail('该位置尚未加载');
    const overlap = [0, 1, 2].every((i) => D[i] <= hi[i] && D[i] + size[i] - 1 >= lo[i]);
    if (overlap && flow !== 'force') cmdFail('源区域和目标区域不能重叠');
    const copy = [];
    for (let x = 0; x < size[0]; x++) for (let y = 0; y < size[1]; y++) for (let z = 0; z < size[2]; z++) {
      const sx = lo[0] + x, sy = lo[1] + y, sz = lo[2] + z, id = w.getBlock(sx, sy, sz);
      if (mask === 'masked' && !id) continue;
      if (mask === 'filtered' && a[11] && id !== cmdBlock(a[11])[0]) continue;
      const be = this.blockEntities && this.blockEntities.get(`${sx},${sy},${sz}`);
      copy.push([x, y, z, id, w.getMeta(sx, sy, sz), be ? JSON.parse(JSON.stringify(be)) : null, sx, sy, sz]);
    }
    if (flow === 'move') for (const c of copy) cmdSetBlock(this, c[6], c[7], c[8], 0, 0);
    let n = 0;
    for (const [x, y, z, id, meta, be] of copy) {
      const tx = D[0] + x, ty = D[1] + y, tz = D[2] + z;
      if (ty < 0 || ty >= HEIGHT) continue;
      cmdSetBlock(this, tx, ty, tz, id, meta);
      if (be && this.blockEntities) { be.pos = [tx, ty, tz]; this.blockEntities.set(`${tx},${ty},${tz}`, be); }
      n++;
    }
    this.flushMesh();
    ctx.say(`成功复制了 ${n} 个方块`);
  },
  gamerule(ctx, a) {
    if (!a[0]) cmdFail('用法：/gamerule <规则> [值]');
    const k = RULE_ALIAS[a[0]] || stripNs(a[0]);
    if (!(k in GAME_RULES)) cmdFail('未知的游戏规则：' + a[0]);
    if (a[1] === undefined) { ctx.say(`游戏规则 ${k} 目前为：${this.rule(k)}`, '#FFFFFF', true); return; }
    const def = GAME_RULES[k];
    let v;
    if (typeof def === 'boolean') { if (a[1] !== 'true' && a[1] !== 'false') cmdFail('应为 true 或 false'); v = a[1] === 'true'; }
    else v = cmdInt(a[1], '值', 0);
    if (this.p2pGuest) cmdFail('房间的游戏规则由房主决定');
    (this.gameRules || (this.gameRules = {}))[k] = v;
    ctx.say(`游戏规则 ${k} 已被设置为：${v}`);
  },
  spawnpoint(ctx, a) {
    const p = this.player;
    const pos = a[1] !== undefined ? cmdBlockPos(ctx, a[1], a[2], a[3]) : p.pos.map(Math.floor);
    if (a[0]) needPlayers(cmdTargets(ctx, a[0]));
    p.spawn = pos; p.bedSpawn = false; if (this.dim !== 'overworld') p.spawnDim = this.dim;
    ctx.say(`已将 ${cmdName(this, p)} 的重生点设置为 (${pos[0]}, ${pos[1] + vanillaY(this)}, ${pos[2]})`);
  },
  setworldspawn(ctx, a) {
    const pos = a[0] !== undefined ? cmdBlockPos(ctx, a[0], a[1], a[2]) : this.player.pos.map(Math.floor);
    if (this.worldMeta) this.worldMeta.spawn = pos;
    ctx.say(`已将世界重生点设置为 (${pos[0]}, ${pos[1] + vanillaY(this)}, ${pos[2]})`);
  },
  say(ctx, a) { if (!a.length) cmdFail('用法：/say <消息>'); this.ui.message(`[${ctx.name || this.playerName || '玩家'}] ${a.join(' ')}`); },
  me(ctx, a) { this.ui.message(`* ${ctx.name || this.playerName || '玩家'} ${a.join(' ')}`); },
  msg(ctx, a) {
    if (a.length < 2) cmdFail('用法：/msg <玩家> <消息>');
    needPlayers(cmdTargets(ctx, a[0]));
    const t = a.slice(1).join(' ');
    this.ui.message(`你悄悄地对 ${this.playerName || '玩家'} 说：${t}`, '#AAAAAA'); this.ui.message(`${this.playerName || '玩家'} 悄悄地对你说：${t}`, '#AAAAAA');
  },
  tellraw(ctx, a) {
    needPlayers(cmdTargets(ctx, a[0]));
    const j = a.slice(1).join(' ');
    let comp; try { comp = JSON.parse(j); } catch (e) { comp = j.replace(/^"|"$/g, ''); }
    const parts = [];
    const walk = (c, color) => {
      if (c == null) return;
      if (typeof c === 'string' || typeof c === 'number' || typeof c === 'boolean') { parts.push([String(c), color]); return; }
      if (Array.isArray(c)) { c.forEach((x) => walk(x, color)); return; }
      const col = c.color && (CMD_COLORS[c.color] || (/^#[0-9a-f]{6}$/i.test(c.color) ? c.color : null)) || color;
      if (c.text !== undefined) parts.push([String(c.text), col]);
      else if (c.translate) parts.push([c.translate, col]);
      for (const x of c.extra || []) walk(x, col);
    };
    walk(comp, '#FFFFFF');
    // (one colour per line here: the first part's)
    this.ui.message(parts.map((x) => x[0]).join(''), (parts[0] && parts[0][1]) || '#FFFFFF');
  },
  title(ctx, a) {
    needPlayers(cmdTargets(ctx, a[0]));
    const ui = this.ui, op = a[1];
    const text = () => { const j = a.slice(2).join(' '); try { const c = JSON.parse(j); return typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x.text ?? x).join('') : (c.text ?? '') + (c.extra || []).map((x) => x.text ?? x).join(''); } catch (e) { return j.replace(/^"|"$/g, ''); } };
    const t = ui.titleState || (ui.titleState = { fadeIn: 10, stay: 70, fadeOut: 20 });
    if (op === 'title') { t.title = text(); t.start = this.tickCount; if (t.sub === undefined) t.sub = ''; }
    else if (op === 'subtitle') t.sub = text();
    else if (op === 'actionbar') ui.actionBar = { text: text(), t: performance.now() };
    else if (op === 'clear') { t.title = null; }
    else if (op === 'reset') { ui.titleState = { fadeIn: 10, stay: 70, fadeOut: 20 }; }
    else if (op === 'times') { t.fadeIn = cmdTime(a[2]); t.stay = cmdTime(a[3]); t.fadeOut = cmdTime(a[4]); }
    else cmdFail('用法：/title <目标> title|subtitle|actionbar|clear|reset|times …');
    ctx.say(op === 'times' ? '已更改标题显示时间' : op === 'clear' ? '已清除标题' : op === 'reset' ? '已重置标题选项' : '已显示标题');
  },
  playsound(ctx, a) {
    const s = stripNs(a[0]); if (!s) cmdFail('用法：/playsound <声音> [来源] [目标] [x y z] [音量] [音调]');
    if (a[2]) needPlayers(cmdTargets(ctx, a[2]));
    const pos = a[3] !== undefined ? cmdPos(ctx, a[3], a[4], a[5], true) : [...this.player.pos];
    const vol = a[6] !== undefined ? parseFloat(a[6]) : 1, pitch = a[7] !== undefined ? parseFloat(a[7]) : 1;
    if (!Sound.ev(s, pos, vol, pitch) && typeof SOUND_EVENTS !== 'undefined' && !SOUND_EVENTS[s]) cmdFail('未知的声音：' + s);
    ctx.say(`已向 ${cmdName(this, this.player)} 播放声音 ${s}`);
  },
  stopsound(ctx) { if (Sound.stopAll) Sound.stopAll(); ctx.say('已停止所有声音'); },
  particle(ctx, a) {
    const name = stripNs(a[0]); if (!name) cmdFail('用法：/particle <粒子> [x y z] [dx dy dz] [速度] [数量]');
    const pos = a[1] !== undefined ? cmdPos(ctx, a[1], a[2], a[3], true) : [...this.player.pos];
    const d = [a[4], a[5], a[6]].map((v) => parseFloat(v) || 0), speed = parseFloat(a[7]) || 0, count = a[8] !== undefined ? cmdInt(a[8], '数量', 0, 2000) : 1;
    const type = CMD_PARTICLES[name] || name;
    for (let i = 0; i < Math.max(1, count); i++) {
      const g2 = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8;
      this.particles.spawn(type, pos[0] + d[0] * g2(), pos[1] + d[1] * g2(), pos[2] + d[2] * g2(), (Math.random() - 0.5) * speed, (Math.random() - 0.5) * speed, (Math.random() - 0.5) * speed);
    }
    ctx.say(`正在显示粒子 ${name}`);
  },
  damage(ctx, a) {
    const ts = needTargets(cmdTargets(ctx, a[0])).filter((e) => e instanceof Living), n = parseFloat(a[1]);
    if (isNaN(n) || n < 0) cmdFail('伤害量无效');
    const type = stripNs(a[2] || 'generic'), src = { type: type === 'generic' ? 'magic' : type };
    if (a[3] === 'by' && a[4]) { const by = cmdTargets(ctx, a[4])[0]; if (by) { src.attacker = by; src.knockFrom = by.pos; } }
    for (const e of ts) e.hurt(n, src);
    ctx.say(`已对 ${ts.length === 1 ? cmdName(this, ts[0]) : ts.length + ' 个实体'} 造成 ${n} 点伤害`);
  },
  ride(ctx, a) {
    const t = needTargets(cmdTargets(ctx, a[0]))[0];
    if (a[1] === 'dismount') { if (t === this.player && t.vehicle) { t.dismount(); ctx.say(`${cmdName(this, t)} 已停止骑乘`); return; } cmdFail('该实体没有在骑乘'); }
    if (a[1] !== 'mount') cmdFail('用法：/ride <目标> mount <载具> | dismount');
    const v = needTargets(cmdTargets(ctx, a[2]))[0];
    if (t !== this.player) cmdFail('这里只有玩家能被设为骑乘');
    if (v === t) cmdFail('实体不能骑乘自己');
    t.mount(v); ctx.say(`${cmdName(this, t)} 开始骑乘 ${cmdName(this, v)}`);
  },
  tag(ctx, a) {
    const ts = needTargets(cmdTargets(ctx, a[0])), op = a[1], name = a[2];
    if (op === 'list') { const all = [...new Set(ts.flatMap((e) => [...(e.tags || [])]))]; ctx.say(all.length ? `${ts.length === 1 ? cmdName(this, ts[0]) : ts.length + ' 个实体'} 共有 ${all.length} 个标签：${all.join(', ')}` : '没有标签', '#FFFFFF', true); return; }
    if (!name) cmdFail('用法：/tag <目标> add|remove|list <名称>');
    let n = 0;
    for (const e of ts) { const s = e.tags || (e.tags = new Set()); if (op === 'add' ? !s.has(name) && s.add(name) : s.delete(name)) n++; }
    if (!n) cmdFail(op === 'add' ? '无法添加标签：目标已有此标签' : '无法移除标签：目标没有此标签');
    ctx.say(`已${op === 'add' ? '为' : '从'} ${ts.length === 1 ? cmdName(this, ts[0]) : n + ' 个实体'} ${op === 'add' ? '添加' : '移除'}标签 ${name}`);
  },
  random(ctx, a) {
    const r = a[1] || a[0]; if (!r) cmdFail('用法：/random value|roll <范围>');
    const [lo, hi] = cmdRange(r); if (!isFinite(lo) || !isFinite(hi) || hi < lo) cmdFail('无效的范围');
    const v = randInt(lo, hi);
    if (a[0] === 'roll') this.ui.message(`${this.playerName || '玩家'} 掷出了 ${v}（从 ${lo} 到 ${hi}）`); else ctx.say('随机数：' + v, '#FFFFFF', true);
  },
};
// ---- /execute 用到的原版辅助（26.4.1 ExecuteCommand）：数据路径、方块谓词、生物群系、高度图、物品/槽位、谓词、函数、秒表 ----
const EXE_DIMS = { overworld: 'overworld', the_nether: 'nether', nether: 'nether', the_end: 'end', end: 'end' };
// 维度名解析：原版三种 + 已启用数据包里的自定义维度（命名空间:名字）
function exeDimLookup(raw) {
  const s = String(raw == null ? '' : raw).trim().toLowerCase();
  if (!s) return null;
  const k = s.replace(/^minecraft:/, '');
  if (EXE_DIMS[k]) return EXE_DIMS[k];
  if (typeof DataPacks !== 'undefined' && DataPacks.dimensions) {
    const dims = DataPacks.dimensions;
    if (dims[s]) return s;
    if (dims['minecraft:' + k]) return 'minecraft:' + k;
  }
  return null;
}
const EXE_HEIGHT_KINDS = ['motion_blocking', 'motion_blocking_no_leaves', 'ocean_floor', 'world_surface'];
const EXE_STORE_TYPES = ['byte', 'short', 'int', 'long', 'float', 'double'];
const EXE_RELATIONS = ['attacker', 'controller', 'leasher', 'origin', 'owner', 'passengers', 'target', 'vehicle'];
// /execute in <维度>：网页版同一时刻只有当前维度的区块在内存里，所以先同步把游戏临时切到目标维度执行，
// 执行完立刻切回来。目标维度的世界数据还没载入过（dimData 里没有）时，/execute 会先异步 loadDimData 再重跑这条命令。
// 用栈记录每一层临时切换（嵌套的 execute in 也能正确恢复）；栈不空时 flushMesh 不重建网格，免得把别的维度的方块画进当前世界。
function exeDimEnter(g, dim) {
  const d = g.dimData && g.dimData[dim];
  if (!d) return null;
  const stack = g._exeDimStack || (g._exeDimStack = []);
  const sw = {
    dim, tp: false,
    saved: { dim: g.dim, world: g.world, entities: g.entities, blockEntities: g.blockEntities, pendingMobs: g.pendingMobs, dirtySaved: g.dirtySaved, genQueue: g.genQueue, lastCC: g._lastCC },
    ppos0: g.player ? [...g.player.pos] : null,
  };
  stack.push(sw);
  g.dim = dim; g.world = d.world; g.entities = d.entities; g.blockEntities = d.blockEntities;
  g.pendingMobs = d.pendingMobs; g.dirtySaved = d.dirtySaved; g.genQueue = []; g._lastCC = null;
  return sw;
}
function exeDimFinishPlayerTp(g, dim, dest) {
  if (g.state !== 'play' || typeof g.changeDimension !== 'function') return false;
  const place = dim === 'end' ? () => {
    try {
      if (typeof g.grant === 'function') { g.grant('story/enter_the_end'); g.grant('end/root'); }
      if (typeof g.checkAdvancements === 'function') g.checkAdvancements();
      if (typeof g.setupDragonFight === 'function') g.setupDragonFight();
    } catch (_) { }
  } : null;
  try { g.changeDimension(dim, [...dest], place); return true; } catch (e) { return false; }
}
function exeDimLeave(g, sw) {
  if (!sw) return;
  const stack = g._exeDimStack || [];
  const i = stack.indexOf(sw);
  if (i >= 0) stack.splice(i, 1);
  // 把临时切换期间改动的实体 / 方块实体 / 待生成生物写回目标维度自己的存档数据
  const d = g.dimData && g.dimData[sw.dim];
  if (d) { d.entities = g.entities; d.blockEntities = g.blockEntities; d.pendingMobs = g.pendingMobs; d.dirtySaved = g.dirtySaved; }
  const s = sw.saved;
  g.dim = s.dim; g.world = s.world; g.entities = s.entities; g.blockEntities = s.blockEntities;
  g.pendingMobs = s.pendingMobs; g.dirtySaved = s.dirtySaved; g.genQueue = s.genQueue; g._lastCC = s.lastCC;
  const p = g.player;
  const moved = !!(p && sw.ppos0 && (Math.abs(p.pos[0] - sw.ppos0[0]) > 1e-6 || Math.abs(p.pos[1] - sw.ppos0[1]) > 1e-6 || Math.abs(p.pos[2] - sw.ppos0[2]) > 1e-6));
  const wantTp = sw.tp || (moved && sw.dim !== s.dim);
  const dest = p ? [...p.pos] : null;
  if (wantTp && p && sw.ppos0) { p.pos = [...sw.ppos0]; if (p.prev) p.prev = [...sw.ppos0]; if (p.vel) p.vel = [0, 0, 0]; }
  if (stack.length) {
    // 外层还在别的维度里执行：把「把玩家送去 sw.dim」的请求交给最外层恢复完再处理
    if (wantTp && dest) { g._exeDimTpReq = { dim: sw.dim, pos: dest }; }
    return;
  }
  const req = g._exeDimTpReq || (wantTp && dest ? { dim: sw.dim, pos: dest } : null);
  g._exeDimTpReq = null;
  if (req && req.dim !== g.dim) {
    if (!exeDimFinishPlayerTp(g, req.dim, req.pos)) { if (p) p.pos = [...req.pos]; }
  }
}
const exeObjName = (s) => String(s || '').replace(/^minecraft:/, '');
const exeEye = (e) => (e && (e.eyeHeight || (e.type === 'player' ? 1.62 : 1.2))) || 1.62;

function exePathParts(path) {
  const out = [];
  String(path || '').replace(/([^.[\]]+)|\[(\d+)\]/g, (m, k, n) => { if (n !== undefined) out.push(Number(n)); else out.push(k); return m; });
  return out;
}
function exeGetPath(root, path) {
  const parts = exePathParts(path); let v = root;
  for (const k of parts) { if (v == null) return { found: false }; if (typeof v !== 'object' && typeof v !== 'function') return { found: false }; v = v[k]; if (v === undefined) return { found: false }; }
  return { found: true, value: v };
}
function exeSetPath(root, path, val) {
  const parts = exePathParts(path); if (!parts.length) return false;
  let o = root;
  for (let i = 0; i < parts.length - 1; i++) { const k = parts[i]; if (o[k] == null) o[k] = typeof parts[i + 1] === 'number' ? [] : {}; o = o[k]; }
  o[parts[parts.length - 1]] = val; return true;
}
// 实体数据视图（和 /data get entity 保持一致，/execute if data entity … 也按这个路径判断）
function exeEntityData(g, e) {
  if (typeof globalThis.dataEntityView === 'function') return globalThis.dataEntityView(g, e);
  if (e === g.player) {
    const p = g.player;
    return {
      Health: p.health, foodLevel: p.food ?? 20, XpLevel: p.xpLevel || 0, XpProgress: p.xp || 0,
      Pos: p.pos.map((v, i) => i === 1 ? v + vanillaY(g) : v), Rotation: [p.yaw * 180 / Math.PI, -p.pitch * 180 / Math.PI],
      SelectedItemSlot: p.inv.sel, CustomName: p.customName || g.playerName || '玩家',
      Inventory: p.inv.slots.map((st, i) => st ? { Slot: i, id: 'minecraft:' + ITEMS[st.id].key, Count: st.count } : null).filter(Boolean),
    };
  }
  return { CustomName: e.customName || e.type || 'entity', Health: e.health, Pos: [...e.pos], Rotation: [(e.yaw || 0) * 180 / Math.PI, -(e.pitch || 0) * 180 / Math.PI], UUID: e.uuid };
}
function exeBlockEntity(g, x, y, z) { return (g.blockEntities && g.blockEntities.get(x + ',' + y + ',' + z)) || null; }
function exeHolderName(g, e) { return cmdName(g, e); }
function exeScore(g, name, o) { const p = g.scoreboard && g.scoreboard.players && g.scoreboard.players[name]; return p && p[o] !== undefined ? p[o] : 0; }

// 方块谓词：id 或 #标签，[] 里只写要检查的属性（不写的属性不比较）
function exeBlockPred(w) {
  let q = String(w || '').trim(), propsPart = '';
  const br = q.indexOf('[');
  if (br >= 0) { propsPart = q.slice(br); q = q.slice(0, br); if (!propsPart.endsWith(']')) propsPart += ']'; }
  q = q.replace(/^minecraft:/, '');
  const props = {};
  if (propsPart) for (const kv of propsPart.slice(1, -1).split(',')) { const [k, v] = kv.split('=').map((s) => s.trim()); if (k && v !== undefined) props[k] = v; }
  if (q[0] === '#') {
    const tag = q.slice(1), ids = new Set();
    const bt = self.BLOCK_TAGS && self.BLOCK_TAGS[tag];
    if (bt) for (const k of [].concat(bt)) { const kk = String(k).replace(/^minecraft:/, ''); const id = kk === 'air' || kk === 'cave_air' || kk === 'void_air' ? 0 : BID[kk]; if (id !== undefined) ids.add(id); }
    if (typeof DataPacks !== 'undefined' && DataPacks.enabled) for (const p of DataPacks.enabled()) {
      const t = p.blockTags && (p.blockTags['minecraft:' + tag] || p.blockTags[tag]);
      if (t) for (const k of [].concat(t)) { const kk = String(k).replace(/^minecraft:/, ''); if (kk[0] === '#') continue; const id = kk === 'air' ? 0 : BID[kk]; if (id !== undefined) ids.add(id); }
    }
    if (!ids.size) cmdFail('未知的方块标签：#' + tag);
    return { ids, props };
  }
  const id = q === 'air' || q === 'cave_air' || q === 'void_air' ? 0 : (BID[q] ?? (typeof STATE_ALIAS !== 'undefined' ? BID[STATE_ALIAS[q]] : undefined));
  if (id === undefined) cmdFail('未知的方块：' + q);
  return { ids: new Set([id]), props };
}
function exeBlockMatch(g, x, y, z, pred) {
  const w = g.world;
  if (y < 0 || y >= HEIGHT) return false;
  if (!w.isLoaded(x, z) && !cmdEnsureChunk(g, x, z)) return false;
  const id = w.getBlock(x, y, z);
  if (!pred.ids.has(id)) return false;
  for (const k in pred.props) {
    const b = BLOCKS[id], st = b && b.states && b.states[w.getMeta(x, y, z)];
    if (!st || String(st[k]) !== pred.props[k]) return false;
  }
  return true;
}
// /execute if blocks：两个长方体逐个方块比 id 和方块状态
function exeBlocksMatch(g, s, e, d, masked) {
  const w = g.world;
  const sx = e[0] - s[0] + 1, sy = e[1] - s[1] + 1, sz = e[2] - s[2] + 1;
  if (sx <= 0 || sy <= 0 || sz <= 0) cmdFail('比较区域的结束坐标要在开始坐标之后');
  const vol = sx * sy * sz;
  if (vol > 32768) cmdFail(`比较区域太大：${vol} 格（最多 32768 格）`);
  for (const p of [s, e, d, [d[0] + sx - 1, d[1] + sy - 1, d[2] + sz - 1], [s[0], s[1], e[2]], [d[0], d[1] + sy - 1, d[2] + sz - 1]]) cmdEnsureChunk(g, p[0], p[2]);
  for (let dy = 0; dy < sy; dy++) for (let dz = 0; dz < sz; dz++) for (let dx = 0; dx < sx; dx++) {
    const x1 = s[0] + dx, y1 = s[1] + dy, z1 = s[2] + dz;
    const a1 = w.getBlock(x1, y1, z1);
    if (masked && !a1) continue; // masked：源区域里的空气不比较
    const x2 = d[0] + dx, y2 = d[1] + dy, z2 = d[2] + dz;
    if (a1 !== w.getBlock(x2, y2, z2)) return false;
    if (a1 && w.getMeta(x1, y1, z1) !== w.getMeta(x2, y2, z2)) return false;
  }
  return true;
}
// 生物群系：区块里的群系 id → VBIOME 名字；标签用 WG_DATA.biome_tags
function exeBiomeName(g, x, z) {
  const w = g.world;
  let ch = w.getChunk ? w.getChunk(x >> 4, z >> 4) : null;
  if (!ch) { if (!cmdEnsureChunk(g, x, z)) return null; ch = w.getChunk(x >> 4, z >> 4); }
  if (!ch || !ch.biome) return null;
  const idx = ch.biome[((z & 15) << 4) | (x & 15)];
  // 原版地形（gen2）群系 id 从 VB_BASE(32) 起；经典/超平坦/单一群系/下界/末地用的是旧版 0..14 的 BI 编号
  if (idx < 32) return EXE_LEGACY_BIOMES[idx] || null;
  const vb = typeof VBIOME !== 'undefined' && VBIOME[idx];
  if (vb) return vb.name;
  const D = self.WG_DATA;
  if (D && D.biome_order && typeof VB_BASE !== 'undefined' && D.biome_order[idx - VB_BASE]) return D.biome_order[idx - VB_BASE];
  return null;
}
// 旧版群系编号（world.js 的 BI）：群系中文名不可用时也能被 /execute if biome 识别
const EXE_LEGACY_BIOMES = ['ocean', 'beach', 'plains', 'forest', 'birch_forest', 'taiga', 'snowy_plains', 'desert', 'windswept_hills', 'river', 'frozen_peaks', 'frozen_ocean', 'nether_wastes', 'the_end', 'the_void'];
function exeBiomeMatchName(name, want) {
  if (!name) return false;
  want = String(want || '').replace(/^minecraft:/, '');
  if (want[0] === '#') {
    const D = self.WG_DATA, out = new Set();
    const add = (t, depth) => {
      if (depth > 4) return;
      t = String(t || '').replace(/^minecraft:/, '');
      const v = D && D.biome_tags && D.biome_tags[t]; if (!v) return;
      for (let x of [].concat(v)) { x = String(x).replace(/^minecraft:/, ''); if (x[0] === '#') add(x.slice(1), depth + 1); else out.add(x); }
    };
    add(want.slice(1), 0);
    if (!out.size) {
      // WG_DATA.biome_tags 还没加载时兜底：三个最常用的维度群系标签
      const NETHER_B = ['nether_wastes', 'crimson_forest', 'warped_forest', 'soul_sand_valley', 'basalt_deltas'];
      const END_B = ['the_end', 'end_highlands', 'end_midlands', 'small_end_islands', 'end_barrens'];
      const tag = want.slice(1).replace(/^minecraft:/, '');
      if (tag === 'is_nether') return NETHER_B.includes(name);
      if (tag === 'is_end') return END_B.includes(name);
      if (tag === 'is_overworld') return !NETHER_B.includes(name) && !END_B.includes(name) && name !== 'the_void';
    }
    return out.has(name);
  }
  return want === name;
}
// 高度图（内部 y；返回最上面那一格的上一格 y，和原版 getHeightmapPos 一致）
function exeHeight(g, x, z, kind) {
  const w = g.world;
  if (!w.isLoaded(x, z) && !cmdEnsureChunk(g, x, z)) return null;
  if (kind === 'world_surface') {
    for (let y = HEIGHT - 1; y >= 0; y--) if (w.getBlock(x, y, z)) return y + 1;
    return 0;
  }
  for (let y = HEIGHT - 1; y >= 0; y--) {
    const id = w.getBlock(x, y, z); if (!id) continue;
    const b = BLOCKS[id]; if (!b) continue;
    const key = b.key || '';
    if (kind === 'ocean_floor') { if (b.solid) return y + 1; continue; }
    const fluid = key === 'water' || key === 'lava';
    if (kind === 'motion_blocking') { if (b.solid || fluid) return y + 1; continue; }
    if (kind === 'motion_blocking_no_leaves') { if ((b.solid || fluid) && !/leaves$/.test(key)) return y + 1; continue; }
  }
  return 0;
}
// 实体关系（/execute on）
function exeRelation(g, e, rel) {
  if (!e) return [];
  let r = [];
  if (rel === 'owner') r = e.owner ? [e.owner] : [];
  else if (rel === 'leasher') r = e.leashHolder ? [e.leashHolder] : [];
  else if (rel === 'target') r = e.target ? [e.target] : [];
  else if (rel === 'attacker') r = [e.lastHurtBy || e.lastAttacker].filter(Boolean);
  else if (rel === 'vehicle') r = e.vehicle ? [e.vehicle] : [];
  else if (rel === 'passengers') r = e.rider ? [e.rider] : [];
  else if (rel === 'controller') r = (e.isVehicle && e.rider) ? [e.rider] : [];
  else if (rel === 'origin') r = e.origin ? [e.origin] : [];
  return r.filter((x) => x && !x.dead && !(x.deathTime > 0));
}
// /execute summon：生成实体并把它当成新的执行者
function exeSpawn(g, t, pos) {
  let e = null;
  if (t === 'tnt') e = new PrimedTNT(g, Math.floor(pos[0]), pos[1], Math.floor(pos[2]));
  else if (t === 'ender_dragon') e = new EnderDragon(g, pos[0], pos[1], pos[2]);
  else if (MOB_TYPES[t]) { e = createMob(g, t, pos[0], pos[1], pos[2]); if (e) e.persistent = true; }
  if (e) g.addEntity(e);
  return e;
}
// 槽位范围：0-8 / 0..8 / * / 单个数字
function exeSlotRange(r, fn) {
  if (r === '*') { const out = []; for (let i = 0; i < 64; i++) { const v = fn(i); if (v === undefined) break; out.push(v); } return out.length ? out : null; }
  const m = /^(\d+)(?:-|\.\.)(\d+)$/.exec(r);
  if (m) { const a = +m[1], b = +m[2]; if (b < a || b - a > 255) return null; const out = []; for (let i = a; i <= b; i++) { const v = fn(i); if (v === undefined) return null; out.push(v); } return out; }
  if (/^\d+$/.test(r)) { const v = fn(+r); return v === undefined ? null : [v]; }
  return null;
}
// 实体槽位（玩家：hotbar / inventory / armor / weapon；容器方块：container）
function exeEntitySlots(g, e, spec) {
  spec = String(spec || '').toLowerCase();
  const inv = e && e.inv && e.inv.slots ? e.inv.slots : null;
  if (!inv) return null;
  const sel = e.inv.sel || 0;
  const get = (i) => (i >= 0 && i < inv.length ? (inv[i] || null) : undefined);
  let m;
  if (spec === '*') return exeSlotRange('*', (i) => (i <= 40 ? (get(i) === undefined ? null : get(i)) : undefined));
  if (spec === 'weapon.*') return [get(sel) === undefined ? null : get(sel), get(40) === undefined ? null : get(40)];
  if (spec === 'armor.*') return [36, 37, 38, 39].map(get);
  if (spec === 'weapon.mainhand') return [get(sel) === undefined ? null : get(sel)];
  if (spec === 'weapon.offhand') { const v = get(40); return v === undefined ? null : [v]; }
  if (spec === 'armor.head') { const v = get(36); return v === undefined ? null : [v]; }
  if (spec === 'armor.chest') { const v = get(37); return v === undefined ? null : [v]; }
  if (spec === 'armor.legs') { const v = get(38); return v === undefined ? null : [v]; }
  if (spec === 'armor.feet') { const v = get(39); return v === undefined ? null : [v]; }
  if (spec === 'armor.body') return null;
  if ((m = /^hotbar\.(.+)$/.exec(spec))) return exeSlotRange(m[1], (i) => (i >= 0 && i <= 8 ? (get(i) === undefined ? null : get(i)) : undefined));
  if ((m = /^inventory\.(.+)$/.exec(spec))) return exeSlotRange(m[1], (i) => (i >= 0 && i <= 26 ? (get(9 + i) === undefined ? null : get(9 + i)) : undefined));
  if ((m = /^container\.(.+)$/.exec(spec))) return exeSlotRange(m[1], (i) => (i >= 0 && i <= 26 ? (get(i) === undefined ? null : get(i)) : undefined));
  return null;
}
function exeBlockSlots(g, p, spec) {
  spec = String(spec || '').toLowerCase();
  const m = /^container\.(.+)$/.exec(spec); if (!m) return null;
  const be = exeBlockEntity(g, p[0], p[1], p[2]); if (!be) return null;
  const slots = be.slots || new Array(27).fill(null);
  return exeSlotRange(m[1], (i) => (i >= 0 && i < slots.length ? (slots[i] || null) : undefined));
}
// 物品谓词：* / #标签 / minecraft:id，可带 [count=…] 和 [custom_name=…]
function exeStackMatch(g, st, pred) {
  if (!st) return false;
  pred = String(pred || '').trim(); if (!pred) return false;
  if (pred === '*') return true;
  let filters = '';
  const bi = pred.indexOf('[');
  if (bi >= 0) { filters = pred.slice(bi); pred = pred.slice(0, bi); }
  pred = pred.replace(/^minecraft:/, '');
  const key = (ITEMS[st.id] && ITEMS[st.id].key) || st.key;
  if (pred[0] === '#') {
    const tag = pred.slice(1); let hit = false;
    const T = (typeof TAGS !== 'undefined' && TAGS[tag]) || (self.BLOCK_TAGS && self.BLOCK_TAGS[tag]) || [];
    for (const k of [].concat(T)) if (String(k).replace(/^minecraft:/, '') === key) { hit = true; break; }
    if (!hit && typeof DataPacks !== 'undefined' && DataPacks.enabled) for (const p of DataPacks.enabled()) {
      const t = p.tags && (p.tags['minecraft:' + tag] || p.tags[tag]);
      if (t && [].concat(t).some((k) => String(k).replace(/^minecraft:/, '') === key)) { hit = true; break; }
    }
    if (!hit) return false;
  } else if (key !== pred) return false;
  if (filters) {
    const cm = /(?:^|[,\[])count=(?:(\d+)(?:\.\.(\d*))?|\.\.(\d+))/.exec(filters);
    if (cm) {
      const c = st.count || 1;
      const lo = cm[1] !== undefined ? +cm[1] : 1;
      const hi = cm[2] !== undefined ? (cm[2] === '' ? Infinity : +cm[2]) : (cm[3] !== undefined ? +cm[3] : lo);
      if (c < lo || c > hi) return false;
    }
    const nm = /custom_name=(?:"([^"]*)"|'([^']*)')/.exec(filters);
    if (nm && (st.name || '') !== (nm[1] || nm[2])) return false;
  }
  return true;
}
function exeCountItems(g, slots, pred) {
  let n = 0;
  for (const st of slots) if (st && exeStackMatch(g, st, pred)) n += st.count || 1;
  return n;
}
// 数据包谓词（predicates/*.json 的常用条件）
function exeFindPred(g, id) {
  if (typeof DataPacks === 'undefined' || !DataPacks.enabled) return null;
  for (const p of DataPacks.enabled()) {
    const pr = p.pred || {};
    const hit = pr[id] || pr['minecraft:' + id] || pr[stripNs(id)];
    if (hit) return hit;
  }
  return null;
}
function exeLocCheck(g, c, pred) {
  if (!pred || typeof pred !== 'object') return true;
  if (pred.position) {
    const pos = [c.pos[0], c.pos[1] + vanillaY(g), c.pos[2]];
    const ax = [['x', 0], ['y', 1], ['z', 2]];
    for (const [k, i] of ax) {
      const r = pred.position[k]; if (r === undefined) continue;
      const mn = r.min ?? -Infinity, mx = r.max ?? Infinity;
      if (!(pos[i] >= mn - 1e-9 && pos[i] <= mx + 1e-9)) return false;
    }
  }
  if (pred.biomes !== undefined) {
    const name = exeBiomeName(g, Math.floor(c.pos[0]), Math.floor(c.pos[2]));
    if (![].concat(pred.biomes).some((b) => exeBiomeMatchName(name, b))) return false;
  }
  if (pred.dimension !== undefined) { const d = exeDimLookup(pred.dimension); if (d && d !== g.dim) return false; }
  return true;
}
function exeEntityProps(g, c, a) {
  const which = a.entity === undefined ? 'this' : String(a.entity);
  const e = which === 'this' ? c.entity : null;
  if (!e) return false;
  const pr = a.predicate || {};
  if (pr.type !== undefined && cmdType(e) !== stripNs(pr.type)) return false;
  if (pr.type_specific) return false;
  if (pr.nbt) return false; // 网页版不解析 NBT 条件（当不通过处理）
  if (pr.flags) {
    for (const f in pr.flags) {
      const want = !!pr.flags[f]; let got;
      if (f === 'is_on_fire') got = (e.fire || 0) > 0;
      else if (f === 'is_sneaking') got = !!e.sneaking;
      else if (f === 'is_sprinting') got = !!e.sprinting;
      else if (f === 'is_in_water') got = !!e.inWater;
      else if (f === 'is_baby') got = !!e.baby;
      else return false;
      if (got !== want) return false;
    }
  }
  return true;
}
function exeEntityScores(g, c, a) {
  const e = a.entity === 'this' || a.entity === undefined ? c.entity : null;
  if (!e || !a.scores) return false;
  const name = cmdName(g, e);
  for (const o in a.scores) {
    const rg = a.scores[o], v = exeScore(g, name, o.replace(/^minecraft:/, ''));
    const mn = typeof rg === 'number' ? rg : (rg.min ?? -Infinity), mx = typeof rg === 'number' ? rg : (rg.max ?? Infinity);
    if (v < mn || v > mx) return false;
  }
  return true;
}
function exePredCond(g, c, type, a) {
  switch (type) {
    case 'inverted': return !exePredJson(g, c, a.term);
    case 'any_of': return Array.isArray(a.terms) && a.terms.some((q) => exePredJson(g, c, q));
    case 'all_of': return Array.isArray(a.terms) && a.terms.every((q) => exePredJson(g, c, q));
    case 'random_chance': return Math.random() < Number(a.chance);
    case 'location_check': return exeLocCheck(g, c, a.predicate || {});
    case 'entity_properties': return exeEntityProps(g, c, a);
    case 'time_check': {
      let t = g.worldTime % 24000; if (t < 0) t += 24000;
      if (a.period) t %= a.period;
      const rg = a.value || {};
      const mn = typeof rg === 'number' ? rg : (rg.min ?? -Infinity), mx = typeof rg === 'number' ? rg : (rg.max ?? Infinity);
      return t >= mn && t <= mx;
    }
    case 'weather_check':
      return (a.raining === undefined || ((g.weather || 0) > 0) === !!a.raining) && (a.thundering === undefined || !!g.thunder === !!a.thundering);
    case 'value_check': {
      const n = Number(a.value); const rg = a.range || {};
      return !isNaN(n) && n >= (rg.min ?? -Infinity) && n <= (rg.max ?? Infinity);
    }
    case 'entity_scores': return exeEntityScores(g, c, a);
    default: return false;
  }
}
function exePredJson(g, c, p) {
  if (p == null) return false;
  if (Array.isArray(p)) return p.every((q) => exePredJson(g, c, q));
  if (typeof p !== 'object') return false;
  if (p.condition !== undefined) {
    const a = { ...p }; delete a.condition;
    return exePredCond(g, c, stripNs(p.condition), a);
  }
  for (const k in p) if (!exePredCond(g, c, k, p[k])) return false;
  return true;
}
// 数据包函数：支持 /return（返回栈），位置/朝向/执行者跟着 /execute 分支走
const exeFnFrames = [];
function exeFindFn(g, raw) {
  const key = String(raw || '').replace(/^minecraft:/, '');
  if (!key) return null;
  if (typeof DataPacks !== 'undefined' && DataPacks.enabled) {
    for (const p of DataPacks.enabled()) if (p.fns && p.fns[key]) return { lines: p.fns[key], key };
    for (const p of DataPacks.enabled()) if (p.fns && p.fns['minecraft:' + key]) return { lines: p.fns['minecraft:' + key], key };
  }
  const n = stripNs(key), f = g.functions && g.functions[n];
  if (f) return { lines: Array.isArray(f) ? f : [f], key: n };
  return null;
}
function exeRunFunction(g, raw, c, io) {
  const f = exeFindFn(g, raw);
  if (!f) return { ran: false, value: 0, reason: '找不到函数「' + raw + '」（数据包里没有，或者不是启用状态）' };
  if (exeFnFrames.length >= 32) { io.say('函数调用太深（超过 32 层），已停下', '#FF5555', true); return { ran: true, value: 0 }; }
  const frame = { returned: false, value: 0 };
  exeFnFrames.push(frame);
  try {
    const src = {
      pos: [...c.pos], rot: [...c.rot], entity: c.entity, name: c.name, fn: f.key,
      say: (m, always) => io.say(m, '#AAAAAA', always),
      fail: (m) => io.fail(m),
    };
    for (const line of f.lines) {
      cmdExec(g, line[0] === '/' ? line : '/' + line, src);
      if (frame.returned) break;
    }
  } finally { exeFnFrames.pop(); }
  return { ran: true, value: frame.returned ? frame.value : 0, returned: frame.returned };
}
// /execute store 写回：计分板 / Boss 条 / storage / 方块实体 / 实体
function exeCastNum(v, t) {
  if (t === 'float') return Math.fround(v);
  if (t === 'double') return v;
  let n = Math.trunc(v);
  if (t === 'byte') n = (n << 24) >> 24;
  else if (t === 'short') n = (n << 16) >> 16;
  return n;
}
function exeSetEntity(g, e, path, v) {
  if (typeof globalThis.dataEntitySetPath === 'function' && globalThis.dataEntitySetPath(g, e, path, v)) return;
  const isP = e === g.player || e.type === 'player';
  if (path === 'Health') { if ('health' in e) { e.health = Math.max(0, Math.min(e.maxHealth || 20, v)); return; } }
  if (path === 'CustomName') { e.customName = String(v); return; }
  if (isP) {
    if (path === 'foodLevel') { e.food = Math.max(0, Math.min(20, Math.trunc(v))); return; }
    if (path === 'XpLevel') { e.xpLevel = Math.max(0, Math.trunc(v)); return; }
    if (path === 'SelectedItemSlot') { if (e.inv) e.inv.sel = Math.max(0, Math.min(8, Math.trunc(v))); return; }
    const pm = /^Pos\[([012])\]$/.exec(path);
    if (pm && e.pos) { const i = +pm[1]; e.pos[i] = i === 1 ? v - vanillaY(g) : v; if (e.prev) e.prev[i] = e.pos[i]; return; }
  }
  cmdFail('网页端暂不支持写入实体数据路径「' + path + '」');
}

// /execute：按原版 26.4.1 ExecuteCommand 补齐全部子命令：
//   as / at / positioned (坐标 | as | over) / rotated (角度 | as) / facing (坐标 | entity) / align / anchored / in /
//   on / summon / if|unless (block biome blocks data dimension entity function items loaded predicate score stopwatch) /
//   store (result|success) score|bossbar|block|entity|storage / run；也支持只写条件不接 run 的 /execute if …
CMD_RUN.execute = function (ctx, a) {
  const g = this;
  const say = (m, color, always) => ctx.say(m, color, always);
  const bctx = (c) => ({ g, pos: c.pos, rot: c.rot, entity: c.entity, name: c.name, src: ctx.src, say });
  const targetsOf = (c, sel) => { try { return cmdTargets(bctx(c), sel); } catch (e) { if (e instanceof CmdError) return []; throw e; } };
  // 每个分支：位置 pos、朝向 rot、执行者 entity、锚点 anchor、待应用的 store 列表
  let list = [{ pos: [...ctx.pos], rot: [...ctx.rot], entity: ctx.entity, name: ctx.name, anchor: 'feet', stores: [] }];
  let i = 0, hasTest = false, swapDim = null; // swapDim：/execute in 临时切换到的维度（见 exeDimEnter）
  const dropIfNone = () => { if (!list.length && i < a.length) { g._cmdResult = 0; g._cmdOk = false; return true; } return false; };
  // 把 store 的值按原版规则写回
  const applyStore = (st, c, ok, result) => {
    const raw = st.kind === 'success' ? (ok ? 1 : 0) : result;
    const val = raw * (st.scale === undefined ? 1 : st.scale);
    if (st.type === 'score') {
      const S = g.scoreboard || (g.scoreboard = { objectives: {}, players: {}, display: {} });
      const o = exeObjName(st.obj);
      if (!S.objectives[o]) cmdFail('未知的计分项：' + st.obj);
      const names = st.sel[0] === '@' ? targetsOf(c, st.sel).map((e) => exeHolderName(g, e)) : [st.sel];
      for (const n of names) { (S.players[n] || (S.players[n] = {}))[o] = Math.trunc(val); }
      return;
    }
    if (st.type === 'bossbar') {
      const b = g.bossBars && g.bossBars[st.id];
      if (!b) cmdFail('未知的 Boss 条：' + st.id);
      if (st.what === 'value') b.value = Math.max(0, Math.min(b.max || 100, Math.trunc(val)));
      else { b.max = Math.max(1, Math.trunc(val)); if (b.value > b.max) b.value = b.max; }
      return;
    }
    const v = exeCastNum(val, st.dtype);
    if (st.type === 'storage') {
      const D = g.dataStorage || (g.dataStorage = {});
      exeSetPath(D[st.id] || (D[st.id] = {}), st.path, v);
      return;
    }
    if (st.type === 'block') {
      const p = cmdBlockPos(bctx(c), st.pos[0], st.pos[1], st.pos[2]);
      const be = exeBlockEntity(g, p[0], p[1], p[2]);
      if (!be) cmdFail('这个位置没有方块实体数据（不是箱子、命令方块之类）');
      const sp = String(st.path || '').trim();
      if (/^Items(?=$|[.\[])/.test(sp) && typeof globalThis.blockDataView === 'function') {
        const view = globalThis.blockDataView(be); exeSetPath(view, sp, v); globalThis.blockDataApply(be, view, 'Items');
      } else exeSetPath(be, sp, v);
      return;
    }
    if (st.type === 'entity') {
      const e = targetsOf(c, st.sel)[0];
      if (!e) cmdFail('未找到实体：' + st.sel);
      exeSetEntity(g, e, st.path, v);
      return;
    }
  };
  try {
  while (i < a.length) {
    const w = a[i];
    if (w === 'as') {
      const sel = a[i + 1]; if (!sel) cmdFail('/execute as 缺少目标');
      list = list.flatMap((c) => targetsOf(c, sel).map((e) => ({ ...c, entity: e, name: cmdName(g, e) })));
      if (!list.length) return;
      i += 2;
    } else if (w === 'at') {
      const sel = a[i + 1]; if (!sel) cmdFail('/execute at 缺少目标');
      // 原版：at 只改位置/朝向，不改执行者（@s 还是原来的实体）
      list = list.flatMap((c) => targetsOf(c, sel).map((e) => {
        const pos = [...e.pos]; if (c.anchor === 'eyes') pos[1] += exeEye(e);
        return { ...c, pos, rot: [e.yaw || 0, e.pitch || 0] };
      }));
      if (!list.length) return;
      i += 2;
    } else if (w === 'positioned') {
      const sub = a[i + 1];
      if (sub === 'as') {
        const sel = a[i + 2]; if (!sel) cmdFail('/execute positioned as 缺少目标');
        list = list.flatMap((c) => targetsOf(c, sel).map((e) => ({ ...c, pos: [...e.pos] })));
        if (!list.length) return;
        i += 3;
      } else if (sub === 'over') {
        const hm = a[i + 2];
        if (!EXE_HEIGHT_KINDS.includes(hm)) cmdFail('/execute positioned over 需要高度图：' + EXE_HEIGHT_KINDS.join(' / '));
        list = list.flatMap((c) => { const h = exeHeight(g, Math.floor(c.pos[0]), Math.floor(c.pos[2]), hm); if (h === null) return []; const pos = [...c.pos]; pos[1] = h; return [{ ...c, pos }]; });
        if (!list.length) return;
        i += 3;
      } else {
        if (i + 3 >= a.length) cmdFail('/execute positioned 需要 x y z');
        const xs = [a[i + 1], a[i + 2], a[i + 3]];
        list = list.map((c) => ({ ...c, pos: cmdPos(bctx(c), xs[0], xs[1], xs[2]) }));
        i += 4;
      }
    } else if (w === 'rotated') {
      const sub = a[i + 1];
      if (sub === 'as') {
        const sel = a[i + 2]; if (!sel) cmdFail('/execute rotated as 缺少目标');
        list = list.flatMap((c) => targetsOf(c, sel).map((e) => ({ ...c, rot: [e.yaw || 0, e.pitch || 0] })));
        if (!list.length) return;
        i += 3;
      } else {
        if (i + 2 >= a.length) cmdFail('/execute rotated 需要 yaw pitch');
        const rw = [a[i + 1], a[i + 2]];
        list = list.map((c) => {
          const cur = [180 - c.rot[0] * 180 / Math.PI, -c.rot[1] * 180 / Math.PI]; // 当前朝向的原版角度
          const vals = rw.map((t, k) => (t[0] === '~' ? cur[k] + (parseFloat(t.slice(1)) || 0) : parseFloat(t)));
          if (vals.some((v) => isNaN(v))) cmdFail('/execute rotated 的角度无效');
          return { ...c, rot: [Math.PI - vals[0] * Math.PI / 180, -vals[1] * Math.PI / 180] };
        });
        i += 3;
      }
    } else if (w === 'anchored') {
      const k = a[i + 1];
      if (k !== 'eyes' && k !== 'feet') cmdFail('/execute anchored 需要 eyes 或 feet');
      list = list.map((c) => {
        const d = (k === 'eyes' ? 1 : 0) - (c.anchor === 'eyes' ? 1 : 0);
        const pos = [...c.pos]; if (d) pos[1] += d * exeEye(c.entity);
        return { ...c, pos, anchor: k };
      });
      i += 2;
    } else if (w === 'align') {
      const axes = String(a[i + 1] || '');
      if (!/^[xyz]+$/.test(axes)) cmdFail('/execute align 需要 x / y / z / xz 这样的轴');
      list = list.map((c) => {
        const pos = [...c.pos];
        for (const ax of axes) { const n = ax === 'x' ? 0 : ax === 'y' ? 1 : 2; pos[n] = Math.floor(pos[n]); }
        return { ...c, pos };
      });
      i += 2;
    } else if (w === 'facing') {
      const j0 = i + 1;
      if (a[j0] === 'entity') {
        const sel = a[j0 + 1]; if (!sel) cmdFail('/execute facing entity 缺少目标');
        const anchor = a[j0 + 2];
        if (anchor !== undefined && anchor !== 'eyes' && anchor !== 'feet') cmdFail('/execute facing entity 的目标锚点只能是 eyes 或 feet');
        const end = anchor !== undefined ? j0 + 3 : j0 + 2;
        list = list.flatMap((c) => targetsOf(c, sel).map((e) => {
          const tx = e.pos[0], ty = e.pos[1] + (anchor === 'eyes' ? exeEye(e) : 0), tz = e.pos[2];
          const dx = tx - c.pos[0], dy = ty - c.pos[1], dz = tz - c.pos[2];
          return { ...c, rot: [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz) || 1e-6)] };
        }));
        if (!list.length) return;
        i = end;
      } else {
        if (j0 + 2 >= a.length) cmdFail('/execute facing 需要坐标');
        const xs = [a[j0], a[j0 + 1], a[j0 + 2]];
        list = list.map((c) => {
          const p = cmdPos(bctx(c), xs[0], xs[1], xs[2]);
          const dx = p[0] - c.pos[0], dy = p[1] - c.pos[1], dz = p[2] - c.pos[2];
          return { ...c, rot: [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz) || 1e-6)] };
        });
        i = j0 + 3;
      }
    } else if (w === 'in') {
      const d = exeDimLookup(a[i + 1]);
      if (!d) cmdFail('/execute in 需要维度名：overworld / the_nether / the_end，或数据包自定义维度如 opusmc:aurora_hall');
      if (!g.dimData || !g.dimData[d]) {
        // 这个维度的世界数据还没载入过：先异步载入，载入好了按同样的参数重跑整条 /execute
        const cn = ((typeof DIM_CN !== 'undefined' && DIM_CN[d]) || ({ overworld: '主世界', nether: '下界', end: '末地' }[d]) || d);
        if ((g._exeInLoading || {})[d]) cmdFail('正在载入' + cn + '，请稍候再试');
        (g._exeInLoading || (g._exeInLoading = {}))[d] = true;
        const requote = (t) => /\s/.test(t) ? '"' + String(t).replace(/"/g, '\\"') + '"' : t;
        const full = a.map(requote).join(' ');
        const src2 = {
          pos: [...ctx.pos], rot: [...ctx.rot], entity: ctx.entity, name: ctx.name,
          say: (m, always) => ctx.say(m, '#AAAAAA', !!always),
          fail: (m) => ctx.say(m, '#FF5555', true),
        };
        say('正在载入' + cn + '并执行…', '#AAAAAA', true);
        g.loadDimData(d).then(() => {
          delete g._exeInLoading[d];
          g._cmdOk = true;
          cmdExec(g, '/execute ' + full, src2);
        }, (e) => {
          delete g._exeInLoading[d];
          src2.fail('载入' + cn + '失败：' + ((e && e.message) || e));
        });
        g._cmdResult = 0; g._cmdOk = true;
        return;
      }
      if (swapDim) {
        if (d !== swapDim.dim) {
          const real = swapDim.saved.dim;
          exeDimLeave(g, swapDim); swapDim = null;
          if (d !== real) swapDim = exeDimEnter(g, d);
        }
      } else if (d !== g.dim) {
        swapDim = exeDimEnter(g, d);
      }
      i += 2;
    } else if (w === 'on') {
      const rel = a[i + 1];
      if (!EXE_RELATIONS.includes(rel)) cmdFail('/execute on 需要关系：' + EXE_RELATIONS.join(' / '));
      list = list.flatMap((c) => exeRelation(g, c.entity, rel).map((e) => ({ ...c, entity: e, name: cmdName(g, e) })));
      if (!list.length) return;
      i += 2;
    } else if (w === 'summon') {
      const t = exeObjName(a[i + 1]); if (!t) cmdFail('/execute summon 需要实体名');
      list = list.map((c) => {
        const e = exeSpawn(g, t, c.pos);
        if (!e) cmdFail('无法召唤实体：' + t);
        return { ...c, entity: e, name: cmdName(g, e) };
      });
      i += 2;
    } else if (w === 'store') {
      const kind = a[i + 1];
      if (kind !== 'result' && kind !== 'success') cmdFail('/execute store 需要 result 或 success');
      const type = a[i + 2];
      let st = null, j = i + 3;
      if (type === 'score') {
        const sel = a[j], obj = a[j + 1]; if (!sel || !obj) cmdFail('/execute store ' + kind + ' score 需要 目标 和 计分项');
        st = { kind, type, sel, obj }; j += 2;
      } else if (type === 'bossbar') {
        const id = exeObjName(a[j]), what = a[j + 1];
        if (!id || (what !== 'value' && what !== 'max')) cmdFail('/execute store ' + kind + ' bossbar 需要 <id> value 或 max');
        st = { kind, type, id, what }; j += 2;
      } else if (type === 'block') {
        const path = a[j + 3], dt = a[j + 4], scale = parseFloat(a[j + 5]);
        if (a[j] === undefined || a[j + 1] === undefined || a[j + 2] === undefined || !path || !EXE_STORE_TYPES.includes(dt) || isNaN(scale))
          cmdFail('/execute store ' + kind + ' block <x> <y> <z> <路径> <byte|short|int|long|float|double> <倍率>');
        st = { kind, type, pos: [a[j], a[j + 1], a[j + 2]], path, dtype: dt, scale }; j += 6;
      } else if (type === 'entity') {
        const sel = a[j], path = a[j + 1], dt = a[j + 2], scale = parseFloat(a[j + 3]);
        if (!sel || !path || !EXE_STORE_TYPES.includes(dt) || isNaN(scale))
          cmdFail('/execute store ' + kind + ' entity <目标> <路径> <byte|short|int|long|float|double> <倍率>');
        st = { kind, type, sel, path, dtype: dt, scale }; j += 4;
      } else if (type === 'storage') {
        const id = exeObjName(a[j]), path = a[j + 1], dt = a[j + 2], scale = parseFloat(a[j + 3]);
        if (!id || !path || !EXE_STORE_TYPES.includes(dt) || isNaN(scale))
          cmdFail('/execute store ' + kind + ' storage <名称> <路径> <byte|short|int|long|float|double> <倍率>');
        st = { kind, type, id, path, dtype: dt, scale }; j += 4;
      } else cmdFail('/execute store 需要 score / bossbar / block / entity / storage');
      list = list.map((c) => ({ ...c, stores: [...c.stores, st] }));
      i = j;
    } else if (w === 'if' || w === 'unless') {
      const neg = w === 'unless', kind = a[i + 1];
      hasTest = true;
      if (kind === 'block') {
        i += 2;
        if (i + 3 >= a.length) cmdFail('/execute ' + w + ' block 需要坐标和方块');
        const xs = [a[i], a[i + 1], a[i + 2]], pred = exeBlockPred(a[i + 3]); i += 4;
        list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); const ok = exeBlockMatch(g, p[0], p[1], p[2], pred); return neg ? !ok : ok; });
      } else if (kind === 'biome') {
        i += 2;
        if (i + 3 >= a.length) cmdFail('/execute ' + w + ' biome 需要坐标和生物群系');
        const xs = [a[i], a[i + 1], a[i + 2]], want = a[i + 3]; i += 4;
        list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); const ok = exeBiomeMatchName(exeBiomeName(g, p[0], p[2]), want); return neg ? !ok : ok; });
      } else if (kind === 'loaded') {
        i += 2;
        if (i + 2 >= a.length) cmdFail('/execute ' + w + ' loaded 需要坐标');
        const xs = [a[i], a[i + 1], a[i + 2]]; i += 3;
        list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); const ok = g.world.isLoaded(p[0], p[2]) && p[1] >= 0 && p[1] < HEIGHT; return neg ? !ok : ok; });
      } else if (kind === 'dimension') {
        const d = exeDimLookup(a[i + 2]);
        if (!d) cmdFail('/execute ' + w + ' dimension 需要维度名：overworld / the_nether / the_end，或数据包自定义维度如 opusmc:aurora_hall');
        i += 3;
        const ok = d === g.dim;
        if (neg ? ok : !ok) list = [];
      } else if (kind === 'score') {
        i += 2;
        const sel = a[i], obj = a[i + 1], op = a[i + 2];
        if (!sel || !obj || !op) cmdFail('/execute ' + w + ' score <目标> <计分项> <比较符> …');
        const S = g.scoreboard || {};
        const o = exeObjName(obj);
        if (!S.objectives || !S.objectives[o]) cmdFail('未知的计分项：' + obj);
        const holder = (c, wsel) => { if (wsel[0] !== '@') return wsel; const es = targetsOf(c, wsel); return es.length ? exeHolderName(g, es[0]) : null; };
        if (op === 'matches') {
          if (a[i + 3] === undefined) cmdFail('/execute ' + w + ' score … matches 需要范围，例如 1..5');
          const rng = cmdRange(a[i + 3]); i += 4;
          list = list.filter((c) => { const n = holder(c, sel); if (n === null) return false; const v = exeScore(g, n, o); const ok = v >= rng[0] && v <= rng[1]; return neg ? !ok : ok; });
        } else {
          if (!['=', '<', '<=', '>', '>='].includes(op)) cmdFail('无效的比较符：' + op + '（可用 = < <= > >= matches）');
          const ssrc = a[i + 3], sobj = a[i + 4];
          if (!ssrc || !sobj) cmdFail('用法：/execute ' + w + ' score … <比较符> <来源> <来源计分项>');
          const so = exeObjName(sobj);
          if (!S.objectives[so]) cmdFail('未知的计分项：' + sobj);
          i += 5;
          list = list.filter((c) => {
            const n1 = holder(c, sel), n2 = holder(c, ssrc); if (n1 === null || n2 === null) return false;
            const a1 = exeScore(g, n1, o), b1 = exeScore(g, n2, so);
            const ok = op === '=' ? a1 === b1 : op === '<' ? a1 < b1 : op === '<=' ? a1 <= b1 : op === '>' ? a1 > b1 : a1 >= b1;
            return neg ? !ok : ok;
          });
        }
      } else if (kind === 'blocks') {
        i += 2;
        if (i + 9 >= a.length) cmdFail('/execute ' + w + ' blocks <开始 x y z> <结束 x y z> <目标 x y z> <all|masked>');
        const xs = a.slice(i, i + 9), mode = a[i + 9]; i += 10;
        if (mode !== 'all' && mode !== 'masked') cmdFail('/execute ' + w + ' blocks 最后需要写 all 或 masked');
        list = list.filter((c) => {
          const bc = bctx(c);
          const s = cmdBlockPos(bc, xs[0], xs[1], xs[2]), e2 = cmdBlockPos(bc, xs[3], xs[4], xs[5]), d = cmdBlockPos(bc, xs[6], xs[7], xs[8]);
          const ok = exeBlocksMatch(g, s, e2, d, mode === 'masked');
          return neg ? !ok : ok;
        });
      } else if (kind === 'entity') {
        const sel = a[i + 2]; if (!sel) cmdFail('/execute ' + w + ' entity 缺少目标');
        i += 3;
        list = list.filter((c) => { const ok = targetsOf(c, sel).length > 0; return neg ? !ok : ok; });
      } else if (kind === 'data') {
        i += 2;
        const src = a[i];
        if (src === 'block') {
          if (a[i + 4] === undefined) cmdFail('/execute ' + w + ' data block <x> <y> <z> <路径>');
          const xs = [a[i + 1], a[i + 2], a[i + 3]], path = a[i + 4]; i += 5;
          list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); let root = exeBlockEntity(g, p[0], p[1], p[2]); if (root && typeof globalThis.blockDataView === 'function') root = globalThis.blockDataView(root); const ok = !!root && exeGetPath(root, path).found; return neg ? !ok : ok; });
        } else if (src === 'entity') {
          const sel = a[i + 1], path = a[i + 2]; if (!sel || !path) cmdFail('/execute ' + w + ' data entity <目标> <路径>'); i += 3;
          list = list.filter((c) => { const e = targetsOf(c, sel)[0]; if (!e) return false; const ok = exeGetPath(exeEntityData(g, e), path).found; return neg ? !ok : ok; });
        } else if (src === 'storage') {
          const id = exeObjName(a[i + 1]), path = a[i + 2]; if (!id || !path) cmdFail('/execute ' + w + ' data storage <名称> <路径>'); i += 3;
          list = list.filter(() => { const root = g.dataStorage && g.dataStorage[id]; const ok = !!root && exeGetPath(root, path).found; return neg ? !ok : ok; });
        } else cmdFail('/execute ' + w + ' data 需要 block / entity / storage');
      } else if (kind === 'predicate') {
        const id = stripNs(a[i + 2] || ''); if (!id) cmdFail('/execute ' + w + ' predicate 需要谓词名');
        i += 3;
        const pred = exeFindPred(g, id);
        if (!pred) cmdFail('找不到谓词：' + id + '（把 predicates/*.json 放进数据包并启用）');
        list = list.filter((c) => { const ok = exePredJson(g, c, pred); return neg ? !ok : ok; });
      } else if (kind === 'function') {
        const name = a[i + 2]; if (!name) cmdFail('/execute ' + w + ' function 需要函数名');
        i += 3;
        list = list.filter((c) => {
          const r = exeRunFunction(g, name, c, { say, fail: (m) => say(m, '#FF5555', true) });
          if (!r.ran) cmdFail(r.reason || ('找不到函数：' + name));
          const ok = (r.value || 0) !== 0;
          return neg ? !ok : ok;
        });
      } else if (kind === 'stopwatch') {
        const id = exeObjName(a[i + 2]);
        if (!id || a[i + 3] === undefined) cmdFail('/execute ' + w + ' stopwatch <秒表名> <秒数范围>');
        const rng = cmdRange(a[i + 3]); i += 4;
        list = list.filter(() => {
          const sw = g.stopwatches && g.stopwatches[id];
          if (!sw) cmdFail('秒表 ' + id + ' 不存在（先用 /stopwatch create ' + id + '）');
          const sec = (g.tickCount - sw.start) / 20;
          const ok = sec >= rng[0] && sec <= rng[1]; return neg ? !ok : ok;
        });
      } else if (kind === 'items' || kind === 'slots') {
        i += 2;
        const ssrc = a[i];
        if (ssrc === 'block') {
          if (a[i + 4] === undefined) cmdFail('/execute ' + w + ' ' + kind + ' block <x> <y> <z> <槽位>' + (kind === 'items' ? ' <物品>' : ''));
          const xs = [a[i + 1], a[i + 2], a[i + 3]], spec = a[i + 4]; i += 5;
          if (kind === 'items') {
            const pred = a[i]; if (!pred) cmdFail('/execute ' + w + ' items block … 需要物品谓词（* / #标签 / 物品名）');
            i++;
            list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); const slots = exeBlockSlots(g, p, spec); const ok = !!slots && exeCountItems(g, slots, pred) > 0; return neg ? !ok : ok; });
          } else list = list.filter((c) => { const p = cmdBlockPos(bctx(c), xs[0], xs[1], xs[2]); const slots = exeBlockSlots(g, p, spec); const ok = !!slots && slots.some(Boolean); return neg ? !ok : ok; });
        } else if (ssrc === 'entity') {
          const sel = a[i + 1], spec = a[i + 2];
          if (!sel || !spec) cmdFail('/execute ' + w + ' ' + kind + ' entity <目标> <槽位>' + (kind === 'items' ? ' <物品>' : ''));
          i += 3;
          if (kind === 'items') {
            const pred = a[i]; if (!pred) cmdFail('/execute ' + w + ' items entity … 需要物品谓词（* / #标签 / 物品名）');
            i++;
            list = list.filter((c) => { const e = targetsOf(c, sel)[0]; if (!e) return false; const slots = exeEntitySlots(g, e, spec); const ok = !!slots && exeCountItems(g, slots, pred) > 0; return neg ? !ok : ok; });
          } else list = list.filter((c) => { const e = targetsOf(c, sel)[0]; if (!e) return false; const slots = exeEntitySlots(g, e, spec); const ok = !!slots && slots.some(Boolean); return neg ? !ok : ok; });
        } else cmdFail('/execute ' + w + ' ' + kind + ' 需要 block 或 entity');
      } else cmdFail('/execute ' + w + ' 不支持「' + kind + '」，可用：biome / block / blocks / data / dimension / entity / function / items / loaded / predicate / score / slots / stopwatch');
      if (dropIfNone()) return;
      if (!list.length) break;
    } else if (w === 'run') {
      const sub = a.slice(i + 1);
      if (!sub.length) cmdFail('/execute run 后面缺少命令');
      let okCount = 0;
      for (const c of list) {
        const fake = {
          pos: [...c.pos], rot: [...c.rot], entity: c.entity, name: c.name,
          say: (m, colorOrAlways, always) => { if (typeof colorOrAlways === 'boolean' || colorOrAlways === undefined) return say(m, '#AAAAAA', !!colorOrAlways); return say(m, colorOrAlways, always); },
          fail: (m) => say(m, '#FF5555', true),
        };
        g._cmdResult = 0;
        const ok = cmdExec(g, '/' + sub.join(' '), fake) !== false;
        const result = ok ? (g._cmdResult || 0) : 0;
        if (ok) okCount++;
        for (const st of c.stores) applyStore(st, c, ok, result);
      }
      g._cmdResult = okCount;
      return;
    } else cmdFail('未知的 /execute 子命令「' + w + '」');
  }
  // 只写了条件、没接 run：/execute if … / unless …
  if (hasTest) { g._cmdResult = list.length; if (!list.length) g._cmdOk = false; say(list.length ? '测试通过' : '测试失败', list.length ? '#55FF55' : '#FF5555'); return; }
  cmdFail('/execute 缺少 run <命令>');
  } finally { if (swapDim) exeDimLeave(g, swapDim); }
};

// ---- 26.3 / 26.4 的其它命令：/return /rotate /swing /stopwatch /tick /stopsound /teammsg ----
// /return（26.3）：只能在函数里用；/return <整数> | fail | run <命令>
CMD_RUN.return = function (ctx, a) {
  const frame = exeFnFrames[exeFnFrames.length - 1];
  if (!frame) cmdFail('/return 只能在函数（数据包的 .mcfunction 或 /function）里使用');
  const w = a[0]; let val = 0;
  if (w === undefined) cmdFail('用法：/return <整数> | fail | run <命令>');
  if (w === 'fail') val = 0;
  else if (w === 'run') {
    const sub = a.slice(1); if (!sub.length) cmdFail('用法：/return run <命令>');
    const fake = {
      pos: [...ctx.pos], rot: [...ctx.rot], entity: ctx.entity, name: ctx.name,
      say: (m, colorOrAlways, always) => { if (typeof colorOrAlways === 'boolean' || colorOrAlways === undefined) return ctx.say(m, '#AAAAAA', !!colorOrAlways); return ctx.say(m, colorOrAlways, always); },
      fail: (m) => ctx.say(m, '#FF5555', true),
    };
    const ok = cmdExec(this, '/' + sub.join(' '), fake) !== false;
    val = ok ? (this._cmdResult || 0) : 0;
  } else val = cmdInt(w, '返回值');
  frame.returned = true; frame.value = val;
  this._cmdResult = val;
  ctx.say(`函数已返回 ${val}`, '#AAAAAA', true);
};
// /rotate <目标> facing <坐标> | facing entity <实体> [eyes|feet] | <偏航> <俯仰>
CMD_RUN.rotate = function (ctx, a) {
  const g = this, ts = needTargets(cmdTargets(ctx, a[0])), mode = a[1];
  if (!mode) cmdFail('用法：/rotate <目标> facing <坐标> | facing entity <实体> [eyes|feet] | <偏航> <俯仰>');
  let n = 0;
  if (mode === 'facing') {
    let tx, ty, tz;
    if (a[2] === 'entity') {
      const te = cmdTargets(ctx, a[3])[0]; if (!te) cmdFail('未找到实体');
      tx = te.pos[0]; ty = te.pos[1] + (a[4] === 'eyes' ? exeEye(te) : 0); tz = te.pos[2];
    } else {
      if (a[4] === undefined) cmdFail('用法：/rotate <目标> facing <x> <y> <z>');
      const p = cmdPos(ctx, a[2], a[3], a[4], true); tx = p[0]; ty = p[1]; tz = p[2];
    }
    for (const e of ts) {
      const dx = tx - e.pos[0], dy = ty - (e.pos[1] + exeEye(e)), dz = tz - e.pos[2];
      e.yaw = Math.atan2(-dx, -dz); e.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, Math.atan2(dy, Math.hypot(dx, dz) || 1e-6))); n++;
    }
  } else {
    const yaw = parseFloat(a[1]), pitch = parseFloat(a[2]);
    if (isNaN(yaw) || isNaN(pitch)) cmdFail('用法：/rotate <目标> <偏航> <俯仰>');
    for (const e of ts) { e.yaw = Math.PI - yaw * Math.PI / 180; e.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, -pitch * Math.PI / 180)); n++; }
  }
  g._cmdResult = n;
  ctx.say(`已旋转 ${n} 个实体`);
};
// /swing [目标] [mainhand|offhand] [none|stab|whack] [时长]
CMD_RUN.swing = function (ctx, a) {
  const g = this;
  const ts = a[0] ? needTargets(cmdTargets(ctx, a[0])) : [ctx.entity || g.player];
  const dur = a[3] !== undefined ? Math.max(1, Math.min(120, Math.round(cmdTime(a[3])))) : 6;
  let n = 0;
  for (const e of ts) { if (typeof e.swing === 'function') { if (!(e.swingT > 0)) e.swing(); e.swingT = Math.max(e.swingT || 0, dur); e.swingDur = dur; n++; } }
  g._cmdResult = n;
  ctx.say(`已让 ${n} 个实体挥手`);
};
// /stopwatch create|query|remove|restart <名字> [倍率]
CMD_RUN.stopwatch = function (ctx, a) {
  const g = this, act = a[0], id = exeObjName(a[1]);
  const S = g.stopwatches || (g.stopwatches = {});
  if (!act || !id) cmdFail('用法：/stopwatch create|query|remove|restart <名字>');
  const secOf = (w) => (g.tickCount - w.start) / 20;
  if (act === 'create') { if (S[id]) cmdFail(`秒表 ${id} 已经存在`); S[id] = { start: g.tickCount }; g._cmdResult = 1; ctx.say(`已创建秒表 ${id}`); return; }
  if (act === 'remove') { if (!S[id]) cmdFail(`秒表 ${id} 不存在`); delete S[id]; g._cmdResult = 1; ctx.say(`已删除秒表 ${id}`); return; }
  if (act === 'restart') { if (!S[id]) cmdFail(`秒表 ${id} 不存在`); S[id].start = g.tickCount; g._cmdResult = 1; ctx.say(`秒表 ${id} 已重新计时`); return; }
  if (act === 'query') {
    if (!S[id]) cmdFail(`秒表 ${id} 不存在`);
    const sec = secOf(S[id]), scale = a[2] !== undefined ? parseFloat(a[2]) : 1;
    g._cmdResult = Math.trunc(sec * (isNaN(scale) ? 1 : scale));
    ctx.say(`秒表 ${id}：${sec.toFixed(3)} 秒`, '#FFFFFF', true); return;
  }
  cmdFail('用法：/stopwatch create|query|remove|restart <名字>');
};
// /tick freeze|unfreeze|query|rate <每秒刻数>|step <时间|stop>|sprint <时间|stop>
CMD_RUN.tick = function (ctx, a) {
  const g = this, act = a[0];
  const rate = 1000 / (g.tickMs || 50);
  if (!act || act === 'query') {
    ctx.say(`游戏刻：${g.tickFrozen ? '已冻结' : '运行中'}，速度 ${Math.round(rate * 100) / 100} TPS（每刻 ${(g.tickMs || 50).toFixed(2)} 毫秒）`, '#FFFFFF', true);
    g._cmdResult = Math.round(rate); return;
  }
  if (act === 'freeze') { g.tickFrozen = true; g.tickStep = 0; g._cmdResult = 1; ctx.say('游戏刻已冻结'); return; }
  if (act === 'unfreeze') { g.tickFrozen = false; g.tickStep = 0; g._cmdResult = 1; ctx.say('游戏刻已恢复'); return; }
  if (act === 'step') {
    if (a[1] === 'stop') { g.tickStep = 0; g._cmdResult = 1; ctx.say('已取消排队中的单步执行'); return; }
    const n = Math.max(1, Math.min(10000, cmdTime(a[1] === undefined ? '1t' : a[1])));
    g.tickFrozen = true; g.tickStep = n; g._cmdResult = n;
    ctx.say(`游戏刻已冻结，接下来执行 ${n} 刻后继续保持冻结`); return;
  }
  if (act === 'sprint') {
    if (a[1] === 'stop') { g._cmdResult = 0; ctx.say('网页版的 /tick sprint 是一次性快进，没有正在进行的加速'); return; }
    const n = Math.max(1, Math.min(10000, cmdTime(a[1] === undefined ? '20t' : a[1])));
    if (g.state !== 'play') cmdFail('只能在游戏进行中使用');
    for (let k = 0; k < n; k++) g.tick();
    g._cmdResult = n; ctx.say(`已快进执行 ${n} 刻`); return;
  }
  if (act === 'rate') {
    const n = parseFloat(a[1]);
    if (!(n >= 1 && n <= 10000)) cmdFail('用法：/tick rate <每秒刻数>，范围 1 到 10000');
    g.tickMs = 1000 / n; g._cmdResult = 1; ctx.say(`游戏刻速度已设为 ${n} TPS`); return;
  }
  cmdFail('用法：/tick freeze|unfreeze|query|rate <每秒刻数>|step <时间|stop>|sprint <时间|stop>');
};
// /stopsound <目标> [来源] [声音]：网页版的循环音效可以立刻停掉；一次性音效没法单独掐断
CMD_RUN.stopsound = function (ctx, a) {
  if (a[0] && a[0][0] === '@') needTargets(cmdTargets(ctx, a[0]));
  let n = 0;
  if (typeof Sound !== 'undefined' && Sound.loops) for (const h of [...Sound.loops]) { try { h.stop(); n++; } catch (e) { } }
  this._cmdResult = n;
  ctx.say(n ? `已停止 ${n} 个循环音效` : '已停止播放声音（网页版的一次性音效无法单独掐断）');
};
// /teammsg <消息>（别名 /tm）
CMD_RUN.teammsg = function (ctx, a) {
  const g = this, msg = a.join(' ');
  if (!msg) cmdFail('用法：/teammsg <消息>');
  const name = g.playerName || (g.p2pGuest && g.p2pGuest.name) || '玩家';
  const teams = g.teams || {}; let team = null;
  for (const k in teams) if ((teams[k].players || []).includes(name)) { team = teams[k]; break; }
  if (!team) cmdFail('你不在任何队伍里（先用 /team join <队伍>）');
  ctx.say(`[${team.displayName || team.name}] <${name}> ${msg}`, CMD_COLORS[team.color] || '#FFFFFF', true);
};
CMD_RUN.teleport = CMD_RUN.tp; CMD_RUN.dimension = CMD_RUN.tpdim; CMD_RUN.tell = CMD_RUN.w = CMD_RUN.msg; CMD_RUN.experience = CMD_RUN.xp; CMD_RUN.gm = CMD_RUN.gamemode; CMD_RUN.tm = CMD_RUN.teammsg;
const CMD_COLORS = { black: '#000000', dark_blue: '#0000AA', dark_green: '#00AA00', dark_aqua: '#00AAAA', dark_red: '#AA0000', dark_purple: '#AA00AA', gold: '#FFAA00', gray: '#AAAAAA',
  dark_gray: '#555555', blue: '#5555FF', green: '#55FF55', aqua: '#55FFFF', red: '#FF5555', light_purple: '#FF55FF', yellow: '#FFFF55', white: '#FFFFFF' };
// vanilla particle names -> this game's
const CMD_PARTICLES = { happy_villager: 'bone_meal', angry_villager: 'smoke', large_smoke: 'smoke', explosion_emitter: 'explosion', poof: 'poof', heart: 'heart', note: 'note',
  flame: 'flame', soul_fire_flame: 'flame', crit: 'crit', enchanted_hit: 'crit', bubble: 'bubble', portal: 'portal', lava: 'lava', smoke: 'smoke', rain: 'rain', effect: 'effect', entity_effect: 'effect' };

// runs one command line (the chat box, without the slash already checked); the commands the old runCommand had
// and these new ones are all here. src: a command block or command block minecart running it (cmdblock.js) - its
// position, its entity for @s (none for a block), its name for /say ("@"), and where feedback and errors go
// (say / fail); then the slash is optional, cheats don't matter, and it returns whether the command succeeded
function cmdExec(g, text, src) {
  const ui = g.ui, p = g.player;
  g._cmdResult = 0;
  if (src && text[0] !== '/') text = '/' + text;
  const words = cmdWords(text.slice(1)), cmd = (words[0] || '').replace(/^minecraft:/, ''), a = words.slice(1);
  const ctx = src ? { g, pos: [...src.pos], rot: src.rot || [0, 0], entity: src.entity || null, src, name: src.name, say: (m, color, always = false) => src.say(m, always) }
    : { g, pos: [...p.pos], rot: [p.yaw, p.pitch], entity: p, say: (m, color = '#AAAAAA', always = false) => { if (always || g.rule('send_command_feedback')) ui.message(m, color); } };
  const err = (m) => { if (src) src.fail(m); else ui.message(m, '#FF5555'); return false; };
  // 没有开“允许命令”时，旧提示是“未知或不完整的命令，错误见下 /xxx<--[此处]”，
  // 看起来像命令本身写错了。这里说清楚原因和怎么打开，避免玩家以为是解析 bug。
  if (!src && !g.cheats && !['help', 'seed', 'me', 'msg', 'tell', 'w', 'list', 'trigger', 'random'].includes(cmd))
    return err('这个世界没有开启“允许命令”。请在创建世界时打开“允许命令”，或使用已开启命令的存档。');
  const fn = CMD_RUN[cmd];
  if (!fn) return err(`未知或不完整的命令「${cmd}」。输入 /help 查看命令`);
  g._cmdOk = true;
  try { fn.call(g, ctx, a); return g._cmdOk !== false; } catch (e) { if (e instanceof CmdError) return err(e.message); err('执行命令时出现意外错误：' + e.message); console.error(e); return false; }
}

// ---- what the game rules do ---------------------------------------------------------------------------------------------------
(() => {
  // advance_time / advance_weather
  const _tick = Game.prototype.tick;
  Game.prototype.tick = function () {
    // /tick freeze / tick step：冻结时直接跳过整个游戏刻；step 排队的那几刻照常跑
    if (this.tickFrozen && !this.net && this.state === 'play') { if (this.tickStep > 0) this.tickStep--; else return; }
    const t0 = this.worldTime, w0 = this.weatherTimer;
    const r = _tick.call(this);
    if (!this.net && this.state === 'play') {
      if (this.rule('advance_time') === false && this.worldTime !== t0 && !(this.ui.screen && this.ui.screen.pauses) && this.worldTime === t0 + 1) this.worldTime = t0;
      if (this.rule('advance_weather') === false && w0 !== undefined) this.weatherTimer = w0;
      // a thunderstorm: now and then a bolt within 64 blocks (vanilla ServerLevel.tickThunder: 1 in 100000 per chunk)
      if (this.thunder && this.weather > 0.8 && this.dim === 'overworld' && Math.random() < 1 / 400) {
        const p = this.player, x = Math.floor(p.pos[0] + (Math.random() - 0.5) * 128), z = Math.floor(p.pos[2] + (Math.random() - 0.5) * 128);
        if (this.world.isLoaded(x, z)) this.strikeLightning(x + 0.5, this.world.surfaceY(x, z) + 1, z + 0.5);
      }
      if (!this.rainTarget) this.thunder = false;
    }
    return r;
  };
  // keep_inventory, show_death_messages, immediate_respawn
  const _death = Game.prototype.onPlayerDeath;
  Game.prototype.onPlayerDeath = function (src) {
    const p = this.player;
    if (!this.net && this.rule('keep_inventory')) {
      const keep = p.inv.slots.slice(), xp = p.xp, msgs = this.ui.chat.length;
      p.inv.slots.fill(null);
      const r = _death.call(this, src);
      p.inv.slots = keep; p.xp = xp; this.deathScore = xp;
      if (!this.rule('show_death_messages')) this.ui.chat.length = msgs;
      return r;
    }
    const msgs = this.ui.chat.length, r = _death.call(this, src);
    if (!this.net && !this.rule('show_death_messages')) this.ui.chat.length = msgs;
    if (!this.net && this.rule('immediate_respawn')) setTimeout(() => { if (this.state === 'play' && this.player.deathTime > 0) { this.ui.close(); this.respawn(); } }, 1050);
    return r;
  };
  // fall / fire / drowning / freeze damage
  const _hurt = Player.prototype.hurt;
  Player.prototype.hurt = function (amount, src) {
    const g = this.game, t = src && src.type;
    if (!g.net) {
      if (t === 'fall' && !g.rule('fall_damage')) return false;
      if ((t === 'fire' || t === 'lava' || t === 'hotFloor') && !g.rule('fire_damage')) return false;
      if (t === 'drown' && !g.rule('drowning_damage')) return false;
      if (t === 'freeze' && !g.rule('freeze_damage')) return false;
    }
    return _hurt.call(this, amount, src);
  };
  // natural_health_regeneration: the full-food healing (peaceful's too)
  const _hunger = Player.prototype.hungerTick;
  Player.prototype.hungerTick = function () {
    const g = this.game;
    if (!g.net && !g.rule('natural_health_regeneration')) { const h = this.health; const r = _hunger.call(this); if (this.health > h && !this.creative) this.health = h; return r; }
    return _hunger.call(this);
  };
  // spawn_mobs / spawn_monsters / spawn_phantoms / spawn_wandering_traders
  const _spawn = Game.prototype.spawnMobs;
  Game.prototype.spawnMobs = function () {
    if (!this.rule('spawn_mobs')) return;
    const n0 = this.entities.length, ph = this.trySpawnPhantoms, tr = this.trySpawnTrader;
    if (!this.rule('spawn_phantoms')) this.trySpawnPhantoms = null;
    if (!this.rule('spawn_wandering_traders')) this.trySpawnTrader = null;
    try { _spawn.call(this); } finally { this.trySpawnPhantoms = ph; this.trySpawnTrader = tr; }
    if (!this.rule('spawn_monsters')) for (let i = n0; i < this.entities.length; i++) { const e = this.entities[i]; if (e instanceof Mob && e.T && e.T.hostile) e.dead = true; }
  };
  // random_tick_speed: the random ticks each section gets (vanilla 3)
  const _rt = World.prototype.randomTick;
  World.prototype.randomTick = function (px, pz, rng) {
    const n = this.listener && this.listener.rule ? this.listener.rule('random_tick_speed') : 3;
    if (n === 3) return _rt.call(this, px, pz, rng);
    for (let i = 0; i < Math.floor(n / 3); i++) _rt.call(this, px, pz, rng);
    if (n % 3 && Math.random() < (n % 3) / 3) _rt.call(this, px, pz, rng);
  };
  // mob_drops / block_drops
  const _drop = Game.prototype.dropBlockLoot;
  Game.prototype.dropBlockLoot = function (...a) { if (!this.net && !this.rule('block_drops')) return; return _drop.apply(this, a); };
  // saved with the world
  const _save = Game.prototype.saveWorld;
  Game.prototype.saveWorld = function (quiet) {
    if (this.worldMeta && this.state === 'play') { this.worldMeta.gameRules = this.gameRules || {}; this.worldMeta.thunder = !!this.thunder; }
    return _save.call(this, quiet);
  };
  const _load = Game.prototype.loadWorld;
  Game.prototype.loadWorld = async function (id) {
    this.gameRules = {}; this.thunder = false;
    const r = await _load.call(this, id);
    if (this.worldMeta) { this.gameRules = Object.assign({}, this.worldMeta.gameRules || {}); this.thunder = !!this.worldMeta.thunder; }
    return r;
  };
  const _create = Game.prototype.createWorld;
  // a new world, every mode: keep_inventory on from the start (the user's choice, 2026-11-01; /gamerule and the
  // options can still turn it off); older worlds keep what they had
  Game.prototype.createWorld = function (...a) {
    const opts = (a[4] && typeof a[4] === 'object') ? a[4] : {};
    const fresh = () => Object.assign({ keep_inventory: true }, opts.gameRules || {});
    this.gameRules = fresh(); this.thunder = false;
    const set = () => {
      const r = this.gameRules || (this.gameRules = {});
      if (r.keep_inventory === undefined) r.keep_inventory = true;
      if (this.worldMeta) this.worldMeta.gameRules = Object.assign({}, r);
    };
    const r = _create.apply(this, a);
    if (r && r.then) return r.then((v) => { set(); return v; });
    set(); return r;
  };
})();
// mob_drops: no loot or experience from mobs (both kinds of mob drop through dropItem / dropXp while dying)
for (const C of [Mob, VMob]) {
  const _die = C.prototype.die;
  C.prototype.die = function (src) {
    const g = this.game;
    if (!g.net && !g.rule('mob_drops')) { const d = g.dropItem, x = g.dropXp; g.dropItem = () => { }; g.dropXp = () => { }; try { return _die.call(this, src); } finally { g.dropItem = d; g.dropXp = x; } }
    return _die.call(this, src);
  };
}

// ---- lightning (vanilla LightningBolt): a flash and thunder, 5 damage and fire around where it strikes (also
// what the channeling enchantment calls) ----
Game.prototype.strikeLightning = function (x, y, z) {
  const w = this.world;
  this.lightningFlash = 4;
  const p = this.player, d = Math.hypot(p.pos[0] - x, p.pos[2] - z);
  Sound.ev('entity.lightning_bolt.thunder', d < 32 ? [x, y, z] : null, 10000 / 16, 0.8 + Math.random() * 0.2);
  Sound.ev('entity.lightning_bolt.impact', [x, y, z], 2, 0.5 + Math.random() * 0.2);
  for (let i = 0; i < 12; i++) this.particles.spawn('smoke', x + (Math.random() - 0.5), y + Math.random() * 2, z + (Math.random() - 0.5), 0, 0.05, 0);
  if (this.difficulty > 0 && this.rule('fire_spread_radius_around_player') !== 0) {
    const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    if (!w.getBlock(bx, by, bz) && BLOCKS[w.getBlock(bx, by - 1, bz)].solid) w.setBlock(bx, by, bz, 171, 0);
  }
  for (const e of [p, ...this.entities]) {
    if (!(e instanceof Living) || e.dead || e.deathTime) continue;
    if (Math.abs(e.pos[0] - x) > 3 || Math.abs(e.pos[2] - z) > 3 || e.pos[1] < y - 3 || e.pos[1] > y + 6) continue;
    if (e.onLightning && e.onLightning()) continue;
    if (!e.fireproof) e.fire = Math.max(e.fire || 0, 160);
    e.hurt(5, { type: 'lightning' });
  }
  this.flushMesh && this.flushMesh();
};

// ---- /title on the screen (vanilla Gui.renderTitle): fades in, stays, fades out; the subtitle under it ----
(() => {
  // (drawn with the HUD, before the chat: under any open screen, like vanilla)
  const _draw = UI.prototype.drawChat;
  UI.prototype.drawChat = function () {
    const t = this.titleState, g = this.game;
    if (t && t.title != null && g && g.state === 'play') {
      const age = g.tickCount - t.start, total = t.fadeIn + t.stay + t.fadeOut;
      if (age >= total) t.title = null;
      else {
        const a = age < t.fadeIn ? age / Math.max(1, t.fadeIn) : age > t.fadeIn + t.stay ? (total - age) / Math.max(1, t.fadeOut) : 1;
        const c = this.ctx; c.save(); c.globalAlpha = clamp(a, 0, 1);
        c.translate(this.w / 2, this.h / 2); c.scale(4, 4); Font.center(c, t.title, 0, -10, '#FFFFFF'); c.restore();
        if (t.sub) { c.save(); c.globalAlpha = clamp(a, 0, 1); c.translate(this.w / 2, this.h / 2); c.scale(2, 2); Font.center(c, t.sub, 0, 5, '#FFFFFF'); c.restore(); }
      }
    }
    return _draw.apply(this, arguments);
  };
})();
