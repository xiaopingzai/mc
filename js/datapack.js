'use strict';
// ---------------------------------------------------------------------------
// 数据包（datapack）
// 原版数据包是一堆 JSON + .mcfunction + .nbt，放 data/<命名空间>/... 下。网页版支持：
//   data/<ns>/recipe/*.json        合成（有序/无序/传递）、熔炉、烟熏、营火、切石、锻造台配方
//   data/<ns>/function/*.mcfunction /function <ns:路径> 逐行执行（# 注释、/execute run、最多递归 32 层）
//   data/<ns>/tags/item/*.json     物品标签，配方里的 #标签 会先用这里的定义
//   data/<ns>/tags/block/*.json    方块标签，连锁挖掘的「同标签」模式会用到
//   data/<ns>/structure/*.nbt      结构：/place structure <ns:路径> 直接贴到世界里（结构方块也能读到）
//   data/<ns>/loot_table/*.json    战利品表：/loot give|spawn|insert … loot <ns:路径>，结构里的箱子按表填充
//   data/<ns>/predicate/*.json     谓词：战利品表与进度里的条件引用
//   data/<ns>/advancement/*.json   进度：显示在「进度 → 数据包」里，按条件自动判定
//   data/<ns>/item_modifier/*.json 物品修改器：/item modify 使用（数量、耐久、名字、描述、随机附魔）
//   data/<ns>/enchantment/*.json   自定义附魔：/enchant 可用，damage 效果参与近战伤害
//   data/<ns>/damage_type/*.json   伤害类型：/damage 的自定义类型，带自己的死亡提示
//   data/<ns>/worldgen/flat_level_generator_preset/*.json  超平坦预设：创建世界 → 超平坦自定义里可选
//   data/<ns>/worldgen/biome/*.json  自定义生物群系：颜色（天空/雾/水/草/树叶）与温度，可用于超平坦、超平坦预设与自定义维度
//    群系 JSON 里的 features（placed_feature 列表）会在超平坦世界 / flat 自定义维度里生成
//   data/<ns>/worldgen/configured_feature/*.json  自定义特征配置：minecraft:ore（矿脉）、minecraft:simple_block（单方块）
//   data/<ns>/worldgen/placed_feature/*.json      自定义特征放置：count / in_square / height_range / heightmap / random_offset
//   data/<ns>/dimension/*.json       自定义维度：flat 生成器（任意层/群系）或主世界类 noise（overworld / large_biomes / amplified）
//   data/<ns>/dimension_type/*.json  维度类型：effects（主世界 / 下界 / 末地天空与雾）、fixed_time、ambient_light 等
//    用 /tpdim <命名空间:名字> 或 /execute in <命名空间:名字> run tp @s ~ ~ ~ 进入；主世界世界创建时不会自动加载自定义维度
// 其它世界生成（自定义噪声设置、自定义结构生成）仍不支持。
// 包存在 localStorage（配方/函数/战利品表/进度/谓词/注册表），结构二进制存在 IndexedDB（localStorage 放不下）。
// 对所有存档生效。
// ---------------------------------------------------------------------------
const DP_KEY = 'mcjs:datapacks';
const DP_MAX_BYTES = 3 * 1024 * 1024;   // localStorage 大约 5 MB：留一半给存档和材质包
const DP_MAX_FILE = 512 * 1024;         // 单个 json / mcfunction 的上限
const DP_MAX_STRUCT = 1536 * 1024;      // 单个结构 .nbt 的上限（解压后）
const DP_MAX_TOTAL = 12 * 1024 * 1024;  // 一次导入解压后的总量上限

function dpStrip(s) { return String(s == null ? '' : s).replace(/^minecraft:/, ''); }

// 物品键 / #标签 / 数组 -> 物品 id 列表
function dpTag(name) {
  const key = String(name || '').replace(/^#/, '');
  const tags = (self.RECIPE_DATA && self.RECIPE_DATA.tags) || {};
  const arr = tags[key] || tags[dpStrip(key)] || [];
  return [...new Set(arr.flatMap((v) => itemIds(v)))];
}
function dpIng(ing) {
  if (!ing) return [];
  if (Array.isArray(ing)) return [...new Set(ing.flatMap(dpIng))];
  if (typeof ing === 'string') return ing[0] === '#' ? dpTag(ing) : itemIds(dpStrip(ing));
  const out = [];
  if (ing.item) out.push(...itemIds(dpStrip(ing.item)));
  if (ing.tag) out.push(...dpTag(ing.tag));
  if (Array.isArray(ing.items)) out.push(...dpIng(ing.items));
  return [...new Set(out)];
}
// 配方结果 {id,count} 或 "minecraft:stone"
function dpResult(r) {
  if (!r) return null;
  const key = dpStrip(typeof r === 'string' ? r : (r.id || r.item || ''));
  if (!key) return null;
  const id = ITEM_KEY[key];
  if (id === undefined) return null;
  return { id, count: Math.max(1, Math.min(64, Number((r && r.count) || 1) | 0)) };
}

// ---- 注册表：文本、数值区间、物品修改器 ----
function dpText(v, fallback) {
  if (v == null) return fallback || '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.map((x) => dpText(x, '')).join('');
  if (typeof v === 'object') {
    if (v.text != null) return dpText(v.text, fallback);
    if (v.translate != null) return String(v.translate).replace(/^.*\./, '').replace(/_/g, ' ');
    if (v.extra) return dpText(v.extra, fallback);
  }
  return fallback || '';
}
function dpRange(v, def) {
  if (typeof v === 'number') return [v, v];
  if (v && typeof v === 'object') return [Number(v.min != null ? v.min : def), Number(v.max != null ? v.max : def)];
  return [def, def];
}
function dpItemModifier(obj) {
  if (!obj) return null;
  const list = Array.isArray(obj) ? obj : [obj];
  const out = [];
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const fn = dpStrip(f.function || f.type || '');
    if (!fn) continue;
    const e = { fn };
    if (fn === 'set_count') e.count = dpRange(f.count, 1);
    else if (fn === 'set_damage') e.damage = dpRange(f.damage, 0);
    else if (fn === 'set_name') e.name = dpText(f.name, '');
    else if (fn === 'set_lore') e.lore = (Array.isArray(f.lore) ? f.lore : [f.lore]).map((x) => dpText(x, '')).filter(Boolean);
    else if (fn === 'enchant_randomly') e.ench = f.options || f.enchantments || f.enchantment || null;
    else if (fn === 'enchant_with_levels') { e.ench = f.enchantments || null; e.levels = dpRange(f.levels, 1); }
    else if (fn === 'set_components') e.components = f.components || {};
    else continue;
    out.push(e);
  }
  return out.length ? out : null;
}
// 把一条 item_modifier 应用到物品栈（会复制一份，返回新栈；数量 0 返回 null）
function dpApplyItemModifier(mods, stack) {
  if (!mods || !stack) return stack || null;
  let out = { ...stack };
  if (out.e) out.e = out.e.map((x) => [...x]);
  if (out.lore) out.lore = out.lore.slice();
  const pick = (r) => { const a = Math.ceil(r[0]), b = Math.floor(r[1]); return b <= a ? a : a + Math.floor(Math.random() * (b - a + 1)); };
  const pickF = (r) => { const a = Number(r[0]), b = Number(r[1]); return b <= a ? a : a + Math.random() * (b - a); };
  const textOK = (s) => String(s || '').trim();
  for (const f of mods) {
    if (f.fn === 'set_count') {
      out.count = Math.max(0, Math.min(64, pick(f.count)));
      if (!out.count) return null;
    } else if (f.fn === 'set_damage') {
      const D = (ITEMS[out.id] && ITEMS[out.id].durability) || 0;
      if (D) out.dmg = Math.max(0, Math.min(D - 1, Math.round(Math.max(0, Math.min(1, pickF(f.damage))) * (D - 1))));
    } else if (f.fn === 'set_name') {
      const n = textOK(f.name); if (n) out.name = n; else delete out.name;
    } else if (f.fn === 'set_lore') {
      if (f.lore && f.lore.length) out.lore = f.lore.slice(0, 20); else delete out.lore;
    } else if (f.fn === 'enchant_randomly' || f.fn === 'enchant_with_levels') {
      if (typeof ENCH === 'undefined') continue;
      let pool = [];
      if (typeof f.ench === 'string' && f.ench[0] === '#') {
        const vals = (self.RECIPE_DATA && RECIPE_DATA.tags && RECIPE_DATA.tags[f.ench.slice(1)]) || [];
        pool = vals.map(dpStrip).filter((k) => ENCH[k]);
      } else if (Array.isArray(f.ench)) pool = f.ench.map((x) => dpStrip(typeof x === 'string' ? x : (x && x.value) || '')).filter((k) => ENCH[k]);
      else if (typeof f.ench === 'string') pool = [dpStrip(f.ench)].filter((k) => ENCH[k]);
      if (!pool.length) pool = Object.keys(ENCH);
      const k = pool[Math.floor(Math.random() * pool.length)], E = ENCH[k];
      const lv = Math.max(1, Math.min(E.max, f.levels ? pick(f.levels) : 1 + Math.floor(Math.random() * E.max)));
      out.e = [...(out.e || []).filter(([ek]) => ek !== k), [k, lv]];
    } else if (f.fn === 'set_components') {
      const comp = f.components || {};
      const name = comp['minecraft:custom_name'] || comp.custom_name;
      if (name != null) { const n = textOK(dpText(name, '')); if (n) out.name = n; }
      const lore = comp['minecraft:lore'] || comp.lore;
      if (lore) { const l = (Array.isArray(lore) ? lore : [lore]).map((x) => dpText(x, '')).filter(Boolean); if (l.length) out.lore = l; }
      const dmg = comp['minecraft:damage'] || comp.damage;
      if (typeof dmg === 'number') out.dmg = Math.max(0, dmg | 0);
    }
  }
  return out;
}
// 超平坦预设：原版 worldgen/flat_level_generator_preset 的 settings.layers
// 原版群系名 → 本引擎超平坦可选的 8 种群系
function flatBiomeId(name) {
  const raw = String(name == null ? 'plains' : name).trim().toLowerCase();
  const n = dpStrip(raw);
  const map = {
    plains: 'plains', sunflower_plains: 'plains', meadow: 'plains',
    forest: 'forest', flower_forest: 'forest', dark_forest: 'forest', swamp: 'forest', mangrove_swamp: 'forest',
    birch_forest: 'birch', old_growth_birch_forest: 'birch',
    taiga: 'taiga', snowy_taiga: 'taiga', old_growth_pine_taiga: 'taiga', old_growth_spruce_taiga: 'taiga',
    snowy_plains: 'snowy', ice_spikes: 'snowy', snowy_beach: 'snowy', frozen_river: 'snowy', frozen_ocean: 'snowy', snowy_slopes: 'snowy',
    desert: 'desert', badlands: 'desert', eroded_badlands: 'desert', wooded_badlands: 'desert', savanna: 'desert', savanna_plateau: 'desert',
    windswept_hills: 'mountain', windswept_gravelly_hills: 'mountain', windswept_forest: 'mountain', jagged_peaks: 'mountain', frozen_peaks: 'mountain', stony_peaks: 'mountain', stony_shore: 'mountain',
    ocean: 'ocean', deep_ocean: 'ocean', warm_ocean: 'ocean', lukewarm_ocean: 'ocean', cold_ocean: 'ocean', deep_cold_ocean: 'ocean', deep_frozen_ocean: 'ocean', river: 'ocean', beach: 'ocean',
    the_void: 'void', void: 'void'
  };
  if (map[n]) return map[n];
  // 数据包里的自定义群系（ns:name，包括 minecraft: 命名空间里的自定义群系）原样保留，交给超平坦世界按自定义群系处理；找不到时世界会回退成平原
  if (raw.indexOf(':') > 0) return raw;
  return ['plains','forest','birch','taiga','snowy','desert','mountain','ocean','void'].includes(n) ? n : 'plains';
}

// 本引擎的 8 种超平坦群系 → 原版群系 ID（导出数据包给 Java 用时必须是原版 ID）
function flatBiomeVanilla(name) {
  if (name && String(name).indexOf(':') > 0 && String(name).indexOf('minecraft:') !== 0) return String(name);
  return ({ plains: 'plains', forest: 'forest', birch: 'birch_forest', taiga: 'taiga', snowy: 'snowy_plains', desert: 'desert', mountain: 'windswept_hills', ocean: 'ocean', void: 'the_void', the_void: 'the_void' })[name] || name || 'plains';
}

