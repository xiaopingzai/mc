<?php
// ---------------------------------------------------------------------------
// 玩家反馈系统：提交 / 我的反馈 / 管理员列表、详情、标记、回复
// 落盘到 data/feedback/<id>.json（纯文件，无数据库）
// 路由（一律 POST，JSON body）：
//   { kind, text, shot, ctx }        提交
//   { action:'mine' }                当前账号提交过的反馈（含状态与回复）
//   { action:'list', status?, offset?, limit? }   管理员：列表（不含截图）
//   { action:'get', id }             管理员：单条（含截图）
//   { action:'mark', id, status }    管理员：new / doing / done
//   { action:'reply', id, reply }    管理员：回复并标为已处理
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$FB_DIR = DATA_DIR . '/feedback';
if (!is_dir($FB_DIR)) @mkdir($FB_DIR, 0755, true);

$in = input();
$action = isset($in['action']) ? (string)$in['action'] : '';
$u = current_user();

// 读出全部反馈（按时间倒序）
function fb_all($dir) {
    $items = [];
    foreach (glob($dir . '/*.json') as $f) {
        $e = json_read($f, null);
        if (is_array($e) && isset($e['id'])) $items[] = $e;
    }
    usort($items, function ($a, $b) { return ($b['at'] ?? 0) <=> ($a['at'] ?? 0); });
    return $items;
}
function fb_load($dir, $id) {
    if (!safe_id($id)) err('参数不对');
    $e = json_read($dir . '/' . $id . '.json', null);
    if (!$e) err('没有这条反馈', 404);
    return $e;
}
function fb_status_cn($s) {
    $m = ['new' => '未处理', 'doing' => '处理中', 'done' => '已处理', 'replied' => '已回复'];
    return isset($m[$s]) ? $m[$s] : '未处理';
}

