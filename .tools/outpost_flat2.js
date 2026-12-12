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
  await p.evaluate(() => window.game.createWorld('opf2', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks && window.game.world.chunks.size > 20, null, { timeout: 120000 });
  await sleep(1500);
  const cands = await p.evaluate(() => {
    const g = window.game, w = g.world, out = [];
    for (let gx = -3; gx <= 6; gx++) for (let gz = -3; gz <= 6; gz++) {
      const ax = gx * 16 + 9, az = gz * 16 + 9;
      w.ensureFlatStructures(ax, az);
    }
    for (const [k, e] of (w.flatStructCache || new Map())) {
      if (!/^pillager_outpost:/.test(k) || !e.v) continue;
      out.push({ k, skipped: !!e.v.skipped, box: e.v.box, topY: e.v.topY });
    }
    return out;
  });
  console.log('CANDS', JSON.stringify(cands).slice(0, 900));
  const ok = (cands || []).find((c) => !c.skipped);
  if (!ok) { console.log('NO OUTPOST'); await b.close(); return; }
  const cx = (ok.box[0] + ok.box[2]) / 2, cz = (ok.box[1] + ok.box[3]) / 2;
  console.log('TP', cx, cz, 'topY', ok.topY);
  await p.evaluate((c) => { window.game.player.pos = [c[0] + 0.5, (c[2] + 2) - 58, c[1] + 0.5]; }, [cx, cz, ok.topY]);
  for (let i = 0; i < 6; i++) { await sleep(4000); const n = await p.evaluate(() => window.game.world.chunks.size); console.log('CH', n); if (n > 140) break; }
  const r = await p.evaluate((c) => {
    const g = window.game, w = g.world, out = {};
    out.ents = g.entities.filter((e) => e.pos && Math.abs(e.pos[0] - c[0]) < 55 && Math.abs(e.pos[2] - c[1]) < 55).map((e) => [e.type, Math.round(e.pos[0]), Math.round(e.pos[1]), Math.round(e.pos[2])]);
    const by = {}; for (const e of out.ents) by[e[0]] = (by[e[0]] || 0) + 1; out.byType = by;
    const chests = [...g.blockEntities.entries()].filter(([k, v]) => v.type === 'chest' && v.loot && /pillager/.test(v.loot));
    out.chestCount = chests.length; out.chests = chests.slice(0, 4).map(([k, v]) => [k, v.loot]);
    out.chestBlocks = chests.slice(0, 4).map(([k]) => { const q = k.split(',').map(Number); const id = w.getBlock(q[0], q[1], q[2]); return [k, BLOCKS[id] && BLOCKS[id].key]; });
    if (chests.length) { const [k, v] = chests[0]; const q = k.split(',').map(Number); if (v.loot) g.fillLoot(v, q[0], q[1], q[2]); out.lootSample = (v.slots || []).filter(Boolean).slice(0, 5).map((s) => [s.key || s.item, s.count]); }
    return out;
  }, [cx, cz]);
  console.log('FLAT2', JSON.stringify(r).slice(0, 1600));
  await p.evaluate((c) => { window.game.player.pos = [c[0] + 0.5, c[2] + 12, c[1] + 0.5]; }, [cx, cz, ok.topY]);
  await sleep(2500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/outpost_flat_fix.png' });
  console.log('ERRS', JSON.stringify(errs.slice(0, 4)));
  await b.close();
})();
