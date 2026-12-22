'use strict';
// ---------------------------------------------------------------------------
// 联机调试（连接中调试）：实时显示信令 / PeerConnection / DataChannel / 吞吐 / 延迟 / 房客列表 / 事件日志
// 快捷键默认 F9（可在 选项 → 按键绑定 → 开发者 里改），也可以从开发者调试菜单打开
// ---------------------------------------------------------------------------
class NetDebugScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '联机调试 · 连接中诊断');
    this.parent = parent || null;
    this.pauses = game.state === 'play';
    this.bgDim = 0.72; this.blurBg = true; this.titleY = 5;
    this.note = ''; this.noteAt = 0;
    this.diag = new Map();       // link -> 最近一次 diag() 结果
    this.prevStat = new Map();   // link -> {t, txB, rxB, txN, rxN}
    this.rates = new Map();      // link -> {tx: B/s, rx: B/s, txN: /s, rxN: /s}
    this.hist = [];              // 延迟历史（ms），用于画曲线
    this.lastRefresh = 0; this.refreshing = false; this.lastHist = 0;
    this.layout();
  }
  onEsc() { if (this.parent) this.game.ui.open(this.parent); else this.game.ui.close(); }
  close() { this.closed = true; }
  say(t) { this.note = String(t || ''); this.noteAt = performance.now(); }
  role() {
    const g = this.game;
    if (g.p2pHost) return 'host';
    if (g.p2pGuest) return 'guest';
    if (g.net && g.net.room) return 'server';
    return 'offline';
  }
  // 当前要监控的连接列表：[{name, link, ping, joined}]
  links() {
    const g = this.game, out = [];
    if (g.p2pHost && g.p2pHost.peers) {
      g.p2pHost.peers.forEach((p, id) => { if (p && p.link) out.push({ id: 'h:' + id, name: p.name || '房客', link: p.link, ping: p.latency, joined: !!p.joined }); });
    } else if (g.p2pGuest) {
      const G = g.p2pGuest;
      if (G.link && G.link.diag) out.push({ id: 'g', name: G.hostName || '房主', link: G.link, ping: G.latency, joined: G.state === 'joined', relay: !!G.relayGuest });
    }
    return out;
  }
  refresh() {
    if (this.refreshing) return;
    const now = performance.now();
    if (now - this.lastRefresh < 350) return;
    this.lastRefresh = now; this.refreshing = true;
    const ls = this.links();
    // 速率（同步统计）
    for (const x of ls) {
      const st = x.link.stat || {};
      const pv = this.prevStat.get(x.id);
      if (pv && now > pv.t + 50) {
        const dt = (now - pv.t) / 1000;
        this.rates.set(x.id, {
          tx: Math.max(0, (st.txB - pv.txB) / dt), rx: Math.max(0, (st.rxB - pv.rxB) / dt),
          txN: Math.max(0, (st.txN - pv.txN) / dt), rxN: Math.max(0, (st.rxN - pv.rxN) / dt),
        });
      }
      this.prevStat.set(x.id, { t: now, txB: st.txB || 0, rxB: st.rxB || 0, txN: st.txN || 0, rxN: st.rxN || 0 });
    }
    // 延迟历史
    const pings = ls.map((x) => (typeof x.ping === 'number' ? x.ping : null)).filter((v) => v !== null);
    const cur = pings.length ? Math.max(...pings) : (this.role() === 'guest' && typeof this.game.p2pGuest.latency === 'number' ? this.game.p2pGuest.latency : null);
    if (cur !== null && now - this.lastHist > 300) { this.lastHist = now; this.hist.push(cur); if (this.hist.length > 64) this.hist.shift(); }
    // 异步拿 getStats 的路径信息
    Promise.all(ls.map((x) => Promise.resolve().then(() => x.link.diag()).catch(() => null).then((d) => [x.id, d]))).then((arr) => {
      this.refreshing = false;
      if (this.closed) return;
      for (const [id, d] of arr) { if (d) this.diag.set(id, d); else this.diag.delete(id); }
    }).catch(() => { this.refreshing = false; });
  }
  layout() {
    const u = this.game.ui, w = u.w, h = u.h, gap = 3;
    const narrow = w < 330;
    const bw = narrow ? Math.floor((w - 8 - 2 * gap) / 3) : Math.floor((w - 8 - 4 * gap) / 5);
    const bh = 18, y2 = h - bh - 3, y1 = narrow ? y2 - bh - gap : y2;
    const bx = (i) => 4 + i * (bw + gap);
    const fit = (t, n) => (typeof fitText === 'function' ? fitText(t, n) : t);
    const mk = (i, y, label, fn, tip, enabled) => ({ x: bx(i), y, w: bw, h: bh, label: () => fit(typeof label === 'function' ? label() : label, bw - 4), enabled: enabled !== false, onClick: fn, tip });
    const btns = [
      mk(0, y1, '重启 ICE', () => this.actRestartIce(), ['让所有连接重新协商网络路径（ICE Restart）', '卡住、延迟突然变高时点一次，不会断开世界']),
      mk(1, y1, () => this.role() === 'host' ? '刷新公告' : '强制重连', () => this.actReconnect(), ['房主：重新向大厅公告房间，并给没连上的房客补发 offer', '房客：立刻断开重连同一个房间（修复卡住的连接）']),
      mk(2, y1, '复制诊断', () => this.actCopy(), ['把当前连接状态、统计和最近事件复制到剪贴板', '发给别人排查联机问题时用']),
    ];
    if (narrow) {
      btns.push(mk(0, y2, '清空日志', () => this.actClear(), ['清空事件日志']));
      btns.push(mk(1, y2, '刷新数据', () => { this.lastRefresh = 0; this.refresh(); }, ['立刻重新读取一次连接统计']));
      btns.push(mk(2, y2, '关闭', () => this.onEsc(), ['关闭（Esc）']));
    } else {
      btns.push(mk(3, y1, '清空日志', () => this.actClear(), ['清空事件日志']));
      btns.push(mk(4, y1, '关闭', () => this.onEsc(), ['关闭（Esc）']));
    }
    this.widgets = btns;
    this.contentTop = 18; this.contentBottom = y1 - 4;
  }
  actRestartIce() {
    const ls = this.links();
    if (!ls.length) { this.say('当前没有联机连接可以重启 ICE'); return; }
    let n = 0;
    for (const x of ls) { try { if (x.link.restartIce) { x.link.restartIce(); n++; } } catch (e) { } }
    p2pEv && p2pEv('手动触发 ICE 重启（' + n + ' 条连接）');
    this.say('已发送 ICE 重启请求（' + n + ' 条连接）');
  }
  actReconnect() {
    const g = this.game, r = this.role();
    if (r === 'host') {
      const H = g.p2pHost;
      try { if (H.msig && H.msig.updateLobby) H.msig.updateLobby(); } catch (e) { }
      let n = 0;
      try { H.peers && H.peers.forEach((p, id) => { if (!p.joined && p.lastOffer && H.sig) { H.sig(id, p.lastOffer); n++; } }); } catch (e) { }
      p2pEv && p2pEv('手动刷新房间公告 / 补发 offer（' + n + '）');
      this.say('已刷新房间公告' + (n ? ('，并给 ' + n + ' 个房客补发了 offer') : ''));
    } else if (r === 'guest') {
      const G = g.p2pGuest;
      if (!G) { this.say('不在联机房间里'); return; }
      G.rcTries = 0; G.userLeft = false;
      if (G.state === 'left') { this.say('连接已经结束，请在标题画面重新加入房间'); return; }
      p2pEv && p2pEv('手动强制重连房间');
      try { G.lost('手动重连连接', true); } catch (e) { }
      this.say('正在重连房间…');
    } else if (r === 'server') {
      this.say('服务器房间里由服务器管理连接，无法在本机重连');
    } else {
      this.say('当前不在联机房间');
    }
  }
  diagText() {
    const g = this.game, now = Date.now();
    const out = {
      at: new Date(now).toISOString(), version: (typeof VERSION !== 'undefined' ? VERSION : ''), role: this.role(),
      room: g.p2pHost ? g.p2pHost.code : (g.p2pGuest ? g.p2pGuest.code : (g.net && g.net.room ? g.net.room.code || '' : '')),
      sigMode: g.p2pHost ? g.p2pHost.sigMode : (g.p2pGuest ? g.p2pGuest.sigMode : ''),
      state: g.p2pGuest ? g.p2pGuest.state : (g.p2pHost ? g.p2pHost.state : ''),
      rcTries: g.p2pGuest ? g.p2pGuest.rcTries : undefined,
      fps: g.fps, tps: g.tps, ua: navigator.userAgent, online: navigator.onLine,
      links: this.links().map((x) => {
        const d = this.diag.get(x.id) || null, r = this.rates.get(x.id) || null;
        return { name: x.name, joined: x.joined, ping: x.ping, rates: r, diag: d };
      }),
      events: (typeof P2P_LOG !== 'undefined' ? P2P_LOG : []).slice(-60).map((e) => new Date(e.t).toISOString().slice(11, 19) + ' ' + e.s),
    };
    return JSON.stringify(out, null, 1);
  }
  async actCopy() {
    const txt = this.diagText();
    try {
      const ok = await copyText(txt);
      this.say(ok ? '诊断信息已复制到剪贴板' : '复制失败（浏览器不允许剪贴板）');
    } catch (e) { this.say('复制失败：' + (e && e.message || e)); }
  }
  actClear() {
    if (typeof P2P_LOG !== 'undefined') P2P_LOG.length = 0;
    this.hist.length = 0;
    this.say('事件日志已清空');
  }
  fmtBps(v) {
    if (v == null || !isFinite(v)) return '—';
    if (v < 1024) return Math.round(v) + ' B/s';
    if (v < 1048576) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB/s';
    return (v / 1048576).toFixed(2) + ' MB/s';
  }
  fmtKB(v) { v = v || 0; return v < 1048576 ? (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB' : (v / 1048576).toFixed(2) + ' MB'; }
  drawExtra(ui) {
    const g = this.game, c = ui.ctx, w = ui.w, h = ui.h, s = g.settings;
    this.refresh();
    const role = this.role();
    const roleCN = { host: '本地联机 · 房主', guest: '本地联机 · 房客', server: '服务器房间', offline: '未在联机' }[role];
    const now = performance.now();
    // 顶栏（标题由 MenuScreen 统一画在顶部；这里只提示角色）
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(3, this.contentTop - 1, w - 6, this.contentBottom - this.contentTop + 1);
    Font.draw(c, fitText('当前：' + roleCN, w - 12), 6, this.contentTop + 0.5, '#FFFF80', false);
    const L = [], R = [];
    if (role === 'offline' || role === 'server') {
      if (role === 'offline') {
        L.push(['当前不在本地联机房间里', '#A0A0A0']);
        L.push(['这是联机调试面板：会在房主 / 房客联机时实时显示连接状态', '#8899AA']);
        L.push(['信令服务器：', '#FFFFFF']);
        try { const tw = (typeof p2pTinyWsUrl === 'function' && p2pTinyWsUrl()); if (tw) L.push(['  · ' + tw + '（TinyMC，兼中转）', '#A0C8FF']); } catch (e) { }
        try { for (const u of p2pMqttUrls) L.push(['  · ' + u, '#A0C8FF']); } catch (e) { }
        L.push(['网络：' + (navigator.onLine ? '已连接' : '离线') + '  ·  ICE 服务器：' + ((typeof p2pIceNow === 'function' && (p2pIceNow().iceServers || []).length) || 0) + ' 个', '#C8D4E0']);
        try { if (localStorage.getItem('omc_ice')) L.push(['ICE 配置：使用自定义（omc_ice）', '#A0C8FF']); } catch (e) { }
        L.push(['可以在多人游戏 → 创建房间后回来查看数据', '#8899AA']);
      } else {
        L.push(['服务器房间：由中继服务器转发', '#A0A0A0']);
        L.push(['房主：' + (g.net.room.owner || '?'), '#FFFFFF']);
        L.push(['房间码：' + (g.net.room.code || '?') + '  ·  人数：' + ((g.net.room.players && g.net.room.players.length) || '?'), '#FFFFFF']);
        try { if (g.net.ws) L.push(['连接：' + ({ 0: '连接中', 1: '已连接', 2: '断开中', 3: '已断开' }[g.net.ws.readyState] || g.net.ws.readyState), '#C8D4E0']); } catch (e) { }
      }
    } else {
      const ls = this.links();
      const roomCode = role === 'host' ? g.p2pHost.code : g.p2pGuest.code;
      const sigMode = role === 'host' ? g.p2pHost.sigMode : g.p2pGuest.sigMode;
      L.push(['房间 ' + roomCode + '  ·  ' + (sigMode === 'http' ? 'HTTP 信令（兜底）' : sigMode === 'mqtt' ? '公共 MQTT 信令' : (sigMode || '连接中')), '#FFFFFF']);
      if (role === 'guest') {
        const G = g.p2pGuest;
        const stCN = { connecting: '连接中…', joined: '已进入房间', left: '已断开', reconnecting: '自动重连中…' }[G.state] || G.state;
        L.push(['状态：' + stCN + (G.rcTries ? '（第 ' + G.rcTries + '/3 次）' : '') + '  ·  房主：' + (G.hostName || '?'), G.state === 'joined' ? '#7CFC5A' : '#FFB060']);
      } else {
        const pn = g.p2pHost.peers ? g.p2pHost.peers.size : 0;
        L.push(['房间状态：' + (g.p2pHost.state || '?') + '  ·  已连接房客：' + pn + '  ·  延迟采样每 5 秒', '#C8D4E0']);
      }
      if (!ls.length) L.push(['还没有建立数据通道（等房客加入，或房客正在握手）', '#A0A0A0']);
      let idx = 0;
      for (const x of ls) {
        const d = this.diag.get(x.id), r = this.rates.get(x.id), st = x.link.stat || {};
        if (idx > 0) L.push(['— ' + x.name + ' —', '#8899AA']);
        if (idx === 0) L.push(['对端：' + x.name + (x.joined ? '' : '（未完成加入）'), '#FFFFFF']);
        const chan = d ? ('主通道 ' + d.dc + ' · bulk ' + d.bulk) : ('主通道 ' + (x.link.dc ? x.link.dc.readyState : '无') + ' · bulk ' + (x.link.bulk ? x.link.bulk.readyState : '无'));
        L.push([chan + '  ·  ICE ' + ((d && (d.pc || d.ice)) || '—'), (d && d.dc === 'open') ? '#7CFC5A' : '#FFB060']);
        if (d && d.selected) {
          const pair = d.pair || {};
          L.push(['路径：' + d.selected.local + ' → ' + d.selected.remote + ' (' + d.selected.proto + ')' + (pair.rtt != null ? '  RTT ' + pair.rtt + 'ms' : '') + (pair.outBitrate ? '  ' + pair.outBitrate + 'kbps' : ''), '#A8D8FF']);
        } else if (x.relay) L.push(['路径：中继服务器', '#A8D8FF']);
        else L.push(['路径：协商中…（ICE ' + ((d && d.ice) || '—') + '）', '#A8A8A8']);
        const pingTxt = typeof x.ping === 'number' ? x.ping + 'ms' : '—';
        const hi = this.hist.length ? Math.max(...this.hist) : 0, lo = this.hist.length ? Math.min(...this.hist) : 0;
        L.push(['延迟 ' + pingTxt + (this.hist.length ? '  (最近 高 ' + hi + ' / 低 ' + lo + ' 毫秒)' : ''), (typeof x.ping === 'number' && x.ping > 200) ? '#FF8A7A' : '#C8F0C0']);
        const tx = r ? r.tx : 0, rx = r ? r.rx : 0;
        L.push(['收发速率：↑ ' + this.fmtBps(tx) + '  ↓ ' + this.fmtBps(rx) + (r ? '  (' + Math.round(r.txN) + '/' + Math.round(r.rxN) + ' 包每秒)' : ''), '#E8E8E8']);
        L.push(['累计：发 ' + (st.txN || 0) + ' 包 ' + this.fmtKB(st.txB) + ' · 收 ' + (st.rxN || 0) + ' 包 ' + this.fmtKB(st.rxB), '#B8C4D0']);
        if (st.txBN || st.rxBN) L.push(['其中 bulk 通道：发 ' + this.fmtKB(st.txBB) + ' · 收 ' + this.fmtKB(st.rxBB), '#98A8B8']);
        const wait = d ? d.backlog : x.link.backlog();
        const waitKB = Math.round(wait / 1024);
        L.push(['待发队列：' + this.fmtKB(wait) + '  ·  通道上限 ' + Math.round((d ? d.maxSize : x.link.maxSize()) / 1024) + 'KB  ·  无包 ' + ((d && d.idle != null) ? d.idle : '—') + 'ms', wait > 262144 ? '#FFB060' : '#B8C4D0']);
        if (g.p2pHost) {
          for (const p of g.p2pHost.peers.values()) if (p.joined) {
            const pinger = p.latency != null ? p.latency + 'ms' : '—';
            R.push(['· ' + (p.name || '房客') + '  ' + pinger + (p.dimWait ? '  (切维度中)' : ''), '#C8E8D0']);
          }
        }
        idx++;
      }
      if (ls.length > 1) L.push(['（多条连接只显示每条的汇总；速率取第一条）', '#788898']);
    }
    R.push(['最近事件：', '#FFFF80']);
    const evs = (typeof P2P_LOG !== 'undefined' ? P2P_LOG : []).slice(-40);
    for (const e of evs) {
      const d = new Date(e.t), ts = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0');
      R.push([ts + ' ' + e.s, '#C8D0D8']);
    }
    if (!evs.length) R.push(['（暂无事件）', '#8899AA']);
    // 排布：宽屏两栏，窄屏一栏（右栏事件放到下半部分）
    const wide = w >= 350, top = this.contentTop + 1, lh = 10.5;
    const colL = 8, colR = wide ? Math.floor(w / 2) + 2 : 8;
    const maxL = wide ? Math.floor((w - 24) / 2) - 4 : (w - 16);
    const maxR = wide ? Math.floor((w - 24) / 2) - 6 : (w - 16);
    let y = top + 11;
    const drawCol = (arr, x, maxW, y0, yMax) => {
      let yy = y0;
      for (const [t, col] of arr) { if (yy > yMax) break; Font.draw(c, fitText(t, maxW), x, yy, col, false); yy += lh; }
      return yy;
    };
    const bottom = this.contentBottom;
    if (wide) {
      const yEnd = drawCol(L, colL, maxL, y, bottom);
      drawCol(R, colR, maxR, y, bottom);
      // 延迟曲线画在左栏底部（有空间时）
      this.drawGraph(c, colL, Math.max(y, bottom - 25), maxL, 22);
    } else {
      const mid = Math.min(bottom, y + Math.max(60, Math.floor((bottom - y) * 0.56)));
      drawCol(L, colL, maxL, y, mid);
      drawCol(R, colR, maxR, mid + 2, bottom);
    }
    // 提示条
    if (this.note && now - this.noteAt < 6000) {
      const tw = Font.width(this.note) + 6, tx = Math.max(2, Math.min(w - tw - 2, Math.floor(w / 2 - tw / 2))), ty = bottom - 10;
      c.fillStyle = 'rgba(20,40,60,0.85)'; c.fillRect(tx, ty - 1, tw, 10);
      Font.draw(c, this.note, tx + 3, ty, '#B8F0FF', false);
    }
  }
  drawGraph(c, x, y, w, h) {
    if (this.hist.length < 2 || w < 60) return;
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x, y, w, h);
    c.strokeStyle = 'rgba(160,180,200,0.35)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    const hist = this.hist, n = hist.length, maxV = Math.max(50, Math.max(...hist) * 1.15), minV = 0;
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const px = x + 2 + (w - 4) * (i / Math.max(1, n - 1)), py = y + h - 2 - (h - 4) * ((hist[i] - minV) / (maxV - minV));
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.strokeStyle = '#7CFC9A'; c.lineWidth = 1; c.stroke();
    Font.draw(c, '延迟曲线 最高 ' + Math.round(Math.max(...hist)) + 'ms', x + 3, y + 1, '#A8C8B0', false);
  }
}
if (typeof window !== 'undefined') window.NetDebugScreen = NetDebugScreen;