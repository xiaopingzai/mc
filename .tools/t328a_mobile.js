const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) return r.continue(); return r.abort(); });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(String(e.message).slice(0, 200)));
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  await p.evaluate(() => { try { game.settings.legalV = LEGAL.v; game.settings.playerKind = 'vet'; game.saveSettings(); } catch (e) {} game.ui.open(new AccountAuthScreen(game, null)); });
  await sleep(700);
  await p.screenshot({ path: '/tmp/cloud328/02-mobile-auth.png' });
  const info = await p.evaluate(() => {
    const s = game.ui.screen, u = game.ui;
    const labels = (s.widgets || []).map((w) => typeof w.label === 'function' ? w.label() : w.label);
    const out = (s.widgets || []).filter((w) => w.y + w.h > u.h || w.x < 0 || w.x + w.w > u.w).length;
    const cloudW = (s.widgets || []).find((w) => (typeof w.label === 'function' ? w.label() : w.label) === '云端服务器');
    return { labels, out, tipCloud: cloudW && cloudW.tip, w: u.w, h: u.h };
  });
  console.log(JSON.stringify(info));
  console.log('ERRS', JSON.stringify(errs));
  if (info.out || errs.length) throw new Error('mobile auth layout problem');
  await b.close();
  console.log('MOBILE AUTH OK');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
