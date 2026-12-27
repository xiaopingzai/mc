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
  const out = await p.evaluate(() => {
    const g = game, res = {};
    res.paused0 = g.paused; res.state = g.state;
    try { res.worldMeta = Object.keys(g.worldMeta || {}); } catch (e) { res.worldMetaErr = String(e); }
    try { g.paused = false; if (g.ui.screen) g.ui.screen = null; g.settings.pauseOnLostFocus = false; const pcx = Math.floor(g.player.pos[0] / 16), pcz = Math.floor(g.player.pos[2] / 16); for (let a = -3; a <= 3; a++) for (let bb = -3; bb <= 3; bb++) g.loadChunk(pcx + a, pcz + bb); } catch (e) { res.loadErr = String(e); }
    res.WaypointsType = typeof Waypoints;
    res.wpAll = typeof Waypoints.all;
    const s = new WorldMapScreen(g, null);
    g.ui.open(s);
    try { res.surface = s.surfaceWorldY(17, -10); } catch (e) { res.surfErr = String(e.stack).slice(0, 300); }
    try { res.wpBefore = (Waypoints.all(g) || []).length; s.createWaypoint(17, -10, false); res.wpAfter = (Waypoints.all(g) || []).length; res.toast = s.toast; res.wpLast = (Waypoints.all(g) || []).slice(-1)[0]; } catch (e) { res.createErr = String(e.stack).slice(0, 400); }
    try { res.wpAll2 = JSON.stringify(Waypoints.all(g)); } catch (e) { res.waErr = String(e); }
    return res;
  });
  console.log(JSON.stringify(out, null, 1));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
