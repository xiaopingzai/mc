const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', m => { const t = m.text(); if (/net|error|websocket|ws/i.test(t)) console.log('[c]', t.slice(0, 160)); });
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 200)));
  p.on('websocket', ws => { console.log('[ws]', ws.url()); let n=0; ws.on('framereceived', f => { n++; if (n<=4) console.log('[recv]', typeof f.payload === 'string' ? String(f.payload).slice(0,80) : 'bin ' + (f.payload.length || f.payload.byteLength)); }); ws.on('framesent', f => { if (n===0) console.log('[sent]', String(f.payload).slice(0,60)); }); ws.on('close', () => console.log('[ws close] recv', n)); });
  const t0 = Date.now();
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 120000 });
  console.log('boot', ((Date.now() - t0) / 1000).toFixed(1) + 's');
  await p.mouse.click(640, 360); await sleep(400);
  console.log('api via 25565:', await p.evaluate(async () => { try { const r = await fetch('http://127.0.0.1:25565/api/health'); return (await r.json()).ok; } catch (e) { return 'ERR ' + e.message; } }));
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25565', 'WebSP'));
  let st = '';
  for (let i = 0; i < 40; i++) {
    await sleep(1000);
    st = await p.evaluate(() => { const g = window.game; const n = g.net; return ((g.world && g.world.state) || 'no') + ' ch=' + (g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0) + ' cq=' + (n && n.cq ? n.cq.length : -1) + ' screen=' + (g.ui.screen ? g.ui.screen.constructor.name : '-') + ' paused=' + (g.paused === true); });
    if (/play/.test(st)) { console.log('OK at', i + 1 + 's', st); break; }
  }
  console.log('final', st);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/single_port.png' });
  await b.close();
})();
