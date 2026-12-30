'use strict';
// ---------------------------------------------------------------------------
// 2D UI (HUD, inventories, menus) drawn on an overlay canvas in GUI pixels
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 多语言：简体 / 繁體 / English / 日本語 / 한국어 / Deutsch ...（像原版语言菜单一样即时切换）。
// 所有画到屏幕上的文字（Font.width / draw / center）都会先过 Lang.tr，所以菜单、物品名、聊天一起变。
// 简体中文是源码原文；繁體用 OpenCC s2t 字表逐字转；其他语言用 js/lang_data.js 里的词典（原版 26.3 语言文件 + 自制界面翻译）。
// 整串命中走精确词典，拼接/模板拼出来的长句再走最长匹配的短语词典。
// ---------------------------------------------------------------------------
window.LANG_S2T = {"红":"紅","读":"讀","颜":"顏","简":"簡","恒":"恆","锅":"鍋","经":"經","挥":"揮","跃":"躍","浑":"渾","导":"導","号":"號","胜":"勝","题":"題","龙":"龍","诊":"診","酿":"釀","医":"醫","饥":"飢","逻":"邏","猎":"獵","弃":"棄","恼":"惱","储":"儲","冻":"凍","极":"極","岛":"島","药":"藥","礼":"禮","却":"卻","辑":"輯","虫":"蟲","询":"詢","欢":"歡","饱":"飽","从":"從","属":"屬","诚":"誠","虑":"慮","诉":"訴","节":"節","伤":"傷","撑":"撐","宝":"寶","毁":"毀","脉":"脈","误":"誤","干":"幹","畅":"暢","种":"種","观":"觀","终":"終","灵":"靈","边":"邊","庄":"莊","庙":"廟","荡":"蕩","类":"類","惊":"驚","尝":"嘗","坠":"墜","为":"爲","镶":"鑲","达":"達","尸":"屍","讲":"講","邻":"鄰","岁":"歲","华":"華","这":"這","浆":"漿","楼":"樓","东":"東","炽":"熾","锚":"錨","过":"過","绒":"絨","稳":"穩","挂":"掛","砾":"礫","滩":"灘","价":"價","师":"師","矿":"礦","处":"處","运":"運","职":"職","宠":"寵","纸":"紙","银":"銀","际":"際","径":"徑","称":"稱","顺":"順","残":"殘","辅":"輔","潜":"潛","猫":"貓","层":"層","温":"溫","飘":"飄","涌":"湧","员":"員","暂":"暫","书":"書","鲑":"鮭","务":"務","条":"條","摄":"攝","髅":"髏","驯":"馴","锹":"鍬","风":"風","帮":"幫","荧":"熒","寻":"尋","盘":"盤","点":"點","静":"靜","门":"門","标":"標","驱":"驅","长":"長","远":"遠","鹅":"鵝","烧":"燒","专":"專","锁":"鎖","适":"適","临":"臨","担":"擔","阅":"閱","递":"遞","战":"戰","码":"碼","炉":"爐","樱":"櫻","遗":"遺","灾":"災","丢":"丟","贝":"貝","续":"續","与":"與","托":"託","骑":"騎","侧":"側","觉":"覺","烂":"爛","须":"須","虚":"虛","泪":"淚","还":"還","报":"報","习":"習","备":"備","剑":"劍","变":"變","藓":"蘚","葱":"蔥","鹉":"鵡","苍":"蒼","显":"顯","诱":"誘","饰":"飾","触":"觸","饿":"餓","据":"據","湿":"溼","拦":"攔","灯":"燈","墙":"牆","刚":"剛","级":"級","兽":"獸","给":"給","纯":"純","献":"獻","郁":"鬱","访":"訪","炼":"煉","弹":"彈","谁":"誰","试":"試","轻":"輕","铁":"鐵","准":"準","场":"場","两":"兩","闯":"闖","扩":"擴","蜡":"蠟","数":"數","剧":"劇","儿":"兒","乐":"樂","缩":"縮","铠":"鎧","权":"權","捣":"搗","烁":"爍","断":"斷","协":"協","词":"詞","锤":"錘","胶":"膠","复":"復","内":"內","应":"應","该":"該","户":"戶","针":"針","销":"銷","错":"錯","闭":"閉","敌":"敵","块":"塊","树":"樹","涡":"渦","昼":"晝","忆":"憶","尽":"盡","违":"違","涂":"塗","竖":"豎","对":"對","统":"統","账":"賬","钥":"鑰","够":"夠","约":"約","维":"維","说":"說","垫":"墊","喷":"噴","岗":"崗","隐":"隱","组":"組","现":"現","卖":"賣","栈":"棧","迁":"遷","焕":"煥","马":"馬","励":"勵","泽":"澤","们":"們","让":"讓","桦":"樺","负":"負","开":"開","进":"進","谢":"謝","袭":"襲","档":"檔","雾":"霧","择":"擇","叶":"葉","占":"佔","议":"議","软":"軟","细":"細","鲸":"鯨","鹦":"鸚","抢":"搶","并":"並","栅":"柵","饮":"飲","发":"發","传":"傳","伙":"夥","区":"區","龟":"龜","别":"別","电":"電","浇":"澆","构":"構","营":"營","诡":"詭","顶":"頂","汉":"漢","踪":"蹤","溃":"潰","缝":"縫","仅":"僅","谊":"誼","无":"無","韧":"韌","笼":"籠","减":"減","云":"雲","万":"萬","旧":"舊","砖":"磚","溅":"濺","释":"釋","换":"換","烫":"燙","决":"決","图":"圖","鱼":"魚","阵":"陣","悦":"悅","独":"獨","丝":"絲","垦":"墾","检":"檢","绝":"絕","纪":"紀","证":"證","执":"執","闪":"閃","驻":"駐","锄":"鋤","鸟":"鳥","败":"敗","体":"體","验":"驗","扫":"掃","间":"間","轴":"軸","装":"裝","苹":"蘋","馈":"饋","荆":"荊","译":"譯","审":"審","络":"絡","钮":"鈕","产":"產","麦":"麥","当":"當","浊":"濁","饵":"餌","脏":"髒","设":"設","铃":"鈴","愤":"憤","输":"輸","难":"難","悬":"懸","吗":"嗎","养":"養","挡":"擋","颅":"顱","蓝":"藍","劳":"勞","滨":"濱","诗":"詩","会":"會","垒":"壘","台":"臺","质":"質","宽":"寬","栏":"欄","杂":"雜","槛":"檻","峰":"峯","详":"詳","横":"橫","螨":"蟎","损":"損","夹":"夾","卫":"衛","壳":"殼","盖":"蓋","采":"採","迹":"跡","铆":"鉚","启":"啓","屿":"嶼","团":"團","强":"強","抛":"拋","监":"監","览":"覽","戏":"戲","绘":"繪","继":"繼","乱":"亂","掷":"擲","鸡":"雞","渗":"滲","帜":"幟","筑":"築","况":"況","样":"樣","业":"業","赐":"賜","几":"幾","仪":"儀","烟":"煙","诶":"誒","补":"補","积":"積","斗":"鬥","肤":"膚","丽":"麗","币":"幣","张":"張","锭":"錠","调":"調","个":"個","视":"視","规":"規","摇":"搖","联":"聯","护":"護","计":"計","归":"歸","获":"獲","连":"連","严":"嚴","里":"裏","声":"聲","学":"學","捡":"撿","床":"牀","态":"態","话":"話","游":"遊","压":"壓","赢":"贏","头":"頭","将":"將","遥":"遙","敛":"斂","么":"麼","险":"險","颂":"頌","猪":"豬","奖":"獎","余":"餘","萝":"蘿","浏":"瀏","诅":"詛","辉":"輝","贵":"貴","坛":"壇","钓":"釣","铜":"銅","识":"識","页":"頁","锋":"鋒","齐":"齊","叠":"疊","机":"機","纳":"納","仓":"倉","签":"籤","总":"總","飞":"飛","范":"範","顿":"頓","双":"雙","录":"錄","紧":"緊","热":"熱","栋":"棟","饪":"飪","颗":"顆","广":"廣","黄":"黃","载":"載","键":"鍵","绳":"繩","坏":"壞","柜":"櫃","线":"線","写":"寫","转":"轉","桥":"橋","恶":"惡","夺":"奪","缀":"綴","结":"結","镐":"鎬","责":"責","钟":"鍾","纹":"紋","滞":"滯","渔":"漁","链":"鏈","异":"異","阴":"陰","丛":"叢","离":"離","库":"庫","击":"擊","于":"於","带":"帶","熏":"燻","费":"費","领":"領","删":"刪","轮":"輪","选":"選","础":"礎","锻":"鍛","国":"國","围":"圍","贴":"貼","画":"畫","雇":"僱","划":"劃","纤":"纖","没":"沒","厂":"廠","绿":"綠","兰":"蘭","农":"農","摆":"擺","状":"狀","关":"關","锥":"錐","创":"創","环":"環","记":"記","问":"問","杀":"殺","认":"認","镜":"鏡","频":"頻","参":"參","挤":"擠","资":"資","见":"見","随":"隨","实":"實","岩":"巖","昵":"暱","来":"來","队":"隊","脑":"腦","响":"響","滤":"濾","请":"請","劲":"勁","冲":"衝","阶":"階","项":"項","语":"語","霉":"黴","撸":"擼","滚":"滾","侠":"俠","鉴":"鑑","峡":"峽","时":"時","编":"編","缘":"緣","拥":"擁","鳕":"鱈","缓":"緩","铺":"鋪","疗":"療","钻":"鑽","帧":"幀","测":"測","气":"氣","迟":"遲","顾":"顧","杨":"楊","义":"義","骂":"罵","术":"術","预":"預","网":"網","群":"羣","腾":"騰","唤":"喚","废":"廢","尔":"爾","圆":"圓","赖":"賴","绑":"綁","拟":"擬","势":"勢","确":"確","吃":"喫","织":"織","鳞":"鱗","后":"後","举":"舉","车":"車","优":"優","赞":"贊","脱":"脫","脚":"腳","满":"滿","动":"動","较":"較","单":"單","钱":"錢","则":"則","刘":"劉","听":"聽","梦":"夢","许":"許","额":"額","荐":"薦","册":"冊"};
const Lang = {
  LANGS: [
    { code: 'zh_cn', label: '简体中文 (中国大陆)' },
    { code: 'zh_tw', label: '繁體中文 (台灣)' },
    { code: 'en_us', label: 'English (United States)' },
    { code: 'ja_jp', label: '日本語 (日本)' },
    { code: 'ko_kr', label: '한국어 (대한민국)' },
    { code: 'de_de', label: 'Deutsch (Deutschland)' },
    { code: 'fr_fr', label: 'Français (France)' },
    { code: 'es_es', label: 'Español (España)' },
    { code: 'pt_br', label: 'Português (Brasil)' },
    { code: 'it_it', label: 'Italiano (Italia)' },
    { code: 'ru_ru', label: 'Русский (Россия)' },
    { code: 'pl_pl', label: 'Polski (Polska)' },
    { code: 'nl_nl', label: 'Nederlands (Nederland)' },
    { code: 'tr_tr', label: 'Türkçe (Türkiye)' },
    { code: 'uk_ua', label: 'Українська (Україна)' },
    { code: 'vi_vn', label: 'Tiếng Việt (Việt Nam)' },
    { code: 'id_id', label: 'Bahasa Indonesia (Indonesia)' },
  ],
  frozen: false,
  _maps: {}, _phb: {}, _caches: {},
  has(code) { if (!this._codes) { this._codes = {}; for (const l of this.LANGS) this._codes[l.code] = 1; } return !!this._codes[code]; },
  get() { const g = typeof game !== 'undefined' && game; const l = (g && g.settings && g.settings.lang) || 'zh_cn'; return this.has(l) ? l : 'zh_cn'; },
  label(code) { const l = this.LANGS.find(x => x.code === code); return l ? l.label : code; },
  _build(code) {
    if (this._maps[code] !== undefined) return this._maps[code];
    const D = window.LANG_DATA;
    if (!D) {
      // 其他语言的词典在后台分片 part6 里，没下载完前不要把 null 缓存住；加载完会自动重算
      if (code !== 'zh_cn' && code !== 'zh_tw') {
        try { const p = window.__opusEnsureLang && window.__opusEnsureLang(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
      }
      return null;
    }
    const arr = D.langs && D.langs[code];
    if (!arr) { this._maps[code] = null; return null; }
    const map = new Map(), keys = D.keys;
    for (let i = 0; i < keys.length && i < arr.length; i++) { const v = arr[i]; if (v !== null && v !== undefined && v !== '') map.set(keys[i], v); }
    this._maps[code] = map; return map;
  },
  _phrases(code) {
    if (this._phb[code]) return this._phb[code];
    const map = this._build(code);
    if (!map) return new Map(); // 词典还没到：不要缓存空短语表，否则之后也不会再建
    const p = new Map();
    for (const [src, dst] of map) {
      if (src.length < 2 || dst === src) continue;
      const c = src[0]; let a = p.get(c); if (!a) { a = []; p.set(c, a); }
      a.push([src, dst]);
    }
    for (const a of p.values()) a.sort((x, y) => y[0].length - x[0].length);
    this._phb[code] = p; return p;
  },
  tr(str) {
    str = String(str == null ? '' : str);
    if (this.frozen || !str) return str;
    const l = this.get();
    if (l === 'zh_cn') return str;
    if (l === 'zh_tw') { const M = window.LANG_S2T; let out = ''; for (const ch of str) out += (M[ch] || ch); return out; }
    let cache = this._caches[l]; if (!cache) cache = this._caches[l] = new Map();
    const hit = cache.get(str); if (hit !== undefined) return hit;
    const map = this._build(l); let out;
    if (!map) out = str;
    else {
      out = map.get(str);
      if (out === undefined) {
        if (!/[\u4e00-\u9fff]/.test(str)) out = str; // pure ASCII/digits: nothing to translate
        else {
          const pb = this._phrases(l); let res = '', i = 0, changed = false;
          while (i < str.length) {
            const cand = pb.get(str[i]); let m = null;
            if (cand) for (let k = 0; k < cand.length; k++) if (str.startsWith(cand[k][0], i)) { m = cand[k]; break; }
            if (m) { res += m[1]; i += m[0].length; changed = true; }
            else {
              const ch0 = str[i], one = i === str.length - 1 && map.get(ch0);
              if (one !== undefined && /[\u4e00-\u9fff]/.test(ch0)) { res += one; i += 1; changed = true; return res; }
              const cp = str.codePointAt(i), ch = String.fromCodePoint(cp); res += ch; i += ch.length;
            }
          }
          out = changed ? res : str;
        }
      }
    }
    cache.set(str, out);
    if (cache.size > 5000) cache.delete(cache.keys().next().value);
    return out;
  },
  set(code) {
    if (!this.has(code)) code = 'zh_cn';
    const g = typeof game !== 'undefined' && game;
    if (g && g.settings) { g.settings.lang = code; g.saveSettings(); }
    this._caches = {};
    this._phb = {};
    if (typeof Font !== 'undefined' && Font.cache) Font.cache.clear();
    if (code !== 'zh_cn' && code !== 'zh_tw' && !window.LANG_DATA) {
      try { const p = window.__opusEnsureLang && window.__opusEnsureLang(); if (p && p.catch) p.catch(function () { }); } catch (e) { }
    }
  },
};
window.__opusLangLoadedHook = function () {
  try { Lang._maps = {}; Lang._phb = {}; Lang._caches = {}; } catch (e) { }
  try { if (typeof Font !== 'undefined' && Font.cache) Font.cache.clear(); } catch (e) { }
};
// Text uses the vanilla font (ascii.png + Unifont, tools/build_font.py -> font.js): a 16 px glyph atlas drawn
// at half size, so Latin letters land on whole GUI pixels and CJK on half pixels, like vanilla's
// Unifont. Each (string, colour) pair is rendered once into a small cached canvas.
const Font = {
  img: null, atlas: null, index: new Map(), adv: null, cache: new Map(),
  // 资源包自定义字体（assets/minecraft/font/*.json 的 bitmap / space / ttf 提供器）：字符 → 字形图块
  custom: null, customImgs: null, ttfs: null, _ttfMiss: null,
  setCustom(data) {
    const hasGlyphs = !!(data && data.glyphs && Object.keys(data.glyphs).length);
    const hasTtfs = !!(data && data.ttfs && data.ttfs.length);
    if (!hasGlyphs && !hasTtfs) { this.custom = null; this.customImgs = null; this.ttfs = null; this._ttfMiss = null; }
    else {
      this.custom = hasGlyphs ? data.glyphs : {};
      this.customImgs = hasGlyphs ? (data.imgs || {}) : {};
      this.ttfs = null; this._ttfMiss = new Set();
    }
    this.cache.clear();
  },
  // TTF/OTF 需要先由 FontFace 加载（异步），加载后按字符懒栅格化成 2x 画布塞进 customImgs，复用现有绘制路径
  async loadTtfs(ttfs) {
    this.ttfs = null; this._ttfMiss = new Set();
    const loaded = [];
    for (const t of (ttfs || [])) {
      if (!t || !t.data || !t.family || typeof FontFace === 'undefined') continue;
      try {
        const face = new FontFace(t.family, 'url(' + t.data + ')');
        await face.load();
        document.fonts.add(face);
        loaded.push(t);
      } catch (e) { console.warn('TTF 字体加载失败', t.name || t.family, e); }
    }
    this.ttfs = loaded.length ? loaded : null;
    this.cache.clear();
    return loaded.length;
  },
  _ttfGlyph(c) {
    if (!this.ttfs || !this.ttfs.length) return null;
    if (this.custom && this.custom[c]) return this.custom[c];
    const cp = c.codePointAt(0);
    if (cp > 0x2FFF) return null;              // 拉丁/符号/标点走 TTF，中日韩文字继续用内置 Unifont
    if (this._ttfMiss && this._ttfMiss.has(c)) return null;
    for (let ti = 0; ti < this.ttfs.length; ti++) {
      const t = this.ttfs[ti];
      const em = Math.max(8, Math.round((+t.size || 11) * 1.65));
      const cv = document.createElement('canvas'), cx = cv.getContext('2d');
      cx.font = em + 'px "' + t.family + '"';
      const m = cx.measureText(c);
      const adv = Math.max(0, m.width || 0);
      if (c === ' ' || c === '\u00a0' || adv <= 0) {
        const g = { i: '', x: 0, y: 0, w: 0, h: 0, dw: 0, dh: 0, t: 0, a: c === ' ' ? 4 : (adv / 2), ttf: 1 };
        if (this.custom) this.custom[c] = g;
        return g;
      }
      const left = m.actualBoundingBoxLeft || 0, right = m.actualBoundingBoxRight || adv;
      const asc = m.actualBoundingBoxAscent || em * 0.8, desc = m.actualBoundingBoxDescent || 0;
      const w = Math.max(1, Math.ceil(left + right) + 1), h = Math.max(1, Math.ceil(asc + desc) + 2);
      cv.width = w; cv.height = h;
      cx.font = em + 'px "' + t.family + '"'; cx.textBaseline = 'alphabetic'; cx.fillStyle = '#fff';
      const by = Math.ceil(asc) + 1;
      cx.fillText(c, left + 0.5, by);
      const key = 'ttf:' + ti + ':' + cp;
      if (this.customImgs) this.customImgs[key] = cv;
      const g = { i: key, x: 0, y: 0, w, h, dw: w, dh: h, t: 14 - by, ox: -Math.round(left), a: Math.round(adv * 50) / 100, ttf: 1 };
      if (this.custom) this.custom[c] = g;
      return g;
    }
    if (this._ttfMiss) this._ttfMiss.add(c);
    return null;
  },
  // colour emoji (emoji.js: the AI companion's set, 2026-11-01): drawn as pictures over the tinted text; ZWJ and
  // variation selectors take no room
  emo: null, emoImg: null, noEmo: false,
  init(img) {
    this.img = img;
    const F = window.FONT_MC;
    if (!F) return;
    for (let i = 0; i < F.chars.length; ) { const cp = F.chars.codePointAt(i), ch = String.fromCodePoint(cp); this.index.set(ch, this.index.size); i += ch.length; }
    this.adv = F.adv.slice();
    if (this.index.has(' ')) this.adv[this.index.get(' ')] = 8; // vanilla space is 4 GUI px
    const im = new Image(); im.onload = () => { this.atlas = im; this.cache.clear(); }; im.src = F.img;
    // Extended glyphs (js/font_ext.js, Unifont): Cyrillic, kana, hangul and accented Latin the base atlas lacks
    const X = window.FONT_EXT;
    if (X && X.chars) {
      this.index2 = new Map();
      for (let i = 0; i < X.chars.length; ) { const cp = X.chars.codePointAt(i), ch = String.fromCodePoint(cp); this.index2.set(ch, this.index2.size); i += ch.length; }
      this.adv2 = X.adv.slice(); this.cols2 = X.cols;
      const im2 = new Image(); im2.onload = () => { this.atlas2 = im2; this.cache.clear(); }; im2.src = X.img;
    }
    const E = window.EMOJI;
    if (E) { this.emo = new Map([...E.chars].map((c, i) => [c, i])); const ei = new Image(); ei.onload = () => { this.emoImg = ei; this.cache.clear(); }; ei.src = E.src; }
  },
  charW(c) {
    if (c === '\uFE0F' || c === '\u200D' || c === '\uFE0E') return 0;
    if (this.custom) { const g = this.custom[c]; if (g) return g.a; }
    if (this.ttfs && this.ttfs.length) { const tg = this._ttfGlyph(c); if (tg) return tg.a; }
    if (this.emo && this.emo.has(c)) return 9;
    const i = this.index.get(c);
    if (i !== undefined) return this.adv[i] / 2;
    if (this.index2) { const j = this.index2.get(c); if (j !== undefined) return this.adv2[j] / 2; }
    return c.charCodeAt(0) < 128 ? 6 : 9;
  },
  width(str) { str = Lang.tr(str); let w = 0; for (const c of String(str)) w += this.charW(c); return w; },
  // 按宽度折行（逐字断行，中文/英文都适用）：窄屏界面把长段落折进 195 宽里
  wrap(str, maxW) {
    str = Lang.tr(String(str == null ? '' : str)); const out = []; let line = '', w = 0;
    for (const ch of str) { const cw = this.charW(ch); if (w + cw > maxW && line) { out.push(line); line = ''; w = 0; } line += ch; w += cw; }
    out.push(line); return out;
  },
  // the string rendered at atlas scale (16 px tall), tinted
  render(str, color) {
    const key = color + (this.noEmo ? '\u0001' : '\u0000') + str;
    let cv = this.cache.get(key);
    if (cv) { this.cache.delete(key); this.cache.set(key, cv); return cv; }
    const F = window.FONT_MC, cell = F.cell, cols = F.cols;
    const w = Math.max(1, Math.ceil(this.width(str) * 2) + 2);
    cv = document.createElement('canvas'); cv.width = w; cv.height = cell;
    const x = cv.getContext('2d');
    x.imageSmoothingEnabled = false;
    let px = 0; const emo = [];
    for (const c of String(str)) {
      if (this.charW(c) === 0) continue;
      if (this.custom && this.custom[c]) {
        const g = this.custom[c], im = this.customImgs && this.customImgs[g.i];
        if (g.w > 0 && im) x.drawImage(im, g.x, g.y, g.w, g.h, px + (g.ox || 0), g.t || 0, g.dw, g.dh);
        px += g.a * 2; continue;
      }
      if (this.ttfs && this.ttfs.length) {
        const tg = this._ttfGlyph(c);
        if (tg) {
          const tim = tg.w > 0 && this.customImgs && this.customImgs[tg.i];
          if (tim) x.drawImage(tim, 0, 0, tg.w, tg.h, px + (tg.ox || 0), tg.t || 0, tg.dw, tg.dh);
          px += tg.a * 2; continue;
        }
      }
      if (this.emo && this.emo.has(c)) { emo.push([this.emo.get(c), px]); px += this.charW(c) * 2; continue; }
      const i = this.index.get(c), j = i === undefined && this.index2 ? this.index2.get(c) : undefined;
      if (i !== undefined) x.drawImage(this.atlas, (i % cols) * cell, Math.floor(i / cols) * cell, cell, cell, px, 0, cell, cell);
      else if (j !== undefined && this.atlas2) { const c2 = this.cols2 || 64; x.drawImage(this.atlas2, (j % c2) * cell, Math.floor(j / c2) * cell, cell, cell, px, 0, cell, cell); }
      else { x.fillStyle = '#fff'; x.font = '16px sans-serif'; x.textBaseline = 'alphabetic'; x.fillText(c, px, F.ascent); }
      px += this.charW(c) * 2;
    }
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, w, cell);
    // (the emoji in colour, over the tint; not in the shadow)
    if (emo.length && !this.noEmo && this.emoImg) {
      const E = window.EMOJI, es = E.size; x.globalCompositeOperation = 'source-over'; x.imageSmoothingEnabled = true;
      for (const [k, ex] of emo) x.drawImage(this.emoImg, (k % E.cols) * es, Math.floor(k / E.cols) * es, es, es, ex + 1, 0, cell - 1, cell - 1);
    }
    this.cache.set(key, cv);
    if (this.cache.size > 800) this.cache.delete(this.cache.keys().next().value);
    return cv;
  },
  drawRaw(ctx, str, x, y, color) {
    str = Lang.tr(String(str));
    if (!str) return x;
    if (!this.atlas) return x + this.width(str);
    const cv = this.render(str, color);
    ctx.drawImage(cv, 0, 0, cv.width, cv.height, x, y, cv.width / 2, cv.height / 2);
    return x + this.width(str);
  },
  draw(ctx, str, x, y, color = '#FFFFFF', shadow = true) {
    if (shadow) { this.noEmo = true; this.drawRaw(ctx, str, x + 1, y + 1, shade(color)); this.noEmo = false; }
    return this.drawRaw(ctx, str, x, y, color);
  },
  center(ctx, str, cx, y, color, shadow = true) { this.draw(ctx, str, Math.round(cx - this.width(str) / 2), y, color, shadow); },
  // ---- § 格式码：服务器发来的界面文字（Boss 条、计分板、Tab）按原版颜色画 ----
  fmtParts(str) {
    const C = { '0': '#000000', '1': '#0000AA', '2': '#00AA00', '3': '#00AAAA', '4': '#AA0000', '5': '#AA00AA', '6': '#FFAA00', '7': '#AAAAAA', '8': '#555555', '9': '#5555FF', a: '#55FF55', b: '#55FFFF', c: '#FF5555', d: '#FF55FF', e: '#FFFF55', f: '#FFFFFF' };
    const out = []; let cur = '', col = null, bold = false, obf = false;
    const push = () => { if (cur) { out.push({ t: cur, col, bold, obf }); cur = ''; } };
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === '\u00a7' && i + 1 < str.length) {
        const k = String(str[++i]).toLowerCase();
        push();
        if (C[k]) { col = C[k]; bold = false; obf = false; }
        else if (k === 'l') bold = true;
        else if (k === 'k') obf = true;
        else if (k === 'r') { col = null; bold = false; obf = false; }
        continue;
      }
      cur += ch;
    }
    push();
    return out;
  },
  fmtWidth(str) { let w = 0; for (const p of this.fmtParts(str)) w += this.width(p.t); return w; },
  obfText(t) {
    const set = 'abcdefghijklmnopqrstuvwxyz0123456789', k = Math.floor(performance.now() / 60);
    let o = '', n = k;
    for (const ch of t) { n = (n * 1103515245 + 12345) & 0x7fffffff; o += ch === ' ' ? ' ' : set[n % set.length]; }
    return o;
  },
  fmtDraw(ctx, str, x, y, base = '#FFFFFF', shadow = true) {
    const parts = this.fmtParts(str); let px = x;
    if (shadow) {
      for (const p of parts) { const t = p.obf ? this.obfText(p.t) : p.t; this.drawRaw(ctx, t, px + 1, y + 1, shade(p.col || base)); px += this.width(t); }
      px = x;
    }
    for (const p of parts) {
      const t = p.obf ? this.obfText(p.t) : p.t, col = p.col || base;
      this.drawRaw(ctx, t, px, y, col);
      if (p.bold) this.drawRaw(ctx, t, px + 1, y, col);
      px += this.width(t);
    }
  },
  // 按像素宽截断，§ 码原样留着
  fmtFit(str, maxW) {
    str = String(str); let out = '', w = 0;
    for (let i = 0; i < str.length; i++) {
      if (str[i] === '\u00a7' && i + 1 < str.length) { out += str[i] + str[++i]; continue; }
      const cw = this.charW(str[i]);
      if (w + cw > maxW - 7) return out + '…';
      out += str[i]; w += cw;
    }
    return out;
  },
};
function shade(c) {
  const n = parseInt(c.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return '#' + [r >> 2, g >> 2, b >> 2].map(v => v.toString(16).padStart(2, '0')).join('');
}
// an item icon scaled smoothly (a block drawn in 3D) or in whole pixels (flat items, crosses)
const iconSmooth = (id) => { const def = ITEMS[id]; return !!(def && def.block && !def.flat && BLOCKS[id] && BLOCKS[id].shape !== SH_CROSS); };
// the shining buttons' colours (UI.goldShine): [normal, hover] pairs; glint is an rgba() prefix
const SHINE_GOLD = { top: ['rgba(246,205,80,0.9)', 'rgba(255,226,120,0.92)'], bottom: ['rgba(190,132,24,0.9)', 'rgba(214,160,40,0.92)'],
  light: 'rgba(255,248,210,0.55)', dark: 'rgba(110,70,0,0.55)', glint: 'rgba(255,255,220,', edge: ['#E8B830', '#FFF2B0'] };
const SHINE_BLUE = { top: ['rgba(96,176,255,0.92)', 'rgba(130,200,255,0.94)'], bottom: ['rgba(30,96,226,0.92)', 'rgba(50,120,240,0.94)'],
  light: 'rgba(214,236,255,0.6)', dark: 'rgba(0,36,110,0.55)', glint: 'rgba(230,246,255,', edge: ['#4AA8FF', '#D2EAFF'] };
// 界面风格主题（对齐官方 TinyMC：Java 原版 / OreUI Recreation / CozyUI+）
const ORE = {
  r: 2,
  bgA: '#262626', bgB: '#202020',
  btn: 'rgba(54,54,54,0.92)', btnHl: 'rgba(82,82,82,0.96)', btnDis: 'rgba(37,37,37,0.82)',
  border: '#8a8a8a', borderHl: '#F2F2F2', borderDis: '#484848',
  panel: '#2b2b2b', panelBorder: '#555555',
  slot: '#1c1c1c', slotBorder: '#5a5a5a',
  green: '#40963f', greenHl: '#4fb44d', knob: '#F4F4F4',
  text: '#F2F2F2', muted: '#9E9E9E'
};
const COZY = {
  panel: '#cfc7ba', panelInner: '#c2b9aa', panelLight: '#d8d1c6',
  border: '#ffffff', outline: '#39342e', text: '#3b352e', muted: '#6e665d',
  btn: '#d2cabd', btnHl: '#e2dcef', btnDis: '#a9a39a',
  accent: '#8278e6', accentSoft: '#b7b0ee', slot: '#918d88', slotBorder: '#d5cfc5'
};
function orePath(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r == null ? 2 : r, Math.abs(w) / 2, Math.abs(h) / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function oreRect(c, x, y, w, h, r, fill, stroke, lw) {
  orePath(c, x, y, w, h, r);
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
}
// returns true/false for boolean-style button labels (开/关、显示/隐藏、按住/切换...), null otherwise
function uiToggleState(raw) {
  if (raw == null) return null;
  const t = String(raw);
  let m = /(?:：|:)\s*(开|关)$/.exec(t);
  if (m) return m[1] === '开';
  m = /(?:：|:)\s*(显示|隐藏)$/.exec(t);
  if (m) return m[1] === '显示';
  m = /(?:：|:)\s*(按住|切换)$/.exec(t);
  if (m) return m[1] === '切换';
  m = /(?:：|:)\s*(高品质|流畅)$/.exec(t);
  if (m) return m[1] === '高品质';
  return null;
}

// ---------------------------------------------------------------------------
class UI {
  constructor(game, canvas) {
    this.game = game; this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.scale = 2; this.w = 320; this.h = 240;
    this.mouse = { x: 0, y: 0, down: false, button: -1 };
    this.screen = null; this.cursor = null;
    this.chat = []; this.toasts = []; this.subs = [];
    Sound.onPlay = (ev, pos, vol) => this.hearSound(ev, pos, vol);
    this.itemNameT = 0; this.lastSel = -1;
    this.debug = false; this.hideHud = false; this.healGuard = 0;
    this.input = document.getElementById('textinput');
    this.drag = null;
  }
  get img() {
    const base = this.game.renderer.images;
    const st = this.theme();
    if (st === 'classic' || !window.UITheme) return base;
    const extra = UITheme.table(st);
    if (!extra) return base;
    const cache = this._themeMerged || (this._themeMerged = {});
    if (!cache[st] || cache[st].base !== base) {
      const m = Object.assign({}, base, extra);
      cache[st] = { base, table: m };
    }
    return cache[st].table;
  }
  theme() {
    const st = this.game && this.game.settings && this.game.settings.uiStyle;
    return st === 'ore' || st === 'cozy' ? st : 'classic';
  }
  ore() { return this.theme() === 'ore'; }
  cozy() { return this.theme() === 'cozy'; }
  themed() { return this.theme() !== 'classic'; }
  // switch style / relayout: drop caches so the merged texture table and tiled backgrounds rebuild
  themeDirty() {
    this._themeMerged = null;
    this.tileCache = new Map();
    this.satCache = new Map();
  }
  // source scale of a themed image (CozyUI+ textures are packed at 2x–4x; OreUI Recreation is 1x)
  hr(name) {
    return window.UITheme ? UITheme.scale(this.theme(), name) : 1;
  }
  themeImg(name) {
    if (!window.UITheme) return null;
    const t = UITheme.table(this.theme());
    return t && t[name] ? t[name] : null;
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(window.innerWidth * dpr); this.canvas.height = Math.floor(window.innerHeight * dpr);
    const auto = Math.max(1, Math.min(Math.floor(this.canvas.width / 320), Math.floor(this.canvas.height / 240)));
    const pref = this.game.settings.guiScale;
    this.scale = pref ? Math.min(pref * dpr, auto) : Math.min(auto, Math.round(3 * dpr));
    this.scale = Math.max(1, Math.floor(this.scale));
    this.w = Math.ceil(this.canvas.width / this.scale); this.h = Math.ceil(this.canvas.height / this.scale);
    this.dpr = dpr;
    if (this.screen && this.screen.layout) this.screen.layout();
  }
  toGui(ev) { const r = this.canvas.getBoundingClientRect(); return [(ev.clientX - r.left) * this.dpr / this.scale, (ev.clientY - r.top) * this.dpr / this.scale]; }

  open(screen) {
    if (typeof StartupMedia !== 'undefined') StartupMedia.hideTitle(); // 只有标题界面显示主菜单视频
    if (this.screen && this.screen.close) this.screen.close();
    this.screen = screen;
    this.hideInput();
    if (screen) {
      try { if (screen.layout) screen.layout(); }
      catch (e) {
        this.game.reportError && this.game.reportError('界面布局', e, true);
        if (this.game.state !== 'play' && typeof TitleScreen !== 'undefined') this.open(new TitleScreen(this.game));
        else if (typeof GameMenuScreen !== 'undefined') this.open(new GameMenuScreen(this.game));
        return;
      }
      if (!screen.keepPointer) this.game.releasePointer();
    }
  }
  close() {
    if (this.screen && this.screen.close) this.screen.close();
    this.screen = null;
    if (this.cursor) { this.returnStack(this.cursor); this.cursor = null; }
    this.hideInput();
    this.game.capturePointer();
  }
  returnStack(s) {
    const left = this.game.player.inv.add(s);
    if (left) this.game.dropFromPlayer({ ...s, count: left });
  }
  // the items an open screen holds for now (the stack on the pointer, a crafting grid, a station's own slots): they
  // go back to the inventory when it closes - a save meanwhile counts them in, so leaving the game with items in the
  // crafting table no longer loses them (feedback 2026-11-02 「往工作台里放东西后退出重进，物品会消失」)
  pendingStacks() {
    const s = this.screen, out = [];
    if (this.cursor) out.push(this.cursor);
    if (s && Array.isArray(s.grid)) for (const x of s.grid) if (x) out.push(x);
    if (s && Array.isArray(s.held)) for (const x of s.held) if (x) out.push(x);
    return out;
  }

  message(text, color = '#FFFFFF') {
    const player = /^<[^>]+>/.test(String(text));
    this.chat.push({ text, color, player, t: performance.now() }); if (this.chat.length > 100) this.chat.shift();
  }
  // a line held on the chat's bottom row for ms (shown even with the chat closed; what comes meanwhile goes above
  // it), then an ordinary message that scrolls up and fades like the rest (the room service's sponsor line)
  pinMessage(text, ms, color = '#FFAA00') { this.pinned = { text, color, until: performance.now() + ms }; }
  toast(title, sub, iconId) { this.toasts.push({ title, sub, icon: iconId, t: performance.now() }); Sound.toast(); }

  // ---- primitives ---------------------------------------------------------------
  sprite(name, x, y, w, h, sx = 0, sy = 0, sw, sh) {
    const im = this.img[name];
    if (!im) return;
    const k = this.hr(name), c = this.ctx;
    const dw = w ?? im.width / k, dh = h ?? im.height / k;
    const pq = c.imageSmoothingQuality, sm = c.imageSmoothingEnabled;
    if (this.themed()) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; }
    c.drawImage(im, sx, sy, sw ?? dw * k, sh ?? dh * k, x, y, dw, dh);
    c.imageSmoothingQuality = pq; c.imageSmoothingEnabled = sm;
  }
  // 苹果皮：把食物图标染成金色，作为饱和度覆盖层（只覆盖图标本身的像素）
  satSprite(name, color) {
    const key = name + '|' + color, cache = this.satCache || (this.satCache = new Map());
    if (cache.has(key)) return cache.get(key);
    const im = this.img[name]; if (!im) return null;
    const k = this.hr(name), w = Math.max(1, Math.round(im.width / k)), h = Math.max(1, Math.round(im.height / k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    if (k > 1) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; }
    g.drawImage(im, 0, 0, w, h);
    g.globalCompositeOperation = 'source-atop'; g.fillStyle = color; g.fillRect(0, 0, w, h);
    cache.set(key, cv);
    return cv;
  }
  appleSkinOn() { return this.game.settings.modAppleSkin !== false; }
  // 手上（或副手）能吃的食物；苹果皮的手持预览按这个来
  heldFood(g) {
    const p = g.player; if (!p || !p.inv) return null;
    const main = p.inv.held, md = main && ITEMS[main.id];
    if (md && md.food && g.canConsume(md)) return { def: md, stack: main };
    const off = p.inv.slots[40], od = off && ITEMS[off.id];
    if (od && od.food && g.canConsume(od)) return { def: od, stack: off };
    return null;
  }
  // AppleSkin FoodHelper.getEstimatedHealthIncrement 的网页版：自然恢复 + 食物自带的生命恢复效果
  estimateFoodHealth(foodLevel, saturation, exhaustion) {
    let f = Math.min(20, Math.max(0, Number(foodLevel) || 0));
    let s = Math.max(0, Number(saturation) || 0);
    let e = Math.max(0, Number(exhaustion) || 0);
    if (![f, s, e].every(Number.isFinite)) return 0;
    let health = 0, guard = 0;
    while (f >= 18 && guard++ < 1000) {
      while (e >= 4) { e -= 4; if (s > 0) s = Math.max(0, s - 1); else f -= 1; }
      if (f >= 20 && s > 1e-9) {
        // 饱和度高时快速恢复：按 AppleSkin 的算法一次算完，避免几十万次循环
        const limited = Math.min(s, 6), until = Math.max(0, 4.0000001 - e);
        const n = Math.max(1, Math.ceil(until / limited));
        health += (limited / 6) * n; e += limited * n;
      } else if (f >= 18) { health += 1; e += 6; }
    }
    return health;
  }
  // 当前饥饿/饱和度本身就能自然恢复的生命：不拿食物时也要用金心预告
  naturalHealthPreview(p) {
    if (!this.appleSkinOn() || !p || p.dead) return 0;
    if (this.game.difficulty === 0 || p.health >= p.maxHealth) return 0;
    if ((p.food || 0) < 18 || (p.saturation || 0) <= 0) return 0;
    if (p.hasEffect && (p.hasEffect('poison') || p.hasEffect('wither') || p.hasEffect('regeneration'))) return 0;
    return Math.min(this.estimateFoodHealth(p.food, p.saturation, p.exhaustion || 0), Math.max(0, p.maxHealth - p.health));
  }
  foodHealthPreview(def, p) {
    if (!this.appleSkinOn() || !def || !def.food || !p || p.dead) return 0;
    if (this.game.difficulty === 0 || p.food >= 18 || p.health >= p.maxHealth) return 0;
    if (p.hasEffect && (p.hasEffect('poison') || p.hasEffect('wither') || p.hasEffect('regeneration'))) return 0;
    const newFood = Math.min(20, p.food + def.food[0]);
    const newSat = Math.min(newFood, p.saturation + def.food[1]);
    let inc = this.estimateFoodHealth(newFood, newSat, p.exhaustion || 0);
    for (const [e, t, a, ch] of (typeof FOOD_EFFECTS !== 'undefined' && FOOD_EFFECTS[def.key]) || []) {
      if (e === 'regeneration' && ch >= 0.99) inc += Math.floor(t / Math.max(50 >> a, 1));
    }
    return Math.min(inc, Math.max(0, p.maxHealth - p.health));
  }
  drawHealthPreview(p, hx, hy2, rowH) {
    if (!this.appleSkinOn()) return;
    let inc = this.naturalHealthPreview(p);
    const held = this.heldFood(this.game);
    if (held) inc = Math.max(inc, this.foodHealthPreview(held.def, p));
    if (inc <= 0) return;
    const from = Math.floor(p.health / 2), to = Math.ceil(Math.min(p.maxHealth, p.health + inc) / 2);
    const alpha = 0.38 + 0.22 * Math.abs(Math.sin((this.game.tickCount || 0) * 0.18));
    for (let i = from; i < to; i++) {
      const v = Math.min(p.maxHealth, p.health + inc) - i * 2;
      const name = v >= 2 ? 'heart_full' : 'heart_half';
      const tint = this.satSprite(name, 'rgba(255,206,38,0.9)');
      if (!tint) continue;
      const x = hx + (i % 10) * 8, y = hy2 - Math.floor(i / 10) * rowH;
      this.ctx.globalAlpha = alpha; this.ctx.drawImage(tint, x, y); this.ctx.globalAlpha = 1;
    }
  }
  drawAppleSkin(p, hx, hy2) {
    if (!this.appleSkinOn()) return;
    const c = this.ctx;
    // 当前饱和度：金色覆盖在已填满的饥饿图标上（AppleSkin 的饱和度高亮）
    const sat = clamp(Number(p.saturation) || 0, 0, 20);
    for (let i = 0; i < 10; i++) {
      const v = sat - i * 2;
      if (v <= 0) break;
      const x = hx + 182 - 9 - i * 8, name = v >= 2 ? 'food_full' : 'food_half';
      const tinted = this.satSprite(name, 'rgba(255,196,38,0.92)');
      if (tinted) c.drawImage(tinted, x, hy2);
    }
    // 手持食物：将要恢复的饥饿值 / 饱和度预览（AppleSkin 的闪动预览）
    const held = this.heldFood(this.game);
    if (held) {
      const d = held.def, food = Math.min(20, p.food + d.food[0]);
      const newSat = Math.min(food, p.saturation + d.food[1]);
      const alpha = 0.28 + 0.2 * Math.abs(Math.sin((this.game.tickCount || 0) * 0.22));
      c.globalAlpha = alpha;
      for (let i = Math.floor(p.food / 2); i < Math.ceil(food / 2); i++) {
        const v = food - i * 2; if (v <= 0) break;
        const name = v >= 2 ? 'food_full' : 'food_half';
        const tint = this.satSprite(name, 'rgba(214,255,214,0.95)');
        if (tint) c.drawImage(tint, hx + 182 - 9 - i * 8, hy2);
      }
      for (let i = Math.floor(p.saturation / 2); i < Math.ceil(newSat / 2); i++) {
        const v = newSat - i * 2; if (v <= 0) break;
        const name = v >= 2 ? 'food_full' : 'food_half';
        const tint = this.satSprite(name, 'rgba(255,238,170,0.9)');
        if (tint) c.drawImage(tint, hx + 182 - 9 - i * 8, hy2);
      }
      c.globalAlpha = 1;
    }
    // 消耗度（exhaustion）细条：贴在饥饿条下方，满了下一次就会掉饥饿值
    const exh = clamp(Number(p.exhaustion) || 0, 0, 4);
    if (exh > 0) {
      c.fillStyle = 'rgba(35,22,5,0.65)'; c.fillRect(hx + 101, hy2 + 9, 81, 2);
      c.fillStyle = 'rgba(255,170,32,0.8)'; c.fillRect(hx + 101, hy2 + 9, Math.round(81 * exh / 4), 2);
    }
  }
  nine(name, x, y, w, h, border) {
    // CozyUI+ 的悬停高亮按钮用自带的紫色帧动画贴图（宽按钮才用，窄按钮走柔和发光）
    if (this.cozy() && name === 'button_hl' && window.COZYUI_ANIM && this.img.button_hl_anim && w >= 70) {
      if (this.nineFrame('button_hl_anim', this.cozyAnimFrame('button_hl_anim'), window.COZYUI_ANIM.button_hl_anim, x, y, w, h)) return;
    }
    const im = this.img[name];
    if (!im) return;
    const c = this.ctx, k = this.hr(name);
    const themed = this.themeImg(name);
    const sp = themed && window.UITheme ? UITheme.border(this.theme(), name, border) : null;
    const fb = sp || { l: border, t: border, r: border, b: border };
    const iwL = im.width / k, ihL = im.height / k;
    let ml = Math.min(fb.l, iwL / 2), mr = Math.min(fb.r, iwL / 2), mt = Math.min(fb.t, ihL / 2), mb = Math.min(fb.b, ihL / 2);
    if (ml + mr > w) { const q = w / (ml + mr || 1); ml *= q; mr *= q; }
    if (mt + mb > h) { const q = h / (mt + mb || 1); mt *= q; mb *= q; }
    const S = (sx, sy, sw, sh, dx, dy, dw, dh) => {
      if (sw > 0.01 && sh > 0.01 && dw > 0.01 && dh > 0.01) c.drawImage(im, sx * k, sy * k, sw * k, sh * k, dx, dy, dw, dh);
    };
    const pq = c.imageSmoothingQuality, sm = c.imageSmoothingEnabled;
    if (this.cozy() && themed) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; }
    const cw = iwL - ml - mr, ch = ihL - mt - mb;
    S(0, 0, ml, mt, x, y, ml, mt);
    S(iwL - mr, 0, mr, mt, x + w - mr, y, mr, mt);
    S(0, ihL - mb, ml, mb, x, y + h - mb, ml, mb);
    S(iwL - mr, ihL - mb, mr, mb, x + w - mr, y + h - mb, mr, mb);
    S(ml, 0, cw, mt, x + ml, y, w - ml - mr, mt);
    S(ml, ihL - mb, cw, mb, x + ml, y + h - mb, w - ml - mr, mb);
    S(0, mt, ml, ch, x, y + mt, ml, h - mt - mb);
    S(iwL - mr, mt, mr, ch, x + w - mr, y + mt, mr, h - mt - mb);
    S(ml, mt, cw, ch, x + ml, y + mt, w - ml - mr, h - mt - mb);
    c.imageSmoothingQuality = pq; c.imageSmoothingEnabled = sm;
  }
  drawItem(stack, x, y, opts = {}) {
    if (!stack) return;
    const r = this.game.renderer, c = this.ctx;
    const id = stack.id, def = ITEMS[id];
    c.imageSmoothingEnabled = iconSmooth(id);
    c.imageSmoothingQuality = 'high';
    // an item this game doesn't have (on a server; or an id not in ITEMS at all - telemetry 11-02/03, tooltips and the
    // held item's name threw on one, every frame): the missing texture
    if (stack.unk || !def) {
      c.fillStyle = '#000'; c.fillRect(x, y, 16, 16); c.fillStyle = '#F800F8'; c.fillRect(x, y, 8, 8); c.fillRect(x + 8, y + 8, 8, 8);
    } else if (stackTinted(stack) && r.stackIcon(id, stack)) c.drawImage(r.stackIcon(id, stack), x, y, 16, 16);
    else if (typeof itemStateTex === 'function' && itemStateTex(stack, this.game.player)) c.drawImage(r.tileIcon(itemStateTex(stack, this.game.player)), x, y, 16, 16);
    else c.drawImage(this.itemIcon(id), x, y, 16, 16);
    c.imageSmoothingEnabled = false; c.imageSmoothingQuality = 'low';
    if (def && (stack.g || (stack.g !== false && ((stack.e && stack.e.length) || def.glint)))) this.drawGlint(stack, x, y);
    if (def && def.durability && stack.dmg > 0) {
      const f = 1 - stack.dmg / def.durability;
      c.fillStyle = '#000'; c.fillRect(x + 2, y + 13, 13, 2);
      c.fillStyle = `hsl(${Math.round(f * 120)},100%,50%)`; c.fillRect(x + 2, y + 13, Math.round(13 * f), 1);
    }
    if (stack.count > 1 || opts.showCount) {
      const t = String(stack.count);
      Font.draw(c, t, x + 17 - Font.width(t), y + 9, '#FFFFFF');
    }
    // 管理员用品变体：光源方块显示亮度等级（原版每级有独立图标），测试方块用角标区分 4 种模式
    if (def && stack.meta !== undefined) {
      if (def.key === 'light') {
        const t = String(Math.max(0, Math.min(15, stack.meta | 0)));
        Font.draw(c, t, x + 1, y + 9, '#FFFFFF');
      } else if (def.key === 'test_block') {
        const col = ['#55FF55', '#FF5555', '#FFFF55', '#55FFFF'][stack.meta & 3];
        c.fillStyle = '#000000'; c.fillRect(x + 11, y + 0, 5, 5);
        c.fillStyle = col || '#FFFFFF'; c.fillRect(x + 12, y + 1, 3, 3);
      }
    }
  }
  // an item's icon as a small canvas of its own (copied once from the icon atlas, most recently used kept).
  // Drawn straight from the atlas (2048x3200, filled with putImageData) every slot of every frame, the browser
  // had to upload the whole atlas to the GPU again each time its GPU copy was dropped from the canvas cache -
  // which, once it happened (after a while, often on opening a menu), held the game at 7-8 fps until a reload.
  // Made at the size it is shown (16 GUI px: 48 device px on most phones, never over the atlas's 64), scaled once the
  // way drawItem scaled it each frame, and enough of them kept for every item: 600 of 64x64 churned through the
  // creative tabs - going through them all a second time still made 2838 canvases (4.1 ms a frame), now none
  // (0.20 ms a frame); all 1578 kept at 48 px are 13.9 MB, the 600 at 64 px were 9.4 (11-03)
  itemIcon(id) {
    const r = this.game.renderer, S = r.iconSize, D = Math.min(S, 16 * this.scale);
    if (this.iconsOf !== r.iconAtlas || this.iconD !== D) { this.iconsOf = r.iconAtlas; this.iconD = D; this.icons = new Map(); }
    const cache = this.icons;
    let cv = cache.get(id);
    if (cv) { cache.delete(id); cache.set(id, cv); return cv; }
    cv = document.createElement('canvas'); cv.width = cv.height = D;
    const k = cv.getContext('2d');
    if (D === S) k.drawImage(r.iconAtlas, ...r.iconXY(id), S, S, 0, 0, S, S);
    else { k.imageSmoothingEnabled = iconSmooth(id); k.imageSmoothingQuality = 'high'; k.drawImage(this.iconCopy(id), 0, 0, S, S, 0, 0, D, D); }
    cache.set(id, cv);
    if (cache.size > 2048) cache.delete(cache.keys().next().value);
    return cv;
  }
  // the item's 64 px picture copied out of the atlas into one canvas kept for it, to be scaled from there: the same
  // picture to the bit as before (scaled straight out of the 2048x3200 atlas, 75 flat icons came out a pixel off at
  // their edges and 1032 block icons up to 29/255 apart - the texel picked on the half-pixel steps of 64 -> 48 px, 11-04)
  iconCopy(id) {
    const r = this.game.renderer, S = r.iconSize, cv = this.iconTmp || (this.iconTmp = document.createElement('canvas'));
    if (cv.width !== S || cv.height !== S) cv.width = cv.height = S;
    const k = cv.getContext('2d'); k.clearRect(0, 0, S, S); k.drawImage(r.iconAtlas, ...r.iconXY(id), S, S, 0, 0, S, S);
    return cv;
  }
  // the enchantment glint: the icon's shape tinted purple, pulsing (its shape from the 64 px picture, once per item)
  drawGlint(stack, x, y) {
    const r = this.game.renderer, S = r.iconSize, id = stack.id, cache = this.glints || (this.glints = new Map());
    let cv = cache.get(id);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = cv.height = 16;
      const k = cv.getContext('2d');
      k.drawImage(this.iconCopy(id), 0, 0, S, S, 0, 0, 16, 16);
      k.globalCompositeOperation = 'source-atop'; k.fillStyle = '#A050FF'; k.fillRect(0, 0, 16, 16);
      cache.set(id, cv);
    }
    const c = this.ctx;
    c.globalAlpha = 0.25 + 0.2 * Math.sin(performance.now() / 400 + x * 0.05);
    c.drawImage(cv, x, y); c.globalAlpha = 1;
  }
  tooltip(lines, x, y) {
    const c = this.ctx;
    // 长句先按屏幕宽度折行：以前只把框往左挪，鼠标贴左边时整块提示会跑出屏幕（模组高级页的说明就那样）
    const maxW = Math.max(48, this.w - 12);
    const out = [];
    for (const l of lines) {
      let str = String(l.text == null ? '' : l.text);
      if (!str) { out.push({ text: '', color: l.color }); continue; }
      while (str.length) {
        let n = str.length;
        while (n > 1 && Font.width(str.slice(0, n)) > maxW - 8) n--;
        out.push({ text: str.slice(0, n), color: l.color });
        str = str.slice(n);
      }
    }
    lines = out;
    let w = 0; for (const l of lines) w = Math.max(w, Font.width(l.text));
    const h = lines.length * 10 + (lines.length > 1 ? 2 : 0) - 2;
    let tx = x + 12, ty = y - 12;
    if (tx + w + 4 > this.w) tx = x - w - 16;
    tx = clamp(tx, 2, Math.max(2, this.w - w - 4));
    if (ty + h + 6 > this.h) ty = this.h - h - 6;
    ty = Math.max(2, ty);
    if (this.themeImg('tooltip_bg')) {
      const pad = this.cozy() ? 10 : 8;
      this.nine('tooltip_bg', tx - pad, ty - pad, w + pad * 2 + 8, h + pad * 2 + 6, pad);
      let oy = ty;
      lines.forEach((l, i) => { Font.draw(c, l.text, tx, oy, l.color || '#FFFFFF'); oy += i === 0 ? 12 : 10; });
      return;
    }
    c.fillStyle = 'rgba(16,0,16,0.94)';
    c.fillRect(tx - 3, ty - 4, w + 6, h + 8); c.fillRect(tx - 4, ty - 3, w + 8, h + 6);
    c.fillStyle = 'rgba(80,0,255,0.32)'; c.fillRect(tx - 3, ty - 3, w + 6, 1); c.fillRect(tx - 3, ty + h + 2, w + 6, 1);
    c.fillRect(tx - 3, ty - 3, 1, h + 6); c.fillRect(tx + w + 2, ty - 3, 1, h + 6);
    let yy = ty;
    lines.forEach((l, i) => { Font.draw(c, l.text, tx, yy, l.color || '#FFFFFF'); yy += i === 0 ? 12 : 10; });
  }
  // a slot's tooltip: an id not in ITEMS (telemetry 11-02/03: 'rarity' of undefined) only gets these - the itemLines
  // wrappers of other files read ITEMS[id] too
  tipLines(stack) { return ITEMS[stack.id] || stack.unk ? this.itemLines(stack) : this.unknownLines(stack); }
  unknownLines(stack) { return [{ text: '未知物品', color: '#FFFFFF' }, { text: '#' + stack.id, color: '#555555' }]; }
  itemLines(stack) {
    if (stack.unk) return netItemLines(stack, [{ text: '未知物品', color: '#FFFFFF' }, { text: 'minecraft:' + stack.unk, color: '#555555' }]);
    const d = ITEMS[stack.id];
    if (!d) return this.unknownLines(stack);
    const R = ['common', 'uncommon', 'rare', 'epic'], ri = Math.max(0, R.indexOf(d.rarity || 'common')), rr = stack.e && stack.e.length ? (ri < 2 ? 2 : 3) : ri;
    const lines = [{ text: d.cn, color: ['#FFFFFF', '#FFFF55', '#55FFFF', '#FF55FF'][rr] }];
    if (stack.trim && typeof TRIM_CN !== 'undefined') {
      // vanilla: the armour trim under the name, in the material's colour
      const col = TRIM_COLOR[stack.trim.material] || '#AAAAAA';
      lines.push({ text: '已有升级：', color: '#AAAAAA' }, { text: ' ' + (TRIM_PATTERN_CN[stack.trim.pattern] || stack.trim.pattern) + '盔甲纹饰', color: col }, { text: ' ' + (TRIM_CN[stack.trim.material] || stack.trim.material), color: col });
    }
    if (d.food) {
      const fmt = (n) => Number(Number(n).toFixed(1)) + '';
      if (!this.appleSkinOn()) {
        lines.push({ text: `食物: +${d.food[0]} 饥饿值`, color: '#AAAAAA' });
      } else {
        const pct = d.food[0] > 0 ? Math.round(d.food[1] / d.food[0] * 100) : 0;
        lines.push({ text: `饥饿值：+${d.food[0]}`, color: '#AAAAAA' });
        lines.push({ text: `饱和度：+${fmt(d.food[1])}${d.food[0] > 0 ? `（${pct}%）` : ''}`, color: '#FFD24A' });
        const fx = (typeof FOOD_EFFECTS !== 'undefined' && FOOD_EFFECTS[d.key]) || [];
        for (const [e, t, a, ch] of fx) {
          const cn = (typeof EFFECTS !== 'undefined' && EFFECTS[e]) ? EFFECTS[e].cn : e;
          const lv = (typeof romanLevel === 'function' && a > 0) ? romanLevel(a) : '';
          lines.push({ text: `食用效果：${cn}${lv}${ch < 1 ? '（' + Math.round(ch * 100) + '%）' : ''}`, color: '#8F8FCF' });
        }
        const p = this.game.player;
        if (p && p.food >= 20 && this.game.mode !== 'creative' && !(typeof ALWAYS_EDIBLE !== 'undefined' && ALWAYS_EDIBLE.has(d.key))) {
          lines.push({ text: '现在不饿，吃不下', color: '#FF5555' });
        }
      }
    }
    if (d.tool) lines.push({ text: `攻击伤害: ${d.attack}`, color: '#00AA00' });
    else if (d.attack) lines.push({ text: `攻击伤害: ${d.attack}`, color: '#00AA00' });
    if (d.armor && d.armor.points) lines.push({ text: `护甲值: +${d.armor.points}`, color: '#5555FF' });
    if (d.armor && d.armor.tough) lines.push({ text: `盔甲韧性: +${d.armor.tough}`, color: '#5555FF' });
    if (d.durability) lines.push({ text: `耐久度: ${d.durability - (stack.dmg || 0)} / ${d.durability}`, color: '#AAAAAA' });
    if (fuelValue(stack.id)) lines.push({ text: `燃料: ${(fuelValue(stack.id) / 200).toFixed(1)} 个物品`, color: '#777777' });
    if (this.game.settings.advTooltips) lines.push({ text: 'minecraft:' + d.key, color: '#555555' });
    if (stack.name || stack.e || stack.pot || stack.lore) netItemLines(stack, lines); // a server's stack (net.js)
    if (stack.pot && !this.game.net) { const i = lines.findIndex((l, k) => k > 0 && (l.color === '#5555FF' || l.color === '#AAAAAA')); if (i > 0) lines.splice(i, 1); potionLines(stack, lines); }
    return lines;
  }
  // 20261227j：切成 OreUI / CozyUI+ 之后，原来的金色、蓝色重点按钮也跟着换风格（不再退回经典蓝金）
  // kind: 'gold' | 'blue'（glowBlue 按 blue 处理）。OreUI 用中性灰 + 白/浅蓝描边，CozyUI+ 用紫/靛蓝圆角渐变。
  themedAccent(b, kind, hover) {
    const c = this.ctx, st = this.theme(), blue = kind === 'blue';
    if (st === 'ore') {
      const r = Math.min(4, Math.min(b.w, b.h) / 2);
      const path = () => { c.beginPath(); if (c.roundRect) c.roundRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4, r); else c.rect(b.x + 2, b.y + 2, b.w - 4, b.h - 4); };
      c.save();
      path();
      c.fillStyle = blue ? (hover ? 'rgba(126,176,255,0.46)' : 'rgba(104,150,240,0.36)') : (hover ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.16)');
      c.fill();
      c.strokeStyle = blue ? (hover ? 'rgba(226,240,255,0.95)' : 'rgba(196,222,255,0.82)') : (hover ? 'rgba(255,255,255,0.96)' : 'rgba(242,242,242,0.72)');
      c.lineWidth = hover ? 1.5 : 1; c.stroke();
      const t = performance.now() / 1000, ph = ((t + (b.x + b.y) * 0.003) % 3.4) / 0.8;
      if (ph < 1) {
        path(); c.clip();
        const x = b.x - 20 + (b.w + 40) * ph, g = c.createLinearGradient(x - 14, 0, x + 14, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.26)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.moveTo(x - 10, b.y + b.h); c.lineTo(x + 2, b.y); c.lineTo(x + 16, b.y); c.lineTo(x + 4, b.y + b.h); c.fill();
      }
      c.restore();
      return;
    }
    if (st !== 'cozy') return;
    const r = Math.min(8, Math.min(b.h, b.w) / 2);
    const P = blue
      ? { top: hover ? 'rgba(136,176,255,0.97)' : 'rgba(112,154,246,0.97)', bot: hover ? 'rgba(74,112,224,0.97)' : 'rgba(62,96,204,0.97)', light: 'rgba(226,240,255,0.60)', dark: 'rgba(30,52,140,0.52)', edge: hover ? 'rgba(214,232,255,0.96)' : 'rgba(176,204,250,0.86)' }
      : { top: hover ? 'rgba(148,146,240,0.97)' : 'rgba(128,126,228,0.97)', bot: hover ? 'rgba(96,94,208,0.97)' : 'rgba(78,76,188,0.97)', light: 'rgba(240,240,255,0.60)', dark: 'rgba(44,42,120,0.52)', edge: hover ? 'rgba(238,238,255,0.96)' : 'rgba(208,208,250,0.86)' };
    c.save();
    c.beginPath();
    if (c.roundRect) c.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, r); else c.rect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    c.clip();
    const g = c.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, P.top); g.addColorStop(1, P.bot);
    c.fillStyle = g; c.fillRect(b.x, b.y, b.w, b.h);
    c.fillStyle = P.light; c.fillRect(b.x + 3, b.y + 1, b.w - 6, 1.5);
    c.fillStyle = P.dark; c.fillRect(b.x + 2, b.y + b.h - 3, b.w - 4, 2.5);
    const t = performance.now() / 1000, ph = ((t + (b.x + b.y) * 0.002) % 2.6) / 0.9;
    if (ph < 1) {
      const x = b.x - 30 + (b.w + 60) * ph, sg = c.createLinearGradient(x - 16, 0, x + 16, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(0.5, 'rgba(255,255,255,0.30)'); sg.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = sg; c.beginPath(); c.moveTo(x - 12, b.y + b.h); c.lineTo(x + 2, b.y); c.lineTo(x + 20, b.y); c.lineTo(x + 6, b.y + b.h); c.fill();
    }
    c.restore();
    c.save();
    c.strokeStyle = P.edge; c.lineWidth = 1;
    c.beginPath();
    if (c.roundRect) c.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, r); else c.rect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    c.stroke(); c.restore();
  }
  button(b) {
    const hover = this.hit(b) && b.enabled !== false;
    const c = this.ctx, st = this.theme();
    const k = b.goldFrom ? Math.min(1, (performance.now() - b.goldFrom) / 700) : 1;
    const acc = b.enabled !== false ? (b.glowBlue ? 'blue' : b.gold ? 'gold' : b.blue ? 'blue' : null) : null;
    const label = () => typeof b.label === 'function' ? b.label() : b.label;
    const drawIcon = () => {
      const im = this.img[b.icon];
      if (!im) return;
      if (st === 'classic') {
        c.drawImage(im, Math.floor(b.x + (b.w - im.width) / 2), Math.floor(b.y + (b.h - im.height) / 2));
      } else {
        const side = b.h - 4, pq = c.imageSmoothingQuality;
        c.imageSmoothingQuality = 'high';
        c.drawImage(im, 0, 0, im.width, im.height, Math.floor(b.x + (b.w - side) / 2), Math.floor(b.y + (b.h - side) / 2), side, side);
        c.imageSmoothingQuality = pq;
      }
    };
    const drawLabel = (col) => {
      const ty = b.y + (b.h - 8) / 2;
      // 长按钮文字不要被按钮边缘硬切掉：按按钮宽度收成省略号（手机窄屏、模组/设置长名字）
      const fit = (t) => (typeof fitText === 'function' ? fitText(t, Math.max(8, b.w - (b.w < 32 ? 2 : 8))) : t);
      if (k < 1 && b.fromLabel) {
        c.save(); c.globalAlpha = k < 0.5 ? 1 - 2 * k : 2 * k - 1;
        Font.center(c, fit(k < 0.5 ? b.fromLabel : label()), b.x + b.w / 2, ty, col);
        c.restore(); return;
      }
      Font.center(c, fit(label()), b.x + b.w / 2, ty, col);
    };
    if (st === 'ore') {
      this.nine(b.enabled === false ? 'button_dis' : hover ? 'button_hl' : 'button', b.x, b.y, b.w, b.h, 4);
      if (acc) this.themedAccent(b, acc, hover);
      else if (b.tint && b.enabled !== false) { c.fillStyle = b.tint; c.fillRect(b.x + 2, b.y + 2, b.w - 4, b.h - 4); }
      if (b.icon) { drawIcon(); return; }
      drawLabel(b.enabled === false ? '#A0A0A0' : b.color || '#FFFFFF');
      return;
    }
    if (st === 'cozy') {
      if (!acc && hover && b.enabled !== false && this.cozyHighlightButton(b)) {
        if (b.icon) { drawIcon(); return; }
        drawLabel(b.color || '#FFFFFF');
        return;
      }
      this.nine(b.enabled === false ? 'button_dis' : 'button', b.x, b.y, b.w, b.h, 8);
      if (acc) { c.save(); c.globalAlpha = k; this.themedAccent(b, acc, hover); c.restore(); }
      else if (!hover && b.tint && b.enabled !== false) { c.fillStyle = b.tint; c.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); }
      if (b.icon) { drawIcon(); return; }
      if (!acc && hover && b.enabled !== false) this.cozyHoverGlow(b);
      drawLabel(b.enabled === false ? '#A0A0A0' : b.color || '#FFFFFF');
      return;
    }
    // 原版 Java 像素按钮
    this.nine(b.enabled === false ? 'button_dis' : hover ? 'button_hl' : 'button', b.x, b.y, b.w, b.h, 3);
    if ((b.gold || b.glowBlue) && b.enabled !== false) { c.save(); c.globalAlpha = k; this.goldShine(b, hover); c.restore(); }
    if (b.blue && b.enabled !== false) { c.fillStyle = hover ? 'rgba(80,140,255,0.6)' : 'rgba(40,90,220,0.55)'; c.fillRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); }
    if (b.icon) { if (st === 'classic') { const im = this.img[b.icon]; if (im) c.drawImage(im, Math.floor(b.x + (b.w - im.width) / 2), Math.floor(b.y + (b.h - im.height) / 2)); } else drawIcon(); return; }
    drawLabel(b.enabled === false ? '#A0A0A0' : b.color || '#FFFFFF');
  }
  // CozyUI+ 帧动画贴图：竖排精灵表裁一帧再做九宫格拉伸
  cozyAnimFrame(name) {
    const A = window.COZYUI_ANIM && window.COZYUI_ANIM[name];
    if (!A || !A.frames || !A.frames.length) return 0;
    return A.frames[Math.floor(performance.now() / (A.frametime || 50)) % A.frames.length];
  }
  nineFrame(name, frame, A, x, y, w, h) {
    const im = this.img[name];
    if (!im || !A) return false;
    const c = this.ctx, k = A.fw / A.lw, iwL = A.lw, ihL = A.lh;
    let ml = Math.min(A.border.l, iwL / 2), mr = Math.min(A.border.r, iwL / 2);
    let mt = Math.min(A.border.t, ihL / 2), mb = Math.min(A.border.b, ihL / 2);
    if (ml + mr > w) { const q = w / (ml + mr || 1); ml *= q; mr *= q; }
    if (mt + mb > h) { const q = h / (mt + mb || 1); mt *= q; mb *= q; }
    const sy = frame * A.fh;
    const S = (sx, sy2, sw, sh, dx, dy, dw, dh) => {
      if (sw > 0.01 && sh > 0.01 && dw > 0.01 && dh > 0.01) c.drawImage(im, sx * k, sy + sy2 * k, sw * k, sh * k, dx, dy, dw, dh);
    };
    const pq = c.imageSmoothingQuality, sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    const cw = iwL - ml - mr, ch = ihL - mt - mb;
    S(0, 0, ml, mt, x, y, ml, mt);
    S(iwL - mr, 0, mr, mt, x + w - mr, y, mr, mt);
    S(0, ihL - mb, ml, mb, x, y + h - mb, ml, mb);
    S(iwL - mr, ihL - mb, mr, mb, x + w - mr, y + h - mb, mr, mb);
    S(ml, 0, cw, mt, x + ml, y, w - ml - mr, mt);
    S(ml, ihL - mb, cw, mb, x + ml, y + h - mb, w - ml - mr, mb);
    S(0, mt, ml, ch, x, y + mt, ml, h - mt - mb);
    S(iwL - mr, mt, mr, ch, x + w - mr, y + mt, mr, h - mt - mb);
    S(ml, mt, cw, ch, x + ml, y + mt, w - ml - mr, h - mt - mb);
    c.imageSmoothingQuality = pq; c.imageSmoothingEnabled = sm;
    return true;
  }
  cozyHighlightButton(b) {
    const A = window.COZYUI_ANIM && window.COZYUI_ANIM.button_hl_anim;
    if (!A || !this.img.button_hl_anim || b.w < 70) return false;
    return this.nineFrame('button_hl_anim', this.cozyAnimFrame('button_hl_anim'), A, b.x, b.y, b.w, b.h);
  }
  // CozyUI+ 悬停：按钮填上柔和蓝色渐变和亮顶边，再扫过一道斜向白光
  cozyHoverGlow(b) {
    const c = this.ctx, r = Math.min(8, Math.min(b.h, b.w) / 2);
    c.save();
    c.beginPath();
    if (c.roundRect) c.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, r); else c.rect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    c.clip();
    const g = c.createLinearGradient(0, b.y, 0, b.y + b.h);
    g.addColorStop(0, 'rgba(122,186,255,0.46)');
    g.addColorStop(0.5, 'rgba(74,140,246,0.40)');
    g.addColorStop(1, 'rgba(38,96,214,0.46)');
    c.fillStyle = g; c.fillRect(b.x, b.y, b.w, b.h);
    c.fillStyle = 'rgba(226,242,255,0.42)'; c.fillRect(b.x + 1, b.y + 1, b.w - 2, 1);
    c.restore();
    c.save();
    c.strokeStyle = 'rgba(180,220,255,0.85)'; c.lineWidth = 1;
    c.beginPath();
    if (c.roundRect) c.roundRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, r); else c.rect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    c.stroke(); c.restore();
    this.cozyGlint(b);
  }
  cozyGlint(b) {
    const c = this.ctx, t = performance.now() / 1000, ph = ((t + (b.x + b.y) * 0.002) % 2.2) / 0.9;
    if (ph >= 1) return;
    c.save();
    const r = Math.min(8, b.h / 2);
    c.beginPath();
    if (c.roundRect) c.roundRect(b.x + 1, b.y + 1, b.w - 2, b.h - 2, r); else c.rect(b.x + 1, b.y + 1, b.w - 2, b.h - 2);
    c.clip();
    const x = b.x - 30 + (b.w + 60) * ph, g = c.createLinearGradient(x - 16, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.30)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.beginPath(); c.moveTo(x - 12, b.y + b.h); c.lineTo(x + 2, b.y); c.lineTo(x + 20, b.y); c.lineTo(x + 6, b.y + b.h); c.fill();
    c.restore();
  }
  // the few buttons that matter most (log in, unlock, skins, invite): gold, with a glint sweeping across every few
  // seconds like an enchantment's (UX_IDEAS.md 界面风格). glowBlue: the same in bright blue (触控设置, the user 2026-11-03)
  goldShine(b, hover) {
    const c = this.ctx, t = performance.now() / 1000, P = b.glowBlue ? SHINE_BLUE : SHINE_GOLD, h = hover ? 1 : 0;
    c.save();
    c.beginPath(); c.rect(b.x + 1, b.y + 1, b.w - 2, b.h - 2); c.clip();
    const gr = c.createLinearGradient(0, b.y, 0, b.y + b.h);
    gr.addColorStop(0, P.top[h]); gr.addColorStop(1, P.bottom[h]);
    c.fillStyle = gr; c.fillRect(b.x, b.y, b.w, b.h);
    c.fillStyle = P.light; c.fillRect(b.x + 1, b.y + 1, b.w - 2, 1);
    c.fillStyle = P.dark; c.fillRect(b.x + 1, b.y + b.h - 2, b.w - 2, 1);
    // the glint: a slanted band crossing in 0.7 s, every 3 s (buttons a little apart in time)
    const ph = ((t + (b.x + b.y) * 0.003) % 3) / 0.7;
    if (ph < 1) {
      const x = b.x - 20 + (b.w + 40) * ph, g = c.createLinearGradient(x - 14, 0, x + 14, 0);
      g.addColorStop(0, P.glint + '0)'); g.addColorStop(0.5, P.glint + '0.55)'); g.addColorStop(1, P.glint + '0)');
      c.fillStyle = g; c.beginPath(); c.moveTo(x - 10, b.y + b.h); c.lineTo(x + 2, b.y); c.lineTo(x + 18, b.y); c.lineTo(x + 6, b.y + b.h); c.fill();
    }
    c.restore();
    c.strokeStyle = P.edge[h]; c.lineWidth = 1; c.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
  }
  slider(s) {
    const hover = this.hit(s);
    const hx = s.x + Math.round(Math.max(0, Math.min(1, s.value)) * (s.w - 8));
    if (this.cozy() && window.COZYUI_ANIM && this.img.slider_hl) {
      this.nine(hover ? 'slider_hl' : 'slider', s.x, s.y, s.w, s.h, 8);
      const A = window.COZYUI_ANIM.slider_handle_hl_anim;
      if (hover && A && this.img.slider_handle_hl_anim) this.nineFrame('slider_handle_hl_anim', this.cozyAnimFrame('slider_handle_hl_anim'), A, hx, s.y, 8, s.h);
      else this.nine('slider_handle', hx, s.y, 8, s.h, 2);
    } else {
      this.nine('slider', s.x, s.y, s.w, s.h, 2);
      this.nine(hover ? 'slider_handle_hl' : 'slider_handle', hx, s.y, 8, s.h, 2);
    }
    Font.center(this.ctx, s.label(), s.x + s.w / 2, s.y + (s.h - 8) / 2, '#FFFFFF');
  }
  // vanilla 1.20.5+ menu backgrounds: the world blurred behind a translucent tile; inworld_* variants while playing
  tile(name, x, y, w, h) { this.tiled(this.img[name], name, x, y, w, h); }
  // a texture repeated over a rectangle (from its top left), filled with a pattern once into a canvas of that size
  // and copied from then on. Pattern fills straight on the screen, frame after frame each time a menu opened, left
  // the browser's GPU side slower for good after some 40 openings (the whole game at 70 fps instead of 180 until
  // a reload, measured 2026-10-29); copying a finished canvas does not
  tiled(img, key, x, y, w, h) {
    if (w <= 0 || h <= 0 || !img) return;
    const s = this.scale, W = Math.ceil(w * s), H = Math.ceil(h * s), k = key + '|' + W + 'x' + H + '|' + s;
    const cache = this.tileCache || (this.tileCache = new Map());
    // A 1080×2340 phone with DPR 2 and a full-screen loading background asks for a 2160×4680 offscreen canvas.
    // Some mobile GPUs cannot allocate that (the tile then throws and the loading screen keeps only its blurred
    // panorama). For big areas use a repeating pattern on the main canvas instead of the giant intermediate.
    if (W > 4096 || H > 4096 || W * H > 6000000) {
      try {
        const patterns = this.tilePatterns || (this.tilePatterns = new Map());
        let pat = patterns.get(key);
        if (!pat) { pat = this.ctx.createPattern(img, 'repeat'); patterns.set(key, pat); }
        if (pat) { const sm = this.ctx.imageSmoothingEnabled; this.ctx.imageSmoothingEnabled = false; this.ctx.fillStyle = pat; this.ctx.fillRect(x, y, w, h); this.ctx.imageSmoothingEnabled = sm; return; }
      } catch (e) { }
    }
    let cv = cache.get(k);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x2 = cv.getContext('2d'); x2.imageSmoothingEnabled = false; x2.scale(s, s);
      x2.fillStyle = x2.createPattern(img, 'repeat'); x2.fillRect(0, 0, w, h);
      cache.set(k, cv);
      if (cache.size > 32) cache.delete(cache.keys().next().value);
    }
    const c = this.ctx, sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = false; c.drawImage(cv, 0, 0, W, H, x, y, W / s, H / s); c.imageSmoothingEnabled = sm;
  }
  sepName(kind) { return (this.game.state === 'play' ? 'inworld_' : '') + kind + '_sep'; }
  menuBackground() { this.wantBlur = true; this.tile(this.game.state === 'play' ? 'options_bg' : 'menu_bg', 0, 0, this.w, this.h); }
  listBackground(top, bottom) {
    this.tile(this.game.state === 'play' ? 'inworld_list_bg' : 'menu_list_bg', 0, top, this.w, bottom - top);
    this.tile(this.sepName('header'), 0, top - 2, this.w, 2);
    this.tile(this.sepName('footer'), 0, bottom, this.w, 2);
  }
  hit(r, mx = this.mouse.x, my = this.mouse.y) { return mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h; }
  dim(a = 0.55) {
    if (this._fit) {
      const f = this._fit, c = this.ctx;
      c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      c.fillStyle = `rgba(16,16,16,${a})`; c.fillRect(0, 0, this.w, this.h);
      c.setTransform(this.scale * f.k, 0, 0, this.scale * f.k, this.scale * f.ox * (1 - f.k), this.scale * f.oy * (1 - f.k));
      return;
    }
    this.ctx.fillStyle = `rgba(16,16,16,${a})`; this.ctx.fillRect(0, 0, this.w, this.h);
  }
  // 超出手机屏幕的容器界面（村民交易、信标等原版大窗口）按比例整体缩到屏幕内，点击坐标也跟着换算
  screenPoint(scr, mx, my) {
    const k = scr && scr.fitK;
    if (k && k < 1) return [scr.x + (mx - scr.x) / k, scr.y + (my - scr.y) / k];
    return [mx, my];
  }
  showInput(x, y, w, h, value, onEnter, opts = {}) {
    const el = this.input, s = this.scale / this.dpr;
    const wasShown = el.style.display === 'block', nv = value == null ? '' : String(value);
    // 同一输入框因键盘弹出/窗口缩放重新布局时：值没变就别清空重填（会丢光标、也会打断中文输入法候选）
    const same = wasShown && el.value === nv;
    const pS = el.selectionStart, pE = el.selectionEnd, hadFocus = document.activeElement === el;
    this.inputBox = { x, y, w, h, t0: this.inputBox && same ? this.inputBox.t0 : performance.now() };
    this.inputSticky = !!opts.sticky; // 聊天/指令/告示牌/书等“正文型”输入：点画布其它地方只收键盘，不隐藏文字
    el.style.display = 'block';
    el.style.left = (x * s) + 'px'; el.style.top = (y * s) + 'px'; el.style.width = (w * s) + 'px'; el.style.height = (h * s) + 'px';
    // (the field's own text is invisible - drawInputText draws it. On a touch screen at least 16px: iPhones zoom the
    // whole page in on a field with smaller text when it is focused)
    el.style.fontSize = Math.max(navigator.maxTouchPoints > 0 ? 16 : 12, (h - 6) * s) + 'px';
    if (!same) el.value = nv;
    el.maxLength = opts.max || 100; el.enterKeyHint = opts.enter || 'done';
    if (opts.numeric) el.setAttribute('inputmode', 'numeric'); else el.removeAttribute('inputmode');
    // (Esc in a field: marked as held, as main.js does for the window's keys - the field keeps its keys to itself - so a
    // screen it closes takes the mouse lock back only when the key comes up. Taken while it was down, the browser read
    // the same Esc as leaving the lock and opened the pause menu: chat open + Esc did that, feedback 2026-11-01 14:13)
    el.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') onEnter(el.value); if (e.key === 'Escape') { if (!e.repeat) this.game.escHeld = performance.now(); if (opts.onEsc) opts.onEsc(); } };
    el.oninput = () => { if (opts.onInput) opts.onInput(el.value); };
    // 手机 / 平板：普通界面（选世界、创建世界、联机列表）仍不自动弹键盘，只有真的点输入框才聚焦。
    // 但聊天/指令等明确要求 autofocus 的编辑框必须在用户打开它的同一次点击/按键里同步 focus：
    // iOS 只在手势调用栈里允许弹键盘，setTimeout 里的 focus 会被拒绝，表现就是“非得再点一下输入栏才能打字”。
    const touch = navigator.maxTouchPoints > 0;
    if (opts.autofocus) {
      if (document.activeElement !== el) { try { el.focus(); } catch (e) { } }
      if (opts.select) { try { el.select(); } catch (e) { } }
      else if (same && hadFocus) { try { el.setSelectionRange(pS, pE); } catch (e) { } }
      // 某些 WebView 要等一帧才把焦点落上；仅在同一个框还显示且用户没有主动收键盘时补一次
      setTimeout(() => { if (this.input === el && el.style.display !== 'none' && document.activeElement !== el && !el._blurredByUser) { try { el.focus(); if (opts.select) el.select(); } catch (e) { } } }, 0);
    } else if (!same && document.activeElement !== el && !touch) {
      setTimeout(() => { if (this.input === el && el.style.display !== 'none' && document.activeElement !== el && !el._blurredByUser) { el.focus(); if (opts.select) el.select(); } }, 0);
    } else if (same && document.activeElement === el) {
      try { el.setSelectionRange(pS, pE); } catch (e) { }
    }
  }
  hideInput() {
    const el = this.input;
    el.onkeydown = null; el.oninput = null;
    // 先 blur 再 display:none：Android / iOS 在 display:none 后有时不收起输入法，
    // 也会因为后续 layout 再次 focus 而把键盘重新弹出来。
    try { el.blur(); } catch (e) { }
    el.style.display = 'none';
    this.inputBox = null;
    this.inputSticky = false;
  }
  // vanilla-style text field contents: pixel font, scrolled to keep the caret visible, blinking caret
  drawInputText() {
    const b = this.inputBox, el = this.input;
    if (!b || el.style.display === 'none') return;
    const c = this.ctx, v = el.value, caret = el.selectionStart ?? v.length;
    const ty = b.y + Math.floor((b.h - 8) / 2), maxW = b.w - 6;
    let start = 0;
    while (start < caret && Font.width(v.slice(start, caret)) > maxW) start++;
    let end = start;
    while (end < v.length && Font.width(v.slice(start, end + 1)) <= maxW) end++;
    Font.draw(c, v.slice(start, end), b.x + 2, ty, '#E0E0E0');
    const cx = b.x + 2 + Font.width(v.slice(start, caret));
    // inline ghost completion suffix (vanilla CommandSuggestions renders the rest of the selected suggestion in gray)
    const gh = this.screen && this.screen.sugGhost;
    if (gh && caret >= v.length) {
      const room = b.x + b.w - 4 - cx;
      if (room > 0) {
        let gtxt = gh;
        while (gtxt.length && Font.width(gtxt) > room) gtxt = gtxt.slice(0, -1);
        if (gtxt) Font.draw(c, gtxt, cx, ty, '#808080');
      }
    }
    if (Math.floor((performance.now() - b.t0) / 300) % 2 === 0) {
      if (caret >= v.length) Font.draw(c, '_', cx, ty, '#E0E0E0');
      else { c.fillStyle = '#D0D0D0'; c.fillRect(cx, ty - 1, 1, 10); }
    }
  }

  // ---- HUD ---------------------------------------------------------------------------
  drawHUD() {
    const g = this.game, p = g.player, c = this.ctx, W = this.w, H = this.h;
    if (this.hideHud) return;
    // 菜单打开时不再画快捷栏、生命/饥饿和聊天行：底下的 HUD 会从按钮缝里透出来，手机短屏尤其像“文字压按钮”
    if (this.screen && !this.screen.isChat) return;
    drawEffectIcons(this, p);
    if (g.settings.clientHud) this.drawClientHud();
    if (g.settings.clientKeysHud) this.drawKeysHud();
    // crosshair (inverted)
    if (!this.screen && g.perspective === 0 && !g.hideCrosshair) { // (hideCrosshair: a caller hiding it for a frame)
      if (!(this.cozy() && this.img.crosshair)) c.globalCompositeOperation = 'difference';
      this.sprite('crosshair', Math.floor(W / 2 - 7.5), Math.floor(H / 2 - 7.5));
      // vanilla attack indicator: cool-down bar, or the full icon when aiming at a mob with a slow weapon
      const str = g.attackStrength(0), x = Math.floor(W / 2 - 8), y = Math.floor(H / 2 - 7 + 16);
      if (str < 1 && this.img.attack_bg) {
        this.sprite('attack_bg', x, y);
        const w = Math.floor(str * 17), ak = this.hr('attack_progress');
        if (w > 0) c.drawImage(this.img.attack_progress, 0, 0, w * ak, 4 * ak, x, y, w, 4);
      } else if (g.targetEntity && 20 / g.attackSpeed() > 5 && this.img.attack_full) this.sprite('attack_full', x, y);
      c.globalCompositeOperation = 'source-over';
    }
    const hx = Math.floor(W / 2 - 91), hy = H - 22;
    if (g.mode === 'spectator') return;
    this.sprite('hotbar', hx, hy);
    this.sprite('hotbar_sel', hx - 1 + p.inv.sel * 20, hy - 1);
    for (let i = 0; i < 9; i++) this.drawItem(p.inv.slots[i], hx + 3 + i * 20, hy + 3);
    if (p.inv.slots[40]) { this.sprite('hotbar_offhand_left', hx - 29, hy - 1); this.drawItem(p.inv.slots[40], hx - 26, hy + 3); }
    if (!p.creative) {
      // xp bar
      const xb = H - 29, jm = p.vehicle && (p.vehicle.jumpStr || p.vehicle.dashCd !== undefined) ? p.vehicle : null;
      const lvl = g.xpLevel(), need = g.xpNeeded(lvl), prog = (p.xp - g.xpTotalFor(lvl)) / need;
      if (jm && this.img.jump_bar_bg) {
        // riding a horse: the jump bar (a camel's dash cooldown greys it out)
        this.sprite('jump_bar_bg', hx, xb);
        if (jm.dashCd > 0) this.sprite('jump_bar_cooldown', hx, xb);
        else { const jw = Math.floor(182 * clamp(jm.jumpCharge || 0, 0, 1)), jk = this.hr('jump_bar_progress'); if (jw > 0) c.drawImage(this.img.jump_bar_progress, 0, 0, jw * jk, 5 * jk, hx, xb, jw, 5); }
      } else if (!(window.OpusLocator && OpusLocator.isActive && OpusLocator.isActive(g))) {
        // 原版：有路标时定位栏占据经验条这个位置（经验等级数字仍显示）
        this.sprite('xp_bg', hx, xb);
        const pw = Math.floor(182 * clamp(prog, 0, 1)), xk = this.hr('xp_fg');
        if (pw > 0) c.drawImage(this.img.xp_fg, 0, 0, pw * xk, 5 * xk, hx, xb, pw, 5);
      }
      if (lvl > 0) { const t = String(lvl), tx = Math.floor(W / 2 - Font.width(t) / 2); for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) Font.drawRaw(c, t, tx + ox, xb - 6 + oy, '#000000'); Font.drawRaw(c, t, tx, xb - 6, '#80FF20'); }
      // hearts
      const hy2 = H - 39;
      // vanilla: on damage the containers blink for 20 ticks and the lost health shows as white hearts
      const hp = Math.ceil(p.health), now = performance.now();
      if (this.lastHealth === undefined) { this.lastHealth = hp; this.displayHealth = hp; }
      if (hp < this.lastHealth && p.invuln > 0) { this.lastHealthT = now; this.blinkUntil = g.tickCount + 20; }
      else if (hp > this.lastHealth && p.invuln > 0) { this.lastHealthT = now; this.blinkUntil = g.tickCount + 10; }
      if (now - (this.lastHealthT || 0) > 1000) this.displayHealth = hp;
      this.lastHealth = hp;
      const blink = this.blinkUntil > g.tickCount && ((this.blinkUntil - g.tickCount) / 3 | 0) % 2 === 1;
      // vanilla: health boost and absorption add hearts in rows of 10 (rows squeeze together when there are many),
      // poison / wither / freezing change the hearts, absorption ones are golden, regeneration ripples along them
      const maxHp = Math.max(p.maxHealth || 20, hp), abs = Math.ceil(p.absorption || 0);
      const nMax = Math.ceil(maxHp / 2), nAbs = Math.ceil(abs / 2), rows = Math.ceil((maxHp + abs) / 20), rowH = Math.max(10 - (rows - 2), 3);
      const hc = g.hardcore, H_ = hc ? 'hardcore_' : '';
      const kind = p.hasEffect && p.hasEffect('poison') ? 'poisoned_' : p.hasEffect && p.hasEffect('wither') ? 'withered_' : (p.frozenT || 0) >= 140 ? 'frozen_' : '';
      const low = p.health + abs <= 4;
      const regen = p.hasEffect && p.hasEffect('regeneration') ? g.tickCount % Math.ceil(maxHp + 5) : -1;
      let absLeft = abs;
      for (let i = nMax + nAbs - 1; i >= 0; i--) {
        const x = hx + (i % 10) * 8;
        let y = hy2 - Math.floor(i / 10) * rowH;
        if (low) y += Math.round(Math.sin(g.tickCount * 1.7 + i * 3.1) * 1);
        if (i === regen) y -= 2;
        this.sprite(hc ? (blink ? 'heart_container_hc_blink' : 'heart_container_hc') : (blink ? 'heart_container_blink' : 'heart_container'), x, y);
        if (i >= nMax) {
          // absorption hearts (withered when withering), filled from the last one down
          const half = absLeft === abs && abs % 2 === 1;
          absLeft -= half ? 1 : 2;
          this.sprite('heart_' + (kind === 'withered_' ? 'withered_' : 'absorbing_') + H_ + (half ? 'half' : 'full'), x, y);
          continue;
        }
        if (blink && i * 2 < this.displayHealth) {
          const f = this.displayHealth - i * 2 >= 2 ? 'full' : 'half';
          this.sprite(kind ? 'heart_' + kind + H_ + f + '_blinking' : (hc ? 'heart_hc_' : 'heart_') + f + '_blink', x, y);
        }
        const hpv = hp - i * 2;
        if (hpv >= 1) {
          const f = hpv >= 2 ? 'full' : 'half';
          this.sprite(kind ? 'heart_' + kind + H_ + f : (hc ? 'heart_hc_' : 'heart_') + f, x, y);
        }
      }
      // armor (above all the heart rows)
      const ap = p.inv.armorPoints(), ay = hy2 - (rows - 1) * rowH - 10;
      if (ap > 0) for (let i = 0; i < 10; i++) {
        const v = ap - i * 2;
        this.sprite(v >= 2 ? 'armor_full' : v >= 1 ? 'armor_half' : 'armor_empty', hx + i * 8, ay);
      }
      // food (riding a living mount: its hearts instead, in rows of 10, and the jump bar over the experience bar)
      const mount = p.vehicle && p.vehicle.maxHealth ? p.vehicle : null;
      if (!mount) this.drawHealthPreview(p, hx, hy2, rowH);
      if (mount) {
        const mh = Math.ceil(mount.maxHealth / 2);
        for (let i = 0; i < Math.min(mh, 30); i++) {
          const x = hx + 182 - 9 - (i % 10) * 8, y = hy2 - Math.floor(i / 10) * 10, v = Math.ceil(mount.health) - i * 2;
          this.sprite('heart_vehicle_container', x, y);
          if (v >= 2) this.sprite('heart_vehicle_full', x, y); else if (v >= 1) this.sprite('heart_vehicle_half', x, y);
        }
      }
      if (!mount) for (let i = 0; i < 10; i++) {
        const x = hx + 182 - 9 - i * 8;
        let y = hy2;
        if (p.saturation <= 0 && g.tickCount % (p.food * 3 + 1) === 0) y += Math.round(Math.random() * 2 - 1);
        const hu = p.hasEffect && p.hasEffect('hunger') ? '_hunger' : '';
        this.sprite('food_empty' + hu, x, y);
        const fv = p.food - i * 2;
        if (fv >= 2) this.sprite('food_full' + hu, x, y); else if (fv >= 1) this.sprite('food_half' + hu, x, y);
      }
      if (!mount) this.drawAppleSkin(p, hx, hy2);
      // air
      if (p.eyeInWater || p.air < 300) {
        const bubbles = Math.ceil((p.air - 2) * 10 / 300), full = Math.ceil(p.air * 10 / 300) - bubbles;
        for (let i = 0; i < 10; i++) {
          const x = hx + 182 - 9 - i * 8;
          if (i < bubbles) this.sprite('air', x, hy2 - 10);
          else if (i < bubbles + full && p.air > 0) this.sprite('air_bursting', x, hy2 - 10);
        }
      }
    }
    // held item name
    if (p.inv.sel !== this.lastSel) { this.lastSel = p.inv.sel; this.itemNameT = performance.now(); }
    const held = p.inv.held, hd = held && ITEMS[held.id];
    const dt = performance.now() - this.itemNameT;
    if (hd && dt < 2500) {
      const a = dt > 2000 ? 1 - (dt - 2000) / 500 : 1;
      c.globalAlpha = a;
      Font.center(c, hd.cn || hd.key, W / 2, H - (p.creative ? 38 : 58), '#FFFFFF');
      c.globalAlpha = 1;
    }
    // action bar message
    if (this.actionBar && performance.now() - this.actionBar.t < 2500) Font.center(c, this.actionBar.text, W / 2, H - (p.creative ? 50 : 70), this.actionBar.color || '#FFFFFF');
    // boss bars (vanilla BossHealthOverlay): the dragon's (pink), the raids' (red, in tenths), one under another
    const bars = [];
    const dr = g.dragon && g.dragon();
    if (dr) bars.push({ name: '末影龙', progress: dr.health / dr.maxHealth, color: 'pink' });
    // 凋灵自己的 Boss 血条（原版紫色）：玩家不在 entities 里，直接遍历在场的凋灵
    if (g.entities) for (const e of g.entities) if (e && e.type === 'wither' && !e.dead && !(e.deathTime > 0) && e.maxHealth > 0) bars.push({ name: (e.T && e.T.cn) || '凋灵', progress: e.health / e.maxHealth, color: 'purple' });
    if (g.raidBars) bars.push(...g.raidBars());
    // Java 服务器 /bossbar 的条：颜色是原版那七种，按名字染色；notched 样式叠上缺口层
    if (g.net && g.net.hud && g.net.hud.b) for (const b of g.net.hud.b) bars.push({ name: b.n || '', progress: b.p, color: b.c || 'pink', style: b.s, net: true });
    const BCOL = { pink: '#FF00FF', blue: '#00A8F5', red: '#FF0000', green: '#00F000', yellow: '#FFFF00', purple: '#B000FF', white: '#FFFFFF' };
    // 手机上顶栏和“玩家”按钮占着上半屏，Boss 条整组下沉，避免压住触屏按钮
    const barTop = 12 + (touchOn(g) && this.touch ? this.touch.topInset() : 0);
    bars.forEach((b, i) => {
      const bx = Math.floor(W / 2 - 91), by = barTop + i * 19, red = b.color === 'red', bg = red ? 'boss_red_bg' : 'boss_bg', fg = red ? 'boss_red_fg' : 'boss_fg';
      Font.fmtDraw(c, b.name, Math.round(W / 2 - Font.fmtWidth(b.name) / 2), by - 9, '#FFFFFF');
      this.sprite(bg, bx, by);
      const notch = b.style === 'notched_10' || b.notch === 10;
      if (notch && this.img.boss_n10_bg) this.sprite('boss_n10_bg', bx, by);
      const pw = Math.ceil(182 * clamp(b.progress, 0, 1)), fk = this.hr(fg);
      if (pw > 0) {
        const tint = BCOL[b.color] && !red && b.color !== 'pink' ? this.satSprite(fg, BCOL[b.color]) : null;
        if (tint) c.drawImage(tint, 0, 0, pw, 5, bx, by, pw, 5);
        else c.drawImage(this.img[fg], 0, 0, pw * fk, 5 * fk, bx, by, pw, 5);
        if (notch && this.img.boss_n10_fg) c.drawImage(this.img.boss_n10_fg, 0, 0, pw, 5, bx, by, pw, 5);
      }
    });
    // 侧边计分板（服务器 /scoreboard objectives setdisplay sidebar）
    if (g.net && g.net.hud && g.net.hud.s) this.drawSidebar(g.net.hud.s);
    this.drawChat();
    this.drawSubtitles();
    this.drawToasts();
    if (this.debug) this.drawDebug();
    if (g.sleepFade > 0) { c.fillStyle = `rgba(10,10,20,${g.sleepFade})`; c.fillRect(0, 0, W, H); }
    // the mouse isn't captured (just joined a world, or capturing again after a screen closed failed): the pause
    // menu, like vanilla when the window loses focus - its "back to game" click captures the mouse. A short grace
    // for a capture still in flight; g.noLockPause (scripted tests, which never get the lock) keeps playing instead
    // closed with Esc, though, the browser refuses the lock (a key press is no "user gesture" for it): a line asking
    // for a click instead of the same menu coming straight back (Mac, players' feedback 2026-10-31). Nor while the Esc
    // that closed a screen is still down (escCapture: the lock is asked for when it comes up, main.js) - held past the
    // grace, the pause menu opened anyway: chat + Esc did that, feedback 2026-11-01 14:13
    const unlocked = document.pointerLockElement !== g.canvas, escWait = g.escCapture && g.escHeld && performance.now() - g.escHeld < 1500;
    if (g.clickToResume && (!unlocked || this.screen || g.state !== 'play')) g.clickToResume = 0;
    if (g.clickToResume && !touchOn(g) && !g.lockFails) {
      const t = '点击画面继续游戏', tw = Font.width(t);
      c.globalAlpha = 0.6; c.fillStyle = '#000'; c.fillRect(Math.floor(W / 2 - tw / 2 - 6), Math.floor(H / 2) + 14, tw + 12, 14); c.globalAlpha = 1;
      Font.center(c, t, W / 2, Math.floor(H / 2) + 17, '#FFFFFF');
    } else if (!this.screen && g.state === 'play' && unlocked && g.settings.pauseOnLostFocus !== false && !g.debugPause && !touchOn(g) && !g.noLockPause && !g.lockFails && !escWait) {
      const now = performance.now();
      if (!this.unlockedAt) this.unlockedAt = now;
      else if (now - this.unlockedAt > 250) { this.unlockedAt = 0; this.open(new PauseScreen(g)); }
    } else this.unlockedAt = 0;
  }
  // 原版侧边计分板：右边缘、半透明底、标题居中、分数红字
  drawSidebar(s) {
    const c = this.ctx, W = this.w, H = this.h;
    const lines = (s.l || []).map(([t, v]) => [String(t), v | 0]);
    let wmax = Font.fmtWidth(s.t || '');
    for (const [t, v] of lines) wmax = Math.max(wmax, Font.fmtWidth(t) + 3 + Font.width(String(v)));
    const w = Math.min(wmax + 4, Math.floor(W / 2)), h = (lines.length + 1) * 9 + 2;
    const x = W - w - 2, y = Math.max(2, Math.floor((H - h) / 2));
    c.fillStyle = 'rgba(0,0,0,0.42)'; c.fillRect(x, y, w, h);
    Font.fmtDraw(c, s.t || '', x + Math.floor((w - Font.fmtWidth(s.t || '')) / 2), y + 1, '#FFFFFF');
    let yy = y + 11;
    for (const [t, v] of lines) {
      Font.fmtDraw(c, Font.fmtFit(t, w - 4), x + 1, yy, '#FFFFFF');
      const vs = String(v);
      Font.draw(c, vs, x + w - 3 - Font.width(vs), yy, '#FF5555');
      yy += 9;
    }
  }

  drawChat() {
    const c = this.ctx, now = performance.now(), open = this.screen && this.screen.isChat;
    const s = (this.game && this.game.settings) || {};
    if (s.chatVisibility === 'hidden') { this.pinned = null; return; }
    const cw = Math.max(80, Math.min(this.w - 4, Math.round(320 * (Number(s.chatWidth) || 1))));
    const op = Math.max(0.1, Math.min(1, Number(s.chatOpacity == null ? 0.5 : s.chatOpacity)));
    const col = (m) => (s.chatColors === false ? '#FFFFFF' : m.color);
    let y = this.h - 48 - (this.touch ? this.touch.chatLift() : 0);
    const pin = this.pinned;
    if (pin && now >= pin.until) { this.pinned = null; this.message(pin.text, pin.color); }
    else if (pin) {
      c.globalAlpha = op; c.fillStyle = '#000'; c.fillRect(2, y - 1, cw, 10); c.globalAlpha = 1;
      if (s.chatColors !== false && String(pin.text).indexOf('\u00a7') >= 0) Font.fmtDraw(c, pin.text, 4, y, pin.color); else Font.draw(c, pin.text, 4, y, s.chatColors === false ? '#FFFFFF' : pin.color);
      y -= 10;
    }
    const nOpen = Math.max(1, Math.min(20, Math.round(Number(s.chatFocusHeight) || 20)));
    const nClosed = Math.max(1, Math.min(10, Math.round(Number(s.chatHeight) || 10)));
    const off = open ? Math.min(this.chatOff || 0, Math.max(0, this.chat.length - 20)) : 0, n = open ? nOpen : nClosed;
    let list = this.chat.slice(Math.max(0, this.chat.length - off - n), this.chat.length - off);
    if (s.chatVisibility === 'commands') list = list.filter((m) => !m.player);
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i], age = now - m.t;
      if (!open && age > 10000) continue;
      const a = open ? 1 : clamp((10000 - age) / 1000, 0, 1);
      c.globalAlpha = a * op; c.fillStyle = '#000'; c.fillRect(2, y - 1, cw, 10); c.globalAlpha = a;
      if (m.parts) { let x = 4; for (const [t, pc] of m.parts) { const tc = s.chatColors === false ? '#FFFFFF' : pc; Font.draw(c, t, x, y, tc); x += Font.width(t); } }
      else if (s.chatColors !== false && String(m.text).indexOf('\u00a7') >= 0) Font.fmtDraw(c, m.text, 4, y, col(m));
      else Font.draw(c, m.text, 4, y, col(m));
      c.globalAlpha = 1;
      y -= 10;
    }
  }
  // subtitles (vanilla SubtitleOverlay): the sounds heard in the last 3 seconds, each where it was last heard - an
  // arrow on the side it comes from when it's off to a side, the text greying as it gets older
  hearSound(ev, pos, vol) {
    const g = this.game;
    if (!g.settings.subtitles || !self.SUBTITLES || !SUBTITLES[ev]) return;
    const L = Sound.listener;
    if (pos && Math.hypot(pos[0] - L.x, pos[1] - L.y, pos[2] - L.z) > Math.max(16, 16 * vol)) return;
    const text = SUBTITLES[ev], s = this.subs.find(e => e.text === text);
    if (s) { s.pos = pos; s.t = performance.now(); } else this.subs.push({ text, pos, t: performance.now() });
  }
  drawSubtitles() {
    const g = this.game, now = performance.now();
    if (!g.settings.subtitles || g.state !== 'play') { this.subs.length = 0; return; }
    this.subs = this.subs.filter(s => now - s.t < 3000);
    if (!this.subs.length) return;
    const c = this.ctx, L = Sound.listener, lw = Font.width('<'), sw = Font.width(' ');
    const k = Math.max(...this.subs.map(s => Font.width(s.text))) + lw * 2 + sw * 2;
    this.subs.forEach((s, i) => {
      const cx = this.w - k / 2 - 2, cy = this.h - 35 - i * 10, f = Math.round(255 - (now - s.t) / 3000 * 180);
      const col = `rgb(${f},${f},${f})`;
      c.fillStyle = 'rgba(0,0,0,0.8)'; c.fillRect(Math.round(cx - k / 2 - 1), cy - 5, k + 2, 10);
      Font.draw(c, s.text, Math.round(cx - Font.width(s.text) / 2), cy - 4, col, false);
      if (!s.pos) return;
      const dx = s.pos[0] - L.x, dz = s.pos[2] - L.z, d = Math.hypot(dx, s.pos[1] - L.y, dz);
      const right = d > 0.5 ? (dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d : 0;
      if (right > 0.5) Font.draw(c, '>', Math.round(cx + k / 2 - lw), cy - 4, col, false);
      else if (right < -0.5) Font.draw(c, '<', Math.round(cx - k / 2), cy - 4, col, false);
    });
  }
  drawToasts() {
    const c = this.ctx, now = performance.now();
    const g = this.game;
    // 提示条排在 Boss 条下面（手机顶栏也占位），否则和“玩家”按钮、Boss 条互相压
    const nb = g.net && g.net.hud && g.net.hud.b ? g.net.hud.b.length : 0;
    const toastTop = this.touch ? this.touch.topInset() + 30 + nb * 19 + 4 : 0;
    if (g.state === 'play' && g.tutorial >= 0 && g.mode === 'survival' && !this.toasts.length && !this.debug) {
      // with touch controls the toast sits below the pause / chat buttons
      const st = TUTORIAL[g.tutorial], x = this.w - 160, ty = toastTop, touch = touchOn(g);
      this.sprite('toast', x, ty);
      this.drawItem({ id: item(st.icon), count: 1 }, x + 8, ty + 8);
      Font.draw(c, st.title, x + 30, ty + 7, '#55FFFF', false);
      Font.draw(c, touch && st.touch || st.text, x + 30, ty + 18, '#FFFFFF', false);
    }
    this.toasts = this.toasts.filter(t => now - t.t < 5500);
    let y = toastTop;
    for (const t of this.toasts) {
      const age = now - t.t;
      if (age > 5000 && !t.out) { t.out = true; Sound.ev('ui.toast.out', null, 1, 1); }
      const slide = age < 400 ? 1 - age / 400 : age > 5000 ? (age - 5000) / 500 : 0;
      const x = this.w - 160 + Math.round(slide * 160);
      this.sprite('toast', x, y);
      if (t.icon) this.drawItem({ id: t.icon, count: 1 }, x + 8, y + 8);
      Font.draw(c, t.title, x + 30, y + 7, '#FFFF00', false);
      Font.draw(c, t.sub, x + 30, y + 18, '#FFFFFF', false);
      y += 32;
    }
  }
  // 客户端精简 HUD：FPS / TPS / 坐标 / 朝向 / 群系（独立于 F3，只显示本机关键信息）
  drawClientHud() {
    const g = this.game, p = g.player, c = this.ctx;
    const dirs = ['南 (+Z)', '西 (-X)', '北 (-Z)', '东 (+X)'];
    let yaw = ((-p.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180;
    const facing = dirs[Math.round(((yaw + 180) % 360) / 90) % 4];
    const px = Math.floor(p.pos[0]), pz = Math.floor(p.pos[2]);
    const ch = g.world.getChunk(px >> 4, pz >> 4);
    const bi = ch ? BIOMES[ch.biome[((pz & 15) << 4) | (px & 15)]] : '?';
    const L = [
      `${g.fps} fps  TPS ${g.tps || 20}  实体 ${g.entities.length}`,
      `XYZ: ${p.pos[0].toFixed(1)} / ${(p.pos[1] + (g.world.minY || 0)).toFixed(1)} / ${p.pos[2].toFixed(1)}`,
      `${facing} (${yaw.toFixed(0)} / ${(p.pitch * 180 / Math.PI).toFixed(0)})  ${bi}`,
    ];
    let yy = 2;
    for (const s of L) { const w = Font.width(s); c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(2, yy - 1, w + 2, 10); Font.draw(c, s, 3, yy, '#E0E0E0', false); yy += 10; }
  }
  // 按键显示：左下显示 W A S D / 空格 按下状态（彗星 / Lunar 类按键 HUD）
  drawKeysHud() {
    const g = this.game, c = this.ctx;
    if (typeof touchOn === 'function' && touchOn(g)) return; // 触屏有方向摇杆，不再重复画按键方块
    const K = [
      { n: 'W', a: 'forward', dx: 1, dy: 0 },
      { n: 'A', a: 'left', dx: 0, dy: 1 },
      { n: 'S', a: 'back', dx: 1, dy: 1 },
      { n: 'D', a: 'right', dx: 2, dy: 1 },
      { n: '空', a: 'jump', dx: 1, dy: 2 },
    ];
    const bw = 18, bh = 16, gap = 2;
    const ox = 6, oy = this.h - 22 - (bh * 3 + gap * 2);
    for (const k of K) {
      const x = ox + k.dx * (bw + gap), y = oy + k.dy * (bh + gap);
      const on = bindDown(g, k.a);
      c.fillStyle = on ? '#FFFF55' : 'rgba(30,30,30,0.7)';
      c.fillRect(x, y, bw, bh);
      c.strokeStyle = on ? '#FFFFFF' : '#707070'; c.strokeRect(x + 0.5, y + 0.5, bw - 1, bh - 1);
      Font.center(c, k.n, x + bw / 2, y + 5, on ? '#000000' : '#D0D0D0', false);
    }
  }
  drawDebug() {
    const g = this.game, p = g.player, c = this.ctx;
    const x = Math.floor(p.pos[0]), y = Math.floor(p.pos[1]), z = Math.floor(p.pos[2]);
    const dirs = ['南 (+Z)', '西 (-X)', '北 (-Z)', '东 (+X)'];
    let yaw = ((-p.yaw * 180 / Math.PI) % 360 + 540) % 360 - 180;
    const facing = dirs[Math.round(((yaw + 180) % 360) / 90) % 4];
    const ch = g.world.getChunk(x >> 4, z >> 4);
    const bi = ch ? BIOMES[ch.biome[((z & 15) << 4) | (x & 15)]] : '?';
    const l = g.world.getLight(x, y, z);
    const t = g.dayTime();
    const L = [
      `OpusMC (26.2 官方材质)`,
      `${g.fps} fps  区段: ${g.renderer.stats ? g.renderer.stats.sections : 0}  三角形: ${g.renderer.stats ? g.renderer.stats.tris : 0}` + (typeof DynRes !== 'undefined' && g.settings.dynRes ? `  渲染比例: ${Math.round(DynRes.scale * 100)}%` : ''),
      `区块: 已加载 ${g.world.chunks.size}  待生成 ${g.genQueueLen || 0}  实体: ${g.entities.length}  粒子: ${g.particles.list.length}`,
      ``,
      `XYZ: ${p.pos[0].toFixed(3)} / ${(p.pos[1] + (g.world.minY || 0)).toFixed(3)} / ${p.pos[2].toFixed(3)}`,
      `方块: ${x} ${y + (g.world.minY || 0)} ${z}   区块: ${x >> 4} ${z >> 4}`,
      `朝向: ${facing} (${yaw.toFixed(1)} / ${(p.pitch * 180 / Math.PI).toFixed(1)})`,
      `生物群系: ${bi}`,
      `光照: 天空 ${l >> 4}  方块 ${l & 15}`,
      `饥饿: ${p.food}/20  饱和: ${Number(p.saturation || 0).toFixed(2)}  消耗: ${Number(p.exhaustion || 0).toFixed(2)}/4`,
      `时间: 第 ${Math.floor(g.worldTime / 24000) + 1} 天  ${String(Math.floor((t / 1000 + 6) % 24)).padStart(2, '0')}:${String(Math.floor((t % 1000) * 0.06)).padStart(2, '0')}`,
      `种子: ${g.world.seed}   维度: ${DIM_CN[g.dim] || g.dim}`,
    ];
    if (g.target) { const b = BLOCKS[g.world.getBlock(...g.target.pos)]; L.push(`目标方块: minecraft:${b ? b.key : '?'} (${g.target.pos[0]}, ${g.target.pos[1] + (g.world.minY || 0)}, ${g.target.pos[2]})`); }
    let yy = 2;
    for (const s of L) { if (s) { const w = Font.width(s); c.fillStyle = 'rgba(80,80,80,0.55)'; c.fillRect(1, yy - 1, w + 2, 10); Font.draw(c, s, 2, yy, '#E0E0E0', false); } yy += 10; }
    // right column (like vanilla's): performance and memory; frame-time graph at the bottom
    PerfMon.gpuOn = true;
    // a narrow screen has no room for two columns side by side: the second goes below the first
    yy = this.w < 560 ? yy + 6 : 2;
    for (const l of PerfMon.lines(g)) {
      const s = typeof l === 'string' ? l : l.text, col = typeof l === 'string' ? '#E0E0E0' : l.color;
      if (s) { const w = Font.width(s), x0 = this.w - w - 2; c.fillStyle = 'rgba(80,80,80,0.55)'; c.fillRect(x0 - 1, yy - 1, w + 2, 10); Font.draw(c, s, x0, yy, col, false); }
      yy += 10;
    }
    if (!g.f3Charts || g.f3Charts.fps !== false) PerfMon.drawGraph(c, 2, this.h - 2, Math.min(240, Math.floor(this.w / 2) - 4), 60, g);
  }

  // ---- frame ------------------------------------------------------------------------------
  draw() {
    const c = this.ctx;
    // (a page with no size - an app web view in the background or a frame folded away: the vignette copy, made the
    // canvas's size, could not be drawn - telemetry 11-02/03 'canvas element with a width or height of 0' - and there is
    // nothing to see anyway: nothing drawn until it has a size again, which resize() gives it)
    if (!this.canvas.width || !this.canvas.height) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.imageSmoothingEnabled = false;
    const g = this.game;
    // 标题态下界面栈被某异步/返回路径清空后没重新挂载时，每帧自愈补回主菜单；否则背景世界照常渲染，
    // 但菜单、按钮和鼠标键盘输入全部被状态机吞掉，只能刷新页面
    if (g.state === 'title' && !this.screen && g.world && !this.healGuard && typeof TitleScreen !== 'undefined') this.open(new TitleScreen(g));
    if (g.state === 'play') {
      this.drawOverlays();
      this.drawHUD();
    }
    this.wantBlur = false;
    if (this.screen) {
      try {
        const scr = this.screen, fk = scr.fitK;
        if (fk && fk < 1) {
          const raw = this.mouse;
          this._fit = { k: fk, ox: scr.x, oy: scr.y };
          c.setTransform(this.scale * fk, 0, 0, this.scale * fk, this.scale * scr.x * (1 - fk), this.scale * scr.y * (1 - fk));
          this.mouse = { x: scr.x + (raw.x - scr.x) / fk, y: scr.y + (raw.y - scr.y) / fk, down: raw.down, button: raw.button };
          try { scr.draw(this); }
          finally {
            this.mouse = raw; this._fit = null;
            c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
          }
        } else scr.draw(this);
        window.__uiDrawnAt = performance.now();
      }
      catch (e) {
        // A screen that throws must not leave the player staring at the panorama with no way back. Keep the
        // canvas usable and let the DOM safety menu (index.html) take over if the interface stays blank.
        window.__uiError = String(e && e.message || e);
        try { this.game.reportError && this.game.reportError('界面绘制', e, true); } catch (_) { }
        // 原来只会每帧画一张“界面正在恢复…”，界面本身坏了就永远停在那儿，玩家只能刷新。
        // 现在数帧：连续 45 帧还不到一层可用界面，就把坏的界面关掉、退回上一层（或暂停菜单），并弹提示。
        const bnm = this.screen && this.screen.constructor ? (this.screen.constructor.screenName || this.screen.constructor.name) : '';
        this.drawErrN = (this.drawErrN || 0) + 1;
        if (this.drawErrN === 1) this.drawErrName = bnm;
        if (this.drawErrN >= 45) {
          this.drawErrN = 0;
          const bad = this.drawErrName || bnm || '?';
          window.__uiBroken = bad;
          try { this.hideInput(); } catch (_) { }
          try {
            this.drawErrEscapes = (this.drawErrEscapes || 0) + 1;
            const par = this.screen && this.screen.parent;
            if (this.drawErrEscapes <= 2 && par) this.open(par);
            else if (this.drawErrEscapes <= 2 && g.state === 'play' && !this.game.paused) {
              this.open(new PauseScreen(this.game, null));
            } else if (this.drawErrEscapes <= 2 && g.state === 'title' && typeof TitleScreen !== 'undefined') this.open(new TitleScreen(this.game));
            else { this.screen = null; if (g.state === 'play') this.game.paused = false; }
            this.toast('界面已自动恢复', bad ? '“' + bad + '”绘制出错，已退出这个界面' : '出错的界面已退出');
          } catch (_) { this.screen = null; }
          window.__uiDrawnAt = performance.now();
          return;
        }
        try {
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.fillStyle = '#1b2633'; c.fillRect(0, 0, this.canvas.width, this.canvas.height);
          c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
          Font.center(c, this.drawErrN > 12 ? '界面出错，正在退出…' : '界面正在恢复…', this.w / 2, this.h / 2, '#FFFFFF');
          if (this.drawErrName) Font.center(c, this.drawErrName, this.w / 2, this.h / 2 + 14, '#6E7B8A');
        } catch (_) { }
        return;
      }
    }
    window.__uiDrawnAt = performance.now();
    this.drawErrN = 0; this.drawErrName = ''; this.drawErrEscapes = 0;
    if (typeof UnlockSparks !== 'undefined') UnlockSparks.draw(this); // (account.js: something just unlocked)
    if (this.wantBlur !== !!this.blurOn) {
      this.blurOn = this.wantBlur;
      const st = g.canvas.style;
      st.filter = this.blurOn ? 'blur(5px)' : ''; st.transform = this.blurOn ? 'scale(1.03)' : '';
    }
    this.drawInputText();
    if (this.touch) this.touch.draw(this);
    if (this.cursor) this.drawItem(this.cursor, this.mouse.x - 8, this.mouse.y - 8);
  }
  // the underwater tile at brightness q (0-1): black at 1 - q laid over it inside its own alpha, which is what the
  // brightness(q) filter did to it (at most 33 of 16x16 kept)
  waterTile(q) {
    const src = this.img.underwater;
    if (this.waterOf !== src) { this.waterOf = src; this.waterTiles = new Map(); }
    let cv = this.waterTiles.get(q);
    if (!cv) {
      cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
      const k = cv.getContext('2d'); k.drawImage(src, 0, 0);
      if (q < 1) { k.globalCompositeOperation = 'source-atop'; k.fillStyle = `rgba(0,0,0,${1 - q})`; k.fillRect(0, 0, cv.width, cv.height); }
      this.waterTiles.set(q, cv);
    }
    return cv;
  }
  drawOverlays() {
    const g = this.game, p = g.player, c = this.ctx, W = this.w, H = this.h;
    // vignette
    // vanilla darkens the screen by the texture's brightness (blend ZERO, ONE_MINUS_SRC_COLOR);
    // the UI canvas is transparent, so turn it into a black overlay with that brightness as alpha
    if (!this.vigCanvas && this.img.vignette && this.img.vignette.width) {
      const src = this.img.vignette, vc = document.createElement('canvas');
      vc.width = src.width; vc.height = src.height;
      const vx = vc.getContext('2d'); vx.drawImage(src, 0, 0);
      const id = vx.getImageData(0, 0, vc.width, vc.height), d = id.data;
      for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i]; d[i] = d[i + 1] = d[i + 2] = 0; }
      vx.putImageData(id, 0, 0);
      this.vigCanvas = vc;
    }
    // scaled to the canvas once (at half strength) and then copied 1:1 each frame: stretching the 256 px texture
    // over the whole screen every frame is cheap only while the browser draws canvases on the GPU - when it falls
    // back to drawing them in software (it can, after a while, until the page reloads) it cost most of a frame
    const cw = this.canvas.width, chh = this.canvas.height;
    if (this.vigCanvas && (!this.vigFull || this.vigFull.width !== cw || this.vigFull.height !== chh)) {
      const vf = this.vigFull = document.createElement('canvas'); vf.width = cw; vf.height = chh;
      const fx = vf.getContext('2d'); fx.globalAlpha = 0.5; fx.imageSmoothingEnabled = true; fx.drawImage(this.vigCanvas, 0, 0, cw, chh);
    }
    if (this.vigFull) { c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.vigFull, 0, 0); c.restore(); }
    // under water: vanilla ScreenEffectRenderer.renderWater - underwater.png stretched four times across the
    // screen each way, at 10% and darkened by the light at the eyes, sliding 1/64 tile per degree of turning.
    // Darkened beforehand: the 16 px tile kept per brightness step (1/32: under 1/2 a level of the 10% overlay) - a
    // canvas filter made the browser draw each of the 25 tiles through an offscreen layer of its own
    if (g.headInWater && this.img.underwater) {
      const [sky, blk] = p.lightAt(), lv = Math.max(sky * g.daylight(), blk), br = lv / (4 - 3 * lv);
      const tw = W / 4, th = H / 4, D = 180 / Math.PI, im = this.waterTile(Math.round(br * 32) / 32);
      const ox = (((p.yaw * D / 64) % 1 + 1) % 1) * tw, oy = (((p.pitch * D / 64) % 1 + 1) % 1) * th;
      c.globalAlpha = 0.1; c.imageSmoothingEnabled = true;
      for (let x = ox - tw; x < W; x += tw) for (let y = oy - th; y < H; y += th) c.drawImage(im, x, y, tw, th);
      c.globalAlpha = 1; c.imageSmoothingEnabled = false;
    }
    if (g.headInLava) { c.fillStyle = 'rgba(200,60,0,0.75)'; c.fillRect(0, 0, W, H); }
    // freezing in powder snow: vanilla's frost round the edges of the view, as strong as how frozen (140 ticks = full)
    if ((p.frozenT || 0) > 0 && this.img.powder_snow_outline) {
      c.globalAlpha = Math.min(1, p.frozenT / 140); c.imageSmoothingEnabled = true;
      c.drawImage(this.img.powder_snow_outline, 0, 0, W, H);
      c.globalAlpha = 1; c.imageSmoothingEnabled = false;
    }
    // burning: two animated flames at the bottom corners of the view (vanilla screen fire)
    if (p.fire > 0 && !p.creative && !p.fireproof && g.perspective === 0 && !g.headInLava) {
      const r = g.renderer, base = T('fire_1'), packedAnim = ANIM_FRAMES[base] || 0, frames = Math.max(1, packedAnim & 255), ft = ((packedAnim >> 8) & 127) || 2, layer = base + (Math.floor(g.worldTime / ft) % frames);
      const sz = Math.round(H * 0.62);
      c.globalAlpha = 0.9; c.imageSmoothingEnabled = false;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(W / 2 + side * W * 0.27, H - sz * 0.32);
        c.transform(1, side * 0.08, 0, 1, 0, 0);
        if (side < 0) c.scale(-1, 1);
        c.drawImage(r.stripCanvas, ...r.tileXY(layer), 16, 16, -sz / 2, -sz / 2, sz, sz);
        c.restore();
      }
      c.globalAlpha = 1;
    }
    // the eyes in a block: its texture, dark (vanilla ScreenEffectRenderer) - not the caves and ores beyond it
    const wallId = g.perspective === 0 && !p.noClip && g.inWallBlock ? g.inWallBlock() : 0;
    if (wallId) {
      const r = g.renderer, b = BLOCKS[wallId], layer = b.particle ?? (Array.isArray(b.tex) ? b.tex[0] : b.tex);
      c.imageSmoothingEnabled = false;
      if (layer != null) c.drawImage(r.stripCanvas, ...r.tileXY(layer), 16, 16, 0, 0, W, H);
      c.fillStyle = 'rgba(0,0,0,0.85)'; c.fillRect(0, 0, W, H);
    }
    if (g.portalOverlay > 0) {
      const r = g.renderer, layer = T('nether_portal') + (Math.floor(performance.now() / 100) % 32);
      c.globalAlpha = Math.min(0.85, g.portalOverlay * 0.9); c.imageSmoothingEnabled = false;
      c.drawImage(r.stripCanvas, ...r.tileXY(layer), 16, 16, 0, 0, W, H);
      c.globalAlpha = 1;
    }
    if (p.fire > 0 && !p.creative && g.perspective === 0) {
      const r = g.renderer, layer = T('fire_0') + (g.tickCount % 32);
      c.globalAlpha = 0.85;
      const s = Math.min(W, H) * 0.45;
      c.drawImage(r.stripCanvas, ...r.tileXY(layer), 16, 16, W / 2 - s * 1.1, H - s * 0.75, s, s);
      c.drawImage(r.stripCanvas, ...r.tileXY(layer), 16, 16, W / 2 + s * 0.1, H - s * 0.75, s, s);
      c.globalAlpha = 1;
    }
    if (p.hurtTime > 0) { c.fillStyle = `rgba(160,0,0,${p.hurtTime / 10 * 0.25})`; c.fillRect(0, 0, W, H); }
    if (p.deathTime > 0) { const a = Math.min(0.6, p.deathTime / 40); const gr = c.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, `rgba(80,0,0,${a})`); gr.addColorStop(1, `rgba(160,20,20,${a})`); c.fillStyle = gr; c.fillRect(0, 0, W, H); }
  }

  // ---- input routing -----------------------------------------------------------------------
  mouseMove(ev) {
    [this.mouse.x, this.mouse.y] = this.toGui(ev);
    if (this.screen && this.screen.mouseMove) { const p = this.screenPoint(this.screen, this.mouse.x, this.mouse.y); this.screen.mouseMove(this, p[0], p[1]); }
  }
  mouseDown(ev) {
    [this.mouse.x, this.mouse.y] = this.toGui(ev);
    // 手机输入法打开时，点画布空白/按钮先收起键盘；点输入框本身由 main.js 过滤，不会进来。
    // 聊天/指令/告示牌/书正文等 sticky 输入框不能隐藏（会把已经打好的文字从画面上抹掉）：
    // 点其它地方文字保留，处理完这次点击后自动把焦点放回输入框，接着打字不会丢。
    const hadSticky = !!(this.inputSticky && this.input && this.input.style.display === 'block');
    // 桌面真实鼠标点击画布：阻止 mousedown 默认的“把焦点移回页面”动作，正在编辑的聊天/指令/告示牌输入框保持焦点
    if (hadSticky && ev.target !== this.input && ev.preventDefault) ev.preventDefault();
    if (this.input && this.input.style.display === 'block' && ev.target !== this.input && !this.inputSticky) this.hideInput();
    this.mouse.down = true; this.mouse.button = ev.button;
    const scr = this.screen;
    if (scr && scr.mouseDown) { const p = this.screenPoint(scr, this.mouse.x, this.mouse.y); scr.mouseDown(this, p[0], p[1], ev.button, ev.shiftKey); }
    if (hadSticky && this.screen === scr) {
      const back = () => {
        // 桌面鼠标 mousedown 的默认动作在事件派发后把焦点移回页面；等这一下结束再把焦点放回输入框，
        // 这样点一下聊天框/指令输入框外面，不用再点输入栏，接着打字仍然有效。
        if (this.screen === scr && this.inputSticky && this.input.style.display === 'block' && document.activeElement !== this.input) {
          try { this.input.focus(); } catch (e) { }
        }
      };
      back(); setTimeout(back, 0);
    }
  }
  mouseUp(ev) {
    [this.mouse.x, this.mouse.y] = this.toGui(ev);
    this.mouse.down = false;
    if (this.screen && this.screen.mouseUp) { const p = this.screenPoint(this.screen, this.mouse.x, this.mouse.y); this.screen.mouseUp(this, p[0], p[1], ev.button); }
  }
  wheel(dy) { if (this.screen && this.screen.wheel) this.screen.wheel(this, dy); }
  key(ev) { if (this.screen && this.screen.key) return this.screen.key(this, ev); return false; }
}

