const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else if (u.startsWith('ws://')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') console.log('[page]', m.text().slice(0, 160)); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await sleep(1500);
  const t0 = Date.now();
  await p.evaluate(() => { window.game.ui.open(new DirectConnectScreen(window.game, null)); });
  await sleep(400);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_connect_ui.png' });
  await p.evaluate(() => { window.game.joinServer('ws://127.0.0.1:25566', 'TestWeb'); });
  try {
    await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 45000 });
    console.log('进入世界耗时', Date.now() - t0, 'ms');
  } catch (e) {
    const st = await p.evaluate(() => ({ state: window.game.state, prog: window.game.loadProgress, net: !!window.game.net, chunks: window.game.world ? window.game.world.chunks.size : 0, err: window.__scriptError }));
    console.log('未进入', JSON.stringify(st));
  }
  await sleep(2500);
  const info = await p.evaluate(() => {
    const g = window.game, w = g.world;
    return { state: g.state, chunks: w ? w.chunks.size : 0, minY: w && w.minY, remote: w && w.remote, pos: g.player.pos.map((v) => Math.round(v)), mode: g.mode, ents: g.entities.length, health: g.player.health };
  });
  console.log('世界', JSON.stringify(info));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_ingame.png' });
  // 走动 + 聊天
  await p.evaluate(() => { window.game.net.chat('网页这边连上了'); });
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/java_chat.png' });
  await b.close();
})();
