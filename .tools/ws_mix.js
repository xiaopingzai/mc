const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext()).newPage();
  p.on('console', m => console.log('[c]', m.text().slice(0,140)));
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit' });
  const r = await p.evaluate(() => new Promise((res) => {
    try { const w = new WebSocket('ws://127.0.0.1:25566'); const t = setTimeout(() => res('timeout'), 8000); w.onopen = () => { clearTimeout(t); res('open'); w.close(); }; w.onerror = (e) => { clearTimeout(t); res('error'); }; } catch (e) { res('throw:' + e.message); }
  }));
  console.log('ws from https page:', r);
  await b.close();
})();
