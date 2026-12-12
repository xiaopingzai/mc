const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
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
  await p.evaluate(() => { window.__t0 = performance.now(); window.game.createWorld('lt3', 'seed', 'survival', false, { worldType: 'normal' }); });
  for (let i = 0; i < 20; i++) {
    await sleep(2000);
    const s = await p.evaluate(() => {
      const g = window.game, w = g.world || {}, proto = w.proto || new Map(), p = g.player;
      const st = { 0: 0, 1: 0, 2: 0 };
      for (const ch of proto.values()) st[ch.stage] = (st[ch.stage] || 0) + 1;
      let dirty = 0, fin = 0, have = 0;
      const pcx = Math.floor(p.pos[0]) >> 4, pcz = Math.floor(p.pos[2]) >> 4;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const ch = w.getChunk && w.getChunk(pcx + dx, pcz + dz);
        if (ch) { have++; if (ch.dirty) dirty++; if (ch.final) fin++; }
      }
      return {
        t: +((performance.now() - window.__t0) / 1000).toFixed(1), state: g.state, proto: st, chunks: w.chunks.size,
        fps: g.fps, ready3: have, dirty3: dirty, final3: fin, prog: +(g.loadProgress || 0).toFixed(2), work: g.workCost,
      };
    });
    console.log(i, JSON.stringify(s));
    if (s.state === 'play') break;
  }
  await b.close();
})();
