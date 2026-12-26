'use strict';
// ---------------------------------------------------------------------------
// Minecraft 26.4 "Deep Freeze" (2026-12-08) - the whole release, ported on top of 26.3:
//   blocks   soulshale / chiseled soulshale, ice crystals, icicles, brittle ice, packed ice bricks
//            (+ slab / stairs / wall / chiseled), snow bricks (+ slab / stairs / wall), calcite set
//            (slab / stairs / wall / chiseled)
//   world    Ice Caves biome (underground, under cold surfaces), its surface rules and its decoration
//   mobs     Frostbite (zombie that froze solid), Freezing effect, thrown Ice Ball
//   extras   jukebox playlists, "Improved Fog" video setting, stray in the frozen oceans/peaks,
//            leather armour stops the husk/stray conversion, pig / strider lure 7..35 s, sulfur
//            caves under pre-1.18 chunks
// Everything here is plain additions: nothing in the 26.3 code is rewritten.
// ---------------------------------------------------------------------------
(function () {
  if (typeof defBlock !== 'function' || typeof BID === 'undefined' || typeof ITEMS === 'undefined') return;
  const has = (k) => BID[k] !== undefined;

  // ---- blocks ---------------------------------------------------------------------------------------------------------
  // walls / panes: own selection boxes so that a 26.4 block never asks the vanilla model table for a model it
  // does not have (VM.select throws on unknown blocks)
  const wallBox264 = (m) => {
    const b = [[4, 0, 4, 12, 16, 12]];
    if (m & 1) b.push([0, 0, 5, 4, 16, 11]);
    if (m & 2) b.push([12, 0, 5, 16, 16, 11]);
    if (m & 4) b.push([5, 0, 0, 11, 16, 4]);
    if (m & 8) b.push([5, 0, 12, 11, 16, 16]);
    return b;
  };
  // soulshale: not a vanilla block (26.4 only has chiseled soulshale, which comes from ancient city chests).
  // Kept as a hidden legacy block so that older test worlds that placed it still load; no recipe, no creative tab.
  if (!has('soulshale')) {
    defBlock(3200, 'soulshale', '灵魂页岩', { tex: 'deepslate', tintRGB: [126, 116, 132], hardness: 1.5, tool: 'pickaxe', needsTool: true, sound: 'deepslate', drops: (m, s) => [['soulshale', 1]] });
  }
  if (!has('chiseled_soulshale')) {
    defBlock(3201, 'chiseled_soulshale', '雕纹灵魂页岩', { tex: 'chiseled_soulshale', hardness: 2.0, tool: 'pickaxe', sound: 'deepslate', drops: (m, s) => [['chiseled_soulshale', 1]] });
  }

  // ice crystals: a cluster of pale blue shards on the floor / walls of the ice caves (vanilla ice_crystal.png)
  if (!has('ice_crystal')) {
    defBlock(3210, 'ice_crystal', '冰晶', {
      shape: SH_CROSS, tex: 'ice_crystal', flatIcon: 'i_ice_crystal', render: 'cutout', opaque: false, opacity: 1, solid: false, hardness: 1.5,
      tool: 'pickaxe', sound: 'glass', needsSupport: true, light: 4, drops: (m, s) => [['ice_crystal', 1]],
      states: [{ facing: 'up' }, { facing: 'down' }, { facing: 'north' }, { facing: 'south' }, { facing: 'west' }, { facing: 'east' }],
    });
  }

  // icicles: vanilla template_icicle cross planes, with thickness / vertical_direction / attached state bits:
  // bits 0-1 thickness (0 tip, 1 frustum, 2 middle, 3 base), bit 2 tip_merge, bit 3 pointing up, bit 4 attached.
  if (!has('icicle')) {
    const ICE_THICK = ['tip', 'frustum', 'middle', 'base'];
    const ICICLE_STATES = [];
    for (let m = 0; m < 32; m++) ICICLE_STATES.push({
      thickness: (m & 4) ? 'tip_merge' : ICE_THICK[m & 3],
      vertical_direction: (m & 8) ? 'up' : 'down',
      waterlogged: 'false',
      attached: (m & 16) ? 'true' : 'false',
    });
    defBlock(3211, 'icicle', '冰柱', {
      shape: SH_CROSS, tex: 'icicle_tip', flatIcon: 'i_icicle', render: 'cutout', opaque: false, opacity: 1,
      solid: false, hardness: 0.5, tool: 'pickaxe', sound: 'glass', needsSupport: true,
      states: ICICLE_STATES,
      texFn: (face, meta) => T((meta & 4) ? 'icicle_tip_merge' : ['icicle_tip', 'icicle_frustum', 'icicle_middle', 'icicle_base'][meta & 3]),
      drops: (m, s) => [['icicle', 1]],
    });
  }

  // brittle ice: age 0..3 crack stages, four official textures; cracks while walked on, then disappears
  if (!has('brittle_ice')) {
    defBlock(3212, 'brittle_ice', '脆冰', {
      tex: 'brittle_ice_0', texFn: (face, meta) => T('brittle_ice_' + (meta & 3)),
      states: [{ age: '0' }, { age: '1' }, { age: '2' }, { age: '3' }],
      render: 'translucent', opaque: false, opacity: 2, cullSame: true, hardness: 0.5, tool: 'pickaxe', slip: 0.98,
      sound: 'glass', drops: (m, s) => ((s && s.silk) ? [['brittle_ice', 1]] : []),
    });
  }

  // packed ice bricks (+ slab, stairs, wall, chiseled), official 26.4 textures
  if (!has('packed_ice_bricks')) {
    const PIB = { hardness: 0.5, tool: 'pickaxe', needsTool: true, sound: 'glass' };
    defBlock(3220, 'packed_ice_bricks', '浮冰砖', Object.assign({ tex: 'packed_ice_bricks' }, PIB));
    defBlock(3221, 'chiseled_packed_ice', '雕纹浮冰', Object.assign({ tex: 'chiseled_packed_ice' }, PIB));
    defBlock(3222, 'packed_ice_brick_slab', '浮冰砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, tex: 'packed_ice_bricks', drops: slabDrop('packed_ice_brick_slab') }, PIB));
    defBlock(3223, 'packed_ice_brick_stairs', '浮冰砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true, tex: 'packed_ice_bricks' }, PIB));
    defBlock(3224, 'packed_ice_brick_wall', '浮冰砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true, tex: 'packed_ice_bricks' }, PIB));
  }

  // snow bricks (+ slab, stairs, wall): only a shovel takes them
  if (!has('snow_bricks')) {
    const SB = { hardness: 0.6, tool: 'shovel', needsTool: true, sound: 'snow' };
    defBlock(3230, 'snow_bricks', '雪砖', Object.assign({ tex: 'snow_bricks' }, SB));
    defBlock(3231, 'snow_brick_slab', '雪砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, tex: 'snow_bricks', drops: slabDrop('snow_brick_slab') }, SB));
    defBlock(3232, 'snow_brick_stairs', '雪砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true, tex: 'snow_bricks' }, SB));
    defBlock(3233, 'snow_brick_wall', '雪砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true, tex: 'snow_bricks' }, SB));
  }

  // calcite set: pillar, slab, stairs, wall + polished calcite set + polished calcite bricks set (official 26.4)
  if (!has('calcite_slab')) {
    const CA = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'calcite' };
    const PC = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'polished_calcite' };
    const PB = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'polished_calcite_bricks' };
    defBlock(3240, 'calcite_slab', '方解石台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, drops: slabDrop('calcite_slab') }, CA));
    defBlock(3241, 'calcite_stairs', '方解石楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, CA));
    defBlock(3242, 'calcite_wall', '方解石墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, CA));
    defBlock(3243, 'calcite_pillar', '方解石柱', Object.assign({}, CA, { tex: { top: 'calcite_pillar_top', side: 'calcite_pillar_side' }, axis: true, texFn: logTex }));
    defBlock(3244, 'polished_calcite', '磨制方解石', Object.assign({}, PC));
    defBlock(3245, 'polished_calcite_slab', '磨制方解石台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, tex: { top: 'polished_calcite', bottom: 'polished_calcite', side: 'polished_calcite_slab_side' }, drops: slabDrop('polished_calcite_slab') }, PC));
    defBlock(3246, 'polished_calcite_stairs', '磨制方解石楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, PC));
    defBlock(3247, 'polished_calcite_wall', '磨制方解石墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, PC));
    defBlock(3248, 'polished_calcite_bricks', '磨制方解石砖', Object.assign({}, PB));
    defBlock(3249, 'polished_calcite_brick_slab', '磨制方解石砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, drops: slabDrop('polished_calcite_brick_slab') }, PB));
    defBlock(3250, 'polished_calcite_brick_stairs', '磨制方解石砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, PB));
    defBlock(3251, 'polished_calcite_brick_wall', '磨制方解石砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, PB));
  }
  // 霜冰 (Frosted Ice) already exists as the auto-generated block frosted_ice (id 1659) with the four official
  // frosted_ice_0..3 models; experimental264 only adds the freezing sources and the melting tick in enchant.js.

  // ---- items + creative tabs ------------------------------------------------------------------------------------------
  const PUSH = (key, tab, cn, extra) => { if (!ITEM_DATA.some((e) => e.key === key)) ITEM_DATA.push(Object.assign({ key, tab, cn }, extra || {})); };
  const TAB_B = 'building_blocks', TAB_N = 'natural_blocks';
  PUSH('chiseled_soulshale', TAB_B, '雕纹灵魂页岩');
  PUSH('ice_crystal', TAB_N, '冰晶'); PUSH('icicle', TAB_N, '冰柱'); PUSH('brittle_ice', TAB_N, '脆冰');
  ['packed_ice_bricks', 'chiseled_packed_ice', 'packed_ice_brick_slab', 'packed_ice_brick_stairs', 'packed_ice_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[ITEM_KEY[k]] ? ITEMS[ITEM_KEY[k]].cn : k));
  ['snow_bricks', 'snow_brick_slab', 'snow_brick_stairs', 'snow_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[ITEM_KEY[k]] ? ITEMS[ITEM_KEY[k]].cn : k));
  ['calcite_slab', 'calcite_stairs', 'calcite_wall', 'calcite_pillar', 'polished_calcite', 'polished_calcite_slab', 'polished_calcite_stairs', 'polished_calcite_wall', 'polished_calcite_bricks', 'polished_calcite_brick_slab', 'polished_calcite_brick_stairs', 'polished_calcite_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[ITEM_KEY[k]] ? ITEMS[ITEM_KEY[k]].cn : k));
  // items that are not blocks go through defItem (it resolves the texture through the atlas and hands out an id)
  const MK = (key, cn, o) => { if (typeof defItem === 'function' && ITEM_KEY[key] === undefined) defItem(key, cn, o); PUSH(key, o.tab, cn); };
  MK('ice_ball', '冰球', { tab: 'misc', stack: 16, texKey: 'ice_ball' });
  MK('frostbite_spawn_egg', '霜咬刷怪蛋', { tab: 'misc', stack: 64, texKey: 'frostbite_spawn_egg', spawnEgg: 'frostbite' });
  MK('music_disc_flurry', '音乐唱片', { tab: 'tools', stack: 1, texKey: 'music_disc_flurry' });

  const K = (k) => BID[k];
  // ---- recipes --------------------------------------------------------------------------------------------------------
  try {
    const R = [];
    const sh = (out, n, pat, keys) => R.push({ type: 'shaped', out, count: n, pattern: pat, keys });
    const sl = (out, n, input) => sh(out, n, ['###'], { '#': [input] });
    const st = (out, n, input) => sh(out, n, ['#  ', '## ', '###'], { '#': [input] });
    const wl = (out, n, input) => sh(out, n, ['###', '###'], { '#': [input] });
    sh('packed_ice_bricks', 4, ['##', '##'], { '#': [K('packed_ice')] });
    sh('snow_bricks', 4, ['##', '##'], { '#': [K('snow_block')] });
    sh('chiseled_packed_ice', 1, ['#', '#'], { '#': [K('packed_ice_brick_slab')] });
    sh('calcite_pillar', 2, ['#', '#'], { '#': [K('calcite')] });
    sh('polished_calcite', 4, ['##', '##'], { '#': [K('calcite')] });
    sh('polished_calcite_bricks', 4, ['##', '##'], { '#': [K('polished_calcite')] });
    sl('packed_ice_brick_slab', 6, 'packed_ice_bricks'); st('packed_ice_brick_stairs', 4, 'packed_ice_bricks'); wl('packed_ice_brick_wall', 6, 'packed_ice_bricks');
    sl('snow_brick_slab', 6, 'snow_bricks'); st('snow_brick_stairs', 4, 'snow_bricks'); wl('snow_brick_wall', 6, 'snow_bricks');
    sl('calcite_slab', 6, 'calcite'); st('calcite_stairs', 4, 'calcite'); wl('calcite_wall', 6, 'calcite');
    sl('polished_calcite_slab', 6, 'polished_calcite'); st('polished_calcite_stairs', 4, 'polished_calcite'); wl('polished_calcite_wall', 6, 'polished_calcite');
    sl('polished_calcite_brick_slab', 6, 'polished_calcite_bricks'); st('polished_calcite_brick_stairs', 4, 'polished_calcite_bricks'); wl('polished_calcite_brick_wall', 6, 'polished_calcite_bricks');
    for (const r of R) if (!RECIPES.some((x) => x.type === 'shaped' && x.out === r.out && x.count === r.count)) RECIPES.push(r);
  } catch (e) { console.warn('26.4 recipes', e); }
  // stonecutter: the packed ice bricks and the calcite set can be cut, the snow bricks cannot
  try {
    if (typeof STONECUTTING === 'object' && STONECUTTING) {
      const add = (input, out, n) => { const k = String(K(input)); (STONECUTTING[k] = STONECUTTING[k] || []).push({ result: out, count: n }); };
      add('packed_ice', 'packed_ice_bricks', 1); add('packed_ice', 'chiseled_packed_ice', 1); add('packed_ice', 'packed_ice_brick_slab', 2); add('packed_ice', 'packed_ice_brick_stairs', 1); add('packed_ice', 'packed_ice_brick_wall', 1);
      add('packed_ice_bricks', 'packed_ice_brick_slab', 2); add('packed_ice_bricks', 'packed_ice_brick_stairs', 1); add('packed_ice_bricks', 'packed_ice_brick_wall', 1); add('packed_ice_bricks', 'chiseled_packed_ice', 1);
      add('calcite', 'calcite_slab', 2); add('calcite', 'calcite_stairs', 1); add('calcite', 'calcite_wall', 1); add('calcite', 'calcite_pillar', 1); add('calcite', 'polished_calcite', 1);
      add('calcite', 'polished_calcite_slab', 2); add('calcite', 'polished_calcite_stairs', 1); add('calcite', 'polished_calcite_wall', 1);
      add('polished_calcite', 'polished_calcite_slab', 2); add('polished_calcite', 'polished_calcite_stairs', 1); add('polished_calcite', 'polished_calcite_wall', 1); add('polished_calcite', 'polished_calcite_bricks', 1);
      add('calcite', 'polished_calcite_bricks', 1);
      add('polished_calcite', 'polished_calcite_brick_slab', 2); add('polished_calcite', 'polished_calcite_brick_stairs', 1); add('polished_calcite', 'polished_calcite_brick_wall', 1);
      add('calcite', 'polished_calcite_brick_slab', 2); add('calcite', 'polished_calcite_brick_stairs', 1); add('calcite', 'polished_calcite_brick_wall', 1);
      add('polished_calcite_bricks', 'polished_calcite_brick_slab', 2); add('polished_calcite_bricks', 'polished_calcite_brick_stairs', 1); add('polished_calcite_bricks', 'polished_calcite_brick_wall', 1);
    }
  } catch (e) { console.warn('26.4 stonecutter', e); }

})();

// =====================================================================================================================
// 26.4 Deep Freeze, part two: the Freezing effect, the Frostbite, thrown ice balls, jukebox playlists and the
// stray's new spawning grounds. Loaded after effects / mobs / itemuse, so everything it needs exists.
// =====================================================================================================================
(function () {
  if (typeof EFFECTS === 'undefined' || typeof EFFECT_LIST === 'undefined') return;

  // ---- 26.4 data: Flurry disc song, igloo / ancient city loot, Potion of Freezing, wandering trader trades -------
  try {
    const JD = self.ENTITY_DATA && self.ENTITY_DATA.extra && self.ENTITY_DATA.extra.jukebox_song;
    if (JD && !JD.flurry) JD.flurry = { comparator_output: 7, length_in_seconds: 154, description: { translate: 'jukebox_song.minecraft.flurry' }, sound_event: 'minecraft:music_disc.flurry' };
  } catch (e) {}
  // 26.4.1 frostbite entity loot (exact vanilla data): rotten flesh 0..2, ice ball 0..3, both +0..1 per looting level.
  try {
    const E = self.ENTITY_DATA;
    if (E && E.loot && !E.loot.frostbite) E.loot.frostbite = {
      type: 'minecraft:entity',
      pools: [
        { rolls: 1, entries: [{ type: 'minecraft:item', name: 'minecraft:rotten_flesh', modifier: [
          { type: 'minecraft:set_count', count: { type: 'minecraft:uniform', min: 0, max: 2 } },
          { type: 'minecraft:enchanted_count_increase', count: { type: 'minecraft:uniform', min: 0, max: 1 }, enchantment: 'minecraft:looting' },
        ] }] },
        { rolls: 1, entries: [{ type: 'minecraft:item', name: 'minecraft:ice_ball', modifier: [
          { type: 'minecraft:set_count', count: { type: 'minecraft:uniform', min: 0, max: 3 } },
          { type: 'minecraft:enchanted_count_increase', count: { type: 'minecraft:uniform', min: 0, max: 1 }, enchantment: 'minecraft:looting' },
        ] }] },
      ],
      random_sequence: 'minecraft:entities/frostbite',
    };
  } catch (e) { console.warn('26.4 frostbite loot', e); }

  // Vanilla 26.4.1 loot tables:
  //  - igloo chest: a guaranteed extra pool of one music disc (Flurry)
  //  - ancient city: chiseled soulshale, weight 3, inside the main (rolls 5..10) pool
  //  - ancient city ice box / anything else: unchanged (26.4.1 adds no chiseled soulshale there)
  try {
    const L = self.STRUCT_DATA && self.STRUCT_DATA.loot;
    if (L) {
      const ig = L['chests/igloo_chest'];
      if (ig && !ig._f264) {
        ig.pools = ig.pools || [];
        if (!ig.pools.some((p) => (p.entries || []).some((e) => e && e.name === 'minecraft:music_disc_flurry'))) {
          ig.pools.push({ rolls: 1, entries: [{ type: 'minecraft:item', name: 'minecraft:music_disc_flurry' }] });
        }
        ig._f264 = true;
      }
      const ac = L['chests/ancient_city'];
      if (ac && !ac._f264) {
        const pool = ac.pools && ac.pools[0];
        if (pool && Array.isArray(pool.entries)) {
          if (!pool.entries.some((e) => e && e.name === 'minecraft:chiseled_soulshale')) {
            pool.entries.push({ type: 'minecraft:item', name: 'minecraft:chiseled_soulshale', weight: 3 });
          }
        }
        ac._f264 = true;
      }
      const box = L['chests/ancient_city_ice_box'];
      if (box && !box._f264) {
        for (const p of box.pools || []) if (Array.isArray(p.entries)) p.entries = p.entries.filter((e) => !(e && e.name === 'minecraft:chiseled_soulshale'));
        box._f264 = true;
      }
    }
  } catch (e) { console.warn('26.4 loot', e); }

  // Potions + brewing (vanilla: water + ice_ball -> mundane, awkward + ice_ball -> freezing,
  // freezing + redstone -> long_freezing; gunpowder / dragon breath handled by the common brew logic)
  try {
    if (typeof POTIONS !== 'undefined') {
      if (!POTIONS.freezing) POTIONS.freezing = [['freezing', 900, 0]];
      if (!POTIONS.long_freezing) POTIONS.long_freezing = [['freezing', 1800, 0]];
    }
    if (typeof BREW_MIXES !== 'undefined') {
      const addMix = (a, b, c) => { if (!BREW_MIXES.some((m) => m[0] === a && m[1] === b && m[2] === c)) BREW_MIXES.push([a, b, c]); };
      addMix('awkward', 'ice_ball', 'freezing');
      addMix('water', 'ice_ball', 'mundane');
      addMix('freezing', 'redstone', 'long_freezing');
      if (typeof BREW_INGREDIENTS !== 'undefined' && BREW_INGREDIENTS.add) BREW_INGREDIENTS.add('ice_ball');
    }
  } catch (e) { console.warn('26.4 potion', e); }

  // Wandering trader: emerald -> ice crystal (2 emerald, 1 crystal), emerald -> icicle (1 emerald, 2 icicles), 5 uses each
  try {
    const ex = self.ENTITY_DATA && self.ENTITY_DATA.extra;
    if (ex && ex.villager_trade) {
      ex.villager_trade['wandering_trader/emerald_ice_crystal'] = { gives: { id: 'minecraft:ice_crystal' }, max_uses: 5, reputation_discount: 0.05, wants: { count: 2, id: 'minecraft:emerald' } };
      ex.villager_trade['wandering_trader/emerald_icicle'] = { gives: { count: 2, id: 'minecraft:icicle' }, max_uses: 5, reputation_discount: 0.05, wants: { id: 'minecraft:emerald' } };
      ex.tags = ex.tags || {};
      const tk = 'villager_trade:wandering_trader/common';
      const list = ex.tags[tk] || (ex.tags[tk] = []);
      for (const k of ['minecraft:wandering_trader/emerald_ice_crystal', 'minecraft:wandering_trader/emerald_icicle']) if (!list.includes(k)) list.push(k);
    }
  } catch (e) { console.warn('26.4 trades', e); }

  // ---- Freezing effect (vanilla 26.4.1: color 0x9EEEEE; ticksFrozen 0..140, freeze damage every 40 ticks) --------
  if (!EFFECTS.freezing) {
    EFFECT_LIST.push(['freezing', '冰冻', -1, 0x9EEEEE]);
    EFFECTS.freezing = { key: 'freezing', id: EFFECT_LIST.length - 1, cn: '冰冻', kind: -1, color: 0x9EEEEE, freeze: true };
  } else {
    EFFECTS.freezing.color = 0x9EEEEE;
    for (const row of EFFECT_LIST) if (row && row[0] === 'freezing') row[3] = 0x9EEEEE;
  }
  // Vanilla freezing slows movement by -0.05 * percentFrozen (not 20% per effect level)
  if (typeof effectSpeedFactor === 'function' && !effectSpeedFactor.__frz) {
    const base = effectSpeedFactor;
    effectSpeedFactor = function (p) {
      const f = base(p);
      const pct = p && p._ticksFrozen ? Math.max(0, Math.min(1, p._ticksFrozen / 140)) : 0;
      return pct > 0 ? f * (1 - 0.05 * pct) : f;
    };
    effectSpeedFactor.__frz = true;
  }

  // ---- Freezing per-entity tick -------------------------------------------------------------------------------
  // 26.4.1 tags: immune_to_freezing = polar_bear, snow_golem, #undead; #undead = #skeletons + #zombies + wither + phantom
  // (#zombies 26.4 adds camel_husk, zombie_nautilus, zombified_piglin, frostbite)
  const FREEZE_IMMUNE = new Set(['zombie', 'husk', 'drowned', 'frostbite', 'zombie_villager', 'camel_husk', 'zombie_nautilus', 'zombified_piglin',
    'skeleton', 'stray', 'wither_skeleton', 'bogged', 'phantom', 'wither', 'zoglin', 'skeleton_horse', 'zombie_horse', 'polar_bear', 'snow_golem']);
  const FREEZE_HURTS_EXTRA = new Set(['strider', 'blaze', 'magma_cube']);
  const NO_BRITTLE_CRACK = new Set(['frostbite', 'stray']);
  const TICKS_TO_FREEZE = 140;

  // freeze_immune_wearables tag = every leather armour piece (26.4.1); works for players and mobs with armorItems
  function isFreezeLeather(it) {
    const d = it && ITEMS && ITEMS[it.id]; if (!d) return false;
    const k = String(d.key || '');
    return !!((d.armor && d.armor.mat === 'leather') || (k.indexOf('leather_') === 0 && k.indexOf('horse_armor') < 0));
  }
  function leatherWorn(e) {
    if (!e) return false;
    const ai = e.armorItems;
    if (Array.isArray(ai) && ai.some(isFreezeLeather)) return true;
    const sl = e.inv && e.inv.slots; if (!sl) return false;
    for (let i = 36; i < 40; i++) if (isFreezeLeather(sl[i])) return true;
    return false;
  }
  function canFreeze(e) {
    if (!e || e.dead) return false;
    const g = e.game;
    if (e === (g && g.player)) {
      if (!g || g.mode === 'spectator' || e.spectator) return false;
      return !(e.fire > 0 || leatherWorn(e));
    }
    const t = String(e.type || '');
    if (FREEZE_IMMUNE.has(t) || leatherWorn(e)) return false;
    return !(e.fire > 0);
  }
  // exposed for the older powder-snow block in mobitems.js so it uses the exact 26.4.1 immune_to_freezing list
  window.__frzImmune = (t) => FREEZE_IMMUNE.has(String(t || ''));
  // Vanilla has one TicksFrozen value per entity: InsideBlockEffectType.FREEZE adds 1/tick in powder snow,
  // FreezingMobEffect adds 1/tick, and LivingEntity.tick decays 2/tick when neither applies. The old code kept
  // powder snow in `frozenT` and the effect in `_ticksFrozen`, so an entity in snow with Freezing took two
  // independent damage timers (double damage) and the screen/ice-heart overlay ignored Freezing outside snow.
  function inPowderSnowNow(e) {
    const g = e && e.game, w = g && g.world;
    if (!w || BID.powder_snow === undefined) return false;
    const x = Math.floor(e.pos[0]), z = Math.floor(e.pos[2]);
    return w.getBlock(x, Math.floor(e.pos[1] + 0.1), z) === BID.powder_snow
      || w.getBlock(x, Math.floor(e.pos[1] + (e.h || 1.9) * 0.8), z) === BID.powder_snow;
  }
  function freezeTick(e) {
    if (!e || e.dead) return;
    const eff = e.effectAmp ? e.effectAmp('freezing') : -1;
    const inSnow = inPowderSnowNow(e);
    const can = canFreeze(e);
    if (!can || (!inSnow && eff < 0)) e._ticksFrozen = Math.max(0, (e._ticksFrozen || 0) - 2);
    else e._ticksFrozen = Math.min(TICKS_TO_FREEZE, (e._ticksFrozen || 0) + (inSnow ? 1 : 0) + (eff >= 0 ? 1 : 0));
    e.frozenT = e._ticksFrozen; // legacy HUD / ice-heart icon reads frozenT
    // LivingEntity.tick: damage at tickCount % 40 while fully frozen and canFreeze (1.0, or 1.5 with Freezing)
    const tc = e.age !== undefined ? e.age : ((e.game && e.game.tickCount) || 0);
    if (can && e._ticksFrozen >= TICKS_TO_FREEZE && tc % 40 === 0) {
      let dmg = eff >= 0 ? 1.5 : 1.0;
      if (FREEZE_HURTS_EXTRA.has(String(e.type || ''))) dmg *= 5;
      if (typeof e.hurt === 'function') e.hurt(dmg, { type: 'freeze', freeze: true });
    }
    // LivingEntity.tick (client): visible mob effects emit one particle with 1/4 chance each tick
    // (1/15 when invisible); FreezingMobEffect uses the official freezing_0..5 snowflake sprite set.
    if (eff >= 0 && e.game && e.game.particles) {
      const chance = e.invisible ? 1 / 15 : 0.25;
      if (Math.random() < chance) {
        const w = e.w || (e.T && e.T.w) || 0.6, h = e.h || (e.T && e.T.h) || 1.9;
        e.game.particles.spawn('freezing', e.pos[0] + (Math.random() - 0.5) * w, e.pos[1] + Math.random() * h, e.pos[2] + (Math.random() - 0.5) * w, 1, 1, 1, {});
      }
    }
  }
  window.__frzState = { inPowderSnowNow, canFreeze, freezeTick, TICKS_TO_FREEZE };
  // vanilla LivingEntityRenderer.isShaking: fully frozen bodies shiver by 0.4*pi degrees
  window.__frzShakeYaw = function (e, a) {
    const t = (e && (e._ticksFrozen || e.frozenT)) || 0;
    if (t < TICKS_TO_FREEZE) return 0;
    return Math.cos(Math.floor(((e && e.age) || 0) + (a || 0)) * 3.25) * Math.PI * 0.4 * Math.PI / 180;
  };

  // ---- Zombie freezing conversion (26.4.1 Zombie.freezingTracker: 140 ticks in powder snow, then 300 ticks) ----------
  // Zombie -> Frostbite; Husk / Drowned -> Zombie (vanilla convertsToWhenFreezing overrides); ZombieVillager & ZombifiedPiglin never.
  const FREEZE_CONVERT = { zombie: 'frostbite', husk: 'zombie', drowned: 'zombie' };
  function convertMob(g, e, to) {
    if (!g || !e || e.dead || typeof createMob !== 'function') return false;
    const nb = createMob(g, to, e.pos[0], e.pos[1], e.pos[2]);
    if (!nb) return false;
    nb.yaw = e.yaw; nb.face = e.face; if (e.bodyYaw !== undefined) nb.bodyYaw = e.bodyYaw;
    if (Array.isArray(e.armorItems) && Array.isArray(nb.armorItems)) nb.armorItems = e.armorItems.slice();
    if (e.hand !== undefined) nb.hand = e.hand;
    if (e.persistent) nb.persistent = e.persistent;
    if (typeof g.addEntity === 'function') g.addEntity(nb); else g.entities.push(nb);
    e.dead = true;
    try {
      if (to === 'frostbite') Sound.ev('entity.snowball.break', e.pos, 0.8, 0.6);
      else if (e.type === 'husk') Sound.ev('entity.husk.converted_to_zombie', e.pos, 1, 1);
      else Sound.ev('entity.zombie.converted_to_drowned', e.pos, 1, 1);
    } catch (_) {}
    return true;
  }
  function frzConvertTick(e) {
    const to = FREEZE_CONVERT[String(e.type || '')]; if (!to || !BID || BID.powder_snow === undefined) return;
    const g = e.game, w = g && g.world; if (!w) return;
    const x = Math.floor(e.pos[0]), z = Math.floor(e.pos[2]);
    const inSnow = w.getBlock(x, Math.floor(e.pos[1] + 0.1), z) === BID.powder_snow || w.getBlock(x, Math.floor(e.pos[1] + (e.h || 1.9) * 0.8), z) === BID.powder_snow;
    const afflicted = inSnow && !leatherWorn(e);
    if (afflicted) {
      if (e._fbConv === undefined) e._fbConv = -1;
      if (e._fbAff === undefined) e._fbAff = 0;
      if (e._fbConv >= 0) {
        if (--e._fbConv < 0) convertMob(g, e, to);
      } else {
        e._fbAff++;
        if (e._fbAff >= 140) e._fbConv = 300;
      }
    } else { e._fbAff = -1; e._fbConv = -1; }
  }

  // ---- Brittle ice: CrackingIceBlock / BrittleIceBlock mechanics (age 0..3, stepOn, 24 tick cooldown, 6-neighbour) ----
  const brittleSched = (g) => g._brittleSched || (g._brittleSched = new Map());
  const bkey = (x, y, z) => x + ',' + y + ',' + z;
  function brittleParticles(g, x, y, z, n) {
    if (!g.particles) return;
    for (let i = 0; i < n; i++) g.particles.spawn('block', x + 0.15 + Math.random() * 0.7, y + 0.1 + Math.random() * 0.4, z + 0.15 + Math.random() * 0.7,
      (Math.random() - 0.5) * 0.25, Math.random() * 0.2, (Math.random() - 0.5) * 0.25, { id: BID.brittle_ice, meta: 0 });
  }
  function brittleMelt(g, x, y, z) {
    const w = g.world;
    if (!w || w.getBlock(x, y, z) !== BID.brittle_ice) return true;
    const age = w.getMeta(x, y, z) & 3, pos = [x + 0.5, y + 0.5, z + 0.5];
    if (age < 3) {
      w.setMeta(x, y, z, age + 1);
      if (g.flushMesh) g.flushMesh();
      if (!Sound.ev('block.brittle_ice.crack', pos, 0.8, 0.9 + Math.random() * 0.2)) Sound.ev('block.glass.hit', pos, 0.8, 0.85 + Math.random() * 0.2);
      if (age === 0) brittleParticles(g, x, y, z, 7);
      return false;
    }
    w.setBlock(x, y, z, 0, 0, 1);
    if (g.flushMesh) g.flushMesh();
    if (!Sound.ev('block.brittle_ice.break', pos, 1, 0.55)) Sound.ev('block.glass.break', pos, 1, 0.55);
    brittleParticles(g, x, y, z, 16);
    return true;
  }
  function brittlePropagate(g, x, y, z) {
    const w = g.world, now = g.tickCount || 0, sch = brittleSched(g);
    const NB = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    for (const [dx, dy, dz] of NB) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      if (w.getBlock(nx, ny, nz) !== BID.brittle_ice) continue;
      const gone = brittleMelt(g, nx, ny, nz);
      if (!gone) sch.set(bkey(nx, ny, nz), now + 24);
    }
  }
  function brittleStep(e) {
    const g = e && e.game, w = g && g.world;
    if (!g || !w || BID.brittle_ice === undefined || e.dead || !e.onGround || e.inWater) return;
    if (NO_BRITTLE_CRACK.has(String(e.type || ''))) return;
    // vanilla: only players crack brittle ice unless the mob_griefing game rule is on
    if (!(e instanceof Player) && typeof g.rule === 'function' && !g.rule('mob_griefing')) return;
    const x = Math.floor(e.pos[0]), z = Math.floor(e.pos[2]), y = Math.floor(e.pos[1] - 0.08);
    if (y < 0 || w.getBlock(x, y, z) !== BID.brittle_ice) return;
    const sch = brittleSched(g), k = bkey(x, y, z), now = g.tickCount || 0;
    if (sch.size) for (const [kk, due] of sch) { if (due <= now) sch.delete(kk); }
    const due = sch.get(k);
    if (due && due > now) return;
    const gone = brittleMelt(g, x, y, z);
    if (gone) brittlePropagate(g, x, y, z);
    sch.set(k, now + 24);
  }

  if (typeof Player !== 'undefined' && Player.prototype.tick && !Player.prototype.tick.__frz264) {
    const pt = Player.prototype.tick;
    Player.prototype.tick = function (input) {
      pt.call(this, input);
      try { freezeTick(this); brittleStep(this); } catch (e) { if (!this.__frzWarn) { this.__frzWarn = true; console.warn('26.4 freeze tick', e); } }
    };
    Player.prototype.tick.__frz264 = true;
  }
  // Every mob (cow, zombie, ... subclasses override VMob.tick) goes through Game.tickEntity, so hook there instead
  // of VMob.prototype.tick — otherwise a subclass with its own tick() would never freeze or crack brittle ice.
  if (typeof Game !== 'undefined' && Game.prototype.tickEntity && !Game.prototype.tickEntity.__frz264) {
    const te = Game.prototype.tickEntity;
    Game.prototype.tickEntity = function (e) {
      te.call(this, e);
      if (e && !e.dead && e !== this.player && typeof Living !== 'undefined' && e instanceof Living) {
        try { freezeTick(e); frzConvertTick(e); brittleStep(e); } catch (err) {}
      }
    };
    Game.prototype.tickEntity.__frz264 = true;
  }

  // ---- Frostbite: hp 24, speed 0.21, xp 5; 25% holds an ice ball; throws it up to 16 blocks; melee freezes 3s ------
  if (typeof ZombieKind === 'function' && typeof defVMob === 'function' && !MOB_TYPES.frostbite) {
    class FrostbiteKind extends ZombieKind {
      constructor(g, type, x, y, z) {
        super(g, type, x, y, z);
        this.hand = null;
        if (Math.random() > 0.75 && ITEM_KEY.ice_ball !== undefined) this.hand = makeStack('ice_ball', 1);
      }
      wantsPlayer() { return this.game.difficulty > 0 && (!this.game.isDay() || this.game.player.inWater); }
      hasIceBall() { return !!(this.hand && ITEMS[this.hand.id] && ITEMS[this.hand.id].key === 'ice_ball'); }
      ranged(c, t, d) {
        if (!this.hasIceBall()) return this.chase(c, t, d);
        c.look = t; c.face = Math.atan2(-(t.pos[0] - this.pos[0]), -(t.pos[2] - this.pos[2]));
        if (d > 12) { c.goal = [t.pos[0], t.pos[1], t.pos[2]]; c.mod = 1.0; }
        if (this.attackCd > 0 || !this.canSee(t) || d > 16) return;
        const df = this.game.difficulty; let mn = 20, mx = 40;
        if (df <= 1) { mn = 60; mx = 60; } else if (df === 3) { mn = 15; mx = 30; }
        this.attackCd = mn + Math.floor(Math.random() * (mx - mn + 1));
        const [vx, vy, vz, l] = lookVec(this, t), sp = 1.5;
        const ball = new Thrown(this.game, this.pos[0], this.pos[1] + this.h * 0.85, this.pos[2], [vx * sp, vy * sp + l * 0.01, vz * sp], this, 'ice_ball');
        ball.noPickup = true; this.game.entities.push(ball);
        if (!Sound.ev('entity.ice_ball.throw', this.pos, 0.9, 0.95)) Sound.ev('entity.snowball.throw', this.pos, 0.9, 0.95);
        this.swingT = 6;
      }
      melee(t) {
        super.melee(t);
        this.attackCd = 30; // MELEE_ATTACK_TICKS
        if (t && t.addEffect) t.addEffect('freezing', 0, 60); // FREEZING_TICKS_ON_MELEE
      }
      tick() {
        super.tick();
        if (!this.dead && this.game && this.game.addEntity) {
          // vanilla Zombie.drowningTracker (Frostbite overrides convertsToWhenDrowning -> ZOMBIE): 600 ticks wet, then 300 ticks
          if (this.inWater) {
            if (this._fbWetT === undefined) this._fbWetT = 0;
            if (this._fbWetConv === undefined) this._fbWetConv = -1;
            if (this._fbWetConv >= 0) { if (--this._fbWetConv < 0) { convertMob(this.game, this, 'zombie'); return; } }
            else if (++this._fbWetT >= 600) this._fbWetConv = 300;
          } else { this._fbWetT = -1; this._fbWetConv = -1; }
        }
      }
    }
    defVMob('frostbite', {
      cls: FrostbiteKind, zombieArms: true, burns: true, xp: 5, shadowR: 0.4,
      tex2: 'entity/zombie/frostbite', outer: 'entity/zombie/frostbite_outer_layer',
      T: { cn: '霜咬', hostile: true, attack: 3, hp: 24, speed: 0.21, w: 0.6, h: 1.95, eye: 1.74, cat: 'monster' },
    });
  }

  // ---- Ice Ball: throwable, 1.3 x speed damage on hit, no AoE freeze; knocks icicles / pots / chorus flowers off --
  if (typeof Thrown === 'function' && ITEM_KEY && ITEM_KEY.ice_ball !== undefined) {
    const burst = Thrown.prototype.burst;
    Thrown.prototype.burst = function () {
      if (this.kind !== 'ice_ball') return burst.call(this);
      if (this.burst_) return; this.burst_ = true; this.dead = true;
      const g = this.game, [x, y, z] = this.pos, v = this.vel || [0, 0, 0];
      const sp = Math.hypot(v[0], v[1], v[2]), dmg = Math.ceil(Math.max(0, sp * 1.3));
      let best = null, bd = 1.6;
      for (const e of [g.player, ...g.entities]) {
        if (!e || e.dead || e.deathTime > 0 || e === this.shooter || (!(e instanceof Living) && !e.hittable)) continue;
        const dd = Math.hypot(e.pos[0] - x, e.pos[1] + (e.h || 1) * 0.5 - y, e.pos[2] - z);
        if (dd < bd) { bd = dd; best = e; }
      }
      if (best && dmg > 0 && typeof best.hurt === 'function') {
        const km = best instanceof Living ? 0.15 : 0;
        best.hurt(dmg, { type: 'ice_ball', attacker: this.shooter, player: this.fromPlayer, knockFrom: [x - v[0], 0, z - v[2]], knock: km });
      }
      if (!Sound.ev('entity.ice_ball.break', this.pos, 0.9, 0.95)) Sound.ev('entity.snowball.break', this.pos, 0.9, 0.95);
      for (let i = 0; i < 10; i++) g.particles.spawn('effect', x, y, z, (Math.random() - 0.5) * 0.35, (Math.random() - 0.3) * 0.3, (Math.random() - 0.5) * 0.35, { col: [170, 220, 255] });
      // (fragile decorations are broken by Arrow.projectileBreak on a direct hit, like vanilla onProjectileHit;
      // an ice ball no longer knocks them off from a nearby miss, and never breaks an icicle - only a fast trident does)
    };
    const useEq = Game.prototype.useEquipment;
    Game.prototype.useEquipment = function (held, def) {
      if (held && def && def.key === 'ice_ball') {
        const p = this.player, d = this.lookDir();
        const a = new Thrown(this, p.pos[0], p.pos[1] + p.eye() - 0.1, p.pos[2], d.map((v) => v * 1.5), p, 'ice_ball');
        this.entities.push(a);
        if (!Sound.ev('entity.ice_ball.throw', p.pos, 0.5, 0.95)) Sound.ev('entity.snowball.throw', p.pos, 0.5, 0.7);
        if (this.mode !== 'creative') { held.count--; if (!held.count) p.inv.slots[p.inv.sel] = null; }
        p.swing();
        return true;
      }
      return useEq.call(this, held, def);
    };
  }

  // ---- Advancement: Kill a Frostbite using an Ice Ball ("What Goes Around Comes Around") ------------------------
  try {
    if (typeof ADVANCEMENTS === 'object' && ADVANCEMENTS && !ADVANCEMENTS['adventure/what_goes_around_comes_around']) {
      ADVANCEMENTS['adventure/what_goes_around_comes_around'] = { cat: 'adventure', title: '因果报应', desc: '用冰球击杀一只霜咬', icon: 'ice_ball', frame: 'task', parent: 'adventure/kill_a_mob', hidden: false };
    }
    if (typeof Game !== 'undefined' && Game.prototype.onMobKilled && !Game.prototype.onMobKilled.__ice264) {
      const omk = Game.prototype.onMobKilled;
      Game.prototype.onMobKilled = function (m, src) {
        omk.call(this, m, src);
        try {
          if (m && m.type === 'frostbite' && src && src.type === 'ice_ball' && (src.player || src.attacker === this.player)) this.grant('adventure/what_goes_around_comes_around');
        } catch (e) {}
      };
      Game.prototype.onMobKilled.__ice264 = true;
    }
  } catch (e) { console.warn('26.4 advancement', e); }

  // ---- Strays in the frozen oceans, peaks, rivers and slopes (26.4 changed their spawning grounds) ---------------
  try {
    const D = self.WG_DATA;
    const add = (name, e) => {
      const b = D && D.biome && D.biome[name]; if (!b) return;
      b.spawners = b.spawners || {};
      const list = b.spawners.monster = b.spawners.monster || [];
      if (!list.some((s) => String(s.type).includes('stray'))) list.push(e);
    };
    const entry = { type: 'minecraft:stray', weight: 80, minCount: 1, maxCount: 2 };
    ['frozen_ocean', 'deep_frozen_ocean', 'frozen_peaks', 'frozen_river', 'jagged_peaks', 'snowy_slopes'].forEach((n) => add(n, Object.assign({}, entry)));
  } catch (e) { console.warn('26.4 stray spawns', e); }

  // ---- Icicle: vanilla SpeleothemBlock / IcicleBlock random tick, falling stalactite, drip snow, ice crystal chime --
  // Sourced from the 26.4.1 jar: IcicleBlock.randomTick, SpeleothemBlock.growStalactiteOrStalagmiteIfPossible/
  // spawnFallingStalactite, AmbientIceCrystalBlockSoundsPlayer, IceCrystalBlock.animateTick.
  let FallingIcicleClass = null;
  try {
    FallingIcicleClass = class FallingIcicle extends FallingBlock {
      constructor(g, x, y, z, id, meta) {
        super(g, x, y, z, id, meta);
        // thickness bits 0-1 (0 tip, 1 frustum, 2 middle, 3 base), bit 2 tip_merge, bit 3 up, bit 4 attached
        this.tip = (meta & 4) !== 0 || (meta & 3) === 0;
        this.startY = y; this.dmgPer = 6; this.hitSet = new Set();
      }
      tick() {
        this.savePrev(); this.age++;
        this.vel[1] = (this.vel[1] - 0.04) * 0.98;
        this.move(0, this.vel[1], 0);
        // Vanilla FallingBlockEntity hurtEntities: a falling tip hurts what it passes through, damage growing with
        // distance fallen (1.0 x size per block, capped at 40)
        if (this.tip && this.vel[1] < 0) {
          const x0 = this.pos[0] - 0.45, x1 = this.pos[0] + 0.45, z0 = this.pos[2] - 0.45, z1 = this.pos[2] + 0.45;
          const y0 = this.pos[1], y1 = this.pos[1] + 0.95;
          const hit = (e) => {
            if (!e || e === this || e.dead || e.deathTime > 0 || !e.hurt || this.hitSet.has(e) || e.noFallHurt) return;
            let b = null; try { b = e.box(); } catch (err) { } if (!b) return;
            if (b[3] <= x0 || b[0] >= x1 || b[4] <= y0 || b[1] >= y1 || b[5] <= z0 || b[2] >= z1) return;
            this.hitSet.add(e);
            const dmg = Math.min(40, Math.max(1, Math.floor((Math.max(1 + this.startY - this.pos[1], 5)) * this.dmgPer)));
            e.hurt(dmg, { type: 'falling_stalactite', player: true, knockFrom: [this.pos[0], this.pos[1] + 1, this.pos[2]] });
          };
          hit(this.game.player);
          for (const e of this.game.entities) hit(e);
        }
        if (this.onGround || this.age > 600) {
          this.dead = true;
          const x = Math.floor(this.pos[0]), z = Math.floor(this.pos[2]);
          let y = Math.floor(this.pos[1] + 0.5);
          const free = (yy) => { const c = this.world.getBlock(x, yy, z); return c === 0 || REPLACEABLE[c]; };
          for (let k = 0; k < 8 && this.onGround && !free(y) && SOLIDCUBE[this.world.getBlock(x, y, z)]; k++) y++;
          if (free(y)) {
            this.world.setBlock(x, y, z, this.blockId, this.meta);
            if (this.tip) { if (!Sound.ev('block.icicle.land', [x + 0.5, y + 0.5, z + 0.5], 0.8, 1)) Sound.ev('block.glass.break', [x + 0.5, y + 0.5, z + 0.5], 0.7, 0.8); }
          } else this.game.dropItem(this.pos[0], this.pos[1], this.pos[2], makeStack(this.blockId, 1));
        }
      }
    };
  } catch (e) { console.warn('26.4 falling icicle', e); }

  try {
    if (typeof BLOCK_RANDOM_TICK !== 'undefined' && BID.icicle !== undefined) {
      // IcicleBlock.randomTick: startPos = a hanging column's top (no icicle above) or a floor spike's bottom
      // (no icicle below). Only non-start pieces can melt. A melting stalagmite, or a tip/tip_merge with a block
      // (not air) under it, breaks and drops; every other melting piece sends the whole stalactite down as falling
      // blocks. A melting piece above magma never grows (wouldMelt also blocks canGrow).
      const spawnFalling = (g, x, y, z, id, meta) => {
        if (!FallingIcicleClass) { if (g.breakBlock) g.breakBlock(x, y, z, true, false); return; }
        const w = g.world, col = [];
        let yy = y, mm = meta, guard = 0;
        while (guard++ < 24 && w.getBlock(x, yy, z) === id && !(mm & 8)) {
          col.push([yy, mm]);
          if ((mm & 4) || (mm & 3) === 0) break;     // a tip or tip_merge ends the hanging column
          yy--; mm = w.getMeta(x, yy, z);
        }
        if (!col.length) return;
        const topY = y, ents = [];
        for (const [cy, cm] of col) {
          w.setBlock(x, cy, z, 0, 0);
          const en = new FallingIcicleClass(g, x, cy, z, id, cm);
          if (en.tip) en.dmgPer = Math.max(1 + topY - cy, 6);
          ents.push(en);
        }
        for (const en of ents) g.entities.push(en);
        if (g.flushMesh) g.flushMesh();
      };
      BLOCK_RANDOM_TICK.icicle = (g, x, y, z, id, meta) => {
        const w = g && g.world; if (!w || BID.icicle === undefined) return;
        const isUp = !!(meta & 8);
        const above = w.getBlock(x, y + 1, z), below = w.getBlock(x, y - 1, z);
        // isStalactiteStartPos / isStalagmiteStartPos: no icicle of this block above/below (direction ignored)
        const isStart = isUp ? (below !== id) : (above !== id);
        const light = typeof w.blockLightAt === 'function' ? w.blockLightAt(x, y, z) : 0;
        const b1 = w.getBlock(x, y - 1, z), b2 = w.getBlock(x, y - 2, z);
        // wouldMelt: WATER_EVAPORATES (dry biomes), block light > 4, or magma_block in the two blocks below
        const wouldMelt = light > 4 || (typeof g.dryAt === 'function' && g.dryAt(x, z)) || b1 === BID.magma_block || b2 === BID.magma_block;
        if (!isStart && wouldMelt) {
          const tipLike = (meta & 4) !== 0 || (meta & 3) === 0;
          if (isUp || (tipLike && below !== 0)) {
            if (g.breakBlock) g.breakBlock(x, y, z, true, false); else w.setBlock(x, y, z, 0, 0);
          } else spawnFalling(g, x, y, z, id, meta);
          return;
        }
        // SpeleothemBlock.randomTick: only the top of a hanging column grows (floor spikes never do), 0.011377778
        if (isUp || !isStart || Math.random() >= 0.011377778) return;
        // IcicleBlock.canGrow: packed ice above, not wouldMelt, and the state at the start is a stalactite
        if (wouldMelt || above !== BID.packed_ice) return;
        // findTip(..., max 4, includeMergedTip = false): the column must end in a plain TIP within 4 blocks
        let ty = y, tm = meta, tip = (tm & 4) === 0 && (tm & 3) === 0;
        for (let i = 1; i < 4 && !tip; i++) {
          const ny = y - i, nid = w.getBlock(x, ny, z);
          if (nid !== id) break;                      // pathPredicate
          const nm = w.getMeta(x, ny, z);
          if (nm & 8) break;                          // another direction ends the path
          ty = ny; tm = nm; tip = (tm & 4) === 0 && (tm & 3) === 0;
        }
        if (!tip) return;
        // isFreeHangingStalactite + canTipGrow: the cell below the tip must be air (no fluid, no block)
        if (w.getBlock(x, ty - 1, z) !== 0) return;
        w.setBlock(x, ty, z, id, (tm & ~7) | 1, 1);    // old tip becomes a frustum
        w.setBlock(x, ty - 1, z, id, 0, 1);            // new hanging tip (tip, down, not merged, not attached)
        if (g.flushMesh) g.flushMesh();
      };
    }
  } catch (e) { console.warn('26.4 icicle ticks', e); }

  // ---- IceBlock.playerDestroy: breaking ice without Silk Touch over water turns it into water ----
  try {
    if (typeof Game !== 'undefined' && Game.prototype.breakBlock && !Game.prototype.breakBlock.__ice264) {
      const baseBreak = Game.prototype.breakBlock;
      Game.prototype.breakBlock = function (x, y, z, natural, silent, chainCall) {
        const w = this.world, id = w && w.getBlock(x, y, z);
        const held = natural ? null : (this.player && this.player.inv && this.player.inv.held);
        const silk = !!held && typeof enchLevel === 'function' && enchLevel(held, 'silk_touch') > 0;
        const below = w && y > 0 ? w.getBlock(x, y - 1, z) : 0;
        const r = baseBreak.apply(this, arguments);
        try {
          // IceBlock.playerDestroy (26.4.1): only in survival-like play (creative returns before playerDestroy),
          //  Silk Touch (#prevents_ice_melting) skips the melt, dry biomes (water_evaporates) leave air,
          //  and the block below must be in #ice_melts_when_destroyed_above (#blocks_motion) or a liquid.
          if (!natural && this.mode !== 'creative' && BID.ice !== undefined && id === BID.ice && !silk && w.getBlock(x, y, z) === 0 && !(typeof this.dryAt === 'function' && this.dryAt(x, z))) {
            // #ice_melts_when_destroyed_above is #blocks_motion (nearly every pushable solid block) plus liquids
            const under = below !== 0 && ((BLOCKS[below] && BLOCKS[below].solid) || (typeof IS_FLUID !== 'undefined' && IS_FLUID[below]));
            if (under) { w.setBlock(x, y, z, typeof WATER !== 'undefined' ? WATER : 9, 0, 1); if (this.flushMesh) this.flushMesh(); }
          }
        } catch (e) { }
        return r;
      };
      Game.prototype.breakBlock.__ice264 = true;
    }
  } catch (e) { console.warn('26.4 ice break', e); }

  // ---- IceBlock.randomTick (26.4.1): ice / brittle ice melt under strong block light (> 11 - light dampening) ----
  // Ice becomes water (air in dry biomes); BrittleIceBlock.melt destroys it with no drop. Sound/particles as break.
  try {
    if (typeof BLOCK_RANDOM_TICK !== 'undefined') {
      if (BID.ice !== undefined) BLOCK_RANDOM_TICK.ice = (g, x, y, z, id) => {
        const w = g && g.world; if (!w) return;
        const o = (BLOCKS[id] && BLOCKS[id].opacity) || 0;
        if ((w.blockLightAt ? w.blockLightAt(x, y, z) : 0) <= 11 - o) return;
        const dry = typeof g.dryAt === 'function' && g.dryAt(x, z);
        w.setBlock(x, y, z, dry ? 0 : (typeof WATER !== 'undefined' ? WATER : 9), 0, 1);
        if (g.flushMesh) g.flushMesh();
      };
      if (BID.brittle_ice !== undefined) BLOCK_RANDOM_TICK.brittle_ice = (g, x, y, z, id) => {
        const w = g && g.world; if (!w || w.getBlock(x, y, z) !== id) return;
        const o = (BLOCKS[id] && BLOCKS[id].opacity) || 0;
        if ((w.blockLightAt ? w.blockLightAt(x, y, z) : 0) <= 11 - o) return;
        const pos = [x + 0.5, y + 0.5, z + 0.5];
        w.setBlock(x, y, z, 0, 0, 1);
        if (g.flushMesh) g.flushMesh();
        if (g.particles) for (let i = 0; i < 16; i++) g.particles.spawn('block', x + 0.15 + Math.random() * 0.7, y + 0.1 + Math.random() * 0.4, z + 0.15 + Math.random() * 0.7, (Math.random() - 0.5) * 0.25, Math.random() * 0.2, (Math.random() - 0.5) * 0.25, { id, meta: 0 });
        if (!Sound.ev('block.brittle_ice.break', pos, 1, 0.55)) Sound.ev('block.glass.break', pos, 1, 0.55);
      };
    }
  } catch (e) { console.warn('26.4 ice melt ticks', e); }

  // ---- SpeleothemBlock.fallOnDamage: landing on an upward TIP (icicle / pointed dripstone) hurts 2x ----
  // Vanilla: causeFallDamage(fallDistance + 2.5, 2.0f, stalagmite) — replaces the normal 1x fall damage
  try {
    if (typeof Living !== 'undefined' && Living.prototype.onLand && !Living.prototype.onLand.__ice264) {
      const baseOnLand = Living.prototype.onLand;
      Living.prototype.onLand = function (d) {
        try {
          const w = this.world;
          if (w && BID && BID.icicle !== undefined) {
            const x = Math.floor(this.pos[0]), z = Math.floor(this.pos[2]), y = Math.floor(this.pos[1] - 0.2), id = w.getBlock(x, y, z);
            const b = BLOCKS[id];
            if (b && (id === BID.icicle || b.key === 'pointed_dripstone')) {
              const m = w.getMeta(x, y, z);
              if (Features.propOf(id, m, 'vertical_direction') === 'up' && Features.propOf(id, m, 'thickness') === 'tip') {
                const jb = this.effects ? this.effectAmp('jump_boost') + 1 : 0;
                const n = Math.ceil(d + 2.5 - 3 - jb);
                if (n > 0) this.hurt(n * 2, { type: 'stalagmite' });
                if (d > 1.5) {
                  Sound.ev((this === this.game.player ? 'entity.player.' : 'entity.generic.') + (n > 4 ? 'big_fall' : 'small_fall'), this.pos, 1, 1);
                  Sound.block('fall', b.sound, this.pos);
                }
                return;
              }
            }
          }
        } catch (e) { }
        return baseOnLand.call(this, d);
      };
      Living.prototype.onLand.__ice264 = true;
    }
  } catch (e) { console.warn('26.4 speleothem fall damage', e); }

  // Client-side block animation (vanilla IceCrystalBlock.animateTick + IcicleBlock.animateTick): once a second look
  // for ice crystals on packed ice and free-hanging icicle tips near the player; every tick each crystal has a 1/250
  // chance to play its ambient chime and each tip a 2% chance to drip a snow-dust particle.
  try {
    if (typeof Game !== 'undefined' && Game.prototype.ambientParticles) {
      const baseAmbient = Game.prototype.ambientParticles;
      Game.prototype.ambientParticles = function (...a) {
        const r = baseAmbient.apply(this, a);
        try {
          const p = this.player, w = this.world;
          if (!p || !w || BID.ice_crystal === undefined || BID.icicle === undefined) return r;
          const t = this.tickCount | 0, st = this.__deepFreezeFx || (this.__deepFreezeFx = { t: -999, crystals: [], icicles: [], ices: [] });
          if (t - st.t >= 20) {
            st.t = t; st.crystals.length = 0; st.icicles.length = 0; st.ices.length = 0;
            const px = Math.floor(p.pos[0]), py = Math.floor(p.pos[1]), pz = Math.floor(p.pos[2]);
            for (let x = px - 12; x <= px + 12; x++) for (let z = pz - 12; z <= pz + 12; z++) for (let y = py - 8; y <= py + 8; y++) {
              const id = w.getBlock(x, y, z);
              if (id === BID.ice_crystal) {
                if (w.getBlock(x, y - 1, z) === BID.packed_ice && st.crystals.length < 64) st.crystals.push([x, y, z]);
              } else if (id === BID.ice) {
                if (st.ices.length < 48 && w.getBlock(x, y - 1, z) === (typeof WATER !== 'undefined' ? WATER : 9) && w.getBlock(x, y + 1, z) === 0) {
                  // AmbientIceBlockSoundsPlayer: all blocks along the 4 horizontal rays (8 each) must be ice
                  let all = true;
                  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let d = 1; d <= 8 && all; d++) if (w.getBlock(x + dx * d, y, z + dz * d) !== BID.ice) all = false;
                  if (all) st.ices.push([x, y, z]);
                }
              } else if (id === BID.icicle) {
                const m = w.getMeta(x, y, z);
                // plain hanging tip: vertical_direction down, thickness tip (not tip_merge); attached/waterlogged ignored
                if ((m & 12) === 0 && (m & 3) === 0 && st.icicles.length < 64) st.icicles.push([x, y, z]);
              }
            }
          }
          for (const c of st.ices) {
            if (w.getBlock(c[0], c[1], c[2]) !== BID.ice) continue;
            if (Math.random() < 1 / 10000) {
              const pos = [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5];
              if (!Sound.ev('block.ice.ambient', pos, 1, 1)) Sound.ev('block.glass.place', pos, 0.7, 0.5);
            }
          }
          for (const c of st.crystals) {
            if (w.getBlock(c[0], c[1], c[2]) !== BID.ice_crystal || w.getBlock(c[0], c[1] - 1, c[2]) !== BID.packed_ice) continue;
            if (Math.random() < 1 / 250) {
              const pos = [c[0] + 0.5, c[1] + 0.5, c[2] + 0.5];
              if (!Sound.ev('block.ice_crystal.ambient', pos, 1, 1)) Sound.ev('block.amethyst_block.chime', pos, 0.8, 1.15);
            }
          }
          for (const c of st.icicles) {
            if (w.getBlock(c[0], c[1], c[2]) !== BID.icicle) continue;
            const m = w.getMeta(c[0], c[1], c[2]);
            if ((m & 12) !== 0 || (m & 3) !== 0) continue;
            if (Math.random() < 0.02) {
              const q = this.particles.spawn('block', c[0] + 0.5, c[1] + 0.25, c[2] + 0.5, 0, 0, 0, { id: BID.snow_block || 33, meta: 0 });
              if (q) { q.size = 0.055; q.life = 14 + (Math.random() * 8 | 0); }
            }
          }
        } catch (e) { if (!this.__dfxWarn) { this.__dfxWarn = 1; console.warn('26.4 deep freeze fx', e); } }
        return r;
      };
    }
  } catch (e) { console.warn('26.4 deep freeze client fx', e); }

  // these blocks are registered after js/world.js ran: rebuild the world's block tables so 26.4 slabs/stairs/walls,
  // ice crystals, icicles and brittle ice get their real opacity / light / solid-cube flags (without this every new
  // block kept the default opacity 15: ice crystals and icicles rendered pitch black and slabs blocked light like stone)
  refreshBlockTables();
})();