// ---------------------------------------------------------------------------
// Container screen base (slot handling, MC click semantics)
// ---------------------------------------------------------------------------
class ContainerScreen {
  constructor(game, bg, w, h, title) { this.game = game; this.bg = bg; this.gw = w; this.gh = h; this.title = title; this.slots = []; this.dragSlots = null; }
  layout() {
    const u = this.game.ui;
    if (this.gw > u.w || this.gh > u.h) {
      const fk = Math.min(1, (u.w - 2) / this.gw, (u.h - 2) / this.gh);
      this.fitK = fk;
      this.x = Math.floor((u.w - this.gw * fk) / 2);
      this.y = Math.floor((u.h - this.gh * fk) / 2);
      return;
    }
    this.fitK = 1;
    this.x = Math.floor((u.w - this.gw) / 2);
    // 手机横屏高只有 180：窗口 166 高居中后上方只剩 7px，挂在窗口上沿的“图鉴/整理”页签会被裁掉。
    // 上方留不够 28px 时把窗口贴底，让页签完整露在窗口上方。
    if (u.h - this.gh < 28 && this.gh <= u.h) this.y = u.h - this.gh;
    else this.y = Math.floor((u.h - this.gh) / 2);
  }
  addPlayerSlots(y0, hotY) {
    const inv = this.game.player.inv;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) {
      const i = 9 + r * 9 + c;
      this.slots.push({ x: 8 + c * 18, y: y0 + r * 18, get: () => inv.slots[i], set: (s) => { inv.slots[i] = s; }, group: 'main', idx: i });
    }
    for (let c = 0; c < 9; c++) this.slots.push({ x: 8 + c * 18, y: hotY, get: () => inv.slots[c], set: (s) => { inv.slots[c] = s; }, group: 'hotbar', idx: c });
  }
  slotAt(mx, my) {
    for (const s of this.slots) if (mx >= this.x + s.x - 1 && mx < this.x + s.x + 17 && my >= this.y + s.y - 1 && my < this.y + s.y + 17) return s;
    return null;
  }
  drawBase(ui) {
    ui.dim(0.6);
    const c = ui.ctx, cozy = ui.cozy();
    // CozyUI+ 的部分容器底图只有格子，先在后面铺上材质包的圆角窗框
    if (cozy && ui.img.gui_panel) ui.nine('gui_panel', this.x, this.y, this.gw, this.gh, 8);
    const bk = ui.hr(this.bg);
    c.drawImage(ui.img[this.bg], 0, 0, this.gw * bk, this.gh * bk, this.x, this.y, this.gw, this.gh);
    if (this.title) {
      const ty = this.y + (cozy ? 1 : 6);
      const tc = cozy ? '#2A2A2E' : ui.ore() ? '#2A2A2E' : '#404040';
      Font.draw(c, this.title, this.x + (this.titleX ?? 8), ty, tc, false);
    }
  }
  drawSlots(ui) {
    const hov = this.slotAt(ui.mouse.x, ui.mouse.y);
    for (const s of this.slots) {
      const st = s.get();
      if (!st && s.emptyIcon) { ui.ctx.globalAlpha = 0.6; ui.sprite(s.emptyIcon, this.x + s.x, this.y + s.y); ui.ctx.globalAlpha = 1; }
      ui.drawItem(st, this.x + s.x, this.y + s.y);
      if (s === hov || (this.dragSlots && this.dragSlots.has(s))) { ui.ctx.fillStyle = 'rgba(255,255,255,0.5)'; ui.ctx.fillRect(this.x + s.x, this.y + s.y, 16, 16); }
    }
    if (hov && hov.get() && !ui.cursor) ui.tooltip(ui.tipLines(hov.get()), ui.mouse.x, ui.mouse.y);
  }
  draw(ui) { this.drawBase(ui); this.drawExtra && this.drawExtra(ui); this.drawSlots(ui); }
  canPlace(s, st) { return !s.output && (!s.accept || s.accept(st)); }
  maxIn(s, st) { return Math.min(maxStack(st.id), s.max || 64); }
  mouseDown(ui, mx, my, button, shift) {
    const s = this.slotAt(mx, my);
    if (!s) {
      if (this.outside && this.outside(mx, my) && ui.cursor) {
        if (button === 0) { this.game.dropFromPlayer(ui.cursor); ui.cursor = null; }
        else if (button === 2) { this.game.dropFromPlayer({ ...ui.cursor, count: 1 }); ui.cursor.count--; if (!ui.cursor.count) ui.cursor = null; }
      }
      return;
    }
    Sound.init();
    // (a long press - the touch layer's right click - on a result takes all it can make: there is no shift on a phone)
    if (s.output) { this.takeOutput(ui, s, shift || (button === 2 && typeof touchOn === 'function' && touchOn(this.game))); return; }
    if (shift && button === 0) { this.quickMove(s); this.changed(); return; }
    const st = s.get(), now = performance.now();
    // double click (vanilla PICKUP_ALL): the stack just picked up from this slot, clicked again - the same items from
    // every other slot gathered onto it. (It used to take the remembered stack back as the cursor, which a quick
    // tap sequence could leave lying in a slot too: the same tool in two places - 「背包随便划拉一下就能复制物品」,
    // and a real double click never got there - 「电脑双击不能收集一组」, feedback 2026-11-02)
    if (button === 0 && ui.cursor && !st && this.lastClick && now - this.lastClick.t < 300 && this.lastClick.slot === s && this.lastClick.stack === ui.cursor) {
      const c = ui.cursor, ms = maxStack(c.id);
      if (!(ITEMS[c.id] && ITEMS[c.id].durability)) for (const o of this.slots) {
        if (o.output || c.count >= ms) continue;
        const os = o.get();
        if (os && os !== c && sameKind(os, c)) { const k = Math.min(os.count, ms - c.count); c.count += k; os.count -= k; if (!os.count) o.set(null); }
      }
      this.lastClick = null; this.changed(); return;
    }
    // start drag distribution
    if (ui.cursor && (button === 0 || button === 2) && (!st || sameKind(st, ui.cursor))) {
      this.dragSlots = new Set([s]); this.dragButton = button; this.dragStart = s;
    }
    if (this.dragSlots) return; // resolved on mouseUp
    this.clickSlot(ui, s, button);
    this.lastClick = { t: now, slot: s, stack: ui.cursor };
  }
  clickSlot(ui, s, button) {
    const st = s.get();
    if (s.armorSlot !== undefined && st && enchLevel(st, 'binding_curse') && !this.game.player.creative) return;
    if (button === 0) {
      if (!ui.cursor) { if (st) { ui.cursor = st; s.set(null); } }
      else if (!st) { if (this.canPlace(s, ui.cursor)) { const k = Math.min(ui.cursor.count, this.maxIn(s, ui.cursor)); s.set({ ...ui.cursor, count: k }); ui.cursor.count -= k; if (!ui.cursor.count) ui.cursor = null; } }
      else if (sameKind(st, ui.cursor) && !(ITEMS[st.id] && ITEMS[st.id].durability)) { const k = Math.min(ui.cursor.count, this.maxIn(s, st) - st.count); st.count += k; ui.cursor.count -= k; if (!ui.cursor.count) ui.cursor = null; }
      else if (this.canPlace(s, ui.cursor)) { s.set(ui.cursor); ui.cursor = st; }
    } else if (button === 2) {
      if (!ui.cursor) { if (st) { const k = Math.ceil(st.count / 2); ui.cursor = { ...st, count: k }; st.count -= k; if (!st.count) s.set(null); } }
      else if (!st) { if (this.canPlace(s, ui.cursor)) { s.set({ ...ui.cursor, count: 1 }); ui.cursor.count--; if (!ui.cursor.count) ui.cursor = null; } }
      else if (sameKind(st, ui.cursor) && st.count < this.maxIn(s, st)) { st.count++; ui.cursor.count--; if (!ui.cursor.count) ui.cursor = null; }
      else if (this.canPlace(s, ui.cursor)) { s.set(ui.cursor); ui.cursor = st; }
    }
    this.changed();
  }
  mouseMove(ui, mx, my) {
    if (this.dragSlots && ui.mouse.down && ui.cursor) {
      const s = this.slotAt(mx, my);
      if (s && !s.output && (!s.get() || sameKind(s.get(), ui.cursor)) && this.canPlace(s, ui.cursor) && this.dragSlots.size < ui.cursor.count + (this.dragButton === 2 ? 0 : 0)) this.dragSlots.add(s);
    }
  }
  mouseUp(ui, mx, my, button) {
    if (!this.dragSlots) return;
    const set = [...this.dragSlots]; this.dragSlots = null;
    if (set.length === 1) { this.clickSlot(ui, set[0], this.dragButton); return; }
    if (!ui.cursor) return;
    const per = this.dragButton === 2 ? 1 : Math.floor(ui.cursor.count / set.length);
    if (per < 1) return;
    for (const s of set) {
      if (!ui.cursor) break;
      const st = s.get();
      const room = this.maxIn(s, ui.cursor) - (st ? st.count : 0);
      const k = Math.min(per, room, ui.cursor.count);
      if (k <= 0) continue;
      if (st) st.count += k; else s.set({ ...ui.cursor, count: k });
      ui.cursor.count -= k; if (!ui.cursor.count) ui.cursor = null;
    }
    this.changed();
  }
  quickMove(s) {
    const st = s.get(); if (!st) return;
    let targets;
    if (s.group === 'hotbar') targets = this.slots.filter(o => o.group === 'container').length ? this.slots.filter(o => o.group === 'container') : this.slots.filter(o => o.group === 'main');
    else if (s.group === 'main') targets = this.slots.filter(o => o.group === 'container').length ? this.slots.filter(o => o.group === 'container') : this.slots.filter(o => o.group === 'hotbar');
    else targets = this.slots.filter(o => o.group === 'hotbar' || o.group === 'main').sort((a, b) => (a.group === 'hotbar' ? 1 : 0) - (b.group === 'hotbar' ? 1 : 0)).reverse();
    if (ITEMS[st.id] && ITEMS[st.id].armor && (s.group === 'main' || s.group === 'hotbar')) {
      const a = this.slots.find(o => o.armorSlot === ITEMS[st.id].armor.slot && !o.get());
      if (a) { a.set(st); s.set(null); return; }
    }
    targets = targets.filter(t => this.canPlace(t, st));
    for (const t of targets) { const ts = t.get(); if (ts && sameKind(ts, st) && !(ITEMS[st.id] && ITEMS[st.id].durability)) { const k = Math.min(st.count, this.maxIn(t, st) - ts.count); ts.count += k; st.count -= k; if (!st.count) { s.set(null); return; } } }
    for (const t of targets) { if (!t.get()) { const k = Math.min(st.count, this.maxIn(t, st)); t.set({ ...st, count: k }); st.count -= k; if (!st.count) { s.set(null); return; } } }
  }
  takeOutput(ui, s, shift) {
    const st = s.get(); if (!st) return;
    if (shift) {
      let guard = 0;
      while (s.get() && guard++ < 64) {
        const out = s.get(), inv = this.game.player.inv;
        // only a result that fits whole: part of it put in, the rest refused, was a part had without paying
        let room = 0; const ms = maxStack(out.id);
        for (let i = 0; i < 36; i++) { const t = inv.slots[i]; room += !t ? ms : sameKind(t, out) && !ITEMS[t.id].durability ? Math.max(0, ms - t.count) : 0; }
        if (room < out.count) break;
        // (vanilla quickMoveStack of a result: the hotbar from its right end, then the inventory from its last slot -
        // not the selected slot or the offhand first, as a pickup)
        inv.add({ ...out }, [8, 7, 6, 5, 4, 3, 2, 1, 0, ...Array.from({ length: 27 }, (_, i) => 35 - i)]);
        s.onTake(out);
        this.changed();
      }
      return;
    }
    if (!ui.cursor) { ui.cursor = { ...st }; s.onTake(st); }
    else if (sameKind(ui.cursor, st) && ui.cursor.count + st.count <= maxStack(st.id)) { ui.cursor.count += st.count; s.onTake(st); }
    this.changed();
  }
  key(ui, ev) {
    const k = ev.key, mp = ui.screenPoint(this, ui.mouse.x, ui.mouse.y);
    if (k >= '1' && k <= '9') {
      const s = this.slotAt(mp[0], mp[1]);
      if (s && !s.output) {
        const inv = this.game.player.inv, i = +k - 1;
        const a = s.get(), b = inv.slots[i];
        if (!b || this.canPlace(s, b)) { s.set(b); inv.slots[i] = a; this.changed(); }
      }
      return true;
    }
    if (k === 'q' || k === 'Q') {
      const s = this.slotAt(mp[0], mp[1]);
      if (s && s.get() && !s.output) { const st = s.get(); const n = ev.ctrlKey ? st.count : 1; this.game.dropFromPlayer({ ...st, count: n }); st.count -= n; if (!st.count) s.set(null); this.changed(); }
      return true;
    }
    return false;
  }
  outside(mx, my) { return mx < this.x || my < this.y || mx > this.x + this.gw || my > this.y + this.gh; }
  changed() { }
}

