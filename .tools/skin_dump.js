const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const fs = require('fs');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--no-sandbox','--disable-dev-shm-usage'] });
  const proxyEnv = process.env.HTTPS_PROXY || '';
  const p = await (await b.newContext({ proxy: proxyEnv ? { server: proxyEnv, bypass: '127.0.0.1,localhost' } : undefined })).newPage();
  await p.goto('http://127.0.0.1:8125/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.game && window.game.ui && typeof Skins !== 'undefined', null, { timeout: 180000 });
  await p.mouse.click(640, 360);
  const out = await p.evaluate(async () => {
    const r = {};
    for (const n of ['Dream', 'Notch']) {
      const v = await Skins.javaSkin(n);
      const im = new Image(); im.src = v.png; await new Promise(q => im.onload = q);
      r[n] = { slim: v.slim, w: im.naturalWidth, h: im.naturalHeight, png: v.png };
    }
    return r;
  });
  for (const k of Object.keys(out)) { fs.writeFileSync('/tmp/skin_' + k + '.png', Buffer.from(out[k].png.split(',')[1], 'base64')); console.log(k, out[k].slim, out[k].w + 'x' + out[k].h); }
  await b.close();
})();
