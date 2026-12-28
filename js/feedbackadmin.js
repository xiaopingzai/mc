'use strict';
// ---------------------------------------------------------------------------
// 反馈管理（管理员）：列表 -> 详情（上下文 + 截图）-> 标记状态 / 回复
// 后端 feedback 接口已经提供 list / get / mark / reply，这里只做界面：
//   list  管理员列表（不含截图，带 hasShot）
//   get   单条（含截图 dataURL）
//   mark  new / doing / done
//   reply 回复并自动标为已回复
// ---------------------------------------------------------------------------
const FB_TABS = [['', '全部'], ['new', '未处理'], ['doing', '处理中'], ['done', '已处理'], ['replied', '已回复']];

function fbStatusOf(it) { return FB_STATUS[(it && it.status) || 'new'] || FB_STATUS.new; }

// ---- 管理员：反馈列表 ----
class AdminFeedbackScreen extends MenuScreen {
  constructor(game, parent) {
    super(game, '反馈管理');
    this.parent = parent;
    this.pauses = game.state === 'play' && !game.net;
    this.titleY = 12;
    this.tab = ''; this.page = 0; this.items = null; this.total = 0; this.err = ''; this.busy = false;
    this.rows = []; this.tabRects = [];
    this.layout();
    this.load();
  }
  per() { const u = this.game.ui; return Math.max(2, Math.floor((u.h - 142) / 38)); }
  pages() { return Math.max(1, Math.ceil(this.total / this.per())); }
  async load() {
    this.busy = true; this.err = '';
    try {
      const body = { action: 'list', offset: this.page * this.per(), limit: this.per() };
      if (this.tab) body.status = this.tab;
      const j = await Account.api('/api/feedback', body);
      this.items = j && Array.isArray(j.items) ? j.items : [];
      this.total = j && typeof j.total === 'number' ? j.total : this.items.length;
      if (this.page > 0 && this.page >= this.pages()) { this.page = this.pages() - 1; return this.load(); }
    } catch (e) {
      this.items = null;
      this.err = (e && e.message) || '连不上服务器';
    }
    this.busy = false;
    if (this.game.ui.screen === this) this.layout();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
    const W = Math.min(440, u.w - 24);
    this.W = W; this.x0 = Math.round((u.w - W) / 2);
    const w = [];
    // 状态筛选：五个小标签，选中项在下面画一条金线（drawExtra 里画）
    const tw = nar ? Math.floor((W - 12) / 5) : Math.min(64, Math.floor((W - 16) / 5));
    this.tabRects = FB_TABS.map((t, i) => ({ x: this.x0 + (nar ? 4 : 8) + i * (tw + (nar ? 1 : 2)), y: 34, w: tw, h: 18, key: t[0] }));
    for (let i = 0; i < FB_TABS.length; i++) {
      const t = FB_TABS[i], r = this.tabRects[i];
      w.push({ x: r.x, y: r.y, w: r.w, h: r.h, label: (this.tab === t[0] && !nar ? '›' : '') + t[1],
        onClick: () => { if (this.tab === t[0]) return; this.tab = t[0]; this.page = 0; this.items = null; this.load(); } });
    }
    const by = u.h - 42;
    if (nar) {
      const hw = Math.floor((u.w - 12) / 2), b0 = 4, b1 = u.w - 4 - hw;
      w.push({ x: b0, y: by, w: hw, h: 20, label: '返回', onClick: () => this.back() });
      w.push({ x: b1, y: by, w: hw, h: 20, label: () => (this.busy ? '…' : '刷新'), enabled: !this.busy, onClick: () => this.load() });
      if (this.page > 0) w.push({ x: b0, y: by - 22, w: hw, h: 20, label: '上一页', onClick: () => { this.page--; this.load(); } });
      if (this.page + 1 < this.pages()) w.push({ x: b1, y: by - 22, w: hw, h: 20, label: '下一页', onClick: () => { this.page++; this.load(); } });
    } else {
      w.push({ x: cx - 158, y: by, w: 76, h: 20, label: '返回', onClick: () => this.back() });
      w.push({ x: cx + 82, y: by, w: 76, h: 20, label: () => (this.busy ? '…' : '刷新'), enabled: !this.busy, onClick: () => this.load() });
      if (this.page > 0) w.push({ x: cx - 80, y: by, w: 76, h: 20, label: '上一页', onClick: () => { this.page--; this.load(); } });
      if (this.page + 1 < this.pages()) w.push({ x: cx + 2, y: by, w: 76, h: 20, label: '下一页', onClick: () => { this.page++; this.load(); } });
    }
    this.narrowFB = nar; this.widgets = w;
  }
  back() { this.game.ui.open(this.parent || new TitleScreen(this.game)); }
  onEsc() { this.back(); }
  drawExtra(ui) {
    const c = ui.ctx, cx = ui.w / 2;
    this.rows = [];
    for (const r of this.tabRects) if (r.key === this.tab) { c.fillStyle = '#FFAA00'; c.fillRect(r.x + 1, r.y + r.h, r.w - 2, 2); }
    if (this.err) {
      Font.center(c, '读取失败：' + this.err, cx, 92, '#FF5555');
      Font.center(c, '只有管理员账号（xpz）登录后才能看所有人的反馈', cx, 106, '#808080');
      return;
    }
    if (this.items === null) { Font.center(c, this.busy ? '读取中…' : '没有数据', cx, 92, '#A0A0A0'); return; }
    if (!this.items.length) {
      Font.center(c, this.tab ? '这一栏暂时没有反馈' : '还没有收到反馈', cx, 92, '#A0A0A0');
      Font.center(c, '玩家在标题界面、暂停菜单、遥测数据页都能提交', cx, 106, '#707070');
      return;
    }
    let y = 62, pages = this.pages();
    const lim = ui.h - (this.narrowFB ? (pages > 1 ? 68 : 48) : 50);
    for (const it of this.items) { if (y + 38 > lim) break; this.drawRow(ui, it, this.x0, y, this.W); y += 38; }
    if (this.narrowFB) {
      const pn = fitText(`${this.page + 1}/${pages} 页 · ${this.total} 条`, 78);
      Font.draw(c, pn, ui.w - 4 - Font.width(pn), 15, '#808080');
    } else Font.center(c, `第 ${this.page + 1} / ${pages} 页，共 ${this.total} 条`, cx, ui.h - 56, '#808080');
  }
  drawRow(ui, it, x0, y, W) {
    const c = ui.ctx, box = { x: x0, y: y - 2, w: W, h: 36 };
    if (ui.hit(box)) { c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(x0, y - 2, W, 36); }
    const shortKind = { bug: '错误', lag: '卡顿', idea: '建议', other: '其他' };
    const kind = this.narrowFB ? (shortKind[it.kind] || '其他') : fbKindName(it.kind);
    const st = fbStatusOf(it), fullTime = fbTime(it.at), time = this.narrowFB ? fullTime.slice(5) : fullTime;
    const replyW = it.reply ? Font.width('已回复') + 6 : 0, timeX = x0 + W - Font.width(time) - 2;
    if (it.reply) Font.draw(c, '已回复', timeX - replyW, y, '#55FFFF');
    Font.draw(c, time, timeX, y, '#808080');
    const leftMax = Math.max(20, timeX - replyW - 6 - (x0 + 2)), stTxt = st[0];
    const kd = fitText(kind, Math.max(16, leftMax - Font.width(stTxt) - 8));
    Font.draw(c, kd, x0 + 2, y, '#E0E0E0');
    const sx = x0 + 2 + Font.width(kd) + 8;
    if (leftMax - (sx - x0 - 2) >= 18) Font.draw(c, fitText(stTxt, leftMax - (sx - x0 - 2)), sx, y, st[1]);
    Font.draw(c, fitText(fbWrap(it.text || '（没有文字）', W - 6, 1)[0] || '', W - 6), x0 + 2, y + 12, '#FFFFFF');
    const meta = [it.name || '匿名', it.build || '', it.mode || ''].filter(Boolean).join(' · ');
    const shotW = it.hasShot ? Font.width('有截图') + 6 : 0;
    Font.draw(c, fitText(meta, W - 4 - shotW), x0 + 2, y + 23, '#707070');
    if (it.hasShot) { const t = '有截图'; Font.draw(c, t, x0 + W - Font.width(t) - 2, y + 23, '#55FFFF'); }
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(x0, y + 32, W, 1);
    this.rows.push(Object.assign({ it }, box));
  }
  mouseDown(ui, mx, my, b) {
    if (b === 0) for (const r of this.rows) if (ui.hit(r, mx, my)) { Sound.click(); this.game.ui.open(new AdminFeedbackDetailScreen(this.game, this, r.it)); return; }
    super.mouseDown(ui, mx, my, b);
  }
}

