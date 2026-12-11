'use strict';
// ---------------------------------------------------------------------------
// 数据包进度（data/<ns>/advancement/*.json）
//  - 注册进 ADVANCEMENTS，出现在「进度 → 数据包」标签页（没有数据包进度时这个标签不存在）
//  - 每条按自己的 criteria 自动判定：inventory_changed / consume_item / player_killed_entity /
//    location / change_dimension / tick / brewed_potion / enchanted_item / construct_beacon / levitation /
//    placed_block / enter_block / item_used_on_block / effects_changed / villager_trade / bred_animals /
//    tame_animal / fish / slept_in_bed / recipe_unlocked / player_hurt_entity / used_ender_eye / fall_from_height
//  - 其余触发器按「未达成」处理，可用 /advancement grant 手动授予
// ---------------------------------------------------------------------------
function dpInRange(v, r) {
  if (r == null) return true;
  if (typeof r === 'number') return Math.abs(v - r) < 1e-6 || (Math.floor(v) === Math.floor(r));
  const mn = r.min !== undefined ? r.min : -Infinity, mx = r.max !== undefined ? r.max : Infinity;
  return v >= mn && v <= mx;
}
function dpCount(g, ids) {
  const set = new Set(ids);
  let n = 0;
  for (const s of (g.player && g.player.inv ? g.player.inv.slots : [])) if (s && set.has(s.id)) n += s.count;
  return n;
}
function dpPick(g, ids) {
  const s = advStat(g);
  return ids.some((id) => { const k = ITEMS[id] && ITEMS[id].key; return !!(k && s.pick && s.pick[k]); });
}
function dpCondItems(g, cond) {
  let list = [];
  if (cond.items) list = [].concat(cond.items);
  else if (cond.item) list = [{ item: cond.item, count: cond.count }];
  else return false;
  for (const c of list) {
    const ids = dpIng(typeof c === 'string' ? c : (c.items || c.item || c.tag ? c : c));
    if (!ids.length) continue;
    let mn = 1, mx = Infinity;
    if (c && typeof c === 'object' && c.count !== undefined) {
      if (typeof c.count === 'number') { mn = c.count; mx = c.count; }
      else { mn = c.count.min !== undefined ? c.count.min : 0; mx = c.count.max !== undefined ? c.count.max : Infinity; }
    }
    const n = dpCount(g, ids);
    if (n >= mn && n <= mx) return true;
    if (mn <= 1 && dpPick(g, ids)) return true;
  }
  return false;
}
function dpCondLocation(g, cond) {
  const p = g.player.pos;
  if (cond.position) {
    const q = cond.position;
    if (!dpInRange(p[0], q.x) || !dpInRange(p[1], q.y) || !dpInRange(p[2], q.z)) return false;
  }
  if (cond.biomes) {
    const want = (typeof cond.biomes === 'string' ? [cond.biomes] : cond.biomes).map(dpStrip);
    const b = g.vbiomeAt ? g.vbiomeAt(Math.floor(p[0]), Math.floor(p[2])) : null;
    const name = b && b.name;
    if (!name || !want.includes(name)) return false;
  }
  if (cond.dimension) {
    const d = dpStrip(cond.dimension);
    const want = d.includes('nether') ? 'nether' : d.includes('the_end') || d === 'end' ? 'end' : 'overworld';
    if (g.dim !== want) return false;
  }
  return true;
}
function dpAdvCond(g, c) {
  const trig = dpStrip(c.trigger || ''), cond = c.conditions || {}, s = advStat(g);
  switch (trig) {
    case 'impossible': return false;
    case 'tick': return true;
    case 'inventory_changed': return dpCondItems(g, cond);
    case 'consume_item': {
      const ids = dpIng({ items: cond.items || (cond.item ? [cond.item] : []) });
      return ids.some((id) => { const k = ITEMS[id] && ITEMS[id].key; return !!(k && s.eat && s.eat[k]); });
    }
    case 'player_killed_entity': {
      const t = cond.entity && dpStrip(cond.entity.type || cond.entity.id || '');
      if (!t) return Object.values(s.kill || {}).some((n) => n > 0);
      return ((s.kill || {})[t] || 0) > 0;
    }
    case 'location': return dpCondLocation(g, cond);
    case 'change_dimension': {
      const d = dpStrip(cond.to || '');
      if (!d) return false;
      const want = d.includes('nether') ? 'nether' : d.includes('the_end') || d === 'end' ? 'end' : 'overworld';
      return g.dim === want;
    }
    case 'brewed_potion': case 'filled_bucket': case 'used_ender_eye': return (s.brew || 0) > 0 || (s.stronghold || 0) > 0;
    case 'enchanted_item': return (s.enchant || 0) > 0;
    case 'construct_beacon': return (s.beacon || 0) > 0;
    case 'levitation': return (s.levitate || 0) > 0;
    // 方块相关：借助 place / use 的方块统计（放下去、踩上去）
    case 'placed_block': {
      const ids = dpIng({ items: cond.item || cond.items || (cond.block ? [cond.block] : []), block: true });
      const keys = ids.map((id) => ITEMS[id] && ITEMS[id].key).filter(Boolean);
      if (!keys.length) return Object.values(s.place || {}).some((n) => n > 0);
      return keys.some((k) => (s.place || {})[k] > 0);
    }
    case 'item_used_on_block': {
      const ids = dpIng({ items: cond.item ? [cond.item] : (cond.items || []) });
      return ids.some((id) => { const k = ITEMS[id] && ITEMS[id].key; return !!(k && s.place && s.place[k]); });
    }
    case 'enter_block': {
      const b = g.world && g.player ? g.world.getBlock(Math.floor(g.player.pos[0]), Math.floor(g.player.pos[1] + 0.1), Math.floor(g.player.pos[2])) : 0;
      const keys = dpIng({ items: cond.block ? [cond.block] : (cond.blocks || []) }).map((id) => ITEMS[id] && ITEMS[id].key).filter(Boolean);
      if (!keys.length) return b !== 0;
      return keys.includes(String((BLOCKS[b] || {}).key || ''));
    }
    // 统计类：交易 / 繁殖 / 驯服 / 钓鱼 / 睡觉 / 合成过东西 / 打怪
    case 'villager_trade': return (s.trade || 0) > 0;
    case 'bred_animals': {
      const t = cond.child && cond.child.type ? dpStrip(cond.child.type) : '';
      if (!t) return Object.values(s.breed || {}).some((n) => n > 0);
      return ((s.breed || {})[t] || 0) > 0;
    }
    case 'tame_animal': {
      const t = cond.entity && (cond.entity.type || cond.entity.id) ? dpStrip(cond.entity.type || cond.entity.id) : '';
      if (!t) return Object.values(s.tame || {}).some((n) => n > 0);
      return ((s.tame || {})[t] || 0) > 0;
    }
    case 'fish': return (s.fish || 0) > 0;
    case 'slept_in_bed': return (s.sleep || 0) > 0;
    case 'recipe_unlocked': case 'recipe_crafted': return Object.values(s.craft || {}).some((n) => n > 0);
    case 'player_hurt_entity': return Object.values(s.kill || {}).some((n) => n > 0);
    case 'effects_changed': return Object.keys(s.effects || {}).length > 0 || (s.brew || 0) > 0;
    case 'fall_from_height': return (s.fall || 0) > 0;

  }
  return false;
}
function dpAdvTest(a) {
  const crit = a.criteria || {}, ids = Object.keys(crit);
  const req = (Array.isArray(a.requirements) && a.requirements.length ? a.requirements : (ids.length ? [ids] : []))
    .map((r) => (Array.isArray(r) ? r : [r]));
  if (!req.length) return () => false;
  return function (g) {
    for (const row of req) {
      let ok = false;
      for (const id of row) { const c = crit[id]; if (c && dpAdvCond(g, c)) { ok = true; break; } }
      if (!ok) return false;
    }
    return true;
  };
}

const DPAdv = {
  active: {},
  apply(dpm) {
    for (const k of Object.keys(this.active)) delete ADVANCEMENTS[k];
    this.active = {};
    for (const p of dpm.enabled()) {
      for (const id in p.adv) {
        const a = p.adv[id];
        if (!a || typeof a !== 'object') continue;
        const key = dpStrip(id), d = a.display || {};
        const iconRaw = d.icon && (typeof d.icon === 'string' ? d.icon : d.icon.id || d.icon.item || '');
        const ti = d.title, de = d.description;
        const txt = (v) => (!v ? '' : typeof v === 'string' ? v : v.text || v.translate || '');
        ADVANCEMENTS[key] = {
          cat: 'datapack',
          title: String(txt(ti) || key),
          desc: String(txt(de) || ''),
          icon: dpStrip(iconRaw || 'command_block'),
          frame: d.frame === 'challenge' ? 'challenge' : d.frame === 'goal' ? 'goal' : 'task',
          parent: a.parent ? dpStrip(a.parent) : '',
          hidden: !!d.hidden,
          test: dpAdvTest(a),
        };
        this.active[key] = a;
      }
    }
    const n = Object.keys(this.active).length;
    if (n) ADV_CATS.datapack = { title: '数据包', icon: 'command_block' };
    else delete ADV_CATS.datapack;
    return n;
  },
};

// 三个数据包模块（datapack / dpstruct / dploot / dpadv）都加载完之后，再把启用中的包应用一遍：
// 启动时的 dataPack.boot() 早于本文件与 dpstruct.js，那一遍只能装配方和标签，结构与战利品要在这里补上。
try { if (self.DataPacks && DataPacks.apply) DataPacks.apply(); } catch (e) { console.warn('[数据包] 启动应用', e); }
