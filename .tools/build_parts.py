#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 js/ 下的源模块按固定顺序拼成 js/pages-part{1,2,3}.js（游戏启动时按顺序加载这三个分片）。

顺序取自现有分片文件里的 `/* ===== js/xxx.js ===== */` 头；新增模块用 INSERTS 声明插在哪个模块之后，
重复运行不会重复插入。拼完可选地用 terser 压缩到 js/min/pages-part*-<版本>.js（--minify 版本号）。
"""
import argparse
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, 'js')
SEP = '\n\n;\n\n'

# 新模块：插在锚点之后（锚点 -> 新模块）
INSERTS = {
    1: [('font.js', 'font_ext.js')],
    2: [('mobs2.js', 'lang_data.js')],
    3: [('respack.js', 'datapack.js'), ('datapack.js', 'datapackdev.js'), ('datapackdev.js', 'dpstruct.js'), ('dpstruct.js', 'dploot.js'), ('dploot.js', 'dpadv.js'), ('telemetry.js', 'feedbackadmin.js'), ('experimental263.js', 'experimental264.js'), ('p2p.js', 'minimap.js'), ('minimap.js', 'netdebug.js')],
}
EXTRA = {1: [], 2: [], 3: []}
for g, pairs in INSERTS.items():
    EXTRA[g] = [new for _, new in pairs]


def order(group):
    path = os.path.join(JS, 'pages-part%d.js' % group)
    names = [m[3:] for m in re.findall(r'/\* ===== (js/[\w\-.]+) ===== \*/', open(path, encoding='utf-8').read())]
    names = [n for n in names if n not in EXTRA[group]]
    for anchor, new in INSERTS.get(group, []):
        if anchor not in names:
            raise SystemExit('锚点 %s 不在 part%d 里' % (anchor, group))
        names.insert(names.index(anchor) + 1, new)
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
    for g in (1, 2, 3):
        names, text = build(g, write=not a.check)
        old = open(os.path.join(JS, 'pages-part%d.js' % g), encoding='utf-8').read()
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
        for g in (1, 2, 3):
            src = os.path.join(JS, 'pages-part%d.js' % g)
            dst = os.path.join(JS, 'min', 'pages-part%d-%s.js' % (g, a.minify))
            subprocess.run(['node', terser, src, '-c', '-m', '--ecma', '2020', '-o', dst], check=True)
            print('压缩 %s -> %s（%d 字节）' % (os.path.basename(src), os.path.basename(dst), os.path.getsize(dst)))


if __name__ == '__main__':
    main()
