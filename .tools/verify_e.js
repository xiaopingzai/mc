const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('https://mc-xiaopingzai-backend.netlify.app')) r.continue();
    else r.abort();
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  const ver = await p.evaluate(() => window.VERSION || (window.__scriptLoader && window.__scriptLoader.version));
  const t0 = Date.now();
  await p.evaluate(() => window.game.createWorld('e1', 'seed', 'survival', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 120000 });
  const ms = Date.now() - t0;
  await sleep(1500);
  const st = await p.evaluate(() => ({ chunks: window.game.world.chunks.size, fps: window.game.fps }));
  const dev = await p.evaluate(async () => {
    const g = window.game;
    try { Object.defineProperty(Account.data, 'name', { value: 'xpz', configurable: true }); Account.token = 'x'; } catch (e) { }
    g.ui.open(new DeveloperScreen(g, null));
    await new Promise((r) => setTimeout(r, 500));
    const n = g.ui.screen.options().length;
    // 试两个新按钮：传送到地面、天气
    let err = null;
    try { g.ui.screen.options().find((o) => o.label && String(o.label).indexOf('天气') === 0).onClick(); } catch (e) { err = String(e.message); }
    await new Promise((r) => setTimeout(r, 200));
    return { n, err: err || window.__uiError || null, weather: g.rainTarget };
  });
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/e_dev_menu.png' });
  const fb = await p.evaluate(async () => {
    const g = window.game;
    g.ui.open(new FeedbackScreen(g, null, null));
    await new Promise((r) => setTimeout(r, 300));
    const sc = g.ui.screen; sc.text = 'e 版自动验收 ' + Date.now();
    await sc.submit();
    return sc.note;
  });
  console.log(JSON.stringify({ ver, ms, ...st, dev, fb, errs: errs.slice(0, 4) }));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/e_ingame.png' });
  await b.close();
})();
