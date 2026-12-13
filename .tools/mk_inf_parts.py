import os, zlib, zipfile, json

ROOT = os.getcwd()
OUT = '/home/user/Doubao/chats/38455320018610434/infinityfree'
os.makedirs(OUT, exist_ok=True)
SKIP_TOP = {'.tools', 'build', 'node_modules', '.git', '__pycache__'}
SKIP_PREFIX = ('deploy_', 'netlify_static_', 'netlify_drop')
KEEP_MIN = {'pages-part1-20261211f.js', 'pages-part2-20261211f.js', 'pages-part3-20261211f.js',
            'pages-part1-20261211f.js.dat', 'pages-part2-20261211f.js.dat', 'pages-part3-20261211f.js.dat'}

files = []
for dirpath, dirnames, filenames in os.walk(ROOT):
    rel_dir = os.path.relpath(dirpath, ROOT)
    if rel_dir == '.':
        dirnames[:] = [d for d in dirnames if d not in SKIP_TOP and not d.startswith(SKIP_PREFIX)]
        rel_dir = ''
    for fn in filenames:
        rel = os.path.join(rel_dir, fn) if rel_dir else fn
        if fn.startswith('.') and rel == '.gitignore':
            continue
        parts = rel.split(os.sep)
        if parts[0] in SKIP_TOP or parts[0].startswith(SKIP_PREFIX):
            continue
        if rel.startswith('js/min' + os.sep) and fn not in KEEP_MIN:
            continue
        if fn.endswith('.zip') or fn.endswith('.tar.gz'):
            continue
        p = os.path.join(ROOT, rel)
        try:
            sz = os.path.getsize(p)
        except OSError:
            continue
        if sz == 0:
            continue
        files.append((rel, sz))

# 估算 deflate 后大小
def est(rel, sz):
    if sz < 200 * 1024:
        return sz * 0.75
    ext = rel.rsplit('.', 1)[-1].lower()
    if ext in ('ogg', 'mp3', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'zip'):
        return sz
    try:
        with open(os.path.join(ROOT, rel), 'rb') as f:
            data = f.read()
        return len(zlib.compress(data, 9))
    except Exception:
        return sz

est_map = {}
for rel, sz in files:
    est_map[rel] = est(rel, sz) + 260

LIMIT = 7.2 * 1024 * 1024
bins = []
cur, cur_sz = [], 0
# 大文件优先，减少碎片
for rel, sz in sorted(files, key=lambda x: -est_map[x[0]]):
    e = est_map[rel]
    if cur and cur_sz + e > LIMIT:
        bins.append((cur, cur_sz))
        cur, cur_sz = [], 0
    cur.append((rel, sz))
    cur_sz += e
if cur:
    bins.append((cur, cur_sz))

# 打散顺序：按原始目录顺序，读起来自然
bins = [(sorted(b, key=lambda x: x[0]), s) for b, s in bins]

manifest = []
for i, (b, s) in enumerate(bins, 1):
    name = 'mc-part-%02d.zip' % i
    path = os.path.join(OUT, name)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for rel, sz in b:
            z.write(os.path.join(ROOT, rel), rel)
    real = os.path.getsize(path)
    manifest.append({'zip': name, 'files': len(b), 'mb': round(real / 1048576, 2)})
    print('%-18s %4d files  %6.2f MB  (est %.2f)' % (name, len(b), real / 1048576, s / 1048576))

total = sum(m['mb'] for m in manifest)
print('TOTAL %d zips, %.1f MB, %d files' % (len(manifest), total, sum(m['files'] for m in manifest)))
with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
