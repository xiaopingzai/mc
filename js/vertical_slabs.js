'use strict';
// ---------------------------------------------------------------------------
// 模组：竖直半砖（vslab）
// 原版没有竖直半砖；开启「模组管理 → 竖直半砖」后，拿着任意台阶点击方块侧面，
// 会贴着那一面放成竖着的半格方块。所有材质都自动从现有 106 种台阶生成，
// 掉落物仍是原来的台阶。点击竖半砖内侧的竖直面可以两块拼回完整方块。
// ---------------------------------------------------------------------------
const VSLAB_OF = new Int16Array(MAX_BLOCKS);   // 普通台阶 id -> 竖直台阶 id
const VSLAB_BASE = new Int16Array(MAX_BLOCKS); // 竖直台阶 id -> 普通台阶 id
// 点击面的法线方向 -> 新方块应占的半边：0 西(-x) 1 东(+x) 2 北(-z) 3 南(+z)
// face: 0=-x 1=+x 2=-y 3=+y 4=-z 5=+z
const VSLAB_FACE_HALF = [1, 0, 0, 0, 3, 2];
const VSLAB_OPPOSITE = [1, 0, 3, 2];
const VSLAB_MERGE_FACE = [1, 0, 5, 4]; // 竖半砖露出的内侧竖直面，点击它能拼回完整方块
function verticalSlabBoxes(meta) {
  switch (meta & 3) {
    case 1: return [[8, 0, 0, 16, 16, 16]]; // 东半边
    case 2: return [[0, 0, 0, 16, 16, 8]];  // 北半边
    case 3: return [[0, 0, 8, 16, 16, 16]]; // 南半边
    default: return [[0, 0, 0, 8, 16, 16]]; // 西半边
  }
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
    while (BID[key] !== undefined) key += '_v';
    const vb = defBlock(vid, key, base.cn + '（竖）', {
      shape: SH_BOXES, solid: true, render: base.render, opaque: false, opacity: 0,
      hardness: base.hardness, tool: base.tool, level: base.level, needsTool: base.needsTool,
      sound: base.sound, light: base.light, drops: base.drops, boxes: verticalSlabBoxes,
      noItem: true, flammable: base.flammable, fuel: 0, slip: base.slip,
    });
    vb.tex = base.tex.slice();
    vb.overlay = (base.overlay || [0, 0, 0, 0, 0, 0]).slice();
    vb.particle = base.particle;
    vb.texFn = base.texFn || null;
    vb.tint = base.tint || null;
    vb.tintRGB = base.tintRGB || null;
    vb.render = base.render;
    vb.opacity = 0;
    vb.opaque = false;
    vb.shape = SH_BOXES;
    vb.solid = true;
    vb.slab = false;
    vb.stairs = false;
    vb.soundGroup = base.soundGroup;
    vb.slow = base.slow || 0;
    vb.damage = base.damage || 0;
    vb.noItem = true;
    VSLAB_OF[id] = vid;
    VSLAB_BASE[vid] = id;
    if (typeof FLUID_WALL !== 'undefined') FLUID_WALL[vid] = 1;
    if (typeof TRANS_LATE !== 'undefined' && vb.render === 'translucent') TRANS_LATE[vid] = 1;
  }
  if (typeof refreshBlockTables === 'function') refreshBlockTables();
})();
