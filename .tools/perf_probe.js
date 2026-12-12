const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 800, height: 480 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  await ctx.route(/\/js\/min\/pages-part(\d)-[0-9a-z]+\.js/, async (r) => {
    const m = r.request().url().match(/pages-part(\d)-/);
    const resp = await ctx.request.get('http://127.0.0.1:8123/js/pages-part' + m[1] + '.js');
    r.fulfill({ status: 200, contentType: 'application/javascript', body: await resp.body() });
  });
  const p = await ctx.newPage();
  p.on('console', (m) => { const t = m.text(); if (/worldgen|区块线程|worker/i.test(t)) console.log('LOG', t.slice(0, 160)); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('perf2', 'seed', 'survival', false, { worldType: 'normal' }));
  for (let i = 0; i < 8; i++) {
    await sleep(2500);
    const s = await p.evaluate(() => {
      const g = window.game, w = g.world || {}, pool = g.genPool;
      return {
        state: g.state, chunks: w.chunks ? w.chunks.size : 0, proto: w.proto ? w.proto.size : 0,
        genQ: g.genQueueLen || 0, finalQ: g.finalQ ? g.finalQ.length : 0,
        okN: pool ? pool.okN : -1, inflight: pool ? pool.inflight() : -1, workers: pool ? pool.workers.length : -1,
        pending: g.genPending ? g.genPending.size : -1, fps: g.fps, cw: !!(g.chunkWorker && g.chunkWorker.ready), useCW: w.useCW,
        work: g.workBudget || null,
      };
    });
    console.log(i, JSON.stringify(s));
  }
  await b.close();
})();
