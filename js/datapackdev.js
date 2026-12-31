'use strict';
// ---------------------------------------------------------------------------
// 数据包开发器（Data pack studio）
// 新手不用写代码：点格子做合成配方、勾方块做标签、拼命令做函数，保存后立刻生效，也能导出 zip 分享。
// 所有内容都走正常的数据包导入链路（DataPacks.addZip），所以做出来的包和下载来的包完全一样。
// ---------------------------------------------------------------------------
(function () {
  if (typeof DataPacks === 'undefined' || typeof MenuScreen !== 'function' || typeof ITEMS === 'undefined' || typeof Font === 'undefined' || !Font.draw) return;

  const DEV = self.DataPackDev = self.DataPackDev || { name: '我的数据包', ns: 'mypack', recipes: [], tags: [], fns: [], itemMods: [], enchants: [], damageTypes: [], flatPresets: [], biomes: [], dimensions: [] };
  if (!DEV.recipes) DEV.recipes = [];
  if (!DEV.tags) DEV.tags = [];
  if (!DEV.fns) DEV.fns = [];
  if (!DEV.itemMods) DEV.itemMods = [];
  if (!DEV.enchants) DEV.enchants = [];
  if (!DEV.damageTypes) DEV.damageTypes = [];
  if (!DEV.flatPresets) DEV.flatPresets = [];
  if (!DEV.biomes) DEV.biomes = [];
  if (!DEV.dimensions) DEV.dimensions = [];

  const itKey = (id) => (ITEMS[id] && ITEMS[id].key) || null;
  const itId = (key) => (typeof ITEM_KEY !== 'undefined' && ITEM_KEY[key] !== undefined ? ITEM_KEY[key] : null);
  const mc = (k) => 'minecraft:' + k;
  const TX = (c, s, x, y, col) => { try { Font.draw(c, String(s), Math.round(x), Math.round(y), col || '#FFFFFF'); } catch (e) {} };
  const TC = (c, s, cx, y, col) => { try { Font.center(c, String(s), Math.round(cx), Math.round(y), col || '#FFFFFF'); } catch (e) {} };
  const TW = (s) => { try { return Font.width(String(s)); } catch (e) { return String(s).length * 6; } };

  const COMMON = ['stick', 'oak_planks', 'oak_log', 'cobblestone', 'stone', 'iron_ingot', 'gold_ingot', 'diamond', 'emerald',
    'coal', 'charcoal', 'redstone', 'lapis_lazuli', 'copper_ingot', 'netherite_ingot', 'apple', 'bread', 'wheat', 'carrot',
    'sugar', 'egg', 'leather', 'string', 'feather', 'flint', 'gunpowder', 'glass', 'sand', 'dirt', 'gravel', 'obsidian',
    'ice', 'packed_ice', 'snow_block', 'calcite', 'packed_ice_bricks', 'snow_bricks', 'diamond_pickaxe', 'iron_sword',
    'bow', 'arrow', 'torch', 'chest', 'furnace', 'crafting_table', 'stone_bricks', 'glass_pane'];
  const TAG_BLOCKS = ['ice', 'packed_ice', 'blue_ice', 'snow_block', 'snow', 'calcite', 'soulshale', 'soul_sand', 'soul_soil',
    'stone', 'deepslate', 'oak_log', 'birch_log', 'spruce_log', 'dark_oak_log', 'oak_planks', 'glass', 'terracotta',
    'ice_crystal', 'icicle', 'brittle_ice', 'packed_ice_bricks', 'snow_bricks'];

  // ---- 把编辑结果写成数据包文件 ----
  function recipeJson(r) {
    if (!r.out || !r.out.id || !itKey(r.out.id)) return null;
    const out = { id: mc(itKey(r.out.id)), count: Math.max(1, r.out.count | 0) };
    const cells = r.grid || [];
    const used = cells.map((c, i) => (c && c.id && itKey(c.id) ? i : -1)).filter((i) => i >= 0);
    if (!used.length) return null;
    if (r.shapeless) return { type: 'minecraft:crafting_shapeless', ingredients: used.map((i) => ({ item: mc(itKey(cells[i].id)) })), result: out };
    let x0 = 3, y0 = 3, x1 = -1, y1 = -1;
    for (const i of used) { const x = i % 3, y = (i / 3) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const chars = 'ABCDEFGHI', key = {}, pattern = [], map = new Map();
    for (let y = y0; y <= y1; y++) {
      let row = '';
      for (let x = x0; x <= x1; x++) {
        const c = cells[y * 3 + x];
        if (!c || !c.id || !itKey(c.id)) { row += ' '; continue; }
        const k = itKey(c.id);
        if (!map.has(k)) map.set(k, chars[map.size] || 'Z');
        const ch = map.get(k);
        key[ch] = { item: mc(k) };
        row += ch;
      }
      pattern.push(row);
    }
    return { type: 'minecraft:crafting_shaped', pattern, key, result: out };
  }

  const MOD_OPS = [['count', '数量'], ['damage', '耐久'], ['name', '名字'], ['lore', '描述'], ['enchant', '随机附魔']];
  const modOpName = (op) => (MOD_OPS.find((x) => x[0] === op) || MOD_OPS[0])[1];
  function modJson(m) {
    if (!m.name) return null;
    const text = String(m.text || '').trim();
    let f = null;
    if (m.op === 'count') f = { function: 'minecraft:set_count', count: Math.max(1, Math.min(64, m.value | 0 || 1)) };
    else if (m.op === 'damage') f = { function: 'minecraft:set_damage', damage: Math.max(0, Math.min(1, (m.value | 0) / 100)) };
    else if (m.op === 'name') f = { function: 'minecraft:set_name', name: { text: text || '数据包物品' } };
    else if (m.op === 'lore') f = { function: 'minecraft:set_lore', lore: [{ text: text || '来自我的数据包' }] };
    else if (m.op === 'enchant') f = { function: 'minecraft:enchant_randomly', options: ['minecraft:sharpness', 'minecraft:unbreaking', 'minecraft:protection', 'minecraft:efficiency'] };
    return f;
  }
  function enchJson(e) {
    if (!e.name) return null;
    const sup = (e.sup && e.sup.length ? e.sup : ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword']);
    return {
      description: { text: e.cn || e.name }, supported_items: sup.map((k) => 'minecraft:' + k), weight: 5, max_level: Math.max(1, e.max | 0 || 1),
      min_cost: { base: 1, per_level_above_first: 5 }, max_cost: { base: 21, per_level_above_first: 8 }, anvil_cost: 2, slots: e.effect === 'protection' ? ['armor'] : ['mainhand'],
      effects: (() => {
        const effect = e.effect === 'protection' ? 'minecraft:damage_protection' : e.effect === 'knockback' ? 'minecraft:knockback' : 'minecraft:damage';
        return { [effect]: [{ effect: { type: 'minecraft:add', value: { type: 'minecraft:linear', base: Number(e.base) || 0, per_level_above_first: Number(e.per) || 0 } } }] };
      })(),
    };
  }
  function dmgJson(d) {
    if (!d.name) return null;
    return { message_id: 'death.attack.' + d.name, message: d.msg || '被数据包的力量击倒', exhaustion: Math.max(0, Number(d.exh) || 0), scaling: d.scaling || 'when_caused_by_living_non_player' };
  }
  function flatJson(f) {
    if (!f.name) return null;
    const blockKey = (id) => (BLOCKS[id] && BLOCKS[id].key) || 'stone';
    return { display: { text: f.cn || f.name }, settings: {
      layers: (f.layers || []).map((l) => ({ block: 'minecraft:' + blockKey(l.id), height: Math.max(1, Math.min(64, l.n | 0 || 1)) })),
      biome: (f.biome && String(f.biome).indexOf(':') > 0) ? String(f.biome) : 'minecraft:' + (f.biome || 'plains'), features: false, lakes: !!(f.opts && f.opts.lakes),
      lava_lakes: !!(f.opts && f.opts.lavaLakes), vegetation: !(f.opts && f.opts.vegetation === false),
      dungeons: !!(f.opts && f.opts.dungeons), bonus_chest: !!(f.opts && f.opts.bonus),
    } };
  }

  function biomeJson(b) {
    if (!b || !b.name) return null;
    const effects = {}, attributes = {};
    if (b.water) effects.water_color = b.water;
    if (b.grass) effects.grass_color = b.grass;
    if (b.foliage) effects.foliage_color = b.foliage;
    if (b.sky) attributes['minecraft:visual/sky_color'] = b.sky;
    if (b.fog) attributes['minecraft:visual/fog_color'] = b.fog;
    if (b.waterFog) attributes['minecraft:visual/water_fog_color'] = b.waterFog;
    return { display: b.cn || b.name, temperature: Math.max(-2, Math.min(2, Number(b.temp) || 0)), downfall: Math.max(0, Math.min(1, Number(b.down) || 0)),
      has_precipitation: false, effects, attributes };
  }

  // ---- 自定义维度（开发器编辑 -> 导出 dimension_type + dimension JSON，走正常导入链路） ----
  const DIM_EFFECTS = [['overworld', '主世界'], ['the_nether', '下界'], ['the_end', '末地']];
  const DIM_PRESETS = [['overworld', '标准主世界'], ['large_biomes', '大群系'], ['amplified', '放大化']];
  const DIM_TIMES = [[null, '跟随昼夜'], [6000, '固定正午 6000'], [18000, '固定午夜 18000'], [1000, '固定清晨 1000'], [13000, '固定黄昏 13000']];
  const DIM_AMB = [0, 0.04, 0.1, 0.25];
  function dimEffName(e) { const f = DIM_EFFECTS.find((x) => x[0] === (e || 'overworld')); return f ? f[1] : '主世界'; }
  function dimPresetName(p) { const f = DIM_PRESETS.find((x) => x[0] === (p || 'overworld')); return f ? f[1] : '标准主世界'; }
  function dimTimeName(t) { const f = DIM_TIMES.find((x) => x[0] === (t == null ? null : Number(t))); return f ? f[1] : ('固定 ' + t); }
  function dimBiomeList() {
    const out = [], seen = new Set();
    const push = (k, l) => { k = String(k || ''); if (!k) return; if (k.indexOf(':') < 0) k = 'minecraft:' + k; if (seen.has(k)) return; seen.add(k); out.push([k, l || k]); };
    for (const [k, l] of (typeof FLAT_BIOME_LIST !== 'undefined' ? FLAT_BIOME_LIST : [['plains', '平原']])) push(k, l);
    try { const cb = (typeof DataPacks !== 'undefined' && DataPacks.customBiomes) || {}; for (const k in cb) push(k, cb[k].name || k); } catch (e) { }
    for (const b of (DEV.biomes || [])) if (b && b.name) push((DEV.ns || 'mypack') + ':' + b.name, b.cn || b.name);
    return out;
  }
  function dimBiomeName(k) { const f = dimBiomeList().find((x) => x[0] === k); return f ? f[1] : (k || '平原'); }
  function dimBiomeKey(k) { k = String(k || 'plains'); return k.indexOf(':') >= 0 ? k : 'minecraft:' + k; }
  function dimensionTypeJson(d, ns) {
    if (!d || !d.name) return null;
    const out = { display: (d.cn || d.name) + '维度类型', effects: 'minecraft:' + (d.effects || 'overworld'),
      ambient_light: Math.max(0, Math.min(1, Number(d.ambient) || 0)), has_skylight: d.skylight !== false,
      natural: d.natural !== false, bed_works: d.bedWorks !== false };
    if (d.fixedTime != null) out.fixed_time = Math.max(0, Math.min(23999, Math.trunc(Number(d.fixedTime)) || 0));
    return out;
  }
  function dimensionJson(d, ns) {
    if (!d || !d.name) return null;
    const base = { display: d.cn || d.name, type: (ns || 'mypack') + ':' + d.name + '_type' };
    if (d.gen === 'noise') {
      const g = { type: 'minecraft:noise', settings: 'minecraft:' + (d.preset || 'overworld') };
      if (d.noiseBiome) g.biome_source = { type: 'minecraft:fixed', biome: dimBiomeKey(d.noiseBiome) };
      base.generator = g;
    } else {
      const layers = (d.layers || []).map((l) => ({ block: 'minecraft:' + ((BLOCKS[l.id] && BLOCKS[l.id].key) || 'stone'), height: Math.max(1, Math.min(64, l.n | 0 || 1)) }));
      if (!layers.length) layers.push({ block: 'minecraft:bedrock', height: 1 }, { block: 'minecraft:dirt', height: 2 }, { block: 'minecraft:grass_block', height: 1 });
      base.generator = { type: 'minecraft:flat', settings: { biome: dimBiomeKey(d.biome || 'plains'), layers,
        features: !!(d.opts && d.opts.vegetation), lakes: !!(d.opts && d.opts.lakes), lava_lakes: !!(d.opts && d.opts.lavaLakes) } };
    }
    return base;
  }

  function packFiles() {
    const files = [], enc = new TextEncoder();
    const add = (name, obj) => files.push({ name, data: enc.encode(typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)) });
    add('pack.mcmeta', { pack: { pack_format: 48, description: DEV.name } });
    const ns = DEV.ns || 'mypack';
    let n = 0;
    for (const r of DEV.recipes) { const j = recipeJson(r); if (j) add('data/' + ns + '/recipe/' + (r.name || ('recipe_' + (++n))) + '.json', j); }
    for (const t of DEV.tags) if (t.name && t.keys && t.keys.length) add('data/' + ns + '/tags/' + (t.kind === 'item' ? 'item' : 'block') + '/' + t.name + '.json', { values: t.keys.map(mc) });
    for (const f of DEV.fns) if (f.name && f.lines && f.lines.length) add('data/' + ns + '/function/' + f.name + '.mcfunction', f.lines.join('\n') + '\n');
    for (const m of DEV.itemMods) { const j = modJson(m); if (j) add('data/' + ns + '/item_modifier/' + m.name + '.json', j); }
    for (const e of DEV.enchants) { const j = enchJson(e); if (j) add('data/' + ns + '/enchantment/' + e.name + '.json', j); }
    for (const d of DEV.damageTypes) { const j = dmgJson(d); if (j) add('data/' + ns + '/damage_type/' + d.name + '.json', j); }
    for (const f of DEV.flatPresets) { const j = flatJson(f); if (j) add('data/' + ns + '/worldgen/flat_level_generator_preset/' + f.name + '.json', j); }
    for (const b of DEV.biomes) { const j = biomeJson(b); if (j) add('data/' + ns + '/worldgen/biome/' + b.name + '.json', j); }
    for (const d of DEV.dimensions) {
      const tj = dimensionTypeJson(d, ns); if (tj) add('data/' + ns + '/dimension_type/' + d.name + '_type.json', tj);
      const dj = dimensionJson(d, ns); if (dj) add('data/' + ns + '/dimension/' + d.name + '.json', dj);
    }
    return files;
  }

  const summary = (r) => {
    const n = (r.grid || []).filter((c) => c && c.id).length;
    const out = r.out && r.out.id && ITEMS[r.out.id] ? (ITEMS[r.out.id].cn + ' ×' + r.out.count) : '（还没选产物）';
    return (r.shapeless ? '无序' : '有序') + '合成 · ' + n + ' 种材料 → ' + out;
  };

  // ---- 选物品 ----
  class ItemPickScreen extends MenuScreen {
    constructor(game, back, onPick, title) {
      super(game, title || '选一个物品');
      this.backScreen = back; this.onPick = onPick;
      this.query = ''; this.page = 0; this.onlyCommon = true;
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.layout();
    }
    ids() {
      const q = this.query.trim().toLowerCase();
      let list;
      if (q) {
        list = [];
        for (const key in ITEM_KEY) {
          const it = ITEMS[ITEM_KEY[key]];
          if (!it) continue;
          if ((it.cn || '').toLowerCase().includes(q) || key.includes(q)) list.push(it.id);
        }
        const score = (id) => { const k = ITEMS[id].key; return k === q ? 0 : k.startsWith(q) ? 1 : k.includes(q) ? 2 : 3; };
        list.sort((a, b) => score(a) - score(b) || String(ITEMS[a].cn).localeCompare(String(ITEMS[b].cn)));
      } else if (this.onlyCommon) {
        list = COMMON.map(itId).filter((v) => v !== null);
      } else {
        list = [];
        for (const key in ITEM_KEY) { const it = ITEMS[ITEM_KEY[key]]; if (it) list.push(it.id); }
        list.sort((a, b) => String(ITEMS[a].cn).localeCompare(String(ITEMS[b].cn)));
      }
      return list;
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2;
      const small = u.h < 230;
      const bw = 88, gap = 6, by = u.h - (small ? 24 : 32);
      const footerY = small ? by - 10 : u.h - 54;
      const gridTop = small ? 78 : 82;
      this.small = small; this.footerY = footerY;
      this.cols = Math.max(5, Math.min(11, Math.floor((u.w - 40) / 34)));
      const avail = footerY - 6 - gridTop;
      this.rows = Math.max(2, Math.min(8, Math.floor(avail / 34)));
      this.per = this.cols * this.rows;
      this.list = this.ids();
      this.pages = Math.max(1, Math.ceil(this.list.length / this.per));
      if (this.page >= this.pages) this.page = this.pages - 1;
      if (this.page < 0) this.page = 0;
      this.widgets = [
        { x: Math.round(cx - bw - gap / 2), y: by, w: bw, h: 18, label: '上一页', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: Math.round(cx + gap / 2), y: by, w: bw, h: 18, label: '下一页', enabled: this.page < this.pages - 1, onClick: () => { this.page++; this.layout(); } },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
        { x: Math.round(cx - 46), y: 56, w: 92, h: 16, label: this.onlyCommon ? '显示全部' : '只看常用', onClick: () => { this.onlyCommon = !this.onlyCommon; this.query = ''; this.game.ui.hideInput(); this.layout(); } },
      ];
      this.gridTop = gridTop;
      this.gx0 = Math.round(cx - (this.cols * 34) / 2);
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui;
      TX(c, '搜索（直接打字）：', this.gx0, 44, '#C0C0C0');
      ui.showInput(this.gx0 + TW('搜索（直接打字）：') + 6, 38, Math.min(280, u.w - this.gx0 - 130), 15, this.query, () => {}, {
        max: 24, onInput: (v) => { this.query = v; this.page = 0; this.layout(); },
      });
      ui.drawInputText();
      const start = this.page * this.per;
      for (let i = 0; i < this.per && start + i < this.list.length; i++) {
        const id = this.list[start + i];
        const col = i % this.cols, row = (i / this.cols) | 0;
        const x = this.gx0 + col * 34, y = this.gridTop + row * 34;
        c.fillStyle = '#202020'; c.fillRect(x, y, 30, 30);
        c.strokeStyle = '#6b6b6b'; c.strokeRect(x + 0.5, y + 0.5, 29, 29);
        try { ui.drawItem({ id, count: 1 }, x + 7, y + 7); } catch (e) { }
        if (this.hover === i) { c.strokeStyle = '#FFFF55'; c.lineWidth = 2; c.strokeRect(x + 1, y + 1, 28, 28); c.lineWidth = 1; }
      }
      TC(c, '第 ' + (this.page + 1) + '/' + this.pages + ' 页，共 ' + this.list.length + ' 项', u.w / 2, this.footerY, '#A0A0A0');
      if (this.hover !== undefined && this.list[start + this.hover]) {
        const it = ITEMS[this.list[start + this.hover]];
        TC(c, it.cn + '（' + it.key + '）', u.w / 2, 30, '#FFFFFF');
      }
    }
    mouseMove(ui, mx, my) {
      super.mouseMove(ui, mx, my);
      const start = this.page * this.per;
      this.hover = undefined;
      for (let i = 0; i < this.per && start + i < this.list.length; i++) {
        const col = i % this.cols, row = (i / this.cols) | 0;
        const x = this.gx0 + col * 34, y = this.gridTop + row * 34;
        if (mx >= x && mx < x + 30 && my >= y && my < y + 30) { this.hover = i; return; }
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      const start = this.page * this.per;
      for (let i = 0; i < this.per && start + i < this.list.length; i++) {
        const col = i % this.cols, row = (i / this.cols) | 0;
        const x = this.gx0 + col * 34, y = this.gridTop + row * 34;
        if (mx >= x && mx < x + 30 && my >= y && my < y + 30) {
          Sound.click(); const id = this.list[start + i];
          this.game.ui.hideInput(); this.onPick(id);
          return true;
        }
      }
      return false;
    }
  }

  // ---- 配方 ----
  class RecipeDevScreen extends MenuScreen {
    constructor(game, back, recipe) {
      super(game, '合成配方');
      this.backScreen = back; this.r = recipe;
      if (!this.r.grid) this.r.grid = new Array(9).fill(null);
      if (!this.r.out) this.r.out = { id: null, count: 1 };
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2;
      this.small = u.h < 215;
      const nar = u.w < 320; this.narrow = nar;
      if (nar) {
        // 手机竖屏：3×3 网格在左、成品格在右，数量按钮放下一行，底部三个按钮等宽
        this.cell = 32; this.gap = 4; this.gridSize = 104; this.gx = 8; this.gy = 72;
        this.ax = this.gx + this.gridSize + 4; this.ox = this.ax + 26; this.oy = this.gy + (this.gridSize - this.cell) / 2;
        const by = u.h - 28, gap = 4, bw = Math.floor((u.w - 12 - gap * 2) / 3), x0 = Math.round((u.w - (bw * 3 + gap * 2)) / 2);
        this.widgets = [
          { x: x0, y: by, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: x0 + bw + gap, y: by, w: bw, h: 20, label: this.r.shapeless ? '改有序' : '改无序', tip: ['有序：材料必须摆成这个形状', '无序：材料放哪个格子都行'], onClick: () => { this.r.shapeless = !this.r.shapeless; this.layout(); } },
          { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: 4, y: 4, w: 44, h: 16, label: '返回', onClick: () => this.back() },
        ];
        const qy = 190;
        this.minus10 = { x: 18, y: qy, w: 30, h: 20 };
        this.minus = { x: 52, y: qy, w: 24, h: 20 };
        this.valueBox = { x: 80, y: qy, w: 34, h: 20 };
        this.plus = { x: 118, y: qy, w: 24, h: 20 };
        this.plus10 = { x: 146, y: qy, w: 30, h: 20 };
        this.qtyBtns = [-10, -1, 1, 10].map((step, i) => ({ step, x: [18, 52, 118, 146][i], y: qy, w: [30, 24, 24, 30][i], h: 20 }));
        this.qtyBox = { x: 80, y: qy, w: 34, h: 20 };
        this.qtySlider = { slider: true, x: 18, y: qy + 28, w: u.w - 36, h: 12, value: (Math.max(1, Math.min(64, this.r.out.count)) - 1) / 63, label: () => '拖动快速调数量', onChange: (v) => { this.r.out.count = Math.max(1, Math.min(64, Math.round(v * 63) + 1)); } };
        this.widgets.push(this.qtySlider);
        return;
      }
      if (this.small) {
        // 手机横屏（逻辑高约 180）：3×3 网格缩到 24 像素格子，数量栏放到右侧，底部按钮不再压住格子
        this.cell = 24; this.gap = 3; this.gridSize = 78; this.gy = 48;
        this.gx = Math.max(8, Math.round(cx - 131));
        this.ax = this.gx + this.gridSize + 5;
        this.ox = this.gx + this.gridSize + 24;
        this.oy = this.gy + (this.gridSize - this.cell) / 2;
        const by = u.h - 26, gap = 6;
        const bw = Math.min(100, Math.floor((u.w - 16 - gap * 2) / 3));
        const x0 = Math.round((u.w - (bw * 3 + gap * 2)) / 2);
        this.widgets = [
          { x: x0, y: by, w: bw, h: 18, gold: true, label: '保存配方', onClick: () => this.save() },
          { x: x0 + bw + gap, y: by, w: bw, h: 18, label: this.r.shapeless ? '→ 改成有序' : '→ 改成无序', tip: ['有序：材料必须摆成这个形状', '无序：材料放哪个格子都行'], onClick: () => { this.r.shapeless = !this.r.shapeless; this.layout(); } },
          { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
          { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
        ];
        const qx = this.ox + this.cell + 8, qy = 102;
        this.minus = { x: this.ox, y: qy, w: 20, h: 15 };
        this.plus = { x: this.ox + this.cell - 20, y: qy, w: 20, h: 15 };
        const xs = [0, 24, 82, 106];
        this.qtyBtns = [-10, -1, 1, 10].map((step, i) => ({ step, x: qx + xs[i], y: qy, w: 22, h: 15 }));
        this.qtyBox = { x: qx + 48, y: qy, w: 32, h: 15 };
        this.qtySlider = { slider: true, x: qx, y: qy + 18, w: 128, h: 11, value: (Math.max(1, Math.min(64, this.r.out.count)) - 1) / 63, label: () => '拖动快速调数量', onChange: (v) => { this.r.out.count = Math.max(1, Math.min(64, Math.round(v * 63) + 1)); } };
        this.widgets.push(this.qtySlider);
        return;
      }
      this.cell = Math.min(48, Math.max(30, Math.floor((u.h - 240) / 3)));
      this.gap = 4;
      this.gridSize = this.cell * 3 + this.gap * 2;
      this.gx = Math.max(8, Math.round(cx - (this.gridSize + 14 + 34 + this.cell) / 2));
      this.gy = Math.max(70, Math.round(u.h / 2 - this.gridSize / 2 - 16));
      this.ax = this.gx + this.gridSize + 14;
      this.ox = Math.round(this.ax + 34);
      this.oy = Math.round(this.gy + this.gridSize / 2 - this.cell / 2);
      const by = u.h - 32, bw = 100, gap = 6;
      this.widgets = [
        { x: Math.round(cx - bw * 1.5 - gap), y: by, w: bw, h: 18, gold: true, label: '保存配方', onClick: () => this.save() },
        { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: this.r.shapeless ? '→ 改成有序' : '→ 改成无序', tip: ['有序：材料必须摆成这个形状', '无序：材料放哪个格子都行'], onClick: () => { this.r.shapeless = !this.r.shapeless; this.layout(); } },
        { x: Math.round(cx + bw / 2 + gap), y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
      ];
      this.minus = { x: this.ox, y: this.oy + this.cell + 4, w: 20, h: 15 };
      this.plus = { x: this.ox + this.cell - 20, y: this.oy + this.cell + 4, w: 20, h: 15 };
      const qx = Math.max(this.gx + this.gridSize + 8, Math.min(u.w - 144, Math.round(this.ox + this.cell / 2 - 68)));
      const qy = this.oy + this.cell + 4;
      this.qtyBtns = [-10, -1, 1, 10].map((step, i) => ({ step, x: qx + (i < 2 ? i * 26 : 34 + i * 26), y: qy, w: 24, h: 16 }));
      this.qtyBox = { x: qx + 52, y: qy, w: 32, h: 16 };
      this.qtySlider = { slider: true, x: qx + 4, y: qy + 20, w: 128, h: 12, value: (Math.max(1, Math.min(64, this.r.out.count)) - 1) / 63, label: () => '拖动快速调数量', onChange: (v) => { this.r.out.count = Math.max(1, Math.min(64, Math.round(v * 63) + 1)); } };
      this.widgets.push(this.qtySlider);
    }
    save() {
      if (!recipeJson(this.r)) { this.note = '还没做完：先点格子放材料，再点右边格子选成品'; this.noteColor = '#FF6060'; this.layout(); return; }
      if (!this.r.name) { let i = 1; while (DEV.recipes.some((x) => x.name === 'recipe_' + i)) i++; this.r.name = 'recipe_' + i; }
      if (!DEV.recipes.includes(this.r)) DEV.recipes.push(this.r);
      this.note = '已记下：' + summary(this.r) + '（回上一页点“保存并启用”才生效）'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.recipes.indexOf(this.r); if (i >= 0) DEV.recipes.splice(i, 1); this.back(); }
    pickInto(cb) { this.game.ui.open(new ItemPickScreen(this.game, this, (id) => { cb(id); this.game.ui.open(this); }, '选材料')); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, small = !!this.small, nar = !!this.narrow;
      if (nar) {
        TC(c, fitText('点格子选材料，再点一次清掉；点右边选成品', u.w - 8), u.w / 2, 34, '#C0C0C0');
      } else if (small) {
        const msg = this.note || '点格子选材料（再点一次清掉），点右边选成品';
        TC(c, fitText(msg, u.w - 16), u.w / 2, 32, this.note ? this.noteColor : '#C0C0C0');
      } else TX(c, '点一个格子选材料（再点一次清掉），点右边选成品', this.gx, this.gy - 18, '#C0C0C0');
      for (let i = 0; i < 9; i++) {
        const x = this.gx + (i % 3) * (this.cell + this.gap), y = this.gy + ((i / 3) | 0) * (this.cell + this.gap);
        c.fillStyle = '#1e1e1e'; c.fillRect(x, y, this.cell, this.cell);
        c.strokeStyle = '#6b6b6b'; c.strokeRect(x + 0.5, y + 0.5, this.cell - 1, this.cell - 1);
        const cell = this.r.grid[i];
        if (cell && cell.id) { try { ui.drawItem({ id: cell.id, count: 1 }, x + (this.cell - 16) / 2, y + (this.cell - 16) / 2); } catch (e) { } }
      }
      c.fillStyle = '#FFFFFF'; c.fillRect(this.ax + 6, this.gy + this.gridSize / 2 - 1, 18, 2);
      c.fillRect(this.ax + 20, this.gy + this.gridSize / 2 - 4, 2, 8);
      c.fillStyle = '#1e1e1e'; c.fillRect(this.ox, this.oy, this.cell, this.cell);
      c.strokeStyle = '#FFFF55'; c.strokeRect(this.ox + 0.5, this.oy + 0.5, this.cell - 1, this.cell - 1);
      if (this.r.out.id) { try { ui.drawItem({ id: this.r.out.id, count: this.r.out.count }, this.ox + (this.cell - 16) / 2, this.oy + (this.cell - 16) / 2); } catch (e) { } }
      for (const b of this.qtyBtns) {
        c.fillStyle = '#2a2a2a'; c.fillRect(b.x, b.y, b.w, b.h);
        c.strokeStyle = '#8a8a8a'; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
        TC(c, b.step > 0 ? '+' + b.step : String(b.step), b.x + b.w / 2, b.y + 4, '#FFFFFF');
      }
      c.fillStyle = '#111111'; c.fillRect(this.qtyBox.x, this.qtyBox.y, this.qtyBox.w, this.qtyBox.h);
      c.strokeStyle = '#FFFF55'; c.strokeRect(this.qtyBox.x + 0.5, this.qtyBox.y + 0.5, this.qtyBox.w - 1, this.qtyBox.h - 1);
      TC(c, String(this.r.out.count), this.qtyBox.x + this.qtyBox.w / 2, this.qtyBox.y + 4, '#FFFF55');
      if (this.r.out.id && ITEMS[this.r.out.id]) TX(c, fitText(ITEMS[this.r.out.id].cn, u.w - this.ox - 4), this.ox, this.oy - 12, '#FFFF55');
      if (nar) {
        TC(c, '点数字直接输入，滚轮 ±1 / Shift ±10', u.w / 2, 242, '#808080');
        TC(c, this.r.shapeless ? '无序合成：材料放哪个格子都行' : '有序合成：材料必须摆成这个形状', u.w / 2, 256, '#A0A0A0');
        if (this.note) TC(c, fitText(this.note, u.w - 8), u.w / 2, 270, this.noteColor);
      } else if (small) {
        TC(c, this.r.shapeless ? '无序合成：材料放哪个格子都行' : '有序合成：材料必须摆成这个形状', u.w / 2, 137, '#A0A0A0');
      } else {
        TC(c, '点数字直接输入，滚轮 ±1 / Shift ±10', u.w / 2, Math.max(this.qtySlider.y + 14, this.gy + this.gridSize + 8), '#808080');
        TC(c, this.r.shapeless ? '无序合成：材料放哪个格子都行' : '有序合成：材料必须摆成这个形状', u.w / 2, this.gy + this.gridSize + 22, '#A0A0A0');
        if (this.note) TC(c, this.note, u.w / 2, u.h - 54, this.noteColor);
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (let i = 0; i < 9; i++) {
        const x = this.gx + (i % 3) * (this.cell + this.gap), y = this.gy + ((i / 3) | 0) * (this.cell + this.gap);
        if (mx >= x && mx < x + this.cell && my >= y && my < y + this.cell) {
          Sound.click();
          const cur = this.r.grid[i];
          if (cur && cur.id) this.r.grid[i] = null;
          else this.pickInto((id) => { this.r.grid[i] = { id }; });
          return true;
        }
      }
      if (mx >= this.ox && mx < this.ox + this.cell && my >= this.oy && my < this.oy + this.cell) {
        Sound.click(); this.pickInto((id) => { this.r.out.id = id; if (!this.r.out.count) this.r.out.count = 1; }); return true;
      }
      for (const b of this.qtyBtns) {
        if (ui.hit(b, mx, my)) { this.r.out.count = Math.max(1, Math.min(64, (Number(this.r.out.count) || 1) + b.step)); Sound.click(); this.layout(); return true; }
      }
      if (ui.hit(this.qtyBox, mx, my)) {
        this.game.ui.hideInput();
        this.game.ui.open(new DevTextScreen(this.game, this, '成品数量（1–64）', String(this.r.out.count), (v) => {
          const n = Math.round(Number(v));
          if (Number.isFinite(n)) this.r.out.count = Math.max(1, Math.min(64, n));
          this.layout();
        }, '直接输入 1 到 64，不用再一下一下点'));
        return true;
      }
      return false;
    }
    wheel(ui, dy) {
      const m = ui.mouse, q = this.qtyBox;
      if (!m || m.x < q.x - 52 || m.x > q.x + q.w + 52 || m.y < q.y - 4 || m.y > q.y + 34) return false;
      const step = (ui.wheelShift ? 10 : 1) * (dy > 0 ? 1 : -1);
      this.r.out.count = Math.max(1, Math.min(64, (Number(this.r.out.count) || 1) + step));
      Sound.click(); this.layout(); return true;
    }
  }

  // ---- 方块标签 ----
  class TagDevScreen extends MenuScreen {
    constructor(game, back, tag) {
      super(game, '方块标签');
      this.backScreen = back; this.t = tag;
      if (!this.t.keys) this.t.keys = [];
      if (!this.t.kind) this.t.kind = 'block';
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320; this.narrowMode = nar;
      const by = u.h - 30, gap = 4;
      if (nar) {
        const bw = Math.floor((u.w - 12 - gap * 2) / 3), x0 = Math.round((u.w - (bw * 3 + gap * 2)) / 2);
        this.widgets = [
          { x: x0, y: by, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: x0 + bw + gap, y: by, w: bw, h: 20, label: this.t.kind === 'block' ? '方块标签' : '物品标签', onClick: () => { this.t.kind = this.t.kind === 'block' ? 'item' : 'block'; this.layout(); } },
          { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: 4, y: 4, w: 44, h: 16, label: '返回', onClick: () => this.back() },
        ];
        this.listTop = 78; this.rowH = 17; this.cols = 1; this.listX = 4; this.itemW = u.w - 8;
      } else {
        this.widgets = [
          { x: Math.round(cx - 100 * 1.5 - 6), y: by, w: 100, h: 18, gold: true, label: '保存标签', onClick: () => this.save() },
          { x: Math.round(cx - 50), y: by, w: 100, h: 18, label: this.t.kind === 'block' ? '方块标签' : '物品标签', onClick: () => { this.t.kind = this.t.kind === 'block' ? 'item' : 'block'; this.layout(); } },
          { x: Math.round(cx + 50 + 6), y: by, w: 100, h: 18, label: '删除', onClick: () => this.remove() },
          { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
        ];
        this.listTop = 90; this.rowH = 19; this.cols = Math.max(1, Math.min(3, Math.floor((u.w - 40) / 190))); this.listX = 22; this.itemW = 180;
      }
    }
    save() {
      if (!this.t.keys.length) { this.note = '至少勾一个方块'; this.noteColor = '#FF6060'; this.layout(); return; }
      if (!this.t.name) { let i = 1; while (DEV.tags.some((x) => x.name === 'my_tag_' + i)) i++; this.t.name = 'my_tag_' + i; }
      if (!DEV.tags.includes(this.t)) DEV.tags.push(this.t);
      this.note = '已记下：' + this.t.name + '（' + this.t.keys.length + ' 个方块）'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.tags.indexOf(this.t); if (i >= 0) DEV.tags.splice(i, 1); this.back(); }
    list() { return TAG_BLOCKS.filter((k) => itId(k) !== null); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.narrowMode;
      if (nar) {
        TX(c, '标签名', 6, 35, '#C0C0C0');
        ui.showInput(50, 26, u.w - 56, 15, this.t.name || '', (v) => { this.t.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.t.name = v.trim(); } });
        ui.drawInputText();
        TX(c, '英文，例 good_logs', 6, 46, '#909090');
        TX(c, '勾选要放进这个标签的方块：', 6, 65, '#C0C0C0');
        if (this.note) TC(c, fitText(this.note, u.w - 12), u.w / 2, u.h - 44, this.noteColor);
      } else {
        TX(c, '标签名', 20, 48, '#C0C0C0');
        ui.showInput(58, 40, 180, 15, this.t.name || '', (v) => { this.t.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.t.name = v.trim(); } });
        ui.drawInputText();
        TX(c, '英文，例 good_logs', 248, 44, '#909090');
        if (this.note && u.h < 215) TC(c, fitText(this.note, u.w - 16), u.w / 2, 72, this.noteColor);
        else TX(c, '勾选要放进这个标签的方块：', 20, 72, '#C0C0C0');
      }
      const list = this.list(), cols = this.cols, colStep = nar ? 0 : 190;
      for (let i = 0; i < list.length; i++) {
        const col = i % cols, row = (i / cols) | 0;
        const x = this.listX + col * colStep, y = this.listTop + row * this.rowH;
        if (y > u.h - (nar ? 42 : 46)) break;
        const on = this.t.keys.includes(list[i]);
        c.fillStyle = on ? '#2f4a2f' : '#222222'; c.fillRect(x, y - 3, this.itemW, 14);
        c.strokeStyle = on ? '#55FF55' : '#6b6b6b'; c.strokeRect(x + 0.5, y - 2.5, this.itemW - 1, 13);
        const it = ITEMS[itId(list[i])];
        TX(c, fitText((on ? '[x] ' : '[  ] ') + (it ? it.cn : list[i]), this.itemW - 25), x + 5, y - 1, '#FFFFFF');
        try { ui.drawItem({ id: itId(list[i]), count: 1 }, x + this.itemW - 20, y - 4); } catch (e) { }
      }
      if (!nar && this.note && u.h >= 215) TC(c, fitText(this.note, u.w - 16), u.w / 2, u.h - 54, this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      const list = this.list(), nar = !!this.narrowMode, cols = this.cols, colStep = nar ? 0 : 190;
      for (let i = 0; i < list.length; i++) {
        const col = i % cols, row = (i / cols) | 0;
        const x = this.listX + col * colStep, y = this.listTop + row * this.rowH - 3;
        if (y > ui.h - (nar ? 42 : 46)) break;
        if (mx >= x && mx < x + this.itemW && my >= y && my < y + 14) {
          const k = list[i], at = this.t.keys.indexOf(k);
          if (at >= 0) this.t.keys.splice(at, 1); else this.t.keys.push(k);
          Sound.click(); return true;
        }
      }
      return false;
    }
  }

  // ---- 函数 ----
  const FN_SNIPPETS = [
    ['给我 64 个钻石', 'give @s diamond 64'],
    ['时间设为白天', 'time set day'],
    ['时间设为夜晚', 'time set night'],
    ['天气放晴', 'weather clear'],
    ['给自己加速 30 秒', 'effect give @s speed 30 1'],
    ['脚下放一块冰', 'setblock ~ ~-1 ~ ice'],
  ];
  class FnDevScreen extends MenuScreen {
    constructor(game, back, fn) {
      super(game, '函数（一串命令）');
      this.backScreen = back; this.f = fn;
      if (!this.f.lines) this.f.lines = [];
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320; this.narrowMode = nar;
      const by = u.h - 30, gap = 4;
      if (nar) {
        // 手机竖屏：命令列表和函数内容上下排，不再挤成两条窄栏
        const bw = Math.floor((u.w - 12 - gap * 2) / 3), x0 = Math.round((u.w - (bw * 3 + gap * 2)) / 2);
        this.widgets = [
          { x: x0, y: by, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: x0 + bw + gap, y: by, w: bw, h: 20, label: '清空', onClick: () => { this.f.lines = []; this.layout(); } },
          { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: 4, y: 4, w: 44, h: 16, label: '返回', onClick: () => this.back() },
        ];
        this.snipTop = 78; this.snipH = 16; this.snipRows = 6;
        this.linesTop = 194; this.leftW = u.w - 8; this.rightX = 4; this.rightW = u.w - 8;
        this.maxRows = Math.max(3, Math.floor((u.h - 194 - 56) / this.snipH));
      } else {
        const bw = 100, gap2 = 6;
        this.widgets = [
          { x: Math.round(cx - bw * 1.5 - gap2), y: u.h - 32, w: bw, h: 18, gold: true, label: '保存函数', onClick: () => this.save() },
          { x: Math.round(cx - bw / 2), y: u.h - 32, w: bw, h: 18, label: '清空', onClick: () => { this.f.lines = []; this.layout(); } },
          { x: Math.round(cx + bw / 2 + gap2), y: u.h - 32, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
          { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
        ];
        this.snipTop = 96; this.snipH = 17;
        this.leftW = Math.min(190, Math.floor(u.w * 0.46));
        this.rightX = this.leftW + 34;
        this.rightW = u.w - this.rightX - 16;
        this.maxRows = Math.max(3, Math.floor((u.h - 132) / this.snipH));
      }
    }
    save() {
      if (!this.f.lines.length) { this.note = '还是空的：点上面的命令加一条'; this.noteColor = '#FF6060'; this.layout(); return; }
      if (!this.f.name) { let i = 1; while (DEV.fns.some((x) => x.name === 'my_function_' + i)) i++; this.f.name = 'my_function_' + i; }
      if (!DEV.fns.includes(this.f)) DEV.fns.push(this.f);
      this.note = '已记下：游戏里输入 /function ' + (DEV.ns || 'mypack') + ':' + this.f.name; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.fns.indexOf(this.f); if (i >= 0) DEV.fns.splice(i, 1); this.back(); }
    clip(s, w) {
      let o = '';
      for (const ch of String(s)) { if (TW(o + ch) > w) return o + '…'; o += ch; }
      return o;
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.narrowMode;
      if (nar) {
        TX(c, '函数名', 6, 35, '#C0C0C0');
        ui.showInput(50, 26, u.w - 56, 15, this.f.name || '', (v) => { this.f.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.f.name = v.trim(); } });
        ui.drawInputText();
        TX(c, fitText('保存后输入 /function ' + (DEV.ns || 'mypack') + ':名字 执行', u.w - 12), 6, 46, '#909090');
        TX(c, '点一条加进函数：', 6, 65, '#C0C0C0');
        for (let i = 0; i < this.snipRows; i++) {
          const x = 4, y = this.snipTop + i * this.snipH;
          c.fillStyle = '#222222'; c.fillRect(x, y - 3, this.leftW, 14);
          c.strokeStyle = '#6b6b6b'; c.strokeRect(x + 0.5, y - 2.5, this.leftW - 1, 13);
          TX(c, fitText(FN_SNIPPETS[i][0], this.leftW - 10), x + 5, y - 1, '#FFFFFF');
        }
        TX(c, '函数现在有 ' + this.f.lines.length + ' 行：', 6, 180, '#C0C0C0');
        for (let i = 0; i < this.f.lines.length && i < this.maxRows; i++) {
          const y = this.linesTop + i * this.snipH;
          TX(c, (i + 1) + '. ' + this.clip(this.f.lines[i], this.rightW - 8), 4, y - 1, '#A0C0FF');
        }
        if (this.f.lines.length > this.maxRows) TX(c, '（还有 ' + (this.f.lines.length - this.maxRows) + ' 行没显示）', 4, this.linesTop + this.maxRows * this.snipH, '#808080');
        if (this.note) TC(c, fitText(this.note, u.w - 12), u.w / 2, u.h - 44, this.noteColor);
        return;
      }
      TX(c, '函数名', 20, 48, '#C0C0C0');
      ui.showInput(56, 40, 130, 15, this.f.name || '', (v) => { this.f.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.f.name = v.trim(); } });
      ui.drawInputText();
      TX(c, fitText('保存后输入 /function ' + (DEV.ns || 'mypack') + ':名字 执行', this.rightW), this.rightX, 44, '#909090');
      TX(c, '点一条加进函数：', 20, 82, '#C0C0C0');
      const rows = Math.min(FN_SNIPPETS.length, this.maxRows);
      for (let i = 0; i < rows; i++) {
        const x = 22, y = this.snipTop + i * this.snipH;
        c.fillStyle = '#222222'; c.fillRect(x, y - 3, this.leftW, 13);
        c.strokeStyle = '#6b6b6b'; c.strokeRect(x + 0.5, y - 2.5, this.leftW - 1, 12);
        TX(c, FN_SNIPPETS[i][0], x + 5, y - 1, '#FFFFFF');
      }
      TX(c, '函数现在有 ' + this.f.lines.length + ' 行：', this.rightX, 82, '#C0C0C0');
      for (let i = 0; i < this.f.lines.length && i < this.maxRows; i++) {
        const y = this.snipTop + i * this.snipH;
        TX(c, (i + 1) + '. ' + this.clip(this.f.lines[i], this.rightW - 10), this.rightX, y - 1, '#A0C0FF');
      }
      if (this.f.lines.length > this.maxRows) TX(c, '（还有 ' + (this.f.lines.length - this.maxRows) + ' 行没显示）', this.rightX, this.snipTop + this.maxRows * this.snipH, '#808080');
      if (this.note) {
        if (u.h < 215) TC(c, fitText(this.note, u.w - 16), u.w / 2, 68, this.noteColor);
        else TC(c, fitText(this.note, u.w - 16), u.w / 2, u.h - 54, this.noteColor);
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      if (this.narrowMode) {
        for (let i = 0; i < this.snipRows; i++) {
          const x = 4, y = this.snipTop + i * this.snipH - 3;
          if (mx >= x && mx < x + this.leftW && my >= y && my < y + 14) { this.f.lines.push(FN_SNIPPETS[i][1]); Sound.click(); return true; }
        }
        return false;
      }
      const rows = Math.min(FN_SNIPPETS.length, this.maxRows);
      for (let i = 0; i < rows; i++) {
        const x = 22, y = this.snipTop + i * this.snipH - 3;
        if (mx >= x && mx < x + this.leftW && my >= y && my < y + 13) { this.f.lines.push(FN_SNIPPETS[i][1]); Sound.click(); return true; }
      }
      return false;
    }
  }

  // ---- 通用：改一行文字 ----
  class DevTextScreen extends MenuScreen {
    constructor(game, back, title, value, onDone, note) {
      super(game, title || '输入文字');
      this.backScreen = back; this.value = String(value == null ? '' : value); this.onDone = onDone; this.note = note || '';
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
      if (nar) {
        const bw = Math.floor((u.w - 12 - 4) / 2), by = u.h - 30;
        this.widgets = [
          { x: 6, y: by, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: 10 + bw, y: by, w: bw, h: 20, label: '取消', onClick: () => this.back() },
          { x: 4, y: 4, w: 44, h: 16, label: '返回', onClick: () => this.back() },
        ];
        return;
      }
      const by = u.h - 32;
      this.widgets = [
        { x: cx - 104, y: by, w: 100, h: 18, gold: true, label: '保存', onClick: () => this.save() },
        { x: cx + 4, y: by, w: 100, h: 18, label: '取消', onClick: () => this.back() },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
      ];
    }
    save() {
      const v = this.value.trim();
      if (!v) { this.note = '不能留空'; this.layout(); return; }
      this.onDone(v); Sound.click(); this.back();
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = u.w < 320, x = nar ? 6 : 20, w = nar ? u.w - 12 : Math.min(360, u.w - 40);
      TX(c, fitText(this.note || '输入后点“保存”', u.w - x * 2), x, nar ? 36 : 40, '#A0A0A0');
      ui.showInput(x, nar ? 52 : 54, w, 18, this.value, () => this.save(), { max: 80, onInput: (v) => { this.value = v; } });
      ui.drawInputText();
    }
  }

  const devId = (s, fallback) => String(s || '').toLowerCase().replace(/[^a-z0-9_\/.\-]/g, '_').replace(/^_+|_+$/g, '') || fallback;
  const uniqueName = (list, base) => { let i = 1; while (list.some((x) => x.name === base + '_' + i)) i++; return base + '_' + i; };

  // ---- 物品修改器 ----
  class ItemModDevScreen extends MenuScreen {
    constructor(game, back, m) {
      super(game, '物品修改器');
      this.backScreen = back; this.m = m;
      if (!this.m.op) this.m.op = 'count';
      if (this.m.value == null) this.m.value = 8;
      if (this.m.text == null) this.m.text = '';
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editName() { this.game.ui.open(new DevTextScreen(this.game, this, '修改器名字（英文）', this.m.name || '', (v) => { this.m.name = devId(v, this.m.name || 'my_modifier'); this.layout(); }, '例 boost_sword')); }
    editText() { this.game.ui.open(new DevTextScreen(this.game, this, '物品上显示的文字', this.m.text || '', (v) => { this.m.text = v; this.layout(); })); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, gap = 4;
      const nar = u.w < 320; this.narrow = nar;
      const small = u.h < 215 && !nar; this.small = small;
      this.opRects = [];
      if (nar) {
        // 手机竖屏：操作方式分两排，名字/数值/文字整行摆放，底部按钮 2×2
        const ow = Math.floor((u.w - 12 - gap * 2) / 3);
        for (let i = 0; i < MOD_OPS.length; i++) this.opRects.push({ x: 6 + (i % 3) * (ow + gap), y: 72 + Math.floor(i / 3) * 23, w: ow, h: 20, op: MOD_OPS[i][0] });
        this.minus10 = { x: 14, y: 126, w: 30, h: 20 };
        this.minus = { x: 48, y: 126, w: 24, h: 20 };
        this.valueBox = { x: 76, y: 126, w: 34, h: 20 };
        this.plus = { x: 114, y: 126, w: 24, h: 20 };
        this.plus10 = { x: 142, y: 126, w: 30, h: 20 };
        this.textRect = { x: 6, y: 126, w: u.w - 12 - 48, h: 20 };
        this.textBtn = { x: u.w - 6 - 44, y: 126, w: 44, h: 20 };
        const bw = Math.floor((u.w - 12 - gap) / 2), bx1 = 6, bx2 = 6 + bw + gap, by1 = u.h - 52, by2 = u.h - 28;
        this.widgets = [
          { x: bx1, y: by1, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: bx2, y: by1, w: bw, h: 20, label: '试用到主手', onClick: () => this.test() },
          { x: bx1, y: by2, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: bx2, y: by2, w: bw, h: 20, label: '返回', onClick: () => this.back() },
          { x: 6, y: 34, w: u.w - 12, h: 18, label: () => '名字：' + (this.m.name || '（点这里改）'), onClick: () => this.editName() },
        ];
        if (this.m.op === 'count' || this.m.op === 'damage') {
          const max = this.m.op === 'damage' ? 100 : 64, min = this.m.op === 'damage' ? 0 : 1;
          this.valueSlider = { slider: true, x: 14, y: 154, w: u.w - 28, h: 12, value: (Math.max(min, Math.min(max, Number(this.m.value) || min)) - min) / (max - min), label: () => '拖动快速调', onChange: (v) => { this.m.value = Math.round(min + v * (max - min)); } };
          this.widgets.push(this.valueSlider);
        } else this.valueSlider = null;
        return;
      }
      const by = u.h - (small ? 26 : 32);
      // 四个底部按钮按屏宽等分，手机 355 宽时不再越出左右屏幕
      const bw = Math.min(86, Math.floor((u.w - 16 - gap * 3) / 4));
      const x0 = Math.round((u.w - (bw * 4 + gap * 3)) / 2);
      const ow = Math.min(72, Math.floor((u.w - 40 - 4 * 5) / 5));
      for (let i = 0; i < MOD_OPS.length; i++) this.opRects.push({ x: Math.round(cx - (ow * 5 + 20) / 2) + i * (ow + 5), y: 74, w: ow, h: 18, op: MOD_OPS[i][0] });
      this.minus10 = { x: cx - 140, y: 102, w: 26, h: 16 };
      this.minus = { x: cx - 108, y: 102, w: 22, h: 16 };
      this.valueBox = { x: cx - 80, y: 102, w: 48, h: 16 };
      this.plus = { x: cx + 36, y: 102, w: 22, h: 16 };
      this.plus10 = { x: cx + 62, y: 102, w: 26, h: 16 };
      this.textRect = { x: cx - 120, y: 100, w: 240, h: 20 };
      this.textBtn = { x: cx + 126, y: 100, w: 46, h: 20 };
      this.widgets = [
        { x: x0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() },
        { x: x0 + (bw + gap), y: by, w: bw, h: 18, label: '试用到主手', onClick: () => this.test() },
        { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: x0 + (bw + gap) * 3, y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
        { x: 20, y: 38, w: Math.min(300, u.w - 190), h: 16, label: () => '名字：' + (this.m.name || '（点这里改）'), onClick: () => this.editName() },
      ];
      if (this.m.op === 'count' || this.m.op === 'damage') {
        const max = this.m.op === 'damage' ? 100 : 64, min = this.m.op === 'damage' ? 0 : 1;
        this.valueSlider = { slider: true, x: cx - 90, y: 124, w: 180, h: 12, value: (Math.max(min, Math.min(max, Number(this.m.value) || min)) - min) / (max - min), label: () => '拖动快速调', onChange: (v) => { this.m.value = Math.round(min + v * (max - min)); } };
        this.widgets.push(this.valueSlider);
      } else this.valueSlider = null;
    }
    save() {
      if (!this.m.name) this.m.name = uniqueName(DEV.itemMods, 'my_modifier');
      if (!DEV.itemMods.includes(this.m)) DEV.itemMods.push(this.m);
      this.note = '已记下：' + this.m.name + '（回上一页点“保存并启用”才生效）'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.itemMods.indexOf(this.m); if (i >= 0) DEV.itemMods.splice(i, 1); this.back(); }
    test() {
      const p = this.game.player, held = p.inv.held;
      if (!held) { this.note = '主手没有物品：先拿一件再试'; this.noteColor = '#FF6060'; this.layout(); return; }
      const fns = typeof dpItemModifier === 'function' ? dpItemModifier(modJson(this.m)) : null;
      const out = fns && typeof dpApplyItemModifier === 'function' ? dpApplyItemModifier(fns, held) : null;
      if (out) p.inv.slots[p.inv.sel] = out;
      this.note = out ? ('已用在主手：' + (ITEMS[out.id] ? ITEMS[out.id].cn : '物品') + ' ×' + out.count + (out.name ? '「' + out.name + '」' : '')) : '这个修改器还没有内容';
      this.noteColor = out ? '#55FF55' : '#FF6060'; Sound.click(); this.layout();
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.narrow, cx = u.w / 2;
      if (nar) TX(c, '英文 ID；游戏里用 /item modify 调用', 6, 57, '#A0A0A0');
      else TX(c, '名字是数据包里的英文 ID，游戏里用 /item modify 调用。', 20, 60, '#A0A0A0');
      for (const r of this.opRects) {
        c.fillStyle = this.m.op === r.op ? '#2f4a2f' : '#222222'; c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = this.m.op === r.op ? '#55FF55' : '#777777'; c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
        TC(c, modOpName(r.op), r.x + r.w / 2, r.y + (nar ? 6 : 5), '#FFFFFF');
      }
      const textOp = this.m.op === 'name' || this.m.op === 'lore';
      if (textOp) {
        const tr = this.textRect, tb = this.textBtn;
        c.fillStyle = '#222222'; c.fillRect(tr.x, tr.y, tr.w, tr.h);
        c.strokeStyle = '#777777'; c.strokeRect(tr.x + 0.5, tr.y + 0.5, tr.w - 1, tr.h - 1);
        TX(c, fitText(this.m.text || '（点右边改文字）', tr.w - 10), tr.x + 4, tr.y + 6, '#FFFFFF');
        c.fillStyle = '#333333'; c.fillRect(tb.x, tb.y, tb.w, tb.h);
        TC(c, '改文字', tb.x + tb.w / 2, tb.y + 6, '#FFFF55');
      } else if (this.m.op === 'enchant') {
        TC(c, fitText('随机附魔：会从原版魔咒里随机挑一个', u.w - 12), cx, nar ? 132 : 105, '#FFFFFF');
      } else {
        for (const [b, t] of [[this.minus10, '-10'], [this.minus, '-1'], [this.plus, '+1'], [this.plus10, '+10']]) {
          c.fillStyle = '#2a2a2a'; c.fillRect(b.x, b.y, b.w, b.h);
          c.strokeStyle = '#8a8a8a'; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
          TC(c, t, b.x + b.w / 2, b.y + (b.h > 16 ? 6 : 5), '#FFFFFF');
        }
        c.fillStyle = '#111111'; c.fillRect(this.valueBox.x, this.valueBox.y, this.valueBox.w, this.valueBox.h);
        c.strokeStyle = '#FFFF55'; c.strokeRect(this.valueBox.x + 0.5, this.valueBox.y + 0.5, this.valueBox.w - 1, this.valueBox.h - 1);
        TC(c, this.m.op === 'damage' ? (this.m.value + '%') : String(this.m.value), this.valueBox.x + this.valueBox.w / 2, this.valueBox.y + (this.valueBox.h > 16 ? 6 : 5), '#FFFF55');
      }
      const lines = this.m.op === 'count' ? ['把物品数量改成设定值（1–64），点数字可直接输入'] : this.m.op === 'damage' ? ['把耐久改成设定百分比（100% = 全新），点数字可直接输入'] :
        this.m.op === 'name' ? ['给物品改个名字，铁砧也能看到'] : this.m.op === 'lore' ? ['在名字下面加一行紫色说明'] : ['给物品随机附一个原版魔咒'];
      if (nar) {
        TC(c, fitText(lines[0], u.w - 12), cx, 180, '#A0A0A0');
        if (this.note) TC(c, fitText(this.note, u.w - 12), cx, u.h - 56, this.noteColor);
      } else if (this.small) {
        const msg = this.note || lines[0];
        TC(c, fitText(msg, u.w - 16), cx, 140, this.note ? this.noteColor : '#A0A0A0');
      } else {
        TC(c, lines[0], cx, 148, '#A0A0A0');
        if (this.note) TC(c, fitText(this.note, u.w - 16), cx, u.h - 44, this.noteColor);
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (const r of this.opRects) if (mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { this.m.op = r.op; Sound.click(); this.layout(); return true; }
      if ((this.m.op === 'name' || this.m.op === 'lore') && ui.hit(this.textRect, mx, my)) { this.editText(); return true; }
      if ((this.m.op === 'name' || this.m.op === 'lore') && ui.hit(this.textBtn, mx, my)) { this.editText(); return true; }
      if (this.m.op === 'count' || this.m.op === 'damage') {
        const min = this.m.op === 'damage' ? 0 : 1, max = this.m.op === 'damage' ? 100 : 64;
        const set = (d) => { this.m.value = Math.max(min, Math.min(max, (Number(this.m.value) || 0) + d)); Sound.click(); this.layout(); return true; };
        if (ui.hit(this.minus10, mx, my)) return set(-10);
        if (ui.hit(this.minus, mx, my)) return set(-1);
        if (ui.hit(this.plus, mx, my)) return set(1);
        if (ui.hit(this.plus10, mx, my)) return set(10);
        if (ui.hit(this.valueBox, mx, my)) { this.editValue(); return true; }
      }
      return false;
    }
    editValue() {
      const max = this.m.op === 'damage' ? 100 : 64, min = this.m.op === 'damage' ? 0 : 1;
      this.game.ui.hideInput();
      this.game.ui.open(new DevTextScreen(this.game, this, this.m.op === 'damage' ? '耐久百分比（0–100）' : '物品数量（1–64）', String(this.m.value), (v) => {
        const n = Math.round(Number(v));
        if (Number.isFinite(n)) this.m.value = Math.max(min, Math.min(max, n));
        this.layout();
      }, '直接输入数字，不用一下一下点'));
    }
    wheel(ui, dy) {
      const m = ui.mouse, b = this.valueBox;
      if (!m || !b || m.x < b.x - 110 || m.x > b.x + b.w + 110 || m.y < b.y - 4 || m.y > b.y + 38) return false;
      if (this.m.op !== 'count' && this.m.op !== 'damage') return false;
      const min = this.m.op === 'damage' ? 0 : 1, max = this.m.op === 'damage' ? 100 : 64;
      const step = (this.m.op === 'damage' ? 5 : 1) * (ui.wheelShift ? 2 : 1) * (dy > 0 ? 1 : -1);
      this.m.value = Math.max(min, Math.min(max, (Number(this.m.value) || 0) + step));
      Sound.click(); this.layout(); return true;
    }
  }

  // ---- 自定义附魔 ----
  const ENCH_SUP = [
    ['剑', ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword']],
    ['剑和斧', ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword', 'wooden_axe', 'stone_axe', 'iron_axe', 'golden_axe', 'diamond_axe', 'netherite_axe']],
    ['武器', ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword', 'wooden_axe', 'stone_axe', 'iron_axe', 'golden_axe', 'diamond_axe', 'netherite_axe', 'trident']],
    ['全套盔甲', ['leather_helmet', 'leather_chestplate', 'leather_leggings', 'leather_boots', 'chainmail_helmet', 'chainmail_chestplate', 'chainmail_leggings', 'chainmail_boots', 'iron_helmet', 'iron_chestplate', 'iron_leggings', 'iron_boots', 'golden_helmet', 'golden_chestplate', 'golden_leggings', 'golden_boots', 'diamond_helmet', 'diamond_chestplate', 'diamond_leggings', 'diamond_boots', 'netherite_helmet', 'netherite_chestplate', 'netherite_leggings', 'netherite_boots']],
  ];
  class EnchantDevScreen extends MenuScreen {
    constructor(game, back, e) {
      super(game, '自定义附魔');
      this.backScreen = back; this.e = e;
      if (!this.e.max) this.e.max = 3;
      if (this.e.base == null) this.e.base = 1;
      if (this.e.per == null) this.e.per = 0.5;
      if (!this.e.sup || !this.e.sup.length) this.e.sup = ENCH_SUP[0][1].slice();
      if (!this.e.cn) this.e.cn = this.e.cn || '';
      if (!this.e.effect) this.e.effect = 'damage';
      const armorSup = this.e.sup.some((k) => /helmet|chestplate|leggings|boots/.test(k));
      if (this.e.effect === 'protection' && !armorSup) this.e.sup = ENCH_SUP[3][1].slice();
      if (this.e.effect !== 'protection' && armorSup) this.e.sup = ENCH_SUP[0][1].slice();
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editName() { this.game.ui.open(new DevTextScreen(this.game, this, '附魔 ID（英文）', this.e.name || '', (v) => { this.e.name = devId(v, this.e.name || 'my_enchant'); this.layout(); })); }
    editCn() { this.game.ui.open(new DevTextScreen(this.game, this, '游戏里显示的名字', this.e.cn || '', (v) => { this.e.cn = v; this.layout(); })); }
    supIdx() {
      if (this.e.sup && this.e.sup.length && this.e.sup.every((k) => /helmet|chestplate|leggings|boots/.test(k))) return 3;
      if (this.e.sup && this.e.sup.includes('trident')) return 2;
      if (this.e.sup && this.e.sup.some((k) => /_axe$/.test(k))) return 1;
      return 0;
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, gap = 4;
      const nar = u.w < 320; this.narrow = nar;
      const small = u.h < 215 && !nar; this.small = small;
      this.minus = {}; this.plus = {};
      if (nar) {
        // 手机竖屏：ID/显示名整行按钮，三行数值的 -/+ 放右边，效果和适用整行，底部保存等 2×2
        const rowY = [86, 112, 138];
        this.rowY = { max: rowY[0], base: rowY[1], per: rowY[2] };
        for (const [k, y] of [['max', rowY[0]], ['base', rowY[1]], ['per', rowY[2]]]) {
          this.minus[k] = { x: u.w - 54, y, w: 22, h: 20 };
          this.plus[k] = { x: u.w - 28, y, w: 22, h: 20 };
        }
        this.effectBtn = { x: 6, y: 166, w: u.w - 12, h: 20 };
        const supW = { x: 6, y: 190, w: u.w - 12, h: 20, label: () => '适用：' + ENCH_SUP[this.supIdx()][0], onClick: () => { this.e.sup = ENCH_SUP[(this.supIdx() + 1) % ENCH_SUP.length][1].slice(); this.layout(); } };
        const bw = Math.floor((u.w - 12 - gap) / 2), x1 = 6, x2 = 6 + bw + gap, by1 = u.h - 52, by2 = u.h - 28;
        this.widgets = [
          { x: x1, y: by1, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: x2, y: by1, w: bw, h: 20, label: () => this.e.effect === 'protection' ? '试用到盔甲' : '试用到主手', onClick: () => this.test() },
          { x: x1, y: by2, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: x2, y: by2, w: bw, h: 20, label: '返回', onClick: () => this.back() },
          { x: 6, y: 32, w: u.w - 12, h: 18, label: () => 'ID：' + (this.e.name || '（点这里改）'), onClick: () => this.editName() },
          { x: 6, y: 54, w: u.w - 12, h: 18, label: () => '显示名：' + (this.e.cn || '（点这里改）'), onClick: () => this.editCn() },
          supW,
        ];
        return;
      }
      const by = u.h - (small ? 24 : 32);
      const bw = Math.min(86, Math.floor((u.w - 16 - gap * 3) / 4));
      const x0 = Math.round((u.w - (bw * 4 + gap * 3)) / 2);
      const rowY = small ? [86, 107, 128] : [88, 112, 136];
      this.rowY = { max: rowY[0], base: rowY[1], per: rowY[2] };
      const rows = [['max', rowY[0]], ['base', rowY[1]], ['per', rowY[2]]];
      for (const [k, y] of rows) { this.minus[k] = { x: cx + 40, y, w: 20, h: 15 }; this.plus[k] = { x: cx + 130, y, w: 20, h: 15 }; }
      const idY = small ? 28 : 34, cnY = small ? 46 : 52, effectY = small ? 66 : 68;
      this.effectBtn = small ? { x: Math.round(cx - 134), y: effectY, w: 168, h: 16 } : { x: cx - 120, y: effectY, w: 240, h: 16 };
      const supWidget = small
        ? { x: Math.round(cx + 40), y: effectY, w: 94, h: 16, label: () => '适用：' + ENCH_SUP[this.supIdx()][0], onClick: () => { this.e.sup = ENCH_SUP[(this.supIdx() + 1) % ENCH_SUP.length][1].slice(); this.layout(); } }
        : { x: cx - 120, y: 158, w: 240, h: 18, label: () => '适用：' + ENCH_SUP[this.supIdx()][0], onClick: () => { this.e.sup = ENCH_SUP[(this.supIdx() + 1) % ENCH_SUP.length][1].slice(); this.layout(); } };
      this.widgets = [
        { x: x0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() },
        { x: x0 + (bw + gap), y: by, w: bw, h: 18, label: () => this.e.effect === 'protection' ? '试用到盔甲' : '试用到主手', onClick: () => this.test() },
        { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: x0 + (bw + gap) * 3, y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
        { x: 20, y: idY, w: Math.min(320, u.w - 40), h: 16, label: () => 'ID：' + (this.e.name || '（点这里改）'), onClick: () => this.editName() },
        { x: 20, y: cnY, w: Math.min(320, u.w - 40), h: 16, label: () => '显示名：' + (this.e.cn || '（点这里改）'), onClick: () => this.editCn() },
        supWidget,
      ];
    }
    save() {
      if (!this.e.name) this.e.name = uniqueName(DEV.enchants, 'my_enchant');
      if (!this.e.cn) this.e.cn = this.e.name;
      if (!DEV.enchants.includes(this.e)) DEV.enchants.push(this.e);
      this.note = '已记下：' + this.e.name + '（/enchant 可用，点保存并启用后生效）'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.enchants.indexOf(this.e); if (i >= 0) DEV.enchants.splice(i, 1); this.back(); }
    effectName() { return ({ damage: '加伤', protection: '减伤', knockback: '击退' })[this.e.effect] || '加伤'; }
    test() {
      const p = this.game.player, eff = this.e.effect || 'damage';
      const armor = eff === 'protection' ? [36, 37, 38, 39].map((i) => p.inv.slots[i]).find((s) => s && this.e.sup.includes(ITEMS[s.id] && ITEMS[s.id].key)) : null;
      const held = eff === 'protection' ? armor : p.inv.held;
      if (!held) { this.note = eff === 'protection' ? '先穿一件在适用列表里的盔甲' : '主手没有物品：先拿一把剑'; this.noteColor = '#FF6060'; this.layout(); return; }
      if (!this.e.sup.includes(ITEMS[held.id] && ITEMS[held.id].key)) { this.note = '主手物品不在适用列表里'; this.noteColor = '#FF6060'; this.layout(); return; }
      if (!this.e.name) this.e.name = uniqueName(DEV.enchants, 'my_enchant');
      const E = { key: this.e.name, cn: this.e.cn || this.e.name, max: this.e.max, custom: true };
      if (eff === 'protection') E.prot = { base: Number(this.e.base) || 0, per: Number(this.e.per) || 0 };
      else if (eff === 'knockback') E.kb = { base: Number(this.e.base) || 0, per: Number(this.e.per) || 0 };
      else E.dmg = { base: Number(this.e.base) || 0, per: Number(this.e.per) || 0 };
      if (typeof ENCH !== 'undefined') ENCH[E.key] = Object.assign({ weight: 5, anvil: 2, ex: new Set(), sup: new Set(this.e.sup.map((k) => itId(k)).filter((v) => v != null)), max: this.e.max, custom: true }, E);
      held.e = [...(held.e || []).filter(([k]) => k !== E.key), [E.key, Math.min(this.e.max, 1)]];
      this.note = '已给' + (eff === 'protection' ? '盔甲' : '主手') + '附上 ' + (this.e.cn || E.key) + ' I'; this.noteColor = '#55FF55'; Sound.click(); this.layout();
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, cx = u.w / 2, nar = !!this.narrow;
      const eff = this.e.effect || 'damage';
      const baseLbl = eff === 'damage' ? '基础加伤' : eff === 'protection' ? '基础减伤' : '基础击退';
      const ry = this.rowY || { max: 88, base: 112, per: 136 };
      for (const [k, y] of [['max', ry.max], ['base', ry.base], ['per', ry.per]]) {
        const lbl = k === 'max' ? '最高等级' : k === 'base' ? baseLbl : '每级再加';
        const val = k === 'max' ? (this.e.max | 0) : Number(this.e[k]).toFixed(1);
        TX(c, nar ? fitText(lbl + '：' + val, 128) : (lbl + '：' + val), nar ? 6 : cx - 118, y + (nar ? 6 : 4), '#FFFFFF');
        for (const [b, t] of [[this.minus[k], '-'], [this.plus[k], '+']]) {
          c.fillStyle = '#2a2a2a'; c.fillRect(b.x, b.y, b.w, b.h);
          c.strokeStyle = '#8a8a8a'; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
          TC(c, t, b.x + b.w / 2, b.y + (b.h > 16 ? 6 : 4), '#FFFFFF');
        }
      }
      c.fillStyle = '#222222'; c.fillRect(this.effectBtn.x, this.effectBtn.y, this.effectBtn.w, this.effectBtn.h);
      c.strokeStyle = '#777777'; c.strokeRect(this.effectBtn.x + 0.5, this.effectBtn.y + 0.5, this.effectBtn.w - 1, this.effectBtn.h - 1);
      TC(c, '效果：' + this.effectName() + '（点这里切换）', this.effectBtn.x + this.effectBtn.w / 2, this.effectBtn.y + (nar ? 6 : 4), '#FFFF55');
      const formula = eff === 'damage' ? '伤害 = 基础加伤 + 每级再加 ×（等级-1）；附魔会显示在物品说明里'
        : eff === 'protection' ? '减伤点 = 基础减伤 + 每级再加 ×（等级-1）；1 点约 4% 减伤'
          : '击退 = 基础击退 + 每级再加 ×（等级-1）；数值越大击退越远';
      if (nar) {
        const cut = formula.indexOf('；'), one = cut > 0 ? formula.slice(0, cut) : formula, two = cut > 0 ? formula.slice(cut + 1) : '';
        TC(c, fitText(one, u.w - 12), cx, 220, '#A0A0A0');
        if (two) TC(c, fitText(two, u.w - 12), cx, 233, '#A0A0A0');
        if (this.note) TC(c, fitText(this.note, u.w - 12), cx, 250, this.noteColor);
      } else if (this.small) {
        const cut = formula.indexOf('；');
        const one = cut > 0 ? formula.slice(0, cut) : formula;
        TC(c, fitText(this.note || one, u.w - 16), cx, 146, this.note ? this.noteColor : '#A0A0A0');
      } else {
        const fy = 184;
        if (u.w < 420) {
          const cut = formula.indexOf('；');
          TC(c, cut > 0 ? formula.slice(0, cut + 1) : formula, cx, fy, '#A0A0A0');
          if (cut > 0) TC(c, formula.slice(cut + 1), cx, fy + 13, '#A0A0A0');
        } else TC(c, formula, cx, fy, '#A0A0A0');
        if (this.note) TC(c, this.note, cx, u.h < 300 ? u.h - 36 : u.h - 44, this.noteColor);
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      if (ui.hit(this.effectBtn, mx, my)) {
        const a = ['damage', 'protection', 'knockback'];
        this.e.effect = a[(a.indexOf(this.e.effect || 'damage') + 1) % a.length];
        const armorSup = this.e.sup.some((k) => /helmet|chestplate|leggings|boots/.test(k));
        if (this.e.effect === 'protection' && !armorSup) this.e.sup = ENCH_SUP[3][1].slice();
        if (this.e.effect !== 'protection' && armorSup) this.e.sup = ENCH_SUP[0][1].slice();
        Sound.click(); this.layout(); return true;
      }
      const set = (k, d, mn, mx) => { this.e[k] = Math.max(mn, Math.min(mx, Math.round((Number(this.e[k]) + d) * 10) / 10)); Sound.click(); return true; };
      if (ui.hit(this.minus.max, mx, my)) return set('max', -1, 1, 5);
      if (ui.hit(this.plus.max, mx, my)) return set('max', 1, 1, 5);
      if (ui.hit(this.minus.base, mx, my)) return set('base', -0.5, 0, 20);
      if (ui.hit(this.plus.base, mx, my)) return set('base', 0.5, 0, 20);
      if (ui.hit(this.minus.per, mx, my)) return set('per', -0.5, 0, 20);
      if (ui.hit(this.plus.per, mx, my)) return set('per', 0.5, 0, 20);
      return false;
    }
  }

  // ---- 伤害类型 ----
  class DamageTypeDevScreen extends MenuScreen {
    constructor(game, back, d) {
      super(game, '伤害类型');
      this.backScreen = back; this.d = d;
      if (this.d.exh == null) this.d.exh = 0.1;
      if (!this.d.msg) this.d.msg = '被数据包的力量击倒';
      if (!this.d.scaling) this.d.scaling = 'when_caused_by_living_non_player';
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editName() { this.game.ui.open(new DevTextScreen(this.game, this, '伤害类型 ID（英文）', this.d.name || '', (v) => { this.d.name = devId(v, this.d.name || 'my_damage'); this.layout(); })); }
    editMsg() { this.game.ui.open(new DevTextScreen(this.game, this, '死亡提示（会接在“玩家”后面）', this.d.msg || '', (v) => { this.d.msg = v; this.layout(); })); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, gap = 4;
      const nar = u.w < 320; this.narrow = nar;
      if (nar) {
        // 手机竖屏：ID/死亡提示整行，饥饿消耗 -/+ 靠右，其他按钮整行，底部三个按钮一排
        this.minus = { x: u.w - 54, y: 94, w: 22, h: 20 }; this.plus = { x: u.w - 28, y: 94, w: 22, h: 20 };
        const by = u.h - 30, bw = Math.floor((u.w - 12 - gap * 2) / 3), x0 = 6;
        this.widgets = [
          { x: x0, y: by, w: bw, h: 20, gold: true, label: '保存', onClick: () => this.save() },
          { x: x0 + bw + gap, y: by, w: bw, h: 20, label: '删除', onClick: () => this.remove() },
          { x: x0 + (bw + gap) * 2, y: by, w: bw, h: 20, label: '返回', onClick: () => this.back() },
          { x: 6, y: 32, w: u.w - 12, h: 18, label: () => 'ID：' + (this.d.name || '（点这里改）'), onClick: () => this.editName() },
          { x: 6, y: 54, w: u.w - 12, h: 18, label: () => '死亡提示：' + (this.d.msg || '（点这里改）'), onClick: () => this.editMsg() },
          { x: 6, y: 128, w: u.w - 12, h: 20, label: () => '计分方式：' + this.scalingName() + '（点这里切换）', onClick: () => { const a = ['never', 'when_caused_by_living_non_player', 'always']; this.d.scaling = a[(a.indexOf(this.d.scaling) + 1) % a.length]; this.layout(); } },
        ];
        return;
      }
      const by = u.h - 32, bw = 86;
      this.minus = { x: cx + 40, y: 96, w: 20, h: 15 }; this.plus = { x: cx + 130, y: 96, w: 20, h: 15 };
      this.widgets = [
        { x: Math.round(cx - bw * 1.5 - gap), y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() },
        { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: Math.round(cx + bw / 2 + gap), y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
        { x: 20, y: 36, w: Math.min(340, u.w - 40), h: 16, label: () => 'ID：' + (this.d.name || '（点这里改）'), onClick: () => this.editName() },
        { x: 20, y: 56, w: Math.min(340, u.w - 40), h: 16, label: () => '死亡提示：' + (this.d.msg || '（点这里改）'), onClick: () => this.editMsg() },
        { x: cx - 120, y: 124, w: 240, h: 18, label: () => '计分方式：' + this.d.scaling, onClick: () => { const a = ['never', 'when_caused_by_living_non_player', 'always']; this.d.scaling = a[(a.indexOf(this.d.scaling) + 1) % a.length]; this.layout(); } },
      ];
    }
    scalingName() { return ({ never: '从不', when_caused_by_living_non_player: '非玩家生物造成时', always: '总是' })[this.d.scaling] || this.d.scaling; }
    save() {
      if (!this.d.name) this.d.name = uniqueName(DEV.damageTypes, 'my_damage');
      if (!DEV.damageTypes.includes(this.d)) DEV.damageTypes.push(this.d);
      this.note = '已记下：/damage @s 1 ' + this.d.name; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.damageTypes.indexOf(this.d); if (i >= 0) DEV.damageTypes.splice(i, 1); this.back(); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, cx = u.w / 2, nar = !!this.narrow;
      TX(c, fitText('死亡提示会显示成：玩家' + (this.d.msg || '…'), u.w - 12), nar ? 6 : 20, 82, '#A0A0A0');
      TX(c, nar ? fitText('饥饿消耗：' + Number(this.d.exh).toFixed(1), 126) : ('饥饿消耗：' + Number(this.d.exh).toFixed(1)), nar ? 6 : cx - 118, nar ? 100 : 100, '#FFFFFF');
      for (const [b, t] of [[this.minus, '-'], [this.plus, '+']]) {
        c.fillStyle = '#2a2a2a'; c.fillRect(b.x, b.y, b.w, b.h);
        c.strokeStyle = '#8a8a8a'; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
        TC(c, t, b.x + b.w / 2, b.y + (b.h > 16 ? 6 : 4), '#FFFFFF');
      }
      if (this.note) TC(c, nar ? fitText(this.note, u.w - 12) : this.note, nar ? cx : cx, this.narrow ? 164 : (u.h < 215 ? 113 : u.h - 44), this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      if (ui.hit(this.minus, mx, my)) { this.d.exh = Math.max(0, Math.round((this.d.exh - 0.1) * 10) / 10); Sound.click(); return true; }
      if (ui.hit(this.plus, mx, my)) { this.d.exh = Math.min(1, Math.round((this.d.exh + 0.1) * 10) / 10); Sound.click(); return true; }
      return false;
    }
  }

  // ---- 超平坦预设 ----
  const FLAT_DEFAULT = () => [{ id: (typeof BID !== 'undefined' && BID.bedrock != null) ? BID.bedrock : 6, n: 1 }, { id: (typeof BID !== 'undefined' && BID.dirt != null) ? BID.dirt : 3, n: 2 }, { id: (typeof BID !== 'undefined' && BID.grass_block != null) ? BID.grass_block : 2, n: 1 }];
  class FlatPresetDevScreen extends MenuScreen {
    constructor(game, back, f) {
      super(game, '超平坦预设');
      this.backScreen = back; this.f = f;
      if (!this.f.layers || !this.f.layers.length) this.f.layers = FLAT_DEFAULT();
      if (!this.f.biome) this.f.biome = 'plains';
      if (!this.f.opts) this.f.opts = {};
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editName() { this.game.ui.open(new DevTextScreen(this.game, this, '预设 ID（英文）', this.f.name || '', (v) => { this.f.name = devId(v, this.f.name || 'my_flat'); this.layout(); })); }
    editCn() { this.game.ui.open(new DevTextScreen(this.game, this, '创建世界时显示的名字', this.f.cn || '', (v) => { this.f.cn = v; this.layout(); })); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, gap = 4;
      const nar = u.w < 320; this.narrow = nar;
      const small = u.h < 215 || nar; this.small = small;
      const by = u.h - (small ? 24 : 32);
      const bw = Math.min(86, Math.floor((u.w - 16 - gap * 3) / 4));
      const bx0 = Math.round((u.w - (bw * 4 + gap * 3)) / 2);
      this.hits = []; this.rowRects = null;
      if (small) {
        // 短屏/手机竖屏：ID/名字按钮上移，层列表固定行高 15；竖屏一列放得下 8 层，横屏短屏超过 4 层分两列
        this.top = 68; this.rowH = 15;
        const n = this.f.layers.length, cols = nar ? 1 : (n <= 4 ? 1 : 2), gapX = 6;
        const colW = cols === 1 ? (nar ? u.w - 16 : Math.min(292, u.w - 16)) : Math.floor((u.w - 16 - gapX) / 2);
        const x0 = Math.round((u.w - (cols * colW + (cols - 1) * gapX)) / 2);
        this.rowRects = [];
        for (let i = 0; i < n; i++) {
          const col = i % cols, row = (i / cols) | 0;
          const x = x0 + col * (colW + gapX), y = this.top + row * this.rowH;
          this.rowRects.push({ x, y, w: colW, h: 14 });
          this.hits.push({ i, kind: 'dec', x, y: y - 2, w: 15, h: 14 });
          this.hits.push({ i, kind: 'inc', x: x + colW - 15, y: y - 2, w: 15, h: 14 });
          this.hits.push({ i, kind: 'pick', x: x + 15, y: y - 2, w: colW - 30, h: 14 });
        }
        const rows = Math.ceil(n / cols);
        this.biomeRect = nar ? { x: 8, y: this.top + rows * this.rowH + 2, w: u.w - 16, h: 17 } : { x: Math.round(cx - 120), y: 129, w: 240, h: 17 };
        this.widgets = [
          { x: bx0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() },
          { x: bx0 + (bw + gap), y: by, w: bw, h: 18, label: '加一层', enabled: this.f.layers.length < 8, onClick: () => { this.f.layers.push({ id: (typeof BID !== 'undefined' && BID.stone != null) ? BID.stone : 1, n: 1 }); this.layout(); } },
          { x: bx0 + (bw + gap) * 2, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
          { x: bx0 + (bw + gap) * 3, y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
          { x: 20, y: 30, w: Math.min(300, u.w - 40), h: 16, label: () => 'ID：' + (this.f.name || '（点这里改）'), onClick: () => this.editName() },
          { x: 20, y: 47, w: Math.min(300, u.w - 40), h: 16, label: () => '名字：' + (this.f.cn || '（点这里改）'), onClick: () => this.editCn() },
        ];
        return;
      }
      this.rowH = Math.max(11, Math.min(17, Math.floor((u.h - 150) / Math.max(1, this.f.layers.length)))); this.top = 82;
      for (let i = 0; i < this.f.layers.length; i++) {
        const y = this.top + i * this.rowH;
        this.hits.push({ i, kind: 'dec', x: cx - 142, y, w: 17, h: Math.max(10, this.rowH - 3) });
        this.hits.push({ i, kind: 'inc', x: cx + 122, y, w: 17, h: Math.max(10, this.rowH - 3) });
        this.hits.push({ i, kind: 'pick', x: cx - 121, y, w: 240, h: Math.max(10, this.rowH - 3) });
      }
      this.widgets = [
        { x: Math.round(cx - bw * 2 - gap * 1.5), y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() },
        { x: Math.round(cx - bw - gap / 2), y: by, w: bw, h: 18, label: '加一层', enabled: this.f.layers.length < 8, onClick: () => { this.f.layers.push({ id: (typeof BID !== 'undefined' && BID.stone != null) ? BID.stone : 1, n: 1 }); this.layout(); } },
        { x: Math.round(cx + gap / 2), y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: Math.round(cx + bw + gap * 1.5), y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
        { x: 20, y: 36, w: Math.min(300, u.w - 40), h: 16, label: () => 'ID：' + (this.f.name || '（点这里改）'), onClick: () => this.editName() },
        { x: 20, y: 56, w: Math.min(300, u.w - 40), h: 16, label: () => '名字：' + (this.f.cn || '（点这里改）'), onClick: () => this.editCn() },
      ];
    }
    save() {
      if (!this.f.name) this.f.name = uniqueName(DEV.flatPresets, 'my_flat');
      if (!this.f.cn) this.f.cn = this.f.name;
      if (!DEV.flatPresets.includes(this.f)) DEV.flatPresets.push(this.f);
      this.note = '已记下：创建世界 → 超平坦自定义 → 预设 里选「' + this.f.cn + '」'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.flatPresets.indexOf(this.f); if (i >= 0) DEV.flatPresets.splice(i, 1); this.back(); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, cx = u.w / 2;
      const bk = (typeof flatBiomeId === 'function') ? flatBiomeId(this.f.biome) : this.f.biome;
      if (this.small && this.rowRects) {
        for (let i = 0; i < this.f.layers.length; i++) {
          const l = this.f.layers[i], r = this.rowRects[i];
          c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(r.x, r.y - 2, r.w, r.h);
          const it = (typeof blockItemId === 'function') ? blockItemId(l.id) : null;
          if (it) { try { ui.drawItem({ id: it, count: 1 }, r.x + 1, r.y - 3); } catch (e) { } }
          TX(c, fitText((i + 1) + '. ' + ((BLOCKS[l.id] && BLOCKS[l.id].cn) || ('方块 ' + l.id)) + ' × ' + l.n, r.w - 22), r.x + 20, r.y, '#FFFFFF');
        }
      } else {
        for (let i = 0; i < this.f.layers.length; i++) {
          const l = this.f.layers[i], y = this.top + i * this.rowH;
          c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(cx - 142, y - 2, 292, 15);
          const it = (typeof blockItemId === 'function') ? blockItemId(l.id) : null;
          if (it) { try { ui.drawItem({ id: it, count: 1 }, cx - 140, y - 2); } catch (e) { } }
          TX(c, (i + 1) + '. ' + ((BLOCKS[l.id] && BLOCKS[l.id].cn) || ('方块 ' + l.id)) + ' × ' + l.n, cx - 120, y, '#FFFFFF');
        }
      }
      const bcn = (typeof flatBiomeChoiceName === 'function') ? flatBiomeChoiceName(bk) : ((typeof FLAT_BIOME_LIST !== 'undefined' && FLAT_BIOME_LIST.find((x) => x[0] === bk)) ? FLAT_BIOME_LIST.find((x) => x[0] === bk)[1] : this.f.biome);
      if (this.small) {
        const ty = this.biomeRect ? this.biomeRect.y + 2 : 131;
        TC(c, fitText('当前生物群系：' + bcn + '（点按钮切换）', u.w - 16), cx, ty, '#FFFFFF');
        if (this.note) TC(c, fitText(this.note, u.w - 16), cx, ty + 12, this.noteColor);
      } else {
        TC(c, '当前生物群系：' + bcn + '（点按钮切换）', cx, this.top + this.f.layers.length * this.rowH + 6, '#FFFFFF');
        if (this.note) TC(c, this.note, cx, u.h - 44, this.noteColor);
      }
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (const h of this.hits) {
        if (mx >= h.x && mx < h.x + h.w && my >= h.y && my < h.y + h.h) {
          const l = this.f.layers[h.i]; Sound.click();
          if (h.kind === 'dec') { l.n--; if (l.n <= 0 && this.f.layers.length > 1) this.f.layers.splice(h.i, 1); }
          else if (h.kind === 'inc') l.n = Math.min(64, l.n + 1);
          else { this.game.ui.open(new BlockPickerScreen(this.game, this, h.i)); return true; }
          this.layout(); return true;
        }
      }
      const bk = (typeof flatBiomeId === 'function') ? flatBiomeId(this.f.biome) : this.f.biome;
      const bioList = (typeof flatBiomeChoices === 'function') ? flatBiomeChoices() : (typeof FLAT_BIOME_LIST !== 'undefined' ? FLAT_BIOME_LIST : []);
      const bi = bioList.findIndex((x) => x[0] === bk);
      const by = this.top + this.f.layers.length * this.rowH;
      const br = this.small && this.biomeRect ? this.biomeRect : { x: ui.w / 2 - 90, y: by, w: 180, h: 16 };
      if (mx >= br.x && mx < br.x + br.w && my >= br.y && my < br.y + br.h) {
        if (bioList.length) {
          const nk = bioList[(bi + 1) % bioList.length][0];
          this.f.biome = (typeof flatBiomeVanilla === 'function') ? flatBiomeVanilla(nk) : nk;
          this.layout();
        }
        return true;
      }
      return false;
    }
  }

  // ---- 自定义群系（天空 / 雾 / 水 / 草 / 树叶颜色；超平坦和超平坦预设里可选） ----
  const BIOME_COLORS = [
    ['sky', '天空', '#78a7ff'], ['fog', '雾', '#c0d8ff'], ['water', '水', '#3f76e4'],
    ['waterFog', '水下雾', '#050533'], ['grass', '草', '#7cbd6b'], ['foliage', '树叶', '#59ae30']
  ];
  class BiomeDevScreen extends MenuScreen {
    constructor(game, back, b) {
      super(game, '自定义群系');
      this.backScreen = back; this.b = b;
      if (b.temp == null) b.temp = 0.5;
      if (b.down == null) b.down = 0.5;
      for (const [k, , d] of BIOME_COLORS) if (!b[k]) b[k] = d;
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editId() { this.game.ui.open(new DevTextScreen(this.game, this, '群系 ID（英文）', this.b.name || '', (v) => { this.b.name = devId(v, this.b.name || 'my_biome'); this.layout(); })); }
    editCn() { this.game.ui.open(new DevTextScreen(this.game, this, '游戏里显示的名字', this.b.cn || '', (v) => { this.b.cn = v; this.layout(); })); }
    editColor(k, label) {
      const cur = this.b[k] || '';
      this.game.ui.open(new DevTextScreen(this.game, this, label + '颜色（#RRGGBB）', cur, (v) => {
        const m = String(v || '').trim().match(/^#?([0-9a-fA-F]{6})$/);
        if (m) this.b[k] = '#' + m[1].toLowerCase();
        this.layout();
      }));
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
      this.narrow = nar; this.small = u.h < 235 || nar;
      const by = u.h - (nar ? 24 : 32), gap = 4, bw = Math.min(78, Math.floor((u.w - 16 - gap * 3) / 4));
      const bx0 = Math.round((u.w - (bw * 4 + gap * 3)) / 2);
      const W = [{ x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() }];
      if (nar) {
        W.push({ x: 8, y: 30, w: u.w - 16, h: 16, label: () => 'ID：' + (this.b.name || '（点这里改）'), onClick: () => this.editId() });
        W.push({ x: 8, y: 48, w: u.w - 16, h: 16, label: () => '名字：' + (this.b.cn || '（点这里改）'), onClick: () => this.editCn() });
        const hw = Math.floor((u.w - 20) / 2);
        W.push({ x: 8, y: 66, w: hw, h: 15, label: () => '温度：' + this.b.temp, tip: ['越高草色越暖'], onClick: () => { this.b.temp = ((Number(this.b.temp) || 0) + 0.5) % 2.5; this.layout(); } });
        W.push({ x: 12 + hw, y: 66, w: hw, h: 15, label: () => '湿度：' + this.b.down, tip: ['影响默认草/树叶色'], onClick: () => { this.b.down = ((Number(this.b.down) || 0) + 0.25) % 1.25; this.layout(); } });
        BIOME_COLORS.forEach(([k, lbl, d], i) => {
          const x = 8 + (i % 2) * (hw + 4), y = 86 + Math.floor(i / 2) * 18;
          W.push({ x, y, w: hw, h: 15, swatch: this.b[k] || d, label: lbl + ' ' + (this.b[k] || d), onClick: () => this.editColor(k, lbl) });
        });
        W.push({ x: bx0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() });
        W.push({ x: bx0 + bw + gap, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() });
        this.widgets = W; return;
      }
      const top = Math.max(84, Math.floor(u.h * 0.22));
      W.push({ x: 20, y: 32, w: Math.min(280, u.w - 40), h: 16, label: () => 'ID：' + (this.b.name || '（点这里改）'), onClick: () => this.editId() });
      W.push({ x: 20, y: 50, w: Math.min(280, u.w - 40), h: 16, label: () => '名字：' + (this.b.cn || '（点这里改）'), onClick: () => this.editCn() });
      const mw = 132, mx0 = Math.round(cx - mw - gap / 2);
      W.push({ x: mx0, y: top, w: mw, h: 16, label: () => '温度：' + this.b.temp, tip: ['点一下 +0.5；越高草/树叶默认越暖'], onClick: () => { this.b.temp = ((Number(this.b.temp) || 0) + 0.5) % 2.5; this.layout(); } });
      W.push({ x: Math.round(cx + gap / 2), y: top, w: mw, h: 16, label: () => '湿度：' + this.b.down, tip: ['点一下 +0.25；影响默认草/树叶色'], onClick: () => { this.b.down = ((Number(this.b.down) || 0) + 0.25) % 1.25; this.layout(); } });
      BIOME_COLORS.forEach(([k, lbl, d], i) => {
        const x = mx0 + (i % 2) * (mw + gap), y = top + 22 + Math.floor(i / 2) * 21;
        W.push({ x, y, w: mw, h: 16, swatch: this.b[k] || d, label: lbl + ' ' + (this.b[k] || d), onClick: () => this.editColor(k, lbl) });
      });
      W.push({ x: bx0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() });
      W.push({ x: bx0 + bw + gap, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() });
      this.widgets = W;
    }
    save() {
      if (!this.b.name) this.b.name = uniqueName(DEV.biomes, 'my_biome');
      if (!this.b.cn) this.b.cn = this.b.name;
      if (!DEV.biomes.includes(this.b)) DEV.biomes.push(this.b);
      this.note = '已记下：创建世界 → 超平坦自定义 → 生物群系 里选「' + this.b.cn + '」；也可以做进超平坦预设'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.biomes.indexOf(this.b); if (i >= 0) DEV.biomes.splice(i, 1); this.back(); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.narrow;
      for (const wd of this.widgets || []) if (wd.swatch) {
        const m = String(wd.swatch).match(/^#?([0-9a-fA-F]{6})$/); if (!m) continue;
        c.fillStyle = '#' + m[1]; c.fillRect(wd.x + 2, wd.y + 2, Math.min(14, wd.w - 4), wd.h - 4);
        c.strokeStyle = 'rgba(0,0,0,0.5)'; c.strokeRect(wd.x + 2.5, wd.y + 2.5, Math.min(14, wd.w - 4) - 1, wd.h - 5);
      }
      const note = this.note || '颜色支持 #RRGGBB；保存后回上一页点“保存并启用”才生效';
      TC(c, fitText(note, u.w - 16), u.w / 2, nar ? u.h - 22 : u.h - 46, this.note ? this.noteColor : '#909090');
    }
  }

  // ---- 自定义维度（维度类型 + flat / 主世界噪声生成器；保存后导出 dimension_type + dimension JSON） ----
  class DimensionDevScreen extends MenuScreen {
    constructor(game, back, d) {
      super(game, '自定义维度');
      this.backScreen = back; this.d = d;
      if (d.effects == null) d.effects = 'overworld';
      if (d.fixedTime === undefined) d.fixedTime = null;
      if (d.ambient == null) d.ambient = d.effects === 'the_nether' ? 0.1 : 0;
      if (d.skylight == null) d.skylight = d.effects === 'overworld';
      if (d.natural == null) d.natural = d.effects === 'overworld';
      if (d.bedWorks == null) d.bedWorks = d.effects === 'overworld';
      if (d.gen == null) d.gen = 'flat';
      if (!d.layers || !d.layers.length) d.layers = JSON.parse(JSON.stringify(FLAT_DEFAULT()));
      if (!d.biome) d.biome = 'minecraft:plains';
      if (!d.opts) d.opts = { vegetation: true, lakes: false, lavaLakes: false };
      if (d.opts.vegetation == null) d.opts.vegetation = true;
      if (!d.preset) d.preset = 'overworld';
      if (d.noiseBiome == null) d.noiseBiome = '';
      this.layers = d.layers;
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    editId() { this.game.ui.open(new DevTextScreen(this.game, this, '维度 ID（英文）', this.d.name || '', (v) => { this.d.name = devId(v, this.d.name || 'my_dim'); this.layout(); })); }
    editCn() { this.game.ui.open(new DevTextScreen(this.game, this, '进入该维度时的显示名', this.d.cn || '', (v) => { this.d.cn = v; this.layout(); })); }
    cycleEffects() {
      const i = DIM_EFFECTS.findIndex((x) => x[0] === this.d.effects);
      this.d.effects = DIM_EFFECTS[(i + 1) % DIM_EFFECTS.length][0];
      const ov = this.d.effects === 'overworld';
      this.d.skylight = ov; this.d.natural = ov; this.d.bedWorks = ov;
      this.d.ambient = this.d.effects === 'the_nether' ? 0.1 : 0;
      this.layout();
    }
    cycleTime() { const i = DIM_TIMES.findIndex((x) => x[0] === (this.d.fixedTime == null ? null : Number(this.d.fixedTime))); this.d.fixedTime = DIM_TIMES[(i + 1) % DIM_TIMES.length][0]; this.layout(); }
    cycleAmbient() { const cur = Number(this.d.ambient) || 0; let i = DIM_AMB.indexOf(cur); this.d.ambient = DIM_AMB[(i + 1) % DIM_AMB.length]; this.layout(); }
    cyclePreset() { const i = DIM_PRESETS.findIndex((x) => x[0] === this.d.preset); this.d.preset = DIM_PRESETS[(i + 1) % DIM_PRESETS.length][0]; this.layout(); }
    cycleBiome(which) {
      const list = dimBiomeList(), cur = which === 'noise' ? this.d.noiseBiome : this.d.biome;
      const i = list.findIndex((x) => x[0] === cur);
      if (which === 'noise') {
        if (!cur) this.d.noiseBiome = list.length ? list[0][0] : '';
        else if (i < 0 || i >= list.length - 1) this.d.noiseBiome = '';
        else this.d.noiseBiome = list[i + 1][0];
      } else this.d.biome = list.length ? list[(i + 1) % list.length][0] : 'minecraft:plains';
      this.layout();
    }
    layout() {
      const u = this.game.ui, nar = u.w < 320, vsh = u.h < 190, gap = 4;
      this.narrow = nar; this.small = vsh;
      const W = [{ x: 8, y: 8, w: 42, h: 16, label: '返回', onClick: () => this.back() }];
      const addGrid = (startY, cols, items, rowH) => {
        const colW = Math.floor((u.w - 16 - (cols - 1) * gap) / cols);
        items.forEach((it, i) => {
          if (!it) return;
          W.push({ x: 8 + (i % cols) * (colW + gap), y: startY + Math.floor(i / cols) * rowH, w: colW, h: rowH - 2, label: it[0], onClick: it[1], enabled: it[2] === undefined ? true : it[2] });
        });
      };
      const ctl1 = [
        [() => '环境：' + dimEffName(this.d.effects), () => this.cycleEffects()],
        [() => '时间：' + dimTimeName(this.d.fixedTime), () => this.cycleTime()],
        [() => '环境光：' + (Number(this.d.ambient) || 0), () => this.cycleAmbient()],
        [() => '天空光：' + (this.d.skylight ? '开' : '关'), () => { this.d.skylight = !this.d.skylight; this.layout(); }],
      ];
      const ctl2 = [
        [() => '自然生成：' + (this.d.natural ? '开' : '关'), () => { this.d.natural = !this.d.natural; this.layout(); }],
        [() => '床可睡：' + (this.d.bedWorks ? '开' : '关'), () => { this.d.bedWorks = !this.d.bedWorks; this.layout(); }],
      ];
      const genCtl = [];
      if (this.d.gen === 'noise') {
        ctl2.push([() => '噪声：' + dimPresetName(this.d.preset), () => this.cyclePreset()]);
        ctl2.push([() => '固定群系：' + (this.d.noiseBiome ? dimBiomeName(this.d.noiseBiome) : '默认'), () => this.cycleBiome('noise')]);
      } else {
        ctl2.push([() => '水湖：' + (this.d.opts.lakes ? '开' : '关'), () => { this.d.opts.lakes = !this.d.opts.lakes; this.layout(); }]);
        ctl2.push([() => '岩浆湖：' + (this.d.opts.lavaLakes ? '开' : '关'), () => { this.d.opts.lavaLakes = !this.d.opts.lavaLakes; this.layout(); }]);
        genCtl.push([() => '群系：' + dimBiomeName(this.d.biome), () => this.cycleBiome('flat')]);
        genCtl.push([() => '植被：' + (this.d.opts.vegetation ? '开' : '关'), () => { this.d.opts.vegetation = !this.d.opts.vegetation; this.layout(); }]);
        genCtl.push([() => '加一层', () => { if (this.d.layers.length < 8) { this.d.layers.push({ id: (typeof BID !== 'undefined' && BID.stone != null) ? BID.stone : 1, n: 1 }); this.layout(); } }, this.d.layers.length < 8]);
      }
      if (nar) {
        W.push({ x: 8, y: 26, w: u.w - 16, h: 15, label: () => 'ID：' + (this.d.name || '（点这里改）'), onClick: () => this.editId() });
        W.push({ x: 8, y: 43, w: u.w - 16, h: 15, label: () => '名字：' + (this.d.cn || '（点这里改）'), onClick: () => this.editCn() });
        W.push({ x: 8, y: 60, w: u.w - 16, h: 15, label: () => '生成器：' + (this.d.gen === 'noise' ? '噪声地形' : '超平坦') + '（点切换）', onClick: () => { this.d.gen = this.d.gen === 'noise' ? 'flat' : 'noise'; this.layout(); } });
        const gs = 80, step = 18;
        addGrid(gs, 2, ctl1, step); addGrid(gs + step * 2, 2, ctl2, step);
        if (genCtl.length) addGrid(gs + step * 4, 2, genCtl, step);
        this.layTop = gs + step * (genCtl.length ? 4 + Math.ceil(genCtl.length / 2) : 4) + 2;
      } else {
        const tw = u.w - 54 - 8 - gap * 2;
        const wId = Math.floor(tw * 0.38), wCn = Math.floor(tw * 0.34), wGen = tw - wId - wCn;
        W.push({ x: 54, y: 8, w: wId, h: 16, label: () => 'ID：' + (this.d.name || '（点这里改）'), onClick: () => this.editId() });
        W.push({ x: 54 + wId + gap, y: 8, w: wCn, h: 16, label: () => '名字：' + (this.d.cn || '（点这里改）'), onClick: () => this.editCn() });
        W.push({ x: 54 + wId + wCn + gap * 2, y: 8, w: wGen, h: 16, label: () => '生成器：' + (this.d.gen === 'noise' ? '噪声' : '超平坦'), onClick: () => { this.d.gen = this.d.gen === 'noise' ? 'flat' : 'noise'; this.layout(); } });
        const gy = vsh ? 26 : 28, step = vsh ? 18 : 20;
        addGrid(gy, 4, ctl1, step); addGrid(gy + step, 4, ctl2, step);
        if (genCtl.length) addGrid(gy + step * 2, 4, genCtl, step);
        this.layTop = gy + step * (genCtl.length ? 3 : 2) + 4;
      }
      const by = u.h - (vsh ? 24 : 30), bw = Math.min(84, Math.floor((u.w - 16 - gap) / 2)), bx0 = Math.round((u.w - (bw * 2 + gap)) / 2);
      W.push({ x: bx0, y: by, w: bw, h: 18, gold: true, label: '保存', onClick: () => this.save() });
      W.push({ x: bx0 + bw + gap, y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() });
      this.by = by;
      const lw = Math.floor((u.w - 16 - gap) / 2), rows = Math.ceil(this.d.layers.length / 2);
      this.lw = lw; this.rowRects = []; this.layerHits = [];
      const avail = by - 14 - this.layTop;
      this.rowH = Math.max(12, Math.min(17, Math.floor(avail / Math.max(1, Math.min(4, rows)))));
      for (let i = 0; i < this.d.layers.length; i++) {
        const col = i % 2, row = Math.floor(i / 2), x = 8 + col * (lw + gap), y = this.layTop + row * this.rowH;
        this.rowRects.push({ x, y, w: lw, h: this.rowH - 3 });
        this.layerHits.push({ i, kind: 'dec', x, y: y - 2, w: 15, h: this.rowH - 2 });
        this.layerHits.push({ i, kind: 'inc', x: x + lw - 15, y: y - 2, w: 15, h: this.rowH - 2 });
        this.layerHits.push({ i, kind: 'pick', x: x + 15, y: y - 2, w: lw - 30, h: this.rowH - 2 });
      }
      this.widgets = W;
    }
    save() {
      if (!this.d.name) this.d.name = uniqueName(DEV.dimensions, 'my_dim');
      if (!this.d.cn) this.d.cn = this.d.name;
      if (!DEV.dimensions.includes(this.d)) DEV.dimensions.push(this.d);
      this.note = '已记下：保存并启用后，用 /tpdim ' + (DEV.ns || 'mypack') + ':' + this.d.name + ' 进入'; this.noteColor = '#55FF55';
      Sound.click(); this.layout();
    }
    remove() { const i = DEV.dimensions.indexOf(this.d); if (i >= 0) DEV.dimensions.splice(i, 1); this.back(); }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.narrow, cx = u.w / 2;
      if (this.d.gen === 'flat') {
        for (let i = 0; i < this.d.layers.length; i++) {
          const l = this.d.layers[i], r = this.rowRects[i]; if (!r) continue;
          c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(r.x, r.y, r.w, r.h);
          TX(c, '-', r.x + 4, r.y + 1, '#FFFFFF'); TX(c, '+', r.x + r.w - 10, r.y + 1, '#FFFFFF');
          let tx = r.x + 16, tw = r.w - 32;
          const it = (typeof blockItemId === 'function') ? blockItemId(l.id) : null;
          if (it && !nar) { try { ui.drawItem({ id: it, count: 1 }, r.x + 15, r.y - 1); } catch (e) { } tx += 16; tw -= 16; }
          TX(c, fitText((i + 1) + '. ' + ((BLOCKS[l.id] && BLOCKS[l.id].cn) || ('方块 ' + l.id)) + ' × ' + l.n, tw), tx, r.y + 1, '#FFFFFF');
        }
        if (!this.d.layers.length) TX(c, '还没有层，点“加一层”', 8, this.layTop, '#808080');
      } else {
        const y = this.layTop + 2;
        TX(c, fitText('噪声地形（主世界类 minecraft:noise）', u.w - 16), 8, y, '#FFFFFF');
        TX(c, fitText('噪声设置：' + dimPresetName(this.d.preset), u.w - 16), 8, y + 12, '#A0A0A0');
        TX(c, fitText('固定群系：' + (this.d.noiseBiome ? dimBiomeName(this.d.noiseBiome) : '默认（不固定，按种子随机）'), u.w - 16), 8, y + 24, '#A0A0A0');
        TX(c, fitText('导出时会写 dimension_type 与 dimension 两个 JSON', u.w - 16), 8, y + 36, '#808080');
      }
      const note = this.note || '保存后回上一页点“保存并启用”，再用 /tpdim 命名空间:ID 进入';
      TC(c, fitText(note, u.w - 16), cx, this.by - 12, this.note ? this.noteColor : '#909090');
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      if (this.d.gen !== 'flat') return false;
      for (const h of this.layerHits) {
        if (mx >= h.x && mx < h.x + h.w && my >= h.y && my < h.y + h.h) {
          const l = this.d.layers[h.i]; Sound.click();
          if (h.kind === 'dec') { l.n--; if (l.n <= 0 && this.d.layers.length > 1) this.d.layers.splice(h.i, 1); else if (l.n < 1) l.n = 1; }
          else if (h.kind === 'inc') l.n = Math.min(64, l.n + 1);
          else { this.game.ui.open(new BlockPickerScreen(this.game, this, h.i)); return true; }
          this.layout(); return true;
        }
      }
      return false;
    }
  }

  // ---- 注册表总入口 ----
  class RegistryHubScreen extends MenuScreen {
    constructor(game, back) {
      super(game, '更多注册表');
      this.backScreen = back; this.pauses = game.state === 'play'; this.titleY = 10;
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.backScreen); }
    onEsc() { this.back(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, cw = Math.min(190, (u.w - 50) / 2), gap = 10;
      const small = u.h < 215; this.small = small;
      let ch = small ? 46 : 56, vgap = small ? 6 : 12;
      const y0 = small ? 42 : 64, footY = small ? u.h - 22 : u.h - 40;
      // 注册表现在有 3 行（第 5 个“自定义群系”占整行），矮屏/手机自动压矮卡片避免盖住底部提示
      if (y0 + (ch + vgap) * 3 > footY - 4) {
        vgap = Math.min(vgap, 5);
        ch = Math.max(34, Math.floor((footY - 4 - y0 - vgap * 2) / 3));
      }
      this.hubCardH = ch;
      this.cards = [
        { x: cx - cw - gap / 2, y: y0, w: cw, h: ch, kind: 'imod' },
        { x: cx + gap / 2, y: y0, w: cw, h: ch, kind: 'ench' },
        { x: cx - cw - gap / 2, y: y0 + ch + vgap, w: cw, h: ch, kind: 'dmg' },
        { x: cx + gap / 2, y: y0 + ch + vgap, w: cw, h: ch, kind: 'flat' },
        { x: cx - cw - gap / 2, y: y0 + (ch + vgap) * 2, w: cw, h: ch, kind: 'biome' },
        { x: cx + gap / 2, y: y0 + (ch + vgap) * 2, w: cw, h: ch, kind: 'dim' },
      ];
      this.widgets = [{ x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() }];
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui;
      for (const cd of this.cards) {
        c.fillStyle = ui.hit(cd) ? '#2f4a2f' : '#222222'; c.fillRect(cd.x, cd.y, cd.w, cd.h);
        c.strokeStyle = ui.hit(cd) ? '#7fdc7f' : '#7a7a7a'; c.strokeRect(cd.x + 0.5, cd.y + 0.5, cd.w - 1, cd.h - 1);
        const t = cd.kind === 'imod' ? '+ 物品修改器' : cd.kind === 'ench' ? '+ 自定义附魔' : cd.kind === 'dmg' ? '+ 伤害类型' : cd.kind === 'flat' ? '+ 超平坦预设' : cd.kind === 'dim' ? '+ 自定义维度' : '+ 自定义群系';
        const s2 = cd.kind === 'imod' ? '改数量、耐久、名字' : cd.kind === 'ench' ? '加伤、减伤或击退' : cd.kind === 'dmg' ? '自己的死亡提示' : cd.kind === 'flat' ? '创建世界时可选' : cd.kind === 'dim' ? 'Flat / 噪声地形' : '天空 / 雾 / 水 / 草颜色';
        const short = this.small || (this.hubCardH || 56) < 52;
        const ty = short ? 6 : 10, sy = short ? 20 : 30, cy = short ? 32 : 42;
        TC(c, fitText(t, cd.w - 4), cd.x + cd.w / 2, cd.y + ty, '#FFFFFF');
        TC(c, fitText(s2, cd.w - 4), cd.x + cd.w / 2, cd.y + sy, '#A0A0A0');
        TC(c, '已有 ' + (cd.kind === 'imod' ? DEV.itemMods.length : cd.kind === 'ench' ? DEV.enchants.length : cd.kind === 'dmg' ? DEV.damageTypes.length : cd.kind === 'flat' ? DEV.flatPresets.length : cd.kind === 'dim' ? DEV.dimensions.length : DEV.biomes.length) + ' 个', cd.x + cd.w / 2, cd.y + cy, '#808080');
      }
      TC(c, fitText('做好后回上一页点“保存并启用”，再导出 zip 可以备份或分享', u.w - 16), u.w / 2, this.small ? u.h - 22 : u.h - 40, '#A0A0A0');
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (const cd of this.cards) {
        if (!ui.hit(cd, mx, my)) continue;
        Sound.click();
        if (cd.kind === 'imod') this.game.ui.open(new ItemModDevScreen(this.game, this, { name: '', op: 'count', value: 8, text: '' }));
        else if (cd.kind === 'ench') this.game.ui.open(new EnchantDevScreen(this.game, this, { name: '', cn: '', max: 3, base: 1, per: 0.5 }));
        else if (cd.kind === 'dmg') this.game.ui.open(new DamageTypeDevScreen(this.game, this, { name: '', msg: '', exh: 0.1 }));
        else if (cd.kind === 'flat') this.game.ui.open(new FlatPresetDevScreen(this.game, this, { name: '', cn: '' }));
        else if (cd.kind === 'dim') this.game.ui.open(new DimensionDevScreen(this.game, this, { name: '', cn: '', effects: 'overworld', gen: 'flat' }));
        else this.game.ui.open(new BiomeDevScreen(this.game, this, { name: '', cn: '', temp: 0.5, down: 0.5 }));
        return true;
      }
      return false;
    }
  }

  // ---- 主界面 ----
  class DataPackDevScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '数据包开发器');
      this.parent = parent;
      this.pauses = game.state === 'play'; this.titleY = 10;
      this.note = ''; this.noteColor = '#A0A0A0'; this.busy = ''; this.scroll = 0;
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
    say(t, bad) { this.note = t; this.noteColor = bad ? '#FF6060' : '#55FF55'; this.layout(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2, nar = u.w < 320 || u.h < 190, vsh = nar && u.h < 200;
      this.narrow = nar;
      const gap = 5, cardW = nar ? Math.floor((u.w - 8 - gap) / 2) : Math.min(160, Math.floor((u.w - 44 - gap * 3) / 4)), cardH = nar ? (vsh ? 24 : 30) : 44;
      const total = cardW * 4 + gap * 3, x0 = Math.round(cx - total / 2), y0 = nar ? (vsh ? 48 : 52) : 64;
      if (nar) {
        this.cards = [
          { x: 4, y: y0, w: cardW, h: cardH, kind: 'recipe' },
          { x: 4 + cardW + gap, y: y0, w: cardW, h: cardH, kind: 'tag' },
          { x: 4, y: y0 + cardH + gap, w: cardW, h: cardH, kind: 'fn' },
          { x: 4 + cardW + gap, y: y0 + cardH + gap, w: cardW, h: cardH, kind: 'more' },
        ];
      } else this.cards = [
        { x: x0, y: y0, w: cardW, h: cardH, kind: 'recipe' },
        { x: x0 + (cardW + gap), y: y0, w: cardW, h: cardH, kind: 'tag' },
        { x: x0 + (cardW + gap) * 2, y: y0, w: cardW, h: cardH, kind: 'fn' },
        { x: x0 + (cardW + gap) * 3, y: y0, w: cardW, h: cardH, kind: 'more' },
      ];
      const bw = 104, gap2 = 6, by = u.h - 32;
      if (nar) {
        const hw = Math.floor((u.w - 12) / 2), by2 = u.h - 26, by1 = by2 - 22;
        this.widgets = [
          { x: 4, y: by1, w: hw, h: 18, gold: true, label: () => (this.busy || '保存并启用'), enabled: !this.busy, onClick: () => this.save() },
          { x: u.w - 4 - hw, y: by1, w: hw, h: 18, label: '导出 zip', enabled: !this.busy, onClick: () => this.exportZip() },
          { x: 4, y: by2, w: u.w - 8, h: 18, label: '返回', onClick: () => this.back() },
        ];
        this.layoutNarrow = true; this.listTop = y0 + cardH * 2 + gap + (vsh ? 12 : 18); this.rowH = 19; this.listBottom = by1 - 4;
      } else {
        this.layoutNarrow = false;
        this.widgets = [
          { x: Math.round(cx - bw * 1.5 - gap2), y: by, w: bw, h: 18, gold: true, label: () => (this.busy || '保存并启用'), enabled: !this.busy, onClick: () => this.save() },
          { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: '导出 zip', enabled: !this.busy, onClick: () => this.exportZip() },
          { x: Math.round(cx + bw / 2 + gap2), y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
        ];
        this.listTop = y0 + cardH + 30;
        this.rowH = 19;
        this.listBottom = u.h - 62;
      }
      this.maxRows = Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
      const n = this.rows().length;
      if (this.scroll > Math.max(0, n - this.maxRows)) this.scroll = Math.max(0, n - this.maxRows);
    }
    addRecipe() { this.game.ui.open(new RecipeDevScreen(this.game, this, { name: '', grid: new Array(9).fill(null), out: { id: null, count: 1 }, shapeless: false })); }
    addTag() { this.game.ui.open(new TagDevScreen(this.game, this, { name: '', kind: 'block', keys: [] })); }
    addFn() { this.game.ui.open(new FnDevScreen(this.game, this, { name: '', lines: [] })); }
    addMore() { this.game.ui.open(new RegistryHubScreen(this.game, this)); }
    async save() {
      if (this.busy) return;
      const files = packFiles();
      if (files.length <= 1) { this.say('还是空的：先加一个配方、标签、函数或注册表', true); return; }
      this.busy = '正在保存…'; this.layout();
      try {
        const z = dpZip(files);
        const pack = await DataPacks.addZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength), DEV.name + '.zip');
        const st = pack.stats || {};
        this.busy = '';
        this.say('已保存并启用「' + DEV.name + '」：配方 ' + (st.recipes || 0) + '、方块标签 ' + (st.blockTags || 0) + '、函数 ' + (st.functions || 0) +
          '、物品修改器 ' + (st.itemModifiers || 0) + '、附魔 ' + (st.enchantments || 0) + '、伤害类型 ' + (st.damageTypes || 0) + '、超平坦预设 ' + (st.worldPresets || 0) + '、自定义群系 ' + (st.biomes || 0) + '、自定义维度 ' + (st.dimensions || 0));
        this.game.ui.message('数据包「' + DEV.name + '」已生效', '#55FF55');
      } catch (e) {
        this.busy = '';
        this.say('保存失败：' + (e && e.message ? e.message : e), true);
      }
    }
    async exportZip() {
      if (this.busy) return;
      const files = packFiles();
      if (files.length <= 1) { this.say('还是空的：先加内容再导出', true); return; }
      this.busy = '正在打包…'; this.layout();
      try {
        const z = dpZip(files);
        const pack = await DataPacks.addZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength), DEV.name + '.zip');
        const n = await DataPacks.exportPack(pack.name);
        this.busy = '';
        this.say(n ? ('已把 ' + n + ' 个文件打成 zip 下载') : '导出失败：包是空的');
      } catch (e) {
        this.busy = '';
        this.say('导出失败：' + (e && e.message ? e.message : e), true);
      }
    }
    removeAt(kind, i) { const list = kind === 'recipe' ? DEV.recipes : kind === 'tag' ? DEV.tags : kind === 'imod' ? DEV.itemMods : kind === 'ench' ? DEV.enchants : kind === 'dmg' ? DEV.damageTypes : kind === 'flat' ? DEV.flatPresets : kind === 'biome' ? DEV.biomes : kind === 'dim' ? DEV.dimensions : DEV.fns; list.splice(i, 1); Sound.click(); this.layout(); }
    editAt(kind, i) {
      if (kind === 'recipe') this.game.ui.open(new RecipeDevScreen(this.game, this, DEV.recipes[i]));
      else if (kind === 'tag') this.game.ui.open(new TagDevScreen(this.game, this, DEV.tags[i]));
      else if (kind === 'imod') this.game.ui.open(new ItemModDevScreen(this.game, this, DEV.itemMods[i]));
      else if (kind === 'ench') this.game.ui.open(new EnchantDevScreen(this.game, this, DEV.enchants[i]));
      else if (kind === 'dmg') this.game.ui.open(new DamageTypeDevScreen(this.game, this, DEV.damageTypes[i]));
      else if (kind === 'flat') this.game.ui.open(new FlatPresetDevScreen(this.game, this, DEV.flatPresets[i]));
      else if (kind === 'biome') this.game.ui.open(new BiomeDevScreen(this.game, this, DEV.biomes[i]));
      else if (kind === 'dim') this.game.ui.open(new DimensionDevScreen(this.game, this, DEV.dimensions[i]));
      else this.game.ui.open(new FnDevScreen(this.game, this, DEV.fns[i]));
    }
    rows() {
      const out = [];
      DEV.recipes.forEach((r, i) => out.push({ kind: 'recipe', i, text: '合成配方：' + summary(r) }));
      DEV.tags.forEach((t, i) => out.push({ kind: 'tag', i, text: (t.kind === 'item' ? '物品标签：' : '方块标签：') + (t.name || '（没名字）') + ' · ' + t.keys.length + ' 项' }));
      DEV.fns.forEach((f, i) => out.push({ kind: 'fn', i, text: '函数：' + (DEV.ns || 'mypack') + ':' + (f.name || '（没名字）') + ' · ' + f.lines.length + ' 行' }));
      DEV.itemMods.forEach((m, i) => out.push({ kind: 'imod', i, text: '物品修改器：' + (m.name || '（没名字）') + ' · ' + modOpName(m.op) }));
      DEV.enchants.forEach((e, i) => out.push({ kind: 'ench', i, text: '附魔：' + (e.name || '（没名字）') + ' · ' + (e.effect === 'protection' ? '减伤' : e.effect === 'knockback' ? '击退' : '加伤') + ' · 最高 ' + e.max + ' 级 · 每级 +' + Number(e.per || 0).toFixed(1) }));
      DEV.damageTypes.forEach((d, i) => out.push({ kind: 'dmg', i, text: '伤害类型：' + (d.name || '（没名字）') + ' · ' + (d.msg || '') }));
      DEV.flatPresets.forEach((f, i) => out.push({ kind: 'flat', i, text: '超平坦预设：' + (f.cn || f.name || '（没名字）') + ' · ' + (f.layers || []).length + ' 层' }));
      DEV.biomes.forEach((b, i) => out.push({ kind: 'biome', i, text: '自定义群系：' + (b.cn || b.name || '（没名字）') + ' · 天空 ' + (b.sky || '') + ' · 草 ' + (b.grass || '') }));
      DEV.dimensions.forEach((d, i) => out.push({ kind: 'dim', i, text: '自定义维度：' + (d.cn || d.name || '（没名字）') + ' · ' + (d.gen === 'noise' ? '噪声地形' : '超平坦') + ' · ' + dimEffName(d.effects) + ' · ' + dimTimeName(d.fixedTime) }));
      return out;
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui, nar = !!this.layoutNarrow, vsh = nar && u.h < 200;
      TX(c, '数据包名字', nar ? 8 : 20, vsh ? 22 : 30, '#C0C0C0');
      ui.showInput(nar ? 4 : 20, vsh ? 31 : 38, nar ? u.w - 8 : 220, 15, DEV.name, (v) => { if (v.trim()) DEV.name = v.trim(); this.layout(); }, { max: 40, onInput: (v) => { if (v.trim()) DEV.name = v.trim(); } });
      ui.drawInputText();
      if (!nar) TX(c, '（点这里改；命令名字空间 ' + (DEV.ns || 'mypack') + '）', 248, 44, '#909090');
      for (const cd of this.cards || []) {
        const on = ui.hit(cd);
        c.fillStyle = on ? '#2f4a2f' : '#222222';
        c.fillRect(cd.x, cd.y, cd.w, cd.h);
        c.strokeStyle = on ? '#7fdc7f' : '#7a7a7a';
        c.strokeRect(cd.x + 0.5, cd.y + 0.5, cd.w - 1, cd.h - 1);
        const t = cd.kind === 'recipe' ? '+ 合成配方' : cd.kind === 'tag' ? '+ 方块标签' : cd.kind === 'fn' ? '+ 函数' : '+ 注册表';
        if (nar) {
          const lo = cd.h < 28;
          TC(c, fitText(t, cd.w - 6), cd.x + cd.w / 2, cd.y + (lo ? 3 : 6), '#FFFFFF');
          const s2 = cd.kind === 'recipe' ? '点格子选材料' : cd.kind === 'tag' ? '给方块分个组' : cd.kind === 'fn' ? '拼几条命令' : '物品/附魔/维度';
          TC(c, fitText(s2, cd.w - 6), cd.x + cd.w / 2, cd.y + (lo ? 13 : 17), '#A0A0A0');
          continue;
        }
        TC(c, t, cd.x + cd.w / 2, cd.y + 10, '#FFFFFF');
        const s2 = cd.kind === 'recipe' ? '点格子选材料' : cd.kind === 'tag' ? '给方块分个组' : cd.kind === 'fn' ? '拼几条命令' : '物品/附魔/维度';
        const s3 = cd.kind === 'recipe' ? '做出新合成' : cd.kind === 'tag' ? '连锁挖掘能用' : cd.kind === 'fn' ? '一键全执行' : '超平坦预设/维度';
        TC(c, s2, cd.x + cd.w / 2, cd.y + 23, '#A0A0A0');
        TC(c, s3, cd.x + cd.w / 2, cd.y + 33, '#A0A0A0');
      }
      const hy = vsh ? this.listTop - 9 : this.listTop - 14;
      if (nar && this.note) TC(c, fitText(this.note, u.w - 8), u.w / 2, hy, this.noteColor);
      else if (nar) TX(c, '这个数据包里已经有：', 4, hy, '#C0C0C0');
      else TX(c, '这个数据包里已经有：', 20, this.listTop - 14, '#C0C0C0');
      const rows = this.rows();
      const maxRows = this.maxRows || Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
      this.scroll = Math.min(this.scroll || 0, Math.max(0, rows.length - maxRows));
      if (!rows.length) TX(c, fitText(nar ? '（空的）点上面任一格开始，推荐“+ 合成配方”' : '（还是空的）点上面四个方块随便一个开始，第一次做推荐“+ 合成配方”', nar ? u.w - 12 : u.w - 24), nar ? 6 : 24, this.listTop + 4, '#808080');
      if (rows.length > maxRows) {
        TX(c, '▲', u.w - 42, this.listTop - 14, this.scroll > 0 ? '#7fdc7f' : '#555555');
        TX(c, '▼', u.w - 24, this.listTop - 14, this.scroll + maxRows < rows.length ? '#7fdc7f' : '#555555');
      }
      for (let v = 0; v < maxRows; v++) {
        const i = this.scroll + v, y = this.listTop + v * this.rowH;
        if (i >= rows.length) break;
        if (nar) {
          c.fillStyle = i % 2 ? '#1c1c1c' : '#232323'; c.fillRect(4, y - 3, u.w - 8, 14);
          TX(c, fitText(rows[i].text, u.w - 52), 7, y - 1, '#FFFFFF');
          TX(c, '删除', u.w - 42, y - 1, '#FF8080');
          continue;
        }
        c.fillStyle = i % 2 ? '#1c1c1c' : '#232323'; c.fillRect(20, y - 3, u.w - 40, 14);
        TX(c, fitText(rows[i].text, u.w - 190), 26, y - 1, '#FFFFFF');
        TX(c, '删除', u.w - 52, y - 1, '#FF8080');
        TX(c, '点这行修改', u.w - 140, y - 1, '#808080');
      }
      if (!nar && rows.length) TC(c, '做完点“保存并启用”，进游戏就能用；想分享点“导出 zip”', u.w / 2, u.h - 52, '#A0A0A0');
      if (!nar && this.note) TC(c, this.note, u.w / 2, u.h - 44, this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (const cd of this.cards || []) {
        if (ui.hit(cd, mx, my)) {
          Sound.click();
          if (cd.kind === 'recipe') this.addRecipe();
          else if (cd.kind === 'tag') this.addTag();
          else if (cd.kind === 'fn') this.addFn();
          else this.addMore();
          return true;
        }
      }
      const rows = this.rows();
      const maxRows = this.maxRows || Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
      if (rows.length > maxRows && my >= this.listTop - 20 && my < this.listTop - 2) {
        if (mx >= ui.w - 48 && mx < ui.w - 32) { this.scroll = Math.max(0, this.scroll - maxRows); this.layout(); Sound.click(); return true; }
        if (mx >= ui.w - 30 && mx < ui.w - 14) { this.scroll = Math.min(Math.max(0, rows.length - maxRows), this.scroll + maxRows); this.layout(); Sound.click(); return true; }
      }
      for (let v = 0; v < maxRows; v++) {
        const i = this.scroll + v, y = this.listTop + v * this.rowH - 3;
        if (i >= rows.length) break;
        if (my >= y && my < y + 14 && mx >= (this.layoutNarrow ? 4 : 20) && mx < ui.w - (this.layoutNarrow ? 4 : 20)) {
          if (mx > ui.w - (this.layoutNarrow ? 50 : 60)) this.removeAt(rows[i].kind, rows[i].i);
          else this.editAt(rows[i].kind, rows[i].i);
          return true;
        }
      }
      return false;
    }
  }

  self.DataPackDevScreen = DataPackDevScreen;
  self.RecipeDevScreen = RecipeDevScreen;
  self.TagDevScreen = TagDevScreen;
  self.FnDevScreen = FnDevScreen;
  self.ItemPickScreen = ItemPickScreen;
  self.RegistryHubScreen = RegistryHubScreen;
  self.ItemModDevScreen = ItemModDevScreen;
  self.EnchantDevScreen = EnchantDevScreen;
  self.DamageTypeDevScreen = DamageTypeDevScreen;
  self.FlatPresetDevScreen = FlatPresetDevScreen;
  self.DimensionDevScreen = DimensionDevScreen;
  self.DataPackDevTables = { COMMON, TAG_BLOCKS, FN_SNIPPETS };
})();
