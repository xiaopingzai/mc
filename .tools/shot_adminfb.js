const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  const p = await ctx.newPage();
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('fb', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 90000 });
  await sleep(1800);
  await p.evaluate(() => {
    const g = window.game;
    try { Object.defineProperty(Account.data, 'name', { value: 'xpz', configurable: true }); Account.token = 'demo'; } catch (e) { }
    g.ui.open(new TelemetryScreen(g, null));
  });
  await sleep(700);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/fb_entry.png' });
  const ok = await p.evaluate(async () => {
    const g = window.game;
    const real = Account.api.bind(Account);
    Account.api = async (path, body) => {
      if (path === '/api/feedback' && body && body.action === 'list') return { total: 3, items: [
        { id: 'a1', kind: 'bug', text: '前哨站塔里没有掠夺者，箱子也是空的', name: 'xpz', build: '2026.12.11', mode: 'single', at: Date.now() - 3600e3, status: 'new', hasShot: true },
        { id: 'a2', kind: 'lag', text: '进世界太慢了，一直在 10%', name: '玩家', build: '2026.12.11', mode: 'single', at: Date.now() - 7200e3, status: 'doing' },
        { id: 'a3', kind: 'idea', text: '开发者菜单能不能加传送和天气', name: '匿名', build: '2026.12.10', mode: 'room', at: Date.now() - 86400e3, status: 'done', reply: '已经加上了，在 20261211f 里' } ] };
      return real(path, body);
    };
    g.ui.open(new AdminFeedbackScreen(g, null));
    return true;
  });
  await sleep(900);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/fb_admin_list.png' });
  await b.close();
})();
