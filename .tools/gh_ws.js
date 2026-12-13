const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('[pageerror]', String(e).slice(0,200)));
  p.on('console', m => { const t = m.text(); if (/violat|error|websocket/i.test(t)) console.log('[c]', t.slice(0,180)); });
  p.on('websocket', ws => {
    console.log('[ws] connect', ws.url());
    let n = 0;
    ws.on('framereceived', f => { n++; if (n <= 3) console.log('[ws] recv', String(f.payload).slice(0, 140)); if (n === 10) console.log('[ws] ...10 frames'); });
    ws.on('framesent', f => { if (n < 1) console.log('[ws] sent', String(f.payload).slice(0, 100)); });
    ws.on('close', () => console.log('[ws] closed, recv', n));
  });
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  console.log('ready');
  await p.evaluate(() => { const g = window.game; g.settings.netName='WebGH'; g.ui.open(new DirectConnectScreen(g, null)); });
  await sleep(300);
  await p.evaluate(() => { const s = window.game.ui.screen; s.url='ws://127.0.0.1:25566'; s.name='WebGH'; s.join(); });
  await sleep(15000);
  console.log(await p.evaluate(() => { const g = window.game; return JSON.stringify({ net: g.net ? Object.keys(g.net).slice(0,12) : null, state: g.net && g.net.state, ws: g.net && g.net.ws ? g.net.ws.readyState : null, world: !!g.world, ch: g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0 }); }));
  await b.close();
})();
