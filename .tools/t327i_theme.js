// 20261227i 验收（一）：界面风格系统（对齐官方 TinyMC：Java 原版 / OreUI Recreation / CozyUI+）
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/opusmc_pages/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [], reqs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 300)); console.log('[pageerror]', String(e.message).slice(0, 300)); });
  p.on('request', (r) => { if (r.url().includes('uitheme-data')) reqs.push(r.url().split('/').pop()); });
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  const clickGui = async (gx, gy) => { const pos = await guiToPage(gx, gy); await p.mouse.click(pos[0], pos[1]); };

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227i', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings && game.ui.screen, null, { timeout: 240000 });
  await sleep(800);
  console.log('BOOT', JSON.stringify(await p.evaluate(() => ({ style: game.settings.uiStyle, theme: game.ui.theme(), themeApi: !!window.UITheme, dataFileLoaded: !!(window.COZYUI_IMG && window.OREUI_IMG) }))), 'reqs', JSON.stringify(reqs));

  // 打开 选项 → 视频设置（page video）
  await p.evaluate(() => { const g = game; g.ui.open(new OptionsListScreen(g, g.ui.screen, '视频设置', 'video')); });
  await sleep(600);
  const btn = async () => p.evaluate(() => { const s = game.ui.screen, ws = s.widgets || []; const i = ws.findIndex((w) => String(typeof w.label === 'function' ? w.label() : w.label).includes('界面风格')); const w = ws[i]; return w ? { i, x: w.x + w.w / 2, y: w.y + w.h / 2, label: String(typeof w.label === 'function' ? w.label() : w.label), total: ws.length } : null; });
  console.log('BTN-CLASSIC', JSON.stringify(await btn()));
  await p.screenshot({ path: SHOT + '27i-style-classic.png' });

  // 点一次：OreUI Recreation（首次需按需下载 uitheme-data.js）
  let w = await btn(); await clickGui(w.x, w.y);
  await p.waitForFunction(() => game.settings.uiStyle === 'ore' && window.UITheme && UITheme.ready('ore'), null, { timeout: 30000 });
  await sleep(1200);
  console.log('ORE', JSON.stringify(await p.evaluate(() => ({ style: game.settings.uiStyle, theme: game.ui.theme(), btnLabel: (() => { const s = game.ui.screen; const w = (s.widgets || []).find((w) => String(typeof w.label === 'function' ? w.label() : w.label).includes('界面风格')); return w ? String(typeof w.label === 'function' ? w.label() : w.label) : null; })(), merged: game.ui.img !== game.renderer.images, btnImg: !!game.ui.themeImg('button'), panel: !!game.ui.themeImg('gui_panel'), keys: Object.keys(UITheme.table('ore')).length, saved: JSON.parse(localStorage.getItem('mcjs-settings')).uiStyle }))), 'reqs', JSON.stringify(reqs));
  await p.screenshot({ path: SHOT + '27i-style-ore.png' });

  // 再点一次：CozyUI+
  w = await btn(); await clickGui(w.x, w.y);
  await p.waitForFunction(() => game.settings.uiStyle === 'cozy' && UITheme.ready('cozy'), null, { timeout: 30000 });
  await sleep(1500);
  console.log('COZY', JSON.stringify(await p.evaluate(() => ({ style: game.settings.uiStyle, theme: game.ui.theme(), merged: game.ui.img !== game.renderer.images, keys: Object.keys(UITheme.table('cozy')).length, hrButton: game.ui.hr('button'), hrInv: game.ui.hr('inventory'), anim: !!(window.COZYUI_ANIM && COZYUI_ANIM.button_hl_anim), border: UITheme.border('cozy', 'button', 8) }))));
  await p.screenshot({ path: SHOT + '27i-style-cozy.png' });

  // 回到标题画面看 CozyUI+ 主菜单
  await p.evaluate(() => { game.ui.open(new TitleScreen(game)); });
  await sleep(1200);
  await p.screenshot({ path: SHOT + '27i-cozy-title.png' });

  // 进游戏看 HUD 与背包（生存）
  await p.evaluate(() => game.createWorld('w', '123456', 'survival', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await p.evaluate(() => { const g = game; if (g.ui.screen) g.ui.screen = null; g.paused = false; g.settings.pauseOnLostFocus = false; try { g.player.inv.add(item('diamond_pickaxe')); } catch (e) {} });
  await sleep(1800);
  await p.screenshot({ path: SHOT + '27i-cozy-hud.png' });
  await p.keyboard.press('e'); await sleep(900);
  console.log('INV', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, cozy: game.ui.cozy() }))));
  await p.screenshot({ path: SHOT + '27i-cozy-inventory.png' });

  // 切到 OreUI 看背包
  await p.evaluate(() => { game.settings.uiStyle = 'ore'; game.ui.themeDirty(); if (game.ui.screen && game.ui.screen.layout) game.ui.screen.layout(); });
  await sleep(900);
  await p.screenshot({ path: SHOT + '27i-ore-inventory.png' });
  await p.evaluate(() => { game.settings.uiStyle = 'cozy'; game.ui.themeDirty(); if (game.ui.screen && game.ui.screen.layout) game.ui.screen.layout(); });
  await sleep(300);
  await p.keyboard.press('Escape'); await sleep(500);

  // 保存后刷新：选中的 CozyUI+ 开机自动接上（页面初始化 await UITheme.preload）
  await p.evaluate(() => { game.settings.uiStyle = 'cozy'; game.saveSettings(); });
  await p.reload({ waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings && game.ui.screen, null, { timeout: 240000 });
  await sleep(1200);
  console.log('RELOAD', JSON.stringify(await p.evaluate(() => ({ style: game.settings.uiStyle, theme: game.ui.theme(), ready: window.UITheme && UITheme.ready('cozy'), merged: game.ui.img !== game.renderer.images, scr: game.ui.screen && game.ui.screen.constructor.name }))));
  await p.screenshot({ path: SHOT + '27i-cozy-title-reload.png' });

  // 切回原版：贴图表必须恢复为 renderer.images 本体
  await p.evaluate(() => { game.settings.uiStyle = 'classic'; game.ui.themeDirty(); if (game.ui.screen && game.ui.screen.layout) game.ui.screen.layout(); });
  await sleep(700);
  console.log('CLASSIC-BACK', JSON.stringify(await p.evaluate(() => ({ theme: game.ui.theme(), merged: game.ui.img === game.renderer.images, btnImg: !!game.ui.themeImg('button') }))));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });