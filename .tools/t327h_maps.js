// 20261227h 验收：世界地图多张地图（地图选择面板：新建 / 重命名 / 切换 / 二次确认删除 / 保存）
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/opusmc_pages/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 300)); console.log('[pageerror]', String(e.message).slice(0, 300)); });
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  const clickGui = async (gx, gy) => { const pos = await guiToPage(gx, gy); await p.mouse.click(pos[0], pos[1]); };

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227h', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await p.evaluate(() => { const g = game; if (g.ui.screen) g.ui.screen = null; g.paused = false; g.settings.pauseOnLostFocus = false; });
  await p.waitForFunction(() => typeof XW !== 'undefined' && XW.tileCount(xwWorldKey(game), 'overworld') > 5, null, { timeout: 30000 });
  await sleep(1800);
  console.log('M0', JSON.stringify(await p.evaluate(() => ({ tiles0: XW.tileCount(xwWorldKey(game), 'overworld'), state: JSON.parse(JSON.stringify(xwMapsState(game, 'overworld'))) }))));

  await p.keyboard.press('F7'); await sleep(900);
  await p.keyboard.press('m'); await sleep(400);
  console.log('PANEL', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; return { scr: s.constructor.name, panel: s.panel, rows: s.panelRects.length }; })));
  await p.screenshot({ path: SHOT + '27h-panel.png' });

  // 新建一张空地图（真实点击面板第一行按钮）
  const clickRow = async (idx) => { const r = await p.evaluate((i) => { const rr = game.ui.screen.panelRects[i]; return rr ? { x: rr.x + rr.w / 2, y: rr.y + rr.h / 2 } : null; }, idx); if (!r) { console.log('NOROW', idx); return; } await clickGui(r.x, r.y); };
  await clickRow(1); await sleep(800);
  console.log('NEW', JSON.stringify(await p.evaluate(() => { const d = xwMapsState(game, 'overworld'), s = game.ui.screen; const id = d.cur; return { cur: id, list: d.list.map(x => x.name), sMap: s.mapId, newTiles: XW.tileCount(xwWorldKey(game), xwMapDimKey(id, 'overworld')), toast: s.toast }; })));
  await p.waitForFunction(() => { const d = xwMapsState(game, 'overworld'); return XW.tileCount(xwWorldKey(game), xwMapDimKey(d.cur, 'overworld')) > 2; }, null, { timeout: 15000 }).catch(() => console.log('NEW-NOCAP'));
  console.log('NEWTILES', JSON.stringify(await p.evaluate(() => { const d = xwMapsState(game, 'overworld'); return { cur: d.cur, n: XW.tileCount(xwWorldKey(game), xwMapDimKey(d.cur, 'overworld')), drawn: game.ui.screen._tilesDrawn }; })));
  await p.screenshot({ path: SHOT + '27h-newmap.png' });

  // 重命名（真实点击“当前地图：…（点击重命名）”再输入）
  await clickRow(0); await sleep(350);
  console.log('REN-OPEN', JSON.stringify(await p.evaluate(() => ({ open: game.ui.screen.mapRenOpen, input: !!game.ui.inputBox, val: game.ui.input && game.ui.input.value }))));
  await p.keyboard.type('基地专用'); await p.keyboard.press('Enter'); await sleep(400);
  console.log('REN-DONE', JSON.stringify(await p.evaluate(() => ({ names: xwMapsState(game, 'overworld').list.map(x => x.name), open: game.ui.screen.mapRenOpen, toast: game.ui.screen.toast }))));
  await p.screenshot({ path: SHOT + '27h-renamed.png' });

  // 切回默认地图（面板第 3 行 = 第 1 张地图）
  await clickRow(2); await sleep(600);
  console.log('SWITCH', JSON.stringify(await p.evaluate(() => { const d = xwMapsState(game, 'overworld'), s = game.ui.screen; return { cur: d.cur, sMap: s.mapId, drawn: s._tilesDrawn, toast: s.toast, titleHasDefault: document.title }; })));
  await p.screenshot({ path: SHOT + '27h-back-m0.png' });

  // 切到“基地专用”（面板可点行：0=重命名 1=新建 2=非当前地图「基地专用」 3=删除）并删除：第一次只提示确认，第二次才真正删除
  await clickRow(2); await sleep(500);
  const before = await p.evaluate(() => { const d = xwMapsState(game, 'overworld'), s = game.ui.screen; return { cur: d.cur, names: d.list.map(x => x.name), rects: s.panelRects.length, toast: s.toast }; });
  console.log('CUR-NEW', JSON.stringify(before));
  const delIdx = await p.evaluate(() => { const s = game.ui.screen; return s.panelRects.length - 1; });
  await clickRow(delIdx); await sleep(350);
  console.log('DEL1', JSON.stringify(await p.evaluate(() => { const d = xwMapsState(game, 'overworld'), s = game.ui.screen; return { len: d.list.length, ask: s.mapDelAsk, cur: d.cur, toast: s.toast }; })));
  await p.screenshot({ path: SHOT + '27h-del-confirm.png' });
  await clickRow(delIdx); await sleep(450);
  console.log('DEL2', JSON.stringify(await p.evaluate(() => { const d = xwMapsState(game, 'overworld'), s = game.ui.screen, wk = xwWorldKey(game); let left = 0; for (const k of XW.tiles.keys()) if (k.includes('@')) left++; return { len: d.list.length, names: d.list.map(x => x.name), cur: d.cur, sMap: s.mapId, toast: s.toast, atTilesLeft: left, m0: XW.tileCount(wk, 'overworld'), drawn: s._tilesDrawn }; })));
  await p.screenshot({ path: SHOT + '27h-after-del.png' });

  // 保存：写进存档的 worldMeta
  await p.evaluate(async () => { await game.saveWorld(true); });
  await sleep(600);
  console.log('SAVED', JSON.stringify(await p.evaluate(async () => { const id = game.worldMeta.id, m = await DB.getWorld(id); return { xwMaps: m && m.xwMaps ? JSON.parse(JSON.stringify(m.xwMaps)) : null }; })));

  await p.keyboard.press('Escape'); await sleep(300);
  console.log('ESC1', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, panel: game.ui.screen && game.ui.screen.panel }))));
  await p.keyboard.press('Escape'); await sleep(300);
  console.log('CLOSED', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen ? game.ui.screen.constructor.name : null, maps: xwMapsState(game, 'overworld').list.map(x => x.name), cur: xwMapsState(game, 'overworld').cur }))));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
