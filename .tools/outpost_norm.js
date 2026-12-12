const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGE ' + String(e).slice(0, 200)));
  p.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/ERR_FAILED|ERR_ABORTED/.test(t)) errs.push('C ' + t.slice(0, 200)); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('op3', 'seed', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 30, null, { timeout: 120000 });
  await sleep(3000);
  const loc = await p.evaluate(async () => {
    window.game.lastLocate = null;
    window.cmdExec(window.game, '/locate structure pillager_outpost');
    for (let i = 0; i < 60 && !window.game.lastLocate; i++) await new Promise((r) => setTimeout(r, 500));
    return window.game.lastLocate;
  });
  console.log('LOCATE', JSON.stringify(loc));
  if (loc) {
    await p.evaluate((l) => { window.game.player.pos = [l.x + 0.5, l.y + 40, l.z + 0.5]; }, loc);
    await sleep(1000);
    for (let i = 0; i < 30; i++) {
      const n = await p.evaluate((l) => {
        const g = window.game, w = g.world;
        let n = 0;
        for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) if (w.chunks.has((Math.floor(l.x / 16) + dx) + ',' + (Math.floor(l.z / 16) + dz))) n++;
        return n;
      }, loc);
      if (n >= 36) break;
      await sleep(1000);
    }
    const r = await p.evaluate((l) => {
      const g = window.game, w = g.world;
      const near = (e) => Math.abs(e.pos[0] - l.x) < 70 && Math.abs(e.pos[2] - l.z) < 70;
      const mobs = g.entities.filter((e) => e.pos && near(e)).map((e) => [e.type || e.kind || '?', Math.round(e.pos[0]), Math.round(e.pos[1]), Math.round(e.pos[2])]);
      const pil = mobs.filter((m) => m[0] === 'pillager');
      const chests = [];
      for (const [k, be] of g.blockEntities) if (be.type === 'chest' && be.loot) {
        const q = k.split(',').map(Number);
        if (Math.abs(q[0] - l.x) < 70 && Math.abs(q[2] - l.z) < 70) chests.push([k, be.loot]);
      }
      const chestBlocks = [];
      for (const c of chests) { const q = c[0].split(',').map(Number); const id = w.getBlock(q[0], q[1], q[2]); chestBlocks.push([c[0], id, BLOCKS[id] && BLOCKS[id].key]); }
      let sampled = null;
      if (chests.length) {
        const q = chests[0][0].split(',').map(Number), be = g.blockEntities.get(chests[0][0]);
        if (be.loot) g.fillLoot(be, q[0], q[1], q[2]);
        sampled = (be.slots || []).filter(Boolean).slice(0, 6).map((s) => [s.item || s.key || s.id, s.count]);
      }
      return { mobs: mobs.slice(0, 30), pillagers: pil.length, chests: chests.length, chestBlocks: chestBlocks.slice(0, 6), sampled, seed: w.seed };
    }, loc);
    console.log('RESULT', JSON.stringify(r));
  }
  await p.evaluate((l) => { if (l) window.game.player.pos = [l.x + 0.5, l.y + 26, l.z + 0.5]; }, loc || { x: 0, y: 80, z: 0 });
  await sleep(2500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_norm_fix.png' });
  console.log('ERRS', JSON.stringify(errs.slice(0, 6)));
  await b.close();
})();
