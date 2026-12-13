const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', (m) => { const t = m.text(); if (/error|fail|加载|load/i.test(t)) console.log('[console]', t.slice(0, 160)); });
  p.on('requestfailed', (r) => console.log('[fail]', r.url().slice(0, 90), r.failure() && r.failure().errorText));
  await p.goto('https://xiaopingzai.github.io/mc/?i=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(12000);
  console.log('title:', await p.title());
  console.log('game?', await p.evaluate(() => !!window.game));
  await p.screenshot({ path: '/tmp/gh_diag.png' });
  await b.close();
})();
