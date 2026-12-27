// 20261227d 验收：Xaero's World Map 风格世界地图（探索记录瓦片、平移缩放、右键菜单、路标、导出、洞穴、维度、设置、持久化）+ 入口接入
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/opusmc_pages/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 300)); console.log('[pageerror]', String(e.message).slice(0, 300)); });
  const clearPause = async () => { await p.evaluate(() => { if (game.ui.screen && /Pause/.test(String(game.ui.screen.constructor && game.ui.screen.constructor.name))) game.ui.screen = null; game.paused = false; }); };
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  const clickGui = async (gx, gy, button) => { const pos = await guiToPage(gx, gy); await p.mouse.click(pos[0], pos[1], { button: button || 'left' }); };
  const labels = async () => p.evaluate(() => { const s = game.ui.screen; if (!s || !s.rows) return null; return s.rows.flat().map(o => String(typeof o.label === 'function' ? o.label() : o.label)); });
  const scrollTo = async (m) => p.evaluate((mm) => { const s = game.ui.screen; if (!s || !s.rows) return null; const lb = (o) => String(typeof o.label === 'function' ? o.label() : o.label); let idx = -1; s.rows.forEach((r, i) => r.forEach(o => { if (lb(o).includes(mm)) idx = i; })); if (idx < 0) return null; const maxScroll = Math.max(0, s.rows.length * 25 + 4 - (s.bottom - s.top)); s.scroll = Math.min(maxScroll, Math.max(0, idx * 25 - 25)); s.place(); const w = s.widgets.find(o => o !== s.doneBtn && lb(o).includes(mm)); return w ? { x: w.x, y: w.y, w: w.w, h: w.h, label: lb(w) } : null; }, m);

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227d', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  console.log('VER', JSON.stringify(await p.evaluate(() => ({ parts: [...document.querySelectorAll('script[src]')].map(s => s.src.split('/').pop()).filter(s => s.includes('pages-part')), wm: { lighting: game.settings.wmLighting, mobSize: game.settings.wmMobSize, style: game.settings.wmMobStyle }, hasOpen: typeof openWorldMap, key: KEY_DEFAULT.seedmap + '/' + KEY_DEFAULT.seedview + ' ' + KEY_CN.seedmap + ' / ' + KEY_CN.seedview }))));

  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600); await clearPause();
  // 加载玩家周围一片区块，让世界地图自动记录
  await p.evaluate(() => { const g = game; g.settings.pauseOnLostFocus = false; const pcx = Math.floor(g.player.pos[0] / 16), pcz = Math.floor(g.player.pos[2] / 16); for (let a = -5; a <= 5; a++) for (let bb = -5; bb <= 5; bb++) { try { g.loadChunk(pcx + a, pcz + bb); } catch (e) { } } });
  await sleep(3500);
  const rec = await p.evaluate(async () => { XW.flush(); await new Promise(r => setTimeout(r, 800)); return { tiles: XW.tiles.size, loaded: [...XW.loaded], dirty: XW.dirty.size, played: game.player.pos.map(v => Math.round(v)), dim: game.dim, seed: game.world.seed }; });
  console.log('REC', JSON.stringify(rec));

  // 直接按 F7 打开世界地图（真实按键）
  await clearPause(); await sleep(200);
  await p.keyboard.press('F7');
  await sleep(900);
  console.log('OPEN', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, dim: game.ui.screen && game.ui.screen.dim, tiles: game.ui.screen && game.ui.screen._tilesDrawn, ppb: game.ui.screen && game.ui.screen.ppb, cx: Math.round(game.ui.screen && game.ui.screen.cx), cz: Math.round(game.ui.screen && game.ui.screen.cz) }))));
  await p.screenshot({ path: SHOT + '27d-worldmap.png' });

  // 滚轮放大 + 拖动平移
  const before = await p.evaluate(() => ({ ppb: game.ui.screen.ppb, cx: game.ui.screen.cx, cz: game.ui.screen.cz }));
  const mid = await guiToPage(220, 110);
  await p.mouse.move(mid[0], mid[1]); await p.mouse.wheel(0, -240); await sleep(300);
  const afterZoom = await p.evaluate(() => ({ ppb: game.ui.screen.ppb, cx: game.ui.screen.cx, cz: game.ui.screen.cz }));
  await p.mouse.move(mid[0], mid[1]); await p.mouse.down(); await p.mouse.move(mid[0] + 90, mid[1] + 50, { steps: 6 }); await p.mouse.up(); await sleep(250);
  const afterDrag = await p.evaluate(() => ({ ppb: game.ui.screen.ppb, cx: Math.round(game.ui.screen.cx), cz: Math.round(game.ui.screen.cz), drawn: game.ui.screen._tilesDrawn }));
  console.log('ZOOM', JSON.stringify({ before: before.ppb, after: afterZoom.ppb, dragged: afterDrag }));

  // 右键菜单（真实右键）
  await clickGui(230, 110, 'right'); await sleep(300);
  console.log('MENU', JSON.stringify(await p.evaluate(() => ({ menu: game.ui.screen.menu && game.ui.screen.menu.items, rects: (game.ui.screen.menuRects || []).map(r => r.id) }))));
  await p.screenshot({ path: SHOT + '27d-menu.png' });
  // 点「在这里创建路标」
  const r0 = await p.evaluate(() => { const r = game.ui.screen.menuRects[0]; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; });
  const wpBefore = await p.evaluate(() => (Waypoints.all(game) || []).length);
  await clickGui(r0.x, r0.y); await sleep(300);
  const wpAfter = await p.evaluate(() => ({ n: (Waypoints.all(game) || []).length, last: (Waypoints.all(game) || []).slice(-1)[0], toast: game.ui.screen.toast }));
  console.log('WP', JSON.stringify({ before: wpBefore, after: wpAfter }));
  // 用 B 键在光标处再加一个（把光标移到地图中间偏右）
  const m2 = await guiToPage(300, 130); await p.mouse.move(m2[0], m2[1]); await p.keyboard.press('b'); await sleep(250);
  console.log('WP2', await p.evaluate(() => (Waypoints.all(game) || []).length));
  // 悬停路标看 tooltip（把鼠标移到第一个路标屏幕上）
  const wpos = await p.evaluate(() => { const k = game.ui.screen._wpsDrawn[0]; return k ? { x: k.x, y: k.y } : null; });
  if (wpos) { const pg = await guiToPage(wpos.x, wpos.y); await p.mouse.move(pg[0], pg[1]); await sleep(250); await p.screenshot({ path: SHOT + '27d-wp-tooltip.png' }); }

  // 面板：操作说明 / 路标点
  await p.evaluate(() => { const s = game.ui.screen; s.panel = 'help'; }); await sleep(200); await p.screenshot({ path: SHOT + '27d-help.png' });
  await p.evaluate(() => { const s = game.ui.screen; s.panel = 'wps'; }); await sleep(200); await p.screenshot({ path: SHOT + '27d-wps.png' });
  await p.evaluate(() => { const s = game.ui.screen; s.panel = null; });

  // 加几只生物 + 玩家图标（生物雷达）
  await p.evaluate(() => {
    const g = game, P = g.player; g.entities = g.entities.filter(e => e === P);
    const T = ['zombie', 'creeper', 'skeleton', 'pig', 'cow', 'sheep', 'villager', 'enderman', 'chicken', 'wolf'];
    T.forEach((t, i) => { const a = i / T.length * Math.PI * 2 + 0.3, R = 22; const m = createMob(g, t, P.pos[0] + Math.cos(a) * R, P.pos[1] + 1, P.pos[2] + Math.sin(a) * R); if (m) { m.noGravity = true; g.entities.push(m); } });
  });
  await sleep(500);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 1.5; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; });
  await sleep(400); await p.screenshot({ path: SHOT + '27d-entities.png' });
  // 圆点风格
  await p.evaluate(() => { game.settings.wmMobStyle = 'dot'; game.saveSettings(); }); await sleep(300); await p.screenshot({ path: SHOT + '27d-entities-dot.png' });
  await p.evaluate(() => { game.settings.wmMobStyle = 'icon'; game.saveSettings(); });

  // 设置页（从地图齿轮进入）
  await clickGui(15, 15); await sleep(500);
  console.log('SETTINGS', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen.constructor.name, title: game.ui.screen.title }))));
  console.log('SETTINGS-LABELS', JSON.stringify(await labels()));
  await p.screenshot({ path: SHOT + '27d-settings.png' });
  await p.evaluate(() => { game.ui.screen.scroll = 190; game.ui.screen.place(); }); await sleep(200); await p.screenshot({ path: SHOT + '27d-settings-2.png' });
  // 点「地形明暗」切到原版平面，返回地图看效果
  let w = await scrollTo('地形明暗'); if (w) { await clickGui(w.x + w.w / 2, w.y + w.h / 2); await sleep(300); }
  console.log('LIGHTING', await p.evaluate(() => game.settings.wmLighting));
  await p.keyboard.press('Escape'); await sleep(500);
  console.log('BACK', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, dim: game.ui.screen && game.ui.screen.dim, cx: Math.round(game.ui.screen && game.ui.screen.cx) }))));
  await p.screenshot({ path: SHOT + '27d-worldmap-vanilla.png' });
  await p.evaluate(() => { game.settings.wmLighting = 'slopes'; game.saveSettings(); });

  // 洞穴模式（O 键）
  await p.keyboard.press('o'); await sleep(1500);
  console.log('CAVE', JSON.stringify(await p.evaluate(() => ({ cave: game.ui.screen.cave, y: game.ui.screen.caveY, drawn: game.ui.screen._tilesDrawn }))));
  await p.screenshot({ path: SHOT + '27d-cave.png' });
  await p.keyboard.press(']'); await p.keyboard.press(']'); await sleep(600); await p.screenshot({ path: SHOT + '27d-cave2.png' });
  await p.keyboard.press('o'); await sleep(200);

  // 维度切换 V → 下界
  await p.keyboard.press('v'); await sleep(500);
  console.log('DIM', JSON.stringify(await p.evaluate(() => ({ dim: game.ui.screen.dim, toast: game.ui.screen.toast, drawn: game.ui.screen._tilesDrawn }))));
  await p.screenshot({ path: SHOT + '27d-nether.png' });
  await p.keyboard.press('v'); await sleep(200); await p.keyboard.press('v'); await sleep(300);

  // 坐标跳转 G
  await p.keyboard.press('g'); await sleep(300);
  console.log('HOP-INPUT', JSON.stringify(await p.evaluate(() => ({ hop: game.ui.screen.hopOpen, input: !!game.ui.inputBox }))));
  await p.keyboard.type('50 80'); await p.keyboard.press('Enter'); await sleep(300);
  console.log('HOP', JSON.stringify(await p.evaluate(() => ({ cx: Math.round(game.ui.screen.cx), cz: Math.round(game.ui.screen.cz), toast: game.ui.screen.toast }))));

  // 导出 PNG
  await p.evaluate(() => { const s = game.ui.screen; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; s.exportPNG(); }); await sleep(500);
  console.log('EXPORT', JSON.stringify(await p.evaluate(() => game.ui.screen.toast)));

  // 回中 C
  await p.evaluate(() => { game.ui.screen.cx += 500; }); await p.keyboard.press('c'); await sleep(250);
  console.log('RECENTER', JSON.stringify(await p.evaluate(() => ({ cx: Math.round(game.ui.screen.cx), cz: Math.round(game.ui.screen.cz), p: game.player.pos.slice(0, 3).map(v => Math.round(v)) }))));

  // 隐藏界面 H
  await p.keyboard.press('h'); await sleep(200); await p.screenshot({ path: SHOT + '27d-hiddenui.png' }); await p.keyboard.press('h'); await sleep(150);

  // 关闭地图 Esc，检查回到游戏
  await p.keyboard.press('Escape'); await sleep(300);
  console.log('CLOSED', await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, state: game.state })));

  // 入口检查：模组管理 / 地图模组设置页
  await p.evaluate(() => { game.ui.open(new ModsScreen(game, null)); }); await sleep(400);
  console.log('MODS', JSON.stringify(await p.evaluate(() => game.ui.screen.rows.flat().map(o => String(typeof o.label === 'function' ? o.label() : o.label)).filter(l => /地图/.test(l)))));
  await p.screenshot({ path: SHOT + '27d-mods.png' });
  await p.evaluate(() => { const s = game.ui.screen; s.scroll = 170; s.place(); }); await sleep(200); await p.screenshot({ path: SHOT + '27d-mods-2.png' });
  await p.evaluate(() => { game.ui.open(new DevMinimapScreen(game, null)); }); await sleep(400);
  console.log('MAPMOD', JSON.stringify(await labels()));
  await p.screenshot({ path: SHOT + '27d-mapmod.png' });
  // 从地图模组设置页真实点「打开世界地图…」
  w = await scrollTo('打开世界地图'); console.log('MAPMOD-W', JSON.stringify(w));
  if (w) { await clickGui(w.x + w.w / 2, w.y + w.h / 2); await sleep(600); console.log('MAPMOD-OPEN', await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name)); await p.screenshot({ path: SHOT + '27d-mapmod-open.png' }); }
  // 返回并打开种子地图（从地图模组设置页）
  await p.evaluate(() => { game.ui.open(new DevMinimapScreen(game, null)); }); await sleep(300);
  w = await scrollTo('打开种子地图');
  if (w) { await clickGui(w.x + w.w / 2, w.y + w.h / 2); await sleep(700); console.log('SEED-OPEN', await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name)); await p.screenshot({ path: SHOT + '27d-seedmap.png' }); }
  await p.evaluate(() => { if (game.ui.screen && game.ui.screen.closeScreen) game.ui.screen.closeScreen(); }); await sleep(200);

  // 持久化：IndexedDB 里应有瓦片；刷新页面后再读一次
  const wk = await p.evaluate(() => xwWorldKey(game));
  const idb = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('opusmc-worldmap', 1); r.onupgradeneeded = () => { r.result.createObjectStore('tiles'); }; r.onsuccess = () => { const db = r.result; const t = db.transaction('tiles', 'readonly'); const c = t.objectStore('tiles').count(); c.onsuccess = () => res({ backend: DB.backend, count: c.result }); c.onerror = () => res({ count: -1 }); }; r.onerror = () => res({ count: -2 }); }));
  console.log('IDB', JSON.stringify(idb), 'WK', wk);
  await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  const idb2 = await p.evaluate(async (wk2) => {
    const dim = 'overworld', p = wk2 + '|' + dim + '|';
    const m = await XWDB.loadPrefix(p);
    await XW.ensure(wk2, dim); await new Promise(r => setTimeout(r, 700));
    return { idbTiles: m ? m.size : -1, memTiles: XW.tiles.size, loaded: [...XW.loaded] };
  }, wk);
  console.log('RELOAD-IDB', JSON.stringify(idb2));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });