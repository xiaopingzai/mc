const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const boot = async (p) => {
  await p.waitForFunction(() => window.game && window.game.ui && typeof DirectConnectScreen !== 'undefined', null, { timeout: 200000 });
  await p.mouse.click(640, 360); await sleep(300);
  await p.evaluate(() => { const s = window.game.ui.screen; if (s && /Agreement/.test(s.constructor.name)) { const ws = s.widgets || []; for (const w of ws) { const l = typeof w.label === 'function' ? w.label() : (w.label || ''); if (/同意|接受|agree/i.test(String(l)) && w.onClick) { w.onClick(); return; } } if (ws[0] && ws[0].onClick) ws[0].onClick(); } });
  await sleep(600);
};
const joinAs = async (p, url, name) => {
  await p.evaluate(([u, n]) => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = u; s.name = n; s.join(); }, [url, name]);
  for (let i = 0; i < 25; i++) {
    await sleep(1000);
    const st = await p.evaluate(() => { const g = window.game; return g.state + ' ' + (g.world && g.world.chunks ? g.world.chunks.size : -1) + ' ' + (g.ui.screen ? g.ui.screen.constructor.name : '-') + ' | ' + (g.ui.screen && g.ui.screen.note || ''); });
    if (/^play/.test(st)) return 'OK ' + (i + 1) + 's ' + st;
    if (i === 24) return 'FAIL ' + st;
  }
};
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  await p.goto('https://xiaopingzai.github.io/mc/index.html', { waitUntil: 'domcontentloaded' });
  await boot(p);
  console.log('step1 IP:port ->', await joinAs(p, '127.0.0.1:30000', 'GHG1'));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_g_30000.png' });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await boot(p);
  // 截图：只填 IP 的界面（含提示文字）
  await p.evaluate(() => { const g = window.game; g.ui.open(new DirectConnectScreen(g, new TitleScreen(g))); const s = g.ui.screen; s.url = '127.0.0.1'; s.name = 'GHG2'; s.layout(); });
  await sleep(500);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_g_bareui.png' });
  console.log('step2 bare IP ->', await joinAs(p, '127.0.0.1', 'GHG2'));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/gh_g_bare.png' });
  await b.close();
})();
