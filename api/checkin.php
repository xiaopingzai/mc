<?php
// ---------------------------------------------------------------------------
// 签到（文件型）：每日一次，记录连续天数；奖励为本地装饰 id（账号已全解锁）
// 路由：checkin.php?action=status|claim
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$u = require_user();
$uid = $u['id'];
$file = CHECKIN_DIR . '/' . $uid . '.json';

// 7 天一轮的奖励（与 cosmetics / capes 的 id 对齐）
$REWARDS = ['hat:straw', 'hat:tophat', 'hat:crown', 'pet:snowman', 'pre:potato', 'cape:penguin', 'cape:goldapple'];

$today = date('Y-m-d');
$st = json_read($file, ['days' => 0, 'lastDay' => '', 'today' => false]);
$st['today'] = ($st['lastDay'] ?? '') === $today;

$action = $_GET['action'] ?? 'status';

function reward_payload($st, $rewards) {
    return [
        'now' => time() * 1000,
        'event' => ['rewards' => $rewards, 'days' => count($rewards)],
        'days' => (int)($st['days'] ?? 0),
        'today' => !empty($st['today']),
    ];
}

if ($action === 'claim') {
    if (!$st['today']) {
        // 连续天数：昨天签过则 +1，否则重置为 1
        $yesterday = date('Y-m-d', strtotime('-1 day'));
        $st['days'] = (($st['lastDay'] ?? '') === $yesterday) ? (int)$st['days'] + 1 : 1;
        $st['lastDay'] = $today;
        $st['today'] = true;
        json_write($file, $st);
    }
    $idx = max(0, min(count($REWARDS) - 1, $st['days'] - 1));
    $out = reward_payload($st, $REWARDS);
    $out['reward'] = $REWARDS[$idx];
    $out['account'] = public_account($u);
    json_out($out);
} else {
    json_out(reward_payload($st, $REWARDS));
}
