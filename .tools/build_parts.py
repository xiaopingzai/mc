#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 js/ 下的源模块按固定顺序拼成分片（游戏启动时先加载 part1~3，进入标题后再在后台加载 part4~6）。

part1~3 是启动必需的核心脚本；part4（结构/世界数据）、part5（实体贴图 ETEX）、part6（多语言词典）
体积大但标题画面用不到，放进后台分片：核心加载完成后才下载、执行，首次进入世界前会等待它们就绪。
terser 压缩到 js/min/pages-partN-<版本>.js（--minify 版本号）。
"""
import argparse
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, 'js')
SEP = '\n\n;\n\n'

# 核心三片：启动到标题界面必需
CORE = {
    1: ['assets.js', 'font.js', 'font_ext.js', 'emoji.js', 'texts.js', 'util.js', 'worldgen_data.js', 'worldgen.js', 'blockdata.js', 'itemdata.js', 'recipedata.js', 'blocks.js', 'endcity_data.js', 'endterrain.js', 'world.js', 'stronghold.js', 'mesher.js'],
    2: ['models.js', 'vmodels.js', 'render.js', 'render2.js', 'shaders.js', 'audio.js', 'music.js', 'subtitles.js', 'entity.js', 'mobs2.js', 'uitheme.js', 'ui.js', 'save.js', 'advancements.js', 'game.js', 'terrain2.js', 'features.js', 'trees.js'],
    3: ['gen_worker.js', 'structures.js', 'nbt.js', 'anvil.js', 'export.js', 'media.js', 'screens.js', 'jei.js', 'commands.js', 'controls.js', 'dims.js', 'nether_mobs.js', 'village_mobs.js', 'merchant.js', 'effects.js', 'enchant.js', 'workstations.js', 'equip.js', 'vehicles.js', 'redstone.js', 'structfile.js', 'itemuse.js', 'entitydata.js', 'emodel.js', 'vmobs.js', 'mobs_animals.js', 'mobs_water.js', 'mobs_hostile.js', 'experimental263.js', 'experimental264.js', 'mobitems.js', 'spawning.js', 'draw2.js', 'blockents.js', 'decor.js', 'items3.js', 'blocks_extra.js', 'vertical_slabs.js', 'specials.js', 'raids.js', 'cmdrun.js', 'commands_extra.js', 'vanillapacks.js', 'rpackdata.js', 'respack.js', 'datapack.js', 'datapackdev.js', 'dpstruct.js', 'dploot.js', 'dpadv.js', 'main.js', 'touch.js', 'perf.js', 'netconfig.js', 'net.js', 'beacon.js', 'cmdblock.js', 'telemetry.js', 'feedbackadmin.js', 'toy.js', 'account.js', 'capes.js', 'skins.js', 'cloudsave.js', 'social.js', 'mobile.js', 'onboard.js', 'jing_tex.js', 'companion.js', 'extras.js', 'cosmetics.js', 'news.js', 'checkin.js', 'minigame.js', 'relay.js', 'p2p.js', 'minimap.js', 'worldmap.js', 'netdebug.js', 'devmods.js', 'roomfeat.js', 'tinysocial.js', 'f3keys.js', 'panorama_data.js', 'panorama.js'],
}

# 后台大分片：标题准备好后加载
LATE = {
    # 结构模板/战利品/26.3 营地/下界要塞：数据与依赖它的生成器代码必须放在一片里，
    # 因为 structgen/structtypes/camp263/nether_fortress 在脚本执行时就会读取这些数据并注册。
    4: ['structures_data.js', 'camp263data.js', 'camp263loot.js', 'structgen.js', 'nether_fortress_data.js', 'nether_fortress.js', 'structtypes.js', 'monument.js', 'mansion.js', 'camp263.js'],
    5: ['etex.js'],
    6: ['lang_data.js'],
}
PARTS = tuple(sorted(list(CORE.keys()) + list(LATE.keys())))


def order(group):
    names = list(CORE[group] if group in CORE else LATE[group])
    missing = [n for n in names if not os.path.exists(os.path.join(JS, n))]
    if missing:
        raise SystemExit('缺文件: ' + ', '.join(missing))
    return names


def build(group, write=True):
    names = order(group)
    out = []
    for i, n in enumerate(names):
        c = open(os.path.join(JS, n), encoding='utf-8').read()
        if not c.endswith('\n'):
            c += '\n'
        out.append('/* ===== js/%s ===== */\n' % n)
        out.append(c)
        if i < len(names) - 1:
            out.append(SEP)
    text = ''.join(out)
    if write:
        open(os.path.join(JS, 'pages-part%d.js' % group), 'w', encoding='utf-8').write(text)
    return names, text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--check', action='store_true', help='只比对，不写文件')
    ap.add_argument('--minify', metavar='VER', help='用 terser 压缩到 js/min/pages-part*-VER.js')
    a = ap.parse_args()
    changed = []
    for g in PARTS:
        names, text = build(g, write=not a.check)
        path = os.path.join(JS, 'pages-part%d.js' % g)
        old = open(path, encoding='utf-8').read() if os.path.exists(path) else ''
        same = old == text
        print('part%d: %d 个模块，%d 字节%s' % (g, len(names), len(text), '（与现有文件一致）' if same else '（已更新）'))
        if not same:
            changed.append(g)
    if a.check:
        print('差异分片：%s' % (changed or '无'))
        return
    if a.minify:
        terser = os.path.join(os.path.dirname(ROOT), '.tools', 'node_modules', 'terser', 'bin', 'terser')
        if not os.path.exists(terser):
            raise SystemExit('没找到 terser：%s' % terser)
        for g in PARTS:
            src = os.path.join(JS, 'pages-part%d.js' % g)
            dst = os.path.join(JS, 'min', 'pages-part%d-%s.js' % (g, a.minify))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            subprocess.run(['node', terser, src, '-c', '-m', '--ecma', '2020', '-o', dst], check=True)
            print('压缩 %s -> %s（%d 字节）' % (os.path.basename(src), os.path.basename(dst), os.path.getsize(dst)))


if __name__ == '__main__':
    main()