const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('op4', 'seed', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 30, null, { timeout: 120000 });
  await sleep(2000);
  const loc = await p.evaluate(async () => {
    window.game.lastLocate = null;
    window.cmdExec(window.game, '/locate structure pillager_outpost');
    for (let i = 0; i < 60 && !window.game.lastLocate; i++) await new Promise((r) => setTimeout(r, 500));
    return window.game.lastLocate;
  });
  console.log('LOC', JSON.stringify(loc));
  await p.evaluate((l) => { window.game.player.pos = [l.x + 0.5, l.y + 20, l.z + 0.5]; }, loc);
  await sleep(12000);
  const r = await p.evaluate((l) => {
    const g = window.game, w = g.world;
    const refs = [...(w.structRefs || new Map()).entries()].map(([k, v]) => [k, v.box]).slice(0, 10);
    const near = refs.filter((x) => /pillager/.test(x[0]));
    const samples = [];
    for (let dy = -14; dy <= 24; dy += 4) {
      let line = '';
      for (let dx = -24; dx <= 24; dx += 8) {
        const id = w.getBlock(l.x + dx, l.y + dy, l.z);
        line += (BLOCKS[id] ? BLOCKS[id].key.slice(0, 6) : 'air') + ' ';
      }
      samples.push(dy + ': ' + line);
    }
    const mobs = g.entities.filter((e) => e.pos && Math.abs(e.pos[0] - l.x) < 60 && Math.abs(e.pos[2] - l.z) < 60).map((e) => e.type);
    const cnt = {};
    for (const m of mobs) cnt[m] = (cnt[m] || 0) + 1;
    return { refs: refs.slice(0, 6), near, samples, cnt, chunks: w.chunks.size, player: g.player.pos.map(Math.round) };
  }, loc);
  console.log('DIAG', JSON.stringify(r, null, 1).slice(0, 2500));
  await b.close();
})();
