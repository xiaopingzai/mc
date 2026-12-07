<?php
// ---------------------------------------------------------------------------
// 云存档（文件型，整包存取 OMCC 二进制）
// 路由：cloud.php?action=list|push|download|delete
//   push    : body 为原始 OMCC 二进制包
//   download: 返回原始 OMCC 二进制
// ---------------------------------------------------------------------------
require __DIR__ . '/_lib.php';

$u = require_user();
$uid = $u['id'];
$base = CLOUD_DIR . '/' . $uid;
if (!is_dir($base)) @mkdir($base, 0755, true);

// 单账号云存档配额：50 MB；站点总容量 5 GB（展示口径）；超过 5 天未更新的云端存档自动删除
const CLOUD_QUOTA = 50 * 1048576;
const CLOUD_TOTAL = 5 * 1024 * 1024 * 1024;
const CLOUD_EXPIRE_DAYS = 5;

function cloud_used($base) {
    $s = 0;
    foreach (glob($base . '/*.omcc') ?: [] as $f) $s += (int)@filesize($f);
    return $s;
}
function cloud_cleanup_expired($base, $now) {
    foreach (glob($base . '/*.json') ?: [] as $f) {
        $m = json_read($f, []);
        $at = isset($m['at']) ? (int)$m['at'] : 0;
        if ($at && $now - $at > CLOUD_EXPIRE_DAYS * 86400000) {
            $wid = isset($m['wid']) ? (string)$m['wid'] : basename($f, '.json');
            @unlink($base . '/' . $wid . '.omcc');
            @unlink($f);
        }
    }
}

$action = $_GET['action'] ?? 'list';

// 解析 OMCC 包头里的 head JSON
function omcc_head($bin) {
    if (strlen($bin) < 8) return null;
    $magic = substr($bin, 0, 4);
    if ($magic !== 'OMCC' && $magic !== 'OMCX') return null; // OMCX = 客户端加密包（头部索引仍为明文）
    $hl = unpack('N', substr($bin, 4, 4))[1];
    if ($hl <= 0 || 8 + $hl > strlen($bin)) return null;
    return json_decode(substr($bin, 8, $hl), true);
}

switch ($action) {

    case 'list': {
        cloud_cleanup_expired($base, time() * 1000);
        $worlds = [];
        foreach (glob($base . '/*.json') as $f) {
            $m = json_read($f, []);
            if (!$m) continue;
            $meta = isset($m['meta']) && is_array($m['meta']) ? $m['meta'] : [];
            // 平铺前端列表需要的字段（世界名 / 设备 / 时间 / 游玩时长）
            $m['name'] = isset($meta['name']) ? $meta['name'] : (isset($m['name']) ? $m['name'] : $m['wid']);
            $m['device'] = isset($meta['device']) ? $meta['device'] : (isset($m['device']) ? $m['device'] : '');
            $m['updated'] = isset($m['at']) ? $m['at'] : (isset($meta['lastPlayed']) ? $meta['lastPlayed'] : 0);
            $m['playMs'] = isset($meta['playMs']) ? (int)$meta['playMs'] : (isset($m['playMs']) ? (int)$m['playMs'] : 0);
            // 过期时间：列表里每条都给出，前端显示“还剩几天”
            $m['expires'] = (isset($m['at']) ? (int)$m['at'] : 0) + CLOUD_EXPIRE_DAYS * 86400000;
            $worlds[] = $m;
        }
        usort($worlds, function ($a, $b) { return ($b['at'] ?? 0) <=> ($a['at'] ?? 0); });
        $used = cloud_used($base);
        json_out([
            'worlds' => $worlds,
            'used' => $used,
            'quota' => CLOUD_QUOTA,
            'expireDays' => CLOUD_EXPIRE_DAYS,
            'total' => CLOUD_TOTAL,
            'remaining' => max(0, CLOUD_TOTAL - $used),
        ]);
        break;
    }

    case 'push': {
        cloud_cleanup_expired($base, time() * 1000);
        $bin = body_raw();
        if (strlen($bin) < 8) err('存档包为空');
        $head = omcc_head($bin);
        if (!$head || empty($head['wid'])) err('存档包格式不对');
        $wid = (string)$head['wid'];
        if (!safe_wid($wid)) err('存档编号不对');

        $omcc = $base . '/' . $wid . '.omcc';
        $idx = $base . '/' . $wid . '.json';

        $oldSize = is_file($omcc) ? (int)@filesize($omcc) : 0;
        $newSize = strlen($bin);
        $used = cloud_used($base);
        $newUsed = $used - $oldSize + $newSize;
        if ($newUsed > CLOUD_QUOTA) {
            err('云存档空间已满：单账号最多 ' . round(CLOUD_QUOTA / 1048576) . ' MB，请先删除不要的云端存档', 409,
                ['full' => true, 'used' => $used, 'quota' => CLOUD_QUOTA]);
        }

        file_put_contents($omcc, $bin);

        $meta = isset($head['meta']) && is_array($head['meta']) ? $head['meta'] : new stdClass();
        json_write($idx, [
            'wid' => $wid,
            'meta' => $meta,
            'size' => $newSize,
            'at' => time() * 1000,
            'rev' => time(),
        ]);
        json_out(['ok' => true, 'rev' => time(), 'size' => $newSize, 'used' => $newUsed, 'quota' => CLOUD_QUOTA,
            'expires' => time() * 1000 + CLOUD_EXPIRE_DAYS * 86400000]);
        break;
    }

    case 'download': {
        $wid = (string)($_GET['wid'] ?? ($_POST['wid'] ?? ''));
        if (!safe_wid($wid)) err('存档编号不对');
        $omcc = $base . '/' . $wid . '.omcc';
        if (!is_file($omcc)) err('云端没有这个存档', 404);
        header('Content-Type: application/octet-stream');
        header('Content-Length: ' . filesize($omcc));
        readfile($omcc);
        exit;
        break;
    }

    case 'delete': {
        $wid = (string)($_GET['wid'] ?? '');
        if (!safe_wid($wid)) err('存档编号不对');
        @unlink($base . '/' . $wid . '.omcc');
        @unlink($base . '/' . $wid . '.json');
        json_out(['ok' => true]);
        break;
    }

    default:
        err('未知操作', 404);
}
