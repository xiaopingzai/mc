'use strict';
// ---------------------------------------------------------------------------
// 原版命令补齐：计分板、队伍、NBT 数据、物品、战利品、进度、属性、世界边界、
// 强制加载、旁观、Boss 条、计划任务、触发计分。全部直接接游戏对象，单人可立即使用。
// ---------------------------------------------------------------------------
(() => {
const $ = (g) => g.scoreboard || (g.scoreboard = { objectives: {}, players: {}, display: {} });
const objName = (s) => String(s || '').replace(/^minecraft:/, '');
const targetNames = (g, ctx, w) => {
  if (!w) cmdFail('缺少目标');
  if (w[0] !== '@') return [w];
  return cmdTargets(ctx, w).map((e) => (e === g.player ? (g.playerName || '玩家') : (e.customName || cmdName(g, e))));
};
const obj = (g, n) => { const S = $(g), o = S.objectives[objName(n)]; if (!o) cmdFail('未知的计分项：' + n); return o; };
const scoreOf = (g, name, o) => { const p = $(g).players[objName(name)]; return p && p[objName(o)] !== undefined ? p[objName(o)] : 0; };
const setScore = (g, name, o, v) => { const S = $(g); (S.players[name] || (S.players[name] = {}))[objName(o)] = Math.floor(v); };
const fmtData = (v) => { try { return JSON.stringify(v); } catch { return String(v); } };

// ---- SNBT（/data 用的最小 compound 语法；支持字符串、数字、布尔、列表、compound） ----
function snbt(s) {
  let i = 0; const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  const str = () => { const q = s[i++]; let v = ''; while (i < s.length && s[i] !== q) { if (s[i] === '\\') { i++; v += s[i++]; } else v += s[i++]; } i++; return v; };
  const val = () => {
    ws(); if (s[i] === '"' || s[i] === "'") return str();
    if (s[i] === '{') { i++; const o = {}; ws(); while (i < s.length && s[i] !== '}') { const k = (s[i] === '"' || s[i] === "'") ? str() : (() => { let v = ''; while (i < s.length && s[i] !== ':') v += s[i++]; return v.trim(); })(); ws(); if (s[i] !== ':') throw new Error('SNBT 缺少 :'); i++; o[k] = val(); ws(); if (s[i] === ',') i++; ws(); } i++; return o; }
    if (s[i] === '[') { i++; const a = []; ws(); while (i < s.length && s[i] !== ']') { a.push(val()); ws(); if (s[i] === ',') i++; ws(); } i++; return a; }
    let raw = ''; while (i < s.length && !/[,}\]]/.test(s[i])) raw += s[i++];
    raw = raw.trim();
    if (/^(true|false)$/i.test(raw)) return /^true$/i.test(raw);
    if (/^-?\d+(\.\d+)?[bBsSlLfFdD]?$/.test(raw)) return Number(raw.replace(/[bBsSlLfFdD]$/, ''));
    return raw;
  };
  return val();
}
const pathParts = (path) => {
  const out = []; String(path || '').replace(/[^.[\]]+|\[(\d+)\]/g, (m, n) => { if (n !== undefined) out.push(Number(n)); else out.push(m); return m; });
  return out;
};
const getPath = (root, path) => { let v = root; for (const k of pathParts(path)) { if (v == null) return null; v = v[k]; } return v; };

// ---- 实体/NBT 视图 ----
const _wrldY = (g) => (g.world && g.world.minY) || 0;
// 物品堆栈 ↔ NBT compound：保留附魔、自定义名、药水、生物蛋等附加字段，count 兼容大小写
const stackNBT = (st, slot) => {
  if (!st || ITEMS[st.id] === undefined) return null;
  const o = { id: 'minecraft:' + ITEMS[st.id].key, count: st.count };
  if (slot !== undefined) o.Slot = slot;
  for (const k in st) {
    if (k === 'id' || k === 'count' || k === 'Slot') continue;
    try { o[k] = JSON.parse(JSON.stringify(st[k])); } catch (e) { }
  }
  return o;
};
const stackFromData = (it, old) => {
  if (!it || typeof it !== 'object') return null;
  const raw = String(it.id != null ? it.id : (it.Id != null ? it.Id : '')).replace(/^minecraft:/i, '').toLowerCase();
  const id = ITEM_KEY[raw]; if (id === undefined) return null;
  const cRaw = it.count != null ? it.count : (it.Count != null ? it.Count : 1);
  const count = Math.max(1, Math.min(6400, Math.floor(Number(cRaw) || 1)));
  const base = old && ITEMS[old.id] && ITEMS[old.id].key === raw ? Object.assign({}, old) : { id, count, dmg: 0 };
  for (const k in it) {
    if (k === 'id' || k === 'Id' || k === 'count' || k === 'Count' || k === 'Slot') continue;
    try { base[k] = JSON.parse(JSON.stringify(it[k])); } catch (e) { }
  }
  base.id = id; base.count = count;
  return base;
};
const attrList = (g, e) => {
  const out = [];
  if (e === g.player) { out.push({ Name: 'minecraft:max_health', Base: e.maxHealth || 20 }); return out; }
  if (!e.T || typeof e.health !== 'number') return out;
  out.push({ Name: 'minecraft:max_health', Base: e.maxHealth });
  if (typeof e.T.speed === 'number') out.push({ Name: 'minecraft:movement_speed', Base: e.T.speed });
  if (typeof e.T.attack === 'number') out.push({ Name: 'minecraft:attack_damage', Base: e.T.attack });
  out.push({ Name: 'minecraft:armor', Base: e.T.armor || 0 });
  return out;
};
const mobEquipment = (e) => {
  const arm = e.armorItems || [];
  return {
    mainhand: stackNBT(e.hand), offhand: stackNBT(e.offhand),
    head: stackNBT(arm[0]), chest: stackNBT(arm[1]), legs: stackNBT(arm[2]), feet: stackNBT(arm[3]),
  };
};
// ---- 实体 NBT 扩展：原版常见字段（幼体、状态效果、村民数据、驯服/坐姿、剪毛/毛色、史莱姆尺寸等） ----
const NBT_DYE = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
const NBT_EFFECT_IDS = [null, 'speed', 'slowness', 'haste', 'mining_fatigue', 'strength', 'instant_health', 'instant_damage', 'jump_boost', 'nausea', 'regeneration', 'resistance', 'fire_resistance', 'water_breathing', 'invisibility', 'blindness', 'night_vision', 'hunger', 'weakness', 'poison', 'wither', 'health_boost', 'absorption', 'saturation', 'glowing', 'levitation', 'luck', 'unluck', 'slow_falling', 'conduit_power', 'dolphins_grace', 'bad_omen', 'hero_of_the_village', 'darkness', 'trial_omen', 'raid_omen', 'wind_charged', 'weaving', 'oozing', 'infested', 'breath_of_the_nautilus'];
const NBT_TAMEABLE = ['wolf', 'parrot', 'horse', 'donkey', 'mule', 'llama', 'trader_llama', 'skeleton_horse', 'zombie_horse', 'camel'];
const nbtEffects = (e) => {
  const out = [];
  if (e.effects && e.effects.size) for (const [k, fx] of e.effects) out.push({ id: 'minecraft:' + k, amplifier: fx.amp | 0, duration: Math.trunc(fx.dur ?? 200), ambient: fx.ambient ? 1 : 0, show_particles: 1, show_icon: 1 });
  return out;
};
const nbtEffectKey = (it) => {
  if (!it || typeof it !== 'object') return null;
  let id = it.id !== undefined ? it.id : (it.Id !== undefined ? it.Id : null);
  if (typeof id === 'number') id = NBT_EFFECT_IDS[id] || null;
  else if (id != null) id = String(id).replace(/^minecraft:/i, '').toLowerCase();
  if (!id || (typeof EFFECTS !== 'undefined' && !EFFECTS[id])) return null;
  return id;
};
const entityData = (g, e) => {
  const oy = _wrldY(g);
  if (e === g.player) {
    const p = g.player, sl = p.inv.slots;
    const eq = { mainhand: stackNBT(sl[p.inv.sel]), offhand: stackNBT(sl[40]), head: stackNBT(sl[36]), chest: stackNBT(sl[37]), legs: stackNBT(sl[38]), feet: stackNBT(sl[39]) };
    const o = {
      id: 'minecraft:player',
      Health: p.health, foodLevel: p.food ?? 20, foodSaturationLevel: p.saturation ?? 5, XpLevel: p.xpLevel || 0, XpProgress: p.xp || 0,
      Pos: p.pos.map((v, i) => i === 1 ? v + oy : v), Rotation: [p.yaw * 180 / Math.PI, -p.pitch * 180 / Math.PI],
      Motion: [...(p.vel || [0, 0, 0])], Air: p.air ?? 300, Fire: p.fire || 0, OnGround: !!p.onGround,
      Invulnerable: !!p.invulnerable, SelectedItemSlot: p.inv.sel, CustomName: p.customName || g.playerName || '玩家',
      Invisible: !!p.invisible, NoGravity: !!p.noGravity, Silent: !!p.silent, Glowing: !!p.glowing,
      CustomNameVisible: p.customNameVisible !== false,
      Inventory: sl.map((st, i) => st ? stackNBT(st, i) : null).filter(Boolean),
      equipment: eq, Tags: [...(p.tags || [])], Attributes: attrList(g, p),
      FallDistance: p.fallDist || 0, PortalCooldown: p.portalCooldown || 0,
      HurtTime: p.hurtTime || 0, DeathTime: p.deathTime || 0, AbsorptionAmount: p.absorption || 0,
      FallFlying: !!p.gliding,
    };
    if (p.uuid) o.UUID = p.uuid;
    if (p.effects && p.effects.size) o.ActiveEffects = nbtEffects(p);
    return o;
  }
  const o = {
    id: 'minecraft:' + (e.type || 'entity'), Health: e.health,
    Pos: e.pos.map((v, i) => i === 1 ? v + oy : v), Rotation: [(e.yaw || 0) * 180 / Math.PI, -(e.pitch || 0) * 180 / Math.PI],
    Motion: [...(e.vel || [0, 0, 0])], Air: e.air, Fire: e.fire || 0, OnGround: !!e.onGround,
    Invulnerable: !!e.invulnerable, NoAI: !!e.noAI, PersistenceRequired: !!e.persistent,
    Invisible: !!e.invisible, NoGravity: !!e.noGravity, Silent: !!e.silent, Glowing: !!e.glowing,
    CustomNameVisible: e.customNameVisible !== false,
    HandItems: [stackNBT(e.hand), stackNBT(e.offhand)],
    ArmorItems: [stackNBT((e.armorItems || [])[0]), stackNBT((e.armorItems || [])[1]), stackNBT((e.armorItems || [])[2]), stackNBT((e.armorItems || [])[3])],
    equipment: mobEquipment(e), Tags: [...(e.tags || [])], Attributes: attrList(g, e),
    FallDistance: e.fallDist || 0, PortalCooldown: e.portalCooldown || 0,
  };
  if (typeof e.health === 'number') { o.HurtTime = e.hurtTime || 0; o.DeathTime = e.deathTime || 0; o.AbsorptionAmount = e.absorption || 0; }
  if (typeof e.makeBaby === 'function') o.Age = e.baby ? -Math.max(1, Math.ceil(e.growT || 6000)) : 0;
  if (e.type === 'sheep' || e.type === 'bogged') o.Sheared = !!e.sheared;
  if (e.type === 'sheep') o.Color = (e.woolColor | 0) & 15;
  if (e.profession !== undefined || e.vtype !== undefined) o.VillagerData = { type: 'minecraft:' + (e.vtype || 'plains'), profession: 'minecraft:' + (e.profession || 'none'), level: Math.max(1, Math.min(5, e.vlevel || 1)) };
  if (NBT_TAMEABLE.includes(e.type)) {
    o.Tame = (e.tame || e.owner) ? 1 : 0;
    if (e.owner) o.Owner = (g.player && e.owner === g.player && (g.player.uuid || g.playerName)) || 'minecraft:player';
    if (e.collar !== undefined) { const ci = NBT_DYE.indexOf(String(e.collar).replace(/^minecraft:/, '')); if (ci >= 0) o.CollarColor = ci; }
    if (e.saddled !== undefined) o.Saddled = !!e.saddled;
  }
  if (e.sitting !== undefined) o.Sitting = !!e.sitting;
  else if (typeof e.sit === 'boolean') o.Sitting = e.sit;
  if (typeof e.setSize === 'function' && typeof e.size === 'number') o.Size = e.size | 0;
  if (e.customName !== undefined) o.CustomName = e.customName;
  if (e.uuid) o.UUID = e.uuid;
  if (e.effects && e.effects.size) o.ActiveEffects = nbtEffects(e);
  return o;
};
const toNum = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const dataEntityTop = (e, g, k) => {
  if (['Health', 'CustomName', 'Pos', 'Rotation', 'Motion', 'Air', 'Fire', 'OnGround', 'Invulnerable', 'NoAI', 'PersistenceRequired', 'Invisible', 'NoGravity', 'Silent', 'Glowing', 'CustomNameVisible', 'Tags', 'Attributes', 'HandItems', 'ArmorItems', 'equipment', 'Inventory', 'foodLevel', 'foodSaturationLevel', 'XpLevel', 'XpProgress', 'SelectedItemSlot',
    'FallDistance', 'PortalCooldown', 'HurtTime', 'DeathTime', 'AbsorptionAmount', 'ActiveEffects', 'Age', 'Sheared', 'Color', 'VillagerData', 'Tame', 'Sitting', 'Saddled', 'Owner', 'CollarColor', 'Size', 'FallFlying'].includes(k)) return true;
  return e === g.player && ['foodLevel', 'foodSaturationLevel', 'XpLevel', 'XpProgress', 'SelectedItemSlot', 'Inventory', 'FallFlying'].includes(k);
};
const applyEquipmentObj = (g, e, eq) => {
  if (!eq || typeof eq !== 'object') return;
  const keys = ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet'];
  if (e === g.player) {
    const sl = e.inv.slots, slotOf = { mainhand: sl && e.inv.sel, offhand: 40, head: 36, chest: 37, legs: 38, feet: 39 };
    for (const k of keys) {
      if (!(k in eq)) continue;
      const slot = slotOf[k]; if (slot === undefined || slot === null) continue;
      if (eq[k] === null) sl[slot] = null;
      else { const st = stackFromData(eq[k], sl[slot]); if (st) sl[slot] = st; }
    }
    return;
  }
  const arm = e.armorItems || (e.armorItems = [null, null, null, null]);
  if ('mainhand' in eq) e.hand = eq.mainhand === null ? null : (stackFromData(eq.mainhand, e.hand) || e.hand);
  if ('offhand' in eq) e.offhand = eq.offhand === null ? null : (stackFromData(eq.offhand, e.offhand) || e.offhand);
  const ai = { head: 0, chest: 1, legs: 2, feet: 3 };
  for (const k in ai) if (k in eq) { const i = ai[k]; if (eq[k] === null) arm[i] = null; else { const st = stackFromData(eq[k], arm[i]); if (st) arm[i] = st; } }
};
const applyEntity = (g, e, d, opts = {}) => {
  if (!d || typeof d !== 'object') return false;
  const oy = _wrldY(g);
  const wantHealth = (d.Health !== undefined && e.health !== undefined) ? toNum(d.Health, e.health) : undefined;
  if (d.CustomName !== undefined) { e.customName = String(d.CustomName); if (d.CustomNameVisible === undefined) e.customNameVisible = true; }
  if (d.CustomNameVisible !== undefined) e.customNameVisible = !!d.CustomNameVisible;
  if (d.Invulnerable !== undefined) e.invulnerable = !!d.Invulnerable;
  if (d.Invisible !== undefined) e.invisible = !!d.Invisible;
  if (d.NoGravity !== undefined) e.noGravity = !!d.NoGravity;
  if (d.Silent !== undefined) e.silent = !!d.Silent;
  if (d.Glowing !== undefined) e.glowing = !!d.Glowing;
  if (e !== g.player) {
    if (d.NoAI !== undefined) e.noAI = !!d.NoAI;
    if (d.PersistenceRequired !== undefined) e.persistent = !!d.PersistenceRequired;
  }
  if (Array.isArray(d.Tags)) e.tags = new Set(d.Tags.map((x) => String(x)));
  if (Array.isArray(d.Pos)) {
    for (let i = 0; i < 3; i++) if (d.Pos[i] !== undefined) e.pos[i] = i === 1 ? toNum(d.Pos[i], e.pos[i] + oy) - oy : toNum(d.Pos[i], e.pos[i]);
    if (e.prev) for (let i = 0; i < 3; i++) e.prev[i] = e.pos[i];
  }
  if (Array.isArray(d.Rotation)) {
    if (d.Rotation[0] !== undefined) e.yaw = toNum(d.Rotation[0], 0) * Math.PI / 180;
    if (d.Rotation[1] !== undefined) e.pitch = -toNum(d.Rotation[1], 0) * Math.PI / 180;
    if (e.prevYaw !== undefined) e.prevYaw = e.yaw;
    if (e.bodyYaw !== undefined) e.bodyYaw = e.yaw;
    if (e.headYaw !== undefined) e.headYaw = e.yaw;
  }
  if (Array.isArray(d.Motion) && e.vel) for (let i = 0; i < 3; i++) if (d.Motion[i] !== undefined) e.vel[i] = toNum(d.Motion[i], e.vel[i] || 0);
  if (d.Air !== undefined && 'air' in e) e.air = Math.max(0, Math.trunc(toNum(d.Air, e.air || 0)));
  if (d.Fire !== undefined) e.fire = Math.max(0, Math.trunc(toNum(d.Fire, e.fire || 0)));
  if (d.OnGround !== undefined) e.onGround = !!d.OnGround;
  if (d.FallDistance !== undefined) e.fallDist = Math.max(0, toNum(d.FallDistance, e.fallDist || 0));
  if (d.PortalCooldown !== undefined) e.portalCooldown = Math.max(0, Math.trunc(toNum(d.PortalCooldown, 0)));
  if (typeof e.health === 'number') {
    if (d.HurtTime !== undefined) e.hurtTime = Math.max(0, Math.trunc(toNum(d.HurtTime, e.hurtTime || 0)));
    if (d.DeathTime !== undefined) e.deathTime = Math.max(0, Math.trunc(toNum(d.DeathTime, e.deathTime || 0)));
  }
  if (Array.isArray(d.ActiveEffects)) {
    if (typeof e.clearEffects === 'function') e.clearEffects();
    for (const it of d.ActiveEffects) {
      const k = nbtEffectKey(it); if (!k) continue;
      const amp = Math.max(0, Math.min(255, Math.trunc(toNum(it.amplifier !== undefined ? it.amplifier : (it.Amplifier !== undefined ? it.Amplifier : it.amp), 0))));
      const durRaw = it.duration !== undefined ? it.duration : (it.Duration !== undefined ? it.Duration : 200);
      const dur = Math.trunc(toNum(durRaw, 200));
      e.addEffect(k, amp, dur === 0 ? 1 : dur, !!toNum(it.ambient !== undefined ? it.ambient : it.Ambient, 0));
    }
  }
  if (d.AbsorptionAmount !== undefined && 'health' in e) e.absorption = Math.max(0, toNum(d.AbsorptionAmount, e.absorption || 0));
  if (typeof e.makeBaby === 'function' && d.Age !== undefined) {
    const age = Math.trunc(toNum(d.Age, 0));
    if (age < 0) {
      if (!e.baby) e.makeBaby();
      e.baby = true; e.growT = Math.max(1, -age);
    } else if (e.baby) {
      if (typeof e.grownUp === 'function') e.grownUp();
      else { e.baby = false; e.w = e.T.w; e.h = e.T.h; e.growT = 0; }
    }
  }
  if ((e.type === 'sheep' || e.type === 'bogged') && d.Sheared !== undefined) e.sheared = !!d.Sheared;
  if (e.type === 'sheep' && d.Color !== undefined) e.woolColor = Math.max(0, Math.min(15, Math.trunc(toNum(d.Color, e.woolColor || 0))));
  if (d.VillagerData && typeof d.VillagerData === 'object' && e.profession !== undefined) {
    let ch = false;
    if (d.VillagerData.profession !== undefined) { const pr = objName(d.VillagerData.profession); if (pr && pr !== e.profession) { e.profession = pr; ch = true; } }
    if (d.VillagerData.type !== undefined) { const vt = objName(d.VillagerData.type); if (vt && vt !== e.vtype) { e.vtype = vt; ch = true; } }
    if (d.VillagerData.level !== undefined) { const lv = Math.max(1, Math.min(5, Math.trunc(toNum(d.VillagerData.level, e.vlevel || 1)))); if (lv !== e.vlevel) { e.vlevel = lv; ch = true; } }
    if (ch) { e.trades = null; if (e.vxp !== undefined) e.vxp = 0; }
  }
  if (NBT_TAMEABLE.includes(e.type)) {
    if (d.Tame !== undefined) {
      const tv = !!d.Tame;
      if ('tame' in e) e.tame = tv;
      if (e.owner !== undefined) { if (!tv) { e.owner = null; e.sitting = false; } else if (!e.owner) { e.owner = g.player; e.sitting = !!e.sitting; } }
      if (tv) e.persistent = true;
    }
    if (d.Owner !== undefined) {
      const ov = d.Owner;
      if (ov === null || ov === '' || ov === 0) e.owner = null;
      else {
        const idStr = Array.isArray(ov) ? '' : String(ov).replace(/^minecraft:/, '');
        const p = g.player;
        if (idStr === '' || (p && (idStr === p.uuid || idStr === g.playerName || idStr === 'player' || idStr === 'Player' || idStr === p.name))) { e.owner = p; e.persistent = true; }
      }
    }
    if (d.CollarColor !== undefined && e.collar !== undefined) {
      let cv = d.CollarColor;
      if (typeof cv === 'number') cv = NBT_DYE[Math.max(0, Math.min(15, Math.trunc(cv)))];
      else cv = String(cv).replace(/^minecraft:/, '').toLowerCase();
      if (NBT_DYE.includes(cv)) e.collar = cv;
    }
    if (d.Saddled !== undefined && e.saddled !== undefined) e.saddled = !!d.Saddled;
  }
  if (d.Sitting !== undefined) {
    if (e.sitting !== undefined) e.sitting = !!d.Sitting;
    if (typeof e.sit === 'boolean') e.sit = !!d.Sitting;
  }
  if (d.Size !== undefined && typeof e.setSize === 'function') {
    const sz = Math.max(1, Math.min(126, Math.trunc(toNum(d.Size, e.size || 1))));
    e.setSize(sz);
  }
  if (e === g.player) {
    if (d.FallFlying !== undefined) e.gliding = !!d.FallFlying;
    if (d.foodLevel !== undefined) e.food = Math.max(0, Math.min(20, Math.trunc(toNum(d.foodLevel, e.food))));
    if (d.foodSaturationLevel !== undefined) e.saturation = Math.max(0, toNum(d.foodSaturationLevel, e.saturation || 0));
    if (d.XpLevel !== undefined) e.xpLevel = Math.max(0, Math.trunc(toNum(d.XpLevel, e.xpLevel || 0)));
    if (d.XpProgress !== undefined) e.xp = Math.max(0, Math.min(1, toNum(d.XpProgress, e.xp || 0)));
    if (d.SelectedItemSlot !== undefined) e.inv.sel = Math.max(0, Math.min(8, Math.trunc(toNum(d.SelectedItemSlot, e.inv.sel))));
    if (Array.isArray(d.Inventory)) {
      const oldSlots = e.inv.slots, arr = new Array(41).fill(null), used = new Set();
      for (let i = 0; i < d.Inventory.length; i++) {
        const it = d.Inventory[i]; if (!it || typeof it !== 'object') continue;
        let slot = Math.trunc(Number(it.Slot));
        if (!Number.isFinite(slot) || slot < 0 || slot >= 41 || used.has(slot)) {
          let dir = Math.trunc(Number(it.Slot));
          if (!Number.isFinite(dir) || dir < 0 || dir >= 41) dir = 0;
          while (dir < 41 && (used.has(dir) || arr[dir])) dir++;
          if (dir >= 41) continue; slot = dir;
        }
        const st = stackFromData(it, oldSlots[slot] || null);
        if (st) { arr[slot] = st; used.add(slot); }
      }
      e.inv.slots = arr;
    }
  } else if (Array.isArray(d.HandItems)) {
    for (let i = 0; i < 2; i++) {
      if (d.HandItems[i] === undefined) continue;
      const cur = i === 0 ? e.hand : e.offhand;
      const st = d.HandItems[i] === null ? null : stackFromData(d.HandItems[i], cur);
      if (i === 0) e.hand = st; else e.offhand = st;
    }
  }
  if (e !== g.player && Array.isArray(d.ArmorItems)) {
    const arm = (e.armorItems || (e.armorItems = [null, null, null, null])).slice();
    for (let i = 0; i < 4; i++) {
      if (d.ArmorItems[i] === undefined) continue;
      arm[i] = d.ArmorItems[i] === null ? null : (stackFromData(d.ArmorItems[i], arm[i] || null) || arm[i] || null);
    }
    e.armorItems = arm;
  }
  if (!opts.skipEquip && d.equipment && typeof d.equipment === 'object' && !Array.isArray(d.equipment)) applyEquipmentObj(g, e, d.equipment);
  if (Array.isArray(d.Attributes)) {
    for (const a of d.Attributes) {
      if (!a || typeof a !== 'object') continue;
      const nm = String(a.Name || '').replace(/^minecraft:/, ''), v = Number(a.Base);
      if (!Number.isFinite(v)) continue;
      if (nm === 'max_health') { e.maxHealth = Math.max(1, v); if (typeof e.health === 'number') e.health = Math.min(e.health, e.maxHealth); continue; }
      if (e === g.player || !e.T) continue;
      if (!e._ownT) { e.T = Object.assign({}, e.T); e._ownT = true; }
      if (nm === 'movement_speed') e.T.speed = Math.max(0, v);
      else if (nm === 'attack_damage') e.T.attack = Math.max(0, v);
      else if (nm === 'armor') e.T.armor = Math.max(0, Math.min(30, v));
    }
  }
  // 原版 /summon 同一份 NBT 里同时写 Attributes 和 Health 时，先按新上限算好最大生命再套 Health
  if (wantHealth !== undefined && e.health !== undefined) e.health = Math.max(0, Math.min(e.maxHealth || 20, wantHealth));
  return true;
};
// 数据路径通用读取/修改：实体、方块实体、storage 共用；op = set / merge / append / prepend / insert / remove
const dataClone = (v) => { if (v === null || typeof v !== 'object') return v; if (Array.isArray(v)) return v.map(dataClone); const o = {}; for (const k in v) o[k] = dataClone(v[k]); return o; };
const dataMutate = (root, parts, op, val, insIdx) => {
  if (!parts.length) return false;
  if (op !== 'remove') val = dataClone(val);
  let o = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    if (o == null || typeof o !== 'object') return false;
    if (o[k] == null) o[k] = typeof parts[i + 1] === 'number' ? [] : {};
    o = o[k];
  }
  if (o == null || typeof o !== 'object') return false;
  const k = parts[parts.length - 1];
  if (op === 'remove') {
    if (Array.isArray(o) && typeof k === 'number') { if (k < 0 || k >= o.length) return false; o.splice(k, 1); return true; }
    if (!(k in o)) return false; delete o[k]; return true;
  }
  if (op === 'set') { o[k] = val; return true; }
  if (op === 'merge') {
    if (o[k] && typeof o[k] === 'object' && val && typeof val === 'object') {
      if (Array.isArray(o[k]) && Array.isArray(val)) { o[k].push(...val); return true; }
      if (!Array.isArray(o[k]) && !Array.isArray(val)) { Object.assign(o[k], val); return true; }
    }
    o[k] = val; return true;
  }
  if (op === 'append' || op === 'prepend' || op === 'insert') {
    if (o[k] === undefined) o[k] = [];
    if (!Array.isArray(o[k])) return false;
    if (op === 'append') o[k].push(val);
    else if (op === 'prepend') o[k].unshift(val);
    else { let idx = Math.trunc(Number(insIdx)); if (!Number.isFinite(idx)) return false; idx = Math.max(0, Math.min(o[k].length, idx)); o[k].splice(idx, 0, val); }
    return true;
  }
  return false;
};
// 给 /execute store entity 和 /data 写实体数据用
const dataEntitySetPath = (g, e, path, val) => {
  const parts = pathParts(path);
  if (!parts.length || !dataEntityTop(e, g, parts[0])) return false;
  if (['Pos', 'Rotation', 'Motion'].includes(parts[0]) && parts.length === 2 && (typeof parts[1] !== 'number' || parts[1] < 0 || parts[1] > 2)) return false;
  const root = entityData(g, e);
  if (!dataMutate(root, parts, 'set', val)) return false;
  return applyEntity(g, e, root);
};
globalThis.dataEntityView = entityData;
globalThis.dataEntityApply = applyEntity;
globalThis.dataEntitySetPath = dataEntitySetPath;
globalThis.snbtParse = snbt;
const slotIndex = (p, name) => {
  const n = String(name || '').toLowerCase();
  if (n.startsWith('hotbar.')) return +n.slice(7);
  if (n.startsWith('inventory.')) return 9 + +n.slice(10);
  if (n === 'weapon.mainhand') return p.inv.sel;
  if (n === 'weapon.offhand') return 40;
  if (n === 'armor.head') return 36; if (n === 'armor.chest') return 37; if (n === 'armor.legs') return 38; if (n === 'armor.feet') return 39;
  if (n === 'container.0') return 0;
  return null;
};

