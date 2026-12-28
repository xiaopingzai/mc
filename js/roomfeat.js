'use strict';
// ---------------------------------------------------------------------------
// 20261223a：定位栏 + TinyMC 非经典房间专属功能（世界大厅/房间收音机/房间语音）
//           + 开发者调试「玩家管理」「方块标记 / 方块标题」
// 只在原有类上做原型包装，不修改 p2p 二进制处理主流程。
// ---------------------------------------------------------------------------
(function () {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function fitTextC(c, text, maxW, size) {
    text = String(text == null ? '' : text);
    if (typeof fitText === 'function') return fitText(text, maxW, size);
    return text;
  }
  function tinySigMode(g) {
    const H = g && g.p2pHost, G = g && g.p2pGuest;
    return !!((H && H.sigMode === 'ws') || (G && G.sigMode === 'ws'));
  }
  function localName(g) {
    try {
      if (typeof Account !== 'undefined' && Account && Account.loggedIn && Account.name) return String(Account.name);
    } catch (e) {}
    return (g && g.playerName) || 'Steve';
  }
  function markKeyList(g) {
    const s = g.settings;
    if (!Array.isArray(s.blockMarks)) s.blockMarks = [];
    return s.blockMarks;
  }

  // =========================================================================
  // 1. 定位栏（原版 26.3 LocatorBar：与经验条同一个位置，快捷栏正上方 182×5）
  // 原版依据：mc26.3-client.jar
  //   net/minecraft/client/gui/contextualbar/LocatorBar.class / ContextualBar.class
  //   assets/minecraft/waypoint_style/default.json
  //   assets/minecraft/textures/gui/sprites/hud/locator_bar*.png
  // =========================================================================
  const LOC_BG_COLS = [
    [null,'#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110',null],
    ['#0e1110','#2d4820','#38502f','#2b4123','#263723','#283628','#283628','#263723','#2b4123','#38502f','#2d4820','#0e1110'],
    ['#0e1110','#416032','#335028','#30482a','#192e17','#142318','#142318','#192e17','#30482a','#335028','#416032','#0e1110'],
    ['#0e1110','#39552a','#32482a','#263921','#2a3d25','#263328','#263328','#2a3d25','#263921','#32482a','#39552a','#0e1110'],
    [null,'#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110','#0e1110',null],
  ];
  // 原版 locator_bar_dot/default_0..3.png 的 9×9 像素（K 黑边，b/e/W 是灰度，按玩家颜色相乘）
  const LOC_DOT_PAT = [
    ['.........','..KKKKK..','.KbeebK.','.KeWWWeK.','.KeWWWeK.','.KeWWWeK.','.KbeebK.','..KKKKK..','.........'],
    ['.........','...KKK...','..KbbbK..','.KbWWWbK.','.KbWWWbK.','.KbWWWbK.','..KbbbK..','...KKK...','.........'],
    ['.........','.........','...KKK...','..KWWWK..','..KWWWK..','..KWWWK..','...KKK...','.........','.........'],
    ['.........','.........','.........','...KbK...','...bWb...','...KbK...','.........','.........','.........'],
  ];
  const LOC_DOT_GRAY = { K: 0, b: 188, e: 224, W: 255 };
  // 原版 locator_bar_arrow_up/down.png：7×5 两帧，箭头上下浮动 1 像素
  const LOC_ARROW_PAT = {
    up: [
      ['.......','..KKK..','.KWWWK.','KWWWWWK','KKKKKKK'],
      ['..KKK..','.KWWWK.','KWWWWWK','KKKKKKK','.......'],
    ],
    down: [
      ['KKKKKKK','KWWWWWK','.KWWWK.','..KKK..','.......'],
      ['.......','KKKKKKK','KWWWWWK','.KWWWK.','..KKK..'],
    ],
  };
  function locatorStripHash(s) { // Java String.hashCode，用于给没有指定颜色的玩家生成原版式标识色
    let h = 0; s = String(s == null ? '' : s);
    for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0;
    return h;
  }
  const _locColorCache = new Map();
  function locatorPlayerColor(seed, given) {
    if (Array.isArray(given) && given.length >= 3 && given.slice(0, 3).every(v => Number.isFinite(+v))) return [+given[0] & 255, +given[1] & 255, +given[2] & 255];
    if (typeof given === 'string' && /^#?[0-9a-f]{6}$/i.test(given)) { const n = parseInt(given.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    const key = String(seed == null ? '' : seed);
    const hit = _locColorCache.get(key); if (hit) return hit;
    const h = locatorStripHash(key) & 0xFFFFFF;
    const r = (h >> 16) & 255, g = (h >> 8) & 255, b = h & 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let col;
    if (d === 0) col = [230, 230, 230];
    else {
      // 原版 ARGB.setBrightness(颜色, 0.9)：改 HSV 的 V=0.9（最亮 230）
      let hue;
      if (mx === r) hue = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (mx === g) hue = (2 + (b - r) / d) / 6;
      else hue = (4 + (r - g) / d) / 6;
      const sat = d / mx, v = 0.9;
      const i = Math.floor(hue * 6), f = hue * 6 - i, p = v * (1 - sat), q = v * (1 - f * sat), t = v * (1 - (1 - f) * sat);
      let rr, gg, bb;
      switch (i % 6) {
        case 0: rr = v; gg = t; bb = p; break;
        case 1: rr = q; gg = v; bb = p; break;
        case 2: rr = p; gg = v; bb = t; break;
        case 3: rr = p; gg = q; bb = v; break;
        case 4: rr = t; gg = p; bb = v; break;
        default: rr = v; gg = p; bb = q;
      }
      col = [Math.round(rr * 255), Math.round(gg * 255), Math.round(bb * 255)];
    }
    _locColorCache.set(key, col);
    return col;
  }
  const Locator = {
    enabled(g) {
      if (!g || g.state !== 'play' || !g.player) return false;
      const H = g.p2pHost, G = g.p2pGuest, N = g.net;
      if (!(H || G || (N && N.connected))) return false;
      if (g.gameRules && g.gameRules.locator_bar === false) return false;
      if (H && H.locatorBar === false) return false;
      if (G && G.locatorBar === false) return false;
      return true;
    },
    // 返回 [{name,color,pos,dim,dist,dist3,ang,dy}]，ang 以屏幕正前方为 0，右侧为正（弧度）
    list(g) {
      const p = g.player, out = [];
      const dim = (p && p.dim) || 0;
      const px = p.pos[0], py = p.pos[1], pz = p.pos[2];
      const yaw = p.yaw || 0;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      const add = (name, color, pos, d, extra) => {
        if (!pos || !Number.isFinite(pos[0])) return;
        if (extra && extra.dim !== undefined && extra.dim !== dim) return;
        const dx = pos[0] - px, dz = pos[2] - pz;
        const dist = Math.hypot(dx, dz), dy = pos[1] - py;
        if (dist < 0.2 && Math.abs(dy) < 0.2) return;
        const f = dx * fx + dz * fz, r = dx * rx + dz * rz;
        const nm = name || '玩家';
        const seed = (extra && extra.seed) || nm;
        out.push({ name: nm, color: locatorPlayerColor(seed, color), pos, dist, dist3: Math.hypot(dx, dy, dz), ang: Math.atan2(r, f), dy, isHost: !!(extra && extra.host) });
      };
      const H = g.p2pHost, G = g.p2pGuest, N = g.net;
      if (H) {
        for (const pr of H.peers.values()) {
          if (!pr || !pr.joined) continue;
          const av = pr.avatar || (H.avatarOf && H.avatarOf(pr));
          const ws = g.worldMeta && g.worldMeta.guests && g.worldMeta.guests[String(pr.name || '').toLowerCase()];
          const pos = (av && av.pos) || (ws && ws.pos);
          const d = (av && av.dim) !== undefined ? av.dim : ws && ws.dim;
          add(pr.name || '玩家', pr.waypointColor || (av && av.waypointColor) || pr.color, pos, d, { host: false, seed: pr.name || pr.id });
        }
      }
      if (G) {
        const hostName = (G.info && G.info.hostName) || (G.room && G.room.host) || '房主';
        const ents = g.entities || [];
        let hostAv = null;
        for (const e of ents) {
          if (!e || e.dead) continue;
          if (e.type === 'player') {
            if (e.isHost || e.p2pPeer === 'host' || e.name === hostName) { hostAv = e; continue; }
            add(e.name || '玩家', e.waypointColor || e.color, e.pos, e.dim !== undefined ? e.dim : dim, { seed: e.name || e.p2pPeer });
          }
        }
        if (hostAv) add(hostName, hostAv.waypointColor || hostAv.color, hostAv.pos, hostAv.dim !== undefined ? hostAv.dim : dim, { host: true, seed: hostName });
      }
      if (N && N.connected) {
        const map = N.ents || N.players || null;
        const seen = new Set();
        const each = (e) => {
          if (!e || e === g.player || e.type === 'player' && e.self) return;
          if (e.dead) return;
          const nm = e.name || e.username || e.uuid || '';
          if (!nm || seen.has(nm)) return;
          seen.add(nm);
          if (g.playerName && nm === g.playerName) return;
          const pos = e.pos || e.pps;
          add(nm, e.waypointColor || e.color, pos, e.dim !== undefined ? e.dim : dim, { seed: e.name || e.uuid || nm });
        };
        if (Array.isArray(map)) map.forEach(each);
        else if (map && typeof map.values === 'function') for (const e of map.values()) each(e);
      }
      return out;
    },
    // 原版 ContextualInfo 优先级：有路标时优先定位栏，但骑马跳跃条 / 刚获得经验 100 tick 内优先显示经验条/跳跃条
    isActive(g, list) {
      if (!Locator.enabled(g)) return false;
      const p = g.player;
      if (!p.creative && p.vehicle && (p.vehicle.jumpStr || p.vehicle.dashCd !== undefined)) return false;
      if (!p.creative && Number.isFinite(g._xpShownTick)) {
        const dt = (g.tickCount | 0) - g._xpShownTick;
        if (dt >= 0 && dt < 100) return false;
      }
      const arr = list || Locator.list(g);
      return arr.length > 0;
    },
    _bg: null,
    _dotCache: new Map(),
    _arrowCache: new Map(),
    bgCanvas() {
      if (this._bg) return this._bg;
      const cv = document.createElement('canvas'); cv.width = 182; cv.height = 5;
      const x = cv.getContext('2d');
      for (let dx = 0; dx < 182; dx++) {
        const sx = dx < 5 ? dx : dx >= 177 ? 7 + (dx - 177) : 5; // 九宫格：左右各 5 像素固定，中间 2 像素拉伸到 172
        for (let y = 0; y < 5; y++) {
          const col = LOC_BG_COLS[y][sx];
          if (!col) continue;
          x.fillStyle = col; x.fillRect(dx, y, 1, 1);
        }
      }
      return (this._bg = cv);
    },
    dotCanvas(frame, color) {
      const r = color[0] | 0, g = color[1] | 0, b = color[2] | 0;
      const key = frame + ':' + r + ',' + g + ',' + b;
      const hit = this._dotCache.get(key); if (hit) return hit;
      const cv = document.createElement('canvas'); cv.width = 9; cv.height = 9;
      const x = cv.getContext('2d');
      const pat = LOC_DOT_PAT[frame] || LOC_DOT_PAT[0];
      for (let y = 0; y < 9; y++) for (let px = 0; px < 9; px++) {
        const ch = pat[y][px]; if (ch === '.') continue;
        const v = LOC_DOT_GRAY[ch];
        x.fillStyle = 'rgb(' + Math.round(v * r / 255) + ',' + Math.round(v * g / 255) + ',' + Math.round(v * b / 255) + ')';
        x.fillRect(px, y, 1, 1);
      }
      if (this._dotCache.size > 64) this._dotCache.clear();
      this._dotCache.set(key, cv);
      return cv;
    },
    arrowCanvas(up, frame) {
      const key = (up ? 'u' : 'd') + frame;
      const hit = this._arrowCache.get(key); if (hit) return hit;
      const cv = document.createElement('canvas'); cv.width = 7; cv.height = 5;
      const x = cv.getContext('2d');
      const pat = LOC_ARROW_PAT[up ? 'up' : 'down'][frame];
      for (let y = 0; y < 5; y++) for (let px = 0; px < 7; px++) {
        const ch = pat[y][px]; if (ch === '.') continue;
        x.fillStyle = ch === 'K' ? '#000000' : '#ffffff';
        x.fillRect(px, y, 1, 1);
      }
      this._arrowCache.set(key, cv);
      return cv;
    },
    draw(g, ui) {
      const list = Locator.list(g);
      if (!Locator.isActive(g, list)) return;
      const c = ui.ctx, W = ui.w;
      const sf = ui.safe && typeof ui.safe === 'function' ? ui.safe() : null;
      const H = ui.h - (sf && sf.b ? sf.b : 0);
      const top = H - 29, left = Math.floor(W / 2 - 91);
      c.save();
      c.imageSmoothingEnabled = false;
      c.drawImage(Locator.bgCanvas(), left, top);
      const screenMid = Math.ceil((W - 9) / 2);
      const p = g.player;
      const fovRad = ((g.curFov || 70) * Math.PI) / 180;
      const tanHalf = Math.tan(fovRad / 2);
      const yaw = p.yaw || 0, pitch = p.pitch || 0;
      const fxH = -Math.sin(yaw), fzH = -Math.cos(yaw);
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      const eyeY = p.pos[1] + (typeof p.eye === 'function' ? p.eye() : 1.62);
      const frame = ((g.tickCount || 0) % 14) < 10 ? 0 : 1;
      for (const e of list) {
        const deg = e.ang * 180 / Math.PI;
        // 原版只显示正前方 -60°～+60° 的路标（背后不钉边）
        if (deg <= -60 || deg > 60) continue;
        const dotPos = Math.floor(deg * 173 / 2 / 60);
        const dx = screenMid + dotPos;
        // 原版 default 路标样式：128 格内最大圆点，128～332 格逐级变小，332 格外最小
        let fr;
        if (e.dist3 < 128) fr = 0;
        else if (e.dist3 >= 332) fr = 3;
        else fr = clamp(Math.floor(1 + ((e.dist3 - 128) / (332 - 128)) * 2), 1, 3);
        c.drawImage(Locator.dotCanvas(fr, e.color), dx, top - 2);
        // 垂直箭头：目标在屏幕上方/下方之外时，原版箭头画在圆点正下方 +1、条上方 6 像素或下方 6 像素
        const pos = e.pos;
        const vx = pos[0] - p.pos[0], vz = pos[2] - p.pos[2];
        const vy = (pos[1] + 1.0) - eyeY;
        const fH = vx * fxH + vz * fzH;
        const f = fH * cosP + vy * sinP;
        if (f > 0.001) {
          const u = -fH * sinP + vy * cosP;
          const ny = u / (f * tanHalf);
          if (ny > 1 || ny < -1) {
            const up = ny > 1;
            c.drawImage(Locator.arrowCanvas(up, frame), dx + 1, top + (up ? -6 : 6));
          }
        }
      }
      c.restore();
    }
  };
  window.OpusLocator = Locator;

  // =========================================================================
  // 2. 房间收音机（WebAudio 程序化合成，无外部音频文件）
  // =========================================================================
  const RADIO_STATIONS = [
    null,
    { name: '轻音乐', step: 0.75, base: 261.63, wave: 'sine', vol: 0.13, notes: [0, 4, 7, 4, null, 2, 4, null, -3, 0, 4, 0, null, 7, 4, null] },
    { name: '森林', step: 0.5, base: 293.66, wave: 'triangle', vol: 0.10, notes: [0, 2, 4, 7, 9, 7, 4, 2, 0, 4, 7, 12, 9, 7, 4, 2] },
    { name: '洞穴', step: 1.35, base: 130.81, wave: 'sine', vol: 0.15, notes: [0, null, null, -5, null, null, 3, null, 0, null, 7, null, -2, null, null, null], sub: 0.5 },
    { name: '下界低语', step: 0.8, base: 146.83, wave: 'triangle', vol: 0.11, notes: [0, 1, 0, -2, 0, 3, 1, 0, -5, 0, 1, 0, 3, 1, 0, -2], sub: 0.4 },
    { name: '末地回响', step: 0.9, base: 329.63, wave: 'sine', vol: 0.08, notes: [0, 7, 12, 7, 3, 10, 15, 10, 5, 12, 17, 12, 7, 14, 19, 14] },
  ];
  const OpusRoomRadio = {
    ctx: null, master: null, timer: null, nextTime: 0, stepIdx: 0, cur: 0, muted: false, vol: 0.8,
    stationName(st) {
      const def = RADIO_STATIONS[clamp(st | 0, 0, RADIO_STATIONS.length - 1)];
      return def ? def.name : '关闭';
    },
    ensureCtx() {
      if (this.ctx) return this.ctx;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0;
        this.master.connect(this.ctx.destination);
        const resume = () => { try { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); } catch (e) {} };
        ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, resume, { passive: true }));
      } catch (e) { this.ctx = null; this.master = null; }
      return this.ctx;
    },
    masterVol() {
      let sv = 0.8;
      try { if (typeof Sound !== 'undefined' && Sound && Number.isFinite(Number(Sound.volume))) sv = Number(Sound.volume); } catch (e) {}
      if (typeof game !== 'undefined' && game && game.settings && Number.isFinite(Number(game.settings.volume))) sv = Number(game.settings.volume);
      return clamp(sv, 0, 1);
    },
    applyGain() {
      if (!this.master || !this.ctx) return;
      const target = (this.cur && !this.muted) ? 0.42 * this.masterVol() : 0;
      try { this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12); } catch (e) { this.master.gain.value = target; }
    },
    start(st) {
      st = clamp(st | 0, 1, RADIO_STATIONS.length - 1);
      if (!RADIO_STATIONS[st]) return;
      if (this.cur === st && this.timer) { this.applyGain(); return; }
      this.stop();
      const ctx = this.ensureCtx();
      if (!ctx) return;
      try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
      this.cur = st; this.stepIdx = 0; this.nextTime = ctx.currentTime + 0.08;
      this.applyGain();
      this.schedule();
      this.timer = setInterval(() => this.schedule(), 110);
    },
    stop() {
      if (this.timer) { clearInterval(this.timer); this.timer = null; }
      this.cur = 0;
      this.applyGain();
    },
    schedule() {
      const ctx = this.ctx;
      if (!ctx || !this.cur) return;
      const def = RADIO_STATIONS[this.cur];
      if (!def) return;
      const ahead = ctx.currentTime + 0.55;
      let guard = 0;
      while (this.nextTime < ahead && guard++ < 8) {
        const n = def.notes[this.stepIdx % def.notes.length];
        const t = this.nextTime;
        if (n !== null && n !== undefined) {
          const f = def.base * Math.pow(2, n / 12);
          this.note(f, def.wave, def.vol, t, def.step, def.sub || 0);
        }
        this.stepIdx++;
        this.nextTime += def.step;
      }
    },
    note(freq, wave, vol, t, dur, sub) {
      const ctx = this.ctx;
      if (!ctx || !this.master) return;
      const mk = (f, w, v, d) => {
        if (f < 35 || f > 5000) return;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = w; o.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(v, t + Math.min(0.06, d * 0.3));
        g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(this.master);
        o.start(t); o.stop(t + d + 0.02);
      };
      mk(freq, wave, vol, dur * 0.96);
      if (sub) mk(freq * 0.5, 'sine', vol * sub, dur * 0.98);
    },
    targetState() {
      const g = window.game;
      if (!g || !tinySigMode(g)) return { st: 0, muted: this.muted };
      const H = g.p2pHost, G = g.p2pGuest;
      let r = null;
      if (H) r = H.radio;
      else if (G) r = G.radio;
      if (!r || !r.on) return { st: 0, muted: this.muted };
      return { st: clamp(r.st | 0, 0, RADIO_STATIONS.length - 1), muted: this.muted };
    },
    syncRoom(force) {
      const ts = this.targetState();
      if (ts.st !== this.cur || force) {
        if (ts.st > 0) this.start(ts.st); else this.stop();
      } else {
        this.applyGain();
      }
    },
    toggleMute() {
      this.muted = !this.muted;
      this.applyGain();
      return this.muted;
    }
  };
  window.OpusRoomRadio = OpusRoomRadio;

  // =========================================================================
  // 3. 房间语音（WebRTC 数据通道 0x56 二进制帧，16kHz PCM，同 TinyMC 做法）
  // =========================================================================
  const OpusRoomVoice = {
    micOn: false, listenOn: true, stream: null, input: null, proc: null, src: null, playCtx: null,
    playNodes: new Map(), seq: 0,
    inRoom(g) {
      g = g || window.game;
      if (!g) return false;
      const H = g.p2pHost, G = g.p2pGuest;
      return !!((H && H.closed !== true && H.sigMode) || (G && G.joined));
    },
    sendBuf(buf) {
      const g = window.game; if (!g) return;
      const H = g.p2pHost, G = g.p2pGuest;
      if (H) {
        for (const p of H.peers.values()) {
          if (!p || !p.joined || !p.link) continue;
          try { p.link.send(buf); } catch (e) {}
        }
      } else if (G && G.joined) {
        try { G.send(buf); } catch (e) {}
      }
    },
    async toggleMic() {
      if (this.micOn) { this.stopMic(); return false; }
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('不支持麦克风');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
        const AC = window.AudioContext || window.webkitAudioContext;
        const ctx = new AC();
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor ? ctx.createScriptProcessor(2048, 1, 1) : ctx.createJavaScriptNode(2048, 1, 1);
        src.connect(proc);
        const sink = ctx.createGain(); sink.gain.value = 0; proc.connect(sink); sink.connect(ctx.destination);
        let acc = new Int16Array(320), n = 0;
        const inRate = ctx.sampleRate || 48000;
        const ratio = inRate / 16000;
        proc.onaudioprocess = (ev) => {
          if (!this.micOn) return;
          const data = ev.inputBuffer.getChannelData(0);
          for (let i = 0; i < data.length; i += ratio) {
            const v = clamp(data[Math.floor(i)] || 0, -1, 1);
            acc[n++] = v < 0 ? v * 0x8000 : v * 0x7fff;
            if (n >= 320) {
              const pkt = new Uint8Array(1 + 640);
              pkt[0] = 0x56;
              for (let j = 0; j < 320; j++) {
                const s = acc[j] | 0;
                pkt[1 + j * 2] = s & 255; pkt[2 + j * 2] = (s >> 8) & 255;
              }
              this.sendBuf(pkt);
              n = 0;
            }
          }
        };
        this.stream = stream; this.input = ctx; this.proc = proc; this.src = src;
        this.micOn = true;
        return true;
      } catch (e) {
        try { if (window.game && window.game.ui) window.game.ui.message('麦克风开启失败：' + (e && e.message ? e.message : e), '#FF5555'); } catch (e2) {}
        this.micOn = false;
        return false;
      }
    },
    stopMic() {
      this.micOn = false;
      try { this.proc && (this.proc.disconnect()); } catch (e) {}
      try { this.src && (this.src.disconnect()); } catch (e) {}
      try { this.stream && this.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      try { this.input && this.input.close && this.input.close(); } catch (e) {}
      this.stream = this.proc = this.src = this.input = null;
    },
    toggleListen() {
      this.listenOn = !this.listenOn;
      if (!this.listenOn) this.stopPlay('all');
      return this.listenOn;
    },
    playKey(key) {
      const g = window.game; if (!g) return null;
      const key2 = this.seq++ % 4;
      return g;
    },
    play(frame, fromKey) {
      if (!this.listenOn || !frame || frame.length < 641) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!this.playCtx) {
        try { this.playCtx = new AC(); } catch (e) { return; }
        ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => window.addEventListener(ev, () => {
          try { if (this.playCtx && this.playCtx.state === 'suspended') this.playCtx.resume(); } catch (e) {}
        }, { passive: true }));
      }
      const ctx = this.playCtx;
      try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {}
      // 每个来源一个 0.25s 抖动缓冲：按 20ms 帧顺序排队播放
      let q = this.playNodes.get(fromKey);
      if (!q) { q = { buf: new Int16Array(320), fill: 0, nextT: 0, nodes: [] }; this.playNodes.set(fromKey, q); }
      if (q.nodes.length > 8) return; // 防止积压
      const ab = ctx.createBuffer(1, 320, 16000);
      const ch = ab.getChannelData(0);
      for (let i = 0; i < 320; i++) {
        const lo = frame[1 + i * 2] | 0, hi = frame[2 + i * 2];
        let s = (lo | (hi << 8)); if (s & 0x8000) s -= 0x10000;
        ch[i] = s / 32768;
      }
      const src = ctx.createBufferSource(); src.buffer = ab;
      const g = ctx.createGain(); g.gain.value = 0.9;
      src.connect(g); g.connect(ctx.destination);
      const now = ctx.currentTime + 0.035;
      const t = Math.max(now, q.nextT || now);
      try { src.start(t); } catch (e) { return; }
      q.nextT = t + 0.02;
      q.nodes.push(src);
      src.onended = () => {
        const i = q.nodes.indexOf(src); if (i >= 0) q.nodes.splice(i, 1);
        try { g.disconnect(); } catch (e) {}
      };
    },
    stopPlay(key) {
      for (const [k, q] of this.playNodes) {
        if (key !== 'all' && k !== key) continue;
        for (const n of q.nodes) { try { n.stop(); } catch (e) {} }
        this.playNodes.delete(k);
      }
    },
    hostFrame(peer, frame) {
      if (!frame || frame[0] !== 0x56) return;
      const g = window.game; if (!g || !g.p2pHost) return;
      this.play(frame, 'g' + (peer && peer.id != null ? peer.id : 'peer'));
      for (const p of g.p2pHost.peers.values()) {
        if (!p || p === peer || !p.joined || !p.link) continue;
        try { p.link.send(frame); } catch (e) {}
      }
    },
    guestFrame(frame) {
      if (!frame || frame[0] !== 0x56) return;
      this.play(frame, 'host');
    }
  };
  window.OpusRoomVoice = OpusRoomVoice;

  // =========================================================================
  // 4. TinyMC 非经典房间专属界面：世界大厅 / 房间收音机 / 房间语音
  // =========================================================================
  function wrapText(text, maxW) {
    text = String(text == null ? '' : text).replace(/\r/g, '');
    const lines = [];
    for (const para of text.split('\n')) {
      let cur = '';
      for (const ch of para) {
        if (Font.width(cur + ch) > maxW && cur) { lines.push(cur); cur = ch; }
        else cur += ch;
      }
      lines.push(cur);
      if (lines.length > 8) break;
    }
    return lines.slice(0, 8);
  }
  function hhmm(t) {
    const d = new Date(Number(t) || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // 20261223e：世界大厅按官方 TinyMC 新版完善：头像、滚动/拖动、资料卡、房间邀请卡/玩家名片、在线人数
  class LobbyScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '世界大厅', parent);
      this.titleY = 8;
      this.blurBg = false; this.bgDim = 0.72;
      this.name = localName(game);
      this.openId = 'tinymc:' + this.name;
      this.msgs = []; this._map = new Map();
      this.scroll = 0; this._totalH = 0; this._viewH = 80; this._maxScroll = 0;
      this._rows = []; this._press = null; this._drag = null;
      this.note = ''; this.noteColor = '#A0A0A0'; this.loading = true; this._polling = false;
      this.text = ''; this.online = undefined; this._pollErr = '';
      this._beat = null;
    }
    layout() {
      const u = this.game.ui, W = Math.min(u.w - 12, 360), x = Math.floor((u.w - W) / 2), H = u.h, self = this;
      this.x = x; this.W = W; this._listTop = 34; this._listH = Math.max(24, H - 34 - 44);
      this.fields = {};
      this.addField('text', x, H - 38, Math.max(60, W - 62), '', 200);
      this.inputRect = { x, y: H - 38, w: Math.max(60, W - 62), h: 20 };
      this.sendBtn = { x: x + W - 58, y: H - 38, w: 58, h: 20, label: '发送', glowBlue: true, onClick: () => this.sendMsg() };
      this.backBtn = { x: x + W - 44, y: 6, w: 44, h: 16, label: '返回', onClick: () => this.back() };
      const narrowTop = W < 280;
      this.widgets = [this.sendBtn, this.backBtn];
      if (!narrowTop) {
        this.widgets.push(
          { x: x + W - 72, y: 6, w: 24, h: 16, label: '↓', tip: ['回到最新消息'], onClick: () => { this.scroll = Math.max(0, this.scroll - 80); } },
          { x: x + W - 100, y: 6, w: 24, h: 16, label: '↑', tip: ['看更早的消息'], onClick: () => { this.scroll = Math.min(this._maxScroll, this.scroll + 80); } });
        if (W >= 292) {
          this.widgets.push(
            { x: x, y: 6, w: 48, h: 16, glowBlue: true, label: '邀请卡', tip: ['发一张房间邀请卡到世界大厅', '别人点一下就能进你的房间'], onClick: () => this.openInviteCard() },
            { x: x + 52, y: 6, w: 48, h: 16, label: '玩家卡', tip: ['选一个玩家发名片'], onClick: () => this.openUserPicker() });
        }
      }
      if (!this._beat) {
        this._beat = setInterval(() => { try { this.pollNow(); } catch (e) {} }, 1800);
      }
      this.pollNow();
    }
    close() { if (this._beat) { clearInterval(this._beat); this._beat = null; } try { this.game.ui.hideInput(); } catch (e) {} }
    back() { this.close(); this.game.ui.open(this.parent || new TitleScreen(this.game)); }
    onEsc() { this.back(); }
    myCode() { try { return (this.game.p2pHost && this.game.p2pHost.code) || ''; } catch (e) { return ''; } }
    async pollNow() {
      if (this._polling) return;
      this._polling = true;
      try {
        const r = await fetch('https://api.catmeowgo.top/tinymc/api/lobby/list?after=&limit=80', { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        const arr = (j && j.messages) || [];
        let changed = 0;
        for (const m of arr) {
          if (!m) continue;
          const id = m.id != null ? String(m.id) : (String(m.at || '') + '|' + String(m.from || m.name || '') + '|' + String(m.text || '') + '|' + JSON.stringify(m.card || ''));
          if (!this._map.has(id)) {
            this._map.set(id, { id, from: m.from || m.fromCode || '', name: m.name || m.from || '玩家', text: String(m.text || ''), at: Number(m.at) || 0,
              head: m.head || '', card: m.card && typeof m.card === 'object' ? m.card : null });
            changed++;
          }
        }
        if (changed) {
          this.msgs = [...this._map.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
          if (this.msgs.length > 80) {
            this.msgs = this.msgs.slice(-80);
            this._map = new Map(this.msgs.map((m) => [m.id, m]));
          }
          // 用户没有往下翻时自动跟到最新；正在看历史时保持位置
          if (this.scroll > 0) this.scroll += changed * 20;
        }
        this.online = j && (j.online != null ? j.online : undefined);
        this._pollErr = '';
        this.loading = false;
      } catch (e) {
        this._pollErr = String(e && e.message || e);
        this.loading = false;
      }
      this._polling = false;
    }
    scrollBy(d) { this.scroll = clamp(this.scroll + d, 0, this._maxScroll || 0); }
    wheel(ui, dy) { this.scrollBy(-Math.sign(dy) * 42); }
    say(text, bad) { this.note = String(text || ''); this.noteColor = bad ? '#FF8080' : '#FFD24A'; }
    async fetchHead() {
      try { if (window.TinySocial && TinySocial.myHead) return await TinySocial.myHead(); } catch (e) {}
      return '';
    }
    pushLocal(m, fallbackText) {
      const id = m && m.id != null ? String(m.id) : ('local:' + Date.now());
      if (!this._map.has(id)) {
        this._map.set(id, { id, from: (m && (m.from || m.fromCode)) || 'tinymc:' + this.name, name: (m && m.name) || this.name,
          text: String((m && m.text) || fallbackText || ''), at: Number(m && m.at) || Date.now(),
          head: (m && m.head) || this._lastHead || '', card: (m && m.card) || null });
        this.msgs = [...this._map.values()].sort((a, b) => (a.at || 0) - (b.at || 0));
        this.scroll = Math.max(0, this.scroll - 24);
      }
    }
    async postSend(body, fallbackText) {
      const r = await fetch('https://api.catmeowgo.top/tinymc/api/lobby/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || (j && j.ok === false)) throw new Error((j && (j.error || j.message)) || ('HTTP ' + r.status));
      this.pushLocal(j && j.message, fallbackText);
      this.pollNow();
    }
    async sendMsg() {
      const text = String(this.text || '').trim();
      if (!text) { this.say('先输入要发送的文字', true); return; }
      try {
        this.say('发送中…', false);
        const head = await this.fetchHead(); this._lastHead = head;
        const body = { openId: this.openId, name: this.name, text };
        if (head) body.head = head;
        await this.postSend(body, text);
        this.text = '';
        this.say('已发送', false);
        if (this.game.ui.screen === this) { this.field = 'text'; this.focus('text'); }
      } catch (e) { this.say('发送失败：' + (e && e.message ? e.message : e), true); }
    }
    async sendCard(card, text) {
      try {
        this.say('正在发送卡片…', false);
        const head = await this.fetchHead(); this._lastHead = head;
        const body = { openId: this.openId, name: this.name, text: text || '', card };
        if (head) body.head = head;
        await this.postSend(body, text || '');
        this.say('卡片已发送', false);
      } catch (e) { this.say('发送失败：' + (e && e.message ? e.message : e), true); }
    }
    openInviteCard() {
      if (!window.TinySocial || !TinySocial.RoomCardComposeScreen) { this.say('当前版本不支持邀请卡', true); return; }
      try { this.game.ui.hideInput(); } catch (e) {}
      this.game.ui.open(new TinySocial.RoomCardComposeScreen(this.game, this, {
        roomCode: this.myCode(), onSend: (code, text) => this.sendCard({ type: 'room', code }, text || '来我的房间一起玩吧！'),
      }));
    }
    openUserPicker() {
      if (!window.TinySocial || !TinySocial.UserPickerScreen) { this.say('当前版本不支持玩家名片', true); return; }
      try { this.game.ui.hideInput(); } catch (e) {}
      this.game.ui.open(new TinySocial.UserPickerScreen(this.game, this, {
        onPick: (u) => this.sendCard({ type: 'user', code: u.code, name: u.name || '玩家', head: u.head || '' },
          '给你推荐一位玩家：' + (u.name || '玩家') + '（好友码 ' + (u.code || '') + '）'),
      }));
    }
    submit() { this.sendMsg(); }
    msgRow(m) {
      const W = this.W, maxW = W - 24;
      if (m.card) return { kind: 'card', m, card: m.card, lines: [], h: 56 };
      let lines = wrapText(String(m.text || ''), maxW);
      if (lines.length > 5) {
        lines = lines.slice(0, 5);
        lines[4] = fitText(lines[4] + '…', maxW);
      }
      return { kind: 'msg', m, lines, h: 12 + lines.length * 10 + 3 };
    }
    mouseDown(ui, mx, my, b) {
      if (b !== 0) { super.mouseDown(ui, mx, my, b); return; }
      // 顶部/底部按钮和输入框先交给基类
      for (const w of this.widgets) {
        if (ui.hit(w, mx, my)) { super.mouseDown(ui, mx, my, b); return; }
      }
      const ir = this.inputRect;
      if (ir && mx >= ir.x && mx < ir.x + ir.w && my >= ir.y && my < ir.y + ir.h) { super.mouseDown(ui, mx, my, b); return; }
      const top = this._listTop, bot = top + this._listH;
      if (mx >= this.x - 4 && mx <= this.x + this.W + 4 && my >= top && my < bot) {
        let hit = null;
        for (const r of this._rows) if (mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { hit = r; break; }
        this._press = { x: mx, y: my, hit };
        this._drag = null;
        return;
      }
      super.mouseDown(ui, mx, my, b);
    }
    mouseMove(ui, mx, my) {
      if (!this._press) return;
      if (!this._drag) {
        if (Math.abs(my - this._press.y) < 4) return;
        this._drag = { y: my };
        try { ui.hideInput(); } catch (e) {}
      }
      this.scrollBy(this._drag.y - my); // 手指/鼠标往上拖 → 看更新的消息
      this._drag.y = my;
    }
    mouseUp(ui, mx, my, b) {
      if (!this._press) return;
      const press = this._press, drag = this._drag;
      this._press = null; this._drag = null;
      if (drag || !press.hit) return;
      this.clickRow(press.hit);
    }
    clickRow(r) {
      if (!r) return;
      if (r.card) {
        if (r.card.type === 'room' && r.card.code) {
          const g = this.game;
          if (g.p2pHost) { this.say('你正在开房间，先退出房间再加入别人的房间', true); return; }
          if (g.p2pGuest) { this.say('你已经在房间里了，先退出当前房间', true); return; }
          this.close();
          if (typeof joinLocalRoom === 'function') joinLocalRoom(g, String(r.card.code).toUpperCase(), this.parent || this);
          else this.say('当前版本不支持加入房间', true);
        } else if (r.card.type === 'user') {
          this.openPerson({ code: r.card.code, name: r.card.name, head: r.card.head });
        } else if (r.card.type === 'gift') {
          this.say('这是一份礼物卡：猫猫币 ×' + (r.card.amount || 0), false);
        }
        return;
      }
      if (r.sender) this.openPerson(r.sender);
    }
    openPerson(p) {
      if (!window.TinySocial || !TinySocial.PersonCardScreen) return;
      try { this.game.ui.hideInput(); } catch (e) {}
      this.game.ui.open(new TinySocial.PersonCardScreen(this.game, this, p));
    }
    drawExtra(ui) {
      const c = ui.ctx, W = this.W, H = ui.h, x = this.x, top = this._listTop, lh = this._listH, cx = ui.w / 2;
      // 半透明面板
      c.fillStyle = 'rgba(8,12,20,0.62)'; c.fillRect(x - 4, 28, W + 8, H - 36);
      c.strokeStyle = 'rgba(255,255,255,0.14)'; c.lineWidth = 1; c.strokeRect(x - 3.5, 28.5, W + 7, H - 37);
      c.fillStyle = 'rgba(0,0,0,0.32)'; c.fillRect(x, top, W, lh);
      // 状态行
      if (this.note) Font.center(c, fitText(this.note, W), cx, 25, this.noteColor || '#FFD24A');
      else if (this._pollErr) Font.center(c, fitText('大厅连接失败（离线）', W), cx, 25, '#FF8080');
      else if (this.online !== undefined) Font.center(c, '大厅在线：' + this.online + ' 人 · 上下滑动看历史', cx, 25, '#80E080');
      // 构建消息行
      const rows = [];
      let total = 0;
      for (const m of this.msgs) { const r = this.msgRow(m); total += r.h; rows.push(r); }
      this._totalH = total; this._maxScroll = Math.max(0, total - lh + 2);
      this.scroll = clamp(this.scroll, 0, this._maxScroll);
      const bottomY = top + lh;
      c.save(); c.beginPath(); c.rect(x, top, W, lh); c.clip();
      this._rows = [];
      if (!rows.length) {
        Font.center(c, this.loading ? '正在连接世界大厅…' : '暂无消息，来打个招呼吧', x + W / 2, top + lh / 2 - 4, '#909090');
      }
      let yy = bottomY - total + this.scroll;
      for (const r of rows) {
        if (yy + r.h >= top - 2 && yy <= bottomY + 2) {
          const m = r.m;
          const isSelf = String(m.name || '') === this.name || String(m.from || '') === this.openId || String(m.from || '') === 'tinymc:' + this.name;
          const sender = { code: m.from, name: m.name, head: m.head };
          if (r.kind === 'card') {
            const card = r.card;
            if (window.TinySocial && TinySocial.drawAvatar) TinySocial.drawAvatar(c, m.head || '', m.name || '玩家', x + 2, yy + 1, 16);
            else { c.fillStyle = '#57606a'; c.fillRect(x + 2, yy + 1, 16, 16); }
            Font.draw(c, fitText(m.name || '玩家', W - 70), x + 21, yy + 2, isSelf ? '#FFD24A' : '#7FD8FF', false);
            Font.draw(c, hhmm(m.at), x + W - 26, yy + 2, '#8A8A8A', false);
            const bx = x + 20, by = yy + 15, bw = W - 22, bh = 35;
            if (card.type === 'room') {
              drawCard(c, bx, by, bw, bh, true);
              Font.draw(c, '房间邀请', bx + 5, by + 4, '#FFFF55', false);
              Font.draw(c, fitText(String(card.code || ''), bw - 70), bx + 5, by + 17, '#FFFFFF', false);
              Font.draw(c, fitText('来自 ' + (m.name || '玩家') + ' · 点击加入', bw - 10), bx + 5, by + 28, '#A0A0A0', false);
            } else if (card.type === 'user') {
              drawCard(c, bx, by, bw, bh, false);
              if (window.TinySocial && TinySocial.drawAvatar) TinySocial.drawAvatar(c, card.head || '', card.name || '玩家', bx + 5, by + 7, 15);
              Font.draw(c, '玩家名片 · ' + fitText(String(card.name || '玩家'), bw - 86), bx + 24, by + 5, '#9FDCFF', false);
              Font.draw(c, fitText('好友码 ' + (card.code || '') + ' · 点击查看资料', bw - 28), bx + 24, by + 19, '#A0A0A0', false);
            } else if (card.type === 'gift') {
              drawCard(c, bx, by, bw, bh, true);
              Font.draw(c, '礼物 · 猫猫币 ×' + (card.amount || 0), bx + 5, by + 7, '#FFD24A', false);
              Font.draw(c, fitText('来自 ' + (m.name || '玩家'), bw - 10), bx + 5, by + 22, '#A0A0A0', false);
            } else {
              drawCard(c, bx, by, bw, bh, false);
              Font.draw(c, fitText((card.type || '卡片') + ' ' + (card.code || card.name || ''), bw - 10), bx + 5, by + 12, '#FFFFFF', false);
            }
            this._rows.push({ x: bx, y: by, w: bw, h: bh, card });
          } else {
            if (window.TinySocial && TinySocial.drawAvatar) TinySocial.drawAvatar(c, m.head || '', m.name || '玩家', x + 2, yy + 1, 14);
            else { c.fillStyle = '#57606a'; c.fillRect(x + 2, yy + 1, 14, 14); }
            Font.draw(c, fitText(m.name || '玩家', W - 76), x + 19, yy + 2, isSelf ? '#FFD24A' : '#7FD8FF', false);
            Font.draw(c, hhmm(m.at), x + W - 26, yy + 2, '#8A8A8A', false);
            for (let i = 0; i < r.lines.length; i++) Font.draw(c, r.lines[i], x + 19, yy + 12 + i * 10, isSelf ? '#FFE9A8' : '#E8E8E8', false);
            this._rows.push({ x: x + 2, y: yy, w: Math.min(W - 4, 160), h: 12, sender });
          }
        }
        yy += r.h;
      }
      c.restore();
      // 滚动条
      if (this._maxScroll > 0) {
        const th = Math.max(10, lh * lh / (lh + this._maxScroll));
        const ty = top + (lh - th) * (1 - this.scroll / this._maxScroll);
        c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(x + W - 2, ty, 2, th);
      }
      // 输入框（带占位提示）
      const ir = this.inputRect;
      const active = this.field === 'text' && ui.input && ui.input.style.display !== 'none';
      ui.nine(active ? 'text_field_hl' : 'text_field', ir.x, ir.y, ir.w, ir.h, 1);
      if (!active) {
        if (this.text) Font.draw(c, fitText(this.text, ir.w - 8), ir.x + 4, ir.y + 6, '#FFFFFF', false);
        else Font.draw(c, fitText(ui.w < 320 ? '发到世界大厅…' : '发到世界大厅（点这里输入）', ir.w - 8), ir.x + 4, ir.y + 6, '#808080', false);
      }
    }
  }
  window.TinyLobbyScreen = LobbyScreen;
  window.LobbyScreen = LobbyScreen;

  function hashStr(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); }

  class TinyRoomScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, 'TinyMC 专属功能');
      this.parent = parent; this.titleY = 10;
    }
    radioState() {
      const g = this.game, H = g.p2pHost, G = g.p2pGuest;
      const r = (H && H.radio) || (G && G.radio) || { on: false, st: 0 };
      return { on: !!(r && r.on), st: clamp((r && r.st) | 0, 0, RADIO_STATIONS.length - 1), host: !!H };
    }
    layout() {
      const g = this.game, u = g.ui, W = u.w, Hh = u.h;
      const narrow = W < 320;
      const items = [];
      items.push({ label: '世界大厅…', onClick: () => u.open(new LobbyScreen(g, this)), gold: true,
        tip: ['TinyMC 世界大厅公共聊天', '和其他 TinyMC 玩家在大厅聊天'] });
      items.push({ label: () => '收音机：' + (this.radioState().on ? OpusRoomRadio.stationName(this.radioState().st) : '关闭') + (this.radioState().host ? '（点击换台）' : '（房主控制）'),
        onClick: () => {
          const H = g.p2pHost;
          if (!H) { u.message('收音机由房主换台', '#FFAA00'); return; }
          const cur = H.radio || { on: false, st: 0 };
          let st = cur.on ? cur.st : 0;
          st = (st + 1) % RADIO_STATIONS.length;
          H.setRadio(st, st > 0);
          u.message(st > 0 ? '房间收音机：' + OpusRoomRadio.stationName(st) : '房间收音机已关闭', '#FFFF55');
          this._sig = '';
        }, tip: ['TinyMC 非经典房间专属', '房主可切换 5 个程序化电台，全房间同步收听'] });
      items.push({ label: () => '本机收音：' + (OpusRoomRadio.muted ? '关' : '开'),
        onClick: () => { OpusRoomRadio.toggleMute(); this._sig = ''; },
        tip: ['只影响自己听不听房间电台'] });
      items.push({ label: () => '麦克风：' + (OpusRoomVoice.micOn ? '开' : '关'),
        onClick: async () => { await OpusRoomVoice.toggleMic(); this._sig = ''; if (u.screen === this) this.layout(); },
        tip: ['房间语音（WebRTC 数据通道 16kHz）', '开启后房间内其他人能听到你'] });
      items.push({ label: () => '收听语音：' + (OpusRoomVoice.listenOn ? '开' : '关'),
        onClick: () => { OpusRoomVoice.toggleListen(); this._sig = ''; },
        tip: ['关掉后不再播放房间语音'] });
      const widgets = [];
      if (narrow) {
        let y = 28;
        for (const it of items) { widgets.push({ x: 4, y, w: W - 8, h: 18, ...it }); y += 20; }
        this._infoY = y + 2;
        const by = this._infoY + 24;
        const bw = Math.min(200, W - 8);
        widgets.push({ x: (W - bw) / 2, y: by, w: bw, h: 20, label: '返回', onClick: () => this.back() });
      } else {
        const bw = Math.min(170, Math.floor((W - 16) / 2));
        const x0 = (W - (bw * 2 + 8)) / 2;
        let y = 34;
        for (let i = 0; i < items.length; i++) {
          widgets.push({ x: x0 + (i % 2) * (bw + 8), y: y + Math.floor(i / 2) * 23, w: bw, h: 19, ...items[i] });
        }
        this._infoY = y + 3 * 23 + 2;
        const by = this._infoY + 24;
        widgets.push({ x: (W - Math.min(200, W - 8)) / 2, y: by, w: Math.min(200, W - 8), h: 20, label: '返回', onClick: () => this.back() });
      }
      this.widgets = widgets;
      const sig = (this.radioState().on ? 1 : 0) + ':' + (this.radioState().st) + ':' + (OpusRoomRadio.muted ? 1 : 0) + ':' + (OpusRoomVoice.micOn ? 1 : 0) + ':' + (OpusRoomVoice.listenOn ? 1 : 0);
      if (sig !== this._sig) { this._sig = sig; this._wantsLayout = false; }
    }
    drawExtra(ui) {
      const c = ui.ctx, W = ui.w, Hh = ui.h, r = this.radioState();
      // 每次绘制检查状态；变化时重排按钮文字
      const sig = (r.on ? 1 : 0) + ':' + (r.st) + ':' + (OpusRoomRadio.muted ? 1 : 0) + ':' + (OpusRoomVoice.micOn ? 1 : 0) + ':' + (OpusRoomVoice.listenOn ? 1 : 0) + ':' + (r.host ? 1 : 0);
      if (this._last && sig !== this._last) {
        this._last = sig;
        if (!this._re) { this._re = true; setTimeout(() => { this._re = false; if (this.game.ui.screen === this) this.layout(); }, 0); }
      } else if (!this._last) this._last = sig;
      const lines = [
        'TinyMC 非经典房间 · 世界大厅 / 收音机 / 语音 已启用',
        '电台：' + (r.on ? OpusRoomRadio.stationName(r.st) : '关闭') + ' · 本机：' + (OpusRoomRadio.muted ? '静音' : '收听') + ' · 麦克风：' + (OpusRoomVoice.micOn ? '开' : '关') + ' · 收听：' + (OpusRoomVoice.listenOn ? '开' : '关'),
      ];
      let y = this._infoY || 110;
      for (let i = 0; i < lines.length; i++) {
        Font.center(c, fitText(lines[i], W - 8), W / 2, y + i * 11, i === 0 ? '#80FF80' : '#C8C8C8');
      }
    }
    back() { OpusRoomRadio.syncRoom(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }
  window.TinyRoomScreen = TinyRoomScreen;

  // =========================================================================
  // 5. 接入 p2p：welcome 携带定位栏/收音机状态，消息分发与二进制语音帧
  // =========================================================================
  function roomInfoFor(g) {
    const H = g && g.p2pHost, G = g && g.p2pGuest;
    if (!H && !G) return null;
    return {
      sig: (H && H.sigMode) || (G && G.sigMode) || '',
      locator: H ? H.locatorBar !== false : G ? G.locatorBar !== false : false,
      radio: (H && H.radio) || (G && G.radio) || { on: false, st: 0 },
    };
  }
  window.OpusRoomInfo = roomInfoFor;

  if (typeof LocalHost !== 'undefined' && !LocalHost.prototype.__opusRoomFeat) {
    LocalHost.prototype.__opusRoomFeat = true;
    const _hostOnMsg = LocalHost.prototype.onMsg;
    LocalHost.prototype.onMsg = function (p, m) {
      if (m instanceof Uint8Array) {
        if (m.length > 1 && m[0] === 0x56) { try { OpusRoomVoice.hostFrame(p, m); } catch (e) {} return; }
        return _hostOnMsg.apply(this, arguments);
      }
      return _hostOnMsg.apply(this, arguments);
    };
    LocalHost.prototype.setLocatorBar = function (v) {
      this.locatorBar = v !== false;
      const g = this.g || window.game;
      if (g && g.gameRules) g.gameRules.locator_bar = this.locatorBar;
      try { this.toAll({ t: 'locator', v: this.locatorBar }); } catch (e) {}
      return this.locatorBar;
    };
    LocalHost.prototype.setRadio = function (st, on) {
      st = clamp(Math.round(Number(st) || 0), 0, RADIO_STATIONS.length - 1);
      if (on === undefined) on = st > 0;
      this.radio = { on: !!on && st > 0, st: st > 0 ? st : 0 };
      try { this.toAll({ t: 'radio', on: this.radio.on, st: this.radio.st }); } catch (e) {}
      OpusRoomRadio.syncRoom(true);
      return this.radio;
    };
    LocalHost.prototype.cycleRadio = function () {
      const cur = this.radio || { on: false, st: 0 };
      const st = ((cur.on ? cur.st : 0) + 1) % RADIO_STATIONS.length;
      return this.setRadio(st, st > 0);
    };
  }
  if (typeof LocalGuest !== 'undefined' && !LocalGuest.prototype.__opusRoomFeat) {
    LocalGuest.prototype.__opusRoomFeat = true;
    const _guestWelcome = LocalGuest.prototype.onWelcome;
    LocalGuest.prototype.onWelcome = async function (m) {
      try {
        this.locatorBar = !m || m.locatorBar !== false;
        const r = m && m.radio;
        this.radio = { on: !!(r && r.on), st: clamp(((r && r.st) | 0), 0, RADIO_STATIONS.length - 1) };
      } catch (e) {}
      const res = await _guestWelcome.apply(this, arguments);
      try { OpusRoomRadio.syncRoom(true); } catch (e) {}
      return res;
    };
    const _guestOnMsg = LocalGuest.prototype.onMsg;
    LocalGuest.prototype.onMsg = function (m) {
      if (m instanceof Uint8Array) {
        if (m.length > 1 && m[0] === 0x56) { try { OpusRoomVoice.guestFrame(m); } catch (e) {} return; }
        return _guestOnMsg.apply(this, arguments);
      }
      if (m && typeof m === 'object') {
        if (m.t === 'locator') { this.locatorBar = m.v !== false; return; }
        if (m.t === 'radio') {
          this.radio = { on: !!m.on, st: clamp((m.st | 0), 0, RADIO_STATIONS.length - 1) };
          try { OpusRoomRadio.syncRoom(true); } catch (e) {}
          return;
        }
        if (m.t === 'devq') {
          try { if (this.sendState) this.sendState(true); } catch (e) {}
          return;
        }
      }
      return _guestOnMsg.apply(this, arguments);
    };
  }

  // =========================================================================
  // 6. 开发者调试：玩家管理（所有人位置 / 物品栏 / 传送）
  // =========================================================================
  function dimLabel(g, d) {
    if (d === undefined || d === null) return '';
    try { return (typeof DIM_CN !== 'undefined' && DIM_CN[d]) || ('维度' + d); } catch (e) { return '维度' + d; }
  }
  function roleTagOf(e) {
    return e.self ? '你' : e.role || '玩家';
  }
  function entryDist(g, e) {
    if (!e || !e.pos || !g.player) return 0;
    return Math.hypot(e.pos[0] - g.player.pos[0], e.pos[2] - g.player.pos[2]);
  }
  function summarizeInv(invSlots) {
    if (!Array.isArray(invSlots)) return { kinds: 0, count: 0, top: [], armor: [], off: null };
    const map = new Map();
    let total = 0;
    for (const s of invSlots) {
      if (!s || !s.id || !s.count) continue;
      const id = s.id, c = s.count | 0;
      if (id < 0) continue;
      total += c;
      map.set(id, (map.get(id) || 0) + c);
    }
    const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, c]) => {
      const it = ITEMS[id], nm = it ? (it.cn || it.key || ('#' + id)) : ('#' + id);
      return nm + '×' + c;
    });
    const armor = invSlots.slice(36, 40).map((s, i) => s && s.id != null ? (ITEMS[s.id] ? (ITEMS[s.id].cn || ITEMS[s.id].key) : '#' + s.id) : null).filter(Boolean);
    const off = invSlots[40] && invSlots[40].id != null ? (ITEMS[invSlots[40].id] ? (ITEMS[invSlots[40].id].cn || ITEMS[invSlots[40].id].key) : '#' + invSlots[40].id) + '×' + (invSlots[40].count || 1) : null;
    return { kinds: map.size, count: total, top, armor, off };
  }
  window.OpusPlayerTools = { summarizeInv };

  function playerEntries(g) {
    const out = [], p = g.player, selfPos = p ? p.pos : [0, 0, 0];
    out.push({
      id: 'self', self: true, name: localName(g), role: '你', pos: selfPos,
      dim: g.dim, health: p ? p.health : null, maxHealth: p ? (p.maxHealth || 20) : 20,
      food: p ? p.food : null, mode: g.mode, inv: p && p.inv ? p.inv.slots : null,
      sel: p && p.inv ? p.inv.sel : 0, xp: p ? p.xp : null, ping: 0,
    });
    const H = g.p2pHost, G = g.p2pGuest, N = g.net;
    if (H) {
      for (const pr of H.peers.values()) {
        if (!pr || !pr.joined) continue;
        const av = pr.avatar || (H.avatarOf && H.avatarOf(pr));
        const ws = g.worldMeta && g.worldMeta.guests && g.worldMeta.guests[String(pr.name || '').toLowerCase()];
        const pos = (av && av.pos) || (ws && ws.pos) || null;
        let dim = (av && av.dim !== undefined) ? av.dim : (ws && ws.dim !== undefined ? ws.dim : pr.dim);
        if (dim === undefined) dim = g.dim;
        out.push({
          id: 'peer:' + pr.id, self: false, role: '房客', name: pr.name || '玩家', peerId: pr.id,
          pos, dim, health: (av && av.health) != null ? av.health : (ws && ws.health), maxHealth: 20,
          food: (ws && ws.food) != null ? ws.food : (av && av.food), mode: ws && ws.mode, inv: ws && ws.inv || null,
          sel: ws && ws.sel, xp: ws && ws.xp, ping: pr.latency, flying: !!(av && av.flying), yaw: av && av.yaw, pitch: av && av.pitch,
          avatar: av || null,
        });
      }
    } else if (G) {
      const hostName = (G.hostName || (G.info && G.info.hostName) || (G.room && G.room.host) || '房主');
      for (const e of (g.entities || [])) {
        if (!e || e.dead || e.type !== 'player') continue;
        const isHost = e.p2pPeer === 'host' || e.p2pId === -1 || (!e.p2pPeer && e.name === hostName);
        const pid = e.p2pPeer || (e.peer && e.peer.id != null ? String(e.peer.id) : (isHost ? 'host' : 'name:' + e.name));
        if (out.some((x) => x.id === 'g:' + pid)) continue;
        let ref = null;
        try { ref = typeof p2pTpPlayerRef === 'function' ? p2pTpPlayerRef(g, e) : null; } catch (err) {}
        out.push({
          id: 'g:' + pid, self: false, role: isHost ? '房主' : '房客', name: e.name || '玩家', ref,
          pos: e.pos, dim: e.dim !== undefined ? e.dim : g.dim,
          health: e.health, maxHealth: 20, food: e.food, mode: e.mode, inv: null, ping: isHost ? (G.latency != null ? G.latency : null) : null,
          entity: e, yaw: e.yaw, pitch: e.pitch,
        });
      }
    } else if (N && N.connected) {
      for (const e of (g.entities || [])) {
        if (!e || e.dead || e.type !== 'player' || e === p || e.self) continue;
        const nm = e.name || e.username;
        if (!nm || (g.playerName && nm === g.playerName)) continue;
        if (out.some((x) => x.name === nm)) continue;
        out.push({
          id: 'net:' + nm, self: false, role: '玩家', name: nm, net: true, pos: e.pos || e.pps || null,
          dim: e.dim !== undefined ? e.dim : g.dim, health: e.health, maxHealth: 20, food: e.food, mode: e.mode, inv: null, ping: e.ping,
        });
      }
    }
    return out;
  }
  window.OpusPlayerEntries = playerEntries;

  function requestPlayerRefresh(g) {
    if (!g || !g.p2pHost) return;
    for (const p of g.p2pHost.peers.values()) {
      if (!p || !p.joined || !p.link) continue;
      try { p.link.send({ t: 'devq' }); } catch (e) {}
    }
  }
  window.OpusRequestPlayerRefresh = requestPlayerRefresh;

  function applySelfTeleport(g, pos, yaw, pitch) {
    if (!g || !g.player || !Array.isArray(pos) || !pos.every(Number.isFinite)) return { ok: false, msg: '坐标无效' };
    if (g.p2pGuest) {
      const G = g.p2pGuest;
      const ok = G.send({ t: 'tpreq', targets: [{ k: 'self' }], dest: { k: 'pos', pos, yaw: Number.isFinite(yaw) ? yaw : g.player.yaw, pitch: Number.isFinite(pitch) ? pitch : g.player.pitch } });
      return { ok: !!ok, msg: ok ? '已请求房主传送自己' : '当前无法发送传送请求' };
    }
    if (g.net) {
      try { g.net.chat('/tp @s ' + pos[0].toFixed(2) + ' ' + pos[1].toFixed(2) + ' ' + pos[2].toFixed(2)); return { ok: true, msg: '已发送 /tp 指令（服务器需要 OP 权限）' }; }
      catch (e) { return { ok: false, msg: '发送指令失败' }; }
    }
    try {
      const ok = p2pTpHostApplyTargets(g, [g.player], { pos: pos.slice(), yaw: Number.isFinite(yaw) ? yaw : g.player.yaw, pitch: Number.isFinite(pitch) ? pitch : g.player.pitch });
      return { ok: !!ok, msg: ok ? '已传送' : '传送失败' };
    } catch (e) { return { ok: false, msg: '传送失败：' + (e && e.message || e) }; }
  }
  function applyEntryTeleport(g, entry, dest, mode) {
    if (!entry) return { ok: false, msg: '玩家已离开' };
    const self = entry.self;
    const p = g.player;
    if (self) {
      if (mode === 'coords') return applySelfTeleport(g, dest, undefined, undefined);
      return { ok: false, msg: '无效操作' };
    }
    const targetPos = mode === 'coords' ? dest : mode === 'toCross' ? dest : null;
    if (g.net || entry.net) {
      if (!g.net) return { ok: false, msg: '当前不是服务器房间' };
      try {
        if (mode === 'meTo' && entry.pos) {
          g.net.chat('/tp @s ' + entry.pos[0].toFixed(2) + ' ' + entry.pos[1].toFixed(2) + ' ' + entry.pos[2].toFixed(2));
          return { ok: true, msg: '已发送 /tp 指令（需要 OP 权限）' };
        }
        const nm = entry.name;
        if (mode === 'toMe') { g.net.chat('/tp ' + nm + ' ' + p.pos[0].toFixed(2) + ' ' + p.pos[1].toFixed(2) + ' ' + p.pos[2].toFixed(2)); return { ok: true, msg: '已发送 /tp 指令（需要 OP 权限）' }; }
        if (mode === 'toCross' || mode === 'coords') { g.net.chat('/tp ' + nm + ' ' + dest[0].toFixed(2) + ' ' + dest[1].toFixed(2) + ' ' + dest[2].toFixed(2)); return { ok: true, msg: '已发送 /tp 指令（需要 OP 权限）' }; }
      } catch (e) { return { ok: false, msg: '发送指令失败' }; }
      return { ok: false, msg: '未知操作' };
    }
    if (mode === 'meTo') {
      if (!entry.pos) return { ok: false, msg: '还没有对方的位置数据' };
      if (g.p2pHost) {
        if (entry.avatar && entry.dim !== undefined && entry.dim !== g.dim) return { ok: false, msg: '对方不在当前维度，无法直接传送' };
        if (entry.dim !== undefined && entry.dim !== g.dim) return { ok: false, msg: '对方不在当前维度，无法直接传送' };
        return applySelfTeleport(g, entry.pos.slice(0, 3), entry.yaw, entry.pitch);
      }
      if (g.p2pGuest) {
        const ref = entry.ref;
        if (!ref) return { ok: false, msg: '目标已离开' };
        const ok = g.p2pGuest.send({ t: 'tpreq', targets: [{ k: 'self' }], dest: { k: 'player', ref } });
        return { ok: !!ok, msg: ok ? '已请求传送到 ' + entry.name : '当前无法发送传送请求' };
      }
      return { ok: false, msg: '无联机连接' };
    }
    if (mode === 'toMe' || mode === 'toCross' || mode === 'coords') {
      let dp = mode === 'toMe' ? p.pos.slice(0, 3) : (dest || []).slice(0, 3);
      if (!dp.every(Number.isFinite)) return { ok: false, msg: '目标坐标无效' };
      if (g.p2pHost) {
        const av = entry.avatar;
        if (!av || av.dead) return { ok: false, msg: '对方不在当前维度或尚未就绪' };
        try {
          const ok = p2pTpHostApplyTargets(g, [av], { pos: dp });
          return { ok: !!ok, msg: ok ? '已把 ' + entry.name + ' 传送到目标位置' : '传送失败' };
        } catch (e) { return { ok: false, msg: '传送失败：' + (e && e.message || e) }; }
      }
      if (g.p2pGuest) {
        const ref = entry.ref;
        if (!ref) return { ok: false, msg: '目标已离开' };
        const d = mode === 'toMe' ? { k: 'player', ref: { k: 'self' } } : { k: 'pos', pos: dp };
        const ok = g.p2pGuest.send({ t: 'tpreq', targets: [ref], dest: d });
        return { ok: !!ok, msg: ok ? '已请求房主传送 ' + entry.name : '当前无法发送传送请求' };
      }
      return { ok: false, msg: '无联机连接' };
    }
    return { ok: false, msg: '未知操作' };
  }

  class DevPlayersScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '玩家管理');
      this.parent = parent; this.titleY = 10; this.page = 0; this._sig = ''; this.rowsPer = 5;
      this.refresh(true);
    }
    refresh(ask) {
      const g = this.game;
      if (ask) requestPlayerRefresh(g);
      this._sig = '';
      if (g.ui && g.ui.screen === this) this.layout();
    }
    layout() {
      const g = this.game, u = g.ui, W = u.w, Hh = u.h;
      const list = playerEntries(g);
      const top = 30, bottom = Hh - 54;
      const per = Math.max(2, Math.min(12, Math.floor((bottom - top) / 22)));
      this.rowsPer = per;
      const pages = Math.max(1, Math.ceil(list.length / per));
      if (this.page >= pages) this.page = pages - 1;
      if (this.page < 0) this.page = 0;
      const widgets = [];
      const start = this.page * per;
      for (let i = 0; i < per; i++) {
        const e = list[start + i]; if (!e) break;
        const id = e.id;
        widgets.push({
          x: 4, y: top + i * 22, w: W - 8, h: 20,
          label: () => {
            const cur = playerEntries(g).find((x) => x.id === id);
            if (!cur) return '（已离开）';
            const d = entryDist(g, cur);
            const pos = cur.pos ? `${Math.floor(cur.pos[0])} ${Math.floor(cur.pos[1] + (g.world.minY || 0))} ${Math.floor(cur.pos[2])}` : '位置未知';
            return fitText(`[${roleTagOf(cur)}] ${cur.name} · ${pos} · ${Math.round(d)}m`, W - 20);
          },
          onClick: () => { if (playerEntries(g).some((x) => x.id === id)) u.open(new DevPlayerDetailScreen(g, this, id)); else { u.message('该玩家已离开', '#FFAA00'); this.refresh(false); } },
          tip: ['点击查看坐标 / 生命 / 饥饿 / 物品栏 / 传送操作'],
        });
      }
      // 底部分页行
      const by = Hh - 50;
      widgets.push({ x: 4, y: by, w: 34, h: 18, label: '‹', onClick: () => { if (this.page > 0) { this.page--; this.layout(); } }, enabled: this.page > 0 });
      widgets.push({ x: 40, y: by + 5, w: 54, h: 10, text: () => (this.page + 1) + '/' + pages, color: '#C8C8C8' });
      widgets.push({ x: 96, y: by, w: 34, h: 18, label: '›', onClick: () => { if (this.page < pages - 1) { this.page++; this.layout(); } }, enabled: this.page < pages - 1 });
      const rw = Math.min(110, Math.max(60, W - 138));
      widgets.push({ x: W - rw - 4, y: by, w: rw, h: 18, label: '刷新数据', onClick: () => { this.refresh(true); u.message('已请求房客刷新最新位置与物品栏', '#FFFF55'); } });
      const bw = Math.min(200, W - 8);
      widgets.push({ x: (W - bw) / 2, y: Hh - 28, w: bw, h: 20, label: '返回', onClick: () => u.open(this.parent) });
      this.widgets = widgets;
      this._sig = list.map((x) => x.id + ':' + (x.name || '')).join('|');
    }
    drawExtra(ui) {
      const g = this.game, c = ui.ctx;
      const list = playerEntries(g);
      const sig = list.map((x) => x.id + ':' + (x.name || '') + ':' + (x.pos ? 1 : 0)).join('|');
      if (this._sig && sig !== this._sig) {
        this._sig = sig;
        if (!this._re) { this._re = true; setTimeout(() => { this._re = false; if (g.ui.screen === this) this.layout(); }, 0); }
      }
      const H = g.p2pHost, G = g.p2pGuest, N = g.net;
      const where = H ? 'P2P 房间（房主）' : G ? 'P2P 房间（房客）' : (N && N.connected ? '服务器房间' : '单人世界');
      Font.center(c, fitText('联机中所有人 · ' + where + ' · 共 ' + list.length + ' 人', ui.w - 8), ui.w / 2, 21, '#80FF80');
    }
    onEsc() { this.game.ui.open(this.parent); }
  }
  window.DevPlayersScreen = DevPlayersScreen;

  class DevPlayerDetailScreen extends MenuScreen {
    constructor(game, parent, entryId) {
      super(game, '玩家详情');
      this.parent = parent; this.entryId = entryId; this.titleY = 8; this._sig = '';
    }
    get entry() { return playerEntries(this.game).find((x) => x.id === this.entryId) || null; }
    layout() {
      const g = this.game, u = g.ui, W = u.w, Hh = u.h;
      const e = this.entry;
      const narrow = W < 320;
      const bw = narrow ? Math.floor((W - 12) / 2) : Math.min(150, Math.floor((W - 12) / 2));
      const x0 = (W - (bw * 2 + 4)) / 2;
      const widgets = [];
      const short = Hh < 230;
      const cell = short ? 17 : 18, gridW = cell * 9 + 1;
      this.short = short; this.cell = cell; this.gridW = gridW;
      this.gridX = Math.floor((W - gridW) / 2); this.gridY = short ? 50 : (narrow ? 70 : 48);
      const self = !e || e.self;
      const rows = [];
      if (e && !self) {
        rows.push([['传送到TA的位置', 'tpMe', '把自己传送到这个玩家的位置'], ['把TA传送到我这里', 'toMe', '把对方传送到你现在的位置']]);
        rows.push([['TA→准星方块', 'toCross', '把对方传送到你准星指着的方块上方'], ['修改TA坐标…', 'coords', '输入 X/Y/Z，把对方传送到指定坐标']]);
      } else {
        rows.push([['修改我的坐标…', 'selfcoords', '输入 X/Y/Z 传送自己（联机时请求房主执行）'], ['刷新物品栏', 'refresh', '刷新物品栏数据']]);
      }
      rows.push([['刷新', 'refresh', '房主会向房客请求最新状态与物品栏'], ['返回', 'back', '返回玩家列表']]);
      const step = short ? 20 : 22, bh = short ? 18 : 19;
      const by = short ? 129 : Math.max(128, Hh - 28 - rows.length * 22 - 4);
      this.by = by;
      rows.forEach((pair, ri) => {
        pair.forEach(([label, kind, tip], ci) => {
          widgets.push({
            x: x0 + ci * (bw + 4), y: by + ri * step, w: bw, h: bh, label,
            tint: kind === 'back' || kind === 'refresh' ? null : kind === 'coords' || kind === 'selfcoords' ? 'blue' : 'gold',
            onClick: () => this.action(kind), tip: [tip],
          });
        });
      });
      this.widgets = widgets;
    }
    action(kind) {
      const g = this.game, u = g.ui, e = this.entry;
      if (kind === 'back') { u.open(this.parent); return; }
      if (kind === 'refresh') { requestPlayerRefresh(g); u.message('已刷新玩家数据', '#FFFF55'); return; }
      if (!e) { u.message('该玩家已离开', '#FFAA00'); return; }
      if (kind === 'selfcoords') { u.open(new DevPlayerCoordScreen(g, this, e.id)); return; }
      if (kind === 'coords') { u.open(new DevPlayerCoordScreen(g, this, e.id)); return; }
      let res;
      if (kind === 'tpMe') res = applyEntryTeleport(g, e, null, 'meTo');
      else if (kind === 'toMe') res = applyEntryTeleport(g, e, null, 'toMe');
      else if (kind === 'toCross') {
        const t = g.target;
        if (!t || !t.pos) { u.message('准星没有对准方块', '#FFAA00'); return; }
        const dp = [t.pos[0] + 0.5, t.pos[1] + 1.01, t.pos[2] + 0.5];
        res = applyEntryTeleport(g, e, dp, 'toCross');
      }
      if (res) {
        u.message(res.msg, res.ok ? '#55FF55' : '#FF5555');
        if (res.ok) this.layout();
      }
    }
    drawExtra(ui) {
      const g = this.game, c = ui.ctx, e = this.entry;
      if (!e) { Font.center(c, '该玩家已离开', ui.w / 2, 90, '#FF5555'); return; }
      const minY = g.world.minY || 0;
      const short = this.short || ui.h < 230;
      const nar = !short && ui.w < 320;
      const ly1 = short ? 19 : 20, ly2 = short ? 29 : 30, ly3 = short ? 38 : 40;
      const pos = e.pos ? `${e.pos[0].toFixed(1)} / ${(e.pos[1] + minY).toFixed(1)} / ${e.pos[2].toFixed(1)}` : '位置未知';
      const dim = dimLabel(g, e.dim);
      const dist = Math.round(entryDist(g, e));
      const hp = e.health != null ? Number(e.health).toFixed(1) + '/' + (e.maxHealth || 20) : '?';
      const food = e.food != null ? Math.round(e.food) + '/20' : '?';
      const ping = e.ping != null ? Math.round(e.ping) + 'ms' : '—';
      let invY = ly3;
      if (nar) {
        // 手机竖屏：状态拆成四行，位置、血量/饥饿/模式/延迟不再挤在一行被截断
        const modeCn = ({ survival: '生存', creative: '创造', adventure: '冒险', spectator: '旁观' })[e.mode] || (e.mode != null ? e.mode : '—');
        Font.center(c, fitText(`[${roleTagOf(e)}] ${e.name}　${dim}　距你 ${dist}m`, ui.w - 8), ui.w / 2, 22, '#FFE27A');
        Font.center(c, fitText(`位置 ${pos}`, ui.w - 8), ui.w / 2, 34, '#C8C8C8');
        Font.center(c, fitText(`生命 ${hp}　饥饿 ${food}　${modeCn}　${ping}`, ui.w - 8), ui.w / 2, 46, '#C8C8C8');
        invY = 58;
      } else {
        Font.center(c, fitText(`[${roleTagOf(e)}] ${e.name}　${pos}　${dim}　距你 ${dist}m`, ui.w - 8), ui.w / 2, ly1, '#FFE27A');
        Font.center(c, fitText(`生命 ${hp}　饥饿 ${food}　模式 ${e.mode != null ? e.mode : '—'}　延迟 ${ping}　XP ${e.xp != null ? Math.round(e.xp) : '—'}`, ui.w - 8), ui.w / 2, ly2, '#C8C8C8');
      }
      const inv = e.inv;
      if (Array.isArray(inv)) {
        const sm = summarizeInv(inv);
        const txt = `物品 ${sm.kinds}种/${sm.count}件：` + (sm.top.slice(0, 5).join(' ') || '空');
        Font.center(c, fitText(txt, ui.w - 8), ui.w / 2, invY, '#A8D8FF');
      } else {
        Font.center(c, fitText(e.self ? '物品栏读取中…' : (g.p2pHost ? '物品栏：尚未同步（点击刷新，房客需在房间内）' : '物品栏：仅房主可查看，房客看不到其他人背包'), ui.w - 8), ui.w / 2, invY, '#FFAA55');
      }
      // 物品栏网格：3 行主背包 + 快捷栏，共 36 格
      const cell = this.cell, gx = this.gridX, gy = this.gridY;
      c.fillStyle = 'rgba(8,12,20,0.5)';
      c.fillRect(gx - 2, gy - 2, this.gridW + 3, cell * 4 + 5 + 4);
      const slots = Array.isArray(inv) ? inv : null;
      const drawSlot = (si, col, row) => {
        const x = gx + col * cell, y = gy + row * cell + (row >= 3 ? 3 : 0);
        c.fillStyle = 'rgba(40,44,52,0.85)'; c.fillRect(x, y, cell - 1, cell - 1);
        c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, cell - 2, cell - 2);
        if (slots) {
          const s = slots[si];
          if (s && s.id != null && s.count) {
            try { ui.drawItem(s, cell <= 17 ? x : x + 1, cell <= 17 ? y : y + 1); } catch (err) {}
          }
        }
      };
      for (let r = 0; r < 3; r++) for (let col = 0; col < 9; col++) drawSlot(9 + r * 9 + col, col, r);
      for (let col = 0; col < 9; col++) drawSlot(col, col, 3);
      if (!slots) Font.center(c, Array.isArray(inv) ? '' : '无物品栏数据', gx + this.gridW / 2, gy + cell * 2, '#909090');
    }
    onEsc() { this.game.ui.open(this.parent); }
  }
  window.DevPlayerDetailScreen = DevPlayerDetailScreen;

  class DevPlayerCoordScreen extends FormScreen {
    constructor(game, parent, entryId) {
      super(game, '修改玩家坐标', parent);
      this.parent = parent; this.entryId = entryId; this.titleY = 12;
      const e = playerEntries(game).find((x) => x.id === entryId);
      const p = (e && e.pos) || game.player.pos;
      const minY = (game.world && game.world.minY) || 0;
      this.x = String(Math.floor(p[0])); this.y = String(Math.floor(p[1] + minY)); this.z = String(Math.floor(p[2]));
      this.who = e ? e.name : '玩家';
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2;
      const fw = Math.min(94, Math.floor((u.w - 20) / 3) - 4);
      if (u.w < 320) {
        const W = u.w;
        this.fields = {};
        this.addField('x', 8, 48, Math.floor((W - 20) / 3), 'X', 12);
        this.addField('y', 8 + Math.floor((W - 20) / 3) + 4, 48, Math.floor((W - 20) / 3), 'Y', 12);
        this.addField('z', 8 + 2 * (Math.floor((W - 20) / 3) + 4), 48, Math.floor((W - 20) / 3), 'Z', 12);
      } else {
        this.fields = {};
        this.addField('x', cx - 146, 50, 90, 'X', 12);
        this.addField('y', cx - 46, 50, 90, 'Y（世界高度）', 12);
        this.addField('z', cx + 54, 50, 90, 'Z', 12);
      }
      const bw = Math.min(110, Math.floor((u.w - 20) / 2));
      this.widgets = [
        { x: u.w / 2 - bw - 4, y: 82, w: bw, h: 20, label: '确认传送', gold: true, onClick: () => this.submit(), tip: ['把 ' + this.who + ' 传送到这组坐标'] },
        { x: u.w / 2 + 4, y: 82, w: bw, h: 20, label: '返回', onClick: () => this.back() },
      ];
    }
    submit() {
      const g = this.game, e = playerEntries(g).find((x) => x.id === this.entryId);
      if (!e) { this.say('该玩家已离开', true); return; }
      const minY = (g.world && g.world.minY) || 0;
      const x = Number(String(this.x).trim()), yy = Number(String(this.y).trim()) - minY, z = Number(String(this.z).trim());
      if (![x, yy, z].every(Number.isFinite)) { this.say('请输入有效的数字坐标', true); return; }
      const res = applyEntryTeleport(g, e, [x, yy, z], e.self ? 'coords' : (g.p2pHost || g.net || e.net ? 'coords' : 'coords'));
      if (res.ok) { g.ui.hideInput(); g.ui.message(res.msg, '#55FF55'); g.ui.open(this.parent); }
      else this.say(res.msg, true);
    }
    drawExtra(ui) {
      Font.center(ui.ctx, fitText('目标：' + this.who, ui.w - 8), ui.w / 2, 24, '#FFE27A');
      this.drawFields(ui);
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }
  window.DevPlayerCoordScreen = DevPlayerCoordScreen;

  // =========================================================================
  // 7. 方块标记 / 方块标题（ESP 线框 + HUD 名称与距离）
  // =========================================================================
  function ensureMarkSettings(g) {
    const s = g && g.settings; if (!s) return null;
    if (!Array.isArray(s.blockMarks)) s.blockMarks = [];
    if (!Array.isArray(s.blockPins)) s.blockPins = [];
    if (s.blockMarkEsp === undefined) s.blockMarkEsp = false;
    if (s.blockMarkR === undefined) s.blockMarkR = 4;
    if (s.blockMarkLabels === undefined) s.blockMarkLabels = true;
    if (s.blockMarkPins === undefined) s.blockMarkPins = true;
    return s;
  }
  const MARK_PRESETS = {
    ore: (k) => /_ore$/.test(k) || k === 'ancient_debris',
    container: (k) => ['chest', 'trapped_chest', 'barrel', 'shulker_box', 'ender_chest', 'hopper', 'furnace', 'blast_furnace', 'smoker', 'crafting_table', 'anvil'].includes(k),
    spawner: (k) => k === 'spawner' || k === 'trial_spawner',
    portal: (k) => ['end_portal_frame', 'lodestone', 'beacon', 'enchanting_table', 'respawn_anchor', 'nether_portal', 'end_portal'].includes(k) || /shulker_box$/.test(k),
  };
  function presetKeys(name) {
    const out = [];
    for (const k in BID) if (BID[k] != null && BLOCKS[BID[k]] && MARK_PRESETS[name](k)) out.push(k);
    return out;
  }
  function togglePreset(g, name) {
    const s = ensureMarkSettings(g), keys = presetKeys(name), cur = new Set(s.blockMarks);
    const all = keys.length && keys.every((k) => cur.has(k));
    if (all) for (const k of keys) cur.delete(k);
    else for (const k of keys) cur.add(k);
    s.blockMarks = [...cur].filter((k) => BID[k] != null);
    g._markCache = null; g._markKeySig = '';
    g.saveSettings();
  }
  function markColorFor(key) {
    if (/^(chest|trapped_chest|barrel|shulker_box|ender_chest|hopper|furnace|blast_furnace|smoker|crafting_table|anvil)$/.test(key) || /shulker_box$/.test(key)) return [1, 0.82, 0.25, 0.9];
    if (key === 'spawner' || key === 'trial_spawner') return [1, 0.28, 0.28, 0.9];
    if (/diamond/.test(key)) return [0.25, 1, 1, 0.9];
    if (/emerald/.test(key)) return [0.25, 1, 0.45, 0.9];
    if (/gold/.test(key)) return [1, 0.85, 0.2, 0.9];
    if (/iron/.test(key)) return [1, 0.65, 0.55, 0.85];
    if (/coal/.test(key)) return [0.75, 0.75, 0.75, 0.8];
    if (/redstone/.test(key)) return [1, 0.25, 0.25, 0.85];
    if (/lapis/.test(key)) return [0.3, 0.5, 1, 0.85];
    if (/copper/.test(key)) return [1, 0.55, 0.3, 0.85];
    if (/quartz/.test(key)) return [0.95, 0.9, 0.8, 0.8];
    if (/ancient_debris/.test(key)) return [0.75, 0.45, 0.3, 0.9];
    if (/portal|lodestone|beacon|anchor|enchanting/.test(key)) return [0.45, 0.8, 1, 0.9];
    const h = hashStr(key) % 360;
    return hslToRgb(h / 360, 0.72, 0.56).concat([0.85]);
  }
  function hslToRgb(h, s, l) {
    const f = (n) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return [f(0), f(8), f(4)];
  }
  function scanMarkedBlocks(g, force) {
    const s = ensureMarkSettings(g);
    const now = performance.now();
    const phone = typeof TouchDevice !== 'undefined' && TouchDevice.kind === 'phone';
    if (!force && now - (g._markAt || 0) < (phone ? 1800 : 900)) return g._markCache || [];
    g._markAt = now;
    if (!s || !s.blockMarkEsp || !g.world || !g.player || !s.blockMarks.length) { g._markCache = []; return []; }
    const R = clamp(Math.round(Number(s.blockMarkR) || 4), 2, 8);
    const marksKey = s.blockMarks.join(',');
    const sig = marksKey + '|' + R + '|' + (g.dim || 0);
    if (g._markKeySig === sig && g._markCache && g._markCacheDir && !force) return g._markCache;
    if (!g._markIds || g._markKeySig !== marksKey) {
      g._markIds = new Set();
      for (const k of s.blockMarks) if (BID[k] != null) g._markIds.add(BID[k]);
    }
    const ids = g._markIds;
    if (!ids.size) { g._markCache = []; g._markKeySig = sig; return []; }
    const p = g.player.pos, pcx = Math.floor(p[0] / 16), pcz = Math.floor(p[2] / 16);
    const cap = phone ? 64 : 120;
    // 最大堆：只保留离玩家最近的 cap 个匹配方块。之前按区块遍历顺序先到先得，
    // 草方块等密集方块会把上限占满，全是背后的方块，正前方的反而扫不到。
    const heap = [];
    const farther = (a, b) => a[4] > b[4];
    const pushHeap = (ent) => {
      heap.push(ent); let i = heap.length - 1;
      while (i > 0) { const par = (i - 1) >> 1; if (!farther(heap[i], heap[par])) break; const t = heap[i]; heap[i] = heap[par]; heap[par] = t; i = par; }
    };
    const siftDown = (i) => {
      for (;;) {
        let l = i * 2 + 1, r = l + 1, big = i;
        if (l < heap.length && farther(heap[l], heap[big])) big = l;
        if (r < heap.length && farther(heap[r], heap[big])) big = r;
        if (big === i) break;
        const t = heap[i]; heap[i] = heap[big]; heap[big] = t; i = big;
      }
    };
    for (const ch of g.world.chunks.values()) {
      if (Math.abs(ch.cx - pcx) > R || Math.abs(ch.cz - pcz) > R || !ch.bs) continue;
      for (let se = 0; se < ch.bs.length; se++) {
        const sec = ch.bs[se]; if (!sec) continue;
        const full = sec.n === -1;
        if (!full) {
          let has = false;
          for (let k = 0; k < sec.n; k++) if (ids.has(sec.p[k])) { has = true; break; }
          if (!has) continue;
        }
        for (let j = 0; j < 4096; j++) {
          const id = full ? sec.d[j] : sec.p[sec.d[j]];
          if (!ids.has(id)) continue;
          const y = se * 16 + (j >> 8), x = ch.cx * 16 + (j & 15), z = ch.cz * 16 + ((j >> 4) & 15);
          const dx = x + 0.5 - p[0], dy = y + 0.5 - p[1], dz = z + 0.5 - p[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (heap.length < cap) pushHeap([x, y, z, id, d2]);
          else if (d2 < heap[0][4]) { heap[0] = [x, y, z, id, d2]; siftDown(0); }
        }
      }
    }
    heap.sort((a, b) => a[4] - b[4]);
    const found = heap.map((v) => [v[0], v[1], v[2], v[3]]);
    g._markCache = found; g._markKeySig = sig; g._markCacheDir = true;
    return found;
  }
  window.OpusMarkTools = { ensure: ensureMarkSettings, scan: scanMarkedBlocks, color: markColorFor, presets: MARK_PRESETS, presetKeys, togglePreset };

  function pushBox(v, x, y, z, r, g2, b, a, e) {
    e = e === undefined ? 0.004 : e;
    const c = [[x - e, y - e, z - e], [x + 1 + e, y - e, z - e], [x + 1 + e, y - e, z + 1 + e], [x - e, y - e, z + 1 + e], [x - e, y + 1 + e, z - e], [x + 1 + e, y + 1 + e, z - e], [x + 1 + e, y + 1 + e, z + 1 + e], [x - e, y + 1 + e, z + 1 + e]];
    const L = (p, q) => v.push(p[0], p[1], p[2], r, g2, b, a, q[0], q[1], q[2], r, g2, b, a);
    for (let i = 0; i < 4; i++) { L(c[i], c[(i + 1) % 4]); L(c[i + 4], c[(i + 1) % 4 + 4]); L(c[i], c[i + 4]); }
  }
  function drawMarkOverlay(g) {
    const s = ensureMarkSettings(g);
    if (!s || g.state !== 'play' || !g.world || !g.player) return;
    if (g.ui.hideHud || g.perspective === 2) return;
    const groups = new Map();
    if (s.blockMarkEsp) {
      const list = scanMarkedBlocks(g, false);
      for (const [x, y, z, id] of list) {
        const b = BLOCKS[id], key = b ? b.key : '';
        const col = markColorFor(key), cs = col.map((v) => v.toFixed(3)).join(',');
        if (!groups.has(cs)) groups.set(cs, { col, v: [] });
        pushBox(groups.get(cs).v, x, y, z, col[0], col[1], col[2], col[3], 0.004);
      }
    }
    if (s.blockMarkPins !== false && Array.isArray(s.blockPins)) {
      for (const pin of s.blockPins) {
        if (!pin || !Array.isArray(pin.pos)) continue;
        const col = Array.isArray(pin.col) && pin.col.length >= 3 ? [pin.col[0], pin.col[1], pin.col[2], 0.95] : [0.2, 1, 0.9, 0.95];
        const cs = 'pin:' + col.map((v) => v.toFixed(3)).join(',');
        if (!groups.has(cs)) groups.set(cs, { col, v: [] });
        pushBox(groups.get(cs).v, pin.pos[0], pin.pos[1], pin.pos[2], col[0], col[1], col[2], col[3], 0.03);
      }
    }
    if (!groups.size) return;
    const r = g.renderer, gl = r.gl;
    if (!gl) return;
    gl.disable(gl.DEPTH_TEST);
    try { for (const { v } of groups.values()) if (v.length) r.drawLines(v, [1, 1, 1, 1]); }
    finally { gl.enable(gl.DEPTH_TEST); }
  }

  function projectPoint(g, x, y, z, ui) {
    const m = g.renderer && g.renderer.vp;
    if (!m || !m.length) return null;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.05) return null;
    const nx = cx / cw, ny = cy / cw;
    if (nx < -1.15 || nx > 1.15 || ny < -1.15 || ny > 1.15) return null;
    return { x: (nx * 0.5 + 0.5) * ui.w, y: (1 - (ny * 0.5 + 0.5)) * ui.h, w: cw };
  }
  function drawMarkLabels(g, ui) {
    const s = ensureMarkSettings(g);
    if (!s || g.state !== 'play' || !g.player) return;
    if (ui.hideHud || g.perspective === 2 || s.blockMarkLabels === false) return;
    if (!s.blockMarkEsp && !(s.blockMarkPins !== false && s.blockPins && s.blockPins.length)) return;
    const p = g.player.pos, R = clamp(Math.round(Number(s.blockMarkR) || 4), 2, 8);
    const phone = typeof TouchDevice !== 'undefined' && TouchDevice.kind === 'phone';
    const items = [];
    if (s.blockMarkEsp) {
      for (const [x, y, z, id] of scanMarkedBlocks(g, false)) {
        const b = BLOCKS[id]; if (!b) continue;
        const dist = Math.hypot(x + 0.5 - p[0], y + 0.5 - p[1], z + 0.5 - p[2]);
        if (dist > R * 16 + 8) continue;
        items.push({ name: b.cn || b.key, x: x + 0.5, y: y + 0.9, z: z + 0.5, dist, col: markColorFor(b.key) });
      }
    }
    if (s.blockMarkPins !== false && Array.isArray(s.blockPins)) {
      for (const pin of s.blockPins) {
        if (!pin || !Array.isArray(pin.pos)) continue;
        const dist = Math.hypot(pin.pos[0] + 0.5 - p[0], pin.pos[1] + 0.5 - p[1], pin.pos[2] + 0.5 - p[2]);
        if (dist > 512) continue;
        items.push({ name: pin.name || '标记', x: pin.pos[0] + 0.5, y: pin.pos[1] + 1.05, z: pin.pos[2] + 0.5, dist, col: Array.isArray(pin.col) ? pin.col : [0.2, 1, 0.9], pin: true });
      }
    }
    items.sort((a, b) => (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || a.dist - b.dist);
    const cap = phone ? 12 : 24;
    const c = ui.ctx;
    const placed = [];
    let count = 0;
    for (const it of items) {
      if (count >= cap) break;
      const sp = projectPoint(g, it.x, it.y, it.z, ui);
      if (!sp) continue;
      if (sp.x < 4 || sp.x > ui.w - 4 || sp.y < 4 || sp.y > ui.h - 4) continue;
      const col = it.col, rgb = `rgb(${(col[0] * 255) | 0},${(col[1] * 255) | 0},${(col[2] * 255) | 0})`;
      const txt = fitText(it.name + ' ' + Math.round(it.dist) + 'm', 110);
      const tw = Font.width(txt) + 6;
      let tx = clamp(sp.x + 4, 2, ui.w - tw - 2), ty = clamp(sp.y - 10, 2, ui.h - 12);
      // 按实际文字矩形避让，避免密集方块（草方块等）标签糊成一片
      if (placed.some((q) => tx < q.x + q.w + 2 && tx + tw + 2 > q.x && ty < q.y + q.h + 1 && ty + 11 > q.y)) continue;
      c.save();
      c.strokeStyle = rgb; c.globalAlpha = 0.28; c.lineWidth = 1;
      c.beginPath(); c.moveTo(ui.w / 2, ui.h); c.lineTo(sp.x, sp.y); c.stroke();
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(0,0,0,0.58)'; c.fillRect(tx, ty, tw, 10);
      c.strokeStyle = rgb; c.strokeRect(tx + 0.5, ty + 0.5, tw - 1, 9);
      Font.draw(c, txt, tx + 3, ty + 1, '#FFFFFF', false);
      c.restore();
      placed.push({ x: tx, y: ty, w: tw, h: 10 });
      count++;
    }
  }

  // 开发者调试界面：方块标记 / 方块标题
  class DevBlockPickScreen extends FormScreen {
    constructor(game, parent) {
      super(game, '选择标记方块', parent);
      this.parent = parent; this.titleY = 8; this.query = ''; this.page = 0;
      this.all = [];
      for (const k in BID) {
        const id = BID[k], b = BLOCKS[id];
        if (id != null && b) this.all.push({ key: k, id, cn: b.cn || k });
      }
      this.all.sort((a, b) => String(a.cn).localeCompare(String(b.cn), 'zh'));
      this._listTop = 66;
    }
    filtered() {
      const q = String(this.query || '').trim().toLowerCase();
      if (!q) return this.all;
      return this.all.filter((x) => String(x.cn).toLowerCase().includes(q) || String(x.key).toLowerCase().includes(q));
    }
    layout() {
      const g = this.game, u = g.ui, W = u.w, Hh = u.h;
      this.fields = {};
      this.addField('query', 4, 42, W - 8, '搜索方块（中文名或英文 key）', 32, (v) => { this.query = v; this.page = 0; return v; });
      const list = this.filtered(), per = Math.max(4, Math.min(14, Math.floor((Hh - this._listTop - 30) / 16)));
      const pages = Math.max(1, Math.ceil(list.length / per));
      if (this.page >= pages) this.page = pages - 1;
      if (this.page < 0) this.page = 0;
      this.pages = pages; this.per = per;
      const widgets = [];
      const start = this.page * per;
      for (let i = 0; i < per; i++) {
        const it = list[start + i]; if (!it) break;
        widgets.push({
          x: 4, y: this._listTop + i * 16, w: W - 8, h: 15,
          label: () => {
            const s = ensureMarkSettings(g), on = s.blockMarks.includes(it.key);
            return fitText((on ? '[✓] ' : '[ ] ') + it.cn + ' · ' + it.key, W - 16);
          },
          onClick: () => {
            const s = ensureMarkSettings(g), idx = s.blockMarks.indexOf(it.key);
            if (idx >= 0) s.blockMarks.splice(idx, 1); else s.blockMarks.push(it.key);
            g._markCache = null; g._markKeySig = ''; g.saveSettings();
            this.layout();
          },
          tip: ['点击加入 / 取消标记 «' + it.cn + '»'],
        });
      }
      const by = Hh - 24;
      widgets.push({ x: 4, y: by, w: 30, h: 18, label: '‹', enabled: this.page > 0, onClick: () => { if (this.page > 0) { this.page--; this.layout(); } } });
      widgets.push({ x: 38, y: by + 5, w: 50, h: 10, text: () => (this.page + 1) + '/' + pages, color: '#C8C8C8' });
      widgets.push({ x: 92, y: by, w: 30, h: 18, label: '›', enabled: this.page < pages - 1, onClick: () => { if (this.page < pages - 1) { this.page++; this.layout(); } } });
      const bw = Math.max(56, W - 128);
      widgets.push({ x: W - bw - 4, y: by, w: bw, h: 18, label: '返回', onClick: () => this.back() });
      this.widgets = widgets;
      if (this.game.ui.screen === this && this.field === null) { this.field = 'query'; this.focus('query'); }
    }
    drawExtra(ui) {
      this.drawFields(ui);
      const s = ensureMarkSettings(this.game);
      Font.center(ui.ctx, fitText('已选 ' + s.blockMarks.length + ' 种 · 共 ' + this.filtered().length + ' 个结果', ui.w - 8), ui.w / 2, 20, '#80FF80');
    }
    back() { this.game.ui.hideInput(); this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
    close() { this.game.ui.hideInput(); }
  }
  window.DevBlockPickScreen = DevBlockPickScreen;

  class DevBlockMarkScreen extends OptionsListScreen {
    constructor(game, parent) { super(game, parent, '方块标记 / 方块标题', 'blockmark'); this.titleY = 10; }
    layout() { ensureMarkSettings(this.game); super.layout(); }
    options() {
      const g = this.game, s = ensureMarkSettings(g), onoff = (v) => v ? '开' : '关';
      const mark = (name) => { const keys = presetKeys(name), cur = new Set(s.blockMarks); return keys.length && keys.every((k) => cur.has(k)); };
      const togglePresetOpt = (name, text, tip) => ({
        label: () => text + (mark(name) ? ' ✓' : ''),
        onClick: () => { togglePreset(g, name); this.layout(); },
        tip,
      });
      return [
        { label: () => '方块标记（ESP 线框）：' + onoff(s.blockMarkEsp), wide: true, gold: true,
          onClick: () => {
            s.blockMarkEsp = !s.blockMarkEsp;
            if (s.blockMarkEsp && !s.blockMarks.length) {
              for (const k of ['chest', 'spawner', 'diamond_ore', 'ancient_debris']) if (BID[k] != null) s.blockMarks.push(k);
            }
            g._markCache = null; g._markKeySig = ''; g.saveSettings();
            g.ui.message('方块标记：' + (s.blockMarkEsp ? '已开启（' + s.blockMarks.length + ' 种方块）' : '已关闭'), '#FFFF55');
            this.layout();
          },
          tip: ['附近已加载区块里，选中的方块会隔墙显示彩色线框', '纯客户端显示，不改变世界；参考调试客户端 ESP'] },
        { label: () => '方块标题（名字 + 距离）：' + onoff(s.blockMarkLabels !== false), wide: true,
          onClick: () => { s.blockMarkLabels = s.blockMarkLabels === false; g.saveSettings(); },
          tip: ['在标记方块上显示中文名与距离，并用细线连到屏幕下方', '关掉后只画 3D 线框'] },
        { slider: true, wide: true, value: (clamp(Number(s.blockMarkR) || 4, 2, 8) - 2) / 6,
          label: () => '标记范围：' + clamp(Math.round(Number(s.blockMarkR) || 4), 2, 8) + ' 个区块',
          onChange: (v) => { s.blockMarkR = Math.round(2 + v * 6); g._markCache = null; g.saveSettings(); },
          tip: ['以你附近为中心扫描已加载区块；手机上建议 3～4 个区块'] },
        { label: () => '选择方块…（已选 ' + s.blockMarks.length + ' 种）', wide: true, gold: true,
          onClick: () => g.ui.open(new DevBlockPickScreen(g, this)),
          tip: ['按中文名或英文 key 搜索所有方块，逐个勾选/取消'] },
        togglePresetOpt('ore', '矿石', ['一键选中/取消所有矿石类方块（含远古残骸）']),
        togglePresetOpt('container', '容器', ['一键选中/取消常见存储与熔炉方块（箱子/桶/漏斗/熔炉等）']),
        togglePresetOpt('spawner', '刷怪笼', ['一键选中/取消刷怪笼与试炼刷怪笼']),
        togglePresetOpt('portal', '传送门/特殊', ['末地传送门框架、磁石、信标、附魔台、重生锚、传送门等']),
        { label: () => '清空已选方块（当前 ' + s.blockMarks.length + ' 种）', wide: true,
          onClick: () => { s.blockMarks = []; g._markCache = null; g._markKeySig = ''; g.saveSettings(); this.layout(); },
          tip: ['清空后可以重新选预设或单个方块'] },
        { label: () => '准星标记显示：' + onoff(s.blockMarkPins !== false), wide: true,
          onClick: () => { s.blockMarkPins = s.blockMarkPins === false; g.saveSettings(); },
          tip: ['显示 / 隐藏你手动标记的准星方块（青色加粗框）'] },
        { label: () => '标记准星方块：' + (g.target && g.target.pos ? ((BLOCKS[g.world.getBlock(...g.target.pos)] || {}).cn || '方块') + ' @ ' + g.target.pos.join(',') : '准星未对准方块'), wide: true,
          onClick: () => {
            if (!g.target || !g.target.pos) { g.ui.message('准星没有对准方块', '#FFAA00'); return; }
            const pos = g.target.pos.map((v) => v | 0);
            if (s.blockPins.some((p) => p && p.pos && p.pos[0] === pos[0] && p.pos[1] === pos[1] && p.pos[2] === pos[2])) { g.ui.message('这个位置已经标记过了', '#FFAA00'); return; }
            const b = BLOCKS[g.world.getBlock(...pos)];
            s.blockPins.push({ name: b ? (b.cn || b.key) : '标记', pos });
            if (s.blockPins.length > 64) s.blockPins.shift();
            g.saveSettings();
            g.ui.message('已标记准星方块：' + (b ? (b.cn || b.key) : '方块'), '#55FF55');
            this.layout();
          },
          tip: ['把当前准星指着的方块加入/移出“标记”列表', '标记会一直保留（最多 64 个），可以当作方块标题航点'] },
        { label: () => '清空准星标记（当前 ' + s.blockPins.length + ' 个）', wide: true,
          onClick: () => { s.blockPins = []; g.saveSettings(); this.layout(); },
          tip: ['清空所有手动标记的方块'] },
        { label: '恢复默认', wide: true,
          onClick: () => {
            s.blockMarkEsp = false; s.blockMarks = []; s.blockPins = []; s.blockMarkR = 4; s.blockMarkLabels = true; s.blockMarkPins = true;
            g._markCache = null; g._markKeySig = ''; g.saveSettings(); this.layout();
            g.ui.message('方块标记已恢复默认', '#FFFF55');
          },
          tip: ['关闭方块标记并清空已选方块与准星标记'] },
      ];
    }
    drawExtra(ui) {
      ui.listBackground(this.top, this.bottom);
      const g = this.game, s = ensureMarkSettings(g);
      let extra = '';
      if (s.blockMarkEsp) {
        const n = scanMarkedBlocks(g, false).length;
        extra = ' · 附近扫描到 ' + n + ' 个';
      }
      const hint = ui.h < 230 ? ' · 上下滑动' : '';
      Font.center(ui.ctx, fitText('纯客户端显示，不改存档 · 已选 ' + s.blockMarks.length + ' 种' + extra + hint, ui.w - 8), ui.w / 2, 23, '#80FF80');
    }
    back() { this.game.saveSettings(); this.game._markCache = null; this.game._markKeySig = ''; this.game.ui.open(this.parent); }
    onEsc() { this.back(); }
  }
  window.DevBlockMarkScreen = DevBlockMarkScreen;

  // =========================================================================
  // 8. 挂接到游戏循环、HUD 与开发者菜单
  // =========================================================================
  Game.prototype.scanMarkedBlocks = function (force) { return scanMarkedBlocks(this, force); };

  const _origDrawModOverlay = Game.prototype.drawModOverlay;
  Game.prototype.drawModOverlay = function () {
    const r = _origDrawModOverlay.apply(this, arguments);
    try { drawMarkOverlay(this); } catch (e) { try { window.__markErr = String(e && e.stack || e); } catch (_) {} }
    return r;
  };
  window.OpusProject = projectPoint;


  function drawRoomBadge(g, ui) {
    const H = g.p2pHost, G = g.p2pGuest;
    if (!H && !G) return;
    const r = (H && H.radio) || (G && G.radio) || null;
    const lines = [];
    if (r && r.on && tinySigMode(g)) lines.push('电台：' + OpusRoomRadio.stationName(r.st) + (OpusRoomRadio.muted ? '（本机静音）' : ''));
    if (OpusRoomVoice.micOn) lines.push('麦克风：开');
    if (!lines.length) return;
    const c = ui.ctx;
    const touch = (typeof touchOn === 'function' && touchOn(g)) || ui.touch;
    let y = (touch && ui.touch && typeof ui.touch.topInset === 'function' ? ui.touch.topInset() : 0) + 4;
    if (g.settings && g.settings.clientHud) y += 62;
    for (const s of lines) {
      const w = Font.width(s) + 8;
      c.fillStyle = 'rgba(8,12,20,0.55)'; c.fillRect(4, y, w, 12);
      Font.draw(c, s, 8, y + 2, '#FFE27A', false);
      y += 14;
    }
  }

  const _origDrawHUD = UI.prototype.drawHUD;
  UI.prototype.drawHUD = function () {
    const res = _origDrawHUD.apply(this, arguments);
    try {
      const g = this.game;
      if (g && g.state === 'play' && g.player && !this.hideHud && !(this.screen && !this.screen.isChat) && g.mode !== 'spectator') {
        Locator.draw(g, this);
        drawRoomBadge(g, this);
        drawMarkLabels(g, this);
      }
    } catch (e) { try { window.__roomHudErr = String(e && e.stack || e); } catch (_) {} }
    return res;
  };

  const _origTick = Game.prototype.tick;
  Game.prototype.tick = function () {
    const res = _origTick.apply(this, arguments);
    try {
      this._roomFeatTick = (this._roomFeatTick || 0) + 1;
      if (this.state === 'play' && this._roomFeatTick % 20 === 0) {
        const H = this.p2pHost, G = this.p2pGuest;
        const activeRoom = (H && H.sigMode === 'ws') || (G && G.sigMode === 'ws');
        if (!activeRoom && OpusRoomRadio.cur) OpusRoomRadio.stop();
        else OpusRoomRadio.syncRoom(false);
        // 如果房间已经结束，停止语音录音避免一直占着麦克风
        if (!H && !G && OpusRoomVoice.micOn) OpusRoomVoice.stopMic();
      }
    } catch (e) {}
    return res;
  };

  if (typeof DeveloperScreen !== 'undefined' && !DeveloperScreen.prototype.__opusRoomFeat) {
    DeveloperScreen.prototype.__opusRoomFeat = true;
    const _devOpts = DeveloperScreen.prototype.options;
    DeveloperScreen.prototype.options = function () {
      const list = _devOpts.call(this);
      if (!Array.isArray(list) || !list.length) return list;
      const g = this.game;
      const inject = [
        { label: () => (g.ui.w < 320 ? '玩家管理（位置/物品栏）…' : '玩家管理（联机所有人：位置 / 物品栏 / 传送）…'), wide: true, gold: true,
          onClick: () => g.ui.open(new DevPlayersScreen(g, this)),
          tip: ['列出联机房间里所有人（自己、房主、房客）的坐标、距离、生命、饥饿、延迟',
            '点进详情查看完整物品栏与物品数量；可以传送到对方、把对方传送到你或准星方块、修改坐标',
            '房主打开后会立即向房客请求最新背包数据（房客 10 秒自动同步一次）'] },
        { label: () => (g.ui.w < 320 ? '方块标记：' : '方块标记 / 方块标题：') + (ensureMarkSettings(g).blockMarkEsp ? '开' : '关') + (g.ui.w < 320 ? '（' + ensureMarkSettings(g).blockMarks.length + '种）…' : '（已选 ' + ensureMarkSettings(g).blockMarks.length + ' 种）…'), wide: true, gold: true,
          onClick: () => g.ui.open(new DevBlockMarkScreen(g, this)),
          tip: ['类似调试客户端 ESP：附近选中的方块隔墙显示彩色线框 + 中文名与距离',
            '可搜索勾选任意方块、一键选矿石/容器/刷怪笼预设、标记准星方块作为航点'] },
      ];
      // 放在种子地图和小地图设置之后，方便找
      list.splice(Math.min(4, list.length), 0, ...inject);
      return list;
    };
  }
  if (typeof ModsScreen !== 'undefined' && !ModsScreen.prototype.__opusRoomFeat) {
    ModsScreen.prototype.__opusRoomFeat = true;
    const _modsOpts = ModsScreen.prototype.options;
    ModsScreen.prototype.options = function () {
      const list = _modsOpts.call(this);
      if (!Array.isArray(list) || !list.length) return list;
      const g = this.game;
      let at = 0;
      for (let i = 0; i < list.length; i++) if (list[i].label && typeof list[i].label === 'function' && /小地图设置/.test(String(list[i].label()))) { at = i + 1; break; }
      list.splice(at, 0, {
        label: () => (g.ui.w < 320 ? '方块标记：' : '方块标记 / 方块标题：') + (ensureMarkSettings(g).blockMarkEsp ? '开' : '关') + '…',
        onClick: () => g.ui.open(new DevBlockMarkScreen(g, this)),
        wide: true, gold: true,
        tip: ['附近选中的方块隔墙显示彩色线框 + 中文名与距离（纯客户端，不改存档）',
          '可搜索勾选任意方块、矿石/容器/刷怪笼预设、标记准星方块并显示方块标题'],
      });
      return list;
    };
  }
})();
