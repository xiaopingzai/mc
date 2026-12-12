const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('https://mc-xiaopingzai-backend.netlify.app')) r.continue();
    else r.abort();
  });
  await ctx.route(/\/js\/min\/pages-part(\d)-[0-9a-z]+\.js/, async (r) => {
    const m = r.request().url().match(/pages-part(\d)-/);
    const resp = await ctx.request.get('http://127.0.0.1:8123/js/pages-part' + m[1] + '.js');
    r.fulfill({ status: 200, contentType: 'application/javascript', body: await resp.body() });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('dev1', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.state === 'play', null, { timeout: 90000 });
  await sleep(1500);
  // 假装管理员，打开开发者菜单
  const open = await p.evaluate(() => {
    const g = window.game;
    try { Object.defineProperty(Account.data, 'name', { value: 'xpz', configurable: true }); Account.token = 'x'; } catch (e) { }
    g.ui.open(new DeveloperScreen(g, null));
    return { allowed: DeveloperScreen.allowed(), count: g.ui.screen.options().length, title: g.ui.screen.title };
  });
  console.log('OPEN', JSON.stringify(open));
  await sleep(600);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/dev_menu_top.png' });
  // 逐个点
  const res = await p.evaluate(async () => {
    const g = window.game, out = [];
    const sc = g.ui.screen;
    const opts = sc.options().filter((o) => o.onClick);
    for (let i = 0; i < opts.length; i++) {
      window.__uiError = null;
      try { opts[i].onClick(); } catch (e) { out.push({ i, err: 'click ' + (e && e.message) }); continue; }
      await new Promise((r) => setTimeout(r, 260));
      const e1 = window.__uiError;
      // 有些条目会跳到别的界面：跳了就退回来
      if (g.ui.screen !== sc) { try { g.ui.open(sc); } catch (e) { } await new Promise((r) => setTimeout(r, 200)); }
      if (e1) out.push({ i, err: String(e1).slice(0, 120) });
      window.__uiError = null;
    }
    return out;
  });
  console.log('CLICKS_BAD', JSON.stringify(res));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/dev_menu_after.png' });
  // 唱片机界面（之前必崩的那个）
  const jb = await p.evaluate(async () => {
    const g = window.game; window.__uiError = null;
    try {
      const be = { playlist: [{ id: 2256 }, { id: 2257 }], disc: { id: 2256 }, plIdx: 0 };
      g.getBlockEntity = () => be;
      g.ui.open(new JukeboxPlaylistScreen(g, 0, 4, 0));
      await new Promise((r) => setTimeout(r, 400));
      return { err: window.__uiError || null };
    } catch (e) { return { err: 'open ' + e.message }; }
  });
  console.log('JUKEBOX', JSON.stringify(jb));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/dev_jukebox.png' });
  // 反馈：真实发送到后端站
  const fb = await p.evaluate(async () => {
    const g = window.game;
    g.ui.open(new FeedbackScreen(g, null, null));
    await new Promise((r) => setTimeout(r, 300));
    const sc = g.ui.screen;
    sc.text = '自动验收反馈（可忽略）' + Date.now();
    await sc.submit();
    return { note: sc.note, done: sc.done };
  });
  console.log('FEEDBACK', JSON.stringify(fb));
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/dev_feedback.png' });
  console.log('ERRS', errs.slice(0, 6).join(' | '));
  await b.close();
})();
