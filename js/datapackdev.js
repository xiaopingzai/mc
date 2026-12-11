'use strict';
// ---------------------------------------------------------------------------
// 数据包开发器（Data pack studio）
// 新手不用写代码：点格子做合成配方、勾方块做标签、拼命令做函数，保存后立刻生效，也能导出 zip 分享。
// 所有内容都走正常的数据包导入链路（DataPacks.addZip），所以做出来的包和下载来的包完全一样。
// ---------------------------------------------------------------------------
(function () {
  if (typeof DataPacks === 'undefined' || typeof MenuScreen !== 'function' || typeof ITEMS === 'undefined' || typeof Font === 'undefined' || !Font.draw) return;

  const DEV = self.DataPackDev = self.DataPackDev || { name: '我的数据包', ns: 'mypack', recipes: [], tags: [], fns: [] };
  if (!DEV.recipes) DEV.recipes = [];
  if (!DEV.tags) DEV.tags = [];
  if (!DEV.fns) DEV.fns = [];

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

  function packFiles() {
    const files = [], enc = new TextEncoder();
    const add = (name, obj) => files.push({ name, data: enc.encode(typeof obj === 'string' ? obj : JSON.stringify(obj, null, 2)) });
    add('pack.mcmeta', { pack: { pack_format: 48, description: DEV.name } });
    const ns = DEV.ns || 'mypack';
    let n = 0;
    for (const r of DEV.recipes) { const j = recipeJson(r); if (j) add('data/' + ns + '/recipe/' + (r.name || ('recipe_' + (++n))) + '.json', j); }
    for (const t of DEV.tags) if (t.name && t.keys && t.keys.length) add('data/' + ns + '/tags/' + (t.kind === 'item' ? 'item' : 'block') + '/' + t.name + '.json', { values: t.keys.map(mc) });
    for (const f of DEV.fns) if (f.name && f.lines && f.lines.length) add('data/' + ns + '/function/' + f.name + '.mcfunction', f.lines.join('\n') + '\n');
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
      this.cols = Math.max(5, Math.min(11, Math.floor((u.w - 40) / 34)));
      this.rows = Math.max(3, Math.min(8, Math.floor((u.h - 150) / 34)));
      this.per = this.cols * this.rows;
      this.list = this.ids();
      this.pages = Math.max(1, Math.ceil(this.list.length / this.per));
      if (this.page >= this.pages) this.page = this.pages - 1;
      if (this.page < 0) this.page = 0;
      const bw = 88, gap = 6, by = u.h - 32;
      this.widgets = [
        { x: Math.round(cx - bw - gap / 2), y: by, w: bw, h: 18, label: '上一页', enabled: this.page > 0, onClick: () => { this.page--; this.layout(); } },
        { x: Math.round(cx + gap / 2), y: by, w: bw, h: 18, label: '下一页', enabled: this.page < this.pages - 1, onClick: () => { this.page++; this.layout(); } },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
        { x: Math.round(cx - 46), y: 56, w: 92, h: 16, label: this.onlyCommon ? '显示全部' : '只看常用', onClick: () => { this.onlyCommon = !this.onlyCommon; this.query = ''; this.game.ui.hideInput(); this.layout(); } },
      ];
      this.gridTop = 82;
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
      TC(c, '第 ' + (this.page + 1) + '/' + this.pages + ' 页，共 ' + this.list.length + ' 项', u.w / 2, u.h - 54, '#A0A0A0');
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
      this.cell = Math.min(48, Math.max(30, Math.floor((u.h - 240) / 3)));
      this.gap = 4;
      this.gridSize = this.cell * 3 + this.gap * 2;
      this.gx = Math.round(cx - 120 - this.gridSize / 2);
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
      const c = ui.ctx, u = ui;
      TX(c, '点一个格子选材料（再点一次清掉），点右边选成品', this.gx, this.gy - 18, '#C0C0C0');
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
      for (const [b, txt] of [[this.minus, '-'], [this.plus, '+']]) {
        c.fillStyle = '#2a2a2a'; c.fillRect(b.x, b.y, b.w, b.h);
        c.strokeStyle = '#8a8a8a'; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
        TC(c, txt, b.x + b.w / 2, b.y + 4, '#FFFFFF');
      }
      TC(c, '数量 ' + this.r.out.count, this.ox + this.cell / 2, this.oy + this.cell + 24, '#FFFFFF');
      if (this.r.out.id && ITEMS[this.r.out.id]) TX(c, ITEMS[this.r.out.id].cn, this.ox, this.oy - 12, '#FFFF55');
      TC(c, this.r.shapeless ? '无序合成：材料放哪个格子都行' : '有序合成：材料必须摆成这个形状', u.w / 2, this.gy + this.gridSize + 22, '#A0A0A0');
      if (this.note) TC(c, this.note, u.w / 2, u.h - 54, this.noteColor);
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
      if (ui.hit(this.minus, mx, my)) { this.r.out.count = Math.max(1, this.r.out.count - 1); Sound.click(); return true; }
      if (ui.hit(this.plus, mx, my)) { this.r.out.count = Math.min(64, this.r.out.count + 1); Sound.click(); return true; }
      return false;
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
      const u = this.game.ui, cx = u.w / 2, by = u.h - 32, bw = 100, gap = 6;
      this.widgets = [
        { x: Math.round(cx - bw * 1.5 - gap), y: by, w: bw, h: 18, gold: true, label: '保存标签', onClick: () => this.save() },
        { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: this.t.kind === 'block' ? '方块标签' : '物品标签', onClick: () => { this.t.kind = this.t.kind === 'block' ? 'item' : 'block'; this.layout(); } },
        { x: Math.round(cx + bw / 2 + gap), y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
      ];
      this.listTop = 90;
      this.rowH = 19;
      this.cols = Math.max(1, Math.min(3, Math.floor((u.w - 40) / 190)));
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
      const c = ui.ctx, u = ui;
      TX(c, '标签名', 20, 48, '#C0C0C0');
      ui.showInput(58, 40, 180, 15, this.t.name || '', (v) => { this.t.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.t.name = v.trim(); } });
      ui.drawInputText();
      TX(c, '英文，例 good_logs', 248, 44, '#909090');
      TX(c, '勾选要放进这个标签的方块：', 20, 72, '#C0C0C0');
      const list = this.list();
      for (let i = 0; i < list.length; i++) {
        const col = i % this.cols, row = (i / this.cols) | 0;
        const x = 22 + col * 190, y = this.listTop + row * this.rowH;
        if (y > u.h - 46) break;
        const on = this.t.keys.includes(list[i]);
        c.fillStyle = on ? '#2f4a2f' : '#222222'; c.fillRect(x, y - 3, 180, 13);
        c.strokeStyle = on ? '#55FF55' : '#6b6b6b'; c.strokeRect(x + 0.5, y - 2.5, 179, 12);
        const it = ITEMS[itId(list[i])];
        TX(c, (on ? '[x] ' : '[  ] ') + (it ? it.cn : list[i]), x + 5, y - 1, '#FFFFFF');
        try { ui.drawItem({ id: itId(list[i]), count: 1 }, x + 160, y - 4); } catch (e) { }
      }
      if (this.note) TC(c, this.note, u.w / 2, u.h - 54, this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      const list = this.list();
      for (let i = 0; i < list.length; i++) {
        const col = i % this.cols, row = (i / this.cols) | 0;
        const x = 22 + col * 190, y = this.listTop + row * this.rowH - 3;
        if (mx >= x && mx < x + 180 && my >= y && my < y + 13) {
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
      const u = this.game.ui, cx = u.w / 2, by = u.h - 32, bw = 100, gap = 6;
      this.widgets = [
        { x: Math.round(cx - bw * 1.5 - gap), y: by, w: bw, h: 18, gold: true, label: '保存函数', onClick: () => this.save() },
        { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: '清空', onClick: () => { this.f.lines = []; this.layout(); } },
        { x: Math.round(cx + bw / 2 + gap), y: by, w: bw, h: 18, label: '删除', onClick: () => this.remove() },
        { x: 8, y: 8, w: 50, h: 16, label: '返回', onClick: () => this.back() },
      ];
      this.snipTop = 96;
      this.snipH = 17;
      this.leftW = Math.min(190, Math.floor(u.w * 0.46));
      this.rightX = this.leftW + 34;
      this.rightW = u.w - this.rightX - 16;
      this.maxRows = Math.max(3, Math.floor((u.h - 132) / this.snipH));
    }
    save() {
      if (!this.f.lines.length) { this.note = '还是空的：点左面的命令加一条'; this.noteColor = '#FF6060'; this.layout(); return; }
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
      const c = ui.ctx, u = ui;
      TX(c, '函数名', 20, 48, '#C0C0C0');
      ui.showInput(56, 40, 130, 15, this.f.name || '', (v) => { this.f.name = v.trim(); this.layout(); }, { max: 32, onInput: (v) => { this.f.name = v.trim(); } });
      ui.drawInputText();
      TX(c, '保存后输入 /function ' + (DEV.ns || 'mypack') + ':名字 执行', this.rightX, 44, '#909090');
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
      if (this.note) TC(c, this.note, u.w / 2, u.h - 54, this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      const rows = Math.min(FN_SNIPPETS.length, this.maxRows);
      for (let i = 0; i < rows; i++) {
        const x = 22, y = this.snipTop + i * this.snipH - 3;
        if (mx >= x && mx < x + this.leftW && my >= y && my < y + 13) { this.f.lines.push(FN_SNIPPETS[i][1]); Sound.click(); return true; }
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
      this.note = ''; this.noteColor = '#A0A0A0'; this.busy = '';
      this.layout();
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
    say(t, bad) { this.note = t; this.noteColor = bad ? '#FF6060' : '#55FF55'; this.layout(); }
    layout() {
      const u = this.game.ui, cx = u.w / 2;
      const cardW = Math.min(170, Math.floor((u.w - 60) / 3)), cardH = 52, gap = 8;
      const total = cardW * 3 + gap * 2, x0 = Math.round(cx - total / 2), y0 = 74;
      this.cards = [
        { x: x0, y: y0, w: cardW, h: cardH, kind: 'recipe' },
        { x: x0 + cardW + gap, y: y0, w: cardW, h: cardH, kind: 'tag' },
        { x: x0 + (cardW + gap) * 2, y: y0, w: cardW, h: cardH, kind: 'fn' },
      ];
      const bw = 104, gap2 = 6, by = u.h - 32;
      this.widgets = [
        { x: Math.round(cx - bw * 1.5 - gap2), y: by, w: bw, h: 18, gold: true, label: () => (this.busy || '保存并启用'), enabled: !this.busy, onClick: () => this.save() },
        { x: Math.round(cx - bw / 2), y: by, w: bw, h: 18, label: '导出 zip', enabled: !this.busy, onClick: () => this.exportZip() },
        { x: Math.round(cx + bw / 2 + gap2), y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() },
      ];
      this.listTop = y0 + cardH + 46;
      this.rowH = 19;
      this.listBottom = u.h - 62;
    }
    addRecipe() { this.game.ui.open(new RecipeDevScreen(this.game, this, { name: '', grid: new Array(9).fill(null), out: { id: null, count: 1 }, shapeless: false })); }
    addTag() { this.game.ui.open(new TagDevScreen(this.game, this, { name: '', kind: 'block', keys: [] })); }
    addFn() { this.game.ui.open(new FnDevScreen(this.game, this, { name: '', lines: [] })); }
    async save() {
      if (this.busy) return;
      const files = packFiles();
      if (files.length <= 1) { this.say('还是空的：先加一个配方、标签或函数', true); return; }
      this.busy = '正在保存…'; this.layout();
      try {
        const z = dpZip(files);
        const pack = await DataPacks.addZip(z.buffer.slice(z.byteOffset, z.byteOffset + z.byteLength), DEV.name + '.zip');
        const st = pack.stats || {};
        this.busy = '';
        this.say('已保存并启用「' + DEV.name + '」：配方 ' + (st.recipes || 0) + '、方块标签 ' + (st.blockTags || 0) + '、函数 ' + (st.functions || 0));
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
    removeAt(kind, i) { const list = kind === 'recipe' ? DEV.recipes : kind === 'tag' ? DEV.tags : DEV.fns; list.splice(i, 1); Sound.click(); this.layout(); }
    editAt(kind, i) {
      if (kind === 'recipe') this.game.ui.open(new RecipeDevScreen(this.game, this, DEV.recipes[i]));
      else if (kind === 'tag') this.game.ui.open(new TagDevScreen(this.game, this, DEV.tags[i]));
      else this.game.ui.open(new FnDevScreen(this.game, this, DEV.fns[i]));
    }
    rows() {
      const out = [];
      DEV.recipes.forEach((r, i) => out.push({ kind: 'recipe', i, text: '合成配方：' + summary(r) }));
      DEV.tags.forEach((t, i) => out.push({ kind: 'tag', i, text: (t.kind === 'item' ? '物品标签：' : '方块标签：') + (t.name || '（没名字）') + ' · ' + t.keys.length + ' 项' }));
      DEV.fns.forEach((f, i) => out.push({ kind: 'fn', i, text: '函数：' + (DEV.ns || 'mypack') + ':' + (f.name || '（没名字）') + ' · ' + f.lines.length + ' 行' }));
      return out;
    }
    drawExtra(ui) {
      const c = ui.ctx, u = ui;
      TX(c, '数据包名字', 20, 30, '#C0C0C0');
      ui.showInput(20, 38, 220, 15, DEV.name, (v) => { if (v.trim()) DEV.name = v.trim(); this.layout(); }, { max: 40, onInput: (v) => { if (v.trim()) DEV.name = v.trim(); } });
      ui.drawInputText();
      TX(c, '（点这里改；命令名字空间 ' + (DEV.ns || 'mypack') + '）', 248, 44, '#909090');
      for (const cd of this.cards || []) {
        const on = ui.hit(cd);
        c.fillStyle = on ? '#2f4a2f' : '#222222';
        c.fillRect(cd.x, cd.y, cd.w, cd.h);
        c.strokeStyle = on ? '#7fdc7f' : '#7a7a7a';
        c.strokeRect(cd.x + 0.5, cd.y + 0.5, cd.w - 1, cd.h - 1);
        const t = cd.kind === 'recipe' ? '+ 合成配方' : cd.kind === 'tag' ? '+ 方块标签' : '+ 函数';
        TC(c, t, cd.x + cd.w / 2, cd.y + 14, '#FFFFFF');
        const s2 = cd.kind === 'recipe' ? '点格子选材料' : cd.kind === 'tag' ? '给方块分个组' : '拼几条命令';
        const s3 = cd.kind === 'recipe' ? '做出新合成' : cd.kind === 'tag' ? '连锁挖掘能用' : '一键全执行';
        TC(c, s2, cd.x + cd.w / 2, cd.y + 28, '#A0A0A0');
        TC(c, s3, cd.x + cd.w / 2, cd.y + 38, '#A0A0A0');
      }
      TX(c, '这个数据包里已经有：', 20, this.listTop - 14, '#C0C0C0');
      const rows = this.rows();
      if (!rows.length) TX(c, '（还是空的）点上面三个方块随便一个开始，第一次做推荐“+ 合成配方”', 24, this.listTop + 4, '#808080');
      for (let i = 0; i < rows.length && this.listTop + i * this.rowH < this.listBottom; i++) {
        const y = this.listTop + i * this.rowH;
        c.fillStyle = i % 2 ? '#1c1c1c' : '#232323'; c.fillRect(20, y - 3, u.w - 40, 14);
        TX(c, rows[i].text, 26, y - 1, '#FFFFFF');
        TX(c, '删除', u.w - 52, y - 1, '#FF8080');
        TX(c, '点这行修改', u.w - 140, y - 1, '#808080');
      }
      if (rows.length) TC(c, '做完点“保存并启用”，进游戏就能用；想分享点“导出 zip”', u.w / 2, u.h - 52, '#A0A0A0');
      if (this.note) TC(c, this.note, u.w / 2, u.h - 44, this.noteColor);
    }
    mouseDown(ui, mx, my, button) {
      if (super.mouseDown(ui, mx, my, button)) return true;
      if (button !== 0) return false;
      for (const cd of this.cards || []) {
        if (ui.hit(cd, mx, my)) {
          Sound.click();
          if (cd.kind === 'recipe') this.addRecipe();
          else if (cd.kind === 'tag') this.addTag();
          else this.addFn();
          return true;
        }
      }
      const rows = this.rows();
      for (let i = 0; i < rows.length && this.listTop + i * this.rowH < ui.h - 44; i++) {
        const y = this.listTop + i * this.rowH - 3;
        if (this.listTop + i * this.rowH < this.listBottom && my >= y && my < y + 14 && mx >= 20 && mx < ui.w - 20) {
          if (mx > ui.w - 60) this.removeAt(rows[i].kind, rows[i].i);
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
  self.DataPackDevTables = { COMMON, TAG_BLOCKS, FN_SNIPPETS };
})();