// ---- /scoreboard ----
CMD_RUN.scoreboard = function (ctx, a) {
  const g = this, S = $(g), sub = a[0];
  if (sub === 'objectives') {
    const act = a[1], name = objName(a[2]);
    if (act === 'add') { if (!name) cmdFail('用法：/scoreboard objectives add <名称> <准则>'); if (S.objectives[name]) cmdFail('计分项已存在'); S.objectives[name] = { criterion: a[3] || 'dummy', displayName: a.slice(4).join(' ') || name }; ctx.say('已添加计分项 ' + name); return; }
    if (act === 'remove') { if (!S.objectives[name]) cmdFail('未知计分项'); delete S.objectives[name]; for (const p in S.players) delete S.players[p][name]; for (const ds of ['sidebar', 'list', 'below_name']) if (S.display[ds] === name) delete S.display[ds]; ctx.say('已移除计分项 ' + name); return; }
    if (act === 'list' || !act) { ctx.say(Object.keys(S.objectives).length ? '计分项：' + Object.keys(S.objectives).join(', ') : '没有计分项', '#FFFFFF', true); return; }
    if (act === 'setdisplay') {
      let slot = a[2]; if (slot === 'belowname') slot = 'below_name';
      if (!['sidebar', 'list', 'below_name'].includes(slot)) cmdFail('用法：/scoreboard objectives setdisplay sidebar|list|below_name [计分项]');
      const o = objName(a[3]); if (o && !S.objectives[o]) cmdFail('未知计分项');
      S.display[slot] = o || undefined;
      ctx.say(o ? `已将 ${o} 显示在 ${slot}` : `已清除 ${slot} 的显示`);
      return;
    }
    if (act === 'modify') {
      if (!S.objectives[name]) cmdFail('未知计分项');
      const prop = (a[3] || '').toLowerCase();
      if (prop === 'displayname') { S.objectives[name].displayName = a.slice(4).join(' ') || name; ctx.say('已修改显示名'); return; }
      if (prop === 'criterion') { S.objectives[name].criterion = a[4] || 'dummy'; ctx.say('已修改准则'); return; }
      cmdFail('用法：/scoreboard objectives modify <计分项> displayname|criterion …');
    }
    cmdFail('用法：/scoreboard objectives add|remove|list|setdisplay|modify …');
  }
  if (sub === 'players') {
    const act = a[1], ts = a[2] ? targetNames(g, ctx, a[2]) : [];
    if (act === 'list') { const names = a[2] ? ts : Object.keys(S.players); ctx.say(names.length ? '玩家：' + names.map((n) => n + '（' + Object.keys(S.players[n] || {}).map((o) => o + '=' + scoreOf(g, n, o)).join('，') + '）').join('；') : '没有计分玩家', '#FFFFFF', true); return; }
    if (act === 'set' || act === 'add' || act === 'remove') {
      const o = a[3]; obj(g, o); const v = cmdInt(a[4], '分数');
      for (const n of ts) { const old = scoreOf(g, n, o); setScore(g, n, o, act === 'set' ? v : act === 'add' ? old + v : old - v); }
      ctx.say(`已将 ${ts.length} 个目标的 ${o} 设为 ${v}`); return;
    }
    if (act === 'get') { const o = a[3]; obj(g, o); const sv = scoreOf(g, ts[0], o); g._cmdResult = sv; ctx.say(`${ts[0] || ''} 的 ${o}：${sv}`, '#FFFFFF', true); return; }
    if (act === 'reset') { const o = a[3]; for (const n of ts) if (o) { obj(g, o); delete S.players[n][objName(o)]; } else delete S.players[n]; ctx.say('已重置'); return; }
    if (act === 'enable') {
      const o = a[3]; if (!S.objectives[objName(o)]) cmdFail('未知计分项');
      const trig = S.triggerEnabled || (S.triggerEnabled = {});
      for (const n of ts) (trig[n] || (trig[n] = new Set())).add(objName(o));
      ctx.say(`已允许 ${ts.length} 个目标使用 /trigger ${o}`);
      return;
    }
    if (act === 'operation') {
      const o = a[3], op = a[4], src = a[5], so = a[6]; obj(g, o); obj(g, so);
      for (const n of ts) { const t = scoreOf(g, n, o), s = scoreOf(g, src, so); setScore(g, n, o, op === '=' ? s : op === '+=' ? t + s : op === '-=' ? t - s : op === '*=' ? t * s : op === '/=' ? (s ? t / s : 0) : op === '%=' ? (s ? t % s : 0) : op === '<' ? Math.min(t, s) : op === '>' ? Math.max(t, s) : op === '><' ? s : t); }
      ctx.say('计分运算完成'); return;
    }
    cmdFail('用法：/scoreboard players set|add|remove|get|list|reset|enable|operation …');
  }
  cmdFail('用法：/scoreboard objectives|players …');
};
CMD_RUN.trigger = function (ctx, a) {
  const g = this, o = a[0]; if (!o) cmdFail('用法：/trigger <计分项> [add|set] [值]');
  const S = $(g), name = g.playerName || '玩家';
  if (!S.objectives[objName(o)]) cmdFail('未知计分项');
  const trig = S.triggerEnabled && S.triggerEnabled[name];
  if (!trig || !trig.has(objName(o))) cmdFail('该计分项没有对你开启 /trigger（需要 /scoreboard players enable @s ' + objName(o) + '）');
  const old = scoreOf(g, name, o), v = a[1] === 'set' ? cmdInt(a[2], '分数') : old + (a[2] !== undefined ? cmdInt(a[2], '分数') : 1);
  setScore(g, name, o, v); ctx.say(`${o}：${v}`); return;
};

