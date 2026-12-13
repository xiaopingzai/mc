const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game, null, { timeout: 200000 });
  console.log('game ok');
  for (let i = 0; i < 6; i++) {
    await sleep(5000);
    const r = await p.evaluate(() => {
      const rs = performance.getEntriesByType('resource').filter(x => /pages-part/.test(x.name)).map(x => ({ n: x.name.replace(/.*\//, '').slice(0, 30), d: Math.round(x.duration), t: x.transferSize, done: x.responseEnd > 0 }));
      return { rs, sl: window.__scriptLoader ? window.__scriptLoader.files.length : -1, nc: typeof NetClient, ls: document.body ? document.body.innerText.slice(0, 40) : '' };
    });
    console.log(i * 5 + 's', JSON.stringify(r).slice(0, 600));
  }
  await b.close();
})();