class CraftingScreen extends ContainerScreen {
  constructor(game, size) {
    const big = size === 3;
    super(game, big ? 'crafting_table' : 'inventory', 176, 166, big ? '合成' : null);
    this.size = size; this.grid = new Array(size * size).fill(null);
    if (big) this.titleX = 29; // vanilla CraftingScreen title position
    const ox = big ? 30 : 98, oy = big ? 17 : 18;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      const i = r * size + c;
      this.slots.push({ x: ox + c * 18, y: oy + r * 18, get: () => this.grid[i], set: (s) => { this.grid[i] = s; }, group: 'craft' });
    }
    this.result = null;
    this.slots.push({ x: big ? 124 : 154, y: big ? 35 : 28, output: true, get: () => this.result, set: () => { }, onTake: () => this.consume() });
    if (!big) {
      const inv = game.player.inv;
      const icons = ['slot_helmet', 'slot_chestplate', 'slot_leggings', 'slot_boots'];
      for (let i = 0; i < 4; i++) this.slots.push({ x: 8, y: 8 + i * 18, armorSlot: i, emptyIcon: icons[i], get: () => inv.slots[36 + i], set: (s) => { inv.slots[36 + i] = s; }, accept: (st) => !!ITEMS[st.id] && ITEMS[st.id].armor && ITEMS[st.id].armor.slot === i, max: 1, group: 'armor' });
    }
    this.addPlayerSlots(84, 142);
    if (!big && !game.net) { const inv = game.player.inv; this.slots.push({ x: 77, y: 62, emptyIcon: 'slot_shield', get: () => inv.slots[40], set: (s) => { inv.slots[40] = s; }, group: 'offhand' }); }
  }
  changed() {
    const r = matchRecipe(this.grid, this.size);
    const src = r && r.keep !== undefined ? this.grid.find(s => s && r.ing[r.keep].includes(s.id)) : null;
    this.result = r ? { ...(src || {}), id: r.result, count: r.count, dmg: src ? src.dmg || 0 : 0 } : null;
  }
  // vanilla recipe book: closed by default; when open the GUI moves right (RecipeBookComponent)
  layout() {
    super.layout();
    const u = this.game.ui;
    // 手机横屏逻辑宽度只有 355~390：配方书(147+左侧页签30) 和 合成窗(176) 刚好并排放得下（353 宽），
    // 以前按 379 判定窄屏，导致 355 宽的手机只能看配方书、看不到合成格。
    this.narrow = u.w < 353;
    this.bookOpen = this.game.settings.recipeBook === true;
    if (this.bookOpen && !this.narrow) {
      // 页签30 + 配方书147 + 合成窗176 = 353，整块居中并紧贴排列
      const left = Math.floor((u.w - 353) / 2);
      this.x = left + 30 + 147;
    }
    // 并排占满屏宽时右上角的触屏关闭按钮会压到 JEI 按钮：紧凑排布把 JEI 挪到标题右侧，把窗口右上角留给关闭按钮
    this.jeiTight = this.bookOpen && !this.narrow && (u.h < 200 || u.w < 370);
    if (!this.bookOpen || !this.narrow) this.peek = false;
    this.bookBtn = this.size === 3 ? { x: 5, y: 34, w: 20, h: 18 } : { x: 104, y: 61, w: 20, h: 18 };
    this.jeiBtn = this.jeiTight ? { x: 112, y: 3, w: 36, h: 14 } : { x: this.gw - 42, y: 4, w: 38, h: 14 };
    this.page = this.page || 0; this.tab = this.tab || 0; this.search = this.search || '';
    if (!this.bookOpen && this.searching) { u.hideInput(); this.searching = false; }
  }
  // vanilla crafting book categories: 1 equipment, 2 building blocks, 3 misc, 4 redstone
  static category(id) {
    const it = ITEMS[id]; if (!it) return 3; // (an item this version has no definition for: 杂项, not a throw)
    const k = it.key;
    if (it.tool || it.armor || ['bow', 'arrow', 'shears', 'flint_and_steel', 'fishing_rod'].includes(k)) return 1;
    if (['tnt', 'note_block', 'oak_door', 'oak_trapdoor', 'redstone_block'].includes(k)) return 4;
    if (it.block !== undefined && !['crafting_table', 'furnace', 'chest', 'torch', 'ladder', 'jack_o_lantern', 'bookshelf', 'end_crystal'].includes(k) && !BLOCKS[it.block].bed) return 2;
    return 3;
  }
  bookRecipes() {
    const n = this.size * this.size;
    // a recipe that takes another of the same kind of thing and only changes its colour (a dye and a bed of another
    // colour): its ingredient lists hold items whose names end the same way as the result's
    const tail = (id) => String(ITEMS[id] && ITEMS[id].key || '').replace(/^.*?_/, '');
    // (an ingredient the game doesn't have - a data pack's own item, or one this version dropped: ITEMS[id] was read
    // unguarded here, and one such recipe took the whole recipe book with it - 「背包界面打开就错」, the throw below
    // leaving the screen on 界面出错)
    const recolours = (x) => {
      const t = tail(x.result), rk = (ITEMS[x.result] && ITEMS[x.result].key) || '';
      return (x.ing || Object.values(x.keys || {})).some((alts) => [].concat(alts).some((id) => { const it = ITEMS[id]; return it && id !== x.result && tail(id) === t && it.key !== rk; }));
    };
    const inv = this.game.player.inv;
    const avail = new Map();
    for (let i = 0; i < 36; i++) { const s = inv.slots[i]; if (s) avail.set(s.id, (avail.get(s.id) || 0) + s.count); }
    for (const s of this.grid) if (s) avail.set(s.id, (avail.get(s.id) || 0) + s.count);
    const q = this.search.trim().toLowerCase();
    // 26l: /recipe 学到的配方（knownRecipes 是 Set 时只显示其中配方对应的结果物品；未设置＝全部显示）
    const kr = this.game && this.game.knownRecipes;
    let knownRes = null;
    if (kr instanceof Set) { knownRes = new Set(); for (const id of kr) knownRes.add(String(id).split('_from_')[0]); }
    // one entry per result item (vanilla groups alternative recipes into one "many" button)
    const byResult = new Map();
    for (const r of RECIPES) {
      if (!ITEMS[r.result]) continue; // (a data pack's result this version doesn't know: not shown, never thrown)
      if (knownRes && !knownRes.has(String(ITEMS[r.result].key || ''))) continue;
      if (r.type === 'shaped' ? (r.w > this.size || r.h > this.size) : r.ing.length > n) continue;
      if (this.tab > 0 && CraftingScreen.category(r.result) !== this.tab) continue;
      if (q && !ITEMS[r.result].cn.toLowerCase().includes(q) && !ITEMS[r.result].key.includes(q)) continue;
      const plan = planRecipe(r, avail, this.size);
      let e = byResult.get(r.result);
      // (the one shown: one that can be made now, else the item's own recipe before a re-colouring one - a white
      // bed showed "dye + any bed" when the wool and planks weren't there yet, and players took it for the only way)
      const rank = (x, p) => (p ? 4 : 0) + (x.type === 'shaped' ? 2 : 0) + (recolours(x) ? 0 : 1);
      if (!e) byResult.set(r.result, e = { r, plan, many: false });
      else { e.many = true; if (rank(r, plan) > rank(e.r, e.plan)) { e.r = r; e.plan = plan; } }
    }
    let list = [...byResult.values()];
    if (this.onlyCraftable) list = list.filter(e => e.plan);
    list.sort((a, b) => (b.plan ? 1 : 0) - (a.plan ? 1 : 0));
    return list;
  }
  // bookRecipes, again only when what it depends on changed: the inventory, the grid, the tab, the search, the filter
  // (it ran every frame - about 950 recipes planned against the inventory: 「图鉴太卡点不动」「翻页卡顿」, worse in rooms)
  bookList() {
    const inv = this.game.player.inv, sig = (st) => (st ? st.id + ':' + st.count : '-');
    let key = this.size + '|' + this.tab + '|' + this.search + '|' + !!this.onlyCraftable + '|' + !!this.net + '|' + (this.game.recipeVer || 0) + '|';
    for (let i = 0; i < 36; i++) key += sig(inv.slots[i]) + ',';
    for (const st of this.grid) key += sig(st) + ',';
    // (in a room the grid is the server's window, not this.grid: there, also at most every half second)
    const now = performance.now();
    if (key !== this.bookKey || (this.net && now - this.bookAt > 500)) { this.bookKey = key; this.bookAt = now; this.bookCache = this.bookRecipes(); }
    return this.bookCache;
  }
  fillRecipe(entry, max) {
    const inv = this.game.player.inv, ui = this.game.ui;
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i]) { ui.returnStack(this.grid[i]); this.grid[i] = null; }
    const avail = new Map();
    for (let i = 0; i < 36; i++) { const s = inv.slots[i]; if (s) avail.set(s.id, (avail.get(s.id) || 0) + s.count); }
    const plan = planRecipe(entry.r, avail, this.size);
    this.ghost = null;
    if (!plan) {
      // not enough materials: show the recipe as a red "ghost" in the grid, like vanilla
      const g = new Array(this.size * this.size).fill(null), r = entry.r;
      if (r.type === 'shaped') { for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const ch = r.pattern[y][x]; if (ch && ch !== ' ') g[y * this.size + x] = r.keys[ch]; } }
      else r.ing.forEach((opts, i) => { g[i] = opts; });
      this.ghost = { slots: g, result: r.result, t: performance.now() };
      this.changed(); return;
    }
    let times = 1;
    if (max) {
      const need = new Map(); for (const c of plan) if (c) need.set(c.id, (need.get(c.id) || 0) + 1);
      times = 64;
      for (const [id, k] of need) times = Math.min(times, Math.floor(avail.get(id) / k), maxStack(id));
      times = Math.max(1, times);
    }
    plan.forEach((c, i) => { if (c) { inv.remove(c.id, times); this.grid[i] = { id: c.id, count: times, dmg: 0 }; } });
    this.changed();
    Sound.click();
  }
  bookLayout() {
    const u = this.game.ui;
    const x = this.narrow ? Math.max(30, Math.floor((u.w - 147) / 2)) : this.x - 147;
    const y = this.narrow ? Math.floor((u.h - 166) / 2) : this.y;
    return { x, y, w: 147, h: 166 };
  }
  // 配方书开关按钮的位置：窄屏只显示配方书时，原来用合成窗的坐标会把绿色配方书按钮画在第 2 排第 4 个格子上，
  // 盖住配方还点不动。放到配方书右侧空白处；右侧放不下就放到书的下方。
  bookButtonRect() {
    const b = this.bookBtn; if (!b) return { x: -99, y: -99, w: 0, h: 0 };
    if (this.bookOpen && this.narrow && !this.peek) {
      const P = this.bookLayout(), u = this.game.ui;
      if (u.w - (P.x + 147) >= b.w + 8) return { x: P.x + 147 + 4, y: P.y + 4, w: b.w, h: b.h };
      return { x: P.x + 147 - b.w, y: Math.min(P.y + 166 + 4, u.h - b.h - 2), w: b.w, h: b.h };
    }
    return { x: this.x + b.x, y: this.y + b.y, w: b.w, h: b.h };
  }
  drawBook(ui) {
    const c = ui.ctx, P = this.bookLayout();
    // category tabs on the left edge (the selected one sticks out 2 px further)
    this.tabRects = [];
    const icons = [['compass'], ['iron_axe', 'golden_sword'], ['bricks'], ['lava_bucket', 'apple'], ['redstone']];
    icons.forEach((ic, i) => {
      const sel = i === this.tab, x = P.x - 30 - (sel ? 2 : 0), y = P.y + 3 + i * 27;
      ui.sprite(sel ? 'rb_tab_selected' : 'rb_tab', x, y);
      this.tabRects.push({ x, y, w: 35, h: 27 });
      let ids = ic.map(k => ITEM_KEY[k]).filter(v => v !== undefined);
      if (!ids.length) ids = [ITEM_KEY.iron_pickaxe];
      ids.forEach((id, k) => ui.drawItem({ id, count: 1 }, x + 9 + (ids.length > 1 ? 3 * k - 2 : 0), y + 5 + (ids.length > 1 ? 3 * k - 1 : 0)));
    });
    const rbk = ui.hr('recipe_book');
    c.drawImage(ui.img.recipe_book, 1 * rbk, 1 * rbk, 147 * rbk, 166 * rbk, P.x, P.y, 147, 166);
    // search box (its frame is part of the panel texture)
    this.searchRect = { x: P.x + 25, y: P.y + 13, w: 81, h: 14 };
    if (!this.searching && !this.search) Font.draw(c, '搜索…', P.x + 27, P.y + 15, '#808080', false);
    else if (!this.searching) Font.draw(c, this.search, P.x + 27, P.y + 15, '#E0E0E0', false);
    // craftable-only toggle
    this.filterBtn = { x: P.x + 110, y: P.y + 12, w: 26, h: 16 };
    ui.sprite((this.onlyCraftable ? 'rb_filter_enabled' : 'rb_filter_disabled') + (ui.hit(this.filterBtn) ? '_hl' : ''), this.filterBtn.x, this.filterBtn.y);
    const list = this.bookList();
    const per = 20, pages = Math.max(1, Math.ceil(list.length / per));
    this.page = clamp(this.page, 0, pages - 1);
    this.bookCells = [];
    let hover = null;
    list.slice(this.page * per, this.page * per + per).forEach((e, i) => {
      const x = P.x + 11 + (i % 5) * 25, y = P.y + 31 + Math.floor(i / 5) * 25;
      const cell = { x, y, w: 25, h: 25, e };
      this.bookCells.push(cell);
      ui.sprite('rb_slot_' + (e.many ? 'many_' : '') + (e.plan ? 'craftable' : 'uncraftable'), x, y);
      ui.drawItem({ id: e.r.result, count: e.r.count }, x + 4, y + 4);
      if (ui.hit(cell)) hover = e;
    });
    this.prevBtn = { x: P.x + 38, y: P.y + 137, w: 12, h: 17 }; this.nextBtn = { x: P.x + 93, y: P.y + 137, w: 12, h: 17 };
    if (pages > 1) {
      const t = (this.page + 1) + '/' + pages;
      Font.draw(c, t, P.x + 73 - Math.floor(Font.width(t) / 2), P.y + 141, '#FFFFFF', false);
      if (this.page > 0) ui.sprite('rb_page_backward' + (ui.hit(this.prevBtn) ? '_hl' : ''), this.prevBtn.x, this.prevBtn.y);
      if (this.page < pages - 1) ui.sprite('rb_page_forward' + (ui.hit(this.nextBtn) ? '_hl' : ''), this.nextBtn.x, this.nextBtn.y);
    }
    if (ui.hit(this.filterBtn) && !ui.cursor) ui.tooltip([{ text: this.onlyCraftable ? '显示全部' : '显示可合成的配方' }], ui.mouse.x, ui.mouse.y);
    else if (hover && !ui.cursor) ui.tooltip(ui.itemLines({ id: hover.r.result, count: hover.r.count }), ui.mouse.x, ui.mouse.y);
  }
  // red ghost of an uncraftable recipe (vanilla ghost slots); gone once something is placed
  drawGhost(ui) {
    const g = this.ghost;
    if (!g) return;
    if (this.grid.some(s => s)) { this.ghost = null; return; }
    const c = ui.ctx, cyc = Math.floor((performance.now() - g.t) / 1000);
    let k = 0;
    for (const s of this.slots) {
      if (s.group !== 'craft' && !s.output) continue;
      const opts = s.output ? [g.result] : g.slots[k++];
      if (!opts) continue;
      const id = opts[cyc % opts.length];
      c.fillStyle = 'rgba(255,0,0,0.19)'; c.fillRect(this.x + s.x, this.y + s.y, 16, 16);
      c.globalAlpha = 0.5; ui.drawItem({ id, count: 1 }, this.x + s.x, this.y + s.y); c.globalAlpha = 1;
    }
  }
  consume() {
    const r = this.result;
    for (let i = 0; i < this.grid.length; i++) {
      const s = this.grid[i];
      if (s) {
        if (s.id === item('water_bucket') || s.id === item('lava_bucket')) { this.grid[i] = makeStack('bucket'); continue; }
        s.count--; if (!s.count) this.grid[i] = null;
      }
    }
    if (r) this.game.onCraft(r.id, r.count);
    this.changed();
  }
  drawJeiBtn(ui) {
    const b = this.jeiBtn; if (!b) return;
    const c = ui.ctx, x = this.x + b.x, y = this.y + b.y, hov = ui.hit({ x, y, w: b.w, h: b.h });
    c.fillStyle = hov ? '#6C6C6C' : '#454545'; c.fillRect(x, y, b.w, b.h);
    c.fillStyle = hov ? '#DDDDDD' : '#A0A0A0'; c.fillRect(x + 1, y + 1, b.w - 2, 1);
    Font.center(c, 'JEI', x + b.w / 2, y + 3, hov ? '#202020' : '#DDDDDD');
  }
  draw(ui) {
    const btn = () => {
      const r = this.bookButtonRect();
      ui.sprite(ui.hit(r) ? 'rb_button_hl' : 'rb_button', r.x, r.y, r.w, r.h);
    };
    // (narrow: the book covers the grid - once a recipe is chosen it steps aside (peek) so the grid and the result show;
    // its button brings it back. Phone players chose a recipe and saw nothing happen: 「配方表点不进去」)
    if (this.bookOpen && this.narrow && !this.peek) { ui.dim(0.6); this.drawBook(ui); btn(); return; }
    this.drawBase(ui);
    if (this.bookOpen && !this.peek) this.drawBook(ui);
    this.drawExtra(ui);
    this.drawJeiBtn(ui);
    btn();
    this.drawGhost(ui);
    this.drawSlots(ui);
  }
  mouseDown(ui, mx, my, button, shift) {
    const jb = this.jeiBtn;
    if (jb && ui.hit({ x: this.x + jb.x, y: this.y + jb.y, w: jb.w, h: jb.h }, mx, my)) { ui.open(new JEIScreen(this.game)); return; }
    const br = this.bookButtonRect();
    if (ui.hit(br, mx, my)) {
      if (this.peek) { this.peek = false; Sound.click(); return; }
      this.game.settings.recipeBook = !this.bookOpen; this.game.saveSettings(); this.layout(); Sound.click(); return;
    }
    if (this.bookOpen && !this.peek) {
      const none = { x: 0, y: 0, w: 0, h: 0 };
      if (ui.hit(this.filterBtn || none, mx, my)) { this.onlyCraftable = !this.onlyCraftable; this.page = 0; Sound.click(); return; }
      if (ui.hit(this.prevBtn || none, mx, my)) { this.page--; Sound.click(); return; }
      if (ui.hit(this.nextBtn || none, mx, my)) { this.page++; Sound.click(); return; }
      for (let i = 0; i < (this.tabRects || []).length; i++) if (ui.hit(this.tabRects[i], mx, my)) { this.tab = i; this.page = 0; Sound.click(); return; }
      if (ui.hit(this.searchRect || none, mx, my)) {
        const r = this.searchRect; this.searching = true;
        ui.showInput(r.x, r.y, r.w, r.h, this.search, () => { }, { onInput: (v) => { this.search = v; this.page = 0; this.tab = 0; }, onEsc: () => { ui.hideInput(); this.searching = false; }, max: 30 });
        return;
      }
      if (this.searching) { ui.hideInput(); this.searching = false; }
      // (a long press - right click - fills as many as the materials make, as shift does)
      for (const c of this.bookCells || []) if (ui.hit(c, mx, my)) { if (!ui.cursor) { this.fillRecipe(c.e, shift || button === 2); if (this.narrow) this.peek = true; } return; }
      if (ui.hit(this.bookLayout(), mx, my) || this.narrow) return;
    }
    super.mouseDown(ui, mx, my, button, shift);
  }
  wheel(ui, dy) { if (this.bookOpen && !this.peek && ui.hit(this.bookLayout())) this.page += Math.sign(dy); }
  outside(mx, my) { return super.outside(mx, my) && !(this.bookOpen && !this.peek && this.game.ui.hit(this.bookLayout(), mx, my)); }
  drawExtra(ui) {
    if (this.size === 2) {
      Font.draw(ui.ctx, '合成', this.x + (this.jeiTight ? 86 : 97), this.y + 6, ui.themed() ? '#2A2A2E' : '#404040', false);
      // player preview
      const pv = this.game.renderer.playerPreview(this.game, ui, this.x + 26, this.y + 8, 49, 70);
      if (pv) { ui.ctx.imageSmoothingEnabled = true; ui.ctx.drawImage(pv, this.x + 26, this.y + 8, 49, 70); ui.ctx.imageSmoothingEnabled = false; }
    } else if (!ui.themed()) Font.draw(ui.ctx, '物品栏', this.x + 8, this.y + 72, '#404040', false);
  }
  close() {
    for (const s of this.grid) if (s) this.game.ui.returnStack(s);
    this.grid.fill(null);
    // (the result too: the 图鉴 button opens over this window and closes it - back from it, the old result was still
    // there to take from an empty grid, free planks; feedback 2026-11-01/02)
    this.result = null; this.ghost = null;
    if (this.searching) { this.game.ui.hideInput(); this.searching = false; }
  }
}

