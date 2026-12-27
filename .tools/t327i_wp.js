// 20261227i 验收（二）：路标管理 筛选 + 点名字跳到该路标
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
  const listNames = async () => p.evaluate(() => game.ui.screen.list().map(w => w.name));
  const allNames = async () => p.evaluate(() => Waypoints.all(game).map(w => w.name));

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227i', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600); await clearPause();
  await p.evaluate(() => { game.settings.pauseOnLostFocus = false; });
  const NAMES = ['家', '矿洞入口', '矿洞深处', '矿洞刷铁机', '下界堡垒', '末地城', '村庄', '海底神殿', '林地府邸'];
  await p.evaluate((NAMES) => { const g = game, P = g.player, A = Waypoints.all(g), C = WP_COLORS; A.length = 0; for (let i = 0; i < NAMES.length; i++) A.push({ name: NAMES[i], pos: [Math.floor(P.pos[0]) + i * 40 - 120, Math.floor(P.pos[1]), Math.floor(P.pos[2]) + i * 30 - 90], dim: 'overworld', color: C[i % C.length], show: true }); }, NAMES);
  await sleep(200);

  // 世界地图 → N 打开路标管理（MapWaypointScreen）
  await p.keyboard.press('F7'); await sleep(900);
  await p.keyboard.press('n'); await sleep(600);
  console.log('OPEN', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s.constructor.name, title: s.title, pages: s.pages, page: s.page, n: s.list().length, btns: (s.widgets || []).map(o => String(typeof o.label === 'function' ? o.label() : o.label)).slice(-4) }; })));
  await p.screenshot({ path: SHOT + '27i-wp-list.png' });

  // 筛选“矿洞”：3 条、单页
  await clickW('筛选'); await sleep(350);
  console.log('FILTER-OPEN', JSON.stringify(await p.evaluate(() => ({ input: !!game.ui.inputBox, focus: document.activeElement === game.ui.input, val: game.ui.input.value, filterOpen: game.ui.screen.filterOpen }))));
  await p.keyboard.type('矿洞'); await sleep(450);
  console.log('FILTER-3', JSON.stringify({ names: await listNames(), pages: await p.evaluate(() => game.ui.screen.pages), shown: await p.evaluate(() => game.ui.screen.nameRects.map(r => r.wp.name)) }));
  await p.screenshot({ path: SHOT + '27i-wp-filter.png' });
  await p.keyboard.press('Enter'); await sleep(350);
  console.log('FILTER-DONE', JSON.stringify(await p.evaluate(() => ({ filter: game.ui.screen.filter, filterOpen: game.ui.screen.filterOpen, input: !!game.ui.inputBox, names: game.ui.screen.list().map(w => w.name), btn: (() => { const w = game.ui.screen.widgets.find(o => String(typeof o.label === 'function' ? o.label() : o.label).includes('筛选')); return w ? String(typeof w.label === 'function' ? w.label() : w.label) : null; })() }))));

  // 筛选状态下改名（第 3 个“矿洞深处” → “矿洞分矿”）：必须改到全量数组里对应那一个
  const ren = await p.evaluate(() => { const s = game.ui.screen; const ws = s.widgets.filter(o => String(typeof o.label === 'function' ? o.label() : o.label) === '改名'); const w = ws[2]; return w ? { x: w.x + w.w / 2, y: w.y + w.h / 2, n: ws.length } : null; });
  console.log('REN-BTN', JSON.stringify(ren));
  if (ren) { await clickGui(ren.x, ren.y); await sleep(350); await p.evaluate(() => { const el = game.ui.input; el.value = '矿洞分矿'; el.dispatchEvent(new Event('input')); }); await sleep(100); await p.keyboard.press('Enter'); await sleep(350); }
  console.log('REN-DONE', JSON.stringify({ all: await allNames(), list: await listNames() }));
  await p.screenshot({ path: SHOT + '27i-wp-renamed.png' });

  // 清空筛选：重新点开筛选框，全选后删除再回车
  await clickW('筛选'); await sleep(300);
  await p.keyboard.press('Backspace'); await sleep(250);
  await p.keyboard.press('Enter'); await sleep(350);
  console.log('FILTER-CLEAR', JSON.stringify(await p.evaluate(() => ({ filter: game.ui.screen.filter, pages: game.ui.screen.pages, n: game.ui.screen.list().length, names: game.ui.screen.nameRects.map(r => r.wp.name) }))));

  // 筛选不存在的名字：空结果提示
  await clickW('筛选'); await sleep(300);
  await p.keyboard.type('不存在'); await sleep(300); await p.keyboard.press('Enter'); await sleep(350);
  console.log('FILTER-NONE', JSON.stringify(await p.evaluate(() => ({ filter: game.ui.screen.filter, n: game.ui.screen.list().length, rows: game.ui.screen.nameRects.length }))));
  await p.screenshot({ path: SHOT + '27i-wp-none.png' });

  // 过滤“海底神殿”后点它的名字 → 关掉路标管理、回到世界地图并居中到该路标
  await clickW('筛选'); await sleep(300);
  await p.keyboard.press('Backspace'); await sleep(150);
  await p.keyboard.type('海底'); await sleep(300); await p.keyboard.press('Enter'); await sleep(350);
  const target = await p.evaluate(() => { const s = game.ui.screen, r = s.nameRects[0]; return r ? { x: r.x + 30, y: r.y + 10, name: r.wp.name, wp: { x: r.wp.pos[0], z: r.wp.pos[2], dim: r.wp.dim } } : null; });
  console.log('TARGET', JSON.stringify(target));
  await clickGui(target.x, target.y); await sleep(900);
  console.log('AFTER-CLICK-MAP', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s && s.constructor.name, cx: s && Math.round(s.cx), cz: s && Math.round(s.cz), dim: s && s.dim, zoom: s && s.ppb, defZoom: s && XW_ZOOMS[XW_DEF_ZOOM], cave: s && s.cave, player: { x: Math.round(game.player.pos[0]), z: Math.round(game.player.pos[2]) } }; })));
  await p.screenshot({ path: SHOT + '27i-wp-jump-map.png' });
  const afterMap = await p.evaluate(() => { const s = game.ui.screen; return { dx: Math.round(s.cx - Waypoints.all(game).find(w => w.name === '海底神殿').pos[0]), dz: Math.round(s.cz - Waypoints.all(game).find(w => w.name === '海底神殿').pos[2]) }; });
  console.log('CENTERED', JSON.stringify(afterMap));

  // 关掉世界地图，在游戏里直接按 N 打开路标管理（基类 WaypointScreen），点名字也应打开世界地图并居中
  await p.keyboard.press('Escape'); await sleep(500);
  await p.keyboard.press('n'); await sleep(500);
  console.log('HUD-N', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name }))));
  const t2 = await p.evaluate(() => { const s = game.ui.screen, r = s.nameRects[0]; return r ? { x: r.x + 30, y: r.y + 10, name: r.wp.name, wp: { x: r.wp.pos[0], z: r.wp.pos[2], dim: r.wp.dim } } : null; });
  console.log('HUD-TARGET', JSON.stringify(t2));
  await clickGui(t2.x, t2.y); await sleep(900);
  console.log('HUD-JUMP', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s && s.constructor.name, cx: s && Math.round(s.cx), cz: s && Math.round(s.cz), dim: s && s.dim, cave: s && s.cave }; })));
  await p.screenshot({ path: SHOT + '27i-wp-hud-jump.png' });
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });