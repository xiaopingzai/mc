const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 400 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('perf3', 'seed', 'survival', false, { worldType: 'normal' }));
  await sleep(12000);
  const r = await p.evaluate(() => {
    const g = window.game, w = g.world, proto = w.proto || new Map();
    const stages = { 1: 0, 2: 0, other: 0 };
    for (const ch of proto.values()) stages[ch.stage] = (stages[ch.stage] || 0) + 1;
    const list = [...proto.values()].filter((c) => c.stage === 1).slice(0, 3);
    const out = [];
    for (const ch of list) {
      const t = performance.now();
      let err = null;
      try { g.decorateChunk(ch); } catch (e) { err = String(e && e.message); }
      out.push({ cx: ch.cx, cz: ch.cz, ms: +(performance.now() - t).toFixed(1), stage: ch.stage, err });
    }
    const l2 = [...proto.values()].filter((c) => c.stage === 2).slice(0, 3), out2 = [];
    for (const ch of l2) {
      const t = performance.now(); let err = null;
      try { g.finaliseChunk(ch); } catch (e) { err = String(e && e.message); }
      out2.push({ cx: ch.cx, cz: ch.cz, ms: +(performance.now() - t).toFixed(1), err });
    }
    return { stages, decorate: out, finalise: out2, chunks: w.chunks.size, errs: (window.Telemetry && [...Telemetry.errors].slice(-5)) || [] };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
