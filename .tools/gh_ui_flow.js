const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  await p.goto('https://xiaopingzai.github.io/mc/', { waitUntil: 'commit', timeout: 90000 });
  await p.waitForFunction(() => window.game && window.game.ui && typeof MultiplayerScreen !== 'undefined', null, { timeout: 200000 });
  await sleep(2000);
  await p.mouse.click(640, 360); // 焦点
  await sleep(500);
  // 打开多人游戏界面
  await p.evaluate(() => window.game.ui.open(new MultiplayerScreen(window.game, null)));
  await sleep(800);
  // 点右下"Java 服务器"（96 宽，按钮在返回右侧）
  await p.mouse.click(692, 701);
  await sleep(800);
  console.log('screen:', await p.evaluate(() => window.game.ui.screen && window.game.ui.screen.constructor.name));
  // 点地址框并输入
  await p.mouse.click(640, 116);
  await sleep(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type('127.0.0.1:25566', { delay: 20 });
  await sleep(300);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_ui_connect.png' });
  // 点"加入服务器"
  await p.mouse.click(640, 150);
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    const st = await p.evaluate(() => { const g = window.game; return ((g.world && g.world.state) || 'no') + ' ch=' + (g.world && g.world.chunks ? Object.keys(g.world.chunks).length : 0) + ' s=' + (g.ui.screen ? g.ui.screen.constructor.name : '-'); });
    if (i % 4 === 0) console.log(i + 's', st);
    if (/play/.test(st)) { console.log('OK', st); break; }
  }
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_ingame.png' });
  await b.close();
})();
