const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DataPacksScreen !== 'undefined', null, { timeout: 180000 });
  await p.evaluate(() => { const g = window.game; g.ui.open(new DataPacksScreen(g, new TitleScreen(g))); });
  await sleep(1200);
  await p.screenshot({ path: '/tmp/dp_list.png' });
  await p.evaluate(() => { const g = window.game; g.ui.open(new DataPackDevScreen(g, new DataPacksScreen(g, new TitleScreen(g)))); });
  await sleep(1200);
  await p.screenshot({ path: '/tmp/dp_dev.png' });
  await b.close();
})();
