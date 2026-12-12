const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('opflat', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 20, null, { timeout: 120000 });
  await sleep(1500);
  const r0 = await p.evaluate(() => {
    const g = window.game, w = g.world;
    return { minY: w.minY, topY: w.flatTopY && w.flatTopY(), chunks: w.chunks.size, villages: (w.flatVillages || []).length, far: !!w.farFlat, structRefs: [...(w.structRefs || new Map()).keys()].slice(0, 6) };
  });
  console.log('BASE', JSON.stringify(r0));
  // 超平坦前哨站网格 chunk (9,9) → 世界 144..191
  await p.evaluate(() => { window.game.player.pos = [168.5, -55, 168.5]; });
  for (let i = 0; i < 5; i++) { await sleep(5000); const n = await p.evaluate(() => window.game.world.chunks.size); console.log('CH', n); }
  const r = await p.evaluate(() => {
    const g = window.game, w = g.world;
    const near = (e) => e.pos && Math.abs(e.pos[0] - 168) < 60 && Math.abs(e.pos[2] - 168) < 60;
    const mobs = g.entities.filter(near).map((e) => [e.type, Math.round(e.pos[0]), Math.round(e.pos[1]), Math.round(e.pos[2])]);
    const c = {}; for (const m of mobs) c[m[0]] = (c[m[0]] || 0) + 1;
    const chests = [...g.blockEntities.entries()].filter(([k, v]) => v.type === 'chest' && v.loot).map(([k, v]) => [k, v.loot]);
    let planks = 0;
    for (let x = 120; x < 216; x += 1) for (let z = 120; z < 216; z += 1) { const id = w.getBlock(x, w.flatTopY() + 1, z); if (id && BLOCKS[id] && /plank|log|fence/.test(BLOCKS[id].key)) planks++; }
    return { mobs: c, sample: mobs.slice(0, 12), chests: chests.length, chestSample: chests.slice(0, 4), planks, refs: [...(w.structRefs || new Map()).keys()].filter((k) => /pillager/.test(k)) };
  });
  console.log('FLAT', JSON.stringify(r).slice(0, 1500));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_flat_fix.png' });
  console.log('ERRS', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})();
