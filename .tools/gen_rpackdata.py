#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 js/rpackdata.js：原版贴图路径 -> 界面贴图键 映射 + 原版模型父模板（供资源包导入完整还原使用）。"""
import json, re, os, zipfile, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JAR = os.path.join(os.path.dirname(ROOT), 'jar_ref', 'v26', 'c263.jar')
keys = json.load(open('/tmp/imgkeys.json')) if os.path.exists('/tmp/imgkeys.json') else []
if not keys:
    # keep an embedded fallback list extracted from assets.js images keys
    import subprocess
    keys = json.loads(subprocess.check_output(['node','-e',"const fs=require('fs'),w={};eval(fs.readFileSync('js/assets.js','utf8'));console.log(JSON.stringify(Object.keys(w.ASSETS.images)))"],cwd=ROOT))
K = set(keys)
z = zipfile.ZipFile(JAR)
paths = [n[len('assets/minecraft/textures/'):] for n in z.namelist() if n.startswith('assets/minecraft/textures/') and not n.endswith('/')]
P = set(paths)
M = {}
def add(p, *ks):
    if p not in P: return
    a = M.setdefault(p, [])
    for k in ks:
        if k in K and k not in a: a.append(k)
# HUD hearts
for p in paths:
    m = re.match(r'gui/sprites/hud/heart/(.+)\.png$', p)
    if m:
        r = m.group(1); ks = ['heart_' + r]
        if r.startswith('poisoned_'): ks.append('heart_poison_' + r[len('poisoned_'):])
        if r.endswith('_blinking'):
            base = r[:-9]; ks.append('heart_' + base + '_blink')
            if base.startswith('poisoned_'): ks.append('heart_poison_' + base[len('poisoned_'):] + '_blink')
        add(p, *ks)
hud = {'hotbar':'hotbar','hotbar_selection':'hotbar_sel','hotbar_offhand_left':'hotbar_offhand_left','hotbar_offhand_right':'hotbar_offhand_left','crosshair':'crosshair',
 'air':'air','air_bursting':'air_bursting','air_empty':'air_empty','armor_empty':'armor_empty','armor_full':'armor_full','armor_half':'armor_half',
 'food_empty':'food_empty','food_empty_hunger':'food_empty_hunger','food_full':'food_full','food_full_hunger':'food_full_hunger','food_half':'food_half','food_half_hunger':'food_half_hunger',
 'experience_bar_background':'xp_bg','experience_bar_progress':'xp_fg','crosshair_attack_indicator_background':'attack_bg','crosshair_attack_indicator_progress':'attack_progress','crosshair_attack_indicator_full':'attack_full',
 'hotbar_attack_indicator_background':'attack_bg','hotbar_attack_indicator_progress':'attack_progress','jump_bar_background':'jump_bar_bg','jump_bar_progress':'jump_bar_progress','jump_bar_cooldown':'jump_bar_cooldown',
 'effect_background':'effect_bg','effect_background_ambient':'effect_bg_ambient'}
for n,k in hud.items(): add('gui/sprites/hud/'+n+'.png', k)
# widgets
w = {'button':'button','button_highlighted':'button_hl','button_disabled':'button_dis','slider':'slider','slider_handle':'slider_handle','slider_handle_highlighted':'slider_handle_hl',
 'text_field':'text_field','text_field_highlighted':'text_field_hl','tab':'tab','tab_highlighted':'tab_hl','tab_selected':'tab_sel','tab_selected_highlighted':'tab_sel_hl','scroller':'scroller','scroller_background':'wscroller_bg'}
for n,k in w.items(): add('gui/sprites/widget/'+n+'.png', k)
add('gui/sprites/widget/scroller.png','wscroller')
add('gui/sprites/widget/page_forward.png','widget_page_forward','rb_page_forward'); add('gui/sprites/widget/page_forward_highlighted.png','widget_page_forward_highlighted','rb_page_forward_hl')
add('gui/sprites/widget/page_backward.png','widget_page_backward','rb_page_backward'); add('gui/sprites/widget/page_backward_highlighted.png','widget_page_backward_highlighted','rb_page_backward_hl')
for n,k in {'button':'rb_button','button_highlighted':'rb_button_hl','slot_craftable':'rb_slot_craftable','slot_uncraftable':'rb_slot_uncraftable','slot_many_craftable':'rb_slot_many_craftable','slot_many_uncraftable':'rb_slot_many_uncraftable',
 'filter_enabled':'rb_filter_enabled','filter_enabled_highlighted':'rb_filter_enabled_hl','filter_disabled':'rb_filter_disabled','filter_disabled_highlighted':'rb_filter_disabled_hl',
 'page_forward':'rb_page_forward','page_forward_highlighted':'rb_page_forward_hl','page_backward':'rb_page_backward','page_backward_highlighted':'rb_page_backward_hl','tab':'rb_tab','tab_selected':'rb_tab_selected'}.items():
    add('gui/sprites/recipe_book/'+n+'.png', k)
# containers
for n in ['inventory','crafting_table','furnace','generic_54']: add('gui/container/'+n+'.png', n)
add('gui/container/villager.png','villager_gui')
for n in ['anvil','beacon','brewing_stand','cartography_table','crafter','dispenser','enchanting_table','grindstone','hopper','horse','loom','shulker_box','smithing','stonecutter']:
    add('gui/container/'+n+'.png','gui_'+n)
for n in ['tab_items','tab_item_search','tab_inventory','scroller','scroller_disabled']: add('gui/container/creative_inventory/'+n+'.png', n)
for i in range(1,8):
    for pos in ['top','bottom']:
        for st in ['selected','unselected']: add(f'gui/sprites/container/creative_inventory/tab_{pos}_{st}_{i}.png', f'tab_{pos}_{st}_{i}')
for p in paths:
    m = re.match(r'gui/sprites/container/([^/]+)/(.+)\.png$', p)
    if not m: continue
    g, r = m.groups()
    if g == 'slot': add(p, 'slot_'+r, 'slot_frame' if r == 'slot' else '')
    elif g in ('anvil','beacon','brewing_stand','bundle','cartography_table','crafter','enchanting_table','grindstone','horse','loom','smithing','stonecutter'): add(p, g+'_'+r)
    elif g == 'furnace':
        if r == 'burn_progress': add(p,'burn_progress')
        elif r == 'lit_progress': add(p,'lit_progress')
    elif g == 'inventory':
        if r == 'effect_background': add(p,'effect_bg')
        elif r == 'effect_background_ambient': add(p,'effect_bg_ambient')
    elif g == 'creative_inventory' and r in ('scroller','scroller_disabled'): add(p, r)
    elif g == 'villager':
        vm = {'out_of_stock':'out_of_stock','trade_arrow':'trade_arrow','trade_arrow_out_of_stock':'trade_arrow_out','experience_bar_background':'vxp_bg','experience_bar_current':'vxp_cur','experience_bar_result':'vxp_res','scroller':'v_scroller','scroller_disabled':'v_scroller_dis'}
        if r in vm: add(p, vm[r])
# generic gui
for n,k in {'menu_background':'menu_bg','inworld_menu_background':'options_bg','menu_list_background':'menu_list_bg','inworld_menu_list_background':'inworld_list_bg',
 'header_separator':'header_sep','inworld_header_separator':'inworld_header_sep','footer_separator':'footer_sep','inworld_footer_separator':'inworld_footer_sep','recipe_book':'recipe_book','book':'book_gui','tab_header_background':'tab_header_bg'}.items():
    add('gui/'+n+'.png', k)
add('gui/inworld_menu_background.png','menu_bg'); add('gui/sprites/container/slot.png','slot_frame')
# misc sprites
for n,k in {'nausea':'nausea','powder_snow_outline':'powder_snow_outline','pumpkinblur':'pumpkinblur','shadow':'shadow','spyglass_scope':'spyglass_scope','underwater':'underwater','vignette':'vignette','unknown_server':'unknown_server'}.items(): add('misc/'+n+'.png', k)
# icons / server list / boss bars
add('gui/sprites/icon/language.png','icon_language'); add('gui/sprites/icon/accessibility.png','icon_accessibility')
add('gui/sprites/server_list/join.png','wl_join'); add('gui/sprites/server_list/join_highlighted.png','wl_join_hl')
for n,k in {'red_background':'boss_bg','red_progress':'boss_fg','notched_10_background':'boss_n10_bg','notched_10_progress':'boss_n10_fg'}.items(): add('gui/sprites/boss_bar/'+n+'.png', k, 'boss_'+({'red_background':'red_bg','red_progress':'red_fg'}.get(n,'')))
# mob effects
for p in paths:
    m = re.match(r'mob_effect/(.+)\.png$', p)
    if m: add(p, 'eff_'+m.group(1))
