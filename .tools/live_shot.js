const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.goto('https://mc-xiaopingzai.netlify.app/index.html?i=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 120000 });
  await p.evaluate(() => window.game.createWorld('shot f', 'seed', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 150000 });
  await sleep(3000);
  await p.evaluate(() => {
    const g = window.game;
    try { Object.defineProperty(Account.data, 'name', { value: 'xpz', configurable: true }); Account.token = 'x'; } catch (e) { }
    g.ui.open(new DeveloperScreen(g, null));
  });
  await sleep(800);
  await p.evaluate(() => { const s = window.game.ui.screen; s.scroll = 150; s.place(); });
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/f_dev_scroll.png' });
  await p.evaluate(() => { const s = window.game.ui.screen; s.scroll = 330; s.place(); });
  await sleep(500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/f_dev_scroll2.png' });
  await b.close();
})();
