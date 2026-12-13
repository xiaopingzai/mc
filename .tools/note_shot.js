const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy || '';
  const p = await (await b.newContext({ viewport: { width: 1382, height: 875 }, proxy: proxyEnv ? { server: proxyEnv, bypass: '*.trycloudflare.com,127.0.0.1,localhost' } : undefined })).newPage();
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 220000 });
  await p.mouse.click(690, 400); await sleep(400);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && /Agreement/.test(s.constructor.name)) { const ws = s.widgets || []; for (const w of ws) { const l = typeof w.label === 'function' ? w.label() : (w.label || ''); if (/同意|接受|agree/i.test(String(l)) && w.onClick) { w.onClick(); return; } } if (ws[0] && ws[0].onClick) ws[0].onClick(); } });
  await sleep(500);
  // 失败路径：故意填一个不存在的域名
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = 'no-such-tunnel-opusmc.trycloudflare.com'; s.name = 'NOTE1'; s.join(); });
  await sleep(2500);
  await p.screenshot({ path: SHOT + 'note_progress.png' });
  await sleep(9000);
  await p.screenshot({ path: SHOT + 'note_fail.png' });
  // 真实域名
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = 'nhs-joyce-difficulties-certification.trycloudflare.com'; s.name = 'NOTE2'; s.join(); });
  for (let i = 0; i < 25; i++) { await sleep(1000); const st = await p.evaluate(() => window.game.state + ' ' + (window.game.world && window.game.world.chunks ? window.game.world.chunks.size : -1)); if (/^play/.test(st)) { console.log('OK', i + 1 + 's', st); break; } }
  await p.screenshot({ path: SHOT + 'tunnel_gh2.png' });
  await b.close();
})();
