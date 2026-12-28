// 20261228a 验收：压缩分片与真实云端后端联动（注册/识别码/刷新/更新/删除），登录界面
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/tmp/cloud328';
try { fs.mkdirSync(OUT, { recursive: true }); } catch (e) { }
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const minLoaded = [];
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith('http://127.0.0.1:8123') || u.startsWith('https://mc-xiaopingzai-backend.netlify.app')) return r.continue();
    return r.abort();
  });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 200)); console.log('[pageerror]', String(e.message).slice(0, 200)); });
  p.on('response', (r) => { const u = r.url(); if (u.includes('/js/min/pages-part')) minLoaded.push(u.split('/').pop().split('?')[0] + ':' + r.status()); });
  await p.goto('http://127.0.0.1:8123/index.html?i=1', { waitUntil: 'domcontentloaded', timeout: 120000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings && window.__scriptLoader, null, { timeout: 240000 });
  console.log('VERSION', await p.evaluate(() => [window.__scriptLoader.version, GAME_BUILD, document.querySelector('script[src*="pages-part"]') ? 'earlyscript' : 'inline']));
  console.log('PARTS', JSON.stringify([...new Set(minLoaded)]));
  if (!minLoaded.some((x) => x.includes('20261228a') && x.endsWith(':200'))) throw new Error('minified 20261228a parts were not loaded');

  // login screen visual
  await p.evaluate(() => { game.ui.open(new LoginScreen(game)); });
  await sleep(700);
  await p.screenshot({ path: OUT + '/01-login.png' });

  const info = await p.evaluate(() => ({
    cloudBase: Account.cloudBase(),
    store: Account.store,
    apiBase: Account.apiBase(),
    routeDelete: Account.route('/api/account/delete'),
    routeDl: Account.route('/api/cloud/abc/download'),
  }));
  console.log('ACCOUNT_INFO', JSON.stringify(info));
  if (info.cloudBase !== 'https://mc-xiaopingzai-backend.netlify.app/api') throw new Error('cloud default base wrong: ' + info.cloudBase);
  if (!info.routeDelete || !/action=delete/.test(info.routeDelete.url)) throw new Error('delete route missing');

  const suffix = Math.random().toString(36).slice(2, 6);
  const name = 'wb' + String(Date.now()).slice(-8) + suffix;
  const reg = await p.evaluate(async ([name]) => {
    try {
      const j = await Account.auth(name, 'TestPass1234', true);
      return { ok: true, acc: Account.data && Account.data.name, id: Account.data && Account.data.id, tokenLen: (Account.token || '').length };
    } catch (e) { return { ok: false, err: String(e.message || e) }; }
  }, [name]);
  console.log('REGISTER', name, JSON.stringify(reg));
  if (!reg.ok || reg.acc !== name) throw new Error('browser register failed: ' + JSON.stringify(reg));

  const mid = await p.evaluate(async () => {
    const code = await Account.resetCode(false);
    const me = await Account.refresh();
    await Account.update({ nick: '页面云测', pre: 'potato' });
    const cloud = await Account.api('/api/cloud');
    const list = cloud.worlds ? cloud.worlds.length : -1;
    let dlErr = '';
    try { await CloudSave.download('nosuchworld'); } catch (e) { dlErr = String(e.message || e); }
    return { code, codeLen: String(code || '').replace(/-/g, '').length, me: me && me.name, nick: Account.data.nick, cloudList: list, quota: cloud.quota, dlErr };
  });
  console.log('MID', JSON.stringify(mid));
  if (mid.codeLen !== 16 || mid.me !== name || mid.nick !== '页面云测' || mid.cloudList !== 0 || mid.quota !== 52428800) throw new Error('browser account/cloud check failed');
  if (!/没有这个存档/.test(mid.dlErr)) throw new Error('download 404 message unexpected: ' + mid.dlErr);

  const del = await p.evaluate(async ([name]) => {
    try {
      await Account.remove(name);
      let loginAfter = 'ok?';
      try { await Account.auth(name, 'TestPass1234', false); loginAfter = 'unexpected-ok'; }
      catch (e) { loginAfter = String(e.message || e); }
      return { local: Account.isLocal, token: Account.token, store: Account.store, loginAfter };
    } catch (e) { return { err: String(e.message || e) }; }
  }, [name]);
  console.log('DELETE', JSON.stringify(del));
  if (del.err || !del.local || del.loginAfter === 'unexpected-ok') throw new Error('browser delete failed: ' + JSON.stringify(del));

  console.log('ERRS', JSON.stringify(errs));
  if (errs.length) throw new Error('page errors: ' + errs.join(' | '));
  await b.close();
  console.log('CLOUD BROWSER TEST PASSED');
})().catch((e) => { console.error('FAIL', e); process.exit(1); });