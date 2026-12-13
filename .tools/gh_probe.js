const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', m => { const t = m.text(); if (/websocket|mixed|connect-src|csp/i.test(t)) console.log('[c]', t.slice(0, 200)); });
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 200000 });
  const r = await p.evaluate(() => new Promise((res) => {
    const out = {}; const ws = new WebSocket('ws://127.0.0.1:30000');
    ws.onopen = () => { out.open = 1; try { ws.close(); } catch (e) { } };
    ws.onerror = (e) => { out.err = String(e && e.type); };
    setTimeout(() => res(out), 5000);
  }));
  console.log('raw ws:', JSON.stringify(r));
  console.log('csp:', await p.evaluate(() => { const m = document.querySelector('meta[http-equiv="Content-Security-Policy"]'); return m ? m.content.slice(0, 300) : 'none'; }));
  await b.close();
})();
