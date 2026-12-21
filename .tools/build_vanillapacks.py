#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 Mojang 官方资源索引的 programmer_art.zip / high_contrast.zip
生成网页版内置材质包数据 js/vanillapacks.js。
- Programmer Art：把官方经典方块/物品贴图按当前 ASSETS.tiles 映射成封面涂鸦（overlay）
- High Contrast & Programmer Art：把官方 GUI 贴图映射到 ASSETS.images 的键，供界面实时覆盖
"""
import base64, io, json, os, re, sys, zipfile
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, 'js', 'assets.js')
OUT = os.path.join(ROOT, 'js', 'vanillapacks.js')
REF_DIR = os.environ.get('VANILLA_PACK_REF', os.path.join(os.path.dirname(ROOT), '_tests', 'refpacks'))
REF_DIR = os.path.abspath(REF_DIR)

def data_url(data, mime='image/png'):
    return 'data:%s;base64,%s' % (mime, base64.b64encode(data).decode('ascii'))

def load_assets():
    s = open(ASSETS, encoding='utf-8').read()
    return json.loads(re.search(r'window\.ASSETS = (\{.*\});', s, re.S).group(1))

ASSETS_D = load_assets()
TILES = ASSETS_D['tiles']
COLS = ASSETS_D['cols']
BASE_STRIP = Image.open(io.BytesIO(base64.b64decode(ASSETS_D['strip'].split(',', 1)[1]))).convert('RGBA')

WOOD = 'oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|pale_oak'
COLOR = 'white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black'
LEGACY = {
    'grass_top': 'grass_block_top', 'grass_side': 'grass_block_side', 'grass_side_overlay': 'grass_block_side_overlay',
    'grass_side_snowed': 'grass_block_snow', 'grass_path_top': 'dirt_path_top', 'grass_path_side': 'dirt_path_side',
    'brick_block': 'bricks', 'nether_brick': 'nether_bricks', 'stonebrick': 'stone_bricks',
    'stone_slab': 'smooth_stone_slab', 'hard_clay': 'terracotta', 'log': 'oak_log', 'log_top': 'oak_log_top',
    'planks': 'oak_planks', 'sapling': 'oak_sapling', 'wool': 'white_wool', 'water': 'water_still', 'lava': 'lava_still',
    'fire': 'fire_0',
}
def alias(name):
    if name in LEGACY: return LEGACY[name]
    m = re.match(r'^(planks|log|log_top|leaves|sapling|slab|stairs|fence|fence_gate|door|trapdoor|button|pressure_plate|sign|boat|wood|stripped_log|stripped_wood|stem|stem_top|hyphae|hyphae_top)_(' + WOOD + r')$', name)
    if m: return m.group(2) + '_' + m.group(1)
    m = re.match(r'^(wool|concrete|concrete_powder|terracotta|stained_glass|stained_glass_pane|carpet|banner|glazed_terracotta|shulker_box)_(' + COLOR + r')$', name)
    if m: return m.group(2) + '_' + m.group(1)
    return name

def tile_of(path):
    m = re.match(r'assets/minecraft/textures/(blocks?|items?)/(.+)\.png$', path, re.I)
    if not m: return -1
    kind = m.group(1).lower().startswith('item')
    base = m.group(2).split('/')[-1]
    if kind:
        return TILES.get('i_' + base, -1)
    k = TILES.get(base)
    if k is None: k = TILES.get(alias(base))
    if k is None:
        pre = re.sub(r'_(top|side|bottom|front|end|inner|outer|overlay)$', '', base, flags=re.I)
        if pre != base: k = TILES.get(pre)
    return -1 if k is None else k

HC_GUI = {
    'gui/footer_separator.png': ['footer_sep'],
    'gui/header_separator.png': ['header_sep'],
    'gui/inworld_footer_separator.png': ['inworld_footer_sep'],
    'gui/inworld_header_separator.png': ['inworld_header_sep'],
    'gui/inworld_menu_background.png': ['options_bg'],
    'gui/inworld_menu_list_background.png': ['inworld_list_bg'],
    'gui/menu_background.png': ['menu_bg'],
    'gui/menu_list_background.png': ['menu_list_bg'],
    'gui/tab_header_background.png': ['tab_header_bg'],
    'gui/sprites/container/bundle/slot_background.png': ['bundle_slot_background'],
    'gui/sprites/container/bundle/slot_highlight_back.png': ['bundle_slot_highlight_back'],
    'gui/sprites/friends/toast_background.png': ['toast'],
    'gui/sprites/icon/accessibility.png': ['icon_accessibility'],
    'gui/sprites/icon/language.png': ['icon_language'],
    'gui/sprites/widget/button.png': ['button'],
    'gui/sprites/widget/button_disabled.png': ['button_dis'],
    'gui/sprites/widget/button_highlighted.png': ['button_hl'],
    'gui/sprites/widget/slider.png': ['slider'],
    'gui/sprites/widget/slider_handle.png': ['slider_handle'],
    'gui/sprites/widget/slider_handle_highlighted.png': ['slider_handle_hl'],
    'gui/sprites/widget/tab.png': ['tab'],
    'gui/sprites/widget/tab_highlighted.png': ['tab_hl'],
    'gui/sprites/widget/tab_selected.png': ['tab_sel'],
    'gui/sprites/widget/tab_selected_highlighted.png': ['tab_sel_hl'],
    'misc/credits_vignette.png': ['vignette'],
}

PA_GUI = {
    'gui/footer_separator.png': ['footer_sep', 'inworld_footer_sep'],
    'gui/header_separator.png': ['header_sep', 'inworld_header_sep'],
    'gui/inworld_menu_background.png': ['options_bg'],
    'gui/inworld_menu_list_background.png': ['inworld_list_bg'],
    'gui/menu_background.png': ['menu_bg'],
    'gui/menu_list_background.png': ['menu_list_bg'],
    'gui/tab_header_background.png': ['tab_header_bg'],
    'gui/sprites/hud/armor_empty.png': ['armor_empty'],
    'gui/sprites/hud/armor_half.png': ['armor_half'],
    'gui/sprites/recipe_book/button.png': ['rb_button'],
    'gui/sprites/recipe_book/button_highlighted.png': ['rb_button_hl'],
    'gui/sprites/widget/button_highlighted.png': ['button_hl'],
    'gui/sprites/widget/slider_handle_highlighted.png': ['slider_handle_hl'],
    'gui/sprites/widget/tab.png': ['tab'],
    'gui/sprites/widget/tab_highlighted.png': ['tab_hl'],
    'gui/sprites/widget/tab_selected.png': ['tab_sel'],
    'gui/sprites/widget/tab_selected_highlighted.png': ['tab_sel_hl'],
    'gui/container/anvil.png': ['gui_anvil'],
    'gui/sprites/container/slot/horse_armor.png': ['slot_horse_armor'],
    'gui/sprites/container/slot/lapis_lazuli.png': ['slot_lapis_lazuli'],
    'gui/sprites/container/slot/potion.png': ['slot_potion'],
    'gui/sprites/container/slot/saddle.png': ['slot_saddle'],
}

def read_icon(z):
    try:
        return data_url(z.read('pack.png'), 'image/png')
    except KeyError:
        return ''

BASE_PATH_KEYS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'vanilla_base_images.json'), encoding='utf-8'))

def build_gui_images(z, mapping):
    out = {}
    names = set(z.namelist())
    for base_map, override in ((BASE_PATH_KEYS, False), (mapping, True)):
        for rel, keys in base_map.items():
            full = 'assets/minecraft/textures/' + rel
            if full not in names: continue
            u = data_url(z.read(full), 'image/png')
            for k in keys:
                if k in ASSETS_D['images'] and (override or k not in out):
                    out[k] = u
    return out

def build_programmer_overlay(z):
    ov = Image.new('RGBA', BASE_STRIP.size, (0, 0, 0, 0))
    matched = 0
    seen_tiles = {}
    for n in z.namelist():
        if not n.endswith('.png'): continue
        k = tile_of(n)
        if k < 0: continue
        try:
            im = Image.open(io.BytesIO(z.read(n))).convert('RGBA')
        except Exception:
            continue
        sw = im.width
        sh = im.width if im.height > im.width else im.height
        frame = im.crop((0, 0, sw, sh))
        if frame.size != (16, 16):
            frame = frame.resize((16, 16), Image.Resampling.NEAREST)
        x, y = (k % COLS) * 16, (k // COLS) * 16
        ov.paste(frame, (x, y))
        matched += 1
        seen_tiles[k] = n
    buf = io.BytesIO()
    try:
        ov.save(buf, 'WEBP', lossless=True, method=6)
        mime = 'image/webp'
        raw = buf.getvalue()
    except Exception:
        buf = io.BytesIO(); ov.save(buf, 'PNG', optimize=True); mime = 'image/png'; raw = buf.getvalue()
    return data_url(raw, mime), matched, len(seen_tiles)

def main():
    pa_path = os.path.join(REF_DIR, 'programmer_art.zip')
    hc_path = os.path.join(REF_DIR, 'high_contrast.zip')
    if not (os.path.exists(pa_path) and os.path.exists(hc_path)):
        raise SystemExit('缺少官方材质包参考文件：%s / %s' % (pa_path, hc_path))
    zpa = zipfile.ZipFile(pa_path)
    zhc = zipfile.ZipFile(hc_path)
    pa_overlay, pa_files, pa_tiles = build_programmer_overlay(zpa)
    pa_imgs = build_gui_images(zpa, PA_GUI)
    hc_imgs = build_gui_images(zhc, HC_GUI)
    packs = [
        {
            'id': 'builtin:programmer_art', 'title': 'Programmer Art', 'version': '原版内置',
            'desc': 'Minecraft 经典旧版材质包，将方块、物品和界面恢复为旧版外观。',
            'builtin': True, 'enabled': False, 'overlay': pa_overlay, 'count': pa_files,
            'size': os.path.getsize(pa_path), 'iconData': read_icon(zpa), 'images': pa_imgs,
            'tilesMatched': pa_tiles,
        },
        {
            'id': 'builtin:high_contrast', 'title': 'High Contrast', 'version': '原版内置',
            'desc': 'Minecraft 高对比度材质包，增强按钮、标签页、背景和界面图标的对比度。',
            'builtin': True, 'enabled': False, 'overlay': None, 'count': len(hc_imgs),
            'size': os.path.getsize(hc_path), 'iconData': read_icon(zhc), 'images': hc_imgs,
        },
    ]
    js = '/* 原版内置材质包数据：Programmer Art / High Contrast（由 .tools/build_vanillapacks.py 生成） */\n'
    js += 'window.VANILLA_PACKS = ' + json.dumps(packs, ensure_ascii=False, separators=(',', ':')) + ';\n'
    open(OUT, 'w', encoding='utf-8').write(js)
    print('wrote', OUT, os.path.getsize(OUT), 'bytes')
    print('programmer_art:', 'textures', pa_files, 'tiles', pa_tiles, 'gui', len(pa_imgs), 'overlay', len(pa_overlay))
    print('high_contrast:', 'gui', len(hc_imgs), 'pack bytes', os.path.getsize(hc_path))

if __name__ == '__main__':
    main()
