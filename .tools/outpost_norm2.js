const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', async (r) => {
    const u = r.request().url();
    if (!u.startsWith('http://127.0.0.1:8123')) return r.abort();
    const m = u.match(/\/js\/min\/pages-part(\d)-20261211c\.js/);
    if (m) { const res = await r.fetch({ url: 'http://127.0.0.1:8123/js/pages-part' + m[1] + '.js' }); return r.fulfill({ response: res }); }
    r.continue();
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e).slice(0, 160)));
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('opn2', 'seed', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 30, null, { timeout: 120000 });
  await sleep(1500);
  const loc = await p.evaluate(async () => {
    window.game.lastLocate = null;
    window.cmdExec(window.game, '/locate structure pillager_outpost');
    for (let i = 0; i < 60 && !window.game.lastLocate; i++) await new Promise((r) => setTimeout(r, 500));
    const l = window.game.lastLocate;
    window.game.player.pos = [l.x + 0.5, 300, l.z + 0.5];
    return l;
  });
  console.log('LOC', JSON.stringify(loc));
  await sleep(8000);
  await p.evaluate((l) => { const minY = window.game.world.minY || 0; window.game.player.pos = [l.x + 0.5, l.y - minY + 14, l.z + 0.5]; }, loc);
  for (let i = 0; i < 14; i++) {
    await sleep(5000);
    const st = await p.evaluate(() => ({ n: window.game.world.chunks.size, y: window.game.player.pos[1] }));
    console.log('CH', st.n, 'Y', Math.round(st.y));
    if (st.y < 5) await p.evaluate((l) => { const minY = window.game.world.minY || 0; window.game.player.pos = [l.x + 0.5, l.y - minY + 10, l.z + 0.5]; }, loc);
    if (st.n > 200) break;
  }
  const r = await p.evaluate((l) => {
    const g = window.game, w = g.world, minY = w.minY || 0;
    const near = (e) => e.pos && Math.abs(e.pos[0] - l.x) < 60 && Math.abs(e.pos[2] - l.z) < 60;
    const ents = g.entities.filter(near).map((e) => [e.type, Math.round(e.pos[0]), Math.round(e.pos[1]), Math.round(e.pos[2])]);
    const by = {}; for (const e of ents) by[e[0]] = (by[e[0]] || 0) + 1;
    const chests = [...g.blockEntities.entries()].filter(([k, v]) => v.type === 'chest').map(([k, v]) => [k, v.loot || null]);
    const nearChest = chests.filter(([k]) => { const q = k.split(',').map(Number); return Math.abs(q[0] - l.x) < 60 && Math.abs(q[2] - l.z) < 60; });
    const blocks = nearChest.slice(0, 3).map(([k]) => { const q = k.split(',').map(Number); const id = w.getBlock(q[0], q[1], q[2]); return [k, BLOCKS[id] && BLOCKS[id].key]; });
    let sampled = null;
    const first = nearChest.find(([k, v]) => v);
    if (first) { const q = first[0].split(',').map(Number), be = g.blockEntities.get(first[0]); g.fillLoot(be, q[0], q[1], q[2]); sampled = (be.slots || []).filter(Boolean).slice(0, 6).map((s) => [s.id || s.key, s.count]); }
    // 结构方块确认：塔楼中心内部层应是木板
    let planks = 0;
    for (let dx = -20; dx <= 20; dx += 2) for (let dz = -20; dz <= 20; dz += 2) for (let dy = 0; dy < 30; dy += 2) {
      const id = w.getBlock(l.x + dx, l.y - minY + dy, l.z + dz);
      if (id && BLOCKS[id] && /dark_oak_planks|birch_planks|cobblestone|dark_oak_log/.test(BLOCKS[id].key)) planks++;
    }
    let chunkInfo = null;
    const ch0 = w.getChunk((l.x >> 4), (l.z >> 4));
    if (ch0) { let n = 0; for (let iy = 130; iy < 178; iy++) for (let i = 0; i < 256; i++) if (ch0.blocks && ch0.blocks[(iy << 8) | i]) n++; chunkInfo = { solid: n, hasBlocks: !!ch0.blocks, ly: l.y - minY }; }
    return { by, ents: ents.slice(0, 10), chestTotal: chests.length, nearChest: nearChest.slice(0, 5), blocks, sampled, planks, chunkInfo, player: g.player.pos.map(Math.round) };
  }, loc);
  console.log('NORM', JSON.stringify(r).slice(0, 1700));
  await p.evaluate((l) => { const minY = window.game.world.minY || 0; window.game.player.pos = [l.x + 0.5, l.y - minY + 20, l.z + 0.5]; }, loc);
  await sleep(2500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_norm_fix.png' });
  console.log('ERRS', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})();