// ---- 数据包自定义生物群系（worldgen/biome/*.json） ----
// 原版用 effects / attributes 描述颜色；这里读出颜色与温度，超平坦世界和超平坦预设都能选它。
function dpBiomeColor(v) {
  if (v == null) return null;
  if (Array.isArray(v) && v.length >= 3) return [clampByte(v[0]), clampByte(v[1]), clampByte(v[2])];
  const s = String(v).trim();
  const m = s.match(/^#?([0-9a-f]{6})$/i);
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  return null;
}
function clampByte(v) { v = Number(v) || 0; return Math.max(0, Math.min(255, Math.round(v))); }
// 把 "foo" / "minecraft:foo" 规范成命名空间 ID
function dpNormKey(v) { const s = String(v == null ? '' : v).trim(); if (!s) return ''; return s.indexOf(':') > 0 ? s : 'minecraft:' + s; }
// 群系 JSON 的 features 是二维数组（原版每个 inner list 是一个生成步骤），这里按顺序拍平
function dpBiomeFeatures(v) {
  const out = [];
  const walk = (x) => {
    if (Array.isArray(x)) { for (const y of x) walk(y); }
    else if (typeof x === 'string' && x) out.push(dpNormKey(x));
  };
  walk(v);
  return [...new Set(out)];
}
// ---- 数据包自定义特征（worldgen/configured_feature + worldgen/placed_feature） ----
function dpBlockByName(name) {
  const s = dpStrip(typeof name === 'string' ? name : '');
  return s && typeof BID !== 'undefined' && BID[s] != null ? BID[s] : null;
}
function dpTagBlockIds(tag) {
  const ids = new Set();
  const list = (typeof BLOCK_TAGS !== 'undefined' && BLOCK_TAGS[tag]) || [];
  for (const b of list) { const id = dpBlockByName(typeof b === 'string' ? b : b && b.id); if (id != null) ids.add(id); }
  return ids;
}
// 解析方块状态提供器：simple_state_provider / weighted_state_provider（entries 带 weight）
function dpStateProvider(tp) {
  if (!tp || typeof tp !== 'object') return null;
  if (tp.provider && typeof tp.provider === 'object') return dpStateProvider(tp.provider);
  if (tp.state && tp.state.Name) { const id = dpBlockByName(tp.state.Name); if (id != null) return { id, choices: [{ id, w: 1 }] }; }
  if (Array.isArray(tp.entries)) {
    const choices = [];
    for (const e of tp.entries) {
      if (!e) continue;
      const d = e.data || e.state || e;
      const nm = d && (d.Name || (d.state && d.state.Name));
      const id = nm != null ? dpBlockByName(nm) : null;
      if (id != null) choices.push({ id, w: Math.max(1, Math.min(1000, Math.round(Number(e.weight) || 1))) });
    }
    if (choices.length) return { id: choices[0].id, choices };
  }
  return null;
}
// 解析方块谓词（block_predicate_filter 里用到的常见类型）
function dpPredicate(v, depth) {
  depth = depth || 0;
  if (!v || typeof v !== 'object' || depth > 5) return null;
  const t = dpStrip(String(v.predicate_type || v.type || ''));
  if (t === 'would_survive' || t === 'has_sturdy_face' || t === 'solid') return { t: 'survive' };
  if (t === 'matching_blocks') {
    const ids = new Set();
    const add1 = (b) => {
      if (typeof b === 'string') { if (b[0] === '#') { for (const x of dpTagBlockIds(dpStrip(b.slice(1)))) ids.add(x); } else { const id = dpBlockByName(b); if (id != null) ids.add(id); } }
      else if (b && typeof b === 'object') add1(b.id || b.Name || b.block || '');
    };
    for (const b of Array.isArray(v.blocks) ? v.blocks : []) add1(b);
    return ids.size ? { t: 'blocks', ids: [...ids] } : null;
  }
  if (t === 'matching_block_tag') {
    const ids = dpTagBlockIds(dpStrip(String(v.tag || '')));
    return ids.size ? { t: 'blocks', ids: [...ids] } : null;
  }
  if (t === 'all_of' || t === 'any_of') {
    const list = [];
    for (const q of (Array.isArray(v.terms) ? v.terms : Array.isArray(v.predicates) ? v.predicates : [])) { const pr = dpPredicate(q, depth + 1); if (pr) list.push(pr); }
    if (!list.length) return null;
    return { t: t === 'all_of' ? 'all' : 'any', l: list };
  }
  if (t === 'not') { const pr = dpPredicate(v.term || v.predicate, depth + 1); return pr ? { t: 'not', p: pr } : null; }
  return null;
}
// 把数据包里的特征 JSON 规整成 Features 引擎的 {type, config} 形状（保留完整原版配置，交给原版地物引擎执行）
function dpRawFeature(obj) {
  if (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)) return obj;
  const cfg = {};
  for (const k in obj) if (k !== 'type' && k !== 'config') cfg[k] = obj[k];
  return { type: obj.type, config: cfg };
}
const DP_SIMPLE_CF = new Set(['ore', 'replace_single_block', 'simple_block', 'block_pile', 'random_patch', 'flower', 'no_bonemeal_flower']);
// 交给完整地物引擎（js/features.js）的配置特征类型：原版有实现的常用类型都接受原始 JSON
const DP_RAW_CF = new Set(['tree', 'geode', 'block_column', 'flower', 'random_patch', 'no_bonemeal_flower', 'block_pile', 'simple_block', 'replace_single_block', 'ore',
  'random_selector', 'simple_random_selector', 'random_boolean_selector', 'weighted_random_selector', 'sequence',
  'coral_tree', 'coral_claw', 'coral_mushroom', 'seagrass', 'sea_pickle', 'kelp', 'bamboo', 'vines', 'multiface_growth', 'glow_lichen', 'sculk_patch', 'underwater_magma',
  'vegetation_patch', 'waterlogged_vegetation_patch', 'root_system', 'huge_fungus', 'huge_brown_mushroom', 'huge_red_mushroom', 'twisting_vines', 'weeping_vines',
  'nether_forest_vegetation', 'basalt_columns', 'basalt_pillar', 'delta_feature', 'pointed_dripstone', 'dripstone_cluster', 'large_dripstone', 'speleothem', 'speleothem_cluster',
  'spring_feature', 'lake', 'iceberg', 'blue_ice', 'disk', 'scattered_ore', 'fallen_tree', 'fossil', 'desert_well', 'bonus_chest', 'monster_room', 'end_island', 'end_gateway',
  'end_platform', 'end_spike', 'chorus_plant', 'freeze_top_layer', 'void_start_platform', 'netherrack_replace_blobs', 'block_blob', 'ice_patch']);
