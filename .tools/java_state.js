const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('ws://')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await sleep(1200);
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25566', 'Stater'));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 45000 });
  await sleep(1000);
  const r = await p.evaluate(() => {
    const n = window.game.net;
    const map = n.stateMap || [];
    let stoneIdx = -1, grass = -1;
    for (let i = 0; i < map.length; i++) { if (map[i] === (1 << 8)) stoneIdx = i; if (map[i] === (2 << 8)) grass = i; }
    const msgs = [];
    const old = n.onMessage.bind(n);
    n.onMessage = (m) => { if (m && (m.t === 'block' || m.t === 'blocks')) msgs.push(m); old(m); };
    window.__msgs = msgs;
    return { len: map.length, stoneIdx, grass, missing: n.missing ? n.missing.size : -1, ch: window.game.world.chunks.size };
  });
  console.log('stateMap', JSON.stringify(r));
  await p.evaluate(() => { const g = window.game, p = g.player; g.net.send({ t: 'place', x: Math.floor(p.pos[0]) + 3, y: Math.floor(p.pos[1]) + g.net.minY, z: Math.floor(p.pos[2]), face: 1 }); });
  await sleep(1500);
  const r2 = await p.evaluate(() => ({ msgs: window.__msgs.slice(-3), block: window.game.world.getBlock(Math.floor(window.game.player.pos[0]) + 3, Math.floor(window.game.player.pos[1]) + 1, Math.floor(window.game.player.pos[2])) }));
  console.log('after', JSON.stringify(r2));
  await b.close();
})();
