const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.goto('https://mc-xiaopingzai.netlify.app/index.html', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 180000 });
  const ver = await p.evaluate(() => (typeof VERSION !== 'undefined' ? VERSION : null));
  console.log('VER', ver);
  await p.evaluate(() => window.game.createWorld('live_d', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 20, null, { timeout: 180000 });
  await sleep(2000);
  const tp = await p.evaluate(() => {
    const w = window.game.world;
    for (let gx = -2; gx <= 5; gx++) for (let gz = -2; gz <= 5; gz++) w.ensureFlatStructures(gx * 16 + 9, gz * 16 + 9);
    const c = [...(w.flatStructCache || new Map())].find(([k, e]) => /^pillager_outpost:/.test(k) && e.v && !e.v.skipped);
    if (!c) return null;
    const v = c[1].v;
    window.game.player.pos = [(v.box[0] + v.box[2]) / 2 + 0.5, 14, (v.box[1] + v.box[3]) / 2 + 0.5];
    return v.box;
  });
  console.log('BOX', JSON.stringify(tp));
  await sleep(15000);
  const r = await p.evaluate((box) => {
    const g = window.game;
    if (!box) return null;
    const mx = (box[0] + box[2]) / 2, mz = (box[1] + box[3]) / 2;
    const ents = g.entities.filter((e) => e.pos && Math.abs(e.pos[0] - mx) < 55 && Math.abs(e.pos[2] - mz) < 55).map((e) => e.type);
    const by = {}; for (const e of ents) by[e] = (by[e] || 0) + 1;
    const chests = [...g.blockEntities.entries()].filter(([k, v]) => v.type === 'chest' && v.loot === 'chests/pillager_outpost');
    let sample = null;
    if (chests.length) { const [k, be] = chests[0]; const q = k.split(',').map(Number); if (be.loot) g.fillLoot(be, q[0], q[1], q[2]); sample = (be.slots || []).filter(Boolean).slice(0, 5).map((s) => [s.id || s.key, s.count]); }
    return { by, chests: chests.length, sample };
  }, tp);
  console.log('LIVE', JSON.stringify(r));
  await p.evaluate(() => { window.game.ui.close && window.game.ui.close(); });
  await sleep(1200);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_d_live.png' });
  console.log('ERRS', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})();