function dpConfiguredFeature(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'JSON 不是对象' };
  const t = dpStrip(String(obj.type || ''));
  const raw = dpRawFeature(obj);
  const cfg = obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config) ? obj.config : obj;
  const pick = (k) => cfg[k] !== undefined ? cfg[k] : obj[k];
  if (t === 'ore' || t === 'replace_single_block') {
    const size = t === 'replace_single_block' ? 1 : Math.max(1, Math.min(16, Math.round(Number(pick('size')) || 3)));
    const targets = [];
    for (const tg of Array.isArray(pick('targets')) ? pick('targets') : []) {
      if (!tg || typeof tg !== 'object') continue;
      const pred = tg.target || {}, pt = dpStrip(String(pred.predicate_type || pred.type || ''));
      const ids = new Set();
      if (pt === 'block_match' || pt === 'blockstate_match') {
        const id = dpBlockByName(pred.block || (pred.state && pred.state.Name));
        if (id != null) ids.add(id);
      } else if (pt === 'tag_match') {
        for (const x of dpTagBlockIds(dpStrip(String(pred.tag || '')))) ids.add(x);
      } else if (pt === 'matching_blocks' || pt === 'all_of' || pt === 'any_of') {
        const pr = dpPredicate(pred);
        const walk = (p) => { if (!p) return; if (p.t === 'blocks') for (const x of p.ids || []) ids.add(x); if (p.l) for (const q of p.l) walk(q); if (p.p) walk(p.p); };
        walk(pr);
      } else {
        // 有的数据包 target 直接写方块 id / 标签（字符串或 tag）
        const direct = pred.block || pred.tag || (typeof tg.target === 'string' ? tg.target : '');
        if (typeof direct === 'string' && direct) {
          if (direct[0] === '#') for (const x of dpTagBlockIds(dpStrip(direct.slice(1)))) ids.add(x);
          else { const id = dpBlockByName(direct); if (id != null) ids.add(id); }
        }
      }
      const sid = dpBlockByName(tg.state && tg.state.Name);
      if (ids.size && sid != null) targets.push({ ids: [...ids], id: sid });
    }
    if (!targets.length) return { error: '矿脉没有可用的 targets（需要 block_match / tag_match 和 state.Name）' };
    return { key, kind: 'ore', size, targets, raw };
  }
  if (t === 'simple_block' || t === 'block_pile') {
    const sp = dpStateProvider(cfg.to_place || cfg.state_provider || obj.to_place || obj.state_provider);
    if (!sp) return { error: '单方块特征的 to_place / state_provider 里没有可用方块' };
    return { key, kind: 'simple_block', id: sp.id, choices: sp.choices, raw };
  }
  if (t === 'random_patch' || t === 'flower' || t === 'no_bonemeal_flower') {
    const tries = Math.max(1, Math.min(128, Math.round(Number(cfg.tries != null ? cfg.tries : obj.tries) || 1)));
    const xzs = Math.max(0, Math.min(16, Math.round(Number(cfg.xz_spread) || 0)));
    const ys = Math.max(0, Math.min(32, Math.round(Number(cfg.y_spread) || 0)));
    if (cfg.feature != null || obj.feature != null) {
      // 原版 flower / random_patch 的 config.feature 指向另一个 placed_feature（由地物引擎递归放置）
      const ref = dpNormKey(cfg.feature != null ? cfg.feature : obj.feature);
      if (!ref) return { error: '花丛/随机斑块特征的 feature 引用为空' };
      return { key, kind: 'patch_ref', feature: ref, tries, xz: xzs, y: ys, raw };
    }
    const sp = dpStateProvider(cfg.to_place || cfg.state_provider || (cfg.block_placer && cfg.block_placer.state ? cfg.block_placer : null) || obj.to_place || obj.state_provider);
    if (!sp) return { error: '花丛/随机斑块特征的 feature / to_place / state_provider 里没有可用方块' };
    return { key, kind: 'patch', id: sp.id, choices: sp.choices, tries, xz: xzs, y: ys, raw };
  }
  if (DP_RAW_CF.has(t)) return { key, kind: 'raw', raw };
  return { error: '不支持的类型 ' + (obj.type || '（空）') + '（支持 minecraft:ore、simple_block、replace_single_block、block_pile、flower / random_patch / no_bonemeal_flower、tree、block_column、geode 等原版特征与选择器/序列）' };
}
// ---- 旧存档兼容：早先导入的数据包只存了简化特征对象，没有 raw；从包内原始 JSON 或简化对象还原给地物引擎 ----
let _dpBlockRev = null;
function dpRawBlockName(id) {
  if (!_dpBlockRev && typeof BID !== 'undefined') { _dpBlockRev = {}; for (const k in BID) if (_dpBlockRev[BID[k]] === undefined) _dpBlockRev[BID[k]] = k; }
  return 'minecraft:' + ((_dpBlockRev && _dpBlockRev[id]) || 'air');
}
function dpProviderRaw(e) {
  const ch = (e.choices && e.choices.length) ? e.choices : [{ id: e.id, w: 1 }];
  if (ch.length === 1) return { type: 'minecraft:simple_state_provider', state: { Name: dpRawBlockName(ch[0].id) } };
  return { type: 'minecraft:weighted_state_provider', entries: ch.map((c) => ({ data: { Name: dpRawBlockName(c.id) }, weight: c.w || 1 })) };
}
function dpRebuildCF(e) {
  if (!e) return null;
  if (e.raw) return e.raw;
  if (e.kind === 'ore') {
    const targets = [];
    for (const tg of (e.targets || [])) for (const id of (tg.ids || [])) targets.push({ target: { predicate_type: 'minecraft:block_match', block: dpRawBlockName(id) }, state: { Name: dpRawBlockName(tg.id) } });
    if (targets.length) return dpRawFeature({ type: 'minecraft:ore', size: e.size || 3, discard_chance_on_air_exposure: 0, targets });
  } else if (e.kind === 'simple_block') {
    return dpRawFeature({ type: 'minecraft:simple_block', to_place: dpProviderRaw(e) });
  } else if (e.kind === 'patch') {
    return dpRawFeature({ type: 'minecraft:random_patch', to_place: dpProviderRaw(e), tries: e.tries || 1, xz_spread: e.xz || 0, y_spread: e.y || 0 });
  } else if (e.kind === 'raw') return null;
  return null;
}
function dpRebuildPF(pf) {
  if (pf && pf.raw) return pf.raw;
  if (!pf || !pf.feature) return null;
  const pl = [], c = pf.count || { min: 1, max: 1 };
  pl.push({ type: 'minecraft:count', count: c.min === c.max ? { type: 'minecraft:constant', value: c.min } : { type: 'minecraft:uniform', min_inclusive: c.min, max_inclusive: c.max } });
  pl.push({ type: 'minecraft:in_square' });
  const hs = (sp) => sp && (sp.k === 'abs' ? { absolute: Math.round(sp.v) } : sp.k === 'bottom' ? { above_bottom: Math.round(sp.v) } : { below_top: Math.round(sp.v) });
  if (pf.heightmap && pf.heightmapType) pl.push({ type: 'minecraft:heightmap', heightmap: pf.heightmapType });
  else if (pf.minSpec && pf.maxSpec) {
    const a = hs(pf.minSpec), b = hs(pf.maxSpec), ka = Object.keys(a)[0], kb = Object.keys(b)[0];
    pl.push({ type: 'minecraft:height_range', height: (ka === kb && a[ka] === b[kb]) ? { type: 'minecraft:constant', value: a } : { type: 'minecraft:uniform', min_inclusive: a, max_inclusive: b } });
  }
  if (pf.offset) pl.push({ type: 'minecraft:random_offset', xz_spread: { type: 'minecraft:constant', value: pf.offset.xz | 0 }, y_spread: { type: 'minecraft:constant', value: pf.offset.y | 0 } });
  return { feature: pf.feature, placement: pl };
}
function dpPackRawJson(p, kind, key) {
  try {
    const i = key.indexOf(':'); if (i < 0 || !p.raw) return null;
    const txt = p.raw['data/' + key.slice(0, i) + '/worldgen/' + kind + '/' + key.slice(i + 1) + '.json'];
    return txt ? JSON.parse(txt) : null;
  } catch (e) { return null; }
}
function dpHydratePackFeatures(p) {
  try {
    for (const k in (p.configuredFeatures || {})) {
      const e = p.configuredFeatures[k]; if (!e) continue;
      if (!e.raw) { const j = dpPackRawJson(p, 'configured_feature', e.key || k); if (j) e.raw = dpRawFeature(j); }
      if (!e.raw) { const r = dpRebuildCF(e); if (r) e.raw = r; }
    }
    for (const k in (p.placedFeatures || {})) {
      const e = p.placedFeatures[k]; if (!e) continue;
      if (!e.raw) { const j = dpPackRawJson(p, 'placed_feature', e.key || k); if (j) e.raw = j; }
      if (!e.raw) { const r = dpRebuildPF(e); if (r) e.raw = r; }
    }
  } catch (e) { }
}
function dpHeightSpec(v) {
  if (!v || typeof v !== 'object') return null;
  if (v.absolute != null && Number.isFinite(Number(v.absolute))) return { k: 'abs', v: Number(v.absolute) };
  if (v.above_bottom != null && Number.isFinite(Number(v.above_bottom))) return { k: 'bottom', v: Number(v.above_bottom) };
  if (v.below_top != null && Number.isFinite(Number(v.below_top))) return { k: 'top', v: Number(v.below_top) };
  if (v.value != null && typeof v.value === 'object') return dpHeightSpec(v.value);
  if (v.value != null && Number.isFinite(Number(v.value))) return { k: 'abs', v: Number(v.value) };
  return null;
}
function dpCountRange(c) {
  const cl = (n, d) => { n = Number(n); return Number.isFinite(n) ? Math.max(0, Math.min(64, Math.round(n))) : d; };
  if (typeof c === 'number') { const n = cl(c, 1); return { min: n, max: n }; }
  if (c && typeof c === 'object') {
    if (c.value != null) { const n = cl(c.value, 1); return { min: n, max: n }; }
    if (c.min_inclusive != null || c.max_inclusive != null) {
      let a = cl(c.min_inclusive, 0), b = cl(c.max_inclusive, a);
      if (a > b) { const t = a; a = b; b = t; }
      return { min: a, max: b };
    }
    if (Array.isArray(c.distribution) && c.distribution.length) { const e = c.distribution[0]; const n = cl(e && e.data != null ? e.data : 1, 1); return { min: n, max: n }; }
  }
  return { min: 1, max: 1 };
}
function dpPlacedFeature(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'JSON 不是对象' };
  const feature = dpNormKey(obj.feature);
  if (!feature) return { error: '缺少 feature 字段' };
  let count = { min: 1, max: 1 }, heightmap = false, heightmapType = '', minSpec = null, maxSpec = null, offset = null, pred = null;
  for (const mod of Array.isArray(obj.placement) ? obj.placement : []) {
    if (!mod || typeof mod !== 'object') continue;
    const t = dpStrip(String(mod.type || ''));
    if (t === 'count') count = dpCountRange(mod.count);
    else if (t === 'heightmap') { heightmap = true; heightmapType = String(mod.heightmap || ''); }
    else if (t === 'height_range') {
      const h = mod.height || {};
      let lo = null, hi = null;
      if (h.absolute != null || h.above_bottom != null || h.below_top != null) { lo = dpHeightSpec(h); hi = lo; }
      else {
        const hmin = h.min_inclusive != null ? h.min_inclusive : h.min;
        const hmax = h.max_inclusive != null ? h.max_inclusive : h.max;
        if (hmin != null || hmax != null) { lo = dpHeightSpec(hmin); hi = dpHeightSpec(hmax); }
        else if (h.value != null) { const v = dpHeightSpec(h.value != null && typeof h.value === 'object' ? h.value : h); if (v) { lo = v; hi = v; } }
      }
      if (lo && hi) { minSpec = lo; maxSpec = hi; }
    } else if (t === 'random_offset') {
      offset = { xz: Math.max(0, Math.min(16, Math.round(Number(mod.xz_spread) || 0))), y: Math.max(0, Math.min(64, Math.round(Number(mod.y_spread) || 0))) };
    } else if (t === 'block_predicate_filter') {
      const pr = dpPredicate(mod.predicate);
      if (pr) pred = pred ? { t: 'all', l: [pred, pr] } : pr;
    }
    // in_square / square：本身取区块内均匀随机列，和执行器的基准列一致；biome / count_on_every_layer 等未知修饰符忽略
  }
  return { key, feature, count, heightmap, heightmapType, minSpec, maxSpec, offset, pred, raw: obj };
}
function dpNoiseSettings(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'JSON 不是对象' };
  if (!obj.noise_router || typeof obj.noise_router !== 'object') return { error: '缺少 noise_router' };
  const n = obj.noise || {};
  const minY = Number.isFinite(Number(n.min_y)) ? Number(n.min_y) : -64;
  const height = Number.isFinite(Number(n.height)) ? Number(n.height) : 384;
  if (minY !== -64 || height !== 384) return { error: '噪声设置高度 min_y=' + minY + '、height=' + height + '（网页版暂只支持 1.18 主世界的 -64 / 384）' };
  const sea = Number.isFinite(Number(obj.sea_level)) ? Math.max(-63, Math.min(319, Math.round(Number(obj.sea_level)))) : 63;
  return { key, sea_level: sea, aquifers: obj.aquifers_enabled !== false, oreVeins: obj.ore_veins_enabled !== false,
    legacy: !!obj.legacy_random_source, noMobs: !!obj.disable_mob_generation, raw: obj };
}
function dpCustomBiome(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const e = obj.effects || {}, at = obj.attributes || {};
  const vis = (k) => (at['minecraft:visual/' + k] != null ? at['minecraft:visual/' + k] : e[k]);
  const temp = Number.isFinite(Number(obj.temperature)) ? Math.max(-2, Math.min(2, Number(obj.temperature))) : 0.8;
  const down = Number.isFinite(Number(obj.downfall)) ? Math.max(0, Math.min(1, Number(obj.downfall))) : 0.4;
  const path = key.slice(key.indexOf(':') + 1).split('/').pop();
  const name = dpText(obj.display || obj.name, path.replace(/_/g, ' '));
  const modifier = dpText(e.grass_color_modifier || vis('grass_color_modifier') || '', '');
  return {
    key, name: name || path,
    temp, down, precip: obj.has_precipitation !== false,
    sky: dpBiomeColor(vis('sky_color')), fog: dpBiomeColor(vis('fog_color')),
    waterFog: dpBiomeColor(vis('water_fog_color')),
    water: dpBiomeColor(vis('water_color')) || dpBiomeColor(e.water_color),
    grass: dpBiomeColor(e.grass_color || vis('grass_color')),
    foliage: dpBiomeColor(e.foliage_color || vis('foliage_color')),
    dryFoliage: dpBiomeColor(e.dry_foliage_color || vis('dry_foliage_color')),
    modifier: modifier || '',
    features: dpBiomeFeatures(obj.features),
  };
}
// 按原版 GrassColor / FoliageColor 方式从群系温度、湿度和颜色表算草/树叶颜色；显式颜色优先
function dpBiomeTint(map, temp, down, override, modifier) {
  if (override) {
    let c = override.slice();
    if (modifier === 'dark_forest') { const v = ((((c[0] << 16) | (c[1] << 8) | c[2]) & 0xFEFEFE) + 0x28340A) >> 1; c = [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
    return c;
  }
  if (map && modifier !== 'swamp') {
    const T = Math.max(0, Math.min(1, temp)), D = Math.max(0, Math.min(1, down)) * T;
    const k = ((((1 - D) * 255) | 0) * 256 + (((1 - T) * 255) | 0)) * 4;
    let c = [map[k], map[k + 1], map[k + 2]];
    if (modifier === 'dark_forest') { const v = ((((c[0] << 16) | (c[1] << 8) | c[2]) & 0xFEFEFE) + 0x28340A) >> 1; c = [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
    return c;
  }
  if (modifier === 'swamp') return [106, 112, 57];
  return [124, 189, 107];
}
function dpBiomeColors(def, grassMap, foliageMap) {
  return {
    grass: dpBiomeTint(grassMap, def.temp, def.down, def.grass, def.modifier),
    foliage: dpBiomeTint(foliageMap, def.temp, def.down, def.foliage, def.modifier),
  };
}

function dpFlatPreset(obj, key) {
  if (!obj || typeof obj !== 'object') return null;
  const s = obj.settings || obj;
  const layers = [];
  for (const l of s.layers || []) {
    if (!l) continue;
    const block = dpStrip(typeof l.block === 'string' ? l.block : '');
    const id = BID[block];
    if (id === undefined) continue;
    const n = Math.max(1, Math.min(64, Number(l.height != null ? l.height : 1) | 0));
    layers.push({ id, n });
    if (layers.length >= 8) break;
  }
  if (!layers.length) return null;
  const biome = flatBiomeId(s.biome || 'plains');
  return { key, name: dpText(obj.display, key.split(':').pop()), layers, biome,
    opts: { lakes: !!(s.lakes || s.lava_lakes === undefined && s.lakes), lavaLakes: !!(s.lavaLakes || s.lava_lakes), vegetation: s.features !== undefined ? !!s.features : s.vegetation !== false, dungeons: !!s.dungeons, bonus: !!(s.bonus || s.bonus_chest) } };
}

// ---- 数据包自定义维度（data/<ns>/dimension/*.json + dimension_type/*.json） ----
// 生成的方块地形只支持两类：minecraft:flat（与原版超平坦设置相同），以及主世界类的 minecraft:noise
// （settings 只能引用原版的 overworld / large_biomes / amplified；自定义 noise_settings 不支持）。
function dpNormId(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return s ? (s.indexOf(':') > 0 ? s : 'minecraft:' + s) : '';
}
// 原版内置维度类型（effects 决定天空/雾/光照风格）
function dpVanillaDimType(id) {
  const k = dpNormId(id);
  if (k !== 'minecraft:overworld' && k !== 'minecraft:the_nether' && k !== 'minecraft:the_end') return null;
  const nether = k === 'minecraft:the_nether', end = k === 'minecraft:the_end';
  return { key: k, name: nether ? '下界' : end ? '末地' : '主世界', effects: nether ? 'the_nether' : end ? 'the_end' : 'overworld',
    natural: k === 'minecraft:overworld', ambientLight: nether ? 0.1 : 0, fixedTime: nether ? 18000 : end ? 6000 : null,
    hasSkylight: k === 'minecraft:overworld', bedWorks: k === 'minecraft:overworld', coordinateScale: nether ? 8 : 1 };
}
function dpDimensionType(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const effRaw = dpStrip(String(obj.effects || 'overworld')).toLowerCase();
  const effects = effRaw === 'the_nether' ? 'the_nether' : effRaw === 'the_end' ? 'the_end' : 'overworld';
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  return {
    key, name: dpText(obj.display || obj.name, key.split(':').pop()),
    effects, natural: obj.natural !== false,
    ambientLight: Math.max(0, Math.min(1, num(obj.ambient_light, 0))),
    fixedTime: obj.fixed_time != null && Number.isFinite(Number(obj.fixed_time)) ? (((Math.trunc(Number(obj.fixed_time)) % 24000) + 24000) % 24000) : null,
    hasSkylight: obj.has_skylight !== false,
    bedWorks: effects === 'overworld' && obj.bed_works !== false,
    coordinateScale: num(obj.coordinate_scale, 1) || 1,
  };
}
// 返回 { error } 表示不支持的原因（调用方计入 unsupported）
function dpDimension(obj, key) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { error: 'JSON 不是对象' };
  const gen = obj.generator && typeof obj.generator === 'object' ? obj.generator : {};
  const gt = dpStrip(String(gen.type || 'minecraft:noise')).toLowerCase();
  const base = { key, name: dpText(obj.display, key.split(':').pop()), type: dpNormId(obj.type) || 'minecraft:overworld' };
  if (gt === 'flat') {
    const s = gen.settings && typeof gen.settings === 'object' ? gen.settings : {};
    // 原版 FlatLevelGeneratorSettings 的层与群系（若 settings 直接是层对象也认）
    const pr = dpFlatPreset({ settings: Object.assign({ biome: 'minecraft:plains' }, s) }, key);
    if (!pr) return { error: '没有可用的层' };
    const layers = (s.layers || []).filter((l) => l && BID[dpStrip(typeof l.block === 'string' ? l.block : '')] !== undefined);
    // structure_overrides：空数组或没写 = 不生成结构；写了内容才启用超平坦结构（本引擎只有村庄/前哨站/要塞）
    const structures = Array.isArray(s.structure_overrides) && s.structure_overrides.length > 0;
    return Object.assign(base, { gen: 'flat', layers: pr.layers, biome: pr.biome, opts: pr.opts, structures });
  }
  if (gt === 'noise') {
    const bs = gen.biome_source && typeof gen.biome_source === 'object' ? gen.biome_source : {};
    let biome = null;
    if (dpStrip(String(bs.type || '')) === 'fixed' && typeof bs.biome === 'string') biome = dpNormId(bs.biome);
    if (gen.settings && typeof gen.settings === 'object' && !Array.isArray(gen.settings)) {
      // 直接内嵌在维度 JSON 里的噪声设置
      const ns = dpNoiseSettings(gen.settings, key + '|settings');
      if (ns.error) return { error: '噪声设置：' + ns.error };
      return Object.assign(base, { gen: 'noise', preset: 'normal', biome, structures: false, noiseSettingsObj: ns.raw, seaLevel: ns.sea_level });
    }
    const settings = dpStrip(String(gen.settings || '')).toLowerCase();
    const preset = { overworld: 'normal', large_biomes: 'large_biomes', amplified: 'amplified' }[settings];
    if (preset) return Object.assign(base, { gen: 'noise', preset, biome, structures: false });
    if (!gen.settings || typeof gen.settings !== 'string') return { error: '噪声设置 ' + (gen.settings || '（没写）') + ' 不支持（只支持 minecraft:overworld / large_biomes / amplified 或数据包里的 worldgen/noise_settings）' };
    // 引用数据包自己的 worldgen/noise_settings/<名字>.json：读完包内所有文件后再解析（文件顺序不固定）
    return Object.assign(base, { gen: 'noise', preset: 'normal', biome, structures: false, settingsRef: dpNormId(gen.settings) });
  }
  return { error: '生成器 ' + (gen.type || '（没写）') + ' 不支持（只支持 minecraft:flat 与主世界类 minecraft:noise）' };
}

// ---- zip：读出所有 json / mcfunction 的文本（中央目录，deflate 用浏览器的 DecompressionStream，老设备退回纯 JS 解压）
async function dpUnzip(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('不是有效的 zip 文件');
  const n = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true), total = 0;
  const out = new Map();
  for (let i = 0; i < n && off + 46 <= u8.length; i++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true), csize = dv.getUint32(off + 20, true), usize = dv.getUint32(off + 24, true);
    const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
    const lho = dv.getUint32(off + 42, true);
    const name = dec.decode(u8.subarray(off + 46, off + 46 + nlen)).replace(/\\/g, '/');
    off += 46 + nlen + elen + clen;
    const isStruct = /\.nbt$/i.test(name);
    if (!/\.(json|mcfunction|nbt)$/i.test(name) || usize > (isStruct ? DP_MAX_STRUCT : DP_MAX_FILE)) continue;
    total += usize; if (total > DP_MAX_TOTAL) break;
    if (lho + 30 > u8.length) continue;
    const lnlen = dv.getUint16(lho + 26, true), lelen = dv.getUint16(lho + 28, true);
    const start = lho + 30 + lnlen + lelen;
    const raw = u8.subarray(start, start + csize);
    let data = raw;
    if (method === 8) {
      data = null;
      if (typeof DecompressionStream !== 'undefined') {
        try { data = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); } catch (e) { data = null; }
      }
      if (!data && typeof rpInflateRaw === 'function') { try { data = rpInflateRaw(raw); } catch (e) { data = null; } }
      if (!data) continue;
    } else if (method !== 0) continue;
    out.set(name, isStruct ? { bin: data } : { text: dec.decode(data) });
  }
  return out;
}

// ---- 一条配方 JSON -> 引擎配方（不认识 / 物品缺失 -> null，计入跳过）
function dpRecipe(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const type = dpStrip(obj.type || '');
  if (type === 'crafting_shaped') {
    let pattern = (obj.pattern || []).map((s) => String(s));
    if (!pattern.length) return null;
    const w = Math.max(...pattern.map((p) => p.length));
    pattern = pattern.map((p) => (p + ' '.repeat(w)).slice(0, w));
    const keys = {};
    for (const c in (obj.key || {})) {
      const v = dpIng(obj.key[c]);
      if (!v.length) return null;   // 用到了本游戏没有的物品：整条跳过（原版也是这个配方不生效）
      keys[c] = v;
    }
    const res = dpResult(obj.result);
    if (!res) return null;
    return { cls: 'craft', rec: { type: 'shaped', result: res.id, count: res.count, pattern, keys, w, h: pattern.length } };
  }
  if (type === 'crafting_shapeless') {
    const ing = (obj.ingredients || []).map(dpIng);
    const res = dpResult(obj.result);
    if (!res || !ing.length || ing.some((a) => !a.length)) return null;
    return { cls: 'craft', rec: { type: 'shapeless', result: res.id, count: res.count, ing } };
  }
  if (type === 'crafting_transmute') {
    const res = dpResult(obj.result), ing = dpIng(obj.input);
    if (!res || !ing.length) return null;
    const mat = dpIng(obj.material);
    if (!mat.length) return null;
    // 染色类：结果保留第一个材料的数据，这里用 keep 的第一格
    return { cls: 'craft', rec: { type: 'shapeless', result: res.id, count: res.count, ing: [ing, mat], keep: 0 } };
  }
  if (type === 'smelting' || type === 'blasting' || type === 'smoking' || type === 'campfire_cooking') {
    const ing = dpIng(obj.ingredient), res = dpResult(obj.result);
    if (!ing.length || !res) return null;
    return { cls: 'cook', kind: type, ing: Array.from(ing), result: res.id, xp: Number(obj.experience) || 0,
      time: Math.max(1, Number(obj.cookingtime) || (type === 'smelting' ? 200 : type === 'campfire_cooking' ? 600 : 100)) };
  }
  if (type === 'stonecutting') {
    const ing = dpIng(obj.ingredient), res = dpResult(obj.result);
    if (!ing.length || !res) return null;
    // 原版把数量写在 result.count 里，有些包写在顶层 count：两边都认
    const count = Math.max(1, Math.min(64, Number(obj.count || res.count) | 0));
    return { cls: 'stone', ing: Array.from(ing), result: res.id, count };
  }
  if (type === 'smithing_transform' || type === 'smithing_trim') {
    const base = dpIng(obj.base), add = dpIng(obj.addition), tpl = dpIng(obj.template);
    if (!base.length || !add.length) return null;
    if (type === 'smithing_trim') return { cls: 'smith', rec: { trim: true, template: tpl, base: Array.from(base), addition: Array.from(add), result: null, pattern: obj.pattern || null } };
    const res = dpResult(obj.result);
    if (!res) return null;
    return { cls: 'smith', rec: { trim: false, template: tpl, base: Array.from(base), addition: Array.from(add), result: res.id, pattern: null } };
  }
  return null;
}

