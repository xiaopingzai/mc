<?php
// ---------------------------------------------------------------------------
// 匿名游戏统计（与 Netlify 云端 /api/telemetry 对齐）：只收 session 统计，
// 不保存名字、聊天、存档。落盘：data/telemetry/<日期>/<编号哈希>-<时间>-<随机>.json
// 路由：POST /api/telemetry.php，JSON { kind:'session', id, seq, build, final, ... }
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') err('只接受 POST', 405);
$raw = body_raw();
if ($raw === '' || $raw === false) err('没有数据');
if (strlen($raw) > 150000) err('数据太大', 413);
$j = json_decode($raw, true);
if (!is_array($j) || ($j['kind'] ?? '') !== 'session') err('格式不对');
$id = (string)($j['id'] ?? '');
if (!preg_match('/^[A-Za-z0-9_\-]{6,64}$/', $id)) err('设备编号不对');

$now = (int)round(microtime(true) * 1000);
$date = date('Ymd', (int)floor(($now / 1000) + 8 * 3600)); // 北京时间日期
$dir = DATA_DIR . '/telemetry/' . $date;
if (!is_dir($dir)) @mkdir($dir, 0755, true);

$hash = substr(hash('sha256', $id), 0, 32);
$file = $dir . '/' . $hash . '-' . $now . '-' . random_int(0, 9999) . '.json';
$line = json_encode([
    'at' => $now,
    'build' => substr((string)($j['build'] ?? ''), 0, 32),
    'seq' => max(0, (int)($j['seq'] ?? 0)),
    'final' => !empty($j['final']),
    'dur' => max(0, (float)($j['dur'] ?? 0)),
    'play' => max(0, (float)($j['play'] ?? 0)),
    'data' => $j,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

if (@file_put_contents($file, $line) === false) err('保存失败', 500);
json_out(['ok' => true]);