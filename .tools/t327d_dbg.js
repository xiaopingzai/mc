const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
  await p.goto('http://127.0.0.1:8123/index.html?i=20261227d', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600);
  await p.evaluate(() => { game.paused = false; if (game.ui.screen) game.ui.screen = null; game.settings.pauseOnLostFocus = false; const pcx = Math.floor(game.player.pos[0] / 16), pcz = Math.floor(game.player.pos[2] / 16); for (let a = -3; a <= 3; a++) for (let bb = -3; bb <= 3; bb++) { try { game.loadChunk(pcx + a, pcz + bb); } catch (e) { } } game.ui.open(new WorldMapScreen(game, null)); });
  await sleep(1500);
  // instrument
  await p.evaluate(() => { const s = game.ui.screen; const om = s.mouseDown.bind(s); s.mouseDown = function (ui, mx, my, button, shift) { console.log('MD', mx, my, button, 'menu?', !!this.menu, JSON.stringify(this.menuRects)); window.__log.push(['MD', Math.round(mx), Math.round(my), button, !!this.menu, (this.menuRects||[]).map(r => r.id).join(',')]); return om(ui, mx, my, button, shift); }; window.__log = []; });
  p.on('console', (m) => { if (m.text().startsWith('MD')) console.log('PAGE', m.text()); });
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  let pos = await guiToPage(230, 110);
  await p.mouse.click(pos[0], pos[1], { button: 'right' }); await sleep(400);
  console.log('after right', JSON.stringify(await p.evaluate(() => ({ menu: game.ui.screen.menu, rects: game.ui.screen.menuRects }))));
  const r = await p.evaluate(() => { const r = game.ui.screen.menuRects[0]; return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; });
  pos = await guiToPage(r.x, r.y);
  console.log('click at', r, pos);
  await p.mouse.click(pos[0], pos[1]); await sleep(400);
  console.log('after left', JSON.stringify(await p.evaluate(() => ({ wps: (Waypoints.all(game) || []).length, toast: game.ui.screen.toast, menu: !!game.ui.screen.menu, log: window.__log, cw: game.ui.canvas.clientWidth, cvw: game.ui.canvas.width }))));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