const DataPacks = {
  packs: [],      // {name, at, on, items:[...], fns:{'ns:path':[lines]}, tags:{'ns:tag':[vals]}, stats:{...}}
  base: null,     // 原版配方快照（第一次 apply 时记下，重装数据包时先还原）
  depth: 0,

  load() {
    try {
      const raw = localStorage.getItem(DP_KEY);
      const j = raw ? JSON.parse(raw) : null;
      this.packs = j && Array.isArray(j.packs) ? j.packs : [];
    } catch (e) { this.packs = []; }
    for (const p of this.packs) { if (!p.fns) p.fns = {}; if (!p.items) p.items = []; if (!p.tags) p.tags = {}; if (!p.loot) p.loot = {}; if (!p.blockTags) p.blockTags = {}; if (!p.raw) p.raw = {}; if (!p.pred) p.pred = {}; if (!p.adv) p.adv = {}; if (!p.structIds) p.structIds = []; if (!p.itemMods) p.itemMods = {}; if (!p.enchants) p.enchants = {}; if (!p.damageTypes) p.damageTypes = {}; if (!p.flatPresets) p.flatPresets = {}; if (!p.biomes) p.biomes = {}; if (!p.dimensions) p.dimensions = {}; if (!p.dimTypes) p.dimTypes = {}; if (!p.configuredFeatures) p.configuredFeatures = {}; if (!p.placedFeatures) p.placedFeatures = {}; if (!p.stats) p.stats = { recipes: 0, functions: 0, tags: 0, skipped: 0, unsupported: {} }; }
    return this.packs.length;
  },
  save() {
    const text = JSON.stringify({ v: 1, packs: this.packs });
    if (text.length > DP_MAX_BYTES) throw new Error('数据包总大小超过 ' + Math.round(DP_MAX_BYTES / 1048576) + ' MB（浏览器本地存储放不下），先删掉一些');
    try { localStorage.setItem(DP_KEY, text); } catch (e) { throw new Error('本地存储写不进去（空间不足？）：' + (e && e.message)); }
  },
  enabled() { return this.packs.filter((p) => p.on !== false); },
  enabledCount() { return this.enabled().length; },
  find(name) { return this.packs.find((p) => p.name === name) || null; },

  // 把一个数据包 zip 读进来（解析成配方 / 函数 / 标签），同名包覆盖
  async addZip(buf, filename) {
    const files = await dpUnzip(buf);
    const name = String(filename || '数据包').replace(/\.zip$/i, '').slice(0, 60);
    const pack = { name, at: Date.now(), on: true, items: [], fns: {}, tags: {}, blockTags: {}, raw: {}, loot: {}, pred: {}, adv: {}, structIds: [], itemMods: {}, enchants: {}, damageTypes: {}, flatPresets: {}, biomes: {}, dimensions: {}, dimTypes: {}, configuredFeatures: {}, placedFeatures: {}, noiseSettings: {},
      stats: { recipes: 0, functions: 0, tags: 0, blockTags: 0, structures: 0, loot: 0, advancements: 0, predicates: 0, itemModifiers: 0, enchantments: 0, damageTypes: 0, worldPresets: 0, biomes: 0, dimensions: 0, dimensionTypes: 0, noiseSettings: 0, features: 0, skipped: 0, unsupported: {} } };
    const bad = (k) => { pack.stats.unsupported[k] = (pack.stats.unsupported[k] || 0) + 1; };
    const bins = []
    for (const [path, ent] of files) {
      const m = path.match(/^data\/([^/]+)\/(.+)$/);
      if (!m) continue;
      const ns = m[1], rest = m[2];
      const recipe = rest.match(/^recipes?\/(.+)\.json$/i);
      const fn = rest.match(/^functions?\/(.+)\.mcfunction$/i);
      const tag = rest.match(/^tags\/items?\/(.+)\.json$/i);
      const btag = rest.match(/^tags\/blocks?\/(.+)\.json$/i);
      const struct = rest.match(/^structures?\/(.+)\.nbt$/i);
      const loot = rest.match(/^loot_tables?\/(.+)\.json$/i);
      const pred = rest.match(/^predicates?\/(.+)\.json$/i);
      const adv = rest.match(/^advancements?\/(.+)\.json$/i);
      const imod = rest.match(/^item_modifiers?\/(.+)\.json$/i);
      const ench = rest.match(/^enchantments?\/(.+)\.json$/i);
      const dmg = rest.match(/^damage_types?\/(.+)\.json$/i);
      const flat = rest.match(/^worldgen\/flat_level_generator_presets?\/(.+)\.json$/i);
      const cbiome = rest.match(/^worldgen\/biome\/(.+)\.json$/i);
      const cdim = rest.match(/^dimensions?\/(.+)\.json$/i);
      const cdimType = rest.match(/^dimension_types?\/(.+)\.json$/i);
      const cfeat = rest.match(/^worldgen\/configured_features?\/(.+)\.json$/i);
      const pfeat = rest.match(/^worldgen\/placed_features?\/(.+)\.json$/i);
      const nset = rest.match(/^worldgen\/noise_settings?\/(.+)\.json$/i);
      const text = ent && ent.text;
      if (recipe) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const r = dpRecipe(obj);
        if (r) { pack.items.push(r); pack.stats.recipes++; pack.raw['data/' + ns + '/recipe/' + recipe[1] + '.json'] = text; } else pack.stats.skipped++;
      } else if (fn) {
        const lines = String(text).split(/\r?\n/).map((s) => s.trim()).filter((s) => s && s[0] !== '#');
        if (lines.length) { pack.fns[ns + ':' + fn[1]] = lines; pack.stats.functions++; pack.raw['data/' + ns + '/function/' + fn[1] + '.mcfunction'] = text; } else pack.stats.skipped++;
      } else if (btag) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const vals = (obj && obj.values ? obj.values : []).map((v) => (typeof v === 'string' ? v : (v && v.id) || '')).filter(Boolean);
        if (vals.length) { pack.blockTags[ns + ':' + btag[1]] = vals; pack.stats.blockTags++; pack.raw['data/' + ns + '/tags/block/' + btag[1] + '.json'] = text; }
        else pack.stats.skipped++;
      } else if (tag) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const vals = (obj && obj.values ? obj.values : []).map((v) => (typeof v === 'string' ? v : (v && v.id) || '')).filter(Boolean);
        if (vals.length) { pack.tags[ns + ':' + tag[1]] = vals; pack.stats.tags++; pack.raw['data/' + ns + '/tags/item/' + tag[1] + '.json'] = text; } else pack.stats.skipped++;
      } else if (struct) {
        // 结构：gzip 的 NBT 先解压，再读 palette/blocks；尺寸限制 48（更大的结构一格一格贴会卡死手机）
        const bin = ent && ent.bin;
        if (!bin || !bin.length) { pack.stats.skipped++; continue; }
        try {
          let data = bin;
          if (bin.length > 2 && bin[0] === 0x1f && bin[1] === 0x8b) {
            if (typeof sfGunzip !== 'function') throw new Error('这个浏览器不支持 gzip');
            data = new Uint8Array(await sfGunzip(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)));
          }
          const st = sfReadNbt(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength));
          if (st.w > 48 || st.h > 48 || st.d > 48) { bad('结构（超过 48 格）'); continue; }
          const skey = ns + ':' + struct[1];
          bins.push({ id: skey, w: st.w, h: st.h, d: st.d, cells: st.blocks, loot: st.loot || [] });
          pack.structIds.push(skey);
          pack.stats.structures++;
        } catch (e) { pack.stats.skipped++; }
      } else if (loot) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        if (obj && (Array.isArray(obj.pools) || obj.type)) { pack.loot[ns + ':' + loot[1]] = obj; pack.stats.loot++; pack.raw['data/' + ns + '/loot_table/' + loot[1] + '.json'] = text; }
        else { bad('战利品表（没有 pools）'); }
      } else if (pred) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        if (obj && typeof obj === 'object') { pack.pred[ns + ':' + pred[1]] = obj; pack.stats.predicates++; pack.raw['data/' + ns + '/predicate/' + pred[1] + '.json'] = text; } else pack.stats.skipped++;
      } else if (adv) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        if (obj && (obj.criteria || obj.display)) { pack.adv[ns + ':' + adv[1]] = obj; pack.stats.advancements++; pack.raw['data/' + ns + '/advancement/' + adv[1] + '.json'] = text; } else pack.stats.skipped++;
      } else if (imod) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const fns = dpItemModifier(obj);
        if (fns) { pack.itemMods[ns + ':' + imod[1]] = fns; pack.stats.itemModifiers++; pack.raw['data/' + ns + '/item_modifier/' + imod[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('物品修改器（没有可识别的 function）'); }
      } else if (ench) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const e = obj && typeof obj === 'object' ? {
          key: ns + ':' + ench[1], cn: dpText(obj.description, ench[1]), max: Math.max(1, Math.min(255, Number(obj.max_level || 1) | 0)),
          weight: Math.max(1, Number(obj.weight || 1) | 0), anvil: Math.max(0, Number(obj.anvil_cost || 0) | 0),
          name: obj.description, supported: obj.supported_items, primary: obj.primary_items, slots: obj.slots,
          effects: obj.effects || {}, raw: obj,
        } : null;
        if (e) { pack.enchants[e.key] = e; pack.stats.enchantments++; pack.raw['data/' + ns + '/enchantment/' + ench[1] + '.json'] = text; }
        else pack.stats.skipped++;
      } else if (dmg) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        if (obj && typeof obj === 'object') {
          pack.damageTypes[ns + ':' + dmg[1]] = { key: ns + ':' + dmg[1], message: dpText(obj.message || obj.death_message, ''), messageId: obj.message_id || '', exhaustion: Number(obj.exhaustion) || 0, scaling: obj.scaling || 'when_caused_by_living_non_player' };
          pack.stats.damageTypes++; pack.raw['data/' + ns + '/damage_type/' + dmg[1] + '.json'] = text;
        } else pack.stats.skipped++;
      } else if (flat) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const pr = dpFlatPreset(obj, ns + ':' + flat[1]);
        if (pr) { pack.flatPresets[pr.key] = pr; pack.stats.worldPresets++; pack.raw['data/' + ns + '/worldgen/flat_level_generator_preset/' + flat[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('超平坦预设（没有可用的层）'); }
      } else if (cbiome) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const cb = dpCustomBiome(obj, ns + ':' + cbiome[1]);
        if (cb) { pack.biomes[cb.key] = cb; pack.stats.biomes = (pack.stats.biomes || 0) + 1; pack.raw['data/' + ns + '/worldgen/biome/' + cbiome[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('自定义群系（JSON 不是对象）'); }
      } else if (cfeat) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const cf = dpConfiguredFeature(obj, ns + ':' + cfeat[1]);
        if (cf && !cf.error) { pack.configuredFeatures[cf.key] = cf; pack.raw['data/' + ns + '/worldgen/configured_feature/' + cfeat[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('自定义特征（' + ((cf && cf.error) || '认不出') + '）'); }
      } else if (pfeat) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const pf = dpPlacedFeature(obj, ns + ':' + pfeat[1]);
        if (pf && !pf.error) { pack.placedFeatures[pf.key] = pf; pack.stats.features++; pack.raw['data/' + ns + '/worldgen/placed_feature/' + pfeat[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('特征放置（' + ((pf && pf.error) || '认不出') + '）'); }
      } else if (nset) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const nso = dpNoiseSettings(obj, ns + ':' + nset[1]);
        if (nso && !nso.error) { pack.noiseSettings[nso.key] = nso; pack.stats.noiseSettings++; pack.raw['data/' + ns + '/worldgen/noise_settings/' + nset[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('噪声设置（' + ((nso && nso.error) || '认不出') + '）'); }
      } else if (cdimType) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const dt = dpDimensionType(obj, ns + ':' + cdimType[1]);
        if (dt) { pack.dimTypes[dt.key] = dt; pack.stats.dimensionTypes++; pack.raw['data/' + ns + '/dimension_type/' + cdimType[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('维度类型（JSON 不是对象）'); }
      } else if (cdim) {
        let obj = null;
        try { obj = JSON.parse(text); } catch (e) { pack.stats.skipped++; continue; }
        const cd = dpDimension(obj, ns + ':' + cdim[1]);
        if (cd && !cd.error) { pack.dimensions[cd.key] = cd; pack.stats.dimensions++; pack.raw['data/' + ns + '/dimension/' + cdim[1] + '.json'] = text; }
        else { pack.stats.skipped++; bad('自定义维度（' + ((cd && cd.error) || '认不出') + '）'); }
      } else if (/^(worldgen|dimensions?|dimension_type|biome|worldgen\/|tags\/entity_types?|tags\/fluids?|tags\/functions?)\//.test(rest)) {
        bad(rest.split('/')[0]);
      }
    }
    // 维度引用的数据包噪声设置：文件读完后再对应（跨文件顺序无关）
    for (const dk in pack.dimensions) {
      const d = pack.dimensions[dk];
      if (d.gen === 'noise' && d.settingsRef && !d.noiseSettingsObj) {
        const ns = pack.noiseSettings[d.settingsRef];
        if (ns) { d.noiseSettingsObj = ns.raw; d.seaLevel = ns.sea_level; d.noiseSettingsRef = d.settingsRef; delete d.settingsRef; }
        else { delete pack.dimensions[dk]; pack.stats.dimensions = Object.keys(pack.dimensions).length; pack.stats.skipped++; bad('自定义维度（找不到噪声设置 ' + d.settingsRef + '）'); }
      } else if (d.gen === 'noise' && d.noiseSettingsObj) {
        d.seaLevel = Number.isFinite(+d.seaLevel) ? +d.seaLevel : (d.noiseSettingsObj.sea_level != null ? +d.noiseSettingsObj.sea_level : 63);
        delete d.settingsRef;
      }
    }
    // 结构二进制放 IndexedDB：localStorage 只有 5 MB，一个 48³ 的结构就放不下
    if (bins.length) {
      if (typeof DPStruct === 'undefined') { pack.structIds = []; pack.stats.structures = 0; bad('结构（这个版本没有结构存储）'); }
      else {
        try { await DPStruct.putPack(name, bins); }
        catch (e) { pack.structIds = []; pack.stats.structures = 0; bad('结构（写入失败：' + ((e && e.message) || e) + '）'); }
      }
    }
    const i = this.packs.findIndex((p) => p.name === name), prev = i >= 0 ? this.packs[i] : null;
    if (i >= 0) this.packs[i] = pack; else this.packs.push(pack);
    try { this.save(); }
    catch (e) { if (prev) this.packs[i] = prev; else this.packs.pop(); this.apply(); throw e; }
    this.apply();
    return pack;
  },
  remove(name) {
    this.packs = this.packs.filter((p) => p.name !== name);
    if (typeof DPStruct !== 'undefined') DPStruct.delPack(name);
    this.save(); this.apply();
  },
  setOn(name, on) {
    const p = this.find(name);
    if (!p) return;
    p.on = !!on;
    this.save(); this.apply();
  },
  setAll(on) {
    for (const p of this.packs) p.on = !!on;
    this.save(); this.apply();
  },

  // 还原成原版配方，再按顺序把启用的包装回去（自定义配方排在前面：同名优先）
  apply() {
    if (typeof RECIPES === 'undefined') return null;
    if (!this.base) {
      this.base = {
        recipes: RECIPES.slice(),
        cooking: Object.fromEntries(Object.keys(COOKING).map((k) => [k, Object.assign({}, COOKING[k])])),
        stone: JSON.parse(JSON.stringify(STONECUTTING)),
        smith: SMITHING.slice(),
        tags: Object.assign({}, (self.RECIPE_DATA && self.RECIPE_DATA.tags) || {}),
      };
    }
    const b = this.base;
    RECIPES.length = 0; for (const r of b.recipes) RECIPES.push(r);
    for (const k in COOKING) { const m = COOKING[k]; for (const id in m) delete m[id]; Object.assign(m, b.cooking[k] || {}); }
    for (const id in STONECUTTING) delete STONECUTTING[id];
    for (const id in b.stone) STONECUTTING[id] = b.stone[id].map((r) => Object.assign({}, r));
    SMITHING.length = 0; for (const s of b.smith) SMITHING.push(s);
    const tags = (self.RECIPE_DATA && RECIPE_DATA.tags) || null;
    if (tags) {
      for (const t in tags) if (!(t in b.tags)) delete tags[t];
      for (const t in b.tags) tags[t] = b.tags[t];
    }
    const craft = [], smith = [], stone = [], cook = [];
    for (const p of this.enabled()) {
      for (const it of p.items) {
        if (it.cls === 'craft') craft.push(it.rec);
        else if (it.cls === 'smith') smith.push(it.rec);
        else if (it.cls === 'stone') stone.push(it);
        else if (it.cls === 'cook') cook.push(it);
      }
    }
    // 自定义的排在前面（原版同名配方先匹配会盖住自定义的）
    for (let i = craft.length - 1; i >= 0; i--) RECIPES.unshift(craft[i]);
    for (let i = smith.length - 1; i >= 0; i--) SMITHING.unshift(smith[i]);
    for (const s of stone) for (const id of s.ing) (STONECUTTING[id] = STONECUTTING[id] || []).unshift({ result: s.result, count: s.count });
    for (const c of cook) { const m = COOKING[c.kind] || (COOKING[c.kind] = {}); for (const id of c.ing) m[id] = { result: c.result, xp: c.xp, time: c.time }; }
    // 标签：先注册带命名空间的键，再给不带命名空间的短名（自定义的盖住同名的原版标签）
    if (tags) {
      const shorts = {};
      for (const p of this.enabled()) {
        for (const t in p.tags) {
          tags[t] = p.tags[t].slice();
          const short = t.slice(t.indexOf(':') + 1);
          if (!shorts[short] || t.indexOf('minecraft:') === 0) shorts[short] = tags[t];
        }
      }
      for (const s in shorts) tags[s] = shorts[s];
    }
    // 方块标签：连锁挖掘的「同标签」模式直接读这张表
    this.blockTags = {};
    for (const p of this.enabled()) for (const t in p.blockTags) this.blockTags[t] = p.blockTags[t].slice();
    if (typeof self !== 'undefined') self.__chainTagDirty = true;
    // 注册表：物品修改器 / 自定义附魔 / 伤害类型 / 超平坦预设 / 自定义群系 / 自定义维度与维度类型
    this.itemModifiers = {}; this.enchants = {}; this.damageTypes = {}; this.flatPresets = {}; this.customBiomes = {}; this.dimensions = {}; this.dimTypes = {}; this.configuredFeatures = {}; this.placedFeatures = {}; this.noiseSettings = {};
    for (const p of this.enabled()) {
      dpHydratePackFeatures(p);
      Object.assign(this.itemModifiers, p.itemMods || {});
      Object.assign(this.enchants, p.enchants || {});
      Object.assign(this.damageTypes, p.damageTypes || {});
      Object.assign(this.flatPresets, p.flatPresets || {});
      for (const k in (p.biomes || {})) this.customBiomes[k] = p.biomes[k];
      Object.assign(this.dimTypes, p.dimTypes || {});
      Object.assign(this.noiseSettings, p.noiseSettings || {});
      for (const k in (p.dimensions || {})) this.dimensions[k] = Object.assign({}, p.dimensions[k]);
      Object.assign(this.configuredFeatures, p.configuredFeatures || {});
      Object.assign(this.placedFeatures, p.placedFeatures || {});
    }
    // 自定义群系分到固定的运行期群系 ID（160 起，最多 64 个）：超平坦区块用它存进 biome 数组，
    // 水色 / 温度查全局 BIOME_WATER、BIOME_TEMP，F3 群系名查 BIOMES。
    this._cbIds = 0;
    if (typeof BIOMES !== 'undefined') {
      for (const k in this.customBiomes) {
        const id = 160 + this._cbIds++;
        if (id > 223) { delete this.customBiomes[k].id; break; }
        const b = this.customBiomes[k]; b.id = id;
        BIOMES[id] = b.name;
        if (typeof BIOME_WATER !== 'undefined') BIOME_WATER[id] = (b.water || BIOME_WATER_DEFAULT).slice();
        if (typeof BIOME_TEMP !== 'undefined') BIOME_TEMP[id] = b.temp;
      }
    }
    try { if (typeof initCustomBiomeVisuals === 'function') initCustomBiomeVisuals(); } catch (e) { /* terrain2.js not loaded yet */ }
    try { if (typeof game !== 'undefined' && game && game.chunkWorker && game.chunkWorker.ready) game.chunkWorker.syncDp(); } catch (e) { /* 世界尚未创建或不支持区块线程 */ }
    // 自定义维度：解析它的维度类型（自定义 dimension_type 或原版三种），并把中文名挂到维度显示表
    for (const k in this.dimensions) {
      const d = this.dimensions[k];
      if (d.gen === 'noise' && d.settingsRef && !d.noiseSettingsObj) {
        const ns = this.noiseSettings[d.settingsRef];
        if (ns) { d.noiseSettingsObj = ns.raw; d.seaLevel = ns.sea_level; d.noiseSettingsRef = d.settingsRef; delete d.settingsRef; }
      }
      if (d.gen === 'noise' && d.noiseSettingsObj) { if (!Number.isFinite(+d.seaLevel)) d.seaLevel = 63; delete d.settingsRef; }
      d.typeDef = this.dimTypes[d.type] || dpVanillaDimType(d.type) || dpVanillaDimType('minecraft:overworld');
      // flat 维度的群系：数据包自定义群系原样保留；原版的 minecraft:xxx 转成本引擎超平坦群系
      if (d.gen === 'flat' && d.biome && !this.customBiomes[d.biome]) d.biome = flatBiomeId(dpStrip(d.biome));
    }
    if (typeof DIM_CN !== 'undefined') {
      for (const k of this._dimCnKeys || []) { delete DIM_CN[k]; if (typeof SM_DIM_CN !== 'undefined') delete SM_DIM_CN[k]; if (typeof XW_DIM_CN !== 'undefined') delete XW_DIM_CN[k]; }
      this._dimCnKeys = [];
      for (const k in this.dimensions) {
        const d = this.dimensions[k], nm = d.name || (d.typeDef && d.typeDef.name) || k;
        DIM_CN[k] = nm; if (typeof SM_DIM_CN !== 'undefined') SM_DIM_CN[k] = nm; if (typeof XW_DIM_CN !== 'undefined') XW_DIM_CN[k] = nm;
        this._dimCnKeys.push(k);
      }
    }
    this.installEnchants();
    // 战利品表 / 进度 / 谓词：由各自的模块按启用包重建（停用的包立刻失效）
    try { if (typeof DPStruct !== 'undefined') DPStruct.warm(this); } catch (e) { /* dpstruct.js not loaded yet */ }
    try { if (typeof DPLoot !== 'undefined') DPLoot.apply(this); } catch (e) { if (!e || !/before initialization/.test(String(e.message))) console.warn('[数据包] 战利品表', e); }
    try { if (typeof DPAdv !== 'undefined') DPAdv.apply(this); } catch (e) { if (!e || !/before initialization/.test(String(e.message))) console.warn('[数据包] 进度', e); }
    const sum = (k) => this.enabled().reduce((n, p) => n + ((p.stats && p.stats[k]) || 0), 0);
    return { recipes: sum('recipes'), functions: sum('functions'), structures: sum('structures'), loot: sum('loot'), advancements: sum('advancements'), predicates: sum('predicates'),
      itemModifiers: sum('itemModifiers'), enchantments: sum('enchantments'), damageTypes: sum('damageTypes'), worldPresets: sum('worldPresets'), biomes: sum('biomes'), dimensions: sum('dimensions'), dimensionTypes: sum('dimensionTypes'), noiseSettings: sum('noiseSettings'), features: sum('features') };
  },

  // 把启用的自定义附魔挂进 ENCH（/enchant、铁砧、提示框都走这一张表）
  installEnchants() {
    if (typeof ENCH === 'undefined') return;
    for (const k of this._enchKeys || []) { if (ENCH[k] && ENCH[k].custom) delete ENCH[k]; if (typeof NET_ENCH_CN !== 'undefined') delete NET_ENCH_CN[k]; }
    this._enchKeys = [];
    const idsOf = (v, fallback) => {
      if (v == null) return fallback;
      const one = (x) => typeof x === 'string' ? (x[0] === '#' ? dpTag(x) : itemIds(dpStrip(x))) : [];
      const out = Array.isArray(v) ? [...new Set(v.flatMap(one))] : one(v);
      return out.length ? out : fallback;
    };
    const swords = ['wooden_sword', 'stone_sword', 'iron_sword', 'golden_sword', 'diamond_sword', 'netherite_sword'].flatMap((k) => itemIds(k));
    for (const key in this.enchants) {
      const E0 = this.enchants[key];
      if (ENCH[key] && !ENCH[key].custom) continue; // 不覆盖原版
      const sup = idsOf(E0.supported, swords), prim = idsOf(E0.primary, sup);
      const E = { key, cn: E0.cn || key, max: E0.max || 1, weight: E0.weight || 1, anvil: E0.anvil || 0,
        minC: [0, 1], maxC: [0, 1], ex: new Set(), treasure: false, curse: false, table: false, trade: false,
        sup: new Set(sup), prim: new Set(prim), custom: true, effects: E0.effects || {} };
      // minecraft:damage / damage_protection / knockback 的等级公式：
      // add / linear（base + per_level_above_first × (等级-1)）
      const effectValue = (names) => {
        for (const name of names) {
          const list = E.effects[name];
          for (const it of Array.isArray(list) ? list : (list ? [list] : [])) {
            const v = it && it.effect && it.effect.value;
            if (!v) continue;
            if (typeof v === 'number') return { base: v, per: 0 };
            if (v.type === 'minecraft:add' && v.value != null) return { base: Number(v.value) || 0, per: 0 };
            if (v.type === 'minecraft:linear' || v.base != null) return { base: Number(v.base) || 0, per: Number(v.per_level_above_first) || 0 };
          }
        }
        return null;
      };
      E.dmg = effectValue(['minecraft:damage']);
      E.prot = effectValue(['minecraft:damage_protection', 'minecraft:protection']);
      E.kb = effectValue(['minecraft:knockback']);
      ENCH[key] = E;
      if (typeof NET_ENCH_CN !== 'undefined') NET_ENCH_CN[key] = E.cn;
      this._enchKeys.push(key);
    }
  },

  // 供 /item modify 使用
  itemModifier(id) { return this.itemModifiers ? this.itemModifiers[dpStrip(id)] : null; },
  damageType(id) { return this.damageTypes ? this.damageTypes[dpStrip(id)] : null; },

  // /function <命名空间>:<路径>
  run(g, id, depth) {
    const key = dpStrip(id);
    if (!key) return false;
    const pack = this.enabled().find((p) => p.fns && p.fns[key]);
    if (!pack) return false;
    if (this.depth > 32) { g.ui.message('函数调用太深（超过 32 层），已停下', '#FF5555'); return true; }
    const lines = pack.fns[key];
    const p = g.player;
    const src = { pos: [...p.pos], rot: [p.yaw, p.pitch], entity: p, name: '函数', fn: key,
      say: (m, color, always) => g.ui.message(m, color || '#AAAAAA', always),
      fail: (m) => g.ui.message(m, '#FF5555') };
    this.depth++;
    try {
      for (const line of lines) {
        // 每行自己跑一遍（cmdExec 出错时会通过 src.fail 把原因写进聊天框）
        cmdExec(g, line[0] === '/' ? line : '/' + line, src);
      }
    } finally { this.depth--; }
    return true;
  },
  // 命令补全用：所有启用包里的函数名
  names() { const out = []; for (const p of this.enabled()) for (const k in p.fns) out.push(k); return out; },
  // 启动时调用（main.js 里 Game 建好前、脚本加载后都可以）
  boot() { try { this.load(); this.apply(); } catch (e) { console.warn('[数据包] 启动应用失败', e); } },
};

// ---- 数据包管理界面（创建世界 -> 更多 -> 数据包） ----
class DataPacksScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '数据包');
    this.parent = parent;
    this.pauses = game.state === 'play';
    this.titleY = 12;
    this.note = ''; this.noteColor = '#A0A0A0'; this.busy = ''; this.rows = []; this.del = []; this.scroll = 0;
    this.layout();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, w = [];
    const narrow = u.w < 326, compact = !narrow && u.h < 230;
    this.narrowUI = narrow; this.compactUI = compact;
    if (narrow) {
      // 窄屏竖屏：六个按钮排成三行两列，列表在按钮上方可滚动
      this.titleY = 4;
      const vsh = u.h < 200, bh = vsh ? 18 : 20, stp = vsh ? 22 : 24;
      const W = u.w - 12, hw = Math.floor((W - 4) / 2), by = u.h - (vsh ? 24 : 42), by2 = by - stp, by3 = by2 - stp;
      w.push({ x: 6, y: by3, w: hw, h: bh, gold: true, label: () => (this.busy || '导入 zip…'), enabled: !this.busy, onClick: () => this.pick() });
      w.push({ x: 10 + hw, y: by3, w: hw, h: bh, label: '开发数据包', tip: ['不用写代码：点格子做合成配方、勾方块做标签、拼命令做函数', '做完一键保存启用，也能导出 zip 分享'], onClick: () => { if (typeof DataPackDevScreen === 'function') this.game.ui.open(new DataPackDevScreen(this.game, this)); } });
      w.push({ x: 6, y: by2, w: hw, h: bh, label: '示例包', tip: ['生成一个能直接用的示例数据包', '含配方、函数、方块标签、战利品表、进度，可照着改'], onClick: () => this.sample() });
      w.push({ x: 10 + hw, y: by2, w: hw, h: bh, label: '完成', onClick: () => this.back() });
      w.push({ x: 6, y: by, w: hw, h: bh, label: '全部启用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(true); this.layout(); } });
      w.push({ x: 10 + hw, y: by, w: hw, h: bh, label: '全部停用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(false); this.layout(); } });
      this.widgets = w;
      this.listX = 6; this.listW = W; this.listTop = 40; this.listBottom = by3 - 4; this.rowH = 40; this.headY = 18;
      this.visible = Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
      return;
    }
    let bw = 80, gap = 4, n = 4, total = n * bw + (n - 1) * gap;
    let by, by2, x0 = Math.round(cx - total / 2), bh = 20;
    if (compact) {
      // 手机横屏 422×195：标题一行、四个操作一排、启用/停用一排，列表显示 3 条并可滑动
      this.titleY = 4;
      bh = 16; gap = 4; total = u.w - 8; bw = Math.floor((total - 3 * gap) / 4); x0 = 4;
      by = u.h - 22; by2 = by - (bh + gap);
      this.widgets = [
        { x: x0, y: by2, w: bw, h: bh, gold: true, label: () => (this.busy || '导入 zip…'), enabled: !this.busy, onClick: () => this.pick() },
        { x: x0 + bw + gap, y: by2, w: bw, h: bh, label: '开发数据包', tip: ['不用写代码：点格子做合成配方、勾方块做标签、拼命令做函数', '做完一键保存启用，也能导出 zip 分享'], onClick: () => { if (typeof DataPackDevScreen === 'function') this.game.ui.open(new DataPackDevScreen(this.game, this)); } },
        { x: x0 + 2 * (bw + gap), y: by2, w: bw, h: bh, label: '示例包', tip: ['生成一个能直接用的示例数据包', '含配方、函数、方块标签、战利品表、进度，可照着改'], onClick: () => this.sample() },
        { x: x0 + 3 * (bw + gap), y: by2, w: bw, h: bh, label: '完成', onClick: () => this.back() },
        { x: 4, y: by, w: Math.floor((u.w - 12) / 2), h: bh, label: '全部启用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(true); this.layout(); } },
        { x: 8 + Math.floor((u.w - 12) / 2), y: by, w: Math.floor((u.w - 12) / 2), h: bh, label: '全部停用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(false); this.layout(); } },
      ];
      this.listX = 4; this.listW = u.w - 8; this.listTop = 40; this.listBottom = by2 - 3; this.rowH = 34; this.headY = 19;
      this.visible = Math.max(1, Math.floor((this.listBottom - this.listTop - 1) / this.rowH));
      return;
    }
    this.titleY = 12;
    by = u.h - 42; by2 = by - 24;
    w.push({ x: x0, y: by2, w: bw, h: 20, gold: true, label: () => (this.busy || '导入 zip…'), enabled: !this.busy, onClick: () => this.pick() });
    w.push({ x: x0 + bw + gap, y: by2, w: bw, h: 20, label: '开发数据包', tip: ['不用写代码：点格子做合成配方、勾方块做标签、拼命令做函数', '做完一键保存启用，也能导出 zip 分享'], onClick: () => { if (typeof DataPackDevScreen === 'function') this.game.ui.open(new DataPackDevScreen(this.game, this)); } });
    w.push({ x: x0 + 2 * (bw + gap), y: by2, w: bw, h: 20, label: '示例包', tip: ['生成一个能直接用的示例数据包', '含配方、函数、方块标签、战利品表、进度，可照着改'], onClick: () => this.sample() });
    w.push({ x: x0 + 3 * (bw + gap), y: by2, w: bw, h: 20, label: '完成', onClick: () => this.back() });
    const half = Math.floor((total - gap) / 2);
    w.push({ x: x0, y: by, w: half, h: 20, label: '全部启用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(true); this.layout(); } });
    w.push({ x: x0 + half + gap, y: by, w: half, h: 20, label: '全部停用', enabled: !!DataPacks.packs.length, onClick: () => { DataPacks.setAll(false); this.layout(); } });
    this.widgets = w;
    this.listX = Math.round((u.w - Math.min(440, u.w - 24)) / 2); this.listW = Math.min(440, u.w - 24);
    this.listTop = 54; this.listBottom = by2 - 4; this.rowH = 40; this.headY = 30;
    this.visible = Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  say(t, bad) { this.note = t; this.noteColor = bad ? '#FF6060' : '#55FF55'; this.layout(); }
  pick() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.style.display = 'none';
    inp.onchange = () => { const f = inp.files && inp.files[0]; if (f) this.importFile(f); inp.remove(); };
    document.body.appendChild(inp); inp.click();
  }
  async importFile(file) {
    this.busy = '正在解析…'; this.layout(); this.note = '';
    try {
      const buf = await file.arrayBuffer();
      const pack = await DataPacks.addZip(buf, file.name);
      const st = pack.stats;
      const skip = Object.keys(st.unsupported || {}).map((k) => k + ' ' + st.unsupported[k]).join('、');
      this.busy = '';
      this.say('已导入「' + pack.name + '」：配方 ' + st.recipes + '、函数 ' + st.functions + '、物品标签 ' + st.tags + '、方块标签 ' + (st.blockTags || 0) +
        (st.itemModifiers ? '、物品修改器 ' + st.itemModifiers : '') + (st.enchantments ? '、附魔 ' + st.enchantments : '') +
        (st.damageTypes ? '、伤害类型 ' + st.damageTypes : '') + (st.worldPresets ? '、超平坦预设 ' + st.worldPresets : '') + (st.biomes ? '、自定义群系 ' + st.biomes : '') + (st.dimensions ? '、自定义维度 ' + st.dimensions : '') + (st.noiseSettings ? '、噪声设置 ' + st.noiseSettings : '') + (st.features ? '、自定义特征 ' + st.features : '') +
        (st.skipped ? '，跳过 ' + st.skipped + ' 条认不出的' : '') + (skip ? '；不支持的内容：' + skip : ''));
      this.game.ui.message('已导入数据包「' + pack.name + '」', '#55FF55');
    } catch (e) {
      this.busy = '';
      this.say('导入失败：' + (e && e.message ? e.message : e), true);
    }
  }
  async sample() {
    if (this.busy) return;
    this.busy = '正在生成示例…'; this.layout();
    try {
      const enc = new TextEncoder();
      const add = (f, o) => files.push({ name: f, data: enc.encode(typeof o === 'string' ? o : JSON.stringify(o, null, 2)) });
      const files = [];
      add('pack.mcmeta', { pack: { pack_format: 48, description: 'OpusMC 示例数据包：照着改就能做出自己的包' } });
      add('data/opusmc/recipe/diamond_from_coal.json', { type: 'minecraft:crafting_shaped', pattern: ['CCC', 'CCC', 'CCC'], key: { C: { item: 'minecraft:coal' } }, result: { id: 'minecraft:diamond', count: 1 } });
      add('data/opusmc/function/hello.mcfunction', 'say 你好，这是数据包里的函数\ngive @p apple 2\n# 以 # 开头的是注释，不会执行');
      add('data/opusmc/tags/block/good_logs.json', { values: ['minecraft:oak_log', 'minecraft:spruce_log', 'minecraft:birch_log', 'minecraft:jungle_log', 'minecraft:acacia_log', 'minecraft:dark_oak_log', 'minecraft:mangrove_log', 'minecraft:cherry_log'] });
      add('data/opusmc/loot_table/gift.json', { type: 'minecraft:chest', pools: [{ rolls: 1, entries: [{ type: 'minecraft:item', name: 'minecraft:diamond', functions: [{ function: 'minecraft:set_count', count: { min: 1, max: 3 } }] }, { type: 'minecraft:item', name: 'minecraft:bread', weight: 2, functions: [{ function: 'minecraft:set_count', count: 5 }] }] }] });
      add('data/opusmc/advancement/root.json', { display: { icon: { id: 'minecraft:command_block' }, title: '示例包已生效', description: '看到这条说明数据包导入成功', frame: 'task' }, criteria: { tick: { trigger: 'minecraft:tick' } } });
      add('data/opusmc/worldgen/configured_feature/aurora_bloom.json', { type: 'minecraft:simple_block', to_place: { type: 'minecraft:simple_state_provider', state: { Name: 'minecraft:blue_orchid' } } });
      add('data/opusmc/worldgen/placed_feature/aurora_bloom_patch.json', { feature: 'opusmc:aurora_bloom', placement: [
        { type: 'minecraft:count', count: 12 }, { type: 'minecraft:in_square' }, { type: 'minecraft:heightmap', heightmap: 'MOTION_BLOCKING' }] });
      add('data/opusmc/worldgen/configured_feature/aurora_orchid_patch.json', { type: 'minecraft:random_patch', to_place: { type: 'minecraft:simple_state_provider', state: { Name: 'minecraft:blue_orchid' } }, tries: 16, xz_spread: 6, y_spread: 2 });
      add('data/opusmc/worldgen/placed_feature/aurora_orchid_cluster.json', { feature: 'opusmc:aurora_orchid_patch', placement: [
        { type: 'minecraft:count', count: 2 }, { type: 'minecraft:in_square' }, { type: 'minecraft:heightmap', heightmap: 'OCEAN_FLOOR' },
        { type: 'minecraft:block_predicate_filter', predicate: { predicate_type: 'minecraft:would_survive' } }] });
      add('data/opusmc/worldgen/configured_feature/aurora_ore.json', { type: 'minecraft:ore', size: 5, discard_chance_on_air_exposure: 0, targets: [
        { target: { predicate_type: 'minecraft:block_match', block: 'minecraft:dirt' }, state: { Name: 'minecraft:diamond_ore' } }] });
      add('data/opusmc/worldgen/placed_feature/aurora_ore_vein.json', { feature: 'opusmc:aurora_ore', placement: [
        { type: 'minecraft:count', count: 4 }, { type: 'minecraft:in_square' },
        { type: 'minecraft:height_range', height: { type: 'minecraft:uniform', min_inclusive: { above_bottom: 1 }, max_inclusive: { above_bottom: 2 } } }] });
      add('data/opusmc/worldgen/configured_feature/aurora_deep_ore.json', { type: 'minecraft:ore', size: 6, discard_chance_on_air_exposure: 0, targets: [
        { target: { predicate_type: 'minecraft:block_match', block: 'minecraft:stone' }, state: { Name: 'minecraft:diamond_ore' } },
        { target: { predicate_type: 'minecraft:block_match', block: 'minecraft:deepslate' }, state: { Name: 'minecraft:diamond_ore' } }] });
      add('data/opusmc/worldgen/placed_feature/aurora_deep_ore_vein.json', { feature: 'opusmc:aurora_deep_ore', placement: [
        { type: 'minecraft:count', count: 6 }, { type: 'minecraft:in_square' },
        { type: 'minecraft:height_range', height: { type: 'minecraft:uniform', min_inclusive: { absolute: -58 }, max_inclusive: { absolute: -28 } } }] });
      add('data/opusmc/worldgen/biome/aurora_glow.json', { display: '极光草甸', temperature: 0.5, downfall: 0.5, has_precipitation: false,
        features: [['opusmc:aurora_bloom_patch', 'opusmc:aurora_orchid_cluster'], ['opusmc:aurora_ore_vein', 'opusmc:aurora_deep_ore_vein']],
        effects: { grass_color: '#52e8b4', foliage_color: '#7dffd0', water_color: '#27b8ff' },
        attributes: { 'minecraft:visual/sky_color': '#5b2a86', 'minecraft:visual/fog_color': '#b06cff', 'minecraft:visual/water_fog_color': '#0b3f7a' } });
      add('data/opusmc/worldgen/flat_level_generator_preset/aurora_flat.json', { display: '极光草甸（示例）',
        settings: { biome: 'opusmc:aurora_glow', layers: [{ block: 'minecraft:bedrock', height: 1 }, { block: 'minecraft:dirt', height: 2 }, { block: 'minecraft:grass_block', height: 1 }] } });
      add('data/opusmc/dimension_type/aurora_type.json', { display: '极光维度', effects: 'minecraft:overworld', ambient_light: 0.04, fixed_time: 6000, has_skylight: true, natural: true, bed_works: true });
      add('data/opusmc/dimension/aurora_hall.json', { display: '极光大厅', type: 'opusmc:aurora_type',
        generator: { type: 'minecraft:flat', settings: { biome: 'opusmc:aurora_glow', lakes: false, features: false, layers: [{ block: 'minecraft:bedrock', height: 1 }, { block: 'minecraft:dirt', height: 2 }, { block: 'minecraft:grass_block', height: 1 }] } } });
      add('data/opusmc/dimension_type/ember_type.json', { display: '余烬维度', effects: 'minecraft:the_nether', ambient_light: 0.1, fixed_time: 18000, has_skylight: false, natural: false });
      add('data/opusmc/dimension/ember_hall.json', { display: '余烬大厅', type: 'opusmc:ember_type',
        generator: { type: 'minecraft:flat', settings: { biome: 'minecraft:nether_wastes', features: false, layers: [{ block: 'minecraft:bedrock', height: 1 }, { block: 'minecraft:netherrack', height: 3 }] } } });
      add('data/opusmc/dimension/aurora_hill.json', { display: '极光山丘', type: 'opusmc:aurora_type',
        generator: { type: 'minecraft:noise', settings: 'minecraft:overworld', biome_source: { type: 'minecraft:fixed', biome: 'opusmc:aurora_glow' } } });
      const zip = dpZip(files);
      const pack = await DataPacks.addZip(zip.buffer, '示例数据包');
      this.busy = '';
      this.say('已生成「' + pack.name + '」：试试 9 个煤炭合成钻石、/function opusmc:hello、/loot give @p loot opusmc:gift；创建普通世界时会随机混入极光草甸斑块，创建超平坦世界或单一生物群系的普通世界时群系可选「极光草甸」；用 /tpdim opusmc:aurora_hall、/tpdim opusmc:ember_hall 进入超平坦/下界风格维度，用 /tpdim opusmc:aurora_hill 进入真实噪声地形 + 极光草甸的自定义维度（都会按群系 features 长蓝兰花丛、泥土/地下生钻石矿脉）');
      this.game.ui.message('示例数据包已导入，进度里能看到「示例包已生效」', '#55FF55');
    } catch (e) {
      this.busy = '';
      this.say('生成失败：' + ((e && e.message) || e), true);
    }
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, W = this.listW, x0 = this.listX, nar = this.narrowUI, compact = this.compactUI;
    this.rows = []; this.del = [];
    const tipTxt = compact ? '支持：配方、函数、标签、结构、战利品表、进度、谓词、超平坦预设、群系、维度、噪声设置、特征；点包名看内容'
      : '支持：配方（合成 / 熔炉 / 切石 / 锻造等）、函数、物品与方块标签、结构、战利品表、进度、谓词、超平坦预设、自定义群系、自定义维度（flat / 主世界类噪声 / 自定义噪声设置）、自定义特征（矿脉 / 单方块 / 花丛 / 树 / 晶洞 / 方块柱等原版特征）；点包名看内容、导出 zip';
    let head = [];
    if (this.busy) head = [[this.busy, '#FFFF55']];
    else if (this.note) head = (typeof fbWrap === 'function' ? fbWrap(this.note, W - 4, 2) : [this.note]).slice(0, 2).map((t) => [t, this.noteColor]);
    else if (!compact) head = (typeof fbWrap === 'function' ? fbWrap(tipTxt, W - 4, 2) : [tipTxt]).slice(0, 2).map((t) => [t, '#A0A0A0']);
    else head = [[tipTxt, '#A0A0A0']];
    head.forEach(([t, col], i) => Font.center(c, fitText(t, W), cx, this.headY + i * 10, col));
    const topY = this.headY + head.length * 10;
    if (compact && topY > this.listTop) { /* 紧凑屏列表固定从 40 开始，长备注优先顶部两条 */ }
    const cnt = '共 ' + DataPacks.packs.length + ' 个' + (DataPacks.packs.length > this.visible ? ' · 滑动翻页' : '');
    Font.draw(c, fitText(cnt, 90), ui.w - 6 - Font.width(fitText(cnt, 90)), this.titleY, '#9A9A9A');
    if (!DataPacks.packs.length) {
      Font.center(c, '还没有数据包', cx, this.listTop + 18, '#A0A0A0');
      Font.center(c, fitText('点「导入 zip…」选一个原版或社区数据包', W), cx, this.listTop + 32, '#707070');
      Font.center(c, fitText('世界生成支持超平坦预设、自定义群系（超平坦、单一生物群系与普通多群系随机主世界均可选/混入）、自定义维度（flat / 主世界类噪声均走完整地形）与自定义群系特征（矿脉 / 单方块 / 花丛随机斑块，超平坦与所有 1.18+ 普通/自定义噪声维度都会生成）；支持自定义噪声设置（1.18 主世界 -64~320 高度、海平面等参数）；自定义结构自动生成暂不支持', W), cx, this.listTop + 46, '#606060');
    } else {
      let y = this.listTop;
      const maxScroll = Math.max(0, DataPacks.packs.length - this.visible);
      if (this.scroll > maxScroll) this.scroll = maxScroll;
      const shown = DataPacks.packs.slice(this.scroll, this.scroll + this.visible);
      const boxH = this.rowH - 2, l0 = compact ? 2 : 3, l1 = compact ? 11 : 14, l2 = compact ? 21 : 26;
      for (const p of shown) {
        if (y + boxH > this.listBottom) break;
        const on = p.on !== false;
        const box = { x: x0, y, w: W, h: boxH };
        if (ui.hit(box)) { c.fillStyle = 'rgba(255,255,255,0.08)'; c.fillRect(x0, y, W, boxH); }
        Font.draw(c, on ? '开' : '关', x0 + 3, y + l0, on ? '#55FF55' : '#808080');
        Font.draw(c, fitText(p.name, W - 56), x0 + 22, y + l0, on ? '#FFFFFF' : '#A0A0A0');
        const st = p.stats || {};
        const bits = [];
        for (const [k, lbl] of [['recipes', '配方'], ['functions', '函数'], ['tags', '物品标签'], ['blockTags', '方块标签'], ['structures', '结构'], ['loot', '战利品'], ['advancements', '进度'], ['predicates', '谓词'], ['itemModifiers', '物品修改器'], ['enchantments', '附魔'], ['damageTypes', '伤害类型'], ['worldPresets', '预设'], ['biomes', '群系'], ['dimensions', '维度'], ['noiseSettings', '噪声设置'], ['features', '特征']]) if (st[k]) bits.push(lbl + ' ' + st[k]);
        if (st.skipped) bits.push('跳过 ' + st.skipped);
        Font.draw(c, fitText(bits.length ? bits.join(bits.length >= 7 ? '·' : ' · ') : '没有可用的内容', W - 36), x0 + 22, y + l1, '#808080');
        const uns = Object.keys(st.unsupported || {});
        if (uns.length) Font.draw(c, fitText('不支持：' + uns.map((k) => k + ' ' + st.unsupported[k]).join('、'), W - 36), x0 + 22, y + l2, '#707070');
        else Font.draw(c, on ? '点一下停用' : '点一下启用', x0 + 22, y + l2, '#606060');
        // 右侧的删除
        const dr = { x: x0 + W - 25, y: y + (compact ? 7 : 10), w: 21, h: compact ? 17 : 18 };
        c.fillStyle = 'rgba(255,80,80,0.18)'; c.fillRect(dr.x, dr.y, dr.w, dr.h);
        Font.center(c, '删', dr.x + dr.w / 2, dr.y + (compact ? 4 : 5), '#FF8888');
        this.rows.push(Object.assign({ p }, box));
        this.del.push(Object.assign({ p }, dr));
        y += this.rowH;
      }
      if (DataPacks.packs.length > this.visible) {
        // 右侧细滚动条，提示还能上下滑动
        const trackX = x0 + W - 2, trackY = this.listTop + 1, trackH = this.listBottom - this.listTop - 3;
        c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(trackX, trackY, 2, trackH);
        const thumbH = Math.max(12, Math.floor(trackH * this.visible / DataPacks.packs.length));
        const thumbY = trackY + Math.floor((trackH - thumbH) * (maxScroll ? this.scroll / maxScroll : 0));
        c.fillStyle = 'rgba(180,200,230,0.75)'; c.fillRect(trackX, thumbY, 2, thumbH);
      }
    }
  }
  wheel(ui, dy) {
    const maxScroll = Math.max(0, DataPacks.packs.length - this.visible);
    this.scroll = clamp((this.scroll || 0) + Math.sign(dy), 0, maxScroll);
  }
  mouseDown(ui, mx, my, b) {
    if (b === 0) {
      for (const r of this.del) if (ui.hit(r, mx, my)) {
        Sound.click();
        const p = r.p;
        this.game.ui.open(new ConfirmScreen(this.game, '删除数据包', '删除「' + p.name + '」？配方和函数会立刻失效', '删除', (yes) => {
          if (yes) { DataPacks.remove(p.name); this.say('已删除「' + p.name + '」'); }
          this.game.ui.open(this);
        }));
        return;
      }
      for (const r of this.rows) if (ui.hit(r, mx, my)) {
        Sound.click();
        // 点右侧名字区域看详情，点左侧开关区域切换启停
        if (mx > r.x + 60) { this.game.ui.open(new PackDetailScreen(this.game, this, r.p)); return; }
        DataPacks.setOn(r.p.name, r.p.on === false);
        this.layout();
        return;
      }
    }
    super.mouseDown(ui, mx, my, b);
  }
}

// ---- 导出：把包里的内容和结构重新打成一个标准 zip（store，不压缩；结构是 gzip NBT） ----
const DP_CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
function dpCrc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = DP_CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function dpZip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = f.data, crc = dpCrc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, 0, true); lh.setUint16(12, 0x21, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true);
    cd.setUint16(8, 0, true); cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true);
    cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true); cd.setUint16(30, 0, true); cd.setUint16(32, 0, true);
    cd.setUint16(34, 0, true); cd.setUint16(36, 0, true); cd.setUint32(38, 0, true); cd.setUint32(42, off, true);
    central.push(new Uint8Array(cd.buffer), name);
    off += 30 + name.length + data.length;
  }
  let csize = 0; for (const c of central) csize += c.length;
  const eo = new DataView(new ArrayBuffer(22));
  eo.setUint32(0, 0x06054b50, true); eo.setUint16(4, 0, true); eo.setUint16(6, 0, true);
  eo.setUint16(8, files.length, true); eo.setUint16(10, files.length, true);
  eo.setUint32(12, csize, true); eo.setUint32(16, off, true); eo.setUint16(20, 0, true);
  const out = new Uint8Array(off + csize + 22);
  let p = 0;
  for (const x of parts) { out.set(x, p); p += x.length; }
  for (const x of central) { out.set(x, p); p += x.length; }
  out.set(new Uint8Array(eo.buffer), p);
  return out;
}
DataPacks.exportPack = async function (name) {
  const p = this.find(name);
  if (!p) return 0;
  const enc = new TextEncoder(), files = [];
  const mcmeta = { pack: { pack_format: 48, description: '由 OpusMC 导出的数据包：' + p.name } };
  files.push({ name: 'pack.mcmeta', data: enc.encode(JSON.stringify(mcmeta, null, 2)) });
  for (const path in p.raw || {}) files.push({ name: path, data: enc.encode(p.raw[path]) });
  if (typeof DPStruct !== 'undefined' && p.structIds && p.structIds.length) {
    for (const id of p.structIds) {
      try {
        const rec = await DPStruct.get(id);
        if (!rec || !rec.ids) continue;
        const n = (rec.w | 0) * (rec.h | 0) * (rec.d | 0), cells = new Array(n);
        for (let i = 0; i < n; i++) cells[i] = [rec.ids[i], rec.metas[i]];
        if (typeof sfMakeNbt !== 'function') continue;
        let bytes = new Uint8Array(sfMakeNbt({ w: rec.w | 0, h: rec.h | 0, d: rec.d | 0, blocks: cells }));
        if (typeof sfGzip === 'function') bytes = new Uint8Array(await sfGzip(bytes));
        const at = id.indexOf(':');
        files.push({ name: 'data/' + id.slice(0, at) + '/structure/' + id.slice(at + 1) + '.nbt', data: bytes });
      } catch (e) { console.warn('[数据包] 结构导出失败', id, e); }
    }
  }
  if (files.length <= 1) return 0;
  const zip = dpZip(files);
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
  a.href = url; a.download = (p.name || 'datapack') + '.zip';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return files.length;
};

// ---- 包详情：逐项列出包里的东西，底下一键导出 ----
class PackDetailScreen extends MenuScreen {
  constructor(game, parent, pack) {
    super(game, pack.name);
    this.parent = parent; this.pack = pack;
    this.scroll = 0; this.note = ''; this.noteColor = '#A0A0A0'; this.list = [];
    this.pauses = game.state === 'play'; this.titleY = 12;
    this.layout();
  }
  back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  layout() {
    const u = this.game.ui, cx = u.w / 2, narrow = u.w < 324;
    const bw = narrow ? Math.floor((u.w - 12 - 6) / 2) : 100, gap = 6, total = bw * 2 + gap, x0 = narrow ? 6 : Math.round(cx - total / 2), by = u.h - 38;
    this.widgets = [
      { x: x0, y: by, w: bw, h: 20, gold: true, label: '导出 zip', onClick: () => this.doExport() },
      { x: x0 + bw + gap, y: by, w: bw, h: 20, label: '关闭', onClick: () => this.back() },
    ];
    this.listTop = 50; this.listBottom = u.h - 62; this.rowH = 17;
    this.visible = Math.max(1, Math.floor((this.listBottom - this.listTop) / this.rowH));
    this.list = this.collect();
  }
  collect() {
    const p = this.pack, out = [];
    const push = (tag, text, color) => out.push({ tag, text, color });
    for (const it of p.items || []) {
      const t = it.cls === 'craft' ? '合成' : it.cls === 'cook' ? '熔炼' : it.cls === 'stone' ? '切石' : '锻造';
      const rid = it.rec ? it.rec.result : it.result;
      const nm = rid !== null && rid !== undefined && ITEMS[rid] ? ITEMS[rid].cn : '';
      const cnt = it.rec ? it.rec.count : it.count;
      push(t, (nm || '（未知物品）') + (cnt > 1 ? ' ×' + cnt : ''));
    }
    for (const k in p.fns) push('函数', k + ' · ' + p.fns[k].length + ' 行');
    for (const k in p.tags) push('物品标签', k + ' · ' + p.tags[k].length + ' 项');
    for (const k in p.blockTags) push('方块标签', k + ' · ' + p.blockTags[k].length + ' 项');
    for (const id of p.structIds || []) push('结构', id);
    for (const k in p.loot) push('战利品', k);
    for (const k in p.adv) push('进度', k);
    for (const k in p.pred) push('谓词', k);
    return out;
  }
  doExport() {
    if (this.busy) return;
    this.busy = true; this.note = '正在打包…'; this.noteColor = '#FFFF55'; this.layout();
    DataPacks.exportPack(this.pack.name).then((n) => {
      this.busy = false;
      this.note = n ? ('已导出 ' + n + ' 个文件，看浏览器的下载') : '这个包没有可导出的内容';
      this.noteColor = n ? '#55FF55' : '#FF6060';
      this.layout();
    }).catch((e) => {
      this.busy = false;
      this.note = '导出失败：' + ((e && e.message) || e); this.noteColor = '#FF6060'; this.layout();
    });
  }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2, W = Math.min(440, ui.w - 24), x0 = Math.round((ui.w - W) / 2);
    const st = this.pack.stats || {};
    const bits = [];
    for (const [k, lbl] of [['recipes', '配方'], ['functions', '函数'], ['tags', '物品标签'], ['blockTags', '方块标签'], ['structures', '结构'], ['loot', '战利品'], ['advancements', '进度'], ['predicates', '谓词'], ['itemModifiers', '物品修改器'], ['enchantments', '附魔'], ['damageTypes', '伤害类型'], ['worldPresets', '超平坦预设'], ['biomes', '自定义群系'], ['dimensions', '维度'], ['noiseSettings', '噪声设置'], ['features', '特征']]) if (st[k]) bits.push(lbl + ' ' + st[k]);
    Font.center(c, fitText((bits.length >= 7 ? bits.join('·') : bits.join(' · ')) || '这个包没有导入到内容', W - 4), cx, 26, '#A0A0A0');
    let y = this.listTop;
    const maxScroll = Math.max(0, this.list.length - this.visible);
    if (this.scroll > maxScroll) this.scroll = maxScroll;
    for (let i = this.scroll; i < this.list.length && y + this.rowH <= this.listBottom; i++, y += this.rowH) {
      const it = this.list[i];
      c.fillStyle = (i & 1) ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.07)';
      c.fillRect(x0, y, W, this.rowH - 1);
      Font.draw(c, '[' + it.tag + ']', x0 + 4, y + 3, '#8AB4F8');
      Font.draw(c, fitText(it.text, Math.max(20, W - 66)), x0 + 62, y + 3, '#FFFFFF');
    }
    if (!this.list.length) Font.center(c, '包里没有认得出的内容', cx, this.listTop + 14, '#808080');
    Font.center(c, fitText('共 ' + this.list.length + ' 项' + (maxScroll ? '（滚轮翻页）' : ''), ui.w - 8), cx, this.listBottom + 2, '#707070');
    if (this.note) Font.center(c, fitText(this.note, ui.w - 8), cx, this.listBottom + 12, this.noteColor);
  }
  wheel(ui, dy) {
    const maxScroll = Math.max(0, this.list.length - this.visible);
    this.scroll = clamp((this.scroll || 0) + Math.sign(dy), 0, maxScroll);
  }
}

DataPacks.boot();