// ---- 管理员：一条反馈的详情（带上下文与截图） ----
class AdminFeedbackDetailScreen extends MenuScreen {
  constructor(game, parent, brief) {
    super(game, '反馈详情');
    this.parent = parent;
    this.pauses = parent && typeof parent.pauses === 'boolean' ? parent.pauses : (game.state === 'play' && !game.net);
    this.brief = brief || {};
    this.item = null; this.err = ''; this.busy = true; this.img = null;
    this.scroll = 0; this.lines = []; this.shotRect = null; this.note = ''; this.noteColor = '#A0A0A0';
    this.layout();
    this.load();
  }
  async load() {
    this.busy = true; this.err = '';
    const id = this.brief.id;
    if (!id) { this.err = '这条反馈没有 id'; this.busy = false; this.layout(); return; }
    try {
      const j = await Account.api('/api/feedback', { action: 'get', id });
      this.item = (j && j.item) || null;
      if (!this.item) this.err = '服务器没有返回这条反馈';
    } catch (e) { this.err = (e && e.message) || '连不上服务器'; }
    this.busy = false;
    this.loadShot();
    if (this.game.ui.screen === this) this.layout();
  }
  loadShot() {
    this.img = null;
    const src = this.item && this.item.shot;
    if (!src || typeof src !== 'string' || src.slice(0, 5) !== 'data:') return;
    const im = new Image();
    im.onload = () => { if (this.game.ui.screen === this) { this.img = im; this.layout(); } };
    im.onerror = () => { this.img = null; };
    im.src = src;
  }
  say(t, bad) { this.note = t; this.noteColor = bad ? '#FF6060' : '#55FF55'; }
  layout() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320;
    const W = Math.min(440, u.w - 24);
    this.W = W; this.x0 = Math.round((u.w - W) / 2);
    this.top = 44; this.viewH = Math.max(40, u.h - this.top - (nar ? 96 : 76));
    this.buildLines();
    const it = this.item || {}, st = it.status || 'new', x0 = this.x0;
    const w = [];
    if (nar) {
      const by2 = u.h - 52, by1 = u.h - 28, bw3 = Math.floor((W - 8) / 3), bwR = 80;
      w.push({ x: x0, y: by2, w: bw3, h: 20, label: '处理中', gold: st !== 'doing', enabled: !!this.item && st !== 'doing',
        tip: ['标记为「处理中」：玩家在「我的反馈」里能看到进度'], onClick: () => this.mark('doing') });
      w.push({ x: x0 + bw3 + 4, y: by2, w: bw3, h: 20, label: '已处理', gold: st !== 'done', enabled: !!this.item && st !== 'done',
        tip: ['标记为「已处理」'], onClick: () => this.mark('done') });
      w.push({ x: x0 + 2 * (bw3 + 4), y: by2, w: bw3, h: 20, gold: true, enabled: !!this.item,
        label: it.reply ? '改回复…' : '回复…', tip: ['写一段回复（300 字内），玩家能在「我的反馈」里看到'],
        onClick: () => this.game.ui.open(new FeedbackReplyScreen(this.game, this, it.reply || '')) });
      w.push({ x: x0, y: by1, w: bwR, h: 20, label: '返回', onClick: () => this.back() });
      w.push({ x: x0 + bwR + 4, y: by1, w: W - bwR - 4, h: 20, label: '刷新', enabled: !this.busy, onClick: () => this.load() });
      this.widgets = w; return;
    }
    const by = u.h - 40;
    w.push({ x: cx - 158, y: by, w: 62, h: 20, label: '返回', onClick: () => this.back() });
    w.push({ x: cx - 92, y: by, w: 62, h: 20, label: '处理中', gold: st !== 'doing', enabled: !!this.item && st !== 'doing',
      tip: ['标记为「处理中」：玩家在「我的反馈」里能看到进度'], onClick: () => this.mark('doing') });
    w.push({ x: cx - 26, y: by, w: 62, h: 20, label: '已处理', gold: st !== 'done', enabled: !!this.item && st !== 'done',
      tip: ['标记为「已处理」'], onClick: () => this.mark('done') });
    w.push({ x: cx + 40, y: by, w: 62, h: 20, gold: true, enabled: !!this.item,
      label: it.reply ? '改回复…' : '回复…', tip: ['写一段回复（300 字内），玩家能在「我的反馈」里看到'],
      onClick: () => this.game.ui.open(new FeedbackReplyScreen(this.game, this, it.reply || '')) });
    w.push({ x: cx + 108, y: by, w: 50, h: 20, label: '刷新', enabled: !this.busy, onClick: () => this.load() });
    this.widgets = w;
  }
  buildLines() {
    const W = this.W, it = this.item || this.brief || {};
    const lines = [];
    const push = (t, c) => lines.push({ t: String(t), c: c || '#A0A0A0' });
    const pushW = (t, c, n = 3) => { for (const l of fbWrap(String(t), W - 10, n)) push(l, c); };
    const st = fbStatusOf(it);
    push(fbKindName(it.kind) + ' · ' + st[0], st[1]);
    push(fbTime(it.at) + (it.name ? ' · ' + it.name : ' · 匿名'), '#808080');
    const who = [it.build, it.mode === 'room' && it.ctx && it.ctx.room ? '房间 ' + it.ctx.room : it.mode, it.dim].filter(Boolean).join(' · ');
    if (who) pushW(who, '#707070');
    if (it.dev) pushW('设备 ' + it.dev + (it.uid ? ' · 账号 ' + it.uid : ''), '#606060');
    push('');
    // 正文：列表接口截到 500 字，详情接口是全文
    for (const l of fbWrap(it.text || '（没有文字）', W - 10, 400)) push(l, '#FFFFFF');
    const ctx = it.ctx || {};
    if (ctx.settings) {
      const s = ctx.settings;
      push('');
      pushW('设置：渲染距离 ' + (s.rd ?? '?') + ' · 预设 ' + (s.preset || '?') + ' · 光影 ' + (s.shaders ?? '?') + (s.dyn ? ' · 动态分辨率' : ''), '#909090');
    }
    if (Array.isArray(ctx.errors) && ctx.errors.length) {
      push('');
      push('最近报错 ' + ctx.errors.length + ' 条（新的在后）：', '#FFAA55');
      for (const e of ctx.errors.slice(-3)) {
        const head = (e && (e.message || e.k)) || String(e);
        const rows = fbWrap('· ' + head, W - 10, 2);
        for (const l of rows) push(l, '#FF9090');
      }
    }
    if (Array.isArray(ctx.stalls) && ctx.stalls.length) {
      const last = ctx.stalls[ctx.stalls.length - 1];
      const ms = last && (last.ms ?? last.t ?? null);
      push('卡顿记录 ' + ctx.stalls.length + (ms !== null ? ' 次，最近 ' + Math.round(ms) + ' ms' : ' 次'), '#FFAA55');
    }
    if (Array.isArray(ctx.perf) && ctx.perf.length) {
      const last = ctx.perf[ctx.perf.length - 1] || {};
      const fps = last.fps ?? last.f ?? null;
      push('性能点 ' + ctx.perf.length + (fps !== null ? ' 个，最近 ' + Math.round(fps) + ' fps' : ' 个'), '#909090');
    }
    push('');
    if (it.reply) {
      push('我的回复：', '#55FFFF');
      for (const l of fbWrap(it.reply, W - 10, 40)) push(l, '#A0FFFF');
    } else push('还没有回复', '#606060');
    this.lines = lines;
    this.contentH = lines.length * 11 + (this.img ? this.shotH() : 0) + 8;
    this.maxScroll = Math.max(0, this.contentH - this.viewH);
    if (this.scroll > this.maxScroll) this.scroll = this.maxScroll;
  }
  shotH() { const im = this.img; if (!im) return 0; const w = Math.min(this.W - 10, im.width); return Math.round(w * im.height / im.width); }
  back() { this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  wheel(ui, dy) { this.scroll = clamp(this.scroll + Math.sign(dy) * 22, 0, this.maxScroll); }
  async mark(status) {
    try {
      await Account.api('/api/feedback', { action: 'mark', id: this.brief.id, status });
      if (this.item) this.item.status = status;
      this.say('已标记为' + (FB_STATUS[status] || FB_STATUS.new)[0]);
      this.layout();
    } catch (e) { this.say(e.message || '标记失败', true); }
  }
  refreshReply() { this.load(); }
  drawExtra(ui) {
    const c = ui.ctx, x0 = this.x0, W = this.W, top = this.top;
    if (this.err) { Font.center(c, this.err, ui.w / 2, top + 20, '#FF5555'); return; }
    if (this.busy && !this.item) { Font.center(c, '读取中…', ui.w / 2, top + 20, '#A0A0A0'); return; }
    c.fillStyle = 'rgba(0,0,0,0.42)';
    c.fillRect(x0 - 6, top - 4, W + 12, this.viewH + 8);
    c.save();
    c.beginPath(); c.rect(x0, top, W, this.viewH); c.clip();
    let y = top - this.scroll;
    for (const l of this.lines) {
      if (y + 11 >= top && y <= top + this.viewH) Font.draw(c, l.t, x0 + 3, y, l.c);
      y += 11;
    }
    this.shotRect = null;
    if (this.img) {
      const w = Math.min(W - 10, this.img.width), h = Math.round(w * this.img.height / this.img.width);
      const ry = y + 4;
      if (ry + h >= top && ry <= top + this.viewH) {
        c.imageSmoothingEnabled = true;
        c.drawImage(this.img, x0 + 4, ry, w, h);
        this.shotRect = { x: x0 + 4, y: ry, w, h };
      }
      y += h + 4;
    }
    c.restore();
    if (this.maxScroll > 0) {
      // 细滚动条（右侧），位置表示当前看的是哪段
      const trackH = this.viewH, th = Math.max(18, trackH * this.viewH / this.contentH);
      const ty = top + (trackH - th) * (this.scroll / this.maxScroll);
      c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(x0 + W - 3, top, 3, trackH);
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x0 + W - 3, ty, 3, th);
      Font.draw(c, '滚轮 / 拖动可查看更多', x0, top + this.viewH + 2, '#606060');
    }
    if (this.note) Font.center(c, this.note, ui.w / 2, top + this.viewH + 12, this.noteColor);
  }
  // 点一下截图看大图；拖动则是滚动
  mouseDown(ui, mx, my, b) {
    if (b === 0 && this.shotRect && ui.hit(this.shotRect, mx, my)) { Sound.click(); this.game.ui.open(new FeedbackShotScreen(this.game, this, this.img)); return; }
    if (b === 0 && mx >= this.x0 && mx <= this.x0 + this.W && my >= this.top && my <= this.top + this.viewH) { this.dragY = my; this.dragScroll = this.scroll; return; }
    super.mouseDown(ui, mx, my, b);
  }
  mouseMove(ui, mx, my) {
    if (this.dragY != null && ui.mouse.down) this.scroll = clamp(this.dragScroll - (my - this.dragY), 0, this.maxScroll);
    else super.mouseMove(ui, mx, my);
  }
  mouseUp() { this.dragY = null; super.mouseUp(); }
}

