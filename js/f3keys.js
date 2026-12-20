// F3 调试组合键（对齐 Minecraft Java 26.3 原版 KeyboardHandler.handleDebugKeys 的行为）
// 由 main.js 在 F3 按住时调用 f3DebugKey(g, event)；F3 单击仍切换调试信息。
(function () {
  'use strict';
  const F3_KEYS = {
    KeyA: 'reloadChunks', KeyB: 'hitboxes', KeyC: 'copyLoc', KeyD: 'clearChat',
    KeyG: 'chunkBorders', KeyH: 'advancedTooltips', KeyI: 'copyData', KeyL: 'profiler',
    KeyN: 'spectator', KeyP: 'pauseOnLostFocus', KeyQ: 'help', KeyS: 'dumpTextures',
    KeyT: 'reloadResources', KeyV: 'version', KeyX: 'improvedTransparency',
    F4: 'gameModeSwitcher', F6: 'debugOptions', Escape: 'debugPause',
    Digit1: 'chartProfiler', Digit2: 'chartFps', Digit3: 'chartNetwork', Digit4: 'chartLightmap',
  };
  function ensureF3(g) {
    if (g.settings) {
      if (g.settings.pauseOnLostFocus === undefined) g.settings.pauseOnLostFocus = true;
      if (g.settings.improvedTransparency === undefined) g.settings.improvedTransparency = false;
    }
    if (!g.f3Charts) g.f3Charts = { profiler: false, fps: true, network: false, lightmap: false };
    return g.f3Charts;
  }
  function say(g, key, color) {
    const ui = g.ui; if (!ui || !ui.message) return;
    const zh = {
      'debug.reload_chunks.message': '已重新加载所有区块',
      'debug.show_hitboxes.on': '碰撞箱：显示', 'debug.show_hitboxes.off': '碰撞箱：隐藏',
      'debug.copy_location.message': '已将位置复制到剪贴板',
      'debug.chunk_boundaries.on': '区块边界：显示', 'debug.chunk_boundaries.off': '区块边界：隐藏',
      'debug.advanced_tooltips.on': '高级提示框：显示', 'debug.advanced_tooltips.off': '高级提示框：隐藏',
      'debug.profiling.start': '性能分析已开始，持续 %s 秒；再按 F3 + L 可提前结束',
      'debug.profiling.stop': '性能分析已结束',
      'debug.creative_spectator.error': '无法切换游戏模式；没有权限',
      'debug.gamemodes.error': '无法切换游戏模式；没有权限',
      'debug.pause_focus.on': '失去焦点时暂停：开', 'debug.pause_focus.off': '失去焦点时暂停：关',
      'debug.reload_resourcepacks.message': '已重新加载资源包',
      'debug.improvedTransparency.on': '改善透明：开', 'debug.improvedTransparency.off': '改善透明：关',
    };
    ui.message(zh[key] || key, color || '#FFFFFF');
  }
  function copyTextSafe(g, text, okMsg) {
    let p;
    if (typeof copyText === 'function') { try { p = copyText(text); } catch (_) { p = null; } }
    if (!p || typeof p.then !== 'function') {
      try { if (navigator.clipboard && navigator.clipboard.writeText) p = navigator.clipboard.writeText(text); } catch (_) { }
    }
    if (!p || typeof p.then !== 'function') { p = Promise.resolve(false); }
    return Promise.resolve(p).then((ok) => {
      if (ok !== false && okMsg) say(g, 'debug.copy_location.message', '#FFFF55');
      return ok;
    }).catch(() => false);
  }
  const r2 = (v) => { const n = Math.round(v * 100) / 100; return (Object.is(n, -0) ? 0 : n).toFixed(2); };
  function normDeg(d) { d = ((d + 180) % 360 + 360) % 360 - 180; return d; }
  function f3DimId(g) {
    const d = (g.dimension || (g.world && g.world.dimension) || (g.world && g.world.dim) || 'overworld');
    const k = String(d).toLowerCase();
    if (/nether/.test(k)) return 'minecraft:the_nether';
    if (/end/.test(k)) return 'minecraft:the_end';
    return 'minecraft:overworld';
  }
  function f3ResId(k) { k = String(k || 'stone'); return /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(k) ? k : 'minecraft:' + k.replace(/^minecraft:/, ''); }
  function f3Raw(s) { return { __snbt: s }; }
  function f3Snbt(v, depth) {
    depth = depth || 0;
    if (v === null || v === undefined) return 'null';
    if (v && v.__snbt !== undefined) return String(v.__snbt);
    const t = typeof v;
    if (t === 'string') return JSON.stringify(v);
    if (t === 'boolean') return v ? '1b' : '0b';
    if (t === 'number') return Number.isFinite(v) ? String(v) : '0';
    if (Array.isArray(v)) return '[' + v.map((x) => f3Snbt(x, depth + 1)).join(',') + ']';
    if (t === 'object') {
      if (depth > 4) return '{}';
      return '{' + Object.keys(v).filter((k) => v[k] !== undefined).map((k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : JSON.stringify(k)) + ':' + f3Snbt(v[k], depth + 1)).join(',') + '}';
    }
    return JSON.stringify(String(v));
  }
  function f3ItemNbt(g, s, slot) {
    if (!s) return null;
    let key = null;
    try { key = typeof keyOfStack === 'function' ? keyOfStack(s) : (typeof ITEMS !== 'undefined' && ITEMS[s.id] && ITEMS[s.id].key); } catch (_) { }
    if (!key) return null;
    const o = {};
    if (slot !== undefined && slot !== null) o.Slot = f3Raw(String(slot | 0) + 'b');
    o.id = f3ResId(key);
    o.count = f3Raw(String(Math.max(1, s.count | 0)) + 'b');
    if (typeof s.tag === 'object' && s.tag) o.components = s.tag;
    return o;
  }
  function f3BlockEntityNbt(g, x, y, z, key) {
    const w = g.world; let be = null;
    try { be = g.blockEntities && g.blockEntities.get(`${x},${y},${z}`); } catch (_) { }
    if (!be) return null;
    let id = key;
    if (be.type === 'chest') id = /barrel/.test(key) ? 'barrel' : /shulker_box$/.test(key) ? 'shulker_box' : 'chest';
    else if (be.type === 'furnace') id = ['furnace', 'smoker', 'blast_furnace'].includes(key) ? key : 'furnace';
    else if (be.type === 'hopper' || be.type === 'dispenser' || be.type === 'dropper') id = be.type;
    else if (be.type === 'brewing') id = 'brewing_stand';
    else if (be.type === 'sign') id = /hanging_sign$/.test(key) ? 'hanging_sign' : 'sign';
    else if (be.type === 'banner') id = 'banner';
    else if (be.type === 'pot') id = 'decorated_pot';
    else if (be.type && /^[a-z0-9_]+$/.test(be.type)) id = be.type;
    const o = {};
    // 原版 BlockEntity.saveWithoutMetadata：不包含 id / x / y / z 等元数据，直接拼在方块状态后面
    const items = [];
    if (Array.isArray(be.slots)) be.slots.forEach((s, i) => { const it = f3ItemNbt(g, s, i); if (it) items.push(it); });
    if (be.type === 'furnace') { [be.input, be.fuel, be.output].forEach((s, i) => { const it = f3ItemNbt(g, s, i); if (it) items.push(it); }); o.lit_time_remaining = f3Raw(String(Math.min(32767, be.burn | 0)) + 's'); o.lit_total_time = f3Raw(String(Math.min(32767, be.burnMax | 0)) + 's'); o.cooking_time_spent = f3Raw(String(be.cook | 0) + 's'); }
    if (be.type === 'brewing' && Array.isArray(be.bottles)) { be.bottles.forEach((s, i) => { const it = f3ItemNbt(g, s, i); if (it) items.push(it); }); const it = f3ItemNbt(g, be.ingredient, 3); if (it) items.push(it); const fu = f3ItemNbt(g, be.fuel, 4); if (fu) items.push(fu); }
    if (items.length) o.Items = items;
    if (be.text && be.type === 'sign') {
      const side = (t) => ({ messages: [0, 1, 2, 3].map((i) => String((t && t.l && t.l[i]) || '')), color: (t && t.c) || 'black', has_glowing_text: f3Raw('0b') });
      o.front_text = side(be.text.f || be.text); if (be.text.b) o.back_text = side(be.text.b);
    }
    if (be.patterns && be.type === 'banner') o.patterns = be.patterns.map(([p, col]) => ({ color: String(col), pattern: f3ResId(p) }));
    if (be.name) o.CustomName = String(be.name);
    return o;
  }
  function f3BlockState(g, t) {
    const w = g.world, b = (typeof BLOCKS !== 'undefined' && BLOCKS[t.id]) || null;
    const key = b ? String(b.key) : 'stone';
    let str = f3ResId(key);
    let state = null;
    try {
      if (b && typeof vanillaState === 'function') {
        const meta = w.getMeta(t.pos[0], t.pos[1], t.pos[2]);
        const get = (dx, dy, dz) => { const [id, m] = w.getBlockMeta ? w.getBlockMeta(t.pos[0] + dx, t.pos[1] + dy, t.pos[2] + dz) : [w.getBlock(t.pos[0] + dx, t.pos[1] + dy, t.pos[2] + dz), w.getMeta(t.pos[0] + dx, t.pos[1] + dy, t.pos[2] + dz)]; return [id, m]; };
        state = vanillaState(b, meta, get);
      }
    } catch (_) { state = null; }
    if (state && state.key) str = f3ResId(state.key);
    const p = state && state.p;
    if (p && typeof p === 'object') {
      const keys = Object.keys(p);
      if (keys.length) str += '[' + keys.map((k) => k + '=' + String(p[k])).join(',') + ']';
    }
    return { str, key, b };
  }
  function f3EntityId(e) {
    let t = e && e.type ? String(e.type) : '';
    if (!t) {
      try {
        if (typeof ItemEntity !== 'undefined' && e instanceof ItemEntity) t = 'item';
        else if (typeof Arrow !== 'undefined' && e instanceof Arrow) t = 'arrow';
        else if (typeof EnderDragon !== 'undefined' && e instanceof EnderDragon) t = 'ender_dragon';
        else if (typeof ExperienceOrb !== 'undefined' && e instanceof ExperienceOrb) t = 'experience_orb';
      } catch (_) { }
      if (!t) t = 'pig';
    }
    const parts = t.split(':');
    const ns = parts.length > 1 ? parts[0] : 'minecraft', name = parts[parts.length - 1];
    if (name.startsWith('chest_boat:')) return f3ResId('chest_' + name.split(':')[1] + '_boat');
    if (name.startsWith('boat:')) return f3ResId(name.split(':')[1] + '_boat');
    if (name.startsWith('chest_minecart:')) return f3ResId('chest_minecart');
    if (name.startsWith('minecart:')) { const k = name.split(':')[1]; return f3ResId(k && k !== 'undefined' ? k + '_minecart' : 'minecart'); }
    return ns === 'minecraft' ? f3ResId(name) : f3ResId(ns + ':' + name);
  }
  function f3EntityNbt(e) {
    const o = {};
    if (e.customName) o.CustomName = JSON.stringify(String(e.customName));
    if (e.noGravity) o.NoGravity = f3Raw('1b');
    if (e.silent) o.Silent = f3Raw('1b');
    if (e.invulnerable) o.Invulnerable = f3Raw('1b');
    if (e.type === 'item' && e.stack) { const it = f3ItemNbt(null, e.stack, null); if (it) { delete it.Slot; delete it.count; o.Item = it; } }
    return Object.keys(o).length ? o : null;
  }

  // 当前玩家/目标的原版状态（供命令和 F3 各组合键使用）
  function f3PlayerPos(g) {
    const p = g.player, minY = (g.world && g.world.minY) || 0;
    return { p, x: p.pos[0], y: p.pos[1] + minY, z: p.pos[2], yaw: normDeg(180 - p.yaw * 180 / Math.PI), pitch: normDeg(-p.pitch * 180 / Math.PI) };
  }
  function f3CopyLocation(g) {
    const q = f3PlayerPos(g), dim = f3DimId(g);
    const cmd = `/execute in ${dim} run tp @s ${r2(q.x)} ${r2(q.y)} ${r2(q.z)} ${r2(q.yaw)} ${r2(q.pitch)}`;
    g.__f3LastCopied = cmd;
    say(g, 'debug.copy_location.message', '#FFFFFF');
    return copyTextSafe(g, cmd).then(() => cmd);
  }
  // F3 + I：原版 copyRecreateCommand；Shift 不附带 NBT，普通按带 NBT（本地直接用客户端方块实体数据）
  function f3CopyData(g, noNbt) {
    const addNbt = !noNbt;
    let cmd = null;
    if (g.targetEntity) {
      const e = g.targetEntity, minY = (g.world && g.world.minY) || 0;
      const pos = e.pos || [0, 0, 0];
      cmd = `/summon ${f3EntityId(e)} ${r2(pos[0])} ${r2(pos[1] + minY)} ${r2(pos[2])}`;
      const nbt = f3EntityNbt(e);
      if (addNbt && nbt) cmd += ' ' + f3Snbt(nbt);
      g.__f3LastCopied = cmd;
      g.ui.message('已将客户端实体数据复制到剪贴板', '#FFFFFF');
    } else if (g.target) {
      const t = g.target, minY = (g.world && g.world.minY) || 0;
      const st = f3BlockState(g, t);
      cmd = `/setblock ${Math.floor(t.pos[0])} ${Math.floor(t.pos[1] + minY)} ${Math.floor(t.pos[2])} ${st.str}`;
      const nbt = f3BlockEntityNbt(g, t.pos[0], t.pos[1], t.pos[2], st.key);
      if (addNbt && nbt) cmd += f3Snbt(nbt); // 原版紧贴方块状态（BlockStateParser.serialize + tag）
      g.__f3LastCopied = cmd;
      g.ui.message('已将客户端方块数据复制到剪贴板', '#FFFFFF');
    }
    if (!cmd) { g.ui.message('没有可复制的方块或实体', '#FF5555'); return Promise.resolve(null); }
    return copyTextSafe(g, cmd).then(() => cmd);
  }
  function f3CanOp(g) {
    if (g.net) return (g.net.opLevel | 0) >= 2;
    return g.cheats !== false;
  }
  function f3ModeAllowed(g) { return f3CanOp(g); }
  function f3SetMode(g, m) {
    if (!f3ModeAllowed(g)) { say(g, 'debug.creative_spectator.error', '#FF5555'); return false; }
    const target = m === 'adventure' ? 'survival' : m;
    try {
      if (g.requestMode) g.requestMode(target);
      else if (g.setMode) g.setMode(target);
    } catch (_) { }
    return true;
  }
  function f3VersionLines(g) {
    return [
      '客户端版本信息：',
      'id = 26.3',
      'name = 26.3',
      'data = 5023',
      'series = main',
      'protocol = 777 (0x309)',
      'build_time = 2026-09-15T11:20:48+00:00',
      'pack_resource = 97.1',
      'pack_data = 121.0',
      'stable = yes',
    ];
  }
  function f3DumpTextures(g) {
    const r = g.renderer || {}, list = [];
    if (r.stripCanvas) list.push([r.stripCanvas, 'debug_textures_block_strip.png']);
    if (r.iconAtlas) list.push([r.iconAtlas, 'debug_textures_item_atlas.png']);
    if (!list.length) { g.ui.message('没有可导出的动态贴图', '#FF5555'); return 0; }
    for (const [cv, name] of list) f3DownloadCanvas(cv, name);
    g.ui.message(`已将动态贴图导出到下载目录（${list.length} 个文件）`, '#FFFF55');
    return list.length;
  }
  function f3DownloadCanvas(cv, name) {
    try {
      const save = (url) => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); };
      if (cv.toBlob) cv.toBlob((b) => { if (!b) return; const u = URL.createObjectURL(b); save(u); setTimeout(() => URL.revokeObjectURL(u), 4000); }, 'image/png');
      else save(cv.toDataURL('image/png'));
    } catch (_) { }
  }
  function f3ToggleAdvTooltips(g) {
    const s = g.settings; s.advTooltips = !s.advTooltips;
    if (g.saveSettings) g.saveSettings();
    say(g, 'debug.advanced_tooltips.' + (s.advTooltips ? 'on' : 'off'), '#FFFF55');
  }
  function f3ToggleHitboxes(g) { const s = g.settings; s.devHitboxes = !s.devHitboxes; if (g.saveSettings) g.saveSettings(); say(g, 'debug.show_hitboxes.' + (s.devHitboxes ? 'on' : 'off'), '#FFFF55'); f3SetupDebugHud(g); }
  function f3ToggleChunkBorders(g) { const s = g.settings; s.devChunkBorders = !s.devChunkBorders; if (g.saveSettings) g.saveSettings(); say(g, 'debug.chunk_boundaries.' + (s.devChunkBorders ? 'on' : 'off'), '#FFFF55'); f3SetupDebugHud(g); }
  function f3SetupDebugHud(g) { if (g.settings && (g.settings.devHitboxes || g.settings.devChunkBorders || g.settings.devLightMark)) g.ui.debug = g.ui.debug || g.__f3HadDebug; }
  function f3ReloadChunks(g) { try { if (g.remeshAll) g.remeshAll(); } catch (_) { } say(g, 'debug.reload_chunks.message'); }
  function f3ClearChat(g) { if (g.ui) { g.ui.chat.length = 0; g.ui.chatOff = 0; g.ui.pinned = null; } }
  function f3TogglePauseFocus(g) { const s = g.settings; s.pauseOnLostFocus = s.pauseOnLostFocus === false ? true : false; if (g.saveSettings) g.saveSettings(); say(g, 'debug.pause_focus.' + (s.pauseOnLostFocus ? 'on' : 'off'), '#FFFF55'); }
  function f3ToggleImprovedTransparency(g) { const s = g.settings; s.improvedTransparency = !s.improvedTransparency; if (g.saveSettings) g.saveSettings(); if (g.applySettings) try { g.applySettings(); } catch (_) { } say(g, 'debug.improvedTransparency.' + (s.improvedTransparency ? 'on' : 'off'), '#FFFF55'); }
  function f3ReloadResources(g) {
    try {
      if (typeof Sound !== 'undefined' && Sound.stopAll) Sound.stopAll();
      if (typeof RPack !== 'undefined' && RPack.applyLive) {
        g.ui.message('正在重新加载资源包…', '#AAAAAA');
        Promise.resolve(RPack.applyLive(true)).then(() => say(g, 'debug.reload_resourcepacks.message', '#FFFF55')).catch(() => say(g, 'debug.reload_resourcepacks.message', '#FFFF55'));
      } else say(g, 'debug.reload_resourcepacks.message');
    } catch (_) { say(g, 'debug.reload_resourcepacks.message'); }
  }
  function f3CopyHelp(g) {
    const lines = [
      'F3 调试组合键：',
      'F3 调试信息 | F3+Q 本帮助 | F3+A 重载区块 | F3+B 碰撞箱 | F3+C 复制位置 | F3+D 清空聊天',
      'F3+G 区块边界 | F3+H 高级提示框 | F3+I 复制方块/实体数据 | F3+L 性能分析',
      'F3+N 旁观模式 | F3+P 失焦暂停 | F3+S 导出贴图 | F3+T 重载资源包 | F3+V 版本信息 | F3+X 改善透明',
      'F3+1 分析图 | F3+2 帧率图 | F3+3 网络图 | F3+4 光照图 | F3+F4 游戏模式切换器 | F3+F6 调试选项 | F3+Esc 无菜单暂停',
    ];
    lines.forEach((l, i) => g.ui.message(l, i === 0 ? '#FFFFFF' : '#AAAAAA'));
  }
  function f3ToggleChart(g, k) { const c = ensureF3(g); c[k] = !c[k]; g.ui.message(({ profiler: '分析图', fps: '帧率图', network: '网络图', lightmap: '光照图' }[k] || k) + '：' + (c[k] ? '显示' : '隐藏'), '#FFFF55'); }
  function f3Profiler(g) {
    if (typeof PerfMon !== 'undefined' && PerfMon.rec) {
      if (PerfMon.stopRecord) PerfMon.stopRecord(g, (text) => {
        console.log(text); copyTextSafe(g, text);
        g.ui.message('[调试]：性能分析已结束，报告已复制到剪贴板', '#55FF55');
      });
      return;
    }
    if (g.perfReport) g.perfReport(10000);
  }

  // ---- 屏幕：F3 + F4 游戏模式切换器 ----
  class GameModeSwitcherScreen extends MenuScreen {
    constructor(game) {
      super(game, '游戏模式切换器');
      this.pauses = true; this.bgDim = 0.55; this.blurBg = false;
      this.modes = [['survival', '生存模式', '#55FF55'], ['creative', '创造模式', '#55FFFF'], ['adventure', '冒险模式', '#FFAA00'], ['spectator', '旁观模式', '#AAAAAA']];
    }
    layout() {
      const ui = this.game.ui, cw = ui.w, ch = ui.h, bw = Math.min(150, Math.floor(cw / 2 - 14)), bh = 22;
      const x0 = Math.floor((cw - (bw * 2 + 10)) / 2), y0 = Math.floor((ch - (bh * 2 + 34)) / 2);
      this.widgets = [];
      this.modes.forEach(([m, name, col], i) => {
        const cx = x0 + (i % 2) * (bw + 10), cy = y0 + 18 + ((i / 2) | 0) * (bh + 10);
        this.widgets.push({ x: cx, y: cy, w: bw, h: bh, label: (this.game.mode === m || (m === 'adventure' && this.game.mode === 'survival' && false) ? '▶ ' : '') + name, onClick: () => {
          const ok = f3SetMode(this.game, m);
          if (ok) this.closeSelf();
        } });
      });
    }
    closeSelf() { const ui = this.game.ui; if (ui) ui.close(); }
    draw(ui) { super.draw(ui); const c = ui.ctx; Font.center(c, '按 F4 也可关闭', ui.w / 2, ui.h - 14, '#888888'); }
  }
  // ---- 屏幕：F3 + F6 调试选项 ----
  class DebugOptionsScreen extends MenuScreen {
    constructor(game, prev) {
      super(game, '调试选项');
      this.prev = prev || null; this.pauses = game.state === 'play'; this.bgDim = 0.55; this.blurBg = false;
    }
    layout() {
      const g = this.game, ui = g.ui, s = g.settings, charts = ensureF3(g);
      const cw = ui.w, two = cw >= 300, bw = two ? Math.min(150, Math.floor(cw / 2 - 12)) : Math.min(220, cw - 24), bh = 20;
      const x0 = Math.floor((cw - (two ? bw * 2 + 8 : bw)) / 2), y0 = 28;
      const on = (v) => v ? '开' : '关';
      const items = [
        ['帧率图（F3+2）', () => '帧率图：' + on(charts.fps), () => f3ToggleChart(g, 'fps')],
        ['分析图（F3+1）', () => '分析图：' + on(charts.profiler), () => f3ToggleChart(g, 'profiler')],
        ['网络图（F3+3）', () => '网络图：' + on(charts.network), () => f3ToggleChart(g, 'network')],
        ['光照图（F3+4）', () => '光照图：' + on(charts.lightmap), () => f3ToggleChart(g, 'lightmap')],
        ['碰撞箱（F3+B）', () => '碰撞箱：' + on(s.devHitboxes), () => f3ToggleHitboxes(g)],
        ['区块边界（F3+G）', () => '区块边界：' + on(s.devChunkBorders), () => f3ToggleChunkBorders(g)],
        ['高级提示框（F3+H）', () => '高级提示框：' + on(s.advTooltips), () => f3ToggleAdvTooltips(g)],
        ['失焦暂停（F3+P）', () => '失去焦点时暂停：' + on(s.pauseOnLostFocus !== false), () => f3TogglePauseFocus(g)],
        ['改善透明（F3+X）', () => '改善透明：' + on(s.improvedTransparency), () => f3ToggleImprovedTransparency(g)],
        ['重载区块（F3+A）', () => '重新加载所有区块', () => f3ReloadChunks(g)],
        ['重载资源包（F3+T）', () => '重新加载资源包', () => f3ReloadResources(g)],
        ['版本信息（F3+V）', () => '在聊天栏显示版本信息', () => { f3VersionLines(g).forEach((l, i) => g.ui.message(l, i ? '#AAAAAA' : '#FFFFFF')); }],
      ];
      this.widgets = [];
      items.forEach((it, i) => {
        const col = two ? i % 2 : 0, row = two ? (i / 2) | 0 : i;
        const x = x0 + col * (bw + 8), y = y0 + row * (bh + 5);
        this.widgets.push({ x, y, w: bw, h: bh, label: it[1], onClick: () => { it[2](); this.layout(); } });
      });
      this.widgets.push({ x: Math.floor((cw - 120) / 2), y: Math.min(ui.h - 28, y0 + Math.ceil(items.length / (two ? 2 : 1)) * (bh + 5) + 6), w: 120, h: 20, label: '完成', onClick: () => this.closeThis() });
    }
    closeThis() {
      const ui = this.game.ui;
      if (this.prev && this.prev.layout) ui.open(this.prev); else ui.close();
    }
    onEsc() { this.closeThis(); }
    draw(ui) { super.draw(ui); const c = ui.ctx; if (this.widgets && this.widgets.length > 1) { const w = this.widgets[this.widgets.length - 1]; } }
  }
  // ---- 屏幕：F3 + Esc 无暂停菜单暂停 ----
  class DebugPauseScreen extends MenuScreen {
    constructor(game) { super(game, ''); this.pauses = true; this.bgDim = 0; this.blurBg = false; this.isDebugPause = true; }
    layout() { this.widgets = []; }
    draw() { /* 不绘制菜单，仅冻结世界 */ }
    onEsc() { this.game.ui.close(); }
  }

  function f3OpenGameModeScreen(g) {
    if (g.ui.screen) return; // 原版只在没有打开界面时允许 F3+F4
    if (!f3ModeAllowed(g)) { say(g, 'debug.gamemodes.error', '#FF5555'); return; }
    g.ui.open(new GameModeSwitcherScreen(g));
  }
  function f3ToggleDebugOptions(g) {
    const ui = g.ui, cur = ui.screen;
    if (cur instanceof DebugOptionsScreen) { cur.closeThis(); return; }
    const prev = cur && cur instanceof GameModeSwitcherScreen ? null : null;
    ui.open(new DebugOptionsScreen(g, prev));
  }
  function f3ToggleDebugPause(g) {
    const ui = g.ui;
    if (ui.screen instanceof DebugPauseScreen) { ui.close(); return; }
    g.__f3DebugPause = new DebugPauseScreen(g);
    ui.open(g.__f3DebugPause);
  }
  function f3Spectator(g) {
    if (!f3ModeAllowed(g)) { say(g, 'debug.creative_spectator.error', '#FF5555'); return; }
    const cur = g.mode;
    if (cur === 'spectator') f3SetMode(g, g.__f3PrevMode || 'survival');
    else { g.__f3PrevMode = cur === 'creative' ? 'creative' : 'survival'; f3SetMode(g, 'spectator'); }
  }

  // ---- 入口：主输入处理 ----
  window.f3DebugKey = function (g, e) {
    const code = e.code || e.key;
    const act = F3_KEYS[code];
    if (!act) return false;
    ensureF3(g);
    if (e.repeat) return true;
    if (e.preventDefault) e.preventDefault();
    if (g.f3Used !== undefined) g.f3Used = true;
    switch (act) {
      case 'reloadChunks': f3ReloadChunks(g); break;
      case 'hitboxes': f3ToggleHitboxes(g); break;
      case 'copyLoc': f3CopyLocation(g); break;
      case 'clearChat': f3ClearChat(g); break;
      case 'chunkBorders': f3ToggleChunkBorders(g); break;
      case 'advancedTooltips': f3ToggleAdvTooltips(g); break;
      case 'copyData': f3CopyData(g, !!e.shiftKey); break;
      case 'profiler': f3Profiler(g); break;
      case 'spectator': f3Spectator(g); break;
      case 'pauseOnLostFocus': f3TogglePauseFocus(g); break;
      case 'dumpTextures': f3DumpTextures(g); break;
      case 'reloadResources': f3ReloadResources(g); break;
      case 'version': f3VersionLines(g).forEach((l, i) => g.ui.message(l, i ? '#AAAAAA' : '#FFFFFF')); break;
      case 'improvedTransparency': f3ToggleImprovedTransparency(g); break;
      case 'chartProfiler': f3ToggleChart(g, 'profiler'); break;
      case 'chartFps': f3ToggleChart(g, 'fps'); break;
      case 'chartNetwork': f3ToggleChart(g, 'network'); break;
      case 'chartLightmap': f3ToggleChart(g, 'lightmap'); break;
      case 'gameModeSwitcher': f3OpenGameModeScreen(g); break;
      case 'debugOptions': f3ToggleDebugOptions(g); break;
      case 'debugPause': f3ToggleDebugPause(g); break;
      case 'help': g.__f3HelpOpen = !g.__f3HelpOpen; if (g.__f3HelpOpen) f3CopyHelp(g); else g.ui.message('F3 帮助已收起', '#AAAAAA'); break;
      default: return false;
    }
    return true;
  };

  // 测试/外部调用辅助（隐藏但稳定）
  window.__f3 = {
    copyLocation: f3CopyLocation, copyData: f3CopyData, versionLines: f3VersionLines,
    blockState: f3BlockState, entityId: f3EntityId, toggleChart: f3ToggleChart,
    GameModeSwitcherScreen, DebugOptionsScreen, DebugPauseScreen, ensureF3,
  };

  // ---- 调试图表绘制（包装 UI.drawDebug）----
  function drawPanel(ui, title, y, drawBody) {
    const c = ui.ctx, w = 140, h = 64, x = Math.max(2, ui.w - w - 2);
    c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(x, y, w, h);
    Font.draw(c, title, x + 4, y + 4, '#FFFFFF');
    drawBody(c, x + 4, y + 15, w - 8, h - 20);
  }
  const _drawDebug = UI.prototype.drawDebug;
  UI.prototype.drawDebug = function () {
    const r = _drawDebug.apply(this, arguments);
    const g = this.game, charts = ensureF3(g), c = this.ctx;
    if (!charts.profiler && !charts.network && !charts.lightmap) return r;
    let slot = 0;
    if (charts.profiler) {
      const y0 = 114 + slot * 68; slot++;
      drawPanel(this, '分析图（F3+1）', y0, (cc, x, y, w, h) => {
        const vals = [];
        const P = typeof PerfMon !== 'undefined' ? PerfMon : null;
        if (P && P.n) for (let k = Math.min(P.n, 120) - 1; k >= 0; k--) { const j = (P.i - 1 - k + P.N) % P.N; vals.push(P.cpu[j] || 0); }
        const max = Math.max(1, ...vals);
        cc.fillStyle = 'rgba(255,255,255,0.08)'; cc.fillRect(x, y, w, h);
        cc.strokeStyle = '#55FFFF'; cc.beginPath();
        for (let i = 0; i < vals.length; i++) { const px = x + (i / Math.max(1, vals.length - 1)) * w, py = y + h - Math.min(1, vals[i] / max) * h; if (!i) cc.moveTo(px, py); else cc.lineTo(px, py); }
        cc.stroke();
        Font.draw(cc, vals.length ? ('CPU ' + vals[vals.length - 1].toFixed(2) + ' ms / 帧') : '暂无数据', x + 2, y + 2, '#DDDDDD');
      });
    }
    if (charts.network) {
      const y0 = 114 + slot * 68; slot++;
      drawPanel(this, '网络图（F3+3）', y0, (cc, x, y, w, h) => {
        cc.fillStyle = 'rgba(255,255,255,0.08)'; cc.fillRect(x, y, w, h);
        const ping = (g.net && (g.net.ping || g.net.latency)) || 0;
        const vals = (g.net && Array.isArray(g.net.pingHist)) ? g.net.pingHist.slice(-120) : (ping ? [ping] : []);
        const max = Math.max(10, ...vals);
        cc.strokeStyle = '#FFAA00'; cc.beginPath();
        for (let i = 0; i < vals.length; i++) { const px = x + (i / Math.max(1, vals.length - 1)) * w, py = y + h - Math.min(1, vals[i] / max) * h; if (!i) cc.moveTo(px, py); else cc.lineTo(px, py); }
        cc.stroke();
        Font.draw(cc, g.net ? ('延迟 ' + Math.round(ping) + ' ms') : '未联机', x + 2, y + 2, '#DDDDDD');
      });
    }
    if (charts.lightmap) {
      const y0 = 114 + slot * 68; slot++;
      drawPanel(this, '光照图（F3+4）', y0, (cc, x, y, w, h) => {
        const cell = Math.min(w / 16, h / 16);
        for (let by = 0; by < 16; by++) for (let bx = 0; bx < 16; bx++) {
          const sky = bx / 15, blk = by / 15; const l = Math.max(blk, sky * 0.65);
          cc.fillStyle = `rgb(${Math.round(40 + l * 180)},${Math.round(40 + l * 205)},${Math.round(45 + l * 220)})`;
          cc.fillRect(x + bx * cell, y + h - (by + 1) * cell, cell + 0.5, cell + 0.5);
        }
      });
    }
    return r;
  };
})();
