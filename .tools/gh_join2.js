const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', m => { const t = m.text(); if (!/license|favicon/.test(t)) console.log('[c]', t.slice(0,120)); });
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  console.log('ready');
  await p.evaluate(() => { const g = window.game; g.settings.netName='WebGH'; g.ui.open(new DirectConnectScreen(g, null)); });
  await sleep(400);
  console.log(await p.evaluate(() => { const s = window.game.ui.screen; s.url = 'ws://127.0.0.1:25566'; s.name='WebGH'; return s.constructor.name + ' url=' + s.url; }));
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25566','WebGH'));
  await p.bringToFront().catch(()=>{}); await p.mouse.click(640, 360).catch(()=>{});
  for (let i = 0; i < 30; i++) { await sleep(1000); const st = await p.evaluate(() => { const g = window.game; return ((g.world && g.world.state) || 'no-world') + ' ch=' + (g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0) + ' screen=' + (g.ui.screen ? g.ui.screen.constructor.name : '-'); }); if (i % 4 === 0) console.log(i + 's', st); if (/play/.test(st)) { console.log('OK', st); break; } }
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_ingame.png' });
  await b.close();
})();
