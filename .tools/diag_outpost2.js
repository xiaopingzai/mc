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
  await p.evaluate(() => window.game.createWorld('op5', 'seed', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 30, null, { timeout: 120000 });
  await sleep(2000);
  const loc = await p.evaluate(async () => {
    window.game.lastLocate = null;
    window.cmdExec(window.game, '/locate structure pillager_outpost');
    for (let i = 0; i < 60 && !window.game.lastLocate; i++) await new Promise((r) => setTimeout(r, 500));
    window.game.player.pos = [window.game.lastLocate.x + 0.5, window.game.lastLocate.y + 16, window.game.lastLocate.z + 0.5];
    return window.game.lastLocate;
  });
  console.log('LOC', JSON.stringify(loc));
  for (let i = 0; i < 6; i++) {
    await sleep(6000);
    const s = await p.evaluate(() => ({ n: window.game.world.chunks.size, y: Math.round(window.game.player.pos[1]), keys: [...window.game.world.chunks.keys()].slice(0, 4) }));
    console.log('CHUNKS', JSON.stringify(s));
    if (s.n > 80) break;
  }
  const r = await p.evaluate(() => {
    const g = window.game, w = g.world;
    const refs = [...(w.structRefs || new Map()).entries()].filter(([k]) => /pillager/.test(k)).map(([k, v]) => [k, v.box]);
    const box = refs.length ? refs[0][1] : null;
    let cnt = 0, kinds = {}, total = 0;
    if (box) for (let x = box[0]; x <= box[3]; x += 2) for (let z = box[2]; z <= box[5]; z += 2) for (let y = box[1]; y <= box[4]; y += 2) {
      total++; const id = w.getBlock(x, y, z); if (id) { cnt++; const k = BLOCKS[id] ? BLOCKS[id].key : '#' + id; kinds[k] = (kinds[k] || 0) + 1; }
    }
    const mobs = g.entities.filter((e) => e.pos && box && e.pos[0] > box[0] - 10 && e.pos[0] < box[3] + 10 && e.pos[2] > box[2] - 10 && e.pos[2] < box[5] + 10).map((e) => e.type);
    const c2 = {}; for (const m of mobs) c2[m] = (c2[m] || 0) + 1;
    const chests = [...g.blockEntities.entries()].filter(([k, v]) => v.type === 'chest' && v.loot);
    return { box, solid: cnt, total, kinds, mobs: c2, chests: chests.length, chestSample: chests.slice(0, 3).map(([k, v]) => [k, v.loot]), player: g.player.pos.map(Math.round) };
  });
  console.log('BOX', JSON.stringify(r).slice(0, 1800));
  console.log('ERRS', JSON.stringify(errs.slice(0, 4)));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_norm_fix.png' });
  await b.close();
})();
