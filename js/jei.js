'use strict';
// ---------------------------------------------------------------------------
// JEI-style item and recipe lookup for OpusMC.
// The item list is every item this game has; the recipes come from the same
// vanilla data the crafting table uses (RECIPES / COOKING / STONECUTTING /
// SMITHING in blocks.js), so a recipe shown here is the recipe that will work.
// Recipe and Uses tabs, search, keyboard (J, R, U), mouse and touch.
// ---------------------------------------------------------------------------
class JEIScreen extends MenuScreen {
  constructor(game) {
    super(game, 'JEI 物品配方查询');
    this.search = ''; this.page = 0; this.sel = null; this.tab = 'recipe'; this.rpage = 0;
    this.searching = false; this.cols = 6; this.rows = 6; this.per = 36;
    this.sel = (typeof ITEM_KEY !== 'undefined' && ITEM_KEY.crafting_table !== undefined) ? ITEM_KEY.crafting_table : null;
    this.all = null;
    // Settings mirror JEI's own config: cheat mode (give items straight from the
    // list), the extra info line, and focusing the search box on open.
    this.cfg = this.readCfg();
    this.showCfg = false;
    this._slots = [];
  }
  readCfg() {
    const out = { cheat: 0, tips: 1, focus: 0 };
    try {
      if (localStorage.getItem('opusmc.jei.cheat') === '1') out.cheat = 1;
      if (localStorage.getItem('opusmc.jei.tips') === '0') out.tips = 0;
      if (localStorage.getItem('opusmc.jei.focus') === '1') out.focus = 1;
    } catch (e) { }
    return out;
  }
  saveCfg() {
    try {
      localStorage.setItem('opusmc.jei.cheat', this.cfg.cheat ? '1' : '0');
      localStorage.setItem('opusmc.jei.tips', this.cfg.tips ? '1' : '0');
      localStorage.setItem('opusmc.jei.focus', this.cfg.focus ? '1' : '0');
    } catch (e) { }
  }
  // Cheat mode only works where the game itself allows it: single player with
  // cheats on, or an operator on a hosted room (same rule as game master blocks).
  canCheat() {
    const g = this.game;
    return !!(g && (g.cheats || (g.net && (g.net.opLevel | 0) >= 2)));
  }
  cheatOn() { return this.cfg.cheat && this.canCheat(); }
  // 把物品拿到鼠标上（原生“点击直接拿取”：再点背包格子就放进去了）
  pick(id, n) {
    const ui = this.game && this.game.ui;
    if (!ui || !ITEMS[id]) return false;
    const ms = maxStack(id), total = Math.min(Math.max(1, n || 1), ms);
    const cur = ui.cursor;
    if (cur && cur.id === id) cur.count = Math.min(ms, cur.count + total);
    else ui.cursor = { ...makeStack(id, total), dmg: 0 };
    if (typeof Sound !== 'undefined' && Sound.pop) Sound.pop();
    return true;
  }
  give(id, n) {
    const g = this.game, p = g && g.player;
    if (!p || !ITEMS[id]) return false;
    const total = Math.max(1, n || ITEMS[id].stack || 64);
    const st = makeStack(id, total);
    const left = p.inv.add(st);
    if (left > 0) g.dropFromPlayer({ ...st, count: left });
    const got = total - (left | 0);
    if (got > 0 && g.ui && g.ui.message) g.ui.message('已获得 ' + (ITEMS[id].cn || ITEMS[id].key) + ' ×' + got, '#55FF55');
    if (got > 0 && typeof Sound !== 'undefined' && Sound.pop) Sound.pop();
    return got > 0;
  }
  entryMaterials(e) {
    const ids = [];
    if (!e) return ids;
    if (e.kind === 'crafting') {
      const r = e.r;
      if (r.type === 'shaped') {
        for (let y = 0; y < Math.min(3, r.h); y++) for (let x = 0; x < Math.min(3, r.w); x++) {
          const ch = r.pattern[y][x];
          if (ch && ch !== ' ') { const alts = r.keys[ch]; if (alts && alts.length) ids.push(alts[0]); }
        }
      } else (r.ing || []).slice(0, 9).forEach((alts) => { if (alts && alts.length) ids.push(alts[0]); });
    } else if (e.kind === 'smithing') { ids.push(e.s.template[0], e.s.base[0], e.s.addition[0]); }
    else if (e.kind === 'stonecutting') { ids.push(e.input); }
    else if (e.rec) { ids.push(e.input); }
    return ids.filter((x) => x !== undefined && x !== null);
  }
  items() {
    if (this.all) return this.all;
    const seen = new Set(), out = [];
    for (let i = 0; i < ITEMS.length; i++) {
      const d = ITEMS[i];
      if (!d || !d.key || d.key === 'air' || (BLOCKS[i] && BLOCKS[i].noItem)) continue;
      // Item ids and block ids are separate tables, but a few vanilla-imported
      // blocks reuse the key of an older block (white wool 128 / 1995). Show a
      // single entry for them; the first id is the one the world actually drops.
      if (seen.has(d.key)) continue;
      seen.add(d.key); out.push(i);
    }
    this.all = out;
    return out;
  }
  itemIdsOf(id) {
    const d = ITEMS[id];
    if (!d || !d.key) return [id];
    if (!this._keyIds) {
      this._keyIds = new Map();
      for (let i = 0; i < ITEMS.length; i++) {
        const it = ITEMS[i];
        if (!it || !it.key || it.key === 'air') continue;
        const a = this._keyIds.get(it.key);
        if (a) a.push(i); else this._keyIds.set(it.key, [i]);
      }
    }
    return this._keyIds.get(d.key) || [id];
  }
  filtered() {
    const q = this.search.trim().toLowerCase();
    if (!q) return this.items();
    return this.items().filter((id) => {
      const d = ITEMS[id]; if (!d) return false;
      return String(d.cn || '').toLowerCase().includes(q) || String(d.key || '').toLowerCase().includes(q);
    });
  }
  layout() {
    const u = this.game.ui, W = u.w, H = u.h;
    this.panel = { x: 3, y: 3, w: W - 6, h: H - 6 };
    const lw = Math.min(196, Math.max(126, Math.floor(W * 0.37)));
    this.listRect = { x: this.panel.x + 4, y: this.panel.y + 28, w: lw, h: this.panel.h - 56 };
    this.detailRect = { x: this.listRect.x + lw + 5, y: this.panel.y + 4, w: this.panel.x + this.panel.w - (this.listRect.x + lw + 5) - 4, h: this.panel.h - 8 };
    this.closeBtn = { x: this.panel.x + this.panel.w - 45, y: this.panel.y + 4, w: 40, h: 17 };
    this.setBtn = { x: this.closeBtn.x - 44, y: this.closeBtn.y, w: 40, h: 17 };
    const cw = Math.min(300, W - 40), chh = 142;
    this.cfgRect = { x: Math.floor((W - cw) / 2), y: Math.floor((H - chh) / 2), w: cw, h: chh };
    this.cfgRows = [
      { key: 'cheat', y: this.cfgRect.y + 26, h: 22, label: '作弊模式：点物品拿到手上（Shift 进背包）' },
      { key: 'tips', y: this.cfgRect.y + 52, h: 22, label: '显示堆叠 / 燃料 / 硬度' },
      { key: 'focus', y: this.cfgRect.y + 78, h: 22, label: '打开时自动聚焦搜索框' },
    ];
    this.cfgClose = { x: this.cfgRect.x + this.cfgRect.w - 52, y: this.cfgRect.y + this.cfgRect.h - 22, w: 46, h: 17 };
    this.matBtn = { x: this.detailRect.x + this.detailRect.w - 58, y: this.detailRect.y + this.detailRect.h - 19, w: 54, h: 17 };
    this.pickBtn = { x: this.detailRect.x + this.detailRect.w - 66, y: this.detailRect.y + this.detailRect.h - 38, w: 62, h: 17 };
    this.searchRect = { x: this.listRect.x + 2, y: this.listRect.y + 2, w: this.listRect.w - 4, h: 16 };
    this.prevBtn = { x: this.listRect.x + 2, y: this.listRect.y + this.listRect.h - 18, w: 28, h: 16 };
    this.nextBtn = { x: this.listRect.x + this.listRect.w - 30, y: this.listRect.y + this.listRect.h - 18, w: 28, h: 16 };
    this.cols = Math.max(3, Math.floor((this.listRect.w - 4) / 21));
    this.rows = Math.max(2, Math.floor((this.listRect.h - 40) / 21));
    this.per = this.cols * this.rows;
    const list = this.filtered();
    this.pages = Math.max(1, Math.ceil(list.length / this.per));
    this.page = clamp(this.page, 0, this.pages - 1);
    this.cells = [];
    list.slice(this.page * this.per, this.page * this.per + this.per).forEach((id, i) => {
      this.cells.push({ x: this.listRect.x + 3 + (i % this.cols) * 21, y: this.listRect.y + 22 + Math.floor(i / this.cols) * 21, w: 20, h: 20, id });
    });
    this.tabRecipe = { x: this.detailRect.x + 2, y: this.detailRect.y + 26, w: 54, h: 17 };
    this.tabUses = { x: this.detailRect.x + 58, y: this.detailRect.y + 26, w: 54, h: 17 };
    this.rPrev = { x: this.detailRect.x + 2, y: this.detailRect.y + this.detailRect.h - 18, w: 24, h: 16 };
    this.rNext = { x: this.detailRect.x + 29, y: this.detailRect.y + this.detailRect.h - 18, w: 24, h: 16 };
    this.rpage = Math.max(0, this.rpage || 0);
  }
  // ---- recipe data -----------------------------------------------------------
  ingHas(alts, id) {
    if (!alts || !alts.length) return false;
    const ids = this.itemIdsOf(id);
    for (const x of ids) if (alts.includes(x)) return true;
    return false;
  }
  recipesFor(id) {
    const out = [], ids = new Set(this.itemIdsOf(id));
    for (const r of (typeof RECIPES !== 'undefined' ? RECIPES : [])) if (ids.has(r.result)) out.push({ kind: 'crafting', r });
    for (const kind in (typeof COOKING !== 'undefined' ? COOKING : {})) {
      for (const inId in COOKING[kind]) if (ids.has(COOKING[kind][inId].result)) out.push({ kind, input: +inId, rec: COOKING[kind][inId] });
    }
    for (const inId in (typeof STONECUTTING !== 'undefined' ? STONECUTTING : {})) {
      for (const rec of STONECUTTING[inId]) if (ids.has(rec.result)) out.push({ kind: 'stonecutting', input: +inId, rec });
    }
    for (const s of (typeof SMITHING !== 'undefined' ? SMITHING : [])) if (s.result !== null && ids.has(s.result)) out.push({ kind: 'smithing', s });
    return out;
  }
  usesFor(id) {
    const out = [], ids = new Set(this.itemIdsOf(id));
    for (const r of (typeof RECIPES !== 'undefined' ? RECIPES : [])) {
      const ing = r.type === 'shaped' ? Object.values(r.keys || {}) : (r.ing || []);
      if (ing.some((alts) => (alts || []).some((x) => ids.has(x)))) out.push({ kind: 'crafting', r });
    }
    for (const kind in (typeof COOKING !== 'undefined' ? COOKING : {})) {
      for (const inId in COOKING[kind]) if (ids.has(+inId)) out.push({ kind, input: +inId, rec: COOKING[kind][inId] });
    }
    for (const inId in (typeof STONECUTTING !== 'undefined' ? STONECUTTING : {})) {
      if (ids.has(+inId)) for (const rec of STONECUTTING[inId]) out.push({ kind: 'stonecutting', input: +inId, rec });
    }
    for (const s of (typeof SMITHING !== 'undefined' ? SMITHING : [])) {
      if (this.ingHas(s.template, id) || this.ingHas(s.base, id) || this.ingHas(s.addition, id)) out.push({ kind: 'smithing', s });
    }
    // furnace fuel is a use too (JEI's fuel category); duplicate ids share it
    let fuel = 0;
    for (const x of ids) if (ITEMS[x] && ITEMS[x].fuel) fuel = Math.max(fuel, ITEMS[x].fuel);
    if (fuel) out.push({ kind: 'fuel', fuel });
    return out;
  }
  entries() {
    if (!this.sel) return [];
    const key = this.sel + '|' + this.tab;
    if (this._ek !== key) {
      this._ek = key;
      this._entries = this.tab === 'uses' ? this.usesFor(this.sel) : this.recipesFor(this.sel);
    }
    return this._entries || [];
  }
  label(e) {
    if (e.kind === 'crafting') return '工作台合成';
    if (e.kind === 'smelting') return '熔炉烧炼';
    if (e.kind === 'blasting') return '高炉烧炼';
    if (e.kind === 'smoking') return '烟熏炉烹饪';
    if (e.kind === 'campfire_cooking') return '营火烹饪';
    if (e.kind === 'stonecutting') return '切石机';
    if (e.kind === 'smithing') return '锻造台';
    if (e.kind === 'fuel') return '熔炉燃料';
    return e.kind;
  }
  // ---- drawing helpers -------------------------------------------------------
  btn(c, r, text, on) {
    c.fillStyle = on ? '#6C6C6C' : '#454545'; c.fillRect(r.x, r.y, r.w, r.h);
    c.fillStyle = on ? '#DDDDDD' : '#A0A0A0'; c.fillRect(r.x + 1, r.y + 1, r.w - 2, 1);
    Font.center(c, text, r.x + r.w / 2, r.y + 5, on ? '#202020' : '#DDDDDD');
  }
  drawItem(ui, id, x, y, count) {
    if (id === undefined || id === null || !ITEMS[id]) return;
    ui.drawItem({ id, count: count || 1 }, x, y);
  }
  drawGrid(ui, r, dx, dy, w, h) {
    const c = ui.ctx;
    const slot = Math.max(11, Math.min(20, Math.floor(Math.min((w - 78) / 3, (h - 18) / 3))));
    const gx = dx + Math.max(4, Math.floor((w - slot * 3 - 54) / 2));
    const gy = dy + 24;
    const grid = new Array(9).fill(null);
    if (r.type === 'shaped') {
      for (let y = 0; y < Math.min(3, r.h); y++) for (let x = 0; x < Math.min(3, r.w); x++) {
        const ch = r.pattern[y][x];
        if (ch && ch !== ' ') { const alts = r.keys[ch]; if (alts && alts.length) grid[y * 3 + x] = alts[0]; }
      }
    } else {
      (r.ing || []).slice(0, 9).forEach((alts, i) => { if (alts && alts.length) grid[i] = alts[0]; });
    }
    for (let i = 0; i < 9; i++) {
      const x = gx + (i % 3) * slot, y = gy + Math.floor(i / 3) * slot;
      c.fillStyle = '#2A2A2A'; c.fillRect(x, y, slot, slot);
      c.strokeStyle = '#5A5A5A'; c.strokeRect(x + .5, y + .5, slot - 1, slot - 1);
      if (grid[i] !== null) {
        this.drawItem(ui, grid[i], x + 1, y + 1);
        this._slots.push({ x, y, w: slot, h: slot, id: grid[i] });
      }
    }
    // result + arrow
    const ox = gx + slot * 3 + 14, oy = gy + slot + Math.floor(slot / 2) - 8;
    Font.draw(c, '→', gx + slot * 3 + 3, gy + slot + 1, '#FFFFFF');
    c.fillStyle = '#2A2A2A'; c.fillRect(ox, oy, slot, slot);
    c.strokeStyle = '#8A6A2A'; c.strokeRect(ox + .5, oy + .5, slot - 1, slot - 1);
    this.drawItem(ui, r.result, ox + 1, oy + 1, r.count);
    this._slots.push({ x: ox, y: oy, w: slot, h: slot, id: r.result, count: r.count });
    // result name under the arrow (tiny, clipped to the detail panel)
    if (h > 80) Font.center(c, fitText(ITEMS[r.result] ? ITEMS[r.result].cn : ''), dx + w / 2, dy + h - 14, '#D0D0D0');
  }
  drawSingle(ui, e, dx, dy, w, h) {
    const c = ui.ctx, kind = e.kind;
    if (kind === 'crafting') return this.drawGrid(ui, e.r, dx, dy, w, h);
    const slot = 20;
    if (kind === 'fuel') {
      const ix = dx + 12, iy = dy + 26;
      this.drawItem(ui, this.sel, ix, iy);
      Font.draw(c, '可烧炼 ' + (e.fuel / 200).toFixed(1).replace('.0', '') + ' 个物品', ix + 28, iy + 4, '#FFFFFF');
      Font.center(c, '放入熔炉、高炉或烟熏炉', dx + w / 2, dy + h - 14, '#D0D0D0');
      return;
    }
    if (kind === 'stonecutting') {
      const ix = dx + 12, iy = dy + 26;
      this.drawItem(ui, e.input, ix, iy); Font.draw(c, '→', ix + 24, iy + 4, '#FFFFFF');
      this.drawItem(ui, e.rec.result, ix + 42, iy, e.rec.count);
    } else if (kind === 'smithing') {
      const s = e.s, iy = dy + 26;
      this.drawItem(ui, s.template[0], dx + 8, iy); Font.draw(c, '+', dx + 29, iy + 4, '#FFFFFF');
      this.drawItem(ui, s.base[0], dx + 41, iy); Font.draw(c, '+', dx + 62, iy + 4, '#FFFFFF');
      this.drawItem(ui, s.addition[0], dx + 74, iy); Font.draw(c, '→', dx + 96, iy + 4, '#FFFFFF');
      if (s.result !== null) this.drawItem(ui, s.result, dx + 114, iy);
      Font.center(c, '锻造模板 + 底材 + 添加物', dx + w / 2, dy + h - 14, '#D0D0D0');
    } else {
      const ix = dx + 12, iy = dy + 26;
      this.drawItem(ui, e.input, ix, iy); Font.draw(c, '→', ix + 24, iy + 4, '#FFFFFF');
      this.drawItem(ui, e.rec.result, ix + 42, iy);
      if (e.rec.time) Font.draw(c, Math.round(e.rec.time / 20) + ' 秒', dx + 72, iy + 4, '#B0B0B0');
    }
    if (kind !== 'smithing') Font.center(c, fitText(ITEMS[e.rec.result] ? ITEMS[e.rec.result].cn : ''), dx + w / 2, dy + h - 14, '#D0D0D0');
  }
  drawDetail(ui) {
    const c = ui.ctx, d = this.detailRect;
    if (!this.sel) {
      Font.draw(c, '从左边选一个物品', d.x + 6, d.y + 8, '#B0B0B0');
      Font.draw(c, 'J 打开，R 配方，U 用途', d.x + 6, d.y + 22, '#808080');
      return;
    }
    const it = ITEMS[this.sel];
    this.drawItem(ui, this.sel, d.x + 2, d.y + 2);
    const tw = Math.max(40, this.setBtn.x - 6 - (d.x + 23));
    Font.draw(c, fitText(it.cn || it.key, tw), d.x + 23, d.y + 6, '#FFFFFF');
    const bits = ['#' + (it.key || '')];
    if (this.cfg.tips) {
      if (it.stack) bits.push('堆叠 ' + it.stack);
      if (it.fuel) bits.push('燃料 ' + (it.fuel / 200).toFixed(1).replace('.0', '') + ' 个');
      const bl = BLOCKS[this.sel];
      if (bl && bl.hardness >= 0) bits.push('硬度 ' + bl.hardness);
    }
    Font.draw(c, fitText(bits.join(' · '), tw), d.x + 23, d.y + 16, '#707070');
    if (this.cheatOn()) {
      this.btn(c, this.pickBtn, '拿一组', ui.hit(this.pickBtn));
    }
    this.btn(c, this.tabRecipe, '配方', this.tab === 'recipe');
    this.btn(c, this.tabUses, '用途', this.tab === 'uses');
    const list = this.entries();
    if (!list.length) {
      Font.draw(c, this.tab === 'uses' ? '没有找到用到它的配方' : '这个物品没有配方', d.x + 6, d.y + 50, '#FFAA55');
      return;
    }
    this.rpage = clamp(this.rpage, 0, list.length - 1);
    const e = list[this.rpage];
    Font.draw(c, (this.tab === 'uses' ? '用于：' : '') + this.label(e), d.x + 3, d.y + 45, '#FFFF55');
    this.drawSingle(ui, e, d.x + 2, d.y + 54, d.w - 4, d.h - 78);
    if (this.cheatOn() && this.entryMaterials(e).length) this.btn(c, this.matBtn, '拿材料', ui.hit(this.matBtn));
    Font.draw(c, (this.rpage + 1) + '/' + list.length, d.x + d.w - 30, d.y + 31, '#A0A0A0');
  }
  draw(ui) {
    const c = ui.ctx, p = this.panel, d = this.detailRect;
    ui.dim(0.78);
    c.fillStyle = 'rgba(14,14,14,0.96)'; c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = '#707070'; c.strokeRect(p.x + .5, p.y + .5, p.w - 1, p.h - 1);
    Font.draw(c, 'JEI 物品配方查询', Math.max(4, p.x + 5), Math.max(4, p.y + 5), '#FFFFFF');
    this.btn(c, this.setBtn, '设置', ui.hit(this.setBtn));
    this.btn(c, this.closeBtn, '关闭', ui.hit(this.closeBtn));
    // search
    c.fillStyle = '#252525'; c.fillRect(this.searchRect.x, this.searchRect.y, this.searchRect.w, this.searchRect.h);
    c.strokeStyle = '#666666'; c.strokeRect(this.searchRect.x + .5, this.searchRect.y + .5, this.searchRect.w - 1, this.searchRect.h - 1);
    if (!this.searching && !this.search) Font.draw(c, '搜索物品…', this.searchRect.x + 3, this.searchRect.y + 4, '#777777');
    else if (!this.searching) Font.draw(c, fitText(this.search, this.searchRect.w - 6), this.searchRect.x + 3, this.searchRect.y + 4, '#E0E0E0');
    // item cells
    for (const cell of this.cells) {
      c.fillStyle = cell.id === this.sel ? 'rgba(255,220,90,0.22)' : 'rgba(255,255,255,0.04)';
      c.fillRect(cell.x, cell.y, cell.w, cell.h);
      c.strokeStyle = cell.id === this.sel ? '#FFD24A' : '#4D4D4D';
      c.strokeRect(cell.x + .5, cell.y + .5, cell.w - 1, cell.h - 1);
      this.drawItem(ui, cell.id, cell.x + 2, cell.y + 2);
    }
    Font.center(c, (this.page + 1) + '/' + this.pages + '  ' + this.filtered().length + ' 个物品', this.listRect.x + this.listRect.w / 2, this.listRect.y + this.listRect.h - 14, '#909090');
    if (this.pages > 1) { this.btn(c, this.prevBtn, '上页', ui.hit(this.prevBtn)); this.btn(c, this.nextBtn, '下页', ui.hit(this.nextBtn)); }
    // detail
    this._slots = [];
    c.fillStyle = 'rgba(255,255,255,0.035)'; c.fillRect(d.x, d.y, d.w, d.h);
    c.strokeStyle = '#505050'; c.strokeRect(d.x + .5, d.y + .5, d.w - 1, d.h - 1);
    this.drawDetail(ui);
    const list = this.entries();
    if (list.length > 1) { this.btn(c, this.rPrev, '‹', ui.hit(this.rPrev)); this.btn(c, this.rNext, '›', ui.hit(this.rNext)); }
    // hovered item name at the bottom of the list
    const hov = this.cells.find((x) => ui.hit(x));
    if (hov) Font.draw(c, fitText(ITEMS[hov.id].cn || ITEMS[hov.id].key, this.listRect.w - 6), this.listRect.x + 3, this.listRect.y + this.listRect.h - 28, this.cheatOn() ? '#55FF55' : '#FFFFFF');
    if (this.showCfg) this.drawCfg(ui);
  }
  // ---- settings ---------------------------------------------------------------
  drawCfg(ui) {
    const c = ui.ctx, r = this.cfgRect;
    c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(0, 0, ui.w, ui.h);
    c.fillStyle = 'rgba(20,20,20,0.98)'; c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = '#808080'; c.strokeRect(r.x + .5, r.y + .5, r.w - 1, r.h - 1);
    Font.draw(c, 'JEI 设置', r.x + 6, r.y + 5, '#FFFFFF');
    for (const row of this.cfgRows) {
      const on = row.key === 'cheat' ? !!this.cfg.cheat : !!this.cfg[row.key];
      const rr = { x: r.x + 4, y: row.y, w: r.w - 8, h: row.h };
      const hot = ui.hit(rr, ui.mx, ui.my);
      c.fillStyle = hot ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.03)'; c.fillRect(rr.x, rr.y, rr.w, rr.h);
      c.strokeStyle = '#4A4A4A'; c.strokeRect(rr.x + .5, rr.y + .5, rr.w - 1, rr.h - 1);
      c.fillStyle = on ? '#55FF55' : '#777777'; c.fillRect(rr.x + 5, rr.y + 6, 9, 9);
      if (on) { c.fillStyle = '#0A0A0A'; c.fillRect(rr.x + 7, rr.y + 9, 5, 3); }
      Font.draw(c, fitText(row.label, rr.w - 24), rr.x + 19, rr.y + 6, on ? '#FFFFFF' : '#B0B0B0');
    }
    const txt = this.canCheat()
      ? '作弊模式：左键点物品拿到鼠标上，再点背包放下；Shift+左键直接进背包。'
      : '这个世界没有开作弊（允许命令），作弊模式用不了。';
    Font.draw(c, fitText(txt, r.w - 12), r.x + 6, r.y + r.h - 38, this.canCheat() ? '#9AD0FF' : '#FFAA55');
    this.btn(c, this.cfgClose, '关闭', ui.hit(this.cfgClose));
  }
  // ---- input -----------------------------------------------------------------
  openSearch() {
    const ui = this.game.ui, r = this.searchRect;
    this.searching = true;
    ui.showInput(r.x, r.y, r.w, r.h, this.search, () => { this.searching = false; this.page = 0; this.layout(); }, {
      onInput: (v) => { this.search = v; this.page = 0; this.layout(); },
      onEsc: () => { ui.hideInput(); this.searching = false; },
      max: 40,
    });
  }
  mouseDown(ui, mx, my, button, shift) {
    if (button !== 0 && button !== 2) return;
    if (this.showCfg) {
      if (ui.hit(this.cfgClose, mx, my)) { this.showCfg = false; this.layout(); Sound.click(); return; }
      for (const row of this.cfgRows) {
        const rr = { x: this.cfgRect.x + 4, y: row.y, w: this.cfgRect.w - 8, h: row.h };
        if (ui.hit(rr, mx, my)) {
          if (row.key === 'cheat') { this.cfg.cheat = this.cfg.cheat ? 0 : 1; }
          else this.cfg[row.key] = this.cfg[row.key] ? 0 : 1;
          this.saveCfg(); this.layout(); Sound.click(); return;
        }
      }
      return;
    }
    if (ui.hit(this.setBtn, mx, my)) { this.showCfg = true; Sound.click(); return; }
    if (ui.hit(this.closeBtn, mx, my)) { ui.close(); return; }
    if (ui.hit(this.searchRect, mx, my)) { this.openSearch(); return; }
    // cheat mode: the selected item can be taken as a full stack, and every
    // ingredient / result slot drawn by the recipe view is a pick-up button.
    if (this.cheatOn()) {
      if (this.sel && ui.hit(this.pickBtn, mx, my)) { if (shift) this.give(this.sel, maxStack(this.sel)); else this.pick(this.sel, maxStack(this.sel)); return; }
      for (const sl of this._slots) {
        if (ui.hit(sl, mx, my)) { if (shift) this.give(sl.id, maxStack(sl.id)); else this.pick(sl.id, maxStack(sl.id)); return; }
      }
      if (this.entryMaterials(this.entries()[this.rpage]).length && ui.hit(this.matBtn, mx, my)) {
        for (const id of this.entryMaterials(this.entries()[this.rpage])) this.give(id, 1);
        return;
      }
    }
    if (this.pages > 1 && ui.hit(this.prevBtn, mx, my)) { this.page--; this.layout(); Sound.click(); return; }
    if (this.pages > 1 && ui.hit(this.nextBtn, mx, my)) { this.page++; this.layout(); Sound.click(); return; }
    for (const cell of this.cells) if (ui.hit(cell, mx, my)) {
      this.sel = cell.id; this.rpage = 0; this._ek = null; Sound.click();
      // JEI 作弊模式：左键把一组拿到鼠标上；Shift+左键直接进背包；右键只选中看配方。
      if (this.cheatOn()) {
        if (button === 0 && shift) this.give(cell.id, maxStack(cell.id));
        else if (button === 0) this.pick(cell.id, maxStack(cell.id));
        else if (button === 2) this.pick(cell.id, 1);
      }
      return;
    }
    if (ui.hit(this.tabRecipe, mx, my)) { this.tab = 'recipe'; this.rpage = 0; this._ek = null; Sound.click(); return; }
    if (ui.hit(this.tabUses, mx, my)) { this.tab = 'uses'; this.rpage = 0; this._ek = null; Sound.click(); return; }
    const n = this.entries().length;
    if (n > 1 && ui.hit(this.rPrev, mx, my)) { this.rpage = (this.rpage + n - 1) % n; Sound.click(); return; }
    if (n > 1 && ui.hit(this.rNext, mx, my)) { this.rpage = (this.rpage + 1) % n; Sound.click(); return; }
  }
  wheel(ui, dy) {
    if (ui.hit(this.listRect)) { this.page += Math.sign(dy); this.layout(); return; }
    const n = this.entries().length;
    if (n > 1 && ui.hit(this.detailRect)) { this.rpage = (this.rpage + (dy > 0 ? 1 : -1) + n) % n; }
  }
  key(ui, ev) {
    if (ev.key === 'Escape') { if (this.showCfg) { this.showCfg = false; return true; } ui.close(); return true; }
    if (ev.key === 'r' || ev.key === 'R') { this.tab = 'recipe'; this.rpage = 0; this._ek = null; return true; }
    if (ev.key === 'u' || ev.key === 'U') { this.tab = 'uses'; this.rpage = 0; this._ek = null; return true; }
    return false;
  }
}
