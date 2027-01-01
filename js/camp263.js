'use strict';
// ---------------------------------------------------------------------------
// 26.3 "Wilderness Bound": abandoned camps, cushions and explorer maps.
// The camp templates and loot tables are the official 26.3 NBT/JSON data,
// converted to plain arrays by tools (see camp263data.js / camp263loot.js).
// Camps use the normal structure generator; cushions are low blocks you can sit
// on; abandoned camp maps become ordinary filled maps with a target marker.
// ---------------------------------------------------------------------------
(function () {
  const D = self.STRUCT_DATA;
  if (!D || !self.CAMP263_DATA || !self.CAMP263_STATES) return;

  // ---- state table, loot tables, structure definition ----------------------
  const stateIndex = new Map(D.states.map((s, i) => [s, i]));
  const GS = self.CAMP263_STATES.map((s) => {
    let i = stateIndex.get(s);
    if (i === undefined) {
      i = D.states.length; D.states.push(s); stateIndex.set(s, i);
      D.rot.push([i, i, i, i]); D.mir.push([i, i]);
    }
    return i;
  });
  self.CAMP263_GSTATES = GS;
  for (const k in (self.CAMP263_LOOT || {})) if (!D.loot[k]) D.loot[k] = self.CAMP263_LOOT[k];

  // 16 cushion colours (the templates store vanilla cushion entities; the game has thin cushion blocks)
  const COLS = ['white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray', 'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black'];
  const CN = { white: '白色', orange: '橙色', magenta: '品红色', light_blue: '淡蓝色', yellow: '黄色', lime: '黄绿色', pink: '粉红色', gray: '灰色', light_gray: '淡灰色', cyan: '青色', purple: '紫色', blue: '蓝色', brown: '棕色', green: '绿色', red: '红色', black: '黑色' };
  const CUSHION_KEYS = COLS.map((c) => c + '_cushion');
  for (const key of CUSHION_KEYS) {
    const st = key;
    if (!stateIndex.has(st)) {
      const i = D.states.length;
      D.states.push(st); stateIndex.set(st, i);
      D.rot.push([i, i, i, i]); D.mir.push([i, i]);
    }
  }
  self.CUSHION_KEYS = CUSHION_KEYS;

  const CAMP_BIOMES = ['meadow', 'cherry_grove', 'forest', 'birch_forest', 'old_growth_birch_forest', 'flower_forest',
    'windswept_forest', 'dappled_forest', 'taiga', 'snowy_taiga', 'old_growth_spruce_taiga', 'old_growth_pine_taiga',
    'sparse_jungle', 'bamboo_jungle', 'swamp', 'savanna', 'wooded_badlands', 'pale_garden'];
  D.structure.abandoned_camp = {
    type: 'minecraft:abandoned_camp', biomes: '#minecraft:has_structure/abandoned_camp',
    max_distance_from_center: 80, size: 2, spawn_overrides: {}, step: 'surface_structures',
    terrain_adaptation: 'beard_thin',
  };
  D.biome_tags['has_structure/abandoned_camp'] = CAMP_BIOMES;
  D.structure_set.abandoned_camp = {
    placement: { type: 'minecraft:random_spread', salt: 91231127, spacing: 37, separation: 8, spread_type: 'linear' },
    structures: [{ structure: 'minecraft:abandoned_camp', weight: 1 }],
  };

  // ---- camp structure type (generation worker / inline generator) ----------
  const H = self.SG && self.SG.helpers, ST = self.SG && self.SG.TYPES;
  if (H && ST) {
    const AIR = 'air';
    ST.abandoned_camp = (gen, name, def, cx, cz, r) => {
      const x = cx * 16 + 8, z = cz * 16 + 8;
      let y = gen.baseHeight(x, z);
      if (y < gen.sea) return null;
      const biome = gen.biomeAt(x, y, z);
      const data = self.CAMP263_DATA[biome] || self.CAMP263_DATA.forest;
      if (!data || !data.tents.length) return null;
      const defs = self.CAMP263_DEFAULT_CAMPS || [];
      const pool = defs.length ? data.camps.concat(defs) : data.camps;
      if (!pool.length) return null;
      const tent = data.tents[r.nextInt(data.tents.length)];
      const camp = pool[r.nextInt(pool.length)];
      // Jigsaw connectors: the tent's west-facing connector is at local (0,0,3); the camp's
      // east-facing end_connector (w-1, y, z) must sit in the block directly west of it.
      const tc = (tent.c && tent.c.length) ? tent.c : [0, 0, 3];
      const cc = (camp.c && camp.c.length) ? camp.c : [camp.s[0] - 1, 0, 4];
      const ox = tc[0] - 1 - cc[0], oy = tc[1] - cc[1], oz = tc[2] - cc[2];
      const tw = tent.s[0], td = tent.s[2], th = tent.s[1];
      const cw = camp.s[0], cd = camp.s[2], ch = camp.s[1];
      const minX = Math.min(0, ox), maxX = Math.max(tw - 1, ox + cw - 1);
      const minZ = Math.min(0, oz), maxZ = Math.max(td - 1, oz + cd - 1);
      const sxo = -minX, szo = -minZ, W = maxX - minX + 1, Dp = maxZ - minZ + 1;
      const topY = Math.max(th, oy + ch) + 1, Ht = Math.max(16, topY + 2);
      const px0 = x - Math.floor(W / 2), pz0 = z - Math.floor(Dp / 2);
      // Direct template-space mapping (no mirrored/rotated coordinates): every state string in
      // the template is written exactly where the vanilla NBT puts it, so stairs, straw beds,
      // chests, barrels and statues keep their original facing/half/part.
      const P = {
        box: [px0, 64, pz0, px0 + W - 1, 64 + Ht - 1, pz0 + Dp - 1],
        wx: (lx, lz) => px0 + lx,
        wz: (lx, lz) => pz0 + lz,
        st: (key) => { const g = stateIndex.get(key); return g === undefined ? 0 : g; },
      };
      const dy = H.avgGround(gen, P.box) - P.box[1];
      P.box[1] += dy; P.box[4] += dy;
      return H.start(name, def, [H.codePiece(P, (B) => {
        const put = (t, bx, by, bz) => {
          const b = t.b, p = t.p;
          for (let i = 0; i < b.length; i += 4) {
            const key = self.CAMP263_STATES[p[b[i + 3]]];
            if (!key || key === 'structure_void' || key === 'structure_block' || key === 'jigsaw') continue;
            if (!stateIndex.has(key)) continue;
            B.set(b[i] + bx, b[i + 1] + by, b[i + 2] + bz, key);
          }
          for (let i = 0; i < t.l.length; i += 5) {
            const key = t.l[i + 3];
            if (!stateIndex.has(key)) continue;
            B.chest(t.l[i] + bx, t.l[i + 1] + by, t.l[i + 2] + bz, key, t.l[i + 4]);
          }
          for (let i = 0; i < t.e.length; i += 4) {
            const col = t.e[i + 3] || 'white', key = col + '_cushion';
            if (!stateIndex.has(key)) continue;
            // NBT blockPos is the ground block the cushion sits on; our thin cushion block occupies the cell above it.
            B.set(t.e[i] + bx, t.e[i + 1] + by + 1, t.e[i + 2] + bz, key);
          }
        };
        put(tent, sxo, 0, szo);
        put(camp, sxo + ox, oy, szo + oz);
        // let the tent's corner posts reach down to the ground on slopes
        for (const [lx, lz] of [[0, 0], [tw - 1, 0], [0, td - 1], [tw - 1, td - 1]]) B.down(sxo + lx, -1, szo + lz, 'dirt');
      })], 'beard_thin');
    };
  }

  // worker side stops here: it has no block/item/game registries
  if (typeof defBlock !== 'function' || typeof ITEMS === 'undefined' || typeof BID === 'undefined') return;

  // ---- 16 cushions (low blocks, right-click to sit) ------------------------
  for (let i = 0; i < COLS.length; i++) {
    const c = COLS[i], key = CUSHION_KEYS[i];
    const b = defBlock(3100 + i, key, CN[c] + '坐垫', {
      // 26.3 的坐垫：薄薄一层、没有碰撞、不挡光，能和其他装饰叠在一起；
      // 支撑方块没了就掉下来，任何击打都能拿走
      shape: SH_BOXES, boxes: () => [[0, 0, 0, 16, 3, 16]], tex: c + '_wool',
      render: 'opaque', opaque: false, opacity: 0, solid: false, collide: () => [],
      hardness: 0.1, sound: 'wool', flammable: true, onUse: 'cushion', stack: 16, needsSupport: true,
    });
    if (ITEM_DATA) ITEM_DATA.push({ key, tab: 'building_blocks', exp: 'c263_test', cn: CN[c] + '坐垫' });
    if (typeof shaped === 'function') shaped(key, 1, ['###'], { '#': c + '_wool_slab' });
  }
  // 16 色坐垫互相染色（原版 26.3 dye_<色>_cushion：染料 + 任意其它颜色坐垫 -> 该色坐垫）
  if (typeof RECIPES !== 'undefined' && typeof ITEM_KEY !== 'undefined') {
    for (const c of COLS) {
      const out = ITEM_KEY[c + '_cushion'], dye = ITEM_KEY[c + '_dye'];
      if (out === undefined || dye === undefined) continue;
      const others = COLS.filter((x) => x !== c).map((x) => ITEM_KEY[x + '_cushion']).filter((x) => x !== undefined);
      if (others.length) RECIPES.push({ type: 'shapeless', result: out, count: 1, ing: [[dye], others] });
    }
  }

  // a small invisible seat entity, so the existing riding animation and the
  // sneak-to-leave behaviour are reused instead of inventing a second pose
  class CushionSeat extends Vehicle {
    constructor(g, x, y, z, blockId) {
      // 坐标全部用实体/方块的内部坐标（内部 0 = 主世界 y=-64）；之前错误地额外加了 minY，
      // 导致主世界右键坐垫会把玩家传送到世界底部以下 64 格（掉进虚空）。
      super(g, x + 0.5, y + 0.20, z + 0.5, 0.6, 0.2);
      this.isVehicle = false; this.hittable = false; this.keepSaved = false;
      this.cushionId = blockId; this.blockY = y;
      this.cushionKey = x + ',' + y + ',' + z;
      this.seatY = y + 0.20;
      this.exitPos = [x + 0.5, y, z + 0.5];
    }
    seat() { return [this.pos[0], this.seatY, this.pos[2]]; }
    tick() {
      if (!this.rider) { this.dead = true; return; }
      const w = this.game.world, bx = Math.floor(this.pos[0]), bz = Math.floor(this.pos[2]);
      if (w.getBlock(bx, this.blockY, bz) !== this.cushionId) { this.rider.dismount(); this.dead = true; }
    }
    drawSelf() { /* invisible */ }
  }
  self.CushionSeat = CushionSeat;

  Game.prototype.sitCushion = function (x, y, z, id) {
    const p = this.player, key = x + ',' + y + ',' + z;
    if (p.vehicle && p.vehicle.cushionKey === key) { p.dismount(); return true; }
    const seat = new CushionSeat(this, x, y, z, id);
    this.entities.push(seat); p.mount(seat); return true;
  };

  // ---- explorer maps (26.3: camps bury maps of the surrounding structures) ---
  // The camp loot tables hand out one map item per structure; using one turns it into a
  // filled map centred on the nearest such structure (vanilla's exploration map behaviour).
  const MAPS263 = [
    ['abandoned_camp_map', '营地探险地图', 'abandoned_camp'],
    ['buried_ancient_city_map', '埋藏的古城地图', 'ancient_city'],
    ['buried_mineshaft_map', '埋藏的废弃矿井地图', 'mineshaft'],
    ['buried_trial_chambers_map', '埋藏的试炼密室地图', 'trial_chambers'],
    ['desert_pyramid_map', '沙漠神殿地图', 'desert_pyramid'],
    ['jungle_pyramid_map', '丛林神庙地图', 'jungle_pyramid'],
    ['warm_ocean_ruins_map', '暖水海洋废墟地图', 'ocean_ruin_warm'],
    ['woodland_mansion_map', '林地府邸地图', 'mansion'],
    // 26.4.1：藏宝图 / 村庄地图 / 海底神殿地图 / 沼泽小屋地图（原版 26.4.1 新增的物品与制图师交易）
    ['buried_treasure_map', '藏宝图', 'buried_treasure'],
    ['desert_village_map', '沙漠村庄地图', 'village_desert'],
    ['ocean_monument_map', '海底神殿地图', 'monument'],
    ['plains_village_map', '平原村庄地图', 'village_plains'],
    ['savanna_village_map', '热带草原村庄地图', 'village_savanna'],
    ['snowy_village_map', '雪原村庄地图', 'village_snowy'],
    ['swamp_hut_map', '沼泽小屋地图', 'swamp_hut'],
    ['taiga_village_map', '针叶林村庄地图', 'village_taiga'],
  ];
  // 原版战利品箱里的“探险地图”（shipwreck_map 等）：按 exploration_map 的 destination 标签找目标结构
  const EXPL_KIND = {
    on_treasure_maps: 'buried_treasure', on_woodland_mansion_maps: 'mansion', on_ocean_monument_maps: 'monument',
    on_jungle_pyramid_maps: 'jungle_pyramid', on_desert_pyramid_maps: 'desert_pyramid',
    on_plains_village_maps: 'village_plains', on_desert_village_maps: 'village_desert', on_savanna_village_maps: 'village_savanna',
    on_snowy_village_maps: 'village_snowy', on_taiga_village_maps: 'village_taiga', on_swamp_hut_maps: 'swamp_hut',
    on_buried_trial_chambers_maps: 'trial_chambers',
  };
  const MAP263 = {};
  MAPS263.forEach(([key, cn, kind], i) => {
    const id = 3600 + i;
    if (!ITEMS[id]) {
      ITEMS[id] = { id, key, cn, stack: 1, tex: T('i_filled_map'), flat: 'i_filled_map' };
      ITEM_KEY[key] = id;
    }
    MAP263[key] = { cn, kind };
    if (ITEM_DATA && !ITEM_DATA.some((x) => x.key === key)) {
      ITEM_DATA.push({ key, tab: 'tools_and_utilities', id, cn, stack: 1, tex: 'i_filled_map', exp: 'c263_test' });
    }
  });

  // draw the country around the target immediately, so the map is useful when it is
  // first opened rather than staying blank until the player walks there
  Game.prototype.drawMapCountry = function (m) {
    try {
      const w = this.world, s = 1;
      for (let px = 0; px < 128; px++) for (let pz = 0; pz < 128; pz++) {
        const wx = m.cx + (px - 64) * s, wz = m.cz + (pz - 64) * s;
        if (!w.isLoaded(wx, wz)) continue;
        let y = (w.mapSurfaceY ? w.mapSurfaceY(wx, wz) : w.surfaceY(wx, wz)) + 1, idb = 0;
        do { y--; idb = w.getBlock(wx, y, wz); } while (y > 0 && (idb === 0 || mapColorOf(idb, 0) === 0));
        const col = mapColorOf(idb, w.getMeta(wx, y, wz));
        m.px[pz * 128 + px] = col * 4 + 1;
      }
      m.dirty = true;
    } catch (e) { /* a damaged/edge chunk must not break opening a chest */ }
  };
  Game.prototype.makeExplorationMap = function (ox, oz, biome, kind, title) {
    kind = kind || 'abandoned_camp';
    const M = this.worldMeta.maps || (this.worldMeta.maps = {});
    const id = (this.worldMeta.nextMap = (this.worldMeta.nextMap || 0) + 1) - 1;
    const m = M[id] = { cx: Math.floor(ox), cz: Math.floor(oz), scale: 0, dim: 'overworld', locked: false, px: new Uint8Array(16384), icons: [['target_point', 0, 0, 0]] };
    if (title) m.title = title;
    let target = this.nearestStructure(kind, ox, oz);
    if (target && Math.hypot(target.x - ox, target.z - oz) < 48) {
      target = this.nearestStructure(kind, ox + 2048, oz + 2048) || target;
    }
    if (target) { m.cx = target.x; m.cz = target.z; this.drawMapCountry(m); return id; }
    // no chunk with that structure is loaded yet: ask the generator (same maths as /locate)
    // and re-centre the map when the answer arrives
    m.cx = Math.floor(ox) + 512; m.cz = Math.floor(oz) + 512;
    this.drawMapCountry(m);
    const game = this;
    if (this.genPool && this.world && this.world.gen2 && (this.dim || 'overworld') === 'overworld') {
      try {
        this.genPool.request({ type: 'locate', name: kind, cx: Math.floor(ox) >> 4, cz: Math.floor(oz) >> 4, dim: 'overworld' }, (msg) => {
          const r = msg && msg.r;
          if (!r || !M[id]) return;
          m.cx = r.x; m.cz = r.z; m.px = new Uint8Array(16384);
          game.drawMapCountry(m); m.dirty = true;
        });
      } catch (e) { }
    }
    return id;
  };

  const _use263 = Game.prototype.use;
  Game.prototype.use = function () {
    const p = this.player, held = p && p.inv && p.inv.held, it = held && ITEMS[held.id];
    let def = it && MAP263[it.key];
    if (!def && held && held.exploration) {
      const tag = String(held.exploration.destination || '').replace(/^#?(minecraft:)?/, '');
      const kind = EXPL_KIND[tag];
      if (kind) {
        let cn = '探险地图';
        for (const k in MAP263) if (MAP263[k].kind === kind) { cn = MAP263[k].cn; break; }
        def = { cn, kind };
      }
    }
    if (!def) return _use263.call(this);
    const id = this.makeExplorationMap(p.pos[0], p.pos[2], null, def.kind, def.cn);
    if (this.mode === 'creative') {
      // creative keeps the stack count, so the map in hand itself becomes the filled map
      p.inv.slots[p.inv.sel] = { ...makeStack('filled_map', 1), mapId: id, name: def.cn };
    } else {
      swapHeld(this, p, 'filled_map', { mapId: id });
      const st = p.inv.held;
      if (st && st.mapId === id) st.name = def.cn;
    }
    Sound.ev('ui.cartography_table.take_result', p.pos, 1, 1);
    p.swing();
    return true;
  };

  // name in the inventory/tooltip, and let loot maps target the right biome
  if (typeof UI !== 'undefined') {
    const _itemLines = UI.prototype.itemLines;
    UI.prototype.itemLines = function (st) {
      const L = _itemLines.call(this, st);
      if (st && st.name && typeof st.name === 'string' && L && L.length) L[0] = { ...L[0], text: st.name };
      return L;
    };
  }
})();