// one block entity = small chest (3 rows), two = large chest (6 rows)
class ChestScreen extends ContainerScreen {
  constructor(game, bes, title = '箱子') {
    if (!Array.isArray(bes)) bes = [bes];
    const rows = bes.length * 3;
    super(game, 'generic_54', 176, 114 + rows * 18, title);
    this.bes = bes; this.be = bes[0]; this.rows = rows;
    bes.forEach((be, h) => {
      for (let r = 0; r < 3; r++) for (let c = 0; c < 9; c++) {
        const i = r * 9 + c;
        this.slots.push({ x: 8 + c * 18, y: 18 + (h * 3 + r) * 18, get: () => be.slots[i], set: (s) => { be.slots[i] = s; }, group: 'container' });
      }
    });
    this.addPlayerSlots(31 + rows * 18, 89 + rows * 18);
    for (const be of bes) game.openChests.add(be.pos.join(','));
  }
  // closing the screen when a half is broken
  owns(be) { return this.bes.includes(be); }
  drawBase(ui) {
    ui.dim(0.6);
    const c = ui.ctx, im = ui.img.generic_54, top = 17 + this.rows * 18, bk = ui.hr('generic_54');
    if (ui.cozy() && ui.img.gui_panel) ui.nine('gui_panel', this.x, this.y, this.gw, this.gh, 8);
    c.drawImage(im, 0, 0, 176 * bk, top * bk, this.x, this.y, 176, top);
    c.drawImage(im, 0, 126 * bk, 176 * bk, 96 * bk, this.x, this.y + top, 176, 96);
    const tc = (ui.cozy() || ui.ore()) ? '#2A2A2E' : '#404040';
    Font.draw(c, this.title, this.x + 8, this.y + (ui.cozy() ? 1 : 6), tc, false);
    if (!ui.themed()) Font.draw(c, '物品栏', this.x + 8, this.y + top + 3, '#404040', false);
  }
  close() {
    for (const be of this.bes) { this.game.markBlockEntity(be); this.game.openChests.delete(be.pos.join(',')); }
    const p = this.be.pos; Sound.chest([p[0] + 0.5, p[1] + 0.5, p[2] + 0.5], false);
  }
}

