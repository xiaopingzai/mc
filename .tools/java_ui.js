const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('ws://')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await sleep(1200);
  await p.evaluate(() => { const g = window.game; g.settings.netName = 'WebGuy'; g.ui.open(new MultiplayerScreen(g, null)); });
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_mp.png' });
  await p.evaluate(() => window.game.ui.open(new DirectConnectScreen(window.game, null)));
  await sleep(500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_ui2.png' });
  await b.close();
})();
