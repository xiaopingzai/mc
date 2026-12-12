const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const t0 = Date.now();
  await p.goto('https://mc-xiaopingzai.netlify.app/index.html?i=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 120000 });
  const boot = Date.now() - t0;
  const ver = await p.evaluate(() => window.VERSION || (window.__scriptLoader && window.__scriptLoader.version));
  const t1 = Date.now();
  await p.evaluate(() => window.game.createWorld('live e', 'seed', 'survival', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 150000 });
  const enter = Date.now() - t1;
  await sleep(2500);
  const st = await p.evaluate(() => ({ chunks: window.game.world.chunks.size, fps: window.game.fps }));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/e_live_ingame.png' });
  const dev = await p.evaluate(async () => {
    const g = window.game;
    try { Object.defineProperty(Account.data, 'name', { value: 'xpz', configurable: true }); Account.token = 'x'; } catch (e) { }
    g.ui.open(new DeveloperScreen(g, null));
    await new Promise((r) => setTimeout(r, 600));
    const opts = g.ui.screen.options().filter((o) => o.onClick);
    const labels = opts.map((o) => typeof o.label === 'function' ? o.label() : o.label);
    return { n: opts.length, labels: labels.slice(0, 40), err: window.__uiError || null };
  });
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/e_live_dev.png' });
  const fb = await p.evaluate(async () => {
    const g = window.game;
    g.ui.open(new FeedbackScreen(g, null, null));
    await new Promise((r) => setTimeout(r, 400));
    const sc = g.ui.screen; sc.text = '线上 e 版验收 ' + Date.now();
    await sc.submit();
    return sc.note;
  });
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/e_live_feedback.png' });
  console.log(JSON.stringify({ ver, boot, enter, ...st, dev: { n: dev.n, err: dev.err }, fb }, null, 1));
  console.log('LABELS', JSON.stringify(dev.labels));
  await b.close();
})();
