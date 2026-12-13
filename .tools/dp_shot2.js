const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DataPacksScreen !== 'undefined', null, { timeout: 180000 });
  await p.mouse.click(640, 360); await sleep(500);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && /Agreement/.test(s.constructor.name)) { const ws = s.widgets || []; for (const w of ws) { const l = typeof w.label === 'function' ? w.label() : (w.label || ''); if (/同意|接受/.test(String(l)) && w.onClick) { w.onClick(); return; } } if (ws[0] && ws[0].onClick) ws[0].onClick(); } });
  await sleep(600);
  await p.evaluate(() => { const g = window.game; g.ui.open(new DataPacksScreen(g, new TitleScreen(g))); });
  await sleep(900);
  await p.screenshot({ path: '/tmp/dp_list2.png' });
  const info = await p.evaluate(() => { const g = window.game; const s = g.ui.screen; return { cls: s.constructor.name, packs: (typeof DataPacks !== 'undefined' && DataPacks.list) ? DataPacks.list().map(x => ({ name: x.name, desc: x.desc, on: x.on })) : null }; });
  console.log(JSON.stringify(info).slice(0, 800));
  await b.close();
})();
