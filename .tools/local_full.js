const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy || '';
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, proxy: proxyEnv ? { server: proxyEnv, bypass: '*.trycloudflare.com,127.0.0.1,localhost' } : undefined })).newPage();
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 140)));
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 180000 });
  console.log('boot', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await p.mouse.click(640, 360); await sleep(400);
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = 'nhs-joyce-difficulties-certification.trycloudflare.com'; s.name = 'LOCAL1'; s.join(); });
  for (let i = 0; i < 25; i++) { await sleep(1000); const st = await p.evaluate(() => window.game.state + ' ' + (window.game.world && window.game.world.chunks ? window.game.world.chunks.size : -1)); if (/^play/.test(st)) { console.log('LOCAL OK', i + 1 + 's', st); break; } if (i === 24) console.log('LOCAL FAIL', st); }
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/full_local.png' });
  await b.close();
})();