// ---- 管理员：写回复（300 字） ----
class FeedbackReplyScreen extends FormScreen {
  constructor(game, parent, text) {
    super(game, '回复反馈', parent);
    this.pauses = parent && typeof parent.pauses === 'boolean' ? parent.pauses : (game.state === 'play' && !game.net);
    this.reply = text || ''; this.busy = false;
    this.layout();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2, nar = u.w < 320, W = Math.min(400, u.w - (nar ? 12 : 40));
    this.fields = {}; this.widgets = [];
    this.addField('reply', nar ? 6 : cx - W / 2, 68, W, nar ? '回复内容（300 字内）' : '回复内容（300 字，玩家能在「我的反馈」里看到）', 300, (v) => v.slice(0, 300));
    const by = u.h - 42;
    if (nar) {
      const hw = Math.floor((u.w - 12) / 2);
      this.widgets.push({ x: 4, y: by, w: hw, h: 20, label: '取消', onClick: () => this.back() });
      this.widgets.push({ x: 8 + hw, y: by, w: hw, h: 20, gold: true, label: () => (this.busy ? '发送中…' : '发送'), enabled: !this.busy, onClick: () => this.send() });
      return;
    }
    this.widgets.push({ x: cx - 104, y: by, w: 100, h: 20, label: '取消', onClick: () => this.back() });
    this.widgets.push({ x: cx + 4, y: by, w: 100, h: 20, gold: true, label: () => (this.busy ? '发送中…' : '发送'), enabled: !this.busy, onClick: () => this.send() });
  }
  drawExtra(ui) { this.drawFields(ui); }
  async send() {
    const text = String(this.reply || '').trim();
    if (!text) { this.say('先写点内容', true); return; }
    this.busy = true; this.layout();
    try {
      await Account.api('/api/feedback', { action: 'reply', id: this.parent.brief.id, reply: text });
      this.busy = false;
      if (this.parent.item) { this.parent.item.reply = text; this.parent.item.status = 'replied'; }
      this.parent.say('回复已发送');
      this.game.ui.open(this.parent);
      this.parent.layout();
    } catch (e) {
      this.busy = false; this.say(e.message || '发送失败', true); this.layout();
    }
  }
}

