'use strict';
// ---------------------------------------------------------------------------
// 20261223e：接入官方 TinyMC 的好友系统与世界大厅（猫猫激战 / TinyMC 公共好友服务器）
//   - 好友：好友码、按昵称/好友码搜索添加、好友申请、私聊、邀请进房间
//   - 世界大厅：头像、消息滚动、玩家资料卡、房间邀请卡 / 玩家名片
//   - 主菜单左上角（小屏在按钮下方）显示「好友」「世界大厅」入口
// 接口与官方 TinyMC 相同：https://api.catmeowgo.top/tinymc/api/*
// ---------------------------------------------------------------------------
(function () {
  if (window.__OPUS_TINY_SOCIAL__) return;
  window.__OPUS_TINY_SOCIAL__ = true;
  const BASE = 'https://api.catmeowgo.top/tinymc';
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

  function myName() {
    try { if (typeof Account !== 'undefined' && Account && Account.name) return String(Account.name); } catch (e) {}
    try { if (typeof game !== 'undefined' && game && game.playerName) return String(game.playerName); } catch (e) {}
    return 'Steve';
  }
  function identity() {
    const name = myName();
    return { openId: 'tinymc:' + name, name };
  }
  function api(path, body) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 12000) : null;
    const opt = { method: body ? 'POST' : 'GET', cache: 'no-store' };
    if (body) { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(body); }
    if (ctl) opt.signal = ctl.signal;
    return fetch(BASE + path, opt).then((r) => r.text().then((t) => {
      let d = {};
      try { d = JSON.parse(t || '{}'); } catch (e) {}
      if (!r.ok || d.ok === false) {
        const err = new Error(d.error || ('HTTP ' + r.status));
        err.coins = d.coins;
        throw err;
      }
      return d;
    }), (e) => {
      if (e && e.name === 'AbortError') throw new Error('好友服务器超时');
      throw new Error('好友服务器连不上：' + (e && e.message || e));
    }).then((d) => { if (timer) clearTimeout(timer); return d; }, (e) => { if (timer) clearTimeout(timer); throw e; });
  }
  function hhmm(at) {
    const d = new Date(at || Date.now());
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  // ---- 当前皮肤头像（16×16 PNG dataURL） ----
  let headCache = null, headKey = null;
  function myHead() {
    try {
      const sk = (typeof Account !== 'undefined' && Account.data && Account.data.skin && Account.data.skin.skin) || '';
      if (headCache !== null && headKey === sk) return Promise.resolve(headCache);
      headKey = sk;
      function fromImg(src) {
        try {
          const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16;
          const x = cv.getContext('2d'); x.imageSmoothingEnabled = false;
          x.drawImage(src, 8, 8, 8, 8, 0, 0, 16, 16);
          headCache = cv.toDataURL('image/png'); return headCache;
        } catch (e) { return ''; }
      }
      function fallback() {
        try {
          const st = (typeof game !== 'undefined' && game && game.renderer && game.renderer.images && game.renderer.images.steve) || null;
          return st ? fromImg(st) : '';
        } catch (e) { return ''; }
      }
      if (!sk || typeof Skins === 'undefined' || !Skins.load) { headCache = fallback(); return Promise.resolve(headCache); }
      return Skins.load(sk).then((src) => { headCache = fromImg(src) || fallback(); return headCache; }, () => { headCache = fallback(); return headCache; });
    } catch (e) { return Promise.resolve(''); }
  }
  const headImgs = {};
  function headImg(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.length > 9000) return null;
    let e = headImgs[dataUrl];
    if (e === false) return null;
    if (!e) { e = new Image(); headImgs[dataUrl] = e; e.onerror = () => { headImgs[dataUrl] = false; }; e.src = dataUrl; }
    return e.complete && e.naturalWidth ? e : null;
  }
  function fallbackColor(name) {
    let h = 0; const s = String(name || '?');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return 'hsl(' + (h % 360) + ',55%,52%)';
  }
  function drawAvatar(c, dataUrl, name, x, y, sz) {
    const im = headImg(dataUrl);
    if (im) { c.imageSmoothingEnabled = false; c.drawImage(im, x, y, sz, sz); }
    else {
      c.fillStyle = fallbackColor(name); c.fillRect(x, y, sz, sz);
      Font.center(c, String(name || '?').slice(0, 1), x + sz / 2, y + Math.max(0, sz / 2 - 4), '#FFFFFF');
    }
    c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, sz - 1, sz - 1);
  }
  function wrapLines(text, maxW, maxLines) {
    text = String(text == null ? '' : text).replace(/\r/g, '');
    const lines = [];
    for (const para of text.split('\n')) {
      let cur = '';
      for (const ch of para) {
        if (Font.width(cur + ch) > maxW && cur) { lines.push(cur); cur = ch; }
        else cur += ch;
      }
      lines.push(cur);
      if (lines.length >= (maxLines || 99)) break;
    }
    const out = lines.slice(0, maxLines || 99);
    if (lines.length > out.length && out.length) {
      const last = out[out.length - 1];
      out[out.length - 1] = fitText(last + '…', maxW);
    }
    return out.length ? out : [''];
  }
  function roomCode(g) {
    try { if (g && g.p2pHost && g.p2pHost.code) return String(g.p2pHost.code).toUpperCase(); } catch (e) {}
    return '';
  }
  function inRoom(g) { return !!(g && (g.p2pHost || g.p2pGuest)); }
  function openRoomFromCard(screen, code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!code) { screen.note = '房间号是空的'; return; }
    const g = screen.game;
    if (g.p2pHost) { screen.note = '你正在开房间，先退出房间再加入别人的房间'; return; }
    if (g.p2pGuest) { screen.note = '你已经在房间里了，退出当前房间后再点邀请卡'; return; }
    try { g.ui.hideInput(); } catch (e) {}
    if (typeof joinLocalRoom === 'function') joinLocalRoom(g, code, screen);
    else screen.note = '当前版本不支持加入房间';
  }

  // =========================================================================
  // 玩家资料卡
  // =========================================================================
  class PersonCardScreen extends MenuScreen {
    constructor(game, parent, p) {
      super(game, '玩家资料');
      this.parent = parent || null;
      this.p = p || {};
      this.note = '';
      this.busy = false;
      this.loading = true;
      this.isFriend = false;
      this.isSelf = false;
      this.titleY = 12;
      this.blurBg = false; this.bgDim = 0.68;
      this.layout();
      this.load();
    }
    back() { try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(this.parent || new TitleScreen(this.game)); }
    onEsc() { this.back(); }
    load() {
      const me = identity();
      const code = String(this.p.code || '').toUpperCase();
      if (!code) { this.loading = false; return; }
      this.isSelf = code === (this.myCode || '') || (this.p.name || '') === me.name;
      if (this.p.head === undefined && this.p.name === me.name) myHead().then((h) => { if (h) this.p.head = h; }).catch(() => {});
      api('/api/friends/profile', { openId: me.openId, name: me.name }).then((d) => {
        this.myCode = (d.me && d.me.code) || '';
        if (code === this.myCode) this.isSelf = true;
        const fr = (d.friends || []).find((f) => String(f.code || '').toUpperCase() === code);
        this.isFriend = !!fr;
        if (fr) { this.friend = fr; if (!this.p.head && fr.head) this.p.head = fr.head; if (!this.p.name && fr.name) this.p.name = fr.name; }
        this.loading = false;
        if (this.game.ui.screen === this) this.layout();
      }, () => { this.loading = false; if (this.game.ui.screen === this) this.layout(); });
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, y = Math.floor(u.h / 2) + 26, self = this;
      const bw = Math.min(98, Math.floor((u.w - 12) / 2)), x1 = Math.round(cx - bw - 2), x2 = Math.round(cx + 2);
      this.widgets = [];
      if (this.isFriend && this.friend) {
        this.widgets.push(
          { x: x1, y, w: bw, h: 20, gold: true, label: '发消息', onClick: () => { try { u.hideInput(); } catch (e) {} u.open(new FriendChatScreen(self.game, self, self.friend, identity())); } },
          { x: x2, y, w: bw, h: 20, label: '关闭', onClick: () => self.back() });
      } else if (this.isSelf) {
        const sw = Math.min(100, u.w - 12);
        this.widgets.push({ x: Math.round(cx - sw / 2), y, w: sw, h: 20, label: '关闭', onClick: () => self.back() });
      } else {
        this.widgets.push(
          { x: x1, y, w: bw, h: 20, gold: true, enabled: !this.busy && !this.loading, label: this.busy ? '…' : '加为好友', onClick: () => self.add() },
          { x: x2, y, w: bw, h: 20, label: '关闭', onClick: () => self.back() });
      }
    }
    add() {
      if (this.busy || !this.p.code) return;
      const me = identity(), self = this;
      this.busy = true; this.note = '正在添加…'; this.layout();
      api('/api/friends/add', { openId: me.openId, name: me.name, code: String(this.p.code).toUpperCase() }).then((d) => {
        self.note = d.already ? '你们已经是好友了' : d.pending ? '好友申请已发送，等对方同意' : ('已加上 ' + ((d.friend && d.friend.name) || self.p.name || ''));
        if (d.already) self.isFriend = true;
      }, (e) => { self.note = '添加失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    drawExtra(ui) {
      const c = ui.ctx, cx = ui.w / 2, p = this.p, u = ui;
      const W = Math.min(u.w - 16, 260), top = Math.max(30, Math.floor(u.h / 2) - 58);
      drawCard(c, cx - W / 2, top, W, 66, false);
      drawAvatar(c, p.head || '', p.name || '玩家', cx - W / 2 + 8, top + 8, 28);
      Font.draw(c, fitText(String(p.name || '玩家'), W - 54), cx - W / 2 + 42, top + 10, '#FFFFFF');
      Font.draw(c, '好友码：' + (p.code || '-'), cx - W / 2 + 42, top + 25, '#A0A0A0');
      Font.draw(c, this.loading ? '读取资料…' : this.isSelf ? '这是你自己的名片' : this.isFriend ? '已经是好友了' : '在世界大厅里遇到的人', cx - W / 2 + 42, top + 39, '#808080');
      if (this.note) Font.center(c, fitText(this.note, u.w - 12), cx, top + W * 0 + 78, this.note.indexOf('失败') >= 0 ? '#FF8080' : '#FFD24A');
    }
  }

  // =========================================================================
  // 好友主页
  // =========================================================================
  class FriendsScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '好友');
      this.parent = parent || null;
      this.titleY = 6;
      this.blurBg = false; this.bgDim = 0.7;
      this.loading = true; this.error = ''; this.note = '';
      this.me = identity();
      this.code = ''; this.myCode = '';
      this.friends = []; this.invites = []; this.requests = []; this.sent = [];
      this.inputCode = ''; this.focusOn = false; this.busy = false;
      this._sr = []; this._srBtns = [];
      this.layout();
      this.load();
    }
    back() {
      this.stopBeat();
      try { this.game.ui.hideInput(); } catch (e) {}
      this.game.ui.open(this.parent || new TitleScreen(this.game));
    }
    onEsc() { this.back(); }
    stopBeat() { if (this._beat) { clearInterval(this._beat); this._beat = null; } }
    close() { this.stopBeat(); }
    load(silent) {
      if (!silent) { this.loading = true; this.error = ''; this.layout(); }
      const id = this.me, self = this;
      return api('/api/friends/profile', { openId: id.openId, name: id.name }).then((d) => {
        self.code = (d.me && d.me.code) || ''; self.myCode = self.code;
        self.friends = d.friends || []; self.invites = d.invites || []; self.requests = d.requests || []; self.sent = d.sent || [];
        self.error = '';
      }, (e) => { if (!silent) self.error = e && e.message || String(e); }).then(() => {
        self.loading = false;
        if (self.game.ui.screen === self) self.layout();
        if (!self._beat) self._beat = setInterval(() => {
          try { if (self.game.ui.screen === self && !self.busy) self.load(true); } catch (e) {}
        }, 25000);
      });
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, W = Math.min(u.w - 16, 340), x = Math.floor(cx - W / 2), self = this;
      this.x = x; this.W = W;
      this.inputRect = { x: x, y: 36, w: Math.max(40, W - 60), h: 18 };
      this.copyBtn = { x: x + W - 46, y: 16, w: 46, h: 16, label: '复制', onClick: () => self.copyCode() };
      this.addBtn = { x: x + W - 56, y: 36, w: 56, h: 18, label: self.busy ? '…' : '添加', glowBlue: true, onClick: () => self.addFriend() };
      const narrow = W < 280;
      let by, reqBtn;
      this.widgets = [this.copyBtn, this.addBtn];
      if (narrow) {
        const hw = Math.floor((W - 4) / 2);
        by = u.h - 24;
        this.widgets.push(
          { x: x, y: by, w: hw, h: 18, label: '刷新', onClick: () => self.load() },
          { x: x + hw + 4, y: by, w: hw, h: 18, label: '返回', onClick: () => self.back() },
          reqBtn = { x: x, y: by - 22, w: W, h: 18, glowBlue: self.requests.length > 0,
            label: '好友申请' + (self.requests.length ? ' (' + self.requests.length + ')' : '') + (self.sent.length ? ' · 已发 ' + self.sent.length : ''),
            onClick: () => { self.game.ui.hideInput(); self.game.ui.open(new FriendRequestsScreen(self.game, self)); } });
      } else {
        by = u.h - 24;
        this.widgets.push(
          { x: x, y: by, w: 54, h: 18, label: '刷新', onClick: () => self.load() },
          reqBtn = { x: x + 58, y: by, w: W - 116, h: 18, glowBlue: self.requests.length > 0,
            label: '好友申请' + (self.requests.length ? ' (' + self.requests.length + ')' : '') + (self.sent.length ? ' · 已发 ' + self.sent.length : ''),
            onClick: () => { self.game.ui.hideInput(); self.game.ui.open(new FriendRequestsScreen(self.game, self)); } },
          { x: x + W - 54, y: by, w: 54, h: 18, label: '返回', onClick: () => self.back() });
      }
      const top = 60, bottom = (narrow ? by - 24 : by) - 4, rowH = 26, gap = 2;
      const rows = [];
      if (!(this._sr && this._sr.length)) for (const inv of this.invites) {
        const ry = top + rows.length * (rowH + gap);
        rows.push({ kind: 'inv', inv, y: ry, h: rowH,
          joinBtn: { x: x + W - 50, y: ry + 4, w: 46, h: 18, label: '加入', gold: true, onClick: () => self.joinInvite(inv) } });
      }
      const maxFriends = Math.max(0, Math.floor((bottom - top) / (rowH + gap)) - rows.length);
      this.friendRows = [];
      if (this._sr && this._sr.length) { this._srBtns = []; return; }
      for (let j = 0; j < Math.min(this.friends.length, maxFriends); j++) {
        const f = this.friends[j], ry = top + rows.length * (rowH + gap);
        const row = {
          kind: 'friend', f, y: ry, h: rowH,
          invBtn: { x: x + W - 104, y: ry + 4, w: 44, h: 18, label: '邀请', onClick: () => self.invite(f) },
          chatBtn: { x: x + W - 57, y: ry + 4, w: 36, h: 18, label: '聊天', onClick: () => self.openChat(f) },
          delBtn: { x: x + W - 18, y: ry + 4, w: 18, h: 18, label: '×', tip: ['删除好友'], onClick: () => self.removeFriend(f) }
        };
        rows.push(row); this.friendRows.push(row);
      }
      for (const r of rows) {
        if (r.joinBtn) this.widgets.push(r.joinBtn);
        if (r.invBtn) { this.widgets.push(r.invBtn, r.chatBtn, r.delBtn); }
      }
    }
    copyCode() {
      if (!this.code) return;
      const self = this;
      copyText(this.code).then((ok) => { self.note = ok ? ('好友码 ' + self.code + ' 已复制，发给朋友吧') : ('好友码：' + self.code); });
    }
    focusInput() {
      const u = this.game.ui, r = this.inputRect, self = this;
      this.focusOn = true;
      u.showInput(r.x + 4, r.y + 4, r.w - 8, 12, this.inputCode, () => { self.addFriend(); }, {
        autofocus: true,
        onInput: (v) => { self.inputCode = String(v || '').slice(0, 24); },
        onEsc: () => { self.focusOn = false; self.inputCode = ''; try { u.hideInput(); } catch (e) {} },
        max: 24
      });
    }
    addFriend() {
      if (this.busy) return;
      const q = String(this.inputCode || '').trim();
      if (!q) { this.note = '输入好友码或 B站昵称'; return; }
      const up = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (/^[A-Z0-9]{6,12}$/.test(up)) { this.addByCode(up); return; }
      this.search(q);
    }
    search(q) {
      if (this.busy) return;
      const self = this, id = this.me;
      this.busy = true; this.note = '正在搜索…'; this._sr = []; this.layout();
      try { this.game.ui.hideInput(); } catch (e) {}
      this.focusOn = false;
      api('/api/friends/search', { openId: id.openId, name: id.name, q: q }).then((d) => {
        const res = d.results || [];
        self._sr = res; self.busy = false;
        self.note = res.length ? ('找到 ' + res.length + ' 个玩家，点「加好友」') : '没找到这个昵称的玩家（对方要先在游戏里进过世界大厅或好友界面）';
        if (self.game.ui.screen === self) self.layout();
      }, (e) => { self.busy = false; self.note = '搜索失败：' + (e && e.message || e); if (self.game.ui.screen === self) self.layout(); });
    }
    addByCode(code) {
      if (this.busy) return;
      const self = this, id = this.me;
      code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length < 6) { this.note = '好友码至少 6 位'; return; }
      this.busy = true; this.note = '正在添加…'; this.layout();
      try { this.game.ui.hideInput(); } catch (e) {}
      this.focusOn = false;
      api('/api/friends/add', { openId: id.openId, name: id.name, code }).then((d) => {
        self.friends = d.friends || self.friends; self.invites = d.invites || self.invites;
        self.requests = d.requests || self.requests; self.sent = d.sent || self.sent;
        const who = (d.friend && d.friend.name) || code;
        self.note = d.already ? ('你们已经是好友：' + who) : d.pending ? ('好友申请已发给 ' + who + '，等对方同意') : ('已经加上 ' + who);
        self.inputCode = ''; self._sr = []; self.busy = false;
        if (self.game.ui.screen === self) self.layout();
      }, (e) => { self.busy = false; self.note = '添加失败：' + (e && e.message || e); if (self.game.ui.screen === self) self.layout(); });
    }
    openChat(f) { try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(new FriendChatScreen(this.game, this, f, this.me)); }
    invite(f) {
      if (!f) return;
      const g = this.game;
      if (!g.p2pHost) { this.note = '还没开房间：进一个单人世界 → 按 Esc →「开房间」，再回来点「邀请」'; return; }
      const self = this, id = this.me;
      this.busy = true; this.note = '正在邀请…'; this.layout();
      api('/api/friends/invite', { openId: id.openId, name: id.name, to: f.code, code: g.p2pHost.code }).then((d) => {
        self.note = '已邀请 ' + (f.name || '好友') + ' · 房间 ' + (d.code || g.p2pHost.code);
      }, (e) => { self.note = '邀请失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    joinInvite(inv) {
      if (!inv || !inv.code) return;
      this.stopBeat();
      try { this.game.ui.hideInput(); } catch (e) {}
      api('/api/friends/decline', { openId: this.me.openId, name: this.me.name, from: inv.from }).catch(() => {});
      if (typeof joinLocalRoom === 'function') joinLocalRoom(this.game, inv.code, this.parent || this);
      else this.note = '当前版本不支持加入房间';
    }
    removeFriend(f) {
      if (!f) return;
      const self = this, id = this.me;
      api('/api/friends/remove', { openId: id.openId, name: id.name, code: f.code }).then((d) => {
        self.friends = (d.friends || []).filter ? (d.friends || []) : self.friends.filter((x) => x.code !== f.code);
        self.note = '已删除好友 ' + (f.name || f.code);
        if (self.game.ui.screen === self) self.layout();
      }, (e) => { self.note = '删除失败：' + (e && e.message || e); });
    }
    mouseDown(ui, mx, my, b) {
      if (b === 0 && this._srBtns) {
        for (const w of this._srBtns) {
          if (mx >= w.x && mx < w.x + w.w && my >= w.y && my < w.y + w.h) { w.onClick(); return; }
        }
      }
      const r = this.inputRect;
      if (b === 0 && r && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { this.focusInput(); return; }
      super.mouseDown(ui, mx, my, b);
    }
    drawExtra(ui) {
      const c = ui.ctx, x = this.x, W = this.W, cx = ui.w / 2;
      c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(x - 4, 16, W + 8, ui.h - 40);
      Font.draw(c, fitText('我的好友码：' + (this.code || (this.loading ? '读取中…' : '未连接')) + '（' + this.me.name + '）', W - 52), x, 20, '#FFFF55');
      const r = this.inputRect;
      ui.nine(this.focusOn ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
      if (!this.focusOn && !this.inputCode) Font.draw(c, fitText('输入好友码或 B站昵称…', r.w - 8), r.x + 4, r.y + 5, '#808080');
      else if (!this.focusOn) Font.draw(c, fitText(this.inputCode, r.w - 8), r.x + 4, r.y + 5, '#FFFFFF');
      const hasRes = !!(this._sr && this._sr.length);
      // 邀请列表
      if (!hasRes) for (let i = 0; i < this.invites.length; i++) {
        const inv = this.invites[i], iy = 60 + i * 28;
        c.fillStyle = 'rgba(80,120,255,0.25)'; c.fillRect(x - 2, iy, W + 4, 26);
        Font.draw(c, fitText((inv.name || '好友') + ' 邀请你加入房间 ' + (inv.code || ''), W - 56), x + 2, iy + 8, '#9FDCFF');
      }
      // 好友列表
      if (!hasRes) for (const row of (this.friendRows || [])) {
        const f = row.f, ry = row.y;
        const hov = ui.mouse.x >= x && ui.mouse.x < x + W && ui.mouse.y >= ry && ui.mouse.y < ry + row.h;
        c.fillStyle = hov ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.35)'; c.fillRect(x - 2, ry, W + 4, row.h);
        drawAvatar(c, f.head || '', f.name || '好友', x + 2, ry + 5, 16);
        c.fillStyle = f.online ? '#55FF55' : '#777777'; c.fillRect(x + 20, ry + 15, 5, 5);
        Font.draw(c, fitText(f.name || '好友', Math.max(30, W - 138)), x + 28, ry + 4, f.online ? '#FFFFFF' : '#B0B0B0');
        Font.draw(c, f.online ? '在线' : '离线', x + 28, ry + 15, f.online ? '#7FD87F' : '#808080');
      }
      if (!hasRes && !this.loading && !this.error && !this.friends.length && !this.invites.length) {
        Font.center(c, fitText('还没有好友：把上面的好友码发给朋友，或输入朋友的码', W - 8), cx, 118, '#A0A0A0');
      }
      if (this.loading && !this.code) Font.center(c, '正在读取好友列表…', cx, 118, '#A0A0A0');
      if (this.error) Font.center(c, fitText(this.error, W), cx, 118, '#FF8080');
      this._srBtns = [];
      const res = this._sr || [];
      if (res.length) {
        const n = Math.min(res.length, Math.max(1, Math.min(5, Math.floor((ui.h - 100) / 24))));
        const yy0 = Math.min(60, Math.max(44, 60));
        c.fillStyle = 'rgba(0,0,0,0.90)'; c.fillRect(x - 2, yy0 - 2, W + 4, n * 24 + 4);
        for (let i = 0; i < n; i++) {
          const rr = res[i], ry = yy0 + i * 24;
          drawAvatar(c, rr.head || '', rr.name || '玩家', x + 2, ry + 3, 16);
          Font.draw(c, fitText(String(rr.name || '玩家') + (rr.online ? ' · 在线' : ' · 离线'), Math.max(30, W - 80)), x + 22, ry + 7, rr.online ? '#FFFFFF' : '#B0B0B0');
          const b = { x: x + W - 56, y: ry + 2, w: 52, h: 18, label: '加好友', gold: true, onClick: () => this.addByCode(rr.code) };
          this._srBtns.push(b);
          try { ui.button(b); } catch (e) {}
        }
      }
      if (this.note) Font.center(c, fitText(this.note, ui.w - 12), cx, this.W < 280 ? ui.h - 68 : ui.h - 36, this.note.indexOf('失败') >= 0 ? '#FF8080' : '#FFD24A');
    }
  }

  // =========================================================================
  // 好友申请
  // =========================================================================
  class FriendRequestsScreen extends MenuScreen {
    constructor(game, parent) {
      super(game, '好友申请');
      this.parent = parent || null;
      this.titleY = 6;
      this.blurBg = false; this.bgDim = 0.7;
      this.loading = true; this.error = ''; this.note = '';
      this.me = identity(); this.requests = []; this.busy = false;
      this.layout(); this.load();
    }
    back() { try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(this.parent || new FriendsScreen(this.game, null)); }
    onEsc() { this.back(); }
    load() {
      this.loading = true; this.error = ''; this.layout();
      const self = this, me = this.me;
      api('/api/friends/profile', { openId: me.openId, name: me.name }).then((d) => {
        self.requests = d.requests || [];
        if (self.parent) { self.parent.requests = self.requests; self.parent.friends = d.friends || self.parent.friends; }
      }, (e) => { self.error = e && e.message || String(e); }).then(() => {
        self.loading = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, W = Math.min(u.w - 16, 340), x = Math.floor(cx - W / 2), self = this;
      this.x = x; this.W = W;
      this.widgets = [
        { x: x, y: u.h - 24, w: 54, h: 18, label: '刷新', onClick: () => self.load() },
        { x: x + W - 54, y: u.h - 24, w: 54, h: 18, label: '返回', onClick: () => self.back() }];
      this.rows = [];
      const top = 26, rowH = 28;
      for (let i = 0; i < this.requests.length && top + i * rowH < u.h - 30; i++) {
        const r = this.requests[i], ry = top + i * rowH;
        const row = { r, y: ry, h: rowH,
          ok: { x: x + W - 96, y: ry + 5, w: 44, h: 18, label: '同意', glowBlue: true, onClick: () => self.accept(r) },
          no: { x: x + W - 48, y: ry + 5, w: 44, h: 18, label: '拒绝', onClick: () => self.decline(r) } };
        this.rows.push(row); this.widgets.push(row.ok, row.no);
      }
    }
    accept(r) {
      if (this.busy) return;
      this.busy = true; this.note = '正在同意…'; const self = this, me = this.me;
      api('/api/friends/accept', { openId: me.openId, name: me.name, from: r.from }).then((d) => {
        self.requests = d.requests || self.requests.filter((x) => x.from !== r.from);
        self.note = '已同意 ' + ((d.friend && d.friend.name) || r.name || '好友');
        if (self.parent) { self.parent.friends = d.friends || self.parent.friends; self.parent.requests = self.requests; }
      }, (e) => { self.note = '同意失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    decline(r) {
      if (this.busy) return;
      this.busy = true; this.note = '正在拒绝…'; const self = this, me = this.me;
      api('/api/friends/decline', { openId: me.openId, name: me.name, from: r.from }).then((d) => {
        self.requests = d.requests || self.requests.filter((x) => x.from !== r.from);
        self.note = '已拒绝 ' + (r.name || '好友申请');
        if (self.parent) self.parent.requests = self.requests;
      }, (e) => { self.note = '拒绝失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    drawExtra(ui) {
      const c = ui.ctx, x = this.x, W = this.W, cx = ui.w / 2;
      c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(x - 4, 16, W + 8, ui.h - 40);
      if (this.loading) Font.center(c, '正在读取申请…', cx, 110, '#A0A0A0');
      else if (this.error) Font.center(c, fitText(this.error, W), cx, 110, '#FF8080');
      else if (!this.rows.length) Font.center(c, '没有新的好友申请', cx, 110, '#A0A0A0');
      for (const row of this.rows) {
        const r = row.r;
        c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x - 2, row.y, W + 4, row.h);
        drawAvatar(c, r.head || '', r.name || '玩家', x + 3, row.y + 6, 14);
        Font.draw(c, fitText(r.name || '玩家', Math.max(30, W - 132)), x + 21, row.y + 4, '#FFFFFF');
        Font.draw(c, '好友码 ' + (r.from || ''), x + 21, row.y + 15, '#909090');
      }
      if (this.note) Font.center(c, fitText(this.note, ui.w - 12), cx, ui.h - 36, this.note.indexOf('失败') >= 0 ? '#FF8080' : '#FFD24A');
    }
  }

  // =========================================================================
  // 好友私聊
  // =========================================================================
  class FriendChatScreen extends MenuScreen {
    constructor(game, parent, friend, me) {
      super(game, '聊天');
      this.parent = parent || null;
      this.friend = friend || {};
      this.me = me || identity();
      this.titleY = 6;
      this.blurBg = false; this.bgDim = 0.7;
      this.msgs = []; this.text = ''; this.lastAt = 0;
      this.loading = true; this.note = ''; this.busy = false; this.focusOn = false;
      this._rows = []; this._drag = null; this.scroll = 0; this._totalH = 0;
      this.layout();
      this.load(true);
      this._poll = setInterval(() => { try { if (game.ui.screen === this) this.load(false); } catch (e) {} }, 3500);
    }
    back() { this.stopPoll(); try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(this.parent || new FriendsScreen(this.game, null)); }
    onEsc() { this.back(); }
    stopPoll() { if (this._poll) { clearInterval(this._poll); this._poll = null; } }
    close() { this.stopPoll(); }
    load(first) {
      const self = this;
      if (!this.me.openId || !this.friend.code) return Promise.resolve();
      const q = '/api/chat/list?openId=' + encodeURIComponent(this.me.openId) + '&name=' + encodeURIComponent(this.me.name) + '&with=' + encodeURIComponent(this.friend.code) + '&after=' + (this.lastAt || 0);
      return api(q).then((d) => {
        if (d && Array.isArray(d.messages)) {
          for (const m of d.messages) {
            let dup = false;
            for (const x of self.msgs) if (x.id === m.id) { dup = true; break; }
            if (!dup) self.msgs.push(m);
            if ((m.at || 0) > (self.lastAt || 0)) self.lastAt = m.at || 0;
          }
          self.msgs.sort((a, b) => (a.at || 0) - (b.at || 0));
          if (d.friend) { self.friend.online = d.friend.online; self.friend.name = d.friend.name || self.friend.name; }
        }
      }, (e) => { if (first) self.note = '聊天服务器连不上：' + (e && e.message || e); }).then(() => { self.loading = false; });
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, W = Math.min(u.w - 16, 340), x = Math.floor(cx - W / 2), self = this;
      this.x = x; this.W = W;
      this.inputRect = { x: x, y: u.h - 22, w: W - 52, h: 18 };
      this.sendBtn = { x: x + W - 48, y: u.h - 22, w: 48, h: 18, label: '发送', glowBlue: true, onClick: () => self.send() };
      this.backBtn = { x: x + W - 42, y: 12, w: 42, h: 16, label: '返回', onClick: () => self.back() };
      const bw = W < 280 ? 36 : 40;
      this.widgets = [this.sendBtn, this.backBtn,
        { x: x + W - 42 - 4 - bw, y: 12, w: bw, h: 16, label: '邀请', tip: ['发送房间邀请卡'], onClick: () => self.sendInvite() }];
    }
    focusInput() {
      const u = this.game.ui, r = this.inputRect, self = this;
      this.focusOn = true;
      u.showInput(r.x + 4, r.y + 4, r.w - 8, 12, this.text, () => { self.send(); }, {
        autofocus: true,
        onInput: (v) => { self.text = String(v || '').slice(0, 120); },
        onEsc: () => { self.focusOn = false; self.text = ''; try { u.hideInput(); } catch (e) {} },
        max: 120
      });
    }
    pushMsg(m) {
      if (!m || m.id == null) return;
      if (this.msgs.some((x) => x.id === m.id)) return;
      this.msgs.push(m);
      if ((m.at || 0) > (this.lastAt || 0)) this.lastAt = m.at || 0;
    }
    send() {
      const text = String(this.text || '').trim();
      if (!text || this.busy || !this.me.openId || !this.friend.code) return;
      const self = this, me = this.me;
      this.busy = true;
      api('/api/chat/send', { openId: me.openId, name: me.name, to: this.friend.code, text }).then((d) => {
        if (d && d.message) self.pushMsg(d.message);
        self.text = ''; self.note = '';
        try { self.game.ui.hideInput(); } catch (e) {}
        self.focusOn = false;
      }, (e) => { self.note = '发送失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    sendInvite() {
      const code = roomCode(this.game);
      if (!code) { this.note = '还没开房间：进一个单人世界 → 按 Esc →「开房间」'; return; }
      if (this.busy) return;
      const self = this, me = this.me;
      this.busy = true;
      api('/api/chat/send', { openId: me.openId, name: me.name, to: this.friend.code, text: '来我的房间一起玩吧！', card: { type: 'room', code } }).then((d) => {
        if (d && d.message) self.pushMsg(d.message);
        self.note = '房间邀请卡已发送：' + code;
      }, (e) => { self.note = '发送失败：' + (e && e.message || e); }).then(() => {
        self.busy = false; if (self.game.ui.screen === self) self.layout();
      });
    }
    mouseDown(ui, mx, my, b) {
      if (b === 0) {
        for (const r of (this._rows || [])) {
          if (r.card && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { openRoomFromCard(this, r.card.code); return; }
        }
      }
      const r = this.inputRect;
      if (b === 0 && r && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { this.focusInput(); return; }
      super.mouseDown(ui, mx, my, b);
    }
    drawExtra(ui) {
      const c = ui.ctx, x = this.x, W = this.W, cx = ui.w / 2;
      c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(x - 4, 16, W + 8, ui.h - 40);
      Font.draw(c, fitText((this.friend.name || '好友') + (this.friend.online ? ' · 在线' : ' · 离线'), W - 98), x, 16, this.friend.online ? '#7FD87F' : '#A0A0A0');
      const top = 34, bottom = ui.h - 28;
      const viewH = Math.max(20, bottom - top);
      // build lines from bottom (latest)
      const rows = [];
      const maxTextW = W - 4;
      for (const m of this.msgs) {
        const mine = m.from === this.me.code;
        const card = m && m.card && m.card.type ? m.card : null;
        let lines;
        if (card) {
          const lbl = card.type === 'room' ? ('[房间邀请] ' + (card.code || '') + ' · 点击加入')
            : card.type === 'gift' ? ('[礼物] 猫猫币 ×' + (card.amount || 0))
            : ('[玩家名片] ' + (card.name || card.code || '玩家'));
          lines = wrapLines((mine ? '我' : (m.name || this.friend.name || '好友')) + ' ' + hhmm(m.at) + '：' + lbl, maxTextW, 2);
        } else {
          lines = wrapLines((mine ? '我' : (m.name || this.friend.name || '好友')) + ' ' + hhmm(m.at) + '：' + String(m.text || ''), maxTextW, 3);
        }
        rows.push({ m, lines, card, mine, h: lines.length * 10 + 2 });
      }
      let total = 0; for (const r of rows) total += r.h;
      this._totalH = total;
      const maxScroll = Math.max(0, total - viewH);
      this.scroll = clampN(this.scroll || 0, 0, maxScroll);
      c.save(); c.beginPath(); c.rect(x - 2, top, W + 4, viewH); c.clip();
      this._rows = [];
      if (!this.loading && !rows.length) Font.center(c, '还没有消息，打个招呼吧', cx, (top + bottom) / 2, '#A0A0A0');
      let yy = bottom - total + this.scroll;
      for (const row of rows) {
        if (yy + row.h >= top - 2 && yy <= bottom + 2) {
          for (let i = 0; i < row.lines.length; i++) {
            const txt = row.lines[i];
            Font.draw(c, txt, x + 2, yy + i * 10 + 1, row.card ? '#FFD24A' : row.mine ? '#FFE9A8' : '#E8E8E8', false);
          }
          if (row.card && row.card.type === 'room') this._rows.push({ x, y: yy, w: W, h: row.h, card: row.card });
        }
        yy += row.h;
      }
      c.restore();
      const r = this.inputRect;
      ui.nine(this.focusOn ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
      if (!this.focusOn && !this.text) Font.draw(c, fitText('输入消息…', r.w - 8), r.x + 4, r.y + 5, '#808080');
      else if (!this.focusOn) Font.draw(c, fitText(this.text, r.w - 8), r.x + 4, r.y + 5, '#FFFFFF');
      if (this.note) Font.center(c, fitText(this.note, ui.w - 12), cx, ui.h - 32, this.note.indexOf('失败') >= 0 || this.note.indexOf('还没') === 0 ? '#FF8080' : '#FFD24A');
    }
    wheel(ui, dy) {
      const viewH = Math.max(20, ui.h - 28 - 34);
      const max = Math.max(0, (this._totalH || 0) - viewH);
      this.scroll = clampN((this.scroll || 0) - Math.sign(dy) * 30, 0, max);
    }
  }

  // =========================================================================
  // 房间邀请卡填写 / 玩家名片选择（世界大厅用）
  // =========================================================================
  function drawFormFields(ui, screen, color) {
    const c = ui.ctx;
    for (const k in (screen.fields || {})) {
      const r = screen.fields[k];
      if (r.label) Font.draw(c, r.label, r.x, r.y - 11, '#A0A0A0');
      const active = screen.field === k && ui.input && ui.input.style.display !== 'none';
      ui.nine(active ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
      if (!active) Font.draw(c, String(screen[k] || ''), r.x + 4, r.y + 6, '#E0E0E0');
    }
    if (screen.note) Font.center(c, fitText(screen.note, ui.w - 12), ui.w / 2, ui.h - 32, color || '#FFD24A');
  }
  class RoomCardComposeScreen extends FormScreen {
    constructor(game, parent, opts) {
      super(game, '发送房间邀请卡', parent);
      this.parent = parent || null; this.opts = opts || {};
      this.roomCode = String(this.opts.roomCode || '').toUpperCase();
      this.text = this.opts.text || '来我的房间一起玩吧！';
      this.onSend = this.opts.onSend;
      this.busy = false; this.note = ''; this.field = null; this.titleY = 8;
      this.blurBg = false; this.bgDim = 0.7;
      this.layout();
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, hy = Math.floor(u.h / 2), W = Math.min(u.w - 16, 320), x = Math.floor(cx - W / 2), self = this;
      const bw = Math.min(98, Math.floor((u.w - 12) / 2)), x1 = Math.round(cx - bw - 2), x2 = Math.round(cx + 2);
      this.fields = {};
      this.addField('roomCode', x, hy - 18, W, '房间号（邀请码，3~8 位）', 8, (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
      this.addField('text', x, hy + 22, W, '附带留言（可选）', 80);
      this.widgets = [
        { x: x1, y: hy + 56, w: bw, h: 20, gold: true, enabled: !this.busy, label: this.busy ? '发送中…' : '发送邀请卡', onClick: () => self.send() },
        { x: x2, y: hy + 56, w: bw, h: 20, label: '取消', onClick: () => self.back() }];
    }
    back() { try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(this.parent || new TitleScreen(this.game)); }
    onEsc() { this.back(); }
    submit() { this.send(); }
    send() {
      if (this.busy) return;
      const code = String(this.roomCode || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (!/^[A-Z0-9]{3,8}$/.test(code)) { this.note = '请输入 3~8 位房间号'; this.layout(); return; }
      if (typeof this.onSend !== 'function') { this.note = '当前界面不能发卡片'; return; }
      const self = this;
      this.busy = true; this.note = '正在发送邀请卡…'; this.layout();
      try { this.game.ui.hideInput(); } catch (e) {}
      Promise.resolve().then(() => self.onSend(code, String(self.text || '').trim().slice(0, 80))).then(() => {
        self.busy = false;
        if (self.parent) self.parent.note = '房间邀请卡已发送：' + code;
        self.back();
      }, (e) => {
        self.busy = false; self.note = '发送失败：' + (e && e.message || e);
        if (self.game.ui.screen === self) self.layout();
      });
    }
    drawExtra(ui) {
      Font.center(ui.ctx, '别人收到卡片后点一下就能进房间', ui.w / 2, 24, '#A0A0A0');
      drawFormFields(ui, this, this.note.indexOf('失败') >= 0 ? '#FF8080' : '#FFD24A');
    }
  }
  class UserPickerScreen extends MenuScreen {
    constructor(game, parent, opts) {
      super(game, '分享玩家名片');
      this.parent = parent || null; this.opts = opts || {}; this.onPick = this.opts.onPick;
      this.me = identity(); this.q = ''; this.focusOn = false; this.searching = false;
      this.showResults = false; this.results = []; this.friends = []; this.rows = [];
      this.note = ''; this.busy = false; this.titleY = 8;
      this.blurBg = false; this.bgDim = 0.7;
      this.layout(); this.loadFriends();
    }
    back() { try { this.game.ui.hideInput(); } catch (e) {} this.game.ui.open(this.parent || new TitleScreen(this.game)); }
    onEsc() { this.back(); }
    loadFriends() {
      const self = this, me = this.me;
      api('/api/friends/profile', { openId: me.openId, name: me.name }).then((d) => {
        self.friends = d.friends || [];
        if (self.game.ui.screen === self) self.layout();
      }, (e) => { self.note = '读取好友失败：' + (e && e.message || e); if (self.game.ui.screen === self) self.layout(); });
    }
    layout() {
      const u = this.game.ui, cx = u.w / 2, W = Math.min(u.w - 16, 340), x = Math.floor(cx - W / 2), self = this;
      this.x = x; this.W = W;
      this.inputRect = { x: x, y: 34, w: Math.max(36, W - 114), h: 18 };
      this.widgets = [
        { x: x + W - 110, y: 34, w: 50, h: 18, glowBlue: true, label: this.searching ? '…' : '搜索', onClick: () => self.search() },
        { x: x + W - 56, y: 34, w: 56, h: 18, label: '返回', onClick: () => self.back() }];
      const list = this.showResults ? this.results : this.friends;
      const top = 60, bottom = u.h - 20, rowH = 24;
      const max = Math.max(1, Math.floor((bottom - top) / rowH));
      this.rows = [];
      for (let i = 0; i < list.length && i < max; i++) this.rows.push({ x, y: top + i * rowH, w: W, h: 22, user: list[i] });
      this.empty = !list.length;
    }
    focusInput() {
      const u = this.game.ui, r = this.inputRect, self = this;
      this.focusOn = true;
      u.showInput(r.x + 4, r.y + 4, r.w - 8, 12, this.q, () => { self.search(); }, {
        autofocus: true,
        onInput: (v) => { self.q = String(v || '').slice(0, 24); if (!self.q) { self.showResults = false; self.results = []; if (self.game.ui.screen === self) self.layout(); } },
        onEsc: () => { self.focusOn = false; self.q = ''; try { u.hideInput(); } catch (e) {} },
        max: 24
      });
    }
    search() {
      const q = String(this.q || '').trim();
      if (this.searching) return;
      try { this.game.ui.hideInput(); } catch (e) {}
      this.focusOn = false;
      if (!q) { this.showResults = false; this.results = []; this.layout(); return; }
      const self = this, me = this.me;
      this.searching = true; this.note = '正在搜索…'; this.layout();
      api('/api/friends/search', { openId: me.openId, name: me.name, q }).then((d) => {
        self.searching = false; self.results = d.results || []; self.showResults = true;
        self.note = self.results.length ? '点一位玩家即可发送他的名片' : '没找到这个玩家（对方要先在游戏里进过好友/大厅）';
        if (self.game.ui.screen === self) self.layout();
      }, (e) => { self.searching = false; self.note = '搜索失败：' + (e && e.message || e); if (self.game.ui.screen === self) self.layout(); });
    }
    pick(user) {
      if (this.busy || !user || typeof this.onPick !== 'function') return;
      const self = this;
      this.busy = true; this.note = '正在发送名片…'; this.layout();
      Promise.resolve().then(() => self.onPick(user)).then(() => {
        self.busy = false;
        if (self.parent) self.parent.note = '玩家名片已发送：' + (user.name || user.code);
        self.back();
      }, (e) => { self.busy = false; self.note = '发送失败：' + (e && e.message || e); if (self.game.ui.screen === self) self.layout(); });
    }
    mouseDown(ui, mx, my, b) {
      if (b !== 0) return;
      const r = this.inputRect;
      if (r && mx >= r.x && mx < r.x + r.w && my >= r.y && my < r.y + r.h) { this.focusInput(); return; }
      for (const row of this.rows) {
        if (mx >= row.x && mx < row.x + row.w && my >= row.y && my < row.y + row.h) { this.pick(row.user); return; }
      }
      super.mouseDown(ui, mx, my, b);
    }
    drawExtra(ui) {
      const c = ui.ctx, x = this.x, W = this.W, cx = ui.w / 2;
      c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(x - 4, 16, W + 8, ui.h - 36);
      Font.center(c, fitText('搜索昵称 / 好友码，或者直接在好友列表里点一位', W - 8), cx, 22, '#A0A0A0');
      const r = this.inputRect;
      ui.nine(this.focusOn ? 'text_field_hl' : 'text_field', r.x, r.y, r.w, r.h, 1);
      if (!this.focusOn) Font.draw(c, fitText(String(this.q || '') || '输入昵称或好友码…', r.w - 8), r.x + 4, r.y + 5, this.q ? '#FFFFFF' : '#808080');
      if (this.showResults) Font.draw(c, '搜索结果', x, 54, '#FFD24A'); else Font.draw(c, '我的好友', x, 54, '#9FDCFF');
      if (this.empty) Font.center(c, this.showResults ? '没有搜到玩家' : '还没有好友，先搜索昵称/好友码找人', cx, 110, '#A0A0A0');
      for (const row of this.rows) {
        const u = row.user || {};
        c.fillStyle = 'rgba(0,0,0,0.38)'; c.fillRect(row.x - 2, row.y, row.w + 4, row.h);
        drawAvatar(c, u.head || '', u.name || '玩家', row.x + 2, row.y + 3, 16);
        Font.draw(c, fitText(String(u.name || '玩家') + (u.online ? ' · 在线' : ' · 离线'), row.w - 62), row.x + 23, row.y + 6, u.online ? '#FFFFFF' : '#B0B0B0');
        Font.draw(c, '发送名片', row.x + row.w - 46, row.y + 6, '#FFD24A');
      }
      if (this.note) Font.center(c, fitText(this.note, ui.w - 12), cx, ui.h - 22, this.note.indexOf('失败') >= 0 || this.note.indexOf('没找到') >= 0 ? '#FF8080' : '#FFD24A');
    }
  }

  // =========================================================================
  // 主菜单 / 多人游戏 入口
  // =========================================================================
  function openFriends(game, parent) { try { game.ui.hideInput(); } catch (e) {} game.ui.open(new FriendsScreen(game, parent)); }
  function openLobby(game, parent) {
    try { game.ui.hideInput(); } catch (e) {}
    const Cls = window.LobbyScreen || window.TinyLobbyScreen;
    if (Cls) game.ui.open(new Cls(game, parent));
  }
  window.TinySocial = { identity, api, myHead, headImg, drawAvatar, wrapLines, hhmm, PersonCardScreen, FriendsScreen, FriendRequestsScreen, FriendChatScreen, RoomCardComposeScreen, UserPickerScreen, openFriends, openLobby };

  function hookMenus() {
    if (typeof TitleScreen === 'undefined' || !TitleScreen.prototype || !TitleScreen.prototype.layout) { setTimeout(hookMenus, 200); return; }
    if (TitleScreen.prototype.__opusSocialHooked) return;
    TitleScreen.prototype.__opusSocialHooked = true;
    const lay = TitleScreen.prototype.layout;
    TitleScreen.prototype.layout = function () {
      const r = lay.call(this);
      try {
        const u = this.game.ui, w = u.w, h = u.h;
        const has = (lbl) => this.widgets.some((x) => x && x.label === lbl);
        if (!has('好友') || !has('世界大厅')) {
          let x0, y, fw = 62, lw = 78;
          const narrow = w < 320, short = h < 210;
          if (narrow || short || w < 600) {
            const bot = this.widgets.reduce((m, x) => x && x.label && ['说明', '选项…', '退出游戏', '材质包'].includes(x.label) ? Math.max(m, x.y + x.h) : m, 0);
            const sy = narrow ? Math.max((this.l || 52) + 84, bot + 8)
              : this.short ? Math.min(h - 30, bot + 8)
              : Math.min(h - 26, Math.max(h - 46, bot + 10));
            x0 = Math.floor((w - (fw + lw + 6)) / 2); y = sy;
          } else { x0 = 4; y = 26; }
          const self = this;
          if (!has('好友')) this.widgets.push({ x: x0, y, w: fw, h: 18, glowBlue: true, label: '好友',
            tip: ['好友码、按昵称加好友、好友申请、私聊、邀请加入房间'], onClick: () => openFriends(self.game, self) });
          if (!has('世界大厅')) this.widgets.push({ x: x0 + fw + 6, y, w: lw, h: 18, gold: true, label: '世界大厅',
            tip: ['所有 TinyMC 玩家一起聊天的公共频道', '支持头像、滚动、玩家资料卡、房间邀请卡'], onClick: () => openLobby(self.game, self) });
        }
      } catch (e) {}
      return r;
    };
    if (typeof MultiplayerScreen !== 'undefined' && MultiplayerScreen.prototype && MultiplayerScreen.prototype.layout) {
      const ml = MultiplayerScreen.prototype.layout;
      MultiplayerScreen.prototype.layout = function () {
        const r = ml.call(this);
        try {
          const u = this.game.ui, w = u.w, self = this;
          const has = this.widgets.some((x) => x && x.__opusFriendBtn);
          if (!has) {
            const find = (lbl) => this.widgets.find((x) => x && x.label === lbl);
            const back = find('返回'), svc = find('联机服务');
            const openFriends = () => { self.game.ui.hideInput(); self.game.ui.open(new FriendsScreen(self.game, self)); };
            if (w < 320) {
              if (w >= 260 && back && svc) {
                // 窄屏底部一行三个按钮：返回 / 好友 / 联机服务，不再压到一起
                const bw = Math.floor((w - 16) / 3), y = back.y, bh = back.h || 18;
                back.x = 4; back.w = bw;
                this.widgets.push({ x: 8 + bw, y, w: bw, h: bh, __opusFriendBtn: true, glowBlue: true, label: '好友', tip: ['好友码、好友申请、私聊'], onClick: openFriends });
                svc.x = 12 + bw * 2; svc.w = bw;
              }
            } else if (back && svc) {
              // 桌面 / 平板：底部四个按钮等宽排开：返回 / 好友 / 联机服务 / Java 服务器
              const java = find('Java 服务器');
              const bw = Math.floor((w - 24 - 12) / 4), x0 = Math.floor((w - (bw * 4 + 12)) / 2);
              const y = back.y, bh = back.h || 18;
              back.x = x0; back.w = bw; back.y = y; back.h = bh;
              this.widgets.push({ x: x0 + bw + 4, y, w: bw, h: bh, __opusFriendBtn: true, glowBlue: true, label: '好友', tip: ['好友码、好友申请、私聊'], onClick: openFriends });
              svc.x = x0 + (bw + 4) * 2; svc.w = bw; svc.y = y; svc.h = bh;
              if (java) { java.x = x0 + (bw + 4) * 3; java.w = bw; java.y = y; java.h = bh; }
            }
          }
        } catch (e) {}
        return r;
      };
    }
  }
  hookMenus();
})();