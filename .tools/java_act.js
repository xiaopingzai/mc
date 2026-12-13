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
  await p.evaluate(() => window.game.joinServer('ws://127.0.0.1:25566', 'Digger'));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 45000 });
  await sleep(1200);
  // 低头看脚下，挖掉脚下一格
  const r1 = await p.evaluate(() => {
    const g = window.game, p = g.player;
    p.pitch = -1.4;
    const x = Math.floor(p.pos[0]), z = Math.floor(p.pos[2]);
    const below = Math.floor(p.pos[1]) - 2 + g.net.minY;
    g.net.dig(2, { pos: [x, below, z], face: 1 });
    const wy = below;
    return { x, y: wy, z, block: g.world.getBlock(x, wy - g.net.minY, z) };
  });
  console.log('挖', JSON.stringify(r1));
  await sleep(1200);
  // 放一个石头在旁边
  const r2 = await p.evaluate(() => {
    const g = window.game, p = g.player;
    const x = Math.floor(p.pos[0]) + 2, z = Math.floor(p.pos[2]);
    const y = Math.floor(p.pos[1]) - 1 + g.net.minY;
    g.net.heldSlot = 0; g.net.heldItem = 'stone';
    g.net.send({ t: 'place', x, y, z, face: 1, cx: 0.5, cy: 1, cz: 0.5 });
    return { x, y, z };
  });
  console.log('放', JSON.stringify(r2));
  await sleep(1500);
  const after = await p.evaluate(() => {
    const g = window.game, w = g.world, p = g.player;
    const x = Math.floor(p.pos[0]), z = Math.floor(p.pos[2]), y = Math.floor(p.pos[1]) - 2;
    const iy = y - g.net.minY;
    return { dug: w.getBlock(x, iy, z), placed: w.getBlock(x + 2, iy + 1, z), ch: w.chunks.size };
  });
  console.log('结果', JSON.stringify(after));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_dig.png' });
  await b.close();
})();
