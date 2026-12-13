const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const t0 = Date.now();
  await p.goto('https://xiaopingzai.github.io/mc/?i=1', { waitUntil: 'commit', timeout: 120000 });
  await p.waitForFunction(() => window.game && window.game.ui && typeof MultiplayerScreen !== 'undefined' && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  console.log('boot ok', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await sleep(1500);
  await p.evaluate(() => { const g = window.game; g.settings.netName = 'WebGH'; g.ui.open(new MultiplayerScreen(g, null)); });
  await sleep(800);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_mp.png' });
  await p.evaluate(() => window.game.ui.open(new DirectConnectScreen(window.game, null)));
  await sleep(500);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s) { s.url = 'ws://127.0.0.1:25566'; s.name = 'WebGH'; } });
  await sleep(300);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_connect.png' });
  // 直接调用 join
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && s.join) s.join(); });
  await sleep(1000);
  let st = '';
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    st = await p.evaluate(() => { const g = window.game; const n = g.net; return (n ? (n.state || 'conn') : 'no-net') + ' chunks=' + (g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0); });
    if (/play/.test(st)) break;
  }
  console.log('state:', st);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_ingame.png' });
  await b.close();
})();