add('colormap/grass.png','grass_color'); add('colormap/foliage.png','foliage_color')
add('environment/clouds.png','clouds'); add('environment/rain.png','rain'); add('environment/snow.png','snowfall'); add('environment/end_sky.png','end_sky'); add('environment/celestial/sun.png','sun')
for n,k in {'new_moon':'moon0','waxing_crescent':'moon1','first_quarter':'moon2','waxing_gibbous':'moon3','full_moon':'moon4','waning_gibbous':'moon5','third_quarter':'moon6','waning_crescent':'moon7'}.items(): add('environment/celestial/moon/'+n+'.png', k)
E = {
'entity/pig/pig_temperate.png':['pig'],'entity/cow/cow_temperate.png':['cow'],'entity/sheep/sheep.png':['sheep'],'entity/sheep/sheep_wool.png':['sheep_wool'],
'entity/chicken/chicken_temperate.png':['chicken'],'entity/zombie/zombie.png':['zombie'],'entity/skeleton/skeleton.png':['skeleton'],'entity/skeleton/wither_skeleton.png':['wither_skeleton'],
'entity/spider/spider.png':['spider'],'entity/spider/spider_eyes.png':['spider_eyes'],'entity/creeper/creeper.png':['creeper'],'entity/enderman/enderman.png':['enderman'],'entity/enderman/enderman_eyes.png':['enderman_eyes'],
'entity/player/wide/steve.png':['steve'],'entity/blaze/blaze.png':['blaze'],'entity/ghast/ghast.png':['ghast'],'entity/ghast/ghast_shooting.png':['ghast_shooting'],
'entity/slime/magmacube.png':['magma_cube'],'entity/piglin/zombified_piglin.png':['zombified_piglin'],'entity/piglin/piglin.png':['piglin'],'entity/hoglin/hoglin.png':['hoglin'],'entity/strider/strider.png':['strider'],'entity/strider/strider_cold.png':['strider_cold'],
'entity/enderdragon/dragon.png':['dragon'],'entity/enderdragon/dragon_eyes.png':['dragon_eyes'],'entity/enderdragon/dragon_exploding.png':['dragon_exploding'],'entity/enderdragon/dragon_fireball.png':['dragon_fireball'],
'entity/end_crystal/end_crystal.png':['end_crystal'],'entity/end_crystal/end_crystal_beam.png':['end_crystal_beam'],'entity/end_portal/end_portal.png':['end_portal_tex'],'entity/end_portal/end_gateway_beam.png':['end_gateway_beam'],
'entity/beacon/beacon_beam.png':['beacon_beam'],'entity/projectiles/arrow.png':['arrow_entity'],'entity/projectiles/arrow_spectral.png':['arrow_spectral'],'entity/projectiles/arrow_tipped.png':['arrow_tipped'],
'entity/minecart/minecart.png':['minecart'],'entity/shield/shield_base.png':['shield_base'],'entity/shield/shield_base_nopattern.png':['shield_base'],'entity/shield/base.png':['shield_base'],
'entity/trident/trident.png':['trident'],'entity/fishing/fishing_hook.png':['fishing_hook'],'entity/iron_golem/iron_golem.png':['iron_golem'],'entity/villager/villager.png':['villager'],'entity/zombie_villager/zombie_villager.png':['zombie_villager'],
'entity/enchantment/enchanting_table_book.png':['enchanting_book'],'entity/banner/banner_base.png':['banner_base'],'entity/banner/base.png':['banner_pattern_base'],
'entity/decorated_pot/decorated_pot_base.png':['decorated_pot_base'],'entity/decorated_pot/decorated_pot_side.png':['decorated_pot_side'],'entity/conduit/base.png':['conduit_base'],'entity/equipment/wings/elytra.png':['elytra_wings'],
'entity/equipment/humanoid/gold.png':['armor_golden'],'entity/equipment/humanoid_leggings/gold.png':['armor_golden_legs'],'entity/equipment/humanoid/turtle_scute.png':['armor_turtle'],
'entity/equipment/humanoid/leather.png':['armor_leather'],'entity/equipment/humanoid/leather_overlay.png':['armor_leather_overlay'],'entity/equipment/humanoid_leggings/leather.png':['armor_leather_legs'],'entity/equipment/humanoid_leggings/leather_overlay.png':['armor_leather_legs_overlay'],
'entity/equipment/humanoid/chainmail.png':['armor_chainmail'],'entity/equipment/humanoid_leggings/chainmail.png':['armor_chainmail_legs'],'entity/equipment/humanoid/iron.png':['armor_iron'],'entity/equipment/humanoid_leggings/iron.png':['armor_iron_legs'],'entity/equipment/humanoid/diamond.png':['armor_diamond'],'entity/equipment/humanoid_leggings/diamond.png':['armor_diamond_legs'],'entity/equipment/humanoid/netherite.png':['armor_netherite'],'entity/equipment/humanoid_leggings/netherite.png':['armor_netherite_legs'],'entity/equipment/humanoid/copper.png':['armor_copper'],'entity/equipment/humanoid_leggings/copper.png':['armor_copper_legs'],
}
for p,ks in E.items(): add(p,*ks)
for p in paths:
    m = re.match(r'entity/(?:chest_)?boat/([a-z_]+)\.png$', p)
    if m: add(p, ('chest_boat_' if 'chest_boat' in p else 'boat_') + m.group(1))
    m = re.match(r'entity/cat/(?:cat_)?([a-z_]+)\.png$', p)
    if m: add(p, 'cat_'+m.group(1))
    m = re.match(r'entity/villager/type/([a-z_]+)\.png$', p)
    if m: add(p, 'vt_'+m.group(1))
    m = re.match(r'entity/villager/profession/([a-z_]+)\.png$', p)
    if m: add(p, 'vp_'+m.group(1))
    m = re.match(r'entity/zombie_villager/type/([a-z_]+)\.png$', p)
    if m: add(p, 'zvt_'+m.group(1))
    m = re.match(r'entity/zombie_villager/profession/([a-z_]+)\.png$', p)
    if m: add(p, 'zvp_'+m.group(1))
    m = re.match(r'entity/chest/([a-z_]+)\.png$', p)
    if m:
        n = m.group(1); n = {'normal':'chest_normal','normal_left':'chest_left','normal_right':'chest_right','trapped':'chest_trapped','trapped_left':'chest_trapped_left','trapped_right':'chest_trapped_right','ender':'chest_ender'}.get(n, 'chest_'+n)
        add(p, n)
    m = re.match(r'entity/shulker/(shulker(?:_[a-z_]+)?)\.png$', p)
    if m: add(p, m.group(1))
    m = re.match(r'entity/copper_golem/(copper_golem(?:_[a-z]+)?)\.png$', p)
    if m: add(p, m.group(1))
    m = re.match(r'entity/equipment/humanoid/([a-z_]+)\.png$', p)
    if m and m.group(1) in ('leather','chainmail','iron','diamond','netherite','copper'): add(p, 'armor_'+m.group(1))
    m = re.match(r'entity/equipment/humanoid_leggings/([a-z_]+)\.png$', p)
    if m and m.group(1) in ('leather','chainmail','iron','diamond','netherite','copper'): add(p, 'armor_'+m.group(1)+'_legs')