switch ($action) {

    // ---- 我的反馈（登录用户）----
    case 'mine': {
        // 登录账号按 uid 认领；没登录（本地/离线账号）按设备编号认领，玩家自己怎么都能看到自己的反馈
        $dev = trim((string)($in['dev'] ?? ''));
        if ($dev !== '' && !preg_match('/^[A-Za-z0-9_\-]{6,64}$/', $dev)) $dev = '';
        if (!$u && $dev === '') err('未登录或登录已过期', 401, ['gate' => true]);
        $out = [];
        foreach (fb_all($FB_DIR) as $e) {
            $mine = false;
            if ($u && isset($e['uid']) && $e['uid'] !== '' && $e['uid'] === $u['id']) $mine = true;
            if (!$mine && $u && (!isset($e['uid']) || $e['uid'] === '')
                && (string)($e['name'] ?? '') !== '' && strcasecmp((string)$e['name'], (string)$u['name']) === 0) $mine = true;
            if (!$mine && $dev !== '' && isset($e['dev']) && $e['dev'] !== '' && $e['dev'] === $dev) $mine = true;
            if (!$mine) continue;
            $has = !empty($e['shot']);
            unset($e['shot'], $e['ctx'], $e['dev']);
            $e['hasShot'] = $has;
            $e['statusText'] = fb_status_cn($e['status'] ?? 'new');
            $out[] = $e;
            if (count($out) >= 30) break;
        }
        json_out(['ok' => true, 'items' => $out]);
    }

    // ---- 管理员：列表 ----
    case 'list': {
        if (!$u || !is_admin_name($u['name'])) err('没有管理员权限', 403);
        $want = isset($in['status']) ? (string)$in['status'] : '';
        $items = [];
        foreach (fb_all($FB_DIR) as $e) {
            $st = $e['status'] ?? 'new';
            if ($want !== '' && $st !== $want) continue;
            $has = !empty($e['shot']);
            unset($e['shot']);
            if (isset($e['ctx']) && is_array($e['ctx'])) unset($e['ctx']['perf']);
            $e['hasShot'] = $has;
            $e['statusText'] = fb_status_cn($st);
            $e['text'] = mb_substr((string)($e['text'] ?? ''), 0, 500);
            $items[] = $e;
        }
        $total = count($items);
        $off = max(0, (int)($in['offset'] ?? 0));
        $lim = min(100, max(1, (int)($in['limit'] ?? 50)));
        json_out(['ok' => true, 'total' => $total, 'offset' => $off, 'items' => array_slice($items, $off, $lim)]);
    }

    // ---- 管理员：单条（带截图）----
    case 'get': {
        if (!$u || !is_admin_name($u['name'])) err('没有管理员权限', 403);
        $e = fb_load($FB_DIR, (string)($in['id'] ?? ''));
        $e['statusText'] = fb_status_cn($e['status'] ?? 'new');
        json_out(['ok' => true, 'item' => $e]);
    }

    // ---- 管理员：标记状态 ----
    case 'mark': {
        if (!$u || !is_admin_name($u['name'])) err('没有管理员权限', 403);
        $st = (string)($in['status'] ?? 'done');
        if (!in_array($st, ['new', 'doing', 'done'], true)) err('状态不对');
        $e = fb_load($FB_DIR, (string)($in['id'] ?? ''));
        $e['status'] = $st;
        $e['statusAt'] = (int)round(microtime(true) * 1000);
        $e['statusBy'] = $u['name'];
        json_write($FB_DIR . '/' . $e['id'] . '.json', $e);
        json_out(['ok' => true, 'status' => $st, 'statusText' => fb_status_cn($st)]);
    }

    // ---- 管理员：回复 ----
    case 'reply': {
        if (!$u || !is_admin_name($u['name'])) err('没有管理员权限', 403);
        $reply = trim((string)($in['reply'] ?? ''));
        $reply = mb_substr($reply, 0, 300);
        if ($reply === '') err('回复内容不能为空');
        $e = fb_load($FB_DIR, (string)($in['id'] ?? ''));
        $e['reply'] = $reply;
        $e['repliedAt'] = (int)round(microtime(true) * 1000);
        $e['repliedBy'] = $u['name'];
        $e['status'] = 'replied';
        json_write($FB_DIR . '/' . $e['id'] . '.json', $e);
        json_out(['ok' => true]);
    }
}

// ---- 默认：提交新反馈 ----
$kind = trim((string)($in['kind'] ?? 'other'));
if (!in_array($kind, ['bug', 'lag', 'idea', 'other'], true)) $kind = 'other';

$text = trim((string)($in['text'] ?? ''));
$text = mb_substr($text, 0, 500);
if ($text === '') err('反馈内容不能为空');

$shot = isset($in['shot']) && is_string($in['shot']) ? $in['shot'] : null;
// 截图为 base64 dataURL，限制大小（约 700KB），超出丢弃
if ($shot !== null && strlen($shot) > 700000) $shot = null;

$ctx = isset($in['ctx']) && is_array($in['ctx']) ? $in['ctx'] : [];

// 附带当前账号（可空）与设备编号，便于回访与"我的反馈"匹配；不存 IP
$name = ''; $uid = '';
if ($u) { $name = (string)($u['name'] ?? ''); $uid = (string)($u['id'] ?? ''); }
$dev = '';
if (isset($ctx['id']) && is_string($ctx['id']) && preg_match('/^[A-Za-z0-9_\-]{6,64}$/', $ctx['id'])) $dev = $ctx['id'];

$entry = [
    'id' => 'fb' . substr(md5(uniqid('', true) . microtime()), 0, 12),
    'at' => (int)round(microtime(true) * 1000),
    'kind' => $kind,
    'name' => $name,
    'uid' => $uid,
    'dev' => $dev,
    'text' => $text,
    'shot' => $shot,
    'ctx' => $ctx,
    'status' => 'new',
];

json_write($FB_DIR . '/' . $entry['id'] . '.json', $entry);
json_out(['ok' => true, 'id' => $entry['id']]);
