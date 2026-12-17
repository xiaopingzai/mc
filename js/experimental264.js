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
  // soulshale: the dark stone of the soul sand valleys and the ancient cities (26.2 block, added here so that the
  // 26.4 chiseled variant has something to be chiseled from)
  if (!has('soulshale')) {
    defBlock(3200, 'soulshale', '灵魂页岩', { tex: 'deepslate', tintRGB: [126, 116, 132], hardness: 1.5, tool: 'pickaxe', needsTool: true, sound: 'deepslate', drops: (m, s) => [[BID.soulshale, 1]] });
    defBlock(3201, 'chiseled_soulshale', '雕纹灵魂页岩', { tex: 'deepslate', tintRGB: [104, 96, 122], hardness: 1.5, tool: 'pickaxe', needsTool: true, sound: 'deepslate', drops: (m, s) => [[BID.chiseled_soulshale, 1]] });
  }

  // ice crystals: a cluster of pale blue shards on the floor / walls of the ice caves
  if (!has('ice_crystal')) {
    defBlock(3210, 'ice_crystal', '冰晶', {
      shape: SH_CROSS, tex: 'ice', render: 'cutout', opaque: false, opacity: 1, solid: false, hardness: 0.2,
      tool: 'pickaxe', sound: 'glass', needsSupport: true, light: 3, drops: (m, s) => [[BID.ice_crystal, 1]],
      tintRGB: [186, 226, 255],
    });
  }

  // icicles: the hanging cones under the ice caves' ceilings (four thicknesses, like pointed dripstone)
  if (!has('icicle')) {
    const ICE_BOX = (m) => {
      const w = [2, 3, 5, 7][m & 3];
      return [[8 - w, 0, 8 - w, 8 + w, 16, 8 + w]];
    };
    defBlock(3211, 'icicle', '冰柱', {
      shape: SH_BOXES, boxes: ICE_BOX, tex: 'ice', render: 'translucent', opaque: false, opacity: 1,
      solid: true, collide: () => [], hardness: 0.3, tool: 'pickaxe', sound: 'glass', light: 4,
      states: [{ thickness: 'tip' }, { thickness: 'frustum' }, { thickness: 'middle' }, { thickness: 'base' }],
      drops: (m, s) => [[BID.icicle, 1]],
      tintRGB: [196, 232, 255],
    });
  }

  // brittle ice: cracks under a player's feet and falls apart (three crack stages, then gone)
  if (!has('brittle_ice')) {
    defBlock(3212, 'brittle_ice', '脆冰', {
      tex: 'ice', render: 'translucent', opaque: false, opacity: 1, hardness: 0.3, tool: 'pickaxe',
      sound: 'glass', drops: (m, s) => ((s && s.silk) ? [[BID.brittle_ice, 1]] : []), tintRGB: [188, 220, 244],
    });
  }

  // packed ice bricks (+ slab, stairs, wall, chiseled)
  if (!has('packed_ice_bricks')) {
    const PIB = { hardness: 0.8, tool: 'pickaxe', needsTool: true, sound: 'glass', tintRGB: [186, 222, 255] };
    defBlock(3220, 'packed_ice_bricks', '浮冰砖', Object.assign({ tex: 'packed_ice' }, PIB));
    defBlock(3221, 'chiseled_packed_ice', '雕纹浮冰', Object.assign({ tex: 'packed_ice', tintRGB: [160, 205, 250] }, PIB));
    defBlock(3222, 'packed_ice_brick_slab', '浮冰砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, tex: 'packed_ice', drops: slabDrop('packed_ice_brick_slab') }, PIB));
    defBlock(3223, 'packed_ice_brick_stairs', '浮冰砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true, tex: 'packed_ice' }, PIB));
    defBlock(3224, 'packed_ice_brick_wall', '浮冰砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true, tex: 'packed_ice' }, PIB));
  }

  // snow bricks (+ slab, stairs, wall): only a shovel takes them
  if (!has('snow_bricks')) {
    const SB = { hardness: 0.3, tool: 'shovel', needsTool: true, sound: 'snow' };
    defBlock(3230, 'snow_bricks', '雪砖', Object.assign({ tex: 'snow' }, SB));
    defBlock(3231, 'snow_brick_slab', '雪砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, tex: 'snow', drops: slabDrop('snow_brick_slab') }, SB));
    defBlock(3232, 'snow_brick_stairs', '雪砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true, tex: 'snow' }, SB));
    defBlock(3233, 'snow_brick_wall', '雪砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true, tex: 'snow' }, SB));
  }

  // calcite set: pillar, slab, stairs, wall + polished calcite set + polished calcite bricks set (official 26.4)
  if (!has('calcite_slab')) {
    const CA = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'calcite' };
    const PC = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'calcite', tintRGB: [242, 243, 237] };
    const PB = { hardness: 0.75, tool: 'pickaxe', needsTool: true, sound: 'stone', tex: 'calcite', tintRGB: [228, 231, 224] };
    defBlock(3240, 'calcite_slab', '方解石台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, drops: slabDrop('calcite_slab') }, CA));
    defBlock(3241, 'calcite_stairs', '方解石楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, CA));
    defBlock(3242, 'calcite_wall', '方解石墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, CA));
    defBlock(3243, 'calcite_pillar', '方解石柱', Object.assign({}, CA, { tex: { top: 'calcite', side: 'calcite' }, axis: true, texFn: logTex, tintRGB: [236, 238, 232] }));
    defBlock(3244, 'polished_calcite', '磨制方解石', Object.assign({}, PC));
    defBlock(3245, 'polished_calcite_slab', '磨制方解石台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, drops: slabDrop('polished_calcite_slab') }, PC));
    defBlock(3246, 'polished_calcite_stairs', '磨制方解石楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, PC));
    defBlock(3247, 'polished_calcite_wall', '磨制方解石墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, PC));
    defBlock(3248, 'polished_calcite_bricks', '磨制方解石砖', Object.assign({}, PB));
    defBlock(3249, 'polished_calcite_brick_slab', '磨制方解石砖台阶', Object.assign({ shape: SH_BOXES, boxes: (m) => SLAB_BOXES[m & 3], slab: true, drops: slabDrop('polished_calcite_brick_slab') }, PB));
    defBlock(3250, 'polished_calcite_brick_stairs', '磨制方解石砖楼梯', Object.assign({ shape: SH_BOXES, boxes: stairBoxes, stairs: true }, PB));
    defBlock(3251, 'polished_calcite_brick_wall', '磨制方解石砖墙', Object.assign({ shape: SH_BOXES, boxes: wallBox264, collide: wallCollide, wall: true }, PB));
  }
  // 霜冰 (Frosted Ice)：寒冰硫方怪经过水面时生成，也会被冰霜行者踩出来；不自然掉落
  if (!has('frosted_ice')) {
    defBlock(3252, 'frosted_ice', '霜冰', { tex: 'ice', tintRGB: [196, 232, 255], render: 'translucent', opaque: false, opacity: 2, hardness: 0.5, tool: 'pickaxe', sound: 'glass', drops: nothing, cullSame: true, slip: 0.98 });
  }

  // ---- items + creative tabs ------------------------------------------------------------------------------------------
  const PUSH = (key, tab, cn, extra) => { if (!ITEM_DATA.some((e) => e.key === key)) ITEM_DATA.push(Object.assign({ key, tab, cn }, extra || {})); };
  const TAB_B = 'building_blocks', TAB_N = 'natural_blocks';
  PUSH('soulshale', TAB_N, '灵魂页岩'); PUSH('chiseled_soulshale', TAB_B, '雕纹灵魂页岩');
  PUSH('ice_crystal', TAB_N, '冰晶'); PUSH('icicle', TAB_N, '冰柱'); PUSH('brittle_ice', TAB_N, '脆冰');
  ['packed_ice_bricks', 'chiseled_packed_ice', 'packed_ice_brick_slab', 'packed_ice_brick_stairs', 'packed_ice_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[BID[k]] ? ITEMS[BID[k]].cn : k));
  ['snow_bricks', 'snow_brick_slab', 'snow_brick_stairs', 'snow_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[BID[k]] ? ITEMS[BID[k]].cn : k));
  ['calcite_slab', 'calcite_stairs', 'calcite_wall', 'calcite_pillar', 'polished_calcite', 'polished_calcite_slab', 'polished_calcite_stairs', 'polished_calcite_wall', 'polished_calcite_bricks', 'polished_calcite_brick_slab', 'polished_calcite_brick_stairs', 'polished_calcite_brick_wall'].forEach((k) => PUSH(k, TAB_B, ITEMS[BID[k]] ? ITEMS[BID[k]].cn : k));
  // items that are not blocks go through defItem (it resolves the texture through the atlas and hands out an id)
  const MK = (key, cn, o) => { if (typeof defItem === 'function' && ITEM_KEY[key] === undefined) defItem(key, cn, o); PUSH(key, o.tab, cn); };
  MK('ice_ball', '冰球', { tab: 'misc', stack: 16, texKey: 'snowball' });
  MK('music_disc_flurry', '音乐唱片', { tab: 'tools', stack: 1, texKey: 'music_disc_bounce' });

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
    sh('chiseled_soulshale', 1, ['#', '#'], { '#': [K('soulshale')] });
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
      add('packed_ice', 'packed_ice_brick_slab', 2); add('packed_ice', 'packed_ice_brick_stairs', 1); add('packed_ice', 'packed_ice_brick_wall', 1);
      add('packed_ice_bricks', 'packed_ice_brick_slab', 2); add('packed_ice_bricks', 'packed_ice_brick_stairs', 1); add('packed_ice_bricks', 'packed_ice_brick_wall', 1); add('packed_ice_bricks', 'chiseled_packed_ice', 1);
      add('calcite', 'calcite_slab', 2); add('calcite', 'calcite_stairs', 1); add('calcite', 'calcite_wall', 1); add('calcite', 'calcite_pillar', 1); add('calcite', 'polished_calcite', 1);
      add('calcite', 'polished_calcite_slab', 2); add('calcite', 'polished_calcite_stairs', 1); add('calcite', 'polished_calcite_wall', 1);
      add('polished_calcite', 'polished_calcite_slab', 2); add('polished_calcite', 'polished_calcite_stairs', 1); add('polished_calcite', 'polished_calcite_wall', 1); add('polished_calcite', 'polished_calcite_bricks', 1);
      add('calcite', 'polished_calcite_bricks', 1);
      add('polished_calcite_bricks', 'polished_calcite_brick_slab', 2); add('polished_calcite_bricks', 'polished_calcite_brick_stairs', 1); add('polished_calcite_bricks', 'polished_calcite_brick_wall', 1);
      add('soulshale', 'chiseled_soulshale', 1);
    }
  } catch (e) { console.warn('26.4 stonecutter', e); }

})();

// =====================================================================================================================
// 26.4 Deep Freeze, part two: the Freezing effect, the Frostbite, thrown ice balls, jukebox playlists and the
// stray's new spawning grounds. Loaded after effects / mobs / itemuse, so everything it needs exists.
// =====================================================================================================================
(function () {
  if (typeof EFFECTS === 'undefined' || typeof EFFECT_LIST === 'undefined') return;

  // ---- 26.4 data: Flurry disc song, igloo / ancient city loot, Potion of Freezing --------------------------------
  try {
    const JD = self.ENTITY_DATA && self.ENTITY_DATA.extra && self.ENTITY_DATA.extra.jukebox_song;
    if (JD && !JD.flurry) JD.flurry = { comparator_output: 7, length_in_seconds: 154, description: { translate: 'jukebox_song.minecraft.flurry' } };
  } catch (e) {}
  try {
    const L = self.STRUCT_DATA && self.STRUCT_DATA.loot;
    const addLoot = (key, item, weight, emptyWeight, count) => {
      const t = L && L[key]; if (!t || t._f264) return;
      t.pools.push({ rolls: 1, entries: [
        { type: 'minecraft:item', name: item, weight: weight, ...(count > 1 ? { functions: [{ function: 'minecraft:set_count', count: count }] } : {}) },
        ...(emptyWeight ? [{ type: 'minecraft:empty', weight: emptyWeight }] : []),
      ] });
    };
    addLoot('chests/igloo_chest', 'minecraft:music_disc_flurry', 3, 7, 1);
    addLoot('chests/ancient_city', 'minecraft:chiseled_soulshale', 23, 77, 1);
    addLoot('chests/ancient_city_ice_box', 'minecraft:chiseled_soulshale', 23, 77, 1);
    if (L) ['chests/igloo_chest', 'chests/ancient_city', 'chests/ancient_city_ice_box'].forEach((k) => { if (L[k]) L[k]._f264 = true; });
  } catch (e) { console.warn('26.4 loot', e); }
  try {
    if (typeof POTIONS !== 'undefined' && !POTIONS.freezing) POTIONS.freezing = [['freezing', 900, 0]];
    if (typeof BREW_MIXES !== 'undefined' && typeof BREW_INGREDIENTS !== 'undefined' && !BREW_MIXES.some((m) => m[2] === 'freezing')) {
      BREW_MIXES.push(['awkward', 'ice_ball', 'freezing']); BREW_INGREDIENTS.add('ice_ball');
    }
  } catch (e) { console.warn('26.4 potion', e); }

  // ---- Freezing: a new bad effect, slower feet and a little damage while it lasts --------------------------------
  if (!EFFECTS.freezing) {
    EFFECT_LIST.push(['freezing', '冰冻', -1, 0x9BD8FF]);
    EFFECTS.freezing = { key: 'freezing', id: EFFECT_LIST.length - 1, cn: '冰冻', kind: -1, color: 0x9BD8FF, freeze: true };
  }
  if (typeof effectSpeedFactor === 'function' && !effectSpeedFactor.__frz) {
    const base = effectSpeedFactor;
    effectSpeedFactor = function (p) {
      const f = base(p);
      if (!p || !p.effectAmp) return f;
      const a = p.effectAmp('freezing');
      return a < 0 ? f : f * Math.max(0.2, 1 - 0.2 * (a + 1));
    };
    effectSpeedFactor.__frz = true;
  }

  // ---- per-tick: freezing damage, and brittle ice cracking under the player's feet ------------------------------
  function leatherWorn(e) {
    const sl = e && e.inv && e.inv.slots; if (!sl) return false;
    for (let i = 36; i < 40; i++) {
      const it = sl[i], d = it && ITEMS && ITEMS[it.id];
      if (d && d.armor && (d.armor.mat === 'leather' || String(d.key || '').indexOf('leather_') === 0)) return true;
    }
    return false;
  }
  function freezeImmuneMob(e) {
    const k = String(e && (e.type || e.key || '')).toLowerCase();
    return /zombie|drowned|husk|frostbite|stray/.test(k);
  }
  function freezeAndBrittle(p) {
    const g = p.game; if (!g) return;
    if (p.effectAmp && p.effectAmp('freezing') >= 0 && !p.dead) {
      p._frzT = (p._frzT || 0) + 1;
      if (p._frzT % 40 === 0) {
        if (p === g.player) {
          // 玩家：着火或穿戴任意皮革盔甲时免疫冰冻伤害（效果仍保留）
          if (!(p.fire > 0 || leatherWorn(p)) && typeof p.damage === 'function') p.damage(1, { freeze: true });
        } else if (!freezeImmuneMob(p)) {
          if (typeof p.hurt === 'function') p.hurt(1, { type: 'freeze', freeze: true });
          else if (typeof p.damage === 'function') p.damage(1, { freeze: true });
        }
      }
    } else p._frzT = 0;
    const w = g.world; if (!w || BID.brittle_ice === undefined) return;
    if (!p.onGround || p.dead || p.inWater) { g._brk = null; return; }
    const minY = w.minY || 0;
    const x = Math.floor(p.pos[0]), z = Math.floor(p.pos[2]), iy = Math.floor(p.pos[1] - 0.08);
    if (iy < 0) return;
    if (w.getBlock(x, iy, z) !== BID.brittle_ice) { g._brk = null; return; }
    const k = x + ',' + iy + ',' + z;
    if (!g._brk || g._brk.k !== k) g._brk = { k, t: 0 };
    g._brk.t++;
    const t = g._brk.t;
    if (t === 14) { if (w.setMeta) w.setMeta(x, iy, z, 1); Sound.ev('block.glass.hit', p.pos, 0.6, 0.6); }
    else if (t === 30) {
      w.setBlock(x, iy, z, 0); g._brk = null;
      if (g.flushMesh) g.flushMesh();
      Sound.ev('block.glass.break', p.pos, 1, 0.55);
      for (let i = 0; i < 10; i++) g.particles.spawn('block', x + 0.5, iy + minY + 0.2, z + 0.5, (Math.random() - 0.5) * 0.3, Math.random() * 0.25, (Math.random() - 0.5) * 0.3, { id: BID.brittle_ice });
    }
  }
  if (typeof Player !== 'undefined' && Player.prototype.tick && !Player.prototype.tick.__frz264) {
    const pt = Player.prototype.tick;
    Player.prototype.tick = function (input) {
      pt.call(this, input);
      try { freezeAndBrittle(this); } catch (e) { if (!this.__frzWarn) { this.__frzWarn = true; console.warn('26.4 freeze tick', e); } }
    };
    Player.prototype.tick.__frz264 = true;
  }

  // 生物同样受冰冻伤害：每 40 tick 掉 1 点，僵尸/溺尸/尸壳/霜咬免疫
  if (typeof VMob !== 'undefined' && VMob.prototype.tick && !VMob.prototype.tick.__frz264) {
    const mt = VMob.prototype.tick;
    VMob.prototype.tick = function (...args) {
      mt.apply(this, args);
      try {
        if (this.dead || !this.effectAmp || this.effectAmp('freezing') < 0) { this._frzT = 0; return; }
        if (freezeImmuneMob(this)) { this._frzT = 0; return; }
        this._frzT = (this._frzT || 0) + 1;
        if (this._frzT % 40 === 0 && typeof this.hurt === 'function') this.hurt(1, { type: 'freeze', freeze: true });
      } catch (e) {}
    };
    VMob.prototype.tick.__frz264 = true;
  }

  // ---- Frostbite: the zombie that froze solid ------------------------------------------------------------------
  if (typeof ZombieKind === 'function' && typeof defVMob === 'function' && !MOB_TYPES.frostbite) {
    class FrostbiteKind extends ZombieKind {
      wantsPlayer() { return this.game.difficulty > 0 && (!this.game.isDay() || this.game.player.inWater); }
      melee(t) {
        super.melee(t);
        if (t && t.addEffect) t.addEffect('freezing', 0, 200 + 100 * this.game.difficulty);
      }
      moveBy(c) {
        // walks over powder snow without sinking (the pack's powder snow has no sink, this is for the record)
        super.moveBy(c);
      }
      tick() {
        super.tick();
        // in water a Frostbite thaws back into an ordinary zombie (vanilla)
        if (!this.dead && this.inWater && (this.age || 0) % 20 === 0 && this.game && this.game.addEntity) {
          const g = this.game, z = createMob(g, 'zombie', this.pos[0], this.pos[1], this.pos[2]);
          z.yaw = this.yaw; g.addEntity(z); this.dead = true; return;
        }
        // an icy shimmer so that it reads as frozen even with the husk body
        if (this.game && this.game.particles && (this.age || 0) % 9 === 0) {
          this.game.particles.spawn('effect', this.pos[0], this.pos[1] + this.h * 0.7, this.pos[2], (Math.random() - 0.5) * 0.2, Math.random() * 0.1, (Math.random() - 0.5) * 0.2, { col: [150, 210, 255] });
        }
      }
    }
    defVMob('frostbite', {
      cls: FrostbiteKind, zombieArms: true, burns: true, xp: 6, shadowR: 0.4,
      tex2: 'entity/zombie/husk', outer: 'entity/zombie/drowned_outer_layer',
      T: { cn: '霜咬', hostile: true, attack: 3, hp: 20, cat: 'monster' },
    });
  }

  // ---- Ice Ball: a thrown projectile that freezes what it hits -------------------------------------------------
  if (typeof Thrown === 'function' && ITEM_KEY && ITEM_KEY.ice_ball !== undefined) {
    const burst = Thrown.prototype.burst;
    Thrown.prototype.burst = function () {
      if (this.kind !== 'ice_ball') return burst.call(this);
      if (this.burst_) return; this.burst_ = true; this.dead = true;
      const g = this.game, [x, y, z] = this.pos;
      Sound.ev('entity.snowball.throw', this.pos, 0.8, 0.7);
      for (let i = 0; i < 10; i++) g.particles.spawn('effect', x, y, z, (Math.random() - 0.5) * 0.35, (Math.random() - 0.3) * 0.3, (Math.random() - 0.5) * 0.35, { col: [150, 210, 255] });
      for (const e of [g.player, ...g.entities]) {
        if (!e || e.dead || !e.addEffect || e === this.shooter) continue;
        const d = Math.hypot(e.pos[0] + 0.5 - x, e.pos[1] + (e.h || 1) / 2 - y, e.pos[2] + 0.5 - z);
        if (d < 1.6) e.addEffect('freezing', 0, 160);
      }
      // mob projectiles knock decorations off (26.4): icicles, decorated pots and chorus flowers
      const w = g.world, minY = (w && w.minY) || 0, bx = Math.floor(x), by = Math.floor(y) - minY, bz = Math.floor(z);
      if (w && by >= 0) {
        const id = w.getBlock(bx, by, bz);
        if (id === BID.icicle || (BID.decorated_pot !== undefined && id === BID.decorated_pot) || (BID.chorus_flower !== undefined && id === BID.chorus_flower)) {
          w.setBlock(bx, by, bz, 0); if (g.flushMesh) g.flushMesh();
        }
      }
    };
    const useEq = Game.prototype.useEquipment;
    Game.prototype.useEquipment = function (held, def) {
      if (held && def && def.key === 'ice_ball') {
        const p = this.player, d = this.lookDir();
        const a = new Thrown(this, p.pos[0], p.pos[1] + p.eye() - 0.1, p.pos[2], d.map((v) => v * 1.5), p, 'ice_ball');
        a.baseDmg = 1; this.entities.push(a);
        Sound.ev('entity.snowball.throw', p.pos, 0.5, 0.7);
        if (this.mode !== 'creative') { held.count--; if (!held.count) p.inv.slots[p.inv.sel] = null; }
        p.swing();
        return true;
      }
      return useEq.call(this, held, def);
    };
  }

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
})();
