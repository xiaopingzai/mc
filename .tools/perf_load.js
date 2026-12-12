const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  const t0 = Date.now();
  await p.evaluate(() => window.game.createWorld('perf1', 'seed', 'survival', false, { worldType: 'normal' }));
  const marks = [];
  for (let i = 0; i < 24; i++) {
    await sleep(1000);
    const s = await p.evaluate(() => {
      const g = window.game;
      return {
        t: +((performance.now() / 1000).toFixed(1)),
        st: g.state,
        chunks: g.world ? g.world.chunks.size : 0,
        q: g.genQueueLen || 0,
        mesh: g.meshPending || 0,
        fps: g.fps,
        ents: g.entities ? g.entities.length : 0,
      };
    });
    marks.push(s);
  }
  console.log(JSON.stringify(marks));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/perf_baseline.png' });
  await b.close();
})();
