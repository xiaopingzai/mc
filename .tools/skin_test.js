const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const proxyEnv = process.env.HTTPS_PROXY || process.env.https_proxy || '';
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 }, proxy: proxyEnv ? { server: proxyEnv, bypass: '127.0.0.1,localhost' } : undefined })).newPage();
  p.on('pageerror', e => console.log('[err]', String(e).slice(0, 160)));
  p.on('console', m => { const t = m.text(); if (/皮肤|jskin|skin/i.test(t)) console.log('[c]', t.slice(0, 160)); });
  await p.goto('http://127.0.0.1:8125/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui, null, { timeout: 180000 });
  await p.mouse.click(640, 360); await sleep(300);
  const r = await p.evaluate(async () => {
    const t0 = performance.now();
    const a = await Skins.javaSkin('Notch').catch(e => ({ err: String(e) }));
    const b2 = await Skins.javaSkin('Dream').catch(e => ({ err: String(e) }));
    return { notch: { slim: a.slim, png: (a.png || '').length, err: a.err }, jeb: { slim: b2.slim, png: (b2.png || '').length, err: b2.err }, ms: Math.round(performance.now() - t0) };
  });
  console.log('LOOKUP', JSON.stringify(r));
  await p.evaluate(() => { const g = window.game; return g.createWorld('skin test', 's1', 'creative', true, { worldType: 'flat' }); });
  await p.waitForFunction(() => /^play/.test(window.game.state), null, { timeout: 180000 });
  await sleep(3500);
  await p.evaluate(async () => {
    const g = window.game;
    g.ui.open(null);
    const px = g.player.pos[0], py = g.player.pos[1], pz = g.player.pos[2];
    for (let i = 0; i < 2; i++) {
      const e = new NetPlayer(g, px + (i ? 1.3 : -1.3), py, pz - 3, i ? 'Dream' : 'Notch');
      e.look = { skin: 'j:' + (i ? 'dream' : 'notch'), slim: false };
      e.pos = [px + (i ? 1.3 : -1.3), py, pz - 4]; e.prev = e.pos.slice(); e.yaw = e.headYaw = Math.PI;
      g.entities.push(e);
      if (e.onAdd) e.onAdd();
    }
    g.player.yaw = 0; g.player.pitch = -0.22;
  });
  await sleep(1200);
  console.log('DBG', await p.evaluate(() => { const g = window.game; const es = g.entities.filter(e => e.type === 'player'); return JSON.stringify({ n: es.length, c: g.entities.length, pos: es.map(e => [...e.pos.map(v => +v.toFixed(1)), !!e.dead, e.look && e.look.skin]), p: g.player.pos.map(v => +v.toFixed(1)), st: g.state }); }));
  await sleep(4000);
  await p.screenshot({ path: '/home/user/Doubao/chats/38455320018610434/验收截图/skin_java.png' });
  console.log('SHOT');
  await b.close();
})();