// ---- 截图大图（管理员看反馈里的截图） ----
class FeedbackShotScreen extends MenuScreen {
  constructor(game, parent, img) {
    super(game, null);
    this.parent = parent; this.img = img; this.pauses = parent && typeof parent.pauses === 'boolean' ? parent.pauses : false;
    this.layout();
  }
  layout() {
    const u = this.game.ui;
    this.widgets = [{ x: u.w / 2 - 50, y: u.h - 30, w: 100, h: 20, label: '返回', onClick: () => this.back() }];
    const im = this.img; if (!im) return;
    const maxW = u.w - 20, maxH = u.h - 70;
    const s = Math.min(maxW / im.width, maxH / im.height);
    this.rect = { x: Math.round((u.w - im.width * s) / 2), y: Math.round((u.h - 40 - im.height * s) / 2 + 10), w: Math.round(im.width * s), h: Math.round(im.height * s) };
  }
  drawExtra(ui) {
    if (!this.img || !this.rect) { Font.center(ui.ctx, '没有截图', ui.w / 2, 90, '#A0A0A0'); return; }
    ui.ctx.imageSmoothingEnabled = true;
    ui.ctx.drawImage(this.img, this.rect.x, this.rect.y, this.rect.w, this.rect.h);
    ui.ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ui.ctx.lineWidth = 1;
    ui.ctx.strokeRect(this.rect.x + 0.5, this.rect.y + 0.5, this.rect.w - 1, this.rect.h - 1);
  }
  back() { this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  mouseDown(ui, mx, my, b) { if (b === 0 && !ui.hit(this.widgets[0], mx, my)) { this.back(); return; } super.mouseDown(ui, mx, my, b); }
}

// ---- 玩家：自己一条反馈的详情（正文、状态、回复） ----
class MyFeedbackDetailScreen extends MenuScreen {
  constructor(game, parent, item) {
    super(game, '反馈详情');
    this.parent = parent; this.item = item || {};
    this.pauses = parent && typeof parent.pauses === 'boolean' ? parent.pauses : (game.state === 'play' && !game.net);
    this.scroll = 0; this.lines = [];
    this.layout();
  }
  layout() {
    const u = this.game.ui, cx = u.w / 2;
    const W = Math.min(420, u.w - 32);
    this.W = W; this.x0 = Math.round((u.w - W) / 2);
    this.top = 44; this.viewH = Math.max(40, u.h - this.top - 52);
    const it = this.item, st = FB_STATUS[it.status] || FB_STATUS.new, lines = [];
    const push = (t, c) => lines.push({ t: String(t), c: c || '#A0A0A0' });
    push(fbKindName(it.kind) + ' · ' + st[0], st[1]);
    push(fbTime(it.at) + (it.hasShot ? ' · 附截图' : ''), '#808080');
    push('');
    for (const l of fbWrap(it.text || '', W - 8, 200)) push(l, '#FFFFFF');
    push('');
    if (it.reply) {
      push('管理员回复：', '#55FFFF');
      for (const l of fbWrap(it.reply, W - 8, 40)) push(l, '#A0FFFF');
    } else {
      push('还没有回复。处理进度：' + (it.statusText || st[0]), '#707070');
      push('有回复后会显示在这里，也可以在「我的反馈」里刷新', '#606060');
    }
    this.lines = lines;
    this.contentH = lines.length * 11 + 6;
    this.maxScroll = Math.max(0, this.contentH - this.viewH);
    this.widgets = [{ x: cx - 50, y: u.h - 38, w: 100, h: 20, label: '返回', onClick: () => this.back() }];
  }
  back() { this.game.ui.open(this.parent); }
  onEsc() { this.back(); }
  wheel(ui, dy) { this.scroll = clamp(this.scroll + Math.sign(dy) * 22, 0, this.maxScroll); }
  drawExtra(ui) {
    const c = ui.ctx, x0 = this.x0, W = this.W, top = this.top;
    c.save(); c.beginPath(); c.rect(x0, top, W, this.viewH); c.clip();
    let y = top - this.scroll;
    for (const l of this.lines) { if (y + 11 >= top && y <= top + this.viewH) Font.draw(c, l.t, x0 + 2, y, l.c); y += 11; }
    c.restore();
    if (this.maxScroll > 0) {
      const trackH = this.viewH, th = Math.max(18, trackH * this.viewH / this.contentH);
      const ty = top + (trackH - th) * (this.scroll / this.maxScroll);
      c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(x0 + W - 3, top, 3, trackH);
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x0 + W - 3, ty, 3, th);
    }
  }
  mouseDown(ui, mx, my, b) {
    if (b === 0 && mx >= this.x0 && mx <= this.x0 + this.W && my >= this.top && my <= this.top + this.viewH) { this.dragY = my; this.dragScroll = this.scroll; return; }
    super.mouseDown(ui, mx, my, b);
  }
  mouseMove(ui, mx, my) {
    if (this.dragY != null && ui.mouse.down) this.scroll = clamp(this.dragScroll - (my - this.dragY), 0, this.maxScroll);
    else super.mouseMove(ui, mx, my);
  }
  mouseUp() { this.dragY = null; super.mouseUp(); }
}
