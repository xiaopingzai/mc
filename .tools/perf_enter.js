const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function once(b, seed, name) {
  const ctx = await b.newContext({ viewport: { width: 1024, height: 600 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  await ctx.route(/\/js\/min\/pages-part(\d)-[0-9a-z]+\.js/, async (r) => {
    const m = r.request().url().match(/pages-part(\d)-/);
    const resp = await ctx.request.get('http://127.0.0.1:8123/js/pages-part' + m[1] + '.js');
    r.fulfill({ status: 200, contentType: 'application/javascript', body: await resp.body() });
  });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  const t0 = Date.now();
  await p.evaluate(([n, s]) => window.game.createWorld(n, s, 'survival', false, { worldType: 'normal' }), [name, seed]);
  try {
    await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 90000 });
    const ms = Date.now() - t0;
    const info = await p.evaluate(() => ({ chunks: window.game.world.chunks.size, fps: window.game.fps, q: window.game.genQueueLen }));
    await ctx.close();
    return { ok: true, ms, ...info };
  } catch (e) {
    const info = await p.evaluate(() => ({ chunks: window.game.world.chunks.size, fps: window.game.fps, prog: window.game.loadProgress }));
    await ctx.close();
    return { ok: false, ms: Date.now() - t0, ...info };
  }
}
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  for (const [s, n] of [['seed', 'lt1'], ['s1', 'lt2']]) console.log(JSON.stringify(await once(b, s, n)));
  await b.close();
})();
