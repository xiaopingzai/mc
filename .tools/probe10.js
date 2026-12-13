const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--disable-dev-shm-usage'] });
  const p = await b.newPage();
  await p.goto('http://127.0.0.1:8123/index.html', { waitUntil: 'domcontentloaded' });
  const r = await p.evaluate(() => new Promise((res) => {
    const ws = new WebSocket('ws://127.0.0.1:25565'); ws.binaryType = 'arraybuffer';
    let chunks = 0, login = false, bytes = 0, txt = 0;
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', name: 'PRB10', version: 1, proto: 1, rd: 10 }));
    ws.onmessage = (e) => { if (typeof e.data === 'string') { txt++; if (JSON.parse(e.data).t === 'login') login = true; } else { chunks++; bytes += e.data.byteLength; } };
    ws.onerror = () => res({ err: 1 });
    setTimeout(() => { try { ws.close(); } catch (_) { } res({ login, chunks, bytes, txt }); }, 9000);
  }));
  console.log(JSON.stringify(r));
  await b.close();
})();