M = {p: ks for p, ks in M.items() if ks}
# --- vanilla parent templates (closure of all parent refs) ---
mods = {}
for n in z.namelist():
    m = re.match(r'assets/minecraft/models/(.+)\.json$', n)
    if m:
        try: mods[m.group(1)] = json.loads(z.read(n))
        except Exception: pass
need = set(); stack = [p.replace('minecraft:','') for v in mods.values() for p in [v.get('parent')] if p]
while stack:
    k = stack.pop()
    if k in need: continue
    need.add(k); v = mods.get(k)
    if v and v.get('parent'): stack.append(v['parent'].replace('minecraft:',''))
tpl = {}
for k in sorted(need):
    if k in mods:
        if k.startswith('builtin/'): continue
        tpl[k] = mods[k]
out = '/* 由 .tools/gen_rpackdata.py 生成：原版资源包导入用的贴图映射与模型父模板（勿手改） */\n'
out += 'window.RPACK_IMG_MAP=' + json.dumps(M, separators=(',',':'), sort_keys=True) + ';\n'
out += 'window.RPACK_MODELS=' + json.dumps(tpl, separators=(',',':')) + ';\n'
open(os.path.join(ROOT,'js','rpackdata.js'),'w',encoding='utf-8').write(out)
covered = set(k for ks in M.values() for k in ks)
print('img paths', len(M), 'keys covered', len(covered), 'of', len(keys), '| templates', len(tpl), '| bytes', len(out))
print('uncovered', sorted(K-covered))
