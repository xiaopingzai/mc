const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext()).newPage();
  const t0 = Date.now();
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui && typeof MultiplayerScreen !== 'undefined', null, { timeout: 90000 });
  console.log('boot', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await b.close();
})();