class FurnaceScreen extends ContainerScreen {
  constructor(game, be) {
    super(game, 'furnace', 176, 166, '熔炉');
    this.be = be;
    this.slots.push({ x: 56, y: 17, get: () => be.input, set: (s) => { be.input = s; }, group: 'container', accept: (st) => !!COOKING[be.kind || 'smelting'][st.id] });
    this.slots.push({ x: 56, y: 53, get: () => be.fuel, set: (s) => { be.fuel = s; }, group: 'container', accept: (st) => fuelValue(st.id) > 0 });
    this.slots.push({ x: 116, y: 35, output: true, get: () => be.output, set: (s) => { be.output = s; }, onTake: (st) => { this.game.onSmeltTake(st, be); be.output = null; } });
    this.addPlayerSlots(84, 142);
  }
  canPlace(s, st) { if (s.output) return false; return !s.accept || s.accept(st); }
  quickMove(s) {
    const st = s.get(); if (!st) return;
    if (s.group === 'main' || s.group === 'hotbar') {
      const tgt = COOKING[this.be.kind || 'smelting'][st.id] ? this.slots[0] : fuelValue(st.id) ? this.slots[1] : null;
      if (tgt) {
        const ts = tgt.get();
        if (!ts) { tgt.set(st); s.set(null); return; }
        if (sameKind(ts, st)) { const k = Math.min(st.count, maxStack(st.id) - ts.count); ts.count += k; st.count -= k; if (!st.count) s.set(null); return; }
      }
    }
    super.quickMove(s);
  }
  drawExtra(ui) {
    const be = this.be, c = ui.ctx;
    if (be.burn > 0) {
      const f = Math.ceil(be.burn / be.burnMax * 13) + 1;
      c.drawImage(ui.img.lit_progress, 0, 14 - f, 14, f, this.x + 56, this.y + 36 + 14 - f, 14, f);
    }
    if (be.cook > 0) {
      const w = Math.ceil(be.cook / (be.cookMax || 200) * 24);
      c.drawImage(ui.img.burn_progress, 0, 0, w, 16, this.x + 79, this.y + 34, w, 16);
    }
    if (!ui.themed()) Font.draw(c, '物品栏', this.x + 8, this.y + 73, '#404040', false);
  }
  close() { this.game.markBlockEntity(this.be); }
}

