// 20261227e 验收：世界地图续作（出生点/死亡点自动标记、路标操作菜单、洞穴层高跟随玩家、N 键路标管理）
const { chromium } = require('/opt/vm/preinstall/npm-global/lib/node_modules/playwright');
const fs = require('fs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = '/home/user/Doubao/chats/38455320018610434/opusmc_pages/验收截图/';
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/local/bin/chromium', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox', '--disable-dev-shm-usage'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 } });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => { errs.push(String(e.message).slice(0, 300)); console.log('[pageerror]', String(e.message).slice(0, 300)); });
  const clearPause = async () => { await p.evaluate(() => { if (game.ui.screen && /Pause/.test(String(game.ui.screen.constructor && game.ui.screen.constructor.name))) game.ui.screen = null; game.paused = false; }); };
  const guiToPage = async (gx, gy) => p.evaluate(([x, y]) => { const ui = game.ui, r = ui.canvas.getBoundingClientRect(), m = ui.ctx.getTransform(); const k = (r.width / ui.canvas.width) * m.a; return [r.left + x * k, r.top + y * k]; }, [gx, gy]);
  const clickGui = async (gx, gy, button) => { const pos = await guiToPage(gx, gy); await p.mouse.click(pos[0], pos[1], { button: button || 'left' }); };
  const labels = async () => p.evaluate(() => { const s = game.ui.screen; if (!s || !s.rows) return null; return s.rows.flat().map(o => String(typeof o.label === 'function' ? o.label() : o.label)); });

  await p.goto('http://127.0.0.1:8123/index.html?i=20261227e', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.waitForFunction(() => window.game && game.ui && game.settings, null, { timeout: 240000 });
  console.log('VER', JSON.stringify(await p.evaluate(() => ({ parts: [...document.querySelectorAll('script[src]')].map(s => s.src.split('/').pop()).filter(s => s.includes('pages-part')), auto: game.settings.wmShowAuto, cf: game.settings.wmCaveFollow, fn: typeof WorldMapScreen.prototype.openWpMenu + '/' + typeof WorldMapScreen.prototype.toggleCaveFollow + '/' + typeof WorldMapScreen.prototype.openRename }))));

  await p.evaluate(() => game.createWorld('w', '123456', 'creative', false, { worldType: 'normal' }));
  await p.waitForFunction(() => game.state === 'play' && game.player && game.world, null, { timeout: 180000 });
  await sleep(600); await clearPause();
  await p.evaluate(() => { const g = game; g.settings.pauseOnLostFocus = false; const pcx = Math.floor(g.player.pos[0] / 16), pcz = Math.floor(g.player.pos[2] / 16); for (let a = -5; a <= 5; a++) for (let bb = -5; bb <= 5; bb++) { try { g.loadChunk(pcx + a, pcz + bb); } catch (e) { } } });
  await sleep(3500);

  // 注入一个“上次死亡点”，并把视角缩放到 1.5 像素/格
  await p.evaluate(() => { const P = game.player; game.lastDeath = { dim: 'overworld', pos: [Math.floor(P.pos[0]) + 12, Math.floor(P.pos[1]) - 2, Math.floor(P.pos[2]) + 9], at: Date.now() }; });
  await clearPause(); await sleep(200);
  await p.keyboard.press('F7'); await sleep(900);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 1.5; s.cx = game.player.pos[0] + 4; s.cz = game.player.pos[2] + 3; });
  await sleep(500);
  const auto1 = await p.evaluate(() => { const s = game.ui.screen; return { scr: s.constructor.name, drawn: s._wpsDrawn.map(k => ({ n: k.wp.name, auto: k.wp.auto || null, x: Math.round(k.x), y: Math.round(k.y), col: k.wp.color })), spawn: (game.worldMeta && game.worldMeta.spawn) || null, ld: game.lastDeath && game.lastDeath.pos, caveFollow: s.caveFollow }; });
  console.log('AUTO', JSON.stringify(auto1));
  await p.screenshot({ path: SHOT + '27e-auto.png' });

  // 悬停死亡点 → tooltip
  const dpos = await p.evaluate(() => { const k = game.ui.screen._wpsDrawn.find(k => k.wp.auto === 'death'); return k ? { x: k.x, y: k.y } : null; });
  if (dpos) { const pg = await guiToPage(dpos.x, dpos.y); await p.mouse.move(pg[0], pg[1]); await sleep(250); }
  await p.screenshot({ path: SHOT + '27e-death-tooltip.png' });

  // 点击死亡点 → 只有 居中查看 / 复制坐标（自动标记不能改名删除）
  if (dpos) { await clickGui(dpos.x, dpos.y); await sleep(300); }
  console.log('DEATH-MENU', JSON.stringify(await p.evaluate(() => ({ items: game.ui.screen.menu && game.ui.screen.menu.items, rects: (game.ui.screen.menuRects || []).map(r => r.id) }))));
  await p.screenshot({ path: SHOT + '27e-death-menu.png' });
  // 点「复制坐标」
  const rc = await p.evaluate(() => { const r = game.ui.screen.menuRects.find(r => r.id === 'wp:copy'); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; });
  if (rc) { await clickGui(rc.x, rc.y); await sleep(300); }
  console.log('DEATH-COPY', JSON.stringify(await p.evaluate(() => ({ toast: game.ui.screen.toast, menu: game.ui.screen.menu }))));

  // 正常路标 + 点击菜单（含 居中/复制/传送/改名/删除）
  const wpcnt0 = await p.evaluate(() => { const P = game.player; const A = Waypoints.all(game); A.push({ name: '矿洞', pos: [Math.floor(P.pos[0]) - 8, Math.floor(P.pos[1]) - 12, Math.floor(P.pos[2]) - 6], dim: 'overworld', color: '#55FFFF' }); const B = Waypoints.all(game); B.push({ name: '待删', pos: [Math.floor(P.pos[0]) + 14, Math.floor(P.pos[1]) - 5, Math.floor(P.pos[2]) - 10], dim: 'overworld', color: '#55FF55' }); XW.flush(); return A.length; });
  await sleep(400);
  const wpos = await p.evaluate(() => { const k = game.ui.screen._wpsDrawn.find(k => k.wp.name === '矿洞'); return k ? { x: k.x, y: k.y } : null; });
  if (wpos) { await clickGui(wpos.x, wpos.y); await sleep(300); }
  console.log('WP-MENU', JSON.stringify(await p.evaluate(() => ({ items: game.ui.screen.menu && game.ui.screen.menu.items, rects: (game.ui.screen.menuRects || []).map(r => r.id), n: Waypoints.all(game).length }))));
  await p.screenshot({ path: SHOT + '27e-wp-menu.png' });

  // 改名
  const rr = await p.evaluate(() => { const r = game.ui.screen.menuRects.find(r => r.id === 'wp:rename'); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; });
  if (rr) { await clickGui(rr.x, rr.y); await sleep(400); }
  console.log('REN-OPEN', JSON.stringify(await p.evaluate(() => ({ open: game.ui.screen.renOpen, input: !!game.ui.inputBox, val: game.ui.input && game.ui.input.value, sel: game.ui.input ? [game.ui.input.selectionStart, game.ui.input.selectionEnd] : null }))));
  await p.screenshot({ path: SHOT + '27e-rename.png' });
  await p.keyboard.type('地下基地'); await p.keyboard.press('Enter'); await sleep(400);
  console.log('REN-DONE', JSON.stringify(await p.evaluate(() => ({ names: Waypoints.all(game).map(w => w.name), open: game.ui.screen.renOpen, toast: game.ui.screen.toast, inputBox: !!game.ui.inputBox }))));

  // 居中查看
  const w2 = await p.evaluate(() => { const k = game.ui.screen._wpsDrawn.find(k => k.wp.name === '地下基地'); return k ? { x: k.x, y: k.y } : null; });
  if (w2) { await clickGui(w2.x, w2.y); await sleep(300); const rg = await p.evaluate(() => { const r = game.ui.screen.menuRects.find(r => r.id === 'wp:goto'); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; }); if (rg) { await clickGui(rg.x, rg.y); await sleep(300); } }
  console.log('GOTO', JSON.stringify(await p.evaluate(() => { const s = game.ui.screen; const w = Waypoints.all(game).find(w => w.name === '地下基地'); return { cx: Math.round(s.cx), cz: Math.round(s.cz), wp: w ? [w.pos[0], w.pos[2]] : null, toast: s.toast }; })));

  // 删除「待删」
  await p.evaluate(() => { const s = game.ui.screen; const w = Waypoints.all(game).find(w => w.name === '待删'); if (w) s.openWpMenu(w, 100, 100); });
  await sleep(150);
  const rd = await p.evaluate(() => { const r = game.ui.screen.menuRects.find(r => r.id === 'wp:del'); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; });
  if (rd) { await clickGui(rd.x, rd.y); await sleep(300); }
  console.log('DEL', JSON.stringify(await p.evaluate(() => ({ names: Waypoints.all(game).map(w => w.name), toast: game.ui.screen.toast }))));

  // N 键：路标管理界面
  await p.keyboard.press('n'); await sleep(500);
  console.log('N-KEY', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name, parent: game.ui.screen && game.ui.screen.parent && game.ui.screen.parent.constructor.name }))));
  await p.screenshot({ path: SHOT + '27e-wpscreen.png' });
  await p.keyboard.press('Escape'); await sleep(500);
  console.log('N-BACK', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen && game.ui.screen.constructor.name }))));
  await clearPause(); await sleep(200); await p.keyboard.press('F7'); await sleep(800);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 1.5; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; }); await sleep(400);

  // 洞穴模式层高跟随玩家
  await p.evaluate(() => { game.player.pos[1] = Math.max(20, game.player.pos[1] - 26); game.player.vel = [0, 0, 0]; });
  await sleep(200);
  await p.keyboard.press('o'); await sleep(1200);
  const cv1 = await p.evaluate(() => ({ cave: game.ui.screen.cave, follow: game.ui.screen.caveFollow, y: game.ui.screen.caveY, py: game.player.pos[1] + (game.world.minY || 0), drawn: game.ui.screen._tilesDrawn }));
  await p.evaluate(() => { game.player.pos[1] = Math.max(12, game.player.pos[1] - 12); });
  await sleep(500);
  const cv2 = await p.evaluate(() => ({ follow: game.ui.screen.caveFollow, y: game.ui.screen.caveY, py: game.player.pos[1] + (game.world.minY || 0) }));
  await p.keyboard.press(']'); await sleep(300);
  const cv3 = await p.evaluate(() => ({ follow: game.ui.screen.caveFollow, y: game.ui.screen.caveY, toast: game.ui.screen.toast }));
  console.log('CAVE-FOLLOW', JSON.stringify({ cv1, cv2, cv3 }));
  await p.screenshot({ path: SHOT + '27e-cave-follow.png' });
  // 洞穴面板
  await p.evaluate(() => { game.ui.screen.panel = 'cave'; }); await sleep(200); await p.screenshot({ path: SHOT + '27e-cave-panel.png' });
  await p.evaluate(() => { game.ui.screen.panel = null; });
  await p.keyboard.press('o'); await sleep(200);

  // 操作说明面板
  await p.evaluate(() => { game.ui.screen.panel = 'help'; }); await sleep(200); await p.screenshot({ path: SHOT + '27e-help.png' });
  await p.evaluate(() => { game.ui.screen.panel = null; });

  // 设置页：新增两项
  await p.keyboard.press('c'); await sleep(200);
  await clickGui(15, 15); await sleep(500);
  const lbs = await labels();
  console.log('SETTINGS', JSON.stringify({ scr: await p.evaluate(() => game.ui.screen.constructor.name), hasAuto: lbs.some(x => x.includes('显示出生点与死亡点')), hasCave: lbs.some(x => x.includes('洞穴模式层高跟随玩家')), n: lbs.length }));
  await p.screenshot({ path: SHOT + '27e-settings.png' });
  // 关掉自动标记 → 返回地图应看不到 spawn/death
  const hit = await p.evaluate(() => { const s = game.ui.screen; const lb = (o) => String(typeof o.label === 'function' ? o.label() : o.label); const w = s.widgets.find(o => o !== s.doneBtn && lb(o).includes('显示出生点与死亡点')); return w ? { x: w.x + w.w / 2, y: w.y + w.h / 2, label: lb(w) } : null; });
  if (hit) { await clickGui(hit.x, hit.y); await sleep(300); }
  console.log('AUTO-OFF', JSON.stringify(await p.evaluate(() => ({ setting: game.settings.wmShowAuto }))));
  await p.keyboard.press('Escape'); await sleep(500);
  await p.evaluate(() => { const s = game.ui.screen; s.ppb = 1.5; s.cx = game.player.pos[0]; s.cz = game.player.pos[2]; }); await sleep(400);
  console.log('AUTO-OFF-DRAWN', JSON.stringify(await p.evaluate(() => game.ui.screen._wpsDrawn.map(k => ({ n: k.wp.name, auto: k.wp.auto || null })))));
  await p.screenshot({ path: SHOT + '27e-auto-off.png' });
  await p.evaluate(() => { game.settings.wmShowAuto = true; game.saveSettings(); }); await sleep(300);

  // 关掉地图
  await p.keyboard.press('Escape'); await sleep(500);
  console.log('CLOSE', JSON.stringify(await p.evaluate(() => ({ scr: game.ui.screen ? game.ui.screen.constructor.name : null, state: game.state }))));
  console.log('ERRS', JSON.stringify(errs));
  await b.close();
})().catch((e) => { console.error('FAIL', e); process.exit(1); });