// ---- /team ----
const team = (g, n) => { g.teams = g.teams || {}; return g.teams[objName(n)]; };
CMD_RUN.team = function (ctx, a) {
  const g = this, S = (g.teams = g.teams || {}), act = a[0], n = objName(a[1]);
  if (act === 'add') { if (!n) cmdFail('用法：/team add <队伍> [显示名]'); if (S[n]) cmdFail('队伍已存在'); S[n] = { name: n, displayName: a.slice(2).join(' ') || n, color: 'white', prefix: '', suffix: '', players: [] }; ctx.say('已创建队伍 ' + n); return; }
  if (act === 'remove') { if (!S[n]) cmdFail('未知队伍'); delete S[n]; for (const t in (g.teams || {})) S[t].players = S[t].players.filter((x) => !S[n] || true); ctx.say('已删除队伍'); return; }
  if (act === 'empty') { if (!S[n]) cmdFail('未知队伍'); S[n].players = []; ctx.say('已清空队伍'); return; }
  if (act === 'join') { if (!S[n]) cmdFail('未知队伍'); const ts = targetNames(g, ctx, a[2] || '@s'); for (const t in S) S[t].players = S[t].players.filter((x) => !ts.includes(x)); for (const x of ts) if (!S[n].players.includes(x)) S[n].players.push(x); ctx.say(`已将 ${ts.join(', ')} 加入 ${n}`); return; }
  if (act === 'leave') { const ts = targetNames(g, ctx, a[1] || '@s'); for (const t in S) S[t].players = S[t].players.filter((x) => !ts.includes(x)); ctx.say('已离开队伍'); return; }
  if (act === 'list') { ctx.say(Object.keys(S).length ? Object.keys(S).map((k) => `${k}（${S[k].players.join(', ') || '空'}）`).join('；') : '没有队伍', '#FFFFFF', true); return; }
  if (act === 'modify') { if (!S[n]) cmdFail('未知队伍'); const prop = a[2], val = a.slice(3).join(' '); if (prop === 'color') S[n].color = val; else if (prop === 'prefix') S[n].prefix = val; else if (prop === 'suffix') S[n].suffix = val; else if (prop === 'friendlyfire' || prop === 'seeFriendlyInvisibles') S[n][prop] = /true|allow/i.test(val); else cmdFail('未知队伍属性'); ctx.say('队伍已修改'); return; }
  cmdFail('用法：/team add|remove|empty|join|leave|list|modify …');
};

// ---- 方块容器数据视图：内部 slots → 原版 Items [{Slot,id,count}]（兼容旧 slots 路径） ----
const blockSlotsOf = (be) => {
  if (!be || typeof be !== 'object') return null;
  if (Array.isArray(be.slots)) return be.slots;
  if (be.type === 'furnace') return [be.input || null, be.fuel || null, be.output || null];
  return null;
};
const blockSlotsApply = (be, arr) => {
  if (Array.isArray(be.slots)) { be.slots = arr; return; }
  if (be.type === 'furnace') { be.input = arr[0] || null; be.fuel = arr[1] || null; be.output = arr[2] || null; }
};
const dataBool = (v) => typeof v === 'string' ? !(v === '' || v === '0' || v === '0b' || v === 'false') : !!v;
const blockSignSideView = (t) => ({ messages: [0, 1, 2, 3].map((i) => String((t && t.l && t.l[i]) || '')), color: (t && t.c) || 'black', has_glowing_text: (t && t.g) ? 1 : 0 });
const blockSignSideApply = (dst, src) => {
  if (!src || typeof src !== 'object') return;
  if (!dst.l) dst.l = ['', '', '', ''];
  if (Array.isArray(src.messages)) for (let i = 0; i < 4; i++) dst.l[i] = String(src.messages[i] == null ? '' : src.messages[i]);
  if (src.color !== undefined) dst.c = String(src.color).replace(/^minecraft:/, '');
  if (src.has_glowing_text !== undefined) dst.g = dataBool(src.has_glowing_text);
};
const blockDataView = (be) => {
  if (!be || typeof be !== 'object') return be;
  const arr = blockSlotsOf(be);
  const skip = new Set(['slots', 'Items', 'input', 'fuel', 'output']);
  if (be.type === 'sign') { skip.add('text'); skip.add('waxed'); }
  else if (be.type === 'command_block') ['command', 'track', 'auto', 'powered', 'met', 'success', 'output'].forEach((k) => skip.add(k));
  else if (be.type === 'banner') skip.add('patterns');
  else if (be.type === 'pot') skip.add('sherds');
  else if (be.type === 'jukebox') ['disc', 'plSlot', 'plDone'].forEach((k) => skip.add(k));
  else if (be.type === 'lectern') ['book', 'page'].forEach((k) => skip.add(k));
  const v = {};
  for (const k in be) if (!skip.has(k)) v[k] = be[k];
  if (be.type === 'sign') {
    const t = be.text || {};
    v.front_text = blockSignSideView(t.f); v.back_text = blockSignSideView(t.b);
    v.is_waxed = (t.wax || be.waxed) ? 1 : 0;
    Object.defineProperty(v, 'text', { value: be.text, enumerable: false, writable: true, configurable: true });
  } else if (be.type === 'command_block') {
    v.Command = String(be.command || '');
    v.TrackOutput = be.track !== false ? 1 : 0;
    v.auto = be.auto ? 1 : 0;
    v.powered = be.powered ? 1 : 0;
    v.conditionMet = be.met ? 1 : 0;
    v.SuccessCount = Math.max(0, be.success | 0);
    v.LastOutput = String(be.output || '');
  } else if (be.type === 'banner') {
    v.patterns = (be.patterns || []).map(([p, col]) => ({ color: String(col), pattern: 'minecraft:' + String(p).replace(/^minecraft:/, '') }));
  } else if (be.type === 'pot') {
    v.sherds = (be.sherds || []).map((k) => typeof k === 'number' ? 'minecraft:' + ((ITEMS[k] && ITEMS[k].key) || 'brick') : (/^minecraft:/.test(k) ? k : 'minecraft:' + k));
  } else if (be.type === 'jukebox') {
    v.RecordItem = be.disc ? (stackNBT(be.disc) || { id: 'minecraft:air', count: 1 }) : { id: 'minecraft:air', count: 1 };
    v.IsPlaying = be.disc && be.plDone === false ? 1 : 0;
    v.ticks_since_song_started = 0;
  } else if (be.type === 'lectern') {
    if (be.book) v.Book = stackNBT(be.book);
    v.Page = Math.max(0, be.page | 0);
  }
  if (arr) {
    Object.defineProperty(v, 'slots', { value: Array.isArray(be.slots) ? be.slots : arr.slice(), enumerable: false, writable: true, configurable: true });
    v.Items = [];
    for (let i = 0; i < arr.length; i++) {
      const st = arr[i]; if (!st || ITEMS[st.id] === undefined) continue;
      v.Items.push({ Slot: i, id: 'minecraft:' + ITEMS[st.id].key, count: st.count });
    }
  }
  return v;
};
const blockDataApply = (be, view, changedRoot) => {
  if (!be || !view || typeof view !== 'object') return;
  const skip = new Set(['slots', 'Items', 'text']);
  if (be.type === 'sign') ['front_text', 'back_text', 'is_waxed', 'waxed'].forEach((k) => skip.add(k));
  else if (be.type === 'command_block') ['Command', 'TrackOutput', 'auto', 'powered', 'conditionMet', 'SuccessCount', 'LastOutput', 'UpdateLastExecution'].forEach((k) => skip.add(k));
  else if (be.type === 'banner') skip.add('patterns');
  else if (be.type === 'pot') skip.add('sherds');
  else if (be.type === 'jukebox') ['RecordItem', 'IsPlaying', 'ticks_since_song_started'].forEach((k) => skip.add(k));
  else if (be.type === 'lectern') ['Book', 'Page'].forEach((k) => skip.add(k));
  for (const k in view) if (!skip.has(k)) be[k] = view[k];
  if (be.type === 'sign') {
    let old = be.text || (be.text = { f: { l: ['', '', '', ''], c: 'black', g: false }, b: { l: ['', '', '', ''], c: 'black', g: false } });
    if (!old.f) old.f = { l: ['', '', '', ''], c: 'black', g: false };
    if (!old.b) old.b = { l: ['', '', '', ''], c: 'black', g: false };
    if ('front_text' in view) blockSignSideApply(old.f, view.front_text);
    if ('back_text' in view) blockSignSideApply(old.b, view.back_text);
    if ('is_waxed' in view) old.wax = dataBool(view.is_waxed);
    // 旧版内部路径兼容：{text:{f:...}} 写入的是另一个对象时直接用新对象
    if (view.text && view.text !== old && typeof view.text === 'object') {
      if (!view.text.f) view.text.f = old.f; if (!view.text.b) view.text.b = old.b;
      be.text = view.text; old = view.text;
    }
  } else if (be.type === 'command_block') {
    if ('Command' in view) be.command = String(view.Command == null ? '' : view.Command);
    if ('TrackOutput' in view) be.track = dataBool(view.TrackOutput);
    if ('auto' in view) be.auto = dataBool(view.auto);
    if ('powered' in view) be.powered = dataBool(view.powered);
    if ('conditionMet' in view) be.met = dataBool(view.conditionMet);
    if ('SuccessCount' in view) be.success = Math.max(0, Math.min(2147483647, Math.trunc(Number(view.SuccessCount) || 0)));
    if ('LastOutput' in view) be.output = String(view.LastOutput == null ? '' : view.LastOutput);
  } else if (be.type === 'banner' && Array.isArray(view.patterns)) {
    be.patterns = view.patterns.map((o) => [String((o && o.pattern) || '').replace(/^minecraft:/, ''), String((o && o.color) || 'white')]);
  } else if (be.type === 'pot' && Array.isArray(view.sherds)) {
    be.sherds = view.sherds.map((s) => String(s || 'brick').replace(/^minecraft:/, ''));
  } else if (be.type === 'jukebox' && 'RecordItem' in view) {
    const it = view.RecordItem, idRaw = String(it && (it.id != null ? it.id : it.Id) || '').replace(/^minecraft:/i, '').toLowerCase();
    if (!it || !idRaw || idRaw === 'air') be.disc = null;
    else { const st = stackFromData(it, be.disc); if (st) { st.count = 1; be.disc = st; } }
  } else if (be.type === 'lectern') {
    if ('Book' in view) {
      const it = view.Book, idRaw = String(it && (it.id != null ? it.id : it.Id) || '').replace(/^minecraft:/i, '').toLowerCase();
      if (!it || !idRaw || idRaw === 'air') delete be.book; else { const st = stackFromData(it, be.book); if (st) be.book = st; }
    }
    if ('Page' in view) be.page = Math.max(0, Math.trunc(Number(view.Page) || 0));
  }
  if (changedRoot === 'slots') { if (Array.isArray(view.slots)) blockSlotsApply(be, view.slots); return; }
  if (changedRoot === 'Items' || (changedRoot == null && Array.isArray(view.Items))) {
    const oldSlots = blockSlotsOf(be) || [], items = Array.isArray(view.Items) ? view.Items : [];
    let maxSlot = -1;
    for (const it of items) { if (it && Number.isFinite(+it.Slot)) maxSlot = Math.max(maxSlot, Math.floor(+it.Slot)); }
    let n = Math.min(256, Math.max(oldSlots.length || 27, maxSlot + 1));
    if (be.type === 'furnace') n = 3;
    const slots = new Array(n).fill(null);
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const slot = Math.floor(+it.Slot); if (!(slot >= 0 && slot < n)) continue;
      const idRaw = String(it.id != null ? it.id : (it.Id != null ? it.Id : '')).replace(/^minecraft:/i, '').toLowerCase();
      const id = ITEM_KEY[idRaw]; if (id === undefined) continue;
      const cntRaw = it.count != null ? it.count : (it.Count != null ? it.Count : 1);
      const count = Math.max(1, Math.min(6400, Math.floor(Number(cntRaw) || 1)));
      const old = oldSlots[slot];
      let st;
      if (old && ITEMS[old.id] && ITEMS[old.id].key === idRaw) st = Object.assign({}, old, { count });
      else st = { id, count, dmg: 0 };
      slots[slot] = st;
    }
    blockSlotsApply(be, slots);
  }
};
globalThis.blockDataView = blockDataView;
globalThis.blockDataApply = blockDataApply;

// ---- /data ----
CMD_RUN.data = function (ctx, a) {
  const g = this, act = a[0];
  if (!act) cmdFail('用法：/data get|merge|modify …');
  const blockAt = (x, y, z) => {
    const k = x + ',' + y + ',' + z, be = g.blockEntities && g.blockEntities.get(k);
    if (be) return be;
    const bid = g.world ? g.world.getBlock(x, y, z) : 0;
    return { id: BLOCKS[bid] ? BLOCKS[bid].key : 'air', meta: g.world ? g.world.getMeta(x, y, z) : 0 };
  };
  const blockEntityAt = (x, y, z) => {
    const k = x + ',' + y + ',' + z;
    if (g.blockEntities && g.blockEntities.get(k)) return g.blockEntities.get(k);
    const bid = g.world ? g.world.getBlock(x, y, z) : 0, b = BLOCKS[bid], key = b && b.key || '';
    if (key === 'chest' || key === 'barrel' || /shulker/.test(key) || (b && b.chestLike)) return g.getBlockEntity(x, y, z, 'chest');
    if (/furnace|smoker|campfire/.test(key)) return g.getBlockEntity(x, y, z, 'furnace');
    return g.getBlockEntity(x, y, z, 'data');
  };
  const readSource = (words) => {
    const kind = words[0];
    if (kind === 'entity') {
      if (!words[1]) cmdFail('/data modify … from entity 需要目标');
      const e = cmdTargets(ctx, words[1])[0]; if (!e) cmdFail('未找到实体');
      return getPath(entityData(g, e), words.slice(2).join(' '));
    }
    if (kind === 'block') {
      if (words.length < 4) cmdFail('/data modify … from block 需要坐标');
      const [x, y, z] = cmdBlockPos(ctx, words[1], words[2], words[3]);
      return getPath(blockDataView(blockAt(x, y, z)), words.slice(4).join(' '));
    }
    if (kind === 'storage') {
      const id = objName(words[1]);
      return getPath((g.dataStorage && g.dataStorage[id]) || {}, words.slice(2).join(' '));
    }
    cmdFail('未知数据来源：' + (kind || '（空）'));
  };
  if (act === 'get') {
    const kind = a[1], src = a[2], path = a.slice(3).join(' ');
    // /data get 的 result：数字路径给数值（向下取整），其它成功为 1；/execute store result … run data get 依赖它
    const setRes = (v) => { g._cmdResult = (typeof v === 'number' && Number.isFinite(v)) ? Math.floor(v) : 1; };
    if (kind === 'entity') { const e = cmdTargets(ctx, src)[0]; if (!e) cmdFail('未找到实体'); const d = entityData(g, e), v = path ? getPath(d, path) : d; setRes(v); ctx.say(fmtData(v), '#FFFFFF', true); return; }
    if (kind === 'block') { const [x, y, z] = cmdBlockPos(ctx, a[2], a[3], a[4]); let be = g.blockEntities && g.blockEntities.get(x + ',' + y + ',' + z); if (!be) { const bid = g.world ? g.world.getBlock(x, y, z) : 0; be = { id: BLOCKS[bid] ? BLOCKS[bid].key : 'air', meta: g.world ? g.world.getMeta(x, y, z) : 0 }; } const view = blockDataView(be); const v = a[5] ? getPath(view, a.slice(5).join(' ')) : view; setRes(v); ctx.say(fmtData(v), '#FFFFFF', true); return; }
    if (kind === 'storage') { const v = a[3] ? getPath(g.dataStorage && g.dataStorage[objName(a[2])] || {}, a.slice(3).join(' ')) : (g.dataStorage && g.dataStorage[objName(a[2])] || {}); setRes(v); ctx.say(fmtData(v), '#FFFFFF', true); return; }
    cmdFail('用法：/data get entity|block|storage …');
  }
  if (act === 'remove') {
    const kind = a[1];
    if (kind === 'entity') {
      if (!a[2] || !a[3]) cmdFail('用法：/data remove entity <目标> <路径>');
      const e = cmdTargets(ctx, a[2])[0]; if (!e) cmdFail('未找到实体');
      const path = a[3], parts = pathParts(path);
      if (!parts.length || !dataEntityTop(e, g, parts[0])) cmdFail('暂不支持修改实体数据路径「' + path + '」');
      const root = entityData(g, e);
      let cp = parts, exactEquip = false;
      if (parts[0] === 'equipment') {
        if (parts.length < 2) { for (const k of ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet']) delete root.equipment[k]; applyEntity(g, e, root, { skipEquip: true }); ctx.say('已移除实体数据'); return; }
        const ek = parts[1], EK = ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet'];
        if (!EK.includes(ek)) cmdFail('未知的装备槽位：' + ek);
        exactEquip = parts.length === 2;
        if (e !== g.player) {
          const mp = { mainhand: ['HandItems', 0], offhand: ['HandItems', 1], head: ['ArmorItems', 0], chest: ['ArmorItems', 1], legs: ['ArmorItems', 2], feet: ['ArmorItems', 3] }[ek];
          cp = [mp[0], mp[1], ...parts.slice(2)];
          if (!dataMutate(root, cp, exactEquip ? 'set' : 'remove', exactEquip ? null : undefined)) cmdFail('无法移除实体数据路径「' + path + '」');
          applyEntity(g, e, root, { skipEquip: true }); ctx.say('已移除实体数据'); return;
        }
        const slot = { mainhand: e.inv.sel, offhand: 40, head: 36, chest: 37, legs: 38, feet: 39 }[ek];
        const idx = root.Inventory.findIndex((it) => it && Math.trunc(+it.Slot) === slot);
        if (idx < 0) cmdFail('该装备槽没有物品：' + path);
        cp = ['Inventory', idx, ...parts.slice(2)];
        if (!dataMutate(root, cp, exactEquip ? 'remove' : 'remove')) cmdFail('无法移除实体数据路径「' + path + '」');
        applyEntity(g, e, root, { skipEquip: true }); ctx.say('已移除实体数据'); return;
      }
      if (!dataMutate(root, cp, 'remove')) cmdFail('无法移除实体数据路径「' + path + '」');
      applyEntity(g, e, root, { skipEquip: true }); ctx.say('已移除实体数据'); return;
    }
    if (kind === 'block') {
      if (a.length < 6) cmdFail('用法：/data remove block <x> <y> <z> <路径>');
      const [x, y, z] = cmdBlockPos(ctx, a[2], a[3], a[4]), be = blockEntityAt(x, y, z), view = blockDataView(be), parts = pathParts(a[5]);
      if (!parts.length || !dataMutate(view, parts, 'remove')) cmdFail('无法移除方块数据路径「' + a[5] + '」');
      blockDataApply(be, view, parts[0]); ctx.say('已移除方块数据'); return;
    }
    if (kind === 'storage') {
      const id = objName(a[2]), store = g.dataStorage && g.dataStorage[id], parts = pathParts(a[3]);
      if (!store || !parts.length || !dataMutate(store, parts, 'remove')) cmdFail('无法移除存储数据路径「' + (a[3] || '') + '」');
      ctx.say('已移除存储数据'); return;
    }
    cmdFail('用法：/data remove entity|block|storage …');
  }
  if (act === 'merge') {
    const kind = a[1], src = a[2], val = snbt(a.slice(kind === 'block' ? 5 : 3).join(' '));
    if (kind === 'entity') { const e = cmdTargets(ctx, src)[0]; if (!e) cmdFail('未找到实体'); applyEntity(g, e, val); ctx.say('已合并实体数据'); return; }
    if (kind === 'block') { const [x, y, z] = cmdBlockPos(ctx, a[2], a[3], a[4]); const be = blockEntityAt(x, y, z); const view = blockDataView(be); Object.assign(view, val); const ch = val && Array.isArray(val.Items) ? 'Items' : (val && Array.isArray(val.slots) ? 'slots' : null); blockDataApply(be, view, ch); ctx.say('已合并方块数据'); return; }
    if (kind === 'storage') { const id = objName(a[2]); (g.dataStorage = g.dataStorage || {})[id] = Object.assign(g.dataStorage[id] || {}, val); ctx.say('已合并存储数据'); return; }
    cmdFail('用法：/data merge entity|block|storage …');
  }
  if (act === 'modify') {
    const kind = a[1];
    let src, path, op, tail;
    if (kind === 'entity') { src = a[2]; path = a[3]; op = a[4]; tail = 5; }
    else if (kind === 'block') { if (a.length < 7) cmdFail('用法：/data modify block <x> <y> <z> <路径> <操作> …'); src = [a[2], a[3], a[4]]; path = a[5]; op = a[6]; tail = 7; }
    else if (kind === 'storage') { src = a[2]; path = a[3]; op = a[4]; tail = 5; }
    else cmdFail('/data modify 支持 entity / block / storage');
    if (!['set', 'merge', 'append', 'prepend', 'insert', 'remove'].includes(op)) cmdFail('未知的修改操作：' + (op || '（空）'));
    const parts = pathParts(path);
    if (!parts.length) cmdFail('/data modify 需要数据路径');
    let val, mode = '', insIdx;
    if (op === 'insert') { insIdx = a[tail]; mode = a[tail + 1]; tail += 2; if (mode !== 'value' && mode !== 'from') cmdFail('用法：/data modify … insert <序号> value|from …'); }
    else if (op !== 'remove') { mode = a[tail]; tail += 1; if (mode !== 'value' && mode !== 'from') cmdFail('用法：/data modify … ' + op + ' value|from …'); }
    if (mode === 'from') val = readSource(a.slice(tail));
    else if (mode === 'value') { try { val = snbt(a.slice(tail).join(' ')); } catch (e) { cmdFail('NBT 格式有误：' + (e.message || e)); } }
    if (kind === 'entity') {
      const e = cmdTargets(ctx, src)[0]; if (!e) cmdFail('未找到实体');
      if (!dataEntityTop(e, g, parts[0])) cmdFail('暂不支持修改实体数据路径「' + path + '」');
      if (['Pos', 'Rotation', 'Motion'].includes(parts[0]) && parts.length === 2 && (typeof parts[1] !== 'number' || parts[1] < 0 || parts[1] > 2)) cmdFail('实体数据路径下标超出范围：' + path);
      // 1.21.5+ 的 equipment.{mainhand,offhand,head,chest,legs,feet} 别名；映射到本版真实的物品栏 / 生物装备数组
      if (parts[0] === 'equipment') {
        if (parts.length === 1) {
          if ((op === 'set' || op === 'merge') && val && typeof val === 'object' && !Array.isArray(val)) { applyEntity(g, e, { equipment: val }); ctx.say('已修改实体数据'); return; }
          cmdFail('无法修改实体数据路径「' + path + '」');
        }
        const ek = parts[1], EK = ['mainhand', 'offhand', 'head', 'chest', 'legs', 'feet'];
        if (!EK.includes(ek)) cmdFail('未知的装备槽位：' + ek + '（可用 mainhand/offhand/head/chest/legs/feet）');
        if (e !== g.player) {
          const mp = { mainhand: ['HandItems', 0], offhand: ['HandItems', 1], head: ['ArmorItems', 0], chest: ['ArmorItems', 1], legs: ['ArmorItems', 2], feet: ['ArmorItems', 3] }[ek];
          const root = entityData(g, e);
          if (!dataMutate(root, [mp[0], mp[1], ...parts.slice(2)], op, val, insIdx)) cmdFail('无法修改实体数据路径「' + path + '」');
          applyEntity(g, e, root, { skipEquip: true });
          ctx.say('已修改实体数据'); return;
        }
        const slot = { mainhand: e.inv.sel, offhand: 40, head: 36, chest: 37, legs: 38, feet: 39 }[ek];
        const root = entityData(g, e);
        let idx = root.Inventory.findIndex((it) => it && Math.trunc(+it.Slot) === slot);
        if (idx < 0) {
          if (parts.length === 2 && (op === 'set' || op === 'merge') && val && typeof val === 'object' && !Array.isArray(val)) {
            const v = dataClone(val); if (v.Slot === undefined) v.Slot = slot;
            root.Inventory.push(v);
            applyEntity(g, e, root, { skipEquip: true });
            ctx.say('已修改实体数据'); return;
          }
          cmdFail('该装备槽没有物品，无法修改路径「' + path + '」');
        }
        let vv = val;
        if (parts.length === 2 && (op === 'set' || op === 'merge') && vv && typeof vv === 'object' && !Array.isArray(vv)) { vv = dataClone(vv); if (vv.Slot === undefined) vv.Slot = slot; }
        if (!dataMutate(root, ['Inventory', idx, ...parts.slice(2)], op, vv, insIdx)) cmdFail('无法修改实体数据路径「' + path + '」');
        applyEntity(g, e, root, { skipEquip: true });
        ctx.say('已修改实体数据'); return;
      }
      const oldRoot = entityData(g, e), root = oldRoot;
      const oldInvSlots = Array.isArray(oldRoot.Inventory) ? oldRoot.Inventory.map((it) => (it && it.Slot !== undefined ? it.Slot : undefined)) : [];
      if (!dataMutate(root, parts, op, val, insIdx)) cmdFail('无法修改实体数据路径「' + path + '」');
      // 直接改 Inventory 时，如果新值没写 Slot，沿用该位置原来的槽位号，避免物品跳格
      if (parts[0] === 'Inventory' && Array.isArray(root.Inventory)) {
        for (let i = 0; i < root.Inventory.length; i++) {
          const it = root.Inventory[i];
          if (it && typeof it === 'object' && it.Slot === undefined && oldInvSlots[i] !== undefined) it.Slot = oldInvSlots[i];
        }
      }
      applyEntity(g, e, root, { skipEquip: true });
      ctx.say('已修改实体数据'); return;
    }
    if (kind === 'block') {
      const [x, y, z] = cmdBlockPos(ctx, src[0], src[1], src[2]);
      const be = blockEntityAt(x, y, z);
      const view = blockDataView(be);
      if (!dataMutate(view, parts, op, val, insIdx)) cmdFail('无法修改方块数据路径「' + path + '」');
      blockDataApply(be, view, parts[0]);
      ctx.say('已修改方块数据'); return;
    }
    if (kind === 'storage') {
      const id = objName(src), store = (g.dataStorage = g.dataStorage || {})[id] || (g.dataStorage[id] = {});
      if (!dataMutate(store, parts, op, val, insIdx)) cmdFail('无法修改存储数据路径「' + path + '」');
      ctx.say('已修改存储数据'); return;
    }
  }
  cmdFail('用法：/data get|merge|modify …');
};

// ---- /item ----
CMD_RUN.item = function (ctx, a) {
  const g = this, act = a[0];
  if (act === 'modify') {
    const ts = needPlayers(cmdTargets(ctx, a[1])), slot = String(a[2] || ''), mid = a[3];
    const fns = typeof DataPacks !== 'undefined' && DataPacks.itemModifier ? DataPacks.itemModifier(mid) : null;
    if (!fns) cmdFail('未知的物品修改器：' + (mid || '（空）'));
    let n = 0;
    for (const p of ts) {
      const i = slotIndex(p, slot);
      if (i === null) cmdFail('无效槽位：' + slot);
      if (!p.inv.slots[i]) continue;
      const out = dpApplyItemModifier(fns, p.inv.slots[i]);
      p.inv.slots[i] = out || null; n++;
    }
    if (!n) cmdFail('目标的那一格没有物品（或槽位名不对）');
    ctx.say(`已把修改器 ${stripNs(mid)} 用在 ${n} 个物品上`); return;
  }
  if (act !== 'replace') cmdFail('用法：/item modify <目标> <槽位> <修改器> 或 /item replace entity|block …');
  const kind = a[1];
  if (kind === 'entity') {
    const ts = needPlayers(cmdTargets(ctx, a[2])), slot = a[3], st = a[5] ? cmdItem(a[5]) : null, n = a[6] !== undefined ? cmdInt(a[6], '数量', 1, 6400) : 1;
    for (const p of ts) { const i = slotIndex(p, slot); if (i === null) cmdFail('无效槽位：' + slot); p.inv.slots[i] = st ? { ...st, count: n } : null; }
    ctx.say('物品栏已替换'); return;
  }
  if (kind === 'block') {
    const [x, y, z] = cmdBlockPos(ctx, a[2], a[3], a[4]), slot = a[5], st = a[6] ? cmdItem(a[7]) : null, n = a[7] !== undefined ? cmdInt(a[8], '数量', 1, 6400) : 1;
    const be = g.getBlockEntity(x, y, z, 'container'); if (!be.slots) be.slots = new Array(27).fill(null); be.slots[+String(slot).replace(/\D/g, '')] = st ? { ...st, count: n } : null;
    ctx.say('容器槽位已替换'); return;
  }
  cmdFail('用法：/item replace entity|block …');
};

// ---- /loot ----
CMD_RUN.loot = function (ctx, a) {
  const g = this, act = a[0];
    if (!['give', 'spawn', 'insert', 'replace'].includes(act)) cmdFail('用法：/loot give|spawn|insert|replace …');
  let table = stripNs(a[a.length - 1]);
  let items = [];
  const roll = (name) => { try { return Loot.roll(name, Math.random); } catch (e) { return []; } };
  items = roll(table);
  if (!items.length) { table = 'chests/abandoned_mineshaft'; items = roll(table); }
  if (!items.length) items = [{ id: ITEMS.bread.id, count: 3, dmg: 0 }, { id: ITEMS.iron_ingot.id, count: 2, dmg: 0 }];
  if (!items.length) cmdFail('未知战利品表：' + a[a.length - 1]);
  if (act === 'spawn') { const pos = cmdPos(ctx, a[1], a[2], a[3]); for (const st of items) g.dropItem(pos[0], pos[1], pos[2], st); ctx.say('已生成战利品'); return; }
  const target = act === 'give' || act === 'replace' ? cmdTargets(ctx, a[1]) : null;
  if (act === 'give') { for (const p of needPlayers(target)) for (const st of items) p.inv.add(st); ctx.say('已给予战利品'); return; }
  if (act === 'insert') { const [x, y, z] = cmdBlockPos(ctx, a[1], a[2], a[3]); const be = g.getBlockEntity(x, y, z, 'container'); be.slots = be.slots || []; for (const st of items) be.slots.push(st); ctx.say('已放入容器'); return; }
  if (act === 'replace') { const p = needPlayers(target)[0], slot = a[2], i = slotIndex(p, slot), st = items[0]; if (st) p.inv.slots[i] = st; ctx.say('已替换'); return; }
};

// ---- /advancement ----
CMD_RUN.advancement = function (ctx, a) {
  const g = this, act = a[0];
  if (act === 'grant' || act === 'revoke') {
    const names = targetNames(g, ctx, a[1]), how = a[2], key = stripNs(a[3] || '');
    if (how === 'all' || !key) { if (act === 'grant') for (const k in ADVANCEMENTS) g.grant(k); else g.adv = {}; ctx.say('已更新全部进度'); return; }
    if (act === 'grant') { if (!ADVANCEMENTS[key]) cmdFail('未知进度：' + key); g.grant(key); ctx.say('已授予进度 ' + key); }
    else { delete g.adv[key]; ctx.say('已撤销进度 ' + key); }
    return;
  }
  if (act === 'list') { ctx.say('已完成的进度：' + Object.keys(g.adv || {}).join(', '), '#FFFFFF', true); return; }
  cmdFail('用法：/advancement grant|revoke <目标> only|all <进度>');
};

// ---- /attribute ----
CMD_RUN.attribute = function (ctx, a) {
  const g = this, e = cmdTargets(ctx, a[0])[0], attr = stripNs(a[1]), sub = a[2];
  if (!e) cmdFail('未找到实体'); if (!attr) cmdFail('用法：/attribute <目标> <属性> get|base …');
  const base = () => attr === 'max_health' ? (e.maxHealth || 20) : attr === 'movement_speed' ? 0.1 : attr === 'attack_damage' ? 1 : attr === 'armor' ? 0 : 0;
  if (!sub || sub === 'get') { ctx.say(`${attr} 的值为 ${base()}`, '#FFFFFF', true); return; }
  if (sub === 'base') {
    if ((a[3] || 'get') === 'get') { ctx.say(`${attr} 的基础值为 ${base()}`, '#FFFFFF', true); return; }
    const v = +a[4]; if (isNaN(v)) cmdFail('无效数值');
    if (attr === 'max_health') e.maxHealth = v; if (attr === 'movement_speed') e.speedAttr = v;
    g.attributes = g.attributes || {}; g.attributes[attr] = v; ctx.say(`${attr} 的基础值已设为 ${v}`); return;
  }
  if (sub === 'modifier') { const op = a[3], id = a[4], v = +a[6] || 0; g.attributes = g.attributes || {}; (g.attributes.mods || (g.attributes.mods = {}))[id] = { attr, op, value: v }; ctx.say('属性修饰符已保存'); return; }
  cmdFail('用法：/attribute <目标> <属性> get|base get|set|modifier …');
};

// ---- /worldborder ----
CMD_RUN.worldborder = function (ctx, a) {
  const g = this, b = (g.worldBorder = g.worldBorder || { center: [0, 0], size: 59999968, damage: 0.2, buffer: 5, warning: 5 });
  const act = a[0];
  if (!act || act === 'get') { ctx.say(`世界边界：中心 ${b.center[0]} ${b.center[1]}，大小 ${b.size}`, '#FFFFFF', true); return; }
  if (act === 'set') { b.size = +a[1]; ctx.say('世界边界已设为 ' + b.size); return; }
  if (act === 'center') { b.center = [+a[1] || 0, +a[2] || 0]; ctx.say('世界边界中心已设置'); return; }
  if (act === 'damage') { if (a[1] === 'amount') b.damage = +a[2]; else if (a[1] === 'buffer') b.buffer = +a[2]; ctx.say('世界边界伤害已设置'); return; }
  if (act === 'warning') { b.warning = +a[2]; ctx.say('世界边界警告已设置'); return; }
  cmdFail('用法：/worldborder get|set|center|damage|warning …');
};

// ---- /forceload ----
CMD_RUN.forceload = function (ctx, a) {
  const g = this, act = a[0], w = g.world;
  if (act === 'query') { ctx.say('强制加载区块：' + ((g.forceLoaded || []).join(', ') || '无'), '#FFFFFF', true); return; }
  if (act !== 'add' && act !== 'remove') cmdFail('用法：/forceload add|remove|query <x z> [x z]');
  const x1 = Math.floor(+a[1] || 0), z1 = Math.floor(+a[2] || 0), x2 = a[3] !== undefined ? Math.floor(+a[3]) : x1, z2 = a[4] !== undefined ? Math.floor(+a[4]) : z1;
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++) {
    const key = x + ',' + z; g.forceLoaded = g.forceLoaded || [];
    if (act === 'add') { if (!g.forceLoaded.includes(key)) g.forceLoaded.push(key); if (g.loadChunk) g.loadChunk(x >> 4, z >> 4); }
    else g.forceLoaded = g.forceLoaded.filter((k) => k !== key);
  }
  ctx.say(act === 'add' ? '已强制加载区块' : '已取消强制加载'); return;
};

// ---- /spectate ----
CMD_RUN.spectate = function (ctx, a) {
  const g = this, target = a[0] ? cmdTargets(ctx, a[0])[0] : null;
  if (!target) { if (g.mode === 'spectator') g.setMode('survival'); ctx.say('已退出旁观'); return; }
  const old = g.mode; g.setMode('spectator'); g.player.pos = [...target.pos]; g.player.vel = [0, 0, 0];
  g.spectateReturn = old; ctx.say('正在旁观 ' + (target.customName || target.type || '实体')); return;
};

// ---- /bossbar ----
CMD_RUN.bossbar = function (ctx, a) {
  const g = this, B = (g.bossBars = g.bossBars || {}), act = a[0], id = objName(a[1]);
  if (act === 'add') { B[id] = { name: a.slice(2).join(' ') || id, value: 0, max: 100, color: 'white' }; ctx.say('已创建 Boss 条'); return; }
  if (act === 'remove') { delete B[id]; ctx.say('已移除 Boss 条'); return; }
  if (act === 'list') { ctx.say(Object.keys(B).join(', ') || '没有 Boss 条', '#FFFFFF', true); return; }
  if (!B[id]) cmdFail('未知 Boss 条');
  if (act === 'set') { const prop = a[2], v = a[3]; if (prop === 'value') B[id].value = +v; else if (prop === 'max') B[id].max = +v; else if (prop === 'name') B[id].name = a.slice(3).join(' '); else if (prop === 'color') B[id].color = v; else if (prop === 'visible') B[id].visible = /true/i.test(v); ctx.say('Boss 条已修改'); return; }
  if (act === 'get') { ctx.say(fmtData(B[id]), '#FFFFFF', true); return; }
  cmdFail('用法：/bossbar add|remove|list|set|get …');
};

// ---- /schedule ----
CMD_RUN.schedule = function (ctx, a) {
  const g = this, act = a[0];
  if (act === 'clear') { g.scheduled = []; ctx.say('已清除计划任务'); return; }
  if (act !== 'function') cmdFail('用法：/schedule function <命令> <时间>');
  const last = a[a.length - 1], ticks = cmdTime(last); if (!isFinite(ticks)) cmdFail('需要时间');
  const text = a.slice(1, -1).join(' ');
  if (!text) cmdFail('缺少要执行的命令');
  (g.scheduled = g.scheduled || []).push({ t: g.tickCount + ticks, cmd: text });
  ctx.say('已计划在 ' + ticks + ' tick 后执行：/' + text); return;
};

// ---- /function：执行数据包里的函数（datapack.js），没有就找游戏里注册的旧函数表；支持 /return（返回值会写进 _cmdResult） ----
CMD_RUN.function = function (ctx, a) {
  const g = this, raw = String(a[0] === undefined ? '' : a[0]).replace(/^minecraft:/, '');
  if (!raw) cmdFail('用法：/function <命名空间>:<路径>');
  const r = exeRunFunction(g, raw, { pos: ctx.pos, rot: ctx.rot, entity: ctx.entity, name: ctx.name },
    { say: (m, color, always) => ctx.say(m, color || '#AAAAAA', always), fail: (m) => ctx.say(m, '#FF5555') });
  if (!r.ran) cmdFail(r.reason || ('找不到函数「' + raw + '」（数据包里没有，或者不是启用状态）'));
  this._cmdResult = r.value || 0; this._cmdOk = true;
};
// ---- /save、/reload、/spreadplayers、/fillbiome、/kick、/op、/deop：补上原版常用但本版之前没有入口的命令 ----
CMD_RUN.save = function (ctx) { this.saveWorld(true).then(() => ctx.say('世界已保存'), () => ctx.say('保存失败', '#FF5555')); };
CMD_RUN.reload = function (ctx) {
  if (typeof DataPacks !== 'undefined') { DataPacks.load(); DataPacks.apply(); ctx.say('已重新加载数据包：' + DataPacks.enabledCount() + ' 个启用'); return; }
  ctx.say('已重新加载（方块与配方保持内置）');
};
CMD_RUN.stop = function (ctx) { ctx.say('正在停止世界'); this.quitToTitle(); };
CMD_RUN.op = function (ctx, a) { const n = a[0] || (this.playerName || '玩家'); (this.ops = this.ops || new Set()).add(n); ctx.say(n + ' 已被设为管理员（本地房间内有效）'); };
CMD_RUN.deop = function (ctx, a) { const n = a[0] || (this.playerName || '玩家'); this.ops && this.ops.delete(n); ctx.say(n + ' 已取消管理员'); };
CMD_RUN.kick = function (ctx, a) { const n = a[0]; if (!this.p2pHost || !n) cmdFail('只有本地房间房主可以踢人'); const p = [...this.p2pHost.peers.values()].find((q) => q.name === n); if (!p) cmdFail('房间里没有这个玩家'); p.link.send({ t: 'kicked', reason: '房主把你移出了房间' }); setTimeout(() => this.p2pHost.dropPeer(p.id, '被房主移出'), 300); ctx.say('已移出 ' + n); };
CMD_RUN.spreadplayers = function (ctx, a) {
  // 原版：/spreadplayers <中心 x z> <最小距离> <最大距离> <respectTeams> <目标>
  // 也接受旧写法 /spreadplayers <x> <z> <距离> <最大> [目标]，中心支持 ~
  const g = this, w = g.world, isBool = (v) => v === 'true' || v === 'false';
  let dist, maxRange, targets, respect = false;
  if (a.length >= 6 && isBool(a[4])) { dist = +a[2] || 0; maxRange = +a[3] || 0; respect = a[4] === 'true'; targets = a[5]; }
  else if (a.length >= 5 && isBool(a[4])) { dist = +a[2] || 0; maxRange = +a[3] || 0; respect = a[4] === 'true'; targets = a[5]; }
  else { dist = +a[2] || 0; maxRange = +a[3] || 0; targets = a[4]; }
  if (!(maxRange > 0)) maxRange = Math.max(dist, dist + 10);
  const c = cmdPos(ctx, a[0] === undefined ? '~' : a[0], '~', a[1] === undefined ? '~' : a[1]);
  const cx = Math.floor(c[0]), cz = Math.floor(c[2]);
  const list = targets ? needTargets(cmdTargets(ctx, targets)) : [g.player];
  if (maxRange < dist) maxRange = dist;
  let k = 0;
  for (const e of list) {
    const ang = respect ? Math.random() * Math.PI * 2 : (k++ / Math.max(1, list.length)) * Math.PI * 2;
    const r = dist + Math.random() * Math.max(0, maxRange - dist);
    const x = Math.floor(cx + Math.cos(ang) * r), z = Math.floor(cz + Math.sin(ang) * r);
    cmdEnsureChunk(g, x, z);
    const y = w.isLoaded(x, z) ? w.surfaceY(x, z) + 1 : (e.pos[1] || 64);
    e.pos = [x + .5, y, z + .5]; if (e.prev) e.prev = [...e.pos]; if (e.vel) e.vel = [0, 0, 0];
  }
  this._cmdResult = list.length;
  ctx.say(`已将 ${list.length} 个目标分散到 ${cx} ${cz} 周围`); return;
};
CMD_RUN.fillbiome = function (ctx, a) {
  const g = this, w = g.world, x1 = Math.floor(+a[1]), y1 = Math.floor(+a[2]), z1 = Math.floor(+a[3]), x2 = Math.floor(+a[4]), z2 = Math.floor(+a[5]), biome = String(a[6] || 'plains').replace(/^minecraft:/, '');
  const id = (typeof BI !== 'undefined' && BI[biome.toUpperCase()] != null) ? BI[biome.toUpperCase()] : (typeof BI !== 'undefined' ? BI.PLAINS : 1);
  for (let x = Math.min(x1, x2); x <= Math.max(x1, x2); x++) for (let z = Math.min(z1, z2); z <= Math.max(z1, z2); z++) { const ch = w.getChunk(x >> 4, z >> 4); if (ch && ch.biome) ch.biome[(z & 15) * 16 + (x & 15)] = id; }
  ctx.say('已把区域生物群系设为 ' + biome); return;
};
CMD_RUN.place = function (ctx, a) { cmdFail('本版 /place 支持 /place structure 与 /place feature；请用对应子命令'); };

// （命令补全规格已全部移入 commands.js，按原版 26.3 命令树实现；这里只保留执行器与 HUD）

// ---- HUD：侧边栏计分板 + Boss 条 + 世界边界提示 ----
const _hud2 = UI.prototype.drawHUD;
UI.prototype.drawHUD = function (...args) {
  const r = _hud2.apply(this, args);
  const g = this.game; if (!g || g.state !== 'play' || g.net) return r;
  const S = g.scoreboard;
  if (S && S.display && S.display.sidebar && S.objectives[S.display.sidebar]) {
    const o = S.display.sidebar, rows = Object.keys(S.players).map((n) => [n, scoreOf(g, n, o)]).filter((x) => S.players[x[0]][o] !== undefined).sort((a, b) => b[1] - a[1]).slice(0, 15);
    const w = 160, x = this.w - w - 4, y = 38; const c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(x, y, w, 14 + rows.length * 9);
    Font.center(c, S.objectives[o].displayName || o, x + w / 2, y + 3, '#FFFF55');
    rows.forEach(([n, v], i) => { Font.draw(c, n, x + 5, y + 14 + i * 9, '#FFFFFF'); const s = String(v); Font.draw(c, s, x + w - 6 - Font.width(s), y + 14 + i * 9, '#FFFFFF'); });
  }
  if (g.bossBars) {
    let y = 36;
    for (const id in g.bossBars) { const b = g.bossBars[id]; if (b.visible === false) continue; const w = 220, x = (this.w - w) / 2;
      Font.center(this.ctx, b.name || id, this.w / 2, y, '#FFFFFF');
      this.ctx.fillStyle = 'rgba(0,0,0,.6)'; this.ctx.fillRect(x, y + 10, w, 8);
      this.ctx.fillStyle = b.color === 'red' ? '#FF5555' : b.color === 'blue' ? '#5555FF' : '#FFFFFF'; this.ctx.fillRect(x, y + 10, w * Math.min(1, (b.value || 0) / (b.max || 100)), 8);
      y += 28;
    }
  }
  return r;
};

// ---- 每 tick：计划任务、世界边界 ------
const _tick2 = Game.prototype.tick;
Game.prototype.tick = function (...args) {
  const r = _tick2.apply(this, args);
  if (this.state !== 'play') return r;
  const b = this.worldBorder, p = this.player;
  if (this.net) {
    if (b && p && b.size < 1000) {
      const dx = Math.abs(p.pos[0] - b.center[0]), dz = Math.abs(p.pos[2] - b.center[1]);
      if (Math.max(dx, dz) > b.size / 2 + b.buffer && this.tickCount % 20 === 0) p.hurt(b.damage || 0, { type: 'worldborder' });
    }
    return r;
  }
  if (this.scheduled && this.scheduled.length) {
    const due = this.scheduled.filter((s) => s.t <= this.tickCount);
    this.scheduled = this.scheduled.filter((s) => s.t > this.tickCount);
    for (const s of due) try { cmdExec(this, '/' + s.cmd); } catch (e) { this.ui.message('计划命令失败：' + e.message, '#FF5555'); }
  }
  if (b && p && b.size < 1000) {
    const dx = Math.abs(p.pos[0] - b.center[0]), dz = Math.abs(p.pos[2] - b.center[1]);
    if (Math.max(dx, dz) > b.size / 2 + b.buffer && this.tickCount % 20 === 0) p.hurt(b.damage || 0, { type: 'worldborder' });
  }
  return r;
};

// ---- 保存/读取：scoreboard、team、属性和强制加载区块随世界保存 ------
const _save2 = Game.prototype.saveWorld;
Game.prototype.saveWorld = function (quiet) {
  if (this.worldMeta && this.state === 'play') {
    this.worldMeta.scoreboard = this.scoreboard || { objectives: {}, players: {}, display: {} };
    this.worldMeta.teams = this.teams || {};
    this.worldMeta.attributes = this.attributes || {};
    this.worldMeta.forceLoaded = this.forceLoaded || [];
    this.worldMeta.worldBorder = this.worldBorder || null;
  }
  return _save2.call(this, quiet);
};
const _load2 = Game.prototype.loadWorld;
Game.prototype.loadWorld = async function (id) {
  const r = await _load2.call(this, id);
  if (this.worldMeta) {
    this.scoreboard = this.worldMeta.scoreboard || { objectives: {}, players: {}, display: {} };
    this.teams = this.worldMeta.teams || {};
    this.attributes = this.worldMeta.attributes || {};
    this.forceLoaded = this.worldMeta.forceLoaded || [];
    this.worldBorder = this.worldMeta.worldBorder || { center: [0, 0], size: 59999968, damage: 0.2, buffer: 5, warning: 5 };
  }
  return r;
};
const _create2 = Game.prototype.createWorld;
Game.prototype.createWorld = function (...a) {
  const r = _create2.apply(this, a); const init = () => { this.scoreboard = { objectives: {}, players: {}, display: {} }; this.teams = {}; this.attributes = {}; this.forceLoaded = []; this.worldBorder = { center: [0, 0], size: 59999968, damage: 0.2, buffer: 5, warning: 5 }; };
  if (r && r.then) return r.then((v) => { init(); return v; }); init(); return r;
};
})();

