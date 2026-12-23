#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""一键升版：拼接分片 -> terser 压缩 -> 重新生成 .dat（mtime=0）-> 更新 index.html 的 VERSION / URL / size / net"""
import gzip, os, re, subprocess, sys
VER = sys.argv[1] if len(sys.argv) > 1 else None
if not VER: raise SystemExit('用法：release.py <版本号>  例如 release.py 20261219i')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JS = os.path.join(ROOT, 'js')
subprocess.run([sys.executable, os.path.join(ROOT, '.tools', 'build_parts.py'), '--minify', VER], check=True)
sizes = {}
for g in (1, 2, 3, 4, 5, 6):
    src = os.path.join(JS, 'min', 'pages-part%d-%s.js' % (g, VER))
    raw = open(src, 'rb').read()
    dat = os.path.join(JS, 'min', 'pages-part%d-%s.dat' % (g, VER))
    with open(dat, 'wb') as f:
        with gzip.GzipFile(filename='', mode='wb', fileobj=f, compresslevel=9, mtime=0) as z:
            z.write(raw)
    sizes[g] = (len(raw), os.path.getsize(dat))
    print('part%d: %d 字节，gzip %d 字节' % (g, sizes[g][0], sizes[g][1]))
p = os.path.join(ROOT, 'index.html')
s = open(p, encoding='utf-8').read()
s = re.sub(r"var VERSION = '[^']*';", "var VERSION = '%s';" % VER, s)
s = re.sub(r"var V = '[^']*';", "var V = '%s';" % VER, s)
lines = s.split('\n')
for i, l in enumerate(lines):
    for g in (1, 2, 3, 4, 5, 6):
        if "key: 'part%d'" % g in l:
            l = re.sub(r'pages-part%d-\d{8}[a-z]\.js' % g, 'pages-part%d-%s.js' % (g, VER), l)
            l = re.sub(r'size: \d+, net: \d+ \}', 'size: %d, net: %d }' % sizes[g], l)
            lines[i] = l
s = '\n'.join(lines)
open(p, 'w', encoding='utf-8').write(s)
print('index.html 已指向 %s' % VER)