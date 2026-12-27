const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('[pageerror]', String(e.message).slice(0, 300)));
  await p.goto('http://127.0.0.1:8123/index.html?i=20261227f', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(500);
  await p.evaluate(() => { const g = game; if (g.ui.screen) g.ui.screen = null; g.paused = false; g.settings.pauseOnLostFocus = false; });
  await p.evaluate(() => { const g = game, P = g.player, A = Waypoints.all(g); for (let i = 0; i < 9; i++) A.push({ name: '路标' + (i + 1), pos: [Math.floor(P.pos[0]) + i, Math.floor(P.pos[1]), Math.floor(P.pos[2])], dim: 'overworld', color: WP_COLORS[i % 6] }); });
  await p.evaluate(() => { const g = game; const map = new WorldMapScreen(g, null, {}); g.ui.open(new MapWaypointScreen(g, map)); });
  await sleep(400);
  console.log('S0', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen.constructor.name, page: game.ui.screen.page, colors: Waypoints.all(game).map(w => w.color), w0: game.ui.screen.widgets.slice(0,4).map(w=>[w.label,w.x,w.y,w.w,w.h]) }))));
  // 直接触发 onClick
  await p.evaluate(() => { const s = game.ui.screen; const w = s.widgets.find(o => o.label === '颜色'); w.onClick(); });
  await sleep(200);
  console.log('S1-direct', JSON.stringify(await p.evaluate(() => Waypoints.all(game).map(w => w.color))));
  // 用真实点击（通过 playright）
  const pos = await p.evaluate(() => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; const s = game.ui.screen; const w = s.widgets.find(o => o.label === '颜色'); const gx = w.x + w.w / 2, gy = w.y + w.h / 2; const sy = s; return { gx, gy, k, rl: r.left, rt: r.top, cw: ui.canvas.width, ch: ui.canvas.height, sc: ui.scale, dpr: ui.dpr, sw: sy._sw, sh: sy._sh, w: s.widgets.find(o => o.label === '颜色') }; });
  console.log('POS', JSON.stringify(pos));
  await p.mouse.click(pos.rl + pos.gx * pos.k, pos.rt + pos.gy * pos.k);
  await sleep(300);
  console.log('S2-realclick', JSON.stringify(await p.evaluate(() => Waypoints.all(game).map(w => w.color))));
  await b.close();
})();
