'use strict';
// ---------------------------------------------------------------------------
// Main-thread side of the vanilla structures (the worker places the blocks, see structgen.js):
// block entities with loot tables, template entities, structure references for /locate, and the
// vanilla loot-table evaluator used to fill structure chests.
// ---------------------------------------------------------------------------
// 26.4.1 原版 trade_rebalance 数据包覆盖的 5 张结构宝箱战利品表（沙漠神殿 / 丛林神庙 / 废弃矿井 / 远古城市 / 掠夺者前哨站）：
// 世界开了「村民交易重平衡」实验时 Loot.roll 改用这些表（皮革换马鞍、附魔书权重等）
const LOOT_RB = {"chests/abandoned_mineshaft":{"type":"minecraft:chest","pools":[{"entries":[{"type":"minecraft:item","name":"minecraft:golden_apple","weight":20},{"type":"minecraft:item","name":"minecraft:enchanted_golden_apple"},{"type":"minecraft:item","name":"minecraft:name_tag","weight":30},{"type":"minecraft:item","functions":[{"options":"#minecraft:on_random_loot","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":10},{"type":"minecraft:item","name":"minecraft:iron_pickaxe","weight":5},{"type":"minecraft:empty","weight":5}],"rolls":1},{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:iron_ingot","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:gold_ingot","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":9,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:redstone","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":9,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:lapis_lazuli","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":2,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:diamond","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:coal","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:bread","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":6,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:glow_berries","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:melon_seeds","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:pumpkin_seeds","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:beetroot_seeds","weight":10}],"rolls":{"type":"minecraft:uniform","max":4,"min":2}},{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:rail","weight":20},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:powered_rail","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:detector_rail","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:activator_rail","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":16,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:torch","weight":15},{"type":"minecraft:item","conditions":[{"type":"minecraft:location_check","predicate":{"biomes":"minecraft:sulfur_caves"}}],"name":"minecraft:music_disc_bounce","weight":10}],"rolls":3},{"entries":[{"type":"minecraft:empty","weight":4},{"type":"minecraft:item","functions":[{"options":"minecraft:efficiency","function":"minecraft:enchant_randomly"}],"name":"minecraft:book"}],"rolls":1}],"random_sequence":"minecraft:chests/abandoned_mineshaft"},"chests/ancient_city":{"type":"minecraft:chest","pools":[{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":2,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:enchanted_golden_apple"},{"type":"minecraft:item","name":"minecraft:music_disc_otherside"},{"type":"minecraft:item","functions":[{"count":1,"function":"minecraft:set_count"}],"name":"minecraft:compass","weight":2},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":2,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:sculk_catalyst","weight":2},{"type":"minecraft:item","functions":[{"count":1,"function":"minecraft:set_count"},{"damage":{"type":"minecraft:uniform","max":1.0,"min":0.8},"function":"minecraft:set_damage"},{"levels":{"type":"minecraft:uniform","max":50,"min":30},"options":"#minecraft:on_random_loot","function":"minecraft:enchant_with_levels"}],"name":"minecraft:diamond_hoe","weight":2},{"type":"minecraft:item","functions":[{"count":1,"function":"minecraft:set_count"}],"name":"minecraft:lead","weight":2},{"type":"minecraft:item","functions":[{"count":1,"function":"minecraft:set_count"}],"name":"minecraft:diamond_horse_armor","weight":2},{"type":"minecraft:item","functions":[{"count":1,"function":"minecraft:set_count"}],"name":"minecraft:saddle","weight":2},{"type":"minecraft:item","name":"minecraft:music_disc_13","weight":2},{"type":"minecraft:item","name":"minecraft:music_disc_cat","weight":2},{"type":"minecraft:item","functions":[{"levels":{"type":"minecraft:uniform","max":50,"min":30},"options":"#minecraft:on_random_loot","function":"minecraft:enchant_with_levels"}],"name":"minecraft:diamond_leggings","weight":2},{"type":"minecraft:item","functions":[{"options":"minecraft:swift_sneak","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":10,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:sculk","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:sculk_sensor","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":4,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:candle","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":15,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:amethyst_shard","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:experience_bottle","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":15,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:glow_berries","weight":3},{"type":"minecraft:item","functions":[{"levels":{"type":"minecraft:uniform","max":39,"min":20},"options":"#minecraft:on_random_loot","function":"minecraft:enchant_with_levels"}],"name":"minecraft:iron_leggings","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:echo_shard","weight":4},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:disc_fragment_5","weight":4},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"},{"id":"minecraft:strong_regeneration","function":"minecraft:set_potion"}],"name":"minecraft:potion","weight":5},{"type":"minecraft:item","functions":[{"options":"#minecraft:on_random_loot","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":10,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:book","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":15,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:bone","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":15,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:soul_torch","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":15,"min":6},"function":"minecraft:set_count"}],"name":"minecraft:coal","weight":7}],"rolls":{"type":"minecraft:uniform","max":10,"min":5}},{"entries":[{"type":"minecraft:empty","weight":71},{"type":"minecraft:item","functions":[{"options":"minecraft:mending","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":4},{"type":"minecraft:item","name":"minecraft:ward_armor_trim_smithing_template","weight":4},{"type":"minecraft:item","name":"minecraft:silence_armor_trim_smithing_template"}],"rolls":1}],"random_sequence":"minecraft:chests/ancient_city"},"chests/desert_pyramid":{"type":"minecraft:chest","pools":[{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:diamond","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:iron_ingot","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":7,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:gold_ingot","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:emerald","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":6,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:bone","weight":25},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:spider_eye","weight":25},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":7,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:rotten_flesh","weight":25},{"type":"minecraft:item","name":"minecraft:saddle","weight":20},{"type":"minecraft:item","name":"minecraft:copper_horse_armor","weight":15},{"type":"minecraft:item","name":"minecraft:iron_horse_armor","weight":15},{"type":"minecraft:item","name":"minecraft:golden_horse_armor","weight":10},{"type":"minecraft:item","name":"minecraft:diamond_horse_armor","weight":5},{"type":"minecraft:item","functions":[{"options":"#minecraft:on_random_loot","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":10},{"type":"minecraft:item","name":"minecraft:golden_apple","weight":20},{"type":"minecraft:item","name":"minecraft:enchanted_golden_apple","weight":2},{"type":"minecraft:empty","weight":15}],"rolls":{"type":"minecraft:uniform","max":4,"min":2}},{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:bone","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:gunpowder","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:rotten_flesh","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:string","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":8,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:sand","weight":10}],"rolls":4},{"entries":[{"type":"minecraft:empty","weight":4},{"type":"minecraft:item","functions":[{"count":2,"function":"minecraft:set_count"}],"name":"minecraft:dune_armor_trim_smithing_template"},{"type":"minecraft:item","functions":[{"options":"minecraft:unbreaking","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":2}],"rolls":1}],"random_sequence":"minecraft:chests/desert_pyramid"},"chests/jungle_temple":{"type":"minecraft:chest","pools":[{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:diamond","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:iron_ingot","weight":10},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":7,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:gold_ingot","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:bamboo","weight":15},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:emerald","weight":2},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":6,"min":4},"function":"minecraft:set_count"}],"name":"minecraft:bone","weight":20},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":7,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:rotten_flesh","weight":16},{"type":"minecraft:item","name":"minecraft:saddle","weight":3},{"type":"minecraft:item","name":"minecraft:copper_horse_armor"},{"type":"minecraft:item","name":"minecraft:iron_horse_armor"},{"type":"minecraft:item","name":"minecraft:golden_horse_armor"},{"type":"minecraft:item","name":"minecraft:diamond_horse_armor"},{"type":"minecraft:item","functions":[{"levels":30,"options":"#minecraft:on_random_loot","function":"minecraft:enchant_with_levels"}],"name":"minecraft:book"}],"rolls":{"type":"minecraft:uniform","max":6,"min":2}},{"entries":[{"type":"minecraft:empty","weight":2},{"type":"minecraft:item","functions":[{"count":2,"function":"minecraft:set_count"}],"name":"minecraft:wild_armor_trim_smithing_template"}],"rolls":1},{"entries":[{"type":"minecraft:empty"},{"type":"minecraft:item","functions":[{"options":"minecraft:unbreaking","function":"minecraft:enchant_randomly"}],"name":"minecraft:book"}],"rolls":1}],"random_sequence":"minecraft:chests/jungle_temple"},"chests/pillager_outpost":{"type":"minecraft:chest","pools":[{"entries":[{"type":"minecraft:item","name":"minecraft:crossbow"}],"rolls":{"type":"minecraft:uniform","max":1,"min":0}},{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:wheat","weight":7},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:potato","weight":5},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":5,"min":3},"function":"minecraft:set_count"}],"name":"minecraft:carrot","weight":5}],"rolls":{"type":"minecraft:uniform","max":3,"min":2}},{"entries":[{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:dark_oak_log"}],"rolls":{"type":"minecraft:uniform","max":3,"min":1}},{"entries":[{"type":"minecraft:item","name":"minecraft:experience_bottle","weight":7},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":6,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:string","weight":4},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":7,"min":2},"function":"minecraft:set_count"}],"name":"minecraft:arrow","weight":4},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:tripwire_hook","weight":3},{"type":"minecraft:item","functions":[{"count":{"type":"minecraft:uniform","max":3,"min":1},"function":"minecraft:set_count"}],"name":"minecraft:iron_ingot","weight":3},{"type":"minecraft:item","functions":[{"options":"#minecraft:on_random_loot","function":"minecraft:enchant_randomly"}],"name":"minecraft:book"}],"rolls":{"type":"minecraft:uniform","max":3,"min":2}},{"entries":[{"type":"minecraft:item","name":"minecraft:goat_horn"}],"functions":[{"options":"#minecraft:regular_goat_horns","function":"minecraft:set_instrument"}],"rolls":{"type":"minecraft:uniform","max":1,"min":0}},{"entries":[{"type":"minecraft:empty","weight":3},{"type":"minecraft:item","functions":[{"count":2,"function":"minecraft:set_count"}],"name":"minecraft:sentry_armor_trim_smithing_template"}],"rolls":1},{"entries":[{"type":"minecraft:empty"},{"type":"minecraft:item","functions":[{"options":"minecraft:quick_charge","function":"minecraft:enchant_randomly"}],"name":"minecraft:book","weight":2}],"rolls":1}],"random_sequence":"minecraft:chests/pillager_outpost"}};
const Loot = (function () {
  const strip = (s) => (typeof s === 'string' ? s.replace('minecraft:', '') : s);
  const num = (p, r) => {
    if (p === undefined) return 1;
    if (typeof p === 'number') return p;
    const t = strip(p.type || 'uniform');
    if (t === 'constant') return p.value;
    if (t === 'uniform') return num(p.min, r) + r() * (num(p.max, r) - num(p.min, r));
    if (t === 'binomial') { let n = 0; const k = num(p.n, r), q = num(p.p, r); for (let i = 0; i < k; i++) if (r() < q) n++; return n; }
    return 1;
  };
  const condOk = (conds, r, ctx) => !conds || conds.every((c) => {
    const t = strip(c.condition);
    if (t === 'random_chance') return r() < (typeof c.chance === 'number' ? c.chance : num(c.chance, r));
    if (t === 'inverted') return !condOk([c.term], r, ctx);
    // 26.3's camp-map entries are gated with an inverted location_check, so the
    // map for the biome the chest stands in is left out (as in vanilla)
    if (t === 'location_check') {
      const b = c.predicate && strip(c.predicate.biomes);
      return !!b && !!ctx && !!ctx.biome && (Array.isArray(b) ? b.includes(ctx.biome) : b === ctx.biome);
    }
    return true;
  });
  // 物品标签（数据包里的 tags/item 与内置标签）：取其中一个成员
  const tagIds = (k) => {
    if (typeof dpTag !== 'function') return [];
    const a = dpTag(strip(String(k || '').replace(/^#/, '')));
    return Array.isArray(a) ? a : [];
  };
  const itemId = (k) => {
    if (typeof k === 'string' && k[0] === '#') { const a = tagIds(k); return a.length ? a[0] : null; }
    k = strip(k);
    return ITEM_KEY[k] !== undefined ? ITEM_KEY[k] : (BID[k] !== undefined && ITEMS[BID[k]] && ITEMS[BID[k]].key === k ? BID[k] : null);
  };
  function applyFns(stack, fns, r, ctx) {
    for (const f of fns || []) {
      if (!condOk(f.conditions, r, ctx)) continue;
      const t = strip(f.function || f.type);
      if (t === 'set_count') stack.count = Math.max(0, Math.floor(f.add ? stack.count + num(f.count, r) : num(f.count, r)));
      else if (t === 'set_damage' && ITEMS[stack.id] && ITEMS[stack.id].durability) stack.dmg = Math.floor(ITEMS[stack.id].durability * (1 - num(f.damage, r)));
      else if (t === 'set_name') {
        const n = f.name;
        stack.name = typeof n === 'string' ? n : (n && (n.translate || n.text)) || stack.name;
      } else if (t === 'exploration_map') stack.exploration = { decoration: strip(f.decoration), destination: f.destination };
      else if (t === 'discard') stack.count = 0;
      // 随机附魔（战利品箱里的附魔书/附魔装备）：借附魔台的可用附魔表
      else if (t === 'enchant_randomly' || t === 'enchant_with_levels') {
        if (typeof ENCH !== 'undefined' && typeof availableEnchants === 'function') {
          const lv = t === 'enchant_with_levels' ? Math.max(1, Math.round(num(f.levels, r))) : 30;
          const list = availableEnchants(lv, stack.id, true) || [];
          if (list.length) {
            const n = t === 'enchant_randomly' ? 1 : (1 + Math.floor(r() * 2));
            stack.e = [];
            for (let i = 0; i < n && list.length; i++) stack.e.push(list.splice(Math.floor(r() * list.length), 1)[0]);
          }
        }
      }
      else if (t === 'set_potion') stack.pot = strip(f.id);
      else if (t === 'explosion_decay') { if (ctx && ctx.explosion && r() < 0.2) stack.count = 0; }
      // filtered only drops the item when a vanilla map id is absent; the map is
      // made after this function runs, so it must not discard it here.
      else if (t === 'filtered') { /* handled after exploration_map below */ }
    }
    return stack;
  }
  function expand(entry, r, out, ctx) {
    if (!condOk(entry.conditions, r, ctx)) return false;
    const t = strip(entry.type);
    switch (t) {
      case 'item': {
        const id = itemId(entry.name);
        if (id !== null) { const s = applyFns({ id, count: 1, dmg: 0 }, entry.functions, r, ctx); if (s.count > 0) out.push(s); }
        return true;
      }
      case 'empty': return true;
      case 'tag': {
        const a = tagIds(entry.name);
        if (!a.length) return false;
        const id = a[Math.floor(r() * a.length)];
        const s = applyFns({ id, count: 1, dmg: 0 }, entry.functions, r, ctx);
        if (s.count > 0) out.push(s);
        return true;
      }
      case 'loot_table': { const v = typeof entry.value === 'string' ? strip(entry.value) : null; if (v) out.push(...roll(v, r, ctx)); return true; }
      case 'alternatives': for (const c of entry.children || []) if (expand(c, r, out, ctx)) return true; return false;
      case 'group': for (const c of entry.children || []) expand(c, r, out, ctx); return true;
      case 'sequence': for (const c of entry.children || []) if (!expand(c, r, out, ctx)) return false; return true;
    }
    return true;
  }
  function roll(name, r, ctx) {
    const key = strip(name);
    const rbOn = !!(ctx && ctx.game && ctx.game.worldMeta && ctx.game.worldMeta.experiments && ctx.game.worldMeta.experiments.trade_rebalance);
    const T = (typeof LOOT_RB !== 'undefined' && rbOn && LOOT_RB[key]) || (self.STRUCT_DATA && self.STRUCT_DATA.loot[key]);
    const out = [];
    if (!T) return out;
    for (const pool of T.pools || []) {
      if (!condOk(pool.conditions, r, ctx)) continue;
      const n = Math.floor(num(pool.rolls, r));
      for (let i = 0; i < n; i++) {
        const ents = pool.entries.filter((e) => condOk(e.conditions, () => 0.5, ctx));
        let tot = 0; for (const e of ents) tot += e.weight ?? 1;
        if (!tot) continue;
        let k = r() * tot, pick = ents[0];
        for (const e of ents) { k -= e.weight ?? 1; if (k < 0) { pick = e; break; } }
        const got = [];
        expand(pick, r, got, ctx);
        for (const s of got) out.push(applyFns(s, pool.functions, r, ctx));
      }
    }
    for (const s of out) applyFns(s, T.functions, r, ctx);
    // 26.4.1 的 Jsons 把战利品表顶层和条目级的功能改成单数 "modifier"（可为一个对象或数组）：顶层 modifier 也要结算
    const mods = T.modifier ? (Array.isArray(T.modifier) ? T.modifier : [T.modifier]) : null;
    if (mods) for (const s of out) applyFns(s, mods, r, ctx);
    return out.filter((s) => s.count > 0);
  }
  // LootTable.fill: split stacks over random empty slots
  function fill(slots, name, r, ctx) {
    const items = roll(name, r, ctx);
    for (const s of items) {
      if (!s.exploration) continue;
      const id = ctx && ctx.game && ctx.game.makeExplorationMap ? ctx.game.makeExplorationMap(ctx.x, ctx.z, ctx.biome) : null;
      delete s.exploration;
      if (id == null) { s.count = 0; continue; }
      s.id = ITEM_KEY.filled_map !== undefined ? ITEM_KEY.filled_map : itemId('filled_map'); s.mapId = id; s.count = 1;
      s.name = '营地探险地图';
    }
    const empty = [];
    for (let i = 0; i < slots.length; i++) if (!slots[i]) empty.push(i);
    for (let i = empty.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [empty[i], empty[j]] = [empty[j], empty[i]]; }
    const list = [];
    for (const s of items) { if (!s.count) continue; const max = maxStack(s.id); while (s.count > max) { list.push({ ...s, count: max }); s.count -= max; } list.push(s); }
    while (list.length < empty.length) {
      const big = list.filter((s) => s.count > 1);
      if (!big.length) break;
      const s = big[Math.floor(r() * big.length)], k = 1 + Math.floor(r() * (s.count / 2));
      s.count -= k; list.push({ ...s, count: k });
    }
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    for (const s of list) { if (!empty.length) break; slots[empty.pop()] = s; }
  }
  return { roll, fill };
})();

// 紫颂花只有死亡花（age 5）掉落自身，活花破坏不掉落 —— 原版 ChorusFlowerBlock.getDrops
if (typeof BID !== 'undefined' && BID.chorus_flower !== undefined && BLOCKS[BID.chorus_flower]) {
  BLOCKS[BID.chorus_flower].drops = (meta) => (meta >= 5 ? [[ITEM_KEY.chorus_flower, 1]] : []);
}

// block entities / entities / references the worker reported for a finished chunk
Game.prototype.structureExtras = function (ch, saved) {
  const w = this.world, sx = ch.sx;
  ch.sx = null;
  if (saved || !sx) return;
  // 坐标语义：工作线程里 SG.place 产出的是世界 y（含 minY），超平坦/末地等游戏内生成器写的是内部 y（0..height）。
  // sx.worldY 用来区分，否则箱子会被算到错误的层（世界 y 当内部索引），实体则被放到地面 60 多格以上摔死。
  // 游戏内方块/实体/方块实体一律用内部 y（0..height）；工作线程的 sx 是世界 y，这里统一换算。
  const toInner = (vy) => (sx.worldY ? vy - (w.minY || 0) : vy);
  const cell = (ci) => { if (ch.blocks && ch.blocks.length) return ch.blocks[ci] || 0; try { return ch.getB ? (ch.getB(ci) || 0) : 0; } catch (e) { return 0; } };
  for (const [x, vy, z, type, data] of (sx.loot || [])) {
    const y = toInner(vy), ci = (y << 8) | ((z & 15) << 4) | (x & 15), id = cell(ci), b = BLOCKS[id];
    if (!b) continue;
    if (type === 'loot' && (b.key === 'chest' || b.key === 'barrel' || b.key === 'trapped_chest')) {
      const k = `${x},${y},${z}`;
      if (!this.blockEntities.has(k)) this.blockEntities.set(k, { type: 'chest', pos: [x, y, z], slots: new Array(27).fill(null), loot: data });
      if (b.key === 'chest') ch.setM(ci, ch.getM(ci) | 8);
    }
  }
  // 结构里的酿造台：把瓶子摆进方块实体，并同步 has_bottle_0..2 的外观（末地船那瓶是 strong_healing）
  for (const [x, vy, z, key, data] of (sx.be || [])) {
    const y = toInner(vy), ci = (y << 8) | ((z & 15) << 4) | (x & 15);
    if (key !== 'brewing_stand' || !BLOCKS[cell(ci)]) continue;
    const k = `${x},${y},${z}`;
    let be = this.blockEntities.get(k);
    if (!be) { be = { type: 'brewing', pos: [x, y, z], bottles: [null, null, null], ingredient: null, fuel: null, fuelLeft: 0, brewTime: 0 }; this.blockEntities.set(k, be); }
    let mask = 0;
    for (const [slot, pot] of ((data && data.bottles) || [])) {
      if (slot < 0 || slot > 2) continue;
      const st = makeStack('potion', 1); st.pot = pot;
      be.bottles[slot] = st; mask |= 1 << slot;
    }
    ch.setM(ci, mask);
  }
  // the chunk is saved from now on, so its structure mobs are not spawned again when it reloads
  if ((sx.ent || []).length) ch.modified = true;
  for (const [x, vy, z, type, data] of (sx.ent || [])) {
    const y = toInner(vy);
    if (type === 'item_frame') {
      // 末地船里的鞘翅展示框：面朝墙的朝向已按结构旋转换算好（data.face）。
      // 注意 structureExtras 是在 finishChunk 把区块放进 world.chunks 之前调用的，
      // 此时 isLoaded/getBlock 都还是 false/空气，会把展示框永久跳过；这里直接读当前区块的方块。
      const ci = (y << 8) | ((z & 15) << 4) | (x & 15);
      if ((ch.blocks ? ch.blocks[ci] : ch.getB(ci)) !== 0) continue;
      const fr = new ItemFrame(this, x, y, z, (data && data.face) !== undefined ? data.face : 4, false);
      if (data && data.item) fr.item = makeStack(data.item, 1);
      fr.savePrev && fr.savePrev();
      this.entities.push(fr);
      continue;
    }
    if (!MOB_TYPES[type]) continue;
    const m = createMob(this, type, x, y, z);
    if (!m) continue;
    m.persistent = true;
    if (data && data.profession) m.profession = data.profession;
    if (data && data.type) m.vtype = data.type;
    this.entities.push(m);
  }
  // 前哨站：模板里只有铁傀儡/悦灵，掠夺者原本来自 spawn_overrides（结构包围盒内的自然生成）。
  // 这里在塔楼中心四个角补 4 名掠夺者，和超平坦世界的做法一致；以结构 box 为键，只刷一次。
  const refs = this.world && this.world.structRefs;
  if (refs) for (const r of refs.values()) {
    if (!r.name || r.name.indexOf('pillager_outpost') !== 0) continue;
    const b = r.box, mx = (b[0] + b[3]) >> 1, mz = (b[2] + b[5]) >> 1;
    if (ch.cx !== (mx >> 4) || ch.cz !== (mz >> 4)) continue;
    const key = 'outpost:' + b[0] + ',' + b[2];
    this.outpostSpawned = this.outpostSpawned || new Set();
    if (this.outpostSpawned.has(key)) continue;
    this.outpostSpawned.add(key);
    const tx = b[0] + 24, tz = b[2] + 24, minY = this.world.minY || 0;
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const x = tx + ox, z = tz + oz;
      let y = b[1] - minY + 1;
      for (let i = 0; i < 4; i++) {
        const below = this.world.getBlock(x, y - 1, z), at = this.world.getBlock(x, y, z);
        if (below && !at) break;
        y++;
      }
      const m = createMob(this, 'pillager', x + 0.5, y, z + 0.5);
      if (m) { m.persistent = true; this.entities.push(m); }
    }
    // 模板数据里只有塔顶一个箱子；原版帐篷边还有一个，这里在本区块内找一块空地面补上
    let extra = 0;
    for (let lx = 0; lx < 16 && extra < 1; lx++) for (let lz = 0; lz < 16 && extra < 1; lz++) {
      const x = ch.cx * 16 + lx, z = ch.cz * 16 + lz;
      if (x < b[0] + 4 || x > b[3] - 4 || z < b[2] + 4 || z > b[5] - 4) continue;
      if (Math.abs(x - tx) < 6 && Math.abs(z - tz) < 6) continue;
      for (let iy = b[4] - minY; iy >= b[1] - minY; iy--) {
        const id = (ch.blocks[(iy << 8) | ((z & 15) << 4) | (x & 15)]) || 0;
        if (!id) continue;
        const at = (ch.blocks[((iy + 1) << 8) | ((z & 15) << 4) | (x & 15)]) || 0;
        const up = (ch.blocks[((iy + 2) << 8) | ((z & 15) << 4) | (x & 15)]) || 0;
        if (at === 0 && up === 0 && BLOCKS[id] && BLOCKS[id].solid && BID.chest !== undefined) {
          const ci2 = ((iy + 1) << 8) | ((z & 15) << 4) | (x & 15);
          ch.blocks[ci2] = BID.chest; ch.setM(ci2, 0);
          this.blockEntities.set(`${x},${iy + 1},${z}`, { type: 'chest', pos: [x, iy + 1, z], slots: new Array(27).fill(null), loot: 'chests/pillager_outpost' });
          extra++;
        }
        break;
      }
    }
  }
};
// 前哨站守卫：老存档里的结构区块不会重新生成，structureExtras 也就不会再跑；这里每隔约 2 秒看一眼
// 附近（96 格）注册过的前哨站，没有掠夺者就补上。
Game.prototype.outpostGuard = function (box) {
  const w = this.world, minY = (w && w.minY) || 0;
  const refs = w && w.structRefs;
  if (!refs) return;
  const px = this.player ? this.player.pos[0] : 0, pz = this.player ? this.player.pos[2] : 0;
  this.outpostSpawned = this.outpostSpawned || new Set();
  const list = box ? [{ name: 'pillager_outpost', box }] : [...refs.values()];
  // 超平坦世界的结构不走 structRefs，信息在 flatStructCache 里（box 只有水平范围，y 用 topY）
  if (!box && w.flatStructCache) for (const e of w.flatStructCache.values()) {
    const v = e && e.v;
    if (!v || v.skipped || v.name !== 'pillager_outpost' || !v.box) continue;
    const y0 = (v.topY != null ? v.topY : 3) + minY;
    list.push({ name: v.name, box: [v.box[0], y0, v.box[1], v.box[2], y0 + 40, v.box[3]] });
  }
  for (const r of list) {
    if (!r.name || r.name.indexOf('pillager_outpost') !== 0 || !r.box) continue;
    const q = r.box, mx = (q[0] + q[3]) >> 1, mz = (q[2] + q[5]) >> 1;
    if (!box && (Math.abs(px - mx) > 96 || Math.abs(pz - mz) > 96)) continue;
    const key = 'outpost:' + q[0] + ',' + q[2];
    this.outpostChestFix(q, mx, mz, minY, key);
    if (this.outpostSpawned.has(key)) continue;
    const hasPil = this.entities.some((e) => e.type === 'pillager' && Math.abs(e.pos[0] - mx) < 40 && Math.abs(e.pos[2] - mz) < 40);
    this.outpostSpawned.add(key);
    if (hasPil) continue;
    const tx = q[0] + 24, tz = q[2] + 24;
    for (const [ox, oz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) {
      const x = tx + ox, z = tz + oz;
      let y = q[1] - minY + 1;
      for (let i = 0; i < 6; i++) {
        const below = w.getBlock(x, y - 1, z), at = w.getBlock(x, y, z);
        if (below && !at) break;
        y++;
      }
      if (!w.getBlock(x, y - 1, z)) continue;   // 区块还没加载到，等下一轮
      const m = createMob(this, 'pillager', x + 0.5, y, z + 0.5);
      if (m) { m.persistent = true; this.entities.push(m); }
    }
  }
};
Game.prototype.outpostChestFix = function (q, mx, mz, minY, key) {
  const w = this.world;
  this.outpostChest = this.outpostChest || new Set();
  if (this.outpostChest.has(key)) return;
  let n = 0;
  for (const be of this.blockEntities.values()) if (be.type === 'chest' && be.loot === 'chests/pillager_outpost' && Math.abs(be.pos[0] - mx) < 30 && Math.abs(be.pos[2] - mz) < 30) n++;
  if (n >= 2) { this.outpostChest.add(key); return; }
  let placed = 0;
  for (let dx = -22; dx <= 22 && n < 2; dx += 3) for (let dz = -22; dz <= 22 && n < 2; dz += 3) {
    if (Math.abs(dx) < 7 && Math.abs(dz) < 7) continue;
    const x = mx + dx, z = mz + dz;
    for (let iy = q[4] - minY; iy >= q[1] - minY; iy--) {
      const id = w.getBlock(x, iy, z);
      if (!id) continue;
      if (BLOCKS[id] && BLOCKS[id].solid && !w.getBlock(x, iy + 1, z) && !w.getBlock(x, iy + 2, z) && BID.chest !== undefined) {
        w.setBlock(x, iy + 1, z, BID.chest, 0);
        this.blockEntities.set(`${x},${iy + 1},${z}`, { type: 'chest', pos: [x, iy + 1, z], slots: new Array(27).fill(null), loot: 'chests/pillager_outpost' });
        n++; placed++;
      }
      break;
    }
  }
  // 找得到位置才算完成；区块还没加载时下一轮再试
  if (n >= 2 || placed) this.outpostChest.add(key);
};
Game.prototype.outpostTick = function () {
  const now = this.tickCount || 0;
  if (this._outpostNext && now < this._outpostNext) return;
  this._outpostNext = now + 40;
  this.outpostGuard(null);
};
Game.prototype.structureFeatures = function (ch, ctx, rand, place) {
  if (!ch.sx || !ch.sx.feat) return;
  for (const [x, y, z, f] of ch.sx.feat) place(ctx, f, rand, [x, y, z], f);
};
// nearest structure of a kind (from the references seen so far)
Game.prototype.nearestStructure = function (kind, x, z) {
  let best = null, bd = Infinity;
  for (const r of (this.world.structRefs || new Map()).values()) {
    if (kind && !r.name.startsWith(kind)) continue;
    const cx = (r.box[0] + r.box[3]) / 2, cz = (r.box[2] + r.box[5]) / 2, d = Math.hypot(cx - x, cz - z);
    if (d < bd) { bd = d; best = { name: r.name, x: Math.round(cx), z: Math.round(cz), d }; }
  }
  return best;
};
