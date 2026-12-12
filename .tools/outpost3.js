const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  const info = await p.evaluate(() => ({
    hasGame: !!window.game, keys: Object.keys(window.game).slice(0, 40),
    playerKeys: window.game.player ? Object.keys(window.game.player) : null,
    pos: window.game.player && window.game.player.pos,
    cmdExec: typeof window.cmdExec, cw: typeof window.game.createWorld,
  }));
  console.log('INFO', JSON.stringify(info));
  console.log('ERRS', JSON.stringify(errs.slice(0, 5)));
  await b.close();
})();
