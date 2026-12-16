#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# Builds js/font_ext.js (Unifont glyph atlas for non-CJK extended characters) and
# js/lang_data.js (multi-language dictionaries) from /tmp/i18n_build/out/*.json.
import os, sys, json, base64, io, unicodedata, re
from PIL import Image, ImageDraw, ImageFont
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT = '/tmp/i18n_build/out'
LANGS = ['en_us','ja_jp','ko_kr','de_de','fr_fr','es_es','pt_br','it_it','ru_ru','pl_pl','nl_nl','tr_tr','uk_ua','vi_vn','id_id']
LABELS = ['简体中文 (中国大陆)','繁體中文 (台灣)','English (United States)','日本語 (日本)','한국어 (대한민국)','Deutsch (Deutschland)','Français (France)','Español (España)','Português (Brasil)','Italiano (Italia)','Русский (Россия)','Polski (Polska)','Nederlands (Nederland)','Türkçe (Türkiye)','Українська (Україна)','Tiếng Việt (Việt Nam)','Bahasa Indonesia (Indonesia)']
# load base font
s = open(os.path.join(ROOT, 'js/font.js'), encoding='utf-8').read()
F = json.loads(s[s.index('{'):s.rindex('}')+1])
base = set(F['chars'])
# load translations
data = {}
for l in LANGS:
    p = os.path.join(OUT, l + '.json')
    data[l] = json.load(open(p, encoding='utf-8')) if os.path.exists(p) else {}
sys.path.insert(0, os.path.join(ROOT, '.tools'))
import i18n_overrides as OVR
keys = sorted(set().union(*[set(d.keys()) for d in data.values()]))
print('lang keys', len(keys), {l: len(data[l]) for l in LANGS})
# Official vanilla entries always win over the offline NLLB output for strings that match zh_cn exactly
VAN = {l: json.load(open('/tmp/mclang/%s.json' % l, encoding='utf-8')) for l in ['zh_cn', 'en_us'] + LANGS}
ZH = VAN['zh_cn']; REV = {}
PRI = ['item.minecraft.','block.minecraft.','entity.minecraft.','item.modifiers.','enchantment.minecraft.','effect.minecraft.','biome.minecraft.','advancements.','subtitles.','options.','menu.','container.','gui.','death.','commands.','key.','category.','gamerule.','difficulty.','merchant.','mount.','stat.','tooltip.','inventory.','sleep.','demo.','disconnect.','multiplayer.','chat.','soundCategory.','controls.','resourcepack.','connect.','build.','book.','filled_map.','sign.','itemGroup.','color.','language.','addServer.','selectWorld.','createWorld.','gameMode.','tutorial.','advMode.','argument.','block.','entity.','effect.','enchantment.','potion.','record.']
def _prio(k):
    for i, p in enumerate(PRI):
        if k.startswith(p): return i
    return len(PRI)
for k in sorted(ZH, key=_prio):
    v = ZH[k]
    if isinstance(v, str): REV.setdefault(v, []).append(k)
def van_val(l, ks):
    for k in ks:
        val = VAN[l].get(k) or VAN['en_us'].get(k)
        if val: return val
    return None
def strip_end(v):
    v = v.rstrip()
    while v.endswith('...') or v.endswith('…'): v = v[:-3 if v.endswith('...') else -1].rstrip()
    return v
def suffix_for(l, suf):
    if suf == '…': return '…' if l == 'ja_jp' else '...'
    if suf in ('：', ':'): return '：' if l == 'ja_jp' else ': '
    if suf == '：+': return '：+' if l == 'ja_jp' else ': +'
    return ''