class CreativeScreen extends ContainerScreen {
  constructor(game) {
    super(game, 'tab_items', 195, 136, null);
    this.tab = 0; this.scroll = 0; this.search = '';
    this.items = [];
    this.trash = null;
    const inv = game.player.inv;
    for (let c = 0; c < 9; c++) this.slots.push({ x: 9 + c * 18, y: 112, get: () => inv.slots[c], set: (s) => { inv.slots[c] = s; }, group: 'hotbar' });
    for (let r = 0; r < 5; r++) for (let c = 0; c < 9; c++) {
      const k = r * 9 + c;
      this.slots.push({ x: 9 + c * 18, y: 18 + r * 18, creative: true, get: () => { const e = this.items[this.scroll * 9 + k]; return e == null ? null : typeof e === 'object' ? { ...e, count: 1 } : { id: e, count: 1 }; }, set: () => { } });
    }
    // 删除物品：物品页有一个（标题行，和 JEI 并排），生存页用底图里已经画在 (173,112) 的那个叉。
    // 原来两页都用代码在 (173,112) 画灰底 + 红叉：物品页压在滚动条槽上，生存页又和底图里的叉错开 5px - 两个叉
    this.trashSlot = { x: 173, y: 112, trash: true, get: () => null, set: () => { } };
    this.itemSlots = this.slots;
    // vanilla's survival inventory tab: armour, offhand, the whole inventory, the player
    const A = ['slot_helmet', 'slot_chestplate', 'slot_leggings', 'slot_boots'];
    this.invSlots = [
      ...[0, 1, 2, 3].map(i => ({ x: 54 + Math.floor(i / 2) * 54, y: 6 + (i % 2) * 27, armorSlot: i, emptyIcon: A[i], max: 1, group: 'armor',
        get: () => inv.slots[36 + i], set: (s) => { inv.slots[36 + i] = s; }, accept: (st) => !!ITEMS[st.id] && ITEMS[st.id].armor && ITEMS[st.id].armor.slot === i })),
      { x: 35, y: 20, emptyIcon: 'slot_shield', group: 'offhand', get: () => inv.slots[40], set: (s) => { inv.slots[40] = s; } },
      ...Array.from({ length: 27 }, (_, k) => ({ x: 9 + (k % 9) * 18, y: 54 + Math.floor(k / 9) * 18, group: 'main', get: () => inv.slots[9 + k], set: (s) => { inv.slots[9 + k] = s; } })),
      ...this.itemSlots.filter(s => s.group === 'hotbar'), this.trashSlot,
    ];
    this.setTab(0);
  }
  tabs() {
    const list = [...CREATIVE_TABS];
    // 原版：选项 → 控制 → 管理员用品标签页：开，且玩家拥有管理员权限（创造 + 作弊/OP 2 级）时才出现
    if (typeof operatorItemsTabOn === 'function' && operatorItemsTabOn(this.game)) list.push({ id: 'op', name: '管理员用品', icon: 'command_block', op: true, items: opTabItems() });
    list.push({ name: '搜索物品', icon: 'compass_search', search: true }, { name: '生存模式物品栏', inv: true });
    return list;
  }
  setTab(t) {
    this.tab = t; this.scroll = 0;
    const tabs = this.tabs();
    this.slots = tabs[t].inv ? this.invSlots : this.itemSlots;
    if (tabs[t].inv) { this.bg = 'tab_inventory'; this.items = []; this.game.ui.hideInput(); return; }
    if (tabs[t].search) {
      this.bg = 'tab_item_search';
      const q = this.search.trim().toLowerCase();
      // (vanilla searches the tooltip: an enchanted book is found by its enchantment's name, a potion by its effect -
      // so the tabs' books and potions are searched too, by what their tooltip says)
      const tabsAll = this.tabs(), opOn = tabsAll.some(t => t.op);
      // OP 物品只从管理员用品标签页进入搜索（已包含各等级/模式/画作变体），普通列表始终排除以免重复或无权限时泄露
      const plain = ITEMS.filter(it => it && !(BLOCKS[it.id] && BLOCKS[it.id].noItem) && !OP_ITEM_KEYS.has(it.key)).map(it => it.id);
      const extra = q ? tabsAll.filter(t => t.items).flatMap(t => t.items.filter(k => typeof k === 'object').map(k => { const { key, ...data } = k; return { id: item(key), count: 1, dmg: 0, ...data }; })) : [];
      const text = (st) => { const it = ITEMS[st.id] || ITEMS[st]; const lines = typeof netItemLines === 'function' && typeof st === 'object' ? netItemLines(st, [{ text: it.cn, color: '#FFFFFF' }]) : [{ text: it.cn }]; return (lines.map(l => l.text).join(' ') + ' ' + it.key + ' ' + (st.e ? st.e.map(e => e[0]).join(' ') : '') + ' ' + (st.pot || '')).toLowerCase(); };
      this.items = [...plain, ...extra].filter(st => !q || text(st).includes(q));
      const u = this.game.ui;
      if (this.x !== undefined) u.showInput(this.x + 82, this.y + 6, 89, 10, this.search, () => { }, { onInput: (v) => { this.search = v; this.setTab(this.tab); }, onEsc: () => u.close(), max: 30 });
    } else {
      this.bg = 'tab_items';
      this.items = tabs[t].items.map(k => { if (typeof k !== 'object') return item(k); const { key, ...data } = k; return { id: item(key), ...data }; });
      this.game.ui.hideInput();
    }
  }
  layout() {
    super.layout();
    // 手机横屏逻辑高约 180：原版页签要占上下各 28，总高 192 会被裁掉；短屏把页签压到 26 高并贴边，仍保留完整 136 高窗口
    this.shortTabs = this.game.ui.h < 192;
    if (this.shortTabs) this.y = Math.floor((this.game.ui.h - this.gh) / 2);
    if (this.tabs()[this.tab].search) this.setTab(this.tab);
  }
  maxScroll() { return Math.max(0, Math.ceil(this.items.length / 9) - 5); }
  wheel(ui, dy) { this.scroll = clamp(this.scroll + Math.sign(dy), 0, this.maxScroll()); }
  // vanilla's tab places: five on top, five below; OP tab at bottom col 5, search at top right, inventory at bottom right
  tabCol(i, tabs) { const t = (tabs || this.tabs())[i] || {}; return t.search || t.inv ? 6 : t.op ? 5 : i % 5; }
  tabTop(i, tabs) { const t = (tabs || this.tabs())[i] || {}; return i < 5 || !!t.search; }
  tabRect(i, tabs) { const ts = tabs || this.tabs(), c = this.tabCol(i, ts), sh = this.shortTabs ? 26 : 30, off = this.shortTabs ? 22 : 28; return { x: this.x + (c === 6 ? 167 : c * 27), y: this.tabTop(i, ts) ? this.y - off : this.y + 132, w: 26, h: sh }; }
  tabSprite(i, sel, tabs) { return 'tab_' + (this.tabTop(i, tabs) ? 'top' : 'bottom') + (sel ? '_selected_' : '_unselected_') + (this.tabCol(i, tabs) + 1); }
  draw(ui) {
    ui.dim(0.6);
    const c = ui.ctx, tabs = this.tabs();
    for (let i = 0; i < tabs.length; i++) if (i !== this.tab) { const r = this.tabRect(i, tabs); ui.sprite(this.tabSprite(i, false, tabs), r.x, r.y, r.w, r.h); }
    const ck0 = ui.hr(this.bg);
    c.drawImage(ui.img[this.bg], 0, 0, 195 * ck0, 136 * ck0, this.x, this.y, 195, 136);
    { const r = this.tabRect(this.tab, tabs); ui.sprite(this.tabSprite(this.tab, true, tabs), r.x, r.y, r.w, r.h); }
    for (let i = 0; i < tabs.length; i++) {
      const r = this.tabRect(i, tabs);
      const icon = tabs[i].search ? item('book') : tabs[i].inv ? item('chest') : item(tabs[i].icon);
      ui.drawItem({ id: icon, count: 1 }, r.x + 5, r.y + (this.shortTabs ? (this.tabTop(i, tabs) ? 6 : 5) : (this.tabTop(i, tabs) ? 9 : 7)));
    }
    if (!tabs[this.tab].inv) Font.draw(c, tabs[this.tab].name, this.x + 8, this.y + 6, '#404040', false);
    // JEI 入口（手机创造模式没有键盘，也能从这里打开配方查询）
    { const jr = { x: this.x + 160, y: this.y + 3, w: 29, h: 11 }, hov = ui.hit(jr);
      c.fillStyle = hov ? '#6C6C6C' : '#454545'; c.fillRect(jr.x, jr.y, jr.w, jr.h);
      Font.center(c, 'JEI', jr.x + jr.w / 2, jr.y + 1, '#FFFFFF'); }
    // scroller
    const ms = this.maxScroll();
    const sy = this.y + 18 + (ms ? Math.round(this.scroll / ms * (112 - 15)) : 0);
    if (!tabs[this.tab].inv) {
      const sk = ui.hr(ms ? 'scroller' : 'scroller_disabled');
      if (sk > 1) ui.nine(ms ? 'scroller' : 'scroller_disabled', this.x + 175, sy, 10, 15, 2);
      else ui.sprite(ms ? 'scroller' : 'scroller_disabled', this.x + 175, sy);
    } else {
      // the player, as in the survival inventory
      const pv = this.game.renderer.playerPreview(this.game, ui, this.x + 73, this.y + 6, 32, 43);
      if (pv) { c.imageSmoothingEnabled = true; c.drawImage(pv, this.x + 73, this.y + 6, 32, 43); c.imageSmoothingEnabled = false; }
    }
    // 删除物品：物品页在标题行画一个小叉（不压滚动条），生存页有底图自带的叉，这里不再画第二个
    if (!tabs[this.tab].inv) {
      const tr = this.trashBtn = { x: this.x + 141, y: this.y + 3, w: 14, h: 11 }, hov = ui.hit(tr);
      c.fillStyle = hov ? '#9B3434' : '#5A2323'; c.fillRect(tr.x, tr.y, tr.w, tr.h);
      Font.center(c, 'X', tr.x + tr.w / 2, tr.y + 1, '#FF9090');
    } else this.trashBtn = null;
    this.drawSlots(ui);
    for (let i = 0; i < tabs.length; i++) if (ui.hit(this.tabRect(i, tabs))) ui.tooltip([{ text: tabs[i].name }], ui.mouse.x, ui.mouse.y);
  }
  drawSlots(ui) {
    const hov = this.slotAt(ui.mouse.x, ui.mouse.y);
    for (const s of this.slots) {
      if (s.trash) continue;
      if (!s.get() && s.emptyIcon) { ui.ctx.globalAlpha = 0.6; ui.sprite(s.emptyIcon, this.x + s.x, this.y + s.y); ui.ctx.globalAlpha = 1; }
      ui.drawItem(s.get(), this.x + s.x, this.y + s.y);
      if (s === hov) { ui.ctx.fillStyle = 'rgba(255,255,255,0.5)'; ui.ctx.fillRect(this.x + s.x, this.y + s.y, 16, 16); }
    }
    if (hov && hov.get() && !ui.cursor) ui.tooltip(ui.tipLines(hov.get()), ui.mouse.x, ui.mouse.y);
  }
  mouseDown(ui, mx, my, button, shift) {
    if (ui.hit({ x: this.x + 160, y: this.y + 3, w: 29, h: 11 }, mx, my)) { ui.open(new JEIScreen(this.game)); return; }
    const tabs = this.tabs();
    for (let i = 0; i < tabs.length; i++) if (ui.hit(this.tabRect(i, tabs), mx, my)) { this.setTab(i); Sound.click(); return; }
    if (this.trashBtn && ui.hit(this.trashBtn, mx, my)) { if (ui.cursor) ui.cursor = null; else this.game.player.inv.slots.fill(null, 0, 36); return; }
    if (!tabs[this.tab].inv && mx >= this.x + 175 && mx < this.x + 187 && my >= this.y + 18 && my < this.y + 130) { this.scrolling = true; this.mouseMove(ui, mx, my); return; }
    const s = this.slotAt(mx, my);
    if (s && s.trash) { if (ui.cursor) ui.cursor = null; else if (shift) this.game.player.inv.slots.fill(null, 0, 36); return; }
    if (s && s.creative) {
      const st = s.get();
      if (ui.cursor) { ui.cursor = null; return; }
      if (!st) return;
      if (shift) { const inv = this.game.player.inv; const i = inv.slots.findIndex((x, j) => j < 9 && !x); inv.slots[i >= 0 ? i : inv.sel] = { ...st, count: maxStack(st.id), dmg: 0 }; return; }
      ui.cursor = { ...st, count: button === 2 ? 1 : maxStack(st.id), dmg: 0 };
      return;
    }
    if (s && button === 1 && s.get()) { ui.cursor = { ...s.get(), count: maxStack(s.get().id) }; return; }
    super.mouseDown(ui, mx, my, button, shift);
  }
  mouseMove(ui, mx, my) {
    if (this.scrolling && ui.mouse.down) { const ms = this.maxScroll(); this.scroll = clamp(Math.round((my - this.y - 18 - 7.5) / (112 - 15) * ms), 0, ms); return; }
    super.mouseMove(ui, mx, my);
  }
  mouseUp(ui, mx, my, b) { this.scrolling = false; super.mouseUp(ui, mx, my, b); }
  quickMove(s) { if (this.tabs()[this.tab].inv) return super.quickMove(s); if (s.group === 'hotbar') s.set(null); }
  outside(mx, my) { return super.outside(mx, my) && my > this.y - 28 && my < this.y + 164; }
  key(ui, ev) { if (this.tabs()[this.tab].search && document.activeElement === ui.input) return true; return super.key(ui, ev); }
}

