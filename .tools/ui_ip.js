const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 160)));
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 120000 });
  await p.mouse.click(640, 360); await sleep(300);
  // 打开 多人游戏 → Java 服务器，直接操作界面输入
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); });
  await sleep(600);
  await p.evaluate(() => { const s = window.game.ui.screen; s.url = '127.0.0.1:30000'; s.field = 'url'; s.focus('name'); s.name = 'UI1'; document.activeElement && document.activeElement.blur(); });
  await sleep(300);
  await p.evaluate(() => { const s = window.game.ui.screen; s.join(); });
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    const st = await p.evaluate(() => { const g = window.game; return (g.state) + ' ' + (g.world && g.world.chunks ? g.world.chunks.size : -1) + ' ' + (g.ui.screen ? g.ui.screen.constructor.name : '-') + ' note=' + (g.ui.screen && g.ui.screen.note || ''); });
    if (/^play/.test(st)) { console.log('IP:port OK at', i + 1 + 's', st); break; }
    if (i === 24) console.log('final', st);
  }
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/ip_port_30000.png' });
  console.log('remembered port =', await p.evaluate(() => localStorage.getItem('mcjs-java-port')));
  await b.close();
})();
