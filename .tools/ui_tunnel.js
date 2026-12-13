const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy || '';
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, proxy: proxyEnv ? { server: proxyEnv, bypass: '*.trycloudflare.com,127.0.0.1,localhost' } : undefined })).newPage();
  p.on('pageerror', e => console.log('[err]', String(e).slice(0,160)));
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  await p.mouse.click(640, 360); await sleep(300);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && /Agreement/.test(s.constructor.name)) { const ws = s.widgets||[]; for (const w of ws) { const l = typeof w.label==='function'?w.label():(w.label||''); if (/同意|接受|agree/i.test(String(l)) && w.onClick) { w.onClick(); return; } } if (ws[0]&&ws[0].onClick) ws[0].onClick(); } });
  await sleep(500);
  await p.evaluate((u) => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = u; s.name = 'TN1'; s.join(); }, 'nhs-joyce-difficulties-certification.trycloudflare.com');
  for (let i = 0; i < 30; i++) {
    await sleep(1000);
    const st = await p.evaluate(() => { const g = window.game; return g.state + ' ' + (g.world && g.world.chunks ? g.world.chunks.size : -1) + ' | ' + (g.ui.screen && g.ui.screen.note || ''); });
    if (/^play/.test(st)) { console.log('TUNNEL OK', i+1+'s', st); break; }
    if (i === 29) console.log('TUNNEL FAIL', st);
  }
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/tunnel_gh.png' });
  await b.close();
})();
