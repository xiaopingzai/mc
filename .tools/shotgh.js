const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('console', m => { const t = m.text(); if (/net|error|websocket|ws/i.test(t)) console.log('[c]', t.slice(0, 160)); });
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 200)));
  p.on('websocket', ws => { console.log('[ws]', ws.url()); let n=0; ws.on('framereceived', f => { n++; if (n<=4) console.log('[recv]', typeof f.payload === 'string' ? String(f.payload).slice(0,80) : 'bin ' + (f.payload.length || f.payload.byteLength)); }); ws.on('framesent', f => { if (n===0) console.log('[sent]', String(f.payload).slice(0,60)); }); ws.on('close', () => console.log('[ws close] recv', n)); });
  const t0 = Date.now();
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  await p.mouse.click(640, 360); await sleep(400);
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25565', 'GHF1'));
  await sleep(11000);
  console.log(JSON.stringify(await p.evaluate(() => { const g = window.game, n = g.net, w = g.world; const c = w && w.chunks; return { gstate: g.state, scr: g.ui.screen ? g.ui.screen.constructor.name : '-', net: n && n.stats, cq: n && n.cq && n.cq.length, chType: c && c.constructor.name, chKeys: c && Object.keys(c).length, chSize: c && c.size, px: g.player && g.player.x, py: g.player && g.player.y }; })));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/single_port_gh_f.png' });
  await b.close();
})();
