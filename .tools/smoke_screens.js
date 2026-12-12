const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  await ctx.route(/\/js\/min\/pages-part(\d)-[0-9a-z]+\.js/, async (r) => {
    const m = r.request().url().match(/pages-part(\d)-/);
    const resp = await ctx.request.get('http://127.0.0.1:8123/js/pages-part' + m[1] + '.js');
    r.fulfill({ status: 200, contentType: 'application/javascript', body: await resp.body() });
  });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('smoke', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks.size > 15, null, { timeout: 120000 });
  await sleep(1500);
  const names = await p.evaluate(() => Object.keys(window).filter((k) => /Screen$/.test(k) && typeof window[k] === 'function'));
  const bad = [];
  for (const n of names) {
    const r = await p.evaluate(async (nm) => {
      const g = window.game; window.__uiError = null;
      let inst;
      try { inst = new window[nm](g, null); } catch (e) { return 'ctor ' + (e && e.message); }
      try { g.ui.open(inst); } catch (e) { return 'open ' + (e && e.message); }
      await new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)));
      const err = window.__uiError;
      try { g.ui.close(); } catch (e) { }
      if (!g.ui.screen && g.state === 'play') { try { g.ui.open(null); } catch (e) { } }
      return err ? 'draw ' + err : null;
    }, n);
    if (r) bad.push({ name: n, err: String(r).slice(0, 160) });
    await sleep(60);
  }
  console.log('TOTAL', names.length, 'BAD', bad.length);
  console.log(JSON.stringify(bad, null, 1));
  await b.close();
})();
