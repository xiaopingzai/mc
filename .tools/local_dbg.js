const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', m => { const t = m.text(); if (/wss|ws:|probe|连接/i.test(t)) console.log('[c]', t.slice(0, 200)); });
  await p.goto('http://127.0.0.1:8124/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 180000 });
  const r = await p.evaluate(async () => {
    const host = 'nhs-joyce-difficulties-certification.trycloudflare.com';
    const cands = netAddrCandidates(host);
    const out = [];
    for (const u of cands) { const t = Date.now(); const ok = await netProbe(u, 6000); out.push(u + ' => ' + ok + ' ' + (Date.now() - t) + 'ms'); }
    return { cands, out };
  });
  console.log(JSON.stringify(r, null, 1));
  await b.close();
})();
