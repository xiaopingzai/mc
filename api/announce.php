<?php
// ---------------------------------------------------------------------------
// 全服公告（文件型）：管理员发布，所有在线玩家在聊天框金色条看到。
// 路由：announce.php?action=list（匿名可读，?after=时间戳增量拉取）
//       announce.php?action=publish（需登录且为管理员，POST { text }）
// 数据：data/announce.json，数组 [{ id, at, text, by }]，仅保留最近 50 条。
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';
$in = input();

$file = DATA_DIR . '/announce.json';
$action = isset($_GET['action']) ? $_GET['action'] : 'list';

if ($action === 'publish') {
    $u = require_user();
    if (!is_admin_name($u['name'])) err('没有管理员权限', 403);

    $text = trim((string)($in['text'] ?? ''));
    $text = preg_replace('/[\x00-\x1F]/u', '', $text);
    $text = mb_substr($text, 0, 100);
    if ($text === '') err('公告内容不能为空');

    $list = json_read($file, []);
    if (!is_array($list)) $list = [];
    $entry = [
        'id' => time() * 1000,
        'at' => time() * 1000,
        'text' => $text,
        'by' => (string)$u['name'],
    ];
    $list[] = $entry;
    if (count($list) > 50) $list = array_slice($list, -50);
    json_write($file, $list);
    json_out(['ok' => true]);
}

// list：按 after 时间戳增量返回
$after = (int)($_GET['after'] ?? 0);
$list = json_read($file, []);
if (!is_array($list)) $list = [];
$out = [];
foreach ($list as $a) {
    if (is_array($a) && (int)($a['at'] ?? 0) > $after) $out[] = $a;
}
json_out(['list' => $out]);