fixed = 0
for l in LANGS:
    for src_s in list(keys):
        # 1) exact vanilla
        ks = REV.get(src_s)
        val = van_val(l, ks) if ks else None
        # 2) vanilla term + trailing punctuation (e.g. 渲染距离： -> Render Distance: )
        if val is None:
            for suf in ('…', '：', ':'):
                if src_s.endswith(suf) and len(src_s) > len(suf):
                    st = src_s[:-len(suf)]
                    if st in REV:
                        v = van_val(l, REV[st])
                        if v: val = strip_end(v) + suffix_for(l, suf)
                        break
        # 3) curated synonym -> vanilla key (with optional punctuation)
        if val is None:
            if src_s in OVR.TERM_KEYS:
                v = van_val(l, [OVR.TERM_KEYS[src_s]])
                if v: val = v
            else:
                for suf in ('…', '：', ':'):
                    if src_s.endswith(suf) and src_s[:-len(suf)] in OVR.TERM_KEYS:
                        v = van_val(l, [OVR.TERM_KEYS[src_s[:-len(suf)]]])
                        if v: val = strip_end(v) + suffix_for(l, suf)
                        break
        if val is not None and data[l].get(src_s) != val:
            data[l][src_s] = val; fixed += 1
# 4) hand-curated overrides for custom UI labels
allkeys = set(keys) | set(OVR.TERM_KEYS)
for src_s, row in OVR.OV.items():
    allkeys.add(src_s)
    for i, l in enumerate(OVR.LANGS15):
        data[l][src_s] = row[i]
keys = sorted(allkeys)
print('vanilla/term/override entries applied; total keys', len(keys), 'fixed', fixed)
# build lang_data.js
obj = {'keys': keys, 'langs': {l: [data[l].get(k) for k in keys] for l in LANGS}}
txt = json.dumps(obj, ensure_ascii=False, separators=(',', ':')).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
open(os.path.join(ROOT, 'js/lang_data.js'), 'w', encoding='utf-8').write('// Auto-generated multi-language dictionary: vanilla 26.3 language files + custom UI translations.\n// Simplified Chinese is source text; Traditional Chinese uses window.LANG_S2T. Keys = source strings.\nwindow.LANG_DATA = ' + txt + ';\n')
print('lang_data.js', len(txt))
# collect extra glyphs
need = set()
for lb in LABELS: need.update(lb)
need.add('✓')
for l in LANGS:
    for v in data[l].values():
        if v: need.update(v)
for k in keys: need.update(k)
# Traditional Chinese glyphs used by window.LANG_S2T (the s2t table lives in js/ui.js)
uisrc = open(os.path.join(ROOT, 'js/ui.js'), encoding='utf-8').read()
m = re.search(r'window\.LANG_S2T = (\{.*?\});', uisrc, re.S)
if m:
    s2t = json.loads(m.group(1))
    for k, v in s2t.items(): need.add(k); need.add(v)
skip_cat = {'Mn','Me','Cf'}
chars = []
for ch in sorted(need):
    cp = ord(ch)
    if ch in base: continue
    if cp < 32 or ch in '\u200b\u200d\ufe0e\ufe0f\u00a0': continue
    if cp > 0xFFFF: continue  # emoji etc are handled by window.EMOJI
    if unicodedata.category(ch) in skip_cat: continue
    chars.append(ch)
print('extra glyphs', len(chars), ''.join(chars[:80]))
# rasterize
fnt = ImageFont.truetype('/usr/share/fonts/truetype/unifont/unifont.ttf', 16)
cell = 16; cols = 64
rows = (len(chars) + cols - 1) // cols
im = Image.new('RGBA', (cols * cell, max(1, rows) * cell), (255, 255, 255, 0))
d = ImageDraw.Draw(im)
adv = []
for i, ch in enumerate(chars):
    x = (i % cols) * cell; y = (i // cols) * cell
    d.text((x, y), ch, font=fnt, fill=(255, 255, 255, 255))
    gl = fnt.getlength(ch)
    adv.append(12 if gl <= 9 else 18)
buf = io.BytesIO(); im.save(buf, 'PNG', optimize=True)
b64 = base64.b64encode(buf.getvalue()).decode('ascii')
fo = {'cell': cell, 'cols': cols, 'ascent': F.get('ascent', 14), 'chars': ''.join(chars), 'adv': adv, 'img': 'data:image/png;base64,' + b64}
open(os.path.join(ROOT, 'js/font_ext.js'), 'w', encoding='utf-8').write('// Auto-generated: Unifont atlas for extended glyphs missing from font.js (Cyrillic, kana, hangul, accented Latin...).\nwindow.FONT_EXT = ' + json.dumps(fo, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('font_ext.js', len(chars), 'chars', cols * cell, 'x', max(1, rows) * cell, 'b64', len(b64))
