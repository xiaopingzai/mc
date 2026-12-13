const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage','--no-proxy-server'] });
  const p = await (await b.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  p.on('console', m => { const t=m.text(); if (/ws|websocket|error/i.test(t)) console.log('[c]', t.slice(0,180)); });
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 200000 });
  const r = await p.evaluate((h) => new Promise((res) => {
    const t0 = Date.now(); let ws;
    try { ws = new WebSocket('wss://' + h); } catch (e) { res({ throw: String(e) }); return; }
    ws.onopen = () => res({ open: 1, ms: Date.now() - t0 });
    ws.onerror = (e) => res({ err: String(e && e.type), ms: Date.now() - t0 });
    ws.onclose = (e) => res({ close: e.code, reason: e.reason, ms: Date.now() - t0 });
    setTimeout(() => res({ timeout: 1, ms: Date.now() - t0, rs: ws.readyState }), 9000);
  }), 'treo-aquatic-something-olympus.trycloudflare.com');
  console.log(JSON.stringify(r));
  await b.close();
})();