// ===== 26l: /recipe /compute /waypoint /posteffect /dialog /fetchprofile /publish /unpublish /debug /test =====
(() => {
const norm = (s) => String(s || '').replace(/^minecraft:/, '');
const isPlayerEnt = (g, e) => !!e && (e === g.player || (e.type === 'player' && !e.dead));
const playerTargets = (ctx, w, usage) => {
  if (!w) cmdFail('用法：' + usage);
  const list = cmdTargets(ctx, w).filter((e) => isPlayerEnt(ctx.g, e));
  if (!list.length) cmdFail('未找到玩家：' + w);
  return list;
};
const whoOf = (g, list) => (list.length === 1 ? cmdName(g, list[0]) : `${list.length} 名玩家`);

// ---- /recipe give|take <目标> <*|配方> ----
// g.knownRecipes：未设置（null）＝ 全部配方已知（配方书显示全部，和以前一样）；是一个 Set 时只显示这些 id 对应的结果。
CMD_RUN.recipe = function (ctx, a) {
  const g = this, act = a[0];
  if (act !== 'give' && act !== 'take') cmdFail('用法：/recipe give|take <目标> <*|配方>');
  if (!a[1] || !a[2]) cmdFail('用法：/recipe ' + act + ' <目标> <*|配方>');
  const targets = playerTargets(ctx, a[1], '/recipe ' + act + ' <目标> <*|配方>');
  const ids = (typeof CMD_RECIPES_IDS !== 'undefined' && CMD_RECIPES_IDS) || [];
  const id = norm(a[2]);
  if (id !== '*' && !ids.includes(id)) cmdFail('未知的配方：' + a[2]);
  const set = g.knownRecipes instanceof Set ? g.knownRecipes : null; // null = 全部已知
  const who = whoOf(g, targets);
  const bump = () => {
    g.recipeVer = (g.recipeVer || 0) + 1;
    const scr = g.ui && g.ui.screen;
    if (scr && scr.bookKey !== undefined) scr.bookKey = '';
  };
  if (act === 'give') {
    if (id === '*') {
      if (!set) cmdFail('没有学会任何新配方（已经学会全部配方）');
      const n = ids.reduce((c, x) => c + (set.has(x) ? 0 : 1), 0);
      if (!n) cmdFail('没有学会任何新配方（已经学会全部配方）');
      g.knownRecipes = null; bump();
      ctx.say(`已为 ${who} 解锁 ${n} 个配方`, '#55FF55', true);
      g._cmdResult = n; return;
    }
    if (!set || set.has(id)) cmdFail('没有学会任何新配方');
    set.add(id); bump();
    ctx.say(`已为 ${who} 解锁 1 个配方（${id}）`, '#55FF55', true);
    g._cmdResult = 1; return;
  }
  // take
  if (id === '*') {
    const n = set ? set.size : ids.length;
    if (!n) cmdFail('没有可以遗忘的配方');
    g.knownRecipes = new Set(); bump();
    ctx.say(`已从 ${who} 移除 ${n} 个配方`, '#FFFF55', true);
    g._cmdResult = n; return;
  }
  const cur = set || new Set(ids);
  if (!set) g.knownRecipes = cur;
  if (!cur.has(id)) cmdFail('没有可以遗忘的配方');
  cur.delete(id); bump();
  ctx.say(`已从 ${who} 移除 1 个配方（${id}）`, '#FFFF55', true);
  g._cmdResult = 1;
};

// ---- /compute <default|block|entity> <float|integer> <提供器> [倍率] ----
// 26.4.1 原版数据 data/minecraft/context_{int,float}_provider/*.json（共 30 个）
const EXE_COMPUTE = {"int":{"brewing/uses_default":20,"compostable/always_add_one":1,"compostable/low":{"type":"minecraft:number_dispatcher","cases":[{"condition":{"type":"minecraft:match_block","blocks":"minecraft:composter","state":{"level":"0"}},"value":1}],"default":{"type":"minecraft:weighted_list","distribution":[{"data":1,"weight":30},{"data":0,"weight":70}]}},"compostable/low_medium":{"type":"minecraft:number_dispatcher","cases":[{"condition":{"type":"minecraft:match_block","blocks":"minecraft:composter","state":{"level":"0"}},"value":1}],"default":{"type":"minecraft:weighted_list","distribution":[{"data":1,"weight":50},{"data":0,"weight":50}]}},"compostable/medium":{"type":"minecraft:number_dispatcher","cases":[{"condition":{"type":"minecraft:match_block","blocks":"minecraft:composter","state":{"level":"0"}},"value":1}],"default":{"type":"minecraft:weighted_list","distribution":[{"data":1,"weight":65},{"data":0,"weight":35}]}},"compostable/medium_high":{"type":"minecraft:number_dispatcher","cases":[{"condition":{"type":"minecraft:match_block","blocks":"minecraft:composter","state":{"level":"0"}},"value":1}],"default":{"type":"minecraft:weighted_list","distribution":[{"data":1,"weight":85},{"data":0,"weight":15}]}},"cooking/fast_burn_time_reduction_factor":2,"cooking/normal_burn_time_reduction_factor":1,"cooking/time_bamboo":{"type":"minecraft:div","left":50,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_blaze_rod":{"type":"minecraft:div","left":2400,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_boats":{"type":"minecraft:div","left":1200,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_coal":{"type":"minecraft:div","left":1600,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_coal_block":{"type":"minecraft:div","left":16000,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_dried_kelp_block":{"type":"minecraft:div","left":4001,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_dry_plants":{"type":"minecraft:div","left":100,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_hanging_signs":{"type":"minecraft:div","left":800,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_lava_bucket":{"type":"minecraft:div","left":20000,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_roots":{"type":"minecraft:div","left":300,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wood_blocks":{"type":"minecraft:div","left":300,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wood_items_extra_small":{"type":"minecraft:div","left":100,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wood_items_large":{"type":"minecraft:div","left":200,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wood_items_small":{"type":"minecraft:div","left":300,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wood_slabs":{"type":"minecraft:div","left":150,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wool":{"type":"minecraft:div","left":100,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wool_carpets":{"type":"minecraft:div","left":67,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}},"cooking/time_wool_slabs":{"type":"minecraft:div","left":50,"right":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_burn_time_reduction_factor","on_true":"minecraft:cooking/fast_burn_time_reduction_factor"}}},"float":{"brewing/speed_default":1.0,"cooking/fast_speed_multiplier":2.0,"cooking/normal_speed_multiplier":1.0,"cooking/speed_default":{"type":"minecraft:conditional","condition":"minecraft:block/fast_cooking","on_false":"minecraft:cooking/normal_speed_multiplier","on_true":"minecraft:cooking/fast_speed_multiplier"}}};
const exeCtxBlock = (g, pos) => {
  const w = g.world, x = Math.floor(pos[0]), y = Math.floor(pos[1]), z = Math.floor(pos[2]);
  let id = 0, meta = 0;
  try { id = w.getBlock(x, y, z); meta = w.getMeta(x, y, z) || 0; } catch (e) { }
  const b = BLOCKS[id];
  return { x, y, z, id, meta, key: b ? b.key : '' };
};
const exeFastCooking = (blk) => !!blk && (blk.key === 'smoker' || blk.key === 'blast_furnace');
const exePropOf = (blk, k) => {
  try { if (typeof Features !== 'undefined' && Features.propOf) { const v = Features.propOf(blk.id, blk.meta, k); if (v !== undefined && v !== null) return v; } } catch (e) { }
  try { if (typeof vanillaState === 'function' && BLOCKS[blk.id]) { const p = vanillaState(BLOCKS[blk.id], blk.meta, null).p || {}; return p[k]; } } catch (e) { }
  return undefined;
};
const exeTagHas = (tag, key) => {
  try {
    if (typeof BLOCK_TAGS !== 'undefined' && BLOCK_TAGS) {
      const t = BLOCK_TAGS[tag];
      if (Array.isArray(t)) return t.includes(key);
      if (t && Array.isArray(t.values)) return t.values.includes(key);
    }
  } catch (e) { }
  return false;
};
const exeMatchBlock = (blk, cond) => {
  if (!blk || !blk.key || !cond || !cond.blocks) return false;
  let list = cond.blocks;
  if (typeof list === 'string') list = list.trim().split(/\s+/);
  if (!Array.isArray(list)) return false;
  const ok = list.some((raw) => {
    const s = String(raw || '');
    if (s.startsWith('#')) return exeTagHas(norm(s.slice(1)), blk.key);
    return norm(s) === blk.key;
  });
  if (!ok) return false;
  const st = cond.state || {};
  for (const k in st) {
    const want = (Array.isArray(st[k]) ? st[k] : String(st[k]).split('|')).map(String);
    const cur = exePropOf(blk, k);
    if (cur === undefined || !want.includes(String(cur))) return false;
  }
  return true;
};
const exeComputeResolve = (node, blk, kind, depth) => {
  if (depth > 32) cmdFail('计算提供器嵌套过深');
  if (typeof node === 'number') return node;
  if (typeof node === 'string') {
    const id = norm(node), tbl = kind === 'float' ? EXE_COMPUTE.float : EXE_COMPUTE.int;
    if (!(id in tbl)) cmdFail('未知的计算提供器：' + node);
    return exeComputeResolve(tbl[id], blk, kind, depth + 1);
  }
  if (!node || typeof node !== 'object') cmdFail('无效的计算提供器数据');
  const t = norm(node.type || '');
  if (t === 'div') {
    const right = Number(exeComputeResolve(node.right, blk, kind, depth + 1));
    if (!right) cmdFail('计算时除以 0');
    return Number(exeComputeResolve(node.left, blk, kind, depth + 1)) / right;
  }
  if (t === 'conditional') {
    const cond = norm(node.condition);
    if (cond !== 'block/fast_cooking') cmdFail('不支持的条件：' + node.condition);
    return exeComputeResolve(exeFastCooking(blk) ? node.on_true : node.on_false, blk, kind, depth + 1);
  }
  if (t === 'number_dispatcher') {
    for (const c of node.cases || []) {
      const cc = c && c.condition, ct = norm(cc && cc.type);
      let ok = false;
      if (ct === 'match_block') ok = exeMatchBlock(blk, cc);
      else if (ct === 'all_of' || ct === 'any_of') {
        const terms = (cc && (cc.terms || cc.conditions)) || [];
        const res = terms.map((x) => norm(x && x.type) === 'match_block' && exeMatchBlock(blk, x));
        ok = ct === 'all_of' ? res.every(Boolean) : res.some(Boolean);
      } else cmdFail('不支持的调度条件：' + (cc && cc.type));
      if (ok) return exeComputeResolve(c && c.value, blk, kind, depth + 1);
    }
    return exeComputeResolve(node.default, blk, kind, depth + 1);
  }
  if (t === 'weighted_list') {
    const dist = (node.distribution || []).filter(Boolean);
    let total = 0; for (const d of dist) total += Number(d.weight) || 0;
    if (!(total > 0) || !dist.length) cmdFail('加权列表为空');
    let r = Math.random() * total, pick = dist[dist.length - 1];
    for (const d of dist) { r -= Number(d.weight) || 0; if (r < 0) { pick = d; break; } }
    return exeComputeResolve(pick.data, blk, kind, depth + 1);
  }
  cmdFail('不支持的提供器类型：' + node.type);
};
CMD_RUN.compute = function (ctx, a) {
  const g = this, src = a[0];
  let rest, targets = null, blk = null;
  if (src === 'default') { rest = a.slice(1); blk = exeCtxBlock(g, ctx.pos); }
  else if (src === 'block') {
    if (a[1] === undefined || a[2] === undefined || a[3] === undefined) cmdFail('用法：/compute block <x> <y> <z> <float|integer> <提供器>');
    const pos = cmdBlockPos(ctx, a[1], a[2], a[3]); rest = a.slice(4); blk = exeCtxBlock(g, pos);
  } else if (src === 'entity') {
    targets = cmdTargets(ctx, a[1] === undefined ? '' : a[1]); if (!targets.length) cmdFail('未找到实体'); rest = a.slice(2);
  } else cmdFail('用法：/compute <default|block <x> <y> <z>|entity <目标>> <float|integer> <提供器> [倍率]');
  const kind = rest[0];
  if (kind !== 'float' && kind !== 'integer') cmdFail('用法：/compute … <float|integer> <提供器> [倍率]');
  const pid = norm(rest[1]);
  if (!pid) cmdFail('缺少计算提供器');
  const tbl = kind === 'float' ? EXE_COMPUTE.float : EXE_COMPUTE.int;
  if (!(pid in tbl)) cmdFail('未知的' + (kind === 'float' ? '浮点' : '整数') + '计算提供器：' + rest[1]);
  let scale = 1;
  if (kind === 'float' && rest[2] !== undefined) {
    scale = Number(rest[2]);
    if (!Number.isFinite(scale)) cmdFail('无效的倍率：' + rest[2]);
  }
  let out = 0;
  const calc = (b, label) => {
    const raw = Number(exeComputeResolve(tbl[pid], b, kind, 0));
    const val = kind === 'float' ? Math.floor(raw * scale) : Math.trunc(raw);
    const note = kind === 'float' ? `（${raw}${scale !== 1 ? ' × ' + scale : ''}，向下取整）` : `（${raw}）`;
    ctx.say(`${label ? label + ' 的 ' : ''}计算结果（${pid}）：${val}${note}`, '#FFFFFF', true);
    out = val;
  };
  if (targets) for (const e of targets) calc(exeCtxBlock(g, e.pos), cmdName(g, e));
  else calc(blk, '');
  g._cmdResult = out;
};

// ---- /waypoint list | modify <实体> color|style … ----
const EXE_WAYPOINT_STYLES = ['default', 'bowtie'];
CMD_RUN.waypoint = function (ctx, a) {
  const g = this, act = a[0];
  if (act === 'list') {
    const p = g.player, dim = p ? p.dim : 0;
    const pts = [], seen = new Set();
    const add = (name, e) => {
      const k = (e && e.id) || name; if (seen.has(k)) return; seen.add(k);
      pts.push(name);
    };
    if (p && isPlayerEnt(g, p)) add(cmdName(g, p), p);
    for (const e of g.entities || []) if (isPlayerEnt(g, e) && (e.dim === undefined || e.dim === dim)) add(cmdName(g, e), e);
    const H = g.p2pHost;
    if (H && H.peers && typeof H.peers.values === 'function') for (const pr of H.peers.values()) {
      if (pr && pr.joined && (pr.dim === undefined || pr.dim === dim)) add(pr.name || '玩家', pr);
    }
    if (!pts.length) { ctx.say('当前维度没有路径点', '#AAAAAA', true); g._cmdResult = 0; return; }
    ctx.say(`当前维度有 ${pts.length} 个路径点：${pts.join(', ')}`, '#FFFFFF', true);
    g._cmdResult = pts.length; return;
  }
  if (act !== 'modify') cmdFail('用法：/waypoint list | /waypoint modify <实体> <color|style> …');
  if (!a[1] || !a[2]) cmdFail('用法：/waypoint modify <实体> color <颜色|hex <#RRGGBB>|reset> | style <样式|reset>');
  const tgt = cmdTargets(ctx, a[1])[0];
  if (!tgt) cmdFail('未找到实体：' + a[1]);
  const nm = cmdName(g, tgt);
  if (a[2] === 'color') {
    const c = a[3];
    if (!c) cmdFail('用法：/waypoint modify <实体> color <颜色|hex <#RRGGBB>|reset>');
    if (c === 'reset') { delete tgt.waypointColor; ctx.say(`已重置 ${nm} 的路径点颜色`, '#FFFFFF', true); return; }
    if (c === 'hex') {
      let h = String(a[4] || '').replace(/^#/, '');
      if (!/^[0-9a-fA-F]{6}$/.test(h)) cmdFail('无效的十六进制颜色：' + (a[4] || ''));
      h = '#' + h.toLowerCase();
      tgt.waypointColor = h;
      ctx.say(`路径点颜色已改为 ${h}`, '#FFFFFF', true); return;
    }
    const key = norm(c);
    if (typeof CMD_TEAM_COLORS === 'undefined' || !CMD_TEAM_COLORS.includes(key)) cmdFail('未知的颜色：' + c + '（可用：' + ((typeof CMD_TEAM_COLORS !== 'undefined' && CMD_TEAM_COLORS.join(', ')) || '') + '，或 hex <#RRGGBB>）');
    tgt.waypointColor = (typeof CMD_COLORS !== 'undefined' && CMD_COLORS[key]) || key;
    ctx.say(`路径点颜色已改为 ${key}`, '#FFFFFF', true); return;
  }
  if (a[2] === 'style') {
    const s = a[3];
    if (!s) cmdFail('用法：/waypoint modify <实体> style <样式|reset>');
    if (s === 'reset') { delete tgt.waypointStyle; ctx.say(`已重置 ${nm} 的路径点样式`, '#FFFFFF', true); return; }
    const k = norm(s);
    if (!EXE_WAYPOINT_STYLES.includes(k)) cmdFail('未知的路径点样式：' + s + '（可用：' + EXE_WAYPOINT_STYLES.join(', ') + '）');
    tgt.waypointStyle = k;
    ctx.say(`路径点样式已修改（${k}）`, '#FFFFFF', true); return;
  }
  cmdFail('用法：/waypoint modify <实体> <color|style> …');
};

// ---- /posteffect add|remove|clear|list ----
const EXE_POSTFX = { blur: 1, creeper: 1, entity_outline: 1, invert: 1, spider: 1 };
function exePostFxApply(g, none) {
  try { if (typeof document === 'undefined') return; } catch (e) { return; }
  try {
    const fx = (!none && g.player && Array.isArray(g.player.postEffects)) ? g.player.postEffects : [];
    let f = '';
    if (fx.includes('invert')) f += 'invert(1) ';
    if (fx.includes('blur')) f += 'blur(3px) ';
    if (fx.includes('spider')) f += 'sepia(1) hue-rotate(55deg) saturate(1.8) ';
    if (fx.includes('creeper')) f += 'grayscale(0.55) contrast(1.5) ';
    if (fx.includes('entity_outline')) f += 'contrast(1.3) brightness(1.15) ';
    const cv = g.canvas || document.getElementById('gl');
    if (cv && cv.style) cv.style.filter = f.trim();
    let ov = document.getElementById('exe-postfx');
    if (!ov && document.body) {
      ov = document.createElement('div'); ov.id = 'exe-postfx';
      ov.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;pointer-events:none;z-index:1;display:none;';
      if (cv && cv.parentNode) cv.parentNode.insertBefore(ov, cv.nextSibling); else document.body.appendChild(ov);
    }
    if (ov && ov.style) {
      const bg = fx.includes('creeper') ? 'rgba(40,150,40,0.30)' : fx.includes('spider') ? 'radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, rgba(25,60,15,0.72) 100%)' : '';
      ov.style.display = bg ? 'block' : 'none';
      ov.style.background = bg;
    }
  } catch (e) { }
}
CMD_RUN.posteffect = function (ctx, a) {
  const g = this, act = a[0];
  if (act === 'list') {
    const targets = playerTargets(ctx, a[1], '/posteffect list <目标>');
    for (const e of targets) {
      const fx = (e.postEffects || []).slice(), nm = cmdName(g, e);
      if (!fx.length) ctx.say(`${nm} 没有任何后处理效果`, '#AAAAAA', true);
      else ctx.say(`${nm} 有 ${fx.length} 个后处理效果：${fx.join(', ')}`, '#FFFFFF', true);
    }
    g._cmdResult = (targets[0].postEffects || []).length; return;
  }
  if (act !== 'add' && act !== 'remove' && act !== 'clear') cmdFail('用法：/posteffect <add|remove|clear|list> <目标> [效果]');
  const targets = playerTargets(ctx, a[1], '/posteffect ' + act + ' <目标> [效果]');
  const who = whoOf(g, targets);
  if (act === 'clear') {
    let any = false;
    for (const e of targets) { if (e.postEffects && e.postEffects.length) any = true; e.postEffects = []; }
    if (!any) cmdFail('玩家没有任何可以移除的后处理效果');
    exePostFxApply(g);
    ctx.say(`已移除 ${who} 的全部后处理效果`, '#FFFFFF', true);
    g._cmdResult = targets.length; return;
  }
  const id = norm(a[2]);
  if (!id) cmdFail('用法：/posteffect ' + act + ' <目标> <效果>');
  if (!EXE_POSTFX[id]) cmdFail('未知的后处理效果：' + a[2] + '（可用：' + Object.keys(EXE_POSTFX).join(', ') + '）');
  if (act === 'add') {
    let n = 0;
    for (const e of targets) { const fx = e.postEffects || (e.postEffects = []); if (!fx.includes(id)) { fx.push(id); n++; } }
    if (!n) cmdFail('玩家已经拥有该后处理效果');
    exePostFxApply(g);
    ctx.say(`已为 ${who} 添加后处理效果 ${id}`, '#FFFFFF', true);
    g._cmdResult = n; return;
  }
  let n = 0;
  for (const e of targets) { const fx = e.postEffects || []; const i = fx.indexOf(id); if (i >= 0) { fx.splice(i, 1); n++; } }
  if (!n) cmdFail('玩家没有该后处理效果');
  exePostFxApply(g);
  ctx.say(`已从 ${who} 移除后处理效果 ${id}`, '#FFFFFF', true);
  g._cmdResult = n;
};
// 回到主菜单时把后处理滤镜清掉
if (typeof Game !== 'undefined' && Game.prototype.startTitle) {
  const _exeStartTitle = Game.prototype.startTitle;
  Game.prototype.startTitle = function (...args) { try { exePostFxApply(this, true); } catch (e) { } return _exeStartTitle.apply(this, args); };
}

// ---- /dialog show|clear <目标> [对话框] ----
const EXE_DIALOG_INFO = {
  custom_options: { title: '自定义选项', lines: ['自定义选项列表是空的', '（数据包可以向这里加入按钮）'] },
  quick_actions: { title: '快捷操作', lines: ['快捷操作列表是空的', '（数据包可以向这里加入动作）'] },
  server_links: { title: '服务器链接', lines: ['没有可用的服务器链接'] },
};
class ExeDialogScreen extends MenuScreen {
  constructor(game, id, parent) {
    super(game, null);
    this.dialog = id; this.parent = parent || null; this.pauses = true; this.bgDim = 0.6; this.blurBg = false; this.isExeDialog = true;
    this.info = EXE_DIALOG_INFO[id] || { title: '对话框', lines: [] };
    this.title = this.info.title; this.titleY = 36;
  }
  layout() {
    const u = this.game.ui, bw = Math.min(160, u.w - 16);
    this.widgets = [{ x: Math.floor(u.w / 2 - bw / 2), y: u.h - 36, w: bw, h: 20, label: '返回', onClick: () => this.back() }];
  }
  back() { const ui = this.game.ui; if (this.parent) ui.open(this.parent); else ui.close(); }
  onEsc() { this.back(); }
  drawExtra(ui) {
    const c = ui.ctx;
    let y = this.titleY + 26;
    for (const ln of this.info.lines || []) { Font.center(c, ln, ui.w / 2, y, '#CCCCCC'); y += 16; }
    Font.center(c, '（' + this.dialog + '）', ui.w / 2, y + 6, '#888888');
  }
}
CMD_RUN.dialog = function (ctx, a) {
  const g = this, act = a[0];
  if (act !== 'show' && act !== 'clear') cmdFail('用法：/dialog show|clear <目标> [对话框]');
  const targets = playerTargets(ctx, a[1], '/dialog ' + act + ' <目标> [对话框]');
  const who = whoOf(g, targets);
  const me = targets.includes(g.player);
  if (act === 'show') {
    const id = norm(a[2]);
    if (!id) cmdFail('用法：/dialog show <目标> <对话框>');
    if (!EXE_DIALOG_INFO[id]) cmdFail('未知的对话框：' + a[2] + '（可用：' + Object.keys(EXE_DIALOG_INFO).join(', ') + '）');
    if (me && g.ui) {
      const prev = g.ui.screen && !g.ui.screen.isExeDialog ? g.ui.screen : null;
      g.ui.open(new ExeDialogScreen(g, id, prev));
    }
    ctx.say(`已向 ${who} 显示对话框 ${id}`, '#FFFFFF', true);
    g._cmdResult = targets.length; return;
  }
  if (me && g.ui && g.ui.screen && g.ui.screen.isExeDialog) {
    const scr = g.ui.screen;
    if (scr.parent) g.ui.open(scr.parent); else g.ui.close();
  }
  ctx.say(`已关闭 ${who} 的对话框`, '#FFFFFF', true);
  g._cmdResult = targets.length;
};

// ---- /fetchprofile entity|name|id ----
CMD_RUN.fetchprofile = function (ctx, a) {
  const g = this, kind = a[0];
  if (kind === 'entity') {
    if (!a[1]) cmdFail('用法：/fetchprofile entity <实体>');
    const tgt = cmdTargets(ctx, a[1])[0];
    if (!tgt) cmdFail('未找到实体：' + a[1]);
    if (!isPlayerEnt(g, tgt)) cmdFail(`实体 ${cmdName(g, tgt)} 没有游戏档案`);
    const nm = cmdName(g, tgt);
    const acc = (typeof Account !== 'undefined' && Account.loggedIn && !Account.isLocal && Account.data) ? Account.data : null;
    const uuid = acc && acc.id && acc.id !== 'local' ? String(acc.id) : '本地玩家（无正版 UUID）';
    const skin = (g.settings && g.settings.skin) || '';
    const skinTxt = /^m:/i.test(skin) ? '正版皮肤（' + skin.slice(2) + '）' : (skin ? '自定义皮肤' : '默认皮肤');
    ctx.say(`已解析实体 ${nm} 的档案：名称=${(acc && acc.name) || nm}，UUID=${uuid}，皮肤=${skinTxt}`, '#FFFFFF', true);
    g._cmdResult = 1; return;
  }
  if (kind === 'name' || kind === 'id') {
    const q = String(a[1] || '').trim();
    if (!q) cmdFail('用法：/fetchprofile entity <实体> | name <玩家名> | id <UUID>');
    const clean = q.replace(/-/g, '');
    if (kind === 'id' && !/^[0-9a-fA-F]{32}$/.test(clean)) cmdFail('无法解析 ID ' + q + ' 的档案（UUID 应为 32 位十六进制）');
    const url = kind === 'name'
      ? 'https://api.mojang.com/users/profiles/minecraft/' + encodeURIComponent(q)
      : 'https://sessionserver.mojang.com/session/minecraft/profile/' + encodeURIComponent(clean);
    ctx.say('正在查询 Mojang 档案：' + q + ' …', '#AAAAAA', true);
    g._cmdResult = 1;
    fetch(url, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then((j) => {
      if (!j || !j.id) throw new Error('empty');
      const id = String(j.id), nm = j.name || q;
      const fmt = id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
      (g.profiles || (g.profiles = {}))[nm.toLowerCase()] = { id, name: nm };
      g.ui.message(`已解析${kind === 'name' ? '玩家名 ' + q : ' ID ' + q} 的档案：名称=${nm}，UUID=${fmt}`, '#55FF55');
    }).catch(() => {
      g.ui.message((kind === 'name' ? `无法解析玩家名 ${q} 的档案` : `无法解析 ID ${q} 的档案`) + '（找不到该玩家，或网络不可用）', '#FF5555');
    });
    return;
  }
  cmdFail('用法：/fetchprofile entity <实体> | name <玩家名> | id <UUID>');
};

// ---- /publish [allowCommands] [port] | /unpublish ----
CMD_RUN.publish = function (ctx, a) {
  const g = this;
  if (g.p2pHost || g.p2pGuest || (g.net && g.net.connected)) cmdFail('当前世界已经在联机发布中');
  if (typeof LocalHost === 'undefined') cmdFail('无法发布：联机模块不可用');
  const wm = g.worldMeta || {};
  const diff = ['peaceful', 'easy', 'normal', 'hard'][g.difficulty == null ? (wm.difficulty || 2) : g.difficulty] || 'normal';
  let h;
  try {
    h = new LocalHost(g, '', { public: true, title: (wm.name || '我的世界') + '的房间', max: 4, mode: g.mode || wm.mode || 'survival', difficulty: diff, flat: !!wm.flat });
  } catch (e) { cmdFail('发布局域网世界失败：' + ((e && e.message) || e)); }
  ctx.say('正在发布局域网世界（打开联机房间）…', '#AAAAAA', true);
  g._cmdResult = 1;
  Promise.resolve().then(() => h.open()).then(() => {
    g.p2pHost = h;
    g.ui.message('局域网世界已发布：邀请码 ' + h.code + '（最多 4 人，朋友用邀请码加入）', '#55FF55');
  }).catch((e) => {
    try { h.close && h.close(); } catch (_) { }
    g.ui.message('发布局域网世界失败：' + ((e && e.message) || '联机服务不可用'), '#FF5555');
  });
};
CMD_RUN.unpublish = function (ctx) {
  const g = this;
  if (!g.p2pHost) cmdFail('当前没有已发布的联机世界');
  try { g.p2pHost.close(); } catch (e) { }
  g.p2pHost = null;
  ctx.say('已停止发布局域网世界', '#FFFFFF', true);
  g._cmdResult = 1;
};

// ---- /debug start|stop|function ----
CMD_RUN.debug = function (ctx, a) {
  const g = this, sub = a[0];
  if (sub === 'start') {
    if (g.debugProf && g.debugProf.on) cmdFail('刻性能分析已经在运行中');
    g.debugProf = { on: true, t0: performance.now(), tick0: g.tickCount || 0 };
    ctx.say('已开始刻性能分析', '#FFFFFF', true); return;
  }
  if (sub === 'stop') {
    const d = g.debugProf;
    if (!d || !d.on) cmdFail('刻性能分析还没有开始');
    const sec = Math.max(0.001, (performance.now() - d.t0) / 1000);
    const ticks = Math.max(0, (g.tickCount || 0) - d.tick0);
    const tps = ticks / sec;
    d.on = false;
    ctx.say(`刻性能分析已停止：运行 ${sec.toFixed(2)} 秒，共 ${ticks} 刻（平均 ${tps.toFixed(2)} 刻/秒）`, '#FFFFFF', true);
    g._cmdResult = Math.floor(tps); return;
  }
  if (sub === 'function') {
    const name = norm(a[1]);
    if (!name) cmdFail('用法：/debug function <函数名>');
    ctx.say('开始跟踪函数 ' + name + '（网页版直接在聊天框显示执行结果，不生成跟踪文件）', '#AAAAAA', true);
    const r = exeRunFunction(g, name, { pos: ctx.pos, rot: ctx.rot, entity: ctx.entity, name: ctx.name },
      { say: (m, color, always) => ctx.say(m, color || '#AAAAAA', always), fail: (m) => ctx.say(m, '#FF5555', true) });
    if (!r.ran) cmdFail(r.reason || ('找不到函数「' + name + '」（数据包里没有，或者不是启用状态）'));
    ctx.say('函数 ' + name + ' 跟踪结束', '#55FF55', true);
    g._cmdResult = r.value || 0; return;
  }
  cmdFail('用法：/debug start | stop | function <函数名>');
};

// ---- /test：26.4.1 GameTest 测试命令（网页版 GameTest-lite：内置自测用例 + test_instance_block 测试实例方块） ----
(() => {
  const TEST_INSTANCE = () => (typeof BID !== 'undefined' && BID.test_instance_block !== undefined) ? BID.test_instance_block : -1;
  const testKey = (x, y, z) => x + ',' + y + ',' + z;
  const fmtPos = (g, x, y, z) => `${x}, ${y + ((g.world && g.world.minY) || 0)}, ${z}`;

  // 一组网页版自测用例：每个用例自己负责清理，返回 { ok, msg }
  const EXE_TEST_LIST = [
    {
      id: 'block_set_get', desc: 'setBlock 放置方块后读回',
      run(g, o) {
        const w = g.world, x = o.x + 1, y = o.y, z = o.z;
        if (!w || BID.gold_block === undefined) return { ok: false, msg: '方块数据不可用' };
        const prev = w.getBlock(x, y, z), pm = w.getMeta(x, y, z);
        w.setBlock(x, y, z, BID.gold_block, 0);
        const got = w.getBlock(x, y, z);
        w.setBlock(x, y, z, prev, pm);
        if (typeof g.flushMesh === 'function') g.flushMesh();
        return got === BID.gold_block ? { ok: true, msg: '金块写入后可读回' }
          : { ok: false, msg: '写入金块后读回的是 ' + ((BLOCKS[got] && BLOCKS[got].key) || got) };
      },
    },
    {
      id: 'give_and_clear', desc: '/give 给出物品再 /clear 清掉',
      run(g) {
        const inv = g.player.inv;
        let iid;
        try { iid = item('structure_void'); } catch (_) { iid = undefined; }
        if (iid === undefined) return { ok: false, msg: '缺少物品 structure_void' };
        const snap = inv.slots.map((s) => (s ? Object.assign({}, s) : null));
        try {
          const before = inv.count(iid);
          const g1 = cmdExec(g, '/give @s structure_void 3');
          const mid = inv.count(iid);
          const c1 = cmdExec(g, '/clear @s structure_void');
          const left = inv.count(iid);
          if (!g1 || mid !== before + 3) return { ok: false, msg: `/give 后数量不对（期望 ${before + 3}，实际 ${mid}）` };
          if (!c1 || left !== 0) return { ok: false, msg: `/clear 后还剩 ${left} 个` };
          return { ok: true, msg: '/give 加 3 个后 /clear 归零' };
        } finally { for (let i = 0; i < snap.length; i++) inv.slots[i] = snap[i]; }
      },
    },
    {
      id: 'summon_and_kill', desc: '/summon 生成生物再清理',
      run(g) {
        const es = g.entities || (g.entities = []);
        const n0 = es.length;
        let ok = true;
        try { ok = cmdExec(g, '/summon pig ~ ~ ~'); } catch (e) { ok = false; }
        let pig = null;
        for (let i = es.length - 1; i >= n0; i--) if (es[i] && es[i].type === 'pig') { pig = es[i]; break; }
        if (pig) {
          pig.dead = true;
          if (typeof pig.remove === 'function') { try { pig.remove(); } catch (_) { } }
          const i = es.indexOf(pig);
          if (i >= 0) es.splice(i, 1);
        }
        if (!ok) return { ok: false, msg: '/summon pig 执行失败' };
        if (!pig) return { ok: false, msg: '没有找到新生成的猪' };
        return { ok: true, msg: '/summon pig 生成了 1 只猪并已清理' };
      },
    },
    {
      id: 'scoreboard_objective', desc: '/scoreboard 建计分项、设分加分并读取',
      run(g) {
        const name = cmdName(g, g.player), obj = 'test_' + Math.floor(Math.random() * 1e6);
        cmdExec(g, '/scoreboard objectives add ' + obj + ' dummy');
        const S = g.scoreboard || {};
        if (!S.objectives || !S.objectives[obj]) return { ok: false, msg: '计分项没有创建成功' };
        try {
          cmdExec(g, '/scoreboard players set @s ' + obj + ' 42');
          const got = S.players && S.players[name] ? S.players[name][obj] : undefined;
          if (got !== 42) return { ok: false, msg: `设置 42 分后读回 ${got}` };
          cmdExec(g, '/scoreboard players add @s ' + obj + ' 8');
          const got2 = S.players[name][obj];
          if (got2 !== 50) return { ok: false, msg: `加 8 分后读回 ${got2}` };
          return { ok: true, msg: '设置 42 分、加 8 分读到 50' };
        } finally { cmdExec(g, '/scoreboard objectives remove ' + obj); }
      },
    },
    {
      id: 'team_command', desc: '/team 建队、改颜色、加入玩家',
      run(g) {
        const name = cmdName(g, g.player), tn = 'tp_' + Math.floor(Math.random() * 1e6);
        cmdExec(g, '/team add ' + tn);
        const T = g.teams && g.teams[tn];
        if (!T) return { ok: false, msg: '队伍没有创建成功' };
        try {
          cmdExec(g, '/team modify ' + tn + ' color gold');
          cmdExec(g, '/team join ' + tn + ' @s');
          if (T.color !== 'gold') return { ok: false, msg: '颜色应为 gold，实际 ' + T.color };
          if (!(T.players || []).includes(name)) return { ok: false, msg: '玩家没有加入队伍' };
          return { ok: true, msg: '建队、gold 颜色、加入玩家都正常' };
        } finally { cmdExec(g, '/team remove ' + tn); }
      },
    },
    {
      id: 'recipe_give_take', desc: '/recipe 锁定全部配方再解锁',
      run(g) {
        const prev = g.knownRecipes, prevVer = g.recipeVer || 0;
        try {
          cmdExec(g, '/recipe take @s *');
          const tookAll = (g.knownRecipes instanceof Set) && g.knownRecipes.size === 0;
          cmdExec(g, '/recipe give @s *');
          const gaveAll = !(g.knownRecipes instanceof Set);
          if (!tookAll) return { ok: false, msg: '/recipe take @s * 后没有清空已知配方' };
          if (!gaveAll) return { ok: false, msg: '/recipe give @s * 后没有恢复为全部配方' };
          return { ok: true, msg: 'take * 清空、give * 恢复全部配方' };
        } finally {
          g.knownRecipes = prev;
          g.recipeVer = prevVer + 1;
          if (g.scr) g.scr.bookKey = null;
        }
      },
    },
    {
      id: 'time_and_weather', desc: '/time 与 /weather 修改世界时间与天气',
      run(g) {
        const wt0 = g.worldTime, w0 = g.weather, r0 = g.rainTarget, th0 = g.thunder, tim0 = g.weatherTimer;
        try {
          cmdExec(g, '/time set day');
          const tmod = ((g.worldTime % 24000) + 24000) % 24000;
          cmdExec(g, '/weather clear');
          if (tmod !== 1000) return { ok: false, msg: '/time set day 后时间应为 1000，实际 ' + tmod };
          if (g.weather !== 0) return { ok: false, msg: '/weather clear 后天气应为晴，实际 ' + g.weather };
          return { ok: true, msg: '时间设为 1000，天气设为晴天' };
        } finally { g.worldTime = wt0; g.weather = w0; g.rainTarget = r0; g.thunder = th0; g.weatherTimer = tim0; }
      },
    },
    {
      id: 'execute_if_block', desc: '/execute if block 判定金块，条件不满足时不执行',
      run(g, o) {
        const w = g.world, x = o.x + 1, y = o.y, z = o.z + 1;
        if (!w || BID.gold_block === undefined) return { ok: false, msg: '方块数据不可用' };
        const prev = w.getBlock(x, y, z), pm = w.getMeta(x, y, z);
        const name = cmdName(g, g.player), obj = 'test_' + Math.floor(Math.random() * 1e6);
        cmdExec(g, '/scoreboard objectives add ' + obj + ' dummy');
        const S = g.scoreboard || {};
        if (!S.objectives || !S.objectives[obj]) return { ok: false, msg: '计分项没有创建成功' };
        try {
          w.setBlock(x, y, z, BID.gold_block, 0);
          const vx = x, vy = testVanYOf(g, y), vz = z;
          cmdExec(g, `/execute if block ${vx} ${vy} ${vz} gold_block run scoreboard players set @s ${obj} 1`);
          const v1 = S.players && S.players[name] ? S.players[name][obj] : undefined;
          if (v1 !== 1) return { ok: false, msg: '/execute if block 金块没有触发（读到 ' + v1 + '）' };
          cmdExec(g, `/execute if block ${vx} ${vy} ${vz} stone run scoreboard players set @s ${obj} 2`);
          const v2 = S.players[name][obj];
          if (v2 !== 1) return { ok: false, msg: '方块是金块时 if block stone 也触发了' };
          return { ok: true, msg: 'if block gold_block 触发、if block stone 不触发' };
        } finally {
          w.setBlock(x, y, z, prev, pm);
          cmdExec(g, '/scoreboard objectives remove ' + obj);
          if (typeof g.flushMesh === 'function') g.flushMesh();
        }
      },
    },
  ];
  const testVanYOf = (g, y) => y + ((g.world && g.world.minY) || 0);
  window.EXE_TEST_IDS = () => EXE_TEST_LIST.map((t) => t.id);
  const testFind = (id) => EXE_TEST_LIST.find((t) => t.id === id) || null;

  // 读取当前维度里所有 test_instance_block 方块实体
  function testInstances(g) {
    const out = [], bid = TEST_INSTANCE();
    if (!g.blockEntities || typeof g.blockEntities.forEach !== 'function') return out;
    g.blockEntities.forEach((be, k) => {
      if (!be || be.type !== 'test_instance_block') return;
      const p = Array.isArray(be.pos) ? be.pos : String(k).split(',').map(Number);
      if (p.length < 3 || p.some((v) => !isFinite(v))) return;
      const x = p[0] | 0, y = p[1] | 0, z = p[2] | 0;
      if (bid >= 0 && g.world && g.world.getBlock(x, y, z) !== bid) return;
      out.push({ x, y, z, key: k, be, test: String(be.test || be.testName || '') });
    });
    return out;
  }
  function testDist(ctx, it) { const p = ctx.pos || [0, 0, 0]; return Math.hypot(it.x + 0.5 - p[0], it.y + 0.5 - p[1], it.z + 0.5 - p[2]); }
  function testNear(g, ctx, radius) {
    const p = ctx.pos || [0, 0, 0];
    return testInstances(g).filter((it) => Math.hypot(it.x - p[0], it.y - p[1], it.z - p[2]) <= radius)
      .sort((a, b) => Math.hypot(a.x - p[0], a.y - p[1], a.z - p[2]) - Math.hypot(b.x - p[0], b.y - p[1], b.z - p[2]));
  }
  function testRemove(g, list) {
    let n = 0;
    const bid = TEST_INSTANCE();
    for (const it of list) {
      if (bid >= 0 && g.world && g.world.getBlock(it.x, it.y, it.z) === bid) g.world.setBlock(it.x, it.y, it.z, 0, 0);
      g.blockEntities.delete(it.key);
      n++;
    }
    if (n && typeof g.flushMesh === 'function') g.flushMesh();
    return n;
  }

  function testParseIds(rest) {
    const toks = [];
    for (const r of rest) for (const part of String(r).split(',')) { const s = part.trim(); if (s) toks.push(s); }
    if (!toks.length) cmdFail('请指定测试名：all 表示全部，或写测试名（可用：' + EXE_TEST_IDS().join('、') + '）');
    const out = [];
    for (const raw of toks) {
      const id = raw.replace(/^minecraft:/, '');
      if (id === 'all' || id === '*') { for (const t of EXE_TEST_LIST) out.push(t.id); continue; }
      if (!testFind(id)) cmdFail('找不到测试：' + raw + '（可用：' + EXE_TEST_IDS().join('、') + '，或 all）');
      out.push(id);
    }
    return out;
  }

  // 把一个测试队列逐项跑完（每项间隔 60 毫秒，可用 /test stop 中途停下）
  function testStart(g, ctx, jobs, opts) {
    opts = opts || {};
    if (g.testRun) cmdFail('已有测试正在运行（用 /test stop 可以停止）');
    if (!jobs.length) cmdFail('没有可运行的测试');
    const st = { jobs: jobs.slice(), idx: 0, total: jobs.length, passed: 0, failed: 0, verify: !!opts.verify, timer: null, t0: performance.now() };
    g.testRun = st;
    ctx.say('开始运行 ' + st.total + ' 个测试…', '#FFFFFF', true);
    const step = () => {
      if (g.testRun !== st) return;
      st.timer = null;
      if (st.idx >= st.jobs.length) {
        g.testRun = null;
        const ms = Math.max(0, Math.round(performance.now() - st.t0));
        const word = st.verify ? '校验' : 'GameTest';
        if (st.failed === 0) ctx.say(`${word} 完成！共运行 ${st.total} 个测试（${ms} 毫秒），全部通过 :)`, '#55FF55', true);
        else ctx.say(`${word} 完成！共运行 ${st.total} 个测试（${ms} 毫秒），${st.failed} 个失败 :(`, '#FF5555', true);
        g._cmdResult = st.passed;
        return;
      }
      const job = st.jobs[st.idx++];
      const t = testFind(job.id);
      const o = job.origin || { x: Math.floor(ctx.pos[0]), y: Math.floor(ctx.pos[1]), z: Math.floor(ctx.pos[2]) };
      let res;
      const t0 = performance.now();
      if (!t) res = { ok: false, msg: '找不到测试「' + job.id + '」' };
      else { try { res = t.run(g, o, ctx) || { ok: true, msg: '' }; } catch (e) { res = { ok: false, msg: (e && e.message) || String(e) }; } }
      const ms = Math.round(performance.now() - t0);
      const fails = g.testFailed || (g.testFailed = {});
      if (res.ok) {
        st.passed++;
        delete fails[job.id];
        ctx.say(`✔ ${job.id} 通过（${ms} 毫秒）${res.msg ? '：' + res.msg : ''}`, '#55FF55', true);
      } else {
        st.failed++;
        fails[job.id] = res.msg || '失败';
        ctx.say(`✘ ${job.id} 失败：${res.msg || '未知原因'}`, '#FF5555', true);
      }
      st.timer = setTimeout(step, 60);
    };
    st.timer = setTimeout(step, 1);
    g._cmdResult = st.total;
    return st;
  }

  CMD_RUN.test = function (ctx, a) {
    const g = this;
    let sub = String(a[0] || '').toLowerCase();
    const rest = a.slice(1);
    if (!sub || sub === 'help') cmdFail('用法：/test <run|runmultiple|runthese|runclosest|runthat|runfailed|verify|locate|resetclosest|resetthese|resetthat|clearthat|clearthese|clearall|stop|pos|create> …');
    if (sub === 'runthis') sub = 'runclosest';
    if (sub === 'run' || sub === 'verify') {
      const ids = testParseIds(rest);
      testStart(g, ctx, ids.map((id) => ({ id })), { verify: sub === 'verify' });
      return;
    }
    if (sub === 'runmultiple') {
      if (!rest.length) cmdFail('用法：/test runmultiple <测试名|all> [次数]');
      const ids = testParseIds(rest.slice(0, 1));
      const n = rest[1] !== undefined ? cmdInt(rest[1], '运行次数') : 1;
      if (!(n >= 1) || n > 256) cmdFail('运行次数要在 1 到 256 之间');
      const jobs = [];
      for (let i = 0; i < n; i++) for (const id of ids) jobs.push({ id });
      testStart(g, ctx, jobs, {});
      return;
    }
    if (sub === 'runfailed') {
      const f = g.testFailed || {}, ids = Object.keys(f);
      if (!ids.length) cmdFail('没有上次失败的测试（先运行 /test run all）');
      testStart(g, ctx, ids.map((id) => ({ id })), {});
      return;
    }
    if (sub === 'runclosest' || sub === 'runthat') {
      const near = testNear(g, ctx, sub === 'runthat' ? 16 : 250);
      if (!near.length) cmdFail('附近没有测试实例方块（先用 /test create <测试名> 在你面前放一个）');
      const it = near[0];
      if (!it.test) cmdFail('最近的测试实例方块没有记录测试名');
      testStart(g, ctx, [{ id: it.test, origin: { x: it.x, y: it.y, z: it.z } }], {});
      return;
    }
    if (sub === 'runthese') {
      const near = testNear(g, ctx, 250).filter((it) => it.test);
      if (!near.length) cmdFail('附近 250 格内没有测试实例方块（先用 /test create <测试名> 创建）');
      testStart(g, ctx, near.map((it) => ({ id: it.test, origin: { x: it.x, y: it.y, z: it.z } })), {});
      return;
    }
    if (sub === 'locate') {
      const ids = rest.length ? testParseIds(rest) : null;
      let list = testNear(g, ctx, 250);
      if (ids && ids.length) list = list.filter((it) => ids.includes(it.test));
      if (!list.length) cmdFail('250 格内没有找到匹配的测试实例方块');
      for (const it of list.slice(0, 10)) ctx.say(`找到测试结构：${fmtPos(g, it.x, it.y, it.z)}（测试 ${it.test || '未命名'}，距离 ${testDist(ctx, it).toFixed(1)} 格）`, '#55FF55', true);
      ctx.say(`共找到 ${list.length} 个测试实例`, '#FFFFFF', true);
      g._cmdResult = list.length;
      return;
    }
    if (sub === 'resetclosest' || sub === 'resetthese' || sub === 'resetthat') {
      const near = testNear(g, ctx, sub === 'resetthat' ? 16 : 250);
      const list = (sub === 'resetclosest' || sub === 'resetthat') ? near.slice(0, 1) : near;
      if (!list.length) cmdFail('附近没有可以重置的测试实例方块');
      const n = testRemove(g, list);
      ctx.say(`已重置 ${n} 个测试结构`, '#FFFFFF', true);
      g._cmdResult = n;
      return;
    }
    if (sub === 'clearthat' || sub === 'clearthese' || sub === 'clearall') {
      let radius = 250;
      if (sub === 'clearall' && rest[0] !== undefined) radius = cmdInt(rest[0], '半径');
      if (sub === 'clearthat') radius = 16;
      if (!(radius >= 0)) cmdFail('半径不能是负数');
      const near = testNear(g, ctx, radius);
      const list = sub === 'clearthat' ? near.slice(0, 1) : near;
      if (!list.length) cmdFail(`附近 ${radius} 格内没有可以清除的测试实例方块`);
      const n = testRemove(g, list);
      ctx.say(`已清除 ${n} 个测试结构`, '#FFFFFF', true);
      g._cmdResult = n;
      return;
    }
    if (sub === 'stop') {
      const st = g.testRun;
      if (!st) cmdFail('当前没有正在运行的测试');
      if (st.timer) clearTimeout(st.timer);
      g.testRun = null;
      ctx.say(`已停止测试（已完成 ${Math.max(0, st.idx - 1)}/${st.total} 个）`, '#FFFFFF', true);
      g._cmdResult = 1;
      return;
    }
    if (sub === 'pos') {
      const near = testNear(g, ctx, 250);
      if (!near.length) cmdFail('250 格内没有测试实例方块');
      const it = near[0], p = ctx.pos || [0, 0, 0];
      const dx = Math.round((p[0] - (it.x + 0.5)) * 100) / 100, dy = Math.round((p[1] - (it.y + 1)) * 100) / 100, dz = Math.round((p[2] - (it.z + 0.5)) * 100) / 100;
      const varName = rest[0];
      const v = `相对位置：x=${dx}, y=${dy}, z=${dz}（测试实例 ${fmtPos(g, it.x, it.y, it.z)}）`;
      ctx.say(varName ? `${varName}：${v}` : v, '#FFFFFF', true);
      return;
    }
    if (sub === 'create') {
      const id = (rest[0] || '').replace(/^minecraft:/, '');
      if (!id || id === 'all' || id === '*') cmdFail('用法：/test create <测试名> [宽 [高 [深]]]');
      if (!testFind(id)) cmdFail('找不到测试：' + id + '（可用：' + EXE_TEST_IDS().join('、') + '）');
      const bid = TEST_INSTANCE();
      if (bid < 0) cmdFail('当前方块数据里没有 test_instance_block，无法创建测试结构');
      const w = rest[1] !== undefined ? cmdInt(rest[1], '宽度') : 5, h = rest[2] !== undefined ? cmdInt(rest[2], '高度') : 3, d = rest[3] !== undefined ? cmdInt(rest[3], '深度') : 5;
      if (w < 1 || h < 1 || d < 1 || w > 48 || h > 48 || d > 48) cmdFail('测试结构尺寸要在 1 到 48 之间');
      // 像原版一样把测试实例方块放在命令来源面前 2 格
      const yaw = (ctx.rot && ctx.rot[0]) || 0;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const bx = Math.floor(ctx.pos[0] + fx * 2), by = Math.floor(ctx.pos[1]), bz = Math.floor(ctx.pos[2] + fz * 2);
      g.world.setBlock(bx, by, bz, bid, 0);
      if (g.world.getBlock(bx, by, bz) !== bid) cmdFail('这里放不下测试实例方块（区块未加载或超出世界高度）');
      g.blockEntities.set(testKey(bx, by, bz), { type: 'test_instance_block', pos: [bx, by, bz], test: id, size: [w, h, d], rotation: 'NONE' });
      if (typeof g.flushMesh === 'function') g.flushMesh();
      ctx.say(`已为测试 ${id} 创建测试结构：${fmtPos(g, bx, by, bz)}（尺寸 ${w}×${h}×${d}）`, '#55FF55', true);
      g._cmdResult = 1;
      return;
    }
    cmdFail('未知的 /test 子命令：' + a[0] + '（可用：run、runmultiple、runthese、runclosest、runthat、runfailed、verify、locate、resetclosest、resetthese、resetthat、clearthat、clearthese、clearall、stop、pos、create）');
  };
})();
})();