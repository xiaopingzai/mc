const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 160)));
  await p.goto('http://127.0.0.1:8126/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 180000 });
  await p.mouse.click(640, 360); await sleep(300);
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = '127.0.0.1:30000'; s.name = 'HUDTEST'; s.join(); });
  for (let i = 0; i < 40; i++) { await sleep(1000); const st = await p.evaluate(() => window.game.state); if (/^play/.test(st)) { console.log('JOIN', i + 1 + 's'); break; } if (i === 39) console.log('FAIL', st); }
  await sleep(2500);
  const cmds = [
    'bossbar add demo:hud "熔岩巨兽"',
    'bossbar set demo:hud color red',
    'bossbar set demo:hud style notched_10',
    'bossbar set demo:hud max 200',
    'bossbar set demo:hud value 137',
    'scoreboard objectives add hud2 dummy "主线任务"',
    'scoreboard objectives setdisplay sidebar hud2',
    'scoreboard players set 采集木头 hud2 12',
    'scoreboard players set 击杀僵尸 hud2 5',
    'scoreboard players set 探索群系 hud2 3'
  ];
  for (const c of cmds) { await p.evaluate((c) => window.game.net.chat('/' + c), c); await sleep(350); }
  await sleep(1500);
  console.log('HUD', await p.evaluate(() => JSON.stringify(window.game.net.hud)));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/hud_java.png' });
  await p.evaluate(() => { Extras.tabHeld = true; });
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/hud_tab.png' });
  await b.close();
})();
