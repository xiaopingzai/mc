<?php
// ---------------------------------------------------------------------------
// P2P 房间信令（文件型，HTTP 轮询替代原 WebSocket /p2p）
// 仅交换 WebRTC 的 SDP / ICE 信令；进房后的游戏数据走浏览器 WebRTC 直连，不经本站。
// 路由：p2p.php?action=host|join|signal|poll|leave
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$ICE = [
    'iceServers' => [
        // 公共 STUN：帮双方发现公网地址，优先直连
        ['urls' => 'stun:stun.l.google.com:19302'],
        ['urls' => 'stun:stun1.l.google.com:19302'],
        ['urls' => 'stun:openrelay.metered.ca:80'],
        // 公共 TURN 兜底：对称 NAT 直连失败时经中继转发（免费额度有限，可换成自建 TURN）
        ['urls' => 'turn:openrelay.metered.ca:80', 'username' => 'openrelayproject', 'credential' => 'openrelayproject'],
        ['urls' => 'turn:openrelay.metered.ca:443', 'username' => 'openrelayproject', 'credential' => 'openrelayproject'],
        ['urls' => 'turn:openrelay.metered.ca:443?transport=tcp', 'username' => 'openrelayproject', 'credential' => 'openrelayproject'],
    ],
    'relayOnly' => false, // false = 优先直连，直连不通才走中继；true = 强制全部走中继
];

$TIMEOUT = 300; // 秒：无心跳视为离开（前端信令已改走 MQTT，这是 HTTP 兜底；后台标签页轮询被节流时 30 秒太短会误踢）
$in = input();

function room_path($code) { return ROOMS_DIR . '/' . $code . '.json'; }

function room_load($code) {
    if (!safe_id($code)) return null;
    $room = json_read(room_path($code), null);
    if (!is_array($room)) return null;
    if (!isset($room['host']) || !is_array($room['host'])) return null;
    if (!isset($room['peers']) || !is_array($room['peers'])) $room['peers'] = [];
    return $room;
}
function room_save($room) { json_write(room_path($room['code']), $room); }

function gen_code() {
    $chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $s = '';
    for ($i = 0; $i < 6; $i++) $s .= $chars[random_int(0, strlen($chars) - 1)];
    return $s;
}
function gen_pid() { return rand_token(12); }

$action = $_GET['action'] ?? '';
$now = time();

