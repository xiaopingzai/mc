const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('snapd', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 20, null, { timeout: 120000 });
  await sleep(1500);
  const info = await p.evaluate(() => {
    const g = window.game, w = g.world;
    for (let gx = -2; gx <= 5; gx++) for (let gz = -2; gz <= 5; gz++) w.ensureFlatStructures(gx * 16 + 9, gz * 16 + 9);
    const c = [...(w.flatStructCache || new Map())].find(([k, e]) => /^pillager_outpost:/.test(k) && e.v && !e.v.skipped);
    if (!c) return null;
    const v = c[1].v, mx = (v.box[0] + v.box[2]) / 2, mz = (v.box[1] + v.box[3]) / 2;
    g.player.pos = [mx - 4.5, 6, mz - 4.5];
    g.player.yaw = -Math.PI / 4; g.player.pitch = 0.02;
    return { mx, mz, box: v.box };
  });
  console.log('INFO', JSON.stringify(info));
  await sleep(9000);
  await p.evaluate(() => { const g = window.game; g.player.yaw = -Math.PI / 4; g.player.pitch = 0.02; });
  await sleep(2500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_d_inside.png' });
  await b.close();
})();
