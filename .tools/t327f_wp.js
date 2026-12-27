// 20261227f 验收：路标管理页升级（翻页、颜色循环、隐藏/显示、改名、管理完回到世界地图）
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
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
  const widgetBy = async (needle) => p.evaluate((nd) => { const s = game.ui.screen; if (!s || !s.widgets) return null; const lb = (o) => String(typeof o.label === 'function' ? o.label() : o.label); const w = s.widgets.find(o => lb(o).includes(nd)); return w ? { x: w.x + w.w / 2, y: w.y + w.h / 2, label: lb(w) } : null; }, needle);
  const clickW = async (needle) => { const w = await widgetBy(needle); if (!w) { console.log('MISS-WIDGET', needle); return false; } await clickGui(w.x, w.y); return true; };

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227f', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  console.log('VER', JSON.stringify(await p.evaluate(() => ({ hasMapWp: typeof MapWaypointScreen, hasOpen: typeof openMapWaypoints, hasColor: !!WaypointScreen.prototype.drawExtra, per: new WaypointScreen(game).per }))));

  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600); await clearPause();
  await p.evaluate(() => { const g = game; g.settings.pauseOnLostFocus = false; });
  // 9 个路标
  await p.evaluate(() => { const g = game, P = g.player, A = Waypoints.all(g); const C = WP_COLORS; for (let i = 0; i < 9; i++) A.push({ name: '路标' + (i + 1), pos: [Math.floor(P.pos[0]) + i * 3 - 12, Math.floor(P.pos[1]), Math.floor(P.pos[2]) + i * 2 - 8], dim: 'overworld', color: C[i % C.length], show: i !== 8 }); XW.flush(); });
  await sleep(300);
  await p.keyboard.press('F7'); await sleep(900);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 2; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; }); await sleep(400);
  await p.screenshot({ path: SHOT + '27f-wpmap.png' });

  // N 进入路标管理
  await p.keyboard.press('n'); await sleep(600);
  console.log('N-SCR', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s && s.constructor.name, page: s && s.page, pages: s && s.pages, n: Waypoints.all(game).length, wlabels: (s.widgets || []).map(o => String(typeof o.label === 'function' ? o.label() : o.label)) }; })));
  await p.screenshot({ path: SHOT + '27f-list-1.png' });

  // 翻到第 2 页
  await clickW('▶'); await sleep(400);
  console.log('PAGE2', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { page: s.page, pages: s.pages, wlabels: s.widgets.map(o => String(typeof o.label === 'function' ? o.label() : o.label)), visible: s.widgets.filter(o => String(typeof o.label === 'function' ? o.label() : o.label) === '改名').length }; })));
  await p.screenshot({ path: SHOT + '27f-list-2.png' });

  // 颜色循环（第 2 页第 1 个 = 路标8）
  const cols0 = await p.evaluate(() => Waypoints.all(game).map(w => w.color));
  const cw = await p.evaluate(() => { const s = game.ui.screen; const w = s.widgets.find(o => String(typeof o.label === 'function' ? o.label() : o.label) === '颜色'); return w ? { x: w.x + w.w / 2, y: w.y + w.h / 2, page: s.page, w } : null; });
  if (cw) { await clickGui(cw.x, cw.y); await sleep(300); }
  const cols1 = await p.evaluate(() => Waypoints.all(game).map(w => w.color));
  console.log('COLOR', JSON.stringify({ page: cw && cw.page, changed: cols0.map((c, i) => c !== cols1[i] ? i : -1).filter(i => i >= 0), before: cols0[7], after: cols1[7] }));

  // 隐藏 → 显示（第 2 页第 1 个 = 路标8）
  await clickW('隐藏'); await sleep(250);
  const h1 = await p.evaluate(() => Waypoints.all(game)[7].show);
  await clickW('显示'); await sleep(250);
  const h2 = await p.evaluate(() => Waypoints.all(game)[7].show === undefined || Waypoints.all(game)[7].show === false);
  console.log('HIDE', JSON.stringify({ afterHide: h1, afterShow: await p.evaluate(() => Waypoints.all(game)[7].show) }));
  await p.screenshot({ path: SHOT + '27f-list-2b.png' });

  // 改名（第 2 页第 1 个）
  await clickW('改名'); await sleep(400);
  console.log('EDIT-OPEN', JSON.stringify(await p.evaluate(() => ({ edit: game.ui.screen.edit, input: !!game.ui.inputBox, val: game.ui.input && game.ui.input.value, field: game.ui.screen.field }))));
  await p.evaluate(() => { const el = game.ui.input; el.value = '沙漠神殿'; el.dispatchEvent(new Event('input')); }); await sleep(100);
  await p.keyboard.press('Enter'); await sleep(400);
  console.log('EDIT-DONE', JSON.stringify(await p.evaluate(() => ({ name: Waypoints.all(game)[7].name, edit: game.ui.screen.edit, list: Waypoints.all(game).map(w => w.name) }))));

  // 点「完成」→ 回到世界地图，且视野/缩放保留
  await clickW('完成'); await sleep(700);
  console.log('BACK-MAP', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s && s.constructor.name, cx: Math.round(s && s.cx), cz: Math.round(s && s.cz), ppb: s && s.ppb, dim: s && s.dim, playerX: Math.round(game.player.pos[0]), playerZ: Math.round(game.player.pos[2]) }; })));
  await p.screenshot({ path: SHOT + '27f-back-map.png' });

  // 再按 N，然后 Esc 也应回到世界地图
  await p.keyboard.press('n'); await sleep(500);
  const s1 = await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name);
  await p.keyboard.press('Escape'); await sleep(700);
  console.log('N-ESC', JSON.stringify({ first: s1, after: await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name) }));

  // 路标面板里的「管理全部路标」入口
  await p.evaluate(() => { game.ui.screen.panel = 'wps'; }); await sleep(400);
  const pr = await p.evaluate(() => { const s = game.ui.screen; if (!s.panelRects.length) { try { s.drawPanel(game.ui.ctx, game.ui); } catch (e) { } } const r = s.panelRects[s.panelRects.length - 1]; return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2, n: s.panelRects.length } : null; });
  if (pr) { await clickGui(pr.x, pr.y); await sleep(500); }
  const got = !!pr;
  console.log('PANEL-ENTRY', JSON.stringify({ clicked: got, scr: await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name) }));
  await p.keyboard.press('Escape'); await sleep(700);
  console.log('PANEL-BACK', JSON.stringify(await p.evaluate(() => game.ui.screen && game.ui.screen.constructor.name)));

  // 关掉地图，从普通游玩按 N（无返回地图）
  await p.keyboard.press('Escape'); await sleep(500);
  console.log('CLOSED', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen ? game.ui.screen.constructor.name : null }))));
  await clearPause(); await p.keyboard.press('n'); await sleep(500);
  console.log('HUD-N', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s && s.constructor.name, pages: s && s.pages, page: s && s.page }; })));
  await p.screenshot({ path: SHOT + '27f-hud-n.png' });
  await clickW('完成'); await sleep(500);
  console.log('HUD-N-CLOSE', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen ? game.ui.screen.constructor.name : null, state: game.state }))));

  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });