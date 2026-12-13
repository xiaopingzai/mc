const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  // 先造一个公开房间（模拟另一台服务器上的房主）
  const hr = await fetch('http://127.0.0.1:25566/api/p2p.php?action=host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: '远程房主', public: true, title: '我的生存房', mode: 'survival', max: 4 }) });
  const h = await hr.json();
  console.log('host room', h.code);
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof ApiServerScreen !== 'undefined', null, { timeout: 90000 });
  await sleep(800);
  await p.mouse.click(640, 360);
  await p.evaluate(() => window.game.ui.open(new MultiplayerScreen(window.game, null)));
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/api_mp.png' });
  // 点「联机服务」(x=592..688, y=692..710)
  await p.mouse.click(640, 701);
  await sleep(600);
  console.log('screen:', await p.evaluate(() => window.game.ui.screen.constructor.name));
  await p.mouse.click(640, 74); // 地址框
  await sleep(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type('127.0.0.1:25566/api', { delay: 15 });
  await sleep(300);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/api_set1.png' });
  // 点「保存并测试」(x=490..636,y=100..120)
  await p.mouse.click(563, 110);
  await sleep(2500);
  console.log('saved:', await p.evaluate(() => localStorage.getItem('mcjs-api')), 'api:', await p.evaluate(() => NET_CONFIG.api));
  console.log('state:', await p.evaluate(() => window.game.ui.screen.state));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/api_set2.png' });
  // 返回 → 刷新列表
  await p.mouse.click(640, 690);
  await sleep(1200);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && s.load) { s.list = null; s.loadErr = null; s.layout(); s.load(); } });
  await sleep(2500);
  console.log('rooms:', await p.evaluate(() => JSON.stringify((window.game.ui.screen.list || []).map(r => r.code + ' ' + r.name + ' ' + r.players + '/' + r.max))));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/api_list.png' });
  await b.close();
})();
