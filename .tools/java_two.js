const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  // 第二个"玩家"：纯 WS
  const b2 = new WebSocket('ws://127.0.0.1:25566');
  let b2chunks = 0;
  b2.binaryType = 'arraybuffer';
  b2.onopen = () => b2.send(JSON.stringify({ t: 'hello', name: 'Steve', version: 1, proto: 1, rd: 2 }));
  b2.onmessage = (e) => { if (typeof e.data !== 'string') b2chunks++; };
  await sleep(2500);
  b2.send(JSON.stringify({ t: 'tick', pos: [3.5, -60, 0.5, 90, 0, true, false] }));

  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('ws://')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await sleep(1200);
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25566', 'Viewer'));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 45000 });
  await sleep(1200);
  // 把第二个人放到面前
  for (let i = 0; i < 3; i++) { b2.send(JSON.stringify({ t: 'tick', pos: [1.2, -60, 2.2, 200, 0, true, false] })); await sleep(300); }
  await sleep(800);
  const seen = await p.evaluate(() => window.game.entities.filter((e) => e.name).map((e) => ({ name: e.name, x: Math.round(e.pos[0]), y: Math.round(e.pos[1]), z: Math.round(e.pos[2]) })));
  console.log('看到的人', JSON.stringify(seen), 'B收到区块', b2chunks);
  await p.evaluate(() => { window.game.player.yaw = -0.8; window.game.player.pitch = 0.15; });
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_two_players.png' });
  b2.close();
  await b.close();
})();
