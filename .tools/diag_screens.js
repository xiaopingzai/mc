const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://127.0.0.1:8123')) r.continue(); else r.abort(); });
  await ctx.route(/\/js\/min\/pages-part(\d)-[0-9a-z]+\.js/, async (r) => {
    const m = r.request().url().match(/pages-part(\d)-/);
    const resp = await ctx.request.get('http://127.0.0.1:8123/js/pages-part' + m[1] + '.js');
    r.fulfill({ status: 200, contentType: 'application/javascript', body: await resp.body() });
  });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  p.on('console', (m) => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text().slice(0, 200)); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 60000 });
  await p.evaluate(() => window.game.createWorld('dbg', 's1', 'creative', true, { worldType: 'flat' }));
  await p.waitForFunction(() => window.game.world && window.game.world.chunks.size > 20, null, { timeout: 120000 });
  await sleep(2000);
  const out = [];
  const test = async (label, code) => {
    const r = await p.evaluate(code);
    await sleep(700);
    const e = await p.evaluate(() => window.__uiError || null);
    out.push({ label, ret: r, err: e });
    await p.evaluate(() => { window.__uiError = null; });
  };
  await test('pause', `(() => { const g = window.game; g.ui.open(new PauseScreen(g, null)); return 'ok'; })()`);
  await test('feedback', `(() => { const g = window.game; g.ui.open(new FeedbackScreen(g, null, null)); return 'ok'; })()`);
  await test('myfeedback', `(() => { const g = window.game; g.ui.open(new MyFeedbackScreen(g, null)); return 'ok'; })()`);
  await test('options', `(() => { const g = window.game; g.ui.open(new OptionsScreen(g, null)); return 'ok'; })()`);
  await test('dev', `(() => { const g = window.game; if (typeof DevMenuScreen === 'undefined') return 'noDevMenuScreen'; g.ui.open(new DevMenuScreen(g, null)); return 'ok'; })()`);
  await test('adminfb', `(() => { const g = window.game; g.ui.open(new AdminFeedbackScreen(g, null)); return 'ok'; })()`);
  console.log(JSON.stringify(out, null, 1));
  // screenshot of feedback
  await p.evaluate(() => { const g = window.game; g.ui.open(new FeedbackScreen(g, null, null)); });
  await sleep(1200);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/dbg_feedback.png' });
  console.log('ERRORS', errs.slice(0, 12).join(' | '));
  await b.close();
})();
