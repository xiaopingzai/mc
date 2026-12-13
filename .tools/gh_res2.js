const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 200000 });
  console.log(await p.evaluate(() => ({ nc: typeof NetClient, dcs: typeof DirectConnectScreen, ls: typeof LoadingScreen, gi: typeof Game.prototype.joinServer, nlogin: typeof Game.prototype.netLogin, nworld: typeof Game.prototype.netWorld })));
  const ls = await p.evaluate(() => performance.getEntriesByType('resource').filter(x => /pages-part/.test(x.name)).map(x => x.name.replace(/.*part/, 'p').replace(/\?.*/, '') + ':' + Math.round(x.duration) + ':' + x.transferSize));
  console.log(ls.join(' | '));
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25566','WebGH'));
  await sleep(20000);
  console.log(await p.evaluate(() => { const g = window.game; return JSON.stringify({ world: !!g.world, state: g.world && g.world.state, ch: g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0, net: !!g.net, minY: g.net && g.net.minY, screen: g.ui.screen && g.ui.screen.constructor.name }); }));
  await b.close();
})();
