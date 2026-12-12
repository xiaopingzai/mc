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
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('opdbg', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 20, null, { timeout: 120000 });
  await sleep(1500);
  await p.evaluate(() => {
    const w = window.game.world;
    for (let gx = -3; gx <= 6; gx++) for (let gz = -3; gz <= 6; gz++) w.ensureFlatStructures(gx * 16 + 9, gz * 16 + 9);
    const c = [...(w.flatStructCache || new Map())].find(([k, e]) => /^pillager_outpost:/.test(k) && e.v && !e.v.skipped);
    if (c) { const v = c[1].v; window.game.player.pos = [(v.box[0] + v.box[2]) / 2 + 0.5, 12, (v.box[1] + v.box[3]) / 2 + 0.5]; }
  });
  await sleep(12000);
  const r = await p.evaluate(() => {
    const g = window.game, w = g.world, minY = w.minY || 0;
    const out = { full: [], fixTry: null, err: null, chests: [] };
    for (const [k, e] of (w.flatStructCache || new Map())) if (/^pillager_outpost:/.test(k) && e.v) out.full.push([k, !!e.v.skipped, e.v.box, e.v.topY]);
    const c = [...(w.flatStructCache || new Map())].find(([k, e]) => /^pillager_outpost:/.test(k) && e.v && !e.v.skipped);
    const v = c && c[1].v;
    if (v) {
      const q = [v.box[0], v.topY + minY, v.box[1], v.box[2], v.topY + minY + 40, v.box[3]];
      const mx = (q[0] + q[3]) >> 1, mz = (q[2] + q[5]) >> 1;
      // 手动按 fix 逻辑扫描：能放几个位置
      let spots = [];
      for (let dx = -22; dx <= 22; dx += 3) for (let dz = -22; dz <= 22; dz += 3) {
        if (Math.abs(dx) < 7 && Math.abs(dz) < 7) continue;
        const x = mx + dx, z = mz + dz;
        for (let iy = q[4] - minY; iy >= q[1] - minY; iy--) {
          const id = w.getBlock(x, iy, z);
          if (!id) continue;
          const at = w.getBlock(x, iy + 1, z), up = w.getBlock(x, iy + 2, z);
          if (BLOCKS[id] && BLOCKS[id].solid && !at && !up) spots.push([x, iy + 1, z]);
          break;
        }
      }
      out.spotCount = spots.length; out.spots = spots.slice(0, 5);
      out.q = q; out.mx = mx; out.mz = mz;
      out.bidChest = typeof BID !== 'undefined' ? BID.chest : 'noBID';
      const before = [...g.blockEntities.values()].filter((b) => b.loot === 'chests/pillager_outpost').length;
      try { g.outpostGuard(null); } catch (e) { out.err = String(e && e.stack || e).slice(0, 300); }
      const after = [...g.blockEntities.values()].filter((b) => b.loot === 'chests/pillager_outpost').length;
      out.before = before; out.after = after;
    }
    for (const [k, be] of g.blockEntities) if (be.loot === 'chests/pillager_outpost') out.chests.push(k);
    return out;
  });
  console.log('DBG', JSON.stringify({ spotCount: r.spotCount, spots: r.spots, q: r.q, mx: r.mx, mz: r.mz, bid: r.bidChest, before: r.before, after: r.after, err: r.err, chests: r.chests }));
  await b.close();
})();
