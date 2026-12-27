// 20261227g 验收：路标图标（10 种符号：世界地图 / 小地图 / 路标列表统一显示 + 图标按钮切换）
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/opusmc_pages/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 300)); console.log('[pageerror]', String(e.message).slice(0, 300)); });
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  const clickGui = async (gx, gy) => { const pos = await guiToPage(gx, gy); await p.mouse.click(pos[0], pos[1]); };
  const clickW = async (needle) => { const w = await p.evaluate((nd) => { const s = game.ui.screen; if (!s || !s.widgets) return null; const lb = (o) => String(typeof o.label === 'function' ? o.label() : o.label); const x = s.widgets.find(o => lb(o).includes(nd)); return x ? { x: x.x + x.w / 2, y: x.y + x.h / 2 } : null; }, needle); if (!w) { console.log('MISS', needle); return false; } await clickGui(w.x, w.y); return true; };

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227g', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  console.log('VER', JSON.stringify(await p.evaluate(() => ({ icons: WP_ICONS, fn: typeof drawWpSymbol }))));
  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600);
  await p.evaluate(() => { const g = game; if (g.ui.screen) g.ui.screen = null; g.paused = false; g.settings.pauseOnLostFocus = false; });
  await p.evaluate(() => { const g = game, P = g.player, A = Waypoints.all(g); const C = WP_COLORS, I = WP_ICONS; for (let i = 1; i < I.length; i++) { const a = (i - 1) / (I.length - 1) * Math.PI * 2 + 0.2, R = 26; A.push({ name: WP_ICON_CN[I[i]], pos: [Math.floor(P.pos[0] + Math.cos(a) * R), Math.floor(P.pos[1]), Math.floor(P.pos[2] + Math.sin(a) * R)], dim: 'overworld', color: C[i % C.length], icon: I[i] }); } XW.flush(); });
  await sleep(300);
  await p.keyboard.press('F7'); await sleep(900);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 2.2; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; }); await sleep(500);
  console.log('MAP', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen.constructor.name, drawn: game.ui.screen._wpsDrawn.map(k => k.wp.icon) }))));
  await p.screenshot({ path: SHOT + '27g-map-icons.png' });
  // 悬停「家」看 tooltip
  const hp = await p.evaluate(() => { const k = game.ui.screen._wpsDrawn.find(k => k.wp.icon === 'home'); return k ? { x: k.x, y: k.y } : null; });
  if (hp) { const pg = await guiToPage(hp.x, hp.y); await p.mouse.move(pg[0], pg[1]); await sleep(300); }
  await p.screenshot({ path: SHOT + '27g-tooltip.png' });

  // 打开路标管理看图标 + 切图标
  await p.keyboard.press('n'); await sleep(600);
  console.log('LIST', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s.constructor.name, page: s.page, pages: s.pages, w0: s.widgets.slice(0, 5).map(o => [o.label, o.x, o.w]) }; })));
  await p.screenshot({ path: SHOT + '27g-list.png' });
  await p.evaluate(() => { const s = game.ui.screen; const A = Waypoints.all(game); const w = s.widgets.find(o => o.label === '图标'); w.onClick(); });
  await sleep(250);
  const i1 = await p.evaluate(() => Waypoints.all(game)[0].icon);
  await p.evaluate(() => { const s = game.ui.screen; const w = s.widgets.find(o => o.label === '图标'); w.onClick(); });
  await sleep(250);
  const i2 = await p.evaluate(() => Waypoints.all(game)[0].icon);
  console.log('ICON-CYCLE', JSON.stringify({ i1: i1 || '(undefined->dot)', i2 }));
  await p.screenshot({ path: SHOT + '27g-list-2.png' });
  await p.keyboard.press('Escape'); await sleep(700);
  console.log('BACK', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, icon0: Waypoints.all(game)[0].icon, drawn0: game.ui.screen && game.ui.screen._wpsDrawn.find(k => k.wp === Waypoints.all(game)[0]) ? 1 : 0 }))));
  // 关闭地图看小地图上的图标
  await p.keyboard.press('Escape'); await sleep(600);
  await p.evaluate(() => { if (game.ui.screen) game.ui.screen = null; game.paused = false; });
  await p.evaluate(() => { game.settings.minimap = true; game.saveSettings(); });
  await sleep(800);
  await p.screenshot({ path: SHOT + '27g-hud-minimap.png' });
  console.log('CLOSED', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen ? game.ui.screen.constructor.name : null, state: game.state }))));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
