'use strict';
// ---------------------------------------------------------------------------
// 数据包战利品表（data/<ns>/loot_table/*.json）
//  - 启用包里的表注入 STRUCT_DATA.loot，直接复用内置的 Loot 评估器（pools/rolls/weight/
//    entries(item/tag/empty/alternatives/group/sequence/loot_table)/functions/conditions）
//  - 结构箱子（LootTable 指向数据包表）在打开或破坏时按同一套逻辑结算
//  - /loot give|spawn|insert <x y z> loot <表>
// ---------------------------------------------------------------------------
const DPLoot = {
  tables: {}, // 当前生效的表（键已去掉 minecraft: 前缀以外的命名空间保留）
  apply(dpm) {
    if (typeof self === 'undefined') return 0;
    const root = self.STRUCT_DATA || (self.STRUCT_DATA = {});
    if (!root.loot) root.loot = {};
    for (const k of Object.keys(this.tables)) delete root.loot[k];
    this.tables = {};
    for (const p of dpm.enabled()) {
      for (const id in p.loot) {
        const key = dpStrip(id), t = p.loot[id];
        if (!t || !Array.isArray(t.pools)) continue;
        root.loot[key] = t;
        this.tables[key] = t;
      }
    }
    return Object.keys(this.tables).length;
  },
  // 数据包表或内置表（structure 自带的那批）
  has(key) {
    const k = dpStrip(key);
    if (this.tables[k]) return true;
    return !!(typeof self !== 'undefined' && self.STRUCT_DATA && self.STRUCT_DATA.loot && self.STRUCT_DATA.loot[k]);
  },
  list() { return Object.keys(this.tables); },
  roll(key) {
    if (typeof Loot === 'undefined') return [];
    return Loot.roll(dpStrip(key), RNG(hashStr('dploot' + Date.now() + ':' + Math.random())));
  },
  fillChest(g, be, x, y, z, key) {
    if (typeof Loot === 'undefined' || !be || !be.slots) return false;
    const r = RNG(hashStr('loot' + g.world.seed + ':' + x + ':' + y + ':' + z));
    const vb = g.vbiomeAt ? g.vbiomeAt(Math.floor(x), Math.floor(z)) : null;
    Loot.fill(be.slots, dpStrip(key), r, { game: g, x, y, z, biome: vb && vb.name });
    return true;
  },
};

CMD_RUN.loot = function (ctx, a) {
  const g = this, sub = String(a[0] || '').toLowerCase();
  const tableArg = (w) => {
    const t = dpStrip(w || '');
    if (!t) cmdFail('缺少战利品表（<命名空间>:<路径>）');
    if (!DPLoot.has(t)) {
      const list = DPLoot.list();
      cmdFail('没有战利品表「' + t + '」' + (list.length ? '；数据包里的表：' + list.slice(0, 8).join('、') + (list.length > 8 ? ' …' : '') : '（这个数据包里没有 loot_table）'));
    }
    return t;
  };
  if (sub === 'give') {
    const ts = needPlayers(cmdTargets(ctx, a[1]));
    const t = tableArg(a[2] && a[2].toLowerCase() === 'loot' ? a[3] : a[2]);
    const items = DPLoot.roll(t);
    if (!items.length) { ctx.say('战利品表 ' + t + ' 这次没有掉落', '#AAAAAA', true); return; }
    let n = 0;
    for (const p of ts) for (const s of items) {
      const left = p.inv.add({ ...s });
      if (left) g.dropFromPlayer({ ...s, count: left });
      n++;
    }
    ctx.say('已从 ' + t + ' 取出 ' + items.length + ' 组物品给 ' + ts.map((p) => cmdName(g, p)).join('、'), '#FFFFFF', true);
  } else if (sub === 'spawn' || sub === 'insert') {
    const pos = cmdBlockPos(ctx, a[1], a[2], a[3]);
    const t = tableArg(a[a.length - 1]);
    if (sub === 'insert') {
      const be = g.getBlockEntity(pos[0], pos[1], pos[2], 'chest');
      const slots = (be && be.slots) || [];
      const items = DPLoot.roll(t);
      const empty = [];
      for (let i = 0; i < slots.length; i++) if (!slots[i]) empty.push(i);
      let k = 0;
      for (const s of items) { if (!empty.length) break; slots[empty.splice(Math.floor(Math.random() * empty.length), 1)[0]] = s; k++; }
      ctx.say('已把 ' + k + ' 组战利品放进 (' + pos.join(' ') + ') 的容器', '#FFFFFF', true);
    } else {
      const items = DPLoot.roll(t);
      for (const s of items) g.dropItem(pos[0] + 0.5, pos[1] + 0.5, pos[2] + 0.5, s, [0, 0.2, 0]);
      ctx.say('已在 (' + pos.join(' ') + ') 掉出 ' + items.length + ' 组战利品', '#FFFFFF', true);
    }
  } else if (sub === 'replace') {
    // /loot replace entity <玩家> <槽位> [数量] loot <表> | /loot replace block <x y z> <槽位> [数量] loot <表>
    const li = a.findIndex((w) => String(w).toLowerCase() === 'loot');
    const t = tableArg(a[li + 1] !== undefined ? a[li + 1] : a[a.length - 1]);
    const kind = String(a[1] || '').toLowerCase();
    const items = DPLoot.roll(t);
    if (kind === 'entity') {
      const ts = needPlayers(cmdTargets(ctx, a[2]));
      const slot = a[3], n = a[4] !== undefined && /^\d+$/.test(a[4]) ? cmdInt(a[4], '数量', 1, 64) : 1;
      let k = 0;
      for (const p of ts) for (let i = 0; i < n; i++) {
        const s = items[k++];
        const si = slotIndex(p, slot);
        if (s && si !== null && si !== undefined) p.inv.slots[si] = { ...s };
      }
      ctx.say('已用 ' + t + ' 替换 ' + ts.map((p) => cmdName(g, p)).join('、') + ' 的物品栏槽位', '#FFFFFF', true);
    } else if (kind === 'block') {
      const pos = cmdBlockPos(ctx, a[2], a[3], a[4]);
      const slot = a[5], be = g.getBlockEntity(pos[0], pos[1], pos[2], 'chest');
      const sl = be && be.slots ? be.slots : [];
      const si = Math.max(0, Math.min(sl.length - 1, parseInt(slot, 10) || 0));
      if (items[0]) sl[si] = { ...items[0] };
      ctx.say('已用 ' + t + ' 替换 (' + pos.join(' ') + ') 的第 ' + si + ' 格', '#FFFFFF', true);
    } else {
      cmdFail('用法：/loot replace entity <玩家> <槽位> [数量] loot <表> ｜ /loot replace block <x y z> <槽位> [数量] loot <表>');
    }
  } else {
    cmdFail('用法：/loot give <玩家> loot <表> ｜ /loot spawn <x y z> loot <表> ｜ /loot insert <x y z> loot <表> ｜ /loot replace entity|block …');
  }
};
