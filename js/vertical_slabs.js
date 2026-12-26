'use strict';
// ---------------------------------------------------------------------------
// 模组：竖直半砖（vslab）
// 参照原版竖直半砖模组：
//  - 106 种原版台阶各自生成一种可合成、可拿在手里的竖直半砖物品（1 台阶 ↔ 1 竖直半砖）；
//  - 物品像普通方块一样放置，正面朝向玩家所看的方向（东/西/南/北四种摆法），
//    两块同材质竖半砖放在同一格会拼成完整方块（meta bit2 = 双拼）；
//  - 支持含水、创造/生存、正常挖掘掉落、鼠标中键选取，并加入创造物品栏「建筑方块」和 JEI 配方。
//  - 联机时仍由房主的「竖直半砖」模组权限 / 逐人权限控制。
// ---------------------------------------------------------------------------
const VSLAB_OF = new Int16Array(MAX_BLOCKS);   // 普通台阶 id -> 竖直台阶 id
const VSLAB_BASE = new Int16Array(MAX_BLOCKS); // 竖直台阶 id -> 普通台阶 id
const VSLAB_ITEMS = [];                        // { id, key, cn, base, slim, baseKey }
const VSLAB_FULL_BOX = [[0, 0, 0, 16, 16, 16]];
// meta 低 2 位：0 西半边(x 0..8) / 1 东半边(x 8..16) / 2 北半边(z 0..8) / 3 南半边(z 8..16)
// meta bit2：已拼成完整方块
function verticalSlabBoxes(meta) {
  if (meta & 4) return VSLAB_FULL_BOX;
  switch (meta & 3) {
    case 1: return [[8, 0, 0, 16, 16, 16]]; // 东半边
    case 2: return [[0, 0, 0, 16, 16, 8]];  // 北半边
    case 3: return [[0, 0, 8, 16, 16, 16]]; // 南半边
    default: return [[0, 0, 0, 8, 16, 16]]; // 西半边
  }
}
// 玩家朝向 -> 竖半砖占据的半边（与原版竖直半砖模组一致：放在玩家面向的远半格，薄面朝向玩家）
function verticalSlabPlaceMeta(yaw) {
  const dx = -Math.sin(yaw || 0), dz = -Math.cos(yaw || 0);
  if (Math.abs(dx) > Math.abs(dz)) return dx > 0 ? 1 : 0;
  return dz > 0 ? 3 : 2;
}
// 竖半砖的贴图：普通台阶走原版 VM 模型（它的 tex 数组是空的），竖半砖没有原版模型，
// 所以要从基础台阶的方块状态模型里按朝向取 顶/底/侧 贴图层；取不到时再退回 base.tex。
function vslabResolveTex(vb) {
  if (vb._texDone) return vb.tex;
  const base = BLOCKS[VSLAB_BASE[vb.id]];
  if (!base) return vb.tex;
  let side = 0, top = 0, bot = 0;
  try {
    const bs = (typeof VM !== 'undefined' && VM.ready) ? VM.data.blocks[base.key] : null;
    if (bs) {
      const quads = [];
      if (bs.variants) {
        for (const [cond, list] of bs.variants) {
          const v = list && list[0]; if (!v) continue;
          const q = VM.bake(v.m, v.x, v.y, v.uvlock); if (q && q.length) { quads.push(...q); break; }
        }
      } else if (bs.multipart) {
        for (const [when, list] of bs.multipart) {
          const v = list && list[0]; if (!v) continue;
          const q = VM.bake(v.m, v.x, v.y, v.uvlock); if (q) quads.push(...q);
        }
      }
      for (const q of quads) {
        if (q.dir === 3) { if (!top) top = q.layer; } else if (q.dir === 2) { if (!bot) bot = q.layer; }
        else if ((q.dir === 0 || q.dir === 4) && !side) side = q.layer;
      }
    }
  } catch (e) { }
  if (!side && base.tex && base.tex.some((x) => x)) {
    const t = base.tex; side = t[0] || t[4] || t[2] || t[3]; top = t[3] || side; bot = t[2] || side;
  }
  if (!side) return vb.tex; // VM 数据还没就绪：先返回旧值，下次绘制/重绘图标时再解析
  vb.tex = [side, side, bot, top, side, side];
  vb._texDone = true;
  return vb.tex;
}
(() => {
  // 方块和物品共用同一个数字 id 命名空间：必须避开 BLOCKS、ITEMS 以及后面 part4 才注册的 3600-3607 探险地图。
  // 3700-4080 是固定保留给动态方块的空段（4081-4095 是红石线能量档位）。
  let next = 3700;
  for (let id = 0; id < MAX_BLOCKS; id++) {
    const base = BLOCKS[id];
    if (!base || !base.slab) continue;
    let vid = next;
    while (vid < 4081 && (BLOCKS[vid] || ITEMS[vid] || vid >= 3600 && vid <= 3607)) vid++;
    if (vid >= 4081) break;
    next = vid + 1;
    let key = base.key + '_vertical';
    while (BID[key] !== undefined || ITEM_KEY[key] !== undefined) key += '_v';
    const vb = defBlock(vid, key, base.cn + '（竖）', {
      shape: SH_BOXES, solid: true, render: base.render, opaque: false, opacity: 0,
      hardness: base.hardness, tool: base.tool, level: base.level, needsTool: base.needsTool,
      sound: base.sound, light: base.light, drops: (m) => [[key, (m & 4) ? 2 : 1]], boxes: verticalSlabBoxes,
      noItem: true, flammable: base.flammable, fuel: 0, slip: base.slip,
    });
    vb.tex = base.tex.slice();
    vb.overlay = (base.overlay || [0, 0, 0, 0, 0, 0]).slice();
    vb.particle = base.particle;
    // 懒解析：绘制 / 重绘图标时才从基础台阶的 VM 模型取贴图层（此时 VM 可能还没初始化）
    vb.texFn = function (face) { const t = vslabResolveTex(this); return t[face] !== undefined ? t[face] : t[0]; };
    vb.tint = base.tint || null;
    vb.tintRGB = base.tintRGB || null;
    vb.render = base.render;
    vb.opacity = 0;
    vb.opaque = false;
    vb.shape = SH_BOXES;
    vb.solid = true;
    vb.slab = false;
    vb.stairs = false;
    vb.vertical = true;
    // 注意：不要设 vb.waterlogged —— 那个标志是「方块自带水」（海草/海带），会让 WLOG=1，
    // 每个竖半砖都被当成里面有水（渲染/物理都按水算）。竖半砖只是「可以含水」（canWaterlog 按 b.vertical 认）。
    vb.soundGroup = base.soundGroup;
    vb.slow = base.slow || 0;
    vb.damage = base.damage || 0;
    vb.noItem = false; // 已有自己的物品，JEI 列表 / 创造搜索不再把它当“无物品方块”过滤
    // 竖直半砖自己的物品（可合成、可放进物品栏、能中键选取、能在创造搜索里搜到）
    const baseItem = ITEMS[base.id];
    ITEMS[vid] = {
      id: vid, key, cn: base.cn + '（竖）', block: vid, stack: 64,
      fuel: (baseItem && baseItem.fuel) || 0, flat: null,
    };
    ITEM_KEY[key] = vid;
    VSLAB_OF[id] = vid;
    VSLAB_BASE[vid] = id;
    VSLAB_ITEMS.push({ id: vid, key, cn: base.cn + '（竖）', base: id, baseKey: base.key });
    if (typeof FLUID_WALL !== 'undefined') FLUID_WALL[vid] = 1;
    if (typeof TRANS_LATE !== 'undefined' && vb.render === 'translucent') TRANS_LATE[vid] = 1;
  }
  if (typeof refreshBlockTables === 'function') refreshBlockTables();
  if (typeof WATERLOGGABLE !== 'undefined' && WATERLOGGABLE) for (const it of VSLAB_ITEMS) WATERLOGGABLE[it.id] = 1;

  // 合成配方（参照原版 Vertical Slabs 模组）：1 个普通台阶 ↔ 1 个竖直半砖
  if (typeof shapeless === 'function') {
    for (const it of VSLAB_ITEMS) {
      const baseKey = BLOCKS[it.base] && BLOCKS[it.base].key;
      if (!baseKey || ITEM_KEY[baseKey] === undefined) continue;
      shapeless(it.key, 1, [baseKey]);
      shapeless(baseKey, 1, [it.key]);
    }
  }

  // 创造物品栏：把 106 个竖半砖放进「建筑方块」页签（普通创造和超平坦选方块共用 creativeTabItems）
  if (typeof creativeTabItems === 'function' && VSLAB_ITEMS.length) {
    const origCreativeTabItems = creativeTabItems;
    creativeTabItems = function (tab) {
      const list = origCreativeTabItems(tab);
      if (tab !== 'building_blocks') return list;
      const keys = VSLAB_ITEMS.map((it) => it.key);
      return list.concat(keys);
    };
  }
  // 超平坦「选择方块」界面（screens.js）：同样把竖半砖放进建筑方块分类，并且能正确换回物品 id
  if (typeof flatBlockTabs === 'function' && VSLAB_ITEMS.length) {
    const origFlatBlockTabs = flatBlockTabs;
    flatBlockTabs = function () {
      const r = origFlatBlockTabs();
      if (r && !r._vslabAdded) {
        const extra = VSLAB_ITEMS.map((it) => ({ key: it.key, bid: it.id, iid: it.id, cn: it.cn, tab: 'building_blocks' }));
        r.all.push(...extra);
        const tab = r.tabs.find((x) => x.id === 'building_blocks');
        if (tab) tab.items.push(...extra);
        r._vslabAdded = true;
      }
      return r;
    };
    if (typeof blockItemId === 'function') {
      const origBlockItemId = blockItemId;
      blockItemId = function (bid) { return VSLAB_BASE[bid] ? bid : origBlockItemId(bid); };
    }
  }
})();