// ---------------------------------------------------------------------------
// Menu screens (buttons & sliders)
// ---------------------------------------------------------------------------
class MenuScreen {
  constructor(game, title) { this.game = game; this.title = title; this.widgets = []; this.bgDim = 0.5; this.blurBg = true; }
  layout() { }
  draw(ui) {
    // One missing drawing resource must not take the whole menu with it. Before this, a throw in drawExtra (a
    // logo image that had not decoded, a video frame without dimensions) left only the panorama behind: no logo,
    // no buttons, and on a loading screen no "正在下载地形" either. Each part is now drawn on its own.
    try {
      if (this.blurBg) ui.menuBackground(); else if (this.bgDirt) this.drawDirt(ui); else if (this.bgDim) ui.dim(this.bgDim);
    } catch (e) {
      try { ui.ctx.fillStyle = '#1b2633'; ui.ctx.fillRect(0, 0, ui.w, ui.h); } catch (_) { }
      try { this.game.reportError && this.game.reportError('菜单背景', e, true); } catch (_) { }
    }
    if (this.title) {
      try { Font.center(ui.ctx, this.title, ui.w / 2, this.titleY ?? 30, '#FFFFFF'); }
      catch (e) { try { this.game.reportError && this.game.reportError('菜单标题', e, true); } catch (_) { } }
    }
    if (this.drawExtra) {
      try { this.drawExtra(ui); }
      catch (e) {
        try { this.game.reportError && this.game.reportError('菜单内容', e, true); } catch (_) { }
        try { window.__uiError = String(e && e.message || e); } catch (_) { }
      }
    }
    for (const w of this.widgets) {
      try {
        if (w.slider) ui.slider(w); else if (w.text) Font.center(ui.ctx, typeof w.text === 'function' ? w.text() : w.text, w.x, w.y, w.color || '#FFFFFF'); else ui.button(w);
      } catch (e) {
        try { this.game.reportError && this.game.reportError('按钮绘制', e, true); } catch (_) { }
        this.fallbackWidget(ui, w);
      }
    }
    for (const w of this.widgets) if (w.tip && ui.hit(w)) { try { ui.tooltip(w.tip.map(t => ({ text: t })), ui.mouse.x, ui.mouse.y); } catch (e) { } }
  }
  // Last-resort button when the texture atlas is missing a piece: still clickable, still readable.
  fallbackWidget(ui, w) {
    if (!w || w.slider || w.text || typeof w.x !== 'number') return;
    const c = ui.ctx, label = typeof w.label === 'function' ? w.label() : w.label;
    const k = w.icon ? '' : String(label == null ? '' : label);
    c.fillStyle = w.enabled === false ? 'rgba(70,70,70,0.85)' : 'rgba(40,40,40,0.82)';
    c.fillRect(w.x, w.y, w.w, w.h);
    c.strokeStyle = '#A0A0A0'; c.lineWidth = 1; c.strokeRect(w.x + 0.5, w.y + 0.5, w.w - 1, w.h - 1);
    if (k) {
      try { Font.center(c, k, w.x + w.w / 2, w.y + (w.h - 8) / 2, w.enabled === false ? '#A0A0A0' : '#FFFFFF'); }
      catch (e) { try { c.fillStyle = '#FFFFFF'; c.font = '8px monospace'; c.textAlign = 'center'; c.fillText(k, w.x + w.w / 2, w.y + w.h / 2 + 3); c.textAlign = 'left'; } catch (_) { } }
    }
  }
  drawDirt(ui) {
    const r = this.game.renderer;
    if (!ui.dirtTile) {
      const t = ui.dirtTile = document.createElement('canvas'); t.width = 32; t.height = 32;
      const x = t.getContext('2d'); x.imageSmoothingEnabled = false;
      x.drawImage(r.stripCanvas, ...r.tileXY(T('dirt')), 16, 16, 0, 0, 32, 32);
      x.fillStyle = 'rgba(0,0,0,0.75)'; x.fillRect(0, 0, 32, 32);
    }
    ui.tiled(ui.dirtTile, 'dirt', 0, 0, ui.w, ui.h); // (no pattern fill on the screen: UI.tiled)
  }
  mouseDown(ui, mx, my, button) {
    if (button !== 0) return;
    for (const w of this.widgets) {
      if (w.slider && w.enabled === false) continue;
      if (w.slider && ui.hit(w, mx, my)) { this.dragging = w; this.mouseMove(ui, mx, my); Sound.click(); return; }
      if (!w.slider && !w.text && w.enabled !== false && ui.hit(w, mx, my)) { Sound.init(); Sound.click(); try { w.onClick(); } catch (e) { this.game.reportError && this.game.reportError('按钮', e, true); } return; }
    }
  }
  mouseMove(ui, mx) {
    if (this.dragging && ui.mouse.down) { const w = this.dragging; w.value = clamp((mx - w.x - 4) / (w.w - 8), 0, 1); w.onChange(w.value); }
  }
  mouseUp() { this.dragging = null; }
  key(ui, ev) { if (ev.key === 'Escape' && this.onEsc) { this.onEsc(); return true; } return false; }
}

// Choose concrete ingredient ids for a recipe given available counts; returns per-grid-slot list or null
function planRecipe(r, avail, size) {
  const left = new Map(avail);
  const take = (opts) => {
    let best = -1, bestN = 0;
    for (const id of opts) { const n = left.get(id) || 0; if (n > bestN) { best = id; bestN = n; } }
    if (best < 0) return null;
    left.set(best, bestN - 1);
    return { id: best };
  };
  const out = new Array(size * size).fill(null);
  if (r.type === 'shaped') {
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      const ch = r.pattern[y][x];
      if (ch === ' ' || ch === undefined) continue;
      const t = take(r.keys[ch]); if (!t) return null;
      out[y * size + x] = t;
    }
  } else {
    for (let i = 0; i < r.ing.length; i++) { const t = take(r.ing[i]); if (!t) return null; out[i] = t; }
  }
  return out;
}