switch ($action) {

    // 公开房间列表：扫一遍 rooms 目录，只回还没超时的 public 房
    case 'public': {
        $out = [];
        $files = glob(ROOMS_DIR . '/*.json');
        if (!is_array($files)) $files = [];
        foreach ($files as $fp) {
            $r = json_read($fp, null);
            if (!is_array($r) || empty($r['public'])) continue;
            $hostAt = (int)($r['host']['at'] ?? 0);
            if ($hostAt <= 0) $hostAt = (int)($r['created'] ?? 0);
            if ($now - $hostAt > $TIMEOUT) continue;
            $players = 1 + (is_array($r['peers'] ?? null) ? count($r['peers']) : 0);
            $code = (string)($r['code'] ?? '');
            if ($code === '') continue;
            $out[] = [
                'code' => $code,
                'name' => (string)($r['title'] ?? '') !== '' ? (string)$r['title'] : ('房间 ' . $code),
                'owner' => (string)($r['host']['name'] ?? '房主'),
                'players' => $players,
                'max' => (int)($r['max'] ?? 4),
                'gamemode' => (string)($r['mode'] ?? 'survival'),
                'flat' => !empty($r['flat']),
            ];
        }
        usort($out, function ($a, $b) { return $b['players'] - $a['players']; });
        json_out(['rooms' => array_slice($out, 0, 30)]);
        break;
    }

    // 房主开房
    case 'host': {
        $name = trim((string)($in['name'] ?? '房主'));
        $name = preg_replace('/[^\w\x{4e00}-\x{9fff} -]/u', '', $name);
        $name = mb_substr($name, 0, 16) ?: '房主';
        $code = (string)($in['code'] ?? '');
        if (!safe_id($code) || strlen($code) < 6 || strlen($code) > 12 || is_file(room_path($code))) $code = gen_code();
        $pid = gen_pid();
        $room = [
            'code' => $code,
            'host' => ['id' => $pid, 'name' => $name, 'at' => $now, 'inbox' => []],
            'peers' => [],
            'created' => $now,
            // 公开房间：列表（action=public）只列这些；邀请房不写 public，不会出现在列表里
            'public' => !empty($in['public']),
            'title' => mb_substr(trim((string)($in['title'] ?? '')), 0, 24),
            'mode' => (string)($in['mode'] ?? 'survival'),
            'max' => max(2, min(10, (int)($in['max'] ?? 4))),
            'flat' => !empty($in['flat']),
        ];
        room_save($room);
        json_out(['t' => 'hosted', 'code' => $code, 'peerId' => $pid, 'ice' => $ICE]);
        break;
    }

    // 访客加入
    case 'join': {
        $code = (string)($in['code'] ?? '');
        $name = trim((string)($in['name'] ?? '访客'));
        $name = preg_replace('/[^\w\x{4e00}-\x{9fff} -]/u', '', $name);
        $name = mb_substr($name, 0, 16) ?: '访客';
        $room = room_load($code);
        if (!$room) err('房间不存在或已关闭', 404);
        $host = $room['host'] ?? null;
        if (!$host || ($now - ($host['at'] ?? 0)) > $TIMEOUT) err('房主已离开，房间已关闭', 404);
        if (count($room['peers']) >= 3) err('房间已满（最多 4 人，含房主）', 403);

        $pid = gen_pid();
        $room['peers'][$pid] = ['name' => $name, 'at' => $now, 'inbox' => []];
        // 通知房主：新访客
        $room['host']['inbox'][] = ['t' => 'peer', 'id' => $pid, 'name' => $name];
        room_save($room);
        json_out(['t' => 'joined', 'host' => $host['name'], 'peerId' => $pid, 'ice' => $ICE]);
        break;
    }

    // 发送信令：to = 'host' 或访客 peerId
    case 'signal': {
        $code = (string)($in['code'] ?? '');
        $from = (string)($in['from'] ?? '');
        $to = (string)($in['to'] ?? 'host');
        $data = isset($in['data']) ? $in['data'] : null;
        $room = room_load($code);
        if (!$room) err('房间不存在', 404);

        // 身份校验：from 必须是房主或在房访客，防止房外人向房间灌信令
        $known = ($room['host']['id'] ?? '') === $from || isset($room['peers'][$from]);
        if (!$known) err('不在这个房间里', 403);

        $msg = ['t' => 'signal', 'from' => $from, 'data' => $data];
        if ($to === 'host') {
            $room['host']['inbox'][] = $msg;
        } elseif (isset($room['peers'][$to])) {
            $room['peers'][$to]['inbox'][] = $msg;
        }
        room_save($room);
        json_out(['ok' => true]);
        break;
    }

    // 轮询：拉取本人收件箱 + 心跳 + 清理超时成员
    case 'poll': {
        $code = (string)($in['code'] ?? '');
        $pid = (string)($in['peerId'] ?? '');
        $room = room_load($code);
        if (!$room) err('房间不存在', 404);

        $isHost = ($room['host']['id'] ?? '') === $pid;
        $mine = $isHost ? ($room['host'] ?? null) : (isset($room['peers'][$pid]) ? $room['peers'][$pid] : null);
        if (!$mine) err('不在这个房间里', 404);

        // 心跳
        $mine['at'] = $now;

        // 清理超时访客
        $gone = [];
        foreach ($room['peers'] as $gid => $p) {
            if ($now - ($p['at'] ?? 0) > $TIMEOUT) {
                $gone[] = $gid;
                unset($room['peers'][$gid]);
            }
        }
        // 房主超时 → 房间关闭，通知所有访客
        if ($now - ($room['host']['at'] ?? 0) > $TIMEOUT) {
            @unlink(room_path($code));
            err('房主已离开，房间已关闭', 404);
        }
        // 访客离开，通知房主
        foreach ($gone as $gid) {
            $room['host']['inbox'][] = ['t' => 'gone', 'id' => $gid];
        }

        $inbox = isset($mine['inbox']) ? $mine['inbox'] : [];
        $mine['inbox'] = [];
        if ($isHost) $room['host'] = $mine; else $room['peers'][$pid] = $mine;
        room_save($room);

        json_out(['messages' => $inbox]);
        break;
    }

    case 'leave': {
        $code = (string)($in['code'] ?? '');
        $pid = (string)($in['peerId'] ?? '');
        $room = room_load($code);
        if ($room) {
            if (($room['host']['id'] ?? '') === $pid) {
                @unlink(room_path($code)); // 房主离开 → 删房
            } elseif (isset($room['peers'][$pid])) {
                unset($room['peers'][$pid]);
                $room['host']['inbox'][] = ['t' => 'gone', 'id' => $pid];
                room_save($room);
            }
        }
        json_out(['ok' => true]);
        break;
    }

    default:
        err('未知操作', 404);
}
